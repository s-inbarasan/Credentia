import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { InstallResult, SystemCapabilities, ToolAdapter } from './types.ts';
import { detectBinaryVersion, getRecommendedInstallCommand } from './adapters/core.ts';

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

function assertAllowedDownloadUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Blocked non-HTTPS download URL.');
  }
  if (!ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Blocked untrusted release download host: ${parsed.hostname}`);
  }
  return parsed;
}

async function fetchWithAllowedRedirects(url: string, accept = '*/*'): Promise<Response> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const parsed = assertAllowedDownloadUrl(current);
    const res = await fetch(parsed.href, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'Credentia-Local-Engine/1.0',
        Accept: accept,
      },
      signal: AbortSignal.timeout(45_000),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Redirect response missing Location header.');
      current = new URL(loc, parsed.href).href;
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects while fetching official release.');
}

export function computeSha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex').toLowerCase();
}

export function parseExpectedSha256(checksumText: string, assetName: string): string | null {
  const lines = checksumText.split(/\r?\n/);
  const targetLower = assetName.toLowerCase();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line);
    if (!match) continue;
    const digest = match[1].toLowerCase();
    const listedFile = path.basename(match[2].trim()).toLowerCase();
    if (listedFile === targetLower) return digest;
  }
  return null;
}

export function verifyChecksumMatch(actualHex: string, expectedHex: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(actualHex) || !/^[a-f0-9]{64}$/i.test(expectedHex)) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(actualHex.toLowerCase(), 'hex'),
    Buffer.from(expectedHex.toLowerCase(), 'hex')
  );
}

function findExtractedBinary(dir: string, binaryNames: string[]): string | null {
  const wanted = new Set(binaryNames.map((n) => n.toLowerCase()));
  const queue = [dir];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        queue.push(full);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (wanted.has(lower) || wanted.has(lower.replace(/\.exe$/, ''))) {
          return full;
        }
      }
    }
  }
  return null;
}

function validateArchiveEntries(archivePath: string, isZip: boolean): void {
  const listArgs = isZip ? ['-tf', archivePath] : ['-tzf', archivePath];
  const output = execFileSync('tar', listArgs, {
    encoding: 'utf8',
    timeout: 15_000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const rawLine of output.split(/\r?\n/)) {
    const entry = rawLine.trim();
    if (!entry) continue;
    if (entry.startsWith('/') || entry.startsWith('\\') || /^[A-Za-z]:/.test(entry)) {
      throw new Error(`Archive contains unsafe absolute path entry: ${entry}`);
    }
    const normalized = path.posix.normalize(entry.replace(/\\/g, '/'));
    if (normalized === '..' || normalized.startsWith('../')) {
      throw new Error(`Archive contains unsafe traversal entry: ${entry}`);
    }
  }
}

interface GitHubAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  assets?: GitHubAsset[];
}

export async function installToolFromOfficialRelease(
  adapter: ToolAdapter,
  capabilities: SystemCapabilities
): Promise<InstallResult> {
  const recommendedCommand = getRecommendedInstallCommand(adapter, capabilities);

  if (adapter.externalServer) {
    return {
      toolId: adapter.id,
      ok: false,
      method: 'manual',
      message: `${adapter.name} is an external server platform. Follow the documented deployment guide manually; Credentia Local Engine never auto-deploys server stacks or C2 agents.`,
      recommendedCommand,
    };
  }

  if (!adapter.supportedPlatforms.includes(capabilities.os)) {
    return {
      toolId: adapter.id,
      ok: false,
      method: 'unsupported',
      message: `${adapter.name} is not supported on ${capabilities.os}/${capabilities.arch}.`,
      recommendedCommand,
    };
  }

  const spec = adapter.githubRelease;
  if (!spec) {
    return {
      toolId: adapter.id,
      ok: false,
      method: 'manual',
      message: `${adapter.name} is installed via its official package manager or native installer rather than direct archive download.`,
      recommendedCommand,
    };
  }

  const pattern = spec.assetPattern(capabilities.os, capabilities.arch);
  if (!pattern) {
    return {
      toolId: adapter.id,
      ok: false,
      method: 'manual',
      message: `No prebuilt GitHub release asset pattern configured for ${adapter.name} on ${capabilities.os}/${capabilities.arch}.`,
      recommendedCommand,
    };
  }

  let tmpDir: string | null = null;
  try {
    const releaseRes = await fetchWithAllowedRedirects(
      `https://api.github.com/repos/${spec.repo}/releases/latest`,
      'application/vnd.github+json'
    );
    if (!releaseRes.ok) {
      return {
        toolId: adapter.id,
        ok: false,
        method: 'github-release',
        message: `GitHub release API returned HTTP ${releaseRes.status} for ${spec.repo}. You can install manually using the recommended command.`,
        recommendedCommand,
      };
    }

    const release = (await releaseRes.json()) as GitHubReleaseResponse;
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const targetAsset = assets.find((a) => pattern.test(a.name));

    if (!targetAsset) {
      return {
        toolId: adapter.id,
        ok: false,
        method: 'github-release',
        message: `Release ${release.tag_name || 'latest'} did not contain a matching binary archive for ${capabilities.os}/${capabilities.arch}.`,
        recommendedCommand,
      };
    }

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-install-'));
    const archivePath = path.join(tmpDir, path.basename(targetAsset.name));

    const dlRes = await fetchWithAllowedRedirects(targetAsset.browser_download_url);
    if (!dlRes.ok) {
      throw new Error(`Failed downloading ${targetAsset.name} (HTTP ${dlRes.status}).`);
    }
    const archiveBytes = Buffer.from(await dlRes.arrayBuffer());
    fs.writeFileSync(archivePath, archiveBytes);

    const actualSha = computeSha256File(archivePath);
    let checksumVerified = false;

    const checksumRx = spec.checksumAssetPattern || /checksums?\.txt$|sha256sums?(\.txt)?$/i;
    const checksumAsset = assets.find((a) => checksumRx.test(a.name));
    if (checksumAsset) {
      const sumRes = await fetchWithAllowedRedirects(checksumAsset.browser_download_url);
      if (!sumRes.ok) {
        throw new Error(`Failed downloading checksum manifest ${checksumAsset.name} (HTTP ${sumRes.status}).`);
      }
      const sumText = await sumRes.text();
      const expectedSha = parseExpectedSha256(sumText, targetAsset.name);
      if (!expectedSha) {
        throw new Error(`Checksum manifest ${checksumAsset.name} did not contain an entry for ${targetAsset.name}. Installation aborted.`);
      }
      if (!verifyChecksumMatch(actualSha, expectedSha)) {
        throw new Error(`SHA-256 mismatch for ${targetAsset.name}. Expected ${expectedSha}, got ${actualSha}. Aborting installation.`);
      }
      checksumVerified = true;
    } else {
      throw new Error(`Release ${release.tag_name || 'latest'} does not publish a checksum manifest for automated verification. Install manually using the recommended command.`);
    }

    const extractDir = path.join(tmpDir, 'extracted');
    fs.mkdirSync(extractDir, { recursive: true });
    const lowerName = targetAsset.name.toLowerCase();
    const isZip = lowerName.endsWith('.zip');
    const isTar = lowerName.endsWith('.tar.gz') || lowerName.endsWith('.tgz');

    if (!isZip && !isTar) {
      throw new Error(`Unsupported archive format for automated extraction: ${targetAsset.name}`);
    }

    validateArchiveEntries(archivePath, isZip);
    execFileSync('tar', ['-xf', archivePath, '-C', extractDir], {
      timeout: 30_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const foundBin = findExtractedBinary(extractDir, spec.binaryNames);
    if (!foundBin) {
      throw new Error(`Verified archive extracted successfully, but expected binary (${spec.binaryNames.join(', ')}) was not found.`);
    }

    fs.mkdirSync(capabilities.binDir, { recursive: true, mode: 0o755 });
    const destName = process.platform === 'win32' && !foundBin.endsWith('.exe') ? `${path.basename(foundBin)}.exe` : path.basename(foundBin);
    const destPath = path.join(capabilities.binDir, destName);
    fs.copyFileSync(foundBin, destPath);
    if (process.platform !== 'win32') {
      fs.chmodSync(destPath, 0o755);
    }

    const version = detectBinaryVersion(destPath, adapter.versionArgs, adapter.versionRegex);

    return {
      toolId: adapter.id,
      ok: true,
      method: 'github-release',
      installedPath: destPath,
      version,
      checksumVerified,
      checksumSha256: actualSha,
      assetName: targetAsset.name,
      releaseTag: release.tag_name,
      message: `Installed ${adapter.name} ${release.tag_name || ''} with verified SHA-256 checksum.`,
      recommendedCommand,
    };
  } catch (err) {
    return {
      toolId: adapter.id,
      ok: false,
      method: 'github-release',
      message: err instanceof Error ? err.message : 'Installation failed unexpectedly.',
      recommendedCommand,
    };
  } finally {
    if (tmpDir) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

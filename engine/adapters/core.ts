import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type {
  EnginePlatformOs,
  SystemCapabilities,
  ToolAdapter,
  ToolRuntimeState,
  ToolStatusReport,
} from '../types.ts';

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    if (process.platform === 'win32') return true;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function findBinary(binaryNames: string[], binDir: string): { name: string; path: string } | null {
  // 1. Check engine-managed binDir first (~/.credentia/bin)
  for (const base of binaryNames) {
    const candidates = process.platform === 'win32' ? [`${base}.exe`, base] : [base];
    for (const c of candidates) {
      const localPath = path.join(binDir, c);
      if (isExecutableFile(localPath)) {
        return { name: c, path: localPath };
      }
    }
  }

  // 2. Check system PATH
  const pathVar = process.env.PATH || '';
  const dirs = pathVar.split(path.delimiter).filter(Boolean);
  for (const base of binaryNames) {
    const candidates = process.platform === 'win32' ? [`${base}.exe`, `${base}.cmd`, base] : [base];
    for (const dir of dirs) {
      for (const c of candidates) {
        const full = path.join(dir, c);
        if (isExecutableFile(full)) {
          return { name: c, path: full };
        }
      }
    }
  }

  return null;
}

export function detectBinaryVersion(
  binaryPath: string,
  versionArgs: string[] = ['--version'],
  versionRegex: RegExp = /(\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9._-]+)?)/
): string | null {
  try {
    const out = execFileSync(binaryPath, versionArgs, {
      encoding: 'utf8',
      timeout: 3500,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 128 * 1024,
    });
    const match = versionRegex.exec(out);
    if (match?.[1]) return match[1];
    const firstLine = out.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim();
    return firstLine ? firstLine.slice(0, 64) : null;
  } catch (err) {
    // Some tools (e.g., yara/nmap) may print version to stderr or exit non-zero on -v
    const stderr = (err as { stderr?: string | Buffer })?.stderr;
    const stdout = (err as { stdout?: string | Buffer })?.stdout;
    const combined = `${stdout ? String(stdout) : ''}\n${stderr ? String(stderr) : ''}`;
    const match = versionRegex.exec(combined);
    return match?.[1] || null;
  }
}

export function getRecommendedInstallCommand(
  adapter: ToolAdapter,
  capabilities: SystemCapabilities
): string | null {
  const cmds = adapter.fallbackInstallCommands;
  if (!cmds) return null;

  if (capabilities.os === 'darwin' && capabilities.packageManagers.brew && cmds.brew) return cmds.brew;
  if ((capabilities.os === 'linux' || capabilities.os === 'chromeos') && capabilities.packageManagers.apt && cmds.apt) return cmds.apt;
  if (capabilities.os === 'win32') {
    if (capabilities.packageManagers.winget && cmds.winget) return cmds.winget;
    if (capabilities.packageManagers.scoop && cmds.scoop) return cmds.scoop;
  }
  if (capabilities.packageManagers.pipx && cmds.pipx) return cmds.pipx;
  if (capabilities.runtimes.go && cmds.go) return cmds.go;
  if (capabilities.runtimes.cargo && cmds.cargo) return cmds.cargo;
  if (capabilities.packageManagers.npm && cmds.npm) return cmds.npm;
  if (capabilities.runtimes.docker && cmds.docker) return cmds.docker;

  // Fallback to first documented install command honestly
  return cmds.brew || cmds.apt || cmds.winget || cmds.pipx || cmds.go || cmds.cargo || cmds.npm || cmds.docker || null;
}

export function standardReleaseAssetRegex(
  baseName: string,
  os: EnginePlatformOs,
  arch: string
): RegExp | null {
  const osPart =
    os === 'linux' || os === 'chromeos'
      ? 'linux'
      : os === 'darwin'
      ? '(?:darwin|macos)'
      : os === 'win32'
      ? 'windows'
      : null;
  const archPart =
    arch === 'x64'
      ? '(?:amd64|x86_64|x64)'
      : arch === 'arm64'
      ? '(?:arm64|aarch64)'
      : null;
  if (!osPart || !archPart) return null;
  const escaped = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`${escaped}.*${osPart}.*${archPart}.*\\.(?:tar\\.gz|tgz|zip)$`, 'i');
}

export function buildToolStatus(
  adapter: ToolAdapter,
  capabilities: SystemCapabilities,
  probeVersion = true
): ToolStatusReport {
  const recommendedInstallCommand = getRecommendedInstallCommand(adapter, capabilities);
  const supported = adapter.supportedPlatforms.includes(capabilities.os);

  if (adapter.externalServer) {
    return {
      id: adapter.id,
      name: adapter.name,
      state: 'external_server',
      executable: false,
      featuredAdapter: false,
      binaryName: null,
      binaryPath: null,
      version: null,
      supportedPlatforms: adapter.supportedPlatforms,
      missingDependencies: [],
      requiresPrivilege: Boolean(adapter.requiresPrivilege),
      requiresTargetAuth: adapter.requiresTargetAuth,
      canAutoInstall: false,
      recommendedInstallCommand,
      installNotes: adapter.externalServerNote || adapter.installNotes || null,
      statusMessage: adapter.externalServerNote || 'Self-hosted external server platform — deploy separately.',
      actions: adapter.actions,
    };
  }

  if (!supported) {
    return {
      id: adapter.id,
      name: adapter.name,
      state: 'unsupported',
      executable: false,
      featuredAdapter: Boolean(adapter.featuredAdapter),
      binaryName: null,
      binaryPath: null,
      version: null,
      supportedPlatforms: adapter.supportedPlatforms,
      missingDependencies: [],
      requiresPrivilege: Boolean(adapter.requiresPrivilege),
      requiresTargetAuth: adapter.requiresTargetAuth,
      canAutoInstall: false,
      recommendedInstallCommand,
      installNotes: adapter.installNotes || null,
      statusMessage: `Unsupported on ${capabilities.os}/${capabilities.arch}. Supported: ${adapter.supportedPlatforms.join(', ')}.`,
      actions: adapter.actions,
    };
  }

  const missingDependencies: string[] = [];
  if (adapter.requiredRuntimes) {
    for (const rt of adapter.requiredRuntimes) {
      if (!capabilities.runtimes[rt]) {
        missingDependencies.push(rt);
      }
    }
  }

  const found = findBinary(adapter.binaryNames, capabilities.binDir);
  const canAutoInstall = Boolean(adapter.githubRelease?.assetPattern(capabilities.os, capabilities.arch));

  if (found) {
    const needsPrivilege = Boolean(adapter.requiresPrivilege) && !capabilities.isPrivileged;
    const version = probeVersion ? detectBinaryVersion(found.path, adapter.versionArgs, adapter.versionRegex) : null;
    const state: ToolRuntimeState = needsPrivilege ? 'permission_required' : 'installed';

    return {
      id: adapter.id,
      name: adapter.name,
      state,
      executable: adapter.actions.length > 0 && Boolean(adapter.buildInvocation),
      featuredAdapter: Boolean(adapter.featuredAdapter),
      binaryName: found.name,
      binaryPath: found.path,
      version,
      supportedPlatforms: adapter.supportedPlatforms,
      missingDependencies,
      requiresPrivilege: Boolean(adapter.requiresPrivilege),
      requiresTargetAuth: adapter.requiresTargetAuth,
      canAutoInstall,
      recommendedInstallCommand,
      installNotes: adapter.installNotes || null,
      statusMessage: needsPrivilege
        ? `Installed at ${found.path}, but elevated privileges are required for live capture/kernel actions.`
        : `Ready (${found.name}${version ? ` v${version}` : ''}).`,
      actions: adapter.actions,
    };
  }

  if (missingDependencies.length > 0) {
    return {
      id: adapter.id,
      name: adapter.name,
      state: 'missing_dependency',
      executable: false,
      featuredAdapter: Boolean(adapter.featuredAdapter),
      binaryName: null,
      binaryPath: null,
      version: null,
      supportedPlatforms: adapter.supportedPlatforms,
      missingDependencies,
      requiresPrivilege: Boolean(adapter.requiresPrivilege),
      requiresTargetAuth: adapter.requiresTargetAuth,
      canAutoInstall,
      recommendedInstallCommand,
      installNotes: adapter.installNotes || null,
      statusMessage: `Not installed. Missing runtime prerequisite: ${missingDependencies.join(', ')}.`,
      actions: adapter.actions,
    };
  }

  return {
    id: adapter.id,
    name: adapter.name,
    state: 'available',
    executable: false,
    featuredAdapter: Boolean(adapter.featuredAdapter),
    binaryName: null,
    binaryPath: null,
    version: null,
    supportedPlatforms: adapter.supportedPlatforms,
    missingDependencies: [],
    requiresPrivilege: Boolean(adapter.requiresPrivilege),
    requiresTargetAuth: adapter.requiresTargetAuth,
    canAutoInstall,
    recommendedInstallCommand,
    installNotes: adapter.installNotes || null,
    statusMessage: canAutoInstall
      ? 'Compatible with this OS/arch. Verified GitHub release install available.'
      : 'Compatible with this OS/arch. Install via the recommended package manager command.',
    actions: adapter.actions,
  };
}

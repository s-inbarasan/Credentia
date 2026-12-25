import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertSafeArg,
  assertSafeTargetScope,
  isAllowedOrigin,
  isLoopbackRemoteAddress,
  redactSecrets,
  resolveWorkspacePath,
  verifyBearerToken,
} from '../engine/security.ts';
import { detectSystemCapabilities } from '../engine/platform.ts';
import { computeSha256File, parseExpectedSha256, verifyChecksumMatch } from '../engine/installer.ts';
import { listAdapters, getAdapterById } from '../engine/adapters/registry.ts';
import { createEngineServer } from '../engine/server.ts';
import { ARSENAL_PART_A } from '../src/data/arsenalPartA.ts';
import { ARSENAL_PART_B } from '../src/data/arsenalPartB.ts';
import { ARSENAL_CATEGORIES } from '../src/data/arsenalTypes.ts';

describe('Credentia Local Engine — Security Invariants', () => {
  it('enforces constant-time Bearer auth strictly', () => {
    const token = 'a'.repeat(48);
    assert.equal(verifyBearerToken(`Bearer ${token}`, token), true);
    assert.equal(verifyBearerToken(`Bearer ${'b'.repeat(48)}`, token), false);
    assert.equal(verifyBearerToken(token, token), false);
    assert.equal(verifyBearerToken(undefined, token), false);
  });

  it('restricts loopback addresses and CORS origins', () => {
    assert.equal(isLoopbackRemoteAddress('127.0.0.1'), true);
    assert.equal(isLoopbackRemoteAddress('::1'), true);
    assert.equal(isLoopbackRemoteAddress('::ffff:127.0.0.1'), true);
    assert.equal(isLoopbackRemoteAddress('192.168.1.50'), false);

    assert.equal(isAllowedOrigin('https://credentia-hq.vercel.app'), true);
    assert.equal(isAllowedOrigin('http://127.0.0.1:5173'), true);
    assert.equal(isAllowedOrigin('http://localhost:3000'), true);
    assert.equal(isAllowedOrigin('https://evil.example.com'), false);
    assert.equal(isAllowedOrigin(undefined), true);
  });

  it('blocks shell metacharacters and invalid target scopes', () => {
    assert.throws(() => assertSafeArg('foo; rm -rf /'), /metacharacters/);
    assert.throws(() => assertSafeArg('$(whoami)'), /metacharacters/);
    assert.throws(() => assertSafeArg('ok\nbad'), /metacharacters/);
    assert.equal(assertSafeArg('staging.example.com'), 'staging.example.com');

    assert.equal(assertSafeTargetScope('https://staging.example.com'), 'https://staging.example.com/');
    assert.equal(assertSafeTargetScope('192.0.2.10'), '192.0.2.10');
    assert.throws(() => assertSafeTargetScope('example.com && id'));
    assert.throws(() => assertSafeTargetScope('https://user:pass@example.com'));
  });

  it('confines workspace paths and blocks symlink escapes', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-ws-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-out-'));
    try {
      const insideFile = path.join(base, 'sample.txt');
      const outsideFile = path.join(outside, 'secret.txt');
      fs.writeFileSync(insideFile, 'ok');
      fs.writeFileSync(outsideFile, 'nope');

      assert.equal(resolveWorkspacePath(base, 'sample.txt', true), fs.realpathSync(insideFile));
      assert.throws(() => resolveWorkspacePath(base, '../' + path.basename(outside) + '/secret.txt', true), /workspace/);

      const linkPath = path.join(base, 'escape-link');
      fs.symlinkSync(outsideFile, linkPath);
      assert.throws(() => resolveWorkspacePath(base, 'escape-link', true), /workspace/);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('redacts sensitive tokens and API keys from logs', () => {
    const raw = 'Authorization: Bearer abcdefghijklmnopqrstuvwx api_key=supersecretvalue123';
    const redacted = redactSecrets(raw);
    assert.equal(redacted.includes('abcdefghijklmnopqrstuvwx'), false);
    assert.equal(redacted.includes('supersecretvalue123'), false);
    assert.equal(redacted.includes('[REDACTED]'), true);
  });
});

describe('Credentia Local Engine — Installer & Checksum Verification', () => {
  it('parses SHA-256 manifests and verifies digests accurately', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-sum-'));
    try {
      const f = path.join(dir, 'syft_1.0_linux_amd64.tar.gz');
      fs.writeFileSync(f, 'test-release-bytes');
      const actual = computeSha256File(f);
      const manifest = `${'0'.repeat(64)}  other.tar.gz\n${actual}  syft_1.0_linux_amd64.tar.gz\n`;
      const parsed = parseExpectedSha256(manifest, 'syft_1.0_linux_amd64.tar.gz');
      assert.equal(parsed, actual);
      assert.equal(verifyChecksumMatch(actual, parsed!), true);
      assert.equal(verifyChecksumMatch(actual, 'f'.repeat(64)), false);
      assert.equal(parseExpectedSha256(manifest, 'missing.tar.gz'), null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Credentia Local Engine — Platform & Adapter Registry Parity', () => {
  it('matches all 11 collections and all 58 Arsenal tools 1:1 with engine adapters', () => {
    assert.equal(ARSENAL_CATEGORIES.length, 11);
    const arsenalTools = [...ARSENAL_PART_A, ...ARSENAL_PART_B];
    const adapters = listAdapters();
    assert.equal(arsenalTools.length, 58);
    assert.equal(arsenalTools.length, adapters.length);

    for (const tool of arsenalTools) {
      const adapter = getAdapterById(tool.slug);
      assert.ok(adapter, `Missing engine adapter for arsenal tool "${tool.slug}"`);
    }

    for (const extId of ['opencti', 'bloodhound-ce', 'mitre-caldera']) {
      const adapter = getAdapterById(extId);
      assert.equal(adapter?.externalServer, true);
      assert.equal(adapter?.actions.length, 0);
    }
  });

  it('detects dynamic system capabilities honestly', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-cap-'));
    try {
      const caps = detectSystemCapabilities(tmp, tmp, path.join(tmp, 'bin'));
      assert.ok(caps.os);
      assert.ok(caps.arch);
      assert.ok(caps.iosNote.includes('iOS'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('Credentia Local Engine — Loopback HTTP Server Lifecycle', () => {
  it('enforces auth, CORS, external-server blocks, active-scan authorization, and real subprocess execution/history', async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-srv-ws-'));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-srv-data-'));
    const binDir = path.join(dataDir, 'bin');
    fs.mkdirSync(binDir, { recursive: true });

    // Place a minimal POSIX test script named "nuclei" inside the isolated temp binDir
    // to exercise real child-process spawning, auth gating, SSE streaming, JSONL summary parsing, and history persistence.
    const fakeNuclei = path.join(binDir, 'nuclei');
    fs.writeFileSync(
      fakeNuclei,
      `#!/usr/bin/env sh
if [ "$1" = "-version" ]; then
  echo "Nuclei Engine Version: v3.4.0"
  exit 0
fi
echo '{"template-id":"test-template","info":{"name":"Header Check","severity":"medium"},"matched-at":"https://staging.example.com"}'
exit 0
`,
      { mode: 0o755 }
    );

    const handle = createEngineServer({ port: 0, workspaceRoot: ws, dataDir });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const addr = handle.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const authHeaders = {
      Authorization: `Bearer ${handle.token}`,
      'Content-Type': 'application/json',
    };

    try {
      // 1. Health endpoint open, minimal
      const healthRes = await fetch(`${baseUrl}/v1/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = (await healthRes.json()) as { ok: boolean; name: string };
      assert.equal(healthJson.ok, true);
      assert.equal(healthJson.name, 'credentia-engine');

      // 2. Unauthenticated tools request rejected
      const unauthRes = await fetch(`${baseUrl}/v1/tools`);
      assert.equal(unauthRes.status, 401);

      // 3. Untrusted Origin blocked
      const corsRes = await fetch(`${baseUrl}/v1/health`, {
        headers: { Origin: 'https://malicious.example.org' },
      });
      assert.equal(corsRes.status, 403);

      // 4. External server platform (MITRE CALDERA) refused
      const calderaRes = await fetch(`${baseUrl}/v1/tools/mitre-caldera/run`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ actionId: 'deploy' }),
      });
      assert.equal(calderaRes.status, 403);

      // 5. Active scan without authorizationConfirmed blocked
      const unauthScan = await fetch(`${baseUrl}/v1/tools/nuclei/run`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          actionId: 'scan-safe',
          params: { target: 'https://staging.example.com' },
          authorizationConfirmed: false,
        }),
      });
      assert.equal(unauthScan.status, 403);

      // 6. Active scan WITH authorizationConfirmed executes real subprocess & parses structured output
      const runRes = await fetch(`${baseUrl}/v1/tools/nuclei/run`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          actionId: 'scan-safe',
          params: { target: 'https://staging.example.com', rateLimit: 10 },
          authorizationConfirmed: true,
        }),
      });
      assert.equal(runRes.status, 202);
      const { runId } = (await runRes.json()) as { runId: string };

      const streamRes = await fetch(`${baseUrl}/v1/runs/${runId}/stream`, {
        headers: { Authorization: `Bearer ${handle.token}` },
      });
      assert.equal(streamRes.status, 200);
      const sseText = await streamRes.text();
      assert.ok(sseText.includes('test-template'));
      assert.ok(sseText.includes('"type":"done"'));

      const detailRes = await fetch(`${baseUrl}/v1/runs/${runId}`, { headers: authHeaders });
      assert.equal(detailRes.status, 200);
      const detail = (await detailRes.json()) as {
        status: string;
        summary?: { format: string; totalItems: number; severityCounts?: Record<string, number> };
      };
      assert.equal(detail.status, 'completed');
      assert.equal(detail.summary?.format, 'nuclei-jsonl');
      assert.equal(detail.summary?.totalItems, 1);
      assert.equal(detail.summary?.severityCounts?.medium, 1);

      // 7. History persisted to disk
      assert.equal(fs.existsSync(path.join(dataDir, 'history.json')), true);
    } finally {
      await handle.close();
      fs.rmSync(ws, { recursive: true, force: true });
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

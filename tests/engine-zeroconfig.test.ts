import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  EngineRateLimiter,
  generateEphemeralToken,
} from '../engine/security.ts';
import { computeMaxConcurrentRuns } from '../engine/platform.ts';
import { createEngineServer } from '../engine/server.ts';

function makeTempPair(prefix: string) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-ws-`));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-data-`));
  return {
    ws,
    dataDir,
    cleanup() {
      fs.rmSync(ws, { recursive: true, force: true });
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

describe('Zero-Config Local Engine — Ephemeral Tokens, Telemetry, Rate Limits & Shutdown', () => {
  it('generates unique 256-bit ephemeral tokens without persisting to disk', async () => {
    const t1 = generateEphemeralToken();
    const t2 = generateEphemeralToken();
    assert.match(t1, /^[a-f0-9]{64}$/);
    assert.match(t2, /^[a-f0-9]{64}$/);
    assert.notEqual(t1, t2);

    const tmp = makeTempPair('credentia-eph');
    const handle = createEngineServer({
      port: 0,
      workspaceRoot: tmp.ws,
      dataDir: tmp.dataDir,
      ephemeralToken: true,
    });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const addr = handle.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      assert.equal(handle.ephemeralToken, true);
      assert.equal(handle.tokenPath, null);
      assert.equal(fs.existsSync(path.join(tmp.dataDir, 'engine-token')), false);

      const healthRes = await fetch(`${baseUrl}/v1/health`);
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as { ok: boolean; ephemeralToken: boolean };
      assert.equal(health.ok, true);
      assert.equal(health.ephemeralToken, true);

      const sysRes = await fetch(`${baseUrl}/v1/system`, {
        headers: { Authorization: `Bearer ${handle.token}` },
      });
      assert.equal(sysRes.status, 200);
      const sys = (await sysRes.json()) as { ephemeralToken: boolean; resources: { cpuCores: number } };
      assert.equal(sys.ephemeralToken, true);
      assert.ok(sys.resources.cpuCores >= 1);
    } finally {
      await handle.close();
      tmp.cleanup();
    }
  });

  it('enforces EngineRateLimiter and returns HTTP 429 + Retry-After on API & brute-force limits', async () => {
    const limiter = new EngineRateLimiter(3, 60_000);
    assert.equal(limiter.check('k').allowed, true);
    assert.equal(limiter.check('k').allowed, true);
    assert.equal(limiter.check('k').remaining, 0);
    const blocked = limiter.check('k');
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);

    const tmp = makeTempPair('credentia-rl');
    const handle = createEngineServer({
      port: 0,
      workspaceRoot: tmp.ws,
      dataDir: tmp.dataDir,
      ephemeralToken: true,
      rateLimitPerMin: 5,
    });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const addr = handle.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const headers = { Authorization: `Bearer ${handle.token}` };
      for (let i = 0; i < 5; i++) {
        const res = await fetch(`${baseUrl}/v1/resources`, { headers });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('x-ratelimit-limit'), '5');
      }
      const overLimit = await fetch(`${baseUrl}/v1/resources`, { headers });
      assert.equal(overLimit.status, 429);
      assert.ok(Number(overLimit.headers.get('retry-after')) >= 1);
    } finally {
      await handle.close();
      tmp.cleanup();
    }

    // Brute-force bad-token lockout (15 bad attempts/min)
    const tmp2 = makeTempPair('credentia-bf');
    const handle2 = createEngineServer({
      port: 0,
      workspaceRoot: tmp2.ws,
      dataDir: tmp2.dataDir,
      ephemeralToken: true,
      rateLimitPerMin: 120,
    });
    await new Promise<void>((resolve) => handle2.server.listen(0, '127.0.0.1', resolve));
    const addr2 = handle2.server.address();
    assert.ok(addr2 && typeof addr2 === 'object');
    const baseUrl2 = `http://127.0.0.1:${addr2.port}`;

    try {
      const badHeaders = { Authorization: `Bearer ${'0'.repeat(64)}` };
      for (let i = 0; i < 15; i++) {
        const r = await fetch(`${baseUrl2}/v1/resources`, { headers: badHeaders });
        assert.equal(r.status, 401);
      }
      const locked = await fetch(`${baseUrl2}/v1/resources`, { headers: badHeaders });
      assert.equal(locked.status, 429);
      assert.ok(Number(locked.headers.get('retry-after')) >= 1);
    } finally {
      await handle2.close();
      tmp2.cleanup();
    }
  });

  it('exposes live /v1/resources telemetry and requires auth for /v1/shutdown', async () => {
    const tmp = makeTempPair('credentia-res');
    const prevNoExit = process.env.CREDENTIA_ENGINE_NO_EXIT;
    process.env.CREDENTIA_ENGINE_NO_EXIT = '1';

    const handle = createEngineServer({
      port: 0,
      workspaceRoot: tmp.ws,
      dataDir: tmp.dataDir,
      ephemeralToken: true,
    });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const addr = handle.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const unauthShutdown = await fetch(`${baseUrl}/v1/shutdown`, { method: 'POST' });
      assert.equal(unauthShutdown.status, 401);

      const authHeaders = { Authorization: `Bearer ${handle.token}` };
      const resResp = await fetch(`${baseUrl}/v1/resources`, { headers: authHeaders });
      assert.equal(resResp.status, 200);
      const metrics = (await resResp.json()) as {
        cpuCores: number;
        ramTotalBytes: number;
        ramFreeBytes: number;
        ramUsedPercent: number;
        processRssBytes: number;
        processHeapUsedBytes: number;
        uptimeSec: number;
        activeRuns: number;
        maxConcurrentRuns: number;
        rateLimitPerMin: number;
        sampledAt: string;
      };
      assert.ok(metrics.cpuCores >= 1);
      assert.ok(metrics.ramTotalBytes > 0);
      assert.ok(metrics.ramFreeBytes >= 0);
      assert.ok(metrics.ramUsedPercent >= 0 && metrics.ramUsedPercent <= 100);
      assert.ok(metrics.processRssBytes > 0);
      assert.ok(metrics.processHeapUsedBytes > 0);
      assert.ok(metrics.uptimeSec >= 0);
      assert.equal(metrics.activeRuns, 0);
      assert.equal(metrics.maxConcurrentRuns, computeMaxConcurrentRuns());
      assert.equal(metrics.rateLimitPerMin, 120);
      assert.ok(Number.isFinite(Date.parse(metrics.sampledAt)));

      const shutdownRes = await fetch(`${baseUrl}/v1/shutdown`, {
        method: 'POST',
        headers: authHeaders,
      });
      assert.equal(shutdownRes.status, 200);
      const body = (await shutdownRes.json()) as { ok: boolean };
      assert.equal(body.ok, true);
      // Wait for deferred closeEngine callback (150ms timer) before cleanup
      await new Promise((resolve) => setTimeout(resolve, 250));
    } finally {
      await handle.close().catch(() => {});
      if (prevNoExit === undefined) delete process.env.CREDENTIA_ENGINE_NO_EXIT;
      else process.env.CREDENTIA_ENGINE_NO_EXIT = prevNoExit;
      tmp.cleanup();
    }
  });

  it('tracks progressPct/progressStage during streaming execution and enforces run limits', async () => {
    const tmp = makeTempPair('credentia-prog');
    const binDir = path.join(tmp.dataDir, 'bin');
    fs.mkdirSync(binDir, { recursive: true });
    fs.writeFileSync(
      path.join(binDir, 'nuclei'),
      `#!/usr/bin/env sh
echo '{"template-id":"p1","info":{"name":"Check","severity":"info"},"matched-at":"https://staging.example.com"}'
exit 0
`,
      { mode: 0o755 }
    );

    const handle = createEngineServer({
      port: 0,
      workspaceRoot: tmp.ws,
      dataDir: tmp.dataDir,
      ephemeralToken: true,
    });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const addr = handle.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const authHeaders = {
      Authorization: `Bearer ${handle.token}`,
      'Content-Type': 'application/json',
    };

    try {
      const runRes = await fetch(`${baseUrl}/v1/tools/nuclei/run`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          actionId: 'scan-safe',
          params: { target: 'https://staging.example.com', rateLimit: 5 },
          authorizationConfirmed: true,
        }),
      });
      assert.equal(runRes.status, 202);
      const { runId } = (await runRes.json()) as { runId: string };

      const streamRes = await fetch(`${baseUrl}/v1/runs/${runId}/stream`, {
        headers: { Authorization: `Bearer ${handle.token}` },
      });
      assert.equal(streamRes.status, 200);
      const sse = await streamRes.text();
      assert.ok(sse.includes('"progressPct":100'));
      assert.ok(sse.includes('"progressStage":"completed"'));

      const detailRes = await fetch(`${baseUrl}/v1/runs/${runId}`, { headers: authHeaders });
      const detail = (await detailRes.json()) as { progressPct: number; progressStage: string };
      assert.equal(detail.progressPct, 100);
      assert.equal(detail.progressStage, 'completed');
      assert.equal(handle.runner.activeCount(), 0);
    } finally {
      await handle.close();
      tmp.cleanup();
    }
  });
});

describe('Zero-Config Release Manifest, Bootstrap Scripts & Routing Integrity', () => {
  it('keeps public/engine-manifest.json honest with zero fabricated hashes or URLs', () => {
    const raw = fs.readFileSync(path.join(process.cwd(), 'public/engine-manifest.json'), 'utf8');
    const manifest = JSON.parse(raw) as {
      schemaVersion: number;
      status: string;
      platforms: Record<string, { published: boolean; url: string | null; sha256: string | null }>;
    };
    assert.equal(manifest.schemaVersion, 1);
    assert.equal(manifest.status, 'awaiting-release-build');
    const keys = Object.keys(manifest.platforms);
    assert.deepEqual(
      keys.sort(),
      ['darwin-arm64', 'darwin-x64', 'linux-x64', 'windows-arm64', 'windows-x64']
    );
    for (const [k, entry] of Object.entries(manifest.platforms)) {
      if (!entry.published) {
        assert.equal(entry.url, null, `${k} must not advertise a URL before publishing`);
        assert.equal(entry.sha256, null, `${k} must not fabricate a SHA-256 hash before publishing`);
      } else {
        assert.match(entry.sha256 || '', /^[a-f0-9]{64}$/);
        assert.match(entry.url || '', /^https:\/\//);
      }
    }
  });

  it('enforces HTTPS, SHA-256 verification, standard-user install, and ephemeral token in bootstrap scripts', () => {
    const ps1 = fs.readFileSync(path.join(process.cwd(), 'public/engine.ps1'), 'utf8');
    assert.match(ps1, /Tls12/);
    assert.match(ps1, /Assert-TrustedHttpsUrl/);
    assert.match(ps1, /Get-FileHash\s+-Path\s+\$tmpPath\s+-Algorithm\s+SHA256/);
    assert.match(ps1, /Remove-Item\s+-Path\s+\$tmpPath\s+-Force/);
    assert.match(ps1, /LOCALAPPDATA/);
    assert.match(ps1, /--ephemeral-token/);
    assert.doesNotMatch(ps1, /-Verb\s+RunAs/i);

    const sh = fs.readFileSync(path.join(process.cwd(), 'public/engine.sh'), 'utf8');
    assert.match(sh, /https:\/\//);
    assert.match(sh, /--ephemeral-token/);
    assert.match(sh, /sha256/i);
    const shCodeLines = sh
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('#'))
      .join('\n');
    assert.doesNotMatch(shCodeLines, /\bsudo\b/);
  });

  it('excludes engine bootstrap scripts and manifest from Vercel SPA rewrites', () => {
    const raw = fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8');
    const vercel = JSON.parse(raw) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      rewrites: Array<{ source: string; destination: string }>;
    };
    const rewriteSource = vercel.rewrites.find((r) => r.destination === '/index.html')?.source || '';
    assert.ok(rewriteSource.includes('engine\\.ps1'));
    assert.ok(rewriteSource.includes('engine\\.sh'));
    assert.ok(rewriteSource.includes('engine-manifest\\.json'));
    const headerSources = vercel.headers.map((h) => h.source);
    assert.ok(headerSources.includes('/engine.ps1'));
    assert.ok(headerSources.includes('/engine.sh'));
    assert.ok(headerSources.includes('/engine-manifest.json'));
  });
});

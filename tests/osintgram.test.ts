import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OsintgramManager } from '../engine/osintgram.ts';
import { createEngineServer } from '../engine/server.ts';
import { ARSENAL_PART_B } from '../src/data/arsenalPartB.ts';

const AUDIT_REPO = '/tmp/osintgram-audit';
const HAS_UPSTREAM_CLONE = fs.existsSync(path.join(AUDIT_REPO, 'src', 'osint_service.py'));

describe('Osintgram Metadata & Antigravity Integration Checks', () => {
  it('registers Osintgram under osint-social with GPL-3.0 and Base-mode disclosures', () => {
    const tool = ARSENAL_PART_B.find((t) => t.slug === 'osintgram');
    assert.ok(tool);
    assert.equal(tool.category, 'osint-social');
    assert.equal(tool.license, 'GPL-3.0');
    assert.equal(tool.requiresTargetAuth, true);
    assert.equal(tool.repoSlug, 'Datalux/Osintgram');
    assert.ok(tool.primaryCapability.includes('29'));
    assert.ok(tool.limitations.some((l) => l.includes('Base mode only')));
    assert.ok(tool.limitations.some((l) => l.includes('Private') || l.includes('private-profile')));
  });
});

describe('Credentia Local Engine — Osintgram Loopback API Security', () => {
  it('rejects unauthenticated /v1/osintgram/* requests and blocks runs without authorizationConfirmed', async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-og-ws-'));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-og-data-'));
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
      const unauth = await fetch(`${baseUrl}/v1/osintgram/status`);
      assert.equal(unauth.status, 401);

      const unauthCreds = await fetch(`${baseUrl}/v1/osintgram/credentials`);
      assert.equal(unauthCreds.status, 401);

      const statusRes = await fetch(`${baseUrl}/v1/osintgram/status`, { headers: authHeaders });
      assert.equal(statusRes.status, 200);
      const st = (await statusRes.json()) as {
        ok: boolean;
        mode: string;
        ollamaRequired: boolean;
        license: string;
      };
      assert.equal(st.ok, true);
      assert.equal(st.mode, 'base');
      assert.equal(st.ollamaRequired, false);
      assert.equal(st.license, 'GPL-3.0');

      const blockedRun = await fetch(`${baseUrl}/v1/osintgram/run`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          target: 'example',
          calls: [{ name: 'get_user_info' }],
          authorizationConfirmed: false,
        }),
      });
      assert.equal(blockedRun.status, 403);
    } finally {
      await handle.close();
      fs.rmSync(ws, { recursive: true, force: true });
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe(
  'Osintgram Python Bridge — Real Upstream Module Execution',
  { skip: !HAS_UPSTREAM_CLONE },
  () => {
    it('discovers all 29 Base-mode commands, estimates requests, manages 0600 credentials, SQLite cache, dossier CRUD/diff, and safe JSON/CSV/HTML exports', () => {
      const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-og-bridge-'));
      try {
        const mgr = new OsintgramManager({ dataDir: tmpData, repoDir: AUDIT_REPO });

        // 1. All 29 real Base-mode commands introspected from upstream src/web/tools.py
        const cmdsRes = mgr.callBridgeSync('commands', {}) as {
          ok: boolean;
          count: number;
          commands: Array<{ name: string; needsTarget: boolean; hikerOnly: boolean }>;
        };
        assert.equal(cmdsRes.ok, true);
        assert.equal(cmdsRes.count, 29);
        const targetFree = cmdsRes.commands.filter((c) => !c.needsTarget).map((c) => c.name).sort();
        assert.deepEqual(targetFree, ['get_post_comments', 'search_hashtag', 'search_location']);
        const hikerOnly = cmdsRes.commands.filter((c) => c.hikerOnly).map((c) => c.name).sort();
        assert.deepEqual(hikerOnly, ['get_account_about', 'get_suggested_profiles']);

        // 2. Real upstream src/web/cost.py request estimator
        const estRes = mgr.callBridgeSync('estimate', {
          calls: [
            { name: 'get_user_info' },
            { name: 'get_user_stories' },
            { name: 'get_followers', args: { limit: 100 } },
          ],
          profile: { follower_count: 100, media_count: 20 },
        }) as { ok: boolean; total_low: number; total_high: number };
        assert.equal(estRes.ok, true);
        assert.equal(estRes.total_low, 4); // 0 + 2 + ceil(100/50)
        assert.equal(estRes.total_high, 6); // 0 + 2 + ceil(100/25)

        // 3. Local-only credential storage (0600 permissions) + strict masking
        const saveRes = mgr.callBridgeSync('token_save', {
          token: 'test_hiker_token_1234567890_SECRET',
          verify: false,
        }) as { ok: boolean; maskedToken: string; credentialsFile: string };
        assert.equal(saveRes.ok, true);
        assert.equal(saveRes.maskedToken.includes('1234567890'), false);
        assert.equal(saveRes.maskedToken.startsWith('test'), true);
        assert.equal(saveRes.maskedToken.endsWith('CRET'), true);
        const stat = fs.statSync(saveRes.credentialsFile);
        if (process.platform !== 'win32') {
          assert.equal(stat.mode & 0o777, 0o600);
        }

        const statusRes = mgr.callBridgeSync('token_status', {}) as {
          ok: boolean;
          hikerapi: { configured: boolean; source: string; maskedToken: string };
          defaultBackend: string;
        };
        assert.equal(statusRes.ok, true);
        assert.equal(statusRes.hikerapi.configured, true);
        assert.equal(statusRes.hikerapi.source, 'file');
        assert.equal(statusRes.defaultBackend, 'hikerapi');

        const delRes = mgr.callBridgeSync('token_delete', {}) as { ok: boolean; removed: boolean };
        assert.equal(delRes.ok, true);
        assert.equal(delRes.removed, true);

        // 4. Real upstream SQLite request cache stats & clear
        const cStats = mgr.callBridgeSync('cache_stats', {}) as { ok: boolean; entries: number };
        assert.equal(cStats.ok, true);
        assert.equal(cStats.entries, 0);
        const cClear = mgr.callBridgeSync('cache_clear', {}) as { ok: boolean; deleted: number };
        assert.equal(cClear.ok, true);
        assert.equal(cClear.deleted, 0);

        // 5. Real JSON / CSV (formula-injection safe) / HTML (XSS-escaped) exports
        const sampleRun = {
          target: 'public_research_target',
          backend: 'hikerapi',
          api_calls_total: 2,
          cache_hits_total: 1,
          saved_at: 1700000000,
          results: [
            {
              name: 'get_captions',
              api_calls: 2,
              cache_hits: 1,
              result: [
                { caption: '=CMD("calc")', note: '<script>alert(1)</script>' },
              ],
            },
          ],
        };

        const jsonExp = mgr.callBridgeSync('export', { format: 'json', run: sampleRun }) as {
          ok: boolean;
          filename: string;
          content: string;
        };
        assert.equal(jsonExp.ok, true);
        assert.ok(jsonExp.filename.endsWith('.json'));
        assert.equal(JSON.parse(jsonExp.content).target, 'public_research_target');

        const csvExp = mgr.callBridgeSync('export', { format: 'csv', run: sampleRun }) as {
          ok: boolean;
          content: string;
        };
        assert.equal(csvExp.ok, true);
        assert.ok(csvExp.content.includes("'=CMD")); // neutralized formula injection

        const htmlExp = mgr.callBridgeSync('export', { format: 'html', run: sampleRun }) as {
          ok: boolean;
          content: string;
        };
        assert.equal(htmlExp.ok, true);
        assert.equal(htmlExp.content.includes('<script>alert(1)</script>'), false);
        assert.ok(htmlExp.content.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
        assert.ok(htmlExp.content.includes('GPL-3.0'));

        // 6. Clean error handling on invalid format / missing dossier
        const badExp = mgr.callBridgeSync('export', { format: 'xml', run: sampleRun }) as {
          ok: boolean;
          error: string;
        };
        assert.equal(badExp.ok, false);
        assert.ok(badExp.error.includes('Unsupported'));

        const missingDossier = mgr.callBridgeSync('dossier_get', {
          target: 'nobody',
          id: 'missing',
        }) as { ok: boolean; error: string };
        assert.equal(missingDossier.ok, false);
      } finally {
        fs.rmSync(tmpData, { recursive: true, force: true });
      }
    });

    it('rejects run without authorizationConfirmed and reports missing Python deps honestly', async () => {
      const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-og-run-'));
      try {
        const mgr = new OsintgramManager({ dataDir: tmpData, repoDir: AUDIT_REPO });
        assert.throws(
          () =>
            mgr.startRun({
              target: 'example',
              calls: [{ name: 'get_user_info' }],
              authorizationConfirmed: false,
            }),
          /authorized/i
        );

        const record = mgr.startRun({
          target: 'example',
          calls: [{ name: 'get_user_info' }],
          authorizationConfirmed: true,
        });
        // Wait for subprocess exit (fails cleanly with honest error when hikerapi/geopy are not installed yet)
        await new Promise<void>((resolve) => {
          const check = () => {
            if (mgr.getRun(record.runId)?.status !== 'running') resolve();
            else setTimeout(check, 50);
          };
          check();
        });
        const done = mgr.getRun(record.runId);
        assert.ok(done);
        assert.equal(done.status, 'failed');
        assert.ok(done.errorMessage && done.errorMessage.length > 0);
      } finally {
        fs.rmSync(tmpData, { recursive: true, force: true });
      }
    });
  }
);

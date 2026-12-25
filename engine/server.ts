import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  collectResourceMetrics,
  computeMaxConcurrentRuns,
  DEFAULT_RATE_LIMIT_PER_MIN,
  detectSystemCapabilities,
  ENGINE_VERSION,
} from './platform.ts';
import {
  applyCorsHeaders,
  DEFAULT_ENGINE_PORT,
  ENGINE_HOST,
  EngineRateLimiter,
  generateEphemeralToken,
  isLoopbackRemoteAddress,
  loadOrCreateEngineToken,
  readJsonBody,
  resolveWorkspacePath,
  sendJson,
  verifyBearerToken,
} from './security.ts';
import { buildToolStatus, findBinary } from './adapters/core.ts';
import { getAdapterById, listAdapters } from './adapters/registry.ts';
import { installToolFromOfficialRelease } from './installer.ts';
import { EngineRunner } from './runner.ts';
import { OsintgramManager } from './osintgram.ts';
import { performIpIntelligence } from '../api/_ipIntel.ts';
import { performEmailIntelligence } from '../api/_emailIntel.ts';
import { performExposureIntelligence } from '../api/_exposureIntel.ts';
import { analyzePhoneNumber, analyzePhoneBatch } from '../src/utils/phoneIntelligence.ts';
import { inspectSocialMediaUrl } from '../api/_socialMedia.ts';
import { downloadWithYtDlp, probeYtDlpMedia } from './media.ts';
import { AsciiPixelManager } from './asciiPixel.ts';
import { WebVulnMasterManager } from './webVulnMaster.ts';
import type { AssessmentProfile } from '../src/utils/webVulnMaster.ts';
import type { ExposureTargetKind } from '../src/utils/exposureIntelligence.ts';
import type { CountryCode } from 'libphonenumber-js/max';
import type { RunRequestBody, SystemCapabilities } from './types.ts';

export interface EngineServerOptions {
  port?: number;
  workspaceRoot?: string;
  dataDir?: string;
  token?: string;
  ephemeralToken?: boolean;
  allowedOrigins?: string[];
  rateLimitPerMin?: number;
}

export interface EngineServerHandle {
  server: http.Server;
  port: number;
  host: string;
  token: string;
  tokenPath: string | null;
  ephemeralToken: boolean;
  capabilities: SystemCapabilities;
  runner: EngineRunner;
  close: () => Promise<void>;
}

export function createEngineServer(options: EngineServerOptions = {}): EngineServerHandle {
  const workspaceRoot = path.resolve(options.workspaceRoot || process.cwd());
  const dataDir = path.resolve(options.dataDir || path.join(os.homedir(), '.credentia'));
  const binDir = path.join(dataDir, 'bin');

  fs.mkdirSync(workspaceRoot, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(binDir, { recursive: true, mode: 0o755 });

  const ephemeral = options.ephemeralToken === true;
  const tokenInfo = options.token
    ? { token: options.token, tokenPath: null as string | null, created: false }
    : ephemeral
      ? { token: generateEphemeralToken(), tokenPath: null as string | null, created: true }
      : loadOrCreateEngineToken(dataDir);

  const extraOrigins = new Set<string>(options.allowedOrigins || []);
  const rateLimitPerMin = options.rateLimitPerMin || DEFAULT_RATE_LIMIT_PER_MIN;
  const apiLimiter = new EngineRateLimiter(rateLimitPerMin, 60_000);
  const authFailLimiter = new EngineRateLimiter(15, 60_000);
  const maxConcurrentRuns = computeMaxConcurrentRuns();

  let capabilities = detectSystemCapabilities(workspaceRoot, dataDir, binDir, {
    ephemeralToken: ephemeral,
    activeRuns: 0,
  });
  const runner = new EngineRunner(dataDir, workspaceRoot);
  const osintgram = new OsintgramManager({ dataDir });
  const asciiPixel = new AsciiPixelManager(dataDir);
  const vulnMaster = new WebVulnMasterManager(binDir);
  let shutdownRequested = false;

  const closeEngine = async () => {
    runner.shutdownAll();
    osintgram.shutdownAll();
    asciiPixel.shutdownAll();
    vulnMaster.shutdownAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };

  const server = http.createServer(async (req, res) => {
    try {
      // Enforce loopback-only source address
      const remoteAddr = req.socket.remoteAddress || 'unknown';
      if (!isLoopbackRemoteAddress(remoteAddr)) {
        return sendJson(res, 403, { error: 'Loopback access only (127.0.0.1).' });
      }

      if (!applyCorsHeaders(req, res, extraOrigins)) {
        return sendJson(res, 403, { error: 'Origin not allowed by Credentia Local Engine CORS policy.' });
      }

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url || '/', `http://${ENGINE_HOST}`);
      const pathname = url.pathname.replace(/\/+$/, '') || '/';

      // Minimal unauthenticated liveness check (exposes zero secrets/paths)
      if (req.method === 'GET' && pathname === '/v1/health') {
        return sendJson(res, 200, {
          ok: true,
          name: 'credentia-engine',
          version: ENGINE_VERSION,
          ephemeralToken: ephemeral,
        });
      }

      // Per-minute loopback request rate limit
      const rateDecision = apiLimiter.check(remoteAddr);
      res.setHeader('X-RateLimit-Limit', String(rateDecision.limit));
      res.setHeader('X-RateLimit-Remaining', String(rateDecision.remaining));
      if (!rateDecision.allowed) {
        res.setHeader('Retry-After', String(rateDecision.retryAfterSec));
        return sendJson(res, 429, {
          error: `Rate limit exceeded (${rateDecision.limit} requests/min). Retry in ${rateDecision.retryAfterSec}s.`,
        });
      }

      // All other endpoints strictly require Bearer token authentication
      if (!verifyBearerToken(req.headers.authorization, tokenInfo.token)) {
        const failDecision = authFailLimiter.check(remoteAddr);
        if (!failDecision.allowed) {
          res.setHeader('Retry-After', String(failDecision.retryAfterSec));
          return sendJson(res, 429, {
            error: `Too many invalid authentication attempts. Wait ${failDecision.retryAfterSec}s before retrying.`,
          });
        }
        return sendJson(res, 401, {
          error: 'Unauthorized. Provide the Bearer token displayed in your Credentia Engine terminal.',
        });
      }

      // Live resource telemetry (CPU, RAM, disk, concurrency, uptime)
      if (req.method === 'GET' && pathname === '/v1/resources') {
        return sendJson(
          res,
          200,
          collectResourceMetrics(dataDir, runner.activeCount(), rateLimitPerMin)
        );
      }

      // Clean authenticated engine shutdown requested by browser disconnect/stop
      if (req.method === 'POST' && pathname === '/v1/shutdown') {
        if (!shutdownRequested) {
          shutdownRequested = true;
          sendJson(res, 200, { ok: true, message: 'Shutting down Credentia Local Engine cleanly.' });
          setTimeout(() => {
            void closeEngine().finally(() => {
              if (process.env.CREDENTIA_ENGINE_NO_EXIT !== '1') {
                process.exit(0);
              }
            });
          }, 150).unref();
          return;
        }
        return sendJson(res, 200, { ok: true, message: 'Shutdown already in progress.' });
      }

      // System capabilities manifest
      if (req.method === 'GET' && pathname === '/v1/system') {
        if (url.searchParams.get('refresh') === '1') {
          capabilities = detectSystemCapabilities(workspaceRoot, dataDir, binDir, {
            ephemeralToken: ephemeral,
            activeRuns: runner.activeCount(),
          });
        } else {
          capabilities = {
            ...capabilities,
            resources: collectResourceMetrics(dataDir, runner.activeCount(), rateLimitPerMin),
          };
        }
        return sendJson(res, 200, capabilities);
      }

      // Tool status directory
      if (req.method === 'GET' && pathname === '/v1/tools') {
        const probe = url.searchParams.get('probe') !== '0';
        const tools = listAdapters().map((adapter) => buildToolStatus(adapter, capabilities, probe));
        return sendJson(res, 200, {
          capabilities,
          total: tools.length,
          installed: tools.filter((t) => t.state === 'installed' || t.state === 'permission_required').length,
          tools,
        });
      }

      // Single tool status
      const toolDetailMatch = /^\/v1\/tools\/([a-z0-9-]+)$/.exec(pathname);
      if (req.method === 'GET' && toolDetailMatch) {
        const adapter = getAdapterById(toolDetailMatch[1]);
        if (!adapter) return sendJson(res, 404, { error: 'Tool adapter not found.' });
        return sendJson(res, 200, buildToolStatus(adapter, capabilities, true));
      }

      // Install tool from official GitHub release (with SHA-256 verification)
      const installMatch = /^\/v1\/tools\/([a-z0-9-]+)\/install$/.exec(pathname);
      if (req.method === 'POST' && installMatch) {
        const adapter = getAdapterById(installMatch[1]);
        if (!adapter) return sendJson(res, 404, { error: 'Tool adapter not found.' });
        const result = await installToolFromOfficialRelease(adapter, capabilities);
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      // Execute tool action
      const runMatch = /^\/v1\/tools\/([a-z0-9-]+)\/run$/.exec(pathname);
      if (req.method === 'POST' && runMatch) {
        const adapter = getAdapterById(runMatch[1]);
        if (!adapter) return sendJson(res, 404, { error: 'Tool adapter not found.' });

        const status = buildToolStatus(adapter, capabilities, false);
        if (adapter.externalServer) {
          return sendJson(res, 403, { error: status.statusMessage });
        }
        if (status.state === 'unsupported') {
          return sendJson(res, 400, { error: status.statusMessage });
        }
        const found = findBinary(adapter.binaryNames, binDir);
        if (!found) {
          return sendJson(res, 409, {
            error: `${adapter.name} is not installed on this machine.`,
            recommendedInstallCommand: status.recommendedInstallCommand,
          });
        }
        if (!adapter.buildInvocation) {
          return sendJson(res, 400, { error: `${adapter.name} does not expose automated actions.` });
        }

        const body = (await readJsonBody(req)) as unknown as RunRequestBody;
        const actionId = typeof body.actionId === 'string' ? body.actionId.trim() : '';
        const action = adapter.actions.find((a) => a.id === actionId);
        if (!action) {
          return sendJson(res, 400, { error: `Unknown action "${actionId}" for ${adapter.name}.` });
        }

        if (action.requiresTargetAuth && body.authorizationConfirmed !== true) {
          return sendJson(res, 403, {
            error: 'Active scanning requires explicit authorizationConfirmed: true and a valid target scope.',
          });
        }
        if (action.requiresPrivilege && !capabilities.isPrivileged) {
          return sendJson(res, 403, {
            error: `${adapter.name} action "${action.id}" requires elevated OS privileges.`,
          });
        }

        let invocation;
        try {
          invocation = adapter.buildInvocation(actionId, body.params || {}, {
            workspaceRoot,
            resolveWorkspacePath: (raw, mustExist = true) => resolveWorkspacePath(workspaceRoot, raw, mustExist),
          });
        } catch (err) {
          return sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Invalid tool parameters.',
          });
        }

        if (runner.activeCount() >= maxConcurrentRuns) {
          return sendJson(res, 429, {
            error: `Concurrent execution limit reached (${maxConcurrentRuns} active job${maxConcurrentRuns === 1 ? '' : 's'}). Wait for a job to finish or cancel one before starting another.`,
          });
        }

        const record = runner.startRun({
          adapter,
          binaryPath: found.path,
          actionId,
          args: invocation.args,
          commandPreview: invocation.preview,
          targetScope: invocation.targetScope || null,
          authorizationConfirmed: body.authorizationConfirmed === true,
          timeoutSec: typeof body.timeoutSec === 'number' ? body.timeoutSec : invocation.timeoutSec,
        });

        return sendJson(res, 202, { runId: record.runId, run: record });
      }

      // Run history list
      if (req.method === 'GET' && pathname === '/v1/runs') {
        const toolId = url.searchParams.get('toolId') || undefined;
        return sendJson(res, 200, { runs: runner.listRuns(toolId) });
      }

      // Run detail
      const runDetailMatch = /^\/v1\/runs\/([a-zA-Z0-9-]+)$/.exec(pathname);
      if (req.method === 'GET' && runDetailMatch) {
        const run = runner.getRun(runDetailMatch[1]);
        if (!run) return sendJson(res, 404, { error: 'Run record not found.' });
        return sendJson(res, 200, run);
      }

      // Live SSE stream for a run (Bearer token via header + fetch ReadableStream on client)
      const streamMatch = /^\/v1\/runs\/([a-zA-Z0-9-]+)\/stream$/.exec(pathname);
      if (req.method === 'GET' && streamMatch) {
        const runId = streamMatch[1];
        const snapshot = runner.getRun(runId);
        if (!snapshot) return sendJson(res, 404, { error: 'Run record not found.' });

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-store',
          Connection: 'keep-alive',
          'X-Content-Type-Options': 'nosniff',
        });

        const sendEvt = (payload: unknown) => {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        };

        sendEvt({ type: 'snapshot', runId, record: snapshot, ts: new Date().toISOString() });

        if (snapshot.status !== 'running') {
          sendEvt({
            type: 'done',
            runId,
            status: snapshot.status,
            exitCode: snapshot.exitCode,
            summary: snapshot.summary,
            errorMessage: snapshot.errorMessage,
            record: snapshot,
            ts: new Date().toISOString(),
          });
          res.end();
          return;
        }

        const unsub = runner.subscribe(runId, (evt) => {
          sendEvt(evt);
          if (evt.type === 'done') {
            unsub();
            res.end();
          }
        });

        req.on('close', () => {
          unsub();
        });
        return;
      }

      // Cancel running execution
      const cancelMatch = /^\/v1\/runs\/([a-zA-Z0-9-]+)\/cancel$/.exec(pathname);
      if (req.method === 'POST' && cancelMatch) {
        const result = runner.cancelRun(cancelMatch[1]);
        if (!result.record) return sendJson(res, 404, { error: 'Run record not found.' });
        return sendJson(res, 200, result);
      }

      /* -------- Osintgram Base-Mode Endpoints (Loopback + Bearer Auth) -------- */
      if (pathname === '/v1/osintgram/status' && req.method === 'GET') {
        return sendJson(res, 200, osintgram.getStatus());
      }
      if (pathname === '/v1/osintgram/install' && req.method === 'POST') {
        const result = await osintgram.installBaseMode();
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (pathname === '/v1/osintgram/commands' && req.method === 'GET') {
        const result = osintgram.callBridgeSync('commands', {});
        return sendJson(res, result.ok ? 200 : 409, result);
      }
      if (pathname === '/v1/osintgram/credentials' && req.method === 'GET') {
        const result = osintgram.callBridgeSync('token_status', {});
        return sendJson(res, result.ok ? 200 : 409, result);
      }
      if (pathname === '/v1/osintgram/credentials/hikerapi' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = osintgram.callBridgeSync('token_save', {
          token: typeof body.token === 'string' ? body.token : '',
          verify: body.verify !== false,
        });
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (pathname === '/v1/osintgram/credentials/verify' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = osintgram.callBridgeSync('token_verify', {
          token: typeof body.token === 'string' ? body.token : '',
        });
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (pathname === '/v1/osintgram/credentials/hikerapi' && req.method === 'DELETE') {
        const result = osintgram.callBridgeSync('token_delete', {});
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (pathname === '/v1/osintgram/estimate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = osintgram.callBridgeSync('estimate', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (pathname === '/v1/osintgram/cache' && req.method === 'GET') {
        const result = osintgram.callBridgeSync('cache_stats', {});
        return sendJson(res, result.ok ? 200 : 409, result);
      }
      if (pathname === '/v1/osintgram/cache' && req.method === 'DELETE') {
        const result = osintgram.callBridgeSync('cache_clear', {});
        return sendJson(res, result.ok ? 200 : 409, result);
      }
      if (pathname === '/v1/osintgram/dossiers' && req.method === 'GET') {
        const target = url.searchParams.get('target') || undefined;
        const result = osintgram.callBridgeSync('dossier_list', { target });
        return sendJson(res, result.ok ? 200 : 409, result);
      }
      if (pathname === '/v1/osintgram/dossiers/diff' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = osintgram.callBridgeSync('dossier_diff', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      const ogDossierMatch = /^\/v1\/osintgram\/dossiers\/([^/]+)\/([^/]+)$/.exec(pathname);
      if (ogDossierMatch && (req.method === 'GET' || req.method === 'DELETE')) {
        const target = decodeURIComponent(ogDossierMatch[1]);
        const id = decodeURIComponent(ogDossierMatch[2]);
        const action = req.method === 'GET' ? 'dossier_get' : 'dossier_delete';
        const result = osintgram.callBridgeSync(action, { target, id });
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (pathname === '/v1/osintgram/export' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = osintgram.callBridgeSync('export', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (pathname === '/v1/osintgram/run' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (body.authorizationConfirmed !== true) {
          return sendJson(res, 403, {
            error: 'Explicit public-information authorization confirmation (authorizationConfirmed: true) is required.',
          });
        }
        const calls = Array.isArray(body.calls) ? (body.calls as Array<{ name: string; args?: Record<string, unknown> }>) : [];
        if (calls.length === 0) {
          return sendJson(res, 400, { error: 'Select at least one Osintgram command to execute.' });
        }
        const record = osintgram.startRun({
          target: typeof body.target === 'string' ? body.target : undefined,
          backend: body.backend === 'hikerapi' || body.backend === 'instagrapi' ? body.backend : null,
          calls,
          maxCalls: typeof body.maxCalls === 'number' ? body.maxCalls : null,
          cacheTtlSeconds: typeof body.cacheTtlSeconds === 'number' ? body.cacheTtlSeconds : undefined,
          saveDossier: body.saveDossier !== false,
          authorizationConfirmed: true,
        });
        return sendJson(res, 202, { runId: record.runId, run: record });
      }
      if (pathname === '/v1/osintgram/runs' && req.method === 'GET') {
        return sendJson(res, 200, { runs: osintgram.listRuns() });
      }
      const ogRunMatch = /^\/v1\/osintgram\/runs\/([a-zA-Z0-9-]+)$/.exec(pathname);
      if (ogRunMatch && req.method === 'GET') {
        const run = osintgram.getRun(ogRunMatch[1]);
        if (!run) return sendJson(res, 404, { error: 'Osintgram run not found.' });
        return sendJson(res, 200, run);
      }
      const ogStreamMatch = /^\/v1\/osintgram\/runs\/([a-zA-Z0-9-]+)\/stream$/.exec(pathname);
      if (ogStreamMatch && req.method === 'GET') {
        const runId = ogStreamMatch[1];
        const snapshot = osintgram.getRun(runId);
        if (!snapshot) return sendJson(res, 404, { error: 'Osintgram run not found.' });

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-store',
          Connection: 'keep-alive',
          'X-Content-Type-Options': 'nosniff',
        });
        const sendEvt = (payload: unknown) => {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        };
        sendEvt({ type: 'snapshot', runId, record: snapshot, ts: new Date().toISOString() });
        if (snapshot.status !== 'running') {
          sendEvt({ type: 'stream_end', status: snapshot.status, error: snapshot.errorMessage, record: snapshot, ts: new Date().toISOString() });
          res.end();
          return;
        }
        const unsub = osintgram.subscribe(runId, (evt) => {
          sendEvt(evt);
          if (evt.type === 'stream_end') {
            unsub();
            res.end();
          }
        });
        req.on('close', () => unsub());
        return;
      }
      const ogCancelMatch = /^\/v1\/osintgram\/runs\/([a-zA-Z0-9-]+)\/cancel$/.exec(pathname);
      if (ogCancelMatch && req.method === 'POST') {
        const result = osintgram.cancelRun(ogCancelMatch[1]);
        if (!result.record) return sendJson(res, 404, { error: 'Osintgram run not found.' });
        return sendJson(res, 200, result);
      }

      /* -------- Native Local Intelligence Endpoints (Loopback + Bearer Auth) -------- */
      if (pathname === '/v1/intel/ip' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const query =
          typeof body.query === 'string'
            ? body.query
            : typeof body.ip === 'string'
            ? body.ip
            : '';
        const ac = new AbortController();
        req.on('close', () => ac.abort());
        const report = await performIpIntelligence({
          query,
          signal: ac.signal,
          executionContext: 'local-engine',
        });
        return sendJson(res, 200, { ok: true, ...report });
      }

      if (pathname === '/v1/intel/phone' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const defaultCountry =
          typeof body.defaultCountry === 'string' && /^[A-Z]{2}$/.test(body.defaultCountry.trim().toUpperCase())
            ? (body.defaultCountry.trim().toUpperCase() as CountryCode)
            : undefined;
        if (typeof body.batchText === 'string' && body.batchText.trim()) {
          const results = analyzePhoneBatch(body.batchText, defaultCountry);
          return sendJson(res, 200, { ok: true, mode: 'batch', results, executedVia: 'local-engine' });
        }
        const phone = typeof body.phone === 'string' ? body.phone : '';
        const result = analyzePhoneNumber(phone, defaultCountry);
        return sendJson(res, 200, { ok: true, mode: 'single', result, executedVia: 'local-engine' });
      }

      if (pathname === '/v1/intel/email' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const ac = new AbortController();
        req.on('close', () => ac.abort());
        const report = await performEmailIntelligence({
          email: typeof body.email === 'string' ? body.email : '',
          customDkimSelector:
            typeof body.customDkimSelector === 'string' ? body.customDkimSelector : undefined,
          includeExternalEmailBreachCheck: body.includeExternalEmailBreachCheck === true,
          authorizationConfirmed: body.authorizationConfirmed === true,
          signal: ac.signal,
          executionContext: 'local-engine',
        });
        return sendJson(res, 200, { ok: true, ...report });
      }

      if (pathname === '/v1/intel/exposure' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const ac = new AbortController();
        req.on('close', () => ac.abort());
        const targetKind =
          body.targetKind === 'email' || body.targetKind === 'domain' || body.targetKind === 'ip'
            ? (body.targetKind as ExposureTargetKind)
            : undefined;
        const report = await performExposureIntelligence({
          target: typeof body.target === 'string' ? body.target : '',
          targetKind,
          authorizationConfirmed: body.authorizationConfirmed === true,
          signal: ac.signal,
          executionContext: 'local-engine',
        });
        return sendJson(res, 200, { ok: true, ...report });
      }

      /* -------- Native Social Media Viewer & Local yt-dlp Download Endpoints -------- */
      if (pathname === '/v1/media/inspect' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetUrl = typeof body.url === 'string' ? body.url : '';
        const ac = new AbortController();
        req.on('close', () => ac.abort());
        const [report, local] = await Promise.all([
          inspectSocialMediaUrl({ url: targetUrl, signal: ac.signal, executionContext: 'local-engine' }),
          probeYtDlpMedia(targetUrl, binDir),
        ]);
        if (local.ytDlpTitle && !report.title) report.title = local.ytDlpTitle;
        if (local.ytDlpUploader && !report.authorName) report.authorName = local.ytDlpUploader;
        if (local.ytDlpDurationSec && !report.durationSec) report.durationSec = local.ytDlpDurationSec;
        if (local.ytDlpDescription && !report.postText) report.postText = local.ytDlpDescription;
        return sendJson(res, 200, { ok: true, ...report, localYtDlp: local });
      }

      if (pathname === '/v1/media/download' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetUrl = typeof body.url === 'string' ? body.url : '';
        const formatId = typeof body.formatId === 'string' ? body.formatId : undefined;
        const audioOnly = body.audioOnly === true;
        const result = await downloadWithYtDlp({
          url: targetUrl,
          dataDir,
          binDir,
          formatId,
          audioOnly,
        });
        return sendJson(res, 200, result);
      }

      /* -------- Web Vulnerability Master Orchestrator (Loopback + Bearer Auth) -------- */
      if (pathname === '/v1/vuln-master/tools' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, tools: vulnMaster.getAvailableCliTools() });
      }
      if (pathname === '/v1/vuln-master/run' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const urlStr = typeof body.url === 'string' ? body.url.trim() : '';
        const profileRaw = typeof body.profile === 'string' ? body.profile : 'standard';
        const profile: AssessmentProfile =
          profileRaw === 'passive' || profileRaw === 'active' ? profileRaw : 'standard';
        const job = vulnMaster.startJob({
          url: urlStr,
          profile,
          authorizationConfirmed: body.authorizationConfirmed === true,
        });
        return sendJson(res, 202, { ok: true, jobId: job.jobId, job });
      }
      const vmJobMatch = /^\/v1\/vuln-master\/jobs\/([a-zA-Z0-9-]+)$/.exec(pathname);
      if (vmJobMatch && req.method === 'GET') {
        const job = vulnMaster.getJob(vmJobMatch[1]);
        if (!job) return sendJson(res, 404, { error: 'Assessment job not found.' });
        return sendJson(res, 200, job);
      }
      const vmStreamMatch = /^\/v1\/vuln-master\/jobs\/([a-zA-Z0-9-]+)\/stream$/.exec(pathname);
      if (vmStreamMatch && req.method === 'GET') {
        const jobId = vmStreamMatch[1];
        const snapshot = vulnMaster.getJob(jobId);
        if (!snapshot) return sendJson(res, 404, { error: 'Assessment job not found.' });
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-store',
          Connection: 'keep-alive',
          'X-Content-Type-Options': 'nosniff',
        });
        const sendEvt = (payload: unknown) => res.write(`data: ${JSON.stringify(payload)}\n\n`);
        sendEvt({ type: 'snapshot', job: snapshot });
        if (snapshot.status !== 'running') {
          sendEvt({ type: 'done', job: snapshot });
          res.end();
          return;
        }
        const unsub = vulnMaster.subscribe(jobId, (evt) => {
          sendEvt(evt);
          if (evt.type === 'done') {
            unsub();
            res.end();
          }
        });
        req.on('close', () => unsub());
        return;
      }
      const vmCancelMatch = /^\/v1\/vuln-master\/jobs\/([a-zA-Z0-9-]+)\/cancel$/.exec(pathname);
      if (vmCancelMatch && req.method === 'POST') {
        const result = vulnMaster.cancelJob(vmCancelMatch[1]);
        if (!result.job) return sendJson(res, 404, { error: 'Assessment job not found.' });
        return sendJson(res, 200, result);
      }

      /* -------- Ascii-Pixel Python Studio (Loopback + Bearer Auth) -------- */
      if (pathname === '/v1/ascii-pixel/status' && req.method === 'GET') {
        return sendJson(res, 200, asciiPixel.getStatus());
      }
      if (pathname === '/v1/ascii-pixel/install' && req.method === 'POST') {
        const result = await asciiPixel.install();
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (pathname === '/v1/ascii-pixel/render' && req.method === 'POST') {
        const body = await readJsonBody(req, 60 * 1024 * 1024);
        const result = await asciiPixel.render({
          inputBase64: typeof body.inputBase64 === 'string' ? body.inputBase64 : '',
          inputExt: typeof body.inputExt === 'string' ? body.inputExt : 'mp4',
          format: body.format === 'png' || body.format === 'gif' ? body.format : 'mp4',
          mode: body.mode === 'mono' ? 'mono' : 'rgb',
          cols: typeof body.cols === 'number' ? body.cols : undefined,
          charset: typeof body.charset === 'string' ? body.charset : undefined,
          fgColor: typeof body.fgColor === 'string' ? body.fgColor : undefined,
          bgColor: typeof body.bgColor === 'string' ? body.bgColor : undefined,
          contrast: typeof body.contrast === 'number' ? body.contrast : undefined,
          brightness: typeof body.brightness === 'number' ? body.brightness : undefined,
          fps: typeof body.fps === 'number' ? body.fps : undefined,
          cellWidth: typeof body.cellWidth === 'number' ? body.cellWidth : undefined,
          preserveAudio: body.preserveAudio !== false,
        });
        if (!result.ok || !result.filePath || !result.mimeType || !result.filename) {
          return sendJson(res, 400, { error: result.error || 'ASCII render failed.' });
        }
        const targetFile = result.filePath;
        res.writeHead(200, {
          'Content-Type': result.mimeType,
          'Content-Disposition': `attachment; filename="${result.filename}"`,
          'Content-Length': String(result.sizeBytes || 0),
          'X-Ascii-Job-Id': result.jobId,
          'X-Content-Type-Options': 'nosniff',
        });
        const stream = fs.createReadStream(targetFile);
        const cleanup = () => {
          fs.rmSync(path.dirname(targetFile), { recursive: true, force: true });
        };
        stream.on('close', cleanup);
        stream.on('error', () => {
          cleanup();
          res.end();
        });
        stream.pipe(res);
        return;
      }
      if (pathname === '/v1/ascii-pixel/cancel' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const jobId = typeof body.jobId === 'string' ? body.jobId : '';
        return sendJson(res, 200, { ok: asciiPixel.cancel(jobId) });
      }

      return sendJson(res, 404, { error: 'Endpoint not found.' });
    } catch (err) {
      const status = (err as { status?: number })?.status || 500;
      const message = err instanceof Error ? err.message : 'Unexpected engine error.';
      return sendJson(res, status, { error: message });
    }
  });

  const requestedPort = options.port ?? DEFAULT_ENGINE_PORT;

  return {
    server,
    port: requestedPort,
    host: ENGINE_HOST,
    token: tokenInfo.token,
    tokenPath: tokenInfo.tokenPath,
    ephemeralToken: ephemeral,
    capabilities,
    runner,
    close: closeEngine,
  };
}

function parseCliArgs(argv: string[]) {
  let check = false;
  let printToken = false;
  let ephemeralToken = process.env.CREDENTIA_ENGINE_EPHEMERAL === '1';
  let port = Number(process.env.CREDENTIA_ENGINE_PORT) || DEFAULT_ENGINE_PORT;
  let workspace = process.env.CREDENTIA_WORKSPACE || process.cwd();
  let dataDir = process.env.CREDENTIA_DATA_DIR || path.join(os.homedir(), '.credentia');
  const allowedOrigins: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') check = true;
    else if (arg === '--print-token') printToken = true;
    else if (arg === '--ephemeral-token') ephemeralToken = true;
    else if (arg === '--port' && argv[i + 1]) port = Number(argv[++i]) || DEFAULT_ENGINE_PORT;
    else if (arg === '--workspace' && argv[i + 1]) workspace = argv[++i];
    else if (arg === '--data-dir' && argv[i + 1]) dataDir = argv[++i];
    else if (arg === '--allowed-origin' && argv[i + 1]) allowedOrigins.push(argv[++i]);
  }
  return { check, printToken, ephemeralToken, port, workspace, dataDir, allowedOrigins };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.check) {
    const binDir = path.join(args.dataDir, 'bin');
    const caps = detectSystemCapabilities(args.workspace, args.dataDir, binDir);
    const statuses = listAdapters().map((a) => buildToolStatus(a, caps, false));
    const counts = {
      installed: statuses.filter((s) => s.state === 'installed').length,
      available: statuses.filter((s) => s.state === 'available').length,
      missing_dependency: statuses.filter((s) => s.state === 'missing_dependency').length,
      permission_required: statuses.filter((s) => s.state === 'permission_required').length,
      unsupported: statuses.filter((s) => s.state === 'unsupported').length,
      external_server: statuses.filter((s) => s.state === 'external_server').length,
    };
    console.log(
      JSON.stringify(
        {
          ok: true,
          engineVersion: caps.engineVersion,
          os: caps.os,
          arch: caps.arch,
          isContainer: caps.isContainer,
          workspaceRoot: caps.workspaceRoot,
          packageManagers: caps.packageManagers,
          runtimes: caps.runtimes,
          resources: caps.resources,
          adapterCount: statuses.length,
          statusCounts: counts,
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  const handle = createEngineServer({
    port: args.port,
    workspaceRoot: args.workspace,
    dataDir: args.dataDir,
    ephemeralToken: args.ephemeralToken,
    allowedOrigins: args.allowedOrigins,
  });

  if (args.printToken) {
    console.log(handle.token);
    process.exit(0);
  }

  handle.server.listen(handle.port, handle.host, () => {
    const url = `http://${handle.host}:${handle.port}`;
    console.log('');
    console.log('==============================================================');
    console.log(`  Credentia Local Engine v${ENGINE_VERSION}`);
    console.log('==============================================================');
    console.log(`  Loopback URL : ${url}`);
    console.log(`  Bearer Token : ${handle.token}`);
    console.log(`  Token Mode   : ${handle.ephemeralToken ? 'ephemeral (cleared on exit)' : handle.tokenPath || 'custom'}`);
    console.log(`  OS / Arch    : ${handle.capabilities.os}/${handle.capabilities.arch}${handle.capabilities.isContainer ? ' (container)' : ''}`);
    console.log(`  Resources    : ${handle.capabilities.resources.cpuCores} CPU · ${Math.round(handle.capabilities.resources.ramTotalBytes / (1024 ** 3))} GB RAM · max ${handle.capabilities.resources.maxConcurrentRuns} concurrent`);
    console.log(`  Workspace    : ${handle.capabilities.workspaceRoot}`);
    console.log('  Security     : loopback-only · strict CORS · rate-limited · shell:false');
    console.log('--------------------------------------------------------------');
    console.log('  Paste the URL and Bearer Token into https://credentia-hq.vercel.app/engine');
    console.log('  Keep this terminal open. Press Ctrl+C or close window to stop.');
    console.log('==============================================================');
    console.log('');
  });

  const onStop = () => {
    console.log('\nStopping Credentia Local Engine cleanly...');
    handle.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', onStop);
  process.on('SIGTERM', onStop);
  process.on('SIGHUP', onStop);
}

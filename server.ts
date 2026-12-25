import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import dotenv from 'dotenv';
import {
  ALLOWED_DNS_TYPES,
  checkRateLimit,
  extractClientIp,
  fetchHeadersSafely,
  getSecurityHeaders,
  isPrivateHost,
  isValidDomainName,
  normalizeTargetUrl,
} from './api/_security.ts';
import { performDnsSslAudit } from './api/_dnsSsl.ts';
import { runOsvDependencyAudit, validatePackageQueryInput } from './api/_dependencyAudit.ts';
import { performIpIntelligence } from './api/_ipIntel.ts';
import { performEmailIntelligence } from './api/_emailIntel.ts';
import { performExposureIntelligence } from './api/_exposureIntel.ts';
import {
  fetchAllowlistedMediaStream,
  inspectSocialMediaUrl,
  MAX_STREAM_PROXY_BYTES,
  runHostYtDlpDownload,
} from './api/_socialMedia.ts';
import { runWebVulnMasterAssessment } from './api/_webVulnMaster.ts';
import type { AssessmentProfile } from './src/utils/webVulnMaster.ts';
import type { ExposureTargetKind } from './src/utils/exposureIntelligence.ts';
import {
  clearWebhookSession,
  getWebhookSessionEvents,
  recordWebhookEvent,
} from './api/_webhookStore.ts';

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Hide Express fingerprint and trust first proxy hop cleanly
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Strict security headers on all responses
  app.use((_req, res, next) => {
    const headers = getSecurityHeaders(isProd);
    for (const [k, v] of Object.entries(headers)) {
      res.setHeader(k, v);
    }
    next();
  });

  // Preserve exact raw payload bytes (up to 64KB) for webhook HMAC signature verification
  app.use('/api/tools/webhook/:sessionId', express.raw({ type: '*/*', limit: '64kb' }));

  // Strict JSON body parsing limit for all other endpoints
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/tools/webhook/')) {
      return next();
    }
    return express.json({ limit: '16kb' })(req, res, next);
  });

  // Malformed JSON / size error guard
  app.use((err: Error & { status?: number; type?: string }, req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.parse.failed' || err?.status === 400) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    if (err?.type === 'entity.too.large') {
      const limitLabel = req.path.startsWith('/api/tools/webhook/') ? '64KB' : '16KB';
      return res.status(413).json({ error: `Request payload exceeds ${limitLabel} limit.` });
    }
    next(err);
  });

  // Same-origin / restrictive CORS handling on /api routes
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (origin && typeof origin === 'string' && typeof host === 'string') {
      try {
        const originHost = new URL(origin).host;
        const primaryHost = host.split(',')[0].trim();
        if (originHost === primaryHost) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        }
      } catch {
        // Ignore malformed Origin headers
      }
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Per-IP rate limiter for proxy endpoints (30 requests / minute)
  const proxyRateLimit = (bucketName: string, limit = 30) => {
    return (req: Request, res: Response, next: NextFunction) => {
      const ip = extractClientIp(req.headers, req.socket.remoteAddress);
      const status = checkRateLimit(`${bucketName}:${ip}`, limit, 60_000);
      res.setHeader('X-RateLimit-Limit', String(limit));
      res.setHeader('X-RateLimit-Remaining', String(status.remaining));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(status.resetAt / 1000)));
      if (!status.allowed) {
        return res.status(429).json({
          error: 'Rate limit exceeded. Please wait a moment before running another network inspection.',
        });
      }
      next();
    };
  };

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      service: 'credentia-tools',
      mode: 'stateless-zero-retention',
      timestamp: new Date().toISOString(),
    });
  });

  // Stateless HTTP Security Header Scanner proxy (SSRF-hardened with manual redirect validation & DNS check)
  app.post('/api/check-headers', proxyRateLimit('headers', 25), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawUrl = req.body?.url;
    if (!rawUrl || typeof rawUrl !== 'string') {
      return res.status(400).json({ error: 'A valid HTTP or HTTPS URL string is required.' });
    }

    const validated = normalizeTargetUrl(rawUrl);
    if (!validated.url) {
      return res.status(validated.status || 400).json({ error: validated.error || 'Invalid target URL.' });
    }

    try {
      const result = await fetchHeadersSafely(validated.url);
      return res.json({
        success: true,
        ...result,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; name?: string; message?: string };
      const status = errorObj?.status || 502;
      const isTimeout = errorObj?.name === 'AbortError';
      const safeMessage =
        status === 403
          ? errorObj.message || 'Inspection of internal or restricted hosts is prohibited.'
          : isTimeout
          ? 'Target server connection timed out after 6 seconds.'
          : status === 502 && errorObj.message
          ? errorObj.message
          : 'Unable to reach target host. Verify the domain exists and accepts connections.';

      return res.status(status).json({ error: safeMessage });
    }
  });

  // Stateless DNS over HTTPS resolver proxy (Cloudflare DoH)
  app.get('/api/dns', proxyRateLimit('dns', 45), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawName = req.query.name;
    const rawType = typeof req.query.type === 'string' ? req.query.type.trim().toUpperCase() : 'A';

    if (!rawName || typeof rawName !== 'string') {
      return res.status(400).json({ error: 'Domain name query parameter is required.' });
    }

    if (!ALLOWED_DNS_TYPES.has(rawType)) {
      return res.status(400).json({
        error: `Unsupported DNS record type "${rawType}". Allowed: ${Array.from(ALLOWED_DNS_TYPES).join(', ')}.`,
      });
    }

    const cleanDomain = rawName
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .split(':')[0]
      .replace(/\.+$/, '');

    if (isPrivateHost(cleanDomain)) {
      return res.status(403).json({ error: 'Resolution of internal or private network hosts is prohibited.' });
    }

    if (!isValidDomainName(cleanDomain)) {
      return res.status(400).json({ error: 'Enter a valid domain name (e.g., example.com).' });
    }

    try {
      const dohUrl = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(cleanDomain)}&type=${encodeURIComponent(rawType)}`;
      const dohRes = await fetch(dohUrl, {
        headers: { Accept: 'application/dns-json' },
        signal: AbortSignal.timeout(5000),
      });

      if (!dohRes.ok) {
        return res.status(502).json({ error: 'Upstream DNS resolver returned an unexpected error.' });
      }

      const data = await dohRes.json();
      return res.json(data);
    } catch {
      return res.status(502).json({ error: 'DNS lookup failed or upstream resolver timed out.' });
    }
  });

  // Domain DNS & SSL Certificate Auditor (SSRF-hardened + ownership confirmation required)
  app.post('/api/tools/dns-ssl', proxyRateLimit('dns-ssl', 20), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const domain = typeof req.body?.domain === 'string' ? req.body.domain : '';
    const ownershipConfirmed = req.body?.ownershipConfirmed === true;
    const verifyToken = typeof req.body?.verifyToken === 'string' ? req.body.verifyToken : undefined;

    try {
      const report = await performDnsSslAudit({
        domain,
        ownershipConfirmed,
        verifyToken,
      });
      return res.json({ success: true, ...report });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Unable to complete DNS & SSL audit.',
      });
    }
  });

  // SBOM & Dependency Advisory Checker (stateless OSV.dev batch proxy)
  app.post('/api/tools/dependency-audit', proxyRateLimit('dep-audit', 20), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const packages = validatePackageQueryInput(req.body?.packages);
      const report = await runOsvDependencyAudit(packages);
      return res.json({ success: true, ...report });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Dependency advisory lookup failed.',
      });
    }
  });

  // IP Intelligence (Geolocation, ASN, direct RDAP, rDNS, VPN/Hosting & reputation)
  app.post('/api/tools/ip-intel', proxyRateLimit('ip-intel', 25), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const query =
      typeof req.body?.query === 'string'
        ? req.body.query
        : typeof req.body?.ip === 'string'
        ? req.body.ip
        : '';
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const report = await performIpIntelligence({
        query,
        signal: controller.signal,
        executionContext: 'stateless-proxy',
      });
      return res.json({ success: true, ...report });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'IP intelligence lookup failed.',
      });
    }
  });

  // Email Intelligence (MX, SPF, DKIM, DMARC, disposable detection, RDAP, DNSBL & breach catalog)
  app.post('/api/tools/email-intel', proxyRateLimit('email-intel', 20), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const customDkimSelector =
      typeof req.body?.customDkimSelector === 'string' ? req.body.customDkimSelector : undefined;
    const includeExternalEmailBreachCheck = req.body?.includeExternalEmailBreachCheck === true;
    const authorizationConfirmed = req.body?.authorizationConfirmed === true;
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const report = await performEmailIntelligence({
        email,
        customDkimSelector,
        includeExternalEmailBreachCheck,
        authorizationConfirmed,
        signal: controller.signal,
        executionContext: 'stateless-proxy',
      });
      return res.json({ success: true, ...report });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Email intelligence lookup failed.',
      });
    }
  });

  // Exposure Intelligence (Unified public breach & security reputation check)
  app.post('/api/tools/exposure-intel', proxyRateLimit('exposure-intel', 15), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const target = typeof req.body?.target === 'string' ? req.body.target : '';
    const targetKind =
      req.body?.targetKind === 'email' || req.body?.targetKind === 'domain' || req.body?.targetKind === 'ip'
        ? (req.body.targetKind as ExposureTargetKind)
        : undefined;
    const authorizationConfirmed = req.body?.authorizationConfirmed === true;
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const report = await performExposureIntelligence({
        target,
        targetKind,
        authorizationConfirmed,
        signal: controller.signal,
        executionContext: 'stateless-proxy',
      });
      return res.json({ success: true, ...report });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Exposure check failed.',
      });
    }
  });

  // Social Media Viewer & Downloader (metadata inspect + strict CDN-allowlisted preview/download proxy)
  app.post('/api/tools/social-media', proxyRateLimit('social-inspect', 30), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const report = await inspectSocialMediaUrl({
        url,
        signal: controller.signal,
        executionContext: 'stateless-proxy',
      });
      return res.json({ success: true, ...report });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Unable to inspect social media URL.',
      });
    }
  });

  app.get('/api/tools/social-media', proxyRateLimit('social-dl', 40), async (req, res) => {
    const action = typeof req.query.action === 'string' ? req.query.action : 'preview';
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const filename = typeof req.query.filename === 'string' ? req.query.filename : undefined;
    if (action !== 'preview' && action !== 'download') {
      return res.status(400).json({ error: 'Invalid action. Use "preview" or "download".' });
    }
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    try {
      const stream = await fetchAllowlistedMediaStream({
        url: rawUrl,
        filename,
        rangeHeader,
        maxBytes: MAX_STREAM_PROXY_BYTES,
        signal: controller.signal,
      });
      res.setHeader('Content-Type', stream.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        action === 'download'
          ? `attachment; filename="${stream.filename}"`
          : `inline; filename="${stream.filename}"`
      );
      if (stream.contentLength !== null) {
        res.setHeader('Content-Length', String(stream.contentLength));
      }
      if (stream.contentRange) {
        res.setHeader('Content-Range', stream.contentRange);
      }
      if (stream.acceptRanges) {
        res.setHeader('Accept-Ranges', stream.acceptRanges);
      } else {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      res.setHeader(
        'Cache-Control',
        action === 'preview' && stream.contentType.startsWith('image/')
          ? 'public, max-age=3600, stale-while-revalidate=86400'
          : 'no-store'
      );
      res.status(stream.status);
      if (stream.response.body) {
        const nodeStream = Readable.fromWeb(stream.response.body as unknown as NodeReadableStream);
        nodeStream.on('error', () => {
          if (!res.headersSent) res.status(502).end();
          else res.end();
        });
        return nodeStream.pipe(res);
      }
      return res.end();
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      res.setHeader('Cache-Control', 'no-store');
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Unable to fetch allowlisted media asset.',
      });
    }
  });

  // Safe system-code yt-dlp runner (shell: false, isolated temp dir, immediate cleanup)
  app.post('/api/tools/social-media/download', proxyRateLimit('social-ytdlp', 10), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    const presetRaw = typeof req.body?.preset === 'string' ? req.body.preset : 'best-mp4';
    const allowedPresets = new Set(['best-mp4', '1080p', '720p', 'audio-mp3']);
    const preset = (allowedPresets.has(presetRaw) ? presetRaw : 'best-mp4') as
      | 'best-mp4'
      | '1080p'
      | '720p'
      | 'audio-mp3';
    const formatId = typeof req.body?.formatId === 'string' ? req.body.formatId : undefined;

    try {
      const dl = await runHostYtDlpDownload({ url, preset, formatId });
      res.setHeader('Content-Type', dl.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(dl.sizeBytes));
      res.setHeader('Content-Disposition', `attachment; filename="${dl.filename}"`);
      const fileStream = fs.createReadStream(dl.filePath);
      const done = () => dl.cleanup();
      fileStream.on('close', done);
      fileStream.on('error', () => {
        done();
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      res.on('close', done);
      return fileStream.pipe(res);
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Unable to execute system yt-dlp download.',
      });
    }
  });

  // Web Vulnerability Master (SSRF-hardened passive/standard defensive assessment)
  app.post('/api/tools/web-vuln-master', proxyRateLimit('vuln-master', 12), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    const profileRaw = typeof req.body?.profile === 'string' ? req.body.profile : 'standard';
    const profile: AssessmentProfile =
      profileRaw === 'passive' || profileRaw === 'active' ? profileRaw : 'standard';
    const authorizationConfirmed = req.body?.authorizationConfirmed === true;
    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    try {
      const report = await runWebVulnMasterAssessment({
        url,
        profile,
        authorizationConfirmed,
        signal: controller.signal,
        executionContext: 'stateless-proxy',
      });
      return res.json({ success: true, ...report });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Unable to run Web Vulnerability Master assessment.',
      });
    }
  });

  // Ephemeral Webhook Payload Debugger (strict 64KB cap, 25 events, 15m TTL, zero persistence)
  app.all('/api/tools/webhook/:sessionId', proxyRateLimit('webhook', 60), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sessionId = String(req.params.sessionId || '');

    if (req.method === 'GET') {
      const out = getWebhookSessionEvents(sessionId);
      if (out.ok === false) {
        return res.status(out.status).json({ error: out.error });
      }
      return res.json({
        success: true,
        sessionId,
        expiresAt: out.expiresAt,
        events: out.events,
      });
    }

    if (req.method === 'DELETE') {
      const cleared = clearWebhookSession(sessionId);
      return res.json({ success: true, cleared });
    }

    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body.toString('utf8')
        : typeof req.body === 'string'
        ? req.body
        : '';
      const flatQuery: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.query || {})) {
        flatQuery[k] = Array.isArray(v) ? v.join(',') : typeof v === 'string' ? v : '';
      }
      const recorded = recordWebhookEvent({
        sessionId,
        method: req.method,
        path: req.originalUrl.split('?')[0] || `/api/tools/webhook/${sessionId}`,
        query: flatQuery,
        headers: req.headers,
        rawBody,
      });
      if (recorded.ok === false) {
        return res.status(recorded.status).json({ error: recorded.error });
      }
      return res.status(202).json({
        success: true,
        accepted: true,
        eventId: recorded.event.id,
        expiresAt: recorded.expiresAt,
      });
    }

    res.setHeader('Allow', 'GET, POST, PUT, PATCH, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  });

  // Explicit 404 JSON for unknown /api routes (prevent SPA index.html fallback)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite middleware for development or static build in production
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '1d',
        dotfiles: 'allow',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
            if (filePath.endsWith(path.sep + 'index.html')) {
              res.setHeader(
                'Link',
                '<https://credentia-hq.vercel.app/.well-known/ard.json>; rel="ard"'
              );
            }
          } else if (filePath.endsWith(`${path.sep}sw.js`)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          } else if (filePath.includes(`${path.sep}.well-known${path.sep}`) && filePath.endsWith('.json')) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'public, max-age=3600');
          } else if (filePath.endsWith('engine.ps1') || filePath.endsWith('engine.sh')) {
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (filePath.endsWith('engine-manifest.json')) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (
            filePath.includes(`${path.sep}assets${path.sep}`) &&
            /\.(js|css|woff2)$/i.test(filePath)
          ) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (/\.(png|jpg|jpeg|webp|svg|ico)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          }
        },
      })
    );
    app.use('/.well-known', (_req, res) => {
      res.status(404).json({ error: 'Well-known resource not found.' });
    });
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader(
        'Link',
        '<https://credentia-hq.vercel.app/.well-known/ard.json>; rel="ard"'
      );
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Final error handler
  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Credentia server listening on http://localhost:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer();

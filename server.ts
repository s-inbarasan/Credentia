import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'node:path';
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

  // Strict JSON body parsing limit
  app.use(express.json({ limit: '16kb' }));

  // Malformed JSON error guard
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.parse.failed' || err?.status === 400) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload exceeds 16KB limit.' });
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
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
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

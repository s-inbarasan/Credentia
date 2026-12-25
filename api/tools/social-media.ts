import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkRateLimit, extractClientIp, getSecurityHeaders } from '../_security.ts';
import {
  fetchAllowlistedMediaStream,
  inspectSocialMediaUrl,
  MAX_MEDIA_PROXY_BYTES,
} from '../_socialMedia.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secHeaders = getSecurityHeaders(true);
  for (const [k, v] of Object.entries(secHeaders)) {
    res.setHeader(k, v);
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const ip = extractClientIp(req.headers, req.socket?.remoteAddress);

  // GET: strict CDN-allowlisted thumbnail preview or direct media download
  if (req.method === 'GET') {
    const limit = checkRateLimit(`vc-social-dl:${ip}`, 40, 60_000);
    res.setHeader('X-RateLimit-Limit', '40');
    res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
    if (!limit.allowed) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
    }

    const action = typeof req.query.action === 'string' ? req.query.action : 'preview';
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const filename = typeof req.query.filename === 'string' ? req.query.filename : undefined;

    if (action !== 'preview' && action !== 'download') {
      return res.status(400).json({ error: 'Invalid action. Use "preview" or "download".' });
    }

    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;

    try {
      const stream = await fetchAllowlistedMediaStream({ url: rawUrl, filename, rangeHeader });
      const arrayBuf = await stream.response.arrayBuffer();
      if (arrayBuf.byteLength > MAX_MEDIA_PROXY_BYTES) {
        return res.status(413).json({
          error: 'File exceeds the 25 MB stateless proxy cap. Use Credentia Local Engine (yt-dlp) instead.',
        });
      }
      res.setHeader('Content-Type', stream.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        action === 'download'
          ? `attachment; filename="${stream.filename}"`
          : `inline; filename="${stream.filename}"`
      );
      if (stream.contentRange) res.setHeader('Content-Range', stream.contentRange);
      res.setHeader('Accept-Ranges', stream.acceptRanges || 'bytes');
      res.setHeader(
        'Cache-Control',
        action === 'preview' && stream.contentType.startsWith('image/')
          ? 'public, max-age=3600, stale-while-revalidate=86400'
          : 'no-store'
      );
      return res.status(stream.status).send(Buffer.from(arrayBuf));
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      res.setHeader('Cache-Control', 'no-store');
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Unable to fetch allowlisted media asset.',
      });
    }
  }

  // POST: inspect social media URL metadata & build live embed / asset manifest
  if (req.method === 'POST') {
    res.setHeader('Cache-Control', 'no-store');
    const limit = checkRateLimit(`vc-social-inspect:${ip}`, 30, 60_000);
    res.setHeader('X-RateLimit-Limit', '30');
    res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
    if (!limit.allowed) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const url = typeof body.url === 'string' ? body.url : '';
    try {
      const report = await inspectSocialMediaUrl({
        url,
        executionContext: 'stateless-proxy',
      });
      return res.status(200).json({ success: true, ...report });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      return res.status(errObj?.status || 502).json({
        error: errObj?.message || 'Unable to inspect social media link.',
      });
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed. Use GET or POST.' });
}

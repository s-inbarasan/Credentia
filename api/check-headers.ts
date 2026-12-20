import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  checkRateLimit,
  extractClientIp,
  fetchHeadersSafely,
  getSecurityHeaders,
  normalizeTargetUrl,
} from './_security.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secHeaders = getSecurityHeaders(true);
  for (const [k, v] of Object.entries(secHeaders)) {
    res.setHeader(k, v);
  }
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const ip = extractClientIp(req.headers, req.socket?.remoteAddress);
  const limit = checkRateLimit(`vc-headers:${ip}`, 25, 60_000);
  res.setHeader('X-RateLimit-Limit', '25');
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
  }

  const rawUrl = typeof req.body === 'object' && req.body !== null ? (req.body as { url?: unknown }).url : undefined;
  if (!rawUrl || typeof rawUrl !== 'string') {
    return res.status(400).json({ error: 'A valid HTTP or HTTPS URL string is required.' });
  }

  const validated = normalizeTargetUrl(rawUrl);
  if (!validated.url) {
    return res.status(validated.status || 400).json({ error: validated.error || 'Invalid target URL.' });
  }

  try {
    const result = await fetchHeadersSafely(validated.url);
    return res.status(200).json({ success: true, ...result });
  } catch (err: unknown) {
    const errorObj = err as { status?: number; name?: string; message?: string };
    const status = errorObj?.status || 502;
    const isTimeout = errorObj?.name === 'AbortError';
    const message =
      status === 403
        ? errorObj.message || 'Inspection of internal or restricted hosts is prohibited.'
        : isTimeout
        ? 'Target server connection timed out after 6 seconds.'
        : 'Unable to reach target host. Verify the domain exists and accepts connections.';
    return res.status(status).json({ error: message });
  }
}

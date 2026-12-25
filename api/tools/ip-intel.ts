import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkRateLimit, extractClientIp, getSecurityHeaders } from '../_security.ts';
import { performIpIntelligence } from '../_ipIntel.ts';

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
  const limit = checkRateLimit(`vc-ip-intel:${ip}`, 25, 60_000);
  res.setHeader('X-RateLimit-Limit', '25');
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const query = typeof body.query === 'string' ? body.query : typeof body.ip === 'string' ? body.ip : '';

  try {
    const report = await performIpIntelligence({
      query,
      executionContext: 'stateless-proxy',
    });
    return res.status(200).json({ success: true, ...report });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string };
    return res.status(errObj?.status || 502).json({
      error: errObj?.message || 'Unable to inspect IP intelligence for this target.',
    });
  }
}

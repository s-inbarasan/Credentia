import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkRateLimit, extractClientIp, getSecurityHeaders } from '../_security.ts';
import { performDnsSslAudit } from '../_dnsSsl.ts';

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
  const limit = checkRateLimit(`vc-dns-ssl:${ip}`, 20, 60_000);
  res.setHeader('X-RateLimit-Limit', '20');
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const domain = typeof body.domain === 'string' ? body.domain : '';
  const ownershipConfirmed = body.ownershipConfirmed === true;
  const verifyToken = typeof body.verifyToken === 'string' ? body.verifyToken : undefined;

  try {
    const report = await performDnsSslAudit({
      domain,
      ownershipConfirmed,
      verifyToken,
    });
    return res.status(200).json({ success: true, ...report });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string };
    const status = errObj?.status || 502;
    return res.status(status).json({
      error: errObj?.message || 'Unable to complete DNS & SSL audit for this domain.',
    });
  }
}

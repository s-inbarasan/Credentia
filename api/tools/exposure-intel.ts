import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkRateLimit, extractClientIp, getSecurityHeaders } from '../_security.ts';
import { performExposureIntelligence } from '../_exposureIntel.ts';
import type { ExposureTargetKind } from '../../src/utils/exposureIntelligence.ts';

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
  const limit = checkRateLimit(`vc-exposure-intel:${ip}`, 15, 60_000);
  res.setHeader('X-RateLimit-Limit', '15');
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const target = typeof body.target === 'string' ? body.target : '';
  const targetKind =
    body.targetKind === 'email' || body.targetKind === 'domain' || body.targetKind === 'ip'
      ? (body.targetKind as ExposureTargetKind)
      : undefined;
  const authorizationConfirmed = body.authorizationConfirmed === true;

  try {
    const report = await performExposureIntelligence({
      target,
      targetKind,
      authorizationConfirmed,
      executionContext: 'stateless-proxy',
    });
    return res.status(200).json({ success: true, ...report });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string };
    return res.status(errObj?.status || 502).json({
      error: errObj?.message || 'Unable to run exposure check for this target.',
    });
  }
}

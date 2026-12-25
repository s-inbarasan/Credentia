import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkRateLimit, extractClientIp, getSecurityHeaders } from '../_security.ts';
import { performEmailIntelligence } from '../_emailIntel.ts';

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
  const limit = checkRateLimit(`vc-email-intel:${ip}`, 20, 60_000);
  res.setHeader('X-RateLimit-Limit', '20');
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email : '';
  const customDkimSelector =
    typeof body.customDkimSelector === 'string' ? body.customDkimSelector : undefined;
  const includeExternalEmailBreachCheck = body.includeExternalEmailBreachCheck === true;
  const authorizationConfirmed = body.authorizationConfirmed === true;

  try {
    const report = await performEmailIntelligence({
      email,
      customDkimSelector,
      includeExternalEmailBreachCheck,
      authorizationConfirmed,
      executionContext: 'stateless-proxy',
    });
    return res.status(200).json({ success: true, ...report });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string };
    return res.status(errObj?.status || 502).json({
      error: errObj?.message || 'Unable to inspect email domain intelligence.',
    });
  }
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSecurityHeaders } from './_security.js';

export default function handler(_req: VercelRequest, res: VercelResponse) {
  const secHeaders = getSecurityHeaders(true);
  for (const [k, v] of Object.entries(secHeaders)) {
    res.setHeader(k, v);
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    error: 'This endpoint has been retired. Credentia operates strictly as a zero-account, deterministic cybersecurity tools workbench.',
  });
}

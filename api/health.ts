import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSecurityHeaders } from './_security.js';

export default function handler(_req: VercelRequest, res: VercelResponse) {
  const secHeaders = getSecurityHeaders(true);
  for (const [k, v] of Object.entries(secHeaders)) {
    res.setHeader(k, v);
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    status: 'ok',
    service: 'credentia-tools',
    mode: 'stateless-zero-retention',
    timestamp: new Date().toISOString(),
  });
}

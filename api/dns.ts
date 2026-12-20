import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  ALLOWED_DNS_TYPES,
  checkRateLimit,
  extractClientIp,
  getSecurityHeaders,
  isPrivateHost,
  isValidDomainName,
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
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed. Use GET.' });
  }

  const ip = extractClientIp(req.headers, req.socket?.remoteAddress);
  const limit = checkRateLimit(`vc-dns:${ip}`, 45, 60_000);
  res.setHeader('X-RateLimit-Limit', '45');
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
  }

  const rawName = Array.isArray(req.query.name) ? req.query.name[0] : req.query.name;
  const rawTypeParam = Array.isArray(req.query.type) ? req.query.type[0] : req.query.type;
  const rawType = typeof rawTypeParam === 'string' ? rawTypeParam.trim().toUpperCase() : 'A';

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
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: 'DNS lookup failed or upstream resolver timed out.' });
  }
}

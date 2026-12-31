import dns from 'node:dns/promises';
import net from 'node:net';

export const ALLOWED_DNS_TYPES = new Set([
  'A',
  'AAAA',
  'MX',
  'TXT',
  'NS',
  'CAA',
  'CNAME',
  'SOA',
  'PTR',
  'SRV',
  'DS',
  'DNSKEY',
]);

const BLOCKED_EXACT_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

const BLOCKED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.localdomain',
];

const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 6000;

/**
 * Normalizes IPv4 representations including dotted decimal, hex, octal, and integer literals.
 */
function parseIpv4ToOctets(ip: string): [number, number, number, number] | null {
  const trimmed = ip.trim().toLowerCase();

  // Single integer form (e.g. 2130706433 or 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(trimmed)) {
    const val = trimmed.startsWith('0x') ? parseInt(trimmed, 16) : parseInt(trimmed, 10);
    if (!Number.isFinite(val) || val < 0 || val > 0xffffffff) return null;
    return [
      (val >>> 24) & 0xff,
      (val >>> 16) & 0xff,
      (val >>> 8) & 0xff,
      val & 0xff,
    ];
  }

  const parts = trimmed.split('.');
  if (parts.length !== 4) return null;

  const octets: number[] = [];
  for (const part of parts) {
    if (!part) return null;
    let num: number;
    if (/^0x[0-9a-f]+$/i.test(part)) {
      num = parseInt(part, 16);
    } else if (/^0[0-7]+$/.test(part)) {
      num = parseInt(part, 8);
    } else if (/^\d+$/.test(part)) {
      num = parseInt(part, 10);
    } else {
      return null;
    }
    if (!Number.isFinite(num) || num < 0 || num > 255) return null;
    octets.push(num);
  }

  return [octets[0], octets[1], octets[2], octets[3]];
}

export function isPrivateIpv4(ip: string): boolean {
  const octets = parseIpv4ToOctets(ip);
  if (!octets) return false;
  const [a, b, c] = octets;

  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 Loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 Link-local / Cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 Benchmark
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // Multicast (224.0.0.0/4) & reserved (240.0.0.0/4)

  return false;
}

export function isPrivateIpv6(ip: string): boolean {
  const host = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const withoutZone = host.split('%')[0];

  if (withoutZone === '::' || withoutZone === '::1') return true;

  // IPv4-mapped IPv6 addresses (::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (withoutZone.startsWith('::ffff:')) {
    const mapped = withoutZone.slice(7);
    if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
    const hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      const high = parseInt(hexParts[0], 16);
      const low = parseInt(hexParts[1], 16);
      if (!Number.isNaN(high) && !Number.isNaN(low)) {
        const ipv4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
        return isPrivateIpv4(ipv4);
      }
    }
    return true;
  }

  // Unique Local Addresses fc00::/7 (fc.. or fd..)
  if (/^f[cd][0-9a-f]{2}:/.test(withoutZone)) return true;
  // Link-Local fe80::/10 (fe80.. to febf..)
  if (/^fe[89ab][0-9a-f]:/.test(withoutZone)) return true;
  // Multicast ff00::/8
  if (/^ff[0-9a-f]{2}:/.test(withoutZone)) return true;
  // Documentation 2001:db8::/32
  if (withoutZone.startsWith('2001:db8:')) return true;
  // Discard 100::/64
  if (withoutZone.startsWith('100::')) return true;

  return false;
}

export function isPrivateHost(hostname: string): boolean {
  const raw = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!raw) return true;

  if (BLOCKED_EXACT_HOSTS.has(raw)) return true;
  if (BLOCKED_SUFFIXES.some((s) => raw.endsWith(s))) return true;

  if (net.isIPv4(raw) || parseIpv4ToOctets(raw) !== null) {
    return isPrivateIpv4(raw);
  }
  if (net.isIPv6(raw)) {
    return isPrivateIpv6(raw);
  }

  return false;
}

export function isValidDomainName(domain: string): boolean {
  const cleaned = domain.trim().toLowerCase().replace(/\.+$/, '');
  if (!cleaned || cleaned.length > 253) return false;
  if (net.isIP(cleaned)) return false;

  const labels = cleaned.split('.');
  if (labels.length < 2) return false;

  for (const label of labels) {
    if (!label || label.length > 63) return false;
    // Allow underscore prefix only for service/DMARC labels like _dmarc or _spf
    if (!/^[a-z0-9_](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return false;
  }

  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(tld)) return false;
  return true;
}

export function normalizeTargetUrl(rawUrl: string): { url?: URL; error?: string; status?: number } {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { error: 'Provide a valid HTTP or HTTPS URL (maximum 2,048 characters).', status: 400 };
  }

  let parsed: URL;
  try {
    const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^[a-zA-Z0-9.-]+:\d+(?:\/|$)/.test(trimmed);
    const withScheme = hasExplicitScheme ? trimmed : `https://${trimmed}`;
    parsed = new URL(withScheme);
  } catch {
    return { error: 'Malformed URL structure. Example: https://example.com', status: 400 };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'Only HTTP and HTTPS protocols are permitted.', status: 400 };
  }

  if (parsed.username || parsed.password) {
    return { error: 'URLs with embedded credentials are not permitted.', status: 400 };
  }

  if (isPrivateHost(parsed.hostname)) {
    return { error: 'Inspection of internal, loopback, or private network hosts is restricted.', status: 403 };
  }

  return { url: parsed };
}

/**
 * Resolves the target hostname via system DNS and verifies no resolved IP
 * points to a private, loopback, link-local, or reserved network range.
 */
async function assertPublicDnsResolution(hostname: string): Promise<void> {
  const bare = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (isPrivateHost(bare)) {
    throw Object.assign(new Error('Inspection of internal or private network hosts is restricted.'), { status: 403 });
  }

  // Literal IPs already validated above
  if (net.isIP(bare)) return;

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(bare, { all: true, verbatim: true });
  } catch {
    throw Object.assign(new Error('Unable to resolve target domain name.'), { status: 502 });
  }

  if (!records || records.length === 0) {
    throw Object.assign(new Error('Target domain did not return any DNS address records.'), { status: 502 });
  }

  for (const rec of records) {
    if (rec.family === 4 && isPrivateIpv4(rec.address)) {
      throw Object.assign(new Error('Target domain resolves to a restricted private IPv4 address.'), { status: 403 });
    }
    if (rec.family === 6 && isPrivateIpv6(rec.address)) {
      throw Object.assign(new Error('Target domain resolves to a restricted private IPv6 address.'), { status: 403 });
    }
  }
}

export interface SafeHeaderFetchResult {
  targetUrl: string;
  finalUrl: string;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  redirectChain: Array<{ url: string; status: number }>;
}

/**
 * Fetches HTTP response headers safely by validating every redirect hop against SSRF rules.
 */
export async function fetchHeadersSafely(initialUrl: URL): Promise<SafeHeaderFetchResult> {
  const redirectChain: Array<{ url: string; status: number }> = [];
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicDnsResolution(currentUrl.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(currentUrl.href, {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Credentia-Security-Workbench/2.0',
          Accept: '*/*',
        },
      });

      // Some origins reject HEAD with 405/403/501 — fall back to a minimal ranged GET
      if (response.status === 405 || response.status === 501) {
        response = await fetch(currentUrl.href, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Credentia-Security-Workbench/2.0',
            Accept: 'text/html,*/*;q=0.8',
            Range: 'bytes=0-0',
          },
        });
      }
    } finally {
      clearTimeout(timer);
    }

    // Cancel body stream immediately so we never buffer large payloads in memory
    if (response.body) {
      response.body.cancel().catch(() => {});
    }

    // Handle redirect hops with full SSRF validation
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (location && hop < MAX_REDIRECTS) {
        redirectChain.push({ url: currentUrl.href, status: response.status });
        let nextUrl: URL;
        try {
          nextUrl = new URL(location, currentUrl.href);
        } catch {
          break;
        }
        if (nextUrl.protocol !== 'http:' && nextUrl.protocol !== 'https:') {
          throw Object.assign(new Error('Redirect to unsupported protocol blocked.'), { status: 403 });
        }
        if (nextUrl.username || nextUrl.password) {
          throw Object.assign(new Error('Redirect containing credentials blocked.'), { status: 403 });
        }
        if (isPrivateHost(nextUrl.hostname)) {
          throw Object.assign(new Error('Redirect to an internal or private network host was blocked.'), { status: 403 });
        }
        currentUrl = nextUrl;
        continue;
      }
    }

    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    return {
      targetUrl: initialUrl.href,
      finalUrl: currentUrl.href,
      status: response.status,
      statusText: response.statusText,
      headers,
      redirectChain,
    };
  }

  throw Object.assign(new Error('Too many redirects (maximum 5 hops exceeded).'), { status: 502 });
}

/**
 * Simple in-memory fixed-window rate limiter per client IP.
 */
interface RateEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateEntry>();

export function checkRateLimit(
  clientKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();

  // Periodic cleanup to keep memory bounded
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }

  const existing = rateBuckets.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    const entry: RateEntry = { count: 1, resetAt: now + windowMs };
    rateBuckets.set(clientKey, entry);
    return { allowed: true, remaining: maxRequests - 1, resetAt: entry.resetAt };
  }

  existing.count += 1;
  const remaining = Math.max(0, maxRequests - existing.count);
  return {
    allowed: existing.count <= maxRequests,
    remaining,
    resetAt: existing.resetAt,
  };
}

export function extractClientIp(headers: Record<string, string | string[] | undefined>, fallback?: string): string {
  const forwarded = headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (raw && typeof raw === 'string') {
    const first = raw.split(',')[0]?.trim();
    if (first) return first;
  }
  return fallback || 'unknown';
}

export function getSecurityHeaders(isProd: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'X-DNS-Prefetch-Control': 'off',
  };

  if (isProd) {
    headers['X-Frame-Options'] = 'SAMEORIGIN';
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    headers['Content-Security-Policy'] = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      "media-src 'self' data: blob:",
      "connect-src 'self' https://cloudflare-dns.com http://127.0.0.1:47821 http://localhost:47821",
      "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://www.instagram.com https://www.facebook.com https://www.tiktok.com https://platform.twitter.com",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join('; ');
  }

  return headers;
}

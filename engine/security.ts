import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';

export const DEFAULT_ENGINE_PORT = 47821;
export const ENGINE_HOST = '127.0.0.1';
export const MAX_JSON_BODY_BYTES = 64 * 1024;

const ALLOWED_EXACT_ORIGINS = new Set([
  'https://credentia-hq.vercel.app',
  'https://credentia.app',
]);

const SHELL_META_REGEX = /[;&|`$<>(){}\\\r\n\0]/;

export function isLoopbackRemoteAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1'
  );
}

export function isAllowedOrigin(origin: string | undefined, extraOrigins?: ReadonlySet<string>): boolean {
  if (!origin) return true; // Non-browser CLI requests omit Origin
  if (ALLOWED_EXACT_ORIGINS.has(origin)) return true;
  if (extraOrigins && extraOrigins.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

export function generateEphemeralToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

/**
 * In-memory fixed-window rate limiter to protect local engine resources
 * and throttle brute-force token guesses.
 */
export class EngineRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly buckets: Map<string, { count: number; resetAt: number }> = new Map();

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = Math.max(1, maxRequests);
    this.windowMs = Math.max(1000, windowMs);
  }

  check(key: string): RateLimitDecision {
    const now = Date.now();
    // Periodically prune stale keys so memory stays bounded
    if (this.buckets.size > 256) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.resetAt <= now) this.buckets.delete(k);
      }
    }
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return {
        allowed: true,
        limit: this.maxRequests,
        remaining: this.maxRequests - 1,
        retryAfterSec: Math.ceil(this.windowMs / 1000),
      };
    }
    existing.count += 1;
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    if (existing.count > this.maxRequests) {
      return { allowed: false, limit: this.maxRequests, remaining: 0, retryAfterSec };
    }
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSec,
    };
  }
}

export function loadOrCreateEngineToken(dataDir: string): { token: string; tokenPath: string; created: boolean } {
  const envToken = process.env.CREDENTIA_ENGINE_TOKEN?.trim();
  const tokenPath = path.join(dataDir, 'engine-token');

  if (envToken && envToken.length >= 24) {
    return { token: envToken, tokenPath, created: false };
  }

  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });

  if (fs.existsSync(tokenPath)) {
    const existing = fs.readFileSync(tokenPath, 'utf8').trim();
    if (existing.length >= 24) {
      return { token: existing, tokenPath, created: false };
    }
  }

  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(tokenPath, `${generated}\n`, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(tokenPath, 0o600);
  } catch {
    // chmod may be a no-op on Windows filesystems
  }
  return { token: generated, tokenPath, created: true };
}

export function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !expectedToken) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;

  const providedBuf = Buffer.from(match[1].trim(), 'utf8');
  const expectedBuf = Buffer.from(expectedToken, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function assertSafeArg(value: string, label = 'argument'): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string.`);
  }
  if (value.length > 512) {
    throw new Error(`${label} exceeds maximum length (512 characters).`);
  }
  if (SHELL_META_REGEX.test(value)) {
    throw new Error(`${label} contains blocked shell metacharacters.`);
  }
  return value;
}

export function assertSafeTargetScope(raw: string): string {
  const trimmed = assertSafeArg(raw.trim(), 'targetScope');
  if (!trimmed) {
    throw new Error('Target scope is required for active scanning tools.');
  }
  if (/\s/.test(trimmed)) {
    throw new Error('Target scope must be a single hostname, IP, or URL without spaces.');
  }
  if (trimmed.length > 253) {
    throw new Error('Target scope exceeds 253 characters.');
  }

  // Accept valid URL (http/https), IPv4, IPv6, CIDR, or domain name
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Target URL is malformed.');
    }
    if (parsed.username || parsed.password) {
      throw new Error('Embedded URL credentials are not permitted in target scope.');
    }
    if (!parsed.hostname) {
      throw new Error('Target URL must include a valid hostname.');
    }
    return parsed.href;
  }

  if (!/^[a-zA-Z0-9._:/[\]-]+$/.test(trimmed)) {
    throw new Error('Target scope contains invalid characters.');
  }
  return trimmed;
}

/**
 * Confines any file/directory parameter strictly inside workspaceRoot,
 * resolving symlinks via realpathSync so symlink escapes are blocked.
 */
export function resolveWorkspacePath(workspaceRoot: string, rawInput: string, mustExist = true): string {
  const safe = assertSafeArg(rawInput.trim(), 'path');
  if (!safe) {
    throw new Error('Path cannot be empty.');
  }

  const canonicalRoot = fs.realpathSync(workspaceRoot);
  const candidate = path.isAbsolute(safe) ? path.resolve(safe) : path.resolve(canonicalRoot, safe);

  if (fs.existsSync(candidate)) {
    const realCandidate = fs.realpathSync(candidate);
    if (realCandidate !== canonicalRoot && !realCandidate.startsWith(canonicalRoot + path.sep)) {
      throw new Error('Path escapes the configured Credentia workspace boundary.');
    }
    return realCandidate;
  }

  if (mustExist) {
    throw new Error(`Path does not exist inside workspace: ${safe}`);
  }

  // For non-existent output paths, verify the closest existing ancestor stays inside workspaceRoot
  let cursor = path.dirname(candidate);
  const remainder: string[] = [path.basename(candidate)];
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) {
      throw new Error('Path escapes the configured Credentia workspace boundary.');
    }
    remainder.unshift(path.basename(cursor));
    cursor = parent;
  }

  const realAncestor = fs.realpathSync(cursor);
  if (realAncestor !== canonicalRoot && !realAncestor.startsWith(canonicalRoot + path.sep)) {
    throw new Error('Output path escapes the configured Credentia workspace boundary.');
  }
  return path.join(realAncestor, ...remainder);
}

const SECRET_PATTERNS: RegExp[] = [
  /(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi,
  /((?:api[_-]?key|token|secret|password|authorization)\s*[:=]\s*["']?)[^\s"']{8,}/gi,
  /\b(ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,})\b/g,
];

export function redactSecrets(input: string): string {
  let out = input;
  for (const rx of SECRET_PATTERNS) {
    out = out.replace(rx, (_match, p1?: string) => (p1 && p1.length < 30 ? `${p1}[REDACTED]` : '[REDACTED]'));
  }
  return out;
}

export async function readJsonBody(req: http.IncomingMessage, maxBytes = MAX_JSON_BODY_BYTES): Promise<Record<string, unknown>> {
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(Object.assign(new Error(`Request body exceeds ${Math.round(maxBytes / 1024)} KB limit.`), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(Object.assign(new Error('JSON body must be an object.'), { status: 400 }));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(Object.assign(new Error('Malformed JSON request body.'), { status: 400 }));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

export function applyCorsHeaders(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  extraOrigins?: ReadonlySet<string>
): boolean {
  const origin = req.headers.origin;
  if (!isAllowedOrigin(origin, extraOrigins)) {
    return false;
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  return true;
}

export function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

import crypto from 'node:crypto';
import {
  WEBHOOK_SESSION_ID_REGEX,
  type RecordedWebhookEvent,
} from '../src/utils/webhookDebug.ts';

export const WEBHOOK_MAX_BODY_BYTES = 64 * 1024; // 64 KB hard limit
export const WEBHOOK_MAX_EVENTS_PER_SESSION = 25;
export const WEBHOOK_SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes
const WEBHOOK_MAX_SESSIONS = 500;
const WEBHOOK_MAX_HEADERS = 40;

interface WebhookSessionBucket {
  expiresAt: number;
  events: RecordedWebhookEvent[];
}

const sessions = new Map<string, WebhookSessionBucket>();

function pruneExpired(now: number): void {
  for (const [key, bucket] of sessions.entries()) {
    if (bucket.expiresAt <= now) {
      sessions.delete(key);
    }
  }
}

export function isValidWebhookSessionId(sessionId: string): boolean {
  return WEBHOOK_SESSION_ID_REGEX.test(sessionId);
}

function sanitizeHeaders(rawHeaders: Record<string, string | string[] | undefined>): Record<string, string> {
  const clean: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (count >= WEBHOOK_MAX_HEADERS) break;
    const lowerKey = k.toLowerCase();
    // Never capture browser Cookie / Set-Cookie values
    if (lowerKey === 'cookie' || lowerKey === 'set-cookie') continue;
    const value = Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : '';
    clean[lowerKey] = value.slice(0, 2048);
    count += 1;
  }
  return clean;
}

export function recordWebhookEvent(params: {
  sessionId: string;
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string | string[] | undefined>;
  rawBody: string;
  now?: number;
}): { ok: true; event: RecordedWebhookEvent; expiresAt: string } | { ok: false; status: number; error: string } {
  const now = params.now ?? Date.now();
  if (!isValidWebhookSessionId(params.sessionId)) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid webhook sessionId. Expected 16–64 URL-safe alphanumeric characters.',
    };
  }

  const bodyBytes = Buffer.byteLength(params.rawBody, 'utf8');
  if (bodyBytes > WEBHOOK_MAX_BODY_BYTES) {
    return {
      ok: false,
      status: 413,
      error: `Webhook payload exceeds maximum 64 KB limit (${bodyBytes} bytes received).`,
    };
  }

  pruneExpired(now);

  let bucket = sessions.get(params.sessionId);
  if (!bucket) {
    if (sessions.size >= WEBHOOK_MAX_SESSIONS) {
      const oldestKey = sessions.keys().next().value;
      if (oldestKey) sessions.delete(oldestKey);
    }
    bucket = { expiresAt: now + WEBHOOK_SESSION_TTL_MS, events: [] };
    sessions.set(params.sessionId, bucket);
  } else {
    bucket.expiresAt = now + WEBHOOK_SESSION_TTL_MS;
  }

  const sanitizedHeaders = sanitizeHeaders(params.headers);
  const contentType = sanitizedHeaders['content-type'] || 'text/plain';
  let parsedJson: unknown;
  if (contentType.toLowerCase().includes('json') && params.rawBody.trim()) {
    try {
      parsedJson = JSON.parse(params.rawBody);
    } catch {
      parsedJson = undefined;
    }
  }

  const event: RecordedWebhookEvent = {
    id: `evt_${crypto.randomBytes(8).toString('hex')}`,
    receivedAt: new Date(now).toISOString(),
    method: params.method.toUpperCase(),
    path: params.path,
    query: params.query,
    headers: sanitizedHeaders,
    contentType,
    bodyBytes,
    rawBody: params.rawBody,
    ...(parsedJson !== undefined ? { parsedJson } : {}),
  };

  bucket.events.unshift(event);
  if (bucket.events.length > WEBHOOK_MAX_EVENTS_PER_SESSION) {
    bucket.events.length = WEBHOOK_MAX_EVENTS_PER_SESSION;
  }

  return {
    ok: true,
    event,
    expiresAt: new Date(bucket.expiresAt).toISOString(),
  };
}

export function getWebhookSessionEvents(
  sessionId: string,
  now = Date.now()
): { ok: true; events: RecordedWebhookEvent[]; expiresAt: string | null } | { ok: false; status: number; error: string } {
  if (!isValidWebhookSessionId(sessionId)) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid webhook sessionId. Expected 16–64 URL-safe alphanumeric characters.',
    };
  }
  pruneExpired(now);
  const bucket = sessions.get(sessionId);
  if (!bucket) {
    return { ok: true, events: [], expiresAt: null };
  }
  return {
    ok: true,
    events: [...bucket.events],
    expiresAt: new Date(bucket.expiresAt).toISOString(),
  };
}

export function clearWebhookSession(sessionId: string): boolean {
  if (!isValidWebhookSessionId(sessionId)) return false;
  return sessions.delete(sessionId);
}

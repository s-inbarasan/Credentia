import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkRateLimit, extractClientIp, getSecurityHeaders } from '../../_security.ts';
import {
  WEBHOOK_MAX_BODY_BYTES,
  clearWebhookSession,
  getWebhookSessionEvents,
  recordWebhookEvent,
} from '../../_webhookStore.ts';

async function readRawBody(req: VercelRequest): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > WEBHOOK_MAX_BODY_BYTES) {
      return { ok: false, status: 413, error: 'Webhook payload exceeds maximum 64 KB limit.' };
    }
    return { ok: true, text: req.body.toString('utf8') };
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > WEBHOOK_MAX_BODY_BYTES) {
      return { ok: false, status: 413, error: 'Webhook payload exceeds maximum 64 KB limit.' };
    }
    return { ok: true, text: req.body };
  }
  if (req.body && typeof req.body === 'object') {
    const serialized = JSON.stringify(req.body);
    if (Buffer.byteLength(serialized, 'utf8') > WEBHOOK_MAX_BODY_BYTES) {
      return { ok: false, status: 413, error: 'Webhook payload exceeds maximum 64 KB limit.' };
    }
    return { ok: true, text: serialized };
  }

  return await new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > WEBHOOK_MAX_BODY_BYTES) {
        settled = true;
        resolve({ ok: false, status: 413, error: 'Webhook payload exceeds maximum 64 KB limit.' });
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: true, text: Buffer.concat(chunks).toString('utf8') });
    });
    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, status: 400, error: 'Failed to read webhook request body.' });
    });
  });
}

function flattenQuery(query: VercelRequest['query']): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(query || {})) {
    if (k === 'sessionId') continue;
    out[k] = Array.isArray(v) ? v.join(',') : typeof v === 'string' ? v : '';
  }
  return out;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secHeaders = getSecurityHeaders(true);
  for (const [k, v] of Object.entries(secHeaders)) {
    res.setHeader(k, v);
  }
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const rawSessionId = req.query.sessionId;
  const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] || '' : rawSessionId || '';

  const ip = extractClientIp(req.headers, req.socket?.remoteAddress);
  const limit = checkRateLimit(`vc-webhook:${ip}`, 60, 60_000);
  res.setHeader('X-RateLimit-Limit', '60');
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    return res.status(429).json({ error: 'Rate limit exceeded for webhook debugger.' });
  }

  if (req.method === 'GET') {
    const out = getWebhookSessionEvents(sessionId);
    if (out.ok === false) {
      return res.status(out.status).json({ error: out.error });
    }
    return res.status(200).json({
      success: true,
      sessionId,
      expiresAt: out.expiresAt,
      events: out.events,
    });
  }

  if (req.method === 'DELETE') {
    const cleared = clearWebhookSession(sessionId);
    return res.status(200).json({ success: true, cleared });
  }

  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    const bodyRead = await readRawBody(req);
    if (bodyRead.ok === false) {
      return res.status(bodyRead.status).json({ error: bodyRead.error });
    }
    const recorded = recordWebhookEvent({
      sessionId,
      method: req.method,
      path: `/api/tools/webhook/${sessionId}`,
      query: flattenQuery(req.query),
      headers: req.headers,
      rawBody: bodyRead.text,
    });
    if (recorded.ok === false) {
      return res.status(recorded.status).json({ error: recorded.error });
    }
    return res.status(202).json({
      success: true,
      accepted: true,
      eventId: recorded.event.id,
      expiresAt: recorded.expiresAt,
    });
  }

  res.setHeader('Allow', 'GET, POST, PUT, PATCH, DELETE');
  return res.status(405).json({ error: 'Method not allowed.' });
}

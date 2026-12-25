export type WebhookProviderPreset = 'github' | 'stripe' | 'custom';

export const WEBHOOK_SESSION_ID_REGEX = /^[A-Za-z0-9_-]{16,64}$/;

export interface RecordedWebhookEvent {
  id: string;
  receivedAt: string;
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  contentType: string;
  bodyBytes: number;
  rawBody: string;
  parsedJson?: unknown;
}

export interface WebhookSignatureVerificationResult {
  valid: boolean;
  provider: WebhookProviderPreset;
  algorithm: 'HMAC-SHA256';
  expectedSignatureHex: string;
  receivedSignatureHex: string;
  stripeTimestamp?: number;
  timestampAgeSeconds?: number;
  detail: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateWebhookSessionId(): string {
  const bytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(bytes);
  return `wh_${bytesToBase64Url(bytes)}`;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function computeHmacSha256Hex(secret: string, payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return bytesToHex(new Uint8Array(sigBuffer));
}

export async function createWebhookSignatureHeader(params: {
  provider: WebhookProviderPreset;
  rawBody: string;
  secret: string;
  stripeTimestamp?: number;
}): Promise<string> {
  const { provider, rawBody, secret } = params;
  if (provider === 'github') {
    const hex = await computeHmacSha256Hex(secret, rawBody);
    return `sha256=${hex}`;
  }
  if (provider === 'stripe') {
    const ts = params.stripeTimestamp ?? Math.floor(Date.now() / 1000);
    const hex = await computeHmacSha256Hex(secret, `${ts}.${rawBody}`);
    return `t=${ts},v1=${hex}`;
  }
  const hex = await computeHmacSha256Hex(secret, rawBody);
  return `sha256=${hex}`;
}

export async function verifyWebhookHmacSignature(params: {
  provider: WebhookProviderPreset;
  rawBody: string;
  signatureHeader: string;
  secret: string;
  nowEpochSeconds?: number;
}): Promise<WebhookSignatureVerificationResult> {
  const { provider, rawBody, signatureHeader, secret } = params;
  const trimmedSig = signatureHeader.trim();
  const nowSec = params.nowEpochSeconds ?? Math.floor(Date.now() / 1000);

  if (!secret) {
    return {
      valid: false,
      provider,
      algorithm: 'HMAC-SHA256',
      expectedSignatureHex: '',
      receivedSignatureHex: '',
      detail: 'Provide a signing secret in local browser memory to verify the HMAC-SHA256 signature.',
    };
  }

  if (!trimmedSig) {
    return {
      valid: false,
      provider,
      algorithm: 'HMAC-SHA256',
      expectedSignatureHex: '',
      receivedSignatureHex: '',
      detail: 'Signature header is missing or empty.',
    };
  }

  if (provider === 'stripe') {
    const parts = trimmedSig.split(',').map((p) => p.trim());
    let timestamp: number | undefined;
    const v1Sigs: string[] = [];
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim().toLowerCase();
      if (k === 't' && /^\d+$/.test(v)) {
        timestamp = Number(v);
      } else if (k === 'v1' && /^[0-9a-f]{64}$/.test(v)) {
        v1Sigs.push(v);
      }
    }

    if (timestamp === undefined || v1Sigs.length === 0) {
      return {
        valid: false,
        provider,
        algorithm: 'HMAC-SHA256',
        expectedSignatureHex: '',
        receivedSignatureHex: '',
        detail: 'Malformed Stripe-Signature header. Expected format: t=<unix_timestamp>,v1=<64-char-hex>.',
      };
    }

    const expectedHex = await computeHmacSha256Hex(secret, `${timestamp}.${rawBody}`);
    const matchedSig = v1Sigs.find((sig) => constantTimeEqual(sig, expectedHex));
    const ageSeconds = nowSec - timestamp;
    return {
      valid: Boolean(matchedSig),
      provider,
      algorithm: 'HMAC-SHA256',
      expectedSignatureHex: expectedHex,
      receivedSignatureHex: matchedSig || v1Sigs[0],
      stripeTimestamp: timestamp,
      timestampAgeSeconds: ageSeconds,
      detail: matchedSig
        ? `Stripe v1 HMAC-SHA256 signature verified (timestamp age: ${ageSeconds}s).`
        : 'Stripe v1 HMAC-SHA256 digest mismatch. Verify signing secret (whsec_...) and exact raw request body.',
    };
  }

  // GitHub ("sha256=<hex>") or Custom ("sha256=<hex>" or bare "<64-hex>")
  const normalizedHex = trimmedSig.replace(/^sha256=/i, '').trim().toLowerCase();
  const expectedHex = await computeHmacSha256Hex(secret, rawBody);

  if (provider === 'github' && !/^sha256=[0-9a-f]{64}$/i.test(trimmedSig)) {
    return {
      valid: false,
      provider,
      algorithm: 'HMAC-SHA256',
      expectedSignatureHex: expectedHex,
      receivedSignatureHex: normalizedHex,
      detail: 'GitHub X-Hub-Signature-256 must start with "sha256=" followed by 64 lowercase hex characters.',
    };
  }

  if (!/^[0-9a-f]{64}$/.test(normalizedHex)) {
    return {
      valid: false,
      provider,
      algorithm: 'HMAC-SHA256',
      expectedSignatureHex: expectedHex,
      receivedSignatureHex: normalizedHex,
      detail: 'Expected a 64-character hex SHA-256 HMAC signature.',
    };
  }

  const valid = constantTimeEqual(normalizedHex, expectedHex);
  return {
    valid,
    provider,
    algorithm: 'HMAC-SHA256',
    expectedSignatureHex: expectedHex,
    receivedSignatureHex: normalizedHex,
    detail: valid
      ? `${provider === 'github' ? 'GitHub X-Hub-Signature-256' : 'Custom HMAC-SHA256'} verified cleanly over raw payload bytes.`
      : 'HMAC-SHA256 digest mismatch. Confirm signing secret and ensure whitespace/newlines in the raw body were not altered.',
  };
}

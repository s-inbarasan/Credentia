/**
 * JWT Builder, Signer & Token Playground (RFC 7519)
 * Pure Web Crypto API (HS256, HS384, HS512, none)
 */

export type JwtAlgorithm = 'HS256' | 'HS384' | 'HS512' | 'none';

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function stringToBase64Url(str: string): string {
  const enc = new TextEncoder();
  return base64UrlEncode(enc.encode(str));
}

export function base64UrlToString(b64url: string): string {
  const bytes = base64UrlDecode(b64url);
  const dec = new TextDecoder();
  return dec.decode(bytes);
}

function getHashName(alg: JwtAlgorithm): string | null {
  if (alg === 'HS256') return 'SHA-256';
  if (alg === 'HS384') return 'SHA-384';
  if (alg === 'HS512') return 'SHA-512';
  return null;
}

export interface JwtSignOptions {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  secret?: string;
  alg: JwtAlgorithm;
}

export async function signJwt(options: JwtSignOptions): Promise<{
  token: string;
  headerJson: string;
  payloadJson: string;
  headerB64: string;
  payloadB64: string;
  signatureB64: string;
}> {
  const header = { ...options.header, alg: options.alg, typ: 'JWT' };
  const headerJson = JSON.stringify(header);
  const payloadJson = JSON.stringify(options.payload);

  const headerB64 = stringToBase64Url(headerJson);
  const payloadB64 = stringToBase64Url(payloadJson);
  const signingInput = `${headerB64}.${payloadB64}`;

  if (options.alg === 'none') {
    return {
      token: `${signingInput}.`,
      headerJson,
      payloadJson,
      headerB64,
      payloadB64,
      signatureB64: '',
    };
  }

  const hashName = getHashName(options.alg);
  if (!hashName) {
    throw new Error(`Unsupported algorithm: ${options.alg}`);
  }

  const secretStr = options.secret || '';
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretStr),
    { name: 'HMAC', hash: hashName },
    false,
    ['sign']
  );

  const sigBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(signingInput)
  );

  const signatureB64 = base64UrlEncode(new Uint8Array(sigBuffer));
  const token = `${signingInput}.${signatureB64}`;

  return {
    token,
    headerJson,
    payloadJson,
    headerB64,
    payloadB64,
    signatureB64,
  };
}

export interface JwtVerifyResult {
  valid: boolean;
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  error?: string;
  warning?: string;
  isExpired?: boolean;
  expiresInSec?: number;
}

export async function verifyJwt(token: string, secret?: string): Promise<JwtVerifyResult> {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return {
      valid: false,
      header: {},
      payload: {},
      error: 'Invalid JWT structure. A compact token must have exactly 3 parts separated by dots.',
    };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;

  try {
    header = JSON.parse(base64UrlToString(headerB64));
    payload = JSON.parse(base64UrlToString(payloadB64));
  } catch {
    return {
      valid: false,
      header: {},
      payload: {},
      error: 'Failed to decode header or payload as valid JSON.',
    };
  }

  const alg = header.alg as JwtAlgorithm;
  if (!alg) {
    return {
      valid: false,
      header,
      payload,
      error: 'Missing "alg" header parameter in JWT header.',
    };
  }

  let warning: string | undefined;
  if (alg === 'none') {
    warning = 'Algorithm "none" detected! This token has no cryptographic signature and cannot be trusted in production.';
    if (sigB64.length > 0) {
      return {
        valid: false,
        header,
        payload,
        error: 'Algorithm is "none" but signature component is non-empty.',
        warning,
      };
    }
  }

  // Check expiration if present
  let isExpired = false;
  let expiresInSec: number | undefined;
  if (typeof payload.exp === 'number') {
    const nowSec = Math.floor(Date.now() / 1000);
    expiresInSec = payload.exp - nowSec;
    if (expiresInSec < 0) {
      isExpired = true;
    }
  }

  if (alg === 'none') {
    return {
      valid: true,
      header,
      payload,
      warning,
      isExpired,
      expiresInSec,
    };
  }

  const hashName = getHashName(alg);
  if (!hashName) {
    return {
      valid: false,
      header,
      payload,
      error: `Unsupported verification algorithm: ${alg}. Supported: HS256, HS384, HS512, none.`,
      isExpired,
      expiresInSec,
    };
  }

  try {
    const secretStr = secret || '';
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secretStr),
      { name: 'HMAC', hash: hashName },
      false,
      ['verify']
    );

    const signingInput = `${headerB64}.${payloadB64}`;
    const sigBytes = base64UrlDecode(sigB64);

    const match = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(signingInput)
    );

    return {
      valid: match,
      header,
      payload,
      error: match ? undefined : 'Signature verification failed. The secret key does not match.',
      isExpired,
      expiresInSec,
    };
  } catch (err: unknown) {
    return {
      valid: false,
      header,
      payload,
      error: `Verification error: ${(err as Error).message}`,
      isExpired,
      expiresInSec,
    };
  }
}

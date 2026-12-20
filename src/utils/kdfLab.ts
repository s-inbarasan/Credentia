/**
 * PBKDF2 Key Derivation & Hasher Lab (RFC 8018 / PKCS #5 v2.1)
 * Pure Web Crypto API implementation
 */

export interface Pbkdf2Options {
  password: string;
  salt: string; // Hex, Base64, or plain text
  saltFormat: 'text' | 'hex' | 'base64';
  iterations: number;
  hash: 'SHA-256' | 'SHA-512';
  keyLengthBits: number; // 128, 256, 512
}

export interface Pbkdf2Result {
  hex: string;
  base64: string;
  formattedHash: string;
  durationMs: number;
  saltHex: string;
  saltBase64: string;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function generateRandomSalt(bytesCount = 16): { hex: string; base64: string } {
  const bytes = new Uint8Array(bytesCount);
  crypto.getRandomValues(bytes);
  return {
    hex: bytesToHex(bytes),
    base64: bytesToBase64(bytes),
  };
}

export async function derivePbkdf2(options: Pbkdf2Options): Promise<Pbkdf2Result> {
  let saltBytes: Uint8Array;
  if (options.saltFormat === 'hex') {
    saltBytes = hexToBytes(options.salt);
  } else if (options.saltFormat === 'base64') {
    saltBytes = base64ToBytes(options.salt);
  } else {
    saltBytes = new TextEncoder().encode(options.salt);
  }

  if (saltBytes.length === 0) {
    throw new Error('Salt cannot be empty. Minimum 16 bytes recommended.');
  }

  const passBytes = new TextEncoder().encode(options.password);

  const start = performance.now();

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    passBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: options.iterations,
      hash: options.hash,
    },
    keyMaterial,
    options.keyLengthBits
  );

  const durationMs = Math.round((performance.now() - start) * 10) / 10;
  const derivedBytes = new Uint8Array(derivedBits);

  const hex = bytesToHex(derivedBytes);
  const base64 = bytesToBase64(derivedBytes);
  const saltHex = bytesToHex(saltBytes);
  const saltB64 = bytesToBase64(saltBytes);

  const hashIdent = options.hash.toLowerCase().replace('-', '');
  const formattedHash = `$pbkdf2-${hashIdent}$i=${options.iterations},l=${options.keyLengthBits / 8}$${saltB64}$${base64}`;

  return {
    hex,
    base64,
    formattedHash,
    durationMs,
    saltHex,
    saltBase64: saltB64,
  };
}

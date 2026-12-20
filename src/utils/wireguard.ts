/**
 * WireGuard VPN Keypair & Configuration Generator (On-device)
 * RFC 7748 (Curve25519) / RFC 7539 (ChaCha20-Poly1305)
 */

// Pure TypeScript Curve25519 scalar multiplication implementation
// Allows instant, offline, zero-dependency public key derivation from 32-byte private keys
const P = 2n ** 255n - 19n;
const A24 = 121665n;

function expmod(b: bigint, e: bigint, m: bigint): bigint {
  let res = 1n;
  let base = b % m;
  let exp = e;
  while (exp > 0n) {
    if (exp & 1n) res = (res * base) % m;
    base = (base * base) % m;
    exp >>= 1n;
  }
  return res;
}

function inv(n: bigint): bigint {
  return expmod(n, P - 2n, P);
}

function bytesToBigIntLE(bytes: Uint8Array): bigint {
  let res = 0n;
  for (let i = 0; i < bytes.length; i++) {
    res |= BigInt(bytes[i]) << BigInt(8 * i);
  }
  return res;
}

function bigIntToBytesLE(n: bigint, len = 32): Uint8Array {
  const bytes = new Uint8Array(len);
  let val = n;
  for (let i = 0; i < len; i++) {
    bytes[i] = Number(val & 0xffn);
    val >>= 8n;
  }
  return bytes;
}

function curve25519(scalar: Uint8Array, pointBytes: Uint8Array): Uint8Array {
  // Clamp scalar per WireGuard & Curve25519 spec
  const k = new Uint8Array(scalar);
  k[0] &= 248;
  k[31] &= 127;
  k[31] |= 64;

  const u = bytesToBigIntLE(pointBytes) % P;

  let x1 = u;
  let x2 = 1n;
  let z2 = 0n;
  let x3 = u;
  let z3 = 1n;
  let swap = 0n;

  for (let t = 254; t >= 0; t--) {
    const k_t = BigInt((k[Math.floor(t / 8)] >> (t % 8)) & 1);
    swap ^= k_t;

    if (swap) {
      [x2, x3] = [x3, x2];
      [z2, z3] = [z3, z2];
    }
    swap = k_t;

    const A = (x2 + z2) % P;
    const AA = (A * A) % P;
    const B = (x2 - z2 + P) % P;
    const BB = (B * B) % P;
    const E = (AA - BB + P) % P;
    const C = (x3 + z3) % P;
    const D = (x3 - z3 + P) % P;
    const DA = (D * A) % P;
    const CB = (C * B) % P;

    const x3_new = ((DA + CB) % P * (DA + CB) % P) % P;
    const z3_new = (x1 * (((DA - CB + P) % P * (DA - CB + P) % P) % P)) % P;
    const x2_new = (AA * BB) % P;
    const z2_new = (E * ((AA + (A24 * E) % P) % P)) % P;

    x2 = x2_new;
    z2 = z2_new;
    x3 = x3_new;
    z3 = z3_new;
  }

  if (swap) {
    [x2, x3] = [x3, x2];
    [z2, z3] = [z3, z2];
  }

  const result = (x2 * inv(z2)) % P;
  return bigIntToBytesLE(result, 32);
}

const BASE_POINT = new Uint8Array(32);
BASE_POINT[0] = 9;

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.trim();
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function generateWireguardPrivateKey(): { raw: Uint8Array; base64: string } {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  // Apply clamping for canonical WireGuard keys
  bytes[0] &= 248;
  bytes[31] &= 127;
  bytes[31] |= 64;
  return { raw: bytes, base64: uint8ArrayToBase64(bytes) };
}

export function generateWireguardPresharedKey(): { raw: Uint8Array; base64: string } {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return { raw: bytes, base64: uint8ArrayToBase64(bytes) };
}

export function deriveWireguardPublicKey(privateKeyBase64: string): string {
  const privBytes = base64ToUint8Array(privateKeyBase64);
  if (privBytes.length !== 32) {
    throw new Error('WireGuard private key must be exactly 32 bytes (44 Base64 characters).');
  }
  const pubBytes = curve25519(privBytes, BASE_POINT);
  return uint8ArrayToBase64(pubBytes);
}

export interface WireguardConfigParams {
  clientPrivateKey: string;
  clientAddress: string;
  clientDns: string;
  serverPublicKey: string;
  serverEndpoint: string;
  allowedIps: string;
  persistentKeepalive?: number;
  presharedKey?: string;
  serverAddress?: string;
  serverListenPort?: number;
}

export function buildClientConfig(p: WireguardConfigParams): string {
  const lines: string[] = [
    '# Credentia WireGuard Client Configuration (RFC 7539)',
    '[Interface]',
    `PrivateKey = ${p.clientPrivateKey.trim()}`,
    `Address = ${p.clientAddress.trim()}`,
  ];
  if (p.clientDns.trim()) {
    lines.push(`DNS = ${p.clientDns.trim()}`);
  }

  lines.push('');
  lines.push('[Peer]');
  lines.push(`PublicKey = ${p.serverPublicKey.trim()}`);
  if (p.presharedKey?.trim()) {
    lines.push(`PresharedKey = ${p.presharedKey.trim()}`);
  }
  if (p.serverEndpoint.trim()) {
    lines.push(`Endpoint = ${p.serverEndpoint.trim()}`);
  }
  lines.push(`AllowedIPs = ${p.allowedIps.trim() || '0.0.0.0/0, ::/0'}`);
  if (p.persistentKeepalive && p.persistentKeepalive > 0) {
    lines.push(`PersistentKeepalive = ${p.persistentKeepalive}`);
  }

  return lines.join('\n') + '\n';
}

export function buildServerPeerSnippet(
  clientPublicKey: string,
  clientAllowedIp: string,
  presharedKey?: string
): string {
  const lines: string[] = [
    '# Add this peer block to your server /etc/wireguard/wg0.conf',
    '[Peer]',
    `PublicKey = ${clientPublicKey.trim()}`,
    `AllowedIPs = ${clientAllowedIp.trim()}`,
  ];
  if (presharedKey?.trim()) {
    lines.push(`PresharedKey = ${presharedKey.trim()}`);
  }
  return lines.join('\n') + '\n';
}

export interface SshKeyOption {
  raw: string;
  key: string;
  value?: string;
  isHardening: boolean;
}

export interface SshKeyAnalysis {
  keyType: string;
  algorithmFamily: 'Ed25519' | 'RSA' | 'ECDSA' | 'DSA' | 'FIDO2/SK' | 'Unknown';
  keySizeBits: number | null;
  curve?: string;
  comment: string;
  options: SshKeyOption[];
  fingerprintSha256: string;
  fingerprintMd5: string;
  blobBytes: number;
  rating: 'Strong' | 'Acceptable' | 'Weak' | 'Deprecated';
  warnings: string[];
  recommendations: string[];
  hardenedAuthorizedKey: string;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readSshString(bytes: Uint8Array, offset: number): { data: Uint8Array; next: number } {
  if (offset + 4 > bytes.length) throw new Error('Truncated SSH key blob.');
  const len = readUint32BE(bytes, offset);
  const start = offset + 4;
  if (start + len > bytes.length) throw new Error('SSH key field length exceeds blob size.');
  return { data: bytes.slice(start, start + len), next: start + len };
}

function countMpintBits(mpint: Uint8Array): number {
  let idx = 0;
  while (idx < mpint.length && mpint[idx] === 0) idx++;
  if (idx >= mpint.length) return 0;
  const first = mpint[idx];
  const leadingBits = 32 - Math.clz32(first);
  return leadingBits + (mpint.length - idx - 1) * 8;
}

// Minimal RFC 1321 MD5 for OpenSSH legacy fingerprint display (hex colon-separated)
function md5HexColon(input: Uint8Array): string {
  const r = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

  const bitLen = input.length * 8;
  const padLen = (56 - ((input.length + 1) % 64) + 64) % 64;
  const msg = new Uint8Array(input.length + 1 + padLen + 8);
  msg.set(input);
  msg[input.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(msg.length - 8, bitLen >>> 0, true);
  view.setUint32(msg.length - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let i = 0; i < msg.length; i += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) M[j] = view.getUint32(i + j * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let j = 0; j < 64; j++) {
      let F = 0, g = 0;
      if (j < 16) { F = (B & C) | (~B & D); g = j; }
      else if (j < 32) { F = (D & B) | (~D & C); g = (5 * j + 1) % 16; }
      else if (j < 48) { F = B ^ C ^ D; g = (3 * j + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * j) % 16; }
      F = (F + A + k[j] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((F << r[j]) | (F >>> (32 - r[j])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, a0, true);
  ov.setUint32(4, b0, true);
  ov.setUint32(8, c0, true);
  ov.setUint32(12, d0, true);
  return Array.from(out)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(':');
}

const KNOWN_KEY_TYPES = [
  'ssh-ed25519',
  'ssh-rsa',
  'ssh-dss',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp521',
  'sk-ssh-ed25519@openssh.com',
  'sk-ecdsa-sha2-nistp256@openssh.com',
];

const HARDENING_OPT_NAMES = new Set([
  'restrict',
  'from',
  'command',
  'no-port-forwarding',
  'no-x11-forwarding',
  'no-agent-forwarding',
  'no-pty',
  'no-user-rc',
  'expiry-time',
]);

function splitAuthorizedKeyLine(line: string): { optionsRaw: string; type: string; b64: string; comment: string } {
  const trimmed = line.trim();
  if (!trimmed) throw new Error('Paste an OpenSSH public key or authorized_keys line.');
  if (trimmed.startsWith('-----BEGIN')) {
    throw new Error('This looks like a PEM private key or certificate. Never paste private keys into public key inspectors.');
  }

  // Locate the first token matching a known SSH key type outside quotes
  let inQuotes = false;
  let escape = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === '\\' && inQuotes) {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (i === 0 || /\s/.test(trimmed[i - 1]))) {
      for (const kt of KNOWN_KEY_TYPES) {
        if (trimmed.startsWith(kt, i)) {
          const after = trimmed[i + kt.length];
          if (after && /\s/.test(after)) {
            const optionsRaw = trimmed.slice(0, i).trim();
            const rest = trimmed.slice(i + kt.length).trim();
            const firstSpace = rest.search(/\s/);
            const b64 = firstSpace === -1 ? rest : rest.slice(0, firstSpace);
            const comment = firstSpace === -1 ? '' : rest.slice(firstSpace).trim();
            return { optionsRaw, type: kt, b64, comment };
          }
        }
      }
    }
  }

  throw new Error('Could not find a supported OpenSSH key type (ssh-ed25519, ssh-rsa, ecdsa-sha2-*, sk-*, or ssh-dss).');
}

function parseOptions(raw: string): SshKeyOption[] {
  if (!raw) return [];
  const opts: SshKeyOption[] = [];
  let buf = '';
  let inQuotes = false;
  let escape = false;

  const flush = () => {
    const item = buf.trim();
    if (!item) return;
    const eq = item.indexOf('=');
    const key = (eq === -1 ? item : item.slice(0, eq)).toLowerCase();
    const value = eq === -1 ? undefined : item.slice(eq + 1).replace(/^"|"$/g, '');
    opts.push({
      raw: item,
      key,
      value,
      isHardening: HARDENING_OPT_NAMES.has(key),
    });
    buf = '';
  };

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (escape) {
      buf += ch;
      escape = false;
      continue;
    }
    if (ch === '\\' && inQuotes) {
      escape = true;
      buf += ch;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      buf += ch;
      continue;
    }
    if (ch === ',' && !inQuotes) {
      flush();
      continue;
    }
    buf += ch;
  }
  flush();
  return opts;
}

export async function parseSshPublicKey(line: string): Promise<SshKeyAnalysis> {
  const { optionsRaw, type, b64, comment } = splitAuthorizedKeyLine(line);
  const blob = base64ToBytes(b64);
  const decoder = new TextDecoder();

  const wireType = readSshString(blob, 0);
  const decodedType = decoder.decode(wireType.data);
  if (decodedType !== type) {
    throw new Error(`Key header type "${type}" does not match embedded blob type "${decodedType}".`);
  }

  let algorithmFamily: SshKeyAnalysis['algorithmFamily'] = 'Unknown';
  let keySizeBits: number | null = null;
  let curve: string | undefined;
  let rating: SshKeyAnalysis['rating'] = 'Strong';
  const warnings: string[] = [];
  const recommendations: string[] = [];

  if (type === 'ssh-ed25519') {
    algorithmFamily = 'Ed25519';
    keySizeBits = 256;
    curve = 'Curve25519';
    rating = 'Strong';
  } else if (type === 'sk-ssh-ed25519@openssh.com') {
    algorithmFamily = 'FIDO2/SK';
    keySizeBits = 256;
    curve = 'Curve25519 (Hardware Security Key)';
    rating = 'Strong';
  } else if (type === 'sk-ecdsa-sha2-nistp256@openssh.com') {
    algorithmFamily = 'FIDO2/SK';
    keySizeBits = 256;
    curve = 'nistp256 (Hardware Security Key)';
    rating = 'Strong';
  } else if (type === 'ssh-rsa') {
    algorithmFamily = 'RSA';
    const eField = readSshString(blob, wireType.next);
    const nField = readSshString(blob, eField.next);
    keySizeBits = countMpintBits(nField.data);
    if (keySizeBits < 2048) {
      rating = 'Deprecated';
      warnings.push(`RSA modulus is only ${keySizeBits} bits — vulnerable to modern factorization.`);
      recommendations.push('Replace immediately with ssh-ed25519 or RSA 3072/4096 bits.');
    } else if (keySizeBits < 3072) {
      rating = 'Acceptable';
      warnings.push(`RSA-${keySizeBits} meets legacy minimums but falls short of modern 3072-bit+ recommendations.`);
      recommendations.push('Prefer ssh-ed25519 for new keys.');
    } else {
      rating = 'Strong';
    }
  } else if (type.startsWith('ecdsa-sha2-')) {
    algorithmFamily = 'ECDSA';
    const curveField = readSshString(blob, wireType.next);
    curve = decoder.decode(curveField.data);
    keySizeBits = curve.includes('521') ? 521 : curve.includes('384') ? 384 : 256;
    rating = 'Acceptable';
    warnings.push('ECDSA signatures depend critically on nonce quality; Ed25519 avoids nonce pitfalls by design.');
  } else if (type === 'ssh-dss') {
    algorithmFamily = 'DSA';
    const pField = readSshString(blob, wireType.next);
    keySizeBits = countMpintBits(pField.data);
    rating = 'Deprecated';
    warnings.push('ssh-dss (DSA-1024) is deprecated and disabled by default in modern OpenSSH.');
    recommendations.push('Revoke and migrate immediately to ssh-ed25519 or sk-ssh-ed25519@openssh.com.');
  }

  const options = parseOptions(optionsRaw);
  const hasRestrict = options.some((o) => o.key === 'restrict');
  const hasFrom = options.some((o) => o.key === 'from');
  if (!hasRestrict && !options.some((o) => o.key === 'no-port-forwarding')) {
    recommendations.push('For service/automation keys in authorized_keys, prepend "restrict" and "from=..." to limit lateral movement.');
  }
  if (!hasFrom) {
    recommendations.push('Restrict source IPs using from="203.0.113.0/24" when keys are used from fixed hosts.');
  }

  const sha256Digest = await crypto.subtle.digest('SHA-256', blob);
  const sha256B64 = bytesToBase64(new Uint8Array(sha256Digest)).replace(/=+$/, '');
  const fingerprintSha256 = `SHA256:${sha256B64}`;
  const fingerprintMd5 = `MD5:${md5HexColon(blob)}`;

  const hardenedPrefix = 'restrict,from="203.0.113.0/24"';
  const hardenedAuthorizedKey = `${hardenedPrefix} ${type} ${b64}${comment ? ` ${comment}` : ''}`;

  return {
    keyType: type,
    algorithmFamily,
    keySizeBits,
    curve,
    comment,
    options,
    fingerprintSha256,
    fingerprintMd5,
    blobBytes: blob.length,
    rating,
    warnings,
    recommendations,
    hardenedAuthorizedKey,
  };
}

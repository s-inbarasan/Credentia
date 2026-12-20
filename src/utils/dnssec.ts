/**
 * DNSSEC Key Tag & DS (Delegation Signer) Record Calculator (RFC 4034 / RFC 4035)
 * Pure client-side Web Crypto and binary wire-format parser
 */

export interface DnskeyRecord {
  ownerName: string;
  flags: number;
  protocol: number;
  algorithm: number;
  publicKeyBase64: string;
}

export interface DsRecordResult {
  keyTag: number;
  algorithm: number;
  algorithmName: string;
  digestType1Sha1: string;
  digestType2Sha256: string;
  dsRecordSha1: string;
  dsRecordSha256: string;
  isKsk: boolean;
  isZsk: boolean;
}

export const DNSSEC_ALGORITHMS: Record<number, string> = {
  1: 'RSA/MD5 (Deprecated)',
  3: 'DSA/SHA1 (Deprecated)',
  5: 'RSA/SHA-1 (RFC 3110)',
  7: 'RSASHA1-NSEC3-SHA1',
  8: 'RSA/SHA-256 (RFC 5702)',
  10: 'RSA/SHA-512 (RFC 5702)',
  13: 'ECDSA Curve P-256 with SHA-256 (RFC 6605)',
  14: 'ECDSA Curve P-384 with SHA-384 (RFC 6605)',
  15: 'Ed25519 (RFC 8080)',
  16: 'Ed448 (RFC 8080)',
};

/**
 * Calculates 16-bit Key Tag checksum according to RFC 4034 Appendix B
 */
export function calculateDnssecKeyTag(
  flags: number,
  protocol: number,
  algorithm: number,
  publicKeyBytes: Uint8Array
): number {
  const wire = new Uint8Array(4 + publicKeyBytes.length);
  wire[0] = (flags >> 8) & 0xff;
  wire[1] = flags & 0xff;
  wire[2] = protocol & 0xff;
  wire[3] = algorithm & 0xff;
  wire.set(publicKeyBytes, 4);

  // Algorithm 1 (RSA/MD5) uses special 16-bit key tag rule (third and fourth bytes from end)
  if (algorithm === 1) {
    if (wire.length < 3) return 0;
    return (wire[wire.length - 3] << 8) + wire[wire.length - 2];
  }

  let ac = 0;
  for (let i = 0; i < wire.length; i++) {
    ac += (i & 1) ? wire[i] : (wire[i] << 8);
  }
  ac += (ac >> 16) & 0xffff;
  return ac & 0xffff;
}

/**
 * Encodes DNS owner name to canonical DNS wire format (RFC 1035 / RFC 4034 Section 5.1.4)
 * E.g., "example.com" -> [7, 'e','x','a','m','p','l','e', 3, 'c','o','m', 0]
 */
export function canonicalDnsWireName(domain: string): Uint8Array {
  const clean = domain.trim().toLowerCase().replace(/\.+$/, '');
  if (!clean) return new Uint8Array([0]);

  const labels = clean.split('.');
  const totalLength = labels.reduce((acc, l) => acc + 1 + l.length, 0) + 1;
  const wire = new Uint8Array(totalLength);

  let offset = 0;
  for (const label of labels) {
    wire[offset++] = label.length;
    for (let i = 0; i < label.length; i++) {
      wire[offset++] = label.charCodeAt(i);
    }
  }
  wire[offset] = 0; // root label
  return wire;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function parseDnskeyString(raw: string): DnskeyRecord {
  // Support both single line and standard BIND zone format:
  // "example.com. IN DNSKEY 257 3 13 mdsswUyr3DPW132mOi8V9xMzE5Geehm...=="
  // or just "257 3 13 <pubkey>"
  const cleaned = raw.replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
  const tokens = cleaned.split(' ');

  let ownerName = 'example.com';
  let startIndex = 0;

  if (tokens.length >= 4 && !Number.isInteger(Number(tokens[0]))) {
    ownerName = tokens[0].replace(/\.+$/, '');
    startIndex = 1;
    if (tokens[startIndex] === 'IN') startIndex++;
    if (tokens[startIndex] === 'DNSKEY') startIndex++;
  }

  const flags = parseInt(tokens[startIndex] || '257', 10);
  const protocol = parseInt(tokens[startIndex + 1] || '3', 10);
  const algorithm = parseInt(tokens[startIndex + 2] || '13', 10);
  const pubKey = tokens.slice(startIndex + 3).join('');

  if (Number.isNaN(flags) || Number.isNaN(protocol) || Number.isNaN(algorithm) || !pubKey) {
    throw new Error('Unable to parse DNSKEY record. Format: [owner] [IN DNSKEY] <flags> <protocol> <algorithm> <publicKeyBase64>');
  }

  return {
    ownerName,
    flags,
    protocol,
    algorithm,
    publicKeyBase64: pubKey,
  };
}

export async function calculateDsRecord(dnskey: DnskeyRecord): Promise<DsRecordResult> {
  const cleanOwner = dnskey.ownerName.trim().toLowerCase().replace(/\.+$/, '');
  const ownerWire = canonicalDnsWireName(cleanOwner);

  let pubKeyBytes: Uint8Array;
  try {
    const bin = atob(dnskey.publicKeyBase64.replace(/\s+/g, ''));
    pubKeyBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) pubKeyBytes[i] = bin.charCodeAt(i);
  } catch {
    throw new Error('Invalid Base64 in DNSKEY public key.');
  }

  const keyTag = calculateDnssecKeyTag(dnskey.flags, dnskey.protocol, dnskey.algorithm, pubKeyBytes);

  // Wire format to digest: canonical_wire_name + flags (2) + protocol (1) + algorithm (1) + public_key
  const digestInput = new Uint8Array(ownerWire.length + 4 + pubKeyBytes.length);
  digestInput.set(ownerWire, 0);
  let offset = ownerWire.length;
  digestInput[offset++] = (dnskey.flags >> 8) & 0xff;
  digestInput[offset++] = dnskey.flags & 0xff;
  digestInput[offset++] = dnskey.protocol & 0xff;
  digestInput[offset++] = dnskey.algorithm & 0xff;
  digestInput.set(pubKeyBytes, offset);

  // SHA-1 (Digest Type 1)
  const sha1Buf = await crypto.subtle.digest('SHA-1', digestInput);
  const digest1 = bytesToHex(new Uint8Array(sha1Buf)).toUpperCase();

  // SHA-256 (Digest Type 2)
  const sha256Buf = await crypto.subtle.digest('SHA-256', digestInput);
  const digest2 = bytesToHex(new Uint8Array(sha256Buf)).toUpperCase();

  const algName = DNSSEC_ALGORITHMS[dnskey.algorithm] || `Algorithm ${dnskey.algorithm}`;
  const isKsk = (dnskey.flags & 1) === 1; // Bit 15 set (typically 257)
  const isZsk = !isKsk;

  const fqdn = `${cleanOwner}.`;
  const dsRecordSha1 = `${fqdn} 3600 IN DS ${keyTag} ${dnskey.algorithm} 1 ${digest1}`;
  const dsRecordSha256 = `${fqdn} 3600 IN DS ${keyTag} ${dnskey.algorithm} 2 ${digest2}`;

  return {
    keyTag,
    algorithm: dnskey.algorithm,
    algorithmName: algName,
    digestType1Sha1: digest1,
    digestType2Sha256: digest2,
    dsRecordSha1,
    dsRecordSha256,
    isKsk,
    isZsk,
  };
}

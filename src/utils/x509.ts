/**
 * Pure TypeScript ASN.1 DER parser and offline X.509 certificate inspector.
 * Zero external dependencies — parses standard PEM certificates strictly in memory.
 */

interface Asn1Node {
  tag: number;
  tagClass: number;
  constructed: boolean;
  start: number;
  contentStart: number;
  contentEnd: number;
  end: number;
  children?: Asn1Node[];
}

export interface ParsedX509Certificate {
  version: number;
  serialHex: string;
  signatureAlgorithm: string;
  issuer: Record<string, string>;
  subject: Record<string, string>;
  notBefore: string;
  notAfter: string;
  isExpired: boolean;
  isNotYetValid: boolean;
  daysRemaining: number;
  publicKeyAlgorithm: string;
  publicKeyDetails: string;
  isCa: boolean | null;
  subjectAltNames: Array<{ type: string; value: string }>;
  extensionCount: number;
  rawDerBytes: Uint8Array;
}

const OID_MAP: Record<string, string> = {
  '1.2.840.113549.1.1.1': 'RSA',
  '1.2.840.113549.1.1.5': 'SHA1withRSA',
  '1.2.840.113549.1.1.11': 'SHA256withRSA',
  '1.2.840.113549.1.1.12': 'SHA384withRSA',
  '1.2.840.113549.1.1.13': 'SHA512withRSA',
  '1.2.840.113549.1.1.10': 'RSASSA-PSS',
  '1.2.840.10045.2.1': 'EC',
  '1.2.840.10045.4.3.2': 'ECDSAwithSHA256',
  '1.2.840.10045.4.3.3': 'ECDSAwithSHA384',
  '1.2.840.10045.4.3.4': 'ECDSAwithSHA512',
  '1.2.840.10045.3.1.7': 'P-256 (prime256v1)',
  '1.3.132.0.34': 'P-384 (secp384r1)',
  '1.3.132.0.35': 'P-521 (secp521r1)',
  '1.3.101.112': 'Ed25519',
  '1.3.101.113': 'Ed448',
  '2.5.4.3': 'CN',
  '2.5.4.6': 'C',
  '2.5.4.7': 'L',
  '2.5.4.8': 'ST',
  '2.5.4.10': 'O',
  '2.5.4.11': 'OU',
  '2.5.29.17': 'subjectAltName',
  '2.5.29.19': 'basicConstraints',
  '1.2.840.113549.1.9.1': 'emailAddress',
};

function readNode(bytes: Uint8Array, offset: number, limit: number): Asn1Node {
  if (offset >= limit) throw new Error('Unexpected end of ASN.1 structure.');
  const first = bytes[offset];
  const tagClass = (first >>> 6) & 0x03;
  const constructed = (first & 0x20) !== 0;
  let tag = first & 0x1f;
  let pos = offset + 1;

  if (tag === 0x1f) {
    tag = 0;
    while (pos < limit) {
      const b = bytes[pos++];
      tag = (tag << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
  }

  if (pos >= limit) throw new Error('Truncated ASN.1 length byte.');
  const lenByte = bytes[pos++];
  let length: number;
  if ((lenByte & 0x80) === 0) {
    length = lenByte;
  } else {
    const numOctets = lenByte & 0x7f;
    if (numOctets === 0 || numOctets > 4 || pos + numOctets > limit) {
      throw new Error('Unsupported or truncated ASN.1 length encoding.');
    }
    length = 0;
    for (let i = 0; i < numOctets; i++) {
      length = (length * 256) + bytes[pos++];
    }
  }

  const contentStart = pos;
  const contentEnd = pos + length;
  if (contentEnd > limit) throw new Error('ASN.1 content length exceeds buffer bounds.');

  const node: Asn1Node = {
    tag,
    tagClass,
    constructed,
    start: offset,
    contentStart,
    contentEnd,
    end: contentEnd,
  };

  if (constructed) {
    const children: Asn1Node[] = [];
    let childPos = contentStart;
    while (childPos < contentEnd) {
      const child = readNode(bytes, childPos, contentEnd);
      children.push(child);
      childPos = child.end;
    }
    node.children = children;
  }

  return node;
}

function decodeOid(bytes: Uint8Array, node: Asn1Node): string {
  const slice = bytes.subarray(node.contentStart, node.contentEnd);
  if (slice.length === 0) return '';
  const parts: number[] = [Math.floor(slice[0] / 40), slice[0] % 40];
  let value = 0;
  for (let i = 1; i < slice.length; i++) {
    const b = slice[i];
    value = (value * 128) + (b & 0x7f);
    if ((b & 0x80) === 0) {
      parts.push(value);
      value = 0;
    }
  }
  return parts.join('.');
}

function decodeString(bytes: Uint8Array, node: Asn1Node): string {
  const slice = bytes.subarray(node.contentStart, node.contentEnd);
  if (node.tag === 0x1e) {
    // BMPString (UTF-16BE)
    let out = '';
    for (let i = 0; i + 1 < slice.length; i += 2) {
      out += String.fromCharCode((slice[i] << 8) | slice[i + 1]);
    }
    return out;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(slice);
}

function decodeTime(bytes: Uint8Array, node: Asn1Node): Date {
  const raw = new TextDecoder('ascii').decode(bytes.subarray(node.contentStart, node.contentEnd)).trim();
  if (node.tag === 0x17) {
    // UTCTime: YYMMDDHHMMSSZ
    const m = raw.match(/^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/);
    if (!m) throw new Error(`Invalid UTCTime value "${raw}".`);
    const yy = Number(m[1]);
    const year = yy >= 50 ? 1900 + yy : 2000 + yy;
    return new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || '0')));
  }
  // GeneralizedTime: YYYYMMDDHHMMSSZ
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/);
  if (!m) throw new Error(`Invalid GeneralizedTime value "${raw}".`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || '0')));
}

function toHex(bytes: Uint8Array, sep = ':'): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(sep);
}

function parseName(bytes: Uint8Array, node: Asn1Node): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rdn of node.children || []) {
    for (const atv of rdn.children || []) {
      const pair = atv.children || [];
      if (pair.length < 2) continue;
      const oid = decodeOid(bytes, pair[0]);
      const key = OID_MAP[oid] || oid;
      const value = decodeString(bytes, pair[1]);
      out[key] = out[key] ? `${out[key]}, ${value}` : value;
    }
  }
  return out;
}

function parseSans(bytes: Uint8Array, octetNode: Asn1Node): Array<{ type: string; value: string }> {
  const results: Array<{ type: string; value: string }> = [];
  try {
    const seq = readNode(bytes, octetNode.contentStart, octetNode.contentEnd);
    for (const entry of seq.children || []) {
      const slice = bytes.subarray(entry.contentStart, entry.contentEnd);
      if (entry.tag === 2) {
        results.push({ type: 'DNS', value: new TextDecoder('utf-8').decode(slice) });
      } else if (entry.tag === 6) {
        results.push({ type: 'URI', value: new TextDecoder('utf-8').decode(slice) });
      } else if (entry.tag === 1) {
        results.push({ type: 'Email', value: new TextDecoder('utf-8').decode(slice) });
      } else if (entry.tag === 7) {
        if (slice.length === 4) {
          results.push({ type: 'IP', value: Array.from(slice).join('.') });
        } else if (slice.length === 16) {
          const groups: string[] = [];
          for (let i = 0; i < 16; i += 2) {
            groups.push(((slice[i] << 8) | slice[i + 1]).toString(16));
          }
          results.push({ type: 'IP', value: groups.join(':') });
        } else {
          results.push({ type: 'IP', value: toHex(slice) });
        }
      }
    }
  } catch {
    // Ignore malformed SAN extension gracefully
  }
  return results;
}

function parseBasicConstraints(bytes: Uint8Array, octetNode: Asn1Node): boolean | null {
  try {
    const seq = readNode(bytes, octetNode.contentStart, octetNode.contentEnd);
    const first = seq.children?.[0];
    if (first && first.tag === 0x01) {
      return bytes[first.contentStart] !== 0;
    }
    return false;
  } catch {
    return null;
  }
}

export function pemToDerBytes(pem: string): Uint8Array {
  const match = pem.match(/-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/);
  if (!match) {
    throw new Error('Input does not contain a valid PEM certificate block (-----BEGIN CERTIFICATE-----).');
  }
  const b64 = match[1].replace(/\s+/g, '');
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
    throw new Error('Certificate Base64 body contains invalid characters.');
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parseX509CertificatePem(pem: string): ParsedX509Certificate {
  const bytes = pemToDerBytes(pem);
  const root = readNode(bytes, 0, bytes.length);
  if (!root.children || root.children.length < 3) {
    throw new Error('Invalid X.509 certificate structure (expected 3 top-level fields).');
  }

  const tbs = root.children[0];
  const sigAlgNode = root.children[1];
  const tbsChildren = tbs.children || [];
  let idx = 0;

  let version = 1;
  if (tbsChildren[0]?.tagClass === 2 && tbsChildren[0]?.tag === 0) {
    const inner = tbsChildren[0].children?.[0];
    if (inner) version = bytes[inner.contentStart] + 1;
    idx = 1;
  }

  const serialNode = tbsChildren[idx++];
  const tbsSigAlg = tbsChildren[idx++];
  const issuerNode = tbsChildren[idx++];
  const validityNode = tbsChildren[idx++];
  const subjectNode = tbsChildren[idx++];
  const spkiNode = tbsChildren[idx++];

  if (!serialNode || !issuerNode || !validityNode || !subjectNode || !spkiNode) {
    throw new Error('Truncated X.509 TBSCertificate fields.');
  }

  const sigOidNode = sigAlgNode.children?.[0] || tbsSigAlg?.children?.[0];
  const sigOid = sigOidNode ? decodeOid(bytes, sigOidNode) : '';
  const signatureAlgorithm = OID_MAP[sigOid] || sigOid || 'Unknown';

  const validityChildren = validityNode.children || [];
  if (validityChildren.length < 2) throw new Error('Invalid certificate validity interval.');
  const notBeforeDate = decodeTime(bytes, validityChildren[0]);
  const notAfterDate = decodeTime(bytes, validityChildren[1]);
  const now = Date.now();
  const isExpired = now > notAfterDate.getTime();
  const isNotYetValid = now < notBeforeDate.getTime();
  const daysRemaining = Math.floor((notAfterDate.getTime() - now) / 86_400_000);

  // SubjectPublicKeyInfo
  const algSeq = spkiNode.children?.[0];
  const keyOidNode = algSeq?.children?.[0];
  const keyOid = keyOidNode ? decodeOid(bytes, keyOidNode) : '';
  const publicKeyAlgorithm = OID_MAP[keyOid] || keyOid || 'Unknown';
  let publicKeyDetails = 'Encoded key material';

  if (publicKeyAlgorithm === 'EC' && algSeq?.children?.[1]?.tag === 0x06) {
    const curveOid = decodeOid(bytes, algSeq.children[1]);
    publicKeyDetails = OID_MAP[curveOid] || curveOid;
  } else if (publicKeyAlgorithm === 'RSA' && spkiNode.children?.[1]) {
    try {
      const bitStr = spkiNode.children[1];
      const rsaSeq = readNode(bytes, bitStr.contentStart + 1, bitStr.contentEnd);
      const modulusNode = rsaSeq.children?.[0];
      if (modulusNode) {
        const modSlice = bytes.subarray(modulusNode.contentStart, modulusNode.contentEnd);
        const significant = modSlice[0] === 0 ? modSlice.length - 1 : modSlice.length;
        publicKeyDetails = `${significant * 8}-bit RSA modulus`;
      }
    } catch {
      publicKeyDetails = 'RSA key';
    }
  } else if (publicKeyAlgorithm === 'Ed25519') {
    publicKeyDetails = '256-bit Edwards curve';
  }

  // Extensions (context tag [3])
  let isCa: boolean | null = null;
  let subjectAltNames: Array<{ type: string; value: string }> = [];
  let extensionCount = 0;

  for (let i = idx; i < tbsChildren.length; i++) {
    const extContainer = tbsChildren[i];
    if (extContainer.tagClass === 2 && extContainer.tag === 3) {
      const extSeq = extContainer.children?.[0];
      for (const ext of extSeq?.children || []) {
        extensionCount += 1;
        const extParts = ext.children || [];
        if (extParts.length < 2) continue;
        const oid = decodeOid(bytes, extParts[0]);
        const valueNode = extParts[extParts.length - 1];
        if (oid === '2.5.29.17') {
          subjectAltNames = parseSans(bytes, valueNode);
        } else if (oid === '2.5.29.19') {
          isCa = parseBasicConstraints(bytes, valueNode);
        }
      }
    }
  }

  return {
    version,
    serialHex: toHex(bytes.subarray(serialNode.contentStart, serialNode.contentEnd)),
    signatureAlgorithm,
    issuer: parseName(bytes, issuerNode),
    subject: parseName(bytes, subjectNode),
    notBefore: notBeforeDate.toISOString(),
    notAfter: notAfterDate.toISOString(),
    isExpired,
    isNotYetValid,
    daysRemaining,
    publicKeyAlgorithm,
    publicKeyDetails,
    isCa,
    subjectAltNames,
    extensionCount,
    rawDerBytes: bytes,
  };
}

export async function computeDerFingerprints(derBytes: Uint8Array): Promise<{ sha256: string; sha1: string }> {
  const copy = new Uint8Array(derBytes.byteLength);
  copy.set(derBytes);
  const [s256, s1] = await Promise.all([
    crypto.subtle.digest('SHA-256', copy.buffer),
    crypto.subtle.digest('SHA-1', copy.buffer),
  ]);
  return {
    sha256: toHex(new Uint8Array(s256)),
    sha1: toHex(new Uint8Array(s1)),
  };
}

export interface FileSignatureMatch {
  label: string;
  mime: string;
  extensions: string[];
  offset: number;
}

export interface BinaryAnalysis {
  sizeBytes: number;
  overallEntropy: number;
  entropyLabel: 'Low (Structured/Text)' | 'Moderate (Code/Mixed)' | 'High (Compressed/Packed/Encrypted)';
  windowEntropies: number[];
  detectedSignatures: FileSignatureMatch[];
  extensionMismatch: boolean;
  hexDumpLines: string[];
  extractedStrings: string[];
}

interface MagicRule {
  label: string;
  mime: string;
  extensions: string[];
  offset?: number;
  bytes: number[];
}

const MAGIC_RULES: MagicRule[] = [
  { label: 'Windows PE / DOS Executable (MZ)', mime: 'application/vnd.microsoft.portable-executable', extensions: ['exe', 'dll', 'sys', 'scr'], bytes: [0x4d, 0x5a] },
  { label: 'Linux ELF Binary', mime: 'application/x-elf', extensions: ['elf', 'so', 'bin'], bytes: [0x7f, 0x45, 0x4c, 0x46] },
  { label: 'Mach-O 64-bit Binary (LE)', mime: 'application/x-mach-binary', extensions: ['macho', 'dylib'], bytes: [0xcf, 0xfa, 0xed, 0xfe] },
  { label: 'Mach-O 64-bit Binary (BE)', mime: 'application/x-mach-binary', extensions: ['macho', 'dylib'], bytes: [0xfe, 0xed, 0xfa, 0xcf] },
  { label: 'WebAssembly Module (WASM)', mime: 'application/wasm', extensions: ['wasm'], bytes: [0x00, 0x61, 0x73, 0x6d] },
  { label: 'PDF Document', mime: 'application/pdf', extensions: ['pdf'], bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { label: 'PNG Image', mime: 'image/png', extensions: ['png'], bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { label: 'JPEG Image', mime: 'image/jpeg', extensions: ['jpg', 'jpeg'], bytes: [0xff, 0xd8, 0xff] },
  { label: 'GIF Image', mime: 'image/gif', extensions: ['gif'], bytes: [0x47, 0x49, 0x46, 0x38] },
  { label: 'ZIP / Office / JAR Archive', mime: 'application/zip', extensions: ['zip', 'docx', 'xlsx', 'pptx', 'jar', 'apk'], bytes: [0x50, 0x4b, 0x03, 0x04] },
  { label: 'GZIP Archive', mime: 'application/gzip', extensions: ['gz', 'tgz'], bytes: [0x1f, 0x8b] },
  { label: '7-Zip Archive', mime: 'application/x-7z-compressed', extensions: ['7z'], bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] },
  { label: 'RAR Archive', mime: 'application/vnd.rar', extensions: ['rar'], bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07] },
  { label: 'SQLite 3 Database', mime: 'application/vnd.sqlite3', extensions: ['db', 'sqlite', 'sqlite3'], bytes: [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00] },
  { label: 'PCAP Capture (LE)', mime: 'application/vnd.tcpdump.pcap', extensions: ['pcap', 'cap'], bytes: [0xd4, 0xc3, 0xb2, 0xa1] },
  { label: 'PCAP-NG Capture', mime: 'application/x-pcapng', extensions: ['pcapng'], bytes: [0x0a, 0x0d, 0x0d, 0x0a] },
  { label: 'Shell Script (Shebang)', mime: 'text/x-shellscript', extensions: ['sh', 'py', 'pl', 'rb'], bytes: [0x23, 0x21] },
  { label: 'TAR Archive (ustar)', mime: 'application/x-tar', extensions: ['tar'], offset: 257, bytes: [0x75, 0x73, 0x74, 0x61, 0x72] },
  { label: 'WebP Image', mime: 'image/webp', extensions: ['webp'], offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
  { label: 'Java Class File', mime: 'application/java-vm', extensions: ['class'], bytes: [0xca, 0xfe, 0xba, 0xbe] },
];

export function calculateShannonEntropy(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const freq = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i++) freq[bytes[i]] += 1;
  let entropy = 0;
  const len = bytes.length;
  for (let i = 0; i < 256; i++) {
    if (freq[i] === 0) continue;
    const p = freq[i] / len;
    entropy -= p * Math.log2(p);
  }
  return Math.round(entropy * 1000) / 1000;
}

export function detectFileSignatures(bytes: Uint8Array): FileSignatureMatch[] {
  const matches: FileSignatureMatch[] = [];
  for (const rule of MAGIC_RULES) {
    const start = rule.offset || 0;
    if (bytes.length < start + rule.bytes.length) continue;
    let ok = true;
    for (let i = 0; i < rule.bytes.length; i++) {
      if (bytes[start + i] !== rule.bytes[i]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      matches.push({
        label: rule.label,
        mime: rule.mime,
        extensions: rule.extensions,
        offset: start,
      });
    }
  }
  return matches;
}

export function extractAsciiStrings(bytes: Uint8Array, minLength = 5, maxStrings = 120): string[] {
  const results: string[] = [];
  let current = '';
  for (let i = 0; i < bytes.length && results.length < maxStrings; i++) {
    const b = bytes[i];
    if (b >= 0x20 && b <= 0x7e) {
      current += String.fromCharCode(b);
    } else {
      if (current.length >= minLength) {
        results.push(current);
      }
      current = '';
    }
  }
  if (current.length >= minLength && results.length < maxStrings) {
    results.push(current);
  }
  return results;
}

export function buildHexDumpLines(bytes: Uint8Array, maxBytes = 512): string[] {
  const slice = bytes.slice(0, maxBytes);
  const lines: string[] = [];
  for (let offset = 0; offset < slice.length; offset += 16) {
    const row = slice.slice(offset, offset + 16);
    const addr = offset.toString(16).padStart(6, '0').toUpperCase();
    const hexParts: string[] = [];
    let ascii = '';
    for (let i = 0; i < 16; i++) {
      if (i < row.length) {
        hexParts.push(row[i].toString(16).padStart(2, '0').toUpperCase());
        ascii += row[i] >= 0x20 && row[i] <= 0x7e ? String.fromCharCode(row[i]) : '.';
      } else {
        hexParts.push('  ');
        ascii += ' ';
      }
    }
    const left = hexParts.slice(0, 8).join(' ');
    const right = hexParts.slice(8).join(' ');
    lines.push(`${addr}  ${left}  ${right}  |${ascii}|`);
  }
  return lines;
}

export function analyzeBinaryPayload(
  bytes: Uint8Array,
  filename?: string,
  minStringLen = 5
): BinaryAnalysis {
  const overallEntropy = calculateShannonEntropy(bytes);
  const entropyLabel: BinaryAnalysis['entropyLabel'] =
    overallEntropy >= 7.2
      ? 'High (Compressed/Packed/Encrypted)'
      : overallEntropy >= 5.0
        ? 'Moderate (Code/Mixed)'
        : 'Low (Structured/Text)';

  const bins = Math.min(48, Math.max(1, bytes.length >= 48 ? 48 : 1));
  const windowEntropies: number[] = [];
  const step = Math.max(1, Math.floor(bytes.length / bins));
  for (let i = 0; i < bins; i++) {
    const start = i * step;
    const end = i === bins - 1 ? bytes.length : Math.min(bytes.length, start + step);
    if (start >= bytes.length) break;
    windowEntropies.push(calculateShannonEntropy(bytes.slice(start, end)));
  }

  const detectedSignatures = detectFileSignatures(bytes);
  const ext = filename?.includes('.') ? filename.split('.').pop()?.toLowerCase() || '' : '';
  const extensionMismatch =
    ext !== '' &&
    detectedSignatures.length > 0 &&
    !detectedSignatures.some((sig) => sig.extensions.includes(ext));

  return {
    sizeBytes: bytes.length,
    overallEntropy,
    entropyLabel,
    windowEntropies,
    detectedSignatures,
    extensionMismatch,
    hexDumpLines: buildHexDumpLines(bytes, 512),
    extractedStrings: extractAsciiStrings(bytes, minStringLen, 120),
  };
}

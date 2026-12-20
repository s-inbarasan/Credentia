export interface ZipEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  compressionMethod: number;
  methodLabel: string;
  crc32: string;
  isDirectory: boolean;
  isEncrypted: boolean;
  isUnsafePath: boolean;
  localHeaderOffset: number;
  ratioPercent: number;
}

export interface ZipInspectionResult {
  validZip: boolean;
  error?: string;
  entries: ZipEntry[];
  totalCompressed: number;
  totalUncompressed: number;
  encryptedCount: number;
  unsafePathCount: number;
}

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function isUnsafeZipPath(name: string): boolean {
  const normalized = name.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return true;
  const parts = normalized.split('/');
  return parts.some((p) => p === '..');
}

function methodLabel(method: number): string {
  if (method === 0) return 'STORE';
  if (method === 8) return 'DEFLATE';
  if (method === 12) return 'BZIP2';
  if (method === 14) return 'LZMA';
  if (method === 99) return 'AES';
  return `Method ${method}`;
}

export function inspectZipBytes(bytes: Uint8Array): ZipInspectionResult {
  if (bytes.length < 22) {
    return {
      validZip: false,
      error: 'File is too small to be a valid ZIP archive.',
      entries: [],
      totalCompressed: 0,
      totalUncompressed: 0,
      encryptedCount: 0,
      unsafePathCount: 0,
    };
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from tail (max comment 65535 B)
  const searchStart = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    return {
      validZip: false,
      error: 'ZIP central directory record not found. The file may be corrupted or not a ZIP archive.',
      entries: [],
      totalCompressed: 0,
      totalUncompressed: 0,
      encryptedCount: 0,
      unsafePathCount: 0,
    };
  }

  const totalEntries = readU16(bytes, eocdOffset + 10);
  const cdOffset = readU32(bytes, eocdOffset + 16);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  const entries: ZipEntry[] = [];
  let cursor = cdOffset;
  let totalCompressed = 0;
  let totalUncompressed = 0;
  let encryptedCount = 0;
  let unsafePathCount = 0;

  for (let i = 0; i < totalEntries && cursor + 46 <= bytes.length; i++) {
    const sig = readU32(bytes, cursor);
    if (sig !== 0x02014b50) break;

    const flags = readU16(bytes, cursor + 8);
    const method = readU16(bytes, cursor + 10);
    const crc = readU32(bytes, cursor + 16);
    const compressedSize = readU32(bytes, cursor + 20);
    const uncompressedSize = readU32(bytes, cursor + 24);
    const nameLen = readU16(bytes, cursor + 28);
    const extraLen = readU16(bytes, cursor + 30);
    const commentLen = readU16(bytes, cursor + 32);
    const localHeaderOffset = readU32(bytes, cursor + 42);

    const nameEnd = cursor + 46 + nameLen;
    if (nameEnd > bytes.length) break;
    const name = decoder.decode(bytes.slice(cursor + 46, nameEnd));
    const isDirectory = name.endsWith('/');
    const isEncrypted = (flags & 0x1) !== 0;
    const isUnsafePath = isUnsafeZipPath(name);

    const ratioPercent =
      uncompressedSize > 0
        ? Math.max(0, Math.round((1 - compressedSize / uncompressedSize) * 100))
        : 0;

    if (!isDirectory) {
      totalCompressed += compressedSize;
      totalUncompressed += uncompressedSize;
    }
    if (isEncrypted) encryptedCount += 1;
    if (isUnsafePath) unsafePathCount += 1;

    entries.push({
      name,
      compressedSize,
      uncompressedSize,
      compressionMethod: method,
      methodLabel: methodLabel(method),
      crc32: crc.toString(16).padStart(8, '0').toUpperCase(),
      isDirectory,
      isEncrypted,
      isUnsafePath,
      localHeaderOffset,
      ratioPercent,
    });

    cursor = nameEnd + extraLen + commentLen;
  }

  return {
    validZip: true,
    entries,
    totalCompressed,
    totalUncompressed,
    encryptedCount,
    unsafePathCount,
  };
}

/**
 * Extract a single STORE (method 0) or DEFLATE (method 8) entry locally
 * using native Web DecompressionStream without third-party dependencies.
 */
export async function extractZipEntryBytes(
  archiveBytes: Uint8Array,
  entry: ZipEntry
): Promise<Uint8Array> {
  if (entry.isDirectory) throw new Error('Directories cannot be extracted as files.');
  if (entry.isEncrypted) throw new Error('Encrypted entries cannot be extracted without password decryption.');
  if (entry.uncompressedSize > 25 * 1024 * 1024) {
    throw new Error('Entry exceeds the 25 MB safe extraction cap (zip-bomb protection).');
  }

  const offset = entry.localHeaderOffset;
  if (offset + 30 > archiveBytes.length) throw new Error('Invalid local header offset.');
  if (readU32(archiveBytes, offset) !== 0x04034b50) throw new Error('Local file header signature mismatch.');

  const nameLen = readU16(archiveBytes, offset + 26);
  const extraLen = readU16(archiveBytes, offset + 28);
  const dataStart = offset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > archiveBytes.length) throw new Error('Compressed entry data is truncated.');

  const slice = archiveBytes.slice(dataStart, dataEnd);
  if (entry.compressionMethod === 0) {
    return slice;
  }
  if (entry.compressionMethod === 8) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Your browser does not support native DEFLATE decompression.');
    }
    const stream = new Blob([slice]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const outBuffer = await new Response(stream).arrayBuffer();
    if (outBuffer.byteLength > 25 * 1024 * 1024) {
      throw new Error('Decompressed output exceeded 25 MB safety limit.');
    }
    return new Uint8Array(outBuffer);
  }
  throw new Error(`Compression method "${entry.methodLabel}" is not supported for in-browser extraction.`);
}

export interface PdfInspectionResult {
  validPdf: boolean;
  version: string;
  sizeBytes: number;
  pageCount: number | null;
  encrypted: boolean;
  metadata: Record<string, string>;
  safetyFlags: Array<{
    id: string;
    severity: 'warn' | 'danger';
    label: string;
    detail: string;
  }>;
  objectCountEstimate: number;
  hasXmpMetadata: boolean;
  hasAnnotations: boolean;
}

function formatPdfDate(raw: string): string {
  const m = raw.match(/D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return raw;
  const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00'] = m;
  return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
}

function decodePdfLiteral(val: string): string {
  return val
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .trim();
}

export function inspectPdfBytes(bytes: Uint8Array): PdfInspectionResult {
  const decoder = new TextDecoder('latin1');
  const head = decoder.decode(bytes.slice(0, 1024));
  const versionMatch = head.match(/%PDF-(\d\.\d)/);

  if (!versionMatch) {
    return {
      validPdf: false,
      version: 'Unknown',
      sizeBytes: bytes.length,
      pageCount: null,
      encrypted: false,
      metadata: {},
      safetyFlags: [],
      objectCountEstimate: 0,
      hasXmpMetadata: false,
      hasAnnotations: false,
    };
  }

  // Decode up to first 6 MB as latin1 for metadata and structural keyword inspection
  const scanSlice = bytes.length > 6 * 1024 * 1024 ? bytes.slice(0, 6 * 1024 * 1024) : bytes;
  const text = decoder.decode(scanSlice);

  // Page count estimate: prefer /Count in root /Pages object, fall back to counting /Type /Page
  const pageMatches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  const countMatches = Array.from(text.matchAll(/\/Count\s+(\d+)/g)).map((m) => Number(m[1]));
  const pageCount =
    pageMatches && pageMatches.length > 0
      ? pageMatches.length
      : countMatches.length > 0
        ? Math.max(...countMatches)
        : null;

  const objectMatches = text.match(/\b\d+\s+\d+\s+obj\b/g);
  const objectCountEstimate = objectMatches ? objectMatches.length : 0;

  const metadata: Record<string, string> = {};
  const metaKeys = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate'];
  for (const key of metaKeys) {
    const regex = new RegExp(`/${key}\\s*\\(([^)]{0,300})\\)`);
    const match = text.match(regex);
    if (match && match[1]) {
      const val = decodePdfLiteral(match[1]);
      if (val) {
        metadata[key] = key.endsWith('Date') ? formatPdfDate(val) : val;
      }
    }
  }

  const encrypted = /\/Encrypt\b/.test(text);
  const hasXmpMetadata = /\/Metadata\b/.test(text) && /x:xmpmeta/i.test(text);
  const hasAnnotations = /\/Annot\b|\/Annots\b/.test(text);

  const safetyFlags: PdfInspectionResult['safetyFlags'] = [];
  if (/\/JavaScript\b|\/JS\b/.test(text)) {
    safetyFlags.push({
      id: 'js',
      severity: 'danger',
      label: 'Embedded JavaScript',
      detail: 'Contains /JS or /JavaScript entries. Only open untrusted PDFs inside a viewer with scripting disabled.',
    });
  }
  if (/\/Launch\b/.test(text)) {
    safetyFlags.push({
      id: 'launch',
      severity: 'danger',
      label: 'Launch Action',
      detail: 'Contains /Launch commands that can request opening external programs.',
    });
  }
  if (/\/OpenAction\b|\/AA\b/.test(text)) {
    safetyFlags.push({
      id: 'open-action',
      severity: 'warn',
      label: 'Automatic Action on Open',
      detail: 'Contains /OpenAction or additional-actions (/AA) triggers executed automatically when opened.',
    });
  }
  if (/\/EmbeddedFile\b|\/EmbeddedFiles\b/.test(text)) {
    safetyFlags.push({
      id: 'embedded-files',
      severity: 'warn',
      label: 'Embedded Files',
      detail: 'Contains attached/embedded files inside the PDF container.',
    });
  }
  if (/\/AcroForm\b|\/XFA\b/.test(text)) {
    safetyFlags.push({
      id: 'forms',
      severity: 'warn',
      label: 'Interactive Forms',
      detail: 'Contains AcroForm or XFA interactive form fields.',
    });
  }
  if (/\/URI\b/.test(text)) {
    safetyFlags.push({
      id: 'uri',
      severity: 'warn',
      label: 'External Links (/URI)',
      detail: 'Contains clickable external hyperlinks — verify destinations before clicking.',
    });
  }

  return {
    validPdf: true,
    version: versionMatch[1],
    sizeBytes: bytes.length,
    pageCount,
    encrypted,
    metadata,
    safetyFlags,
    objectCountEstimate,
    hasXmpMetadata,
    hasAnnotations,
  };
}

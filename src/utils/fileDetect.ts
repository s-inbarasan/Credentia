export type DetectedKind =
  | 'image'
  | 'svg'
  | 'pdf'
  | 'csv'
  | 'json'
  | 'zip'
  | 'audio'
  | 'video'
  | 'text'
  | 'binary'
  | 'url'
  | 'jwt'
  | 'cert'
  | 'ssh-key'
  | 'http'
  | 'email-headers'
  | 'ip-address'
  | 'email-address'
  | 'phone-number'
  | 'social-media-url';

export interface RecommendedAction {
  toolId: string;
  label: string;
  hint: string;
}

export interface FileDetectionResult {
  kind: DetectedKind;
  label: string;
  detail: string;
  actions: RecommendedAction[];
  canPreviewLocally: boolean;
}

export const MAX_UNIVERSAL_DROP_BYTES = 25 * 1024 * 1024; // 25 MB safety limit for in-browser processing

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val < 10 ? val.toFixed(1) : Math.round(val)} ${units[i]}`;
}

function startsWithBytes(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[i] !== sig[i]) return false;
  }
  return true;
}

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : '';
}

function getActionsForKind(kind: DetectedKind): RecommendedAction[] {
  switch (kind) {
    case 'image':
      return [
        { toolId: 'image-converter', label: 'Resize & convert', hint: 'PNG, JPG, WebP, compress' },
        { toolId: 'ascii-pixel-studio', label: 'Convert to ASCII art', hint: 'RGB/Mono PNG & GIF' },
        { toolId: 'exif-analyzer', label: 'Inspect & strip info', hint: 'Remove GPS & camera data' },
        { toolId: 'steganography-lab', label: 'Hide/read message', hint: 'LSB image pixels' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
        { toolId: 'binary-inspector', label: 'Inspect file bytes', hint: 'Entropy & hex dump' },
      ];
    case 'svg':
      return [
        { toolId: 'svg-preview', label: 'Preview & clean SVG', hint: 'Strip scripts safely' },
        { toolId: 'code-scanner', label: 'Scan for risks', hint: 'Check unsafe patterns' },
        { toolId: 'text-compare', label: 'Compare text', hint: 'Line-by-line diff' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
      ];
    case 'pdf':
      return [
        { toolId: 'pdf-inspector', label: 'Inspect PDF details', hint: 'Pages, metadata, safety flags' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
        { toolId: 'binary-inspector', label: 'Inspect file bytes', hint: 'Entropy, strings & hex' },
      ];
    case 'csv':
      return [
        { toolId: 'csv-converter', label: 'Preview & convert CSV', hint: 'Table view & JSON export' },
        { toolId: 'word-counter', label: 'Count words & stats', hint: 'Lines & frequency' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
      ];
    case 'json':
      return [
        { toolId: 'json-formatter', label: 'Format & validate JSON', hint: 'Pretty-print, minify, sort' },
        { toolId: 'dependency-auditor', label: 'Audit dependencies (OSV)', hint: 'package.json CVE check' },
        { toolId: 'secret-scanner', label: 'Scan for secrets', hint: 'Check exposed keys' },
        { toolId: 'text-compare', label: 'Compare JSON', hint: 'Spot changes quickly' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
      ];
    case 'zip':
      return [
        { toolId: 'zip-inspector', label: 'Open & inspect ZIP', hint: 'List entries & check paths' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
        { toolId: 'binary-inspector', label: 'Inspect file bytes', hint: 'Entropy & magic bytes' },
      ];
    case 'audio':
      return [
        { toolId: 'audio-inspector', label: 'Inspect & trim audio', hint: 'Waveform & WAV export' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
        { toolId: 'binary-inspector', label: 'Inspect file bytes', hint: 'Entropy & hex dump' },
      ];
    case 'video':
      return [
        { toolId: 'ascii-pixel-studio', label: 'Convert video to ASCII', hint: 'Live RGB/mono preview, GIF & MP4' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
        { toolId: 'binary-inspector', label: 'Inspect file bytes', hint: 'Entropy & hex dump' },
      ];
    case 'social-media-url':
      return [
        { toolId: 'social-media-downloader', label: 'Render & download post/video', hint: 'Live embed, HD thumbnail & yt-dlp' },
        { toolId: 'phishing-detector', label: 'Check link safety', hint: 'Offline risk signals' },
        { toolId: 'cyber-decoder', label: 'Encode / decode URL', hint: 'Percent-encoding' },
      ];
    case 'url':
      return [
        { toolId: 'web-vuln-master', label: 'Run Web Vulnerability Master', hint: 'HTTPX, DNSX, TLS, Retire.js & TASMAC checks' },
        { toolId: 'phishing-detector', label: 'Check link safety', hint: 'Offline risk signals' },
        { toolId: 'header-analyzer', label: 'Check security headers', hint: 'Live HTTP headers' },
        { toolId: 'dns-ssl-auditor', label: 'Audit DNS & TLS cert', hint: 'CAA, MX, TLS 1.3 check' },
        { toolId: 'tech-stack-fingerprinter', label: 'Identify tech stack', hint: 'Headers, CDN & banner leaks' },
        { toolId: 'oauth-pkce-lab', label: 'Audit OAuth URL', hint: 'Check state & PKCE' },
        { toolId: 'cyber-decoder', label: 'Encode / decode URL', hint: 'Percent-encoding' },
      ];
    case 'jwt':
      return [
        { toolId: 'jwt-inspector', label: 'Inspect JWT token', hint: 'Claims & signature check' },
        { toolId: 'cyber-decoder', label: 'Decode Base64', hint: 'View raw parts' },
      ];
    case 'cert':
      return [
        { toolId: 'cert-decoder', label: 'Inspect certificate', hint: 'Subject, SANs & expiry' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'File digest' },
      ];
    case 'ssh-key':
      return [
        { toolId: 'ssh-key-inspector', label: 'Inspect SSH key', hint: 'Fingerprint & strength' },
      ];
    case 'http':
      return [
        { toolId: 'http-request-linter', label: 'Lint HTTP message', hint: 'Cookies & smuggling checks' },
        { toolId: 'tech-stack-fingerprinter', label: 'Fingerprint stack', hint: 'Server, CDN & leak audit' },
        { toolId: 'header-analyzer', label: 'Check live headers', hint: 'Domain header audit' },
      ];
    case 'email-headers':
      return [
        { toolId: 'email-header-analyzer', label: 'Inspect email headers', hint: 'SPF, DKIM, hops' },
        { toolId: 'ioc-extractor', label: 'Extract links & IPs', hint: 'Defang indicators' },
      ];
    case 'ip-address':
      return [
        { toolId: 'ip-intelligence', label: 'Inspect IP intelligence', hint: 'GeoIP, ASN, RDAP & VPN check' },
        { toolId: 'exposure-intelligence', label: 'Check public exposure', hint: 'Ports, CVEs & blocklists' },
        { toolId: 'ioc-extractor', label: 'Defang / extract IOCs', hint: 'Convert into IOC report' },
      ];
    case 'email-address':
      return [
        { toolId: 'email-intelligence', label: 'Inspect email & domain', hint: 'Disposable, MX, SPF, DKIM, DMARC' },
        { toolId: 'exposure-intelligence', label: 'Check breach exposure', hint: 'Public HIBP & XposedOrNot' },
      ];
    case 'phone-number':
      return [
        { toolId: 'phone-intelligence', label: 'Inspect phone metadata', hint: 'E.164, country, carrier hint' },
      ];
    case 'text':
      return [
        { toolId: 'word-counter', label: 'Count words & stats', hint: 'Reading time & counts' },
        { toolId: 'case-formatter', label: 'Convert case & clean', hint: 'Sort, dedupe, slugify' },
        { toolId: 'text-compare', label: 'Compare text', hint: 'Side-by-side diff' },
        { toolId: 'cyber-decoder', label: 'Encode / decode', hint: 'Base64, URL, Hex' },
        { toolId: 'hash-lab', label: 'Create hash digest', hint: 'SHA-256 / HMAC' },
        { toolId: 'secret-scanner', label: 'Scan for secrets', hint: 'Find leaked keys' },
        { toolId: 'dependency-auditor', label: 'Audit dependencies (OSV)', hint: 'requirements.txt / go.mod' },
        { toolId: 'js-endpoint-extractor', label: 'Audit JS bundle', hint: 'Routes, URLs & sinks' },
        { toolId: 'tech-stack-fingerprinter', label: 'Fingerprint HTML/headers', hint: 'Frameworks & leaks' },
        { toolId: 'ioc-extractor', label: 'Extract links & IPs', hint: 'Find CVEs, hashes, URLs' },
      ];
    case 'binary':
      return [
        { toolId: 'binary-inspector', label: 'Inspect file bytes', hint: 'Entropy, magic bytes & hex' },
        { toolId: 'file-integrity-verifier', label: 'Verify checksum', hint: 'SHA-256 / SHA-512' },
        { toolId: 'sri-generator', label: 'Generate SRI tag', hint: 'SHA-384 integrity hash' },
      ];
  }
}

/**
 * Detect the type of a dropped or selected File using extension, MIME type,
 * and optional leading magic bytes. Pure & synchronous.
 */
export function detectFileKind(
  filename: string,
  mimeType: string,
  headerBytes?: Uint8Array
): FileDetectionResult {
  const ext = getExtension(filename);
  const mime = (mimeType || '').toLowerCase();

  // Check magic bytes first for high-confidence binary formats
  if (headerBytes && headerBytes.length >= 4) {
    if (startsWithBytes(headerBytes, [0x25, 0x50, 0x44, 0x46])) {
      return {
        kind: 'pdf',
        label: 'PDF Document',
        detail: 'Detected PDF header (%PDF-). Processed locally in your browser.',
        actions: getActionsForKind('pdf'),
        canPreviewLocally: true,
      };
    }
    if (
      startsWithBytes(headerBytes, [0x50, 0x4b, 0x03, 0x04]) ||
      startsWithBytes(headerBytes, [0x50, 0x4b, 0x05, 0x06])
    ) {
      const isOffice = ['docx', 'xlsx', 'pptx', 'jar', 'apk'].includes(ext);
      return {
        kind: 'zip',
        label: isOffice ? `${ext.toUpperCase()} Archive (ZIP)` : 'ZIP Archive',
        detail: 'Detected PK ZIP container. Contents can be inspected locally without extracting to disk.',
        actions: getActionsForKind('zip'),
        canPreviewLocally: true,
      };
    }
    if (
      startsWithBytes(headerBytes, [0x89, 0x50, 0x4e, 0x47]) ||
      startsWithBytes(headerBytes, [0xff, 0xd8, 0xff]) ||
      startsWithBytes(headerBytes, [0x47, 0x49, 0x46, 0x38])
    ) {
      return {
        kind: 'image',
        label: 'Image File',
        detail: 'Detected image header. Resize, convert, compress, or strip metadata offline.',
        actions: getActionsForKind('image'),
        canPreviewLocally: true,
      };
    }
    if (
      headerBytes.length >= 12 &&
      startsWithBytes(headerBytes, [0x52, 0x49, 0x46, 0x46]) &&
      headerBytes[8] === 0x57 &&
      headerBytes[9] === 0x45 &&
      headerBytes[10] === 0x42 &&
      headerBytes[11] === 0x50
    ) {
      return {
        kind: 'image',
        label: 'WebP Image',
        detail: 'Detected WebP RIFF header. Convert, resize, or inspect metadata locally.',
        actions: getActionsForKind('image'),
        canPreviewLocally: true,
      };
    }
  }

  if (ext === 'svg' || mime === 'image/svg+xml') {
    return {
      kind: 'svg',
      label: 'SVG Vector Graphic',
      detail: 'Vector image XML. Safely preview and remove scripts or inline handlers locally.',
      actions: getActionsForKind('svg'),
      canPreviewLocally: true,
    };
  }

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'ico'].includes(ext)) {
    return {
      kind: 'image',
      label: `Image (${(ext || mime.split('/')[1] || 'image').toUpperCase()})`,
      detail: 'Raster image ready for resizing, format conversion, metadata removal, or checksum checks.',
      actions: getActionsForKind('image'),
      canPreviewLocally: true,
    };
  }

  if (ext === 'pdf' || mime === 'application/pdf') {
    return {
      kind: 'pdf',
      label: 'PDF Document',
      detail: 'Inspect page count, metadata, and safety indicators offline.',
      actions: getActionsForKind('pdf'),
      canPreviewLocally: true,
    };
  }

  if (ext === 'csv' || ext === 'tsv' || mime === 'text/csv') {
    return {
      kind: 'csv',
      label: ext === 'tsv' ? 'TSV Spreadsheet Data' : 'CSV Spreadsheet Data',
      detail: 'Preview as a searchable table or convert cleanly to JSON.',
      actions: getActionsForKind('csv'),
      canPreviewLocally: true,
    };
  }

  const lowerName = filename.trim().toLowerCase();
  if (lowerName === 'package.json' || lowerName.endsWith('/package.json')) {
    return {
      kind: 'json',
      label: 'Node.js Manifest (package.json)',
      detail: 'Check declared npm dependencies for known CVEs via OSV.dev, or format/scan locally.',
      actions: [
        { toolId: 'dependency-auditor', label: 'Audit npm dependencies', hint: 'OSV.dev CVE lookup' },
        ...getActionsForKind('json').filter((a) => a.toolId !== 'dependency-auditor'),
      ],
      canPreviewLocally: true,
    };
  }

  if (lowerName === 'go.mod' || lowerName.endsWith('/go.mod') || lowerName === 'requirements.txt' || lowerName.endsWith('/requirements.txt')) {
    return {
      kind: 'text',
      label: lowerName.includes('go.mod') ? 'Go Module Manifest (go.mod)' : 'Python Requirements (requirements.txt)',
      detail: 'Parse dependencies locally in browser memory and check versions against OSV.dev advisories.',
      actions: [
        { toolId: 'dependency-auditor', label: 'Audit dependencies (OSV)', hint: 'Check CVEs & fixes' },
        ...getActionsForKind('text').filter((a) => a.toolId !== 'dependency-auditor'),
      ],
      canPreviewLocally: true,
    };
  }

  if (ext === 'json' || ext === 'geojson' || mime === 'application/json') {
    return {
      kind: 'json',
      label: 'JSON Data',
      detail: 'Format, validate syntax, minify, sort keys, or scan for embedded secrets.',
      actions: getActionsForKind('json'),
      canPreviewLocally: true,
    };
  }

  if (ext === 'zip' || mime === 'application/zip' || mime === 'application/x-zip-compressed') {
    return {
      kind: 'zip',
      label: 'ZIP Archive',
      detail: 'Inspect archive contents, compression ratios, and path safety offline.',
      actions: getActionsForKind('zip'),
      canPreviewLocally: true,
    };
  }

  if (mime.startsWith('video/') || ['mp4', 'mov', 'm4v', 'ogv', 'mkv', 'avi'].includes(ext)) {
    return {
      kind: 'video',
      label: `Video File (${(ext || mime.split('/')[1] || 'video').toUpperCase()})`,
      detail: 'Convert to RGB or monochrome ASCII pixel art locally with live preview, GIF, PNG, and MP4 export.',
      actions: getActionsForKind('video'),
      canPreviewLocally: true,
    };
  }

  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'webm'].includes(ext)) {
    return {
      kind: 'audio',
      label: `Audio File (${(ext || mime.split('/')[1] || 'audio').toUpperCase()})`,
      detail: 'Inspect waveform, channels, duration, and trim to WAV inside your browser.',
      actions: getActionsForKind('audio'),
      canPreviewLocally: true,
    };
  }

  if (['pem', 'crt', 'cer'].includes(ext)) {
    return {
      kind: 'cert',
      label: 'Certificate / PEM File',
      detail: 'Decode X.509 certificate details, expiry, and SANs locally.',
      actions: getActionsForKind('cert'),
      canPreviewLocally: true,
    };
  }

  if (['pub'].includes(ext)) {
    return {
      kind: 'ssh-key',
      label: 'OpenSSH Public Key',
      detail: 'Check fingerprint, key strength, and authorized_keys restrictions.',
      actions: getActionsForKind('ssh-key'),
      canPreviewLocally: true,
    };
  }

  if (
    mime.startsWith('text/') ||
    ['txt', 'md', 'log', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env', 'conf', 'js', 'ts', 'tsx', 'jsx', 'py', 'go', 'rs', 'java', 'css', 'html', 'sql', 'sh', 'mod'].includes(ext)
  ) {
    return {
      kind: 'text',
      label: ext ? `Text / Code (.${ext})` : 'Plain Text',
      detail: 'Analyze, compare, format, count words, encode/decode, or scan for secrets locally.',
      actions: getActionsForKind('text'),
      canPreviewLocally: true,
    };
  }

  return {
    kind: 'binary',
    label: ext ? `File (.${ext})` : 'Binary File',
    detail: 'Inspect file bytes, entropy profile, magic signature, and SHA-256/512 checksum.',
    actions: getActionsForKind('binary'),
    canPreviewLocally: true,
  };
}

/**
 * Classify pasted clipboard text so Universal Drop immediately suggests the right tools.
 */
export function detectPastedTextKind(text: string): FileDetectionResult {
  const trimmed = text.trim();

  if (/^eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*$/.test(trimmed)) {
    return {
      kind: 'jwt',
      label: 'JWT Token',
      detail: 'Detected a three-part JSON Web Token. Decode claims and check expiration offline.',
      actions: getActionsForKind('jwt'),
      canPreviewLocally: true,
    };
  }

  if (trimmed.includes('-----BEGIN CERTIFICATE-----')) {
    return {
      kind: 'cert',
      label: 'X.509 Certificate (PEM)',
      detail: 'Detected PEM certificate text. Inspect issuer, subject, validity, and SANs.',
      actions: getActionsForKind('cert'),
      canPreviewLocally: true,
    };
  }

  if (/^(?:restrict|from=|command=|\s)*(?:ssh-ed25519|ssh-rsa|ecdsa-sha2-|sk-ssh-ed25519)/i.test(trimmed)) {
    return {
      kind: 'ssh-key',
      label: 'OpenSSH Public Key',
      detail: 'Detected an SSH public key line. Compute fingerprints and check hardening.',
      actions: getActionsForKind('ssh-key'),
      canPreviewLocally: true,
    };
  }

  if (/<svg[\s>]/i.test(trimmed)) {
    return {
      kind: 'svg',
      label: 'SVG Markup',
      detail: 'Detected vector SVG markup. Safely preview and strip unsafe scripts or handlers.',
      actions: getActionsForKind('svg'),
      canPreviewLocally: true,
    };
  }

  if (/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S+\s+HTTP\/\d(?:\.\d)?/im.test(trimmed) || /^HTTP\/\d(?:\.\d)?\s+\d{3}/im.test(trimmed)) {
    return {
      kind: 'http',
      label: 'Raw HTTP Message',
      detail: 'Detected HTTP request or response headers. Lint security flags and generate cURL.',
      actions: getActionsForKind('http'),
      canPreviewLocally: true,
    };
  }

  if (/^Received:/im.test(trimmed) && /^From:/im.test(trimmed)) {
    return {
      kind: 'email-headers',
      label: 'Email Headers',
      detail: 'Detected raw SMTP email headers. Review SPF, DKIM, DMARC, and relay hops.',
      actions: getActionsForKind('email-headers'),
      canPreviewLocally: true,
    };
  }

  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    if (
      /^https?:\/\/(?:www\.|m\.|mobile\.|music\.|web\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com|instagram\.com|instagr\.am|x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com|facebook\.com|fb\.watch|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|vimeo\.com|player\.vimeo\.com|reddit\.com|old\.reddit\.com)\//i.test(
        trimmed
      )
    ) {
      return {
        kind: 'social-media-url',
        label: 'Social Media Video / Post Link',
        detail: 'Detected a supported social media link. Render it live, download thumbnails/assets, or prepare yt-dlp commands.',
        actions: getActionsForKind('social-media-url'),
        canPreviewLocally: true,
      };
    }
    return {
      kind: 'url',
      label: 'Web Link (URL)',
      detail: 'Detected a single URL. Check safety signals, HTTP headers, or OAuth parameters.',
      actions: getActionsForKind('url'),
      canPreviewLocally: true,
    };
  }

  if (/^(?:(?:\d{1,3}\.){3}\d{1,3}|[0-9a-fA-F:]*:[0-9a-fA-F:]+)$/.test(trimmed)) {
    return {
      kind: 'ip-address',
      label: 'IP Address',
      detail: 'Detected an IPv4/IPv6 address. Inspect GeoIP, ASN, RDAP, Tor/VPN status, and exposure.',
      actions: getActionsForKind('ip-address'),
      canPreviewLocally: true,
    };
  }

  if (/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
    return {
      kind: 'email-address',
      label: 'Email Address',
      detail: 'Detected an email address. Audit disposable risk, SPF/DKIM/DMARC, MX, and public breaches.',
      actions: getActionsForKind('email-address'),
      canPreviewLocally: true,
    };
  }

  if (/^\+[1-9]\d{6,14}$/.test(trimmed.replace(/[\s().-]/g, ''))) {
    return {
      kind: 'phone-number',
      label: 'International Phone Number',
      detail: 'Detected an E.164 phone number. Validate country, carrier prefix hint, and line type offline.',
      actions: getActionsForKind('phone-number'),
      canPreviewLocally: true,
    };
  }

  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      JSON.parse(trimmed);
      return {
        kind: 'json',
        label: 'JSON Text',
        detail: 'Valid JSON detected. Format, minify, sort keys, or check for exposed secrets.',
        actions: getActionsForKind('json'),
        canPreviewLocally: true,
      };
    } catch {
      return {
        kind: 'json',
        label: 'Possible JSON (needs fixing)',
        detail: 'Looks like JSON with a syntax issue. Open Format & Validate JSON to locate the error.',
        actions: getActionsForKind('json'),
        canPreviewLocally: true,
      };
    }
  }

  const lines = trimmed.split(/\r?\n/).filter(Boolean);
  if (lines.length >= 2 && lines[0].includes(',') && lines[1].includes(',')) {
    return {
      kind: 'csv',
      label: 'CSV Table Text',
      detail: `Detected ${lines.length} comma-separated lines. Preview as a table or convert to JSON.`,
      actions: getActionsForKind('csv'),
      canPreviewLocally: true,
    };
  }

  return {
    kind: 'text',
    label: 'Pasted Text',
    detail: `${trimmed.length.toLocaleString()} characters ready to format, count, compare, encode, or scan.`,
    actions: getActionsForKind('text'),
    canPreviewLocally: true,
  };
}

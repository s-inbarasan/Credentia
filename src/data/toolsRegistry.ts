import React, { lazy } from 'react';
import {
  Globe,
  Network,
  Server,
  KeyRound,
  Hash,
  Lock,
  Timer,
  Binary,
  Link2,
  Type,
  Mail,
  Eye,
  Image as ImageIcon,
  FileCheck,
  Layers,
  Code2,
  Regex,
  KeySquare,
  Calculator,
  FileCode2,
  FileLock2,
  FileBadge2,
  AlertTriangle,
  ArrowLeftRight,
  Terminal,
  Key,
  Crosshair,
  MailCheck,
  ScrollText,
  Binary as HexIcon,
  Gauge,
  Fingerprint,
  ServerCog,
  ScanEye,
  Braces,
  Table,
  FileText,
  FolderArchive,
  ImageDown,
  PenTool,
  AudioLines,
  AlignLeft,
  GitCompare,
  CaseSensitive,
  Dices,
  Clock,
} from 'lucide-react';

// Lazy-load every tool module so heavy libraries (zxcvbn, exifr) and utilities only load on demand
const HeaderAnalyzer = lazy(() =>
  import('../components/tools/HeaderAnalyzer').then((m) => ({ default: m.HeaderAnalyzer }))
);
const DnsInspector = lazy(() =>
  import('../components/tools/DnsInspector').then((m) => ({ default: m.DnsInspector }))
);
const PortExplorer = lazy(() =>
  import('../components/tools/PortExplorer').then((m) => ({ default: m.PortExplorer }))
);
const CidrCalculator = lazy(() =>
  import('../components/tools/CidrCalculator').then((m) => ({ default: m.CidrCalculator }))
);
const PasswordAnalyzer = lazy(() =>
  import('../components/tools/PasswordAnalyzer').then((m) => ({ default: m.PasswordAnalyzer }))
);
const HashLab = lazy(() =>
  import('../components/tools/HashLab').then((m) => ({ default: m.HashLab }))
);
const AESPlayground = lazy(() =>
  import('../components/tools/AESPlayground').then((m) => ({ default: m.AESPlayground }))
);
const TOTPAuthenticator = lazy(() =>
  import('../components/tools/TOTPAuthenticator').then((m) => ({ default: m.TOTPAuthenticator }))
);
const CyberDecoder = lazy(() =>
  import('../components/tools/CyberDecoder').then((m) => ({ default: m.CyberDecoder }))
);
const CertDecoder = lazy(() =>
  import('../components/tools/CertDecoder').then((m) => ({ default: m.CertDecoder }))
);
const PhishingDetector = lazy(() =>
  import('../components/tools/PhishingDetector').then((m) => ({ default: m.PhishingDetector }))
);
const HomographDetector = lazy(() =>
  import('../components/tools/HomographDetector').then((m) => ({ default: m.HomographDetector }))
);
const EmailHeaderAnalyzer = lazy(() =>
  import('../components/tools/EmailHeaderAnalyzer').then((m) => ({ default: m.EmailHeaderAnalyzer }))
);
const BrowserFingerprint = lazy(() =>
  import('../components/tools/BrowserFingerprint').then((m) => ({ default: m.BrowserFingerprint }))
);
const ExifAnalyzer = lazy(() =>
  import('../components/ExifAnalyzer').then((m) => ({ default: m.ExifAnalyzer }))
);
const FileIntegrityVerifier = lazy(() =>
  import('../components/tools/FileIntegrityVerifier').then((m) => ({ default: m.FileIntegrityVerifier }))
);
const SteganographyLab = lazy(() =>
  import('../components/tools/SteganographyLab').then((m) => ({ default: m.SteganographyLab }))
);
const CodeScanner = lazy(() =>
  import('../components/tools/CodeScanner').then((m) => ({ default: m.CodeScanner }))
);
const RegexTester = lazy(() =>
  import('../components/tools/RegexTester').then((m) => ({ default: m.RegexTester }))
);
const JWTInspector = lazy(() =>
  import('../components/tools/JWTInspector').then((m) => ({ default: m.JWTInspector }))
);
const CspBuilder = lazy(() =>
  import('../components/tools/CspBuilder').then((m) => ({ default: m.CspBuilder }))
);
const SriGenerator = lazy(() =>
  import('../components/tools/SriGenerator').then((m) => ({ default: m.SriGenerator }))
);
const CorsAnalyzer = lazy(() =>
  import('../components/tools/CorsAnalyzer').then((m) => ({ default: m.CorsAnalyzer }))
);
const HttpRequestLinter = lazy(() =>
  import('../components/tools/HttpRequestLinter').then((m) => ({ default: m.HttpRequestLinter }))
);
const SshKeyInspector = lazy(() =>
  import('../components/tools/SshKeyInspector').then((m) => ({ default: m.SshKeyInspector }))
);
const KeypairGenerator = lazy(() =>
  import('../components/tools/KeypairGenerator').then((m) => ({ default: m.KeypairGenerator }))
);
const IocExtractor = lazy(() =>
  import('../components/tools/IocExtractor').then((m) => ({ default: m.IocExtractor }))
);
const EmailAuthBuilder = lazy(() =>
  import('../components/tools/EmailAuthBuilder').then((m) => ({ default: m.EmailAuthBuilder }))
);
const LogAnalyzer = lazy(() =>
  import('../components/tools/LogAnalyzer').then((m) => ({ default: m.LogAnalyzer }))
);
const BinaryInspector = lazy(() =>
  import('../components/tools/BinaryInspector').then((m) => ({ default: m.BinaryInspector }))
);
const CvssCalculator = lazy(() =>
  import('../components/tools/CvssCalculator').then((m) => ({ default: m.CvssCalculator }))
);
const OauthPkceLab = lazy(() =>
  import('../components/tools/OauthPkceLab').then((m) => ({ default: m.OauthPkceLab }))
);
const SshdAuditor = lazy(() =>
  import('../components/tools/SshdAuditor').then((m) => ({ default: m.SshdAuditor }))
);
const SecretScanner = lazy(() =>
  import('../components/tools/SecretScanner').then((m) => ({ default: m.SecretScanner }))
);

// Everyday file, media, text & developer utilities
const JsonFormatter = lazy(() =>
  import('../components/tools/JsonFormatter').then((m) => ({ default: m.JsonFormatter }))
);
const CsvConverter = lazy(() =>
  import('../components/tools/CsvConverter').then((m) => ({ default: m.CsvConverter }))
);
const PdfInspector = lazy(() =>
  import('../components/tools/PdfInspector').then((m) => ({ default: m.PdfInspector }))
);
const ZipInspector = lazy(() =>
  import('../components/tools/ZipInspector').then((m) => ({ default: m.ZipInspector }))
);
const ImageConverter = lazy(() =>
  import('../components/tools/ImageConverter').then((m) => ({ default: m.ImageConverter }))
);
const SvgPreview = lazy(() =>
  import('../components/tools/SvgPreview').then((m) => ({ default: m.SvgPreview }))
);
const AudioInspector = lazy(() =>
  import('../components/tools/AudioInspector').then((m) => ({ default: m.AudioInspector }))
);
const UuidGenerator = lazy(() =>
  import('../components/tools/UuidGenerator').then((m) => ({ default: m.UuidGenerator }))
);
const TimestampConverter = lazy(() =>
  import('../components/tools/TimestampConverter').then((m) => ({ default: m.TimestampConverter }))
);
const WordCounter = lazy(() =>
  import('../components/tools/WordCounter').then((m) => ({ default: m.WordCounter }))
);
const TextCompare = lazy(() =>
  import('../components/tools/TextCompare').then((m) => ({ default: m.TextCompare }))
);
const CaseFormatter = lazy(() =>
  import('../components/tools/CaseFormatter').then((m) => ({ default: m.CaseFormatter }))
);

export type ToolCategoryId =
  | 'file-tools'
  | 'media-tools'
  | 'text-tools'
  | 'developer-tools'
  | 'security-privacy'
  | 'web-threat';

export type ExecutionMode = 'client' | 'stateless-proxy';

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export interface ToolDefinition {
  id: string;
  name: string;
  shortName: string;
  category: ToolCategoryId;
  description: string;
  usageNote: string;
  executionMode: ExecutionMode;
  icon: React.ComponentType<{ className?: string }>;
  tags: string[];
  standards: string[];
  featured?: boolean;
  component: React.LazyExoticComponent<React.ComponentType>;
}

export const TOOL_CATEGORIES: ToolCategoryMeta[] = [
  {
    id: 'file-tools',
    label: 'Files & Data',
    shortLabel: 'Files',
    description: 'Open, inspect, validate, and convert PDFs, ZIP archives, JSON, CSV tables, checksums, and raw file bytes.',
  },
  {
    id: 'media-tools',
    label: 'Images & Audio',
    shortLabel: 'Media',
    description: 'Resize and convert photos, remove hidden camera info, clean SVGs safely, inspect audio waveforms, and hide messages.',
  },
  {
    id: 'text-tools',
    label: 'Text & Writing',
    shortLabel: 'Text',
    description: 'Count words and reading time, compare two drafts side-by-side, change letter case, sort lines, and remove duplicates.',
  },
  {
    id: 'developer-tools',
    label: 'Developer Tools',
    shortLabel: 'Developer',
    description: 'Generate IDs and timestamps, explain cron schedules, test regexes safely, decode tokens, scan code, and build CSP/SRI tags.',
  },
  {
    id: 'security-privacy',
    label: 'Passwords & Privacy',
    shortLabel: 'Privacy',
    description: 'Check password strength, encrypt text, verify hashes, run 2FA codes, generate keys, inspect certificates, and audit browser privacy.',
  },
  {
    id: 'web-threat',
    label: 'Web, Network & Threats',
    shortLabel: 'Web & Net',
    description: 'Check live website headers and DNS records, score suspicious links, inspect email headers, extract IPs, and calculate subnets.',
  },
];

export const TOOLS_REGISTRY: ToolDefinition[] = [
  /* ------------------------------------------------------------------------ */
  /* Files & Data (6)                                                         */
  /* ------------------------------------------------------------------------ */
  {
    id: 'json-formatter',
    name: 'Format & Validate JSON',
    shortName: 'Format JSON',
    category: 'file-tools',
    description: 'Pretty-print, minify, sort keys, and pinpoint exact syntax errors in JSON files or pasted data.',
    usageNote: 'Processed entirely in your browser tab. Files never leave your device.',
    executionMode: 'client',
    icon: Braces,
    tags: ['JSON', 'Format', 'Validate', 'Minify'],
    standards: ['RFC 8259'],
    featured: true,
    component: JsonFormatter,
  },
  {
    id: 'csv-converter',
    name: 'Preview & Convert CSV',
    shortName: 'CSV Converter',
    category: 'file-tools',
    description: 'View CSV or TSV files as a searchable table and convert cleanly between CSV and JSON with safe spreadsheet export.',
    usageNote: 'Runs locally in browser memory with RFC 4180 quote handling and formula-injection escaping.',
    executionMode: 'client',
    icon: Table,
    tags: ['CSV', 'TSV', 'JSON', 'Table'],
    standards: ['RFC 4180'],
    component: CsvConverter,
  },
  {
    id: 'pdf-inspector',
    name: 'Inspect PDF Details',
    shortName: 'PDF Inspector',
    category: 'file-tools',
    description: 'Check PDF version, page count, document metadata, encryption status, and potentially risky actions like scripts or embedded files.',
    usageNote: 'Reads PDF bytes locally in your browser without uploading or executing scripts.',
    executionMode: 'client',
    icon: FileText,
    tags: ['PDF', 'Metadata', 'Pages', 'Safety'],
    standards: ['ISO 32000'],
    featured: true,
    component: PdfInspector,
  },
  {
    id: 'zip-inspector',
    name: 'Open & Inspect ZIP Files',
    shortName: 'ZIP Inspector',
    category: 'file-tools',
    description: 'List every file inside a ZIP, DOCX, XLSX, or JAR archive, check for unsafe extraction paths, and preview or download entries.',
    usageNote: 'Decompresses supported entries locally via native browser DecompressionStream without uploading.',
    executionMode: 'client',
    icon: FolderArchive,
    tags: ['ZIP', 'Archive', 'Files', 'Path Check'],
    standards: ['APPNOTE.TXT'],
    component: ZipInspector,
  },
  {
    id: 'file-integrity-verifier',
    name: 'Verify File Checksum',
    shortName: 'File Checksum',
    category: 'file-tools',
    description: 'Calculate SHA-256, SHA-512, and SHA-1 fingerprints for any file and compare against a publisher checksum.',
    usageNote: 'Uses Web Crypto API in local RAM. No files are uploaded to any server.',
    executionMode: 'client',
    icon: FileCheck,
    tags: ['SHA-256', 'SHA-512', 'Checksum', 'Verify'],
    standards: ['FIPS 180-4'],
    component: FileIntegrityVerifier,
  },
  {
    id: 'binary-inspector',
    name: 'Inspect File Bytes & Hex',
    shortName: 'File Inspector',
    category: 'file-tools',
    description: 'Check true file type signatures, spot mismatched file extensions, view randomness charts, read hex dumps, and pull readable text strings.',
    usageNote: 'Reads file bytes locally (≤10 MB) — never executes or uploads files.',
    executionMode: 'client',
    icon: HexIcon,
    tags: ['Hex', 'Entropy', 'File Type', 'Strings'],
    standards: ['Shannon Entropy'],
    component: BinaryInspector,
  },

  /* ------------------------------------------------------------------------ */
  /* Images & Audio (5)                                                       */
  /* ------------------------------------------------------------------------ */
  {
    id: 'image-converter',
    name: 'Resize & Convert Images',
    shortName: 'Image Converter',
    category: 'media-tools',
    description: 'Resize photos, adjust compression quality, and convert between PNG, JPEG, and WebP right inside your browser.',
    usageNote: 'Canvas rendering happens strictly on your device. Original files are never altered or uploaded.',
    executionMode: 'client',
    icon: ImageDown,
    tags: ['PNG', 'JPEG', 'WebP', 'Resize', 'Compress'],
    standards: ['HTML5 Canvas'],
    featured: true,
    component: ImageConverter,
  },
  {
    id: 'exif-analyzer',
    name: 'Remove Hidden Photo Info',
    shortName: 'Photo Info Cleaner',
    category: 'media-tools',
    description: 'View camera model, software, dates, and GPS location inside JPEG, PNG, or WebP photos and download a clean stripped copy.',
    usageNote: 'Runs entirely in browser memory (10 MB limit). Preserves alpha transparency on PNG and WebP exports.',
    executionMode: 'client',
    icon: ImageIcon,
    tags: ['EXIF', 'GPS', 'Photos', 'Privacy'],
    standards: ['EXIF 2.32'],
    featured: true,
    component: ExifAnalyzer,
  },
  {
    id: 'svg-preview',
    name: 'Preview & Clean SVG',
    shortName: 'SVG Preview',
    category: 'media-tools',
    description: 'Safely preview SVG vector graphics while stripping embedded scripts, unsafe links, and inline event handlers.',
    usageNote: 'Sanitized SVG previews load inside isolated image tags — never injected directly into the page.',
    executionMode: 'client',
    icon: PenTool,
    tags: ['SVG', 'Vector', 'Clean', 'Preview'],
    standards: ['SVG 2'],
    component: SvgPreview,
  },
  {
    id: 'audio-inspector',
    name: 'Inspect & Trim Audio',
    shortName: 'Audio Inspector',
    category: 'media-tools',
    description: 'View audio waveform, duration, sample rate, and channels, play it back, and export a trimmed WAV clip.',
    usageNote: 'Decoded locally via Web Audio API. Audio files never leave your browser.',
    executionMode: 'client',
    icon: AudioLines,
    tags: ['Audio', 'Waveform', 'Trim', 'WAV'],
    standards: ['Web Audio API'],
    component: AudioInspector,
  },
  {
    id: 'steganography-lab',
    name: 'Hide or Read Messages in Images',
    shortName: 'Image Messages',
    category: 'media-tools',
    description: 'Hide short text messages inside PNG image pixels or read hidden messages back with capacity tracking.',
    usageNote: 'Concealment only — combine with Encrypt Text when confidentiality is required.',
    executionMode: 'client',
    icon: Layers,
    tags: ['PNG', 'Hide Text', 'LSB', 'Pixels'],
    standards: ['RGB LSB Encoding'],
    component: SteganographyLab,
  },

  /* ------------------------------------------------------------------------ */
  /* Text & Writing (3)                                                       */
  /* ------------------------------------------------------------------------ */
  {
    id: 'word-counter',
    name: 'Count Words & Text Stats',
    shortName: 'Word Counter',
    category: 'text-tools',
    description: 'Count words, characters, sentences, paragraphs, reading time, speaking time, and most repeated words instantly.',
    usageNote: 'Runs offline in browser memory. Text is never saved or transmitted.',
    executionMode: 'client',
    icon: AlignLeft,
    tags: ['Words', 'Characters', 'Reading Time', 'Stats'],
    standards: ['UTF-8'],
    component: WordCounter,
  },
  {
    id: 'text-compare',
    name: 'Compare Two Texts',
    shortName: 'Compare Text',
    category: 'text-tools',
    description: 'Spot every added, removed, or unchanged line between two drafts, configs, or JSON snippets with unified or side-by-side diff.',
    usageNote: 'Computed locally in your browser. Export results as a standard .diff file.',
    executionMode: 'client',
    icon: GitCompare,
    tags: ['Diff', 'Compare', 'Lines', 'Text'],
    standards: ['LCS Diff'],
    component: TextCompare,
  },
  {
    id: 'case-formatter',
    name: 'Convert Case & Clean Text',
    shortName: 'Case & Clean',
    category: 'text-tools',
    description: 'Switch between UPPER, lower, Title, camelCase, snake_case, and URL slugs, or trim spaces, sort lines, and remove duplicates.',
    usageNote: 'Instant offline text formatting with one-click copy and download.',
    executionMode: 'client',
    icon: CaseSensitive,
    tags: ['Case', 'Slug', 'Sort', 'Deduplicate'],
    standards: ['Unicode'],
    component: CaseFormatter,
  },

  /* ------------------------------------------------------------------------ */
  /* Developer Tools (11)                                                     */
  /* ------------------------------------------------------------------------ */
  {
    id: 'uuid-generator',
    name: 'Generate UUIDs & Random IDs',
    shortName: 'ID Generator',
    category: 'developer-tools',
    description: 'Generate secure random UUID v4, time-sortable UUID v7, or compact NanoID strings in bulk with custom formatting.',
    usageNote: 'Generated locally with Web Crypto CSPRNG.',
    executionMode: 'client',
    icon: Dices,
    tags: ['UUID', 'UUID v7', 'NanoID', 'Random ID'],
    standards: ['RFC 9562'],
    component: UuidGenerator,
  },
  {
    id: 'timestamp-converter',
    name: 'Convert Timestamps & Cron',
    shortName: 'Timestamps & Cron',
    category: 'developer-tools',
    description: 'Convert Unix timestamps (seconds or ms) to readable dates and back, or explain 5-field cron schedules with upcoming runs.',
    usageNote: 'Calculated locally using your browser timezone and UTC.',
    executionMode: 'client',
    icon: Clock,
    tags: ['Unix', 'Epoch', 'Date', 'Cron'],
    standards: ['ISO 8601'],
    component: TimestampConverter,
  },
  {
    id: 'cyber-decoder',
    name: 'Encode & Decode Text',
    shortName: 'Encode / Decode',
    category: 'developer-tools',
    description: 'Convert text between Base64, Base64URL, Hex, URL encoding, binary, ROT13, and HTML entities with UTF-8 byte counts.',
    usageNote: 'Pure local string transformations without unsafe HTML parsing.',
    executionMode: 'client',
    icon: Binary,
    tags: ['Base64', 'URL', 'Hex', 'HTML', 'ROT13'],
    standards: ['RFC 4648'],
    component: CyberDecoder,
  },
  {
    id: 'regex-tester',
    name: 'Test Regular Expressions Safely',
    shortName: 'Regex Tester',
    category: 'developer-tools',
    description: 'Test regex matches and capture groups inside a timeout-guarded Web Worker with warnings for slow backtracking patterns.',
    usageNote: 'Worker isolation (500 ms limit) keeps your browser tab responsive.',
    executionMode: 'client',
    icon: Regex,
    tags: ['Regex', 'ReDoS', 'Worker', 'Groups'],
    standards: ['ECMAScript RegExp'],
    component: RegexTester,
  },
  {
    id: 'jwt-inspector',
    name: 'Inspect & Verify JWT Tokens',
    shortName: 'JWT Inspector',
    category: 'developer-tools',
    description: 'Decode JWT headers and claims, spot expired or unsafe "alg: none" tokens, and verify HS256/384/512 signatures offline.',
    usageNote: 'Tokens and test secrets are processed exclusively inside your browser via Web Crypto.',
    executionMode: 'client',
    icon: KeySquare,
    tags: ['JWT', 'Token', 'HS256', 'Claims'],
    standards: ['RFC 7519', 'RFC 7515'],
    component: JWTInspector,
  },
  {
    id: 'code-scanner',
    name: 'Scan Code for Security Risks',
    shortName: 'Code Scanner',
    category: 'developer-tools',
    description: 'Check code snippets across 12 common security rules including SQL concatenation, XSS sinks, hardcoded keys, and weak randomness.',
    usageNote: 'Heuristic line-based scanner that skips comments. Does not replace full AST or taint analysis.',
    executionMode: 'client',
    icon: Code2,
    tags: ['SAST', 'XSS', 'SQLi', 'Secrets'],
    standards: ['OWASP Top 10'],
    component: CodeScanner,
  },
  {
    id: 'secret-scanner',
    name: 'Find Leaked Keys & Passwords',
    shortName: 'Secret Scanner',
    category: 'developer-tools',
    description: 'Scan .env, YAML, JSON, and config files for 19 token signatures and suspicious high-randomness values with masked previews.',
    usageNote: 'Runs strictly in browser memory. Matches are masked and never logged.',
    executionMode: 'client',
    icon: ScanEye,
    tags: ['Secrets', '.env', 'Tokens', 'API Keys'],
    standards: ['Offline Heuristics'],
    component: SecretScanner,
  },
  {
    id: 'csp-builder',
    name: 'Build Content Security Policy',
    shortName: 'CSP Builder',
    category: 'developer-tools',
    description: 'Create Content-Security-Policy rules visually, check existing headers for weak settings, and export HTTP, Nginx, or Caddy snippets.',
    usageNote: 'Client-side CSP parser and rule grader. Always test in report-only mode first.',
    executionMode: 'client',
    icon: FileLock2,
    tags: ['CSP', 'XSS', 'Headers', 'Nginx'],
    standards: ['W3C CSP Level 3'],
    component: CspBuilder,
  },
  {
    id: 'sri-generator',
    name: 'Generate CDN Integrity Tags',
    shortName: 'SRI Generator',
    category: 'developer-tools',
    description: 'Create SHA-256, SHA-384, or SHA-512 integrity hashes and HTML tags for scripts or stylesheets, and verify existing tags.',
    usageNote: 'Computed locally via Web Crypto API. Files never leave your browser.',
    executionMode: 'client',
    icon: FileCode2,
    tags: ['SRI', 'CDN', 'SHA-384', 'HTML'],
    standards: ['W3C Subresource Integrity'],
    component: SriGenerator,
  },
  {
    id: 'cvss-calculator',
    name: 'Calculate Risk Score (CVSS)',
    shortName: 'CVSS Calculator',
    category: 'developer-tools',
    description: 'Compute exact FIRST CVSS v3.1 severity scores, parse vector strings, compare two ratings, and export Markdown advisories.',
    usageNote: 'Implements the FIRST CVSS v3.1 scoring formula offline.',
    executionMode: 'client',
    icon: Gauge,
    tags: ['CVSS', 'Risk', 'Severity', 'Triage'],
    standards: ['FIRST CVSS v3.1'],
    component: CvssCalculator,
  },
  {
    id: 'oauth-pkce-lab',
    name: 'OAuth PKCE & URL Checker',
    shortName: 'OAuth & PKCE',
    category: 'developer-tools',
    description: 'Generate secure S256 PKCE codes, state, and nonce values, and check OAuth login URLs for common setup mistakes.',
    usageNote: 'Uses Web Crypto CSPRNG and SHA-256 strictly in browser memory.',
    executionMode: 'client',
    icon: AlertTriangle,
    tags: ['OAuth', 'PKCE', 'OIDC', 'S256'],
    standards: ['RFC 7636', 'OAuth 2.1'],
    component: OauthPkceLab,
  },

  /* ------------------------------------------------------------------------ */
  /* Passwords & Privacy (10)                                                 */
  /* ------------------------------------------------------------------------ */
  {
    id: 'password-analyzer',
    name: 'Check Password Strength & Generate',
    shortName: 'Passwords',
    category: 'security-privacy',
    description: 'Measure how hard a password is to guess, estimate crack time, and create strong random passwords or word passphrases.',
    usageNote: 'Uses crypto.getRandomValues() strictly inside your browser.',
    executionMode: 'client',
    icon: KeyRound,
    tags: ['Password', 'Strength', 'Generator', 'Passphrase'],
    standards: ['NIST SP 800-63B'],
    featured: true,
    component: PasswordAnalyzer,
  },
  {
    id: 'hash-lab',
    name: 'Generate Security Hashes',
    shortName: 'Hash Generator',
    category: 'security-privacy',
    description: 'Create MD5, SHA-1, SHA-256, SHA-384, and SHA-512 hashes or keyed HMAC signatures, and verify if two digests match.',
    usageNote: 'Runs in-browser using Web Crypto API and UTF-8 safe MD5.',
    executionMode: 'client',
    icon: Hash,
    tags: ['SHA-256', 'SHA-512', 'HMAC', 'MD5'],
    standards: ['FIPS 180-4', 'RFC 2104'],
    component: HashLab,
  },
  {
    id: 'aes-playground',
    name: 'Encrypt & Decrypt Text (AES)',
    shortName: 'Encrypt Text',
    category: 'security-privacy',
    description: 'Lock or unlock sensitive text with authenticated AES-256-GCM encryption derived from your passphrase using PBKDF2.',
    usageNote: 'Strictly client-side Web Crypto encryption. Passphrases are never transmitted or stored.',
    executionMode: 'client',
    icon: Lock,
    tags: ['AES-256', 'Encrypt', 'Decrypt', 'Vault'],
    standards: ['NIST SP 800-38D'],
    featured: true,
    component: AESPlayground,
  },
  {
    id: 'totp-authenticator',
    name: '2FA Code Generator (TOTP)',
    shortName: '2FA Codes',
    category: 'security-privacy',
    description: 'Generate and check 6- or 8-digit one-time login codes (SHA-1/256/512) with live countdowns and otpauth link export.',
    usageNote: 'Computed locally inside Web Crypto without syncing secrets anywhere.',
    executionMode: 'client',
    icon: Timer,
    tags: ['2FA', 'MFA', 'TOTP', 'Codes'],
    standards: ['RFC 6238', 'RFC 4226'],
    component: TOTPAuthenticator,
  },
  {
    id: 'cert-decoder',
    name: 'Inspect SSL/TLS Certificate',
    shortName: 'Cert Decoder',
    category: 'security-privacy',
    description: 'Decode PEM certificates offline to read owner, issuer, expiry date, covered domains (SANs), key type, and fingerprints.',
    usageNote: 'Pure offline ASN.1 decoder. Does not check online revocation lists.',
    executionMode: 'client',
    icon: FileBadge2,
    tags: ['SSL', 'TLS', 'X.509', 'PEM'],
    standards: ['RFC 5280'],
    component: CertDecoder,
  },
  {
    id: 'ssh-key-inspector',
    name: 'Inspect SSH Public Key',
    shortName: 'SSH Keys',
    category: 'security-privacy',
    description: 'Check OpenSSH public keys (Ed25519, RSA, ECDSA, FIDO2) for fingerprints, strength rating, and authorized_keys restrictions.',
    usageNote: 'Public keys only — rejects private keys. Runs offline via Web Crypto.',
    executionMode: 'client',
    icon: Key,
    tags: ['SSH', 'Ed25519', 'RSA', 'Fingerprint'],
    standards: ['RFC 4253'],
    component: SshKeyInspector,
  },
  {
    id: 'keypair-generator',
    name: 'Generate Keypair (PEM & JWK)',
    shortName: 'Keypair Gen',
    category: 'security-privacy',
    description: 'Create ECDSA or RSA public/private keypairs in your browser, export PEM or JWK, and test live message signing.',
    usageNote: 'Generated purely in volatile browser RAM via crypto.subtle.generateKey().',
    executionMode: 'client',
    icon: Fingerprint,
    tags: ['ECDSA', 'RSA', 'PEM', 'JWK'],
    standards: ['RFC 7517', 'RFC 7638'],
    component: KeypairGenerator,
  },
  {
    id: 'sshd-auditor',
    name: 'Audit SSH Server Config',
    shortName: 'SSH Config Audit',
    category: 'security-privacy',
    description: 'Check sshd_config files against 16 hardening best practices, flag weak ciphers, and export a cleaned-up configuration.',
    usageNote: 'Offline config parser covering global settings before Match blocks.',
    executionMode: 'client',
    icon: ServerCog,
    tags: ['OpenSSH', 'sshd', 'Hardening', 'Linux'],
    standards: ['CIS Linux Benchmark'],
    component: SshdAuditor,
  },
  {
    id: 'browser-fingerprint',
    name: 'Check Browser Privacy Exposure',
    shortName: 'Browser Privacy',
    category: 'security-privacy',
    description: 'See what websites can learn about your browser — screen, canvas, WebGL, audio, timezone, and storage — with clear scores.',
    usageNote: 'Reads signals from this tab locally and never transmits your profile.',
    executionMode: 'client',
    icon: Eye,
    tags: ['Privacy', 'Canvas', 'WebGL', 'Tracking'],
    standards: ['W3C Fingerprinting Guidance'],
    component: BrowserFingerprint,
  },
  {
    id: 'log-analyzer',
    name: 'Inspect Server & Security Logs',
    shortName: 'Log Analyzer',
    category: 'security-privacy',
    description: 'Spot suspicious requests like SQLi, XSS, Log4Shell, path traversal, scanner bots, and noisy IPs inside Nginx, JSONL, or Syslog files.',
    usageNote: 'Processes pasted text or uploaded files (≤5 MB) solely in browser RAM.',
    executionMode: 'client',
    icon: ScrollText,
    tags: ['Logs', 'Nginx', 'Syslog', 'Attacks'],
    standards: ['Offline Heuristics'],
    component: LogAnalyzer,
  },

  /* ------------------------------------------------------------------------ */
  /* Web, Network & Threats (11)                                              */
  /* ------------------------------------------------------------------------ */
  {
    id: 'header-analyzer',
    name: 'Check Website Security Headers',
    shortName: 'Header Check',
    category: 'web-threat',
    description: 'Audit a live website’s HTTP security headers across 9 weighted checks, inspect redirects, and copy ready server fixes.',
    usageNote: 'Uses the stateless /api/check-headers proxy to bypass browser CORS limits. Private and loopback hosts are blocked.',
    executionMode: 'stateless-proxy',
    icon: Globe,
    tags: ['Headers', 'HSTS', 'CSP', 'Website'],
    standards: ['OWASP Secure Headers'],
    featured: true,
    component: HeaderAnalyzer,
  },
  {
    id: 'dns-inspector',
    name: 'Look Up DNS & Email Records',
    shortName: 'DNS Lookup',
    category: 'web-threat',
    description: 'Check A, AAAA, TXT, MX, NS, CAA, CNAME, and SOA DNS records with automatic SPF and DMARC grading.',
    usageNote: 'Queries Cloudflare DoH through the stateless /api/dns proxy with an allowlist of 12 record types.',
    executionMode: 'stateless-proxy',
    icon: Network,
    tags: ['DNS', 'SPF', 'DMARC', 'MX'],
    standards: ['RFC 7208', 'RFC 7489'],
    featured: true,
    component: DnsInspector,
  },
  {
    id: 'phishing-detector',
    name: 'Check Suspicious Links & Messages',
    shortName: 'Link Safety Check',
    category: 'web-threat',
    description: 'Scan URLs or suspicious texts for warning signs like fake subdomains, IP addresses, punycode tricks, and urgency cues.',
    usageNote: 'Offline heuristic analysis only. Never visits or contacts the pasted URL.',
    executionMode: 'client',
    icon: Link2,
    tags: ['Phishing', 'URL', 'Scam', 'Safety'],
    standards: ['Offline Heuristics'],
    component: PhishingDetector,
  },
  {
    id: 'homograph-detector',
    name: 'Detect Lookalike Domain Names',
    shortName: 'Lookalike Check',
    category: 'web-threat',
    description: 'Decode xn-- Punycode domain names into readable Unicode and highlight deceptive lookalike characters.',
    usageNote: 'Runs entirely offline using a pure TypeScript Punycode decoder.',
    executionMode: 'client',
    icon: Type,
    tags: ['Punycode', 'IDN', 'Domains', 'Spoof'],
    standards: ['RFC 3492', 'UTS #39'],
    component: HomographDetector,
  },
  {
    id: 'email-header-analyzer',
    name: 'Inspect Email Headers',
    shortName: 'Email Headers',
    category: 'web-threat',
    description: 'Check pasted email headers for SPF, DKIM, and DMARC results, mismatched Reply-To addresses, and mail server hops.',
    usageNote: 'Pasted headers are parsed locally in memory and never uploaded.',
    executionMode: 'client',
    icon: Mail,
    tags: ['Email', 'SPF', 'DKIM', 'DMARC'],
    standards: ['RFC 5322', 'RFC 8601'],
    component: EmailHeaderAnalyzer,
  },
  {
    id: 'email-auth-builder',
    name: 'Build SPF, DMARC & MTA-STS',
    shortName: 'Email Auth Builder',
    category: 'web-threat',
    description: 'Check SPF DNS lookup limits, create and grade DMARC records, and generate MTA-STS email security policies.',
    usageNote: 'Runs offline against pasted records and form fields.',
    executionMode: 'client',
    icon: MailCheck,
    tags: ['SPF', 'DMARC', 'MTA-STS', 'Email'],
    standards: ['RFC 7208', 'RFC 7489'],
    component: EmailAuthBuilder,
  },
  {
    id: 'ioc-extractor',
    name: 'Extract & Defang Links, IPs & Hashes',
    shortName: 'Extract Indicators',
    category: 'web-threat',
    description: 'Pull IP addresses, URLs, domains, emails, hashes, CVEs, and ATT&CK IDs from messy reports, safely defang links, or export CSV/STIX.',
    usageNote: 'Pure offline extraction. Never contacts extracted links or addresses.',
    executionMode: 'client',
    icon: Crosshair,
    tags: ['IPs', 'URLs', 'Hashes', 'Defang', 'STIX'],
    standards: ['STIX 2.1'],
    component: IocExtractor,
  },
  {
    id: 'cors-analyzer',
    name: 'Check CORS Sharing Rules',
    shortName: 'CORS Analyzer',
    category: 'web-threat',
    description: 'Test origin and credential sharing rules for common bypass mistakes and export safer Nginx, Express, or Caddy configs.',
    usageNote: 'Evaluates CORS rules offline inside your browser.',
    executionMode: 'client',
    icon: ArrowLeftRight,
    tags: ['CORS', 'Origins', 'API', 'Config'],
    standards: ['Fetch Standard'],
    component: CorsAnalyzer,
  },
  {
    id: 'http-request-linter',
    name: 'Inspect Raw HTTP Messages',
    shortName: 'HTTP Linter',
    category: 'web-threat',
    description: 'Paste raw HTTP requests or responses to catch conflicting headers, smuggling risks, and weak cookie flags, plus safe cURL export.',
    usageNote: 'Pure offline RFC linter. Never sends the pasted request.',
    executionMode: 'client',
    icon: Terminal,
    tags: ['HTTP', 'Cookies', 'cURL', 'Headers'],
    standards: ['RFC 9110', 'RFC 9112'],
    component: HttpRequestLinter,
  },
  {
    id: 'cidr-calculator',
    name: 'Calculate IP Subnets (CIDR)',
    shortName: 'Subnet Calculator',
    category: 'web-threat',
    description: 'Calculate network ranges, broadcast addresses, usable hosts, binary masks, IP membership checks, and subnet splits.',
    usageNote: 'Pure bitwise calculation executed offline in your browser tab.',
    executionMode: 'client',
    icon: Calculator,
    tags: ['CIDR', 'IPv4', 'IPv6', 'Subnet'],
    standards: ['RFC 4632', 'RFC 3021'],
    component: CidrCalculator,
  },
  {
    id: 'port-explorer',
    name: 'Look Up Common Network Ports',
    shortName: 'Port Reference',
    category: 'web-threat',
    description: 'Search 52 common TCP and UDP ports with plain descriptions, risk notes, and firewall hardening tips.',
    usageNote: 'Offline local reference database. Does not scan external hosts.',
    executionMode: 'client',
    icon: Server,
    tags: ['Ports', 'TCP', 'UDP', 'Firewall'],
    standards: ['IANA Service Registry'],
    component: PortExplorer,
  },
];

export const CLIENT_TOOLS_COUNT = TOOLS_REGISTRY.filter((t) => t.executionMode === 'client').length;
export const PROXY_TOOLS_COUNT = TOOLS_REGISTRY.filter((t) => t.executionMode === 'stateless-proxy').length;

export function getToolById(id: string): ToolDefinition | undefined {
  return TOOLS_REGISTRY.find((t) => t.id === id);
}

export function getCategoryById(id: string): ToolCategoryMeta | undefined {
  return TOOL_CATEGORIES.find((c) => c.id === id);
}

export function getToolsByCategory(categoryId: ToolCategoryId): ToolDefinition[] {
  return TOOLS_REGISTRY.filter((t) => t.category === categoryId);
}

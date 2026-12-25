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
  FileSignature,
  Cpu,
  PackageSearch,
  Webhook,
  Phone,
  Radar,
  Clapperboard,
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

// Advanced cybersecurity and cryptographic labs
const WireguardConfig = lazy(() =>
  import('../components/tools/WireguardConfig').then((m) => ({ default: m.WireguardConfig }))
);
const JwtSigner = lazy(() =>
  import('../components/tools/JwtSigner').then((m) => ({ default: m.JwtSigner }))
);
const DnssecAnalyzer = lazy(() =>
  import('../components/tools/DnssecAnalyzer').then((m) => ({ default: m.DnssecAnalyzer }))
);
const KdfLab = lazy(() =>
  import('../components/tools/KdfLab').then((m) => ({ default: m.KdfLab }))
);
const SbomAnalyzer = lazy(() =>
  import('../components/tools/SbomAnalyzer').then((m) => ({ default: m.SbomAnalyzer }))
);
const SarifViewer = lazy(() =>
  import('../components/tools/SarifViewer').then((m) => ({ default: m.SarifViewer }))
);
const YaraLinter = lazy(() =>
  import('../components/tools/YaraLinter').then((m) => ({ default: m.YaraLinter }))
);
const TechFingerprinter = lazy(() =>
  import('../components/tools/TechFingerprinter').then((m) => ({ default: m.TechFingerprinter }))
);
const JsEndpointExtractor = lazy(() =>
  import('../components/tools/JsEndpointExtractor').then((m) => ({ default: m.JsEndpointExtractor }))
);
const DnsSslAuditor = lazy(() =>
  import('../components/tools/DnsSslAuditor').then((m) => ({ default: m.DnsSslAuditor }))
);
const DependencyAuditor = lazy(() =>
  import('../components/tools/DependencyAuditor').then((m) => ({ default: m.DependencyAuditor }))
);
const WebhookDebugger = lazy(() =>
  import('../components/tools/WebhookDebugger').then((m) => ({ default: m.WebhookDebugger }))
);
const IpIntelTool = lazy(() =>
  import('../components/tools/IpIntelTool').then((m) => ({ default: m.IpIntelTool }))
);
const PhoneIntelTool = lazy(() =>
  import('../components/tools/PhoneIntelTool').then((m) => ({ default: m.PhoneIntelTool }))
);
const EmailIntelTool = lazy(() =>
  import('../components/tools/EmailIntelTool').then((m) => ({ default: m.EmailIntelTool }))
);
const ExposureIntelTool = lazy(() =>
  import('../components/tools/ExposureIntelTool').then((m) => ({ default: m.ExposureIntelTool }))
);
const SocialMediaTool = lazy(() =>
  import('../components/tools/SocialMediaTool').then((m) => ({ default: m.SocialMediaTool }))
);
const WebVulnMaster = lazy(() =>
  import('../components/tools/WebVulnMaster').then((m) => ({ default: m.WebVulnMaster }))
);
const AsciiPixelStudio = lazy(() =>
  import('../components/tools/AsciiPixelStudio').then((m) => ({ default: m.AsciiPixelStudio }))
);

export type ToolCategoryId =
  | 'file-tools'
  | 'media-tools'
  | 'text-tools'
  | 'developer-tools'
  | 'security-privacy'
  | 'web-threat'
  | 'intel-osint';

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
  technicalTerm: string;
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
    label: 'Images, Video & Audio',
    shortLabel: 'Media',
    description: 'Render & download public social media videos/posts, resize and convert photos, remove hidden camera info, clean SVGs safely, inspect audio waveforms, and hide messages.',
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
    description: 'Generate IDs and timestamps, explain cron schedules, test regexes safely, decode tokens, sign JWTs, and build CSP/SRI tags.',
  },
  {
    id: 'security-privacy',
    label: 'Passwords & Privacy',
    shortLabel: 'Privacy',
    description: 'Check password strength, encrypt text, verify hashes, run 2FA codes, build WireGuard configs, test PBKDF2, and audit certificates.',
  },
  {
    id: 'web-threat',
    label: 'Web, Network & Threats',
    shortLabel: 'Web & Net',
    description: 'Check live website headers and DNS records, analyze DNSSEC keys, score suspicious links, inspect email headers, and calculate subnets.',
  },
  {
    id: 'intel-osint',
    label: 'IP, Phone & Email Intel',
    shortLabel: 'IP/Phone/Email',
    description: 'Deterministic IP geolocation/ASN/RDAP lookups, offline phone numbering analysis, email SPF/DKIM/DMARC & disposable audits, and public breach exposure checks.',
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
    technicalTerm: 'RFC 8259 ECMAScript JSON Parser & Formatter',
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
    technicalTerm: 'RFC 4180 Delimited Text Parser & JSON Serializer',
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
    technicalTerm: 'ISO 32000-1 Document Structure & Incremental Update Parser',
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
    technicalTerm: 'PKWARE APPNOTE .ZIP / Deflate Stream File Directory',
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
    technicalTerm: 'FIPS 180-4 / FIPS 202 Merkle Chunk Hash Verifier',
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
    technicalTerm: 'Hexadecimal & ASCII Canonical Byte Offset Dump',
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
  /* Images, Video & Audio (7)                                                */
  /* ------------------------------------------------------------------------ */
  {
    id: 'ascii-pixel-studio',
    name: 'ASCII Pixel Video & Image Studio',
    shortName: 'ASCII Pixel Studio',
    technicalTerm: 'Video & Image ASCII Converter',
    category: 'media-tools',
    description: 'Turn any video or image into live color or monochrome ASCII art with adjustable resolution, characters, aspect ratios, and PNG, GIF, or video export.',
    usageNote: 'Preview and exports run locally in your browser with optional Local Engine rendering for MP4 with audio.',
    executionMode: 'client',
    icon: Terminal,
    tags: ['ASCII', 'Video', 'Image', 'GIF', 'MP4', 'Pixel Art', 'OpenCV', 'colour_eye'],
    standards: ['GIF89a', 'HTML5 Canvas', 'FFmpeg'],
    featured: true,
    component: AsciiPixelStudio,
  },
  {
    id: 'social-media-downloader',
    name: 'View & Download Social Media Posts',
    shortName: 'Social Media Viewer',
    technicalTerm: 'Multi-Platform oEmbed Renderer, Sandboxed Embed & yt-dlp Downloader',
    category: 'media-tools',
    description: 'Paste public YouTube, Instagram, X (Twitter), Facebook, TikTok, Vimeo, or Reddit links to render live embeds/posts, download thumbnails or direct CDN media, and extract HD MP4/MP3 locally via yt-dlp.',
    usageNote: 'Renders official sandboxed embeds with zero raw HTML injection and a strict CDN-allowlisted download proxy (25 MB cap). Connect Credentia Local Engine with yt-dlp for full HD local downloads.',
    executionMode: 'stateless-proxy',
    icon: Clapperboard,
    tags: ['YouTube', 'Instagram', 'X', 'Twitter', 'Facebook', 'TikTok', 'Vimeo', 'Video', 'Download', 'yt-dlp'],
    standards: ['oEmbed 1.0', 'OpenGraph', 'yt-dlp'],
    featured: true,
    component: SocialMediaTool,
  },
  {
    id: 'image-converter',
    name: 'Resize & Convert Images',
    shortName: 'Image Converter',
    technicalTerm: 'HTML5 Canvas / Blob Raster Transcoding & Resampling',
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
    name: 'Remove Hidden Photo Info & Find AI Tags',
    shortName: 'EXIF & AI Tag Finder',
    technicalTerm: 'EXIF/IPTC/C2PA Provenance & Pixel LSB Steganography Inspector',
    category: 'media-tools',
    description: 'Inspect camera metadata and GPS, detect AI-generated C2PA/prompt tags and pixelated LSB watermarks, and download a clean tag-free copy or an optional AI-tagged PNG.',
    usageNote: 'Runs entirely in browser memory (10 MB limit). Choose Clean Only to remove all EXIF, GPS, and AI/LSB tags, or export an AI-tagged PNG with PII stripped.',
    executionMode: 'client',
    icon: ImageIcon,
    tags: ['EXIF', 'AI Tag Finder', 'C2PA', 'Pixel Stego', 'GPS', 'Privacy'],
    standards: ['EXIF 2.32', 'C2PA', 'Stealth PNGInfo'],
    featured: true,
    component: ExifAnalyzer,
  },
  {
    id: 'svg-preview',
    name: 'Preview & Clean SVG',
    shortName: 'SVG Preview',
    technicalTerm: 'W3C SVG 1.1 DOM Parser & XSS Sanitizer',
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
    technicalTerm: 'W3C Web Audio API / PCM AudioBuffer Analyzer',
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
    technicalTerm: 'Spatial Domain LSB (Least Significant Bit) Pixel Encoding',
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
    technicalTerm: 'Unicode UAX #29 Word Segmentation & Readability Metrics',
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
    technicalTerm: 'Myers Diff Algorithm / Longest Common Subsequence (LCS)',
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
    technicalTerm: 'Unicode Case Folding & Delimited Tokenizer',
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
  /* Developer Tools (12)                                                     */
  /* ------------------------------------------------------------------------ */
  {
    id: 'jwt-signer',
    name: 'JWT Builder, Signer & Token Lab',
    shortName: 'JWT Signer Lab',
    technicalTerm: 'RFC 7519 / RFC 7515 Compact JWS HMAC (HS256/384/512) Builder',
    category: 'developer-tools',
    description: 'Build custom JWT payloads, generate cryptographically signed tokens with HS256/384/512 or simulate alg:none vulnerabilities with live validation.',
    usageNote: 'Web Crypto HMAC signing occurs on-device in browser RAM. Test secrets never touch a server.',
    executionMode: 'client',
    icon: FileSignature,
    tags: ['JWT', 'JWS', 'HMAC', 'Signer', 'Token'],
    standards: ['RFC 7519', 'RFC 7515'],
    featured: true,
    component: JwtSigner,
  },
  {
    id: 'uuid-generator',
    name: 'Generate UUIDs & Random IDs',
    shortName: 'ID Generator',
    technicalTerm: 'RFC 9562 / RFC 4122 (v4 CSPRNG & v7 Epoch Milliseconds)',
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
    technicalTerm: 'ISO 8601 / RFC 3339 & Unix POSIX Epoch Milliseconds',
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
    technicalTerm: 'Multi-Stage Radix Transcoding & Ciphers (Base64/Hex/ROT13)',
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
    technicalTerm: 'ECMAScript 2026 RegExp Engine with Catastrophic Backtracking Guard',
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
    technicalTerm: 'RFC 7519 / RFC 7515 Compact JWS Decoder & Claim Auditor',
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
    technicalTerm: 'Static AST Pattern Matcher & OWASP Top 10 Rule Engine',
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
    technicalTerm: 'High-Entropy Shannon Heuristic & Token Regex Detection',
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
    id: 'js-endpoint-extractor',
    name: 'Extract JS Endpoints & Audit Bundles',
    shortName: 'JS Bundle Audit',
    technicalTerm: 'Static ECMAScript Route, SourceMap, DOM Sink & Secret Extractor',
    category: 'developer-tools',
    description: 'Extract API routes, WebSocket URLs, internal hosts, source maps, DOM sinks, and leaked keys from .js or .mjs bundles offline.',
    usageNote: 'Runs strictly on pasted or dropped JS code inside browser RAM without headless scraping or external requests.',
    executionMode: 'client',
    icon: Code2,
    tags: ['JavaScript', 'Endpoints', 'Secrets', 'Source Maps', 'XSS'],
    standards: ['OWASP ASVS'],
    component: JsEndpointExtractor,
  },
  {
    id: 'csp-builder',
    name: 'Build Content Security Policy',
    shortName: 'CSP Builder',
    technicalTerm: 'W3C Content Security Policy Level 3 Directive Evaluator',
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
    technicalTerm: 'W3C Subresource Integrity (SHA-256 / SHA-384 / SHA-512)',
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
    technicalTerm: 'FIRST CVSS v3.1 & v4.0 Metric Vector Calculator',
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
    technicalTerm: 'RFC 7636 Proof Key for Code Exchange (S256 Hash)',
    category: 'developer-tools',
    description: 'Generate secure S256 PKCE codes, state, and nonce values, and check OAuth login URLs for common setup mistakes.',
    usageNote: 'Uses Web Crypto CSPRNG and SHA-256 strictly in browser memory.',
    executionMode: 'client',
    icon: AlertTriangle,
    tags: ['OAuth', 'PKCE', 'OIDC', 'S256'],
    standards: ['RFC 7636', 'OAuth 2.1'],
    component: OauthPkceLab,
  },
  {
    id: 'webhook-debugger',
    name: 'Inspect Webhook Payloads & Signatures',
    shortName: 'Webhook Debugger',
    technicalTerm: 'Ephemeral HTTP Receiver & HMAC-SHA256 Signature Verifier',
    category: 'developer-tools',
    description: 'Create an ephemeral webhook URL, inspect incoming JSON/HTTP requests in real time, and verify GitHub, Stripe, or custom HMAC-SHA256 signatures in browser memory.',
    usageNote: 'Receiver stores up to 25 events (64 KB max) for 15 minutes with zero forwarding or persistence. Signing secrets never leave your browser.',
    executionMode: 'stateless-proxy',
    icon: Webhook,
    tags: ['Webhook', 'HMAC', 'GitHub', 'Stripe', 'HTTP'],
    standards: ['RFC 2104', 'HMAC-SHA256'],
    featured: true,
    component: WebhookDebugger,
  },

  /* ------------------------------------------------------------------------ */
  /* Passwords & Privacy (12)                                                 */
  /* ------------------------------------------------------------------------ */
  {
    id: 'wireguard-config',
    name: 'WireGuard Config & Keypair Builder',
    shortName: 'WireGuard Config',
    technicalTerm: 'RFC 7748 Curve25519 & RFC 7539 ChaCha20-Poly1305 Interface Builder',
    category: 'security-privacy',
    description: 'Generate Curve25519 public/private keypairs, optional preshared keys (PSK), and ready-to-run client and server .conf files.',
    usageNote: 'Key clamping and Curve25519 scalar multiplication execute strictly in browser memory without sending keys.',
    executionMode: 'client',
    icon: Lock,
    tags: ['WireGuard', 'VPN', 'Curve25519', 'Keypair', 'Config'],
    standards: ['RFC 7748', 'RFC 7539'],
    featured: true,
    component: WireguardConfig,
  },
  {
    id: 'kdf-lab',
    name: 'PBKDF2 Key Derivation & Hasher Lab',
    shortName: 'PBKDF2 Hasher',
    technicalTerm: 'RFC 8018 PKCS #5 PBKDF2 HMAC-SHA256/512 Key Derivation',
    category: 'security-privacy',
    description: 'Derive cryptographically strong keys from passphrases with HMAC-SHA256/512, benchmark iteration speeds, and test OWASP hardness.',
    usageNote: 'Derives keys via window.crypto.subtle.deriveBits in local memory with real-time performance benchmarking.',
    executionMode: 'client',
    icon: Cpu,
    tags: ['PBKDF2', 'KDF', 'Key Derivation', 'Salt', 'OWASP'],
    standards: ['RFC 8018', 'NIST SP 800-132'],
    featured: true,
    component: KdfLab,
  },
  {
    id: 'password-analyzer',
    name: 'Check Password Strength & Generate',
    shortName: 'Passwords',
    technicalTerm: 'Zxcvbn Entropy Modeling & NIST SP 800-63B Compliance',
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
    technicalTerm: 'FIPS 180-4 (SHA-256, SHA-512) & MD5 / SHA-1 Cryptographic Hash',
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
    technicalTerm: 'NIST SP 800-38D AES-GCM 256-bit Authenticated Encryption',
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
    technicalTerm: 'RFC 6238 TOTP / RFC 4226 HOTP HMAC-SHA1 Token Generator',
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
    technicalTerm: 'ITU-T X.509 v3 / RFC 5280 ASN.1 DER & PEM Certificate Parser',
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
    technicalTerm: 'RFC 4253 OpenSSH Wire Format & PKCS#1 / PKCS#8 ASN.1 Inspector',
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
    technicalTerm: 'Web Crypto RSA-OAEP / RSA-PSS & ECDSA (P-256 / P-384)',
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
    technicalTerm: 'OpenSSH sshd_config Directive Hardening & CIS Benchmark',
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
    technicalTerm: 'Navigator, WebGL Canvas, AudioContext & Screen Entropy Auditor',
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
    technicalTerm: 'Common / Combined Log Format (CLF) & Syslog RFC 5424 Parser',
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
  /* Web, Network & Threats (13)                                              */
  /* ------------------------------------------------------------------------ */
  {
    id: 'web-vuln-master',
    name: 'Web Vulnerability Master',
    shortName: 'Web Vuln Master',
    technicalTerm: 'HTTPX, DNSX, TLS, Katana, Retire.js, Nuclei/FFUF/ZAP & TASMAC-Class Auditor',
    category: 'web-threat',
    description: 'Unified defensive web application security workstation: single URL input, Passive/Standard/Authorized Active profiles, live terminal logs, TASMAC-class safe risk checks (zero OTP/SMS), and JSON/CSV/PDF reports.',
    usageNote: 'Strictly SSRF-hardened and non-destructive. Passive/Standard modes run via /api/tools/web-vuln-master; Authorized Active CLI suites (Nuclei, FFUF, OWASP ZAP) run exclusively via Local Engine with explicit authorization.',
    executionMode: 'stateless-proxy',
    icon: Radar,
    tags: ['Vulnerability', 'HTTPX', 'DNSX', 'Nuclei', 'OWASP ZAP', 'Katana', 'FFUF', 'Retire.js', 'TASMAC', 'OTP'],
    standards: ['OWASP Top 10', 'CWE', 'RFC 8446'],
    featured: true,
    component: WebVulnMaster,
  },
  {
    id: 'dnssec-analyzer',
    name: 'DNSSEC Key & DS Record Calculator',
    shortName: 'DNSSEC Analyzer',
    technicalTerm: 'RFC 4034 Appendix B Key Tag & RFC 4035 DS Digest Calculator',
    category: 'web-threat',
    description: 'Calculate RFC 4034 Key Tag checksums, generate SHA-1 and SHA-256 Delegation Signer (DS) records from DNSKEYs, and audit delegation safety.',
    usageNote: 'Computes canonical wire-format digests in-browser using Web Crypto SHA-1 and SHA-256.',
    executionMode: 'client',
    icon: Globe,
    tags: ['DNSSEC', 'DNSKEY', 'DS Record', 'Key Tag', 'RFC 4034'],
    standards: ['RFC 4034', 'RFC 4035', 'RFC 1035'],
    featured: true,
    component: DnssecAnalyzer,
  },
  {
    id: 'header-analyzer',
    name: 'Check Website Security Headers',
    shortName: 'Header Check',
    technicalTerm: 'RFC 7230 / RFC 9110 HTTP Response Headers & HSTS / CSP Auditor',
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
    technicalTerm: 'RFC 1035 DoH (DNS-over-HTTPS RFC 8484) RRset Resolver',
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
    id: 'dns-ssl-auditor',
    name: 'Audit DNS Records & TLS Config',
    shortName: 'DNS & SSL Audit',
    technicalTerm: 'SSRF-Hardened DNS RRset, CAA Policy & Live TLS 1.3 Certificate Auditor',
    category: 'web-threat',
    description: 'Audit authorized domains across A, AAAA, MX, TXT, CAA, and NS records alongside live TLS protocol, cipher strength, SANs, expiry, and hardening snippets.',
    usageNote: 'Requires explicit target ownership confirmation (plus optional _credentia-verify TXT token) via stateless /api/tools/dns-ssl.',
    executionMode: 'stateless-proxy',
    icon: FileLock2,
    tags: ['DNS', 'TLS', 'SSL', 'CAA', 'X.509'],
    standards: ['RFC 8446', 'RFC 8659', 'RFC 5280'],
    featured: true,
    component: DnsSslAuditor,
  },
  {
    id: 'phishing-detector',
    name: 'Check Suspicious Links & Messages',
    shortName: 'Link Safety Check',
    technicalTerm: 'Heuristic URL Entropy, Obfuscation & Keyword Phishing Score',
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
    technicalTerm: 'UTS #39 Unicode Confusables & RFC 3492 Punycode IDN Decoder',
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
    technicalTerm: 'RFC 5322 & RFC 8601 Authentication-Results (SPF/DKIM/DMARC)',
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
    technicalTerm: 'RFC 7208 SPF, RFC 7489 DMARC & RFC 8461 MTA-STS Builder',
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
    technicalTerm: 'OASIS STIX 2.1 & CybOX Indicator Extraction & Defanging',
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
    technicalTerm: 'W3C Cross-Origin Resource Sharing & Preflight OPTIONS Policy',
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
    technicalTerm: 'RFC 9112 HTTP/1.1 Framing & Request Smuggling Diagnostic',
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
    technicalTerm: 'RFC 4632 Classless Inter-Domain Routing (IPv4/IPv6 VLSM)',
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
    technicalTerm: 'IANA Service Name and Transport Protocol Port Number Registry',
    category: 'web-threat',
    description: 'Search 52 common TCP and UDP ports with plain descriptions, risk notes, and firewall hardening tips.',
    usageNote: 'Offline local reference database. Does not scan external hosts.',
    executionMode: 'client',
    icon: Server,
    tags: ['Ports', 'TCP', 'UDP', 'Firewall'],
    standards: ['IANA Service Registry'],
    component: PortExplorer,
  },
  {
    id: 'tech-stack-fingerprinter',
    name: 'Identify Tech Stack & Server Leaks',
    shortName: 'Tech Fingerprint',
    technicalTerm: 'HTTP Header & HTML Signature Technology Profiler & Disclosure Audit',
    category: 'web-threat',
    description: 'Detect web servers, CDNs, frontend frameworks, CMS platforms, and unnecessary version-disclosure headers with Nginx/Express/Apache fixes.',
    usageNote: 'Offline HTML/header analysis runs in browser memory; optional Live Header and DNS TXT ownership modes use stateless /api/check-headers & /api/dns.',
    executionMode: 'stateless-proxy',
    icon: Layers,
    tags: ['Fingerprint', 'Headers', 'CMS', 'CDN', 'Server'],
    standards: ['OWASP Information Leakage'],
    component: TechFingerprinter,
  },
  {
    id: 'sbom-analyzer',
    name: 'Analyze Software Bills of Materials',
    shortName: 'SBOM Analyzer',
    technicalTerm: 'CycloneDX & SPDX JSON Supply-Chain Component Inventory',
    category: 'security-privacy',
    description: 'Inspect CycloneDX and SPDX JSON SBOMs offline for ecosystems, missing checksums, license gaps, and copyleft risks, with CSV/JSON export.',
    usageNote: 'Runs strictly in browser memory. Pair with Syft, cdxgen, or Trivy outputs.',
    executionMode: 'client',
    icon: Layers,
    tags: ['SBOM', 'CycloneDX', 'SPDX', 'Supply Chain'],
    standards: ['CycloneDX 1.5+', 'SPDX 2.3'],
    featured: true,
    component: SbomAnalyzer,
  },
  {
    id: 'dependency-auditor',
    name: 'Check Package Vulnerabilities (OSV)',
    shortName: 'Dependency Audit',
    technicalTerm: 'Multi-Ecosystem Manifest Parser & OSV.dev Advisory Batch Auditor',
    category: 'security-privacy',
    description: 'Parse package.json, requirements.txt, and go.mod locally in browser memory and check resolved versions against live OSV.dev CVEs with fixed version guidance and CSV/JSON export.',
    usageNote: 'Manifests stay in browser RAM; only deduplicated { ecosystem, name, version } tuples are sent via /api/tools/dependency-audit.',
    executionMode: 'stateless-proxy',
    icon: PackageSearch,
    tags: ['CVE', 'OSV', 'npm', 'PyPI', 'Go', 'Supply Chain'],
    standards: ['OSV Schema', 'CVSS'],
    featured: true,
    component: DependencyAuditor,
  },
  {
    id: 'sarif-viewer',
    name: 'Triage SARIF Security Reports',
    shortName: 'SARIF Viewer',
    technicalTerm: 'OASIS SARIF v2.1.0 Multi-Run Static Analysis Report Viewer',
    category: 'security-privacy',
    description: 'Filter and review findings exported by Semgrep, OpenGrep, Trivy, Gitleaks, Checkov, Grype, OSV-Scanner, or CodeQL locally with CSV export.',
    usageNote: 'Runs offline in browser RAM. Never uploads scan reports.',
    executionMode: 'client',
    icon: FileCode2,
    tags: ['SARIF', 'SAST', 'Semgrep', 'Trivy'],
    standards: ['OASIS SARIF v2.1.0'],
    featured: true,
    component: SarifViewer,
  },
  {
    id: 'yara-linter',
    name: 'Lint YARA & YARA-X Rules',
    shortName: 'YARA Linter',
    technicalTerm: 'Static Rule Hygiene Checker for YARA & YARA-X Signatures',
    category: 'security-privacy',
    description: 'Check YARA and YARA-X rules for brace balance, duplicate identifiers, unused strings, short literals, and greedy regex backtracking risks.',
    usageNote: 'Static browser-only linter. Does not compile or execute rules on host files.',
    executionMode: 'client',
    icon: ScanEye,
    tags: ['YARA', 'YARA-X', 'DFIR', 'Rules'],
    standards: ['YARA', 'YARA-X'],
    component: YaraLinter,
  },

  /* ------------------------------------------------------------------------ */
  /* IP, Phone & Email Intelligence (4)                                       */
  /* ------------------------------------------------------------------------ */
  {
    id: 'ip-intelligence',
    name: 'Inspect IP, ASN & RDAP Intelligence',
    shortName: 'IP Intelligence',
    technicalTerm: 'GeoIP, Team Cymru ASN, Direct RIR RDAP, PTR & Tor/VPN Profiler',
    category: 'intel-osint',
    description: 'Inspect IPv4/IPv6 geolocation, ASN/ISP ownership, direct IANA RIR RDAP/WHOIS, reverse DNS, Tor/VPN/cloud classification, DNSBL reputation, and InternetDB ports/CVEs.',
    usageNote: 'Uses Credentia Local Engine when connected or stateless proxy fallback; reserved private RFC IPs stay 100% offline.',
    executionMode: 'stateless-proxy',
    icon: Radar,
    tags: ['IP', 'GeoIP', 'ASN', 'RDAP', 'WHOIS', 'VPN', 'Tor', 'Reputation'],
    standards: ['RFC 7483 RDAP', 'BGP/ASN', 'Tor DNSEL'],
    featured: true,
    component: IpIntelTool,
  },
  {
    id: 'phone-intelligence',
    name: 'Inspect Phone Number Metadata',
    shortName: 'Phone Intelligence',
    technicalTerm: 'ITU-T E.164 Numbering Validation, Carrier Prefix & Line-Type Inspector',
    category: 'intel-osint',
    description: 'Validate single or batch phone numbers locally with country code, calling code, prefix region hints, carrier portability caveats, and line-type classification.',
    usageNote: 'Runs 100% in your browser via libphonenumber-js/max with zero external calls or device tracking.',
    executionMode: 'client',
    icon: Phone,
    tags: ['Phone', 'E.164', 'Carrier', 'VOIP', 'Line Type', 'OSINT'],
    standards: ['ITU-T E.164', 'RFC 3966'],
    featured: true,
    component: PhoneIntelTool,
  },
  {
    id: 'email-intelligence',
    name: 'Inspect Email Auth & Disposable Risk',
    shortName: 'Email Intelligence',
    technicalTerm: 'RFC 5322 Syntax, 55k+ Disposable List, MX/SPF/DKIM/DMARC & Domain RDAP',
    category: 'intel-osint',
    description: 'Validate email syntax, detect 55,000+ disposable domains locally, audit live MX/SPF/DKIM/DMARC/MTA-STS/BIMI records, domain RDAP, SURBL reputation, and public breach hits.',
    usageNote: 'Disposable checks run in-browser; live DNS/RDAP runs via Local Engine or stateless proxy with optional authorized XposedOrNot breach lookup.',
    executionMode: 'stateless-proxy',
    icon: MailCheck,
    tags: ['Email', 'MX', 'SPF', 'DKIM', 'DMARC', 'Disposable', 'RDAP'],
    standards: ['RFC 5322', 'RFC 7208', 'RFC 7489'],
    featured: true,
    component: EmailIntelTool,
  },
  {
    id: 'exposure-intelligence',
    name: 'Check Public Breach & Surface Exposure',
    shortName: 'Exposure Intelligence',
    technicalTerm: 'Authorized Public Breach Catalog, DNSBL Reputation & InternetDB Surface Audit',
    category: 'intel-osint',
    description: 'Check authorized email, domain, or public IP targets against public breach directories (HIBP catalog & XposedOrNot), DNSBLs, Tor exit status, and InternetDB ports/CVEs.',
    usageNote: 'Requires explicit target authorization confirmation; queries public defensive directories only via Local Engine or stateless proxy.',
    executionMode: 'stateless-proxy',
    icon: AlertTriangle,
    tags: ['Breach', 'Exposure', 'HIBP', 'Reputation', 'CVEs', 'Abuse'],
    standards: ['HIBP Public API v3', 'XposedOrNot v1', 'RFC 7483'],
    featured: true,
    component: ExposureIntelTool,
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

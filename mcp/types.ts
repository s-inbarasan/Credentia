import type { JsonSchema, McpToolAnnotations, McpToolCallResult } from './protocol.ts';
import type { WorkspacePolicy } from './workspace.ts';

export type McpNamespace =
  | 'security'
  | 'files'
  | 'documents'
  | 'images'
  | 'developer'
  | 'text'
  | 'network'
  | 'workspace';

export type McpExecutionMode = 'local-mcp' | 'remote-api-backed';

export interface McpToolContext {
  policy: WorkspacePolicy;
  signal: AbortSignal;
}

export interface McpToolDefinition {
  name: string;
  namespace: McpNamespace;
  title: string;
  description: string;
  schemaVersion: string;
  executionMode: McpExecutionMode;
  readOnly: boolean;
  destructive: boolean;
  deprecated?: boolean;
  deprecationNote?: string;
  supportedFormats: string[];
  webToolId?: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  annotations: McpToolAnnotations;
  handler: (args: Record<string, unknown>, ctx: McpToolContext) => Promise<McpToolCallResult>;
}

export interface BrowserOnlyToolNote {
  webToolId: string;
  name: string;
  reason: string;
  mcpAlternative?: string;
}

export const NAMESPACE_META: Record<
  McpNamespace,
  { label: string; description: string }
> = {
  security: {
    label: 'Security & Cryptography',
    description: 'Password analysis, phishing checks, secret scanning, SSH/X.509/DNSSEC inspection, WireGuard, PBKDF2, AES-GCM, HMAC, TOTP, CVSS, OAuth PKCE, IOCs, and log analysis.',
  },
  files: {
    label: 'Files & Structured Data',
    description: 'File type magic-byte detection, SHA-256/512/1 checksum verification, binary hex/entropy inspection, ZIP archive/zip-slip audit, JSON formatting/validation, and RFC 4180 CSV conversion.',
  },
  documents: {
    label: 'Documents',
    description: 'Offline PDF structure, metadata, encryption, and active-content risk inspection.',
  },
  images: {
    label: 'Images & Vector Graphics',
    description: 'SVG sanitization and XSS vector auditing. Raster transcoding and EXIF stripping remain browser-native.',
  },
  developer: {
    label: 'Developer Utilities',
    description: 'UUID v4/v7 & NanoID generation, Unix timestamps & cron explanations, encodings/decodings, JWT inspect/sign/verify, CSP/SRI builders, CORS auditing, HTTP linting, static code scanning, and safe regex testing.',
  },
  text: {
    label: 'Text & Diff',
    description: 'Word/character/readability statistics, case conversion & cleanup, and Myers/LCS line diffing.',
  },
  network: {
    label: 'Network & Live Checks',
    description: 'IPv4/IPv6 CIDR math, subnet splitting, common TCP/UDP port reference, and SSRF-hardened live HTTP header and DNS-over-HTTPS inspections.',
  },
  workspace: {
    label: 'Approved Workspace Access',
    description: 'Sandboxed file listing, reading, and opt-in confirmed writing strictly inside the approved workspace directory.',
  },
};

export const BROWSER_ONLY_TOOLS: BrowserOnlyToolNote[] = [
  {
    webToolId: 'browser-fingerprint',
    name: 'Check Browser Privacy Exposure',
    reason: 'Reads live Navigator, WebGL, Canvas, and AudioContext signals from the user’s browser tab.',
  },
  {
    webToolId: 'image-converter',
    name: 'Resize & Convert Images',
    reason: 'Uses HTML5 Canvas raster decoding/encoding inside the browser tab with zero native binary dependencies.',
    mcpAlternative: 'files.inspect_binary',
  },
  {
    webToolId: 'exif-analyzer',
    name: 'Remove Hidden Photo Info',
    reason: 'Uses browser-side canvas re-encoding and exifr UI workflow to produce clean downloadable copies.',
    mcpAlternative: 'files.detect_kind',
  },
  {
    webToolId: 'audio-inspector',
    name: 'Inspect & Trim Audio',
    reason: 'Uses the Web Audio API (AudioContext) for waveform decoding, playback, and WAV trimming.',
    mcpAlternative: 'files.detect_kind',
  },
  {
    webToolId: 'steganography-lab',
    name: 'Hide or Read Messages in Images',
    reason: 'Uses HTML5 Canvas pixel manipulation for interactive PNG LSB encoding/decoding.',
  },
  {
    webToolId: 'homograph-detector',
    name: 'Detect Lookalike Domain Names',
    reason: 'Available via phishing URL heuristic checks; dedicated Punycode UTS #39 visual comparison UI runs in the browser.',
    mcpAlternative: 'security.analyze_phishing',
  },
  {
    webToolId: 'ascii-pixel-studio',
    name: 'ASCII Pixel Video & Image Studio',
    reason: 'Uses HTML5 Canvas rendering, pure-TS GIF89a encoding, and MediaRecorder video export interactively in the browser (plus optional Local Engine Python venv via /v1/ascii-pixel/*).',
  },
];

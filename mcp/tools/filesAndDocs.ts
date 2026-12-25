import crypto from 'node:crypto';
import { detectFileKind, detectPastedTextKind } from '../../src/utils/fileDetect.ts';
import { analyzeBinaryPayload } from '../../src/utils/binaryInspector.ts';
import { inspectZipBytes } from '../../src/utils/zipInspector.ts';
import { analyzeJson, formatJson } from '../../src/utils/jsonTools.ts';
import { parseCsv, csvToJson, jsonToCsv } from '../../src/utils/csvTools.ts';
import { inspectPdfBytes } from '../../src/utils/pdfInspector.ts';
import { sanitizeSvg } from '../../src/utils/svgSanitizer.ts';
import { analyzeText, convertCase, computeTextDiff, type CaseAction } from '../../src/utils/textTools.ts';
import { buildYtDlpCommands, parseSocialMediaUrl } from '../../src/utils/socialMedia.ts';
import { inspectSocialMediaUrl } from '../../api/_socialMedia.ts';
import { okToolResult, errToolResult } from '../protocol.ts';
import { readWorkspaceBytes } from '../workspace.ts';
import type { McpToolDefinition } from '../types.ts';

function getInputBytes(
  args: Record<string, unknown>,
  ctx: { policy: import('../workspace.ts').WorkspacePolicy }
): { bytes: Uint8Array; filename: string } {
  if (typeof args.workspacePath === 'string' && args.workspacePath.trim()) {
    const file = readWorkspaceBytes(ctx.policy, args.workspacePath.trim());
    return { bytes: file.bytes, filename: file.relativePath };
  }
  if (typeof args.base64 === 'string' && args.base64.trim()) {
    const buf = Buffer.from(args.base64.trim(), 'base64');
    return {
      bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
      filename: typeof args.filename === 'string' ? args.filename : 'payload.bin',
    };
  }
  throw new Error('Provide either "workspacePath" (inside the approved workspace) or "base64" bytes.');
}

export const FILES_AND_DOCS_TOOLS: McpToolDefinition[] = [
  /* ----------------------------- files.* ---------------------------------- */
  {
    name: 'files.detect_kind',
    namespace: 'files',
    title: 'Detect File Type & Suggested Tools',
    description: 'Identify true file format from magic bytes, filename extension, or pasted text signatures inside the approved workspace or text input.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['*/*'],
    inputSchema: {
      type: 'object',
      properties: {
        workspacePath: { type: 'string', description: 'Relative path inside the approved workspace.' },
        text: { type: 'string', description: 'Raw pasted text to classify.', maxLength: 500_000 },
        base64: { type: 'string', description: 'Optional Base64 bytes to inspect.' },
        filename: { type: 'string', description: 'Optional filename hint when supplying Base64.' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { kind: { type: 'string' }, label: { type: 'string' }, actions: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      try {
        if (typeof args.text === 'string') {
          const res = detectPastedTextKind(args.text);
          return okToolResult(res as unknown as Record<string, unknown>);
        }
        const { bytes, filename } = getInputBytes(args, ctx);
        const res = detectFileKind(filename, '', bytes);
        return okToolResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'File classification failed.');
      }
    },
  },
  {
    name: 'files.verify_checksum',
    namespace: 'files',
    title: 'Compute & Verify File Checksum',
    description: 'Calculate SHA-256, SHA-512, and SHA-1 digests for an approved workspace file or Base64 payload, with optional expected hash check.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['*/*'],
    webToolId: 'file-integrity-verifier',
    inputSchema: {
      type: 'object',
      properties: {
        workspacePath: { type: 'string', description: 'Path inside the approved workspace.' },
        base64: { type: 'string', description: 'Optional Base64 bytes.' },
        expectedHash: { type: 'string', description: 'Optional expected hex checksum to compare against.' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        sha256: { type: 'string' },
        sha512: { type: 'string' },
        sha1: { type: 'string' },
        matchesExpected: { type: 'boolean' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      try {
        const { bytes, filename } = getInputBytes(args, ctx);
        const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
        const sha512 = crypto.createHash('sha512').update(bytes).digest('hex');
        const sha1 = crypto.createHash('sha1').update(bytes).digest('hex');
        const expected = typeof args.expectedHash === 'string' ? args.expectedHash.trim().toLowerCase() : '';
        const matchesExpected = expected
          ? expected === sha256 || expected === sha512 || expected === sha1
          : undefined;
        return okToolResult({
          filename,
          sizeBytes: bytes.byteLength,
          sha256,
          sha512,
          sha1,
          ...(matchesExpected !== undefined ? { matchesExpected } : {}),
        });
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Checksum computation failed.');
      }
    },
  },
  {
    name: 'files.inspect_binary',
    namespace: 'files',
    title: 'Binary Magic-Byte, Entropy & Hex Inspector',
    description: 'Inspect file signatures, extension mismatches, Shannon entropy, hex dump preview, and extracted ASCII strings.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/octet-stream', '*/*'],
    webToolId: 'binary-inspector',
    inputSchema: {
      type: 'object',
      properties: {
        workspacePath: { type: 'string', description: 'Path inside the approved workspace.' },
        base64: { type: 'string', description: 'Optional Base64 bytes.' },
        filename: { type: 'string', description: 'Filename hint for extension mismatch checks.' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { entropy: { type: 'number' }, signatures: { type: 'array' }, strings: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      try {
        const { bytes, filename } = getInputBytes(args, ctx);
        const analysis = analyzeBinaryPayload(bytes, filename);
        return okToolResult(analysis as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Binary inspection failed.');
      }
    },
  },
  {
    name: 'files.inspect_zip',
    namespace: 'files',
    title: 'ZIP / Office / JAR Archive Inspector',
    description: 'List entries inside a ZIP, DOCX, XLSX, or JAR archive, inspect compression ratios, and detect unsafe zip-slip path traversal entries.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['.zip', '.docx', '.xlsx', '.jar'],
    webToolId: 'zip-inspector',
    inputSchema: {
      type: 'object',
      properties: {
        workspacePath: { type: 'string', description: 'Path inside the approved workspace.' },
        base64: { type: 'string', description: 'Optional Base64 archive bytes.' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { entryCount: { type: 'integer' }, entries: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      try {
        const { bytes } = getInputBytes(args, ctx);
        const res = inspectZipBytes(bytes);
        return okToolResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'ZIP inspection failed.');
      }
    },
  },
  {
    name: 'files.json_format',
    namespace: 'files',
    title: 'JSON Validator, Formatter & Key Sorter',
    description: 'Validate JSON syntax, pretty-print or minify, optionally sort keys recursively, and return structural statistics.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json', '.json'],
    webToolId: 'json-formatter',
    inputSchema: {
      type: 'object',
      properties: {
        json: { type: 'string', description: 'Raw JSON string.', maxLength: 5_000_000 },
        mode: { type: 'string', enum: ['pretty', 'minify', 'validate'], default: 'pretty' },
        sortKeys: { type: 'boolean', default: false },
        indent: { type: 'integer', minimum: 0, maximum: 8, default: 2 },
      },
      required: ['json'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { valid: { type: 'boolean' }, formatted: { type: 'string' }, stats: { type: 'object' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const raw = String(args.json);
      const analyzed = analyzeJson(raw);
      if (!analyzed.stats.valid) {
        return errToolResult(analyzed.stats.error || 'Invalid JSON.', { stats: analyzed.stats });
      }
      const mode = String(args.mode || 'pretty');
      if (mode === 'validate') {
        return okToolResult({ valid: true, stats: analyzed.stats });
      }
      const formatted = formatJson(raw, {
        sortKeys: Boolean(args.sortKeys),
        indent: mode === 'minify' ? 'minify' : typeof args.indent === 'number' ? args.indent : 2,
      });
      return okToolResult({ valid: true, formatted: formatted.output, stats: formatted.stats });
    },
  },
  {
    name: 'files.csv_convert',
    namespace: 'files',
    title: 'CSV / TSV Parser & JSON Converter',
    description: 'Parse RFC 4180 CSV/TSV into JSON rows or convert JSON arrays into formula-injection-safe CSV output.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/csv', 'text/tab-separated-values', 'application/json'],
    webToolId: 'csv-converter',
    inputSchema: {
      type: 'object',
      properties: {
        direction: { type: 'string', enum: ['csv-to-json', 'json-to-csv'] },
        data: { type: 'string', description: 'CSV text or JSON array string.', maxLength: 5_000_000 },
        delimiter: { type: 'string', default: ',', maxLength: 2 },
        hasHeader: { type: 'boolean', default: true },
        safeFormulas: { type: 'boolean', default: true },
      },
      required: ['direction', 'data'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { rowCount: { type: 'integer' }, output: {} },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const dir = String(args.direction);
      const data = String(args.data);
      const delimiter = typeof args.delimiter === 'string' && args.delimiter ? args.delimiter : ',';
      if (dir === 'csv-to-json') {
        const parsed = parseCsv(data, delimiter, args.hasHeader !== false);
        const rows = csvToJson(parsed);
        return okToolResult({ rowCount: rows.length, headers: parsed.headers, output: rows });
      }
      try {
        const arr = JSON.parse(data);
        if (!Array.isArray(arr)) return errToolResult('JSON input for json-to-csv must be an array of objects.');
        const csv = jsonToCsv(data, delimiter, args.safeFormulas !== false);
        if (csv.error) return errToolResult(csv.error);
        return okToolResult({ rowCount: arr.length, output: csv.csv });
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Invalid JSON array input.');
      }
    },
  },

  /* --------------------------- documents.* -------------------------------- */
  {
    name: 'documents.inspect_pdf',
    namespace: 'documents',
    title: 'PDF Structure & Safety Inspector',
    description: 'Inspect PDF header version, page count, metadata fields, encryption flag, and risky active content markers (/JavaScript, /OpenAction, /EmbeddedFile).',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/pdf', '.pdf'],
    webToolId: 'pdf-inspector',
    inputSchema: {
      type: 'object',
      properties: {
        workspacePath: { type: 'string', description: 'Path to PDF inside the approved workspace.' },
        base64: { type: 'string', description: 'Optional Base64-encoded PDF bytes.' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { version: { type: 'string' }, pageCount: { type: 'integer' }, safetyFlags: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      try {
        const { bytes } = getInputBytes(args, ctx);
        const res = inspectPdfBytes(bytes);
        return okToolResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'PDF inspection failed.');
      }
    },
  },

  /* ----------------------------- images.* --------------------------------- */
  {
    name: 'images.sanitize_svg',
    namespace: 'images',
    title: 'SVG Sanitizer & XSS Auditor',
    description: 'Audit and strip dangerous scripts, foreignObject blocks, inline event handlers, and javascript: URIs from SVG markup.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['image/svg+xml', '.svg'],
    webToolId: 'svg-preview',
    inputSchema: {
      type: 'object',
      properties: {
        svg: { type: 'string', description: 'Raw SVG markup string.', maxLength: 2_000_000 },
      },
      required: ['svg'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { sanitized: { type: 'string' }, removedCount: { type: 'integer' }, warnings: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const res = sanitizeSvg(String(args.svg));
      return okToolResult(res as unknown as Record<string, unknown>);
    },
  },

  /* ------------------------------ text.* ---------------------------------- */
  {
    name: 'text.analyze_stats',
    namespace: 'text',
    title: 'Word Counter & Readability Stats',
    description: 'Count words, characters, sentences, paragraphs, estimated reading/speaking time, and top repeated keywords.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', 'text/markdown'],
    webToolId: 'word-counter',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text content to analyze.', maxLength: 2_000_000 },
      },
      required: ['text'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { words: { type: 'integer' }, characters: { type: 'integer' }, readingTimeMinutes: { type: 'number' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const stats = analyzeText(String(args.text));
      return okToolResult(stats as unknown as Record<string, unknown>);
    },
  },
  {
    name: 'text.convert_case',
    namespace: 'text',
    title: 'Text Case & Cleanup Transformer',
    description: 'Transform text between UPPER, lower, Title, camelCase, snake_case, kebab-case, slugs, or trim/sort/deduplicate lines.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'case-formatter',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', maxLength: 2_000_000 },
        action: {
          type: 'string',
          enum: [
            'upper', 'lower', 'title', 'sentence', 'camel', 'pascal',
            'snake', 'kebab', 'constant', 'slug', 'trim-lines', 'sort-asc',
            'sort-desc', 'dedupe-lines', 'remove-empty',
          ],
        },
      },
      required: ['text', 'action'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { result: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const result = convertCase(String(args.text), String(args.action) as CaseAction);
      return okToolResult({ result });
    },
  },
  {
    name: 'text.diff',
    namespace: 'text',
    title: 'LCS Line Diff Comparator',
    description: 'Compute added, removed, and unchanged lines between two text drafts or configuration files.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'text-compare',
    inputSchema: {
      type: 'object',
      properties: {
        original: { type: 'string', maxLength: 1_000_000 },
        modified: { type: 'string', maxLength: 1_000_000 },
        ignoreWhitespace: { type: 'boolean', default: false },
      },
      required: ['original', 'modified'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { added: { type: 'integer' }, removed: { type: 'integer' }, lines: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const diff = computeTextDiff(String(args.original), String(args.modified), {
        ignoreWhitespace: Boolean(args.ignoreWhitespace),
      });
      return okToolResult(diff as unknown as Record<string, unknown>);
    },
  },
  {
    name: 'files.social_media_inspect',
    namespace: 'files',
    title: 'Social Media URL Parser, Embed & yt-dlp Inspector',
    description: 'Parse YouTube, Instagram, X, Facebook, TikTok, Vimeo, or Reddit video/post URLs into canonical links, safe embed URLs, yt-dlp download presets, and (when network is enabled) live oEmbed metadata and direct CDN assets.',
    schemaVersion: '1.0.0',
    executionMode: 'remote-api-backed',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/uri-list', 'application/json'],
    webToolId: 'social-media-downloader',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public social media post or video URL.', maxLength: 2048 },
        offlineOnly: { type: 'boolean', default: false, description: 'If true, only parse locally and return embed/yt-dlp presets without network calls.' },
      },
      required: ['url'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string' },
        canonicalUrl: { type: 'string' },
        embedUrl: { type: 'string', description: 'Official sandboxed embed iframe URL when supported.' },
        directAssets: { type: 'array' },
        ytDlpCommands: { type: 'array' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args, ctx) => {
      const rawUrl = String(args.url || '').trim();
      const parsed = parseSocialMediaUrl(rawUrl);
      if (!parsed.valid || !parsed.canonicalUrl) {
        return errToolResult(parsed.error || 'Unsupported or invalid social media URL.');
      }
      if (args.offlineOnly === true || !ctx.policy.allowNetwork) {
        return okToolResult({
          platform: parsed.platform,
          platformLabel: parsed.platformLabel,
          postType: parsed.postType,
          canonicalUrl: parsed.canonicalUrl,
          embedUrl: parsed.embedUrl ?? null,
          directAssets: [],
          ytDlpCommands: buildYtDlpCommands(parsed.canonicalUrl),
          mode: 'offline-parse-only',
        });
      }
      try {
        const report = await inspectSocialMediaUrl({ url: rawUrl, executionContext: 'local-engine' });
        return okToolResult(report as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Social media inspection failed.');
      }
    },
  },
];

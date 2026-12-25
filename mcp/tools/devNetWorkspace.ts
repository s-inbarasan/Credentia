import {
  generateUuidV4,
  generateUuidV7,
  generateNanoId,
  formatRelativeTime,
  explainCron,
} from '../../src/utils/idAndTime.ts';
import { signJwt, verifyJwt, type JwtAlgorithm } from '../../src/utils/jwtSigner.ts';
import { evaluateCsp, formatCspMetaTag } from '../../src/utils/csp.ts';
import { computeSriDigest, parseSriIntegrity, buildSriHtmlTag, type SriAlgorithm } from '../../src/utils/sri.ts';
import { evaluateCorsPolicy } from '../../src/utils/cors.ts';
import { lintRawHttp } from '../../src/utils/httpLint.ts';
import {
  calculateIpv4Subnet,
  isIpInIpv4Subnet,
  splitIpv4Subnet,
  summarizeIpv6Prefix,
} from '../../src/utils/cidr.ts';
import {
  ALLOWED_DNS_TYPES,
  fetchHeadersSafely,
  isPrivateHost,
  isValidDomainName,
  normalizeTargetUrl,
} from '../../api/_security.ts';
import { performDnsSslAudit } from '../../api/_dnsSsl.ts';
import { verifyWebhookHmacSignature, type WebhookProviderPreset } from '../../src/utils/webhookDebug.ts';
import { okToolResult, errToolResult, JSON_RPC_ERROR, McpExecutionError } from '../protocol.ts';
import {
  listWorkspaceEntries,
  readWorkspaceBytes,
  writeWorkspaceFileSafely,
} from '../workspace.ts';
import type { McpToolDefinition } from '../types.ts';

function rot13(s: string): string {
  return s.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

const COMMON_PORTS: Array<{ port: number; proto: string; service: string; risk: string; note: string }> = [
  { port: 21, proto: 'TCP', service: 'FTP', risk: 'High', note: 'Cleartext credentials; prefer SFTP (22) or FTPS.' },
  { port: 22, proto: 'TCP', service: 'SSH / SFTP', risk: 'Medium', note: 'Use key-based auth, disable root login, restrict source IPs.' },
  { port: 23, proto: 'TCP', service: 'Telnet', risk: 'Critical', note: 'Unencrypted remote shell; disable and replace with SSH.' },
  { port: 25, proto: 'TCP', service: 'SMTP', risk: 'Medium', note: 'Mail relay; enforce STARTTLS, SPF, DKIM, and DMARC.' },
  { port: 53, proto: 'TCP/UDP', service: 'DNS', risk: 'Medium', note: 'Restrict recursion to prevent amplification attacks.' },
  { port: 80, proto: 'TCP', service: 'HTTP', risk: 'Medium', note: 'Redirect to HTTPS (443) and set HSTS.' },
  { port: 110, proto: 'TCP', service: 'POP3', risk: 'High', note: 'Unencrypted mail retrieval; prefer POP3S (995).' },
  { port: 123, proto: 'UDP', service: 'NTP', risk: 'Medium', note: 'Disable monlist to prevent DDoS reflection.' },
  { port: 143, proto: 'TCP', service: 'IMAP', risk: 'High', note: 'Unencrypted mail access; prefer IMAPS (993).' },
  { port: 443, proto: 'TCP/UDP', service: 'HTTPS / HTTP3', risk: 'Low', note: 'Standard TLS 1.2/1.3 encrypted web traffic.' },
  { port: 445, proto: 'TCP', service: 'SMB', risk: 'Critical', note: 'Never expose directly to the public internet.' },
  { port: 587, proto: 'TCP', service: 'SMTP Submission', risk: 'Low', note: 'Authenticated mail submission with STARTTLS.' },
  { port: 1433, proto: 'TCP', service: 'MS SQL Server', risk: 'Critical', note: 'Keep behind VPN/private network only.' },
  { port: 2375, proto: 'TCP', service: 'Docker API (Plain)', risk: 'Critical', note: 'Unauthenticated root-equivalent daemon access.' },
  { port: 3306, proto: 'TCP', service: 'MySQL / MariaDB', risk: 'Critical', note: 'Never expose database ports publicly.' },
  { port: 3389, proto: 'TCP/UDP', service: 'RDP', risk: 'Critical', note: 'Protect behind VPN/Zero-Trust gateway and MFA.' },
  { port: 5432, proto: 'TCP', service: 'PostgreSQL', risk: 'Critical', note: 'Restrict to private VPC subnets and TLS.' },
  { port: 6379, proto: 'TCP', service: 'Redis', risk: 'Critical', note: 'Often unauthenticated; bind loopback or require ACLs + TLS.' },
  { port: 9200, proto: 'TCP', service: 'Elasticsearch', risk: 'Critical', note: 'Keep private and require authentication.' },
  { port: 27017, proto: 'TCP', service: 'MongoDB', risk: 'Critical', note: 'Never expose publicly; enforce auth and TLS.' },
  { port: 51820, proto: 'UDP', service: 'WireGuard VPN', risk: 'Low', note: 'Modern Curve25519/ChaCha20 encrypted VPN tunnel.' },
];

export const DEV_NET_WORKSPACE_TOOLS: McpToolDefinition[] = [
  /* ---------------------------- developer.* ------------------------------- */
  {
    name: 'developer.generate_ids',
    namespace: 'developer',
    title: 'UUID v4/v7 & NanoID Generator',
    description: 'Generate cryptographically random UUID v4, time-ordered UUID v7, or compact NanoID identifiers in bulk.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'uuid-generator',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['uuid-v4', 'uuid-v7', 'nanoid'], default: 'uuid-v4' },
        count: { type: 'integer', minimum: 1, maximum: 100, default: 5 },
        length: { type: 'integer', minimum: 6, maximum: 64, default: 21 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { kind: { type: 'string' }, ids: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args) => {
      const kind = String(args.kind || 'uuid-v4');
      const count = Math.min(100, Math.max(1, Number(args.count || 5)));
      const length = Math.min(64, Math.max(6, Number(args.length || 21)));
      const ids = Array.from({ length: count }, () =>
        kind === 'uuid-v7' ? generateUuidV7() : kind === 'nanoid' ? generateNanoId(length) : generateUuidV4()
      );
      return okToolResult({ kind, count, ids });
    },
  },
  {
    name: 'developer.timestamp_cron',
    namespace: 'developer',
    title: 'Timestamp Converter & Cron Explainer',
    description: 'Convert Unix timestamps (seconds or ms) or ISO dates, or explain a 5-field cron expression with upcoming run times.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'timestamp-converter',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['timestamp', 'cron'] },
        value: { type: 'string', description: 'Unix timestamp, ISO date string, or 5-field cron expression.' },
      },
      required: ['mode', 'value'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { mode: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const mode = String(args.mode);
      const val = String(args.value).trim();
      if (mode === 'cron') {
        const explanation = explainCron(val);
        return okToolResult({ mode, ...explanation });
      }
      let ms: number;
      if (/^-?\d+$/.test(val)) {
        const num = Number(val);
        ms = Math.abs(num) < 1e12 ? num * 1000 : num;
      } else {
        ms = Date.parse(val);
      }
      if (!Number.isFinite(ms)) return errToolResult(`Invalid timestamp or date string: "${val}".`);
      const date = new Date(ms);
      return okToolResult({
        mode,
        isoUtc: date.toISOString(),
        unixSeconds: Math.floor(ms / 1000),
        unixMilliseconds: ms,
        relative: formatRelativeTime(ms),
      });
    },
  },
  {
    name: 'developer.encode_decode',
    namespace: 'developer',
    title: 'Encode / Decode Text (Base64, Hex, URL, ROT13)',
    description: 'Convert strings using Base64, Base64URL, Hex, URL encoding, or ROT13 offline.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'cyber-decoder',
    inputSchema: {
      type: 'object',
      properties: {
        codec: { type: 'string', enum: ['base64', 'base64url', 'hex', 'url', 'rot13'] },
        direction: { type: 'string', enum: ['encode', 'decode'], default: 'encode' },
        input: { type: 'string', maxLength: 500_000 },
      },
      required: ['codec', 'input'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { codec: { type: 'string' }, direction: { type: 'string' }, output: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const codec = String(args.codec);
      const direction = String(args.direction || 'encode');
      const input = String(args.input);
      try {
        let output = '';
        if (codec === 'base64') {
          output = direction === 'encode'
            ? Buffer.from(input, 'utf8').toString('base64')
            : Buffer.from(input, 'base64').toString('utf8');
        } else if (codec === 'base64url') {
          output = direction === 'encode'
            ? Buffer.from(input, 'utf8').toString('base64url')
            : Buffer.from(input, 'base64url').toString('utf8');
        } else if (codec === 'hex') {
          output = direction === 'encode'
            ? Buffer.from(input, 'utf8').toString('hex')
            : Buffer.from(input.replace(/\s+/g, ''), 'hex').toString('utf8');
        } else if (codec === 'url') {
          output = direction === 'encode' ? encodeURIComponent(input) : decodeURIComponent(input);
        } else {
          output = rot13(input);
        }
        return okToolResult({ codec, direction, output });
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Encoding/decoding failed.');
      }
    },
  },
  {
    name: 'developer.jwt_inspect_verify',
    namespace: 'developer',
    title: 'JWT Inspector & Verifier',
    description: 'Decode JWT headers/claims, detect alg:none or expired tokens, and verify HS256/384/512 signatures offline.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'jwt-inspector',
    inputSchema: {
      type: 'object',
      properties: {
        token: { type: 'string', description: 'Compact JWS/JWT token string.' },
        secret: { type: 'string', description: 'Optional HMAC secret to verify signature (never logged).' },
      },
      required: ['token'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { validFormat: { type: 'boolean' }, header: { type: 'object' }, payload: { type: 'object' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const res = await verifyJwt(
        String(args.token).trim(),
        typeof args.secret === 'string' && args.secret ? args.secret : undefined
      );
      return okToolResult(res as unknown as Record<string, unknown>);
    },
  },
  {
    name: 'developer.jwt_sign',
    namespace: 'developer',
    title: 'JWT Builder & Signer Lab',
    description: 'Create compact JWS tokens signed with HS256, HS384, HS512, or insecure "none" for defensive testing.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json'],
    webToolId: 'jwt-signer',
    inputSchema: {
      type: 'object',
      properties: {
        payload: { type: 'object', description: 'JWT JSON claims object.' },
        algorithm: { type: 'string', enum: ['HS256', 'HS384', 'HS512', 'none'], default: 'HS256' },
        secret: { type: 'string', description: 'HMAC secret (required unless algorithm is "none").' },
        headerExtras: { type: 'object', description: 'Optional extra header fields like kid.' },
      },
      required: ['payload'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { token: { type: 'string' }, algorithm: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      try {
        const res = await signJwt({
          header:
            args.headerExtras && typeof args.headerExtras === 'object' && !Array.isArray(args.headerExtras)
              ? (args.headerExtras as Record<string, unknown>)
              : {},
          payload: args.payload as Record<string, unknown>,
          alg: String(args.algorithm || 'HS256') as JwtAlgorithm,
          secret: typeof args.secret === 'string' ? args.secret : '',
        });
        return okToolResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'JWT signing failed.');
      }
    },
  },
  {
    name: 'developer.csp_evaluate',
    namespace: 'developer',
    title: 'Content Security Policy Auditor',
    description: 'Parse and evaluate a Content-Security-Policy header for unsafe-inline, wildcards, and XSS weaknesses.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'csp-builder',
    inputSchema: {
      type: 'object',
      properties: {
        policy: { type: 'string', description: 'Raw CSP header value.', minLength: 1, maxLength: 50_000 },
      },
      required: ['policy'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { grade: { type: 'string' }, score: { type: 'number' }, findings: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const policy = String(args.policy);
      const evaluation = evaluateCsp(policy);
      return okToolResult({
        ...evaluation,
        metaTag: formatCspMetaTag(policy),
      } as unknown as Record<string, unknown>);
    },
  },
  {
    name: 'developer.sri_generate',
    namespace: 'developer',
    title: 'Subresource Integrity (SRI) Generator',
    description: 'Compute W3C SRI hashes (sha256/sha384/sha512) and safe HTML tags for script/style assets, or verify existing integrity strings.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/javascript', 'text/css'],
    webToolId: 'sri-generator',
    inputSchema: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'UTF-8 asset content to hash.', maxLength: 5_000_000 },
        algorithm: { type: 'string', enum: ['sha256', 'sha384', 'sha512'], default: 'sha384' },
        url: { type: 'string', description: 'Optional CDN URL to format into an HTML tag.' },
        kind: { type: 'string', enum: ['script', 'style'], default: 'script' },
        expectedIntegrity: { type: 'string', description: 'Optional existing SRI string to verify.' },
      },
      required: ['content'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { integrity: { type: 'string' }, htmlTag: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const alg = (String(args.algorithm || 'sha384') as SriAlgorithm);
      const bytes = new TextEncoder().encode(String(args.content));
      const integrity = await computeSriDigest(bytes, alg);
      const url = typeof args.url === 'string' && args.url ? args.url : 'https://cdn.example.com/asset.js';
      const htmlTag = buildSriHtmlTag(args.kind === 'style' ? 'stylesheet' : 'script', url, integrity);
      const expected = typeof args.expectedIntegrity === 'string' ? args.expectedIntegrity.trim() : '';
      const parsedExpected = expected ? parseSriIntegrity(expected) : undefined;
      return okToolResult({
        integrity,
        htmlTag,
        ...(parsedExpected
          ? { expectedValid: parsedExpected.valid, matchesExpected: expected.split(/\s+/).includes(integrity) }
          : {}),
      });
    },
  },
  {
    name: 'developer.cors_analyze',
    namespace: 'developer',
    title: 'CORS Policy Analyzer',
    description: 'Audit Cross-Origin Resource Sharing configurations for wildcard + credentials or origin-reflection flaws.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'cors-analyzer',
    inputSchema: {
      type: 'object',
      properties: {
        allowOrigin: { type: 'string', description: 'Access-Control-Allow-Origin value.' },
        allowCredentials: { type: 'boolean', default: false },
        allowMethods: { type: 'string', default: 'GET, POST, OPTIONS' },
        allowHeaders: { type: 'string', default: 'Content-Type, Authorization' },
        reflectsRequestOrigin: { type: 'boolean', default: false },
        allowsNullOrigin: { type: 'boolean', default: false },
        maxAge: { type: 'integer', default: 600 },
        hasVaryOrigin: { type: 'boolean', default: true },
        requestOrigin: { type: 'string', default: 'https://evil.example' },
      },
      required: ['allowOrigin'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { riskLevel: { type: 'string' }, findings: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const splitList = (val: string) =>
        val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      const result = evaluateCorsPolicy({
        allowOrigin: String(args.allowOrigin),
        allowCredentials: Boolean(args.allowCredentials),
        allowMethods: splitList(String(args.allowMethods || 'GET, POST, OPTIONS')),
        allowHeaders: splitList(String(args.allowHeaders || 'Content-Type, Authorization')),
        exposeHeaders: [],
        maxAge: String(args.maxAge ?? 600),
        varyOrigin: args.hasVaryOrigin !== false,
        reflectionMode: args.reflectsRequestOrigin ? 'reflect-any' : 'static',
        testOrigin: String(args.requestOrigin || 'https://evil.example'),
      });
      return okToolResult(result as unknown as Record<string, unknown>);
    },
  },
  {
    name: 'developer.http_lint',
    namespace: 'developer',
    title: 'Raw HTTP Request/Response Linter',
    description: 'Inspect pasted HTTP messages for CL.TE smuggling, duplicate Host headers, and weak Set-Cookie flags without sending anything.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['message/http', 'text/plain'],
    webToolId: 'http-request-linter',
    inputSchema: {
      type: 'object',
      properties: {
        rawHttp: { type: 'string', description: 'Raw HTTP request or response text.', minLength: 4, maxLength: 200_000 },
      },
      required: ['rawHttp'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { findings: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const { result, error } = lintRawHttp(String(args.rawHttp));
      if (error || !result) return errToolResult(error || 'Failed to parse raw HTTP message.');
      return okToolResult(result as unknown as Record<string, unknown>);
    },
  },
  {
    name: 'developer.webhook_verify',
    namespace: 'developer',
    title: 'Webhook HMAC-SHA256 Signature Verifier',
    description: 'Verify GitHub (X-Hub-Signature-256), Stripe (Stripe-Signature t=...,v1=...), or custom HMAC-SHA256 webhook signatures locally over raw payload bytes.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json', 'text/plain'],
    webToolId: 'webhook-debugger',
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string', enum: ['github', 'stripe', 'custom'], default: 'github' },
        rawBody: { type: 'string', description: 'Exact raw UTF-8 webhook request body.', maxLength: 500_000 },
        signatureHeader: { type: 'string', description: 'Signature header value (e.g. sha256=... or t=...,v1=...).' },
        secret: { type: 'string', description: 'Signing secret used to compute HMAC-SHA256.' },
      },
      required: ['rawBody', 'signatureHeader', 'secret'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        valid: { type: 'boolean' },
        algorithm: { type: 'string' },
        expectedSignatureHex: { type: 'string' },
        detail: { type: 'string' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const provider = (args.provider === 'stripe' || args.provider === 'custom' ? args.provider : 'github') as WebhookProviderPreset;
      const result = await verifyWebhookHmacSignature({
        provider,
        rawBody: String(args.rawBody || ''),
        signatureHeader: String(args.signatureHeader || ''),
        secret: String(args.secret || ''),
      });
      return okToolResult(result as unknown as Record<string, unknown>, result.detail);
    },
  },
  {
    name: 'developer.regex_test',
    namespace: 'developer',
    title: 'Safe Regex Tester',
    description: 'Test regular expressions against sample input with ReDoS heuristic warnings and length limits.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'regex-tester',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', maxLength: 300 },
        flags: { type: 'string', default: 'g', maxLength: 10 },
        text: { type: 'string', maxLength: 100_000 },
      },
      required: ['pattern', 'text'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { matchCount: { type: 'integer' }, matches: { type: 'array' }, warning: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const pattern = String(args.pattern);
      const flags = String(args.flags || 'g').replace(/[^gimsuy]/g, '');
      const text = String(args.text);
      const redosRisk = /(\([^)]*[+*][^)]*\)[+*]|\.\*\.\*)/.test(pattern);
      if (redosRisk) {
        return errToolResult('Pattern flagged as potential catastrophic backtracking (ReDoS). Simplify nested quantifiers before executing.');
      }
      try {
        const re = new RegExp(pattern, flags);
        const matches: Array<{ match: string; index: number; groups: string[] }> = [];
        if (re.global) {
          let m: RegExpExecArray | null;
          while ((m = re.exec(text)) !== null && matches.length < 100) {
            matches.push({ match: m[0], index: m.index, groups: m.slice(1) });
            if (m[0].length === 0) re.lastIndex++;
          }
        } else {
          const m = re.exec(text);
          if (m) matches.push({ match: m[0], index: m.index, groups: m.slice(1) });
        }
        return okToolResult({ matchCount: matches.length, matches });
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Invalid regular expression.');
      }
    },
  },
  {
    name: 'developer.code_scan',
    namespace: 'developer',
    title: 'Static Code Security Pattern Scanner',
    description: 'Scan code snippets for common security anti-patterns (SQL concatenation, eval/Function, innerHTML XSS sinks, weak randomness, hardcoded secrets).',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', '.ts', '.js', '.py', '.go'],
    webToolId: 'code-scanner',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', maxLength: 500_000 },
      },
      required: ['code'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { count: { type: 'integer' }, findings: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const lines = String(args.code).split(/\r?\n/);
      const rules = [
        { id: 'EVAL_EXEC', severity: 'High', re: /\b(eval|new\s+Function)\s*\(/, message: 'Dynamic code execution sink.' },
        { id: 'INNER_HTML', severity: 'High', re: /\.innerHTML\s*=|dangerouslySetInnerHTML/, message: 'Potential DOM XSS sink.' },
        { id: 'CMD_EXEC', severity: 'High', re: /\b(execSync|child_process\.exec|os\.system|subprocess\.Popen\([^)]*shell\s*=\s*True)\b/, message: 'Potential OS command injection surface.' },
        { id: 'SQL_CONCAT', severity: 'High', re: /(SELECT|INSERT|UPDATE|DELETE).*\+\s*[a-zA-Z_]/i, message: 'Possible SQL string concatenation; use parameterized queries.' },
        { id: 'WEAK_HASH', severity: 'Medium', re: /\b(md5|sha1)\b/i, message: 'Legacy weak hash algorithm; verify it is not used for passwords or signatures.' },
        { id: 'MATH_RANDOM', severity: 'Medium', re: /Math\.random\s*\(/, message: 'Non-cryptographic PRNG; do not use for tokens or secrets.' },
        { id: 'TLS_VERIFY_OFF', severity: 'High', re: /rejectUnauthorized\s*:\s*false|verify\s*=\s*False/, message: 'TLS certificate verification disabled.' },
      ];
      const findings: Array<{ line: number; ruleId: string; severity: string; message: string; snippet: string }> = [];
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('*')) return;
        for (const r of rules) {
          if (r.re.test(line)) {
            findings.push({ line: idx + 1, ruleId: r.id, severity: r.severity, message: r.message, snippet: trimmed.slice(0, 120) });
          }
        }
      });
      return okToolResult({ count: findings.length, findings }, `Found ${findings.length} static security finding(s).`);
    },
  },

  /* ----------------------------- network.* -------------------------------- */
  {
    name: 'network.cidr_calculate',
    namespace: 'network',
    title: 'IPv4 / IPv6 CIDR Subnet Calculator',
    description: 'Compute network/broadcast ranges, usable host counts, binary masks, membership checks, subnet splits, or IPv6 prefix summaries.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'cidr-calculator',
    inputSchema: {
      type: 'object',
      properties: {
        cidr: { type: 'string', description: 'IPv4 or IPv6 CIDR block (e.g. 192.168.10.0/24 or 2001:db8::/48).' },
        checkIp: { type: 'string', description: 'Optional IPv4 address to test membership.' },
        splitPrefix: { type: 'integer', minimum: 1, maximum: 32, description: 'Optional target prefix to split an IPv4 CIDR.' },
      },
      required: ['cidr'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { cidr: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const cidr = String(args.cidr).trim();
      if (cidr.includes(':')) {
        const res = summarizeIpv6Prefix(cidr);
        if (!res.summary) return errToolResult(res.error || 'Invalid IPv6 prefix.');
        return okToolResult(res.summary as unknown as Record<string, unknown>);
      }
      const res = calculateIpv4Subnet(cidr);
      if (!res.info) return errToolResult(res.error || 'Invalid IPv4 CIDR.');
      const extra: Record<string, unknown> = {};
      if (typeof args.checkIp === 'string' && args.checkIp.trim()) {
        extra.containsIp = isIpInIpv4Subnet(args.checkIp.trim(), cidr);
      }
      if (typeof args.splitPrefix === 'number') {
        extra.subnets = splitIpv4Subnet(res.info, args.splitPrefix);
      }
      return okToolResult({ ...res.info, ...extra } as unknown as Record<string, unknown>);
    },
  },
  {
    name: 'network.port_lookup',
    namespace: 'network',
    title: 'Common TCP/UDP Port Reference',
    description: 'Search common network ports by port number or service name with risk ratings and hardening guidance.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'port-explorer',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Port number (e.g. "443") or service name (e.g. "redis").' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { count: { type: 'integer' }, ports: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const q = String(args.query || '').trim().toLowerCase();
      const ports = q
        ? COMMON_PORTS.filter(
            (p) => String(p.port) === q || p.service.toLowerCase().includes(q) || p.note.toLowerCase().includes(q)
          )
        : COMMON_PORTS;
      return okToolResult({ count: ports.length, ports });
    },
  },
  {
    name: 'network.check_headers',
    namespace: 'network',
    title: 'Live HTTP Security Header Checker (SSRF-Hardened)',
    description: 'Fetch HTTP response headers for a public HTTP/HTTPS URL using strict SSRF protection (blocks RFC 1918, loopback, link-local, metadata, and non-HTTP schemes).',
    schemaVersion: '1.0.0',
    executionMode: 'remote-api-backed',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/uri-list'],
    webToolId: 'header-analyzer',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public HTTP or HTTPS URL to inspect.' },
      },
      required: ['url'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { finalUrl: { type: 'string' }, status: { type: 'integer' }, headers: { type: 'object' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args, ctx) => {
      if (!ctx.policy.allowNetwork) {
        throw new McpExecutionError(JSON_RPC_ERROR.PERMISSION_DENIED, 'Outbound network checks are disabled by server flag (--no-network).');
      }
      const validated = normalizeTargetUrl(String(args.url));
      if (!validated.url) return errToolResult(validated.error || 'Invalid target URL.');
      try {
        const res = await fetchHeadersSafely(validated.url);
        return okToolResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Unable to reach target host.');
      }
    },
  },
  {
    name: 'network.dns_lookup',
    namespace: 'network',
    title: 'Live DNS-over-HTTPS Lookup',
    description: 'Query Cloudflare DNS-over-HTTPS for allowlisted record types (A, AAAA, MX, TXT, NS, CAA, CNAME, SOA, PTR, SRV, DS, DNSKEY) on public domains.',
    schemaVersion: '1.0.0',
    executionMode: 'remote-api-backed',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'dns-inspector',
    inputSchema: {
      type: 'object',
      properties: {
        domain: { type: 'string', description: 'Public domain name (e.g. example.com).' },
        type: { type: 'string', enum: Array.from(ALLOWED_DNS_TYPES), default: 'A' },
      },
      required: ['domain'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { Status: { type: 'integer' }, Answer: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args, ctx) => {
      if (!ctx.policy.allowNetwork) {
        throw new McpExecutionError(JSON_RPC_ERROR.PERMISSION_DENIED, 'Outbound DNS lookups are disabled by server flag (--no-network).');
      }
      const cleanDomain = String(args.domain)
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//i, '')
        .split('/')[0]
        .split(':')[0]
        .replace(/\.+$/, '');
      if (isPrivateHost(cleanDomain)) {
        return errToolResult('Resolution of internal or private network hosts is prohibited.');
      }
      if (!isValidDomainName(cleanDomain)) {
        return errToolResult('Provide a valid public domain name (e.g. example.com).');
      }
      const type = String(args.type || 'A').toUpperCase();
      if (!ALLOWED_DNS_TYPES.has(type)) {
        return errToolResult(`Unsupported DNS type "${type}".`);
      }
      const res = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(cleanDomain)}&type=${encodeURIComponent(type)}`,
        { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) }
      );
      if (!res.ok) return errToolResult('Upstream DNS-over-HTTPS resolver returned an error.');
      const data = (await res.json()) as Record<string, unknown>;
      return okToolResult(data);
    },
  },
  {
    name: 'network.dns_ssl_audit',
    namespace: 'network',
    title: 'Domain DNS & TLS Certificate Auditor',
    description: 'Audit an authorized domain across A, AAAA, MX, TXT, CAA, and NS DNS records plus live TLS 1.2/1.3 certificate trust, cipher strength, SANs, and expiry (SSRF-hardened).',
    schemaVersion: '1.0.0',
    executionMode: 'remote-api-backed',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json'],
    webToolId: 'dns-ssl-auditor',
    inputSchema: {
      type: 'object',
      properties: {
        domain: { type: 'string', description: 'Authorized public domain name (e.g. example.com).' },
        ownershipConfirmed: { type: 'boolean', description: 'Must be true confirming owner/written authorization before inspecting live DNS and TLS endpoints.' },
        verifyToken: { type: 'string', description: 'Optional _credentia-verify.<domain> TXT verification token.' },
      },
      required: ['domain', 'ownershipConfirmed'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        domain: { type: 'string' },
        records: { type: 'object' },
        tls: { type: 'object' },
        evaluation: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args, ctx) => {
      if (!ctx.policy.allowNetwork) {
        throw new McpExecutionError(
          JSON_RPC_ERROR.PERMISSION_DENIED,
          'Outbound DNS & TLS inspection is disabled by server flag (--no-network).'
        );
      }
      try {
        const report = await performDnsSslAudit({
          domain: String(args.domain || ''),
          ownershipConfirmed: args.ownershipConfirmed === true,
          verifyToken: typeof args.verifyToken === 'string' ? args.verifyToken : undefined,
        });
        return okToolResult(
          report as unknown as Record<string, unknown>,
          `DNS & TLS audit for ${report.domain}: Grade ${report.evaluation.grade} (${report.evaluation.score}/100).`
        );
      } catch (err: unknown) {
        return errToolResult(err instanceof Error ? err.message : 'DNS & SSL audit failed.');
      }
    },
  },

  /* ---------------------------- workspace.* ------------------------------- */
  {
    name: 'workspace.get_policy',
    namespace: 'workspace',
    title: 'Inspect Approved Workspace Policy',
    description: 'Return the active sandboxed workspace directory, read/write mode, network flag, file size cap, and timeout settings.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json'],
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: { rootDir: { type: 'string' }, allowWrites: { type: 'boolean' }, allowNetwork: { type: 'boolean' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (_args, ctx) => {
      return okToolResult({
        rootDir: ctx.policy.rootDir,
        allowWrites: ctx.policy.allowWrites,
        allowNetwork: ctx.policy.allowNetwork,
        maxFileBytes: ctx.policy.maxFileBytes,
        timeoutMs: ctx.policy.timeoutMs,
      });
    },
  },
  {
    name: 'workspace.list_files',
    namespace: 'workspace',
    title: 'List Approved Workspace Files',
    description: 'List files and directories inside the approved workspace root (read-only; skips node_modules, .git, dist, and symlinks).',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json'],
    inputSchema: {
      type: 'object',
      properties: {
        subDir: { type: 'string', default: '.', description: 'Relative subdirectory inside workspace.' },
        maxDepth: { type: 'integer', minimum: 0, maximum: 5, default: 2 },
        maxEntries: { type: 'integer', minimum: 1, maximum: 500, default: 150 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { count: { type: 'integer' }, entries: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      const entries = listWorkspaceEntries(
        ctx.policy,
        typeof args.subDir === 'string' ? args.subDir : '.',
        typeof args.maxDepth === 'number' ? args.maxDepth : 2,
        typeof args.maxEntries === 'number' ? args.maxEntries : 150
      );
      return okToolResult({ count: entries.length, entries });
    },
  },
  {
    name: 'workspace.read_file',
    namespace: 'workspace',
    title: 'Read Approved Workspace File',
    description: 'Read a UTF-8 text file strictly inside the approved workspace root directory.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative path inside the approved workspace.' },
        maxChars: { type: 'integer', minimum: 1, maximum: 500_000, default: 100_000 },
      },
      required: ['path'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { path: { type: 'string' }, sizeBytes: { type: 'integer' }, content: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      const file = readWorkspaceBytes(ctx.policy, String(args.path));
      const maxChars = Math.min(500_000, Math.max(1, Number(args.maxChars || 100_000)));
      const fullText = Buffer.from(file.bytes).toString('utf8');
      const truncated = fullText.length > maxChars;
      return okToolResult({
        path: file.relativePath,
        sizeBytes: file.size,
        truncated,
        content: truncated ? fullText.slice(0, maxChars) : fullText,
      });
    },
  },
  {
    name: 'workspace.write_file',
    namespace: 'workspace',
    title: 'Write Approved Workspace File (Opt-In)',
    description: 'Write UTF-8 text strictly inside the approved workspace. Disabled unless server runs with --allow-writes, requires confirmed: true, and creates a timestamped backup before overwriting existing files.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: false,
    destructive: true,
    supportedFormats: ['text/plain'],
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Target relative path inside approved workspace.' },
        content: { type: 'string', description: 'UTF-8 text content to write.' },
        confirmed: { type: 'boolean', description: 'Must be true to authorize write/overwrite.' },
        createBackup: { type: 'boolean', default: true, description: 'Backup existing file before overwrite.' },
      },
      required: ['path', 'content', 'confirmed'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { relativePath: { type: 'string' }, bytesWritten: { type: 'integer' }, backupPath: { type: 'string' } },
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      const res = writeWorkspaceFileSafely(ctx.policy, String(args.path), String(args.content), {
        confirmed: args.confirmed === true,
        createBackup: args.createBackup !== false,
      });
      return okToolResult(res as unknown as Record<string, unknown>, `Wrote ${res.bytesWritten} bytes to ${res.relativePath}`);
    },
  },
];

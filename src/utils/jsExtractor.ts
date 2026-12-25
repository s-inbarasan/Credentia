import { scanSecrets, type SecretFinding } from './secretScanner.ts';

export type JsFindingCategory = 'api-route' | 'external-url' | 'websocket' | 'source-map' | 'env-var' | 'dom-sink';

export interface JsEndpointItem {
  value: string;
  category: JsFindingCategory;
  line: number;
  methodHint?: string;
  note?: string;
  risk: 'high' | 'medium' | 'info';
}

export interface JsExtractionReport {
  linesAnalyzed: number;
  bytesAnalyzed: number;
  apiRoutes: JsEndpointItem[];
  externalUrls: JsEndpointItem[];
  websockets: JsEndpointItem[];
  sourceMaps: JsEndpointItem[];
  envRefs: JsEndpointItem[];
  domSinks: JsEndpointItem[];
  secrets: SecretFinding[];
  totalFindings: number;
}

const MAX_ITEMS_PER_BUCKET = 500;

function computeLineNumber(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function isInternalOrPlaintextUrl(rawUrl: string): { insecure: boolean; internal: boolean } {
  const lower = rawUrl.toLowerCase();
  const insecure = lower.startsWith('http://') || lower.startsWith('ws://');
  const internal =
    /(?:localhost|127\.0\.0\.1|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|\.(?:local|internal|corp|lan)(?:[:/]|$))/i.test(
      lower
    );
  return { insecure, internal };
}

function sanitizeUrlTrailingPunct(url: string): string {
  return url.replace(/[),.;'"`\\]+$/, '');
}

/**
 * Pure static JavaScript bundle analyzer executed strictly in memory.
 * Extracts relative API routes, external URLs, WebSocket endpoints, source maps,
 * bundled env references, risky DOM/storage sinks, and masked secret findings.
 */
export function extractJsBundleIntelligence(
  source: string,
  options: { enableEntropySecrets?: boolean } = {}
): JsExtractionReport {
  const text = source || '';
  const bytesAnalyzed = new TextEncoder().encode(text).length;
  const linesAnalyzed = text ? text.split(/\r?\n/).length : 0;

  const seenRoutes = new Set<string>();
  const seenUrls = new Set<string>();
  const seenSockets = new Set<string>();
  const seenMaps = new Set<string>();
  const seenEnv = new Set<string>();
  const seenSinks = new Set<string>();

  const apiRoutes: JsEndpointItem[] = [];
  const externalUrls: JsEndpointItem[] = [];
  const websockets: JsEndpointItem[] = [];
  const sourceMaps: JsEndpointItem[] = [];
  const envRefs: JsEndpointItem[] = [];
  const domSinks: JsEndpointItem[] = [];

  // 1. Relative API & GraphQL paths
  const routeRegex = /['"`](\/(?:api|v[1-9]\d*|graphql|gql|oauth2?|auth|rest|internal|admin|webhooks?)(?:\/[A-Za-z0-9._~:/?#[\]@!$&'*+,;=-]*)?)['"`]/g;
  let m: RegExpExecArray | null;
  while ((m = routeRegex.exec(text)) !== null && apiRoutes.length < MAX_ITEMS_PER_BUCKET) {
    const val = m[1];
    if (seenRoutes.has(val)) continue;
    seenRoutes.add(val);
    const contextBefore = text.slice(Math.max(0, m.index - 40), m.index);
    const methodMatch = contextBefore.match(/\b(get|post|put|patch|delete|fetch)\b/i);
    const isAdminOrInternal = /^\/(?:internal|admin)\b/i.test(val);
    apiRoutes.push({
      value: val,
      category: 'api-route',
      line: computeLineNumber(text, m.index),
      methodHint: methodMatch ? methodMatch[1].toUpperCase() : undefined,
      note: isAdminOrInternal ? 'Internal/admin route reference embedded in client JS bundle.' : undefined,
      risk: isAdminOrInternal ? 'medium' : 'info',
    });
  }

  // 2. HTTP / HTTPS URLs
  const httpRegex = /https?:\/\/[A-Za-z0-9._~:/?#[\]@!$&'*+,;=-]{4,}/g;
  while ((m = httpRegex.exec(text)) !== null && externalUrls.length < MAX_ITEMS_PER_BUCKET) {
    const val = sanitizeUrlTrailingPunct(m[0]);
    if (seenUrls.has(val)) continue;
    // Skip common SVG/XML schema namespaces
    if (/^https?:\/\/(?:www\.w3\.org|schemas\.|xmlns\.)/i.test(val)) continue;
    seenUrls.add(val);
    const { insecure, internal } = isInternalOrPlaintextUrl(val);
    externalUrls.push({
      value: val,
      category: 'external-url',
      line: computeLineNumber(text, m.index),
      note: internal
        ? 'Internal or loopback host URL leaked into frontend JS bundle.'
        : insecure
          ? 'Unencrypted HTTP endpoint referenced inside JavaScript.'
          : undefined,
      risk: internal ? 'high' : insecure ? 'medium' : 'info',
    });
  }

  // 3. WebSocket endpoints
  const wsRegex = /wss?:\/\/[A-Za-z0-9._~:/?#[\]@!$&'*+,;=-]{4,}/g;
  while ((m = wsRegex.exec(text)) !== null && websockets.length < MAX_ITEMS_PER_BUCKET) {
    const val = sanitizeUrlTrailingPunct(m[0]);
    if (seenSockets.has(val)) continue;
    seenSockets.add(val);
    const { insecure, internal } = isInternalOrPlaintextUrl(val);
    websockets.push({
      value: val,
      category: 'websocket',
      line: computeLineNumber(text, m.index),
      note: insecure ? 'Cleartext ws:// socket instead of TLS wss://.' : internal ? 'Internal socket URL.' : undefined,
      risk: insecure || internal ? 'medium' : 'info',
    });
  }

  // 4. Source map comments
  const mapRegex = /\/\/[#@]\s*sourceMappingURL\s*=\s*(\S+)/g;
  while ((m = mapRegex.exec(text)) !== null && sourceMaps.length < MAX_ITEMS_PER_BUCKET) {
    const val = m[1];
    if (seenMaps.has(val)) continue;
    seenMaps.add(val);
    sourceMaps.push({
      value: val,
      category: 'source-map',
      line: computeLineNumber(text, m.index),
      note: 'Verify .map files are restricted to internal debugging and not deployed publicly if source code is proprietary.',
      risk: val.startsWith('data:') ? 'high' : 'medium',
    });
  }

  // 5. Bundled environment variable references
  const envRegex = /\b(?:process\.env|import\.meta\.env)\.([A-Z0-9_]{2,64})\b/g;
  while ((m = envRegex.exec(text)) !== null && envRefs.length < MAX_ITEMS_PER_BUCKET) {
    const keyName = m[1];
    if (seenEnv.has(keyName)) continue;
    seenEnv.add(keyName);
    const looksSensitive = /(?:SECRET|PRIVATE|PASSWORD|TOKEN|KEY|DATABASE|ADMIN)/i.test(keyName) && !/^(?:NEXT_PUBLIC_|VITE_|PUBLIC_)/.test(keyName);
    envRefs.push({
      value: m[0],
      category: 'env-var',
      line: computeLineNumber(text, m.index),
      note: looksSensitive ? 'Potentially non-public environment variable referenced in frontend JS.' : undefined,
      risk: looksSensitive ? 'high' : 'info',
    });
  }

  // 6. Risky DOM & Storage sinks
  const sinkRules: Array<{ label: string; regex: RegExp; risk: JsEndpointItem['risk']; note: string }> = [
    { label: 'eval(...)', regex: /\beval\s*\(/g, risk: 'high', note: 'Dynamic JS evaluation creates XSS/code-injection risk.' },
    { label: 'new Function(...)', regex: /\bnew\s+Function\s*\(/g, risk: 'high', note: 'Dynamic Function constructor executes arbitrary strings as JS.' },
    { label: 'dangerouslySetInnerHTML', regex: /\bdangerouslySetInnerHTML\b/g, risk: 'medium', note: 'Ensure untrusted input is sanitized with DOMPurify before rendering.' },
    { label: '.innerHTML assignment', regex: /\.innerHTML\s*[+]?=/g, risk: 'high', note: 'Prefer textContent instead of direct innerHTML assignment.' },
    { label: 'document.write(...)', regex: /\bdocument\.write\s*\(/g, risk: 'medium', note: 'Legacy DOM sink vulnerable to script injection.' },
    { label: 'document.cookie access', regex: /\bdocument\.cookie\b/g, risk: 'medium', note: 'Verify sensitive session tokens use HttpOnly cookies instead of JS-readable cookies.' },
    { label: 'localStorage access', regex: /\blocalStorage\.(?:getItem|setItem)\s*\(/g, risk: 'info', note: 'Avoid storing bearer tokens or sensitive credentials in localStorage.' },
  ];

  for (const rule of sinkRules) {
    let sm: RegExpExecArray | null;
    while ((sm = rule.regex.exec(text)) !== null && domSinks.length < MAX_ITEMS_PER_BUCKET) {
      const line = computeLineNumber(text, sm.index);
      const dedupeKey = `${rule.label}:${line}`;
      if (seenSinks.has(dedupeKey)) continue;
      seenSinks.add(dedupeKey);
      domSinks.push({
        value: rule.label,
        category: 'dom-sink',
        line,
        note: rule.note,
        risk: rule.risk,
      });
    }
  }

  const secrets = scanSecrets(text, options.enableEntropySecrets ?? false);

  return {
    linesAnalyzed,
    bytesAnalyzed,
    apiRoutes,
    externalUrls,
    websockets,
    sourceMaps,
    envRefs,
    domSinks,
    secrets,
    totalFindings:
      apiRoutes.length +
      externalUrls.length +
      websockets.length +
      sourceMaps.length +
      envRefs.length +
      domSinks.length +
      secrets.length,
  };
}

function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportJsReportCsv(report: JsExtractionReport): string {
  const rows: string[] = ['category,line,risk,value,note'];
  const pushItems = (items: JsEndpointItem[]) => {
    for (const item of items) {
      rows.push(
        [
          escapeCsvCell(item.category),
          String(item.line),
          escapeCsvCell(item.risk),
          escapeCsvCell(item.value),
          escapeCsvCell(item.note || item.methodHint || ''),
        ].join(',')
      );
    }
  };
  pushItems(report.apiRoutes);
  pushItems(report.externalUrls);
  pushItems(report.websockets);
  pushItems(report.sourceMaps);
  pushItems(report.envRefs);
  pushItems(report.domSinks);
  for (const s of report.secrets) {
    rows.push(
      [
        escapeCsvCell('secret'),
        String(s.line),
        escapeCsvCell(s.severity),
        escapeCsvCell(`${s.provider}: ${s.preview}`),
        escapeCsvCell(s.remediation),
      ].join(',')
    );
  }
  return rows.join('\n');
}

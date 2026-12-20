export interface HttpHeaderEntry {
  name: string;
  value: string;
}

export interface HttpFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  title: string;
  detail: string;
  remediation: string;
}

export interface HttpLintResult {
  kind: 'request' | 'response';
  startLine: string;
  method?: string;
  path?: string;
  version?: string;
  statusCode?: number;
  headers: HttpHeaderEntry[];
  body: string;
  findings: HttpFinding[];
  curlCommand?: string;
}

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function lintRawHttp(rawInput: string): { result?: HttpLintResult; error?: string } {
  const raw = rawInput.replace(/\r\n/g, '\n');
  if (!raw.trim()) {
    return { error: 'Paste a raw HTTP request or response to analyze.' };
  }

  const splitIdx = raw.indexOf('\n\n');
  const headSection = splitIdx >= 0 ? raw.slice(0, splitIdx) : raw;
  const body = splitIdx >= 0 ? raw.slice(splitIdx + 2) : '';
  const lines = headSection.split('\n');
  const startLine = lines[0]?.trim() || '';

  if (!startLine) {
    return { error: 'Missing HTTP start line.' };
  }

  const isResponse = /^HTTP\/\d(?:\.\d)?\s+\d{3}\b/i.test(startLine);
  const isRequest = /^[A-Z]+\s+\S+\s+HTTP\/\d(?:\.\d)?$/i.test(startLine);

  if (!isResponse && !isRequest) {
    return {
      error:
        'Unrecognized start line. Expected a request (e.g. POST /api/login HTTP/1.1) or response (e.g. HTTP/1.1 200 OK).',
    };
  }

  const findings: HttpFinding[] = [];
  const headers: HttpHeaderEntry[] = [];
  const headerCounts = new Map<string, string[]>();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const colon = line.indexOf(':');
    if (colon <= 0) {
      findings.push({
        id: `malformed-header-${i}`,
        severity: 'medium',
        title: `Malformed header line (${i + 1})`,
        detail: `Line "${line.slice(0, 80)}" is missing a valid Header-Name: value separator.`,
        remediation: 'Ensure every header follows RFC 9110 field-line syntax.',
      });
      continue;
    }
    const name = line.slice(0, colon);
    const trimmedName = name.trim();
    const value = line.slice(colon + 1).trim();

    if (/\s/.test(name)) {
      findings.push({
        id: `ws-before-colon-${trimmedName}`,
        severity: 'high',
        title: `Whitespace before colon in header "${trimmedName}"`,
        detail: 'RFC 9112 forbids whitespace between header name and colon; proxies may parse this inconsistently (request smuggling vector).',
        remediation: 'Strip spaces or tabs preceding the colon and reject malformed requests at the edge.',
      });
    }

    if (/\\r|\\n|%0d|%0a/i.test(value)) {
      findings.push({
        id: `crlf-${trimmedName}`,
        severity: 'high',
        title: `Possible CRLF sequence in "${trimmedName}"`,
        detail: 'Encoded or escaped carriage-return/line-feed markers may indicate header injection attempts.',
        remediation: 'Reject header values containing CR (0x0D) or LF (0x0A) bytes.',
      });
    }

    headers.push({ name: trimmedName, value });
    const lower = trimmedName.toLowerCase();
    const existing = headerCounts.get(lower) || [];
    existing.push(value);
    headerCounts.set(lower, existing);
  }

  // Smuggling checks: CL + TE or duplicate CL or duplicate Host
  const clValues = headerCounts.get('content-length') || [];
  const teValues = headerCounts.get('transfer-encoding') || [];
  const hostValues = headerCounts.get('host') || [];

  if (clValues.length > 0 && teValues.length > 0) {
    findings.push({
      id: 'cl-te-conflict',
      severity: 'critical',
      title: 'Content-Length & Transfer-Encoding both present (CL.TE / TE.CL risk)',
      detail: 'Front-end proxies and origin servers may disagree on message framing when both headers appear, enabling HTTP request smuggling.',
      remediation: 'Reject ambiguous requests carrying both Content-Length and Transfer-Encoding at the reverse proxy.',
    });
  }

  if (clValues.length > 1) {
    const distinct = new Set(clValues.map((v) => v.trim())).size > 1;
    findings.push({
      id: 'dup-cl',
      severity: distinct ? 'critical' : 'medium',
      title: distinct ? 'Conflicting duplicate Content-Length headers' : 'Duplicate Content-Length headers',
      detail: distinct
        ? `Different Content-Length values (${clValues.join(', ')}) indicate a classic framing discrepancy attack.`
        : 'Duplicate Content-Length headers violate RFC 9110.',
      remediation: 'Send a single numeric Content-Length header and reject duplicates.',
    });
  }

  if (teValues.some((v) => /chunked/i.test(v) && v.trim().toLowerCase() !== 'chunked')) {
    findings.push({
      id: 'obfuscated-te',
      severity: 'high',
      title: 'Non-standard or obfuscated Transfer-Encoding value',
      detail: `Transfer-Encoding value "${teValues.join(', ')}" deviates from plain "chunked" and may trigger TE.TE parser discrepancies.`,
      remediation: 'Normalize Transfer-Encoding strictly and drop non-canonical values.',
    });
  }

  if (!isResponse && hostValues.length > 1) {
    findings.push({
      id: 'dup-host',
      severity: 'high',
      title: 'Multiple Host headers in request',
      detail: 'Duplicate Host headers can cause cache poisoning, virtual-host confusion, or password-reset poisoning.',
      remediation: 'Reject HTTP/1.1 requests with more than one Host header.',
    });
  }

  // Request-specific checks
  let method: string | undefined;
  let path: string | undefined;
  let version: string | undefined;
  let statusCode: number | undefined;
  let curlCommand: string | undefined;

  if (isRequest) {
    const parts = startLine.split(/\s+/);
    method = parts[0].toUpperCase();
    path = parts[1];
    version = parts[2].toUpperCase();

    if (version === 'HTTP/1.1' && hostValues.length === 0) {
      findings.push({
        id: 'missing-host',
        severity: 'medium',
        title: 'Missing Host header on HTTP/1.1 request',
        detail: 'RFC 9112 requires exactly one Host header field on HTTP/1.1 requests.',
        remediation: 'Include a canonical Host header.',
      });
    }

    if (method === 'TRACE' || method === 'TRACK') {
      findings.push({
        id: 'trace-method',
        severity: 'medium',
        title: `Diagnostic HTTP method ${method} used`,
        detail: 'TRACE echoes request headers back and should be disabled in production servers.',
        remediation: 'Disable TRACE/TRACK methods at the web server or load balancer.',
      });
    }

    const authHeaders = headerCounts.get('authorization') || [];
    if (authHeaders.some((a) => /^basic\s+/i.test(a))) {
      findings.push({
        id: 'basic-auth',
        severity: 'info',
        title: 'HTTP Basic Authentication header present',
        detail: 'Basic Auth encodes credentials in reversible Base64 (not encryption).',
        remediation: 'Transmit strictly over TLS 1.2+/1.3 and prefer short-lived tokens where possible.',
      });
    }

    if (headerCounts.has('x-forwarded-for') || headerCounts.has('x-original-url') || headerCounts.has('x-rewrite-url')) {
      findings.push({
        id: 'proxy-override',
        severity: 'medium',
        title: 'Routing/IP override header present',
        detail: 'Headers like X-Original-URL, X-Rewrite-URL, or client-supplied X-Forwarded-For can bypass naive ACLs if trusted unconditionally.',
        remediation: 'Strip untrusted forwarding headers at the edge proxy.',
      });
    }

    if (/\.\.\/|%2e%2e/i.test(path)) {
      findings.push({
        id: 'path-traversal',
        severity: 'high',
        title: 'Path traversal sequence in request target',
        detail: `Request path "${path}" contains "../" or encoded traversal segments.`,
        remediation: 'Canonicalize paths and enforce strict root-directory confinement.',
      });
    }

    // Build safe cURL command
    const host = hostValues[0] || 'example.com';
    const scheme = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) ? 'http' : 'https';
    const targetUrl = path.startsWith('http://') || path.startsWith('https://') ? path : `${scheme}://${host}${path}`;
    const curlLines = [`curl -i -X ${method} ${shellSingleQuote(targetUrl)}`];
    for (const h of headers) {
      const lower = h.name.toLowerCase();
      if (lower === 'host' || lower === 'content-length') continue;
      curlLines.push(`-H ${shellSingleQuote(`${h.name}: ${h.value}`)}`);
    }
    if (body) {
      curlLines.push(`--data-raw ${shellSingleQuote(body)}`);
    }
    curlCommand = curlLines.join(' \\\n  ');
  } else {
    const match = startLine.match(/^HTTP\/(\d(?:\.\d)?)\s+(\d{3})/i);
    version = match ? `HTTP/${match[1]}` : 'HTTP/1.1';
    statusCode = match ? Number(match[2]) : undefined;

    // Set-Cookie inspection
    const cookies = headerCounts.get('set-cookie') || [];
    cookies.forEach((cookie, idx) => {
      const cookieName = cookie.split('=')[0]?.trim() || `cookie-${idx + 1}`;
      const missing: string[] = [];
      if (!/;\s*httponly\b/i.test(cookie)) missing.push('HttpOnly');
      if (!/;\s*secure\b/i.test(cookie)) missing.push('Secure');
      if (!/;\s*samesite\s*=\s*(strict|lax|none)\b/i.test(cookie)) missing.push('SameSite');
      if (missing.length > 0) {
        findings.push({
          id: `cookie-${idx}`,
          severity: missing.includes('Secure') || missing.includes('HttpOnly') ? 'high' : 'medium',
          title: `Cookie "${cookieName}" missing ${missing.join(', ')}`,
          detail: 'Session and auth cookies without Secure, HttpOnly, and SameSite flags are exposed to XSS theft, plaintext downgrade, or CSRF.',
          remediation: `Append ; Secure; HttpOnly; SameSite=Lax (or Strict) to "${cookieName}".`,
        });
      }
      if (/;\s*samesite\s*=\s*none\b/i.test(cookie) && !/;\s*secure\b/i.test(cookie)) {
        findings.push({
          id: `cookie-samesite-none-${idx}`,
          severity: 'high',
          title: `Cookie "${cookieName}" uses SameSite=None without Secure`,
          detail: 'Modern browsers reject SameSite=None cookies unless Secure is also set.',
          remediation: 'Add the Secure attribute whenever SameSite=None is required.',
        });
      }
    });

    const serverHdr = headerCounts.get('server') || [];
    const poweredBy = headerCounts.get('x-powered-by') || [];
    if (poweredBy.length > 0 || serverHdr.some((s) => /\d+\.\d+/.test(s))) {
      findings.push({
        id: 'version-disclosure',
        severity: 'low',
        title: 'Server/framework version banner exposed',
        detail: `Headers reveal software versions (${[...serverHdr, ...poweredBy].join(', ')}).`,
        remediation: 'Disable X-Powered-By and strip detailed version numbers from Server headers.',
      });
    }

    const cacheControl = (headerCounts.get('cache-control') || []).join(', ');
    if (cookies.length > 0 && !/no-store|private/i.test(cacheControl)) {
      findings.push({
        id: 'cacheable-auth-response',
        severity: 'medium',
        title: 'Response sets cookies without Cache-Control: private or no-store',
        detail: 'Shared proxies or CDNs might cache personalized responses or Set-Cookie headers.',
        remediation: 'Emit Cache-Control: no-store on authenticated or session-mutating responses.',
      });
    }
  }

  return {
    result: {
      kind: isResponse ? 'response' : 'request',
      startLine,
      method,
      path,
      version,
      statusCode,
      headers,
      body,
      findings,
      curlCommand,
    },
  };
}

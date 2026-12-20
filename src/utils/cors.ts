export interface CorsPolicyInput {
  allowOrigin: string;
  allowCredentials: boolean;
  allowMethods: string[];
  allowHeaders: string[];
  exposeHeaders: string[];
  maxAge: string;
  varyOrigin: boolean;
  reflectionMode: 'static' | 'reflect-any' | 'prefix-match' | 'suffix-match' | 'regex-unescaped';
  testOrigin?: string;
}

export interface CorsFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'pass';
  title: string;
  detail: string;
  remediation: string;
}

export interface CorsAuditResult {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  findings: CorsFinding[];
  headers: Record<string, string>;
  nginxSnippet: string;
  expressSnippet: string;
  caddySnippet: string;
  preflightNote: string;
}

const SENSITIVE_EXPOSE_HEADERS = new Set([
  'set-cookie',
  'authorization',
  'x-api-key',
  'x-auth-token',
  'x-csrf-token',
  'proxy-authorization',
]);

const RISKY_ALLOW_HEADERS = new Set(['authorization', 'x-api-key', 'x-csrf-token', 'cookie']);

function isValidOriginUrl(raw: string): boolean {
  if (!raw || raw === '*' || raw === 'null') return true;
  try {
    const u = new URL(raw);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === raw.replace(/\/$/, '');
  } catch {
    return false;
  }
}

export function evaluateCorsPolicy(input: CorsPolicyInput): CorsAuditResult {
  const findings: CorsFinding[] = [];
  let penalty = 0;

  const origin = input.allowOrigin.trim();
  const maxAgeNum = input.maxAge.trim() === '' ? null : Number(input.maxAge.trim());

  if (input.reflectionMode === 'reflect-any') {
    penalty += input.allowCredentials ? 50 : 30;
    findings.push({
      id: 'reflect-any',
      severity: input.allowCredentials ? 'critical' : 'high',
      title: 'Arbitrary Origin reflection enabled',
      detail: input.allowCredentials
        ? 'Reflecting any Origin header while allowing credentials lets any malicious site perform authenticated cross-origin reads.'
        : 'Reflecting any incoming Origin header effectively grants wildcard read access across origins.',
      remediation: 'Check the request Origin against an exact allowlist of trusted origins before echoing Access-Control-Allow-Origin.',
    });
  } else if (input.reflectionMode === 'prefix-match') {
    penalty += input.allowCredentials ? 40 : 25;
    findings.push({
      id: 'prefix-match',
      severity: input.allowCredentials ? 'critical' : 'high',
      title: 'Prefix-match origin bypass (startsWith)',
      detail: 'Checking origin.startsWith("https://example.com") permits attacker domains like https://example.com.attacker.tld.',
      remediation: 'Parse with URL() and compare exact scheme, hostname, and port — or match against a static Set.',
    });
  } else if (input.reflectionMode === 'suffix-match') {
    penalty += input.allowCredentials ? 40 : 25;
    findings.push({
      id: 'suffix-match',
      severity: input.allowCredentials ? 'critical' : 'high',
      title: 'Suffix-match origin bypass (endsWith)',
      detail: 'Checking origin.endsWith("example.com") permits attacker domains like https://notexample.com.',
      remediation: 'Match exact origin equality or enforce a leading dot (".example.com") plus strict HTTPS scheme verification.',
    });
  } else if (input.reflectionMode === 'regex-unescaped') {
    penalty += 30;
    findings.push({
      id: 'regex-unescaped',
      severity: 'high',
      title: 'Unescaped regex dot in origin validator',
      detail: 'A pattern like /example.com$/ matches exampleXcom because "." matches any character.',
      remediation: 'Escape dots (\\.) and anchor both start (^) and end ($) of the pattern, or avoid regex entirely with exact Set lookup.',
    });
  }

  if (origin === '*' && input.allowCredentials) {
    penalty += 45;
    findings.push({
      id: 'wildcard-creds',
      severity: 'critical',
      title: 'Invalid wildcard (*) combined with credentials',
      detail: 'Browsers reject Access-Control-Allow-Origin: * when Access-Control-Allow-Credentials: true is set, and middleware that works around this by echoing Origin introduces critical CSRF/data-exfiltration exposure.',
      remediation: 'Never pair wildcard origins with credentials. Return a single validated origin from a strict allowlist.',
    });
  } else if (origin === '*') {
    penalty += 12;
    findings.push({
      id: 'wildcard-origin',
      severity: 'medium',
      title: 'Wildcard origin exposes responses publicly',
      detail: 'Access-Control-Allow-Origin: * allows any website to read unauthenticated responses from this endpoint.',
      remediation: 'Acceptable only for intentionally public, non-sensitive resources (such as public fonts or open read-only APIs).',
    });
  } else if (origin === 'null') {
    penalty += input.allowCredentials ? 45 : 25;
    findings.push({
      id: 'null-origin',
      severity: input.allowCredentials ? 'critical' : 'high',
      title: 'Trusts the "null" origin',
      detail: 'Sandboxed iframes (sandbox="allow-scripts"), local file:// pages, and certain redirects send Origin: null.',
      remediation: 'Remove "null" from your allowed origins list.',
    });
  } else if (origin.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    penalty += 18;
    findings.push({
      id: 'insecure-origin',
      severity: 'medium',
      title: 'Plain HTTP origin trusted',
      detail: `Origin "${origin}" uses unencrypted HTTP, allowing network attackers to intercept or spoof cross-origin requests.`,
      remediation: 'Allow only https:// origins in production environments.',
    });
  } else if (origin && !isValidOriginUrl(origin)) {
    penalty += 15;
    findings.push({
      id: 'malformed-origin',
      severity: 'medium',
      title: 'Malformed origin value',
      detail: `"${origin}" is not a valid bare origin (expected scheme + host + optional port with no path or trailing slash).`,
      remediation: 'Use exact origin syntax such as https://app.example.com without trailing slashes or paths.',
    });
  } else if (origin && input.reflectionMode === 'static') {
    findings.push({
      id: 'static-origin-ok',
      severity: 'pass',
      title: 'Explicit single HTTPS origin configured',
      detail: `Only ${origin} is permitted for cross-origin reads.`,
      remediation: 'Keep the allowlist minimal and rotate out retired staging origins.',
    });
  }

  if (input.allowCredentials && input.allowMethods.includes('*')) {
    penalty += 10;
    findings.push({
      id: 'wildcard-methods-creds',
      severity: 'medium',
      title: 'Wildcard methods do not work with credentials',
      detail: 'Browsers treat "*" literally when credentials are included in CORS requests.',
      remediation: 'Enumerate exact methods such as GET, POST, OPTIONS.',
    });
  }

  if (input.allowMethods.some((m) => m.toUpperCase() === 'TRACE' || m.toUpperCase() === 'CONNECT')) {
    penalty += 15;
    findings.push({
      id: 'dangerous-method',
      severity: 'high',
      title: 'TRACE or CONNECT permitted in CORS policy',
      detail: 'Permitting TRACE or CONNECT widens diagnostic and tunneling attack surface.',
      remediation: 'Remove TRACE and CONNECT from Access-Control-Allow-Methods.',
    });
  }

  if (input.allowHeaders.includes('*') && input.allowCredentials) {
    penalty += 12;
    findings.push({
      id: 'wildcard-headers-creds',
      severity: 'medium',
      title: 'Wildcard allowed headers incompatible with credentials',
      detail: 'When credentials are enabled, browsers reject "*" for Access-Control-Allow-Headers and do not authorize Authorization headers via wildcard.',
      remediation: 'Explicitly list only required headers (for example: Content-Type, Authorization).',
    });
  } else if (
    input.allowHeaders.some((h) => RISKY_ALLOW_HEADERS.has(h.toLowerCase())) &&
    origin === '*'
  ) {
    penalty += 10;
    findings.push({
      id: 'auth-header-wildcard',
      severity: 'medium',
      title: 'Sensitive request header listed alongside wildcard origin',
      detail: 'Allowing Authorization or token headers with Access-Control-Allow-Origin: * signals overly broad API access.',
      remediation: 'Restrict Access-Control-Allow-Origin to explicit trusted origins for authenticated APIs.',
    });
  }

  const exposedSensitive = input.exposeHeaders.filter((h) =>
    SENSITIVE_EXPOSE_HEADERS.has(h.toLowerCase())
  );
  if (exposedSensitive.length > 0) {
    penalty += 20;
    findings.push({
      id: 'exposed-sensitive',
      severity: 'high',
      title: `Sensitive response header(s) exposed: ${exposedSensitive.join(', ')}`,
      detail: 'Exposing authentication or cookie-related headers lets cross-origin JavaScript inspect sensitive metadata.',
      remediation: 'Remove sensitive headers from Access-Control-Expose-Headers.',
    });
  }

  if (origin !== '*' && !input.varyOrigin) {
    penalty += 10;
    findings.push({
      id: 'missing-vary',
      severity: 'low',
      title: 'Missing Vary: Origin header',
      detail: 'Without Vary: Origin, CDNs or shared caches may serve one origin’s CORS header to a different origin, causing cache poisoning or breakage.',
      remediation: 'Always emit Vary: Origin when Access-Control-Allow-Origin varies per request or uses an allowlist.',
    });
  }

  if (maxAgeNum !== null) {
    if (!Number.isFinite(maxAgeNum) || maxAgeNum < 0) {
      penalty += 8;
      findings.push({
        id: 'invalid-max-age',
        severity: 'low',
        title: 'Invalid Access-Control-Max-Age value',
        detail: 'Max-Age must be a non-negative integer number of seconds.',
        remediation: 'Use a sensible integer such as 600 (10 minutes) or 86400 (24 hours, capped by browsers).',
      });
    } else if (maxAgeNum > 86400) {
      penalty += 4;
      findings.push({
        id: 'high-max-age',
        severity: 'low',
        title: 'Max-Age exceeds common browser caps',
        detail: 'Chromium caps preflight caching at 7200s (2h) and Firefox at 86400s (24h). Very large values delay policy revocation.',
        remediation: 'Keep Access-Control-Max-Age between 600 and 7200 seconds for agile revocation.',
      });
    }
  }

  // Optional test-origin simulation
  const testOrigin = input.testOrigin?.trim();
  let preflightNote = 'No test origin supplied. Enter an attacker or partner origin above to simulate allowlist matching.';
  if (testOrigin) {
    let matched = false;
    if (origin === '*') {
      matched = true;
    } else if (input.reflectionMode === 'reflect-any') {
      matched = true;
    } else if (input.reflectionMode === 'static') {
      matched = testOrigin === origin;
    } else if (input.reflectionMode === 'prefix-match' && origin) {
      matched = testOrigin.startsWith(origin);
    } else if (input.reflectionMode === 'suffix-match' && origin) {
      try {
        const expectedHost = new URL(origin).hostname;
        const testHost = new URL(testOrigin).hostname;
        matched = testHost.endsWith(expectedHost);
      } catch {
        matched = testOrigin.endsWith(origin);
      }
    } else if (input.reflectionMode === 'regex-unescaped' && origin) {
      try {
        const expectedHost = new URL(origin).hostname;
        const testHost = new URL(testOrigin).hostname;
        const pattern = new RegExp(`${expectedHost}$`, 'i');
        matched = pattern.test(testHost);
      } catch {
        matched = false;
      }
    }
    preflightNote = matched
      ? `MATCHED: "${testOrigin}" would receive Access-Control-Allow-Origin${input.allowCredentials ? ' WITH credentials allowed.' : ' (without credentials).'}`
      : `BLOCKED: "${testOrigin}" would not match the configured origin check.`;
  }

  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade: CorsAuditResult['grade'] =
    score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';

  const headers: Record<string, string> = {};
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  if (input.allowCredentials) headers['Access-Control-Allow-Credentials'] = 'true';
  if (input.allowMethods.length > 0) headers['Access-Control-Allow-Methods'] = input.allowMethods.join(', ');
  if (input.allowHeaders.length > 0) headers['Access-Control-Allow-Headers'] = input.allowHeaders.join(', ');
  if (input.exposeHeaders.length > 0) headers['Access-Control-Expose-Headers'] = input.exposeHeaders.join(', ');
  if (maxAgeNum !== null && Number.isFinite(maxAgeNum) && maxAgeNum >= 0) {
    headers['Access-Control-Max-Age'] = String(Math.floor(maxAgeNum));
  }
  if (input.varyOrigin || (origin && origin !== '*')) {
    headers['Vary'] = 'Origin';
  }

  const safeOrigin = origin && origin !== '*' && origin !== 'null' ? origin : 'https://app.example.com';
  const safeMethods = (input.allowMethods.length > 0 ? input.allowMethods.filter((m) => m !== '*' && m !== 'TRACE' && m !== 'CONNECT') : ['GET', 'POST', 'OPTIONS']).join(', ');
  const safeHeaders = (input.allowHeaders.length > 0 ? input.allowHeaders.filter((h) => h !== '*') : ['Content-Type', 'Authorization']).join(', ');

  const nginxSnippet = [
    `map $http_origin $cors_origin {`,
    `    default "";`,
    `    "${safeOrigin}" $http_origin;`,
    `}`,
    ``,
    `add_header Access-Control-Allow-Origin $cors_origin always;`,
    `add_header Vary "Origin" always;`,
    input.allowCredentials ? `add_header Access-Control-Allow-Credentials "true" always;` : null,
    `add_header Access-Control-Allow-Methods "${safeMethods}" always;`,
    `add_header Access-Control-Allow-Headers "${safeHeaders}" always;`,
    `add_header Access-Control-Max-Age "600" always;`,
  ]
    .filter((l): l is string => l !== null)
    .join('\n');

  const expressSnippet = [
    `const ALLOWED_ORIGINS = new Set(['${safeOrigin}']);`,
    ``,
    `app.use((req, res, next) => {`,
    `  const origin = req.headers.origin;`,
    `  if (origin && ALLOWED_ORIGINS.has(origin)) {`,
    `    res.setHeader('Access-Control-Allow-Origin', origin);`,
    `    res.setHeader('Vary', 'Origin');`,
    input.allowCredentials ? `    res.setHeader('Access-Control-Allow-Credentials', 'true');` : null,
    `    res.setHeader('Access-Control-Allow-Methods', '${safeMethods}');`,
    `    res.setHeader('Access-Control-Allow-Headers', '${safeHeaders}');`,
    `    res.setHeader('Access-Control-Max-Age', '600');`,
    `  }`,
    `  if (req.method === 'OPTIONS') return res.sendStatus(204);`,
    `  next();`,
    `});`,
  ]
    .filter((l): l is string => l !== null)
    .join('\n');

  const caddySnippet = [
    `@allowed_origin header Origin ${safeOrigin}`,
    `handle @allowed_origin {`,
    `    header Access-Control-Allow-Origin "{http.request.header.Origin}"`,
    `    header Vary "Origin"`,
    input.allowCredentials ? `    header Access-Control-Allow-Credentials "true"` : null,
    `    header Access-Control-Allow-Methods "${safeMethods}"`,
    `    header Access-Control-Allow-Headers "${safeHeaders}"`,
    `    header Access-Control-Max-Age "600"`,
    `}`,
  ]
    .filter((l): l is string => l !== null)
    .join('\n');

  return { score, grade, findings, headers, nginxSnippet, expressSnippet, caddySnippet, preflightNote };
}

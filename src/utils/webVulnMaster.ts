/**
 * Web Vulnerability Master — Shared Types, Deterministic Checks & Report Builders
 *
 * Strictly defensive, non-destructive security assessment logic.
 * NEVER triggers OTPs, sends SMS/WhatsApp messages, creates transactions,
 * or emits weaponized exploit payloads.
 */

export type AssessmentProfile = 'passive' | 'standard' | 'active';

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type FindingConfidence = 'confirmed' | 'potential' | 'informational';

export type AssessmentSuiteId =
  | 'httpx'
  | 'dnsx'
  | 'tls'
  | 'katana'
  | 'retirejs'
  | 'headers-cors'
  | 'tasmac-checks'
  | 'nuclei'
  | 'ffuf'
  | 'owasp-zap';

export type SuiteRunState = 'pending' | 'running' | 'completed' | 'skipped' | 'failed' | 'cancelled';

export interface SuiteStatus {
  id: AssessmentSuiteId;
  label: string;
  description: string;
  source: 'built-in-probe' | 'local-engine-cli' | 'static-analyzer';
  state: SuiteRunState;
  durationMs: number;
  findingCount: number;
  commandPreview: string;
  note?: string;
}

export interface AssessmentFinding {
  id: string;
  suite: AssessmentSuiteId;
  category: string;
  title: string;
  severity: FindingSeverity;
  confidence: FindingConfidence;
  affectedEndpoint: string;
  evidence: string;
  reproductionGuidance: string;
  remediation: string;
  cwe?: string;
  owasp?: string;
}

export interface ProbedEndpoint {
  url: string;
  status: number | null;
  contentType: string;
  source: 'target' | 'crawl' | 'js-bundle' | 'dns' | 'sourcemap';
  authRequiredHint?: boolean;
}

export interface DnsSummary {
  domain: string;
  a: string[];
  aaaa: string[];
  mx: string[];
  txt: string[];
  ns: string[];
  caa: string[];
  cname: string[];
  hasSpf: boolean;
  hasDmarc: boolean;
}

export interface TlsSummary {
  authorized: boolean;
  protocol: string | null;
  cipher: string | null;
  issuer: string | null;
  subject: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  sans: string[];
}

export interface TechFingerprintSummary {
  server: string | null;
  poweredBy: string | null;
  technologies: string[];
  jsBundlesScanned: number;
  endpointsDiscovered: number;
  requestBudgetUsed: number;
  requestBudgetMax: number;
}

export interface TerminalLogEntry {
  ts: string;
  suite: AssessmentSuiteId | 'system';
  level: 'cmd' | 'stdout' | 'stderr' | 'info' | 'warn' | 'error';
  line: string;
}

export interface ExecutiveSummary {
  overallRiskScore: number; // 0-100
  overallGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  totalFindings: number;
  bySeverity: Record<FindingSeverity, number>;
  byConfidence: Record<FindingConfidence, number>;
  tasmacRiskCount: number;
  headline: string;
  topPriorities: string[];
}

export interface AssessmentReport {
  id: string;
  targetUrl: string;
  canonicalOrigin: string;
  hostname: string;
  profile: AssessmentProfile;
  authorizationConfirmed: boolean;
  executedVia: 'stateless-proxy' | 'local-engine';
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  suites: SuiteStatus[];
  findings: AssessmentFinding[];
  endpoints: ProbedEndpoint[];
  dns: DnsSummary | null;
  tls: TlsSummary | null;
  tech: TechFingerprintSummary;
  terminalLogs: TerminalLogEntry[];
  summary: ExecutiveSummary;
  limitations: string[];
}

export const ASSESSMENT_PROFILE_META: Record<
  AssessmentProfile,
  { label: string; description: string; maxRequests: number; requiresAuth: boolean }
> = {
  passive: {
    label: 'Passive',
    description: 'Single-page headers, DNS/TLS inspection, and zero crawling or active template checks.',
    maxRequests: 4,
    requiresAuth: false,
  },
  standard: {
    label: 'Standard',
    description: 'Adds bounded same-origin endpoint/JS discovery, Retire.js library checks, source-map checks, and passive TASMAC-class inspection.',
    maxRequests: 18,
    requiresAuth: false,
  },
  active: {
    label: 'Authorized Active',
    description: 'Adds safe Local Engine CLI suites (Nuclei safe templates, controlled FFUF, OWASP ZAP baseline) when installed and explicitly authorized.',
    maxRequests: 35,
    requiresAuth: true,
  },
};

export const SEVERITY_ORDER: Record<FindingSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

interface RetireRule {
  library: string;
  pattern: RegExp;
  belowVersion: string;
  severity: FindingSeverity;
  cve: string;
  remediation: string;
}

const RETIRE_RULES: RetireRule[] = [
  {
    library: 'jQuery',
    pattern: /jquery(?:[.-](\d+\.\d+\.\d+))?(?:\.min)?\.js/i,
    belowVersion: '3.5.0',
    severity: 'medium',
    cve: 'CVE-2020-11022 / CVE-2020-11023',
    remediation: 'Upgrade jQuery to 3.7.x+ to remediate HTML-prefilter XSS issues.',
  },
  {
    library: 'Lodash',
    pattern: /lodash(?:[.-](\d+\.\d+\.\d+))?(?:\.min)?\.js/i,
    belowVersion: '4.17.21',
    severity: 'high',
    cve: 'CVE-2021-23337 / CVE-2020-8203',
    remediation: 'Upgrade Lodash to 4.17.21+ to patch command injection and prototype pollution.',
  },
  {
    library: 'Bootstrap',
    pattern: /bootstrap(?:[.-](\d+\.\d+\.\d+))?(?:\.bundle)?(?:\.min)?\.js/i,
    belowVersion: '4.6.2',
    severity: 'medium',
    cve: 'CVE-2019-8331 / CVE-2018-14041',
    remediation: 'Upgrade Bootstrap JS to 5.3.x+ (or 4.6.2+) to mitigate tooltip/popover XSS.',
  },
  {
    library: 'AngularJS (1.x EOL)',
    pattern: /angular(?:[.-](\d+\.\d+\.\d+))?(?:\.min)?\.js/i,
    belowVersion: '99.0.0',
    severity: 'high',
    cve: 'EOL — Multiple XSS/Sandbox Bypasses',
    remediation: 'Migrate off end-of-life AngularJS 1.x to a maintained framework.',
  },
  {
    library: 'Moment.js',
    pattern: /moment(?:[.-](\d+\.\d+\.\d+))?(?:\.min)?\.js/i,
    belowVersion: '2.29.4',
    severity: 'medium',
    cve: 'CVE-2022-31129 / CVE-2022-24785',
    remediation: 'Upgrade Moment.js to 2.29.4+ or migrate to Intl.DateTimeFormat / date-fns / Luxon.',
  },
  {
    library: 'Axios',
    pattern: /axios(?:[.-](\d+\.\d+\.\d+))?(?:\.min)?\.js/i,
    belowVersion: '1.7.4',
    severity: 'medium',
    cve: 'CVE-2024-39338 / CVE-2023-45857',
    remediation: 'Upgrade Axios to 1.7.4+ to address SSRF and CSRF credential-exposure bugs.',
  },
  {
    library: 'DOMPurify',
    pattern: /dompurify(?:[.-](\d+\.\d+\.\d+))?(?:\.min)?\.js/i,
    belowVersion: '3.1.3',
    severity: 'medium',
    cve: 'CVE-2024-45801',
    remediation: 'Upgrade DOMPurify to 3.2.x+ to prevent mXSS bypasses.',
  },
];

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function detectVulnerableJsLibraries(
  artifacts: Array<{ url: string; content: string }>
): AssessmentFinding[] {
  const findings: AssessmentFinding[] = [];
  const seen = new Set<string>();

  for (const art of artifacts) {
    const versionHints = [
      art.url,
      art.content.slice(0, 1200),
    ].join('\n');

    for (const rule of RETIRE_RULES) {
      const m = rule.pattern.exec(versionHints);
      if (!m) continue;
      let version = m[1] || '';
      if (!version) {
        const inlineMatch = new RegExp(`${rule.library.split(' ')[0]}[^\\n]{0,24}?v?(\\d+\\.\\d+\\.\\d+)`, 'i').exec(
          art.content.slice(0, 2000)
        );
        version = inlineMatch?.[1] || '';
      }
      if (!version && rule.belowVersion !== '99.0.0') continue;
      if (version && compareSemver(version, rule.belowVersion) >= 0) continue;

      const key = `${rule.library}:${version || 'unknown'}:${art.url}`;
      if (seen.has(key)) continue;
      seen.add(key);

      findings.push({
        id: `retire-${findings.length + 1}`,
        suite: 'retirejs',
        category: 'Vulnerable JS Dependencies',
        title: `Outdated ${rule.library}${version ? ` (${version})` : ''} detected`,
        severity: rule.severity,
        confidence: version ? 'confirmed' : 'potential',
        affectedEndpoint: art.url,
        evidence: version
          ? `Matched ${rule.library} version ${version} (< ${rule.belowVersion}) — reference: ${rule.cve}.`
          : `Matched ${rule.library} reference in bundle — reference: ${rule.cve}.`,
        reproductionGuidance: `Fetch ${art.url} in a browser DevTools Sources panel and verify the library version header matches ${version || 'an outdated release'}.`,
        remediation: rule.remediation,
        cwe: 'CWE-1104',
        owasp: 'A06:2021 Vulnerable and Outdated Components',
      });
    }
  }
  return findings;
}

const CONFUSABLE_UNICODE_RE = /[^\x00-\x7F]/;

export function analyzeIdnHomographRisk(hostname: string, canonicalOrigin: string): AssessmentFinding[] {
  const findings: AssessmentFinding[] = [];
  const lower = hostname.toLowerCase();
  if (lower.includes('xn--') || CONFUSABLE_UNICODE_RE.test(hostname)) {
    findings.push({
      id: 'tasmac-idn-punycode',
      suite: 'tasmac-checks',
      category: 'IDN Homograph & Lookalike Risks',
      title: 'Punycode / Internationalized Domain Name (IDN) detected',
      severity: 'medium',
      confidence: 'confirmed',
      affectedEndpoint: canonicalOrigin,
      evidence: `Hostname "${hostname}" uses Punycode (xn--) or non-ASCII characters that may visually resemble ASCII lookalikes in notifications/SMS.`,
      reproductionGuidance: 'Inspect the decoded Unicode labels in Credentia Homograph Detector to check for mixed scripts (Cyrillic/Greek/Latin).',
      remediation: 'Publish DMARC, pin canonical ASCII origins in SMS/email templates, and register confusing lookalike domains defensively.',
      cwe: 'CWE-451',
      owasp: 'A07:2021 Identification and Authentication Failures',
    });
  } else if (/(login|verify|secure|pay|booking|tasmac|otp|auth|account)[.-]/i.test(lower) && (lower.match(/-/g) || []).length >= 2) {
    findings.push({
      id: 'tasmac-idn-keyword-hyphen',
      suite: 'tasmac-checks',
      category: 'IDN Homograph & Lookalike Risks',
      title: 'Multi-hyphen transactional domain pattern worth brand review',
      severity: 'info',
      confidence: 'informational',
      affectedEndpoint: canonicalOrigin,
      evidence: `Hostname "${hostname}" combines multiple hyphens with a sensitive keyword pattern often seen in lookalike links.`,
      reproductionGuidance: 'Verify domain ownership via official DNS TXT / WHOIS / TLS certificate organization fields.',
      remediation: 'Keep user-facing verification/booking links on a single trusted canonical domain.',
      owasp: 'A04:2021 Insecure Design',
    });
  }
  return findings;
}

export interface DeterministicAnalysisInput {
  canonicalOrigin: string;
  hostname: string;
  targetUrl: string;
  html: string;
  responseHeaders: Record<string, string>;
  jsArtifacts: Array<{ url: string; content: string }>;
  discoveredEndpoints: string[];
  sourceMapsExposed: string[];
  corsReflected?: { originSent: string; acao: string | null; acac: string | null } | null;
}

export function runDeterministicAndTasmacChecks(input: DeterministicAnalysisInput): AssessmentFinding[] {
  const findings: AssessmentFinding[] = [];
  const push = (f: Omit<AssessmentFinding, 'id'>) => {
    findings.push({ ...f, id: `det-${findings.length + 1}` });
  };

  const corpus = [
    input.html,
    ...input.jsArtifacts.map((j) => j.content),
  ].join('\n');

  const lowerHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.responseHeaders)) {
    lowerHeaders[k.toLowerCase()] = v;
  }

  // 1. Security Headers & Cookies
  const requiredHeaders: Array<{ key: string; label: string; sev: FindingSeverity; rem: string; cwe: string }> = [
    {
      key: 'strict-transport-security',
      label: 'Missing HTTP Strict-Transport-Security (HSTS)',
      sev: 'medium',
      rem: 'Return `Strict-Transport-Security: max-age=31536000; includeSubDomains` over HTTPS.',
      cwe: 'CWE-319',
    },
    {
      key: 'content-security-policy',
      label: 'Missing Content-Security-Policy (CSP)',
      sev: 'medium',
      rem: 'Deploy a restrictive CSP restricting `script-src`, `object-src \'none\'`, and `frame-ancestors`.',
      cwe: 'CWE-693',
    },
    {
      key: 'x-content-type-options',
      label: 'Missing X-Content-Type-Options: nosniff',
      sev: 'low',
      rem: 'Set `X-Content-Type-Options: nosniff` on all HTTP responses.',
      cwe: 'CWE-16',
    },
    {
      key: 'x-frame-options',
      label: 'Missing framing protection (X-Frame-Options / frame-ancestors)',
      sev: 'low',
      rem: 'Add `X-Frame-Options: SAMEORIGIN` or CSP `frame-ancestors \'self\'` to prevent clickjacking.',
      cwe: 'CWE-1021',
    },
    {
      key: 'referrer-policy',
      label: 'Missing Referrer-Policy header',
      sev: 'info',
      rem: 'Set `Referrer-Policy: strict-origin-when-cross-origin` to limit URL token leakage.',
      cwe: 'CWE-200',
    },
  ];

  for (const h of requiredHeaders) {
    if (h.key === 'x-frame-options' && (lowerHeaders['content-security-policy'] || '').toLowerCase().includes('frame-ancestors')) {
      continue;
    }
    if (h.key === 'strict-transport-security' && !input.canonicalOrigin.startsWith('https://')) {
      continue;
    }
    if (!lowerHeaders[h.key]) {
      push({
        suite: 'headers-cors',
        category: 'Security Headers & Session',
        title: h.label,
        severity: h.sev,
        confidence: 'confirmed',
        affectedEndpoint: input.targetUrl,
        evidence: `Response header "${h.key}" was absent on ${input.targetUrl}.`,
        reproductionGuidance: `Inspect response headers with \`curl -sI "${input.targetUrl}"\` and confirm "${h.key}" is missing.`,
        remediation: h.rem,
        cwe: h.cwe,
        owasp: 'A05:2021 Security Misconfiguration',
      });
    }
  }

  // Cookie flags
  const setCookie = lowerHeaders['set-cookie'];
  if (setCookie) {
    if (!/httponly/i.test(setCookie) && /session|token|auth|sid|jwt/i.test(setCookie)) {
      push({
        suite: 'headers-cors',
        category: 'Security Headers & Session',
        title: 'Session cookie missing HttpOnly flag',
        severity: 'medium',
        confidence: 'confirmed',
        affectedEndpoint: input.targetUrl,
        evidence: 'A session-like Set-Cookie header was observed without the `HttpOnly` attribute.',
        reproductionGuidance: 'Check the `Set-Cookie` header in browser DevTools → Network → Headers.',
        remediation: 'Mark authentication/session cookies `HttpOnly; Secure; SameSite=Lax` (or `Strict`).',
        cwe: 'CWE-1004',
        owasp: 'A07:2021 Identification and Authentication Failures',
      });
    }
    if (input.canonicalOrigin.startsWith('https://') && !/secure/i.test(setCookie)) {
      push({
        suite: 'headers-cors',
        category: 'Security Headers & Session',
        title: 'Cookie missing Secure attribute on HTTPS origin',
        severity: 'low',
        confidence: 'confirmed',
        affectedEndpoint: input.targetUrl,
        evidence: 'Set-Cookie header returned over HTTPS without the `Secure` attribute.',
        reproductionGuidance: 'Inspect `Set-Cookie` on the HTTPS landing response.',
        remediation: 'Add the `Secure` flag to every cookie set over HTTPS.',
        cwe: 'CWE-614',
        owasp: 'A05:2021 Security Misconfiguration',
      });
    }
    if (!/samesite/i.test(setCookie)) {
      push({
        suite: 'headers-cors',
        category: 'Security Headers & Session',
        title: 'Cookie missing SameSite attribute',
        severity: 'low',
        confidence: 'confirmed',
        affectedEndpoint: input.targetUrl,
        evidence: 'Set-Cookie header does not specify `SameSite`.',
        reproductionGuidance: 'Inspect `Set-Cookie` attributes in response headers.',
        remediation: 'Set `SameSite=Lax` or `SameSite=Strict` to harden against CSRF.',
        cwe: 'CWE-352',
        owasp: 'A01:2021 Broken Access Control',
      });
    }
  }

  // CORS
  if (input.corsReflected?.acao) {
    const acao = input.corsReflected.acao.trim();
    const acac = (input.corsReflected.acac || '').trim().toLowerCase() === 'true';
    if (acao === input.corsReflected.originSent && acac) {
      push({
        suite: 'headers-cors',
        category: 'CORS Misconfiguration',
        title: 'Arbitrary Origin reflected with Access-Control-Allow-Credentials: true',
        severity: 'high',
        confidence: 'confirmed',
        affectedEndpoint: input.targetUrl,
        evidence: `Sent harmless Origin "${input.corsReflected.originSent}" and server echoed ACAO "${acao}" with ACAC: true.`,
        reproductionGuidance: 'Send an unauthenticated GET with `Origin: https://cors-check.invalid` and inspect ACAO/ACAC headers.',
        remediation: 'Validate `Origin` against an exact server-side allowlist; never echo arbitrary origins with credentials.',
        cwe: 'CWE-942',
        owasp: 'A01:2021 Broken Access Control',
      });
    } else if (acao === '*' && acac) {
      push({
        suite: 'headers-cors',
        category: 'CORS Misconfiguration',
        title: 'Wildcard CORS paired with credentials header',
        severity: 'medium',
        confidence: 'confirmed',
        affectedEndpoint: input.targetUrl,
        evidence: 'Server returned `Access-Control-Allow-Origin: *` alongside `Access-Control-Allow-Credentials: true`.',
        reproductionGuidance: 'Review response CORS headers on public API/document endpoints.',
        remediation: 'Replace `*` with explicit trusted origins when credentials are needed.',
        cwe: 'CWE-942',
        owasp: 'A05:2021 Security Misconfiguration',
      });
    } else if (acao === '*') {
      push({
        suite: 'headers-cors',
        category: 'CORS Misconfiguration',
        title: 'Permissive wildcard Access-Control-Allow-Origin: *',
        severity: 'info',
        confidence: 'informational',
        affectedEndpoint: input.targetUrl,
        evidence: 'Public response permits cross-origin reads from any website (`ACAO: *`).',
        reproductionGuidance: 'Confirm this resource intentionally serves strictly public non-sensitive content.',
        remediation: 'Restrict CORS origins on any authenticated or sensitive API endpoints.',
        owasp: 'A05:2021 Security Misconfiguration',
      });
    }
  }

  // Server banner disclosure
  if (lowerHeaders['server'] && /\d+\.\d+/.test(lowerHeaders['server'])) {
    push({
      suite: 'httpx',
      category: 'Information Disclosure',
      title: `Server version exposed (${lowerHeaders['server']})`,
      severity: 'info',
      confidence: 'confirmed',
      affectedEndpoint: input.targetUrl,
      evidence: `Header \`Server: ${lowerHeaders['server']}\` discloses software version metadata.`,
      reproductionGuidance: `Inspect response header \`Server\` on ${input.targetUrl}.`,
      remediation: 'Disable exact version tokens in reverse proxy/server config (e.g., `server_tokens off`).',
      cwe: 'CWE-200',
      owasp: 'A05:2021 Security Misconfiguration',
    });
  }

  // Source maps exposed
  for (const mapUrl of input.sourceMapsExposed.slice(0, 5)) {
    push({
      suite: 'katana',
      category: 'Source Exposure',
      title: 'Public JavaScript source map (.map) exposed',
      severity: 'medium',
      confidence: 'confirmed',
      affectedEndpoint: mapUrl,
      evidence: `HEAD probe to ${mapUrl} returned HTTP 200 with accessible source map metadata.`,
      reproductionGuidance: `Request headers of ${mapUrl} to confirm source map accessibility in production.`,
      remediation: 'Remove public `.map` files from production deployments or restrict them to authenticated error-tracking pipelines.',
      cwe: 'CWE-540',
      owasp: 'A05:2021 Security Misconfiguration',
    });
  }

  // Sensitive secrets in JS (masked — never echo raw secret values!)
  const secretPatterns: Array<{ label: string; regex: RegExp; sev: FindingSeverity }> = [
    { label: 'Potential AWS Access Key ID pattern', regex: /\bAKIA[0-9A-Z]{16}\b/g, sev: 'high' },
    { label: 'Potential hardcoded Bearer/JWT token', regex: /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,}\b/g, sev: 'medium' },
    { label: 'Potential Slack/Webhook secret pattern', regex: /\bxox[baprs]-[A-Za-z0-9-]{16,}\b/g, sev: 'high' },
    { label: 'Potential Google API key pattern', regex: /\bAIza[0-9A-Za-z_-]{35}\b/g, sev: 'low' },
  ];
  for (const art of input.jsArtifacts) {
    for (const sp of secretPatterns) {
      const m = sp.regex.exec(art.content);
      sp.regex.lastIndex = 0;
      if (m) {
        const masked = `${m[0].slice(0, 6)}…[REDACTED ${m[0].length} chars]`;
        push({
          suite: 'katana',
          category: 'Client-Side Secret Exposure',
          title: sp.label,
          severity: sp.sev,
          confidence: 'potential',
          affectedEndpoint: art.url,
          evidence: `Matched redacted pattern \`${masked}\` inside bundled client JavaScript.`,
          reproductionGuidance: 'Open the bundle in Credentia Secret Scanner locally to verify whether this key is public/restricted or privileged.',
          remediation: 'Move privileged secrets server-side, rotate immediately if live, and apply strict referrer/API scope restrictions for public browser keys.',
          cwe: 'CWE-798',
          owasp: 'A07:2021 Identification and Authentication Failures',
        });
      }
    }
  }

  // =========================================================================
  // TASMAC-CLASS DEFENSIVE VULNERABILITY CHECKS (Non-destructive, ZERO OTP/SMS)
  // =========================================================================

  // T1: Unauthenticated / sensitive API endpoint indicators
  const sensitiveApiRe = /\/(?:api|v\d+)\/(?:book|booking|order|orders|payment|payments|checkout|transaction|invoice|wallet|ticket|receipt|user|users|profile|admin|internal|export)s?\b/gi;
  const sensitiveMatches = Array.from(new Set(input.discoveredEndpoints.filter((e) => sensitiveApiRe.test(e))));
  sensitiveApiRe.lastIndex = 0;
  if (sensitiveMatches.length > 0) {
    push({
      suite: 'tasmac-checks',
      category: 'TASMAC-Class: API Authorization',
      title: 'Sensitive transactional / user API endpoints exposed in client bundle',
      severity: 'medium',
      confidence: 'potential',
      affectedEndpoint: sensitiveMatches[0],
      evidence: `Discovered ${sensitiveMatches.length} sensitive endpoint pattern(s): ${sensitiveMatches.slice(0, 5).join(', ')}. (Not mutated or invoked destructively.)`,
      reproductionGuidance: 'Review each route in staging using an unauthenticated client and an alternate non-owner account to confirm strict 401/403 enforcement.',
      remediation: 'Require server-side authentication middleware and object-level authorization (BOLA/IDOR checks) on every transactional and user route.',
      cwe: 'CWE-306',
      owasp: 'A01:2021 Broken Access Control',
    });
  }

  // T2: Client-controlled transaction & identity parameters
  const clientParamRe = /(?:^|[\s{,("'&?])(?:amount|total|price|unitPrice|payable|discount|userId|user_id|customerId|mobile|phone|phoneNumber|role|isAdmin|accountStatus|orderStatus|bookingStatus|paid|walletBalance)\s*["']?\s*[:=]/gi;
  const paramHits = new Set<string>();
  let pm: RegExpExecArray | null;
  while ((pm = clientParamRe.exec(corpus)) !== null && paramHits.size < 10) {
    paramHits.add(pm[0].replace(/[\s{,("'&?:=]/g, ''));
  }
  if (paramHits.size >= 2) {
    push({
      suite: 'tasmac-checks',
      category: 'TASMAC-Class: Client-Controlled Parameters',
      title: 'Transaction or identity fields referenced in client-side payloads/queries',
      severity: 'medium',
      confidence: 'potential',
      affectedEndpoint: input.targetUrl,
      evidence: `Detected client-side parameter names: ${Array.from(paramHits).join(', ')}. Server must not trust client-supplied prices, roles, statuses, or user IDs.`,
      reproductionGuidance: 'In an authorized test environment, review API schemas and backend controllers to confirm all totals, statuses, and user IDs are derived server-side from session & database records.',
      remediation: 'Never accept price, discount, payment status, role, or acting userId from request bodies or query strings; recalculate totals and bind identity solely from verified server sessions.',
      cwe: 'CWE-602',
      owasp: 'A04:2021 Insecure Design',
    });
  }

  // T3: Unverified SMS / WhatsApp / Notification link parameters
  const smsNotifyRe = /(?:\/(?:sms|whatsapp|notify|notification|alert|send-sms|send-msg)\b|[?&](?:sms|whatsapp|notify|callback|redirect|redirect_uri|returnUrl|next|template|msg|message)=)/gi;
  const notifyHits = new Set<string>();
  let nm: RegExpExecArray | null;
  while ((nm = smsNotifyRe.exec(corpus)) !== null && notifyHits.size < 8) {
    notifyHits.add(nm[0].trim());
  }
  if (notifyHits.size > 0) {
    push({
      suite: 'tasmac-checks',
      category: 'TASMAC-Class: Notification & Redirect Trust',
      title: 'SMS/notification or redirect link parameters detected',
      severity: 'medium',
      confidence: 'potential',
      affectedEndpoint: input.targetUrl,
      evidence: `Observed patterns: ${Array.from(notifyHits).slice(0, 6).join(', ')}. (Zero SMS/WhatsApp requests were sent.)`,
      reproductionGuidance: 'Audit server-side handlers accepting redirect/callback/template parameters against strict origin allowlists and HMAC-signed short-lived notification tokens.',
      remediation: 'Allowlist redirect URLs to exact trusted origins, never interpolate user input into SMS/WhatsApp messages or links, and sign notification URLs server-side.',
      cwe: 'CWE-601',
      owasp: 'A01:2021 Broken Access Control',
    });
  }

  // T4: Missing server-side booking / transaction binding indicators
  const bookingHintRe = /\b(?:bookingId|booking_id|orderId|order_id|txnId|transactionId|invoiceId|receiptId)\b/gi;
  const hasBookingRefs = bookingHintRe.test(corpus);
  const hasCsrfHint = /csrf|xsrf|__RequestVerificationToken|x-csrf-token/i.test(corpus) || /csrf|xsrf/i.test(lowerHeaders['set-cookie'] || '');
  const stateChangeGetRe = /href=["'][^"']*(?:cancel|delete|confirm|approve|book|pay|refund|logout)[^"']*\?/i;
  if (hasBookingRefs && !hasCsrfHint) {
    push({
      suite: 'tasmac-checks',
      category: 'TASMAC-Class: Transaction Binding',
      title: 'Booking/transaction identifiers found without visible CSRF/binding token hint',
      severity: 'low',
      confidence: 'potential',
      affectedEndpoint: input.targetUrl,
      evidence: 'Client code references booking/order/transaction IDs while no standard CSRF token header or cookie hint was detected passively.',
      reproductionGuidance: 'In staging, confirm every booking/receipt lookup validates that the authenticated session owns the referenced record and binds payment/OTP completion to a single server-issued transaction nonce.',
      remediation: 'Bind bookings, payments, and receipts to authenticated user IDs + signed server-generated transaction IDs (UUIDv4/nonce), enforce state transitions server-side, and use SameSite + CSRF tokens.',
      cwe: 'CWE-639',
      owasp: 'A04:2021 Insecure Design',
    });
  }
  if (stateChangeGetRe.test(input.html)) {
    push({
      suite: 'tasmac-checks',
      category: 'TASMAC-Class: Transaction Binding',
      title: 'Potential state-changing action linked via HTTP GET anchor',
      severity: 'low',
      confidence: 'potential',
      affectedEndpoint: input.targetUrl,
      evidence: 'HTML contains an `<a href>` link with query parameters referencing a mutating action word (cancel/delete/confirm/book/pay/refund).',
      reproductionGuidance: 'Verify the linked route does not perform state changes on HTTP GET.',
      remediation: 'Perform all mutations via POST/PUT/DELETE with explicit CSRF protection and idempotency keys.',
      cwe: 'CWE-352',
      owasp: 'A01:2021 Broken Access Control',
    });
  }

  // T5: OTP endpoint rate-limiting & abuse protection indicators (PASSIVE ONLY — NEVER sends OTP!)
  const otpPatternRe = /\/(?:api|v\d+)?\/?(?:send[-_]?otp|request[-_]?otp|verify[-_]?otp|otp|resend[-_]?otp|login\/otp)\b/gi;
  const otpMatches = Array.from(new Set(corpus.match(otpPatternRe) || []));
  if (otpMatches.length > 0) {
    const hasRateHeaders = Boolean(
      lowerHeaders['ratelimit-limit'] || lowerHeaders['x-ratelimit-limit'] || lowerHeaders['retry-after']
    );
    const hasCaptchaHint = /recaptcha|hcaptcha|turnstile|cf-turnstile|captcha/i.test(corpus);
    push({
      suite: 'tasmac-checks',
      category: 'TASMAC-Class: OTP Abuse Controls',
      title: 'OTP workflow endpoints detected — verify rate limiting & lockout controls',
      severity: !hasRateHeaders && !hasCaptchaHint ? 'medium' : 'info',
      confidence: 'informational',
      affectedEndpoint: otpMatches[0],
      evidence: `Found OTP route reference(s): ${otpMatches.slice(0, 5).join(', ')}. Rate-limit headers observed: ${hasRateHeaders ? 'yes' : 'no'}; CAPTCHA/Turnstile hint observed: ${hasCaptchaHint ? 'yes' : 'no'}. (Zero OTPs were triggered.)`,
      reproductionGuidance: 'Review OTP gateway configuration in staging/code to verify per-phone, per-IP, and per-device quotas, resend cooldowns, short TTLs, attempt lockouts, and constant-time OTP verification.',
      remediation: 'Enforce strict multi-dimensional rate limits (IP + normalized phone + session), 60s+ resend cooldown, max 3–5 verify attempts per OTP, bot protection (Turnstile/reCAPTCHA), and never expose OTP values or bypass flags in responses.',
      cwe: 'CWE-799',
      owasp: 'A07:2021 Identification and Authentication Failures',
    });
  }

  // T6: IDN homograph & lookalike domain risks
  findings.push(...analyzeIdnHomographRisk(input.hostname, input.canonicalOrigin));

  // IDOR/BOLA sequential numeric ID hint in discovered URLs
  const numericIdPaths = input.discoveredEndpoints.filter((u) => /\/(?:api|v\d+)\/[a-z_-]+\/\d{1,12}(?:\/|$|\?)/i.test(u));
  if (numericIdPaths.length > 0) {
    push({
      suite: 'katana',
      category: 'IDOR / BOLA Indicators',
      title: 'Predictable numeric identifier in discovered API path',
      severity: 'low',
      confidence: 'informational',
      affectedEndpoint: numericIdPaths[0],
      evidence: `Found ${numericIdPaths.length} endpoint(s) using numeric path IDs: ${numericIdPaths.slice(0, 4).join(', ')}.`,
      reproductionGuidance: 'Test authorization boundaries in staging with two separate accounts to verify non-owners receive HTTP 403/404.',
      remediation: 'Enforce object-level ownership checks on every request and consider opaque UUIDv4/ULID public identifiers.',
      cwe: 'CWE-639',
      owasp: 'A01:2021 Broken Access Control',
    });
  }

  return findings;
}

export function buildExecutiveSummary(findings: AssessmentFinding[]): ExecutiveSummary {
  const bySeverity: Record<FindingSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const byConfidence: Record<FindingConfidence, number> = { confirmed: 0, potential: 0, informational: 0 };
  let tasmacRiskCount = 0;

  for (const f of findings) {
    bySeverity[f.severity] += 1;
    byConfidence[f.confidence] += 1;
    if (f.suite === 'tasmac-checks' || f.category.startsWith('TASMAC-Class')) {
      tasmacRiskCount += 1;
    }
  }

  const rawScore =
    bySeverity.critical * 30 +
    bySeverity.high * 18 +
    bySeverity.medium * 9 +
    bySeverity.low * 4 +
    bySeverity.info * 1;
  const overallRiskScore = Math.min(100, rawScore);
  const overallGrade: ExecutiveSummary['overallGrade'] =
    bySeverity.critical > 0 || overallRiskScore >= 70
      ? 'F'
      : bySeverity.high > 0 || overallRiskScore >= 45
        ? 'D'
        : overallRiskScore >= 25
          ? 'C'
          : overallRiskScore >= 10
            ? 'B'
            : 'A';

  const topPriorities = [...findings]
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .filter((f) => f.severity !== 'info')
    .slice(0, 4)
    .map((f) => `[${f.severity.toUpperCase()}] ${f.title}`);

  const headline =
    findings.length === 0
      ? 'No high-confidence issues were surfaced by the enabled passive/defensive checks.'
      : `Identified ${findings.length} finding(s): ${byConfidence.confirmed} confirmed, ${byConfidence.potential} potential, and ${byConfidence.informational} informational (${tasmacRiskCount} TASMAC-class risk check(s)).`;

  return {
    overallRiskScore,
    overallGrade,
    totalFindings: findings.length,
    bySeverity,
    byConfidence,
    tasmacRiskCount,
    headline,
    topPriorities,
  };
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildVulnReportCsv(report: AssessmentReport): string {
  const headers = [
    'Severity',
    'Confidence',
    'Suite',
    'Category',
    'Title',
    'Affected Endpoint',
    'Evidence',
    'Remediation',
    'CWE',
    'OWASP',
  ];
  const rows = report.findings.map((f) => [
    f.severity,
    f.confidence,
    f.suite,
    f.category,
    f.title,
    f.affectedEndpoint,
    f.evidence,
    f.remediation,
    f.cwe || '',
    f.owasp || '',
  ]);
  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPrintableHtmlReport(report: AssessmentReport): string {
  const sorted = [...report.findings].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const rows = sorted
    .map(
      (f) => `
      <div class="finding sev-${escapeHtml(f.severity)}">
        <div class="finding-head">
          <span class="badge">${escapeHtml(f.severity.toUpperCase())}</span>
          <span class="badge subtle">${escapeHtml(f.confidence.toUpperCase())}</span>
          <span class="cat">${escapeHtml(f.category)}</span>
        </div>
        <h3>${escapeHtml(f.title)}</h3>
        <p><strong>Endpoint:</strong> <code>${escapeHtml(f.affectedEndpoint)}</code></p>
        <p><strong>Evidence:</strong> ${escapeHtml(f.evidence)}</p>
        <p><strong>Safe Verification:</strong> ${escapeHtml(f.reproductionGuidance)}</p>
        <p><strong>Remediation:</strong> ${escapeHtml(f.remediation)}</p>
        ${f.cwe || f.owasp ? `<p class="meta">${escapeHtml([f.cwe, f.owasp].filter(Boolean).join(' · '))}</p>` : ''}
      </div>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Credentia Security Report — ${escapeHtml(report.hostname)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #111; max-width: 920px; margin: 0 auto; padding: 28px; line-height: 1.5; }
  h1 { margin: 0 0 6px; font-size: 24px; }
  .sub { color: #555; font-size: 13px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 22px; }
  .tile { border: 1px solid #ddd; border-radius: 6px; padding: 12px; }
  .tile .label { font-size: 11px; text-transform: uppercase; color: #666; }
  .tile .val { font-size: 20px; font-weight: 700; margin-top: 2px; }
  .finding { border: 1px solid #ddd; border-left: 4px solid #666; border-radius: 6px; padding: 14px; margin-bottom: 12px; page-break-inside: avoid; }
  .sev-critical { border-left-color: #991b1b; }
  .sev-high { border-left-color: #dc2626; }
  .sev-medium { border-left-color: #d97706; }
  .sev-low { border-left-color: #2563eb; }
  .finding-head { display: flex; gap: 8px; align-items: center; margin-bottom: 6px; font-size: 11px; }
  .badge { background: #111; color: #fff; padding: 2px 7px; border-radius: 4px; font-weight: 600; }
  .badge.subtle { background: #eee; color: #222; }
  .cat { color: #555; }
  h3 { margin: 4px 0 8px; font-size: 15px; }
  p { margin: 4px 0; font-size: 12.5px; }
  code { background: #f4f4f5; padding: 1px 4px; border-radius: 3px; font-size: 11.5px; word-break: break-all; }
  .meta { color: #666; font-size: 11.5px; margin-top: 6px; }
  .footer { margin-top: 28px; border-top: 1px solid #ddd; padding-top: 12px; font-size: 11.5px; color: #666; }
  @media print { body { padding: 12px; } }
</style>
</head>
<body>
  <h1>Credentia — Web Vulnerability Assessment Report</h1>
  <div class="sub">
    Target: <strong>${escapeHtml(report.targetUrl)}</strong> · Profile: <strong>${escapeHtml(report.profile.toUpperCase())}</strong> · Executed via: ${escapeHtml(report.executedVia)} · Date: ${escapeHtml(report.finishedAt)}
  </div>
  <div class="grid">
    <div class="tile"><div class="label">Grade</div><div class="val">${escapeHtml(report.summary.overallGrade)}</div></div>
    <div class="tile"><div class="label">Risk Score</div><div class="val">${report.summary.overallRiskScore}/100</div></div>
    <div class="tile"><div class="label">Findings</div><div class="val">${report.summary.totalFindings}</div></div>
    <div class="tile"><div class="label">Confirmed</div><div class="val">${report.summary.byConfidence.confirmed}</div></div>
  </div>
  <p>${escapeHtml(report.summary.headline)}</p>
  <h2>Findings (${sorted.length})</h2>
  ${rows || '<p>No findings reported.</p>'}
  <div class="footer">
    <strong>Notice:</strong> Automated passive and authorized defensive checks cannot guarantee 100% vulnerability detection. Zero OTPs, SMS/WhatsApp messages, or transactions were triggered. Generated by Credentia Web Vulnerability Master.
  </div>
</body>
</html>`;
}

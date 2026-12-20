export interface CspDirective {
  name: string;
  values: string[];
}

export interface CspFinding {
  severity: 'high' | 'medium' | 'low' | 'pass';
  directive: string;
  message: string;
  recommendation: string;
}

export interface CspEvaluation {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  directives: CspDirective[];
  findings: CspFinding[];
}

export const CSP_DIRECTIVE_CATALOG: Array<{
  name: string;
  label: string;
  defaultValue: string;
  hint: string;
}> = [
  { name: 'default-src', label: 'default-src', defaultValue: "'self'", hint: 'Fallback for unspecified fetch directives.' },
  { name: 'script-src', label: 'script-src', defaultValue: "'self'", hint: 'Allowed JavaScript origins or nonces/hashes.' },
  { name: 'style-src', label: 'style-src', defaultValue: "'self'", hint: 'Allowed stylesheet origins.' },
  { name: 'img-src', label: 'img-src', defaultValue: "'self' data:", hint: 'Allowed image sources.' },
  { name: 'font-src', label: 'font-src', defaultValue: "'self'", hint: 'Allowed webfont origins.' },
  { name: 'connect-src', label: 'connect-src', defaultValue: "'self'", hint: 'Allowed fetch/XHR/WebSocket endpoints.' },
  { name: 'worker-src', label: 'worker-src', defaultValue: "'self'", hint: 'Allowed Web Worker / Service Worker sources.' },
  { name: 'frame-ancestors', label: 'frame-ancestors', defaultValue: "'none'", hint: 'Controls clickjacking embedding permissions.' },
  { name: 'object-src', label: 'object-src', defaultValue: "'none'", hint: 'Blocks legacy Flash/plugin objects.' },
  { name: 'base-uri', label: 'base-uri', defaultValue: "'self'", hint: 'Prevents <base> tag injection hijacking.' },
  { name: 'form-action', label: 'form-action', defaultValue: "'self'", hint: 'Restricts HTML form submission targets.' },
];

export function parseCsp(policy: string): CspDirective[] {
  const cleaned = policy.trim().replace(/^content-security-policy\s*:\s*/i, '');
  if (!cleaned) return [];

  const directives: CspDirective[] = [];
  const seen = new Set<string>();

  for (const rawPart of cleaned.split(';')) {
    const tokens = rawPart.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const name = tokens[0].toLowerCase();
    // Per CSP spec, duplicate directive names are ignored after the first occurrence
    if (seen.has(name)) continue;
    seen.add(name);
    directives.push({ name, values: tokens.slice(1) });
  }

  return directives;
}

export function serializeCsp(directives: CspDirective[]): string {
  return directives
    .filter((d) => d.name.trim().length > 0)
    .map((d) => (d.values.length > 0 ? `${d.name.trim()} ${d.values.join(' ')}` : d.name.trim()))
    .join('; ');
}

export function evaluateCsp(policy: string): CspEvaluation {
  const directives = parseCsp(policy);
  const map = new Map<string, string[]>();
  for (const d of directives) map.set(d.name, d.values);

  const findings: CspFinding[] = [];
  let score = 100;

  if (directives.length === 0) {
    return {
      score: 0,
      grade: 'F',
      directives: [],
      findings: [
        {
          severity: 'high',
          directive: 'policy',
          message: 'No CSP directives provided.',
          recommendation: "Start with default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'.",
        },
      ],
    };
  }

  const defaultSrc = map.get('default-src');
  const scriptSrc = map.get('script-src') ?? defaultSrc;
  const objectSrc = map.get('object-src') ?? defaultSrc;
  const baseUri = map.get('base-uri');
  const frameAncestors = map.get('frame-ancestors');
  const formAction = map.get('form-action');

  if (!defaultSrc && !map.get('script-src')) {
    score -= 25;
    findings.push({
      severity: 'high',
      directive: 'default-src',
      message: 'Neither default-src nor script-src is defined.',
      recommendation: "Add default-src 'self' to establish a baseline allowlist.",
    });
  }

  if (scriptSrc) {
    const hasNonceOrHash = scriptSrc.some((v) => /^'nonce-|^'sha(256|384|512)-/i.test(v));
    const hasStrictDynamic = scriptSrc.includes("'strict-dynamic'");

    if (scriptSrc.includes('*')) {
      score -= 30;
      findings.push({
        severity: 'high',
        directive: 'script-src',
        message: 'Wildcard (*) allows scripts from any origin.',
        recommendation: 'Replace * with explicit trusted origins or nonces.',
      });
    }
    if (scriptSrc.includes("'unsafe-eval'")) {
      score -= 20;
      findings.push({
        severity: 'high',
        directive: 'script-src',
        message: "'unsafe-eval' permits dynamic code execution via eval() or new Function().",
        recommendation: 'Remove dynamic evaluation and drop unsafe-eval.',
      });
    }
    if (scriptSrc.includes("'unsafe-inline'") && !hasNonceOrHash && !hasStrictDynamic) {
      score -= 25;
      findings.push({
        severity: 'high',
        directive: 'script-src',
        message: "'unsafe-inline' without a nonce or hash weakens XSS protection significantly.",
        recommendation: 'Use per-request nonces or SHA-256 script hashes instead of unsafe-inline.',
      });
    }
    if (scriptSrc.some((v) => v.toLowerCase() === 'data:' || v.toLowerCase() === 'http:')) {
      score -= 15;
      findings.push({
        severity: 'medium',
        directive: 'script-src',
        message: 'data: or plaintext http: script sources allow injection or tampering.',
        recommendation: 'Restrict scripts to HTTPS origins, nonces, or hashes.',
      });
    }
    if (
      !scriptSrc.includes('*') &&
      !scriptSrc.includes("'unsafe-eval'") &&
      (!scriptSrc.includes("'unsafe-inline'") || hasNonceOrHash || hasStrictDynamic)
    ) {
      findings.push({
        severity: 'pass',
        directive: 'script-src',
        message: 'Script execution policy avoids unrestricted inline scripts, eval, and wildcards.',
        recommendation: 'Keep rotating nonces or updating hashes when scripts change.',
      });
    }
  }

  if (!objectSrc || !objectSrc.includes("'none'")) {
    score -= 10;
    findings.push({
      severity: 'medium',
      directive: 'object-src',
      message: "object-src is not set to 'none'.",
      recommendation: "Add object-src 'none' to block legacy embedded plugin content.",
    });
  } else {
    findings.push({
      severity: 'pass',
      directive: 'object-src',
      message: "object-src is locked down to 'none'.",
      recommendation: 'No action needed.',
    });
  }

  if (!baseUri) {
    score -= 10;
    findings.push({
      severity: 'medium',
      directive: 'base-uri',
      message: 'Missing base-uri directive allows <base> tag injection attacks.',
      recommendation: "Set base-uri 'self' or base-uri 'none'.",
    });
  }

  if (!frameAncestors) {
    score -= 10;
    findings.push({
      severity: 'medium',
      directive: 'frame-ancestors',
      message: 'Missing frame-ancestors directive leaves clickjacking control to legacy X-Frame-Options.',
      recommendation: "Set frame-ancestors 'none' (or list explicit trusted parent origins).",
    });
  }

  if (!formAction) {
    score -= 5;
    findings.push({
      severity: 'low',
      directive: 'form-action',
      message: 'Missing form-action directive permits form submissions to arbitrary origins.',
      recommendation: "Set form-action 'self' or list allowed form target origins.",
    });
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const grade: CspEvaluation['grade'] =
    finalScore >= 90 ? 'A' : finalScore >= 75 ? 'B' : finalScore >= 60 ? 'C' : finalScore >= 40 ? 'D' : 'F';

  return { score: finalScore, grade, directives, findings };
}

export function formatCspMetaTag(policy: string): string {
  // frame-ancestors, report-uri, and sandbox are ignored inside <meta> tags
  const filtered = parseCsp(policy).filter(
    (d) => !['frame-ancestors', 'report-uri', 'sandbox'].includes(d.name)
  );
  const serialized = serializeCsp(filtered).replace(/"/g, '&quot;');
  return `<meta http-equiv="Content-Security-Policy" content="${serialized}">`;
}

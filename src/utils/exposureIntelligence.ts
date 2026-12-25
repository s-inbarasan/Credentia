import { analyzeEmailLocally, type EmailBreachMatch } from './emailIntelligence.ts';
import { validateIpOrHostInput } from './ipIntelligence.ts';

export type ExposureTargetKind = 'email' | 'domain' | 'ip';

export interface ExposureBreachRecord {
  id: string;
  name: string;
  title: string;
  domain: string;
  breachDate: string;
  pwnCount?: number;
  dataClasses: string[];
  isVerified: boolean;
  isSensitive?: boolean;
  severity: 'critical' | 'high' | 'medium' | 'low';
  source: 'hibp-public-catalog' | 'xposedornot-public';
  description?: string;
}

export interface ExposureReputationCheck {
  source: string;
  category: 'breach-catalog' | 'blocklist' | 'port-cve-exposure' | 'tor-exit' | 'abuse-contact';
  status: 'flagged' | 'clean' | 'info' | 'unavailable';
  detail: string;
}

export interface ExposureIntelligenceReport {
  target: string;
  targetKind: ExposureTargetKind;
  resolvedIp?: string | null;
  riskScore: number;
  riskLevel: 'low' | 'moderate' | 'elevated' | 'high' | 'critical';
  breaches: ExposureBreachRecord[];
  reputationChecks: ExposureReputationCheck[];
  exposedPorts: number[];
  knownCves: string[];
  cpes: string[];
  abuseContacts: string[];
  remediationSteps: string[];
  disclosures: string[];
  executedVia: 'local-engine' | 'stateless-proxy';
  checkedAt: string;
}

const HIGH_SENSITIVITY_DATA_CLASSES = new Set([
  'passwords',
  'password hints',
  'credit cards',
  'bank account numbers',
  'social security numbers',
  'government issued ids',
  'security questions and answers',
  'private messages',
  'auth tokens',
  'api keys',
  'partial credit card data',
]);

export function scoreBreachSeverity(dataClasses: string[]): ExposureBreachRecord['severity'] {
  const lower = dataClasses.map((d) => d.toLowerCase());
  if (lower.some((d) => d.includes('credit card') || d.includes('social security') || d.includes('bank account'))) {
    return 'critical';
  }
  if (lower.some((d) => HIGH_SENSITIVITY_DATA_CLASSES.has(d) || d.includes('password'))) {
    return 'high';
  }
  if (lower.length >= 4 || lower.some((d) => d.includes('phone') || d.includes('address'))) {
    return 'medium';
  }
  return 'low';
}

export function normalizeBreachToExposure(
  b: EmailBreachMatch,
  sourceOverride?: ExposureBreachRecord['source']
): ExposureBreachRecord {
  return {
    id: `${sourceOverride || b.source}:${b.name}`.toLowerCase(),
    name: b.name,
    title: b.title || b.name,
    domain: b.domain || '',
    breachDate: b.breachDate || 'Unknown',
    pwnCount: b.pwnCount,
    dataClasses: Array.isArray(b.dataClasses) ? b.dataClasses : [],
    isVerified: b.isVerified,
    isSensitive: b.isSensitive,
    severity: scoreBreachSeverity(Array.isArray(b.dataClasses) ? b.dataClasses : []),
    source: sourceOverride || (b.source === 'xposedornot-public' ? 'xposedornot-public' : 'hibp-public-catalog'),
  };
}

export async function classifyExposureTarget(raw: string): Promise<{
  valid: boolean;
  target: string;
  kind?: ExposureTargetKind;
  error?: string;
}> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      target: '',
      error: 'Enter an authorized email address, public domain name, or public IP address.',
    };
  }

  if (trimmed.includes('@')) {
    const emailRes = await analyzeEmailLocally(trimmed);
    if (!emailRes.validSyntax) {
      return {
        valid: false,
        target: trimmed,
        error: emailRes.syntaxIssues[0] || 'Invalid email syntax.',
      };
    }
    return {
      valid: true,
      target: emailRes.normalizedEmail,
      kind: 'email',
    };
  }

  const ipOrHost = validateIpOrHostInput(trimmed);
  if (!ipOrHost.valid) {
    return {
      valid: false,
      target: trimmed,
      error: ipOrHost.error || 'Enter a valid email address, domain, or public IP.',
    };
  }

  if (ipOrHost.normalizedIp) {
    if (!ipOrHost.isPublic) {
      return {
        valid: false,
        target: ipOrHost.normalizedIp,
        error: 'Private, loopback, or reserved IP addresses cannot have external public exposure records.',
      };
    }
    return {
      valid: true,
      target: ipOrHost.normalizedIp,
      kind: 'ip',
    };
  }

  if (!ipOrHost.isPublic || !ipOrHost.domainHost) {
    return {
      valid: false,
      target: trimmed,
      error: 'Private or internal `.local` / `.internal` hostnames are blocked from external lookups.',
    };
  }

  return {
    valid: true,
    target: ipOrHost.domainHost,
    kind: 'domain',
  };
}

export function computeExposureRiskAndRemediation(params: {
  targetKind: ExposureTargetKind;
  breaches: ExposureBreachRecord[];
  reputationChecks: ExposureReputationCheck[];
  exposedPorts: number[];
  knownCves: string[];
}): {
  riskScore: number;
  riskLevel: ExposureIntelligenceReport['riskLevel'];
  remediationSteps: string[];
} {
  let score = 0;

  for (const breach of params.breaches) {
    if (breach.severity === 'critical') score += 30;
    else if (breach.severity === 'high') score += 20;
    else if (breach.severity === 'medium') score += 10;
    else score += 5;
  }

  for (const chk of params.reputationChecks) {
    if (chk.status === 'flagged') {
      if (chk.category === 'blocklist') score += 25;
      else if (chk.category === 'port-cve-exposure') score += 20;
      else if (chk.category === 'tor-exit') score += 15;
    }
  }

  if (params.knownCves.length > 0) {
    score += Math.min(35, params.knownCves.length * 8);
  }
  const riskyPorts = params.exposedPorts.filter((p) => [21, 22, 23, 25, 445, 3306, 3389, 5432, 6379, 27017].includes(p));
  if (riskyPorts.length > 0) {
    score += Math.min(20, riskyPorts.length * 7);
  }

  const riskScore = Math.max(0, Math.min(100, score));
  const riskLevel: ExposureIntelligenceReport['riskLevel'] =
    riskScore >= 75
      ? 'critical'
      : riskScore >= 50
      ? 'high'
      : riskScore >= 25
      ? 'elevated'
      : riskScore >= 10
      ? 'moderate'
      : 'low';

  const remediationSteps: string[] = [];
  if (params.breaches.length > 0) {
    remediationSteps.push(
      'Rotate any passwords or secrets reused across affected services and adopt a password manager with unique passphrases.'
    );
    remediationSteps.push(
      'Enable phishing-resistant MFA (FIDO2/WebAuthn passkeys or hardware security keys) on primary accounts.'
    );
  }
  if (params.knownCves.length > 0) {
    remediationSteps.push(
      `Patch or verify mitigation status for ${params.knownCves.length} InternetDB-flagged CVE(s): ${params.knownCves.slice(0, 6).join(', ')}.`
    );
  }
  if (riskyPorts.length > 0) {
    remediationSteps.push(
      `Review firewall ingress rules for exposed administrative/database ports (${riskyPorts.join(', ')}) and restrict via VPN or allowlists.`
    );
  }
  if (params.reputationChecks.some((c) => c.category === 'blocklist' && c.status === 'flagged')) {
    remediationSteps.push(
      'Investigate outbound mail/host abuse reports, audit SMTP relay authentication, and request DNSBL delisting after remediation.'
    );
  }
  if (remediationSteps.length === 0) {
    remediationSteps.push(
      'No public breach catalog hits, blocklist flags, or unpatched InternetDB CVEs detected in passive sources—continue periodic monitoring.'
    );
  }

  return { riskScore, riskLevel, remediationSteps };
}

function escapeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildExposureIntelCsv(report: ExposureIntelligenceReport): string {
  const rows: string[][] = [
    ['Section', 'Item', 'SeverityOrStatus', 'Detail'],
    ['Summary', report.target, report.riskLevel, `Risk Score ${report.riskScore}/100 (${report.targetKind})`],
  ];

  for (const b of report.breaches) {
    rows.push([
      'Breach',
      `${b.title} (${b.domain || b.name})`,
      b.severity,
      `Date: ${b.breachDate}; Data classes: ${b.dataClasses.join(', ')}`,
    ]);
  }
  for (const c of report.reputationChecks) {
    rows.push(['Reputation', c.source, c.status, c.detail]);
  }
  if (report.exposedPorts.length > 0 || report.knownCves.length > 0) {
    rows.push([
      'AttackSurface',
      report.resolvedIp || report.target,
      report.knownCves.length > 0 ? 'flagged' : 'info',
      `Ports: ${report.exposedPorts.join(', ') || 'none'}; CVEs: ${report.knownCves.join(', ') || 'none'}`,
    ]);
  }

  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}

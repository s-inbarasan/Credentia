import { auditSpfRecord, gradeDmarcRecord } from './emailAuth.ts';

export interface EmailAuthFinding {
  id: string;
  severity: 'pass' | 'warn' | 'fail' | 'info';
  title: string;
  detail: string;
}

export interface EmailLocalAnalysis {
  validSyntax: boolean;
  normalizedEmail: string;
  localPart: string;
  domain: string;
  isDisposable: boolean;
  disposableListSize: number;
  isFreeProvider: boolean;
  isRoleAccount: boolean;
  hasPlusAddressing: boolean;
  isIdnOrPunycode: boolean;
  typoSuggestion: string | null;
  syntaxIssues: string[];
}

export interface EmailMxRecord {
  exchange: string;
  priority: number;
  providerGuess: string | null;
}

export interface EmailDkimSelectorProbe {
  selector: string;
  fqdn: string;
  found: boolean;
  record?: string;
  keyType?: string;
}

export interface EmailDnsblFinding {
  zone: string;
  listed: boolean;
  detail: string;
}

export interface EmailBreachMatch {
  name: string;
  title: string;
  domain: string;
  breachDate: string;
  pwnCount?: number;
  dataClasses: string[];
  isVerified: boolean;
  isSensitive?: boolean;
  source: 'hibp-domain-catalog' | 'xposedornot-public';
}

export interface EmailIntelligenceReport {
  email: string;
  local: EmailLocalAnalysis;
  mx: EmailMxRecord[];
  mailProvider: string;
  spf: {
    record: string | null;
    present: boolean;
    findings: EmailAuthFinding[];
  };
  dmarc: {
    record: string | null;
    present: boolean;
    policy: string;
    score: number;
    findings: EmailAuthFinding[];
  };
  dkim: {
    queriedSelectors: string[];
    matchedSelectors: EmailDkimSelectorProbe[];
  };
  mtaSts: {
    txtPresent: boolean;
    txtRecord: string | null;
    tlsRptPresent: boolean;
    tlsRptRecord: string | null;
    bimiPresent: boolean;
    bimiRecord: string | null;
  };
  domainRdap: {
    registrar?: string;
    registrationDate?: string;
    expirationDate?: string;
    status?: string[];
    queriedUrl?: string;
  } | null;
  reputation: {
    riskLevel: 'low' | 'moderate' | 'elevated' | 'high';
    dnsbl: EmailDnsblFinding[];
    authPostureScore: number;
    authGrade: string;
    summary: string[];
  };
  breaches: {
    domainCatalogMatches: EmailBreachMatch[];
    externalEmailCheckRequested: boolean;
    externalEmailBreaches: EmailBreachMatch[];
    externalEmailSourceNote: string;
  };
  disclosures: string[];
  executedVia: 'local-engine' | 'stateless-proxy';
  checkedAt: string;
}

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'ymail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'aol.com',
  'zoho.com',
  'gmx.com',
  'gmx.net',
  'mail.com',
  'fastmail.com',
  'tutanota.com',
  'tuta.io',
  'yandex.com',
  'yandex.ru',
]);

const ROLE_LOCAL_PARTS = new Set([
  'abuse',
  'admin',
  'administrator',
  'billing',
  'contact',
  'compliance',
  'devnull',
  'dns',
  'hello',
  'help',
  'hostmaster',
  'hr',
  'info',
  'jobs',
  'legal',
  'marketing',
  'noc',
  'noreply',
  'no-reply',
  'postmaster',
  'privacy',
  'sales',
  'security',
  'support',
  'sysadmin',
  'team',
  'webmaster',
]);

const TYPO_DOMAIN_MAP: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'iclod.com': 'icloud.com',
  'protonmai.com': 'protonmail.com',
};

const STRICT_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

interface MailCheckerModule {
  isValid: (email: string) => boolean;
  blacklist: () => Set<string>;
}

let cachedMailChecker: MailCheckerModule | null = null;

async function getMailChecker(): Promise<MailCheckerModule | null> {
  if (cachedMailChecker) return cachedMailChecker;
  try {
    const mod = (await import('mailchecker')) as unknown as {
      default?: MailCheckerModule;
    } & Partial<MailCheckerModule>;
    const resolved =
      mod.default && typeof mod.default.blacklist === 'function'
        ? mod.default
        : typeof mod.blacklist === 'function'
        ? (mod as MailCheckerModule)
        : null;
    cachedMailChecker = resolved;
    return resolved;
  } catch {
    return null;
  }
}

export async function analyzeEmailLocally(rawEmail: string): Promise<EmailLocalAnalysis> {
  const trimmed = rawEmail.trim();
  const syntaxIssues: string[] = [];

  if (!trimmed) {
    return {
      validSyntax: false,
      normalizedEmail: '',
      localPart: '',
      domain: '',
      isDisposable: false,
      disposableListSize: 0,
      isFreeProvider: false,
      isRoleAccount: false,
      hasPlusAddressing: false,
      isIdnOrPunycode: false,
      typoSuggestion: null,
      syntaxIssues: ['Enter an email address (e.g., security@example.com).'],
    };
  }

  if (trimmed.length > 254) {
    syntaxIssues.push('Address exceeds RFC 5321 254-character maximum length.');
  }
  if (/\s/.test(trimmed)) {
    syntaxIssues.push('Email addresses cannot contain whitespace.');
  }

  const atParts = trimmed.split('@');
  if (atParts.length !== 2) {
    syntaxIssues.push('Address must contain exactly one "@" separator.');
  }

  const localPart = atParts[0] || '';
  const domain = (atParts[1] || '').toLowerCase().replace(/\.+$/, '');
  const normalizedEmail = domain ? `${localPart}@${domain}` : trimmed.toLowerCase();

  if (localPart.length === 0) {
    syntaxIssues.push('Local-part before "@" is empty.');
  } else if (localPart.length > 64) {
    syntaxIssues.push('Local-part exceeds 64 octets.');
  } else if (localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) {
    syntaxIssues.push('Local-part cannot start/end with "." or contain consecutive dots.');
  }

  if (!domain || !domain.includes('.')) {
    syntaxIssues.push('Domain must include a valid hostname and top-level label.');
  }

  const tld = domain.split('.').pop() || '';
  if (tld && tld.length < 2) {
    syntaxIssues.push('Top-level domain must be at least 2 characters.');
  }

  const validSyntax = syntaxIssues.length === 0 && STRICT_EMAIL_REGEX.test(normalizedEmail);
  if (!validSyntax && syntaxIssues.length === 0) {
    syntaxIssues.push('Email address does not match RFC 5322 syntax rules.');
  }

  const mc = await getMailChecker();
  let isDisposable = false;
  let disposableListSize = 0;
  if (mc) {
    const blacklistSet = mc.blacklist();
    disposableListSize = blacklistSet.size;
    if (domain) {
      let probeDomain = domain;
      while (probeDomain) {
        if (blacklistSet.has(probeDomain)) {
          isDisposable = true;
          break;
        }
        const dotIdx = probeDomain.indexOf('.');
        if (dotIdx === -1) break;
        probeDomain = probeDomain.slice(dotIdx + 1);
      }
    }
  }

  const baseLocal = localPart.split('+')[0].toLowerCase();
  const typoHost = TYPO_DOMAIN_MAP[domain] || null;
  const typoSuggestion = typoHost ? `${localPart}@${typoHost}` : null;

  return {
    validSyntax,
    normalizedEmail,
    localPart,
    domain,
    isDisposable,
    disposableListSize,
    isFreeProvider: FREE_WEBMAIL_DOMAINS.has(domain),
    isRoleAccount: ROLE_LOCAL_PARTS.has(baseLocal),
    hasPlusAddressing: localPart.includes('+'),
    isIdnOrPunycode: domain.includes('xn--') || /[^\x00-\x7F]/.test(trimmed),
    typoSuggestion,
    syntaxIssues,
  };
}

export function inferMailProviderFromMx(mxHost: string): string | null {
  const h = mxHost.toLowerCase();
  if (h.includes('google.com') || h.includes('googlemail.com') || h.includes('smtp.goog')) {
    return 'Google Workspace / Gmail';
  }
  if (h.includes('outlook.com') || h.includes('protection.outlook.com')) {
    return 'Microsoft 365 / Exchange Online';
  }
  if (h.includes('protonmail.ch') || h.includes('proton.ch')) {
    return 'Proton Mail';
  }
  if (h.includes('fastmail.com') || h.includes('messagingengine.com')) {
    return 'Fastmail';
  }
  if (h.includes('icloud.com') || h.includes('mail.me.com')) {
    return 'Apple iCloud Mail';
  }
  if (h.includes('zoho.com') || h.includes('zohomail')) {
    return 'Zoho Mail';
  }
  if (h.includes('mimecast.com')) return 'Mimecast Email Security';
  if (h.includes('pphosted.com') || h.includes('proofpoint.com')) return 'Proofpoint Gateway';
  if (h.includes('barracudanetworks.com')) return 'Barracuda Email Gateway';
  if (h.includes('mx.cloudflare.net')) return 'Cloudflare Email Routing';
  if (h.includes('amazonses.com')) return 'Amazon SES';
  if (h.includes('sendgrid.net')) return 'Twilio SendGrid';
  if (h.includes('mailgun.org')) return 'Mailgun';
  if (h.includes('yahoodns.net')) return 'Yahoo Mail';
  return null;
}

export function evaluateEmailAuthPosture(params: {
  mxCount: number;
  spfRecord: string | null;
  dmarcRecord: string | null;
  dkimFoundCount: number;
  mtaStsPresent: boolean;
  isDisposable: boolean;
  dnsblListedCount: number;
}): {
  spfFindings: EmailAuthFinding[];
  dmarcScore: number;
  dmarcPolicy: string;
  dmarcFindings: EmailAuthFinding[];
  authPostureScore: number;
  authGrade: string;
  riskLevel: 'low' | 'moderate' | 'elevated' | 'high';
  summary: string[];
} {
  let spfFindings: EmailAuthFinding[];
  if (params.spfRecord) {
    const audited = auditSpfRecord(params.spfRecord);
    spfFindings = audited.issues.map((issue, idx) => ({
      id: `spf-${idx}`,
      severity:
        issue.severity === 'critical' || issue.severity === 'high'
          ? 'fail'
          : issue.severity === 'medium'
          ? 'warn'
          : 'info',
      title: `SPF ${issue.severity.toUpperCase()} (${audited.dnsLookups}/${audited.maxLookups} DNS lookups, policy: ${audited.allPolicy})`,
      detail: issue.message,
    }));
    if (audited.valid && spfFindings.length === 0) {
      spfFindings.push({
        id: 'spf-valid',
        severity: 'pass',
        title: `Valid SPF policy (${audited.allPolicy})`,
        detail: `${audited.dnsLookups}/${audited.maxLookups} DNS lookups evaluated cleanly under RFC 7208.`,
      });
    }
  } else {
    spfFindings = [
      {
        id: 'spf-missing',
        severity: 'fail',
        title: 'Missing SPF TXT record',
        detail: 'No v=spf1 record was published at the apex domain, leaving sender IP authorization open.',
      },
    ];
  }

  let dmarcScore = 0;
  let dmarcPolicy = 'missing';
  let dmarcFindings: EmailAuthFinding[];
  if (params.dmarcRecord) {
    const graded = gradeDmarcRecord(params.dmarcRecord);
    const policyMatch = /\bp\s*=\s*(none|quarantine|reject)\b/i.exec(params.dmarcRecord);
    dmarcPolicy = policyMatch ? policyMatch[1].toLowerCase() : 'invalid';
    const gradeScores: Record<'A' | 'B' | 'C' | 'D' | 'F', number> = {
      A: 100,
      B: 85,
      C: 65,
      D: 40,
      F: 10,
    };
    dmarcScore = gradeScores[graded.grade];
    dmarcFindings = graded.notes.map((note, idx) => ({
      id: `dmarc-${idx}`,
      severity:
        graded.grade === 'A' || graded.grade === 'B'
          ? idx === 0
            ? 'pass'
            : 'info'
          : graded.grade === 'C' || graded.grade === 'D'
          ? 'warn'
          : 'fail',
      title: `DMARC Grade ${graded.grade} (p=${dmarcPolicy})`,
      detail: note,
    }));
  } else {
    dmarcFindings = [
      {
        id: 'dmarc-missing',
        severity: 'fail',
        title: 'Missing DMARC record',
        detail: 'No _dmarc TXT policy found; spoofing alignment is unenforced.',
      },
    ];
  }

  let score = 0;
  if (params.mxCount > 0) score += 20;
  if (params.spfRecord) {
    const hasSpfFail = spfFindings.some((f) => f.severity === 'fail');
    score += hasSpfFail ? 15 : 25;
  }
  score += Math.round((dmarcScore / 100) * 35);
  if (params.dkimFoundCount > 0) score += 15;
  if (params.mtaStsPresent) score += 5;
  if (params.isDisposable) score = Math.max(0, score - 25);
  if (params.dnsblListedCount > 0) score = Math.max(0, score - 30);

  const authPostureScore = Math.max(0, Math.min(100, score));
  const authGrade =
    authPostureScore >= 90
      ? 'A'
      : authPostureScore >= 75
      ? 'B'
      : authPostureScore >= 55
      ? 'C'
      : authPostureScore >= 35
      ? 'D'
      : 'F';

  let riskLevel: 'low' | 'moderate' | 'elevated' | 'high' = 'low';
  if (params.isDisposable || params.dnsblListedCount > 0) {
    riskLevel = 'high';
  } else if (params.mxCount === 0 || (!params.spfRecord && !params.dmarcRecord)) {
    riskLevel = 'elevated';
  } else if (!params.dmarcRecord || dmarcPolicy === 'none') {
    riskLevel = 'moderate';
  }

  const summary: string[] = [];
  if (params.isDisposable) {
    summary.push('Domain matched the maintained mailchecker disposable/throwaway domain catalog.');
  }
  if (params.mxCount === 0) {
    summary.push('Domain publishes no MX mail exchangers (cannot reliably receive inbound SMTP mail).');
  } else {
    summary.push(`${params.mxCount} MX mail exchanger(s) resolved cleanly.`);
  }
  summary.push(
    params.spfRecord ? 'SPF record present.' : 'SPF record missing.'
  );
  summary.push(
    params.dmarcRecord ? `DMARC policy active (p=${dmarcPolicy}).` : 'DMARC policy missing.'
  );
  if (params.dkimFoundCount > 0) {
    summary.push(`Verified ${params.dkimFoundCount} active DKIM selector key(s) in DNS.`);
  } else {
    summary.push('No common DKIM selector keys matched default probes (a custom selector may still exist).');
  }
  if (params.dnsblListedCount > 0) {
    summary.push(`Domain listed on ${params.dnsblListedCount} queried DNS reputation blocklist(s).`);
  }

  return {
    spfFindings,
    dmarcScore,
    dmarcPolicy,
    dmarcFindings,
    authPostureScore,
    authGrade,
    riskLevel,
    summary,
  };
}

function escapeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildEmailIntelCsv(report: EmailIntelligenceReport): string {
  const rows: string[][] = [
    ['Field', 'Value'],
    ['Email', report.email],
    ['Valid Syntax', String(report.local.validSyntax)],
    ['Disposable Domain', String(report.local.isDisposable)],
    ['Free Provider', String(report.local.isFreeProvider)],
    ['Role Account', String(report.local.isRoleAccount)],
    ['Mail Provider', report.mailProvider],
    ['MX Records', report.mx.map((m) => `${m.priority} ${m.exchange}`).join('; ')],
    ['SPF Present', String(report.spf.present)],
    ['SPF Record', report.spf.record || ''],
    ['DMARC Present', String(report.dmarc.present)],
    ['DMARC Policy', report.dmarc.policy],
    ['DMARC Record', report.dmarc.record || ''],
    ['DKIM Selectors Found', report.dkim.matchedSelectors.map((s) => s.selector).join(', ')],
    ['MTA-STS Present', String(report.mtaSts.txtPresent)],
    ['TLS-RPT Present', String(report.mtaSts.tlsRptPresent)],
    ['BIMI Present', String(report.mtaSts.bimiPresent)],
    ['Auth Grade', `${report.reputation.authGrade} (${report.reputation.authPostureScore}/100)`],
    ['Risk Level', report.reputation.riskLevel],
    ['Domain Catalog Breaches', report.breaches.domainCatalogMatches.map((b) => `${b.title} (${b.breachDate})`).join('; ')],
    ['External Email Breaches', report.breaches.externalEmailBreaches.map((b) => `${b.title} (${b.breachDate})`).join('; ')],
    ['Executed Via', report.executedVia],
  ];
  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}

export interface SpfTerm {
  raw: string;
  qualifier: '+' | '-' | '~' | '?';
  mechanism: string;
  value?: string;
  countsAsLookup: boolean;
  note: string;
}

export interface SpfAuditResult {
  valid: boolean;
  dnsLookups: number;
  maxLookups: number;
  allPolicy: string;
  terms: SpfTerm[];
  issues: Array<{ severity: 'critical' | 'high' | 'medium' | 'info'; message: string }>;
}

const LOOKUP_MECHANISMS = new Set(['include', 'a', 'mx', 'ptr', 'exists', 'redirect']);

export function auditSpfRecord(rawRecord: string): SpfAuditResult {
  const trimmed = rawRecord.trim().replace(/^["']|["']$/g, '');
  const issues: SpfAuditResult['issues'] = [];

  if (!/^v=spf1(\s|$)/i.test(trimmed)) {
    return {
      valid: false,
      dnsLookups: 0,
      maxLookups: 10,
      allPolicy: 'missing',
      terms: [],
      issues: [{ severity: 'critical', message: 'Record must begin with "v=spf1" (RFC 7208).' }],
    };
  }

  const tokens = trimmed.split(/\s+/).slice(1);
  const terms: SpfTerm[] = [];
  let dnsLookups = 0;
  let allPolicy = 'missing';
  let seenAll = false;
  let seenRedirect = false;

  for (const tok of tokens) {
    if (!tok) continue;
    let qualifier: SpfTerm['qualifier'] = '+';
    let body = tok;

    if (['+', '-', '~', '?'].includes(tok[0])) {
      qualifier = tok[0] as SpfTerm['qualifier'];
      body = tok.slice(1);
    }

    const colonIdx = body.indexOf(':');
    const eqIdx = body.indexOf('=');
    let mechanism = body.toLowerCase();
    let value: string | undefined;

    if (eqIdx > 0 && (colonIdx === -1 || eqIdx < colonIdx)) {
      mechanism = body.slice(0, eqIdx).toLowerCase();
      value = body.slice(eqIdx + 1);
    } else if (colonIdx > 0) {
      mechanism = body.slice(0, colonIdx).toLowerCase();
      value = body.slice(colonIdx + 1);
    }

    const countsAsLookup = LOOKUP_MECHANISMS.has(mechanism);
    if (countsAsLookup) dnsLookups += 1;

    let note = '';
    if (mechanism === 'all') {
      if (seenAll) {
        issues.push({ severity: 'medium', message: `Duplicate "all" mechanism ("${tok}"). Only the first is evaluated.` });
      }
      seenAll = true;
      allPolicy = `${qualifier}all`;
      if (qualifier === '+') {
        issues.push({
          severity: 'critical',
          message: '"+all" authorizes every IP on the internet to send email as your domain.',
        });
        note = 'Allows all senders globally (unsafe).';
      } else if (qualifier === '?') {
        issues.push({
          severity: 'high',
          message: '"?all" is neutral and provides no anti-spoofing enforcement.',
        });
        note = 'Neutral fallback.';
      } else if (qualifier === '~') {
        issues.push({
          severity: 'info',
          message: '"~all" (SoftFail) is standard during rollout or with DMARC enforcement; prefer "-all" once all senders are confirmed.',
        });
        note = 'SoftFail — mark unauthorized senders as suspicious.';
      } else {
        note = 'HardFail — reject unauthorized senders.';
      }
    } else if (mechanism === 'ptr') {
      issues.push({
        severity: 'high',
        message: 'Deprecated "ptr" mechanism (RFC 7208 §5.5). Slow, unreliable, and discouraged by major receivers.',
      });
      note = 'Deprecated reverse-DNS check (counts as lookup).';
    } else if (mechanism === 'redirect') {
      seenRedirect = true;
      note = 'Redirects evaluation to another domain’s SPF record.';
    } else if (mechanism === 'include') {
      note = `Imports authorized IPs from ${value || '(missing domain)'} (adds 1+ DNS lookups).`;
    } else if (mechanism === 'ip4' || mechanism === 'ip6') {
      note = 'Direct IP/CIDR match (0 DNS lookups).';
    } else if (mechanism === 'mx' || mechanism === 'a') {
      note = `Queries domain ${mechanism.toUpperCase()} records (1 DNS lookup).`;
    } else {
      note = 'SPF modifier/mechanism.';
    }

    if (seenAll && mechanism !== 'all' && mechanism !== 'exp') {
      issues.push({
        severity: 'medium',
        message: `Term "${tok}" appears after "${allPolicy}" and will never be evaluated.`,
      });
    }

    terms.push({ raw: tok, qualifier, mechanism, value, countsAsLookup, note });
  }

  if (seenAll && seenRedirect) {
    issues.push({
      severity: 'medium',
      message: 'Combining "all" and "redirect=" violates RFC 7208; redirect is ignored when "all" matches.',
    });
  }

  if (!seenAll && !seenRedirect) {
    issues.push({
      severity: 'medium',
      message: 'No terminating "all" mechanism found (implicit neutral fallback). Add "~all" or "-all".',
    });
  }

  if (dnsLookups > 10) {
    issues.push({
      severity: 'critical',
      message: `Exceeds RFC 7208 limit: ${dnsLookups} direct DNS-querying terms (maximum 10 across nested includes). Receivers will return PermError.`,
    });
  } else if (dnsLookups >= 8) {
    issues.push({
      severity: 'medium',
      message: `${dnsLookups}/10 direct DNS lookups used. Nested includes may push you over the 10-lookup limit.`,
    });
  }

  return {
    valid: issues.every((i) => i.severity !== 'critical'),
    dnsLookups,
    maxLookups: 10,
    allPolicy,
    terms,
    issues,
  };
}

export interface DmarcConfig {
  policy: 'none' | 'quarantine' | 'reject';
  subdomainPolicy: '' | 'none' | 'quarantine' | 'reject';
  pct: number;
  adkim: 'r' | 's';
  aspf: 'r' | 's';
  rua: string;
  ruf: string;
  fo: '0' | '1' | 'd' | 's';
  ri: string;
}

export function buildDmarcRecord(cfg: DmarcConfig): string {
  const parts: string[] = ['v=DMARC1', `p=${cfg.policy}`];
  if (cfg.subdomainPolicy) parts.push(`sp=${cfg.subdomainPolicy}`);
  if (cfg.pct < 100) parts.push(`pct=${Math.max(0, Math.min(100, Math.round(cfg.pct)))}`);
  if (cfg.adkim === 's') parts.push('adkim=s');
  if (cfg.aspf === 's') parts.push('aspf=s');
  if (cfg.rua.trim()) {
    const cleanRua = cfg.rua
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (s.startsWith('mailto:') ? s : `mailto:${s}`));
    if (cleanRua.length > 0) parts.push(`rua=${cleanRua.join(',')}`);
  }
  if (cfg.ruf.trim()) {
    const cleanRuf = cfg.ruf
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (s.startsWith('mailto:') ? s : `mailto:${s}`));
    if (cleanRuf.length > 0) parts.push(`ruf=${cleanRuf.join(',')}`);
  }
  if (cfg.fo !== '0') parts.push(`fo=${cfg.fo}`);
  if (cfg.ri.trim() && cfg.ri.trim() !== '86400') parts.push(`ri=${cfg.ri.trim()}`);
  return parts.join('; ');
}

export function gradeDmarcRecord(record: string): {
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  notes: string[];
} {
  const notes: string[] = [];
  if (!/^v=DMARC1\s*;/i.test(record.trim())) {
    return { grade: 'F', notes: ['DMARC record must start with "v=DMARC1;".'] };
  }
  const pMatch = record.match(/\bp\s*=\s*(none|quarantine|reject)\b/i);
  const p = pMatch ? pMatch[1].toLowerCase() : '';
  const pctMatch = record.match(/\bpct\s*=\s*(\d+)/i);
  const pct = pctMatch ? Number(pctMatch[1]) : 100;
  const hasRua = /\brua\s*=\s*mailto:/i.test(record);

  let grade: 'A' | 'B' | 'C' | 'D' | 'F' = 'A';
  if (p === 'reject' && pct === 100) {
    grade = hasRua ? 'A' : 'B';
    notes.push('Strongest enforcement policy (p=reject at 100%).');
  } else if (p === 'quarantine') {
    grade = pct === 100 ? 'B' : 'C';
    notes.push(`Quarantine enforcement active (${pct}% of failing mail).`);
  } else if (p === 'none') {
    grade = 'D';
    notes.push('Monitoring mode only (p=none) — spoofing is not blocked.');
  } else {
    grade = 'F';
    notes.push('Missing valid p= policy tag.');
  }

  if (!hasRua) {
    notes.push('Consider adding rua=mailto:dmarc@yourdomain for aggregate failure reports.');
  }
  if (!/\badkim=s\b/i.test(record) || !/\baspf=s\b/i.test(record)) {
    notes.push('Relaxed alignment is active (default). Use adkim=s/aspf=s when subdomains are isolated.');
  }

  return { grade, notes };
}

export function buildMtaStsPolicy(mode: 'testing' | 'enforce', mxHosts: string[], maxAgeDays = 14): string {
  const hosts = mxHosts.map((h) => h.trim()).filter(Boolean);
  return [
    'version: STSv1',
    `mode: ${mode}`,
    ...hosts.map((h) => `mx: ${h}`),
    `max_age: ${Math.max(86400, Math.round(maxAgeDays * 86400))}`,
  ].join('\n');
}

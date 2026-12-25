export interface DnsMxRecord {
  exchange: string;
  priority: number;
}

export interface DnsCaaRecord {
  critical: number;
  tag: string;
  value: string;
}

export interface DnsRecordGroups {
  a: string[];
  aaaa: string[];
  mx: DnsMxRecord[];
  txt: string[];
  caa: DnsCaaRecord[];
  ns: string[];
}

export interface TlsCertInspection {
  connected: boolean;
  ipAddress?: string;
  protocol?: string;
  cipherName?: string;
  cipherStandardName?: string;
  authorized?: boolean;
  authorizationError?: string;
  subjectCN?: string;
  subjectAltNames: string[];
  issuerCN?: string;
  issuerOrg?: string;
  validFrom?: string;
  validTo?: string;
  daysRemaining?: number | null;
  serialNumber?: string;
  fingerprint256?: string;
  error?: string;
}

export interface DnsSslFinding {
  id: string;
  category: 'dns' | 'tls' | 'certificate' | 'email';
  severity: 'pass' | 'info' | 'warn' | 'fail';
  title: string;
  detail: string;
  remediation?: string;
}

export interface DnsSslEvaluation {
  score: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
  findings: DnsSslFinding[];
  snippets: {
    dnsCaa: string;
    nginxTls: string;
    caddyTls: string;
  };
}

export interface DnsSslAuditReport {
  domain: string;
  checkedAt: string;
  ownershipConfirmed: boolean;
  ownershipTxtVerified: boolean | null;
  records: DnsRecordGroups;
  tls: TlsCertInspection;
  evaluation: DnsSslEvaluation;
}

function neutralizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function gradeFromScore(score: number): 'A+' | 'A' | 'B' | 'C' | 'D' | 'F' {
  if (score >= 95) return 'A+';
  if (score >= 85) return 'A';
  if (score >= 72) return 'B';
  if (score >= 58) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}

export function evaluateDnsSslAudit(params: {
  domain: string;
  records: DnsRecordGroups;
  tls: TlsCertInspection;
}): DnsSslEvaluation {
  const { domain, records, tls } = params;
  const findings: DnsSslFinding[] = [];
  let score = 100;

  // 1. Address resolution
  if (records.a.length === 0 && records.aaaa.length === 0) {
    score -= 20;
    findings.push({
      id: 'dns-no-address',
      category: 'dns',
      severity: 'warn',
      title: 'No A or AAAA address records',
      detail: 'Domain did not return IPv4 (A) or IPv6 (AAAA) host records at the apex.',
      remediation: 'Publish at least one A (IPv4) or AAAA (IPv6) record for reachable services.',
    });
  } else {
    findings.push({
      id: 'dns-address-present',
      category: 'dns',
      severity: 'pass',
      title: `Resolved ${records.a.length} IPv4 and ${records.aaaa.length} IPv6 address(es)`,
      detail: records.aaaa.length > 0
        ? 'Dual-stack DNS resolution is configured (A + AAAA).'
        : 'IPv4 (A) records present. Consider adding IPv6 (AAAA) for dual-stack reachability.',
    });
  }

  // 2. Authoritative NS redundancy
  if (records.ns.length >= 2) {
    findings.push({
      id: 'dns-ns-redundant',
      category: 'dns',
      severity: 'pass',
      title: `Redundant authoritative NS (${records.ns.length} nameservers)`,
      detail: records.ns.slice(0, 4).join(', '),
    });
  } else {
    score -= 8;
    findings.push({
      id: 'dns-ns-low',
      category: 'dns',
      severity: 'warn',
      title: `Low nameserver redundancy (${records.ns.length} NS record)`,
      detail: 'RFC 2182 recommends at least two geographically/topologically distinct authoritative nameservers.',
      remediation: 'Configure a secondary authoritative nameserver with your DNS provider.',
    });
  }

  // 3. CAA policy
  if (records.caa.length === 0) {
    score -= 10;
    findings.push({
      id: 'dns-caa-missing',
      category: 'dns',
      severity: 'warn',
      title: 'Missing DNS CAA records (RFC 8659)',
      detail: 'Without a CAA record, any publicly trusted Certificate Authority is allowed to issue certificates for this domain.',
      remediation: `${domain}. 3600 IN CAA 0 issue "letsencrypt.org"`,
    });
  } else {
    const hasIssueDirective = records.caa.some(
      (r) => r.tag.toLowerCase() === 'issue' || r.tag.toLowerCase() === 'issuewild'
    );
    findings.push({
      id: 'dns-caa-present',
      category: 'dns',
      severity: hasIssueDirective ? 'pass' : 'info',
      title: `CAA policy active (${records.caa.length} record${records.caa.length === 1 ? '' : 's'})`,
      detail: records.caa.map((c) => `${c.critical} ${c.tag} "${c.value}"`).join(' | '),
    });
  }

  // 4. TXT / SPF hygiene
  const spfRecords = records.txt.filter((t) => /^v=spf1\b/i.test(t.trim()));
  if (spfRecords.length === 0) {
    findings.push({
      id: 'email-spf-missing',
      category: 'email',
      severity: 'info',
      title: 'No SPF TXT record at domain apex',
      detail: records.mx.length > 0
        ? 'MX records are present, so publishing a restrictive SPF record helps prevent sender spoofing.'
        : 'Add "v=spf1 -all" if this domain does not send email.',
      remediation: records.mx.length > 0 ? `${domain}. TXT "v=spf1 -all"` : `${domain}. TXT "v=spf1 -all"`,
    });
  } else if (spfRecords.length > 1) {
    score -= 8;
    findings.push({
      id: 'email-spf-multiple',
      category: 'email',
      severity: 'fail',
      title: 'Multiple SPF TXT records published',
      detail: 'RFC 7208 invalidates SPF evaluation when more than one v=spf1 record exists at the same name.',
      remediation: 'Merge all authorized mail senders into a single v=spf1 TXT record.',
    });
  } else {
    const spf = spfRecords[0];
    if (/\+all\b/i.test(spf)) {
      score -= 12;
      findings.push({
        id: 'email-spf-plus-all',
        category: 'email',
        severity: 'fail',
        title: 'Permissive SPF "+all" policy detected',
        detail: 'Using +all permits any IP address worldwide to pass SPF for this domain.',
        remediation: spf.replace(/\+all\b/i, '-all'),
      });
    } else {
      findings.push({
        id: 'email-spf-ok',
        category: 'email',
        severity: 'pass',
        title: 'Single SPF TXT policy published',
        detail: spf.length > 140 ? `${spf.slice(0, 140)}…` : spf,
      });
    }
  }

  // 5. TLS connection & protocol check
  if (!tls.connected) {
    score -= 35;
    findings.push({
      id: 'tls-unreachable',
      category: 'tls',
      severity: 'fail',
      title: 'TLS handshake on port 443 failed',
      detail: tls.error || 'Target host did not complete a TLS handshake on TCP port 443.',
      remediation: 'Verify port 443 is reachable publicly and serves a valid TLS 1.2/1.3 certificate chain.',
    });
  } else {
    const proto = tls.protocol || 'Unknown';
    if (proto === 'TLSv1.3') {
      findings.push({
        id: 'tls-protocol-13',
        category: 'tls',
        severity: 'pass',
        title: 'Modern TLSv1.3 negotiated',
        detail: `Cipher suite: ${tls.cipherStandardName || tls.cipherName || 'AEAD'}`,
      });
    } else if (proto === 'TLSv1.2') {
      score -= 4;
      findings.push({
        id: 'tls-protocol-12',
        category: 'tls',
        severity: 'info',
        title: 'TLSv1.2 negotiated (TLS 1.3 recommended)',
        detail: `Cipher suite: ${tls.cipherStandardName || tls.cipherName || 'Unknown'}. Enable TLS 1.3 alongside TLS 1.2 for forward secrecy and lower handshake latency.`,
        remediation: 'ssl_protocols TLSv1.2 TLSv1.3;',
      });
    } else {
      score -= 25;
      findings.push({
        id: 'tls-protocol-legacy',
        category: 'tls',
        severity: 'fail',
        title: `Deprecated TLS protocol negotiated (${proto})`,
        detail: 'TLS 1.0 and 1.1 are deprecated by RFC 8996 and vulnerable to downgrade and padding attacks.',
        remediation: 'Disable TLSv1 and TLSv1.1; enforce TLSv1.2 and TLSv1.3 only.',
      });
    }

    const cipherText = `${tls.cipherName || ''} ${tls.cipherStandardName || ''}`;
    if (/\b(RC4|DES|3DES|MD5|NULL|EXPORT|ANON)\b/i.test(cipherText)) {
      score -= 20;
      findings.push({
        id: 'tls-cipher-weak',
        category: 'tls',
        severity: 'fail',
        title: `Weak cipher suite detected (${tls.cipherStandardName || tls.cipherName})`,
        detail: 'Negotiated cipher uses broken or deprecated cryptography.',
        remediation: 'Prioritize ECDHE + AES-GCM or ChaCha20-Poly1305 AEAD suites.',
      });
    } else if (/\bCBC\b/i.test(cipherText)) {
      score -= 6;
      findings.push({
        id: 'tls-cipher-cbc',
        category: 'tls',
        severity: 'warn',
        title: `Legacy CBC cipher negotiated (${tls.cipherStandardName || tls.cipherName})`,
        detail: 'Prefer AEAD cipher suites (GCM or CHACHA20_POLY1305) over CBC mode.',
      });
    }

    // 6. Certificate chain trust & expiry
    if (tls.authorized) {
      findings.push({
        id: 'cert-trusted',
        category: 'certificate',
        severity: 'pass',
        title: 'Certificate chain verified and hostname matches',
        detail: `Issued by ${tls.issuerOrg || tls.issuerCN || 'Trusted CA'} for ${tls.subjectCN || domain}.`,
      });
    } else {
      score -= 25;
      findings.push({
        id: 'cert-untrusted',
        category: 'certificate',
        severity: 'fail',
        title: 'Certificate trust or hostname verification failed',
        detail: tls.authorizationError || 'Peer certificate failed chain or SAN verification.',
        remediation: 'Serve the full intermediate chain and ensure the domain is listed in Subject Alternative Names (SANs).',
      });
    }

    if (typeof tls.daysRemaining === 'number') {
      if (tls.daysRemaining < 0) {
        score -= 30;
        findings.push({
          id: 'cert-expired',
          category: 'certificate',
          severity: 'fail',
          title: `Certificate expired ${Math.abs(tls.daysRemaining)} day(s) ago`,
          detail: `Expired on ${tls.validTo || 'unknown date'}.`,
          remediation: 'Renew and deploy a valid certificate immediately (ACME / Let’s Encrypt automation recommended).',
        });
      } else if (tls.daysRemaining <= 14) {
        score -= 15;
        findings.push({
          id: 'cert-expiring-urgent',
          category: 'certificate',
          severity: 'warn',
          title: `Certificate expires in ${tls.daysRemaining} day(s)`,
          detail: `Valid until ${tls.validTo || 'unknown'}. Renew urgently to avoid outages.`,
        });
      } else if (tls.daysRemaining <= 30) {
        score -= 5;
        findings.push({
          id: 'cert-expiring-soon',
          category: 'certificate',
          severity: 'warn',
          title: `Certificate expires in ${tls.daysRemaining} day(s)`,
          detail: `Valid until ${tls.validTo || 'unknown'}. Verify automatic renewal is working.`,
        });
      } else {
        findings.push({
          id: 'cert-validity-ok',
          category: 'certificate',
          severity: 'pass',
          title: `Certificate valid (${tls.daysRemaining} days remaining)`,
          detail: `Window: ${tls.validFrom || '?'} → ${tls.validTo || '?'}.`,
        });
      }
    }
  }

  const clampedScore = Math.max(0, Math.min(100, score));
  const dnsCaa = [
    `; Restrict issuance to Let's Encrypt and report incidents`,
    `${domain}. 3600 IN CAA 0 issue "letsencrypt.org"`,
    `${domain}. 3600 IN CAA 0 issuewild ";"`,
    `${domain}. 3600 IN CAA 0 iodef "mailto:security@${domain}"`,
  ].join('\n');

  const nginxTls = [
    `ssl_protocols TLSv1.2 TLSv1.3;`,
    `ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305;`,
    `ssl_prefer_server_ciphers off;`,
    `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;`,
  ].join('\n');

  const caddyTls = [
    `${domain} {`,
    `  tls {`,
    `    protocols tls1.2 tls1.3`,
    `  }`,
    `  header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"`,
    `}`,
  ].join('\n');

  return {
    score: clampedScore,
    grade: gradeFromScore(clampedScore),
    findings,
    snippets: { dnsCaa, nginxTls, caddyTls },
  };
}

export function buildDnsSslCsv(report: DnsSslAuditReport): string {
  const rows: string[][] = [
    ['Section', 'Type_Or_Category', 'Key_Or_Title', 'Value_Or_Detail', 'Severity'],
  ];

  for (const ip of report.records.a) rows.push(['DNS', 'A', report.domain, ip, 'info']);
  for (const ip of report.records.aaaa) rows.push(['DNS', 'AAAA', report.domain, ip, 'info']);
  for (const mx of report.records.mx) rows.push(['DNS', 'MX', `${mx.priority}`, mx.exchange, 'info']);
  for (const ns of report.records.ns) rows.push(['DNS', 'NS', report.domain, ns, 'info']);
  for (const caa of report.records.caa) rows.push(['DNS', 'CAA', `${caa.critical} ${caa.tag}`, caa.value, 'info']);
  for (const txt of report.records.txt) rows.push(['DNS', 'TXT', report.domain, txt, 'info']);

  rows.push([
    'TLS',
    report.tls.protocol || 'N/A',
    report.tls.subjectCN || report.domain,
    `${report.tls.cipherStandardName || report.tls.cipherName || 'N/A'} (Expires: ${report.tls.validTo || 'N/A'})`,
    report.tls.authorized ? 'pass' : 'fail',
  ]);

  for (const finding of report.evaluation.findings) {
    rows.push(['Audit', finding.category, finding.title, finding.detail, finding.severity]);
  }

  return rows.map((row) => row.map(neutralizeCsvCell).join(',')).join('\r\n');
}

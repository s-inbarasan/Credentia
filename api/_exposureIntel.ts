import dns from 'node:dns/promises';
import net from 'node:net';
import {
  isPrivateHost,
  isPrivateIpv4,
  isPrivateIpv6,
} from './_security.ts';
import {
  lookupDomainRdap,
  matchDomainInHibpCatalog,
  queryDomainDnsbl,
  queryXposedOrNotEmailBreaches,
} from './_emailIntel.ts';
import {
  performIpIntelligence,
  queryDnsblZone,
} from './_ipIntel.ts';
import {
  classifyExposureTarget,
  computeExposureRiskAndRemediation,
  normalizeBreachToExposure,
  type ExposureBreachRecord,
  type ExposureIntelligenceReport,
  type ExposureReputationCheck,
  type ExposureTargetKind,
} from '../src/utils/exposureIntelligence.ts';

function createHttpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

export async function performExposureIntelligence(params: {
  target: string;
  targetKind?: ExposureTargetKind;
  authorizationConfirmed: boolean;
  signal?: AbortSignal;
  executionContext?: 'local-engine' | 'stateless-proxy';
}): Promise<ExposureIntelligenceReport> {
  if (params.authorizationConfirmed !== true) {
    throw createHttpError(
      'Confirm target authorization before running public breach exposure and security reputation queries.',
      403
    );
  }

  const classified = await classifyExposureTarget(params.target || '');
  if (!classified.valid || !classified.kind) {
    throw createHttpError(classified.error || 'Enter a valid email address, domain, or public IP.', 400);
  }

  const effectiveKind = params.targetKind || classified.kind;
  const target = classified.target;
  const checkedAt = new Date().toISOString();

  const breaches: ExposureBreachRecord[] = [];
  const reputationChecks: ExposureReputationCheck[] = [];
  const abuseContacts = new Set<string>();
  let resolvedIp: string | null = null;
  let exposedPorts: number[] = [];
  let knownCves: string[] = [];
  let cpes: string[] = [];

  if (effectiveKind === 'email') {
    if (!target.includes('@')) {
      throw createHttpError('Target does not look like an email address.', 400);
    }
    const domain = target.split('@')[1];
    if (isPrivateHost(domain)) {
      throw createHttpError('Internal or private domains are blocked from external lookups.', 403);
    }

    const [xposedRes, hibpMatches, domainDnsbl, domainRdap] = await Promise.all([
      queryXposedOrNotEmailBreaches(target, params.signal),
      matchDomainInHibpCatalog(domain, params.signal),
      queryDomainDnsbl(domain, 'multi.surbl.org'),
      lookupDomainRdap(domain, params.signal),
    ]);

    for (const m of xposedRes.matches) {
      breaches.push(normalizeBreachToExposure(m, 'xposedornot-public'));
    }
    for (const m of hibpMatches) {
      if (!breaches.some((b) => b.name.toLowerCase() === m.name.toLowerCase())) {
        breaches.push(normalizeBreachToExposure(m, 'hibp-public-catalog'));
      }
    }

    reputationChecks.push({
      source: 'XposedOrNot Public v1 Breach Analytics',
      category: 'breach-catalog',
      status: !xposedRes.queried ? 'unavailable' : xposedRes.matches.length > 0 ? 'flagged' : 'clean',
      detail: xposedRes.note,
    });
    reputationChecks.push({
      source: 'Have I Been Pwned Public Breach Catalog (Domain)',
      category: 'breach-catalog',
      status: hibpMatches.length > 0 ? 'flagged' : 'clean',
      detail:
        hibpMatches.length > 0
          ? `${hibpMatches.length} documented public incident(s) reference domain ${domain}.`
          : `No domain-wide incidents listed for ${domain} in public HIBP catalog.`,
    });
    reputationChecks.push({
      source: 'SURBL Domain Reputation',
      category: 'blocklist',
      status: domainDnsbl.listed ? 'flagged' : 'clean',
      detail: domainDnsbl.detail,
    });
    for (const email of domainRdap?.abuseContacts || []) {
      abuseContacts.add(email);
    }
  } else if (effectiveKind === 'domain') {
    if (isPrivateHost(target)) {
      throw createHttpError('Internal or private domains are blocked from external lookups.', 403);
    }

    // Safely resolve public A/AAAA before inspecting IP surface
    const lookupRes = await dns.lookup(target, { all: true, verbatim: true }).catch(() => []);
    for (const rec of lookupRes) {
      if ((rec.family === 4 && isPrivateIpv4(rec.address)) || (rec.family === 6 && isPrivateIpv6(rec.address))) {
        throw createHttpError('Target domain resolves to a restricted internal IP address.', 403);
      }
    }
    resolvedIp =
      lookupRes.find((r) => net.isIPv4(r.address))?.address ||
      lookupRes[0]?.address ||
      null;

    const [hibpMatches, domainDnsbl, domainRdap, ipIntel] = await Promise.all([
      matchDomainInHibpCatalog(target, params.signal),
      queryDomainDnsbl(target, 'multi.surbl.org'),
      lookupDomainRdap(target, params.signal),
      resolvedIp
        ? performIpIntelligence({
            query: resolvedIp,
            signal: params.signal,
            executionContext: params.executionContext,
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    for (const m of hibpMatches) {
      breaches.push(normalizeBreachToExposure(m, 'hibp-public-catalog'));
    }

    reputationChecks.push({
      source: 'Have I Been Pwned Public Breach Catalog',
      category: 'breach-catalog',
      status: hibpMatches.length > 0 ? 'flagged' : 'clean',
      detail:
        hibpMatches.length > 0
          ? `${hibpMatches.length} historical public incident(s) documented for ${target}.`
          : `No public HIBP catalog incidents listed for ${target}.`,
    });
    reputationChecks.push({
      source: 'SURBL Domain Reputation',
      category: 'blocklist',
      status: domainDnsbl.listed ? 'flagged' : 'clean',
      detail: domainDnsbl.detail,
    });

    for (const email of domainRdap?.abuseContacts || []) {
      abuseContacts.add(email);
    }

    if (ipIntel) {
      exposedPorts = ipIntel.internetDb?.ports || [];
      knownCves = ipIntel.internetDb?.vulns || [];
      cpes = ipIntel.internetDb?.cpes || [];
      for (const email of ipIntel.rdap?.abuseEmails || []) {
        abuseContacts.add(email);
      }
      reputationChecks.push({
        source: `Shodan InternetDB (${resolvedIp})`,
        category: 'port-cve-exposure',
        status: !ipIntel.internetDb
          ? 'unavailable'
          : knownCves.length > 0
          ? 'flagged'
          : 'info',
        detail: !ipIntel.internetDb
          ? `No InternetDB surface record indexed for ${resolvedIp}.`
          : `${exposedPorts.length} open port(s), ${knownCves.length} candidate CVE(s).`,
      });
      for (const f of ipIntel.reputation.findings) {
        if (f.source.includes('Shodan')) continue;
        reputationChecks.push({
          source: f.source,
          category: f.source.includes('Tor') ? 'tor-exit' : 'blocklist',
          status: f.status === 'listed' ? 'flagged' : f.status,
          detail: f.detail,
        });
      }
    }
  } else {
    // Public IP mode
    const ipIntel = await performIpIntelligence({
      query: target,
      signal: params.signal,
      executionContext: params.executionContext,
    });
    resolvedIp = ipIntel.ip;
    exposedPorts = ipIntel.internetDb?.ports || [];
    knownCves = ipIntel.internetDb?.vulns || [];
    cpes = ipIntel.internetDb?.cpes || [];

    for (const email of ipIntel.rdap?.abuseEmails || []) {
      abuseContacts.add(email);
    }

    const extraSpamhausCheck = await queryDnsblZone(ipIntel.ip, 'bl.spamcop.net');
    reputationChecks.push({
      source: 'Shodan InternetDB (Ports & Candidate CVEs)',
      category: 'port-cve-exposure',
      status: !ipIntel.internetDb ? 'unavailable' : knownCves.length > 0 ? 'flagged' : 'info',
      detail: !ipIntel.internetDb
        ? 'No host record indexed in Shodan InternetDB.'
        : `Open ports: ${exposedPorts.join(', ') || 'none'}; Candidate CVEs: ${knownCves.length}.`,
    });

    for (const f of ipIntel.reputation.findings) {
      if (f.source.includes('Shodan')) continue;
      reputationChecks.push({
        source: f.source,
        category: f.source.includes('Tor') ? 'tor-exit' : 'blocklist',
        status: f.status === 'listed' ? 'flagged' : f.status,
        detail: f.detail,
      });
    }

    if (!reputationChecks.some((r) => r.source === extraSpamhausCheck.source)) {
      reputationChecks.push({
        source: extraSpamhausCheck.source,
        category: 'blocklist',
        status: extraSpamhausCheck.status === 'listed' ? 'flagged' : extraSpamhausCheck.status,
        detail: extraSpamhausCheck.detail,
      });
    }
  }

  if (abuseContacts.size > 0) {
    reputationChecks.push({
      source: 'Direct RIR / Registrar RDAP Abuse Contact',
      category: 'abuse-contact',
      status: 'info',
      detail: `Abuse contact(s): ${Array.from(abuseContacts).join(', ')}`,
    });
  }

  const scored = computeExposureRiskAndRemediation({
    targetKind: effectiveKind,
    breaches,
    reputationChecks,
    exposedPorts,
    knownCves,
  });

  return {
    target,
    targetKind: effectiveKind,
    resolvedIp,
    riskScore: scored.riskScore,
    riskLevel: scored.riskLevel,
    breaches,
    reputationChecks,
    exposedPorts,
    knownCves,
    cpes,
    abuseContacts: Array.from(abuseContacts),
    remediationSteps: scored.remediationSteps,
    disclosures: [
      'Authorized defensive check only — restricts lookups to public HIBP catalog, XposedOrNot v1 public breach index, Shodan InternetDB, DNSBLs, Tor DNSEL, and direct RDAP.',
      'No credential cracking, private account login attempts, or non-public scraping is performed.',
    ],
    executedVia: params.executionContext || 'stateless-proxy',
    checkedAt,
  };
}

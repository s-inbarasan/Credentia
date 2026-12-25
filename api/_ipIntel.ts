import dns from 'node:dns/promises';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import {
  isPrivateHost,
  isPrivateIpv4,
  isPrivateIpv6,
} from './_security.ts';
import {
  buildReverseArpaPointer,
  classifyHostingAndVpnSignals,
  validateIpOrHostInput,
  type IpAsnInfo,
  type IpGeolocationInfo,
  type IpIntelligenceReport,
  type IpRdapInfo,
  type IpReputationFinding,
} from '../src/utils/ipIntelligence.ts';

function createHttpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

interface RdapBootstrapCache {
  fetchedAt: number;
  services: Array<[string[], string[]]>;
}

const rdapBootstrapCache: { v4?: RdapBootstrapCache; v6?: RdapBootstrapCache } = {};
const RDAP_CACHE_TTL_MS = 15 * 60_000;

const RIR_FALLBACK_RDAP: Record<string, string> = {
  arin: 'https://rdap.arin.net/registry/',
  ripencc: 'https://rdap.db.ripe.net/',
  ripe: 'https://rdap.db.ripe.net/',
  apnic: 'https://rdap.apnic.net/',
  lacnic: 'https://rdap.lacnic.net/rdap/',
  afrinic: 'https://rdap.afrinic.net/rdap/',
};

function mergeAbortSignals(external?: AbortSignal, timeoutMs = 6000): AbortSignal {
  const timeoutSig = AbortSignal.timeout(timeoutMs);
  if (!external) return timeoutSig;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([external, timeoutSig]);
  }
  return external;
}

async function fetchJsonSafe<T>(url: string, external?: AbortSignal, timeoutMs = 5500): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Credentia-Intelligence-Workbench/2.0',
        Accept: 'application/json, application/rdap+json',
      },
      signal: mergeAbortSignals(external, timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function resolveWithTimeout<T>(fn: () => Promise<T>, timeoutMs = 4000): Promise<T> {
  return await Promise.race([
    fn(),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('DNS lookup timed out')), timeoutMs)),
  ]);
}

function ipPrefixMatchesCidr(ipStr: string, cidrStr: string): boolean {
  try {
    const addr = ipaddr.parse(ipStr);
    const [netAddr, prefixLen] = ipaddr.parseCIDR(cidrStr);
    if (addr.kind() !== netAddr.kind()) return false;
    return addr.match([netAddr, prefixLen]);
  } catch {
    return false;
  }
}

async function findDirectRdapBaseUrl(ip: string, version: 4 | 6, rirHint?: string, external?: AbortSignal): Promise<string> {
  const cacheKey = version === 4 ? 'v4' : 'v6';
  const bootstrapUrl =
    version === 4 ? 'https://data.iana.org/rdap/ipv4.json' : 'https://data.iana.org/rdap/ipv6.json';

  let cache = rdapBootstrapCache[cacheKey];
  if (!cache || Date.now() - cache.fetchedAt > RDAP_CACHE_TTL_MS) {
    const data = await fetchJsonSafe<{ services?: Array<[string[], string[]]> }>(bootstrapUrl, external, 4500);
    if (data?.services && Array.isArray(data.services)) {
      cache = { fetchedAt: Date.now(), services: data.services };
      rdapBootstrapCache[cacheKey] = cache;
    }
  }

  if (cache) {
    for (const [cidrs, urls] of cache.services) {
      if (cidrs.some((cidr) => ipPrefixMatchesCidr(ip, cidr))) {
        const httpsUrl = urls.find((u) => u.startsWith('https://')) || urls[0];
        if (httpsUrl) return httpsUrl.endsWith('/') ? httpsUrl : `${httpsUrl}/`;
      }
    }
  }

  if (rirHint && RIR_FALLBACK_RDAP[rirHint.toLowerCase()]) {
    return RIR_FALLBACK_RDAP[rirHint.toLowerCase()];
  }
  return 'https://rdap.arin.net/registry/';
}

function extractRdapDetails(raw: Record<string, unknown>, queriedUrl: string): IpRdapInfo {
  const events = Array.isArray(raw.events) ? (raw.events as Array<Record<string, unknown>>) : [];
  const regEvent = events.find((e) => e.eventAction === 'registration');
  const chgEvent = events.find((e) => e.eventAction === 'last changed');

  const cidrs = Array.isArray(raw.cidr0_cidrs) ? (raw.cidr0_cidrs as Array<Record<string, unknown>>) : [];
  const cidrLabel = cidrs
    .map((c) => {
      const p = c.v4prefix || c.v6prefix;
      const len = c.length;
      return p && len !== undefined ? `${p}/${len}` : null;
    })
    .filter(Boolean)
    .join(', ');

  const abuseEmails = new Set<string>();
  const entityNames = new Set<string>();

  const walkEntities = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const ent of list) {
      if (!ent || typeof ent !== 'object') continue;
      const obj = ent as Record<string, unknown>;
      const vcard = Array.isArray(obj.vcardArray) ? obj.vcardArray[1] : null;
      if (Array.isArray(vcard)) {
        for (const prop of vcard) {
          if (!Array.isArray(prop) || prop.length < 4) continue;
          const propName = String(prop[0] || '').toLowerCase();
          const val = typeof prop[3] === 'string' ? prop[3].trim() : '';
          if (!val) continue;
          if (propName === 'fn' && entityNames.size < 8) {
            entityNames.add(val);
          } else if (propName === 'email' && val.includes('@') && abuseEmails.size < 6) {
            abuseEmails.add(val);
          }
        }
      }
      if (Array.isArray(obj.entities)) {
        walkEntities(obj.entities);
      }
    }
  };
  walkEntities(raw.entities);

  const start = typeof raw.startAddress === 'string' ? raw.startAddress : '';
  const end = typeof raw.endAddress === 'string' ? raw.endAddress : '';

  return {
    queriedUrl,
    handle: typeof raw.handle === 'string' ? raw.handle : undefined,
    name: typeof raw.name === 'string' ? raw.name : undefined,
    type: typeof raw.type === 'string' ? raw.type : undefined,
    cidr: cidrLabel || (start && end ? `${start} - ${end}` : undefined),
    country: typeof raw.country === 'string' ? raw.country : undefined,
    status: Array.isArray(raw.status) ? raw.status.map(String) : undefined,
    registrationDate: typeof regEvent?.eventDate === 'string' ? regEvent.eventDate : undefined,
    lastChangedDate: typeof chgEvent?.eventDate === 'string' ? chgEvent.eventDate : undefined,
    abuseEmails: Array.from(abuseEmails),
    entityNames: Array.from(entityNames),
  };
}

async function queryTeamCymruAsn(ip: string, version: 4 | 6): Promise<IpAsnInfo | null> {
  try {
    let originName: string | null = null;
    if (version === 4) {
      const octets = ip.split('.');
      if (octets.length !== 4) return null;
      originName = `${octets.reverse().join('.')}.origin.asn.cymru.com`;
    } else {
      const ptr = buildReverseArpaPointer(ip);
      if (!ptr) return null;
      originName = ptr.replace(/\.ip6\.arpa$/, '.origin6.asn.cymru.com');
    }

    const originTxt = await resolveWithTimeout(() => dns.resolveTxt(originName), 3500);
    const first = originTxt[0]?.join('').trim();
    if (!first) return null;

    // Format: "13335 | 1.1.1.0/24 | AU | apnic | 2011-08-11"
    const [rawAsn, bgpPrefix, countryCode, rir, allocatedDate] = first.split('|').map((s) => s.trim());
    const asnNum = rawAsn ? Number(rawAsn.split(/\s+/)[0]) : NaN;
    let orgName: string | undefined;

    if (Number.isFinite(asnNum) && asnNum > 0) {
      const asTxt = await resolveWithTimeout(() => dns.resolveTxt(`AS${asnNum}.asn.cymru.com`), 3000).catch(() => null);
      const asLine = asTxt?.[0]?.join('').trim();
      if (asLine) {
        const parts = asLine.split('|').map((s) => s.trim());
        orgName = parts[4] || undefined;
      }
    }

    return {
      asn: Number.isFinite(asnNum) ? asnNum : null,
      asnLabel: Number.isFinite(asnNum) ? `AS${asnNum}` : undefined,
      bgpPrefix: bgpPrefix || undefined,
      org: orgName,
      rir: rir ? rir.toUpperCase() : undefined,
      allocatedDate: allocatedDate || undefined,
      countryCode: countryCode || undefined,
    };
  } catch {
    return null;
  }
}

async function queryReverseDns(ip: string, ptrName: string | null): Promise<string[]> {
  try {
    const names = await resolveWithTimeout(() => dns.reverse(ip), 3000);
    if (names.length > 0) return names.slice(0, 8);
  } catch {
    // Fallback to CloudFlare DoH PTR
  }
  if (!ptrName) return [];
  const doh = await fetchJsonSafe<{ Answer?: Array<{ data?: string }> }>(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(ptrName)}&type=PTR`,
    undefined,
    3000
  );
  return (doh?.Answer || [])
    .map((a) => (a.data || '').replace(/\.$/, ''))
    .filter(Boolean)
    .slice(0, 8);
}

async function queryTorExitNode(ip: string, version: 4 | 6): Promise<{ listed: boolean; checked: boolean }> {
  if (version !== 4) return { listed: false, checked: false };
  const rev = ip.split('.').reverse().join('.');
  try {
    const addrs = await resolveWithTimeout(() => dns.resolve4(`${rev}.dnsel.torproject.org`), 3000);
    return { listed: addrs.includes('127.0.0.2'), checked: true };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return { listed: false, checked: true };
    }
    return { listed: false, checked: false };
  }
}

export async function queryDnsblZone(ip: string, zone: string): Promise<IpReputationFinding> {
  if (!net.isIPv4(ip)) {
    return { source: zone, status: 'unavailable', detail: 'DNSBL lookup applies to public IPv4 addresses only.' };
  }
  const rev = ip.split('.').reverse().join('.');
  try {
    const records = await resolveWithTimeout(() => dns.resolve4(`${rev}.${zone}`), 2800);
    const validHits = records.filter((r) => r.startsWith('127.0.0.'));
    if (validHits.length > 0) {
      return {
        source: zone,
        status: 'listed',
        detail: `Listed in ${zone} (return code ${validHits.join(', ')})`,
      };
    }
    return {
      source: zone,
      status: 'unavailable',
      detail: `Resolver returned non-listing policy response (${records.join(', ')}).`,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return { source: zone, status: 'clean', detail: `Not listed in ${zone}.` };
    }
    return { source: zone, status: 'unavailable', detail: `Query timed out or refused (${code || 'error'}).` };
  }
}

export async function performIpIntelligence(params: {
  query: string;
  signal?: AbortSignal;
  executionContext?: 'local-engine' | 'stateless-proxy';
}): Promise<IpIntelligenceReport> {
  const checkedAt = new Date().toISOString();
  const validated = validateIpOrHostInput(params.query || '');
  if (!validated.valid) {
    throw createHttpError(validated.error || 'Enter a valid IPv4, IPv6, or hostname.', 400);
  }

  let resolvedIp = validated.normalizedIp || '';
  let resolvedFromDomain: string | null = null;
  let resolvedAddresses: string[] = [];

  if (validated.domainHost) {
    if (isPrivateHost(validated.domainHost) || !validated.isPublic) {
      throw createHttpError('Resolution of internal, loopback, or private hostnames is prohibited.', 403);
    }

    const [aRes, aaaaRes, lookupRes] = await Promise.allSettled([
      resolveWithTimeout(() => dns.resolve4(validated.domainHost!), 3500),
      resolveWithTimeout(() => dns.resolve6(validated.domainHost!), 3500),
      resolveWithTimeout(() => dns.lookup(validated.domainHost!, { all: true, verbatim: true }), 3500),
    ]);

    const a = aRes.status === 'fulfilled' ? aRes.value : [];
    const aaaa = aaaaRes.status === 'fulfilled' ? aaaaRes.value : [];
    for (const ip of a) {
      if (isPrivateIpv4(ip)) {
        throw createHttpError('Target domain resolves to a restricted private IPv4 address.', 403);
      }
      resolvedAddresses.push(ip);
    }
    for (const ip of aaaa) {
      if (isPrivateIpv6(ip)) {
        throw createHttpError('Target domain resolves to a restricted private IPv6 address.', 403);
      }
      if (!resolvedAddresses.includes(ip)) resolvedAddresses.push(ip);
    }
    if (lookupRes.status === 'fulfilled') {
      for (const rec of lookupRes.value) {
        if ((rec.family === 4 && isPrivateIpv4(rec.address)) || (rec.family === 6 && isPrivateIpv6(rec.address))) {
          throw createHttpError('Target domain resolves to a restricted internal IP address.', 403);
        }
        if (!resolvedAddresses.includes(rec.address)) resolvedAddresses.push(rec.address);
      }
    }

    const preferred = resolvedAddresses.find((addr) => net.isIPv4(addr)) || resolvedAddresses[0];
    if (!preferred) {
      throw createHttpError(`Could not resolve a public A or AAAA address for ${validated.domainHost}.`, 502);
    }
    resolvedIp = preferred;
    resolvedFromDomain = validated.domainHost;
  }

  const parsedCheck = validateIpOrHostInput(resolvedIp);
  const version: 4 | 6 = parsedCheck.kind === 'ipv6' ? 6 : 4;
  const reversePointer = buildReverseArpaPointer(resolvedIp);

  // If IP is non-public (RFC1918, loopback, link-local, ULA, CGNAT, multicast), do NOT query external APIs
  if (!parsedCheck.isPublic) {
    const classification = classifyHostingAndVpnSignals({
      rdnsHostnames: [],
      shodanTags: [],
      isTorExit: false,
      isPublic: false,
    });
    return {
      query: params.query.trim(),
      resolvedFromDomain,
      ip: resolvedIp,
      version,
      range: parsedCheck.range || 'reserved',
      isPublic: false,
      reversePointer,
      reverseDnsHostnames: [],
      geolocation: {},
      asn: { org: 'Reserved / Non-Public Address Space' },
      rdap: null,
      internetDb: null,
      reputation: {
        riskLevel: 'low',
        findings: [
          {
            source: 'RFC Address Space Check',
            status: 'clean',
            detail: `Address belongs to reserved "${parsedCheck.range}" scope—zero external API calls were issued.`,
          },
        ],
      },
      classification,
      disclosures: [
        'Non-public RFC IP addresses are analyzed deterministically offline; no third-party network calls were made.',
      ],
      executedVia: 'local-offline',
      checkedAt,
    };
  }

  // Parallel public lookups for verified public IP
  const [
    ptrHostnames,
    cymruAsn,
    ipwhoRes,
    geojsRes,
    torCheck,
    internetDbRes,
    spamcopDnsbl,
    droneblDnsbl,
  ] = await Promise.all([
    queryReverseDns(resolvedIp, reversePointer),
    queryTeamCymruAsn(resolvedIp, version),
    fetchJsonSafe<{
      success?: boolean;
      country?: string;
      country_code?: string;
      region?: string;
      city?: string;
      postal?: string;
      continent?: string;
      latitude?: number;
      longitude?: number;
      timezone?: { id?: string; utc?: string };
      connection?: { asn?: number; org?: string; isp?: string; domain?: string };
    }>(`https://ipwho.is/${encodeURIComponent(resolvedIp)}`, params.signal, 5500),
    fetchJsonSafe<{
      country?: string;
      country_code?: string;
      region?: string;
      city?: string;
      latitude?: string;
      longitude?: string;
      timezone?: string;
      organization_name?: string;
      asn?: number;
    }>(`https://get.geojs.io/v1/ip/geo/${encodeURIComponent(resolvedIp)}.json`, params.signal, 4500),
    queryTorExitNode(resolvedIp, version),
    fetchJsonSafe<{
      ports?: number[];
      hostnames?: string[];
      cpes?: string[];
      vulns?: string[];
      tags?: string[];
    }>(`https://internetdb.shodan.io/${encodeURIComponent(resolvedIp)}`, params.signal, 4500),
    queryDnsblZone(resolvedIp, 'bl.spamcop.net'),
    queryDnsblZone(resolvedIp, 'dnsbl.dronebl.org'),
  ]);

  // Direct RIR RDAP lookup using Team Cymru RIR hint or IANA bootstrap JSON
  const rdapBase = await findDirectRdapBaseUrl(resolvedIp, version, cymruAsn?.rir, params.signal);
  const rdapUrl = `${rdapBase}ip/${encodeURIComponent(resolvedIp)}`;
  const rawRdap = await fetchJsonSafe<Record<string, unknown>>(rdapUrl, params.signal, 5500);
  const rdap = rawRdap ? extractRdapDetails(rawRdap, rdapUrl) : null;

  const ipwhoOk = ipwhoRes && ipwhoRes.success !== false;
  const geolocation: IpGeolocationInfo = ipwhoOk
    ? {
        country: ipwhoRes.country,
        countryCode: ipwhoRes.country_code,
        region: ipwhoRes.region,
        city: ipwhoRes.city,
        postal: ipwhoRes.postal,
        continent: ipwhoRes.continent,
        latitude: ipwhoRes.latitude,
        longitude: ipwhoRes.longitude,
        timezone: ipwhoRes.timezone?.id,
        utcOffset: ipwhoRes.timezone?.utc,
        provider: 'ipwho.is',
      }
    : geojsRes
    ? {
        country: geojsRes.country,
        countryCode: geojsRes.country_code,
        region: geojsRes.region,
        city: geojsRes.city,
        latitude: geojsRes.latitude ? Number(geojsRes.latitude) : undefined,
        longitude: geojsRes.longitude ? Number(geojsRes.longitude) : undefined,
        timezone: geojsRes.timezone,
        provider: 'get.geojs.io',
      }
    : {};

  const asn: IpAsnInfo = {
    asn: cymruAsn?.asn ?? ipwhoOk ? (cymruAsn?.asn || ipwhoRes?.connection?.asn || geojsRes?.asn || null) : geojsRes?.asn || null,
    asnLabel:
      cymruAsn?.asnLabel ||
      (ipwhoRes?.connection?.asn ? `AS${ipwhoRes.connection.asn}` : geojsRes?.asn ? `AS${geojsRes.asn}` : undefined),
    bgpPrefix: cymruAsn?.bgpPrefix || rdap?.cidr,
    org: ipwhoRes?.connection?.org || cymruAsn?.org || geojsRes?.organization_name || rdap?.name,
    isp: ipwhoRes?.connection?.isp || ipwhoRes?.connection?.org || cymruAsn?.org,
    domain: ipwhoRes?.connection?.domain || undefined,
    rir: cymruAsn?.rir || undefined,
    allocatedDate: cymruAsn?.allocatedDate || rdap?.registrationDate,
    countryCode: cymruAsn?.countryCode || geolocation.countryCode,
  };

  const internetDb = internetDbRes
    ? {
        queried: true,
        ports: Array.isArray(internetDbRes.ports) ? internetDbRes.ports : [],
        hostnames: Array.isArray(internetDbRes.hostnames) ? internetDbRes.hostnames : [],
        cpes: Array.isArray(internetDbRes.cpes) ? internetDbRes.cpes : [],
        vulns: Array.isArray(internetDbRes.vulns) ? internetDbRes.vulns : [],
        tags: Array.isArray(internetDbRes.tags) ? internetDbRes.tags : [],
      }
    : null;

  const shodanTags = internetDb?.tags || [];
  const classification = classifyHostingAndVpnSignals({
    orgText: asn.org,
    ispText: asn.isp,
    rdnsHostnames: ptrHostnames,
    shodanTags,
    isTorExit: torCheck.listed,
    isPublic: true,
  });

  const findings: IpReputationFinding[] = [
    {
      source: 'Tor Project DNSEL (dnsel.torproject.org)',
      status: torCheck.checked ? (torCheck.listed ? 'listed' : 'clean') : 'unavailable',
      detail: !torCheck.checked
        ? 'Tor DNSEL applies to public IPv4 or could not be reached.'
        : torCheck.listed
        ? 'IP appears in the active Tor Project exit-node DNS directory.'
        : 'Not listed as a current Tor exit relay.',
    },
    spamcopDnsbl,
    droneblDnsbl,
    {
      source: 'Shodan InternetDB (internetdb.shodan.io)',
      status: !internetDb
        ? 'unavailable'
        : internetDb.vulns.length > 0 || shodanTags.some((t) => ['compromised', 'malware'].includes(t.toLowerCase()))
        ? 'listed'
        : 'clean',
      detail: !internetDb
        ? 'No public InternetDB host entry indexed for this IP.'
        : `${internetDb.ports.length} open port(s), ${internetDb.vulns.length} candidate CVE(s)${
            internetDb.tags.length > 0 ? `, tags: ${internetDb.tags.join(', ')}` : ''
          }.`,
    },
  ];

  const listedCount = findings.filter((f) => f.status === 'listed').length;
  const vulnCount = internetDb?.vulns.length || 0;
  let riskLevel: IpIntelligenceReport['reputation']['riskLevel'] = 'low';
  if (listedCount >= 2 || (spamcopDnsbl.status === 'listed' && droneblDnsbl.status === 'listed')) {
    riskLevel = 'high';
  } else if (listedCount === 1 || vulnCount > 0) {
    riskLevel = 'elevated';
  } else if (classification.isTorExit || classification.isVpnOrProxyLikely) {
    riskLevel = 'moderate';
  }

  return {
    query: params.query.trim(),
    resolvedFromDomain,
    resolvedAddresses: resolvedAddresses.length > 0 ? resolvedAddresses : undefined,
    ip: resolvedIp,
    version,
    range: parsedCheck.range || 'unicast',
    isPublic: true,
    reversePointer,
    reverseDnsHostnames: ptrHostnames,
    geolocation,
    asn,
    rdap,
    internetDb,
    reputation: {
      riskLevel,
      findings,
    },
    classification,
    disclosures: [
      'No AI/LLM or paid API keys used. Public IPs query ipwho.is / geojs.io (GeoIP), Team Cymru DNS (ASN), direct IANA-bootstrapped RIR RDAP (allocation/abuse), Tor DNSEL, DNSBLs, and Shodan InternetDB.',
      'Your queried IP address is sent to those third-party public registries only when inspecting a public IP.',
    ],
    executedVia: params.executionContext || 'stateless-proxy',
    checkedAt,
  };
}

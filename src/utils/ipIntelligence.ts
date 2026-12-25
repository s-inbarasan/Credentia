import ipaddr from 'ipaddr.js';

export type IpAddressKind = 'ipv4' | 'ipv6' | 'domain-target';

export interface IpLocalValidation {
  valid: boolean;
  input: string;
  normalizedIp?: string;
  kind?: 'ipv4' | 'ipv6';
  domainHost?: string;
  range?: string;
  isPublic?: boolean;
  ipv4Mapped?: string | null;
  reversePointer?: string | null;
  error?: string;
}

export interface IpGeolocationInfo {
  country?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  postal?: string;
  continent?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  utcOffset?: string;
  provider?: string;
}

export interface IpAsnInfo {
  asn?: number | null;
  asnLabel?: string;
  bgpPrefix?: string;
  org?: string;
  isp?: string;
  domain?: string;
  rir?: string;
  allocatedDate?: string;
  countryCode?: string;
}

export interface IpRdapInfo {
  queriedUrl?: string;
  handle?: string;
  name?: string;
  type?: string;
  cidr?: string;
  country?: string;
  status?: string[];
  registrationDate?: string;
  lastChangedDate?: string;
  abuseEmails?: string[];
  entityNames?: string[];
}

export interface IpReputationFinding {
  source: string;
  status: 'listed' | 'clean' | 'unavailable';
  detail: string;
}

export interface IpHostingVpnClassification {
  isHostingOrCloud: boolean;
  isVpnOrProxyLikely: boolean;
  isTorExit: boolean;
  isAnycastOrCdn: boolean;
  confidence: 'confirmed' | 'high' | 'medium' | 'low';
  signals: string[];
  disclaimer: string;
}

export interface IpIntelligenceReport {
  query: string;
  resolvedFromDomain?: string | null;
  resolvedAddresses?: string[];
  ip: string;
  version: 4 | 6;
  range: string;
  isPublic: boolean;
  reversePointer: string | null;
  reverseDnsHostnames: string[];
  geolocation: IpGeolocationInfo;
  asn: IpAsnInfo;
  rdap: IpRdapInfo | null;
  internetDb: {
    queried: boolean;
    ports: number[];
    hostnames: string[];
    cpes: string[];
    vulns: string[];
    tags: string[];
  } | null;
  reputation: {
    riskLevel: 'low' | 'moderate' | 'elevated' | 'high';
    findings: IpReputationFinding[];
  };
  classification: IpHostingVpnClassification;
  disclosures: string[];
  executedVia: 'local-engine' | 'stateless-proxy' | 'local-offline';
  checkedAt: string;
}

const KNOWN_CLOUD_OR_CDN_ASN_KEYWORDS = [
  'amazon',
  'aws',
  'google',
  'microsoft',
  'azure',
  'cloudflare',
  'digitalocean',
  'hetzner',
  'ovh',
  'linode',
  'akamai',
  'vultr',
  'oracle',
  'fastly',
  'scaleway',
  'contabo',
  'leaseweb',
  'choopa',
  'hostinger',
  'ionos',
  'alibaba',
  'tencent',
  'fly.io',
  'vercel',
  'netlify',
  'heroku',
  'datacenter',
  'hosting',
  'server',
  'colocation',
];

const KNOWN_VPN_PROXY_KEYWORDS = [
  'mullvad',
  'nordvpn',
  'proton',
  'expressvpn',
  'surfshark',
  'private internet access',
  'pia ',
  'cyberghost',
  'windscribe',
  'ivpn',
  'tailscale',
  'wireguard',
  'tor exit',
  'tor-exit',
  'relayon',
  'stiftung erneuerbare freiheit',
  'vpn',
  'proxy',
  'socks',
];

const RDNS_HOSTING_PATTERN =
  /(?:ec2-|compute\.amazonaws|googleusercontent|azure|digitalocean|linode|vultr|hetzner|ovh\.|kimsufi|soyoustart|vps|cloud|dedicated|colo)/i;
const RDNS_VPN_TOR_PATTERN = /(?:tor[-.]?exit|vpn|proxy|exit[-.]?node|socks|wireguard)/i;
const RDNS_CDN_ANYCAST_PATTERN = /(?:cloudflare|fastly|cloudfront|akamaiedge|akamai|edgecast|one\.one\.one\.one|dns\.google)/i;

export function buildReverseArpaPointer(rawIp: string): string | null {
  try {
    const parsed = ipaddr.parse(rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0]);
    if (parsed.kind() === 'ipv4') {
      const octets = (parsed as ipaddr.IPv4).octets;
      return `${[...octets].reverse().join('.')}.in-addr.arpa`;
    }
    const hex = parsed
      .toNormalizedString()
      .split(':')
      .map((part) => part.padStart(4, '0'))
      .join('');
    return `${hex.split('').reverse().join('.')}.ip6.arpa`;
  } catch {
    return null;
  }
}

export function validateIpOrHostInput(raw: string): IpLocalValidation {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .replace(/^\[|\]$/g, '');

  if (!cleaned) {
    return { valid: false, input: raw, error: 'Enter an IPv4 address, IPv6 address, or public hostname.' };
  }
  if (cleaned.length > 253) {
    return { valid: false, input: raw, error: 'Input exceeds 253 characters.' };
  }

  // Strip :port on IPv4:port or domain:port inputs carefully (do not strip valid IPv6 colons)
  let candidate = cleaned;
  if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(cleaned)) {
    candidate = cleaned.split(':')[0];
  }

  if (ipaddr.isValid(candidate)) {
    let parsed = ipaddr.parse(candidate);
    let ipv4Mapped: string | null = null;
    if (parsed.kind() === 'ipv6' && (parsed as ipaddr.IPv6).isIPv4MappedAddress()) {
      const mapped = (parsed as ipaddr.IPv6).toIPv4Address();
      ipv4Mapped = mapped.toString();
      parsed = mapped;
    }
    const normalizedIp = parsed.toString();
    const range = parsed.range();
    const isPublic = range === 'unicast';
    return {
      valid: true,
      input: raw.trim(),
      normalizedIp,
      kind: parsed.kind(),
      range,
      isPublic,
      ipv4Mapped,
      reversePointer: buildReverseArpaPointer(normalizedIp),
    };
  }

  const hostOnly = candidate.split(':')[0].toLowerCase().replace(/\.+$/, '');
  if (
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(hostOnly)
  ) {
    return {
      valid: true,
      input: raw.trim(),
      domainHost: hostOnly,
      isPublic: !hostOnly.endsWith('.local') && !hostOnly.endsWith('.localhost') && !hostOnly.endsWith('.internal'),
    };
  }

  return {
    valid: false,
    input: raw,
    error: 'Invalid IPv4, IPv6, or domain hostname (e.g., 1.1.1.1, 2606:4700:4700::1111, or github.com).',
  };
}

export function classifyHostingAndVpnSignals(params: {
  orgText?: string;
  ispText?: string;
  rdnsHostnames: string[];
  shodanTags: string[];
  isTorExit: boolean;
  isPublic: boolean;
}): IpHostingVpnClassification {
  if (!params.isPublic) {
    return {
      isHostingOrCloud: false,
      isVpnOrProxyLikely: false,
      isTorExit: false,
      isAnycastOrCdn: false,
      confidence: 'confirmed',
      signals: ['Non-public / reserved RFC address space — external network attribution not applicable.'],
      disclaimer: 'Private, loopback, link-local, or reserved IP blocks are classified deterministically using RFC definitions.',
    };
  }

  const combinedOrg = `${params.orgText || ''} ${params.ispText || ''}`.toLowerCase();
  const rdnsJoined = params.rdnsHostnames.join(' ').toLowerCase();
  const tagsLower = params.shodanTags.map((t) => t.toLowerCase());
  const signals: string[] = [];

  let isHostingOrCloud = false;
  let isVpnOrProxyLikely = false;
  let isAnycastOrCdn = false;

  if (params.isTorExit || tagsLower.includes('tor')) {
    isVpnOrProxyLikely = true;
    signals.push('Matched official Tor Project exit-node DNS directory (dnsel.torproject.org) or InternetDB tor tag.');
  }

  if (tagsLower.includes('vpn') || tagsLower.includes('proxy')) {
    isVpnOrProxyLikely = true;
    signals.push(`Shodan InternetDB includes tag(s): ${tagsLower.filter((t) => t === 'vpn' || t === 'proxy').join(', ')}.`);
  }

  if (tagsLower.includes('cloud') || tagsLower.includes('cdn') || tagsLower.includes('datacenter')) {
    isHostingOrCloud = true;
    if (tagsLower.includes('cdn')) isAnycastOrCdn = true;
    signals.push(`Shodan InternetDB tags host as infrastructure: ${tagsLower.join(', ')}.`);
  }

  for (const kw of KNOWN_CLOUD_OR_CDN_ASN_KEYWORDS) {
    if (combinedOrg.includes(kw)) {
      isHostingOrCloud = true;
      if (['cloudflare', 'fastly', 'akamai'].includes(kw)) {
        isAnycastOrCdn = true;
      }
      signals.push(`ASN/ISP string matches hosting/cloud/CDN provider keyword "${kw}".`);
      break;
    }
  }

  for (const kw of KNOWN_VPN_PROXY_KEYWORDS) {
    if (combinedOrg.includes(kw)) {
      isVpnOrProxyLikely = true;
      signals.push(`ASN/ISP string matches VPN/relay/proxy operator keyword "${kw.trim()}".`);
      break;
    }
  }

  if (RDNS_HOSTING_PATTERN.test(rdnsJoined)) {
    isHostingOrCloud = true;
    signals.push('Reverse DNS PTR hostname matches cloud/VPS/hosting naming pattern.');
  }
  if (RDNS_VPN_TOR_PATTERN.test(rdnsJoined)) {
    isVpnOrProxyLikely = true;
    signals.push('Reverse DNS PTR hostname indicates VPN, proxy, or exit relay.');
  }
  if (RDNS_CDN_ANYCAST_PATTERN.test(rdnsJoined)) {
    isAnycastOrCdn = true;
    signals.push('Reverse DNS PTR matches Anycast / public resolver / CDN edge.');
  }

  if (signals.length === 0) {
    signals.push('No datacenter, CDN, VPN, or Tor exit indicators matched across ASN, rDNS, and open tags.');
  }

  const confidence: IpHostingVpnClassification['confidence'] = params.isTorExit
    ? 'confirmed'
    : signals.length >= 2
    ? 'high'
    : isHostingOrCloud || isVpnOrProxyLikely || isAnycastOrCdn
    ? 'medium'
    : 'low';

  return {
    isHostingOrCloud,
    isVpnOrProxyLikely,
    isTorExit: params.isTorExit,
    isAnycastOrCdn,
    confidence,
    signals,
    disclaimer:
      'Hosting/VPN/Proxy detection combines live Tor exit DNS, ASN/ISP organization records, PTR hostnames, and Shodan InternetDB tags—commercial residential-proxy tunnels cannot always be detected from public routing alone.',
  };
}

function escapeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildIpIntelCsv(report: IpIntelligenceReport): string {
  const rows: string[][] = [
    ['Field', 'Value'],
    ['Query', report.query],
    ['Resolved IP', report.ip],
    ['IP Version', `IPv${report.version}`],
    ['Range Classification', report.range],
    ['Country', `${report.geolocation.country || ''} (${report.geolocation.countryCode || ''})`.trim()],
    ['Region / City', [report.geolocation.region, report.geolocation.city].filter(Boolean).join(', ')],
    ['Timezone', report.geolocation.timezone || ''],
    ['ASN', report.asn.asn ? `AS${report.asn.asn}` : ''],
    ['AS Org / ISP', [report.asn.org, report.asn.isp].filter(Boolean).join(' / ')],
    ['BGP Prefix', report.asn.bgpPrefix || ''],
    ['RIR', report.asn.rir || ''],
    ['Reverse DNS', report.reverseDnsHostnames.join('; ')],
    ['RDAP Netname', report.rdap?.name || ''],
    ['RDAP Abuse Contact', report.rdap?.abuseEmails?.join('; ') || ''],
    ['Hosting / Cloud', String(report.classification.isHostingOrCloud)],
    ['VPN / Proxy / Tor Likely', String(report.classification.isVpnOrProxyLikely)],
    ['Tor Exit Node', String(report.classification.isTorExit)],
    ['Open Ports (InternetDB)', report.internetDb?.ports.join(', ') || ''],
    ['Known CVEs (InternetDB)', report.internetDb?.vulns.join(', ') || ''],
    ['Reputation Risk', report.reputation.riskLevel],
    ['Executed Via', report.executedVia],
  ];
  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}

export interface Ipv4SubnetInfo {
  input: string;
  ip: string;
  prefix: number;
  network: string;
  broadcast: string;
  netmask: string;
  wildcardMask: string;
  firstUsable: string;
  lastUsable: string;
  totalAddresses: number;
  usableHosts: number;
  scope: string;
  ipBinary: string;
  maskBinary: string;
  networkBinary: string;
}

export interface SubnetSplitEntry {
  cidr: string;
  network: string;
  broadcast: string;
  firstUsable: string;
  lastUsable: string;
  usableHosts: number;
}

export function parseIpv4(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    if (p.length > 1 && p.startsWith('0')) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

export function formatIpv4(intVal: number): string {
  const u = intVal >>> 0;
  return [
    (u >>> 24) & 0xff,
    (u >>> 16) & 0xff,
    (u >>> 8) & 0xff,
    u & 0xff,
  ].join('.');
}

export function formatIpv4Binary(intVal: number): string {
  const u = intVal >>> 0;
  return [24, 16, 8, 0]
    .map((shift) => ((u >>> shift) & 0xff).toString(2).padStart(8, '0'))
    .join('.');
}

export function prefixToMask(prefix: number): number {
  if (prefix <= 0) return 0;
  if (prefix >= 32) return 0xffffffff;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

export function classifyIpv4Scope(ipInt: number): string {
  const a = (ipInt >>> 24) & 0xff;
  const b = (ipInt >>> 16) & 0xff;
  const c = (ipInt >>> 8) & 0xff;

  if (a === 10) return 'Private (RFC 1918)';
  if (a === 172 && b >= 16 && b <= 31) return 'Private (RFC 1918)';
  if (a === 192 && b === 168) return 'Private (RFC 1918)';
  if (a === 127) return 'Loopback (RFC 1122)';
  if (a === 169 && b === 254) return 'Link-Local (RFC 3927)';
  if (a === 100 && b >= 64 && b <= 127) return 'CGNAT / Shared (RFC 6598)';
  if (a === 0) return 'This Network (RFC 1122)';
  if (a === 192 && b === 0 && c === 2) return 'Documentation TEST-NET-1';
  if (a === 198 && b === 51 && c === 100) return 'Documentation TEST-NET-2';
  if (a === 203 && b === 0 && c === 113) return 'Documentation TEST-NET-3';
  if (a === 198 && (b === 18 || b === 19)) return 'Benchmarking (RFC 2544)';
  if (a >= 224 && a <= 239) return 'Multicast (Class D)';
  if (a >= 240) return 'Reserved (Class E)';
  return 'Public Routable';
}

export function calculateIpv4Subnet(cidrInput: string): { info?: Ipv4SubnetInfo; error?: string } {
  const trimmed = cidrInput.trim();
  const match = trimmed.match(/^([0-9.]+)\s*\/\s*(\d{1,2})$/);
  if (!match) {
    return { error: 'Enter a valid IPv4 CIDR block such as 192.168.10.0/24 or 10.0.0.42/28.' };
  }

  const ipInt = parseIpv4(match[1]);
  const prefix = Number(match[2]);
  if (ipInt === null) {
    return { error: 'IPv4 address must contain four decimal octets between 0 and 255 without leading zeros.' };
  }
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    return { error: 'CIDR prefix length must be between /0 and /32.' };
  }

  const maskInt = prefixToMask(prefix);
  const wildcardInt = (~maskInt) >>> 0;
  const networkInt = (ipInt & maskInt) >>> 0;
  const broadcastInt = (networkInt | wildcardInt) >>> 0;
  const totalAddresses = Math.pow(2, 32 - prefix);

  let usableHosts: number;
  let firstUsableInt: number;
  let lastUsableInt: number;

  if (prefix === 32) {
    usableHosts = 1;
    firstUsableInt = networkInt;
    lastUsableInt = networkInt;
  } else if (prefix === 31) {
    // RFC 3021 point-to-point links
    usableHosts = 2;
    firstUsableInt = networkInt;
    lastUsableInt = broadcastInt;
  } else {
    usableHosts = Math.max(0, totalAddresses - 2);
    firstUsableInt = (networkInt + 1) >>> 0;
    lastUsableInt = (broadcastInt - 1) >>> 0;
  }

  return {
    info: {
      input: trimmed,
      ip: formatIpv4(ipInt),
      prefix,
      network: formatIpv4(networkInt),
      broadcast: formatIpv4(broadcastInt),
      netmask: formatIpv4(maskInt),
      wildcardMask: formatIpv4(wildcardInt),
      firstUsable: formatIpv4(firstUsableInt),
      lastUsable: formatIpv4(lastUsableInt),
      totalAddresses,
      usableHosts,
      scope: classifyIpv4Scope(networkInt),
      ipBinary: formatIpv4Binary(ipInt),
      maskBinary: formatIpv4Binary(maskInt),
      networkBinary: formatIpv4Binary(networkInt),
    },
  };
}

export function isIpInIpv4Subnet(ipStr: string, cidrStr: string): boolean | null {
  const ipInt = parseIpv4(ipStr);
  const { info } = calculateIpv4Subnet(cidrStr);
  if (ipInt === null || !info) return null;
  const netInt = parseIpv4(info.network)!;
  const maskInt = prefixToMask(info.prefix);
  return ((ipInt & maskInt) >>> 0) === netInt;
}

export function splitIpv4Subnet(
  info: Ipv4SubnetInfo,
  targetPrefix: number,
  maxEntries = 64
): { entries: SubnetSplitEntry[]; totalSubnets: number; truncated: boolean; error?: string } {
  if (!Number.isInteger(targetPrefix) || targetPrefix <= info.prefix || targetPrefix > 32) {
    return {
      entries: [],
      totalSubnets: 0,
      truncated: false,
      error: `Choose a target prefix between /${info.prefix + 1} and /32.`,
    };
  }

  const totalSubnets = Math.pow(2, targetPrefix - info.prefix);
  const blockSize = Math.pow(2, 32 - targetPrefix);
  const baseNet = parseIpv4(info.network)!;
  const count = Math.min(totalSubnets, maxEntries);
  const entries: SubnetSplitEntry[] = [];

  for (let i = 0; i < count; i++) {
    const net = (baseNet + i * blockSize) >>> 0;
    const bcast = (net + blockSize - 1) >>> 0;
    const first = targetPrefix >= 31 ? net : (net + 1) >>> 0;
    const last = targetPrefix >= 31 ? bcast : (bcast - 1) >>> 0;
    const usable = targetPrefix === 32 ? 1 : targetPrefix === 31 ? 2 : Math.max(0, blockSize - 2);
    entries.push({
      cidr: `${formatIpv4(net)}/${targetPrefix}`,
      network: formatIpv4(net),
      broadcast: formatIpv4(bcast),
      firstUsable: formatIpv4(first),
      lastUsable: formatIpv4(last),
      usableHosts: usable,
    });
  }

  return {
    entries,
    totalSubnets,
    truncated: totalSubnets > maxEntries,
  };
}

export interface Ipv6PrefixSummary {
  normalizedPrefix: number;
  hostBits: number;
  totalAddressesLabel: string;
  slash64SubnetsLabel: string;
  scope: string;
}

export function summarizeIpv6Prefix(input: string): { summary?: Ipv6PrefixSummary; error?: string } {
  const match = input.trim().match(/^([0-9a-fA-F:]+)\s*\/\s*(\d{1,3})$/);
  if (!match) {
    return { error: 'Enter an IPv6 CIDR prefix such as 2001:db8::/32 or fd00::/48.' };
  }
  const addr = match[1].toLowerCase();
  const prefix = Number(match[2]);
  if (!addr.includes(':') || /[^0-9a-f:]/.test(addr) || addr.split('::').length > 2) {
    return { error: 'Invalid IPv6 address syntax.' };
  }
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) {
    return { error: 'IPv6 prefix length must be between /0 and /128.' };
  }

  const hostBits = 128 - prefix;
  const totalAddressesLabel = hostBits <= 52 ? Math.pow(2, hostBits).toLocaleString() : `2^${hostBits}`;
  const slash64SubnetsLabel =
    prefix <= 64
      ? 64 - prefix <= 52
        ? Math.pow(2, 64 - prefix).toLocaleString()
        : `2^${64 - prefix}`
      : 'Sub-/64 (single subnet)';

  let scope = 'Global Unicast / Other';
  if (addr === '::1') scope = 'Loopback';
  else if (addr === '::') scope = 'Unspecified';
  else if (/^f[cd]/.test(addr)) scope = 'Unique Local (RFC 4193)';
  else if (/^fe[89ab]/.test(addr)) scope = 'Link-Local (RFC 4291)';
  else if (addr.startsWith('ff')) scope = 'Multicast';
  else if (addr.startsWith('2001:db8')) scope = 'Documentation (RFC 3849)';

  return {
    summary: {
      normalizedPrefix: prefix,
      hostBits,
      totalAddressesLabel,
      slash64SubnetsLabel,
      scope,
    },
  };
}

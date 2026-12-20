export type IocType =
  | 'ipv4'
  | 'ipv6'
  | 'url'
  | 'domain'
  | 'email'
  | 'md5'
  | 'sha1'
  | 'sha256'
  | 'sha512'
  | 'cve'
  | 'mitre'
  | 'btc';

export interface ExtractedIoc {
  type: IocType;
  value: string;
  defanged: string;
  count: number;
}

export interface IocReport {
  items: ExtractedIoc[];
  counts: Record<IocType, number>;
  totalUnique: number;
}

export function refangText(text: string): string {
  return text
    .replace(/hxxp(s?):\/\//gi, 'http$1://')
    .replace(/hxxp(s?)\[:\]\/\//gi, 'http$1://')
    .replace(/\[\.\]/g, '.')
    .replace(/\(\.\)/g, '.')
    .replace(/\{.\}/g, '.')
    .replace(/\[:\]/g, ':')
    .replace(/\[@\]/g, '@')
    .replace(/\[at\]/gi, '@')
    .replace(/\[dot\]/gi, '.');
}

export function defangValue(value: string, type?: IocType): string {
  if (type === 'md5' || type === 'sha1' || type === 'sha256' || type === 'sha512' || type === 'cve' || type === 'mitre' || type === 'btc') {
    return value;
  }
  return value
    .replace(/^(https?):\/\//i, (_, proto) => `hxxp${proto.length === 5 ? 's' : ''}://`)
    .replace(/@/g, '[@]')
    .replace(/\./g, '[.]');
}

export function defangFreeText(text: string): string {
  const refanged = refangText(text);
  return refanged
    .replace(/\bhttps?:\/\/[^\s"'<>]+/gi, (u) => defangValue(u, 'url'))
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, (e) => defangValue(e, 'email'))
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (ip) => (isValidIpv4(ip) ? defangValue(ip, 'ipv4') : ip));
}

function isValidIpv4(candidate: string): boolean {
  const parts = candidate.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

const EXCLUDED_DOMAIN_EXTS = new Set([
  'js', 'ts', 'tsx', 'jsx', 'css', 'html', 'htm', 'json', 'xml', 'yaml', 'yml',
  'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'pdf', 'txt', 'log', 'md', 'csv',
  'zip', 'tar', 'gz', 'exe', 'dll', 'so', 'py', 'rb', 'go', 'rs', 'java', 'php',
  'sh', 'ps1', 'bat', 'conf', 'ini', 'env', 'sql',
]);

export function extractIocs(rawInput: string): IocReport {
  const normalized = refangText(rawInput);
  const countsMap = new Map<string, { type: IocType; value: string; count: number }>();

  const add = (type: IocType, rawVal: string) => {
    const clean =
      type === 'url'
        ? rawVal.replace(/[),.;'"]+$/, '')
        : type === 'domain' || type === 'email'
          ? rawVal.toLowerCase().replace(/[.,;:]+$/, '')
          : type === 'cve' || type === 'mitre'
            ? rawVal.toUpperCase()
            : type === 'md5' || type === 'sha1' || type === 'sha256' || type === 'sha512'
              ? rawVal.toLowerCase()
              : rawVal;

    const key = `${type}:${clean}`;
    const existing = countsMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      countsMap.set(key, { type, value: clean, count: 1 });
    }
  };

  // URLs
  const urlMatches = normalized.match(/\bhttps?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi) || [];
  urlMatches.forEach((m) => add('url', m));

  // Emails
  const emailMatches = normalized.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g) || [];
  emailMatches.forEach((m) => add('email', m));

  // Hashes (longest first to prevent substring duplication)
  const usedHashRanges: Array<[number, number]> = [];
  const matchHashes = (regex: RegExp, type: IocType) => {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(normalized)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      if (usedHashRanges.some(([s, e]) => start >= s && end <= e)) continue;
      usedHashRanges.push([start, end]);
      add(type, m[0]);
    }
  };
  matchHashes(/\b[a-fA-F0-9]{128}\b/g, 'sha512');
  matchHashes(/\b[a-fA-F0-9]{64}\b/g, 'sha256');
  matchHashes(/\b[a-fA-F0-9]{40}\b/g, 'sha1');
  matchHashes(/\b[a-fA-F0-9]{32}\b/g, 'md5');

  // IPv4
  const ipv4Matches = normalized.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [];
  ipv4Matches.forEach((ip) => {
    if (isValidIpv4(ip)) add('ipv4', ip);
  });

  // IPv6 (strictly requires at least 2 colons and valid hex groups)
  const ipv6Matches: string[] =
    normalized.match(/\b(?:[0-9a-fA-F]{1,4}:){2,7}[0-9a-fA-F]{1,4}\b|\b(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{0,4}\b/g) ||
    [];
  ipv6Matches.forEach((ip6: string) => {
    if (ip6.includes('::') || ip6.split(':').length === 8) {
      add('ipv6', ip6.toLowerCase());
    }
  });

  // CVEs & MITRE ATT&CK
  const cveMatches: string[] = normalized.match(/\bCVE-\d{4}-\d{4,7}\b/gi) || [];
  cveMatches.forEach((c: string) => add('cve', c));

  const mitreMatches: string[] = normalized.match(/\bT\d{4}(?:\.\d{3})?\b/g) || [];
  mitreMatches.forEach((t: string) => add('mitre', t));

  // Bitcoin legacy & bech32
  const btcMatches: string[] =
    normalized.match(/\b(?:[13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[a-z0-9]{25,62})\b/g) || [];
  btcMatches.forEach((b: string) => add('btc', b));

  // Domains (skip filenames and already-captured email domains if desired — keep unique domains)
  const domainMatches: string[] =
    normalized.match(/\b(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,24}\b/g) || [];
  domainMatches.forEach((d: string) => {
    const lower = d.toLowerCase();
    const tld = lower.split('.').pop() || '';
    if (EXCLUDED_DOMAIN_EXTS.has(tld)) return;
    add('domain', lower);
  });

  const counts: Record<IocType, number> = {
    ipv4: 0, ipv6: 0, url: 0, domain: 0, email: 0,
    md5: 0, sha1: 0, sha256: 0, sha512: 0, cve: 0, mitre: 0, btc: 0,
  };

  const items: ExtractedIoc[] = Array.from(countsMap.values())
    .sort((a, b) => a.type.localeCompare(b.type) || b.count - a.count || a.value.localeCompare(b.value))
    .map((entry) => {
      counts[entry.type] += 1;
      return {
        ...entry,
        defanged: defangValue(entry.value, entry.type),
      };
    });

  return { items, counts, totalUnique: items.length };
}

function csvSafeCell(value: string): string {
  const needsPrefix = /^[=+\-@\t\r]/.test(value);
  const safe = needsPrefix ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatIocsCsv(items: ExtractedIoc[]): string {
  const rows = ['type,value,defanged,occurrences'];
  for (const item of items) {
    rows.push(
      [
        csvSafeCell(item.type),
        csvSafeCell(item.value),
        csvSafeCell(item.defanged),
        String(item.count),
      ].join(',')
    );
  }
  return rows.join('\n');
}

export function formatIocsStixBundle(items: ExtractedIoc[]): object {
  const now = new Date().toISOString();
  const objects = items.map((item, idx) => {
    let pattern = '';
    if (item.type === 'ipv4') pattern = `[ipv4-addr:value = '${item.value}']`;
    else if (item.type === 'ipv6') pattern = `[ipv6-addr:value = '${item.value}']`;
    else if (item.type === 'domain') pattern = `[domain-name:value = '${item.value}']`;
    else if (item.type === 'url') pattern = `[url:value = '${item.value.replace(/'/g, "\\'")}']`;
    else if (item.type === 'email') pattern = `[email-addr:value = '${item.value}']`;
    else if (item.type === 'md5') pattern = `[file:hashes.MD5 = '${item.value}']`;
    else if (item.type === 'sha1') pattern = `[file:hashes.'SHA-1' = '${item.value}']`;
    else if (item.type === 'sha256') pattern = `[file:hashes.'SHA-256' = '${item.value}']`;
    else if (item.type === 'sha512') pattern = `[file:hashes.'SHA-512' = '${item.value}']`;
    else pattern = `[x-credentia-ioc:value = '${item.value}']`;

    return {
      type: 'indicator',
      spec_version: '2.1',
      id: `indicator--00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      created: now,
      modified: now,
      name: `${item.type.toUpperCase()}: ${item.defanged}`,
      pattern_type: 'stix',
      pattern,
    };
  });

  return {
    type: 'bundle',
    id: 'bundle--credentia-local-export',
    objects,
  };
}

import dns from 'node:dns/promises';
import {
  isPrivateHost,
  isValidDomainName,
} from './_security.ts';
import {
  analyzeEmailLocally,
  evaluateEmailAuthPosture,
  inferMailProviderFromMx,
  type EmailBreachMatch,
  type EmailDkimSelectorProbe,
  type EmailDnsblFinding,
  type EmailIntelligenceReport,
  type EmailMxRecord,
} from '../src/utils/emailIntelligence.ts';

function createHttpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

interface HibpBreachEntry {
  Name?: string;
  Title?: string;
  Domain?: string;
  BreachDate?: string;
  PwnCount?: number;
  DataClasses?: string[];
  IsVerified?: boolean;
  IsSensitive?: boolean;
}

const hibpCatalogCache: { fetchedAt: number; data: HibpBreachEntry[] | null } = {
  fetchedAt: 0,
  data: null,
};
const dnsRdapBootstrapCache: { fetchedAt: number; services: Array<[string[], string[]]> | null } = {
  fetchedAt: 0,
  services: null,
};
const CATALOG_TTL_MS = 15 * 60_000;

const COMMON_DKIM_SELECTORS = [
  'google',
  'selector1',
  'selector2',
  'k1',
  'default',
  'dkim',
  'mail',
  'protonmail',
  's1',
  's2',
  'mandrill',
  'mxvault',
];

function mergeSignals(external?: AbortSignal, timeoutMs = 6000): AbortSignal {
  const t = AbortSignal.timeout(timeoutMs);
  if (!external) return t;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([external, t]);
  return external;
}

async function resolveWithTimeout<T>(fn: () => Promise<T>, timeoutMs = 4000): Promise<T> {
  return await Promise.race([
    fn(),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), timeoutMs)),
  ]);
}

async function fetchJsonSafe<T>(url: string, external?: AbortSignal, timeoutMs = 6000): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Credentia-Intelligence-Workbench/2.0',
        Accept: 'application/json, application/rdap+json',
      },
      signal: mergeSignals(external, timeoutMs),
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = (await res.json().catch(() => null)) as T | null;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export async function getPublicHibpBreachCatalog(external?: AbortSignal): Promise<HibpBreachEntry[]> {
  if (hibpCatalogCache.data && Date.now() - hibpCatalogCache.fetchedAt < CATALOG_TTL_MS) {
    return hibpCatalogCache.data;
  }
  const res = await fetchJsonSafe<HibpBreachEntry[]>(
    'https://haveibeenpwned.com/api/v3/breaches',
    external,
    7000
  );
  if (res.ok && Array.isArray(res.data)) {
    hibpCatalogCache.data = res.data;
    hibpCatalogCache.fetchedAt = Date.now();
    return res.data;
  }
  return hibpCatalogCache.data || [];
}

export async function matchDomainInHibpCatalog(domain: string, external?: AbortSignal): Promise<EmailBreachMatch[]> {
  const catalog = await getPublicHibpBreachCatalog(external);
  const lower = domain.toLowerCase();
  return catalog
    .filter((entry) => {
      const bDomain = (entry.Domain || '').toLowerCase();
      return bDomain === lower || (bDomain && lower.endsWith(`.${bDomain}`));
    })
    .slice(0, 25)
    .map((entry) => ({
      name: entry.Name || 'Unknown',
      title: entry.Title || entry.Name || 'Breach',
      domain: entry.Domain || domain,
      breachDate: entry.BreachDate || 'Unknown',
      pwnCount: typeof entry.PwnCount === 'number' ? entry.PwnCount : undefined,
      dataClasses: Array.isArray(entry.DataClasses) ? entry.DataClasses : [],
      isVerified: Boolean(entry.IsVerified),
      isSensitive: Boolean(entry.IsSensitive),
      source: 'hibp-domain-catalog' as const,
    }));
}

export async function queryXposedOrNotEmailBreaches(
  email: string,
  external?: AbortSignal
): Promise<{ queried: boolean; matches: EmailBreachMatch[]; note: string }> {
  const url = `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`;
  const res = await fetchJsonSafe<{
    Error?: string;
    ExposedBreaches?: {
      breaches_details?: Array<{
        breach?: string;
        domain?: string;
        xposed_date?: string;
        xposed_records?: number;
        xposed_data?: string;
        verified?: string;
        details?: string;
      }>;
    };
  }>(url, external, 7000);

  if (res.status === 404) {
    return {
      queried: true,
      matches: [],
      note: 'Queried public XposedOrNot v1 API: no documented exposures found for this address.',
    };
  }

  if (!res.ok || !res.data) {
    return {
      queried: false,
      matches: [],
      note: `XposedOrNot public API unavailable (status ${res.status || 'timeout'}). Retry shortly.`,
    };
  }

  if (res.data.Error === 'Not found' || !res.data.ExposedBreaches?.breaches_details) {
    return {
      queried: true,
      matches: [],
      note: 'Queried public XposedOrNot v1 API: zero documented breach records matched.',
    };
  }

  const matches: EmailBreachMatch[] = res.data.ExposedBreaches.breaches_details.slice(0, 40).map((b) => ({
    name: b.breach || 'Incident',
    title: b.breach || 'Incident',
    domain: b.domain || '',
    breachDate: b.xposed_date || 'Unknown',
    pwnCount: typeof b.xposed_records === 'number' ? b.xposed_records : undefined,
    dataClasses: typeof b.xposed_data === 'string'
      ? b.xposed_data.split(';').map((s) => s.trim()).filter(Boolean)
      : [],
    isVerified: String(b.verified || '').toLowerCase() === 'yes',
    source: 'xposedornot-public' as const,
  }));

  return {
    queried: true,
    matches,
    note: `Queried public XposedOrNot v1 API: ${matches.length} documented breach record(s) found.`,
  };
}

export async function lookupDomainRdap(domain: string, external?: AbortSignal): Promise<{
  registrar?: string;
  registrationDate?: string;
  expirationDate?: string;
  status?: string[];
  abuseContacts?: string[];
  queriedUrl?: string;
} | null> {
  if (!dnsRdapBootstrapCache.services || Date.now() - dnsRdapBootstrapCache.fetchedAt > CATALOG_TTL_MS) {
    const res = await fetchJsonSafe<{ services?: Array<[string[], string[]]> }>(
      'https://data.iana.org/rdap/dns.json',
      external,
      4500
    );
    if (res.ok && res.data?.services) {
      dnsRdapBootstrapCache.services = res.data.services;
      dnsRdapBootstrapCache.fetchedAt = Date.now();
    }
  }

  const tld = domain.split('.').pop()?.toLowerCase() || '';
  let baseUrl = 'https://rdap.verisign.com/com/v1/';
  if (dnsRdapBootstrapCache.services && tld) {
    for (const [tlds, urls] of dnsRdapBootstrapCache.services) {
      if (tlds.some((t) => t.toLowerCase() === tld)) {
        const u = urls.find((item) => item.startsWith('https://')) || urls[0];
        if (u) {
          baseUrl = u.endsWith('/') ? u : `${u}/`;
          break;
        }
      }
    }
  }

  const queriedUrl = `${baseUrl}domain/${encodeURIComponent(domain)}`;
  const rawRes = await fetchJsonSafe<Record<string, unknown>>(queriedUrl, external, 5500);
  if (!rawRes.ok || !rawRes.data) return null;

  const events = Array.isArray(rawRes.data.events) ? (rawRes.data.events as Array<Record<string, unknown>>) : [];
  const reg = events.find((e) => e.eventAction === 'registration');
  const exp = events.find((e) => e.eventAction === 'expiration');

  let registrar: string | undefined;
  const abuseContacts = new Set<string>();

  const walk = (entities: unknown) => {
    if (!Array.isArray(entities)) return;
    for (const ent of entities) {
      if (!ent || typeof ent !== 'object') continue;
      const obj = ent as Record<string, unknown>;
      const roles = Array.isArray(obj.roles) ? obj.roles.map(String) : [];
      const vcard = Array.isArray(obj.vcardArray) ? obj.vcardArray[1] : null;
      if (Array.isArray(vcard)) {
        for (const prop of vcard) {
          if (!Array.isArray(prop) || prop.length < 4) continue;
          const k = String(prop[0] || '').toLowerCase();
          const v = typeof prop[3] === 'string' ? prop[3].trim() : '';
          if (k === 'fn' && roles.includes('registrar') && v && !registrar) {
            registrar = v;
          }
          if (k === 'email' && v.includes('@') && abuseContacts.size < 5) {
            abuseContacts.add(v);
          }
        }
      }
      if (Array.isArray(obj.entities)) walk(obj.entities);
    }
  };
  walk(rawRes.data.entities);

  return {
    registrar,
    registrationDate: typeof reg?.eventDate === 'string' ? reg.eventDate : undefined,
    expirationDate: typeof exp?.eventDate === 'string' ? exp.eventDate : undefined,
    status: Array.isArray(rawRes.data.status) ? rawRes.data.status.map(String) : undefined,
    abuseContacts: Array.from(abuseContacts),
    queriedUrl,
  };
}

export async function queryDomainDnsbl(domain: string, zone: string): Promise<EmailDnsblFinding> {
  try {
    const records = await resolveWithTimeout(() => dns.resolve4(`${domain}.${zone}`), 2800);
    // Spamhaus returns 127.255.255.252/.254/.255 when public resolver quota is refused—never mark that listed
    const realHits = records.filter((ip) => ip.startsWith('127.0.') && !ip.startsWith('127.255.'));
    if (realHits.length > 0) {
      return { zone, listed: true, detail: `Domain listed on ${zone} (${realHits.join(', ')}).` };
    }
    return { zone, listed: false, detail: `Public resolver rate/policy response (${records.join(', ')}) — inconclusive.` };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return { zone, listed: false, detail: `Not listed on ${zone}.` };
    }
    return { zone, listed: false, detail: `Lookup skipped or timed out (${code || 'error'}).` };
  }
}

async function resolveTxtJoined(fqdn: string): Promise<string[]> {
  try {
    const rows = await resolveWithTimeout(() => dns.resolveTxt(fqdn), 3500);
    return rows.map((chunks) => chunks.join('')).slice(0, 24);
  } catch {
    return [];
  }
}

export async function performEmailIntelligence(params: {
  email: string;
  customDkimSelector?: string;
  includeExternalEmailBreachCheck?: boolean;
  authorizationConfirmed?: boolean;
  signal?: AbortSignal;
  executionContext?: 'local-engine' | 'stateless-proxy';
}): Promise<EmailIntelligenceReport> {
  const checkedAt = new Date().toISOString();
  const local = await analyzeEmailLocally(params.email || '');
  if (!local.validSyntax || !local.domain) {
    throw createHttpError(local.syntaxIssues[0] || 'Enter a valid email address.', 400);
  }

  if (isPrivateHost(local.domain)) {
    throw createHttpError('Inspection of internal, loopback, or private email domains is prohibited.', 403);
  }
  if (!isValidDomainName(local.domain)) {
    throw createHttpError('Email domain is not a valid public internet domain.', 400);
  }

  if (params.includeExternalEmailBreachCheck && params.authorizationConfirmed !== true) {
    throw createHttpError(
      'External public breach lookup for a specific email address requires checking the authorization confirmation.',
      403
    );
  }

  const customSelector = (params.customDkimSelector || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const selectors = Array.from(
    new Set(customSelector ? [customSelector, ...COMMON_DKIM_SELECTORS] : COMMON_DKIM_SELECTORS)
  ).slice(0, 14);

  const [
    mxRaw,
    apexTxt,
    dmarcTxt,
    mtaStsTxt,
    tlsRptTxt,
    bimiTxt,
    dkimResults,
    rdap,
    surblFinding,
    hibpDomainMatches,
    xposedResult,
  ] = await Promise.all([
    resolveWithTimeout(() => dns.resolveMx(local.domain), 4000).catch(() => []),
    resolveTxtJoined(local.domain),
    resolveTxtJoined(`_dmarc.${local.domain}`),
    resolveTxtJoined(`_mta-sts.${local.domain}`),
    resolveTxtJoined(`_smtp._tls.${local.domain}`),
    resolveTxtJoined(`default._bimi.${local.domain}`),
    Promise.all(
      selectors.map(async (sel): Promise<EmailDkimSelectorProbe> => {
        const fqdn = `${sel}._domainkey.${local.domain}`;
        const txt = await resolveTxtJoined(fqdn);
        const match = txt.find((t) => /v=dkim1|p=/i.test(t));
        if (!match) return { selector: sel, fqdn, found: false };
        const keyTypeMatch = /k=([a-z0-9-]+)/i.exec(match);
        return {
          selector: sel,
          fqdn,
          found: true,
          record: match.slice(0, 260),
          keyType: keyTypeMatch?.[1] || 'rsa',
        };
      })
    ),
    lookupDomainRdap(local.domain, params.signal),
    queryDomainDnsbl(local.domain, 'multi.surbl.org'),
    matchDomainInHibpCatalog(local.domain, params.signal),
    params.includeExternalEmailBreachCheck
      ? queryXposedOrNotEmailBreaches(local.normalizedEmail, params.signal)
      : Promise.resolve({
          queried: false,
          matches: [] as EmailBreachMatch[],
          note: 'Email address kept local—only public domain breach catalog was checked. Enable external email breach check above if authorized.',
        }),
  ]);

  const mx: EmailMxRecord[] = [...mxRaw]
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 16)
    .map((m) => ({
      exchange: m.exchange,
      priority: m.priority,
      providerGuess: inferMailProviderFromMx(m.exchange),
    }));

  const mailProvider =
    mx.find((m) => m.providerGuess)?.providerGuess ||
    (mx.length > 0 ? mx[0].exchange : 'No MX exchangers published');

  const spfRecord = apexTxt.find((t) => t.toLowerCase().startsWith('v=spf1')) || null;
  const dmarcRecord = dmarcTxt.find((t) => t.toLowerCase().startsWith('v=dmarc1')) || null;
  const mtaStsRecord = mtaStsTxt.find((t) => t.toLowerCase().includes('v=stsv1')) || null;
  const tlsRptRecord = tlsRptTxt.find((t) => t.toLowerCase().includes('v=tlsrptv1')) || null;
  const bimiRecord = bimiTxt.find((t) => t.toLowerCase().includes('v=bimi1')) || null;

  const matchedSelectors = dkimResults.filter((s) => s.found);
  const dnsblFindings = [surblFinding];
  const dnsblListedCount = dnsblFindings.filter((f) => f.listed).length;

  const posture = evaluateEmailAuthPosture({
    mxCount: mx.length,
    spfRecord,
    dmarcRecord,
    dkimFoundCount: matchedSelectors.length,
    mtaStsPresent: Boolean(mtaStsRecord),
    isDisposable: local.isDisposable,
    dnsblListedCount,
  });

  return {
    email: local.normalizedEmail,
    local,
    mx,
    mailProvider,
    spf: {
      record: spfRecord,
      present: Boolean(spfRecord),
      findings: posture.spfFindings,
    },
    dmarc: {
      record: dmarcRecord,
      present: Boolean(dmarcRecord),
      policy: posture.dmarcPolicy,
      score: posture.dmarcScore,
      findings: posture.dmarcFindings,
    },
    dkim: {
      queriedSelectors: selectors,
      matchedSelectors,
    },
    mtaSts: {
      txtPresent: Boolean(mtaStsRecord),
      txtRecord: mtaStsRecord,
      tlsRptPresent: Boolean(tlsRptRecord),
      tlsRptRecord,
      bimiPresent: Boolean(bimiRecord),
      bimiRecord,
    },
    domainRdap: rdap
      ? {
          registrar: rdap.registrar,
          registrationDate: rdap.registrationDate,
          expirationDate: rdap.expirationDate,
          status: rdap.status,
          queriedUrl: rdap.queriedUrl,
        }
      : null,
    reputation: {
      riskLevel: posture.riskLevel,
      dnsbl: dnsblFindings,
      authPostureScore: posture.authPostureScore,
      authGrade: posture.authGrade,
      summary: posture.summary,
    },
    breaches: {
      domainCatalogMatches: hibpDomainMatches,
      externalEmailCheckRequested: Boolean(params.includeExternalEmailBreachCheck),
      externalEmailBreaches: xposedResult.matches,
      externalEmailSourceNote: xposedResult.note,
    },
    disclosures: [
      'Syntax, typo checks, and 55,000+ disposable-domain detection (mailchecker) run entirely locally without sending the address anywhere.',
      'DNS lookups query MX, SPF, DMARC, DKIM, MTA-STS, BIMI, and SURBL only against the domain part.',
      params.includeExternalEmailBreachCheck
        ? 'External email breach check sent the normalized address to the free public XposedOrNot v1 API.'
        : 'The full email address was NOT sent to external breach APIs; only public domain-level breaches from HIBP catalog were matched.',
    ],
    executedVia: params.executionContext || 'stateless-proxy',
    checkedAt,
  };
}

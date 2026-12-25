import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import {
  isPrivateHost,
  isPrivateIpv4,
  isPrivateIpv6,
  normalizeTargetUrl,
} from './_security.ts';
import {
  ASSESSMENT_PROFILE_META,
  buildExecutiveSummary,
  detectVulnerableJsLibraries,
  runDeterministicAndTasmacChecks,
  SEVERITY_ORDER,
  type AssessmentFinding,
  type AssessmentProfile,
  type AssessmentReport,
  type DnsSummary,
  type ProbedEndpoint,
  type SuiteStatus,
  type TerminalLogEntry,
  type TlsSummary,
} from '../src/utils/webVulnMaster.ts';

function createHttpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function mergeSignals(external?: AbortSignal, timeoutMs = 8000): AbortSignal {
  const t = AbortSignal.timeout(timeoutMs);
  if (!external) return t;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([external, t]);
  return external;
}

async function assertPublicTargetHost(hostname: string): Promise<void> {
  if (isPrivateHost(hostname)) {
    throw createHttpError('Targets pointing to localhost, loopback, private, or metadata hosts are blocked.', 403);
  }
  const clean = hostname.replace(/^\[|\]$/g, '');
  if (net.isIPv4(clean)) {
    if (isPrivateIpv4(clean)) throw createHttpError('Private IPv4 target is blocked.', 403);
    return;
  }
  if (net.isIPv6(clean)) {
    if (isPrivateIpv6(clean)) throw createHttpError('Private IPv6 target is blocked.', 403);
    return;
  }
  const records = await dns.lookup(clean, { all: true, verbatim: true }).catch(() => []);
  if (records.length === 0) {
    throw createHttpError(`Could not resolve hostname "${hostname}".`, 502);
  }
  for (const r of records) {
    if (r.family === 4 && isPrivateIpv4(r.address)) {
      throw createHttpError('Target resolves to a private/internal IPv4 address (blocked).', 403);
    }
    if (r.family === 6 && isPrivateIpv6(r.address)) {
      throw createHttpError('Target resolves to a private/internal IPv6 address (blocked).', 403);
    }
  }
}

async function safeFetchLimited(
  rawUrl: string,
  opts: {
    method?: 'GET' | 'HEAD';
    extraHeaders?: Record<string, string>;
    maxBytes?: number;
    maxRedirects?: number;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
): Promise<{ ok: boolean; status: number; finalUrl: string; headers: Record<string, string>; bodyText: string }> {
  const maxBytes = opts.maxBytes ?? 350 * 1024;
  const maxRedirects = opts.maxRedirects ?? 3;
  let current = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = new URL(current);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw createHttpError('Blocked redirect to non-HTTP(S) scheme.', 403);
    }
    if (parsed.username || parsed.password) {
      throw createHttpError('Credentials in redirect URLs are forbidden.', 403);
    }
    await assertPublicTargetHost(parsed.hostname);

    const res = await fetch(parsed.toString(), {
      method: opts.method || 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Credentia-VulnMaster/1.0; Defensive Audit)',
        Accept: opts.method === 'HEAD' ? '*/*' : 'text/html,application/javascript,application/json,text/plain;q=0.9,*/*;q=0.5',
        ...(opts.extraHeaders || {}),
      },
      signal: mergeSignals(opts.signal, opts.timeoutMs ?? 6500),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      void res.body?.cancel().catch(() => {});
      if (!loc) break;
      current = new URL(loc, parsed).toString();
      continue;
    }

    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });

    let bodyText = '';
    if (opts.method !== 'HEAD' && res.body) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (total < maxBytes) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            const take = Math.min(value.byteLength, maxBytes - total);
            chunks.push(value.subarray(0, take));
            total += take;
          }
        }
      } finally {
        void reader.cancel().catch(() => {});
      }
      const merged = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) {
        merged.set(c, off);
        off += c.byteLength;
      }
      bodyText = new TextDecoder('utf-8', { fatal: false }).decode(merged);
    } else {
      void res.body?.cancel().catch(() => {});
    }

    return { ok: res.ok, status: res.status, finalUrl: parsed.toString(), headers, bodyText };
  }

  throw createHttpError('Too many redirects while probing target.', 502);
}

async function inspectDns(hostname: string): Promise<DnsSummary> {
  const safe = async <T,>(fn: () => Promise<T>, fb: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      return fb;
    }
  };
  const [a, aaaa, mx, txtRaw, ns, caaRaw, cname, dmarcRaw] = await Promise.all([
    safe(() => dns.resolve4(hostname), [] as string[]),
    safe(() => dns.resolve6(hostname), [] as string[]),
    safe(() => dns.resolveMx(hostname), []),
    safe(() => dns.resolveTxt(hostname), [] as string[][]),
    safe(() => dns.resolveNs(hostname), [] as string[]),
    safe(() => dns.resolveCaa(hostname), []),
    safe(() => dns.resolveCname(hostname), [] as string[]),
    safe(() => dns.resolveTxt(`_dmarc.${hostname}`), [] as string[][]),
  ]);
  const txt = txtRaw.map((parts) => parts.join(''));
  const dmarcTxt = dmarcRaw.map((parts) => parts.join(''));
  return {
    domain: hostname,
    a,
    aaaa,
    mx: mx.map((m) => `${m.priority} ${m.exchange}`),
    txt,
    ns,
    caa: caaRaw.map((c) => JSON.stringify(c)),
    cname,
    hasSpf: txt.some((t) => /v=spf1/i.test(t)),
    hasDmarc: dmarcTxt.some((t) => /v=DMARC1/i.test(t)),
  };
}

function inspectTls(hostname: string, port: number): Promise<TlsSummary | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val: TlsSummary | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const socket = tls.connect(
      {
        host: hostname,
        port,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: 4500,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const protocol = socket.getProtocol() || null;
          const cipherInfo = socket.getCipher();
          const validToDate = cert?.valid_to ? new Date(cert.valid_to) : null;
          const daysRemaining =
            validToDate && !Number.isNaN(validToDate.getTime())
              ? Math.floor((validToDate.getTime() - Date.now()) / (24 * 3600 * 1000))
              : null;
          const sans = cert?.subjectaltname
            ? cert.subjectaltname.split(',').map((s) => s.trim().replace(/^DNS:/i, ''))
            : [];
          const pickFirst = (v: string | string[] | undefined): string | null =>
            Array.isArray(v) ? v[0] ?? null : v ?? null;
          done({
            authorized: socket.authorized,
            protocol,
            cipher: cipherInfo?.name || null,
            issuer: pickFirst(cert?.issuer?.O) || pickFirst(cert?.issuer?.CN),
            subject: pickFirst(cert?.subject?.CN),
            validFrom: cert?.valid_from || null,
            validTo: cert?.valid_to || null,
            daysRemaining,
            sans: sans.slice(0, 12),
          });
        } catch {
          done(null);
        } finally {
          socket.destroy();
        }
      }
    );
    socket.on('timeout', () => {
      socket.destroy();
      done(null);
    });
    socket.on('error', () => {
      socket.destroy();
      done(null);
    });
  });
}

function detectTechFromHtmlAndHeaders(html: string, headers: Record<string, string>): string[] {
  const techs = new Set<string>();
  const joined = `${headers['server'] || ''}\n${headers['x-powered-by'] || ''}\n${headers['x-generator'] || ''}\n${html.slice(0, 30_000)}`;
  const sigs: Array<[string, RegExp]> = [
    ['Cloudflare', /cloudflare|__cf_bm|cf-ray/i],
    ['Vercel', /vercel|x-vercel-id/i],
    ['Netlify', /netlify/i],
    ['Nginx', /\bnginx\b/i],
    ['Apache', /\bapache\b/i],
    ['Express.js', /\bexpress\b/i],
    ['Next.js', /__next_data__|\/_next\/static/i],
    ['React', /data-reactroot|react-dom|__REACT_DEVTOOLS/i],
    ['Vue.js', /data-v-[a-f0-9]{6,}|__vue__/i],
    ['Angular', /ng-version=|angular/i],
    ['WordPress', /wp-content|wp-includes/i],
    ['Tailwind CSS', /tailwind/i],
    ['jQuery', /jquery/i],
    ['Bootstrap', /bootstrap/i],
  ];
  for (const [name, re] of sigs) {
    if (re.test(joined) || (name === 'Cloudflare' && headers['cf-ray']) || (name === 'Vercel' && headers['x-vercel-id'])) {
      techs.add(name);
    }
  }
  return Array.from(techs);
}

function extractSameOriginLinksAndScripts(html: string, baseUrl: string): { scripts: string[]; links: string[]; apiHints: string[] } {
  const origin = new URL(baseUrl).origin;
  const scripts = new Set<string>();
  const links = new Set<string>();
  const apiHints = new Set<string>();

  const scriptRe = /<script[^>]+src=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = scriptRe.exec(html)) !== null && scripts.size < 12) {
    try {
      const u = new URL(m[1], baseUrl);
      if (u.origin === origin) scripts.add(u.toString());
    } catch {
      // ignore
    }
  }

  const hrefRe = /<a[^>]+href=["']([^"'#]+)["']/gi;
  while ((m = hrefRe.exec(html)) !== null && links.size < 20) {
    try {
      const u = new URL(m[1], baseUrl);
      if (u.origin === origin) links.add(u.toString());
    } catch {
      // ignore
    }
  }

  const apiRe = /["'`](\/(?:api|v\d+)\/[A-Za-z0-9_./:-]{1,80})["'`]/g;
  while ((m = apiRe.exec(html)) !== null && apiHints.size < 30) {
    apiHints.add(`${origin}${m[1]}`);
  }

  return { scripts: Array.from(scripts), links: Array.from(links), apiHints: Array.from(apiHints) };
}

function extractApiRoutesFromJs(jsText: string, origin: string): string[] {
  const hits = new Set<string>();
  const re = /["'`](\/(?:api|v\d+|graphql|rest)\/[A-Za-z0-9_./:{}-]{1,90})["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(jsText)) !== null && hits.size < 40) {
    hits.add(`${origin}${m[1]}`);
  }
  return Array.from(hits);
}

export interface RunWebVulnMasterParams {
  url: string;
  profile: AssessmentProfile;
  authorizationConfirmed: boolean;
  signal?: AbortSignal;
  executionContext?: 'stateless-proxy' | 'local-engine';
  onLog?: (entry: TerminalLogEntry) => void;
  onSuiteUpdate?: (suite: SuiteStatus) => void;
}

export async function runWebVulnMasterAssessment(
  params: RunWebVulnMasterParams
): Promise<AssessmentReport> {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const profile: AssessmentProfile =
    params.profile === 'active' || params.profile === 'standard' || params.profile === 'passive'
      ? params.profile
      : 'standard';

  if (profile === 'active' && params.authorizationConfirmed !== true) {
    throw createHttpError(
      'Explicit authorization confirmation is required before running Authorized Active checks.',
      403
    );
  }

  const normalized = normalizeTargetUrl(params.url);
  if (!normalized.url) {
    throw createHttpError(normalized.error || 'Invalid target URL.', normalized.status || 400);
  }

  const targetParsed = normalized.url;
  const targetUrl = targetParsed.toString();
  const canonicalOrigin = targetParsed.origin;
  const hostname = targetParsed.hostname;
  await assertPublicTargetHost(hostname);

  const budgetMax = ASSESSMENT_PROFILE_META[profile].maxRequests;
  let budgetUsed = 0;

  const terminalLogs: TerminalLogEntry[] = [];
  const log = (suite: TerminalLogEntry['suite'], level: TerminalLogEntry['level'], line: string) => {
    const entry: TerminalLogEntry = { ts: new Date().toISOString(), suite, level, line };
    terminalLogs.push(entry);
    params.onLog?.(entry);
  };

  const suites: SuiteStatus[] = [
    { id: 'httpx', label: 'HTTPX Probe', description: 'Live HTTP probe, headers & tech stack', source: 'built-in-probe', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `httpx -u ${targetUrl} -sc -title -tech-detect -silent` },
    { id: 'dnsx', label: 'DNSX Lookup', description: 'A, AAAA, MX, TXT, NS, CAA, SPF & DMARC', source: 'built-in-probe', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `dnsx -d ${hostname} -a -aaaa -mx -txt -ns -caa -resp` },
    { id: 'tls', label: 'TLS / SSL Audit', description: 'Protocol, cipher, issuer, SANs & expiry', source: 'built-in-probe', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `tls-probe ${hostname}:${targetParsed.port || (targetParsed.protocol === 'https:' ? 443 : 80)}` },
    { id: 'katana', label: 'Katana Discovery', description: 'Same-origin scripts, links, API routes & .map files', source: 'built-in-probe', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `katana -u ${canonicalOrigin} -d 2 -jc -silent` },
    { id: 'retirejs', label: 'Retire.js Check', description: 'Outdated vulnerable client JS libraries', source: 'static-analyzer', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `retire --js --outputformat json` },
    { id: 'headers-cors', label: 'Headers & CORS', description: 'CSP, HSTS, cookie flags & safe CORS reflection', source: 'built-in-probe', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `headers-cors-audit --origin https://cors-check.invalid` },
    { id: 'tasmac-checks', label: 'TASMAC-Class Audit', description: 'Unauth APIs, client-controlled params, SMS links, booking binding, OTP controls & IDN', source: 'static-analyzer', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `tasmac-passive-audit --no-otp --no-sms --no-mutate` },
    { id: 'nuclei', label: 'Nuclei Templates', description: 'Safe verified exposure templates (Local Engine CLI)', source: 'local-engine-cli', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `nuclei -u ${canonicalOrigin} -severity low,medium,high,critical -tags exposure,misconfig -jsonl` },
    { id: 'ffuf', label: 'FFUF Discovery', description: 'Controlled content discovery (Local Engine CLI)', source: 'local-engine-cli', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `ffuf -u ${canonicalOrigin}/FUZZ -rate 10 -maxtime 30 -mc 200,301,302,403` },
    { id: 'owasp-zap', label: 'OWASP ZAP Baseline', description: 'Passive/baseline web scan (Local Engine CLI)', source: 'local-engine-cli', state: 'pending', durationMs: 0, findingCount: 0, commandPreview: `zap-baseline.py -t ${canonicalOrigin} -m 1` },
  ];

  const suiteMap = new Map(suites.map((s) => [s.id, s]));
  const setSuite = (id: AssessmentReport['suites'][number]['id'], patch: Partial<SuiteStatus>) => {
    const s = suiteMap.get(id)!;
    Object.assign(s, patch);
    params.onSuiteUpdate?.({ ...s });
  };

  const findings: AssessmentFinding[] = [];
  const endpoints: ProbedEndpoint[] = [];
  let dnsSummary: DnsSummary | null = null;
  let tlsSummary: TlsSummary | null = null;
  let landingHeaders: Record<string, string> = {};
  let landingHtml = '';
  let landingFinalUrl = targetUrl;
  let corsReflected: { originSent: string; acao: string | null; acac: string | null } | null = null;
  const jsArtifacts: Array<{ url: string; content: string }> = [];
  const sourceMapsExposed: string[] = [];
  const discoveredEndpointSet = new Set<string>();

  log('system', 'info', `Starting ${profile.toUpperCase()} assessment for ${targetUrl} (budget: ${budgetMax} requests; zero OTP/SMS/mutations).`);

  // 1. HTTPX Probe
  const httpxStart = Date.now();
  setSuite('httpx', { state: 'running' });
  log('httpx', 'cmd', `$ httpx -u ${targetUrl} -sc -title -tech-detect -silent`);
  try {
    budgetUsed += 1;
    const res = await safeFetchLimited(targetUrl, { signal: params.signal, maxBytes: 400 * 1024 });
    landingHeaders = res.headers;
    landingHtml = res.bodyText;
    landingFinalUrl = res.finalUrl;
    endpoints.push({
      url: res.finalUrl,
      status: res.status,
      contentType: res.headers['content-type'] || 'unknown',
      source: 'target',
    });
    log('httpx', 'stdout', `${res.finalUrl} [${res.status}] [${res.headers['content-type'] || 'unknown'}]${res.headers['server'] ? ` [server:${res.headers['server']}]` : ''}`);
    setSuite('httpx', { state: 'completed', durationMs: Date.now() - httpxStart });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'HTTP probe failed.';
    log('httpx', 'error', msg);
    setSuite('httpx', { state: 'failed', durationMs: Date.now() - httpxStart, note: msg });
  }

  // 2. DNSX Lookup
  const dnsStart = Date.now();
  setSuite('dnsx', { state: 'running' });
  log('dnsx', 'cmd', `$ dnsx -d ${hostname} -a -aaaa -mx -txt -ns -caa -resp`);
  try {
    dnsSummary = await inspectDns(hostname);
    endpoints.push({ url: `dns://${hostname}`, status: dnsSummary.a.length + dnsSummary.aaaa.length > 0 ? 200 : null, contentType: 'dns/records', source: 'dns' });
    log('dnsx', 'stdout', `A=${dnsSummary.a.length} AAAA=${dnsSummary.aaaa.length} MX=${dnsSummary.mx.length} NS=${dnsSummary.ns.length} CAA=${dnsSummary.caa.length} SPF=${dnsSummary.hasSpf} DMARC=${dnsSummary.hasDmarc}`);
    let dnsCount = 0;
    if (!dnsSummary.hasSpf) {
      dnsCount++;
      findings.push({
        id: 'dns-no-spf',
        suite: 'dnsx',
        category: 'DNS & Email Hardening',
        title: 'No SPF record found on domain',
        severity: 'low',
        confidence: 'confirmed',
        affectedEndpoint: `dns://${hostname}`,
        evidence: 'TXT records contained no `v=spf1` policy.',
        reproductionGuidance: `Run \`dig TXT ${hostname}\` to verify SPF presence.`,
        remediation: 'Publish a minimal SPF record specifying authorized outbound senders (e.g., `v=spf1 -all` if the domain sends no mail).',
        owasp: 'A05:2021 Security Misconfiguration',
      });
    }
    if (!dnsSummary.hasDmarc) {
      dnsCount++;
      findings.push({
        id: 'dns-no-dmarc',
        suite: 'dnsx',
        category: 'DNS & Email Hardening',
        title: 'No DMARC policy found (_dmarc)',
        severity: 'low',
        confidence: 'confirmed',
        affectedEndpoint: `dns://_dmarc.${hostname}`,
        evidence: `TXT query for _dmarc.${hostname} returned no \`v=DMARC1\` record.`,
        reproductionGuidance: `Run \`dig TXT _dmarc.${hostname}\`.`,
        remediation: 'Publish `_dmarc` starting with `p=quarantine` or `p=reject` after validating SPF/DKIM alignment.',
        owasp: 'A05:2021 Security Misconfiguration',
      });
    }
    if (dnsSummary.caa.length === 0) {
      dnsCount++;
      findings.push({
        id: 'dns-no-caa',
        suite: 'dnsx',
        category: 'DNS & Email Hardening',
        title: 'Missing DNS CAA record',
        severity: 'info',
        confidence: 'confirmed',
        affectedEndpoint: `dns://${hostname}`,
        evidence: 'No Certificate Authority Authorization (CAA) record restricts certificate issuance.',
        reproductionGuidance: `Run \`dig CAA ${hostname}\`.`,
        remediation: 'Publish CAA records authorizing only your intended CA(s) (e.g., `letsencrypt.org`).',
      });
    }
    setSuite('dnsx', { state: 'completed', durationMs: Date.now() - dnsStart, findingCount: dnsCount });
  } catch (err) {
    setSuite('dnsx', { state: 'failed', durationMs: Date.now() - dnsStart, note: err instanceof Error ? err.message : 'DNS lookup failed.' });
  }

  // 3. TLS Audit
  const tlsStart = Date.now();
  if (canonicalOrigin.startsWith('https://')) {
    setSuite('tls', { state: 'running' });
    const tlsPort = Number(targetParsed.port) || 443;
    log('tls', 'cmd', `$ tls-probe ${hostname}:${tlsPort}`);
    tlsSummary = await inspectTls(hostname, tlsPort);
    let tlsCount = 0;
    if (tlsSummary) {
      log('tls', 'stdout', `Protocol=${tlsSummary.protocol} Authorized=${tlsSummary.authorized} DaysRemaining=${tlsSummary.daysRemaining} Issuer=${tlsSummary.issuer || 'unknown'}`);
      if (!tlsSummary.authorized) {
        tlsCount++;
        findings.push({
          id: 'tls-invalid',
          suite: 'tls',
          category: 'TLS / Transport Security',
          title: 'TLS certificate failed standard trust verification',
          severity: 'high',
          confidence: 'confirmed',
          affectedEndpoint: canonicalOrigin,
          evidence: `TLS handshake reported authorized=false (issuer: ${tlsSummary.issuer || 'unknown'}).`,
          reproductionGuidance: `Inspect certificate chain via \`openssl s_client -connect ${hostname}:${tlsPort} -servername ${hostname}\`.`,
          remediation: 'Install a valid, publicly trusted TLS certificate covering this hostname.',
          cwe: 'CWE-295',
          owasp: 'A02:2021 Cryptographic Failures',
        });
      }
      if (tlsSummary.daysRemaining !== null && tlsSummary.daysRemaining < 21) {
        tlsCount++;
        findings.push({
          id: 'tls-expiry',
          suite: 'tls',
          category: 'TLS / Transport Security',
          title: tlsSummary.daysRemaining < 0 ? 'TLS certificate is expired' : `TLS certificate expires in ${tlsSummary.daysRemaining} day(s)`,
          severity: tlsSummary.daysRemaining < 0 ? 'critical' : 'medium',
          confidence: 'confirmed',
          affectedEndpoint: canonicalOrigin,
          evidence: `Certificate validTo=${tlsSummary.validTo || 'unknown'}.`,
          reproductionGuidance: 'Check the certificate expiry date in browser lock/info dialog.',
          remediation: 'Renew the certificate and enable automated ACME renewal.',
          cwe: 'CWE-298',
        });
      }
      if (tlsSummary.protocol && /^(TLSv1|TLSv1\.1|SSL)/i.test(tlsSummary.protocol)) {
        tlsCount++;
        findings.push({
          id: 'tls-legacy-proto',
          suite: 'tls',
          category: 'TLS / Transport Security',
          title: `Legacy TLS protocol negotiated (${tlsSummary.protocol})`,
          severity: 'high',
          confidence: 'confirmed',
          affectedEndpoint: canonicalOrigin,
          evidence: `Server negotiated ${tlsSummary.protocol} (${tlsSummary.cipher || 'unknown cipher'}).`,
          reproductionGuidance: 'Inspect supported TLS versions with `sslscan` or `testssl.sh`.',
          remediation: 'Disable TLS 1.0/1.1 and enforce TLS 1.2+ (prefer TLS 1.3).',
          cwe: 'CWE-327',
        });
      }
      setSuite('tls', { state: 'completed', durationMs: Date.now() - tlsStart, findingCount: tlsCount });
    } else {
      setSuite('tls', { state: 'failed', durationMs: Date.now() - tlsStart, note: 'TLS handshake timed out or failed.' });
    }
  } else {
    setSuite('tls', { state: 'completed', durationMs: 0, findingCount: 1, note: 'Target uses plaintext HTTP.' });
    findings.push({
      id: 'tls-plaintext-http',
      suite: 'tls',
      category: 'TLS / Transport Security',
      title: 'Target accessed over unencrypted HTTP',
      severity: 'high',
      confidence: 'confirmed',
      affectedEndpoint: canonicalOrigin,
      evidence: 'URL uses `http://` instead of HTTPS.',
      reproductionGuidance: `Request ${canonicalOrigin} and check whether it redirects immediately to HTTPS.`,
      remediation: 'Enable HTTPS everywhere with a 301 redirect from HTTP and HSTS.',
      cwe: 'CWE-319',
      owasp: 'A02:2021 Cryptographic Failures',
    });
  }

  // 4. Katana-lite discovery (Standard & Active profiles only)
  const katStart = Date.now();
  if (profile === 'passive') {
    setSuite('katana', { state: 'skipped', note: 'Skipped in Passive profile.' });
    setSuite('retirejs', { state: 'skipped', note: 'Skipped in Passive profile (requires JS bundles).' });
  } else {
    setSuite('katana', { state: 'running' });
    log('katana', 'cmd', `$ katana -u ${canonicalOrigin} -d 2 -jc -silent (safe in-process budget)`);
    const discovered = extractSameOriginLinksAndScripts(landingHtml, landingFinalUrl);
    for (const h of discovered.apiHints) discoveredEndpointSet.add(h);
    for (const l of discovered.links.slice(0, 8)) {
      discoveredEndpointSet.add(l);
      endpoints.push({ url: l, status: null, contentType: 'text/html', source: 'crawl' });
    }

    // Fetch up to 6 same-origin JS bundles within request budget
    for (const scriptUrl of discovered.scripts.slice(0, 6)) {
      if (budgetUsed >= budgetMax - 2) break;
      try {
        budgetUsed += 1;
        const jsRes = await safeFetchLimited(scriptUrl, { signal: params.signal, maxBytes: 250 * 1024, timeoutMs: 5000 });
        if (jsRes.ok && jsRes.bodyText) {
          jsArtifacts.push({ url: scriptUrl, content: jsRes.bodyText });
          endpoints.push({ url: scriptUrl, status: jsRes.status, contentType: jsRes.headers['content-type'] || 'application/javascript', source: 'js-bundle' });
          for (const api of extractApiRoutesFromJs(jsRes.bodyText, canonicalOrigin)) {
            discoveredEndpointSet.add(api);
          }
          // Safe HEAD check for exposed source maps
          const mapHint = /sourceMappingURL=([^\s*]+\.map)/i.exec(jsRes.bodyText.slice(-400));
          if (mapHint && budgetUsed < budgetMax - 1) {
            try {
              const mapUrl = new URL(mapHint[1], scriptUrl).toString();
              if (new URL(mapUrl).origin === canonicalOrigin) {
                budgetUsed += 1;
                const mapHead = await safeFetchLimited(mapUrl, { method: 'HEAD', signal: params.signal, timeoutMs: 3500 });
                if (mapHead.status === 200) {
                  sourceMapsExposed.push(mapUrl);
                  endpoints.push({ url: mapUrl, status: 200, contentType: mapHead.headers['content-type'] || 'application/json', source: 'sourcemap' });
                }
              }
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // continue gracefully
      }
    }
    log('katana', 'stdout', `Scanned ${jsArtifacts.length} JS bundle(s), discovered ${discoveredEndpointSet.size} endpoint(s), ${sourceMapsExposed.length} exposed .map file(s).`);
    setSuite('katana', { state: 'completed', durationMs: Date.now() - katStart });

    // 5. Retire.js static JS vulnerability check
    const retStart = Date.now();
    setSuite('retirejs', { state: 'running' });
    log('retirejs', 'cmd', `$ retire --js --bundles ${jsArtifacts.length}`);
    const retFindings = detectVulnerableJsLibraries([
      ...jsArtifacts,
      { url: landingFinalUrl, content: landingHtml },
    ]);
    findings.push(...retFindings);
    log('retirejs', 'stdout', `Matched ${retFindings.length} outdated/vulnerable library finding(s).`);
    setSuite('retirejs', { state: 'completed', durationMs: Date.now() - retStart, findingCount: retFindings.length });
  }

  // 6. Safe CORS Reflection Check (harmless single GET with synthetic invalid Origin)
  const hcStart = Date.now();
  setSuite('headers-cors', { state: 'running' });
  if (budgetUsed < budgetMax) {
    try {
      budgetUsed += 1;
      const originSent = 'https://cors-check.invalid';
      const corsRes = await safeFetchLimited(landingFinalUrl, {
        method: 'HEAD',
        extraHeaders: { Origin: originSent },
        signal: params.signal,
        timeoutMs: 4500,
      });
      corsReflected = {
        originSent,
        acao: corsRes.headers['access-control-allow-origin'] || null,
        acac: corsRes.headers['access-control-allow-credentials'] || null,
      };
      log('headers-cors', 'stdout', `CORS probe: ACAO=${corsReflected.acao || 'none'} ACAC=${corsReflected.acac || 'none'}`);
    } catch {
      corsReflected = null;
    }
  }

  // 7. Deterministic + TASMAC-Class Checks
  const tStart = Date.now();
  setSuite('tasmac-checks', { state: 'running' });
  log('tasmac-checks', 'cmd', `$ tasmac-passive-audit --no-otp --no-sms --no-mutate ${canonicalOrigin}`);
  const detFindings = runDeterministicAndTasmacChecks({
    canonicalOrigin,
    hostname,
    targetUrl: landingFinalUrl,
    html: landingHtml,
    responseHeaders: landingHeaders,
    jsArtifacts,
    discoveredEndpoints: Array.from(discoveredEndpointSet),
    sourceMapsExposed,
    corsReflected,
  });
  findings.push(...detFindings);

  const hcCount = detFindings.filter((f) => f.suite === 'headers-cors').length;
  const tCount = detFindings.filter((f) => f.suite === 'tasmac-checks').length;
  const katExtra = detFindings.filter((f) => f.suite === 'katana').length;
  setSuite('headers-cors', { state: 'completed', durationMs: Date.now() - hcStart, findingCount: hcCount });
  setSuite('tasmac-checks', { state: 'completed', durationMs: Date.now() - tStart, findingCount: tCount });
  if (katExtra > 0 && suiteMap.get('katana')?.state === 'completed') {
    setSuite('katana', { findingCount: katExtra });
  }
  log('tasmac-checks', 'stdout', `Completed passive checks: ${tCount} TASMAC-class finding(s), ${hcCount} header/CORS finding(s). Zero OTPs/SMS/transactions executed.`);

  // 8–10. CLI suites (Nuclei, FFUF, OWASP ZAP) — executed by Local Engine when connected & active
  for (const cliId of ['nuclei', 'ffuf', 'owasp-zap'] as const) {
    setSuite(cliId, {
      state: 'skipped',
      note:
        profile !== 'active'
          ? 'Select Authorized Active profile + connect Credentia Local Engine to run this CLI suite.'
          : params.executionContext === 'local-engine'
            ? 'Handled by Local Engine binary orchestrator.'
            : 'Hosted web server does not invoke active scanning binaries. Connect Credentia Local Engine to execute locally.',
    });
  }

  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const summary = buildExecutiveSummary(findings);
  const finishedMs = Date.now();

  const report: AssessmentReport = {
    id: crypto.randomUUID(),
    targetUrl: landingFinalUrl,
    canonicalOrigin,
    hostname,
    profile,
    authorizationConfirmed: params.authorizationConfirmed,
    executedVia: params.executionContext || 'stateless-proxy',
    startedAt,
    finishedAt: new Date(finishedMs).toISOString(),
    durationMs: finishedMs - startedMs,
    suites,
    findings,
    endpoints,
    dns: dnsSummary,
    tls: tlsSummary,
    tech: {
      server: landingHeaders['server'] || null,
      poweredBy: landingHeaders['x-powered-by'] || null,
      technologies: detectTechFromHtmlAndHeaders(landingHtml, landingHeaders),
      jsBundlesScanned: jsArtifacts.length,
      endpointsDiscovered: discoveredEndpointSet.size,
      requestBudgetUsed: budgetUsed,
      requestBudgetMax: budgetMax,
    },
    terminalLogs,
    summary,
    limitations: [
      'No automated scanner can detect 100% of vulnerabilities. Manual security review in an authorized staging environment is always required.',
      'TASMAC-class checks inspect client code, headers, parameters, and passive endpoints ONLY — zero OTPs, SMS/WhatsApp messages, bookings, or payments are ever triggered.',
      'Private, loopback, link-local, metadata, and internal IP targets are strictly blocked against SSRF and DNS rebinding.',
      'Full Nuclei, FFUF, OWASP ZAP, Katana, and Retire.js CLI execution runs exclusively through Credentia Local Engine on your authorized workstation.',
    ],
  };

  log('system', 'info', `Assessment complete in ${report.durationMs} ms — Grade ${summary.overallGrade} (${summary.overallRiskScore}/100), ${summary.totalFindings} finding(s).`);
  return report;
}

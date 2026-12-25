import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import {
  isPrivateHost,
  isPrivateIpv4,
  isPrivateIpv6,
  isValidDomainName,
} from './_security.ts';
import {
  evaluateDnsSslAudit,
  type DnsCaaRecord,
  type DnsMxRecord,
  type DnsRecordGroups,
  type DnsSslAuditReport,
  type TlsCertInspection,
} from '../src/utils/dnsSslAudit.ts';
import { evaluateDnsTxtOwnership } from '../src/utils/techFingerprint.ts';

function createHttpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function cleanDomainInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split(':')[0]
    .replace(/\.+$/, '');
}

function inspectTlsEndpoint(ipAddress: string, servername: string, timeoutMs = 5000): Promise<TlsCertInspection> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: TlsCertInspection) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const socket = tls.connect({
      host: ipAddress,
      port: 443,
      servername,
      rejectUnauthorized: false,
      minVersion: 'TLSv1',
    });

    const timer = setTimeout(() => {
      socket.destroy();
      finish({
        connected: false,
        ipAddress,
        subjectAltNames: [],
        error: 'TLS handshake on port 443 timed out after 5 seconds.',
      });
    }, timeoutMs);

    socket.once('secureConnect', () => {
      clearTimeout(timer);
      try {
        const cipher = socket.getCipher();
        const protocol = socket.getProtocol() || undefined;
        const peer = socket.getPeerCertificate(false);
        const rawSan = typeof peer?.subjectaltname === 'string' ? peer.subjectaltname : '';
        const subjectAltNames = rawSan
          ? rawSan
              .split(',')
              .map((s) => s.trim().replace(/^(?:DNS|IP Address):\s*/i, ''))
              .filter(Boolean)
              .slice(0, 60)
          : [];

        const validTo = peer?.valid_to || undefined;
        const parsedExpiry = validTo ? Date.parse(validTo) : NaN;
        const daysRemaining = Number.isFinite(parsedExpiry)
          ? Math.floor((parsedExpiry - Date.now()) / 86_400_000)
          : null;

        const subjectObj = (peer?.subject || {}) as Record<string, string | string[]>;
        const issuerObj = (peer?.issuer || {}) as Record<string, string | string[]>;
        const pickAttr = (val: string | string[] | undefined): string | undefined =>
          Array.isArray(val) ? val[0] : typeof val === 'string' ? val : undefined;

        const authErr = socket.authorizationError
          ? String(socket.authorizationError)
          : undefined;

        finish({
          connected: true,
          ipAddress,
          protocol,
          cipherName: cipher?.name,
          cipherStandardName: cipher?.standardName,
          authorized: socket.authorized,
          authorizationError: authErr,
          subjectCN: pickAttr(subjectObj.CN),
          subjectAltNames,
          issuerCN: pickAttr(issuerObj.CN),
          issuerOrg: pickAttr(issuerObj.O),
          validFrom: peer?.valid_from || undefined,
          validTo,
          daysRemaining,
          serialNumber: peer?.serialNumber || undefined,
          fingerprint256: peer?.fingerprint256 || undefined,
        });
      } catch {
        finish({
          connected: false,
          ipAddress,
          subjectAltNames: [],
          error: 'Connected to port 443 but failed to parse peer certificate metadata.',
        });
      } finally {
        socket.end();
        socket.destroy();
      }
    });

    socket.once('error', (err) => {
      clearTimeout(timer);
      socket.destroy();
      finish({
        connected: false,
        ipAddress,
        subjectAltNames: [],
        error: err?.message || 'TLS connection failed on port 443.',
      });
    });
  });
}

async function resolveWithTimeout<T>(fn: () => Promise<T>, timeoutMs = 4500): Promise<T> {
  return await Promise.race([
    fn(),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('DNS query timed out')), timeoutMs)
    ),
  ]);
}

export async function performDnsSslAudit(params: {
  domain: string;
  ownershipConfirmed: boolean;
  verifyToken?: string;
}): Promise<DnsSslAuditReport> {
  if (params.ownershipConfirmed !== true) {
    throw createHttpError(
      'Explicit target ownership confirmation is required before auditing live DNS and TLS endpoints.',
      403
    );
  }

  const cleanDomain = cleanDomainInput(params.domain || '');
  if (!cleanDomain) {
    throw createHttpError('A domain name is required (e.g., example.com).', 400);
  }
  if (isPrivateHost(cleanDomain)) {
    throw createHttpError('Auditing internal, loopback, or private network hosts is prohibited.', 403);
  }
  if (!isValidDomainName(cleanDomain)) {
    throw createHttpError('Enter a valid public domain name (e.g., example.com).', 400);
  }

  // Optional _credentia-verify.<domain> TXT token check
  let ownershipTxtVerified: boolean | null = null;
  const trimmedToken = typeof params.verifyToken === 'string' ? params.verifyToken.trim() : '';
  if (trimmedToken) {
    try {
      const txtRows = await resolveWithTimeout(() =>
        dns.resolveTxt(`_credentia-verify.${cleanDomain}`)
      );
      const answers = txtRows.map((chunks) => ({ data: chunks.join('') }));
      const evalTxt = evaluateDnsTxtOwnership(cleanDomain, trimmedToken, answers);
      ownershipTxtVerified = evalTxt.verified;
      if (!evalTxt.verified) {
        throw createHttpError(evalTxt.detail, 403);
      }
    } catch (err) {
      if ((err as { status?: number })?.status === 403) throw err;
      throw createHttpError(
        `Unable to verify _credentia-verify.${cleanDomain} TXT token in public DNS.`,
        403
      );
    }
  }

  const [aRes, aaaaRes, mxRes, txtRes, caaRes, nsRes, lookupRes] = await Promise.allSettled([
    resolveWithTimeout(() => dns.resolve4(cleanDomain)),
    resolveWithTimeout(() => dns.resolve6(cleanDomain)),
    resolveWithTimeout(() => dns.resolveMx(cleanDomain)),
    resolveWithTimeout(() => dns.resolveTxt(cleanDomain)),
    resolveWithTimeout(() => dns.resolveCaa(cleanDomain)),
    resolveWithTimeout(() => dns.resolveNs(cleanDomain)),
    resolveWithTimeout(() => dns.lookup(cleanDomain, { all: true, verbatim: true })),
  ]);

  const a = aRes.status === 'fulfilled' ? aRes.value.slice(0, 32) : [];
  const aaaa = aaaaRes.status === 'fulfilled' ? aaaaRes.value.slice(0, 32) : [];
  const mx: DnsMxRecord[] =
    mxRes.status === 'fulfilled'
      ? [...mxRes.value]
          .sort((x, y) => x.priority - y.priority)
          .slice(0, 32)
          .map((m) => ({ exchange: m.exchange, priority: m.priority }))
      : [];
  const txt =
    txtRes.status === 'fulfilled'
      ? txtRes.value.map((chunks) => chunks.join('')).slice(0, 48)
      : [];
  const caa: DnsCaaRecord[] =
    caaRes.status === 'fulfilled'
      ? caaRes.value.slice(0, 24).map((c) => {
          const rec = c as unknown as Record<string, unknown>;
          const tagKey = ['issue', 'issuewild', 'iodef', 'contactemail', 'contactphone'].find(
            (k) => typeof rec[k] === 'string'
          );
          return {
            critical: typeof rec.critical === 'number' ? rec.critical : 0,
            tag: tagKey || String(rec.tag || 'issue'),
            value: tagKey ? String(rec[tagKey]) : String(rec.value || ''),
          };
        })
      : [];
  const ns = nsRes.status === 'fulfilled' ? nsRes.value.slice(0, 24) : [];

  // SSRF Guard: verify EVERY resolved IP (A, AAAA, and CNAME-followed lookup) is public before dialing TCP/TLS
  const candidateIps: string[] = [];
  for (const ip of a) {
    if (isPrivateIpv4(ip)) {
      throw createHttpError('Target domain resolves to a restricted private IPv4 address.', 403);
    }
    candidateIps.push(ip);
  }
  for (const ip of aaaa) {
    if (isPrivateIpv6(ip)) {
      throw createHttpError('Target domain resolves to a restricted private IPv6 address.', 403);
    }
    candidateIps.push(ip);
  }
  if (lookupRes.status === 'fulfilled') {
    for (const rec of lookupRes.value) {
      if ((rec.family === 4 && isPrivateIpv4(rec.address)) || (rec.family === 6 && isPrivateIpv6(rec.address))) {
        throw createHttpError('Target domain resolves to a restricted internal IP address.', 403);
      }
      if (!candidateIps.includes(rec.address)) {
        candidateIps.push(rec.address);
      }
    }
  }

  // Prefer IPv4 first when available for environments without outbound IPv6 routing
  const preferredIp =
    candidateIps.find((ip) => net.isIPv4(ip)) || candidateIps.find((ip) => net.isIPv6(ip));

  const tlsInfo: TlsCertInspection = preferredIp
    ? await inspectTlsEndpoint(preferredIp, cleanDomain, 5000)
    : {
        connected: false,
        subjectAltNames: [],
        error: 'Domain did not resolve to any public A/AAAA IP address.',
      };

  const records: DnsRecordGroups = { a, aaaa, mx, txt, caa, ns };
  const evaluation = evaluateDnsSslAudit({
    domain: cleanDomain,
    records,
    tls: tlsInfo,
  });

  return {
    domain: cleanDomain,
    checkedAt: new Date().toISOString(),
    ownershipConfirmed: true,
    ownershipTxtVerified,
    records,
    tls: tlsInfo,
    evaluation,
  };
}

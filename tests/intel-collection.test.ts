import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildIpIntelCsv,
  buildReverseArpaPointer,
  classifyHostingAndVpnSignals,
  validateIpOrHostInput,
  type IpIntelligenceReport,
} from '../src/utils/ipIntelligence.ts';
import {
  analyzePhoneBatch,
  analyzePhoneNumber,
  buildPhoneIntelCsv,
} from '../src/utils/phoneIntelligence.ts';
import {
  analyzeEmailLocally,
  buildEmailIntelCsv,
  evaluateEmailAuthPosture,
  inferMailProviderFromMx,
  type EmailIntelligenceReport,
} from '../src/utils/emailIntelligence.ts';
import {
  buildExposureIntelCsv,
  classifyExposureTarget,
  computeExposureRiskAndRemediation,
  normalizeBreachToExposure,
  scoreBreachSeverity,
} from '../src/utils/exposureIntelligence.ts';
import { detectPastedTextKind } from '../src/utils/fileDetect.ts';
import { performIpIntelligence } from '../api/_ipIntel.ts';
import { performEmailIntelligence } from '../api/_emailIntel.ts';
import { performExposureIntelligence } from '../api/_exposureIntel.ts';
import { createEngineServer } from '../engine/server.ts';

describe('IP Intelligence — Validation, Classification & CSV Safety', () => {
  it('validates IPv4, IPv6, IPv4-mapped IPv6, and domain hostnames cleanly', () => {
    const pub = validateIpOrHostInput('1.1.1.1:443');
    assert.equal(pub.valid, true);
    assert.equal(pub.kind, 'ipv4');
    assert.equal(pub.normalizedIp, '1.1.1.1');
    assert.equal(pub.isPublic, true);
    assert.equal(pub.reversePointer, '1.1.1.1.in-addr.arpa');

    const v6 = validateIpOrHostInput('[2001:4860:4860::8888]');
    assert.equal(v6.valid, true);
    assert.equal(v6.kind, 'ipv6');
    assert.equal(v6.isPublic, true);
    assert.ok(v6.reversePointer?.endsWith('.ip6.arpa'));

    const mapped = validateIpOrHostInput('::ffff:192.168.1.1');
    assert.equal(mapped.valid, true);
    assert.equal(mapped.normalizedIp, '192.168.1.1');
    assert.equal(mapped.isPublic, false);
    assert.equal(mapped.ipv4Mapped, '192.168.1.1');

    const host = validateIpOrHostInput('https://example.com/status');
    assert.equal(host.valid, true);
    assert.equal(host.domainHost, 'example.com');
    assert.equal(host.isPublic, true);

    assert.equal(buildReverseArpaPointer('invalid-ip'), null);
  });

  it('classifies Tor, VPN, cloud/CDN, and non-public signals accurately without guessing', () => {
    const torClass = classifyHostingAndVpnSignals({
      orgText: 'Amazon Web Services',
      ispText: 'AWS',
      rdnsHostnames: ['tor-exit.example.net'],
      shodanTags: ['cloud'],
      isTorExit: true,
      isPublic: true,
    });
    assert.equal(torClass.isTorExit, true);
    assert.equal(torClass.isVpnOrProxyLikely, true);
    assert.equal(torClass.isHostingOrCloud, true);
    assert.equal(torClass.confidence, 'confirmed');

    const privateClass = classifyHostingAndVpnSignals({
      rdnsHostnames: [],
      shodanTags: [],
      isTorExit: false,
      isPublic: false,
    });
    assert.equal(privateClass.isHostingOrCloud, false);
    assert.equal(privateClass.confidence, 'confirmed');
  });

  it('escapes formula injection characters in CSV exports', () => {
    const report: IpIntelligenceReport = {
      query: '=CMD|calc',
      ip: '192.0.2.1',
      version: 4,
      range: 'unicast',
      isPublic: true,
      reversePointer: '1.2.0.192.in-addr.arpa',
      reverseDnsHostnames: ['+evil.example.com'],
      geolocation: { country: 'Example', countryCode: 'EX' },
      asn: { asn: 64512, org: '@Org' },
      rdap: null,
      internetDb: null,
      reputation: { riskLevel: 'low', findings: [] },
      classification: {
        isHostingOrCloud: false,
        isVpnOrProxyLikely: false,
        isTorExit: false,
        isAnycastOrCdn: false,
        confidence: 'low',
        signals: [],
        disclaimer: 'Test',
      },
      disclosures: [],
      executedVia: 'local-offline',
      checkedAt: '2026-12-21T00:00:00.000Z',
    };
    const csv = buildIpIntelCsv(report);
    assert.ok(csv.includes('"\'=CMD|calc"'));
    assert.ok(csv.includes('"\'+evil.example.com"'));
  });
});

describe('Phone Intelligence — Offline Metadata, Limits & Zero-Tracking Guarantees', () => {
  it('parses international E.164 and toll-free numbers offline with honest disclaimers', () => {
    const us = analyzePhoneNumber('+14155552671');
    assert.equal(us.valid, true);
    assert.equal(us.countryCode, 'US');
    assert.equal(us.callingCode, '+1');
    assert.ok(us.regionHint.includes('San Francisco'));
    assert.equal(us.locationPrecision, 'country-and-prefix-region-only');
    assert.ok(us.locationDisclaimer.includes('cannot reveal live device location'));
    assert.ok(us.carrierPortabilityNote.includes('Portability'));

    const uk = analyzePhoneNumber('+442079460958');
    assert.equal(uk.valid, true);
    assert.equal(uk.countryCode, 'GB');
    assert.ok(uk.regionHint.includes('London'));

    const tollFree = analyzePhoneNumber('+18005550199');
    assert.equal(tollFree.valid, true);
    assert.equal(tollFree.lineType, 'TOLL_FREE');
  });

  it('caps batch input to 25 lines and neutralizes CSV formula prefixes', () => {
    const thirtyLines = Array.from({ length: 30 }, () => '+14155552671').join('\n');
    const batch = analyzePhoneBatch(thirtyLines);
    assert.equal(batch.length, 25);

    const maliciousInput = analyzePhoneNumber('=HYPERLINK("http://x","click")');
    assert.equal(maliciousInput.valid, false);
    const csv = buildPhoneIntelCsv([maliciousInput]);
    assert.ok(csv.includes('"\'=HYPERLINK'));
  });
});

describe('Email Intelligence — Local Syntax, Disposable DB & Auth Scoring', () => {
  it('validates syntax, flags typos/roles/plus-addressing, and queries mailchecker locally', async () => {
    const disposable = await analyzeEmailLocally('Security+test@mailinator.com');
    assert.equal(disposable.validSyntax, true);
    assert.equal(disposable.isDisposable, true);
    assert.ok(disposable.disposableListSize > 10000);
    assert.equal(disposable.hasPlusAddressing, true);
    assert.equal(disposable.isRoleAccount, true);

    const corp = await analyzeEmailLocally('admin@github.com');
    assert.equal(corp.validSyntax, true);
    assert.equal(corp.isDisposable, false);
    assert.equal(corp.isRoleAccount, true);

    const typo = await analyzeEmailLocally('alice@gmial.com');
    assert.equal(typo.typoSuggestion, 'alice@gmail.com');

    const bad = await analyzeEmailLocally('bad..dot@example.com');
    assert.equal(bad.validSyntax, false);
    assert.ok(bad.syntaxIssues.length >= 1);
  });

  it('infers mail providers and scores SPF/DMARC posture deterministically', () => {
    assert.equal(inferMailProviderFromMx('aspmx.l.google.com'), 'Google Workspace / Gmail');
    assert.equal(inferMailProviderFromMx('example-com.mail.protection.outlook.com'), 'Microsoft 365 / Exchange Online');

    const strong = evaluateEmailAuthPosture({
      mxCount: 2,
      spfRecord: 'v=spf1 include:_spf.google.com -all',
      dmarcRecord: 'v=DMARC1; p=reject; rua=mailto:dmarc@example.com',
      dkimFoundCount: 1,
      mtaStsPresent: true,
      isDisposable: false,
      dnsblListedCount: 0,
    });
    assert.equal(strong.authGrade, 'A');
    assert.equal(strong.riskLevel, 'low');

    const weak = evaluateEmailAuthPosture({
      mxCount: 0,
      spfRecord: null,
      dmarcRecord: null,
      dkimFoundCount: 0,
      mtaStsPresent: false,
      isDisposable: true,
      dnsblListedCount: 1,
    });
    assert.equal(weak.authGrade, 'F');
    assert.equal(weak.riskLevel, 'high');

    const reportSample = {
      email: '+cmd@example.com',
      local: {
        validSyntax: true,
        normalizedEmail: '+cmd@example.com',
        localPart: '+cmd',
        domain: 'example.com',
        isDisposable: false,
        disposableListSize: 55000,
        isFreeProvider: false,
        isRoleAccount: false,
        hasPlusAddressing: true,
        isIdnOrPunycode: false,
        typoSuggestion: null,
        syntaxIssues: [],
      },
      mx: [],
      mailProvider: 'Example',
      spf: { record: '=SUM(A1)', present: true, findings: [] },
      dmarc: { record: null, present: false, policy: 'missing', score: 0, findings: [] },
      dkim: { queriedSelectors: [], matchedSelectors: [] },
      mtaSts: {
        txtPresent: false,
        txtRecord: null,
        tlsRptPresent: false,
        tlsRptRecord: null,
        bimiPresent: false,
        bimiRecord: null,
      },
      domainRdap: null,
      reputation: { riskLevel: 'moderate', dnsbl: [], authPostureScore: 50, authGrade: 'D', summary: [] },
      breaches: {
        domainCatalogMatches: [],
        externalEmailCheckRequested: false,
        externalEmailBreaches: [],
        externalEmailSourceNote: '',
      },
      disclosures: [],
      executedVia: 'stateless-proxy',
      checkedAt: '2026-12-21T00:00:00.000Z',
    } satisfies EmailIntelligenceReport;
    const csv = buildEmailIntelCsv(reportSample);
    assert.ok(csv.includes('"\'+cmd@example.com"'));
    assert.ok(csv.includes('"\'=SUM(A1)"'));
  });
});

describe('Exposure Intelligence — Classification, Severity & Remediation', () => {
  it('classifies public targets and rejects private IPs and internal domains', async () => {
    const emailTarget = await classifyExposureTarget('User@Example.com');
    assert.equal(emailTarget.valid, true);
    assert.equal(emailTarget.kind, 'email');

    const ipTarget = await classifyExposureTarget('1.1.1.1');
    assert.equal(ipTarget.valid, true);
    assert.equal(ipTarget.kind, 'ip');

    const privateIp = await classifyExposureTarget('10.0.0.5');
    assert.equal(privateIp.valid, false);
    assert.ok(privateIp.error?.includes('Private'));

    const internalDomain = await classifyExposureTarget('db.internal');
    assert.equal(internalDomain.valid, false);
  });

  it('scores breach severity, builds prioritized remediation, and escapes CSV cells', () => {
    assert.equal(scoreBreachSeverity(['Credit cards', 'Passwords']), 'critical');
    assert.equal(scoreBreachSeverity(['Passwords', 'Email addresses']), 'high');
    assert.equal(scoreBreachSeverity(['Email addresses', 'Phone numbers']), 'medium');
    assert.equal(scoreBreachSeverity(['Usernames']), 'low');

    const normalized = normalizeBreachToExposure({
      name: 'SampleBreach',
      title: 'Sample Breach',
      domain: 'example.com',
      breachDate: '2025-05-01',
      dataClasses: ['Passwords', 'Email addresses'],
      isVerified: true,
      source: 'hibp-domain-catalog',
    });
    assert.equal(normalized.source, 'hibp-public-catalog');
    assert.equal(normalized.severity, 'high');

    const risk = computeExposureRiskAndRemediation({
      targetKind: 'ip',
      breaches: [normalized],
      reputationChecks: [],
      exposedPorts: [22, 6379],
      knownCves: ['CVE-2024-0001'],
    });
    assert.ok(risk.riskScore >= 30);
    assert.ok(risk.remediationSteps.some((s) => s.includes('6379')));

    const csv = buildExposureIntelCsv({
      target: '=test',
      targetKind: 'domain',
      riskScore: risk.riskScore,
      riskLevel: risk.riskLevel,
      breaches: [normalized],
      reputationChecks: [],
      exposedPorts: [22],
      knownCves: ['CVE-2024-0001'],
      cpes: [],
      abuseContacts: [],
      remediationSteps: risk.remediationSteps,
      disclosures: [],
      executedVia: 'stateless-proxy',
      checkedAt: '2026-12-21T00:00:00.000Z',
    });
    assert.ok(csv.includes('"\'=test"'));
  });
});

describe('SSRF, Authorization Gates, Local Engine Routes & Universal Drop', () => {
  it('enforces offline RFC handling, SSRF host blocks, and explicit authorization gates', async () => {
    // Private IP stays strictly offline with zero outbound lookup
    const privateReport = await performIpIntelligence({ query: '127.0.0.1' });
    assert.equal(privateReport.isPublic, false);
    assert.equal(privateReport.executedVia, 'local-offline');
    assert.equal(privateReport.range, 'loopback');

    // Internal / reserved hostnames blocked (400 syntax or 403 SSRF)
    await assert.rejects(
      () => performIpIntelligence({ query: 'localhost' }),
      (err: Error & { status?: number }) => err.status === 400 || err.status === 403
    );
    await assert.rejects(
      () => performIpIntelligence({ query: 'metadata.google.internal' }),
      (err: Error & { status?: number }) => err.status === 403
    );

    // Email external breach check blocked unless authorizationConfirmed === true
    await assert.rejects(
      () =>
        performEmailIntelligence({
          email: 'user@example.com',
          includeExternalEmailBreachCheck: true,
          authorizationConfirmed: false,
        }),
      (err: Error & { status?: number }) => err.status === 403
    );

    // Exposure lookup blocked unless authorizationConfirmed === true
    await assert.rejects(
      () =>
        performExposureIntelligence({
          target: 'example.com',
          authorizationConfirmed: false,
        }),
      (err: Error & { status?: number }) => err.status === 403
    );
  });

  it('serves authenticated Local Engine /v1/intel/* endpoints cleanly over loopback', async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-intel-ws-'));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-intel-data-'));
    const handle = createEngineServer({ port: 0, workspaceRoot: ws, dataDir });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const addr = handle.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const headers = {
      Authorization: `Bearer ${handle.token}`,
      'Content-Type': 'application/json',
    };

    try {
      // Unauthenticated request denied
      const unauth = await fetch(`${baseUrl}/v1/intel/phone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: '+14155552671' }),
      });
      assert.equal(unauth.status, 401);

      // Private IP offline analysis via Local Engine
      const ipRes = await fetch(`${baseUrl}/v1/intel/ip`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: '192.168.1.42' }),
      });
      assert.equal(ipRes.status, 200);
      const ipBody = (await ipRes.json()) as { isPublic: boolean; executedVia: string; range: string };
      assert.equal(ipBody.isPublic, false);
      assert.equal(ipBody.executedVia, 'local-offline');
      assert.equal(ipBody.range, 'private');

      // Offline Phone analysis via Local Engine
      const phoneRes = await fetch(`${baseUrl}/v1/intel/phone`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ phone: '+14155552671' }),
      });
      assert.equal(phoneRes.status, 200);
      const phoneBody = (await phoneRes.json()) as {
        ok: boolean;
        mode: string;
        result: { valid: boolean; countryCode: string };
      };
      assert.equal(phoneBody.ok, true);
      assert.equal(phoneBody.mode, 'single');
      assert.equal(phoneBody.result.valid, true);
      assert.equal(phoneBody.result.countryCode, 'US');

      // Exposure without confirmation refused (403)
      const expRes = await fetch(`${baseUrl}/v1/intel/exposure`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ target: 'example.com', authorizationConfirmed: false }),
      });
      assert.equal(expRes.status, 403);
    } finally {
      await handle.close();
      fs.rmSync(ws, { recursive: true, force: true });
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('auto-detects pasted IP addresses, emails, and E.164 phone numbers in Universal File Drop', () => {
    const ipDet = detectPastedTextKind('1.1.1.1');
    assert.equal(ipDet.kind, 'ip-address');
    assert.ok(ipDet.actions.some((a) => a.toolId === 'ip-intelligence'));

    const emailDet = detectPastedTextKind('analyst@example.org');
    assert.equal(emailDet.kind, 'email-address');
    assert.ok(emailDet.actions.some((a) => a.toolId === 'email-intelligence'));

    const phoneDet = detectPastedTextKind('+1 415 555 2671');
    assert.equal(phoneDet.kind, 'phone-number');
    assert.ok(phoneDet.actions.some((a) => a.toolId === 'phone-intelligence'));
  });
});

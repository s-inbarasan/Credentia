import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  analyzeIdnHomographRisk,
  buildExecutiveSummary,
  buildPrintableHtmlReport,
  buildVulnReportCsv,
  detectVulnerableJsLibraries,
  runDeterministicAndTasmacChecks,
} from '../src/utils/webVulnMaster.ts';
import { runWebVulnMasterAssessment } from '../api/_webVulnMaster.ts';

describe('Web Vulnerability Master — Defensive Analysis & Safety Gates', () => {
  it('blocks private/loopback SSRF targets and unconfirmed active assessments', async () => {
    await assert.rejects(
      () =>
        runWebVulnMasterAssessment({
          url: 'http://127.0.0.1:8080/admin',
          profile: 'passive',
          authorizationConfirmed: false,
        }),
      (err: unknown) => {
        const e = err as { status?: number };
        return e.status === 403;
      }
    );

    await assert.rejects(
      () =>
        runWebVulnMasterAssessment({
          url: 'https://example.com',
          profile: 'active',
          authorizationConfirmed: false,
        }),
      (err: unknown) => {
        const e = err as { status?: number };
        return e.status === 403;
      }
    );
  });

  it('detects outdated vulnerable JS libraries (Retire.js rules)', () => {
    const findings = detectVulnerableJsLibraries([
      { url: 'https://cdn.example.org/jquery-3.4.1.min.js', content: '/* jQuery v3.4.1 */' },
      { url: 'https://cdn.example.org/lodash-4.17.15.min.js', content: '/* lodash 4.17.15 */' },
      { url: 'https://cdn.example.org/jquery-3.7.1.min.js', content: '/* jQuery v3.7.1 */' },
    ]);
    assert.equal(findings.length, 2);
    assert.ok(findings.some((f) => f.title.includes('jQuery (3.4.1)')));
    assert.ok(findings.some((f) => f.title.includes('Lodash (4.17.15)')));
    assert.ok(findings.every((f) => f.confidence === 'confirmed'));
  });

  it('flags IDN homograph Punycode hostnames', () => {
    const hits = analyzeIdnHomographRisk('xn--pple-43d.com', 'https://xn--pple-43d.com');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].suite, 'tasmac-checks');
    assert.equal(hits[0].confidence, 'confirmed');
  });

  it('surfaces all 6 non-destructive TASMAC-class risk patterns without sending OTP/SMS', () => {
    const findings = runDeterministicAndTasmacChecks({
      canonicalOrigin: 'https://xn--tasmc-vqa.example',
      hostname: 'xn--tasmc-vqa.example',
      targetUrl: 'https://xn--tasmc-vqa.example/',
      html: '<a href="/cancel?bookingId=42">Cancel</a>',
      responseHeaders: {
        'set-cookie': 'session=abc123',
        server: 'nginx/1.18.0',
      },
      jsArtifacts: [
        {
          url: 'https://xn--tasmc-vqa.example/app.js',
          content: `
            const payload = { amount: 500, userId: 7, bookingStatus: "paid", bookingId: 42 };
            fetch("/api/send-otp", { method: "POST" });
            const redirectUrl = "/notify?redirect=https://other.example";
          `,
        },
      ],
      discoveredEndpoints: [
        'https://xn--tasmc-vqa.example/api/booking/42',
        'https://xn--tasmc-vqa.example/api/send-otp',
      ],
      sourceMapsExposed: ['https://xn--tasmc-vqa.example/app.js.map'],
      corsReflected: {
        originSent: 'https://cors-check.invalid',
        acao: 'https://cors-check.invalid',
        acac: 'true',
      },
    });

    const cats = new Set(findings.map((f) => f.category));
    assert.ok(cats.has('TASMAC-Class: API Authorization'));
    assert.ok(cats.has('TASMAC-Class: Client-Controlled Parameters'));
    assert.ok(cats.has('TASMAC-Class: Notification & Redirect Trust'));
    assert.ok(cats.has('TASMAC-Class: Transaction Binding'));
    assert.ok(cats.has('TASMAC-Class: OTP Abuse Controls'));
    assert.ok(cats.has('IDN Homograph & Lookalike Risks'));
    assert.ok(cats.has('CORS Misconfiguration'));
    assert.ok(cats.has('Source Exposure'));
    assert.ok(cats.has('IDOR / BOLA Indicators'));
  });

  it('neutralizes CSV formulas and escapes printable HTML reports', () => {
    const sampleFindings = [
      {
        id: 'x1',
        suite: 'headers-cors' as const,
        category: 'Test',
        title: '=CMD("calc") <script>alert(1)</script>',
        severity: 'high' as const,
        confidence: 'confirmed' as const,
        affectedEndpoint: 'https://example.com',
        evidence: '<b>raw</b>',
        reproductionGuidance: 'safe',
        remediation: 'fix',
      },
    ];
    const report = {
      id: 'r1',
      targetUrl: 'https://example.com',
      canonicalOrigin: 'https://example.com',
      hostname: 'example.com',
      profile: 'standard' as const,
      authorizationConfirmed: true,
      executedVia: 'stateless-proxy' as const,
      startedAt: '2026-12-23T00:00:00Z',
      finishedAt: '2026-12-23T00:00:01Z',
      durationMs: 1000,
      suites: [],
      findings: sampleFindings,
      endpoints: [],
      dns: null,
      tls: null,
      tech: {
        server: null,
        poweredBy: null,
        technologies: [],
        jsBundlesScanned: 0,
        endpointsDiscovered: 0,
        requestBudgetUsed: 1,
        requestBudgetMax: 18,
      },
      terminalLogs: [],
      summary: buildExecutiveSummary(sampleFindings),
      limitations: [],
    };
    const csv = buildVulnReportCsv(report);
    assert.ok(csv.includes("'=CMD"));
    const html = buildPrintableHtmlReport(report);
    assert.ok(!html.includes('<script>alert(1)</script>'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSbomJson, SAMPLE_CYCLONEDX_SBOM, sbomComponentsToCsv } from '../src/utils/sbomAnalyzer.ts';
import { parseSarifReport, SAMPLE_SARIF, sarifFindingsToCsv } from '../src/utils/sarifViewer.ts';
import { lintYaraRules, SAMPLE_YARA_RULE } from '../src/utils/yaraLinter.ts';
import { analyzeTechStack, evaluateDnsTxtOwnership } from '../src/utils/techFingerprint.ts';
import { exportJsReportCsv, extractJsBundleIntelligence } from '../src/utils/jsExtractor.ts';

test('SBOM analyzer parses CycloneDX JSON, flags copyleft licenses and missing hashes', () => {
  const res = analyzeSbomJson(SAMPLE_CYCLONEDX_SBOM);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.format, 'cyclonedx');
  assert.equal(res.data.totalComponents, 4);
  assert.equal(res.data.componentsWithHashes, 1);
  assert.equal(res.data.riskyLicenseCount, 1);
  const csv = sbomComponentsToCsv(res.data.components);
  assert.ok(csv.includes('express'));
  assert.ok(csv.includes('GPL-3.0-only'));
});

test('SBOM analyzer parses SPDX JSON and rejects malformed input', () => {
  const spdx = JSON.stringify({
    spdxVersion: 'SPDX-2.3',
    name: 'demo-app',
    packages: [
      {
        name: 'lodash',
        versionInfo: '4.17.21',
        licenseConcluded: 'MIT',
        checksums: [{ algorithm: 'SHA256', checksumValue: 'deadbeef' }],
        externalRefs: [{ referenceType: 'purl', referenceLocator: 'pkg:npm/lodash@4.17.21' }],
      },
    ],
  });
  const res = analyzeSbomJson(spdx);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.format, 'spdx');
  assert.equal(res.data.totalComponents, 1);
  assert.equal(res.data.ecosystems[0].name, 'npm');

  assert.equal(analyzeSbomJson('not json').ok, false);
  assert.equal(analyzeSbomJson('{"hello":"world"}').ok, false);
});

test('SARIF viewer parses multi-run findings and neutralizes CSV formula injection', () => {
  const res = parseSarifReport(SAMPLE_SARIF);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.runCount, 2);
  assert.equal(res.data.totalFindings, 3);
  assert.equal(res.data.counts.error, 1);
  assert.equal(res.data.counts.warning, 1);
  assert.equal(res.data.counts.note, 1);

  const csv = sarifFindingsToCsv([
    { ...res.data.findings[0], message: '=SUM(A1:A2)' },
  ]);
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'));
});

test('YARA linter detects unused strings, duplicate rules, and unbalanced braces', () => {
  const sampleRes = lintYaraRules(SAMPLE_YARA_RULE);
  assert.equal(sampleRes.rules.length, 1);
  assert.equal(sampleRes.errorCount, 0);
  assert.equal(sampleRes.warningCount, 1);
  assert.deepEqual(sampleRes.rules[0].unreferencedStrings, ['$unused_note']);

  const broken = 'rule dup {\n  condition: true\n}\nrule dup {\n  strings:\n    $a = "x"\n  condition: $a';
  const brokenRes = lintYaraRules(broken);
  assert.ok(brokenRes.errorCount >= 2);
  assert.ok(brokenRes.warningCount >= 1);
});

test('Tech stack fingerprinter identifies frameworks, servers, version leaks, and DNS TXT ownership', () => {
  const report = analyzeTechStack({
    rawHeaders: 'server: nginx/1.24.0\nx-powered-by: Express\ncf-ray: 8899-SIN',
    html: '<meta name="generator" content="WordPress 6.6.1" /><script id="__NEXT_DATA__"></script>',
  });
  const ids = report.technologies.map((t) => t.id);
  assert.ok(ids.includes('nginx'));
  assert.ok(ids.includes('express'));
  assert.ok(ids.includes('cloudflare'));
  assert.ok(ids.includes('wordpress'));
  assert.ok(ids.includes('nextjs'));
  assert.equal(report.technologies.find((t) => t.id === 'nginx')?.version, '1.24.0');
  assert.ok(report.disclosures.some((d) => d.id === 'x-powered-by'));
  assert.ok(report.disclosures.some((d) => d.id === 'server-version'));
  assert.ok(report.riskScore < 100);

  const txtOk = evaluateDnsTxtOwnership('https://example.com/app', 'credentia-own-42', [
    { data: '"credentia-verify=credentia-own-42"', type: 16 },
  ]);
  assert.equal(txtOk.verified, true);
  assert.equal(txtOk.recordHost, '_credentia-verify.example.com');

  const txtFail = evaluateDnsTxtOwnership('example.com', 'credentia-own-42', [{ data: '"v=spf1 ~all"' }]);
  assert.equal(txtFail.verified, false);
});

test('JS bundle extractor extracts API routes, URLs, source maps, DOM sinks, and exports safe CSV', () => {
  const js = [
    'const r = fetch("/api/v1/users");',
    'const adm = "/internal/admin/reset";',
    'const u = "http://internal-api.local:8080/v2";',
    'const ws = "wss://stream.example.com/live";',
    'el.innerHTML = userInput;',
    'const token = process.env.STRIPE_SECRET;',
    '//# sourceMappingURL=app.js.map',
  ].join('\n');

  const report = extractJsBundleIntelligence(js);
  assert.equal(report.apiRoutes.length, 2);
  assert.equal(report.externalUrls[0].risk, 'high');
  assert.equal(report.websockets.length, 1);
  assert.equal(report.sourceMaps.length, 1);
  assert.equal(report.envRefs[0].risk, 'high');
  assert.ok(report.domSinks.some((s) => s.value.includes('innerHTML')));

  const csv = exportJsReportCsv({
    ...report,
    apiRoutes: [{ ...report.apiRoutes[0], value: '=CMD()' }],
  });
  assert.ok(csv.includes('"\'=CMD()"'));
});

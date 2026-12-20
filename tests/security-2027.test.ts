import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSbomJson, SAMPLE_CYCLONEDX_SBOM, sbomComponentsToCsv } from '../src/utils/sbomAnalyzer.ts';
import { parseSarifReport, SAMPLE_SARIF, sarifFindingsToCsv } from '../src/utils/sarifViewer.ts';
import { lintYaraRules, SAMPLE_YARA_RULE } from '../src/utils/yaraLinter.ts';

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

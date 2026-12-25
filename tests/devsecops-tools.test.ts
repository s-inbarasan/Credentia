import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDnsSslCsv,
  evaluateDnsSslAudit,
  type DnsSslAuditReport,
} from '../src/utils/dnsSslAudit.ts';
import { performDnsSslAudit } from '../api/_dnsSsl.ts';
import {
  buildDependencyAuditCsv,
  deduplicateQueryTuples,
  parseDependencyManifest,
  type AuditVulnerability,
} from '../src/utils/dependencyAudit.ts';
import { validatePackageQueryInput } from '../api/_dependencyAudit.ts';
import {
  createWebhookSignatureHeader,
  generateWebhookSessionId,
  verifyWebhookHmacSignature,
  WEBHOOK_SESSION_ID_REGEX,
} from '../src/utils/webhookDebug.ts';
import {
  WEBHOOK_MAX_BODY_BYTES,
  WEBHOOK_MAX_EVENTS_PER_SESSION,
  WEBHOOK_SESSION_TTL_MS,
  clearWebhookSession,
  getWebhookSessionEvents,
  recordWebhookEvent,
} from '../api/_webhookStore.ts';

test('dnsSslAudit flags missing CAA, weak TLS 1.0, expired certs, and escapes CSV formulas', () => {
  const evaluation = evaluateDnsSslAudit({
    domain: 'example.com',
    records: {
      a: ['93.184.216.34'],
      aaaa: [],
      mx: [{ exchange: 'mail.example.com', priority: 10 }],
      txt: ['v=spf1 +all'],
      caa: [],
      ns: ['ns1.example.com'],
    },
    tls: {
      connected: true,
      ipAddress: '93.184.216.34',
      protocol: 'TLSv1',
      cipherName: 'DES-CBC3-SHA',
      authorized: false,
      authorizationError: 'CERT_HAS_EXPIRED',
      subjectCN: 'example.com',
      subjectAltNames: ['example.com'],
      issuerOrg: 'Legacy CA',
      validFrom: '2020-01-01',
      validTo: '2021-01-01',
      daysRemaining: -30,
    },
  });

  assert.equal(evaluation.grade, 'F');
  assert.ok(evaluation.findings.some((f) => f.id === 'dns-caa-missing' && f.severity === 'warn'));
  assert.ok(evaluation.findings.some((f) => f.id === 'email-spf-plus-all' && f.severity === 'fail'));
  assert.ok(evaluation.findings.some((f) => f.id === 'tls-protocol-legacy' && f.severity === 'fail'));
  assert.ok(evaluation.findings.some((f) => f.id === 'cert-expired' && f.severity === 'fail'));
  assert.ok(evaluation.snippets.dnsCaa.includes('CAA 0 issue'));

  const report: DnsSslAuditReport = {
    domain: 'example.com',
    checkedAt: '2026-12-21T00:00:00.000Z',
    ownershipConfirmed: true,
    ownershipTxtVerified: null,
    records: {
      a: ['93.184.216.34'],
      aaaa: [],
      mx: [],
      txt: ['=CMD("calc")'],
      caa: [],
      ns: [],
    },
    tls: { connected: false, subjectAltNames: [], error: 'Timeout' },
    evaluation,
  };

  const csv = buildDnsSslCsv(report);
  assert.ok(csv.includes("'=CMD"));
});

test('performDnsSslAudit enforces ownership confirmation and SSRF host validation', async () => {
  await assert.rejects(
    () => performDnsSslAudit({ domain: 'github.com', ownershipConfirmed: false }),
    (err: Error & { status?: number }) => err.status === 403
  );

  await assert.rejects(
    () => performDnsSslAudit({ domain: 'localhost', ownershipConfirmed: true }),
    (err: Error & { status?: number }) => err.status === 403
  );

  await assert.rejects(
    () => performDnsSslAudit({ domain: '127.0.0.1', ownershipConfirmed: true }),
    (err: Error & { status?: number }) => err.status === 403
  );

  await assert.rejects(
    () => performDnsSslAudit({ domain: 'not_a_valid_domain', ownershipConfirmed: true }),
    (err: Error & { status?: number }) => err.status === 400
  );
});

test('dependencyAudit parses package.json, requirements.txt, and go.mod and prevents CSV injection', () => {
  const npmRes = parseDependencyManifest(
    JSON.stringify({
      dependencies: { lodash: '^4.17.20', localpkg: 'file:../local' },
      devDependencies: { minimist: '1.2.5' },
    }),
    'package.json'
  );
  assert.equal(npmRes.format, 'package.json');
  assert.equal(npmRes.dependencies.length, 3);
  const npmTuples = deduplicateQueryTuples(npmRes.dependencies);
  assert.deepEqual(npmTuples, [
    { ecosystem: 'npm', name: 'lodash', version: '4.17.20' },
    { ecosystem: 'npm', name: 'minimist', version: '1.2.5' },
  ]);

  const pyRes = parseDependencyManifest(
    '# comment\nDjango[argon2]==3.2.12 ; python_version >= "3.10"\n-r base.txt\nrequests>=2.28.0\n',
    'requirements.txt'
  );
  assert.equal(pyRes.format, 'requirements.txt');
  assert.equal(pyRes.dependencies.length, 2);
  assert.equal(pyRes.dependencies[0].name, 'Django');
  assert.equal(pyRes.dependencies[0].version, '3.2.12');
  assert.equal(pyRes.dependencies[0].pinned, true);

  const goRes = parseDependencyManifest(
    'module example.com/app\ngo 1.22\nrequire (\n\tgolang.org/x/crypto v0.14.0\n\tgithub.com/pkg/errors v0.9.1+incompatible // indirect\n)\n',
    'go.mod'
  );
  assert.equal(goRes.format, 'go.mod');
  assert.equal(goRes.dependencies.length, 2);
  assert.equal(goRes.dependencies[1].version, 'v0.9.1');
  assert.equal(goRes.dependencies[1].scope, 'indirect');

  const sampleVulns: AuditVulnerability[] = [
    {
      id: 'GHSA-1234',
      aliases: ['CVE-2026-0001'],
      summary: '@malicious formula',
      severityLabel: 'HIGH',
      cvssScore: 8.2,
      packageName: 'lodash',
      ecosystem: 'npm',
      installedVersion: '4.17.20',
      fixedVersions: ['4.17.21'],
      references: ['https://osv.dev/vulnerability/GHSA-1234'],
    },
  ];
  const csv = buildDependencyAuditCsv(sampleVulns);
  assert.ok(csv.includes("'@malicious formula"));
});

test('validatePackageQueryInput rejects invalid ecosystems, empty arrays, and oversized batches', () => {
  assert.throws(() => validatePackageQueryInput([]), (err: Error & { status?: number }) => err.status === 400);
  assert.throws(
    () => validatePackageQueryInput([{ ecosystem: 'RubyGems', name: 'rails', version: '7.0.0' }]),
    (err: Error & { status?: number }) => err.status === 400
  );
  const tooMany = Array.from({ length: 101 }, (_, i) => ({
    ecosystem: 'npm',
    name: `pkg-${i}`,
    version: '1.0.0',
  }));
  assert.throws(() => validatePackageQueryInput(tooMany), (err: Error & { status?: number }) => err.status === 400);
});

test('webhookDebug verifies GitHub, Stripe, and custom HMAC-SHA256 signatures accurately', async () => {
  const sid = generateWebhookSessionId();
  assert.ok(WEBHOOK_SESSION_ID_REGEX.test(sid));

  const body = '{"event":"push","ref":"refs/heads/main"}';
  const secret = 'super-secret-key-2026';

  const ghHeader = await createWebhookSignatureHeader({ provider: 'github', rawBody: body, secret });
  const ghOk = await verifyWebhookHmacSignature({ provider: 'github', rawBody: body, signatureHeader: ghHeader, secret });
  assert.equal(ghOk.valid, true);

  const ghTampered = await verifyWebhookHmacSignature({
    provider: 'github',
    rawBody: `${body} `,
    signatureHeader: ghHeader,
    secret,
  });
  assert.equal(ghTampered.valid, false);

  const stripeTs = 1_766_300_000;
  const stripeHeader = await createWebhookSignatureHeader({
    provider: 'stripe',
    rawBody: body,
    secret,
    stripeTimestamp: stripeTs,
  });
  const stripeOk = await verifyWebhookHmacSignature({
    provider: 'stripe',
    rawBody: body,
    signatureHeader: stripeHeader,
    secret,
    nowEpochSeconds: stripeTs + 30,
  });
  assert.equal(stripeOk.valid, true);
  assert.equal(stripeOk.timestampAgeSeconds, 30);

  const customOk = await verifyWebhookHmacSignature({
    provider: 'custom',
    rawBody: body,
    signatureHeader: ghHeader.replace('sha256=', ''),
    secret,
  });
  assert.equal(customOk.valid, true);
});

test('webhookStore enforces 64KB cap, cookie stripping, 25-event FIFO cap, and 15-min TTL', () => {
  const sid = generateWebhookSessionId();
  const baseNow = 1_700_000_000_000;

  // Reject oversized payload (> 64KB)
  const huge = recordWebhookEvent({
    sessionId: sid,
    method: 'POST',
    path: `/api/tools/webhook/${sid}`,
    query: {},
    headers: { 'content-type': 'application/json' },
    rawBody: 'a'.repeat(WEBHOOK_MAX_BODY_BYTES + 1),
    now: baseNow,
  });
  assert.equal(huge.ok, false);
  if (!huge.ok) assert.equal(huge.status, 413);

  // Strip Cookie headers and record FIFO up to 25 events
  for (let i = 0; i < WEBHOOK_MAX_EVENTS_PER_SESSION + 5; i++) {
    const rec = recordWebhookEvent({
      sessionId: sid,
      method: 'POST',
      path: `/api/tools/webhook/${sid}`,
      query: { seq: String(i) },
      headers: {
        'content-type': 'application/json',
        cookie: 'session=secret_should_never_appear',
        'x-test-seq': String(i),
      },
      rawBody: JSON.stringify({ seq: i }),
      now: baseNow + i * 100,
    });
    assert.equal(rec.ok, true);
  }

  const fetched = getWebhookSessionEvents(sid, baseNow + 3000);
  assert.equal(fetched.ok, true);
  if (fetched.ok) {
    assert.equal(fetched.events.length, WEBHOOK_MAX_EVENTS_PER_SESSION);
    assert.equal(fetched.events[0].headers.cookie, undefined);
    assert.equal(fetched.events[0].headers['x-test-seq'], String(WEBHOOK_MAX_EVENTS_PER_SESSION + 4));
  }

  // Expire after 15-minute TTL
  const afterTtl = getWebhookSessionEvents(
    sid,
    baseNow + (WEBHOOK_MAX_EVENTS_PER_SESSION + 5) * 100 + WEBHOOK_SESSION_TTL_MS + 1
  );
  assert.equal(afterTtl.ok, true);
  if (afterTtl.ok) {
    assert.equal(afterTtl.events.length, 0);
  }

  clearWebhookSession(sid);
});

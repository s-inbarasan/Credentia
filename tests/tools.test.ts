import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateIpv4Subnet,
  isIpInIpv4Subnet,
  splitIpv4Subnet,
  summarizeIpv6Prefix,
} from '../src/utils/cidr.ts';
import { evaluateCsp, formatCspMetaTag, parseCsp, serializeCsp } from '../src/utils/csp.ts';
import { buildSriHtmlTag, computeSriDigest, parseSriIntegrity } from '../src/utils/sri.ts';
import { computeDerFingerprints, parseX509CertificatePem } from '../src/utils/x509.ts';

const SAMPLE_CERT_PEM = [
  '-----BEGIN CERTIFICATE-----',
  'MIICDDCCAbOgAwIBAgIUOvxaQTPll9tqABXcyeWKkHsH0SowCgYIKoZIzj0EAwIw',
  'QTELMAkGA1UEBhMCVVMxFzAVBgNVBAoMDkNyZWRlbnRpYSBEZW1vMRkwFwYDVQQD',
  'DBBkZW1vLmV4YW1wbGUuY29tMB4XDTI2MTIxOTEyNTE1MVoXDTM2MTIxNjEyNTE1',
  'MVowQTELMAkGA1UEBhMCVVMxFzAVBgNVBAoMDkNyZWRlbnRpYSBEZW1vMRkwFwYD',
  'VQQDDBBkZW1vLmV4YW1wbGUuY29tMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE',
  'jGq3lwlHzI50yt4y2otBYhlTCWB6AQV7bH5SEhGhVGdinHadJIVQEcQe1IiAcXFn',
  'f0TyiMKI6fuBtNAKhlYOqqOBiDCBhTAdBgNVHQ4EFgQUekskIBAUvqfS1/WNmik8',
  'GIIO3cEwHwYDVR0jBBgwFoAUekskIBAUvqfS1/WNmik8GIIO3cEwDwYDVR0TAQH/',
  'BAUwAwEB/zAyBgNVHREEKzApghBkZW1vLmV4YW1wbGUuY29tgg93d3cuZXhhbXBs',
  'ZS5jb22HBMsAcQowCgYIKoZIzj0EAwIDRwAwRAIgeB81QTQo3+7RrJMeYo5coqsn',
  'JyupmaI2C5OWCYEA1B8CIDwxtQbHYU61f8xZpi4jqfFRowX3pInesQlIWbuT0qyX',
  '-----END CERTIFICATE-----',
].join('\n');

test('calculateIpv4Subnet handles /24, /31 (RFC 3021), /32, and invalid inputs', () => {
  const s24 = calculateIpv4Subnet('192.168.10.42/24').info!;
  assert.equal(s24.network, '192.168.10.0');
  assert.equal(s24.broadcast, '192.168.10.255');
  assert.equal(s24.netmask, '255.255.255.0');
  assert.equal(s24.wildcardMask, '0.0.0.255');
  assert.equal(s24.usableHosts, 254);
  assert.equal(s24.scope, 'Private (RFC 1918)');

  const s31 = calculateIpv4Subnet('198.51.100.10/31').info!;
  assert.equal(s31.usableHosts, 2);
  assert.equal(s31.firstUsable, '198.51.100.10');
  assert.equal(s31.lastUsable, '198.51.100.11');

  const s32 = calculateIpv4Subnet('8.8.8.8/32').info!;
  assert.equal(s32.usableHosts, 1);
  assert.equal(s32.scope, 'Public Routable');

  assert.ok(calculateIpv4Subnet('999.1.1.1/24').error);
  assert.ok(calculateIpv4Subnet('10.0.0.0/33').error);
});

test('isIpInIpv4Subnet and splitIpv4Subnet return exact ranges', () => {
  assert.equal(isIpInIpv4Subnet('192.168.10.200', '192.168.10.0/24'), true);
  assert.equal(isIpInIpv4Subnet('192.168.11.1', '192.168.10.0/24'), false);

  const base = calculateIpv4Subnet('10.0.0.0/24').info!;
  const split = splitIpv4Subnet(base, 26);
  assert.equal(split.totalSubnets, 4);
  assert.equal(split.entries[0].cidr, '10.0.0.0/26');
  assert.equal(split.entries[3].cidr, '10.0.0.192/26');
});

test('summarizeIpv6Prefix identifies scope and /64 counts', () => {
  const res = summarizeIpv6Prefix('2001:db8::/32').summary!;
  assert.equal(res.hostBits, 96);
  assert.equal(res.scope, 'Documentation (RFC 3849)');
});

test('CSP parser, evaluator, and meta formatter behave accurately', () => {
  const strict =
    "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
  const evalStrict = evaluateCsp(strict);
  assert.equal(evalStrict.grade, 'A');
  assert.equal(evalStrict.score, 100);

  const weak = "default-src * 'unsafe-inline' 'unsafe-eval'";
  const evalWeak = evaluateCsp(weak);
  assert.equal(evalWeak.grade, 'F');

  const meta = formatCspMetaTag(strict);
  assert.equal(meta.includes('frame-ancestors'), false);

  const parsed = parseCsp("default-src 'self'; default-src *");
  assert.equal(serializeCsp(parsed), "default-src 'self'");
});

test('SRI digest generator, validator, and escaped HTML builder work correctly', async () => {
  const bytes = new TextEncoder().encode('alert(1);');
  const digest = await computeSriDigest(bytes, 'sha384');
  assert.equal(digest.startsWith('sha384-'), true);

  const parsed = parseSriIntegrity(digest);
  assert.equal(parsed.valid, true);
  assert.equal(parseSriIntegrity('sha256-short').valid, false);
  assert.equal(parseSriIntegrity('md5-abc').valid, false);

  const tag = buildSriHtmlTag('script', 'https://cdn.example.com/a.js?x="1"', digest);
  assert.ok(tag.includes('&quot;1&quot;'));
  assert.ok(tag.includes('crossorigin="anonymous"'));
});

test('parseX509CertificatePem decodes real OpenSSL ECDSA certificate and computes fingerprints', async () => {
  const cert = parseX509CertificatePem(SAMPLE_CERT_PEM);
  assert.equal(cert.version, 3);
  assert.equal(cert.subject.CN, 'demo.example.com');
  assert.equal(cert.subject.O, 'Credentia Demo');
  assert.equal(cert.publicKeyAlgorithm, 'EC');
  assert.equal(cert.publicKeyDetails, 'P-256 (prime256v1)');
  assert.equal(cert.signatureAlgorithm, 'ECDSAwithSHA256');
  assert.equal(cert.isCa, true);
  assert.equal(cert.subjectAltNames.length, 3);
  assert.deepEqual(cert.subjectAltNames[0], { type: 'DNS', value: 'demo.example.com' });
  assert.deepEqual(cert.subjectAltNames[2], { type: 'IP', value: '203.0.113.10' });

  const fp = await computeDerFingerprints(cert.rawDerBytes);
  assert.equal(fp.sha256.split(':').length, 32);
  assert.equal(fp.sha1.split(':').length, 20);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_DNS_TYPES,
  checkRateLimit,
  isPrivateHost,
  isPrivateIpv4,
  isPrivateIpv6,
  isValidDomainName,
  normalizeTargetUrl,
} from '../api/_security.ts';

test('isPrivateIpv4 blocks private, loopback, metadata, CGNAT, and alternate encodings', () => {
  const blocked = [
    '127.0.0.1',
    '127.255.255.254',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.10',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '2130706433', // decimal 127.0.0.1
    '0x7f000001', // hex 127.0.0.1
    '0177.0.0.1', // octal 127.0.0.1
  ];
  for (const ip of blocked) {
    assert.equal(isPrivateIpv4(ip), true, `Expected ${ip} to be blocked`);
  }

  const allowed = ['1.1.1.1', '8.8.8.8', '93.184.216.34', '172.15.255.255', '172.32.0.1'];
  for (const ip of allowed) {
    assert.equal(isPrivateIpv4(ip), false, `Expected ${ip} to be allowed`);
  }
});

test('isPrivateIpv6 blocks loopback, ULA, link-local, mapped IPv4, and doc ranges', () => {
  assert.equal(isPrivateIpv6('::1'), true);
  assert.equal(isPrivateIpv6('::'), true);
  assert.equal(isPrivateIpv6('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIpv6('::ffff:7f00:1'), true);
  assert.equal(isPrivateIpv6('fc00::1'), true);
  assert.equal(isPrivateIpv6('fd12:3456::1'), true);
  assert.equal(isPrivateIpv6('fe80::1'), true);
  assert.equal(isPrivateIpv6('2001:db8::1'), true);
  assert.equal(isPrivateIpv6('2606:4700:4700::1111'), false);
});

test('isPrivateHost blocks reserved hostnames and suffixes', () => {
  assert.equal(isPrivateHost('localhost'), true);
  assert.equal(isPrivateHost('metadata.google.internal'), true);
  assert.equal(isPrivateHost('service.local'), true);
  assert.equal(isPrivateHost('db.internal'), true);
  assert.equal(isPrivateHost('example.com'), false);
});

test('normalizeTargetUrl rejects bad schemes, credentials, and private targets while allowing host:port', () => {
  assert.equal(normalizeTargetUrl('ftp://example.com').status, 400);
  assert.equal(normalizeTargetUrl('file:///etc/passwd').status, 400);
  assert.equal(normalizeTargetUrl('gopher://127.0.0.1:6379').status, 400);
  assert.equal(normalizeTargetUrl('javascript:alert(1)').status, 400);
  assert.equal(normalizeTargetUrl('https://user:pass@example.com').status, 400);
  assert.equal(normalizeTargetUrl('http://169.254.169.254/latest/meta-data/').status, 403);
  assert.equal(normalizeTargetUrl('http://[::1]').status, 403);

  const barePort = normalizeTargetUrl('example.com:443');
  assert.equal(barePort.url?.href, 'https://example.com/');

  const valid = normalizeTargetUrl('https://cloudflare.com');
  assert.equal(valid.url?.hostname, 'cloudflare.com');
});

test('isValidDomainName validates RFC labels and DMARC underscore prefixes', () => {
  assert.equal(isValidDomainName('example.com'), true);
  assert.equal(isValidDomainName('_dmarc.example.com'), true);
  assert.equal(isValidDomainName('localhost'), false);
  assert.equal(isValidDomainName('127.0.0.1'), false);
  assert.equal(isValidDomainName('invalid..example.com'), false);
  assert.equal(isValidDomainName('bad domain.com'), false);
  assert.equal(ALLOWED_DNS_TYPES.has('TXT'), true);
  assert.equal(ALLOWED_DNS_TYPES.has('ANY'), false);
});

test('checkRateLimit enforces fixed-window max requests', () => {
  const key = `test-rate-${Date.now()}`;
  assert.equal(checkRateLimit(key, 2, 10_000).allowed, true);
  assert.equal(checkRateLimit(key, 2, 10_000).allowed, true);
  assert.equal(checkRateLimit(key, 2, 10_000).allowed, false);
});

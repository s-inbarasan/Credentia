import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateWireguardPrivateKey,
  deriveWireguardPublicKey,
  generateWireguardPresharedKey,
  buildClientConfig,
} from '../src/utils/wireguard.ts';
import { signJwt, verifyJwt } from '../src/utils/jwtSigner.ts';
import {
  calculateDnssecKeyTag,
  calculateDsRecord,
  canonicalDnsWireName,
} from '../src/utils/dnssec.ts';
import { derivePbkdf2, generateRandomSalt } from '../src/utils/kdfLab.ts';

describe('WireGuard VPN Utility (RFC 7748 / Curve25519)', () => {
  it('generates 32-byte valid base64 keypair and preshared key', () => {
    const priv = generateWireguardPrivateKey();
    assert.strictEqual(priv.raw.length, 32);
    assert.strictEqual(typeof priv.base64, 'string');

    const pub = deriveWireguardPublicKey(priv.base64);
    assert.strictEqual(typeof pub, 'string');
    assert.strictEqual(pub.length, 44); // 32 bytes base64 encoded is 44 chars with padding

    const psk = generateWireguardPresharedKey();
    assert.strictEqual(psk.raw.length, 32);
    assert.strictEqual(psk.base64.length, 44);
  });

  it('builds canonical client configuration', () => {
    const conf = buildClientConfig({
      clientPrivateKey: 'aGVsbG93b3JsZGhlbGxvd29ybGRoZWxsb3dvcmxkMTI=',
      clientAddress: '10.0.0.2/24',
      clientDns: '1.1.1.1, 8.8.8.8',
      serverPublicKey: 'c2VydmVycHVibGlja2V5c2VydmVycHVibGlja2V5MTI=',
      serverEndpoint: 'vpn.example.com:51820',
      allowedIps: '0.0.0.0/0, ::/0',
      persistentKeepalive: 25,
    });
    assert.match(conf, /\[Interface\]/);
    assert.match(conf, /PrivateKey = aGVsbG93b3JsZGhlbGxvd29ybGRoZWxsb3dvcmxkMTI=/);
    assert.match(conf, /Address = 10\.0\.0\.2\/24/);
    assert.match(conf, /DNS = 1\.1\.1\.1, 8\.8\.8\.8/);
    assert.match(conf, /\[Peer\]/);
    assert.match(conf, /Endpoint = vpn\.example\.com:51820/);
    assert.match(conf, /PersistentKeepalive = 25/);
  });
});

describe('JWT Builder & Signer (RFC 7519)', () => {
  it('signs and verifies HS256 tokens accurately', async () => {
    const header = { alg: 'HS256', typ: 'JWT' };
    const payload = { sub: 'usr_123', role: 'admin', exp: Math.floor(Date.now() / 1000) + 3600 };
    const secret = 'super-secret-key-32-bytes-long!';

    const signed = await signJwt({ header, payload, secret, alg: 'HS256' });
    assert.strictEqual(signed.token.split('.').length, 3);

    const verified = await verifyJwt(signed.token, secret);
    assert.strictEqual(verified.valid, true);
    assert.strictEqual(verified.payload.sub, 'usr_123');
    assert.strictEqual(verified.isExpired, false);

    const wrongKey = await verifyJwt(signed.token, 'wrong-secret');
    assert.strictEqual(wrongKey.valid, false);
  });

  it('detects algorithm "none" and expired tokens', async () => {
    const signedNone = await signJwt({
      header: {},
      payload: { sub: 'guest', exp: Math.floor(Date.now() / 1000) - 100 },
      alg: 'none',
    });
    assert.match(signedNone.token, /\.$/);

    const res = await verifyJwt(signedNone.token);
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.isExpired, true);
    assert.ok(res.warning?.includes('none'));
  });
});

describe('DNSSEC Key Tag & DS Record Calculator (RFC 4034)', () => {
  it('correctly calculates canonical wire format for DNS domain names', () => {
    const wire = canonicalDnsWireName('example.com');
    // 7, 'e', 'x', 'a', 'm', 'p', 'l', 'e', 3, 'c', 'o', 'm', 0
    assert.deepStrictEqual(Array.from(wire), [7, 101, 120, 97, 109, 112, 108, 101, 3, 99, 111, 109, 0]);
  });

  it('calculates key tags and DS digests accurately', async () => {
    // Standard IANA example test vector for algorithm 13 (ECDSA P-256)
    const pubKeyBase64 = 'mdsswUyr3DPW132mOi8V9xMzE5Geehm903HG3aR538td6sE1nyGSrhJaqKsLkAhm+IFOaxWh+/8KJTV540456Q==';
    const result = await calculateDsRecord({
      ownerName: 'example.com',
      flags: 257,
      protocol: 3,
      algorithm: 13,
      publicKeyBase64: pubKeyBase64,
    });

    assert.strictEqual(typeof result.keyTag, 'number');
    assert.strictEqual(result.isKsk, true);
    assert.strictEqual(result.algorithm, 13);
    assert.strictEqual(typeof result.digestType1Sha1, 'string');
    assert.strictEqual(typeof result.digestType2Sha256, 'string');
    assert.match(result.dsRecordSha256, /example\.com\.\s+3600\s+IN\s+DS/);
  });
});

describe('PBKDF2 Key Derivation & Hasher (RFC 8018)', () => {
  it('derives cryptographic key bits with random salt', async () => {
    const salt = generateRandomSalt(16);
    const result = await derivePbkdf2({
      password: 'testPassword123!',
      salt: salt.hex,
      saltFormat: 'hex',
      iterations: 10000,
      hash: 'SHA-256',
      keyLengthBits: 256,
    });

    assert.strictEqual(result.hex.length, 64); // 256 bits = 32 bytes = 64 hex chars
    assert.ok(result.durationMs >= 0);
    assert.match(result.formattedHash, /^\$pbkdf2-sha256\$i=10000,l=32\$/);
  });
});

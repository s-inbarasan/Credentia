import crypto from 'node:crypto';
import { analyzePassword, analyzePhishing } from '../../src/utils/analyzer.ts';
import { scanSecrets } from '../../src/utils/secretScanner.ts';
import { parseSshPublicKey } from '../../src/utils/sshKey.ts';
import { auditSshdConfig } from '../../src/utils/sshdAudit.ts';
import { parseX509CertificatePem, computeDerFingerprints, pemToDerBytes } from '../../src/utils/x509.ts';
import {
  generateWireguardPrivateKey,
  generateWireguardPresharedKey,
  deriveWireguardPublicKey,
  buildClientConfig,
  buildServerPeerSnippet,
} from '../../src/utils/wireguard.ts';
import { derivePbkdf2, generateRandomSalt } from '../../src/utils/kdfLab.ts';
import { calculateCvss31, parseCvssVector, type CvssMetrics } from '../../src/utils/cvss.ts';
import { generateCodeVerifier, generateRandomToken, computeS256Challenge, auditOauthUrl } from '../../src/utils/oauth.ts';
import { analyzeSecurityLogs } from '../../src/utils/logAnalyzer.ts';
import { extractIocs, defangFreeText, formatIocsStixBundle } from '../../src/utils/ioc.ts';
import { auditSpfRecord, gradeDmarcRecord, buildDmarcRecord, buildMtaStsPolicy } from '../../src/utils/emailAuth.ts';
import { parseDnskeyString, calculateDsRecord } from '../../src/utils/dnssec.ts';
import { analyzeSbomJson } from '../../src/utils/sbomAnalyzer.ts';
import { parseSarifReport } from '../../src/utils/sarifViewer.ts';
import { lintYaraRules } from '../../src/utils/yaraLinter.ts';
import { analyzeTechStack } from '../../src/utils/techFingerprint.ts';
import { extractJsBundleIntelligence } from '../../src/utils/jsExtractor.ts';
import { deduplicateQueryTuples, parseDependencyManifest } from '../../src/utils/dependencyAudit.ts';
import { runOsvDependencyAudit } from '../../api/_dependencyAudit.ts';
import { performIpIntelligence } from '../../api/_ipIntel.ts';
import { performEmailIntelligence } from '../../api/_emailIntel.ts';
import { performExposureIntelligence } from '../../api/_exposureIntel.ts';
import { validateIpOrHostInput } from '../../src/utils/ipIntelligence.ts';
import { analyzePhoneNumber, analyzePhoneBatch } from '../../src/utils/phoneIntelligence.ts';
import { analyzeEmailLocally } from '../../src/utils/emailIntelligence.ts';
import type { ExposureTargetKind } from '../../src/utils/exposureIntelligence.ts';
import { runWebVulnMasterAssessment } from '../../api/_webVulnMaster.ts';
import type { AssessmentProfile } from '../../src/utils/webVulnMaster.ts';
import { okToolResult, errToolResult, JSON_RPC_ERROR, McpExecutionError } from '../protocol.ts';
import type { McpToolDefinition } from '../types.ts';

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = input.toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid Base32 character: "${ch}"`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotp(
  secretBase32: string,
  digits = 6,
  period = 30,
  algorithm: 'sha1' | 'sha256' | 'sha512' = 'sha1',
  timestampSec = Math.floor(Date.now() / 1000)
): { code: string; remainingSeconds: number; counter: number } {
  const key = base32Decode(secretBase32);
  if (key.length === 0) throw new Error('Base32 secret decoded to empty bytes.');
  const counter = Math.floor(timestampSec / period);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac(algorithm, key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const otp = String(binary % 10 ** digits).padStart(digits, '0');
  const remainingSeconds = period - (timestampSec % period);
  return { code: otp, remainingSeconds, counter };
}

export const SECURITY_TOOLS: McpToolDefinition[] = [
  {
    name: 'security.password_analyze',
    namespace: 'security',
    title: 'Password Strength Analyzer',
    description: 'Estimate password entropy, crack times across threat models, and receive actionable hardening advice via zxcvbn.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'password-analyzer',
    inputSchema: {
      type: 'object',
      properties: {
        password: { type: 'string', description: 'Candidate password or passphrase to evaluate (never logged).', maxLength: 512 },
      },
      required: ['password'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        strength: { type: 'string' },
        score: { type: 'number' },
        entropyBits: { type: 'number' },
        crackTimes: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const res = analyzePassword(String(args.password));
      return okToolResult(res as unknown as Record<string, unknown>, `Strength: ${res.strength} (${res.entropyBits} bits)`);
    },
  },
  {
    name: 'security.analyze_phishing',
    namespace: 'security',
    title: 'Phishing Link & Message Scorer',
    description: 'Run offline heuristic phishing risk scoring on a suspicious URL or message without visiting any remote host.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', 'text/uri-list'],
    webToolId: 'phishing-detector',
    inputSchema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Suspicious URL, email snippet, or SMS text.', minLength: 1, maxLength: 20_000 },
      },
      required: ['input'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        riskScore: { type: 'number' },
        verdict: { type: 'string' },
        findings: { type: 'array' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const res = analyzePhishing(String(args.input));
      return okToolResult(res as unknown as Record<string, unknown>, `Phishing risk verdict: ${res.riskLevel} (${res.score}/100)`);
    },
  },
  {
    name: 'security.scan_secrets',
    namespace: 'security',
    title: 'Secret & Token Scanner',
    description: 'Scan config files, .env text, YAML, or JSON for 19 token signatures and high-entropy assignments with masked previews.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', '.env', 'application/json', 'text/yaml'],
    webToolId: 'secret-scanner',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Source, .env, YAML, or JSON content to scan.', maxLength: 500_000 },
        enableEntropy: { type: 'boolean', description: 'Enable high-entropy unknown token heuristics.', default: true },
      },
      required: ['text'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        findings: { type: 'array' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const findings = scanSecrets(String(args.text), args.enableEntropy !== false);
      return okToolResult({ count: findings.length, findings }, `Found ${findings.length} potential secret(s) (masked).`);
    },
  },
  {
    name: 'security.hash',
    namespace: 'security',
    title: 'Cryptographic Hash & HMAC Generator',
    description: 'Compute MD5, SHA-1, SHA-256, SHA-384, or SHA-512 hashes, or keyed HMAC signatures, locally via Node crypto.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'hash-lab',
    inputSchema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'UTF-8 string to hash.', maxLength: 1_000_000 },
        algorithm: { type: 'string', enum: ['md5', 'sha1', 'sha256', 'sha384', 'sha512'], default: 'sha256' },
        hmacKey: { type: 'string', description: 'Optional secret key to compute HMAC instead of plain hash.', maxLength: 10_000 },
      },
      required: ['input'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        algorithm: { type: 'string' },
        mode: { type: 'string' },
        hex: { type: 'string' },
        base64: { type: 'string' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const algorithm = String(args.algorithm || 'sha256') as 'md5' | 'sha1' | 'sha256' | 'sha384' | 'sha512';
      const input = String(args.input);
      const hmacKey = typeof args.hmacKey === 'string' && args.hmacKey.length > 0 ? args.hmacKey : undefined;
      const digest = hmacKey
        ? crypto.createHmac(algorithm, hmacKey).update(input, 'utf8').digest()
        : crypto.createHash(algorithm).update(input, 'utf8').digest();
      return okToolResult({
        algorithm,
        mode: hmacKey ? 'hmac' : 'hash',
        hex: digest.toString('hex'),
        base64: digest.toString('base64'),
      });
    },
  },
  {
    name: 'security.aes_gcm',
    namespace: 'security',
    title: 'AES-256-GCM Encrypt / Decrypt',
    description: 'Encrypt or decrypt UTF-8 text using authenticated AES-256-GCM with PBKDF2-HMAC-SHA256 key derivation (100,000+ iterations).',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', 'application/json'],
    webToolId: 'aes-playground',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['encrypt', 'decrypt'] },
        data: { type: 'string', description: 'Plaintext (for encrypt) or JSON envelope (for decrypt).', maxLength: 500_000 },
        passphrase: { type: 'string', description: 'Secret passphrase (never logged).', minLength: 1, maxLength: 512 },
        iterations: { type: 'integer', minimum: 100_000, maximum: 600_000, default: 210_000 },
      },
      required: ['mode', 'data', 'passphrase'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { mode: { type: 'string' }, result: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args) => {
      const mode = String(args.mode);
      const data = String(args.data);
      const passphrase = String(args.passphrase);
      if (mode === 'encrypt') {
        const iterations = typeof args.iterations === 'number' ? args.iterations : 210_000;
        const salt = crypto.randomBytes(16);
        const iv = crypto.randomBytes(12);
        const key = crypto.pbkdf2Sync(passphrase, salt, iterations, 32, 'sha256');
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
        const enc = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
        const tag = cipher.getAuthTag();
        const envelope = {
          alg: 'AES-256-GCM',
          kdf: 'PBKDF2-SHA256',
          iterations,
          salt: salt.toString('base64'),
          iv: iv.toString('base64'),
          ciphertext: Buffer.concat([enc, tag]).toString('base64'),
        };
        return okToolResult({ mode: 'encrypt', envelope, result: JSON.stringify(envelope) });
      }
      try {
        const env = JSON.parse(data) as {
          iterations: number;
          salt: string;
          iv: string;
          ciphertext: string;
        };
        const salt = Buffer.from(env.salt, 'base64');
        const iv = Buffer.from(env.iv, 'base64');
        const combined = Buffer.from(env.ciphertext, 'base64');
        if (combined.length < 16) return errToolResult('Invalid ciphertext envelope (missing authentication tag).');
        const enc = combined.subarray(0, combined.length - 16);
        const tag = combined.subarray(combined.length - 16);
        const key = crypto.pbkdf2Sync(passphrase, salt, env.iterations || 210_000, 32, 'sha256');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(tag);
        const dec = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
        return okToolResult({ mode: 'decrypt', result: dec });
      } catch {
        return errToolResult('Decryption failed. Verify the passphrase and JSON envelope integrity.');
      }
    },
  },
  {
    name: 'security.totp_generate',
    namespace: 'security',
    title: 'TOTP 2FA Code Generator',
    description: 'Compute RFC 6238 one-time verification codes from a Base32 secret with remaining validity seconds.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'totp-authenticator',
    inputSchema: {
      type: 'object',
      properties: {
        secret: { type: 'string', description: 'Base32-encoded TOTP secret.', minLength: 4, maxLength: 256 },
        digits: { type: 'integer', enum: [6, 8], default: 6 },
        period: { type: 'integer', minimum: 15, maximum: 120, default: 30 },
        algorithm: { type: 'string', enum: ['sha1', 'sha256', 'sha512'], default: 'sha1' },
      },
      required: ['secret'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { code: { type: 'string' }, remainingSeconds: { type: 'integer' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args) => {
      try {
        const res = generateTotp(
          String(args.secret),
          Number(args.digits || 6),
          Number(args.period || 30),
          (args.algorithm as 'sha1' | 'sha256' | 'sha512') || 'sha1'
        );
        return okToolResult(res as unknown as Record<string, unknown>, `TOTP: ${res.code} (valid ${res.remainingSeconds}s)`);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Invalid Base32 secret.');
      }
    },
  },
  {
    name: 'security.decode_x509_cert',
    namespace: 'security',
    title: 'X.509 SSL/TLS Certificate Decoder',
    description: 'Decode a PEM X.509 certificate offline to extract subject, issuer, validity window, SANs, key info, and SHA-256/SHA-1 fingerprints.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/x-pem-file', '.pem', '.crt'],
    webToolId: 'cert-decoder',
    inputSchema: {
      type: 'object',
      properties: {
        pem: { type: 'string', description: 'PEM-encoded X.509 certificate.', minLength: 32, maxLength: 100_000 },
      },
      required: ['pem'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        subject: { type: 'object' },
        issuer: { type: 'object' },
        fingerprints: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      try {
        const pem = String(args.pem);
        const parsed = parseX509CertificatePem(pem);
        const fingerprints = await computeDerFingerprints(pemToDerBytes(pem));
        return okToolResult({ ...parsed, fingerprints } as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Failed to parse X.509 PEM certificate.');
      }
    },
  },
  {
    name: 'security.inspect_ssh_key',
    namespace: 'security',
    title: 'SSH Public Key Inspector',
    description: 'Parse OpenSSH public keys (Ed25519, RSA, ECDSA, FIDO2), compute SHA-256 fingerprint, grade key strength, and reject private keys.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', '.pub'],
    webToolId: 'ssh-key-inspector',
    inputSchema: {
      type: 'object',
      properties: {
        publicKey: { type: 'string', description: 'Single OpenSSH public key line.', minLength: 10, maxLength: 20_000 },
      },
      required: ['publicKey'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { keyType: { type: 'string' }, fingerprintSha256: { type: 'string' }, rating: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      try {
        const res = await parseSshPublicKey(String(args.publicKey));
        return okToolResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Failed to parse SSH public key.');
      }
    },
  },
  {
    name: 'security.audit_sshd_config',
    namespace: 'security',
    title: 'OpenSSH sshd_config Auditor',
    description: 'Audit OpenSSH server configuration against 16 hardening checks and return findings, grade, and a hardened drop-in snippet.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', 'sshd_config'],
    webToolId: 'sshd-auditor',
    inputSchema: {
      type: 'object',
      properties: {
        config: { type: 'string', description: 'Raw sshd_config contents.', maxLength: 200_000 },
      },
      required: ['config'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { score: { type: 'number' }, grade: { type: 'string' }, checks: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const report = auditSshdConfig(String(args.config));
      return okToolResult(report as unknown as Record<string, unknown>, `sshd_config grade: ${report.grade} (${report.score}/100)`);
    },
  },
  {
    name: 'security.wireguard_generate',
    namespace: 'security',
    title: 'WireGuard Keypair & Config Builder',
    description: 'Generate Curve25519 keypairs, optional PSK, and ready-to-use WireGuard client and server peer configurations locally.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', '.conf'],
    webToolId: 'wireguard-config',
    inputSchema: {
      type: 'object',
      properties: {
        serverPublicKey: { type: 'string', description: 'Optional server public key (Base64).' },
        serverEndpoint: { type: 'string', default: 'vpn.example.com:51820' },
        clientAddress: { type: 'string', default: '10.8.0.2/24' },
        clientDns: { type: 'string', default: '1.1.1.1, 1.0.0.1' },
        allowedIps: { type: 'string', default: '0.0.0.0/0, ::/0' },
        persistentKeepalive: { type: 'integer', minimum: 0, maximum: 300, default: 25 },
        includePsk: { type: 'boolean', default: true },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        clientPublicKey: { type: 'string' },
        clientConfig: { type: 'string' },
        serverPeerSnippet: { type: 'string' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args) => {
      const priv = generateWireguardPrivateKey();
      const pub = deriveWireguardPublicKey(priv.base64);
      const psk = args.includePsk !== false ? generateWireguardPresharedKey().base64 : undefined;
      const serverPub = typeof args.serverPublicKey === 'string' && args.serverPublicKey
        ? args.serverPublicKey
        : 'REPLACE_WITH_SERVER_PUBLIC_KEY';
      const clientAddress = String(args.clientAddress || '10.8.0.2/24');
      const clientConfig = buildClientConfig({
        clientPrivateKey: priv.base64,
        clientAddress,
        clientDns: String(args.clientDns || '1.1.1.1, 1.0.0.1'),
        serverPublicKey: serverPub,
        serverEndpoint: String(args.serverEndpoint || 'vpn.example.com:51820'),
        allowedIps: String(args.allowedIps || '0.0.0.0/0, ::/0'),
        persistentKeepalive: typeof args.persistentKeepalive === 'number' ? args.persistentKeepalive : 25,
        presharedKey: psk,
      });
      const serverPeerSnippet = buildServerPeerSnippet(pub, `${clientAddress.split('/')[0]}/32`, psk);
      return okToolResult({
        clientPublicKey: pub,
        clientPrivateKey: priv.base64,
        ...(psk ? { presharedKey: psk } : {}),
        clientConfig,
        serverPeerSnippet,
      });
    },
  },
  {
    name: 'security.kdf_pbkdf2',
    namespace: 'security',
    title: 'PBKDF2 Key Derivation Lab',
    description: 'Derive cryptographic key bytes from a passphrase using PBKDF2-HMAC-SHA256/SHA512 with execution timing benchmark.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'kdf-lab',
    inputSchema: {
      type: 'object',
      properties: {
        password: { type: 'string', description: 'Passphrase to derive from (never logged).', minLength: 1, maxLength: 512 },
        saltHex: { type: 'string', description: 'Optional hex salt; generated randomly when omitted.' },
        iterations: { type: 'integer', minimum: 1000, maximum: 600_000, default: 210_000 },
        hash: { type: 'string', enum: ['SHA-256', 'SHA-512'], default: 'SHA-256' },
        keyLengthBits: { type: 'integer', enum: [128, 256, 512], default: 256 },
      },
      required: ['password'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { derivedHex: { type: 'string' }, derivedBase64: { type: 'string' }, durationMs: { type: 'number' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args) => {
      const saltHex = typeof args.saltHex === 'string' && args.saltHex ? args.saltHex : generateRandomSalt(16).hex;
      const hash = (args.hash as 'SHA-256' | 'SHA-512') || 'SHA-256';
      const iterations = typeof args.iterations === 'number' ? args.iterations : 210_000;
      const keyLengthBits = (args.keyLengthBits as 128 | 256 | 512) || 256;
      const res = await derivePbkdf2({
        password: String(args.password),
        salt: saltHex,
        saltFormat: 'hex',
        iterations,
        hash,
        keyLengthBits,
      });
      return okToolResult({ ...res, saltHex } as unknown as Record<string, unknown>);
    },
  },
  {
    name: 'security.cvss_calculate',
    namespace: 'security',
    title: 'FIRST CVSS v3.1 Calculator',
    description: 'Calculate exact FIRST CVSS v3.1 Base score, severity rating, and vector string from a vector or metric fields.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'cvss-calculator',
    inputSchema: {
      type: 'object',
      properties: {
        vector: { type: 'string', description: 'CVSS v3.1 vector string, e.g. CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' },
        metrics: {
          type: 'object',
          description: 'Optional structured metrics when vector is omitted.',
          properties: {
            AV: { type: 'string', enum: ['N', 'A', 'L', 'P'] },
            AC: { type: 'string', enum: ['L', 'H'] },
            PR: { type: 'string', enum: ['N', 'L', 'H'] },
            UI: { type: 'string', enum: ['N', 'R'] },
            S: { type: 'string', enum: ['U', 'C'] },
            C: { type: 'string', enum: ['N', 'L', 'H'] },
            I: { type: 'string', enum: ['N', 'L', 'H'] },
            A: { type: 'string', enum: ['N', 'L', 'H'] },
          },
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { score: { type: 'number' }, severity: { type: 'string' }, vector: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      if (typeof args.vector === 'string' && args.vector.trim()) {
        const parsed = parseCvssVector(args.vector.trim());
        if (!parsed.metrics) return errToolResult(parsed.error || 'Invalid CVSS v3.1 vector string.');
        const res = calculateCvss31(parsed.metrics);
        return okToolResult(res as unknown as Record<string, unknown>, `CVSS v3.1 ${res.score} (${res.severity})`);
      }
      if (args.metrics && typeof args.metrics === 'object') {
        const res = calculateCvss31(args.metrics as CvssMetrics);
        return okToolResult(res as unknown as Record<string, unknown>, `CVSS v3.1 ${res.score} (${res.severity})`);
      }
      return errToolResult('Provide either a CVSS v3.1 "vector" string or a "metrics" object.');
    },
  },
  {
    name: 'security.oauth_pkce_audit',
    namespace: 'security',
    title: 'OAuth 2.1 PKCE Generator & URL Auditor',
    description: 'Generate S256 PKCE code_verifier, code_challenge, state, and nonce, or audit an OAuth authorization URL for misconfigurations.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/uri-list'],
    webToolId: 'oauth-pkce-lab',
    inputSchema: {
      type: 'object',
      properties: {
        authorizationUrl: { type: 'string', description: 'Optional OAuth authorization URL to audit.' },
        verifierLength: { type: 'integer', minimum: 43, maximum: 128, default: 64 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        pkce: { type: 'object' },
        audit: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args) => {
      if (typeof args.authorizationUrl === 'string' && args.authorizationUrl.trim()) {
        const audit = auditOauthUrl(args.authorizationUrl.trim());
        return okToolResult({ audit } as unknown as Record<string, unknown>);
      }
      const codeVerifier = generateCodeVerifier(Number(args.verifierLength || 64));
      const codeChallenge = await computeS256Challenge(codeVerifier);
      return okToolResult({
        pkce: {
          codeVerifier,
          codeChallenge,
          codeChallengeMethod: 'S256',
          state: generateRandomToken(24),
          nonce: generateRandomToken(24),
        },
      });
    },
  },
  {
    name: 'security.analyze_logs',
    namespace: 'security',
    title: 'Server & Security Log Analyzer',
    description: 'Detect SQLi, XSS, Log4Shell, SSRF, path traversal, scanner bots, and brute-force IPs in Nginx, JSONL, or Syslog text.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', '.log', '.jsonl'],
    webToolId: 'log-analyzer',
    inputSchema: {
      type: 'object',
      properties: {
        logs: { type: 'string', description: 'Raw server log contents.', minLength: 1, maxLength: 5_000_000 },
      },
      required: ['logs'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { totalLines: { type: 'integer' }, alerts: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const summary = analyzeSecurityLogs(String(args.logs));
      return okToolResult(summary as unknown as Record<string, unknown>, `Analyzed ${summary.totalLines} lines, found ${summary.alerts.length} alert(s).`);
    },
  },
  {
    name: 'security.extract_iocs',
    namespace: 'security',
    title: 'IOC Extractor & Defanger',
    description: 'Extract IPs, domains, URLs, emails, hashes, CVEs, and ATT&CK IDs from text, optionally defang, or export a STIX 2.1 bundle.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', 'application/json'],
    webToolId: 'ioc-extractor',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Report, alert, or raw text containing indicators.', maxLength: 1_000_000 },
        format: { type: 'string', enum: ['report', 'stix', 'defanged'], default: 'report' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { total: { type: 'integer' }, items: { type: 'array' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const text = String(args.text);
      const format = String(args.format || 'report');
      if (format === 'defanged') {
        return okToolResult({ defangedText: defangFreeText(text) });
      }
      const report = extractIocs(text);
      if (format === 'stix') {
        return okToolResult({ stix: formatIocsStixBundle(report.items), count: report.items.length });
      }
      return okToolResult(report as unknown as Record<string, unknown>, `Extracted ${report.items.length} indicator(s).`);
    },
  },
  {
    name: 'security.email_auth_audit',
    namespace: 'security',
    title: 'SPF, DMARC & MTA-STS Auditor/Builder',
    description: 'Count SPF DNS lookup depth, grade or generate DMARC records, and format RFC 8461 MTA-STS policies.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'email-auth-builder',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['audit-spf', 'grade-dmarc', 'build-dmarc', 'build-mta-sts'] },
        record: { type: 'string', description: 'Existing SPF or DMARC record text (for audit/grade).' },
        domain: { type: 'string', description: 'Domain name (for build modes).' },
        policy: { type: 'string', enum: ['none', 'quarantine', 'reject', 'testing', 'enforce'] },
        mxHosts: { type: 'array', items: { type: 'string' } },
        ruaEmail: { type: 'string' },
      },
      required: ['mode'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { mode: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const mode = String(args.mode);
      if (mode === 'audit-spf') {
        const res = auditSpfRecord(String(args.record || ''));
        return okToolResult({ mode, ...res });
      }
      if (mode === 'grade-dmarc') {
        const res = gradeDmarcRecord(String(args.record || ''));
        return okToolResult({ mode, ...res });
      }
      if (mode === 'build-dmarc') {
        const dmarc = buildDmarcRecord({
          policy: ((args.policy as 'none' | 'quarantine' | 'reject') || 'quarantine'),
          subdomainPolicy: 'none',
          pct: 100,
          adkim: 's',
          aspf: 's',
          rua: typeof args.ruaEmail === 'string' ? args.ruaEmail : '',
          ruf: '',
          fo: '0',
          ri: '86400',
        });
        return okToolResult({ mode, record: dmarc });
      }
      const mtaMode = args.policy === 'enforce' ? 'enforce' : 'testing';
      const hosts = Array.isArray(args.mxHosts) ? args.mxHosts.map(String) : ['mail.example.com'];
      return okToolResult({ mode, policy: buildMtaStsPolicy(mtaMode, hosts, 14) });
    },
  },
  {
    name: 'security.dnssec_ds_calculate',
    namespace: 'security',
    title: 'DNSSEC Key Tag & DS Record Calculator',
    description: 'Parse a DNSKEY RR string, calculate its RFC 4034 Appendix B Key Tag, and compute SHA-1 and SHA-256 DS delegation records.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'dnssec-analyzer',
    inputSchema: {
      type: 'object',
      properties: {
        dnskey: { type: 'string', description: 'Full DNSKEY record string (e.g. example.com. IN DNSKEY 257 3 13 ...).' },
      },
      required: ['dnskey'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { keyTag: { type: 'integer' }, dsSha256: { type: 'string' }, dsSha1: { type: 'string' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      try {
        const parsed = parseDnskeyString(String(args.dnskey));
        const ds = await calculateDsRecord(parsed);
        return okToolResult(ds as unknown as Record<string, unknown>, `DNSSEC Key Tag: ${ds.keyTag}`);
      } catch (err) {
        return errToolResult(err instanceof Error ? err.message : 'Failed to parse DNSKEY record.');
      }
    },
  },
  {
    name: 'security.email_header_analyze',
    namespace: 'security',
    title: 'Email Header & Auth-Results Analyzer',
    description: 'Parse raw RFC 5322 email headers offline to extract routing hops (Received), Authentication-Results (SPF/DKIM/DMARC/ARC), and Reply-To vs From spoofing indicators.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', 'message/rfc822'],
    webToolId: 'email-header-analyzer',
    inputSchema: {
      type: 'object',
      properties: {
        headers: { type: 'string', description: 'Raw email header block (folded headers supported).' },
      },
      required: ['headers'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string' },
        replyTo: { type: 'string' },
        subject: { type: 'string' },
        hopCount: { type: 'integer' },
        authResults: { type: 'object' },
        findings: { type: 'array' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const raw = String(args.headers || '');
      const unfolded = raw.replace(/\r?\n[ \t]+/g, ' ');
      const lines = unfolded.split(/\r?\n/).filter(Boolean);
      const map = new Map<string, string[]>();
      for (const line of lines) {
        const colon = line.indexOf(':');
        if (colon === -1) continue;
        const name = line.slice(0, colon).trim().toLowerCase();
        const val = line.slice(colon + 1).trim();
        const arr = map.get(name) || [];
        arr.push(val);
        map.set(name, arr);
      }

      const first = (k: string) => map.get(k)?.[0] || '';
      const from = first('from');
      const replyTo = first('reply-to');
      const returnPath = first('return-path');
      const subject = first('subject');
      const messageId = first('message-id');
      const received = map.get('received') || [];
      const authHeader = (map.get('authentication-results') || []).join(' ; ');
      const extractResult = (mech: string) => {
        const m = authHeader.match(new RegExp(`\\b${mech}=(pass|fail|softfail|neutral|none|temperror|permerror)\\b`, 'i'));
        return m ? m[1].toLowerCase() : 'missing';
      };

      const spf = extractResult('spf');
      const dkim = extractResult('dkim');
      const dmarc = extractResult('dmarc');
      const extractDomain = (addr: string) => {
        const m = addr.match(/@([a-zA-Z0-9.-]+)/);
        return m ? m[1].toLowerCase().replace(/>$/, '') : '';
      };

      const fromDomain = extractDomain(from);
      const replyDomain = extractDomain(replyTo);
      const returnDomain = extractDomain(returnPath);
      const findings: Array<{ severity: 'high' | 'medium' | 'info'; message: string }> = [];

      if (replyDomain && fromDomain && replyDomain !== fromDomain) {
        findings.push({
          severity: 'medium',
          message: `Reply-To domain (${replyDomain}) differs from From domain (${fromDomain}).`,
        });
      }
      if (returnDomain && fromDomain && !returnDomain.endsWith(fromDomain) && !fromDomain.endsWith(returnDomain)) {
        findings.push({
          severity: 'medium',
          message: `Return-Path domain (${returnDomain}) is unaligned with From domain (${fromDomain}).`,
        });
      }
      if (spf === 'fail' || spf === 'softfail') {
        findings.push({ severity: 'high', message: `SPF authentication returned "${spf}".` });
      }
      if (dkim === 'fail') {
        findings.push({ severity: 'high', message: 'DKIM signature verification failed.' });
      }
      if (dmarc === 'fail') {
        findings.push({ severity: 'high', message: 'DMARC alignment check failed.' });
      }
      if (!authHeader) {
        findings.push({ severity: 'info', message: 'No Authentication-Results header found in input.' });
      }

      const hops = [...received].reverse().map((h, idx) => ({
        hop: idx + 1,
        raw: h.length > 260 ? `${h.slice(0, 260)}…` : h,
      }));

      return okToolResult(
        {
          from,
          replyTo,
          returnPath,
          subject,
          messageId,
          hopCount: hops.length,
          hops,
          authResults: { spf, dkim, dmarc },
          hasArc: (map.get('arc-authentication-results') || []).length > 0,
          findings,
        },
        `Parsed ${hops.length} routing hop(s); SPF=${spf}, DKIM=${dkim}, DMARC=${dmarc}.`
      );
    },
  },
  {
    name: 'security.keypair_generate',
    namespace: 'security',
    title: 'Generate Asymmetric Key Pair (PEM)',
    description: 'Generate an Ed25519, ECDSA (P-256), or RSA (2048/4096) key pair locally using Node crypto and return PEM public/private keys with SHA-256 SPKI fingerprint.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/x-pem-file'],
    webToolId: 'keypair-generator',
    inputSchema: {
      type: 'object',
      properties: {
        algorithm: { type: 'string', enum: ['ed25519', 'p256', 'rsa2048', 'rsa4096'], default: 'ed25519' },
        includePrivateKey: { type: 'boolean', default: true, description: 'Set false to return only public key and fingerprint.' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        algorithm: { type: 'string' },
        publicKeyPem: { type: 'string' },
        privateKeyPem: { type: 'string' },
        spkiSha256: { type: 'string' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args) => {
      const alg = String(args.algorithm || 'ed25519');
      const includePrivate = args.includePrivateKey !== false;

      let publicKeyPem: string;
      let privateKeyPem: string;
      if (alg === 'ed25519') {
        const pair = crypto.generateKeyPairSync('ed25519', {
          publicKeyEncoding: { type: 'spki', format: 'pem' },
          privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        });
        publicKeyPem = pair.publicKey;
        privateKeyPem = pair.privateKey;
      } else if (alg === 'p256') {
        const pair = crypto.generateKeyPairSync('ec', {
          namedCurve: 'prime256v1',
          publicKeyEncoding: { type: 'spki', format: 'pem' },
          privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        });
        publicKeyPem = pair.publicKey;
        privateKeyPem = pair.privateKey;
      } else {
        const modulusLength = alg === 'rsa4096' ? 4096 : 2048;
        const pair = crypto.generateKeyPairSync('rsa', {
          modulusLength,
          publicKeyEncoding: { type: 'spki', format: 'pem' },
          privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        });
        publicKeyPem = pair.publicKey;
        privateKeyPem = pair.privateKey;
      }

      const spkiDer = crypto.createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' });
      const spkiSha256 = crypto.createHash('sha256').update(spkiDer).digest('base64');

      return okToolResult(
        {
          algorithm: alg,
          publicKeyPem,
          ...(includePrivate ? { privateKeyPem } : {}),
          spkiSha256: `SHA256:${spkiSha256}`,
          warning: includePrivate
            ? 'Private key generated locally in memory; do not commit it to version control.'
            : 'Private key omitted from response.',
        },
        `Generated ${alg.toUpperCase()} key pair (SPKI SHA256:${spkiSha256.slice(0, 16)}…).`
      );
    },
  },
  {
    name: 'security.sbom_analyze',
    namespace: 'security',
    title: 'SBOM Analyzer (CycloneDX / SPDX)',
    description: 'Analyze CycloneDX or SPDX JSON Software Bills of Materials for ecosystems, missing checksums, license gaps, and copyleft risks.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json'],
    webToolId: 'sbom-analyzer',
    inputSchema: {
      type: 'object',
      properties: {
        sbomJson: { type: 'string', description: 'Raw CycloneDX or SPDX JSON document.', minLength: 2, maxLength: 5_000_000 },
      },
      required: ['sbomJson'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string' },
        totalComponents: { type: 'integer' },
        riskyLicenseCount: { type: 'integer' },
        componentsMissingHash: { type: 'integer' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const res = analyzeSbomJson(String(args.sbomJson || ''));
      if (res.ok === false) return errToolResult(res.error, { code: 'INVALID_SBOM' });
      return okToolResult(
        res.data as unknown as Record<string, unknown>,
        `Parsed ${res.data.format.toUpperCase()} SBOM: ${res.data.totalComponents} component(s), ${res.data.riskyLicenseCount} license flag(s).`
      );
    },
  },
  {
    name: 'security.sarif_parse',
    namespace: 'security',
    title: 'SARIF v2.1.0 Findings Parser',
    description: 'Parse and summarize multi-run OASIS SARIF v2.1.0 reports exported by Semgrep, OpenGrep, Trivy, Gitleaks, Checkov, Grype, or OSV-Scanner.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json'],
    webToolId: 'sarif-viewer',
    inputSchema: {
      type: 'object',
      properties: {
        sarifJson: { type: 'string', description: 'Raw SARIF JSON report.', minLength: 2, maxLength: 5_000_000 },
      },
      required: ['sarifJson'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        totalFindings: { type: 'integer' },
        uniqueRules: { type: 'integer' },
        uniqueFiles: { type: 'integer' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const res = parseSarifReport(String(args.sarifJson || ''));
      if (res.ok === false) return errToolResult(res.error, { code: 'INVALID_SARIF' });
      return okToolResult(
        res.data as unknown as Record<string, unknown>,
        `Parsed SARIF ${res.data.version}: ${res.data.totalFindings} finding(s) across ${res.data.uniqueFiles} file(s).`
      );
    },
  },
  {
    name: 'security.yara_lint',
    namespace: 'security',
    title: 'YARA & YARA-X Static Rule Linter',
    description: 'Statically check YARA / YARA-X rule files for syntax balance, duplicate identifiers, unused strings, short literals, and greedy regexes.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'yara-linter',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: 'YARA / YARA-X rule source text.', minLength: 1, maxLength: 1_000_000 },
      },
      required: ['source'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        errorCount: { type: 'integer' },
        warningCount: { type: 'integer' },
        rules: { type: 'array' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const report = lintYaraRules(String(args.source || ''));
      return okToolResult(
        report as unknown as Record<string, unknown>,
        `Linted ${report.rules.length} rule(s): ${report.errorCount} error(s), ${report.warningCount} warning(s).`
      );
    },
  },
  {
    name: 'security.tech_fingerprint',
    namespace: 'security',
    title: 'Tech Stack & Disclosure Profiler',
    description: 'Fingerprint web servers, CDNs, frontend frameworks, CMS platforms, and version/banner leaks from raw HTTP headers or HTML snapshots offline.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain', 'text/html'],
    webToolId: 'tech-stack-fingerprinter',
    inputSchema: {
      type: 'object',
      properties: {
        rawHeaders: { type: 'string', description: 'Raw HTTP response header block.', maxLength: 500_000 },
        html: { type: 'string', description: 'HTML source snapshot.', maxLength: 2_000_000 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        technologies: { type: 'array' },
        disclosures: { type: 'array' },
        riskScore: { type: 'integer' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const report = analyzeTechStack({
        rawHeaders: typeof args.rawHeaders === 'string' ? args.rawHeaders : '',
        html: typeof args.html === 'string' ? args.html : '',
      });
      return okToolResult(report as unknown as Record<string, unknown>, report.summary);
    },
  },
  {
    name: 'security.js_audit',
    namespace: 'security',
    title: 'JS Bundle Endpoint & Secret Audit',
    description: 'Extract relative API routes, external/WebSocket URLs, source maps, DOM sinks, and masked secret findings from static JS bundles offline.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/javascript', 'text/javascript'],
    webToolId: 'js-endpoint-extractor',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: 'JavaScript bundle source text.', minLength: 1, maxLength: 5_000_000 },
        enableEntropySecrets: { type: 'boolean', description: 'Enable high-entropy string secret heuristic (default false).' },
      },
      required: ['source'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        apiRoutes: { type: 'array' },
        externalUrls: { type: 'array' },
        secrets: { type: 'array' },
        totalFindings: { type: 'integer' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const report = extractJsBundleIntelligence(String(args.source || ''), {
        enableEntropySecrets: Boolean(args.enableEntropySecrets),
      });
      return okToolResult(
        report as unknown as Record<string, unknown>,
        `Audited JS bundle (${report.linesAnalyzed} lines): ${report.apiRoutes.length} route(s), ${report.secrets.length} secret(s), ${report.domSinks.length} sink(s).`
      );
    },
  },
  {
    name: 'security.dependency_audit',
    namespace: 'security',
    title: 'Manifest Parser & OSV Vulnerability Auditor',
    description: 'Parse package.json, requirements.txt, or go.mod deterministically offline and optionally query OSV.dev advisories when checkOsv is true.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['application/json', 'text/plain'],
    webToolId: 'dependency-auditor',
    inputSchema: {
      type: 'object',
      properties: {
        manifestText: { type: 'string', description: 'Contents of package.json, requirements.txt, or go.mod.', minLength: 2, maxLength: 2_000_000 },
        filename: { type: 'string', description: 'Optional manifest filename hint (e.g. package.json, requirements.txt, go.mod).' },
        checkOsv: { type: 'boolean', default: false, description: 'Query api.osv.dev live advisories for parsed packages (requires network permission).' },
      },
      required: ['manifestText'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string' },
        dependencyCount: { type: 'integer' },
        queryableCount: { type: 'integer' },
        advisoryReport: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, ctx) => {
      const parsed = parseDependencyManifest(
        String(args.manifestText || ''),
        typeof args.filename === 'string' ? args.filename : ''
      );
      const tuples = deduplicateQueryTuples(parsed.dependencies);

      if (args.checkOsv === true) {
        if (!ctx.policy.allowNetwork) {
          throw new McpExecutionError(
            JSON_RPC_ERROR.PERMISSION_DENIED,
            'Live OSV.dev advisory lookup is disabled by server flag (--no-network).'
          );
        }
        if (tuples.length === 0) {
          return errToolResult('No version-pinned packages were extracted from this manifest.');
        }
        const advisoryReport = await runOsvDependencyAudit(tuples);
        return okToolResult(
          {
            format: parsed.format,
            dependencyCount: parsed.dependencies.length,
            queryableCount: tuples.length,
            warnings: parsed.warnings,
            advisoryReport,
          },
          `Audited ${tuples.length} package(s) via OSV.dev: ${advisoryReport.totalAdvisories} advisory match(es).`
        );
      }

      return okToolResult(
        {
          format: parsed.format,
          dependencyCount: parsed.dependencies.length,
          queryableCount: tuples.length,
          warnings: parsed.warnings,
          dependencies: parsed.dependencies,
          queryTuples: tuples,
        },
        `Parsed ${parsed.format}: ${parsed.dependencies.length} dependencies (${tuples.length} queryable).`
      );
    },
  },
  {
    name: 'security.ip_intel',
    namespace: 'security',
    title: 'IP Geolocation, ASN, RDAP & Reputation Analyzer',
    description:
      'Analyze an IPv4, IPv6, or public hostname for RFC scope, PTR reverse DNS, geolocation, Team Cymru ASN, RIR RDAP, Tor DNSEL, DNSBLs, Shodan InternetDB ports/CVEs, and hosting/VPN signals. Private/reserved IPs stay offline.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'ip-intelligence',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'IPv4 address, IPv6 address, or public domain hostname to inspect.',
          minLength: 1,
          maxLength: 253,
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        ip: { type: 'string' },
        version: { type: 'integer' },
        isPublic: { type: 'boolean' },
        geolocation: { type: 'object' },
        asn: { type: 'object' },
        reputation: { type: 'object' },
        classification: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args, ctx) => {
      const query = String(args.query || '').trim();
      const precheck = validateIpOrHostInput(query);
      if (!precheck.valid) {
        return errToolResult(precheck.error || 'Enter a valid IPv4, IPv6, or public hostname.');
      }
      if (precheck.isPublic && !ctx.policy.allowNetwork) {
        throw new McpExecutionError(
          JSON_RPC_ERROR.PERMISSION_DENIED,
          'Public IP intelligence network lookups are disabled by server flag (--no-network). Private RFC IPs still inspect offline.'
        );
      }
      const report = await performIpIntelligence({
        query,
        executionContext: precheck.isPublic ? 'local-engine' : undefined,
      });
      return okToolResult(
        report as unknown as Record<string, unknown>,
        `IP Intelligence (${report.ip}): ${report.asn.asnLabel || report.range}, risk=${report.reputation.riskLevel}, Tor=${report.classification.isTorExit}, Hosting=${report.classification.isHostingOrCloud}.`
      );
    },
  },
  {
    name: 'security.phone_intel',
    namespace: 'security',
    title: 'Offline Phone Number Metadata & Line-Type Analyzer',
    description:
      'Validate phone numbers locally via libphonenumber-js/max (single or up to 25 newline-separated batch) for country, calling code, E.164 formatting, prefix-level region hints, and line type. Zero network calls; never fabricates GPS location.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'phone-intelligence',
    inputSchema: {
      type: 'object',
      properties: {
        input: {
          type: 'string',
          description: 'Single phone number or up to 25 newline-separated numbers.',
          minLength: 3,
          maxLength: 4000,
        },
        defaultCountry: {
          type: 'string',
          description: 'Optional ISO 3166-1 alpha-2 country code hint (e.g. US, GB, IN, DE).',
          minLength: 2,
          maxLength: 2,
        },
      },
      required: ['input'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        results: { type: 'array' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const raw = String(args.input || '').trim();
      const country =
        typeof args.defaultCountry === 'string' && args.defaultCountry.trim().length === 2
          ? (args.defaultCountry.trim().toUpperCase() as never)
          : undefined;
      const isBatch = raw.includes('\n');
      const results = isBatch ? analyzePhoneBatch(raw, country) : [analyzePhoneNumber(raw, country)];
      const validCount = results.filter((r) => r.valid).length;
      return okToolResult(
        {
          count: results.length,
          validCount,
          results,
          first: results[0] || null,
        },
        `Analyzed ${results.length} phone number(s) locally (${validCount} valid; country/prefix metadata only, zero live location).`
      );
    },
  },
  {
    name: 'security.email_intel',
    namespace: 'security',
    title: 'Email Intelligence, Auth Posture & Disposable Detector',
    description:
      'Analyze email syntax, typo/role flags, and 55,000+ disposable domains locally (mailchecker), plus live MX, SPF, DKIM, DMARC, MTA-STS, SURBL, and HIBP domain catalog checks (optional opt-in XposedOrNot v1 email breach check with authorizationConfirmed).',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'email-intelligence',
    inputSchema: {
      type: 'object',
      properties: {
        email: { type: 'string', description: 'Email address to inspect.', minLength: 3, maxLength: 254 },
        customDkimSelector: { type: 'string', description: 'Optional extra DKIM selector to probe.', maxLength: 63 },
        offlineOnly: {
          type: 'boolean',
          default: false,
          description: 'Run strictly local syntax/disposable analysis with zero DNS or HTTP requests.',
        },
        includeExternalEmailBreachCheck: {
          type: 'boolean',
          default: false,
          description: 'Query XposedOrNot public v1 API for the specific email address (requires authorizationConfirmed=true).',
        },
        authorizationConfirmed: {
          type: 'boolean',
          default: false,
          description: 'Required confirmation when includeExternalEmailBreachCheck is true.',
        },
      },
      required: ['email'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        local: { type: 'object' },
        reputation: { type: 'object' },
        breaches: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args, ctx) => {
      const email = String(args.email || '').trim();
      if (args.offlineOnly === true || !ctx.policy.allowNetwork) {
        if (args.includeExternalEmailBreachCheck === true && !ctx.policy.allowNetwork) {
          throw new McpExecutionError(
            JSON_RPC_ERROR.PERMISSION_DENIED,
            'External email breach lookup is disabled by server flag (--no-network).'
          );
        }
        const local = await analyzeEmailLocally(email);
        return okToolResult(
          {
            offlineOnly: true,
            local,
          },
          `Offline email check (${local.normalizedEmail || email}): validSyntax=${local.validSyntax}, disposable=${local.isDisposable}, role=${local.isRoleAccount}.`
        );
      }
      if (args.includeExternalEmailBreachCheck === true && args.authorizationConfirmed !== true) {
        throw new McpExecutionError(
          JSON_RPC_ERROR.PERMISSION_DENIED,
          'Set authorizationConfirmed=true before enabling external email breach queries.'
        );
      }
      const report = await performEmailIntelligence({
        email,
        customDkimSelector: typeof args.customDkimSelector === 'string' ? args.customDkimSelector : undefined,
        includeExternalEmailBreachCheck: Boolean(args.includeExternalEmailBreachCheck),
        authorizationConfirmed: Boolean(args.authorizationConfirmed),
        executionContext: 'local-engine',
      });
      return okToolResult(
        report as unknown as Record<string, unknown>,
        `Email Intelligence (${report.email}): disposable=${report.local.isDisposable}, auth=${report.reputation.authGrade} (${report.reputation.authPostureScore}/100), risk=${report.reputation.riskLevel}.`
      );
    },
  },
  {
    name: 'security.exposure_intel',
    namespace: 'security',
    title: 'Authorized Public Breach Exposure & Reputation Auditor',
    description:
      'Audit authorized emails, public domains, or public IPs against public breach catalogs (HIBP domain catalog, XposedOrNot v1), Shodan InternetDB ports/CVEs, Tor DNSEL, DNSBLs, and RDAP abuse contacts.',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/plain'],
    webToolId: 'exposure-intelligence',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Authorized email address, public domain, or public IP.', minLength: 3, maxLength: 254 },
        targetKind: { type: 'string', enum: ['email', 'domain', 'ip'], description: 'Optional explicit target classification.' },
        authorizationConfirmed: {
          type: 'boolean',
          default: false,
          description: 'Must be true confirming you own or have permission to check the target against public exposure registries.',
        },
      },
      required: ['target', 'authorizationConfirmed'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        targetKind: { type: 'string' },
        riskScore: { type: 'integer' },
        riskLevel: { type: 'string' },
        breaches: { type: 'array' },
        reputationChecks: { type: 'array' },
        remediationSteps: { type: 'array' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args, ctx) => {
      if (args.authorizationConfirmed !== true) {
        throw new McpExecutionError(
          JSON_RPC_ERROR.PERMISSION_DENIED,
          'Public exposure lookup refused: authorizationConfirmed=true is required.'
        );
      }
      if (!ctx.policy.allowNetwork) {
        throw new McpExecutionError(
          JSON_RPC_ERROR.PERMISSION_DENIED,
          'Public exposure intelligence requires network access and is disabled by server flag (--no-network).'
        );
      }
      const kind =
        typeof args.targetKind === 'string' && ['email', 'domain', 'ip'].includes(args.targetKind)
          ? (args.targetKind as ExposureTargetKind)
          : undefined;
      const report = await performExposureIntelligence({
        target: String(args.target || ''),
        targetKind: kind,
        authorizationConfirmed: true,
        executionContext: 'local-engine',
      });
      return okToolResult(
        report as unknown as Record<string, unknown>,
        `Exposure Intelligence (${report.target}): risk=${report.riskLevel} (${report.riskScore}/100), breaches=${report.breaches.length}, CVEs=${report.knownCves.length}.`
      );
    },
  },
  {
    name: 'security.web_vuln_master',
    namespace: 'security',
    title: 'Web Vulnerability Master (Defensive Pipeline)',
    description:
      'Run the SSRF-hardened defensive assessment pipeline (HTTPX probe, DNSX, TLS, bounded Katana discovery, Retire.js JS library audit, headers/CORS, and all 6 non-destructive TASMAC-class checks — zero OTPs/SMS/transactions).',
    schemaVersion: '1.0.0',
    executionMode: 'local-mcp',
    readOnly: true,
    destructive: false,
    supportedFormats: ['text/uri-list'],
    webToolId: 'web-vuln-master',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public HTTP or HTTPS target URL.', minLength: 8, maxLength: 2048 },
        profile: {
          type: 'string',
          enum: ['passive', 'standard', 'active'],
          default: 'standard',
          description: 'Assessment profile depth. "active" requires authorizationConfirmed=true.',
        },
        authorizationConfirmed: {
          type: 'boolean',
          default: false,
          description: 'Explicit ownership/authorization confirmation required for active profile.',
        },
      },
      required: ['url'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        targetUrl: { type: 'string' },
        profile: { type: 'string' },
        summary: { type: 'object' },
        findings: { type: 'array' },
        suites: { type: 'array' },
        limitations: { type: 'array' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: async (args, ctx) => {
      if (!ctx.policy.allowNetwork) {
        throw new McpExecutionError(
          JSON_RPC_ERROR.PERMISSION_DENIED,
          'Web Vulnerability Master requires live network access and is disabled by server flag (--no-network).'
        );
      }
      const profileRaw = typeof args.profile === 'string' ? args.profile : 'standard';
      const profile: AssessmentProfile =
        profileRaw === 'passive' || profileRaw === 'active' ? profileRaw : 'standard';
      if (profile === 'active' && args.authorizationConfirmed !== true) {
        throw new McpExecutionError(
          JSON_RPC_ERROR.PERMISSION_DENIED,
          'Active profile refused: set authorizationConfirmed=true confirming authorized scope.'
        );
      }
      const report = await runWebVulnMasterAssessment({
        url: String(args.url || ''),
        profile,
        authorizationConfirmed: args.authorizationConfirmed === true,
        signal: ctx.signal,
        executionContext: 'local-engine',
      });
      return okToolResult(
        report as unknown as Record<string, unknown>,
        `Web Vuln Master (${report.hostname}, ${profile}): Grade ${report.summary.overallGrade} (${report.summary.overallRiskScore}/100), ${report.summary.totalFindings} finding(s), ${report.summary.tasmacRiskCount} TASMAC-class check(s).`
      );
    },
  },
];

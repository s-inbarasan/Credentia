import React, { useState } from 'react';
import { RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
} from '../ui/WorkbenchUI';

type KeyAlgo = 'ecdsa-p256' | 'ecdsa-p384' | 'rsa-pss-2048' | 'rsa-pss-4096' | 'rsa-oaep-2048';

interface GeneratedBundle {
  algo: KeyAlgo;
  publicPem: string;
  privatePem: string;
  publicJwk: string;
  privateJwk: string;
  thumbprint: string;
  privateKeyObj: CryptoKey;
  publicKeyObj: CryptoKey;
}

function bytesToPem(buffer: ArrayBuffer, label: string): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin);
  const lines = b64.match(/.{1,64}/g) || [];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----`;
}

async function computeJwkThumbprint(jwk: JsonWebKey): Promise<string> {
  // RFC 7638 canonical JSON members in lexicographical order
  let canonical = '';
  if (jwk.kty === 'EC') {
    canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  } else if (jwk.kty === 'RSA') {
    canonical = JSON.stringify({ e: jwk.e, kty: jwk.kty, n: jwk.n });
  } else {
    canonical = JSON.stringify(jwk);
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const bytes = new Uint8Array(digest);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesToB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64UrlToBytes(str: string): Uint8Array {
  const norm = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm.padEnd(norm.length + ((4 - (norm.length % 4)) % 4), '=');
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const KeypairGenerator: React.FC = () => {
  const [algo, setAlgo] = useState<KeyAlgo>('ecdsa-p256');
  const [busy, setBusy] = useState(false);
  const [bundle, setBundle] = useState<GeneratedBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outputTab, setOutputTab] = useState<'pem' | 'jwk'>('pem');
  const [signText, setSignText] = useState('credentia-key-test-payload');
  const [signature, setSignature] = useState('');
  const [verifyState, setVerifyState] = useState<'idle' | 'valid' | 'invalid'>('idle');

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    setSignature('');
    setVerifyState('idle');
    try {
      let pair: CryptoKeyPair;
      if (algo === 'ecdsa-p256' || algo === 'ecdsa-p384') {
        pair = await crypto.subtle.generateKey(
          { name: 'ECDSA', namedCurve: algo === 'ecdsa-p256' ? 'P-256' : 'P-384' },
          true,
          ['sign', 'verify']
        );
      } else if (algo === 'rsa-pss-2048' || algo === 'rsa-pss-4096') {
        pair = await crypto.subtle.generateKey(
          {
            name: 'RSA-PSS',
            modulusLength: algo === 'rsa-pss-2048' ? 2048 : 4096,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: 'SHA-256',
          },
          true,
          ['sign', 'verify']
        );
      } else {
        pair = await crypto.subtle.generateKey(
          {
            name: 'RSA-OAEP',
            modulusLength: 2048,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: 'SHA-256',
          },
          true,
          ['encrypt', 'decrypt']
        );
      }

      const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
      const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
      const pubJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
      const privJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
      const thumbprint = await computeJwkThumbprint(pubJwk);

      setBundle({
        algo,
        publicPem: bytesToPem(spki, 'PUBLIC KEY'),
        privatePem: bytesToPem(pkcs8, 'PRIVATE KEY'),
        publicJwk: JSON.stringify(pubJwk, null, 2),
        privateJwk: JSON.stringify(privJwk, null, 2),
        thumbprint,
        publicKeyObj: pair.publicKey,
        privateKeyObj: pair.privateKey,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key generation failed in this browser.');
    } finally {
      setBusy(false);
    }
  };

  const canSign = bundle !== null && bundle.algo !== 'rsa-oaep-2048';

  const handleSign = async () => {
    if (!bundle || !canSign) return;
    const data = new TextEncoder().encode(signText);
    const sigParams =
      bundle.algo.startsWith('ecdsa')
        ? { name: 'ECDSA', hash: 'SHA-256' }
        : { name: 'RSA-PSS', saltLength: 32 };
    const sig = await crypto.subtle.sign(sigParams, bundle.privateKeyObj, data);
    setSignature(bytesToB64Url(new Uint8Array(sig)));
    setVerifyState('idle');
  };

  const handleVerify = async () => {
    if (!bundle || !canSign || !signature.trim()) return;
    try {
      const data = new TextEncoder().encode(signText);
      const sigBytes = b64UrlToBytes(signature.trim());
      const sigParams =
        bundle.algo.startsWith('ecdsa')
          ? { name: 'ECDSA', hash: 'SHA-256' }
          : { name: 'RSA-PSS', saltLength: 32 };
      const ok = await crypto.subtle.verify(sigParams, bundle.publicKeyObj, sigBytes, data);
      setVerifyState(ok ? 'valid' : 'invalid');
    } catch {
      setVerifyState('invalid');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-md border border-hairline bg-surface-inset p-4">
        <div className="space-y-1.5 flex-1 min-w-[220px] max-w-sm">
          <FieldLabel htmlFor="kp-algo">Algorithm & Parameters</FieldLabel>
          <select
            id="kp-algo"
            value={algo}
            onChange={(e) => setAlgo(e.target.value as KeyAlgo)}
            className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none min-h-[40px]"
          >
            <option value="ecdsa-p256">ECDSA P-256 (Sign/Verify — Fast)</option>
            <option value="ecdsa-p384">ECDSA P-384 (Sign/Verify — High Security)</option>
            <option value="rsa-pss-2048">RSA-PSS 2048-bit (SHA-256 Sign/Verify)</option>
            <option value="rsa-pss-4096">RSA-PSS 4096-bit (SHA-256 Sign/Verify)</option>
            <option value="rsa-oaep-2048">RSA-OAEP 2048-bit (SHA-256 Encrypt/Decrypt)</option>
          </select>
        </div>

        <div className="flex items-center gap-3">
          {bundle && <ClearAction onConfirmClear={() => { setBundle(null); setSignature(''); setVerifyState('idle'); }} />}
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>{busy ? 'Generating…' : 'Generate Keypair'}</span>
          </button>
        </div>
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      {!bundle ? (
        <InlineAlert tone="info" title="100% Local Browser Key Generation">
          Keys are generated in volatile RAM using the native Web Crypto CSPRNG (`crypto.subtle.generateKey`). Private keys are never transmitted, cached, or logged.
        </InlineAlert>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile label="Algorithm" value={bundle.algo.toUpperCase()} tone="accent" />
            <MetricTile
              label="Usage"
              value={canSign ? 'Sign / Verify' : 'Encrypt / Decrypt'}
            />
            <MetricTile
              label="JWK Thumbprint (RFC 7638)"
              value={<span className="text-xs break-all">{bundle.thumbprint}</span>}
            />
          </div>

          <SegmentedControl
            ariaLabel="Key export format"
            value={outputTab}
            onChange={setOutputTab}
            options={[
              { value: 'pem', label: 'PEM (SPKI / PKCS#8)' },
              { value: 'jwk', label: 'JWK (JSON Web Key)' },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-safe">Public Key</span>
                <div className="flex items-center gap-2">
                  <CopyButton text={outputTab === 'pem' ? bundle.publicPem : bundle.publicJwk} />
                  <DownloadButton
                    filename={`public.${outputTab === 'pem' ? 'pem' : 'jwk.json'}`}
                    content={outputTab === 'pem' ? bundle.publicPem : bundle.publicJwk}
                  />
                </div>
              </div>
              <pre className="max-h-72 overflow-auto rounded border border-hairline bg-canvas p-3 font-mono text-[11px] text-ink-2">
                {outputTab === 'pem' ? bundle.publicPem : bundle.publicJwk}
              </pre>
            </div>

            <div className="rounded-md border border-warn-border bg-surface-inset p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-warn">Private Key (Handle Securely)</span>
                <div className="flex items-center gap-2">
                  <CopyButton text={outputTab === 'pem' ? bundle.privatePem : bundle.privateJwk} />
                  <DownloadButton
                    filename={`private.${outputTab === 'pem' ? 'pem' : 'jwk.json'}`}
                    content={outputTab === 'pem' ? bundle.privatePem : bundle.privateJwk}
                  />
                </div>
              </div>
              <pre className="max-h-72 overflow-auto rounded border border-hairline bg-canvas p-3 font-mono text-[11px] text-ink-2">
                {outputTab === 'pem' ? bundle.privatePem : bundle.privateJwk}
              </pre>
            </div>
          </div>

          {canSign && (
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
              <div className="text-xs font-semibold text-ink">Round-Trip Sign & Verify Test</div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <FieldLabel htmlFor="kp-sign-payload">Payload Text</FieldLabel>
                  <textarea
                    id="kp-sign-payload"
                    rows={3}
                    value={signText}
                    onChange={(e) => {
                      setSignText(e.target.value);
                      setVerifyState('idle');
                    }}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel htmlFor="kp-sig">Signature (Base64URL)</FieldLabel>
                  <textarea
                    id="kp-sig"
                    rows={3}
                    value={signature}
                    onChange={(e) => {
                      setSignature(e.target.value);
                      setVerifyState('idle');
                    }}
                    placeholder="Click Sign payload to compute…"
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSign}
                  className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3.5 py-2 text-xs font-medium text-ink cursor-pointer min-h-[38px]"
                >
                  Sign payload
                </button>
                <button
                  type="button"
                  disabled={!signature.trim()}
                  onClick={handleVerify}
                  className="rounded-md bg-accent hover:bg-accent-hover disabled:opacity-40 px-3.5 py-2 text-xs font-semibold text-on-accent cursor-pointer min-h-[38px]"
                >
                  Verify signature
                </button>
                {verifyState === 'valid' && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-safe font-medium">
                    <CheckCircle2 className="w-4 h-4" /> Signature verified
                  </span>
                )}
                {verifyState === 'invalid' && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-danger font-medium">
                    <XCircle className="w-4 h-4" /> Signature invalid
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

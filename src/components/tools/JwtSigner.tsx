import React, { useState, useEffect } from 'react';
import { KeyRound, ShieldAlert, ShieldCheck, RefreshCw, Clock, Copy, Check } from 'lucide-react';
import { toast } from 'sonner';
import { signJwt, verifyJwt, type JwtAlgorithm } from '../../utils/jwtSigner';
import { CopyButton, FieldLabel, InlineAlert, MetricTile, StatusBadge } from '../ui/WorkbenchUI';

const DEFAULT_HEADER = {
  alg: 'HS256',
  typ: 'JWT',
};

const DEFAULT_PAYLOAD = {
  sub: 'usr_847192',
  name: 'Security Engineer',
  role: 'admin',
  iss: 'https://credentia-hq.vercel.app',
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 3600,
};

export const JwtSigner: React.FC = () => {
  const [alg, setAlg] = useState<JwtAlgorithm>('HS256');
  const [secret, setSecret] = useState('k9F2pL5wX8vN1mQ4rT7yC0bZ3jH6sD9a');
  const [headerText, setHeaderText] = useState(JSON.stringify(DEFAULT_HEADER, null, 2));
  const [payloadText, setPayloadText] = useState(JSON.stringify(DEFAULT_PAYLOAD, null, 2));
  const [token, setToken] = useState('');
  const [signError, setSignError] = useState<string | null>(null);

  // Verification state
  const [verifyToken, setVerifyToken] = useState('');
  const [verifySecret, setVerifySecret] = useState('k9F2pL5wX8vN1mQ4rT7yC0bZ3jH6sD9a');
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    error?: string;
    warning?: string;
    isExpired?: boolean;
    header?: Record<string, unknown>;
    payload?: Record<string, unknown>;
  } | null>(null);

  const generateRandomSecret = () => {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin).replace(/[^a-zA-Z0-9]/g, '').slice(0, 32);
    setSecret(b64);
    setVerifySecret(b64);
    toast.success('Generated 256-bit random secret');
  };

  const handleSign = async () => {
    setSignError(null);
    try {
      const headerObj = JSON.parse(headerText);
      const payloadObj = JSON.parse(payloadText);

      const res = await signJwt({
        header: headerObj,
        payload: payloadObj,
        secret,
        alg,
      });

      setToken(res.token);
      setVerifyToken(res.token);
    } catch (err: unknown) {
      setSignError((err as Error).message);
    }
  };

  useEffect(() => {
    handleSign();
  }, [alg, secret, headerText, payloadText]);

  const handleVerify = async () => {
    if (!verifyToken.trim()) return;
    const res = await verifyJwt(verifyToken.trim(), verifySecret);
    setVerifyResult(res);
  };

  useEffect(() => {
    if (verifyToken) {
      handleVerify();
    }
  }, [verifyToken, verifySecret]);

  const setExpPreset = (secondsFromNow: number) => {
    try {
      const p = JSON.parse(payloadText);
      const now = Math.floor(Date.now() / 1000);
      p.iat = now;
      p.exp = now + secondsFromNow;
      setPayloadText(JSON.stringify(p, null, 2));
      toast.success(`Updated expiration (${secondsFromNow > 0 ? `+${secondsFromNow / 60}m` : 'expired'})`);
    } catch {
      toast.error('Invalid payload JSON format');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile
          label="Specification"
          value="RFC 7519"
          sublabel="JSON Web Signature (JWS)"
          tone="accent"
        />
        <MetricTile
          label="Crypto Engine"
          value={alg === 'none' ? 'None (Insecure)' : `Web Crypto ${alg}`}
          sublabel={alg === 'none' ? 'Unsigned plain token' : 'HMAC SHA-2'}
          tone={alg === 'none' ? 'danger' : 'safe'}
        />
        <MetricTile
          label="Verification"
          value={verifyResult?.valid ? (verifyResult.isExpired ? 'Expired' : 'Verified OK') : 'Check Signature'}
          sublabel={verifyResult?.error ? verifyResult.error : 'Secret key match'}
          tone={verifyResult?.valid && !verifyResult.isExpired ? 'safe' : verifyResult?.isExpired ? 'warn' : 'default'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Signer / Builder */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                1. Token Configuration &amp; Secret
              </h3>

              <div className="flex items-center gap-2">
                <select
                  value={alg}
                  onChange={(e) => setAlg(e.target.value as JwtAlgorithm)}
                  className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                >
                  <option value="HS256">HS256 (HMAC-SHA256)</option>
                  <option value="HS384">HS384 (HMAC-SHA384)</option>
                  <option value="HS512">HS512 (HMAC-SHA512)</option>
                  <option value="none">none (Unsigned Test)</option>
                </select>

                <button
                  type="button"
                  onClick={generateRandomSecret}
                  className="inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs text-ink-3 hover:text-ink transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3 text-accent-ink" />
                  <span>Random Secret</span>
                </button>
              </div>
            </div>

            {alg === 'none' ? (
              <InlineAlert tone="warn" title="Algorithm None Active">
                Tokens with <code className="font-mono">alg: none</code> have no digital signature. This mode is provided strictly to test authorization backends against signature-stripping CVEs.
              </InlineAlert>
            ) : (
              <div className="space-y-1">
                <FieldLabel htmlFor="jwt-secret">HMAC Secret Key</FieldLabel>
                <div className="relative">
                  <input
                    id="jwt-secret"
                    type="text"
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none pr-10"
                  />
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                    <CopyButton text={secret} size="sm" />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <FieldLabel htmlFor="jwt-header">Header (JSON)</FieldLabel>
              <textarea
                id="jwt-header"
                rows={3}
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface p-3 font-mono text-xs text-ink focus:border-accent focus:outline-none resize-y"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="jwt-payload">Payload Claims (JSON)</FieldLabel>
                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-ink-muted">Exp:</span>
                  <button
                    type="button"
                    onClick={() => setExpPreset(900)}
                    className="text-[10px] font-mono text-accent-ink hover:underline px-1 cursor-pointer"
                  >
                    +15m
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpPreset(3600)}
                    className="text-[10px] font-mono text-accent-ink hover:underline px-1 cursor-pointer"
                  >
                    +1h
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpPreset(86400)}
                    className="text-[10px] font-mono text-accent-ink hover:underline px-1 cursor-pointer"
                  >
                    +24h
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpPreset(-3600)}
                    className="text-[10px] font-mono text-danger-ink hover:underline px-1 cursor-pointer"
                  >
                    Expired
                  </button>
                </div>
              </div>
              <textarea
                id="jwt-payload"
                rows={7}
                value={payloadText}
                onChange={(e) => setPayloadText(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface p-3 font-mono text-xs text-ink focus:border-accent focus:outline-none resize-y"
              />
            </div>

            {signError && (
              <InlineAlert tone="danger" title="JSON Syntax Error">
                {signError}
              </InlineAlert>
            )}
          </div>
        </div>

        {/* Right column: Generated Token & Verifier */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                2. Generated Compact Token
              </h3>
              <CopyButton text={token} label="Copy JWT" />
            </div>

            <div className="rounded-md border border-hairline bg-surface p-3 font-mono text-xs text-ink break-all select-all leading-relaxed">
              {token.split('.').map((segment, idx) => (
                <span
                  key={idx}
                  className={
                    idx === 0
                      ? 'text-danger font-semibold'
                      : idx === 1
                      ? 'text-accent-ink'
                      : 'text-safe'
                  }
                >
                  {segment}
                  {idx < 2 && <span className="text-ink-muted">.</span>}
                </span>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted pt-1">
              <span className="text-danger">Header</span>
              <span>•</span>
              <span className="text-accent-ink">Payload</span>
              <span>•</span>
              <span className="text-safe">Signature</span>
            </div>
          </div>

          <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              3. Verification &amp; Security Audit
            </h3>

            <div className="space-y-1">
              <FieldLabel htmlFor="jwt-verify-secret">Secret for Verification</FieldLabel>
              <input
                id="jwt-verify-secret"
                type="text"
                value={verifySecret}
                onChange={(e) => setVerifySecret(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-mono text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="pt-2">
              {verifyResult ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    {verifyResult.valid ? (
                      <StatusBadge tone="safe">Signature Valid</StatusBadge>
                    ) : (
                      <StatusBadge tone="danger">Invalid Signature</StatusBadge>
                    )}
                    {verifyResult.isExpired && (
                      <StatusBadge tone="warn">Token Expired</StatusBadge>
                    )}
                  </div>

                  {verifyResult.warning && (
                    <InlineAlert tone="warn">{verifyResult.warning}</InlineAlert>
                  )}

                  {verifyResult.error && (
                    <InlineAlert tone="danger">{verifyResult.error}</InlineAlert>
                  )}

                  {verifyResult.valid && !verifyResult.error && (
                    <p className="text-xs text-ink-muted leading-relaxed">
                      Cryptographic HMAC signature matches secret key. All calculations performed entirely in browser RAM.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

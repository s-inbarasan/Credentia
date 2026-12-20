import React, { useState, useEffect } from 'react';
import { KeyRound, Timer, RefreshCw, Eye, EyeOff, ShieldCheck, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { derivePbkdf2, generateRandomSalt, type Pbkdf2Result } from '../../utils/kdfLab';
import { CopyButton, FieldLabel, InlineAlert, MetricTile, StatusBadge } from '../ui/WorkbenchUI';

export const KdfLab: React.FC = () => {
  const [password, setPassword] = useState('Passphrase!9981#Credentia');
  const [showPassword, setShowPassword] = useState(false);
  const [salt, setSalt] = useState('d3f8a19c72e4b065');
  const [saltFormat, setSaltFormat] = useState<'hex' | 'text' | 'base64'>('hex');
  const [iterations, setIterations] = useState(100000);
  const [hash, setHash] = useState<'SHA-256' | 'SHA-512'>('SHA-256');
  const [keyLengthBits, setKeyLengthBits] = useState(256);
  const [result, setResult] = useState<Pbkdf2Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerateSalt = () => {
    const s = generateRandomSalt(16);
    if (saltFormat === 'hex') setSalt(s.hex);
    else if (saltFormat === 'base64') setSalt(s.base64);
    else setSalt(s.hex.slice(0, 16));
    toast.success('Generated 16-byte random cryptographic salt');
  };

  const runDerivation = async () => {
    if (!password) {
      setResult(null);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await derivePbkdf2({
        password,
        salt,
        saltFormat,
        iterations,
        hash,
        keyLengthBits,
      });
      setResult(res);
    } catch (err: unknown) {
      setError((err as Error).message);
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runDerivation();
  }, [password, salt, saltFormat, iterations, hash, keyLengthBits]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile
          label="Specification"
          value="RFC 8018"
          sublabel="PKCS #5 v2.1 Key Derivation"
          tone="accent"
        />
        <MetricTile
          label="Computation Time"
          value={result ? `${result.durationMs} ms` : '—'}
          sublabel={`${iterations.toLocaleString()} rounds on this CPU`}
          tone={result && result.durationMs > 200 ? 'warn' : 'safe'}
        />
        <MetricTile
          label="OWASP Benchmark"
          value={
            iterations >= (hash === 'SHA-256' ? 600000 : 210000)
              ? 'Meets 2024 Recom.'
              : iterations >= 100000
              ? 'Moderate'
              : 'Legacy (<100k)'
          }
          sublabel={hash === 'SHA-256' ? 'OWASP: 600,000 for SHA-256' : 'OWASP: 210,000 for SHA-512'}
          tone={
            iterations >= (hash === 'SHA-256' ? 600000 : 210000)
              ? 'safe'
              : iterations >= 100000
              ? 'default'
              : 'warn'
          }
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left column: Inputs */}
        <div className="space-y-4">
          <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-3.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Input Parameters
            </h3>

            {/* Password */}
            <div className="space-y-1">
              <FieldLabel htmlFor="kdf-password">Input Password / Secret</FieldLabel>
              <div className="relative">
                <input
                  id="kdf-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Salt */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="kdf-salt">Cryptographic Salt</FieldLabel>
                <div className="flex items-center gap-2">
                  <select
                    value={saltFormat}
                    onChange={(e) => setSaltFormat(e.target.value as 'hex' | 'text' | 'base64')}
                    className="rounded border border-hairline bg-surface px-2 py-0.5 text-[10px] font-mono text-ink"
                  >
                    <option value="hex">Hex</option>
                    <option value="text">UTF-8 String</option>
                    <option value="base64">Base64</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleGenerateSalt}
                    className="inline-flex items-center gap-1 text-[11px] text-accent-ink hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Random 16B</span>
                  </button>
                </div>
              </div>
              <input
                id="kdf-salt"
                type="text"
                value={salt}
                onChange={(e) => setSalt(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {/* Hash & Key length */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <FieldLabel htmlFor="kdf-hash">HMAC Hash Function</FieldLabel>
                <select
                  id="kdf-hash"
                  value={hash}
                  onChange={(e) => setHash(e.target.value as 'SHA-256' | 'SHA-512')}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                >
                  <option value="SHA-256">SHA-256 (256-bit block)</option>
                  <option value="SHA-512">SHA-512 (512-bit block)</option>
                </select>
              </div>

              <div className="space-y-1">
                <FieldLabel htmlFor="kdf-len">Derived Key Length</FieldLabel>
                <select
                  id="kdf-len"
                  value={keyLengthBits}
                  onChange={(e) => setKeyLengthBits(Number(e.target.value))}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                >
                  <option value={128}>128 bits (16 bytes)</option>
                  <option value={256}>256 bits (32 bytes - AES-256)</option>
                  <option value={512}>512 bits (64 bytes)</option>
                </select>
              </div>
            </div>

            {/* Iterations */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="kdf-iter">Iterations (Work Factor)</FieldLabel>
                <span className="font-mono text-xs font-semibold text-accent-ink">
                  {iterations.toLocaleString()}
                </span>
              </div>
              <input
                id="kdf-iter"
                type="range"
                min="10000"
                max="600000"
                step="10000"
                value={iterations}
                onChange={(e) => setIterations(Number(e.target.value))}
                className="w-full accent-[var(--accent)] cursor-pointer"
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] text-ink-muted">Presets:</span>
                <button
                  type="button"
                  onClick={() => setIterations(10000)}
                  className="text-[10px] font-mono px-2 py-0.5 rounded border border-hairline bg-surface text-ink-muted hover:text-ink cursor-pointer"
                >
                  10k (Fast)
                </button>
                <button
                  type="button"
                  onClick={() => setIterations(100000)}
                  className="text-[10px] font-mono px-2 py-0.5 rounded border border-hairline bg-surface text-ink-muted hover:text-ink cursor-pointer"
                >
                  100k
                </button>
                <button
                  type="button"
                  onClick={() => setIterations(210000)}
                  className="text-[10px] font-mono px-2 py-0.5 rounded border border-hairline bg-surface text-ink-muted hover:text-ink cursor-pointer"
                >
                  210k (OWASP 512)
                </button>
                <button
                  type="button"
                  onClick={() => setIterations(600000)}
                  className="text-[10px] font-mono px-2 py-0.5 rounded border border-hairline bg-surface text-accent-ink hover:text-ink cursor-pointer"
                >
                  600k (OWASP 256)
                </button>
              </div>
            </div>

            {error && <InlineAlert tone="danger">{error}</InlineAlert>}
          </div>
        </div>

        {/* Right column: Results */}
        <div className="space-y-4">
          <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Derived Key Material
            </h3>

            {result && (
              <div className="space-y-3">
                {/* Formatted Hash String */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-ink-2">Standard Formatted Hash</span>
                    <CopyButton text={result.formattedHash} size="sm" />
                  </div>
                  <pre className="rounded-md border border-hairline bg-surface p-3 font-mono text-xs text-ink break-all select-all">
                    {result.formattedHash}
                  </pre>
                </div>

                {/* Hex */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-ink-2">Raw Key (Hexadecimal)</span>
                    <CopyButton text={result.hex} size="sm" />
                  </div>
                  <pre className="rounded-md border border-hairline bg-surface p-3 font-mono text-xs text-ink break-all select-all">
                    {result.hex}
                  </pre>
                </div>

                {/* Base64 */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-ink-2">Raw Key (Base64)</span>
                    <CopyButton text={result.base64} size="sm" />
                  </div>
                  <pre className="rounded-md border border-hairline bg-surface p-3 font-mono text-xs text-ink break-all select-all">
                    {result.base64}
                  </pre>
                </div>
              </div>
            )}
          </div>

          <InlineAlert tone="safe" title="Timing & Memory Attack Resistance">
            PBKDF2 derives key bytes via iterative HMAC applications. Higher iteration counts slow down offline dictionary and brute-force GPU attacks against stolen password hashes.
          </InlineAlert>
        </div>
      </div>
    </div>
  );
};

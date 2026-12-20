import React, { useState, useEffect } from 'react';
import { RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import {
  CopyButton,
  FieldLabel,
  InlineAlert,
  SegmentedControl,
} from '../ui/WorkbenchUI';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32ToBytes(base32: string): { bytes: Uint8Array; invalidChars: string[] } {
  const clean = base32.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  const invalidChars: string[] = [];
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      if (!invalidChars.includes(ch)) invalidChars.push(ch);
      continue;
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return { bytes: new Uint8Array(out), invalidChars };
}

async function generateTotp(
  secretKey: string,
  options: { digits: 6 | 8; period: 30 | 60; algorithm: 'SHA-1' | 'SHA-256' | 'SHA-512'; stepOffset?: number }
): Promise<string> {
  const { bytes } = base32ToBytes(secretKey);
  if (bytes.length === 0) return ''.padStart(options.digits, '-');

  const epochSeconds = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epochSeconds / options.period) + (options.stepOffset || 0);

  // Full 64-bit big-endian counter (safe beyond 2038)
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    bytes as BufferSource,
    { name: 'HMAC', hash: options.algorithm },
    false,
    ['sign']
  );

  const sig = await crypto.subtle.sign('HMAC', cryptoKey, buffer);
  const hash = new Uint8Array(sig);
  const offset = hash[hash.length - 1] & 0x0f;
  const binary =
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff);

  const mod = Math.pow(10, options.digits);
  return String(binary % mod).padStart(options.digits, '0');
}

export const TOTPAuthenticator: React.FC = () => {
  const [secret, setSecret] = useState('JBSWY3DPEHPK3PXP');
  const [algorithm, setAlgorithm] = useState<'SHA-1' | 'SHA-256' | 'SHA-512'>('SHA-1');
  const [digits, setDigits] = useState<'6' | '8'>('6');
  const [period, setPeriod] = useState<'30' | '60'>('30');

  const [currentCode, setCurrentCode] = useState('------');
  const [remaining, setRemaining] = useState(30);
  const [testCode, setTestCode] = useState('');
  const [verifyStatus, setVerifyStatus] = useState<'idle' | 'valid' | 'invalid'>('idle');

  const numericDigits = Number(digits) as 6 | 8;
  const numericPeriod = Number(period) as 30 | 60;
  const { bytes: decodedBytes, invalidChars } = base32ToBytes(secret);

  useEffect(() => {
    let mounted = true;

    const tick = async () => {
      const now = Math.floor(Date.now() / 1000);
      const left = numericPeriod - (now % numericPeriod);
      if (mounted) setRemaining(left);

      try {
        const code = await generateTotp(secret, {
          digits: numericDigits,
          period: numericPeriod,
          algorithm,
        });
        if (mounted) setCurrentCode(code);
      } catch {
        if (mounted) setCurrentCode(''.padStart(numericDigits, '-'));
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, [secret, algorithm, numericDigits, numericPeriod]);

  const generateRandomSecret = () => {
    const buf = new Uint8Array(20);
    crypto.getRandomValues(buf);
    let out = '';
    for (let i = 0; i < buf.length; i++) {
      out += BASE32_ALPHABET[buf[i] & 31];
    }
    setSecret(out);
    setVerifyStatus('idle');
  };

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = testCode.trim();
    if (!clean || clean.length !== numericDigits) {
      setVerifyStatus('invalid');
      return;
    }

    const opts = { digits: numericDigits, period: numericPeriod, algorithm };
    const [prev, curr, next] = await Promise.all([
      generateTotp(secret, { ...opts, stepOffset: -1 }),
      generateTotp(secret, { ...opts, stepOffset: 0 }),
      generateTotp(secret, { ...opts, stepOffset: 1 }),
    ]);

    setVerifyStatus(clean === curr || clean === prev || clean === next ? 'valid' : 'invalid');
  };

  const formattedCode =
    numericDigits === 6
      ? `${currentCode.slice(0, 3)} ${currentCode.slice(3)}`
      : `${currentCode.slice(0, 4)} ${currentCode.slice(4)}`;

  const otpauthUri = `otpauth://totp/Credentia:Demo?secret=${encodeURIComponent(
    secret.toUpperCase().replace(/[^A-Z2-7]/g, '')
  )}&issuer=Credentia&algorithm=${algorithm.replace('-', '')}&digits=${numericDigits}&period=${numericPeriod}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="HMAC Algorithm"
          value={algorithm}
          onChange={setAlgorithm}
          options={[
            { value: 'SHA-1', label: 'SHA-1' },
            { value: 'SHA-256', label: 'SHA-256' },
            { value: 'SHA-512', label: 'SHA-512' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            ariaLabel="Code digits"
            value={digits}
            onChange={(v) => {
              setDigits(v);
              setVerifyStatus('idle');
            }}
            options={[
              { value: '6', label: '6 digits' },
              { value: '8', label: '8 digits' },
            ]}
          />
          <SegmentedControl
            ariaLabel="Time step period"
            value={period}
            onChange={(v) => {
              setPeriod(v);
              setVerifyStatus('idle');
            }}
            options={[
              { value: '30', label: '30s step' },
              { value: '60', label: '60s step' },
            ]}
          />
        </div>
      </div>

      <div className="space-y-2">
        <FieldLabel
          htmlFor="totp-secret-input"
          right={
            <button
              type="button"
              onClick={generateRandomSecret}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-ink hover:text-accent-ink cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Generate 160-bit secret
            </button>
          }
        >
          Base32 Shared Secret (RFC 3548)
        </FieldLabel>
        <input
          id="totp-secret-input"
          type="text"
          value={secret}
          onChange={(e) => {
            setSecret(e.target.value.toUpperCase());
            setVerifyStatus('idle');
          }}
          placeholder="JBSWY3DPEHPK3PXP"
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
        />
        {invalidChars.length > 0 && (
          <InlineAlert tone="warn">
            Ignored non-Base32 character(s): <code className="font-mono">{invalidChars.join(', ')}</code>. Valid Base32 uses only A–Z and 2–7.
          </InlineAlert>
        )}
      </div>

      {/* Live Token Readout */}
      <div className="rounded-md border border-hairline bg-surface-inset p-6 sm:p-8 flex flex-col items-center gap-5">
        <div className="flex flex-wrap items-center justify-center gap-3">
          <div className="font-mono text-4xl sm:text-5xl font-semibold tracking-[0.18em] text-ink tabular-nums select-all">
            {formattedCode}
          </div>
          <CopyButton
            text={currentCode.includes('-') ? '' : currentCode}
            label="Copy code"
            size="md"
          />
        </div>

        <div className="w-full max-w-sm space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
            <span>Rotates in {remaining}s</span>
            <span>{decodedBytes.length * 8}-bit key · HMAC-{algorithm}</span>
          </div>
          <div className="h-1.5 w-full rounded-sm bg-surface-hover overflow-hidden">
            <div
              className={`h-full transition-all duration-1000 ease-linear ${remaining <= 5 ? 'bg-warn' : 'bg-accent'}`}
              style={{ width: `${(remaining / numericPeriod) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Verification Tester */}
      <form onSubmit={handleVerify} className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
        <FieldLabel htmlFor="totp-verify-input">
          Verify Token (checks ±1 time step for clock drift)
        </FieldLabel>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="totp-verify-input"
            type="text"
            inputMode="numeric"
            maxLength={numericDigits}
            value={testCode}
            onChange={(e) => {
              setTestCode(e.target.value.replace(/\D/g, ''));
              setVerifyStatus('idle');
            }}
            placeholder={`Enter ${numericDigits}-digit code…`}
            className="flex-1 rounded-md border border-hairline bg-surface px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[40px]"
          />
          <button
            type="submit"
            disabled={!testCode}
            className="rounded-md border border-strong bg-surface-raised px-4 py-2 text-xs font-medium text-ink hover:border-accent transition-colors cursor-pointer disabled:opacity-40 min-h-[40px]"
          >
            Verify token
          </button>
        </div>

        {verifyStatus === 'valid' && (
          <InlineAlert tone="safe">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" /> Token matches within the valid RFC 6238 drift window.
            </span>
          </InlineAlert>
        )}
        {verifyStatus === 'invalid' && (
          <InlineAlert tone="danger">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <XCircle className="w-3.5 h-3.5" /> Token does not match the current, previous, or next step window.
            </span>
          </InlineAlert>
        )}
      </form>

      {/* otpauth URI export */}
      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-2">Provisioning URI (otpauth://)</span>
          <CopyButton text={otpauthUri} label="Copy URI" />
        </div>
        <div className="font-mono text-[11px] text-ink-muted break-all select-all">{otpauthUri}</div>
      </div>
    </div>
  );
};

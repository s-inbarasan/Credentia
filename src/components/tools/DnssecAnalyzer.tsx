import React, { useState, useEffect } from 'react';
import { ShieldCheck, Network, Copy, RefreshCw, Key, FileCode } from 'lucide-react';
import { toast } from 'sonner';
import {
  calculateDsRecord,
  parseDnskeyString,
  DNSSEC_ALGORITHMS,
  type DsRecordResult,
} from '../../utils/dnssec';
import { CopyButton, FieldLabel, InlineAlert, MetricTile, StatusBadge } from '../ui/WorkbenchUI';

const SAMPLE_DNSKEY = `example.com. IN DNSKEY 257 3 13 mdsswUyr3DPW132mOi8V9xMzE5Geehm903HG3aR538td6sE1nyGSrhJaqKsLkAhm+IFOaxWh+/8KJTV540456Q==`;

export const DnssecAnalyzer: React.FC = () => {
  const [rawDnskey, setRawDnskey] = useState(SAMPLE_DNSKEY);
  const [result, setResult] = useState<DsRecordResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const processDnskey = async (input: string) => {
    setError(null);
    try {
      const parsed = parseDnskeyString(input);
      const ds = await calculateDsRecord(parsed);
      setResult(ds);
    } catch (err: unknown) {
      setError((err as Error).message);
      setResult(null);
    }
  };

  useEffect(() => {
    if (rawDnskey.trim()) {
      processDnskey(rawDnskey);
    }
  }, [rawDnskey]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setRawDnskey(SAMPLE_DNSKEY);
              toast.success('Loaded ECDSA P-256 (Alg 13) KSK sample');
            }}
            className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[34px]"
          >
            Load Alg 13 ECDSA Sample
          </button>
          <button
            type="button"
            onClick={() => {
              setRawDnskey('example.com. IN DNSKEY 257 3 8 AwEAAaz/tAm8yTn4NWghZw1TeNVZZWZ94OXgwkD...==');
              toast.success('Loaded RSA/SHA-256 (Alg 8) sample');
            }}
            className="rounded-md border border-hairline bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px]"
          >
            Load Alg 8 RSA Sample
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile
          label="Key Tag (ID)"
          value={result ? result.keyTag : '—'}
          sublabel="RFC 4034 16-bit Checksum"
          tone="accent"
        />
        <MetricTile
          label="Key Role"
          value={result ? (result.isKsk ? 'KSK (Key Signing)' : 'ZSK (Zone Signing)') : '—'}
          sublabel={result ? `Flags: ${result.isKsk ? '257' : '256'}` : 'DNSKEY Flag'}
          tone={result?.isKsk ? 'safe' : 'default'}
        />
        <MetricTile
          label="Algorithm"
          value={result ? `Alg ${result.algorithm}` : '—'}
          sublabel={result ? result.algorithmName : 'DNSSEC Cryptosuite'}
          tone="default"
        />
      </div>

      <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-3">
        <FieldLabel htmlFor="dnskey-input">
          DNSKEY Zone Record or Raw Key Format
        </FieldLabel>
        <textarea
          id="dnskey-input"
          rows={3}
          value={rawDnskey}
          onChange={(e) => setRawDnskey(e.target.value)}
          placeholder="example.com. IN DNSKEY 257 3 13 <publicKeyBase64>..."
          className="w-full rounded-md border border-hairline bg-surface p-3 font-mono text-xs text-ink focus:border-accent focus:outline-none resize-y"
        />
        <p className="text-[11px] text-ink-muted">
          Accepts BIND format <code className="font-mono">domain. IN DNSKEY flags protocol algorithm pubkey</code> or bare <code className="font-mono">flags protocol algorithm pubkey</code>.
        </p>

        {error && (
          <InlineAlert tone="danger" title="Parse Error">
            {error}
          </InlineAlert>
        )}
      </div>

      {result && (
        <div className="space-y-4">
          <div className="rounded-lg border border-hairline bg-surface p-4 sm:p-5 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Calculated Registrar Delegation Signer (DS) Records
            </h3>

            {/* SHA-256 Digest Type 2 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-ink">Digest Type 2 (SHA-256)</span>
                  <StatusBadge tone="safe">Recommended</StatusBadge>
                </div>
                <CopyButton text={result.dsRecordSha256} label="Copy DS record" />
              </div>
              <pre className="rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-ink overflow-x-auto select-all">
                {result.dsRecordSha256}
              </pre>
            </div>

            {/* SHA-1 Digest Type 1 */}
            <div className="space-y-1.5 pt-2 border-t border-hairline">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-ink">Digest Type 1 (SHA-1)</span>
                  <StatusBadge tone="neutral">Legacy</StatusBadge>
                </div>
                <CopyButton text={result.dsRecordSha1} label="Copy DS record" />
              </div>
              <pre className="rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-ink overflow-x-auto select-all">
                {result.dsRecordSha1}
              </pre>
            </div>
          </div>

          <InlineAlert tone="safe" title="Offline Verification">
            DNS canonical name wire conversion, 16-bit keytag calculation, and cryptographic digests (SHA-1/SHA-256) are calculated entirely on your device using standard Web Crypto.
          </InlineAlert>
        </div>
      )}
    </div>
  );
};

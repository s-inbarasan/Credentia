import React, { useEffect, useState } from 'react';
import { parseSshPublicKey, type SshKeyAnalysis } from '../../utils/sshKey';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_ED25519 =
  'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl ops@bastion.example';

export const SshKeyInspector: React.FC = () => {
  const [input, setInput] = useState(SAMPLE_ED25519);
  const [analysis, setAnalysis] = useState<SshKeyAnalysis | null>(null);
  const { consumeForTool } = useFileDrop();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('ssh-key-inspector');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setInput(dropped.text);
    } else if (dropped.file) {
      dropped.file.text().then((t) => setInput(t)).catch(() => {});
    }
  }, [consumeForTool]);

  useEffect(() => {
    let cancelled = false;
    if (!input.trim()) {
      setAnalysis(null);
      setError(null);
      return;
    }
    parseSshPublicKey(input)
      .then((res) => {
        if (!cancelled) {
          setAnalysis(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAnalysis(null);
          setError(err instanceof Error ? err.message : 'Unable to parse OpenSSH public key.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [input]);

  const ratingTone =
    analysis?.rating === 'Strong'
      ? 'safe'
      : analysis?.rating === 'Acceptable'
        ? 'warn'
        : 'danger';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setInput(SAMPLE_ED25519)}
          className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[34px]"
        >
          Load Ed25519 sample
        </button>
        <ClearAction onConfirmClear={() => setInput('')} disabled={!input} />
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="ssh-key-input">OpenSSH Public Key or authorized_keys Line</FieldLabel>
        <textarea
          id="ssh-key-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={4}
          spellCheck={false}
          placeholder="ssh-ed25519 AAAA... user@host"
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
        />
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      {analysis && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="Strength Rating" value={analysis.rating} tone={ratingTone} />
            <MetricTile
              label="Algorithm"
              value={analysis.algorithmFamily}
              sublabel={analysis.keyType}
              tone="accent"
            />
            <MetricTile
              label="Key Size"
              value={analysis.keySizeBits ? `${analysis.keySizeBits} bits` : 'Unknown'}
              sublabel={analysis.curve}
            />
            <MetricTile label="Wire Blob Size" value={`${analysis.blobBytes} bytes`} />
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline text-xs">
            <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  OpenSSH SHA-256 Fingerprint
                </div>
                <div className="font-mono text-ink break-all">{analysis.fingerprintSha256}</div>
              </div>
              <CopyButton text={analysis.fingerprintSha256} />
            </div>
            <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  Legacy MD5 Fingerprint
                </div>
                <div className="font-mono text-ink-3 break-all">{analysis.fingerprintMd5}</div>
              </div>
              <CopyButton text={analysis.fingerprintMd5} />
            </div>
            <div className="p-3.5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Comment:</span>
              <span className="font-mono text-ink-2">{analysis.comment || '(none)'}</span>
            </div>
            {analysis.options.length > 0 && (
              <div className="p-3.5 space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  Parsed authorized_keys Options
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {analysis.options.map((opt) => (
                    <StatusBadge key={opt.raw} tone={opt.isHardening ? 'safe' : 'neutral'}>
                      {opt.raw}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            )}
          </div>

          {analysis.warnings.map((w) => (
            <InlineAlert key={w} tone="danger">
              {w}
            </InlineAlert>
          ))}

          {analysis.recommendations.length > 0 && (
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
              <div className="text-xs font-semibold text-ink">Hardening Recommendations</div>
              <ul className="list-disc pl-5 text-xs text-ink-3 space-y-1">
                {analysis.recommendations.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-2">
                Hardened authorized_keys Template (replace CIDR with your bastion IP)
              </span>
              <CopyButton text={analysis.hardenedAuthorizedKey} />
            </div>
            <pre className="overflow-x-auto rounded border border-hairline bg-canvas p-3 font-mono text-[11px] text-ink-2 break-all whitespace-pre-wrap">
              {analysis.hardenedAuthorizedKey}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

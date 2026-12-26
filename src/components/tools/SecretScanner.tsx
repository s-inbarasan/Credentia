import React, { useEffect, useMemo, useState } from 'react';
import { scanSecrets } from '../../utils/secretScanner';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_CONFIG = `# Synthetic demo values (not real credentials)
DATABASE_URL=postgres://appuser:demo_p4ss_9981@db.internal.example:5432/prod
STRIPE_KEY=STRIPE_TEST_SECRET_PLACEHOLDERss
CUSTOM_WEBHOOK_SECRET=9xK2mP7qR4tV8wZ1bN5cF3hJ6yL0dS
SAFE_SETTING=example_placeholder_value`;

export const SecretScanner: React.FC = () => {
  const [text, setText] = useState(SAMPLE_CONFIG);
  const { consumeForTool } = useFileDrop();
  const [enableEntropy, setEnableEntropy] = useState(true);

  useEffect(() => {
    const dropped = consumeForTool('secret-scanner');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setText(dropped.text);
    } else if (dropped.file) {
      dropped.file.text().then((t) => setText(t)).catch(() => {});
    }
  }, [consumeForTool]);

  const findings = useMemo(
    () => scanSecrets(text, enableEntropy),
    [text, enableEntropy]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setText(SAMPLE_CONFIG)}
            className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[36px]"
          >
            Load synthetic sample
          </button>
          <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
            <input
              type="checkbox"
              checked={enableEntropy}
              onChange={(e) => setEnableEntropy(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>High-entropy assignment heuristic</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton
            text={JSON.stringify(findings, null, 2)}
            label="Copy masked"
            disabled={findings.length === 0}
          />
          <DownloadButton filename="secret-scan-masked.json" jsonData={findings} label="Export JSON" />
          <ClearAction onConfirmClear={() => setText('')} disabled={!text} />
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="secret-scan-input">
          Paste .env, YAML, JSON, or Source Code (processed strictly in browser RAM; previews are masked)
        </FieldLabel>
        <textarea
          id="secret-scan-input"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          placeholder="Paste config or commit diff text to scan for exposed tokens and high-entropy keys…"
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile
          label="Potential Secrets"
          value={findings.length}
          tone={findings.length === 0 ? 'safe' : findings.some((f) => f.severity === 'critical') ? 'danger' : 'warn'}
        />
        <MetricTile
          label="Critical / High"
          value={findings.filter((f) => f.severity === 'critical' || f.severity === 'high').length}
          tone={findings.some((f) => f.severity === 'critical' || f.severity === 'high') ? 'danger' : 'safe'}
        />
        <MetricTile
          label="Provider Rules Active"
          value="19 Signatures + Entropy"
          tone="accent"
        />
      </div>

      {findings.length === 0 ? (
        <InlineAlert tone="safe" title="No matching secret signatures detected">
          No known token prefixes, private key headers, database passwords, or high-entropy credential assignments were flagged.
        </InlineAlert>
      ) : (
        <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
          {findings.map((f, idx) => (
            <div key={`${f.line}-${f.ruleId}-${idx}`} className="p-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-ink-muted">L{f.line}</span>
                  <span className="text-xs font-semibold text-ink">{f.provider}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-ink-muted">H={f.entropy}</span>
                  <StatusBadge tone={f.severity === 'critical' || f.severity === 'high' ? 'danger' : 'warn'}>
                    {f.severity}
                  </StatusBadge>
                </div>
              </div>
              <div className="font-mono text-xs text-warn-ink">Masked match: {f.preview}</div>
              <p className="text-[11px] text-ink-muted">Action: {f.remediation}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

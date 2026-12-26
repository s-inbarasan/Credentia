import React, { useMemo, useState } from 'react';
import {
  calculateCvss31,
  parseCvssVector,
  type CvssAc,
  type CvssAv,
  type CvssCia,
  type CvssMetrics,
  type CvssPr,
  type CvssS,
  type CvssUi,
} from '../../utils/cvss';
import {
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

const INITIAL_METRICS: CvssMetrics = {
  AV: 'N',
  AC: 'L',
  PR: 'N',
  UI: 'N',
  S: 'U',
  C: 'H',
  I: 'H',
  A: 'H',
};

function OptionGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ v: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-medium text-ink-2">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = value === opt.v;
          return (
            <button
              key={opt.v}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.v)}
              className={`rounded border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[34px] ${
                active
                  ? 'border-accent-border bg-accent/12 text-accent-ink'
                  : 'border-hairline bg-surface text-ink-muted hover:text-ink hover:border-strong'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const CvssCalculator: React.FC = () => {
  const [metrics, setMetrics] = useState<CvssMetrics>(INITIAL_METRICS);
  const [vectorInput, setVectorInput] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [compareVector, setCompareVector] = useState('CVSS:3.1/AV:N/AC:H/PR:L/UI:R/S:U/C:H/I:N/A:N');

  const result = useMemo(() => calculateCvss31(metrics), [metrics]);
  const compareParsed = useMemo(
    () => (compareVector.trim() ? parseCvssVector(compareVector) : {}),
    [compareVector]
  );
  const compareResult = useMemo(
    () => (compareParsed.metrics ? calculateCvss31(compareParsed.metrics) : null),
    [compareParsed]
  );

  const applyVector = () => {
    const parsed = parseCvssVector(vectorInput);
    if (parsed.error) {
      setParseError(parsed.error);
      return;
    }
    if (parsed.metrics) {
      setMetrics(parsed.metrics);
      setParseError(null);
    }
  };

  const severityTone =
    result.severity === 'Critical' || result.severity === 'High'
      ? 'danger'
      : result.severity === 'Medium'
        ? 'warn'
        : result.severity === 'Low'
          ? 'accent'
          : 'safe';

  const markdownSummary = [
    `### CVSS v3.1 Severity Assessment`,
    `- **Base Score:** ${result.score.toFixed(1)} (${result.severity})`,
    `- **Vector:** \`${result.vector}\``,
    `- **Impact Subscore:** ${result.impactSubScore.toFixed(1)}`,
    `- **Exploitability Subscore:** ${result.exploitabilitySubScore.toFixed(1)}`,
  ].join('\n');

  const delta = compareResult ? Math.round((result.score - compareResult.score) * 10) / 10 : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile label="Base Score" value={result.score.toFixed(1)} tone={severityTone} />
        <MetricTile label="Severity Rating" value={result.severity} tone={severityTone} />
        <MetricTile label="Impact Subscore" value={result.impactSubScore.toFixed(1)} />
        <MetricTile label="Exploitability Subscore" value={result.exploitabilitySubScore.toFixed(1)} />
      </div>

      {/* Vector String Bar */}
      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              Generated CVSS v3.1 Vector
            </div>
            <div className="font-mono text-sm text-accent-ink break-all">{result.vector}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={result.vector} label="Copy Vector" />
            <CopyButton text={markdownSummary} label="Copy MD" />
            <DownloadButton filename="cvss-advisory.md" content={markdownSummary} label="Save MD" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-hairline">
          <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted mr-1">
            Presets:
          </span>
          {[
            { label: 'RCE (9.8)', vec: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' },
            { label: 'SQLi (8.8)', vec: 'CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H' },
            { label: 'Info Leak (7.5)', vec: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:N' },
            { label: 'Stored XSS (5.4)', vec: 'CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:C/C:L/I:L/A:N' },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                const parsed = parseCvssVector(preset.vec);
                if (parsed.metrics) {
                  setMetrics(parsed.metrics);
                  setVectorInput(preset.vec);
                  setParseError(null);
                }
              }}
              className="rounded border border-hairline bg-surface hover:border-strong px-2.5 py-1 text-[11px] font-medium text-ink-2 hover:text-ink transition-colors cursor-pointer min-h-[32px]"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setMetrics(INITIAL_METRICS);
              setVectorInput('');
              setParseError(null);
            }}
            className="rounded border border-hairline bg-surface hover:border-strong px-2.5 py-1 text-[11px] text-ink-muted hover:text-ink transition-colors cursor-pointer min-h-[32px] ml-auto"
          >
            Reset
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-hairline">
          <input
            type="text"
            value={vectorInput}
            onChange={(e) => setVectorInput(e.target.value)}
            placeholder="Paste existing CVSS:3.1/... vector to load"
            aria-label="Paste CVSS vector string"
            className="flex-1 rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-subtle min-h-[38px]"
          />
          <button
            type="button"
            onClick={applyVector}
            className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-4 py-2 text-xs font-medium text-ink cursor-pointer min-h-[38px]"
          >
            Parse Vector
          </button>
        </div>
        {parseError && <InlineAlert tone="danger">{parseError}</InlineAlert>}
      </div>

      {/* Metric Selectors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Exploitability Metrics
          </div>
          <OptionGroup<CvssAv>
            label="Attack Vector (AV)"
            value={metrics.AV}
            onChange={(AV) => setMetrics({ ...metrics, AV })}
            options={[
              { v: 'N', label: 'Network (N)' },
              { v: 'A', label: 'Adjacent (A)' },
              { v: 'L', label: 'Local (L)' },
              { v: 'P', label: 'Physical (P)' },
            ]}
          />
          <OptionGroup<CvssAc>
            label="Attack Complexity (AC)"
            value={metrics.AC}
            onChange={(AC) => setMetrics({ ...metrics, AC })}
            options={[
              { v: 'L', label: 'Low (L)' },
              { v: 'H', label: 'High (H)' },
            ]}
          />
          <OptionGroup<CvssPr>
            label="Privileges Required (PR)"
            value={metrics.PR}
            onChange={(PR) => setMetrics({ ...metrics, PR })}
            options={[
              { v: 'N', label: 'None (N)' },
              { v: 'L', label: 'Low (L)' },
              { v: 'H', label: 'High (H)' },
            ]}
          />
          <OptionGroup<CvssUi>
            label="User Interaction (UI)"
            value={metrics.UI}
            onChange={(UI) => setMetrics({ ...metrics, UI })}
            options={[
              { v: 'N', label: 'None (N)' },
              { v: 'R', label: 'Required (R)' },
            ]}
          />
        </div>

        <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Scope & Impact Metrics
          </div>
          <OptionGroup<CvssS>
            label="Scope (S)"
            value={metrics.S}
            onChange={(S) => setMetrics({ ...metrics, S })}
            options={[
              { v: 'U', label: 'Unchanged (U)' },
              { v: 'C', label: 'Changed (C)' },
            ]}
          />
          <OptionGroup<CvssCia>
            label="Confidentiality (C)"
            value={metrics.C}
            onChange={(C) => setMetrics({ ...metrics, C })}
            options={[
              { v: 'N', label: 'None (N)' },
              { v: 'L', label: 'Low (L)' },
              { v: 'H', label: 'High (H)' },
            ]}
          />
          <OptionGroup<CvssCia>
            label="Integrity (I)"
            value={metrics.I}
            onChange={(I) => setMetrics({ ...metrics, I })}
            options={[
              { v: 'N', label: 'None (N)' },
              { v: 'L', label: 'Low (L)' },
              { v: 'H', label: 'High (H)' },
            ]}
          />
          <OptionGroup<CvssCia>
            label="Availability (A)"
            value={metrics.A}
            onChange={(A) => setMetrics({ ...metrics, A })}
            options={[
              { v: 'N', label: 'None (N)' },
              { v: 'L', label: 'Low (L)' },
              { v: 'H', label: 'High (H)' },
            ]}
          />
        </div>
      </div>

      {/* Compare baseline */}
      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
        <FieldLabel htmlFor="cvss-compare">Compare Against Baseline Vector</FieldLabel>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <input
            id="cvss-compare"
            type="text"
            value={compareVector}
            onChange={(e) => setCompareVector(e.target.value)}
            className="flex-1 rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[38px]"
          />
          {compareResult && delta !== null && (
            <div className="flex items-center gap-2 shrink-0">
              <StatusBadge tone="neutral">Baseline: {compareResult.score.toFixed(1)}</StatusBadge>
              <StatusBadge tone={delta > 0 ? 'danger' : delta < 0 ? 'safe' : 'neutral'}>
                {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)} delta
              </StatusBadge>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

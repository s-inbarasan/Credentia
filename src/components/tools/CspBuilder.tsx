import React, { useState, useMemo } from 'react';
import {
  CSP_DIRECTIVE_CATALOG,
  evaluateCsp,
  formatCspMetaTag,
  parseCsp,
  serializeCsp,
} from '../../utils/csp';
import {
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const STRICT_PRESET =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const PERMISSIVE_PRESET =
  "default-src * 'unsafe-inline' 'unsafe-eval' data: http:";

export const CspBuilder: React.FC = () => {
  const [mode, setMode] = useState<'builder' | 'evaluator'>('builder');
  const [outputFormat, setOutputFormat] = useState<'header' | 'meta' | 'nginx' | 'caddy'>('header');
  const [rawPolicy, setRawPolicy] = useState(STRICT_PRESET);
  const [directiveMap, setDirectiveMap] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const d of parseCsp(STRICT_PRESET)) {
      initial[d.name] = d.values.join(' ');
    }
    return initial;
  });

  const activePolicy = useMemo(() => {
    if (mode === 'evaluator') return rawPolicy.trim();
    const list = CSP_DIRECTIVE_CATALOG.filter((item) => {
      const val = directiveMap[item.name];
      return typeof val === 'string' && val.trim().length > 0;
    }).map((item) => ({
      name: item.name,
      values: directiveMap[item.name].trim().split(/\s+/).filter(Boolean),
    }));
    return serializeCsp(list);
  }, [mode, rawPolicy, directiveMap]);

  const evaluation = useMemo(() => evaluateCsp(activePolicy), [activePolicy]);

  const formattedOutput = useMemo(() => {
    if (!activePolicy) return '';
    switch (outputFormat) {
      case 'header':
        return `Content-Security-Policy: ${activePolicy}`;
      case 'meta':
        return formatCspMetaTag(activePolicy);
      case 'nginx':
        return `add_header Content-Security-Policy "${activePolicy.replace(/"/g, '\\"')}" always;`;
      case 'caddy':
        return `header Content-Security-Policy "${activePolicy.replace(/"/g, '\\"')}"`;
    }
  }, [activePolicy, outputFormat]);

  const loadIntoBuilder = (policyStr: string) => {
    const next: Record<string, string> = {};
    for (const d of parseCsp(policyStr)) {
      next[d.name] = d.values.join(' ');
    }
    setDirectiveMap(next);
    setRawPolicy(policyStr);
  };

  const gradeTone =
    evaluation.grade === 'A'
      ? 'safe'
      : evaluation.grade === 'B'
      ? 'accent'
      : evaluation.grade === 'C'
      ? 'warn'
      : 'danger';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="CSP tool mode"
          value={mode}
          onChange={(next) => {
            if (next === 'evaluator') setRawPolicy(activePolicy);
            else loadIntoBuilder(rawPolicy);
            setMode(next);
          }}
          options={[
            { value: 'builder', label: 'Directive Builder' },
            { value: 'evaluator', label: 'Evaluate Existing CSP' },
          ]}
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => loadIntoBuilder(STRICT_PRESET)}
            className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-2.5 py-1.5 text-xs text-ink-2 transition-colors cursor-pointer min-h-[34px]"
          >
            Strict Baseline
          </button>
          <button
            type="button"
            onClick={() => {
              loadIntoBuilder(PERMISSIVE_PRESET);
              setMode('evaluator');
            }}
            className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-2.5 py-1.5 text-xs text-ink-2 transition-colors cursor-pointer min-h-[34px]"
          >
            Weak Sample
          </button>
        </div>
      </div>

      {mode === 'builder' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {CSP_DIRECTIVE_CATALOG.map((item) => {
            const inputId = `csp-dir-${item.name}`;
            return (
              <div
                key={item.name}
                className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1.5"
              >
                <FieldLabel
                  htmlFor={inputId}
                  right={
                    <button
                      type="button"
                      onClick={() =>
                        setDirectiveMap((prev) => ({
                          ...prev,
                          [item.name]: prev[item.name] ? '' : item.defaultValue,
                        }))
                      }
                      className="font-mono text-[10px] text-accent-ink hover:text-accent-ink cursor-pointer"
                    >
                      {directiveMap[item.name] ? 'Omit' : 'Default'}
                    </button>
                  }
                >
                  <span className="font-mono">{item.label}</span>
                </FieldLabel>
                <input
                  id={inputId}
                  type="text"
                  value={directiveMap[item.name] || ''}
                  onChange={(e) =>
                    setDirectiveMap((prev) => ({ ...prev, [item.name]: e.target.value }))
                  }
                  spellCheck={false}
                  placeholder={`Omitted (e.g. ${item.defaultValue})`}
                  className="w-full rounded border border-hairline bg-surface px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[36px]"
                />
                <p className="text-[11px] text-ink-muted">{item.hint}</p>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          <FieldLabel htmlFor="csp-raw-input">Paste Content-Security-Policy Header Value</FieldLabel>
          <textarea
            id="csp-raw-input"
            value={rawPolicy}
            onChange={(e) => setRawPolicy(e.target.value)}
            spellCheck={false}
            placeholder="default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'"
            className="w-full h-28 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
          />
        </div>
      )}

      {/* Score tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile label="Policy Grade" value={evaluation.grade} sublabel={`Score ${evaluation.score} / 100`} tone={gradeTone} />
        <MetricTile label="Directives" value={evaluation.directives.length} sublabel="Parsed unique entries" />
        <MetricTile
          label="Issues Flagged"
          value={evaluation.findings.filter((f) => f.severity !== 'pass').length}
          sublabel={`${evaluation.findings.filter((f) => f.severity === 'high').length} high severity`}
          tone={evaluation.findings.some((f) => f.severity === 'high') ? 'danger' : 'safe'}
        />
      </div>

      {/* Exportable header / config output */}
      <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
        <div className="px-4 py-2.5 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            ariaLabel="CSP export format"
            value={outputFormat}
            onChange={setOutputFormat}
            options={[
              { value: 'header', label: 'HTTP Header' },
              { value: 'meta', label: 'HTML Meta' },
              { value: 'nginx', label: 'Nginx' },
              { value: 'caddy', label: 'Caddy' },
            ]}
          />
          <div className="flex items-center gap-2">
            <CopyButton text={formattedOutput} label="Copy snippet" disabled={!formattedOutput} />
            <DownloadButton
              filename="csp-policy.txt"
              content={formattedOutput + '\n'}
              label="Save"
              disabled={!formattedOutput}
            />
          </div>
        </div>
        <pre className="p-4 font-mono text-xs text-accent-ink whitespace-pre-wrap break-all select-all leading-relaxed">
          {formattedOutput || 'Configure at least one directive to generate a header.'}
        </pre>
        {outputFormat === 'meta' && (
          <div className="px-4 py-2 border-t border-hairline text-[11px] text-ink-muted">
            Note: browsers ignore <span className="font-mono">frame-ancestors</span>, <span className="font-mono">report-uri</span>, and <span className="font-mono">sandbox</span> inside meta tags; those are stripped above.
          </div>
        )}
      </div>

      {/* Evaluation findings */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold text-ink-2">Policy Audit Findings</h3>
        {evaluation.findings.map((f, idx) => (
          <InlineAlert
            key={`${f.directive}-${idx}`}
            tone={f.severity === 'high' ? 'danger' : f.severity === 'medium' ? 'warn' : f.severity === 'pass' ? 'safe' : 'info'}
            title={`${f.directive} — ${f.message}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{f.recommendation}</span>
              <StatusBadge
                tone={f.severity === 'high' ? 'danger' : f.severity === 'medium' ? 'warn' : f.severity === 'pass' ? 'safe' : 'info'}
              >
                {f.severity}
              </StatusBadge>
            </div>
          </InlineAlert>
        ))}
      </div>
    </div>
  );
};

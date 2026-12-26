import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, RotateCcw, Search, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useFileDrop } from '../../context/FileDropContext';
import {
  SAMPLE_SARIF,
  parseSarifReport,
  sarifFindingsToCsv,
  type SarifLevel,
} from '../../utils/sarifViewer';
import { downloadTextFile } from '../../utils/download';
import {
  CopyButton,
  InlineAlert,
  MetricTile,
  PanelCard,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

type LevelFilter = 'all' | SarifLevel;

export const SarifViewer: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [raw, setRaw] = useState(SAMPLE_SARIF);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [query, setQuery] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dropped = consumeForTool('sarif-viewer');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setRaw(dropped.text);
    } else if (dropped.file && dropped.file.size <= 25 * 1024 * 1024) {
      dropped.file.text().then((t) => {
        setRaw(t);
        toast.success(`Loaded ${dropped.file!.name} locally`);
      }).catch(() => toast.error('Could not read dropped SARIF file.'));
    }
  }, [consumeForTool]);

  const result = useMemo(() => (raw.trim() ? parseSarifReport(raw) : null), [raw]);

  const filtered = useMemo(() => {
    if (!result || !result.ok) return [];
    const q = query.trim().toLowerCase();
    return result.data.findings.filter((f) => {
      if (levelFilter !== 'all' && f.level !== levelFilter) return false;
      if (!q) return true;
      return (
        f.ruleId.toLowerCase().includes(q) ||
        f.message.toLowerCase().includes(q) ||
        (f.file || '').toLowerCase().includes(q) ||
        f.toolName.toLowerCase().includes(q) ||
        f.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [result, levelFilter, query]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error('File exceeds the 25 MB browser limit.');
      return;
    }
    const text = await file.text();
    setRaw(text);
    toast.success(`Loaded ${file.name} locally`);
    e.target.value = '';
  };

  const badgeTone = (level: SarifLevel) =>
    level === 'error' ? 'danger' : level === 'warning' ? 'warn' : level === 'note' ? 'info' : 'neutral';

  return (
    <div className="space-y-6">
      <PanelCard
        title="SARIF v2.1.0 Report Input"
        subtitle="Inspect reports exported by Semgrep, OpenGrep, Trivy, Gitleaks, Checkov, Grype, OSV-Scanner, or CodeQL — strictly on-device."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".sarif,.json,application/json"
              onChange={handleFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink cursor-pointer min-h-[34px]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Open SARIF</span>
            </button>
            <button
              type="button"
              onClick={() => setRaw(SAMPLE_SARIF)}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Sample</span>
            </button>
            <button
              type="button"
              onClick={() => setRaw('')}
              className="rounded-md border border-hairline bg-surface hover:border-strong px-3 py-1.5 text-xs text-ink-muted hover:text-ink cursor-pointer min-h-[34px]"
            >
              Clear
            </button>
          </div>
        }
      >
        <textarea
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          spellCheck={false}
          aria-label="SARIF JSON input"
          placeholder="Paste SARIF JSON report here..."
          className="w-full h-44 rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-ink focus:outline-none focus:border-strong resize-y"
        />
      </PanelCard>

      {result && result.ok === false && (
        <InlineAlert tone="danger" title="Could not parse SARIF report">
          {result.error}
        </InlineAlert>
      )}

      {result && result.ok && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Total Findings"
              value={result.data.totalFindings}
              sublabel={`${result.data.runCount} run(s) · ${result.data.tools.join(', ')}`}
            />
            <MetricTile
              label="Errors"
              value={result.data.counts.error}
              sublabel="High priority findings"
              tone={result.data.counts.error > 0 ? 'danger' : 'safe'}
            />
            <MetricTile
              label="Warnings"
              value={result.data.counts.warning}
              sublabel="Needs review"
              tone={result.data.counts.warning > 0 ? 'warn' : 'safe'}
            />
            <MetricTile
              label="Affected Files"
              value={result.data.uniqueFiles}
              sublabel={`${result.data.uniqueRules} unique rule(s)`}
            />
          </div>

          <PanelCard
            title="Findings Triage"
            subtitle={`Showing ${filtered.length} of ${result.data.totalFindings} results`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton
                  text={sarifFindingsToCsv(filtered)}
                  label="Copy CSV"
                  disabled={filtered.length === 0}
                />
                <button
                  type="button"
                  onClick={() => downloadTextFile('sarif-findings.csv', sarifFindingsToCsv(filtered), 'text/csv')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong px-2.5 py-1.5 text-xs text-ink-2 hover:text-ink cursor-pointer min-h-[36px]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            }
          >
            <div className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <SegmentedControl<LevelFilter>
                  ariaLabel="Filter findings by severity"
                  value={levelFilter}
                  onChange={setLevelFilter}
                  options={[
                    { value: 'all', label: `All (${result.data.totalFindings})` },
                    { value: 'error', label: `Error (${result.data.counts.error})` },
                    { value: 'warning', label: `Warn (${result.data.counts.warning})` },
                    { value: 'note', label: `Note (${result.data.counts.note})` },
                  ]}
                />
                <div className="relative lg:w-72">
                  <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search rule ID, file, CWE..."
                    className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-3 py-2 text-xs text-ink focus:outline-none focus:border-strong"
                  />
                </div>
              </div>

              <div className="space-y-3">
                {filtered.slice(0, 150).map((f) => (
                  <article key={f.id} className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <StatusBadge tone={badgeTone(f.level)}>{f.level}</StatusBadge>
                        <code className="font-mono text-xs font-semibold text-ink break-all">{f.ruleId}</code>
                      </div>
                      <span className="font-mono text-[10px] text-ink-muted">{f.toolName}</span>
                    </div>

                    <p className="text-xs text-ink-2 leading-relaxed">{f.message}</p>

                    {f.file && (
                      <div className="font-mono text-[11px] text-ink-3">
                        {f.file}
                        {f.startLine ? `:${f.startLine}` : ''}
                      </div>
                    )}

                    {f.snippet && (
                      <pre className="rounded border border-hairline bg-canvas p-2.5 font-mono text-[11px] text-ink overflow-x-auto">
                        <code>{f.snippet}</code>
                      </pre>
                    )}

                    {(f.tags.length > 0 || f.helpUri) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {f.tags.map((t) => (
                          <span key={t} className="rounded border border-hairline px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                            {t}
                          </span>
                        ))}
                        {f.helpUri && (
                          <a
                            href={f.helpUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-mono text-accent-ink hover:underline ml-auto"
                          >
                            Rule docs &rarr;
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                ))}
                {filtered.length === 0 && (
                  <p className="text-xs text-ink-muted py-4 text-center">No findings match the current filter.</p>
                )}
              </div>
            </div>
          </PanelCard>
        </>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useFileDrop } from '../../context/FileDropContext';
import { SAMPLE_YARA_RULE, lintYaraRules } from '../../utils/yaraLinter';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  InlineAlert,
  MetricTile,
  PanelCard,
  StatusBadge,
} from '../ui/WorkbenchUI';

export const YaraLinter: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [source, setSource] = useState(SAMPLE_YARA_RULE);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dropped = consumeForTool('yara-linter');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setSource(dropped.text);
    } else if (dropped.file && dropped.file.size <= 5 * 1024 * 1024) {
      dropped.file.text().then((t) => {
        setSource(t);
        toast.success(`Loaded ${dropped.file!.name} locally`);
      }).catch(() => toast.error('Could not read dropped rule file.'));
    }
  }, [consumeForTool]);

  const report = useMemo(() => (source.trim() ? lintYaraRules(source) : null), [source]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Rule file exceeds 5 MB.');
      return;
    }
    const text = await file.text();
    setSource(text);
    toast.success(`Loaded ${file.name} locally`);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <PanelCard
        title="YARA / YARA-X Rule Source"
        subtitle="Static structural linting only — does not compile or execute rules against host files. Pair with local yara-x or yara CLI for scanning."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".yar,.yara,.txt,text/plain"
              onChange={handleFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink cursor-pointer min-h-[36px]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Open .yar</span>
            </button>
            <button
              type="button"
              onClick={() => setSource(SAMPLE_YARA_RULE)}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[36px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Sample</span>
            </button>
            <CopyButton text={source} label="Copy" />
            <DownloadButton
              filename="rules.yar"
              content={source}
              mimeType="text/plain"
              label=".yar"
            />
            <ClearAction onConfirmClear={() => setSource('')} disabled={!source} />
          </div>
        }
      >
        <textarea
          value={source}
          onChange={(e) => setSource(e.target.value)}
          spellCheck={false}
          aria-label="YARA rule source"
          placeholder="Paste YARA / YARA-X rules here..."
          className="w-full h-56 rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-ink focus:outline-none focus:border-strong resize-y leading-relaxed"
        />
      </PanelCard>

      {report && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="Rules Parsed" value={report.rules.length} sublabel={`${report.imports.length} module import(s)`} />
            <MetricTile
              label="Errors"
              value={report.errorCount}
              sublabel="Structural blockers"
              tone={report.errorCount > 0 ? 'danger' : 'safe'}
            />
            <MetricTile
              label="Warnings"
              value={report.warningCount}
              sublabel="Unused strings / perf notes"
              tone={report.warningCount > 0 ? 'warn' : 'safe'}
            />
            <MetricTile
              label="Imports"
              value={report.imports.length > 0 ? report.imports.join(', ') : 'None'}
              sublabel="Declared YARA modules"
            />
          </div>

          {report.issues.length > 0 ? (
            <PanelCard title="Lint Diagnostics" subtitle="Static checks for YARA & YARA-X hygiene">
              <div className="space-y-2">
                {report.issues.map((issue, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-start gap-2.5 rounded-md border border-hairline bg-surface-inset p-3 text-xs"
                  >
                    <StatusBadge
                      tone={issue.severity === 'error' ? 'danger' : issue.severity === 'warning' ? 'warn' : 'info'}
                    >
                      {issue.severity}
                    </StatusBadge>
                    {issue.rule && <code className="font-mono text-ink font-medium">{issue.rule}</code>}
                    <span className="text-ink-2 flex-1 min-w-[200px]">{issue.message}</span>
                  </div>
                ))}
              </div>
            </PanelCard>
          ) : (
            <InlineAlert tone="safe" title="No structural issues detected">
              Syntax balance, identifiers, conditions, and string references look clean. Validate final compilation locally with <code className="font-mono">yr check rules.yar</code> (YARA-X) or <code className="font-mono">yarac</code>.
            </InlineAlert>
          )}

          {report.rules.length > 0 && (
            <PanelCard title="Rule Structure Summary">
              <div className="space-y-3">
                {report.rules.map((r) => (
                  <div key={r.name} className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {r.modifiers.map((m) => (
                          <StatusBadge key={m} tone="neutral">{m}</StatusBadge>
                        ))}
                        <code className="font-mono text-sm font-semibold text-ink">{r.name}</code>
                        {r.tags.map((t) => (
                          <span key={t} className="font-mono text-[10px] text-ink-muted border border-hairline rounded px-1.5 py-0.5">
                            :{t}
                          </span>
                        ))}
                      </div>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {r.strings.length} string(s) · {r.metaKeys.length} meta key(s)
                      </span>
                    </div>

                    {r.strings.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {r.strings.map((s) => (
                          <div key={s.id} className="rounded border border-hairline bg-canvas px-2.5 py-1.5 flex items-center gap-2 text-[11px] font-mono min-w-0">
                            <span className={r.unreferencedStrings.includes(s.id) ? 'text-warn-ink font-semibold' : 'text-accent-ink font-semibold'}>
                              {s.id}
                            </span>
                            <span className="text-ink-muted uppercase text-[9px]">{s.kind}</span>
                            <span className="text-ink-3 truncate">{s.preview}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </PanelCard>
          )}
        </>
      )}
    </div>
  );
};

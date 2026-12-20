import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { computeTextDiff } from '../../utils/textTools';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  MetricTile,
  SegmentedControl,
} from '../ui/WorkbenchUI';
import { cn } from '../../utils/cn';

const SAMPLE_LEFT = `server {
  listen 443 ssl;
  server_name example.com;
  add_header X-Frame-Options "SAMEORIGIN";
  keepalive_timeout 65;
}`;

const SAMPLE_RIGHT = `server {
  listen 443 ssl http2;
  server_name example.com;
  add_header X-Frame-Options "DENY";
  add_header Referrer-Policy "strict-origin-when-cross-origin";
  keepalive_timeout 65;
}`;

export const TextCompare: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [left, setLeft] = useState(SAMPLE_LEFT);
  const [right, setRight] = useState(SAMPLE_RIGHT);
  const [view, setView] = useState<'unified' | 'split'>('unified');
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);

  useEffect(() => {
    const dropped = consumeForTool('text-compare');
    if (dropped) {
      if (dropped.text !== undefined) {
        setLeft(dropped.text);
      } else if (dropped.file) {
        dropped.file.text().then((t) => setLeft(t)).catch(() => {});
      }
    }
  }, [consumeForTool]);

  const diff = useMemo(
    () => computeTextDiff(left, right, { ignoreCase, ignoreWhitespace }),
    [left, right, ignoreCase, ignoreWhitespace]
  );

  const handleUploadSide = (side: 'left' | 'right') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((t) => (side === 'left' ? setLeft(t) : setRight(t))).catch(() => {});
    e.target.value = '';
  };

  const handleSwap = () => {
    setLeft(right);
    setRight(left);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            ariaLabel="Diff view mode"
            value={view}
            onChange={setView}
            options={[
              { value: 'unified', label: 'Unified diff' },
              { value: 'split', label: 'Side-by-side' },
            ]}
          />
          <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
            <input
              type="checkbox"
              checked={ignoreCase}
              onChange={(e) => setIgnoreCase(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Ignore case</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(e) => setIgnoreWhitespace(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Ignore spacing</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-2.5 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px]"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Swap</span>
          </button>
          <CopyButton text={diff.unified} label="Copy diff" />
          <DownloadButton filename="comparison.diff" content={diff.unified} mimeType="text/plain" label="Export .diff" />
          <ClearAction
            onConfirmClear={() => {
              setLeft('');
              setRight('');
            }}
            disabled={!left && !right}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile label="Added lines" value={`+${diff.added}`} tone={diff.added > 0 ? 'safe' : 'default'} />
        <MetricTile label="Removed lines" value={`-${diff.removed}`} tone={diff.removed > 0 ? 'danger' : 'default'} />
        <MetricTile label="Unchanged" value={diff.unchanged} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <FieldLabel
            htmlFor="diff-left-input"
            right={
              <label className="text-xs text-accent-ink hover:text-accent-ink cursor-pointer">
                Open file
                <input type="file" onChange={handleUploadSide('left')} className="sr-only" />
              </label>
            }
          >
            Original Text
          </FieldLabel>
          <textarea
            id="diff-left-input"
            value={left}
            onChange={(e) => setLeft(e.target.value)}
            rows={8}
            spellCheck={false}
            placeholder="Paste original text here…"
            className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none leading-relaxed"
          />
        </div>

        <div className="space-y-1.5">
          <FieldLabel
            htmlFor="diff-right-input"
            right={
              <label className="text-xs text-accent-ink hover:text-accent-ink cursor-pointer">
                Open file
                <input type="file" onChange={handleUploadSide('right')} className="sr-only" />
              </label>
            }
          >
            Modified Text
          </FieldLabel>
          <textarea
            id="diff-right-input"
            value={right}
            onChange={(e) => setRight(e.target.value)}
            rows={8}
            spellCheck={false}
            placeholder="Paste modified text here…"
            className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none leading-relaxed"
          />
        </div>
      </div>

      <div className="rounded-lg border border-hairline bg-canvas overflow-hidden">
        <div className="px-4 py-2.5 border-b border-hairline bg-surface flex items-center justify-between text-xs">
          <span className="font-medium text-ink-2">Line-by-Line Changes</span>
          {diff.added === 0 && diff.removed === 0 && (
            <span className="text-safe">Both texts match</span>
          )}
        </div>

        {view === 'unified' ? (
          <div className="overflow-x-auto font-mono text-xs">
            {diff.lines.length === 0 ? (
              <div className="px-4 py-8 text-center text-ink-muted">Paste text above to compare lines.</div>
            ) : (
              diff.lines.map((line, idx) => (
                <div
                  key={idx}
                  className={cn(
                    'flex items-start px-3 py-1 border-b border-hairline/60 last:border-b-0 whitespace-pre-wrap break-all',
                    line.type === 'added' && 'bg-safe-soft text-safe-ink',
                    line.type === 'removed' && 'bg-danger-soft text-danger-ink',
                    line.type === 'equal' && 'text-ink-3'
                  )}
                >
                  <span className="w-9 shrink-0 text-ink-subtle select-none text-right pr-2">
                    {line.leftNum ?? ''}
                  </span>
                  <span className="w-9 shrink-0 text-ink-subtle select-none text-right pr-2">
                    {line.rightNum ?? ''}
                  </span>
                  <span className="w-5 shrink-0 select-none font-semibold">
                    {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                  </span>
                  <span className="flex-1 min-w-0">{line.text || ' '}</span>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="overflow-x-auto font-mono text-xs">
            {diff.lines.length === 0 ? (
              <div className="px-4 py-8 text-center text-ink-muted">Paste text above to compare lines.</div>
            ) : (
              <table className="w-full min-w-[640px] table-fixed border-collapse">
                <tbody>
                  {diff.lines.map((line, idx) => (
                    <tr key={idx} className="border-b border-hairline/60 last:border-b-0">
                      <td
                        className={cn(
                          'w-1/2 px-3 py-1 align-top whitespace-pre-wrap break-all border-r border-hairline',
                          line.type === 'removed' && 'bg-danger-soft text-danger-ink',
                          line.type === 'equal' && 'text-ink-3',
                          line.type === 'added' && 'bg-surface-inset'
                        )}
                      >
                        {line.type !== 'added' && (
                          <div className="flex gap-2">
                            <span className="w-7 shrink-0 text-ink-subtle text-right select-none">{line.leftNum}</span>
                            <span className="flex-1 min-w-0">{line.text || ' '}</span>
                          </div>
                        )}
                      </td>
                      <td
                        className={cn(
                          'w-1/2 px-3 py-1 align-top whitespace-pre-wrap break-all',
                          line.type === 'added' && 'bg-safe-soft text-safe-ink',
                          line.type === 'equal' && 'text-ink-3',
                          line.type === 'removed' && 'bg-surface-inset'
                        )}
                      >
                        {line.type !== 'removed' && (
                          <div className="flex gap-2">
                            <span className="w-7 shrink-0 text-ink-subtle text-right select-none">{line.rightNum}</span>
                            <span className="flex-1 min-w-0">{line.text || ' '}</span>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

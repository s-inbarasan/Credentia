import React, { useEffect, useState } from 'react';
import { convertCase, type CaseAction } from '../../utils/textTools';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  MetricTile,
} from '../ui/WorkbenchUI';

const CASE_ACTIONS: Array<{ id: CaseAction; label: string }> = [
  { id: 'upper', label: 'UPPERCASE' },
  { id: 'lower', label: 'lowercase' },
  { id: 'title', label: 'Title Case' },
  { id: 'sentence', label: 'Sentence case' },
  { id: 'camel', label: 'camelCase' },
  { id: 'pascal', label: 'PascalCase' },
  { id: 'snake', label: 'snake_case' },
  { id: 'kebab', label: 'kebab-case' },
  { id: 'constant', label: 'CONSTANT_CASE' },
  { id: 'slug', label: 'url-slug' },
];

const SAMPLE_TEXT =
  '  Security Headers Report\n\nsecurity headers report\nCache Control Policy\nAccess Control Origin  ';

export const CaseFormatter: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [text, setText] = useState(SAMPLE_TEXT);
  const [history, setHistory] = useState<string[]>([]);
  const [lastAction, setLastAction] = useState<string>('Ready');

  useEffect(() => {
    const dropped = consumeForTool('case-formatter');
    if (dropped) {
      if (dropped.text !== undefined) {
        setText(dropped.text);
        setHistory([]);
      } else if (dropped.file) {
        dropped.file.text().then((t) => {
          setText(t);
          setHistory([]);
        }).catch(() => {});
      }
    }
  }, [consumeForTool]);

  const applyTransform = (fn: (prev: string) => string, label: string) => {
    setHistory((h) => [...h.slice(-19), text]);
    setText(fn(text));
    setLastAction(label);
  };

  const handleUndo = () => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1];
      setText(prev);
      setLastAction('Undone');
      return h.slice(0, -1);
    });
  };

  const applyCase = (action: CaseAction, label: string) => {
    applyTransform((prev) => convertCase(prev, action), label);
  };

  const applyLineOp = (op: 'trim' | 'sort-asc' | 'sort-desc' | 'reverse' | 'dedupe' | 'no-blanks', label: string) => {
    applyTransform((prev) => {
      const lines = prev.split(/\r?\n/);
      switch (op) {
        case 'trim':
          return lines.map((l) => l.trim().replace(/[ \t]+/g, ' ')).join('\n');
        case 'sort-asc':
          return [...lines].sort((a, b) => a.localeCompare(b)).join('\n');
        case 'sort-desc':
          return [...lines].sort((a, b) => b.localeCompare(a)).join('\n');
        case 'reverse':
          return [...lines].reverse().join('\n');
        case 'dedupe': {
          const seen = new Set<string>();
          return lines
            .filter((l) => {
              const key = l.trim();
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            })
            .join('\n');
        }
        case 'no-blanks':
          return lines.filter((l) => l.trim().length > 0).join('\n');
      }
    }, label);
  };

  const lineCount = text ? text.split(/\r?\n/).length : 0;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricTile label="Characters" value={text.length.toLocaleString()} />
        <MetricTile label="Words" value={wordCount.toLocaleString()} />
        <MetricTile label="Lines" value={lineCount.toLocaleString()} />
        <MetricTile label="Last action" value={lastAction} tone="accent" />
      </div>

      <div className="space-y-3 rounded-lg border border-hairline bg-surface p-4">
        <div className="space-y-2">
          <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Convert Case</div>
          <div className="flex flex-wrap gap-2">
            {CASE_ACTIONS.map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={!text}
                onClick={() => applyCase(a.id, a.label)}
                className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised hover:border-accent-border px-3 py-1.5 text-xs font-medium text-ink-2 hover:text-ink transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-h-[38px]"
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-hairline space-y-2">
          <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Clean & Organize Lines</div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'trim' as const, label: 'Trim spaces' },
              { id: 'no-blanks' as const, label: 'Remove blank lines' },
              { id: 'dedupe' as const, label: 'Remove duplicates' },
              { id: 'sort-asc' as const, label: 'Sort A–Z' },
              { id: 'sort-desc' as const, label: 'Sort Z–A' },
              { id: 'reverse' as const, label: 'Reverse order' },
            ].map((op) => (
              <button
                key={op.id}
                type="button"
                disabled={!text}
                onClick={() => applyLineOp(op.id, op.label)}
                className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised hover:border-strong px-3 py-1.5 text-xs text-ink-3 hover:text-ink transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-h-[38px]"
              >
                {op.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel
          htmlFor="case-formatter-input"
          right={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleUndo}
                disabled={history.length === 0}
                className="rounded-md border border-hairline bg-surface hover:border-strong px-2.5 py-1 text-xs text-ink-2 hover:text-ink cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-h-[34px]"
              >
                Undo{history.length > 0 ? ` (${history.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => applyTransform(() => SAMPLE_TEXT, 'Sample loaded')}
                className="rounded-md border border-hairline bg-surface hover:border-strong px-2.5 py-1 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px]"
              >
                Sample
              </button>
              <CopyButton text={text} disabled={!text} />
              <DownloadButton filename="formatted-text.txt" content={text} mimeType="text/plain" disabled={!text} />
              <ClearAction
                onConfirmClear={() => applyTransform(() => '', 'Cleared')}
                disabled={!text}
              />
            </div>
          }
        >
          Text Workspace
        </FieldLabel>
        <textarea
          id="case-formatter-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={12}
          placeholder="Paste or type text here, then click any conversion or cleanup action above…"
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-3 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none leading-relaxed"
        />
      </div>
    </div>
  );
};

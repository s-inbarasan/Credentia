import React, { useEffect, useMemo, useState } from 'react';
import { formatJson } from '../../utils/jsonTools';
import { formatBytes } from '../../utils/fileDetect';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
} from '../ui/WorkbenchUI';

const SAMPLE_JSON = `{"service":"credentia","active":true,"features":["local","private","fast"],"limits":{"maxFileMb":25,"proxies":2}}`;

export const JsonFormatter: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [input, setInput] = useState(SAMPLE_JSON);
  const [indentMode, setIndentMode] = useState<'2' | '4' | 'minify'>('2');
  const [sortKeys, setSortKeys] = useState(false);

  useEffect(() => {
    const dropped = consumeForTool('json-formatter');
    if (dropped) {
      if (dropped.text !== undefined) {
        setInput(dropped.text);
      } else if (dropped.file) {
        dropped.file.text().then((t) => setInput(t)).catch(() => {});
      }
    }
  }, [consumeForTool]);

  const result = useMemo(
    () =>
      formatJson(input, {
        indent: indentMode === 'minify' ? 'minify' : Number(indentMode),
        sortKeys,
      }),
    [input, indentMode, sortKeys]
  );

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((t) => setInput(t)).catch(() => {});
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            ariaLabel="JSON spacing format"
            value={indentMode}
            onChange={setIndentMode}
            options={[
              { value: '2', label: '2 spaces' },
              { value: '4', label: '4 spaces' },
              { value: 'minify', label: 'Minify' },
            ]}
          />
          <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
            <input
              type="checkbox"
              checked={sortKeys}
              onChange={(e) => setSortKeys(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Sort keys A–Z</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <label className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px] inline-flex items-center">
            <span>Open JSON file</span>
            <input type="file" accept=".json,.geojson,application/json,text/plain" onChange={handleUpload} className="sr-only" />
          </label>
          <ClearAction onConfirmClear={() => setInput('')} disabled={!input} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile
          label="Validation"
          value={result.stats.valid ? 'Valid JSON' : 'Syntax error'}
          tone={result.stats.valid ? 'safe' : 'danger'}
        />
        <MetricTile label="Root type" value={result.stats.rootType} tone="accent" />
        <MetricTile label="Keys / Depth" value={`${result.stats.keyCount} / ${result.stats.maxDepth}`} />
        <MetricTile label="Input size" value={formatBytes(result.stats.byteSize)} />
      </div>

      {!result.stats.valid && result.stats.error && (
        <InlineAlert tone="danger" title="Could not parse JSON">
          {result.stats.error}
          {result.stats.errorLine
            ? ` (around line ${result.stats.errorLine}, column ${result.stats.errorColumn})`
            : ''}
        </InlineAlert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <FieldLabel htmlFor="json-raw-input">Input JSON</FieldLabel>
          <textarea
            id="json-raw-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={14}
            spellCheck={false}
            placeholder="Paste or drop JSON text here…"
            className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none leading-relaxed"
          />
        </div>

        <div className="space-y-1.5">
          <FieldLabel
            htmlFor="json-formatted-output"
            right={
              <div className="flex items-center gap-2">
                <CopyButton text={result.output || ''} disabled={!result.output} />
                <DownloadButton
                  filename={indentMode === 'minify' ? 'minified.json' : 'formatted.json'}
                  content={result.output}
                  mimeType="application/json"
                  disabled={!result.output}
                />
              </div>
            }
          >
            Formatted Output
          </FieldLabel>
          <textarea
            id="json-formatted-output"
            readOnly
            value={result.output || ''}
            rows={14}
            spellCheck={false}
            placeholder="Valid formatted JSON appears here…"
            className="w-full rounded-md border border-hairline bg-canvas px-3.5 py-2.5 font-mono text-xs text-accent-ink leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
};

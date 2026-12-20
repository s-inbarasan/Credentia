import React, { useEffect, useMemo, useState } from 'react';
import { csvToJson, jsonToCsv, parseCsv } from '../../utils/csvTools';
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

const SAMPLE_CSV = `name,department,role,location
Maya Lin,Security,Analyst,Toronto
Devon Brooks,Platform,Engineer,Austin
Priya Nair,Privacy,Lead,London`;

const SAMPLE_JSON_ARRAY = JSON.stringify(
  [
    { name: 'Maya Lin', department: 'Security', role: 'Analyst' },
    { name: 'Devon Brooks', department: 'Platform', role: 'Engineer' },
  ],
  null,
  2
);

export const CsvConverter: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [mode, setMode] = useState<'csv-to-json' | 'json-to-csv'>('csv-to-json');
  const [input, setInput] = useState(SAMPLE_CSV);
  const [delimiter, setDelimiter] = useState<string>(',');
  const [hasHeader, setHasHeader] = useState(true);
  const [tableFilter, setTableFilter] = useState('');

  useEffect(() => {
    const dropped = consumeForTool('csv-converter');
    if (dropped) {
      setMode('csv-to-json');
      if (dropped.name.toLowerCase().endsWith('.tsv')) setDelimiter('\t');
      if (dropped.text !== undefined) {
        setInput(dropped.text);
      } else if (dropped.file) {
        dropped.file.text().then((t) => setInput(t)).catch(() => {});
      }
    }
  }, [consumeForTool]);

  const parsedCsv = useMemo(
    () => (mode === 'csv-to-json' ? parseCsv(input, delimiter, hasHeader) : null),
    [mode, input, delimiter, hasHeader]
  );

  const jsonOutput = useMemo(
    () => (parsedCsv ? JSON.stringify(csvToJson(parsedCsv), null, 2) : ''),
    [parsedCsv]
  );

  const csvOutput = useMemo(
    () => (mode === 'json-to-csv' ? jsonToCsv(input, delimiter, true) : null),
    [mode, input, delimiter]
  );

  const filteredRows = useMemo(() => {
    if (!parsedCsv) return [];
    const q = tableFilter.trim().toLowerCase();
    const list = q
      ? parsedCsv.rows.filter((r) => r.some((cell) => cell.toLowerCase().includes(q)))
      : parsedCsv.rows;
    return list.slice(0, 150);
  }, [parsedCsv, tableFilter]);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.tsv')) setDelimiter('\t');
    if (file.name.toLowerCase().endsWith('.json')) setMode('json-to-csv');
    file.text().then((t) => setInput(t)).catch(() => {});
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Conversion direction"
          value={mode}
          onChange={(next) => {
            setMode(next);
            setInput(next === 'csv-to-json' ? SAMPLE_CSV : SAMPLE_JSON_ARRAY);
          }}
          options={[
            { value: 'csv-to-json', label: 'CSV to JSON & Table' },
            { value: 'json-to-csv', label: 'JSON to CSV' },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Column separator"
            value={delimiter}
            onChange={(e) => setDelimiter(e.target.value)}
            className="rounded-md border border-hairline bg-surface-inset px-2.5 py-1.5 text-xs text-ink min-h-[34px]"
          >
            <option value=",">Comma (,)</option>
            <option value=";">Semicolon (;)</option>
            <option value={'\t'}>Tab (TSV)</option>
            <option value="|">Pipe (|)</option>
          </select>

          {mode === 'csv-to-json' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-2 cursor-pointer px-1">
              <input
                type="checkbox"
                checked={hasHeader}
                onChange={(e) => setHasHeader(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>First row is headers</span>
            </label>
          )}

          <label className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px] inline-flex items-center">
            <span>Open file</span>
            <input type="file" accept=".csv,.tsv,.json,.txt" onChange={handleUpload} className="sr-only" />
          </label>
          <ClearAction onConfirmClear={() => setInput('')} disabled={!input} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <FieldLabel htmlFor="csv-input">
            {mode === 'csv-to-json' ? 'CSV / TSV Input' : 'JSON Array Input'}
          </FieldLabel>
          <textarea
            id="csv-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={10}
            spellCheck={false}
            className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <FieldLabel
            htmlFor="csv-output"
            right={
              mode === 'csv-to-json' ? (
                <div className="flex gap-2">
                  <CopyButton text={jsonOutput} />
                  <DownloadButton filename="converted.json" content={jsonOutput} mimeType="application/json" />
                </div>
              ) : (
                <div className="flex gap-2">
                  <CopyButton text={csvOutput?.csv || ''} disabled={!csvOutput?.csv} />
                  <DownloadButton
                    filename="converted.csv"
                    content={csvOutput?.csv}
                    mimeType="text/csv"
                    disabled={!csvOutput?.csv}
                  />
                </div>
              )
            }
          >
            {mode === 'csv-to-json' ? 'JSON Output' : 'CSV Output (formula-safe)'}
          </FieldLabel>
          <textarea
            id="csv-output"
            readOnly
            value={mode === 'csv-to-json' ? jsonOutput : csvOutput?.csv || ''}
            rows={10}
            spellCheck={false}
            className="w-full rounded-md border border-hairline bg-canvas px-3.5 py-2.5 font-mono text-xs text-accent-ink"
          />
        </div>
      </div>

      {mode === 'json-to-csv' && csvOutput?.error && (
        <InlineAlert tone="danger">{csvOutput.error}</InlineAlert>
      )}

      {mode === 'csv-to-json' && parsedCsv && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <MetricTile label="Data rows" value={parsedCsv.totalRows} tone="accent" />
            <MetricTile label="Columns" value={parsedCsv.columnCount} />
            <MetricTile
              label="Preview filter"
              value={
                <input
                  type="search"
                  value={tableFilter}
                  onChange={(e) => setTableFilter(e.target.value)}
                  placeholder="Filter rows…"
                  aria-label="Filter CSV rows"
                  className="w-full rounded border border-hairline bg-surface px-2.5 py-1 font-sans text-xs font-normal text-ink placeholder:text-ink-subtle"
                />
              }
            />
          </div>

          {parsedCsv.headers.length > 0 && (
            <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-hairline bg-surface font-mono text-[11px] text-accent-ink">
                      {parsedCsv.headers.map((h, i) => (
                        <th key={`${h}-${i}`} className="py-2.5 px-3 whitespace-nowrap font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {filteredRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-surface-raised/60">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="py-2 px-3 text-ink-2 whitespace-nowrap max-w-xs truncate">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {parsedCsv.totalRows > 150 && (
                <div className="px-3 py-2 border-t border-hairline text-[11px] text-ink-muted">
                  Showing first 150 matching rows. Full dataset is included in JSON export.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

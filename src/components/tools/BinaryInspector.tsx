import React, { useEffect, useMemo, useState } from 'react';
import { Upload } from 'lucide-react';
import { analyzeBinaryPayload } from '../../utils/binaryInspector';
import { useFileDrop } from '../../context/FileDropContext';
import {
  CopyButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_ELF_HEX =
  '7F 45 4C 46 02 01 01 00 00 00 00 00 00 00 00 00 02 00 3E 00 01 00 00 00 48 65 6C 6C 6F 20 53 65 63 75 72 69 74 79 20 57 6F 72 6B 62 65 6E 63 68 00 2F 62 69 6E 2F 73 68 00 68 74 74 70 73 3A 2F 2F 65 78 61 6D 70 6C 65 2E 63 6F 6D';

function parseHexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export const BinaryInspector: React.FC = () => {
  const [bytes, setBytes] = useState<Uint8Array>(() => parseHexToBytes(SAMPLE_ELF_HEX));
  const [filename, setFilename] = useState('sample.jpg');
  const [hexInput, setHexInput] = useState(SAMPLE_ELF_HEX);
  const [view, setView] = useState<'hex' | 'strings'>('hex');
  const [minLen, setMinLen] = useState(5);
  const { consumeForTool } = useFileDrop();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('binary-inspector');
    if (!dropped?.file) return;
    if (dropped.file.size > 10 * 1024 * 1024) {
      setError('File exceeds the 10 MB in-browser analysis cap.');
      return;
    }
    setError(null);
    dropped.file.arrayBuffer().then((buf) => {
      const arr = new Uint8Array(buf);
      setBytes(arr);
      setFilename(dropped.file!.name);
      setHexInput(
        Array.from(arr.slice(0, 128))
          .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
          .join(' ')
      );
    }).catch(() => setError('Could not read the dropped file bytes.'));
  }, [consumeForTool]);

  const analysis = useMemo(
    () => analyzeBinaryPayload(bytes, filename, minLen),
    [bytes, filename, minLen]
  );

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('File exceeds the 10 MB in-browser analysis cap.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        const arr = new Uint8Array(reader.result);
        setBytes(arr);
        setFilename(file.name);
        setHexInput(
          Array.from(arr.slice(0, 128))
            .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
            .join(' ')
        );
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const applyHex = () => {
    const parsed = parseHexToBytes(hexInput);
    if (parsed.length === 0) {
      setError('Enter valid hexadecimal byte pairs.');
      return;
    }
    setError(null);
    setBytes(parsed);
  };

  const entropyTone =
    analysis.overallEntropy >= 7.2
      ? 'danger'
      : analysis.overallEntropy >= 5.0
        ? 'warn'
        : 'safe';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end rounded-md border border-hairline bg-surface-inset p-4">
        <div className="lg:col-span-6 space-y-1.5">
          <FieldLabel htmlFor="bin-hex-input">Paste Hex Bytes (or load a local file)</FieldLabel>
          <input
            id="bin-hex-input"
            type="text"
            value={hexInput}
            onChange={(e) => setHexInput(e.target.value)}
            spellCheck={false}
            className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[40px]"
          />
        </div>
        <div className="lg:col-span-3 space-y-1.5">
          <FieldLabel htmlFor="bin-filename">Filename (for mismatch check)</FieldLabel>
          <input
            id="bin-filename"
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[40px]"
          />
        </div>
        <div className="lg:col-span-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={applyHex}
            className="rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-3.5 py-2 cursor-pointer min-h-[40px]"
          >
            Inspect Hex
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-2 text-xs text-ink cursor-pointer min-h-[40px]">
            <Upload className="w-3.5 h-3.5" />
            <span>Open File</span>
            <input type="file" onChange={handleFile} className="sr-only" />
          </label>
        </div>
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile
          label="Shannon Entropy"
          value={`${analysis.overallEntropy.toFixed(3)} / 8.0`}
          sublabel={analysis.entropyLabel}
          tone={entropyTone}
        />
        <MetricTile label="Analyzed Size" value={`${analysis.sizeBytes.toLocaleString()} bytes`} />
        <MetricTile
          label="Detected Signature"
          value={
            analysis.detectedSignatures[0]
              ? analysis.detectedSignatures[0].label
              : 'No known magic header'
          }
          tone={analysis.extensionMismatch ? 'danger' : 'accent'}
        />
        <MetricTile
          label="ASCII Strings Found"
          value={analysis.extractedStrings.length}
          sublabel={`Min length: ${minLen} chars`}
        />
      </div>

      {analysis.extensionMismatch && (
        <InlineAlert tone="danger" title="File Extension vs. Magic-Byte Mismatch">
          The filename &ldquo;{filename}&rdquo; does not match the detected binary header ({analysis.detectedSignatures.map((s) => s.label).join(', ')}). Disguised extensions are a common payload delivery indicator.
        </InlineAlert>
      )}

      {/* Entropy Distribution SVG Bar Chart */}
      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-ink">Sliding-Window Entropy Profile (0–8 bits/byte)</span>
          <div className="flex items-center gap-3 font-mono text-[10px] text-ink-muted">
            <span className="text-safe">Low (&lt;5.0)</span>
            <span className="text-warn">Mixed (5.0–7.2)</span>
            <span className="text-danger">Packed/Encrypted (≥7.2)</span>
          </div>
        </div>
        <svg
          viewBox="0 0 480 96"
          className="w-full h-24 rounded border border-hairline bg-canvas"
          role="img"
          aria-label="Byte entropy distribution across file slices"
        >
          <line x1="0" y1="10" x2="480" y2="10" stroke="var(--danger)" strokeOpacity="0.25" strokeDasharray="3 3" />
          {analysis.windowEntropies.map((val, i) => {
            const barW = 480 / Math.max(1, analysis.windowEntropies.length);
            const h = Math.max(2, (val / 8) * 86);
            const fill = val >= 7.2 ? 'var(--danger)' : val >= 5.0 ? 'var(--warn)' : 'var(--safe)';
            return (
              <rect
                key={i}
                x={i * barW + 1}
                y={96 - h}
                width={Math.max(1, barW - 2)}
                height={h}
                fill={fill}
                fillOpacity="0.8"
              />
            );
          })}
        </svg>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            ariaLabel="Binary inspection view"
            value={view}
            onChange={setView}
            options={[
              { value: 'hex', label: 'Hex + ASCII Dump (first 512 B)' },
              { value: 'strings', label: `Extracted Strings (${analysis.extractedStrings.length})` },
            ]}
          />
          {view === 'strings' && (
            <div className="flex items-center gap-2 text-xs text-ink-3">
              <label htmlFor="bin-min-len">Min length:</label>
              <input
                id="bin-min-len"
                type="number"
                min={3}
                max={32}
                value={minLen}
                onChange={(e) => setMinLen(Math.max(3, Math.min(32, Number(e.target.value) || 5)))}
                className="w-16 rounded border border-hairline bg-surface-inset px-2 py-1 font-mono text-xs text-ink"
              />
              <CopyButton text={analysis.extractedStrings.join('\n')} label="Copy all" />
            </div>
          )}
        </div>

        {view === 'hex' ? (
          <pre className="overflow-x-auto max-h-96 rounded-md border border-hairline bg-canvas p-4 font-mono text-[11px] text-ink-2 leading-relaxed">
            {analysis.hexDumpLines.join('\n')}
          </pre>
        ) : (
          <div className="rounded-md border border-hairline bg-surface-inset p-3 max-h-96 overflow-y-auto space-y-1 font-mono text-xs">
            {analysis.extractedStrings.length === 0 ? (
              <div className="text-ink-muted py-4 text-center">No printable ASCII strings met the minimum length.</div>
            ) : (
              analysis.extractedStrings.map((str, i) => (
                <div key={i} className="px-2 py-1 rounded hover:bg-surface-raised text-ink-2 break-all flex items-center justify-between gap-2">
                  <span>{str}</span>
                  {/^https?:\/\//i.test(str) && <StatusBadge tone="warn">URL</StatusBadge>}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};

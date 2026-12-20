import React, { useEffect, useMemo, useState } from 'react';
import { sanitizeSvg } from '../../utils/svgSanitizer';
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

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 100" width="180" height="100">
  <rect x="4" y="4" width="172" height="92" rx="10" fill="#121212" stroke="#DC2626" stroke-width="2"/>
  <circle cx="52" cy="50" r="24" fill="#DC2626" fill-opacity="0.16" stroke="#DC2626" stroke-width="2"/>
  <path d="M44 50 L50 56 L62 43" fill="none" stroke="#F5F5F5" stroke-width="3" stroke-linecap="round"/>
  <text x="90" y="55" fill="#F5F5F5" font-family="sans-serif" font-size="14" font-weight="600">Safe SVG</text>
</svg>`;

export const SvgPreview: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [raw, setRaw] = useState(SAMPLE_SVG);
  const [backdrop, setBackdrop] = useState<'dark' | 'light' | 'grid'>('dark');

  useEffect(() => {
    const dropped = consumeForTool('svg-preview');
    if (dropped) {
      if (dropped.text !== undefined) {
        setRaw(dropped.text);
      } else if (dropped.file) {
        dropped.file.text().then((t) => setRaw(t)).catch(() => {});
      }
    }
  }, [consumeForTool]);

  const audit = useMemo(() => sanitizeSvg(raw), [raw]);

  // Render strictly via isolated <img src="data:image/svg+xml..."> so browsers never run SVG scripts
  const previewSrc = useMemo(() => {
    if (!audit.validSvg || !audit.sanitized) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(audit.sanitized)}`;
  }, [audit]);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((t) => setRaw(t)).catch(() => {});
    e.target.value = '';
  };

  const bgClass =
    backdrop === 'light'
      ? 'bg-white'
      : backdrop === 'grid'
        ? 'bg-[repeating-conic-gradient(var(--border-hairline)_0%_25%,var(--bg-surface-inset)_0%_50%)_0_0/16px_16px]'
        : 'bg-canvas';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Preview background"
          value={backdrop}
          onChange={setBackdrop}
          options={[
            { value: 'dark', label: 'Dark bg' },
            { value: 'light', label: 'Light bg' },
            { value: 'grid', label: 'Checkerboard' },
          ]}
        />
        <div className="flex items-center gap-2">
          <label className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px] inline-flex items-center">
            <span>Open SVG file</span>
            <input type="file" accept=".svg,image/svg+xml" onChange={handleUpload} className="sr-only" />
          </label>
          <ClearAction onConfirmClear={() => setRaw('')} disabled={!raw} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile
          label="Status"
          value={audit.validSvg ? (audit.removedItems.length > 0 ? 'Cleaned' : 'Clean') : 'Invalid'}
          tone={audit.validSvg ? (audit.removedItems.length > 0 ? 'warn' : 'safe') : 'danger'}
        />
        <MetricTile label="Dimensions" value={audit.dimensions} tone="accent" />
        <MetricTile label="Elements" value={audit.elementCount} />
        <MetricTile
          label="Size"
          value={formatBytes(audit.cleanedBytes)}
          sublabel={audit.originalBytes !== audit.cleanedBytes ? `was ${formatBytes(audit.originalBytes)}` : undefined}
        />
      </div>

      {audit.removedItems.length > 0 && (
        <InlineAlert tone="warn" title="Potentially unsafe SVG content removed">
          Stripped before preview and export: {audit.removedItems.join(', ')}.
        </InlineAlert>
      )}

      {!audit.validSvg && raw.trim() && (
        <InlineAlert tone="danger">Input does not appear to contain an &lt;svg&gt; element.</InlineAlert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <FieldLabel
            htmlFor="svg-source"
            right={
              <div className="flex gap-2">
                <CopyButton text={audit.sanitized} disabled={!audit.validSvg} label="Copy clean" />
                <DownloadButton
                  filename="cleaned.svg"
                  content={audit.sanitized}
                  mimeType="image/svg+xml"
                  disabled={!audit.validSvg}
                  label="Save SVG"
                />
              </div>
            }
          >
            SVG Markup
          </FieldLabel>
          <textarea
            id="svg-source"
            rows={12}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            spellCheck={false}
            className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <FieldLabel>Isolated Preview (scripts disabled)</FieldLabel>
          <div className={`rounded-md border border-hairline ${bgClass} min-h-[260px] flex items-center justify-center p-6`}>
            {previewSrc ? (
              <img
                src={previewSrc}
                alt="Sanitized SVG vector preview"
                className="max-w-full max-h-72 object-contain"
              />
            ) : (
              <span className="text-xs text-ink-muted">Valid SVG preview appears here</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

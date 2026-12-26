import React, { useEffect, useState } from 'react';
import { Upload, FileText } from 'lucide-react';
import { inspectPdfBytes, type PdfInspectionResult } from '../../utils/pdfInspector';
import { formatBytes } from '../../utils/fileDetect';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  EmptyState,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

export const PdfInspector: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [filename, setFilename] = useState<string>('');
  const [result, setResult] = useState<PdfInspectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFile = async (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      setError('PDF exceeds the 25 MB local inspection cap.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const parsed = inspectPdfBytes(new Uint8Array(buf));
      setFilename(file.name);
      if (!parsed.validPdf) {
        setResult(null);
        setError(`"${file.name}" does not contain a valid %PDF- header.`);
        return;
      }
      setError(null);
      setResult(parsed);
    } catch {
      setError('Could not read the selected PDF file.');
    }
  };

  useEffect(() => {
    const dropped = consumeForTool('pdf-inspector');
    if (dropped?.file) {
      loadFile(dropped.file);
    }
  }, [consumeForTool]);

  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = '';
  };

  const metadataEntries = result ? Object.entries(result.metadata) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface-inset p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]">
            <Upload className="w-3.5 h-3.5" />
            <span>Choose PDF file</span>
            <input type="file" accept=".pdf,application/pdf" onChange={handleSelect} className="sr-only" />
          </label>
          {filename && (
            <span className="font-mono text-xs text-ink-2 truncate max-w-xs">{filename}</span>
          )}
        </div>
        {result && (
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={JSON.stringify(result, null, 2)} label="Copy report" />
            <DownloadButton filename={`${filename || 'document'}-report.json`} jsonData={result} label="Export report" />
            <ClearAction
              onConfirmClear={() => {
                setFilename('');
                setResult(null);
                setError(null);
              }}
            />
          </div>
        )}
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      {!result ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No PDF loaded yet"
          description="Select or drop a PDF (up to 25 MB) to inspect its version, estimated page count, embedded metadata, encryption flag, and potential safety indicators (like JavaScript or Launch actions). Everything runs strictly on your device."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="PDF Version" value={`PDF ${result.version}`} tone="accent" />
            <MetricTile
              label="Pages (est.)"
              value={result.pageCount !== null ? result.pageCount : 'Compressed'}
            />
            <MetricTile label="File Size" value={formatBytes(result.sizeBytes)} />
            <MetricTile
              label="Encrypted"
              value={result.encrypted ? 'Yes' : 'No'}
              tone={result.encrypted ? 'warn' : 'safe'}
            />
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-ink">Document Safety Indicators</div>
            {result.safetyFlags.length === 0 ? (
              <InlineAlert tone="safe" title="No active content flags detected">
                No JavaScript, Launch, OpenAction, or embedded attachment keywords were found in the scanned structure. Note: compressed streams are not executed or deeply unpacked here.
              </InlineAlert>
            ) : (
              <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
                {result.safetyFlags.map((flag) => (
                  <div key={flag.id} className="p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{flag.label}</span>
                      <StatusBadge tone={flag.severity === 'danger' ? 'danger' : 'warn'}>
                        {flag.severity === 'danger' ? 'Review closely' : 'Notice'}
                      </StatusBadge>
                    </div>
                    <p className="text-xs text-ink-3">{flag.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
            <div className="px-4 py-2.5 border-b border-hairline bg-surface text-xs font-semibold text-ink">
              Embedded Document Info
            </div>
            {metadataEntries.length === 0 ? (
              <div className="p-4 text-xs text-ink-muted">
                No plain-text Info dictionary metadata found (it may be empty, compressed in an object stream, or stripped).
              </div>
            ) : (
              <div className="divide-y divide-hairline text-xs">
                {metadataEntries.map(([k, v]) => (
                  <div key={k} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                    <span className="font-mono text-ink-muted sm:w-36 shrink-0">{k}</span>
                    <span className="text-ink break-all">{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <MetricTile label="Objects Found" value={result.objectCountEstimate} />
            <MetricTile label="XMP Metadata" value={result.hasXmpMetadata ? 'Present' : 'Not detected'} />
            <MetricTile label="Annotations" value={result.hasAnnotations ? 'Present' : 'None detected'} />
          </div>
        </div>
      )}
    </div>
  );
};

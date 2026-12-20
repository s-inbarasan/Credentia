import React, { useEffect, useState } from 'react';
import { Upload, FileArchive, Download } from 'lucide-react';
import { toast } from 'sonner';
import {
  extractZipEntryBytes,
  inspectZipBytes,
  type ZipEntry,
  type ZipInspectionResult,
} from '../../utils/zipInspector';
import { formatBytes } from '../../utils/fileDetect';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  DownloadButton,
  EmptyState,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

export const ZipInspector: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [filename, setFilename] = useState('');
  const [archiveBytes, setArchiveBytes] = useState<Uint8Array | null>(null);
  const [result, setResult] = useState<ZipInspectionResult | null>(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadFile = async (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      setError('Archive exceeds the 25 MB browser inspection cap.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const parsed = inspectZipBytes(bytes);
      setFilename(file.name);
      if (!parsed.validZip) {
        setArchiveBytes(null);
        setResult(null);
        setError(parsed.error || 'Invalid ZIP archive.');
        return;
      }
      setArchiveBytes(bytes);
      setResult(parsed);
      setError(null);
    } catch {
      setError('Failed to read the ZIP file.');
    }
  };

  useEffect(() => {
    const dropped = consumeForTool('zip-inspector');
    if (dropped?.file) loadFile(dropped.file);
  }, [consumeForTool]);

  const handleExtract = async (entry: ZipEntry) => {
    if (!archiveBytes) return;
    try {
      const extracted = await extractZipEntryBytes(archiveBytes, entry);
      const baseName = entry.name.split('/').pop() || 'extracted-file';
      const blob = new Blob([extracted], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = baseName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`Extracted ${baseName} locally`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Extraction failed.');
    }
  };

  const visibleEntries = result
    ? result.entries.filter((e) => !filter.trim() || e.name.toLowerCase().includes(filter.trim().toLowerCase()))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface-inset p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]">
            <Upload className="w-3.5 h-3.5" />
            <span>Choose ZIP archive</span>
            <input
              type="file"
              accept=".zip,.docx,.xlsx,.pptx,.jar,.apk,application/zip"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) loadFile(file);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>
          {filename && (
            <span className="font-mono text-xs text-ink-2 truncate max-w-xs">{filename}</span>
          )}
        </div>
        {result && (
          <div className="flex items-center gap-2">
            <DownloadButton
              filename={`${filename || 'archive'}-listing.json`}
              jsonData={result.entries}
              label="Export list"
            />
            <ClearAction
              onConfirmClear={() => {
                setFilename('');
                setArchiveBytes(null);
                setResult(null);
                setError(null);
                setFilter('');
              }}
            />
          </div>
        )}
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      {!result ? (
        <EmptyState
          icon={<FileArchive className="w-5 h-5" />}
          title="No ZIP file loaded yet"
          description="Select or drop a ZIP archive (or DOCX/XLSX/JAR/APK) to inspect every file inside without extracting it to disk. Flags encrypted files and unsafe paths (../), and lets you safely extract individual uncompressed or DEFLATE files."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="Entries" value={result.entries.length} tone="accent" />
            <MetricTile label="Compressed Size" value={formatBytes(result.totalCompressed)} />
            <MetricTile label="Uncompressed Size" value={formatBytes(result.totalUncompressed)} />
            <MetricTile
              label="Safety Warnings"
              value={result.unsafePathCount + result.encryptedCount}
              tone={result.unsafePathCount > 0 ? 'danger' : result.encryptedCount > 0 ? 'warn' : 'safe'}
            />
          </div>

          {result.unsafePathCount > 0 && (
            <InlineAlert tone="danger" title="Unsafe file path detected (Zip Slip risk)">
              {result.unsafePathCount} archive entry path(s) contain &ldquo;..&rdquo; or absolute directories. Do not blindly extract this archive with legacy unzip utilities.
            </InlineAlert>
          )}

          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter archive entries by filename…"
            aria-label="Filter archive entries"
            className="w-full max-w-md rounded-md border border-hairline bg-surface-inset px-3.5 py-2 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[38px]"
          />

          <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-hairline bg-surface font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    <th className="py-2.5 px-3">Path</th>
                    <th className="py-2.5 px-3">Size</th>
                    <th className="py-2.5 px-3">Method</th>
                    <th className="py-2.5 px-3">Flags</th>
                    <th className="py-2.5 px-3 text-right">Extract</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {visibleEntries.map((entry, idx) => (
                    <tr key={`${entry.name}-${idx}`}>
                      <td className="py-2.5 px-3 font-mono text-ink break-all">{entry.name}</td>
                      <td className="py-2.5 px-3 font-mono text-ink-3 whitespace-nowrap tabular-nums">
                        {entry.isDirectory ? 'Folder' : `${formatBytes(entry.uncompressedSize)} (${entry.ratioPercent}% saved)`}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-ink-muted whitespace-nowrap">{entry.methodLabel}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex gap-1">
                          {entry.isUnsafePath && <StatusBadge tone="danger">Unsafe path</StatusBadge>}
                          {entry.isEncrypted && <StatusBadge tone="warn">Encrypted</StatusBadge>}
                          {!entry.isUnsafePath && !entry.isEncrypted && (
                            <StatusBadge tone="safe">OK</StatusBadge>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {!entry.isDirectory && !entry.isEncrypted && (entry.compressionMethod === 0 || entry.compressionMethod === 8) ? (
                          <button
                            type="button"
                            onClick={() => handleExtract(entry)}
                            className="inline-flex items-center gap-1 rounded border border-strong bg-surface-raised hover:border-accent-border px-2.5 py-1 text-[11px] text-ink cursor-pointer min-h-[30px]"
                          >
                            <Download className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-ink-subtle">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

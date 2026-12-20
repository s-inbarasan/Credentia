import React, { useState, useRef, useEffect } from 'react';
import { Upload, Download, ExternalLink, RefreshCw } from 'lucide-react';
import exifr from 'exifr';
import { toast } from 'sonner';
import { formatBytes } from '../utils/download';
import { useFileDrop } from '../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from './ui/WorkbenchUI';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

interface ExifReport {
  fileName: string;
  fileSizeBytes: number;
  fileSize: string;
  mimeType: string;
  format: string;
  width: number;
  height: number;
  make?: string;
  model?: string;
  software?: string;
  dateTime?: string;
  lat?: number;
  lng?: number;
  tagCount: number;
  raw: Record<string, unknown> | null;
}

function sanitizeRawTags(raw: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
      cleaned[key] = `[Binary data: ${value instanceof Uint8Array ? value.byteLength : value.byteLength} bytes]`;
    } else if (value instanceof Date) {
      cleaned[key] = value.toISOString();
    } else if (typeof value === 'bigint') {
      cleaned[key] = value.toString();
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export const ExifAnalyzer: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [exifData, setExifData] = useState<ExifReport | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const { consumeForTool } = useFileDrop();
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dropped = consumeForTool('exif-analyzer');
    if (dropped?.file) {
      void processFile(dropped.file);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumeForTool]);

  const reset = () => {
    setFile(null);
    setPreviewUrl(null);
    setExifData(null);
    setError(null);
    setShowRawJson(false);
    setIsAnalyzing(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processFile = async (selectedFile: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(selectedFile.type)) {
      setError('Unsupported file format. Please provide a JPEG, PNG, or WebP image.');
      return;
    }
    if (selectedFile.size > MAX_FILE_BYTES) {
      setError(`File exceeds the 10 MB limit (${formatBytes(selectedFile.size)}). Select a smaller image.`);
      return;
    }

    setFile(selectedFile);
    setError(null);
    setExifData(null);
    setShowRawJson(false);
    setIsAnalyzing(true);

    const reader = new FileReader();
    reader.onerror = () => {
      setError('Failed to read the selected image file in the browser.');
      setIsAnalyzing(false);
    };
    reader.onload = async (ev) => {
      const url = typeof ev.target?.result === 'string' ? ev.target.result : null;
      if (!url) {
        setError('Could not decode image preview.');
        setIsAnalyzing(false);
        return;
      }
      setPreviewUrl(url);

      let rawTags: Record<string, unknown> | null = null;
      let lat: number | undefined;
      let lng: number | undefined;

      try {
        const parsed = (await exifr.parse(selectedFile, true)) as Record<string, unknown> | undefined;
        rawTags = parsed ? sanitizeRawTags(parsed) : null;
        const gpsData = await exifr.gps(selectedFile).catch(() => null);
        if (gpsData && typeof gpsData.latitude === 'number' && typeof gpsData.longitude === 'number') {
          lat = gpsData.latitude;
          lng = gpsData.longitude;
        } else if (typeof rawTags?.latitude === 'number' && typeof rawTags?.longitude === 'number') {
          lat = rawTags.latitude;
          lng = rawTags.longitude;
        }
      } catch {
        rawTags = null;
      }

      const img = new Image();
      img.onerror = () => {
        setError('The file could not be decoded as a valid image.');
        setIsAnalyzing(false);
      };
      img.onload = () => {
        const make = typeof rawTags?.Make === 'string' ? rawTags.Make : undefined;
        const model = typeof rawTags?.Model === 'string' ? rawTags.Model : undefined;
        const software = typeof rawTags?.Software === 'string' ? rawTags.Software : undefined;
        const dateTimeRaw = rawTags?.DateTimeOriginal ?? rawTags?.DateTime;
        const dateTime = dateTimeRaw ? String(dateTimeRaw) : undefined;

        setExifData({
          fileName: selectedFile.name,
          fileSizeBytes: selectedFile.size,
          fileSize: formatBytes(selectedFile.size),
          mimeType: selectedFile.type,
          format: selectedFile.type.split('/')[1].toUpperCase(),
          width: img.width,
          height: img.height,
          make,
          model,
          software,
          dateTime,
          lat,
          lng,
          tagCount: rawTags ? Object.keys(rawTags).length : 0,
          raw: rawTags,
        });
        setIsAnalyzing(false);
      };
      img.src = url;
    };
    reader.readAsDataURL(selectedFile);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) processFile(selectedFile);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) processFile(droppedFile);
  };

  const stripAndDownload = () => {
    if (!previewUrl || !file || !exifData) return;

    const img = new Image();
    img.onerror = () => {
      setError('Failed to re-encode image for metadata removal.');
    };
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setError('Browser canvas context is unavailable.');
        return;
      }
      ctx.drawImage(img, 0, 0);

      // Preserve transparency for PNG and WebP exports
      const outMime =
        file.type === 'image/png'
          ? 'image/png'
          : file.type === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
      const outExt = outMime === 'image/png' ? 'png' : outMime === 'image/webp' ? 'webp' : 'jpg';
      const quality = outMime === 'image/jpeg' ? 0.92 : outMime === 'image/webp' ? 0.92 : undefined;

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            setError('Failed to generate sanitized image file.');
            return;
          }
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
          link.download = `sanitized_${baseName}.${outExt}`;
          link.href = url;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast.success(`Downloaded sanitized_${baseName}.${outExt}`);
        },
        outMime,
        quality
      );
    };
    img.src = previewUrl;
  };

  const hasSensitiveGps = exifData?.lat !== undefined && exifData?.lng !== undefined;
  const hasDeviceInfo = Boolean(exifData?.make || exifData?.model);
  const rawJsonString = exifData?.raw ? JSON.stringify(exifData.raw, null, 2) : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-3">
          Inspect EXIF, GPS, and camera metadata in-browser, then export a re-encoded copy stripped of embedded headers.
        </p>
        {file && (
          <ClearAction
            label="Remove image"
            title="Clear loaded image?"
            description="Removes the current image preview and extracted metadata from memory."
            onConfirmClear={reset}
          />
        )}
      </div>

      {error && <InlineAlert tone="danger" title="Image error">{error}</InlineAlert>}

      {!file ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`rounded-md border border-dashed p-10 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-accent bg-accent-soft'
              : 'border-strong bg-surface-inset hover:border-accent-border hover:bg-surface'
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            className="hidden"
            accept="image/jpeg,image/png,image/webp"
          />
          <Upload className="w-6 h-6 text-ink-muted mx-auto mb-3" />
          <p className="text-sm font-medium text-ink">Drop an image here or click to browse</p>
          <p className="text-xs text-ink-muted mt-1">
            Supports JPEG, PNG, and WebP up to 10 MB. Files never leave your browser.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Preview & findings */}
          <div className="space-y-4">
            <div className="relative rounded-md border border-hairline bg-surface-inset aspect-video flex items-center justify-center overflow-hidden p-2">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt={file.name}
                  className="max-w-full max-h-full object-contain"
                />
              )}
              {isAnalyzing && (
                <div className="absolute inset-0 bg-canvas/85 flex items-center justify-center gap-2 text-xs text-accent-ink">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Parsing embedded headers…</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <MetricTile label="Dimensions" value={exifData ? `${exifData.width} × ${exifData.height}` : '…'} />
              <MetricTile label="EXIF Tags Found" value={exifData ? exifData.tagCount : '…'} tone={exifData && exifData.tagCount > 0 ? 'warn' : 'safe'} />
            </div>

            {exifData && (
              <div className="space-y-2.5">
                {hasSensitiveGps && (
                  <InlineAlert tone="danger" title="GPS Coordinates Exposed">
                    Exact latitude/longitude tags are embedded in this file and may disclose the capture location.
                  </InlineAlert>
                )}
                {exifData.dateTime && (
                  <InlineAlert tone="warn" title="Capture Timestamp Found">
                    Embedded creation time: <span className="font-mono">{exifData.dateTime}</span>
                  </InlineAlert>
                )}
                {hasDeviceInfo && (
                  <InlineAlert tone="info" title="Hardware Fingerprint Exposed">
                    Camera/device metadata ({[exifData.make, exifData.model].filter(Boolean).join(' ')}) is present.
                  </InlineAlert>
                )}
                {!hasSensitiveGps && !exifData.dateTime && !hasDeviceInfo && (
                  <InlineAlert tone="safe" title="No Sensitive Identity Tags Detected">
                    No GPS coordinates, timestamps, or camera make/model tags were parsed.
                  </InlineAlert>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={stripAndDownload}
              disabled={!exifData || isAnalyzing}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[42px]"
            >
              <Download className="w-4 h-4" />
              <span>
                Strip Metadata & Download ({file.type === 'image/png' ? 'PNG' : file.type === 'image/webp' ? 'WebP' : 'JPEG'})
              </span>
            </button>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              Re-encoding via HTML Canvas strips EXIF/XMP/IPTC headers and preserves alpha transparency for PNG and WebP files. Note: Lossy JPEG/WebP re-encoding slightly adjusts image compression.
            </p>
          </div>

          {/* Metadata tables */}
          <div className="space-y-4">
            <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline text-xs">
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="font-medium text-ink-2">File Properties</span>
                <StatusBadge tone="neutral">{exifData?.format || '…'}</StatusBadge>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-ink-muted">Filename</span>
                <span className="font-mono text-ink truncate">{exifData?.fileName || file.name}</span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-ink-muted">Size</span>
                <span className="font-mono text-ink">{exifData?.fileSize || formatBytes(file.size)}</span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-ink-muted">Device</span>
                <span className="font-mono text-ink text-right break-words">
                  {hasDeviceInfo ? [exifData?.make, exifData?.model].filter(Boolean).join(' ') : 'Not present'}
                </span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-ink-muted">Software</span>
                <span className="font-mono text-ink text-right break-all">
                  {exifData?.software || 'Not present'}
                </span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-ink-muted">Timestamp</span>
                <span className="font-mono text-ink text-right break-words">
                  {exifData?.dateTime || 'Not present'}
                </span>
              </div>
            </div>

            {/* GPS coordinates */}
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-ink-2">Geospatial Coordinates</span>
                <StatusBadge tone={hasSensitiveGps ? 'danger' : 'safe'}>
                  {hasSensitiveGps ? 'GPS Present' : 'None'}
                </StatusBadge>
              </div>
              {hasSensitiveGps && exifData?.lat !== undefined && exifData?.lng !== undefined ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 font-mono">
                    <div>
                      <span className="text-[11px] text-ink-muted block font-sans">Latitude</span>
                      <span className="text-danger-ink">{exifData.lat.toFixed(6)}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-ink-muted block font-sans">Longitude</span>
                      <span className="text-danger-ink">{exifData.lng.toFixed(6)}</span>
                    </div>
                  </div>
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(exifData.lat))}&mlon=${encodeURIComponent(String(exifData.lng))}#map=15/${encodeURIComponent(String(exifData.lat))}/${encodeURIComponent(String(exifData.lng))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-2 text-xs font-medium text-ink transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open coordinates on OpenStreetMap</span>
                  </a>
                </div>
              ) : (
                <p className="text-ink-muted">No GPS metadata embedded in this image.</p>
              )}
            </div>

            {/* Raw metadata JSON */}
            {exifData?.raw && exifData.tagCount > 0 && (
              <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
                <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-hairline">
                  <button
                    type="button"
                    onClick={() => setShowRawJson((v) => !v)}
                    className="text-xs font-medium text-accent-ink hover:text-accent-ink cursor-pointer"
                  >
                    {showRawJson ? 'Hide raw tags JSON' : `Show raw tags JSON (${exifData.tagCount})`}
                  </button>
                  <div className="flex items-center gap-2">
                    <CopyButton text={rawJsonString} label="Copy JSON" />
                    <DownloadButton
                      filename={`${file.name.replace(/\.[^.]+$/, '')}-exif.json`}
                      jsonData={exifData.raw}
                      label="Export"
                    />
                  </div>
                </div>
                {showRawJson && (
                  <pre className="p-4 text-[11px] font-mono text-ink-3 overflow-x-auto max-h-64 leading-relaxed">
                    {rawJsonString}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  Download,
  ExternalLink,
  RefreshCw,
  Grid3X3,
  Eye,
  CheckCircle2,
  HelpCircle,
  ChevronDown,
} from 'lucide-react';
import exifr from 'exifr';
import { toast } from 'sonner';
import { formatBytes } from '../utils/download';
import { useFileDrop } from '../context/FileDropContext';
import {
  analyzeAiImageTags,
  embedStealthRgbPayloadIntoImageData,
  injectAiTagsIntoCleanPng,
  renderLsbBitPlanePreview,
  scrubPixelLsbTags,
  type AiTagAnalysisReport,
} from '../utils/aiTagFinder';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  InlineAlert,
  MetricTile,
  PanelCard,
  SegmentedControl,
  StatusBadge,
} from './ui/WorkbenchUI';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

type ExportMode = 'clean-only' | 'clean-and-ai' | 'ai-only';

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

const FEATURE_DEFINITIONS = [
  {
    term: 'EXIF & GPS Metadata',
    detail:
      'Header tags stored by cameras and phones—including exact GPS coordinates, device make/model, capture timestamps, and editing software.',
  },
  {
    term: 'AI Provenance Tags',
    detail:
      'Embedded AI generator claims inside C2PA Content Credentials, IPTC DigitalSourceType, or PNG prompt/workflow chunks (OpenAI, Imagen, Firefly, Midjourney, Stable Diffusion, ComfyUI).',
  },
  {
    term: 'Pixelated LSB Watermark',
    detail:
      'Hidden bits encoded into the least-significant bits (LSBs) of pixel colors or alpha channels (stealth_pnginfo, stealth_rgbinfo, CAIT). Inspectable in the Pixelated LSB Plane view.',
  },
  {
    term: 'Clean vs. AI-Tagged Export',
    detail:
      'Clean Only strips EXIF, GPS, hardware info, and pixelated AI tags. AI-Tagged PNG strips GPS/device identity while retaining clean AI provenance.',
  },
] as const;

function sanitizeRawTags(raw: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
      cleaned[key] = `[Binary data: ${value.byteLength} bytes]`;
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

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = filename;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export const ExifAnalyzer: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [lsbPreviewUrl, setLsbPreviewUrl] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'original' | 'lsb'>('original');
  const [exifData, setExifData] = useState<ExifReport | null>(null);
  const [aiReport, setAiReport] = useState<AiTagAnalysisReport | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [scrubPixelTags, setScrubPixelTags] = useState(true);
  const [exportMode, setExportMode] = useState<ExportMode>('clean-only');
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
    setLsbPreviewUrl(null);
    setPreviewTab('original');
    setExifData(null);
    setAiReport(null);
    setError(null);
    setShowRawJson(false);
    setExportMode('clean-only');
    setScrubPixelTags(true);
    setIsAnalyzing(false);
    setIsDownloading(false);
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
    setAiReport(null);
    setLsbPreviewUrl(null);
    setPreviewTab('original');
    setShowRawJson(false);
    setExportMode('clean-only');
    setIsAnalyzing(true);

    try {
      const [fileBytesBuf, dataUrl] = await Promise.all([
        selectedFile.arrayBuffer(),
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Failed to read image file.'));
          reader.onload = () => {
            if (typeof reader.result === 'string') resolve(reader.result);
            else reject(new Error('Could not decode image preview.'));
          };
          reader.readAsDataURL(selectedFile);
        }),
      ]);

      setPreviewUrl(dataUrl);
      const fileBytes = new Uint8Array(fileBytesBuf);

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

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onerror = () => reject(new Error('The file could not be decoded as a valid image.'));
        el.onload = () => resolve(el);
        el.src = dataUrl;
      });

      let pixelDataObj: { data: Uint8ClampedArray; width: number; height: number } | null = null;
      const scanCanvas = document.createElement('canvas');
      scanCanvas.width = img.width;
      scanCanvas.height = img.height;
      const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
      if (scanCtx) {
        scanCtx.drawImage(img, 0, 0);
        const imgData = scanCtx.getImageData(0, 0, img.width, img.height);
        pixelDataObj = { data: imgData.data, width: img.width, height: img.height };

        const previewMaxDim = 640;
        const scale = Math.min(1, previewMaxDim / Math.max(img.width, img.height));
        const pw = Math.max(1, Math.round(img.width * scale));
        const ph = Math.max(1, Math.round(img.height * scale));
        const lsbCanvas = document.createElement('canvas');
        lsbCanvas.width = pw;
        lsbCanvas.height = ph;
        const lsbCtx = lsbCanvas.getContext('2d');
        if (lsbCtx) {
          lsbCtx.imageSmoothingEnabled = false;
          lsbCtx.drawImage(img, 0, 0, pw, ph);
          const scaledData = lsbCtx.getImageData(0, 0, pw, ph);
          const destData = lsbCtx.createImageData(pw, ph);
          renderLsbBitPlanePreview(scaledData.data, destData.data);
          lsbCtx.putImageData(destData, 0, 0);
          setLsbPreviewUrl(lsbCanvas.toDataURL('image/png'));
        }
      }

      const detectedAi = await analyzeAiImageTags({
        fileBytes,
        rawExifTags: rawTags,
        pixelData: pixelDataObj,
      });

      const make = typeof rawTags?.Make === 'string' ? rawTags.Make : undefined;
      const model = typeof rawTags?.Model === 'string' ? rawTags.Model : undefined;
      const software = typeof rawTags?.Software === 'string' ? rawTags.Software : undefined;
      const dateTimeRaw = rawTags?.DateTimeOriginal ?? rawTags?.DateTime;
      const dateTime = dateTimeRaw ? String(dateTimeRaw) : undefined;

      setAiReport(detectedAi);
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
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Failed to inspect the selected image.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) void processFile(selectedFile);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) void processFile(droppedFile);
  };

  const buildCleanCanvas = (img: HTMLImageElement, scrubLsb: boolean): HTMLCanvasElement | null => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    if (scrubLsb) {
      const imgData = ctx.getImageData(0, 0, img.width, img.height);
      scrubPixelLsbTags(imgData.data);
      ctx.putImageData(imgData, 0, 0);
    }
    return canvas;
  };

  const buildAiTaggedPngBlob = async (
    img: HTMLImageElement,
    report: AiTagAnalysisReport
  ): Promise<Blob | null> => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);

    const imgData = ctx.getImageData(0, 0, img.width, img.height);
    const pixelTagPayload =
      report.pixelExtraction.rawPayload ||
      JSON.stringify({
        credentia_ai_tag: true,
        generator: report.primaryGenerator || 'AI-Generated Image',
        confidence: report.confidence,
        ...(report.extractedParams.prompt ? { prompt: report.extractedParams.prompt.slice(0, 1200) } : {}),
        ...(report.extractedParams.model ? { model: report.extractedParams.model } : {}),
        ...(report.extractedParams.seed ? { seed: report.extractedParams.seed } : {}),
      });
    embedStealthRgbPayloadIntoImageData(imgData.data, img.width, img.height, pixelTagPayload);
    ctx.putImageData(imgData, 0, 0);

    const basePngBlob = await canvasToBlobAsync(canvas, 'image/png');
    if (!basePngBlob) return null;
    const baseBytes = new Uint8Array(await basePngBlob.arrayBuffer());
    const taggedBytes = injectAiTagsIntoCleanPng(baseBytes, report);
    const safeBuffer = new Uint8Array(taggedBytes.byteLength);
    safeBuffer.set(taggedBytes);
    return new Blob([safeBuffer], { type: 'image/png' });
  };

  const handleExport = async () => {
    if (!previewUrl || !file || !exifData || isDownloading) return;
    setIsDownloading(true);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onerror = () => reject(new Error('Failed to decode image for export.'));
        el.onload = () => resolve(el);
        el.src = previewUrl;
      });

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
      const activeMode: ExportMode = aiReport?.detected ? exportMode : 'clean-only';

      if (activeMode === 'ai-only' && aiReport?.detected) {
        const aiBlob = await buildAiTaggedPngBlob(img, aiReport);
        if (!aiBlob) throw new Error('Failed to generate AI-tagged PNG export.');
        triggerBlobDownload(aiBlob, `ai_tagged_${baseName}.png`);
        toast.success(`Downloaded ai_tagged_${baseName}.png`);
        return;
      }

      const outMime =
        file.type === 'image/png'
          ? 'image/png'
          : file.type === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
      const outExt = outMime === 'image/png' ? 'png' : outMime === 'image/webp' ? 'webp' : 'jpg';
      const quality = outMime === 'image/jpeg' || outMime === 'image/webp' ? 0.92 : undefined;

      // Always scrub pixelated LSB tags when clean-only or when scrubPixelTags is enabled
      const shouldScrubLsb =
        Boolean(aiReport?.pixelExtraction.detected) && (activeMode === 'clean-only' || scrubPixelTags);
      const cleanCanvas = buildCleanCanvas(img, shouldScrubLsb);
      if (!cleanCanvas) throw new Error('Browser canvas context is unavailable.');

      const sanitizedBlob = await canvasToBlobAsync(cleanCanvas, outMime, quality);
      if (!sanitizedBlob) throw new Error('Failed to generate sanitized image file.');

      let aiBlob: Blob | null = null;
      if (activeMode === 'clean-and-ai' && aiReport?.detected) {
        aiBlob = await buildAiTaggedPngBlob(img, aiReport);
      }

      triggerBlobDownload(sanitizedBlob, `sanitized_${baseName}.${outExt}`);
      if (aiBlob) {
        triggerBlobDownload(aiBlob, `ai_tagged_${baseName}.png`);
        toast.success(`Downloaded sanitized_${baseName}.${outExt} & ai_tagged_${baseName}.png`);
      } else {
        toast.success(`Downloaded sanitized_${baseName}.${outExt} (clean, no AI tags)`);
      }
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Failed to export image.');
    } finally {
      setIsDownloading(false);
    }
  };

  const hasSensitiveGps = exifData?.lat !== undefined && exifData?.lng !== undefined;
  const hasDeviceInfo = Boolean(exifData?.make || exifData?.model);
  const rawJsonString = exifData?.raw ? JSON.stringify(exifData.raw, null, 2) : '';

  const baseFileName = file ? file.name.replace(/\.[^.]+$/, '') || 'image' : 'image';
  const cleanExt = file?.type === 'image/png' ? 'png' : file?.type === 'image/webp' ? 'webp' : 'jpg';
  const effectiveExportMode: ExportMode = aiReport?.detected ? exportMode : 'clean-only';

  const exportButtonLabel = (() => {
    if (isDownloading) return 'Exporting…';
    if (!aiReport?.detected || effectiveExportMode === 'clean-only') {
      return `Download Clean ${cleanExt.toUpperCase()} (No Tags)`;
    }
    if (effectiveExportMode === 'clean-and-ai') {
      return `Download Clean ${cleanExt.toUpperCase()} + AI PNG`;
    }
    return 'Download AI-Tagged PNG';
  })();

  const exportOutcomeDescription = (() => {
    if (!aiReport?.detected || effectiveExportMode === 'clean-only') {
      return `Exports sanitized_${baseFileName}.${cleanExt} only — removes all EXIF, GPS, hardware data, and any AI/pixelated tags.`;
    }
    if (effectiveExportMode === 'clean-and-ai') {
      return `Exports sanitized_${baseFileName}.${cleanExt} (clean, all tags removed) plus ai_tagged_${baseFileName}.png (GPS/device removed, AI provenance kept).`;
    }
    return `Exports ai_tagged_${baseFileName}.png only — strips GPS & device identity while preserving clean AI provenance chunks and a pixelated LSB tag.`;
  })();

  return (
    <div className="space-y-4 sm:space-y-5 w-full min-w-0">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <p className="text-xs text-ink-3 leading-relaxed">
          Inspect EXIF/GPS metadata, detect AI provenance &amp; pixelated LSB watermarks locally in your browser, and download a clean image with zero tags or an optional AI-tagged copy.
        </p>
        <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            aria-expanded={showGuide}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink transition-colors cursor-pointer min-h-[36px] px-2.5 rounded-md border border-hairline bg-surface-inset"
          >
            <HelpCircle className="w-3.5 h-3.5 text-accent-ink" />
            <span>Definitions</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${showGuide ? 'rotate-180' : ''}`}
            />
          </button>
          {file && (
            <ClearAction
              label="Remove image"
              title="Clear loaded image?"
              description="Removes the current image preview, extracted metadata, and AI tag analysis from memory."
              onConfirmClear={reset}
            />
          )}
        </div>
      </div>

      {/* Clear Field & Concept Definitions */}
      {(showGuide || !file) && (
        <div className="rounded-md border border-hairline bg-surface-inset p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">What this tool inspects &amp; removes</span>
            <StatusBadge tone="neutral">100% On-Device</StatusBadge>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {FEATURE_DEFINITIONS.map((item) => (
              <div
                key={item.term}
                className="rounded border border-hairline bg-surface p-2.5 space-y-1 min-w-0"
              >
                <div className="text-xs font-semibold text-ink">{item.term}</div>
                <p className="text-[11px] text-ink-3 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <InlineAlert tone="danger" title="Image error">{error}</InlineAlert>}

      {!file ? (
        <div
          data-testid="exif-dropzone"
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
          className={`rounded-md border border-dashed p-6 sm:p-10 text-center transition-colors cursor-pointer ${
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
          <p className="text-sm font-medium text-ink">Drop an image here or tap to browse</p>
          <p className="text-xs text-ink-muted mt-1 max-w-md mx-auto leading-relaxed">
            Supports JPEG, PNG, and WebP up to 10 MB. Scans EXIF, GPS, C2PA manifests, prompt chunks, and pixelated LSB bits entirely in browser memory.
          </p>
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5 min-w-0">
          {/* Top-level AI Tag Finder Verdict Banner */}
          {aiReport && (
            <InlineAlert tone={aiReport.detected ? 'info' : 'safe'} title={aiReport.verdictLabel}>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-0.5">
                <span className="min-w-0 break-words">{aiReport.summary}</span>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <StatusBadge tone={aiReport.detected ? 'info' : 'safe'}>
                    {aiReport.detected ? `Confidence: ${aiReport.confidence}` : 'No AI Tag'}
                  </StatusBadge>
                  {aiReport.pixelExtraction.detected && (
                    <StatusBadge tone="warn">
                      Pixel Tag: {aiReport.pixelExtraction.mode}
                    </StatusBadge>
                  )}
                </div>
              </div>
            </InlineAlert>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
            {/* Left Column: Preview & Export Controls */}
            <div className="space-y-4 min-w-0">
              {lsbPreviewUrl && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SegmentedControl
                      ariaLabel="Image inspection layer"
                      value={previewTab}
                      onChange={setPreviewTab}
                      options={[
                        {
                          value: 'original',
                          label: 'Original Image',
                          icon: <Eye className="w-3.5 h-3.5" />,
                        },
                        {
                          value: 'lsb',
                          label: 'Pixelated LSB Plane',
                          icon: <Grid3X3 className="w-3.5 h-3.5" />,
                        },
                      ]}
                    />
                    {previewTab === 'lsb' && (
                      <span className="font-mono text-[10px] text-ink-muted">Bit-0 RGB + Alpha ×255</span>
                    )}
                  </div>
                  {previewTab === 'lsb' && (
                    <p className="text-[11px] text-ink-muted leading-relaxed">
                      Amplifies the lowest bit (bit-0) of every pixel to expose hidden pixelated watermarks or edge-aligned bit patterns.
                    </p>
                  )}
                </div>
              )}

              <div className="relative rounded-md border border-hairline bg-surface-inset w-full min-h-[180px] aspect-[4/3] sm:aspect-video max-h-[380px] flex items-center justify-center overflow-hidden p-2">
                {previewTab === 'original' && previewUrl && (
                  <img
                    src={previewUrl}
                    alt={file.name}
                    className="max-w-full max-h-full object-contain"
                  />
                )}
                {previewTab === 'lsb' && lsbPreviewUrl && (
                  <img
                    src={lsbPreviewUrl}
                    alt={`Pixelated LSB bit-plane of ${file.name}`}
                    className="max-w-full max-h-full object-contain"
                  />
                )}
                {isAnalyzing && (
                  <div className="absolute inset-0 bg-canvas/85 flex items-center justify-center gap-2 text-xs text-accent-ink px-4 text-center">
                    <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                    <span>Scanning headers, C2PA boxes &amp; pixel LSBs…</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2.5 sm:gap-3">
                <MetricTile
                  label="Dimensions"
                  value={exifData ? `${exifData.width} × ${exifData.height}` : '…'}
                />
                <MetricTile
                  label="EXIF Tags"
                  value={exifData ? exifData.tagCount : '…'}
                  tone={exifData && exifData.tagCount > 0 ? 'warn' : 'safe'}
                />
                <MetricTile
                  label="AI Signals"
                  value={aiReport ? aiReport.signals.length : '…'}
                  tone={aiReport?.detected ? 'accent' : 'safe'}
                />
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
                      Embedded creation time: <span className="font-mono break-all">{exifData.dateTime}</span>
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

              {/* Export & Download Card */}
              <PanelCard
                title="Export & Download Options"
                subtitle="Choose whether to discard all AI tags or keep a separate clean AI-tagged copy"
              >
                <div className="space-y-3.5 text-xs">
                  {aiReport?.detected && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-medium text-ink-2">
                        Download Mode <span className="text-ink-muted font-normal">(Don&apos;t need AI tags? Keep Clean Only selected)</span>
                      </div>
                      <SegmentedControl
                        ariaLabel="Image export mode"
                        value={exportMode}
                        onChange={setExportMode}
                        className="w-full"
                        options={[
                          { value: 'clean-only', label: 'Clean Only (No AI)' },
                          { value: 'clean-and-ai', label: 'Clean + AI Copy' },
                          { value: 'ai-only', label: 'AI Copy Only' },
                        ]}
                      />
                    </div>
                  )}

                  {aiReport?.pixelExtraction.detected && effectiveExportMode !== 'ai-only' && (
                    <label className="flex items-start gap-2.5 cursor-pointer select-none text-ink-2 rounded border border-hairline bg-surface-inset p-2.5 min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={effectiveExportMode === 'clean-only' ? true : scrubPixelTags}
                        disabled={effectiveExportMode === 'clean-only'}
                        onChange={(e) => setScrubPixelTags(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-strong text-accent cursor-pointer shrink-0 disabled:opacity-60"
                      />
                      <span className="leading-relaxed">
                        <strong className="text-ink">Scrub pixelated LSB tags</strong> from{' '}
                        <code className="font-mono">sanitized_</code> download{' '}
                        {effectiveExportMode === 'clean-only'
                          ? '(always enabled in Clean Only mode)'
                          : '(overwrites bit-0 watermark pixels)'}
                      </span>
                    </label>
                  )}

                  <p className="text-[11px] text-ink-muted leading-relaxed break-words">
                    {exportOutcomeDescription}
                  </p>

                  <button
                    type="button"
                    data-testid="exif-export-btn"
                    onClick={() => void handleExport()}
                    disabled={!exifData || isAnalyzing || isDownloading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[44px]"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>{exportButtonLabel}</span>
                  </button>
                </div>
              </PanelCard>
            </div>

            {/* Right Column: AI Tag Finder & File Metadata */}
            <div className="space-y-4 min-w-0">
              {aiReport && (
                <PanelCard
                  title="AI Tag Finder & Pixel Extractor"
                  subtitle="Checks C2PA, IPTC DigitalSourceType, PNG chunks & pixel LSB steganography"
                  actions={
                    <DownloadButton
                      filename={`${baseFileName}-ai-tags.json`}
                      jsonData={aiReport}
                      label="Export AI JSON"
                    />
                  }
                >
                  <div className="space-y-3 text-xs min-w-0">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="rounded border border-hairline bg-surface-inset p-2.5 space-y-0.5 min-w-0">
                        <div className="text-[10px] font-mono uppercase text-ink-muted">
                          Pixelated LSB Status
                        </div>
                        <div className="font-mono text-ink break-words">
                          {aiReport.pixelExtraction.detected
                            ? aiReport.pixelExtraction.mode
                            : 'No LSB tag found'}
                        </div>
                      </div>
                      <div className="rounded border border-hairline bg-surface-inset p-2.5 space-y-0.5 min-w-0">
                        <div className="text-[10px] font-mono uppercase text-ink-muted">
                          Bit-0 Pixel Telemetry
                        </div>
                        <div className="font-mono text-ink break-words">
                          α254: {(aiReport.pixelExtraction.alphaLsbAnomalyRatio * 100).toFixed(1)}% · ΔRGB:{' '}
                          {(aiReport.pixelExtraction.rgbLsbTransitionRate * 100).toFixed(1)}%
                        </div>
                      </div>
                    </div>

                    {aiReport.extractedParams.prompt && (
                      <div className="rounded border border-hairline bg-surface-inset p-3 space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                            Extracted AI Prompt
                          </span>
                          <CopyButton text={aiReport.extractedParams.prompt} label="Copy prompt" />
                        </div>
                        <p className="font-mono text-[11px] text-ink leading-relaxed break-words">
                          {aiReport.extractedParams.prompt}
                        </p>
                      </div>
                    )}

                    {(aiReport.extractedParams.model ||
                      aiReport.extractedParams.seed ||
                      aiReport.extractedParams.steps ||
                      aiReport.extractedParams.sampler) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                        {aiReport.extractedParams.model && (
                          <div className="rounded border border-hairline bg-surface-inset px-2.5 py-2 break-words min-w-0">
                            <span className="text-ink-muted">Model:</span>{' '}
                            <span className="text-ink">{aiReport.extractedParams.model}</span>
                          </div>
                        )}
                        {aiReport.extractedParams.seed && (
                          <div className="rounded border border-hairline bg-surface-inset px-2.5 py-2 break-words min-w-0">
                            <span className="text-ink-muted">Seed:</span>{' '}
                            <span className="text-ink">{aiReport.extractedParams.seed}</span>
                          </div>
                        )}
                        {aiReport.extractedParams.steps && (
                          <div className="rounded border border-hairline bg-surface-inset px-2.5 py-2 break-words min-w-0">
                            <span className="text-ink-muted">Steps:</span>{' '}
                            <span className="text-ink">{aiReport.extractedParams.steps}</span>
                          </div>
                        )}
                        {aiReport.extractedParams.sampler && (
                          <div className="rounded border border-hairline bg-surface-inset px-2.5 py-2 break-words min-w-0">
                            <span className="text-ink-muted">Sampler:</span>{' '}
                            <span className="text-ink">{aiReport.extractedParams.sampler}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {aiReport.pixelExtraction.detected && aiReport.pixelExtraction.rawPayload && (
                      <div className="rounded border border-warn-border bg-warn-soft/40 p-3 space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-warn-ink">
                            Raw Pixelated Tag ({aiReport.pixelExtraction.mode})
                          </span>
                          <CopyButton text={aiReport.pixelExtraction.rawPayload} label="Copy payload" />
                        </div>
                        <pre className="font-mono text-[11px] text-ink whitespace-pre-wrap break-all max-h-36 overflow-y-auto">
                          {aiReport.pixelExtraction.rawPayload}
                        </pre>
                      </div>
                    )}

                    {aiReport.signals.length > 0 ? (
                      <ul className="space-y-1.5">
                        {aiReport.signals.map((sig) => (
                          <li
                            key={sig.id}
                            className="rounded border border-hairline bg-surface-inset px-3 py-2 space-y-0.5 min-w-0"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-ink break-words">{sig.label}</span>
                              <StatusBadge tone={sig.layer.startsWith('pixel') ? 'warn' : 'info'}>
                                {sig.layer}
                              </StatusBadge>
                            </div>
                            <div className="text-[11px] text-ink-3 break-words">{sig.detail}</div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="flex items-start gap-2 text-ink-muted py-1">
                        <CheckCircle2 className="w-4 h-4 text-safe shrink-0 mt-0.5" />
                        <span>
                          No AI generator tag, C2PA manifest, or pixel steganography watermark was detected.
                        </span>
                      </div>
                    )}
                  </div>
                </PanelCard>
              )}

              {/* File Properties Table */}
              <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline text-xs overflow-hidden">
                <div className="px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="font-medium text-ink-2">File Properties</span>
                  <StatusBadge tone="neutral">{exifData?.format || '…'}</StatusBadge>
                </div>
                <div className="px-3.5 sm:px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-ink-muted shrink-0">Filename</span>
                  <span className="font-mono text-ink text-right break-all min-w-0">
                    {exifData?.fileName || file.name}
                  </span>
                </div>
                <div className="px-3.5 sm:px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-ink-muted shrink-0">Size</span>
                  <span className="font-mono text-ink text-right">
                    {exifData?.fileSize || formatBytes(file.size)}
                  </span>
                </div>
                <div className="px-3.5 sm:px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-ink-muted shrink-0">Device</span>
                  <span className="font-mono text-ink text-right break-words min-w-0">
                    {hasDeviceInfo ? [exifData?.make, exifData?.model].filter(Boolean).join(' ') : 'Not present'}
                  </span>
                </div>
                <div className="px-3.5 sm:px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-ink-muted shrink-0">Software</span>
                  <span className="font-mono text-ink text-right break-all min-w-0">
                    {exifData?.software || 'Not present'}
                  </span>
                </div>
                <div className="px-3.5 sm:px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-ink-muted shrink-0">Timestamp</span>
                  <span className="font-mono text-ink text-right break-words min-w-0">
                    {exifData?.dateTime || 'Not present'}
                  </span>
                </div>
              </div>

              {/* GPS coordinates */}
              <div className="rounded-md border border-hairline bg-surface-inset p-3.5 sm:p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink-2">Geospatial Coordinates</span>
                  <StatusBadge tone={hasSensitiveGps ? 'danger' : 'safe'}>
                    {hasSensitiveGps ? 'GPS Present' : 'None'}
                  </StatusBadge>
                </div>
                {hasSensitiveGps && exifData?.lat !== undefined && exifData?.lng !== undefined ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 font-mono">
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
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-2 text-xs font-medium text-ink transition-colors min-h-[44px]"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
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
                  <div className="px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-hairline">
                    <button
                      type="button"
                      onClick={() => setShowRawJson((v) => !v)}
                      className="text-xs font-medium text-accent-ink hover:text-accent-ink cursor-pointer min-h-[36px] text-left"
                    >
                      {showRawJson ? 'Hide raw tags JSON' : `Show raw tags JSON (${exifData.tagCount})`}
                    </button>
                    <div className="flex items-center gap-2">
                      <CopyButton text={rawJsonString} label="Copy JSON" />
                      <DownloadButton
                        filename={`${baseFileName}-exif.json`}
                        jsonData={exifData.raw}
                        label="Export"
                      />
                    </div>
                  </div>
                  {showRawJson && (
                    <pre className="p-3.5 sm:p-4 text-[11px] font-mono text-ink-3 overflow-x-auto max-h-64 leading-relaxed">
                      {rawJsonString}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

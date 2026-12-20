import React, { useEffect, useState } from 'react';
import { Upload, Download, Image as ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import { formatBytes } from '../../utils/fileDetect';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  EmptyState,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
} from '../ui/WorkbenchUI';

type OutputFormat = 'image/webp' | 'image/jpeg' | 'image/png';

export const ImageConverter: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [origW, setOrigW] = useState(0);
  const [origH, setOrigH] = useState(0);
  const [targetW, setTargetW] = useState(0);
  const [targetH, setTargetH] = useState(0);
  const [lockRatio, setLockRatio] = useState(true);
  const [format, setFormat] = useState<OutputFormat>('image/webp');
  const [quality, setQuality] = useState(82);
  const [outputUrl, setOutputUrl] = useState<string>('');
  const [outputSize, setOutputSize] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please select a supported image file (PNG, JPEG, WebP, GIF, BMP).');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('Image exceeds the 20 MB browser processing limit.');
      return;
    }
    setError(null);
    setOutputUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setOutputSize(0);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setSourceUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setSourceFile(file);
      setOrigW(img.naturalWidth);
      setOrigH(img.naturalHeight);
      setTargetW(img.naturalWidth);
      setTargetH(img.naturalHeight);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError('Could not decode this image file.');
    };
    img.src = url;
  };

  useEffect(() => {
    const dropped = consumeForTool('image-converter');
    if (dropped?.file) loadImageFile(dropped.file);
  }, [consumeForTool]);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [sourceUrl, outputUrl]);

  const handleWidthChange = (nextW: number) => {
    const w = Math.max(1, Math.min(8192, Math.floor(nextW || 1)));
    setTargetW(w);
    if (lockRatio && origW > 0 && origH > 0) {
      setTargetH(Math.max(1, Math.round((w / origW) * origH)));
    }
  };

  const handleHeightChange = (nextH: number) => {
    const h = Math.max(1, Math.min(8192, Math.floor(nextH || 1)));
    setTargetH(h);
    if (lockRatio && origW > 0 && origH > 0) {
      setTargetW(Math.max(1, Math.round((h / origH) * origW)));
    }
  };

  const handleConvert = () => {
    if (!sourceUrl || targetW < 1 || targetH < 1) return;
    setBusy(true);
    setError(null);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setBusy(false);
        setError('Canvas rendering is unavailable in this browser.');
        return;
      }
      if (format === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob(
        (blob) => {
          setBusy(false);
          if (!blob) {
            setError('Failed to encode the output image.');
            return;
          }
          setOutputUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(blob);
          });
          setOutputSize(blob.size);
          toast.success(`Converted image (${formatBytes(blob.size)})`);
        },
        format,
        format === 'image/png' ? undefined : quality / 100
      );
    };
    img.onerror = () => {
      setBusy(false);
      setError('Failed to re-read source image.');
    };
    img.src = sourceUrl;
  };

  const ext = format === 'image/webp' ? 'webp' : format === 'image/jpeg' ? 'jpg' : 'png';
  const baseName = sourceFile ? sourceFile.name.replace(/\.[^.]+$/, '') : 'image';
  const savingsPercent =
    sourceFile && outputSize > 0
      ? Math.round((1 - outputSize / sourceFile.size) * 100)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface-inset p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]">
            <Upload className="w-3.5 h-3.5" />
            <span>Choose image</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) loadImageFile(file);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>
          {sourceFile && (
            <span className="font-mono text-xs text-ink-2 truncate max-w-xs">
              {sourceFile.name} ({origW} × {origH})
            </span>
          )}
        </div>
        {sourceFile && (
          <ClearAction
            onConfirmClear={() => {
              setSourceFile(null);
              setSourceUrl('');
              setOutputUrl('');
              setOutputSize(0);
              setError(null);
            }}
          />
        )}
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      {!sourceFile ? (
        <EmptyState
          icon={<ImageIcon className="w-5 h-5" />}
          title="No image loaded yet"
          description="Select or drop a PNG, JPEG, WebP, or GIF image (up to 20 MB) to resize, compress, and convert between formats locally. Your original file is never modified or uploaded."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-md border border-hairline bg-surface-inset p-4 space-y-4">
            <div className="space-y-1.5">
              <FieldLabel>Output Format</FieldLabel>
              <SegmentedControl
                ariaLabel="Output image format"
                value={format}
                onChange={setFormat}
                options={[
                  { value: 'image/webp', label: 'WebP' },
                  { value: 'image/jpeg', label: 'JPEG' },
                  { value: 'image/png', label: 'PNG' },
                ]}
              />
            </div>

            {format !== 'image/png' && (
              <div className="space-y-1.5">
                <FieldLabel htmlFor="img-quality" right={<span className="font-mono text-xs text-accent-ink">{quality}%</span>}>
                  Compression Quality
                </FieldLabel>
                <input
                  id="img-quality"
                  type="range"
                  min={15}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <FieldLabel htmlFor="img-width">Width (px)</FieldLabel>
                <input
                  id="img-width"
                  type="number"
                  min={1}
                  max={8192}
                  value={targetW}
                  onChange={(e) => handleWidthChange(Number(e.target.value))}
                  className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel htmlFor="img-height">Height (px)</FieldLabel>
                <input
                  id="img-height"
                  type="number"
                  min={1}
                  max={8192}
                  value={targetH}
                  onChange={(e) => handleHeightChange(Number(e.target.value))}
                  className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lockRatio}
                  onChange={(e) => setLockRatio(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Keep aspect ratio</span>
              </label>
              <div className="flex gap-1.5">
                {[25, 50, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setTargetW(Math.max(1, Math.round((origW * pct) / 100)));
                      setTargetH(Math.max(1, Math.round((origH * pct) / 100)));
                    }}
                    className="rounded border border-hairline bg-surface hover:bg-surface-raised px-2 py-1 font-mono text-[11px] text-ink-3 cursor-pointer"
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleConvert}
              className="w-full rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]"
            >
              {busy ? 'Processing…' : `Convert to ${ext.toUpperCase()}`}
            </button>

            {outputUrl && (
              <a
                href={outputUrl}
                download={`${baseName}-${targetW}x${targetH}.${ext}`}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-safe-border bg-safe-soft hover:bg-safe-soft text-safe-ink font-semibold text-xs px-4 py-2.5 min-h-[40px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download {baseName}-{targetW}x{targetH}.{ext}</span>
              </a>
            )}
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <MetricTile label="Original" value={formatBytes(sourceFile.size)} sublabel={`${origW}×${origH}`} />
              <MetricTile
                label="Converted"
                value={outputSize > 0 ? formatBytes(outputSize) : '—'}
                sublabel={outputSize > 0 ? `${targetW}×${targetH}` : 'Click convert'}
                tone={outputSize > 0 ? 'accent' : 'default'}
              />
              <MetricTile
                label="Size Change"
                value={
                  savingsPercent === null
                    ? '—'
                    : savingsPercent >= 0
                      ? `-${savingsPercent}%`
                      : `+${Math.abs(savingsPercent)}%`
                }
                tone={savingsPercent !== null && savingsPercent > 0 ? 'safe' : 'default'}
              />
            </div>

            <div className="rounded-md border border-hairline bg-surface-inset p-4 flex items-center justify-center min-h-[260px]">
              <img
                src={outputUrl || sourceUrl}
                alt="Preview of loaded or converted image"
                className="max-h-[380px] w-auto object-contain rounded border border-hairline/80"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

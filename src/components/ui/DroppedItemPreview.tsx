import React, { useEffect, useState } from 'react';
import { FileArchive, FileCode2, FileText, Film, Music, Image as ImageIcon, Link2, AlertCircle } from 'lucide-react';
import type { DroppedItem } from '../../context/FileDropContext';
import { cn } from '../../utils/cn';

interface DroppedItemPreviewProps {
  item: DroppedItem;
  className?: string;
}

function getFileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toUpperCase().slice(0, 6);
}

/**
 * Renders an isolated, leak-free local preview for dropped files and pasted text.
 * Supports images (including script-isolated SVGs), videos, audio, text/code,
 * and structured metadata cards for archives/PDFs/binaries.
 */
export const DroppedItemPreview: React.FC<DroppedItemPreviewProps> = ({ item, className }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number } | null>(null);

  const mime = (item.mimeType || '').toLowerCase();
  const isSvg = item.detection.kind === 'svg' || mime === 'image/svg+xml' || item.name.toLowerCase().endsWith('.svg');
  const isImage =
    !isSvg &&
    (item.detection.kind === 'image' ||
      (mime.startsWith('image/') && !mime.includes('tiff')));
  const isVideo =
    mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(item.name);
  const isAudio =
    item.detection.kind === 'audio' ||
    mime.startsWith('audio/') ||
    /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i.test(item.name);

  useEffect(() => {
    setMediaError(false);
    setImageDims(null);
    setVideoDims(null);

    if (!item.file || (!isImage && !isSvg && !isVideo && !isAudio)) {
      setObjectUrl(null);
      return;
    }

    // For SVG files, build a fresh data/blob URL strictly rendered inside <img> so embedded scripts cannot run.
    let url: string;
    try {
      url = URL.createObjectURL(item.file);
    } catch {
      setMediaError(true);
      setObjectUrl(null);
      return;
    }

    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [item.file, item.id, isImage, isSvg, isVideo, isAudio]);

  const ext = getFileExtension(item.name);

  // 1. Live Image / SVG Preview
  if ((isImage || isSvg) && objectUrl && !mediaError) {
    return (
      <div
        className={cn(
          'relative w-full rounded-md border border-hairline bg-surface-inset overflow-hidden flex flex-col',
          className
        )}
      >
        <div
          className="relative w-full flex items-center justify-center p-2 max-h-[260px] sm:max-h-[300px] min-h-[140px]"
          style={{
            backgroundImage:
              'linear-gradient(45deg, var(--grid-line) 25%, transparent 25%), linear-gradient(-45deg, var(--grid-line) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--grid-line) 75%), linear-gradient(-45deg, transparent 75%, var(--grid-line) 75%)',
            backgroundSize: '16px 16px',
            backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
          }}
        >
          <img
            src={objectUrl}
            alt={`Local preview of ${item.name}`}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setImageDims({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            onError={() => setMediaError(true)}
            className="max-w-full max-h-[244px] sm:max-h-[284px] w-auto h-auto object-contain rounded-sm"
          />
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-hairline bg-surface text-[10px] font-mono text-ink-muted">
          <span className="inline-flex items-center gap-1.5 truncate">
            <ImageIcon className="w-3 h-3 shrink-0" />
            <span>{isSvg ? 'SVG (isolated)' : ext || 'IMAGE'}</span>
          </span>
          {imageDims && (
            <span className="tabular-nums shrink-0">
              {imageDims.w} × {imageDims.h} px
            </span>
          )}
        </div>
      </div>
    );
  }

  // 2. Live Video Preview
  if (isVideo && objectUrl && !mediaError) {
    return (
      <div
        className={cn(
          'relative w-full rounded-md border border-hairline bg-black overflow-hidden flex flex-col',
          className
        )}
      >
        <video
          src={objectUrl}
          controls
          muted
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setVideoDims({ w: v.videoWidth, h: v.videoHeight });
            }
          }}
          onError={() => setMediaError(true)}
          className="w-full max-h-[260px] sm:max-h-[300px] object-contain bg-black"
        />
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-hairline bg-surface text-[10px] font-mono text-ink-muted">
          <span className="inline-flex items-center gap-1.5 truncate">
            <Film className="w-3 h-3 shrink-0" />
            <span>{ext || 'VIDEO'}</span>
          </span>
          {videoDims && (
            <span className="tabular-nums shrink-0">
              {videoDims.w} × {videoDims.h}
            </span>
          )}
        </div>
      </div>
    );
  }

  // 3. Live Audio Player Preview
  if (isAudio && objectUrl && !mediaError) {
    return (
      <div
        className={cn(
          'w-full rounded-md border border-hairline bg-surface-inset p-4 flex flex-col justify-center gap-3 min-h-[120px]',
          className
        )}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-md border border-hairline bg-surface flex items-center justify-center shrink-0">
            <Music className="w-4 h-4 text-ink" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink truncate">{item.name}</div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              {ext || 'AUDIO'} · Browser playback
            </div>
          </div>
        </div>
        <audio
          src={objectUrl}
          controls
          preload="metadata"
          onError={() => setMediaError(true)}
          className="w-full h-9"
        />
      </div>
    );
  }

  // 4. Text / Code / JSON / CSV / JWT / URL / PEM Snippet Preview
  if (item.text) {
    const lines = item.text.split(/\r?\n/).slice(0, 10);
    const snippet = lines.join('\n').slice(0, 720);
    const truncated = item.text.length > snippet.length || item.text.split(/\r?\n/).length > 10;
    const isUrl = item.detection.kind === 'url';

    return (
      <div
        className={cn(
          'w-full rounded-md border border-hairline bg-surface-inset overflow-hidden flex flex-col',
          className
        )}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-hairline bg-surface text-[10px] font-mono text-ink-muted">
          <span className="inline-flex items-center gap-1.5 truncate">
            {isUrl ? <Link2 className="w-3 h-3 shrink-0" /> : <FileCode2 className="w-3 h-3 shrink-0" />}
            <span>{ext || item.detection.label.toUpperCase()}</span>
          </span>
          <span className="shrink-0">{truncated ? 'Preview (truncated)' : 'Local text'}</span>
        </div>
        <pre className="p-3 text-[11px] leading-relaxed font-mono text-ink-2 overflow-auto max-h-[190px] whitespace-pre-wrap break-all">
          {snippet}
          {truncated ? '\n…' : ''}
        </pre>
      </div>
    );
  }

  // 5. Fallback / Error / Archive / PDF / Binary Spec Tile
  const Icon =
    mediaError
      ? AlertCircle
      : item.detection.kind === 'zip'
        ? FileArchive
        : FileText;

  return (
    <div
      className={cn(
        'w-full rounded-md border border-hairline bg-surface-inset p-4 flex flex-col items-center justify-center text-center gap-2 min-h-[132px]',
        className
      )}
    >
      <div className="w-11 h-11 rounded-md border border-hairline bg-surface flex items-center justify-center">
        <Icon className={cn('w-5 h-5', mediaError ? 'text-warn-ink' : 'text-ink-2')} />
      </div>
      <div className="space-y-0.5 max-w-full">
        <div className="font-mono text-xs font-semibold text-ink">
          {ext || item.detection.label}
        </div>
        <p className="text-[11px] text-ink-muted leading-snug max-w-[240px]">
          {mediaError
            ? 'Browser could not render an inline preview, but tools can still inspect this file.'
            : item.mimeType || 'Binary file ready for inspection'}
        </p>
      </div>
    </div>
  );
};

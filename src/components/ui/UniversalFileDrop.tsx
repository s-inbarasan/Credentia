import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  ClipboardPaste,
  X,
  ArrowUpRight,
  Plus,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFileDrop, type DroppedItem } from '../../context/FileDropContext';
import { formatBytes } from '../../utils/fileDetect';
import { navigate } from '../../utils/router';
import { InlineAlert, StatusBadge } from './WorkbenchUI';
import { DroppedItemPreview } from './DroppedItemPreview';
import { cn } from '../../utils/cn';

interface UniversalFileDropProps {
  compact?: boolean;
  className?: string;
}

export const UniversalFileDrop: React.FC<UniversalFileDropProps> = ({
  compact = false,
  className,
}) => {
  const { items, dropError, addFiles, addPastedText, removeItem, clearItems, dismissError, stageForTool } =
    useFileDrop();
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  // Listen to Ctrl+V / Cmd+V when not focused inside an input/textarea
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        e.preventDefault();
        addFiles(files).then(() => toast.success(`Detected ${files.length} pasted file(s) locally`));
        return;
      }
      const text = e.clipboardData?.getData('text/plain');
      if (text && text.trim()) {
        e.preventDefault();
        addPastedText(text);
        toast.success('Detected pasted content locally');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles, addPastedText]);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await addFiles(e.dataTransfer.files);
      toast.success(`Loaded ${e.dataTransfer.files.length} file(s) in browser memory`);
      return;
    }

    const droppedText = e.dataTransfer.getData('text/plain');
    if (droppedText && droppedText.trim()) {
      addPastedText(droppedText);
      toast.success('Detected dropped text locally');
    }
  };

  const handlePasteButton = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        addPastedText(text);
        toast.success('Detected clipboard text locally');
      } else {
        toast.info('Clipboard is empty — try Ctrl+V / Cmd+V with a file or text.');
      }
    } catch {
      toast.error('Press Ctrl+V / Cmd+V directly on this page to paste content.');
    }
  };

  const handleLaunchTool = (toolId: string, item: DroppedItem) => {
    stageForTool(toolId, item);
    navigate(`/tools/${toolId}`);
  };

  const hasItems = items.length > 0;

  return (
    <section
      aria-label="Universal file drop zone"
      className={cn('space-y-3', className)}
    >
      <div
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={cn(
          'group/drop relative overflow-hidden rounded-xl border transition-[border-color,background-color] duration-200 bg-surface text-left',
          isDragging
            ? 'border-accent bg-accent-soft/30'
            : 'border-strong hover:border-ink'
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              addFiles(e.target.files);
              e.target.value = '';
            }
          }}
          className="sr-only"
          aria-label="Choose files to inspect locally"
        />

        {/* Slim top status & quick action bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-hairline bg-surface-inset/70">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className={cn(
                'h-2 w-2 rounded-full shrink-0 transition-colors',
                isDragging ? 'bg-accent' : 'bg-safe'
              )}
            />
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted truncate">
              {hasItems ? `Loaded (${items.length})` : 'Universal Drop'}
            </span>
          </div>

          {hasItems ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface hover:border-strong px-2.5 py-1 text-[11px] font-medium text-ink transition-colors cursor-pointer min-h-[30px]"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
              <button
                type="button"
                onClick={handlePasteButton}
                className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface hover:border-strong px-2.5 py-1 text-[11px] font-medium text-ink-2 transition-colors cursor-pointer min-h-[30px]"
              >
                <ClipboardPaste className="w-3 h-3" />
                <span className="hidden sm:inline">Paste</span>
              </button>
              <button
                type="button"
                onClick={clearItems}
                className="px-2 py-1 text-[11px] font-medium text-ink-muted hover:text-danger transition-colors cursor-pointer min-h-[30px]"
              >
                Clear
              </button>
            </div>
          ) : (
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle shrink-0">
              Local RAM · 0 Uploads
            </span>
          )}
        </div>

        {/* Mode 1: Empty Drop Target */}
        {!hasItems && (
          <div
            className={cn(
              compact
                ? 'p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4'
                : 'p-4 sm:p-6 flex flex-col gap-4'
            )}
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              aria-label="Drop files or press Enter to browse local files"
              className={cn(
                'relative rounded-lg border border-dashed transition-all duration-200 cursor-pointer flex flex-col items-center justify-center text-center',
                compact
                  ? 'flex-1 px-4 py-4'
                  : 'px-4 py-5 sm:py-8 min-h-[clamp(132px,20vh,220px)]',
                isDragging
                  ? 'border-accent bg-accent-soft'
                  : 'border-strong/70 bg-surface-inset/60 hover:border-ink hover:bg-surface-raised/60'
              )}
            >
              <div
                className={cn(
                  'mb-3 inline-flex items-center justify-center rounded-lg border transition-transform duration-200 group-hover/drop:-translate-y-0.5',
                  compact ? 'w-10 h-10' : 'w-11 h-11',
                  isDragging
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-hairline bg-surface text-ink'
                )}
              >
                <Upload className={cn(compact ? 'w-4 h-4' : 'w-5 h-5')} />
              </div>

              <h2
                className={cn(
                  'font-semibold tracking-[-0.02em] text-ink',
                  compact ? 'text-sm sm:text-base' : 'text-base sm:text-xl'
                )}
              >
                {isDragging ? 'Release to preview locally' : 'Drop any file or click to browse'}
              </h2>
              <p className="mt-1 text-xs text-ink-muted leading-relaxed max-w-sm">
                Instant preview for images, video, audio, PDFs, code, and links — zero uploads.
              </p>

              {!compact && (
                <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 max-w-md">
                  {['IMG', 'VIDEO', 'AUDIO', 'PDF', 'JSON', 'ZIP', 'SVG', 'JWT'].map((fmt) => (
                    <span
                      key={fmt}
                      className="rounded border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] tracking-wider text-ink-muted"
                    >
                      {fmt}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div
              className={cn(
                'flex flex-col gap-2 shrink-0',
                compact ? 'sm:min-w-[230px]' : 'w-full'
              )}
            >
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="btn-editorial-primary !min-h-[42px] !px-3 sm:!px-4 !text-xs w-full"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>Browse files</span>
                </button>
                <button
                  type="button"
                  onClick={handlePasteButton}
                  className="btn-editorial-outline !min-h-[42px] !px-3 sm:!px-4 !text-xs w-full"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">Paste</span>
                  <span className="hidden sm:inline">Paste clipboard</span>
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.1em] text-ink-subtle px-0.5">
                <span>Max 25 MB / file</span>
                <span>Ctrl / Cmd + V</span>
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: Live Inline Preview & Matched Tool Launcher */}
        {hasItems && (
          <div className="divide-y divide-hairline max-h-[min(68vh,540px)] overflow-y-auto">
            {items.map((item) => (
              <div key={item.id} className="p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink break-all sm:truncate sm:max-w-[360px]">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <StatusBadge tone="safe">On-device</StatusBadge>
                      <StatusBadge tone="info">{item.detection.label}</StatusBadge>
                      <span className="font-mono text-[11px] tabular-nums">{formatBytes(item.size)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0 min-w-[36px] min-h-[36px] transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Live Preview + Tools Split (responsive across mobile, tablet, laptop, TV) */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-6 min-w-0">
                    <DroppedItemPreview item={item} />
                  </div>

                  <div className="md:col-span-6 min-w-0 space-y-2">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                      Open with ({item.detection.actions.length})
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {item.detection.actions.map((action) => (
                        <button
                          key={action.toolId}
                          type="button"
                          onClick={() => handleLaunchTool(action.toolId, item)}
                          className="w-full flex items-center justify-between gap-2.5 rounded-md border border-hairline bg-surface-inset hover:border-ink hover:bg-surface-raised px-3.5 py-2.5 text-left transition-colors cursor-pointer min-h-[46px] group"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-ink group-hover:text-accent-ink transition-colors truncate">
                              {action.label}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {action.hint}
                            </div>
                          </div>
                          <ArrowUpRight className="w-3.5 h-3.5 text-ink-subtle group-hover:text-ink arrow-diag shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Drag overlay hint when files are already loaded */}
        {isDragging && hasItems && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-surface/90 border-2 border-dashed border-accent rounded-xl">
            <div className="text-center space-y-1">
              <Upload className="w-6 h-6 text-accent mx-auto" />
              <p className="text-sm font-semibold text-ink">Release to add another file</p>
            </div>
          </div>
        )}
      </div>

      {dropError && (
        <div className="flex items-start gap-2">
          <InlineAlert tone="danger" className="flex-1">
            {dropError}
          </InlineAlert>
          <button
            type="button"
            onClick={dismissError}
            aria-label="Dismiss drop error"
            className="p-2 text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
};

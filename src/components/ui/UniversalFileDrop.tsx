import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  ClipboardPaste,
  X,
  ArrowRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFileDrop, type DroppedItem } from '../../context/FileDropContext';
import { formatBytes } from '../../utils/fileDetect';
import { navigate } from '../../utils/router';
import { InlineAlert, StatusBadge } from './WorkbenchUI';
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

  return (
    <section
      aria-label="Universal file drop zone"
      className={cn('space-y-4', className)}
    >
      <div
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={cn(
          'rounded-lg border border-dashed transition-colors bg-surface-inset text-center',
          compact ? 'px-4 py-5 sm:px-5 sm:py-6' : 'px-4 py-5 sm:px-6 sm:py-10 lg:py-12',
          isDragging
            ? 'border-accent bg-accent-soft'
            : 'border-strong hover:border-strong'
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

        <div className="mx-auto max-w-xl space-y-3.5 sm:space-y-4">
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
              Universal File Drop
            </div>
            <h2 className={cn('font-semibold tracking-tight text-ink', compact ? 'text-base' : 'text-lg sm:text-2xl')}>
              {isDragging ? 'Release to inspect locally' : 'Drop anything here'}
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
              Images, PDF, CSV, JSON, ZIP, SVG, audio, text, links, JWTs, or certificates — detected locally and matched to the right tools.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-3.5 sm:px-4 py-2.5 transition-colors cursor-pointer min-h-[42px]"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Browse files</span>
            </button>
            <button
              type="button"
              onClick={handlePasteButton}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink font-medium text-xs px-3.5 sm:px-4 py-2.5 transition-colors cursor-pointer min-h-[42px]"
            >
              <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Paste (Ctrl/Cmd+V)</span>
            </button>
          </div>

          <p className="text-[11px] font-mono text-ink-muted">
            On-device only · Up to 25 MB per file · Zero uploads
          </p>
        </div>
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

      {items.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-ink-2">
              Detected items ({items.length}) — pick a tool to open it pre-loaded
            </div>
            <button
              type="button"
              onClick={clearItems}
              className="text-xs text-ink-muted hover:text-danger cursor-pointer font-medium"
            >
              Clear all
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-hairline bg-surface overflow-hidden text-left"
              >
                <div className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-ink break-all sm:truncate sm:max-w-md">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <StatusBadge tone="safe">On-device</StatusBadge>
                      <StatusBadge tone="info">{item.detection.label}</StatusBadge>
                      <span className="font-mono text-[11px]">{formatBytes(item.size)}</span>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {item.detection.detail}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0 min-w-[40px] min-h-[40px] transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="border-t border-hairline bg-surface-inset/50">
                  <div className="px-4 py-2 font-mono text-[10px] uppercase tracking-wider text-ink-muted border-b border-hairline">
                    Recommended tools ({item.detection.actions.length})
                  </div>
                  <ul
                    role="list"
                    className="divide-y divide-hairline md:grid md:grid-cols-2 md:divide-y-0"
                  >
                    {item.detection.actions.map((action, idx) => (
                      <li
                        key={action.toolId}
                        className={cn(
                          'min-w-0',
                          idx >= 2 && 'md:border-t md:border-hairline',
                          idx % 2 === 1 && 'md:border-l md:border-hairline'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => handleLaunchTool(action.toolId, item)}
                          className="w-full h-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-hover transition-colors cursor-pointer min-h-[52px] group"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="text-xs sm:text-sm font-medium text-ink group-hover:text-accent-ink transition-colors truncate">
                              {action.label}
                            </div>
                            <div className="text-[11px] text-ink-muted leading-snug line-clamp-2 sm:truncate">
                              {action.hint}
                            </div>
                          </div>
                          <ArrowRight className="w-4 h-4 text-ink-subtle group-hover:text-accent-ink group-hover:translate-x-0.5 transition-all shrink-0" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

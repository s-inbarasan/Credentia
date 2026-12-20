import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search, X, ArrowRight, Link2, Check, Bookmark } from 'lucide-react';
import { toast } from 'sonner';
import { TOOLS_REGISTRY, getCategoryById, type ToolDefinition } from '../../data/toolsRegistry';
import { navigate } from '../../utils/router';
import { usePinnedTools } from '../../hooks/usePinnedTools';
import { StatusBadge } from './WorkbenchUI';
import { cn } from '../../utils/cn';

interface QuickFindModalProps {
  open: boolean;
  onClose: () => void;
}

export const QuickFindModal: React.FC<QuickFindModalProps> = ({ open, onClose }) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { isPinned } = usePinnedTools();

  // Reset search query and focus on open
  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [open]);

  // Handle Escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOOLS_REGISTRY;
    return TOOLS_REGISTRY.filter((tool) => {
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.technicalTerm.toLowerCase().includes(q) ||
        tool.shortName.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        tool.standards.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [query]);

  // Handle keyboard arrow navigation & Enter
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (filteredTools.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filteredTools.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredTools.length) % filteredTools.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const selected = filteredTools[selectedIndex];
      if (selected) {
        handleSelectTool(selected);
      }
    }
  };

  // Scroll active item into view
  useEffect(() => {
    if (!listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-index="${selectedIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const handleSelectTool = (tool: ToolDefinition) => {
    onClose();
    navigate(`/tools/${tool.id}`);
  };

  const handleCopyToolLink = (e: React.MouseEvent, tool: ToolDefinition) => {
    e.stopPropagation();
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://credentia-hq.vercel.app';
    const link = `${origin}/tools/${tool.id}`;
    navigator.clipboard.writeText(link).then(() => {
      toast.success(`Copied direct link to ${tool.shortName}`);
    }).catch(() => {
      toast.error('Clipboard access denied');
    });
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Tool Finder"
      className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 md:p-6 bg-overlay backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl mt-4 sm:mt-12 rounded-xl border border-strong bg-surface shadow-popover overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="relative flex items-center border-b border-hairline px-4 py-3 bg-surface">
          <Search className="w-4 h-4 text-ink-muted shrink-0 mr-3 pointer-events-none" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search all tools by name, technical term (RFC, ASN.1, AES...), or task..."
            aria-label="Search all tools"
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              className="p-1 rounded text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-block font-mono text-[10px] text-ink-muted bg-surface-inset border border-hairline px-1.5 py-0.5 rounded">
              ESC to close
            </kbd>
          )}
        </div>

        {/* Results count banner */}
        <div className="px-4 py-1.5 bg-surface-inset border-b border-hairline flex items-center justify-between text-[11px] font-mono text-ink-muted">
          <span>
            {filteredTools.length} {filteredTools.length === 1 ? 'tool' : 'tools'} matching
          </span>
          <span className="hidden sm:inline">Use ↑ ↓ arrows to navigate, Enter to open</span>
        </div>

        {/* Results List */}
        <div ref={listRef} className="overflow-y-auto divide-y divide-hairline p-2 flex-1">
          {filteredTools.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <Search className="w-6 h-6 text-ink-muted mx-auto" />
              <p className="text-sm font-medium text-ink">No matching tools found</p>
              <p className="text-xs text-ink-muted">
                Try searching by technical term (e.g., Curve25519, SHA-256, RFC 7519, X.509) or task.
              </p>
            </div>
          ) : (
            filteredTools.map((tool, index) => {
              const active = index === selectedIndex;
              const cat = getCategoryById(tool.category);
              const pinned = isPinned(tool.id);

              return (
                <div
                  key={tool.id}
                  data-index={index}
                  onClick={() => handleSelectTool(tool)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={cn(
                    'group flex items-start justify-between gap-3 p-3 rounded-lg cursor-pointer transition-colors text-left',
                    active ? 'bg-surface-raised border border-strong' : 'hover:bg-surface-inset border border-transparent'
                  )}
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
                        {tool.name}
                      </span>
                      {pinned && (
                        <Bookmark className="w-3 h-3 text-accent-ink fill-current shrink-0" />
                      )}
                      <StatusBadge tone={tool.executionMode === 'client' ? 'safe' : 'info'}>
                        {tool.executionMode === 'client' ? 'On-Device' : 'Live Check'}
                      </StatusBadge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span className="text-accent-ink font-medium tracking-tight truncate max-w-sm">
                        {tool.technicalTerm}
                      </span>
                      <span className="text-ink-subtle">•</span>
                      <span className="text-ink-muted">{cat?.shortLabel}</span>
                    </div>

                    <p className="text-xs text-ink-muted line-clamp-1 leading-relaxed">
                      {tool.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pt-1">
                    <button
                      type="button"
                      onClick={(e) => handleCopyToolLink(e, tool)}
                      title="Copy direct share link"
                      className="inline-flex items-center gap-1 rounded border border-hairline bg-surface hover:border-strong hover:bg-surface-raised px-2 py-1 text-[11px] font-medium text-ink-3 hover:text-ink transition-colors cursor-pointer min-h-[30px]"
                    >
                      <Link2 className="w-3 h-3 text-accent-ink" />
                      <span className="hidden sm:inline">Copy link</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectTool(tool)}
                      className="inline-flex items-center gap-1 rounded bg-accent hover:bg-accent-hover text-on-accent px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer min-h-[30px]"
                    >
                      <span>Open</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 border-t border-hairline bg-surface-inset flex items-center justify-between text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-accent-ink font-medium">Credentia Tools</span>
            <span>•</span>
            <span>Direct link: /tools/:id</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-ink-muted hover:text-ink cursor-pointer font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

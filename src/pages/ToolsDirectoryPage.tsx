import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Search, ArrowRight, X, Bookmark, Link2, Share2, Check } from 'lucide-react';
import { toast } from 'sonner';
import { navigate } from '../utils/router';
import {
  TOOL_CATEGORIES,
  TOOLS_REGISTRY,
  CLIENT_TOOLS_COUNT,
  PROXY_TOOLS_COUNT,
  ToolCategoryId,
  ExecutionMode,
  ToolDefinition,
  getCategoryById,
} from '../data/toolsRegistry';
import { usePinnedTools } from '../hooks/usePinnedTools';
import { UniversalFileDrop } from '../components/ui/UniversalFileDrop';
import { EmptyState, SegmentedControl, StatusBadge, BackButton } from '../components/ui/WorkbenchUI';
import { cn } from '../utils/cn';

interface ToolsDirectoryPageProps {
  initialCategory?: string;
}

export const ToolsDirectoryPage: React.FC<ToolsDirectoryPageProps> = ({ initialCategory }) => {
  const validInitialCategory = TOOL_CATEGORIES.some((c) => c.id === initialCategory)
    ? (initialCategory as ToolCategoryId)
    : 'all';

  const [selectedCategory, setSelectedCategory] = useState<'all' | ToolCategoryId>(validInitialCategory);
  const [executionFilter, setExecutionFilter] = useState<'all' | ExecutionMode>('all');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { pinnedIds, isPinned, togglePin, clearPins } = usePinnedTools();

  useEffect(() => {
    const next = TOOL_CATEGORIES.some((c) => c.id === initialCategory)
      ? (initialCategory as ToolCategoryId)
      : 'all';
    setSelectedCategory(next);
  }, [initialCategory]);

  // Allow "/" to focus search input on directory page
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const pinnedTools = useMemo(
    () => TOOLS_REGISTRY.filter((t) => pinnedIds.includes(t.id)),
    [pinnedIds]
  );

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS_REGISTRY.filter((tool) => {
      if (pinnedOnly && !pinnedIds.includes(tool.id)) return false;
      if (selectedCategory !== 'all' && tool.category !== selectedCategory) return false;
      if (executionFilter !== 'all' && tool.executionMode !== executionFilter) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.shortName.toLowerCase().includes(q) ||
        tool.technicalTerm.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        tool.standards.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [selectedCategory, executionFilter, pinnedOnly, pinnedIds, query]);

  const handleCategoryChange = (cat: 'all' | ToolCategoryId) => {
    setSelectedCategory(cat);
    if (cat === 'all') {
      navigate('/tools', { replace: true });
    } else {
      navigate(`/tools?category=${cat}`, { replace: true });
    }
  };

  const handleTogglePin = (e: React.MouseEvent, toolId: string, toolName: string) => {
    e.preventDefault();
    e.stopPropagation();
    const added = togglePin(toolId);
    toast.success(added ? `Pinned ${toolName} locally` : `Unpinned ${toolName}`);
  };

  const handleShareTool = async (e: React.MouseEvent, tool: ToolDefinition) => {
    e.preventDefault();
    e.stopPropagation();
    const url = `${window.location.origin}/tools/${tool.id}`;
    if (navigator.share && /mobile|android|iphone|ipad/i.test(navigator.userAgent)) {
      try {
        await navigator.share({
          title: `${tool.name} | Credentia`,
          text: `${tool.name} (${tool.technicalTerm}) - ${tool.description}`,
          url,
        });
        return;
      } catch {
        // User cancelled or share failed, fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Copied direct link for ${tool.shortName}`);
    } catch {
      toast.error('Could not copy link to clipboard');
    }
  };

  const resetFilters = () => {
    setQuery('');
    setExecutionFilter('all');
    setPinnedOnly(false);
    handleCategoryChange('all');
  };

  const hasActiveFilters =
    query.trim() !== '' || selectedCategory !== 'all' || executionFilter !== 'all' || pinnedOnly;

  return (
    <div className="fluid-container py-6 sm:py-10 lg:py-12 space-y-8">
      <div className="flex items-center justify-between gap-3">
        <BackButton fallback="/" />
      </div>

      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div className="space-y-2 max-w-2xl">
          <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
            Tools Directory
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
            {selectedCategory === 'all'
              ? `All ${TOOLS_REGISTRY.length} tools & utilities`
              : getCategoryById(selectedCategory)?.label || 'Filtered tools'}
          </h1>
          <p className="text-xs sm:text-sm text-ink-3 leading-relaxed">
            {selectedCategory === 'all'
              ? 'Drop a file below for instant suggestions, or search and filter by task. Pin your favorite tools locally in this browser.'
              : getCategoryById(selectedCategory)?.description}
          </p>
        </div>

        <div
          aria-live="polite"
          aria-atomic="true"
          className="font-mono text-xs text-ink-muted tabular-nums shrink-0"
        >
          Showing {filteredTools.length} of {TOOLS_REGISTRY.length}
        </div>
      </div>

      {/* Quick Drop Anything bar */}
      <UniversalFileDrop compact />

      {/* Pinned Favorites Bar (Opt-in localStorage) */}
      {pinnedTools.length > 0 && !pinnedOnly && (
        <section
          aria-label="Pinned favorite tools"
          className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-2">
              <Bookmark className="w-3.5 h-3.5 text-accent-ink" />
              <span>Pinned in this browser ({pinnedTools.length})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                clearPins();
                toast.success('Cleared local pinned tools');
              }}
              className="text-[11px] text-ink-muted hover:text-ink cursor-pointer"
            >
              Clear pins
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {pinnedTools.map((tool) => (
              <a
                key={tool.id}
                href={`/tools/${tool.id}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(`/tools/${tool.id}`);
                }}
                className="inline-flex items-center rounded-md border border-strong bg-surface hover:border-accent-border hover:bg-surface-raised px-3 py-1.5 text-xs text-ink transition-colors min-h-[36px]"
              >
                <span>{tool.shortName}</span>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Filter & Search Bar */}
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="relative flex-1 max-w-xl">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools by name, file type, or task (press /)…"
              aria-label="Search tools"
              className="w-full rounded-md border border-hairline bg-surface-inset pl-10 pr-10 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <SegmentedControl
            ariaLabel="Filter by execution boundary"
            value={executionFilter}
            onChange={setExecutionFilter}
            options={[
              { value: 'all', label: 'All modes' },
              { value: 'client', label: `On-Device (${CLIENT_TOOLS_COUNT})` },
              { value: 'stateless-proxy', label: `Live Check (${PROXY_TOOLS_COUNT})` },
            ]}
          />
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by category">
          <button
            type="button"
            onClick={() => handleCategoryChange('all')}
            aria-pressed={selectedCategory === 'all'}
            className={cn(
              'rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[36px]',
              selectedCategory === 'all'
                ? 'border-accent-border bg-accent-soft text-accent-ink'
                : 'border-hairline bg-surface-inset text-ink-muted hover:text-ink hover:border-strong'
            )}
          >
            All ({TOOLS_REGISTRY.length})
          </button>
          {TOOL_CATEGORIES.map((cat) => {
            const count = TOOLS_REGISTRY.filter((t) => t.category === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                aria-pressed={active}
                className={cn(
                  'rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[36px]',
                  active
                    ? 'border-accent-border bg-accent-soft text-accent-ink'
                    : 'border-hairline bg-surface-inset text-ink-muted hover:text-ink hover:border-strong'
                )}
              >
                {cat.label} ({count})
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setPinnedOnly((v) => !v)}
            aria-pressed={pinnedOnly}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[36px]',
              pinnedOnly
                ? 'border-accent-border bg-accent-soft text-accent-ink'
                : 'border-hairline bg-surface-inset text-ink-muted hover:text-ink hover:border-strong'
            )}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Pinned ({pinnedIds.length})</span>
          </button>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs text-ink-muted hover:text-ink px-2 py-1.5 cursor-pointer font-medium"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Results Grid */}
      {filteredTools.length === 0 ? (
        <EmptyState
          icon={<Search className="w-5 h-5" />}
          title={pinnedOnly && pinnedIds.length === 0 ? 'No pinned tools yet' : 'No matching tools'}
          description={
            pinnedOnly && pinnedIds.length === 0
              ? 'Use the bookmark icon on any tool card to keep quick-access favorites in this browser only.'
              : `No tools match your current search or filters. Clear filters to browse all ${TOOLS_REGISTRY.length} tools.`
          }
          action={
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2 transition-colors cursor-pointer min-h-[38px]"
            >
              Show all tools
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4 gap-4">
          {filteredTools.map((tool) => {
            const category = getCategoryById(tool.category);
            const pinned = isPinned(tool.id);
            return (
              <div
                key={tool.id}
                className="relative rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors flex flex-col justify-between gap-4 group"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted truncate">
                      {category?.label}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusBadge tone={tool.executionMode === 'client' ? 'safe' : 'info'}>
                        {tool.executionMode === 'client' ? 'On-Device' : 'Live Check'}
                      </StatusBadge>
                      <button
                        type="button"
                        onClick={(e) => handleShareTool(e, tool)}
                        aria-label={`Share direct link for ${tool.name}`}
                        title="Share or copy direct link"
                        className="inline-flex items-center justify-center rounded border border-hairline bg-surface-inset text-ink-muted hover:text-ink hover:border-strong p-1.5 transition-colors cursor-pointer min-w-[32px] min-h-[32px]"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleTogglePin(e, tool.id, tool.shortName)}
                        aria-pressed={pinned}
                        aria-label={pinned ? `Unpin ${tool.name}` : `Pin ${tool.name} locally`}
                        title={pinned ? 'Unpin favorite' : 'Pin locally in this browser'}
                        className={cn(
                          'inline-flex items-center justify-center rounded border p-1.5 transition-colors cursor-pointer min-w-[32px] min-h-[32px]',
                          pinned
                            ? 'border-accent-border bg-accent-soft text-accent-ink'
                            : 'border-hairline bg-surface-inset text-ink-muted hover:text-ink hover:border-strong'
                        )}
                      >
                        <Bookmark className={cn('w-3.5 h-3.5', pinned && 'fill-current')} />
                      </button>
                    </div>
                  </div>

                  <a
                    href={`/tools/${tool.id}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate(`/tools/${tool.id}`);
                    }}
                    className="block space-y-2 focus:outline-none rounded"
                  >
                    <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors leading-snug">
                      {tool.name}
                    </h2>
                    <div className="inline-flex items-center gap-1 font-mono text-[11px] text-accent-ink bg-accent-soft/40 border border-accent-border/40 px-2 py-0.5 rounded truncate max-w-full">
                      <span className="truncate">{tool.technicalTerm}</span>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed line-clamp-3">
                      {tool.description}
                    </p>
                  </a>
                </div>

                <div className="space-y-3 pt-3 border-t border-hairline">
                  <div className="flex flex-wrap gap-1.5">
                    {tool.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="rounded border border-hairline bg-surface-inset px-2 py-0.5 font-mono text-[10px] text-ink-muted"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={`/tools/${tool.id}`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        navigate(`/tools/${tool.id}`);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-ink-3 group-hover:text-accent-ink font-medium"
                    >
                      <span>Open workspace</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={(e) => handleShareTool(e, tool)}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-ink-muted hover:text-ink transition-colors cursor-pointer px-2 py-1 rounded hover:bg-surface-raised border border-transparent hover:border-hairline"
                      title="Copy direct tool link"
                    >
                      <Link2 className="w-3 h-3 text-ink-subtle" />
                      <span>Share link</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

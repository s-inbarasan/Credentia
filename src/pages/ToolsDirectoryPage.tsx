import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Search, ArrowUpRight, X, Bookmark, Share2 } from 'lucide-react';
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
  const [showDropZone, setShowDropZone] = useState(false);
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

  const activeCategoryMeta =
    selectedCategory === 'all' ? null : getCategoryById(selectedCategory);

  return (
    <div className="fluid-container py-6 sm:py-10 lg:py-14 space-y-8">
      <div className="flex items-center justify-between gap-3">
        <BackButton fallback="/" />
        <button
          type="button"
          onClick={() => setShowDropZone((v) => !v)}
          className="pill-filter"
          aria-expanded={showDropZone}
        >
          <span>{showDropZone ? 'Hide file drop' : 'Drop a file to match'}</span>
        </button>
      </div>

      {/* Editorial "Browse" Header + Minimal Underline Search Input */}
      <div data-hero-item className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-2">
        <div className="space-y-2 max-w-2xl">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
            Library / {activeCategoryMeta ? activeCategoryMeta.shortLabel : 'Directory'}
          </div>
          <h1 className="fluid-page-title font-semibold text-ink">
            {activeCategoryMeta ? activeCategoryMeta.label : 'Browse'}
          </h1>
          <p className="text-xs sm:text-sm text-ink-3 leading-relaxed">
            {activeCategoryMeta
              ? activeCategoryMeta.description
              : `${TOOLS_REGISTRY.length} tools indexed by task, format, and execution boundary.`}
          </p>
        </div>

        {/* Underline-only Editorial Search */}
        <div className="relative w-full lg:max-w-sm shrink-0">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-ink-subtle absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, formats, tasks…"
            aria-label="Search tools"
            className="input-underline pl-7 pr-8 py-2.5 text-sm placeholder:text-ink-subtle min-h-[44px]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search query"
              className="absolute right-0 top-1/2 -translate-y-1/2 p-1.5 text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {showDropZone && (
        <div data-reveal>
          <UniversalFileDrop compact />
        </div>
      )}

      {/* Single-Row Scrollable Rounded-Full Filter Pills */}
      <div className="space-y-4">
        <div
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1"
          role="group"
          aria-label="Filter by category"
        >
          <button
            type="button"
            onClick={() => handleCategoryChange('all')}
            aria-pressed={selectedCategory === 'all'}
            className="pill-filter"
          >
            <span>All</span>
            <span className="font-mono text-[10px] opacity-70 tabular-nums">
              {TOOLS_REGISTRY.length}
            </span>
          </button>
          {TOOL_CATEGORIES.map((cat) => {
            const count = TOOLS_REGISTRY.filter((t) => t.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                aria-pressed={selectedCategory === cat.id}
                className="pill-filter"
              >
                <span>{cat.shortLabel}</span>
                <span className="font-mono text-[10px] opacity-70 tabular-nums">{count}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setPinnedOnly((v) => !v)}
            aria-pressed={pinnedOnly}
            className="pill-filter"
          >
            <Bookmark className="w-3 h-3" />
            <span>Pinned</span>
            <span className="font-mono text-[10px] opacity-70 tabular-nums">
              {pinnedIds.length}
            </span>
          </button>
        </div>

        {/* Hairline Meta Row: Count + Mode Toggle + Reset */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 border-y border-hairline">
          <div className="flex flex-wrap items-center gap-3">
            <span
              aria-live="polite"
              aria-atomic="true"
              className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-muted tabular-nums"
            >
              {filteredTools.length} results
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs text-accent-ink hover:underline cursor-pointer font-medium"
              >
                Reset filters
              </button>
            )}
          </div>

          <SegmentedControl
            ariaLabel="Filter by execution boundary"
            value={executionFilter}
            onChange={setExecutionFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'client', label: `On-Device (${CLIENT_TOOLS_COUNT})` },
              { value: 'stateless-proxy', label: `Live (${PROXY_TOOLS_COUNT})` },
            ]}
          />
        </div>
      </div>

      {/* Pinned Favorites Strip */}
      {pinnedTools.length > 0 && !pinnedOnly && (
        <section
          aria-label="Pinned favorite tools"
          className="flex flex-wrap items-center justify-between gap-3 rounded border border-hairline bg-surface-inset px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
              <Bookmark className="w-3 h-3 text-accent-ink" />
              Pinned ({pinnedTools.length})
            </span>
            {pinnedTools.map((tool) => (
              <a
                key={tool.id}
                href={`/tools/${tool.id}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(`/tools/${tool.id}`);
                }}
                className="pill-filter !min-h-[32px] !py-1 !px-3 !text-[11px]"
              >
                {tool.shortName}
              </a>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              clearPins();
              toast.success('Cleared local pinned tools');
            }}
            className="text-[11px] font-mono text-ink-muted hover:text-ink cursor-pointer"
          >
            Clear
          </button>
        </section>
      )}

      {/* Results Grid — Razor-Sharp 1 / 2 / 3 / 4 Columns */}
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
              className="btn-editorial-primary"
            >
              Show all tools
            </button>
          }
        />
      ) : (
        <div
          key={`${selectedCategory}-${executionFilter}-${pinnedOnly}`}
          data-stagger
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4"
        >
          {filteredTools.map((tool) => {
            const category = getCategoryById(tool.category);
            const pinned = isPinned(tool.id);
            return (
              <div
                key={tool.id}
                data-stagger-item
                className="card-editorial relative p-5 flex flex-col justify-between gap-5 group min-w-0"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted truncate">
                      {category?.shortLabel}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <StatusBadge tone={tool.executionMode === 'client' ? 'safe' : 'info'}>
                        {tool.executionMode === 'client' ? 'On-Device' : 'Live'}
                      </StatusBadge>
                      <button
                        type="button"
                        onClick={(e) => handleShareTool(e, tool)}
                        aria-label={`Share direct link for ${tool.name}`}
                        title="Copy direct link"
                        className="inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-raised p-1.5 transition-colors cursor-pointer min-w-[32px] min-h-[32px]"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleTogglePin(e, tool.id, tool.shortName)}
                        aria-pressed={pinned}
                        aria-label={pinned ? `Unpin ${tool.name}` : `Pin ${tool.name} locally`}
                        title={pinned ? 'Unpin favorite' : 'Pin locally'}
                        className={cn(
                          'inline-flex items-center justify-center rounded-full p-1.5 transition-colors cursor-pointer min-w-[32px] min-h-[32px]',
                          pinned
                            ? 'text-accent-ink bg-accent-soft'
                            : 'text-ink-muted hover:text-ink hover:bg-surface-raised'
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
                    className="block space-y-1.5 focus:outline-none rounded"
                  >
                    <h2 className="text-[15px] font-semibold text-ink group-hover:text-accent-ink transition-colors leading-snug">
                      {tool.name}
                    </h2>
                    <p className="font-mono text-[11px] text-ink-subtle truncate">
                      {tool.technicalTerm}
                    </p>
                    <p className="text-xs text-ink-muted leading-relaxed line-clamp-2 pt-1">
                      {tool.description}
                    </p>
                  </a>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3.5 border-t border-hairline">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle truncate">
                    {tool.tags.slice(0, 2).join(' · ')}
                  </span>
                  <a
                    href={`/tools/${tool.id}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate(`/tools/${tool.id}`);
                    }}
                    className="inline-flex items-center gap-0.5 text-xs text-ink font-semibold shrink-0 group-hover:text-accent-ink transition-colors"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="w-3.5 h-3.5 arrow-diag" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

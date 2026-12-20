import React, { Suspense, useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, ChevronRight, Share2, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { navigate } from '../utils/router';
import {
  TOOLS_REGISTRY,
  getCategoryById,
  getToolById,
  getToolsByCategory,
} from '../data/toolsRegistry';
import { usePinnedTools } from '../hooks/usePinnedTools';
import { SkeletonBlock, StatusBadge } from '../components/ui/WorkbenchUI';
import { cn } from '../utils/cn';
import { NotFoundPage } from './StatusPages';

interface ToolWorkspacePageProps {
  toolId: string;
  onBack: (fallback?: string) => void;
}

const ToolLoadingFallback: React.FC = () => (
  <div role="status" aria-live="polite" className="space-y-4">
    <span className="sr-only">Loading tool workspace…</span>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <SkeletonBlock className="h-16" />
      <SkeletonBlock className="h-16" />
      <SkeletonBlock className="h-16" />
    </div>
    <SkeletonBlock className="h-44" />
  </div>
);

export const ToolWorkspacePage: React.FC<ToolWorkspacePageProps> = ({ toolId, onBack }) => {
  const toolIndex = TOOLS_REGISTRY.findIndex((t) => t.id === toolId);
  const tool = toolIndex >= 0 ? TOOLS_REGISTRY[toolIndex] : getToolById(toolId);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { isPinned, togglePin } = usePinnedTools();

  useEffect(() => {
    // Move focus to the workspace heading on route change for keyboard & screen-reader clarity
    headingRef.current?.focus();
  }, [toolId]);

  if (!tool) {
    return (
      <NotFoundPage
        path={`/tools/${toolId}`}
        message={`No tool registered with identifier "${toolId}". Choose a utility from the directory below.`}
      />
    );
  }

  const category = getCategoryById(tool.category);
  const relatedTools = getToolsByCategory(tool.category).filter((t) => t.id !== tool.id);
  const prevTool = toolIndex > 0 ? TOOLS_REGISTRY[toolIndex - 1] : null;
  const nextTool = toolIndex < TOOLS_REGISTRY.length - 1 ? TOOLS_REGISTRY[toolIndex + 1] : null;
  const ToolComponent = tool.component;
  const pinned = isPinned(tool.id);

  const handleShareTool = async () => {
    const url = window.location.href;
    if (navigator.share && /mobile|android|iphone|ipad/i.test(navigator.userAgent)) {
      try {
        await navigator.share({
          title: `${tool.name} | Credentia`,
          text: `${tool.name} (${tool.technicalTerm}) - ${tool.description}`,
          url,
        });
        return;
      } catch {
        // user cancel
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Copied direct link for ${tool.shortName}`);
    } catch {
      toast.error('Could not copy link to clipboard');
    }
  };

  return (
    <div className="fluid-container py-6 sm:py-8 lg:py-10 space-y-6">
      {/* Breadcrumb & Back bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="hover:text-ink transition-colors cursor-pointer"
          >
            Home
          </button>
          <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 text-ink-subtle" />
          <button
            type="button"
            onClick={() => navigate('/tools')}
            className="hover:text-ink transition-colors cursor-pointer"
          >
            Tools
          </button>
          {category && (
            <>
              <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 text-ink-subtle" />
              <button
                type="button"
                onClick={() => navigate(`/categories/${category.id}`)}
                className="hover:text-ink transition-colors cursor-pointer"
              >
                {category.label}
              </button>
            </>
          )}
          <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 text-ink-subtle" />
          <span aria-current="page" className="text-ink-2 font-medium">
            {tool.shortName}
          </span>
        </nav>

        <button
          type="button"
          onClick={() => onBack('/tools')}
          className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink-3 hover:text-ink transition-colors cursor-pointer min-h-[36px]"
        >
          <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
      </div>

      {/* Main Split Workspace Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Primary Tool Area */}
        <div className="xl:col-span-9 space-y-6 min-w-0">
          {/* Tool Header */}
          <div className="rounded-lg border border-hairline bg-surface p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1
                    ref={headingRef}
                    tabIndex={-1}
                    className="text-xl sm:text-2xl font-semibold tracking-tight text-ink focus:outline-none"
                  >
                    {tool.name}
                  </h1>
                  <StatusBadge tone={tool.executionMode === 'client' ? 'safe' : 'info'}>
                    {tool.executionMode === 'client' ? 'In-Browser' : 'Stateless Proxy'}
                  </StatusBadge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 font-mono text-[11px] text-accent-ink bg-accent-soft/40 border border-accent-border/40 px-2.5 py-1 rounded">
                    <span className="font-medium">{tool.technicalTerm}</span>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-ink-3 leading-relaxed">
                  {tool.description}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleShareTool}
                  aria-label={`Share ${tool.name}`}
                  title="Share or copy direct tool link"
                  className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset text-ink-3 hover:text-ink hover:border-strong px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[36px]"
                >
                  <Share2 aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const added = togglePin(tool.id);
                    toast.success(added ? `Pinned ${tool.shortName} locally` : `Unpinned ${tool.shortName}`);
                  }}
                  aria-pressed={pinned}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0 min-h-[36px]',
                    pinned
                      ? 'border-accent-border bg-accent-soft text-accent-ink'
                      : 'border-hairline bg-surface-inset text-ink-3 hover:text-ink hover:border-strong'
                  )}
                >
                  <Bookmark aria-hidden="true" className={cn('w-3.5 h-3.5', pinned && 'fill-current')} />
                  <span>{pinned ? 'Pinned' : 'Pin'}</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <p className="text-ink-muted">{tool.usageNote}</p>
              <div className="flex flex-wrap gap-1.5 shrink-0">
                {tool.standards.map((std) => (
                  <span
                    key={std}
                    className="rounded border border-hairline bg-surface-inset px-2 py-0.5 font-mono text-[10px] text-ink-muted"
                  >
                    {std}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Workbench Panel (Lazy-loaded via Suspense) */}
          <section
            aria-label={`${tool.name} workspace`}
            className="rounded-lg border border-hairline bg-surface p-4 sm:p-6 min-w-0 overflow-hidden"
          >
            <Suspense fallback={<ToolLoadingFallback />}>
              <ToolComponent />
            </Suspense>
          </section>

          {/* Previous / Next Navigation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {prevTool ? (
              <button
                type="button"
                onClick={() => navigate(`/tools/${prevTool.id}`)}
                className="text-left rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-4 transition-colors cursor-pointer space-y-1"
              >
                <div className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                  <ArrowLeft aria-hidden="true" className="w-3 h-3" /> Previous
                </div>
                <div className="text-xs font-semibold text-ink truncate">{prevTool.name}</div>
              </button>
            ) : (
              <div />
            )}

            {nextTool && (
              <button
                type="button"
                onClick={() => navigate(`/tools/${nextTool.id}`)}
                className="text-left sm:text-right rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-4 transition-colors cursor-pointer space-y-1"
              >
                <div className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                  Next <ArrowRight aria-hidden="true" className="w-3 h-3" />
                </div>
                <div className="text-xs font-semibold text-ink truncate">{nextTool.name}</div>
              </button>
            )}
          </div>
        </div>

        {/* Supporting Rail (Desktop) */}
        <aside className="xl:col-span-3 space-y-4">
          <div className="rounded-lg border border-hairline bg-surface p-4 space-y-3">
            <h2 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              Execution Boundary
            </h2>
            <p className="text-xs text-ink-3 leading-relaxed">
              {tool.executionMode === 'client'
                ? 'This tool runs exclusively inside your browser tab using native APIs. No input payload is sent to Credentia servers.'
                : 'This tool routes your request through a hardened stateless proxy solely to bypass browser CORS restrictions. Responses are returned directly with no storage.'}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate(`/docs/tools/${tool.id}`)}
                className="text-xs font-medium text-accent-ink hover:underline cursor-pointer"
              >
                Tool guide →
              </button>
              <button
                type="button"
                onClick={() => navigate('/security')}
                className="text-xs font-medium text-ink-3 hover:text-ink cursor-pointer"
              >
                Security policy →
              </button>
            </div>
          </div>

          {relatedTools.length > 0 && (
            <div className="rounded-lg border border-hairline bg-surface p-4 space-y-3">
              <h2 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                More in {category?.shortLabel}
              </h2>
              <div className="space-y-1">
                {relatedTools.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => navigate(`/tools/${rel.id}`)}
                    className="w-full text-left flex items-center justify-between gap-2 rounded-md border border-transparent hover:border-hairline hover:bg-surface-raised px-2.5 py-2 transition-colors cursor-pointer group"
                  >
                    <span className="text-xs font-medium text-ink-2 group-hover:text-ink truncate">
                      {rel.shortName}
                    </span>
                    <ArrowRight aria-hidden="true" className="w-3 h-3 text-ink-subtle group-hover:text-accent-ink shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-2">
            <h2 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              Tags
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {tool.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-muted"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

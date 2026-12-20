import React from 'react';
import { ArrowRight, Bookmark, ChevronRight } from 'lucide-react';
import { navigate } from '../utils/router';
import { TOOL_CATEGORIES, TOOLS_REGISTRY, getCategoryById, getToolsByCategory } from '../data/toolsRegistry';
import { usePinnedTools } from '../hooks/usePinnedTools';
import { UniversalFileDrop } from '../components/ui/UniversalFileDrop';
import { StatusBadge } from '../components/ui/WorkbenchUI';

export const HomePage: React.FC = () => {
  const featuredTools = TOOLS_REGISTRY.filter((t) => t.featured);
  const { pinnedIds } = usePinnedTools();
  const pinnedTools = TOOLS_REGISTRY.filter((t) => pinnedIds.includes(t.id));
  const clientCount = TOOLS_REGISTRY.filter((t) => t.executionMode === 'client').length;
  const proxyCount = TOOLS_REGISTRY.filter((t) => t.executionMode === 'stateless-proxy').length;

  return (
    <div>
      {/* Full-Viewport Dynamic Hero with Drop Anything Experience */}
      <section className="border-b border-hairline bg-workbench-grid min-h-[calc(100dvh-4rem)] flex items-center">
        <div className="mx-auto w-full max-w-[1440px] 3xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-14">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 sm:gap-8 xl:gap-12 items-center">
            <div className="xl:col-span-6 space-y-4 sm:space-y-5">
              <div className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-accent-ink">
                Security, Developer &amp; File Workbench
              </div>

              <h1 className="text-[26px] sm:text-4xl lg:text-[44px] font-semibold tracking-tight text-ink leading-[1.1]">
                Drop a file, pick a tool, finish the job privately.
              </h1>

              <p className="text-[13px] sm:text-base text-ink-3 leading-relaxed max-w-xl">
                {TOOLS_REGISTRY.length} everyday file, media, text, developer, and security utilities in one clean workspace. {clientCount} run completely in your browser with zero uploads; {proxyCount} optional checks inspect live headers and DNS statelessly.
              </p>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={() => navigate('/tools')}
                  className="inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs sm:text-sm px-3.5 sm:px-5 py-2.5 transition-colors cursor-pointer min-h-[44px]"
                >
                  <span>Browse {TOOLS_REGISTRY.length} tools</span>
                  <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/docs/getting-started')}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-strong bg-surface hover:bg-surface-raised text-ink font-medium text-xs sm:text-sm px-3.5 sm:px-5 py-2.5 transition-colors cursor-pointer min-h-[44px]"
                >
                  <span>Getting started</span>
                </button>
              </div>

              {/* Three factual pillars — always crisp 3-column horizontal strip */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-5 pt-3.5 sm:pt-5 border-t border-hairline">
                <div>
                  <div className="font-mono text-base sm:text-lg font-semibold text-ink tabular-nums">
                    {clientCount} / {TOOLS_REGISTRY.length}
                  </div>
                  <div className="text-[11px] sm:text-xs text-ink-muted mt-0.5 leading-snug">
                    Run on your device
                  </div>
                </div>
                <div>
                  <div className="font-mono text-base sm:text-lg font-semibold text-ink tabular-nums">
                    {proxyCount} Routes
                  </div>
                  <div className="text-[11px] sm:text-xs text-ink-muted mt-0.5 leading-snug">
                    Live web &amp; DNS checks
                  </div>
                </div>
                <div>
                  <div className="font-mono text-base sm:text-lg font-semibold text-ink">
                    0 Uploads
                  </div>
                  <div className="text-[11px] sm:text-xs text-ink-muted mt-0.5 leading-snug">
                    Stays in browser RAM
                  </div>
                </div>
              </div>
            </div>

            <div className="xl:col-span-6 min-w-0">
              <UniversalFileDrop />
            </div>
          </div>
        </div>
      </section>

      {/* Optional Local Pinned Tools Strip */}
      {pinnedTools.length > 0 && (
        <section
          aria-label="Pinned tools"
          className="border-b border-hairline bg-surface-inset"
        >
          <div className="mx-auto w-full max-w-[1440px] 3xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted shrink-0">
              <Bookmark aria-hidden="true" className="w-3.5 h-3.5 text-accent-ink" />
              Pinned:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {pinnedTools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => navigate(`/tools/${tool.id}`)}
                  className="inline-flex items-center rounded-md border border-strong bg-surface hover:border-accent-border hover:bg-surface-raised px-3 py-1.5 text-xs text-ink transition-colors cursor-pointer min-h-[38px]"
                >
                  <span>{tool.shortName}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Categories Grid */}
      <section className="border-b border-hairline">
        <div className="mx-auto w-full max-w-[1440px] 3xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                Explore by Task
              </span>
              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                Six clear tool categories
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/tools')}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-ink cursor-pointer self-start sm:self-auto"
            >
              <span>View all {TOOLS_REGISTRY.length} tools</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {TOOL_CATEGORIES.map((category) => {
              const items = getToolsByCategory(category.id);
              return (
                <a
                  key={category.id}
                  href={`/categories/${category.id}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate(`/categories/${category.id}`);
                  }}
                  className="text-left rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors flex flex-col justify-between gap-4 group"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
                        {category.label}
                      </h3>
                      <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                        {items.length}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {category.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-hairline text-[11px] font-mono text-ink-muted">
                    <span className="truncate">{items.map((i) => i.shortName).slice(0, 2).join(' · ')}</span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 text-ink-subtle group-hover:text-accent-ink transition-colors" />
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* Featured Tools */}
      <section className="border-b border-hairline bg-surface-inset/70">
        <div className="mx-auto w-full max-w-[1440px] 3xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-8">
          <div className="space-y-1.5">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
              Popular Tools
            </span>
            <h2 className="text-2xl font-semibold tracking-tight text-ink">
              Quick-start everyday &amp; security workflows
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 3xl:grid-cols-4 gap-4">
            {featuredTools.map((tool) => {
              const cat = getCategoryById(tool.category);
              return (
                <a
                  key={tool.id}
                  href={`/tools/${tool.id}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate(`/tools/${tool.id}`);
                  }}
                  className="text-left rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors flex flex-col justify-between gap-4 group"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted truncate">
                        {cat?.shortLabel}
                      </span>
                      <StatusBadge tone={tool.executionMode === 'client' ? 'safe' : 'info'}>
                        {tool.executionMode === 'client' ? 'On-Device' : 'Live Check'}
                      </StatusBadge>
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
                        {tool.name}
                      </h3>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {tool.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-hairline text-[11px] font-mono text-ink-muted">
                    <span>{tool.standards[0] || tool.tags[0]}</span>
                    <span className="inline-flex items-center gap-1 text-ink-3 group-hover:text-accent-ink">
                      Open <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* Honest Privacy Summary (Architecture page removed) */}
      <section>
        <div className="mx-auto w-full max-w-[1440px] 3xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="rounded-lg border border-hairline bg-surface p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                Clear Privacy Boundaries
              </div>
              <h2 className="text-xl sm:text-2xl font-semibold text-ink">
                Know exactly what stays on your device.
              </h2>
              <p className="text-xs sm:text-sm text-ink-3 leading-relaxed">
                Every tool clearly states whether it runs in your browser or sends a single request to inspect public website headers or DNS records. Dropped files, images, PDFs, ZIPs, audio clips, and pasted text stay inside browser memory and are never uploaded.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/security')}
                className="rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-4 py-2.5 transition-colors cursor-pointer min-h-[42px]"
              >
                Security Practices
              </button>
              <button
                type="button"
                onClick={() => navigate('/privacy')}
                className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 transition-colors cursor-pointer min-h-[42px]"
              >
                Privacy Policy
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

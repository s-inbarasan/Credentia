import React from 'react';
import { ArrowRight, Bookmark, ChevronRight, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { navigate } from '../utils/router';
import { TOOL_CATEGORIES, TOOLS_REGISTRY, ToolDefinition, getCategoryById, getToolsByCategory } from '../data/toolsRegistry';
import { usePinnedTools } from '../hooks/usePinnedTools';
import { UniversalFileDrop } from '../components/ui/UniversalFileDrop';
import { StatusBadge } from '../components/ui/WorkbenchUI';
import { ClientBrandMark } from '../components/integrations/ClientBrandMark';
import { ArsenalLogo } from '../components/arsenal/ArsenalLogo';
import {
  HOME_FEATURED_ARSENAL,
  HOME_FEATURED_MCP_CLIENTS,
  TOTAL_ARSENAL_COLLECTIONS,
  TOTAL_ARSENAL_PROJECTS,
  TOTAL_MCP_CLIENTS,
} from '../data/homeHighlights';
import mcpManifest from '../data/mcpManifest.generated.json';

export const HomePage: React.FC = () => {
  const featuredTools = TOOLS_REGISTRY.filter((t) => t.featured);
  const { pinnedIds } = usePinnedTools();
  const pinnedTools = TOOLS_REGISTRY.filter((t) => pinnedIds.includes(t.id));
  const clientCount = TOOLS_REGISTRY.filter((t) => t.executionMode === 'client').length;
  const proxyCount = TOOLS_REGISTRY.filter((t) => t.executionMode === 'stateless-proxy').length;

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
    <div>
      {/* Dynamic Hero with Drop Anything Experience (orientation-aware for portrait/landscape tablets) */}
      <section className="border-b border-hairline bg-workbench-grid hero-viewport">
        <div className="fluid-container py-4 sm:py-6 lg:py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 xl:gap-12 items-center">
            <div className="lg:col-span-6 space-y-4 sm:space-y-5 min-w-0">
              <div className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-accent-ink">
                Security, Developer &amp; File Workbench
              </div>

              <h1 className="fluid-hero-title font-semibold text-ink">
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

            <div className="lg:col-span-6 min-w-0">
              <UniversalFileDrop />
            </div>
          </div>
        </div>
      </section>

      {/* Optional Local Pinned Tools Strip */}
      {pinnedTools.length > 0 && (
        <section aria-label="Pinned tools" className="border-b border-hairline bg-surface-inset">
          <div className="fluid-container py-4 flex flex-wrap items-center gap-3">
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
        <div className="fluid-container py-12 lg:py-16 space-y-8">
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
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-ink cursor-pointer self-start sm:self-auto min-h-[38px]"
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
                  className="text-left rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors flex flex-col justify-between gap-4 group min-w-0"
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
        <div className="fluid-container py-12 lg:py-16 space-y-8">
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
                  className="text-left rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors flex flex-col justify-between gap-4 group min-w-0"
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
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors leading-snug">
                        {tool.name}
                      </h3>
                      <div className="inline-flex items-center gap-1 font-mono text-[11px] text-accent-ink bg-accent-soft/40 border border-accent-border/40 px-2 py-0.5 rounded truncate max-w-full">
                        <span className="truncate">{tool.technicalTerm}</span>
                      </div>
                      <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
                        {tool.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-hairline text-[11px] font-mono text-ink-muted gap-2">
                    <span className="truncate max-w-[120px]">{tool.standards[0] || tool.tags[0]}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleShareTool(e, tool)}
                        className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-ink transition-colors cursor-pointer px-1.5 py-0.5 rounded hover:bg-surface-raised border border-transparent hover:border-hairline"
                        title="Copy direct tool link"
                      >
                        <Link2 className="w-3 h-3 text-ink-subtle" />
                        <span>Share</span>
                      </button>
                      <span className="inline-flex items-center gap-1 text-ink-3 group-hover:text-accent-ink font-sans text-xs font-medium">
                        Open <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* AI Agent & MCP Integrations Section */}
      <section className="border-b border-hairline">
        <div className="fluid-container py-12 lg:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
                AI Agent &amp; MCP Ecosystem
              </span>
              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                Run Credentia inside your AI coding tools
              </h2>
              <p className="text-xs sm:text-sm text-ink-3 leading-relaxed">
                One local zero-dependency MCP server exposes {mcpManifest.totalMcpTools} tools across 8 namespaces over STDIO by default—plus opt-in authenticated Streamable HTTP.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/integrations')}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-4 py-2.5 cursor-pointer min-h-[42px]"
              >
                <span>All {TOTAL_MCP_CLIENTS} integrations</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/integrations/mcp')}
                className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised text-ink text-xs font-medium px-3.5 py-2.5 cursor-pointer min-h-[42px]"
              >
                <span>MCP overview</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {HOME_FEATURED_MCP_CLIENTS.map((client) => (
              <a
                key={client.id}
                href={`/integrations/clients/${client.id}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(`/integrations/clients/${client.id}`);
                }}
                className="rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-4 transition-colors flex flex-col justify-between gap-3 group min-w-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ClientBrandMark clientId={client.id} monogram={client.monogram} size="sm" />
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-ink group-hover:text-accent-ink truncate">
                        {client.name}
                      </h3>
                      <div className="font-mono text-[10px] text-ink-muted truncate">
                        {client.configFormat.toUpperCase()} · {client.transports.includes('streamable-http') ? 'STDIO / HTTP' : 'STDIO'}
                      </div>
                    </div>
                  </div>
                  <StatusBadge tone={client.status === 'verified' ? 'safe' : 'info'}>
                    {client.status === 'verified' ? 'Verified' : 'Supported'}
                  </StatusBadge>
                </div>
                <p className="text-[11px] text-ink-muted leading-relaxed line-clamp-2">
                  {client.description}
                </p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* 2027 Open-Source Security Arsenal Section */}
      <section className="border-b border-hairline">
        <div className="fluid-container py-12 lg:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
                Open-Source Security Arsenal · 2027
              </span>
              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                Curated, real-execution security tooling
              </h2>
              <p className="text-xs sm:text-sm text-ink-3 leading-relaxed">
                {TOTAL_ARSENAL_PROJECTS} verified open-source projects across {TOTAL_ARSENAL_COLLECTIONS} collections—including OSINT &amp; Social Media Intelligence (with Osintgram Base mode, GPL-3.0), vulnerability assessment, DFIR, cloud/eBPF, and SBOM research.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => navigate('/arsenal')}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-4 py-2.5 cursor-pointer min-h-[42px]"
              >
                <span>Explore {TOTAL_ARSENAL_PROJECTS} projects</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/engine')}
                className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised text-ink text-xs font-medium px-3.5 py-2.5 cursor-pointer min-h-[42px]"
              >
                <span>Local Engine</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {HOME_FEATURED_ARSENAL.map((tool) => (
              <a
                key={tool.slug}
                href={`/arsenal/${tool.slug}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(`/arsenal/${tool.slug}`);
                }}
                className="rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-4 transition-colors flex flex-col justify-between gap-3 group min-w-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ArsenalLogo tool={tool} size="sm" />
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-ink group-hover:text-accent-ink truncate">
                        {tool.name}
                      </h3>
                      <div className="font-mono text-[10px] text-ink-muted truncate">
                        {tool.license} · {tool.techStack[0]}
                      </div>
                    </div>
                  </div>
                  {tool.emerging2027 && (
                    <StatusBadge tone="danger">2027</StatusBadge>
                  )}
                </div>
                <p className="text-[11px] text-ink-muted leading-relaxed line-clamp-2">
                  {tool.primaryCapability}
                </p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Honest Privacy Summary */}
      <section>
        <div className="fluid-container py-12 lg:py-16">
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

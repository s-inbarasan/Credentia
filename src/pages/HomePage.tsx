import React, { Suspense, lazy } from 'react';
import { ArrowUpRight, Bookmark } from 'lucide-react';
import { toast } from 'sonner';
import { navigate } from '../utils/router';
import {
  TOOL_CATEGORIES,
  TOOLS_REGISTRY,
  ToolDefinition,
  getToolsByCategory,
} from '../data/toolsRegistry';
import { usePinnedTools } from '../hooks/usePinnedTools';
import { UniversalFileDrop } from '../components/ui/UniversalFileDrop';
import { EssentialsCarousel } from '../components/home/EssentialsCarousel';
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

import type { ShowcaseKind } from '../components/home/showcase/types';

const ShowcaseScene = lazy(() =>
  import('../components/home/showcase/ShowcaseScene').then((m) => ({
    default: m.ShowcaseScene,
  }))
);

interface ShowcaseRow {
  index: string;
  kicker: string;
  title: string;
  body: string;
  kind: ShowcaseKind;
  sceneLabel: string;
  ctaLabel: string;
  ctaHref: string;
  secondaryLabel: string;
  secondaryHref: string;
  reverse?: boolean;
}

const SHOWCASE_ROWS: ShowcaseRow[] = [
  {
    index: '01',
    kicker: 'Files & Media',
    title: 'Inspect, convert, and clean media right inside your browser.',
    body: 'Resize images, strip camera metadata, render RGB or monochrome ASCII video, convert formats, and preview audio, PDFs, or archives instantly with zero server uploads.',
    kind: 'media',
    sceneLabel: 'Interactive 3D anatomical human eye with radial iris fibers representing local media and file inspection',
    ctaLabel: 'Explore media tools',
    ctaHref: '/categories/media',
    secondaryLabel: 'All file tools',
    secondaryHref: '/categories/files',
  },
  {
    index: '02',
    kicker: 'Web & Code',
    title: 'Fast diagnostics for headers, DNS, tokens, and source bundles.',
    body: 'Audit live HTTP headers, DNS/TLS records, JWTs, certificates, regexes, CORS policies, and front-end code bundles from a single distraction-free interface.',
    kind: 'network',
    sceneLabel: 'Interactive 3D precision magnifying glass scanning diagnostic matrix rows representing web, DNS, and code inspection',
    ctaLabel: 'Developer tools',
    ctaHref: '/categories/dev',
    secondaryLabel: 'Network & web',
    secondaryHref: '/categories/network',
    reverse: true,
  },
  {
    index: '03',
    kicker: 'Local Engine & MCP',
    title: 'Extend browser tools with your own machine and coding agents.',
    body: `Connect the optional loopback engine for ${TOTAL_ARSENAL_PROJECTS} open-source utilities, or expose ${mcpManifest.totalMcpTools} tools over STDIO to ${TOTAL_MCP_CLIENTS} AI coding assistants without any database or cloud account.`,
    kind: 'engine',
    sceneLabel: 'Interactive 3D sculpted human brain with pulsing synaptic arcs representing the Local Engine and MCP coding agents',
    ctaLabel: 'Open Local Engine',
    ctaHref: '/engine',
    secondaryLabel: 'MCP integrations',
    secondaryHref: '/integrations',
  },
];

export const HomePage: React.FC = () => {
  // Keep Popular utilities tight and balanced: 6 curated tools (2 neat rows on desktop)
  const featuredTools = TOOLS_REGISTRY.filter((t) => t.featured).slice(0, 6);
  const { pinnedIds } = usePinnedTools();
  const pinnedTools = TOOLS_REGISTRY.filter((t) => pinnedIds.includes(t.id));
  const clientCount = TOOLS_REGISTRY.filter((t) => t.executionMode === 'client').length;
  const proxyCount = TOOLS_REGISTRY.filter((t) => t.executionMode === 'stateless-proxy').length;

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(href);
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
      {/* Dynamic Full-Viewport Hero with Docked Crimson Privacy Band */}
      <section className="hero-viewport bg-canvas bg-workbench-grid border-b border-black/15 overflow-x-clip">
        <div className="flex-1 flex items-center">
          <div className="fluid-container landscape-hero-pad py-4 sm:py-7 lg:py-9 xl:py-11 w-full">
            <div className="grid grid-cols-1 lg:grid-cols-12 landscape-hero-grid gap-5 sm:gap-7 lg:gap-10 xl:gap-14 lg:items-stretch lg:min-h-[clamp(480px,calc(100dvh-13.5rem),740px)]">
              <div className="lg:col-span-6 landscape-hero-left flex flex-col justify-between gap-4 sm:gap-6 lg:gap-8 min-w-0 lg:py-1">
                <div
                  data-hero-item
                  className="flex items-center gap-2.5 sm:gap-3 font-mono text-[10px] sm:text-xs lg:text-[13px] uppercase tracking-[0.16em] text-ink-muted lg:pt-2"
                >
                  <span className="inline-block w-6 sm:w-7 lg:w-9 h-px bg-accent shrink-0" aria-hidden="true" />
                  <span>Security &amp; File Workbench</span>
                </div>

                <div className="landscape-hero-copy space-y-3.5 sm:space-y-5 lg:space-y-7 xl:space-y-8 my-auto">
                  <h1
                    data-hero-item
                    className="fluid-hero-title landscape-hero-title font-semibold text-ink"
                  >
                    Drop a file.
                    <br />
                    Finish it privately.
                  </h1>

                  <p
                    data-hero-item
                    className="landscape-hero-body text-[13px] sm:text-base lg:text-[1.1rem] xl:text-[1.22rem] text-ink-3 leading-[1.52] sm:leading-[1.6] max-w-2xl"
                  >
                    {TOOLS_REGISTRY.length} everyday file, media, developer, and network tools in one clean workspace.{' '}
                    <strong className="font-semibold text-ink">{clientCount}</strong> run entirely on your device;{' '}
                    <strong className="font-semibold text-ink">{proxyCount}</strong> optional stateless helpers check live web and DNS records.
                  </p>

                  <div
                    data-hero-item
                    className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3.5 pt-0.5 sm:pt-1"
                  >
                    <button
                      type="button"
                      onClick={() => navigate('/tools')}
                      className="btn-editorial-accent landscape-hero-cta !px-2.5 sm:!px-5 lg:!px-7 !gap-1.5 sm:!gap-2 !min-h-[44px] sm:!min-h-[46px] lg:!min-h-[52px] !text-[12px] sm:!text-sm lg:!text-[15px] w-full sm:w-auto shrink-0"
                    >
                      <span>Browse {TOOLS_REGISTRY.length} tools</span>
                      <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-[18px] lg:h-[18px] arrow-diag shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/docs/getting-started')}
                      className="btn-editorial-outline landscape-hero-cta !px-2.5 sm:!px-5 lg:!px-7 !gap-1.5 sm:!gap-2 !min-h-[44px] sm:!min-h-[46px] lg:!min-h-[52px] !text-[12px] sm:!text-sm lg:!text-[15px] w-full sm:w-auto shrink-0"
                    >
                      <span>Getting started</span>
                      <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-[18px] lg:h-[18px] arrow-diag shrink-0 text-ink-muted" />
                    </button>
                  </div>
                </div>

                <div
                  data-hero-item
                  className="landscape-hero-stats grid grid-cols-3 gap-3 sm:gap-8 lg:gap-10 pt-3.5 sm:pt-5 lg:pt-7 border-t border-hairline"
                >
                  <div>
                    <div className="landscape-hero-stat-num text-xl sm:text-3xl lg:text-[2.35rem] xl:text-[2.7rem] leading-none font-semibold tracking-tight text-ink tabular-nums">
                      {clientCount}
                      <span className="text-ink-muted text-xs sm:text-sm lg:text-lg font-normal">/{TOOLS_REGISTRY.length}</span>
                    </div>
                    <div className="font-mono text-[9.5px] sm:text-[10px] lg:text-[11px] uppercase tracking-[0.12em] sm:tracking-[0.14em] text-ink-muted mt-1 sm:mt-1.5">
                      On-device
                    </div>
                  </div>
                  <div>
                    <div className="landscape-hero-stat-num text-xl sm:text-3xl lg:text-[2.35rem] xl:text-[2.7rem] leading-none font-semibold tracking-tight text-ink tabular-nums">
                      {TOTAL_ARSENAL_PROJECTS}
                    </div>
                    <div className="font-mono text-[9.5px] sm:text-[10px] lg:text-[11px] uppercase tracking-[0.12em] sm:tracking-[0.14em] text-ink-muted mt-1 sm:mt-1.5">
                      Arsenal
                    </div>
                  </div>
                  <div>
                    <div className="landscape-hero-stat-num text-xl sm:text-3xl lg:text-[2.35rem] xl:text-[2.7rem] leading-none font-semibold tracking-tight text-ink tabular-nums">
                      0
                    </div>
                    <div className="font-mono text-[9.5px] sm:text-[10px] lg:text-[11px] uppercase tracking-[0.12em] sm:tracking-[0.14em] text-ink-muted mt-1 sm:mt-1.5">
                      Uploads
                    </div>
                  </div>
                </div>
              </div>

              <div data-hero-item className="lg:col-span-6 min-w-0 flex flex-col">
                <UniversalFileDrop className="flex-1" />
              </div>
            </div>
          </div>
        </div>

        {/* Structural Crimson Accent Band — pinned flush to the bottom of the hero */}
        <div className="band-accent w-full shrink-0 mt-auto">
          <div className="fluid-container landscape-privacy-band py-3 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
            <p className="text-[12.5px] sm:text-sm md:text-base font-semibold tracking-tight text-white">
              Zero accounts. Zero tracking cookies. Files stay inside browser RAM.
            </p>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/engine')}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/50 hover:border-white hover:bg-white hover:text-black text-white text-xs font-semibold px-3.5 py-2 min-h-[36px] whitespace-nowrap transition-colors cursor-pointer group"
              >
                <span>Local Engine</span>
                <ArrowUpRight className="w-3.5 h-3.5 arrow-diag shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/security')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-white underline underline-offset-4 hover:opacity-85 transition-opacity whitespace-nowrap cursor-pointer min-h-[36px]"
              >
                <span>Privacy details</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Optional Local Pinned Tools Strip */}
      {pinnedTools.length > 0 && (
        <section aria-label="Pinned tools" className="border-b border-hairline bg-surface-inset">
          <div className="fluid-container py-3 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted shrink-0">
              <Bookmark aria-hidden="true" className="w-3.5 h-3.5 text-accent-ink" />
              Pinned
            </span>
            {pinnedTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => navigate(`/tools/${tool.id}`)}
                className="pill-filter !min-h-[32px] !py-1 !px-3"
              >
                <span>{tool.shortName}</span>
                <ArrowUpRight className="w-3 h-3 text-ink-subtle" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Frameless Zig-Zag 3D Interactive Showcase */}
      <section className="border-b border-hairline overflow-x-clip">
        <div className="fluid-container py-12 sm:py-16 lg:py-20 space-y-16 sm:space-y-20 lg:space-y-24">
          {SHOWCASE_ROWS.map((row) => (
            <div
              key={row.index}
              data-reveal
              className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-14 items-center"
            >
              <div
                className={`md:col-span-6 ${row.reverse ? 'md:order-2' : 'md:order-1'}`}
              >
                <div className="aspect-[4/3] sm:aspect-[16/10] w-full max-w-[680px] mx-auto">
                  <Suspense fallback={<div className="w-full h-full" aria-hidden="true" />}>
                    <ShowcaseScene kind={row.kind} label={row.sceneLabel} />
                  </Suspense>
                </div>
              </div>

              <div
                className={`md:col-span-6 space-y-4 sm:space-y-5 ${
                  row.reverse ? 'md:order-1 md:pr-6' : 'md:order-2 md:pl-6'
                }`}
              >
                <div className="font-mono text-[11px] sm:text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">
                  {row.index} / {row.kicker}
                </div>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl xl:text-[2.65rem] font-semibold tracking-[-0.035em] text-ink leading-[1.08]">
                  {row.title}
                </h2>
                <p className="text-sm sm:text-base lg:text-[17px] text-ink-3 leading-[1.6] max-w-xl">
                  {row.body}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-1.5">
                  <button
                    type="button"
                    onClick={() => navigate(row.ctaHref)}
                    className="btn-editorial-primary !min-h-[46px] !py-2.5 !px-5 !text-sm"
                  >
                    <span>{row.ctaLabel}</span>
                    <ArrowUpRight className="w-4 h-4 arrow-diag" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(row.secondaryHref)}
                    className="link-sweep text-sm font-semibold text-ink-2 hover:text-ink cursor-pointer min-h-[44px]"
                  >
                    <span>{row.secondaryLabel}</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Popular Utilities — Tight 6-Card Grid (2x3 desktop, 2x3 tablet, 1-col mobile) */}
      <section className="border-b border-hairline bg-surface-inset/55">
        <div className="fluid-container py-9 sm:py-11 lg:py-14 space-y-5">
          <div data-reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <span className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.16em] text-ink-muted">
                Popular Utilities
              </span>
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-semibold tracking-[-0.03em] text-ink">
                Start with the essentials
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/tools')}
              className="btn-editorial-outline !min-h-[40px] !py-2 !px-4 !text-xs self-start sm:self-auto"
            >
              <span>All {TOOLS_REGISTRY.length} tools</span>
              <ArrowUpRight className="w-3.5 h-3.5 arrow-diag" />
            </button>
          </div>

          <div data-reveal>
            <EssentialsCarousel
              tools={featuredTools}
              onNavigate={handleLink}
              onShare={handleShareTool}
              footer={
                <div className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto no-scrollbar">
                  {TOOL_CATEGORIES.map((category) => (
                    <a
                      key={category.id}
                      href={`/categories/${category.id}`}
                      onClick={(e) => handleLink(e, `/categories/${category.id}`)}
                      className="pill-filter"
                    >
                      <span>{category.shortLabel}</span>
                      <span className="font-mono text-[10px] opacity-65 tabular-nums">
                        {getToolsByCategory(category.id).length}
                      </span>
                    </a>
                  ))}
                </div>
              }
            />
          </div>
        </div>
      </section>

      {/* Compact Ecosystem Split: Integrations + Security Arsenal */}
      <section className="border-b border-hairline">
        <div className="fluid-container py-10 sm:py-12 lg:py-14">
          <div data-reveal className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
            {/* MCP Clients */}
            <div className="space-y-4">
              <div className="flex items-end justify-between gap-3">
                <div className="space-y-1">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
                    Integrations
                  </span>
                  <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-ink">
                    {TOTAL_MCP_CLIENTS} AI coding clients
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/integrations')}
                  className="link-sweep text-xs font-semibold text-ink cursor-pointer shrink-0"
                >
                  <span>View all</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {HOME_FEATURED_MCP_CLIENTS.slice(0, 4).map((client) => (
                  <a
                    key={client.id}
                    href={`/integrations/clients/${client.id}`}
                    onClick={(e) => handleLink(e, `/integrations/clients/${client.id}`)}
                    className="card-editorial p-3.5 flex items-center gap-2.5 group min-w-0"
                  >
                    <ClientBrandMark clientId={client.id} monogram={client.monogram} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-ink group-hover:text-accent-ink truncate">
                        {client.name}
                      </div>
                      <div className="font-mono text-[10px] text-ink-muted truncate">
                        {client.configFormat.toUpperCase()}
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            </div>

            {/* Security Arsenal */}
            <div className="space-y-4">
              <div className="flex items-end justify-between gap-3">
                <div className="space-y-1">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
                    Open-Source Arsenal
                  </span>
                  <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-ink">
                    {TOTAL_ARSENAL_PROJECTS} tools · {TOTAL_ARSENAL_COLLECTIONS} collections
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/arsenal')}
                  className="link-sweep text-xs font-semibold text-ink cursor-pointer shrink-0"
                >
                  <span>Explore</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {HOME_FEATURED_ARSENAL.slice(0, 4).map((tool) => (
                  <a
                    key={tool.slug}
                    href={`/arsenal/${tool.slug}`}
                    onClick={(e) => handleLink(e, `/arsenal/${tool.slug}`)}
                    className="card-editorial p-3.5 flex items-center gap-2.5 group min-w-0"
                  >
                    <ArsenalLogo tool={tool} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-ink group-hover:text-accent-ink truncate">
                        {tool.name}
                      </div>
                      <div className="font-mono text-[10px] text-ink-muted truncate">
                        {tool.license}
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* High-Contrast Closing Privacy Block */}
      <section className="bg-invert text-invert-ink">
        <div className="fluid-container py-10 sm:py-12 lg:py-14">
          <div data-reveal className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-semibold tracking-[-0.03em] text-invert-ink">
                Know exactly what stays on your device.
              </h2>
              <p className="text-xs sm:text-sm text-invert-muted leading-relaxed">
                Every utility labels whether it runs inside browser RAM or sends a single stateless request for public web and DNS checks.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/security')}
                className="btn-editorial-invert"
              >
                <span>Security practices</span>
                <ArrowUpRight className="w-3.5 h-3.5 arrow-diag" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/privacy')}
                className="inline-flex items-center gap-2 rounded-full border border-invert-border hover:border-invert-ink text-invert-ink text-xs font-medium px-4 py-2.5 min-h-[42px] transition-colors cursor-pointer"
              >
                <span>Privacy policy</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

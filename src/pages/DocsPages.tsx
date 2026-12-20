import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Search } from 'lucide-react';
import { navigate } from '../utils/router';
import {
  TOOLS_REGISTRY,
  getCategoryById,
  getToolById,
  getToolsByCategory,
} from '../data/toolsRegistry';
import { BackButton, StatusBadge } from '../components/ui/WorkbenchUI';
import { NotFoundPage } from './StatusPages';

export const DocsHomePage: React.FC = () => {
  const [query, setQuery] = useState('');

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOOLS_REGISTRY;
    return TOOLS_REGISTRY.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.shortName.toLowerCase().includes(q) ||
        t.technicalTerm.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  }, [query]);

  return (
    <div className="fluid-container py-6 sm:py-10 lg:py-12 space-y-8 sm:space-y-10">
      <div className="flex items-center justify-between gap-3">
        <BackButton fallback="/" />
      </div>

      <header className="space-y-3 pb-6 border-b border-hairline max-w-3xl">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
          Documentation
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
          Credentia guides &amp; tool reference
        </h1>
        <p className="text-sm text-ink-3 leading-relaxed">
          Plain-language documentation covering how every utility works, what inputs it accepts, what stays inside your browser, and known limitations.
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => navigate('/docs/getting-started')}
          className="text-left rounded-lg border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors cursor-pointer space-y-2 group"
        >
          <div className="font-mono text-[10px] uppercase tracking-wider text-accent-ink">
            01 / Guide
          </div>
          <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
            Getting Started
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Universal File Drop, keyboard shortcuts, local pins, and System/Light/Dark themes.
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/security')}
          className="text-left rounded-lg border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors cursor-pointer space-y-2 group"
        >
          <div className="font-mono text-[10px] uppercase tracking-wider text-accent-ink">
            02 / Trust Boundary
          </div>
          <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
            Security &amp; Privacy
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Browser-side execution, zero-retention proxies, CSP rules, and SSRF protection.
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/ai')}
          className="text-left rounded-lg border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors cursor-pointer space-y-2 group"
        >
          <div className="font-mono text-[10px] uppercase tracking-wider text-accent-ink">
            03 / Machine Index
          </div>
          <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
            AI &amp; ARD Discovery
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Direct access to /.well-known/ard.json, /llms.txt, /llms-full.txt, /sitemap.xml, and /robots.txt.
          </p>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => navigate('/arsenal/osintgram')}
          className="text-left rounded-lg border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors cursor-pointer space-y-2 group"
        >
          <div className="font-mono text-[10px] uppercase tracking-wider text-accent-ink">
            04 / OSINT Collection
          </div>
          <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
            Security Arsenal &amp; Osintgram
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            50 open-source security projects across 10 collections including Osintgram Base mode (GPL-3.0, zero AI).
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/engine')}
          className="text-left rounded-lg border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors cursor-pointer space-y-2 group"
        >
          <div className="font-mono text-[10px] uppercase tracking-wider text-accent-ink">
            05 / Local Execution
          </div>
          <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
            Credentia Local Engine
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            One-command loopback execution for OS-dependent tools plus browser Web Worker Lab.
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/integrations')}
          className="text-left rounded-lg border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors cursor-pointer space-y-2 group"
        >
          <div className="font-mono text-[10px] uppercase tracking-wider text-accent-ink">
            06 / MCP Hub
          </div>
          <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors">
            AI Integrations (18 Clients)
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            STDIO &amp; local HTTP MCP setup guides for Codex, Claude, Cursor, Antigravity, Windsurf, and LM Studio.
          </p>
        </button>
      </div>

      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">
            Tool Reference ({filteredTools.length})
          </h2>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter tool guides…"
              aria-label="Filter tool documentation"
              className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-3 py-2 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[40px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredTools.map((tool) => {
            const cat = getCategoryById(tool.category);
            return (
              <a
                key={tool.id}
                href={`/docs/tools/${tool.id}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(`/docs/tools/${tool.id}`);
                }}
                className="rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-4 transition-colors flex flex-col justify-between gap-3 group"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      {cat?.shortLabel}
                    </span>
                    <StatusBadge tone={tool.executionMode === 'client' ? 'safe' : 'info'}>
                      {tool.executionMode === 'client' ? 'On-Device' : 'Proxy'}
                    </StatusBadge>
                  </div>
                  <h3 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors leading-snug">
                    {tool.name}
                  </h3>
                  <div className="inline-flex items-center gap-1 font-mono text-[10px] text-accent-ink bg-accent-soft/40 border border-accent-border/40 px-1.5 py-0.5 rounded truncate max-w-full">
                    <span className="truncate">{tool.technicalTerm}</span>
                  </div>
                  <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                    {tool.description}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-3 group-hover:text-accent-ink">
                  Read guide <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export const GettingStartedPage: React.FC = () => (
  <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
        <button type="button" onClick={() => navigate('/docs')} className="hover:text-ink cursor-pointer">
          Docs
        </button>
        <ChevronRight className="w-3.5 h-3.5 text-ink-subtle" />
        <span aria-current="page" className="text-ink-2 font-medium">Getting Started</span>
      </nav>
      <BackButton fallback="/docs" />
    </div>

    <header className="space-y-2 pb-6 border-b border-hairline">
      <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
        User Guide
      </div>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
        Getting started with Credentia
      </h1>
      <p className="text-sm text-ink-3 leading-relaxed">
        No account, installation, or API key is required. Open any tool directly or drop a file on the homepage.
      </p>
    </header>

    <div className="space-y-6 text-sm text-ink-3 leading-relaxed">
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">1. Universal File Drop</h2>
        <p>
          On the homepage or Tools Directory, drag and drop files, click <strong className="text-ink">Browse files</strong>, or press <code className="font-mono text-xs text-ink-2">Ctrl+V</code> / <code className="font-mono text-xs text-ink-2">Cmd+V</code> with text, links, JWTs, or images. Credentia detects the format locally in browser memory (up to 25 MB per file) and lists matching tools pre-loaded with your input.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">2. Search &amp; Keyboard Shortcuts</h2>
        <p>
          Press <code className="font-mono text-xs text-ink-2">/</code> anywhere outside an input field to jump to the Tools Directory or focus the search bar. Filter by category, execution mode (On-Device vs Live Check), or pinned favorites.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">3. Local-Only Pinned Favorites</h2>
        <p>
          Use the bookmark button on any tool card or workspace to pin frequent utilities. Only tool IDs are stored in your browser’s <code className="font-mono text-xs text-ink-2">localStorage</code> (<code className="font-mono text-xs text-ink-2">credentia_pinned_tools_v1</code>) and you can clear them in one click.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">4. Theme Modes (System / Light / Dark)</h2>
        <p>
          Credentia defaults to your operating system preference and reacts automatically when it changes. Use the theme control in the top bar, mobile menu, or footer to switch manually between System, Light, and Dark.
        </p>
      </section>

      <div className="pt-6 border-t border-hairline flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/tools')}
          className="rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]"
        >
          Open Tools Directory
        </button>
        <button
          type="button"
          onClick={() => navigate('/faq')}
          className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 cursor-pointer min-h-[40px]"
        >
          Read FAQ
        </button>
      </div>
    </div>
  </article>
);

export const ToolDocPage: React.FC<{ toolId: string }> = ({ toolId }) => {
  const tool = getToolById(toolId);
  if (!tool) {
    return (
      <NotFoundPage
        path={`/docs/tools/${toolId}`}
        message={`No documentation exists for "${toolId}".`}
      />
    );
  }

  const category = getCategoryById(tool.category);
  const related = getToolsByCategory(tool.category).filter((t) => t.id !== tool.id).slice(0, 6);
  const isClient = tool.executionMode === 'client';

  return (
    <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          <button type="button" onClick={() => navigate('/docs')} className="hover:text-ink cursor-pointer">
            Docs
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-ink-subtle" />
          {category && (
            <>
              <button
                type="button"
                onClick={() => navigate(`/categories/${category.id}`)}
                className="hover:text-ink cursor-pointer"
              >
                {category.label}
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-ink-subtle" />
            </>
          )}
          <span aria-current="page" className="text-ink-2 font-medium">{tool.shortName}</span>
        </nav>
        <BackButton fallback="/docs" />
      </div>

      <header className="space-y-4 pb-6 border-b border-hairline">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={isClient ? 'safe' : 'info'}>
            {isClient ? 'On-Device (Browser RAM)' : 'Stateless Live-Check Proxy'}
          </StatusBadge>
          {category && <StatusBadge tone="neutral">{category.label}</StatusBadge>}
          <span className="font-mono text-xs text-accent-ink bg-accent-soft/50 border border-accent-border/50 px-2 py-0.5 rounded">
            {tool.technicalTerm}
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
          {tool.name}
        </h1>
        <p className="text-sm text-ink-3 leading-relaxed">{tool.description}</p>
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => navigate(`/tools/${tool.id}`)}
            className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[42px]"
          >
            <span>Open {tool.shortName}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/docs')}
            className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 cursor-pointer min-h-[42px]"
          >
            <span>All Docs</span>
          </button>
        </div>
      </header>

      <div className="space-y-6 text-sm text-ink-3 leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-ink">How it processes your data</h2>
          <p>{tool.usageNote}</p>
          <p>
            {isClient
              ? 'Inputs, pasted text, and dropped files remain strictly inside your browser tab memory. Credentia does not upload or store your data.'
              : 'This utility requires a single outbound request via a hardened stateless proxy strictly to bypass browser CORS restrictions or resolve public DNS records. Responses are returned directly without persistence.'}
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-ink">Standards, formats &amp; keywords</h2>
          <div className="flex flex-wrap gap-2">
            {tool.standards.map((s) => (
              <span
                key={s}
                className="rounded border border-strong bg-surface px-2.5 py-1 font-mono text-xs text-ink-2"
              >
                {s}
              </span>
            ))}
            {tool.tags.map((tag) => (
              <span
                key={tag}
                className="rounded border border-hairline bg-surface-inset px-2.5 py-1 font-mono text-xs text-ink-muted"
              >
                {tag}
              </span>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-ink">Limitations &amp; best practices</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Heuristic and static checks provide engineering guidance and do not replace formal penetration testing or legal compliance review.</li>
            <li>Browser-based file tools enforce a 25 MB cap per dropped file to keep mobile and desktop tabs responsive.</li>
            {isClient ? (
              <li>If you clear or close the browser tab, temporary inputs and outputs are discarded automatically.</li>
            ) : (
              <li>Private IPv4/IPv6 ranges, loopback hosts, cloud metadata endpoints, and embedded URL credentials are blocked by server policy (HTTP 403 / 400).</li>
            )}
          </ul>
        </section>

        {related.length > 0 && (
          <section className="pt-6 border-t border-hairline space-y-3">
            <h2 className="text-base font-semibold text-ink">
              Related tools in {category?.label}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {related.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => navigate(`/docs/tools/${rel.id}`)}
                  className="text-left rounded-md border border-hairline bg-surface hover:border-strong p-3.5 transition-colors cursor-pointer space-y-1"
                >
                  <div className="text-xs font-semibold text-ink">{rel.name}</div>
                  <div className="text-[11px] text-ink-muted line-clamp-1">{rel.description}</div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </article>
  );
};

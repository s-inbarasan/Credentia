import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Columns2,
  ExternalLink,
  Link2,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ARSENAL_CATEGORIES,
  ARSENAL_TOOLS,
  EXECUTION_MODE_LABELS,
  type ArsenalCategoryId,
  type ArsenalExecutionMode,
  type ArsenalPlatform,
} from '../../data/arsenalRegistry';
import { navigate } from '../../utils/router';
import { copyToClipboard } from '../../utils/download';
import { ArsenalLogo } from '../../components/arsenal/ArsenalLogo';
import { ENGINE_STATE_META } from '../../components/arsenal/EngineToolPanel';
import { useEngine } from '../../context/EngineContext';
import type { ToolRuntimeState } from '../../../engine/types';
import {
  BackButton,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../../components/ui/WorkbenchUI';
import { cn } from '../../utils/cn';

type CatFilter = 'all' | ArsenalCategoryId;
type ModeFilter = 'all' | ArsenalExecutionMode;
type PlatFilter = 'all' | ArsenalPlatform;
type EngineStateFilter = 'all' | ToolRuntimeState;

interface ArsenalDirectoryPageProps {
  initialCategory?: string;
}

export const ArsenalDirectoryPage: React.FC<ArsenalDirectoryPageProps> = ({ initialCategory }) => {
  const validInitialCat: CatFilter =
    initialCategory && ARSENAL_CATEGORIES.some((c) => c.id === initialCategory)
      ? (initialCategory as ArsenalCategoryId)
      : 'all';

  const { connected, toolsById } = useEngine();
  const [category, setCategory] = useState<CatFilter>(validInitialCat);
  const [mode, setMode] = useState<ModeFilter>('all');
  const [platform, setPlatform] = useState<PlatFilter>('all');
  const [engineStateFilter, setEngineStateFilter] = useState<EngineStateFilter>('all');
  const [onlyEmerging, setOnlyEmerging] = useState(false);
  const [query, setQuery] = useState('');
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ARSENAL_TOOLS.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (mode !== 'all' && t.executionMode !== mode) return false;
      if (platform !== 'all' && !t.platforms.includes(platform)) return false;
      if (connected && engineStateFilter !== 'all' && toolsById[t.slug]?.state !== engineStateFilter) return false;
      if (onlyEmerging && !t.emerging2027) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.primaryCapability.toLowerCase().includes(q) ||
        t.distinguishingStrength.toLowerCase().includes(q) ||
        t.license.toLowerCase().includes(q) ||
        t.techStack.some((s) => s.toLowerCase().includes(q)) ||
        t.repoSlug.toLowerCase().includes(q)
      );
    });
  }, [category, mode, platform, connected, engineStateFilter, toolsById, onlyEmerging, query]);

  const compareTools = useMemo(
    () => ARSENAL_TOOLS.filter((t) => compareSlugs.includes(t.slug)),
    [compareSlugs]
  );

  const emergingCount = useMemo(() => ARSENAL_TOOLS.filter((t) => t.emerging2027).length, []);
  const pairedBrowserCount = useMemo(
    () => ARSENAL_TOOLS.filter((t) => Boolean(t.pairedBrowserToolId)).length,
    []
  );

  const toggleCompare = (e: React.MouseEvent, slug: string) => {
    e.preventDefault();
    e.stopPropagation();
    setCompareSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= 3) {
        toast.info('Select up to 3 tools to compare side-by-side.');
        return prev;
      }
      return [...prev, slug];
    });
  };

  const handleShare = async (e: React.MouseEvent, slug: string, name: string) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyToClipboard(`${window.location.origin}/arsenal/${slug}`);
    if (ok) toast.success(`Copied link to ${name}`);
  };

  return (
    <div className="fluid-container py-8 lg:py-14 space-y-8">
      {/* Header */}
      <header className="space-y-5 border-b border-hairline pb-8">
        <div className="flex flex-wrap items-center gap-3">
          <BackButton fallback="/" label="Back" />
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
            <button type="button" onClick={() => navigate('/')} className="hover:text-ink cursor-pointer">
              Home
            </button>
            <span>/</span>
            <span className="text-ink">Security Arsenal</span>
          </div>
        </div>

        <div data-hero-item className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-3xl">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
              Curated Open-Source Cybersecurity · 2027
            </div>
            <h1 className="fluid-page-title font-semibold text-ink">
              Security Arsenal
            </h1>
            <p className="text-sm sm:text-base text-ink-3 leading-relaxed">
              {ARSENAL_TOOLS.length} actively maintained, open-source security projects across {ARSENAL_CATEGORIES.length} operational collections—zero AI wrappers or simulated scans. Pair with Credentia Local Engine for real detection, SHA-256 verified installs, and streaming execution.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/engine')}
              className="btn-editorial-primary"
            >
              <span>{connected ? 'Local Engine Connected' : 'Connect Local Engine'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 arrow-diag" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/tools/sarif-viewer')}
              className="btn-editorial-outline"
            >
              <span>SARIF Viewer</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/tools/yara-linter')}
              className="btn-editorial-outline"
            >
              <span>YARA Linter</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <MetricTile label="Verified Projects" value={ARSENAL_TOOLS.length} sublabel="Active open-source repos" />
          <MetricTile label="Workflows" value={ARSENAL_CATEGORIES.length} sublabel="Defensive, RE, DFIR & Cloud" />
          <MetricTile label="2027 Emerging" value={emergingCount} sublabel="Modern Rust / eBPF / SBOM tools" tone="accent" />
          <MetricTile label="Browser-Paired" value={pairedBrowserCount} sublabel="Direct in-browser output tools" tone="safe" />
        </div>

        <InlineAlert tone="info" title="Honest execution boundary & authorized use">
          External CLI binaries, native desktop apps, and Docker tools listed here run on <strong>your own machine</strong>—Credentia never fakes scan output or silently contacts external targets. Use active scanning tools strictly on systems you own or have explicit written authorization to test.
        </InlineAlert>
      </header>

      {/* Workflow Categories */}
      <section className="space-y-5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
          <button
            type="button"
            onClick={() => setCategory('all')}
            aria-pressed={category === 'all'}
            className="pill-filter"
          >
            <span>All</span>
            <span className="font-mono text-[10px] opacity-70 tabular-nums">{ARSENAL_TOOLS.length}</span>
          </button>
          {ARSENAL_CATEGORIES.map((cat) => {
            const count = ARSENAL_TOOLS.filter((t) => t.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                aria-pressed={category === cat.id}
                className="pill-filter"
              >
                <span>{cat.shortLabel}</span>
                <span className="font-mono text-[10px] opacity-70 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Search + Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 py-3 border-y border-hairline">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-ink-subtle absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tool, license, Rust/Go/eBPF…"
              aria-label="Search security arsenal"
              className="input-underline pl-7 pr-3 py-2 text-xs placeholder:text-ink-subtle min-h-[40px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as ModeFilter)}
              aria-label="Filter by execution environment"
              className="rounded-md border border-hairline bg-surface-inset px-3 py-2 text-xs text-ink min-h-[38px] cursor-pointer"
            >
              <option value="all">All runtimes</option>
              {(Object.keys(EXECUTION_MODE_LABELS) as ArsenalExecutionMode[]).map((k) => (
                <option key={k} value={k}>
                  {EXECUTION_MODE_LABELS[k]}
                </option>
              ))}
            </select>

            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as PlatFilter)}
              aria-label="Filter by platform"
              className="rounded-md border border-hairline bg-surface-inset px-3 py-2 text-xs text-ink min-h-[38px] cursor-pointer"
            >
              <option value="all">All platforms</option>
              <option value="Linux">Linux</option>
              <option value="macOS">macOS</option>
              <option value="Windows">Windows</option>
              <option value="Docker">Docker</option>
              <option value="ChromeOS">ChromeOS</option>
            </select>

            {connected && (
              <select
                value={engineStateFilter}
                onChange={(e) => setEngineStateFilter(e.target.value as EngineStateFilter)}
                aria-label="Filter by Local Engine status"
                className="rounded-md border border-hairline bg-surface-inset px-3 py-2 text-xs text-ink min-h-[38px] cursor-pointer"
              >
                <option value="all">All engine states</option>
                {(Object.keys(ENGINE_STATE_META) as ToolRuntimeState[]).map((st) => (
                  <option key={st} value={st}>
                    {ENGINE_STATE_META[st].label}
                  </option>
                ))}
              </select>
            )}

            <label className="inline-flex items-center gap-2 rounded-md border border-hairline bg-surface-inset px-3 py-2 text-xs text-ink-2 min-h-[38px] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyEmerging}
                onChange={(e) => setOnlyEmerging(e.target.checked)}
                className="accent-red-600"
              />
              <span>2027 Emerging</span>
            </label>

            {compareSlugs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowCompare((s) => !s)}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-3 py-2 min-h-[38px] cursor-pointer"
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>Compare ({compareSlugs.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Comparison Drawer */}
        {showCompare && compareTools.length > 0 && (
          <section className="rounded-lg border border-strong bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Side-by-Side Tool Comparison</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompareSlugs([]);
                    setShowCompare(false);
                  }}
                  className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  Clear all
                </button>
                <button
                  type="button"
                  onClick={() => setShowCompare(false)}
                  aria-label="Close comparison"
                  className="rounded p-1 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="border-b border-hairline font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="py-2 pr-4 w-36">Attribute</th>
                    {compareTools.map((t) => (
                      <th key={t.slug} className="py-2 px-3">
                        <div className="inline-flex items-center gap-2">
                          <ArsenalLogo tool={t} size="xs" decorative />
                          <span className="text-ink font-semibold normal-case text-xs">{t.name}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  <tr>
                    <td className="py-2.5 pr-4 text-ink-muted font-mono">License</td>
                    {compareTools.map((t) => <td key={t.slug} className="py-2.5 px-3 font-mono text-ink">{t.license}</td>)}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-ink-muted font-mono">Stack</td>
                    {compareTools.map((t) => <td key={t.slug} className="py-2.5 px-3 text-ink-2">{t.techStack.join(', ')}</td>)}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-ink-muted font-mono">Runtime</td>
                    {compareTools.map((t) => <td key={t.slug} className="py-2.5 px-3 text-ink-2">{t.executionLabel}</td>)}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-ink-muted font-mono">Platforms</td>
                    {compareTools.map((t) => <td key={t.slug} className="py-2.5 px-3 text-ink-2">{t.platforms.join(', ')}</td>)}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-ink-muted font-mono">Active Auth</td>
                    {compareTools.map((t) => (
                      <td key={t.slug} className="py-2.5 px-3">
                        {t.requiresTargetAuth ? <StatusBadge tone="warn">Scope required</StatusBadge> : <StatusBadge tone="safe">Offline / Passive</StatusBadge>}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-ink-muted font-mono">Strength</td>
                    {compareTools.map((t) => <td key={t.slug} className="py-2.5 px-3 text-ink-3 leading-relaxed">{t.distinguishingStrength}</td>)}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-ink-muted font-mono">GitHub</td>
                    {compareTools.map((t) => (
                      <td key={t.slug} className="py-2.5 px-3">
                        <a href={t.repoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-[11px] text-accent-ink hover:underline">
                          <span>{t.starsLabel} ★</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Tool Cards */}
        <div key={category} data-stagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
          {filtered.map((tool) => {
            const isCompared = compareSlugs.includes(tool.slug);
            return (
              <a
                key={tool.slug}
                data-stagger-item
                href={`/arsenal/${tool.slug}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(`/arsenal/${tool.slug}`);
                }}
                className={cn(
                  'card-editorial p-5 flex flex-col justify-between gap-4 group min-w-0',
                  isCompared && '!border-accent'
                )}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ArsenalLogo tool={tool} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink truncate">
                            {tool.name}
                          </h2>
                          {tool.emerging2027 && (
                            <span className="font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-accent-soft text-accent-ink border border-accent-border shrink-0">
                              2027
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-ink-muted truncate">
                          {tool.license} · {tool.techStack.slice(0, 2).join('/')} · {tool.starsLabel} ★
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
                    {tool.primaryCapability}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {connected && toolsById[tool.slug] ? (
                      <StatusBadge tone={ENGINE_STATE_META[toolsById[tool.slug].state].tone}>
                        {ENGINE_STATE_META[toolsById[tool.slug].state].label}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone={tool.requiresTargetAuth ? 'warn' : 'neutral'}>
                        {tool.executionLabel}
                      </StatusBadge>
                    )}
                    {tool.featuredEngineAdapter && (
                      <StatusBadge tone="info">Full Adapter</StatusBadge>
                    )}
                    {tool.pairedBrowserToolLabel && (
                      <StatusBadge tone="safe">Pairs: {tool.pairedBrowserToolLabel}</StatusBadge>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-hairline text-xs gap-2">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={(e) => toggleCompare(e, tool.slug)}
                      className={cn(
                        'inline-flex items-center gap-1 text-[11px] font-mono cursor-pointer',
                        isCompared ? 'text-accent-ink font-semibold' : 'text-ink-muted hover:text-ink'
                      )}
                    >
                      <Columns2 className="w-3 h-3" />
                      <span>{isCompared ? 'Added' : 'Compare'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleShare(e, tool.slug, tool.name)}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <Link2 className="w-3 h-3" />
                      <span>Share</span>
                    </button>
                  </div>

                  <span className="inline-flex items-center gap-0.5 font-semibold text-ink group-hover:text-accent-ink">
                    Guide <ArrowUpRight className="w-3.5 h-3.5 arrow-diag" />
                  </span>
                </div>
              </a>
            );
          })}
        </div>

        {filtered.length === 0 && (
          <InlineAlert tone="info" title="No matching projects">
            Clear your search or adjust the workflow/platform filters.
          </InlineAlert>
        )}
      </section>
    </div>
  );
};

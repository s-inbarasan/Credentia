import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  History,
  Link2,
  Search,
  Server,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  MCP_CLIENT_GUIDES,
  MCP_FUTURE_PACKAGE_NOTE,
  MCP_VENDOR_GROUPS,
  type McpClientGuide,
  type McpClientStatus,
  type McpVendorGroup,
} from '../../data/mcpClients';
import manifest from '../../data/mcpManifest.generated.json';
import { navigate } from '../../utils/router';
import { ClientBrandMark } from '../../components/integrations/ClientBrandMark';
import { BackButton, CopyButton, InlineAlert, MetricTile, SegmentedControl, StatusBadge } from '../../components/ui/WorkbenchUI';
import { copyToClipboard } from '../../utils/download';
import { buildClientAiSetupPrompt } from '../../utils/aiSetupPrompt';

type VendorFilter = 'all' | McpVendorGroup;
type StatusFilter = 'all' | McpClientStatus;

const STATUS_BADGE: Record<McpClientStatus, { label: string; tone: 'safe' | 'info' | 'warn' }> = {
  verified: { label: 'Verified', tone: 'safe' },
  supported: { label: 'Supported', tone: 'info' },
  experimental: { label: 'Experimental', tone: 'warn' },
};

export const IntegrationsHubPage: React.FC = () => {
  const [vendorFilter, setVendorFilter] = useState<VendorFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MCP_CLIENT_GUIDES.filter((c) => {
      if (vendorFilter !== 'all' && c.vendor !== vendorFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.vendor.toLowerCase().includes(q) ||
        c.integrationType.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.configFormat.toLowerCase().includes(q)
      );
    });
  }, [vendorFilter, statusFilter, query]);

  const handleShareClient = async (e: React.MouseEvent, id: string, name: string) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyToClipboard(`${window.location.origin}/integrations/clients/${id}`);
    if (ok) toast.success(`Copied setup link for ${name}`);
  };

  const handleCopyForAi = async (e: React.MouseEvent, client: McpClientGuide) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyToClipboard(
      buildClientAiSetupPrompt(client, 'unix', window.location.origin)
    );
    if (ok) toast.success(`Copied AI auto-setup prompt for ${client.shortName}`);
  };

  return (
    <div className="fluid-container py-8 lg:py-14 space-y-10">
      {/* Header */}
      <header className="space-y-5 border-b border-hairline pb-8">
        <div className="flex flex-wrap items-center gap-3">
          <BackButton fallback="/" label="Back" />
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
            <button type="button" onClick={() => navigate('/')} className="hover:text-ink cursor-pointer">
              Home
            </button>
            <span>/</span>
            <span className="text-ink">AI Integrations</span>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-3xl min-w-0">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
              Universal AI Agent &amp; MCP Hub
            </div>
            <h1 className="fluid-page-title font-semibold text-ink">
              Connect Credentia to your AI coding agents &amp; local assistants
            </h1>
            <p className="text-sm sm:text-base text-ink-3 leading-relaxed">
              One maintained, zero-dependency MCP server exposes {manifest.totalMcpTools} functional tools across 8 namespaces. Run it locally over STDIO by default—independent of website hosting and with no database.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/integrations/mcp')}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-4 py-2.5 cursor-pointer min-h-[42px]"
            >
              <Server className="w-3.5 h-3.5" />
              <span>MCP Overview &amp; Diagnostics</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/integrations/troubleshooting')}
              className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised text-ink text-xs font-medium px-3.5 py-2.5 cursor-pointer min-h-[42px]"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Troubleshooting</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/integrations/changelog')}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong text-ink-2 hover:text-ink text-xs font-medium px-3.5 py-2.5 cursor-pointer min-h-[42px]"
            >
              <History className="w-3.5 h-3.5" />
              <span>MCP Changelog</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <MetricTile label="Supported Clients" value={MCP_CLIENT_GUIDES.length} sublabel="OpenAI, Anthropic, agents & local LLMs" />
          <MetricTile label="Exposed MCP Tools" value={manifest.totalMcpTools} sublabel="Across 8 maintained namespaces" tone="accent" />
          <MetricTile label="Default Transport" value="STDIO" sublabel="No open network port by default" tone="safe" />
          <MetricTile label="Manifest Hash" value={manifest.catalogHash} sublabel={`v${manifest.serverVersion} · synced`} />
        </div>
      </header>

      {/* Quick Check Strip */}
      <section className="rounded-lg border border-hairline bg-surface p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <ShieldCheck className="w-4 h-4 text-accent-ink" />
            <span>Verify local MCP server in one command (Node.js 22+)</span>
          </div>
          <p className="text-xs text-ink-muted">
            {MCP_FUTURE_PACKAGE_NOTE}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <code className="rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink whitespace-nowrap">
            npm run mcp:check
          </code>
          <CopyButton text="npm run mcp:check" size="md" />
        </div>
      </section>

      {/* Filters */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <SegmentedControl<VendorFilter>
            ariaLabel="Filter AI clients by vendor"
            value={vendorFilter}
            onChange={setVendorFilter}
            options={[
              { value: 'all', label: `All (${MCP_CLIENT_GUIDES.length})` },
              ...MCP_VENDOR_GROUPS.map((v) => ({ value: v, label: v })),
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search clients, TOML, YAML..."
                aria-label="Search AI clients"
                className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-3 py-2 text-xs text-ink placeholder:text-ink-subtle focus:outline-none focus:border-strong min-h-[38px]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filter by compatibility status"
              className="rounded-md border border-hairline bg-surface-inset px-3 py-2 text-xs text-ink focus:outline-none focus:border-strong min-h-[38px] cursor-pointer"
            >
              <option value="all">All statuses</option>
              <option value="verified">Verified</option>
              <option value="supported">Supported</option>
              <option value="experimental">Experimental</option>
            </select>
          </div>
        </div>

        {/* Client Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((client) => {
            const badge = STATUS_BADGE[client.status];
            return (
              <a
                key={client.id}
                href={`/integrations/clients/${client.id}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(`/integrations/clients/${client.id}`);
                }}
                className="rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised p-5 transition-colors flex flex-col justify-between gap-4 group"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ClientBrandMark clientId={client.id} monogram={client.monogram} />
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-ink group-hover:text-accent-ink transition-colors truncate">
                          {client.name}
                        </h2>
                        <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted truncate">
                          {client.vendor} · {client.configFormat.toUpperCase()}
                        </div>
                      </div>
                    </div>
                    <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                  </div>

                  <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
                    {client.description}
                  </p>

                  <div className="text-[11px] font-mono text-ink-3 truncate">
                    {client.integrationType}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-hairline text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={(e) => handleCopyForAi(e, client)}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-accent-ink hover:underline cursor-pointer min-h-[38px]"
                      title={`Copy ${client.name} setup & verification prompt for AI`}
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>Copy for AI</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleShareClient(e, client.id, client.shortName)}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-ink-muted hover:text-ink cursor-pointer min-h-[38px]"
                    >
                      <Link2 className="w-3 h-3" />
                      <span>Share</span>
                    </button>
                  </div>
                  <span className="inline-flex items-center gap-1 font-medium text-ink-3 group-hover:text-accent-ink shrink-0">
                    Setup guide <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </a>
            );
          })}
        </div>

        {filtered.length === 0 && (
          <InlineAlert tone="info" title="No matching clients">
            Try clearing your search or selecting a different vendor/status filter.
          </InlineAlert>
        )}
      </section>

      {/* Footer note */}
      <section className="rounded-lg border border-hairline bg-surface-inset p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <BookOpen className="w-4 h-4 text-accent-ink shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <p className="text-xs text-ink-3 leading-relaxed">
              Honest status policy: every configuration path and snippet in this hub reflects real client schemas. Experimental or limited integrations are clearly labeled—and zero unverified or fake package names are ever listed.
            </p>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              Brand logos sourced locally from{' '}
              <a
                href="https://dashboardicons.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-ink"
              >
                Dashboard Icons
              </a>{' '}
              (Apache-2.0),{' '}
              <a
                href="https://github.com/lobehub/lobe-icons"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-ink"
              >
                LobeHub Icons
              </a>{' '}
              (MIT),{' '}
              <a
                href="https://github.com/simple-icons/simple-icons"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-ink"
              >
                Simple Icons
              </a>{' '}
              (CC0), and official vendor repositories. Trademarks belong to their respective owners and do not imply endorsement.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/integrations/mcp')}
          className="text-xs font-medium text-accent-ink hover:underline whitespace-nowrap cursor-pointer shrink-0"
        >
          Inspect tool catalog &rarr;
        </button>
      </section>
    </div>
  );
};

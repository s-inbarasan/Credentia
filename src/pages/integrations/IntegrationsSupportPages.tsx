import React from 'react';
import { ArrowRight, History, Wrench } from 'lucide-react';
import { MCP_CHANGELOG_ENTRIES, MCP_CLIENT_GUIDES, MCP_TROUBLESHOOTING_ITEMS } from '../../data/mcpClients';
import manifest from '../../data/mcpManifest.generated.json';
import { navigate } from '../../utils/router';
import { ClientBrandMark } from '../../components/integrations/ClientBrandMark';
import { BackButton, CopyButton, StatusBadge } from '../../components/ui/WorkbenchUI';

const CLIENT_MONOGRAMS = new Map(MCP_CLIENT_GUIDES.map((c) => [c.id, c.monogram]));

export const IntegrationsTroubleshootingPage: React.FC = () => (
  <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-6 lg:px-8 py-10 lg:py-14 space-y-8">
    <header className="space-y-3 border-b border-hairline pb-7">
      <div className="flex flex-wrap items-center gap-3">
        <BackButton fallback="/integrations" label="Back" />
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
          <button type="button" onClick={() => navigate('/integrations')} className="hover:text-ink cursor-pointer">
            AI Integrations
          </button>
          <span>/</span>
          <span className="text-ink">Troubleshooting</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Wrench className="w-5 h-5 text-accent-ink" />
        <h1 className="text-3xl font-semibold tracking-tight text-ink">MCP Connection Troubleshooting</h1>
      </div>
      <p className="text-sm text-ink-3 max-w-2xl leading-relaxed">
        Common startup, schema, workspace permission, and HTTP authentication issues with direct recovery steps.
      </p>
    </header>

    <section className="rounded-md border border-hairline bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="text-xs text-ink-3">
        Always run the server self-check first to isolate client config issues from server errors.
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <code className="rounded border border-hairline bg-surface-inset px-2.5 py-1.5 font-mono text-xs text-ink">
          npm run mcp:check
        </code>
        <CopyButton text="npm run mcp:check" />
      </div>
    </section>

    <div className="space-y-4">
      {MCP_TROUBLESHOOTING_ITEMS.map((item) => (
        <article key={item.id} className="rounded-md border border-hairline bg-surface p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-ink">{item.title}</h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            <span className="font-semibold text-ink-2">Cause: </span>
            {item.cause}
          </p>
          <p className="text-xs text-ink-3 leading-relaxed">
            <span className="font-semibold text-accent-ink">Fix: </span>
            {item.fix}
          </p>
        </article>
      ))}
    </div>

    <div className="pt-4 border-t border-hairline flex flex-wrap items-center justify-between gap-3 text-xs">
      <button
        type="button"
        onClick={() => navigate('/integrations/mcp')}
        className="text-accent-ink hover:underline cursor-pointer inline-flex items-center gap-1"
      >
        <span>Open diagnostics &amp; architecture</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => navigate('/contact')}
        className="text-ink-3 hover:text-ink cursor-pointer"
      >
        Still stuck? Contact Credentia &rarr;
      </button>
    </div>
  </div>
);

export const IntegrationsChangelogPage: React.FC = () => (
  <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-6 lg:px-8 py-10 lg:py-14 space-y-10">
    <header className="space-y-3 border-b border-hairline pb-7">
      <div className="flex flex-wrap items-center gap-3">
        <BackButton fallback="/integrations" label="Back" />
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
          <button type="button" onClick={() => navigate('/integrations')} className="hover:text-ink cursor-pointer">
            AI Integrations
          </button>
          <span>/</span>
          <span className="text-ink">MCP Changelog</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <History className="w-5 h-5 text-accent-ink" />
        <h1 className="text-3xl font-semibold tracking-tight text-ink">MCP Server Changelog &amp; Compatibility</h1>
      </div>
      <p className="text-sm text-ink-3 max-w-2xl leading-relaxed">
        Version history, schema hash tracking, and verified client compatibility matrix for <code className="font-mono text-ink">{manifest.serverName}</code>.
      </p>
    </header>

    <section className="space-y-4">
      {MCP_CHANGELOG_ENTRIES.map((entry) => (
        <article key={entry.version} className="rounded-md border border-hairline bg-surface p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-sm font-semibold text-ink">v{entry.version}</span>
              <StatusBadge tone="safe">{entry.status}</StatusBadge>
            </div>
            <span className="font-mono text-xs text-ink-muted">{entry.date}</span>
          </div>
          <h2 className="text-base font-semibold text-ink">{entry.title}</h2>
          <ul className="space-y-1.5 text-xs text-ink-3 list-disc pl-5 leading-relaxed">
            {entry.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </article>
      ))}
    </section>

    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-ink">Client Compatibility Matrix</h2>
        <p className="text-xs text-ink-muted">
          Synced from <code className="font-mono text-ink">mcp/compatibility-manifest.json</code> · hash <code className="font-mono text-ink">{manifest.catalogHash}</code>.
        </p>
      </div>
      <div className="overflow-x-auto rounded-md border border-hairline bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-hairline bg-surface-inset font-mono text-[10px] uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="py-2.5 px-4">Client</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4">Transport</th>
              <th className="py-2.5 px-4">Min Protocol</th>
              <th className="py-2.5 px-4">Restart on Update</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {manifest.clientCompatibility.map((c) => (
              <tr key={c.clientId} className="hover:bg-surface-inset/50">
                <td className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => navigate(`/integrations/clients/${c.clientId}`)}
                    className="inline-flex items-center gap-2.5 font-medium text-ink hover:text-accent-ink cursor-pointer"
                  >
                    <ClientBrandMark
                      clientId={c.clientId}
                      monogram={CLIENT_MONOGRAMS.get(c.clientId) || c.name.slice(0, 2).toUpperCase()}
                      size="xs"
                      decorative
                    />
                    <span>{c.name}</span>
                  </button>
                </td>
                <td className="py-2.5 px-4">
                  <StatusBadge
                    tone={c.status === 'verified' ? 'safe' : c.status === 'supported' ? 'info' : 'warn'}
                  >
                    {c.status}
                  </StatusBadge>
                </td>
                <td className="py-2.5 px-4 font-mono text-[11px] text-ink-2">{c.transport}</td>
                <td className="py-2.5 px-4 font-mono text-[11px] text-ink-muted">{c.minProtocolVersion}</td>
                <td className="py-2.5 px-4 font-mono text-[11px] text-ink-muted">
                  {c.restartRequiredOnCatalogChange ? 'Yes' : 'Dynamic reload'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  </div>
);

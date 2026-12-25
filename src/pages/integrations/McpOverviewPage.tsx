import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bot,
  Check,
  Lock,
  Monitor,
  AlertTriangle,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';
import manifest from '../../data/mcpManifest.generated.json';
import { navigate } from '../../utils/router';
import { copyToClipboard } from '../../utils/download';
import { buildOverviewAiSetupPrompt } from '../../utils/aiSetupPrompt';
import { ClientBrandMark } from '../../components/integrations/ClientBrandMark';
import { BackButton, CopyButton, InlineAlert, MetricTile, SegmentedControl, StatusBadge } from '../../components/ui/WorkbenchUI';

const NAMESPACE_LABELS: Record<string, { label: string; desc: string }> = {
  security: { label: 'security.*', desc: 'Password, phishing, secrets, SSH, X.509, WireGuard, KDF, AES-GCM, TOTP, CVSS, OAuth, logs, IOCs, email auth/headers, DNSSEC, key pairs.' },
  files: { label: 'files.*', desc: 'Magic-byte detection, checksum verification, binary hex/entropy, ZIP/zip-slip audit, JSON format, CSV conversion.' },
  documents: { label: 'documents.*', desc: 'Offline PDF structure, metadata, encryption, and active-content inspection.' },
  images: { label: 'images.*', desc: 'SVG sanitization and XSS vector stripping (raster/EXIF stay browser-native).' },
  developer: { label: 'developer.*', desc: 'UUID/NanoID, timestamps/cron, encodings, JWT inspect/sign/verify, CSP, SRI, CORS, HTTP lint, regex, code scan.' },
  text: { label: 'text.*', desc: 'Text statistics, case conversion & cleanup, and line diffing.' },
  network: { label: 'network.*', desc: 'CIDR/IPv6 math, port explorer, and SSRF-hardened live HTTP header & DoH DNS lookups.' },
  workspace: { label: 'workspace.*', desc: 'Sandboxed policy check, listing, reading, and opt-in confirmed writing.' },
};

const DIAGNOSTIC_COMMANDS = [
  {
    label: 'Self-check & compatibility report',
    cmd: 'npm run mcp:check',
    note: 'Verifies server startup, Node 22+, protocol versions, tool count, namespace breakdown, and manifest hash.',
  },
  {
    label: 'Sync / drift-check capability manifest',
    cmd: 'npm run mcp:sync -- --check',
    note: 'Exits non-zero if any tool schema drifted from mcp/compatibility-manifest.json.',
  },
  {
    label: 'Run interactive MCP Inspector',
    cmd: 'npx @modelcontextprotocol/inspector node mcp/server.ts --workspace .',
    note: 'Opens the official browser inspector against your local STDIO process for live tool calls.',
  },
  {
    label: 'Run automated MCP integration test suite',
    cmd: 'npm test',
    note: 'Exercises STDIO handshake, tools/list, resources/read, schema validation, workspace confinement, and SSRF blocks.',
  },
];

export const McpOverviewPage: React.FC = () => {
  const [selectedNs, setSelectedNs] = useState<string>('all');
  const [showRawManifest, setShowRawManifest] = useState(false);
  const [aiCopied, setAiCopied] = useState(false);

  const visibleTools = useMemo(() => {
    if (selectedNs === 'all') return manifest.tools;
    return manifest.tools.filter((t) => t.namespace === selectedNs);
  }, [selectedNs]);

  const nsCounts = manifest.namespaceCounts as Record<string, number>;

  const handleCopyOverviewPrompt = async () => {
    const ok = await copyToClipboard(buildOverviewAiSetupPrompt(window.location.origin));
    if (ok) {
      setAiCopied(true);
      toast.success('Copied MCP auto-setup & verification prompt for AI');
      setTimeout(() => setAiCopied(false), 2400);
    }
  };

  return (
    <div className="fluid-container py-8 lg:py-14 space-y-12">
      {/* Header */}
      <header className="space-y-4 border-b border-hairline pb-8">
        <div className="flex flex-wrap items-center gap-3">
          <BackButton fallback="/integrations" label="Back" />
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
            <button type="button" onClick={() => navigate('/integrations')} className="hover:text-ink cursor-pointer">
              AI Integrations
            </button>
            <span>/</span>
            <span className="text-ink">MCP Overview &amp; Architecture</span>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-3xl min-w-0">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
              Model Context Protocol · Server v{manifest.serverVersion}
            </div>
            <h1 className="fluid-page-title font-semibold text-ink">
              Credentia MCP Architecture &amp; Diagnostics
            </h1>
            <p className="text-sm text-ink-3 leading-relaxed">
              A single zero-dependency Node.js 22+ server reusing Credentia’s core analysis engines directly—completely independent of the website deployment and requiring no database or API keys.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
            <button
              type="button"
              onClick={handleCopyOverviewPrompt}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent px-4 py-2 text-xs font-semibold cursor-pointer min-h-[40px]"
            >
              {aiCopied ? <Check className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
              <span>{aiCopied ? 'Copied for AI' : 'Copy AI Setup Prompt'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/integrations')}
              className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised px-4 py-2 text-xs font-medium text-ink cursor-pointer min-h-[40px]"
            >
              <span>Browse 18 AI clients</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <MetricTile label="MCP Tools" value={manifest.totalMcpTools} sublabel="8 maintained namespaces" tone="accent" />
          <MetricTile label="Browser-Only Tools" value={manifest.browserOnlyCount} sublabel="Honest web API boundary" />
          <MetricTile label="Protocol Versions" value="4" sublabel={manifest.supportedProtocolVersions[0] + ' latest'} />
          <MetricTile label="Catalog Hash" value={manifest.catalogHash} sublabel="SHA-256 deterministic" />
        </div>
      </header>

      {/* Architecture Flow */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-ink">How the architecture fits together</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-md border border-hairline bg-surface p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Layer 1 · Clients</span>
              <Terminal className="w-4 h-4 text-ink-subtle" />
            </div>
            <h3 className="text-sm font-semibold text-ink">AI Agents &amp; Editors</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Codex, Claude Desktop/Code, OpenCode, Cursor, Windsurf, Cline, Roo Code, Continue, Zed, VS Code Copilot, Antigravity (CLI &amp; Desktop), AnythingLLM, LM Studio.
            </p>
          </div>
          <div className="rounded-md border border-accent-border bg-surface p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-accent-ink">Layer 2 · Transport &amp; Policy</span>
              <ClientBrandMark clientId="generic-mcp" monogram="MC" size="xs" decorative />
            </div>
            <h3 className="text-sm font-semibold text-ink">credentia-mcp (STDIO / HTTP)</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Validates strict JSON schemas, enforces workspace realpath containment, redacts secrets from logs, manages timeouts/cancellation, and serves MCP resources.
            </p>
          </div>
          <div className="rounded-md border border-hairline bg-surface p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Layer 3 · Core Engines</span>
              <Lock className="w-4 h-4 text-ink-subtle" />
            </div>
            <h3 className="text-sm font-semibold text-ink">Shared src/utils/* &amp; api/_security.ts</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Reuses the exact cryptographic, parsing, scanning, and SSRF-hardened functions powering the Credentia web workbench—zero duplicated logic.
            </p>
          </div>
        </div>
      </section>

      {/* Honest Diagnostics Section */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-accent-ink" />
          <h2 className="text-xl font-semibold text-ink">Connection &amp; Compatibility Diagnostics</h2>
        </div>

        <InlineAlert tone="warn" title="Honest browser sandbox limitation">
          A static website cannot inspect or ping a local STDIO MCP process on your computer without an explicitly installed local companion. Rather than simulating fake “Connected” badges, run the verified local diagnostic commands below to inspect real server availability, protocol compatibility, tool counts, and execution health.
        </InlineAlert>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {DIAGNOSTIC_COMMANDS.map((item) => (
            <div key={item.cmd} className="rounded-md border border-hairline bg-surface p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">{item.label}</span>
                <CopyButton text={item.cmd} />
              </div>
              <pre className="rounded bg-surface-inset border border-hairline p-2.5 font-mono text-[11px] text-ink overflow-x-auto">
                <code>{item.cmd}</code>
              </pre>
              <p className="text-xs text-ink-muted">{item.note}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Execution Modes & Security Boundaries */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-ink">Execution Modes &amp; Security Guarantees</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-md border border-hairline bg-surface p-5 space-y-2">
            <StatusBadge tone="safe">Browser-Only ({manifest.browserOnlyCount})</StatusBadge>
            <p className="text-xs text-ink-muted leading-relaxed">
              Tools requiring HTML5 Canvas, Web Audio, or live Navigator APIs stay honestly inside the web app instead of pretending to run over headless MCP.
            </p>
          </div>
          <div className="rounded-md border border-hairline bg-surface p-5 space-y-2">
            <StatusBadge tone="info">Local MCP (47)</StatusBadge>
            <p className="text-xs text-ink-muted leading-relaxed">
              Execute locally inside your Node.js 22+ process over STDIO pipes with zero network traffic and strict approved-workspace containment.
            </p>
          </div>
          <div className="rounded-md border border-hairline bg-surface p-5 space-y-2">
            <StatusBadge tone="warn">Remote API-Backed (2)</StatusBadge>
            <p className="text-xs text-ink-muted leading-relaxed">
              <code className="font-mono text-ink">network.check_headers</code> and <code className="font-mono text-ink">network.dns_lookup</code> inspect public hosts only, block private/metadata IPs, and can be disabled with <code className="font-mono text-ink">--no-network</code>.
            </p>
          </div>
        </div>

        <div className="rounded-md border border-hairline bg-surface-inset p-5 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-accent-ink shrink-0 mt-0.5" />
          <div className="text-xs text-ink-3 leading-relaxed space-y-1">
            <p className="font-semibold text-ink">Opt-in Streamable HTTP security requirements</p>
            <p>
              STDIO is always the default. Starting <code className="font-mono text-ink">npm run mcp:http</code> binds strictly to <code className="font-mono text-ink">127.0.0.1</code>, refuses to boot unless <code className="font-mono text-ink">CREDENTIA_MCP_TOKEN</code> (16+ chars) is set, verifies Bearer tokens with constant-time comparison, and rejects untrusted browser Origin headers.
            </p>
          </div>
        </div>
      </section>

      {/* Namespace & Tool Explorer */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-ink">Exposed Tool Catalog ({manifest.totalMcpTools})</h2>
            <p className="text-xs text-ink-muted">
              Generated directly from <code className="font-mono text-ink">mcp/compatibility-manifest.json</code> (catalog hash <code className="font-mono text-ink">{manifest.catalogHash}</code>).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRawManifest((v) => !v)}
            className="text-xs font-mono text-accent-ink hover:underline cursor-pointer self-start sm:self-auto"
          >
            {showRawManifest ? 'Hide raw manifest JSON' : 'Inspect raw manifest JSON'}
          </button>
        </div>

        {showRawManifest && (
          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-ink-muted">mcp/compatibility-manifest.json</span>
              <CopyButton text={JSON.stringify(manifest, null, 2)} label="Copy JSON" />
            </div>
            <pre className="max-h-72 overflow-auto font-mono text-[11px] text-ink-2">
              <code>{JSON.stringify(manifest, null, 2)}</code>
            </pre>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Object.entries(NAMESPACE_LABELS).map(([ns, info]) => (
            <button
              key={ns}
              type="button"
              onClick={() => setSelectedNs(selectedNs === ns ? 'all' : ns)}
              className={`text-left rounded-md border p-4 transition-colors cursor-pointer space-y-1.5 ${
                selectedNs === ns
                  ? 'border-accent-border bg-surface-raised'
                  : 'border-hairline bg-surface hover:border-strong'
              }`}
            >
              <div className="flex items-center justify-between">
                <code className="font-mono text-xs font-semibold text-ink">{info.label}</code>
                <span className="font-mono text-[11px] text-accent-ink tabular-nums">{nsCounts[ns] || 0}</span>
              </div>
              <p className="text-[11px] text-ink-muted leading-relaxed line-clamp-2">{info.desc}</p>
            </button>
          ))}
        </div>

        <SegmentedControl<string>
          ariaLabel="Filter tools by namespace"
          value={selectedNs}
          onChange={setSelectedNs}
          options={[
            { value: 'all', label: `All (${manifest.totalMcpTools})` },
            ...Object.keys(NAMESPACE_LABELS).map((ns) => ({
              value: ns,
              label: `${ns} (${nsCounts[ns] || 0})`,
            })),
          ]}
        />

        <div className="overflow-x-auto rounded-md border border-hairline bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-hairline bg-surface-inset font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="py-2.5 px-4">Tool Name</th>
                <th className="py-2.5 px-4">Mode</th>
                <th className="py-2.5 px-4">Access</th>
                <th className="py-2.5 px-4">Schema</th>
                <th className="py-2.5 px-4">Web Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {visibleTools.map((t) => (
                <tr key={t.name} className="hover:bg-surface-inset/50">
                  <td className="py-2.5 px-4">
                    <div className="font-mono text-ink font-medium">{t.name}</div>
                    <div className="text-[11px] text-ink-muted">{t.title}</div>
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <StatusBadge tone={t.executionMode === 'local-mcp' ? 'safe' : 'warn'}>
                      {t.executionMode === 'local-mcp' ? 'Local' : 'Live'}
                    </StatusBadge>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-ink-2 whitespace-nowrap">
                    {t.readOnly ? 'read-only' : 'opt-in write'}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    v{t.schemaVersion} · {t.schemaHash}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {t.webToolId ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/tools/${t.webToolId}`)}
                        className="text-accent-ink hover:underline font-mono text-[11px] cursor-pointer"
                      >
                        /tools/{t.webToolId}
                      </button>
                    ) : (
                      <span className="text-ink-subtle font-mono text-[11px]">MCP only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Browser-Only Tools */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Monitor className="w-4 h-4 text-ink-subtle" />
          <h2 className="text-lg font-semibold text-ink">Browser-Only Web Tools ({manifest.browserOnlyCount})</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {manifest.browserOnlyTools.map((b) => (
            <div key={b.webToolId} className="rounded-md border border-hairline bg-surface p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/tools/${b.webToolId}`)}
                  className="text-xs font-semibold text-ink hover:text-accent-ink cursor-pointer text-left"
                >
                  {b.name}
                </button>
                <StatusBadge tone="neutral">Browser-Only</StatusBadge>
              </div>
              <p className="text-[11px] text-ink-muted leading-relaxed">{b.reason}</p>
              {'mcpAlternative' in b && b.mcpAlternative && (
                <div className="text-[11px] font-mono text-ink-3">
                  Related MCP tool: <span className="text-ink">{b.mcpAlternative}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

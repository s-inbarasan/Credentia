import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  ChevronDown,
  Copy,
  Link2,
  RefreshCw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  MCP_FUTURE_PACKAGE_NOTE,
  getMcpClientById,
} from '../../data/mcpClients';
import { navigate } from '../../utils/router';
import { copyToClipboard } from '../../utils/download';
import { buildClientAiSetupPrompt } from '../../utils/aiSetupPrompt';
import { ClientBrandMark } from '../../components/integrations/ClientBrandMark';
import { BackButton, CopyButton, InlineAlert, SegmentedControl, StatusBadge } from '../../components/ui/WorkbenchUI';

interface ClientGuidePageProps {
  clientId: string;
}

type OsTab = 'unix' | 'windows';

const CodeCard: React.FC<{ title: string; code: string; lang?: string }> = ({
  title,
  code,
  lang,
}) => (
  <div className="rounded-md border border-hairline bg-surface overflow-hidden">
    <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-hairline bg-surface-inset">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-xs font-semibold text-ink truncate">{title}</span>
        {lang && (
          <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted border border-hairline rounded px-1.5 py-0.5">
            {lang}
          </span>
        )}
      </div>
      <CopyButton text={code} />
    </div>
    <pre className="p-4 font-mono text-xs text-ink-2 overflow-x-auto leading-relaxed">
      <code>{code}</code>
    </pre>
  </div>
);

export const ClientGuidePage: React.FC<ClientGuidePageProps> = ({ clientId }) => {
  const client = getMcpClientById(clientId);
  const [osTab, setOsTab] = useState<OsTab>('unix');
  const [aiCopied, setAiCopied] = useState(false);
  const [showAiPreview, setShowAiPreview] = useState(false);

  const aiPrompt = useMemo(() => {
    if (!client) return '';
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://credentia-hq.vercel.app';
    return buildClientAiSetupPrompt(client, osTab, origin);
  }, [client, osTab]);

  if (!client) {
    return (
      <div className="fluid-container max-w-3xl py-16 space-y-4">
        <h1 className="text-2xl font-semibold text-ink">Client guide not found</h1>
        <p className="text-sm text-ink-3">No integration guide matches &ldquo;{clientId}&rdquo;.</p>
        <button
          type="button"
          onClick={() => navigate('/integrations')}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent text-on-accent text-xs font-semibold px-4 py-2 cursor-pointer min-h-[42px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to AI Integrations</span>
        </button>
      </div>
    );
  }

  const badgeTone =
    client.status === 'verified' ? 'safe' : client.status === 'supported' ? 'info' : 'warn';
  const badgeLabel =
    client.status === 'verified' ? 'Verified' : client.status === 'supported' ? 'Supported' : 'Experimental';

  const configPath = osTab === 'unix' ? client.configPathUnix : client.configPathWindows;
  const configSnippet = osTab === 'unix' ? client.configSnippetUnix : client.configSnippetWindows;
  const installCmd = osTab === 'unix' ? client.installUnix : client.installWindows;
  const verifyCmd = osTab === 'unix' ? client.startRestartVerifyUnix : client.startRestartVerifyWindows;
  const removeCmd = osTab === 'unix' ? client.removeUnix : client.removeWindows;

  const handleShare = async () => {
    const ok = await copyToClipboard(`${window.location.origin}/integrations/clients/${client.id}`);
    if (ok) toast.success(`Copied link to ${client.name} setup guide`);
  };

  const handleCopyAiPrompt = async () => {
    const ok = await copyToClipboard(aiPrompt);
    if (ok) {
      setAiCopied(true);
      toast.success(`Copied AI auto-setup prompt for ${client.name}`);
      setTimeout(() => setAiCopied(false), 2400);
    } else {
      toast.error('Failed to copy setup prompt');
    }
  };

  return (
    <div className="fluid-container max-w-[1100px] py-8 lg:py-14 space-y-8">
      {/* Breadcrumb & Header */}
      <header className="space-y-5 border-b border-hairline pb-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <BackButton fallback="/integrations" label="Back" />
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
              <button type="button" onClick={() => navigate('/integrations')} className="hover:text-ink cursor-pointer">
                AI Integrations
              </button>
              <span>/</span>
              <span className="text-ink">{client.name}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyAiPrompt}
              data-testid="copy-ai-setup-prompt"
              className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-3.5 py-2 transition-colors cursor-pointer min-h-[38px]"
            >
              {aiCopied ? <Check className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
              <span>{aiCopied ? 'Copied for AI' : 'Copy AI Setup Prompt'}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong px-3 py-1.5 text-xs text-ink-2 hover:text-ink cursor-pointer min-h-[38px]"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Share guide</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <ClientBrandMark clientId={client.id} monogram={client.monogram} size="lg" />
          <div className="space-y-2 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="fluid-page-title font-semibold text-ink">{client.name}</h1>
              <StatusBadge tone={badgeTone}>{badgeLabel}</StatusBadge>
              <StatusBadge tone="neutral">{client.configFormat.toUpperCase()}</StatusBadge>
            </div>
            <p className="text-sm text-ink-3 leading-relaxed">{client.description}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-ink-muted pt-1">
              <span>Vendor: {client.vendor}</span>
              <span>·</span>
              <span>Transports: {client.transports.join(' / ')}</span>
              <span>·</span>
              <span>{client.restartRequiredOnCatalogChange ? 'Restart required on tool updates' : 'Supports dynamic reload'}</span>
            </div>
          </div>
        </div>

        <InlineAlert tone={client.status === 'experimental' ? 'warn' : 'info'} title="Compatibility status">
          {client.statusNote} {client.officialDocsNote}
        </InlineAlert>
      </header>

      {/* One-Click AI Auto-Setup Bundle */}
      <section className="rounded-lg border border-accent-border bg-surface p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-ink">
              <Bot className="w-4 h-4 text-accent-ink shrink-0" />
              <span>One-click prompt for automatic AI setup &amp; verification</span>
            </div>
            <p className="text-xs text-ink-3 leading-relaxed">
              Copies this complete {client.name} guide — exact paths, {client.configFormat.toUpperCase()} config, safe merge/backup rules, verification checks, and troubleshooting — formatted so any AI agent can configure and verify Credentia MCP automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyAiPrompt}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-4 py-2.5 cursor-pointer min-h-[40px]"
            >
              {aiCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{aiCopied ? 'Copied to clipboard' : 'Copy Full Setup for AI'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAiPreview((v) => !v)}
              aria-expanded={showAiPreview}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:border-strong text-xs font-medium text-ink-2 hover:text-ink px-3 py-2 cursor-pointer min-h-[40px]"
            >
              <span>{showAiPreview ? 'Hide prompt' : 'Preview prompt'}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAiPreview ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {showAiPreview && (
          <pre className="rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-[11px] text-ink-2 overflow-x-auto max-h-80 leading-relaxed whitespace-pre-wrap">
            {aiPrompt}
          </pre>
        )}
      </section>

      {/* OS Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<OsTab>
          ariaLabel="Operating system instructions"
          value={osTab}
          onChange={setOsTab}
          options={[
            { value: 'unix', label: 'macOS & Linux' },
            { value: 'windows', label: 'Windows PowerShell' },
          ]}
        />
        <span className="text-[11px] font-mono text-ink-muted">
          Requires Node.js 22+ · Replace placeholder paths with absolute paths
        </span>
      </div>

      {/* Step 1: Config Path */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">1. Exact Configuration File Location</h2>
        <div className="rounded-md border border-hairline bg-surface-inset p-3.5 flex items-center justify-between gap-3">
          <code className="font-mono text-xs text-ink break-all">{configPath}</code>
          <CopyButton text={configPath} />
        </div>
        {client.projectConfigPath && (
          <p className="text-xs text-ink-muted">
            Project-scoped alternative: <code className="font-mono text-ink">{client.projectConfigPath}</code>
          </p>
        )}
      </section>

      {/* Step 2: Ready-to-Paste Config */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">2. Copy-Ready Configuration</h2>
        <CodeCard
          title={`${client.name} (${client.configFormat.toUpperCase()})`}
          code={configSnippet}
          lang={client.configFormat}
        />
        <p className="text-xs text-ink-muted">
          Default launch is read-only for workspace files. Add <code className="font-mono text-ink">--allow-writes</code> only if you want confirmed edits, or <code className="font-mono text-ink">--no-network</code> for strictly offline operation.
        </p>
      </section>

      {/* Step 3: Install / Automated Setup */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-accent-ink" />
          <h2 className="text-base font-semibold text-ink">3. Installation Command</h2>
        </div>
        <CodeCard
          title={osTab === 'unix' ? 'macOS / Linux Shell' : 'Windows PowerShell'}
          code={installCmd}
          lang={osTab === 'unix' ? 'sh' : 'powershell'}
        />
        {client.setupScriptId && (
          <p className="text-xs text-ink-muted">
            Tip: append <code className="font-mono text-ink">--dry-run</code> (or <code className="font-mono text-ink">-DryRun</code> on PowerShell) to preview the merged config safely before writing. Existing unrelated MCP servers are preserved and a timestamped <code className="font-mono text-ink">.credentia-bak-*</code> backup is created automatically.
          </p>
        )}
      </section>

      {/* Step 4: Start / Restart / Verify */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <RefreshCw className="w-4 h-4 text-accent-ink" />
          <h2 className="text-base font-semibold text-ink">4. Start, Restart &amp; Verify</h2>
        </div>
        <CodeCard title="Verification & Reload" code={verifyCmd} lang={osTab === 'unix' ? 'sh' : 'powershell'} />
        {client.restartRequiredOnCatalogChange && (
          <InlineAlert tone="warn" title="Cached tool definitions">
            {client.name} caches MCP tool schemas at session start. Whenever you pull new Credentia tools or run <code className="font-mono">npm run mcp:sync</code>, fully restart or reload the client to pick up changes.
          </InlineAlert>
        )}
      </section>

      {/* Step 5: Remove / Rollback */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-ink-subtle" />
          <h2 className="text-base font-semibold text-ink">5. Removal &amp; Rollback</h2>
        </div>
        <CodeCard title="Remove only Credentia (preserves other MCP servers)" code={removeCmd} lang={osTab === 'unix' ? 'sh' : 'powershell'} />
      </section>

      {/* Step 6: Troubleshooting */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-warn" />
          <h2 className="text-base font-semibold text-ink">Client-Specific Troubleshooting</h2>
        </div>
        <ul className="rounded-md border border-hairline bg-surface divide-y divide-hairline">
          {client.troubleshooting.map((tip) => (
            <li key={tip} className="p-4 text-xs text-ink-3 leading-relaxed">
              {tip}
            </li>
          ))}
        </ul>
      </section>

      {/* Local-only package notice */}
      <InlineAlert tone="info" title="Package distribution note">
        {MCP_FUTURE_PACKAGE_NOTE}
      </InlineAlert>
    </div>
  );
};

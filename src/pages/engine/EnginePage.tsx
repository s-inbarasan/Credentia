import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Power,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Square,
  StopCircle,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';
import { useEngine } from '../../context/EngineContext';
import { DEFAULT_ENGINE_URL } from '../../utils/engineClient';
import { navigate } from '../../utils/router';
import {
  BackButton,
  CopyButton,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../../components/ui/WorkbenchUI';
import { ENGINE_STATE_META } from '../../components/arsenal/EngineToolPanel';
import { BrowserWorkerLab } from '../../components/engine/BrowserWorkerLab';

const WIN_CMD = 'irm https://credentia-hq.vercel.app/engine.ps1 | iex';
const POSIX_CMD = 'curl -fsSL https://credentia-hq.vercel.app/engine.sh | sh';

interface EngineManifestSummary {
  version: string;
  status: string;
  platforms?: Record<string, { published?: boolean; signed?: boolean }>;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return 'N/A';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

export const EnginePage: React.FC = () => {
  const {
    engineUrl,
    token,
    connected,
    connecting,
    error,
    engineVersion,
    capabilities,
    resources,
    toolsList,
    runs,
    connect,
    disconnect,
    stopEngine,
    refresh,
    refreshResources,
    cancelRun,
  } = useEngine();

  const [urlInput, setUrlInput] = useState(engineUrl || DEFAULT_ENGINE_URL);
  const [tokenInput, setTokenInput] = useState(token);
  const [rememberSession, setRememberSession] = useState(false);
  const [manifest, setManifest] = useState<EngineManifestSummary | null>(null);

  useEffect(() => {
    fetch('/engine-manifest.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.status === 'string') setManifest(data as EngineManifestSummary);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!connected) return;
    const id = setInterval(() => {
      void refreshResources();
    }, 5000);
    return () => clearInterval(id);
  }, [connected, refreshResources]);

  const counts = {
    installed: toolsList.filter((t) => t.state === 'installed' || t.state === 'permission_required').length,
    available: toolsList.filter((t) => t.state === 'available').length,
    missing: toolsList.filter((t) => t.state === 'missing_dependency').length,
    external: toolsList.filter((t) => t.state === 'external_server').length,
  };

  const winPublished = Boolean(manifest?.platforms?.['windows-x64']?.published);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await connect(urlInput, tokenInput, rememberSession);
    if (ok) toast.success('Connected to Credentia Local Engine.');
  };

  const handleStopEngine = async () => {
    await stopEngine();
    toast.success('Requested clean shutdown of Credentia Local Engine.');
  };

  return (
    <div className="fluid-container py-8 lg:py-14 space-y-8">
      <header className="space-y-5 border-b border-hairline pb-8">
        <div className="flex flex-wrap items-center gap-3">
          <BackButton fallback="/arsenal" label="Back" />
          <div className="flex items-center gap-2 text-xs font-mono text-ink-muted">
            <button type="button" onClick={() => navigate('/')} className="hover:text-ink cursor-pointer">
              Home
            </button>
            <span>/</span>
            <span className="text-ink">Local Engine</span>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-3xl min-w-0">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
              Zero-Configuration Loopback Execution Environment
            </div>
            <h1 className="fluid-page-title font-semibold text-ink">
              Credentia Local Engine
            </h1>
            <p className="text-sm text-ink-3 leading-relaxed">
              Launch a lightweight, self-contained local engine with one command — no Node.js, Python, Docker, or WSL setup required once release binaries are published. Browser-native utilities run directly in Web Workers; OS-dependent tools run only through authenticated loopback adapters.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {connected ? (
              <StatusBadge tone="safe">Connected v{engineVersion}</StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Disconnected</StatusBadge>
            )}
            <StatusBadge tone={winPublished ? 'safe' : 'warn'}>
              {winPublished ? 'Windows Binary Published' : 'Binary: Awaiting Release Build'}
            </StatusBadge>
          </div>
        </div>
      </header>

      {/* One-Command Zero-Config Launch */}
      <section className="rounded-lg border border-strong bg-surface p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-accent-ink" />
            <h2 className="text-base font-semibold text-ink">One-Command Launch (Windows PowerShell)</h2>
          </div>
          <StatusBadge tone="info">Standard User · No Admin Required</StatusBadge>
        </div>

        <div className="rounded-md border border-accent-border bg-surface-inset px-4 py-3 flex items-center justify-between gap-3">
          <code className="font-mono text-xs sm:text-sm text-ink break-all">{WIN_CMD}</code>
          <CopyButton text={WIN_CMD} />
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          {[
            ['1. Open Credentia', 'Visit credentia-hq.vercel.app'],
            ['2. Copy command', 'Paste into standard PowerShell'],
            ['3. Verify & place', 'Checks SHA-256 into %LOCALAPPDATA%'],
            ['4. Launch loopback', 'Starts 127.0.0.1:47821 + ephemeral token'],
            ['5. Connect & run', 'Close window or Ctrl+C to stop cleanly'],
          ].map(([title, desc]) => (
            <li key={title} className="rounded-md border border-hairline bg-surface-inset p-3">
              <div className="font-semibold text-ink">{title}</div>
              <div className="text-[11px] text-ink-muted mt-0.5">{desc}</div>
            </li>
          ))}
        </ol>

        {!winPublished && (
          <InlineAlert tone="warn" title="Prebuilt Windows binary awaiting first CI release">
            <code>public/engine-manifest.json</code> currently reports <code>status: &quot;{manifest?.status || 'awaiting-release-build'}&quot;</code> with null checksums. For your security, <code>engine.ps1</code> refuses to run unverified executables or silently install Node.js/Python/Docker/WSL. Publish verified self-contained binaries with <code>.github/workflows/release-engine.yml</code> (Node.js 22 SEA), or run directly from a cloned repo with <code>node engine/server.ts --ephemeral-token</code>.
          </InlineAlert>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-hairline">
              <span className="font-medium text-ink-2">Linux / macOS (Planned Launcher)</span>
              <CopyButton text={POSIX_CMD} />
            </div>
            <pre className="p-3 font-mono text-[11px] text-ink overflow-x-auto">
              <code>{POSIX_CMD}</code>
            </pre>
          </div>
          <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-hairline">
              <span className="font-medium text-ink-2">From Local Repo (Node.js 22+)</span>
              <CopyButton text="node engine/server.ts --ephemeral-token" />
            </div>
            <pre className="p-3 font-mono text-[11px] text-ink overflow-x-auto">
              <code>node engine/server.ts --ephemeral-token</code>
            </pre>
          </div>
        </div>
      </section>

      {/* Connection Card */}
      <section className="rounded-lg border border-hairline bg-surface p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-accent-ink" />
            <h2 className="text-base font-semibold text-ink">Connect Running Engine</h2>
          </div>
          {connected && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void refresh(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:border-strong px-3 py-1.5 text-xs text-ink-2 hover:text-ink cursor-pointer min-h-[34px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={disconnect}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:border-strong px-3 py-1.5 text-xs text-ink-2 cursor-pointer min-h-[34px]"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
              <button
                type="button"
                onClick={() => void handleStopEngine()}
                className="inline-flex items-center gap-1.5 rounded-md border border-danger-border bg-danger-soft text-danger-ink px-3 py-1.5 text-xs font-medium cursor-pointer min-h-[34px]"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>Stop Engine</span>
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleConnect} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <label className="md:col-span-4 space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-muted">Loopback URL</span>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={DEFAULT_ENGINE_URL}
              required
              className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink min-h-[40px]"
            />
          </label>
          <label className="md:col-span-6 space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              Bearer Token (printed in terminal)
            </span>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste ephemeral Bearer token from engine banner"
              required
              className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink min-h-[40px]"
            />
          </label>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={connecting}
              className="w-full rounded-md bg-accent hover:bg-accent-hover disabled:opacity-60 text-on-accent text-xs font-semibold px-4 py-2 min-h-[40px] cursor-pointer"
            >
              {connecting ? 'Connecting…' : connected ? 'Reconnect' : 'Connect'}
            </button>
          </div>
          <label className="md:col-span-12 inline-flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
            <input
              type="checkbox"
              checked={rememberSession}
              onChange={(e) => setRememberSession(e.target.checked)}
              className="accent-red-600"
            />
            <span>Remember token for this browser tab only (sessionStorage; cleared when tab closes)</span>
          </label>
        </form>

        {error && <InlineAlert tone="danger" title="Connection failed">{error}</InlineAlert>}

        <div className="flex items-start gap-2.5 text-[11px] text-ink-muted rounded-md border border-hairline bg-surface-inset p-3.5">
          <ShieldCheck className="w-4 h-4 text-safe-ink shrink-0 mt-0.5" />
          <p>
            Bound strictly to <code className="font-mono text-ink">127.0.0.1</code> with constant-time Bearer token auth, brute-force throttling (15 bad tokens/min), loopback rate limits (120 req/min), strict CORS origin checks, <code className="font-mono text-ink">realpathSync</code> workspace confinement, and <code className="font-mono text-ink">shell: false</code> execution. Arbitrary shell commands are never exposed.
          </p>
        </div>
      </section>

      {/* Live Resource Telemetry & Capabilities */}
      {connected && capabilities && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="Installed Tools" value={counts.installed} sublabel={`of ${toolsList.length} adapters`} tone="safe" />
            <MetricTile label="Available" value={counts.available} sublabel="Install on demand (SHA-256)" />
            <MetricTile label="Missing Runtime" value={counts.missing} sublabel="Needs Python/Java/etc." />
            <MetricTile label="External Servers" value={counts.external} sublabel="Managed separately" />
          </div>

          {resources && (
            <section className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-accent-ink" />
                  <h2 className="text-sm font-semibold text-ink">Live Resource Monitor</h2>
                </div>
                <span className="font-mono text-[10px] text-ink-muted">
                  Refreshes every 5s · Rate limit: {resources.rateLimitPerMin}/min · Uptime: {resources.uptimeSec}s
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="rounded border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">CPU / Load</div>
                  <div className="font-mono text-ink mt-1">
                    {resources.cpuCores} cores · {resources.loadAvg1m}
                  </div>
                </div>
                <div className="rounded border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">System RAM</div>
                  <div className="font-mono text-ink mt-1">
                    {resources.ramUsedPercent}% ({formatBytes(resources.ramFreeBytes)} free)
                  </div>
                </div>
                <div className="rounded border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">Disk Free</div>
                  <div className="font-mono text-ink mt-1">{formatBytes(resources.diskFreeBytes)}</div>
                </div>
                <div className="rounded border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">Engine RSS</div>
                  <div className="font-mono text-ink mt-1">{formatBytes(resources.processRssBytes)}</div>
                </div>
                <div className="rounded border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">Active Jobs</div>
                  <div className="font-mono text-ink mt-1">
                    {resources.activeRuns} / {resources.maxConcurrentRuns} max
                  </div>
                </div>
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-ink">OS-Dependent Execution Adapters ({toolsList.length})</h2>
            <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="border-b border-hairline bg-surface-inset font-mono text-[10px] uppercase text-ink-muted">
                  <tr>
                    <th className="py-2.5 px-4">Tool</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Version</th>
                    <th className="py-2.5 px-4">Details</th>
                    <th className="py-2.5 px-4 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {toolsList.map((t) => {
                    const meta = ENGINE_STATE_META[t.state];
                    return (
                      <tr key={t.id} className="hover:bg-surface-raised">
                        <td className="py-2.5 px-4 font-medium text-ink">{t.name}</td>
                        <td className="py-2.5 px-4">
                          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-ink-muted">{t.version || '—'}</td>
                        <td className="py-2.5 px-4 text-ink-muted max-w-sm truncate">{t.statusMessage}</td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => navigate(`/arsenal/${t.id}`)}
                            className="font-mono text-accent-ink hover:underline cursor-pointer"
                          >
                            Manage &rarr;
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-ink">Run History ({runs.length})</h2>
            {runs.length === 0 ? (
              <InlineAlert tone="info" title="No executions recorded yet">
                Run any installed tool from its Security Arsenal page to see live output and history here.
              </InlineAlert>
            ) : (
              <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface">
                {runs.slice(0, 20).map((r) => (
                  <div key={r.runId} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-ink-subtle" />
                        <span className="font-semibold text-ink">{r.toolName}</span>
                        <span className="font-mono text-ink-muted">{r.actionId}</span>
                        <StatusBadge
                          tone={
                            r.status === 'completed'
                              ? 'safe'
                              : r.status === 'running'
                                ? 'info'
                                : r.status === 'cancelled'
                                  ? 'warn'
                                  : 'danger'
                          }
                        >
                          {r.status}
                        </StatusBadge>
                      </div>
                      <div className="font-mono text-[10px] text-ink-muted truncate">{r.commandPreview}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {r.status === 'running' && (
                        <button
                          type="button"
                          onClick={() => void cancelRun(r.runId)}
                          className="inline-flex items-center gap-1 rounded border border-danger-border bg-danger-soft text-danger-ink px-2.5 py-1 text-[11px] cursor-pointer"
                        >
                          <Square className="w-3 h-3" /> Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/arsenal/${r.toolId}`)}
                        className="font-mono text-accent-ink hover:underline cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Browser-Native Web Worker Proof */}
      <BrowserWorkerLab />

      {/* Honest Platform Capability Boundaries */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Platform Capabilities &amp; Limitations</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-md border border-hairline bg-surface p-4 space-y-1.5">
            <div className="font-semibold text-ink">Windows (Primary Target)</div>
            <p className="text-ink-3 leading-relaxed">
              One-command PowerShell launcher (<code>engine.ps1</code>) downloads a self-contained Node 22 SEA executable into <code>%LOCALAPPDATA%\Credentia\Engine</code>. Unsigned builds trigger SmartScreen warnings until code-signed.
            </p>
          </div>
          <div className="rounded-md border border-hairline bg-surface p-4 space-y-1.5">
            <div className="font-semibold text-ink">Linux / macOS (Planned)</div>
            <p className="text-ink-3 leading-relaxed">
              POSIX launcher (<code>engine.sh</code>) uses identical SHA-256 verification. eBPF sensors (Falco, Tetragon) require Linux kernels; macOS Gatekeeper requires notarized Developer ID signing for warning-free launch.
            </p>
          </div>
          <div className="rounded-md border border-hairline bg-surface p-4 space-y-1.5">
            <div className="font-semibold text-ink">iOS &amp; Browser-Only Devices</div>
            <p className="text-ink-3 leading-relaxed flex items-start gap-1.5">
              <Smartphone className="w-3.5 h-3.5 mt-0.5 shrink-0 text-ink-muted" />
              <span>
                iOS sandboxing prohibits unrestricted native CLI binaries. Use Credentia’s 53 browser-native utilities and Web Worker lab directly without installing anything.
              </span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

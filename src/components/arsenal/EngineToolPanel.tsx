import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  Play,
  RefreshCw,
  AlertTriangle,
  Square,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';
import type { InstallResult, RunRecord, ToolRuntimeState } from '../../../engine/types';
import { useEngine } from '../../context/EngineContext';
import { streamRunEvents } from '../../utils/engineClient';
import { navigate } from '../../utils/router';
import { CopyButton, InlineAlert, StatusBadge } from '../ui/WorkbenchUI';

export const ENGINE_STATE_META: Record<
  ToolRuntimeState,
  { label: string; tone: 'safe' | 'info' | 'warn' | 'danger' | 'neutral' }
> = {
  installed: { label: 'Installed', tone: 'safe' },
  available: { label: 'Available', tone: 'info' },
  missing_dependency: { label: 'Missing Dep', tone: 'warn' },
  permission_required: { label: 'Permission Req', tone: 'warn' },
  unsupported: { label: 'Unsupported', tone: 'neutral' },
  external_server: { label: 'External Server', tone: 'neutral' },
};

interface EngineToolPanelProps {
  toolId: string;
  toolName: string;
}

export const EngineToolPanel: React.FC<EngineToolPanelProps> = ({ toolId, toolName }) => {
  const {
    connected,
    engineUrl,
    token,
    toolsById,
    runs,
    refresh,
    installTool,
    startRun,
    cancelRun,
  } = useEngine();

  const status = toolsById[toolId];
  const toolRuns = useMemo(() => runs.filter((r) => r.toolId === toolId), [runs, toolId]);

  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [authConfirmed, setAuthConfirmed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installResult, setInstallResult] = useState<InstallResult | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [liveStdout, setLiveStdout] = useState('');
  const [liveStderr, setLiveStderr] = useState('');
  const [liveRun, setLiveRun] = useState<RunRecord | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  useEffect(() => {
    if (!status?.actions?.length) return;
    if (!status.actions.some((a) => a.id === selectedActionId)) {
      const first = status.actions[0];
      setSelectedActionId(first.id);
      const defaults: Record<string, unknown> = {};
      for (const p of first.params) {
        if (p.defaultValue !== undefined) defaults[p.name] = p.defaultValue;
      }
      setParams(defaults);
    }
  }, [selectedActionId, status]);

  useEffect(() => {
    if (!connected || !token || !activeRunId) return;
    const stop = streamRunEvents(
      engineUrl,
      token,
      activeRunId,
      (evt) => {
        if (evt.type === 'snapshot' && evt.record) {
          setLiveRun(evt.record);
          setLiveStdout(evt.record.stdoutTail || '');
          setLiveStderr(evt.record.stderrTail || '');
        } else if (evt.type === 'stdout' && evt.chunk) {
          setLiveStdout((prev) => prev + evt.chunk);
        } else if (evt.type === 'stderr' && evt.chunk) {
          setLiveStderr((prev) => prev + evt.chunk);
        } else if (evt.type === 'done' && evt.record) {
          setLiveRun(evt.record);
          setActiveRunId(null);
          void refresh(false);
        }
      },
      (err) => {
        setRunError(err.message);
        setActiveRunId(null);
      }
    );
    return stop;
  }, [activeRunId, connected, engineUrl, refresh, token]);

  const currentAction = status?.actions.find((a) => a.id === selectedActionId);

  const handleInstall = async () => {
    setInstalling(true);
    setInstallResult(null);
    try {
      const res = await installTool(toolId);
      setInstallResult(res);
      if (res.ok) toast.success(res.message);
      else toast.info(res.message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Install failed.');
    } finally {
      setInstalling(false);
    }
  };

  const handleRun = async () => {
    if (!currentAction) return;
    setRunError(null);
    setLiveStdout('');
    setLiveStderr('');
    setLiveRun(null);
    try {
      const { runId, run } = await startRun(toolId, {
        actionId: currentAction.id,
        params,
        authorizationConfirmed: authConfirmed,
      });
      setLiveRun(run);
      setActiveRunId(runId);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Failed to start execution.');
    }
  };

  const handleCancel = async () => {
    if (!activeRunId) return;
    try {
      await cancelRun(activeRunId);
      toast.info('Cancellation requested.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Cancel failed.');
    }
  };

  if (!connected) {
    return (
      <section className="rounded-lg border border-hairline bg-surface p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-accent-ink shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-ink">Credentia Local Engine Execution</h2>
              <p className="text-xs text-ink-muted">
                Connect your loopback engine (`npm run engine`) to detect {toolName}, install verified releases, and stream real execution output.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/engine')}
            className="rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-3.5 py-2 cursor-pointer min-h-[38px] shrink-0"
          >
            Connect Engine
          </button>
        </div>
      </section>
    );
  }

  if (!status) {
    return (
      <InlineAlert tone="info" title="No engine adapter registered">
        Credentia Local Engine is connected, but no adapter exists yet for {toolName}.
      </InlineAlert>
    );
  }

  const meta = ENGINE_STATE_META[status.state];
  const needsAuth = Boolean(currentAction?.requiresTargetAuth);
  const canExecute =
    status.executable &&
    (status.state === 'installed' || status.state === 'permission_required') &&
    Boolean(currentAction) &&
    (!needsAuth || authConfirmed) &&
    !activeRunId;

  return (
    <section className="rounded-lg border border-strong bg-surface p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Cpu className="w-4 h-4 text-accent-ink" />
            <h2 className="text-base font-semibold text-ink">Local Engine Control</h2>
            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
            {status.version && <StatusBadge tone="neutral">v{status.version}</StatusBadge>}
            {status.featuredAdapter && <StatusBadge tone="safe">Full Adapter</StatusBadge>}
          </div>
          <p className="text-xs text-ink-muted">{status.statusMessage}</p>
        </div>

        <button
          type="button"
          onClick={() => void refresh(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:border-strong px-3 py-1.5 text-xs text-ink-2 hover:text-ink cursor-pointer min-h-[34px]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Re-check</span>
        </button>
      </div>

      {/* Install / Missing / External server notices */}
      {status.state === 'external_server' && (
        <InlineAlert tone="warn" title="External Server Platform — Not Auto-Executed">
          {status.installNotes}
        </InlineAlert>
      )}

      {(status.state === 'available' || status.state === 'missing_dependency') && (
        <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-ink-2">
              {status.canAutoInstall
                ? 'Official GitHub release with SHA-256 checksum verification is available.'
                : 'Install locally using your OS package manager, then click Re-check.'}
            </div>
            {status.canAutoInstall && (
              <button
                type="button"
                disabled={installing}
                onClick={handleInstall}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-60 text-on-accent text-xs font-semibold px-3.5 py-2 cursor-pointer min-h-[36px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{installing ? 'Verifying & Installing…' : 'Install Verified Release'}</span>
              </button>
            )}
          </div>
          {status.recommendedInstallCommand && (
            <div className="flex items-center justify-between gap-2 rounded border border-hairline bg-surface px-3 py-2">
              <code className="font-mono text-[11px] text-ink break-all">
                {status.recommendedInstallCommand}
              </code>
              <CopyButton text={status.recommendedInstallCommand} />
            </div>
          )}
          {installResult && (
            <InlineAlert tone={installResult.ok ? 'safe' : 'warn'} title={installResult.ok ? 'Installed & Verified' : 'Install Note'}>
              {installResult.message}
              {installResult.checksumSha256 && (
                <div className="font-mono text-[10px] mt-1 break-all">SHA-256: {installResult.checksumSha256}</div>
              )}
            </InlineAlert>
          )}
        </div>
      )}

      {/* Action runner */}
      {status.executable && status.actions.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1.5">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-muted">Action</span>
              <select
                value={selectedActionId}
                onChange={(e) => {
                  const next = status.actions.find((a) => a.id === e.target.value);
                  setSelectedActionId(e.target.value);
                  const defaults: Record<string, unknown> = {};
                  for (const p of next?.params || []) {
                    if (p.defaultValue !== undefined) defaults[p.name] = p.defaultValue;
                  }
                  setParams(defaults);
                  setAuthConfirmed(false);
                }}
                className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 text-xs text-ink min-h-[38px]"
              >
                {status.actions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
            {currentAction && (
              <div className="flex items-end text-xs text-ink-muted pb-1">{currentAction.description}</div>
            )}
          </div>

          {currentAction && currentAction.params.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentAction.params.map((p) => {
                if (p.type === 'select') {
                  return (
                    <label key={p.name} className="space-y-1.5">
                      <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                        {p.label}
                      </span>
                      <select
                        value={String(params[p.name] ?? p.defaultValue ?? '')}
                        onChange={(e) => setParams((prev) => ({ ...prev, [p.name]: e.target.value }))}
                        className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 text-xs text-ink min-h-[38px]"
                      >
                        {(p.options || []).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }
                if (p.type === 'boolean') {
                  return (
                    <label key={p.name} className="flex items-center gap-2 text-xs text-ink-2 pt-5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(params[p.name])}
                        onChange={(e) => setParams((prev) => ({ ...prev, [p.name]: e.target.checked }))}
                        className="accent-red-600"
                      />
                      <span>{p.label}</span>
                    </label>
                  );
                }
                return (
                  <label key={p.name} className="space-y-1.5">
                    <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      {p.label}
                      {p.required ? ' *' : ''}
                    </span>
                    <input
                      type={p.type === 'number' ? 'number' : 'text'}
                      min={p.min}
                      max={p.max}
                      value={String(params[p.name] ?? '')}
                      placeholder={p.placeholder}
                      onChange={(e) =>
                        setParams((prev) => ({
                          ...prev,
                          [p.name]: p.type === 'number' ? Number(e.target.value) : e.target.value,
                        }))
                      }
                      className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink min-h-[38px]"
                    />
                  </label>
                );
              })}
            </div>
          )}

          {needsAuth && (
            <label className="flex items-start gap-2.5 rounded-md border border-warn-border bg-warn-soft/30 p-3 text-xs text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={authConfirmed}
                onChange={(e) => setAuthConfirmed(e.target.checked)}
                className="accent-red-600 mt-0.5"
              />
              <span>
                <AlertTriangle className="w-3.5 h-3.5 inline mr-1 text-warn-ink" />
                I confirm I own this target or have explicit written authorization covering active scan traffic against the specified scope.
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canExecute}
              onClick={handleRun}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent text-xs font-semibold px-4 py-2 min-h-[38px] cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run {toolName}</span>
            </button>
            {activeRunId && (
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1.5 rounded-md border border-danger-border bg-danger-soft text-danger-ink text-xs font-semibold px-3.5 py-2 min-h-[38px] cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        </div>
      )}

      {runError && <InlineAlert tone="danger" title="Execution error">{runError}</InlineAlert>}

      {/* Live Output & Structured Summary */}
      {(liveRun || liveStdout || liveStderr) && (
        <div className="space-y-3 pt-2 border-t border-hairline">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-mono">
              <Terminal className="w-3.5 h-3.5 text-accent-ink" />
              <span className="text-ink-2">
                {liveRun ? `${liveRun.status.toUpperCase()}${liveRun.exitCode !== null ? ` (exit ${liveRun.exitCode})` : ''}` : 'Output'}
              </span>
            </div>
            {liveRun?.durationMs !== null && liveRun?.durationMs !== undefined && (
              <span className="font-mono text-[11px] text-ink-muted">{(liveRun.durationMs / 1000).toFixed(2)}s</span>
            )}
          </div>

          {liveRun?.summary && (
            <div className="rounded-md border border-safe-border bg-surface-inset p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-safe-ink">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Structured Report ({liveRun.summary.format}): {liveRun.summary.totalItems} item(s)
                </span>
              </div>
              {liveRun.summary.severityCounts && Object.keys(liveRun.summary.severityCounts).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(liveRun.summary.severityCounts).map(([sev, count]) => (
                    <StatusBadge key={sev} tone={sev === 'critical' || sev === 'high' ? 'danger' : sev === 'medium' ? 'warn' : 'neutral'}>
                      {sev}: {count}
                    </StatusBadge>
                  ))}
                </div>
              )}
              {liveRun.summary.highlights.length > 0 && (
                <ul className="font-mono text-[11px] text-ink-2 space-y-0.5 max-h-36 overflow-y-auto">
                  {liveRun.summary.highlights.map((h, i) => (
                    <li key={i} className="truncate">
                      • {h}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {liveStdout && (
            <pre className="rounded-md border border-hairline bg-surface-inset p-3 font-mono text-[11px] text-ink overflow-x-auto max-h-72 overflow-y-auto whitespace-pre-wrap break-words">
              {liveStdout}
            </pre>
          )}
          {liveStderr && (
            <pre className="rounded-md border border-warn-border bg-surface-inset p-3 font-mono text-[11px] text-warn-ink overflow-x-auto max-h-48 overflow-y-auto whitespace-pre-wrap break-words">
              {liveStderr}
            </pre>
          )}
        </div>
      )}

      {/* Per-tool Run History */}
      {toolRuns.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-hairline">
          <h3 className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Recent Runs ({toolRuns.length})</h3>
          <div className="divide-y divide-hairline rounded-md border border-hairline bg-surface-inset">
            {toolRuns.slice(0, 5).map((r) => (
              <button
                key={r.runId}
                type="button"
                onClick={() => {
                  setLiveRun(r);
                  setLiveStdout(r.stdoutTail);
                  setLiveStderr(r.stderrTail);
                }}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs hover:bg-surface cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="font-mono text-ink">{r.actionId}</span>
                  <span className="text-ink-muted ml-2 font-mono text-[10px] truncate">{r.startedAt.slice(0, 19).replace('T', ' ')}</span>
                </div>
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
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

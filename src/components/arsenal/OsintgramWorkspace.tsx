import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Database,
  Download,
  History,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useEngine } from '../../context/EngineContext';
import { navigate } from '../../utils/router';
import {
  osintgramApi,
  streamOsintgramRun,
  type OsintgramCommandEntryResult,
  type OsintgramCommandSpec,
  type OsintgramDossierSummary,
  type OsintgramEstimateResult,
  type OsintgramRunPayload,
  type OsintgramStatus,
} from '../../utils/osintgramClient';
import { CopyButton, InlineAlert, StatusBadge } from '../ui/WorkbenchUI';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const StructuredResultView: React.FC<{ entry: OsintgramCommandEntryResult }> = ({ entry }) => {
  const [showRaw, setShowRaw] = useState(false);

  if (entry.error) {
    return (
      <div className="rounded-md border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger-ink font-mono">
        {entry.error}
      </div>
    );
  }

  const res = entry.result;
  const rows = Array.isArray(res) ? res : null;
  const obj = !rows && res && typeof res === 'object' ? (res as Record<string, unknown>) : null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-muted">
        <span>
          API calls: {entry.api_calls} · Cache hits: {entry.cache_hits}
          {rows ? ` · ${rows.length} item${rows.length === 1 ? '' : 's'}` : ''}
        </span>
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          className="text-accent-ink hover:underline cursor-pointer"
        >
          {showRaw ? 'Structured view' : 'Raw JSON'}
        </button>
      </div>

      {showRaw ? (
        <pre className="rounded-md border border-hairline bg-surface-inset p-3 text-[11px] font-mono text-ink overflow-x-auto max-h-96">
          {JSON.stringify(res, null, 2)}
        </pre>
      ) : rows ? (
        rows.length === 0 ? (
          <p className="text-xs text-ink-muted italic">No public items returned.</p>
        ) : (
          <div className="rounded-md border border-hairline overflow-x-auto max-h-80">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-inset text-ink-muted font-mono text-[10px] uppercase">
                <tr>
                  <th className="px-3 py-2 w-10">#</th>
                  {typeof rows[0] === 'object' && rows[0] !== null ? (
                    Object.keys(rows[0] as Record<string, unknown>)
                      .slice(0, 6)
                      .map((k) => (
                        <th key={k} className="px-3 py-2 whitespace-nowrap">
                          {k}
                        </th>
                      ))
                  ) : (
                    <th className="px-3 py-2">Value</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.slice(0, 200).map((row, idx) => (
                  <tr key={idx} className="hover:bg-surface-raised">
                    <td className="px-3 py-1.5 font-mono text-ink-muted">{idx + 1}</td>
                    {typeof row === 'object' && row !== null ? (
                      Object.keys(rows[0] as Record<string, unknown>)
                        .slice(0, 6)
                        .map((k) => {
                          const v = (row as Record<string, unknown>)[k];
                          const text =
                            v === null || v === undefined
                              ? '—'
                              : typeof v === 'object'
                                ? JSON.stringify(v)
                                : String(v);
                          return (
                            <td key={k} className="px-3 py-1.5 text-ink-2 break-all max-w-[260px]">
                              {text.length > 140 ? `${text.slice(0, 140)}…` : text}
                            </td>
                          );
                        })
                    ) : (
                      <td className="px-3 py-1.5 text-ink-2 break-all">{String(row)}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 200 && (
              <div className="px-3 py-2 text-[11px] text-ink-muted border-t border-hairline bg-surface-inset">
                Showing first 200 of {rows.length} rows — export JSON/CSV for the complete result.
              </div>
            )}
          </div>
        )
      ) : obj ? (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {Object.entries(obj).map(([k, v]) => (
            <div key={k} className="rounded-md border border-hairline bg-surface-inset px-3 py-2">
              <dt className="font-mono text-[10px] uppercase text-ink-muted">{k}</dt>
              <dd className="text-ink-2 break-all mt-0.5">
                {v === null || v === undefined
                  ? '—'
                  : typeof v === 'object'
                    ? JSON.stringify(v).slice(0, 260)
                    : String(v)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="text-xs font-mono text-ink-2">{String(res)}</div>
      )}
    </div>
  );
};

export const OsintgramWorkspace: React.FC = () => {
  const { connected, engineUrl, token } = useEngine();

  const [status, setStatus] = useState<OsintgramStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installSteps, setInstallSteps] = useState<string[]>([]);

  const [commands, setCommands] = useState<OsintgramCommandSpec[]>([]);
  const [commandSource, setCommandSource] = useState<string>('');
  const [commandQuery, setCommandQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('All');
  const [selected, setSelected] = useState<Record<string, boolean>>({ get_user_info: true });
  const [paramValues, setParamValues] = useState<Record<string, Record<string, string>>>({});

  const [target, setTarget] = useState('');
  const [backend, setBackend] = useState<'auto' | 'hikerapi' | 'instagrapi'>('auto');
  const [maxCalls, setMaxCalls] = useState('50');
  const [authorized, setAuthorized] = useState(false);

  const [hikerInput, setHikerInput] = useState('');
  const [savingToken, setSavingToken] = useState(false);
  const [balanceInfo, setBalanceInfo] = useState<{ requests: number; amount?: number; currency?: string } | null>(null);

  const [estimate, setEstimate] = useState<OsintgramEstimateResult | null>(null);
  const [estimating, setEstimating] = useState(false);

  const [cacheInfo, setCacheInfo] = useState<{ entries: number; sizeBytes: number } | null>(null);
  const [dossiers, setDossiers] = useState<OsintgramDossierSummary[]>([]);

  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [liveLog, setLiveLog] = useState<string[]>([]);
  const [liveCalls, setLiveCalls] = useState(0);
  const [liveCacheHits, setLiveCacheHits] = useState(0);
  const [runError, setRunError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<OsintgramRunPayload | null>(null);
  const stopStreamRef = useRef<(() => void) | null>(null);

  const refreshAll = useCallback(async () => {
    if (!connected || !token) return;
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const st = await osintgramApi.status(engineUrl, token);
      setStatus(st);
      if (st.repoInstalled) {
        const [cmdRes, cStats, dRes] = await Promise.all([
          osintgramApi.commands(engineUrl, token).catch(() => null),
          osintgramApi.cacheStats(engineUrl, token).catch(() => null),
          osintgramApi.listDossiers(engineUrl, token).catch(() => null),
        ]);
        if (cmdRes?.ok) {
          setCommands(cmdRes.commands);
          setCommandSource(cmdRes.source);
        }
        if (cStats?.ok) setCacheInfo({ entries: cStats.entries, sizeBytes: cStats.sizeBytes });
        if (dRes?.ok) setDossiers(dRes.dossiers);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to reach Osintgram engine endpoints.');
    } finally {
      setLoadingStatus(false);
    }
  }, [connected, engineUrl, token]);

  useEffect(() => {
    void refreshAll();
    return () => {
      stopStreamRef.current?.();
    };
  }, [refreshAll]);

  const groups = useMemo(() => {
    const set = new Set(commands.map((c) => c.group));
    return ['All', ...Array.from(set)];
  }, [commands]);

  const filteredCommands = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    return commands.filter((c) => {
      if (groupFilter !== 'All' && c.group !== groupFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q)
      );
    });
  }, [commandQuery, commands, groupFilter]);

  const selectedCalls = useMemo(() => {
    return commands
      .filter((c) => selected[c.name])
      .map((c) => {
        const args: Record<string, unknown> = {};
        const entered = paramValues[c.name] || {};
        for (const p of c.params) {
          const raw = entered[p.name];
          if (raw !== undefined && raw !== '') {
            args[p.name] = p.type === 'integer' ? Number(raw) : raw;
          }
        }
        return { name: c.name, args };
      });
  }, [commands, paramValues, selected]);

  const needsTarget = useMemo(() => {
    return commands.some((c) => selected[c.name] && c.needsTarget);
  }, [commands, selected]);

  const handleInstall = async () => {
    setInstalling(true);
    setInstallSteps([]);
    setStatusError(null);
    try {
      const res = await osintgramApi.install(engineUrl, token);
      setInstallSteps(res.steps || []);
      setStatus(res.status);
      if (!res.ok) {
        setStatusError(res.error || 'Base-mode installation failed.');
        toast.error(res.error || 'Base-mode installation failed.');
      } else {
        toast.success('Osintgram Base mode installed in isolated Python venv');
        await refreshAll();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Installation error.';
      setStatusError(msg);
      toast.error(msg);
    } finally {
      setInstalling(false);
    }
  };

  const handleSaveToken = async () => {
    if (!hikerInput.trim()) return;
    setSavingToken(true);
    try {
      const res = await osintgramApi.saveHikerToken(engineUrl, token, hikerInput.trim(), true);
      setHikerInput('');
      setBalanceInfo(res.balance);
      toast.success(`Verified & saved locally (${res.maskedToken})`);
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to verify/save token.');
    } finally {
      setSavingToken(false);
    }
  };

  const handleVerifyBalance = async () => {
    try {
      const res = await osintgramApi.verifyHikerToken(engineUrl, token);
      setBalanceInfo(res.balance);
      toast.success(`HikerAPI quota: ${res.balance.requests} requests remaining`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Balance check failed.');
    }
  };

  const handleRemoveToken = async () => {
    try {
      await osintgramApi.deleteHikerToken(engineUrl, token);
      setBalanceInfo(null);
      toast.success('Removed local HikerAPI token');
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove token.');
    }
  };

  const handleEstimate = async () => {
    if (selectedCalls.length === 0) {
      toast.error('Select at least one command first.');
      return;
    }
    setEstimating(true);
    try {
      const cap = maxCalls.trim() ? Number(maxCalls) : null;
      const res = await osintgramApi.estimate(engineUrl, token, selectedCalls, cap && Number.isFinite(cap) ? cap : null);
      setEstimate(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Estimate failed.');
    } finally {
      setEstimating(false);
    }
  };

  const handleRun = async () => {
    if (!authorized) {
      toast.error('Confirm authorized public-information research before running.');
      return;
    }
    if (selectedCalls.length === 0) {
      toast.error('Select at least one Base-mode command.');
      return;
    }
    if (needsTarget && !target.trim()) {
      toast.error('Enter a public Instagram username for the selected commands.');
      return;
    }

    stopStreamRef.current?.();
    setRunning(true);
    setRunError(null);
    setLiveLog([]);
    setLiveCalls(0);
    setLiveCacheHits(0);
    setActiveResult(null);

    try {
      const cap = maxCalls.trim() ? Number(maxCalls) : null;
      const started = await osintgramApi.startRun(engineUrl, token, {
        target: needsTarget ? target.trim().replace(/^@/, '') : undefined,
        backend: backend === 'auto' ? null : backend,
        calls: selectedCalls,
        maxCalls: cap && Number.isFinite(cap) ? cap : null,
        saveDossier: true,
        authorizationConfirmed: true,
      });
      setActiveRunId(started.runId);
      setLiveLog([`Run ${started.runId} started (Base mode, no Ollama/AI)...`]);

      stopStreamRef.current = streamOsintgramRun(
        engineUrl,
        token,
        started.runId,
        (evt) => {
          if (evt.type === 'api_call') {
            if (typeof evt.callCount === 'number') setLiveCalls(evt.callCount);
            if (typeof evt.cacheHits === 'number') setLiveCacheHits(evt.cacheHits);
            setLiveLog((prev) =>
              [...prev, `[${evt.status}] ${evt.method || 'api'}${evt.error ? ` — ${evt.error}` : ''}`].slice(-80)
            );
          } else if (evt.type === 'command_start') {
            setLiveLog((prev) => [...prev, `→ Running ${evt.command} (${(evt.index ?? 0) + 1}/${evt.total})`].slice(-80));
          } else if (evt.type === 'command_done' && evt.entry) {
            setLiveLog((prev) =>
              [...prev, `✓ ${evt.entry!.name}: ${evt.entry!.error ? `error (${evt.entry!.error})` : 'ok'}`].slice(-80)
            );
          } else if (evt.type === 'done' && evt.run) {
            setActiveResult(evt.run);
            setLiveCalls(evt.run.api_calls_total);
            setLiveCacheHits(evt.run.cache_hits_total);
            setLiveLog((prev) => [...prev, 'Run completed and saved locally to dossier/.'].slice(-80));
            void refreshAll();
          } else if (evt.type === 'cancelled') {
            setRunError(evt.error || 'Execution cancelled by user.');
            setLiveLog((prev) => [...prev, 'Cancelled by user.'].slice(-80));
          } else if (evt.type === 'error') {
            setRunError(evt.error || 'Execution failed.');
            setLiveLog((prev) => [...prev, `Error: ${evt.error || 'Execution failed.'}`].slice(-80));
          } else if (evt.type === 'stream_end') {
            setRunning(false);
            setActiveRunId(null);
            stopStreamRef.current?.();
          }
        },
        (err) => {
          setRunError(err.message);
          setRunning(false);
          setActiveRunId(null);
        }
      );
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Failed to start Osintgram run.');
      setRunning(false);
    }
  };

  const handleCancel = async () => {
    if (!activeRunId) return;
    try {
      await osintgramApi.cancelRun(engineUrl, token, activeRunId);
      toast.info('Cancellation requested — stopping upstream API loop');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Cancel failed.');
    }
  };

  const handleExport = async (format: 'json' | 'csv' | 'html') => {
    if (!activeResult) return;
    try {
      const res = await osintgramApi.exportRun(engineUrl, token, format, activeResult);
      triggerDownload(res.filename, res.content, res.mimeType);
      toast.success(`Exported ${res.filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleClearCache = async () => {
    try {
      const res = await osintgramApi.cacheClear(engineUrl, token);
      toast.success(`Cleared ${res.deleted} cached SQLite entries`);
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clear cache.');
    }
  };

  const handleLoadDossier = async (d: OsintgramDossierSummary) => {
    try {
      const res = await osintgramApi.getDossier(engineUrl, token, d.target, d.id);
      setActiveResult(res.dossier);
      toast.success(`Loaded saved dossier for @${d.target}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to open dossier.');
    }
  };

  const handleDeleteDossier = async (d: OsintgramDossierSummary) => {
    try {
      await osintgramApi.deleteDossier(engineUrl, token, d.target, d.id);
      toast.success('Deleted saved dossier');
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete dossier.');
    }
  };

  return (
    <section className="space-y-6" aria-label="Osintgram Base-Mode Workspace">
      {/* Ethical, Backend & GPL-3.0 Disclosure */}
      <InlineAlert tone="warn" title="Authorized public-information research only · GPL-3.0">
        Credentia executes the unmodified upstream <strong>Datalux/Osintgram</strong> v2.x Python service layer in{' '}
        <strong>Base mode only</strong> (Ollama/AI is completely optional and never installed). All credentials, SQLite
        caches, and research dossiers stay strictly on your machine inside <code>~/.credentia/osintgram/</code>{' '}
        (<code>chmod 0600</code>) and are never sent to the hosted dashboard. Private-profile access, authentication
        bypass, and credential theft are strictly unsupported. Licensed under <strong>GPL-3.0</strong> (© Giuseppe
        Criscione / Datalux).
      </InlineAlert>

      {/* Engine Connection Gate */}
      {!connected ? (
        <div className="rounded-lg border border-hairline bg-surface p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">Connect Credentia Local Engine</h2>
              <p className="text-xs text-ink-3 mt-1">
                Osintgram runs locally inside an isolated Python 3.10+ virtual environment on Windows, Linux, or macOS.
                Start <code>npm run engine</code> and connect using your loopback Bearer token.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/engine')}
              className="rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-4 py-2 min-h-[38px] cursor-pointer"
            >
              Open Local Engine
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 1. Environment & Isolated Base-Mode Install */}
          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-ink">Local Runtime (Base Mode)</h2>
                {status?.ready ? (
                  <StatusBadge tone="safe">Ready</StatusBadge>
                ) : (
                  <StatusBadge tone="warn">Setup Required</StatusBadge>
                )}
                <StatusBadge tone="neutral">No Ollama / AI</StatusBadge>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshAll()}
                  disabled={loadingStatus}
                  className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:border-strong px-3 py-1.5 text-xs text-ink-2 cursor-pointer min-h-[36px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleInstall()}
                  disabled={installing || (status?.pythonAvailable && !status.pythonCompatible)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent text-xs font-semibold px-3.5 py-1.5 cursor-pointer min-h-[36px]"
                >
                  {installing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>{status?.ready ? 'Re-verify Base Mode' : 'Install Base Mode'}</span>
                </button>
              </div>
            </div>

            {statusError && (
              <div className="rounded-md border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger-ink">
                {statusError}
              </div>
            )}

            {status && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-md border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">Python</div>
                  <div className="font-medium text-ink mt-0.5 flex items-center gap-1">
                    {status.pythonCompatible ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-safe-ink" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-danger-ink" />
                    )}
                    <span>{status.pythonVersion || 'Not found'}</span>
                  </div>
                </div>
                <div className="rounded-md border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">Upstream Repo</div>
                  <div className="font-medium text-ink mt-0.5">
                    {status.repoInstalled ? 'Cloned (GPL-3.0)' : 'Not cloned yet'}
                  </div>
                </div>
                <div className="rounded-md border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">Isolated venv</div>
                  <div className="font-medium text-ink mt-0.5">
                    {status.venvExists ? 'Active' : 'Will create on install'}
                  </div>
                </div>
                <div className="rounded-md border border-hairline bg-surface-inset p-3">
                  <div className="font-mono text-[10px] uppercase text-ink-muted">Base Packages</div>
                  <div className="font-medium text-ink mt-0.5">
                    {status.depsReady ? 'hikerapi / geopy / httpx' : 'Missing deps'}
                  </div>
                </div>
              </div>
            )}

            {installSteps.length > 0 && (
              <ul className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1 text-xs font-mono text-ink-2">
                {installSteps.map((s) => (
                  <li key={s}>✓ {s}</li>
                ))}
              </ul>
            )}
          </div>

          {/* 2. Local-Only Backend Credentials & Cost Disclosure */}
          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-accent-ink" />
                <h2 className="text-base font-semibold text-ink">Local Backend Configuration</h2>
              </div>
              {status?.credentials?.defaultBackend && (
                <StatusBadge tone="safe">Active: {status.credentials.defaultBackend}</StatusBadge>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* HikerAPI */}
              <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">HikerAPI (Recommended · Paid)</span>
                  <StatusBadge tone="info">All 29 Commands</StatusBadge>
                </div>
                <p className="text-ink-3 leading-relaxed">
                  Third-party API billed per non-cached request; requires no personal Instagram account. Token is
                  verified via free <code>/sys/balance</code> and saved strictly to your local machine (
                  <code>0600</code>).
                </p>

                {status?.credentials?.hikerapi.configured ? (
                  <div className="space-y-2">
                    <div className="font-mono text-ink-2">
                      Stored ({status.credentials.hikerapi.source}):{' '}
                      <strong>{status.credentials.hikerapi.maskedToken}</strong>
                    </div>
                    {balanceInfo && (
                      <div className="text-safe-ink font-mono">
                        Quota: {balanceInfo.requests} requests
                        {balanceInfo.amount != null ? ` (${balanceInfo.amount} ${balanceInfo.currency || ''})` : ''}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleVerifyBalance()}
                        className="rounded-md border border-hairline bg-surface hover:border-strong px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[34px]"
                      >
                        Check Quota (Free)
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveToken()}
                        className="rounded-md border border-danger-border bg-danger-soft px-3 py-1.5 text-xs text-danger-ink cursor-pointer min-h-[34px]"
                      >
                        Remove Token
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      value={hikerInput}
                      onChange={(e) => setHikerInput(e.target.value)}
                      placeholder="Paste HikerAPI token (sent only to 127.0.0.1)"
                      aria-label="HikerAPI token"
                      className="flex-1 rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-strong"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveToken()}
                      disabled={savingToken || !hikerInput.trim() || !status?.repoInstalled}
                      className="rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-semibold px-3.5 py-2 text-xs cursor-pointer min-h-[36px]"
                    >
                      {savingToken ? 'Verifying…' : 'Verify & Save'}
                    </button>
                  </div>
                )}
              </div>

              {/* instagrapi */}
              <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">instagrapi (Free · Higher Risk)</span>
                  <StatusBadge tone="warn">27/29 Commands</StatusBadge>
                </div>
                <p className="text-ink-3 leading-relaxed">
                  Uses a <strong>secondary</strong> Instagram account via one-time terminal login (never your primary
                  account). Carries higher rate-limit/flagging risk and does not support{' '}
                  <code>get_suggested_profiles</code> or <code>get_account_about</code>.
                </p>
                <div className="text-ink-2 font-mono">
                  Session: {status?.credentials?.instagrapi.sessionExists ? 'Present locally' : 'Not created'}
                </div>
                {status?.instagrapiLoginCommand && (
                  <div className="rounded-md border border-hairline bg-surface px-3 py-2 flex items-center justify-between gap-2">
                    <code className="font-mono text-[11px] text-ink truncate">{status.instagrapiLoginCommand}</code>
                    <CopyButton text={status.instagrapiLoginCommand} />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 3. Target, Commands, Cost Estimate & Execution */}
          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="font-mono text-[11px] uppercase text-ink-muted">
                  Public Target Username {needsTarget ? '*' : '(optional)'}
                </label>
                <input
                  type="text"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="username (without @)"
                  aria-label="Target Instagram username"
                  className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-strong"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-mono text-[11px] uppercase text-ink-muted">Backend</label>
                <select
                  value={backend}
                  onChange={(e) => setBackend(e.target.value as 'auto' | 'hikerapi' | 'instagrapi')}
                  aria-label="Osintgram backend"
                  className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-strong"
                >
                  <option value="auto">Auto (prefer HikerAPI)</option>
                  <option value="hikerapi">HikerAPI only</option>
                  <option value="instagrapi">instagrapi only</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-mono text-[11px] uppercase text-ink-muted">Max Real API Requests</label>
                <input
                  type="number"
                  min={1}
                  max={2000}
                  value={maxCalls}
                  onChange={(e) => setMaxCalls(e.target.value)}
                  aria-label="Maximum API requests cap"
                  className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-strong"
                />
              </div>
            </div>

            {/* Command Search & Filter */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  Base-Mode Commands ({commands.length})
                  {commandSource && (
                    <span className="ml-2 font-mono text-[10px] text-ink-muted font-normal">
                      source: {commandSource}
                    </span>
                  )}
                </h3>
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={commandQuery}
                    onChange={(e) => setCommandQuery(e.target.value)}
                    placeholder="Filter commands..."
                    aria-label="Filter Osintgram commands"
                    className="w-full rounded-md border border-hairline bg-surface-inset pl-8 pr-3 py-1.5 text-xs text-ink focus:outline-none focus:border-strong"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {groups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGroupFilter(g)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium border cursor-pointer min-h-[30px] ${
                      groupFilter === g
                        ? 'border-accent bg-accent/15 text-accent-ink'
                        : 'border-hairline bg-surface-inset text-ink-3 hover:text-ink'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              {commands.length === 0 ? (
                <div className="rounded-md border border-dashed border-hairline bg-surface-inset p-4 text-xs text-ink-muted">
                  Install Base Mode above to load all 29 verified upstream commands from{' '}
                  <code>Datalux/Osintgram</code>.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {filteredCommands.map((cmd) => {
                    const checked = Boolean(selected[cmd.name]);
                    return (
                      <div
                        key={cmd.name}
                        className={`rounded-md border p-3 space-y-2 transition-colors ${
                          checked ? 'border-accent-border bg-surface-raised' : 'border-hairline bg-surface-inset'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelected((prev) => ({ ...prev, [cmd.name]: e.target.checked }))
                            }
                            className="accent-red-600 mt-0.5"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <code className="text-xs font-semibold text-ink">{cmd.name}</code>
                              {!cmd.needsTarget && <StatusBadge tone="safe">No Target</StatusBadge>}
                              {cmd.hikerOnly && <StatusBadge tone="warn">HikerAPI only</StatusBadge>}
                            </div>
                            <p className="text-[11px] text-ink-3 leading-relaxed mt-0.5">{cmd.description}</p>
                          </div>
                        </label>

                        {checked && cmd.params.length > 0 && (
                          <div className="pl-6 space-y-2 pt-1 border-t border-hairline/70">
                            {cmd.params.map((p) => (
                              <div key={p.name} className="space-y-0.5">
                                <label className="font-mono text-[10px] text-ink-muted">
                                  {p.name} {p.default != null ? `(default: ${p.default})` : ''}
                                </label>
                                {p.choices ? (
                                  <select
                                    value={paramValues[cmd.name]?.[p.name] ?? String(p.default ?? '')}
                                    onChange={(e) =>
                                      setParamValues((prev) => ({
                                        ...prev,
                                        [cmd.name]: { ...(prev[cmd.name] || {}), [p.name]: e.target.value },
                                      }))
                                    }
                                    className="w-full rounded border border-hairline bg-surface px-2 py-1 text-xs font-mono text-ink"
                                  >
                                    {p.choices.map((ch) => (
                                      <option key={ch} value={ch}>
                                        {ch}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type={p.type === 'integer' ? 'number' : 'text'}
                                    value={paramValues[cmd.name]?.[p.name] ?? ''}
                                    placeholder={p.default != null ? String(p.default) : p.description.slice(0, 48)}
                                    onChange={(e) =>
                                      setParamValues((prev) => ({
                                        ...prev,
                                        [cmd.name]: { ...(prev[cmd.name] || {}), [p.name]: e.target.value },
                                      }))
                                    }
                                    className="w-full rounded border border-hairline bg-surface px-2 py-1 text-xs font-mono text-ink"
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Authorization Gate & Controls */}
            <div className="space-y-3 border-t border-hairline pt-4">
              <label className="flex items-start gap-2.5 text-xs text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authorized}
                  onChange={(e) => setAuthorized(e.target.checked)}
                  className="accent-red-600 mt-0.5"
                />
                <span className="flex items-start gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-warn-ink shrink-0" />
                  <span>
                    I confirm this lookup is for <strong>authorized public-information research only</strong>. I will
                    not attempt private-profile access, authentication bypass, harassment, or credential theft.
                  </span>
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleEstimate()}
                  disabled={estimating || selectedCalls.length === 0 || !status?.repoInstalled}
                  className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised disabled:opacity-50 text-ink text-xs font-medium px-3.5 py-2 min-h-[38px] cursor-pointer"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>{estimating ? 'Estimating…' : `Estimate Requests (${selectedCalls.length})`}</span>
                </button>

                {!running ? (
                  <button
                    type="button"
                    onClick={() => void handleRun()}
                    disabled={!status?.ready || !authorized || selectedCalls.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent text-xs font-semibold px-4 py-2 min-h-[38px] cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Run Base Mode</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleCancel()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-danger-soft border border-danger-border text-danger-ink text-xs font-semibold px-4 py-2 min-h-[38px] cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Cancel Run</span>
                  </button>
                )}

                {estimate && (
                  <span className="text-xs font-mono text-ink-2">
                    Estimated range: <strong>{estimate.total_low}–{estimate.total_high}</strong> real API requests
                    (cached hits = 0)
                  </span>
                )}
              </div>
            </div>

            {/* Live Progress / Error */}
            {(running || liveLog.length > 0 || runError) && (
              <div className="space-y-2 border-t border-hairline pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-ink-muted">
                  <span className="flex items-center gap-1.5">
                    {running && <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-ink" />}
                    <span>{running ? 'Live execution stream' : 'Last execution log'}</span>
                  </span>
                  <span>
                    API calls: {liveCalls} · Cache hits: {liveCacheHits}
                  </span>
                </div>
                {runError && (
                  <div className="rounded-md border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger-ink flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{runError}</span>
                  </div>
                )}
                {liveLog.length > 0 && (
                  <pre className="rounded-md border border-hairline bg-surface-inset p-3 text-[11px] font-mono text-ink-2 overflow-x-auto max-h-48">
                    {liveLog.join('\n')}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* 4. Structured Results & Exports */}
          {activeResult && (
            <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Results: @{activeResult.target}
                  </h2>
                  <p className="text-xs font-mono text-ink-muted mt-0.5">
                    Backend: {activeResult.backend} · API calls: {activeResult.api_calls_total} · Cache hits:{' '}
                    {activeResult.cache_hits_total}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['json', 'csv', 'html'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => void handleExport(fmt)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-inset hover:bg-surface-raised px-3 py-1.5 text-xs font-mono uppercase text-ink cursor-pointer min-h-[34px]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{fmt}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {activeResult.results.map((entry) => (
                  <div key={entry.name} className="rounded-md border border-hairline bg-surface-inset/50 p-4 space-y-2.5">
                    <h3 className="font-mono text-xs font-semibold text-ink">{entry.name}</h3>
                    <StructuredResultView entry={entry} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Local Cache & Saved Dossiers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-hairline bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-accent-ink" />
                  <h3 className="text-sm font-semibold text-ink">SQLite Request Cache</h3>
                </div>
                <button
                  type="button"
                  onClick={() => void handleClearCache()}
                  disabled={!cacheInfo || cacheInfo.entries === 0}
                  className="inline-flex items-center gap-1 rounded-md border border-hairline bg-surface-inset hover:border-strong disabled:opacity-50 px-2.5 py-1 text-xs text-ink-2 cursor-pointer min-h-[32px]"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>
              <p className="text-xs text-ink-3 leading-relaxed">
                Caches raw responses locally in SQLite so repeated lookups do not bill HikerAPI quota twice.
              </p>
              <div className="text-xs font-mono text-ink-2">
                Entries: {cacheInfo?.entries ?? 0} · Size:{' '}
                {cacheInfo ? `${(cacheInfo.sizeBytes / 1024).toFixed(1)} KB` : '0 KB'}
              </div>
            </div>

            <div className="rounded-lg border border-hairline bg-surface p-5 space-y-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-accent-ink" />
                <h3 className="text-sm font-semibold text-ink">Saved Local Dossiers ({dossiers.length})</h3>
              </div>
              {dossiers.length === 0 ? (
                <p className="text-xs text-ink-muted">No saved local research dossiers yet.</p>
              ) : (
                <ul className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {dossiers.map((d) => (
                    <li
                      key={`${d.target}-${d.id}`}
                      className="rounded-md border border-hairline bg-surface-inset px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => void handleLoadDossier(d)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="font-mono font-semibold text-ink truncate">@{d.target}</div>
                        <div className="text-[10px] text-ink-muted">
                          {d.commands.length} cmd · {d.api_calls ?? 0} calls ·{' '}
                          {new Date(d.saved_at * 1000).toLocaleString()}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDossier(d)}
                        aria-label={`Delete dossier ${d.id}`}
                        className="text-ink-muted hover:text-danger-ink p-1.5 cursor-pointer min-h-[32px] min-w-[32px] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
};

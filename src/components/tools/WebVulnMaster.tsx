import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Play,
  Square,
  Download,
  Printer,
  Terminal,
  CheckCircle2,
  XCircle,
  Clock,
  SkipForward,
  Globe,
  Lock,
  Network,
  FileCode2,
  Search,
} from 'lucide-react';
import { useEngine } from '../../context/EngineContext';
import { useFileDrop } from '../../context/FileDropContext';
import {
  engineVulnMasterCancel,
  engineVulnMasterStart,
  engineVulnMasterTools,
  streamVulnMasterJob,
} from '../../utils/engineClient';
import {
  ASSESSMENT_PROFILE_META,
  buildPrintableHtmlReport,
  buildVulnReportCsv,
  SEVERITY_ORDER,
  type AssessmentFinding,
  type AssessmentProfile,
  type AssessmentReport,
  type FindingSeverity,
  type SuiteStatus,
  type TerminalLogEntry,
} from '../../utils/webVulnMaster';
import {
  ClearAction,
  CopyButton,
  EmptyState,
  FieldLabel,
  InlineAlert,
  MetricTile,
  PanelCard,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SEVERITY_BADGE: Record<FindingSeverity, 'danger' | 'warn' | 'info' | 'neutral'> = {
  critical: 'danger',
  high: 'danger',
  medium: 'warn',
  low: 'info',
  info: 'neutral',
};

const SUITE_ICON: Record<SuiteStatus['state'], React.ReactNode> = {
  pending: <Clock className="w-4 h-4 text-ink-muted" />,
  running: <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />,
  completed: <CheckCircle2 className="w-4 h-4 text-emerald-500" />,
  skipped: <SkipForward className="w-4 h-4 text-ink-muted" />,
  failed: <XCircle className="w-4 h-4 text-rose-500" />,
  cancelled: <Square className="w-4 h-4 text-amber-500" />,
};

function downloadFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const WebVulnMaster: React.FC = () => {
  const { connected, engineUrl, token } = useEngine();
  const { consumeForTool } = useFileDrop();

  const [urlInput, setUrlInput] = useState('');
  const [profile, setProfile] = useState<AssessmentProfile>('standard');
  const [authConfirmed, setAuthConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<AssessmentReport | null>(null);
  const [liveSuites, setLiveSuites] = useState<SuiteStatus[]>([]);
  const [liveLogs, setLiveLogs] = useState<TerminalLogEntry[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [cliTools, setCliTools] = useState<Record<string, string | null> | null>(null);

  const [viewTab, setViewTab] = useState<'summary' | 'findings' | 'terminal' | 'surface' | 'technical'>('summary');
  const [sevFilter, setSevFilter] = useState<FindingSeverity | 'all'>('all');
  const [groupMode, setGroupMode] = useState<'severity' | 'category'>('severity');
  const [searchQuery, setSearchQuery] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('web-vuln-master');
    if (dropped?.text) {
      const candidate = dropped.text.trim().split(/\s+/)[0];
      if (candidate) setUrlInput(candidate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumeForTool]);

  useEffect(() => {
    if (connected && engineUrl && token) {
      engineVulnMasterTools(engineUrl, token)
        .then((res) => setCliTools(res.tools))
        .catch(() => setCliTools(null));
    } else {
      setCliTools(null);
    }
  }, [connected, engineUrl, token]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      unsubRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (running && viewTab === 'terminal') {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [liveLogs, running, viewTab]);

  const stopAssessment = async () => {
    abortRef.current?.abort();
    unsubRef.current?.();
    unsubRef.current = null;
    if (activeJobId && connected && engineUrl && token) {
      await engineVulnMasterCancel(engineUrl, token, activeJobId).catch(() => {});
    }
    setActiveJobId(null);
    setRunning(false);
    setLiveLogs((prev) => [
      ...prev,
      { ts: new Date().toISOString(), suite: 'system', level: 'warn', line: 'Assessment cancelled by user.' },
    ]);
  };

  const startAssessment = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setError('Enter a target HTTP/HTTPS URL (e.g., https://example.com).');
      return;
    }
    if (profile === 'active' && !authConfirmed) {
      setError('Authorized Active mode requires checking the target ownership/authorization confirmation box.');
      return;
    }

    setError(null);
    setReport(null);
    setLiveSuites([]);
    setLiveLogs([]);
    setRunning(true);
    setViewTab('terminal');

    // Use Local Engine orchestrator when connected for real CLI streaming (Nuclei/FFUF/ZAP)
    if (connected && engineUrl && token) {
      try {
        const started = await engineVulnMasterStart(engineUrl, token, {
          url: trimmed,
          profile,
          authorizationConfirmed: authConfirmed,
        });
        setActiveJobId(started.jobId);
        unsubRef.current?.();
        unsubRef.current = streamVulnMasterJob(
          engineUrl,
          token,
          started.jobId,
          (evt) => {
            if (evt.type === 'snapshot') {
              setLiveLogs(evt.job.logs);
              setLiveSuites(evt.job.suites);
            } else if (evt.type === 'log') {
              setLiveLogs((prev) => [...prev, evt.entry]);
            } else if (evt.type === 'suite') {
              setLiveSuites((prev) => {
                const idx = prev.findIndex((s) => s.id === evt.suite.id);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = evt.suite;
                  return copy;
                }
                return [...prev, evt.suite];
              });
            } else if (evt.type === 'done') {
              setRunning(false);
              setActiveJobId(null);
              unsubRef.current?.();
              unsubRef.current = null;
              if (evt.job.report) {
                setReport(evt.job.report);
                setLiveSuites(evt.job.report.suites);
                setLiveLogs(evt.job.report.terminalLogs);
                setViewTab('summary');
              } else if (evt.job.errorMessage) {
                setError(evt.job.errorMessage);
              }
            }
          },
          (err) => {
            setRunning(false);
            setActiveJobId(null);
            setError(err.message);
          }
        );
        return;
      } catch (err) {
        setRunning(false);
        setError(err instanceof Error ? err.message : 'Unable to start Local Engine assessment.');
        return;
      }
    }

    // Stateless hosted API fallback (SSRF-hardened Passive/Standard + TASMAC-class safe inspection)
    const ac = new AbortController();
    abortRef.current = ac;
    setLiveLogs([
      {
        ts: new Date().toISOString(),
        suite: 'system',
        level: 'info',
        line: `Running ${profile.toUpperCase()} assessment via stateless Credentia API for ${trimmed} (zero OTPs, SMS, or transactions)…`,
      },
    ]);

    try {
      const res = await fetch('/api/tools/web-vuln-master', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          profile,
          authorizationConfirmed: authConfirmed,
        }),
        signal: ac.signal,
      });
      const data = (await res.json().catch(() => ({}))) as AssessmentReport & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Assessment failed (HTTP ${res.status}).`);
      }
      setReport(data);
      setLiveSuites(data.suites || []);
      setLiveLogs(data.terminalLogs || []);
      setViewTab('summary');
    } catch (err) {
      if (ac.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Assessment request failed.');
    } finally {
      setRunning(false);
    }
  };

  const filteredFindings = useMemo(() => {
    const src = report?.findings || [];
    const q = searchQuery.trim().toLowerCase();
    return src
      .filter((f) => (sevFilter === 'all' ? true : f.severity === sevFilter))
      .filter(
        (f) =>
          !q ||
          f.title.toLowerCase().includes(q) ||
          f.category.toLowerCase().includes(q) ||
          f.affectedEndpoint.toLowerCase().includes(q) ||
          f.evidence.toLowerCase().includes(q)
      )
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  }, [report, sevFilter, searchQuery]);

  const groupedFindings = useMemo(() => {
    const map = new Map<string, AssessmentFinding[]>();
    for (const f of filteredFindings) {
      const key = groupMode === 'severity' ? f.severity.toUpperCase() : f.category;
      const list = map.get(key) || [];
      list.push(f);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filteredFindings, groupMode]);

  const handlePrintPdf = () => {
    if (!report) return;
    const html = buildPrintableHtmlReport(report);
    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      setTimeout(() => win.print(), 300);
    } else {
      downloadFile(html, `credentia-vuln-report-${report.hostname}.html`, 'text/html;charset=utf-8');
    }
  };

  const installedCliCount = cliTools ? Object.values(cliTools).filter(Boolean).length : 0;

  return (
    <div className="space-y-5">
      {/* Input Workstation */}
      <PanelCard
        title="Web Vulnerability Master"
        subtitle="Unified defensive pipeline: HTTPX, DNSX, TLS, Katana discovery, Retire.js, headers/CORS, TASMAC-class safe checks, plus Local Engine Nuclei/FFUF/ZAP."
        actions={
          report ? (
            <ClearAction
              onConfirmClear={() => {
                setReport(null);
                setLiveSuites([]);
                setLiveLogs([]);
                setError(null);
              }}
            />
          ) : undefined
        }
      >
        <form onSubmit={startAssessment} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1">
              <FieldLabel htmlFor="wvm-url">Target Website URL</FieldLabel>
              <input
                id="wvm-url"
                type="url"
                inputMode="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com"
                disabled={running}
                className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-sm font-mono text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
            <div className="flex items-end gap-2">
              {!running ? (
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 text-sm font-semibold transition cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  Start Assessment
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void stopAssessment()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-5 py-2.5 text-sm font-semibold transition cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-4 h-4" />
                  Cancel
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {(['passive', 'standard', 'active'] as AssessmentProfile[]).map((p) => {
              const meta = ASSESSMENT_PROFILE_META[p];
              const active = profile === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProfile(p)}
                  disabled={running}
                  className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                    active
                      ? 'border-emerald-500 bg-emerald-500/8'
                      : 'border-hairline bg-canvas hover:border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-ink">{meta.label}</span>
                    <StatusBadge tone={p === 'active' ? 'warn' : p === 'standard' ? 'info' : 'neutral'}>
                      ≤{meta.maxRequests} req
                    </StatusBadge>
                  </div>
                  <p className="text-[11px] leading-relaxed text-ink-2">{meta.description}</p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-start gap-2.5 text-xs text-ink-2 cursor-pointer max-w-2xl">
              <input
                type="checkbox"
                checked={authConfirmed}
                onChange={(e) => setAuthConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-emerald-600"
              />
              <span>
                I confirm I own or hold explicit written permission to assess this target.
                <strong className="text-ink"> Safety lock:</strong> zero OTPs, SMS/WhatsApp messages, bookings, or payments are ever triggered.
              </span>
            </label>

            <div className="flex items-center gap-2 text-[11px] text-ink-muted">
              <StatusBadge tone={connected ? 'safe' : 'neutral'}>
                {connected ? `Local Engine · ${installedCliCount}/7 CLIs found` : 'Stateless Web Mode'}
              </StatusBadge>
              <button
                type="button"
                onClick={() => setUrlInput('https://example.com')}
                className="underline hover:text-ink cursor-pointer"
              >
                Try example.com
              </button>
            </div>
          </div>

          {error && <InlineAlert tone="danger" title="Assessment blocked or failed">{error}</InlineAlert>}
        </form>
      </PanelCard>

      {/* Suite Progress Strip */}
      {liveSuites.length > 0 && (
        <PanelCard
          title="Assessment Pipeline Status"
          subtitle="Live progress across built-in probes, static analyzers, and Local Engine CLI suites."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {liveSuites.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-hairline bg-canvas p-3 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink truncate">{s.label}</span>
                  {SUITE_ICON[s.state]}
                </div>
                <p className="text-[11px] text-ink-2 line-clamp-2">{s.note || s.description}</p>
                <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted pt-1">
                  <span>{s.state.toUpperCase()}</span>
                  <span>{s.findingCount > 0 ? `${s.findingCount} finding(s)` : `${s.durationMs}ms`}</span>
                </div>
              </div>
            ))}
          </div>
        </PanelCard>
      )}

      {/* Results & Report Workstation */}
      {(report || liveLogs.length > 0) && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              value={viewTab}
              onChange={setViewTab}
              options={[
                { value: 'summary', label: 'Executive Summary' },
                { value: 'findings', label: `Findings (${report?.findings.length || 0})` },
                { value: 'terminal', label: `Terminal (${liveLogs.length})` },
                { value: 'surface', label: `Surface (${report?.endpoints.length || 0})` },
                { value: 'technical', label: 'Technical Report' },
              ]}
            />

            {report && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(JSON.stringify(report, null, 2), `credentia-vuln-${report.hostname}.json`, 'application/json')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-strong cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  JSON
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(buildVulnReportCsv(report), `credentia-vuln-${report.hostname}.csv`, 'text/csv;charset=utf-8')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-strong cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-strong cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  PDF / Print
                </button>
              </div>
            )}
          </div>

          {/* Executive Summary Tab */}
          {viewTab === 'summary' && report && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <MetricTile label="Security Grade" value={report.summary.overallGrade} tone={report.summary.overallGrade <= 'B' ? 'safe' : report.summary.overallGrade === 'C' ? 'warn' : 'danger'} />
                <MetricTile label="Risk Score" value={`${report.summary.overallRiskScore}/100`} />
                <MetricTile label="Total Findings" value={String(report.summary.totalFindings)} />
                <MetricTile label="Confirmed" value={String(report.summary.byConfidence.confirmed)} tone={report.summary.byConfidence.confirmed > 0 ? 'warn' : 'safe'} />
                <MetricTile label="TASMAC-Class Checks" value={String(report.summary.tasmacRiskCount)} tone={report.summary.tasmacRiskCount > 0 ? 'warn' : 'safe'} />
              </div>

              <PanelCard title="Executive Summary" subtitle={report.targetUrl}>
                <p className="text-sm text-ink mb-4">{report.summary.headline}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-hairline bg-canvas p-3.5">
                    <div className="text-xs font-semibold text-ink mb-2">Severity Breakdown</div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                      {(['critical', 'high', 'medium', 'low', 'info'] as FindingSeverity[]).map((sev) => (
                        <div key={sev} className="rounded-lg border border-hairline py-2">
                          <div className="text-lg font-bold text-ink">{report.summary.bySeverity[sev]}</div>
                          <div className="text-[10px] uppercase text-ink-muted">{sev}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-hairline bg-canvas p-3.5">
                    <div className="text-xs font-semibold text-ink mb-2">Top Remediation Priorities</div>
                    {report.summary.topPriorities.length === 0 ? (
                      <p className="text-xs text-ink-2">No urgent priority findings surfaced in this scan.</p>
                    ) : (
                      <ul className="space-y-1.5 text-xs text-ink-2">
                        {report.summary.topPriorities.map((p, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                            <span>{p}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </PanelCard>

              <InlineAlert tone="info" title="Assessment Scope & Safety Boundaries">
                <ul className="list-disc pl-4 space-y-1 text-xs">
                  {report.limitations.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </InlineAlert>
            </div>
          )}

          {/* Findings Tab */}
          {viewTab === 'findings' && report && (
            <PanelCard
              title="Consolidated Findings"
              subtitle="Grouped with explicit confirmed / potential / informational confidence labels."
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter findings, endpoints, evidence…"
                    className="w-full rounded-lg border border-hairline bg-canvas pl-8 pr-3 py-1.5 text-xs text-ink focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by severity"
                    value={sevFilter}
                    onChange={(e) => setSevFilter(e.target.value as FindingSeverity | 'all')}
                    className="rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                  >
                    <option value="all">All Severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                    <option value="info">Info</option>
                  </select>
                  <SegmentedControl
                    value={groupMode}
                    onChange={setGroupMode}
                    options={[
                      { value: 'severity', label: 'By Severity' },
                      { value: 'category', label: 'By Category' },
                    ]}
                  />
                </div>
              </div>

              {groupedFindings.length === 0 ? (
                <EmptyState icon={<AlertTriangle className="w-5 h-5" />} title="No matching findings" description="Adjust filters or run another assessment profile." />
              ) : (
                <div className="space-y-5">
                  {groupedFindings.map(([group, items]) => (
                    <div key={group} className="space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                        {group} ({items.length})
                      </h3>
                      {items.map((f) => (
                        <div
                          key={f.id}
                          className="rounded-xl border border-hairline bg-canvas p-4 space-y-2"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge tone={SEVERITY_BADGE[f.severity]}>{f.severity.toUpperCase()}</StatusBadge>
                            <StatusBadge tone={f.confidence === 'confirmed' ? 'safe' : f.confidence === 'potential' ? 'warn' : 'neutral'}>
                              {f.confidence}
                            </StatusBadge>
                            <span className="text-[11px] font-mono text-ink-muted">{f.suite}</span>
                            {f.cwe && <span className="text-[11px] font-mono text-ink-muted">{f.cwe}</span>}
                          </div>
                          <div className="text-sm font-semibold text-ink">{f.title}</div>
                          <div className="text-xs font-mono text-ink-2 break-all">{f.affectedEndpoint}</div>
                          <p className="text-xs text-ink-2">
                            <strong className="text-ink">Evidence:</strong> {f.evidence}
                          </p>
                          <p className="text-xs text-ink-2">
                            <strong className="text-ink">Safe Verification:</strong> {f.reproductionGuidance}
                          </p>
                          <p className="text-xs text-ink-2">
                            <strong className="text-ink">Remediation:</strong> {f.remediation}
                          </p>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </PanelCard>
          )}

          {/* Terminal Tab */}
          {viewTab === 'terminal' && (
            <PanelCard
              title="Live Assessment Terminal"
              subtitle="Streaming command previews and deterministic analyzer logs."
              actions={
                <CopyButton
                  text={liveLogs.map((l) => `[${l.suite}] ${l.line}`).join('\n')}
                  label="Copy logs"
                />
              }
            >
              <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-4 font-mono text-[11.5px] leading-relaxed max-h-[420px] overflow-y-auto space-y-1">
                {liveLogs.map((l, i) => (
                  <div key={i} className="break-words">
                    <span className="text-neutral-500 mr-2">[{l.suite}]</span>
                    <span
                      className={
                        l.level === 'cmd'
                          ? 'text-cyan-400'
                          : l.level === 'error'
                            ? 'text-rose-400'
                            : l.level === 'warn'
                              ? 'text-amber-300'
                              : l.level === 'info'
                                ? 'text-emerald-400'
                                : 'text-neutral-200'
                      }
                    >
                      {l.line}
                    </span>
                  </div>
                ))}
                <div ref={logEndRef} />
              </div>
            </PanelCard>
          )}

          {/* Surface / Endpoints Tab */}
          {viewTab === 'surface' && report && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard title="Discovered Endpoints & Assets" subtitle={`${report.tech.jsBundlesScanned} JS bundle(s) scanned · ${report.tech.requestBudgetUsed}/${report.tech.requestBudgetMax} requests used.`}>
                <div className="max-h-[360px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
                  {report.endpoints.map((ep, i) => (
                    <div key={i} className="py-2 flex items-start justify-between gap-2 text-xs">
                      <span className="font-mono text-ink break-all">{ep.url}</span>
                      <div className="shrink-0 flex items-center gap-1.5">
                        <StatusBadge tone={ep.status && ep.status >= 200 && ep.status < 300 ? 'safe' : 'neutral'}>
                          {ep.status ?? ep.source}
                        </StatusBadge>
                      </div>
                    </div>
                  ))}
                </div>
              </PanelCard>

              <PanelCard title="DNS, TLS & Technologies" subtitle={report.hostname}>
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-ink mb-1">
                      <Globe className="w-3.5 h-3.5" /> Detected Technologies
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {report.tech.technologies.length > 0 ? (
                        report.tech.technologies.map((t) => <StatusBadge key={t} tone="info">{t}</StatusBadge>)
                      ) : (
                        <span className="text-ink-muted">No specific technology banners detected.</span>
                      )}
                    </div>
                  </div>
                  {report.tls && (
                    <div className="rounded-lg border border-hairline bg-canvas p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-ink">
                        <Lock className="w-3.5 h-3.5" /> TLS Certificate
                      </div>
                      <div className="text-ink-2 font-mono">
                        {report.tls.protocol} · {report.tls.cipher} · Trusted: {String(report.tls.authorized)} · {report.tls.daysRemaining ?? '?'}d left
                      </div>
                      <div className="text-ink-muted">Issuer: {report.tls.issuer || 'Unknown'}</div>
                    </div>
                  )}
                  {report.dns && (
                    <div className="rounded-lg border border-hairline bg-canvas p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-ink">
                        <Network className="w-3.5 h-3.5" /> DNS Summary
                      </div>
                      <div className="text-ink-2 font-mono">
                        A: {report.dns.a.length} · AAAA: {report.dns.aaaa.length} · MX: {report.dns.mx.length} · CAA: {report.dns.caa.length} · SPF: {String(report.dns.hasSpf)} · DMARC: {String(report.dns.hasDmarc)}
                      </div>
                    </div>
                  )}
                </div>
              </PanelCard>
            </div>
          )}

          {/* Technical Report Tab */}
          {viewTab === 'technical' && report && (
            <PanelCard
              title="Technical Assessment Metadata"
              subtitle="Structured JSON snapshot ready for engineering triage and CI archiving."
              actions={<CopyButton text={JSON.stringify(report, null, 2)} label="Copy JSON" />}
            >
              <pre className="rounded-xl bg-neutral-950 border border-neutral-800 p-4 font-mono text-[11px] text-neutral-200 max-h-[420px] overflow-auto">
                {JSON.stringify(
                  {
                    id: report.id,
                    targetUrl: report.targetUrl,
                    profile: report.profile,
                    executedVia: report.executedVia,
                    durationMs: report.durationMs,
                    summary: report.summary,
                    tech: report.tech,
                    suites: report.suites.map((s) => ({ id: s.id, state: s.state, findingCount: s.findingCount, note: s.note })),
                  },
                  null,
                  2
                )}
              </pre>
            </PanelCard>
          )}
        </div>
      )}

      {!report && !running && liveLogs.length === 0 && (
        <PanelCard title="How the Pipeline Works" subtitle="All checks are strictly defensive and non-destructive.">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-ink-2">
            <div className="rounded-xl border border-hairline bg-canvas p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <Globe className="w-4 h-4 text-emerald-500" /> HTTPX, DNSX & TLS
              </div>
              <p>Live HTTP probing, server headers, tech stack detection, A/AAAA/MX/TXT/NS/CAA/SPF/DMARC, and TLS certificate validation.</p>
            </div>
            <div className="rounded-xl border border-hairline bg-canvas p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <FileCode2 className="w-4 h-4 text-sky-500" /> Katana-Lite & Retire.js
              </div>
              <p>Bounded same-origin crawl, JS bundle inspection, exposed .map source-map checks, secret redaction, and vulnerable library matching.</p>
            </div>
            <div className="rounded-xl border border-hairline bg-canvas p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <Terminal className="w-4 h-4 text-amber-500" /> TASMAC-Class & CLI Suites
              </div>
              <p>Passive checks for unauth APIs, client-controlled params, SMS links, booking binding, OTP controls, and IDN risks — zero OTPs triggered.</p>
            </div>
          </div>
        </PanelCard>
      )}
    </div>
  );
};

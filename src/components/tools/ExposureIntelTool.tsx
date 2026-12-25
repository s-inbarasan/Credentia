import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Square,
  Server,
} from 'lucide-react';
import { useEngine } from '../../context/EngineContext';
import { useFileDrop } from '../../context/FileDropContext';
import { engineExposureIntel } from '../../utils/engineClient';
import {
  buildExposureIntelCsv,
  classifyExposureTarget,
  type ExposureIntelligenceReport,
  type ExposureTargetKind,
} from '../../utils/exposureIntelligence';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  EmptyState,
  FieldLabel,
  InlineAlert,
  MetricTile,
  PanelCard,
  SegmentedControl,
  SkeletonBlock,
  StatusBadge,
} from '../ui/WorkbenchUI';

export const ExposureIntelTool: React.FC = () => {
  const { connected, engineUrl, token } = useEngine();
  const { consumeForTool } = useFileDrop();
  const [targetKind, setTargetKind] = useState<ExposureTargetKind>('domain');
  const [target, setTarget] = useState('github.com');
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ExposureIntelligenceReport | null>(null);
  const [activeTab, setActiveTab] = useState<'breaches' | 'reputation' | 'remediation'>('breaches');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('exposure-intelligence');
    if (dropped?.text) {
      const cleaned = dropped.text.trim().split(/\s+/)[0];
      if (cleaned) {
        setTarget(cleaned);
        void classifyExposureTarget(cleaned).then((res) => {
          if (res.kind) setTargetKind(res.kind);
        });
      }
    }
  }, [consumeForTool]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const runExposureCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = target.trim();
    if (!trimmed || loading) return;

    if (!authorizationConfirmed) {
      setError('Confirm target authorization before querying public breach catalogs and security reputation feeds.');
      return;
    }

    const validated = await classifyExposureTarget(trimmed);
    if (!validated.valid) {
      setError(validated.error || 'Enter a valid email address, domain name, or public IP.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      let data: ExposureIntelligenceReport;
      if (connected && token) {
        data = await engineExposureIntel(
          engineUrl,
          token,
          { target: trimmed, targetKind, authorizationConfirmed },
          controller.signal
        );
      } else {
        const res = await fetch('/api/tools/exposure-intel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target: trimmed, targetKind, authorizationConfirmed }),
          signal: controller.signal,
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || `Exposure check failed (HTTP ${res.status}).`);
        }
        data = json as ExposureIntelligenceReport;
      }
      setReport(data);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setError('Exposure audit cancelled.');
        return;
      }
      setError((err as Error)?.message || 'Unable to complete public exposure audit.');
    } finally {
      setLoading(false);
    }
  };

  const riskTone = (lvl: ExposureIntelligenceReport['riskLevel']): 'safe' | 'warn' | 'danger' => {
    if (lvl === 'low') return 'safe';
    if (lvl === 'moderate' || lvl === 'elevated') return 'warn';
    return 'danger';
  };

  return (
    <div className="space-y-6">
      <form onSubmit={runExposureCheck} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            ariaLabel="Target Type"
            value={targetKind}
            onChange={(kind) => {
              setTargetKind(kind);
              if (kind === 'domain' && (!target || target.includes('@') || /^\d/.test(target))) {
                setTarget('github.com');
              } else if (kind === 'ip' && !target.includes('.')) {
                setTarget('1.1.1.1');
              }
            }}
            options={[
              { value: 'domain', label: 'Domain Audit' },
              { value: 'email', label: 'Email Exposure' },
              { value: 'ip', label: 'Public IP Surface' },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={connected ? 'safe' : 'info'}>
              {connected ? 'Via Local Engine' : 'Via Stateless API Proxy'}
            </StatusBadge>
            {report && (
              <>
                <DownloadButton
                  filename={`exposure-${report.target.replace(/[^a-zA-Z0-9.-]/g, '_')}.csv`}
                  content={buildExposureIntelCsv(report)}
                  label="Export CSV"
                />
                <DownloadButton
                  filename={`exposure-${report.target.replace(/[^a-zA-Z0-9.-]/g, '_')}.json`}
                  jsonData={report}
                  label="Export JSON"
                />
              </>
            )}
            <ClearAction
              disabled={!report && !error}
              onConfirmClear={() => {
                setReport(null);
                setError(null);
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-8 space-y-1.5 min-w-0">
            <FieldLabel htmlFor="exposure-target-input">
              {targetKind === 'email'
                ? 'Authorized Email Address'
                : targetKind === 'ip'
                ? 'Authorized Public IPv4 / IPv6'
                : 'Authorized Domain Name'}
            </FieldLabel>
            <input
              id="exposure-target-input"
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={
                targetKind === 'email'
                  ? 'you@example.com'
                  : targetKind === 'ip'
                  ? '1.1.1.1'
                  : 'example.com'
              }
              spellCheck={false}
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
            />
          </div>

          <div className="lg:col-span-4 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={loading || !target.trim() || !authorizationConfirmed}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed text-on-accent font-semibold text-xs sm:text-sm px-4 py-2.5 transition-colors cursor-pointer min-h-[44px]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Checking…' : 'Check Exposure'}</span>
            </button>
            {loading && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:bg-surface-hover text-xs font-semibold text-ink px-3.5 py-2.5 cursor-pointer min-h-[44px]"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        </div>

        <div className="rounded-md border border-hairline bg-surface-inset p-3.5">
          <label className="flex items-start gap-2.5 text-xs text-ink-2 cursor-pointer select-none min-h-[24px]">
            <input
              type="checkbox"
              checked={authorizationConfirmed}
              onChange={(e) => setAuthorizationConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-strong text-accent focus:ring-accent cursor-pointer shrink-0"
            />
            <span>
              <strong className="text-ink font-semibold">Authorized Public Exposure Audit:</strong> I own or have permission to audit this {targetKind} against public breach directories (HIBP catalog, XposedOrNot v1) and public threat reputation feeds (Shodan InternetDB, Tor DNSEL, DNSBLs, RDAP). No private-account login or credential testing is performed.
            </span>
          </label>
        </div>

        <InlineAlert tone="info" title="External API, Rate Limits, Cost &amp; Data-Sharing Disclosure">
          Cost: $0 (no AI, no paid API keys required). Only the authorized {targetKind} you submit is shared with read-only public defensive feeds: HIBP v3 domain catalog (cached 15 min), XposedOrNot v1 (public fair-use rate limits), SURBL/SpamCop/DroneBL DNSBLs, Tor Project DNSEL, Shodan InternetDB, and direct IANA/RIR RDAP. No credentials are requested, stored, or tested.
        </InlineAlert>
      </form>

      {error && (
        <InlineAlert tone="danger" title="Exposure Audit Blocked or Failed">
          {error}
        </InlineAlert>
      )}

      {loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
          </div>
          <SkeletonBlock className="h-44" />
        </div>
      )}

      {!loading && !report && !error && (
        <EmptyState
          icon={<AlertTriangle className="w-8 h-8" />}
          title="Ready to audit public breach catalogs & exposure reputation"
          description="Confirm authorization above to correlate documented HIBP & XposedOrNot breach incidents alongside Shodan InternetDB ports/CVEs, DNS blocklists, Tor exit status, and RDAP abuse contacts."
        />
      )}

      {!loading && report && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Exposure Risk Score"
              value={`${report.riskScore}/100 (${report.riskLevel.toUpperCase()})`}
              sublabel={`Target kind: ${report.targetKind}`}
              tone={riskTone(report.riskLevel)}
            />
            <MetricTile
              label="Documented Breaches"
              value={report.breaches.length}
              sublabel={report.breaches.length > 0 ? 'Matched in public breach directories' : 'Zero catalog matches'}
              tone={report.breaches.length > 0 ? 'danger' : 'safe'}
            />
            <MetricTile
              label="Exposed Ports / CVEs"
              value={`${report.exposedPorts.length} ports · ${report.knownCves.length} CVEs`}
              sublabel={report.resolvedIp ? `Host IP: ${report.resolvedIp}` : 'N/A for email mode'}
              tone={report.knownCves.length > 0 ? 'warn' : 'default'}
            />
            <MetricTile
              label="Abuse Contacts"
              value={report.abuseContacts.length}
              sublabel={report.abuseContacts[0] || 'Via direct RDAP'}
              tone="default"
            />
          </div>

          <SegmentedControl
            ariaLabel="Exposure Sections"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'breaches', label: `Public Breaches (${report.breaches.length})` },
              { value: 'reputation', label: `Reputation & Surface (${report.reputationChecks.length})` },
              { value: 'remediation', label: `Remediation Plan (${report.remediationSteps.length})` },
            ]}
          />

          {activeTab === 'breaches' && (
            <PanelCard title="Documented Public Breach Incidents" subtitle="Sourced from HIBP v3 public catalog & XposedOrNot v1 public analytics">
              {report.breaches.length === 0 ? (
                <div className="flex items-start gap-2.5 text-xs text-safe-ink">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>No public breach incidents matched for {report.target}.</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {report.breaches.map((b) => (
                    <div key={b.id} className="rounded-md border border-hairline bg-surface-inset p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-ink">{b.title}</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={b.severity === 'critical' || b.severity === 'high' ? 'danger' : 'warn'}>
                            {b.severity}
                          </StatusBadge>
                          <StatusBadge tone="neutral">{b.breachDate}</StatusBadge>
                        </div>
                      </div>
                      <div className="text-xs text-ink-3 break-words">
                        Exposed data classes: {b.dataClasses.join(', ') || 'Unspecified'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </PanelCard>
          )}

          {activeTab === 'reputation' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard title="Security Reputation & Blocklist Checks" subtitle="Passive public feeds only">
                <div className="space-y-2.5">
                  {report.reputationChecks.map((chk, i) => (
                    <div key={i} className="rounded-md border border-hairline bg-surface-inset p-3 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0 space-y-1">
                        <div className="font-mono font-semibold text-ink break-words">{chk.source}</div>
                        <p className="text-ink-3 break-words">{chk.detail}</p>
                      </div>
                      <StatusBadge tone={chk.status === 'flagged' ? 'danger' : chk.status === 'clean' ? 'safe' : 'neutral'}>
                        {chk.status}
                      </StatusBadge>
                    </div>
                  ))}
                </div>
              </PanelCard>

              <PanelCard
                title="Exposed Ports, CVEs & RDAP Abuse Contacts"
                subtitle={report.resolvedIp ? `Host IP ${report.resolvedIp}` : 'Public attack surface & reporting contacts'}
                actions={
                  report.abuseContacts.length > 0 ? (
                    <CopyButton text={report.abuseContacts.join(', ')} label="Copy abuse emails" />
                  ) : undefined
                }
              >
                <div className="space-y-4 text-xs">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
                      Ports ({report.exposedPorts.length})
                    </div>
                    {report.exposedPorts.length === 0 ? (
                      <span className="text-ink-muted">None indexed</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {report.exposedPorts.map((p) => (
                          <span key={p} className="rounded border border-hairline bg-surface-inset px-2 py-1 font-mono text-ink">
                            <Server className="w-3 h-3 inline mr-1 text-accent-ink" />
                            {p}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
                      Known CVEs ({report.knownCves.length})
                    </div>
                    {report.knownCves.length === 0 ? (
                      <span className="text-safe-ink">No candidate CVEs indexed</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {report.knownCves.map((cve) => (
                          <StatusBadge key={cve} tone="warn">{cve}</StatusBadge>
                        ))}
                      </div>
                    )}
                  </div>

                  {report.abuseContacts.length > 0 && (
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
                        Abuse / Incident Contacts
                      </div>
                      <div className="font-mono text-xs text-ink break-all">{report.abuseContacts.join(', ')}</div>
                    </div>
                  )}
                </div>
              </PanelCard>
            </div>
          )}

          {activeTab === 'remediation' && (
            <PanelCard title="Defensive Remediation Checklist" subtitle="Actionable next steps derived from observed exposures">
              <ul className="space-y-2.5">
                {report.remediationSteps.map((step, idx) => (
                  <li key={idx} className="rounded-md border border-hairline bg-surface-inset p-3.5 text-xs text-ink-2 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-accent-ink shrink-0 mt-0.5" />
                    <span className="leading-relaxed break-words">{step}</span>
                  </li>
                ))}
              </ul>
            </PanelCard>
          )}
        </div>
      )}
    </div>
  );
};

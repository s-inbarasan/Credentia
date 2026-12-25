import React, { useEffect, useRef, useState } from 'react';
import {
  Mail,
  RefreshCw,
  Square,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
} from 'lucide-react';
import { useEngine } from '../../context/EngineContext';
import { useFileDrop } from '../../context/FileDropContext';
import { engineEmailIntel } from '../../utils/engineClient';
import {
  analyzeEmailLocally,
  buildEmailIntelCsv,
  type EmailIntelligenceReport,
  type EmailLocalAnalysis,
} from '../../utils/emailIntelligence';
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

export const EmailIntelTool: React.FC = () => {
  const { connected, engineUrl, token } = useEngine();
  const { consumeForTool } = useFileDrop();
  const [email, setEmail] = useState('security@github.com');
  const [customSelector, setCustomSelector] = useState('');
  const [includeBreachCheck, setIncludeBreachCheck] = useState(false);
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false);
  const [localPreview, setLocalPreview] = useState<EmailLocalAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<EmailIntelligenceReport | null>(null);
  const [activeTab, setActiveTab] = useState<'auth' | 'dns' | 'exposure'>('auth');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('email-intelligence');
    if (dropped?.text) {
      const m = dropped.text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (m) setEmail(m[0]);
    }
  }, [consumeForTool]);

  useEffect(() => {
    let active = true;
    void analyzeEmailLocally(email).then((res) => {
      if (active) setLocalPreview(res);
    });
    return () => {
      active = false;
    };
  }, [email]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const runInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || loading) return;

    if (includeBreachCheck && !authorizationConfirmed) {
      setError('Check the authorization confirmation box before querying the external public email breach index.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      let data: EmailIntelligenceReport;
      if (connected && token) {
        data = await engineEmailIntel(
          engineUrl,
          token,
          {
            email: trimmed,
            ...(customSelector.trim() ? { customDkimSelector: customSelector.trim() } : {}),
            includeExternalEmailBreachCheck: includeBreachCheck,
            authorizationConfirmed,
          },
          controller.signal
        );
      } else {
        const res = await fetch('/api/tools/email-intel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: trimmed,
            ...(customSelector.trim() ? { customDkimSelector: customSelector.trim() } : {}),
            includeExternalEmailBreachCheck: includeBreachCheck,
            authorizationConfirmed,
          }),
          signal: controller.signal,
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || `Inspection failed (HTTP ${res.status}).`);
        }
        data = json as EmailIntelligenceReport;
      }
      setReport(data);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setError('Email intelligence lookup cancelled.');
        return;
      }
      setError((err as Error)?.message || 'Unable to inspect email intelligence.');
    } finally {
      setLoading(false);
    }
  };

  const renderFindingIcon = (severity: 'pass' | 'warn' | 'fail' | 'info') => {
    if (severity === 'pass') return <CheckCircle2 className="w-4 h-4 text-safe shrink-0 mt-0.5" />;
    if (severity === 'warn') return <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />;
    if (severity === 'fail') return <XCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />;
    return <Info className="w-4 h-4 text-accent-ink shrink-0 mt-0.5" />;
  };

  return (
    <div className="space-y-6">
      <form onSubmit={runInspection} className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-6 space-y-1.5 min-w-0">
            <FieldLabel htmlFor="email-intel-input">Email Address</FieldLabel>
            <div className="relative">
              <Mail aria-hidden="true" className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="email-intel-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="security@example.com"
                spellCheck={false}
                className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
              />
            </div>
          </div>

          <div className="lg:col-span-3 space-y-1.5 min-w-0">
            <FieldLabel htmlFor="email-dkim-selector">Optional Custom DKIM Selector</FieldLabel>
            <input
              id="email-dkim-selector"
              type="text"
              value={customSelector}
              onChange={(e) => setCustomSelector(e.target.value)}
              placeholder="e.g., s1, pm2024"
              spellCheck={false}
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
            />
          </div>

          <div className="lg:col-span-3 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={loading || !localPreview?.validSyntax || (includeBreachCheck && !authorizationConfirmed)}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed text-on-accent font-semibold text-xs sm:text-sm px-4 py-2.5 transition-colors cursor-pointer min-h-[44px]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Analyzing…' : 'Inspect Email'}</span>
            </button>
            {loading && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:bg-surface-hover text-xs font-semibold text-ink px-3 py-2.5 cursor-pointer min-h-[44px]"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        </div>

        {/* Instant On-Device Signal Strip (Zero Network Calls) */}
        {localPreview && (
          <div className="rounded-md border border-hairline bg-surface-inset p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">Instant Local Check:</span>
              <StatusBadge tone={localPreview.validSyntax ? 'safe' : 'danger'}>
                {localPreview.validSyntax ? 'Valid RFC 5322 Syntax' : 'Syntax Error'}
              </StatusBadge>
              <StatusBadge tone={localPreview.isDisposable ? 'danger' : 'safe'}>
                {localPreview.isDisposable
                  ? 'Disposable / Throwaway Domain'
                  : `Non-Disposable (${localPreview.disposableListSize.toLocaleString()} domains checked)`}
              </StatusBadge>
              {localPreview.isFreeProvider && <StatusBadge tone="info">Free Webmail Provider</StatusBadge>}
              {localPreview.isRoleAccount && <StatusBadge tone="warn">Role Account</StatusBadge>}
              {localPreview.typoSuggestion && (
                <button
                  type="button"
                  onClick={() => setEmail(localPreview.typoSuggestion!)}
                  className="rounded border border-warn/40 bg-warn/10 px-2.5 py-1 text-[11px] font-mono text-warn-ink hover:underline cursor-pointer"
                >
                  Did you mean {localPreview.typoSuggestion}?
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={connected ? 'safe' : 'info'}>
                {connected ? 'Via Local Engine' : 'Via Stateless API Proxy'}
              </StatusBadge>
              {report && (
                <>
                  <DownloadButton
                    filename={`email-intel-${report.local.domain}.csv`}
                    content={buildEmailIntelCsv(report)}
                    label="Export CSV"
                  />
                  <DownloadButton
                    filename={`email-intel-${report.local.domain}.json`}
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
        )}

        <div className="rounded-md border border-hairline bg-surface-inset p-3.5 space-y-2.5">
          <label className="flex items-start gap-2.5 text-xs text-ink-2 cursor-pointer select-none min-h-[24px]">
            <input
              type="checkbox"
              checked={includeBreachCheck}
              onChange={(e) => setIncludeBreachCheck(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-strong text-accent focus:ring-accent cursor-pointer shrink-0"
            />
            <span>
              <strong className="text-ink font-semibold">Include Public Email Breach Check (XposedOrNot v1):</strong> Sends this normalized email address to <code className="font-mono text-[11px] text-ink">api.xposedornot.com</code>. Leave unchecked to keep the local-part private and check domain-level HIBP incidents + DNS only.
            </span>
          </label>

          {includeBreachCheck && (
            <label className="flex items-start gap-2.5 text-xs text-ink-2 pl-6 cursor-pointer select-none min-h-[24px]">
              <input
                type="checkbox"
                checked={authorizationConfirmed}
                onChange={(e) => setAuthorizationConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-strong text-accent focus:ring-accent cursor-pointer shrink-0"
              />
              <span>
                <strong className="text-ink font-semibold">Authorized Check Confirmed:</strong> I own this mailbox or hold explicit authorization to check its public breach history.
              </span>
            </label>
          )}
        </div>

        <InlineAlert tone="info" title="External API, Rate Limits, Cost &amp; Data-Sharing Disclosure">
          Cost: $0 (no AI, no paid API keys required). Syntax and 55k+ disposable-domain checks run locally in-browser. Clicking Inspect Email shares only the domain with DNS/DKIM/SURBL, direct IANA RDAP, and the HIBP v3 public domain catalog (cached 15 min, fair-use limits). Your full email address is sent externally only if you opt in to XposedOrNot v1 above (public fair-use rate limits apply).
        </InlineAlert>
      </form>

      {error && (
        <InlineAlert tone="danger" title="Inspection Stopped or Failed">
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
          icon={<Mail className="w-8 h-8" />}
          title="Ready to audit email authentication, domain health & breach exposure"
          description="Syntax and 55,000+ disposable domain checks happen locally as you type. Click Inspect Email to query live MX hosts, SPF, DMARC, 12+ DKIM selectors, MTA-STS, BIMI, domain RDAP age, SURBL, and public breach catalogs."
        />
      )}

      {!loading && report && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Auth Posture Grade"
              value={`${report.reputation.authGrade} (${report.reputation.authPostureScore}/100)`}
              sublabel={`Risk Level: ${report.reputation.riskLevel.toUpperCase()}`}
              tone={report.reputation.authPostureScore >= 75 ? 'safe' : report.reputation.authPostureScore >= 50 ? 'warn' : 'danger'}
            />
            <MetricTile
              label="Mail Provider (MX)"
              value={report.mx.length > 0 ? `${report.mx.length} MX Host(s)` : 'No MX'}
              sublabel={report.mailProvider}
              tone={report.mx.length > 0 ? 'safe' : 'danger'}
            />
            <MetricTile
              label="SPF · DMARC · DKIM"
              value={`${report.spf.present ? 'SPF ✓' : 'SPF ✗'} · p=${report.dmarc.policy}`}
              sublabel={`${report.dkim.matchedSelectors.length} DKIM selector key(s) matched`}
              tone={report.spf.present && report.dmarc.present ? 'safe' : 'warn'}
            />
            <MetricTile
              label="Public Breach Hits"
              value={report.breaches.externalEmailBreaches.length + report.breaches.domainCatalogMatches.length}
              sublabel={`${report.breaches.domainCatalogMatches.length} domain · ${report.breaches.externalEmailBreaches.length} address`}
              tone={
                report.breaches.externalEmailBreaches.length > 0
                  ? 'danger'
                  : report.breaches.domainCatalogMatches.length > 0
                  ? 'warn'
                  : 'safe'
              }
            />
          </div>

          <SegmentedControl
            ariaLabel="Email Intelligence Sections"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'auth', label: 'SPF, DKIM & DMARC Posture' },
              { value: 'dns', label: `MX, Transport & RDAP (${report.mx.length})` },
              { value: 'exposure', label: 'Breach & Reputation' },
            ]}
          />

          {activeTab === 'auth' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard
                title="SPF & DMARC Evaluation"
                subtitle="Evaluates sender IP limits, alignment, and enforcement policy"
                actions={report.dmarc.record ? <CopyButton text={report.dmarc.record} label="Copy DMARC" /> : undefined}
              >
                <div className="space-y-3">
                  {report.spf.record && (
                    <div className="rounded bg-surface-inset border border-hairline p-2.5 font-mono text-[11px] text-ink-2 break-all">
                      <strong>SPF:</strong> {report.spf.record}
                    </div>
                  )}
                  {report.dmarc.record && (
                    <div className="rounded bg-surface-inset border border-hairline p-2.5 font-mono text-[11px] text-ink-2 break-all">
                      <strong>DMARC:</strong> {report.dmarc.record}
                    </div>
                  )}
                  <div className="space-y-2">
                    {[...report.spf.findings, ...report.dmarc.findings].map((f) => (
                      <div key={f.id} className="rounded-md border border-hairline bg-surface-inset p-3 flex items-start gap-2.5">
                        {renderFindingIcon(f.severity)}
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-semibold text-ink">{f.title}</div>
                          <p className="text-xs text-ink-3 break-words">{f.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </PanelCard>

              <PanelCard
                title={`DKIM Selector Keys (${report.dkim.matchedSelectors.length} / ${report.dkim.queriedSelectors.length} matched)`}
                subtitle={`Probed: ${report.dkim.queriedSelectors.join(', ')}`}
              >
                {report.dkim.matchedSelectors.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No default DKIM public keys resolved. Organizations often use custom selectors—supply one in the optional selector box above if known.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {report.dkim.matchedSelectors.map((dk) => (
                      <div key={dk.selector} className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-ink">{dk.fqdn}</span>
                          <StatusBadge tone="safe">{dk.keyType || 'rsa'}</StatusBadge>
                        </div>
                        {dk.record && (
                          <div className="font-mono text-[11px] text-ink-3 break-all">{dk.record}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </PanelCard>
            </div>
          )}

          {activeTab === 'dns' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard title={`MX Mail Exchangers (${report.mx.length})`} subtitle={`Primary provider: ${report.mailProvider}`}>
                {report.mx.length === 0 ? (
                  <p className="text-xs text-ink-muted">No MX records configured for {report.local.domain}.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-hairline text-ink-muted font-mono text-[10px] uppercase">
                          <th className="py-2 pr-3">Pref</th>
                          <th className="py-2 pr-3">Exchange Host</th>
                          <th className="py-2">Provider</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline font-mono">
                        {report.mx.map((m, idx) => (
                          <tr key={`${m.exchange}-${idx}`}>
                            <td className="py-2 pr-3 text-ink-muted">{m.priority}</td>
                            <td className="py-2 pr-3 text-ink break-all">{m.exchange}</td>
                            <td className="py-2 text-ink-2 font-sans">{m.providerGuess || 'Custom / Self-hosted'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PanelCard>

              <PanelCard title="Transport Security & Domain RDAP" subtitle={report.domainRdap?.queriedUrl || 'MTA-STS, TLS-RPT, BIMI & Registrar RDAP'}>
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge tone={report.mtaSts.txtPresent ? 'safe' : 'warn'}>
                      MTA-STS: {report.mtaSts.txtPresent ? 'Published' : 'Missing'}
                    </StatusBadge>
                    <StatusBadge tone={report.mtaSts.tlsRptPresent ? 'safe' : 'neutral'}>
                      TLS-RPT: {report.mtaSts.tlsRptPresent ? 'Published' : 'Not Found'}
                    </StatusBadge>
                    <StatusBadge tone={report.mtaSts.bimiPresent ? 'safe' : 'neutral'}>
                      BIMI: {report.mtaSts.bimiPresent ? 'Published' : 'Not Found'}
                    </StatusBadge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      ['Registrar', report.domainRdap?.registrar || '—'],
                      ['Registered', report.domainRdap?.registrationDate || '—'],
                      ['Expiration', report.domainRdap?.expirationDate || '—'],
                      ['Status', report.domainRdap?.status?.join(', ') || '—'],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1 min-w-0">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">{k}</div>
                        <div className="font-mono text-xs text-ink break-all">{v}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </PanelCard>
            </div>
          )}

          {activeTab === 'exposure' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard title="Public Breach Exposure" subtitle={report.breaches.externalEmailSourceNote}>
                {report.breaches.externalEmailBreaches.length === 0 && report.breaches.domainCatalogMatches.length === 0 ? (
                  <div className="flex items-start gap-2.5 text-xs text-safe-ink">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Zero matching incidents in queried public catalogs.</span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {[...report.breaches.externalEmailBreaches, ...report.breaches.domainCatalogMatches].map((b, i) => (
                      <div key={`${b.name}-${i}`} className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink">{b.title}</span>
                          <div className="flex items-center gap-1.5">
                            <StatusBadge tone={b.source === 'xposedornot-public' ? 'danger' : 'warn'}>
                              {b.breachDate}
                            </StatusBadge>
                          </div>
                        </div>
                        {b.dataClasses.length > 0 && (
                          <div className="text-[11px] text-ink-3 break-words">
                            Exposed classes: {b.dataClasses.join(', ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </PanelCard>

              <PanelCard title="Domain Reputation & Executive Summary" subtitle="SURBL domain blocklist & posture takeaways">
                <div className="space-y-3">
                  {report.reputation.dnsbl.map((d) => (
                    <div key={d.zone} className="rounded-md border border-hairline bg-surface-inset p-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-mono font-semibold text-ink">{d.zone}</div>
                        <div className="text-ink-3">{d.detail}</div>
                      </div>
                      <StatusBadge tone={d.listed ? 'danger' : 'safe'}>{d.listed ? 'listed' : 'clean'}</StatusBadge>
                    </div>
                  ))}
                  <ul className="space-y-1.5 text-xs text-ink-2">
                    {report.reputation.summary.map((line, idx) => (
                      <li key={idx} className="rounded border border-hairline bg-surface-inset px-3 py-2">{line}</li>
                    ))}
                  </ul>
                </div>
              </PanelCard>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

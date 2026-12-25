import React, { useEffect, useRef, useState } from 'react';
import {
  Globe,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  RefreshCw,
  Lock,
} from 'lucide-react';
import { useFileDrop } from '../../context/FileDropContext';
import { buildDnsSslCsv, type DnsSslAuditReport, type DnsSslFinding } from '../../utils/dnsSslAudit';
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

export const DnsSslAuditor: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [domain, setDomain] = useState('github.com');
  const [ownershipConfirmed, setOwnershipConfirmed] = useState(false);
  const [verifyToken, setVerifyToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<DnsSslAuditReport | null>(null);
  const [activeTab, setActiveTab] = useState<'findings' | 'tls' | 'dns'>('findings');
  const [snippetTab, setSnippetTab] = useState<'dnsCaa' | 'nginxTls' | 'caddyTls'>('dnsCaa');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('dns-ssl-auditor');
    if (dropped?.text) {
      const cleaned = dropped.text
        .trim()
        .replace(/^https?:\/\//i, '')
        .split('/')[0]
        .split(':')[0];
      if (cleaned) setDomain(cleaned);
    }
  }, [consumeForTool]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const runAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = domain.trim();
    if (!cleaned || loading) return;

    if (!ownershipConfirmed) {
      setError('Confirm you own or are authorized to audit this domain before running live DNS and TLS checks.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/tools/dns-ssl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: cleaned,
          ownershipConfirmed,
          ...(verifyToken.trim() ? { verifyToken: verifyToken.trim() } : {}),
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Audit failed (HTTP ${res.status}).`);
      }
      setReport(data as DnsSslAuditReport);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setError((err as Error)?.message || 'Unable to complete DNS & SSL audit.');
    } finally {
      setLoading(false);
    }
  };

  const renderSeverityIcon = (severity: DnsSslFinding['severity']) => {
    switch (severity) {
      case 'pass':
        return <CheckCircle2 className="w-4 h-4 text-safe shrink-0 mt-0.5" />;
      case 'warn':
        return <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />;
      case 'fail':
        return <XCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />;
      default:
        return <Info className="w-4 h-4 text-accent-ink shrink-0 mt-0.5" />;
    }
  };

  const gradeTone = (grade: string): 'safe' | 'warn' | 'danger' => {
    if (grade === 'A+' || grade === 'A') return 'safe';
    if (grade === 'B' || grade === 'C') return 'warn';
    return 'danger';
  };

  const totalDnsRecords = report
    ? report.records.a.length +
      report.records.aaaa.length +
      report.records.mx.length +
      report.records.txt.length +
      report.records.caa.length +
      report.records.ns.length
    : 0;

  return (
    <div className="space-y-6">
      <form onSubmit={runAudit} className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-6 space-y-1.5">
            <FieldLabel htmlFor="dns-ssl-domain">Authorized Domain Name</FieldLabel>
            <div className="relative">
              <Globe aria-hidden="true" className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="dns-ssl-domain"
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="example.com"
                spellCheck={false}
                className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
              />
            </div>
          </div>

          <div className="lg:col-span-4 space-y-1.5">
            <FieldLabel htmlFor="dns-ssl-token">
              Optional TXT Token (_credentia-verify)
            </FieldLabel>
            <input
              id="dns-ssl-token"
              type="text"
              value={verifyToken}
              onChange={(e) => setVerifyToken(e.target.value)}
              placeholder="credentia-verify=..."
              spellCheck={false}
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
            />
          </div>

          <div className="lg:col-span-2 flex items-center gap-2">
            <button
              type="submit"
              disabled={loading || !domain.trim() || !ownershipConfirmed}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed text-on-accent font-semibold text-xs sm:text-sm px-4 py-2.5 transition-colors cursor-pointer min-h-[44px]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Auditing…' : 'Run Audit'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface-inset p-3.5">
          <label className="flex items-start gap-2.5 text-xs text-ink-2 cursor-pointer select-none min-h-[24px]">
            <input
              type="checkbox"
              checked={ownershipConfirmed}
              onChange={(e) => setOwnershipConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-strong text-accent focus:ring-accent cursor-pointer shrink-0"
            />
            <span>
              <strong className="text-ink font-semibold">Target Authorization Confirmed:</strong> I own this domain or hold explicit written authorization to inspect its public DNS records and TLS endpoint.
            </span>
          </label>

          <div className="flex items-center gap-2 shrink-0">
            {report && (
              <>
                <DownloadButton
                  filename={`${report.domain}-dns-ssl-audit.csv`}
                  content={buildDnsSslCsv(report)}
                  label="Export CSV"
                />
                <DownloadButton
                  filename={`${report.domain}-dns-ssl-audit.json`}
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
                setVerifyToken('');
              }}
            />
          </div>
        </div>
      </form>

      {error && (
        <InlineAlert tone="danger" title="Audit Blocked or Failed">
          {error}
        </InlineAlert>
      )}

      {loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
          </div>
          <SkeletonBlock className="h-48" />
        </div>
      )}

      {!loading && !report && !error && (
        <EmptyState
          icon={<CheckCircle2 className="w-8 h-8" />}
          title="Ready to audit public DNS records & TLS certificates"
          description="Confirm target authorization above and run an audit to inspect A, AAAA, MX, TXT, CAA, and NS records alongside a live TLS 1.2/1.3 handshake and X.509 certificate verification."
        />
      )}

      {!loading && report && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Posture Grade"
              value={`${report.evaluation.grade} (${report.evaluation.score}/100)`}
              sublabel={`${report.evaluation.findings.length} checks evaluated`}
              tone={gradeTone(report.evaluation.grade)}
            />
            <MetricTile
              label="TLS Protocol"
              value={report.tls.connected ? report.tls.protocol || 'Unknown' : 'Failed'}
              sublabel={report.tls.cipherStandardName || report.tls.cipherName || report.tls.error || 'Port 443'}
              tone={report.tls.protocol === 'TLSv1.3' ? 'safe' : report.tls.connected ? 'warn' : 'danger'}
            />
            <MetricTile
              label="Certificate Expiry"
              value={
                typeof report.tls.daysRemaining === 'number'
                  ? report.tls.daysRemaining >= 0
                    ? `${report.tls.daysRemaining} days`
                    : `Expired (${Math.abs(report.tls.daysRemaining)}d)`
                  : 'N/A'
              }
              sublabel={report.tls.issuerOrg || report.tls.issuerCN || 'Chain unavailable'}
              tone={
                typeof report.tls.daysRemaining !== 'number' || report.tls.daysRemaining < 0
                  ? 'danger'
                  : report.tls.daysRemaining <= 30
                  ? 'warn'
                  : 'safe'
              }
            />
            <MetricTile
              label="DNS Records"
              value={totalDnsRecords}
              sublabel={`CAA: ${report.records.caa.length} · NS: ${report.records.ns.length} · MX: ${report.records.mx.length}`}
              tone={report.records.caa.length > 0 ? 'safe' : 'warn'}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              ariaLabel="Audit Sections"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: 'findings', label: `Findings & Fixes (${report.evaluation.findings.length})` },
                { value: 'tls', label: 'TLS Certificate' },
                { value: 'dns', label: `DNS Records (${totalDnsRecords})` },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="safe">Ownership Confirmed</StatusBadge>
              {report.ownershipTxtVerified === true && (
                <StatusBadge tone="safe">TXT Verified</StatusBadge>
              )}
              {report.tls.ipAddress && (
                <StatusBadge tone="neutral">Peer: {report.tls.ipAddress}</StatusBadge>
              )}
            </div>
          </div>

          {activeTab === 'findings' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                {report.evaluation.findings.map((finding) => (
                  <div
                    key={finding.id}
                    className="rounded-md border border-hairline bg-surface p-4 flex items-start gap-3"
                  >
                    {renderSeverityIcon(finding.severity)}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-ink">{finding.title}</span>
                        <StatusBadge
                          tone={
                            finding.severity === 'pass'
                              ? 'safe'
                              : finding.severity === 'warn'
                              ? 'warn'
                              : finding.severity === 'fail'
                              ? 'danger'
                              : 'info'
                          }
                        >
                          {finding.category}
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-ink-3 leading-relaxed break-words">{finding.detail}</p>
                      {finding.remediation && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-surface-inset border border-hairline px-3 py-2 font-mono text-[11px] text-ink-2">
                          <span className="break-all">{finding.remediation}</span>
                          <CopyButton text={finding.remediation} label="Copy fix" />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <PanelCard
                title="Hardening Snippets"
                subtitle="Ready-to-apply DNS CAA & TLS 1.3 hardening examples"
                actions={
                  <div className="flex items-center gap-2">
                    <SegmentedControl
                      ariaLabel="Remediation Format"
                      value={snippetTab}
                      onChange={setSnippetTab}
                      options={[
                        { value: 'dnsCaa', label: 'DNS CAA' },
                        { value: 'nginxTls', label: 'Nginx TLS' },
                        { value: 'caddyTls', label: 'Caddy' },
                      ]}
                    />
                    <CopyButton text={report.evaluation.snippets[snippetTab]} />
                  </div>
                }
              >
                <pre className="rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink-2 overflow-x-auto">
                  {report.evaluation.snippets[snippetTab]}
                </pre>
              </PanelCard>
            </div>
          )}

          {activeTab === 'tls' && (
            <PanelCard
              title="TLS Handshake & X.509 Certificate Metadata"
              subtitle={`Inspected live via port 443 (SNI: ${report.domain})`}
              actions={
                report.tls.fingerprint256 ? (
                  <CopyButton text={report.tls.fingerprint256} label="Copy SHA-256" />
                ) : undefined
              }
            >
              {!report.tls.connected ? (
                <InlineAlert tone="danger" title="TLS Handshake Unavailable">
                  {report.tls.error || 'Could not establish a TLS connection on port 443.'}
                </InlineAlert>
              ) : (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {[
                      ['Common Name (CN)', report.tls.subjectCN || '—'],
                      ['Chain Trust Status', report.tls.authorized ? 'Verified Trusted Chain' : `Untrusted (${report.tls.authorizationError || 'Error'})`],
                      ['Issuer Organization', report.tls.issuerOrg || report.tls.issuerCN || '—'],
                      ['Issuer Common Name', report.tls.issuerCN || '—'],
                      ['Negotiated Protocol', report.tls.protocol || '—'],
                      ['Cipher Suite', report.tls.cipherStandardName || report.tls.cipherName || '—'],
                      ['Valid From', report.tls.validFrom || '—'],
                      ['Valid Until', report.tls.validTo || '—'],
                      ['Serial Number', report.tls.serialNumber || '—'],
                      ['Peer IP Audited', report.tls.ipAddress || '—'],
                    ].map(([label, val]) => (
                      <div key={label} className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">{label}</div>
                        <div className="font-mono text-xs text-ink break-all">{val}</div>
                      </div>
                    ))}
                  </div>

                  {report.tls.fingerprint256 && (
                    <div className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                        <Lock className="w-3 h-3" />
                        <span>SHA-256 Certificate Fingerprint</span>
                      </div>
                      <div className="font-mono text-xs text-ink break-all">{report.tls.fingerprint256}</div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-ink">
                      Subject Alternative Names ({report.tls.subjectAltNames.length})
                    </div>
                    {report.tls.subjectAltNames.length === 0 ? (
                      <p className="text-xs text-ink-muted">No SAN entries present on leaf certificate.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {report.tls.subjectAltNames.map((san) => (
                          <span
                            key={san}
                            className="rounded border border-hairline bg-surface-inset px-2 py-1 font-mono text-[11px] text-ink-2"
                          >
                            {san}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </PanelCard>
          )}

          {activeTab === 'dns' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard title={`A & AAAA Address Records (${report.records.a.length + report.records.aaaa.length})`}>
                {report.records.a.length === 0 && report.records.aaaa.length === 0 ? (
                  <p className="text-xs text-ink-muted">No A or AAAA records returned.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-hairline text-ink-muted font-mono text-[10px] uppercase">
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2">Address</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline font-mono">
                        {report.records.a.map((ip) => (
                          <tr key={`a-${ip}`}>
                            <td className="py-2 pr-3 text-accent-ink">A</td>
                            <td className="py-2 text-ink break-all">{ip}</td>
                          </tr>
                        ))}
                        {report.records.aaaa.map((ip) => (
                          <tr key={`aaaa-${ip}`}>
                            <td className="py-2 pr-3 text-safe-ink">AAAA</td>
                            <td className="py-2 text-ink break-all">{ip}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PanelCard>

              <PanelCard title={`NS & CAA Authority Records (${report.records.ns.length + report.records.caa.length})`}>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Authoritative NS</div>
                    {report.records.ns.length === 0 ? (
                      <p className="text-xs text-ink-muted">No NS records found.</p>
                    ) : (
                      <ul className="space-y-1 font-mono text-xs text-ink">
                        {report.records.ns.map((ns) => (
                          <li key={ns} className="rounded bg-surface-inset border border-hairline px-2.5 py-1.5 break-all">{ns}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">CAA Certificate Restrictions</div>
                    {report.records.caa.length === 0 ? (
                      <p className="text-xs text-warn-ink">No CAA records published (any CA may issue certs).</p>
                    ) : (
                      <ul className="space-y-1 font-mono text-xs text-ink">
                        {report.records.caa.map((c, idx) => (
                          <li key={`${c.tag}-${idx}`} className="rounded bg-surface-inset border border-hairline px-2.5 py-1.5 break-all">
                            {c.critical} {c.tag} &quot;{c.value}&quot;
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </PanelCard>

              <PanelCard title={`MX Mail Exchangers (${report.records.mx.length})`}>
                {report.records.mx.length === 0 ? (
                  <p className="text-xs text-ink-muted">No MX records configured.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-hairline text-ink-muted font-mono text-[10px] uppercase">
                          <th className="py-2 pr-3">Priority</th>
                          <th className="py-2">Mail Exchange Host</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline font-mono">
                        {report.records.mx.map((mx, idx) => (
                          <tr key={`${mx.exchange}-${idx}`}>
                            <td className="py-2 pr-3 text-ink-muted">{mx.priority}</td>
                            <td className="py-2 text-ink break-all">{mx.exchange}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PanelCard>

              <PanelCard title={`TXT Records (${report.records.txt.length})`}>
                {report.records.txt.length === 0 ? (
                  <p className="text-xs text-ink-muted">No TXT records found at domain apex.</p>
                ) : (
                  <ul className="space-y-2 font-mono text-[11px]">
                    {report.records.txt.map((txt, idx) => (
                      <li key={idx} className="rounded border border-hairline bg-surface-inset p-2.5 text-ink-2 break-all">
                        {txt}
                      </li>
                    ))}
                  </ul>
                )}
              </PanelCard>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import {
  Globe,
  RefreshCw,
  Square,
  AlertTriangle,
  CheckCircle2,
  Server,
  MapPin,
  Network,
} from 'lucide-react';
import { useEngine } from '../../context/EngineContext';
import { useFileDrop } from '../../context/FileDropContext';
import { engineIpIntel } from '../../utils/engineClient';
import {
  buildIpIntelCsv,
  validateIpOrHostInput,
  type IpIntelligenceReport,
} from '../../utils/ipIntelligence';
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

const SAMPLE_TARGETS = [
  { label: '1.1.1.1 (Cloudflare)', value: '1.1.1.1' },
  { label: '8.8.8.8 (Google DNS)', value: '8.8.8.8' },
  { label: '2606:4700:4700::1111 (IPv6)', value: '2606:4700:4700::1111' },
  { label: '192.168.1.1 (Private RFC1918)', value: '192.168.1.1' },
];

export const IpIntelTool: React.FC = () => {
  const { connected, engineUrl, token } = useEngine();
  const { consumeForTool } = useFileDrop();
  const [query, setQuery] = useState('1.1.1.1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<IpIntelligenceReport | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'network' | 'reputation'>('overview');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('ip-intelligence');
    if (dropped?.text) {
      const cleaned = dropped.text.trim().split(/\s+/)[0];
      if (cleaned) setQuery(cleaned);
    }
  }, [consumeForTool]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const localCheck = validateIpOrHostInput(query);

  const runLookup = async (e?: React.FormEvent, overrideTarget?: string) => {
    e?.preventDefault();
    const target = (overrideTarget ?? query).trim();
    if (!target || loading) return;

    const check = validateIpOrHostInput(target);
    if (!check.valid) {
      setError(check.error || 'Enter a valid IPv4, IPv6, or public hostname.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      let data: IpIntelligenceReport;
      if (connected && token) {
        data = await engineIpIntel(engineUrl, token, target, controller.signal);
      } else {
        const res = await fetch('/api/tools/ip-intel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: target }),
          signal: controller.signal,
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || `Lookup failed (HTTP ${res.status}).`);
        }
        data = json as IpIntelligenceReport;
      }
      setReport(data);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setError('Lookup cancelled.');
        return;
      }
      setError((err as Error)?.message || 'Unable to retrieve IP intelligence.');
    } finally {
      setLoading(false);
    }
  };

  const riskTone = (level: IpIntelligenceReport['reputation']['riskLevel']): 'safe' | 'warn' | 'danger' => {
    if (level === 'low') return 'safe';
    if (level === 'moderate' || level === 'elevated') return 'warn';
    return 'danger';
  };

  return (
    <div className="space-y-6">
      <form onSubmit={runLookup} className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-8 space-y-1.5 min-w-0">
            <FieldLabel htmlFor="ip-intel-input">IPv4 Address, IPv6 Address, or Public Hostname</FieldLabel>
            <div className="relative">
              <Globe aria-hidden="true" className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="ip-intel-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="1.1.1.1 or 2606:4700:4700::1111 or github.com"
                spellCheck={false}
                className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
              />
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={loading || !query.trim() || !localCheck.valid}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed text-on-accent font-semibold text-xs sm:text-sm px-4 py-2.5 transition-colors cursor-pointer min-h-[44px]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Querying…' : 'Inspect IP'}</span>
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

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface-inset p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">Examples:</span>
            {SAMPLE_TARGETS.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => {
                  setQuery(s.value);
                  void runLookup(undefined, s.value);
                }}
                className="rounded border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink-2 hover:text-ink hover:border-strong transition-colors cursor-pointer min-h-[36px]"
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={connected ? 'safe' : 'info'}>
              {connected ? 'Via Local Engine (127.0.0.1)' : 'Via Stateless API Proxy'}
            </StatusBadge>
            {report && (
              <>
                <DownloadButton
                  filename={`ip-intel-${report.ip.replace(/:/g, '_')}.csv`}
                  content={buildIpIntelCsv(report)}
                  label="Export CSV"
                />
                <DownloadButton
                  filename={`ip-intel-${report.ip.replace(/:/g, '_')}.json`}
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
      </form>

      <InlineAlert tone="info" title="External API, Rate Limits, Cost &amp; Data-Sharing Disclosure">
        Cost: $0 (no AI, no paid API keys required). Syntax and RFC range checks run on-device. For public IPs, {connected ? 'your Credentia Local Engine' : 'our stateless API route'} sends only the queried IP or resolved hostname to free public registries: ipwho.is (~10k req/mo shared free tier) with geojs.io fallback, Team Cymru ASN DNS, direct IANA RIR RDAP, Tor Project DNSEL, SpamCop/DroneBL DNSBLs, and Shodan InternetDB (best-effort fair-use rate limits). Reserved RFC1918/loopback IPs never leave your device.
      </InlineAlert>

      {error && (
        <InlineAlert tone="danger" title="IP Inspection Stopped">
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
          icon={<Network className="w-8 h-8" />}
          title="Ready to inspect IP geolocation, ASN, RDAP & reputation"
          description="Enter an IPv4 address, IPv6 address, or public hostname above to correlate Team Cymru BGP routing, direct RIR RDAP ownership, reverse DNS, Tor/VPN/cloud classification, and open-port exposure."
        />
      )}

      {!loading && report && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label={`Resolved IPv${report.version}`}
              value={report.ip}
              sublabel={`Scope: ${report.range}${report.resolvedFromDomain ? ` · From ${report.resolvedFromDomain}` : ''}`}
              tone={report.isPublic ? 'accent' : 'default'}
            />
            <MetricTile
              label="Location"
              value={[report.geolocation.city, report.geolocation.countryCode].filter(Boolean).join(', ') || report.geolocation.country || (report.isPublic ? 'Unavailable' : 'Non-Public')}
              sublabel={report.geolocation.timezone || report.geolocation.region || 'Regional GeoIP estimate'}
              tone="default"
            />
            <MetricTile
              label="Network & ASN"
              value={report.asn.asnLabel || (report.isPublic ? 'Unannounced' : 'Reserved')}
              sublabel={report.asn.org || report.asn.isp || 'No ASN org string'}
              tone="default"
            />
            <MetricTile
              label="Reputation & Classification"
              value={report.reputation.riskLevel.toUpperCase()}
              sublabel={
                report.classification.isTorExit
                  ? 'Tor Exit Node'
                  : report.classification.isVpnOrProxyLikely
                  ? 'VPN / Proxy Signal'
                  : report.classification.isHostingOrCloud
                  ? 'Cloud / Hosting Infrastructure'
                  : 'Standard / Low Risk'
              }
              tone={riskTone(report.reputation.riskLevel)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              ariaLabel="IP Intelligence Sections"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: 'overview', label: 'Overview & Geo/VPN' },
                { value: 'network', label: 'ASN, RDAP & rDNS' },
                { value: 'reputation', label: `Reputation & Surface (${report.internetDb?.ports.length ?? 0} ports)` },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              {report.classification.isHostingOrCloud && <StatusBadge tone="info">Hosting / Cloud</StatusBadge>}
              {report.classification.isAnycastOrCdn && <StatusBadge tone="info">Anycast / CDN</StatusBadge>}
              {report.classification.isTorExit && <StatusBadge tone="danger">Tor Exit</StatusBadge>}
              {report.classification.isVpnOrProxyLikely && !report.classification.isTorExit && (
                <StatusBadge tone="warn">VPN / Proxy Likely</StatusBadge>
              )}
              <StatusBadge tone="neutral">{report.executedVia}</StatusBadge>
            </div>
          </div>

          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard
                title="Geolocation & Coordinates"
                subtitle={report.geolocation.provider ? `GeoIP source: ${report.geolocation.provider} (city/region level only)` : 'RFC non-public address'}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    ['Country', report.geolocation.country ? `${report.geolocation.country} (${report.geolocation.countryCode || ''})` : '—'],
                    ['Region / State', report.geolocation.region || '—'],
                    ['City / Postal', [report.geolocation.city, report.geolocation.postal].filter(Boolean).join(' ') || '—'],
                    ['Timezone', [report.geolocation.timezone, report.geolocation.utcOffset].filter(Boolean).join(' ') || '—'],
                    ['Latitude / Longitude', report.geolocation.latitude !== undefined && report.geolocation.longitude !== undefined ? `${report.geolocation.latitude}, ${report.geolocation.longitude}` : '—'],
                    ['Reverse Pointer', report.reversePointer || '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1 min-w-0">
                      <div className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>{k}</span>
                      </div>
                      <div className="font-mono text-xs text-ink break-all">{v}</div>
                    </div>
                  ))}
                </div>
              </PanelCard>

              <PanelCard
                title="VPN, Proxy, Tor & Hosting Signals"
                subtitle={`Confidence: ${report.classification.confidence.toUpperCase()}`}
              >
                <div className="space-y-3">
                  <ul className="space-y-2">
                    {report.classification.signals.map((sig, i) => (
                      <li
                        key={i}
                        className="rounded-md border border-hairline bg-surface-inset px-3 py-2 text-xs text-ink-2 flex items-start gap-2"
                      >
                        {report.classification.isVpnOrProxyLikely || report.classification.isTorExit ? (
                          <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-safe shrink-0 mt-0.5" />
                        )}
                        <span className="break-words">{sig}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-ink-muted leading-relaxed">{report.classification.disclaimer}</p>
                </div>
              </PanelCard>
            </div>
          )}

          {activeTab === 'network' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard
                title="ASN, BGP Routing & Reverse DNS"
                subtitle="Correlated via Team Cymru DNS + PTR resolver"
              >
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      ['AS Number', report.asn.asnLabel || '—'],
                      ['Organization', report.asn.org || '—'],
                      ['ISP / Carrier', report.asn.isp || '—'],
                      ['BGP Prefix', report.asn.bgpPrefix || '—'],
                      ['Regional Registry (RIR)', report.asn.rir || '—'],
                      ['Allocation Date', report.asn.allocatedDate || '—'],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1 min-w-0">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">{k}</div>
                        <div className="font-mono text-xs text-ink break-all">{v}</div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                      Reverse DNS PTR Hostnames ({report.reverseDnsHostnames.length})
                    </div>
                    {report.reverseDnsHostnames.length === 0 ? (
                      <p className="text-xs text-ink-muted">No PTR record published.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {report.reverseDnsHostnames.map((host) => (
                          <span key={host} className="rounded border border-hairline bg-surface-inset px-2.5 py-1 font-mono text-xs text-ink break-all">
                            {host}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </PanelCard>

              <PanelCard
                title="Direct RIR RDAP / WHOIS Registration"
                subtitle={report.rdap?.queriedUrl || 'Bootstrapped directly from IANA RIR registries'}
                actions={
                  report.rdap?.abuseEmails && report.rdap.abuseEmails.length > 0 ? (
                    <CopyButton text={report.rdap.abuseEmails.join(', ')} label="Copy abuse email" />
                  ) : undefined
                }
              >
                {!report.rdap ? (
                  <p className="text-xs text-ink-muted">No RDAP registration payload returned for this address.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {[
                      ['Network Name', report.rdap.name || '—'],
                      ['Handle', report.rdap.handle || '—'],
                      ['CIDR / Range', report.rdap.cidr || '—'],
                      ['Country', report.rdap.country || '—'],
                      ['Registered', report.rdap.registrationDate || '—'],
                      ['Last Changed', report.rdap.lastChangedDate || '—'],
                      ['Abuse Contact(s)', report.rdap.abuseEmails?.join(', ') || 'None listed'],
                      ['Entities', report.rdap.entityNames?.join(', ') || '—'],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1 min-w-0">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">{k}</div>
                        <div className="font-mono text-xs text-ink break-all">{v}</div>
                      </div>
                    ))}
                  </div>
                )}
              </PanelCard>
            </div>
          )}

          {activeTab === 'reputation' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PanelCard title="Tor, DNSBL & Reputation Findings" subtitle="Deterministic public blocklist and exit-node checks">
                <div className="space-y-2.5">
                  {report.reputation.findings.map((f) => (
                    <div key={f.source} className="rounded-md border border-hairline bg-surface-inset p-3 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="font-mono text-xs font-semibold text-ink break-words">{f.source}</div>
                        <p className="text-xs text-ink-3 break-words">{f.detail}</p>
                      </div>
                      <StatusBadge tone={f.status === 'listed' ? 'danger' : f.status === 'clean' ? 'safe' : 'neutral'}>
                        {f.status}
                      </StatusBadge>
                    </div>
                  ))}
                </div>
              </PanelCard>

              <PanelCard title="Shodan InternetDB Passive Surface" subtitle="Free unauthenticated host index (internetdb.shodan.io)">
                {!report.internetDb ? (
                  <p className="text-xs text-ink-muted">No open ports or vulnerabilities indexed in Shodan InternetDB for this IP.</p>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
                        Indexed Open Ports ({report.internetDb.ports.length})
                      </div>
                      {report.internetDb.ports.length === 0 ? (
                        <span className="text-ink-muted">None indexed</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {report.internetDb.ports.map((p) => (
                            <span key={p} className="rounded border border-hairline bg-surface-inset px-2 py-1 font-mono text-xs text-ink">
                              <Server className="w-3 h-3 inline mr-1 text-accent-ink" />
                              {p}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
                        Candidate CVEs ({report.internetDb.vulns.length})
                      </div>
                      {report.internetDb.vulns.length === 0 ? (
                        <span className="text-safe-ink">Zero CVEs reported in InternetDB</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {report.internetDb.vulns.map((cve) => (
                            <StatusBadge key={cve} tone="warn">{cve}</StatusBadge>
                          ))}
                        </div>
                      )}
                    </div>

                    {report.internetDb.cpes.length > 0 && (
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
                          Software CPE Fingerprints ({report.internetDb.cpes.length})
                        </div>
                        <ul className="space-y-1 font-mono text-[11px] text-ink-2">
                          {report.internetDb.cpes.slice(0, 10).map((cpe) => (
                            <li key={cpe} className="rounded bg-surface-inset border border-hairline px-2 py-1 break-all">{cpe}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </PanelCard>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

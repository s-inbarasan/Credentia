import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PackageSearch,
  AlertTriangle,
  Upload,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { useFileDrop } from '../../context/FileDropContext';
import {
  MAX_OSV_BATCH_PACKAGES,
  buildDependencyAuditCsv,
  deduplicateQueryTuples,
  parseDependencyManifest,
  type AdvisorySeverity,
  type DependencyAuditReport,
} from '../../utils/dependencyAudit';
import {
  ClearAction,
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

const SAMPLE_PACKAGE_JSON = `{
  "name": "payments-portal",
  "version": "1.0.0",
  "dependencies": {
    "lodash": "4.17.20",
    "axios": "0.21.1",
    "express": "4.18.2",
    "jsonwebtoken": "8.5.1"
  },
  "devDependencies": {
    "minimist": "1.2.5"
  }
}`;

const SAMPLE_REQUIREMENTS_TXT = `# Core Python web stack
Django==3.2.12
requests==2.28.1
PyYAML==5.3.1
urllib3==1.26.4
`;

const SAMPLE_GO_MOD = `module github.com/acme/gateway

go 1.22

require (
\tgolang.org/x/crypto v0.14.0
\tgithub.com/gin-gonic/gin v1.9.0
\tgoogle.golang.org/grpc v1.56.2 // indirect
)`;

export const DependencyAuditor: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [manifestText, setManifestText] = useState(SAMPLE_PACKAGE_JSON);
  const [filename, setFilename] = useState('package.json');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auditReport, setAuditReport] = useState<DependencyAuditReport | null>(null);
  const [severityFilter, setSeverityFilter] = useState<'ALL' | AdvisorySeverity>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'advisories' | 'parsed'>('advisories');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('dependency-auditor');
    if (!dropped) return;
    setAuditReport(null);
    setError(null);
    if (dropped.text !== undefined) {
      setManifestText(dropped.text);
      setFilename(dropped.file?.name || '');
    } else if (dropped.file) {
      const name = dropped.file.name;
      dropped.file
        .text()
        .then((txt) => {
          setManifestText(txt);
          setFilename(name);
        })
        .catch(() => {});
    }
  }, [consumeForTool]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const parsed = useMemo(
    () => parseDependencyManifest(manifestText, filename),
    [manifestText, filename]
  );

  const queryTuples = useMemo(
    () => deduplicateQueryTuples(parsed.dependencies),
    [parsed.dependencies]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Manifest file exceeds 2 MB limit.');
      return;
    }
    try {
      const text = await file.text();
      setFilename(file.name);
      setManifestText(text);
      setAuditReport(null);
      setError(null);
    } catch {
      setError('Could not read the selected file.');
    }
  };

  const runOsvCheck = async () => {
    if (queryTuples.length === 0 || loading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/tools/dependency-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packages: queryTuples }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `OSV advisory lookup failed (HTTP ${res.status}).`);
      }
      setAuditReport(data as DependencyAuditReport);
      setViewMode('advisories');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setError((err as Error)?.message || 'Failed to check OSV.dev advisories.');
    } finally {
      setLoading(false);
    }
  };

  const filteredVulns = useMemo(() => {
    if (!auditReport) return [];
    const q = searchQuery.trim().toLowerCase();
    return auditReport.vulnerabilities.filter((v) => {
      if (severityFilter !== 'ALL' && v.severityLabel !== severityFilter) return false;
      if (!q) return true;
      return (
        v.id.toLowerCase().includes(q) ||
        v.packageName.toLowerCase().includes(q) ||
        v.summary.toLowerCase().includes(q) ||
        v.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [auditReport, severityFilter, searchQuery]);

  const severityTone = (sev: AdvisorySeverity): 'danger' | 'warn' | 'info' | 'neutral' => {
    if (sev === 'CRITICAL' || sev === 'HIGH') return 'danger';
    if (sev === 'MEDIUM') return 'warn';
    if (sev === 'LOW') return 'info';
    return 'neutral';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.txt,.mod"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs font-medium text-ink cursor-pointer min-h-[40px]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Load File</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setFilename('package.json');
              setManifestText(SAMPLE_PACKAGE_JSON);
              setAuditReport(null);
              setError(null);
            }}
            className="rounded-md border border-hairline bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-2 cursor-pointer min-h-[40px]"
          >
            Sample npm
          </button>
          <button
            type="button"
            onClick={() => {
              setFilename('requirements.txt');
              setManifestText(SAMPLE_REQUIREMENTS_TXT);
              setAuditReport(null);
              setError(null);
            }}
            className="rounded-md border border-hairline bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-2 cursor-pointer min-h-[40px]"
          >
            Sample PyPI
          </button>
          <button
            type="button"
            onClick={() => {
              setFilename('go.mod');
              setManifestText(SAMPLE_GO_MOD);
              setAuditReport(null);
              setError(null);
            }}
            className="rounded-md border border-hairline bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-2 cursor-pointer min-h-[40px]"
          >
            Sample Go
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {auditReport && (
            <>
              <DownloadButton
                filename="dependency-advisories.csv"
                content={buildDependencyAuditCsv(auditReport.vulnerabilities)}
                label="Export CSV"
              />
              <DownloadButton
                filename="dependency-advisories.json"
                jsonData={auditReport}
                label="Export JSON"
              />
            </>
          )}
          <ClearAction
            disabled={!manifestText && !auditReport}
            onConfirmClear={() => {
              setManifestText('');
              setFilename('');
              setAuditReport(null);
              setError(null);
            }}
          />
        </div>
      </div>

      <div className="space-y-2">
        <FieldLabel
          htmlFor="dep-manifest-input"
          right={
            <span className="font-mono text-[11px] text-ink-muted">
              Detected: <strong className="text-ink">{parsed.format}</strong> · {queryTuples.length} queryable package(s)
            </span>
          }
        >
          Manifest Content (Parsed Locally in Browser RAM)
        </FieldLabel>
        <textarea
          id="dep-manifest-input"
          rows={9}
          value={manifestText}
          onChange={(e) => {
            setManifestText(e.target.value);
            setAuditReport(null);
          }}
          spellCheck={false}
          placeholder="Paste package.json, requirements.txt, or go.mod..."
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface-inset p-3.5">
        <div className="text-xs text-ink-3 space-y-0.5 min-w-0">
          <div className="font-medium text-ink">
            Privacy guarantee: only parsed <code className="font-mono text-[11px]">{'{ ecosystem, name, version }'}</code> tuples are queried.
          </div>
          <div>
            Your manifest file stays in browser memory. Up to {MAX_OSV_BATCH_PACKAGES} unique dependencies checked per stateless OSV.dev batch.
          </div>
        </div>
        <button
          type="button"
          onClick={runOsvCheck}
          disabled={loading || queryTuples.length === 0}
          className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed text-on-accent font-semibold text-xs sm:text-sm px-4 py-2.5 transition-colors cursor-pointer min-h-[44px] shrink-0"
        >
          <PackageSearch className="w-4 h-4" />
          <span>{loading ? 'Querying OSV.dev…' : `Check ${queryTuples.length} Package(s)`}</span>
        </button>
      </div>

      {parsed.warnings.length > 0 && (
        <InlineAlert tone="info" title="Manifest Parser Notes">
          {parsed.warnings.join(' ')}
        </InlineAlert>
      )}

      {error && (
        <InlineAlert tone="danger" title="Advisory Lookup Error">
          {error}
        </InlineAlert>
      )}

      {loading && (
        <div className="space-y-3">
          <SkeletonBlock className="h-20" />
          <SkeletonBlock className="h-52" />
        </div>
      )}

      {!loading && (auditReport || parsed.dependencies.length > 0) && (
        <div className="space-y-4">
          {auditReport && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <MetricTile
                label="Packages Queried"
                value={auditReport.totalChecked}
                sublabel={`Manifest: ${parsed.format}`}
                tone="default"
              />
              <MetricTile
                label="Vulnerable Packages"
                value={auditReport.vulnerablePackages}
                sublabel={auditReport.vulnerablePackages === 0 ? 'No matching advisories' : 'Requires upgrade review'}
                tone={auditReport.vulnerablePackages > 0 ? 'danger' : 'safe'}
              />
              <MetricTile
                label="Total Advisories"
                value={auditReport.totalAdvisories}
                sublabel={auditReport.truncatedHydration ? 'Showing top 40 hydrated' : 'OSV.dev live index'}
                tone={auditReport.totalAdvisories > 0 ? 'warn' : 'safe'}
              />
              <MetricTile
                label="Critical / High"
                value={
                  auditReport.vulnerabilities.filter(
                    (v) => v.severityLabel === 'CRITICAL' || v.severityLabel === 'HIGH'
                  ).length
                }
                sublabel="Priority remediation"
                tone="danger"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              ariaLabel="Dependency View"
              value={viewMode}
              onChange={setViewMode}
              options={[
                {
                  value: 'advisories',
                  label: `Advisories (${auditReport ? auditReport.totalAdvisories : 'Run Check'})`,
                },
                {
                  value: 'parsed',
                  label: `Parsed Dependencies (${parsed.dependencies.length})`,
                },
              ]}
            />

            {viewMode === 'advisories' && auditReport && auditReport.vulnerabilities.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter CVE, package, summary..."
                  className="rounded-md border border-hairline bg-surface-inset px-3 py-1.5 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[38px]"
                />
                <select
                  aria-label="Filter by severity"
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value as 'ALL' | AdvisorySeverity)}
                  className="rounded-md border border-hairline bg-surface-inset px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none min-h-[38px]"
                >
                  <option value="ALL">All Severities</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                  <option value="UNKNOWN">Unknown</option>
                </select>
              </div>
            )}
          </div>

          {viewMode === 'advisories' && (
            !auditReport ? (
              <EmptyState
                icon={<AlertTriangle className="w-8 h-8" />}
                title="Manifest parsed locally — ready for OSV advisory check"
                description={`Found ${parsed.dependencies.length} dependency entries (${queryTuples.length} unique packages with resolved versions). Click "Check ${queryTuples.length} Package(s)" to query OSV.dev statelessly.`}
              />
            ) : filteredVulns.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="w-8 h-8 text-safe" />}
                title={
                  auditReport.totalAdvisories === 0
                    ? 'Zero known OSV advisories matched'
                    : 'No advisories match your current filter'
                }
                description={
                  auditReport.totalAdvisories === 0
                    ? `Checked ${auditReport.totalChecked} package version tuple(s) against OSV.dev with no vulnerability matches.`
                    : 'Adjust your severity filter or search text to inspect matched advisories.'
                }
              />
            ) : (
              <PanelCard
                title={`Matched Security Advisories (${filteredVulns.length})`}
                subtitle="Sorted by severity with patched version guidance from OSV.dev"
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-hairline text-ink-muted font-mono text-[10px] uppercase">
                        <th className="py-2 pr-3">Severity</th>
                        <th className="py-2 pr-3">Advisory</th>
                        <th className="py-2 pr-3">Package</th>
                        <th className="py-2 pr-3">Installed</th>
                        <th className="py-2 pr-3">Fixed In</th>
                        <th className="py-2">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline align-top">
                      {filteredVulns.map((v, idx) => (
                        <tr key={`${v.id}-${v.packageName}-${idx}`}>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <StatusBadge tone={severityTone(v.severityLabel)}>
                              {v.severityLabel}
                              {v.cvssScore !== null ? ` (${v.cvssScore})` : ''}
                            </StatusBadge>
                          </td>
                          <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                            <a
                              href={`https://osv.dev/vulnerability/${encodeURIComponent(v.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-accent-ink hover:underline"
                            >
                              <span>{v.id}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            {v.aliases.length > 0 && (
                              <div className="text-[10px] text-ink-muted mt-0.5">{v.aliases.slice(0, 2).join(', ')}</div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-ink">
                            <div>{v.packageName}</div>
                            <div className="text-[10px] text-ink-muted">{v.ecosystem}</div>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-ink-2 whitespace-nowrap">{v.installedVersion}</td>
                          <td className="py-2.5 pr-3 font-mono text-safe-ink">
                            {v.fixedVersions.length > 0 ? v.fixedVersions.join(', ') : <span className="text-ink-muted">Review advisory</span>}
                          </td>
                          <td className="py-2.5 text-ink-2 leading-relaxed min-w-[240px] max-w-md">{v.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PanelCard>
            )
          )}

          {viewMode === 'parsed' && (
            <PanelCard
              title={`Parsed Dependencies (${parsed.dependencies.length})`}
              subtitle="Extracted strictly in browser RAM prior to OSV tuple lookup"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-hairline text-ink-muted font-mono text-[10px] uppercase">
                      <th className="py-2 pr-3">Ecosystem</th>
                      <th className="py-2 pr-3">Package</th>
                      <th className="py-2 pr-3">Spec</th>
                      <th className="py-2 pr-3">Queried Version</th>
                      <th className="py-2">Scope &amp; Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline align-top">
                    {parsed.dependencies.map((dep, idx) => (
                      <tr key={`${dep.name}-${idx}`}>
                        <td className="py-2 pr-3 font-mono text-ink-muted">{dep.ecosystem}</td>
                        <td className="py-2 pr-3 font-mono text-ink">{dep.name}</td>
                        <td className="py-2 pr-3 font-mono text-ink-2">{dep.rawSpec}</td>
                        <td className="py-2 pr-3 font-mono text-ink">
                          {dep.version || <span className="text-warn-ink">Skipped</span>}
                        </td>
                        <td className="py-2 text-ink-muted">
                          <span className="font-mono text-[10px] uppercase mr-2">{dep.scope}</span>
                          {dep.note}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PanelCard>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState, useRef } from 'react';
import { Globe, RefreshCw, CheckCircle2, AlertTriangle, XCircle, ArrowRight } from 'lucide-react';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  SkeletonBlock,
  StatusBadge,
} from '../ui/WorkbenchUI';

interface HeaderRule {
  key: string;
  name: string;
  weight: number;
  evaluate: (value: string | undefined) => {
    rating: 'pass' | 'warn' | 'fail';
    finding: string;
    remediation: string;
  };
}

const SECURITY_RULES: HeaderRule[] = [
  {
    key: 'strict-transport-security',
    name: 'Strict-Transport-Security (HSTS)',
    weight: 18,
    evaluate: (val) => {
      if (!val) {
        return {
          rating: 'fail',
          finding: 'Missing HSTS header. Browsers may attempt unencrypted HTTP before redirecting.',
          remediation: 'Strict-Transport-Security: max-age=31536000; includeSubDomains; preload',
        };
      }
      const maxAgeMatch = val.match(/max-age=(\d+)/i);
      const maxAge = maxAgeMatch ? Number(maxAgeMatch[1]) : 0;
      const hasSub = /includeSubDomains/i.test(val);
      const hasPreload = /preload/i.test(val);
      if (maxAge >= 31536000 && hasSub && hasPreload) {
        return {
          rating: 'pass',
          finding: `Preload-ready HSTS enforced (${maxAge.toLocaleString()}s max-age with subdomains).`,
          remediation: 'Compliant with HSTS preload requirements.',
        };
      }
      return {
        rating: 'warn',
        finding: `HSTS present (${val}) but missing max-age >= 31536000, includeSubDomains, or preload.`,
        remediation: 'Strict-Transport-Security: max-age=31536000; includeSubDomains; preload',
      };
    },
  },
  {
    key: 'content-security-policy',
    name: 'Content-Security-Policy (CSP)',
    weight: 22,
    evaluate: (val) => {
      if (!val) {
        return {
          rating: 'fail',
          finding: 'Missing CSP header. Script origins, frames, and plugin sources are unrestricted.',
          remediation: "Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none';",
        };
      }
      const unsafe = /'unsafe-inline'|'unsafe-eval'/.test(val);
      const hasObjectNone = /object-src\s+'none'/i.test(val);
      if (unsafe) {
        return {
          rating: 'warn',
          finding: "CSP is configured but permits 'unsafe-inline' or 'unsafe-eval', weakening XSS defense.",
          remediation: 'Replace unsafe directives with cryptographic nonces or hashes.',
        };
      }
      if (!hasObjectNone) {
        return {
          rating: 'warn',
          finding: "CSP is active but does not explicitly set object-src 'none'.",
          remediation: "Add object-src 'none'; base-uri 'self'; to harden the existing policy.",
        };
      }
      return {
        rating: 'pass',
        finding: 'Restrictive Content-Security-Policy defined without unsafe inline/eval keywords.',
        remediation: 'Continue maintaining tight source allowlists as assets change.',
      };
    },
  },
  {
    key: 'x-content-type-options',
    name: 'X-Content-Type-Options',
    weight: 12,
    evaluate: (val) =>
      val && val.toLowerCase().includes('nosniff')
        ? {
            rating: 'pass',
            finding: 'MIME-type sniffing protection is enabled (nosniff).',
            remediation: 'Properly configured.',
          }
        : {
            rating: 'fail',
            finding: 'Missing nosniff directive. Browsers may misinterpret content MIME types.',
            remediation: 'X-Content-Type-Options: nosniff',
          },
  },
  {
    key: 'x-frame-options',
    name: 'X-Frame-Options',
    weight: 10,
    evaluate: (val) => {
      if (!val) {
        return {
          rating: 'fail',
          finding: 'Missing X-Frame-Options header. Verify whether CSP frame-ancestors prevents clickjacking.',
          remediation: 'X-Frame-Options: DENY',
        };
      }
      const upper = val.toUpperCase().trim();
      if (upper === 'DENY' || upper === 'SAMEORIGIN') {
        return {
          rating: 'pass',
          finding: `Clickjacking framing restricted (${upper}).`,
          remediation: 'Properly configured.',
        };
      }
      return {
        rating: 'warn',
        finding: `Non-standard or deprecated value: ${val}.`,
        remediation: 'Use DENY or SAMEORIGIN alongside CSP frame-ancestors.',
      };
    },
  },
  {
    key: 'referrer-policy',
    name: 'Referrer-Policy',
    weight: 10,
    evaluate: (val) => {
      if (!val) {
        return {
          rating: 'warn',
          finding: 'Referrer-Policy omitted. Browsers fall back to default referrer leakage behavior.',
          remediation: 'Referrer-Policy: strict-origin-when-cross-origin',
        };
      }
      if (/unsafe-url/i.test(val)) {
        return {
          rating: 'fail',
          finding: 'unsafe-url exposes full paths and query parameters to third-party origins.',
          remediation: 'Referrer-Policy: strict-origin-when-cross-origin',
        };
      }
      return {
        rating: 'pass',
        finding: `Referrer leakage constrained (${val}).`,
        remediation: 'Properly configured.',
      };
    },
  },
  {
    key: 'permissions-policy',
    name: 'Permissions-Policy',
    weight: 10,
    evaluate: (val) =>
      val
        ? {
            rating: 'pass',
            finding: `Browser feature APIs restricted (${val.length > 72 ? `${val.slice(0, 72)}…` : val}).`,
            remediation: 'Properly configured.',
          }
        : {
            rating: 'warn',
            finding: 'Permissions-Policy missing. Camera, mic, and geolocation defaults are unrestricted.',
            remediation: 'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
          },
  },
  {
    key: 'cross-origin-opener-policy',
    name: 'Cross-Origin-Opener-Policy (COOP)',
    weight: 6,
    evaluate: (val) =>
      val
        ? {
            rating: 'pass',
            finding: `Browsing context isolation enabled (${val}).`,
            remediation: 'Properly configured.',
          }
        : {
            rating: 'warn',
            finding: 'COOP not set. Cross-origin window references may share browsing contexts.',
            remediation: 'Cross-Origin-Opener-Policy: same-origin',
          },
  },
  {
    key: 'cross-origin-resource-policy',
    name: 'Cross-Origin-Resource-Policy (CORP)',
    weight: 6,
    evaluate: (val) =>
      val
        ? {
            rating: 'pass',
            finding: `Cross-origin resource embedding controlled (${val}).`,
            remediation: 'Properly configured.',
          }
        : {
            rating: 'warn',
            finding: 'CORP not set. Resources may be embedded by untrusted third-party sites.',
            remediation: 'Cross-Origin-Resource-Policy: same-site',
          },
  },
  {
    key: 'x-permitted-cross-domain-policies',
    name: 'X-Permitted-Cross-Domain-Policies',
    weight: 6,
    evaluate: (val) =>
      val && val.toLowerCase() === 'none'
        ? {
            rating: 'pass',
            finding: 'Legacy Flash/PDF cross-domain policy files disabled (none).',
            remediation: 'Properly configured.',
          }
        : {
            rating: 'warn',
            finding: 'Header missing or permissive. Defense-in-depth recommends setting "none".',
            remediation: 'X-Permitted-Cross-Domain-Policies: none',
          },
  },
];

const SNIPPETS = {
  nginx: `# Hardened Nginx Security Headers
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none';" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Resource-Policy "same-site" always;
add_header X-Permitted-Cross-Domain-Policies "none" always;
server_tokens off;`,
  caddy: `# Hardened Caddyfile Security Headers
header {
    Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
    Content-Security-Policy "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none';"
    X-Content-Type-Options "nosniff"
    X-Frame-Options "DENY"
    Referrer-Policy "strict-origin-when-cross-origin"
    Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"
    Cross-Origin-Opener-Policy "same-origin"
    Cross-Origin-Resource-Policy "same-site"
    X-Permitted-Cross-Domain-Policies "none"
    -Server
    -X-Powered-By
}`,
  apache: `# Hardened Apache (.htaccess / VirtualHost)
Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
Header always set Content-Security-Policy "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none';"
Header always set X-Content-Type-Options "nosniff"
Header always set X-Frame-Options "DENY"
Header always set Referrer-Policy "strict-origin-when-cross-origin"
Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"
Header always set Cross-Origin-Opener-Policy "same-origin"
Header always set Cross-Origin-Resource-Policy "same-site"
Header always set X-Permitted-Cross-Domain-Policies "none"
Header unset X-Powered-By
ServerTokens Prod
ServerSignature Off`,
};

export const HeaderAnalyzer: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [url, setUrl] = useState('https://github.com');

  useEffect(() => {
    const dropped = consumeForTool('header-analyzer');
    if (dropped?.text) {
      setUrl(dropped.text.trim());
    }
  }, [consumeForTool]);
  const [rawPasted, setRawPasted] = useState('');
  const [mode, setMode] = useState<'url' | 'paste'>('url');
  const [snippetTab, setSnippetTab] = useState<'nginx' | 'caddy' | 'apache'>('nginx');
  const [showRaw, setShowRaw] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [meta, setMeta] = useState<{
    statusCode: number;
    targetUrl: string;
    finalUrl: string;
    redirectChain: Array<{ url: string; status: number }>;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const runUrlScan = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const target = url.trim();
    if (!target || isLoading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setHeaders(null);
    setMeta(null);

    try {
      const res = await fetch('/api/check-headers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
        signal: controller.signal,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Inspection failed (HTTP ${res.status}).`);
      }

      setHeaders(data.headers || {});
      setMeta({
        statusCode: data.status,
        targetUrl: data.targetUrl || target,
        finalUrl: data.finalUrl || target,
        redirectChain: Array.isArray(data.redirectChain) ? data.redirectChain : [],
      });
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setError((err as Error)?.message || 'Unable to inspect target URL.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasteParse = () => {
    const text = rawPasted.trim();
    if (!text) return;

    const lines = text.split(/\r?\n/);
    const parsed: Record<string, string> = {};
    let parsedCount = 0;

    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        const k = line.slice(0, colonIdx).trim().toLowerCase();
        const v = line.slice(colonIdx + 1).trim();
        if (k && !k.includes(' ')) {
          parsed[k] = parsed[k] ? `${parsed[k]}, ${v}` : v;
          parsedCount++;
        }
      }
    }

    if (parsedCount === 0) {
      setError('No valid "Header-Name: value" lines found in the pasted input.');
      setHeaders(null);
      setMeta(null);
      return;
    }

    setError(null);
    setHeaders(parsed);
    setMeta({
      statusCode: 0,
      targetUrl: 'Manual header input',
      finalUrl: 'Manual header input',
      redirectChain: [],
    });
  };

  const evaluations = headers
    ? SECURITY_RULES.map((rule) => ({
        ...rule,
        value: headers[rule.key] ?? null,
        ...rule.evaluate(headers[rule.key]),
      }))
    : [];

  const totalWeight = SECURITY_RULES.reduce((acc, r) => acc + r.weight, 0);
  const earnedWeight = evaluations.reduce(
    (acc, ev) => acc + (ev.rating === 'pass' ? ev.weight : ev.rating === 'warn' ? ev.weight * 0.45 : 0),
    0
  );
  const score = headers ? Math.round((earnedWeight / totalWeight) * 100) : 0;

  const leaks: string[] = [];
  if (headers) {
    if (headers['server']) leaks.push(`Server: ${headers['server']}`);
    if (headers['x-powered-by']) leaks.push(`X-Powered-By: ${headers['x-powered-by']}`);
    if (headers['x-aspnet-version']) leaks.push(`X-AspNet-Version: ${headers['x-aspnet-version']}`);
    if (headers['x-runtime']) leaks.push(`X-Runtime: ${headers['x-runtime']}`);
  }

  let grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F' = 'F';
  if (score >= 92 && leaks.length === 0) grade = 'A+';
  else if (score >= 82) grade = 'A';
  else if (score >= 68) grade = 'B';
  else if (score >= 52) grade = 'C';
  else if (score >= 36) grade = 'D';

  const passCount = evaluations.filter((e) => e.rating === 'pass').length;
  const warnCount = evaluations.filter((e) => e.rating === 'warn').length;
  const failCount = evaluations.filter((e) => e.rating === 'fail').length;

  const reportExport = headers
    ? {
        auditedAt: new Date().toISOString(),
        targetUrl: meta?.finalUrl,
        httpStatus: meta?.statusCode || null,
        grade,
        score,
        disclosureHeaders: leaks,
        redirectChain: meta?.redirectChain || [],
        evaluations: evaluations.map(({ key, name, rating, value, finding, remediation }) => ({
          key,
          name,
          rating,
          value,
          finding,
          remediation,
        })),
        rawHeaders: headers,
      }
    : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Header input mode"
          value={mode}
          onChange={(v) => {
            setMode(v);
            setError(null);
          }}
          options={[
            { value: 'url', label: 'Live URL Scan' },
            { value: 'paste', label: 'Paste Raw Headers' },
          ]}
        />
        {headers && (
          <ClearAction
            onConfirmClear={() => {
              setHeaders(null);
              setMeta(null);
              setError(null);
            }}
            label="Clear report"
          />
        )}
      </div>

      {mode === 'url' ? (
        <form onSubmit={runUrlScan} className="space-y-2.5">
          <FieldLabel htmlFor="header-url-input">Target HTTP / HTTPS URL</FieldLabel>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="header-url-input"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
            />
            <button
              type="submit"
              disabled={isLoading || !url.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-accent px-5 py-2.5 text-xs font-semibold text-on-accent hover:bg-accent-hover transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[42px] shrink-0"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Auditing…
                </>
              ) : (
                <>
                  <Globe className="w-3.5 h-3.5" /> Audit headers
                </>
              )}
            </button>
          </div>
          <p className="text-[11px] text-ink-muted">
            Routed through Credentia&apos;s stateless proxy with DNS rebinding checks and manual redirect validation. Private IPs and loopback hosts are blocked.
          </p>
        </form>
      ) : (
        <div className="space-y-2.5">
          <FieldLabel htmlFor="raw-headers-input">Raw HTTP Response Headers</FieldLabel>
          <textarea
            id="raw-headers-input"
            value={rawPasted}
            onChange={(e) => setRawPasted(e.target.value)}
            placeholder={`HTTP/2 200\nStrict-Transport-Security: max-age=31536000; includeSubDomains; preload\nContent-Security-Policy: default-src 'self'; object-src 'none';\nX-Content-Type-Options: nosniff`}
            className="w-full h-36 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
          />
          <button
            type="button"
            onClick={handlePasteParse}
            disabled={!rawPasted.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-accent px-5 py-2.5 text-xs font-semibold text-on-accent hover:bg-accent-hover transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[40px]"
          >
            Analyze pasted headers
          </button>
        </div>
      )}

      {error && (
        <InlineAlert tone="danger" title="Inspection failed">
          {error}
        </InlineAlert>
      )}

      {isLoading && (
        <div className="space-y-3" aria-busy="true">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
          </div>
          <SkeletonBlock className="h-16" />
          <SkeletonBlock className="h-16" />
          <SkeletonBlock className="h-16" />
        </div>
      )}

      {!isLoading && headers && (
        <div className="space-y-6">
          {/* Summary strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-mono text-ink-muted truncate">{meta?.finalUrl}</p>
              <p className="text-xs text-ink-3">
                {meta?.statusCode ? `HTTP ${meta.statusCode} · ` : ''}
                {Object.keys(headers).length} response headers returned
              </p>
            </div>
            <div className="flex items-center gap-2">
              <CopyButton text={JSON.stringify(reportExport, null, 2)} label="Copy JSON" />
              <DownloadButton
                filename="credentia-headers-report.json"
                jsonData={reportExport}
                label="Export report"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Grade"
              value={grade}
              tone={grade === 'A+' || grade === 'A' ? 'safe' : grade === 'B' || grade === 'C' ? 'warn' : 'danger'}
              sublabel={`${score}/100 weighted score`}
            />
            <MetricTile label="Passed" value={passCount} tone="safe" sublabel="Controls verified" />
            <MetricTile label="Partial / Warn" value={warnCount} tone="warn" sublabel="Needs hardening" />
            <MetricTile label="Missing / Fail" value={failCount} tone={failCount > 0 ? 'danger' : 'default'} sublabel="Action required" />
          </div>

          {meta && meta.redirectChain.length > 0 && (
            <div className="rounded-md border border-hairline bg-surface-inset p-3.5 space-y-2">
              <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                Verified Redirect Chain ({meta.redirectChain.length} hop{meta.redirectChain.length > 1 ? 's' : ''})
              </p>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-ink-3">
                {meta.redirectChain.map((hop, idx) => (
                  <React.Fragment key={idx}>
                    <span className="break-all">
                      <span className="text-warn">[{hop.status}]</span> {hop.url}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
                  </React.Fragment>
                ))}
                <span className="text-safe break-all">
                  [{meta.statusCode}] {meta.finalUrl}
                </span>
              </div>
            </div>
          )}

          {leaks.length > 0 && (
            <InlineAlert tone="warn" title="Server fingerprint disclosure detected">
              <ul className="list-disc pl-4 space-y-0.5 font-mono text-[11px]">
                {leaks.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </InlineAlert>
          )}

          {/* Header evaluation table */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-mono uppercase tracking-wider text-ink-3">
              Security Header Checks ({evaluations.length})
            </h3>
            <div className="rounded-md border border-hairline divide-y divide-hairline overflow-hidden">
              {evaluations.map((ev) => (
                <div key={ev.key} className="bg-surface-inset p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {ev.rating === 'pass' ? (
                        <CheckCircle2 className="w-4 h-4 text-safe shrink-0" />
                      ) : ev.rating === 'warn' ? (
                        <AlertTriangle className="w-4 h-4 text-warn shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-danger shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-ink">{ev.name}</span>
                    </div>
                    <StatusBadge tone={ev.rating === 'pass' ? 'safe' : ev.rating === 'warn' ? 'warn' : 'danger'}>
                      {ev.rating}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-ink-3 leading-relaxed">{ev.finding}</p>
                  {ev.value && (
                    <div className="rounded border border-hairline bg-surface px-3 py-2 font-mono text-[11px] text-ink-2 break-all">
                      {ev.value}
                    </div>
                  )}
                  {ev.rating !== 'pass' && (
                    <div className="rounded border border-accent-border bg-accent-soft px-3 py-2 font-mono text-[11px] text-accent-ink break-all">
                      Recommended: {ev.remediation}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* All raw headers collapsible */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="text-xs font-medium text-accent-ink hover:text-accent-ink transition-colors cursor-pointer"
            >
              {showRaw ? 'Hide' : 'Show'} all raw response headers ({Object.keys(headers).length})
            </button>
            {showRaw && (
              <div className="rounded-md border border-hairline overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-surface-raised text-ink-muted border-b border-hairline">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Header</th>
                      <th className="py-2.5 px-3 font-medium">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline bg-surface-inset">
                    {Object.entries(headers)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([k, v]) => (
                        <tr key={k}>
                          <td className="py-2 px-3 text-accent-ink whitespace-nowrap align-top">{k}</td>
                          <td className="py-2 px-3 text-ink-2 break-all select-all">{v}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Hardening config generator */}
          <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-hairline bg-surface">
              <SegmentedControl
                ariaLabel="Server config format"
                value={snippetTab}
                onChange={setSnippetTab}
                options={[
                  { value: 'nginx', label: 'Nginx' },
                  { value: 'caddy', label: 'Caddy' },
                  { value: 'apache', label: 'Apache' },
                ]}
              />
              <CopyButton text={SNIPPETS[snippetTab]} label="Copy config" />
            </div>
            <pre className="p-4 text-xs font-mono text-ink-2 overflow-x-auto leading-relaxed">
              {SNIPPETS[snippetTab]}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

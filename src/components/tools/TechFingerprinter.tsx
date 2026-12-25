import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Globe,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  analyzeTechStack,
  evaluateDnsTxtOwnership,
  type DnsOwnershipEvaluation,
} from '../../utils/techFingerprint';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_HEADERS = `HTTP/2 200
server: nginx/1.24.0 (Ubuntu)
x-powered-by: Express
x-vercel-id: sin1::7f4a2
content-type: text/html; charset=utf-8
cf-ray: 8a1b2c3d4e5f-SIN`;

const SAMPLE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta name="generator" content="WordPress 6.6.2" />
    <script src="https://example.com/wp-content/themes/starter/app.js"></script>
    <script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>
  </head>
  <body>
    <script id="__NEXT_DATA__" type="application/json">{}</script>
  </body>
</html>`;

export const TechFingerprinter: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [mode, setMode] = useState<'offline' | 'live'>('offline');
  const [rawHeaders, setRawHeaders] = useState(SAMPLE_HEADERS);
  const [rawHtml, setRawHtml] = useState(SAMPLE_HTML);
  const [snippetTab, setSnippetTab] = useState<'nginx' | 'express' | 'caddy' | 'apache'>('nginx');

  // Live header check state (via SSRF-hardened /api/check-headers)
  const [targetUrl, setTargetUrl] = useState('https://github.com');
  const [liveHeaders, setLiveHeaders] = useState<Record<string, string> | null>(null);
  const [liveMeta, setLiveMeta] = useState<{ finalUrl: string; status: number } | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Optional DNS TXT ownership check state (via /api/dns)
  const [verifyToken, setVerifyToken] = useState('');
  const [txtEval, setTxtEval] = useState<DnsOwnershipEvaluation | null>(null);
  const [txtLoading, setTxtLoading] = useState(false);
  const [txtError, setTxtError] = useState<string | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('tech-stack-fingerprinter');
    if (!dropped) return;
    setMode('offline');
    if (dropped.text !== undefined) {
      if (/<html|<head|<meta|<script/i.test(dropped.text)) {
        setRawHtml(dropped.text);
        setRawHeaders('');
      } else {
        setRawHeaders(dropped.text);
      }
    } else if (dropped.file) {
      dropped.file.text().then((txt) => {
        setRawHtml(txt);
        setRawHeaders('');
      }).catch(() => {});
    }
  }, [consumeForTool]);

  const report = useMemo(() => {
    if (mode === 'live' && liveHeaders) {
      return analyzeTechStack({ headers: liveHeaders });
    }
    return analyzeTechStack({ rawHeaders, html: rawHtml });
  }, [mode, liveHeaders, rawHeaders, rawHtml]);

  const runLiveHeaderFingerprint = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = targetUrl.trim();
    if (!trimmed || liveLoading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLiveLoading(true);
    setLiveError(null);
    setLiveHeaders(null);
    setLiveMeta(null);

    try {
      const res = await fetch('/api/check-headers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Inspection failed (HTTP ${res.status}).`);
      }
      setLiveHeaders(data.headers || {});
      setLiveMeta({ finalUrl: data.finalUrl || trimmed, status: data.status || 200 });
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setLiveError((err as Error)?.message || 'Unable to inspect live target headers.');
    } finally {
      setLiveLoading(false);
    }
  };

  const runOwnershipTxtCheck = async () => {
    const cleanDomain = targetUrl.trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
    if (!cleanDomain || !verifyToken.trim() || txtLoading) return;
    setTxtLoading(true);
    setTxtError(null);
    setTxtEval(null);
    try {
      const res = await fetch(`/api/dns?name=${encodeURIComponent(`_credentia-verify.${cleanDomain}`)}&type=TXT`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'DNS TXT lookup failed.');
      const answers = Array.isArray(data.Answer) ? data.Answer : [];
      setTxtEval(evaluateDnsTxtOwnership(cleanDomain, verifyToken, answers));
    } catch (err: unknown) {
      setTxtError((err as Error)?.message || 'DNS TXT ownership check failed.');
    } finally {
      setTxtLoading(false);
    }
  };

  const activeSnippet = report.hardeningSnippets[snippetTab];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Analysis Mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'offline', label: 'Offline HTML & Headers' },
            { value: 'live', label: 'Live Header Check (Stateless)' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'offline' && (
            <button
              type="button"
              onClick={() => {
                setRawHeaders(SAMPLE_HEADERS);
                setRawHtml(SAMPLE_HTML);
              }}
              className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[44px]"
            >
              Load sample
            </button>
          )}
          <DownloadButton filename="tech-fingerprint-report.json" jsonData={report} label="Export JSON" />
          <ClearAction
            onConfirmClear={() => {
              setRawHeaders('');
              setRawHtml('');
              setLiveHeaders(null);
              setLiveMeta(null);
              setLiveError(null);
            }}
          />
        </div>
      </div>

      {mode === 'offline' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <FieldLabel htmlFor="fp-headers">HTTP Response Headers (Raw)</FieldLabel>
            <textarea
              id="fp-headers"
              rows={7}
              value={rawHeaders}
              onChange={(e) => setRawHeaders(e.target.value)}
              spellCheck={false}
              placeholder="Paste raw HTTP response headers (Server, X-Powered-By, CF-Ray...)"
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel htmlFor="fp-html">HTML Source Snapshot (Never Executed)</FieldLabel>
            <textarea
              id="fp-html"
              rows={7}
              value={rawHtml}
              onChange={(e) => setRawHtml(e.target.value)}
              spellCheck={false}
              placeholder="Paste HTML <head> or page source snippet for meta/framework signatures..."
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4 rounded-md border border-hairline bg-surface-inset p-4">
          <form onSubmit={runLiveHeaderFingerprint} className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <FieldLabel htmlFor="fp-live-url">Public Target URL (Headers Only via /api/check-headers)</FieldLabel>
              <input
                id="fp-live-url"
                type="text"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                spellCheck={false}
                placeholder="https://example.com"
                className="mt-1 w-full rounded-md border border-hairline bg-surface px-3.5 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[44px]"
              />
            </div>
            <button
              type="submit"
              disabled={liveLoading}
              className="sm:self-end inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 px-4 py-2 text-xs font-semibold text-on-accent cursor-pointer min-h-[44px]"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              {liveLoading ? 'Inspecting…' : 'Inspect Headers'}
            </button>
          </form>

          {/* Optional DNS TXT Ownership Verification */}
          <div className="border-t border-hairline pt-3 space-y-2">
            <div className="text-[11px] font-medium text-ink-2">
              Optional Domain Ownership Verification (DNS TXT Check via _credentia-verify.&lt;domain&gt;)
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder="Expected TXT verification token (e.g. credentia-own-83f2)"
                aria-label="Expected DNS TXT ownership token"
                className="flex-1 rounded-md border border-hairline bg-surface px-3 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[44px]"
              />
              <button
                type="button"
                onClick={runOwnershipTxtCheck}
                disabled={txtLoading || !verifyToken.trim()}
                className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover disabled:opacity-50 px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[44px]"
              >
                {txtLoading ? 'Checking TXT…' : 'Verify DNS TXT'}
              </button>
            </div>
            {txtError && <InlineAlert tone="danger" title="DNS TXT check error">{txtError}</InlineAlert>}
            {txtEval && (
              <InlineAlert tone={txtEval.verified ? 'safe' : 'warn'} title={txtEval.verified ? 'Domain ownership verified' : 'Verification record not matched'}>
                {txtEval.detail}
              </InlineAlert>
            )}
          </div>

          {liveError && <InlineAlert tone="danger" title="Header fetch blocked or failed">{liveError}</InlineAlert>}
          {liveMeta && (
            <div className="text-xs font-mono text-ink-muted">
              Inspected {liveMeta.finalUrl} · HTTP {liveMeta.status} · HTML bodies discarded server-side
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile label="Technologies Detected" value={report.technologies.length} tone="accent" />
        <MetricTile
          label="Banner / Version Leaks"
          value={report.disclosures.length}
          tone={report.disclosures.some((d) => d.severity === 'high' || d.severity === 'medium') ? 'warn' : 'safe'}
        />
        <MetricTile
          label="Fingerprint Hygiene"
          value={`${report.riskScore} / 100`}
          tone={report.riskScore >= 85 ? 'safe' : report.riskScore >= 65 ? 'warn' : 'danger'}
        />
      </div>

      {/* Detected Stack */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Detected Stack Signatures</h3>
        {report.technologies.length === 0 ? (
          <InlineAlert tone="info" title="No signatures matched">
            {report.summary}
          </InlineAlert>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {report.technologies.map((tech) => (
              <div key={tech.id} className="rounded-md border border-hairline bg-surface-inset p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">
                    {tech.name}
                    {tech.version ? ` v${tech.version}` : ''}
                  </span>
                  <StatusBadge tone={tech.confidence === 'high' ? 'info' : 'neutral'}>{tech.confidence}</StatusBadge>
                </div>
                <div className="text-[11px] font-mono text-ink-muted">{tech.category}</div>
                <div className="text-[11px] text-ink-3">Matched: {tech.signals.join(', ')}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Banner Disclosure Audit & Fixes */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Version & Banner Disclosure Audit</h3>
        {report.disclosures.length === 0 ? (
          <InlineAlert tone="safe" title="No unnecessary version disclosures flagged">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              No X-Powered-By, exact server versions, or CMS meta generator banners were exposed.
            </span>
          </InlineAlert>
        ) : (
          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
            {report.disclosures.map((d) => (
              <div key={d.id} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-ink">
                    <AlertTriangle className="w-3.5 h-3.5 text-warn-ink" aria-hidden="true" />
                    {d.headerOrTag}: <span className="text-warn-ink">{d.value}</span>
                  </span>
                  <StatusBadge tone={d.severity === 'high' ? 'danger' : d.severity === 'medium' ? 'warn' : 'neutral'}>
                    {d.severity}
                  </StatusBadge>
                </div>
                <p className="text-xs text-ink-2">{d.issue}</p>
                <p className="text-[11px] text-ink-muted">Fix: {d.remediation}</p>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl
              ariaLabel="Server Hardening Snippet"
              value={snippetTab}
              onChange={setSnippetTab}
              options={[
                { value: 'nginx', label: 'Nginx' },
                { value: 'express', label: 'Express' },
                { value: 'caddy', label: 'Caddy' },
                { value: 'apache', label: 'Apache' },
              ]}
            />
            <CopyButton text={activeSnippet} label="Copy snippet" />
          </div>
          <pre className="overflow-x-auto rounded border border-hairline bg-surface p-3 font-mono text-xs text-ink-2">
            {activeSnippet}
          </pre>
        </div>
      </div>
    </div>
  );
};

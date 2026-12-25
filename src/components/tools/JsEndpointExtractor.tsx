import React, { useEffect, useMemo, useState } from 'react';
import {
  exportJsReportCsv,
  extractJsBundleIntelligence,
} from '../../utils/jsExtractor';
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

const SAMPLE_BUNDLE = `// Synthetic frontend bundle snippet for offline security triage
const API_BASE = "https://api.example.com";
const LEGACY_INTERNAL = "http://staging-auth.internal:8080";
const SOCKET_URL = "wss://events.example.com/stream";

export async function loadAccount() {
  const res = await fetch("/api/v1/account/profile");
  const billing = await fetch("/internal/admin/billing-export");
  const token = localStorage.getItem("auth_token");
  return { res, billing, token, env: import.meta.env.VITE_APP_ENV, leak: process.env.STRIPE_SECRET };
}

// Bad sink example
function renderBanner(html) {
  document.getElementById("banner").innerHTML = html;
}
// //# sourceMappingURL=app.bundle.js.map
`;

export const JsEndpointExtractor: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [source, setSource] = useState(SAMPLE_BUNDLE);
  const [enableEntropySecrets, setEnableEntropySecrets] = useState(false);
  const [activeTab, setActiveTab] = useState<'routes' | 'urls' | 'secrets' | 'sinks'>('routes');

  useEffect(() => {
    const dropped = consumeForTool('js-endpoint-extractor');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setSource(dropped.text);
    } else if (dropped.file) {
      dropped.file.text().then((txt) => setSource(txt)).catch(() => {});
    }
  }, [consumeForTool]);

  const report = useMemo(
    () => extractJsBundleIntelligence(source, { enableEntropySecrets }),
    [source, enableEntropySecrets]
  );

  const csvContent = useMemo(() => exportJsReportCsv(report), [report]);
  const urlAndSocketItems = useMemo(
    () => [...report.externalUrls, ...report.websockets, ...report.sourceMaps],
    [report]
  );
  const sinkAndEnvItems = useMemo(
    () => [...report.domSinks, ...report.envRefs],
    [report]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setSource(SAMPLE_BUNDLE)}
            className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[44px]"
          >
            Load synthetic bundle
          </button>
          <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={enableEntropySecrets}
              onChange={(e) => setEnableEntropySecrets(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Include high-entropy string heuristic</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DownloadButton filename="js-bundle-audit.csv" content={csvContent} mimeType="text/csv" label="Export CSV" />
          <DownloadButton filename="js-bundle-audit.json" jsonData={report} label="Export JSON" />
          <ClearAction onConfirmClear={() => setSource('')} disabled={!source} />
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="js-bundle-input">
          Paste or drop built JavaScript (.js, .mjs, .ts, .map) — processed 100% locally in browser memory
        </FieldLabel>
        <textarea
          id="js-bundle-input"
          rows={9}
          value={source}
          onChange={(e) => setSource(e.target.value)}
          spellCheck={false}
          placeholder="Paste client-side JS bundle code or drop a .js file via Universal Drop…"
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile label="API Routes" value={report.apiRoutes.length} tone="accent" />
        <MetricTile label="URLs & Sockets" value={urlAndSocketItems.length} tone="accent" />
        <MetricTile
          label="Leaked Keys"
          value={report.secrets.length}
          tone={report.secrets.length > 0 ? 'danger' : 'safe'}
        />
        <MetricTile
          label="DOM Sinks & Env"
          value={sinkAndEnvItems.length}
          tone={sinkAndEnvItems.some((i) => i.risk === 'high') ? 'warn' : 'safe'}
        />
      </div>

      <SegmentedControl
        ariaLabel="Findings View"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { value: 'routes', label: `API Routes (${report.apiRoutes.length})` },
          { value: 'urls', label: `URLs & Maps (${urlAndSocketItems.length})` },
          { value: 'secrets', label: `Secrets (${report.secrets.length})` },
          { value: 'sinks', label: `DOM & Env (${sinkAndEnvItems.length})` },
        ]}
      />

      {activeTab === 'routes' && (
        report.apiRoutes.length === 0 ? (
          <InlineAlert tone="info" title="No relative API routes extracted">
            No /api, /v1, /graphql, /oauth, /internal, or /admin path strings were matched in this bundle.
          </InlineAlert>
        ) : (
          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
            {report.apiRoutes.map((item, idx) => (
              <div key={`${item.value}-${idx}`} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-ink break-all">
                    <span className="text-ink-muted">L{item.line}</span>
                    {item.methodHint && <StatusBadge tone="neutral">{item.methodHint}</StatusBadge>}
                    <span>{item.value}</span>
                  </div>
                  {item.note && <p className="text-[11px] text-warn-ink">{item.note}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge tone={item.risk === 'medium' ? 'warn' : 'neutral'}>{item.risk}</StatusBadge>
                  <CopyButton text={item.value} label="Copy" />
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {activeTab === 'urls' && (
        urlAndSocketItems.length === 0 ? (
          <InlineAlert tone="info" title="No external URLs, sockets, or source maps detected">
            No HTTP/HTTPS URLs, WebSocket endpoints, or sourceMappingURL comments were matched.
          </InlineAlert>
        ) : (
          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
            {urlAndSocketItems.map((item, idx) => (
              <div key={`${item.value}-${idx}`} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-ink break-all">
                    <span className="text-ink-muted">L{item.line}</span>
                    <StatusBadge tone="neutral">{item.category}</StatusBadge>
                    <span>{item.value}</span>
                  </div>
                  {item.note && <p className="text-[11px] text-warn-ink">{item.note}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge tone={item.risk === 'high' ? 'danger' : item.risk === 'medium' ? 'warn' : 'neutral'}>
                    {item.risk}
                  </StatusBadge>
                  <CopyButton text={item.value} label="Copy" />
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {activeTab === 'secrets' && (
        report.secrets.length === 0 ? (
          <InlineAlert tone="safe" title="No hardcoded secret signatures matched">
            No known API key formats or private key headers were detected in the JavaScript source.
          </InlineAlert>
        ) : (
          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
            {report.secrets.map((s, idx) => (
              <div key={`${s.line}-${s.ruleId}-${idx}`} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    <span className="font-mono text-ink-muted mr-2">L{s.line}</span>
                    {s.provider}
                  </span>
                  <StatusBadge tone={s.severity === 'critical' || s.severity === 'high' ? 'danger' : 'warn'}>
                    {s.severity}
                  </StatusBadge>
                </div>
                <div className="font-mono text-xs text-warn-ink">Masked: {s.preview}</div>
                <p className="text-[11px] text-ink-muted">{s.remediation}</p>
              </div>
            ))}
          </div>
        )
      )}

      {activeTab === 'sinks' && (
        sinkAndEnvItems.length === 0 ? (
          <InlineAlert tone="safe" title="No risky DOM sinks or sensitive env keys flagged">
            No eval, innerHTML, source-leaked secrets, or unsafe storage sinks were detected.
          </InlineAlert>
        ) : (
          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
            {sinkAndEnvItems.map((item, idx) => (
              <div key={`${item.value}-${idx}`} className="p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-ink">
                    <span className="text-ink-muted mr-2">L{item.line}</span>
                    {item.value}
                  </span>
                  <StatusBadge tone={item.risk === 'high' ? 'danger' : item.risk === 'medium' ? 'warn' : 'neutral'}>
                    {item.risk}
                  </StatusBadge>
                </div>
                {item.note && <p className="text-[11px] text-ink-muted">{item.note}</p>}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
};

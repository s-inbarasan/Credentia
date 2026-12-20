import React, { useEffect, useMemo, useState } from 'react';
import { lintRawHttp } from '../../utils/httpLint';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_REQUEST = `POST /api/v1/transfer HTTP/1.1
Host: api.example.com
Host: evil.example.com
Content-Type: application/json
Content-Length: 42
Transfer-Encoding: chunked
X-Original-URL: /admin/export

{"amount":100,"to":"acct_99"}`;

const SAMPLE_RESPONSE = `HTTP/1.1 200 OK
Server: nginx/1.18.0
X-Powered-By: Express
Content-Type: application/json
Set-Cookie: session_id=abc123; Path=/
Set-Cookie: prefs=dark; SameSite=None; Path=/

{"status":"ok"}`;

export const HttpRequestLinter: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [raw, setRaw] = useState(SAMPLE_REQUEST);

  useEffect(() => {
    const dropped = consumeForTool('http-request-linter');
    if (dropped?.text) setRaw(dropped.text);
  }, [consumeForTool]);

  const { result, error } = useMemo(() => lintRawHttp(raw), [raw]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRaw(SAMPLE_REQUEST)}
            className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[34px]"
          >
            Load smuggling sample (Req)
          </button>
          <button
            type="button"
            onClick={() => setRaw(SAMPLE_RESPONSE)}
            className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px]"
          >
            Load cookie sample (Res)
          </button>
        </div>
        <ClearAction onConfirmClear={() => setRaw('')} disabled={!raw} />
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="raw-http-input">Raw HTTP/1.1 Request or Response</FieldLabel>
        <textarea
          id="raw-http-input"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          rows={9}
          spellCheck={false}
          placeholder="Paste raw HTTP request or response headers and optional body…"
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none leading-relaxed"
        />
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      {result && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Message Type"
              value={result.kind === 'request' ? `REQ · ${result.method}` : `RES · ${result.statusCode}`}
              sublabel={result.version}
              tone="accent"
            />
            <MetricTile label="Headers Parsed" value={result.headers.length} />
            <MetricTile
              label="Issues Flagged"
              value={result.findings.length}
              tone={
                result.findings.some((f) => f.severity === 'critical' || f.severity === 'high')
                  ? 'danger'
                  : result.findings.length > 0
                    ? 'warn'
                    : 'safe'
              }
            />
            <MetricTile label="Body Size" value={`${result.body.length} chars`} />
          </div>

          {result.findings.length === 0 ? (
            <InlineAlert tone="safe" title="No structural or header anomalies detected">
              No smuggling conflicts, duplicate Host/Content-Length headers, or missing cookie security attributes were flagged in this message.
            </InlineAlert>
          ) : (
            <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
              {result.findings.map((f) => (
                <div key={f.id} className="p-4 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">{f.title}</span>
                    <StatusBadge
                      tone={
                        f.severity === 'critical' || f.severity === 'high'
                          ? 'danger'
                          : f.severity === 'medium' || f.severity === 'low'
                            ? 'warn'
                            : 'info'
                      }
                    >
                      {f.severity}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-ink-3 leading-relaxed">{f.detail}</p>
                  <p className="text-[11px] text-ink-muted">Remediation: {f.remediation}</p>
                </div>
              ))}
            </div>
          )}

          {result.curlCommand && (
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-2">Generated cURL Command (shell-escaped)</span>
                <div className="flex items-center gap-2">
                  <CopyButton text={result.curlCommand} />
                  <DownloadButton filename="request.sh" content={result.curlCommand} />
                </div>
              </div>
              <pre className="overflow-x-auto rounded border border-hairline bg-canvas p-3 font-mono text-[11px] text-ink-2">
                {result.curlCommand}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

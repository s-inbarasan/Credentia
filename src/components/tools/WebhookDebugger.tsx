import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Webhook,
  RefreshCw,
  Pause,
  Play,
  CheckCircle2,
  Send,
  Trash2,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  createWebhookSignatureHeader,
  generateWebhookSessionId,
  verifyWebhookHmacSignature,
  type RecordedWebhookEvent,
  type WebhookProviderPreset,
  type WebhookSignatureVerificationResult,
} from '../../utils/webhookDebug';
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
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_WEBHOOK_BODY = JSON.stringify(
  {
    event: 'deployment.succeeded',
    repository: 'credentia/platform',
    commit: '9a2f41c',
    environment: 'production',
  },
  null,
  2
);

export const WebhookDebugger: React.FC = () => {
  const [sessionId, setSessionId] = useState<string>(() => generateWebhookSessionId());
  const [events, setEvents] = useState<RecordedWebhookEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [polling, setPolling] = useState(true);
  const [loading, setLoading] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Detail & client-side HMAC verification state
  const [detailTab, setDetailTab] = useState<'body' | 'headers' | 'hmac'>('body');
  const [provider, setProvider] = useState<WebhookProviderPreset>('github');
  const [signingSecret, setSigningSecret] = useState('whsec_local_dev_test_secret');
  const [showSecret, setShowSecret] = useState(false);
  const [signatureHeader, setSignatureHeader] = useState('');
  const [hmacResult, setHmacResult] = useState<WebhookSignatureVerificationResult | null>(null);

  // Manual / Simulated Local Event drawer (great for serverless isolation testing or quick checks)
  const [simOpen, setSimOpen] = useState(false);
  const [simBody, setSimBody] = useState(SAMPLE_WEBHOOK_BODY);

  const receiverUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://credentia-hq.vercel.app';
    return `${origin}/api/tools/webhook/${sessionId}`;
  }, [sessionId]);

  const curlExample = useMemo(
    () =>
      `curl -X POST "${receiverUrl}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-Hub-Signature-256: sha256=<hmac>" \\\n  -d '{"event":"ping","source":"local-test"}'`,
    [receiverUrl]
  );

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/tools/webhook/${encodeURIComponent(sessionId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Failed to poll session (HTTP ${res.status}).`);
      }
      const fetched: RecordedWebhookEvent[] = Array.isArray(data.events) ? data.events : [];
      setEvents((prev) => {
        // Preserve locally injected simulated events alongside server-received events
        const localOnly = prev.filter((e) => e.id.startsWith('local_'));
        const merged = [...localOnly, ...fetched];
        merged.sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
        return merged.slice(0, 25);
      });
      setExpiresAt(data.expiresAt || null);
      setError(null);
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Polling failed.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    if (!polling) return;
    const id = window.setInterval(fetchEvents, 3500);
    return () => window.clearInterval(id);
  }, [polling, fetchEvents]);

  const activeEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || events[0] || null,
    [events, selectedEventId]
  );

  // Sync signature header from selected event when switching events or provider
  useEffect(() => {
    if (!activeEvent) return;
    if (provider === 'github') {
      const found = activeEvent.headers['x-hub-signature-256'] || '';
      if (found) setSignatureHeader(found);
    } else if (provider === 'stripe') {
      const found = activeEvent.headers['stripe-signature'] || '';
      if (found) setSignatureHeader(found);
    } else {
      const found =
        activeEvent.headers['x-webhook-signature'] ||
        activeEvent.headers['x-signature-256'] ||
        activeEvent.headers['x-hub-signature-256'] ||
        '';
      if (found) setSignatureHeader(found);
    }
  }, [activeEvent, provider]);

  // Verify HMAC locally whenever event/provider/secret/header updates
  useEffect(() => {
    let cancelled = false;
    if (!activeEvent) {
      setHmacResult(null);
      return;
    }
    verifyWebhookHmacSignature({
      provider,
      rawBody: activeEvent.rawBody,
      signatureHeader,
      secret: signingSecret,
    }).then((res) => {
      if (!cancelled) setHmacResult(res);
    });
    return () => {
      cancelled = true;
    };
  }, [activeEvent, provider, signatureHeader, signingSecret]);

  const handleSendTestWebhook = async () => {
    try {
      const sig = await createWebhookSignatureHeader({
        provider,
        rawBody: simBody,
        secret: signingSecret,
      });
      const sigHeaderName =
        provider === 'github'
          ? 'X-Hub-Signature-256'
          : provider === 'stripe'
          ? 'Stripe-Signature'
          : 'X-Webhook-Signature';

      const res = await fetch(`/api/tools/webhook/${encodeURIComponent(sessionId)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [sigHeaderName]: sig,
        },
        body: simBody,
      });

      if (res.ok) {
        await fetchEvents();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `Webhook send failed (HTTP ${res.status}).`);
      }
      setSignatureHeader(sig);
    } catch {
      // Fallback strictly in browser memory if offline
      const sig = await createWebhookSignatureHeader({
        provider,
        rawBody: simBody,
        secret: signingSecret,
      });
      const localEvt: RecordedWebhookEvent = {
        id: `local_${Date.now()}`,
        receivedAt: new Date().toISOString(),
        method: 'POST',
        path: `/local/${sessionId}`,
        query: {},
        headers: {
          'content-type': 'application/json',
          [provider === 'stripe' ? 'stripe-signature' : 'x-hub-signature-256']: sig,
        },
        contentType: 'application/json',
        bodyBytes: new TextEncoder().encode(simBody).length,
        rawBody: simBody,
      };
      setEvents((prev) => [localEvt, ...prev].slice(0, 25));
      setSelectedEventId(localEvt.id);
      setSignatureHeader(sig);
    }
  };

  const handleClearServerAndLocal = async () => {
    setEvents([]);
    setSelectedEventId(null);
    setExpiresAt(null);
    try {
      await fetch(`/api/tools/webhook/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
    } catch {
      // Ignore network errors on clear
    }
  };

  const formattedBody = useMemo(() => {
    if (!activeEvent) return '';
    if (!activeEvent.rawBody) return '(empty body)';
    try {
      return JSON.stringify(JSON.parse(activeEvent.rawBody), null, 2);
    } catch {
      return activeEvent.rawBody;
    }
  }, [activeEvent]);

  return (
    <div className="space-y-6">
      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-ink">Ephemeral Webhook Receiver URL</div>
            <div className="text-[11px] text-ink-muted">
              Max 64 KB payload · Last 25 events · 15-minute memory TTL · Cookies stripped · Never forwarded externally
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPolling((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink cursor-pointer min-h-[38px]"
            >
              {polling ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{polling ? 'Pause Polling' : 'Resume Polling'}</span>
            </button>
            <button
              type="button"
              onClick={fetchEvents}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink-2 cursor-pointer min-h-[38px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSessionId(generateWebhookSessionId());
                setEvents([]);
                setSelectedEventId(null);
                setExpiresAt(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink-2 cursor-pointer min-h-[38px]"
            >
              New Session ID
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-md border border-hairline bg-surface px-3 py-2">
          <code className="font-mono text-xs text-ink break-all flex-1">{receiverUrl}</code>
          <CopyButton text={receiverUrl} label="Copy URL" />
          <CopyButton text={curlExample} label="Copy cURL" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSimOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-accent-border bg-accent-soft text-accent-ink hover:opacity-90 px-3 py-1.5 text-xs font-semibold cursor-pointer min-h-[38px]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{simOpen ? 'Hide Test Sender' : 'Send Signed Test Event'}</span>
            </button>
            {expiresAt && (
              <StatusBadge tone="neutral">
                TTL until {new Date(expiresAt).toLocaleTimeString()}
              </StatusBadge>
            )}
          </div>
          <ClearAction
            label="Clear Events"
            disabled={events.length === 0}
            onConfirmClear={handleClearServerAndLocal}
          />
        </div>

        {simOpen && (
          <div className="rounded-md border border-hairline bg-surface p-3.5 space-y-3 mt-2">
            <FieldLabel htmlFor="sim-webhook-body">
              Test JSON Payload (Signs with active secret &amp; posts to receiver)
            </FieldLabel>
            <textarea
              id="sim-webhook-body"
              rows={5}
              value={simBody}
              onChange={(e) => setSimBody(e.target.value)}
              spellCheck={false}
              className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-ink-muted">
                Generates a valid {provider.toUpperCase()} HMAC-SHA256 header locally before sending.
              </span>
              <button
                type="button"
                onClick={handleSendTestWebhook}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-3.5 py-2 cursor-pointer min-h-[38px]"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Signed Webhook</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <InlineAlert tone="warn" title="Receiver Poll Warning">
          {error}
        </InlineAlert>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile label="Captured Events" value={events.length} sublabel="Max 25 in memory" />
        <MetricTile
          label="Polling State"
          value={polling ? 'Live (3.5s)' : 'Paused'}
          sublabel="Zero DB persistence"
          tone={polling ? 'safe' : 'default'}
        />
        <MetricTile
          label="Active Payload"
          value={activeEvent ? `${activeEvent.bodyBytes} B` : '—'}
          sublabel={activeEvent ? activeEvent.method : 'Awaiting request'}
        />
        <MetricTile
          label="HMAC-SHA256"
          value={hmacResult ? (hmacResult.valid ? 'Verified' : 'Invalid') : 'Pending'}
          sublabel={`${provider.toUpperCase()} (Browser RAM)`}
          tone={hmacResult ? (hmacResult.valid ? 'safe' : 'danger') : 'default'}
        />
      </div>

      {events.length === 0 ? (
        <EmptyState
          icon={<Webhook className="w-8 h-8" />}
          title="Waiting for incoming webhook requests"
          description="Send an HTTP POST/PUT/PATCH request to the receiver URL above, or click 'Send Signed Test Event' to test GitHub / Stripe / Custom HMAC-SHA256 verification immediately."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4 rounded-md border border-hairline bg-surface overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-hairline bg-surface-inset flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Events ({events.length})</span>
              <button
                type="button"
                onClick={handleClearServerAndLocal}
                className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-danger-ink cursor-pointer"
                title="Delete session events"
              >
                <Trash2 className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
            <div className="divide-y divide-hairline max-h-[460px] overflow-y-auto">
              {events.map((evt) => {
                const selected = activeEvent?.id === evt.id;
                return (
                  <button
                    key={evt.id}
                    type="button"
                    onClick={() => setSelectedEventId(evt.id)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer space-y-1 ${
                      selected ? 'bg-accent-soft' : 'hover:bg-surface-raised'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge tone={evt.method === 'POST' ? 'info' : 'neutral'}>
                        {evt.method}
                      </StatusBadge>
                      <span className="font-mono text-[10px] text-ink-muted">
                        {new Date(evt.receivedAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-ink truncate">
                      {evt.bodyBytes} bytes · {evt.contentType.split(';')[0]}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {activeEvent && (
            <div className="lg:col-span-8 space-y-4 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedControl
                  ariaLabel="Event Details"
                  value={detailTab}
                  onChange={setDetailTab}
                  options={[
                    { value: 'body', label: 'Payload Body' },
                    { value: 'headers', label: `Headers (${Object.keys(activeEvent.headers).length})` },
                    { value: 'hmac', label: 'HMAC Signature Check' },
                  ]}
                />
                <div className="flex items-center gap-2">
                  <DownloadButton
                    filename={`webhook-${activeEvent.id}.json`}
                    jsonData={activeEvent}
                    label="Export Event"
                  />
                </div>
              </div>

              {detailTab === 'body' && (
                <PanelCard
                  title={`${activeEvent.method} Raw & Formatted Body`}
                  subtitle={`${activeEvent.bodyBytes} bytes received at ${activeEvent.receivedAt}`}
                  actions={<CopyButton text={activeEvent.rawBody} label="Copy Raw" />}
                >
                  <pre className="rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink overflow-x-auto max-h-[420px]">
                    {formattedBody}
                  </pre>
                </PanelCard>
              )}

              {detailTab === 'headers' && (
                <PanelCard
                  title="Captured HTTP Headers & Query Parameters"
                  subtitle="Cookie & Set-Cookie headers are automatically omitted for safety"
                >
                  <div className="space-y-4">
                    {Object.keys(activeEvent.query).length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Query Parameters</div>
                        <div className="rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-ink-2 space-y-1">
                          {Object.entries(activeEvent.query).map(([k, v]) => (
                            <div key={k} className="break-all">
                              <span className="text-ink font-semibold">{k}</span>: {v}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-hairline text-ink-muted font-mono text-[10px] uppercase">
                            <th className="py-2 pr-3">Header</th>
                            <th className="py-2">Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline font-mono">
                          {Object.entries(activeEvent.headers).map(([k, v]) => (
                            <tr key={k}>
                              <td className="py-2 pr-3 text-accent-ink whitespace-nowrap">{k}</td>
                              <td className="py-2 text-ink-2 break-all">{v}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </PanelCard>
              )}

              {detailTab === 'hmac' && (
                <PanelCard
                  title="Client-Side HMAC-SHA256 Signature Verifier"
                  subtitle="Signing secret stays strictly in browser RAM using Web Crypto (subtle.importKey)"
                  actions={
                    <SegmentedControl
                      ariaLabel="Provider Format"
                      value={provider}
                      onChange={setProvider}
                      options={[
                        { value: 'github', label: 'GitHub' },
                        { value: 'stripe', label: 'Stripe' },
                        { value: 'custom', label: 'Custom' },
                      ]}
                    />
                  }
                >
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="wh-secret">Signing Secret (Browser Memory Only)</FieldLabel>
                        <div className="relative">
                          <input
                            id="wh-secret"
                            type={showSecret ? 'text' : 'password'}
                            value={signingSecret}
                            onChange={(e) => setSigningSecret(e.target.value)}
                            placeholder="whsec_... or secret key"
                            className="w-full rounded-md border border-hairline bg-surface-inset pl-3 pr-10 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[40px]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSecret((s) => !s)}
                            aria-label={showSecret ? 'Hide signing secret' : 'Show signing secret'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                          >
                            {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="wh-sig-header">
                          {provider === 'github'
                            ? 'X-Hub-Signature-256 Header'
                            : provider === 'stripe'
                            ? 'Stripe-Signature Header'
                            : 'Signature Header (sha256=... or hex)'}
                        </FieldLabel>
                        <input
                          id="wh-sig-header"
                          type="text"
                          value={signatureHeader}
                          onChange={(e) => setSignatureHeader(e.target.value)}
                          placeholder={
                            provider === 'stripe'
                              ? 't=1700000000,v1=...'
                              : 'sha256=...'
                          }
                          spellCheck={false}
                          className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[40px]"
                        />
                      </div>
                    </div>

                    {hmacResult && (
                      <InlineAlert
                        tone={hmacResult.valid ? 'safe' : 'danger'}
                        title={hmacResult.valid ? 'HMAC-SHA256 Signature Valid' : 'Signature Verification Failed'}
                      >
                        <div className="space-y-1.5">
                          <p>{hmacResult.detail}</p>
                          {hmacResult.expectedSignatureHex && (
                            <div className="font-mono text-[11px] break-all">
                              <span className="text-ink-muted">Computed:</span> {hmacResult.expectedSignatureHex}
                            </div>
                          )}
                        </div>
                      </InlineAlert>
                    )}

                    <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                      <CheckCircle2 className="w-4 h-4 text-safe shrink-0" />
                      <span>
                        Constant-time comparison verified directly over exact raw UTF-8 payload bytes.
                      </span>
                    </div>
                  </div>
                </PanelCard>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

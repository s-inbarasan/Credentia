import React, { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { analyzePhishing } from '../../utils/analyzer';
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

const SAMPLES = [
  { label: 'Phishing tunnel', value: 'https://login-verification.chase.trycloudflare.com/auth' },
  { label: 'Punycode spoof', value: 'https://xn--pple-43d.com/secure-login' },
  { label: 'Coercive SMS/Email', value: 'FINAL NOTICE: Your account will be suspended within 24 hours due to unusual activity. Confirm your identity at http://192.168.1.100/login' },
  { label: 'Legitimate docs URL', value: 'https://developer.mozilla.org/en-US/docs/Web/Security' },
];

export const PhishingDetector: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [input, setInput] = useState('');

  useEffect(() => {
    const dropped = consumeForTool('phishing-detector');
    if (dropped?.text) setInput(dropped.text);
  }, [consumeForTool]);

  const result = analyzePhishing(input);

  const tone: 'safe' | 'warn' | 'danger' =
    result.riskLevel === 'Critical' || result.riskLevel === 'High'
      ? 'danger'
      : result.riskLevel === 'Medium'
      ? 'warn'
      : 'safe';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-mono text-ink-muted mr-1">Samples:</span>
        {SAMPLES.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => setInput(s.value)}
            className="px-3 py-1.5 rounded-md border border-hairline bg-surface text-xs text-ink-3 hover:text-ink hover:border-strong transition-colors cursor-pointer min-h-[34px]"
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <FieldLabel
          htmlFor="phishing-input"
          right={input && <ClearAction onConfirmClear={() => setInput('')} />}
        >
          Suspicious URL, Email Body, or Message Text
        </FieldLabel>
        <textarea
          id="phishing-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Paste a suspicious link, SMS message, or email excerpt for local heuristic analysis…"
          className="w-full h-32 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
        />
      </div>

      {!input.trim() ? (
        <InlineAlert tone="info">
          This analyzer performs offline heuristic scoring for IP literals, punycode lookalikes, userinfo (<code className="font-mono">@</code>) bypasses, double encoding, ephemeral tunnels, high-abuse TLDs, and social-engineering urgency cues. It does not contact the URL or query external threat feeds.
        </InlineAlert>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
            <div className="flex items-center gap-2">
              <StatusBadge tone={tone}>{result.riskLevel} Risk</StatusBadge>
              <span className="text-xs text-ink-3">
                {result.suspicious
                  ? 'Multiple elevated phishing indicators detected.'
                  : 'No strong heuristic phishing signals triggered.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <CopyButton text={JSON.stringify(result, null, 2)} label="Copy JSON" />
              <DownloadButton filename="credentia-phishing-report.json" jsonData={result} label="Export" />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="Risk Score" value={`${result.score}/100`} tone={tone} />
            <MetricTile label="Assessment" value={result.riskLevel} tone={tone} />
            <MetricTile label="URLs Parsed" value={result.extractedUrls.length} tone="accent" />
            <MetricTile label="Indicators" value={result.evidence.length} />
          </div>

          {result.extractedUrls.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-ink-3 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-accent-ink" /> Extracted Destinations ({result.extractedUrls.length})
              </h3>
              <div className="rounded-md border border-hairline divide-y divide-hairline overflow-hidden">
                {result.extractedUrls.map((u, idx) => (
                  <div key={idx} className="bg-surface-inset p-3.5 grid grid-cols-1 md:grid-cols-3 gap-2 font-mono text-xs">
                    <div className="md:col-span-2 min-w-0">
                      <span className="text-[10px] uppercase text-ink-muted block">Host</span>
                      <span className="text-ink break-all">{u.hostname}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
                      <StatusBadge tone={u.protocol === 'https:' ? 'safe' : 'warn'}>{u.protocol.replace(':', '')}</StatusBadge>
                      {u.isIpAddress && <StatusBadge tone="danger">{u.isIpv6 ? 'IPv6 Literal' : 'IPv4 Literal'}</StatusBadge>}
                      {u.hasPunycode && <StatusBadge tone="danger">Punycode</StatusBadge>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.evidence.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-ink-3">
                Triggered Signals ({result.evidence.length})
              </h3>
              <div className="space-y-2">
                {result.evidence.map((ev, i) => (
                  <InlineAlert
                    key={i}
                    tone={ev.severity === 'danger' ? 'danger' : ev.severity === 'warning' ? 'warn' : 'info'}
                    title={ev.category}
                  >
                    {ev.description}
                  </InlineAlert>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
            <h3 className="text-xs font-mono uppercase tracking-wider text-ink-3">Verification Checklist</h3>
            <ul className="list-disc pl-5 space-y-1 text-xs text-ink-3 leading-relaxed">
              {result.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { evaluateCorsPolicy, type CorsPolicyInput } from '../../utils/cors';
import {
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const ALL_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD', 'TRACE'];

export const CorsAnalyzer: React.FC = () => {
  const [allowOrigin, setAllowOrigin] = useState('https://app.example.com');
  const [allowCredentials, setAllowCredentials] = useState(true);
  const [allowMethods, setAllowMethods] = useState<string[]>(['GET', 'POST', 'OPTIONS']);
  const [allowHeadersText, setAllowHeadersText] = useState('Content-Type, Authorization');
  const [exposeHeadersText, setExposeHeadersText] = useState('X-Request-Id');
  const [maxAge, setMaxAge] = useState('600');
  const [varyOrigin, setVaryOrigin] = useState(true);
  const [reflectionMode, setReflectionMode] = useState<CorsPolicyInput['reflectionMode']>('static');
  const [testOrigin, setTestOrigin] = useState('https://app.example.com.attacker.test');
  const [snippetTab, setSnippetTab] = useState<'nginx' | 'express' | 'caddy'>('nginx');

  const result = useMemo(
    () =>
      evaluateCorsPolicy({
        allowOrigin,
        allowCredentials,
        allowMethods,
        allowHeaders: allowHeadersText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        exposeHeaders: exposeHeadersText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        maxAge,
        varyOrigin,
        reflectionMode,
        testOrigin,
      }),
    [allowOrigin, allowCredentials, allowMethods, allowHeadersText, exposeHeadersText, maxAge, varyOrigin, reflectionMode, testOrigin]
  );

  const toggleMethod = (method: string) => {
    setAllowMethods((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method]
    );
  };

  const loadRiskyPreset = () => {
    setAllowOrigin('https://example.com');
    setAllowCredentials(true);
    setReflectionMode('prefix-match');
    setVaryOrigin(false);
    setExposeHeadersText('Set-Cookie, X-Auth-Token');
    setTestOrigin('https://example.com.evil.test');
  };

  const loadSafePreset = () => {
    setAllowOrigin('https://app.example.com');
    setAllowCredentials(true);
    setReflectionMode('static');
    setAllowMethods(['GET', 'POST', 'OPTIONS']);
    setAllowHeadersText('Content-Type, Authorization');
    setExposeHeadersText('X-Request-Id');
    setMaxAge('600');
    setVaryOrigin(true);
    setTestOrigin('https://app.example.com.evil.test');
  };

  const activeSnippet =
    snippetTab === 'nginx'
      ? result.nginxSnippet
      : snippetTab === 'express'
        ? result.expressSnippet
        : result.caddySnippet;

  const gradeTone = result.score >= 90 ? 'safe' : result.score >= 60 ? 'warn' : 'danger';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-ink-muted">
          Configure a CORS policy to evaluate bypass flaws, simulate an attacker Origin, and export hardened server configs.
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadRiskyPreset}
            className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px]"
          >
            Load risky example
          </button>
          <button
            type="button"
            onClick={loadSafePreset}
            className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[34px]"
          >
            Load strict preset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controls */}
        <div className="lg:col-span-6 space-y-4 rounded-md border border-hairline bg-surface-inset p-4">
          <div className="space-y-1.5">
            <FieldLabel htmlFor="cors-origin">Allowed Origin (Access-Control-Allow-Origin)</FieldLabel>
            <input
              id="cors-origin"
              type="text"
              value={allowOrigin}
              onChange={(e) => setAllowOrigin(e.target.value)}
              spellCheck={false}
              placeholder="https://app.example.com or *"
              className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[40px]"
            />
          </div>

          <div className="space-y-1.5">
            <FieldLabel htmlFor="cors-reflection">Origin Matching Strategy</FieldLabel>
            <select
              id="cors-reflection"
              value={reflectionMode}
              onChange={(e) => setReflectionMode(e.target.value as CorsPolicyInput['reflectionMode'])}
              className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none min-h-[40px]"
            >
              <option value="static">Exact allowlist match (Recommended)</option>
              <option value="reflect-any">Reflect arbitrary request Origin (Unsafe)</option>
              <option value="prefix-match">Prefix match — origin.startsWith(...) (Bypassable)</option>
              <option value="suffix-match">Suffix match — origin.endsWith(...) (Bypassable)</option>
              <option value="regex-unescaped">Unescaped regex dot /example.com$/ (Bypassable)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <FieldLabel>Allowed HTTP Methods</FieldLabel>
            <div className="flex flex-wrap gap-1.5">
              {ALL_METHODS.map((m) => {
                const active = allowMethods.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleMethod(m)}
                    className={`rounded border px-2.5 py-1.5 font-mono text-[11px] cursor-pointer min-h-[32px] transition-colors ${
                      active
                        ? 'border-accent-border bg-accent-soft text-accent-ink'
                        : 'border-hairline bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="cors-allow-headers">Allow-Headers</FieldLabel>
              <input
                id="cors-allow-headers"
                type="text"
                value={allowHeadersText}
                onChange={(e) => setAllowHeadersText(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[38px]"
              />
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="cors-expose-headers">Expose-Headers</FieldLabel>
              <input
                id="cors-expose-headers"
                type="text"
                value={exposeHeadersText}
                onChange={(e) => setExposeHeadersText(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[38px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="cors-max-age">Max-Age (seconds)</FieldLabel>
              <input
                id="cors-max-age"
                type="text"
                value={maxAge}
                onChange={(e) => setMaxAge(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[38px]"
              />
            </div>
            <div className="flex flex-col gap-2 pb-1">
              <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCredentials}
                  onChange={(e) => setAllowCredentials(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Allow-Credentials: true</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={varyOrigin}
                  onChange={(e) => setVaryOrigin(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Include Vary: Origin</span>
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-hairline space-y-1.5">
            <FieldLabel htmlFor="cors-test-origin">Simulate Incoming Request Origin</FieldLabel>
            <input
              id="cors-test-origin"
              type="text"
              value={testOrigin}
              onChange={(e) => setTestOrigin(e.target.value)}
              spellCheck={false}
              className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[38px]"
            />
            <InlineAlert tone={result.preflightNote.startsWith('MATCHED') ? 'warn' : 'safe'}>
              {result.preflightNote}
            </InlineAlert>
          </div>
        </div>

        {/* Evaluation */}
        <div className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <MetricTile label="Policy Grade" value={result.grade} tone={gradeTone} />
            <MetricTile label="Score" value={`${result.score} / 100`} tone={gradeTone} />
            <MetricTile label="Findings" value={result.findings.length} />
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
            {result.findings.map((f) => (
              <div key={f.id} className="p-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">{f.title}</span>
                  <StatusBadge
                    tone={
                      f.severity === 'critical' || f.severity === 'high'
                        ? 'danger'
                        : f.severity === 'medium' || f.severity === 'low'
                          ? 'warn'
                          : 'safe'
                    }
                  >
                    {f.severity}
                  </StatusBadge>
                </div>
                <p className="text-xs text-ink-3 leading-relaxed">{f.detail}</p>
                <p className="text-[11px] text-ink-muted">Fix: {f.remediation}</p>
              </div>
            ))}
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedControl
                ariaLabel="Server config template format"
                value={snippetTab}
                onChange={setSnippetTab}
                options={[
                  { value: 'nginx', label: 'Nginx' },
                  { value: 'express', label: 'Express' },
                  { value: 'caddy', label: 'Caddy' },
                ]}
              />
              <div className="flex items-center gap-2">
                <CopyButton text={activeSnippet} />
                <DownloadButton
                  filename={`cors-hardened.${snippetTab === 'express' ? 'js' : 'conf'}`}
                  content={activeSnippet}
                />
              </div>
            </div>
            <pre className="overflow-x-auto rounded border border-hairline bg-canvas p-3 font-mono text-[11px] text-ink-2 leading-relaxed">
              {activeSnippet}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};

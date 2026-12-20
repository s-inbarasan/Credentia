import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useFileDrop } from '../../context/FileDropContext';
import {
  auditOauthUrl,
  computeS256Challenge,
  generateCodeVerifier,
  generateRandomToken,
} from '../../utils/oauth';
import {
  CopyButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

export const OauthPkceLab: React.FC = () => {
  const [tab, setTab] = useState<'pkce' | 'audit'>('pkce');

  // PKCE generator state
  const [verifier, setVerifier] = useState(() => generateCodeVerifier(64));
  const [challenge, setChallenge] = useState('');
  const [stateToken, setStateToken] = useState(() => generateRandomToken(24));
  const [nonce, setNonce] = useState(() => generateRandomToken(24));
  const [authEndpoint, setAuthEndpoint] = useState('https://auth.example.com/oauth2/authorize');
  const [clientId, setClientId] = useState('web-client-id');
  const [redirectUri, setRedirectUri] = useState('https://app.example.com/callback');
  const [scopes, setScopes] = useState('openid profile email');

  // Audit state
  const { consumeForTool } = useFileDrop();
  const [auditInput, setAuditInput] = useState(
    'https://auth.example.com/oauth2/authorize?response_type=token&client_id=demo&redirect_uri=http://app.example.com/cb&scope=openid+admin'
  );

  useEffect(() => {
    const dropped = consumeForTool('oauth-pkce-lab');
    if (dropped?.text) {
      setAuditInput(dropped.text.trim());
      setTab('audit');
    }
  }, [consumeForTool]);

  useEffect(() => {
    let cancelled = false;
    if (!verifier.trim()) {
      setChallenge('');
      return;
    }
    computeS256Challenge(verifier).then((res) => {
      if (!cancelled) setChallenge(res);
    });
    return () => {
      cancelled = true;
    };
  }, [verifier]);

  const authUrl = useMemo(() => {
    try {
      const u = new URL(authEndpoint);
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('client_id', clientId);
      u.searchParams.set('redirect_uri', redirectUri);
      u.searchParams.set('scope', scopes);
      u.searchParams.set('state', stateToken);
      u.searchParams.set('nonce', nonce);
      if (challenge) {
        u.searchParams.set('code_challenge', challenge);
        u.searchParams.set('code_challenge_method', 'S256');
      }
      return u.toString();
    } catch {
      return '';
    }
  }, [authEndpoint, clientId, redirectUri, scopes, stateToken, nonce, challenge]);

  const auditResult = useMemo(() => auditOauthUrl(auditInput), [auditInput]);

  const regenerateAll = () => {
    setVerifier(generateCodeVerifier(64));
    setStateToken(generateRandomToken(24));
    setNonce(generateRandomToken(24));
  };

  return (
    <div className="space-y-6">
      <SegmentedControl
        ariaLabel="OAuth PKCE Lab mode"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pkce', label: 'PKCE Generator (RFC 7636)' },
          { value: 'audit', label: 'URL Security Auditor' },
        ]}
      />

      {tab === 'pkce' ? (
        <div className="space-y-5">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={regenerateAll}
              className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2 cursor-pointer min-h-[38px]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Regenerate Secrets</span>
            </button>
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline text-xs">
            {[
              { label: 'code_verifier (keep private on client)', value: verifier, set: setVerifier },
              { label: 'code_challenge (S256 Base64URL)', value: challenge },
              { label: 'state (CSRF token)', value: stateToken, set: setStateToken },
              { label: 'nonce (OIDC replay token)', value: nonce, set: setNonce },
            ].map((row) => (
              <div key={row.label} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    {row.label}
                  </div>
                  {row.set ? (
                    <input
                      type="text"
                      value={row.value}
                      onChange={(e) => row.set?.(e.target.value)}
                      spellCheck={false}
                      className="w-full rounded border border-hairline bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  ) : (
                    <div className="font-mono text-safe break-all">{row.value}</div>
                  )}
                </div>
                <CopyButton text={row.value} />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-md border border-hairline bg-surface-inset p-4">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="oauth-endpoint">Authorization Endpoint</FieldLabel>
              <input
                id="oauth-endpoint"
                type="text"
                value={authEndpoint}
                onChange={(e) => setAuthEndpoint(e.target.value)}
                className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="oauth-client">client_id</FieldLabel>
              <input
                id="oauth-client"
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="oauth-redirect">redirect_uri</FieldLabel>
              <input
                id="oauth-redirect"
                type="text"
                value={redirectUri}
                onChange={(e) => setRedirectUri(e.target.value)}
                className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="oauth-scopes">scope</FieldLabel>
              <input
                id="oauth-scopes"
                type="text"
                value={scopes}
                onChange={(e) => setScopes(e.target.value)}
                className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
          </div>

          {authUrl && (
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">Built Authorization URL</span>
                <div className="flex gap-2">
                  <CopyButton text={authUrl} />
                  <button
                    type="button"
                    onClick={() => {
                      setAuditInput(authUrl);
                      setTab('audit');
                    }}
                    className="rounded border border-strong bg-surface-raised hover:bg-surface-hover px-2.5 py-1.5 text-xs text-ink cursor-pointer min-h-[32px]"
                  >
                    Audit this URL
                  </button>
                </div>
              </div>
              <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded border border-hairline bg-canvas p-3 font-mono text-[11px] text-accent-ink">
                {authUrl}
              </pre>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="space-y-1.5">
            <FieldLabel htmlFor="oauth-audit-url">OAuth Authorization or Callback URL</FieldLabel>
            <textarea
              id="oauth-audit-url"
              rows={4}
              value={auditInput}
              onChange={(e) => setAuditInput(e.target.value)}
              spellCheck={false}
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile label="Flow Type" value={auditResult.kind.toUpperCase()} tone="accent" />
            <MetricTile label="Parameters Parsed" value={auditResult.params.length} />
            <MetricTile
              label="Issues Flagged"
              value={auditResult.findings.filter((f) => f.severity !== 'pass').length}
              tone={
                auditResult.findings.some((f) => f.severity === 'critical' || f.severity === 'high')
                  ? 'danger'
                  : 'safe'
              }
            />
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
            {auditResult.findings.map((f, i) => (
              <div key={i} className="p-3.5 space-y-1">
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
                <p className="text-xs text-ink-3">{f.detail}</p>
              </div>
            ))}
          </div>

          {auditResult.params.length > 0 && (
            <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
              <div className="px-4 py-2.5 border-b border-hairline bg-surface text-xs font-semibold text-ink">
                Decoded Query & Fragment Parameters
              </div>
              <div className="divide-y divide-hairline text-xs font-mono">
                {auditResult.params.map((p, i) => (
                  <div key={`${p.key}-${i}`} className="px-4 py-2 flex flex-col sm:flex-row sm:items-center gap-2">
                    <span className="text-accent-ink sm:w-52 shrink-0">{p.key}</span>
                    <span className="text-ink-2 break-all">{p.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!auditResult.validUrl && (
            <InlineAlert tone="danger">Unable to parse URL parameters until a valid URL is entered.</InlineAlert>
          )}
        </div>
      )}
    </div>
  );
};

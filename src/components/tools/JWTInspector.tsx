import React, { useState, useMemo, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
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

const SAMPLE_JWT_VALID =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzk4MzM4MiIsIm5hbWUiOiJBbGV4IFZlcmlmaWVkIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjE5OTk5OTk5OTksImlzcyI6ImNyZWRlbnRpYS5zZWN1cml0eSIsInJvbGVzIjpbImFkbWluIiwic2VjdXJpdHktYW5hbHlzdCJdfQ.db-sample-signature-hash-verify-test';

const SAMPLE_JWT_EXPIRED =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjE2MDAwMDAwMDB9.signature-sample-here';

const SAMPLE_JWT_NONE =
  'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJyb290LWFkbWluIiwicm9sZSI6InN1cGVydXNlciIsImlzcyI6InZ1bG5lcmFibGUtYXV0aCJ9.';

function decodeBase64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

interface ParsedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  headerRaw: string;
  payloadRaw: string;
  signature: string;
}

export const JWTInspector: React.FC = () => {
  const [token, setToken] = useState(SAMPLE_JWT_VALID);
  const [hsSecret, setHsSecret] = useState('');
  const [verifyResult, setVerifyResult] = useState<{ status: 'valid' | 'invalid' | 'error'; message: string } | null>(null);
  const { consumeForTool } = useFileDrop();
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    const dropped = consumeForTool('jwt-inspector');
    if (dropped?.text) setToken(dropped.text.trim());
  }, [consumeForTool]);

  const parsed = useMemo<{ data: ParsedJwt | null; error: string | null }>(() => {
    const trimmed = token.trim();
    if (!trimmed) return { data: null, error: null };

    const parts = trimmed.split('.');
    if (parts.length < 2 || parts.length > 3) {
      return {
        data: null,
        error: 'A JWT must contain 2 or 3 dot-separated Base64URL segments (header.payload.signature).',
      };
    }

    try {
      const decoder = new TextDecoder('utf-8', { fatal: true });
      const headerJson = decoder.decode(decodeBase64UrlToBytes(parts[0]));
      const payloadJson = decoder.decode(decodeBase64UrlToBytes(parts[1]));
      const header = JSON.parse(headerJson) as Record<string, unknown>;
      const payload = JSON.parse(payloadJson) as Record<string, unknown>;

      if (typeof header !== 'object' || header === null || typeof payload !== 'object' || payload === null) {
        return { data: null, error: 'Decoded JWT header and payload must both be JSON objects.' };
      }

      return {
        data: {
          header,
          payload,
          headerRaw: parts[0],
          payloadRaw: parts[1],
          signature: parts[2] || '',
        },
        error: null,
      };
    } catch {
      return {
        data: null,
        error: 'Malformed JWT: failed to Base64URL-decode UTF-8 JSON header or payload.',
      };
    }
  }, [token]);

  const nowSeconds = Math.floor(Date.now() / 1000);
  const data = parsed.data;
  const alg = typeof data?.header.alg === 'string' ? data.header.alg : '';
  const isAlgMissing = Boolean(data && !alg);
  const isAlgNone = alg.toLowerCase() === 'none';
  const isHs256 = alg.toUpperCase() === 'HS256';
  const isSymmetric = ['HS256', 'HS384', 'HS512'].includes(alg.toUpperCase());

  const exp = typeof data?.payload.exp === 'number' ? data.payload.exp : undefined;
  const nbf = typeof data?.payload.nbf === 'number' ? data.payload.nbf : undefined;
  const iat = typeof data?.payload.iat === 'number' ? data.payload.iat : undefined;
  const isExpired = exp !== undefined && nowSeconds > exp;
  const isNotYetValid = nbf !== undefined && nowSeconds < nbf;

  const verifyHsSignature = async () => {
    if (!data) return;
    setVerifyResult(null);

    if (!isSymmetric) {
      setVerifyResult({
        status: 'error',
        message: `Local HMAC verification supports HS256/HS384/HS512. This token uses "${alg || 'missing'}".`,
      });
      return;
    }
    if (!hsSecret) {
      setVerifyResult({
        status: 'error',
        message: 'Enter a shared HMAC secret to verify the signature locally.',
      });
      return;
    }
    if (!data.signature) {
      setVerifyResult({
        status: 'invalid',
        message: 'Token has no signature segment to verify.',
      });
      return;
    }

    const hashAlg =
      alg.toUpperCase() === 'HS512'
        ? 'SHA-512'
        : alg.toUpperCase() === 'HS384'
        ? 'SHA-384'
        : 'SHA-256';

    setIsVerifying(true);
    try {
      const enc = new TextEncoder();
      const key = await crypto.subtle.importKey(
        'raw',
        enc.encode(hsSecret),
        { name: 'HMAC', hash: hashAlg },
        false,
        ['sign']
      );
      const signingInput = `${data.headerRaw}.${data.payloadRaw}`;
      const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(signingInput));
      const expectedSig = bytesToBase64Url(new Uint8Array(sigBuf));

      if (constantTimeEqual(expectedSig, data.signature)) {
        setVerifyResult({
          status: 'valid',
          message: `Signature verified locally with ${alg.toUpperCase()} (HMAC-${hashAlg}).`,
        });
      } else {
        setVerifyResult({
          status: 'invalid',
          message: `Signature mismatch. The token was modified or signed with a different ${alg.toUpperCase()} secret.`,
        });
      }
    } catch {
      setVerifyResult({
        status: 'error',
        message: 'Web Crypto HMAC verification failed.',
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const exportedObject = data
    ? {
        header: data.header,
        payload: data.payload,
        signaturePresent: Boolean(data.signature),
        checks: {
          alg: alg || null,
          isAlgNone,
          isExpired,
          isNotYetValid,
          verifiedLocally: verifyResult?.status === 'valid',
        },
      }
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted mr-1">
          Presets:
        </span>
        {[
          { label: 'Active HS256', value: SAMPLE_JWT_VALID },
          { label: 'Expired Token', value: SAMPLE_JWT_EXPIRED },
          { label: 'Unsigned (alg: none)', value: SAMPLE_JWT_NONE },
        ].map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => {
              setToken(preset.value);
              setVerifyResult(null);
            }}
            className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised hover:border-strong px-2.5 py-1.5 text-xs text-ink-2 transition-colors cursor-pointer min-h-[34px]"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <FieldLabel
          htmlFor="jwt-input"
          right={
            token && (
              <ClearAction
                onConfirmClear={() => {
                  setToken('');
                  setHsSecret('');
                  setVerifyResult(null);
                }}
              />
            )
          }
        >
          Encoded JWT (Processed Strictly In-Browser)
        </FieldLabel>
        <textarea
          id="jwt-input"
          value={token}
          onChange={(e) => {
            setToken(e.target.value);
            setVerifyResult(null);
          }}
          spellCheck={false}
          placeholder="Paste a JWT token (header.payload.signature)…"
          className="w-full h-24 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y break-all leading-relaxed"
        />
      </div>

      {parsed.error && <InlineAlert tone="danger" title="Decode error">{parsed.error}</InlineAlert>}

      {data && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile
              label="Algorithm"
              value={alg || 'Missing'}
              sublabel={isAlgNone ? 'Unsigned token' : isSymmetric ? 'Shared-secret HMAC' : 'Asymmetric / other'}
              tone={isAlgNone || isAlgMissing ? 'danger' : isSymmetric ? 'warn' : 'safe'}
            />
            <MetricTile
              label="Expiry (exp)"
              value={exp ? (isExpired ? 'Expired' : 'Active') : 'No exp claim'}
              sublabel={exp ? new Date(exp * 1000).toISOString().replace('T', ' ').slice(0, 19) + 'Z' : 'Consider adding exp'}
              tone={isExpired ? 'warn' : exp ? 'safe' : 'warn'}
            />
            <MetricTile
              label="Claims Count"
              value={Object.keys(data.payload).length}
              sublabel={
                nbf
                  ? isNotYetValid
                    ? 'Not yet valid (nbf)'
                    : 'nbf satisfied'
                  : iat
                  ? `iat ${new Date(iat * 1000).toISOString().slice(0, 10)}`
                  : 'No iat/nbf claim'
              }
              tone={isNotYetValid ? 'warn' : 'default'}
            />
          </div>

          {isAlgNone && (
            <InlineAlert tone="danger" title='Unsigned "alg: none" token'>
              Signature verification is bypassed. Never accept alg: none tokens in production authentication systems.
            </InlineAlert>
          )}
          {isAlgMissing && (
            <InlineAlert tone="danger" title="Missing alg header">
              JWT header omits the required algorithm identifier. Reject malformed tokens server-side.
            </InlineAlert>
          )}
          {isNotYetValid && (
            <InlineAlert tone="warn" title="Token not yet active (nbf)">
              The Not-Before claim is in the future ({new Date(nbf! * 1000).toUTCString()}).
            </InlineAlert>
          )}
          {isExpired && !isAlgNone && (
            <InlineAlert tone="warn" title="Token expired">
              Expired on {new Date(exp! * 1000).toUTCString()}.
            </InlineAlert>
          )}
          {isHs256 && !verifyResult && (
            <InlineAlert tone="info">
              Symmetric HMAC ({alg}) relies on a shared secret. Verify the signature below only with test secrets you trust locally.
            </InlineAlert>
          )}

          {/* Header & Payload JSON */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <CopyButton
              text={JSON.stringify(exportedObject, null, 2)}
              label="Copy decoded JSON"
            />
            <DownloadButton
              filename="credentia-jwt-decoded.json"
              jsonData={exportedObject}
              label="Export"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
              <div className="px-4 py-2.5 border-b border-hairline flex items-center justify-between">
                <span className="text-xs font-medium text-ink-2">Header</span>
                <StatusBadge tone={isAlgNone || isAlgMissing ? 'danger' : 'info'}>
                  {alg || 'missing'}
                </StatusBadge>
              </div>
              <pre className="p-4 font-mono text-xs text-danger-ink overflow-x-auto leading-relaxed">
                {JSON.stringify(data.header, null, 2)}
              </pre>
            </div>

            <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
              <div className="px-4 py-2.5 border-b border-hairline flex items-center justify-between">
                <span className="text-xs font-medium text-ink-2">Payload Claims</span>
                <StatusBadge tone="neutral">{Object.keys(data.payload).length} keys</StatusBadge>
              </div>
              <pre className="p-4 font-mono text-xs text-accent-ink overflow-x-auto leading-relaxed">
                {JSON.stringify(data.payload, null, 2)}
              </pre>
            </div>
          </div>

          {/* Local HMAC Signature Verification */}
          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Local Signature Verification (HS256 / HS384 / HS512)
              </span>
              <span className="text-[11px] font-mono text-ink-muted">Web Crypto API</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={hsSecret}
                onChange={(e) => {
                  setHsSecret(e.target.value);
                  setVerifyResult(null);
                }}
                placeholder={
                  isSymmetric
                    ? `Enter ${alg.toUpperCase()} shared secret to verify locally…`
                    : 'Shared-secret verification applies only to HS* algorithms'
                }
                disabled={!isSymmetric}
                className="flex-1 rounded-md border border-hairline bg-surface px-3.5 py-2 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none disabled:opacity-50 min-h-[40px]"
              />
              <button
                type="button"
                onClick={verifyHsSignature}
                disabled={!isSymmetric || !hsSecret || isVerifying}
                className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-h-[40px] whitespace-nowrap"
              >
                {isVerifying ? 'Verifying…' : 'Verify Signature'}
              </button>
            </div>

            {verifyResult && (
              <div
                className={`rounded-md border p-3 flex items-center gap-2.5 text-xs ${
                  verifyResult.status === 'valid'
                    ? 'border-safe-border bg-safe-soft text-safe-ink'
                    : verifyResult.status === 'invalid'
                    ? 'border-danger-border bg-danger-soft text-danger-ink'
                    : 'border-warn-border bg-warn-soft text-warn-ink'
                }`}
              >
                {verifyResult.status === 'valid' ? (
                  <CheckCircle2 className="w-4 h-4 text-safe shrink-0" />
                ) : verifyResult.status === 'invalid' ? (
                  <XCircle className="w-4 h-4 text-danger shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-warn shrink-0" />
                )}
                <span>{verifyResult.message}</span>
              </div>
            )}

            <div className="pt-1 border-t border-hairline space-y-1">
              <span className="text-[11px] text-ink-muted block">Raw Signature Segment</span>
              <span className="font-mono text-[11px] text-ink-3 break-all select-all">
                {data.signature || 'None (unsigned)'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

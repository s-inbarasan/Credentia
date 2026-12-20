import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Upload } from 'lucide-react';
import {
  ParsedX509Certificate,
  computeDerFingerprints,
  parseX509CertificatePem,
} from '../../utils/x509';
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

const SAMPLE_CERT_PEM = [
  '-----BEGIN CERTIFICATE-----',
  'MIICDDCCAbOgAwIBAgIUOvxaQTPll9tqABXcyeWKkHsH0SowCgYIKoZIzj0EAwIw',
  'QTELMAkGA1UEBhMCVVMxFzAVBgNVBAoMDkNyZWRlbnRpYSBEZW1vMRkwFwYDVQQD',
  'DBBkZW1vLmV4YW1wbGUuY29tMB4XDTI2MTIxOTEyNTE1MVoXDTM2MTIxNjEyNTE1',
  'MVowQTELMAkGA1UEBhMCVVMxFzAVBgNVBAoMDkNyZWRlbnRpYSBEZW1vMRkwFwYD',
  'VQQDDBBkZW1vLmV4YW1wbGUuY29tMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE',
  'jGq3lwlHzI50yt4y2otBYhlTCWB6AQV7bH5SEhGhVGdinHadJIVQEcQe1IiAcXFn',
  'f0TyiMKI6fuBtNAKhlYOqqOBiDCBhTAdBgNVHQ4EFgQUekskIBAUvqfS1/WNmik8',
  'GIIO3cEwHwYDVR0jBBgwFoAUekskIBAUvqfS1/WNmik8GIIO3cEwDwYDVR0TAQH/',
  'BAUwAwEB/zAyBgNVHREEKzApghBkZW1vLmV4YW1wbGUuY29tgg93d3cuZXhhbXBs',
  'ZS5jb22HBMsAcQowCgYIKoZIzj0EAwIDRwAwRAIgeB81QTQo3+7RrJMeYo5coqsn',
  'JyupmaI2C5OWCYEA1B8CIDwxtQbHYU61f8xZpi4jqfFRowX3pInesQlIWbuT0qyX',
  '-----END CERTIFICATE-----',
].join('\n');

function formatRdn(dn: Record<string, string>): string {
  const entries = Object.entries(dn);
  if (entries.length === 0) return 'Empty';
  return entries.map(([k, v]) => `${k}=${v}`).join(', ');
}

export const CertDecoder: React.FC = () => {
  const [pemInput, setPemInput] = useState(SAMPLE_CERT_PEM);
  const [fingerprints, setFingerprints] = useState<{ sha256: string; sha1: string } | null>(null);
  const { consumeForTool } = useFileDrop();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dropped = consumeForTool('cert-decoder');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setPemInput(dropped.text);
    } else if (dropped.file) {
      dropped.file.text().then((t) => setPemInput(t)).catch(() => {});
    }
  }, [consumeForTool]);

  const parsed = useMemo<{ cert?: ParsedX509Certificate; error?: string }>(() => {
    const trimmed = pemInput.trim();
    if (!trimmed) return {};
    try {
      return { cert: parseX509CertificatePem(trimmed) };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Unable to parse PEM certificate.' };
    }
  }, [pemInput]);

  useEffect(() => {
    let cancelled = false;
    if (!parsed.cert) {
      setFingerprints(null);
      return;
    }
    computeDerFingerprints(parsed.cert.rawDerBytes)
      .then((fp) => {
        if (!cancelled) setFingerprints(fp);
      })
      .catch(() => {
        if (!cancelled) setFingerprints(null);
      });
    return () => {
      cancelled = true;
    };
  }, [parsed.cert]);

  const handleFileLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) return;
    const text = await file.text();
    setPemInput(text);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const cert = parsed.cert;
  const exportPayload = cert
    ? {
        version: cert.version,
        serialHex: cert.serialHex,
        signatureAlgorithm: cert.signatureAlgorithm,
        issuer: cert.issuer,
        subject: cert.subject,
        notBefore: cert.notBefore,
        notAfter: cert.notAfter,
        isExpired: cert.isExpired,
        daysRemaining: cert.daysRemaining,
        publicKeyAlgorithm: cert.publicKeyAlgorithm,
        publicKeyDetails: cert.publicKeyDetails,
        isCa: cert.isCa,
        subjectAltNames: cert.subjectAltNames,
        fingerprints,
      }
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPemInput(SAMPLE_CERT_PEM)}
            className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-2.5 py-1.5 text-xs text-ink-2 transition-colors cursor-pointer min-h-[34px]"
          >
            Load Sample ECDSA Cert
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-2.5 py-1.5 text-xs text-ink-2 transition-colors cursor-pointer min-h-[34px]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Open .pem / .crt</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pem,.crt,.cer,application/x-x509-ca-cert"
            onChange={handleFileLoad}
            className="hidden"
          />
        </div>

        {pemInput && (
          <ClearAction
            onConfirmClear={() => {
              setPemInput('');
              setFingerprints(null);
            }}
          />
        )}
      </div>

      <div className="space-y-2">
        <FieldLabel htmlFor="cert-pem-input">PEM-Encoded X.509 Certificate (Decoded Offline)</FieldLabel>
        <textarea
          id="cert-pem-input"
          value={pemInput}
          onChange={(e) => setPemInput(e.target.value)}
          spellCheck={false}
          placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
          className="w-full h-36 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
        />
      </div>

      {parsed.error && (
        <InlineAlert tone="danger" title="Certificate parse error">
          {parsed.error}
        </InlineAlert>
      )}

      {cert && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={cert.isExpired ? 'danger' : cert.isNotYetValid ? 'warn' : 'safe'}>
                {cert.isExpired
                  ? 'Expired'
                  : cert.isNotYetValid
                  ? 'Not Yet Valid'
                  : `Valid (${cert.daysRemaining}d left)`}
              </StatusBadge>
              <StatusBadge tone={cert.isCa ? 'warn' : 'info'}>
                {cert.isCa ? 'CA Certificate' : 'Leaf / End-Entity'}
              </StatusBadge>
              <StatusBadge tone="neutral">X.509 v{cert.version}</StatusBadge>
            </div>
            <div className="flex items-center gap-2">
              <CopyButton text={JSON.stringify(exportPayload, null, 2)} label="Copy JSON" />
              <DownloadButton
                filename="certificate-details.json"
                jsonData={exportPayload}
                label="Export"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile
              label="Common Name (CN)"
              value={cert.subject.CN || 'Unspecified'}
              sublabel={cert.subject.O || formatRdn(cert.subject)}
              tone="accent"
            />
            <MetricTile
              label="Public Key"
              value={cert.publicKeyAlgorithm}
              sublabel={cert.publicKeyDetails}
            />
            <MetricTile
              label="Signature Algorithm"
              value={cert.signatureAlgorithm}
              sublabel={`${cert.extensionCount} extensions`}
              tone={cert.signatureAlgorithm.includes('SHA1') ? 'danger' : 'safe'}
            />
          </div>

          {cert.signatureAlgorithm.includes('SHA1') && (
            <InlineAlert tone="danger" title="Deprecated SHA-1 signature">
              This certificate is signed using SHA-1, which modern browsers reject due to collision weaknesses.
            </InlineAlert>
          )}

          {/* Subject / Issuer / Serial / Validity */}
          <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline text-xs">
            <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
              <span className="text-ink-muted">Subject</span>
              <span className="sm:col-span-3 font-mono text-ink break-all select-all">
                {formatRdn(cert.subject)}
              </span>
            </div>
            <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
              <span className="text-ink-muted">Issuer</span>
              <span className="sm:col-span-3 font-mono text-ink-2 break-all select-all">
                {formatRdn(cert.issuer)}
              </span>
            </div>
            <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
              <span className="text-ink-muted">Serial Number</span>
              <span className="sm:col-span-3 font-mono text-ink-3 break-all select-all">
                {cert.serialHex}
              </span>
            </div>
            <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
              <span className="text-ink-muted">Valid From</span>
              <span className="sm:col-span-3 font-mono text-ink-2">{cert.notBefore}</span>
            </div>
            <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
              <span className="text-ink-muted">Valid Until</span>
              <span className="sm:col-span-3 font-mono text-ink-2">{cert.notAfter}</span>
            </div>
          </div>

          {/* Subject Alternative Names */}
          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-ink-2">Subject Alternative Names (SANs)</h3>
              <span className="font-mono text-[11px] text-ink-muted">
                {cert.subjectAltNames.length} entries
              </span>
            </div>
            {cert.subjectAltNames.length === 0 ? (
              <p className="text-xs text-ink-muted">No SAN extension found in this certificate.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {cert.subjectAltNames.map((san, idx) => (
                  <span
                    key={`${san.type}-${san.value}-${idx}`}
                    className="rounded border border-hairline bg-surface px-2.5 py-1 font-mono text-xs text-accent-ink"
                  >
                    <span className="text-ink-muted mr-1.5">{san.type}:</span>
                    {san.value}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Fingerprints */}
          {fingerprints && (
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-ink-2 font-medium">SHA-256 Fingerprint</span>
                  <CopyButton text={fingerprints.sha256} label="Copy" />
                </div>
                <div className="font-mono text-[11px] text-accent-ink break-all select-all">
                  {fingerprints.sha256}
                </div>
              </div>
              <div className="space-y-1 pt-2 border-t border-hairline">
                <div className="flex items-center justify-between">
                  <span className="text-ink-2 font-medium">SHA-1 Fingerprint (Legacy)</span>
                  <CopyButton text={fingerprints.sha1} label="Copy" />
                </div>
                <div className="font-mono text-[11px] text-ink-3 break-all select-all">
                  {fingerprints.sha1}
                </div>
              </div>
            </div>
          )}

          <InlineAlert tone="info">
            This parser inspects certificate structure and fingerprints offline. It does not perform chain-of-trust validation, OCSP/CRL revocation checks, or hostname matching.
          </InlineAlert>
        </div>
      )}
    </div>
  );
};

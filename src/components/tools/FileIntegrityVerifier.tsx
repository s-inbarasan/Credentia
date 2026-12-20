import React, { useState, useRef, useId, useEffect } from 'react';
import { Upload, RefreshCw } from 'lucide-react';
import { formatBytes } from '../../utils/download';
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

const LARGE_FILE_WARN_BYTES = 250 * 1024 * 1024; // 250 MB

interface FileDigests {
  fileName: string;
  fileSizeBytes: number;
  fileType: string;
  lastModified: string;
  sha256: string;
  sha512: string;
  sha1: string;
  durationMs: number;
}

function bufferToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const FileIntegrityVerifier: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [digests, setDigests] = useState<FileDigests | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [expectedHash, setExpectedHash] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const jobIdRef = useRef(0);
  const { consumeForTool } = useFileDrop();
  const expectedHashId = useId();

  useEffect(() => {
    const dropped = consumeForTool('file-integrity-verifier');
    if (dropped?.file) {
      void computeHashes(dropped.file);
    } else if (dropped?.text !== undefined) {
      const f = new File([dropped.text], dropped.name || 'pasted.txt', { type: 'text/plain' });
      void computeHashes(f);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumeForTool]);

  const reset = () => {
    jobIdRef.current += 1; // Cancel any in-flight digest read
    setFile(null);
    setDigests(null);
    setIsProcessing(false);
    setExpectedHash('');
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const computeHashes = async (selectedFile: File) => {
    const activeJobId = ++jobIdRef.current;
    setFile(selectedFile);
    setDigests(null);
    setError(null);
    setIsProcessing(true);

    try {
      const start = performance.now();
      const buffer = await selectedFile.arrayBuffer();
      if (jobIdRef.current !== activeJobId) return;

      const [h256, h512, h1] = await Promise.all([
        crypto.subtle.digest('SHA-256', buffer),
        crypto.subtle.digest('SHA-512', buffer),
        crypto.subtle.digest('SHA-1', buffer),
      ]);
      if (jobIdRef.current !== activeJobId) return;

      setDigests({
        fileName: selectedFile.name,
        fileSizeBytes: selectedFile.size,
        fileType: selectedFile.type || 'Binary / Unspecified',
        lastModified: new Date(selectedFile.lastModified).toISOString(),
        sha256: bufferToHex(h256),
        sha512: bufferToHex(h512),
        sha1: bufferToHex(h1),
        durationMs: Math.round(performance.now() - start),
      });
    } catch (err) {
      if (jobIdRef.current !== activeJobId) return;
      setError(
        err instanceof Error
          ? `Could not hash file: ${err.message}. Very large files can exceed browser memory limits.`
          : 'Failed to compute file digests via Web Crypto API.'
      );
    } finally {
      if (jobIdRef.current === activeJobId) setIsProcessing(false);
    }
  };

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) computeHashes(dropped);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) computeHashes(selected);
  };

  // Validate expected checksum format (supports optional "sha256:" / whitespace / filename paste)
  const cleanExpected = expectedHash.trim().toLowerCase().replace(/^sha(1|256|512)[:=\s]+/, '');
  const isHex = cleanExpected.length > 0 && /^[a-f0-9]+$/.test(cleanExpected);
  const matchedAlgo =
    digests && isHex
      ? cleanExpected === digests.sha256
        ? 'SHA-256'
        : cleanExpected === digests.sha512
        ? 'SHA-512'
        : cleanExpected === digests.sha1
        ? 'SHA-1'
        : null
      : null;
  const expectedAlgoHint =
    cleanExpected.length === 64
      ? 'SHA-256'
      : cleanExpected.length === 128
      ? 'SHA-512'
      : cleanExpected.length === 40
      ? 'SHA-1'
      : null;
  const hasInvalidFormat = cleanExpected.length > 0 && (!isHex || !expectedAlgoHint);
  const isMismatch = Boolean(digests && isHex && expectedAlgoHint && !matchedAlgo);

  const reportTxt = digests
    ? [
        `File: ${digests.fileName}`,
        `Size: ${digests.fileSizeBytes} bytes (${formatBytes(digests.fileSizeBytes)})`,
        `SHA-256: ${digests.sha256}`,
        `SHA-512: ${digests.sha512}`,
        `SHA-1 (legacy): ${digests.sha1}`,
      ].join('\n')
    : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-3">
          Compute SHA-256, SHA-512, and legacy SHA-1 digests locally using the Web Crypto API.
        </p>
        {file && (
          <ClearAction
            label="Remove file"
            title="Clear loaded file?"
            description="Cancels any active read and removes the computed digests from this workspace."
            onConfirmClear={reset}
          />
        )}
      </div>

      {error && <InlineAlert tone="danger" title="Verification error">{error}</InlineAlert>}

      {!file ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleFileDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`rounded-md border border-dashed p-10 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-accent bg-accent-soft'
              : 'border-strong bg-surface-inset hover:border-accent-border hover:bg-surface'
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            className="hidden"
          />
          <Upload className="w-6 h-6 text-ink-muted mx-auto mb-3" />
          <p className="text-sm font-medium text-ink">Drop a file here or click to select</p>
          <p className="text-xs text-ink-muted mt-1">
            Files are read strictly in browser memory. Nothing is uploaded.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {file.size > LARGE_FILE_WARN_BYTES && (
            <InlineAlert tone="warn" title="Large file notice">
              This file is {formatBytes(file.size)}. Because Web Crypto reads the full buffer in memory, processing may take a few seconds or fail on memory-constrained devices.
            </InlineAlert>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile label="Filename" value={file.name} sublabel={file.type || 'Binary / Unspecified'} />
            <MetricTile label="File Size" value={formatBytes(file.size)} sublabel={`${file.size.toLocaleString()} bytes`} />
            <MetricTile
              label="Compute Time"
              value={digests ? `${digests.durationMs} ms` : 'Working…'}
              sublabel="Native Web Crypto API"
              tone="accent"
            />
          </div>

          {isProcessing && (
            <div className="rounded-md border border-hairline bg-surface-inset p-6 flex items-center justify-center gap-2.5 text-xs text-accent-ink">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Computing SHA-256, SHA-512, and SHA-1 digests…</span>
            </div>
          )}

          {digests && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <CopyButton text={reportTxt} label="Copy all" />
                <DownloadButton
                  filename={`${digests.fileName}.checksums.txt`}
                  content={reportTxt + '\n'}
                  label="Save TXT"
                />
                <DownloadButton
                  filename={`${digests.fileName}.checksums.json`}
                  jsonData={digests}
                  label="Export JSON"
                />
              </div>

              {[
                { label: 'SHA-256 (Recommended)', bits: '256-bit', value: digests.sha256, tone: 'info' as const },
                { label: 'SHA-512', bits: '512-bit', value: digests.sha512, tone: 'neutral' as const },
                { label: 'SHA-1 (Legacy Compatibility Only)', bits: '160-bit', value: digests.sha1, tone: 'warn' as const },
              ].map((row) => (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-ink-2">{row.label}</span>
                      <StatusBadge tone={row.tone}>{row.bits}</StatusBadge>
                    </div>
                    <CopyButton text={row.value} label="Copy" />
                  </div>
                  <div className="rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-accent-ink break-all select-all">
                    {row.value}
                  </div>
                </div>
              ))}

              <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
                <FieldLabel htmlFor={expectedHashId}>Compare Against Vendor Checksum</FieldLabel>
                <input
                  id={expectedHashId}
                  type="text"
                  value={expectedHash}
                  onChange={(e) => setExpectedHash(e.target.value)}
                  placeholder="Paste expected SHA-256 (64 hex), SHA-512 (128 hex), or SHA-1 (40 hex)…"
                  className="w-full rounded-md border border-hairline bg-surface px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
                />

                {hasInvalidFormat && (
                  <InlineAlert tone="warn">
                    Expected checksum should be hexadecimal: 40 characters (SHA-1), 64 characters (SHA-256), or 128 characters (SHA-512).
                  </InlineAlert>
                )}
                {matchedAlgo && (
                  <InlineAlert tone={matchedAlgo === 'SHA-1' ? 'warn' : 'safe'} title={`Verified ${matchedAlgo} match`}>
                    The file digest matches the provided {matchedAlgo} checksum identically.
                    {matchedAlgo === 'SHA-1' && ' Note: SHA-1 is deprecated for collision resistance; request a SHA-256 checksum when possible.'}
                  </InlineAlert>
                )}
                {isMismatch && (
                  <InlineAlert tone="danger" title={`${expectedAlgoHint} mismatch`}>
                    The computed digest does not match the provided checksum. Do not execute or trust this file until verified with the source.
                  </InlineAlert>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

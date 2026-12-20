import React, { useState, useEffect, useRef } from 'react';
import { Upload } from 'lucide-react';
import {
  SriAlgorithm,
  buildSriHtmlTag,
  computeSriDigest,
  parseSriIntegrity,
} from '../../utils/sri';
import { formatBytes } from '../../utils/download';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

export const SriGenerator: React.FC = () => {
  const [sourceMode, setSourceMode] = useState<'text' | 'file'>('text');
  const [tagKind, setTagKind] = useState<'script' | 'stylesheet'>('script');
  const [algorithm, setAlgorithm] = useState<SriAlgorithm>('sha384');
  const [assetUrl, setAssetUrl] = useState('https://cdn.example.com/lib.min.js');
  const [textPayload, setTextPayload] = useState('console.log("integrity check");');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [integrityValue, setIntegrityValue] = useState('');
  const [verifyInput, setVerifyInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { consumeForTool } = useFileDrop();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dropped = consumeForTool('sri-generator');
    if (dropped?.file) {
      setSourceMode('file');
      setSelectedFile(dropped.file);
    } else if (dropped?.text !== undefined) {
      setSourceMode('text');
      setTextPayload(dropped.text);
    }
  }, [consumeForTool]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      setError(null);
      try {
        let bytes: Uint8Array | null = null;
        if (sourceMode === 'text') {
          if (!textPayload) {
            setIntegrityValue('');
            return;
          }
          bytes = new TextEncoder().encode(textPayload);
        } else {
          if (!selectedFile) {
            setIntegrityValue('');
            return;
          }
          const buf = await selectedFile.arrayBuffer();
          bytes = new Uint8Array(buf);
        }
        const digest = await computeSriDigest(bytes, algorithm);
        if (!cancelled) setIntegrityValue(digest);
      } catch (err) {
        if (!cancelled) {
          setIntegrityValue('');
          setError(err instanceof Error ? err.message : 'Unable to compute SRI digest.');
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [sourceMode, textPayload, selectedFile, algorithm]);

  const htmlTag = integrityValue
    ? buildSriHtmlTag(tagKind, assetUrl, integrityValue, 'anonymous')
    : '';

  const parsedVerify = verifyInput.trim() ? parseSriIntegrity(verifyInput) : null;
  const verifyMatches = Boolean(
    integrityValue &&
      parsedVerify?.valid &&
      parsedVerify.tokens.some((t) => `${t.algorithm}-${t.digest}` === integrityValue)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Asset input mode"
          value={sourceMode}
          onChange={setSourceMode}
          options={[
            { value: 'text', label: 'Paste Source' },
            { value: 'file', label: 'Local File (JS/CSS)' },
          ]}
        />

        <SegmentedControl
          ariaLabel="SRI hash algorithm"
          value={algorithm}
          onChange={setAlgorithm}
          options={[
            { value: 'sha256', label: 'SHA-256' },
            { value: 'sha384', label: 'SHA-384' },
            { value: 'sha512', label: 'SHA-512' },
          ]}
        />
      </div>

      {sourceMode === 'text' ? (
        <div className="space-y-2">
          <FieldLabel
            htmlFor="sri-text-input"
            right={
              textPayload && (
                <ClearAction
                  onConfirmClear={() => {
                    setTextPayload('');
                    setVerifyInput('');
                  }}
                />
              )
            }
          >
            Asset Body ({new TextEncoder().encode(textPayload).length} UTF-8 bytes)
          </FieldLabel>
          <textarea
            id="sri-text-input"
            value={textPayload}
            onChange={(e) => setTextPayload(e.target.value)}
            spellCheck={false}
            placeholder="Paste exact JS or CSS asset contents (whitespace changes the hash)…"
            className="w-full h-32 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
          />
        </div>
      ) : (
        <div className="space-y-2">
          <FieldLabel htmlFor="sri-file-input">Select Local Asset File</FieldLabel>
          <div
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className="rounded-md border border-dashed border-strong hover:border-accent-border bg-surface-inset p-8 text-center cursor-pointer transition-colors"
          >
            <input
              id="sri-file-input"
              ref={fileInputRef}
              type="file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setSelectedFile(f);
              }}
              className="hidden"
            />
            <Upload className="w-5 h-5 text-ink-muted mx-auto mb-2" />
            {selectedFile ? (
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-ink">{selectedFile.name}</p>
                <p className="text-[11px] font-mono text-ink-muted">{formatBytes(selectedFile.size)}</p>
              </div>
            ) : (
              <p className="text-xs text-ink-2">Click to choose a JS, CSS, or font file</p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
        <div className="md:col-span-2 space-y-1.5">
          <FieldLabel htmlFor="sri-url-input">CDN Asset URL (for generated HTML tag)</FieldLabel>
          <input
            id="sri-url-input"
            type="url"
            value={assetUrl}
            onChange={(e) => setAssetUrl(e.target.value)}
            placeholder="https://cdn.example.com/lib.min.js"
            className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[40px]"
          />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Tag Type</FieldLabel>
          <SegmentedControl
            ariaLabel="HTML element type"
            value={tagKind}
            onChange={setTagKind}
            options={[
              { value: 'script', label: '<script>' },
              { value: 'stylesheet', label: '<link>' },
            ]}
          />
        </div>
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-ink-2">Integrity Attribute Value</span>
            <StatusBadge tone="info">{algorithm.toUpperCase()}</StatusBadge>
          </div>
          <CopyButton text={integrityValue} label="Copy hash" />
        </div>
        <div className="rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-accent-ink break-all select-all min-h-[42px]">
          {integrityValue || <span className="text-ink-subtle">Hash will appear here…</span>}
        </div>
      </div>

      <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
        <div className="px-4 py-2.5 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-2">Ready-to-Use HTML Tag</span>
          <div className="flex items-center gap-2">
            <CopyButton text={htmlTag} label="Copy tag" />
            <DownloadButton
              filename="sri-snippet.html"
              content={htmlTag + '\n'}
              label="Save"
              mimeType="text/html;charset=utf-8"
              disabled={!htmlTag}
            />
          </div>
        </div>
        <pre className="p-4 font-mono text-xs text-safe-ink whitespace-pre-wrap break-all select-all">
          {htmlTag || 'Provide asset content to emit HTML tag.'}
        </pre>
      </div>

      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
        <FieldLabel htmlFor="sri-verify-input">Verify Existing Integrity String</FieldLabel>
        <input
          id="sri-verify-input"
          type="text"
          value={verifyInput}
          onChange={(e) => setVerifyInput(e.target.value)}
          spellCheck={false}
          placeholder="Paste integrity attribute value (e.g. sha384-...) to compare…"
          className="w-full rounded-md border border-hairline bg-surface px-3.5 py-2 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[40px]"
        />
        {parsedVerify && !parsedVerify.valid && (
          <InlineAlert tone="warn">{parsedVerify.error}</InlineAlert>
        )}
        {parsedVerify?.valid && integrityValue && verifyMatches && (
          <InlineAlert tone="safe">Integrity digest matches the asset content identically.</InlineAlert>
        )}
        {parsedVerify?.valid && integrityValue && !verifyMatches && (
          <InlineAlert tone="danger">
            Integrity mismatch. Ensure the selected algorithm matches the pasted token and asset bytes have not changed.
          </InlineAlert>
        )}
      </div>
    </div>
  );
};

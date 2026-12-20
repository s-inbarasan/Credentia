import React, { useState } from 'react';
import { Lock, Unlock, Eye, EyeOff, RefreshCw } from 'lucide-react';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  SegmentedControl,
} from '../ui/WorkbenchUI';

const PBKDF2_ITERATIONS = 100_000;

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export const AESPlayground: React.FC = () => {
  const [mode, setMode] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [text, setText] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [result, setResult] = useState('');
  const [meta, setMeta] = useState<{ bytes: number; saltHex: string; ivHex: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const toHex = (arr: Uint8Array) =>
    Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

  const handleEncrypt = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!text || !passphrase) {
      setError('Both plaintext content and a passphrase are required.');
      return;
    }
    if (isProcessing) return;

    setError(null);
    setResult('');
    setMeta(null);
    setIsProcessing(true);

    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(passphrase, salt);
      const plaintextBytes = new TextEncoder().encode(text);
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintextBytes);

      const combined = new Uint8Array(salt.length + iv.length + ciphertext.byteLength);
      combined.set(salt, 0);
      combined.set(iv, salt.length);
      combined.set(new Uint8Array(ciphertext), salt.length + iv.length);

      let binary = '';
      for (let i = 0; i < combined.length; i++) {
        binary += String.fromCharCode(combined[i]);
      }

      setResult(btoa(binary));
      setMeta({
        bytes: combined.length,
        saltHex: toHex(salt),
        ivHex: toHex(iv),
      });
    } catch {
      setError('Encryption failed inside the browser Web Crypto engine.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDecrypt = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!text.trim() || !passphrase) {
      setError('Both the Base64 ciphertext envelope and the passphrase are required.');
      return;
    }
    if (isProcessing) return;

    setError(null);
    setResult('');
    setMeta(null);
    setIsProcessing(true);

    try {
      const cleaned = text.trim().replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
        throw new Error('Envelope is not valid Base64.');
      }
      const binary = atob(cleaned);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      if (bytes.length < 44) {
        throw new Error('Payload is too short to contain salt (16 B), IV (12 B), and GCM auth tag (16 B).');
      }

      const salt = bytes.slice(0, 16);
      const iv = bytes.slice(16, 28);
      const ciphertext = bytes.slice(28);

      const key = await deriveKey(passphrase, salt);
      const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
      const decoded = new TextDecoder('utf-8').decode(decrypted);

      setResult(decoded);
      setMeta({
        bytes: bytes.length,
        saltHex: toHex(salt),
        ivHex: toHex(iv),
      });
    } catch (err: unknown) {
      const msg = (err as Error)?.message;
      if (msg && (msg.includes('Base64') || msg.includes('too short'))) {
        setError(msg);
      } else {
        setError('Decryption failed. The passphrase is incorrect or the ciphertext/auth tag was modified.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Encryption mode"
          value={mode}
          onChange={(v) => {
            setMode(v);
            setResult('');
            setMeta(null);
            setError(null);
          }}
          options={[
            { value: 'encrypt', label: 'Encrypt (AES-256-GCM)', icon: <Lock className="w-3.5 h-3.5" /> },
            { value: 'decrypt', label: 'Decrypt Envelope', icon: <Unlock className="w-3.5 h-3.5" /> },
          ]}
        />
        {(text || passphrase || result) && (
          <ClearAction
            onConfirmClear={() => {
              setText('');
              setPassphrase('');
              setResult('');
              setMeta(null);
              setError(null);
            }}
            label="Clear vault"
          />
        )}
      </div>

      <form onSubmit={mode === 'encrypt' ? handleEncrypt : handleDecrypt} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2">
          <FieldLabel htmlFor="aes-payload-input">
            {mode === 'encrypt' ? 'Plaintext Message' : 'Base64 Ciphertext Envelope'}
          </FieldLabel>
          <textarea
            id="aes-payload-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              mode === 'encrypt'
                ? 'Enter sensitive text to encrypt locally…'
                : 'Paste the Base64 envelope produced by AES-256-GCM encryption…'
            }
            className="w-full h-36 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
          />
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <FieldLabel htmlFor="aes-passphrase-input">
              Passphrase (PBKDF2-SHA256 · {PBKDF2_ITERATIONS.toLocaleString()} rounds)
            </FieldLabel>
            <div className="relative">
              <input
                id="aes-passphrase-input"
                type={showPassphrase ? 'text' : 'password'}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoComplete="new-password"
                placeholder="Enter passphrase…"
                className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 pr-11 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase((v) => !v)}
                aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded text-ink-muted hover:text-ink hover:bg-surface-raised cursor-pointer"
              >
                {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isProcessing}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-xs font-semibold text-on-accent hover:bg-accent-hover transition-colors cursor-pointer disabled:opacity-50 min-h-[42px]"
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Processing…
              </>
            ) : mode === 'encrypt' ? (
              <>
                <Lock className="w-3.5 h-3.5" /> Encrypt in browser
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5" /> Decrypt &amp; verify tag
              </>
            )}
          </button>

          <p className="text-[11px] text-ink-muted leading-relaxed">
            Envelope format: <code className="font-mono text-ink-3">[16B salt][12B IV][ciphertext + 16B GCM tag]</code> encoded as Base64. All operations execute locally via W3C Web Crypto.
          </p>
        </div>
      </form>

      {error && <InlineAlert tone="danger" title="Operation failed">{error}</InlineAlert>}

      {result && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-2">
              {mode === 'encrypt' ? 'Encrypted Base64 Envelope' : 'Authenticated Decrypted Plaintext'}
            </span>
            <div className="flex items-center gap-2">
              <CopyButton text={result} />
              <DownloadButton
                filename={mode === 'encrypt' ? 'credentia-envelope.txt' : 'credentia-decrypted.txt'}
                content={result}
                label="Download"
              />
            </div>
          </div>
          <div className="rounded-md border border-hairline bg-surface-inset p-4 font-mono text-xs text-accent-ink break-all select-all whitespace-pre-wrap">
            {result}
          </div>
          {meta && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px] text-ink-muted">
              <div className="rounded border border-hairline bg-surface-inset px-3 py-2 truncate">
                Envelope: <span className="text-ink-2">{meta.bytes} bytes</span>
              </div>
              <div className="rounded border border-hairline bg-surface-inset px-3 py-2 truncate">
                Salt: <span className="text-ink-2">{meta.saltHex}</span>
              </div>
              <div className="rounded border border-hairline bg-surface-inset px-3 py-2 truncate">
                IV: <span className="text-ink-2">{meta.ivHex}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  SegmentedControl,
} from '../ui/WorkbenchUI';

type Format = 'Base64' | 'Base64URL' | 'Hex' | 'URL' | 'Binary' | 'HTML' | 'ROT13';

const HTML_NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

function decodeHtmlEntitiesSafe(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (entity.startsWith('#')) {
      const code = parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    const lower = entity.toLowerCase();
    return Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, lower)
      ? HTML_NAMED_ENTITIES[lower]
      : match;
  });
}

function encodeHtmlEntities(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function rot13(input: string): string {
  return input.replace(/[a-zA-Z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

export const CyberDecoder: React.FC = () => {
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'decode' | 'encode'>('decode');
  const [format, setFormat] = useState<Format>('Base64');
  const [output, setOutput] = useState('');
  const { consumeForTool } = useFileDrop();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('cyber-decoder');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setInput(dropped.text);
      if (dropped.detection.kind === 'url') {
        setFormat('URL');
      } else if (dropped.detection.kind === 'jwt') {
        setFormat('Base64URL');
      }
    }
  }, [consumeForTool]);

  useEffect(() => {
    if (!input) {
      setOutput('');
      setError(null);
      return;
    }

    setError(null);
    try {
      const enc = new TextEncoder();
      const dec = new TextDecoder('utf-8');

      if (mode === 'decode') {
        switch (format) {
          case 'Base64':
          case 'Base64URL': {
            let clean = input.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
            if (!/^[A-Za-z0-9+/=]*$/.test(clean)) {
              throw new Error('Input contains invalid Base64 characters.');
            }
            while (clean.length % 4 !== 0) clean += '=';
            const bin = atob(clean);
            const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
            setOutput(dec.decode(bytes));
            break;
          }
          case 'Hex': {
            const clean = input.replace(/0x|\s|:|-/gi, '');
            if (!/^[0-9a-fA-F]*$/.test(clean) || clean.length % 2 !== 0) {
              throw new Error('Hex input must have an even count of valid characters (0-9, A-F).');
            }
            const bytes = new Uint8Array(clean.match(/.{1,2}/g)?.map((b) => parseInt(b, 16)) || []);
            setOutput(dec.decode(bytes));
            break;
          }
          case 'URL': {
            setOutput(decodeURIComponent(input.replace(/\+/g, ' ')));
            break;
          }
          case 'Binary': {
            const clean = input.replace(/\s+/g, '');
            if (!/^[01]*$/.test(clean) || clean.length % 8 !== 0) {
              throw new Error('Binary input must consist of 8-bit octets (multiples of 8 zeros and ones).');
            }
            const bytes = new Uint8Array(clean.match(/.{1,8}/g)?.map((b) => parseInt(b, 2)) || []);
            setOutput(dec.decode(bytes));
            break;
          }
          case 'HTML': {
            setOutput(decodeHtmlEntitiesSafe(input));
            break;
          }
          case 'ROT13': {
            setOutput(rot13(input));
            break;
          }
        }
      } else {
        switch (format) {
          case 'Base64': {
            const bytes = enc.encode(input);
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            setOutput(btoa(bin));
            break;
          }
          case 'Base64URL': {
            const bytes = enc.encode(input);
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            setOutput(btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
            break;
          }
          case 'Hex': {
            const bytes = enc.encode(input);
            setOutput(Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join(' '));
            break;
          }
          case 'URL': {
            setOutput(encodeURIComponent(input));
            break;
          }
          case 'Binary': {
            const bytes = enc.encode(input);
            setOutput(Array.from(bytes).map((b) => b.toString(2).padStart(8, '0')).join(' '));
            break;
          }
          case 'HTML': {
            setOutput(encodeHtmlEntities(input));
            break;
          }
          case 'ROT13': {
            setOutput(rot13(input));
            break;
          }
        }
      }
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Unable to transcode input with the selected format.');
      setOutput('');
    }
  }, [input, mode, format]);

  const handleSwap = () => {
    if (!output) return;
    setInput(output);
    setMode((m) => (m === 'encode' ? 'decode' : 'encode'));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Transcoder direction"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'decode', label: 'Decode' },
            { value: 'encode', label: 'Encode' },
          ]}
        />
        <div className="overflow-x-auto no-scrollbar max-w-full pb-0.5">
          <SegmentedControl
            ariaLabel="Encoding format"
            value={format}
            onChange={setFormat}
            options={[
              { value: 'Base64', label: 'Base64' },
              { value: 'Base64URL', label: 'Base64URL' },
              { value: 'Hex', label: 'Hex' },
              { value: 'URL', label: 'URL' },
              { value: 'Binary', label: 'Binary' },
              { value: 'HTML', label: 'HTML' },
              { value: 'ROT13', label: 'ROT13' },
            ]}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <FieldLabel
            htmlFor="transcoder-input"
            right={
              <div className="flex items-center gap-2.5 text-[11px] font-mono text-ink-muted">
                <button
                  type="button"
                  onClick={() => {
                    const samples: Record<Format, string> = {
                      Base64: 'Q3JlZGVudGlhOiBsb2NhbC1maXJzdCBzZWN1cml0eSB3b3JrYmVuY2g=',
                      Base64URL: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
                      Hex: '43726564656e746961',
                      URL: 'https%3A%2F%2Fexample.com%2Fsearch%3Fq%3Dzero%2520uploads',
                      Binary: '01000011 01110010 01100101 01100100',
                      HTML: '&lt;script&gt;alert(&quot;safe&quot;)&lt;/script&gt;',
                      ROT13: 'Perqragvn ybpny-svefg',
                    };
                    setInput(mode === 'decode' ? samples[format] : 'Credentia local-first security workbench');
                  }}
                  className="text-accent-ink hover:underline cursor-pointer font-sans font-medium"
                >
                  Sample
                </button>
                <span>{new TextEncoder().encode(input).length} B</span>
                {input && <ClearAction onConfirmClear={() => setInput('')} />}
              </div>
            }
          >
            Input ({mode === 'decode' ? `${format} encoded` : 'Plaintext'})
          </FieldLabel>
          <textarea
            id="transcoder-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Paste ${mode === 'decode' ? format : 'plaintext'} input…`}
            className="w-full h-44 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-2">
              Output ({mode === 'decode' ? 'Plaintext' : `${format} encoded`})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSwap}
                disabled={!output}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-ink-3 hover:text-ink hover:border-strong transition-colors cursor-pointer disabled:opacity-40 min-h-[32px]"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" /> Swap
              </button>
              <CopyButton text={output} />
              <DownloadButton
                filename={`transcoded-${format.toLowerCase()}.txt`}
                content={output}
                label="Save"
                disabled={!output}
              />
            </div>
          </div>
          {error ? (
            <InlineAlert tone="danger" title="Format error">{error}</InlineAlert>
          ) : (
            <div className="w-full h-44 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-accent-ink overflow-y-auto break-all whitespace-pre-wrap select-all leading-relaxed">
              {output || <span className="text-ink-subtle">Transcoded output appears here…</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

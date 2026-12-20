import React, { useState, useEffect } from 'react';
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

/**
 * RFC 1321 MD5 operating directly on UTF-8 byte arrays (fixes multi-byte character bugs).
 */
function md5Bytes(bytes: Uint8Array): string {
  function cmn(q: number, a: number, b: number, x: number, s: number, t: number) {
    a = (a + q + x + t) | 0;
    return (((a << s) | (a >>> (32 - s))) + b) | 0;
  }
  const ff = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn((b & c) | (~b & d), a, b, x, s, t);
  const gg = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn((b & d) | (c & ~d), a, b, x, s, t);
  const hh = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn(b ^ c ^ d, a, b, x, s, t);
  const ii = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn(c ^ (b | ~d), a, b, x, s, t);

  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >>> 6) + 1) << 6;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const k = new Int32Array(16);
    for (let j = 0; j < 16; j++) {
      k[j] = view.getInt32(offset + j * 4, true);
    }

    let a = a0, b = b0, c = c0, d = d0;
    a = ff(a, b, c, d, k[0], 7, -680876936); d = ff(d, a, b, c, k[1], 12, -389564586);
    c = ff(c, d, a, b, k[2], 17, 606105819); b = ff(b, c, d, a, k[3], 22, -1044525330);
    a = ff(a, b, c, d, k[4], 7, -176418897); d = ff(d, a, b, c, k[5], 12, 1200080426);
    c = ff(c, d, a, b, k[6], 17, -1473231341); b = ff(b, c, d, a, k[7], 22, -45705983);
    a = ff(a, b, c, d, k[8], 7, 1770035416); d = ff(d, a, b, c, k[9], 12, -1958414417);
    c = ff(c, d, a, b, k[10], 17, -42063); b = ff(b, c, d, a, k[11], 22, -1990404162);
    a = ff(a, b, c, d, k[12], 7, 1804603682); d = ff(d, a, b, c, k[13], 12, -40341101);
    c = ff(c, d, a, b, k[14], 17, -1502002290); b = ff(b, c, d, a, k[15], 22, 1236535329);

    a = gg(a, b, c, d, k[1], 5, -165796510); d = gg(d, a, b, c, k[6], 9, -1069501632);
    c = gg(c, d, a, b, k[11], 14, 643717713); b = gg(b, c, d, a, k[0], 20, -373897302);
    a = gg(a, b, c, d, k[5], 5, -701558691); d = gg(d, a, b, c, k[10], 9, 38016083);
    c = gg(c, d, a, b, k[15], 14, -660478335); b = gg(b, c, d, a, k[4], 20, -405537848);
    a = gg(a, b, c, d, k[9], 5, 568446438); d = gg(d, a, b, c, k[14], 9, -1019803690);
    c = gg(c, d, a, b, k[3], 14, -187363961); b = gg(b, c, d, a, k[8], 20, 1163531501);
    a = gg(a, b, c, d, k[13], 5, -1444681467); d = gg(d, a, b, c, k[2], 9, -51403784);
    c = gg(c, d, a, b, k[7], 14, 1735328473); b = gg(b, c, d, a, k[12], 20, -1926607734);

    a = hh(a, b, c, d, k[5], 4, -378558); d = hh(d, a, b, c, k[8], 11, -2022574463);
    c = hh(c, d, a, b, k[11], 16, 1839030562); b = hh(b, c, d, a, k[14], 23, -35309556);
    a = hh(a, b, c, d, k[1], 4, -1530992060); d = hh(d, a, b, c, k[4], 11, 1272893353);
    c = hh(c, d, a, b, k[7], 16, -155497632); b = hh(b, c, d, a, k[10], 23, -1094730640);
    a = hh(a, b, c, d, k[13], 4, 681279174); d = hh(d, a, b, c, k[0], 11, -358537222);
    c = hh(c, d, a, b, k[3], 16, -722521979); b = hh(b, c, d, a, k[6], 23, 76029189);
    a = hh(a, b, c, d, k[9], 4, -640364487); d = hh(d, a, b, c, k[12], 11, -421815835);
    c = hh(c, d, a, b, k[15], 16, 530742520); b = hh(b, c, d, a, k[2], 23, -995338651);

    a = ii(a, b, c, d, k[0], 6, -198630844); d = ii(d, a, b, c, k[7], 10, 1126891415);
    c = ii(c, d, a, b, k[14], 15, -1416354905); b = ii(b, c, d, a, k[5], 21, -57434055);
    a = ii(a, b, c, d, k[12], 6, 1700485571); d = ii(d, a, b, c, k[3], 10, -1894986606);
    c = ii(c, d, a, b, k[10], 15, -1051523); b = ii(b, c, d, a, k[1], 21, -2054922799);
    a = ii(a, b, c, d, k[8], 6, 1873313359); d = ii(d, a, b, c, k[15], 10, -30611744);
    c = ii(c, d, a, b, k[6], 15, -1560198380); b = ii(b, c, d, a, k[13], 21, 1309151649);
    a = ii(a, b, c, d, k[4], 6, -145523070); d = ii(d, a, b, c, k[11], 10, -1120210379);
    c = ii(c, d, a, b, k[2], 15, 718787259); b = ii(b, c, d, a, k[9], 21, -343485551);

    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }

  const outView = new DataView(new ArrayBuffer(16));
  outView.setInt32(0, a0, true);
  outView.setInt32(4, b0, true);
  outView.setInt32(8, c0, true);
  outView.setInt32(12, d0, true);

  return Array.from(new Uint8Array(outView.buffer))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

type Algo = 'SHA-256' | 'SHA-512' | 'SHA-384' | 'SHA-1' | 'MD5';

export const HashLab: React.FC = () => {
  const [input, setInput] = useState('');
  const [algo, setAlgo] = useState<Algo>('SHA-256');
  const [hmacMode, setHmacMode] = useState(false);
  const [hmacKey, setHmacKey] = useState('');
  const [uppercase, setUppercase] = useState(false);
  const [compareDigest, setCompareDigest] = useState('');
  const [digest, setDigest] = useState('');
  const { consumeForTool } = useFileDrop();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('hash-lab');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setInput(dropped.text);
    } else if (dropped.file) {
      dropped.file.text().then((t) => setInput(t)).catch(() => {});
    }
  }, [consumeForTool]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      setError(null);
      if (!input) {
        setDigest('');
        return;
      }

      const enc = new TextEncoder();
      const data = enc.encode(input);

      if (algo === 'MD5') {
        if (hmacMode) {
          setDigest('');
          setError('HMAC signing is not supported for legacy MD5 in Web Crypto. Select SHA-256, SHA-384, SHA-512, or SHA-1.');
          return;
        }
        const hex = md5Bytes(data);
        if (!cancelled) setDigest(uppercase ? hex.toUpperCase() : hex);
        return;
      }

      if (hmacMode) {
        if (!hmacKey) {
          setDigest('');
          return;
        }
        try {
          const keyMaterial = await crypto.subtle.importKey(
            'raw',
            enc.encode(hmacKey),
            { name: 'HMAC', hash: algo },
            false,
            ['sign']
          );
          const sig = await crypto.subtle.sign('HMAC', keyMaterial, data);
          const hex = Array.from(new Uint8Array(sig))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
          if (!cancelled) setDigest(uppercase ? hex.toUpperCase() : hex);
        } catch {
          if (!cancelled) setError('Unable to compute HMAC signature with the provided key.');
        }
        return;
      }

      try {
        const buf = await crypto.subtle.digest(algo, data);
        const hex = Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        if (!cancelled) setDigest(uppercase ? hex.toUpperCase() : hex);
      } catch {
        if (!cancelled) setError('Browser Web Crypto API failed to compute hash digest.');
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [input, algo, hmacMode, hmacKey, uppercase]);

  const compareClean = compareDigest.trim().toLowerCase();
  const digestMatch = Boolean(digest && compareClean && digest.toLowerCase() === compareClean);
  const digestMismatch = Boolean(digest && compareClean && digest.toLowerCase() !== compareClean);
  const isLegacyAlgo = algo === 'MD5' || algo === 'SHA-1';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Hash algorithm"
          value={algo}
          onChange={setAlgo}
          options={[
            { value: 'SHA-256', label: 'SHA-256' },
            { value: 'SHA-384', label: 'SHA-384' },
            { value: 'SHA-512', label: 'SHA-512' },
            { value: 'SHA-1', label: 'SHA-1' },
            { value: 'MD5', label: 'MD5' },
          ]}
        />

        <div className="flex items-center gap-4 text-xs text-ink-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={hmacMode}
              onChange={(e) => setHmacMode(e.target.checked)}
              className="accent-[var(--accent)] w-3.5 h-3.5 cursor-pointer"
            />
            <span>HMAC Keyed</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={uppercase}
              onChange={(e) => setUppercase(e.target.checked)}
              className="accent-[var(--accent)] w-3.5 h-3.5 cursor-pointer"
            />
            <span>Uppercase</span>
          </label>
        </div>
      </div>

      {isLegacyAlgo && (
        <InlineAlert tone="warn">
          {algo} is cryptographically deprecated for collision resistance and password storage. Use it only for legacy checksum verification; prefer SHA-256 or SHA-512 for new designs.
        </InlineAlert>
      )}

      {hmacMode && (
        <div className="space-y-1.5">
          <FieldLabel htmlFor="hmac-secret-input">HMAC Secret Key (UTF-8)</FieldLabel>
          <input
            id="hmac-secret-input"
            type="text"
            value={hmacKey}
            onChange={(e) => setHmacKey(e.target.value)}
            placeholder="Enter signing secret key…"
            className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
          />
          {!hmacKey && algo !== 'MD5' && (
            <p className="text-[11px] text-warn-ink">Enter a secret key to generate an HMAC-{algo} authentication code.</p>
          )}
        </div>
      )}

      <div className="space-y-2">
        <FieldLabel
          htmlFor="hash-input"
          right={
            input && (
              <ClearAction
                onConfirmClear={() => {
                  setInput('');
                  setCompareDigest('');
                }}
              />
            )
          }
        >
          Input Payload ({new TextEncoder().encode(input).length} UTF-8 bytes)
        </FieldLabel>
        <textarea
          id="hash-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type or paste text to digest (supports full UTF-8 / Unicode)…"
          className="w-full h-28 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
        />
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-ink-2">
              {hmacMode ? `HMAC-${algo}` : algo} Digest
            </span>
            {digest && <StatusBadge tone="info">{digest.length * 4} bits</StatusBadge>}
          </div>
          <div className="flex items-center gap-2">
            <CopyButton text={digest} label="Copy digest" />
            <DownloadButton
              filename={`${hmacMode ? 'hmac-' : ''}${algo.toLowerCase()}.txt`}
              content={`${hmacMode ? `HMAC-${algo}` : algo}: ${digest}\n`}
              label="Save"
              disabled={!digest}
            />
          </div>
        </div>
        <div className="rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-accent-ink break-all select-all min-h-[46px]">
          {digest || <span className="text-ink-subtle">Digest output will appear here…</span>}
        </div>
      </div>

      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
        <FieldLabel htmlFor="compare-digest-input">Compare Against Expected Digest</FieldLabel>
        <input
          id="compare-digest-input"
          type="text"
          value={compareDigest}
          onChange={(e) => setCompareDigest(e.target.value)}
          placeholder="Paste expected hex digest to verify exact match (case-insensitive)…"
          className="w-full rounded-md border border-hairline bg-surface px-3.5 py-2 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[40px]"
        />
        {digestMatch && <InlineAlert tone="safe">Digests match identically.</InlineAlert>}
        {digestMismatch && <InlineAlert tone="danger">Digest mismatch — values differ.</InlineAlert>}
      </div>
    </div>
  );
};

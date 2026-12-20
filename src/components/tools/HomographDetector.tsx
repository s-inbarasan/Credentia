import React, { useState, useMemo } from 'react';
import {
  ClearAction,
  CopyButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

interface ConfusableInfo {
  looksLike: string;
  script: string;
}

const CONFUSABLES: Record<string, ConfusableInfo> = {
  '\u0430': { looksLike: 'a', script: 'Cyrillic Small A' },
  '\u0410': { looksLike: 'A', script: 'Cyrillic Capital A' },
  '\u0432': { looksLike: 'b', script: 'Cyrillic Small Ve' },
  '\u0412': { looksLike: 'B', script: 'Cyrillic Capital Ve' },
  '\u0441': { looksLike: 'c', script: 'Cyrillic Small Es' },
  '\u0421': { looksLike: 'C', script: 'Cyrillic Capital Es' },
  '\u0435': { looksLike: 'e', script: 'Cyrillic Small Ie' },
  '\u0415': { looksLike: 'E', script: 'Cyrillic Capital Ie' },
  '\u0456': { looksLike: 'i', script: 'Cyrillic Small I' },
  '\u0406': { looksLike: 'I', script: 'Cyrillic Capital I' },
  '\u0458': { looksLike: 'j', script: 'Cyrillic Small Je' },
  '\u043A': { looksLike: 'k', script: 'Cyrillic Small Ka' },
  '\u041A': { looksLike: 'K', script: 'Cyrillic Capital Ka' },
  '\u043C': { looksLike: 'm', script: 'Cyrillic Small Em' },
  '\u041C': { looksLike: 'M', script: 'Cyrillic Capital Em' },
  '\u043D': { looksLike: 'H', script: 'Cyrillic Small En' },
  '\u043E': { looksLike: 'o', script: 'Cyrillic Small O' },
  '\u041E': { looksLike: 'O', script: 'Cyrillic Capital O' },
  '\u0440': { looksLike: 'p', script: 'Cyrillic Small Er' },
  '\u0420': { looksLike: 'P', script: 'Cyrillic Capital Er' },
  '\u0455': { looksLike: 's', script: 'Cyrillic Small Dze' },
  '\u0442': { looksLike: 't', script: 'Cyrillic Small Te' },
  '\u0422': { looksLike: 'T', script: 'Cyrillic Capital Te' },
  '\u0445': { looksLike: 'x', script: 'Cyrillic Small Ha' },
  '\u0425': { looksLike: 'X', script: 'Cyrillic Capital Ha' },
  '\u0443': { looksLike: 'y', script: 'Cyrillic Small U' },
  '\u03B1': { looksLike: 'a', script: 'Greek Small Alpha' },
  '\u0391': { looksLike: 'A', script: 'Greek Capital Alpha' },
  '\u0392': { looksLike: 'B', script: 'Greek Capital Beta' },
  '\u0395': { looksLike: 'E', script: 'Greek Capital Epsilon' },
  '\u03BF': { looksLike: 'o', script: 'Greek Small Omicron' },
  '\u039F': { looksLike: 'O', script: 'Greek Capital Omicron' },
  '\u03BD': { looksLike: 'v', script: 'Greek Small Nu' },
  '\u03C1': { looksLike: 'p', script: 'Greek Small Rho' },
  '\u03A1': { looksLike: 'P', script: 'Greek Capital Rho' },
  '\u03A4': { looksLike: 'T', script: 'Greek Capital Tau' },
  '\u03C7': { looksLike: 'x', script: 'Greek Small Chi' },
  '\u0131': { looksLike: 'i', script: 'Latin Small Dotless I' },
  '\u0261': { looksLike: 'g', script: 'Latin Small Script G' },
  '\u0578': { looksLike: 'n', script: 'Armenian Small Vo' },
  '\u0570': { looksLike: 'h', script: 'Armenian Small Ho' },
  '\u0585': { looksLike: 'o', script: 'Armenian Small Oh' },
};

/**
 * RFC 3492 Bootstring Punycode decoder for xn-- IDN domain labels.
 */
function decodePunycodeLabel(input: string): string {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700, initialBias = 72, initialN = 128;
  const adapt = (delta: number, numPoints: number, firstTime: boolean) => {
    let d = firstTime ? Math.floor(delta / damp) : delta >> 1;
    d += Math.floor(d / numPoints);
    let k = 0;
    while (d > (((base - tMin) * tMax) >> 1)) {
      d = Math.floor(d / (base - tMin));
      k += base;
    }
    return Math.floor(k + ((base - tMin + 1) * d) / (d + skew));
  };
  const decodeDigit = (cp: number) => {
    if (cp - 48 < 10) return cp - 22;
    if (cp - 65 < 26) return cp - 65;
    if (cp - 97 < 26) return cp - 97;
    return base;
  };

  const output: number[] = [];
  let basic = input.lastIndexOf('-');
  if (basic < 0) basic = 0;
  for (let j = 0; j < basic; j++) {
    const cp = input.charCodeAt(j);
    if (cp >= 0x80) return input;
    output.push(cp);
  }

  let n = initialN;
  let i = 0;
  let bias = initialBias;
  let index = basic > 0 ? basic + 1 : 0;

  while (index < input.length) {
    const oldi = i;
    let w = 1;
    for (let k = base; ; k += base) {
      if (index >= input.length) return input;
      const digit = decodeDigit(input.charCodeAt(index++));
      if (digit >= base) return input;
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    const out = output.length + 1;
    bias = adapt(i - oldi, out, oldi === 0);
    n += Math.floor(i / out);
    i %= out;
    output.splice(i++, 0, n);
  }

  return String.fromCodePoint(...output);
}

function decodeDomainFromPunycode(domain: string): { unicode: string; wasPunycode: boolean } {
  let wasPunycode = false;
  const decoded = domain
    .split('.')
    .map((label) => {
      if (label.toLowerCase().startsWith('xn--')) {
        wasPunycode = true;
        try {
          return decodePunycodeLabel(label.slice(4));
        } catch {
          return label;
        }
      }
      return label;
    })
    .join('.');
  return { unicode: decoded, wasPunycode };
}

const SAMPLES = [
  { label: 'Cyrillic "аpple.com"', value: 'https://аpple.com' },
  { label: 'Punycode "xn--pple-43d.com"', value: 'https://xn--pple-43d.com' },
  { label: 'Cyrillic "gооgle.com"', value: 'https://gооgle.com' },
  { label: 'Legitimate "apple.com"', value: 'https://apple.com' },
];

export const HomographDetector: React.FC = () => {
  const [input, setInput] = useState('https://аpple.com');

  const analysis = useMemo(() => {
    const cleanHost = input
      .trim()
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .split('?')[0]
      .split('#')[0];

    if (!cleanHost) return null;

    const { unicode, wasPunycode } = decodeDomainFromPunycode(cleanHost);
    let punycode = cleanHost;
    try {
      punycode = new URL(`https://${unicode}`).hostname;
    } catch {
      punycode = cleanHost;
    }

    const chars = Array.from(unicode);
    const confusables: Array<{ index: number; char: string; codePoint: string; script: string; looksLike: string }> = [];
    let hasLatin = false;
    let hasNonLatin = false;

    chars.forEach((ch, idx) => {
      const cp = ch.codePointAt(0) || 0;
      if ((cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122)) hasLatin = true;
      if (cp > 127) {
        hasNonLatin = true;
        const info = CONFUSABLES[ch] || {
          looksLike: 'Non-ASCII glyph',
          script: `Unicode U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
        };
        confusables.push({
          index: idx,
          char: ch,
          codePoint: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
          script: info.script,
          looksLike: info.looksLike,
        });
      }
    });

    const skeleton = chars
      .map((ch) => CONFUSABLES[ch]?.looksLike ?? ch)
      .join('');

    return {
      cleanHost,
      unicode,
      punycode,
      wasPunycode,
      chars,
      confusables,
      mixedScript: hasLatin && hasNonLatin,
      hasRisk: confusables.length > 0 || wasPunycode,
      skeleton,
    };
  }, [input]);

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
          htmlFor="homograph-input"
          right={input && <ClearAction onConfirmClear={() => setInput('')} />}
        >
          Domain or URL (supports Unicode and xn-- Punycode)
        </FieldLabel>
        <input
          id="homograph-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://xn--pple-43d.com or https://аpple.com"
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
        />
      </div>

      {analysis && (
        <div className="space-y-5">
          <InlineAlert
            tone={analysis.hasRisk ? 'danger' : 'safe'}
            title={
              analysis.hasRisk
                ? analysis.mixedScript
                  ? 'Mixed-script IDN homograph detected'
                  : 'Non-ASCII / Punycode domain detected'
                : 'Pure 7-bit ASCII domain'
            }
          >
            {analysis.hasRisk
              ? `Detected ${analysis.confusables.length} non-Latin character(s)${analysis.wasPunycode ? ' decoded from Punycode (xn--)' : ''}. Visual skeleton reads "${analysis.skeleton}".`
              : 'All characters fall inside standard ASCII range with no Unicode lookalike substitutions.'}
          </InlineAlert>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <MetricTile
              label="Confusable Count"
              value={analysis.confusables.length}
              tone={analysis.confusables.length > 0 ? 'danger' : 'safe'}
            />
            <MetricTile
              label="Mixed Scripts"
              value={analysis.mixedScript ? 'Yes' : 'No'}
              tone={analysis.mixedScript ? 'danger' : 'safe'}
            />
            <MetricTile
              label="Skeleton Match"
              value={analysis.skeleton}
              tone="accent"
            />
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-ink-3">Character Map</span>
              <div className="flex items-center gap-2">
                <CopyButton text={analysis.punycode} label="Copy Punycode" />
                <CopyButton text={analysis.unicode} label="Copy Unicode" />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 font-mono text-lg">
              {analysis.chars.map((ch, idx) => {
                const hit = analysis.confusables.find((c) => c.index === idx);
                return (
                  <span
                    key={idx}
                    title={hit ? `${hit.script} (${hit.codePoint}) mimics '${hit.looksLike}'` : `ASCII '${ch}'`}
                    className={`px-2 py-1 rounded border ${
                      hit
                        ? 'bg-danger-soft border-danger-border text-danger-ink font-semibold'
                        : 'bg-surface border-hairline text-ink'
                    }`}
                  >
                    {ch}
                  </span>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-hairline font-mono text-xs">
              <div>
                <span className="text-[10px] uppercase text-ink-muted block">Decoded Unicode</span>
                <span className="text-ink break-all">{analysis.unicode}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-ink-muted block">ASCII Punycode</span>
                <span className="text-accent-ink break-all">{analysis.punycode}</span>
              </div>
            </div>
          </div>

          {analysis.confusables.length > 0 && (
            <div className="rounded-md border border-hairline overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-raised text-ink-muted border-b border-hairline">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Index</th>
                    <th className="py-2.5 px-3 font-medium">Glyph</th>
                    <th className="py-2.5 px-3 font-medium">Code Point</th>
                    <th className="py-2.5 px-3 font-medium">Script</th>
                    <th className="py-2.5 px-3 font-medium">Mimics</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline bg-surface-inset font-mono">
                  {analysis.confusables.map((c) => (
                    <tr key={`${c.index}-${c.codePoint}`}>
                      <td className="py-2.5 px-3 text-ink-muted tabular-nums">{c.index}</td>
                      <td className="py-2.5 px-3 text-danger-ink font-semibold text-sm">{c.char}</td>
                      <td className="py-2.5 px-3 text-accent-ink">{c.codePoint}</td>
                      <td className="py-2.5 px-3 font-sans text-ink-2">{c.script}</td>
                      <td className="py-2.5 px-3 text-safe font-semibold">{c.looksLike}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

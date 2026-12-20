import React, { useState, useId } from 'react';
import { RefreshCw, Eye, EyeOff, AlertTriangle } from 'lucide-react';
import { analyzePassword } from '../../utils/analyzer';
import {
  ClearAction,
  CopyButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const PASSPHRASE_WORDS = [
  'amber', 'anchor', 'atlas', 'autumn', 'bamboo', 'beacon', 'binary', 'birch', 'boulder', 'bridge',
  'canyon', 'carbon', 'cedar', 'cipher', 'cobalt', 'compass', 'copper', 'coral', 'crater', 'crystal',
  'delta', 'drift', 'ember', 'falcon', 'fjord', 'flint', 'forest', 'fossil', 'frost', 'garnet',
  'glacier', 'granite', 'harbor', 'hazel', 'helix', 'horizon', 'index', 'indigo', 'island', 'jasper',
  'kernel', 'lantern', 'lattice', 'ledger', 'lichen', 'linden', 'lotus', 'magnet', 'maple', 'marble',
  'matrix', 'meadow', 'merit', 'mineral', 'mirror', 'monarch', 'monolith', 'nebula', 'nickel', 'nimbus',
  'north', 'oak', 'obsidian', 'ocean', 'onyx', 'orbit', 'osprey', 'packet', 'pebble', 'pencil',
  'photon', 'pillar', 'planet', 'plasma', 'pocket', 'polar', 'prism', 'pulse', 'quartz', 'quiver',
  'radar', 'raven', 'record', 'reef', 'relay', 'ridge', 'river', 'rocket', 'saddle', 'saffron',
  'sample', 'sector', 'shadow', 'signal', 'silver', 'slate', 'socket', 'sonar', 'spruce', 'static',
  'strata', 'summit', 'switch', 'symbol', 'syntax', 'table', 'tarmac', 'timber', 'token', 'topaz',
  'torch', 'tower', 'tunnel', 'umbra', 'valley', 'vector', 'velvet', 'verge', 'vessel', 'violet',
  'walnut', 'window', 'winter', 'wire', 'yarrow', 'zenith', 'zircon',
];

function secureRandomIndex(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

export const PasswordAnalyzer: React.FC = () => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [genMode, setGenMode] = useState<'random' | 'passphrase'>('random');
  const [genLength, setGenLength] = useState(20);
  const [wordCount, setWordCount] = useState(5);
  const [includeLower, setIncludeLower] = useState(true);
  const [includeUpper, setIncludeUpper] = useState(true);
  const [includeNumbers, setIncludeNumbers] = useState(true);
  const [includeSymbols, setIncludeSymbols] = useState(true);
  const [separator, setSeparator] = useState('-');
  const [genWarning, setGenWarning] = useState<string | null>(null);

  const passwordInputId = useId();
  const rangeId = useId();

  const analysis = analyzePassword(password);

  const toggleCharset = (
    setter: React.Dispatch<React.SetStateAction<boolean>>,
    current: boolean,
    activeCount: number
  ) => {
    if (current && activeCount <= 1) {
      setGenWarning('At least one character set must remain selected.');
      return;
    }
    setGenWarning(null);
    setter(!current);
  };

  const activeSetCount = [includeLower, includeUpper, includeNumbers, includeSymbols].filter(Boolean).length;

  const generate = () => {
    setGenWarning(null);
    if (genMode === 'passphrase') {
      const words: string[] = [];
      for (let i = 0; i < wordCount; i++) {
        words.push(PASSPHRASE_WORDS[secureRandomIndex(PASSPHRASE_WORDS.length)]);
      }
      setPassword(words.join(separator));
      return;
    }

    let pool = '';
    if (includeLower) pool += 'abcdefghjkmnpqrstuvwxyz';
    if (includeUpper) pool += 'ABCDEFGHJKMNPQRSTUVWXYZ';
    if (includeNumbers) pool += '23456789';
    if (includeSymbols) pool += '!@#$%^&*()_+-=[]{}|;:,.?';

    if (!pool) return;

    let out = '';
    for (let i = 0; i < genLength; i++) {
      out += pool[secureRandomIndex(pool.length)];
    }
    setPassword(out);
  };

  const barTone =
    analysis.score >= 75
      ? 'bg-safe'
      : analysis.score >= 50
      ? 'bg-warn'
      : 'bg-danger';

  const statusTone: 'safe' | 'warn' | 'danger' =
    analysis.score >= 75 ? 'safe' : analysis.score >= 50 ? 'warn' : 'danger';

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <FieldLabel
          htmlFor={passwordInputId}
          right={
            password && (
              <ClearAction
                onConfirmClear={() => setPassword('')}
                label="Clear input"
                title="Clear password from view?"
              />
            )
          }
        >
          Password or Passphrase (evaluated locally)
        </FieldLabel>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <input
              id={passwordInputId}
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              spellCheck={false}
              placeholder="Type or generate a credential to evaluate…"
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 pr-11 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded text-ink-muted hover:text-ink hover:bg-surface-raised transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <CopyButton text={password} label="Copy" size="md" className="min-h-[44px]" />
        </div>

        {/* Visual strength progress rail */}
        <div className="pt-1 space-y-1.5">
          <div className="h-1.5 w-full rounded-sm bg-surface-hover overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${password ? barTone : 'bg-transparent'}`}
              style={{ width: `${password ? Math.max(8, analysis.score) : 0}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
            <span>{password ? `${analysis.strength} (${analysis.score}/100)` : 'Awaiting input'}</span>
            <span>{password ? `${analysis.length} characters · ${analysis.entropyBits} bits` : 'Zero network transmission'}</span>
          </div>
        </div>
      </div>

      {password ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Strength"
              value={analysis.strength}
              tone={statusTone}
            />
            <MetricTile
              label="Est. Entropy"
              value={`${analysis.entropyBits} bits`}
              tone="accent"
              sublabel="Character-pool ceiling"
            />
            <MetricTile
              label="Offline Slow Hash"
              value={analysis.crackTimes.offlineSlow}
              sublabel="bcrypt / Argon2 model"
            />
            <MetricTile
              label="Offline Fast Hash"
              value={analysis.crackTimes.offlineFast}
              sublabel="10B guesses / sec GPU"
            />
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Lowercase (a–z)', ok: analysis.hasLower },
              { label: 'Uppercase (A–Z)', ok: analysis.hasUpper },
              { label: 'Digits (0–9)', ok: analysis.hasDigits },
              { label: 'Symbols (!@#)', ok: analysis.hasSymbols },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2 text-xs">
                <span className="text-ink-3">{item.label}</span>
                <StatusBadge tone={item.ok ? 'safe' : 'neutral'}>{item.ok ? 'Yes' : 'No'}</StatusBadge>
              </div>
            ))}
          </div>

          {(analysis.feedback.warning || analysis.feedback.suggestions.length > 0) && (
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
              {analysis.feedback.warning && (
                <div className="flex items-start gap-2 text-xs font-medium text-warn-ink">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-warn" />
                  <span>{analysis.feedback.warning}</span>
                </div>
              )}
              <ul className="list-disc pl-5 space-y-1 text-xs text-ink-3">
                {analysis.feedback.suggestions.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <InlineAlert tone="info">
          Analysis executes strictly in browser memory using <code className="font-mono text-accent-ink">zxcvbn</code> dictionary/pattern matching. Never paste live master passwords on shared machines.
        </InlineAlert>
      )}

      {/* CSPRNG Generator Panel */}
      <div className="rounded-md border border-hairline bg-surface-inset p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
          <div>
            <h3 className="text-xs font-mono uppercase tracking-wider text-ink font-semibold">
              CSPRNG Credential Generator
            </h3>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Unbiased rejection sampling via <code className="font-mono">crypto.getRandomValues()</code>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              ariaLabel="Generator mode"
              value={genMode}
              onChange={setGenMode}
              options={[
                { value: 'random', label: 'Random' },
                { value: 'passphrase', label: 'Passphrase' },
              ]}
            />
            <button
              type="button"
              onClick={generate}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-on-accent hover:bg-accent-hover transition-colors cursor-pointer min-h-[38px]"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Generate
            </button>
          </div>
        </div>

        {genWarning && <InlineAlert tone="warn">{genWarning}</InlineAlert>}

        {genMode === 'random' ? (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label htmlFor={rangeId} className="text-xs text-ink-2">
                Length: <span className="font-mono font-semibold text-accent-ink tabular-nums">{genLength}</span> characters
              </label>
              <input
                id={rangeId}
                type="range"
                min={8}
                max={64}
                value={genLength}
                onChange={(e) => setGenLength(Number(e.target.value))}
                className="w-full sm:w-64 accent-[var(--accent)] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              {[
                { label: 'Lowercase', checked: includeLower, toggle: () => toggleCharset(setIncludeLower, includeLower, activeSetCount) },
                { label: 'Uppercase', checked: includeUpper, toggle: () => toggleCharset(setIncludeUpper, includeUpper, activeSetCount) },
                { label: 'Numbers', checked: includeNumbers, toggle: () => toggleCharset(setIncludeNumbers, includeNumbers, activeSetCount) },
                { label: 'Symbols', checked: includeSymbols, toggle: () => toggleCharset(setIncludeSymbols, includeSymbols, activeSetCount) },
              ].map((opt) => (
                <label
                  key={opt.label}
                  className="flex items-center gap-2.5 rounded-md border border-hairline bg-surface px-3 py-2.5 cursor-pointer hover:border-strong transition-colors min-h-[40px]"
                >
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={opt.toggle}
                    className="accent-[var(--accent)] w-3.5 h-3.5 cursor-pointer"
                  />
                  <span className="text-ink-2">{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label htmlFor={rangeId} className="text-xs text-ink-2">
                Word count: <span className="font-mono font-semibold text-accent-ink tabular-nums">{wordCount}</span> words
              </label>
              <input
                id={rangeId}
                type="range"
                min={3}
                max={10}
                value={wordCount}
                onChange={(e) => setWordCount(Number(e.target.value))}
                className="w-full sm:w-64 accent-[var(--accent)] cursor-pointer"
              />
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-ink-3">Separator:</span>
              {[
                { label: 'Hyphen (-)', val: '-' },
                { label: 'Dot (.)', val: '.' },
                { label: 'Underscore (_)', val: '_' },
                { label: 'Space', val: ' ' },
              ].map((sep) => (
                <button
                  key={sep.label}
                  type="button"
                  onClick={() => setSeparator(sep.val)}
                  className={`px-2.5 py-1 rounded border text-xs font-mono cursor-pointer transition-colors ${
                    separator === sep.val
                      ? 'bg-surface-hover border-accent-border text-accent-ink'
                      : 'bg-surface border-hairline text-ink-muted hover:text-ink'
                  }`}
                >
                  {sep.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

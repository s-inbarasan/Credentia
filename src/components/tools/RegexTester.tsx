import React, { useState, useEffect, useRef } from 'react';
import { Play, Square } from 'lucide-react';
import {
  CopyButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

interface MatchEntry {
  match: string;
  index: number;
  groups: Array<string | null>;
}

const FLAG_OPTIONS = [
  { flag: 'g', label: 'Global (g)' },
  { flag: 'i', label: 'Ignore case (i)' },
  { flag: 'm', label: 'Multiline (m)' },
  { flag: 's', label: 'Dotall (s)' },
  { flag: 'u', label: 'Unicode (u)' },
];

const SAMPLE_PRESETS = [
  {
    label: 'Email Address',
    pattern: '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$',
    flags: 'i',
    input: 'auditor@example.com',
  },
  {
    label: 'Extract IPv4s',
    pattern: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b',
    flags: 'g',
    input: 'Allowed: 203.0.113.10 and 198.51.100.42; blocked: 192.0.2.88',
  },
  {
    label: 'SHA-256 Digest',
    pattern: '^[a-fA-F0-9]{64}$',
    flags: '',
    input: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  },
  {
    label: 'ReDoS Demo (Guarded)',
    pattern: '^([a-zA-Z0-9]+)*$',
    flags: '',
    input: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa!',
  },
];

const WORKER_TIMEOUT_MS = 500;
const MAX_MATCHES = 200;

function checkReDosRisk(pat: string): string | null {
  if (/\([^)]*[+*][^)]*\)\s*[+*{]/.test(pat)) {
    return 'Nested quantifiers detected (e.g. (a+)+). On non-matching input this can trigger exponential backtracking.';
  }
  if (/\(([^|)]+\|)+[^)]+\)\s*[+*]/.test(pat)) {
    return 'Repetition over alternation detected. Verify branches are mutually exclusive to avoid polynomial backtracking.';
  }
  return null;
}

const WORKER_SOURCE = `
self.onmessage = function(e) {
  const { pattern, flags, input, maxMatches } = e.data;
  try {
    const start = performance.now();
    const reg = new RegExp(pattern, flags);
    const matches = [];
    if (flags.includes('g')) {
      let m;
      while ((m = reg.exec(input)) !== null) {
        matches.push({ match: m[0], index: m.index, groups: m.slice(1).map((g) => g === undefined ? null : g) });
        if (m[0].length === 0) reg.lastIndex++;
        if (matches.length >= maxMatches) break;
      }
    } else {
      const m = reg.exec(input);
      if (m) {
        matches.push({ match: m[0], index: m.index, groups: m.slice(1).map((g) => g === undefined ? null : g) });
      }
    }
    const elapsedMs = Math.round((performance.now() - start) * 100) / 100;
    self.postMessage({ ok: true, matches, elapsedMs, truncated: matches.length >= maxMatches });
  } catch (err) {
    self.postMessage({ ok: false, error: err && err.message ? err.message : 'Invalid regular expression' });
  }
};
`;

export const RegexTester: React.FC = () => {
  const [pattern, setPattern] = useState('\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b');
  const [flags, setFlags] = useState('g');
  const [testString, setTestString] = useState('Allowed: 203.0.113.10 and 198.51.100.42; blocked: 192.0.2.88');
  const [matches, setMatches] = useState<MatchEntry[]>([]);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const timerRef = useRef<number | null>(null);
  const workerUrlRef = useRef<string | null>(null);

  const cleanupWorker = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupWorker();
      if (workerUrlRef.current) {
        URL.revokeObjectURL(workerUrlRef.current);
        workerUrlRef.current = null;
      }
    };
  }, []);

  const runEvaluation = (pat = pattern, fl = flags, input = testString) => {
    cleanupWorker();
    setError(null);
    setTimedOut(false);
    setTruncated(false);
    setElapsedMs(null);

    if (!pat) {
      setMatches([]);
      setIsRunning(false);
      return;
    }

    // Validate syntax immediately on main thread before spawning worker
    try {
      new RegExp(pat, fl);
    } catch (err) {
      setMatches([]);
      setIsRunning(false);
      setError(err instanceof Error ? err.message : 'Invalid regular expression');
      return;
    }

    setIsRunning(true);

    if (!workerUrlRef.current) {
      const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
      workerUrlRef.current = URL.createObjectURL(blob);
    }

    const worker = new Worker(workerUrlRef.current);
    workerRef.current = worker;

    timerRef.current = window.setTimeout(() => {
      cleanupWorker();
      setIsRunning(false);
      setTimedOut(true);
      setMatches([]);
    }, WORKER_TIMEOUT_MS);

    worker.onmessage = (ev) => {
      cleanupWorker();
      setIsRunning(false);
      const data = ev.data as
        | { ok: true; matches: MatchEntry[]; elapsedMs: number; truncated: boolean }
        | { ok: false; error: string };

      if (data.ok) {
        setMatches(data.matches);
        setElapsedMs(data.elapsedMs);
        setTruncated(data.truncated);
      } else if ('error' in data) {
        setMatches([]);
        setError(data.error);
      }
    };

    worker.onerror = () => {
      cleanupWorker();
      setIsRunning(false);
      setError('Isolated regex worker encountered a runtime error.');
    };

    worker.postMessage({ pattern: pat, flags: fl, input, maxMatches: MAX_MATCHES });
  };

  useEffect(() => {
    const debounce = window.setTimeout(() => {
      runEvaluation(pattern, flags, testString);
    }, 150);
    return () => window.clearTimeout(debounce);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pattern, flags, testString]);

  const toggleFlag = (flag: string) => {
    setFlags((prev) =>
      prev.includes(flag) ? prev.replace(flag, '') : prev + flag
    );
  };

  const redosWarning = checkReDosRisk(pattern);
  const matchListText = matches.map((m) => m.match).join('\n');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted mr-1">
          Presets:
        </span>
        {SAMPLE_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => {
              setPattern(preset.pattern);
              setFlags(preset.flags);
              setTestString(preset.input);
            }}
            className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised hover:border-strong px-2.5 py-1.5 text-xs text-ink-2 transition-colors cursor-pointer min-h-[34px]"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {redosWarning && (
        <InlineAlert tone="warn" title="Potential ReDoS Pattern">
          {redosWarning} Execution is sandboxed in a Web Worker with a {WORKER_TIMEOUT_MS}ms timeout.
        </InlineAlert>
      )}

      {timedOut && (
        <InlineAlert tone="danger" title="Execution aborted (timeout)">
          The regex worker exceeded {WORKER_TIMEOUT_MS}ms and was forcibly terminated to protect your browser from catastrophic backtracking. Simplify nested quantifiers or anchors.
        </InlineAlert>
      )}

      <div className="space-y-2">
        <FieldLabel htmlFor="regex-pattern-input">Regular Expression Pattern</FieldLabel>
        <div className="flex flex-col sm:flex-row gap-2 font-mono">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle text-xs">/</span>
            <input
              id="regex-pattern-input"
              type="text"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              spellCheck={false}
              placeholder="^[a-z0-9]+$"
              className="w-full rounded-md border border-hairline bg-surface-inset pl-7 pr-3 py-2.5 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
            />
          </div>
          <div className="relative sm:w-28">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle text-xs">/</span>
            <input
              type="text"
              aria-label="Regex flags"
              value={flags}
              onChange={(e) => setFlags(e.target.value.replace(/[^gimsuyd]/g, ''))}
              placeholder="gimsu"
              className="w-full rounded-md border border-hairline bg-surface-inset pl-7 pr-3 py-2.5 text-xs text-accent-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {FLAG_OPTIONS.map((opt) => {
            const active = flags.includes(opt.flag);
            return (
              <button
                key={opt.flag}
                type="button"
                aria-pressed={active}
                onClick={() => toggleFlag(opt.flag)}
                className={`rounded border px-2.5 py-1 text-[11px] font-mono transition-colors cursor-pointer min-h-[30px] ${
                  active
                    ? 'border-accent-border bg-accent-soft text-accent-ink'
                    : 'border-hairline bg-surface-inset text-ink-muted hover:text-ink-2'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <FieldLabel htmlFor="regex-target-input">Target String</FieldLabel>
        <textarea
          id="regex-target-input"
          value={testString}
          onChange={(e) => setTestString(e.target.value)}
          spellCheck={false}
          placeholder="Paste text to test against the regular expression…"
          className="w-full h-24 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => runEvaluation()}
          disabled={isRunning}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2 transition-colors cursor-pointer disabled:opacity-50 min-h-[38px]"
        >
          <Play className="w-3.5 h-3.5" />
          <span>{isRunning ? 'Evaluating…' : 'Re-run in Worker'}</span>
        </button>
        {isRunning && (
          <button
            type="button"
            onClick={() => {
              cleanupWorker();
              setIsRunning(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-danger-border bg-danger-soft text-danger-ink text-xs font-medium px-3 py-2 cursor-pointer min-h-[38px]"
          >
            <Square className="w-3.5 h-3.5" />
            <span>Stop</span>
          </button>
        )}
      </div>

      {error && <InlineAlert tone="danger" title="Syntax error">{error}</InlineAlert>}

      {!error && !timedOut && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile
              label="Matches"
              value={matches.length}
              sublabel={truncated ? `Capped at first ${MAX_MATCHES}` : flags.includes('g') ? 'Global mode' : 'First match only'}
              tone={matches.length > 0 ? 'safe' : 'default'}
            />
            <MetricTile
              label="Worker Time"
              value={elapsedMs !== null ? `${elapsedMs} ms` : '—'}
              sublabel={`${WORKER_TIMEOUT_MS}ms safety limit`}
              tone={elapsedMs !== null && elapsedMs > 100 ? 'warn' : 'accent'}
            />
            <MetricTile
              label="Static ReDoS Check"
              value={redosWarning ? 'Warning' : 'Clear'}
              sublabel={redosWarning ? 'Review quantifiers' : 'No nested quantifiers'}
              tone={redosWarning ? 'warn' : 'safe'}
            />
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
            <div className="px-4 py-2.5 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-2">Matched Segments</span>
              <CopyButton text={matchListText} label="Copy matches" disabled={matches.length === 0} />
            </div>

            {matches.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                No matches found for the current pattern and target string.
              </div>
            ) : (
              <div className="divide-y divide-hairline max-h-72 overflow-y-auto">
                {matches.map((m, idx) => (
                  <div key={`${m.index}-${idx}`} className="p-3.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge tone="info">#{idx + 1}</StatusBadge>
                        <span className="font-mono text-ink break-all select-all">{m.match || '"" (empty match)'}</span>
                      </div>
                      <span className="font-mono text-[11px] text-ink-muted">
                        index {m.index} · len {m.match.length}
                      </span>
                    </div>
                    {m.groups.length > 0 && (
                      <div className="flex flex-wrap gap-3 pl-1 pt-0.5 font-mono text-[11px] text-ink-3">
                        {m.groups.map((g, gIdx) => (
                          <span key={gIdx}>
                            ${gIdx + 1}: <span className="text-ink-2">{g === null ? 'undefined' : `"${g}"`}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

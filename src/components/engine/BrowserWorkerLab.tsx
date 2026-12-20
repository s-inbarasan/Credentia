import React, { useRef, useState } from 'react';
import { Cpu, Loader2, Play, Square } from 'lucide-react';
import { runBrowserWorkerTask, type BrowserWorkerHandle } from '../../utils/browserWorkerClient';
import type { BrowserTaskId } from '../../workers/browserTools.worker';
import { StatusBadge } from '../ui/WorkbenchUI';

const SAMPLE_INPUTS: Record<BrowserTaskId, string> = {
  sha256: 'credentia-zero-config-browser-native-proof',
  entropy:
    'The quick brown fox jumps over the lazy dog. 0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ !@#$%^&*()_+-=[]{}|;:,.<>?',
  yara_lint: `rule suspicious_macro_sample {
  strings:
    $a = "pw"
    $b = /powershell.*-enc/
  condition:
    any of them
}`,
};

const TASK_LABELS: Array<{ id: BrowserTaskId; label: string; desc: string }> = [
  { id: 'sha256', label: 'SHA-256 / SHA-512 Digest', desc: 'SubtleCrypto inside Web Worker' },
  { id: 'entropy', label: 'Shannon Entropy', desc: 'Byte-frequency scan off main thread' },
  { id: 'yara_lint', label: 'YARA Static Lint', desc: 'Rule syntax check (no native binary)' },
];

export const BrowserWorkerLab: React.FC = () => {
  const [taskId, setTaskId] = useState<BrowserTaskId>('sha256');
  const [input, setInput] = useState<string>(SAMPLE_INPUTS.sha256);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handleRef = useRef<BrowserWorkerHandle | null>(null);

  const selectTask = (next: BrowserTaskId) => {
    setTaskId(next);
    setInput(SAMPLE_INPUTS[next]);
    setResult(null);
    setError(null);
    setProgress(0);
    setStage('');
    setDurationMs(null);
  };

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    setProgress(5);
    setStage('starting worker');
    try {
      const handle = runBrowserWorkerTask(taskId, input, (pct, st) => {
        setProgress(pct);
        setStage(st);
      });
      handleRef.current = handle;
      const done = await handle.promise;
      setProgress(100);
      setStage('completed');
      setDurationMs(done.durationMs ?? null);
      setResult(done.result || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Worker task failed.');
    } finally {
      handleRef.current = null;
      setRunning(false);
    }
  };

  const handleCancel = () => {
    handleRef.current?.cancel();
  };

  return (
    <section className="rounded-lg border border-hairline bg-surface p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-safe-ink" />
          <h2 className="text-base font-semibold text-ink">Browser-Native Execution (Web Worker)</h2>
        </div>
        <StatusBadge tone="safe">No Local Engine Required</StatusBadge>
      </div>
      <p className="text-xs text-ink-3 leading-relaxed">
        These workloads run genuinely on your device inside a dedicated Web Worker off the main UI thread — with progress reporting, cancellation, and zero network requests. OS-dependent binaries (Nmap, Nuclei, YARA, Osintgram, etc.) never pretend to run here and always require the authenticated Local Engine.
      </p>

      <div className="flex flex-wrap gap-2">
        {TASK_LABELS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => selectTask(t.id)}
            className={`rounded-md border px-3 py-2 text-left text-xs cursor-pointer transition-colors min-h-[42px] ${
              taskId === t.id
                ? 'border-accent bg-accent/10 text-ink'
                : 'border-hairline bg-surface-inset text-ink-3 hover:text-ink'
            }`}
          >
            <div className="font-semibold">{t.label}</div>
            <div className="text-[10px] font-mono text-ink-muted">{t.desc}</div>
          </button>
        ))}
      </div>

      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        rows={4}
        aria-label="Browser worker input"
        className="w-full rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-ink focus:outline-none focus:border-strong"
      />

      <div className="flex flex-wrap items-center gap-3">
        {!running ? (
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={!input.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent text-xs font-semibold px-4 py-2 min-h-[38px] cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run in Web Worker</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex items-center gap-1.5 rounded-md border border-danger-border bg-danger-soft text-danger-ink text-xs font-semibold px-4 py-2 min-h-[38px] cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        )}

        {(running || progress > 0) && (
          <div className="flex-1 min-w-[180px] space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
              <span className="inline-flex items-center gap-1">
                {running && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{stage}</span>
              </span>
              <span>
                {progress}%{durationMs !== null ? ` · ${durationMs}ms` : ''}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface-inset overflow-hidden border border-hairline">
              <div
                className="h-full bg-accent transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-danger-border bg-danger-soft px-3.5 py-2 text-xs text-danger-ink">
          {error}
        </div>
      )}

      {result && (
        <pre className="rounded-md border border-hairline bg-surface-inset p-3.5 text-[11px] font-mono text-ink overflow-x-auto max-h-72">
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </section>
  );
};

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { spawn, type ChildProcess } from 'node:child_process';
import type {
  RunRecord,
  RunStatus,
  RunStreamEvent,
  StructuredFindingSummary,
  ToolAdapter,
} from './types.ts';
import { redactSecrets } from './security.ts';

const MAX_OUTPUT_CHARS = 256 * 1024;
const MAX_HISTORY_RECORDS = 100;
const DEFAULT_TIMEOUT_SEC = 120;
const MAX_TIMEOUT_SEC = 600;

interface ActiveProcess {
  record: RunRecord;
  child: ChildProcess;
  timer: ReturnType<typeof setTimeout>;
  stdoutFull: string;
  stderrFull: string;
}

export class EngineRunner {
  private readonly dataDir: string;
  private readonly workspaceRoot: string;
  private readonly historyPath: string;
  private readonly emitter = new EventEmitter();
  private readonly active = new Map<string, ActiveProcess>();
  private history: RunRecord[] = [];

  constructor(dataDir: string, workspaceRoot: string) {
    this.dataDir = dataDir;
    this.workspaceRoot = workspaceRoot;
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.historyPath = path.join(dataDir, 'history.json');
    this.emitter.setMaxListeners(100);
    this.loadHistory();
  }

  private loadHistory(): void {
    if (!fs.existsSync(this.historyPath)) return;
    try {
      const raw = fs.readFileSync(this.historyPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.history = parsed.slice(0, MAX_HISTORY_RECORDS) as RunRecord[];
      }
    } catch {
      this.history = [];
    }
  }

  private persistHistory(): void {
    try {
      const tmp = `${this.historyPath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.history.slice(0, MAX_HISTORY_RECORDS), null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
      fs.renameSync(tmp, this.historyPath);
    } catch {
      // Do not crash engine on history write failures
    }
  }

  private emitEvent(event: RunStreamEvent): void {
    this.emitter.emit(`run:${event.runId}`, event);
  }

  public activeCount(): number {
    return this.active.size;
  }

  public listRuns(toolId?: string): RunRecord[] {
    const combined = [
      ...Array.from(this.active.values()).map((a) => ({ ...a.record })),
      ...this.history,
    ];
    combined.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
    return toolId ? combined.filter((r) => r.toolId === toolId) : combined;
  }

  public getRun(runId: string): RunRecord | null {
    const active = this.active.get(runId);
    if (active) return { ...active.record };
    return this.history.find((r) => r.runId === runId) || null;
  }

  public subscribe(runId: string, listener: (evt: RunStreamEvent) => void): () => void {
    const channel = `run:${runId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }

  public startRun(opts: {
    adapter: ToolAdapter;
    binaryPath: string;
    actionId: string;
    args: string[];
    commandPreview: string;
    targetScope: string | null;
    authorizationConfirmed: boolean;
    timeoutSec?: number;
  }): RunRecord {
    const runId = crypto.randomUUID();
    const timeoutSec = Math.min(MAX_TIMEOUT_SEC, Math.max(5, opts.timeoutSec || DEFAULT_TIMEOUT_SEC));
    const startedAt = new Date().toISOString();

    const record: RunRecord = {
      runId,
      toolId: opts.adapter.id,
      toolName: opts.adapter.name,
      actionId: opts.actionId,
      commandPreview: redactSecrets(opts.commandPreview),
      args: opts.args.map((a) => redactSecrets(a)),
      status: 'running',
      exitCode: null,
      signal: null,
      startedAt,
      endedAt: null,
      durationMs: null,
      targetScope: opts.targetScope,
      authorizationConfirmed: opts.authorizationConfirmed,
      stdoutTail: '',
      stderrTail: '',
      truncated: false,
      progressPct: 5,
      progressStage: 'starting',
      summary: null,
      errorMessage: null,
    };

    const child = spawn(opts.binaryPath, opts.args, {
      cwd: this.workspaceRoot,
      shell: false, // STRICT: never invoke a shell
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    const finalize = (status: RunStatus, exitCode: number | null, signal: string | null, errorMessage: string | null) => {
      const entry = this.active.get(runId);
      if (!entry) return;
      clearTimeout(entry.timer);
      this.active.delete(runId);

      const endedAt = new Date().toISOString();
      const durationMs = Math.max(0, Date.parse(endedAt) - Date.parse(entry.record.startedAt));

      let summary: StructuredFindingSummary | null = null;
      if (opts.adapter.parseOutput) {
        try {
          summary = opts.adapter.parseOutput(opts.actionId, entry.stdoutFull, entry.stderrFull);
        } catch {
          summary = null;
        }
      }

      const finalRecord: RunRecord = {
        ...entry.record,
        status,
        exitCode,
        signal,
        endedAt,
        durationMs,
        progressPct: 100,
        progressStage: status,
        summary,
        errorMessage: errorMessage ? redactSecrets(errorMessage) : null,
      };

      this.history = [finalRecord, ...this.history].slice(0, MAX_HISTORY_RECORDS);
      this.persistHistory();

      this.emitEvent({
        type: 'done',
        runId,
        status,
        exitCode,
        summary,
        errorMessage: finalRecord.errorMessage,
        record: finalRecord,
        ts: endedAt,
      });
    };

    const appendOutput = (stream: 'stdout' | 'stderr', chunkBuf: Buffer) => {
      const entry = this.active.get(runId);
      if (!entry) return;
      const safeChunk = redactSecrets(chunkBuf.toString('utf8'));

      if (stream === 'stdout') {
        entry.stdoutFull += safeChunk;
        if (entry.stdoutFull.length > MAX_OUTPUT_CHARS) {
          entry.stdoutFull = entry.stdoutFull.slice(-MAX_OUTPUT_CHARS);
          entry.record.truncated = true;
        }
        entry.record.stdoutTail = entry.stdoutFull;
      } else {
        entry.stderrFull += safeChunk;
        if (entry.stderrFull.length > MAX_OUTPUT_CHARS) {
          entry.stderrFull = entry.stderrFull.slice(-MAX_OUTPUT_CHARS);
          entry.record.truncated = true;
        }
        entry.record.stderrTail = entry.stderrFull;
      }

      if (entry.record.progressPct < 85) {
        entry.record.progressPct = Math.min(85, entry.record.progressPct + 5);
        entry.record.progressStage = 'streaming';
      }

      this.emitEvent({
        type: stream,
        runId,
        chunk: safeChunk,
        progressPct: entry.record.progressPct,
        progressStage: entry.record.progressStage,
        ts: new Date().toISOString(),
      });
    };

    const timer = setTimeout(() => {
      const entry = this.active.get(runId);
      if (!entry) return;
      try {
        entry.child.kill('SIGTERM');
      } catch {
        // Ignore kill error
      }
      setTimeout(() => {
        try {
          if (this.active.has(runId)) entry.child.kill('SIGKILL');
        } catch {
          // Ignore
        }
      }, 2000).unref();
      finalize('timed_out', null, 'SIGTERM', `Execution exceeded ${timeoutSec}s timeout and was terminated.`);
    }, timeoutSec * 1000);
    timer.unref();

    this.active.set(runId, { record, child, timer, stdoutFull: '', stderrFull: '' });

    child.stdout?.on('data', (chunk: Buffer) => appendOutput('stdout', chunk));
    child.stderr?.on('data', (chunk: Buffer) => appendOutput('stderr', chunk));

    child.on('error', (err) => {
      finalize('failed', null, null, err.message);
    });

    child.on('close', (code, signal) => {
      if (!this.active.has(runId)) return; // Already cancelled or timed out
      if (code === 0) {
        finalize('completed', code, signal, null);
      } else {
        finalize('failed', code, signal, `Process exited with code ${code ?? 'null'}${signal ? ` (${signal})` : ''}.`);
      }
    });

    return { ...record };
  }

  public cancelRun(runId: string): { ok: boolean; record: RunRecord | null } {
    const entry = this.active.get(runId);
    if (!entry) {
      return { ok: false, record: this.getRun(runId) };
    }

    clearTimeout(entry.timer);
    try {
      entry.child.kill('SIGTERM');
    } catch {
      // Ignore
    }
    const childRef = entry.child;
    setTimeout(() => {
      try {
        childRef.kill('SIGKILL');
      } catch {
        // Ignore
      }
    }, 1500).unref();

    const endedAt = new Date().toISOString();
    const finalRecord: RunRecord = {
      ...entry.record,
      status: 'cancelled',
      signal: 'SIGTERM',
      progressPct: 100,
      progressStage: 'cancelled',
      endedAt,
      durationMs: Math.max(0, Date.parse(endedAt) - Date.parse(entry.record.startedAt)),
      errorMessage: 'Cancelled by user.',
    };
    this.active.delete(runId);
    this.history = [finalRecord, ...this.history].slice(0, MAX_HISTORY_RECORDS);
    this.persistHistory();

    this.emitEvent({
      type: 'done',
      runId,
      status: 'cancelled',
      exitCode: null,
      errorMessage: finalRecord.errorMessage,
      record: finalRecord,
      ts: endedAt,
    });

    return { ok: true, record: finalRecord };
  }

  public shutdownAll(): void {
    for (const runId of Array.from(this.active.keys())) {
      this.cancelRun(runId);
    }
  }
}

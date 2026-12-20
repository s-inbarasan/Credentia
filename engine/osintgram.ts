import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redactSecrets } from './security.ts';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const OSINTGRAM_REPO_URL = 'https://github.com/Datalux/Osintgram.git';
export const OSINTGRAM_BASE_PACKAGES = ['hikerapi==1.8.1', 'instagrapi>=2.0', 'geopy>=2.0.0', 'httpx>=0.27'];
export const DEFAULT_OSINTGRAM_BRIDGE = path.join(MODULE_DIR, 'osintgram_bridge.py');

export type OsintgramRunStatus = 'running' | 'completed' | 'cancelled' | 'failed';

export interface OsintgramRunEvent {
  type: string;
  ts: string;
  [key: string]: unknown;
}

export interface OsintgramRunRecord {
  runId: string;
  status: OsintgramRunStatus;
  target: string | null;
  backend: string | null;
  startedAt: string;
  finishedAt: string | null;
  apiCallsTotal: number;
  cacheHitsTotal: number;
  commandCount: number;
  completedCommands: number;
  errorMessage: string | null;
  result: Record<string, unknown> | null;
  dossier: Record<string, unknown> | null;
  events: OsintgramRunEvent[];
}

export interface OsintgramManagerOptions {
  dataDir: string;
  repoDir?: string;
  bridgePath?: string;
  pythonBinary?: string;
}

interface ActiveOsintRun {
  child: ChildProcess;
  cancelFile: string;
  record: OsintgramRunRecord;
  listeners: Set<(evt: OsintgramRunEvent) => void>;
  killTimer: NodeJS.Timeout | null;
}

function getSystemPython(override?: string): string | null {
  if (override) return override;
  const candidates = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  for (const bin of candidates) {
    const res = spawnSync(bin, ['--version'], { encoding: 'utf8', shell: false, timeout: 5000 });
    if (res.status === 0 && /Python\s+3\.(\d+)/.test(`${res.stdout}${res.stderr}`)) {
      return bin;
    }
  }
  return null;
}

function parsePythonVersion(bin: string | null): string | null {
  if (!bin) return null;
  const res = spawnSync(bin, ['--version'], { encoding: 'utf8', shell: false, timeout: 5000 });
  if (res.status !== 0) return null;
  const match = /Python\s+([0-9.]+)/.exec(`${res.stdout}${res.stderr}`);
  return match ? match[1] : null;
}

function isPython310Plus(version: string | null): boolean {
  if (!version) return false;
  const parts = version.split('.').map((n) => Number(n));
  return parts[0] > 3 || (parts[0] === 3 && (parts[1] || 0) >= 10);
}

function checkVenvPackages(pythonExe: string): { hikerapi: boolean; instagrapi: boolean; geopy: boolean; httpx: boolean } {
  const script =
    'import importlib.util, json; print(json.dumps({m: importlib.util.find_spec(m) is not None for m in ["hikerapi","instagrapi","geopy","httpx"]}))';
  const res = spawnSync(pythonExe, ['-c', script], { encoding: 'utf8', shell: false, timeout: 8000 });
  if (res.status !== 0) {
    return { hikerapi: false, instagrapi: false, geopy: false, httpx: false };
  }
  try {
    return JSON.parse(res.stdout.trim()) as {
      hikerapi: boolean;
      instagrapi: boolean;
      geopy: boolean;
      httpx: boolean;
    };
  } catch {
    return { hikerapi: false, instagrapi: false, geopy: false, httpx: false };
  }
}

export class OsintgramManager {
  private readonly baseDir: string;
  private readonly repoDir: string;
  private readonly venvDir: string;
  private readonly bridgePath: string;
  private readonly pythonOverride?: string;
  private readonly runs: Map<string, OsintgramRunRecord> = new Map();
  private readonly active: Map<string, ActiveOsintRun> = new Map();

  constructor(options: OsintgramManagerOptions) {
    this.baseDir = path.join(path.resolve(options.dataDir), 'osintgram');
    this.repoDir = options.repoDir ? path.resolve(options.repoDir) : path.join(this.baseDir, 'repo');
    this.venvDir = path.join(this.baseDir, 'venv');
    this.bridgePath = options.bridgePath ? path.resolve(options.bridgePath) : DEFAULT_OSINTGRAM_BRIDGE;
    this.pythonOverride = options.pythonBinary;
    fs.mkdirSync(this.baseDir, { recursive: true, mode: 0o700 });
  }

  private getVenvPythonPath(): string {
    return process.platform === 'win32'
      ? path.join(this.venvDir, 'Scripts', 'python.exe')
      : path.join(this.venvDir, 'bin', 'python');
  }

  private resolveBridgePython(): string | null {
    const venvPy = this.getVenvPythonPath();
    if (fs.existsSync(venvPy)) return venvPy;
    return getSystemPython(this.pythonOverride);
  }

  getStatus() {
    const systemPython = getSystemPython(this.pythonOverride);
    const pythonVersion = parsePythonVersion(systemPython);
    const venvPython = this.getVenvPythonPath();
    const venvExists = fs.existsSync(venvPython);
    const repoInstalled = fs.existsSync(path.join(this.repoDir, 'src', 'osint_service.py'));
    const gitCheck = spawnSync('git', ['--version'], { encoding: 'utf8', shell: false, timeout: 4000 });
    const gitAvailable = gitCheck.status === 0;
    const packages = venvExists
      ? checkVenvPackages(venvPython)
      : systemPython
        ? checkVenvPackages(systemPython)
        : { hikerapi: false, instagrapi: false, geopy: false, httpx: false };

    const depsReady = packages.hikerapi && packages.geopy && packages.httpx;
    const credentials = repoInstalled ? this.callBridgeSync('token_status', {}) : null;

    return {
      ok: true,
      supported: process.platform === 'linux' || process.platform === 'darwin' || process.platform === 'win32',
      platform: process.platform,
      mode: 'base',
      ollamaRequired: false,
      license: 'GPL-3.0',
      upstreamRepo: OSINTGRAM_REPO_URL,
      dataDir: this.baseDir,
      repoDir: this.repoDir,
      venvDir: this.venvDir,
      pythonAvailable: Boolean(systemPython),
      pythonVersion,
      pythonCompatible: isPython310Plus(pythonVersion),
      gitAvailable,
      repoInstalled,
      venvExists,
      packages,
      depsReady,
      ready: repoInstalled && depsReady,
      credentials: credentials && credentials.ok ? credentials : null,
      instagrapiLoginCommand: venvExists
        ? `"${venvPython}" "${path.join(this.repoDir, 'scripts', 'instagrapi_login.py')}"`
        : 'python scripts/instagrapi_login.py',
    };
  }

  async installBaseMode(): Promise<{ ok: boolean; steps: string[]; error?: string; status: ReturnType<OsintgramManager['getStatus']> }> {
    const steps: string[] = [];
    const sysPy = getSystemPython(this.pythonOverride);
    const pyVer = parsePythonVersion(sysPy);
    if (!sysPy || !isPython310Plus(pyVer)) {
      return {
        ok: false,
        steps,
        error: `Python 3.10+ is required locally (detected: ${pyVer || 'not found'}).`,
        status: this.getStatus(),
      };
    }

    try {
      // 1. Clone upstream Datalux/Osintgram cleanly without modifying source
      if (!fs.existsSync(path.join(this.repoDir, 'src', 'osint_service.py'))) {
        const gitRes = spawnSync('git', ['--version'], { shell: false, timeout: 4000 });
        if (gitRes.status !== 0) {
          return { ok: false, steps, error: 'git is required to clone Datalux/Osintgram.', status: this.getStatus() };
        }
        fs.mkdirSync(path.dirname(this.repoDir), { recursive: true, mode: 0o700 });
        await this.execChecked('git', ['clone', '--depth', '1', OSINTGRAM_REPO_URL, this.repoDir], 120_000);
        steps.push('Cloned unmodified Datalux/Osintgram (GPL-3.0)');
      } else {
        steps.push('Upstream Datalux/Osintgram repository already present');
      }

      // 2. Create isolated Python virtual environment
      const venvPy = this.getVenvPythonPath();
      if (!fs.existsSync(venvPy)) {
        await this.execChecked(sysPy, ['-m', 'venv', this.venvDir], 90_000);
        steps.push('Created isolated Python virtual environment');
      } else {
        steps.push('Isolated Python virtual environment already present');
      }

      // 3. Install Base-mode packages only (NO Ollama/LLM dependencies)
      await this.execChecked(venvPy, ['-m', 'pip', 'install', '--upgrade', 'pip'], 90_000);
      await this.execChecked(venvPy, ['-m', 'pip', 'install', '--upgrade', ...OSINTGRAM_BASE_PACKAGES], 240_000);
      steps.push(`Installed Base-mode dependencies (${OSINTGRAM_BASE_PACKAGES.join(', ')}) — Ollama not installed`);

      return { ok: true, steps, status: this.getStatus() };
    } catch (err) {
      return {
        ok: false,
        steps,
        error: redactSecrets(err instanceof Error ? err.message : 'Installation failed.'),
        status: this.getStatus(),
      };
    }
  }

  private execChecked(cmd: string, args: string[], timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      let stderr = '';
      let stdout = '';
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error(`Timed out running ${cmd} ${args[0] || ''}`));
      }, timeoutMs);

      child.stdout.on('data', (chunk: Buffer) => {
        stdout = (stdout + chunk.toString('utf8')).slice(-16_000);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString('utf8')).slice(-16_000);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(stdout);
        else reject(new Error(`${cmd} exited with code ${code}: ${redactSecrets(stderr || stdout).slice(-600)}`));
      });
    });
  }

  callBridgeSync(action: string, payload: Record<string, unknown>): Record<string, unknown> {
    const py = this.resolveBridgePython();
    if (!py) return { ok: false, error: 'Python 3.10+ not found on this machine.' };
    if (!fs.existsSync(path.join(this.repoDir, 'src', 'osint_service.py'))) {
      return { ok: false, error: 'Osintgram repository is not installed yet. Click Install Base Mode first.' };
    }
    const res = spawnSync(
      py,
      [this.bridgePath, '--repo-dir', this.repoDir, '--data-dir', this.baseDir, '--action', action],
      {
        input: JSON.stringify(payload),
        encoding: 'utf8',
        shell: false,
        timeout: 30_000,
        maxBuffer: 8 * 1024 * 1024,
      }
    );
    const out = (res.stdout || '').trim();
    if (!out) {
      return {
        ok: false,
        error: redactSecrets((res.stderr || res.error?.message || `Bridge exited with code ${res.status}`).slice(0, 600)),
      };
    }
    const lastLine = out.split(/\r?\n/).filter(Boolean).pop() || '{}';
    try {
      return JSON.parse(lastLine) as Record<string, unknown>;
    } catch {
      return { ok: false, error: 'Invalid JSON returned by Osintgram bridge.' };
    }
  }

  startRun(payload: {
    target?: string;
    backend?: 'hikerapi' | 'instagrapi' | null;
    calls: Array<{ name: string; args?: Record<string, unknown> }>;
    maxCalls?: number | null;
    cacheTtlSeconds?: number;
    saveDossier?: boolean;
    authorizationConfirmed: boolean;
  }): OsintgramRunRecord {
    const py = this.resolveBridgePython();
    if (!py) throw new Error('Python 3.10+ not found on this machine.');
    if (!fs.existsSync(path.join(this.repoDir, 'src', 'osint_service.py'))) {
      throw new Error('Osintgram is not installed yet. Install Base Mode first.');
    }
    if (payload.authorizationConfirmed !== true) {
      throw new Error('Explicit confirmation for authorized public-information research is required.');
    }

    const runId = `og-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const cancelDir = path.join(this.baseDir, 'tmp');
    fs.mkdirSync(cancelDir, { recursive: true, mode: 0o700 });
    const cancelFile = path.join(cancelDir, `${runId}.cancel`);

    const record: OsintgramRunRecord = {
      runId,
      status: 'running',
      target: payload.target?.trim().replace(/^@/, '') || null,
      backend: payload.backend || null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      apiCallsTotal: 0,
      cacheHitsTotal: 0,
      commandCount: payload.calls.length,
      completedCommands: 0,
      errorMessage: null,
      result: null,
      dossier: null,
      events: [],
    };
    this.runs.set(runId, record);

    const child = spawn(
      py,
      [this.bridgePath, '--repo-dir', this.repoDir, '--data-dir', this.baseDir, '--action', 'run'],
      { shell: false, stdio: ['pipe', 'pipe', 'pipe'] }
    );

    const activeEntry: ActiveOsintRun = {
      child,
      cancelFile,
      record,
      listeners: new Set(),
      killTimer: null,
    };
    this.active.set(runId, activeEntry);

    const emitEvent = (raw: Record<string, unknown>) => {
      const evt: OsintgramRunEvent = {
        ...raw,
        type: String(raw.type || 'log'),
        ts: new Date().toISOString(),
      };
      if (record.events.length < 400) record.events.push(evt);
      for (const listener of activeEntry.listeners) {
        try {
          listener(evt);
        } catch {
          // ignore broken subscriber
        }
      }
    };

    let stdoutBuf = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as Record<string, unknown>;
          if (parsed.type === 'started') {
            record.backend = (parsed.backend as string) || record.backend;
            record.target = (parsed.target as string) || record.target;
          } else if (parsed.type === 'api_call') {
            record.apiCallsTotal = Number(parsed.callCount ?? record.apiCallsTotal);
            record.cacheHitsTotal = Number(parsed.cacheHits ?? record.cacheHitsTotal);
          } else if (parsed.type === 'command_done') {
            record.completedCommands += 1;
          } else if (parsed.type === 'done') {
            record.status = 'completed';
            record.result = (parsed.run as Record<string, unknown>) || null;
            record.dossier = (parsed.dossier as Record<string, unknown>) || null;
            if (record.result) {
              record.apiCallsTotal = Number(record.result.api_calls_total ?? record.apiCallsTotal);
              record.cacheHitsTotal = Number(record.result.cache_hits_total ?? record.cacheHitsTotal);
            }
          } else if (parsed.type === 'cancelled') {
            record.status = 'cancelled';
            record.errorMessage = String(parsed.error || 'Cancelled by user.');
          } else if (parsed.type === 'error') {
            record.status = 'failed';
            record.errorMessage = redactSecrets(String(parsed.error || 'Execution error.'));
          }
          emitEvent(parsed);
        } catch {
          emitEvent({ type: 'stderr', message: redactSecrets(line).slice(0, 400) });
        }
      }
    });

    let stderrText = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderrText = (stderrText + chunk.toString('utf8')).slice(-4000);
    });

    child.on('error', (err) => {
      record.status = 'failed';
      record.errorMessage = redactSecrets(err.message);
      record.finishedAt = new Date().toISOString();
      this.cleanupRun(runId, activeEntry);
      emitEvent({ type: 'stream_end', status: record.status, error: record.errorMessage, record });
    });

    child.on('close', (code) => {
      if (record.status === 'running') {
        if (code === 130) {
          record.status = 'cancelled';
          record.errorMessage = 'Execution cancelled by user.';
        } else if (code !== 0) {
          record.status = 'failed';
          record.errorMessage = redactSecrets(stderrText.trim() || `Osintgram bridge exited with code ${code}.`).slice(0, 600);
        } else {
          record.status = 'completed';
        }
      }
      record.finishedAt = new Date().toISOString();
      this.cleanupRun(runId, activeEntry);
      emitEvent({ type: 'stream_end', status: record.status, error: record.errorMessage, record });
    });

    child.stdin.write(JSON.stringify({ ...payload, cancelFile }));
    child.stdin.end();

    return record;
  }

  private cleanupRun(runId: string, activeEntry: ActiveOsintRun) {
    if (activeEntry.killTimer) {
      clearTimeout(activeEntry.killTimer);
      activeEntry.killTimer = null;
    }
    try {
      if (fs.existsSync(activeEntry.cancelFile)) fs.unlinkSync(activeEntry.cancelFile);
    } catch {
      // ignore
    }
    this.active.delete(runId);
  }

  cancelRun(runId: string): { ok: boolean; cancelled: boolean; record: OsintgramRunRecord | null } {
    const record = this.runs.get(runId) || null;
    const activeEntry = this.active.get(runId);
    if (!record) return { ok: false, cancelled: false, record: null };
    if (!activeEntry) return { ok: true, cancelled: record.status === 'cancelled', record };

    try {
      fs.writeFileSync(activeEntry.cancelFile, '1', { mode: 0o600 });
    } catch {
      // fall through to signal
    }
    record.status = 'cancelled';
    record.errorMessage = 'Cancellation requested by user.';

    // Grace period lets Python stop cleanly via _CountingApiProxy.cancelled before SIGTERM
    activeEntry.killTimer = setTimeout(() => {
      try {
        activeEntry.child.kill('SIGTERM');
      } catch {
        // already exited
      }
      setTimeout(() => {
        try {
          if (!activeEntry.child.killed) activeEntry.child.kill('SIGKILL');
        } catch {
          // already exited
        }
      }, 2000).unref();
    }, 1500);
    activeEntry.killTimer.unref();

    return { ok: true, cancelled: true, record };
  }

  getRun(runId: string): OsintgramRunRecord | null {
    return this.runs.get(runId) || null;
  }

  listRuns(): OsintgramRunRecord[] {
    return Array.from(this.runs.values()).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  subscribe(runId: string, listener: (evt: OsintgramRunEvent) => void): () => void {
    const activeEntry = this.active.get(runId);
    if (!activeEntry) return () => {};
    activeEntry.listeners.add(listener);
    return () => {
      activeEntry.listeners.delete(listener);
    };
  }

  shutdownAll() {
    for (const runId of Array.from(this.active.keys())) {
      this.cancelRun(runId);
    }
  }
}

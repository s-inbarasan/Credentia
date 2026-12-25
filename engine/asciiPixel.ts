import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ASCII_PIXEL_REPO_URL = 'https://github.com/avishek-coding/Ascii-Pixel.git';
export const ASCII_PIXEL_PACKAGES = ['opencv-python-headless', 'numpy', 'pillow', 'pygame'];
export const DEFAULT_ASCII_PIXEL_BRIDGE = path.join(MODULE_DIR, 'ascii_pixel_bridge.py');

export interface AsciiPixelStatus {
  pythonFound: boolean;
  pythonBinary: string | null;
  pythonVersion: string | null;
  ffmpegFound: boolean;
  repoInstalled: boolean;
  repoDir: string;
  venvInstalled: boolean;
  packages: {
    cv2: boolean;
    numpy: boolean;
    pillow: boolean;
    pygame: boolean;
  };
  ready: boolean;
  entryPoints: string[];
  readmeNote: string;
}

export interface AsciiPixelRenderOptions {
  inputBase64: string;
  inputExt: string;
  format: 'mp4' | 'gif' | 'png';
  mode: 'rgb' | 'mono';
  cols?: number;
  charset?: string;
  fgColor?: string;
  bgColor?: string;
  contrast?: number;
  brightness?: number;
  fps?: number;
  cellWidth?: number;
  preserveAudio?: boolean;
}

interface ActiveAsciiJob {
  child: ChildProcess;
  cancelFile: string;
  workDir: string;
}

function findPython(): string | null {
  const candidates = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  for (const bin of candidates) {
    const res = spawnSync(bin, ['--version'], { encoding: 'utf8', shell: false, timeout: 4000 });
    if (res.status === 0 && /Python\s+3\.(\d+)/.test(`${res.stdout}${res.stderr}`)) {
      return bin;
    }
  }
  return null;
}

function getPythonVersion(bin: string | null): string | null {
  if (!bin) return null;
  const res = spawnSync(bin, ['--version'], { encoding: 'utf8', shell: false, timeout: 4000 });
  if (res.status !== 0) return null;
  const m = /Python\s+([0-9.]+)/.exec(`${res.stdout}${res.stderr}`);
  return m ? m[1] : null;
}

function hasFfmpeg(): boolean {
  const res = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', shell: false, timeout: 4000 });
  return res.status === 0;
}

function checkVenvPackages(pythonExe: string) {
  const script =
    'import importlib.util, json; print(json.dumps({m: importlib.util.find_spec(m) is not None for m in ["cv2","numpy","PIL","pygame"]}))';
  const res = spawnSync(pythonExe, ['-c', script], { encoding: 'utf8', shell: false, timeout: 8000 });
  if (res.status !== 0) return { cv2: false, numpy: false, pillow: false, pygame: false };
  try {
    const parsed = JSON.parse(res.stdout.trim()) as { cv2?: boolean; numpy?: boolean; PIL?: boolean; pygame?: boolean };
    return {
      cv2: Boolean(parsed.cv2),
      numpy: Boolean(parsed.numpy),
      pillow: Boolean(parsed.PIL),
      pygame: Boolean(parsed.pygame),
    };
  } catch {
    return { cv2: false, numpy: false, pillow: false, pygame: false };
  }
}

export class AsciiPixelManager {
  private readonly baseDir: string;
  private readonly repoDir: string;
  private readonly venvDir: string;
  private readonly outDir: string;
  private readonly active: Map<string, ActiveAsciiJob> = new Map();

  constructor(dataDir: string) {
    this.baseDir = path.join(path.resolve(dataDir), 'ascii-pixel');
    this.repoDir = path.join(this.baseDir, 'repo');
    this.venvDir = path.join(this.baseDir, 'venv');
    this.outDir = path.join(this.baseDir, 'outputs');
    fs.mkdirSync(this.baseDir, { recursive: true, mode: 0o700 });
    fs.mkdirSync(this.outDir, { recursive: true, mode: 0o700 });
  }

  private getVenvPython(): string {
    return process.platform === 'win32'
      ? path.join(this.venvDir, 'Scripts', 'python.exe')
      : path.join(this.venvDir, 'bin', 'python');
  }

  getStatus(): AsciiPixelStatus {
    const pythonBinary = findPython();
    const pythonVersion = getPythonVersion(pythonBinary);
    const venvPy = this.getVenvPython();
    const venvInstalled = fs.existsSync(venvPy);
    const repoInstalled = fs.existsSync(path.join(this.repoDir, 'colour_eye.py'));
    const packages = venvInstalled ? checkVenvPackages(venvPy) : { cv2: false, numpy: false, pillow: false, pygame: false };
    const entryPoints: string[] = [];
    if (fs.existsSync(path.join(this.repoDir, 'eye.py'))) entryPoints.push('eye.py');
    if (fs.existsSync(path.join(this.repoDir, 'colour_eye.py'))) entryPoints.push('colour_eye.py');
    if (fs.existsSync(path.join(this.repoDir, 'eye.mp4'))) entryPoints.push('eye.mp4');

    return {
      pythonFound: Boolean(pythonBinary),
      pythonBinary,
      pythonVersion,
      ffmpegFound: hasFfmpeg(),
      repoInstalled,
      repoDir: this.repoDir,
      venvInstalled,
      packages,
      ready: venvInstalled && packages.cv2 && packages.numpy && packages.pillow,
      entryPoints: entryPoints.length > 0 ? entryPoints : ['eye.py', 'colour_eye.py', 'eye.mp4'],
      readmeNote: 'Upstream README.md references `ascii_video.py`, which does not exist; Credentia executes the real `eye.py` (mono) & `colour_eye.py` (RGB) algorithms.',
    };
  }

  async install(): Promise<{ ok: boolean; status: AsciiPixelStatus; logs: string[]; error?: string }> {
    const logs: string[] = [];
    const py = findPython();
    if (!py) {
      return { ok: false, status: this.getStatus(), logs, error: 'Python 3 is required. Install Python 3.10+ on this machine first.' };
    }

    // 1. Clone unmodified upstream repo
    if (!fs.existsSync(path.join(this.repoDir, 'colour_eye.py'))) {
      logs.push(`Cloning ${ASCII_PIXEL_REPO_URL}…`);
      const clone = spawnSync('git', ['clone', '--depth', '1', ASCII_PIXEL_REPO_URL, this.repoDir], {
        encoding: 'utf8',
        shell: false,
        timeout: 60_000,
      });
      if (clone.status !== 0) {
        return {
          ok: false,
          status: this.getStatus(),
          logs,
          error: `git clone failed: ${(clone.stderr || clone.stdout || '').slice(0, 300)}`,
        };
      }
      logs.push('Upstream Ascii-Pixel repository cloned cleanly.');
    }

    // 2. Create isolated virtualenv
    const venvPy = this.getVenvPython();
    if (!fs.existsSync(venvPy)) {
      logs.push('Creating isolated Python virtual environment…');
      const venvRes = spawnSync(py, ['-m', 'venv', this.venvDir], {
        encoding: 'utf8',
        shell: false,
        timeout: 60_000,
      });
      if (venvRes.status !== 0) {
        return {
          ok: false,
          status: this.getStatus(),
          logs,
          error: `python -m venv failed: ${(venvRes.stderr || venvRes.stdout || '').slice(0, 300)}`,
        };
      }
    }

    // 3. Install required Python libraries (headless OpenCV + NumPy + Pillow + Pygame)
    logs.push(`Installing ${ASCII_PIXEL_PACKAGES.join(', ')} into isolated venv…`);
    const pipRes = spawnSync(
      venvPy,
      ['-m', 'pip', 'install', '--upgrade', '--no-input', ...ASCII_PIXEL_PACKAGES],
      { encoding: 'utf8', shell: false, timeout: 300_000 }
    );
    if (pipRes.status !== 0) {
      return {
        ok: false,
        status: this.getStatus(),
        logs,
        error: `pip install failed: ${(pipRes.stderr || pipRes.stdout || '').slice(0, 400)}`,
      };
    }
    logs.push('Ascii-Pixel Python environment ready.');
    return { ok: true, status: this.getStatus(), logs };
  }

  async render(
    opts: AsciiPixelRenderOptions,
    onProgress?: (evt: Record<string, unknown>) => void
  ): Promise<{ ok: boolean; jobId: string; filename?: string; filePath?: string; mimeType?: string; sizeBytes?: number; error?: string }> {
    const status = this.getStatus();
    if (!status.ready) {
      return {
        ok: false,
        jobId: '',
        error: 'ASCII Pixel Python environment is not installed yet. Run Setup first inside ASCII Pixel Studio.',
      };
    }

    const jobId = crypto.randomUUID();
    const workDir = fs.mkdtempSync(path.join(this.outDir, `job-${jobId.slice(0, 8)}-`));
    const safeExt = /^[a-z0-9]{2,5}$/i.test(opts.inputExt) ? opts.inputExt.toLowerCase() : 'mp4';
    const inputPath = path.join(workDir, `input.${safeExt}`);
    const outExt = opts.format === 'png' ? 'png' : opts.format === 'gif' ? 'gif' : 'mp4';
    const outputFilename = `ascii-pixel-${Date.now()}.${outExt}`;
    const outputPath = path.join(workDir, outputFilename);
    const cancelFile = path.join(workDir, 'cancel.flag');

    try {
      const buf = Buffer.from(opts.inputBase64, 'base64');
      if (buf.byteLength === 0 || buf.byteLength > 40 * 1024 * 1024) {
        fs.rmSync(workDir, { recursive: true, force: true });
        return { ok: false, jobId, error: 'Input file must be between 1 byte and 40 MB.' };
      }
      fs.writeFileSync(inputPath, buf);
    } catch {
      fs.rmSync(workDir, { recursive: true, force: true });
      return { ok: false, jobId, error: 'Invalid base64 input payload.' };
    }

    return new Promise((resolve) => {
      const child = spawn(this.getVenvPython(), [DEFAULT_ASCII_PIXEL_BRIDGE], {
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
      });

      this.active.set(jobId, { child, cancelFile, workDir });
      let stdoutBuf = '';
      let lastError = '';
      let settled = false;

      const finish = (res: { ok: boolean; jobId: string; filename?: string; filePath?: string; mimeType?: string; sizeBytes?: number; error?: string }) => {
        if (settled) return;
        settled = true;
        this.active.delete(jobId);
        resolve(res);
      };

      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        const lines = stdoutBuf.split('\n');
        stdoutBuf = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const evt = JSON.parse(line) as Record<string, unknown>;
            onProgress?.(evt);
            if (evt.type === 'error') lastError = String(evt.message || 'Render error');
          } catch {
            // ignore non-JSON diagnostic
          }
        }
      });

      child.stderr.on('data', (chunk) => {
        lastError = (lastError + chunk.toString('utf8')).slice(-500);
      });

      child.on('close', (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          const stat = fs.statSync(outputPath);
          const mimeType = outExt === 'png' ? 'image/png' : outExt === 'gif' ? 'image/gif' : 'video/mp4';
          finish({
            ok: true,
            jobId,
            filename: outputFilename,
            filePath: outputPath,
            mimeType,
            sizeBytes: stat.size,
          });
        } else {
          fs.rmSync(workDir, { recursive: true, force: true });
          finish({ ok: false, jobId, error: lastError || `Python renderer exited with code ${code}.` });
        }
      });

      child.stdin.write(
        JSON.stringify({
          inputPath,
          outputPath,
          format: outExt,
          mode: opts.mode,
          cols: opts.cols,
          charset: opts.charset,
          fgColor: opts.fgColor,
          bgColor: opts.bgColor,
          contrast: opts.contrast,
          brightness: opts.brightness,
          fps: opts.fps,
          cellWidth: opts.cellWidth,
          preserveAudio: opts.preserveAudio !== false,
          cancelFile,
        })
      );
      child.stdin.end();
    });
  }

  cancel(jobId: string): boolean {
    const job = this.active.get(jobId);
    if (!job) return false;
    try {
      fs.writeFileSync(job.cancelFile, '1');
      setTimeout(() => {
        if (!job.child.killed) job.child.kill('SIGTERM');
      }, 600).unref();
      return true;
    } catch {
      return false;
    }
  }

  shutdownAll() {
    for (const [, job] of this.active.entries()) {
      try {
        job.child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    this.active.clear();
  }
}

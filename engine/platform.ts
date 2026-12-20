import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type {
  EnginePlatformOs,
  OptionalRuntimesMap,
  PackageManagersMap,
  ResourceMetrics,
  SystemCapabilities,
} from './types.ts';

export const ENGINE_VERSION = '1.1.0';
export const DEFAULT_RATE_LIMIT_PER_MIN = 120;

export function computeMaxConcurrentRuns(): number {
  const cores = Math.max(1, os.cpus().length || 1);
  return Math.min(4, Math.max(1, cores - 1));
}

export function collectResourceMetrics(
  targetPath: string,
  activeRuns = 0,
  rateLimitPerMin = DEFAULT_RATE_LIMIT_PER_MIN
): ResourceMetrics {
  const cpus = os.cpus();
  const cpuCores = Math.max(1, cpus.length || 1);
  const cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';
  const loadAvg1m = Number((os.loadavg()[0] || 0).toFixed(2));
  const ramTotalBytes = os.totalmem();
  const ramFreeBytes = os.freemem();
  const ramUsedPercent =
    ramTotalBytes > 0 ? Math.round(((ramTotalBytes - ramFreeBytes) / ramTotalBytes) * 1000) / 10 : 0;

  let diskFreeBytes: number | null = null;
  let diskTotalBytes: number | null = null;
  try {
    if (typeof fs.statfsSync === 'function') {
      const stats = fs.statfsSync(targetPath);
      diskFreeBytes = stats.bavail * stats.bsize;
      diskTotalBytes = stats.blocks * stats.bsize;
    }
  } catch {
    diskFreeBytes = null;
    diskTotalBytes = null;
  }

  const mem = process.memoryUsage();
  return {
    cpuCores,
    cpuModel,
    loadAvg1m,
    ramTotalBytes,
    ramFreeBytes,
    ramUsedPercent,
    diskFreeBytes,
    diskTotalBytes,
    processRssBytes: mem.rss,
    processHeapUsedBytes: mem.heapUsed,
    uptimeSec: Math.floor(process.uptime()),
    activeRuns,
    maxConcurrentRuns: computeMaxConcurrentRuns(),
    rateLimitPerMin,
    sampledAt: new Date().toISOString(),
  };
}

function commandExists(cmd: string): boolean {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  try {
    execFileSync(probe, [cmd], {
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2500,
    });
    return true;
  } catch {
    return false;
  }
}

function detectOs(): { os: EnginePlatformOs; isWsl: boolean; isContainer: boolean } {
  const platform = process.platform;
  let isWsl = false;
  let isContainer = false;

  if (platform === 'linux') {
    if (process.env.TERMUX_VERSION || fs.existsSync('/data/data/com.termux')) {
      return { os: 'android', isWsl: false, isContainer: false };
    }
    try {
      const release = os.release().toLowerCase();
      if (release.includes('microsoft') || release.includes('wsl')) {
        isWsl = true;
      }
      if (release.includes('gvisor') || fs.existsSync('/.dockerenv') || fs.existsSync('/run/.containerenv')) {
        isContainer = true;
      }
    } catch {
      // Ignore read errors
    }
    // ChromeOS Crostini Linux container detection
    if (fs.existsSync('/dev/.cros_milestone') || process.env.SOMMELIER_VERSION) {
      return { os: 'chromeos', isWsl: false, isContainer: true };
    }
    return { os: 'linux', isWsl, isContainer };
  }

  if (platform === 'darwin') return { os: 'darwin', isWsl: false, isContainer: false };
  if (platform === 'win32') return { os: 'win32', isWsl: false, isContainer: false };
  return { os: 'other', isWsl: false, isContainer: false };
}

function detectPrivileged(): boolean {
  if (typeof process.getuid === 'function') {
    return process.getuid() === 0;
  }
  return false;
}

function detectWsl2(): boolean {
  if (process.platform !== 'win32') return false;
  try {
    const out = execFileSync('wsl.exe', ['--status'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2500,
      encoding: 'utf8',
    });
    return out.length > 0;
  } catch {
    return false;
  }
}

export function detectSystemCapabilities(
  workspaceRoot: string,
  dataDir: string,
  binDir: string,
  opts: { ephemeralToken?: boolean; activeRuns?: number } = {}
): SystemCapabilities {
  const osInfo = detectOs();

  const packageManagers: PackageManagersMap = {
    brew: commandExists('brew'),
    apt: commandExists('apt-get') || commandExists('apt'),
    winget: process.platform === 'win32' && commandExists('winget'),
    scoop: process.platform === 'win32' && commandExists('scoop'),
    choco: process.platform === 'win32' && commandExists('choco'),
    pipx: commandExists('pipx'),
    npm: commandExists('npm'),
  };

  const runtimes: OptionalRuntimesMap = {
    docker: commandExists('docker'),
    python3: commandExists('python3') || (process.platform === 'win32' && commandExists('python')),
    go: commandExists('go'),
    cargo: commandExists('cargo'),
    java: commandExists('java'),
    wsl2: detectWsl2(),
  };

  return {
    engineVersion: ENGINE_VERSION,
    nodeVersion: process.version,
    os: osInfo.os,
    rawPlatform: process.platform,
    osRelease: os.release(),
    arch: os.arch(),
    hostname: os.hostname(),
    isPrivileged: detectPrivileged(),
    isContainer: osInfo.isContainer,
    isWsl: osInfo.isWsl,
    ephemeralToken: opts.ephemeralToken === true,
    workspaceRoot: path.resolve(workspaceRoot),
    dataDir: path.resolve(dataDir),
    binDir: path.resolve(binDir),
    packageManagers,
    runtimes,
    resources: collectResourceMetrics(dataDir, opts.activeRuns || 0),
    iosNote:
      'iOS sandboxing prohibits running unrestricted third-party native CLI binaries locally. On iOS, use Credentia browser-side utilities directly or pair with a remote/desktop workstation running Credentia Local Engine.',
    detectedAt: new Date().toISOString(),
  };
}

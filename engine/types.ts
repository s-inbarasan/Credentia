export type EnginePlatformOs = 'linux' | 'darwin' | 'win32' | 'android' | 'chromeos' | 'other';

export type ToolRuntimeState =
  | 'installed'
  | 'available'
  | 'missing_dependency'
  | 'permission_required'
  | 'unsupported'
  | 'external_server';

export type RunStatus = 'running' | 'completed' | 'failed' | 'cancelled' | 'timed_out';

export interface PackageManagersMap {
  brew: boolean;
  apt: boolean;
  winget: boolean;
  scoop: boolean;
  choco: boolean;
  pipx: boolean;
  npm: boolean;
}

export interface OptionalRuntimesMap {
  docker: boolean;
  python3: boolean;
  go: boolean;
  cargo: boolean;
  java: boolean;
  wsl2: boolean;
}

export interface ResourceMetrics {
  cpuCores: number;
  cpuModel: string;
  loadAvg1m: number;
  ramTotalBytes: number;
  ramFreeBytes: number;
  ramUsedPercent: number;
  diskFreeBytes: number | null;
  diskTotalBytes: number | null;
  processRssBytes: number;
  processHeapUsedBytes: number;
  uptimeSec: number;
  activeRuns: number;
  maxConcurrentRuns: number;
  rateLimitPerMin: number;
  sampledAt: string;
}

export interface SystemCapabilities {
  engineVersion: string;
  nodeVersion: string;
  os: EnginePlatformOs;
  rawPlatform: string;
  osRelease: string;
  arch: string;
  hostname: string;
  isPrivileged: boolean;
  isContainer: boolean;
  isWsl: boolean;
  ephemeralToken: boolean;
  workspaceRoot: string;
  dataDir: string;
  binDir: string;
  packageManagers: PackageManagersMap;
  runtimes: OptionalRuntimesMap;
  resources: ResourceMetrics;
  iosNote: string;
  detectedAt: string;
}

export interface ToolParamOption {
  value: string;
  label: string;
}

export interface ToolParamSchema {
  name: string;
  label: string;
  type: 'string' | 'path' | 'target' | 'select' | 'boolean' | 'number';
  required?: boolean;
  defaultValue?: string | boolean | number;
  placeholder?: string;
  description?: string;
  options?: ToolParamOption[];
  min?: number;
  max?: number;
}

export interface ToolActionSpec {
  id: string;
  label: string;
  description: string;
  requiresTargetAuth?: boolean;
  requiresPrivilege?: boolean;
  params: ToolParamSchema[];
}

export interface GitHubReleaseSpec {
  repo: string;
  binaryNames: string[];
  assetPattern: (os: EnginePlatformOs, arch: string) => RegExp | null;
  checksumAssetPattern?: RegExp;
  checksumFormat?: 'standard' | 'sha256sum';
}

export interface ToolStatusReport {
  id: string;
  name: string;
  state: ToolRuntimeState;
  executable: boolean;
  featuredAdapter: boolean;
  binaryName: string | null;
  binaryPath: string | null;
  version: string | null;
  supportedPlatforms: EnginePlatformOs[];
  missingDependencies: string[];
  requiresPrivilege: boolean;
  requiresTargetAuth: boolean;
  canAutoInstall: boolean;
  recommendedInstallCommand: string | null;
  installNotes: string | null;
  statusMessage: string;
  actions: ToolActionSpec[];
  externalServerUrl?: string;
}

export interface StructuredFindingSummary {
  format: 'cyclonedx' | 'spdx' | 'grype-json' | 'semgrep-json' | 'yara-text' | 'nuclei-jsonl' | 'generic-text';
  totalItems: number;
  severityCounts?: Record<string, number>;
  highlights: string[];
  metadata?: Record<string, string | number | boolean | null>;
}

export interface RunRecord {
  runId: string;
  toolId: string;
  toolName: string;
  actionId: string;
  commandPreview: string;
  args: string[];
  status: RunStatus;
  exitCode: number | null;
  signal: string | null;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  targetScope: string | null;
  authorizationConfirmed: boolean;
  stdoutTail: string;
  stderrTail: string;
  truncated: boolean;
  progressPct: number;
  progressStage: string;
  summary: StructuredFindingSummary | null;
  errorMessage: string | null;
}

export interface RunRequestBody {
  actionId: string;
  params?: Record<string, unknown>;
  targetScope?: string;
  authorizationConfirmed?: boolean;
  timeoutSec?: number;
}

export interface InstallResult {
  toolId: string;
  ok: boolean;
  method: 'github-release' | 'unsupported' | 'manual';
  installedPath?: string;
  version?: string | null;
  checksumVerified?: boolean;
  checksumSha256?: string | null;
  assetName?: string;
  releaseTag?: string;
  message: string;
  recommendedCommand?: string | null;
}

export interface EngineContextDeps {
  capabilities: SystemCapabilities;
  workspaceRoot: string;
  dataDir: string;
  binDir: string;
}

export interface BuiltInvocation {
  args: string[];
  preview: string;
  targetScope?: string | null;
  timeoutSec?: number;
}

export interface ToolAdapter {
  id: string;
  name: string;
  binaryNames: string[];
  versionArgs?: string[];
  versionRegex?: RegExp;
  supportedPlatforms: EnginePlatformOs[];
  requiredRuntimes?: Array<keyof OptionalRuntimesMap>;
  requiresPrivilege?: boolean;
  requiresTargetAuth: boolean;
  featuredAdapter?: boolean;
  externalServer?: boolean;
  externalServerNote?: string;
  installNotes?: string;
  fallbackInstallCommands?: Partial<Record<'brew' | 'apt' | 'winget' | 'scoop' | 'pipx' | 'npm' | 'go' | 'cargo' | 'docker', string>>;
  githubRelease?: GitHubReleaseSpec;
  actions: ToolActionSpec[];
  buildInvocation?: (
    actionId: string,
    params: Record<string, unknown>,
    ctx: { workspaceRoot: string; resolveWorkspacePath: (raw: string, mustExist?: boolean) => string }
  ) => BuiltInvocation;
  parseOutput?: (actionId: string, stdout: string, stderr: string) => StructuredFindingSummary | null;
}

export interface RunStreamEvent {
  type: 'snapshot' | 'stdout' | 'stderr' | 'status' | 'progress' | 'done';
  runId: string;
  chunk?: string;
  status?: RunStatus;
  progressPct?: number;
  progressStage?: string;
  exitCode?: number | null;
  summary?: StructuredFindingSummary | null;
  errorMessage?: string | null;
  record?: RunRecord;
  ts: string;
}

import type { StructuredFindingSummary, ToolAdapter } from '../types.ts';
import { assertSafeArg, assertSafeTargetScope } from '../security.ts';
import { standardReleaseAssetRegex } from './core.ts';

function parseSyftSummary(stdout: string): StructuredFindingSummary | null {
  if (!stdout.trim()) return null;
  try {
    const parsed = JSON.parse(stdout) as {
      bomFormat?: string;
      specVersion?: string;
      spdxVersion?: string;
      components?: Array<{ name?: string; version?: string; type?: string }>;
      packages?: Array<{ name?: string; versionInfo?: string }>;
    };
    if (parsed.bomFormat === 'CycloneDX' && Array.isArray(parsed.components)) {
      return {
        format: 'cyclonedx',
        totalItems: parsed.components.length,
        highlights: parsed.components.slice(0, 8).map((c) => `${c.name || 'unknown'}@${c.version || '?'}`),
        metadata: {
          bomFormat: parsed.bomFormat,
          specVersion: parsed.specVersion || null,
        },
      };
    }
    if (parsed.spdxVersion && Array.isArray(parsed.packages)) {
      return {
        format: 'spdx',
        totalItems: parsed.packages.length,
        highlights: parsed.packages.slice(0, 8).map((p) => `${p.name || 'unknown'}@${p.versionInfo || '?'}`),
        metadata: { spdxVersion: parsed.spdxVersion },
      };
    }
  } catch {
    // Non-JSON output
  }
  return null;
}

function parseGrypeSummary(stdout: string): StructuredFindingSummary | null {
  if (!stdout.trim()) return null;
  try {
    const parsed = JSON.parse(stdout) as {
      matches?: Array<{
        vulnerability?: { id?: string; severity?: string };
        artifact?: { name?: string; version?: string };
      }>;
    };
    if (!Array.isArray(parsed.matches)) return null;
    const severityCounts: Record<string, number> = {};
    for (const m of parsed.matches) {
      const sev = (m.vulnerability?.severity || 'Unknown').toLowerCase();
      severityCounts[sev] = (severityCounts[sev] || 0) + 1;
    }
    return {
      format: 'grype-json',
      totalItems: parsed.matches.length,
      severityCounts,
      highlights: parsed.matches.slice(0, 8).map(
        (m) =>
          `${m.vulnerability?.id || 'CVE'} (${m.vulnerability?.severity || 'Unknown'}) — ${m.artifact?.name || 'pkg'}@${m.artifact?.version || '?'}`
      ),
    };
  } catch {
    return null;
  }
}

function parseSemgrepSummary(stdout: string): StructuredFindingSummary | null {
  if (!stdout.trim()) return null;
  try {
    const parsed = JSON.parse(stdout) as {
      results?: Array<{
        check_id?: string;
        path?: string;
        start?: { line?: number };
        extra?: { severity?: string };
      }>;
      errors?: unknown[];
    };
    if (!Array.isArray(parsed.results)) return null;
    const severityCounts: Record<string, number> = {};
    for (const r of parsed.results) {
      const sev = (r.extra?.severity || 'WARNING').toLowerCase();
      severityCounts[sev] = (severityCounts[sev] || 0) + 1;
    }
    return {
      format: 'semgrep-json',
      totalItems: parsed.results.length,
      severityCounts,
      highlights: parsed.results.slice(0, 8).map(
        (r) => `${r.check_id || 'rule'} at ${r.path || '?'}:${r.start?.line || 0} [${r.extra?.severity || 'WARNING'}]`
      ),
      metadata: { engineErrors: Array.isArray(parsed.errors) ? parsed.errors.length : 0 },
    };
  } catch {
    return null;
  }
}

function parseYaraSummary(stdout: string): StructuredFindingSummary | null {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { format: 'yara-text', totalItems: 0, highlights: ['No rule matches reported.'] };
  }
  return {
    format: 'yara-text',
    totalItems: lines.length,
    highlights: lines.slice(0, 10),
  };
}

function parseNucleiSummary(stdout: string): StructuredFindingSummary | null {
  const lines = stdout.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
  const severityCounts: Record<string, number> = {};
  const highlights: string[] = [];
  let total = 0;

  for (const line of lines) {
    try {
      const item = JSON.parse(line) as {
        'template-id'?: string;
        info?: { name?: string; severity?: string };
        'matched-at'?: string;
      };
      total += 1;
      const sev = (item.info?.severity || 'info').toLowerCase();
      severityCounts[sev] = (severityCounts[sev] || 0) + 1;
      if (highlights.length < 10) {
        highlights.push(`${item['template-id'] || item.info?.name || 'template'} [${sev}] @ ${item['matched-at'] || ''}`);
      }
    } catch {
      // Ignore malformed JSONL line
    }
  }
  return { format: 'nuclei-jsonl', totalItems: total, severityCounts, highlights };
}

export const FEATURED_ADAPTERS: ToolAdapter[] = [
  {
    id: 'syft',
    name: 'Syft',
    binaryNames: ['syft'],
    versionArgs: ['version'],
    versionRegex: /(\d+\.\d+\.\d+)/,
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    featuredAdapter: true,
    fallbackInstallCommands: {
      brew: 'brew install syft',
      docker: 'docker pull anchore/syft:latest',
      scoop: 'scoop install syft',
    },
    githubRelease: {
      repo: 'anchore/syft',
      binaryNames: ['syft'],
      assetPattern: (os, arch) => standardReleaseAssetRegex('syft', os, arch),
      checksumAssetPattern: /checksums\.txt$/i,
    },
    actions: [
      {
        id: 'scan-dir',
        label: 'Generate SBOM (Workspace Path)',
        description: 'Catalog OS/language packages in a workspace directory and emit CycloneDX or SPDX JSON.',
        params: [
          { name: 'path', label: 'Workspace Directory', type: 'path', defaultValue: '.', required: true, placeholder: '.' },
          {
            name: 'format',
            label: 'SBOM Format',
            type: 'select',
            defaultValue: 'cyclonedx-json',
            options: [
              { value: 'cyclonedx-json', label: 'CycloneDX JSON' },
              { value: 'spdx-json', label: 'SPDX JSON' },
            ],
          },
        ],
      },
      {
        id: 'version',
        label: 'Check Version',
        description: 'Verify installed Syft binary version.',
        params: [],
      },
    ],
    buildInvocation: (actionId, params, ctx) => {
      if (actionId === 'version') {
        return { args: ['version'], preview: 'syft version', timeoutSec: 15 };
      }
      if (actionId === 'scan-dir') {
        const targetDir = ctx.resolveWorkspacePath(String(params.path || '.'), true);
        const format = params.format === 'spdx-json' ? 'spdx-json' : 'cyclonedx-json';
        return {
          args: [`dir:${targetDir}`, '-o', format, '-q'],
          preview: `syft dir:${targetDir} -o ${format} -q`,
          timeoutSec: 180,
        };
      }
      throw new Error(`Unsupported Syft action: ${actionId}`);
    },
    parseOutput: (actionId, stdout) => (actionId === 'scan-dir' ? parseSyftSummary(stdout) : null),
  },

  {
    id: 'grype',
    name: 'Grype',
    binaryNames: ['grype'],
    versionArgs: ['version'],
    versionRegex: /(\d+\.\d+\.\d+)/,
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    featuredAdapter: true,
    fallbackInstallCommands: {
      brew: 'brew install grype',
      docker: 'docker pull anchore/grype:latest',
      scoop: 'scoop install grype',
    },
    githubRelease: {
      repo: 'anchore/grype',
      binaryNames: ['grype'],
      assetPattern: (os, arch) => standardReleaseAssetRegex('grype', os, arch),
      checksumAssetPattern: /checksums\.txt$/i,
    },
    actions: [
      {
        id: 'scan-dir',
        label: 'Scan Workspace Directory',
        description: 'Scan a local workspace folder for known CVEs and return structured JSON findings.',
        params: [
          { name: 'path', label: 'Workspace Directory', type: 'path', defaultValue: '.', required: true, placeholder: '.' },
          {
            name: 'onlyFixed',
            label: 'Only Fixed Vulnerabilities',
            type: 'boolean',
            defaultValue: false,
          },
        ],
      },
      {
        id: 'scan-sbom',
        label: 'Scan Existing SBOM File',
        description: 'Match a CycloneDX or SPDX JSON file inside your workspace against Grype DB.',
        params: [
          { name: 'sbomPath', label: 'SBOM File Path', type: 'path', required: true, placeholder: 'sbom.cdx.json' },
        ],
      },
      {
        id: 'version',
        label: 'Check Version',
        description: 'Verify installed Grype binary version.',
        params: [],
      },
    ],
    buildInvocation: (actionId, params, ctx) => {
      if (actionId === 'version') {
        return { args: ['version'], preview: 'grype version', timeoutSec: 15 };
      }
      if (actionId === 'scan-dir') {
        const targetDir = ctx.resolveWorkspacePath(String(params.path || '.'), true);
        const args = [`dir:${targetDir}`, '-o', 'json', '-q'];
        if (params.onlyFixed === true) args.push('--only-fixed');
        return {
          args,
          preview: `grype ${args.join(' ')}`,
          timeoutSec: 240,
        };
      }
      if (actionId === 'scan-sbom') {
        const sbomFile = ctx.resolveWorkspacePath(String(params.sbomPath || ''), true);
        const args = [`sbom:${sbomFile}`, '-o', 'json', '-q'];
        return {
          args,
          preview: `grype ${args.join(' ')}`,
          timeoutSec: 180,
        };
      }
      throw new Error(`Unsupported Grype action: ${actionId}`);
    },
    parseOutput: (actionId, stdout) => (actionId === 'version' ? null : parseGrypeSummary(stdout)),
  },

  {
    id: 'semgrep',
    name: 'Semgrep',
    binaryNames: ['semgrep'],
    versionArgs: ['--version'],
    versionRegex: /(\d+\.\d+\.\d+)/,
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    featuredAdapter: true,
    installNotes: 'Always executed with --metrics=off so code analysis telemetry never leaves your device.',
    fallbackInstallCommands: {
      brew: 'brew install semgrep',
      pipx: 'pipx install semgrep',
      docker: 'docker pull semgrep/semgrep',
    },
    actions: [
      {
        id: 'scan-local',
        label: 'Scan Workspace (Local Rules)',
        description: 'Run offline AST-aware Semgrep scanning with --metrics=off and structured JSON output.',
        params: [
          { name: 'path', label: 'Target Directory', type: 'path', defaultValue: '.', required: true, placeholder: '.' },
          { name: 'rulesPath', label: 'Local Rules File/Dir', type: 'path', defaultValue: 'rules', required: true, placeholder: 'rules/' },
        ],
      },
      {
        id: 'version',
        label: 'Check Version',
        description: 'Verify installed Semgrep version.',
        params: [],
      },
    ],
    buildInvocation: (actionId, params, ctx) => {
      if (actionId === 'version') {
        return { args: ['--version'], preview: 'semgrep --version', timeoutSec: 15 };
      }
      if (actionId === 'scan-local') {
        const target = ctx.resolveWorkspacePath(String(params.path || '.'), true);
        const rules = ctx.resolveWorkspacePath(String(params.rulesPath || ''), true);
        const args = ['scan', '--config', rules, '--metrics=off', '--json', target];
        return {
          args,
          preview: `semgrep ${args.join(' ')}`,
          timeoutSec: 240,
        };
      }
      throw new Error(`Unsupported Semgrep action: ${actionId}`);
    },
    parseOutput: (actionId, stdout) => (actionId === 'scan-local' ? parseSemgrepSummary(stdout) : null),
  },

  {
    id: 'yara',
    name: 'YARA',
    binaryNames: ['yara'],
    versionArgs: ['--version'],
    versionRegex: /(\d+\.\d+\.\d+)/,
    supportedPlatforms: ['linux', 'darwin', 'win32', 'android', 'chromeos'],
    requiresTargetAuth: false,
    featuredAdapter: true,
    fallbackInstallCommands: {
      apt: 'sudo apt install -y yara',
      brew: 'brew install yara',
      scoop: 'scoop install yara',
    },
    actions: [
      {
        id: 'scan',
        label: 'Scan File or Directory',
        description: 'Apply a workspace YARA rule file against an isolated file or folder.',
        params: [
          { name: 'rulePath', label: 'Rule File (.yar)', type: 'path', required: true, placeholder: 'rules/sample.yar' },
          { name: 'targetPath', label: 'Target File/Directory', type: 'path', required: true, placeholder: 'samples/' },
          { name: 'recursive', label: 'Recursive Directory Scan', type: 'boolean', defaultValue: true },
        ],
      },
      {
        id: 'version',
        label: 'Check Version',
        description: 'Verify installed YARA version.',
        params: [],
      },
    ],
    buildInvocation: (actionId, params, ctx) => {
      if (actionId === 'version') {
        return { args: ['--version'], preview: 'yara --version', timeoutSec: 15 };
      }
      if (actionId === 'scan') {
        const rulePath = ctx.resolveWorkspacePath(String(params.rulePath || ''), true);
        const targetPath = ctx.resolveWorkspacePath(String(params.targetPath || ''), true);
        const args: string[] = [];
        if (params.recursive !== false) args.push('-r');
        args.push(rulePath, targetPath);
        return {
          args,
          preview: `yara ${args.join(' ')}`,
          timeoutSec: 120,
        };
      }
      throw new Error(`Unsupported YARA action: ${actionId}`);
    },
    parseOutput: (actionId, stdout) => (actionId === 'scan' ? parseYaraSummary(stdout) : null),
  },

  {
    id: 'yara-x',
    name: 'YARA-X',
    binaryNames: ['yr'],
    versionArgs: ['--version'],
    versionRegex: /(\d+\.\d+\.\d+)/,
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    featuredAdapter: true,
    fallbackInstallCommands: {
      brew: 'brew install yara-x',
      cargo: 'cargo install yara-x-cli',
    },
    actions: [
      {
        id: 'check',
        label: 'Validate Rules (`yr check`)',
        description: 'Strictly validate syntax and semantics of YARA rules inside your workspace.',
        params: [
          { name: 'rulePath', label: 'Rule File or Directory', type: 'path', required: true, placeholder: 'rules/' },
        ],
      },
      {
        id: 'scan',
        label: 'Scan Workspace (`yr scan`)',
        description: 'Run Rust-powered YARA-X pattern matching against an isolated workspace path.',
        params: [
          { name: 'rulePath', label: 'Rule File or Directory', type: 'path', required: true, placeholder: 'rules/' },
          { name: 'targetPath', label: 'Target File/Directory', type: 'path', required: true, placeholder: 'samples/' },
        ],
      },
      {
        id: 'version',
        label: 'Check Version',
        description: 'Verify installed YARA-X version.',
        params: [],
      },
    ],
    buildInvocation: (actionId, params, ctx) => {
      if (actionId === 'version') {
        return { args: ['--version'], preview: 'yr --version', timeoutSec: 15 };
      }
      if (actionId === 'check') {
        const rulePath = ctx.resolveWorkspacePath(String(params.rulePath || ''), true);
        return { args: ['check', rulePath], preview: `yr check ${rulePath}`, timeoutSec: 60 };
      }
      if (actionId === 'scan') {
        const rulePath = ctx.resolveWorkspacePath(String(params.rulePath || ''), true);
        const targetPath = ctx.resolveWorkspacePath(String(params.targetPath || ''), true);
        return { args: ['scan', rulePath, targetPath], preview: `yr scan ${rulePath} ${targetPath}`, timeoutSec: 120 };
      }
      throw new Error(`Unsupported YARA-X action: ${actionId}`);
    },
    parseOutput: (actionId, stdout) => (actionId === 'scan' ? parseYaraSummary(stdout) : null),
  },

  {
    id: 'nuclei',
    name: 'Nuclei',
    binaryNames: ['nuclei'],
    versionArgs: ['-version'],
    versionRegex: /(\d+\.\d+\.\d+)/,
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: true,
    featuredAdapter: true,
    installNotes: 'Active scans require explicit target scope and authorization confirmation. Intrusive/DoS/fuzz tags are excluded by default.',
    fallbackInstallCommands: {
      brew: 'brew install nuclei',
      go: 'go install -v github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest',
      docker: 'docker pull projectdiscovery/nuclei:latest',
    },
    githubRelease: {
      repo: 'projectdiscovery/nuclei',
      binaryNames: ['nuclei'],
      assetPattern: (os, arch) => standardReleaseAssetRegex('nuclei', os, arch),
      checksumAssetPattern: /checksums\.txt$/i,
    },
    actions: [
      {
        id: 'scan-safe',
        label: 'Safe Rate-Limited Scan',
        description: 'Run Nuclei excluding dos/fuzz/intrusive tags with bounded rate limits and JSONL output.',
        requiresTargetAuth: true,
        params: [
          { name: 'target', label: 'Authorized Target URL', type: 'target', required: true, placeholder: 'https://staging.example.com' },
          {
            name: 'severity',
            label: 'Severity Filter',
            type: 'select',
            defaultValue: 'medium,high,critical',
            options: [
              { value: 'info,low,medium,high,critical', label: 'All Severities' },
              { value: 'medium,high,critical', label: 'Medium, High, Critical' },
              { value: 'high,critical', label: 'High & Critical' },
            ],
          },
          { name: 'rateLimit', label: 'Max Requests/Sec', type: 'number', defaultValue: 15, min: 1, max: 50 },
        ],
      },
      {
        id: 'version',
        label: 'Check Version',
        description: 'Verify installed Nuclei binary version.',
        params: [],
      },
    ],
    buildInvocation: (actionId, params) => {
      if (actionId === 'version') {
        return { args: ['-version'], preview: 'nuclei -version', timeoutSec: 15 };
      }
      if (actionId === 'scan-safe') {
        const target = assertSafeTargetScope(String(params.target || ''));
        const allowedSev = new Set(['info,low,medium,high,critical', 'medium,high,critical', 'high,critical']);
        const sevRaw = assertSafeArg(String(params.severity || 'medium,high,critical'), 'severity');
        const severity = allowedSev.has(sevRaw) ? sevRaw : 'medium,high,critical';
        const rl = Math.min(50, Math.max(1, Number(params.rateLimit) || 15));
        const args = [
          '-u',
          target,
          '-severity',
          severity,
          '-exclude-tags',
          'dos,fuzz,intrusive',
          '-rl',
          String(rl),
          '-c',
          '5',
          '-jsonl',
          '-silent',
        ];
        return {
          args,
          preview: `nuclei ${args.join(' ')}`,
          targetScope: target,
          timeoutSec: 300,
        };
      }
      throw new Error(`Unsupported Nuclei action: ${actionId}`);
    },
    parseOutput: (actionId, stdout) => (actionId === 'scan-safe' ? parseNucleiSummary(stdout) : null),
  },
];

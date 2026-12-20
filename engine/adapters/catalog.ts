import type { ToolAdapter } from '../types.ts';
import { assertSafeTargetScope } from '../security.ts';
import { standardReleaseAssetRegex } from './core.ts';

function versionOnlyAdapter(
  cfg: Omit<ToolAdapter, 'actions' | 'buildInvocation'> & {
    extraActions?: ToolAdapter['actions'];
    extraBuild?: ToolAdapter['buildInvocation'];
  }
): ToolAdapter {
  const verArgs = cfg.versionArgs || ['--version'];
  return {
    ...cfg,
    actions: [
      ...(cfg.extraActions || []),
      {
        id: 'version',
        label: 'Check Version',
        description: `Verify installed ${cfg.name} binary version.`,
        params: [],
      },
    ],
    buildInvocation: (actionId, params, ctx) => {
      if (actionId === 'version') {
        return { args: verArgs, preview: `${cfg.binaryNames[0]} ${verArgs.join(' ')}`, timeoutSec: 15 };
      }
      if (cfg.extraBuild) return cfg.extraBuild(actionId, params, ctx);
      throw new Error(`Unsupported ${cfg.name} action: ${actionId}`);
    },
  };
}

export const CATALOG_ADAPTERS: ToolAdapter[] = [
  /* -------- Network Security -------- */
  versionOnlyAdapter({
    id: 'wireshark',
    name: 'Wireshark / tshark',
    binaryNames: ['tshark', 'wireshark'],
    versionArgs: ['--version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { apt: 'sudo apt install -y wireshark tshark', brew: 'brew install --cask wireshark', winget: 'winget install WiresharkFoundation.Wireshark' },
    extraActions: [
      {
        id: 'pcap-summary',
        label: 'Summarize PCAP (TCP Conversations)',
        description: 'Run offline tshark TCP conversation summary on a PCAP file inside your workspace.',
        params: [{ name: 'pcapPath', label: 'PCAP/PCAPNG File', type: 'path', required: true, placeholder: 'capture.pcapng' }],
      },
    ],
    extraBuild: (actionId, params, ctx) => {
      if (actionId === 'pcap-summary') {
        const pcap = ctx.resolveWorkspacePath(String(params.pcapPath || ''), true);
        return { args: ['-r', pcap, '-q', '-z', 'conv,tcp'], preview: `tshark -r ${pcap} -q -z conv,tcp`, timeoutSec: 90 };
      }
      throw new Error(`Unsupported action: ${actionId}`);
    },
  }),
  versionOnlyAdapter({
    id: 'zeek',
    name: 'Zeek',
    binaryNames: ['zeek'],
    supportedPlatforms: ['linux', 'darwin', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install zeek', docker: 'docker pull zeek/zeek:latest' },
  }),
  versionOnlyAdapter({
    id: 'suricata',
    name: 'Suricata',
    binaryNames: ['suricata'],
    versionArgs: ['-V'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresPrivilege: false,
    requiresTargetAuth: false,
    fallbackInstallCommands: { apt: 'sudo apt install -y suricata', brew: 'brew install suricata', docker: 'docker pull jasonish/suricata:latest' },
    extraActions: [
      {
        id: 'test-config',
        label: 'Validate Config',
        description: 'Check Suricata YAML configuration syntax (-T).',
        params: [{ name: 'configPath', label: 'suricata.yaml Path', type: 'path', required: true, placeholder: 'suricata.yaml' }],
      },
    ],
    extraBuild: (actionId, params, ctx) => {
      if (actionId === 'test-config') {
        const cfg = ctx.resolveWorkspacePath(String(params.configPath || ''), true);
        return { args: ['-T', '-c', cfg], preview: `suricata -T -c ${cfg}`, timeoutSec: 45 };
      }
      throw new Error(`Unsupported action: ${actionId}`);
    },
  }),
  versionOnlyAdapter({
    id: 'arkime',
    name: 'Arkime',
    binaryNames: ['capture'],
    supportedPlatforms: ['linux'],
    requiresTargetAuth: false,
    installNotes: 'Full-packet capture platform backed by OpenSearch/Elasticsearch.',
  }),
  versionOnlyAdapter({
    id: 'scapy',
    name: 'Scapy',
    binaryNames: ['scapy'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'android', 'chromeos'],
    requiredRuntimes: ['python3'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { pipx: 'pipx install scapy' },
  }),

  /* -------- Vulnerability Assessment -------- */
  versionOnlyAdapter({
    id: 'nmap',
    name: 'Nmap',
    binaryNames: ['nmap'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'android', 'chromeos'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { apt: 'sudo apt install -y nmap', brew: 'brew install nmap', winget: 'winget install Insecure.Nmap' },
    extraActions: [
      {
        id: 'connect-top100',
        label: 'Safe TCP Connect (Top 100 Ports)',
        description: 'Non-privileged TCP connect version scan on top 100 ports with conservative timing (-T3).',
        requiresTargetAuth: true,
        params: [{ name: 'target', label: 'Authorized Host/IP', type: 'target', required: true, placeholder: 'staging.example.com' }],
      },
    ],
    extraBuild: (actionId, params) => {
      if (actionId === 'connect-top100') {
        const target = assertSafeTargetScope(String(params.target || ''));
        const args = ['-sT', '-sV', '--top-ports', '100', '-T3', target];
        return { args, preview: `nmap ${args.join(' ')}`, targetScope: target, timeoutSec: 180 };
      }
      throw new Error(`Unsupported action: ${actionId}`);
    },
  }),
  versionOnlyAdapter({
    id: 'httpx',
    name: 'httpx',
    binaryNames: ['httpx'],
    versionArgs: ['-version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { brew: 'brew install httpx', go: 'go install -v github.com/projectdiscovery/httpx/cmd/httpx@latest' },
    githubRelease: {
      repo: 'projectdiscovery/httpx',
      binaryNames: ['httpx'],
      assetPattern: (os, arch) => standardReleaseAssetRegex('httpx', os, arch),
      checksumAssetPattern: /checksums\.txt$/i,
    },
    extraActions: [
      {
        id: 'probe',
        label: 'Probe Authorized URL',
        description: 'Check HTTP status, title, and tech detection with rate limiting.',
        requiresTargetAuth: true,
        params: [{ name: 'target', label: 'Authorized URL', type: 'target', required: true, placeholder: 'https://staging.example.com' }],
      },
    ],
    extraBuild: (actionId, params) => {
      if (actionId === 'probe') {
        const target = assertSafeTargetScope(String(params.target || ''));
        const args = ['-u', target, '-status-code', '-title', '-tech-detect', '-rl', '10', '-silent'];
        return { args, preview: `httpx ${args.join(' ')}`, targetScope: target, timeoutSec: 60 };
      }
      throw new Error(`Unsupported action: ${actionId}`);
    },
  }),
  versionOnlyAdapter({
    id: 'naabu',
    name: 'Naabu',
    binaryNames: ['naabu'],
    versionArgs: ['-version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { brew: 'brew install naabu', go: 'go install -v github.com/projectdiscovery/naabu/v2/cmd/naabu@latest' },
  }),
  versionOnlyAdapter({
    id: 'owasp-zap',
    name: 'OWASP ZAP',
    binaryNames: ['zap.sh', 'zap-baseline.py'],
    versionArgs: ['-version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiredRuntimes: ['java'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { brew: 'brew install --cask zap', winget: 'winget install ZAP.ZAP', docker: 'docker pull ghcr.io/zaproxy/zaproxy:stable' },
  }),
  versionOnlyAdapter({
    id: 'katana',
    name: 'Katana',
    binaryNames: ['katana'],
    versionArgs: ['-version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { brew: 'brew install katana', go: 'go install github.com/projectdiscovery/katana/cmd/katana@latest' },
  }),
  versionOnlyAdapter({
    id: 'ffuf',
    name: 'ffuf',
    binaryNames: ['ffuf'],
    versionArgs: ['-V'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { brew: 'brew install ffuf', go: 'go install github.com/ffuf/ffuf/v2@latest' },
  }),
  versionOnlyAdapter({
    id: 'dalfox',
    name: 'Dalfox',
    binaryNames: ['dalfox'],
    versionArgs: ['version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { brew: 'brew install dalfox', cargo: 'cargo install dalfox' },
  }),
  versionOnlyAdapter({
    id: 'mitmproxy',
    name: 'mitmproxy',
    binaryNames: ['mitmproxy', 'mitmdump'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install mitmproxy', pipx: 'pipx install mitmproxy', docker: 'docker pull mitmproxy/mitmproxy:latest' },
  }),
  versionOnlyAdapter({
    id: 'schemathesis',
    name: 'Schemathesis',
    binaryNames: ['schemathesis', 'st'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiredRuntimes: ['python3'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { pipx: 'pipx install schemathesis', docker: 'docker pull schemathesis/schemathesis:stable' },
  }),

  /* -------- Threat Detection -------- */
  versionOnlyAdapter({
    id: 'falco',
    name: 'Falco',
    binaryNames: ['falco'],
    supportedPlatforms: ['linux'],
    requiresPrivilege: true,
    requiresTargetAuth: false,
    installNotes: 'Linux eBPF runtime sensor. Requires Linux kernel 5.8+ (modern eBPF) or Kubernetes Helm deployment.',
    fallbackInstallCommands: { docker: 'docker pull falcosecurity/falco:latest' },
    extraActions: [
      {
        id: 'validate-rule',
        label: 'Validate Rule File',
        description: 'Run `falco --validate` against a local YAML rule file without needing root/eBPF.',
        params: [{ name: 'rulePath', label: 'Rule YAML File', type: 'path', required: true, placeholder: 'falco_rules.yaml' }],
      },
    ],
    extraBuild: (actionId, params, ctx) => {
      if (actionId === 'validate-rule') {
        const file = ctx.resolveWorkspacePath(String(params.rulePath || ''), true);
        return { args: ['--validate', file], preview: `falco --validate ${file}`, timeoutSec: 30 };
      }
      throw new Error(`Unsupported action: ${actionId}`);
    },
  }),
  versionOnlyAdapter({
    id: 'tetragon',
    name: 'Tetragon',
    binaryNames: ['tetra', 'tetragon'],
    versionArgs: ['version'],
    supportedPlatforms: ['linux'],
    requiresPrivilege: true,
    requiresTargetAuth: false,
    installNotes: 'Cilium eBPF observability and runtime enforcement agent for Linux/Kubernetes.',
  }),
  versionOnlyAdapter({
    id: 'osquery',
    name: 'osquery',
    binaryNames: ['osqueryi', 'osqueryd'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install --cask osquery', winget: 'winget install osquery.osquery', apt: 'sudo apt install -y osquery' },
    extraActions: [
      {
        id: 'query-os',
        label: 'Query OS Info (Read-Only)',
        description: 'Execute fixed read-only SQL query: SELECT * FROM os_version;',
        params: [],
      },
    ],
    extraBuild: (actionId) => {
      if (actionId === 'query-os') {
        return { args: ['--json', 'SELECT * FROM os_version;'], preview: 'osqueryi --json "SELECT * FROM os_version;"', timeoutSec: 15 };
      }
      throw new Error(`Unsupported action: ${actionId}`);
    },
  }),
  versionOnlyAdapter({
    id: 'subfinder',
    name: 'Subfinder',
    binaryNames: ['subfinder'],
    versionArgs: ['-version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: true,
    fallbackInstallCommands: { brew: 'brew install subfinder', go: 'go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest' },
    githubRelease: {
      repo: 'projectdiscovery/subfinder',
      binaryNames: ['subfinder'],
      assetPattern: (os, arch) => standardReleaseAssetRegex('subfinder', os, arch),
      checksumAssetPattern: /checksums\.txt$/i,
    },
  }),
  {
    id: 'opencti',
    name: 'OpenCTI',
    binaryNames: [],
    supportedPlatforms: ['linux', 'darwin', 'win32'],
    requiresTargetAuth: false,
    externalServer: true,
    externalServerNote: 'External threat intelligence platform requiring Docker/Compose, Elasticsearch/OpenSearch, Redis, RabbitMQ, and MinIO. Managed separately from Credentia Local Engine.',
    fallbackInstallCommands: { docker: 'git clone https://github.com/OpenCTI-Platform/docker.git' },
    actions: [],
  },

  /* -------- Digital Forensics -------- */
  versionOnlyAdapter({
    id: 'autopsy',
    name: 'Autopsy',
    binaryNames: ['autopsy'],
    supportedPlatforms: ['win32', 'linux', 'darwin'],
    requiredRuntimes: ['java'],
    requiresTargetAuth: false,
    installNotes: 'Native desktop GUI platform for disk image analysis; download official MSI/installer.',
  }),
  versionOnlyAdapter({
    id: 'volatility3',
    name: 'Volatility 3',
    binaryNames: ['vol', 'vol3'],
    versionArgs: ['-h'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiredRuntimes: ['python3'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { pipx: 'pipx install volatility3' },
  }),
  versionOnlyAdapter({
    id: 'sleuthkit',
    name: 'The Sleuth Kit',
    binaryNames: ['fls', 'mmls'],
    versionArgs: ['-V'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { apt: 'sudo apt install -y sleuthkit', brew: 'brew install sleuthkit' },
  }),
  versionOnlyAdapter({
    id: 'velociraptor',
    name: 'Velociraptor',
    binaryNames: ['velociraptor'],
    versionArgs: ['version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    installNotes: 'Endpoint visibility & DFIR platform. Supports local triage (`velociraptor query`) or self-hosted server deployment.',
    fallbackInstallCommands: { docker: 'docker pull wlambert/velociraptor:latest' },
  }),

  /* -------- Reverse Engineering -------- */
  versionOnlyAdapter({
    id: 'ghidra',
    name: 'Ghidra',
    binaryNames: ['ghidraRun'],
    supportedPlatforms: ['linux', 'darwin', 'win32'],
    requiredRuntimes: ['java'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install --cask ghidra' },
  }),
  versionOnlyAdapter({
    id: 'radare2',
    name: 'radare2',
    binaryNames: ['r2', 'radare2'],
    versionArgs: ['-v'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'android', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install radare2', apt: 'sudo apt install -y radare2' },
  }),
  versionOnlyAdapter({
    id: 'cutter',
    name: 'Cutter',
    binaryNames: ['cutter'],
    supportedPlatforms: ['linux', 'darwin', 'win32'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install --cask cutter' },
  }),
  versionOnlyAdapter({
    id: 'jadx',
    name: 'JADX',
    binaryNames: ['jadx'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiredRuntimes: ['java'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install jadx', scoop: 'scoop install jadx' },
  }),
  versionOnlyAdapter({
    id: 'imhex',
    name: 'ImHex',
    binaryNames: ['imhex'],
    supportedPlatforms: ['linux', 'darwin', 'win32'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install --cask imhex', winget: 'winget install WerWolv.ImHex' },
  }),

  /* -------- Malware Analysis -------- */
  versionOnlyAdapter({
    id: 'malcontent',
    name: 'malcontent',
    binaryNames: ['mal'],
    supportedPlatforms: ['linux', 'darwin', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install malcontent', go: 'go install github.com/chainguard-dev/malcontent/cmd/mal@latest' },
  }),

  /* -------- Identity Security (External Defensive Platforms) -------- */
  {
    id: 'bloodhound-ce',
    name: 'BloodHound CE',
    binaryNames: [],
    supportedPlatforms: ['linux', 'darwin', 'win32'],
    requiresTargetAuth: true,
    externalServer: true,
    externalServerNote: 'External graph-based identity attack-path platform (Docker Compose + PostgreSQL + Neo4j). Deploy manually on authorized defensive infrastructure; never auto-executed by Credentia.',
    fallbackInstallCommands: { docker: 'curl -L https://ghst.ly/getbhce -o docker-compose.yml' },
    actions: [],
  },
  {
    id: 'mitre-caldera',
    name: 'MITRE CALDERA',
    binaryNames: [],
    supportedPlatforms: ['linux', 'darwin', 'win32'],
    requiresTargetAuth: true,
    externalServer: true,
    externalServerNote: 'External automated adversary-emulation server reference only. Credentia intentionally does NOT install, auto-deploy, or execute CALDERA servers, C2 agents, or attack abilities.',
    actions: [],
  },

  /* -------- Cloud Security -------- */
  versionOnlyAdapter({
    id: 'prowler',
    name: 'Prowler',
    binaryNames: ['prowler'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiredRuntimes: ['python3'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { pipx: 'pipx install prowler', docker: 'docker pull toniblyx/prowler:latest' },
  }),
  versionOnlyAdapter({
    id: 'scoutsuite',
    name: 'ScoutSuite',
    binaryNames: ['scout'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiredRuntimes: ['python3'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { pipx: 'pipx install scoutsuite' },
  }),
  versionOnlyAdapter({
    id: 'kube-bench',
    name: 'kube-bench',
    binaryNames: ['kube-bench'],
    versionArgs: ['version'],
    supportedPlatforms: ['linux', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { docker: 'docker pull aquasec/kube-bench:latest' },
  }),

  /* -------- Developer Security -------- */
  versionOnlyAdapter({
    id: 'opengrep',
    name: 'OpenGrep',
    binaryNames: ['opengrep'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install opengrep' },
  }),
  versionOnlyAdapter({
    id: 'trivy',
    name: 'Trivy',
    binaryNames: ['trivy'],
    versionArgs: ['version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install trivy', docker: 'docker pull aquasec/trivy:latest' },
    extraActions: [
      {
        id: 'scan-fs',
        label: 'Scan Workspace Filesystem',
        description: 'Scan workspace directory for vulnerabilities and misconfigurations in JSON format.',
        params: [{ name: 'path', label: 'Workspace Directory', type: 'path', defaultValue: '.', required: true, placeholder: '.' }],
      },
    ],
    extraBuild: (actionId, params, ctx) => {
      if (actionId === 'scan-fs') {
        const dir = ctx.resolveWorkspacePath(String(params.path || '.'), true);
        return { args: ['fs', '--format', 'json', '--quiet', dir], preview: `trivy fs --format json --quiet ${dir}`, timeoutSec: 240 };
      }
      throw new Error(`Unsupported action: ${actionId}`);
    },
  }),
  versionOnlyAdapter({
    id: 'gitleaks',
    name: 'Gitleaks',
    binaryNames: ['gitleaks'],
    versionArgs: ['version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install gitleaks', docker: 'docker pull zricethezav/gitleaks:latest' },
    githubRelease: {
      repo: 'gitleaks/gitleaks',
      binaryNames: ['gitleaks'],
      assetPattern: (os, arch) => standardReleaseAssetRegex('gitleaks', os, arch),
      checksumAssetPattern: /checksums\.txt$/i,
    },
    extraActions: [
      {
        id: 'scan-dir',
        label: 'Scan Directory (Redacted)',
        description: 'Scan workspace files for secrets with --redact enabled so raw values are never printed.',
        params: [{ name: 'path', label: 'Workspace Directory', type: 'path', defaultValue: '.', required: true, placeholder: '.' }],
      },
    ],
    extraBuild: (actionId, params, ctx) => {
      if (actionId === 'scan-dir') {
        const dir = ctx.resolveWorkspacePath(String(params.path || '.'), true);
        return { args: ['dir', '--redact', '--no-banner', dir], preview: `gitleaks dir --redact --no-banner ${dir}`, timeoutSec: 120 };
      }
      throw new Error(`Unsupported action: ${actionId}`);
    },
  }),
  versionOnlyAdapter({
    id: 'checkov',
    name: 'Checkov',
    binaryNames: ['checkov'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiredRuntimes: ['python3'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { pipx: 'pipx install checkov', brew: 'brew install checkov', docker: 'docker pull bridgecrew/checkov:latest' },
  }),
  versionOnlyAdapter({
    id: 'cosign',
    name: 'Cosign',
    binaryNames: ['cosign'],
    versionArgs: ['version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install cosign', go: 'go install github.com/sigstore/cosign/v2/cmd/cosign@latest' },
  }),
  versionOnlyAdapter({
    id: 'osv-scanner',
    name: 'OSV-Scanner',
    binaryNames: ['osv-scanner'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { brew: 'brew install osv-scanner', go: 'go install github.com/google/osv-scanner/v2/cmd/osv-scanner@latest' },
  }),
  versionOnlyAdapter({
    id: 'trufflehog',
    name: 'TruffleHog',
    binaryNames: ['trufflehog'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    installNotes: 'Use --no-verification by default so candidate secrets are not sent to external provider APIs.',
    fallbackInstallCommands: { brew: 'brew install trufflehog', docker: 'docker pull trufflesecurity/trufflehog:latest' },
  }),
  versionOnlyAdapter({
    id: 'slsa-verifier',
    name: 'SLSA Verifier',
    binaryNames: ['slsa-verifier'],
    versionArgs: ['version'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { go: 'go install github.com/slsa-framework/slsa-verifier/v2/cli/slsa-verifier@latest' },
  }),
  versionOnlyAdapter({
    id: 'cdxgen',
    name: 'cdxgen',
    binaryNames: ['cdxgen'],
    supportedPlatforms: ['linux', 'darwin', 'win32', 'chromeos'],
    requiresTargetAuth: false,
    fallbackInstallCommands: { npm: 'npm install -g @cyclonedx/cdxgen', docker: 'docker pull ghcr.io/cyclonedx/cdxgen:latest' },
  }),

  /* -------- OSINT & Social Media Intelligence -------- */
  {
    id: 'osintgram',
    name: 'Osintgram',
    binaryNames: ['python3', 'python'],
    supportedPlatforms: ['linux', 'darwin', 'win32'],
    requiredRuntimes: ['python3'],
    requiresTargetAuth: true,
    installNotes: 'Managed via dedicated Base-mode isolated Python venv endpoints (/v1/osintgram/*) at ~/.credentia/osintgram/. GPL-3.0 (Datalux/Osintgram). No Ollama/AI required.',
    fallbackInstallCommands: { pipx: 'git clone --depth 1 https://github.com/Datalux/Osintgram.git' },
    actions: [
      {
        id: 'version',
        label: 'Check Python Runtime',
        description: 'Verify local Python 3.10+ interpreter available for the isolated Osintgram virtual environment.',
        params: [],
      },
    ],
    buildInvocation: (actionId) => {
      if (actionId === 'version') {
        return { args: ['--version'], preview: 'python3 --version', timeoutSec: 15 };
      }
      throw new Error('Use the dedicated /arsenal/osintgram workspace (/v1/osintgram/*) to run Osintgram Base-mode commands.');
    },
  },
];

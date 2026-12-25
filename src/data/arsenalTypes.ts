export type ArsenalCategoryId =
  | 'network-security'
  | 'vulnerability-assessment'
  | 'threat-detection'
  | 'digital-forensics'
  | 'reverse-engineering'
  | 'malware-analysis'
  | 'identity-security'
  | 'cloud-security'
  | 'developer-security'
  | 'osint-social'
  | 'ip-phone-email';

export type ArsenalExecutionMode =
  | 'cli-binary'
  | 'native-gui'
  | 'docker-ready'
  | 'daemon-sensor'
  | 'library-cli'
  | 'external-server';

export type ArsenalPlatform = 'Linux' | 'macOS' | 'Windows' | 'Docker' | 'Android (Termux)' | 'ChromeOS';

export interface ArsenalCategoryMeta {
  id: ArsenalCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export interface ArsenalInstallOption {
  label: string;
  command: string;
}

export interface ArsenalTool {
  slug: string;
  name: string;
  monogram: string;
  category: ArsenalCategoryId;
  repoUrl: string;
  repoSlug: string;
  websiteUrl?: string;
  license: string;
  techStack: string[];
  lastActivity: string;
  starsLabel: string;
  executionMode: ArsenalExecutionMode;
  executionLabel: string;
  platforms: ArsenalPlatform[];
  primaryCapability: string;
  distinguishingStrength: string;
  description: string;
  install: ArsenalInstallOption[];
  configSnippet?: { title: string; code: string; lang: string };
  usageExamples: Array<{ label: string; command: string }>;
  prerequisites: string[];
  limitations: string[];
  /** True when the tool can send active traffic to remote targets. Triggers scope + authorization gate. */
  requiresTargetAuth: boolean;
  /** Safe default template using {{TARGET}} placeholder for authorized-use command builder. */
  safeCommandTemplate?: string;
  defaultScopeHint?: string;
  /** Optional Credentia in-browser utility ID that parses/complements outputs of this tool. */
  pairedBrowserToolId?: string;
  pairedBrowserToolLabel?: string;
  /** Icon metadata under /icons/arsenal/ */
  icon?: {
    src: string;
    invertInDark?: boolean;
    compact?: boolean;
  };
  /** Flag promising newer 2025–2027 era projects or modern successors. */
  emerging2027?: boolean;
  /** True when Credentia Local Engine exposes a full deep execution adapter (install/run/structured parse). */
  featuredEngineAdapter?: boolean;
}

export const ARSENAL_CATEGORIES: ArsenalCategoryMeta[] = [
  {
    id: 'network-security',
    label: 'Network Security',
    shortLabel: 'Network Security',
    description: 'Packet capture, IDS/IPS engines, network telemetry frameworks, full-packet indexing, and protocol crafting.',
  },
  {
    id: 'vulnerability-assessment',
    label: 'Vulnerability Assessment',
    shortLabel: 'Vuln Assessment',
    description: 'Template-driven CVE checks, web & API DAST scanners, port discovery, HTTP probing, and intercepting proxies.',
  },
  {
    id: 'threat-detection',
    label: 'Threat Detection',
    shortLabel: 'Threat Detection',
    description: 'eBPF runtime threat sensors, SQL-powered endpoint telemetry, passive surface discovery, and threat intelligence.',
  },
  {
    id: 'digital-forensics',
    label: 'Digital Forensics',
    shortLabel: 'Digital Forensics',
    description: 'Disk and memory forensics platforms, endpoint DFIR collection, and timeline triage tooling.',
  },
  {
    id: 'reverse-engineering',
    label: 'Reverse Engineering',
    shortLabel: 'Reverse Eng',
    description: 'Decompilers, disassemblers, binary analysis suites, Android bytecode reversing, and hex editors.',
  },
  {
    id: 'malware-analysis',
    label: 'Malware Analysis',
    shortLabel: 'Malware Analysis',
    description: 'Pattern-matching engines, modern Rust YARA-X rule checking, and supply-chain capability analysis.',
  },
  {
    id: 'identity-security',
    label: 'Identity Security',
    shortLabel: 'Identity Security',
    description: 'Graph-based identity attack-path review and external adversary-emulation platform references (managed externally).',
  },
  {
    id: 'cloud-security',
    label: 'Cloud Security',
    shortLabel: 'Cloud Security',
    description: 'Multi-cloud posture audits, compliance assessments, and CIS Kubernetes benchmarking.',
  },
  {
    id: 'developer-security',
    label: 'Developer Security',
    shortLabel: 'Developer Security',
    description: 'SAST, IaC policy-as-code, secret detection, SBOM generation, container scanning, and software provenance.',
  },
  {
    id: 'osint-social',
    label: 'OSINT & Social Media Intelligence',
    shortLabel: 'OSINT & Social',
    description: 'Authorized public-information social media reconnaissance, metadata analysis, and research dossiers executed strictly locally.',
  },
  {
    id: 'ip-phone-email',
    label: 'IP, Phone & Email Intelligence',
    shortLabel: 'IP / Phone / Email',
    description: 'Non-AI ASN/RDAP mapping, phone numbering-plan inspection, email authentication & disposable checks, and public breach exposure verification.',
  },
];

export const EXECUTION_MODE_LABELS: Record<ArsenalExecutionMode, string> = {
  'cli-binary': 'Local CLI Binary',
  'native-gui': 'Native Desktop App',
  'docker-ready': 'CLI / Docker Container',
  'daemon-sensor': 'Sensor / Service Daemon',
  'library-cli': 'Library & CLI',
  'external-server': 'External Server Platform',
};

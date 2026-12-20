import type { ArsenalTool } from './arsenalTypes';

export const TOTAL_ARSENAL_PROJECTS = 50;
export const TOTAL_ARSENAL_COLLECTIONS = 10;
export const TOTAL_MCP_CLIENTS = 18;

export interface HomeMcpHighlight {
  id: string;
  name: string;
  monogram: string;
  configFormat: 'json' | 'jsonc' | 'toml' | 'yaml';
  transports: Array<'stdio' | 'streamable-http'>;
  status: 'verified' | 'supported' | 'experimental';
  description: string;
}

export const HOME_FEATURED_MCP_CLIENTS: HomeMcpHighlight[] = [
  {
    id: 'codex-cli',
    name: 'Codex CLI',
    monogram: 'CX',
    configFormat: 'toml',
    transports: ['stdio', 'streamable-http'],
    status: 'verified',
    description: 'Configure Credentia inside ~/.codex/config.toml or project .codex/config.toml over STDIO.',
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    monogram: 'CL',
    configFormat: 'json',
    transports: ['stdio'],
    status: 'verified',
    description: 'Connect Credentia locally via claude_desktop_config.json with zero open network ports.',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    monogram: 'CC',
    configFormat: 'json',
    transports: ['stdio', 'streamable-http'],
    status: 'verified',
    description: 'Register Credentia in project .mcp.json or via claude mcp add for terminal coding workflows.',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    monogram: 'OC',
    configFormat: 'jsonc',
    transports: ['stdio', 'streamable-http'],
    status: 'supported',
    description: 'Add Credentia under mcp.credentia in opencode.json for automated tool discovery.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    monogram: 'CR',
    configFormat: 'json',
    transports: ['stdio', 'streamable-http'],
    status: 'verified',
    description: 'Enable local STDIO MCP tools via ~/.cursor/mcp.json or workspace .cursor/mcp.json.',
  },
  {
    id: 'vscode-copilot',
    name: 'VS Code + Copilot',
    monogram: 'VS',
    configFormat: 'json',
    transports: ['stdio', 'streamable-http'],
    status: 'verified',
    description: 'Expose Credentia tools in VS Code Copilot Agent Mode using .vscode/mcp.json.',
  },
  {
    id: 'antigravity',
    name: 'Antigravity (CLI & Desktop)',
    monogram: 'AG',
    configFormat: 'json',
    transports: ['stdio', 'streamable-http'],
    status: 'supported',
    description: 'Replaces Gemini CLI. Reads global ~/.gemini/config/mcp_config.json or .agents/mcp_config.json.',
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    monogram: 'LM',
    configFormat: 'json',
    transports: ['stdio', 'streamable-http'],
    status: 'supported',
    description: 'Pair local open-weight models in LM Studio with Credentia via ~/.lmstudio/mcp.json.',
  },
];

export type HomeArsenalHighlight = Pick<
  ArsenalTool,
  'slug' | 'name' | 'monogram' | 'license' | 'techStack' | 'primaryCapability' | 'emerging2027' | 'icon'
>;

export const HOME_FEATURED_ARSENAL: HomeArsenalHighlight[] = [
  {
    slug: 'nuclei',
    name: 'Nuclei',
    monogram: 'NU',
    license: 'MIT',
    techStack: ['Go'],
    primaryCapability: 'Template-based vulnerability and misconfiguration scanning across HTTP, DNS, TCP, and SSL.',
    icon: { src: '/icons/arsenal/nuclei.png', compact: true },
  },
  {
    slug: 'osintgram',
    name: 'Osintgram',
    monogram: 'OG',
    license: 'GPL-3.0',
    techStack: ['Python 3.10+'],
    primaryCapability: 'Authorized public-info Instagram OSINT across 29 Base-mode commands with zero Ollama/AI required.',
    emerging2027: true,
    icon: { src: '/icons/arsenal/osintgram.png', compact: true },
  },
  {
    slug: 'wireshark',
    name: 'Wireshark',
    monogram: 'WS',
    license: 'GPL-2.0+',
    techStack: ['C', 'Qt'],
    primaryCapability: 'Deep packet capture, protocol dissection, and network troubleshooting across hundreds of protocols.',
    icon: { src: '/icons/arsenal/wireshark.svg', compact: true },
  },
  {
    slug: 'ghidra',
    name: 'Ghidra',
    monogram: 'GH',
    license: 'Apache-2.0',
    techStack: ['Java'],
    primaryCapability: 'Full-featured software reverse engineering suite with multi-architecture decompiler and scripting.',
    icon: { src: '/icons/arsenal/ghidra.png', compact: true },
  },
  {
    slug: 'trivy',
    name: 'Trivy',
    monogram: 'TR',
    license: 'Apache-2.0',
    techStack: ['Go'],
    primaryCapability: 'All-in-one scanner for container images, filesystems, Git repos, IaC misconfigs, and SBOMs.',
    icon: { src: '/icons/arsenal/trivy.svg', compact: true },
  },
  {
    slug: 'yara-x',
    name: 'YARA-X',
    monogram: 'YX',
    license: 'BSD-3-Clause',
    techStack: ['Rust'],
    primaryCapability: 'Modern VirusTotal Rust rewrite of YARA for faster, safer malware pattern matching.',
    emerging2027: true,
    icon: { src: '/icons/arsenal/yara.svg', invertInDark: true },
  },
  {
    slug: 'falco',
    name: 'Falco',
    monogram: 'FA',
    license: 'Apache-2.0',
    techStack: ['C++', 'eBPF'],
    primaryCapability: 'CNCF cloud-native runtime threat detection engine powered by eBPF kernel telemetry.',
    emerging2027: true,
    icon: { src: '/icons/arsenal/falco.svg', compact: true },
  },
  {
    slug: 'syft',
    name: 'Syft',
    monogram: 'SY',
    license: 'Apache-2.0',
    techStack: ['Go'],
    primaryCapability: 'Generates CycloneDX and SPDX Software Bills of Materials from containers and filesystems.',
    emerging2027: true,
    icon: { src: '/icons/arsenal/syft.png', compact: true },
  },
];

export type McpVendorGroup = 'OpenAI' | 'Anthropic' | 'Coding Agents' | 'Other AI Apps';

export type McpClientStatus = 'verified' | 'supported' | 'experimental';

export type McpConfigFormat = 'json' | 'jsonc' | 'toml' | 'yaml';

export interface McpClientGuide {
  id: string;
  name: string;
  shortName: string;
  vendor: McpVendorGroup;
  monogram: string;
  integrationType: string;
  status: McpClientStatus;
  statusNote: string;
  transports: Array<'stdio' | 'streamable-http'>;
  configFormat: McpConfigFormat;
  description: string;
  configPathUnix: string;
  configPathWindows: string;
  projectConfigPath?: string;
  configSnippetUnix: string;
  configSnippetWindows: string;
  installUnix: string;
  installWindows: string;
  startRestartVerifyUnix: string;
  startRestartVerifyWindows: string;
  removeUnix: string;
  removeWindows: string;
  setupScriptId?: string;
  restartRequiredOnCatalogChange: boolean;
  troubleshooting: string[];
  officialDocsNote: string;
}

const UNIX_SERVER = '/path/to/credentia/mcp/server.ts';
const UNIX_WS = '/path/to/your/workspace';
const WIN_SERVER = 'C:\\path\\to\\credentia\\mcp\\server.ts';
const WIN_WS = 'C:\\path\\to\\your\\workspace';

export const MCP_FUTURE_PACKAGE_NOTE =
  'Credentia is currently distributed as a local repository server (requires Node.js 22+ to run mcp/server.ts directly). A standalone published npm package is planned for a future release and is not yet published—do not install unverified third-party packages with similar names.';

export const MCP_CLIENT_GUIDES: McpClientGuide[] = [
  /* ------------------------------- OpenAI -------------------------------- */
  {
    id: 'chatgpt-desktop',
    name: 'ChatGPT Desktop',
    shortName: 'ChatGPT',
    vendor: 'OpenAI',
    monogram: 'OA',
    integrationType: 'Desktop App · Local STDIO / Remote HTTP',
    status: 'supported',
    statusNote:
      'Local stdio support uses the shared Codex configuration file where enabled; web ChatGPT requires a separately secured HTTPS Streamable HTTP endpoint.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'toml',
    description:
      'Connect Credentia locally via the shared Codex TOML configuration, or expose an opt-in authenticated Streamable HTTP endpoint when your plan enables custom MCP connectors.',
    configPathUnix: '~/.codex/config.toml',
    configPathWindows: '%USERPROFILE%\\.codex\\config.toml',
    configSnippetUnix: `[mcp_servers.credentia]
command = "node"
args = ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]`,
    configSnippetWindows: `[mcp_servers.credentia]
command = "node"
args = ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]`,
    installUnix: `# Option 1: Safe setup script (backs up existing config)
node scripts/mcp/setup.mjs --client chatgpt-desktop --workspace "${UNIX_WS}" --verify

# Option 2: Codex CLI (shares ~/.codex/config.toml)
codex mcp add credentia -- node "${UNIX_SERVER}" --workspace "${UNIX_WS}"`,
    installWindows: `# Option 1: Safe PowerShell setup script
.\\scripts\\mcp\\install.ps1 -Client chatgpt-desktop -Workspace "${WIN_WS}"

# Option 2: Codex CLI (shares config.toml)
codex mcp add credentia -- node "${WIN_SERVER}" --workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `# Verify Credentia MCP server health first
npm run mcp:check

# List configured servers and restart ChatGPT Desktop completely
codex mcp list`,
    startRestartVerifyWindows: `npm run mcp:check
codex mcp list
# Fully quit and reopen ChatGPT Desktop to refresh tool definitions.`,
    removeUnix: `node scripts/mcp/setup.mjs --client chatgpt-desktop --uninstall
# Or: codex mcp remove credentia`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client chatgpt-desktop -Uninstall`,
    setupScriptId: 'chatgpt-desktop',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Local stdio MCP servers require the desktop app build with local MCP enabled—the browser version of ChatGPT cannot spawn local Node processes.',
      'Ensure node resolves to Node.js 22+ in your desktop GUI PATH (on macOS/Linux GUI apps may not inherit nvm/asdf paths; pass the full binary path to node if needed).',
      'For remote HTTPS Streamable HTTP connections, never expose Credentia unauthenticated. Always set CREDENTIA_MCP_TOKEN behind a TLS reverse proxy.',
    ],
    officialDocsNote:
      'Public directory connectors require separate partner approval. Private local/developer mode uses TOML or secured Streamable HTTP.',
  },
  {
    id: 'codex-cli',
    name: 'OpenAI Codex CLI',
    shortName: 'Codex CLI',
    vendor: 'OpenAI',
    monogram: 'CX',
    integrationType: 'Terminal Agent · STDIO / HTTP',
    status: 'verified',
    statusNote: 'First-class MCP support via TOML configuration and codex mcp subcommands.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'toml',
    description:
      'Register Credentia with OpenAI Codex CLI to run security scans, certificate decoding, secret checks, and workspace file audits directly from the terminal.',
    configPathUnix: '~/.codex/config.toml',
    configPathWindows: '%USERPROFILE%\\.codex\\config.toml',
    projectConfigPath: '<project>/.codex/config.toml',
    configSnippetUnix: `[mcp_servers.credentia]
command = "node"
args = ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]`,
    configSnippetWindows: `[mcp_servers.credentia]
command = "node"
args = ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]`,
    installUnix: `codex mcp add credentia -- node "${UNIX_SERVER}" --workspace "${UNIX_WS}"`,
    installWindows: `codex mcp add credentia -- node "${WIN_SERVER}" --workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
codex mcp list
# Inside a Codex session, run /mcp to inspect connected tools.`,
    startRestartVerifyWindows: `npm run mcp:check
codex mcp list
# Inside a Codex session, run /mcp to inspect connected tools.`,
    removeUnix: `codex mcp remove credentia`,
    removeWindows: `codex mcp remove credentia`,
    setupScriptId: 'codex-cli',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Project-scoped .codex/config.toml overrides global ~/.codex/config.toml when the project is trusted.',
      'Use absolute paths for both mcp/server.ts and --workspace so Codex works from any directory.',
      'Restart the active Codex CLI session after adding or modifying tools so cached schemas reload.',
    ],
    officialDocsNote: 'Uses standard OpenAI Codex TOML [mcp_servers.<name>] schema.',
  },
  {
    id: 'codex-ide',
    name: 'Codex IDE Extension',
    shortName: 'Codex IDE',
    vendor: 'OpenAI',
    monogram: 'CI',
    integrationType: 'IDE Extension · Shared TOML Config',
    status: 'verified',
    statusNote: 'Shares ~/.codex/config.toml and project .codex/config.toml with Codex CLI.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'toml',
    description:
      'Use Credentia inside VS Code-based editors running the OpenAI Codex extension with zero duplicate setup.',
    configPathUnix: '~/.codex/config.toml',
    configPathWindows: '%USERPROFILE%\\.codex\\config.toml',
    projectConfigPath: '<project>/.codex/config.toml',
    configSnippetUnix: `[mcp_servers.credentia]
command = "node"
args = ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]`,
    configSnippetWindows: `[mcp_servers.credentia]
command = "node"
args = ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]`,
    installUnix: `node scripts/mcp/setup.mjs --client codex-ide --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client codex-ide -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Reload Window in VS Code (Cmd+Shift+P -> Developer: Reload Window)`,
    startRestartVerifyWindows: `npm run mcp:check
# Reload Window in VS Code (Ctrl+Shift+P -> Developer: Reload Window)`,
    removeUnix: `node scripts/mcp/setup.mjs --client codex-ide --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client codex-ide -Uninstall`,
    setupScriptId: 'codex-ide',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Confirm the Codex IDE extension reads the same home directory config as Codex CLI.',
      'Reload the editor window after updating config.toml or running npm run mcp:sync.',
    ],
    officialDocsNote: 'Shares MCP server configuration directly with Codex CLI.',
  },

  /* ------------------------------ Anthropic ------------------------------ */
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    shortName: 'Claude Desktop',
    vendor: 'Anthropic',
    monogram: 'CD',
    integrationType: 'Desktop App · Local STDIO',
    status: 'verified',
    statusNote: 'Full local STDIO MCP support via claude_desktop_config.json.',
    transports: ['stdio'],
    configFormat: 'json',
    description:
      'Run all 49 local Credentia security, file, document, developer, and workspace tools directly inside Claude Desktop with zero cloud uploads.',
    configPathUnix: '~/Library/Application Support/Claude/claude_desktop_config.json (macOS) | ~/.config/Claude/claude_desktop_config.json (Linux)',
    configPathWindows: '%APPDATA%\\Claude\\claude_desktop_config.json',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client claude-desktop --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client claude-desktop -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Completely quit (Cmd+Q) and reopen Claude Desktop, then check Settings -> Developer -> MCP servers.`,
    startRestartVerifyWindows: `npm run mcp:check
# Quit Claude Desktop from the system tray and reopen it, then inspect the tools icon.`,
    removeUnix: `node scripts/mcp/setup.mjs --client claude-desktop --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client claude-desktop -Uninstall`,
    setupScriptId: 'claude-desktop',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'GUI apps on macOS may not inherit your shell PATH—replace "node" with the output of "which node" (must be Node 22+).',
      'Always fully quit (not just close the window) Claude Desktop so the child STDIO server restarts and reloads updated schemas.',
      'Check Claude Desktop logs under ~/Library/Logs/Claude/mcp-server-credentia.log (macOS) or %APPDATA%\\Claude\\logs (Windows).',
    ],
    officialDocsNote: 'Standard Anthropic mcpServers JSON configuration.',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    shortName: 'Claude Code',
    vendor: 'Anthropic',
    monogram: 'CC',
    integrationType: 'Terminal Agent · STDIO / HTTP',
    status: 'verified',
    statusNote: 'Supports project .mcp.json, global config, claude mcp CLI, and dynamic tool list changes.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Add Credentia to Claude Code either per repository via .mcp.json or globally with one CLI command.',
    configPathUnix: '<project>/.mcp.json',
    configPathWindows: '<project>\\.mcp.json',
    projectConfigPath: '<project>/.mcp.json',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `# Recommended CLI registration
claude mcp add --transport stdio credentia -- node "${UNIX_SERVER}" --workspace "${UNIX_WS}"

# Or write project .mcp.json safely
node scripts/mcp/setup.mjs --client claude-code --workspace "${UNIX_WS}" --verify`,
    installWindows: `claude mcp add --transport stdio credentia -- node "${WIN_SERVER}" --workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `claude mcp list
claude mcp get credentia
# Inside Claude Code run /mcp to inspect tools and status.`,
    startRestartVerifyWindows: `claude mcp list
claude mcp get credentia`,
    removeUnix: `claude mcp remove credentia`,
    removeWindows: `claude mcp remove credentia`,
    setupScriptId: 'claude-code',
    restartRequiredOnCatalogChange: false,
    troubleshooting: [
      'Use --no-network if auditing air-gapped repositories.',
      'Project-level .mcp.json prompts for explicit user approval on first load for security.',
    ],
    officialDocsNote: 'Supports notifications/tools/list_changed when the server reloads catalog definitions.',
  },

  /* --------------------------- AI Coding Agents -------------------------- */
  {
    id: 'opencode',
    name: 'OpenCode',
    shortName: 'OpenCode',
    vendor: 'Coding Agents',
    monogram: 'OC',
    integrationType: 'Terminal Agent · JSON / JSONC',
    status: 'verified',
    statusNote: 'Verified mcp.servers local command array format in opencode.json / opencode.jsonc.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'jsonc',
    description:
      'Wire Credentia into OpenCode using its native local MCP command array configuration globally or per workspace.',
    configPathUnix: '~/.config/opencode/opencode.json',
    configPathWindows: '%USERPROFILE%\\.config\\opencode\\opencode.json',
    projectConfigPath: '<project>/opencode.json',
    configSnippetUnix: `{
  "mcp": {
    "servers": {
      "credentia": {
        "type": "local",
        "command": ["node", "${UNIX_SERVER}", "--workspace", "${UNIX_WS}"],
        "disabled": false
      }
    }
  }
}`,
    configSnippetWindows: `{
  "mcp": {
    "servers": {
      "credentia": {
        "type": "local",
        "command": ["node", "${WIN_SERVER}", "--workspace", "${WIN_WS}"],
        "disabled": false
      }
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client opencode --workspace "${UNIX_WS}" --verify
# Or CLI: opencode mcp add credentia -- node "${UNIX_SERVER}" --workspace "${UNIX_WS}"`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client opencode -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `opencode mcp list
opencode mcp debug credentia`,
    startRestartVerifyWindows: `opencode mcp list
opencode mcp debug credentia`,
    removeUnix: `node scripts/mcp/setup.mjs --client opencode --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client opencode -Uninstall`,
    setupScriptId: 'opencode',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'OpenCode uses "command" as a JSON array (executable + args), not separate command/args fields.',
      'If you keep comments in opencode.jsonc, edit manually rather than running the strict JSON setup script.',
    ],
    officialDocsNote: 'Verified OpenCode mcp.servers local configuration format.',
  },
  {
    id: 'hermes-agent',
    name: 'Hermes Agent',
    shortName: 'Hermes',
    vendor: 'Coding Agents',
    monogram: 'HM',
    integrationType: 'Terminal Agent · YAML Config',
    status: 'experimental',
    statusNote: 'Nous Research Hermes Agent supports YAML mcp_servers entries and /reload-mcp; marked experimental until tested across every release.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'yaml',
    description:
      'Connect Credentia to Hermes Agent using ~/.hermes/config.yaml so autonomous terminal sessions can call local read-only security diagnostics.',
    configPathUnix: '~/.hermes/config.yaml',
    configPathWindows: '%USERPROFILE%\\.hermes\\config.yaml',
    configSnippetUnix: `mcp_servers:
  credentia:
    command: "node"
    args:
      - "${UNIX_SERVER}"
      - "--workspace"
      - "${UNIX_WS}"
    enabled: true`,
    configSnippetWindows: `mcp_servers:
  credentia:
    command: "node"
    args:
      - "${WIN_SERVER}"
      - "--workspace"
      - "${WIN_WS}"
    enabled: true`,
    installUnix: `node scripts/mcp/setup.mjs --client hermes-agent --workspace "${UNIX_WS}" --verify
# Or CLI: hermes mcp add credentia --command node --args "${UNIX_SERVER}" "--workspace" "${UNIX_WS}"`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client hermes-agent -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Inside Hermes Agent run:
/reload-mcp`,
    startRestartVerifyWindows: `npm run mcp:check
# Inside Hermes Agent run:
/reload-mcp`,
    removeUnix: `node scripts/mcp/setup.mjs --client hermes-agent --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client hermes-agent -Uninstall`,
    setupScriptId: 'hermes-agent',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Avoid duplicate top-level "mcp_servers:" keys in YAML—if one already exists, merge only the indented "credentia:" block inside it.',
      'Keep --allow-writes off for autonomous agent loops unless you explicitly require confirmed workspace edits.',
    ],
    officialDocsNote: 'Uses Hermes Agent YAML mcp_servers mapping.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    shortName: 'Cursor',
    vendor: 'Coding Agents',
    monogram: 'CR',
    integrationType: 'AI Code Editor · Global / Project JSON',
    status: 'verified',
    statusNote: 'Standard mcpServers JSON configuration in ~/.cursor/mcp.json or <project>/.cursor/mcp.json.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Give Cursor Composer and Agent Mode direct access to Credentia’s offline code scanner, secret scanner, CSP/CORS auditors, and file inspectors.',
    configPathUnix: '~/.cursor/mcp.json',
    configPathWindows: '%USERPROFILE%\\.cursor\\mcp.json',
    projectConfigPath: '<project>/.cursor/mcp.json',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client cursor --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client cursor -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Open Cursor Settings -> Tools & MCP -> click Refresh next to "credentia".`,
    startRestartVerifyWindows: `npm run mcp:check
# Open Cursor Settings -> Tools & MCP -> click Refresh next to "credentia".`,
    removeUnix: `node scripts/mcp/setup.mjs --client cursor --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client cursor -Uninstall`,
    setupScriptId: 'cursor',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'A red dot in Cursor’s MCP panel usually means Node.js is below v22 or the path to mcp/server.ts is relative instead of absolute.',
      'Click the toggle off/on or restart Cursor after updating tool schemas.',
    ],
    officialDocsNote: 'Standard Cursor ~/.cursor/mcp.json schema.',
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    shortName: 'Windsurf',
    vendor: 'Coding Agents',
    monogram: 'WS',
    integrationType: 'AI Code Editor · Global JSON',
    status: 'verified',
    statusNote: 'Standard mcpServers configuration in ~/.codeium/windsurf/mcp_config.json.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Equip Windsurf Cascade with Credentia’s local cybersecurity, cryptography, and structured file analysis utilities.',
    configPathUnix: '~/.codeium/windsurf/mcp_config.json',
    configPathWindows: '%USERPROFILE%\\.codeium\\windsurf\\mcp_config.json',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client windsurf --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client windsurf -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Open Windsurf -> Cascade -> MCP icon -> Refresh.`,
    startRestartVerifyWindows: `npm run mcp:check
# Open Windsurf -> Cascade -> MCP icon -> Refresh.`,
    removeUnix: `node scripts/mcp/setup.mjs --client windsurf --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client windsurf -Uninstall`,
    setupScriptId: 'windsurf',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Ensure no syntax errors or trailing commas exist in mcp_config.json.',
      'Pass --no-network if your organization blocks outbound DoH/HTTP probes from editor tools.',
    ],
    officialDocsNote: 'Standard Windsurf mcp_config.json schema.',
  },
  {
    id: 'cline',
    name: 'Cline',
    shortName: 'Cline',
    vendor: 'Coding Agents',
    monogram: 'CL',
    integrationType: 'VS Code Extension · UI Managed JSON',
    status: 'verified',
    statusNote: 'Managed via Cline’s MCP Servers panel (Configure MCP Servers button opens cline_mcp_settings.json).',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Add Credentia to Cline inside VS Code for automated secret scanning, HTTP header audits, and safe file inspection during coding tasks.',
    configPathUnix: 'Cline panel -> MCP Servers -> Installed -> Configure MCP Servers (cline_mcp_settings.json)',
    configPathWindows: 'Cline panel -> MCP Servers -> Installed -> Configure MCP Servers (cline_mcp_settings.json)',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"],
      "disabled": false,
      "autoApprove": []
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"],
      "disabled": false,
      "autoApprove": []
    }
  }
}`,
    installUnix: `# Open VS Code -> Cline -> MCP Servers -> Configure MCP Servers
# Paste the JSON entry into "mcpServers" and save.`,
    installWindows: `# Open VS Code -> Cline -> MCP Servers -> Configure MCP Servers
# Paste the JSON entry into "mcpServers" and save.`,
    startRestartVerifyUnix: `npm run mcp:check
# Save cline_mcp_settings.json; Cline hot-reloads and lists 49 Credentia tools.`,
    startRestartVerifyWindows: `npm run mcp:check
# Save cline_mcp_settings.json; Cline hot-reloads and lists 49 Credentia tools.`,
    removeUnix: `# Delete the "credentia" block in cline_mcp_settings.json and save.`,
    removeWindows: `# Delete the "credentia" block in cline_mcp_settings.json and save.`,
    restartRequiredOnCatalogChange: false,
    troubleshooting: [
      'Leave "autoApprove": [] empty initially so write or live network tools require your explicit approval.',
      'VS Code extension storage path varies across Insiders, VSCodium, and Cursor—always open the file from Cline’s own Configure button.',
    ],
    officialDocsNote: 'Cline supports standard mcpServers JSON with optional disabled/autoApprove arrays.',
  },
  {
    id: 'roo-code',
    name: 'Roo Code',
    shortName: 'Roo Code',
    vendor: 'Coding Agents',
    monogram: 'RC',
    integrationType: 'VS Code Extension · Project / Global JSON',
    status: 'verified',
    statusNote: 'Supports both global MCP settings and project-scoped .roo/mcp.json.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Use Credentia inside Roo Code across Architect, Code, and Debug modes via standard mcpServers JSON.',
    configPathUnix: '<project>/.roo/mcp.json (or Roo Code panel -> Edit Global MCP)',
    configPathWindows: '<project>\\.roo\\mcp.json (or Roo Code panel -> Edit Global MCP)',
    projectConfigPath: '<project>/.roo/mcp.json',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"],
      "alwaysAllow": []
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"],
      "alwaysAllow": []
    }
  }
}`,
    installUnix: `# Create .roo/mcp.json in your project root or click Edit Global MCP in Roo Code Settings.`,
    installWindows: `# Create .roo\\mcp.json in your project root or click Edit Global MCP in Roo Code Settings.`,
    startRestartVerifyUnix: `npm run mcp:check
# Roo Code automatically reloads .roo/mcp.json on save.`,
    startRestartVerifyWindows: `npm run mcp:check
# Roo Code automatically reloads .roo\\mcp.json on save.`,
    removeUnix: `# Remove the "credentia" object from .roo/mcp.json or Global MCP settings.`,
    removeWindows: `# Remove the "credentia" object from .roo\\mcp.json or Global MCP settings.`,
    restartRequiredOnCatalogChange: false,
    troubleshooting: [
      'Keep "alwaysAllow": [] empty for write operations and live network lookups.',
      'Confirm Node 22+ is on the VS Code extension host PATH.',
    ],
    officialDocsNote: 'Supports project-scoped .roo/mcp.json and global Roo MCP settings.',
  },
  {
    id: 'continue',
    name: 'Continue',
    shortName: 'Continue',
    vendor: 'Coding Agents',
    monogram: 'CN',
    integrationType: 'IDE Extension · YAML mcpServers Block',
    status: 'supported',
    statusNote: 'Modern Continue uses ~/.continue/config.yaml (or .continue/mcpServers/*.yaml).',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'yaml',
    description:
      'Add Credentia to Continue’s agent mode in VS Code or JetBrains IDEs using a dedicated YAML file.',
    configPathUnix: '~/.continue/mcpServers/credentia.yaml (or ~/.continue/config.yaml)',
    configPathWindows: '%USERPROFILE%\\.continue\\mcpServers\\credentia.yaml',
    projectConfigPath: '<project>/.continue/mcpServers/credentia.yaml',
    configSnippetUnix: `name: Credentia MCP
version: 1.0.0
schema: v1
mcpServers:
  - name: credentia
    command: node
    args:
      - "${UNIX_SERVER}"
      - "--workspace"
      - "${UNIX_WS}"`,
    configSnippetWindows: `name: Credentia MCP
version: 1.0.0
schema: v1
mcpServers:
  - name: credentia
    command: node
    args:
      - "${WIN_SERVER}"
      - "--workspace"
      - "${WIN_WS}"`,
    installUnix: `mkdir -p ~/.continue/mcpServers
# Save the YAML block above to ~/.continue/mcpServers/credentia.yaml`,
    installWindows: `New-Item -ItemType Directory -Force "$env:USERPROFILE\\.continue\\mcpServers" | Out-Null
# Save the YAML block above to %USERPROFILE%\\.continue\\mcpServers\\credentia.yaml`,
    startRestartVerifyUnix: `npm run mcp:check
# Reload Continue Agent Mode and open the Tools icon to confirm connection.`,
    startRestartVerifyWindows: `npm run mcp:check
# Reload Continue Agent Mode and open the Tools icon to confirm connection.`,
    removeUnix: `rm ~/.continue/mcpServers/credentia.yaml`,
    removeWindows: `Remove-Item "$env:USERPROFILE\\.continue\\mcpServers\\credentia.yaml"`,
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'MCP tools are active in Continue Agent Mode (not plain inline autocomplete).',
      'YAML indentation must use spaces, never tabs.',
    ],
    officialDocsNote: 'Uses Continue schema: v1 mcpServers YAML block format.',
  },
  {
    id: 'zed',
    name: 'Zed',
    shortName: 'Zed',
    vendor: 'Coding Agents',
    monogram: 'ZD',
    integrationType: 'Code Editor · context_servers JSON',
    status: 'supported',
    statusNote: 'Zed uses the "context_servers" key inside settings.json with command.path/args.',
    transports: ['stdio'],
    configFormat: 'json',
    description:
      'Integrate Credentia into Zed’s Assistant Panel as a local context server using Zed’s native command object schema.',
    configPathUnix: '~/.config/zed/settings.json',
    configPathWindows: '%APPDATA%\\Zed\\settings.json',
    projectConfigPath: '<project>/.zed/settings.json',
    configSnippetUnix: `{
  "context_servers": {
    "credentia": {
      "command": {
        "path": "node",
        "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"],
        "env": {}
      }
    }
  }
}`,
    configSnippetWindows: `{
  "context_servers": {
    "credentia": {
      "command": {
        "path": "node",
        "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"],
        "env": {}
      }
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client zed --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client zed -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Open Zed Assistant Settings -> MCP Servers and verify the green indicator next to credentia.`,
    startRestartVerifyWindows: `npm run mcp:check
# Open Zed Assistant Settings -> MCP Servers and verify credentia is running.`,
    removeUnix: `node scripts/mcp/setup.mjs --client zed --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client zed -Uninstall`,
    setupScriptId: 'zed',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Zed calls MCP servers "context_servers" and expects "command": { "path": ..., "args": [...] } instead of top-level command/args.',
      'If settings.json contains JSONC comments, merge the context_servers entry manually instead of using the strict JSON script.',
    ],
    officialDocsNote: 'Verified Zed context_servers settings.json schema.',
  },
  {
    id: 'vscode-copilot',
    name: 'VS Code (GitHub Copilot)',
    shortName: 'VS Code Copilot',
    vendor: 'Coding Agents',
    monogram: 'VS',
    integrationType: 'IDE · .vscode/mcp.json (servers key)',
    status: 'verified',
    statusNote: 'VS Code native MCP uses the "servers" key with explicit "type": "stdio".',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Expose Credentia directly to GitHub Copilot Agent Mode inside VS Code using a workspace .vscode/mcp.json file.',
    configPathUnix: '<project>/.vscode/mcp.json',
    configPathWindows: '<project>\\.vscode\\mcp.json',
    projectConfigPath: '<project>/.vscode/mcp.json',
    configSnippetUnix: `{
  "servers": {
    "credentia": {
      "type": "stdio",
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "servers": {
    "credentia": {
      "type": "stdio",
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client vscode-copilot --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client vscode-copilot -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Open .vscode/mcp.json and click the inline "Start" lens above "credentia", then switch Copilot Chat to Agent Mode.`,
    startRestartVerifyWindows: `npm run mcp:check
# Open .vscode\\mcp.json and click the inline "Start" lens above "credentia".`,
    removeUnix: `node scripts/mcp/setup.mjs --client vscode-copilot --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client vscode-copilot -Uninstall`,
    setupScriptId: 'vscode-copilot',
    restartRequiredOnCatalogChange: false,
    troubleshooting: [
      'VS Code uses "servers" (not "mcpServers") inside .vscode/mcp.json.',
      'Use Copilot Agent Mode (not Ask/Edit) to invoke MCP tools.',
      'You can click inline Start / Stop / Restart / More lenses right inside .vscode/mcp.json.',
    ],
    officialDocsNote: 'Verified VS Code .vscode/mcp.json native MCP schema.',
  },

  /* ---------------------------- Other AI Apps ---------------------------- */
  {
    id: 'antigravity',
    name: 'Antigravity (CLI & Desktop)',
    shortName: 'Antigravity',
    vendor: 'Other AI Apps',
    monogram: 'AG',
    integrationType: 'CLI & Desktop App · mcp_config.json',
    status: 'verified',
    statusNote: 'Replaces Gemini CLI. Reads global ~/.gemini/config/mcp_config.json or workspace .agents/mcp_config.json.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Register Credentia with Google Antigravity (CLI and Desktop App, which replaced Gemini CLI) so agent workflows can run local security audits, log parsing, CIDR calculations, and file checks.',
    configPathUnix: '~/.gemini/config/mcp_config.json',
    configPathWindows: '%USERPROFILE%\\.gemini\\config\\mcp_config.json',
    projectConfigPath: '<project>/.agents/mcp_config.json',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client antigravity --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client antigravity -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Inside Antigravity CLI run:
/mcp`,
    startRestartVerifyWindows: `npm run mcp:check
# Inside Antigravity CLI run:
/mcp`,
    removeUnix: `node scripts/mcp/setup.mjs --client antigravity --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client antigravity -Uninstall`,
    setupScriptId: 'antigravity',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Legacy ~/.gemini/antigravity/mcp_config.json and ~/.gemini/settings.json paths are deprecated — use ~/.gemini/config/mcp_config.json.',
      'Run /mcp inside Antigravity CLI or check Plugins → Installed → MCP Servers in the Desktop App to verify connection status.',
      'Use <workspace>/.agents/mcp_config.json to pin --workspace per repository.',
    ],
    officialDocsNote: 'Verified Google Antigravity ~/.gemini/config/mcp_config.json & .agents/mcp_config.json schema (supports command/args STDIO and serverUrl Streamable HTTP).',
  },
  {
    id: 'anythingllm',
    name: 'AnythingLLM',
    shortName: 'AnythingLLM',
    vendor: 'Other AI Apps',
    monogram: 'AL',
    integrationType: 'Desktop / Docker · Plugins JSON',
    status: 'supported',
    statusNote: 'Reads anythingllm_mcp_servers.json from storage/plugins; refresh via Agent Skills UI.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Give AnythingLLM @agent sessions offline access to Credentia’s defensive security and file analysis utilities.',
    configPathUnix: '~/Library/Application Support/anythingllm-desktop/storage/plugins/anythingllm_mcp_servers.json (macOS) | ~/.config/anythingllm-desktop/storage/plugins/anythingllm_mcp_servers.json (Linux)',
    configPathWindows: '%APPDATA%\\anythingllm-desktop\\storage\\plugins\\anythingllm_mcp_servers.json',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client anythingllm --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client anythingllm -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Open AnythingLLM -> Settings -> Agent Skills -> MCP Servers -> click Refresh.`,
    startRestartVerifyWindows: `npm run mcp:check
# Open AnythingLLM -> Settings -> Agent Skills -> MCP Servers -> click Refresh.`,
    removeUnix: `node scripts/mcp/setup.mjs --client anythingllm --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client anythingllm -Uninstall`,
    setupScriptId: 'anythingllm',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'For Docker deployments, place anythingllm_mcp_servers.json under <STORAGE_LOCATION>/plugins/ and ensure Node.js 22+ is available inside the container or connect via secured Streamable HTTP.',
      'Click Refresh on the Agent Skills screen after changing the file.',
    ],
    officialDocsNote: 'Uses AnythingLLM storage/plugins/anythingllm_mcp_servers.json.',
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    shortName: 'LM Studio',
    vendor: 'Other AI Apps',
    monogram: 'LM',
    integrationType: 'Local LLM App · ~/.lmstudio/mcp.json',
    status: 'supported',
    statusNote: 'Supported via Program/Developer tab -> Install -> Edit mcp.json.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Pair local open-weight models inside LM Studio with Credentia’s 100% local MCP tools for completely offline security and developer workflows.',
    configPathUnix: '~/.lmstudio/mcp.json',
    configPathWindows: '%USERPROFILE%\\.lmstudio\\mcp.json',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `node scripts/mcp/setup.mjs --client lm-studio --workspace "${UNIX_WS}" --verify`,
    installWindows: `.\\scripts\\mcp\\install.ps1 -Client lm-studio -Workspace "${WIN_WS}"`,
    startRestartVerifyUnix: `npm run mcp:check
# Open LM Studio -> Program tab -> Install -> Edit mcp.json to confirm credentia is enabled.`,
    startRestartVerifyWindows: `npm run mcp:check
# Open LM Studio -> Program tab -> Install -> Edit mcp.json to confirm credentia is enabled.`,
    removeUnix: `node scripts/mcp/setup.mjs --client lm-studio --uninstall`,
    removeWindows: `.\\scripts\\mcp\\install.ps1 -Client lm-studio -Uninstall`,
    setupScriptId: 'lm-studio',
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Select a tool-calling capable local model inside LM Studio so it can emit valid MCP tool calls.',
      'Older LM Studio builds may store config under ~/.cache/lm-studio/mcp.json; pass --config-path if needed.',
    ],
    officialDocsNote: 'Uses LM Studio native mcp.json configuration.',
  },
  {
    id: 'generic-mcp',
    name: 'Other Compatible MCP Clients',
    shortName: 'Generic MCP',
    vendor: 'Other AI Apps',
    monogram: 'MP',
    integrationType: 'Any MCP Client · STDIO / Streamable HTTP',
    status: 'supported',
    statusNote: 'Compatible with any client implementing MCP protocol 2024-11-05 through 2025-11-25.',
    transports: ['stdio', 'streamable-http'],
    configFormat: 'json',
    description:
      'Use Credentia with custom agents, Python/TypeScript MCP SDKs, MCP Inspector, or any future MCP-compliant desktop/CLI client.',
    configPathUnix: 'Client-specific MCP configuration file',
    configPathWindows: 'Client-specific MCP configuration file',
    configSnippetUnix: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${UNIX_SERVER}", "--workspace", "${UNIX_WS}"]
    }
  }
}`,
    configSnippetWindows: `{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["${WIN_SERVER}", "--workspace", "${WIN_WS}"]
    }
  }
}`,
    installUnix: `# Run directly over STDIO (default):
node "${UNIX_SERVER}" --workspace "${UNIX_WS}"

# Or run secured local Streamable HTTP (opt-in):
CREDENTIA_MCP_TOKEN="replace-with-random-32-char-secret" npm run mcp:http`,
    installWindows: `# Run directly over STDIO (default):
node "${WIN_SERVER}" --workspace "${WIN_WS}"

# Or run secured local Streamable HTTP (opt-in):
$env:CREDENTIA_MCP_TOKEN = "replace-with-random-32-char-secret"
npm run mcp:http`,
    startRestartVerifyUnix: `# Self-check JSON output:
npm run mcp:check

# Interactive MCP Inspector:
npx @modelcontextprotocol/inspector node mcp/server.ts --workspace "${UNIX_WS}"`,
    startRestartVerifyWindows: `npm run mcp:check
npx @modelcontextprotocol/inspector node mcp/server.ts --workspace "${WIN_WS}"`,
    removeUnix: `# Remove the "credentia" entry from your client configuration and stop any background HTTP process.`,
    removeWindows: `# Remove the "credentia" entry from your client configuration and stop any background HTTP process.`,
    restartRequiredOnCatalogChange: true,
    troubleshooting: [
      'Streamable HTTP transport binds strictly to 127.0.0.1 by default and requires CREDENTIA_MCP_TOKEN (minimum 16 chars) as a Bearer header.',
      'Use --no-network for offline environments and omit --allow-writes unless confirmed workspace writes are required.',
    ],
    officialDocsNote: 'Implements MCP JSON-RPC 2.0 protocol versions 2025-11-25, 2025-06-18, 2025-03-26, and 2024-11-05.',
  },
];

export const MCP_VENDOR_GROUPS: McpVendorGroup[] = [
  'OpenAI',
  'Anthropic',
  'Coding Agents',
  'Other AI Apps',
];

export function getMcpClientById(id: string): McpClientGuide | undefined {
  return MCP_CLIENT_GUIDES.find((c) => c.id === id);
}

export const MCP_TROUBLESHOOTING_ITEMS = [
  {
    id: 'node-version',
    title: 'Server exits immediately with SyntaxError or "ERR_UNKNOWN_FILE_EXTENSION"',
    cause: 'Credentia runs TypeScript natively without a build step, which requires Node.js 22+.',
    fix: 'Verify with `node -v`. Upgrade to Node.js 22 LTS or newer, and ensure your AI client GUI resolves that same binary path (run `which node` or `where.exe node`).',
  },
  {
    id: 'path-not-found',
    title: 'Client reports "ENOENT" or cannot locate mcp/server.ts',
    cause: 'Relative paths fail when desktop apps launch from a different working directory.',
    fix: 'Always specify the full absolute path to both `mcp/server.ts` and `--workspace` in your client configuration.',
  },
  {
    id: 'stale-tools',
    title: 'Newly added Credentia tools do not appear in the client',
    cause: 'Many desktop clients cache tool definitions until restarted or reloaded.',
    fix: 'Run `npm run mcp:sync` to update the manifest, then fully quit and reopen the client (or run `/mcp` / `/reload-mcp` / click Refresh depending on the client).',
  },
  {
    id: 'workspace-denied',
    title: 'Tool returns "Path escapes the approved workspace directory"',
    cause: 'Strict workspace containment blocks `..` traversals, null bytes, and symlinks pointing outside `--workspace`.',
    fix: 'Move the file inside the approved workspace directory or restart the MCP server with `--workspace` pointing to the intended folder.',
  },
  {
    id: 'writes-blocked',
    title: 'workspace.write_file fails with PERMISSION_DENIED',
    cause: 'Writes are disabled by default for least-privilege safety, and always require explicit confirmation.',
    fix: 'Only if you want edits, add `--allow-writes` to the server args AND pass `confirmed: true` in the tool call.',
  },
  {
    id: 'network-ssrf',
    title: 'network.check_headers or network.dns_lookup refuses a target URL',
    cause: 'SSRF protection blocks localhost, private RFC1918/ULA ranges, link-local addresses, and cloud metadata endpoints—or `--no-network` is enabled.',
    fix: 'Only pass public hostnames/domains. If offline mode is active, remove `--no-network` from server args.',
  },
  {
    id: 'http-auth',
    title: 'Streamable HTTP returns 401 Unauthorized or 403 Forbidden Origin',
    cause: 'Opt-in HTTP transport requires `Authorization: Bearer <CREDENTIA_MCP_TOKEN>` (16+ chars) and rejects untrusted browser Origin headers.',
    fix: 'Export `CREDENTIA_MCP_TOKEN` before launching `npm run mcp:http`, send the Bearer header from your client, and restrict `CREDENTIA_MCP_ALLOWED_ORIGINS` only to trusted local origins.',
  },
  {
    id: 'json-error',
    title: 'Setup script aborts with "Existing config is not valid JSON"',
    cause: 'The target config file has syntax errors or JSONC comments.',
    fix: 'Credentia never overwrites a file it cannot parse safely. Fix the syntax error (or add the block manually for JSONC files) and retry.',
  },
];

export const MCP_CHANGELOG_ENTRIES = [
  {
    version: '1.0.0',
    date: '2026-12-20',
    title: 'Universal AI Agent & MCP Integration Hub Launch',
    status: 'Current',
    highlights: [
      'Launched central zero-dependency `credentia-mcp` server supporting STDIO (default) and opt-in authenticated Streamable HTTP.',
      'Exposed 49 functional tools across 8 namespaces (`security.*`, `files.*`, `documents.*`, `images.*`, `developer.*`, `text.*`, `network.*`, `workspace.*`) with 100% coverage accounting for all 50 web tools (6 honestly marked browser-only).',
      'Added SHA-256 canonical schema hashing via `npm run mcp:sync` producing `mcp/compatibility-manifest.json` and frontend diagnostics snapshot.',
      'Added cross-platform safe setup scripts (`setup.mjs`, `install.ps1`, `install.sh`) with JSON validation, timestamped backups, merge preservation, dry-run, and uninstall support.',
      'Published copy-ready setup guides for 18 AI applications across OpenAI, Anthropic, AI coding agents, and local LLM tools.',
    ],
  },
];

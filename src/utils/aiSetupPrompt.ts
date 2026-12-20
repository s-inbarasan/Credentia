import type { McpClientGuide } from '../data/mcpClients';
import mcpManifest from '../data/mcpManifest.generated.json' with { type: 'json' };

export type SetupOsPreference = 'unix' | 'windows';

const DEFAULT_ORIGIN = 'https://credentia-hq.vercel.app';

/**
 * Generates an AI-assistant-ready Markdown automation prompt containing the
 * complete setup guide content, exact config paths, safe merge instructions,
 * verification commands, rollback steps, and troubleshooting context for an
 * individual AI client. Users copy this with one click and paste it directly
 * to their AI assistant to automate configuration and verification.
 */
export function buildClientAiSetupPrompt(
  client: McpClientGuide,
  preferredOs: SetupOsPreference = 'unix',
  siteOrigin: string = DEFAULT_ORIGIN
): string {
  const primaryOsLabel = preferredOs === 'windows' ? 'Windows PowerShell' : 'macOS & Linux';
  const secondaryOsLabel = preferredOs === 'windows' ? 'macOS & Linux' : 'Windows PowerShell';

  const primaryPath = preferredOs === 'windows' ? client.configPathWindows : client.configPathUnix;
  const secondaryPath = preferredOs === 'windows' ? client.configPathUnix : client.configPathWindows;

  const primarySnippet = preferredOs === 'windows' ? client.configSnippetWindows : client.configSnippetUnix;
  const secondarySnippet = preferredOs === 'windows' ? client.configSnippetUnix : client.configSnippetWindows;

  const primaryInstall = preferredOs === 'windows' ? client.installWindows : client.installUnix;
  const secondaryInstall = preferredOs === 'windows' ? client.installUnix : client.installWindows;

  const primaryVerify =
    preferredOs === 'windows' ? client.startRestartVerifyWindows : client.startRestartVerifyUnix;
  const secondaryVerify =
    preferredOs === 'windows' ? client.startRestartVerifyUnix : client.startRestartVerifyWindows;

  const primaryRemove = preferredOs === 'windows' ? client.removeWindows : client.removeUnix;
  const secondaryRemove = preferredOs === 'windows' ? client.removeUnix : client.removeWindows;

  const primaryLang = preferredOs === 'windows' ? 'powershell' : 'bash';
  const secondaryLang = preferredOs === 'windows' ? 'bash' : 'powershell';

  const namespaces = Object.entries(mcpManifest.namespaceCounts as Record<string, number>)
    .map(([ns, count]) => `${ns} (${count})`)
    .join(', ');

  return `# Automated Setup & Verification Task: Credentia MCP for ${client.name}

You are assisting the user in configuring and verifying the **Credentia MCP server (\`credentia-mcp\`)** for **${client.name}** (${client.vendor}).
Execute steps carefully, verify every prerequisite and written file, preserve all existing MCP configurations, and report exact verification results back to the user.

## 1. Execution Rules & Safety Invariants (Mandatory)
1. **Verify prerequisites first**: Check \`node -v\` (requires **Node.js >= 22.0.0**) and confirm the local Credentia repository path containing \`mcp/server.ts\`. Do not install unverified third-party npm packages with similar names.
2. **Resolve real absolute paths**: Always replace placeholder paths (\`/path/to/credentia/mcp/server.ts\`, \`C:\\path\\to\\credentia\\mcp\\server.ts\`, and \`/path/to/your/workspace\`) with actual resolved absolute paths on the user's machine.
3. **Never overwrite unrelated configs**: If the target config file already exists, create a timestamped backup first (or pass \`--dry-run\` / let \`scripts/mcp/setup.mjs\` merge and back up automatically) and preserve all existing MCP servers and unrelated settings.
4. **Keep read-only defaults**: Run \`credentia-mcp\` in read-only mode over **STDIO** by default. Only add \`--allow-writes\` if the user explicitly requests confirmed file edits, or \`--no-network\` if offline-only mode is requested.
5. **Verify end-to-end before finishing**: Run \`npm run mcp:check\`, validate the written ${client.configFormat.toUpperCase()} syntax, test tool discovery (\`${mcpManifest.totalMcpTools}\` tools across 8 namespaces), and advise restarting ${client.name} if required.

## 2. Target Client Reference (${client.name})
- **Client Name**: ${client.name} (\`${client.id}\`)
- **Vendor**: ${client.vendor}
- **Integration Type**: ${client.integrationType}
- **Config Format**: ${client.configFormat.toUpperCase()}
- **Supported Transports**: ${client.transports.join(', ')}
- **Status**: ${client.status} — ${client.statusNote}
- **Project-Scoped Config**: ${client.projectConfigPath ?? 'None documented (global user config)'}
- **Catalog Reload Behavior**: ${client.restartRequiredOnCatalogChange ? `Restart ${client.name} completely after adding or updating MCP tools.` : 'Supports dynamic tool reloading.'}
- **Guide URL**: ${siteOrigin}/integrations/clients/${client.id}
- **Documentation Note**: ${client.officialDocsNote}
- **Summary**: ${client.description}

## 3. Credentia MCP Server Capabilities
- **Server Version**: \`credentia-mcp\` v${mcpManifest.serverVersion} (zero extra npm dependencies)
- **Catalog Hash**: \`${mcpManifest.catalogHash}\`
- **Exposed Tools**: ${mcpManifest.totalMcpTools} tools across 8 namespaces: ${namespaces}
- **Browser-Only Boundary**: ${mcpManifest.browserOnlyCount} web utilities requiring Canvas, Web Audio, or Navigator APIs remain browser-only.
- **Discovery Endpoints**: \`${siteOrigin}/.well-known/ard.json\` · \`${siteOrigin}/.well-known/mcp-server-card.json\` · \`${siteOrigin}/llms.txt\`

## 4. Primary Setup (${primaryOsLabel})

### 4.1 Exact Configuration Path
\`${primaryPath}\`${client.projectConfigPath ? `\n- Project-scoped alternative: \`${client.projectConfigPath}\`` : ''}

### 4.2 Configuration Entry (${client.configFormat.toUpperCase()})
Merge this block into \`${primaryPath}\` with real absolute paths:
\`\`\`${client.configFormat}
${primarySnippet}
\`\`\`

### 4.3 Automated Installation Command
\`\`\`${primaryLang}
${primaryInstall}
\`\`\`

### 4.4 Start, Restart & Verify Commands
\`\`\`${primaryLang}
${primaryVerify}
\`\`\`

### 4.5 Removal / Rollback Command (Preserves Other Servers)
\`\`\`${primaryLang}
${primaryRemove}
\`\`\`

## 5. Alternate OS Reference (${secondaryOsLabel})
- **Config Path**: \`${secondaryPath}\`

\`\`\`${client.configFormat}
${secondarySnippet}
\`\`\`

\`\`\`${secondaryLang}
${secondaryInstall}
\`\`\`

\`\`\`${secondaryLang}
${secondaryVerify}
\`\`\`

\`\`\`${secondaryLang}
${secondaryRemove}
\`\`\`

## 6. Post-Setup AI Verification Checklist
Run and confirm each check below before telling the user setup is complete:
1. Confirm Node.js >= 22 is active (\`node -v\`).
2. Run \`npm run mcp:check\` inside the Credentia repo and confirm \`totalMcpTools: ${mcpManifest.totalMcpTools}\` and \`status: "ok"\`.
3. Run \`npm run mcp:sync -- --check\` to verify zero manifest drift.
4. Parse/validate \`${primaryPath}\` to confirm valid ${client.configFormat.toUpperCase()}, preserved pre-existing servers, and exact absolute paths for \`mcp/server.ts\` and \`--workspace\`.
5. Run the client verification step above${client.restartRequiredOnCatalogChange ? ` and remind the user to fully quit and reopen ${client.name}` : ''}.
6. Optionally run one benign read-only test call (e.g., \`workspace.policy_check\` or \`security.password_analyze\`) to confirm live tool execution.

## 7. Client-Specific Troubleshooting Notes
${client.troubleshooting.map((tip) => `- ${tip}`).join('\n')}
`;
}

/**
 * Generates an AI-assistant-ready prompt from the MCP Overview & Architecture page
 * for clients or custom MCP hosts that connect directly over STDIO or loopback HTTP.
 */
export function buildOverviewAiSetupPrompt(siteOrigin: string = DEFAULT_ORIGIN): string {
  const namespaces = Object.entries(mcpManifest.namespaceCounts as Record<string, number>)
    .map(([ns, count]) => `- \`${ns}.*\`: ${count} tools`)
    .join('\n');

  return `# Automated Setup & Verification Task: Credentia Local MCP Server (credentia-mcp)

You are assisting the user in setting up, connecting, and verifying the zero-dependency **Credentia MCP server (\`credentia-mcp\`)** v${mcpManifest.serverVersion}.

## 1. Prerequisites & Security Rules
- Requires **Node.js >= 22.0.0** (uses native Node TypeScript type-stripping; zero extra npm packages required for MCP runtime).
- Default transport is **STDIO** (zero listening TCP port). Keep workspace access read-only unless the user explicitly asks for \`--allow-writes\`.
- Only use opt-in Streamable HTTP (\`--transport http\`) when required, bound to \`127.0.0.1\` with a 16+ character \`CREDENTIA_MCP_TOKEN\`.

## 2. Standard STDIO Launch Configuration
\`\`\`json
{
  "mcpServers": {
    "credentia": {
      "command": "node",
      "args": ["/ABS/PATH/TO/credentia/mcp/server.ts", "--workspace", "/ABS/PATH/TO/WORKSPACE"]
    }
  }
}
\`\`\`

## 3. Capabilities Exposed (${mcpManifest.totalMcpTools} Tools Across 8 Namespaces)
${namespaces}
- Browser-only boundary: ${mcpManifest.browserOnlyCount} web utilities remain browser-only.
- Catalog hash: \`${mcpManifest.catalogHash}\`

## 4. Verification & Diagnostics Commands
\`\`\`bash
node -v
npm run mcp:check
npm run mcp:sync -- --check
npm test
# Interactive inspector:
npx @modelcontextprotocol/inspector node mcp/server.ts --workspace .
\`\`\`

## 5. Automated Client Config Installer
Supports 18 clients (including \`codex-cli\`, \`claude-desktop\`, \`claude-code\`, \`opencode\`, \`cursor\`, \`windsurf\`, \`cline\`, \`roo-code\`, \`continue\`, \`zed\`, \`vscode-copilot\`, \`antigravity\`, \`lm-studio\`, \`anythingllm\`):
\`\`\`bash
node scripts/mcp/setup.mjs --client <client-id> --workspace /ABS/PATH/TO/WORKSPACE --dry-run
node scripts/mcp/setup.mjs --client <client-id> --workspace /ABS/PATH/TO/WORKSPACE --verify
\`\`\`

## 6. Reference Links
- Integrations Hub: ${siteOrigin}/integrations
- MCP Overview: ${siteOrigin}/integrations/mcp
- ARD Manifest: ${siteOrigin}/.well-known/ard.json
- Server Card: ${siteOrigin}/.well-known/mcp-server-card.json
`;
}

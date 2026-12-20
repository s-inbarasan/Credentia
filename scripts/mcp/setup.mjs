#!/usr/bin/env node
/**
 * Credentia Safe MCP Setup & Uninstaller
 * Supports verified local configuration paths, JSON validation, timestamped backups,
 * safe merging (never overwrites unrelated MCP servers), --dry-run, and --uninstall.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const SERVER_ENTRY = path.resolve(REPO_ROOT, 'mcp/server.ts');

const HOME = os.homedir();
const PLATFORM = process.platform;
const APPDATA = process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming');

function getClientConfigPath(clientId) {
  switch (clientId) {
    case 'claude-desktop':
      if (PLATFORM === 'win32') return path.join(APPDATA, 'Claude', 'claude_desktop_config.json');
      if (PLATFORM === 'darwin') return path.join(HOME, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
      return path.join(HOME, '.config', 'Claude', 'claude_desktop_config.json');
    case 'claude-code':
      return path.join(REPO_ROOT, '.mcp.json');
    case 'cursor':
      return path.join(HOME, '.cursor', 'mcp.json');
    case 'windsurf':
      return path.join(HOME, '.codeium', 'windsurf', 'mcp_config.json');
    case 'vscode-copilot':
      return path.join(REPO_ROOT, '.vscode', 'mcp.json');
    case 'antigravity':
      return path.join(HOME, '.gemini', 'config', 'mcp_config.json');
    case 'lm-studio':
      return path.join(HOME, '.lmstudio', 'mcp.json');
    case 'opencode':
      return path.join(HOME, '.config', 'opencode', 'opencode.json');
    case 'zed':
      return path.join(HOME, '.config', 'zed', 'settings.json');
    case 'anythingllm':
      if (PLATFORM === 'win32') return path.join(APPDATA, 'anythingllm-desktop', 'storage', 'plugins', 'anythingllm_mcp_servers.json');
      if (PLATFORM === 'darwin') return path.join(HOME, 'Library', 'Application Support', 'anythingllm-desktop', 'storage', 'plugins', 'anythingllm_mcp_servers.json');
      return path.join(HOME, '.config', 'anythingllm-desktop', 'storage', 'plugins', 'anythingllm_mcp_servers.json');
    case 'codex-cli':
    case 'codex-ide':
    case 'chatgpt-desktop':
      return path.join(HOME, '.codex', 'config.toml');
    case 'hermes-agent':
      return path.join(HOME, '.hermes', 'config.yaml');
    default:
      return null;
  }
}

const SUPPORTED_CLIENTS = [
  'claude-desktop',
  'claude-code',
  'cursor',
  'windsurf',
  'vscode-copilot',
  'antigravity',
  'lm-studio',
  'opencode',
  'zed',
  'anythingllm',
  'codex-cli',
  'codex-ide',
  'chatgpt-desktop',
  'hermes-agent',
];

function parseArgs(argv) {
  const opts = {
    client: '',
    workspace: REPO_ROOT,
    allowWrites: false,
    noNetwork: false,
    dryRun: false,
    uninstall: false,
    verify: false,
    listClients: false,
    configPath: '',
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--uninstall') opts.uninstall = true;
    else if (a === '--verify') opts.verify = true;
    else if (a === '--allow-writes') opts.allowWrites = true;
    else if (a === '--no-network') opts.noNetwork = true;
    else if (a === '--list-clients') opts.listClients = true;
    else if (a === '--client' && argv[i + 1]) opts.client = argv[++i];
    else if (a === '--workspace' && argv[i + 1]) opts.workspace = path.resolve(argv[++i]);
    else if (a === '--config-path' && argv[i + 1]) opts.configPath = path.resolve(argv[++i]);
  }
  return opts;
}

function buildServerArgs(opts) {
  const args = [SERVER_ENTRY, '--workspace', opts.workspace];
  if (opts.allowWrites) args.push('--allow-writes');
  if (opts.noNetwork) args.push('--no-network');
  return args;
}

function backupFile(filePath) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${filePath}.credentia-bak-${stamp}`;
  fs.copyFileSync(filePath, backupPath);
  return backupPath;
}

function verifyServer() {
  const out = execFileSync(process.execPath, [SERVER_ENTRY, '--check'], { encoding: 'utf8' });
  const parsed = JSON.parse(out);
  if (!parsed.ok) throw new Error('MCP server self-check failed.');
  console.log(`[setup] Server check OK: ${parsed.server} v${parsed.version} (${parsed.toolCount} tools, hash ${parsed.catalogHash})`);
}

function applyJsonMerge(filePath, clientId, serverArgs, opts) {
  let root = {};
  if (fs.existsSync(filePath)) {
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (raw) {
      try {
        root = JSON.parse(raw);
      } catch (err) {
        throw new Error(`Existing config is not valid JSON (${filePath}): ${err.message}. Aborting without modifying file.`);
      }
      if (!root || typeof root !== 'object' || Array.isArray(root)) {
        throw new Error(`Existing config root must be a JSON object: ${filePath}`);
      }
    }
  }

  let containerKey = 'mcpServers';
  let entry;
  if (clientId === 'vscode-copilot') {
    containerKey = 'servers';
    entry = { type: 'stdio', command: 'node', args: serverArgs };
  } else if (clientId === 'opencode') {
    containerKey = 'mcp';
    root.mcp = root.mcp && typeof root.mcp === 'object' ? root.mcp : {};
    root.mcp.servers = root.mcp.servers && typeof root.mcp.servers === 'object' ? root.mcp.servers : {};
    if (opts.uninstall) {
      delete root.mcp.servers.credentia;
    } else {
      root.mcp.servers.credentia = {
        type: 'local',
        command: ['node', ...serverArgs],
        disabled: false,
      };
    }
    return JSON.stringify(root, null, 2) + '\n';
  } else if (clientId === 'zed') {
    containerKey = 'context_servers';
    entry = { command: { path: 'node', args: serverArgs, env: {} } };
  } else {
    containerKey = 'mcpServers';
    entry = { command: 'node', args: serverArgs };
  }

  if (root[containerKey] !== undefined && (typeof root[containerKey] !== 'object' || Array.isArray(root[containerKey]))) {
    throw new Error(`Config key "${containerKey}" in ${filePath} is not an object. Aborting safely.`);
  }

  const nextContainer = { ...(root[containerKey] || {}) };
  if (opts.uninstall) {
    delete nextContainer.credentia;
  } else {
    nextContainer.credentia = entry;
  }
  root[containerKey] = nextContainer;
  return JSON.stringify(root, null, 2) + '\n';
}

function applyMarkedTextConfig(filePath, clientId, serverArgs, opts) {
  const begin = clientId === 'hermes-agent' ? '# >>> credentia-mcp >>>' : '# >>> credentia-mcp >>>';
  const end = '# <<< credentia-mcp <<<';
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  const regex = new RegExp(`\\n?${begin}[\\s\\S]*?${end}\\n?`, 'g');
  const cleaned = existing.replace(regex, '\n').trimEnd();

  if (opts.uninstall) {
    return cleaned ? `${cleaned}\n` : '';
  }

  let block = '';
  if (clientId === 'hermes-agent') {
    const argsYaml = serverArgs.map((a) => `      - ${JSON.stringify(a)}`).join('\n');
    block = [
      begin,
      'mcp_servers:',
      '  credentia:',
      '    command: "node"',
      '    args:',
      argsYaml,
      '    enabled: true',
      end,
    ].join('\n');
  } else {
    const argsToml = serverArgs.map((a) => JSON.stringify(a)).join(', ');
    block = [
      begin,
      '[mcp_servers.credentia]',
      'command = "node"',
      `args = [${argsToml}]`,
      end,
    ].join('\n');
  }

  return cleaned ? `${cleaned}\n\n${block}\n` : `${block}\n`;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log([
      'Credentia Safe MCP Setup Script',
      'Usage: node scripts/mcp/setup.mjs --client <id> [options]',
      '',
      'Options:',
      '  --client <id>         Target client ID (use --list-clients to view)',
      '  --workspace <dir>     Approved workspace root (default: repo root)',
      '  --config-path <file>  Override target config file path',
      '  --allow-writes        Include --allow-writes flag in server args',
      '  --no-network          Include --no-network flag in server args',
      '  --dry-run             Preview merged output without writing files',
      '  --uninstall           Remove only the credentia entry (preserves other servers)',
      '  --verify              Run node mcp/server.ts --check before configuring',
      '  --list-clients        Print supported automated setup client IDs',
    ].join('\n'));
    return;
  }

  if (opts.listClients) {
    for (const id of SUPPORTED_CLIENTS) {
      console.log(`${id}\t${getClientConfigPath(id)}`);
    }
    return;
  }

  if (!fs.existsSync(SERVER_ENTRY)) {
    throw new Error(`MCP server entrypoint not found: ${SERVER_ENTRY}`);
  }

  if (opts.verify) verifyServer();

  if (!opts.client) {
    throw new Error('Missing --client <id>. Run with --list-clients to see options.');
  }

  const targetPath = opts.configPath || getClientConfigPath(opts.client);
  if (!targetPath) {
    throw new Error(`Unsupported automated client ID "${opts.client}". See /integrations for manual instructions (e.g. Cline, Roo Code, Continue).`);
  }

  const serverArgs = buildServerArgs(opts);
  const isTextFormat = ['codex-cli', 'codex-ide', 'chatgpt-desktop', 'hermes-agent'].includes(opts.client);

  const nextContent = isTextFormat
    ? applyMarkedTextConfig(targetPath, opts.client, serverArgs, opts)
    : applyJsonMerge(targetPath, opts.client, serverArgs, opts);

  if (opts.dryRun) {
    console.log(`[setup:dry-run] Target: ${targetPath}`);
    console.log(`[setup:dry-run] Action: ${opts.uninstall ? 'uninstall' : 'install/update'}`);
    console.log('--- Preview ---');
    console.log(nextContent);
    return;
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  let backupPath = null;
  if (fs.existsSync(targetPath)) {
    backupPath = backupFile(targetPath);
    console.log(`[setup] Created backup: ${backupPath}`);
  }
  fs.writeFileSync(targetPath, nextContent, 'utf8');
  console.log(`[setup] ${opts.uninstall ? 'Removed credentia from' : 'Configured credentia in'} ${targetPath}`);
  if (opts.client === 'hermes-agent') {
    console.log('[setup] Note: If your ~/.hermes/config.yaml already has a top-level "mcp_servers:" block, merge the credentia entry under it manually to avoid duplicate YAML keys.');
  }
  console.log('[setup] Restart or reload your AI client so it discovers the updated Credentia tool catalog.');
}

try {
  main();
} catch (err) {
  console.error(`[setup] ERROR: ${err.message}`);
  process.exit(1);
}

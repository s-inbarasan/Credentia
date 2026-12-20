/**
 * Credentia MCP Capability Registry & Compatibility Sync Engine
 * Computes deterministic SHA-256 schema hashes, diffs tool definitions against
 * mcp/compatibility-manifest.json, detects added/modified/deprecated/removed tools,
 * and cross-checks coverage against src/data/toolsRegistry.ts.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
} from './protocol.ts';
import {
  BROWSER_ONLY_TOOLS,
  MCP_TOOLS_REGISTRY,
  getNamespaceCounts,
} from './registry.ts';
import type { McpExecutionMode, McpNamespace } from './types.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MANIFEST_PATH = path.resolve(__dirname, 'compatibility-manifest.json');
export const DEFAULT_WEB_REGISTRY_PATH = path.resolve(__dirname, '../src/data/toolsRegistry.ts');

export interface ManifestToolEntry {
  name: string;
  namespace: McpNamespace;
  title: string;
  schemaVersion: string;
  schemaHash: string;
  executionMode: McpExecutionMode;
  readOnly: boolean;
  destructive: boolean;
  deprecated: boolean;
  deprecationNote?: string;
  webToolId: string | null;
  supportedFormats: string[];
}

export interface CompatibilityManifest {
  manifestVersion: '1.0';
  serverName: string;
  serverVersion: string;
  generatedAt: string;
  supportedProtocolVersions: string[];
  catalogHash: string;
  totalMcpTools: number;
  browserOnlyCount: number;
  namespaceCounts: Record<McpNamespace, number>;
  tools: ManifestToolEntry[];
  browserOnlyTools: typeof BROWSER_ONLY_TOOLS;
  clientCompatibility: Array<{
    clientId: string;
    name: string;
    transport: 'stdio' | 'stdio+http' | 'http';
    status: 'verified' | 'supported' | 'experimental';
    minProtocolVersion: string;
    restartRequiredOnCatalogChange: boolean;
  }>;
  coverage: {
    webToolsTotal: number;
    mappedToMcp: string[];
    browserOnly: string[];
    unmappedWebTools: string[];
  };
}

export interface CapabilityDiff {
  added: string[];
  modified: Array<{ name: string; previousHash: string; currentHash: string; versionChanged: boolean }>;
  deprecated: string[];
  removed: string[];
  catalogChanged: boolean;
  previousCatalogHash: string | null;
  currentCatalogHash: string;
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = stableSortValue((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function computeSchemaHash(obj: unknown): string {
  const canonical = JSON.stringify(stableSortValue(obj));
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}

/**
 * Extracts web tool IDs from src/data/toolsRegistry.ts without importing browser assets.
 */
export function extractWebToolIds(registryPath = DEFAULT_WEB_REGISTRY_PATH): string[] {
  if (!fs.existsSync(registryPath)) return [];
  const src = fs.readFileSync(registryPath, 'utf8');
  const startIdx = src.indexOf('export const TOOLS_REGISTRY');
  if (startIdx === -1) return [];
  const body = src.slice(startIdx);
  const ids: string[] = [];
  const regex = /^\s{4}id:\s*'([a-z0-9-]+)'/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    if (!ids.includes(match[1])) ids.push(match[1]);
  }
  return ids;
}

export const CLIENT_COMPATIBILITY_MATRIX: CompatibilityManifest['clientCompatibility'] = [
  { clientId: 'chatgpt-desktop', name: 'ChatGPT Desktop', transport: 'stdio+http', status: 'supported', minProtocolVersion: '2025-03-26', restartRequiredOnCatalogChange: true },
  { clientId: 'codex-cli', name: 'Codex CLI', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2025-03-26', restartRequiredOnCatalogChange: true },
  { clientId: 'codex-ide', name: 'Codex IDE Extension', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2025-03-26', restartRequiredOnCatalogChange: true },
  { clientId: 'claude-desktop', name: 'Claude Desktop', transport: 'stdio', status: 'verified', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: true },
  { clientId: 'claude-code', name: 'Claude Code', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2025-03-26', restartRequiredOnCatalogChange: false },
  { clientId: 'opencode', name: 'OpenCode', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2025-03-26', restartRequiredOnCatalogChange: true },
  { clientId: 'hermes-agent', name: 'Hermes Agent', transport: 'stdio+http', status: 'experimental', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: true },
  { clientId: 'cursor', name: 'Cursor', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: true },
  { clientId: 'windsurf', name: 'Windsurf', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: true },
  { clientId: 'cline', name: 'Cline', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: false },
  { clientId: 'roo-code', name: 'Roo Code', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: false },
  { clientId: 'continue', name: 'Continue', transport: 'stdio+http', status: 'supported', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: true },
  { clientId: 'zed', name: 'Zed', transport: 'stdio', status: 'supported', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: true },
  { clientId: 'vscode-copilot', name: 'VS Code (GitHub Copilot)', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2025-03-26', restartRequiredOnCatalogChange: false },
  { clientId: 'antigravity', name: 'Antigravity (CLI & Desktop)', transport: 'stdio+http', status: 'verified', minProtocolVersion: '2025-03-26', restartRequiredOnCatalogChange: true },
  { clientId: 'anythingllm', name: 'AnythingLLM', transport: 'stdio+http', status: 'supported', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: true },
  { clientId: 'lm-studio', name: 'LM Studio', transport: 'stdio+http', status: 'supported', minProtocolVersion: '2025-03-26', restartRequiredOnCatalogChange: true },
  { clientId: 'generic-mcp', name: 'Other Compatible MCP Clients', transport: 'stdio+http', status: 'supported', minProtocolVersion: '2024-11-05', restartRequiredOnCatalogChange: true },
];

export function buildCompatibilityManifest(options: { generatedAt?: string } = {}): CompatibilityManifest {
  const tools: ManifestToolEntry[] = MCP_TOOLS_REGISTRY.map((t) => ({
    name: t.name,
    namespace: t.namespace,
    title: t.title,
    schemaVersion: t.schemaVersion,
    schemaHash: computeSchemaHash({
      name: t.name,
      schemaVersion: t.schemaVersion,
      inputSchema: t.inputSchema,
      outputSchema: t.outputSchema,
      executionMode: t.executionMode,
      readOnly: t.readOnly,
      destructive: t.destructive,
      deprecated: Boolean(t.deprecated),
    }),
    executionMode: t.executionMode,
    readOnly: t.readOnly,
    destructive: t.destructive,
    deprecated: Boolean(t.deprecated),
    ...(t.deprecationNote ? { deprecationNote: t.deprecationNote } : {}),
    webToolId: t.webToolId || null,
    supportedFormats: t.supportedFormats,
  })).sort((a, b) => a.name.localeCompare(b.name));

  const catalogHash = computeSchemaHash(tools.map((t) => [t.name, t.schemaVersion, t.schemaHash]));
  const webIds = extractWebToolIds();
  const mappedSet = new Set(tools.map((t) => t.webToolId).filter((v): v is string => Boolean(v)));
  const browserOnlySet = new Set(BROWSER_ONLY_TOOLS.map((b) => b.webToolId));
  const unmappedWebTools = webIds.filter((id) => !mappedSet.has(id) && !browserOnlySet.has(id));

  return {
    manifestVersion: '1.0',
    serverName: MCP_SERVER_NAME,
    serverVersion: MCP_SERVER_VERSION,
    generatedAt: options.generatedAt || new Date().toISOString(),
    supportedProtocolVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
    catalogHash,
    totalMcpTools: tools.length,
    browserOnlyCount: BROWSER_ONLY_TOOLS.length,
    namespaceCounts: getNamespaceCounts(),
    tools,
    browserOnlyTools: BROWSER_ONLY_TOOLS,
    clientCompatibility: CLIENT_COMPATIBILITY_MATRIX,
    coverage: {
      webToolsTotal: webIds.length,
      mappedToMcp: [...mappedSet].sort(),
      browserOnly: [...browserOnlySet].sort(),
      unmappedWebTools: unmappedWebTools.sort(),
    },
  };
}

export function diffManifests(
  previous: CompatibilityManifest | null,
  current: CompatibilityManifest
): CapabilityDiff {
  if (!previous) {
    return {
      added: current.tools.map((t) => t.name),
      modified: [],
      deprecated: current.tools.filter((t) => t.deprecated).map((t) => t.name),
      removed: [],
      catalogChanged: true,
      previousCatalogHash: null,
      currentCatalogHash: current.catalogHash,
    };
  }

  const prevMap = new Map(previous.tools.map((t) => [t.name, t]));
  const currMap = new Map(current.tools.map((t) => [t.name, t]));

  const added: string[] = [];
  const modified: CapabilityDiff['modified'] = [];
  const deprecated: string[] = [];
  const removed: string[] = [];

  for (const [name, curr] of currMap) {
    const prev = prevMap.get(name);
    if (!prev) {
      added.push(name);
      continue;
    }
    if (prev.schemaHash !== curr.schemaHash) {
      modified.push({
        name,
        previousHash: prev.schemaHash,
        currentHash: curr.schemaHash,
        versionChanged: prev.schemaVersion !== curr.schemaVersion,
      });
    }
    if (!prev.deprecated && curr.deprecated) {
      deprecated.push(name);
    }
  }

  for (const name of prevMap.keys()) {
    if (!currMap.has(name)) removed.push(name);
  }

  return {
    added,
    modified,
    deprecated,
    removed,
    catalogChanged: previous.catalogHash !== current.catalogHash,
    previousCatalogHash: previous.catalogHash,
    currentCatalogHash: current.catalogHash,
  };
}

export function loadManifest(manifestPath = DEFAULT_MANIFEST_PATH): CompatibilityManifest | null {
  if (!fs.existsSync(manifestPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as CompatibilityManifest;
  } catch {
    return null;
  }
}

export function saveManifest(manifest: CompatibilityManifest, manifestPath = DEFAULT_MANIFEST_PATH): void {
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

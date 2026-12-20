/**
 * Central Credentia MCP Tool Registry
 * Combines all namespaced tool modules into a single maintained catalog.
 * Newly added website tools can be registered here without rewriting the server.
 */

import { SECURITY_TOOLS } from './tools/security.ts';
import { FILES_AND_DOCS_TOOLS } from './tools/filesAndDocs.ts';
import { DEV_NET_WORKSPACE_TOOLS } from './tools/devNetWorkspace.ts';
import {
  BROWSER_ONLY_TOOLS,
  NAMESPACE_META,
  type McpNamespace,
  type McpToolDefinition,
} from './types.ts';

export const MCP_TOOLS_REGISTRY: McpToolDefinition[] = [
  ...SECURITY_TOOLS,
  ...FILES_AND_DOCS_TOOLS,
  ...DEV_NET_WORKSPACE_TOOLS,
];

const TOOL_MAP = new Map<string, McpToolDefinition>(
  MCP_TOOLS_REGISTRY.map((t) => [t.name, t])
);

export function getMcpToolByName(name: string): McpToolDefinition | undefined {
  return TOOL_MAP.get(name);
}

export function getNamespaceCounts(): Record<McpNamespace, number> {
  const counts: Record<McpNamespace, number> = {
    security: 0,
    files: 0,
    documents: 0,
    images: 0,
    developer: 0,
    text: 0,
    network: 0,
    workspace: 0,
  };
  for (const tool of MCP_TOOLS_REGISTRY) {
    counts[tool.namespace] = (counts[tool.namespace] || 0) + 1;
  }
  return counts;
}

export function listPublicToolDescriptors() {
  return MCP_TOOLS_REGISTRY.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.deprecated && t.deprecationNote
      ? `[DEPRECATED: ${t.deprecationNote}] ${t.description}`
      : t.description,
    inputSchema: t.inputSchema,
    outputSchema: t.outputSchema,
    annotations: t.annotations,
    _meta: {
      namespace: t.namespace,
      schemaVersion: t.schemaVersion,
      executionMode: t.executionMode,
      supportedFormats: t.supportedFormats,
      webToolId: t.webToolId || null,
      deprecated: Boolean(t.deprecated),
    },
  }));
}

export { BROWSER_ONLY_TOOLS, NAMESPACE_META };

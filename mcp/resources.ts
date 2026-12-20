/**
 * Credentia MCP Resources
 * Exposes live documentation, tool usage specs, compatibility manifest, and changelog
 * via standard MCP resources/list, resources/templates/list, and resources/read.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MCP_SERVER_INSTRUCTIONS,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
} from './protocol.ts';
import {
  BROWSER_ONLY_TOOLS,
  MCP_TOOLS_REGISTRY,
  NAMESPACE_META,
  getMcpToolByName,
  getNamespaceCounts,
} from './registry.ts';
import type { WorkspacePolicy } from './workspace.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = path.resolve(__dirname, 'compatibility-manifest.json');

export interface McpResourceDescriptor {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpResourceTemplate {
  uriTemplate: string;
  name: string;
  description: string;
  mimeType: string;
}

export const MCP_CHANGELOG = [
  {
    version: '1.0.0',
    date: '2026-12-20',
    summary: 'Initial Credentia Universal MCP Server release.',
    changes: [
      'Added zero-dependency JSON-RPC 2.0 MCP server supporting STDIO (default) and opt-in authenticated Streamable HTTP.',
      'Exposed 47 functional tools across 8 namespaces: security.*, files.*, documents.*, images.*, developer.*, text.*, network.*, and workspace.*.',
      'Reused Credentia core src/utils/* engines and api/_security.ts SSRF defenses directly with zero duplication.',
      'Added workspace path containment, symlink escape prevention, read/write separation (--allow-writes + confirmed: true), and timestamped backup creation.',
      'Added SHA-256 canonical capability manifest syncing, resources documentation, and cross-platform setup scripts.',
    ],
  },
];

export const STATIC_RESOURCES: McpResourceDescriptor[] = [
  {
    uri: 'credentia://docs/overview',
    name: 'Credentia MCP Overview',
    description: 'Server architecture, execution modes, transport options, and usage instructions.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'credentia://docs/security',
    name: 'Credentia MCP Security & Permissions',
    description: 'Workspace sandboxing, SSRF rules, read/write separation, redaction, and remote HTTP auth policy.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'credentia://docs/tools',
    name: 'Credentia Tool Catalog',
    description: 'Structured catalog of all MCP tools by namespace plus honest list of browser-only web tools.',
    mimeType: 'application/json',
  },
  {
    uri: 'credentia://compatibility/manifest',
    name: 'Compatibility & Schema Manifest',
    description: 'Current SHA-256 schema fingerprints, versions, and sync status for change detection.',
    mimeType: 'application/json',
  },
  {
    uri: 'credentia://changelog',
    name: 'MCP Integration Changelog',
    description: 'Versioned history of MCP server capabilities, schema updates, and compatibility notes.',
    mimeType: 'application/json',
  },
];

export const RESOURCE_TEMPLATES: McpResourceTemplate[] = [
  {
    uriTemplate: 'credentia://docs/tools/{name}',
    name: 'Individual Tool Documentation',
    description: 'Input/output JSON schemas, supported formats, execution mode, and notes for a specific MCP tool (e.g. security.scan_secrets).',
    mimeType: 'application/json',
  },
];

export function readMcpResource(
  uri: string,
  policy: WorkspacePolicy
): { uri: string; mimeType: string; text: string } | null {
  if (uri === 'credentia://docs/overview') {
    const counts = getNamespaceCounts();
    const lines = [
      `# ${MCP_SERVER_NAME} v${MCP_SERVER_VERSION}`,
      '',
      'Local-first cybersecurity, developer, file, document, text, and network diagnostics MCP server.',
      '',
      `- Supported MCP protocol versions: ${SUPPORTED_PROTOCOL_VERSIONS.join(', ')}`,
      `- Active workspace root: ${policy.rootDir}`,
      `- Writes enabled: ${policy.allowWrites ? 'yes (--allow-writes + confirmed: true required)' : 'no (read-only default)'}`,
      `- Network live checks enabled: ${policy.allowNetwork ? 'yes (public hosts only, SSRF-hardened)' : 'no (--no-network)'}`,
      `- Execution timeout: ${policy.timeoutMs} ms`,
      `- Exposed MCP tools: ${MCP_TOOLS_REGISTRY.length}`,
      `- Browser-only web tools: ${BROWSER_ONLY_TOOLS.length}`,
      '',
      '## Instructions',
      MCP_SERVER_INSTRUCTIONS,
      '',
      '## Namespaces',
      ...Object.entries(NAMESPACE_META).map(
        ([ns, meta]) => `- \`${ns}.*\` (${counts[ns as keyof typeof counts] || 0}): ${meta.description}`
      ),
    ];
    return { uri, mimeType: 'text/markdown', text: lines.join('\n') };
  }

  if (uri === 'credentia://docs/security') {
    const text = [
      '# Credentia MCP Security Model',
      '',
      '1. **STDIO Default**: Communicates exclusively over local process pipes with no listening TCP port.',
      '2. **Opt-In Streamable HTTP**: Must be explicitly started with `--transport http`, binds to `127.0.0.1` by default, requires `CREDENTIA_MCP_TOKEN` Bearer auth, and validates Origin headers.',
      '3. **Workspace Sandboxing**: `workspace.*` and `workspacePath` parameters are strictly contained inside the approved root directory via `realpathSync`, blocking `..` traversal, null bytes, and symlink escapes.',
      '4. **Read/Write Separation**: `workspace.write_file` is disabled unless launched with `--allow-writes`, requires `confirmed: true`, enforces file size caps, and writes a timestamped `.credentia-bak-*` backup before overwriting.',
      '5. **No Arbitrary Command Execution**: The server never spawns shell commands from tool arguments.',
      '6. **SSRF Hardening**: `network.check_headers` and `network.dns_lookup` block loopback, private, link-local, carrier-grade NAT, and cloud metadata IPs via `api/_security.ts`, and can be fully disabled with `--no-network`.',
      '7. **Secret Redaction**: Structured stderr logs redact keys matching password, secret, token, apiKey, privateKey, authorization, cookie, and PEM private key blocks.',
    ].join('\n');
    return { uri, mimeType: 'text/markdown', text };
  }

  if (uri === 'credentia://docs/tools') {
    const payload = {
      server: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
      counts: getNamespaceCounts(),
      tools: MCP_TOOLS_REGISTRY.map((t) => ({
        name: t.name,
        namespace: t.namespace,
        title: t.title,
        description: t.description,
        schemaVersion: t.schemaVersion,
        executionMode: t.executionMode,
        readOnly: t.readOnly,
        destructive: t.destructive,
        deprecated: Boolean(t.deprecated),
        supportedFormats: t.supportedFormats,
        webToolId: t.webToolId || null,
      })),
      browserOnlyTools: BROWSER_ONLY_TOOLS,
    };
    return { uri, mimeType: 'application/json', text: JSON.stringify(payload, null, 2) };
  }

  if (uri === 'credentia://compatibility/manifest') {
    if (fs.existsSync(MANIFEST_PATH)) {
      return {
        uri,
        mimeType: 'application/json',
        text: fs.readFileSync(MANIFEST_PATH, 'utf8'),
      };
    }
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(
        {
          server: MCP_SERVER_NAME,
          version: MCP_SERVER_VERSION,
          note: 'compatibility-manifest.json has not been generated yet. Run: npm run mcp:sync',
          toolCount: MCP_TOOLS_REGISTRY.length,
        },
        null,
        2
      ),
    };
  }

  if (uri === 'credentia://changelog') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify({ server: MCP_SERVER_NAME, entries: MCP_CHANGELOG }, null, 2),
    };
  }

  if (uri.startsWith('credentia://docs/tools/')) {
    const toolName = decodeURIComponent(uri.slice('credentia://docs/tools/'.length));
    const tool = getMcpToolByName(toolName);
    if (!tool) return null;
    const payload = {
      name: tool.name,
      namespace: tool.namespace,
      title: tool.title,
      description: tool.description,
      schemaVersion: tool.schemaVersion,
      executionMode: tool.executionMode,
      readOnly: tool.readOnly,
      destructive: tool.destructive,
      deprecated: Boolean(tool.deprecated),
      deprecationNote: tool.deprecationNote || null,
      supportedFormats: tool.supportedFormats,
      webToolId: tool.webToolId || null,
      inputSchema: tool.inputSchema,
      outputSchema: tool.outputSchema,
      annotations: tool.annotations,
    };
    return { uri, mimeType: 'application/json', text: JSON.stringify(payload, null, 2) };
  }

  return null;
}

#!/usr/bin/env node
/**
 * Credentia Central MCP Server
 * Transports:
 *   - STDIO (default, zero network listener, recommended for local AI clients)
 *   - Streamable HTTP (opt-in via --transport http, binds 127.0.0.1, requires CREDENTIA_MCP_TOKEN)
 *
 * Independent of website deployment and requires no database.
 */

import crypto from 'node:crypto';
import http from 'node:http';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import {
  JSON_RPC_ERROR,
  MCP_SERVER_INSTRUCTIONS,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  McpExecutionError,
  SUPPORTED_PROTOCOL_VERSIONS,
  errToolResult,
  logStderr,
  negotiateProtocolVersion,
  runWithTimeout,
  validateJsonSchema,
  type JsonRpcNotification,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from './protocol.ts';
import {
  MCP_TOOLS_REGISTRY,
  getMcpToolByName,
  getNamespaceCounts,
  listPublicToolDescriptors,
} from './registry.ts';
import {
  RESOURCE_TEMPLATES,
  STATIC_RESOURCES,
  readMcpResource,
} from './resources.ts';
import { buildCompatibilityManifest } from './capabilitySync.ts';
import { createWorkspacePolicy, type WorkspacePolicy } from './workspace.ts';

interface CliOptions {
  transport: 'stdio' | 'http';
  workspaceDir?: string;
  allowWrites: boolean;
  allowNetwork: boolean;
  timeoutMs: number;
  host: string;
  port: number;
  allowRemoteBind: boolean;
  checkOnly: boolean;
  listToolsOnly: boolean;
  help: boolean;
}

function parseCliArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    transport: 'stdio',
    allowWrites: false,
    allowNetwork: true,
    timeoutMs: 15_000,
    host: '127.0.0.1',
    port: 3333,
    allowRemoteBind: false,
    checkOnly: false,
    listToolsOnly: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--check') opts.checkOnly = true;
    else if (arg === '--list-tools') opts.listToolsOnly = true;
    else if (arg === '--allow-writes') opts.allowWrites = true;
    else if (arg === '--no-network') opts.allowNetwork = false;
    else if (arg === '--allow-remote-bind') opts.allowRemoteBind = true;
    else if (arg === '--transport' && argv[i + 1]) {
      const val = argv[++i];
      if (val !== 'stdio' && val !== 'http') {
        throw new Error(`Unsupported transport "${val}". Use "stdio" or "http".`);
      }
      opts.transport = val;
    } else if (arg === '--workspace' && argv[i + 1]) {
      opts.workspaceDir = argv[++i];
    } else if (arg === '--host' && argv[i + 1]) {
      opts.host = argv[++i];
    } else if (arg === '--port' && argv[i + 1]) {
      const port = Number(argv[++i]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`Invalid port: ${argv[i]}`);
      }
      opts.port = port;
    } else if (arg === '--timeout-ms' && argv[i + 1]) {
      const ms = Number(argv[++i]);
      if (!Number.isFinite(ms) || ms < 100 || ms > 120_000) {
        throw new Error(`Invalid timeout-ms: ${argv[i]} (expected 100..120000)`);
      }
      opts.timeoutMs = Math.floor(ms);
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }
  return opts;
}

function isLoopbackHost(host: string): boolean {
  return host === '127.0.0.1' || host === '::1' || host === 'localhost';
}

function safeBearerEquals(headerValue: string | undefined, expectedToken: string): boolean {
  if (!headerValue || !headerValue.startsWith('Bearer ')) return false;
  const provided = headerValue.slice('Bearer '.length).trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export class CredentiaMcpServer {
  private policy: WorkspacePolicy;
  private inflight = new Map<string, AbortController>();
  private initialized = false;
  private catalogHash: string;
  private onNotification?: (note: JsonRpcNotification) => void;

  constructor(policy: WorkspacePolicy, onNotification?: (note: JsonRpcNotification) => void) {
    this.policy = policy;
    this.onNotification = onNotification;
    this.catalogHash = buildCompatibilityManifest().catalogHash;
  }

  public emitCatalogChangedIfNeeded(): boolean {
    const nextHash = buildCompatibilityManifest().catalogHash;
    if (nextHash !== this.catalogHash) {
      this.catalogHash = nextHash;
      this.onNotification?.({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' });
      return true;
    }
    return false;
  }

  public cancelAllInflight(): void {
    for (const controller of this.inflight.values()) {
      controller.abort(new Error('Server shutting down'));
    }
    this.inflight.clear();
  }

  public async handleMessage(raw: unknown): Promise<JsonRpcResponse | null> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: JSON_RPC_ERROR.INVALID_REQUEST, message: 'Message must be a JSON-RPC 2.0 object.' },
      };
    }

    const req = raw as JsonRpcRequest;
    const hasId = req.id !== undefined;
    const id = hasId ? req.id! : null;

    if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: JSON_RPC_ERROR.INVALID_REQUEST, message: 'Invalid JSON-RPC 2.0 envelope.' },
      };
    }

    // Notifications (no response expected)
    if (req.method === 'notifications/initialized') {
      this.initialized = true;
      logStderr('info', 'Client finished MCP initialization');
      return null;
    }
    if (req.method === 'notifications/cancelled') {
      const targetId = req.params?.requestId;
      if (targetId !== undefined) {
        const key = String(targetId);
        const controller = this.inflight.get(key);
        if (controller) {
          controller.abort(new Error(String(req.params?.reason || 'Cancelled by client')));
          this.inflight.delete(key);
          logStderr('info', 'Cancelled in-flight request', { requestId: key });
        }
      }
      return null;
    }
    if (!hasId && req.method.startsWith('notifications/')) {
      return null;
    }

    try {
      const result = await this.dispatchRequest(req, id);
      if (!hasId) return null;
      return { jsonrpc: '2.0', id, result };
    } catch (err) {
      if (!hasId) return null;
      if (err instanceof McpExecutionError) {
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: err.code,
            message: err.message,
            ...(err.data !== undefined ? { data: err.data } : {}),
          },
        };
      }
      const message = err instanceof Error ? err.message : 'Internal server error';
      logStderr('error', 'Unhandled MCP error', { method: req.method, error: message });
      return {
        jsonrpc: '2.0',
        id,
        error: { code: JSON_RPC_ERROR.INTERNAL_ERROR, message },
      };
    }
  }

  private async dispatchRequest(req: JsonRpcRequest, id: string | number | null): Promise<unknown> {
    const params = req.params && typeof req.params === 'object' ? req.params : {};

    switch (req.method) {
      case 'initialize': {
        const protocolVersion = negotiateProtocolVersion(params.protocolVersion);
        const clientInfo = params.clientInfo as { name?: string; version?: string } | undefined;
        logStderr('info', 'Handling initialize', {
          protocolVersion,
          client: clientInfo?.name || 'unknown',
          tools: MCP_TOOLS_REGISTRY.length,
        });
        return {
          protocolVersion,
          capabilities: {
            tools: { listChanged: true },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: MCP_SERVER_NAME,
            title: 'Credentia Local Security & Developer Workbench',
            version: MCP_SERVER_VERSION,
          },
          instructions: MCP_SERVER_INSTRUCTIONS,
        };
      }

      case 'ping':
        return {};

      case 'tools/list': {
        return {
          tools: listPublicToolDescriptors(),
          _meta: {
            catalogHash: this.catalogHash,
            serverVersion: MCP_SERVER_VERSION,
            initialized: this.initialized,
          },
        };
      }

      case 'tools/call': {
        const name = typeof params.name === 'string' ? params.name : '';
        if (!name) {
          throw new McpExecutionError(JSON_RPC_ERROR.INVALID_PARAMS, 'tools/call requires a non-empty "name".');
        }
        const tool = getMcpToolByName(name);
        if (!tool) {
          throw new McpExecutionError(JSON_RPC_ERROR.METHOD_NOT_FOUND, `Unknown tool: ${name}`);
        }
        const args =
          params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
            ? (params.arguments as Record<string, unknown>)
            : {};

        const schemaErrors = validateJsonSchema(tool.inputSchema, args, 'arguments');
        if (schemaErrors.length > 0) {
          return errToolResult('Invalid tool arguments.', {
            tool: tool.name,
            validationErrors: schemaErrors,
          });
        }

        const key = id !== null ? String(id) : `${Date.now()}-${Math.random()}`;
        const controller = new AbortController();
        this.inflight.set(key, controller);
        const started = Date.now();
        try {
          const result = await runWithTimeout(
            (signal) => tool.handler(args, { policy: this.policy, signal }),
            this.policy.timeoutMs,
            controller.signal
          );
          logStderr('info', 'Executed tool', {
            tool: tool.name,
            ms: Date.now() - started,
            isError: Boolean(result.isError),
          });
          return result;
        } catch (err) {
          if (err instanceof McpExecutionError) {
            if (err.code === JSON_RPC_ERROR.PERMISSION_DENIED) {
              return errToolResult(err.message, { code: 'PERMISSION_DENIED', tool: tool.name });
            }
            if (err.code === JSON_RPC_ERROR.TIMEOUT) {
              return errToolResult(err.message, { code: 'TIMEOUT', tool: tool.name });
            }
            if (err.code === JSON_RPC_ERROR.CANCELLED) {
              return errToolResult(err.message, { code: 'CANCELLED', tool: tool.name });
            }
            return errToolResult(err.message, { code: err.code, tool: tool.name });
          }
          const msg = err instanceof Error ? err.message : 'Tool execution failed.';
          return errToolResult(msg, { tool: tool.name });
        } finally {
          this.inflight.delete(key);
        }
      }

      case 'resources/list':
        return { resources: STATIC_RESOURCES };

      case 'resources/templates/list':
        return { resourceTemplates: RESOURCE_TEMPLATES };

      case 'resources/read': {
        const uri = typeof params.uri === 'string' ? params.uri : '';
        if (!uri) {
          throw new McpExecutionError(JSON_RPC_ERROR.INVALID_PARAMS, 'resources/read requires a non-empty "uri".');
        }
        const resource = readMcpResource(uri, this.policy);
        if (!resource) {
          throw new McpExecutionError(JSON_RPC_ERROR.RESOURCE_NOT_FOUND, `Resource not found: ${uri}`);
        }
        return { contents: [resource] };
      }

      default:
        throw new McpExecutionError(JSON_RPC_ERROR.METHOD_NOT_FOUND, `Unsupported method: ${req.method}`);
    }
  }
}

function startStdioTransport(server: CredentiaMcpServer): void {
  const send = (payload: JsonRpcResponse | JsonRpcNotification) => {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  };

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  let shuttingDown = false;
  const shutdown = (reason: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logStderr('info', `Shutting down STDIO MCP server (${reason})`);
    server.cancelAllInflight();
    rl.close();
    process.exit(0);
  };

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      send({
        jsonrpc: '2.0',
        id: null,
        error: { code: JSON_RPC_ERROR.PARSE_ERROR, message: 'Invalid JSON received on stdin.' },
      });
      return;
    }

    const response = await server.handleMessage(parsed);
    if (response) send(response);
  });

  rl.on('close', () => shutdown('stdin closed'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGUSR2', () => {
    if (server.emitCatalogChangedIfNeeded()) {
      logStderr('info', 'Emitted notifications/tools/list_changed');
    }
  });

  logStderr('info', 'Credentia MCP server listening on STDIO', {
    version: MCP_SERVER_VERSION,
    tools: MCP_TOOLS_REGISTRY.length,
  });
}

function startHttpTransport(server: CredentiaMcpServer, opts: CliOptions, policy: WorkspacePolicy): void {
  const token = process.env.CREDENTIA_MCP_TOKEN?.trim() || '';
  if (!token || token.length < 16) {
    throw new Error(
      'Streamable HTTP transport requires CREDENTIA_MCP_TOKEN (at least 16 characters) in the environment.'
    );
  }
  if (!isLoopbackHost(opts.host) && !opts.allowRemoteBind) {
    throw new Error(
      `Refusing to bind HTTP transport to non-loopback host "${opts.host}" without explicit --allow-remote-bind.`
    );
  }

  const allowedOrigins = (process.env.CREDENTIA_MCP_ALLOWED_ORIGINS || 'http://127.0.0.1,http://localhost')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const httpServer = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin) {
      const allowed = allowedOrigins.some((prefix) => origin.startsWith(prefix));
      if (!allowed) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Forbidden Origin header.' }));
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Protocol-Version',
      });
      res.end();
      return;
    }

    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          server: MCP_SERVER_NAME,
          version: MCP_SERVER_VERSION,
          transport: 'streamable-http',
          toolCount: MCP_TOOLS_REGISTRY.length,
          allowWrites: policy.allowWrites,
          allowNetwork: policy.allowNetwork,
        })
      );
      return;
    }

    if (urlPath !== '/mcp') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Use POST /mcp for JSON-RPC messages or GET /health for status.' }));
      return;
    }

    if (!safeBearerEquals(req.headers.authorization, token)) {
      res.writeHead(401, { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer' });
      res.end(JSON.stringify({ error: 'Unauthorized. Provide Authorization: Bearer <CREDENTIA_MCP_TOKEN>.' }));
      return;
    }

    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Method not allowed. Send JSON-RPC 2.0 POST requests to /mcp.' }));
      return;
    }

    const chunks: Buffer[] = [];
    let total = 0;
    const maxBody = 12 * 1024 * 1024;
    for await (const chunk of req) {
      const buf = chunk as Buffer;
      total += buf.length;
      if (total > maxBody) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Request payload exceeds 12 MB limit.' }));
        return;
      }
      chunks.push(buf);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: JSON_RPC_ERROR.PARSE_ERROR, message: 'Invalid JSON body.' },
        })
      );
      return;
    }

    const response = await server.handleMessage(parsed);
    if (!response) {
      res.writeHead(202);
      res.end();
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(response));
  });

  const shutdown = (reason: string) => {
    logStderr('info', `Shutting down HTTP MCP server (${reason})`);
    server.cancelAllInflight();
    httpServer.close(() => process.exit(0));
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  httpServer.listen(opts.port, opts.host, () => {
    logStderr('info', 'Credentia MCP Streamable HTTP server listening', {
      url: `http://${opts.host}:${opts.port}/mcp`,
      tools: MCP_TOOLS_REGISTRY.length,
    });
  });
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));

  if (opts.help) {
    process.stdout.write(
      [
        `Credentia MCP Server v${MCP_SERVER_VERSION}`,
        'Usage: node mcp/server.ts [options]',
        '',
        'Options:',
        '  --transport stdio|http   Transport mode (default: stdio)',
        '  --workspace <dir>        Approved workspace root (default: cwd or CREDENTIA_MCP_WORKSPACE)',
        '  --allow-writes           Enable workspace.write_file (still requires confirmed: true)',
        '  --no-network             Disable live network tools (network.check_headers, network.dns_lookup)',
        '  --timeout-ms <ms>        Per-tool timeout in milliseconds (default: 15000)',
        '  --host <ip>              HTTP bind host (default: 127.0.0.1)',
        '  --port <num>             HTTP bind port (default: 3333)',
        '  --allow-remote-bind      Allow non-loopback HTTP bind (requires CREDENTIA_MCP_TOKEN)',
        '  --check                  Run self-check diagnostics JSON and exit',
        '  --list-tools             Print exposed tool names and namespaces and exit',
        '  -h, --help               Show this help text',
        '',
      ].join('\n')
    );
    return;
  }

  const policy = createWorkspacePolicy({
    rootDir: opts.workspaceDir,
    allowWrites: opts.allowWrites,
    allowNetwork: opts.allowNetwork,
    timeoutMs: opts.timeoutMs,
  });

  if (opts.checkOnly) {
    const manifest = buildCompatibilityManifest();
    process.stdout.write(
      `${JSON.stringify(
        {
          ok: true,
          server: MCP_SERVER_NAME,
          version: MCP_SERVER_VERSION,
          nodeVersion: process.version,
          transport: opts.transport,
          supportedProtocolVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
          workspaceRoot: policy.rootDir,
          allowWrites: policy.allowWrites,
          allowNetwork: policy.allowNetwork,
          timeoutMs: policy.timeoutMs,
          toolCount: MCP_TOOLS_REGISTRY.length,
          browserOnlyCount: manifest.browserOnlyCount,
          namespaceCounts: getNamespaceCounts(),
          catalogHash: manifest.catalogHash,
          coverage: manifest.coverage,
        },
        null,
        2
      )}\n`
    );
    return;
  }

  if (opts.listToolsOnly) {
    for (const tool of MCP_TOOLS_REGISTRY) {
      process.stdout.write(
        `${tool.name}\t${tool.executionMode}\t${tool.readOnly ? 'read-only' : 'write'}\t${tool.title}\n`
      );
    }
    return;
  }

  const sendStdioNotification = (note: JsonRpcNotification) => {
    process.stdout.write(`${JSON.stringify(note)}\n`);
  };

  const server = new CredentiaMcpServer(
    policy,
    opts.transport === 'stdio' ? sendStdioNotification : undefined
  );

  if (opts.transport === 'http') {
    startHttpTransport(server, opts, policy);
  } else {
    startStdioTransport(server);
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  try {
    main();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logStderr('error', 'Failed to start Credentia MCP server', { error: message });
    process.exit(1);
  }
}

/**
 * Credentia MCP Protocol Layer (Zero-Dependency)
 * Supports MCP JSON-RPC 2.0 over STDIO and Streamable HTTP.
 */

export const MCP_SERVER_NAME = 'credentia-mcp';
export const MCP_SERVER_VERSION = '1.0.0';
export const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;

export const DEFAULT_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

export const MCP_SERVER_INSTRUCTIONS = [
  'Credentia is a local-first cybersecurity, developer, file, document, text, and network diagnostics workbench.',
  'Prefer local on-device analysis tools (security.*, files.*, documents.*, images.*, developer.*, text.*) before making external network calls.',
  'Network tools (network.check_headers, network.dns_lookup) enforce strict SSRF protections and require --allow-network (enabled by default only for public hosts; private/loopback/metadata IPs are always blocked).',
  'Workspace file tools (workspace.*) are strictly confined to the configured approved workspace root directory.',
  'Write operations (workspace.write_file) are disabled by default unless the server is launched with --allow-writes, and require explicit confirmed: true.',
  'Never send real production private keys or credentials unnecessarily; heuristic scores provide guidance, not compliance guarantees.',
].join('\n');

export const JSON_RPC_ERROR = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  RESOURCE_NOT_FOUND: -32002,
  PERMISSION_DENIED: -32010,
  TIMEOUT: -32011,
  CANCELLED: -32800,
} as const;

export type JsonRpcId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface JsonRpcNotification {
  jsonrpc: '2.0';
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonSchema {
  type?: 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'null';
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  enum?: Array<string | number | boolean>;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
}

export interface McpToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpToolCallResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

const SENSITIVE_KEY_PATTERN =
  /(secret|password|passphrase|token|api[-_]?key|private[-_]?key|authorization|cookie|preshared)/i;

/**
 * Redacts sensitive fields before emitting diagnostic logs to stderr.
 * Never logs raw credentials, tokens, or private keys.
 */
export function redactForLog(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[Truncated]';
  if (typeof value === 'string') {
    if (value.includes('PRIVATE KEY-----')) return '[REDACTED_PRIVATE_KEY]';
    if (value.length > 200) return `${value.slice(0, 80)}…(${value.length} chars)`;
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => redactForLog(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactForLog(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function logStderr(level: 'info' | 'warn' | 'error', message: string, meta?: unknown): void {
  const entry: Record<string, unknown> = {
    ts: new Date().toISOString(),
    server: MCP_SERVER_NAME,
    level,
    msg: message,
  };
  if (meta !== undefined) {
    entry.meta = redactForLog(meta);
  }
  process.stderr.write(`${JSON.stringify(entry)}\n`);
}

export function negotiateProtocolVersion(requested?: unknown): string {
  if (typeof requested === 'string' && (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)) {
    return requested;
  }
  return DEFAULT_PROTOCOL_VERSION;
}

/**
 * Strict, deterministic JSON Schema validator (supports the subset used by MCP tools).
 */
export function validateJsonSchema(
  schema: JsonSchema,
  value: unknown,
  path = 'params'
): string[] {
  const errors: string[] = [];

  if (schema.enum !== undefined) {
    if (!schema.enum.includes(value as string | number | boolean)) {
      errors.push(`${path} must be one of: ${schema.enum.join(', ')}`);
      return errors;
    }
  }

  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      errors.push(`${path} must be an object`);
      return errors;
    }
    const obj = value as Record<string, unknown>;
    if (schema.required) {
      for (const req of schema.required) {
        if (obj[req] === undefined) {
          errors.push(`${path}.${req} is required`);
        }
      }
    }
    if (schema.properties) {
      for (const [key, propSchema] of Object.entries(schema.properties)) {
        if (obj[key] !== undefined) {
          errors.push(...validateJsonSchema(propSchema, obj[key], `${path}.${key}`));
        }
      }
    }
    if (schema.additionalProperties === false && schema.properties) {
      for (const key of Object.keys(obj)) {
        if (!(key in schema.properties)) {
          errors.push(`${path}.${key} is not an allowed property`);
        }
      }
    }
    return errors;
  }

  if (schema.type === 'string') {
    if (typeof value !== 'string') {
      errors.push(`${path} must be a string`);
      return errors;
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path} must be at least ${schema.minLength} characters`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${path} must be at most ${schema.maxLength} characters`);
    }
    if (schema.pattern) {
      try {
        if (!new RegExp(schema.pattern).test(value)) {
          errors.push(`${path} does not match required pattern`);
        }
      } catch {
        // Ignore invalid static pattern definition
      }
    }
    return errors;
  }

  if (schema.type === 'number' || schema.type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors.push(`${path} must be a finite number`);
      return errors;
    }
    if (schema.type === 'integer' && !Number.isInteger(value)) {
      errors.push(`${path} must be an integer`);
    }
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${path} must be >= ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${path} must be <= ${schema.maximum}`);
    }
    return errors;
  }

  if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') {
      errors.push(`${path} must be a boolean`);
    }
    return errors;
  }

  if (schema.type === 'array') {
    if (!Array.isArray(value)) {
      errors.push(`${path} must be an array`);
      return errors;
    }
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path} must have at least ${schema.minItems} items`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${path} must have at most ${schema.maxItems} items`);
    }
    if (schema.items) {
      value.forEach((item, idx) => {
        errors.push(...validateJsonSchema(schema.items!, item, `${path}[${idx}]`));
      });
    }
    return errors;
  }

  if (schema.type === 'null' && value !== null) {
    errors.push(`${path} must be null`);
  }

  return errors;
}

export class McpExecutionError extends Error {
  code: number;
  data?: unknown;

  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.name = 'McpExecutionError';
    this.code = code;
    this.data = data;
  }
}

export function okToolResult(data: Record<string, unknown>, summary?: string): McpToolCallResult {
  const text = summary ? `${summary}\n\n${JSON.stringify(data, null, 2)}` : JSON.stringify(data, null, 2);
  return {
    content: [{ type: 'text', text }],
    structuredContent: data,
    isError: false,
  };
}

export function errToolResult(message: string, details?: Record<string, unknown>): McpToolCallResult {
  const payload = { error: message, ...(details || {}) };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: true,
  };
}

/**
 * Runs an async operation bounded by a timeout and an external AbortSignal.
 */
export async function runWithTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(externalSignal?.reason ?? new Error('Cancelled'));
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new McpExecutionError(JSON_RPC_ERROR.CANCELLED, 'Request cancelled by client.');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(new Error('Timeout'));
          reject(new McpExecutionError(JSON_RPC_ERROR.TIMEOUT, `Tool execution timed out after ${timeoutMs}ms.`));
        }, timeoutMs);
      }),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          'abort',
          () => {
            if (externalSignal?.aborted) {
              reject(new McpExecutionError(JSON_RPC_ERROR.CANCELLED, 'Request cancelled by client.'));
            }
          },
          { once: true }
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

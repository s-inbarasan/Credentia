/**
 * Credentia MCP Workspace Security Manager
 * Enforces strict filesystem sandboxing, path traversal protection,
 * symlink escape prevention, read/write separation, and size limits.
 */

import fs from 'node:fs';
import path from 'node:path';
import { JSON_RPC_ERROR, McpExecutionError } from './protocol.ts';

export const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface WorkspacePolicy {
  rootDir: string;
  allowWrites: boolean;
  allowNetwork: boolean;
  maxFileBytes: number;
  timeoutMs: number;
}

export function createWorkspacePolicy(options: Partial<WorkspacePolicy> = {}): WorkspacePolicy {
  const rawRoot = options.rootDir || process.env.CREDENTIA_MCP_WORKSPACE || process.cwd();
  const resolvedRoot = path.resolve(rawRoot);
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    throw new McpExecutionError(
      JSON_RPC_ERROR.PERMISSION_DENIED,
      `Configured workspace directory does not exist or is not a directory: ${resolvedRoot}`
    );
  }
  const realRoot = fs.realpathSync(resolvedRoot);
  return {
    rootDir: realRoot,
    allowWrites: Boolean(options.allowWrites),
    allowNetwork: options.allowNetwork !== undefined ? options.allowNetwork : true,
    maxFileBytes: options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES,
    timeoutMs: options.timeoutMs ?? 15_000,
  };
}

function assertInsideRoot(candidatePath: string, realRoot: string): void {
  const normalizedRoot = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
  if (candidatePath !== realRoot && !candidatePath.startsWith(normalizedRoot)) {
    throw new McpExecutionError(
      JSON_RPC_ERROR.PERMISSION_DENIED,
      'Path escapes the approved workspace directory.'
    );
  }
}

/**
 * Resolves a relative or absolute user-supplied path safely inside the workspace root.
 * Rejects null bytes, parent traversal escapes, and symlink escapes.
 */
export function resolveWorkspacePath(
  policy: WorkspacePolicy,
  userPath: string,
  options: { mustExist?: boolean } = {}
): string {
  if (!userPath || typeof userPath !== 'string') {
    throw new McpExecutionError(JSON_RPC_ERROR.INVALID_PARAMS, 'A non-empty workspace path is required.');
  }
  if (userPath.includes('\0')) {
    throw new McpExecutionError(JSON_RPC_ERROR.PERMISSION_DENIED, 'Null bytes are prohibited in paths.');
  }

  const target = path.isAbsolute(userPath)
    ? path.resolve(userPath)
    : path.resolve(policy.rootDir, userPath);

  assertInsideRoot(target, policy.rootDir);

  if (options.mustExist !== false && fs.existsSync(target)) {
    const realTarget = fs.realpathSync(target);
    assertInsideRoot(realTarget, policy.rootDir);
    return realTarget;
  }

  // For non-existent targets (e.g. write_file), walk up to the nearest existing ancestor and verify realpath
  let ancestor = path.dirname(target);
  while (!fs.existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) break;
    ancestor = parent;
  }
  if (fs.existsSync(ancestor)) {
    const realAncestor = fs.realpathSync(ancestor);
    assertInsideRoot(realAncestor, policy.rootDir);
  }

  return target;
}

export function readWorkspaceBytes(policy: WorkspacePolicy, userPath: string): {
  absolutePath: string;
  relativePath: string;
  bytes: Uint8Array;
  size: number;
} {
  const fullPath = resolveWorkspacePath(policy, userPath, { mustExist: true });
  const stat = fs.statSync(fullPath);
  if (!stat.isFile()) {
    throw new McpExecutionError(JSON_RPC_ERROR.INVALID_PARAMS, `Path is not a regular file: ${userPath}`);
  }
  if (stat.size > policy.maxFileBytes) {
    throw new McpExecutionError(
      JSON_RPC_ERROR.INVALID_PARAMS,
      `File exceeds workspace size limit (${stat.size} > ${policy.maxFileBytes} bytes).`
    );
  }
  const buf = fs.readFileSync(fullPath);
  return {
    absolutePath: fullPath,
    relativePath: path.relative(policy.rootDir, fullPath) || path.basename(fullPath),
    bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    size: stat.size,
  };
}

export function listWorkspaceEntries(
  policy: WorkspacePolicy,
  subDir = '.',
  maxDepth = 2,
  maxEntries = 200
): Array<{ path: string; type: 'file' | 'directory'; size?: number }> {
  const startDir = resolveWorkspacePath(policy, subDir, { mustExist: true });
  const stat = fs.statSync(startDir);
  if (!stat.isDirectory()) {
    throw new McpExecutionError(JSON_RPC_ERROR.INVALID_PARAMS, `Path is not a directory: ${subDir}`);
  }

  const results: Array<{ path: string; type: 'file' | 'directory'; size?: number }> = [];
  const skipDirs = new Set(['node_modules', '.git', 'dist', '.next', '.cache']);

  function walk(dir: string, depth: number) {
    if (results.length >= maxEntries) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (results.length >= maxEntries) return;
      if (entry.isSymbolicLink()) continue; // Do not follow symlinks during listing
      if (skipDirs.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(policy.rootDir, full);
      if (entry.isDirectory()) {
        results.push({ path: rel, type: 'directory' });
        if (depth < maxDepth) walk(full, depth + 1);
      } else if (entry.isFile()) {
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {
          size = 0;
        }
        results.push({ path: rel, type: 'file', size });
      }
    }
  }

  walk(startDir, 0);
  return results;
}

export function writeWorkspaceFileSafely(
  policy: WorkspacePolicy,
  userPath: string,
  content: string,
  options: { confirmed?: boolean; createBackup?: boolean } = {}
): { relativePath: string; bytesWritten: number; backupPath?: string } {
  if (!policy.allowWrites) {
    throw new McpExecutionError(
      JSON_RPC_ERROR.PERMISSION_DENIED,
      'Workspace writes are disabled. Restart the MCP server with --allow-writes to permit write operations.'
    );
  }
  if (!options.confirmed) {
    throw new McpExecutionError(
      JSON_RPC_ERROR.PERMISSION_DENIED,
      'Write operation requires explicit confirmed: true parameter.'
    );
  }

  const contentBytes = Buffer.byteLength(content, 'utf8');
  if (contentBytes > policy.maxFileBytes) {
    throw new McpExecutionError(
      JSON_RPC_ERROR.INVALID_PARAMS,
      `Content exceeds maximum allowed file size (${contentBytes} > ${policy.maxFileBytes} bytes).`
    );
  }

  const target = resolveWorkspacePath(policy, userPath, { mustExist: false });
  const parentDir = path.dirname(target);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }

  let backupPath: string | undefined;
  if (fs.existsSync(target) && options.createBackup !== false) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupPath = `${target}.credentia-bak-${stamp}`;
    fs.copyFileSync(target, backupPath);
  }

  fs.writeFileSync(target, content, 'utf8');
  return {
    relativePath: path.relative(policy.rootDir, target),
    bytesWritten: contentBytes,
    ...(backupPath ? { backupPath: path.relative(policy.rootDir, backupPath) } : {}),
  };
}

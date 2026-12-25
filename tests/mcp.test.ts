import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { redactForLog } from '../mcp/protocol.ts';
import { buildCompatibilityManifest, diffManifests } from '../mcp/capabilitySync.ts';
import { MCP_CLIENT_GUIDES } from '../src/data/mcpClients.ts';
import { buildClientAiSetupPrompt, buildOverviewAiSetupPrompt } from '../src/utils/aiSetupPrompt.ts';

const REPO_ROOT = process.cwd();
const SERVER_PATH = path.join(REPO_ROOT, 'mcp', 'server.ts');
const SETUP_PATH = path.join(REPO_ROOT, 'scripts', 'mcp', 'setup.mjs');

function startMcpClient(extraArgs: string[] = []) {
  const proc = spawn(process.execPath, [SERVER_PATH, ...extraArgs], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let nextId = 1;
  const pending = new Map<number, { resolve: (val: any) => void; reject: (err: Error) => void }>();

  proc.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString('utf8');
    let nlIdx: number;
    while ((nlIdx = stdoutBuf.indexOf('\n')) !== -1) {
      const line = stdoutBuf.slice(0, nlIdx).trim();
      stdoutBuf = stdoutBuf.slice(nlIdx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (typeof msg.id === 'number' && pending.has(msg.id)) {
        const entry = pending.get(msg.id)!;
        pending.delete(msg.id);
        entry.resolve(msg);
      }
    }
  });

  const stderrChunks: string[] = [];
  proc.stderr.on('data', (chunk) => stderrChunks.push(chunk.toString('utf8')));

  const request = (method: string, params?: Record<string, unknown>) =>
    new Promise<any>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error(`Timed out waiting for MCP response to ${method}`));
        }
      }, 8000);
    });

  const notify = (method: string, params?: Record<string, unknown>) => {
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  };

  const close = () =>
    new Promise<number | null>((resolve) => {
      proc.once('exit', (code) => resolve(code));
      proc.stdin.end();
    });

  return { proc, request, notify, close, stderr: () => stderrChunks.join('') };
}

test('MCP --check reports 63 tools, 7 browser-only, and zero unmapped web tools', () => {
  const out = execFileSync(process.execPath, [SERVER_PATH, '--check'], { encoding: 'utf8' });
  const report = JSON.parse(out);
  assert.equal(report.ok, true);
  assert.equal(report.toolCount, 63);
  assert.equal(report.browserOnlyCount, 7);
  assert.deepEqual(report.coverage.unmappedWebTools, []);
  assert.equal(report.allowWrites, false);
  assert.equal(report.namespaceCounts.security, 30);
  assert.equal(report.namespaceCounts.workspace, 4);
});

test('MCP STDIO handshake, tools/list, resources/list, resources/read, and tool execution', async () => {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-mcp-ws-'));
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-mcp-outside-'));
  let client: ReturnType<typeof startMcpClient> | undefined;
  try {
    fs.writeFileSync(path.join(tmpWs, 'sample.txt'), 'hello credentia', 'utf8');
    fs.writeFileSync(path.join(outsideDir, 'secret.txt'), 'top-secret', 'utf8');
    fs.symlinkSync(path.join(outsideDir, 'secret.txt'), path.join(tmpWs, 'escape-link.txt'));

    client = startMcpClient(['--workspace', tmpWs]);

    const init = await client.request('initialize', {
      protocolVersion: '2025-11-25',
      clientInfo: { name: 'node-test', version: '1.0.0' },
      capabilities: {},
    });
    assert.equal(init.result.protocolVersion, '2025-11-25');
    assert.equal(init.result.serverInfo.name, 'credentia-mcp');
    assert.equal(init.result.capabilities.tools.listChanged, true);

    client.notify('notifications/initialized');

    const ping = await client.request('ping');
    assert.deepEqual(ping.result, {});

    const listed = await client.request('tools/list');
    assert.equal(listed.result.tools.length, 63);

    const resources = await client.request('resources/list');
    assert.ok(resources.result.resources.some((r: any) => r.uri === 'credentia://docs/overview'));

    const docRes = await client.request('resources/read', { uri: 'credentia://docs/tools/security.hash' });
    assert.ok(docRes.result.contents[0].text.includes('security.hash'));

    // Execute across namespaces
    const hashRes = await client.request('tools/call', {
      name: 'security.hash',
      arguments: { input: 'credentia', algorithm: 'sha256' },
    });
    assert.equal(hashRes.result.isError, false);
    assert.equal(hashRes.result.structuredContent.hex.length, 64);

    const emailRes = await client.request('tools/call', {
      name: 'security.email_header_analyze',
      arguments: {
        headers: 'From: Alice <alice@example.com>\nReply-To: Eve <eve@evil.example>\nAuthentication-Results: spf=fail dkim=pass dmarc=fail',
      },
    });
    assert.equal(emailRes.result.isError, false);
    assert.equal(emailRes.result.structuredContent.authResults.spf, 'fail');
    assert.ok(emailRes.result.structuredContent.findings.length >= 2);

    const keyRes = await client.request('tools/call', {
      name: 'security.keypair_generate',
      arguments: { algorithm: 'ed25519', includePrivateKey: false },
    });
    assert.equal(keyRes.result.isError, false);
    assert.ok(keyRes.result.structuredContent.publicKeyPem.includes('BEGIN PUBLIC KEY'));
    assert.equal(keyRes.result.structuredContent.privateKeyPem, undefined);

    const cidrRes = await client.request('tools/call', {
      name: 'network.cidr_calculate',
      arguments: { cidr: '192.168.10.0/24' },
    });
    assert.equal(cidrRes.result.isError, false);

    // Invalid schema returns structured error
    const badArgs = await client.request('tools/call', {
      name: 'security.hash',
      arguments: { algorithm: 'UNKNOWN' },
    });
    assert.equal(badArgs.result.isError, true);
    assert.ok(Array.isArray(badArgs.result.structuredContent.validationErrors));

    // Unknown tool returns JSON-RPC method not found
    const missingTool = await client.request('tools/call', {
      name: 'security.nonexistent_tool',
      arguments: {},
    });
    assert.equal(missingTool.error.code, -32601);

    // Workspace traversal & symlink escape blocked
    const traversal = await client.request('tools/call', {
      name: 'workspace.read_file',
      arguments: { path: '../escape.txt' },
    });
    assert.equal(traversal.result.isError, true);
    assert.equal(traversal.result.structuredContent.code, 'PERMISSION_DENIED');

    const symlinkEscape = await client.request('tools/call', {
      name: 'workspace.read_file',
      arguments: { path: 'escape-link.txt' },
    });
    assert.equal(symlinkEscape.result.isError, true);
    assert.equal(symlinkEscape.result.structuredContent.code, 'PERMISSION_DENIED');

    // Write blocked by default (read-only)
    const writeBlocked = await client.request('tools/call', {
      name: 'workspace.write_file',
      arguments: { path: 'sample.txt', content: 'overwrite', confirmed: true },
    });
    assert.equal(writeBlocked.result.isError, true);
    assert.equal(writeBlocked.result.structuredContent.code, 'PERMISSION_DENIED');

    // SSRF blocked on loopback
    const ssrf = await client.request('tools/call', {
      name: 'network.check_headers',
      arguments: { url: 'http://127.0.0.1:8080/' },
    });
    assert.equal(ssrf.result.isError, true);

    const exitCode = await client.close();
    client = undefined;
    assert.equal(exitCode, 0);
  } finally {
    if (client && client.proc.exitCode === null) {
      client.proc.kill('SIGTERM');
    }
    fs.rmSync(tmpWs, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  }
});

test('MCP write requires both --allow-writes and confirmed: true and creates backup', async () => {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-mcp-write-'));
  try {
    fs.writeFileSync(path.join(tmpWs, 'note.txt'), 'original', 'utf8');
    const client = startMcpClient(['--workspace', tmpWs, '--allow-writes', '--no-network']);

    const unconfirmed = await client.request('tools/call', {
      name: 'workspace.write_file',
      arguments: { path: 'note.txt', content: 'new', confirmed: false },
    });
    assert.equal(unconfirmed.result.isError, true);
    assert.equal(fs.readFileSync(path.join(tmpWs, 'note.txt'), 'utf8'), 'original');

    const confirmed = await client.request('tools/call', {
      name: 'workspace.write_file',
      arguments: { path: 'note.txt', content: 'updated', confirmed: true },
    });
    assert.equal(confirmed.result.isError, false);
    assert.equal(fs.readFileSync(path.join(tmpWs, 'note.txt'), 'utf8'), 'updated');
    assert.ok(confirmed.result.structuredContent.backupPath.includes('.credentia-bak-'));

    // --no-network blocks live DNS lookup
    const netOff = await client.request('tools/call', {
      name: 'network.dns_lookup',
      arguments: { domain: 'example.com', type: 'A' },
    });
    assert.equal(netOff.result.isError, true);
    assert.equal(netOff.result.structuredContent.code, 'PERMISSION_DENIED');

    await client.close();
  } finally {
    fs.rmSync(tmpWs, { recursive: true, force: true });
  }
});

test('redactForLog masks secrets and PEM private keys', () => {
  const redacted = redactForLog({
    token: 'super-secret-value',
    password: 'pw',
    privateKeyPem: '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----',
    safe: 'ok',
  }) as Record<string, unknown>;
  assert.equal(redacted.token, '[REDACTED]');
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.privateKeyPem, '[REDACTED]');
  assert.equal(redacted.safe, 'ok');
});

test('capabilitySync detects added, modified, deprecated, and removed tools', () => {
  const base = buildCompatibilityManifest({ generatedAt: '2026-12-20T00:00:00Z' });
  const mutated = structuredClone(base);
  mutated.tools[0].schemaHash = 'changedhash0000';
  mutated.tools[1].deprecated = true;
  const removedName = mutated.tools.pop()!.name;
  mutated.tools.push({
    ...base.tools[0],
    name: 'developer.new_tool',
    schemaHash: 'newhash123456789',
  });
  mutated.catalogHash = 'differentcatalog';

  const diff = diffManifests(base, mutated);
  assert.equal(diff.catalogChanged, true);
  assert.deepEqual(diff.added, ['developer.new_tool']);
  assert.deepEqual(diff.removed, [removedName]);
  assert.equal(diff.modified.length, 1);
  assert.deepEqual(diff.deprecated, [mutated.tools[1].name]);
});

test('setup.mjs preserves unrelated servers, creates backup, aborts on bad JSON, and uninstalls cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-setup-'));
  const cfgPath = path.join(tmpDir, 'mcp.json');
  try {
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({ mcpServers: { existingServer: { command: 'echo', args: ['hi'] } } }, null, 2),
      'utf8'
    );

    // Dry run does not mutate file
    const dryOut = execFileSync(
      process.execPath,
      [SETUP_PATH, '--client', 'cursor', '--config-path', cfgPath, '--dry-run'],
      { encoding: 'utf8' }
    );
    assert.ok(dryOut.includes('credentia'));
    assert.ok(dryOut.includes('existingServer'));
    assert.equal(Object.keys(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).mcpServers).length, 1);

    // Install creates backup & preserves existingServer
    execFileSync(
      process.execPath,
      [SETUP_PATH, '--client', 'cursor', '--config-path', cfgPath, '--workspace', tmpDir],
      { encoding: 'utf8' }
    );
    const installed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.ok(installed.mcpServers.existingServer);
    assert.ok(installed.mcpServers.credentia);
    assert.ok(fs.readdirSync(tmpDir).some((f) => f.includes('.credentia-bak-')));

    // Uninstall removes only credentia
    execFileSync(
      process.execPath,
      [SETUP_PATH, '--client', 'cursor', '--config-path', cfgPath, '--uninstall'],
      { encoding: 'utf8' }
    );
    const afterRemove = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.ok(afterRemove.mcpServers.existingServer);
    assert.equal(afterRemove.mcpServers.credentia, undefined);

    // Malformed JSON aborts without clobbering
    fs.writeFileSync(cfgPath, '{ invalid json', 'utf8');
    assert.throws(() => {
      execFileSync(
        process.execPath,
        [SETUP_PATH, '--client', 'cursor', '--config-path', cfgPath],
        { stdio: 'pipe' }
      );
    });
    assert.equal(fs.readFileSync(cfgPath, 'utf8'), '{ invalid json');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AI setup prompt generator covers all 18 clients with paths, configs, and verification steps', () => {
  assert.equal(MCP_CLIENT_GUIDES.length, 18);
  for (const client of MCP_CLIENT_GUIDES) {
    const unixPrompt = buildClientAiSetupPrompt(client, 'unix', 'https://credentia-hq.vercel.app');
    assert.ok(unixPrompt.includes(client.name));
    assert.ok(unixPrompt.includes(client.configPathUnix));
    assert.ok(unixPrompt.includes(client.configSnippetUnix));
    assert.ok(unixPrompt.includes('npm run mcp:check'));
    assert.ok(unixPrompt.includes('npm run mcp:sync -- --check'));
    assert.ok(unixPrompt.includes(`https://credentia-hq.vercel.app/integrations/clients/${client.id}`));

    const winPrompt = buildClientAiSetupPrompt(client, 'windows', 'https://credentia-hq.vercel.app');
    assert.ok(winPrompt.includes('Primary Setup (Windows PowerShell)'));
    assert.ok(winPrompt.includes(client.configPathWindows));
    assert.ok(winPrompt.includes(client.installWindows));
  }

  const overviewPrompt = buildOverviewAiSetupPrompt('https://credentia-hq.vercel.app');
  assert.ok(overviewPrompt.includes('63 Tools Across 8 Namespaces'));
  assert.ok(overviewPrompt.includes('https://credentia-hq.vercel.app/.well-known/ard.json'));
});

/**
 * Dedicated Web Worker executing browser-native security utilities off the
 * main UI thread with live progress messages and real cancellation via
 * `worker.terminate()`. Zero network calls, zero local-engine dependency.
 */

export type BrowserTaskId = 'sha256' | 'entropy' | 'yara_lint';

export interface BrowserTaskRequest {
  taskId: BrowserTaskId;
  input: string;
}

export interface BrowserTaskMessage {
  type: 'progress' | 'done' | 'error';
  progressPct?: number;
  stage?: string;
  durationMs?: number;
  result?: Record<string, unknown>;
  error?: string;
}

function bytesToHex(buf: ArrayBuffer): string {
  const arr = new Uint8Array(buf);
  let hex = '';
  for (let i = 0; i < arr.length; i++) {
    hex += arr[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function runDigest(input: string, startedAt: number): Promise<BrowserTaskMessage> {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(input);
  self.postMessage({ type: 'progress', progressPct: 25, stage: 'Encoding UTF-8 bytes' } satisfies BrowserTaskMessage);
  const sha256 = bytesToHex(await crypto.subtle.digest('SHA-256', bytes));
  self.postMessage({ type: 'progress', progressPct: 65, stage: 'Computing SHA-512' } satisfies BrowserTaskMessage);
  const sha512 = bytesToHex(await crypto.subtle.digest('SHA-512', bytes));
  self.postMessage({ type: 'progress', progressPct: 90, stage: 'Computing SHA-1 (legacy check)' } satisfies BrowserTaskMessage);
  const sha1 = bytesToHex(await crypto.subtle.digest('SHA-1', bytes));

  return {
    type: 'done',
    progressPct: 100,
    stage: 'completed',
    durationMs: Math.round(performance.now() - startedAt),
    result: {
      task: 'Web Crypto Cryptographic Digests',
      byteLength: bytes.byteLength,
      sha256,
      sha512,
      sha1Legacy: sha1,
      runtime: 'Browser Web Worker + SubtleCrypto',
    },
  };
}

function runEntropy(input: string, startedAt: number): BrowserTaskMessage {
  const bytes = new TextEncoder().encode(input);
  const len = bytes.length;
  if (len === 0) {
    return { type: 'error', error: 'Provide non-empty text or payload bytes to analyze entropy.' };
  }
  const counts = new Uint32Array(256);
  const step = Math.max(1, Math.floor(len / 4));
  for (let i = 0; i < len; i++) {
    counts[bytes[i]] += 1;
    if (i > 0 && i % step === 0) {
      self.postMessage({
        type: 'progress',
        progressPct: Math.min(85, Math.round((i / len) * 85)),
        stage: `Scanning byte frequencies (${i}/${len})`,
      } satisfies BrowserTaskMessage);
    }
  }
  let shannon = 0;
  let uniqueBytes = 0;
  for (let i = 0; i < 256; i++) {
    if (counts[i] === 0) continue;
    uniqueBytes += 1;
    const p = counts[i] / len;
    shannon -= p * Math.log2(p);
  }
  const entropy = Number(shannon.toFixed(4));
  const classification =
    entropy >= 7.2
      ? 'High (likely encrypted, compressed, or random)'
      : entropy >= 5.5
        ? 'Moderate (dense text, Base64, or mixed bytecode)'
        : 'Low (plaintext, structured config, or repetitive data)';

  return {
    type: 'done',
    progressPct: 100,
    stage: 'completed',
    durationMs: Math.round(performance.now() - startedAt),
    result: {
      task: 'Shannon Entropy Analysis',
      byteLength: len,
      uniqueByteValues: uniqueBytes,
      shannonEntropyBitsPerByte: entropy,
      maxEntropyBitsPerByte: 8,
      classification,
      runtime: 'Browser Web Worker',
    },
  };
}

function runYaraLint(input: string, startedAt: number): BrowserTaskMessage {
  const lines = input.split(/\r?\n/);
  const findings: Array<{ severity: string; line: number; rule: string; message: string }> = [];
  const seenRules = new Set<string>();
  let braceDepth = 0;
  let ruleCount = 0;

  self.postMessage({ type: 'progress', progressPct: 20, stage: 'Scanning rule headers & braces' } satisfies BrowserTaskMessage);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    const ruleMatch = /^\s*(?:global\s+|private\s+)?rule\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
    if (ruleMatch) {
      ruleCount += 1;
      const name = ruleMatch[1];
      if (seenRules.has(name)) {
        findings.push({ severity: 'high', line: lineNo, rule: 'duplicate-rule', message: `Duplicate rule name "${name}".` });
      }
      seenRules.add(name);
    }
    const strMatch = /^\s*(\$[A-Za-z0-9_]+)\s*=\s*"([^"]*)"/.exec(line);
    if (strMatch && strMatch[2].length > 0 && strMatch[2].length < 4) {
      findings.push({ severity: 'low', line: lineNo, rule: 'short-literal', message: `String ${strMatch[1]} is shorter than 4 chars and may slow scanning.` });
    }
    if (/\/\.\*/.test(line)) {
      findings.push({ severity: 'medium', line: lineNo, rule: 'greedy-regex', message: 'Unbounded greedy regex (.*) can cause excessive backtracking.' });
    }
    for (const ch of line) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth -= 1;
    }
  }
  if (braceDepth !== 0) {
    findings.push({
      severity: 'high',
      line: lines.length,
      rule: 'unbalanced-braces',
      message: `Unbalanced curly braces (net depth: ${braceDepth}).`,
    });
  }
  self.postMessage({ type: 'progress', progressPct: 80, stage: 'Checking string usage' } satisfies BrowserTaskMessage);
  if (ruleCount === 0) {
    findings.push({ severity: 'info', line: 1, rule: 'no-rules-found', message: 'No "rule <name>" declarations detected.' });
  }

  return {
    type: 'done',
    progressPct: 100,
    stage: 'completed',
    durationMs: Math.round(performance.now() - startedAt),
    result: {
      task: 'YARA Static Rule Lint',
      rulesDetected: ruleCount,
      linesScanned: lines.length,
      findingCount: findings.length,
      findings,
      runtime: 'Browser Web Worker (static check — use Local Engine for native YARA/YARA-X binary scans)',
    },
  };
}

self.onmessage = async (event: MessageEvent<BrowserTaskRequest>) => {
  const { taskId, input } = event.data;
  const startedAt = performance.now();
  try {
    let response: BrowserTaskMessage;
    if (taskId === 'sha256') response = await runDigest(input, startedAt);
    else if (taskId === 'entropy') response = runEntropy(input, startedAt);
    else if (taskId === 'yara_lint') response = runYaraLint(input, startedAt);
    else response = { type: 'error', error: `Unknown browser worker task: ${taskId}` };
    self.postMessage(response);
  } catch (err) {
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : 'Worker execution failed.',
    } satisfies BrowserTaskMessage);
  }
};

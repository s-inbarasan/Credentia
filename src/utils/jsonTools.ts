export interface JsonStats {
  valid: boolean;
  error?: string;
  errorLine?: number;
  errorColumn?: number;
  rootType: string;
  keyCount: number;
  maxDepth: number;
  arrayCount: number;
  byteSize: number;
}

export function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonKeys);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortJsonKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

function measureValue(value: unknown, depth: number): { keys: number; arrays: number; maxDepth: number } {
  if (Array.isArray(value)) {
    let keys = 0;
    let arrays = 1;
    let maxDepth = depth;
    for (const item of value) {
      const m = measureValue(item, depth + 1);
      keys += m.keys;
      arrays += m.arrays;
      if (m.maxDepth > maxDepth) maxDepth = m.maxDepth;
    }
    return { keys, arrays, maxDepth };
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.values(value as Record<string, unknown>);
    let keys = entries.length;
    let arrays = 0;
    let maxDepth = depth;
    for (const v of entries) {
      const m = measureValue(v, depth + 1);
      keys += m.keys;
      arrays += m.arrays;
      if (m.maxDepth > maxDepth) maxDepth = m.maxDepth;
    }
    return { keys, arrays, maxDepth };
  }
  return { keys: 0, arrays: 0, maxDepth: depth };
}

function locateJsonError(raw: string, message: string): { line?: number; column?: number } {
  const posMatch = message.match(/position\s+(\d+)/i);
  if (!posMatch) return {};
  const pos = Number(posMatch[1]);
  if (!Number.isFinite(pos) || pos < 0) return {};
  const before = raw.slice(0, pos);
  const lines = before.split('\n');
  return {
    line: lines.length,
    column: (lines[lines.length - 1]?.length || 0) + 1,
  };
}

export function analyzeJson(raw: string): { parsed?: unknown; stats: JsonStats } {
  const byteSize = new TextEncoder().encode(raw).length;
  if (!raw.trim()) {
    return {
      stats: {
        valid: false,
        error: 'Enter or drop JSON content to validate.',
        rootType: 'none',
        keyCount: 0,
        maxDepth: 0,
        arrayCount: 0,
        byteSize: 0,
      },
    };
  }
  try {
    const parsed = JSON.parse(raw);
    const rootType = Array.isArray(parsed)
      ? `Array (${parsed.length} items)`
      : parsed === null
        ? 'null'
        : typeof parsed === 'object'
          ? 'Object'
          : typeof parsed;
    const m = measureValue(parsed, 1);
    return {
      parsed,
      stats: {
        valid: true,
        rootType,
        keyCount: m.keys,
        maxDepth: m.maxDepth,
        arrayCount: m.arrays,
        byteSize,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON syntax.';
    const loc = locateJsonError(raw, msg);
    return {
      stats: {
        valid: false,
        error: msg,
        errorLine: loc.line,
        errorColumn: loc.column,
        rootType: 'invalid',
        keyCount: 0,
        maxDepth: 0,
        arrayCount: 0,
        byteSize,
      },
    };
  }
}

export function formatJson(
  raw: string,
  options: { indent: number | 'minify'; sortKeys: boolean }
): { output?: string; stats: JsonStats } {
  const { parsed, stats } = analyzeJson(raw);
  if (!stats.valid) return { stats };
  const target = options.sortKeys ? sortJsonKeys(parsed) : parsed;
  const output =
    options.indent === 'minify'
      ? JSON.stringify(target)
      : JSON.stringify(target, null, options.indent);
  return { output, stats };
}

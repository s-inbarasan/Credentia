export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  bytes: number;
  readingTimeMin: number;
  speakingTimeMin: number;
  topKeywords: Array<{ word: string; count: number }>;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'are', 'was', 'were', 'have', 'has',
  'had', 'not', 'but', 'from', 'they', 'will', 'would', 'can', 'could', 'you', 'your',
  'our', 'their', 'into', 'about', 'there', 'which', 'when', 'what', 'been', 'also',
  'more', 'than', 'then', 'them', 'some', 'only', 'just', 'like', 'over', 'such',
]);

export function analyzeText(text: string): TextStats {
  const characters = text.length;
  const charactersNoSpaces = text.replace(/\s+/g, '').length;
  const wordList = text.trim() ? text.trim().split(/\s+/) : [];
  const words = wordList.length;
  const sentences = text.trim()
    ? (text.match(/[.!?]+(?=\s|$)/g) || []).length || 1
    : 0;
  const paragraphs = text.trim()
    ? text.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length
    : 0;
  const lines = text ? text.split(/\r?\n/).length : 0;
  const bytes = new TextEncoder().encode(text).length;

  const readingTimeMin = Math.max(words > 0 ? 1 : 0, Math.ceil(words / 220));
  const speakingTimeMin = Math.max(words > 0 ? 1 : 0, Math.ceil(words / 130));

  const freq = new Map<string, number>();
  for (const raw of wordList) {
    const clean = raw.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    if (clean.length < 3 || STOP_WORDS.has(clean)) continue;
    freq.set(clean, (freq.get(clean) || 0) + 1);
  }
  const topKeywords = Array.from(freq.entries())
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 8);

  return {
    characters,
    charactersNoSpaces,
    words,
    sentences,
    paragraphs,
    lines,
    bytes,
    readingTimeMin,
    speakingTimeMin,
    topKeywords,
  };
}

function splitWordsForCase(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export type CaseAction =
  | 'upper'
  | 'lower'
  | 'title'
  | 'sentence'
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'kebab'
  | 'constant'
  | 'slug';

export function convertCase(input: string, action: CaseAction): string {
  switch (action) {
    case 'upper':
      return input.toUpperCase();
    case 'lower':
      return input.toLowerCase();
    case 'title':
      return input.replace(/\b([a-zA-Z])([a-zA-Z]*)/g, (_, first, rest) =>
        `${first.toUpperCase()}${rest.toLowerCase()}`
      );
    case 'sentence':
      return input
        .toLowerCase()
        .replace(/(^\s*|[.!?]\s+)([a-z])/g, (_, prefix, ch) => `${prefix}${ch.toUpperCase()}`);
    case 'camel': {
      const words = splitWordsForCase(input);
      return words
        .map((w, i) =>
          i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()
        )
        .join('');
    }
    case 'pascal':
      return splitWordsForCase(input)
        .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
        .join('');
    case 'snake':
      return splitWordsForCase(input).map((w) => w.toLowerCase()).join('_');
    case 'kebab':
      return splitWordsForCase(input).map((w) => w.toLowerCase()).join('-');
    case 'constant':
      return splitWordsForCase(input).map((w) => w.toUpperCase()).join('_');
    case 'slug':
      return input
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/[\s_-]+/g, '-');
  }
}

export interface DiffLine {
  type: 'equal' | 'added' | 'removed';
  text: string;
  leftNum?: number;
  rightNum?: number;
}

export interface DiffSummary {
  lines: DiffLine[];
  added: number;
  removed: number;
  unchanged: number;
  unified: string;
}

/**
 * Line-by-line LCS diff with optional case-insensitive & whitespace-normalized matching.
 */
export function computeTextDiff(
  leftRaw: string,
  rightRaw: string,
  options: { ignoreCase?: boolean; ignoreWhitespace?: boolean } = {}
): DiffSummary {
  const left = leftRaw ? leftRaw.split(/\r?\n/) : [];
  const right = rightRaw ? rightRaw.split(/\r?\n/) : [];

  const norm = (s: string) => {
    let out = s;
    if (options.ignoreWhitespace) out = out.trim().replace(/\s+/g, ' ');
    if (options.ignoreCase) out = out.toLowerCase();
    return out;
  };

  const n = left.length;
  const m = right.length;
  // Cap DP table safely for very large inputs
  const useSimple = n * m > 120000;
  const lines: DiffLine[] = [];

  if (useSimple) {
    const maxLen = Math.max(n, m);
    for (let i = 0; i < maxLen; i++) {
      const a = left[i];
      const b = right[i];
      if (a !== undefined && b !== undefined && norm(a) === norm(b)) {
        lines.push({ type: 'equal', text: a, leftNum: i + 1, rightNum: i + 1 });
      } else {
        if (a !== undefined) lines.push({ type: 'removed', text: a, leftNum: i + 1 });
        if (b !== undefined) lines.push({ type: 'added', text: b, rightNum: i + 1 });
      }
    }
  } else {
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (norm(left[i]) === norm(right[j])) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (norm(left[i]) === norm(right[j])) {
        lines.push({ type: 'equal', text: right[j], leftNum: i + 1, rightNum: j + 1 });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        lines.push({ type: 'removed', text: left[i], leftNum: i + 1 });
        i++;
      } else {
        lines.push({ type: 'added', text: right[j], rightNum: j + 1 });
        j++;
      }
    }
    while (i < n) {
      lines.push({ type: 'removed', text: left[i], leftNum: i + 1 });
      i++;
    }
    while (j < m) {
      lines.push({ type: 'added', text: right[j], rightNum: j + 1 });
      j++;
    }
  }

  let added = 0;
  let removed = 0;
  let unchanged = 0;
  const unifiedLines: string[] = ['--- Original', '+++ Modified'];
  for (const l of lines) {
    if (l.type === 'added') {
      added++;
      unifiedLines.push(`+ ${l.text}`);
    } else if (l.type === 'removed') {
      removed++;
      unifiedLines.push(`- ${l.text}`);
    } else {
      unchanged++;
      unifiedLines.push(`  ${l.text}`);
    }
  }

  return { lines, added, removed, unchanged, unified: unifiedLines.join('\n') };
}

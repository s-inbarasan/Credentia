export interface YaraLintIssue {
  severity: 'error' | 'warning' | 'info';
  rule?: string;
  message: string;
}

export interface YaraRuleSummary {
  name: string;
  modifiers: string[];
  tags: string[];
  metaKeys: string[];
  strings: Array<{ id: string; kind: 'text' | 'hex' | 'regex'; preview: string }>;
  hasCondition: boolean;
  unreferencedStrings: string[];
}

export interface YaraLintResult {
  imports: string[];
  rules: YaraRuleSummary[];
  issues: YaraLintIssue[];
  errorCount: number;
  warningCount: number;
}

/**
 * Pure static parser & structural linter for YARA / YARA-X rules.
 * Runs entirely in browser memory and never compiles or executes patterns against host files.
 */
export function lintYaraRules(source: string): YaraLintResult {
  const issues: YaraLintIssue[] = [];
  const imports: string[] = [];
  const rules: YaraRuleSummary[] = [];

  // Strip block comments and line comments while keeping string literals intact best-effort
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1');

  for (const m of stripped.matchAll(/^\s*import\s+"([^"]+)"/gm)) {
    imports.push(m[1]);
  }

  // Balance check across entire file
  let depth = 0;
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < 0) {
        issues.push({ severity: 'error', message: 'Unexpected closing brace "}" before a matching opening brace.' });
        depth = 0;
      }
    }
  }
  if (depth > 0) {
    issues.push({ severity: 'error', message: `Unclosed rule block: ${depth} missing closing brace(s) "}".` });
  }

  // Match top-level rule blocks
  const ruleHeaderRe = /\b((?:(?:private|global)\s+)*)rule\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*([A-Za-z0-9_\s]+?))?\s*\{/g;
  const seenRuleNames = new Set<string>();

  let match: RegExpExecArray | null;
  while ((match = ruleHeaderRe.exec(stripped)) !== null) {
    const modifiers = match[1].trim() ? match[1].trim().split(/\s+/) : [];
    const name = match[2];
    const tags = match[3] ? match[3].trim().split(/\s+/).filter(Boolean) : [];

    if (seenRuleNames.has(name)) {
      issues.push({ severity: 'error', rule: name, message: `Duplicate rule identifier "${name}".` });
    }
    seenRuleNames.add(name);

    // Find matching closing brace for rule body
    let braceCount = 1;
    let cursor = ruleHeaderRe.lastIndex;
    while (cursor < stripped.length && braceCount > 0) {
      if (stripped[cursor] === '{') braceCount++;
      else if (stripped[cursor] === '}') braceCount--;
      cursor++;
    }
    const body = stripped.slice(ruleHeaderRe.lastIndex, Math.max(ruleHeaderRe.lastIndex, cursor - 1));

    const metaIdx = body.search(/(?:^|\s)meta\s*:/);
    const stringsIdx = body.search(/(?:^|\s)strings\s*:/);
    const condIdx = body.search(/(?:^|\s)condition\s*:/);

    const sectionBounds = [
      { key: 'meta', idx: metaIdx },
      { key: 'strings', idx: stringsIdx },
      { key: 'condition', idx: condIdx },
    ]
      .filter((s) => s.idx >= 0)
      .sort((a, b) => a.idx - b.idx);

    const getSection = (key: string): string => {
      const pos = sectionBounds.findIndex((s) => s.key === key);
      if (pos < 0) return '';
      const start = sectionBounds[pos].idx;
      const end = pos + 1 < sectionBounds.length ? sectionBounds[pos + 1].idx : body.length;
      return body.slice(start, end);
    };

    const metaSec = getSection('meta');
    const stringsSec = getSection('strings');
    const condSec = getSection('condition');

    const metaKeys = [...metaSec.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)].map((m) => m[1]);
    if (metaKeys.length === 0) {
      issues.push({ severity: 'info', rule: name, message: 'No "meta:" section found — adding description and author helps rule triage.' });
    }

    const strings: YaraRuleSummary['strings'] = [];
    const seenIds = new Set<string>();
    const stringLineRe = /^\s*(\$[A-Za-z0-9_]*)\s*=\s*(.+)$/gm;
    let sm: RegExpExecArray | null;
    while ((sm = stringLineRe.exec(stringsSec)) !== null) {
      const id = sm[1];
      const rhs = sm[2].trim();
      if (id !== '$' && seenIds.has(id)) {
        issues.push({ severity: 'error', rule: name, message: `Duplicate string identifier "${id}".` });
      }
      seenIds.add(id);

      let kind: 'text' | 'hex' | 'regex' = 'text';
      if (rhs.startsWith('{')) kind = 'hex';
      else if (rhs.startsWith('/')) kind = 'regex';

      if (kind === 'text') {
        const lit = rhs.match(/^"((?:[^"\\]|\\.)*)"/);
        if (lit && lit[1].length > 0 && lit[1].length < 4) {
          issues.push({
            severity: 'warning',
            rule: name,
            message: `Short literal string ${id} ("${lit[1]}") may slow down YARA scanning.`,
          });
        }
      }
      if (kind === 'hex' && /\[\d*-\d*\]/.test(rhs) && /\[-\d*\]|\[\d*-\]/.test(rhs)) {
        issues.push({ severity: 'warning', rule: name, message: `Unbounded hex jump in ${id} can degrade performance or fail YARA-X strict checks.` });
      }
      if (kind === 'regex' && /(\.\*|\.\+)/.test(rhs)) {
        issues.push({ severity: 'warning', rule: name, message: `Greedy regex quantifier (.* or .+) in ${id} can cause excessive backtracking.` });
      }

      strings.push({ id, kind, preview: rhs.slice(0, 72) });
    }

    const hasCondition = condIdx >= 0;
    const condBody = condSec.replace(/^\s*condition\s*:/, '').trim();
    if (!hasCondition || !condBody) {
      issues.push({ severity: 'error', rule: name, message: 'Rule is missing a non-empty "condition:" section.' });
    }

    // Detect unreferenced named strings
    const unreferencedStrings: string[] = [];
    const usesWildcard = /\bthem\b/.test(condBody) || /\$[A-Za-z0-9_]*\*/.test(condBody);
    if (!usesWildcard && hasCondition) {
      for (const s of strings) {
        if (s.id === '$') continue;
        const esc = s.id.replace('$', '\\$');
        const used =
          new RegExp(`${esc}\\b`).test(condBody) ||
          new RegExp(`#${esc.slice(2)}\\b`).test(condBody) ||
          new RegExp(`@${esc.slice(2)}\\b`).test(condBody) ||
          new RegExp(`!${esc.slice(2)}\\b`).test(condBody);
        if (!used) {
          unreferencedStrings.push(s.id);
          issues.push({ severity: 'warning', rule: name, message: `String "${s.id}" is declared but never referenced in condition.` });
        }
      }
    }

    rules.push({ name, modifiers, tags, metaKeys, strings, hasCondition, unreferencedStrings });
  }

  if (rules.length === 0) {
    issues.push({ severity: 'error', message: 'No valid YARA rule declarations found (expected "rule <name> { ... }").' });
  }

  return {
    imports: [...new Set(imports)],
    rules,
    issues,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
  };
}

export const SAMPLE_YARA_RULE = `import "pe"

rule suspicious_powershell_launcher : scripting defense_evasion {
    meta:
        description = "Detects encoded PowerShell command flags in sample scripts"
        author = "Credentia Sample"
        reference = "https://virustotal.github.io/yara-x/"

    strings:
        $ps_exec = "powershell" nocase ascii wide
        $enc_flag = "-EncodedCommand" nocase ascii
        $hex_hdr = { 4D 5A 90 00 03 00 }
        $unused_note = "debug_marker_example"

    condition:
        $ps_exec and $enc_flag and not ($hex_hdr at 0)
}`;

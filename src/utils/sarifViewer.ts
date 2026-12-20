export type SarifLevel = 'error' | 'warning' | 'note' | 'none';

export interface SarifFinding {
  id: string;
  toolName: string;
  ruleId: string;
  ruleName?: string;
  level: SarifLevel;
  message: string;
  file?: string;
  startLine?: number;
  endLine?: number;
  snippet?: string;
  helpUri?: string;
  helpText?: string;
  tags: string[];
  fingerprint?: string;
}

export interface SarifReportSummary {
  version: string;
  runCount: number;
  tools: string[];
  totalFindings: number;
  counts: Record<SarifLevel, number>;
  uniqueRules: number;
  uniqueFiles: number;
  findings: SarifFinding[];
}

function normalizeLevel(raw: unknown, ruleDefault?: unknown): SarifLevel {
  const val = typeof raw === 'string' ? raw.toLowerCase() : typeof ruleDefault === 'string' ? ruleDefault.toLowerCase() : 'warning';
  if (val === 'error') return 'error';
  if (val === 'warning') return 'warning';
  if (val === 'note') return 'note';
  if (val === 'none') return 'none';
  return 'warning';
}

export function parseSarifReport(rawText: string): { ok: true; data: SarifReportSummary } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON. Provide a valid SARIF v2.1.0 report (.sarif or .json).' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Expected a SARIF JSON object with a "runs" array.' };
  }

  const doc = parsed as Record<string, unknown>;
  if (!Array.isArray(doc.runs)) {
    return { ok: false, error: 'Missing "runs" array. This does not look like a SARIF report.' };
  }

  const version = typeof doc.version === 'string' ? doc.version : '2.1.0';
  const tools = new Set<string>();
  const findings: SarifFinding[] = [];
  const counts: Record<SarifLevel, number> = { error: 0, warning: 0, note: 0, none: 0 };
  const ruleIds = new Set<string>();
  const files = new Set<string>();
  let idx = 0;

  for (const runRaw of doc.runs) {
    if (!runRaw || typeof runRaw !== 'object') continue;
    const run = runRaw as Record<string, unknown>;
    const toolObj = run.tool && typeof run.tool === 'object' ? (run.tool as Record<string, unknown>) : undefined;
    const driver = toolObj?.driver && typeof toolObj.driver === 'object' ? (toolObj.driver as Record<string, unknown>) : undefined;
    const toolName =
      typeof driver?.name === 'string' && driver.name.trim()
        ? `${driver.name.trim()}${typeof driver.version === 'string' && driver.version ? ` ${driver.version}` : ''}`
        : 'Unknown scanner';
    tools.add(toolName);

    const ruleMap = new Map<string, Record<string, unknown>>();
    if (Array.isArray(driver?.rules)) {
      for (const ruleRaw of driver.rules) {
        if (ruleRaw && typeof ruleRaw === 'object') {
          const r = ruleRaw as Record<string, unknown>;
          if (typeof r.id === 'string') ruleMap.set(r.id, r);
        }
      }
    }

    const results = Array.isArray(run.results) ? run.results : [];
    for (const resRaw of results) {
      if (!resRaw || typeof resRaw !== 'object') continue;
      const res = resRaw as Record<string, unknown>;
      const ruleId = typeof res.ruleId === 'string' ? res.ruleId : 'unspecified-rule';
      const ruleDef = ruleMap.get(ruleId);
      const defaultCfg = ruleDef?.defaultConfiguration && typeof ruleDef.defaultConfiguration === 'object'
        ? (ruleDef.defaultConfiguration as Record<string, unknown>)
        : undefined;
      const level = normalizeLevel(res.level, defaultCfg?.level);
      counts[level]++;
      ruleIds.add(ruleId);

      const msgObj = res.message && typeof res.message === 'object' ? (res.message as Record<string, unknown>) : undefined;
      const message =
        typeof msgObj?.text === 'string'
          ? msgObj.text
          : typeof msgObj?.markdown === 'string'
            ? msgObj.markdown
            : 'No description provided.';

      let file: string | undefined;
      let startLine: number | undefined;
      let endLine: number | undefined;
      let snippet: string | undefined;
      if (Array.isArray(res.locations) && res.locations[0] && typeof res.locations[0] === 'object') {
        const loc = res.locations[0] as Record<string, unknown>;
        const phys = loc.physicalLocation && typeof loc.physicalLocation === 'object' ? (loc.physicalLocation as Record<string, unknown>) : undefined;
        const art = phys?.artifactLocation && typeof phys.artifactLocation === 'object' ? (phys.artifactLocation as Record<string, unknown>) : undefined;
        if (typeof art?.uri === 'string') {
          file = art.uri;
          files.add(file);
        }
        const region = phys?.region && typeof phys.region === 'object' ? (phys.region as Record<string, unknown>) : undefined;
        if (typeof region?.startLine === 'number') startLine = region.startLine;
        if (typeof region?.endLine === 'number') endLine = region.endLine;
        const snip = region?.snippet && typeof region.snippet === 'object' ? (region.snippet as Record<string, unknown>) : undefined;
        if (typeof snip?.text === 'string') snippet = snip.text;
      }

      const props = ruleDef?.properties && typeof ruleDef.properties === 'object' ? (ruleDef.properties as Record<string, unknown>) : undefined;
      const tags = Array.isArray(props?.tags) ? props.tags.filter((t): t is string => typeof t === 'string') : [];
      const helpObj = ruleDef?.help && typeof ruleDef.help === 'object' ? (ruleDef.help as Record<string, unknown>) : undefined;
      const helpUri = typeof ruleDef?.helpUri === 'string' ? ruleDef.helpUri : undefined;
      const helpText = typeof helpObj?.text === 'string' ? helpObj.text : undefined;
      const ruleName = typeof ruleDef?.name === 'string' ? ruleDef.name : undefined;
      const fpObj = res.partialFingerprints && typeof res.partialFingerprints === 'object'
        ? Object.values(res.partialFingerprints as Record<string, unknown>).find((v) => typeof v === 'string') as string | undefined
        : undefined;

      findings.push({
        id: `f-${++idx}`,
        toolName,
        ruleId,
        ruleName,
        level,
        message,
        file,
        startLine,
        endLine,
        snippet,
        helpUri,
        helpText,
        tags,
        fingerprint: fpObj,
      });
    }
  }

  return {
    ok: true,
    data: {
      version,
      runCount: doc.runs.length,
      tools: [...tools],
      totalFindings: findings.length,
      counts,
      uniqueRules: ruleIds.size,
      uniqueFiles: files.size,
      findings,
    },
  };
}

export function sarifFindingsToCsv(findings: SarifFinding[]): string {
  const esc = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ['level', 'tool', 'rule_id', 'file', 'line', 'message', 'tags'].join(',');
  const rows = findings.map((f) =>
    [
      esc(f.level),
      esc(f.toolName),
      esc(f.ruleId),
      esc(f.file || ''),
      f.startLine ? String(f.startLine) : '',
      esc(f.message),
      esc(f.tags.join('; ')),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export const SAMPLE_SARIF = JSON.stringify(
  {
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [
      {
        tool: {
          driver: {
            name: 'Semgrep',
            version: '1.x',
            rules: [
              {
                id: 'javascript.express.security.audit.xss.direct-response-write',
                name: 'Reflected XSS Response',
                defaultConfiguration: { level: 'error' },
                helpUri: 'https://semgrep.dev/r',
                properties: { tags: ['security', 'CWE-79'] },
              },
              {
                id: 'dockerfile.security.missing-user',
                name: 'Container Runs As Root',
                defaultConfiguration: { level: 'warning' },
                properties: { tags: ['security', 'docker', 'CWE-250'] },
              },
            ],
          },
        },
        results: [
          {
            ruleId: 'javascript.express.security.audit.xss.direct-response-write',
            level: 'error',
            message: { text: 'Unsanitized user input passed directly into HTML response.' },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: 'src/routes/search.ts' },
                  region: { startLine: 42, snippet: { text: 'res.send(`<h1>${req.query.q}</h1>`);' } },
                },
              },
            ],
          },
          {
            ruleId: 'dockerfile.security.missing-user',
            level: 'warning',
            message: { text: 'Dockerfile does not define a non-root USER instruction.' },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: 'Dockerfile' },
                  region: { startLine: 18, snippet: { text: 'CMD ["node", "server.js"]' } },
                },
              },
            ],
          },
        ],
      },
      {
        tool: {
          driver: {
            name: 'Trivy',
            version: '0.x',
            rules: [
              {
                id: 'CVE-2026-0001-EXAMPLE',
                name: 'Example Dependency Advisory',
                defaultConfiguration: { level: 'note' },
                properties: { tags: ['vulnerability', 'example'] },
              },
            ],
          },
        },
        results: [
          {
            ruleId: 'CVE-2026-0001-EXAMPLE',
            level: 'note',
            message: { text: 'Synthetic sample advisory for demonstrating SARIF multi-run triage.' },
            locations: [{ physicalLocation: { artifactLocation: { uri: 'package-lock.json' }, region: { startLine: 128 } } }],
          },
        ],
      },
    ],
  },
  null,
  2
);

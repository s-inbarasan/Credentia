export type DependencyEcosystem = 'npm' | 'PyPI' | 'Go';

export interface ParsedDependency {
  ecosystem: DependencyEcosystem;
  name: string;
  rawSpec: string;
  version: string;
  pinned: boolean;
  scope: string;
  note?: string;
}

export interface ManifestParseResult {
  format: 'package.json' | 'requirements.txt' | 'go.mod' | 'unknown';
  dependencies: ParsedDependency[];
  skippedCount: number;
  warnings: string[];
}

export interface PackageQueryTuple {
  ecosystem: DependencyEcosystem;
  name: string;
  version: string;
}

export type AdvisorySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN';

export interface AuditVulnerability {
  id: string;
  aliases: string[];
  summary: string;
  severityLabel: AdvisorySeverity;
  cvssScore: number | null;
  packageName: string;
  ecosystem: DependencyEcosystem;
  installedVersion: string;
  fixedVersions: string[];
  references: string[];
}

export interface DependencyAuditReport {
  totalChecked: number;
  vulnerablePackages: number;
  totalAdvisories: number;
  truncatedHydration: boolean;
  vulnerabilities: AuditVulnerability[];
}

export const MAX_OSV_BATCH_PACKAGES = 100;
const MAX_PARSED_ROWS = 250;

function neutralizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function normalizeNpmVersion(rawSpec: string): { version: string; pinned: boolean; note?: string } {
  const spec = rawSpec.trim();
  if (!spec || spec === '*' || /^latest$/i.test(spec)) {
    return { version: '', pinned: false, note: 'Unpinned wildcard version cannot be matched reliably' };
  }
  if (/^(?:workspace:|file:|link:|git\+|https?:|github:)/i.test(spec)) {
    return { version: '', pinned: false, note: 'Local/VCS/URL dependency skipped from public registry lookup' };
  }
  const exact = spec.match(/^[=v]?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/);
  if (exact) {
    return { version: exact[1], pinned: true };
  }
  const rangeLower = spec.match(/(?:^|\s)[~^>=<]*v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
  if (rangeLower) {
    return {
      version: rangeLower[1],
      pinned: false,
      note: `Range "${spec}" checked at lower bound ${rangeLower[1]}`,
    };
  }
  return { version: '', pinned: false, note: `Unsupported npm range "${spec}"` };
}

function parsePackageJsonManifest(content: string): ManifestParseResult {
  const warnings: string[] = [];
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(content) as Record<string, unknown>;
  } catch {
    return {
      format: 'package.json',
      dependencies: [],
      skippedCount: 0,
      warnings: ['Invalid JSON syntax in package.json.'],
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      format: 'package.json',
      dependencies: [],
      skippedCount: 0,
      warnings: ['package.json root must be a JSON object.'],
    };
  }

  const scopes: Array<'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies'> = [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ];

  const dependencies: ParsedDependency[] = [];
  let skippedCount = 0;

  for (const scope of scopes) {
    const map = parsed[scope];
    if (!map || typeof map !== 'object' || Array.isArray(map)) continue;
    for (const [name, rawVal] of Object.entries(map as Record<string, unknown>)) {
      if (dependencies.length >= MAX_PARSED_ROWS) {
        skippedCount += 1;
        continue;
      }
      if (typeof rawVal !== 'string') {
        skippedCount += 1;
        continue;
      }
      const norm = normalizeNpmVersion(rawVal);
      dependencies.push({
        ecosystem: 'npm',
        name: name.trim(),
        rawSpec: rawVal.trim(),
        version: norm.version,
        pinned: norm.pinned,
        scope,
        note: norm.note,
      });
    }
  }

  if (skippedCount > 0) {
    warnings.push(`Reached ${MAX_PARSED_ROWS} parsed rows; ${skippedCount} remaining entries skipped.`);
  }

  return {
    format: 'package.json',
    dependencies,
    skippedCount,
    warnings,
  };
}

function parseRequirementsTxtManifest(content: string): ManifestParseResult {
  const dependencies: ParsedDependency[] = [];
  const warnings: string[] = [];
  let skippedCount = 0;

  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const withoutComment = rawLine.replace(/(?:^|\s)#.*$/, '').trim();
    if (!withoutComment) continue;
    if (/^(?:-r|--requirement|-c|--constraint|-e|--editable|-i|--index-url|--extra-index-url|-f|--find-links|--trusted-host|--hash)\b/i.test(withoutComment)) {
      skippedCount += 1;
      continue;
    }

    // Strip PEP 508 environment markers (e.g., ; python_version >= "3.8")
    const reqPart = withoutComment.split(';')[0].trim();
    const withoutHash = reqPart.replace(/--hash=\S+/g, '').trim();
    const match = withoutHash.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]+\])?\s*(===|==|~=|>=|<=|>|<)?\s*([^\s,;]+)?/);
    if (!match) {
      skippedCount += 1;
      continue;
    }

    if (dependencies.length >= MAX_PARSED_ROWS) {
      skippedCount += 1;
      continue;
    }

    const name = match[1].trim();
    const op = match[2] || '';
    const verRaw = (match[3] || '').trim();
    const cleanVer = verRaw.replace(/,\s*$/, '');

    if ((op === '==' || op === '===') && cleanVer && !cleanVer.includes('*')) {
      dependencies.push({
        ecosystem: 'PyPI',
        name,
        rawSpec: `${op}${cleanVer}`,
        version: cleanVer,
        pinned: true,
        scope: 'requirements',
      });
    } else if (op && cleanVer) {
      dependencies.push({
        ecosystem: 'PyPI',
        name,
        rawSpec: `${op}${cleanVer}`,
        version: cleanVer.replace(/[*]/g, '0'),
        pinned: false,
        scope: 'requirements',
        note: `Constraint "${op}${cleanVer}" checked at boundary version`,
      });
    } else {
      dependencies.push({
        ecosystem: 'PyPI',
        name,
        rawSpec: withoutHash,
        version: '',
        pinned: false,
        scope: 'requirements',
        note: 'Unpinned Python package cannot be checked for version-specific CVEs',
      });
    }
  }

  if (skippedCount > 0) {
    warnings.push(`${skippedCount} directive, comment, or unsupported line(s) were skipped.`);
  }

  return {
    format: 'requirements.txt',
    dependencies,
    skippedCount,
    warnings,
  };
}

function parseGoModManifest(content: string): ManifestParseResult {
  const dependencies: ParsedDependency[] = [];
  const warnings: string[] = [];
  let skippedCount = 0;
  let inRequireBlock = false;

  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    if (/^require\s*\($/.test(trimmed)) {
      inRequireBlock = true;
      continue;
    }
    if (inRequireBlock && trimmed === ')') {
      inRequireBlock = false;
      continue;
    }

    let lineToParse: string | null = null;
    if (inRequireBlock) {
      lineToParse = trimmed;
    } else if (trimmed.startsWith('require ')) {
      lineToParse = trimmed.slice('require '.length).trim();
    }

    if (!lineToParse) continue;

    const isIndirect = /\/\/\s*indirect\b/i.test(lineToParse);
    const cleanLine = lineToParse.replace(/\/\/.*$/, '').trim();
    const parts = cleanLine.split(/\s+/);
    if (parts.length < 2) {
      skippedCount += 1;
      continue;
    }

    if (dependencies.length >= MAX_PARSED_ROWS) {
      skippedCount += 1;
      continue;
    }

    const modName = parts[0].trim();
    const rawVer = parts[1].trim();
    const normalizedVer = rawVer.replace(/\+incompatible$/, '');

    dependencies.push({
      ecosystem: 'Go',
      name: modName,
      rawSpec: rawVer,
      version: normalizedVer,
      pinned: /^v\d+\.\d+\.\d+/.test(normalizedVer),
      scope: isIndirect ? 'indirect' : 'require',
    });
  }

  if (skippedCount > 0) {
    warnings.push(`${skippedCount} malformed or overflow Go module line(s) skipped.`);
  }

  return {
    format: 'go.mod',
    dependencies,
    skippedCount,
    warnings,
  };
}

export function parseDependencyManifest(content: string, filename = ''): ManifestParseResult {
  const lowerName = filename.trim().toLowerCase();
  const trimmed = content.trim();
  if (!trimmed) {
    return {
      format: 'unknown',
      dependencies: [],
      skippedCount: 0,
      warnings: ['Paste a package.json, requirements.txt, or go.mod manifest to parse dependencies.'],
    };
  }

  if (lowerName.endsWith('package.json') || trimmed.startsWith('{')) {
    return parsePackageJsonManifest(content);
  }
  if (lowerName.endsWith('go.mod') || /^module\s+\S+/m.test(trimmed) || /^go\s+1\.\d+/m.test(trimmed)) {
    return parseGoModManifest(content);
  }
  if (lowerName.endsWith('.txt') || lowerName.includes('requirements')) {
    return parseRequirementsTxtManifest(content);
  }
  return parseRequirementsTxtManifest(content);
}

export function deduplicateQueryTuples(dependencies: ParsedDependency[]): PackageQueryTuple[] {
  const seen = new Set<string>();
  const out: PackageQueryTuple[] = [];
  for (const dep of dependencies) {
    if (!dep.version || !dep.name) continue;
    const key = `${dep.ecosystem}:${dep.name}@${dep.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ecosystem: dep.ecosystem,
      name: dep.name,
      version: dep.version,
    });
    if (out.length >= MAX_OSV_BATCH_PACKAGES) break;
  }
  return out;
}

export function buildDependencyAuditCsv(vulnerabilities: AuditVulnerability[]): string {
  const rows: string[][] = [
    ['Advisory ID', 'Aliases', 'Ecosystem', 'Package', 'Installed Version', 'Severity', 'CVSS Score', 'Fixed Versions', 'Summary', 'Reference'],
  ];

  for (const v of vulnerabilities) {
    rows.push([
      v.id,
      v.aliases.join(' '),
      v.ecosystem,
      v.packageName,
      v.installedVersion,
      v.severityLabel,
      v.cvssScore !== null ? String(v.cvssScore) : '',
      v.fixedVersions.join(' | ') || 'No fix listed',
      v.summary,
      v.references[0] || '',
    ]);
  }

  return rows.map((row) => row.map(neutralizeCsvCell).join(',')).join('\r\n');
}

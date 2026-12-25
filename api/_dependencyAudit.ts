import {
  MAX_OSV_BATCH_PACKAGES,
  type AdvisorySeverity,
  type AuditVulnerability,
  type DependencyAuditReport,
  type DependencyEcosystem,
  type PackageQueryTuple,
} from '../src/utils/dependencyAudit.ts';

const ALLOWED_ECOSYSTEMS = new Set<DependencyEcosystem>(['npm', 'PyPI', 'Go']);
const PACKAGE_NAME_REGEX = /^[a-zA-Z0-9@._/-]{1,128}$/;
const PACKAGE_VERSION_REGEX = /^[a-zA-Z0-9.+_-]{1,64}$/;
const OSV_VULN_ID_REGEX = /^[A-Za-z0-9._-]{4,64}$/;
const MAX_HYDRATED_VULNS = 40;
const HYDRATION_CONCURRENCY = 6;

function createHttpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

export function validatePackageQueryInput(rawPackages: unknown): PackageQueryTuple[] {
  if (!Array.isArray(rawPackages)) {
    throw createHttpError('Request body must contain a "packages" array.', 400);
  }
  if (rawPackages.length === 0) {
    throw createHttpError('Provide at least one resolved package tuple to audit.', 400);
  }
  if (rawPackages.length > MAX_OSV_BATCH_PACKAGES) {
    throw createHttpError(`Maximum ${MAX_OSV_BATCH_PACKAGES} packages allowed per audit request.`, 400);
  }

  const sanitized: PackageQueryTuple[] = [];
  for (let i = 0; i < rawPackages.length; i++) {
    const item = rawPackages[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') {
      throw createHttpError(`Package entry at index ${i} must be an object.`, 400);
    }

    const ecosystem = String(item.ecosystem || '') as DependencyEcosystem;
    const name = String(item.name || '').trim();
    const version = String(item.version || '').trim();

    if (!ALLOWED_ECOSYSTEMS.has(ecosystem)) {
      throw createHttpError(
        `Unsupported ecosystem "${ecosystem}" at index ${i}. Allowed: npm, PyPI, Go.`,
        400
      );
    }
    if (!PACKAGE_NAME_REGEX.test(name) || name.includes('..')) {
      throw createHttpError(`Invalid package name at index ${i}.`, 400);
    }
    if (!PACKAGE_VERSION_REGEX.test(version)) {
      throw createHttpError(`Invalid or missing version string for "${name}".`, 400);
    }

    sanitized.push({ ecosystem, name, version });
  }

  return sanitized;
}

function normalizeSeverityLabel(raw: unknown, score: number | null): AdvisorySeverity {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (s === 'CRITICAL' || s === 'HIGH' || s === 'MEDIUM' || s === 'MODERATE' || s === 'LOW') {
    return s === 'MODERATE' ? 'MEDIUM' : s;
  }
  if (score !== null) {
    if (score >= 9.0) return 'CRITICAL';
    if (score >= 7.0) return 'HIGH';
    if (score >= 4.0) return 'MEDIUM';
    if (score > 0) return 'LOW';
  }
  return 'UNKNOWN';
}

function extractCvssScore(vuln: Record<string, unknown>): number | null {
  const dbSpec = vuln.database_specific as Record<string, unknown> | undefined;
  if (dbSpec && typeof dbSpec.cvss_score === 'number' && Number.isFinite(dbSpec.cvss_score)) {
    return dbSpec.cvss_score;
  }
  if (Array.isArray(vuln.severity)) {
    for (const item of vuln.severity) {
      const rec = item as Record<string, unknown> | undefined;
      if (rec && typeof rec.score === 'string') {
        const numeric = Number(rec.score);
        if (Number.isFinite(numeric) && numeric >= 0 && numeric <= 10) {
          return numeric;
        }
      }
    }
  }
  return null;
}

function extractFixedVersions(vuln: Record<string, unknown>, pkgName: string, ecosystem: DependencyEcosystem): string[] {
  const fixed = new Set<string>();
  const affected = Array.isArray(vuln.affected) ? vuln.affected : [];

  for (const entry of affected) {
    const rec = entry as Record<string, unknown>;
    const pkg = rec?.package as Record<string, unknown> | undefined;
    const matchesPkg =
      !pkg ||
      (String(pkg.ecosystem || '').toLowerCase() === ecosystem.toLowerCase() &&
        String(pkg.name || '').toLowerCase() === pkgName.toLowerCase());
    if (!matchesPkg) continue;

    const ranges = Array.isArray(rec.ranges) ? rec.ranges : [];
    for (const range of ranges) {
      const events = Array.isArray((range as Record<string, unknown>).events)
        ? ((range as Record<string, unknown>).events as Array<Record<string, unknown>>)
        : [];
      for (const ev of events) {
        if (typeof ev.fixed === 'string' && ev.fixed.trim()) {
          fixed.add(ev.fixed.trim());
        }
      }
    }
  }

  return Array.from(fixed).slice(0, 6);
}

async function fetchVulnDetails(id: string): Promise<Record<string, unknown> | null> {
  if (!OSV_VULN_ID_REGEX.test(id)) return null;
  try {
    const res = await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function runOsvDependencyAudit(packages: PackageQueryTuple[]): Promise<DependencyAuditReport> {
  const batchPayload = {
    queries: packages.map((pkg) => ({
      package: { name: pkg.name, ecosystem: pkg.ecosystem },
      version: pkg.version,
    })),
  };

  let batchRes: Response;
  try {
    batchRes = await fetch('https://api.osv.dev/v1/querybatch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'Credentia-Dependency-Auditor/2.0',
      },
      body: JSON.stringify(batchPayload),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw createHttpError('OSV.dev advisory lookup timed out or is unreachable.', 502);
  }

  if (!batchRes.ok) {
    throw createHttpError(`OSV.dev batch API returned HTTP ${batchRes.status}.`, 502);
  }

  const batchJson = (await batchRes.json()) as {
    results?: Array<{ vulns?: Array<{ id?: string; modified?: string }> }>;
  };

  const results = Array.isArray(batchJson.results) ? batchJson.results : [];
  const hits: Array<{ pkg: PackageQueryTuple; id: string }> = [];
  const uniqueIds: string[] = [];
  const seenId = new Set<string>();
  const vulnerablePkgSet = new Set<string>();

  for (let i = 0; i < packages.length; i++) {
    const vulns = results[i]?.vulns;
    if (!Array.isArray(vulns) || vulns.length === 0) continue;
    const pkg = packages[i];
    vulnerablePkgSet.add(`${pkg.ecosystem}:${pkg.name}@${pkg.version}`);
    for (const v of vulns) {
      if (typeof v.id !== 'string' || !OSV_VULN_ID_REGEX.test(v.id)) continue;
      hits.push({ pkg, id: v.id });
      if (!seenId.has(v.id)) {
        seenId.add(v.id);
        uniqueIds.push(v.id);
      }
    }
  }

  const truncatedHydration = uniqueIds.length > MAX_HYDRATED_VULNS;
  const idsToHydrate = uniqueIds.slice(0, MAX_HYDRATED_VULNS);
  const detailsMap = new Map<string, Record<string, unknown>>();

  for (let i = 0; i < idsToHydrate.length; i += HYDRATION_CONCURRENCY) {
    const chunk = idsToHydrate.slice(i, i + HYDRATION_CONCURRENCY);
    const hydrated = await Promise.all(chunk.map(async (id) => ({ id, data: await fetchVulnDetails(id) })));
    for (const item of hydrated) {
      if (item.data) detailsMap.set(item.id, item.data);
    }
  }

  const vulnerabilities: AuditVulnerability[] = hits.map(({ pkg, id }) => {
    const detail = detailsMap.get(id);
    if (!detail) {
      return {
        id,
        aliases: [],
        summary: 'Advisory matched in OSV batch index (detailed metadata omitted or rate-limited).',
        severityLabel: 'UNKNOWN',
        cvssScore: null,
        packageName: pkg.name,
        ecosystem: pkg.ecosystem,
        installedVersion: pkg.version,
        fixedVersions: [],
        references: [`https://osv.dev/vulnerability/${encodeURIComponent(id)}`],
      };
    }

    const dbSpec = detail.database_specific as Record<string, unknown> | undefined;
    const cvssScore = extractCvssScore(detail);
    const severityLabel = normalizeSeverityLabel(dbSpec?.severity, cvssScore);
    const aliases = Array.isArray(detail.aliases)
      ? detail.aliases.filter((a): a is string => typeof a === 'string').slice(0, 6)
      : [];
    const summaryText =
      (typeof detail.summary === 'string' && detail.summary.trim()) ||
      (typeof detail.details === 'string' && detail.details.trim().slice(0, 220)) ||
      `Known vulnerability affecting ${pkg.name}`;

    const rawRefs = Array.isArray(detail.references) ? detail.references : [];
    const references = rawRefs
      .map((r) => (r as Record<string, unknown>)?.url)
      .filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u))
      .slice(0, 3);
    if (references.length === 0) {
      references.push(`https://osv.dev/vulnerability/${encodeURIComponent(id)}`);
    }

    return {
      id,
      aliases,
      summary: summaryText,
      severityLabel,
      cvssScore,
      packageName: pkg.name,
      ecosystem: pkg.ecosystem,
      installedVersion: pkg.version,
      fixedVersions: extractFixedVersions(detail, pkg.name, pkg.ecosystem),
      references,
    };
  });

  const severityRank: Record<AdvisorySeverity, number> = {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 2,
    LOW: 3,
    UNKNOWN: 4,
  };
  vulnerabilities.sort((a, b) => severityRank[a.severityLabel] - severityRank[b.severityLabel]);

  return {
    totalChecked: packages.length,
    vulnerablePackages: vulnerablePkgSet.size,
    totalAdvisories: vulnerabilities.length,
    truncatedHydration,
    vulnerabilities,
  };
}

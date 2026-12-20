export type SbomFormat = 'cyclonedx' | 'spdx';

export interface SbomComponent {
  name: string;
  version: string;
  type: string;
  ecosystem: string;
  purl?: string;
  supplier?: string;
  licenses: string[];
  hashCount: number;
  hasLicenseRisk: boolean;
  licenseRiskReason?: string;
}

export interface SbomAnalysis {
  format: SbomFormat;
  specVersion: string;
  subjectName: string;
  timestamp?: string;
  tools: string[];
  totalComponents: number;
  componentsWithHashes: number;
  componentsWithLicenses: number;
  componentsMissingLicense: number;
  componentsMissingHash: number;
  riskyLicenseCount: number;
  ecosystems: Array<{ name: string; count: number }>;
  licenses: Array<{ name: string; count: number; risky: boolean }>;
  components: SbomComponent[];
  warnings: string[];
}

const COPYLEFT_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\bAGPL(-|\b)/i, reason: 'Strong network copyleft (AGPL)' },
  { re: /\bGPL-(2|3)(\.0)?(-only|-or-later|\+|\b)/i, reason: 'Strong copyleft (GPL)' },
  { re: /\bSSPL\b/i, reason: 'Source-available / restricted (SSPL)' },
  { re: /\bBUSL\b/i, reason: 'Business Source License (delayed OSS)' },
  { re: /\bEUPL\b/i, reason: 'Reciprocal European license (EUPL)' },
];

function checkLicenseRisk(licenses: string[]): { risky: boolean; reason?: string } {
  for (const lic of licenses) {
    for (const rule of COPYLEFT_PATTERNS) {
      if (rule.re.test(lic)) return { risky: true, reason: rule.reason };
    }
  }
  return { risky: false };
}

function ecosystemFromPurl(purl?: string): string {
  if (!purl || !purl.startsWith('pkg:')) return 'unknown';
  const rest = purl.slice(4);
  const slash = rest.indexOf('/');
  return (slash > 0 ? rest.slice(0, slash) : rest.split('?')[0].split('@')[0]).toLowerCase() || 'unknown';
}

function extractCycloneLicenses(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.expression === 'string' && rec.expression.trim()) {
      out.push(rec.expression.trim());
    } else if (rec.license && typeof rec.license === 'object') {
      const lic = rec.license as Record<string, unknown>;
      const id = typeof lic.id === 'string' ? lic.id.trim() : '';
      const name = typeof lic.name === 'string' ? lic.name.trim() : '';
      if (id) out.push(id);
      else if (name) out.push(name);
    }
  }
  return [...new Set(out)];
}

export function analyzeSbomJson(rawText: string): { ok: true; data: SbomAnalysis } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON. Provide a valid CycloneDX or SPDX JSON SBOM file.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Expected a JSON object representing a CycloneDX or SPDX document.' };
  }

  const doc = parsed as Record<string, unknown>;
  const warnings: string[] = [];
  const components: SbomComponent[] = [];
  let format: SbomFormat;
  let specVersion = 'unknown';
  let subjectName = 'Unnamed artifact';
  let timestamp: string | undefined;
  const tools: string[] = [];

  if (doc.bomFormat === 'CycloneDX' || Array.isArray(doc.components)) {
    format = 'cyclonedx';
    specVersion = typeof doc.specVersion === 'string' ? doc.specVersion : 'unknown';
    const meta = doc.metadata && typeof doc.metadata === 'object' ? (doc.metadata as Record<string, unknown>) : undefined;
    if (meta) {
      if (typeof meta.timestamp === 'string') timestamp = meta.timestamp;
      if (meta.component && typeof meta.component === 'object') {
        const mc = meta.component as Record<string, unknown>;
        if (typeof mc.name === 'string') subjectName = mc.name + (typeof mc.version === 'string' ? `@${mc.version}` : '');
      }
      if (Array.isArray(meta.tools)) {
        for (const t of meta.tools) {
          if (t && typeof t === 'object') {
            const tr = t as Record<string, unknown>;
            const label = [tr.vendor, tr.name, tr.version].filter((v) => typeof v === 'string' && v).join(' ');
            if (label) tools.push(label);
          }
        }
      } else if (meta.tools && typeof meta.tools === 'object') {
        const comps = (meta.tools as Record<string, unknown>).components;
        if (Array.isArray(comps)) {
          for (const t of comps) {
            if (t && typeof t === 'object') {
              const tr = t as Record<string, unknown>;
              const label = [tr.name, tr.version].filter((v) => typeof v === 'string' && v).join(' ');
              if (label) tools.push(label);
            }
          }
        }
      }
    }

    const list = Array.isArray(doc.components) ? doc.components : [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const c = item as Record<string, unknown>;
      const name = typeof c.name === 'string' ? c.name : 'unnamed';
      const version = typeof c.version === 'string' ? c.version : 'unspecified';
      const type = typeof c.type === 'string' ? c.type : 'library';
      const purl = typeof c.purl === 'string' ? c.purl : undefined;
      const supplier =
        typeof c.supplier === 'object' && c.supplier && typeof (c.supplier as Record<string, unknown>).name === 'string'
          ? ((c.supplier as Record<string, unknown>).name as string)
          : typeof c.publisher === 'string'
            ? c.publisher
            : undefined;
      const licenses = extractCycloneLicenses(c.licenses);
      const hashCount = Array.isArray(c.hashes) ? c.hashes.length : 0;
      const risk = checkLicenseRisk(licenses);
      components.push({
        name,
        version,
        type,
        ecosystem: ecosystemFromPurl(purl),
        purl,
        supplier,
        licenses,
        hashCount,
        hasLicenseRisk: risk.risky,
        licenseRiskReason: risk.reason,
      });
    }
  } else if (typeof doc.spdxVersion === 'string' || Array.isArray(doc.packages)) {
    format = 'spdx';
    specVersion = typeof doc.spdxVersion === 'string' ? doc.spdxVersion : 'SPDX';
    subjectName = typeof doc.name === 'string' ? doc.name : 'Unnamed SPDX package';
    const creation = doc.creationInfo && typeof doc.creationInfo === 'object' ? (doc.creationInfo as Record<string, unknown>) : undefined;
    if (creation) {
      if (typeof creation.created === 'string') timestamp = creation.created;
      if (Array.isArray(creation.creators)) {
        for (const cr of creation.creators) {
          if (typeof cr === 'string' && cr.startsWith('Tool:')) tools.push(cr.slice(5).trim());
        }
      }
    }

    const pkgs = Array.isArray(doc.packages) ? doc.packages : [];
    for (const item of pkgs) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const name = typeof p.name === 'string' ? p.name : 'unnamed';
      const version = typeof p.versionInfo === 'string' ? p.versionInfo : 'unspecified';
      const supplier = typeof p.supplier === 'string' && p.supplier !== 'NOASSERTION' ? p.supplier : undefined;
      const refs = Array.isArray(p.externalRefs) ? p.externalRefs : [];
      const purlRef = refs.find(
        (r) => r && typeof r === 'object' && (r as Record<string, unknown>).referenceType === 'purl'
      ) as Record<string, unknown> | undefined;
      const purl = typeof purlRef?.referenceLocator === 'string' ? purlRef.referenceLocator : undefined;
      const licenses: string[] = [];
      for (const field of [p.licenseConcluded, p.licenseDeclared]) {
        if (typeof field === 'string' && field.trim() && field !== 'NOASSERTION' && field !== 'NONE') {
          licenses.push(field.trim());
        }
      }
      const uniqueLicenses = [...new Set(licenses)];
      const hashCount = Array.isArray(p.checksums) ? p.checksums.length : 0;
      const risk = checkLicenseRisk(uniqueLicenses);
      components.push({
        name,
        version,
        type: 'package',
        ecosystem: ecosystemFromPurl(purl),
        purl,
        supplier,
        licenses: uniqueLicenses,
        hashCount,
        hasLicenseRisk: risk.risky,
        licenseRiskReason: risk.reason,
      });
    }
  } else {
    return {
      ok: false,
      error: 'Unrecognized SBOM schema. Expected CycloneDX (bomFormat: "CycloneDX" / components[]) or SPDX (spdxVersion / packages[]).',
    };
  }

  const ecoMap = new Map<string, number>();
  const licMap = new Map<string, { count: number; risky: boolean }>();
  let withHashes = 0;
  let withLicenses = 0;
  let riskyLicenseCount = 0;

  for (const c of components) {
    ecoMap.set(c.ecosystem, (ecoMap.get(c.ecosystem) || 0) + 1);
    if (c.hashCount > 0) withHashes++;
    if (c.licenses.length > 0) withLicenses++;
    if (c.hasLicenseRisk) riskyLicenseCount++;
    if (c.licenses.length === 0) {
      const prev = licMap.get('Unspecified') || { count: 0, risky: false };
      licMap.set('Unspecified', { count: prev.count + 1, risky: false });
    } else {
      for (const l of c.licenses) {
        const prev = licMap.get(l) || { count: 0, risky: checkLicenseRisk([l]).risky };
        licMap.set(l, { count: prev.count + 1, risky: prev.risky });
      }
    }
  }

  const missingLicense = components.length - withLicenses;
  const missingHash = components.length - withHashes;
  if (components.length === 0) warnings.push('No components/packages found in this SBOM document.');
  if (missingHash > 0) warnings.push(`${missingHash} component(s) lack cryptographic checksums/hashes (weakens integrity verification).`);
  if (missingLicense > 0) warnings.push(`${missingLicense} component(s) are missing license metadata.`);
  if (riskyLicenseCount > 0) warnings.push(`${riskyLicenseCount} component(s) carry copyleft or restricted license terms — review before distribution.`);

  return {
    ok: true,
    data: {
      format,
      specVersion,
      subjectName,
      timestamp,
      tools,
      totalComponents: components.length,
      componentsWithHashes: withHashes,
      componentsWithLicenses: withLicenses,
      componentsMissingLicense: missingLicense,
      componentsMissingHash: missingHash,
      riskyLicenseCount,
      ecosystems: [...ecoMap.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      licenses: [...licMap.entries()]
        .map(([name, info]) => ({ name, count: info.count, risky: info.risky }))
        .sort((a, b) => b.count - a.count),
      components,
      warnings,
    },
  };
}

export function sbomComponentsToCsv(components: SbomComponent[]): string {
  const esc = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ['name', 'version', 'ecosystem', 'type', 'licenses', 'hashes', 'license_risk', 'supplier', 'purl'].join(',');
  const rows = components.map((c) =>
    [
      esc(c.name),
      esc(c.version),
      esc(c.ecosystem),
      esc(c.type),
      esc(c.licenses.join('; ')),
      String(c.hashCount),
      esc(c.licenseRiskReason || ''),
      esc(c.supplier || ''),
      esc(c.purl || ''),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export const SAMPLE_CYCLONEDX_SBOM = JSON.stringify(
  {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    metadata: {
      timestamp: '2026-12-18T10:15:00Z',
      tools: [{ vendor: 'anchore', name: 'syft', version: '1.x' }],
      component: { name: 'example-api', version: '2.4.0' },
    },
    components: [
      {
        type: 'library',
        name: 'express',
        version: '4.21.2',
        purl: 'pkg:npm/express@4.21.2',
        licenses: [{ license: { id: 'MIT' } }],
        hashes: [{ alg: 'SHA-512', content: 'abc123def456' }],
      },
      {
        type: 'library',
        name: 'libcurl',
        version: '8.11.0',
        purl: 'pkg:deb/debian/libcurl4@8.11.0',
        supplier: { name: 'Debian Project' },
        licenses: [{ license: { id: 'curl' } }],
      },
      {
        type: 'library',
        name: 'sample-gpl-tool',
        version: '1.2.0',
        purl: 'pkg:golang/example.org/gpl-tool@1.2.0',
        licenses: [{ license: { id: 'GPL-3.0-only' } }],
      },
      {
        type: 'library',
        name: 'internal-helper',
        version: '0.9.1',
        purl: 'pkg:pypi/internal-helper@0.9.1',
      },
    ],
  },
  null,
  2
);

export type CvssAv = 'N' | 'A' | 'L' | 'P';
export type CvssAc = 'L' | 'H';
export type CvssPr = 'N' | 'L' | 'H';
export type CvssUi = 'N' | 'R';
export type CvssS = 'U' | 'C';
export type CvssCia = 'N' | 'L' | 'H';

export interface CvssMetrics {
  AV: CvssAv;
  AC: CvssAc;
  PR: CvssPr;
  UI: CvssUi;
  S: CvssS;
  C: CvssCia;
  I: CvssCia;
  A: CvssCia;
}

export interface CvssResult {
  vector: string;
  score: number;
  severity: 'None' | 'Low' | 'Medium' | 'High' | 'Critical';
  impactSubScore: number;
  exploitabilitySubScore: number;
}

const AV_W: Record<CvssAv, number> = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 };
const AC_W: Record<CvssAc, number> = { L: 0.77, H: 0.44 };
const PR_UNCHANGED: Record<CvssPr, number> = { N: 0.85, L: 0.62, H: 0.27 };
const PR_CHANGED: Record<CvssPr, number> = { N: 0.85, L: 0.68, H: 0.5 };
const UI_W: Record<CvssUi, number> = { N: 0.85, R: 0.62 };
const CIA_W: Record<CvssCia, number> = { N: 0, L: 0.22, H: 0.56 };

// FIRST CVSS v3.1 Appendix A RoundUp implementation (avoids floating-point drift)
function roundUp(input: number): number {
  const intInput = Math.round(input * 100000);
  if (intInput % 10000 === 0) {
    return intInput / 100000;
  }
  return (Math.floor(intInput / 10000) + 1) / 10;
}

export function buildCvssVector(m: CvssMetrics): string {
  return `CVSS:3.1/AV:${m.AV}/AC:${m.AC}/PR:${m.PR}/UI:${m.UI}/S:${m.S}/C:${m.C}/I:${m.I}/A:${m.A}`;
}

export function calculateCvss31(m: CvssMetrics): CvssResult {
  const iss = 1 - (1 - CIA_W[m.C]) * (1 - CIA_W[m.I]) * (1 - CIA_W[m.A]);
  const impactSubScore =
    m.S === 'U' ? 6.42 * iss : 7.52 * (iss - 0.029) - 3.25 * Math.pow(iss - 0.02, 15);

  const prWeight = m.S === 'U' ? PR_UNCHANGED[m.PR] : PR_CHANGED[m.PR];
  const exploitabilitySubScore = 8.22 * AV_W[m.AV] * AC_W[m.AC] * prWeight * UI_W[m.UI];

  let score = 0;
  if (impactSubScore > 0) {
    score =
      m.S === 'U'
        ? roundUp(Math.min(impactSubScore + exploitabilitySubScore, 10))
        : roundUp(Math.min(1.08 * (impactSubScore + exploitabilitySubScore), 10));
  }

  const severity: CvssResult['severity'] =
    score === 0 ? 'None' : score < 4.0 ? 'Low' : score < 7.0 ? 'Medium' : score < 9.0 ? 'High' : 'Critical';

  return {
    vector: buildCvssVector(m),
    score: Math.round(score * 10) / 10,
    severity,
    impactSubScore: Math.max(0, Math.round(impactSubScore * 10) / 10),
    exploitabilitySubScore: Math.round(exploitabilitySubScore * 10) / 10,
  };
}

export function parseCvssVector(vector: string): { metrics?: CvssMetrics; error?: string } {
  const clean = vector.trim().toUpperCase();
  if (!/^CVSS:3\.[01]\//.test(clean)) {
    return { error: 'Vector must start with CVSS:3.1/ (or CVSS:3.0/).' };
  }
  const map = new Map<string, string>();
  for (const part of clean.split('/').slice(1)) {
    const [k, v] = part.split(':');
    if (k && v) map.set(k, v);
  }

  const AV = map.get('AV') as CvssAv | undefined;
  const AC = map.get('AC') as CvssAc | undefined;
  const PR = map.get('PR') as CvssPr | undefined;
  const UI = map.get('UI') as CvssUi | undefined;
  const S = map.get('S') as CvssS | undefined;
  const C = map.get('C') as CvssCia | undefined;
  const I = map.get('I') as CvssCia | undefined;
  const A = map.get('A') as CvssCia | undefined;

  if (
    !AV || !['N', 'A', 'L', 'P'].includes(AV) ||
    !AC || !['L', 'H'].includes(AC) ||
    !PR || !['N', 'L', 'H'].includes(PR) ||
    !UI || !['N', 'R'].includes(UI) ||
    !S || !['U', 'C'].includes(S) ||
    !C || !['N', 'L', 'H'].includes(C) ||
    !I || !['N', 'L', 'H'].includes(I) ||
    !A || !['N', 'L', 'H'].includes(A)
  ) {
    return { error: 'Vector is missing one or more valid base metrics (AV, AC, PR, UI, S, C, I, A).' };
  }

  return { metrics: { AV, AC, PR, UI, S, C, I, A } };
}

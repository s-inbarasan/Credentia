import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBinary } from './adapters/core.ts';
import { assertSafeTargetScope } from './security.ts';
import { runWebVulnMasterAssessment } from '../api/_webVulnMaster.ts';
import {
  buildExecutiveSummary,
  SEVERITY_ORDER,
  type AssessmentFinding,
  type AssessmentProfile,
  type AssessmentReport,
  type AssessmentSuiteId,
  type FindingSeverity,
  type SuiteStatus,
  type TerminalLogEntry,
} from '../src/utils/webVulnMaster.ts';

export interface EngineVulnMasterJob {
  jobId: string;
  targetUrl: string;
  profile: AssessmentProfile;
  status: 'running' | 'completed' | 'cancelled' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  report: AssessmentReport | null;
  logs: TerminalLogEntry[];
  suites: SuiteStatus[];
  errorMessage: string | null;
}

export type VulnMasterStreamEvent =
  | { type: 'snapshot'; job: EngineVulnMasterJob }
  | { type: 'log'; entry: TerminalLogEntry }
  | { type: 'suite'; suite: SuiteStatus }
  | { type: 'done'; job: EngineVulnMasterJob };

interface InternalJob {
  record: EngineVulnMasterJob;
  abortController: AbortController;
  children: Set<ChildProcess>;
  listeners: Set<(evt: VulnMasterStreamEvent) => void>;
}

const DEFAULT_SAFE_WORDLIST = [
  'robots.txt',
  'sitemap.xml',
  '.well-known/security.txt',
  'health',
  'status',
  'api',
  'api/health',
  'swagger.json',
  'openapi.json',
  'manifest.json',
  'favicon.ico',
  'humans.txt',
  'security.txt',
];

function mapNucleiSeverity(raw?: string): FindingSeverity {
  const s = (raw || '').toLowerCase();
  if (s === 'critical' || s === 'high' || s === 'medium' || s === 'low') return s;
  return 'info';
}

function runCliCommand(
  binaryPath: string,
  args: string[],
  timeoutMs: number,
  job: InternalJob,
  suite: AssessmentSuiteId,
  onLine: (line: string) => void
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(binaryPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      env: { ...process.env, NO_COLOR: '1' },
    });
    job.children.add(child);

    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }, timeoutMs);

    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      job.children.delete(child);
      resolve({ code, stdout, stderr });
    };

    let lineBuf = '';
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      if (stdout.length < 400_000) stdout += text;
      lineBuf += text;
      const parts = lineBuf.split(/\r?\n/);
      lineBuf = parts.pop() || '';
      for (const p of parts) {
        if (p.trim()) onLine(p.trim());
      }
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      if (stderr.length < 200_000) stderr += text;
    });

    child.on('error', (err) => {
      stderr += err.message;
      finish(-1);
    });

    child.on('close', (code) => {
      if (lineBuf.trim()) onLine(lineBuf.trim());
      finish(code);
    });

    if (job.abortController.signal.aborted) {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    job.abortController.signal.addEventListener(
      'abort',
      () => {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      },
      { once: true }
    );
  });
}

export class WebVulnMasterManager {
  private readonly binDir: string;
  private readonly jobs = new Map<string, InternalJob>();

  constructor(binDir: string) {
    this.binDir = binDir;
  }

  getAvailableCliTools(): Record<'httpx' | 'dnsx' | 'katana' | 'nuclei' | 'ffuf' | 'zap' | 'retire', string | null> {
    return {
      httpx: findBinary(['httpx'], this.binDir)?.path || null,
      dnsx: findBinary(['dnsx'], this.binDir)?.path || null,
      katana: findBinary(['katana'], this.binDir)?.path || null,
      nuclei: findBinary(['nuclei'], this.binDir)?.path || null,
      ffuf: findBinary(['ffuf'], this.binDir)?.path || null,
      zap: findBinary(['zap-baseline.py', 'zap.sh'], this.binDir)?.path || null,
      retire: findBinary(['retire'], this.binDir)?.path || null,
    };
  }

  startJob(params: {
    url: string;
    profile: AssessmentProfile;
    authorizationConfirmed: boolean;
  }): EngineVulnMasterJob {
    // Defense-in-depth scope check
    assertSafeTargetScope(params.url);
    if (params.profile === 'active' && params.authorizationConfirmed !== true) {
      throw Object.assign(
        new Error('Explicit authorizationConfirmed: true is required for Authorized Active assessments.'),
        { status: 403 }
      );
    }

    const jobId = crypto.randomUUID();
    const record: EngineVulnMasterJob = {
      jobId,
      targetUrl: params.url,
      profile: params.profile,
      status: 'running',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      report: null,
      logs: [],
      suites: [],
      errorMessage: null,
    };
    const internal: InternalJob = {
      record,
      abortController: new AbortController(),
      children: new Set(),
      listeners: new Set(),
    };
    this.jobs.set(jobId, internal);

    // Keep max 12 recent jobs in memory
    if (this.jobs.size > 12) {
      const oldestKey = this.jobs.keys().next().value;
      if (oldestKey && this.jobs.get(oldestKey)?.record.status !== 'running') {
        this.jobs.delete(oldestKey);
      }
    }

    void this.executeJob(internal, params);
    return record;
  }

  getJob(jobId: string): EngineVulnMasterJob | null {
    return this.jobs.get(jobId)?.record || null;
  }

  subscribe(jobId: string, fn: (evt: VulnMasterStreamEvent) => void): () => void {
    const job = this.jobs.get(jobId);
    if (!job) return () => {};
    job.listeners.add(fn);
    return () => job.listeners.delete(fn);
  }

  cancelJob(jobId: string): { ok: boolean; job: EngineVulnMasterJob | null } {
    const job = this.jobs.get(jobId);
    if (!job) return { ok: false, job: null };
    if (job.record.status === 'running') {
      job.record.status = 'cancelled';
      job.abortController.abort();
      for (const child of job.children) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    }
    return { ok: true, job: job.record };
  }

  shutdownAll() {
    for (const [, job] of this.jobs.entries()) {
      job.abortController.abort();
      for (const child of job.children) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    }
  }

  private emit(job: InternalJob, evt: VulnMasterStreamEvent) {
    for (const fn of job.listeners) {
      try {
        fn(evt);
      } catch {
        // ignore listener error
      }
    }
  }

  private pushLog(job: InternalJob, entry: TerminalLogEntry) {
    job.record.logs.push(entry);
    this.emit(job, { type: 'log', entry });
  }

  private updateSuite(job: InternalJob, suite: SuiteStatus) {
    const idx = job.record.suites.findIndex((s) => s.id === suite.id);
    if (idx >= 0) job.record.suites[idx] = suite;
    else job.record.suites.push(suite);
    this.emit(job, { type: 'suite', suite });
  }

  private async executeJob(
    job: InternalJob,
    params: { url: string; profile: AssessmentProfile; authorizationConfirmed: boolean }
  ) {
    try {
      const report = await runWebVulnMasterAssessment({
        url: params.url,
        profile: params.profile,
        authorizationConfirmed: params.authorizationConfirmed,
        signal: job.abortController.signal,
        executionContext: 'local-engine',
        onLog: (entry) => this.pushLog(job, entry),
        onSuiteUpdate: (suite) => this.updateSuite(job, suite),
      });

      const bins = this.getAvailableCliTools();
      const extraFindings: AssessmentFinding[] = [];
      const setSuite = (id: AssessmentSuiteId, patch: Partial<SuiteStatus>) => {
        const s = report.suites.find((x) => x.id === id);
        if (!s) return;
        Object.assign(s, patch);
        this.updateSuite(job, { ...s });
      };

      if (params.profile === 'active' && params.authorizationConfirmed && !job.abortController.signal.aborted) {
        // Nuclei (safe exposure/misconfig tags only — zero DoS/intrusive/brute templates)
        if (bins.nuclei) {
          const t0 = Date.now();
          setSuite('nuclei', { state: 'running', note: `Executing ${path.basename(bins.nuclei)}` });
          const args = [
            '-u',
            report.canonicalOrigin,
            '-severity',
            'low,medium,high,critical',
            '-tags',
            'exposure,misconfig,tech,headers,ssl',
            '-exclude-tags',
            'dos,fuzz,brute,intrusive,exploit',
            '-rl',
            '10',
            '-jsonl',
            '-silent',
          ];
          this.pushLog(job, {
            ts: new Date().toISOString(),
            suite: 'nuclei',
            level: 'cmd',
            line: `$ nuclei ${args.join(' ')}`,
          });
          let count = 0;
          await runCliCommand(bins.nuclei, args, 60_000, job, 'nuclei', (line) => {
            this.pushLog(job, { ts: new Date().toISOString(), suite: 'nuclei', level: 'stdout', line: line.slice(0, 320) });
            try {
              const obj = JSON.parse(line) as {
                'template-id'?: string;
                'matched-at'?: string;
                info?: { name?: string; severity?: string; description?: string; remediation?: string; classification?: { 'cwe-id'?: string[] } };
              };
              if (obj['template-id']) {
                count += 1;
                extraFindings.push({
                  id: `nuclei-${count}`,
                  suite: 'nuclei',
                  category: 'Nuclei Safe Template',
                  title: obj.info?.name || obj['template-id'],
                  severity: mapNucleiSeverity(obj.info?.severity),
                  confidence: 'confirmed',
                  affectedEndpoint: obj['matched-at'] || report.canonicalOrigin,
                  evidence: (obj.info?.description || `Matched safe template "${obj['template-id']}".`).slice(0, 400),
                  reproductionGuidance: `Re-verify locally with: nuclei -u ${report.canonicalOrigin} -t ${obj['template-id']}`,
                  remediation: obj.info?.remediation || 'Review matched exposure/configuration and harden according to vendor guidance.',
                  cwe: obj.info?.classification?.['cwe-id']?.[0],
                });
              }
            } catch {
              // ignore non-JSON line
            }
          });
          setSuite('nuclei', {
            state: job.abortController.signal.aborted ? 'cancelled' : 'completed',
            durationMs: Date.now() - t0,
            findingCount: count,
            note: count > 0 ? `${count} template match(es)` : 'Zero safe-template matches.',
          });
        } else {
          setSuite('nuclei', { state: 'skipped', note: 'nuclei binary not installed on this workstation.' });
        }

        // FFUF (controlled tiny safe discovery wordlist, max 10 req/s, 20s timeout)
        if (bins.ffuf && !job.abortController.signal.aborted) {
          const t0 = Date.now();
          setSuite('ffuf', { state: 'running', note: 'Controlled safe wordlist (13 common metadata paths)' });
          const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-ffuf-'));
          const wlPath = path.join(tmpDir, 'safe-paths.txt');
          fs.writeFileSync(wlPath, DEFAULT_SAFE_WORDLIST.join('\n'));
          const args = [
            '-u',
            `${report.canonicalOrigin}/FUZZ`,
            '-w',
            wlPath,
            '-rate',
            '10',
            '-maxtime',
            '20',
            '-mc',
            '200,403',
            '-s',
            '-json',
          ];
          this.pushLog(job, {
            ts: new Date().toISOString(),
            suite: 'ffuf',
            level: 'cmd',
            line: `$ ffuf -u ${report.canonicalOrigin}/FUZZ -rate 10 -maxtime 20 -mc 200,403 -s`,
          });
          let count = 0;
          try {
            const res = await runCliCommand(bins.ffuf, args, 25_000, job, 'ffuf', (line) => {
              this.pushLog(job, { ts: new Date().toISOString(), suite: 'ffuf', level: 'stdout', line: line.slice(0, 240) });
            });
            try {
              const parsed = JSON.parse(res.stdout) as { results?: Array<{ url: string; status: number; length: number }> };
              for (const item of (parsed.results || []).slice(0, 12)) {
                report.endpoints.push({ url: item.url, status: item.status, contentType: 'discovered', source: 'crawl' });
                if (item.url.includes('swagger.json') || item.url.includes('openapi.json')) {
                  count += 1;
                  extraFindings.push({
                    id: `ffuf-openapi-${count}`,
                    suite: 'ffuf',
                    category: 'Content Discovery',
                    title: 'Public OpenAPI / Swagger schema discovered',
                    severity: 'low',
                    confidence: 'confirmed',
                    affectedEndpoint: item.url,
                    evidence: `Controlled discovery returned HTTP ${item.status} (${item.length} bytes).`,
                    reproductionGuidance: `Inspect ${item.url} to ensure internal/admin endpoints are not documented publicly.`,
                    remediation: 'Restrict API documentation endpoints to authenticated or internal networks if not meant to be public.',
                    cwe: 'CWE-200',
                  });
                }
              }
            } catch {
              // ignore non-JSON stdout
            }
          } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
          }
          setSuite('ffuf', {
            state: job.abortController.signal.aborted ? 'cancelled' : 'completed',
            durationMs: Date.now() - t0,
            findingCount: count,
            note: 'Completed controlled metadata discovery.',
          });
        } else {
          setSuite('ffuf', { state: 'skipped', note: 'ffuf binary not installed on this workstation.' });
        }

        // OWASP ZAP baseline (if installed)
        if (bins.zap && !job.abortController.signal.aborted) {
          const t0 = Date.now();
          setSuite('owasp-zap', { state: 'running', note: `Using ${path.basename(bins.zap)}` });
          const isBaseline = path.basename(bins.zap).includes('baseline');
          if (isBaseline) {
            const args = ['-t', report.canonicalOrigin, '-m', '1', '-I'];
            this.pushLog(job, {
              ts: new Date().toISOString(),
              suite: 'owasp-zap',
              level: 'cmd',
              line: `$ zap-baseline.py ${args.join(' ')}`,
            });
            let warns = 0;
            await runCliCommand(bins.zap, args, 90_000, job, 'owasp-zap', (line) => {
              this.pushLog(job, { ts: new Date().toISOString(), suite: 'owasp-zap', level: 'stdout', line: line.slice(0, 260) });
              if (/^WARN-NEW:/i.test(line)) {
                warns += 1;
                extraFindings.push({
                  id: `zap-warn-${warns}`,
                  suite: 'owasp-zap',
                  category: 'OWASP ZAP Baseline',
                  title: line.replace(/^WARN-NEW:\s*/i, '').slice(0, 120),
                  severity: 'low',
                  confidence: 'potential',
                  affectedEndpoint: report.canonicalOrigin,
                  evidence: line.slice(0, 320),
                  reproductionGuidance: `Review full alert in OWASP ZAP desktop or re-run: zap-baseline.py -t ${report.canonicalOrigin} -m 1`,
                  remediation: 'Follow the corresponding OWASP ZAP alert remediation guidance.',
                });
              }
            });
            setSuite('owasp-zap', {
              state: job.abortController.signal.aborted ? 'cancelled' : 'completed',
              durationMs: Date.now() - t0,
              findingCount: warns,
              note: warns > 0 ? `${warns} baseline warning(s)` : 'Baseline scan completed.',
            });
          } else {
            setSuite('owasp-zap', {
              state: 'skipped',
              note: 'Found zap.sh GUI; install zap-baseline.py (or ZAP Docker image) for automated headless baseline scans.',
            });
          }
        } else {
          setSuite('owasp-zap', { state: 'skipped', note: 'OWASP ZAP (zap-baseline.py) not installed on this workstation.' });
        }
      }

      if (extraFindings.length > 0) {
        report.findings.push(...extraFindings);
        report.findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
        report.summary = buildExecutiveSummary(report.findings);
      }

      report.terminalLogs = [...job.record.logs];
      report.finishedAt = new Date().toISOString();
      job.record.report = report;
      job.record.suites = report.suites;
      job.record.finishedAt = report.finishedAt;
      job.record.status = job.abortController.signal.aborted ? 'cancelled' : 'completed';
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assessment failed.';
      job.record.status = job.abortController.signal.aborted ? 'cancelled' : 'failed';
      job.record.errorMessage = msg;
      job.record.finishedAt = new Date().toISOString();
      this.pushLog(job, { ts: new Date().toISOString(), suite: 'system', level: 'error', line: msg });
    } finally {
      this.emit(job, { type: 'done', job: job.record });
    }
  }
}

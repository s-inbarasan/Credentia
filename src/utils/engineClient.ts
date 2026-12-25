import type {
  InstallResult,
  ResourceMetrics,
  RunRecord,
  RunRequestBody,
  RunStreamEvent,
  SystemCapabilities,
  ToolStatusReport,
} from '../../engine/types';
import type { IpIntelligenceReport } from './ipIntelligence';
import type { PhoneIntelligenceResult } from './phoneIntelligence';
import type { EmailIntelligenceReport } from './emailIntelligence';
import type { ExposureIntelligenceReport, ExposureTargetKind } from './exposureIntelligence';
import type { SocialMediaInspectResult } from './socialMedia';
import type { EngineMediaInspectExtras } from '../../engine/media';
import type { AsciiPixelStatus } from '../../engine/asciiPixel';
import type { EngineVulnMasterJob, VulnMasterStreamEvent } from '../../engine/webVulnMaster';
import type { AssessmentProfile } from './webVulnMaster';

export const DEFAULT_ENGINE_URL = 'http://127.0.0.1:47821';

export function assertLoopbackEngineUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:') {
    throw new Error('Local Engine URL must use http:// on a loopback address.');
  }
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error('For safety, Credentia only connects to loopback engine hosts (127.0.0.1 or localhost).');
  }
  return parsed.origin;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Engine returned HTTP ${res.status}`);
  }
  return data;
}

export async function engineHealth(baseUrl: string): Promise<{ ok: boolean; name: string; version: string }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/health`, {
    method: 'GET',
    signal: AbortSignal.timeout(4000),
  });
  return parseJsonOrThrow(res);
}

export async function engineGetTools(
  baseUrl: string,
  token: string,
  probe = true
): Promise<{
  capabilities: SystemCapabilities;
  total: number;
  installed: number;
  tools: ToolStatusReport[];
}> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/tools?probe=${probe ? '1' : '0'}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });
  return parseJsonOrThrow(res);
}

export async function engineGetTool(baseUrl: string, token: string, toolId: string): Promise<ToolStatusReport> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/tools/${encodeURIComponent(toolId)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  return parseJsonOrThrow(res);
}

export async function engineInstallTool(baseUrl: string, token: string, toolId: string): Promise<InstallResult> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/tools/${encodeURIComponent(toolId)}/install`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(90_000),
  });
  const data = (await res.json().catch(() => ({}))) as InstallResult & { error?: string };
  if (!res.ok && !data.message) {
    throw new Error(data.error || `Install request failed (HTTP ${res.status})`);
  }
  return data;
}

export async function engineStartRun(
  baseUrl: string,
  token: string,
  toolId: string,
  body: RunRequestBody
): Promise<{ runId: string; run: RunRecord }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/tools/${encodeURIComponent(toolId)}/run`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  return parseJsonOrThrow(res);
}

export async function engineListRuns(baseUrl: string, token: string, toolId?: string): Promise<RunRecord[]> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const qs = toolId ? `?toolId=${encodeURIComponent(toolId)}` : '';
  const res = await fetch(`${origin}/v1/runs${qs}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(6000),
  });
  const data = await parseJsonOrThrow<{ runs: RunRecord[] }>(res);
  return data.runs || [];
}

export async function engineCancelRun(
  baseUrl: string,
  token: string,
  runId: string
): Promise<{ ok: boolean; record: RunRecord | null }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/runs/${encodeURIComponent(runId)}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(6000),
  });
  return parseJsonOrThrow(res);
}

export async function engineGetResources(baseUrl: string, token: string): Promise<ResourceMetrics> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/resources`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5000),
  });
  return parseJsonOrThrow(res);
}

export async function engineShutdown(baseUrl: string, token: string): Promise<{ ok: boolean; message: string }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/shutdown`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5000),
  });
  return parseJsonOrThrow(res);
}

export async function engineIpIntel(
  baseUrl: string,
  token: string,
  query: string,
  signal?: AbortSignal
): Promise<IpIntelligenceReport> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/intel/ip`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
    signal: signal || AbortSignal.timeout(15_000),
  });
  return parseJsonOrThrow<IpIntelligenceReport>(res);
}

export async function enginePhoneIntel(
  baseUrl: string,
  token: string,
  payload: { phone?: string; batchText?: string; defaultCountry?: string },
  signal?: AbortSignal
): Promise<{ mode: 'single' | 'batch'; result?: PhoneIntelligenceResult; results?: PhoneIntelligenceResult[] }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/intel/phone`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: signal || AbortSignal.timeout(8000),
  });
  return parseJsonOrThrow(res);
}

export async function engineEmailIntel(
  baseUrl: string,
  token: string,
  payload: {
    email: string;
    customDkimSelector?: string;
    includeExternalEmailBreachCheck?: boolean;
    authorizationConfirmed?: boolean;
  },
  signal?: AbortSignal
): Promise<EmailIntelligenceReport> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/intel/email`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: signal || AbortSignal.timeout(15_000),
  });
  return parseJsonOrThrow<EmailIntelligenceReport>(res);
}

export async function engineExposureIntel(
  baseUrl: string,
  token: string,
  payload: {
    target: string;
    targetKind?: ExposureTargetKind;
    authorizationConfirmed: boolean;
  },
  signal?: AbortSignal
): Promise<ExposureIntelligenceReport> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/intel/exposure`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: signal || AbortSignal.timeout(18_000),
  });
  return parseJsonOrThrow<ExposureIntelligenceReport>(res);
}

export async function engineMediaInspect(
  baseUrl: string,
  token: string,
  url: string,
  signal?: AbortSignal
): Promise<SocialMediaInspectResult & { localYtDlp?: EngineMediaInspectExtras }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/media/inspect`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url }),
    signal: signal || AbortSignal.timeout(30_000),
  });
  return parseJsonOrThrow(res);
}

export async function engineMediaDownload(
  baseUrl: string,
  token: string,
  payload: { url: string; formatId?: string; audioOnly?: boolean },
  signal?: AbortSignal
): Promise<{ ok: true; savedPath: string; filename: string; sizeBytes: number }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/media/download`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: signal || AbortSignal.timeout(185_000),
  });
  return parseJsonOrThrow(res);
}

/**
 * Fetch-based SSE stream reader so Bearer tokens stay in HTTP headers
 * instead of leaking into URL query parameters or browser history.
 */
export function streamRunEvents(
  baseUrl: string,
  token: string,
  runId: string,
  onEvent: (event: RunStreamEvent) => void,
  onError: (err: Error) => void
): () => void {
  const controller = new AbortController();
  const origin = assertLoopbackEngineUrl(baseUrl);

  (async () => {
    try {
      const res = await fetch(`${origin}/v1/runs/${encodeURIComponent(runId)}/stream`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Stream connection failed (HTTP ${res.status}).`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const block of parts) {
          const line = block.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            onEvent(JSON.parse(jsonStr) as RunStreamEvent);
          } catch {
            // Skip malformed SSE event
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      onError(err instanceof Error ? err : new Error('Event stream interrupted.'));
    }
  })();

  return () => controller.abort();
}

export async function engineVulnMasterTools(
  baseUrl: string,
  token: string
): Promise<{ ok: boolean; tools: Record<'httpx' | 'dnsx' | 'katana' | 'nuclei' | 'ffuf' | 'zap' | 'retire', string | null> }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/vuln-master/tools`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  return parseJsonOrThrow(res);
}

export async function engineVulnMasterStart(
  baseUrl: string,
  token: string,
  payload: { url: string; profile: AssessmentProfile; authorizationConfirmed: boolean }
): Promise<{ ok: boolean; jobId: string; job: EngineVulnMasterJob }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/vuln-master/run`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  return parseJsonOrThrow(res);
}

export function streamVulnMasterJob(
  baseUrl: string,
  token: string,
  jobId: string,
  onEvent: (event: VulnMasterStreamEvent) => void,
  onError: (err: Error) => void
): () => void {
  const controller = new AbortController();
  const origin = assertLoopbackEngineUrl(baseUrl);
  (async () => {
    try {
      const res = await fetch(`${origin}/v1/vuln-master/jobs/${encodeURIComponent(jobId)}/stream`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error(`Stream failed (HTTP ${res.status}).`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (const b of blocks) {
          const line = b.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          try {
            onEvent(JSON.parse(line.slice(5).trim()) as VulnMasterStreamEvent);
          } catch {
            // ignore malformed event
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      onError(err instanceof Error ? err : new Error('Assessment stream interrupted.'));
    }
  })();
  return () => controller.abort();
}

export async function engineVulnMasterCancel(baseUrl: string, token: string, jobId: string): Promise<{ ok: boolean }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/vuln-master/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(6000),
  });
  return parseJsonOrThrow(res);
}

export async function engineAsciiPixelStatus(baseUrl: string, token: string): Promise<AsciiPixelStatus> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/ascii-pixel/status`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  return parseJsonOrThrow(res);
}

export async function engineAsciiPixelInstall(
  baseUrl: string,
  token: string
): Promise<{ ok: boolean; status: AsciiPixelStatus; logs: string[]; error?: string }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/ascii-pixel/install`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(310_000),
  });
  return parseJsonOrThrow(res);
}

export async function engineAsciiPixelRender(
  baseUrl: string,
  token: string,
  payload: {
    inputBase64: string;
    inputExt: string;
    format: 'mp4' | 'gif' | 'png';
    mode: 'rgb' | 'mono';
    cols: number;
    charset: string;
    fgColor: string;
    bgColor: string;
    contrast: number;
    brightness: number;
    fps: number;
    preserveAudio: boolean;
  },
  signal?: AbortSignal
): Promise<{ blob: Blob; filename: string }> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const res = await fetch(`${origin}/v1/ascii-pixel/render`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `ASCII render failed (HTTP ${res.status}).`);
  }
  const cd = res.headers.get('content-disposition') || '';
  const match = /filename="([^"]+)"/i.exec(cd);
  const filename = match ? match[1] : `ascii-pixel.${payload.format}`;
  const blob = await res.blob();
  return { blob, filename };
}


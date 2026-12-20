import { assertLoopbackEngineUrl } from './engineClient';

export interface OsintgramParamSpec {
  name: string;
  type: 'integer' | 'string';
  default: string | number | null;
  description: string;
  choices?: string[];
}

export interface OsintgramCommandSpec {
  name: string;
  description: string;
  params: OsintgramCommandSpecParam[];
  needs_target: boolean;
  needsTarget: boolean;
  group: string;
  hikerOnly: boolean;
}
export type OsintgramCommandSpecParam = OsintgramParamSpec;

export interface OsintgramCredentialStatus {
  ok: boolean;
  hikerapi: {
    configured: boolean;
    source: string | null;
    maskedToken: string | null;
  };
  instagrapi: {
    sessionExists: boolean;
    usernameConfigured: boolean;
    maskedUsername: string | null;
    sessionPath: string;
  };
  credentialsFile: string;
  defaultBackend: 'hikerapi' | 'instagrapi' | null;
}

export interface OsintgramStatus {
  ok: boolean;
  supported: boolean;
  platform: string;
  mode: 'base';
  ollamaRequired: false;
  license: string;
  upstreamRepo: string;
  dataDir: string;
  repoDir: string;
  venvDir: string;
  pythonAvailable: boolean;
  pythonVersion: string | null;
  pythonCompatible: boolean;
  gitAvailable: boolean;
  repoInstalled: boolean;
  venvExists: boolean;
  packages: {
    hikerapi: boolean;
    instagrapi: boolean;
    geopy: boolean;
    httpx: boolean;
  };
  depsReady: boolean;
  ready: boolean;
  credentials: OsintgramCredentialStatus | null;
  instagrapiLoginCommand: string;
}

export interface OsintgramEstimateResult {
  ok: boolean;
  per_command: Array<{ name: string; low: number; high: number }>;
  total_low: number;
  total_high: number;
  note?: string;
}

export interface OsintgramCommandEntryResult {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  error: string | null;
  api_calls: number;
  cache_hits: number;
}

export interface OsintgramRunPayload {
  id?: string;
  target: string;
  mode: 'base';
  backend: string;
  results: OsintgramCommandEntryResult[];
  api_calls_total: number;
  cache_hits_total: number;
  saved_at?: number;
}

export interface OsintgramDossierSummary {
  id: string;
  target: string;
  saved_at: number;
  mode: string;
  commands: string[];
  api_calls: number;
}

export interface OsintgramRunRecord {
  runId: string;
  status: 'running' | 'completed' | 'cancelled' | 'failed';
  target: string | null;
  backend: string | null;
  startedAt: string;
  finishedAt: string | null;
  apiCallsTotal: number;
  cacheHitsTotal: number;
  commandCount: number;
  completedCommands: number;
  errorMessage: string | null;
  result: OsintgramRunPayload | null;
  dossier: OsintgramDossierSummary | null;
}

export interface OsintgramStreamEvent {
  type: string;
  ts: string;
  message?: string;
  method?: string;
  callCount?: number;
  cacheHits?: number;
  status?: string;
  command?: string;
  index?: number;
  total?: number;
  error?: string | null;
  entry?: OsintgramCommandEntryResult;
  run?: OsintgramRunPayload;
  dossier?: OsintgramDossierSummary | null;
  record?: OsintgramRunRecord;
}

async function jsonRequest<T>(
  baseUrl: string,
  token: string,
  pathname: string,
  init: RequestInit = {},
  timeoutMs = 30_000
): Promise<T> {
  const origin = assertLoopbackEngineUrl(baseUrl);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const res = await fetch(`${origin}${pathname}`, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Osintgram engine request failed (HTTP ${res.status})`);
  }
  return data;
}

export const osintgramApi = {
  status: (url: string, token: string) =>
    jsonRequest<OsintgramStatus>(url, token, '/v1/osintgram/status'),

  install: (url: string, token: string) =>
    jsonRequest<{ ok: boolean; steps: string[]; error?: string; status: OsintgramStatus }>(
      url,
      token,
      '/v1/osintgram/install',
      { method: 'POST', body: JSON.stringify({}) },
      300_000
    ),

  commands: (url: string, token: string) =>
    jsonRequest<{ ok: boolean; source: string; count: number; commands: OsintgramCommandSpec[] }>(
      url,
      token,
      '/v1/osintgram/commands'
    ),

  saveHikerToken: (url: string, token: string, hikerToken: string, verify = true) =>
    jsonRequest<{
      ok: boolean;
      maskedToken: string;
      balance: { requests: number; amount?: number; currency?: string } | null;
      credentialsFile: string;
    }>(url, token, '/v1/osintgram/credentials/hikerapi', {
      method: 'POST',
      body: JSON.stringify({ token: hikerToken, verify }),
    }),

  verifyHikerToken: (url: string, token: string, overrideToken?: string) =>
    jsonRequest<{
      ok: boolean;
      source: string;
      maskedToken: string;
      balance: { requests: number; amount?: number; currency?: string };
    }>(url, token, '/v1/osintgram/credentials/verify', {
      method: 'POST',
      body: JSON.stringify({ token: overrideToken || '' }),
    }),

  deleteHikerToken: (url: string, token: string) =>
    jsonRequest<{ ok: boolean; removed: boolean }>(url, token, '/v1/osintgram/credentials/hikerapi', {
      method: 'DELETE',
    }),

  estimate: (
    url: string,
    token: string,
    calls: Array<{ name: string; args?: Record<string, unknown> }>,
    maxItems?: number | null
  ) =>
    jsonRequest<OsintgramEstimateResult>(url, token, '/v1/osintgram/estimate', {
      method: 'POST',
      body: JSON.stringify({ calls, profile: {}, maxItems: maxItems ?? null }),
    }),

  cacheStats: (url: string, token: string) =>
    jsonRequest<{ ok: boolean; entries: number; sizeBytes: number; path: string }>(
      url,
      token,
      '/v1/osintgram/cache'
    ),

  cacheClear: (url: string, token: string) =>
    jsonRequest<{ ok: boolean; deleted: number }>(url, token, '/v1/osintgram/cache', {
      method: 'DELETE',
    }),

  listDossiers: (url: string, token: string, target?: string) =>
    jsonRequest<{ ok: boolean; dossiers: OsintgramDossierSummary[] }>(
      url,
      token,
      `/v1/osintgram/dossiers${target ? `?target=${encodeURIComponent(target)}` : ''}`
    ),

  getDossier: (url: string, token: string, target: string, id: string) =>
    jsonRequest<{ ok: boolean; dossier: OsintgramRunPayload }>(
      url,
      token,
      `/v1/osintgram/dossiers/${encodeURIComponent(target)}/${encodeURIComponent(id)}`
    ),

  deleteDossier: (url: string, token: string, target: string, id: string) =>
    jsonRequest<{ ok: boolean; removed: boolean }>(
      url,
      token,
      `/v1/osintgram/dossiers/${encodeURIComponent(target)}/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  exportRun: (
    url: string,
    token: string,
    format: 'json' | 'csv' | 'html',
    run: OsintgramRunPayload
  ) =>
    jsonRequest<{ ok: boolean; format: string; mimeType: string; filename: string; content: string }>(
      url,
      token,
      '/v1/osintgram/export',
      { method: 'POST', body: JSON.stringify({ format, run }) }
    ),

  startRun: (
    url: string,
    token: string,
    payload: {
      target?: string;
      backend?: 'hikerapi' | 'instagrapi' | null;
      calls: Array<{ name: string; args?: Record<string, unknown> }>;
      maxCalls?: number | null;
      saveDossier?: boolean;
      authorizationConfirmed: boolean;
    }
  ) =>
    jsonRequest<{ runId: string; run: OsintgramRunRecord }>(url, token, '/v1/osintgram/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelRun: (url: string, token: string, runId: string) =>
    jsonRequest<{ ok: boolean; cancelled: boolean; record: OsintgramRunRecord | null }>(
      url,
      token,
      `/v1/osintgram/runs/${encodeURIComponent(runId)}/cancel`,
      { method: 'POST' }
    ),
};

export function streamOsintgramRun(
  baseUrl: string,
  token: string,
  runId: string,
  onEvent: (event: OsintgramStreamEvent) => void,
  onError: (err: Error) => void
): () => void {
  const controller = new AbortController();
  const origin = assertLoopbackEngineUrl(baseUrl);

  (async () => {
    try {
      const res = await fetch(`${origin}/v1/osintgram/runs/${encodeURIComponent(runId)}/stream`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`Osintgram stream failed (HTTP ${res.status}).`);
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
            onEvent(JSON.parse(jsonStr) as OsintgramStreamEvent);
          } catch {
            // Skip malformed SSE line
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      onError(err instanceof Error ? err : new Error('Osintgram stream interrupted.'));
    }
  })();

  return () => controller.abort();
}

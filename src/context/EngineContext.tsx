import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  InstallResult,
  ResourceMetrics,
  RunRecord,
  RunRequestBody,
  SystemCapabilities,
  ToolStatusReport,
} from '../../engine/types';
import {
  DEFAULT_ENGINE_URL,
  assertLoopbackEngineUrl,
  engineCancelRun,
  engineGetResources,
  engineGetTools,
  engineHealth,
  engineInstallTool,
  engineListRuns,
  engineShutdown,
  engineStartRun,
} from '../utils/engineClient';

const SESSION_KEY_URL = 'credentia_engine_url_v1';
const SESSION_KEY_TOKEN = 'credentia_engine_token_v1';

interface EngineContextValue {
  engineUrl: string;
  token: string;
  connected: boolean;
  connecting: boolean;
  error: string | null;
  engineVersion: string | null;
  capabilities: SystemCapabilities | null;
  resources: ResourceMetrics | null;
  toolsById: Record<string, ToolStatusReport>;
  toolsList: ToolStatusReport[];
  runs: RunRecord[];
  connect: (url: string, bearerToken: string, rememberInSession: boolean) => Promise<boolean>;
  disconnect: () => void;
  stopEngine: () => Promise<void>;
  refresh: (probe?: boolean) => Promise<void>;
  refreshResources: () => Promise<void>;
  installTool: (toolId: string) => Promise<InstallResult>;
  startRun: (toolId: string, body: RunRequestBody) => Promise<{ runId: string; run: RunRecord }>;
  cancelRun: (runId: string) => Promise<void>;
}

const EngineContext = createContext<EngineContextValue | null>(null);

export const EngineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [engineUrl, setEngineUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return DEFAULT_ENGINE_URL;
    return sessionStorage.getItem(SESSION_KEY_URL) || DEFAULT_ENGINE_URL;
  });
  const [token, setToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return sessionStorage.getItem(SESSION_KEY_TOKEN) || '';
  });
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [engineVersion, setEngineVersion] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [resources, setResources] = useState<ResourceMetrics | null>(null);
  const [toolsList, setToolsList] = useState<ToolStatusReport[]>([]);
  const [runs, setRuns] = useState<RunRecord[]>([]);

  const loadSnapshot = useCallback(async (url: string, bearerToken: string, probe = true) => {
    const health = await engineHealth(url);
    const [toolRes, runList, resMetrics] = await Promise.all([
      engineGetTools(url, bearerToken, probe),
      engineListRuns(url, bearerToken),
      engineGetResources(url, bearerToken).catch(() => null),
    ]);
    setEngineVersion(health.version);
    setCapabilities(toolRes.capabilities);
    setResources(resMetrics || toolRes.capabilities.resources || null);
    setToolsList(toolRes.tools);
    setRuns(runList);
  }, []);

  const connect = useCallback(
    async (rawUrl: string, rawToken: string, rememberInSession: boolean): Promise<boolean> => {
      setConnecting(true);
      setError(null);
      try {
        const cleanUrl = assertLoopbackEngineUrl(rawUrl);
        const cleanToken = rawToken.trim();
        if (!cleanToken) {
          throw new Error('Enter the Bearer token from ~/.credentia/engine-token.');
        }
        await loadSnapshot(cleanUrl, cleanToken, true);
        setEngineUrl(cleanUrl);
        setToken(cleanToken);
        setConnected(true);
        if (rememberInSession) {
          sessionStorage.setItem(SESSION_KEY_URL, cleanUrl);
          sessionStorage.setItem(SESSION_KEY_TOKEN, cleanToken);
        } else {
          sessionStorage.removeItem(SESSION_KEY_TOKEN);
        }
        return true;
      } catch (err) {
        setConnected(false);
        setCapabilities(null);
        setToolsList([]);
        setRuns([]);
        setError(err instanceof Error ? err.message : 'Unable to reach Credentia Local Engine.');
        return false;
      } finally {
        setConnecting(false);
      }
    },
    [loadSnapshot]
  );

  const disconnect = useCallback(() => {
    setConnected(false);
    setToken('');
    setEngineVersion(null);
    setCapabilities(null);
    setResources(null);
    setToolsList([]);
    setRuns([]);
    setError(null);
    sessionStorage.removeItem(SESSION_KEY_TOKEN);
  }, []);

  const stopEngine = useCallback(async () => {
    if (connected && token) {
      await engineShutdown(engineUrl, token).catch(() => {});
    }
    disconnect();
  }, [connected, disconnect, engineUrl, token]);

  const refreshResources = useCallback(async () => {
    if (!connected || !token) return;
    try {
      const m = await engineGetResources(engineUrl, token);
      setResources(m);
    } catch {
      // keep previous snapshot
    }
  }, [connected, engineUrl, token]);

  const refresh = useCallback(
    async (probe = true) => {
      if (!connected || !token) return;
      try {
        await loadSnapshot(engineUrl, token, probe);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to refresh engine status.');
      }
    },
    [connected, engineUrl, loadSnapshot, token]
  );

  const installTool = useCallback(
    async (toolId: string): Promise<InstallResult> => {
      if (!connected || !token) throw new Error('Connect Credentia Local Engine first.');
      const res = await engineInstallTool(engineUrl, token, toolId);
      await loadSnapshot(engineUrl, token, true).catch(() => {});
      return res;
    },
    [connected, engineUrl, loadSnapshot, token]
  );

  const startRun = useCallback(
    async (toolId: string, body: RunRequestBody) => {
      if (!connected || !token) throw new Error('Connect Credentia Local Engine first.');
      const started = await engineStartRun(engineUrl, token, toolId, body);
      setRuns((prev) => [started.run, ...prev.filter((r) => r.runId !== started.runId)]);
      return started;
    },
    [connected, engineUrl, token]
  );

  const cancelRun = useCallback(
    async (runId: string) => {
      if (!connected || !token) return;
      await engineCancelRun(engineUrl, token, runId);
      await refresh(false);
    },
    [connected, engineUrl, refresh, token]
  );

  // If user opted into sessionStorage token persistence, attempt silent reconnect on reload
  useEffect(() => {
    const savedToken = sessionStorage.getItem(SESSION_KEY_TOKEN);
    const savedUrl = sessionStorage.getItem(SESSION_KEY_URL) || DEFAULT_ENGINE_URL;
    if (savedToken) {
      void connect(savedUrl, savedToken, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toolsById = useMemo(() => {
    const map: Record<string, ToolStatusReport> = {};
    for (const t of toolsList) map[t.id] = t;
    return map;
  }, [toolsList]);

  const value = useMemo<EngineContextValue>(
    () => ({
      engineUrl,
      token,
      connected,
      connecting,
      error,
      engineVersion,
      capabilities,
      resources,
      toolsById,
      toolsList,
      runs,
      connect,
      disconnect,
      stopEngine,
      refresh,
      refreshResources,
      installTool,
      startRun,
      cancelRun,
    }),
    [
      capabilities,
      cancelRun,
      connect,
      connected,
      connecting,
      disconnect,
      engineUrl,
      engineVersion,
      error,
      installTool,
      refresh,
      refreshResources,
      resources,
      runs,
      startRun,
      stopEngine,
      token,
      toolsById,
      toolsList,
    ]
  );

  return <EngineContext.Provider value={value}>{children}</EngineContext.Provider>;
};

export function useEngine(): EngineContextValue {
  const ctx = useContext(EngineContext);
  if (!ctx) throw new Error('useEngine must be used inside EngineProvider');
  return ctx;
}

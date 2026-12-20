import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  CopyButton,
  DownloadButton,
  InlineAlert,
  MetricTile,
  SkeletonBlock,
  StatusBadge,
} from '../ui/WorkbenchUI';

interface SignalContribution {
  key: string;
  label: string;
  value: string;
  weight: number;
  maxWeight: number;
  exposed: boolean;
  note: string;
}

interface FingerprintReport {
  capturedAt: string;
  canvasHash: string;
  audioSignature: string;
  screenRes: string;
  colorDepth: number;
  pixelRatio: number;
  cores: number | string;
  memory: string;
  platform: string;
  userAgent: string;
  timezone: string;
  language: string;
  languages: string[];
  webglVendor: string;
  webglRenderer: string;
  touchSupport: boolean;
  maxTouchPoints: number;
  cookiesEnabled: boolean;
  doNotTrack: string;
  localStorageEnabled: boolean;
  signals: SignalContribution[];
  exposureScore: number;
  maxScore: number;
  recommendations: string[];
}

interface NavigatorWithMemory extends Navigator {
  deviceMemory?: number;
}

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

export const BrowserFingerprint: React.FC = () => {
  const [report, setReport] = useState<FingerprintReport | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const auditFingerprint = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      // 1. Canvas 2D rendering signature
      let canvasHash = 'Unavailable';
      let canvasExposed = false;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 60;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.textBaseline = 'top';
          ctx.font = "14px 'Arial', sans-serif";
          ctx.fillStyle = '#f60';
          ctx.fillRect(125, 1, 62, 20);
          ctx.fillStyle = '#069';
          ctx.fillText('Credentia<canvas>#2026', 2, 15);
          ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
          ctx.fillText('Credentia<canvas>#2026', 4, 17);
          const dataUrl = canvas.toDataURL();
          const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dataUrl));
          canvasHash = Array.from(new Uint8Array(hashBuf))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('')
            .slice(0, 16);
          canvasExposed = true;
        }
      } catch {
        canvasHash = 'Blocked';
      }

      // 2. AudioContext parameters
      let audioSignature = 'Unavailable';
      let audioExposed = false;
      try {
        const AudioCtx = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
        if (AudioCtx) {
          const audioCtx = new AudioCtx();
          const oscillator = audioCtx.createOscillator();
          const analyser = audioCtx.createAnalyser();
          oscillator.type = 'triangle';
          oscillator.frequency.setValueAtTime(10000, audioCtx.currentTime);
          oscillator.connect(analyser);
          audioSignature = `${audioCtx.sampleRate} Hz / FFT ${analyser.fftSize} / ch ${audioCtx.destination.maxChannelCount}`;
          audioExposed = true;
          await audioCtx.close();
        }
      } catch {
        audioSignature = 'Blocked';
      }

      // 3. WebGL GPU Vendor & Renderer
      let webglVendor = 'Standard / Hidden';
      let webglRenderer = 'Standard / Hidden';
      let webglExposed = false;
      try {
        const glCanvas = document.createElement('canvas');
        const gl =
          (glCanvas.getContext('webgl') as WebGLRenderingContext | null) ||
          (glCanvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
        if (gl) {
          const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
          if (debugInfo) {
            const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
            const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
            if (vendor || renderer) {
              webglVendor = String(vendor || 'Unknown');
              webglRenderer = String(renderer || 'Unknown');
              webglExposed = true;
            }
          } else {
            webglVendor = String(gl.getParameter(gl.VENDOR) || 'Masked');
            webglRenderer = String(gl.getParameter(gl.RENDERER) || 'Masked');
          }
        }
      } catch {
        webglVendor = 'Restricted';
        webglRenderer = 'Restricted';
      }

      // 4. Screen & hardware metrics
      const screenRes = `${window.screen.width} × ${window.screen.height}`;
      const colorDepth = window.screen.colorDepth;
      const pixelRatio = Number((window.devicePixelRatio || 1).toFixed(2));
      const rawCores = navigator.hardwareConcurrency;
      const cores: number | string = typeof rawCores === 'number' && rawCores > 0 ? rawCores : 'Hidden';
      const rawMem = (navigator as NavigatorWithMemory).deviceMemory;
      const memory = typeof rawMem === 'number' && rawMem > 0 ? `${rawMem} GB` : 'Not Exposed';
      const platform = navigator.platform || 'Unknown';
      const userAgent = navigator.userAgent;
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unavailable';
      const language = navigator.language || 'Unavailable';
      const languages = Array.from(navigator.languages || [language]);
      const maxTouchPoints = navigator.maxTouchPoints || 0;
      const touchSupport = maxTouchPoints > 0;
      const cookiesEnabled = navigator.cookieEnabled;
      const doNotTrack = navigator.doNotTrack || 'unspecified';

      let localStorageEnabled = false;
      try {
        const probeKey = '__credentia_probe__';
        localStorage.setItem(probeKey, '1');
        localStorage.removeItem(probeKey);
        localStorageEnabled = true;
      } catch {
        localStorageEnabled = false;
      }

      // Transparent weighted exposure calculation (no arbitrary baseline score)
      const signals: SignalContribution[] = [
        {
          key: 'canvas',
          label: 'Canvas 2D Render Hash',
          value: canvasHash,
          weight: canvasExposed ? 20 : 0,
          maxWeight: 20,
          exposed: canvasExposed,
          note: canvasExposed
            ? 'GPU/font rasterization creates a distinct per-device pixel digest.'
            : 'Canvas readout is blocked or unavailable.',
        },
        {
          key: 'webgl',
          label: 'WebGL GPU Renderer',
          value: `${webglVendor} — ${webglRenderer}`,
          weight: webglExposed ? 20 : 0,
          maxWeight: 20,
          exposed: webglExposed,
          note: webglExposed
            ? 'Unmasked GPU model narrows hardware cohorts significantly.'
            : 'Unmasked WebGL renderer metadata is masked or disabled.',
        },
        {
          key: 'screen',
          label: 'Screen Geometry & DPR',
          value: `${screenRes} (${colorDepth}-bit @ ${pixelRatio}x)`,
          weight: 10,
          maxWeight: 10,
          exposed: true,
          note: 'Display dimensions and scaling ratio are exposed to page scripts.',
        },
        {
          key: 'timezone',
          label: 'Timezone & Locale',
          value: `${timezone} · ${languages.join(', ')}`,
          weight: timezone !== 'Unavailable' ? 10 : 0,
          maxWeight: 10,
          exposed: timezone !== 'Unavailable',
          note: 'Timezone and ordered language list often distinguish regions.',
        },
        {
          key: 'audio',
          label: 'Audio Context Parameters',
          value: audioSignature,
          weight: audioExposed ? 10 : 0,
          maxWeight: 10,
          exposed: audioExposed,
          note: audioExposed
            ? 'Audio stack sample rate and channel count are readable.'
            : 'Web Audio API is blocked or unavailable.',
        },
        {
          key: 'cores',
          label: 'CPU Logical Cores',
          value: typeof cores === 'number' ? `${cores} threads` : cores,
          weight: typeof cores === 'number' ? 10 : 0,
          maxWeight: 10,
          exposed: typeof cores === 'number',
          note: typeof cores === 'number'
            ? 'Exact thread count leaks hardware class.'
            : 'Hardware concurrency is suppressed.',
        },
        {
          key: 'memory',
          label: 'Device Memory Hint',
          value: memory,
          weight: memory !== 'Not Exposed' ? 8 : 0,
          maxWeight: 8,
          exposed: memory !== 'Not Exposed',
          note: memory !== 'Not Exposed'
            ? 'Approximate RAM bucket is exposed by Chromium-based browsers.'
            : 'Device memory header/API is not exposed in this browser.',
        },
        {
          key: 'storage',
          label: 'Cookies & Local Storage',
          value: `Cookies: ${cookiesEnabled ? 'On' : 'Off'} · Storage: ${localStorageEnabled ? 'On' : 'Off'}`,
          weight: (cookiesEnabled ? 6 : 0) + (localStorageEnabled ? 6 : 0),
          maxWeight: 12,
          exposed: cookiesEnabled || localStorageEnabled,
          note: 'Client-side persistence allows returning-visitor tracking if unrestricted.',
        },
      ];

      const exposureScore = signals.reduce((sum, s) => sum + s.weight, 0);
      const maxScore = signals.reduce((sum, s) => sum + s.maxWeight, 0);

      const recommendations: string[] = [];
      if (canvasExposed) {
        recommendations.push('Use a browser with canvas randomization or resist-fingerprinting enabled (e.g., Firefox Enhanced Tracking Protection strict mode, Brave, or Tor Browser).');
      }
      if (webglExposed) {
        recommendations.push('Restrict WebGL debug renderer disclosure in browser privacy settings or disable WebGL on untrusted origins.');
      }
      if (typeof cores === 'number' || memory !== 'Not Exposed') {
        recommendations.push('Hardware concurrency and device memory narrow device cohorts; strict anti-fingerprinting modes cap or spoof these values.');
      }
      if (cookiesEnabled) {
        recommendations.push('Block third-party cookies and isolate site storage using container tabs or partitioned storage.');
      }
      if (recommendations.length === 0) {
        recommendations.push('Your browser masks most high-entropy surface APIs. Keep browser updates current and avoid unnecessary extensions.');
      }

      setReport({
        capturedAt: new Date().toISOString(),
        canvasHash,
        audioSignature,
        screenRes,
        colorDepth,
        pixelRatio,
        cores,
        memory,
        platform,
        userAgent,
        timezone,
        language,
        languages,
        webglVendor,
        webglRenderer,
        touchSupport,
        maxTouchPoints,
        cookiesEnabled,
        doNotTrack,
        localStorageEnabled,
        signals,
        exposureScore,
        maxScore,
        recommendations,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect browser environment signals.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    auditFingerprint();
  }, [auditFingerprint]);

  const riskTone =
    !report ? 'default' : report.exposureScore >= 75 ? 'danger' : report.exposureScore >= 45 ? 'warn' : 'safe';
  const riskLabel =
    !report ? 'Pending' : report.exposureScore >= 75 ? 'High Exposure' : report.exposureScore >= 45 ? 'Moderate Exposure' : 'Low Exposure';
  const exposedCount = report ? report.signals.filter((s) => s.exposed).length : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-3 max-w-2xl leading-relaxed">
          Inspects browser APIs readable by page scripts locally. Nothing collected here leaves your device.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={auditFingerprint}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs font-medium text-ink transition-colors cursor-pointer disabled:opacity-50 min-h-[34px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Scanning…' : 'Re-scan'}</span>
          </button>
          {report && (
            <>
              <CopyButton text={JSON.stringify(report, null, 2)} label="Copy JSON" />
              <DownloadButton
                filename="credentia-browser-fingerprint.json"
                jsonData={report}
                label="Export"
              />
            </>
          )}
        </div>
      </div>

      {error && <InlineAlert tone="danger" title="Inspection failed">{error}</InlineAlert>}

      {isLoading && !report && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
          </div>
          <SkeletonBlock className="h-64" />
        </div>
      )}

      {report && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile
              label="Weighted Exposure Score"
              value={`${report.exposureScore} / ${report.maxScore}`}
              sublabel={riskLabel}
              tone={riskTone}
            />
            <MetricTile
              label="Readable Signals"
              value={`${exposedCount} / ${report.signals.length}`}
              sublabel="Measured browser APIs exposed"
              tone={exposedCount >= 6 ? 'warn' : 'safe'}
            />
            <MetricTile
              label="Touch / DNT"
              value={report.touchSupport ? `${report.maxTouchPoints} pts` : 'No touch'}
              sublabel={`DNT header flag: ${report.doNotTrack}`}
            />
          </div>

          <InlineAlert tone="info" title="Scoring Methodology">
            This score sums fixed weights for the {report.signals.length} local browser signals inspected below (canvas, WebGL, display geometry, locale, audio, CPU, memory, and storage). It measures local API availability — not your global uniqueness across the web.
          </InlineAlert>

          {/* Transparent signal breakdown table */}
          <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
            <div className="px-4 py-2.5 border-b border-hairline flex items-center justify-between">
              <span className="text-xs font-medium text-ink-2">Signal Weight Breakdown</span>
              <span className="text-[11px] font-mono text-ink-muted">Local session only</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-hairline text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                    <th className="py-2.5 px-4 font-medium">Signal</th>
                    <th className="py-2.5 px-4 font-medium">Observed Value</th>
                    <th className="py-2.5 px-4 font-medium whitespace-nowrap">Weight</th>
                    <th className="py-2.5 px-4 font-medium whitespace-nowrap">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {report.signals.map((sig) => (
                    <tr key={sig.key} className="hover:bg-surface-raised/60 transition-colors align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-ink">{sig.label}</div>
                        <div className="text-[11px] text-ink-muted max-w-xs whitespace-normal mt-0.5">
                          {sig.note}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-ink-3 break-all max-w-md select-all">
                        {sig.value}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-ink-2 whitespace-nowrap">
                        {sig.weight} / {sig.maxWeight}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge tone={sig.exposed ? 'warn' : 'safe'}>
                          {sig.exposed ? 'Exposed' : 'Masked'}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Platform & User-Agent */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-md border border-hairline bg-surface-inset p-3.5 space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-ink-muted font-medium block">
                Navigator Platform
              </span>
              <span className="font-mono text-xs text-ink block break-all select-all">
                {report.platform}
              </span>
            </div>
            <div className="rounded-md border border-hairline bg-surface-inset p-3.5 space-y-1 md:col-span-2">
              <span className="text-[11px] uppercase tracking-wider text-ink-muted font-medium block">
                User-Agent String
              </span>
              <span className="font-mono text-xs text-ink-3 block break-all select-all">
                {report.userAgent}
              </span>
            </div>
          </div>

          {/* Hardening guidance */}
          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
            <h4 className="text-xs font-semibold text-ink">Hardening Recommendations</h4>
            <ul className="space-y-1.5 text-xs text-ink-3 list-disc pl-4 leading-relaxed">
              {report.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};

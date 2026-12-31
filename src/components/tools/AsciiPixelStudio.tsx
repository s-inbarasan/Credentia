import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Play,
  Pause,
  Square,
  Download,
  Image as ImageIcon,
  Film,
  Trash2,
  RotateCcw,
  Terminal,
  RefreshCw,
  Volume2,
  VolumeX,
  Loader2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEngine } from '../../context/EngineContext';
import { useFileDrop } from '../../context/FileDropContext';
import {
  engineAsciiPixelInstall,
  engineAsciiPixelRender,
  engineAsciiPixelStatus,
} from '../../utils/engineClient';
import type { AsciiPixelStatus } from '../../../engine/asciiPixel';
import {
  ASPECT_PRESETS,
  CHARSET_PRESETS,
  computeOutputDimensions,
  DEFAULT_ASCII_SETTINGS,
  encodeAnimatedGif,
  renderAsciiFrame,
  triggerBlobDownload,
  type AspectPresetId,
  type AsciiRenderSettings,
} from '../../utils/asciiPixel';
import { ConfirmDialog, InlineAlert, SegmentedControl, StatusBadge } from '../ui/WorkbenchUI';

const SAMPLE_VIDEO_URL = '/demos/ascii-pixel/eye-original.mp4';
const SAMPLE_POSTER_URL = '/demos/ascii-pixel/eye-original-poster.jpg';
const SAMPLE_FILENAME = 'eye-sample.mp4';
const MAX_FILE_BYTES = 40 * 1024 * 1024;

function revokeIfBlobUrl(url: string | null): void {
  if (url && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

async function fetchSampleVideoFile(): Promise<File> {
  const res = await fetch(SAMPLE_VIDEO_URL, { cache: 'default' });
  if (!res.ok) {
    throw new Error(`Sample video unavailable (HTTP ${res.status}).`);
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error('Sample video returned an unexpected HTML page instead of MP4.');
  }
  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error('Sample video file is empty.');
  }
  return new File([blob], SAMPLE_FILENAME, { type: blob.type || 'video/mp4' });
}

type MobileViewMode = 'split' | 'ascii' | 'original';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

/** Minimal inline reset icon button used next to each individual setting. */
const SettingResetButton: React.FC<{
  active: boolean;
  label: string;
  onClick: () => void;
}> = ({ active, label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!active}
    title={`Reset ${label}`}
    aria-label={`Reset ${label}`}
    className={`inline-flex items-center justify-center rounded p-1 transition-colors shrink-0 ${
      active
        ? 'text-ink-muted hover:text-ink hover:bg-surface-raised cursor-pointer'
        : 'text-ink-subtle/40 cursor-default'
    }`}
  >
    <RotateCcw className="w-3 h-3" />
  </button>
);

export const AsciiPixelStudio: React.FC = () => {
  const { connected, engineUrl, token } = useEngine();
  const { consumeForTool } = useFileDrop();

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceKind, setSourceKind] = useState<'image' | 'video' | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [srcDims, setSrcDims] = useState<{ w: number; h: number }>({ w: 432, h: 768 });
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const [settings, setSettings] = useState<AsciiRenderSettings>(DEFAULT_ASCII_SETTINGS);
  const [gridDims, setGridDims] = useState<{ cols: number; rows: number }>({ cols: 110, rows: 106 });
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [preserveAudio, setPreserveAudio] = useState(true);
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportLabel, setExportLabel] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [mobileView, setMobileView] = useState<MobileViewMode>('split');
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);

  const [pyStatus, setPyStatus] = useState<AsciiPixelStatus | null>(null);
  const [pyInstalling, setPyInstalling] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const cancelExportRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastDrawRef = useRef(0);
  const autoPlayOnLoadRef = useRef(false);
  const sourceUrlRef = useRef<string | null>(null);
  const isSampleRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    sourceUrlRef.current = sourceUrl;
  }, [sourceUrl]);

  useEffect(() => {
    isSampleRef.current = isSample;
  }, [isSample]);

  const defaultColsForMode = settings.mode === 'mono' ? 140 : 110;
  const outDims = useMemo(
    () => computeOutputDimensions(srcDims.w, srcDims.h, settings),
    [srcDims.w, srcDims.h, settings]
  );

  // Check if any setting differs from defaults for the top "Reset all" control.
  const anySettingModified =
    settings.mode !== DEFAULT_ASCII_SETTINGS.mode ||
    settings.cols !== DEFAULT_ASCII_SETTINGS.cols ||
    settings.fps !== DEFAULT_ASCII_SETTINGS.fps ||
    settings.contrast !== DEFAULT_ASCII_SETTINGS.contrast ||
    settings.brightness !== DEFAULT_ASCII_SETTINGS.brightness ||
    settings.charset !== DEFAULT_ASCII_SETTINGS.charset ||
    settings.fgColor !== DEFAULT_ASCII_SETTINGS.fgColor ||
    settings.bgColor !== DEFAULT_ASCII_SETTINGS.bgColor ||
    settings.aspectPreset !== DEFAULT_ASCII_SETTINGS.aspectPreset ||
    settings.outputWidth !== DEFAULT_ASCII_SETTINGS.outputWidth ||
    settings.outputHeight !== DEFAULT_ASCII_SETTINGS.outputHeight;

  useEffect(() => {
    if (!sampleCanvasRef.current) {
      sampleCanvasRef.current = document.createElement('canvas');
    }
  }, []);

  useEffect(() => {
    if (connected && engineUrl && token) {
      engineAsciiPixelStatus(engineUrl, token)
        .then(setPyStatus)
        .catch(() => setPyStatus(null));
    } else {
      setPyStatus(null);
    }
  }, [connected, engineUrl, token]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      revokeIfBlobUrl(sourceUrlRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      cancelExportRef.current = true;
    };
  }, []);

  const handleSelectFile = useCallback(
    (file: File, opts?: { sample?: boolean; autoPlay?: boolean }) => {
      setError(null);
      const mime = (file.type || '').toLowerCase();
      const isVideo = mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);
      const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
      if (!isVideo && !isImage) {
        setError('Unsupported file. Choose MP4, WebM, MOV, PNG, JPEG, WebP, or GIF.');
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError('File exceeds the 40 MB browser limit.');
        return;
      }
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      revokeIfBlobUrl(sourceUrlRef.current);

      autoPlayOnLoadRef.current = Boolean(opts?.autoPlay && isVideo);
      const nextUrl = URL.createObjectURL(file);
      const nextSample = Boolean(opts?.sample);
      sourceUrlRef.current = nextUrl;
      isSampleRef.current = nextSample;
      setSourceFile(file);
      setSourceKind(isVideo ? 'video' : 'image');
      setSourceUrl(nextUrl);
      setIsSample(nextSample);
      setPlaying(false);
      setProgress(0);
      setCurrentTime(0);
      setDuration(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    },
    []
  );

  useEffect(() => {
    const dropped = consumeForTool('ascii-pixel-studio');
    if (dropped?.file) {
      handleSelectFile(dropped.file);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumeForTool]);

  const handleLoadSample = useCallback(async () => {
    setError(null);
    setLoadingSample(true);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    revokeIfBlobUrl(sourceUrlRef.current);

    // Stream directly from the same-origin sample MP4 so playback begins immediately.
    autoPlayOnLoadRef.current = true;
    sourceUrlRef.current = SAMPLE_VIDEO_URL;
    isSampleRef.current = true;
    setMuted(true);
    setSourceFile(null);
    setSourceKind('video');
    setSourceUrl(SAMPLE_VIDEO_URL);
    setIsSample(true);
    setPlaying(false);
    setProgress(0);
    setCurrentTime(0);
    setDuration(0);
    if (fileInputRef.current) fileInputRef.current.value = '';

    // Hydrate the File object in the background so Local Engine exports work without re-downloading.
    try {
      const sampleFile = await fetchSampleVideoFile();
      if (!mountedRef.current || !isSampleRef.current || sourceUrlRef.current !== SAMPLE_VIDEO_URL) {
        return;
      }
      setSourceFile(sampleFile);
    } catch (err) {
      if (!mountedRef.current || !isSampleRef.current || sourceUrlRef.current !== SAMPLE_VIDEO_URL) {
        return;
      }
      const videoEl = videoRef.current;
      if (!videoEl || videoEl.readyState < 1) {
        setError(err instanceof Error ? err.message : 'Failed to load sample video.');
      }
    } finally {
      if (mountedRef.current) setLoadingSample(false);
    }
  }, []);

  const drawCurrentFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const sample = sampleCanvasRef.current;
    if (!canvas || !sample) return;

    if (sourceKind === 'image' && imageRef.current && imageRef.current.complete) {
      const img = imageRef.current;
      const g = renderAsciiFrame(img, img.naturalWidth || 1, img.naturalHeight || 1, canvas, sample, settings);
      setGridDims((prev) => (prev.cols === g.cols && prev.rows === g.rows ? prev : { cols: g.cols, rows: g.rows }));
    } else if (sourceKind === 'video' && videoRef.current && videoRef.current.readyState >= 2) {
      const v = videoRef.current;
      const g = renderAsciiFrame(v, v.videoWidth || 1, v.videoHeight || 1, canvas, sample, settings);
      setGridDims((prev) => (prev.cols === g.cols && prev.rows === g.rows ? prev : { cols: g.cols, rows: g.rows }));
    }
  }, [sourceKind, settings]);

  useEffect(() => {
    drawCurrentFrame();
  }, [drawCurrentFrame]);

  // Throttle preview redraws to the selected target FPS during video playback.
  useEffect(() => {
    if (!playing || sourceKind !== 'video') {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }
    const minInterval = 1000 / Math.max(4, Math.min(30, settings.fps));
    const loop = (ts: number) => {
      if (ts - lastDrawRef.current >= minInterval) {
        lastDrawRef.current = ts;
        drawCurrentFrame();
        const v = videoRef.current;
        if (v && v.duration > 0) {
          setCurrentTime(v.currentTime);
          setProgress(v.currentTime / v.duration);
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, sourceKind, settings.fps, drawCurrentFrame]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const handleSeek = (val: number) => {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    const t = val * v.duration;
    v.currentTime = t;
    setCurrentTime(t);
    setProgress(val);
    setTimeout(drawCurrentFrame, 30);
  };

  const handleModeChange = (mode: 'rgb' | 'mono') => {
    setSettings((s) => ({
      ...s,
      mode,
      cols: mode === 'mono' && s.cols === 110 ? 140 : mode === 'rgb' && s.cols === 140 ? 110 : s.cols,
      fgColor: mode === 'mono' ? '#ffffff' : s.fgColor,
    }));
  };

  const confirmRemoveSource = () => {
    cancelExportRef.current = true;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
    revokeIfBlobUrl(sourceUrlRef.current);
    sourceUrlRef.current = null;
    isSampleRef.current = false;
    setSourceFile(null);
    setSourceUrl(null);
    setSourceKind(null);
    setIsSample(false);
    setPlaying(false);
    setProgress(0);
    setCurrentTime(0);
    setDuration(0);
    setError(null);
    setConfirmRemoveOpen(false);
  };

  const exportPng = () => {
    drawCurrentFrame();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (blob) triggerBlobDownload(blob, `ascii-pixel-${Date.now()}.png`);
    }, 'image/png');
  };

  const exportGifBrowser = async () => {
    const canvas = canvasRef.current;
    const sample = sampleCanvasRef.current;
    if (!canvas || !sample) return;
    setError(null);
    cancelExportRef.current = false;
    setExporting(true);
    setExportLabel('Encoding GIF89a…');
    setExportProgress(0);

    try {
      const dims = computeOutputDimensions(srcDims.w, srcDims.h, {
        ...settings,
        outputWidth: Math.min(480, settings.outputWidth),
      });
      const off = document.createElement('canvas');
      const gifSettings: AsciiRenderSettings = {
        ...settings,
        outputWidth: dims.width,
        outputHeight: dims.height,
      };
      const frames: Uint8ClampedArray[] = [];
      let gifW = dims.width;
      let gifH = dims.height;

      if (sourceKind === 'image' && imageRef.current) {
        const g = renderAsciiFrame(imageRef.current, srcDims.w, srcDims.h, off, sample, gifSettings);
        gifW = g.width;
        gifH = g.height;
        const octx = off.getContext('2d', { willReadFrequently: true });
        if (!octx) throw new Error('Canvas 2D unavailable.');
        frames.push(new Uint8ClampedArray(octx.getImageData(0, 0, gifW, gifH).data));
        setExportProgress(100);
      } else if (sourceKind === 'video' && videoRef.current) {
        const v = videoRef.current;
        const wasPlaying = !v.paused;
        v.pause();
        setPlaying(false);
        const fps = Math.min(10, Math.max(4, settings.fps));
        const maxDur = Math.min(v.duration || 3, 5);
        const totalFrames = Math.max(2, Math.floor(maxDur * fps));

        for (let i = 0; i < totalFrames; i++) {
          if (cancelExportRef.current) return;
          const targetTime = (i / totalFrames) * maxDur;
          await new Promise<void>((resolve) => {
            const onSeeked = () => {
              v.removeEventListener('seeked', onSeeked);
              resolve();
            };
            v.addEventListener('seeked', onSeeked);
            v.currentTime = targetTime;
          });
          const g = renderAsciiFrame(v, srcDims.w, srcDims.h, off, sample, gifSettings);
          gifW = g.width;
          gifH = g.height;
          const octx = off.getContext('2d', { willReadFrequently: true });
          if (!octx) throw new Error('Canvas 2D unavailable.');
          frames.push(new Uint8ClampedArray(octx.getImageData(0, 0, gifW, gifH).data));
          setExportProgress(Math.round(((i + 1) / totalFrames) * 100));
        }
        if (wasPlaying) void v.play().then(() => setPlaying(true)).catch(() => {});
      }

      const delayCs = Math.round(100 / Math.max(4, Math.min(10, settings.fps)));
      const gifBytes = encodeAnimatedGif(frames, gifW, gifH, delayCs);
      triggerBlobDownload(
        new Blob([gifBytes.buffer as ArrayBuffer], { type: 'image/gif' }),
        `ascii-pixel-${Date.now()}.gif`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GIF export failed.');
    } finally {
      setExporting(false);
      setExportLabel(null);
    }
  };

  const exportVideoBrowser = async () => {
    const v = videoRef.current;
    const canvas = canvasRef.current;
    if (!v || !canvas || sourceKind !== 'video') return;
    if (typeof MediaRecorder === 'undefined') {
      setError('Video recording is unavailable in this browser. Use PNG, GIF, or Local Engine MP4.');
      return;
    }

    setError(null);
    cancelExportRef.current = false;
    setExporting(true);
    setExportLabel('Recording video…');
    setExportProgress(0);

    try {
      const recFps = Math.max(8, Math.min(30, settings.fps));
      const stream = canvas.captureStream(recFps);
      if (preserveAudio) {
        try {
          const vStream = (v as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
          if (vStream) {
            for (const track of vStream.getAudioTracks()) stream.addTrack(track);
          }
        } catch {
          // Some browsers restrict audio capture from local video elements.
        }
      }

      const mime = MediaRecorder.isTypeSupported('video/mp4')
        ? 'video/mp4'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : 'video/webm';

      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
      });

      v.pause();
      v.currentTime = 0;
      await new Promise((r) => setTimeout(r, 80));
      recorder.start();
      await v.play();
      setPlaying(true);

      const maxDuration = Math.min(v.duration || 10, 30);
      const timer = window.setInterval(() => {
        if (cancelExportRef.current || v.ended || v.currentTime >= maxDuration) {
          window.clearInterval(timer);
          v.pause();
          setPlaying(false);
          recorder.stop();
        } else {
          drawCurrentFrame();
          setExportProgress(Math.min(99, Math.round((v.currentTime / maxDuration) * 100)));
        }
      }, Math.round(1000 / recFps));

      const blob = await donePromise;
      if (!cancelExportRef.current) {
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        triggerBlobDownload(blob, `ascii-pixel-${Date.now()}.${ext}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Browser video recording failed.');
    } finally {
      setExporting(false);
      setExportLabel(null);
    }
  };

  const installPythonEngine = async () => {
    if (!connected || !engineUrl || !token) return;
    setPyInstalling(true);
    setError(null);
    try {
      const res = await engineAsciiPixelInstall(engineUrl, token);
      setPyStatus(res.status);
      if (!res.ok) setError(res.error || 'Local Engine setup failed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setPyInstalling(false);
    }
  };

  const exportViaPythonEngine = async (format: 'mp4' | 'gif' | 'png') => {
    if (!connected || !engineUrl || !token) return;
    if (!sourceFile && !isSample) return;
    setExporting(true);
    setExportLabel(`Rendering ${format.toUpperCase()} via Local Engine…`);
    setExportProgress(30);
    setError(null);
    try {
      const targetFile = sourceFile ?? (await fetchSampleVideoFile());
      if (!sourceFile && mountedRef.current && isSampleRef.current) {
        setSourceFile(targetFile);
      }
      const b64 = await fileToBase64(targetFile);
      const ext = targetFile.name.split('.').pop() || (sourceKind === 'video' ? 'mp4' : 'png');
      const { blob, filename } = await engineAsciiPixelRender(engineUrl, token, {
        inputBase64: b64,
        inputExt: ext,
        format,
        mode: settings.mode,
        cols: settings.cols,
        charset: settings.charset,
        fgColor: settings.fgColor,
        bgColor: settings.bgColor,
        contrast: settings.contrast,
        brightness: settings.brightness,
        fps: settings.fps,
        preserveAudio,
      });
      setExportProgress(100);
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Local Engine render failed.');
    } finally {
      setExporting(false);
      setExportLabel(null);
    }
  };

  const srcAspectStyle = `${Math.max(1, srcDims.w)} / ${Math.max(1, srcDims.h)}`;
  const outAspectStyle =
    settings.aspectPreset === 'original'
      ? srcAspectStyle
      : `${Math.max(1, outDims.width)} / ${Math.max(1, outDims.height)}`;

  const showOriginal = mobileView !== 'ascii';
  const showAscii = mobileView !== 'original';

  const settingsContent = (
    <div className="space-y-3">
      {/* Color Mode */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Color Mode</span>
          <SettingResetButton
            label="color mode"
            active={settings.mode !== DEFAULT_ASCII_SETTINGS.mode}
            onClick={() => handleModeChange(DEFAULT_ASCII_SETTINGS.mode)}
          />
        </div>
        <SegmentedControl
          value={settings.mode}
          onChange={handleModeChange}
          className="w-full"
          options={[
            { value: 'rgb', label: 'Color' },
            { value: 'mono', label: 'Mono' },
          ]}
        />
      </div>

      {/* Columns & FPS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="font-semibold text-ink-2">Columns</span>
            <div className="flex items-center gap-1">
              <span className="font-mono text-ink-muted tabular-nums">{settings.cols}</span>
              <SettingResetButton
                label="columns"
                active={settings.cols !== defaultColsForMode}
                onClick={() => setSettings((s) => ({ ...s, cols: defaultColsForMode }))}
              />
            </div>
          </div>
          <input
            type="range"
            min={32}
            max={180}
            step={2}
            value={settings.cols}
            onChange={(e) => setSettings((s) => ({ ...s, cols: Number(e.target.value) }))}
            className="w-full accent-emerald-500"
            aria-label="Columns"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="font-semibold text-ink-2">FPS</span>
            <div className="flex items-center gap-1">
              <span className="font-mono text-ink-muted tabular-nums">{settings.fps}</span>
              <SettingResetButton
                label="FPS"
                active={settings.fps !== DEFAULT_ASCII_SETTINGS.fps}
                onClick={() => setSettings((s) => ({ ...s, fps: DEFAULT_ASCII_SETTINGS.fps }))}
              />
            </div>
          </div>
          <input
            type="range"
            min={4}
            max={30}
            value={settings.fps}
            onChange={(e) => setSettings((s) => ({ ...s, fps: Number(e.target.value) }))}
            className="w-full accent-emerald-500"
            aria-label="Target FPS"
          />
        </div>
      </div>

      {/* Contrast & Brightness */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="font-semibold text-ink-2">Contrast</span>
            <div className="flex items-center gap-1">
              <span className="font-mono text-ink-muted tabular-nums">{settings.contrast.toFixed(2)}</span>
              <SettingResetButton
                label="contrast"
                active={settings.contrast !== DEFAULT_ASCII_SETTINGS.contrast}
                onClick={() => setSettings((s) => ({ ...s, contrast: DEFAULT_ASCII_SETTINGS.contrast }))}
              />
            </div>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.4}
            step={0.05}
            value={settings.contrast}
            onChange={(e) => setSettings((s) => ({ ...s, contrast: Number(e.target.value) }))}
            className="w-full accent-emerald-500"
            aria-label="Contrast"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="font-semibold text-ink-2">Brightness</span>
            <div className="flex items-center gap-1">
              <span className="font-mono text-ink-muted tabular-nums">{settings.brightness.toFixed(2)}</span>
              <SettingResetButton
                label="brightness"
                active={settings.brightness !== DEFAULT_ASCII_SETTINGS.brightness}
                onClick={() => setSettings((s) => ({ ...s, brightness: DEFAULT_ASCII_SETTINGS.brightness }))}
              />
            </div>
          </div>
          <input
            type="range"
            min={-0.45}
            max={0.45}
            step={0.02}
            value={settings.brightness}
            onChange={(e) => setSettings((s) => ({ ...s, brightness: Number(e.target.value) }))}
            className="w-full accent-emerald-500"
            aria-label="Brightness"
          />
        </div>
      </div>

      {/* Character Ramp */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Characters</span>
          <SettingResetButton
            label="characters"
            active={settings.charset !== DEFAULT_ASCII_SETTINGS.charset}
            onClick={() => setSettings((s) => ({ ...s, charset: DEFAULT_ASCII_SETTINGS.charset }))}
          />
        </div>
        <select
          value={CHARSET_PRESETS.find((p) => p.chars === settings.charset)?.id || 'custom'}
          onChange={(e) => {
            const hit = CHARSET_PRESETS.find((p) => p.id === e.target.value);
            if (hit) setSettings((s) => ({ ...s, charset: hit.chars }));
          }}
          className="w-full rounded-lg border border-hairline bg-canvas px-2.5 py-2 text-xs text-ink"
          aria-label="Character ramp preset"
        >
          {CHARSET_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value="custom">Custom</option>
        </select>
        <input
          type="text"
          value={settings.charset}
          onChange={(e) => setSettings((s) => ({ ...s, charset: e.target.value }))}
          className="w-full rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-mono text-ink"
          aria-label="Custom characters"
        />
      </div>

      {/* Colors */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Colors</span>
          <SettingResetButton
            label="colors"
            active={
              settings.fgColor !== DEFAULT_ASCII_SETTINGS.fgColor ||
              settings.bgColor !== DEFAULT_ASCII_SETTINGS.bgColor
            }
            onClick={() =>
              setSettings((s) => ({
                ...s,
                fgColor: DEFAULT_ASCII_SETTINGS.fgColor,
                bgColor: DEFAULT_ASCII_SETTINGS.bgColor,
              }))
            }
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {settings.mode === 'mono' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-2 cursor-pointer">
              <input
                type="color"
                value={settings.fgColor}
                onChange={(e) => setSettings((s) => ({ ...s, fgColor: e.target.value }))}
                className="w-7 h-7 rounded cursor-pointer border border-hairline bg-transparent p-0"
              />
              Text
            </label>
          )}
          <label className="inline-flex items-center gap-1.5 text-xs text-ink-2 cursor-pointer">
            <input
              type="color"
              value={settings.bgColor}
              onChange={(e) => setSettings((s) => ({ ...s, bgColor: e.target.value }))}
              className="w-7 h-7 rounded cursor-pointer border border-hairline bg-transparent p-0"
            />
            Background
          </label>
          {settings.mode === 'rgb' && (
            <span className="text-[11px] text-ink-muted">Uses source RGB</span>
          )}
        </div>
      </div>

      {/* Aspect Ratio */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Aspect Ratio</span>
          <SettingResetButton
            label="aspect ratio"
            active={
              settings.aspectPreset !== DEFAULT_ASCII_SETTINGS.aspectPreset ||
              settings.outputWidth !== DEFAULT_ASCII_SETTINGS.outputWidth ||
              settings.outputHeight !== DEFAULT_ASCII_SETTINGS.outputHeight
            }
            onClick={() =>
              setSettings((s) => ({
                ...s,
                aspectPreset: DEFAULT_ASCII_SETTINGS.aspectPreset,
                outputWidth: DEFAULT_ASCII_SETTINGS.outputWidth,
                outputHeight: DEFAULT_ASCII_SETTINGS.outputHeight,
              }))
            }
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {ASPECT_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSettings((s) => ({ ...s, aspectPreset: p.id as AspectPresetId }))}
              className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium cursor-pointer transition min-h-[38px] ${
                settings.aspectPreset === p.id
                  ? 'border-emerald-500 bg-emerald-500/12 text-emerald-500'
                  : 'border-hairline bg-canvas text-ink-2 hover:text-ink'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {settings.aspectPreset === 'custom' && (
          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="number"
              min={160}
              max={1920}
              value={settings.outputWidth}
              onChange={(e) => setSettings((s) => ({ ...s, outputWidth: Number(e.target.value) || 720 }))}
              className="w-full rounded-lg border border-hairline bg-canvas px-2 py-1.5 text-xs font-mono text-ink"
              aria-label="Output width"
            />
            <span className="text-xs text-ink-muted">×</span>
            <input
              type="number"
              min={160}
              max={1920}
              value={settings.outputHeight}
              onChange={(e) => setSettings((s) => ({ ...s, outputHeight: Number(e.target.value) || 720 }))}
              className="w-full rounded-lg border border-hairline bg-canvas px-2 py-1.5 text-xs font-mono text-ink"
              aria-label="Output height"
            />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-3 min-w-0">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSelectFile(f);
        }}
      />

      {/* Side-by-side Stage + Settings on desktop, stacked on mobile/tablet */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_288px] gap-3 items-start">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleSelectFile(f);
          }}
          className={`rounded-xl border bg-canvas transition overflow-hidden min-w-0 ${
            dragOver ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-hairline'
          }`}
        >
          {/* Compact Toolbar — avoids duplicating empty-state buttons on mobile */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-hairline bg-surface-inset">
            <div className="flex items-center gap-2 min-w-0">
              {sourceKind === 'video' ? (
                <Film className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : sourceKind === 'image' ? (
                <ImageIcon className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <Terminal className="w-4 h-4 text-ink-muted shrink-0" />
              )}
              <span className="text-xs font-semibold text-ink truncate">
                {sourceFile ? sourceFile.name : isSample ? SAMPLE_FILENAME : 'Workspace'}
              </span>
              {sourceUrl && (
                <span className="hidden md:inline font-mono text-[11px] text-ink-muted shrink-0">
                  {srcDims.w}×{srcDims.h} · {gridDims.cols}×{gridDims.rows}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {sourceUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    data-testid="add-yours-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer min-h-[36px]"
                  >
                    <Upload className="w-3.5 h-3.5" /> Add Yours
                  </button>

                  {!isSample && (
                    <button
                      type="button"
                      disabled={loadingSample}
                      onClick={() => void handleLoadSample()}
                      data-testid="load-sample-btn"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface hover:border-strong text-ink px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60 min-h-[36px]"
                    >
                      {loadingSample ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                      <span>{loadingSample ? 'Loading…' : 'Sample'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmRemoveOpen(true)}
                    data-testid="remove-media-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 px-2.5 py-1.5 text-xs font-semibold cursor-pointer min-h-[36px]"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setMobileSettingsOpen((v) => !v)}
                className="xl:hidden inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink cursor-pointer min-h-[36px]"
                aria-expanded={mobileSettingsOpen}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Settings
              </button>
            </div>
          </div>

          {/* Empty State — single clean pair of actions */}
          {!sourceUrl ? (
            <div className="px-4 py-8 sm:py-12 text-center space-y-4">
              <div className="mx-auto w-11 h-11 rounded-xl border border-hairline bg-surface flex items-center justify-center">
                <Upload className="w-5 h-5 text-emerald-500" />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <p className="text-sm font-semibold text-ink">Add a video or image</p>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Drop MP4, WebM, MOV, PNG, JPEG, WebP, or GIF (≤40 MB), or open the sample clip to try live rendering.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="empty-add-yours-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 text-xs font-semibold cursor-pointer min-h-[42px]"
                >
                  <Upload className="w-4 h-4" /> Add Yours
                </button>
                <button
                  type="button"
                  disabled={loadingSample}
                  onClick={() => void handleLoadSample()}
                  data-testid="empty-load-sample-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface hover:border-strong text-ink px-4 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-60 min-h-[42px]"
                >
                  {loadingSample ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  {loadingSample ? 'Loading…' : 'Load Sample'}
                </button>
              </div>
            </div>
          ) : (
            <div className="p-2.5 sm:p-3 space-y-2.5">
              {/* Mobile view mode switcher */}
              <div className="flex sm:hidden items-center justify-center">
                <SegmentedControl
                  value={mobileView}
                  onChange={setMobileView}
                  options={[
                    { value: 'split', label: 'Split' },
                    { value: 'ascii', label: 'ASCII' },
                    { value: 'original', label: 'Original' },
                  ]}
                />
              </div>

              {/* Side-by-side frames matching each media item's real aspect ratio */}
              <div
                className={`grid gap-2.5 items-stretch ${
                  mobileView === 'split' ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                <div
                  className={`rounded-lg border border-hairline bg-black overflow-hidden flex flex-col min-w-0 ${
                    showOriginal ? 'flex' : 'hidden sm:flex'
                  }`}
                >
                  <div className="px-2.5 py-1 bg-neutral-900 text-[11px] text-neutral-300 flex items-center justify-between gap-2 shrink-0">
                    <span className="font-semibold truncate">Original</span>
                    <span className="font-mono text-[10px] text-neutral-400 shrink-0">
                      {srcDims.w}×{srcDims.h}
                    </span>
                  </div>
                  <div className="flex-1 flex items-center justify-center bg-black p-1">
                    <div
                      className="relative w-full max-h-[52svh] flex items-center justify-center overflow-hidden rounded"
                      style={{ aspectRatio: srcAspectStyle }}
                    >
                      {sourceKind === 'video' ? (
                        <video
                          ref={videoRef}
                          src={sourceUrl}
                          poster={isSample ? SAMPLE_POSTER_URL : undefined}
                          preload="auto"
                          muted={muted}
                          playsInline
                          loop
                          onLoadedMetadata={(e) => {
                            const v = e.currentTarget;
                            setSrcDims({ w: v.videoWidth || 432, h: v.videoHeight || 768 });
                            setDuration(v.duration || 0);
                          }}
                          onLoadedData={() => {
                            drawCurrentFrame();
                            if (autoPlayOnLoadRef.current && videoRef.current) {
                              autoPlayOnLoadRef.current = false;
                              void videoRef.current
                                .play()
                                .then(() => setPlaying(true))
                                .catch(() => setPlaying(false));
                            }
                          }}
                          onSeeked={drawCurrentFrame}
                          onPlay={() => setPlaying(true)}
                          onPause={() => setPlaying(false)}
                          onError={() => {
                            autoPlayOnLoadRef.current = false;
                            setPlaying(false);
                            setError(
                              isSample
                                ? 'Could not load or decode the sample video (/demos/ascii-pixel/eye-original.mp4). Refresh and try again, or upload your own MP4/WebM file.'
                                : 'Could not load or decode this video. Try a standard H.264 MP4 or WebM file.'
                            );
                          }}
                          className="w-full h-full object-contain bg-black"
                        />
                      ) : (
                        <img
                          ref={imageRef}
                          src={sourceUrl}
                          alt="Original media"
                          onLoad={(e) => {
                            const img = e.currentTarget;
                            setSrcDims({ w: img.naturalWidth || 640, h: img.naturalHeight || 480 });
                            setTimeout(drawCurrentFrame, 30);
                          }}
                          onError={() => {
                            setError('Could not load or decode this image. Try PNG, JPEG, WebP, or GIF.');
                          }}
                          className="w-full h-full object-contain bg-black"
                        />
                      )}
                    </div>
                  </div>
                </div>

                <div
                  className={`rounded-lg border border-hairline bg-black overflow-hidden flex flex-col min-w-0 ${
                    showAscii ? 'flex' : 'hidden sm:flex'
                  }`}
                >
                  <div className="px-2.5 py-1 bg-neutral-900 text-[11px] text-neutral-300 flex items-center justify-between gap-2 shrink-0">
                    <span className="font-semibold text-emerald-400 truncate">
                      Live ASCII Output ({settings.mode === 'rgb' ? 'Color' : 'Mono'})
                    </span>
                    <span className="font-mono text-[10px] text-neutral-400 shrink-0">
                      {gridDims.cols}×{gridDims.rows}
                    </span>
                  </div>
                  <div
                    className="flex-1 flex items-center justify-center p-1"
                    style={{ backgroundColor: settings.bgColor || '#000000' }}
                  >
                    <div
                      className="relative w-full max-h-[52svh] flex items-center justify-center overflow-hidden rounded"
                      style={{ aspectRatio: outAspectStyle }}
                    >
                      <canvas
                        ref={canvasRef}
                        className="w-full h-full object-contain block"
                        aria-label="Live ASCII output preview"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Video Playback Bar */}
              {sourceKind === 'video' && (
                <div className="flex items-center gap-2 rounded-lg border border-hairline bg-surface px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="inline-flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white w-9 h-9 shrink-0 cursor-pointer"
                    aria-label={playing ? 'Pause' : 'Play'}
                  >
                    {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <span className="font-mono text-[11px] text-ink-muted shrink-0 w-9 text-right">
                    {formatTime(currentTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.005}
                    value={progress}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    className="flex-1 accent-emerald-500 min-w-0"
                    aria-label="Seek video"
                  />
                  <span className="font-mono text-[11px] text-ink-muted shrink-0 w-9">
                    {formatTime(duration)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="inline-flex items-center justify-center rounded-lg border border-hairline bg-canvas text-ink-2 hover:text-ink w-9 h-9 shrink-0 cursor-pointer"
                    aria-label={muted ? 'Unmute preview' : 'Mute preview'}
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>
              )}

              {/* Export Progress */}
              {exporting && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-ink mb-1 truncate">
                      {exportLabel || 'Exporting…'} ({exportProgress}%)
                    </div>
                    <div className="h-1.5 rounded-full bg-canvas overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${exportProgress}%` }} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      cancelExportRef.current = true;
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer shrink-0"
                  >
                    <Square className="w-3 h-3" /> Cancel
                  </button>
                </div>
              )}

              {/* Export Actions */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={exportPng}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer min-h-[38px]"
                >
                  <Download className="w-3.5 h-3.5" /> PNG
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void exportGifBrowser()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-strong disabled:opacity-50 cursor-pointer min-h-[38px]"
                >
                  <Download className="w-3.5 h-3.5" /> GIF
                </button>
                {sourceKind === 'video' && (
                  <>
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => void exportVideoBrowser()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-strong disabled:opacity-50 cursor-pointer min-h-[38px]"
                    >
                      <Film className="w-3.5 h-3.5" /> Video
                    </button>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-2 ml-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={preserveAudio}
                        onChange={(e) => setPreserveAudio(e.target.checked)}
                        className="accent-emerald-600"
                      />
                      Audio
                    </label>
                  </>
                )}
                {pyStatus?.ready && (
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void exportViaPythonEngine(sourceKind === 'video' ? 'mp4' : 'png')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer min-h-[38px] sm:ml-auto"
                  >
                    <Terminal className="w-3.5 h-3.5" /> HD MP4 (Engine)
                  </button>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="px-3 pb-3">
              <InlineAlert tone="danger" title="Studio Error">
                {error}
              </InlineAlert>
            </div>
          )}
        </div>

        {/* Settings Sidebar (Always visible on xl+, toggleable on mobile/tablet) */}
        <aside
          className={`rounded-xl border border-hairline bg-surface-inset p-3 xl:sticky xl:top-4 ${
            mobileSettingsOpen ? 'block' : 'hidden xl:block'
          }`}
        >
          <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-hairline gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
              Settings
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!anySettingModified}
                onClick={() => setSettings(DEFAULT_ASCII_SETTINGS)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-ink disabled:opacity-40 cursor-pointer disabled:cursor-default"
                data-testid="reset-all-settings-btn"
              >
                <RotateCcw className="w-3 h-3" /> Reset all
              </button>
              <button
                type="button"
                onClick={() => setMobileSettingsOpen(false)}
                className="xl:hidden p-1 text-ink-muted hover:text-ink cursor-pointer"
                aria-label="Close settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {settingsContent}
        </aside>
      </div>

      {/* Compact Optional Local Engine Strip */}
      <div className="rounded-xl border border-hairline bg-surface-inset px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-ink-muted shrink-0" />
          <span className="font-semibold text-ink">Local Engine Export</span>
          {!connected ? (
            <span className="text-[11px] text-ink-muted">Not connected — running in browser.</span>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge tone={pyStatus?.ready ? 'safe' : 'warn'}>
                {pyStatus?.ready ? 'Ready' : 'Setup Needed'}
              </StatusBadge>
              <StatusBadge tone={pyStatus?.pythonFound ? 'safe' : 'danger'}>
                Python {pyStatus?.pythonVersion || 'Missing'}
              </StatusBadge>
              <StatusBadge tone={pyStatus?.ffmpegFound ? 'safe' : 'warn'}>
                FFmpeg {pyStatus?.ffmpegFound ? 'OK' : 'Optional'}
              </StatusBadge>
            </div>
          )}
        </div>
        {connected && !pyStatus?.ready && (
          <button
            type="button"
            disabled={pyInstalling}
            onClick={() => void installPythonEngine()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${pyInstalling ? 'animate-spin' : ''}`} />
            {pyInstalling ? 'Installing…' : 'Install Runtime'}
          </button>
        )}
      </div>

      {/* Shared Confirmation Dialog for Removing Media */}
      <ConfirmDialog
        open={confirmRemoveOpen}
        title="Remove media?"
        description={`Clear "${sourceFile?.name || (isSample ? SAMPLE_FILENAME : 'the current file')}" from the preview and stop playback. Your original file on disk will not be touched.`}
        confirmLabel="Remove"
        cancelLabel="Cancel"
        destructive
        onConfirm={confirmRemoveSource}
        onCancel={() => setConfirmRemoveOpen(false)}
      />
    </div>
  );
};

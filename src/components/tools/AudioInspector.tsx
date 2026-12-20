import React, { useEffect, useRef, useState } from 'react';
import { Upload, Music, Download } from 'lucide-react';
import { toast } from 'sonner';
import { formatBytes } from '../../utils/fileDetect';
import { useFileDrop } from '../../context/FileDropContext';
import { useTheme } from '../../context/ThemeContext';
import {
  ClearAction,
  EmptyState,
  FieldLabel,
  InlineAlert,
  MetricTile,
} from '../ui/WorkbenchUI';

function encodeAudioBufferToWav(buffer: AudioBuffer, startSec: number, endSec: number): Blob {
  const sampleRate = buffer.sampleRate;
  const channels = Math.min(2, buffer.numberOfChannels);
  const startSample = Math.max(0, Math.floor(startSec * sampleRate));
  const endSample = Math.min(buffer.length, Math.max(startSample + 1, Math.floor(endSec * sampleRate)));
  const frameCount = endSample - startSample;
  const bytesPerSample = 2;
  const dataSize = frameCount * channels * bytesPerSample;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) channelData.push(buffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, channelData[c][startSample + i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export const AudioInspector: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const { resolvedTheme } = useTheme();
  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const loadAudioFile = async (nextFile: File) => {
    if (nextFile.size > 25 * 1024 * 1024) {
      setError('Audio file exceeds the 25 MB local browser limit.');
      return;
    }
    setLoading(true);
    setError(null);
    const nextUrl = URL.createObjectURL(nextFile);
    try {
      const arrayBuf = await nextFile.arrayBuffer();
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      await ctx.close();
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setFile(nextFile);
      setBuffer(decoded);
      setStartSec(0);
      setEndSec(Math.round(decoded.duration * 100) / 100);
    } catch {
      URL.revokeObjectURL(nextUrl);
      setError('Could not decode this audio file in your browser.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const dropped = consumeForTool('audio-inspector');
    if (dropped?.file) loadAudioFile(dropped.file);
  }, [consumeForTool]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    if (!buffer || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = resolvedTheme === 'dark' ? '#0E0E0E' : '#F3F3F3';
    ctx.fillRect(0, 0, w, h);

    const data = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / w));
    const amp = h / 2;

    // Highlight trimmed window
    const xStart = (startSec / Math.max(0.01, buffer.duration)) * w;
    const xEnd = (endSec / Math.max(0.01, buffer.duration)) * w;
    ctx.fillStyle = resolvedTheme === 'dark' ? 'rgba(220, 38, 38, 0.16)' : 'rgba(220, 38, 38, 0.10)';
    ctx.fillRect(xStart, 0, Math.max(2, xEnd - xStart), h);

    ctx.fillStyle = resolvedTheme === 'dark' ? '#EF4444' : '#DC2626';
    for (let x = 0; x < w; x++) {
      let min = 1.0;
      let max = -1.0;
      const startIdx = x * step;
      for (let j = 0; j < step && startIdx + j < data.length; j++) {
        const val = data[startIdx + j];
        if (val < min) min = val;
        if (val > max) max = val;
      }
      ctx.fillRect(x, (1 + min) * amp, 1, Math.max(1, (max - min) * amp));
    }
  }, [buffer, startSec, endSec, resolvedTheme]);

  const handleExportWav = () => {
    if (!buffer || !file) return;
    const wavBlob = encodeAudioBufferToWav(buffer, startSec, endSec);
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${file.name.replace(/\.[^.]+$/, '')}-trimmed.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(`Exported WAV (${formatBytes(wavBlob.size)})`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface-inset p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]">
            <Upload className="w-3.5 h-3.5" />
            <span>{loading ? 'Decoding…' : 'Choose audio file'}</span>
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const next = e.target.files?.[0];
                if (next) loadAudioFile(next);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>
          {file && <span className="font-mono text-xs text-ink-2 truncate max-w-xs">{file.name}</span>}
        </div>
        {buffer && (
          <ClearAction
            onConfirmClear={() => {
              setFile(null);
              setBuffer(null);
              setAudioUrl('');
              setError(null);
            }}
          />
        )}
      </div>

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      {!buffer || !file ? (
        <EmptyState
          icon={<Music className="w-5 h-5" />}
          title="No audio loaded yet"
          description="Select or drop an MP3, WAV, OGG, M4A, or FLAC file (up to 25 MB) to inspect its duration, sample rate, channels, and waveform — and trim any section to a clean WAV download right in your browser."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="Duration" value={`${buffer.duration.toFixed(2)}s`} tone="accent" />
            <MetricTile label="Sample Rate" value={`${buffer.sampleRate.toLocaleString()} Hz`} />
            <MetricTile label="Channels" value={buffer.numberOfChannels === 1 ? 'Mono (1)' : `${buffer.numberOfChannels} ch`} />
            <MetricTile label="File Size" value={formatBytes(file.size)} />
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
            <canvas
              ref={canvasRef}
              width={900}
              height={160}
              className="w-full h-36 rounded border border-hairline"
              aria-label="Audio waveform with highlighted trim range"
            />
            {audioUrl && <audio controls src={audioUrl} className="w-full" />}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end rounded-md border border-hairline bg-surface-inset p-4">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="audio-start">Trim Start (seconds)</FieldLabel>
              <input
                id="audio-start"
                type="number"
                min={0}
                max={Math.max(0, endSec - 0.1)}
                step={0.1}
                value={startSec}
                onChange={(e) => setStartSec(Math.max(0, Math.min(endSec - 0.1, Number(e.target.value) || 0)))}
                className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="audio-end">Trim End (seconds)</FieldLabel>
              <input
                id="audio-end"
                type="number"
                min={Math.min(buffer.duration, startSec + 0.1)}
                max={buffer.duration}
                step={0.1}
                value={endSec}
                onChange={(e) => setEndSec(Math.max(startSec + 0.1, Math.min(buffer.duration, Number(e.target.value) || buffer.duration)))}
                className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
            <button
              type="button"
              onClick={handleExportWav}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Trimmed WAV ({(endSec - startSec).toFixed(1)}s)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

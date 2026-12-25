import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { findBinary } from './adapters/core.ts';
import { parseSocialMediaUrl, sanitizeDownloadFilename } from '../src/utils/socialMedia.ts';

const execFileAsync = promisify(execFile);

export interface EngineMediaFormat {
  formatId: string;
  ext: string;
  resolution: string;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  filesizeBytes: number | null;
  label: string;
  kind: 'video+audio' | 'video-only' | 'audio-only';
}

export interface EngineMediaInspectExtras {
  ytDlpInstalled: boolean;
  ytDlpPath: string | null;
  ytDlpFormats: EngineMediaFormat[];
  ytDlpTitle: string | null;
  ytDlpUploader: string | null;
  ytDlpDurationSec: number | null;
  ytDlpDescription: string | null;
  ytDlpError?: string;
}

export async function probeYtDlpMedia(
  rawUrl: string,
  binDir: string
): Promise<EngineMediaInspectExtras> {
  const parsed = parseSocialMediaUrl(rawUrl);
  if (!parsed.valid || !parsed.canonicalUrl) {
    return {
      ytDlpInstalled: false,
      ytDlpPath: null,
      ytDlpFormats: [],
      ytDlpTitle: null,
      ytDlpUploader: null,
      ytDlpDurationSec: null,
      ytDlpDescription: null,
      ytDlpError: parsed.error || 'Invalid social media URL.',
    };
  }

  const found = findBinary(['yt-dlp', 'yt-dlp.exe'], binDir);
  if (!found) {
    return {
      ytDlpInstalled: false,
      ytDlpPath: null,
      ytDlpFormats: [],
      ytDlpTitle: null,
      ytDlpUploader: null,
      ytDlpDurationSec: null,
      ytDlpDescription: null,
    };
  }
  const binPath = found.path;

  try {
    const { stdout } = await execFileAsync(
      binPath,
      ['--dump-single-json', '--no-playlist', '--no-warnings', '--', parsed.canonicalUrl],
      { timeout: 25_000, maxBuffer: 8 * 1024 * 1024, shell: false }
    );
    const info = JSON.parse(stdout) as {
      title?: string;
      uploader?: string;
      duration?: number;
      description?: string;
      formats?: Array<{
        format_id?: string;
        ext?: string;
        resolution?: string;
        height?: number;
        fps?: number;
        vcodec?: string;
        acodec?: string;
        filesize?: number;
        filesize_approx?: number;
        format_note?: string;
      }>;
    };

    const mapped: EngineMediaFormat[] = [];
    for (const f of info.formats || []) {
      const id = String(f.format_id || '').trim();
      if (!id || !/^[A-Za-z0-9_.+-]{1,32}$/.test(id)) continue;
      const ext = String(f.ext || 'mp4').toLowerCase();
      if (ext === 'mhtml') continue;
      const hasV = Boolean(f.vcodec && f.vcodec !== 'none');
      const hasA = Boolean(f.acodec && f.acodec !== 'none');
      if (!hasV && !hasA) continue;
      const kind: EngineMediaFormat['kind'] = hasV && hasA ? 'video+audio' : hasV ? 'video-only' : 'audio-only';
      const resText = f.height ? `${f.height}p` : f.resolution || (kind === 'audio-only' ? 'Audio' : 'Unknown');
      const size = typeof f.filesize === 'number' ? f.filesize : typeof f.filesize_approx === 'number' ? f.filesize_approx : null;
      const sizeMb = size ? ` · ${(size / (1024 * 1024)).toFixed(1)} MB` : '';
      mapped.push({
        formatId: id,
        ext,
        resolution: resText,
        fps: typeof f.fps === 'number' ? f.fps : null,
        vcodec: f.vcodec && f.vcodec !== 'none' ? f.vcodec : null,
        acodec: f.acodec && f.acodec !== 'none' ? f.acodec : null,
        filesizeBytes: size,
        kind,
        label: `${resText} ${ext.toUpperCase()}${f.format_note ? ` (${f.format_note})` : ''}${sizeMb}`,
      });
    }

    // Prioritize muxed video+audio, then high-res MP4/WebM, then audio-only
    const prioritized = mapped
      .sort((a, b) => {
        const score = (x: EngineMediaFormat) => (x.kind === 'video+audio' ? 3 : x.kind === 'audio-only' ? 1 : 2);
        return score(b) - score(a);
      })
      .slice(0, 18);

    return {
      ytDlpInstalled: true,
      ytDlpPath: binPath,
      ytDlpFormats: prioritized,
      ytDlpTitle: info.title || null,
      ytDlpUploader: info.uploader || null,
      ytDlpDurationSec: typeof info.duration === 'number' ? Math.round(info.duration) : null,
      ytDlpDescription: info.description ? info.description.slice(0, 1200) : null,
    };
  } catch (err) {
    return {
      ytDlpInstalled: true,
      ytDlpPath: binPath,
      ytDlpFormats: [],
      ytDlpTitle: null,
      ytDlpUploader: null,
      ytDlpDurationSec: null,
      ytDlpDescription: null,
      ytDlpError: err instanceof Error ? err.message : 'yt-dlp inspection failed.',
    };
  }
}

export async function downloadWithYtDlp(params: {
  url: string;
  dataDir: string;
  binDir: string;
  formatId?: string;
  audioOnly?: boolean;
}): Promise<{ ok: true; savedPath: string; filename: string; sizeBytes: number }> {
  const parsed = parseSocialMediaUrl(params.url);
  if (!parsed.valid || !parsed.canonicalUrl) {
    throw Object.assign(new Error(parsed.error || 'Invalid social media URL.'), { status: 400 });
  }

  const found = findBinary(['yt-dlp', 'yt-dlp.exe'], params.binDir);
  if (!found) {
    throw Object.assign(
      new Error('yt-dlp is not installed yet. Install it from /arsenal/yt-dlp or via your package manager.'),
      { status: 412 }
    );
  }
  const binPath = found.path;

  const downloadsDir = path.join(params.dataDir, 'downloads');
  fs.mkdirSync(downloadsDir, { recursive: true, mode: 0o700 });

  const stamp = Date.now();
  const baseSlug = sanitizeDownloadFilename(`${parsed.platform || 'media'}-${parsed.mediaId || stamp}`);
  const outTemplate = path.join(downloadsDir, `${baseSlug}-${stamp}.%(ext)s`);

  const args: string[] = ['--no-playlist', '--no-warnings', '--restrict-filenames', '-o', outTemplate];
  if (params.audioOnly) {
    args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
  } else if (params.formatId && /^[A-Za-z0-9_.+-]{1,32}$/.test(params.formatId)) {
    args.push('-f', `${params.formatId}+bestaudio/best`, '--merge-output-format', 'mp4');
  } else {
    args.push('-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b', '--merge-output-format', 'mp4');
  }
  args.push('--', parsed.canonicalUrl);

  await execFileAsync(binPath, args, { timeout: 180_000, maxBuffer: 4 * 1024 * 1024, shell: false });

  const files = fs
    .readdirSync(downloadsDir)
    .filter((name) => name.startsWith(`${baseSlug}-${stamp}.`))
    .map((name) => ({ name, full: path.join(downloadsDir, name), stat: fs.statSync(path.join(downloadsDir, name)) }))
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);

  if (!files[0]) {
    throw Object.assign(new Error('yt-dlp completed but no output file was found.'), { status: 500 });
  }

  return {
    ok: true,
    savedPath: files[0].full,
    filename: files[0].name,
    sizeBytes: files[0].stat.size,
  };
}

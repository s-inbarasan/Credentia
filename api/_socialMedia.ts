import { execFile } from 'node:child_process';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  isPrivateHost,
  isPrivateIpv4,
  isPrivateIpv6,
} from './_security.ts';
import {
  buildMediaProxyUrl,
  buildYtDlpCommands,
  decodeHtmlEntities,
  isAllowedMediaCdnHost,
  parseSocialMediaUrl,
  sanitizeDownloadFilename,
  stripHtmlToText,
  type SocialMediaAsset,
  type SocialMediaInspectResult,
} from '../src/utils/socialMedia.ts';

const execFileAsync = promisify(execFile);

function createHttpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

const MAX_META_BYTES = 512 * 1024;
export const MAX_MEDIA_PROXY_BYTES = 25 * 1024 * 1024; // 25 MB safety cap (serverless buffered)
export const MAX_STREAM_PROXY_BYTES = 100 * 1024 * 1024; // 100 MB safety cap (streaming Express)
const MAX_REDIRECTS = 3;

let cachedYtDlpPath: string | null | undefined;

export function findSystemYtDlp(): string | null {
  if (cachedYtDlpPath !== undefined) return cachedYtDlpPath;
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  const names = ['yt-dlp'];
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter),
    path.join(os.homedir(), '.credentia', 'bin'),
    '/usr/local/bin',
    '/opt/homebrew/bin',
  ].filter(Boolean);

  for (const dir of dirs) {
    for (const name of names) {
      for (const ext of exts) {
        const candidate = path.join(dir, name + ext);
        try {
          if (fs.statSync(candidate).isFile()) {
            cachedYtDlpPath = candidate;
            return candidate;
          }
        } catch {
          // continue
        }
      }
    }
  }
  cachedYtDlpPath = null;
  return null;
}

interface YouTubeStreamExtract {
  ok: boolean;
  botGated: boolean;
  title: string | null;
  author: string | null;
  description: string | null;
  durationSec: number | null;
  streams: Array<{
    id: string;
    label: string;
    kind: 'video' | 'audio';
    streamType: 'muxed' | 'video-only' | 'audio-only';
    url: string;
    filename: string;
    mimeHint: string;
    quality: string;
    formatId: string;
    sizeBytes?: number;
  }>;
  error?: string;
}

async function extractYouTubeStreams(
  videoId: string,
  baseId: string,
  external?: AbortSignal
): Promise<YouTubeStreamExtract> {
  const empty: YouTubeStreamExtract = {
    ok: false,
    botGated: false,
    title: null,
    author: null,
    description: null,
    durationSec: null,
    streams: [],
  };

  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: 'ANDROID_VR',
            clientVersion: '1.60.19',
            osName: 'Android',
            osVersion: '12L',
            deviceMake: 'Oculus',
            deviceModel: 'Quest 3',
            hl: 'en',
            gl: 'US',
          },
        },
      }),
      signal: mergeSignals(external, 7000),
    });
    if (!res.ok) return empty;
    const data = (await res.json()) as {
      playabilityStatus?: { status?: string; reason?: string };
      videoDetails?: {
        title?: string;
        author?: string;
        shortDescription?: string;
        lengthSeconds?: string;
      };
      streamingData?: {
        formats?: Array<{
          itag?: number;
          url?: string;
          mimeType?: string;
          qualityLabel?: string;
          bitrate?: number;
          contentLength?: string;
          width?: number;
          height?: number;
        }>;
        adaptiveFormats?: Array<{
          itag?: number;
          url?: string;
          mimeType?: string;
          qualityLabel?: string;
          audioQuality?: string;
          bitrate?: number;
          averageBitrate?: number;
          contentLength?: string;
          width?: number;
          height?: number;
          fps?: number;
        }>;
      };
    };

    const status = data?.playabilityStatus?.status;
    if (status === 'LOGIN_REQUIRED') {
      return {
        ...empty,
        botGated: true,
        error: data?.playabilityStatus?.reason || 'Sign in required from this server IP.',
      };
    }
    if (status !== 'OK' || !data?.streamingData) {
      return {
        ...empty,
        error: data?.playabilityStatus?.reason || `YouTube returned status ${status || 'UNKNOWN'}.`,
      };
    }

    const streams: YouTubeStreamExtract['streams'] = [];
    // 1. Muxed Video + Audio MP4 (directly playable & downloadable in one click!)
    for (const f of data.streamingData.formats || []) {
      if (!f.url) continue;
      const mimeBase = (f.mimeType || 'video/mp4').split(';')[0].trim().toLowerCase();
      const ext = mimeBase.includes('webm') ? 'webm' : 'mp4';
      const q = f.qualityLabel || (f.height ? `${f.height}p` : 'SD');
      const len = f.contentLength ? Number(f.contentLength) : undefined;
      streams.push({
        id: `yt-mux-${f.itag ?? streams.length}`,
        label: `${q} ${ext.toUpperCase()} (Video + Audio)`,
        kind: 'video',
        streamType: 'muxed',
        url: f.url,
        filename: `youtube-${baseId}-${q}.${ext}`,
        mimeHint: mimeBase,
        quality: `${q} · Muxed`,
        formatId: String(f.itag ?? '18'),
        sizeBytes: len && Number.isFinite(len) ? len : undefined,
      });
    }

    // 2. Best Adaptive Video-Only streams (deduplicated per resolution, preferring MP4)
    const videoAdaptive = (data.streamingData.adaptiveFormats || [])
      .filter((f) => f.url && (f.mimeType || '').startsWith('video/'))
      .sort((a, b) => {
        const hDiff = (b.height || 0) - (a.height || 0);
        if (hDiff !== 0) return hDiff;
        const aMp4 = (a.mimeType || '').startsWith('video/mp4') ? 1 : 0;
        const bMp4 = (b.mimeType || '').startsWith('video/mp4') ? 1 : 0;
        return bMp4 - aMp4;
      });
    const seenRes = new Set<string>();
    for (const f of videoAdaptive) {
      const mimeBase = (f.mimeType || 'video/mp4').split(';')[0].trim().toLowerCase();
      const q = f.qualityLabel || (f.height ? `${f.height}p` : '');
      if (!q || seenRes.has(`${q}:${mimeBase}`)) continue;
      seenRes.add(`${q}:${mimeBase}`);
      if (seenRes.size > 6) break;
      const ext = mimeBase.includes('webm') ? 'webm' : 'mp4';
      const len = f.contentLength ? Number(f.contentLength) : undefined;
      streams.push({
        id: `yt-vid-${f.itag ?? streams.length}`,
        label: `${q} ${ext.toUpperCase()} (Video Only)`,
        kind: 'video',
        streamType: 'video-only',
        url: f.url!,
        filename: `youtube-${baseId}-${q}-video.${ext}`,
        mimeHint: mimeBase,
        quality: `${q} · Video Only`,
        formatId: String(f.itag ?? ''),
        sizeBytes: len && Number.isFinite(len) ? len : undefined,
      });
    }

    // 3. Best Audio-Only streams (prefer M4A + WebM Opus)
    const audioAdaptive = (data.streamingData.adaptiveFormats || [])
      .filter((f) => f.url && (f.mimeType || '').startsWith('audio/'))
      .sort((a, b) => (b.averageBitrate || b.bitrate || 0) - (a.averageBitrate || a.bitrate || 0));
    const seenAudio = new Set<string>();
    for (const f of audioAdaptive) {
      const mimeBase = (f.mimeType || 'audio/mp4').split(';')[0].trim().toLowerCase();
      const ext = mimeBase.includes('webm') ? 'webm' : 'm4a';
      if (seenAudio.has(ext)) continue;
      seenAudio.add(ext);
      const kbps = Math.round((f.averageBitrate || f.bitrate || 128_000) / 1000);
      const len = f.contentLength ? Number(f.contentLength) : undefined;
      streams.push({
        id: `yt-aud-${f.itag ?? streams.length}`,
        label: `Audio ${ext.toUpperCase()} (${kbps} kbps)`,
        kind: 'audio',
        streamType: 'audio-only',
        url: f.url!,
        filename: `youtube-${baseId}-audio.${ext}`,
        mimeHint: mimeBase,
        quality: `${kbps} kbps · Audio`,
        formatId: String(f.itag ?? ''),
        sizeBytes: len && Number.isFinite(len) ? len : undefined,
      });
    }

    const dur = data.videoDetails?.lengthSeconds ? Number(data.videoDetails.lengthSeconds) : null;
    return {
      ok: streams.length > 0,
      botGated: false,
      title: data.videoDetails?.title || null,
      author: data.videoDetails?.author || null,
      description: data.videoDetails?.shortDescription ? data.videoDetails.shortDescription.slice(0, 600) : null,
      durationSec: dur && Number.isFinite(dur) ? dur : null,
      streams,
    };
  } catch {
    return empty;
  }
}

async function extractYouTubeStreamsViaSystemYtDlp(
  canonicalUrl: string,
  baseId: string
): Promise<YouTubeStreamExtract | null> {
  const bin = findSystemYtDlp();
  if (!bin) return null;
  try {
    const { stdout } = await execFileAsync(
      bin,
      ['--dump-single-json', '--no-playlist', '--no-warnings', '--', canonicalUrl],
      { timeout: 22_000, maxBuffer: 8 * 1024 * 1024, shell: false }
    );
    const info = JSON.parse(stdout) as {
      title?: string;
      uploader?: string;
      description?: string;
      duration?: number;
      formats?: Array<{
        format_id?: string;
        url?: string;
        ext?: string;
        height?: number;
        vcodec?: string;
        acodec?: string;
        abr?: number;
        filesize?: number;
        filesize_approx?: number;
      }>;
    };
    const streams: YouTubeStreamExtract['streams'] = [];
    const formats = (info.formats || []).filter((f) => f.url && f.ext && f.ext !== 'mhtml');
    const muxed = formats.filter((f) => f.vcodec && f.vcodec !== 'none' && f.acodec && f.acodec !== 'none');
    for (const f of muxed.sort((a, b) => (b.height || 0) - (a.height || 0)).slice(0, 3)) {
      const q = f.height ? `${f.height}p` : 'SD';
      streams.push({
        id: `ytdlp-mux-${f.format_id}`,
        label: `${q} ${(f.ext || 'mp4').toUpperCase()} (Video + Audio)`,
        kind: 'video',
        streamType: 'muxed',
        url: f.url!,
        filename: `youtube-${baseId}-${q}.${f.ext}`,
        mimeHint: f.ext === 'webm' ? 'video/webm' : 'video/mp4',
        quality: `${q} · Muxed`,
        formatId: String(f.format_id),
        sizeBytes: f.filesize || f.filesize_approx,
      });
    }
    const vidOnly = formats.filter((f) => f.vcodec && f.vcodec !== 'none' && (!f.acodec || f.acodec === 'none'));
    const seen = new Set<string>();
    for (const f of vidOnly.sort((a, b) => (b.height || 0) - (a.height || 0))) {
      const key = `${f.height || 0}:${f.ext}`;
      if (seen.has(key) || seen.size >= 4) continue;
      seen.add(key);
      const q = f.height ? `${f.height}p` : 'HD';
      streams.push({
        id: `ytdlp-vid-${f.format_id}`,
        label: `${q} ${(f.ext || 'mp4').toUpperCase()} (Video Only)`,
        kind: 'video',
        streamType: 'video-only',
        url: f.url!,
        filename: `youtube-${baseId}-${q}-video.${f.ext}`,
        mimeHint: f.ext === 'webm' ? 'video/webm' : 'video/mp4',
        quality: `${q} · Video Only`,
        formatId: String(f.format_id),
        sizeBytes: f.filesize || f.filesize_approx,
      });
    }
    const audOnly = formats.filter((f) => (!f.vcodec || f.vcodec === 'none') && f.acodec && f.acodec !== 'none');
    for (const f of audOnly.sort((a, b) => (b.abr || 0) - (a.abr || 0)).slice(0, 2)) {
      const kbps = Math.round(f.abr || 128);
      streams.push({
        id: `ytdlp-aud-${f.format_id}`,
        label: `Audio ${(f.ext || 'm4a').toUpperCase()} (${kbps} kbps)`,
        kind: 'audio',
        streamType: 'audio-only',
        url: f.url!,
        filename: `youtube-${baseId}-audio.${f.ext}`,
        mimeHint: f.ext === 'webm' ? 'audio/webm' : 'audio/mp4',
        quality: `${kbps} kbps · Audio`,
        formatId: String(f.format_id),
        sizeBytes: f.filesize || f.filesize_approx,
      });
    }
    return {
      ok: streams.length > 0,
      botGated: false,
      title: info.title || null,
      author: info.uploader || null,
      description: info.description ? info.description.slice(0, 600) : null,
      durationSec: typeof info.duration === 'number' ? Math.round(info.duration) : null,
      streams,
    };
  } catch {
    return null;
  }
}

function mergeSignals(external?: AbortSignal, timeoutMs = 6000): AbortSignal {
  const timeoutSig = AbortSignal.timeout(timeoutMs);
  if (!external) return timeoutSig;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([external, timeoutSig]);
  return external;
}

async function assertPublicHost(hostname: string): Promise<void> {
  if (isPrivateHost(hostname)) {
    throw createHttpError('Requests to internal, loopback, or private hosts are blocked.', 403);
  }
  const clean = hostname.replace(/^\[|\]$/g, '');
  if (net.isIPv4(clean)) {
    if (isPrivateIpv4(clean)) throw createHttpError('Private IPv4 host is blocked.', 403);
    return;
  }
  if (net.isIPv6(clean)) {
    if (isPrivateIpv6(clean)) throw createHttpError('Private IPv6 host is blocked.', 403);
    return;
  }
  const records = await dns.lookup(clean, { all: true }).catch(() => []);
  for (const r of records) {
    if (r.family === 4 && isPrivateIpv4(r.address)) {
      throw createHttpError('Resolved host points to a private IPv4 address.', 403);
    }
    if (r.family === 6 && isPrivateIpv6(r.address)) {
      throw createHttpError('Resolved host points to a private IPv6 address.', 403);
    }
  }
}

async function fetchJsonSafe<T>(url: string, external?: AbortSignal, timeoutMs = 5500): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Credentia-Media-Inspector/2.0)',
        Accept: 'application/json',
      },
      signal: mergeSignals(external, timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function extractMetaTags(html: string): Record<string, string> {
  const tags: Record<string, string> = {};
  const metaRegex = /<meta\s+[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = metaRegex.exec(html)) !== null) {
    const tag = m[0];
    const keyMatch = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag);
    const valMatch = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag);
    if (keyMatch && valMatch) {
      const key = keyMatch[1].toLowerCase();
      if (!tags[key]) {
        tags[key] = decodeHtmlEntities(valMatch[1]).trim();
      }
    }
  }
  return tags;
}

async function fetchOpenGraphHead(
  rawUrl: string,
  external?: AbortSignal
): Promise<{ tags: Record<string, string>; loginWall: boolean; finalUrl: string } | null> {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return null;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    try {
      await assertPublicHost(parsed.hostname);
    } catch {
      return null;
    }

    let res: Response;
    try {
      res = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; Credentia-Media-Inspector/2.0)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
        signal: mergeSignals(external, 5500),
      });
    } catch {
      return null;
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      void res.body?.cancel().catch(() => {});
      if (!loc) return null;
      current = new URL(loc, parsed).toString();
      if (/\/accounts\/login|\/login\.php|\/checkpoint/i.test(current)) {
        return { tags: {}, loginWall: true, finalUrl: current };
      }
      continue;
    }

    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      return null;
    }

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html') && !ct.includes('xhtml')) {
      void res.body?.cancel().catch(() => {});
      return null;
    }

    // Read only up to MAX_META_BYTES
    const reader = res.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (total < MAX_META_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        total += value.byteLength;
      }
    } finally {
      void reader.cancel().catch(() => {});
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    const html = new TextDecoder('utf-8', { fatal: false }).decode(merged);
    const tags = extractMetaTags(html);
    const loginWall =
      /log in to instagram|login • instagram|log in to facebook|you must log in to continue/i.test(html) &&
      !tags['og:image'] &&
      !tags['og:video'];

    return { tags, loginWall, finalUrl: parsed.toString() };
  }
  return null;
}

function addAssetIfAllowed(
  assets: SocialMediaAsset[],
  seenUrls: Set<string>,
  entry: {
    id: string;
    label: string;
    kind: SocialMediaAsset['kind'];
    url: string;
    filename: string;
    mimeHint: string;
    quality?: string;
    formatId?: string;
    sizeBytes?: number;
    streamType?: SocialMediaAsset['streamType'];
    requiresLocalMerge?: boolean;
  }
) {
  if (!entry.url || seenUrls.has(entry.url)) return;
  try {
    const u = new URL(entry.url);
    if (u.protocol !== 'https:' || u.username || u.password) return;
    if (!isAllowedMediaCdnHost(u.hostname)) return;
    seenUrls.add(entry.url);
    const cleanFile = sanitizeDownloadFilename(entry.filename);
    assets.push({
      id: entry.id,
      label: entry.label,
      kind: entry.kind,
      url: entry.url,
      proxyPreviewUrl: buildMediaProxyUrl(entry.url, 'preview', cleanFile),
      proxyDownloadUrl: buildMediaProxyUrl(entry.url, 'download', cleanFile),
      filename: cleanFile,
      mimeHint: entry.mimeHint,
      quality: entry.quality,
      formatId: entry.formatId,
      sizeBytes: entry.sizeBytes,
      streamType: entry.streamType ?? (entry.kind === 'thumbnail' ? 'thumbnail' : entry.kind === 'image' ? 'image' : undefined),
      requiresLocalMerge: entry.requiresLocalMerge,
    });
  } catch {
    // Ignore malformed asset URL
  }
}

export async function inspectSocialMediaUrl(params: {
  url: string;
  signal?: AbortSignal;
  executionContext?: 'stateless-proxy' | 'local-engine';
}): Promise<SocialMediaInspectResult> {
  const parsed = parseSocialMediaUrl(params.url);
  if (!parsed.valid || !parsed.platform || !parsed.canonicalUrl || !parsed.platformLabel || !parsed.postType) {
    throw createHttpError(parsed.error || 'Enter a valid social media post or video URL.', 400);
  }

  const checkedAt = new Date().toISOString();
  const canonicalUrl = parsed.canonicalUrl;
  const assets: SocialMediaAsset[] = [];
  const seenUrls = new Set<string>();
  const limitations: string[] = [];

  let title: string | null = null;
  let authorName: string | null = parsed.authorHandle ? `@${parsed.authorHandle.replace(/^@/, '').replace(/^r\//, '')}` : null;
  let authorUrl: string | null = null;
  let postText: string | null = null;
  let width: number | null = null;
  let height: number | null = null;
  let durationSec: number | null = null;
  let thumbnailUrl: string | null = null;
  let loginWallDetected = false;
  let botGated = false;
  const serverYtDlpAvailable = Boolean(findSystemYtDlp());
  let metadataSource = 'Local URL parser only';

  const baseId = parsed.mediaId || 'post';

  if (parsed.platform === 'youtube') {
    interface YtOembed {
      title?: string;
      author_name?: string;
      author_url?: string;
      thumbnail_url?: string;
      width?: number;
      height?: number;
    }
    const [oembed, innertube] = await Promise.all([
      fetchJsonSafe<YtOembed>(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
        params.signal
      ),
      parsed.mediaId ? extractYouTubeStreams(parsed.mediaId, baseId, params.signal) : Promise.resolve(null),
    ]);

    if (oembed) {
      title = oembed.title || null;
      authorName = oembed.author_name || null;
      authorUrl = oembed.author_url || null;
      width = typeof oembed.width === 'number' ? oembed.width : null;
      height = typeof oembed.height === 'number' ? oembed.height : null;
      thumbnailUrl = oembed.thumbnail_url || null;
      metadataSource = 'YouTube Official oEmbed API';
    } else {
      metadataSource = 'YouTube URL parser (oEmbed unavailable or video restricted)';
      limitations.push('YouTube oEmbed did not return metadata (the video may be private, unlisted, age-restricted, or deleted).');
    }

    let extracted = innertube;
    // Fallback to host system yt-dlp if installed and InnerTube returned no streams
    if ((!extracted || !extracted.ok) && serverYtDlpAvailable) {
      const ytdlpRes = await extractYouTubeStreamsViaSystemYtDlp(canonicalUrl, baseId);
      if (ytdlpRes && ytdlpRes.ok) {
        extracted = ytdlpRes;
        metadataSource = 'YouTube oEmbed + System yt-dlp Extractor';
      }
    }

    if (extracted && extracted.ok) {
      if (!title && extracted.title) title = extracted.title;
      if (!authorName && extracted.author) authorName = extracted.author;
      if (!postText && extracted.description) postText = extracted.description;
      if (!durationSec && extracted.durationSec) durationSec = extracted.durationSec;
      if (metadataSource === 'YouTube Official oEmbed API') {
        metadataSource = 'YouTube oEmbed + InnerTube Stream Extractor';
      }
      for (const s of extracted.streams) {
        addAssetIfAllowed(assets, seenUrls, {
          id: s.id,
          label: s.label,
          kind: s.kind,
          streamType: s.streamType,
          url: s.url,
          filename: s.filename,
          mimeHint: s.mimeHint,
          quality: s.quality,
          formatId: s.formatId,
          sizeBytes: s.sizeBytes,
          requiresLocalMerge: s.streamType === 'video-only',
        });
      }
      if (extracted.streams.some((s) => s.streamType === 'video-only')) {
        limitations.push(
          'Muxed MP4 (360p) downloads with audio in one click. 1080p/1440p/4K streams are served separately by YouTube (video-only + audio-only); use the system yt-dlp runner or Local Engine to merge them into a single HD MP4.'
        );
      }
    } else if (extracted?.botGated) {
      botGated = true;
      limitations.push(
        `YouTube gated direct stream URLs from this cloud datacenter IP (${extracted.error || 'bot verification'}). Connect Credentia Local Engine or run this app locally with yt-dlp installed to execute extraction from your own IP address.`
      );
    } else {
      limitations.push(
        'Direct stream extraction returned no playable URLs for this video right now. Use the system yt-dlp runner (Local Engine or self-hosted server) for full MP4/MP3 downloads.'
      );
    }

    // Append thumbnails AFTER real video/audio streams so users never confuse cover images with video
    for (const [idx, thumb] of (parsed.fallbackThumbnails || []).entries()) {
      const ext = thumb.mimeHint === 'image/png' ? 'png' : 'jpg';
      addAssetIfAllowed(assets, seenUrls, {
        id: `yt-thumb-${idx}`,
        label: thumb.label,
        kind: 'thumbnail',
        streamType: 'thumbnail',
        url: thumb.url,
        filename: `youtube-${baseId}-${idx === 0 ? 'maxres' : idx === 1 ? 'sd' : 'hq'}.${ext}`,
        mimeHint: thumb.mimeHint,
        quality: idx === 0 ? '1280×720' : idx === 1 ? '640×480' : '480×360',
      });
    }
    if (!thumbnailUrl && assets.find((a) => a.kind === 'thumbnail')) {
      thumbnailUrl = assets.find((a) => a.kind === 'thumbnail')!.url;
    }
  } else if (parsed.platform === 'vimeo') {
    interface VimeoOembed {
      title?: string;
      author_name?: string;
      author_url?: string;
      description?: string;
      thumbnail_url?: string;
      duration?: number;
      width?: number;
      height?: number;
    }
    interface VimeoConfig {
      request?: {
        files?: {
          progressive?: Array<{
            url?: string;
            mime?: string;
            quality?: string;
            width?: number;
            height?: number;
          }>;
        };
      };
    }
    const [oembed, vConfig] = await Promise.all([
      fetchJsonSafe<VimeoOembed>(
        `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(canonicalUrl)}`,
        params.signal
      ),
      parsed.mediaId
        ? fetchJsonSafe<VimeoConfig>(`https://player.vimeo.com/video/${encodeURIComponent(parsed.mediaId)}/config`, params.signal)
        : Promise.resolve(null),
    ]);
    if (oembed) {
      title = oembed.title || null;
      authorName = oembed.author_name || null;
      authorUrl = oembed.author_url || null;
      postText = oembed.description || null;
      durationSec = typeof oembed.duration === 'number' ? oembed.duration : null;
      width = typeof oembed.width === 'number' ? oembed.width : null;
      height = typeof oembed.height === 'number' ? oembed.height : null;
      thumbnailUrl = oembed.thumbnail_url || null;
      metadataSource = 'Vimeo Official oEmbed API';
    } else {
      limitations.push('Vimeo oEmbed did not return metadata (video may be private or embed-restricted).');
    }

    const progressive = (vConfig?.request?.files?.progressive || [])
      .filter((p) => p.url)
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    for (const [i, p] of progressive.entries()) {
      const q = p.quality || (p.height ? `${p.height}p` : `MP4 #${i + 1}`);
      addAssetIfAllowed(assets, seenUrls, {
        id: `vimeo-prog-${i}`,
        label: `Vimeo ${q} MP4 (Video + Audio)`,
        kind: 'video',
        streamType: 'muxed',
        url: p.url!,
        filename: `vimeo-${baseId}-${q}.mp4`,
        mimeHint: p.mime || 'video/mp4',
        quality: `${q} · Muxed`,
      });
    }
    if (progressive.length > 0) {
      metadataSource = 'Vimeo oEmbed + Progressive MP4 Config';
    } else {
      limitations.push('This Vimeo video exposes adaptive HLS/DASH only anonymously; use Credentia Local Engine (yt-dlp) to mux the full MP4 stream.');
    }
    if (oembed?.thumbnail_url) {
      addAssetIfAllowed(assets, seenUrls, {
        id: 'vimeo-thumb',
        label: 'Vimeo Video Thumbnail',
        kind: 'thumbnail',
        streamType: 'thumbnail',
        url: oembed.thumbnail_url,
        filename: `vimeo-${baseId}-thumb.jpg`,
        mimeHint: 'image/jpeg',
      });
    }
  } else if (parsed.platform === 'tiktok') {
    interface TikTokOembed {
      title?: string;
      author_name?: string;
      author_url?: string;
      thumbnail_url?: string;
      width?: string | number;
      height?: string | number;
    }
    const oembed = await fetchJsonSafe<TikTokOembed>(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(canonicalUrl)}`,
      params.signal
    );
    if (oembed) {
      title = oembed.title || null;
      authorName = oembed.author_name || null;
      authorUrl = oembed.author_url || null;
      width = Number(oembed.width) || null;
      height = Number(oembed.height) || null;
      thumbnailUrl = oembed.thumbnail_url || null;
      metadataSource = 'TikTok Official oEmbed API';
      if (oembed.thumbnail_url) {
        addAssetIfAllowed(assets, seenUrls, {
          id: 'tiktok-thumb',
          label: 'TikTok Cover Thumbnail',
          kind: 'thumbnail',
          url: oembed.thumbnail_url,
          filename: `tiktok-${baseId}-cover.jpg`,
          mimeHint: 'image/jpeg',
        });
      }
    } else {
      limitations.push('TikTok oEmbed did not return metadata for this URL.');
    }
    limitations.push('Direct TikTok video downloads require running yt-dlp locally via Credentia Local Engine or CLI.');
  } else if (parsed.platform === 'x') {
    interface XOembed {
      author_name?: string;
      author_url?: string;
      html?: string;
      width?: number;
    }
    const oembed = await fetchJsonSafe<XOembed>(
      `https://publish.twitter.com/oembed?url=${encodeURIComponent(canonicalUrl)}&omit_script=true&dnt=true`,
      params.signal
    );
    if (oembed) {
      authorName = oembed.author_name || authorName;
      authorUrl = oembed.author_url || null;
      postText = oembed.html ? stripHtmlToText(oembed.html) : null;
      title = authorName ? `Post by ${authorName}` : `X post ${baseId}`;
      width = typeof oembed.width === 'number' ? oembed.width : null;
      metadataSource = 'X / Twitter Official oEmbed API';
    }

    // Public FxTwitter API lookup for direct MP4 videos & full-res photos (works on cloud IPs!)
    if (parsed.mediaId) {
      interface FxTweetRes {
        tweet?: {
          text?: string;
          author?: { name?: string; screen_name?: string; url?: string };
          media?: {
            videos?: Array<{ url?: string; thumbnail_url?: string; duration?: number; width?: number; height?: number; format?: string }>;
            photos?: Array<{ url?: string; width?: number; height?: number }>;
          };
        };
      }
      const fxHandle = parsed.authorHandle || 'i';
      const fx = await fetchJsonSafe<FxTweetRes>(
        `https://api.fxtwitter.com/${encodeURIComponent(fxHandle)}/status/${encodeURIComponent(parsed.mediaId)}`,
        params.signal,
        4500
      );
      if (fx?.tweet) {
        if (!postText && fx.tweet.text) postText = fx.tweet.text;
        if (!authorName && fx.tweet.author?.name) {
          authorName = `${fx.tweet.author.name}${fx.tweet.author.screen_name ? ` (@${fx.tweet.author.screen_name})` : ''}`;
        }
        if (!authorUrl && fx.tweet.author?.url) authorUrl = fx.tweet.author.url;
        const videos = fx.tweet.media?.videos || [];
        const photos = fx.tweet.media?.photos || [];
        if (videos.length > 0 || photos.length > 0) {
          metadataSource = 'X Official oEmbed + FxTwitter Public Media';
        }
        for (const [vi, v] of videos.entries()) {
          if (typeof v.duration === 'number' && !durationSec) durationSec = Math.round(v.duration);
          if (v.thumbnail_url && !thumbnailUrl) thumbnailUrl = v.thumbnail_url;
          if (v.url) {
            const resLabel = v.width && v.height ? `${v.width}×${v.height}` : 'HD';
            addAssetIfAllowed(assets, seenUrls, {
              id: `x-fx-vid-${vi}`,
              label: `X Video MP4 #${vi + 1} (${resLabel})`,
              kind: 'video',
              streamType: 'muxed',
              url: v.url,
              filename: `x-${baseId}-${vi + 1}.mp4`,
              mimeHint: 'video/mp4',
              quality: `${resLabel} · Muxed`,
            });
          }
          if (v.thumbnail_url) {
            addAssetIfAllowed(assets, seenUrls, {
              id: `x-fx-poster-${vi}`,
              label: `X Video Poster #${vi + 1}`,
              kind: 'thumbnail',
              streamType: 'thumbnail',
              url: v.thumbnail_url,
              filename: `x-${baseId}-poster-${vi + 1}.jpg`,
              mimeHint: 'image/jpeg',
            });
          }
        }
        for (const [pi, p] of photos.entries()) {
          if (!thumbnailUrl && p.url) thumbnailUrl = p.url;
          if (p.url) {
            addAssetIfAllowed(assets, seenUrls, {
              id: `x-fx-photo-${pi}`,
              label: `X Photo #${pi + 1}`,
              kind: 'image',
              streamType: 'image',
              url: p.url,
              filename: `x-${baseId}-photo-${pi + 1}.jpg`,
              mimeHint: 'image/jpeg',
              quality: p.width && p.height ? `${p.width}×${p.height}` : undefined,
            });
          }
        }
      }
    }

    // Best-effort syndication backup lookup (gracefully skipped on 403)
    if (parsed.mediaId && assets.filter((a) => a.kind === 'video').length === 0) {
      interface SyndicationTweet {
        text?: string;
        user?: { name?: string; screen_name?: string };
        mediaDetails?: Array<{
          type?: string;
          media_url_https?: string;
          video_info?: {
            duration_millis?: number;
            variants?: Array<{ content_type?: string; bitrate?: number; url?: string }>;
          };
        }>;
      }
      const synd = await fetchJsonSafe<SyndicationTweet>(
        `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(parsed.mediaId)}&token=a`,
        params.signal,
        3500
      );
      if (synd) {
        if (!postText && synd.text) postText = synd.text;
        if (!authorName && synd.user?.name) authorName = `${synd.user.name} (@${synd.user.screen_name || ''})`;
        metadataSource = 'X Official oEmbed + Public Syndication';
        let idx = 0;
        for (const md of synd.mediaDetails || []) {
          idx += 1;
          if (md.media_url_https) {
            if (!thumbnailUrl) thumbnailUrl = md.media_url_https;
            addAssetIfAllowed(assets, seenUrls, {
              id: `x-img-${idx}`,
              label: md.type === 'video' ? `Video Poster #${idx}` : `Image #${idx}`,
              kind: md.type === 'video' ? 'thumbnail' : 'image',
              url: md.media_url_https,
              filename: `x-${baseId}-${idx}.jpg`,
              mimeHint: 'image/jpeg',
            });
          }
          if (md.video_info?.duration_millis) {
            durationSec = Math.round(md.video_info.duration_millis / 1000);
          }
          const mp4s = (md.video_info?.variants || [])
            .filter((v) => v.content_type === 'video/mp4' && v.url)
            .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
          for (const [vi, mp4] of mp4s.slice(0, 3).entries()) {
            const kbps = mp4.bitrate ? `${Math.round(mp4.bitrate / 1000)} kbps` : 'MP4';
            addAssetIfAllowed(assets, seenUrls, {
              id: `x-vid-${idx}-${vi}`,
              label: `X Video MP4 (${kbps})`,
              kind: 'video',
              url: mp4.url!,
              filename: `x-${baseId}-${kbps.replace(/\s+/g, '')}.mp4`,
              mimeHint: 'video/mp4',
              quality: kbps,
            });
          }
        }
      }
    }

    if (assets.filter((a) => a.kind === 'video').length === 0) {
      limitations.push(
        'If this X post contains video and direct MP4 variants are restricted by X from cloud IPs, use the connected Local Engine (yt-dlp) or the copyable CLI commands below.'
      );
    }
  } else if (parsed.platform === 'instagram' || parsed.platform === 'facebook' || parsed.platform === 'reddit') {
    const og = await fetchOpenGraphHead(canonicalUrl, params.signal);
    if (og) {
      loginWallDetected = og.loginWall;
      if (og.tags['og:title']) title = og.tags['og:title'];
      if (og.tags['og:description']) postText = og.tags['og:description'];
      if (og.tags['og:image']) {
        thumbnailUrl = og.tags['og:image'];
        addAssetIfAllowed(assets, seenUrls, {
          id: `${parsed.platform}-og-image`,
          label: `${parsed.platformLabel} Preview Image`,
          kind: 'image',
          url: og.tags['og:image'],
          filename: `${parsed.platform}-${baseId}.jpg`,
          mimeHint: 'image/jpeg',
        });
      }
      if (og.tags['og:video'] || og.tags['og:video:secure_url']) {
        const videoUrl = og.tags['og:video:secure_url'] || og.tags['og:video'];
        addAssetIfAllowed(assets, seenUrls, {
          id: `${parsed.platform}-og-video`,
          label: `${parsed.platformLabel} Public Video Stream`,
          kind: 'video',
          url: videoUrl,
          filename: `${parsed.platform}-${baseId}.mp4`,
          mimeHint: 'video/mp4',
        });
      }
      metadataSource = loginWallDetected
        ? `${parsed.platformLabel} Public Head (Login wall detected — embed still available for public posts)`
        : `${parsed.platformLabel} Public OpenGraph Metadata`;
    } else {
      metadataSource = `${parsed.platformLabel} URL Parser (direct metadata blocked or timed out)`;
    }

    if (parsed.platform === 'instagram' || parsed.platform === 'facebook') {
      limitations.push(
        `${parsed.platformLabel} frequently restricts automated cloud metadata requests behind a login wall. Public posts often still render inside the official embed iframe; for full MP4 downloads, use Credentia Local Engine with yt-dlp (and optional local browser cookies if you own the session).`
      );
    } else {
      limitations.push(
        'Reddit blocks some datacenter IPs from JSON scraping. Use Credentia Local Engine with yt-dlp to download Reddit videos with merged audio.'
      );
    }
  }

  let thumbnailProxyUrl: string | null = null;
  if (thumbnailUrl) {
    try {
      const tu = new URL(thumbnailUrl);
      if (tu.protocol === 'https:' && isAllowedMediaCdnHost(tu.hostname)) {
        thumbnailProxyUrl = buildMediaProxyUrl(thumbnailUrl, 'preview', `${parsed.platform}-${baseId}-thumb.jpg`);
      }
    } catch {
      thumbnailProxyUrl = null;
    }
  }

  const videoStreamCount = assets.filter((a) => a.kind === 'video' || a.kind === 'audio').length;

  return {
    platform: parsed.platform,
    platformLabel: parsed.platformLabel,
    postType: parsed.postType,
    mediaId: parsed.mediaId || null,
    canonicalUrl,
    embedUrl: parsed.embedUrl || null,
    embedSupportsIframe: Boolean(parsed.embedSupportsIframe && parsed.embedUrl),
    title,
    authorName,
    authorUrl,
    postText,
    width,
    height,
    durationSec,
    thumbnailUrl,
    thumbnailProxyUrl,
    directAssets: assets,
    videoStreamCount,
    botGated,
    serverYtDlpAvailable,
    loginWallDetected,
    metadataSource,
    ytDlpCommands: buildYtDlpCommands(canonicalUrl),
    limitations,
    disclosures: [
      'Cost: $0 (no AI, no paid API keys required). Uses official oEmbed, public InnerTube/FxTwitter/Vimeo resolvers, and optional local yt-dlp.',
      'No open proxy: downloads are strictly allowlisted to known public media CDNs (googlevideo.com, ytimg.com, vimeocdn.com, twimg.com, cdninstagram.com, fbcdn.net, tiktokcdn.com, redd.it).',
      'Authorized public content only: never bypasses private accounts, paywalls, logins, or DRM.',
    ],
    executedVia: params.executionContext || 'stateless-proxy',
    checkedAt,
  };
}

export interface ProxiedMediaStream {
  response: Response;
  contentType: string;
  contentLength: number | null;
  contentRange: string | null;
  acceptRanges: string | null;
  status: number;
  filename: string;
}

/**
 * Strictly allowlisted CDN streaming proxy (zero open-proxy risk).
 * Every redirect hop is re-validated against ALLOWED_MEDIA_CDN hosts and public IP checks.
 * Supports HTTP Range forwarding for smooth inline <video>/<audio> seeking.
 */
export async function fetchAllowlistedMediaStream(params: {
  url: string;
  filename?: string;
  rangeHeader?: string;
  maxBytes?: number;
  signal?: AbortSignal;
}): Promise<ProxiedMediaStream> {
  let current = (params.url || '').trim();
  if (!current) throw createHttpError('Missing media URL.', 400);
  const maxBytes = params.maxBytes ?? MAX_MEDIA_PROXY_BYTES;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      throw createHttpError('Invalid media URL.', 400);
    }
    if (parsed.protocol !== 'https:') {
      throw createHttpError('Only HTTPS media CDN URLs are allowed.', 400);
    }
    if (parsed.username || parsed.password) {
      throw createHttpError('Credentials in media URLs are forbidden.', 400);
    }
    if (!isAllowedMediaCdnHost(parsed.hostname)) {
      throw createHttpError(
        `Media host "${parsed.hostname}" is not in Credentia's strict CDN allowlist.`,
        403
      );
    }
    await assertPublicHost(parsed.hostname);

    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (compatible; Credentia-Media-Proxy/2.0)',
    };
    if (params.rangeHeader && /^bytes=\d*-\d*$/i.test(params.rangeHeader.trim())) {
      headers.Range = params.rangeHeader.trim();
    }

    const res = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers,
      signal: mergeSignals(params.signal, 30_000),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      void res.body?.cancel().catch(() => {});
      if (!loc) throw createHttpError('Upstream redirect missing location.', 502);
      current = new URL(loc, parsed).toString();
      continue;
    }

    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      throw createHttpError(`Upstream media CDN returned HTTP ${res.status}.`, res.status === 404 ? 404 : 502);
    }

    const ct = (res.headers.get('content-type') || 'application/octet-stream').toLowerCase().split(';')[0].trim();
    if (!ct.startsWith('image/') && !ct.startsWith('video/') && !ct.startsWith('audio/')) {
      void res.body?.cancel().catch(() => {});
      throw createHttpError(`Blocked unexpected media content-type: ${ct}.`, 415);
    }

    const clHeader = res.headers.get('content-length');
    const contentLength = clHeader ? Number(clHeader) : null;
    if (contentLength && Number.isFinite(contentLength) && contentLength > maxBytes) {
      void res.body?.cancel().catch(() => {});
      throw createHttpError(
        `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB stateless proxy cap. Use Credentia Local Engine (yt-dlp) to download full-size HD media locally.`,
        413
      );
    }

    const fallbackExt = ct.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '') || 'bin';
    const pathNamePart = parsed.pathname.split('/').pop() || `media.${fallbackExt}`;
    const filename = sanitizeDownloadFilename(params.filename || pathNamePart, `media.${fallbackExt}`);

    return {
      response: res,
      contentType: ct,
      contentLength: contentLength && Number.isFinite(contentLength) ? contentLength : null,
      contentRange: res.headers.get('content-range'),
      acceptRanges: res.headers.get('accept-ranges'),
      status: res.status === 206 ? 206 : 200,
      filename,
    };
  }

  throw createHttpError('Too many upstream redirects.', 502);
}

/**
 * Safely executes system `yt-dlp` via `execFile` (`shell: false`) into an isolated temp directory.
 * Used by self-hosted Express `server.ts` (`POST /api/tools/social-media/download`).
 * Caller MUST call `cleanup()` after streaming the downloaded file.
 */
export async function runHostYtDlpDownload(params: {
  url: string;
  preset?: 'best-mp4' | '1080p' | '720p' | 'audio-mp3';
  formatId?: string;
}): Promise<{ filePath: string; filename: string; mimeType: string; sizeBytes: number; cleanup: () => void }> {
  const parsed = parseSocialMediaUrl(params.url);
  if (!parsed.valid || !parsed.canonicalUrl) {
    throw createHttpError(parsed.error || 'Enter a valid social media video or post URL.', 400);
  }
  const bin = findSystemYtDlp();
  if (!bin) {
    throw createHttpError(
      'yt-dlp is not installed on this server host. Install yt-dlp locally or connect Credentia Local Engine to run downloads directly.',
      503
    );
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentia-media-'));
  const cleanup = () => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  try {
    const baseSlug = sanitizeDownloadFilename(`${parsed.platform || 'media'}-${parsed.mediaId || Date.now()}`);
    const outTemplate = path.join(tmpDir, `${baseSlug}.%(ext)s`);
    const args: string[] = ['--no-playlist', '--no-warnings', '--restrict-filenames', '-o', outTemplate];

    if (params.preset === 'audio-mp3') {
      args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
    } else if (params.formatId && /^[A-Za-z0-9_.+-]{1,32}$/.test(params.formatId)) {
      args.push('-f', `${params.formatId}+bestaudio/best`, '--merge-output-format', 'mp4');
    } else if (params.preset === '1080p') {
      args.push('-f', 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b', '--merge-output-format', 'mp4');
    } else if (params.preset === '720p') {
      args.push('-f', 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b', '--merge-output-format', 'mp4');
    } else {
      args.push('-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b', '--merge-output-format', 'mp4');
    }
    args.push('--', parsed.canonicalUrl);

    await execFileAsync(bin, args, { timeout: 180_000, maxBuffer: 4 * 1024 * 1024, shell: false });

    const files = fs
      .readdirSync(tmpDir)
      .map((name) => {
        const full = path.join(tmpDir, name);
        return { name, full, stat: fs.statSync(full) };
      })
      .filter((f) => f.stat.isFile())
      .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);

    if (!files[0]) {
      throw createHttpError('yt-dlp finished without producing an output file.', 500);
    }

    const ext = path.extname(files[0].name).toLowerCase();
    const mimeType =
      ext === '.mp3' ? 'audio/mpeg' : ext === '.m4a' ? 'audio/mp4' : ext === '.webm' ? 'video/webm' : 'video/mp4';

    return {
      filePath: files[0].full,
      filename: sanitizeDownloadFilename(files[0].name),
      mimeType,
      sizeBytes: files[0].stat.size,
      cleanup,
    };
  } catch (err) {
    cleanup();
    const msg = err instanceof Error ? err.message : 'yt-dlp execution failed.';
    throw createHttpError(msg, (err as { status?: number })?.status || 502);
  }
}

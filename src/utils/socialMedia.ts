export type SocialPlatformId =
  | 'youtube'
  | 'instagram'
  | 'x'
  | 'facebook'
  | 'tiktok'
  | 'vimeo'
  | 'reddit';

export interface ParsedSocialMediaUrl {
  valid: boolean;
  error?: string;
  platform?: SocialPlatformId;
  platformLabel?: string;
  postType?: 'video' | 'reel' | 'short' | 'live' | 'post' | 'clip';
  mediaId?: string;
  authorHandle?: string;
  canonicalUrl?: string;
  embedUrl?: string | null;
  embedSupportsIframe?: boolean;
  fallbackThumbnails?: Array<{
    label: string;
    url: string;
    mimeHint: string;
  }>;
}

export interface SocialMediaAsset {
  id: string;
  label: string;
  kind: 'video' | 'audio' | 'image' | 'thumbnail';
  url: string;
  proxyPreviewUrl: string;
  proxyDownloadUrl: string;
  filename: string;
  mimeHint: string;
  quality?: string;
  formatId?: string;
  sizeBytes?: number;
  streamType?: 'muxed' | 'video-only' | 'audio-only' | 'image' | 'thumbnail';
  requiresLocalMerge?: boolean;
}

export interface YtDlpCommandPreset {
  id: string;
  label: string;
  description: string;
  command: string;
}

export interface SocialMediaInspectResult {
  platform: SocialPlatformId;
  platformLabel: string;
  postType: 'video' | 'reel' | 'short' | 'live' | 'post' | 'clip';
  mediaId: string | null;
  canonicalUrl: string;
  embedUrl: string | null;
  embedSupportsIframe: boolean;
  title: string | null;
  authorName: string | null;
  authorUrl: string | null;
  postText: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  thumbnailUrl: string | null;
  thumbnailProxyUrl: string | null;
  directAssets: SocialMediaAsset[];
  videoStreamCount?: number;
  botGated?: boolean;
  serverYtDlpAvailable?: boolean;
  loginWallDetected: boolean;
  metadataSource: string;
  ytDlpCommands: YtDlpCommandPreset[];
  limitations: string[];
  disclosures: string[];
  executedVia: 'stateless-proxy' | 'local-engine';
  checkedAt: string;
}

export const PLATFORM_LABELS: Record<SocialPlatformId, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  x: 'X (Twitter)',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  vimeo: 'Vimeo',
  reddit: 'Reddit',
};

export const ALLOWED_EMBED_HOSTS = new Set<string>([
  'www.youtube-nocookie.com',
  'player.vimeo.com',
  'www.instagram.com',
  'www.facebook.com',
  'www.tiktok.com',
  'platform.twitter.com',
]);

const ALLOWED_MEDIA_CDN_EXACT = new Set<string>([
  'i.ytimg.com',
  'img.youtube.com',
  'i.vimeocdn.com',
  'video.twimg.com',
  'pbs.twimg.com',
  'abs.twimg.com',
  'i.redd.it',
  'v.redd.it',
  'external-preview.redd.it',
  'preview.redd.it',
]);

const ALLOWED_MEDIA_CDN_SUFFIXES = [
  '.ytimg.com',
  '.googlevideo.com',
  '.ggpht.com',
  '.vimeocdn.com',
  '.twimg.com',
  '.cdninstagram.com',
  '.fbcdn.net',
  '.tiktokcdn.com',
  '.tiktokcdn-us.com',
  '.tiktokcdn-eu.com',
  '.ibytedtos.com',
  '.redd.it',
  '.redditmedia.com',
  '.akamaized.net',
];

export function isAllowedEmbedUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' && !u.username && !u.password && ALLOWED_EMBED_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isAllowedMediaCdnHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.local')) return false;
  if (ALLOWED_MEDIA_CDN_EXACT.has(host)) return true;
  return ALLOWED_MEDIA_CDN_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function sanitizeDownloadFilename(name: string, fallback = 'social-media-asset'): string {
  const cleaned = name
    .replace(/[/\\:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^\.+/, '')
    .slice(0, 96);
  return cleaned || fallback;
}

export function buildMediaProxyUrl(
  remoteUrl: string,
  action: 'preview' | 'download',
  filename?: string
): string {
  const qs = new URLSearchParams({ action, url: remoteUrl });
  if (filename) qs.set('filename', sanitizeDownloadFilename(filename));
  return `/api/tools/social-media?${qs.toString()}`;
}

function safeShellArg(url: string): string {
  return `"${url.replace(/(["\\$`])/g, '\\$1')}"`;
}

export function buildYtDlpCommands(canonicalUrl: string): YtDlpCommandPreset[] {
  const quoted = safeShellArg(canonicalUrl);
  return [
    {
      id: 'best-mp4',
      label: 'Best Quality MP4',
      description: 'Downloads highest-quality video + audio merged into MP4 (uses ffmpeg).',
      command: `yt-dlp -f "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o "%(uploader)s - %(title).80s [%(id)s].%(ext)s" ${quoted}`,
    },
    {
      id: 'hd-1080p',
      label: '1080p HD MP4',
      description: 'Caps resolution at 1080p for balanced size and quality.',
      command: `yt-dlp -f "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b" --merge-output-format mp4 ${quoted}`,
    },
    {
      id: 'audio-mp3',
      label: 'Audio Only (MP3)',
      description: 'Extracts the audio track as MP3 (requires ffmpeg).',
      command: `yt-dlp -x --audio-format mp3 --audio-quality 0 -o "%(title).80s [%(id)s].%(ext)s" ${quoted}`,
    },
    {
      id: 'archive-bundle',
      label: 'Archive Bundle (Video + Thumb + Subs + JSON)',
      description: 'Saves the video, cover image, English subtitles, and metadata JSON.',
      command: `yt-dlp -f "bv*+ba/b" --write-thumbnail --write-subs --write-auto-subs --sub-langs "en.*" --write-info-json ${quoted}`,
    },
  ];
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  copy: '©',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
}

/**
 * Pure, DOM-free HTML-to-plain-text extractor for official oEmbed snippets (e.g., X blockquote).
 * Never injects HTML into the browser DOM.
 */
export function stripHtmlToText(rawHtml: string): string {
  if (!rawHtml) return '';
  const withoutScripts = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(withoutScripts)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isSocialMediaUrl(rawInput: string): boolean {
  const parsed = parseSocialMediaUrl(rawInput);
  return parsed.valid;
}

export function parseSocialMediaUrl(rawInput: string): ParsedSocialMediaUrl {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Paste a public YouTube, Instagram, X (Twitter), Facebook, TikTok, Vimeo, or Reddit post/video URL.',
    };
  }

  // Reject non-HTTP(S) schemes before attempting URL normalization
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//.exec(trimmed);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return { valid: false, error: 'Only HTTP and HTTPS social media links are supported.' };
    }
  } else if (/^(javascript|data|file|vbscript|ftp|gopher):/i.test(trimmed)) {
    return { valid: false, error: 'Only HTTP and HTTPS social media links are supported.' };
  }

  const candidate = schemeMatch ? trimmed : `https://${trimmed}`;
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return { valid: false, error: 'Enter a valid URL (e.g., https://www.youtube.com/watch?v=...).' };
  }

  if (u.username || u.password) {
    return { valid: false, error: 'URLs with embedded credentials are not allowed.' };
  }

  const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '').replace(/^mobile\./, '');
  const pathParts = u.pathname.split('/').filter(Boolean);

  // --- YouTube ---
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    let videoId: string | null = null;
    let postType: ParsedSocialMediaUrl['postType'] = 'video';

    if (host === 'youtu.be' && pathParts[0]) {
      videoId = pathParts[0];
    } else if (pathParts[0] === 'watch') {
      videoId = u.searchParams.get('v');
    } else if (pathParts[0] === 'shorts' && pathParts[1]) {
      videoId = pathParts[1];
      postType = 'short';
    } else if (pathParts[0] === 'live' && pathParts[1]) {
      videoId = pathParts[1];
      postType = 'live';
    } else if ((pathParts[0] === 'embed' || pathParts[0] === 'v') && pathParts[1]) {
      videoId = pathParts[1];
    }

    if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      const canonicalUrl =
        postType === 'short'
          ? `https://www.youtube.com/shorts/${videoId}`
          : `https://www.youtube.com/watch?v=${videoId}`;
      return {
        valid: true,
        platform: 'youtube',
        platformLabel: PLATFORM_LABELS.youtube,
        postType,
        mediaId: videoId,
        canonicalUrl,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
        embedSupportsIframe: true,
        fallbackThumbnails: [
          { label: 'Max Resolution Thumbnail (1280×720)', url: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`, mimeHint: 'image/jpeg' },
          { label: 'Standard Thumbnail (640×480)', url: `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`, mimeHint: 'image/jpeg' },
          { label: 'High Quality Thumbnail (480×360)', url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, mimeHint: 'image/jpeg' },
        ],
      };
    }

    return { valid: false, error: 'Could not extract an 11-character YouTube video ID from that link.' };
  }

  // --- Instagram ---
  if (host === 'instagram.com' || host === 'instagr.am') {
    const kindSeg = pathParts[0]?.toLowerCase();
    // Handle /username/reel/CODE or /p/CODE or /reel/CODE or /reels/CODE or /tv/CODE
    let segType: string | null = null;
    let code: string | null = null;
    let handle: string | undefined;

    if ((kindSeg === 'p' || kindSeg === 'reel' || kindSeg === 'reels' || kindSeg === 'tv') && pathParts[1]) {
      segType = kindSeg === 'reels' ? 'reel' : kindSeg;
      code = pathParts[1];
    } else if (
      pathParts.length >= 3 &&
      (pathParts[1] === 'p' || pathParts[1] === 'reel' || pathParts[1] === 'reels' || pathParts[1] === 'tv')
    ) {
      handle = pathParts[0];
      segType = pathParts[1] === 'reels' ? 'reel' : pathParts[1];
      code = pathParts[2];
    }

    if (segType && code && /^[A-Za-z0-9_-]{5,32}$/.test(code)) {
      const normalizedSeg = segType === 'reel' ? 'reel' : segType === 'tv' ? 'tv' : 'p';
      return {
        valid: true,
        platform: 'instagram',
        platformLabel: PLATFORM_LABELS.instagram,
        postType: normalizedSeg === 'reel' ? 'reel' : 'post',
        mediaId: code,
        authorHandle: handle,
        canonicalUrl: `https://www.instagram.com/${normalizedSeg}/${code}/`,
        embedUrl: `https://www.instagram.com/${normalizedSeg}/${code}/embed/`,
        embedSupportsIframe: true,
      };
    }

    return {
      valid: false,
      error: 'Provide a public Instagram post, reel, or TV link (e.g., https://www.instagram.com/reel/CODE/).',
    };
  }

  // --- X / Twitter ---
  if (host === 'x.com' || host === 'twitter.com' || host === 'fxtwitter.com' || host === 'vxtwitter.com') {
    const statusIdx = pathParts.findIndex((p) => p.toLowerCase() === 'status');
    const tweetId = statusIdx >= 0 ? pathParts[statusIdx + 1] : null;
    const handle = statusIdx > 0 ? pathParts[statusIdx - 1] : 'i';
    if (tweetId && /^\d{5,24}$/.test(tweetId)) {
      const safeHandle = /^[A-Za-z0-9_]{1,32}$/.test(handle) ? handle : 'i';
      return {
        valid: true,
        platform: 'x',
        platformLabel: PLATFORM_LABELS.x,
        postType: 'post',
        mediaId: tweetId,
        authorHandle: safeHandle === 'i' ? undefined : safeHandle,
        canonicalUrl: `https://x.com/${safeHandle}/status/${tweetId}`,
        embedUrl: `https://platform.twitter.com/embed/Tweet.html?id=${tweetId}&dnt=true&theme=dark`,
        embedSupportsIframe: true,
      };
    }
    return {
      valid: false,
      error: 'Provide a public X / Twitter status URL (e.g., https://x.com/user/status/1234567890).',
    };
  }

  // --- Facebook ---
  if (host === 'facebook.com' || host === 'fb.watch' || host === 'web.facebook.com') {
    let postType: ParsedSocialMediaUrl['postType'] = 'video';
    let mediaId: string | undefined;
    const lowerPath = u.pathname.toLowerCase();

    if (host === 'fb.watch' && pathParts[0]) {
      mediaId = pathParts[0];
      postType = 'video';
    } else if (lowerPath.includes('/reel/') || lowerPath.startsWith('/share/r/')) {
      postType = 'reel';
      mediaId = pathParts[pathParts.length - 1];
    } else if (lowerPath === '/watch' || lowerPath === '/watch/') {
      mediaId = u.searchParams.get('v') || undefined;
      postType = 'video';
    } else if (lowerPath.includes('/videos/') || lowerPath.startsWith('/share/v/')) {
      postType = 'video';
      const vIdx = pathParts.findIndex((p) => p.toLowerCase() === 'videos');
      mediaId = vIdx >= 0 ? pathParts[vIdx + 1] : pathParts[pathParts.length - 1];
    } else if (lowerPath.includes('/posts/') || lowerPath === '/permalink.php' || lowerPath.startsWith('/share/p/')) {
      postType = 'post';
      mediaId = u.searchParams.get('story_fbid') || pathParts[pathParts.length - 1];
    } else if (pathParts.length === 0) {
      return { valid: false, error: 'Provide a specific Facebook video, reel, or post URL.' };
    } else {
      postType = 'post';
    }

    const canonicalUrl = `https://${host === 'fb.watch' ? 'fb.watch' : 'www.facebook.com'}${u.pathname}${u.search}`;
    const pluginPath = postType === 'post' ? 'post.php' : 'video.php';
    const embedUrl = `https://www.facebook.com/plugins/${pluginPath}?href=${encodeURIComponent(canonicalUrl)}&show_text=true&width=560`;

    return {
      valid: true,
      platform: 'facebook',
      platformLabel: PLATFORM_LABELS.facebook,
      postType,
      mediaId: mediaId && /^[A-Za-z0-9._-]{3,64}$/.test(mediaId) ? mediaId : undefined,
      canonicalUrl,
      embedUrl,
      embedSupportsIframe: true,
    };
  }

  // --- TikTok ---
  if (host === 'tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
      if (pathParts[0] && /^[A-Za-z0-9_-]{4,32}$/.test(pathParts[0])) {
        return {
          valid: true,
          platform: 'tiktok',
          platformLabel: PLATFORM_LABELS.tiktok,
          postType: 'video',
          mediaId: pathParts[0],
          canonicalUrl: `https://${host}/${pathParts[0]}`,
          embedUrl: null,
          embedSupportsIframe: false,
        };
      }
      return { valid: false, error: 'Invalid TikTok short URL.' };
    }
    const vIdx = pathParts.findIndex((p) => p.toLowerCase() === 'video' || p.toLowerCase() === 'v2');
    const vid = vIdx >= 0 ? pathParts[vIdx + 1] : null;
    const handle = pathParts[0]?.startsWith('@') ? pathParts[0].slice(1) : undefined;
    if (vid && /^\d{6,24}$/.test(vid)) {
      return {
        valid: true,
        platform: 'tiktok',
        platformLabel: PLATFORM_LABELS.tiktok,
        postType: 'video',
        mediaId: vid,
        authorHandle: handle,
        canonicalUrl: handle
          ? `https://www.tiktok.com/@${handle}/video/${vid}`
          : `https://www.tiktok.com/video/${vid}`,
        embedUrl: `https://www.tiktok.com/embed/v2/${vid}`,
        embedSupportsIframe: true,
      };
    }
    return {
      valid: false,
      error: 'Provide a public TikTok video link (e.g., https://www.tiktok.com/@user/video/1234567890).',
    };
  }

  // --- Vimeo ---
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const numericSeg = pathParts.find((p) => /^\d{5,15}$/.test(p));
    if (numericSeg) {
      return {
        valid: true,
        platform: 'vimeo',
        platformLabel: PLATFORM_LABELS.vimeo,
        postType: 'video',
        mediaId: numericSeg,
        canonicalUrl: `https://vimeo.com/${numericSeg}`,
        embedUrl: `https://player.vimeo.com/video/${numericSeg}`,
        embedSupportsIframe: true,
      };
    }
    return { valid: false, error: 'Provide a Vimeo video link with a numeric ID (e.g., https://vimeo.com/76979871).' };
  }

  // --- Reddit ---
  if (host === 'reddit.com' || host === 'old.reddit.com' || host === 'new.reddit.com') {
    const rIdx = pathParts.findIndex((p) => p.toLowerCase() === 'comments');
    const postId = rIdx >= 0 ? pathParts[rIdx + 1] : null;
    const sub = pathParts[0] === 'r' && pathParts[1] ? pathParts[1] : undefined;
    if (postId && /^[A-Za-z0-9]{4,12}$/.test(postId)) {
      return {
        valid: true,
        platform: 'reddit',
        platformLabel: PLATFORM_LABELS.reddit,
        postType: 'post',
        mediaId: postId,
        authorHandle: sub ? `r/${sub}` : undefined,
        canonicalUrl: `https://www.reddit.com${u.pathname}`,
        embedUrl: null,
        embedSupportsIframe: false,
      };
    }
    return { valid: false, error: 'Provide a public Reddit post URL (e.g., https://www.reddit.com/r/sub/comments/id/title/).' };
  }

  return {
    valid: false,
    error: 'Unsupported host. Supported platforms: YouTube, Instagram, X (Twitter), Facebook, TikTok, Vimeo, and Reddit.',
  };
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildSocialMediaCsv(result: SocialMediaInspectResult): string {
  const headers = ['Platform', 'Type', 'Title', 'Author', 'Canonical URL', 'Asset Label', 'Asset Kind', 'Quality', 'Direct URL'];
  const rows: string[][] = [];

  if (result.directAssets.length === 0) {
    rows.push([
      result.platformLabel,
      result.postType,
      result.title || '',
      result.authorName || '',
      result.canonicalUrl,
      'Canonical Post Link',
      'post',
      '',
      result.canonicalUrl,
    ]);
  } else {
    for (const a of result.directAssets) {
      rows.push([
        result.platformLabel,
        result.postType,
        result.title || '',
        result.authorName || '',
        result.canonicalUrl,
        a.label,
        a.kind,
        a.quality || '',
        a.url,
      ]);
    }
  }

  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
}

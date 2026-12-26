import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Download,
  ExternalLink,
  Link2,
  RefreshCw,
  Square,
  Terminal,
  Image as ImageIcon,
  Film,
  Music,
  CheckCircle2,
  ClipboardPaste,
} from 'lucide-react';
import { useEngine } from '../../context/EngineContext';
import { useFileDrop } from '../../context/FileDropContext';
import { engineMediaDownload, engineMediaInspect } from '../../utils/engineClient';
import type { EngineMediaInspectExtras } from '../../../engine/media';
import {
  buildSocialMediaCsv,
  isAllowedEmbedUrl,
  parseSocialMediaUrl,
  type SocialMediaInspectResult,
} from '../../utils/socialMedia';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  EmptyState,
  FieldLabel,
  InlineAlert,
  MetricTile,
  PanelCard,
  SegmentedControl,
  SkeletonBlock,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_LINKS = [
  { label: 'YouTube Video', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  { label: 'X / Twitter Post', url: 'https://x.com/vercel/status/1683920951807971329' },
  { label: 'Vimeo HD', url: 'https://vimeo.com/76979871' },
  { label: 'TikTok Clip', url: 'https://www.tiktok.com/@scout2015/video/6718335390845095173' },
];

function formatDuration(sec: number | null): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

export const SocialMediaTool: React.FC = () => {
  const { connected, engineUrl, token } = useEngine();
  const { consumeForTool } = useFileDrop();
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<SocialMediaInspectResult | null>(null);
  const [localYtDlp, setLocalYtDlp] = useState<EngineMediaInspectExtras | null>(null);
  const [activeTab, setActiveTab] = useState<'preview' | 'downloads' | 'cli'>('preview');
  const [dlBusyId, setDlBusyId] = useState<string | null>(null);
  const [dlStatus, setDlStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [inlinePreviewAsset, setInlinePreviewAsset] = useState<{ url: string; label: string; kind: 'video' | 'audio' } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('social-media-downloader');
    if (dropped?.text) {
      const cleaned = dropped.text.trim().split(/\s+/)[0];
      if (cleaned) {
        setUrlInput(cleaned);
        void runInspect(undefined, cleaned);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumeForTool]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const liveParse = parseSocialMediaUrl(urlInput);

  const runInspect = async (e?: React.FormEvent, overrideUrl?: string) => {
    e?.preventDefault();
    const target = (overrideUrl ?? urlInput).trim();
    if (!target || loading) return;

    const check = parseSocialMediaUrl(target);
    if (!check.valid) {
      setError(check.error || 'Enter a valid social media video or post URL.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setDlStatus(null);
    setLocalYtDlp(null);
    setInlinePreviewAsset(null);

    try {
      if (connected && token) {
        const res = await engineMediaInspect(engineUrl, token, target, controller.signal);
        setReport(res);
        setLocalYtDlp(res.localYtDlp || null);
      } else {
        const res = await fetch('/api/tools/social-media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: target }),
          signal: controller.signal,
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || `Failed to inspect URL (HTTP ${res.status}).`);
        }
        setReport(json as SocialMediaInspectResult);
      }
      setActiveTab('preview');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setError('Media lookup cancelled.');
        return;
      }
      setError((err as Error)?.message || 'Unable to inspect social media link.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrlInput(text.trim());
        setError(null);
      }
    } catch {
      setError('Clipboard read was blocked. Paste manually with Ctrl+V / Cmd+V.');
    }
  };

  const handleLocalEngineDownload = async (opts: { id: string; formatId?: string; audioOnly?: boolean }) => {
    if (!connected || !token || !report || dlBusyId) return;
    setDlBusyId(opts.id);
    setDlStatus(null);
    try {
      const res = await engineMediaDownload(engineUrl, token, {
        url: report.canonicalUrl,
        formatId: opts.formatId,
        audioOnly: opts.audioOnly,
      });
      setDlStatus({
        ok: true,
        message: `Saved ${res.filename} (${formatBytes(res.sizeBytes)}) to ${res.savedPath}`,
      });
    } catch (err) {
      setDlStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Local yt-dlp download failed.',
      });
    } finally {
      setDlBusyId(null);
    }
  };

  const handleSystemRunnerDownload = async (opts: { id: string; preset: 'best-mp4' | '1080p' | '720p' | 'audio-mp3'; formatId?: string }) => {
    if (!report || dlBusyId) return;
    setDlBusyId(opts.id);
    setDlStatus(null);
    try {
      const res = await fetch('/api/tools/social-media/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: report.canonicalUrl,
          preset: opts.preset,
          formatId: opts.formatId,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Server download failed (HTTP ${res.status}).`);
      }
      const cd = res.headers.get('content-disposition') || '';
      const fnMatch = /filename="([^"]+)"/.exec(cd);
      const filename = fnMatch ? fnMatch[1] : `${report.platform}-${report.mediaId || 'media'}.${opts.preset === 'audio-mp3' ? 'mp3' : 'mp4'}`;
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      setDlStatus({
        ok: true,
        message: `Downloaded ${filename} (${formatBytes(blob.size)}) via system yt-dlp runner.`,
      });
    } catch (err) {
      setDlStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'System yt-dlp download failed.',
      });
    } finally {
      setDlBusyId(null);
    }
  };

  const embedSafe = report && report.embedSupportsIframe && isAllowedEmbedUrl(report.embedUrl);
  const isVerticalEmbed = report?.platform === 'tiktok' || report?.postType === 'short' || report?.postType === 'reel';
  const streamAssets = report ? report.directAssets.filter((a) => a.kind === 'video' || a.kind === 'audio') : [];
  const imageAssets = report ? report.directAssets.filter((a) => a.kind === 'image' || a.kind === 'thumbnail') : [];
  const primaryMuxedVideo = streamAssets.find((a) => a.kind === 'video' && a.streamType === 'muxed') || streamAssets.find((a) => a.kind === 'video');

  return (
    <div className="space-y-6">
      <form onSubmit={runInspect} className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-8 space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldLabel htmlFor="social-media-url-input">
                Social Media Video or Post URL
              </FieldLabel>
              {urlInput.trim() && (
                <StatusBadge tone={liveParse.valid ? 'safe' : 'warn'}>
                  {liveParse.valid ? `${liveParse.platformLabel} · ${liveParse.postType}` : 'Unsupported URL'}
                </StatusBadge>
              )}
            </div>
            <div className="relative flex items-center">
              <Link2 aria-hidden="true" className="w-4 h-4 text-ink-muted absolute left-3 pointer-events-none" />
              <input
                id="social-media-url-input"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste YouTube, Instagram, X, Facebook, TikTok, Vimeo, or Reddit URL…"
                spellCheck={false}
                className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-12 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
              />
              <button
                type="button"
                onClick={handlePasteClipboard}
                title="Paste URL from clipboard"
                aria-label="Paste URL from clipboard"
                className="absolute right-1.5 inline-flex items-center justify-center rounded px-2 py-1.5 text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer min-h-[36px] min-w-[36px]"
              >
                <ClipboardPaste className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={loading || !urlInput.trim() || !liveParse.valid}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed text-on-accent font-semibold text-xs sm:text-sm px-4 py-2.5 transition-colors cursor-pointer min-h-[44px]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Loading…' : 'Render & Prepare'}</span>
            </button>
            {loading && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:bg-surface-hover text-xs font-semibold text-ink px-3.5 py-2.5 cursor-pointer min-h-[44px]"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface-inset p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">Try live:</span>
            {SAMPLE_LINKS.map((s) => (
              <button
                key={s.url}
                type="button"
                onClick={() => {
                  setUrlInput(s.url);
                  void runInspect(undefined, s.url);
                }}
                className="rounded border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink-2 hover:text-ink hover:border-strong transition-colors cursor-pointer min-h-[36px]"
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={connected ? 'safe' : 'info'}>
              {connected ? 'Via Local Engine (yt-dlp Ready)' : 'Via Stateless oEmbed + Proxy'}
            </StatusBadge>
            {report && (
              <>
                <DownloadButton
                  filename={`social-${report.platform}-${report.mediaId || 'post'}.csv`}
                  content={buildSocialMediaCsv(report)}
                  label="Export CSV"
                />
                <DownloadButton
                  filename={`social-${report.platform}-${report.mediaId || 'post'}.json`}
                  jsonData={report}
                  label="Export JSON"
                />
              </>
            )}
            <ClearAction
              disabled={!report && !error && !urlInput}
              onConfirmClear={() => {
                setUrlInput('');
                setReport(null);
                setLocalYtDlp(null);
                setError(null);
                setDlStatus(null);
              }}
            />
          </div>
        </div>
      </form>

      <InlineAlert tone="info" title="Supported Platforms, Cost &amp; Privacy Disclosure">
        Cost: $0 (no AI, no paid API keys, no accounts). Supports public links from <strong>YouTube</strong>, <strong>Instagram</strong>, <strong>X (Twitter)</strong>, <strong>Facebook</strong>, <strong>TikTok</strong>, <strong>Vimeo</strong>, and <strong>Reddit</strong>. Official sandboxed embeds render live posts safely; downloads are strictly allowlisted to public media CDNs (25 MB cap) with zero open-proxy risk. For full HD MP4/MP3 downloads, connect <strong>Credentia Local Engine</strong> with <code className="font-mono text-[11px] text-ink">yt-dlp</code> or copy the generated CLI commands. Respect creator rights and platform terms; private accounts, logins, and DRM are never bypassed.
      </InlineAlert>

      {error && (
        <InlineAlert tone="danger" title="Could Not Load Media">
          {error}
        </InlineAlert>
      )}

      {loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
            <SkeletonBlock className="h-20" />
          </div>
          <SkeletonBlock className="h-72" />
        </div>
      )}

      {!loading && !report && !error && (
        <EmptyState
          icon={<Play className="w-8 h-8" />}
          title="Paste any public social media video or post link"
          description="Renders live YouTube, Instagram, X, Facebook, TikTok, and Vimeo embeds alongside clean post text, direct HD thumbnail/media downloads, and ready-to-run yt-dlp presets for full video & MP3 extraction."
        />
      )}

      {!loading && report && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Platform"
              value={report.platformLabel}
              sublabel={`Type: ${report.postType}${report.mediaId ? ` · ID ${report.mediaId}` : ''}`}
              tone="accent"
            />
            <MetricTile
              label="Creator / Author"
              value={report.authorName || 'Public Post'}
              sublabel={report.metadataSource}
              tone="default"
            />
            <MetricTile
              label="Video & Audio Streams"
              value={`${streamAssets.length + (localYtDlp?.ytDlpFormats.length || 0)} ready`}
              sublabel={
                localYtDlp?.ytDlpInstalled
                  ? `${localYtDlp.ytDlpFormats.length} local yt-dlp + ${streamAssets.length} direct`
                  : streamAssets.length > 0
                  ? `${streamAssets.length} direct stream${streamAssets.length === 1 ? '' : 's'} + ${imageAssets.length} image${imageAssets.length === 1 ? '' : 's'}`
                  : report.botGated
                  ? 'Bot-gated on cloud IP · use yt-dlp'
                  : `${imageAssets.length} thumbnail${imageAssets.length === 1 ? '' : 's'} · yt-dlp ready`
              }
              tone={streamAssets.length > 0 || (localYtDlp?.ytDlpFormats.length || 0) > 0 ? 'safe' : 'warn'}
            />
            <MetricTile
              label="Duration / Size"
              value={formatDuration(report.durationSec)}
              sublabel={report.width && report.height ? `${report.width}×${report.height} embed` : 'Responsive live embed'}
              tone="default"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              ariaLabel="Social Media Sections"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: 'preview', label: 'Live Post & Video Player' },
                {
                  value: 'downloads',
                  label: `Streams & Downloads (${streamAssets.length + (localYtDlp?.ytDlpFormats.length || 0)})`,
                },
                { value: 'cli', label: 'yt-dlp Commands (MP4 / MP3)' },
              ]}
            />

            <div className="flex flex-wrap items-center gap-2">
              <CopyButton text={report.canonicalUrl} label="Copy Live URL" />
              <a
                href={report.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink transition-colors min-h-[36px]"
              >
                <span>Open Original</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {report.loginWallDetected && (
            <InlineAlert tone="warn" title="Platform Login Wall Detected">
              {report.platformLabel} restricted anonymous cloud metadata scraping for this post. If the post is public, the official embed iframe below may still render directly in your browser.
            </InlineAlert>
          )}
          {report.botGated && !connected && (
            <InlineAlert tone="warn" title="YouTube Bot-Check Blocked Direct Cloud Extraction">
              YouTube returned <code className="font-mono text-[11px]">LOGIN_REQUIRED</code> for this specific video from the cloud datacenter IP (other public videos extract directly). Connect <strong>Credentia Local Engine</strong> or run this app locally with <code className="font-mono text-[11px]">yt-dlp</code> so extraction runs from your own IP address.
            </InlineAlert>
          )}

          {activeTab === 'preview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 min-w-0">
                <PanelCard
                  title="Live Embedded Player / Post"
                  subtitle={embedSafe ? `Sandboxed official embed (${new URL(report.embedUrl!).hostname})` : 'No iframe embed exposed for this URL format'}
                >
                  {embedSafe ? (
                    <div
                      className={`relative w-full overflow-hidden rounded-md border border-hairline bg-surface-inset ${
                        isVerticalEmbed ? 'w-full max-w-[400px] mx-auto aspect-[9/16] min-h-[340px] sm:min-h-[520px]' : 'w-full aspect-video min-h-[190px] sm:min-h-[280px]'
                      }`}
                    >
                      <iframe
                        src={report.embedUrl!}
                        title={report.title || `${report.platformLabel} embedded post`}
                        className="h-full w-full border-0"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
                      />
                    </div>
                  ) : report.thumbnailProxyUrl ? (
                    <div className="space-y-3">
                      <img
                        src={report.thumbnailProxyUrl}
                        alt={report.title || `${report.platformLabel} preview`}
                        loading="lazy"
                        decoding="async"
                        className="w-full max-h-[420px] object-contain rounded-md border border-hairline bg-surface-inset"
                      />
                      <p className="text-xs text-ink-muted">
                        This platform/short link does not expose an inline iframe player; use the original link or download options.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-md border border-hairline bg-surface-inset p-6 text-center space-y-2">
                      <p className="text-sm font-medium text-ink">Preview unavailable in iframe</p>
                      <p className="text-xs text-ink-muted">
                        Open the live URL directly or use Credentia Local Engine with yt-dlp to inspect and archive this public post.
                      </p>
                    </div>
                  )}
                </PanelCard>
              </div>

              <div className="lg:col-span-5 min-w-0 space-y-4">
                <PanelCard
                  title={report.title || `${report.platformLabel} Post Details`}
                  subtitle={report.authorUrl || report.canonicalUrl}
                >
                  <div className="space-y-3 text-xs">
                    {report.thumbnailProxyUrl && embedSafe && (
                      <img
                        src={report.thumbnailProxyUrl}
                        alt={`${report.platformLabel} cover thumbnail`}
                        loading="lazy"
                        decoding="async"
                        className="w-full max-h-44 object-cover rounded-md border border-hairline bg-surface-inset"
                      />
                    )}
                    {report.postText && (
                      <div className="rounded-md border border-hairline bg-surface-inset p-3 text-xs text-ink-2 whitespace-pre-wrap break-words leading-relaxed">
                        {report.postText}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded border border-hairline bg-surface-inset p-2.5">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">Author</div>
                        <div className="mt-0.5 text-ink font-medium break-words">{report.authorName || '—'}</div>
                      </div>
                      <div className="rounded border border-hairline bg-surface-inset p-2.5">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">Post Type</div>
                        <div className="mt-0.5 text-ink font-medium capitalize">{report.postType}</div>
                      </div>
                    </div>
                    {(primaryMuxedVideo || report.directAssets.length > 0) && (
                      <div className="pt-1 flex flex-wrap gap-2">
                        {primaryMuxedVideo ? (
                          <a
                            href={primaryMuxedVideo.proxyDownloadUrl}
                            download={primaryMuxedVideo.filename}
                            className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-3.5 py-2 transition-colors min-h-[38px]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              Download Video {primaryMuxedVideo.quality ? `(${primaryMuxedVideo.quality.split('·')[0].trim()})` : 'MP4'}
                            </span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveTab('downloads')}
                            className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-3.5 py-2 transition-colors cursor-pointer min-h-[38px]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>View Download Options</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveTab('downloads')}
                          className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong text-xs font-medium text-ink px-3 py-2 cursor-pointer min-h-[38px]"
                        >
                          <span>All Streams ({streamAssets.length})</span>
                        </button>
                      </div>
                    )}
                  </div>
                </PanelCard>

                {report.limitations.length > 0 && (
                  <PanelCard title="Platform Notes" subtitle="Transparent extraction boundaries">
                    <ul className="space-y-2 text-xs text-ink-3 leading-relaxed list-disc pl-4">
                      {report.limitations.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </PanelCard>
                )}
              </div>
            </div>
          )}

          {activeTab === 'downloads' && (
            <div className="space-y-4">
              {dlStatus && (
                <InlineAlert tone={dlStatus.ok ? 'safe' : 'danger'} title={dlStatus.ok ? 'Saved Locally' : 'Download Failed'}>
                  {dlStatus.message}
                </InlineAlert>
              )}

              {connected && localYtDlp?.ytDlpInstalled && (
                <PanelCard
                  title="Local Engine HD Downloads (yt-dlp)"
                  subtitle={`Runs directly on your machine (${localYtDlp.ytDlpPath || 'yt-dlp'}) into ~/.credentia/downloads`}
                  actions={
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={Boolean(dlBusyId)}
                        onClick={() => handleLocalEngineDownload({ id: 'best-mp4' })}
                        className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent text-xs font-semibold px-3 py-2 cursor-pointer min-h-[38px]"
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span>{dlBusyId === 'best-mp4' ? 'Downloading…' : 'Best MP4'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(dlBusyId)}
                        onClick={() => handleLocalEngineDownload({ id: 'audio-mp3', audioOnly: true })}
                        className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong disabled:opacity-50 text-xs font-medium text-ink px-3 py-2 cursor-pointer min-h-[38px]"
                      >
                        <Music className="w-3.5 h-3.5" />
                        <span>{dlBusyId === 'audio-mp3' ? 'Extracting…' : 'Audio MP3'}</span>
                      </button>
                    </div>
                  }
                >
                  {localYtDlp.ytDlpFormats.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      {localYtDlp.ytDlpError || 'No selectable format list returned by yt-dlp for this URL.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-hairline">
                      {localYtDlp.ytDlpFormats.map((f) => (
                        <div key={f.formatId} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-mono font-semibold text-ink break-words">{f.label}</div>
                            <div className="text-[11px] text-ink-muted font-mono">
                              id:{f.formatId} · {f.kind} {f.fps ? `· ${f.fps}fps` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(dlBusyId)}
                            onClick={() => handleLocalEngineDownload({ id: f.formatId, formatId: f.formatId })}
                            className="inline-flex items-center gap-1.5 rounded border border-hairline bg-surface-inset hover:border-strong disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-ink cursor-pointer min-h-[36px]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{dlBusyId === f.formatId ? 'Saving…' : 'Save Locally'}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </PanelCard>
              )}

              {inlinePreviewAsset && (
                <PanelCard
                  title={`Playing: ${inlinePreviewAsset.label}`}
                  subtitle="Streamed via strict CDN-allowlisted HTTP Range proxy"
                  actions={
                    <button
                      type="button"
                      onClick={() => setInlinePreviewAsset(null)}
                      className="rounded border border-hairline bg-surface-inset hover:border-strong px-2.5 py-1 text-xs font-medium text-ink cursor-pointer min-h-[32px]"
                    >
                      Close Player
                    </button>
                  }
                >
                  {inlinePreviewAsset.kind === 'video' ? (
                    <video
                      key={inlinePreviewAsset.url}
                      src={inlinePreviewAsset.url}
                      controls
                      autoPlay
                      className="w-full max-h-[480px] rounded-md bg-black"
                    />
                  ) : (
                    <audio
                      key={inlinePreviewAsset.url}
                      src={inlinePreviewAsset.url}
                      controls
                      autoPlay
                      className="w-full"
                    />
                  )}
                </PanelCard>
              )}

              {report.serverYtDlpAvailable && !connected && (
                <PanelCard
                  title="System yt-dlp Runner (Merged HD MP4 / MP3)"
                  subtitle="Runs yt-dlp directly in our backend system code (shell: false, auto-cleaned temp file) and streams the file to your browser"
                >
                  <div className="flex flex-wrap gap-2">
                    {([
                      { id: 'sys-best', preset: 'best-mp4', label: 'Download Best MP4 (Video+Audio)' },
                      { id: 'sys-1080', preset: '1080p', label: '1080p HD MP4' },
                      { id: 'sys-720', preset: '720p', label: '720p MP4' },
                      { id: 'sys-mp3', preset: 'audio-mp3', label: 'Audio Only (MP3)' },
                    ] as const).map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        disabled={Boolean(dlBusyId)}
                        onClick={() => handleSystemRunnerDownload({ id: btn.id, preset: btn.preset })}
                        className={`inline-flex items-center gap-1.5 rounded-md text-xs font-semibold px-3.5 py-2 cursor-pointer disabled:opacity-50 min-h-[38px] ${
                          btn.id === 'sys-best'
                            ? 'bg-accent hover:bg-accent-hover text-on-accent'
                            : 'border border-hairline bg-surface hover:border-strong text-ink'
                        }`}
                      >
                        {btn.preset === 'audio-mp3' ? <Music className="w-3.5 h-3.5" /> : <Film className="w-3.5 h-3.5" />}
                        <span>{dlBusyId === btn.id ? 'Running yt-dlp…' : btn.label}</span>
                      </button>
                    ))}
                  </div>
                </PanelCard>
              )}

              <PanelCard
                title={`Real Video & Audio Streams (${streamAssets.length})`}
                subtitle="Directly extracted public streams — play inline or download via allowlisted Range proxy (up to 100 MB streaming on Node server)"
              >
                {streamAssets.length === 0 ? (
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {report.botGated
                      ? 'YouTube bot-checked this specific video on the cloud datacenter IP so direct stream URLs were withheld. Connect Credentia Local Engine or run Credentia locally with yt-dlp installed so the command executes in our system code from your IP.'
                      : `No direct video/audio streams were exposed anonymously by ${report.platformLabel} for this URL. Connect Credentia Local Engine or switch to the `}
                    {!report.botGated && (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveTab('cli')}
                          className="underline text-accent-ink cursor-pointer"
                        >
                          yt-dlp Commands tab
                        </button>
                        .
                      </>
                    )}
                  </p>
                ) : (
                  <div className="divide-y divide-hairline">
                    {streamAssets.map((asset) => (
                      <div key={asset.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="mt-0.5 text-accent-ink shrink-0">
                            {asset.kind === 'video' ? <Film className="w-4 h-4" /> : <Music className="w-4 h-4" />}
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs sm:text-sm font-semibold text-ink break-words">{asset.label}</span>
                              {asset.streamType === 'muxed' && <StatusBadge tone="safe">Video + Audio</StatusBadge>}
                              {asset.streamType === 'video-only' && <StatusBadge tone="warn">Video Only</StatusBadge>}
                              {asset.streamType === 'audio-only' && <StatusBadge tone="info">Audio Only</StatusBadge>}
                            </div>
                            <div className="font-mono text-[11px] text-ink-muted break-all">
                              {asset.filename} · {asset.mimeHint}
                              {asset.sizeBytes ? ` · ${formatBytes(asset.sizeBytes)}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {(asset.kind === 'video' || asset.kind === 'audio') && (
                            <button
                              type="button"
                              onClick={() =>
                                setInlinePreviewAsset({
                                  url: asset.proxyPreviewUrl,
                                  label: asset.label,
                                  kind: asset.kind === 'video' ? 'video' : 'audio',
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong text-xs font-medium text-ink px-3 py-2 transition-colors cursor-pointer min-h-[38px]"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>Play</span>
                            </button>
                          )}
                          <CopyButton text={asset.url} label="Copy URL" />
                          <a
                            href={asset.proxyDownloadUrl}
                            download={asset.filename}
                            className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-3.5 py-2 transition-colors min-h-[38px]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </PanelCard>

              {imageAssets.length > 0 && (
                <PanelCard
                  title={`Thumbnails & Cover Images (${imageAssets.length})`}
                  subtitle="Still cover images only — video/audio streams are listed separately above"
                >
                  <div className="divide-y divide-hairline">
                    {imageAssets.map((asset) => (
                      <div key={asset.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="mt-0.5 text-ink-muted shrink-0">
                            <ImageIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs sm:text-sm font-medium text-ink break-words">{asset.label}</div>
                            <div className="font-mono text-[11px] text-ink-muted break-all">
                              {asset.filename} · {asset.mimeHint} {asset.quality ? `· ${asset.quality}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <CopyButton text={asset.url} label="Copy URL" />
                          <a
                            href={asset.proxyDownloadUrl}
                            download={asset.filename}
                            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong text-xs font-medium text-ink px-3.5 py-2 transition-colors min-h-[38px]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download JPG</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </PanelCard>
              )}
            </div>
          )}

          {activeTab === 'cli' && (
            <PanelCard
              title="Ready-to-Run yt-dlp Commands"
              subtitle="Download full HD MP4, 1080p, audio-only MP3, or complete archive bundles directly on your computer"
              actions={<Terminal className="w-4 h-4 text-ink-muted" />}
            >
              <div className="space-y-3">
                {report.ytDlpCommands.map((cmd) => (
                  <div key={cmd.id} className="rounded-md border border-hairline bg-surface-inset p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs sm:text-sm font-semibold text-ink">{cmd.label}</div>
                        <p className="text-[11px] text-ink-muted">{cmd.description}</p>
                      </div>
                      <CopyButton text={cmd.command} label="Copy command" />
                    </div>
                    <pre className="overflow-x-auto rounded border border-hairline bg-surface p-2.5 font-mono text-[11px] text-ink-2 whitespace-pre-wrap break-all">
                      {cmd.command}
                    </pre>
                  </div>
                ))}
                <div className="rounded-md border border-hairline bg-surface-inset p-3 flex items-start gap-2.5 text-xs text-ink-2">
                  <CheckCircle2 className="w-4 h-4 text-safe shrink-0 mt-0.5" />
                  <span>
                    Install once via <code className="font-mono text-ink">brew install yt-dlp ffmpeg</code> (macOS),{' '}
                    <code className="font-mono text-ink">winget install yt-dlp.yt-dlp Gyan.FFmpeg</code> (Windows), or{' '}
                    <code className="font-mono text-ink">pipx install yt-dlp</code> (Linux/Python). Pair with{' '}
                    <a href="/arsenal/yt-dlp" className="underline text-accent-ink">Arsenal: yt-dlp</a>.
                  </span>
                </div>
              </div>
            </PanelCard>
          )}
        </div>
      )}
    </div>
  );
};

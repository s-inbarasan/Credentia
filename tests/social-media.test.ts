import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSocialMediaCsv,
  buildYtDlpCommands,
  isAllowedEmbedUrl,
  isAllowedMediaCdnHost,
  parseSocialMediaUrl,
  stripHtmlToText,
} from '../src/utils/socialMedia.ts';
import { detectPastedTextKind } from '../src/utils/fileDetect.ts';
import { fetchAllowlistedMediaStream, inspectSocialMediaUrl } from '../api/_socialMedia.ts';

describe('Social Media URL Parser & Allowlists', () => {
  it('parses YouTube watch, short, and youtu.be URLs into privacy-enhanced embeds & thumbnails', () => {
    const watch = parseSocialMediaUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(watch.valid, true);
    assert.equal(watch.platform, 'youtube');
    assert.equal(watch.mediaId, 'dQw4w9WgXcQ');
    assert.equal(watch.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
    assert.ok(watch.fallbackThumbnails && watch.fallbackThumbnails.length >= 3);

    const short = parseSocialMediaUrl('https://youtu.be/dQw4w9WgXcQ');
    assert.equal(short.valid, true);
    assert.equal(short.mediaId, 'dQw4w9WgXcQ');

    const ytShort = parseSocialMediaUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ');
    assert.equal(ytShort.valid, true);
    assert.equal(ytShort.postType, 'short');
  });

  it('parses Instagram reels/posts, X/Twitter status, Facebook, TikTok, Vimeo, and Reddit URLs', () => {
    const ig = parseSocialMediaUrl('https://www.instagram.com/reel/C8AbCdEf123/');
    assert.equal(ig.valid, true);
    assert.equal(ig.platform, 'instagram');
    assert.equal(ig.postType, 'reel');
    assert.equal(ig.embedUrl, 'https://www.instagram.com/reel/C8AbCdEf123/embed/');

    const x = parseSocialMediaUrl('https://x.com/vercel/status/1683920951807971329');
    assert.equal(x.valid, true);
    assert.equal(x.platform, 'x');
    assert.equal(x.mediaId, '1683920951807971329');
    assert.equal(x.authorHandle, 'vercel');

    const fb = parseSocialMediaUrl('https://www.facebook.com/watch/?v=1234567890123');
    assert.equal(fb.valid, true);
    assert.equal(fb.platform, 'facebook');
    assert.ok(fb.embedUrl?.startsWith('https://www.facebook.com/plugins/video.php?'));

    const tt = parseSocialMediaUrl('https://www.tiktok.com/@scout2015/video/6718335390845095173');
    assert.equal(tt.valid, true);
    assert.equal(tt.platform, 'tiktok');
    assert.equal(tt.embedUrl, 'https://www.tiktok.com/embed/v2/6718335390845095173');

    const vimeo = parseSocialMediaUrl('https://vimeo.com/76979871');
    assert.equal(vimeo.valid, true);
    assert.equal(vimeo.platform, 'vimeo');
    assert.equal(vimeo.embedUrl, 'https://player.vimeo.com/video/76979871');

    const reddit = parseSocialMediaUrl('https://www.reddit.com/r/opensource/comments/abc123/cool_project/');
    assert.equal(reddit.valid, true);
    assert.equal(reddit.platform, 'reddit');
  });

  it('rejects unsafe schemes, credentials, and unsupported hosts', () => {
    assert.equal(parseSocialMediaUrl('javascript:alert(1)').valid, false);
    assert.equal(parseSocialMediaUrl('file:///etc/passwd').valid, false);
    assert.equal(parseSocialMediaUrl('https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ').valid, false);
    assert.equal(parseSocialMediaUrl('https://evil.example.com/video/123').valid, false);
  });

  it('enforces strict embed & CDN host allowlists (zero open-proxy risk)', async () => {
    assert.equal(isAllowedEmbedUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), true);
    assert.equal(isAllowedEmbedUrl('https://evil.example.com/embed/1'), false);
    assert.equal(isAllowedMediaCdnHost('i.ytimg.com'), true);
    assert.equal(isAllowedMediaCdnHost('rr2---sn-ojnpo5-ci.googlevideo.com'), true);
    assert.equal(isAllowedMediaCdnHost('video.twimg.com'), true);
    assert.equal(isAllowedMediaCdnHost('169.254.169.254'), false);
    assert.equal(isAllowedMediaCdnHost('evil.example.com'), false);

    await assert.rejects(
      () => fetchAllowlistedMediaStream({ url: 'https://evil.example.com/file.mp4' }),
      /allowlist/i
    );
    await assert.rejects(
      () => fetchAllowlistedMediaStream({ url: 'http://127.0.0.1/secret.jpg' }),
      /HTTPS/i
    );
  });

  it('strips HTML safely to plain text, generates yt-dlp commands, and neutralizes CSV formulas', () => {
    const plain = stripHtmlToText('<blockquote class="twitter-tweet"><p>Hello &amp; <b>world</b><br>Line 2</p><script>alert(1)</script></blockquote>');
    assert.equal(plain.includes('<script>'), false);
    assert.equal(plain.includes('alert(1)'), false);
    assert.ok(plain.includes('Hello & world'));

    const cmds = buildYtDlpCommands('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(cmds.length, 4);
    assert.ok(cmds[0].command.includes('yt-dlp'));

    const csv = buildSocialMediaCsv({
      platform: 'youtube',
      platformLabel: 'YouTube',
      postType: 'video',
      mediaId: 'dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
      embedSupportsIframe: true,
      title: '=HYPERLINK("https://evil.com","click")',
      authorName: 'Test',
      authorUrl: null,
      postText: null,
      width: 1280,
      height: 720,
      durationSec: 212,
      thumbnailUrl: null,
      thumbnailProxyUrl: null,
      directAssets: [],
      loginWallDetected: false,
      metadataSource: 'unit-test',
      ytDlpCommands: cmds,
      limitations: [],
      disclosures: [],
      executedVia: 'stateless-proxy',
      checkedAt: new Date().toISOString(),
    });
    assert.ok(csv.includes(`"'=HYPERLINK`));
  });

  it('auto-detects pasted social media links in Universal File Drop', () => {
    const detected = detectPastedTextKind('https://www.instagram.com/reel/C8AbCdEf123/');
    assert.equal(detected.kind, 'social-media-url');
    assert.equal(detected.actions[0].toolId, 'social-media-downloader');
  });

  it('rejects invalid URLs in inspectSocialMediaUrl with HTTP 400', async () => {
    await assert.rejects(
      () => inspectSocialMediaUrl({ url: 'https://not-supported.example.org/foo' }),
      (err: unknown) => (err as { status?: number })?.status === 400
    );
  });
});

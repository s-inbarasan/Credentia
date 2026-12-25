# Credentia — SEO, Google, Bing & AI Discoverability Launch Guide

> Note: This guide describes the setup steps to complete after deploying `https://credentia-hq.vercel.app`. No external domain verification, sitemap submission, or IndexNow ping has been claimed or executed by the build.

## 1. Automated Files Generated on Every Build
Running `npm run build` (`prebuild` → `node scripts/generate-seo.mjs`, `vite build`, then `node scripts/prerender-home.mjs`) automatically generates and keeps in sync with `src/data/toolsRegistry.ts`, `src/data/arsenal*.ts`, and `mcp/compatibility-manifest.json`:
- `/robots.txt` — Allows public routes and `/.well-known/`, blocks `/api/` and error/offline paths, and declares `Agentmap: https://credentia-hq.vercel.app/.well-known/ard.json` + `Sitemap:`.
- `/sitemap.xml` — Canonical URLs for `/`, `/tools`, `/categories/*` (7), `/tools/*` (63), `/docs`, `/docs/getting-started`, `/docs/tools/*` (63), `/arsenal`, `/arsenal/*` (55 incl. `/arsenal/yt-dlp`, `/arsenal/osintgram`, and IP/Phone/Email Intel), `/engine`, `/integrations*` (22), and platform pages.
- `/llms.txt` — Concise machine-readable summary covering Web Tools, Security Arsenal (incl. yt-dlp, IP/Phone/Email Intel & Osintgram Base mode), Local Engine, MCP, and ARD.
- `/llms-full.txt` — Expanded factual catalog of all 63 web utilities, 55 Arsenal projects across 11 collections, Local Engine v1.1.0, and 62 MCP tools across 18 AI clients (including Antigravity).
- `/.well-known/ard.json` — Valid Agentic Resource Discovery (ARD v1) JSON manifest (`entries` using `urn:air:credentia-hq.vercel.app:...` identifiers and canonical URLs).
- `/.well-known/mcp-server-card.json` — Honest metadata card describing the local-only `credentia-mcp` server.
- `/manifest.webmanifest` — Web app identity, theme colors, and PWA icons.
- `dist/index.html` — Static prerendered semantic homepage HTML injected inside `<div id="root">...</div>` so search and LLM crawlers read real content before JS executes.

## 2. Google Search Console Setup
1. Open [Google Search Console](https://search.google.com/search-console).
2. Add property `https://credentia-hq.vercel.app` (URL-prefix) or verify the root domain via DNS TXT record.
   - Note: `index.html` retains existing Google site verification meta tags and `public/googlec427429792a951e4.html`.
3. Once verified, open **Sitemaps** and submit: `https://credentia-hq.vercel.app/sitemap.xml`.
4. Use **URL Inspection** to check `/`, `/tools`, `/arsenal`, `/arsenal/osintgram`, `/engine`, and representative `/tools/*` routes.
5. Monitor **Indexing → Pages**, **Core Web Vitals**, and **Search Results** queries weekly.

## 3. Microsoft Bing Webmaster Tools & Copilot Discovery
1. Open [Bing Webmaster Tools](https://www.bing.com/webmasters).
2. Import your verified property from Google Search Console (fastest) or verify via DNS TXT / XML file.
3. Submit `https://credentia-hq.vercel.app/sitemap.xml`.
4. Bing indexing also feeds Microsoft Copilot discovery automatically once pages are crawled and trusted.

## 4. IndexNow Integration (Optional, Key Stored Securely)
1. Generate a random 32-character hexadecimal key locally.
2. Add that exact key as the sole contents of `public/<YOUR_KEY>.txt` and deploy so `https://credentia-hq.vercel.app/<YOUR_KEY>.txt` returns HTTP `200`.
3. Store the key securely in your environment/CI secret manager as `INDEXNOW_KEY` (never commit secrets).
4. After major content updates, notify IndexNow-participating search engines:
   ```bash
   INDEXNOW_KEY=your-secret-key node scripts/indexnow-submit.mjs
   ```

## 5. Pre-Launch Checklist
- [ ] Verify `/favicon.svg`, `/favicon.ico`, `/apple-touch-icon.png`, `/icon-192.png`, `/icon-512.png`, and `/og-image.png` return HTTP `200` on production.
- [ ] Verify `/.well-known/ard.json` and `/.well-known/mcp-server-card.json` return HTTP `200` with `Content-Type: application/json; charset=utf-8` (never SPA HTML).
- [ ] Verify `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt`, and `/manifest.webmanifest` return HTTP `200`.
- [ ] Verify security response headers (`X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy` with `frame-ancestors 'self'`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Link: ... rel="ard"`).
- [ ] Verify direct page refresh works on nested routes (e.g. `/tools/json-formatter`, `/arsenal/osintgram`, `/engine`, `/integrations/clients/antigravity`).
- [ ] Confirm `/api/health` returns `200 OK` and private IPs still return `403`.
- [ ] Test System / Light / Dark switching and Universal File Drop on mobile (375px), tablet (768px), and desktop (1440px) screens.

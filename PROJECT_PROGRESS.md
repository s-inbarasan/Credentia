# Credentia — Project Progress & Audit Log

**Last updated:** December 19, 2026
**Status:** Phases 1–6 complete — Monochrome + Red design system (System/Light/Dark), original geometric brand identity, Architecture page removed, responsive Universal File Drop list & mobile/tablet tool layouts, full SEO/docs/AI-discoverability route architecture (**111 sitemap URLs**), safe static-asset service worker, and repository cleanup verified (**46 tools total**: 44 on-device + 2 stateless live-check proxies).

## Stage Checklist

### Phase 1 — Product Re-establishment & Security Hardening
- [x] **Stage 1 — Audit & Tracking**: Full repository inspection, initial 18-tool inventory, security and UX audit, dependency baseline (`npm audit --omit=dev`).
- [x] **Stage 2 — Backend & Security Hardening**: Shared validation module (`api/_security.ts`), hardened `server.ts` and Vercel handlers (`api/check-headers.ts`, `api/dns.ts`, `api/health.ts`, retired `api/openai.ts`), removed `GEMINI_API_KEY` client bundle injection in `vite.config.ts`, production headers in `vercel.json`, cleaned `index.html`.
- [x] **Stage 3 — Design System, Routing & Shared UI**: Precision Security Workbench palette & scrollbar in `src/index.css`, History API router (`src/utils/router.ts`), download/clipboard helpers (`src/utils/download.ts`), reusable primitives (`src/components/ui/WorkbenchUI.tsx`), error boundary (`src/components/ui/ErrorBoundary.tsx`), custom architectural SVG diagrams (`src/components/diagrams/ArchitectureDiagrams.tsx`).
- [x] **Stage 4 — Original 18 Tools Overhauled**: Upgraded every tool with consistent workbench UI, validation, honest execution labels, copy/export controls, error handling, and confirmation dialogs.
- [x] **Stage 5 — Pages, Registry, Shell & App Wiring**: Created `src/data/toolsRegistry.ts`, `src/components/layout/AppShell.tsx`, `HomePage`, `ToolsDirectoryPage`, `ToolWorkspacePage`, `ArchitecturePage`, `PrivacyPage`, `TermsPage`, `NotFoundPage` (404), `UnauthorizedPage` (403), and rewired `src/App.tsx`.
- [x] **Stage 6 — Live Express Smoke Test**: Verified health/headers, SSRF/protocol/credential blocking, live DoH and header checks, JSON 404, SPA fallback, and rate limiting.

### Phase 2 — Performance, Cleanup, Tests, Pinned Favorites & 4 New Tools
- [x] **Dead Code Removal**: Deleted unreferenced legacy files (`LandingPage.tsx`, `ThreeBackground.tsx`, `Logo.tsx`, `PrivacyPolicy.tsx`, `TermsOfService.tsx`, `SecuritySuite.tsx`, `moduleDialogues.ts`).
- [x] **Route Lazy-Loading & Chunk Cleanup**: Converted all 22 tool entries in `src/data/toolsRegistry.ts` to `React.lazy` with `Suspense` skeleton fallback in `ToolWorkspacePage.tsx`; removed empty `motion` manual chunk from `vite.config.ts`.
- [x] **Optional Local-Only Pinned Favorites**: Added `src/hooks/usePinnedTools.ts` (`credentia_pinned_tools_v1` in `localStorage`, tool IDs only, storage-event sync) with pin controls and filter on `ToolsDirectoryPage`, pin button on `ToolWorkspacePage`, and quick-launch strip on `HomePage`.
- [x] **4 New Offline Security Utilities (18 → 22 tools)**:
  - `cidr-calculator` (`src/utils/cidr.ts` + `src/components/tools/CidrCalculator.tsx`)
  - `csp-builder` (`src/utils/csp.ts` + `src/components/tools/CspBuilder.tsx`)
  - `sri-generator` (`src/utils/sri.ts` + `src/components/tools/SriGenerator.tsx`)
  - `cert-decoder` (`src/utils/x509.ts` + `src/components/tools/CertDecoder.tsx`)
- [x] **Keyboard & Screen-Reader Polish**: Added heading focus management on tool switch, `aria-current="page"` breadcrumbs, `aria-live="polite"` directory result count, `aria-pressed` / `aria-label` pin toggles, and `ConfirmDialog` focus trapping/restoration with `aria-describedby`.
- [x] **Automated Unit Tests**: Added `npm test` (`node --test tests/*.test.ts`) with `tests/security.test.ts` and `tests/tools.test.ts` (12 tests covering SSRF/URL/DNS/rate limits, CIDR, CSP, SRI, and real OpenSSL ECDSA X.509 certificate decoding).
- [x] **Documentation & Privacy Sync**: Updated `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `public/privacy.html`, `src/pages/LegalPages.tsx`, `src/pages/ArchitecturePage.tsx`, `ArchitectureDiagrams.tsx`, and `walkthrough.md`.

### Phase 4 — Universal File Drop & Everyday Utilities Ecosystem (34 → 46 tools)
- [x] **Universal File Drop ("Drop anything")**:
  - Added magic-byte, MIME/extension, and pasted-content classifier (`src/utils/fileDetect.ts`, 25 MB browser cap).
  - Added in-memory `FileDropContext` (`src/context/FileDropContext.tsx`) with zero server uploads and instant tool handoff.
  - Added `<UniversalFileDrop />` (`src/components/ui/UniversalFileDrop.tsx`) supporting drag-and-drop, multi-file browse, and global `Ctrl+V` / `Cmd+V` paste (embedded prominently on `HomePage` and in compact mode on `ToolsDirectoryPage`).
  - Wired `useFileDrop().consumeForTool(...)` handoff into both new tools and primary existing tools (`ExifAnalyzer`, `FileIntegrityVerifier`, `BinaryInspector`, `SteganographyLab`, `SriGenerator`, `SecretScanner`, `JWTInspector`, `CertDecoder`, `SshKeyInspector`, `HttpRequestLinter`, `EmailHeaderAnalyzer`, `IocExtractor`, `PhishingDetector`, `CodeScanner`, `CyberDecoder`, `HashLab`, `OauthPkceLab`, `LogAnalyzer`, `HeaderAnalyzer`).
- [x] **12 New Everyday On-Device Utilities (zero new npm dependencies)**:
  - **Files & Data**: `json-formatter`, `csv-converter`, `pdf-inspector`, `zip-inspector` (native `DecompressionStream` + zip-slip check)
  - **Images & Audio**: `image-converter` (resize/compress PNG/JPG/WebP), `svg-preview` (sanitized isolated `<img>` preview), `audio-inspector` (waveform + playback + WAV trim)
  - **Developer Tools**: `uuid-generator` (v4, v7, NanoID), `timestamp-converter` (epoch ↔ date + 5-field cron explainer)
  - **Text & Writing**: `word-counter`, `text-compare` (unified/side-by-side LCS diff), `case-formatter` (case conversion, slugify, sort, deduplicate)
- [x] **Plain-English Naming & 6 Intuitive Categories**: Reorganized `src/data/toolsRegistry.ts` into `file-tools`, `media-tools`, `text-tools`, `developer-tools`, `security-privacy`, and `web-threat`, rewriting headings and tool names in everyday language while preserving all existing tool `id`s and local pins.
- [x] **Automated Unit Tests**: Added `tests/everyday-tools.test.ts` covering file detection, JSON, CSV, PDF, minimal STORE ZIP + zip-slip detection, SVG sanitization, text stats/case/diff, and UUID/NanoID/time/cron helpers (**31/31 tests passing**).
- [x] **Docs & Privacy Sync**: Updated `README.md`, `ARCHITECTURE.md`, `ArchitectureDiagrams.tsx`, `src/pages/LegalPages.tsx`, `public/privacy.html`, and `AppShell.tsx`.

### Phase 5 — Monochrome + Red Design System & System/Light/Dark Theme Engine
- [x] **Zero-Flash Theme Boot & Tokens**: Added inline theme boot script in `index.html` reading `credentia_theme_v1` (default `system`), replaced the dark-blue palette in `src/index.css` with Tailwind v4 `@theme inline` semantic tokens for intentionally tuned Light (white/carbon/crimson) and Dark (obsidian/warm-white/signal-red) themes, unified `svg.lucide` stroke weight (`1.75`), and synced scrollbars, autofill, and native date pickers to the active theme.
- [x] **Theme Management & Switcher**: Added `src/context/ThemeContext.tsx` (live `prefers-color-scheme` listener, cross-tab `storage` sync, `meta[name=theme-color]` updates) and accessible `src/components/ui/ThemeToggle.tsx` (`System` / `Light` / `Dark`) in the desktop header, mobile drawer, and footer.
- [x] **Complete App & Static Asset Migration**: Migrated `App.tsx`, `AppShell.tsx`, `WorkbenchUI.tsx`, `ErrorBoundary.tsx`, all pages, `UniversalFileDrop.tsx`, `ExifAnalyzer.tsx`, all 45 tool components (~1,978 class replacements across 53 files), `AudioInspector` waveform canvas, `BinaryInspector` entropy bars, `SvgPreview` sample SVG, and `public/privacy.html` & `public/terms.html` (with `@media (prefers-color-scheme: dark)`). Replaced remaining `ShieldCheck`/`ShieldAlert` icon clichés and corrected white-on-red (`text-on-accent`) contrast on primary action buttons.

### Phase 6 — Brand Identity, SEO, Documentation, Responsive Polish & Launch Readiness
- [x] **Original Geometric Brand Logo & Assets**: Created scalable vector master emblems and wordmark lockups in `public/brand/` (chamfered monolith C + precision crimson directional core; no shields/locks/clipart), reusable theme-aware `src/components/brand/BrandLogo.tsx`, adaptive `public/favicon.svg`, `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, and `public/og-image.png` (1200×630).
- [x] **Removed Architecture Page & Upgraded Responsive Drop List**: Deleted `src/pages/ArchitecturePage.tsx` and `src/components/diagrams/ArchitectureDiagrams.tsx`, removed `/architecture` nav/route links (consolidated privacy/security guidance into `/security`), redesigned `UniversalFileDrop.tsx` detected-tool suggestions into a clean responsive list (`divide-y` mobile stack, 2-column grid on tablet/desktop), and fixed mobile/tablet layout hotspots (`CidrCalculator`, `ImageConverter`, `TextCompare`, `EmailAuthBuilder`, `TimestampConverter`, `SegmentedControl` horizontal scrolling, `ToolWorkspacePage` padding).
- [x] **SEO-Friendly Routes & Structured Data**: Expanded `src/utils/router.ts` and `src/App.tsx` with `/categories/:id`, `/docs`, `/docs/getting-started`, `/docs/tools/:id`, `/security`, `/about`, `/contact`, `/support`, `/changelog`, `/faq`, `/ai`, `/403`, `/404`, `/500`, and `/offline`. Added dynamic `src/utils/seo.ts` (unique title, description, canonical URL, Open Graph, Twitter/X cards, Schema.org JSON-LD `Organization`, `WebSite`, `SoftwareApplication`, `BreadcrumbList`).
- [x] **Automated AI & Search Discovery Generator**: Added `scripts/generate-seo.mjs` (wired to `prebuild`) generating `/robots.txt`, `/sitemap.xml` (**111 canonical URLs**), `/llms.txt`, `/llms-full.txt`, and `/manifest.webmanifest` directly from `src/data/toolsRegistry.ts`. Added env-driven `scripts/indexnow-submit.mjs` (`INDEXNOW_KEY` placeholder in `.env.example`) and `SEO_LAUNCH_GUIDE.md` (Google Search Console, Bing Webmaster Tools, Copilot, IndexNow).
- [x] **Footer, Branded Errors, Offline Mode & Repo Cleanup**: Upgraded `AppShell.tsx` footer with categories, docs, legal, `credentiasupport@gmail.com` contact, subtle `https://buymeacoffee.com/inbarasan` support link, live offline banner, floating `ScrollToTopButton` with circular scroll-progress indicator, and Back-to-top button (with tagline hidden on mobile). Added safe static-asset-only `public/sw.js` (registered in production via `src/main.tsx`, explicitly excluding `/api/*`) and externalized `/theme-init.js` for strict Vercel CSP.
- [x] **Full-Viewport Hero, Consistent Back Navigation & Clean Iconography**: Sized `HomePage.tsx` hero dynamically to fill the initial viewport (`min-h-[calc(100dvh-4rem)] flex items-center`) across mobile, tablet, and desktop; tightened mobile hero typography, 2-column CTA row, horizontal 3-column metrics strip, and `UniversalFileDrop.tsx` spacing so the hero and drop zone fit without bottom clipping; added reusable `BackButton` (`src/components/ui/WorkbenchUI.tsx` + `goBack` in `src/utils/router.ts`) across every directory, documentation, company, legal, and status page; removed repetitive boxed card icon pedestals and decorative filler icons across pages and dropzone.

## Bugs Caught & Fixed During Verification

1. **Node v22 Type-Only Imports (`server.ts`)**: Changed Express type imports to `import type` so `node server.ts` runs under native TypeScript stripping.
2. **Non-HTTP Scheme Handling (`api/_security.ts`)**: Added explicit URI scheme detection in `normalizeTargetUrl` so `ftp://example.com` returns `400` instead of `502` while preserving `host:port` like `example.com:443`.
3. **Generic Type Inference in `SegmentedControl` (`src/components/ui/WorkbenchUI.tsx`)**: Added `NoInfer<T>` to `options` and `onChange`.
4. **Relative Imports in `src/components/ExifAnalyzer.tsx`**: Corrected imports for `../utils/download` and `./ui/WorkbenchUI`.
5. **Discriminated Union Narrowing in `src/components/tools/RegexTester.tsx`**: Replaced `else` with `else if ('error' in data)`.
6. **Invalid `MetricTile` Tone in `src/components/tools/CidrCalculator.tsx`**: Changed `tone="info"` to `tone="accent"` on the IPv6 Prefix Scope tile.
7. **Vite Client Env Typing (`src/vite-env.d.ts`)**: Added `/// <reference types="vite/client" />` to resolve `ImportMeta.env` typing in `ErrorBoundary.tsx`.

## Verification Results

- `npm run lint` (`tsc --noEmit`): **PASS** (exit 0)
- `npm test` (`node --test tests/*.test.ts`): **PASS** (31/31 passing, 0 failed, 1436 ms)
- `npm run build` (`prebuild` SEO generator + `vite build`): **PASS** (exit 0, 8.62s; generated 6 categories, 46 tools, 111 sitemap URLs; `index-BFrUdV1J.css` 46.51 kB / 8.97 kB gzip; `index-mgMPYIaJ.js` 699.68 kB / 181.60 kB gzip)
- Secret scan on `dist/`, `src/`, `scripts/`: **PASS** (no secrets or keys found)
- Phase 1 live Express smoke test (`NODE_ENV=production node server.ts`):
  - `GET /api/health` → `200 OK` with security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `HSTS`, `CSP` with `worker-src 'self' blob:`, `Cache-Control: no-store`, no `X-Powered-By`)
  - `POST /api/check-headers` with `127.0.0.1`, `169.254.169.254`, `[::1]`, `2130706433`, `0x7f000001` → all `403`
  - `POST /api/check-headers` with `ftp://`, `file:///`, `gopher://`, `javascript:`, `user:pass@`, malformed JSON → all `400`
  - `POST /api/check-headers` with `example.com:443` → live `200 OK`
  - `GET /api/dns?name=localhost&type=A` → `403`; `type=INVALID` → `400`; `cloudflare.com TXT` → live `200 OK`
  - `GET /api/nonexistent` → `404` JSON; `GET /tools/header-analyzer` → SPA `200 OK`
  - Rate limit check (48 requests to `/api/dns`) → triggered 6 HTTP `429` responses

## Preserved Assets

- `public/googlec427429792a951e4.html` and `public/assets/logo.webp` were preserved untouched.

## Follow-Up Maintenance Items

1. **Transitive npm advisories**: Baseline `npm audit --omit=dev` flagged 19 advisories (2 low, 5 moderate, 8 high, 4 critical) in transitive dependencies (`vite <=6.4.5`, `ws`, `source-map-js`, `@fastify/busboy`, `@babel/core`). Evaluate upgrades carefully on a separate branch rather than running `npm audit fix --force`.
2. **Main chunk size**: `index-*.js` is 595.59 kB (160.00 kB gzip) and triggers Rollup's default 500 kB advisory; if desired later, split icon/UI or secondary pages further.
3. **Browser visual & screen-reader verification**: Because this cloud environment has no headless browser or screen reader, perform a quick manual pass across mobile (375px), tablet (768px), desktop (1440px), and large display (1920px+) viewports after deployment.

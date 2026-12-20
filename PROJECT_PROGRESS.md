# Credentia — Project Progress & Audit Log

**Last updated:** December 20, 2026
**Status:** Phases 1–14 complete; **Phase 14** smart image/asset caching, explicit image dimensions, zero-cookie & header audit, tablet/navigation polish, AI one-click setup prompts, and pre-deployment verification complete — **53 web tools** (**51** on-device, **2** stateless proxies), **52 MCP tools** (+ **6** browser-only), **18 client guides** (incl. Antigravity), **50 Arsenal projects across 10 collections** (incl. `osint-social` / **Osintgram Base mode**), **50 Engine adapters** (`v1.1.0`).

## Stage Checklist

### Phase 14 — Smart Image Caching, Zero-Cookie Audit & Final Deployment Verification
- [x] **Smart CDN, Server & Service Worker Caching**:
  - Updated `vercel.json` and `server.ts` with `Cache-Control: no-cache` for HTML shell, `public, max-age=31536000, immutable` for Vite content-hashed `/assets/*` bundles, and `public, max-age=86400, stale-while-revalidate=604800` for `/icons/*`, `/brand/*`, `/assets/logo.webp`, and root PWA/OG/favicon images.
  - Upgraded `public/sw.js` to `credentia-shell-v3` with cache-first ONLY for Vite-hashed `/assets/*` bundles, **stale-while-revalidate** for `/icons/*`, `/brand/*`, and shell images, and explicit bypass for `/api/*`, `/.well-known/*`, and `/engine*`.
- [x] **Image Dimensions & Zero-404 Asset Integrity**:
  - Added explicit numeric `width` & `height` attributes on `<img>` tags in `ArsenalLogo.tsx` and `ClientBrandMark.tsx` (both primary and secondary badges) alongside `loading="lazy"` and `decoding="async"`.
  - Fixed broken `/icons/arsenal/yara-x.png` reference in `src/data/homeHighlights.ts` to use bundled `/icons/arsenal/yara.svg` (`invertInDark: true`).
- [x] **Cookie & Privacy Verification**:
  - Verified zero `Set-Cookie`, zero `document.cookie` reads/writes, and zero credentialed requests (`withCredentials` / `credentials: 'include'`) across frontend, Express server, Vercel serverless APIs, and service worker. Only opt-in browser preferences (`credentia_theme_v1`, `credentia_pinned_tools_v1` in `localStorage`, and optional tab-only `sessionStorage` for Local Engine connection) exist.

### Phase 13 — Lighthouse & Agentic Web Optimization, ARD, Docs Sync & Responsive Polish
- [x] **P0 — Agentic Resource Discovery (`/.well-known/ard.json` + Server Card)**:
  - Updated `scripts/generate-seo.mjs` to emit `public/.well-known/ard.json` (5 valid ARD v1 entries using `urn:air:credentia-hq.vercel.app:...`, `displayName`, `type`, `representativeQueries`, and strictly one `url`), `public/.well-known/mcp-server-card.json`, and `Agentmap: https://credentia-hq.vercel.app/.well-known/ard.json` + `Allow: /.well-known/` in `public/robots.txt`.
  - Excluded `\.well-known/` from `vercel.json` SPA rewrites and configured explicit JSON `Content-Type`, CORS, `Cache-Control`, and `Link: <https://credentia-hq.vercel.app/.well-known/ard.json>; rel="ard"` headers across `vercel.json`, `server.ts` (`dotfiles: 'allow'` + JSON `404` handler on unknown `/.well-known/*`), and `<link rel="ard">` in `index.html`.
- [x] **P0 — HTTP Framing & Security Headers**:
  - Added `X-Frame-Options: SAMEORIGIN` and CSP `frame-ancestors 'self'` across `vercel.json`, `api/_security.ts`, and `server.ts` (preserving `connect-src 'self' http://127.0.0.1:47821 http://localhost:47821` without `upgrade-insecure-requests` so Local Engine loopback connectivity continues working from HTTPS).
- [x] **P1 — Build-Time Static Homepage Prerendering & Metadata Sync**:
  - Added `scripts/prerender-home.mjs` (wired into `npm run build`) injecting semantic homepage HTML (`header`, `nav`, `h1`, CTAs, stats, 6 categories, 12 featured tools, AI/MCP/ARD links, Security Arsenal & Osintgram Base mode summary, footer) into `<div id="root">...</div>` inside `dist/index.html` (**17,500 bytes**, **609 visible words before JS**).
  - Updated `index.html` meta/OG/Twitter/JSON-LD descriptions (`53` web tools / `51` on-device / `2` proxies / `52` MCP / `50` Arsenal incl. Osintgram).
- [x] **P1 — Route-Level Code Splitting & Bundle Reduction**:
  - Converted all non-home routes in `src/App.tsx` to `React.lazy()` + `Suspense`, lazy-loaded `QuickFindModal` in `src/components/layout/AppShell.tsx`, introduced lightweight `src/data/homeHighlights.ts` (detaching heavy `arsenalPartA/B.ts` & `mcpClients.ts` from `HomePage.tsx` and `seo.ts`), and refined `vite.config.ts` `manualChunks(id)`.
  - Initial entry chunk `index-*.js` dropped from **1,424.2 KiB raw / 260.1 KiB gzip** to **294.13 KiB raw / 71.86 KiB gzip** (**-79.3% raw / -72.4% gzip**), with React (`react-vendor`), `arsenal-data`, `mcp-clients-data`, `crypto`, and `exif` cleanly split.
- [x] **P2 — Font Trimming, Arsenal Cleanup, Fluid Mobile CSS & Docs Synchronization**:
  - Switched the sole `font-bold` (`src/components/brand/BrandLogo.tsx`) to `font-semibold` and trimmed unused `IBM Plex Sans:wght@700` from `index.html` while keeping `display=swap`, `preconnect`, and synchronous `/theme-init.js`.
  - Removed the bottom attribution/action block from `src/pages/arsenal/ArsenalDirectoryPage.tsx`, surfaced **Osintgram Base mode** prominently on `HomePage.tsx`, `llms.txt`, `llms-full.txt`, and `/docs`, and added fluid `clamp()` spacing/typography helpers + `env(safe-area-inset-*)` + `overflow-wrap: anywhere` in `src/index.css`.
  - Fixed Tablet Portrait (`768px–1023px`) & Tablet Landscape (`1024px–1279px`) navbars and hero viewports: moved desktop horizontal nav to `lg:flex` (`1024px+`) with 2-column portrait tablet drawer (`lg:hidden`), prevented `"Find tool..."` and brand subtitle wrapping/clipping, added orientation-aware `.hero-viewport` (`src/index.css`) with side-by-side `lg:grid-cols-12` Hero layout on horizontal tablets and natural portrait top-flow without dead vertical headroom.
  - Added single-click **"Copy AI Setup Prompt"** / **"Copy for AI"** (`src/utils/aiSetupPrompt.ts`) on every `/integrations/clients/:client` guide (`ClientGuidePage.tsx`), `IntegrationsHubPage.tsx` cards, and `McpOverviewPage.tsx`, bundling full config paths, non-destructive merge rules, CLI setup commands, verification steps, and troubleshooting so users can paste directly into an AI assistant for automated setup & verification.
  - Synchronized `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DEPLOYMENT.md`, `SEO_LAUNCH_GUIDE.md`, `public/privacy.html`, `public/terms.html`, `LegalPages.tsx`, `CompanyPages.tsx`, and `DocsPages.tsx` to current verified counts.
- [~] **Phase 13 Verification Status**:
  - **Verified locally**: `npm test` (`66/66` pass), `npm run mcp:sync -- --check`, `npm run engine:check`, `tsc --noEmit`, `vite build && node scripts/prerender-home.mjs`, ARD v1 schema validation, before/after bundle measurements, and live production `server.ts` HTTP header & route smoke tests.
  - **Container limitation**: Neither `lighthouse` CLI nor Chrome/Chromium is installed in this build container, so real Lighthouse audit scores must be run externally against the deployed `https://credentia-hq.vercel.app/` URL.

### Phase 12 — Zero-Configuration One-Command Local Engine (`v1.1.0`)
- [x] **Engine Hardening, Telemetry & Clean Lifecycle (`engine/`)**:
  - Added `generateEphemeralToken()` (256-bit in-memory Bearer token, never written to disk when `--ephemeral-token` / `CREDENTIA_ENGINE_EPHEMERAL=1`), `EngineRateLimiter` (120 req/min general + 15 bad-token/min brute-force lockout → HTTP `429` + `Retry-After`), and `--allowed-origin` / `DELETE` CORS support in `engine/security.ts`.
  - Bumped `ENGINE_VERSION` to `1.1.0` in `engine/platform.ts`, adding `computeMaxConcurrentRuns()` (`min(4, max(1, cpus - 1))`) and `collectResourceMetrics()` (CPU cores/model/loadavg, RAM total/free/used%, disk free/total via `fs.statfsSync`, RSS/heap, uptime, active/max concurrency).
  - Updated `engine/runner.ts` with `activeCount()`, `progressPct`, and `progressStage` tracking on `RunRecord` and SSE events.
  - Updated `engine/server.ts` with `GET /v1/resources`, authenticated `POST /v1/shutdown` (respecting `CREDENTIA_ENGINE_NO_EXIT=1` for safe testing), concurrency guard (`429`), `SIGHUP` handling, and clear foreground terminal banner displaying the loopback URL, Bearer token, resources, and `Ctrl+C` stop instructions.
- [x] **One-Command Bootstrap Scripts & Release Pipeline**:
  - Created `public/engine.ps1` (`irm https://credentia-hq.vercel.app/engine.ps1 | iex`): TLS 1.2+/1.3, host allowlist, standard-user `%LOCALAPPDATA%\Credentia\Engine` path (no admin/UAC), mandatory SHA-256 verification (deletes tampered file immediately), Authenticode inspection (`-RequireSignature` optional), honest fallback message when no release binary is published yet, and foreground `--ephemeral-token` execution.
  - Created `public/engine.sh` (planned POSIX launcher for Linux/macOS with matching HTTPS/SHA-256/no-sudo/ephemeral-token guarantees).
  - Created `public/engine-manifest.json` (schema v1, `status: "awaiting-release-build"`, all 5 platforms `published: false`, `url: null`, `sha256: null` — zero fabricated hashes or URLs).
  - Added Node.js 22 Single Executable Application (SEA) build script (`scripts/build-engine-sea.mjs`) and matrix release workflow (`.github/workflows/release-engine.yml` for Windows, Linux, macOS on `engine-v*` tags).
  - Updated `vercel.json` and `server.ts` to serve `/engine.ps1`, `/engine.sh`, and `/engine-manifest.json` with explicit `Content-Type` and `Cache-Control: no-cache` headers (excluded from SPA fallback rewrite).
- [x] **Browser-Native Web Worker Lab & Redesigned `/engine` UI**:
  - Added `src/workers/browserTools.worker.ts` and `src/utils/browserWorkerClient.ts` running off-main-thread `crypto.subtle` hashing (SHA-256/512/1), Shannon entropy classification, and static YARA rule linting with progress updates and real cancellation (`worker.terminate()`).
  - Built `src/components/engine/BrowserWorkerLab.tsx` and redesigned `src/pages/engine/EnginePage.tsx` around the one-command PowerShell hero, 5-step flow, live manifest release-status banner, Connect / Disconnect / Stop Engine controls, 5s-refreshing Live Resource Monitor, OS-dependent adapters table, Run History, and honest platform capability/limitation cards.
  - Extended `src/utils/engineClient.ts` and `src/context/EngineContext.tsx` with `engineGetResources()`, `engineShutdown()`, `resources`, `refreshResources()`, and `stopEngine()`.
- [~] **Phase 12 Verification Status (Strictly Honest)**:
  - **Verified locally**:
    - `tests/engine-zeroconfig.test.ts`: Ephemeral 256-bit tokens (no disk persistence), `EngineRateLimiter` + HTTP `429` + `Retry-After` (API limit & brute-force lockout), live `GET /v1/resources` metrics, authenticated `POST /v1/shutdown` (`401` unauth / `200` auth), SSE `progressPct`/`progressStage`, honest `engine-manifest.json`, bootstrap script security invariants, and `vercel.json` routing exclusions.
    - POSIX syntax check (`sh -n public/engine.sh`), `npm run engine:check`, full test suite, `tsc --noEmit`, and `vite build`.
  - **Not yet verified in this sandbox (requires CI / native Windows host)**:
    - Compiled standalone Windows `.exe`, Linux, and macOS SEA binaries (container lacks Go/Rust/MinGW; Node 22 SEA workflow `.github/workflows/release-engine.yml` must be run on `windows-latest`, `ubuntu-latest`, and `macos-latest` to populate verified release URLs & SHA-256 hashes in `public/engine-manifest.json`).
    - PowerShell runtime execution on Windows 10/11 and code-signing certificate / SmartScreen reputation.

### Phase 11 — Antigravity Replacement & Osintgram Base-Mode Integration (GPL-3.0)
- [x] **Replaced `Gemini CLI` with `Antigravity` (CLI & Desktop App)**:
  - Verified Google Antigravity MCP config paths (`~/.gemini/config/mcp_config.json`, workspace `.agents/mcp_config.json`, `/mcp` command).
  - Bundled official SVGs (`public/icons/integrations/antigravity-color.svg`, `antigravity.svg`) from `@lobehub/icons-static-svg` (MIT) and updated `ATTRIBUTION.md`.
  - Updated `src/data/mcpClients.ts`, `src/components/integrations/ClientBrandMark.tsx`, `mcp/capabilitySync.ts`, `scripts/mcp/setup.mjs`, `src/pages/HomePage.tsx`, `src/pages/integrations/McpOverviewPage.tsx`, `src/utils/seo.ts`, and `README.md`.
  - Regenerated MCP compatibility manifest (`npm run mcp:sync`) and SEO artifacts (`npm run seo`: `sitemap.xml`, `llms-full.txt`).
- [x] **Integrated Upstream `Datalux/Osintgram` v2.x (Base Mode Only) Under `OSINT & Social Media Intelligence`**:
  - Added 10th Arsenal collection `osint-social` (**OSINT & Social Media Intelligence**) in `src/data/arsenalTypes.ts`, added verified `osintgram` entry (GPL-3.0, © Giuseppe Criscione / Datalux, 16.2k stars, official avatar `public/icons/arsenal/osintgram.png`) in `src/data/arsenalPartB.ts`, and registered `osintgram` in `engine/adapters/catalog.ts` (1:1 parity: **50 tools / 50 adapters**).
  - Built `engine/osintgram_bridge.py` wrapping the unmodified upstream `src/osint_service.py`, `src/web/tools.py`, `src/web/cost.py`, `src/web/request_cache.py`, and `src/web/dossier.py` modules in **Base mode only** (zero Ollama/AI required, stdin JSON payloads, secret redaction, cooperative cancel-flag wired to `_CountingApiProxy.cancelled`, formula-injection-safe CSV export, and HTML-escaped standalone report export).
  - Built `engine/osintgram.ts` managing isolated Python 3.10+ virtual environments (`~/.credentia/osintgram/venv`), unmodified repo clone (`~/.credentia/osintgram/repo`), Base-mode-only pip packages (`hikerapi==1.8.1`, `instagrapi>=2.0`, `geopy>=2.0.0`, `httpx>=0.27`), local-only `0600` credential storage, SSE streaming, cancellation (`SIGTERM`/`SIGKILL` grace fallback), SQLite cache stats/clear, and dossier CRUD/diff.
  - Wired authenticated loopback `/v1/osintgram/*` routes in `engine/server.ts` (Bearer token + loopback + CORS + `authorizationConfirmed: true` enforcement).
  - Built `src/utils/osintgramClient.ts` and dedicated `src/components/arsenal/OsintgramWorkspace.tsx`, rendered inside `src/pages/arsenal/ArsenalDetailPage.tsx` for `/arsenal/osintgram` with runtime setup, HikerAPI vs `instagrapi` backend setup & risk/cost disclosures, all 29 searchable Base-mode commands with parameter inputs, upfront request/cost estimate, Run/Cancel, live progress stream, structured result tables, saved local dossiers, cache clear, and JSON/CSV/HTML downloads.
- [~] **Phase 11 Verification Status (Strictly Honest)**:
  - **Verified locally (executed against real upstream `Datalux/Osintgram` v2.x modules)**:
    - All **29** Base-mode commands introspected from upstream `src/web/tools.py` (3 target-free, 2 HikerAPI-only).
    - Real upstream `src/web/cost.py` request estimator (`total_low=4`, `total_high=6` for test profile/commands).
    - Local credential storage permissions (`0600`), token masking, and removal.
    - Real upstream SQLite `PersistentRequestCache` stats & clear.
    - JSON, formula-neutralized CSV (`'=CMD`), and XSS-escaped standalone HTML exports (with GPL-3.0 footer).
    - Loopback HTTP 401 auth enforcement and 403 block when `authorizationConfirmed !== true`.
    - Clean failure reporting when Base-mode Python packages (`hikerapi`, `geopy`) are not yet installed.
    - Full suite (`npm test`), `npm run mcp:sync -- --check`, `npm run engine:check`, `tsc --noEmit`, and `vite build`.
  - **Not yet verified in this sandbox (requires user machine / credentials)**:
    - Live HikerAPI / Instagram network queries (no user HikerAPI token or secondary Instagram account exists in this container).
    - Live pip installation of `hikerapi`/`instagrapi`/`geopy` inside a user-created `~/.credentia/osintgram/venv`.
    - Native Windows and macOS venv/script runs (verified on Linux x64 container only).

### Phase 10 — Credentia Local Engine & Executable Security Workstation
- [x] **Zero-Dependency Local Engine (`engine/`)**:
  - `engine/types.ts`, `engine/platform.ts` (dynamic OS/arch/container/WSL2/package-manager/runtime detection + honest iOS note), `engine/security.ts` (loopback-only `127.0.0.1:47821`, constant-time Bearer token auth, strict CORS allowlist, `realpathSync` workspace confinement, shell-metacharacter blocking, target-scope validation, secret redaction), `engine/installer.ts` (official GitHub release installer with mandatory SHA-256 checksum verification and zip-slip check), `engine/runner.ts` (`shell: false` always, bounded live output buffer, SSE emitter, timeout & `SIGTERM`/`SIGKILL` cancellation, atomic `history.json` persistence), and `engine/server.ts` (`--check`, `--port`, `--workspace`, `--data-dir`, `--print-token`).
  - Added `npm run engine` and `npm run engine:check` to `package.json`, included `engine` in `tsconfig.json`, and updated CSP `connect-src` in `vercel.json` and `api/_security.ts` to allow loopback `127.0.0.1:47821` / `localhost:47821` only.
- [x] **49 Typed Execution Adapters (1:1 Parity with Arsenal)**:
  - Deep featured adapters with structured output parsers: `syft` (CycloneDX/SPDX), `grype` (CVE severity breakdown), `semgrep` (`--metrics=off`, SARIF/JSON counts), `yara` & `yara-x` (rule check/scan), and `nuclei` (mandatory `authorizationConfirmed: true` + safe default flags + JSONL severity counts).
  - Typed adapters for remaining CLI/native/sensor tools across all 9 collections (`osquery`, `velociraptor`, `falco`, `tetragon`, `suricata`, `zeek`, `nmap`, `httpx`, `naabu`, `katana`, `ffuf`, `dalfox`, `mitmproxy`, `schemathesis`, `owasp-zap`, `wireshark`/`tshark`, `arkime`, `scapy`, `ghidra`, `radare2`, `cutter`, `jadx`, `imhex`, `opengrep`, `trivy`, `gitleaks`, `checkov`, `osv-scanner`, `trufflehog`, `subfinder`, `cosign`, `slsa-verifier`, `cdxgen`, `malcontent`, `prowler`, `scoutsuite`, `kube-bench`, `autopsy`, `volatility3`, `sleuthkit`).
  - Honest `external_server` entries (`opencti`, `bloodhound-ce`, `mitre-caldera`) — explicitly no auto-deployment of server stacks, C2 agents, or attack abilities.
- [x] **9 Requested Collections & 5 Newly Verified Projects**:
  - Re-organized `src/data/arsenalTypes.ts`, `arsenalPartA.ts`, and `arsenalPartB.ts` into: Network Security, Vulnerability Assessment, Threat Detection, Digital Forensics, Reverse Engineering, Malware Analysis, Identity Security, Cloud Security, and Developer Security.
  - Added verified repos + local GitHub org avatars (`public/icons/arsenal/ATTRIBUTION.md`) for `osquery`, `velociraptor`, `opencti`, `bloodhound-ce`, and `mitre-caldera`.
- [x] **Frontend Engine Integration**:
  - Built `src/utils/engineClient.ts` (fetch-based SSE reader keeping Bearer tokens in headers), `src/context/EngineContext.tsx`, `src/components/arsenal/EngineToolPanel.tsx`, and `/engine` (`src/pages/engine/EnginePage.tsx`) wired into `router.ts`, `App.tsx`, `AppShell.tsx`, `seo.ts`, and `scripts/generate-seo.mjs`.
  - Added live status pills (`Installed`, `Available`, `Missing Dep`, `Permission Req`, `Unsupported`, `External Server`) and status filter to `ArsenalDirectoryPage.tsx`, and embedded `EngineToolPanel` inside `ArsenalDetailPage.tsx`.
- [x] **Phase 10 Verification**:
  - `tests/engine.test.ts`: **9/9 passing** (constant-time auth, loopback/CORS, shell metacharacters, symlink escape blocking, secret redaction, SHA-256 checksum matching, 49/49 parity, real loopback HTTP/SSE/subprocess/history lifecycle using an isolated temporary test script inside `tests/`).
  - Full suite: **57/57 tests passing**, `npm run mcp:sync -- --check` OK (`1876f4b05072e67f`), `tsc --noEmit` exit 0, `vite build` succeeded.
  - Container reality check (`npm run engine:check`): Linux `x64` container detected `0` installed security binaries, `42` available, `4` missing Java dependency (`owasp-zap`, `autopsy`, `ghidra`, `jadx`), `3` `external_server`. No real external security tool scans were simulated or fabricated.

### Phase 9 — 2027 Open-Source Security Arsenal, 3 Research Tools, Codex Color Logo & Back Navigation
- [x] **Official Codex Color Logo & Integration Back Navigation**:
  - Bundled `public/icons/integrations/codex-color.svg` locally from `@lobehub/icons-static-svg` for `codex-cli` and `codex-ide`, preserving strict CSP, and removed old monochrome Codex SVGs.
  - Added consistent `BackButton` navigation across all integrations pages (`IntegrationsHubPage`, `McpOverviewPage`, `ClientGuidePage`, `IntegrationsTroubleshootingPage`, and `IntegrationsChangelogPage`).
- [x] **44 Verified Open-Source Security Projects (`src/data/arsenal*.ts`)**:
  - Live-verified GitHub repositories, licenses, primary languages, star counts, and December 2026 activity (zero AI-agent wrappers, zero archived repos).
  - Organized across 8 security workflows: Advanced Vulnerability Assessment (`Nuclei`, `OWASP ZAP`, `Nmap`, `httpx`, `Naabu`), Network Intelligence (`Wireshark`, `Zeek`, `Suricata`, `Arkime`, `Scapy`), Web & API Security (`Katana`, `ffuf`, `Dalfox`, `mitmproxy`, `Schemathesis`), Reverse Engineering (`Ghidra`, `radare2`, `Cutter`, `JADX`, `ImHex`), Code & Supply-Chain (`Semgrep`, `OpenGrep`, `Trivy`, `Gitleaks`, `Checkov`), Digital Forensics (`Autopsy`, `Volatility 3`, `YARA-X`, `YARA`, `The Sleuth Kit`), Cloud & Infra (`Prowler`, `ScoutSuite`, `kube-bench`, `Falco`, `Tetragon`), and Modern Security Research (`Syft`, `Grype`, `Cosign`, `OSV-Scanner`, `TruffleHog`, `Subfinder`, `SLSA Verifier`, `cdxgen`, `malcontent`).
  - Noted real upstream findings honestly (e.g., `Dalfox` rewritten in Rust, `ScoutSuite` last pushed `2025-09`).
- [x] **Security Arsenal UI, Authorized-Use Guard & Logos**:
  - Built `/arsenal` (`ArsenalDirectoryPage.tsx`) with workflow tabs, search, runtime/platform filters, `2027 Emerging` filter, and 3-way side-by-side comparison table.
  - Built `/arsenal/:slug` (`ArsenalDetailPage.tsx`) with verified install/config/usage snippets, prerequisites, limitations, honest external-runtime badges, paired in-browser tool links, and an **Authorized-Use Safe Command Builder** requiring explicit target scope (shell-metacharacter blocked) + authorization confirmation before unlocking active commands.
  - Bundled **42 verified project logos** locally in `public/icons/arsenal/` with `ATTRIBUTION.md` and `ArsenalLogo.tsx` light/dark support and monogram error fallback.
- [x] **3 New On-Device & MCP Security Research Utilities (50 → 53 Web, 49 → 52 MCP)**:
  - `sbom-analyzer` / `security.sbom_analyze`: CycloneDX & SPDX JSON SBOM analyzer with hash completeness, ecosystem breakdown, copyleft flags, and formula-safe CSV/JSON export.
  - `sarif-viewer` / `security.sarif_parse`: Multi-run OASIS SARIF v2.1.0 viewer for Semgrep, OpenGrep, Trivy, Gitleaks, Checkov, Grype, OSV-Scanner, and CodeQL reports.
  - `yara-linter` / `security.yara_lint`: Static structural linter for YARA / YARA-X rules (brace balance, duplicates, unused strings, short literals, greedy regex warnings).
  - Added `tests/security-2027.test.ts`, synced `mcp/compatibility-manifest.json`, expanded `sitemap.xml` / SEO metadata / `AppShell` nav & footer / `HomePage` showcase, and preserved Vercel strict CSP deployment readiness (`https://credentia-hq.vercel.app`).

### Phase 8 — Universal AI Agent & MCP Integration Hub
- [x] **Central Zero-Dependency MCP Server (`mcp/`)**:
  - Added `protocol.ts`, `workspace.ts`, `types.ts`, `tools/security.ts` (19 tools incl. `email_header_analyze` & `keypair_generate`), `tools/filesAndDocs.ts` (11 tools), `tools/devNetWorkspace.ts` (19 tools), `registry.ts`, `resources.ts`, `capabilitySync.ts`, and `server.ts`.
  - Default STDIO transport (zero listening port) + opt-in authenticated Streamable HTTP (`127.0.0.1`, `CREDENTIA_MCP_TOKEN` Bearer auth, strict Origin check).
  - Strict workspace `realpathSync` containment, symlink-escape blocking, read/write separation (`--allow-writes` + `confirmed: true` + timestamped backup), SSRF hardening (`api/_security.ts`, `--no-network`), stderr secret redaction, timeouts/cancellation, and graceful shutdown.
  - 100% web tool coverage accounted for (`49` MCP tools + `6` honestly marked browser-only web tools, `0` unmapped).
- [x] **Automatic Compatibility Sync & Setup Scripts**:
  - `scripts/mcp/sync-capabilities.mjs` generates `mcp/compatibility-manifest.json` and browser-safe `src/data/mcpManifest.generated.json` with SHA-256 schema hashing and drift detection (`npm run mcp:sync -- --check`).
  - `scripts/mcp/setup.mjs`, `scripts/mcp/install.ps1`, and `scripts/mcp/install.sh` provide safe merge-preserving config updates, JSON validation, timestamped backups, `--dry-run`, and `--uninstall`.
- [x] **AI Integrations Hub UI & Docs**:
  - Added routes `/integrations`, `/integrations/mcp`, `/integrations/clients/:client` (18 verified client guides across OpenAI, Anthropic, coding agents, and local LLM apps), `/integrations/troubleshooting`, and `/integrations/changelog`.
  - Added homepage AI Integrations showcase, navigation/footer links, dynamic SEO counts, updated `Privacy`/`Terms`/`Security`/`FAQ`/`Changelog`/`AiInfo`, `README.md`, `ARCHITECTURE.md`, and `SECURITY.md`.
  - Added `tests/mcp.test.ts` (**6/6 new MCP integration tests passing; 44/44 total**).
  - Verified `npm run lint` (includes `mcp/`), `npm run mcp:sync -- --check`, `npm test` (44/44 pass), and `npm run build` (141 sitemap URLs, 8.34s).
- [x] **Official Brand Icons & External Application Logos**:
  - Replaced placeholder geometric glyphs in `ClientBrandMark.tsx` with **21 verified local SVG logos** in `public/icons/integrations/` sourced primarily from `homarr-labs/dashboard-icons` (Apache-2.0), plus `@lobehub/icons-static-svg` (MIT), `simple-icons` (CC0), and official `continuedev/continue` repo assets for tools absent from Dashboard Icons.
  - Preserved strict CSP (`img-src 'self' data: blob:;`), original proportions (`object-contain`), light/dark theme switching via `ThemeContext.resolvedTheme`, paired VS Code + GitHub Copilot corner badge, monogram error fallback, and compact logos in the compatibility matrix table and MCP Overview diagram.
  - Added `public/icons/integrations/ATTRIBUTION.md` and licensing/trademark attribution in `IntegrationsHubPage.tsx`.

### Phase 7 — Quick Find Command Palette, 4 Advanced Tools (46 → 50), Technical Terms & Direct Sharing
- [x] **Quick Find Command Palette Modal (`QuickFindModal.tsx`)**:
  - Replaced abrupt redirect on header search button with interactive spotlight modal.
  - Added global keyboard shortcut (`/` and `Cmd+K` / `Ctrl+K`) with automatic input-element guard.
  - Added mobile/tablet search trigger in header actions and mobile drawer search button.
  - Live fuzzy matching across friendly name, technical term, short name, category, description, standards, and tags with keyboard navigation (Up/Down/Enter/Escape) and direct deep-link copy button.
- [x] **4 Advanced On-Device Utilities (46 → 50 tools)**:
  - `wireguard-config`: WireGuard Config & Curve25519 Keypair Builder (`src/utils/wireguard.ts`, `src/components/tools/WireguardConfig.tsx`, RFC 7748/7539).
  - `jwt-signer`: JWT Builder, Signer & Token Playground (`src/utils/jwtSigner.ts`, `src/components/tools/JwtSigner.tsx`, RFC 7519 HMAC-SHA256/384/512 and `none` alg testing).
  - `dnssec-analyzer`: DNSSEC Key Tag & DS Record Calculator (`src/utils/dnssec.ts`, `src/components/tools/DnssecAnalyzer.tsx`, RFC 4034/4035 Key Tag checksum & SHA-1/SHA-256 digests).
  - `kdf-lab`: PBKDF2 Key Derivation & Cryptographic Hasher Lab (`src/utils/kdfLab.ts`, `src/components/tools/KdfLab.tsx`, RFC 8018 with real-time performance benchmarking).
  - Added unit test suite `tests/new-tools.test.ts` (**7/7 tests passing; total suite 38/38 passing**).
- [x] **Technical Terms on Every Card**:
  - Added `technicalTerm: string` property to `ToolDefinition` across all 50 tools in `src/data/toolsRegistry.ts`.
  - Prominently styled technical term badges on tool cards in `ToolsDirectoryPage.tsx`, `HomePage.tsx`, `ToolWorkspacePage.tsx`, and `DocsPages.tsx`.
  - Updated search filters in directory, docs, and quick find to index technical terms.
- [x] **Direct Tool Sharing & Deep Links**:
  - Direct URL sharing on every card via `navigator.share` (on mobile) with clipboard fallback and toast feedback.
  - Prominent "Share" button in `ToolWorkspacePage.tsx` header for single-click sharing of `/tools/:id`.
  - Updated `scripts/generate-seo.mjs` extracting `technicalTerm` into `llms-full.txt` and expanding sitemap to **119 canonical URLs**.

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

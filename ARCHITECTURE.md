# Architecture

Credentia is built with **React 19**, **TypeScript**, **Vite 6**, **Tailwind CSS v4**, and a minimal **Express / Vercel serverless** proxy layer.

## Execution Boundaries

### 1. Client-Side Browser Sandbox (51 Web Tools + Web Worker Lab + Universal File Drop)
All file, media, text, developer, cryptographic, forensic, and heuristic tools run directly inside browser RAM using standard web platform APIs (`crypto.subtle`, `crypto.getRandomValues`, `Canvas`, `AudioContext`, `DecompressionStream`, `FileReader`, `Worker`). Dropped files and pasted snippets are classified locally by `FileDropContext` and handed off in memory to matching tools without ever uploading. Non-home routes and every tool workspace load via `React.lazy` and `Suspense` so heavy libraries (`zxcvbn`, `exifr`, catalog data chunks) load only when navigated to. Dedicated `src/workers/browserTools.worker.ts` runs off-main-thread hashing, entropy analysis, and static YARA linting with cancellation. Optional pinned favorites store only tool IDs in browser `localStorage` (`credentia_pinned_tools_v1`).

### 2. Stateless Edge Proxies (2 Tools)
Browsers restrict cross-origin HTTP header reads and raw DNS queries. Credentia provides two stateless routes sharing validation logic in `api/_security.ts`:

- `POST /api/check-headers` — Validates URL scheme/credentials, blocks private/loopback/metadata IPv4 & IPv6 literals and alternate encodings (octal/hex/integer), performs DNS resolution checks before connecting, executes manual redirect validation (up to 5 hops), discards response bodies, and returns normalized status/headers.
- `GET /api/dns` — Validates RFC 1035 domain syntax, blocks private hostnames, enforces a 12-type DNS record allowlist, and queries Cloudflare DNS-over-HTTPS (`cloudflare-dns.com`).
- `GET /api/health` — Returns stateless process liveness JSON.
- `api/openai.ts` — Retired unused endpoint returning `410 Gone`.

### 3. Optional Credentia Local Engine (`engine/`, `v1.1.0` — 50 Adapters + Osintgram Base Mode)
An optional local execution server bound strictly to loopback `127.0.0.1:47821` with Bearer token auth (supporting in-memory 256-bit ephemeral tokens via `--ephemeral-token`), strict CORS origin validation, rate limiting (`EngineRateLimiter`), live CPU/RAM/disk telemetry (`GET /v1/resources`), authenticated shutdown (`POST /v1/shutdown`), and `shell: false` process execution. It connects all **50 Security Arsenal projects across 10 collections**, including **Datalux/Osintgram** (GPL-3.0, Base mode only with zero Ollama/AI required) running in an isolated Python 3.10+ virtual environment (`~/.credentia/osintgram/venv`) with `0600` local credential storage.

### 4. Optional Local MCP Server (`credentia-mcp`, 52 Tools Across 8 Namespaces)
A zero-dependency Node.js 22+ JSON-RPC 2.0 server (`mcp/server.ts`) independent of website hosting and requiring no database. It reuses `src/utils/*` engines and `api/_security.ts` SSRF guards directly, enforces workspace containment (`mcp/workspace.ts`), emits docs/manifest resources (`mcp/resources.ts`), and tracks SHA-256 schema fingerprints (`mcp/capabilitySync.ts` -> `mcp/compatibility-manifest.json` + `src/data/mcpManifest.generated.json`).

- **Default Transport**: STDIO pipes (zero listening port)
- **Opt-In Transport**: Streamable HTTP (`--transport http`, bound `127.0.0.1`, Bearer `CREDENTIA_MCP_TOKEN`, strict Origin validation)
- **Browser-Only Boundary**: 6 web utilities requiring Canvas, Web Audio, or live Navigator APIs remain explicitly browser-only.

## Client-Side Routing, Build Prerendering & Discovery

`src/utils/router.ts` implements lightweight History API routing, while `scripts/generate-seo.mjs` and `scripts/prerender-home.mjs` generate discovery artifacts and static initial HTML in `dist/index.html`:

- `/` — Editorial overview featuring the Universal File Drop hero, optional pinned strip, 6 plain-English categories, featured tools, AI Integrations section, Security Arsenal & Osintgram Base mode highlight, and privacy summary (prerendered into `dist/index.html`)
- `/tools`, `/categories/:id`, `/tools/:toolId` — Directory and dedicated lazy-loaded workspaces for all 53 utilities
- `/arsenal` & `/arsenal/:slug` — 50 verified open-source security projects across 10 collections (including `/arsenal/osintgram` dedicated Base-mode workspace)
- `/engine` — Zero-configuration Local Engine console, one-command launchers, live telemetry, and Web Worker Lab
- `/integrations`, `/integrations/mcp`, `/integrations/clients/:client`, `/integrations/troubleshooting`, `/integrations/changelog` — AI Integrations Hub covering 18 clients (including Antigravity CLI & Desktop)
- `/security`, `/privacy`, `/terms`, `/docs`, `/docs/getting-started`, `/docs/tools/:id`, `/about`, `/contact`, `/support`, `/changelog`, `/faq`, `/ai`, `/offline`
- `/.well-known/ard.json` & `/.well-known/mcp-server-card.json` — Agentic Resource Discovery v1 JSON endpoints served directly without SPA HTML fallback

## Key Directories

- `api/` — Shared security helper (`_security.ts`) and Vercel serverless handlers
- `engine/` — Local Engine (`server.ts`, `security.ts`, `runner.ts`, `installer.ts`, `platform.ts`, `osintgram.ts`, `osintgram_bridge.py`, `adapters/catalog.ts`)
- `mcp/` — Zero-dependency MCP server (`protocol.ts`, `workspace.ts`, `types.ts`, `tools/*`, `registry.ts`, `resources.ts`, `capabilitySync.ts`, `server.ts`, `compatibility-manifest.json`)
- `scripts/` — SEO & ARD generator (`generate-seo.mjs`), static homepage prerenderer (`prerender-home.mjs`), Local Engine SEA packager (`build-engine-sea.mjs`), and `scripts/mcp/*`
- `server.ts` — Express server serving `/api/*`, `/.well-known/*`, `/engine.*`, and Vite dev / `dist/` static SPA
- `tests/` — Automated Node unit, security, MCP, Arsenal, Osintgram, and Local Engine integration tests
- `src/data/toolsRegistry.ts` — Single source of truth for all 53 lazy-loaded web tool definitions across 6 categories
- `src/data/arsenalTypes.ts`, `arsenalPartA.ts`, `arsenalPartB.ts` — Verified catalog of 50 Security Arsenal tools across 10 collections
- `src/data/homeHighlights.ts` — Lightweight homepage & SEO constant subset avoiding heavy catalog parsing on `/`
- `src/data/mcpClients.ts` & `src/data/mcpManifest.generated.json` — Verified 18-client guide catalog and browser-safe manifest snapshot
- `src/utils/` — Pure TypeScript engines shared between browser UI and local MCP server

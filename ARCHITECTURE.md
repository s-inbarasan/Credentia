# Architecture

Credentia is built with **React 19**, **TypeScript**, **Vite 6**, **Tailwind CSS v4**, and a minimal **Express / Vercel serverless** proxy layer.

## Execution Boundaries

### 1. Client-Side Browser Sandbox (54 Web Tools + Web Worker Lab + Universal File Drop)
All file, media, text, developer, cryptographic, phone metadata (`libphonenumber-js/max`), disposable email (`mailchecker`), forensic, and heuristic tools run directly inside browser RAM using standard web platform APIs (`crypto.subtle`, `crypto.getRandomValues`, `Canvas`, `AudioContext`, `DecompressionStream`, `FileReader`, `Worker`). Dropped files and pasted snippets (including IPv4/IPv6, email, and E.164 phone targets) are classified locally by `FileDropContext` and handed off in memory to matching tools without ever uploading. Non-home routes and every tool workspace load via `React.lazy` and `Suspense` so heavy libraries (`zxcvbn`, `exifr`, `libphonenumber-js/max`, `mailchecker`, catalog data chunks) load only when navigated to. Dedicated `src/workers/browserTools.worker.ts` runs off-main-thread hashing, entropy analysis, and static YARA linting with cancellation. Optional pinned favorites store only tool IDs in browser `localStorage` (`credentia_pinned_tools_v1`).

### 2. Stateless Edge Proxies & Ephemeral Endpoints (10 API Routes / 11 Tools)
Browsers restrict cross-origin HTTP header reads, raw DNS/TLS sockets, and direct RDAP/DNSBL queries. Credentia provides stateless routes sharing SSRF validation logic in `api/_security.ts`:

- `POST /api/check-headers` — Validates URL scheme/credentials, blocks private/loopback/metadata IPv4 & IPv6 literals and alternate encodings (octal/hex/integer), performs DNS resolution checks before connecting, executes manual redirect validation (up to 5 hops), discards response bodies, and returns normalized status/headers.
- `GET /api/dns` — Validates RFC 1035 domain syntax, blocks private hostnames, enforces a 12-type DNS record allowlist, and queries Cloudflare DNS-over-HTTPS (`cloudflare-dns.com`).
- `POST /api/tools/dns-ssl` — Enforces explicit `ownershipConfirmed === true` (and optional `_credentia-verify.<domain>` TXT token check), blocks private/loopback IPs across all resolved records prior to dialing TLS, and inspects DNS RRsets + TLS 1.2/1.3 certificates via `node:dns/promises` and `node:tls`.
- `POST /api/tools/dependency-audit` — Accepts strictly validated `{ ecosystem, name, version }` tuples (max 100, `npm` / `PyPI` / `Go`) parsed client-side and queries public OSV.dev batch advisories statelessly.
- `ALL /api/tools/webhook/:sessionId` — Ephemeral receiver (64 KB max body, 25 events FIFO, 15-minute memory TTL, zero forwarding/persistence, Cookie stripping) paired with client-side Web Crypto HMAC-SHA256 verification.
- `POST /api/tools/ip-intel` — Returns local offline RFC classification for private/reserved IPs without outbound calls; for public IPs/domains, checks Team Cymru ASN, PTR DNS, direct IANA RIR RDAP, GeoIP (`ipwho.is` / `geojs.io`), Tor DNSEL, DNSBLs, and Shodan InternetDB.
- `POST /api/tools/email-intel` — Combines local RFC 5322 syntax & `mailchecker` disposable detection with MX, SPF, 12+ DKIM selector probes, DMARC, MTA-STS, BIMI, domain RDAP, SURBL, HIBP domain catalog, and opt-in XposedOrNot v1 email breach lookup (`authorizationConfirmed: true`).
- `POST /api/tools/exposure-intel` — Requires `authorizationConfirmed: true`; correlates HIBP domain breach catalog, XposedOrNot v1, Shodan InternetDB ports/CVEs, Tor DNSEL, DNSBLs, and RDAP abuse contacts across authorized emails, domains, or public IPs.
- `POST / GET /api/tools/social-media` — Parses public YouTube, Instagram, X (Twitter), Facebook, TikTok, Vimeo, and Reddit URLs via official oEmbed/OpenGraph endpoints and streams media strictly from allowlisted CDN hosts (`25 MB` cap, zero open-proxy risk, redirect re-validation).
- `POST /api/tools/web-vuln-master` — SSRF-hardened web security assessment pipeline (HTTPX-style probe, DNSX/DNS records, TLS inspection, Katana-lite discovery, Retire.js bundle rules, CORS/headers/CSP/cookies, and passive TASMAC-class checks; explicit `authorizationConfirmed: true` gate required for `active` mode).
- `GET /api/health` — Returns stateless process liveness JSON.

### 3. Optional Credentia Local Engine (`engine/`, `v1.1.0` — 58 Adapters, Native Intel & Media Routes, Osintgram Base Mode)
An optional local execution server bound strictly to loopback `127.0.0.1:47821` with Bearer token auth (supporting in-memory 256-bit ephemeral tokens via `--ephemeral-token`), strict CORS origin validation, rate limiting (`EngineRateLimiter`), live CPU/RAM/disk telemetry (`GET /v1/resources`), native intelligence endpoints (`POST /v1/intel/{ip,phone,email,exposure}`), native `yt-dlp` social media endpoints (`POST /v1/media/{inspect,download}`), Web Vulnerability Master orchestration (`/v1/vuln-master/*`), Ascii-Pixel Python venv rendering (`/v1/ascii-pixel/*`), authenticated shutdown (`POST /v1/shutdown`), and `shell: false` process execution. It connects all **58 Security Arsenal projects across 11 collections**, including **dnsx**, **Retire.js**, **Ascii-Pixel**, **yt-dlp**, **IP, Phone & Email Intelligence** (`ipinfo-cli`, `asnmap`, `phoneinfoga`, `theharvester`), and **Datalux/Osintgram** (GPL-3.0, Base mode only with zero Ollama/AI required) running in an isolated Python 3.10+ virtual environment (`~/.credentia/osintgram/venv`) with `0600` local credential storage.

### 4. Optional Local MCP Server (`credentia-mcp`, 63 Tools Across 8 Namespaces)
A zero-dependency Node.js 22+ JSON-RPC 2.0 server (`mcp/server.ts`) independent of website hosting and requiring no database. It reuses `src/utils/*` engines and `api/_security.ts` SSRF guards directly, enforces workspace containment (`mcp/workspace.ts`), emits docs/manifest resources (`mcp/resources.ts`), and tracks SHA-256 schema fingerprints (`mcp/capabilitySync.ts` -> `mcp/compatibility-manifest.json` + `src/data/mcpManifest.generated.json`).

- **Default Transport**: STDIO pipes (zero listening port)
- **Opt-In Transport**: Streamable HTTP (`--transport http`, bound `127.0.0.1`, Bearer `CREDENTIA_MCP_TOKEN`, strict Origin validation)
- **Browser-Only Boundary**: 7 web utilities requiring Canvas, Web Audio, or live Navigator APIs remain explicitly browser-only.

## Client-Side Routing, Build Prerendering & Discovery

`src/utils/router.ts` implements lightweight History API routing, while `scripts/generate-seo.mjs` and `scripts/prerender-home.mjs` generate discovery artifacts and static initial HTML in `dist/index.html`:

- `/` — Editorial overview featuring the Universal File Drop hero, optional pinned strip, 7 plain-English categories, featured tools, AI Integrations section, Security Arsenal & Osintgram Base mode highlight, and privacy summary (prerendered into `dist/index.html`)
- `/tools`, `/categories/:id`, `/tools/:toolId` — Directory and dedicated lazy-loaded workspaces for all 65 utilities
- `/arsenal` & `/arsenal/:slug` — 58 verified open-source security & media projects across 11 collections (including `/arsenal/osintgram` dedicated Base-mode workspace, `/arsenal/yt-dlp`, `/arsenal/dnsx`, `/arsenal/retire`, and `/arsenal/ascii-pixel`)
- `/engine` — Zero-configuration Local Engine console, one-command launchers, live telemetry, and Web Worker Lab
- `/integrations`, `/integrations/mcp`, `/integrations/clients/:client`, `/integrations/troubleshooting`, `/integrations/changelog` — AI Integrations Hub covering 18 clients (including Antigravity CLI & Desktop)
- `/security`, `/privacy`, `/terms`, `/docs`, `/docs/getting-started`, `/docs/tools/:id`, `/about`, `/contact`, `/support`, `/changelog`, `/faq`, `/ai`, `/offline`
- `/.well-known/ard.json` & `/.well-known/mcp-server-card.json` — Agentic Resource Discovery v1 JSON endpoints served directly without SPA HTML fallback

## Key Directories

- `api/` — Shared security, intelligence & media helpers (`_security.ts`, `_ipIntel.ts`, `_emailIntel.ts`, `_exposureIntel.ts`, `_socialMedia.ts`) and Vercel serverless handlers
- `engine/` — Local Engine (`server.ts`, `security.ts`, `runner.ts`, `installer.ts`, `platform.ts`, `media.ts`, `osintgram.ts`, `osintgram_bridge.py`, `adapters/catalog.ts`)
- `mcp/` — Zero-dependency MCP server (`protocol.ts`, `workspace.ts`, `types.ts`, `tools/*`, `registry.ts`, `resources.ts`, `capabilitySync.ts`, `server.ts`, `compatibility-manifest.json`)
- `scripts/` — SEO & ARD generator (`generate-seo.mjs`), static homepage prerenderer (`prerender-home.mjs`), Local Engine SEA packager (`build-engine-sea.mjs`), and `scripts/mcp/*`
- `server.ts` — Express server serving `/api/*`, `/.well-known/*`, `/engine.*`, and Vite dev / `dist/` static SPA
- `tests/` — Automated Node unit, security, intel, social media, MCP, Arsenal, Osintgram, and Local Engine integration tests
- `src/data/toolsRegistry.ts` — Single source of truth for all 65 lazy-loaded web tool definitions across 7 categories
- `src/data/arsenalTypes.ts`, `arsenalPartA.ts`, `arsenalPartB.ts` — Verified catalog of 58 Security Arsenal tools across 11 collections
- `src/data/homeHighlights.ts` — Lightweight homepage & SEO constant subset avoiding heavy catalog parsing on `/`
- `src/data/mcpClients.ts` & `src/data/mcpManifest.generated.json` — Verified 18-client guide catalog and browser-safe manifest snapshot
- `src/utils/` — Pure TypeScript engines shared between browser UI, Local Engine, and local MCP server

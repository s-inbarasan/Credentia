# Architecture

Credentia is built with **React 19**, **TypeScript**, **Vite 6**, **Tailwind CSS v4**, and a minimal **Express / Vercel serverless** proxy layer.

## Execution Boundaries

### 1. Client-Side Browser Sandbox (44 tools + Universal File Drop)
All file, media, text, developer, cryptographic, forensic, and heuristic tools run directly inside browser RAM using standard web platform APIs (`crypto.subtle`, `crypto.getRandomValues`, `Canvas`, `AudioContext`, `DecompressionStream`, `FileReader`, `Worker`). Dropped files and pasted snippets are classified locally by `FileDropContext` and handed off in memory to matching tools without ever uploading. Every tool module is lazy-loaded via `React.lazy` and `Suspense` so heavy libraries (`zxcvbn`, `exifr`) load only when needed. Optional pinned favorites store only tool IDs in browser `localStorage` (`credentia_pinned_tools_v1`).

### 2. Stateless Edge Proxies (2 tools)
Browsers restrict cross-origin HTTP header reads and raw DNS queries. Credentia provides two stateless routes sharing validation logic in `api/_security.ts`:

- `POST /api/check-headers` — Validates URL scheme/credentials, blocks private/loopback/metadata IPv4 & IPv6 literals and alternate encodings (octal/hex/integer), performs DNS resolution checks before connecting, executes manual redirect validation (up to 5 hops), discards response bodies, and returns normalized status/headers.
- `GET /api/dns` — Validates RFC 1035 domain syntax, blocks private hostnames, enforces a 12-type DNS record allowlist, and queries Cloudflare DNS-over-HTTPS (`cloudflare-dns.com`).
- `GET /api/health` — Returns stateless process liveness JSON.
- `api/openai.ts` — Retired unused endpoint returning `410 Gone`.

## Client-Side Routing

`src/utils/router.ts` implements lightweight History API routing with active nav states, breadcrumbs, back navigation, and custom status pages:

- `/` — Editorial overview featuring the Universal File Drop hero, optional pinned strip, 6 plain-English categories, and privacy diagram
- `/tools` — Searchable directory with compact Universal File Drop, `?category=` sync, execution-mode filter, pinned filter, and opt-in bookmarking
- `/tools/:toolId` — Dedicated lazy-loaded workspace with heading focus management, pin button, related-tools sidebar, and prev/next navigation
- `/architecture` (alias `/security`) — Execution boundary diagrams, blocked ranges, headers, and honest limitations
- `/privacy` & `/terms` — Zero-retention legal documentation (including optional localStorage pin disclosure)
- `/unauthorized` (aliases `/forbidden`, `/403`) — Custom restricted-host policy explanation
- Fallback — Custom 404 page

## Key Directories

- `api/` — Shared security helper (`_security.ts`) and Vercel serverless handlers
- `server.ts` — Express server serving `/api/*` and Vite dev / `dist/` static SPA
- `tests/` — Automated Node unit tests for proxy guards and pure tool utilities
- `src/data/toolsRegistry.ts` — Single source of truth for all 46 lazy-loaded tool definitions across 6 plain-English categories
- `src/context/FileDropContext.tsx` & `src/components/ui/UniversalFileDrop.tsx` — In-memory drag/drop, browse, and Ctrl+V/Cmd+V file detection and tool handoff
- `src/hooks/usePinnedTools.ts` — Optional local-only pinned favorites state
- `src/utils/` — Pure TypeScript engines (`fileDetect.ts`, `jsonTools.ts`, `csvTools.ts`, `pdfInspector.ts`, `zipInspector.ts`, `svgSanitizer.ts`, `textTools.ts`, `idAndTime.ts`, `cidr.ts`, `csp.ts`, `sri.ts`, `x509.ts`, `cors.ts`, `httpLint.ts`, `sshKey.ts`, `ioc.ts`, `emailAuth.ts`, `logAnalyzer.ts`, `binaryInspector.ts`, `cvss.ts`, `oauth.ts`, `sshdAudit.ts`, `secretScanner.ts`, `analyzer.ts`, `router.ts`, `download.ts`)
- `src/components/ui/WorkbenchUI.tsx` — Shared accessible UI primitives
- `src/components/tools/` & `src/components/ExifAnalyzer.tsx` — Individual tool modules
- `src/pages/` — Route-level page layouts

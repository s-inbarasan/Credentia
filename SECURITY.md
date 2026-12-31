# Security Posture & Limitations

## Implemented Controls

- **No Secret Leakage in Client Bundle**: Removed `define` injection of `GEMINI_API_KEY` from `vite.config.ts`. No API keys or database credentials exist in the frontend bundle.
- **SSRF Defense-in-Depth (`api/_security.ts`)**:
  - Restricts protocols to `http:` and `https:` and rejects embedded URL credentials (`user:pass@host`).
  - Blocks `localhost`, `.local`, `.internal`, `.home.arpa`, `metadata.google.internal`, RFC 1918 private ranges, loopback (`127.0.0.0/8`, `::1`), link-local/metadata (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64.0.0/10`), IPv4-mapped IPv6 (`::ffff:*`), ULA (`fc00::/7`), TEST-NETs, multicast, and reserved ranges.
  - Parses decimal, octal, and hex IPv4 representations before validation.
  - Runs `dns.lookup({ all: true, verbatim: true })` and verifies every resolved address is public.
  - Disables automatic redirects (`redirect: 'manual'`) and re-validates every hop up to 5 redirects.
  - Cancels response body streams immediately and enforces a 6-second abort timeout.
- **DNS Allowlist**: `/api/dns` accepts only valid domain names and 12 explicit DNS record types.
- **Rate Limiting & Input Caps**: Per-IP in-memory fixed-window limiters (25 req/min for headers, 45 req/min for DNS), `16kb` JSON body limit, and malformed JSON error handling.
- **HTTP Security Headers**: Configured across `server.ts`, `api/_security.ts`, and `vercel.json`: `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, production `Strict-Transport-Security`, and `Content-Security-Policy` (`default-src 'self'`, `script-src 'self'`, `img-src 'self' data: blob:`, `media-src 'self' data: blob:`, `connect-src 'self' http://127.0.0.1:47821 http://localhost:47821`, `frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://www.instagram.com https://www.facebook.com https://www.tiktok.com https://platform.twitter.com`, `worker-src 'self' blob:`, `frame-ancestors 'self'`, and intentionally without `upgrade-insecure-requests` so localhost engine calls remain functional). `/.well-known/*` routes return JSON strictly without falling back to SPA HTML.
- **Browser-Side Safety**: Pure entity decoding in `CyberDecoder` (no `DOMParser`), CSPRNG rejection sampling in `PasswordAnalyzer`, constant-time string compare and UTF-8 Base64URL decoding in `JWTInspector`, a 500ms timeout-guarded Blob Web Worker in `RegexTester`, HTML-escaped SRI tag generation in `SriGenerator`, duplicate-directive filtering in `CspBuilder`, and a pure ASN.1 DER decoder in `CertDecoder` with no external certificate parsing dependencies.
- **Minimal Local Storage**: Optional pinned favorites store only tool IDs in browser `localStorage` under `credentia_pinned_tools_v1` (never user inputs, keys, payloads, or analysis results).
- **Safe Output Handling**: `IocExtractor`, `Osintgram`, `SocialMediaTool`, and IP/Phone/Email/Exposure Intel CSV exports neutralize CSV formula injection (`=`, `+`, `-`, `@`, tab, CR), `HttpRequestLinter` shell-quotes cURL arguments, and `SecretScanner` masks detected token previews instead of echoing raw secrets.
- **Social Media Viewer & Downloader Controls (`api/_socialMedia.ts`, `api/tools/social-media.ts`, `engine/media.ts`)**:
  - **Zero Open-Proxy Downloads**: `GET /api/tools/social-media?action=preview|download` enforces HTTPS-only, strict media CDN hostname allowlisting (`isAllowedMediaCdnHost`), DNS public-IP validation on every manual redirect hop, `25 MB` byte caps, and `image/`/`video/`/`audio/` MIME validation. Thumbnails flow through `action=preview` to keep `img-src 'self' data: blob:` intact.
  - **Safe Embeds & Parsing**: Zero `dangerouslySetInnerHTML`; official sandboxed `<iframe>` embeds are validated against `isAllowedEmbedUrl` and CSP `frame-src`; OpenGraph head scraping is capped at `512 KB` and decoded via DOM-free `stripHtmlToText` with login-wall detection.
  - **Local `yt-dlp` Sandboxing**: `engine/media.ts` invokes `yt-dlp` strictly with `shell: false` (`execFile`), storing downloads inside `~/.credentia/downloads/` behind authenticated loopback `POST /v1/media/{inspect,download}`. Public content only — no DRM, paywall, or private-account bypass.
- **IP, Email & Exposure Intelligence Controls (`api/_ipIntel.ts`, `api/_emailIntel.ts`, `api/_exposureIntel.ts`)**:
  - Private/reserved/loopback/link-local/CGNAT/ULA IPs return deterministic local-offline RFC summaries without contacting external GeoIP/RDAP/reputation registries; public hostnames are DNS-validated against private IP blocks before querying external APIs.
  - Phone Intelligence (`src/utils/phoneIntelligence.ts`) executes 100% locally via `libphonenumber-js/max` with zero network requests and enforces explicit `country-and-prefix-region-only` non-tracking disclaimers.
  - Email Intelligence runs syntax & `mailchecker` (55,000+ disposable domain) checks locally and gates per-address external XposedOrNot v1 queries behind `includeExternalEmailBreachCheck: true` + `authorizationConfirmed: true`.
  - Exposure Intelligence requires `authorizationConfirmed: true` (enforced server-side and in MCP/Engine) before querying public breach catalogs or InternetDB.
- **Credentia Local Engine Sandboxing (`engine/`, `v1.1.0`)**:
  - Loopback-only (`127.0.0.1:47821`) with constant-time Bearer token auth (`--ephemeral-token` keeps a 256-bit random token in memory only), strict CORS Origin validation, and `EngineRateLimiter` (120 req/min API + 15 bad-token/min brute-force lockout returning `429` + `Retry-After`).
  - `shell: false` always for subprocesses, workspace `realpathSync` containment, shell-metacharacter rejection, SHA-256 verification for installer downloads and bootstrap scripts (`engine.ps1` / `engine.sh`), and `authorizationConfirmed: true` gates on active targets, public exposure checks, /v1/intel/exposure, and public-info Osintgram runs.
  - **Osintgram (`engine/osintgram.ts`, `engine/osintgram_bridge.py`)**: Isolated Python 3.10+ venv (`~/.credentia/osintgram/venv`), Base mode only (zero Ollama/AI), local-only `0600` credential file never exposed to the hosted web frontend, and automatic redaction in logs/reports.
- **Local MCP Server Sandboxing (`mcp/`)**:
  - STDIO transport is the default (zero listening TCP port); opt-in Streamable HTTP binds strictly to `127.0.0.1` by default, requires `CREDENTIA_MCP_TOKEN` (16+ chars) with constant-time Bearer validation, and enforces Origin allowlisting.
  - Filesystem access (`workspace.*` and `workspacePath`) is contained inside `--workspace` via `fs.realpathSync`, rejecting `..` traversals, null bytes, and symlink escapes (10 MB per-file cap).
  - Read/write separation: `workspace.write_file` is blocked unless launched with `--allow-writes` AND invoked with `confirmed: true`, creating timestamped `.credentia-bak-*` backups before overwriting.
  - No arbitrary command execution from tool inputs; stderr diagnostic logs automatically redact passwords, tokens, secrets, authorization headers, cookies, and PEM private keys.
  - Live network MCP tools (`network.check_headers`, `network.dns_lookup`, `network.dns_ssl_audit`, `files.social_media_inspect`, `security.ip_intel`, `security.email_intel` live DNS/RDAP, `security.exposure_intel`) reuse `api/_security.ts` SSRF guards and respect `--no-network`.
- **Automated Verification**: `npm test` runs Node native unit and integration tests verifying proxy defenses, social media allowlists/sanitization, client engines, IP/Phone/Email/Exposure intel safeguards, STDIO MCP protocol flows, workspace confinement, write gating, SSRF blocking, capability sync diffing, safe installer merge preservation, Osintgram Base-mode bridge/exports, and Local Engine v1.1.0 security invariants.

## Honest Known Limitations

Credentia does not claim to be vulnerability-free. Known boundaries include:

1. **In-memory rate limiting** resets on restart and is isolated per serverless instance.
2. **DNS TOCTOU risk**: Checking `dns.lookup()` prior to `fetch()` mitigates common DNS rebinding attacks, though full elimination requires socket-level IP pinning in every deployment runtime.
3. **Offline heuristic tools**: URL risk analysis, CSP grading, static code scanning, and YARA linting rely on deterministic local patterns and cannot match live threat intelligence or full AST taint engines.
4. **Transitive npm advisories**: An initial `npm audit --omit=dev` flagged transitive advisories in build/runtime packages (see `PROJECT_PROGRESS.md`). Major dependency upgrades should be tested separately rather than force-bumped blindly.
5. **X.509 certificate decoding scope**: `CertDecoder` parses PEM certificate structure and computes SHA-256/SHA-1 fingerprints locally; it does not perform full trust-chain validation, CRL, or OCSP revocation checks.
6. **Local Engine prebuilt binaries**: Prebuilt Windows/Linux/macOS standalone SEA binaries require executing `.github/workflows/release-engine.yml`; `public/engine-manifest.json` reports `"awaiting-release-build"` with `sha256: null` until published.
7. **Social media platform restrictions**: Signed or login-walled posts (common on Instagram, Facebook, and restricted X/TikTok content) return honest metadata/embed status instead of bypassing authentication or DRM. Full HD MP4/MP3 stream extraction requires running `yt-dlp` locally (via Credentia Local Engine or copyable CLI commands).

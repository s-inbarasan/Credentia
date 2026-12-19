# Security Summary

- **Reviewed files**: 36+ application, API, configuration, and documentation files across `api/`, `server.ts`, `src/`, `vite.config.ts`, `vercel.json`, `index.html`, and `public/`.
- **Overall result**: Major server-side request validation gaps, secret exposure in build configuration, and client-side tool safety issues have been addressed and tested locally. No claims of being completely vulnerability-free are made; known limits and transitive package advisories are documented below.

## Issues Resolved

| Area | What Was Wrong | Fix Applied |
| --- | --- | --- |
| Build secret exposure (`vite.config.ts`) | `GEMINI_API_KEY` was injected into the client bundle via Vite `define`. | Removed the `define` entry so no secret environment variable is bundled into frontend code. |
| Header proxy outbound validation (`server.ts`, `api/_security.ts`, `api/check-headers.ts`) | Automatic redirect following allowed redirects to internal hosts; IPv6, decimal/hex/octal IPv4 forms, non-HTTP schemes, and DNS resolution checks were missing or incomplete. | Added URL scheme rejection before fallback prefixing, credential blocking, normalized IPv4/IPv6 private-range filtering, DNS lookup checks before requests, manual redirect re-validation (up to 5 hops), body cancellation, and 6s abort timeouts. |
| DNS lookup proxy (`server.ts`, `api/dns.ts`) | Accepted arbitrary record types and lacked strict domain/private-host filtering. | Enforced RFC 1035 domain validation, blocked private hostnames, and limited queries to 12 explicit record types. |
| Server hardening (`server.ts`, `vercel.json`) | Missing security headers, rate limits, request body size cap, malformed JSON guard, and API JSON 404 fallback. | Added security headers (including CSP with `worker-src 'self' blob:` and HSTS in production), disabled `x-powered-by`, added per-IP fixed-window rate limits, `16kb` JSON limit, malformed JSON error handling, and JSON `404` for unknown `/api/*` routes. |
| Browser tool safety (`CyberDecoder`, `RegexTester`, `PasswordAnalyzer`, `JWTInspector`, `HashLab`, `ExifAnalyzer`, `SteganographyLab`, `SriGenerator`, `CspBuilder`, `CertDecoder`) | HTML decoding used `DOMParser`, regex evaluation ran on the main thread, password generator had modulo bias, JWT decoding used deprecated `escape()`, and MD5 mishandled UTF-8. | Replaced with pure entity decoding, a 500ms timeout-guarded Web Worker for regex evaluation, CSPRNG rejection sampling, UTF-8 `TextDecoder` Base64URL decoding + local HMAC verification, byte-accurate UTF-8 MD5, 10 MB image limits with transparency-safe re-encoding, object URL cleanup, HTML-escaped SRI tag generation, duplicate-directive filtering in CSP parsing, and a zero-dependency ASN.1 DER X.509 decoder. |
| Optional local storage (`usePinnedTools.ts`) | Users had no repeat-access shortcut for frequent tools. | Added optional local-only pinned favorites storing exclusively tool IDs under `credentia_pinned_tools_v1` in browser `localStorage` (never user inputs, keys, or results), disclosed in Privacy Policy and Architecture docs. |

## Safeguards Verified

| Check | Result |
| --- | --- |
| Client bundle secret scan (`dist/`) | Passed — no `GEMINI_API_KEY` or real keys found in output bundle. |
| Security response headers | Verified on live `node server.ts` (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `HSTS`, `CSP`, `Cache-Control: no-store`, no `X-Powered-By`). |
| Private & loopback target blocking | Verified `127.0.0.1`, `169.254.169.254`, `[::1]`, `2130706433`, and `0x7f000001` return HTTP `403`. |
| Disallowed protocols & credentials | Verified `ftp://`, `file:///`, `gopher://`, `javascript:`, and `user:pass@host` return HTTP `400`. |
| DNS allowlist & live lookup | Verified `localhost` returns `403`, `type=INVALID` returns `400`, and `cloudflare.com` `TXT` returns `200`. |
| Rate limiting | Verified 48 consecutive requests to `/api/dns` triggered 6 HTTP `429` responses. |
| API 404 & SPA fallback | Verified `/api/nonexistent` returns JSON `404` and `/tools/header-analyzer` returns HTTP `200`. |
| Automated unit tests (`npm test`) | Passed — 12/12 tests (`tests/security.test.ts`, `tests/tools.test.ts`) passing in 632.5 ms. |
| Type checking & production build | Verified `npm run lint` (`tsc --noEmit`) and `npm run build` (`vite build`) exit with code `0`; empty `motion` chunk removed and all 22 tools lazy-split. |

## Known Limitations

- In-memory rate limits reset on server restart and are per-instance in serverless deployments.
- Pre-request DNS checks do not fully eliminate DNS rebinding race conditions without socket-level IP pinning in every hosting runtime.
- `npm audit --omit=dev` previously reported 19 transitive advisories (e.g., `vite <=6.4.5`, `ws`, `source-map-js`, `@fastify/busboy`, `@babel/core`). These require a planned dependency upgrade rather than blind `--force` updates.
- URL risk analysis, CSP grading, and static code scanning use deterministic offline heuristics rather than live threat intelligence or full AST taint tracking.
- `CertDecoder` inspects PEM X.509 certificate structure and fingerprints locally without performing trust-chain, CRL, or OCSP revocation validation.
- Manual browser viewport (mobile through large display) and screen-reader testing remains recommended after deployment.

## PoC Verification

Live tests executed against `NODE_ENV=production node server.ts` (Phase 1) and automated unit tests (Phase 2):

1. **Private/metadata address blocked (`403`)**
   - `POST /api/check-headers` with `{"url":"http://169.254.169.254/latest/meta-data/"}` → `HTTP 403` `{"error":"Inspection of internal, loopback, or private network hosts is restricted."}`
   - `POST /api/check-headers` with `{"url":"http://127.0.0.1"}`, `http://[::1]`, `http://2130706433`, `http://0x7f000001` → all `HTTP 403`.
2. **Unsupported schemes & credentials rejected (`400`)**
   - `POST /api/check-headers` with `ftp://example.com`, `file:///etc/passwd`, `gopher://127.0.0.1:6379`, `javascript:alert(1)` → all `HTTP 400` `{"error":"Only HTTP and HTTPS protocols are permitted."}`
   - Initial test caught that `ftp://example.com` had been prefixed with `https://` and returned `502`; fixed `normalizeTargetUrl` in `api/_security.ts` and re-verified `400` for all four schemes while keeping `example.com:443` working (`HTTP 200`).
   - `POST /api/check-headers` with `https://user:pass@example.com` → `HTTP 400`.
3. **Invalid JSON body rejected (`400`)**
   - `POST /api/check-headers` with `{bad` → `HTTP 400` `{"error":"Invalid JSON request body."}`
4. **DNS record type allowlist & private host guard**
   - `GET /api/dns?name=localhost&type=A` → `HTTP 403`
   - `GET /api/dns?name=example.com&type=INVALID` → `HTTP 400`
   - `GET /api/dns?name=cloudflare.com&type=TXT` → `HTTP 200` (live Cloudflare DoH JSON)
5. **Rate limit enforcement (`429`)**
   - 48 sequential requests to `/api/dns?name=invalid&type=A` → triggered 6 `HTTP 429` responses after exceeding 45 req/min.
6. **Runtime startup fix (`server.ts`)**
   - Initial `node server.ts` test caught non-type Express imports (`Request`, `Response`, `NextFunction`) failing under Node v22 type stripping. Updated to `import type` and verified clean startup.
7. **Automated unit test suite (`npm test`)**
   - `node --test tests/*.test.ts` verified 12/12 passing tests covering IPv4/IPv6 private-range filtering, URL/scheme/credential normalization, domain validation, fixed-window rate limiting, IPv4/IPv6 CIDR math, CSP parsing/grading/meta formatting, SRI digest generation/HTML escaping, and X.509 PEM decoding of a real OpenSSL ECDSA P-256 certificate.
8. **Client bundle & type check**
   - Fixed `tone="info"` → `tone="accent"` in `CidrCalculator.tsx`; verified `npm run lint` (exit 0) and `npm run build` (exit 0, 22 lazy-split tool chunks, empty `motion` chunk removed).
   - Searched `dist/` for `GEMINI_API_KEY` and real key patterns; confirmed none are present.

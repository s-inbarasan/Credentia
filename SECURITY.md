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
- **HTTP Security Headers**: Configured in both `server.ts` and `vercel.json` (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, production `Strict-Transport-Security`, and `Content-Security-Policy` including `worker-src 'self' blob:`).
- **Browser-Side Safety**: Pure entity decoding in `CyberDecoder` (no `DOMParser`), CSPRNG rejection sampling in `PasswordAnalyzer`, constant-time string compare and UTF-8 Base64URL decoding in `JWTInspector`, a 500ms timeout-guarded Blob Web Worker in `RegexTester`, HTML-escaped SRI tag generation in `SriGenerator`, duplicate-directive filtering in `CspBuilder`, and a pure ASN.1 DER decoder in `CertDecoder` with no external certificate parsing dependencies.
- **Minimal Local Storage**: Optional pinned favorites store only tool IDs in browser `localStorage` under `credentia_pinned_tools_v1` (never user inputs, keys, payloads, or analysis results).
- **Safe Output Handling**: `IocExtractor` neutralizes CSV formula injection (`=`, `+`, `-`, `@`), `HttpRequestLinter` shell-quotes cURL arguments, and `SecretScanner` masks detected token previews instead of echoing raw secrets.
- **Automated Verification**: `npm test` runs 23 Node native unit tests (`tests/security.test.ts`, `tests/tools.test.ts`, and `tests/advanced-tools.test.ts`) verifying proxy defenses and all pure client-side engines.

## Honest Known Limitations

Credentia does not claim to be vulnerability-free. Known boundaries include:

1. **In-memory rate limiting** resets on restart and is isolated per serverless instance.
2. **DNS TOCTOU risk**: Checking `dns.lookup()` prior to `fetch()` mitigates common DNS rebinding attacks, though full elimination requires socket-level IP pinning in every deployment runtime.
3. **Offline heuristic tools**: URL risk analysis, CSP grading, and static code scanning rely on deterministic local patterns and cannot match live threat intelligence or full AST taint engines.
4. **Transitive npm advisories**: An initial `npm audit --omit=dev` flagged transitive advisories in build/runtime packages (see `PROJECT_PROGRESS.md`). Major dependency upgrades should be tested separately rather than force-bumped blindly.
5. **X.509 certificate decoding scope**: `CertDecoder` parses PEM certificate structure and computes SHA-256/SHA-1 fingerprints locally; it does not perform full trust-chain validation, CRL, or OCSP revocation checks.

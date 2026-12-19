# Credentia

**Credentia** is a unified security, developer, and everyday file workbench offering **46 practical tools** plus a **Universal File Drop ("Drop anything")** experience — with no accounts, no tracking cookies, and no application database. Optional pinned favorites store only tool identifiers locally in `localStorage`.

- **44 on-device tools** execute strictly inside browser memory via Web Crypto, Canvas, Web Audio, `DecompressionStream`, local parsers, and Web Workers (lazy-loaded per route).
- **2 stateless live-check proxy tools** (`/api/check-headers` and `/api/dns`) bypass browser CORS limits strictly to inspect public HTTP response headers and DNS records via Cloudflare DoH.
- **Universal File Drop** detects dropped or pasted files (images, PDF, CSV, JSON, ZIP, SVG, audio, text, URLs, JWTs, certificates, SSH keys, HTTP messages, email headers) locally in RAM and immediately surfaces matching tools.

## Tool Categories (6)

1. **Files & Data (6)** — Format & Validate JSON, Preview & Convert CSV, Inspect PDF Details, Open & Inspect ZIP Files, Verify File Checksum, Inspect File Bytes & Hex.
2. **Images & Audio (5)** — Resize & Convert Images, Remove Hidden Photo Info (EXIF), Preview & Clean SVG, Inspect & Trim Audio, Hide or Read Messages in Images.
3. **Text & Writing (3)** — Count Words & Text Stats, Compare Two Texts, Convert Case & Clean Text.
4. **Developer Tools (11)** — Generate UUIDs & Random IDs, Convert Timestamps & Cron, Encode & Decode Text, Test Regular Expressions Safely, Inspect & Verify JWT Tokens, Scan Code for Security Risks, Find Leaked Keys & Passwords, Build Content Security Policy, Generate CDN Integrity Tags, Calculate Risk Score (CVSS), OAuth PKCE & URL Checker.
5. **Passwords & Privacy (10)** — Check Password Strength & Generate, Generate Security Hashes, Encrypt & Decrypt Text (AES), 2FA Code Generator (TOTP), Inspect SSL/TLS Certificate, Inspect SSH Public Key, Generate Keypair (PEM & JWK), Audit SSH Server Config, Check Browser Privacy Exposure, Inspect Server & Security Logs.
6. **Web, Network & Threats (11)** — Check Website Security Headers, Look Up DNS & Email Records, Check Suspicious Links & Messages, Detect Lookalike Domain Names, Inspect Email Headers, Build SPF/DMARC/MTA-STS, Extract & Defang Links/IPs/Hashes, Check CORS Sharing Rules, Inspect Raw HTTP Messages, Calculate IP Subnets (CIDR), Look Up Common Network Ports.

## Local Development

```bash
npm install
npm run dev      # Starts Express + Vite dev middleware via tsx server.ts
npm run lint     # Type-checks TypeScript (tsc --noEmit)
npm test         # Runs Node unit tests (node --test tests/*.test.ts)
npm run build    # Builds code-split production client bundle into dist/
```

## Documentation

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Execution boundaries, routing, Universal File Drop, and proxy pipeline.
- [`SECURITY.md`](./SECURITY.md) — Hardening controls, headers, and known limitations.
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Node.js and Vercel deployment instructions.
- [`PROJECT_PROGRESS.md`](./PROJECT_PROGRESS.md) — Audit log, changes made, verification results, and follow-up maintenance items.

# Credentia

**Credentia** is a unified security, developer, and everyday file workbench offering **53 practical web tools**, a **Universal File Drop ("Drop anything")** experience, **50 curated open-source Security Arsenal projects across 10 collections** (including **OSINT & Social Media Intelligence** with **Osintgram** Base mode), an optional **zero-configuration Credentia Local Engine (`v1.1.0`)**, and a **zero-dependency local MCP server (`credentia-mcp`)** for 18 AI coding agents and desktop assistants — with no accounts, no tracking cookies, and no application database. Optional pinned favorites store only tool identifiers locally in `localStorage`.

- **51 on-device web tools** execute strictly inside browser memory via Web Crypto, Canvas, Web Audio, `DecompressionStream`, local parsers, and Web Workers (lazy-loaded per route).
- **2 stateless live-check proxy tools** (`/api/check-headers` and `/api/dns`) bypass browser CORS limits strictly to inspect public HTTP response headers and DNS records via Cloudflare DoH.
- **50 Security Arsenal projects across 10 collections** (`/arsenal`) — covering Network Security, Vulnerability Assessment, Threat Detection, Digital Forensics, Reverse Engineering, Malware Analysis, Identity Security, Cloud Security, Developer Security, and OSINT & Social Media Intelligence (**Datalux/Osintgram**, GPL-3.0, Base mode only with zero Ollama/AI required).
- **52 local MCP tools across 8 namespaces** (`security.*`, `files.*`, `documents.*`, `images.*`, `developer.*`, `text.*`, `network.*`, `workspace.*`) + **6 browser-only tools** run over STDIO by default (Node.js 22+, zero extra dependencies), with opt-in authenticated Streamable HTTP.
- **Credentia Local Engine (`v1.1.0`)** (`/engine`) executes OS-dependent adapters (`engine/adapters/catalog.ts`, **50/50 parity**) and Osintgram isolated Python 3.10+ Base-mode sessions over authenticated loopback HTTP (`127.0.0.1:47821`) with ephemeral 256-bit Bearer tokens, live CPU/RAM/disk telemetry, and one-command launchers (`/engine.ps1`, `/engine.sh`, awaiting CI release binary artifacts in `/engine-manifest.json`).
- **Universal File Drop** detects dropped or pasted files (images, PDF, CSV, JSON, ZIP, SVG, audio, text, URLs, JWTs, certificates, SSH keys, HTTP messages, email headers) locally in RAM and immediately surfaces matching tools.
- **Machine Discovery**: Exposes `/.well-known/ard.json` (Agentic Resource Discovery v1), `/.well-known/mcp-server-card.json`, `/llms.txt`, `/llms-full.txt`, `/robots.txt` (`Agentmap:`), and `/sitemap.xml`.

## Local Development

```bash
npm install
npm run dev       # Starts Express + Vite dev middleware via tsx server.ts
npm run lint      # Type-checks TypeScript across src/, api/, server.ts, mcp/, and engine/
npm test          # Runs Node unit, MCP, Arsenal, and Local Engine integration tests
npm run build     # Runs SEO/ARD generator, Vite production bundle, and homepage HTML prerender into dist/
```

## Local MCP Server & Local Engine

```bash
npm run mcp:check                                 # MCP server self-check diagnostics JSON
npm run mcp:sync                                  # Sync compatibility manifest & hashes
npm run mcp:start                                 # Start STDIO MCP server (default)
npm run engine:check                              # Local Engine platform & adapter diagnostics JSON
npm run engine                                    # Start Credentia Local Engine on 127.0.0.1:47821
node scripts/mcp/setup.mjs --client claude-desktop --workspace /path/to/repo --dry-run
```

See `/integrations` in the running app (or `src/data/mcpClients.ts`) for copy-ready configuration guides covering Codex, ChatGPT Desktop, Claude Desktop/Code, OpenCode, Hermes Agent, Cursor, Windsurf, Cline, Roo Code, Continue, Zed, VS Code Copilot, **Antigravity (CLI & Desktop)**, AnythingLLM, LM Studio, and generic MCP clients.

## Documentation

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Execution boundaries, routing, Universal File Drop, Security Arsenal, Osintgram Base mode, Local Engine, MCP server, and proxy pipeline.
- [`SECURITY.md`](./SECURITY.md) — Hardening controls, CSP/HTTP security headers, Local Engine isolation, MCP workspace sandboxing, and known limitations.
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Node.js and Vercel deployment instructions (including `/.well-known/*`, `/engine.*`, and static prerendering).
- [`SEO_LAUNCH_GUIDE.md`](./SEO_LAUNCH_GUIDE.md) — Search engine, ARD (`/.well-known/ard.json`), and `llms*.txt` discovery checklist.
- [`PROJECT_PROGRESS.md`](./PROJECT_PROGRESS.md) — Audit log, changes made, verification results, and follow-up maintenance items.

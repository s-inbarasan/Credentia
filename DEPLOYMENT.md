# Deployment Guide

Credentia supports two deployment targets out of the box with zero database setup and no required environment variables.

## 1. Node.js / Express (`server.ts`)

```bash
npm ci
npm run build
NODE_ENV=production node server.ts
```

- Serves API routes at `/api/health`, `/api/check-headers`, `/api/dns`, `/api/tools/dns-ssl`, `/api/tools/dependency-audit`, `/api/tools/webhook/:sessionId`, `/api/tools/ip-intel`, `/api/tools/email-intel`, `/api/tools/exposure-intel`, and `/api/tools/social-media`.
- Returns JSON `404` for unknown `/api/*` and unknown `/.well-known/*` paths.
- Serves static assets from `dist/` (including `/.well-known/ard.json`, `/.well-known/mcp-server-card.json`, `/engine.ps1`, `/engine.sh`, `/engine-manifest.json`), attaches `Link: ... rel="ard"`, and falls back to prerendered `dist/index.html` for SPA routes.
- Disables `x-powered-by`, sets `trust proxy: 1`, and attaches production CSP/HSTS/`X-Frame-Options: SAMEORIGIN`/`frame-ancestors 'self'` headers (with strict `frame-src` allowlist for official social media embeds).

## 2. Vercel Serverless (`vercel.json` + `api/`)

- `api/check-headers.ts`, `api/dns.ts`, `api/health.ts`, and `api/tools/{dns-ssl,dependency-audit,ip-intel,email-intel,exposure-intel,social-media}.ts` reuse `api/_security.ts` and shared tool helpers.
- `vercel.json` applies global security headers (`X-Frame-Options: SAMEORIGIN`, CSP `frame-ancestors 'self'` and official embed `frame-src`, HSTS, `nosniff`), serves `/.well-known/*` with `application/json`, `/engine.*` with `no-cache`, emits `Link` ARD header on `/`, and excludes `/api/`, `/.well-known/`, and `/engine*` endpoints from the SPA fallback rewrite.
- `npm run build` runs `generate-seo.mjs` (prebuild), `vite build`, and `prerender-home.mjs` so Vercel serves semantic homepage HTML directly.

## Environment Variables

No API keys or secrets are required to run Credentia. Optional runtime setting:

- `PORT` — HTTP listener port for `server.ts` (default `3000`).
- `NODE_ENV` — Set to `production` to enable HSTS, strict CSP, and static `dist/` serving.

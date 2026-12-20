# Deployment Guide

Credentia supports two deployment targets out of the box with zero database setup and no required environment variables.

## 1. Node.js / Express (`server.ts`)

```bash
npm ci
npm run build
NODE_ENV=production node server.ts
```

- Serves API routes at `/api/health`, `/api/check-headers`, and `/api/dns`.
- Returns JSON `404` for unknown `/api/*` and unknown `/.well-known/*` paths.
- Serves static assets from `dist/` (including `/.well-known/ard.json`, `/.well-known/mcp-server-card.json`, `/engine.ps1`, `/engine.sh`, `/engine-manifest.json`), attaches `Link: ... rel="ard"`, and falls back to prerendered `dist/index.html` for SPA routes.
- Disables `x-powered-by`, sets `trust proxy: 1`, and attaches production CSP/HSTS/`X-Frame-Options: SAMEORIGIN`/`frame-ancestors 'self'` headers.

## 2. Vercel Serverless (`vercel.json` + `api/`)

- `api/check-headers.ts`, `api/dns.ts`, and `api/health.ts` reuse `api/_security.ts`.
- `api/openai.ts` is retired and returns `410 Gone`.
- `vercel.json` applies global security headers (`X-Frame-Options: SAMEORIGIN`, CSP `frame-ancestors 'self'`, HSTS, `nosniff`), serves `/.well-known/*` with `application/json`, `/engine.*` with `no-cache`, emits `Link` ARD header on `/`, and excludes `/api/`, `/.well-known/`, and `/engine*` endpoints from the SPA fallback rewrite.
- `npm run build` runs `generate-seo.mjs` (prebuild), `vite build`, and `prerender-home.mjs` so Vercel serves semantic homepage HTML directly.

## Environment Variables

No API keys or secrets are required to run Credentia. Optional runtime setting:

- `PORT` — HTTP listener port for `server.ts` (default `3000`).
- `NODE_ENV` — Set to `production` to enable HSTS, strict CSP, and static `dist/` serving.

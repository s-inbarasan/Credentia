# Deployment Guide

Credentia supports two deployment targets out of the box with zero database setup and no required environment variables.

## 1. Node.js / Express (`server.ts`)

```bash
npm ci
npm run build
NODE_ENV=production node server.ts
```

- Serves API routes at `/api/health`, `/api/check-headers`, and `/api/dns`.
- Returns JSON `404` for unknown `/api/*` paths.
- Serves static assets from `dist/` and falls back to `dist/index.html` for SPA routes.
- Disables `x-powered-by`, sets `trust proxy: 1`, and attaches production CSP/HSTS/security headers.

## 2. Vercel Serverless (`vercel.json` + `api/`)

- `api/check-headers.ts`, `api/dns.ts`, and `api/health.ts` reuse `api/_security.ts`.
- `api/openai.ts` is retired and returns `410 Gone`.
- `vercel.json` applies production security headers globally and preserves `/api/*` routing before SPA fallback rewrites.

## Environment Variables

No API keys or secrets are required to run Credentia. Optional runtime setting:

- `PORT` — HTTP listener port for `server.ts` (default `3000`).
- `NODE_ENV` — Set to `production` to enable HSTS, strict CSP, and static `dist/` serving.

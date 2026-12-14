# Credentia deployment notes

Credentia is built with Vite and includes an Express server entry point plus Vercel API handlers.

## Vercel

The repository includes `vercel.json` rewrites and handlers under `api/`. Configure the project environment variables in Vercel before relying on Supabase or provider-backed features.

The Vite client build is produced by:

```bash
npm run build
```

The repository's `vercel.json` rewrites application routes to `index.html` and routes API paths under `/api` to the corresponding API endpoints.

## Node server

The checked-in `server.ts` entry point starts Express on port 3000. In development it mounts Vite middleware; in production it serves the built `dist` directory.

```bash
npm install
npm run build
npm start
```

The current server entry point uses a fixed port value of 3000. Configure the hosting platform accordingly or adapt the server in a separate code change.

## Before deploying

- Configure the correct Supabase project and verify Row Level Security policies.
- Keep all provider credentials in server-side environment variables.
- Verify each Vercel API handler is deployed to the intended runtime.
- Test account creation, login, progress persistence and sign-out with a non-production account.
- Test the learning and utility flows on mobile and desktop.
- Do not describe heuristic analysis as a definitive security scan.

# Credentia architecture

This document describes the current repository structure and the main responsibilities visible in the source.

## Runtime shape

Credentia is a React single-page application built with Vite. The Express entry point starts the local development server and serves the built client in production-style Node deployments. The repository also contains Vercel function handlers under `api/`.

```text
Browser
  │
  ▼
React application (src/App.tsx)
  ├── Learning hub and structured topic data
  ├── Security suite and browser-side analysis utilities
  ├── Login, profile, preferences and progress UI
  └── Supabase client (src/supabase.ts)
          │
          ▼
      Supabase services

Server / deployment APIs
  ├── Express entry point (server.ts)
  └── Vercel handlers (api/)
```

## Main modules

| Path | Responsibility |
| --- | --- |
| `src/App.tsx` | Main application state, navigation, authentication and view composition |
| `src/components/LearningHub.tsx` | Learning hub experience |
| `src/data/learningTopics.ts` | Structured lesson sections and quiz questions |
| `src/components/SecuritySuite.tsx` | Interactive security utility interface |
| `src/utils/analyzer.ts` | Password and phishing heuristic analysis |
| `src/utils/badges.ts` | Badge definitions and achievement checks |
| `src/supabase.ts` | Supabase client initialisation |
| `src/types.ts` | Shared learning, user and analysis types |
| `api/` | Vercel API handlers |
| `server.ts` | Express/Vite server entry point |

## Data boundaries

- Password and phishing analysis logic in `src/utils/analyzer.ts` runs in the client.
- The password score is a simple rules-based score; it is not a measured crack-time calculation.
- The phishing result is a heuristic assessment of text and URL patterns, not a reputation lookup or definitive verdict.
- Account and progress behaviour depends on the configured Supabase project and its database policies.
- Provider credentials belong in server-side environment configuration, not in browser-exposed variables.

## Deployment shape

The repository contains a Vite build, Express server entry point and Vercel API handlers. The exact runtime depends on the host configuration. See [DEPLOYMENT.md](./DEPLOYMENT.md) and [ENVIRONMENT.md](./ENVIRONMENT.md).

# Credentia environment configuration

Use this document with `.env.example`. Set values only for integrations you intend to run.

| Variable | Used by | Purpose | Exposure |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Browser app | Supabase project URL | Public client configuration |
| `VITE_SUPABASE_ANON_KEY` | Browser app | Supabase anon/public key | Public client configuration; protect data with Supabase policies |
| `OPENAI_API_KEY` | Vercel API handler | OpenAI endpoint readiness check | Server-side secret |
| `USER_GEMINI_API_KEY` | AI Studio/server integration | Gemini credential supplied through the AI Studio secret mechanism | Server-side secret |

## Local setup

1. Copy `.env.example` to `.env`.
2. Add the Supabase URL and anon key if you need account or progress features.
3. Add provider credentials only for the relevant server-side integration.
4. Keep `.env` out of Git.

## Important distinction

Variables beginning with `VITE_` are exposed to browser code at build time. Only use public client configuration there. Never put a Supabase service-role key, private OAuth secret or provider API key in a `VITE_*` variable.

The Vite configuration also contains a `process.env.GEMINI_API_KEY` compile-time mapping. The checked-in `.env.example` documents `USER_GEMINI_API_KEY` for the AI Studio secret flow. Confirm the exact secret name expected by the deployment environment before enabling that integration; do not assume the names are interchangeable.

If an integration is not configured, the related feature may be unavailable. Do not paste real credentials into issue reports or screenshots.

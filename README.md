<div align="center">

# Credentia

**A cybersecurity learning and awareness platform with practical defensive utilities.**

[**Open the live application**](https://credentia-hq.vercel.app)

</div>

---

## Overview

Credentia brings cybersecurity learning material and a set of browser-based defensive utilities into one web application. It is intended to help learners understand common security concepts and practise basic checks in a guided interface.

## What is included

- A structured cybersecurity learning area with lessons and knowledge checks.
- Learning progress and quiz-oriented interactions.
- A password-strength analysis utility.
- A phishing-awareness and URL inspection utility.
- File-integrity hashing for supported files.
- Encoding and decoding helpers for common text formats.
- A responsive interface with animated navigation and feedback.

These utilities are educational aids. They are not substitutes for professional security testing, endpoint protection or incident-response tooling.

## Technology

- React and TypeScript
- Vite
- Tailwind CSS
- Motion
- Lucide icons
- Supabase integration

## Run locally

Requirements: Node.js and npm.

```bash
git clone https://github.com/s-inbarasan/Credentia.git
cd Credentia
npm install
npm run dev
```

Open the local URL printed by Vite.

## Configuration

Use `.env.example` as the reference for the environment variables required by the current application. Configure Supabase values locally and in the deployment environment. Do not commit private keys or service-role credentials.

## Repository layout

- `src/` — application entry points, components, data and utilities
- `public/` — static assets
- `DESIGN.md` — design notes
- `CODE_OF_CONDUCT.md` — community guidelines
- `LICENSE.md` — licensing information

## Security scope

Credentia is a learning and awareness project. Its browser-based checks use heuristics and client-side processing; results should not be represented as definitive security verdicts. Review the implementation and backend policies before relying on it with real user data.

## License

See [LICENSE.md](./LICENSE.md).

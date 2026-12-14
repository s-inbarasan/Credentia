<div align="center">

<img src="https://i.ibb.co/vxtyKFgM/credentia.png" width="112" alt="Credentia logo" />

# Credentia

**Learn to recognise digital risks. Understand the tools. Build safer habits.**

[Live application](https://credentia-hq.vercel.app) · [Repository](https://github.com/s-inbarasan/Credentia) · [Portfolio](https://cook-inbarasan.vercel.app/)

</div>

<p align="center">
  <img src="https://s.wordpress.com/mshots/v1/https%3A%2F%2Fcredentia-hq.vercel.app%2F?vpw=1440&vph=900&screen_height=3600&w=1440&format=png" alt="Tall desktop capture of the fully rendered Credentia homepage" width="100%" />
</p>

---

## What is Credentia?

Credentia is a cybersecurity learning and awareness application. It combines structured learning modules with practical, browser-based utilities so users can explore common security concepts and understand everyday digital risks.

The project is designed as a learning environment—not as a replacement for a professional security product, penetration test, antivirus, or incident-response service.

## Explore the application

### 📚 Cybersecurity learning hub

The learning content is organised into topics, sections, examples and knowledge checks. The material introduces foundational ideas such as the CIA triad, security mindset, common attack patterns and defensive practices. Topic completion, quiz results and learning progress are represented in the application profile.

### 🧰 Practical security utilities

The current interface includes tools and analysis views such as:

- **Password strength estimate** — evaluates length and character variety using a local heuristic. It is an educational estimate, not a password-cracking benchmark.
- **Phishing text and URL inspection** — looks for suspicious wording, URL patterns, hosting domains and other warning signs. It can produce false positives and false negatives.
- **File and image inspection** — includes image metadata/EXIF inspection and image handling utilities.
- **Hash Lab** — calculates SHA-256 or SHA-512 digests for entered text using the browser's Web Crypto API.
- **Security suite** — groups the practical utilities into an interactive workspace.

### 👤 Accounts and learning progress

The application includes sign-in, a learner profile, preferences, progress indicators, quiz results and achievement/badge logic. Supabase is used by the application for its backend integration.

### 🤖 AI-assisted interactions

The project includes server-side API integration points for AI-assisted functionality. Availability depends on the configured provider credentials and deployment environment. A configured API endpoint should not be mistaken for a guarantee that every AI feature is enabled in every deployment.

## How the main flow fits together

1. Open the application and explore the learning or tools area.
2. Choose a learning topic or a practical utility.
3. Work through the material or provide input to a local analysis tool.
4. Review the result, explanation and suggested next steps.
5. Sign in when you want to use the account and progress features.

## Technology

| Area | Technology |
| --- | --- |
| UI | React 19, TypeScript |
| Build and development | Vite 6 |
| Styling | Tailwind CSS |
| Motion and interaction | Motion, Sonner |
| 3D visuals | Three.js, React Three Fiber, Drei |
| Icons | Lucide React |
| Backend integration | Supabase |
| Server/API | Express, Vercel Functions |
| AI integration | Google GenAI SDK and OpenAI endpoint integration |

## Run locally

### Requirements

- Node.js compatible with the project dependencies
- npm
- Supabase project credentials for backend-backed functionality
- Provider credentials only if you intend to test the corresponding AI integration

### Setup

```bash
git clone https://github.com/s-inbarasan/Credentia.git
cd Credentia
npm install
```

Create a local `.env` file using `.env.example` as a reference. Add the values required by the features you intend to run, then start the development server:

```bash
npm run dev
```

The Express/Vite development server is configured for port `3000`. Open [http://localhost:3000](http://localhost:3000).

### Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Starts the Express server with Vite middleware |
| `npm run build` | Builds the Vite client |
| `npm run preview` | Previews the Vite build |
| `npm run lint` | Runs the TypeScript compiler without emitting files |
| `npm start` | Starts the server entry point |

## Environment configuration

See [ENVIRONMENT.md](./ENVIRONMENT.md) for the environment variable reference.

At a minimum, configure the Supabase URL and public anon key if you need the connected account and progress features. Keep provider secrets server-side. Values prefixed with `VITE_` are bundled into the browser and must never contain service-role keys or private API credentials.

## Repository map

```text
Credentia/
├── api/                 # Vercel API handlers
├── assets/              # Project assets
├── electron/            # Desktop packaging/integration files
├── public/              # Static assets and policy pages
├── src/
│   ├── components/      # Learning, login, tools, profile and UI components
│   ├── data/             # Learning topics and structured content
│   ├── utils/            # Analysis, badges and shared utilities
│   ├── App.tsx           # Main application state and navigation
│   ├── supabase.ts       # Supabase client setup
│   └── types.ts          # Shared TypeScript models
├── server.ts             # Express development/production server
├── supabase_schema.sql   # Supabase schema reference
└── vite.config.ts        # Vite configuration
```

## Project documentation

- [Architecture and data flow](./ARCHITECTURE.md)
- [Environment variables](./ENVIRONMENT.md)
- [Deployment notes](./DEPLOYMENT.md)
- [Contributing guide](./CONTRIBUTING.md)
- [Security policy and reporting](./SECURITY.md)
- [Design notes](./DESIGN.md)
- [Code of conduct](./CODE_OF_CONDUCT.md)

## Accuracy and limitations

Credentia's password and phishing checks are heuristic learning aids. They do not query every breach database, prove that a password is safe, or establish that a URL is malicious or harmless. Do not paste real passwords, private documents or sensitive personal information into a public demo.

The application also contains account and backend integrations. Review the current Supabase policies, server-side environment configuration and deployment settings before using it with real user data.

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before submitting a change. Bug reports should include reproducible steps without including passwords, tokens, private records or other sensitive data.

## Security

Please do not publish vulnerability details or credentials in an issue. Follow [SECURITY.md](./SECURITY.md) for private reporting guidance.

## License

See [LICENSE.md](./LICENSE.md) for the repository's licensing terms.

---

<div align="center">

Built by **Inbarasan** · [Portfolio](https://cook-inbarasan.vercel.app/)

<a href="https://buymeacoffee.com/inbarasan"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me a Coffee" height="48" /></a>

</div>

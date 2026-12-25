import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown } from 'lucide-react';
import { navigate } from '../utils/router';
import { BUY_ME_A_COFFEE_URL, SITE_URL, SUPPORT_EMAIL } from '../utils/seo';
import { CLIENT_TOOLS_COUNT, PROXY_TOOLS_COUNT, TOOLS_REGISTRY } from '../data/toolsRegistry';
import { TOTAL_ARSENAL_COLLECTIONS, TOTAL_ARSENAL_PROJECTS } from '../data/homeHighlights';
import mcpManifest from '../data/mcpManifest.generated.json';
import { BackButton, InlineAlert, StatusBadge } from '../components/ui/WorkbenchUI';
import { cn } from '../utils/cn';

const FAQ_ITEMS = [
  {
    q: 'Are my files or pasted secrets ever uploaded to a server?',
    a: `No for ${CLIENT_TOOLS_COUNT} of our ${TOOLS_REGISTRY.length} tools and the Universal File Drop. Those utilities execute strictly inside your browser memory (RAM) using standard Web APIs. Only the HTTP Header Analyzer and DNS Inspector use stateless proxies to fetch public internet responses that browsers cannot request directly due to CORS.`,
  },
  {
    q: 'Do I need an account or API key to use Credentia?',
    a: 'No. Every tool works immediately with no sign-up, no tracking cookies, and no API keys required.',
  },
  {
    q: 'What is saved in my browser?',
    a: 'Only two optional preferences are stored in localStorage: your selected theme mode (credentia_theme_v1) and any tool IDs you explicitly pin (credentia_pinned_tools_v1). You can clear pinned tools anytime from the Tools Directory.',
  },
  {
    q: 'Why did the Header Analyzer or DNS Inspector return HTTP 403?',
    a: 'Our stateless proxies block private IP ranges (RFC 1918), loopback addresses, link-local ranges, IPv6 unique-local addresses, and cloud metadata endpoints to prevent SSRF abuse. Only publicly routable domains and HTTP/HTTPS URLs are permitted.',
  },
  {
    q: 'Can I use Credentia offline?',
    a: 'Yes, once visited, safe static assets are cached by the service worker so client-side tools and the offline fallback page continue working cleanly. Live HTTP header and DNS checks require an internet connection.',
  },
  {
    q: 'What file size limits apply to dropped files?',
    a: 'The Universal File Drop enforces a 25 MB per-file limit so mobile and desktop browsers stay fast and avoid running out of tab memory.',
  },
  {
    q: 'How does the optional local MCP server stay secure?',
    a: 'credentia-mcp runs locally over STDIO pipes with zero listening network port by default. Filesystem access is restricted to --workspace via realpath containment, writes are disabled unless launched with --allow-writes and called with confirmed: true, live network checks enforce SSRF protections (and can be disabled via --no-network), and opt-in Streamable HTTP binds to 127.0.0.1 with mandatory Bearer token auth.',
  },
];

export const SecurityPage: React.FC = () => (
  <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
    <BackButton fallback="/" />
    <header data-hero-item className="space-y-2 pb-6 border-b border-hairline">
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
        Security Practices
      </div>
      <h1 className="fluid-page-title font-semibold text-ink">
        Security &amp; Boundaries
      </h1>
      <p className="text-sm text-ink-3 leading-relaxed">
        Credentia minimizes risk by keeping almost every operation inside the browser tab and strictly hardening the stateless network helpers.
      </p>
    </header>

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div className="rounded-md border border-hairline bg-surface p-4 space-y-1">
        <div className="font-mono text-lg font-semibold text-ink">{CLIENT_TOOLS_COUNT} / {TOOLS_REGISTRY.length}</div>
        <div className="text-xs text-ink-muted">Browser-only tools (zero upload)</div>
      </div>
      <div className="rounded-md border border-hairline bg-surface p-4 space-y-1">
        <div className="font-mono text-lg font-semibold text-ink">{PROXY_TOOLS_COUNT} Endpoints</div>
        <div className="text-xs text-ink-muted">Stateless, rate-limited proxies</div>
      </div>
      <div className="rounded-md border border-hairline bg-surface p-4 space-y-1">
        <div className="font-mono text-lg font-semibold text-ink">0 Databases</div>
        <div className="text-xs text-ink-muted">No accounts, sessions, or payload logs</div>
      </div>
    </div>

    <div className="space-y-6 text-sm text-ink-3 leading-relaxed">
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">Client-side isolation</h2>
        <p>
          Cryptographic operations use the browser’s native <code className="font-mono text-xs text-ink-2">Web Crypto API</code> and CSPRNG (<code className="font-mono text-xs text-ink-2">crypto.getRandomValues</code>). SVG previews are sanitized and rendered inside isolated <code className="font-mono text-xs text-ink-2">&lt;img src="data:image/svg+xml..."&gt;</code> tags so embedded scripts can never execute.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">SSRF-hardened stateless proxies</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong className="text-ink">/api/check-headers:</strong> Validates scheme (HTTP/HTTPS only), rejects embedded credentials, resolves DNS and checks IPv4/IPv6 ranges before fetching, validates redirects manually, discards response bodies, and rate limits per IP.</li>
          <li><strong className="text-ink">/api/dns:</strong> Allowlists standard DNS record types, blocks private/local names, and forwards directly to Cloudflare DNS-over-HTTPS with strict timeouts.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">HTTP security headers &amp; service worker rules</h2>
        <p>
          Responses include strict <code className="font-mono text-xs text-ink-2">Content-Security-Policy</code>, <code className="font-mono text-xs text-ink-2">X-Content-Type-Options: nosniff</code>, <code className="font-mono text-xs text-ink-2">Referrer-Policy</code>, <code className="font-mono text-xs text-ink-2">Permissions-Policy</code>, and HSTS headers. The optional service worker caches only static public assets and never caches <code className="font-mono text-xs text-ink-2">/api/*</code> requests or user inputs.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">Local MCP server sandboxing (credentia-mcp)</h2>
        <p>
          The optional local MCP server uses STDIO by default (no open TCP port), enforces approved <code className="font-mono text-xs text-ink-2">--workspace</code> realpath containment with symlink-escape blocking, disables writes unless both <code className="font-mono text-xs text-ink-2">--allow-writes</code> and <code className="font-mono text-xs text-ink-2">confirmed: true</code> are supplied, creates timestamped backups before modifying files, redacts secrets in stderr logs, and requires a 16+ char <code className="font-mono text-xs text-ink-2">CREDENTIA_MCP_TOKEN</code> when opting into local Streamable HTTP.
        </p>
      </section>

      <InlineAlert tone="safe" title="Responsible disclosure">
        Found a vulnerability or bypass? Email{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="underline font-medium text-ink">
          {SUPPORT_EMAIL}
        </a>{' '}
        with reproduction steps.
      </InlineAlert>
    </div>
  </article>
);

export const AboutPage: React.FC = () => (
  <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
    <BackButton fallback="/" />
    <header data-hero-item className="space-y-2 pb-6 border-b border-hairline">
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
        About
      </div>
      <h1 className="fluid-page-title font-semibold text-ink">
        Built for fast, private everyday &amp; security work
      </h1>
    </header>

    <div className="space-y-5 text-sm text-ink-3 leading-relaxed">
      <p>
        Credentia is an independent web utility workbench created to replace ad-heavy, account-gated converter sites with one clean, predictable workspace. Whether you need to inspect an X.509 certificate, audit HTTP headers, convert JSON to CSV, compress an image, or compare two drafts of text, the job should finish in seconds without uploading private files to strangers.
      </p>
      <p>
        The platform pairs a sharp monochrome-and-red interface (with System, Light, and Dark modes) with transparent execution boundaries: every tool states clearly whether it runs in browser RAM or through one of two stateless live-check proxies.
      </p>
      <div className="pt-4 border-t border-hairline flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/tools')}
          className="rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]"
        >
          Explore all {TOOLS_REGISTRY.length} tools
        </button>
        <button
          type="button"
          onClick={() => navigate('/contact')}
          className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 cursor-pointer min-h-[40px]"
        >
          Get in touch
        </button>
      </div>
    </div>
  </article>
);

export const ContactPage: React.FC = () => (
  <article className="mx-auto w-full max-w-3xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
    <BackButton fallback="/" />
    <header className="space-y-2 pb-6 border-b border-hairline">
      <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
        Contact &amp; Feedback
      </div>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
        Reach the Credentia maintainer
      </h1>
      <p className="text-sm text-ink-3 leading-relaxed">
        Bug reports, tool requests, security disclosures, and feedback are always welcome.
      </p>
    </header>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="rounded-lg border border-hairline bg-surface p-5 space-y-2.5">
        <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Email</div>
        <h2 className="text-sm font-semibold text-ink">Direct Email</h2>
        <p className="text-xs text-ink-muted leading-relaxed">
          For support, bug reports, security disclosures, or general inquiries.
        </p>
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-accent-ink hover:underline break-all"
        >
          {SUPPORT_EMAIL}
        </a>
      </div>

      <div className="rounded-lg border border-hairline bg-surface p-5 space-y-2.5">
        <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Support</div>
        <h2 className="text-sm font-semibold text-ink">Support Credentia</h2>
        <p className="text-xs text-ink-muted leading-relaxed">
          Credentia stays free and ad-free. If the workbench saves you time, you can support ongoing development.
        </p>
        <a
          href={BUY_ME_A_COFFEE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-ink hover:underline"
        >
          <span>Buy Me a Coffee</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  </article>
);

export const SupportPage: React.FC = () => (
  <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
    <BackButton fallback="/" />
    <header className="space-y-2 pb-6 border-b border-hairline">
      <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
        Support &amp; Troubleshooting
      </div>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
        Common issues &amp; quick fixes
      </h1>
    </header>

    <div className="space-y-4 text-sm text-ink-3 leading-relaxed">
      <div className="rounded-lg border border-hairline bg-surface p-5 space-y-2">
        <h2 className="text-sm font-semibold text-ink">Clipboard paste button blocked</h2>
        <p className="text-xs text-ink-muted">
          Some browsers restrict <code className="font-mono">navigator.clipboard.readText()</code> without permission. Press <code className="font-mono">Ctrl+V</code> (Windows/Linux) or <code className="font-mono">Cmd+V</code> (macOS) directly on the homepage or Tools Directory instead.
        </p>
      </div>
      <div className="rounded-lg border border-hairline bg-surface p-5 space-y-2">
        <h2 className="text-sm font-semibold text-ink">Live Header / DNS check failed or rate-limited</h2>
        <p className="text-xs text-ink-muted">
          Ensure the target uses a publicly reachable domain (not localhost or a private IP). Rate limits reset automatically after 60 seconds.
        </p>
      </div>
      <div className="rounded-lg border border-hairline bg-surface p-5 space-y-2">
        <h2 className="text-sm font-semibold text-ink">Large file rejected</h2>
        <p className="text-xs text-ink-muted">
          Universal File Drop caps individual files at 25 MB to keep browser memory stable across phones, tablets, and laptops.
        </p>
      </div>
    </div>

    <div className="flex flex-wrap gap-3 pt-4 border-t border-hairline">
      <button
        type="button"
        onClick={() => navigate('/faq')}
        className="rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[40px]"
      >
        Browse FAQ
      </button>
      <a
        href={`mailto:${SUPPORT_EMAIL}`}
        className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 min-h-[40px]"
      >
        Email Support
      </a>
    </div>
  </article>
);

export const ChangelogPage: React.FC = () => {
  const entries = [
    {
      date: 'December 2026',
      tag: 'Security & Media',
      title: 'Web Vulnerability Master & ASCII Pixel Studio (65 Web Tools, 58 Arsenal, 63 MCP)',
      items: [
        'Added Web Vulnerability Master (/tools/web-vuln-master) with single URL input, Passive/Standard/Authorized Active profiles, HTTPX/DNSX/TLS/Katana-lite/Retire.js/CORS checks, all 6 non-destructive TASMAC-class risk checks (zero OTP/SMS/transactions), live terminal output, and JSON/CSV/printable HTML-PDF export.',
        'Added ASCII Pixel Studio (/tools/ascii-pixel-studio) integrating avishek-coding/Ascii-Pixel (eye.py mono MINMAX & colour_eye.py RGB) with genuine eye.mp4 before/after demo, live HTML5 Canvas preview, aspect presets, pure-TS animated GIF89a/PNG/video export, and optional isolated Local Engine Python venv.',
        'Added dnsx, Retire.js, and Ascii-Pixel to Security Arsenal (58/58 Local Engine adapter parity) and registered security.web_vuln_master in MCP (63 tools, 7 browser-only).',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Media & Local Engine',
      title: 'Social Media Viewer & Downloader + yt-dlp Integration (63 Web Tools, 55 Arsenal, 62 MCP)',
      items: [
        'Added View & Download Social Media Posts (/tools/social-media-downloader) under Images, Video & Audio supporting public YouTube, Instagram, X (Twitter), Facebook, TikTok, Vimeo, and Reddit URLs.',
        'Renders official sandboxed embeds (zero raw HTML injection, strict CSP frame-src allowlist) paired with a CDN-allowlisted streaming download proxy (25 MB cap, zero open-proxy risk), copyable yt-dlp presets, and Universal File Drop URL detection.',
        'Added yt-dlp to Security Arsenal (55/55 Local Engine adapter parity), added authenticated loopback /v1/media/inspect & /v1/media/download engine routes, added files.social_media_inspect MCP tool (62 MCP tools), and removed unused repository files.',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Intel & OSINT',
      title: 'IP, Phone, Email & Exposure Intelligence Collection (62 Web Tools, 54 Arsenal, 61 MCP)',
      items: [
        'Added 4 non-AI defensive intelligence workspaces under the new IP, Phone & Email Intel category: IP Intelligence, Phone Intelligence (100% offline libphonenumber-js/max), Email Intelligence (55,000+ disposable domain DB, MX/SPF/DKIM/DMARC/RDAP/SURBL/breach catalog), and Exposure Intelligence.',
        'Added the 11th Security Arsenal collection (IP, Phone & Email Intelligence) featuring ipinfo CLI, ProjectDiscovery asnmap, PhoneInfoga, and theHarvester with matching Local Engine adapters (54/54 parity) and 4 MCP tools (security.ip_intel, security.phone_intel, security.email_intel, security.exposure_intel).',
        'Extended Universal File Drop paste auto-detection for IPv4/IPv6 addresses, email addresses, and international phone numbers.',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Discovery & Performance',
      title: 'Agentic Resource Discovery (ARD), Static Prerendering & Route Code Splitting',
      items: [
        'Added /.well-known/ard.json (ARD v1 spec), /.well-known/mcp-server-card.json, Link rel="ard" headers, <link rel="ard">, and Agentmap directive in robots.txt.',
        'Added X-Frame-Options: SAMEORIGIN and CSP frame-ancestors \'self\' while preserving loopback Local Engine connectivity.',
        'Added build-time static homepage HTML prerendering, route-level React.lazy() code splitting, trimmed unused IBM Plex Sans 700 font weight, and fluid CSS clamp() responsiveness.',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Local Engine & OSINT',
      title: 'Zero-Config Local Engine v1.1.0, Antigravity & Osintgram Base Mode (GPL-3.0)',
      items: [
        'Launched Credentia Local Engine v1.1.0 (/engine) with ephemeral 256-bit Bearer tokens, rate limiting, live CPU/RAM/disk metrics, browser Web Worker Lab, and one-command launchers (engine.ps1 / engine.sh).',
        'Integrated Datalux/Osintgram in Base mode only (29 commands, zero Ollama/AI) under the OSINT & Social Media Intelligence Arsenal collection (/arsenal/osintgram).',
        'Replaced Gemini CLI with Google Antigravity (CLI & Desktop App) across the AI Integrations Hub and mcp-sync workflow (52 MCP tools across 8 namespaces).',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Security Arsenal',
      title: '50 Open-Source Security Projects Across 10 Collections + 3 Research Tools',
      items: [
        'Launched /arsenal covering 50 actively maintained open-source security projects with verified repositories, licenses, local logos, and safe authorized command builders.',
        'Added SBOM Analyzer, SARIF Report Viewer, and YARA Rule Linter (expanding the web workbench to 53 utilities: 51 on-device + 2 stateless proxies).',
      ],
    },
    {
      date: 'December 2026',
      tag: 'MCP Hub',
      title: 'Universal AI Agent & MCP Integration Hub',
      items: [
        'Launched the zero-dependency credentia-mcp server exposing 52 functional tools across 8 namespaces over STDIO (default) and opt-in authenticated Streamable HTTP.',
        'Added dedicated hub routes: /integrations, /integrations/mcp, /integrations/clients/:client (18 verified client guides), /integrations/troubleshooting, and /integrations/changelog.',
        'Added SHA-256 canonical capability manifest syncing (mcp/compatibility-manifest.json) and safe cross-platform setup scripts (setup.mjs, install.ps1, install.sh) with backups and merge preservation.',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Utilities',
      title: '50 Web Tools, Technical Terms, Quick Find & Direct Sharing',
      items: [
        'Added 4 advanced on-device tools: WireGuard Config Generator, JWT Signer & Verifier, DNSSEC DS Record Calculator, and PBKDF2 Key Derivation Lab.',
        'Added technicalTerm labels across all tool cards and upgraded Quick Find (/ and Cmd/Ctrl+K) plus direct Share links.',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Launch Polish',
      title: 'Brand Identity, SEO Routes, Documentation & Mobile Responsiveness',
      items: [
        'Introduced the original geometric Credentia red emblem, SVG lockups, favicons, PWA icons, and Open Graph social image.',
        'Expanded dedicated SEO routes: /categories/*, /docs, /docs/getting-started, /docs/tools/*, /security, /about, /contact, /support, /changelog, /faq, /ai, and /offline.',
        'Added generated /sitemap.xml, /robots.txt, /llms.txt, /llms-full.txt, /manifest.webmanifest, and safe static-asset service worker.',
        'Redesigned Universal File Drop detected-tool suggestions into a crisp responsive list for mobile, tablet, and desktop.',
        'Removed the standalone Architecture page and tightened mobile/tablet layouts across tool tables, forms, and segmented controls.',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Design System',
      title: 'Monochrome + Red Theme Engine (System / Light / Dark)',
      items: [
        'Migrated the entire application and static legal pages from blue accents to a balanced black, white, and red design system.',
        'Added zero-flash initial theme boot script, live OS preference listener, cross-tab sync, and persistent theme switcher.',
      ],
    },
    {
      date: 'December 2026',
      tag: 'Utilities',
      title: 'Universal File Drop & 46 Total Tools',
      items: [
        'Added drag-and-drop, browse, and Ctrl/Cmd+V paste detection across images, PDF, CSV, JSON, ZIP, SVG, audio, text, URLs, JWTs, and certificates.',
        'Added 12 everyday on-device utilities bringing the workbench to 44 client-side tools and 2 stateless live-check proxies.',
      ],
    },
  ];

  return (
    <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
      <BackButton fallback="/" />
      <header className="space-y-2 pb-6 border-b border-hairline">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
          Changelog
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
          Product updates
        </h1>
      </header>

      <div className="space-y-6">
        {entries.map((entry) => (
          <section key={entry.title} className="rounded-lg border border-hairline bg-surface p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="info">{entry.tag}</StatusBadge>
              <span className="font-mono text-xs text-ink-muted">{entry.date}</span>
            </div>
            <h2 className="text-base font-semibold text-ink">{entry.title}</h2>
            <ul className="space-y-2 text-xs sm:text-sm text-ink-3">
              {entry.items.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 bg-accent shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </article>
  );
};

export const FaqPage: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  return (
    <article className="mx-auto w-full max-w-3xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
      <BackButton fallback="/" />
      <header className="space-y-2 pb-6 border-b border-hairline">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
          FAQ
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
          Frequently asked questions
        </h1>
      </header>

      <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface overflow-hidden">
        {FAQ_ITEMS.map((item, idx) => {
          const open = openIndex === idx;
          return (
            <div key={item.q}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenIndex(open ? null : idx)}
                className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-surface-raised transition-colors cursor-pointer"
              >
                <span className="text-sm font-medium text-ink">{item.q}</span>
                <ChevronDown
                  className={cn(
                    'w-4 h-4 text-ink-muted shrink-0 transition-transform',
                    open && 'rotate-180 text-accent-ink'
                  )}
                />
              </button>
              {open && (
                <div className="px-5 pb-4 text-xs sm:text-sm text-ink-3 leading-relaxed">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </article>
  );
};

export const AiInfoPage: React.FC = () => {
  const resources = [
    { path: '/.well-known/ard.json', desc: 'Agentic Resource Discovery (ARD v1) JSON catalog indexing verified Credentia endpoints and schemas.' },
    { path: '/.well-known/mcp-server-card.json', desc: 'Machine-readable server card describing local credentia-mcp transports and namespaces.' },
    { path: '/llms.txt', desc: 'Concise structured summary of Credentia web tools, Security Arsenal (incl. Osintgram Base mode), Local Engine, MCP server, and privacy boundaries.' },
    { path: '/llms-full.txt', desc: `Expanded factual documentation listing all ${TOOLS_REGISTRY.length} web tools, ${TOTAL_ARSENAL_PROJECTS} Security Arsenal projects across ${TOTAL_ARSENAL_COLLECTIONS} collections, Local Engine v1.1.0, and ${mcpManifest.totalMcpTools} MCP tools.` },
    { path: '/integrations/mcp', desc: 'Credentia MCP Server architecture, compatibility manifest, and 18 client setup guides (including Antigravity, Codex, Claude, Cursor).' },
    { path: '/arsenal/osintgram', desc: 'Osintgram (Datalux/Osintgram, GPL-3.0) Base-mode integration under OSINT & Social Media Intelligence.' },
    { path: '/engine', desc: 'Credentia Local Engine console, Web Worker Lab, and release manifest (/engine-manifest.json).' },
    { path: '/sitemap.xml', desc: 'Automatically generated XML sitemap of all canonical public URLs.' },
    { path: '/robots.txt', desc: 'Search engine and AI crawler directives referencing both the ARD Agentmap and XML sitemap.' },
    { path: '/manifest.webmanifest', desc: 'Web app identity, theme colors, and installable PWA icons.' },
  ];

  return (
    <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
      <BackButton fallback="/" />
      <header className="space-y-2 pb-6 border-b border-hairline">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">
          AI &amp; Search Discoverability
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
          Crawler &amp; AI system reference
        </h1>
        <p className="text-sm text-ink-3 leading-relaxed">
          Official machine-readable files summarizing {SITE_URL} accurately without hallucinated features or claims.
        </p>
      </header>

      <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface overflow-hidden">
        {resources.map((res) => (
          <a
            key={res.path}
            href={res.path}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start justify-between gap-4 p-5 hover:bg-surface-raised transition-colors group"
          >
            <div className="space-y-1 min-w-0">
              <div className="font-mono text-sm font-semibold text-accent-ink">{res.path}</div>
              <p className="text-xs sm:text-sm text-ink-3 leading-relaxed">{res.desc}</p>
            </div>
            <ArrowRight className="w-4 h-4 text-ink-subtle group-hover:text-accent-ink shrink-0 mt-1" />
          </a>
        ))}
      </div>
    </article>
  );
};

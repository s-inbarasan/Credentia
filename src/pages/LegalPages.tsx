import React from 'react';
import { navigate } from '../utils/router';
import { CLIENT_TOOLS_COUNT, PROXY_TOOLS_COUNT, TOOLS_REGISTRY } from '../data/toolsRegistry';
import { BackButton } from '../components/ui/WorkbenchUI';

export const PrivacyPage: React.FC = () => (
  <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
    <BackButton fallback="/" />
    <header data-hero-item className="space-y-2 pb-6 border-b border-hairline">
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
        Legal Documentation
      </div>
      <h1 className="fluid-page-title font-semibold text-ink">
        Privacy Policy
      </h1>
      <p className="text-xs font-mono text-ink-muted">
        Last updated: December 21, 2026 · Zero-Retention Workbench Model
      </p>
    </header>

    <div className="space-y-6 text-sm text-ink-3 leading-relaxed">
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">1. No Accounts, Databases, or Tracking Cookies</h2>
        <p>
          Credentia does not offer user accounts, does not collect email addresses or payment information, does not operate an application database, and does not set advertising or analytics tracking cookies. If you choose to pin favorite tools, only the selected tool identifiers are saved locally inside your browser under <code className="font-mono text-xs text-ink-2">localStorage</code> (<code className="font-mono text-xs text-ink-2">credentia_pinned_tools_v1</code>) and can be cleared at any time.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">2. Client-Side Tool Processing ({CLIENT_TOOLS_COUNT} of {TOOLS_REGISTRY.length} Web Tools &amp; Universal File Drop)</h2>
        <p>
          Files, images, PDFs, ZIP archives, SVGs, audio clips, CSV/JSON data, or text pasted into the Universal File Drop stay solely inside browser memory (RAM) and are never uploaded. All {CLIENT_TOOLS_COUNT} on-device web utilities — including file &amp; media converters, text counters/diffs, UUID/timestamp/cron tools, password analysis, hashing/HMAC, PBKDF2 KDF lab, AES-256-GCM encryption, WireGuard config generation, Web Crypto keypairs, TOTP codes, SSH &amp; X.509 inspection, DNSSEC DS calculation, encoding/decoding, port reference, CIDR math, CORS analysis, HTTP linting, URL checks, Punycode decoding, email forensics, SPF/DMARC/MTA-STS building, IOC extraction, browser privacy audit, EXIF cleaning, checksums, steganography, log analysis, binary inspection, CSP/SRI, SBOM/SARIF/YARA tools, CVSS scoring, OAuth PKCE, sshd_config auditing, secret scanning, code scanning, regex testing, JWT inspection, and JWT signing — run locally inside your browser tab.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">3. Stateless Live-Check &amp; Media Proxy Endpoints ({PROXY_TOOLS_COUNT} Tools)</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong className="text-ink">HTTP Security Header Analyzer (`/api/check-headers`):</strong> The target URL you submit is fetched server-side to bypass browser CORS restrictions. Only response status codes, redirect metadata, and HTTP headers are returned. Response bodies are discarded immediately and not stored by the application.
          </li>
          <li>
            <strong className="text-ink">DNS &amp; Email Auth / TLS Auditors (`/api/dns`, `/api/tools/dns-ssl`):</strong> Domain queries are forwarded to Cloudflare DNS-over-HTTPS or Node.js DNS/TLS without persistence.
          </li>
          <li>
            <strong className="text-ink">IP, Email &amp; Exposure Intelligence (`/api/tools/ip-intel`, `/api/tools/email-intel`, `/api/tools/exposure-intel`):</strong> Public IP/domain/email lookups query free public registries (RDAP, Team Cymru, GeoIP, DNSBLs, Shodan InternetDB, HIBP catalog, and opt-in XposedOrNot v1). Private IPs remain offline; Phone Intelligence runs 100% locally in browser memory.
          </li>
          <li>
            <strong className="text-ink">Dependency Advisory Checker &amp; Ephemeral Webhook (`/api/tools/dependency-audit`, `/api/tools/webhook/:sessionId`):</strong> Dependency manifests are checked statelessly against OSV.dev; ephemeral webhook sessions live only in short-lived memory and expire automatically.
          </li>
          <li>
            <strong className="text-ink">Social Media Post Viewer &amp; Downloader (`/api/tools/social-media`):</strong> Fetches official public oEmbed metadata or capped OpenGraph head tags for supported public post URLs and streams allowlisted media CDN previews/downloads (25 MB cap, zero retention). Embedded players load directly from the official platform domains in sandboxed iframes.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">4. Rate Limiting & Operational Infrastructure</h2>
        <p>
          To protect the proxy endpoints from abuse, the server temporarily tracks request counts per IP address in memory using short fixed windows (resetting automatically every minute). Standard web hosting platforms and upstream DNS resolvers may maintain transient operational logs under their own policies.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">5. Optional Local MCP Server &amp; Credentia Local Engine</h2>
        <p>
          If you voluntarily install and launch Credentia’s local Model Context Protocol (MCP) server (<code className="font-mono text-xs text-ink-2">credentia-mcp</code>) or <strong className="text-ink">Credentia Local Engine</strong> for Security Arsenal adapters and Osintgram Base mode, execution runs solely on your machine over STDIO pipes or authenticated loopback HTTP (<code className="font-mono text-xs text-ink-2">127.0.0.1</code>) with zero telemetry sent to Credentia. Local credentials (such as Osintgram HikerAPI keys or isolated sessions stored under <code className="font-mono text-xs text-ink-2">0600</code> file permissions) and research dossiers remain strictly on your device and are never transmitted to the hosted website. Outputs passed to third-party AI clients or upstream OSINT APIs remain subject to those providers’ policies.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">6. Browser Local Fonts</h2>
        <p>
          Interface typography (`IBM Plex Sans` and `JetBrains Mono`) is loaded from Google Fonts. Your browser may send standard HTTPS request headers to Google’s font CDN when downloading those stylesheets.
        </p>
      </section>

      <div className="pt-6 border-t border-hairline flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/terms')}
          className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2 transition-colors cursor-pointer min-h-[38px]"
        >
          Read Terms of Use
        </button>
        <button
          type="button"
          onClick={() => navigate('/security')}
          className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised text-ink-3 hover:text-ink text-xs font-medium px-4 py-2 transition-colors cursor-pointer min-h-[38px]"
        >
          Security Practices
        </button>
      </div>
    </div>
  </article>
);

export const TermsPage: React.FC = () => (
  <article className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 space-y-8">
    <BackButton fallback="/" />
    <header data-hero-item className="space-y-2 pb-6 border-b border-hairline">
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
        Legal Documentation
      </div>
      <h1 className="fluid-page-title font-semibold text-ink">
        Terms of Use
      </h1>
      <p className="text-xs font-mono text-ink-muted">
        Last updated: December 21, 2026
      </p>
    </header>

    <div className="space-y-6 text-sm text-ink-3 leading-relaxed">
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">1. Authorized Defensive Use Only</h2>
        <p>
          Credentia is provided strictly for defensive security assessment, system hardening, educational inspection, and diagnostics on systems and domains you own or have explicit authorization to evaluate.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">2. Prohibited Conduct</h2>
        <p>
          You may not use the proxy endpoints (`/api/check-headers`, `/api/dns`, `/api/tools/*`) to attempt access to private networks, loopback services, cloud metadata addresses, or restricted internal infrastructure, nor to bypass logins, private accounts, paywalls, or DRM, flood third-party services, or evade rate limits. Only download or inspect public media you have permission to access.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">3. Informational Output & No Warranty</h2>
        <p>
          Heuristic tools — including password entropy estimates, phishing risk scoring, browser exposure weights, and static pattern scanning — provide guidance only. They do not guarantee complete detection or legal compliance, and the platform is provided &ldquo;as is&rdquo; without warranties of uninterrupted availability or absolute accuracy.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">4. Key Management Responsibility</h2>
        <p>
          When using cryptographic utilities such as AES-256-GCM encryption, WireGuard key generation, or TOTP verification, you are solely responsible for securing and backing up your passphrases and secrets. Credentia cannot recover lost keys or encrypted data because nothing is stored server-side.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">5. Local MCP Server, Local Engine &amp; Authorized OSINT Responsibility</h2>
        <p>
          When running the optional local <code className="font-mono text-xs text-ink-2">credentia-mcp</code> server or Credentia Local Engine (including Osintgram Base mode), you are responsible for keeping execution strictly within authorized public-information research and systems you own or have permission to assess, safeguarding local loopback tokens and credentials, reviewing actions before enabling <code className="font-mono text-xs text-ink-2">--allow-writes</code>, and never attempting private-profile bypass or unauthorized access.
        </p>
      </section>

      <div className="pt-6 border-t border-hairline flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/privacy')}
          className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2 transition-colors cursor-pointer min-h-[38px]"
        >
          Read Privacy Policy
        </button>
        <button
          type="button"
          onClick={() => navigate('/tools')}
          className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised text-ink-3 hover:text-ink text-xs font-medium px-4 py-2 transition-colors cursor-pointer min-h-[38px]"
        >
          Open Tools Directory
        </button>
      </div>
    </div>
  </article>
);

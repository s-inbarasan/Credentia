import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_INDEX = path.join(ROOT, 'dist', 'index.html');
const REGISTRY_PATH = path.join(ROOT, 'src', 'data', 'toolsRegistry.ts');
const ARSENAL_TYPES_PATH = path.join(ROOT, 'src', 'data', 'arsenalTypes.ts');
const MCP_MANIFEST_PATH = path.join(ROOT, 'mcp', 'compatibility-manifest.json');

if (!fs.existsSync(DIST_INDEX)) {
  console.error('dist/index.html not found — run vite build before prerendering.');
  process.exit(1);
}

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const regSrc = fs.readFileSync(REGISTRY_PATH, 'utf8');
const categories = [
  ...regSrc.matchAll(
    /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*shortLabel:\s*'([^']+)',\s*description:\s*'([^']+)',?\s*\}/g
  ),
].map((m) => ({ id: m[1], label: m[2], description: m[4] }));

const toolBlocks = regSrc.split(/\n  \{\s*\n    id:\s*'/).slice(1);
const tools = [];
for (const block of toolBlocks) {
  const id = block.match(/^([^']+)'/)?.[1];
  const name = block.match(/name:\s*'([^']+)'/)?.[1];
  const desc = block.match(/description:\s*'([^']+)'/)?.[1];
  const mode = block.match(/executionMode:\s*'([^']+)'/)?.[1];
  const featured = /featured:\s*true/.test(block);
  if (id && name && desc && mode) {
    tools.push({ id, name, desc, mode, featured });
  }
}

const clientCount = tools.filter((t) => t.mode === 'client').length;
const proxyCount = tools.filter((t) => t.mode === 'stateless-proxy').length;
const featuredTools = tools.filter((t) => t.featured).slice(0, 12);

const arsenalTypesSrc = fs.readFileSync(ARSENAL_TYPES_PATH, 'utf8');
const arsenalCats = [
  ...arsenalTypesSrc.matchAll(
    /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*shortLabel:\s*'([^']+)',\s*description:\s*'([^']+)',?\s*\}/g
  ),
].map((m) => ({ id: m[1], label: m[2] }));

let arsenalProjectCount = 0;
for (const file of ['arsenalPartA.ts', 'arsenalPartB.ts']) {
  const full = path.join(ROOT, 'src', 'data', file);
  if (!fs.existsSync(full)) continue;
  const content = fs.readFileSync(full, 'utf8');
  arsenalProjectCount += content.split(/\n  \{\s*\n    slug:\s*'/).slice(1).length;
}

const mcpManifest = fs.existsSync(MCP_MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(MCP_MANIFEST_PATH, 'utf8'))
  : { totalMcpTools: 62, clientCompatibility: [] };

const mcpClients = (mcpManifest.clientCompatibility || []).slice(0, 8);

const prerenderedHtml = `<div class="min-h-screen bg-canvas text-ink flex flex-col">
  <header class="sticky top-0 z-40 h-16 border-b border-hairline bg-header-bar">
    <div class="fluid-container flex h-full items-center justify-between gap-3">
      <a href="/" class="inline-flex items-center gap-2 font-mono text-sm font-semibold text-ink tracking-wider shrink-0">CREDENTIA</a>
      <nav aria-label="Primary navigation" class="hidden lg:flex items-center gap-2 text-xs text-ink-3">
        <a href="/" class="hover:text-ink whitespace-nowrap">Overview</a>
        <a href="/tools" class="hover:text-ink whitespace-nowrap">Tools</a>
        <a href="/docs" class="hover:text-ink whitespace-nowrap">Docs</a>
        <a href="/arsenal" class="hover:text-ink whitespace-nowrap">Arsenal</a>
        <a href="/engine" class="hover:text-ink whitespace-nowrap">Engine</a>
        <a href="/integrations" class="hover:text-ink whitespace-nowrap">Integrations</a>
        <a href="/security" class="hover:text-ink whitespace-nowrap">Security</a>
        <a href="/privacy" class="hover:text-ink whitespace-nowrap">Privacy</a>
      </nav>
    </div>
  </header>
  <main id="main-content" class="flex-1 w-full min-w-0">
    <section class="border-b border-hairline bg-workbench-grid hero-viewport">
      <div class="fluid-container py-6 lg:py-10 space-y-5">
        <p class="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-ink">Security, Developer &amp; File Workbench</p>
        <h1 class="text-3xl sm:text-4xl lg:text-[44px] font-semibold tracking-tight text-ink leading-[1.1] max-w-3xl">Drop a file, pick a tool, finish the job privately.</h1>
        <p class="text-sm sm:text-base text-ink-3 leading-relaxed max-w-2xl">${tools.length} everyday file, media, text, developer, and security utilities in one clean workspace. ${clientCount} run completely in your browser with zero uploads; ${proxyCount} optional stateless tools inspect live headers, DNS/TLS, IP/email/exposure intel, OSV advisories, and webhooks.</p>
        <div class="flex flex-wrap items-center gap-3">
          <a href="/tools" class="inline-flex items-center rounded-md bg-accent text-on-accent font-semibold text-sm px-5 py-2.5 min-h-[44px]">Browse ${tools.length} tools</a>
          <a href="/docs/getting-started" class="inline-flex items-center rounded-md border border-strong bg-surface text-ink font-medium text-sm px-5 py-2.5 min-h-[44px]">Getting started</a>
          <a href="/arsenal" class="inline-flex items-center rounded-md border border-hairline bg-surface text-ink-2 font-medium text-sm px-4 py-2.5 min-h-[44px]">Security Arsenal</a>
        </div>
        <dl class="grid grid-cols-3 gap-4 pt-5 border-t border-hairline max-w-xl">
          <div><dt class="text-xs text-ink-muted">Run on your device</dt><dd class="font-mono text-lg font-semibold text-ink">${clientCount} / ${tools.length}</dd></div>
          <div><dt class="text-xs text-ink-muted">Stateless live checks</dt><dd class="font-mono text-lg font-semibold text-ink">${proxyCount} Tools</dd></div>
          <div><dt class="text-xs text-ink-muted">Stays in browser RAM</dt><dd class="font-mono text-lg font-semibold text-ink">0 Uploads</dd></div>
        </dl>
      </div>
    </section>
    <section class="border-b border-hairline">
      <div class="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <h2 class="text-2xl font-semibold tracking-tight text-ink">Seven clear tool categories</h2>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          ${categories.map((c) => `<a href="/categories/${esc(c.id)}" class="rounded-md border border-hairline bg-surface p-5 block space-y-2"><h3 class="text-sm font-semibold text-ink">${esc(c.label)}</h3><p class="text-xs text-ink-muted leading-relaxed">${esc(c.description)}</p></a>`).join('')}
        </div>
      </div>
    </section>
    <section class="border-b border-hairline bg-surface-inset/70">
      <div class="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <h2 class="text-2xl font-semibold tracking-tight text-ink">Featured everyday &amp; security tools</h2>
        <ul class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          ${featuredTools.map((t) => `<li><a href="/tools/${esc(t.id)}" class="rounded-md border border-hairline bg-surface p-4 block space-y-1.5"><h3 class="text-sm font-semibold text-ink">${esc(t.name)}</h3><p class="text-xs text-ink-muted leading-relaxed">${esc(t.desc)}</p></a></li>`).join('')}
        </ul>
      </div>
    </section>
    <section class="border-b border-hairline">
      <div class="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 space-y-4">
        <h2 class="text-2xl font-semibold tracking-tight text-ink">AI Agent &amp; MCP Ecosystem</h2>
        <p class="text-sm text-ink-3 max-w-2xl">Zero-dependency local MCP server (credentia-mcp) exposing ${mcpManifest.totalMcpTools} tools across 8 namespaces over STDIO by default for ${(mcpManifest.clientCompatibility || []).length} AI coding tools including ${mcpClients.map((c) => esc(c.name)).join(', ')}.</p>
        <p class="text-xs"><a href="/integrations" class="underline text-accent-ink">AI Integrations Hub</a> · <a href="/integrations/mcp" class="underline text-accent-ink">MCP Overview</a> · <a href="/.well-known/ard.json" class="underline text-accent-ink">ARD Manifest</a></p>
      </div>
    </section>
    <section class="border-b border-hairline">
      <div class="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 space-y-4">
        <h2 class="text-2xl font-semibold tracking-tight text-ink">Open-Source Security Arsenal &amp; Local Engine</h2>
        <p class="text-sm text-ink-3 max-w-2xl">${arsenalProjectCount} verified open-source cybersecurity projects across ${arsenalCats.length} operational collections including IP, Phone &amp; Email Intelligence and OSINT (with Osintgram Base mode, GPL-3.0, zero AI/Ollama required), paired with the zero-configuration Credentia Local Engine.</p>
        <p class="text-xs"><a href="/arsenal" class="underline text-accent-ink">Browse Security Arsenal</a> · <a href="/arsenal/osintgram" class="underline text-accent-ink">Osintgram (Base Mode)</a> · <a href="/engine" class="underline text-accent-ink">Credentia Local Engine</a></p>
      </div>
    </section>
  </main>
  <footer class="border-t border-hairline bg-surface">
    <div class="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 text-xs text-ink-muted flex flex-wrap items-center justify-between gap-4">
      <span>Credentia — Zero accounts · No tracking cookies · No payload database · MIT License</span>
      <nav aria-label="Footer navigation" class="flex flex-wrap gap-3">
        <a href="/tools" class="hover:text-ink">All Tools</a>
        <a href="/docs" class="hover:text-ink">Docs</a>
        <a href="/security" class="hover:text-ink">Security</a>
        <a href="/privacy" class="hover:text-ink">Privacy</a>
        <a href="/terms" class="hover:text-ink">Terms</a>
        <a href="/llms.txt" class="hover:text-ink">llms.txt</a>
        <a href="/sitemap.xml" class="hover:text-ink">Sitemap</a>
      </nav>
    </div>
  </footer>
</div>`;

const html = fs.readFileSync(DIST_INDEX, 'utf8');
const marker = '<div id="root"></div>';
if (!html.includes(marker)) {
  console.error('Could not find <div id="root"></div> in dist/index.html.');
  process.exit(1);
}

const nextHtml = html.replace(marker, `<div id="root">${prerenderedHtml}</div>`);
fs.writeFileSync(DIST_INDEX, nextHtml, 'utf8');
console.log(
  `Prerendered static homepage HTML into dist/index.html (${tools.length} tools, ${categories.length} categories, ${featuredTools.length} featured, ${arsenalCats.length} Arsenal collections).`
);

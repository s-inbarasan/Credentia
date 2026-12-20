import fs from 'node:fs';
import path from 'node:path';

const SITE_URL = 'https://credentia-hq.vercel.app';
const TODAY = new Date().toISOString().slice(0, 10);
const ROOT = process.cwd();
const REGISTRY_PATH = path.join(ROOT, 'src', 'data', 'toolsRegistry.ts');
const MCP_MANIFEST_PATH = path.join(ROOT, 'mcp', 'compatibility-manifest.json');
const ENGINE_MANIFEST_PATH = path.join(ROOT, 'public', 'engine-manifest.json');
const PUBLIC_DIR = path.join(ROOT, 'public');
const WELL_KNOWN_DIR = path.join(PUBLIC_DIR, '.well-known');

fs.mkdirSync(WELL_KNOWN_DIR, { recursive: true });

const src = fs.readFileSync(REGISTRY_PATH, 'utf8');
const mcpManifest = fs.existsSync(MCP_MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(MCP_MANIFEST_PATH, 'utf8'))
  : { totalMcpTools: 0, browserOnlyCount: 0, serverVersion: '1.0.0', schemaHash: '', clientCompatibility: [] };
const engineManifest = fs.existsSync(ENGINE_MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(ENGINE_MANIFEST_PATH, 'utf8'))
  : { version: '1.1.0', status: 'awaiting-release-build' };

// Extract categories accurately from TOOL_CATEGORIES
const catMatches = [
  ...src.matchAll(
    /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*shortLabel:\s*'([^']+)',\s*description:\s*'([^']+)',?\s*\}/g
  ),
];
const categories = catMatches.map((m) => ({
  id: m[1],
  label: m[2],
  shortLabel: m[3],
  description: m[4],
}));

// Extract every tool entry accurately from TOOLS_REGISTRY
const toolBlocks = src.split(/\n  \{\s*\n    id:\s*'/).slice(1);
const tools = [];
for (const block of toolBlocks) {
  const idMatch = block.match(/^([^']+)'/);
  const nameMatch = block.match(/name:\s*'([^']+)'/);
  const shortMatch = block.match(/shortName:\s*'([^']+)'/);
  const catMatch = block.match(/category:\s*'([^']+)'/);
  const descMatch = block.match(/description:\s*'([^']+)'/);
  const noteMatch = block.match(/usageNote:\s*'([^']+)'/);
  const technicalMatch = block.match(/technicalTerm:\s*'([^']+)'/);
  const modeMatch = block.match(/executionMode:\s*'([^']+)'/);
  const tagsMatch = block.match(/tags:\s*\[([^\]]*)\]/);
  const stdsMatch = block.match(/standards:\s*\[([^\]]*)\]/);
  if (!idMatch || !nameMatch || !catMatch || !descMatch || !modeMatch) continue;
  const parseList = (raw) =>
    raw ? [...raw.matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
  tools.push({
    id: idMatch[1],
    name: nameMatch[1],
    shortName: shortMatch?.[1] || nameMatch[1],
    technicalTerm: technicalMatch?.[1] || '',
    category: catMatch[1],
    description: descMatch[1],
    usageNote: noteMatch?.[1] || '',
    executionMode: modeMatch[1],
    tags: parseList(tagsMatch?.[1]),
    standards: parseList(stdsMatch?.[1]),
  });
}

// Extract Arsenal categories from arsenalTypes.ts
const arsenalTypesPath = path.join(ROOT, 'src', 'data', 'arsenalTypes.ts');
const arsenalTypesSrc = fs.existsSync(arsenalTypesPath) ? fs.readFileSync(arsenalTypesPath, 'utf8') : '';
const arsenalCats = [
  ...arsenalTypesSrc.matchAll(
    /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*shortLabel:\s*'([^']+)',\s*description:\s*'([^']+)',?\s*\}/g
  ),
].map((m) => ({ id: m[1], label: m[2], shortLabel: m[3], description: m[4] }));

// Extract verified open-source Security Arsenal items
const arsenalItems = [];
for (const file of ['arsenalPartA.ts', 'arsenalPartB.ts']) {
  const full = path.join(ROOT, 'src', 'data', file);
  if (!fs.existsSync(full)) continue;
  const content = fs.readFileSync(full, 'utf8');
  const blocks = content.split(/\n  \{\s*\n    slug:\s*'/).slice(1);
  for (const block of blocks) {
    const slug = block.match(/^([^']+)'/)?.[1];
    const name = block.match(/name:\s*'([^']+)'/)?.[1];
    const cat = block.match(/category:\s*'([^']+)'/)?.[1];
    const license = block.match(/license:\s*'([^']+)'/)?.[1];
    const cap = block.match(/primaryCapability:\s*'([^']+)'/)?.[1];
    const repo = block.match(/repoSlug:\s*'([^']+)'/)?.[1];
    if (slug && name) {
      arsenalItems.push({ slug, name, category: cat || '', license: license || '', capability: cap || '', repo: repo || '' });
    }
  }
}

const arsenalSlugs = arsenalItems.map((a) => a.slug);
const clientCount = tools.filter((t) => t.executionMode === 'client').length;
const proxyCount = tools.filter((t) => t.executionMode === 'stateless-proxy').length;
const mcpClientCount = (mcpManifest.clientCompatibility || []).length;

// 1. robots.txt (with ARD Agentmap directive)
const robotsTxt = `User-agent: *
Allow: /
Allow: /.well-known/
Disallow: /api/
Disallow: /403
Disallow: /404
Disallow: /500
Disallow: /offline

Agentmap: ${SITE_URL}/.well-known/ard.json
Sitemap: ${SITE_URL}/sitemap.xml
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'robots.txt'), robotsTxt);

// 2. sitemap.xml
const staticRoutes = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/tools', priority: '0.95', changefreq: 'weekly' },
  { path: '/docs', priority: '0.85', changefreq: 'weekly' },
  { path: '/docs/getting-started', priority: '0.8', changefreq: 'monthly' },
  { path: '/integrations', priority: '0.9', changefreq: 'weekly' },
  { path: '/integrations/mcp', priority: '0.85', changefreq: 'weekly' },
  { path: '/integrations/troubleshooting', priority: '0.7', changefreq: 'monthly' },
  { path: '/integrations/changelog', priority: '0.65', changefreq: 'weekly' },
  { path: '/arsenal', priority: '0.9', changefreq: 'weekly' },
  { path: '/engine', priority: '0.85', changefreq: 'weekly' },
  { path: '/security', priority: '0.8', changefreq: 'monthly' },
  { path: '/about', priority: '0.7', changefreq: 'monthly' },
  { path: '/faq', priority: '0.75', changefreq: 'monthly' },
  { path: '/changelog', priority: '0.65', changefreq: 'weekly' },
  { path: '/contact', priority: '0.6', changefreq: 'yearly' },
  { path: '/support', priority: '0.65', changefreq: 'monthly' },
  { path: '/privacy', priority: '0.6', changefreq: 'monthly' },
  { path: '/terms', priority: '0.6', changefreq: 'monthly' },
  { path: '/ai', priority: '0.7', changefreq: 'monthly' },
];

const urls = [
  ...staticRoutes,
  ...arsenalSlugs.map((slug) => ({
    path: `/arsenal/${slug}`,
    priority: '0.75',
    changefreq: 'monthly',
  })),
  ...(mcpManifest.clientCompatibility || []).map((c) => ({
    path: `/integrations/clients/${c.clientId}`,
    priority: '0.75',
    changefreq: 'monthly',
  })),
  ...categories.map((c) => ({
    path: `/categories/${c.id}`,
    priority: '0.85',
    changefreq: 'weekly',
  })),
  ...tools.map((t) => ({
    path: `/tools/${t.id}`,
    priority: '0.8',
    changefreq: 'monthly',
  })),
  ...tools.map((t) => ({
    path: `/docs/tools/${t.id}`,
    priority: '0.65',
    changefreq: 'monthly',
  })),
];

const xmlEscape = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${xmlEscape(SITE_URL + u.path)}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml);

// 3. llms.txt (concise summary)
const llmsTxt = `# Credentia

> Free browser-first cybersecurity, developer, file, media, and text utility workbench (${tools.length} web tools: ${clientCount} strictly on-device, ${proxyCount} stateless live-check proxies), plus a zero-dependency local MCP server (${mcpManifest.totalMcpTools} tools for ${mcpClientCount} AI clients), ${arsenalItems.length} curated open-source Security Arsenal projects across ${arsenalCats.length} collections (including OSINT & Social Media Intelligence with Osintgram Base mode, GPL-3.0), and Credentia Local Engine v${engineManifest.version}.

Canonical site: ${SITE_URL}
Contact: credentiasupport@gmail.com
License: MIT (upstream Arsenal tools carry their own OSS licenses; Osintgram is GPL-3.0)
Support: https://buymeacoffee.com/inbarasan
ARD Discovery: ${SITE_URL}/.well-known/ard.json

## Key Resources
- [Tools Directory](${SITE_URL}/tools): Search, filter, and launch all ${tools.length} web utilities.
- [Security Arsenal (${arsenalItems.length} Projects)](${SITE_URL}/arsenal): Open-source tools across ${arsenalCats.length} collections including OSINT & Social Media Intelligence.
- [Osintgram (Base Mode)](${SITE_URL}/arsenal/osintgram): Local-only Datalux/Osintgram v2.x integration (GPL-3.0, zero Ollama/AI required, 29 Base-mode commands).
- [Credentia Local Engine](${SITE_URL}/engine): Zero-config loopback execution environment (v${engineManifest.version}, status: ${engineManifest.status}).
- [AI Integrations Hub](${SITE_URL}/integrations): MCP setup guides for ${mcpClientCount} AI clients including Codex, Claude, OpenCode, Cursor, Windsurf, Cline, Roo Code, Continue, Zed, VS Code Copilot, Antigravity (CLI & Desktop), AnythingLLM, and LM Studio.
- [MCP Server Overview](${SITE_URL}/integrations/mcp): Zero-dependency credentia-mcp v${mcpManifest.serverVersion} (${mcpManifest.totalMcpTools} tools across 8 namespaces).
- [Documentation](${SITE_URL}/docs): Plain-language guides for every utility.
- [Getting Started](${SITE_URL}/docs/getting-started): Universal File Drop, shortcuts, pins, and themes.
- [Full Documentation for AI](${SITE_URL}/llms-full.txt): Complete factual catalog of all ${tools.length} tools, ${arsenalItems.length} Arsenal projects, and MCP/Engine specifications.
- [ARD Manifest](${SITE_URL}/.well-known/ard.json): Agentic Resource Discovery v1 JSON catalog.
- [Security Practices](${SITE_URL}/security): SSRF protections, CSP headers, loopback isolation, and browser-side privacy.
- [Privacy Policy](${SITE_URL}/privacy): Zero-retention data handling policy.
- [Sitemap](${SITE_URL}/sitemap.xml): Canonical list of all ${urls.length} public URLs.

## Web Tool Categories (${categories.length})
${categories.map((c) => `- [${c.label}](${SITE_URL}/categories/${c.id}): ${c.description}`).join('\n')}

## Security Arsenal Collections (${arsenalCats.length})
${arsenalCats.map((c) => `- [${c.label}](${SITE_URL}/arsenal?category=${c.id}): ${c.description}`).join('\n')}
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'llms.txt'), llmsTxt);

// 4. llms-full.txt (expanded factual catalog)
const llmsFullTxt = `# Credentia — Full Documentation & Complete Catalog

Last generated: ${TODAY}
URL: ${SITE_URL}
ARD Discovery: ${SITE_URL}/.well-known/ard.json
Contact: credentiasupport@gmail.com
License: MIT (upstream Arsenal tools carry their own open-source licenses; Osintgram is GPL-3.0)
Web utilities: ${tools.length} (${clientCount} client-side on-device, ${proxyCount} stateless live-check proxies)
Local MCP server: credentia-mcp v${mcpManifest.serverVersion} (${mcpManifest.totalMcpTools} tools, ${mcpManifest.browserOnlyCount} browser-only, ${mcpClientCount} client guides)
Security Arsenal: ${arsenalItems.length} verified open-source projects across ${arsenalCats.length} collections
Local Engine: v${engineManifest.version} (${arsenalItems.length} adapters, manifest status: ${engineManifest.status})

## Overview
Credentia is a zero-retention utility platform combining everyday file, media, and text utilities with developer and defensive cybersecurity tools. It requires no accounts, sets no tracking cookies, stores no payloads, and uses an original geometric Monochrome + Red design system supporting System, Light, and Dark modes.

## Universal File Drop
Users can drag and drop files, browse files, or paste content (Ctrl+V / Cmd+V). Files are classified in browser RAM (max 25 MB per file) using magic bytes, MIME types, extensions, and text signatures, then matched with relevant tools pre-loaded with the input.

## Privacy & Security Boundaries
- On-device web tools (${clientCount}): Execute strictly inside browser memory using native Web APIs (Web Crypto API, Canvas, AudioContext, DecompressionStream, FileReader, Web Workers).
- Stateless proxies (${proxyCount}):
  - POST /api/check-headers: Fetches public HTTP/HTTPS response headers to bypass CORS; discards response bodies; blocks RFC 1918, loopback, link-local, metadata, and non-HTTP schemes; rate limited per IP.
  - GET /api/dns: Forwards allowlisted DNS record queries for valid public domains to Cloudflare DNS-over-HTTPS; no storage; rate limited per IP.
- Browser storage (optional): Only theme preference (credentia_theme_v1) and user-pinned tool IDs (credentia_pinned_tools_v1) in localStorage.
- Local Engine: Loopback-only (127.0.0.1:47821), Bearer token authentication (ephemeral 256-bit option), strict CORS allowlist, per-minute rate limiting, shell:false subprocess spawning, workspace path confinement, SHA-256 verified downloads.

## Complete Web Tool Directory (${tools.length} Tools)
${categories
  .map((c) => {
    const list = tools.filter((t) => t.category === c.id);
    return `\n### ${c.label} (${list.length})\n${c.description}\n\n${list
      .map(
        (t) =>
          `- **${t.name}** (\`${SITE_URL}/tools/${t.id}\` | docs: \`${SITE_URL}/docs/tools/${t.id}\`)\n  - Technical Term: ${t.technicalTerm || t.standards.join(', ') || 'N/A'}\n  - Mode: ${t.executionMode === 'client' ? 'On-device (browser RAM)' : 'Stateless live-check proxy'}\n  - Summary: ${t.description}\n  - Notes: ${t.usageNote}\n  - Standards/Tags: ${[...t.standards, ...t.tags].join(', ')}`
      )
      .join('\n')}`;
  })
  .join('\n')}

## Security Arsenal Directory (${arsenalItems.length} Projects Across ${arsenalCats.length} Collections)
${arsenalCats
  .map((c) => {
    const list = arsenalItems.filter((a) => a.category === c.id);
    return `\n### ${c.label} (${list.length})\n${c.description}\n\n${list
      .map(
        (a) =>
          `- **${a.name}** (\`${SITE_URL}/arsenal/${a.slug}\` | ${a.repo} | ${a.license})\n  - ${a.capability}`
      )
      .join('\n')}`;
  })
  .join('\n')}

## Osintgram Integration (OSINT & Social Media Intelligence — Base Mode Only)
- Route: \`${SITE_URL}/arsenal/osintgram\`
- Upstream repository: https://github.com/Datalux/Osintgram (GPL-3.0, © Giuseppe Criscione / Datalux)
- Mode: Base mode only (29 commands via unmodified upstream Python service layer \`src/osint_service.py\`; zero Ollama/AI requirement)
- Execution: Credentia Local Engine isolated Python 3.10+ venv (\`~/.credentia/osintgram/venv\`) on Windows, Linux, and macOS
- Security: Local-only \`0600\` credential storage (HikerAPI token or secondary \`instagrapi\` session), explicit public-information authorization gate, SQLite request cache, upfront cost/request estimate, cancellation, and formula-safe CSV / HTML-escaped report / JSON exports.

## Credentia Local Engine (v${engineManifest.version})
- Route: \`${SITE_URL}/engine\`
- Windows bootstrap command: \`irm ${SITE_URL}/engine.ps1 | iex\`
- Planned POSIX launcher: \`curl -fsSL ${SITE_URL}/engine.sh | sh\`
- Release manifest: \`${SITE_URL}/engine-manifest.json\` (current status: \`${engineManifest.status}\`)
- Prebuilt standalone binaries (Node.js 22 SEA) are produced by \`.github/workflows/release-engine.yml\`; checksums remain \`null\` until published.
- Browser-native Web Worker Lab runs SHA-256/512/1 hashing, Shannon entropy analysis, and static YARA rule linting off the main thread.

## AI Agent & MCP Server Integration
- Server: \`credentia-mcp\` v${mcpManifest.serverVersion} (Node.js 22+, zero extra npm dependencies)
- Transports: STDIO (default, zero network port) and opt-in authenticated Streamable HTTP (\`127.0.0.1\`, \`CREDENTIA_MCP_TOKEN\` required)
- Tool coverage: ${mcpManifest.totalMcpTools} MCP tools across 8 namespaces (\`security.*\`, \`files.*\`, \`documents.*\`, \`images.*\`, \`developer.*\`, \`text.*\`, \`network.*\`, \`workspace.*\`) + ${mcpManifest.browserOnlyCount} browser-only web tools
- Supported clients (${mcpClientCount}): ${(mcpManifest.clientCompatibility || []).map((c) => c.name).join(', ')}
- Note: Google Antigravity (CLI & Desktop App) replaced Gemini CLI.

## Limitations
- Heuristic checks (phishing scoring, password strength, secret scanning, static code patterns) provide guidance only and do not guarantee complete detection or compliance.
- Dropped files are capped at 25 MB per file in the browser (10 MB per workspace file in MCP).
- Offline mode serves cached static shell assets only; live header and DNS checks require internet connectivity.
- Prebuilt standalone Local Engine executables await CI release build execution via \`.github/workflows/release-engine.yml\`.
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'llms-full.txt'), llmsFullTxt);

// 5. manifest.webmanifest
const manifest = {
  name: 'Credentia — Security, Developer & File Workbench',
  short_name: 'Credentia',
  description: `${tools.length} practical file, media, text, developer, and security utilities. ${clientCount} run strictly inside your browser with zero uploads.`,
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#0A0A0A',
  theme_color: '#DC2626',
  categories: ['utilities', 'developer', 'security', 'productivity'],
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
fs.writeFileSync(
  path.join(PUBLIC_DIR, 'manifest.webmanifest'),
  JSON.stringify(manifest, null, 2) + '\n'
);

// 6. /.well-known/mcp-server-card.json (honest metadata card for local credentia-mcp)
const mcpServerCard = {
  schemaVersion: '1.0',
  name: 'credentia-mcp',
  displayName: 'Credentia Local MCP Server',
  version: mcpManifest.serverVersion || '1.0.0',
  description: `Zero-dependency Node.js 22+ Model Context Protocol server exposing ${mcpManifest.totalMcpTools} security, file, document, image, developer, text, network, and workspace tools locally over STDIO (default) or opt-in authenticated loopback Streamable HTTP.`,
  homepage: `${SITE_URL}/integrations/mcp`,
  documentationUrl: `${SITE_URL}/integrations`,
  hostingMode: 'local-only',
  transports: [
    {
      type: 'stdio',
      default: true,
      command: 'node mcp/server.ts',
      requiresRuntime: 'Node.js >= 22',
    },
    {
      type: 'streamable-http',
      default: false,
      bind: '127.0.0.1',
      authentication: 'Bearer CREDENTIA_MCP_TOKEN (16+ chars)',
    },
  ],
  capabilities: {
    tools: mcpManifest.totalMcpTools,
    browserOnlyWebTools: mcpManifest.browserOnlyCount,
    namespaces: [
      'security',
      'files',
      'documents',
      'images',
      'developer',
      'text',
      'network',
      'workspace',
    ],
    schemaHash: mcpManifest.schemaHash || null,
  },
  supportedClients: (mcpManifest.clientCompatibility || []).map((c) => c.name),
};
fs.writeFileSync(
  path.join(WELL_KNOWN_DIR, 'mcp-server-card.json'),
  JSON.stringify(mcpServerCard, null, 2) + '\n'
);

// 7. /.well-known/ard.json (Agentic Resource Discovery v1 compliant manifest)
const ardManifest = {
  entries: [
    {
      identifier: 'urn:air:credentia-hq.vercel.app:mcp:credentia-local-server',
      displayName: 'Credentia Local MCP Server Card',
      type: 'application/mcp-server-card+json',
      description: `Metadata card for Credentia's local zero-dependency MCP server (${mcpManifest.totalMcpTools} tools across 8 namespaces, STDIO default, ${mcpClientCount} supported AI clients including Antigravity, Claude, Codex, Cursor, and Windsurf).`,
      url: `${SITE_URL}/.well-known/mcp-server-card.json`,
      representativeQueries: [
        'How do I connect Credentia MCP tools to Claude, Codex, Cursor, or Antigravity?',
        'What security and developer tools are exposed by credentia-mcp?',
        'Does Credentia provide a local STDIO Model Context Protocol server?',
      ],
    },
    {
      identifier: 'urn:air:credentia-hq.vercel.app:docs:llms-summary',
      displayName: 'Credentia LLMs Summary (llms.txt)',
      type: 'text/markdown',
      description: `Concise factual index of all ${tools.length} web utilities, ${arsenalItems.length} Security Arsenal projects across ${arsenalCats.length} collections (including Osintgram Base mode), Local Engine v${engineManifest.version}, and MCP documentation.`,
      url: `${SITE_URL}/llms.txt`,
      representativeQueries: [
        'Give me an overview of Credentia tools and privacy boundaries.',
        'Which open-source security projects are cataloged in Credentia Arsenal?',
        'Where can AI agents find Credentia documentation?',
      ],
    },
    {
      identifier: 'urn:air:credentia-hq.vercel.app:docs:llms-full',
      displayName: 'Credentia Full Documentation & Catalog (llms-full.txt)',
      type: 'text/markdown',
      description: `Expanded factual catalog covering all ${tools.length} browser-first web utilities, ${arsenalItems.length} Arsenal projects including Osintgram (GPL-3.0, Base mode), Local Engine v${engineManifest.version}, and ${mcpManifest.totalMcpTools} MCP tools.`,
      url: `${SITE_URL}/llms-full.txt`,
      representativeQueries: [
        'List all Credentia security, developer, file, and OSINT tools with execution modes.',
        'How does Osintgram Base mode integrate with Credentia Local Engine?',
        'What standards and limits apply to Credentia browser-side utilities?',
      ],
    },
    {
      identifier: 'urn:air:credentia-hq.vercel.app:engine:release-manifest',
      displayName: 'Credentia Local Engine Release Manifest',
      type: 'application/json',
      description: `Official release manifest for Credentia Local Engine v${engineManifest.version} (current status: ${engineManifest.status}). Lists supported desktop platforms and SHA-256 checksum verification fields.`,
      url: `${SITE_URL}/engine-manifest.json`,
      representativeQueries: [
        'Are prebuilt Credentia Local Engine binaries published for Windows, Linux, or macOS?',
        'What is the latest version and release status of Credentia Local Engine?',
        'Which download hosts are allowlisted by the Credentia PowerShell launcher?',
      ],
    },
    {
      identifier: 'urn:air:credentia-hq.vercel.app:discovery:sitemap',
      displayName: 'Credentia Canonical Sitemap',
      type: 'application/xml',
      description: `Complete XML sitemap of ${urls.length} canonical public pages covering web tools, docs, AI client guides, Security Arsenal projects, and Local Engine.`,
      url: `${SITE_URL}/sitemap.xml`,
      representativeQueries: [
        'List all canonical URLs available on credentia-hq.vercel.app.',
        'Find the setup guide URL for a specific tool or MCP client on Credentia.',
      ],
    },
  ],
};
fs.writeFileSync(
  path.join(WELL_KNOWN_DIR, 'ard.json'),
  JSON.stringify(ardManifest, null, 2) + '\n'
);

console.log(
  `Generated SEO & ARD artifacts: ${categories.length} categories, ${tools.length} tools (${clientCount} client, ${proxyCount} proxy), ${arsenalItems.length} Arsenal projects (${arsenalCats.length} collections), ${mcpManifest.totalMcpTools} MCP tools, ${urls.length} sitemap URLs, ARD (${ardManifest.entries.length} entries).`
);

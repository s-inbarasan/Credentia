import fs from 'node:fs';
import path from 'node:path';

const SITE_URL = 'https://credentia-hq.vercel.app';
const TODAY = new Date().toISOString().slice(0, 10);
const ROOT = process.cwd();
const REGISTRY_PATH = path.join(ROOT, 'src', 'data', 'toolsRegistry.ts');
const PUBLIC_DIR = path.join(ROOT, 'public');

const src = fs.readFileSync(REGISTRY_PATH, 'utf8');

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
    category: catMatch[1],
    description: descMatch[1],
    usageNote: noteMatch?.[1] || '',
    executionMode: modeMatch[1],
    tags: parseList(tagsMatch?.[1]),
    standards: parseList(stdsMatch?.[1]),
  });
}

const clientCount = tools.filter((t) => t.executionMode === 'client').length;
const proxyCount = tools.filter((t) => t.executionMode === 'stateless-proxy').length;

// 1. robots.txt
const robotsTxt = `User-agent: *
Allow: /
Disallow: /api/
Disallow: /403
Disallow: /404
Disallow: /500
Disallow: /offline

Sitemap: ${SITE_URL}/sitemap.xml
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'robots.txt'), robotsTxt);

// 2. sitemap.xml
const staticRoutes = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/tools', priority: '0.95', changefreq: 'weekly' },
  { path: '/docs', priority: '0.85', changefreq: 'weekly' },
  { path: '/docs/getting-started', priority: '0.8', changefreq: 'monthly' },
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

> Free browser-first cybersecurity, developer, file, media, and text utility workbench (${tools.length} tools total). ${clientCount} tools and the Universal File Drop run strictly inside browser memory with no accounts, no tracking cookies, and zero file uploads. Only ${proxyCount} optional checks use hardened stateless proxies for public HTTP headers and DNS lookups.

Canonical site: ${SITE_URL}
Contact: credentiasupport@gmail.com
License: MIT
Support: https://buymeacoffee.com/inbarasan

## Key Resources
- [Tools Directory](${SITE_URL}/tools): Search, filter, and launch all ${tools.length} tools.
- [Documentation](${SITE_URL}/docs): Plain-language guides for every utility.
- [Getting Started](${SITE_URL}/docs/getting-started): Universal File Drop, shortcuts, pins, and themes.
- [Full Documentation for AI](${SITE_URL}/llms-full.txt): Complete factual catalog of all ${tools.length} tools.
- [Security Practices](${SITE_URL}/security): SSRF protections, CSP headers, and browser-side isolation.
- [Privacy Policy](${SITE_URL}/privacy): Zero-retention data handling policy.
- [Sitemap](${SITE_URL}/sitemap.xml): Canonical list of all public URLs.

## Categories
${categories.map((c) => `- [${c.label}](${SITE_URL}/categories/${c.id}): ${c.description}`).join('\n')}
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'llms.txt'), llmsTxt);

// 4. llms-full.txt (expanded factual catalog)
const llmsFullTxt = `# Credentia — Full Documentation & Tool Catalog

Last generated: ${TODAY}
URL: ${SITE_URL}
Contact: credentiasupport@gmail.com
License: MIT
Total utilities: ${tools.length} (${clientCount} client-side on-device, ${proxyCount} stateless live-check proxies)

## Overview
Credentia is a zero-retention utility platform combining everyday file, media, and text utilities with developer and defensive cybersecurity tools. It requires no accounts, sets no tracking cookies, stores no payloads, and uses an original geometric Monochrome + Red design system supporting System, Light, and Dark modes.

## Universal File Drop
Users can drag and drop files, browse files, or paste content (Ctrl+V / Cmd+V). Files are classified in browser RAM (max 25 MB per file) using magic bytes, MIME types, extensions, and text signatures, then matched with relevant tools pre-loaded with the input.

## Privacy & Security Boundaries
- On-device tools (${clientCount}): Execute strictly inside browser memory using native Web APIs (Web Crypto API, Canvas, AudioContext, DecompressionStream, FileReader).
- Stateless proxies (${proxyCount}):
  - POST /api/check-headers: Fetches public HTTP/HTTPS response headers to bypass CORS; discards response bodies; blocks RFC 1918, loopback, link-local, metadata, and non-HTTP schemes; rate limited per IP.
  - GET /api/dns: Forwards allowlisted DNS record queries for valid public domains to Cloudflare DNS-over-HTTPS; no storage; rate limited per IP.
- Browser storage (optional): Only theme preference (credentia_theme_v1) and user-pinned tool IDs (credentia_pinned_tools_v1) in localStorage.

## Complete Tool Directory (${tools.length} Tools)
${categories
  .map((c) => {
    const list = tools.filter((t) => t.category === c.id);
    return `\n### ${c.label} (${list.length})\n${c.description}\n\n${list
      .map(
        (t) =>
          `- **${t.name}** (\`${SITE_URL}/tools/${t.id}\` | docs: \`${SITE_URL}/docs/tools/${t.id}\`)\n  - Mode: ${t.executionMode === 'client' ? 'On-device (browser RAM)' : 'Stateless live-check proxy'}\n  - Summary: ${t.description}\n  - Notes: ${t.usageNote}\n  - Standards/Tags: ${[...t.standards, ...t.tags].join(', ')}`
      )
      .join('\n')}`;
  })
  .join('\n')}

## Limitations
- Heuristic checks (phishing scoring, password strength, secret scanning, static code patterns) provide guidance only and do not guarantee complete detection or compliance.
- Dropped files are capped at 25 MB per file.
- Offline mode serves cached static shell assets only; live header and DNS checks require internet connectivity.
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

console.log(
  `Generated SEO artifacts: ${categories.length} categories, ${tools.length} tools (${clientCount} client, ${proxyCount} proxy), ${urls.length} sitemap URLs.`
);

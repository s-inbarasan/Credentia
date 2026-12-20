import { Route } from './router';
import {
  TOOLS_REGISTRY,
  getCategoryById,
  getToolById,
} from '../data/toolsRegistry';
import {
  TOTAL_ARSENAL_COLLECTIONS,
  TOTAL_ARSENAL_PROJECTS,
  TOTAL_MCP_CLIENTS,
} from '../data/homeHighlights';
import mcpManifest from '../data/mcpManifest.generated.json';

export const SITE_URL = 'https://credentia-hq.vercel.app';
export const SITE_NAME = 'Credentia';
export const SUPPORT_EMAIL = 'credentiasupport@gmail.com';
export const BUY_ME_A_COFFEE_URL = 'https://buymeacoffee.com/inbarasan';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  type?: 'website' | 'article';
  jsonLd?: Record<string, unknown>[];
}

function buildBreadcrumb(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };
}

const BASE_ORG = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}/icon-512.png`,
  email: SUPPORT_EMAIL,
};

const BASE_WEBSITE = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  url: SITE_URL,
  description:
    'Free browser-first cybersecurity, developer, file, media, and text utility workbench.',
  potentialAction: {
    '@type': 'SearchAction',
    target: `${SITE_URL}/tools?q={search_term_string}`,
    'query-input': 'required name=search_term_string',
  },
};

export function getPageMeta(route: Route): PageMeta {
  const count = TOOLS_REGISTRY.length;
  const clientCount = TOOLS_REGISTRY.filter((t) => t.executionMode === 'client').length;

  switch (route.name) {
    case 'home':
      return {
        title: 'Credentia — Free Browser-First Security, Developer & File Tools',
        description: `${count} practical utilities for files, media, text, developers, and cybersecurity. ${clientCount} run strictly inside your browser with no accounts, no uploads, and zero retention.`,
        path: '/',
        jsonLd: [
          BASE_ORG,
          BASE_WEBSITE,
          {
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: SITE_NAME,
            applicationCategory: 'UtilitiesApplication',
            operatingSystem: 'Any (Web Browser)',
            url: SITE_URL,
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
            },
            featureList: `${count} browser-based security, developer, file, media, and text utilities`,
          },
        ],
      };

    case 'tools':
      return {
        title: `Tools Directory — All ${count} Free Online Utilities | Credentia`,
        description: `Browse, search, filter, and pin ${count} file conversion, media, text, developer, and cybersecurity utilities. ${clientCount} run strictly on-device with zero file uploads.`,
        path: '/tools',
        jsonLd: [buildBreadcrumb([{ name: 'Home', path: '/' }, { name: 'Tools', path: '/tools' }])],
      };

    case 'category': {
      const cat = getCategoryById(route.categoryId as never);
      if (!cat) {
        return {
          title: 'Category Not Found — Credentia',
          description: 'The requested tool category could not be found.',
          path: `/categories/${route.categoryId}`,
          noindex: true,
        };
      }
      return {
        title: `${cat.label} — Free Browser Tools | Credentia`,
        description: cat.description,
        path: `/categories/${cat.id}`,
        jsonLd: [
          buildBreadcrumb([
            { name: 'Home', path: '/' },
            { name: 'Tools', path: '/tools' },
            { name: cat.label, path: `/categories/${cat.id}` },
          ]),
        ],
      };
    }

    case 'tool': {
      const tool = getToolById(route.toolId);
      if (!tool) {
        return {
          title: 'Tool Not Found — Credentia',
          description: 'The requested utility could not be found in Credentia.',
          path: `/tools/${route.toolId}`,
          noindex: true,
        };
      }
      const cat = getCategoryById(tool.category);
      return {
        title: `${tool.name} — Free Online Tool | Credentia`,
        description: `${tool.description} ${tool.executionMode === 'client' ? 'Runs locally in your browser with zero uploads.' : 'Uses a stateless zero-retention live-check proxy.'}`,
        path: `/tools/${tool.id}`,
        type: 'website',
        jsonLd: [
          buildBreadcrumb([
            { name: 'Home', path: '/' },
            { name: 'Tools', path: '/tools' },
            ...(cat ? [{ name: cat.label, path: `/categories/${cat.id}` }] : []),
            { name: tool.shortName, path: `/tools/${tool.id}` },
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: tool.name,
            applicationCategory: 'UtilitiesApplication',
            operatingSystem: 'Web Browser',
            url: `${SITE_URL}/tools/${tool.id}`,
            description: tool.description,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          },
        ],
      };
    }

    case 'docs':
      return {
        title: 'Documentation — Tool Guides & Privacy Reference | Credentia',
        description: `Complete guides, supported formats, privacy boundaries, and limitations for all ${count} Credentia utilities.`,
        path: '/docs',
        type: 'article',
        jsonLd: [buildBreadcrumb([{ name: 'Home', path: '/' }, { name: 'Docs', path: '/docs' }])],
      };

    case 'docs-getting-started':
      return {
        title: 'Getting Started — Credentia Documentation',
        description:
          'Learn how to use Universal File Drop, local pinned favorites, keyboard shortcuts, and System/Light/Dark themes inside Credentia.',
        path: '/docs/getting-started',
        type: 'article',
        jsonLd: [
          buildBreadcrumb([
            { name: 'Home', path: '/' },
            { name: 'Docs', path: '/docs' },
            { name: 'Getting Started', path: '/docs/getting-started' },
          ]),
        ],
      };

    case 'docs-tool': {
      const tool = getToolById(route.toolId);
      if (!tool) {
        return {
          title: 'Documentation Not Found — Credentia',
          description: 'No documentation entry matches this tool identifier.',
          path: `/docs/tools/${route.toolId}`,
          noindex: true,
        };
      }
      return {
        title: `${tool.name} Guide & Reference — Credentia Docs`,
        description: `Usage instructions, execution boundary, standards, and limitations for ${tool.name}.`,
        path: `/docs/tools/${tool.id}`,
        type: 'article',
        jsonLd: [
          buildBreadcrumb([
            { name: 'Home', path: '/' },
            { name: 'Docs', path: '/docs' },
            { name: tool.shortName, path: `/docs/tools/${tool.id}` },
          ]),
        ],
      };
    }

    case 'integrations':
      return {
        title: 'AI Integrations Hub — MCP Setup Guides for 18 Clients | Credentia',
        description: `Connect Credentia’s local MCP server (${mcpManifest.totalMcpTools} tools across 8 namespaces) to Codex, Claude, OpenCode, Cursor, Windsurf, Cline, Roo Code, Continue, Zed, VS Code Copilot, Antigravity (CLI & Desktop), AnythingLLM, and LM Studio.`,
        path: '/integrations',
        jsonLd: [buildBreadcrumb([{ name: 'Home', path: '/' }, { name: 'AI Integrations', path: '/integrations' }])],
      };

    case 'integrations-mcp':
      return {
        title: 'Credentia MCP Server Overview, Architecture & Diagnostics',
        description: `Zero-dependency Node.js MCP server exposing ${mcpManifest.totalMcpTools} tools over STDIO and opt-in authenticated Streamable HTTP, with workspace sandboxing and compatibility manifest syncing.`,
        path: '/integrations/mcp',
        type: 'article',
        jsonLd: [
          buildBreadcrumb([
            { name: 'Home', path: '/' },
            { name: 'AI Integrations', path: '/integrations' },
            { name: 'MCP Overview', path: '/integrations/mcp' },
          ]),
        ],
      };

    case 'integrations-client':
      return {
        title: `${route.clientId} MCP Setup Guide — Credentia Integrations`,
        description: `Copy-ready configuration, exact file paths, install, verify, and removal commands for connecting ${route.clientId} to Credentia MCP.`,
        path: `/integrations/clients/${route.clientId}`,
        type: 'article',
        jsonLd: [
          buildBreadcrumb([
            { name: 'Home', path: '/' },
            { name: 'AI Integrations', path: '/integrations' },
            { name: route.clientId, path: `/integrations/clients/${route.clientId}` },
          ]),
        ],
      };

    case 'integrations-troubleshooting':
      return {
        title: 'MCP Troubleshooting & Recovery — Credentia Integrations',
        description: 'Solutions for Node version, path, cached tool list, workspace permission, SSRF, and Streamable HTTP auth issues with Credentia MCP.',
        path: '/integrations/troubleshooting',
        type: 'article',
      };

    case 'integrations-changelog':
      return {
        title: 'MCP Server Changelog & Compatibility Matrix — Credentia',
        description: `Release history, schema hash tracking, and compatibility matrix across ${TOTAL_MCP_CLIENTS} AI clients for credentia-mcp.`,
        path: '/integrations/changelog',
        type: 'article',
      };

    case 'arsenal':
      return {
        title: `2027 Security Arsenal — ${TOTAL_ARSENAL_PROJECTS} Verified Open-Source Tools | Credentia`,
        description: `Curated directory of ${TOTAL_ARSENAL_PROJECTS} actively maintained open-source cybersecurity tools across ${TOTAL_ARSENAL_COLLECTIONS} collections including OSINT & Social Media Intelligence (with Osintgram Base mode).`,
        path: '/arsenal',
        jsonLd: [buildBreadcrumb([{ name: 'Home', path: '/' }, { name: 'Security Arsenal', path: '/arsenal' }])],
      };

    case 'arsenal-tool':
      return {
        title: `${route.slug} — Setup, Safe Usage & Reference | Credentia Arsenal`,
        description: `Verified open-source security tool reference, install commands, and Local Engine controls for ${route.slug}.`,
        path: `/arsenal/${route.slug}`,
        type: 'article',
        jsonLd: [
          buildBreadcrumb([
            { name: 'Home', path: '/' },
            { name: 'Security Arsenal', path: '/arsenal' },
            { name: route.slug, path: `/arsenal/${route.slug}` },
          ]),
        ],
      };

    case 'engine':
      return {
        title: 'Credentia Local Engine — Loopback Security Workstation Runner',
        description:
          'Cross-platform loopback-only runner for verified open-source cybersecurity tools with Bearer auth, SHA-256 release verification, workspace confinement, and live SSE streaming.',
        path: '/engine',
        jsonLd: [buildBreadcrumb([{ name: 'Home', path: '/' }, { name: 'Local Engine', path: '/engine' }])],
      };

    case 'security':
      return {
        title: 'Security Practices & Data Handling — Credentia',
        description:
          'How Credentia protects user privacy with client-side execution, local STDIO MCP sandboxing, SSRF-hardened stateless proxies, strict CSP headers, and zero data retention.',
        path: '/security',
        type: 'article',
      };

    case 'privacy':
      return {
        title: 'Privacy Policy — Credentia',
        description: `Credentia requires no accounts, sets no tracking cookies, stores no payloads, and processes ${clientCount} of ${count} web utilities strictly inside browser memory.`,
        path: '/privacy',
        type: 'article',
      };

    case 'terms':
      return {
        title: 'Terms of Use — Credentia',
        description:
          'Authorized defensive use, proxy usage limits, heuristic guidance disclaimers, and key responsibility terms for Credentia.',
        path: '/terms',
        type: 'article',
      };

    case 'about':
      return {
        title: 'About Credentia — Independent Utility Workbench',
        description:
          'Learn the purpose behind Credentia, our commitment to private browser-first utilities, and our design standards.',
        path: '/about',
        type: 'article',
      };

    case 'contact':
      return {
        title: 'Contact & Feedback — Credentia',
        description:
          'Reach the Credentia maintainer with bug reports, tool suggestions, security disclosures, or general feedback.',
        path: '/contact',
      };

    case 'support':
      return {
        title: 'Support & Troubleshooting — Credentia',
        description:
          'Common troubleshooting steps for browser-side file tools, live DNS/header checks, offline recovery, and supporting the project.',
        path: '/support',
      };

    case 'changelog':
      return {
        title: 'Changelog — Product Updates | Credentia',
        description: `Verified release history for Credentia including ${count} web utilities and the Universal AI Agent & MCP Integration Hub.`,
        path: '/changelog',
        type: 'article',
      };

    case 'faq':
      return {
        title: 'Frequently Asked Questions — Credentia',
        description:
          'Answers to common questions about privacy, file uploads, offline use, supported formats, and browser-based security tools.',
        path: '/faq',
      };

    case 'ai':
      return {
        title: 'AI & Crawler Information — Credentia',
        description:
          'Machine-readable documentation pointers (/llms.txt, /llms-full.txt, /sitemap.xml, /robots.txt) and factual indexing guidelines for Credentia.',
        path: '/ai',
        type: 'article',
      };

    case 'offline':
      return {
        title: 'Offline — Credentia',
        description: 'You appear to be offline. Cached client-side utilities remain available when loaded.',
        path: '/offline',
        noindex: true,
      };

    case 'server-error':
      return {
        title: 'Server Error (500) — Credentia',
        description: 'An unexpected error interrupted this request.',
        path: '/500',
        noindex: true,
      };

    case 'unauthorized':
      return {
        title: 'Access Restricted (403) — Credentia',
        description: 'This proxy request was blocked by security policy.',
        path: '/403',
        noindex: true,
      };

    case 'not-found':
      return {
        title: 'Page Not Found (404) — Credentia',
        description: 'The requested page could not be found.',
        path: route.path,
        noindex: true,
      };
  }
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function applyPageMeta(meta: PageMeta) {
  document.title = meta.title;
  const canonicalUrl = `${SITE_URL}${meta.path === '/' ? '/' : meta.path}`;

  setMetaTag('name', 'title', meta.title);
  setMetaTag('name', 'description', meta.description);
  setMetaTag('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow');

  setMetaTag('property', 'og:type', meta.type || 'website');
  setMetaTag('property', 'og:url', canonicalUrl);
  setMetaTag('property', 'og:title', meta.title);
  setMetaTag('property', 'og:description', meta.description);
  setMetaTag('property', 'og:image', DEFAULT_OG_IMAGE);
  setMetaTag('property', 'og:site_name', SITE_NAME);

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:url', canonicalUrl);
  setMetaTag('name', 'twitter:title', meta.title);
  setMetaTag('name', 'twitter:description', meta.description);
  setMetaTag('name', 'twitter:image', DEFAULT_OG_IMAGE);

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', canonicalUrl);

  // Replace dynamic JSON-LD cleanly
  document.querySelectorAll('script[data-credentia-ld="true"]').forEach((n) => n.remove());
  if (meta.jsonLd && meta.jsonLd.length > 0) {
    for (const block of meta.jsonLd) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-credentia-ld', 'true');
      script.textContent = JSON.stringify(block);
      document.head.appendChild(script);
    }
  }
}

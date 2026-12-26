import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import { Menu, X, Search, ArrowUp, ArrowUpRight, WifiOff, ChevronDown } from 'lucide-react';
import { Route, navigate } from '../../utils/router';
import { TOOL_CATEGORIES, TOOLS_REGISTRY, getToolsByCategory } from '../../data/toolsRegistry';
import { ARSENAL_CATEGORIES, ARSENAL_TOOLS } from '../../data/arsenalRegistry';
import { MCP_CLIENT_GUIDES } from '../../data/mcpClients';
import { BUY_ME_A_COFFEE_URL } from '../../utils/seo';
import { BrandLogo, BrandMark } from '../brand/BrandLogo';
import { ThemeToggle } from '../ui/ThemeToggle';
import { ScrollToTopButton } from '../ui/ScrollToTopButton';
import { ScrollProgressBar } from '../ui/ScrollProgressBar';
import { useGsapReveal } from '../../hooks/useGsapReveal';
import { cn } from '../../utils/cn';

const QuickFindModal = lazy(() =>
  import('../ui/QuickFindModal').then((m) => ({ default: m.QuickFindModal }))
);

const FooterWordmark3D = lazy(() =>
  import('../brand/FooterWordmark3D').then((m) => ({ default: m.FooterWordmark3D }))
);

interface AppShellProps {
  route: Route;
  children: React.ReactNode;
}

interface NavSectionItem {
  label: string;
  description: string;
  href: string;
  meta?: string;
}

interface NavItemDef {
  label: string;
  href: string;
  match: (r: Route) => boolean;
  sections?: NavSectionItem[];
}

const NAV_ITEMS: NavItemDef[] = [
  { label: 'Overview', href: '/', match: (r: Route) => r.name === 'home' },
  {
    label: 'Tools',
    href: '/tools',
    match: (r: Route) => r.name === 'tools' || r.name === 'tool' || r.name === 'category',
    sections: [
      {
        label: `All ${TOOLS_REGISTRY.length} Tools`,
        description: 'Search, filter by task or execution mode, and pin favorites.',
        href: '/tools',
        meta: `${TOOLS_REGISTRY.length}`,
      },
      ...TOOL_CATEGORIES.map((cat) => ({
        label: cat.label,
        description: cat.description,
        href: `/categories/${cat.id}`,
        meta: `${getToolsByCategory(cat.id).length}`,
      })),
    ],
  },
  {
    label: 'Docs',
    href: '/docs',
    match: (r: Route) =>
      r.name === 'docs' || r.name === 'docs-getting-started' || r.name === 'docs-tool',
    sections: [
      {
        label: 'Documentation Home',
        description: 'Complete reference across every utility and standard.',
        href: '/docs',
      },
      {
        label: 'Getting Started',
        description: 'Universal drop, shortcuts, pins, and theme controls.',
        href: '/docs/getting-started',
      },
      {
        label: 'Frequently Asked Questions',
        description: 'Privacy boundaries, limits, offline cache, and proxies.',
        href: '/faq',
      },
      {
        label: 'Changelog',
        description: 'Verified releases and capability additions.',
        href: '/changelog',
      },
      {
        label: 'AI & Crawler Docs',
        description: 'Structured discovery files and llms.txt index.',
        href: '/ai',
      },
    ],
  },
  {
    label: 'Arsenal',
    href: '/arsenal',
    match: (r: Route) => r.name === 'arsenal' || r.name === 'arsenal-tool',
    sections: [
      {
        label: 'All Security Arsenal Projects',
        description: 'Curated open-source projects with Local Engine parity.',
        href: '/arsenal',
        meta: `${ARSENAL_TOOLS.length}`,
      },
      ...ARSENAL_CATEGORIES.slice(0, 7).map((cat) => ({
        label: cat.shortLabel,
        description: cat.description,
        href: `/arsenal?category=${cat.id}`,
        meta: `${ARSENAL_TOOLS.filter((t) => t.category === cat.id).length}`,
      })),
    ],
  },
  {
    label: 'Engine',
    href: '/engine',
    match: (r: Route) => r.name === 'engine',
    sections: [
      {
        label: 'Local Engine Overview',
        description: 'One-command loopback execution with SHA-256 verification.',
        href: '/engine',
      },
      {
        label: 'Security Arsenal Adapters',
        description: 'Manage detected CLI binaries and active jobs.',
        href: '/arsenal',
        meta: `${ARSENAL_TOOLS.length}`,
      },
      {
        label: 'Security Practices',
        description: 'Loopback token auth, CORS checks, and sandboxing.',
        href: '/security',
      },
    ],
  },
  {
    label: 'Integrations',
    href: '/integrations',
    match: (r: Route) =>
      r.name === 'integrations' ||
      r.name === 'integrations-mcp' ||
      r.name === 'integrations-client' ||
      r.name === 'integrations-troubleshooting' ||
      r.name === 'integrations-changelog',
    sections: [
      {
        label: 'All AI Clients',
        description: 'Setup guides for coding agents and local assistants.',
        href: '/integrations',
        meta: `${MCP_CLIENT_GUIDES.length}`,
      },
      {
        label: 'MCP Server & Diagnostics',
        description: 'STDIO and local Streamable HTTP tool catalog.',
        href: '/integrations/mcp',
      },
      {
        label: 'Troubleshooting',
        description: 'Fix path resolution, permissions, and client configs.',
        href: '/integrations/troubleshooting',
      },
      {
        label: 'MCP Changelog',
        description: 'Namespace updates and manifest history.',
        href: '/integrations/changelog',
      },
    ],
  },
  {
    label: 'Security',
    href: '/security',
    match: (r: Route) => r.name === 'security',
    sections: [
      {
        label: 'Security Practices',
        description: 'Browser isolation, SSRF blocks, and header policy.',
        href: '/security',
      },
      {
        label: 'About Credentia',
        description: 'How the local-first workbench is built and maintained.',
        href: '/about',
      },
      {
        label: 'Support & Troubleshooting',
        description: 'Contact details and responsible disclosure.',
        href: '/support',
      },
    ],
  },
  {
    label: 'Privacy',
    href: '/privacy',
    match: (r: Route) => r.name === 'privacy',
    sections: [
      {
        label: 'Privacy Policy',
        description: 'Zero accounts, no tracking cookies, no payload database.',
        href: '/privacy',
      },
      {
        label: 'Terms of Use',
        description: 'Authorized defensive use and open-source terms.',
        href: '/terms',
      },
      {
        label: 'Offline Mode',
        description: 'What continues working with no network connection.',
        href: '/offline',
      },
    ],
  },
];

export const AppShell: React.FC<AppShellProps> = ({ route, children }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickFindOpen, setQuickFindOpen] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const navWrapRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const routeKey =
    route.name +
    ('toolId' in route ? `:${route.toolId}` : 'slug' in route ? `:${route.slug}` : '');

  useGsapReveal(mainRef, routeKey);

  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const cancelCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openNavMenu = (href: string) => {
    cancelCloseTimer();
    setHoveredNav(href);
  };

  const scheduleCloseNav = () => {
    cancelCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setHoveredNav(null);
    }, 140);
  };

  useEffect(() => () => cancelCloseTimer(), []);

  // Track subtle scroll depth for header border contrast
  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Monitor live connectivity status cleanly
  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // Close mobile drawer and hover dropdown on route change
  useEffect(() => {
    setMobileMenuOpen(false);
    setQuickFindOpen(false);
    setHoveredNav(null);
  }, [route]);

  // Close mobile drawer or nav dropdown on Escape
  useEffect(() => {
    if (!mobileMenuOpen && !hoveredNav) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setHoveredNav(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, hoveredNav]);

  // Global "/" or "Cmd+K" / "Ctrl+K" shortcut opens Quick Find command palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
      const isSlash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey;

      if (!isCmdK && !isSlash) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isInsideInput =
        tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;

      if (isInsideInput && !isCmdK) {
        return;
      }

      e.preventDefault();
      setQuickFindOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(href);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-on-accent"
      >
        Skip to main content
      </a>

      {/* Sticky Top Navigation — minimal editorial bar with underline active indicator */}
      <header
        className={cn(
          'sticky top-0 z-40 h-16 landscape-header bg-header-bar backdrop-blur-md transition-[border-color,background-color] duration-200 border-b',
          isScrolled ? 'border-strong' : 'border-hairline'
        )}
      >
        <div className="fluid-container flex h-full items-center justify-between gap-2 sm:gap-3 min-w-0">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            aria-label="Credentia Home"
            className="focus:outline-none rounded-md shrink-0 transition-opacity hover:opacity-80"
          >
            <BrandLogo subtitle="Security & File Workbench" />
          </a>

          {/* Desktop & Tablet-Landscape Navigation (>= 1024px) with Hover Section Dropdowns */}
          <nav
            ref={navWrapRef}
            aria-label="Primary navigation"
            className="hidden lg:flex items-center h-full gap-0.5 xl:gap-1.5 min-w-0"
            onMouseLeave={scheduleCloseNav}
          >
            {NAV_ITEMS.map((item) => {
              const active = item.match(route);
              const hasSections = Boolean(item.sections && item.sections.length > 0);
              const open = hoveredNav === item.href && hasSections;
              return (
                <div
                  key={item.href}
                  className="relative flex items-center h-full shrink-0"
                  onMouseEnter={() => (hasSections ? openNavMenu(item.href) : setHoveredNav(null))}
                >
                  <a
                    href={item.href}
                    onClick={(e) => {
                      setHoveredNav(null);
                      handleLinkClick(e, item.href);
                    }}
                    onFocus={() => {
                      if (hasSections) openNavMenu(item.href);
                    }}
                    aria-current={active ? 'page' : undefined}
                    aria-expanded={hasSections ? open : undefined}
                    className={cn(
                      'relative inline-flex items-center gap-1 h-full px-2 xl:px-3 text-xs font-medium tracking-[0.01em] transition-colors whitespace-nowrap shrink-0',
                      active || open
                        ? 'text-ink'
                        : 'text-ink-muted hover:text-ink'
                    )}
                  >
                    <span>{item.label}</span>
                    {hasSections && (
                      <ChevronDown
                        aria-hidden="true"
                        className={cn(
                          'w-3 h-3 text-ink-subtle transition-transform duration-150 hidden xl:block',
                          open && 'rotate-180 text-ink'
                        )}
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className={cn(
                        'pointer-events-none absolute inset-x-2 bottom-0 h-[2px] transition-transform duration-200 ease-out origin-left',
                        active
                          ? 'bg-accent scale-x-100'
                          : open
                            ? 'bg-ink scale-x-100'
                            : 'bg-ink scale-x-0'
                      )}
                    />
                  </a>

                  {open && item.sections && (
                    <div
                      role="menu"
                      aria-label={`${item.label} sections`}
                      onMouseEnter={cancelCloseTimer}
                      onMouseLeave={scheduleCloseNav}
                      className={cn(
                        'absolute top-full left-1/2 -translate-x-1/2 pt-2 z-50',
                        item.sections.length > 5 ? 'w-[540px]' : 'w-[340px]'
                      )}
                    >
                      <div className="rounded-lg border border-strong bg-surface shadow-popover overflow-hidden">
                        <div className="flex items-center justify-between px-4 py-2.5 border-b border-hairline bg-surface-inset/70">
                          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                            {item.label} sections
                          </span>
                          <a
                            href={item.href}
                            onClick={(e) => {
                              setHoveredNav(null);
                              handleLinkClick(e, item.href);
                            }}
                            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-accent-ink hover:underline"
                          >
                            <span>Open page</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </a>
                        </div>
                        <div
                          className={cn(
                            'p-2 grid gap-1',
                            item.sections.length > 5 ? 'grid-cols-2' : 'grid-cols-1'
                          )}
                        >
                          {item.sections.map((sec) => (
                            <a
                              key={sec.href}
                              role="menuitem"
                              href={sec.href}
                              onClick={(e) => {
                                setHoveredNav(null);
                                handleLinkClick(e, sec.href);
                              }}
                              className="group/item rounded-md px-3 py-2.5 hover:bg-surface-raised transition-colors flex items-start justify-between gap-2 min-w-0"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-ink group-hover/item:text-accent-ink transition-colors truncate">
                                    {sec.label}
                                  </span>
                                  {sec.meta && (
                                    <span className="font-mono text-[10px] text-ink-subtle tabular-nums shrink-0">
                                      {sec.meta}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-ink-muted leading-snug line-clamp-1">
                                  {sec.description}
                                </p>
                              </div>
                              <ArrowUpRight className="w-3.5 h-3.5 text-ink-subtle opacity-0 group-hover/item:opacity-100 group-hover/item:text-ink transition-opacity shrink-0 mt-0.5" />
                            </a>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Right Action Zone */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Quick Find Button - Landscape Tablet & Desktop (>= 1024px) */}
            <button
              type="button"
              onClick={() => setQuickFindOpen(true)}
              aria-label="Open Quick Find command palette"
              title="Quick Find (/ or ⌘K)"
              className="hidden lg:inline-flex items-center gap-2 rounded-full border border-hairline bg-surface hover:border-strong px-3 xl:px-3.5 py-1.5 text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer min-h-[38px] whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
              <span className="hidden xl:inline whitespace-nowrap">Search tools…</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-surface-raised text-ink-muted shrink-0">
                /
              </kbd>
            </button>

            {/* Quick Find Button - Mobile & Portrait Tablet (< 1024px) */}
            <button
              type="button"
              onClick={() => setQuickFindOpen(true)}
              aria-label="Find tool"
              title="Search utilities (/ or ⌘K)"
              className="lg:hidden inline-flex items-center justify-center gap-2 rounded-full border border-hairline bg-surface hover:border-strong px-2.5 sm:px-3.5 py-2 text-xs text-ink-2 hover:text-ink transition-colors cursor-pointer min-w-[42px] min-h-[42px] whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4 text-ink-2 shrink-0" />
              <span className="hidden sm:inline text-ink-muted">Search…</span>
            </button>

            <div className="hidden sm:block shrink-0">
              <ThemeToggle compact />
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden inline-flex items-center justify-center rounded-full border border-hairline bg-surface p-2 text-ink-2 hover:text-ink hover:border-strong transition-colors cursor-pointer min-w-[44px] min-h-[44px] shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
        <ScrollProgressBar routeKey={routeKey} />
      </header>

      {/* Live Offline Banner */}
      {isOffline && route.name !== 'offline' && (
        <div
          role="status"
          className="border-b border-warn-border bg-warn-soft text-warn-ink px-4 py-2 text-xs flex flex-wrap items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>You are offline. Browser-side tools continue working; live DNS/Header checks need a connection.</span>
          <a
            href="/offline"
            onClick={(e) => handleLinkClick(e, '/offline')}
            className="underline font-medium hover:opacity-80"
          >
            Offline details
          </a>
        </div>
      )}

      {/* Mobile & Portrait-Tablet Navigation Drawer (< 1024px) */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          className="lg:hidden landscape-drawer fixed inset-x-0 top-16 z-30 border-b border-hairline bg-surface px-4 sm:px-6 py-4 shadow-popover space-y-4 max-h-[calc(100dvh-4rem)] overflow-y-auto"
        >
          {/* Quick Find Drawer Search Button */}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setQuickFindOpen(true);
            }}
            className="w-full flex items-center justify-between rounded-md border border-hairline bg-surface-inset px-3 py-2.5 text-xs text-ink-muted hover:text-ink hover:border-strong transition-colors cursor-pointer min-h-[44px]"
          >
            <span className="flex items-center gap-2">
              <Search className="w-4 h-4 text-ink-subtle shrink-0" />
              <span>Search all {TOOLS_REGISTRY.length} utilities &amp; specs...</span>
            </span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface border border-hairline text-ink-muted">
              /
            </kbd>
          </button>

          <nav aria-label="Mobile navigation" className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active = item.match(route);
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'px-3.5 py-3 rounded-md text-sm font-medium transition-colors border',
                    active
                      ? 'bg-surface-raised text-ink border-strong'
                      : 'text-ink-3 hover:text-ink hover:bg-surface-inset border-transparent'
                  )}
                >
                  {item.label}
                </a>
              );
            })}
            <a
              href="/about"
              onClick={(e) => handleLinkClick(e, '/about')}
              className="px-3.5 py-3 rounded-md text-sm font-medium text-ink-3 hover:text-ink hover:bg-surface-inset border border-transparent"
            >
              About &amp; Support
            </a>
          </nav>

          <div className="pt-3 border-t border-hairline flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-ink-muted">Appearance</span>
            <ThemeToggle />
          </div>
        </div>
      )}

      {/* Main Content — scoped GSAP ScrollTrigger context */}
      <main id="main-content" ref={mainRef} className="flex-1 w-full min-w-0">
        {children}
      </main>

      {/* Structured Multi-Column Footer */}
      <footer className="border-t border-hairline bg-surface safe-pad-bottom">
        <div className="fluid-container py-9 sm:py-12">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[1.35fr_1fr_1fr_1fr] gap-x-6 gap-y-8 sm:gap-8 lg:gap-10">
            {/* Brand Column */}
            <div className="col-span-2 sm:col-span-3 lg:col-span-1 flex flex-col sm:flex-row lg:flex-col sm:items-center lg:items-start justify-between gap-4 pb-6 lg:pb-0 border-b border-hairline lg:border-b-0">
              <div className="space-y-3">
                <a
                  href="/"
                  onClick={(e) => handleLinkClick(e, '/')}
                  className="inline-flex rounded-md"
                >
                  <BrandLogo size="sm" />
                </a>
                <p className="text-xs text-ink-3 leading-relaxed max-w-xs">
                  {TOOLS_REGISTRY.length} file, media, text, developer, and security utilities running privately in your browser with zero accounts or file uploads.
                </p>
              </div>
              <div className="space-y-1.5 shrink-0">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  Theme
                </span>
                <ThemeToggle />
              </div>
            </div>

            {/* Categories Column */}
            <div className="space-y-2.5 min-w-0">
              <h3 className="font-mono text-[10px] sm:text-[11px] uppercase tracking-wider text-ink-muted">
                Tools
              </h3>
              <ul className="space-y-2 text-xs text-ink-3">
                <li>
                  <a href="/tools" onClick={(e) => handleLinkClick(e, '/tools')} className="hover:text-accent-ink transition-colors">
                    All {TOOLS_REGISTRY.length} Tools
                  </a>
                </li>
                {TOOL_CATEGORIES.map((cat) => (
                  <li key={cat.id}>
                    <a
                      href={`/categories/${cat.id}`}
                      onClick={(e) => handleLinkClick(e, `/categories/${cat.id}`)}
                      className="hover:text-accent-ink transition-colors"
                    >
                      {cat.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Docs & Platform Column */}
            <div className="space-y-2.5 min-w-0">
              <h3 className="font-mono text-[10px] sm:text-[11px] uppercase tracking-wider text-ink-muted">
                Documentation
              </h3>
              <ul className="space-y-2 text-xs text-ink-3">
                <li>
                  <a href="/docs" onClick={(e) => handleLinkClick(e, '/docs')} className="hover:text-accent-ink transition-colors">
                    Docs Home
                  </a>
                </li>
                <li>
                  <a href="/docs/getting-started" onClick={(e) => handleLinkClick(e, '/docs/getting-started')} className="hover:text-accent-ink transition-colors">
                    Getting Started
                  </a>
                </li>
                <li>
                  <a href="/arsenal" onClick={(e) => handleLinkClick(e, '/arsenal')} className="hover:text-accent-ink transition-colors">
                    Security Arsenal
                  </a>
                </li>
                <li>
                  <a href="/engine" onClick={(e) => handleLinkClick(e, '/engine')} className="hover:text-accent-ink transition-colors">
                    Local Engine
                  </a>
                </li>
                <li>
                  <a href="/integrations" onClick={(e) => handleLinkClick(e, '/integrations')} className="hover:text-accent-ink transition-colors">
                    AI Integrations
                  </a>
                </li>
                <li>
                  <a href="/integrations/mcp" onClick={(e) => handleLinkClick(e, '/integrations/mcp')} className="hover:text-accent-ink transition-colors">
                    MCP Diagnostics
                  </a>
                </li>
                <li>
                  <a href="/faq" onClick={(e) => handleLinkClick(e, '/faq')} className="hover:text-accent-ink transition-colors">
                    FAQ
                  </a>
                </li>
                <li>
                  <a href="/changelog" onClick={(e) => handleLinkClick(e, '/changelog')} className="hover:text-accent-ink transition-colors">
                    Changelog
                  </a>
                </li>
                <li>
                  <a href="/ai" onClick={(e) => handleLinkClick(e, '/ai')} className="hover:text-accent-ink transition-colors">
                    AI &amp; Crawler Docs
                  </a>
                </li>
                <li>
                  <a href="/llms.txt" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent-ink transition-colors">
                    llms.txt <ArrowUpRight className="w-3 h-3" />
                  </a>
                </li>
              </ul>
            </div>

            {/* Legal & Support Column — 2-col compact strip on mobile so zero tall orphan column */}
            <div className="col-span-2 sm:col-span-1 space-y-2.5 min-w-0 pt-5 sm:pt-0 border-t border-hairline sm:border-t-0">
              <h3 className="font-mono text-[10px] sm:text-[11px] uppercase tracking-wider text-ink-muted">
                Company &amp; Legal
              </h3>
              <ul className="grid grid-cols-2 sm:grid-cols-1 gap-x-6 gap-y-2 text-xs text-ink-3">
                <li>
                  <a href="/about" onClick={(e) => handleLinkClick(e, '/about')} className="hover:text-accent-ink transition-colors">
                    About Credentia
                  </a>
                </li>
                <li>
                  <a href="/security" onClick={(e) => handleLinkClick(e, '/security')} className="hover:text-accent-ink transition-colors">
                    Security Practices
                  </a>
                </li>
                <li>
                  <a href="/privacy" onClick={(e) => handleLinkClick(e, '/privacy')} className="hover:text-accent-ink transition-colors">
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a href="/terms" onClick={(e) => handleLinkClick(e, '/terms')} className="hover:text-accent-ink transition-colors">
                    Terms of Use
                  </a>
                </li>
                <li>
                  <a href="/contact" onClick={(e) => handleLinkClick(e, '/contact')} className="hover:text-accent-ink transition-colors">
                    Contact &amp; Feedback
                  </a>
                </li>
                <li>
                  <a href="/support" onClick={(e) => handleLinkClick(e, '/support')} className="hover:text-accent-ink transition-colors">
                    Support
                  </a>
                </li>
                <li className="col-span-2 sm:col-span-1 pt-0.5 sm:pt-1">
                  <a
                    href={BUY_ME_A_COFFEE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-ink-2 hover:text-accent-ink transition-colors font-medium"
                  >
                    <span>Support Credentia</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 sm:mt-10 pt-6 sm:pt-7 border-t border-hairline flex flex-col gap-5 sm:gap-6">
            <div className="flex flex-col sm:flex-row items-center sm:items-center justify-between gap-3 text-[11px] font-mono text-ink-muted">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1 text-center sm:text-left">
                <span>No accounts</span>
                <span aria-hidden="true" className="text-ink-subtle">·</span>
                <span>No tracking cookies</span>
                <span aria-hidden="true" className="text-ink-subtle">·</span>
                <span>No payload database</span>
                <span aria-hidden="true" className="text-ink-subtle">·</span>
                <span>MIT License</span>
              </div>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="hidden sm:inline-flex btn-editorial-outline !min-h-[36px] !py-1.5 !px-3.5 !text-[11px] font-mono uppercase tracking-wider shrink-0"
              >
                <span>Back to top</span>
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </div>
            <Suspense
              fallback={
                <div
                  aria-hidden="true"
                  className="select-none overflow-hidden pt-1 pb-12 sm:pb-2 flex items-center justify-center sm:justify-start gap-1 text-[clamp(3.1rem,17vw,13rem)] font-semibold leading-[0.88] tracking-[-0.06em]"
                >
                  <BrandMark className="w-[0.78em] h-[0.78em] shrink-0 text-ink" title="" />
                  <span className="footer-wordmark">redentia.</span>
                </div>
              }
            >
              <FooterWordmark3D />
            </Suspense>
          </div>
        </div>
      </footer>

      <ScrollToTopButton resetKey={routeKey} />
      {quickFindOpen && (
        <Suspense fallback={null}>
          <QuickFindModal open={quickFindOpen} onClose={() => setQuickFindOpen(false)} />
        </Suspense>
      )}
    </div>
  );
};

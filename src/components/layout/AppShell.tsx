import React, { useState, useEffect } from 'react';
import { Menu, X, Search, ArrowUp, ArrowUpRight, WifiOff } from 'lucide-react';
import { Route, navigate } from '../../utils/router';
import { TOOL_CATEGORIES, TOOLS_REGISTRY } from '../../data/toolsRegistry';
import { BUY_ME_A_COFFEE_URL } from '../../utils/seo';
import { BrandLogo } from '../brand/BrandLogo';
import { ThemeToggle } from '../ui/ThemeToggle';
import { ScrollToTopButton } from '../ui/ScrollToTopButton';
import { cn } from '../../utils/cn';

interface AppShellProps {
  route: Route;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { label: 'Overview', href: '/', match: (r: Route) => r.name === 'home' },
  {
    label: 'Tools',
    href: '/tools',
    match: (r: Route) => r.name === 'tools' || r.name === 'tool' || r.name === 'category',
  },
  {
    label: 'Docs',
    href: '/docs',
    match: (r: Route) =>
      r.name === 'docs' || r.name === 'docs-getting-started' || r.name === 'docs-tool',
  },
  { label: 'Security', href: '/security', match: (r: Route) => r.name === 'security' },
  { label: 'Privacy', href: '/privacy', match: (r: Route) => r.name === 'privacy' },
];

export const AppShell: React.FC<AppShellProps> = ({ route, children }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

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

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [route]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  // Global "/" shortcut jumps to /tools when not typing inside a form field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (route.name !== 'tools') {
        e.preventDefault();
        navigate('/tools');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [route.name]);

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

      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-40 h-16 border-b border-hairline bg-header-bar backdrop-blur-md">
        <div className="mx-auto flex h-full w-full max-w-[1440px] 3xl:max-w-[1680px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            aria-label="Credentia Home"
            className="focus:outline-none rounded-md"
          >
            <BrandLogo subtitle="Security & File Workbench" />
          </a>

          {/* Desktop Navigation */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = item.match(route);
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap border',
                    active
                      ? 'bg-surface-raised text-ink border-strong'
                      : 'text-ink-3 hover:text-ink hover:bg-surface border-transparent'
                  )}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Right Action Zone */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/tools')}
              className="hidden lg:inline-flex items-center gap-2 rounded-md border border-hairline bg-surface-inset hover:border-strong hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer min-h-[34px]"
            >
              <Search className="w-3.5 h-3.5 text-ink-subtle" />
              <span>Find tool…</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface border border-hairline text-ink-muted">
                /
              </kbd>
            </button>

            <div className="hidden sm:block">
              <ThemeToggle compact />
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden inline-flex items-center justify-center rounded-md border border-hairline bg-surface p-2 text-ink-2 hover:text-ink hover:border-strong transition-colors cursor-pointer min-w-[44px] min-h-[44px]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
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

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          className="md:hidden fixed inset-x-0 top-16 z-30 border-b border-hairline bg-surface px-4 py-4 shadow-popover space-y-4 max-h-[calc(100vh-4rem)] overflow-y-auto"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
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

      {/* Main Content */}
      <main id="main-content" className="flex-1 w-full min-w-0">
        {children}
      </main>

      {/* Structured Multi-Column Footer */}
      <footer className="border-t border-hairline bg-surface">
        <div className="mx-auto w-full max-w-[1440px] 3xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {/* Brand Column */}
            <div className="space-y-4">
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
              <div className="space-y-1.5 pt-1">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  Theme
                </span>
                <ThemeToggle />
              </div>
            </div>

            {/* Categories Column */}
            <div className="space-y-2.5">
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                Tools &amp; Categories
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
            <div className="space-y-2.5">
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                Documentation
              </h3>
              <ul className="space-y-2 text-xs text-ink-3">
                <li>
                  <a href="/docs" onClick={(e) => handleLinkClick(e, '/docs')} className="hover:text-accent-ink transition-colors">
                    Documentation Home
                  </a>
                </li>
                <li>
                  <a href="/docs/getting-started" onClick={(e) => handleLinkClick(e, '/docs/getting-started')} className="hover:text-accent-ink transition-colors">
                    Getting Started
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

            {/* Legal & Support Column */}
            <div className="space-y-2.5">
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                Company &amp; Legal
              </h3>
              <ul className="space-y-2 text-xs text-ink-3">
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
                    Support &amp; Troubleshooting
                  </a>
                </li>
                <li className="pt-1">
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

          <div className="mt-10 pt-6 border-t border-hairline flex flex-col sm:flex-row items-center sm:items-center justify-between gap-3 text-[11px] font-mono text-ink-muted">
            <span className="hidden sm:inline">
              No accounts · No tracking cookies · No payload database · MIT License
            </span>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1.5 text-ink-3 hover:text-ink transition-colors cursor-pointer sm:ml-auto"
            >
              <span>Back to top</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </footer>

      <ScrollToTopButton resetKey={route.name + ('toolId' in route ? `:${route.toolId}` : '')} />
    </div>
  );
};

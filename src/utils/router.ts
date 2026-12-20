import { useState, useEffect, useCallback } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'tools'; category?: string }
  | { name: 'category'; categoryId: string }
  | { name: 'tool'; toolId: string }
  | { name: 'docs' }
  | { name: 'docs-getting-started' }
  | { name: 'docs-tool'; toolId: string }
  | { name: 'integrations' }
  | { name: 'integrations-mcp' }
  | { name: 'integrations-client'; clientId: string }
  | { name: 'integrations-troubleshooting' }
  | { name: 'integrations-changelog' }
  | { name: 'arsenal'; category?: string }
  | { name: 'arsenal-tool'; slug: string }
  | { name: 'engine' }
  | { name: 'security' }
  | { name: 'privacy' }
  | { name: 'terms' }
  | { name: 'about' }
  | { name: 'contact' }
  | { name: 'support' }
  | { name: 'changelog' }
  | { name: 'faq' }
  | { name: 'ai' }
  | { name: 'offline' }
  | { name: 'server-error'; message?: string }
  | { name: 'unauthorized'; reason?: string }
  | { name: 'not-found'; path: string };

export function parseRoute(pathname: string, search = ''): Route {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  if (cleanPath === '/') return { name: 'home' };
  if (cleanPath === '/tools') {
    const category = params.get('category') || undefined;
    return { name: 'tools', category };
  }
  if (cleanPath.startsWith('/tools/')) {
    const toolId = cleanPath.slice('/tools/'.length).split('/')[0];
    if (toolId) return { name: 'tool', toolId: decodeURIComponent(toolId) };
    return { name: 'tools' };
  }
  if (cleanPath.startsWith('/categories/')) {
    const categoryId = cleanPath.slice('/categories/'.length).split('/')[0];
    if (categoryId) return { name: 'category', categoryId: decodeURIComponent(categoryId) };
    return { name: 'tools' };
  }
  if (cleanPath === '/docs') return { name: 'docs' };
  if (cleanPath === '/docs/getting-started') return { name: 'docs-getting-started' };
  if (cleanPath.startsWith('/docs/tools/')) {
    const toolId = cleanPath.slice('/docs/tools/'.length).split('/')[0];
    if (toolId) return { name: 'docs-tool', toolId: decodeURIComponent(toolId) };
    return { name: 'docs' };
  }
  if (cleanPath === '/integrations') return { name: 'integrations' };
  if (cleanPath === '/integrations/mcp') return { name: 'integrations-mcp' };
  if (cleanPath === '/integrations/troubleshooting') return { name: 'integrations-troubleshooting' };
  if (cleanPath === '/integrations/changelog') return { name: 'integrations-changelog' };
  if (cleanPath.startsWith('/integrations/clients/')) {
    const clientId = cleanPath.slice('/integrations/clients/'.length).split('/')[0];
    if (clientId) return { name: 'integrations-client', clientId: decodeURIComponent(clientId) };
    return { name: 'integrations' };
  }
  if (cleanPath === '/arsenal') {
    const category = params.get('category') || undefined;
    return { name: 'arsenal', category };
  }
  if (cleanPath.startsWith('/arsenal/')) {
    const slug = cleanPath.slice('/arsenal/'.length).split('/')[0];
    if (slug) return { name: 'arsenal-tool', slug: decodeURIComponent(slug) };
    return { name: 'arsenal' };
  }
  if (cleanPath === '/engine') return { name: 'engine' };
  if (cleanPath === '/security') return { name: 'security' };
  if (cleanPath === '/privacy') return { name: 'privacy' };
  if (cleanPath === '/terms') return { name: 'terms' };
  if (cleanPath === '/about') return { name: 'about' };
  if (cleanPath === '/contact') return { name: 'contact' };
  if (cleanPath === '/support') return { name: 'support' };
  if (cleanPath === '/changelog') return { name: 'changelog' };
  if (cleanPath === '/faq') return { name: 'faq' };
  if (cleanPath === '/ai') return { name: 'ai' };
  if (cleanPath === '/offline') return { name: 'offline' };
  if (cleanPath === '/500' || cleanPath === '/error') {
    return { name: 'server-error', message: params.get('message') || undefined };
  }
  if (cleanPath === '/unauthorized' || cleanPath === '/forbidden' || cleanPath === '/403') {
    return { name: 'unauthorized', reason: params.get('reason') || undefined };
  }
  if (cleanPath === '/404') {
    return { name: 'not-found', path: '/404' };
  }
  return { name: 'not-found', path: cleanPath };
}

export function navigate(to: string, options?: { replace?: boolean }) {
  const target = to.startsWith('/') ? to : `/${to}`;
  const current = window.location.pathname + window.location.search;
  if (current === target) return;

  if (options?.replace) {
    window.history.replaceState({}, '', target);
  } else {
    window.history.pushState({}, '', target);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function goBack(fallback = '/tools') {
  if (window.history.length > 1) {
    window.history.back();
  } else {
    navigate(fallback);
  }
}

export function useRouter() {
  const [location, setLocation] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));

  useEffect(() => {
    const onPopState = () => {
      setLocation({
        pathname: window.location.pathname,
        search: window.location.search,
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const route = parseRoute(location.pathname, location.search);

  const handleGoBack = useCallback((fallback = '/tools') => {
    goBack(fallback);
  }, []);

  return {
    route,
    pathname: location.pathname,
    search: location.search,
    navigate,
    goBack: handleGoBack,
  };
}

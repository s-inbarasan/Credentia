import React, { Suspense, lazy, useEffect } from 'react';
import { Toaster } from 'sonner';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { FileDropProvider } from './context/FileDropContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { EngineProvider } from './context/EngineContext';
import { useRouter } from './utils/router';
import { applyPageMeta, getPageMeta } from './utils/seo';
import { HomePage } from './pages/HomePage';

// Route-level code splitting so initial page load only fetches HomePage essentials
const ToolsDirectoryPage = lazy(() =>
  import('./pages/ToolsDirectoryPage').then((m) => ({ default: m.ToolsDirectoryPage }))
);
const ToolWorkspacePage = lazy(() =>
  import('./pages/ToolWorkspacePage').then((m) => ({ default: m.ToolWorkspacePage }))
);
const DocsHomePage = lazy(() =>
  import('./pages/DocsPages').then((m) => ({ default: m.DocsHomePage }))
);
const GettingStartedPage = lazy(() =>
  import('./pages/DocsPages').then((m) => ({ default: m.GettingStartedPage }))
);
const ToolDocPage = lazy(() =>
  import('./pages/DocsPages').then((m) => ({ default: m.ToolDocPage }))
);
const AboutPage = lazy(() =>
  import('./pages/CompanyPages').then((m) => ({ default: m.AboutPage }))
);
const AiInfoPage = lazy(() =>
  import('./pages/CompanyPages').then((m) => ({ default: m.AiInfoPage }))
);
const ChangelogPage = lazy(() =>
  import('./pages/CompanyPages').then((m) => ({ default: m.ChangelogPage }))
);
const ContactPage = lazy(() =>
  import('./pages/CompanyPages').then((m) => ({ default: m.ContactPage }))
);
const FaqPage = lazy(() =>
  import('./pages/CompanyPages').then((m) => ({ default: m.FaqPage }))
);
const SecurityPage = lazy(() =>
  import('./pages/CompanyPages').then((m) => ({ default: m.SecurityPage }))
);
const SupportPage = lazy(() =>
  import('./pages/CompanyPages').then((m) => ({ default: m.SupportPage }))
);
const PrivacyPage = lazy(() =>
  import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPage }))
);
const TermsPage = lazy(() =>
  import('./pages/LegalPages').then((m) => ({ default: m.TermsPage }))
);
const IntegrationsHubPage = lazy(() =>
  import('./pages/integrations/IntegrationsHubPage').then((m) => ({ default: m.IntegrationsHubPage }))
);
const McpOverviewPage = lazy(() =>
  import('./pages/integrations/McpOverviewPage').then((m) => ({ default: m.McpOverviewPage }))
);
const ClientGuidePage = lazy(() =>
  import('./pages/integrations/ClientGuidePage').then((m) => ({ default: m.ClientGuidePage }))
);
const IntegrationsTroubleshootingPage = lazy(() =>
  import('./pages/integrations/IntegrationsSupportPages').then((m) => ({
    default: m.IntegrationsTroubleshootingPage,
  }))
);
const IntegrationsChangelogPage = lazy(() =>
  import('./pages/integrations/IntegrationsSupportPages').then((m) => ({
    default: m.IntegrationsChangelogPage,
  }))
);
const ArsenalDirectoryPage = lazy(() =>
  import('./pages/arsenal/ArsenalDirectoryPage').then((m) => ({ default: m.ArsenalDirectoryPage }))
);
const ArsenalDetailPage = lazy(() =>
  import('./pages/arsenal/ArsenalDetailPage').then((m) => ({ default: m.ArsenalDetailPage }))
);
const EnginePage = lazy(() =>
  import('./pages/engine/EnginePage').then((m) => ({ default: m.EnginePage }))
);
const NotFoundPage = lazy(() =>
  import('./pages/StatusPages').then((m) => ({ default: m.NotFoundPage }))
);
const OfflinePage = lazy(() =>
  import('./pages/StatusPages').then((m) => ({ default: m.OfflinePage }))
);
const ServerErrorPage = lazy(() =>
  import('./pages/StatusPages').then((m) => ({ default: m.ServerErrorPage }))
);
const UnauthorizedPage = lazy(() =>
  import('./pages/StatusPages').then((m) => ({ default: m.UnauthorizedPage }))
);

const RouteFallback: React.FC = () => (
  <div className="fluid-container py-16 flex items-center justify-center" role="status" aria-live="polite">
    <div className="inline-flex items-center gap-2.5 text-xs font-mono text-ink-muted">
      <span className="inline-block h-2 w-2 rounded-full bg-accent animate-pulse" aria-hidden="true" />
      <span>Loading view…</span>
    </div>
  </div>
);

const AppInner: React.FC = () => {
  const { route, goBack } = useRouter();
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let active = true;
    applyPageMeta(getPageMeta(route));
    // Dynamically enrich route metadata for heavy catalog pages without bloating the initial entry chunk
    if (route.name === 'integrations-client') {
      import('./data/mcpClients')
        .then(({ getMcpClientById }) => {
          if (!active) return;
          const client = getMcpClientById(route.clientId);
          if (client) {
            applyPageMeta({
              title: `${client.name} MCP Setup Guide — Credentia Integrations`,
              description: `Copy-ready ${client.configFormat.toUpperCase()} configuration, exact file paths, install, verify, and removal commands for connecting ${client.name} to Credentia MCP.`,
              path: `/integrations/clients/${client.id}`,
              type: 'article',
            });
          }
        })
        .catch(() => {});
    } else if (route.name === 'arsenal-tool') {
      import('./data/arsenalRegistry')
        .then(({ getArsenalToolBySlug }) => {
          if (!active) return;
          const item = getArsenalToolBySlug(route.slug);
          if (item) {
            applyPageMeta({
              title: `${item.name} — Setup, Safe Usage & Reference | Credentia Arsenal`,
              description: `${item.primaryCapability} License: ${item.license}. Platforms: ${item.platforms.join(', ')}.`,
              path: `/arsenal/${item.slug}`,
              type: 'article',
            });
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [route]);

  const renderRoute = () => {
    switch (route.name) {
      case 'home':
        return <HomePage />;
      case 'tools':
        return <ToolsDirectoryPage initialCategory={route.category} />;
      case 'category':
        return <ToolsDirectoryPage initialCategory={route.categoryId} />;
      case 'tool':
        return <ToolWorkspacePage toolId={route.toolId} onBack={goBack} />;
      case 'docs':
        return <DocsHomePage />;
      case 'docs-getting-started':
        return <GettingStartedPage />;
      case 'docs-tool':
        return <ToolDocPage toolId={route.toolId} />;
      case 'integrations':
        return <IntegrationsHubPage />;
      case 'integrations-mcp':
        return <McpOverviewPage />;
      case 'integrations-client':
        return <ClientGuidePage clientId={route.clientId} />;
      case 'integrations-troubleshooting':
        return <IntegrationsTroubleshootingPage />;
      case 'integrations-changelog':
        return <IntegrationsChangelogPage />;
      case 'arsenal':
        return <ArsenalDirectoryPage initialCategory={route.category} />;
      case 'arsenal-tool':
        return <ArsenalDetailPage slug={route.slug} />;
      case 'engine':
        return <EnginePage />;
      case 'security':
        return <SecurityPage />;
      case 'privacy':
        return <PrivacyPage />;
      case 'terms':
        return <TermsPage />;
      case 'about':
        return <AboutPage />;
      case 'contact':
        return <ContactPage />;
      case 'support':
        return <SupportPage />;
      case 'changelog':
        return <ChangelogPage />;
      case 'faq':
        return <FaqPage />;
      case 'ai':
        return <AiInfoPage />;
      case 'offline':
        return <OfflinePage />;
      case 'server-error':
        return <ServerErrorPage message={route.message} />;
      case 'unauthorized':
        return <UnauthorizedPage reason={route.reason} />;
      case 'not-found':
        return <NotFoundPage path={route.path} />;
    }
  };

  return (
    <>
      <Toaster
        position="top-right"
        theme={resolvedTheme}
        toastOptions={{
          style: {
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            color: 'var(--ink)',
            fontSize: '12px',
          },
        }}
      />
      <EngineProvider>
        <FileDropProvider>
          <AppShell route={route}>
            <Suspense fallback={<RouteFallback />}>{renderRoute()}</Suspense>
          </AppShell>
        </FileDropProvider>
      </EngineProvider>
    </>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AppInner />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;

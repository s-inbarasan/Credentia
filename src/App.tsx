import React, { useEffect } from 'react';
import { Toaster } from 'sonner';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { FileDropProvider } from './context/FileDropContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { useRouter } from './utils/router';
import { applyPageMeta, getPageMeta } from './utils/seo';
import { HomePage } from './pages/HomePage';
import { ToolsDirectoryPage } from './pages/ToolsDirectoryPage';
import { ToolWorkspacePage } from './pages/ToolWorkspacePage';
import { DocsHomePage, GettingStartedPage, ToolDocPage } from './pages/DocsPages';
import {
  AboutPage,
  AiInfoPage,
  ChangelogPage,
  ContactPage,
  FaqPage,
  SecurityPage,
  SupportPage,
} from './pages/CompanyPages';
import { PrivacyPage, TermsPage } from './pages/LegalPages';
import {
  NotFoundPage,
  OfflinePage,
  ServerErrorPage,
  UnauthorizedPage,
} from './pages/StatusPages';

const AppInner: React.FC = () => {
  const { route, goBack } = useRouter();
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    applyPageMeta(getPageMeta(route));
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
      <FileDropProvider>
        <AppShell route={route}>{renderRoute()}</AppShell>
      </FileDropProvider>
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

import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { BrandMark } from '../components/brand/BrandLogo';
import { BackButton } from '../components/ui/WorkbenchUI';
import { navigate } from '../utils/router';

export const NotFoundPage: React.FC<{ path?: string; message?: string }> = ({ path, message }) => (
  <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-14 lg:py-20 space-y-4">
    <BackButton fallback="/" />
    <div className="rounded-lg border border-hairline bg-surface p-6 sm:p-10 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <span className="font-mono text-xs uppercase tracking-[0.14em] text-accent-ink block">
            HTTP 404
          </span>
          <h1 className="text-xl font-semibold text-ink">Page or tool not found</h1>
        </div>
        <span className="text-ink shrink-0 hidden sm:block">
          <BrandMark size={28} />
        </span>
      </div>

      <p className="text-sm text-ink-3 leading-relaxed">
        {message || 'The requested path does not match any active route or tool workspace inside Credentia.'}
      </p>

      {path && (
        <div className="rounded-md border border-hairline bg-surface-inset px-3.5 py-2 font-mono text-xs text-ink-muted break-all">
          Requested: {path}
        </div>
      )}

      <div className="flex flex-wrap gap-3 pt-2">
        <button
          type="button"
          onClick={() => navigate('/tools')}
          className="rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 transition-colors cursor-pointer min-h-[42px]"
        >
          Browse Tools Directory
        </button>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 transition-colors cursor-pointer min-h-[42px]"
        >
          <span>Return Home</span>
        </button>
      </div>
    </div>
  </div>
);

export const UnauthorizedPage: React.FC<{ reason?: string }> = ({ reason }) => (
  <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-14 lg:py-20 space-y-4">
    <BackButton fallback="/tools" />
    <div className="rounded-lg border border-danger-border bg-surface p-6 sm:p-10 space-y-5">
      <div className="space-y-1">
        <span className="font-mono text-xs uppercase tracking-[0.14em] text-danger-ink block">
          HTTP 403 · Access Restricted
        </span>
        <h1 className="text-xl font-semibold text-ink">Request blocked by security policy</h1>
      </div>

      <p className="text-sm text-ink-3 leading-relaxed">
        {reason ||
          'Credentia does not require accounts or sign-in, so 401/403 responses only occur when a stateless proxy target resolves to a loopback, private RFC 1918, link-local, or cloud metadata address — or uses disallowed credentials or protocols.'}
      </p>

      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-1.5 text-xs text-ink-muted">
        <p className="font-medium text-ink-2">Permitted targets</p>
        <p>Publicly routable HTTP/HTTPS domains and public IP addresses without embedded userinfo credentials.</p>
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <button
          type="button"
          onClick={() => navigate('/security')}
          className="rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 transition-colors cursor-pointer min-h-[42px]"
        >
          Review Security Policy
        </button>
        <button
          type="button"
          onClick={() => navigate('/tools')}
          className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 transition-colors cursor-pointer min-h-[42px]"
        >
          <span>Tools Directory</span>
        </button>
      </div>
    </div>
  </div>
);

export const ServerErrorPage: React.FC<{ message?: string }> = ({ message }) => (
  <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-14 lg:py-20 space-y-4">
    <BackButton fallback="/" />
    <div className="rounded-lg border border-danger-border bg-surface p-6 sm:p-10 space-y-5">
      <div className="space-y-1">
        <span className="font-mono text-xs uppercase tracking-[0.14em] text-danger-ink block">
          HTTP 500
        </span>
        <h1 className="text-xl font-semibold text-ink">Unexpected error occurred</h1>
      </div>

      <p className="text-sm text-ink-3 leading-relaxed">
        {message || 'Something went wrong while completing this request. No local files or secrets were uploaded.'}
      </p>

      <div className="flex flex-wrap gap-3 pt-2">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[42px]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 cursor-pointer min-h-[42px]"
        >
          <span>Return Home</span>
        </button>
      </div>
    </div>
  </div>
);

export const OfflinePage: React.FC = () => {
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-14 lg:py-20 space-y-4">
      <BackButton fallback="/" />
      <div className="rounded-lg border border-hairline bg-surface p-6 sm:p-10 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-accent-ink block">
              {online ? 'Connection restored' : 'Offline mode'}
            </span>
            <h1 className="text-xl font-semibold text-ink">
              {online ? 'You are back online' : 'No internet connection'}
            </h1>
          </div>
          <span className="text-ink shrink-0 hidden sm:block">
            <BrandMark size={28} />
          </span>
        </div>

        <p className="text-sm text-ink-3 leading-relaxed">
          {online
            ? 'Network access is available again. You can reload the page or return to the workbench.'
            : 'Credentia’s cached browser-side tools continue working offline, while live HTTP Header and DNS checks require an active internet connection.'}
        </p>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2.5 cursor-pointer min-h-[42px]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry connection</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover text-ink text-xs font-medium px-4 py-2.5 cursor-pointer min-h-[42px]"
          >
            <span>Return Home</span>
          </button>
        </div>
      </div>
    </div>
  );
};

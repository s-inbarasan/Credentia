import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RotateCcw, Home } from 'lucide-react';
import { BrandMark } from '../brand/BrandLogo';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('Credentia ErrorBoundary caught:', error, errorInfo);
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.href = '/';
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-lg border border-hairline bg-surface p-6 sm:p-8 space-y-6">
            <div className="space-y-3">
              <span className="text-ink inline-flex">
                <BrandMark size={28} />
              </span>
              <span className="block font-mono text-xs uppercase tracking-widest text-accent-ink">
                Application Error
              </span>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">
                Something interrupted this workspace
              </h1>
              <p className="text-sm text-ink-3 leading-relaxed">
                No data was sent to any external service. You can reload the view or return to the main overview.
              </p>
            </div>

            {this.state.errorMessage && (
              <div className="rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-ink-2 break-words">
                {this.state.errorMessage}
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2.5 text-xs font-semibold text-on-accent hover:bg-accent-hover transition-colors cursor-pointer min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-2 rounded-md border border-hairline bg-surface-raised px-4 py-2.5 text-xs font-medium text-ink hover:border-strong transition-colors cursor-pointer min-h-[40px]"
              >
                <Home className="w-3.5 h-3.5" />
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

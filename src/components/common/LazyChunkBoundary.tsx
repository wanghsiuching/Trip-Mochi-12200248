import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

/**
 * Wraps React.lazy with retry attempts to survive transient network blips
 * or momentary dev-server restarts when fetching code-split modules.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries = 2,
  retryDelayMs = 350
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
        }
      }
    }
    throw lastError;
  });
}

interface LazyErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  description?: string;
}

interface LazyErrorBoundaryState {
  hasError: boolean;
}

export class LazyErrorBoundary extends Component<LazyErrorBoundaryProps, LazyErrorBoundaryState> {
  declare readonly props: Readonly<LazyErrorBoundaryProps>;
  state: LazyErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): LazyErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Lazy module load failed:', error, info);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="py-16 px-6 flex flex-col items-center justify-center text-center gap-3">
          <div className="max-w-sm w-full bg-white border-2 border-[#E6E0D2] rounded-3xl p-6 shadow-sm space-y-3">
            <h3 className="text-base font-black text-cocoa">
              {this.props.title || '頁面暫時無法載入'}
            </h3>
            <p className="text-xs font-bold text-gray-500 leading-relaxed">
              {this.props.description || '可能是連線暫時中斷或版本剛更新，請重新載入頁面後再試一次。'}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-sage text-white text-xs font-black shadow-sm hover:opacity-90 active:scale-95 transition-all cursor-pointer"
            >
              <RefreshCw size={14} strokeWidth={2.5} />
              <span>重新載入頁面</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

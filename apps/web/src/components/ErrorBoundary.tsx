import { RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { applyAppUpdate } from '../lib/appUpdate';

const CHUNK_RELOAD_KEY = 'budget_last_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = `${error.name} ${error.message}`.toLowerCase();
  return (
    msg.includes('chunkloaderror') ||
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('loading chunk') ||
    msg.includes('error loading dynamically imported module')
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  inline?: boolean;
  fallbackTo?: string;
  fallbackLabel?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
    };
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false });
    }
  }

  override componentDidCatch(error: unknown, _info: ErrorInfo): void {
    // Auto-reload once when a stale lazy chunk fails right after a fresh production deploy
    if (isChunkLoadError(error)) {
      try {
        const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? '0');
        const now = Date.now();
        if (!Number.isFinite(lastReload) || now - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
          void applyAppUpdate();
        }
      } catch {
        // ignore storage errors and fall back to manual reload button
      }
    }
  }

  private handleReload = () => {
    void applyAppUpdate();
  };

  private handleRetry = () => {
    this.setState({ hasError: false, isChunkError: false });
  };

  private handleGoHome = () => {
    window.location.assign(this.props.fallbackTo ?? '/');
  };

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { inline = false, fallbackLabel = 'На главную' } = this.props;
    const outerClass = inline
      ? 'flex min-h-[280px] w-full items-center justify-center rounded-2xl border border-border bg-surface/60 px-4 py-8'
      : 'flex min-h-[100dvh] w-full items-center justify-center bg-bg px-4 py-8';

    return (
      <div className={outerClass}>
        <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <RefreshCw className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-base font-semibold text-text">
            {this.state.isChunkError ? 'Вышло обновление приложения' : 'Что-то пошло не так'}
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            {this.state.isChunkError
              ? 'Обновите страницу, чтобы загрузить новую версию.'
              : 'Произошла непредвиденная ошибка интерфейса. Ваши данные в безопасности.'}
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={inline && !this.state.isChunkError ? this.handleRetry : this.handleReload}
              className="no-select flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90"
            >
              <RefreshCw className="h-4 w-4" />
              {inline && !this.state.isChunkError ? 'Попробовать снова' : 'Обновить страницу'}
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="no-select flex min-h-[40px] w-full items-center justify-center rounded-xl border border-border bg-bg px-4 text-sm font-medium text-text-secondary active:bg-surface-subtle"
            >
              {fallbackLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

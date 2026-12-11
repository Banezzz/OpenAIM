import React from 'react';
import { RotateCcw, TriangleAlert, X } from 'lucide-react';
import type { AppLanguage } from '../../core/types';

export interface ChunkErrorBoundaryProps {
  children: React.ReactNode;
  /** Defaults to the document language. */
  lang?: AppLanguage;
  /** Clears a caught error when it changes, e.g. the id of the active modal. */
  resetKey?: string | number | null;
  /**
   * Must stop rendering the failed child, e.g. by closing the modal: `React.lazy` keeps its
   * rejection, so a child that is still mounted fails again right after the banner is dismissed.
   */
  onDismiss?: () => void;
}

interface ChunkErrorBoundaryState {
  error: unknown;
  hasError: boolean;
}

const CHUNK_ERROR_PATTERN =
  /dynamically imported module|importing a module script failed|unable to preload css|loading (?:css )?chunk/i;

/** Recognizes a failed lazy import across Chromium, Firefox, WebKit, and webpack-style loaders. */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'ChunkLoadError' || CHUNK_ERROR_PATTERN.test(error.message);
}

export class ChunkErrorBoundary extends React.Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  state: ChunkErrorBoundaryState = { error: null, hasError: false };

  static getDerivedStateFromError(error: unknown): ChunkErrorBoundaryState {
    return { error, hasError: true };
  }

  componentDidUpdate(prevProps: ChunkErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) this.clearError();
  }

  private clearError = (): void => {
    this.setState({ error: null, hasError: false });
  };

  private handleDismiss = (): void => {
    this.props.onDismiss?.();
    this.clearError();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;

    const lang =
      this.props.lang ?? (typeof document !== 'undefined' ? document.documentElement.lang : 'zh-CN');
    const isEn = lang === 'en-US';
    const text = isChunkLoadError(this.state.error)
      ? {
          title: isEn ? 'This panel could not be loaded' : '界面模块加载失败',
          body: isEn
            ? 'OpenAim was probably updated while this page was open, or the network dropped. Your saved settings and history are safe.'
            : '可能是页面打开期间 OpenAim 已更新，或网络中断。已保存的设置与训练记录不受影响。',
        }
      : {
          title: isEn ? 'This panel ran into an error' : '界面模块运行出错',
          body: isEn
            ? 'Reload to recover. Your saved settings and history are safe.'
            : '刷新页面即可恢复。已保存的设置与训练记录不受影响。',
        };

    return (
      <div className="pointer-events-none fixed inset-x-0 top-20 z-[110] flex justify-center px-4">
        <div
          role="alert"
          data-testid="chunk-error-banner"
          className="pointer-events-auto flex w-full max-w-md flex-col gap-3 border p-4"
          style={{
            backgroundColor: 'var(--bg-panel-elevated)',
            borderColor: 'var(--accent-red-border)',
            borderRadius: 'var(--radius-card)',
            boxShadow: 'var(--shadow-modal)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-start gap-3">
            <TriangleAlert
              className="mt-0.5 h-5 w-5 shrink-0"
              style={{ color: 'var(--accent-amber)' }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold">{text.title}</div>
              <p
                className="mt-1 text-xs leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {text.body}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={this.handleDismiss}
              className="oa-pill px-3 text-xs font-semibold"
            >
              <X className="h-3.5 w-3.5" />
              <span>{isEn ? 'Dismiss' : '关闭'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ms-btn-primary inline-flex h-8 items-center gap-1.5 px-3.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isEn ? 'Reload Latest Version' : '刷新载入新版本'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}

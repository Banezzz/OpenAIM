import React from 'react';
import { ArrowLeftRight, BookOpen, History, Settings } from 'lucide-react';
import { MAX_HISTORY_RUNS } from '../../core/storage';
import type { DisplaySettings } from '../../core/types';

export interface TopBarProps {
  theme: DisplaySettings['uiTheme'];
  historyCount: number;
  onCycleTheme: (next: DisplaySettings['uiTheme']) => void;
  onOpenSettings: () => void;
  onOpenMetricsInfo: () => void;
  onOpenConverter: () => void;
  onOpenHistory: () => void;
  onGoHome: () => void;
}

const THEME_OPTIONS: Array<{ id: DisplaySettings['uiTheme']; label: string }> = [
  { id: 'cute', label: '♥可爱UI' },
  { id: 'dark', label: '暗黑' },
  { id: 'light', label: '经典' },
];

export const TopBar = React.memo(function TopBar({
  theme,
  historyCount,
  onCycleTheme,
  onOpenSettings,
  onOpenMetricsInfo,
  onOpenConverter,
  onOpenHistory,
  onGoHome,
}: TopBarProps): React.ReactElement {
  return (
    <header
      className="flex h-[56px] w-full shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-5"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-main)',
      }}
    >
      {/* Left brand mark */}
      <button
        type="button"
        onClick={onGoHome}
        className="group flex shrink-0 cursor-pointer items-center gap-2.5 text-left transition-opacity hover:opacity-90"
        title="返回主靶场"
      >
        <span
          className="relative flex h-9 w-9 items-center justify-center rounded-[10px] font-black tracking-tight text-white shadow-sm"
          style={{ backgroundColor: 'var(--bg-dark)' }}
        >
          <span className="text-[13px] leading-none">ML</span>
          <span
            className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: 'var(--accent-red)' }}
          />
        </span>
        <span className="flex flex-col leading-tight">
          <span
            className="text-[15px] font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            MsLab Local
          </span>
          <span
            className="text-[10.5px] font-medium tracking-wide"
            style={{ color: 'var(--text-muted)' }}
          >
            毫秒练枪室
          </span>
        </span>
      </button>

      {/* Right controls */}
      <nav className="flex min-w-0 items-center gap-2 overflow-x-auto py-1">
        {/* Theme segmented selector */}
        <div
          className="flex shrink-0 items-center rounded-lg border p-0.5"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-main)',
          }}
          role="group"
          aria-label="界面主题切换"
        >
          {THEME_OPTIONS.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCycleTheme(opt.id)}
                className="cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-all"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--bg-card)',
                        color: opt.id === 'cute' ? 'var(--accent-red)' : 'var(--text-primary)',
                        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                      }
                    : {
                        color: 'var(--text-secondary)',
                      }
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Converter */}
        <button
          type="button"
          onClick={onOpenConverter}
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors hover:brightness-[0.98]"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-main)',
            color: 'var(--text-primary)',
          }}
        >
          <ArrowLeftRight className="h-3.5 w-3.5 opacity-70" />
          <span>换算器</span>
        </button>

        {/* Settings (teal-tinted border matching mslab.gg) */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors"
          style={{
            backgroundColor: 'var(--accent-teal-soft)',
            borderColor: 'var(--accent-teal)',
            color: 'var(--accent-teal)',
          }}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>设置</span>
        </button>

        {/* Metrics info */}
        <button
          type="button"
          onClick={onOpenMetricsInfo}
          className="hidden h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors sm:flex"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-main)',
            color: 'var(--text-primary)',
          }}
        >
          <BookOpen className="h-3.5 w-3.5 opacity-70" />
          <span>数据说明</span>
        </button>

        {/* Test history with coral badge */}
        <button
          type="button"
          onClick={onOpenHistory}
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-main)',
            color: 'var(--text-primary)',
          }}
        >
          <History className="h-3.5 w-3.5 opacity-70" />
          <span>测试历史</span>
          <span
            className="font-mono-num rounded px-1.5 py-0.5 text-[11px] font-bold leading-none"
            style={{
              backgroundColor: 'var(--accent-red-soft)',
              color: 'var(--accent-red)',
            }}
          >
            {historyCount}/{MAX_HISTORY_RUNS}
          </span>
        </button>
      </nav>
    </header>
  );
});

TopBar.displayName = 'TopBar';

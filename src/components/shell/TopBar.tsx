import React from 'react';
import { ArrowLeftRight, Award, BookOpen, Download, History, Settings } from 'lucide-react';
import { BRAND_NAME, tr, type I18nKey } from '../../core/i18n';
import { MAX_HISTORY_RUNS } from '../../core/storage';
import type { AppLanguage, DisplaySettings } from '../../core/types';

export interface TopBarProps {
  theme: DisplaySettings['uiTheme'];
  historyCount: number;
  onCycleTheme: (next: DisplaySettings['uiTheme']) => void;
  onOpenSettings: () => void;
  onOpenMetricsInfo: () => void;
  onOpenConverter: () => void;
  onOpenHistory: () => void;
  onGoHome: () => void;
  lang?: AppLanguage;
  onToggleLang?: () => void;
  onOpenRankCard?: () => void;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
}

const THEME_OPTIONS: Array<{ id: DisplaySettings['uiTheme']; labelKey: I18nKey }> = [
  { id: 'cute', labelKey: 'nav.themeCute' },
  { id: 'dark', labelKey: 'nav.themeDark' },
  { id: 'light', labelKey: 'nav.themeLight' },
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
  lang,
  onToggleLang,
  onOpenRankCard,
  canInstallPwa,
  onInstallPwa,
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
        title={lang === 'en-US' ? 'Back to home' : '返回主靶场'}
      >
        <span
          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] shadow-sm"
          style={{ backgroundColor: '#0B0F14' }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 36 36" className="h-full w-full" fill="none">
            <circle cx="18" cy="18" r="11" stroke="#FF4655" strokeWidth="1.6" />
            <path
              d="M18 3.5v5M18 27.5v5M3.5 18h5M27.5 18h5"
              stroke="#2DD4BF"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <text
              x="18"
              y="21.6"
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="800"
              fontFamily="system-ui, sans-serif"
              fill="#FFFFFF"
              letterSpacing="-0.3"
            >
              OA
            </text>
          </svg>
        </span>
        <span className="flex flex-col leading-tight">
          <span
            className="text-[15px] font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {BRAND_NAME}
          </span>
          <span
            className="text-[10.5px] font-medium tracking-wide"
            style={{ color: 'var(--text-muted)' }}
          >
            {tr(lang, 'brand.subtitle')}
          </span>
        </span>
      </button>

      {/* Right controls */}
      <nav className="flex min-w-0 items-center gap-2 overflow-x-auto py-1">
        {canInstallPwa && onInstallPwa && (
          <button
            type="button"
            onClick={onInstallPwa}
            className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap transition-colors hover:brightness-[0.98]"
            style={{
              backgroundColor: 'transparent',
              borderColor: 'var(--accent-teal)',
              color: 'var(--accent-teal)',
            }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{tr(lang, 'nav.installPwa')}</span>
          </button>
        )}

        {/* Theme segmented selector */}
        <div
          className="flex shrink-0 items-center rounded-lg border p-0.5"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-main)',
          }}
          role="group"
          aria-label={lang === 'en-US' ? 'Theme' : '界面主题切换'}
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
                {tr(lang, opt.labelKey)}
              </button>
            );
          })}
        </div>

        {onOpenRankCard && (
          <button
            type="button"
            onClick={onOpenRankCard}
            className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors hover:brightness-[0.98]"
            style={{
              backgroundColor: 'var(--accent-red-soft)',
              borderColor: 'var(--accent-red)',
              color: 'var(--accent-red)',
            }}
          >
            <Award className="h-3.5 w-3.5" />
            <span>{tr(lang, 'nav.rankCard')}</span>
          </button>
        )}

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
          <span>{tr(lang, 'nav.converter')}</span>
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
          <span>{tr(lang, 'nav.settings')}</span>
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
          <span>{tr(lang, 'nav.metrics')}</span>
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
          <span>{tr(lang, 'nav.history')}</span>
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

        {onToggleLang && (
          <button
            type="button"
            onClick={onToggleLang}
            className="flex h-8 shrink-0 cursor-pointer items-center rounded-lg border p-0.5 text-[11px] font-bold whitespace-nowrap"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-main)',
            }}
            aria-label="Language / 语言"
          >
            {(['zh-CN', 'en-US'] as const).map((code) => {
              const active = (lang === 'en-US' ? 'en-US' : 'zh-CN') === code;
              return (
                <span
                  key={code}
                  className="rounded-[6px] px-2 py-1 leading-none transition-all"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--bg-card)',
                          color: 'var(--text-primary)',
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                        }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {code === 'zh-CN' ? '中' : 'EN'}
                </span>
              );
            })}
          </button>
        )}
      </nav>
    </header>
  );
});

TopBar.displayName = 'TopBar';

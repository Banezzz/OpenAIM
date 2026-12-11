import React from 'react';
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  Download,
  History,
  Maximize2,
  Minimize2,
  Search,
  Settings,
} from 'lucide-react';
import { BRAND_NAME, tr } from '../../core/i18n';
import { PREAIM_ROUTE_CATALOG } from '../../core/preaimCatalog';
import { BUILTIN_SCENARIOS } from '../../core/scenarios';
import { IMMERSION_SHORTCUT_LABEL } from '../../core/shellShortcuts';
import { MAX_HISTORY_RUNS } from '../../core/storage';
import { getUiThemePreset, UI_THEME_IDS } from '../../core/themes';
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
  immersionMode?: boolean;
  onToggleImmersion?: () => void;
  onOpenCommandPalette?: () => void;
  /** Without it the theme pill steps through `UI_THEME_IDS` via `onCycleTheme`. */
  onOpenThemeStudio?: () => void;
}

/** Secondary labels collapse to icons below 1536px so that the whole bar fits at 1280px. */
const WIDE_LABEL = 'hidden 2xl:inline';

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
  immersionMode = false,
  onToggleImmersion,
  onOpenCommandPalette,
  onOpenThemeStudio,
}: TopBarProps): React.ReactElement {
  const isEn = lang === 'en-US';
  const preset = getUiThemePreset(theme);
  const themeName = isEn ? preset.nameEn : preset.nameZh;
  const [shellHex, , primaryHex, secondaryHex] = preset.swatches;

  const handleThemePill = (): void => {
    if (onOpenThemeStudio) {
      onOpenThemeStudio();
      return;
    }
    onCycleTheme(UI_THEME_IDS[(UI_THEME_IDS.indexOf(theme) + 1) % UI_THEME_IDS.length]);
  };
  const themePillHint = onOpenThemeStudio
    ? tr(lang, 'themeStudio.open')
    : isEn
      ? 'Next theme'
      : '切换到下一个主题';

  return (
    <header
      className="flex h-[56px] w-full shrink-0 items-center justify-between gap-3 border-b px-4"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-main)',
      }}
    >
      {/* Brand */}
      <button
        type="button"
        onClick={onGoHome}
        className="group flex shrink-0 cursor-pointer items-center gap-2.5 text-left transition-opacity hover:opacity-90"
        title={isEn ? 'Back to home' : '返回主靶场'}
      >
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
          style={{ backgroundColor: 'var(--bg-dark)', boxShadow: '0 0 0 1px var(--border-glow)' }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 36 36" className="h-full w-full" fill="none">
            <circle cx="18" cy="18" r="11" stroke="var(--hud-accent)" strokeWidth="1.6" />
            <path
              d="M18 3.5v5M18 27.5v5M3.5 18h5M27.5 18h5"
              stroke={secondaryHex}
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

      {/* Command search */}
      {onOpenCommandPalette && (
        <button
          type="button"
          onClick={onOpenCommandPalette}
          data-testid="topbar-command-search"
          title={tr(lang, 'palette.shortcutHint')}
          className="oa-pill min-w-0 max-w-[460px] flex-1 px-3 text-xs font-medium"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-red)' }} />
          <span className="min-w-0 truncate">
            {isEn
              ? 'Search Drills, Maps & Themes'
              : `搜索 ${BUILTIN_SCENARIOS.length} 科目 / ${PREAIM_ROUTE_CATALOG.length} 路线 / 主题`}
          </span>
          <kbd
            className="font-mono-num ml-auto shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            ⌘K
          </kbd>
        </button>
      )}

      {/* Right controls */}
      <nav className="ms-scroll flex min-w-0 shrink-0 items-center gap-1.5 overflow-x-auto py-1">
        {canInstallPwa && onInstallPwa && (
          <button
            type="button"
            onClick={onInstallPwa}
            title={tr(lang, 'nav.installPwa')}
            aria-label={tr(lang, 'nav.installPwa')}
            className="oa-pill px-2.5 text-xs font-medium"
            style={{ borderColor: 'var(--accent-teal)', color: 'var(--accent-teal)' }}
          >
            <Download className="h-3.5 w-3.5" />
            <span className={WIDE_LABEL}>{tr(lang, 'nav.installPwa')}</span>
          </button>
        )}

        {/* Theme Studio */}
        <button
          type="button"
          onClick={handleThemePill}
          data-testid="topbar-theme-pill"
          title={themePillHint}
          aria-label={isEn ? `${themePillHint}: ${themeName}` : `${themePillHint}：${themeName}`}
          className="oa-pill px-2.5 text-xs font-semibold"
        >
          <span className="flex items-center" aria-hidden="true">
            {[shellHex, primaryHex, secondaryHex].map((hex, idx) => (
              <span
                key={hex}
                className="h-3.5 w-3.5 rounded-full border"
                style={{
                  backgroundColor: hex,
                  borderColor: 'var(--border-strong)',
                  marginLeft: idx === 0 ? 0 : -4,
                }}
              />
            ))}
          </span>
          <span>{themeName}</span>
        </button>

        {/* Immersion theatre */}
        {onToggleImmersion && (
          <button
            type="button"
            onClick={onToggleImmersion}
            aria-pressed={immersionMode}
            data-testid="topbar-immersion-toggle"
            title={`${tr(lang, immersionMode ? 'immersion.exit' : 'immersion.enter')} (${IMMERSION_SHORTCUT_LABEL})`}
            className="oa-pill px-2.5 text-xs font-semibold"
          >
            {immersionMode ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span>
              {immersionMode ? (isEn ? 'Cockpit' : '驾驶舱') : isEn ? 'Immersion' : '沉浸态'}
            </span>
          </button>
        )}

        <span
          className="mx-0.5 h-5 w-px shrink-0"
          style={{ backgroundColor: 'var(--border-main)' }}
          aria-hidden="true"
        />

        {[
          ...(onOpenRankCard
            ? [{ label: tr(lang, 'nav.rankCard'), icon: Award, onClick: onOpenRankCard }]
            : []),
          { label: tr(lang, 'nav.converter'), icon: ArrowLeftRight, onClick: onOpenConverter },
          { label: tr(lang, 'nav.metrics'), icon: BookOpen, onClick: onOpenMetricsInfo },
        ].map(({ label, icon: Icon, onClick }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            title={label}
            aria-label={label}
            className="oa-pill px-2.5 text-xs font-medium"
          >
            <Icon className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <span className={WIDE_LABEL}>{label}</span>
          </button>
        ))}

        {/* Test history with run count */}
        <button
          type="button"
          onClick={onOpenHistory}
          title={tr(lang, 'nav.history')}
          className="oa-pill px-2.5 text-xs font-medium"
        >
          <History className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
          <span className="sr-only 2xl:not-sr-only">{tr(lang, 'nav.history')}</span>
          <span
            className="font-mono-num rounded px-1.5 py-0.5 text-[10.5px] font-bold leading-none"
            style={{
              backgroundColor: 'var(--accent-red-soft)',
              color: 'var(--accent-red)',
            }}
          >
            {historyCount}/{MAX_HISTORY_RUNS}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="oa-pill px-2.5 text-xs font-semibold"
        >
          <Settings className="h-3.5 w-3.5" style={{ color: 'var(--accent-teal)' }} />
          <span>{tr(lang, 'nav.settings')}</span>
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
            aria-label={isEn ? 'Switch to Chinese' : '切换为英文界面'}
          >
            {(['zh-CN', 'en-US'] as const).map((code) => {
              const active = isEn === (code === 'en-US');
              return (
                <span
                  key={code}
                  className="rounded-[6px] px-2 py-1 leading-none transition-all"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--bg-card)',
                          color: 'var(--text-primary)',
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.16)',
                        }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {code === 'en-US' ? 'EN' : isEn ? 'ZH' : '中'}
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  ListChecks,
  Search,
  SlidersHorizontal,
  Star,
  X,
  Zap,
} from 'lucide-react';
import { GAME_PRESETS } from '../../core/defaults';
import { FLASH_AGENT_SPECS, getEnabledFlashAgents } from '../../core/flashMath';
import { formatTag, tr, type I18nKey } from '../../core/i18n';
import {
  calcCmPer360,
  calcEdpi,
  computeActualFov,
  formatSens,
  getActiveSens,
  getYawForGame,
} from '../../core/sensitivity';
import type { AppLanguage, AppSettings, ScenarioConfig } from '../../core/types';
import { ScenarioIcon } from '../common/ScenarioIcon';

export type SidebarFilter = 'recent' | 'favorite' | 'strafe' | 'hold' | 'custom';

export interface LeftSidebarProps {
  scenarios: ScenarioConfig[];
  activeScenarioId: string;
  filter: SidebarFilter;
  favorites: string[];
  recentIds: string[];
  settings: AppSettings;
  durationSec: number;
  totalScenarioCount: number;
  actualFov?: { hfov: number; vfov: number };
  onFilterChange: (f: SidebarFilter) => void;
  onSelectScenario: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onOpenTrend: (scenarioId: string) => void;
  onOpenLibrary: () => void;
  onOpenTuner: () => void;
  onOpenPlaylists: () => void;
  onStartPreaim: () => void;
  onOpenFlash: () => void;
  onToggleFlashQuick: () => void;
  onUpdateDpi: (dpi: number) => void;
  onUpdateSens: (sens: number) => void;
  onUpdateDuration: (sec: number) => void;
  onToggleRawInput: () => void;
  onOpenConverter: () => void;
  onOpenCommandPalette?: () => void;
}

const FILTER_TABS: Array<{ id: SidebarFilter; labelKey: I18nKey }> = [
  { id: 'recent', labelKey: 'sidebar.filter.recent' },
  { id: 'favorite', labelKey: 'sidebar.filter.favorite' },
  { id: 'strafe', labelKey: 'sidebar.filter.strafe' },
  { id: 'hold', labelKey: 'sidebar.filter.hold' },
  { id: 'custom', labelKey: 'sidebar.filter.custom' },
];

const DURATION_CHOICES = [15, 30, 45, 60] as const;

function matchesQuery(scenario: ScenarioConfig, tokens: readonly string[], lang: AppLanguage): boolean {
  const haystack = [
    scenario.name,
    scenario.id,
    ...scenario.tags,
    ...scenario.tags.map((tag) => formatTag(lang, tag)),
  ]
    .join(' ')
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

/** Short windows start with the gear details folded so that the drill list keeps useful height. */
function hasRoomForGearDetails(): boolean {
  return typeof window === 'undefined' || window.innerHeight >= 880;
}

export const LeftSidebar = React.memo(function LeftSidebar({
  scenarios,
  activeScenarioId,
  filter,
  favorites,
  recentIds,
  settings,
  durationSec,
  totalScenarioCount,
  actualFov,
  onFilterChange,
  onSelectScenario,
  onToggleFavorite,
  onOpenTrend,
  onOpenLibrary,
  onOpenTuner,
  onOpenPlaylists,
  onStartPreaim,
  onOpenFlash,
  onToggleFlashQuick,
  onUpdateDpi,
  onUpdateSens,
  onUpdateDuration,
  onToggleRawInput,
  onOpenConverter,
  onOpenCommandPalette,
}: LeftSidebarProps): React.ReactElement {
  const lang = settings.display.language;
  const isEn = lang === 'en-US';
  const [query, setQuery] = useState('');
  const [gearExpanded, setGearExpanded] = useState(hasRoomForGearDetails);
  const listRef = useRef<HTMLDivElement | null>(null);

  const activeSens = getActiveSens(settings.game);
  const [dpiDraft, setDpiDraft] = useState(String(settings.game.dpi));
  const [sensDraft, setSensDraft] = useState(formatSens(activeSens, settings.game.activeGame));
  const dpiFocusedRef = useRef(false);
  const sensFocusedRef = useRef(false);

  useEffect(() => {
    if (!dpiFocusedRef.current) {
      setDpiDraft(String(settings.game.dpi));
    }
  }, [settings.game.dpi]);

  useEffect(() => {
    if (!sensFocusedRef.current) {
      setSensDraft(formatSens(activeSens, settings.game.activeGame));
    }
  }, [activeSens, settings.game.activeGame]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const filteredScenarios = useMemo(() => {
    switch (filter) {
      case 'favorite': {
        return scenarios.filter((s) => favoriteSet.has(s.id));
      }
      case 'strafe':
        return scenarios.filter((s) => s.tags.includes('急停'));
      case 'hold':
        return scenarios.filter((s) => s.tags.includes('架枪'));
      case 'custom':
        return scenarios.filter((s) => !s.builtIn || s.tags.includes('自定义'));
      case 'recent':
      default: {
        if (recentIds.length === 0) return scenarios;
        const byId = new Map(scenarios.map((s) => [s.id, s]));
        const ordered: ScenarioConfig[] = [];
        const seen = new Set<string>();
        for (const id of recentIds) {
          const item = byId.get(id);
          if (item && !seen.has(id)) {
            ordered.push(item);
            seen.add(id);
          }
        }
        for (const item of scenarios) {
          if (!seen.has(item.id)) ordered.push(item);
        }
        return ordered;
      }
    }
  }, [filter, scenarios, favoriteSet, recentIds]);

  const normalizedQuery = query.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const visibleScenarios = useMemo(() => {
    if (!normalizedQuery) return filteredScenarios;
    const tokens = normalizedQuery.split(/\s+/);
    return filteredScenarios.filter((s) => matchesQuery(s, tokens, lang));
  }, [filteredScenarios, normalizedQuery, lang]);

  // New results are read from the top.
  useEffect(() => {
    if (isSearching) listRef.current?.scrollTo({ top: 0 });
  }, [isSearching, normalizedQuery, filter]);

  // Follow the active drill. Only the list scrolls: `scrollIntoView` would also move the sidebar.
  useEffect(() => {
    const list = listRef.current;
    const card = list?.querySelector<HTMLElement>('[data-active="true"]');
    if (!list || !card || isSearching) return;
    const listRect = list.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    if (cardRect.top >= listRect.top && cardRect.bottom <= listRect.bottom) return;
    list.scrollTop += cardRect.top - listRect.top - (listRect.height - cardRect.height) / 2;
  }, [activeScenarioId, filter, recentIds, isSearching]);

  const totalFlashAgentCount = Object.keys(FLASH_AGENT_SPECS).length;
  const enabledFlashAgentCount = useMemo(
    () => getEnabledFlashAgents(settings.flash).length,
    [settings.flash],
  );

  const yaw = getYawForGame(settings.game.activeGame, settings.game.customYaw);
  const edpi = calcEdpi(activeSens, settings.game.dpi);
  const cm360 = calcCmPer360(activeSens, settings.game.dpi, yaw);
  const nominalFov = computeActualFov(
    settings.game.activeGame,
    settings.display.aspectRatio,
    settings.game.customHfov,
  );
  const displayHfov =
    actualFov && Number.isFinite(actualFov.hfov) && actualFov.hfov > 0
      ? actualFov.hfov
      : nominalFov.hfov;
  const displayVfov =
    actualFov && Number.isFinite(actualFov.vfov) && actualFov.vfov > 0
      ? actualFov.vfov
      : nominalFov.vfov;
  const isMeasuredHfovDifferent = Math.abs(displayHfov - nominalFov.hfov) > 1.5;
  const gamePreset = GAME_PRESETS[settings.game.activeGame];

  const commitDpi = (raw: string): void => {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 50) {
      const clamped = Math.round(Math.min(32000, Math.max(50, parsed)));
      onUpdateDpi(clamped);
      setDpiDraft(String(clamped));
    } else {
      setDpiDraft(String(settings.game.dpi));
    }
  };

  const commitSens = (raw: string): void => {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      const clamped = Number(Math.min(50, Math.max(0.005, parsed)).toFixed(4));
      onUpdateSens(clamped);
      setSensDraft(formatSens(clamped, settings.game.activeGame));
    } else {
      setSensDraft(formatSens(activeSens, settings.game.activeGame));
    }
  };

  return (
    <aside
      className="oa-cockpit-panel ms-scroll flex h-full w-full shrink-0 flex-col gap-2 overflow-y-auto p-2.5 lg:w-[258px]"
    >
      {/* Training tools */}
      <div className="grid shrink-0 grid-cols-3 gap-1.5">
        {[
          { label: tr(lang, 'sidebar.tuner'), icon: SlidersHorizontal, onClick: onOpenTuner },
          { label: tr(lang, 'sidebar.playlists'), icon: ListChecks, onClick: onOpenPlaylists },
          { label: tr(lang, 'sidebar.preaim'), icon: Crosshair, onClick: onStartPreaim },
        ].map(({ label, icon: Icon, onClick }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className="oa-chamfer-card flex min-h-[50px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-center text-[11px] font-semibold leading-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            <Icon
              className="h-4 w-4 shrink-0"
              strokeWidth={2.1}
              style={{ color: 'var(--accent-red)' }}
            />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Filter tabs */}
      <div className="grid shrink-0 grid-cols-5 gap-1" role="tablist" aria-label={isEn ? 'Drill filter' : '项目筛选'}>
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onFilterChange(tab.id)}
              className="cursor-pointer rounded-lg border py-1.5 text-[11.5px] transition-colors"
              style={
                active
                  ? {
                      backgroundColor: 'var(--accent-red-soft)',
                      borderColor: 'var(--accent-red-border)',
                      color: 'var(--accent-red)',
                      fontWeight: 700,
                    }
                  : {
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-main)',
                      color: 'var(--text-secondary)',
                      fontWeight: 500,
                    }
              }
            >
              {tr(lang, tab.labelKey)}
            </button>
          );
        })}
      </div>

      {/* Drill browser: quick filter + scrollable list */}
      <div className="flex min-h-[236px] flex-1 flex-col gap-1.5">
        <div className="flex shrink-0 items-center gap-1.5">
          <div
            className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-[var(--border-main)] px-2 focus-within:border-[var(--accent-red)]"
            style={{ backgroundColor: 'var(--bg-card)' }}
          >
            <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Enter and Escape belong to the IME while it is composing.
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  setQuery('');
                } else if (e.key === 'Enter' && isSearching && visibleScenarios.length > 0) {
                  onSelectScenario(visibleScenarios[0].id);
                }
              }}
              aria-label={isEn ? 'Filter drills' : '筛选训练项目'}
              placeholder={isEn ? 'Filter drills' : '筛选训练项目'}
              className="min-w-0 flex-1 bg-transparent text-xs outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={isEn ? 'Clear filter' : '清除筛选'}
                className="cursor-pointer rounded p-0.5"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
            <span
              className="font-mono-num shrink-0 text-[10px] font-semibold"
              style={{ color: 'var(--text-muted)' }}
              title={isEn ? 'Drills shown' : '当前显示项目数'}
            >
              {visibleScenarios.length}
            </span>
          </div>
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              title={tr(lang, 'palette.shortcutHint')}
              aria-label={tr(lang, 'palette.title')}
              className="oa-pill font-mono-num px-2 text-[11px] font-semibold"
            >
              ⌘K
            </button>
          )}
        </div>

        <div
          ref={listRef}
          data-testid="sidebar-drill-list"
          className="ms-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5"
        >
          {visibleScenarios.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-7 text-center"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {isSearching && filteredScenarios.length > 0
                  ? tr(lang, 'palette.empty', { query: query.trim() })
                  : filter === 'favorite'
                    ? isEn
                      ? 'No saved drills'
                      : '暂无收藏项目'
                    : filter === 'custom'
                      ? isEn
                        ? 'No custom drills'
                        : '暂无自建项目'
                      : isEn
                        ? 'No drills in this category'
                        : '该分类暂无项目'}
              </span>
              {isSearching && filter !== 'recent' ? (
                <button
                  type="button"
                  onClick={() => onFilterChange('recent')}
                  className="cursor-pointer text-[11px] font-semibold underline-offset-2 hover:underline"
                  style={{ color: 'var(--accent-red)' }}
                >
                  {isEn ? 'Search all drills ›' : '在全部项目中查找 ›'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenLibrary}
                  className="cursor-pointer text-[11px] font-semibold underline-offset-2 hover:underline"
                  style={{ color: 'var(--accent-red)' }}
                >
                  {isEn ? 'Browse library ›' : '前往项目库浏览 ›'}
                </button>
              )}
            </div>
          ) : (
            visibleScenarios.map((scenario) => {
              const isActive = scenario.id === activeScenarioId;
              const isFav = favoriteSet.has(scenario.id);
              return (
                <div
                  key={scenario.id}
                  data-active={isActive}
                  className="oa-drill-row flex items-stretch overflow-hidden"
                >
                  {/* Select scenario area */}
                  <button
                    type="button"
                    onClick={() => onSelectScenario(scenario.id)}
                    aria-current={isActive ? 'true' : undefined}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left"
                  >
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                      style={{
                        color: isActive ? 'var(--accent-red)' : 'var(--text-muted)',
                      }}
                    >
                      <ScenarioIcon icon={scenario.icon} className="h-[15px] w-[15px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="truncate text-[12.5px] font-semibold leading-snug"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {scenario.name}
                        </span>
                        {scenario.isNew && <span className="ms-new-badge shrink-0">NEW</span>}
                      </span>
                      <span
                        className="mt-0.5 block truncate text-[10.5px] leading-tight"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {scenario.tags
                          .slice(0, 3)
                          .map((tag) => formatTag(lang, tag))
                          .join(' · ')}
                      </span>
                    </span>
                  </button>

                  {/* Favorite star toggle */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(scenario.id);
                    }}
                    aria-label={
                      isEn
                        ? isFav
                          ? `Unsave ${scenario.name}`
                          : `Save ${scenario.name}`
                        : isFav
                          ? `取消收藏 ${scenario.name}`
                          : `收藏 ${scenario.name}`
                    }
                    className="flex w-6 shrink-0 cursor-pointer items-center justify-center transition-opacity"
                    style={{
                      color: isFav ? 'var(--accent-amber)' : 'var(--text-muted)',
                      opacity: isFav ? 1 : 0.45,
                    }}
                  >
                    <Star
                      className="h-3.5 w-3.5"
                      fill={isFav ? 'currentColor' : 'none'}
                      strokeWidth={2}
                    />
                  </button>

                  {/* Score trend */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTrend(scenario.id);
                    }}
                    className="flex shrink-0 cursor-pointer items-center justify-center border-l px-2 text-[11px] font-medium transition-colors"
                    style={{
                      borderColor: isActive ? 'var(--accent-red-border)' : 'var(--border-main)',
                      color: isActive ? 'var(--accent-red)' : 'var(--text-secondary)',
                    }}
                    title={isEn ? `${scenario.name} score trend` : `查看 ${scenario.name} 成绩趋势`}
                  >
                    {tr(lang, 'sidebar.trend')}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* More scenarios library card */}
      <button
        type="button"
        onClick={onOpenLibrary}
        className="oa-chamfer-card flex w-full shrink-0 items-center justify-between gap-2 px-3 py-1.5 text-left"
      >
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="shrink-0 text-[12px] font-bold" style={{ color: 'var(--text-primary)' }}>
            {tr(lang, 'sidebar.moreTitle')}
          </span>
          <span className="truncate text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            {tr(lang, 'sidebar.moreSub')}
          </span>
        </div>
        <span
          className="font-mono-num flex shrink-0 items-center gap-0.5 text-sm font-bold"
          style={{ color: 'var(--accent-red)' }}
        >
          {totalScenarioCount}
          <ChevronRight className="h-4 w-4" />
        </span>
      </button>

      {/* Flashbang anti-flash card */}
      <div
        className="oa-chamfer-card flex shrink-0 items-center justify-between gap-2 px-3 py-1.5"
        style={{
          backgroundColor: settings.flash.enabled ? 'var(--accent-teal-soft)' : 'var(--bg-card)',
          borderColor: settings.flash.enabled ? 'var(--accent-teal)' : 'var(--border-main)',
        }}
      >
        <button
          type="button"
          onClick={onToggleFlashQuick}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
          title={isEn ? 'Toggle flash dodge' : '快速开关背闪模式'}
        >
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full transition-colors"
            style={{
              backgroundColor: settings.flash.enabled ? 'var(--accent-teal)' : 'var(--border-strong)',
              boxShadow: settings.flash.enabled ? '0 0 0 3px var(--accent-teal-soft)' : 'none',
            }}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Zap className="h-3 w-3 shrink-0" style={{ color: settings.flash.enabled ? 'var(--accent-teal)' : 'var(--text-muted)' }} />
              <span className="truncate">{tr(lang, 'sidebar.flashTitle')}</span>
              {settings.flash.chaosMode && (
                <span
                  className="shrink-0 rounded border px-1 py-[1px] text-[9px] font-bold leading-none"
                  style={{
                    backgroundColor: 'rgba(245, 158, 11, 0.16)',
                    borderColor: 'rgba(245, 158, 11, 0.55)',
                    color: 'var(--accent-amber)',
                  }}
                  title={isEn ? 'Chaos mode (rapid flashes) is on' : '耍起模式（高频连闪）已开启'}
                >
                  {tr(lang, 'sidebar.flashChaos')}
                </span>
              )}
            </div>
            <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {settings.flash.enabled
                ? `${tr(lang, 'sidebar.flashOn')} · ${enabledFlashAgentCount}/${totalFlashAgentCount} ${tr(lang, 'sidebar.flashAgentsUnit')}`
                : `${tr(lang, 'sidebar.flashOff')} · ${enabledFlashAgentCount}/${totalFlashAgentCount} ${tr(lang, 'sidebar.flashAgentsUnit')}`}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={onOpenFlash}
          className="flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md border px-2 py-1 text-[10.5px] font-medium"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-main)',
            color: 'var(--text-secondary)',
          }}
        >
          <span>{tr(lang, 'sidebar.flashSettings')}</span>
          <ChevronRight className="h-3 w-3" />
        </button>
      </div>

      {/* Compact gear calibration panel */}
      <section
        className="oa-chamfer-card flex shrink-0 flex-col gap-2 p-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span
              className="text-[11px] font-bold tracking-wide"
              style={{ color: 'var(--text-primary)' }}
            >
              {tr(lang, 'sidebar.gearTitle')}
            </span>
            <span
              className="rounded px-1.5 py-0.5 text-[9.5px] font-bold tracking-wider"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {gamePreset.shortName}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenConverter}
              className="cursor-pointer text-[10.5px] font-semibold hover:underline"
              style={{ color: 'var(--accent-teal)' }}
            >
              {tr(lang, 'sidebar.convertLink')}
            </button>
            <button
              type="button"
              onClick={() => setGearExpanded((v) => !v)}
              aria-expanded={gearExpanded}
              aria-label={isEn ? 'FOV and raw input details' : 'FOV 与原始输入详情'}
              title={isEn ? 'FOV and raw input details' : 'FOV 与原始输入详情'}
              className="cursor-pointer rounded p-0.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${gearExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {/* DPI & Sensitivity inputs */}
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
              DPI
            </span>
            <input
              type="number"
              min={50}
              max={32000}
              step={50}
              value={dpiDraft}
              onFocus={() => {
                dpiFocusedRef.current = true;
              }}
              onChange={(e) => {
                setDpiDraft(e.target.value);
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 50 && v <= 32000) {
                  onUpdateDpi(Math.round(v));
                }
              }}
              onBlur={() => {
                dpiFocusedRef.current = false;
                commitDpi(dpiDraft);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  dpiFocusedRef.current = false;
                  commitDpi(dpiDraft);
                  e.currentTarget.blur();
                }
              }}
              className="font-mono-num h-8 w-full rounded-lg border px-2 text-xs font-semibold outline-none focus:ring-1"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-main)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {tr(lang, 'sidebar.sensLabel')}
            </span>
            <input
              type="number"
              min={0.005}
              max={50}
              step={0.005}
              value={sensDraft}
              onFocus={() => {
                sensFocusedRef.current = true;
              }}
              onChange={(e) => {
                setSensDraft(e.target.value);
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0.005 && v <= 50) {
                  onUpdateSens(v);
                }
              }}
              onBlur={() => {
                sensFocusedRef.current = false;
                commitSens(sensDraft);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  sensFocusedRef.current = false;
                  commitSens(sensDraft);
                  e.currentTarget.blur();
                }
              }}
              className="font-mono-num h-8 w-full rounded-lg border px-2 text-xs font-semibold outline-none focus:ring-1"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-main)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
        </div>

        {/* eDPI & cm/360 readout */}
        <div
          className="font-mono-num flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[10.5px]"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          <span style={{ color: 'var(--text-secondary)' }}>
            eDPI <strong style={{ color: 'var(--text-primary)' }}>{edpi.toFixed(1)}</strong>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            <strong style={{ color: 'var(--accent-teal)' }}>{cm360.toFixed(1)}</strong> cm/360°
          </span>
        </div>

        {gearExpanded && (
          <>
            {/* Actual HFOV / VFOV / YAW stats */}
            <div
              className="font-mono-num grid grid-cols-3 gap-1 text-center text-[9.5px]"
              style={{ color: 'var(--text-muted)' }}
            >
              <div
                className="rounded border py-1"
                style={{ borderColor: 'var(--border-main)' }}
                title={
                  isMeasuredHfovDifferent
                    ? isEn
                      ? `Measured HFOV ${displayHfov.toFixed(1)}° (nominal ${nominalFov.hfov.toFixed(1)}°)`
                      : `窗口实测 HFOV ${displayHfov.toFixed(1)}°（标称 ${nominalFov.hfov.toFixed(1)}°）`
                    : `HFOV ${displayHfov.toFixed(1)}°`
                }
              >
                <div>{isMeasuredHfovDifferent ? 'HFOV*' : 'HFOV'}</div>
                <div
                  className="font-semibold"
                  style={{
                    color: isMeasuredHfovDifferent ? 'var(--accent-amber)' : 'var(--text-primary)',
                  }}
                >
                  {displayHfov.toFixed(1)}°
                </div>
              </div>
              <div className="rounded border py-1" style={{ borderColor: 'var(--border-main)' }}>
                <div>VFOV</div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {displayVfov.toFixed(1)}°
                </div>
              </div>
              <div className="rounded border py-1" style={{ borderColor: 'var(--border-main)' }}>
                <div>YAW</div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {yaw}
                </div>
              </div>
            </div>

            {/* Raw Input toggle */}
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                {tr(lang, 'sidebar.rawInputLabel')}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.game.useRawInput}
                title={
                  settings.game.useRawInput
                    ? tr(lang, 'sidebar.rawInputOn')
                    : tr(lang, 'sidebar.rawInputOff')
                }
                onClick={onToggleRawInput}
                className="relative h-5 w-9 cursor-pointer rounded-full transition-colors"
                style={{
                  backgroundColor: settings.game.useRawInput
                    ? 'var(--accent-teal)'
                    : 'var(--border-strong)',
                }}
              >
                <span
                  className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform"
                  style={{
                    left: '2px',
                    transform: settings.game.useRawInput ? 'translateX(16px)' : 'translateX(0)',
                  }}
                />
              </button>
            </div>
          </>
        )}

        {/* Duration quick buttons */}
        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr(lang, 'sidebar.durationLabel')}
          </span>
          <div className="grid grid-cols-4 gap-1">
            {DURATION_CHOICES.map((sec) => {
              const active = durationSec === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onUpdateDuration(sec)}
                  className="font-mono-num cursor-pointer rounded-md border py-1 text-[11px] font-semibold transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-red-soft)',
                          borderColor: 'var(--accent-red-border)',
                          color: 'var(--accent-red)',
                        }
                      : {
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-main)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  {sec}s
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </aside>
  );
});

LeftSidebar.displayName = 'LeftSidebar';

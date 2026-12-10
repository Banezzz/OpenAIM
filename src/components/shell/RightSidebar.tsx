import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Dices,
  Download,
  Eye,
  FileSpreadsheet,
  Flame,
  Layers,
  MapPin,
  PencilLine,
  Plus,
  RotateCcw,
  Shield,
  Shuffle,
  Swords,
  Target,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { tr } from '../../core/i18n';
import {
  formatPreaimSideLabel,
  getPreaimMapById,
  getPreaimRandomSlotCount,
  getPreaimRoutesForMap,
  PREAIM_MAPS,
  PREAIM_THREAT_REACTION_MS,
  resolveEffectivePreaimRoute,
  type PreaimMapId,
  type PreaimRouteId,
  type PreaimSide,
  type PreaimSpawnMode,
  type PreaimThreatLevel,
} from '../../core/preaimMaps';
import type { CustomPreaimAngleInput } from '../../core/preaimTypes';
import {
  buildSeedChallengeUrl,
  generateRandomSeedCode,
  getDailyChallengeSeed,
  normalizeSeedCode,
} from '../../core/prng';
import {
  calcCmPer360,
  calcEdpi,
  calcSphereAngularDiameterDeg,
  formatSens,
  getActiveSens,
  getYawForGame,
} from '../../core/sensitivity';
import type {
  AppSettings,
  PeripheralProfile,
  QuickTweak,
  RunTelemetry,
  ScenarioConfig,
} from '../../core/types';

export interface RightSidebarProps {
  activeScenario: ScenarioConfig;
  history: RunTelemetry[];
  settings: AppSettings;
  quickTweak: QuickTweak;
  onUpdateSens: (sens: number) => void;
  onUpdateQuickTweak: (patch: Partial<QuickTweak>) => void;
  onResetQuickTweak: () => void;
  onUpdatePeripherals: (patch: Partial<PeripheralProfile>) => void;
  onOpenTrend: (scenarioId: string) => void;
  onInspectRun: (run: RunTelemetry) => void;
  onOpenEditorForActive: () => void;
  onOpenNewScenario: () => void;
  onExportBackup: () => void;
  onExportCsv: () => void;
  onImportBackup: (file: File) => void;
  onSelectPreaimRoute?: (routeId: PreaimRouteId) => void;
  onTogglePreaimTeaching?: (teachingMode: boolean) => void;
  onTogglePreaimSpawnMode?: (spawnMode: PreaimSpawnMode) => void;
  threatLevel?: PreaimThreatLevel;
  onChangePreaimThreatLevel?: (level: PreaimThreatLevel) => void;
  preaimCheckpointIndex?: number | null;
  preaimFocusAngleIds?: readonly string[] | null;
  customPreaimAngles?: readonly CustomPreaimAngleInput[] | null;
  onSelectPreaimCheckpoint?: (idx: number | null) => void;
  onClearPreaimFocus?: () => void;
}

function getRankStyle(index: number): { bg: string; color: string } {
  if (index === 0) return { bg: 'rgba(245, 158, 11, 0.16)', color: '#D97706' };
  if (index === 1) return { bg: 'rgba(148, 163, 184, 0.2)', color: '#64748B' };
  if (index === 2) return { bg: 'rgba(180, 83, 9, 0.16)', color: '#B45309' };
  return { bg: 'var(--bg-subtle)', color: 'var(--text-muted)' };
}

function formatShortDate(timestamp: number): string {
  const d = new Date(timestamp);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}/${dd}`;
}

export const RightSidebar = React.memo(function RightSidebar({
  activeScenario,
  history,
  settings,
  quickTweak,
  onUpdateSens,
  onUpdateQuickTweak,
  onResetQuickTweak,
  onUpdatePeripherals,
  onOpenTrend,
  onInspectRun,
  onOpenEditorForActive,
  onOpenNewScenario,
  onExportBackup,
  onExportCsv,
  onImportBackup,
  onSelectPreaimRoute,
  onTogglePreaimTeaching,
  onTogglePreaimSpawnMode,
  threatLevel,
  onChangePreaimThreatLevel,
  preaimCheckpointIndex = null,
  preaimFocusAngleIds = null,
  customPreaimAngles = null,
  onSelectPreaimCheckpoint,
  onClearPreaimFocus,
}: RightSidebarProps): React.ReactElement {
  const lang = settings.display.language;
  const isEn = lang === 'en-US';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const scenarioRuns = useMemo(
    () => history.filter((r) => r.scenarioId === activeScenario.id),
    [history, activeScenario.id],
  );

  const topRuns = useMemo(
    () =>
      [...scenarioRuns]
        .sort((a, b) => b.score - a.score || b.timestamp - a.timestamp)
        .slice(0, 6),
    [scenarioRuns],
  );

  const activeSens = getActiveSens(settings.game);
  const yaw = getYawForGame(settings.game.activeGame, settings.game.customYaw);
  const edpi = calcEdpi(activeSens, settings.game.dpi);
  const cm360 = calcCmPer360(activeSens, settings.game.dpi, yaw);

  const isNativeCounterStrafe = activeScenario.requireCounterStrafe;
  const isForceCounterStrafe =
    !isNativeCounterStrafe && Boolean(quickTweak.forceCounterStrafe);
  const isAdaptiveSize = Boolean(quickTweak.adaptiveSize);
  const dailySeed = getDailyChallengeSeed();
  const activeSeed = normalizeSeedCode(quickTweak.seedCode);
  const isDailySeedActive = activeSeed.length > 0 && activeSeed === dailySeed;
  const [copiedSeed, setCopiedSeed] = useState(false);

  const isTweakModified =
    Math.abs(quickTweak.sizeMultiplier - 1) > 0.001 ||
    Math.abs(quickTweak.speedMultiplier - 1) > 0.001 ||
    isForceCounterStrafe ||
    isAdaptiveSize ||
    activeSeed.length > 0;
  const sphereAngDeg =
    activeScenario.targetShape === 'sphere'
      ? calcSphereAngularDiameterDeg(
          activeScenario.targetRadius,
          activeScenario.distanceMin,
          activeScenario.distanceMax,
          quickTweak.sizeMultiplier,
        )
      : null;

  const nudgeSens = (next: number): void => {
    const clamped = Number(Math.min(50, Math.max(0.005, next)).toFixed(3));
    onUpdateSens(clamped);
  };

  const isPreaimCorridor = activeScenario.arena === 'preaim_corridor';
  const preaimRoute = resolveEffectivePreaimRoute(
    settings.training.preaimRouteId,
    customPreaimAngles,
  );
  const preaimMap = getPreaimMapById(preaimRoute.mapId);
  const preaimSideRoutes = getPreaimRoutesForMap(preaimMap.id, preaimRoute.side);
  const preaimMapRoutes =
    preaimSideRoutes.length > 0 ? preaimSideRoutes : getPreaimRoutesForMap(preaimMap.id);
  const preaimTeaching = Boolean(settings.training.preaimTeachingMode);
  const preaimSpawnMode: PreaimSpawnMode =
    settings.training.preaimSpawnMode === 'random' ? 'random' : 'full';
  const checkpointOptionList = useMemo(() => {
    if (preaimFocusAngleIds && preaimFocusAngleIds.length > 0) {
      const focused = preaimRoute.angles.filter((a) => preaimFocusAngleIds.includes(a.id));
      if (focused.length > 0) {
        return focused.map((a, idx) => ({
          idx,
          label: `#${idx + 1} ${isEn ? a.calloutEn : a.calloutZh}`,
        }));
      }
    }
    if (preaimSpawnMode === 'random' && preaimRoute.angles.length > 6) {
      const slotCount = getPreaimRandomSlotCount(preaimRoute.angles.length);
      return Array.from({ length: slotCount }, (_, idx) => ({
        idx,
        label: isEn ? `Active Slot #${idx + 1} (Random)` : `随机布防第 #${idx + 1} 点`,
      }));
    }
    return preaimRoute.angles.map((a, idx) => ({
      idx,
      label: `#${idx + 1} ${isEn ? a.calloutEn : a.calloutZh}`,
    }));
  }, [isEn, preaimFocusAngleIds, preaimRoute.angles, preaimSpawnMode]);
  const effectiveCheckpointIdx =
    typeof preaimCheckpointIndex === 'number' &&
    preaimCheckpointIndex >= 0 &&
    checkpointOptionList.length > 0
      ? Math.min(preaimCheckpointIndex, checkpointOptionList.length - 1)
      : null;
  const activeThreatLevel: PreaimThreatLevel =
    threatLevel ?? settings.training.preaimThreatLevel ?? 'off';

  const handleSelectSidebarMap = (nextMapId: PreaimMapId): void => {
    if (!onSelectPreaimRoute || nextMapId === preaimMap.id) return;
    const sameSide = getPreaimRoutesForMap(nextMapId, preaimRoute.side);
    const candidates = sameSide.length > 0 ? sameSide : getPreaimRoutesForMap(nextMapId);
    if (candidates.length > 0) {
      onSelectPreaimRoute(candidates[0].id);
    }
  };

  const handleSelectSidebarSide = (nextSide: PreaimSide): void => {
    if (!onSelectPreaimRoute || nextSide === preaimRoute.side) return;
    const candidates = getPreaimRoutesForMap(preaimMap.id, nextSide);
    if (candidates.length > 0) {
      onSelectPreaimRoute(candidates[0].id);
    }
  };

  return (
    <aside
      className="ms-scroll flex h-full w-full shrink-0 flex-col gap-3 overflow-y-auto rounded-2xl border p-3 lg:w-[272px]"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-main)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* LOCAL LEADERBOARD card matching mslab.gg obsidian header band */}
      <section
        className="overflow-hidden rounded-xl border"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-main)',
        }}
      >
        <div className="flex items-start justify-between gap-2 px-3.5 pb-2.5 pt-3">
          <div className="min-w-0">
            <div
              className="text-[10px] font-bold uppercase tracking-[0.12em]"
              style={{ color: 'var(--accent-red)' }}
            >
              LOCAL LEADERBOARD
            </div>
            <div
              className="mt-0.5 truncate text-sm font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              {activeScenario.name}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {tr(lang, 'right.leaderboardSub', { n: scenarioRuns.length })}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenTrend(activeScenario.id)}
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-main)',
              color: 'var(--text-secondary)',
            }}
          >
            <TrendingUp className="h-3 w-3" />
            <span>{tr(lang, 'sidebar.trend')}</span>
          </button>
        </div>

        {/* Obsidian black band */}
        <div
          className="py-1.5 text-center text-[11.5px] font-bold tracking-[0.22em] text-white"
          style={{ backgroundColor: 'var(--bg-dark)' }}
        >
          {tr(lang, 'right.leaderboard')}
        </div>

        {/* Column labels */}
        <div
          className="flex items-center justify-between border-b px-3 py-1.5 text-[10px] font-medium"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-main)',
            color: 'var(--text-muted)',
          }}
        >
          <span>{tr(lang, 'right.rankCol')}</span>
          <span>{tr(lang, 'right.scoreCol')}</span>
        </div>

        {/* Rows */}
        {topRuns.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 px-4 py-8 text-center">
            <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {tr(lang, 'right.noRuns')}
            </div>
            <div className="text-[10.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {tr(lang, 'right.noRunsHint', { name: activeScenario.name })}
            </div>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-main)' }}>
            {topRuns.map((run, idx) => {
              const badge = getRankStyle(idx);
              const isTracking = run.scoringMode === 'tracking';
              const metricLabel = isTracking
                ? `${isEn ? 'On-target' : '贴靶'} ${run.trackingPct.toFixed(1)}%`
                : `${isEn ? 'Acc' : '命中'} ${run.accuracyPct.toFixed(0)}%`;
              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => onInspectRun(run)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-card-hover)]"
                  style={{ borderColor: 'var(--border-main)' }}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="font-mono-num flex h-5 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.color,
                      }}
                    >
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div
                        className="font-mono-num flex items-center gap-1.5 text-[11px] font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <span>{metricLabel}</span>
                        <span style={{ color: 'var(--text-muted)' }}>·</span>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          {run.sensitivity.toFixed(3)}
                        </span>
                      </div>
                      <div className="truncate text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
                        {formatShortDate(run.timestamp)}
                        {run.seedCode ? ` · #${run.seedCode}` : ''}
                        {run.peripheralTag ? ` · ${run.peripheralTag}` : ''}
                      </div>
                    </div>
                  </div>
                  <span
                    className="font-mono-num shrink-0 text-[13px] font-bold"
                    style={{
                      color: idx === 0 ? 'var(--accent-red)' : 'var(--text-primary)',
                    }}
                  >
                    {Math.round(run.score)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* VALORANT TACTICAL PRE-AIM ROUTE SELECTOR (shown when arena === 'preaim_corridor') */}
      {isPreaimCorridor && (
        <section
          className="flex flex-col gap-2 rounded-xl border p-3"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-main)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div
                className="text-[9.5px] font-bold uppercase tracking-[0.12em]"
                style={{ color: 'var(--accent-teal)' }}
              >
                TACTICAL ROUTE
              </div>
              <div
                className="flex items-center gap-1 text-xs font-bold"
                style={{ color: 'var(--text-primary)' }}
              >
                <MapPin className="h-3.5 w-3.5" style={{ color: 'var(--accent-teal)' }} />
                <span>{isEn ? 'Valorant Map & Route' : '无畏契约地图与攻防路线'}</span>
              </div>
            </div>
            <span
              className="font-mono-num rounded px-1.5 py-0.5 text-[9.5px] font-bold"
              style={{
                backgroundColor: 'var(--accent-teal-soft)',
                color: 'var(--accent-teal)',
              }}
            >
              {preaimSpawnMode === 'random'
                ? isEn
                  ? `${Math.max(3, Math.round(preaimRoute.angles.length * 0.6))}/${preaimRoute.angles.length} ANGLES`
                  : `${Math.max(3, Math.round(preaimRoute.angles.length * 0.6))}/${preaimRoute.angles.length} 架点`
                : isEn
                  ? `${preaimRoute.angles.length} ANGLES`
                  : `${preaimRoute.angles.length} 架点`}
            </span>
          </div>

          {/* 12-Map Dropdown */}
          <label className="flex flex-col gap-1">
            <span className="text-[10.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              {isEn ? 'Official Map (12 Maps)' : '选择地图（全 12 图）'}
            </span>
            <select
              aria-label={isEn ? 'Select Valorant map' : '选择无畏契约地图'}
              value={preaimMap.id}
              onChange={(e) => handleSelectSidebarMap(e.target.value as PreaimMapId)}
              className="h-8 w-full cursor-pointer rounded-lg border px-2.5 text-xs font-semibold outline-none"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              {PREAIM_MAPS.map((m) => (
                <option key={m.id} value={m.id}>
                  {isEn ? `${m.nameEn} (${m.regionEn})` : `${m.nameZh} · ${m.nameEn}`}
                </option>
              ))}
            </select>
          </label>

          {/* Attack vs Defense Side Toggle */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectSidebarSide('attack')}
              className="inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold transition-colors"
              style={
                preaimRoute.side === 'attack'
                  ? {
                      backgroundColor: 'var(--accent-red-soft)',
                      borderColor: 'var(--accent-red)',
                      color: 'var(--accent-red)',
                    }
                  : {
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-main)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <Swords className="h-3 w-3" />
              <span>{formatPreaimSideLabel('attack', lang)}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectSidebarSide('defense')}
              className="inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold transition-colors"
              style={
                preaimRoute.side === 'defense'
                  ? {
                      backgroundColor: 'var(--accent-teal-soft)',
                      borderColor: 'var(--accent-teal)',
                      color: 'var(--accent-teal)',
                    }
                  : {
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-main)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <Shield className="h-3 w-3" />
              <span>{formatPreaimSideLabel('defense', lang)}</span>
            </button>
          </div>

          {/* Route Selector Pills for Active Map & Side */}
          <div className="flex flex-col gap-1">
            {preaimMapRoutes.map((r) => {
              const selected = r.id === preaimRoute.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectPreaimRoute?.(r.id)}
                  className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors"
                  style={
                    selected
                      ? {
                          backgroundColor: 'var(--accent-teal-soft)',
                          borderColor: 'var(--accent-teal)',
                          color: 'var(--text-primary)',
                        }
                      : {
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-main)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  <div className="flex w-full items-center justify-between gap-1 text-[11px] font-bold">
                    <span className="truncate">{isEn ? r.nameEn : r.nameZh}</span>
                    <span className="font-mono-num shrink-0 text-[9.5px] opacity-80">
                      {preaimSpawnMode === 'random'
                        ? `${Math.max(3, Math.round(r.angles.length * 0.6))}/${r.angles.length}`
                        : r.angles.length}
                    </span>
                  </div>
                  <div
                    className="w-full truncate text-[9.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {isEn ? r.calloutEn : r.calloutZh}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Teaching vs Exam Mode Toggle */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => onTogglePreaimTeaching?.(true)}
              className="inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg border text-[10.5px] font-semibold transition-colors"
              style={
                preaimTeaching
                  ? {
                      backgroundColor: 'var(--accent-teal-soft)',
                      borderColor: 'var(--accent-teal)',
                      color: 'var(--accent-teal)',
                    }
                  : {
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-main)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <Eye className="h-3 w-3" />
              <span>{isEn ? 'Teaching' : '教学模式'}</span>
            </button>

            <button
              type="button"
              onClick={() => onTogglePreaimTeaching?.(false)}
              className="inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg border text-[10.5px] font-semibold transition-colors"
              style={
                !preaimTeaching
                  ? {
                      backgroundColor: 'var(--accent-red-soft)',
                      borderColor: 'var(--accent-red)',
                      color: 'var(--accent-red)',
                    }
                  : {
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-main)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <Crosshair className="h-3 w-3" />
              <span>{isEn ? 'Exam' : '考核模式'}</span>
            </button>
          </div>

          {/* Full Clear vs Random Hold Spawn Mode Toggle */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onTogglePreaimSpawnMode?.('full')}
              className="inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg border text-[10.5px] font-semibold transition-colors"
              style={
                preaimSpawnMode !== 'random'
                  ? {
                      backgroundColor: 'var(--accent-teal-soft)',
                      borderColor: 'var(--accent-teal)',
                      color: 'var(--accent-teal)',
                    }
                  : {
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-main)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <Layers className="h-3 w-3" />
              <span>{isEn ? 'Full Clear' : '全点位清点'}</span>
            </button>

            <button
              type="button"
              onClick={() => onTogglePreaimSpawnMode?.('random')}
              className="inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg border text-[10.5px] font-semibold transition-colors"
              style={
                preaimSpawnMode === 'random'
                  ? {
                      backgroundColor: 'rgba(245, 158, 11, 0.16)',
                      borderColor: '#D97706',
                      color: '#D97706',
                    }
                  : {
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-main)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <Shuffle className="h-3 w-3" />
              <span>{isEn ? 'Random Hold' : '实战随机布防'}</span>
            </button>
          </div>

          {/* v6.0 Counter-Fire Threat Level Selector */}
          <div className="flex flex-col gap-1 pt-0.5">
            <div className="flex items-center justify-between text-[10.5px]">
              <span
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Flame className="h-3 w-3" style={{ color: 'var(--accent-red)' }} />
                <span>{isEn ? 'Counter-Fire Threat' : '反制反击压力'}</span>
              </span>
              <span className="font-mono-num text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
                {activeThreatLevel === 'off'
                  ? isEn
                    ? 'Passive'
                    : '静态无反击'
                  : `${PREAIM_THREAT_REACTION_MS[activeThreatLevel]}ms`}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'off', zh: '无反制', en: 'Off' },
                  { id: 'normal', zh: '黄金', en: 'Gold' },
                  { id: 'hard', zh: '神话', en: 'Immortal' },
                  { id: 'radiant', zh: '赋能', en: 'Radiant' },
                ] as const
              ).map((lvl) => {
                const selected = activeThreatLevel === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={!onChangePreaimThreatLevel}
                    onClick={() => onChangePreaimThreatLevel?.(lvl.id)}
                    className="h-7 cursor-pointer rounded-md border text-[10px] font-bold transition-colors disabled:cursor-default disabled:opacity-70"
                    style={
                      selected
                        ? lvl.id === 'off'
                          ? {
                              backgroundColor: 'var(--bg-subtle)',
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text-primary)',
                            }
                          : {
                              backgroundColor: 'var(--accent-red-soft)',
                              borderColor: 'var(--accent-red)',
                              color: 'var(--accent-red)',
                            }
                        : {
                            backgroundColor: 'var(--bg-panel)',
                            borderColor: 'var(--border-main)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {isEn ? lvl.en : lvl.zh}
                  </button>
                );
              })}
            </div>
          </div>

          {/* v6.0 Checkpoint / Weak-Angle Focus Status & Selector */}
          {(onSelectPreaimCheckpoint ||
            onClearPreaimFocus ||
            (preaimFocusAngleIds && preaimFocusAngleIds.length > 0) ||
            effectiveCheckpointIdx !== null) && (
            <div className="flex flex-col gap-1.5 pt-0.5">
              {((preaimFocusAngleIds && preaimFocusAngleIds.length > 0) ||
                effectiveCheckpointIdx !== null) && (
                <div
                  className="flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-bold"
                  style={{
                    backgroundColor: 'var(--accent-teal-soft)',
                    borderColor: 'var(--accent-teal)',
                    color: 'var(--accent-teal)',
                  }}
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    <Target className="h-3 w-3 shrink-0" />
                    <span>
                      {preaimFocusAngleIds && preaimFocusAngleIds.length > 0
                        ? isEn
                          ? `Weak-Angle Focus (${preaimFocusAngleIds.length})`
                          : `弱项特训 (${preaimFocusAngleIds.length} 点)`
                        : isEn
                          ? `Checkpoint #${(effectiveCheckpointIdx ?? 0) + 1}`
                          : `定点起练 #${(effectiveCheckpointIdx ?? 0) + 1}`}
                    </span>
                  </span>
                  {(onClearPreaimFocus || onSelectPreaimCheckpoint) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (preaimFocusAngleIds && preaimFocusAngleIds.length > 0 && onClearPreaimFocus) {
                          onClearPreaimFocus();
                        } else {
                          onSelectPreaimCheckpoint?.(null);
                          onClearPreaimFocus?.();
                        }
                      }}
                      className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-[9.5px] font-bold"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <X className="h-2.5 w-2.5" />
                      <span>{isEn ? 'Reset' : '重置'}</span>
                    </button>
                  )}
                </div>
              )}

              {onSelectPreaimCheckpoint && (
                <label className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {isEn ? 'Start Checkpoint' : '定点起练'}
                  </span>
                  <select
                    value={effectiveCheckpointIdx !== null ? String(effectiveCheckpointIdx) : ''}
                    onChange={(e) =>
                      onSelectPreaimCheckpoint(
                        e.target.value === '' ? null : Number(e.target.value),
                      )
                    }
                    className="h-7 max-w-[156px] cursor-pointer rounded-md border px-1.5 text-[10.5px] font-semibold outline-none"
                    style={{
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-main)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="">{isEn ? 'Full Pass (#1)' : '全程清点 (#1)'}</option>
                    {checkpointOptionList.map((opt) => (
                      <option key={opt.idx} value={String(opt.idx)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </section>
      )}

      {/* QUICK TWEAK card */}
      <section
        className="flex flex-col gap-2.5 rounded-xl border p-3"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-main)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div
              className="text-[9.5px] font-bold uppercase tracking-[0.12em]"
              style={{ color: 'var(--accent-red)' }}
            >
              QUICK TWEAK
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                {tr(lang, 'right.quickTweak')}
              </span>
              <span
                className="rounded px-1.5 py-0.5 text-[9.5px] font-semibold leading-none"
                style={{
                  backgroundColor: 'var(--accent-teal-soft)',
                  color: 'var(--accent-teal)',
                }}
                title={
                  isEn
                    ? 'Changing size, speed or duration keeps the current run in progress'
                    : '调整目标大小、移动速度或时长时保留当前进行中或暂停的对局进度'
                }
              >
                {tr(lang, 'right.liveTag')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onResetQuickTweak}
            disabled={!isTweakModified}
            className="flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-main)',
              color: 'var(--text-secondary)',
            }}
          >
            <RotateCcw className="h-3 w-3" />
            <span>{tr(lang, 'right.reset')}</span>
          </button>
        </div>

        {/* Sensitivity quick nudge controls */}
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-5 items-center gap-1">
            <button
              type="button"
              onClick={() => nudgeSens(activeSens * 0.95)}
              className="font-mono-num cursor-pointer rounded-md border py-1 text-[10px] font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-main)',
                color: 'var(--text-secondary)',
              }}
              title={isEn ? 'Lower by 5%' : '降低 5%'}
            >
              -5%
            </button>
            <button
              type="button"
              onClick={() => nudgeSens(activeSens - 0.01)}
              className="font-mono-num cursor-pointer rounded-md border py-1 text-[10px] font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-main)',
                color: 'var(--text-secondary)',
              }}
              title={isEn ? 'Decrease by 0.01' : '减少 0.01'}
            >
              -.01
            </button>
            <div
              className="font-mono-num truncate rounded-md border py-1 text-center text-[11px] font-bold"
              style={{
                backgroundColor: 'var(--accent-red-soft)',
                borderColor: 'var(--accent-red-border)',
                color: 'var(--accent-red)',
              }}
              title={isEn ? 'Current sensitivity' : '当前灵敏度'}
            >
              {formatSens(activeSens, settings.game.activeGame)}
            </div>
            <button
              type="button"
              onClick={() => nudgeSens(activeSens + 0.01)}
              className="font-mono-num cursor-pointer rounded-md border py-1 text-[10px] font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-main)',
                color: 'var(--text-secondary)',
              }}
              title={isEn ? 'Increase by 0.01' : '增加 0.01'}
            >
              +.01
            </button>
            <button
              type="button"
              onClick={() => nudgeSens(activeSens * 1.05)}
              className="font-mono-num cursor-pointer rounded-md border py-1 text-[10px] font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-main)',
                color: 'var(--text-secondary)',
              }}
              title={isEn ? 'Raise by 5%' : '提高 5%'}
            >
              +5%
            </button>
          </div>
          <div
            className="font-mono-num flex items-center justify-between px-0.5 text-[10px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>eDPI {edpi.toFixed(1)}</span>
            <span>{cm360.toFixed(1)} cm/360°</span>
          </div>
        </div>

        {/* Target size multiplier slider */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: 'var(--text-secondary)' }}>{tr(lang, 'right.targetSize')}</span>
            <span
              className="font-mono-num font-bold"
              style={{
                color:
                  Math.abs(quickTweak.sizeMultiplier - 1) > 0.001
                    ? 'var(--accent-red)'
                    : 'var(--text-primary)',
              }}
            >
              {quickTweak.sizeMultiplier.toFixed(2)}×
              {sphereAngDeg !== null && (
                <span
                  className="ml-1 font-semibold"
                  style={{ color: 'var(--accent-teal)' }}
                  title={isEn ? 'Live angular diameter of the sphere' : '当前球体实时角直径'}
                >
                  ({sphereAngDeg.toFixed(2)}°)
                </span>
              )}
            </span>
          </div>
          <input
            type="range"
            min={0.4}
            max={2.2}
            step={0.05}
            value={quickTweak.sizeMultiplier}
            onChange={(e) => onUpdateQuickTweak({ sizeMultiplier: Number(e.target.value) })}
            className="ms-slider"
          />
        </label>

        {/* Movement speed multiplier slider */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: 'var(--text-secondary)' }}>{tr(lang, 'right.targetSpeed')}</span>
            <span
              className="font-mono-num font-bold"
              style={{
                color:
                  Math.abs(quickTweak.speedMultiplier - 1) > 0.001
                    ? 'var(--accent-red)'
                    : 'var(--text-primary)',
              }}
            >
              {quickTweak.speedMultiplier.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            min={0.4}
            max={2.2}
            step={0.05}
            value={quickTweak.speedMultiplier}
            onChange={(e) => onUpdateQuickTweak({ speedMultiplier: Number(e.target.value) })}
            className="ms-slider"
          />
        </label>

        {/* 1-click force counter-strafe toggle */}
        <div
          className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5"
          style={{
            backgroundColor:
              isNativeCounterStrafe || isForceCounterStrafe
                ? 'var(--accent-teal-soft)'
                : 'var(--bg-panel)',
            borderColor:
              isNativeCounterStrafe || isForceCounterStrafe
                ? 'var(--accent-teal)'
                : 'var(--border-main)',
          }}
          title={
            isNativeCounterStrafe
              ? isEn
                ? 'This drill natively enables WASD movement and counter-strafe spread'
                : '该项目原生开启 WASD 移动与急停弹道扩散'
              : isEn
                ? 'Enable WASD movement and real run-and-gun spread on any drill'
                : '为任意训练项目一键开启 WASD 自由移动与真实跑打扩散'
          }
        >
          <span
            className="text-[11px] font-medium"
            style={{ color: 'var(--text-primary)' }}
          >
            {tr(lang, 'right.forceStrafe')}
          </span>
          {isNativeCounterStrafe ? (
            <span
              className="rounded px-1.5 py-0.5 text-[9.5px] font-semibold leading-none"
              style={{
                backgroundColor: 'var(--bg-card)',
                color: 'var(--accent-teal)',
              }}
            >
              {tr(lang, 'right.nativeStrafe')}
            </span>
          ) : (
            <button
              type="button"
              role="switch"
              aria-checked={isForceCounterStrafe}
              aria-label={tr(lang, 'right.forceStrafe')}
              onClick={() =>
                onUpdateQuickTweak({ forceCounterStrafe: !isForceCounterStrafe })
              }
              className="relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors"
              style={{
                backgroundColor: isForceCounterStrafe
                  ? 'var(--accent-teal)'
                  : 'var(--border-strong)',
              }}
            >
              <span
                className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform"
                style={{
                  left: '2px',
                  transform: isForceCounterStrafe
                    ? 'translateX(16px)'
                    : 'translateX(0)',
                }}
              />
            </button>
          )}
        </div>

        {/* Adaptive target sizing toggle (0.65x..1.35x dynamic skill-ceiling scaling) */}
        {activeScenario.scoringMode !== 'schulte' && (
          <div
            className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5"
            style={{
              backgroundColor: isAdaptiveSize ? 'var(--accent-teal-soft)' : 'var(--bg-panel)',
              borderColor: isAdaptiveSize ? 'var(--accent-teal)' : 'var(--border-main)',
            }}
            title={tr(lang, 'right.adaptiveSizeSub')}
          >
            <div className="min-w-0">
              <div
                className="truncate text-[11px] font-medium"
                style={{ color: 'var(--text-primary)' }}
              >
                {tr(lang, 'right.adaptiveSize')}
              </div>
              <div className="truncate text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
                0.65×–1.35× · {isEn ? '-4% hit / +6% miss' : '连中 -4% / 脱靶 +6%'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isAdaptiveSize}
              aria-label={tr(lang, 'right.adaptiveSize')}
              onClick={() => onUpdateQuickTweak({ adaptiveSize: !isAdaptiveSize })}
              className="relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors"
              style={{
                backgroundColor: isAdaptiveSize ? 'var(--accent-teal)' : 'var(--border-strong)',
              }}
            >
              <span
                className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform"
                style={{
                  left: '2px',
                  transform: isAdaptiveSize ? 'translateX(16px)' : 'translateX(0)',
                }}
              />
            </button>
          </div>
        )}

        {/* Deterministic Seed Challenge & Daily Seed block */}
        <div
          className="flex flex-col gap-1.5 rounded-lg border p-2"
          style={{
            backgroundColor: activeSeed ? 'var(--accent-red-soft)' : 'var(--bg-panel)',
            borderColor: activeSeed ? 'var(--accent-red-border)' : 'var(--border-main)',
          }}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span
              className="text-[10.5px] font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              {tr(lang, 'right.seedChallenge')}
            </span>
            <button
              type="button"
              aria-pressed={isDailySeedActive}
              onClick={() =>
                onUpdateQuickTweak({
                  seedCode: isDailySeedActive ? undefined : dailySeed,
                })
              }
              className="cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none transition-colors"
              style={
                isDailySeedActive
                  ? {
                      backgroundColor: 'var(--accent-red)',
                      borderColor: 'var(--accent-red)',
                      color: '#FFFFFF',
                    }
                  : {
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-secondary)',
                    }
              }
              title={
                isEn
                  ? `Play today's global deterministic sequence (${dailySeed})`
                  : `一键开启今日全球同种子序列 (${dailySeed})`
              }
            >
              {tr(lang, 'right.dailySeed')}
            </button>
          </div>

          <div className="flex items-center gap-1">
            <div className="relative flex-1">
              <input
                type="text"
                maxLength={36}
                value={quickTweak.seedCode ?? ''}
                placeholder={tr(lang, 'right.seedPlaceholder')}
                onChange={(e) =>
                  onUpdateQuickTweak({
                    seedCode: e.target.value.replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 36) || undefined,
                  })
                }
                onBlur={(e) =>
                  onUpdateQuickTweak({
                    seedCode: normalizeSeedCode(e.target.value) || undefined,
                  })
                }
                className="font-mono-num h-7 w-full rounded-md border pl-2 pr-6 text-[10.5px] font-semibold outline-none"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-main)',
                  color: 'var(--text-primary)',
                }}
              />
              {activeSeed.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateQuickTweak({ seedCode: undefined })}
                  aria-label={tr(lang, 'right.clearSeed')}
                  title={tr(lang, 'right.clearSeed')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onUpdateQuickTweak({ seedCode: generateRandomSeedCode() })}
              title={tr(lang, 'right.randomSeed')}
              className="flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-main)',
                color: 'var(--text-secondary)',
              }}
            >
              <Dices className="h-3 w-3" />
              <span>{tr(lang, 'right.randomSeed')}</span>
            </button>
          </div>

          {activeSeed.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const url = buildSeedChallengeUrl(activeSeed, activeScenario.id);
                if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(url).catch(() => {});
                }
                setCopiedSeed(true);
                window.setTimeout(() => setCopiedSeed(false), 1600);
              }}
              className="flex h-6 w-full cursor-pointer items-center justify-center gap-1 rounded-md border text-[10px] font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: copiedSeed ? 'var(--accent-teal)' : 'var(--border-main)',
                color: copiedSeed ? 'var(--accent-teal)' : 'var(--text-secondary)',
              }}
            >
              {copiedSeed ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>
                {copiedSeed ? tr(lang, 'right.seedCopied') : tr(lang, 'right.copySeed')}
              </span>
            </button>
          )}
        </div>

        {isTweakModified && (
          <div
            className="flex items-center gap-1 px-0.5 text-[10px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--accent-teal)' }}
            />
            <span>{tr(lang, 'right.rememberedHint')}</span>
          </div>
        )}

        {/* Scenario editor quick buttons */}
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={onOpenEditorForActive}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-medium transition-colors"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-main)',
              color: 'var(--text-primary)',
            }}
          >
            <PencilLine className="h-3 w-3 opacity-75" />
            <span>{tr(lang, 'right.editScenario')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewScenario}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-semibold transition-colors"
            style={{
              backgroundColor: 'var(--accent-teal-soft)',
              borderColor: 'var(--accent-teal)',
              color: 'var(--accent-teal)',
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{tr(lang, 'right.newScenario')}</span>
          </button>
        </div>
      </section>

      {/* PERIPHERALS profile card */}
      <section
        className="flex flex-col gap-2 rounded-xl border p-3"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-main)',
        }}
      >
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span
              className="text-[9.5px] font-bold uppercase tracking-[0.12em]"
              style={{ color: 'var(--accent-red)' }}
            >
              PERIPHERALS
            </span>
            <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              {tr(lang, 'right.peripherals')}
            </span>
          </div>
          <span className="text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
            {tr(lang, 'right.autoTag')}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          {[
            {
              key: 'mouse' as const,
              label: tr(lang, 'right.mouse'),
              placeholder: isEn ? 'Mouse model' : '填写鼠标型号',
              value: settings.peripherals.mouse,
            },
            {
              key: 'mousepad' as const,
              label: tr(lang, 'right.mousepad'),
              placeholder: isEn ? 'Mousepad model' : '填写鼠标垫',
              value: settings.peripherals.mousepad,
            },
            {
              key: 'keyboard' as const,
              label: tr(lang, 'right.keyboard'),
              placeholder: isEn ? 'Keyboard model' : '填写键盘型号',
              value: settings.peripherals.keyboard,
            },
          ].map((field) => (
            <label key={field.key} className="grid grid-cols-[52px_1fr] items-center gap-2">
              <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {field.label}
              </span>
              <input
                type="text"
                value={field.value}
                placeholder={field.placeholder}
                onChange={(e) => onUpdatePeripherals({ [field.key]: e.target.value })}
                className="h-7 w-full rounded-md border px-2 text-[11px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-main)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
          ))}

          <label className="grid grid-cols-[52px_1fr] items-center gap-2">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {tr(lang, 'right.refreshHz')}
            </span>
            <div className="relative flex items-center">
              <input
                type="number"
                min={60}
                max={600}
                step={1}
                value={settings.peripherals.monitorHz}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 30 && v <= 1000) {
                    onUpdatePeripherals({ monitorHz: Math.round(v) });
                  }
                }}
                className="font-mono-num h-7 w-full rounded-md border pl-2 pr-8 text-[11px] font-medium outline-none"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-main)',
                  color: 'var(--text-primary)',
                }}
              />
              <span
                className="font-mono-num pointer-events-none absolute right-2 text-[10px]"
                style={{ color: 'var(--text-muted)' }}
              >
                Hz
              </span>
            </div>
          </label>
        </div>
      </section>

      {/* Local data & backup compact footer card */}
      <section
        className="mt-auto flex flex-col gap-2 rounded-xl border p-3"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-main)',
        }}
      >
        <div className="text-[11px] font-bold" style={{ color: 'var(--text-primary)' }}>
          {tr(lang, 'right.dataBackup')}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onExportBackup}
            className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border py-1.5 text-[10px] font-medium transition-colors"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-main)',
              color: 'var(--text-secondary)',
            }}
          >
            <Download className="h-3 w-3 shrink-0" />
            <span>{tr(lang, 'right.exportJson')}</span>
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border py-1.5 text-[10px] font-medium transition-colors"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-main)',
              color: 'var(--text-secondary)',
            }}
          >
            <FileSpreadsheet className="h-3 w-3 shrink-0" />
            <span>{tr(lang, 'right.exportCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border py-1.5 text-[10px] font-medium transition-colors"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-main)',
              color: 'var(--text-secondary)',
            }}
          >
            <Upload className="h-3 w-3 shrink-0" />
            <span>{tr(lang, 'right.importBackup')}</span>
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportBackup(file);
            e.target.value = '';
          }}
        />
      </section>
    </aside>
  );
});

RightSidebar.displayName = 'RightSidebar';

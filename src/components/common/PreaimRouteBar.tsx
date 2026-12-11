import React from 'react';
import {
  AlertTriangle,
  Crosshair,
  Eye,
  Flame,
  Layers,
  MapPin,
  Shield,
  Shuffle,
  Swords,
  Target,
  X,
} from 'lucide-react';
import {
  getPreaimCatalogMap,
  getPreaimCatalogRoute,
  getPreaimCatalogRoutesForMap,
  PREAIM_MAP_CATALOG,
} from '../../core/preaimCatalog';
import { resolveEffectiveLoadedPreaimRoute } from '../../core/preaimRouteStore';
import {
  formatPreaimSideLabel,
  formatPreaimStanceLabel,
  PREAIM_THREAT_REACTION_MS,
  type CustomPreaimAngleInput,
  type PreaimErrorDecomposition,
  type PreaimMapId,
  type PreaimErrorDecomposition as PreaimSplitError,
  type PreaimRouteId,
  type PreaimSide,
  type PreaimSpawnMode,
  type PreaimStance,
  type PreaimThreatLevel,
} from '../../core/preaimTypes';
import type { AppLanguage } from '../../core/types';

export interface PreaimRouteBarProps {
  lang: AppLanguage;
  routeId: PreaimRouteId;
  onSelectRoute: (routeId: PreaimRouteId) => void;
  teachingMode: boolean;
  onToggleTeachingMode: (nextTeachingMode: boolean) => void;
  /** Full dense clear vs randomized ~60% live deployment per pass. */
  spawnMode?: PreaimSpawnMode;
  onToggleSpawnMode?: (nextSpawnMode: PreaimSpawnMode) => void;
  /** Counter-fire threat pressure level ('off' | 'normal' | 'hard' | 'radiant'). */
  threatLevel?: PreaimThreatLevel;
  onChangePreaimThreatLevel?: (level: PreaimThreatLevel) => void;
  /** Optional active starting checkpoint index (0-based) along active angles. */
  checkpointIndex?: number | null;
  /** Optional focused weak-angle subset IDs (e.g. "Drill Weakest 3 Angles"). */
  focusAngleIds?: readonly string[] | null;
  /** Optional active custom recorded angle overlay count. */
  customAngleCount?: number;
  /** Optional active custom recorded angles overlaying the base route. */
  customPreaimAngles?: readonly CustomPreaimAngleInput[] | null;
  onSelectPreaimCheckpoint?: (idx: number | null) => void;
  onClearPreaimFocus?: () => void;
  /** Active ordered subset of angle IDs when `spawnMode === 'random'`. */
  activeAngleIds?: readonly string[];
  /** Optional explicit total active angles count from live engine snapshot. */
  totalAnglesOverride?: number;
  /** 0-based active angle index along the selected route. */
  currentAngleIndex?: number;
  /** Optional number of angles cleared so far in this pass. */
  clearedCount?: number;
  /** Last measured pre-aim angular offset decomposition at the moment LOS opened. */
  lastError?: PreaimErrorDecomposition | null;
  /** True when wide-swinging exposes >= 2 uncleared defender angles simultaneously. */
  isOverPeek?: boolean;
  /** Exact count of simultaneously exposed uncleared angles (defaults to 2 when `isOverPeek` is true). */
  overPeekCount?: number;
  /** Whether map/route/mode buttons accept pointer clicks (set false while pointer-locked if desired). */
  interactive?: boolean;
  /** Condensed HUD presentation during active running phase. */
  compact?: boolean;
  className?: string;
}

export interface PreaimAngleLabel {
  id: string;
  calloutZh: string;
  calloutEn: string;
  stance: PreaimStance;
  /** Live slicing tip. Only known once the route geometry has loaded. */
  tipZh?: string;
  tipEn?: string;
}

/**
 * Ordered angle labels of a route including any custom overlay. Reads the loaded geometry when it
 * is available and the lightweight catalog before that; ids, order, and callouts are identical in
 * both cases, so a selection made while the map pack is downloading stays valid.
 */
export function resolvePreaimAngleLabels(
  routeId: PreaimRouteId,
  customAngles?: readonly CustomPreaimAngleInput[] | null,
): readonly PreaimAngleLabel[] {
  const loaded = resolveEffectiveLoadedPreaimRoute(routeId, customAngles);
  if (loaded) return loaded.angles;
  if (!customAngles || customAngles.length === 0) return getPreaimCatalogRoute(routeId).angles;
  return customAngles.map((angle, i) => ({
    id: `${routeId}-custom-ang-${i + 1}`,
    calloutZh: angle.calloutZh?.trim() || `自定义架点 #${i + 1}`,
    calloutEn: angle.calloutEn?.trim() || `Custom Hold #${i + 1}`,
    stance: angle.stance,
  }));
}

const THREAT_LEVEL_ITEMS: ReadonlyArray<{
  id: PreaimThreatLevel;
  zh: string;
  en: string;
  activeBg: string;
  activeText: string;
}> = [
  {
    id: 'off',
    zh: '无反制',
    en: 'Off',
    activeBg: 'rgba(148, 163, 184, 0.22)',
    activeText: '#E2E8F0',
  },
  {
    id: 'normal',
    zh: '黄金',
    en: 'Gold',
    activeBg: 'rgba(234, 179, 8, 0.28)',
    activeText: '#FEF08A',
  },
  {
    id: 'hard',
    zh: '神话',
    en: 'Immortal',
    activeBg: 'rgba(244, 63, 94, 0.30)',
    activeText: '#FECDD3',
  },
  {
    id: 'radiant',
    zh: '赋能',
    en: 'Radiant',
    activeBg: 'rgba(251, 191, 36, 0.32)',
    activeText: '#FEF3C7',
  },
];

function formatSignedDeg(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  const prefix = normalized >= 0 ? '+' : '';
  return `${prefix}${normalized.toFixed(1)}°`;
}

function getErrorTone(error: PreaimSplitError): {
  bg: string;
  border: string;
  text: string;
} {
  if (error.totalDeg <= 1.8) {
    return {
      bg: 'rgba(45, 212, 191, 0.18)',
      border: 'rgba(45, 212, 191, 0.62)',
      text: '#99F6E4',
    };
  }
  if (error.totalDeg <= 4.0) {
    return {
      bg: 'rgba(245, 158, 11, 0.18)',
      border: 'rgba(251, 191, 36, 0.58)',
      text: '#FDE68A',
    };
  }
  return {
    bg: 'rgba(255, 70, 85, 0.2)',
    border: 'rgba(255, 70, 85, 0.65)',
    text: '#FECDD3',
  };
}

/**
 * Compact bilingual tactical HUD bar for the Valorant Multi-Map Greybox Pre-Aim Engine.
 * Provides Map & Golden Route selection, Teaching vs Exam mode toggle, live angle callout
 * progress, split Horizontal/Vertical pre-aim error readout, and Over-Peek warning alert.
 */
export function PreaimRouteBar({
  lang,
  routeId,
  onSelectRoute,
  teachingMode,
  onToggleTeachingMode,
  spawnMode = 'full',
  onToggleSpawnMode,
  threatLevel = 'off',
  onChangePreaimThreatLevel,
  checkpointIndex = null,
  focusAngleIds = null,
  customAngleCount = 0,
  customPreaimAngles = null,
  onSelectPreaimCheckpoint,
  onClearPreaimFocus,
  activeAngleIds,
  totalAnglesOverride,
  currentAngleIndex = 0,
  clearedCount,
  lastError = null,
  isOverPeek = false,
  overPeekCount = 2,
  interactive = true,
  compact = false,
  className = '',
}: PreaimRouteBarProps): React.ReactElement {
  const isEn = lang === 'en-US';
  const route = getPreaimCatalogRoute(routeId);
  const routeAngles = resolvePreaimAngleLabels(routeId, customPreaimAngles);
  const activeMap = getPreaimCatalogMap(route.mapId);
  const activeSide: PreaimSide = route.side;
  const sideRoutes = getPreaimCatalogRoutesForMap(route.mapId, activeSide);
  const mapRoutes = sideRoutes.length > 0 ? sideRoutes : getPreaimCatalogRoutesForMap(route.mapId);

  const activeAngles = activeAngleIds?.length
    ? routeAngles.filter((a) => activeAngleIds.includes(a.id))
    : routeAngles;
  const effectiveAngles = activeAngles.length > 0 ? activeAngles : routeAngles;
  const totalAngles = totalAnglesOverride ?? effectiveAngles.length;
  const clampedIdx = Math.max(0, Math.min(effectiveAngles.length - 1, currentAngleIndex));
  const activeAngle = effectiveAngles[clampedIdx] ?? effectiveAngles[0];
  const isRouteCleared =
    typeof clearedCount === 'number' && clearedCount >= totalAngles && totalAngles > 0;
  const displayStepNum = isRouteCleared ? totalAngles : clampedIdx + 1;

  // The compact bar sits on the live 3D range, where a backdrop blur would be recomposited every
  // frame; it uses an opaque surface instead.
  const barSurface = compact ? 'bg-[#090D14]/94' : 'bg-[#0A0F15]/84 backdrop-blur-md';

  const exposedCount = Math.max(2, Math.round(overPeekCount || 2));

  const handleSelectMap = (mapId: PreaimMapId): void => {
    if (!interactive || mapId === route.mapId) return;
    const sameSideRoutes = getPreaimCatalogRoutesForMap(mapId, activeSide);
    const candidateRoutes =
      sameSideRoutes.length > 0 ? sameSideRoutes : getPreaimCatalogRoutesForMap(mapId);
    if (candidateRoutes.length > 0) {
      onSelectRoute(candidateRoutes[0].id);
    }
  };

  const handleSelectSide = (nextSide: PreaimSide): void => {
    if (!interactive || nextSide === activeSide) return;
    const candidateRoutes = getPreaimCatalogRoutesForMap(route.mapId, nextSide);
    if (candidateRoutes.length > 0) {
      onSelectRoute(candidateRoutes[0].id);
    }
  };

  const angleCalloutDisplay = activeAngle
    ? isEn
      ? activeAngle.calloutEn
      : `${activeAngle.calloutZh} ${activeAngle.calloutEn}`
    : '';

  const stanceLabel = activeAngle ? formatPreaimStanceLabel(activeAngle.stance, lang) : '';
  const errTone = lastError ? getErrorTone(lastError) : null;

  return (
    <div
      className={`flex flex-col items-center gap-1.5 select-none ${
        interactive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${className}`}
    >
      {/* Flashing Coral Over-Peek Alert Pill */}
      {isOverPeek && (
        <div
          role="status"
          aria-live="polite"
          className="inline-flex animate-pulse items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-extrabold tracking-wide text-white shadow-lg"
          style={{
            backgroundColor: 'rgba(84, 20, 30, 0.94)',
            borderColor: 'rgba(255, 70, 85, 0.9)',
            boxShadow: '0 0 20px rgba(255, 70, 85, 0.45)',
          }}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FFE4E6]" />
          <span>
            {isEn
              ? `OVER-PEEK (${exposedCount} ANGLES)`
              : `拉身位过大 · 同时暴露 ${exposedCount} 个架点`}
          </span>
        </div>
      )}

      {/* 12-Map Valorant Selector Strip (Pre-Start & Pause) */}
      {!compact && (
        <div
          className="flex max-w-[920px] flex-wrap items-center justify-center gap-1 rounded-xl border border-white/14 bg-[#0A0F15]/84 px-2 py-1 text-[10.5px] text-slate-200 shadow-lg backdrop-blur-md"
          role="group"
          aria-label={isEn ? 'Select Valorant map' : '选择无畏契约地图'}
        >
          {PREAIM_MAP_CATALOG.map((m) => {
            const selected = m.id === activeMap.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={!interactive}
                onClick={() => handleSelectMap(m.id)}
                title={isEn ? `${m.nameEn} · ${m.regionEn}` : `${m.nameZh} · ${m.regionZh}`}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold leading-tight transition-colors disabled:cursor-default"
                style={
                  selected
                    ? {
                        backgroundColor: 'rgba(255, 255, 255, 0.13)',
                        borderColor: m.accentHex,
                        color: '#F8FAFC',
                      }
                    : {
                        backgroundColor: 'rgba(255, 255, 255, 0.025)',
                        borderColor: 'rgba(255, 255, 255, 0.06)',
                        color: '#94A3B8',
                      }
                }
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: selected ? m.accentHex : '#475569',
                    boxShadow: selected ? `0 0 6px ${m.accentHex}` : 'none',
                  }}
                />
                <span>{isEn ? m.nameEn : m.nameZh}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Tactical Side/Route Selector & Live Progress Bar */}
      <div
        className={`flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/14 px-2.5 py-1.5 text-[11px] text-slate-200 shadow-xl ${barSurface}`}
      >
        {/* Attack / Defense Side Filter + Route Switcher */}
        {!compact && (
          <>
            <div
              className="inline-flex items-center rounded-lg border border-white/12 bg-white/[0.04] p-0.5"
              role="group"
              aria-label={isEn ? 'Select tactical side' : '选择攻防阵营'}
            >
              <button
                type="button"
                disabled={!interactive}
                onClick={() => handleSelectSide('attack')}
                title={
                  isEn
                    ? 'Attacker site entry & sequential angle clearing'
                    : '进攻方进点搜点与逐角切线排点'
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold leading-tight transition-colors disabled:cursor-default"
                style={
                  activeSide === 'attack'
                    ? {
                        backgroundColor: 'rgba(255, 70, 85, 0.25)',
                        color: '#FFE4E6',
                      }
                    : {
                        backgroundColor: 'transparent',
                        color: '#94A3B8',
                      }
                }
              >
                <Swords className="h-3 w-3" />
                <span>{formatPreaimSideLabel('attack', lang)}</span>
              </button>

              <button
                type="button"
                disabled={!interactive}
                onClick={() => handleSelectSide('defense')}
                title={
                  isEn
                    ? 'Defender retake clearing & post-plant anti-peek angles'
                    : '防守方回防反清与残局下包后反架排点'
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold leading-tight transition-colors disabled:cursor-default"
                style={
                  activeSide === 'defense'
                    ? {
                        backgroundColor: 'rgba(56, 189, 248, 0.24)',
                        color: '#E0F2FE',
                      }
                    : {
                        backgroundColor: 'transparent',
                        color: '#94A3B8',
                      }
                }
              >
                <Shield className="h-3 w-3" />
                <span>{formatPreaimSideLabel('defense', lang)}</span>
              </button>
            </div>

            <span className="h-4 w-[1px] bg-white/12" />

            {/* Route Switcher for Active Map & Side */}
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label={isEn ? 'Select tactical pre-aim route' : '选择战术预瞄路线'}
            >
              {mapRoutes.map((r) => {
                const selected = r.id === route.id;
                const isDef = r.side === 'defense';
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={!interactive}
                    onClick={() => interactive && onSelectRoute(r.id)}
                    title={teachingMode ? (isEn ? r.descEn : r.descZh) : undefined}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold leading-none transition-colors disabled:cursor-default"
                    style={
                      selected
                        ? {
                            backgroundColor: isDef
                              ? 'rgba(56, 189, 248, 0.22)'
                              : 'rgba(0, 185, 170, 0.24)',
                            borderColor: isDef
                              ? 'rgba(56, 189, 248, 0.8)'
                              : 'rgba(45, 212, 191, 0.78)',
                            color: isDef ? '#E0F2FE' : '#CCFBF1',
                          }
                        : {
                            backgroundColor: 'rgba(255, 255, 255, 0.04)',
                            borderColor: 'rgba(255, 255, 255, 0.1)',
                            color: '#CBD5E1',
                          }
                    }
                  >
                    <span
                      className="rounded px-1 py-0.5 text-[9px] font-bold tracking-wider uppercase"
                      style={
                        isDef
                          ? {
                              backgroundColor: 'rgba(56, 189, 248, 0.2)',
                              color: '#7DD3FC',
                            }
                          : {
                              backgroundColor: 'rgba(255, 70, 85, 0.22)',
                              color: '#FDA4AF',
                            }
                      }
                    >
                      {isEn ? (isDef ? 'DEF' : 'ATK') : isDef ? '守' : '攻'}
                    </span>
                    <span>{isEn ? r.nameEn : r.nameZh}</span>
                  </button>
                );
              })}
            </div>

            <span className="h-4 w-[1px] bg-white/12" />
          </>
        )}

        {/* Compact Map/Side/Route Tag during active run */}
        {compact && (
          <>
            <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10.5px] font-semibold text-slate-200">
              <MapPin className="h-3 w-3 text-teal-300" />
              <span>
                {isEn
                  ? `${activeMap.nameEn} · ${formatPreaimSideLabel(route.side, lang)} · ${route.nameEn}`
                  : `${activeMap.nameZh} · ${formatPreaimSideLabel(route.side, lang)} · ${route.nameZh}`}
              </span>
            </span>
            <span className="h-3.5 w-[1px] bg-white/12" />
          </>
        )}

        {/* Teaching vs Exam Mode Toggle */}
        <div
          className="inline-flex items-center rounded-lg border border-white/12 bg-white/[0.04] p-0.5"
          role="group"
          aria-label={isEn ? 'Practice mode' : '预瞄训练模式'}
        >
          <button
            type="button"
            disabled={!interactive}
            onClick={() => interactive && onToggleTeachingMode(true)}
            title={
              isEn
                ? 'Show cyan X-ray pre-aim ghost marker and sightline guide behind cover'
                : '显示墙后青色预瞄透视鬼影、站位切角光圈与枪线提示'
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold leading-tight transition-colors disabled:cursor-default"
            style={
              teachingMode
                ? {
                    backgroundColor: 'rgba(34, 211, 238, 0.24)',
                    color: '#A5F3FC',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: '#94A3B8',
                  }
            }
          >
            <Eye className="h-3 w-3" />
            <span>{isEn ? 'Teaching' : '教学模式'}</span>
          </button>

          <button
            type="button"
            disabled={!interactive}
            onClick={() => interactive && onToggleTeachingMode(false)}
            title={
              isEn
                ? 'Hide X-ray guides for pure competitive crosshair placement assessment'
                : '隐藏全部透视辅助，纯凭地图记忆与切角急停完成清点考核'
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold leading-tight transition-colors disabled:cursor-default"
            style={
              !teachingMode
                ? {
                    backgroundColor: 'rgba(255, 70, 85, 0.26)',
                    color: '#FFE4E6',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: '#94A3B8',
                  }
            }
          >
            <Crosshair className="h-3 w-3" />
            <span>{isEn ? 'Exam' : '考核模式'}</span>
          </button>
        </div>

        {/* Full Clear vs Random Deployment Toggle */}
        <div
          className="inline-flex items-center rounded-lg border border-white/12 bg-white/[0.04] p-0.5"
          role="group"
          aria-label={isEn ? 'Defender deployment density' : '靶位布防模式'}
        >
          <button
            type="button"
            disabled={!interactive || !onToggleSpawnMode}
            onClick={() => interactive && onToggleSpawnMode?.('full')}
            title={
              isEn
                ? 'Spawn all authored defender angles along this route (including crate-top & tight corners)'
                : '生成该路线全部高密度预瞄架点（含箱顶高点与近点死角）'
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold leading-tight transition-colors disabled:cursor-default"
            style={
              spawnMode !== 'random'
                ? {
                    backgroundColor: 'rgba(45, 212, 191, 0.24)',
                    color: '#CCFBF1',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: '#94A3B8',
                  }
            }
          >
            <Layers className="h-3 w-3" />
            <span>{isEn ? 'Full Clear' : '全点位清点'}</span>
          </button>

          <button
            type="button"
            disabled={!interactive || !onToggleSpawnMode}
            onClick={() => interactive && onToggleSpawnMode?.('random')}
            title={
              isEn
                ? 'Randomly deploy ~60% of defender angles each pass to prevent memorization'
                : '每轮随机激活约 60% 架点（含箱顶非常规位），模拟真实对局随机站位'
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold leading-tight transition-colors disabled:cursor-default"
            style={
              spawnMode === 'random'
                ? {
                    backgroundColor: 'rgba(245, 158, 11, 0.26)',
                    color: '#FEF3C7',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: '#94A3B8',
                  }
            }
          >
            <Shuffle className="h-3 w-3" />
            <span>{isEn ? 'Random Hold' : '实战随机布防'}</span>
          </button>
        </div>

        {/* v6.0 Counter-Fire Threat Level Selector */}
        {!compact ? (
          <div
            className="inline-flex items-center rounded-lg border border-white/12 bg-white/[0.04] p-0.5"
            role="group"
            aria-label={isEn ? 'Counter-fire threat level' : '反制威胁等级'}
          >
            <Flame className="mx-1 h-3 w-3 text-rose-400" />
            {THREAT_LEVEL_ITEMS.map((item) => {
              const selected = threatLevel === item.id;
              const reactMs =
                item.id !== 'off' ? PREAIM_THREAT_REACTION_MS[item.id] : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!interactive || !onChangePreaimThreatLevel}
                  onClick={() => interactive && onChangePreaimThreatLevel?.(item.id)}
                  title={
                    reactMs
                      ? isEn
                        ? `${item.en} counter-fire after ${reactMs}ms exposed`
                        : `暴露超过 ${reactMs}ms 触发${item.zh}段位反击`
                      : isEn
                        ? 'Disable defender counter-fire pressure'
                        : '关闭防守靶反击压力'
                  }
                  className="inline-flex cursor-pointer items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold leading-tight transition-colors disabled:cursor-default"
                  style={
                    selected
                      ? {
                          backgroundColor: item.activeBg,
                          color: item.activeText,
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: '#94A3B8',
                        }
                  }
                >
                  {isEn ? item.en : item.zh}
                </button>
              );
            })}
          </div>
        ) : (
          threatLevel !== 'off' && (
            <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-rose-400/45 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
              <Flame className="h-2.5 w-2.5 text-rose-300" />
              <span>
                {(() => {
                  const found = THREAT_LEVEL_ITEMS.find((t) => t.id === threatLevel);
                  const ms = PREAIM_THREAT_REACTION_MS[threatLevel];
                  return isEn
                    ? `${found?.en ?? 'Threat'} ${ms}ms`
                    : `${found?.zh ?? '反制'} ${ms}ms`;
                })()}
              </span>
            </span>
          )
        )}

        {/* v6.0 Active Weak-Angle Focus / Checkpoint / Custom Overlay Pill */}
        {((focusAngleIds && focusAngleIds.length > 0) ||
          (typeof checkpointIndex === 'number' && checkpointIndex >= 0) ||
          customAngleCount > 0) && (
          <div className="inline-flex items-center gap-1 rounded-full border border-teal-400/50 bg-teal-500/18 px-2 py-0.5 text-[10px] font-bold text-teal-100">
            <Target className="h-3 w-3 shrink-0 text-teal-300" />
            <span>
              {focusAngleIds && focusAngleIds.length > 0
                ? isEn
                  ? `Weak-Angle Focus (${focusAngleIds.length})`
                  : `弱项特训 (${focusAngleIds.length} 点)`
                : typeof checkpointIndex === 'number' && checkpointIndex >= 0
                  ? isEn
                    ? `Checkpoint #${checkpointIndex + 1}`
                    : `定点 #${checkpointIndex + 1}`
                  : isEn
                    ? `Custom (${customAngleCount})`
                    : `自由布点 (${customAngleCount})`}
            </span>
            {interactive && (onClearPreaimFocus || onSelectPreaimCheckpoint) && (
              <button
                type="button"
                onClick={() => {
                  if (focusAngleIds && focusAngleIds.length > 0 && onClearPreaimFocus) {
                    onClearPreaimFocus();
                  } else if (typeof checkpointIndex === 'number' && onSelectPreaimCheckpoint) {
                    onSelectPreaimCheckpoint(null);
                  } else {
                    onClearPreaimFocus?.();
                  }
                }}
                aria-label={isEn ? 'Reset checkpoint or focus filter' : '重置定点或弱项特训'}
                title={isEn ? 'Reset to full route pass' : '恢复全程路线清点'}
                className="ml-0.5 inline-flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/30"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
        )}

        {!compact && interactive && onSelectPreaimCheckpoint && totalAngles > 1 && (
          <select
            aria-label={isEn ? 'Select starting checkpoint angle' : '选择起练架点编号'}
            value={typeof checkpointIndex === 'number' && checkpointIndex >= 0 ? String(checkpointIndex) : ''}
            onChange={(e) => {
              const raw = e.target.value;
              onSelectPreaimCheckpoint(raw === '' ? null : Number(raw));
            }}
            className="h-6 cursor-pointer rounded-md border border-white/14 bg-[#0A0F15]/90 px-1.5 text-[10px] font-semibold text-slate-200 outline-none"
          >
            <option value="">{isEn ? 'Start: #1' : '起练: #1 全程'}</option>
            {effectiveAngles.map((a, idx) => (
              <option key={a.id} value={String(idx)}>
                #{idx + 1} {isEn ? a.calloutEn : a.calloutZh}
              </option>
            ))}
          </select>
        )}

        <span className="h-4 w-[1px] bg-white/12" />

        {/* Live Sequential Angle Progress */}
        {activeAngle && (
          <div className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5">
            <span className="font-mono-num text-[11px] font-bold text-teal-300">
              {teachingMode ? displayStepNum : clearedCount ?? clampedIdx} / {totalAngles}
            </span>
            <span className="text-white/25">·</span>
            <span className="font-semibold text-white">
              {isRouteCleared
                ? isEn
                  ? 'Route Cleared'
                  : '全路线已肃清'
                : teachingMode ? angleCalloutDisplay : isEn ? 'Exam Blind · Clear Remaining Angles' : '盲测考核 · 自主搜点清角'}
            </span>
            {teachingMode && !isRouteCleared && (
              <span
                className="rounded px-1.5 py-0.5 text-[9.5px] font-bold leading-none"
                style={
                  activeAngle.stance === 'head_glitch'
                    ? {
                        backgroundColor: 'rgba(255, 70, 85, 0.22)',
                        color: '#FECDD3',
                      }
                    : activeAngle.stance === 'crouch'
                      ? {
                          backgroundColor: 'rgba(245, 158, 11, 0.22)',
                          color: '#FDE68A',
                        }
                      : {
                          backgroundColor: 'rgba(56, 189, 248, 0.18)',
                          color: '#BAE6FD',
                        }
                }
              >
                {stanceLabel}
              </span>
            )}
          </div>
        )}

        {/* Split Horizontal / Vertical Last Pre-Aim Error Badge */}
        {lastError && errTone ? (
          <div
            className="font-mono-num inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] font-bold"
            style={{
              backgroundColor: errTone.bg,
              borderColor: errTone.border,
              color: errTone.text,
            }}
            title={
              isEn
                ? `Total pre-aim offset ${lastError.totalDeg.toFixed(1)}° (H: horizontal yaw, V: vertical head-line)`
                : `破掩体瞬间总预瞄误差 ${lastError.totalDeg.toFixed(1)}°（H 水平偏角 · V 垂直头线偏角）`
            }
          >
            <span>H: {formatSignedDeg(lastError.horizDeg)}</span>
            <span className="opacity-45">·</span>
            <span>V: {formatSignedDeg(lastError.vertDeg)}</span>
          </div>
        ) : (
          !compact && (
            <div className="font-mono-num inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-slate-400">
              <span>H: —</span>
              <span className="opacity-40">·</span>
              <span>V: —</span>
            </div>
          )
        )}
      </div>

      {/* Teaching Mode Micro-Hint Strip */}
      {teachingMode && activeAngle?.tipZh && !isRouteCleared && (
        <div className="max-w-[680px] rounded-full border border-cyan-400/30 bg-[#08121A]/94 px-3 py-0.5 text-center text-[10.5px] font-medium text-cyan-100/90 shadow-md">
          {isEn ? activeAngle.tipEn : activeAngle.tipZh}
        </div>
      )}
    </div>
  );
}

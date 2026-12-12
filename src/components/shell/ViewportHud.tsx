import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Crosshair,
  Download,
  Flame,
  Home,
  ListChecks,
  LoaderCircle,
  Maximize2,
  Minimize2,
  MapPin,
  Palette,
  Play,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  SkipForward,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { localizeScenarioName } from '../../core/catalogI18n';
import { GAME_PRESETS, WEAPON_SPECS } from '../../core/defaults';
import type { HudStore } from '../../core/hudStore';
import { formatTag, tr } from '../../core/i18n';
import { formatDurationClock, formatKeyCode } from '../../core/keyLabels';
import { resolvePlaylistLocale } from '../../core/playlists';
import {
  buildSeedChallengeUrl,
  getDailyChallengeSeed,
  normalizeSeedCode,
} from '../../core/prng';
import { getPreaimCatalogRoute } from '../../core/preaimCatalog';
import { resolveEffectiveLoadedPreaimRoute } from '../../core/preaimRouteStore';
import type {
  CustomPreaimAngleInput,
  PreaimRouteId,
  PreaimSpawnMode,
  PreaimThreatLevel,
} from '../../core/preaimTypes';
import { IMMERSION_SHORTCUT_LABEL } from '../../core/shellShortcuts';
import {
  normalizePrimaryScopeMode,
  type PrimaryScopeInputMode,
  type ScopeInputMode,
} from '../../core/sniperScope';
import {
  calcCmPer360,
  calcSphereAngularDiameterDeg,
  computeActualFov,
  formatSens,
  getActiveSens,
  getYawForGame,
} from '../../core/sensitivity';
import type {
  ActivePlaylistRun,
  AppLanguage,
  AppSettings,
  AudioSettings,
  ComprehensiveSessionState,
  QuickTweak,
  ScenarioConfig,
  TunerSessionState,
} from '../../core/types';
import { CrosshairOverlay } from '../common/CrosshairOverlay';
import { PreaimMinimap } from '../common/PreaimMinimap';
import { PreaimRouteBar } from '../common/PreaimRouteBar';

const SPHERE_SIZE_PRESETS = [0.7, 1.0, 1.25, 1.5] as const;

function pick(lang: AppLanguage | undefined, zh: string, en: string): string {
  return lang === 'en-US' ? en : zh;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hexToRgba(hex: string | null | undefined, alpha: number): string | null {
  if (!hex) return null;
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Overlay surface during countdown and live runs. The WebGL canvas below changes every frame, so a
 * `backdrop-filter` here would be recomposited at the full refresh rate; live overlays use a nearly
 * opaque fill instead.
 */
const LIVE_SURFACE = 'bg-[#090D14]/94';
const LIVE_SURFACE_RGBA = 'rgba(9, 13, 20, 0.94)';

/** Lays a translucent status tint over the live surface without sampling the backdrop. */
function tintedLiveSurface(tint: string): React.CSSProperties {
  return {
    backgroundColor: LIVE_SURFACE_RGBA,
    backgroundImage: `linear-gradient(${tint}, ${tint})`,
  };
}

export interface ViewportHudProps {
  hudStore: HudStore;
  scenario: ScenarioConfig;
  settings: AppSettings;
  quickTweak: QuickTweak;
  onUpdateQuickTweak?: (patch: Partial<QuickTweak>) => void;
  onUpdateSens?: (sens: number) => void;
  onUpdateAudio?: (patch: Partial<Pick<AudioSettings, 'master' | 'gunshot' | 'hitKill'>>) => void;
  onNextQuickDrill?: () => void;
  nextQuickDrillLabel?: string | null;
  onToggle3dScatter?: () => void;
  onSelectPreaimRoute?: (routeId: PreaimRouteId) => void;
  onTogglePreaimTeaching?: (teachingMode: boolean) => void;
  onTogglePreaimSpawnMode?: (spawnMode: PreaimSpawnMode) => void;
  threatLevel?: PreaimThreatLevel;
  customPreaimAngles?: readonly CustomPreaimAngleInput[] | null;
  onChangePreaimThreatLevel?: (level: PreaimThreatLevel) => void;
  onSelectPreaimCheckpoint?: (idx: number | null) => void;
  onClearPreaimFocus?: () => void;
  onTogglePreaimRecorder?: () => void;
  onRecordPreaimStep?: (step: 'bot' | 'safe' | 'peek') => void;
  onClearCustomPreaim?: () => void;
  onExportCustomPreaimCode?: () => string | null;
  onImportCustomPreaimCode?: (code: string) => { ok: boolean; error?: string };
  onChangeAdsMode?: (mode: ScopeInputMode) => void;
  isFullscreen: boolean;
  comprehensive: ComprehensiveSessionState;
  activePlaylist: ActivePlaylistRun | null;
  tunerSession: TunerSessionState | null;
  onStartSingle: () => void;
  onContinueSession?: () => void;
  onStartComprehensive: () => void;
  onOpenTuner: () => void;
  onResume: () => void;
  onRestart: () => void;
  onStopToIdle: () => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
  onCancelSession: () => void;
  /** The surrounding shell is hidden, so idle quick actions move into a floating dock. */
  immersionMode?: boolean;
  onToggleImmersion?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenPlaylists?: () => void;
  onOpenThemeStudio?: () => void;
  onStartPreaim?: () => void;
}

export function ViewportHud({
  hudStore,
  scenario,
  settings,
  quickTweak,
  onUpdateQuickTweak,
  onUpdateSens,
  onUpdateAudio,
  onNextQuickDrill,
  nextQuickDrillLabel,
  onToggle3dScatter,
  onSelectPreaimRoute,
  onTogglePreaimTeaching,
  onTogglePreaimSpawnMode,
  threatLevel,
  customPreaimAngles = null,
  onChangePreaimThreatLevel,
  onSelectPreaimCheckpoint,
  onClearPreaimFocus,
  onTogglePreaimRecorder,
  onRecordPreaimStep,
  onClearCustomPreaim,
  onExportCustomPreaimCode,
  onImportCustomPreaimCode,
  onChangeAdsMode,
  isFullscreen,
  comprehensive,
  activePlaylist,
  tunerSession,
  onStartSingle,
  onContinueSession,
  onStartComprehensive,
  onOpenTuner,
  onResume,
  onRestart,
  onStopToIdle,
  onOpenSettings,
  onToggleFullscreen,
  onCancelSession,
  immersionMode = false,
  onToggleImmersion,
  onOpenCommandPalette,
  onOpenPlaylists,
  onOpenThemeStudio,
  onStartPreaim,
}: ViewportHudProps): React.ReactElement {
  const lang = settings.display.language;
  const isEn = lang === 'en-US';
  const hud = useSyncExternalStore(
    hudStore.subscribe,
    hudStore.getSnapshot,
    hudStore.getSnapshot,
  );

  const isLive = hud.phase === 'running' || hud.phase === 'countdown';
  const hudSurface = isLive ? LIVE_SURFACE : 'bg-[#0A0F15]/75 backdrop-blur-xs';

  const rootRef = useRef<HTMLDivElement | null>(null);
  const [containerH, setContainerH] = useState<number>(1080);

  // Track viewport container height only when resolution-based crosshair scaling is enabled
  useEffect(() => {
    if (!settings.crosshair.scaleWithResolution) return;
    const el = rootRef.current;
    if (!el) return;

    const updateHeight = (nextH: number): void => {
      if (Number.isFinite(nextH) && nextH > 0) {
        setContainerH((prev) => (Math.abs(prev - nextH) >= 1 ? nextH : prev));
      }
    };

    updateHeight(el.getBoundingClientRect().height);

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateHeight(entry.contentRect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [settings.crosshair.scaleWithResolution]);

  // Brief visual pulse on each metronome beat sequence increment
  const [metronomeLit, setMetronomeLit] = useState<boolean>(false);
  useEffect(() => {
    if (
      !settings.training.metronomeEnabled ||
      hud.phase !== 'running' ||
      hud.metronomeBeatSeq <= 0
    ) {
      setMetronomeLit(false);
      return;
    }
    setMetronomeLit(true);
    const timer = window.setTimeout(() => setMetronomeLit(false), 110);
    return () => window.clearTimeout(timer);
  }, [settings.training.metronomeEnabled, hud.phase, hud.metronomeBeatSeq]);

  // Subtle Valorant-style kill-streak pop animation whenever multi-kill streak advances
  const [streakPulse, setStreakPulse] = useState<boolean>(false);
  useEffect(() => {
    if (hud.phase !== 'running' || hud.streak < 2) {
      setStreakPulse(false);
      return;
    }
    setStreakPulse(true);
    const timer = window.setTimeout(() => setStreakPulse(false), 185);
    return () => window.clearTimeout(timer);
  }, [hud.phase, hud.streak]);

  const [copiedHudSeed, setCopiedHudSeed] = useState<boolean>(false);
  const dailySeed = getDailyChallengeSeed();
  const activeSeed = normalizeSeedCode(quickTweak.seedCode);
  const isDailySeedActive = activeSeed.length > 0 && activeSeed === dailySeed;
  const isAdaptiveSizeActive = Boolean(quickTweak.adaptiveSize);
  const activeSens = getActiveSens(settings.game);
  const activeYaw = getYawForGame(settings.game.activeGame, settings.game.customYaw);
  const pauseCm360 = calcCmPer360(activeSens, settings.game.dpi, activeYaw);

  const nudgePauseSens = (delta: number): void => {
    const next = Number(clamp(activeSens + delta, 0.005, 50).toFixed(3));
    onUpdateSens?.(next);
  };

  const crosshairScale = settings.crosshair.scaleWithResolution
    ? clamp(containerH / 1080, 0.65, 1.8)
    : 1;

  const effectiveWeaponId = scenario.forcedWeapon ?? settings.game.weapon;
  const weaponSpec = WEAPON_SPECS[effectiveWeaponId];
  const isSniper = Boolean(weaponSpec?.isSniper);
  const isSniperDrill = Boolean(
    scenario.requireScope ||
      scenario.forcedWeapon === 'operator' ||
      scenario.forcedWeapon === 'marshal',
  );
  const primaryScopeMode: PrimaryScopeInputMode = normalizePrimaryScopeMode(
    settings.controls.adsMode,
  );
  const crosshairProfile =
    hud.isScoped && !isSniper ? settings.crosshair.ads : settings.crosshair.primary;

  const isTunerTrial =
    tunerSession !== null &&
    (tunerSession.stage === 'trial_a' || tunerSession.stage === 'trial_b');
  const isEffectiveFreeplay = settings.training.freeplayMode && !isTunerTrial;

  const targetDuration = Math.max(1, quickTweak.durationSec || scenario.defaultDurationSec);
  const displayClock =
    isEffectiveFreeplay && hud.phase === 'running'
      ? `∞ ${formatDurationClock(hud.elapsedSec)}`
      : formatDurationClock(hud.phase === 'idle' ? targetDuration : hud.timeRemainingSec);
  const timeProgress =
    hud.phase === 'idle' || isEffectiveFreeplay
      ? 1
      : clamp(hud.timeRemainingSec / targetDuration, 0, 1);
  const isComprehensiveActive = comprehensive.active && !comprehensive.completed;
  const isComprehensivePending = isComprehensiveActive && comprehensive.pendingAdvance === true;
  const isPlaylistActive = activePlaylist !== null && !activePlaylist.completed;
  const isPlaylistPending = isPlaylistActive && activePlaylist.pendingAdvance === true;

  const comprehensiveNextNum = isComprehensiveActive
    ? Math.min(comprehensive.scenarioIds.length, comprehensive.currentIndex + 2)
    : 1;
  const playlistNextNum = isPlaylistActive
    ? Math.min(activePlaylist.expandedQueue.length, activePlaylist.currentIndex + 2)
    : 1;
  const handleContinueSession = onContinueSession ?? onStartSingle;

  const nextSessionLabel = isComprehensivePending
    ? pick(
        lang,
        `继续下一项 (${comprehensiveNextNum}/${comprehensive.scenarioIds.length})`,
        `Next Drill (${comprehensiveNextNum}/${comprehensive.scenarioIds.length})`,
      )
    : isPlaylistPending
      ? pick(
          lang,
          `继续下一项 (${playlistNextNum}/${activePlaylist.expandedQueue.length})`,
          `Next Step (${playlistNextNum}/${activePlaylist.expandedQueue.length})`,
        )
      : null;

  const activePlaylistDisplay = activePlaylist
    ? resolvePlaylistLocale(activePlaylist.playlist, lang)
    : null;
  const resolvePlaylistStepLabel = (
    step: ActivePlaylistRun['expandedQueue'][number] | undefined,
    fallback: string,
  ): string => {
    if (!step) return fallback;
    const raw = step.label;
    if (
      lang === 'en-US' &&
      raw &&
      /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(raw)
    ) {
      const loc = localizeScenarioName(step.scenarioId, fallback, 'en-US');
      return /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(loc)
        ? (step.scenarioId || 'Drill')
        : loc;
    }
    return raw || fallback;
  };
  const activePlaylistStepLabel =
    isPlaylistActive && activePlaylist
      ? resolvePlaylistStepLabel(
          activePlaylist.expandedQueue[activePlaylist.currentIndex],
          scenario.name,
        )
      : scenario.name;

  const tunerWhichLabel = tunerSession?.stage === 'trial_b' ? 'B' : 'A';
  const sessionBannerText = isTunerTrial
    ? pick(
        lang,
        `盲测第 ${tunerSession.currentRound}/${tunerSession.totalRounds} 轮 · 灵敏度 ${tunerWhichLabel}（已隐藏数值）`,
        `Blind Round ${tunerSession.currentRound}/${tunerSession.totalRounds} · Sensitivity ${tunerWhichLabel} (Value Hidden)`,
      )
    : isComprehensiveActive
      ? isComprehensivePending
        ? pick(
            lang,
            `综合测试 · 待继续 ${comprehensiveNextNum}/${comprehensive.scenarioIds.length}`,
            `Benchmark · Up Next ${comprehensiveNextNum}/${comprehensive.scenarioIds.length}`,
          )
        : pick(
            lang,
            `综合测试 · ${comprehensive.currentIndex + 1}/${comprehensive.scenarioIds.length} ${scenario.name}`,
            `Benchmark · ${comprehensive.currentIndex + 1}/${comprehensive.scenarioIds.length} ${scenario.name}`,
          )
      : isPlaylistActive && activePlaylistDisplay
        ? isPlaylistPending
          ? pick(
              lang,
              `${activePlaylistDisplay.name} · 待继续 ${playlistNextNum}/${activePlaylist.expandedQueue.length}`,
              `${activePlaylistDisplay.name} · Up Next ${playlistNextNum}/${activePlaylist.expandedQueue.length}`,
            )
          : `${activePlaylistDisplay.name} · ${activePlaylist.currentIndex + 1}/${activePlaylist.expandedQueue.length} ${activePlaylistStepLabel}`
        : null;

  const showPointerLockRecovery = isLive && !hud.pointerLocked;
  const isPointerLockError = hud.pointerLockStatus === 'error';

  const isRawInputFallback =
    hud.phase === 'running' &&
    settings.game.useRawInput &&
    hud.pointerLockStatus === 'locked_browser';
  const monitorHz = settings.peripherals.monitorHz;
  const isBelowTargetHz =
    hud.phase === 'running' &&
    monitorHz >= 120 &&
    hud.fps > 10 &&
    hud.fps < monitorHz * 0.72;

  const showPbGhostBadge =
    hud.phase === 'running' &&
    settings.training.showPbGhost &&
    hud.pbTargetScore !== null &&
    hud.pbPaceDelta !== null;
  const pbDeltaRounded =
    hud.pbPaceDelta !== null ? Math.round(hud.pbPaceDelta) : 0;
  const pbDeltaNormalized = Object.is(pbDeltaRounded, -0) ? 0 : pbDeltaRounded;
  const isPbAhead = pbDeltaNormalized >= 0;

  const showMetronomePulse =
    settings.training.metronomeEnabled && hud.phase === 'running';
  const metronomeBpm = Math.round(settings.training.metronomeBpm);

  const isForceStrafeActive =
    !scenario.requireCounterStrafe && Boolean(quickTweak.forceCounterStrafe);
  const isScaleTweakModified =
    Math.abs(quickTweak.sizeMultiplier - 1) > 0.001 ||
    Math.abs(quickTweak.speedMultiplier - 1) > 0.001;
  const isCounterStrafeEnabled =
    scenario.requireCounterStrafe || Boolean(quickTweak.forceCounterStrafe);
  const showCounterStrafeBar =
    (scenario.allowPlayerMove || Boolean(quickTweak.forceCounterStrafe)) &&
    hud.phase === 'running';
  const isPreaimCorridor = scenario.arena === 'preaim_corridor';
  const [preaimTerrainPreview, setPreaimTerrainPreview] = useState(false);
  const [preaimShareOpen, setPreaimShareOpen] = useState(false);
  const [preaimShareInput, setPreaimShareInput] = useState('');
  const [preaimRecorderFeedback, setPreaimRecorderFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isPreaimCorridor || hud.phase !== 'idle') {
      setPreaimTerrainPreview(false);
      setPreaimShareOpen(false);
      setPreaimRecorderFeedback(null);
    }
  }, [isPreaimCorridor, hud.phase]);

  const preaimState = hud.preaimState;
  // `preaimState` stays null until the map pack arrives. Until then a playlist step's own overrides
  // describe what is loading; the player's settings may point at a different, already cached map.
  const currentPlaylistStep =
    activePlaylist && !activePlaylist.completed
      ? (activePlaylist.expandedQueue[activePlaylist.currentIndex] ?? null)
      : null;
  const matchingPlaylistStep =
    currentPlaylistStep?.scenarioId === scenario.id ? currentPlaylistStep : null;
  const activePreaimRouteId: PreaimRouteId =
    preaimState?.routeId ??
    matchingPlaylistStep?.preaimRouteId ??
    settings.training.preaimRouteId;
  // `null` until the map pack arrives. The engine publishes a new HUD snapshot when it does, which
  // re-renders this component.
  const activePreaimRoute = resolveEffectiveLoadedPreaimRoute(
    activePreaimRouteId,
    customPreaimAngles,
  );
  const preaimSectorFailed = isPreaimCorridor && Boolean(hud.preaimRouteLoadError);
  const preaimSectorLoading =
    isPreaimCorridor && !preaimSectorFailed && Boolean(hud.preaimRouteLoading);
  const activePreaimTeaching =
    preaimState?.teachingMode ?? Boolean(settings.training.preaimTeachingMode);
  const activePreaimSpawnMode: PreaimSpawnMode =
    preaimState?.spawnMode ??
    matchingPlaylistStep?.preaimSpawnMode ??
    (settings.training.preaimSpawnMode === 'random' ? 'random' : 'full');
  const activePreaimThreatLevel: PreaimThreatLevel =
    preaimState?.threatLevel ??
    matchingPlaylistStep?.preaimThreatLevel ??
    threatLevel ??
    settings.training.preaimThreatLevel ??
    'off';
  const recorderDraft = preaimState?.recorderDraft ?? null;
  const isRecorderActive = Boolean(recorderDraft?.active);
  const customAngleCount = preaimState?.customAngleCount ?? 0;

  // Screen-edge red counter-fire hit pulse whenever counterFireCount / counterFireSeq increments
  const prevCounterFireRef = useRef<number>(0);
  const [counterFirePulse, setCounterFirePulse] = useState<boolean>(false);
  useEffect(() => {
    const count = preaimState?.counterFireCount ?? 0;
    if (hud.phase !== 'running') {
      prevCounterFireRef.current = count;
      setCounterFirePulse(false);
      return;
    }
    if (count > prevCounterFireRef.current) {
      prevCounterFireRef.current = count;
      setCounterFirePulse(true);
      const timer = window.setTimeout(() => setCounterFirePulse(false), 820);
      return () => window.clearTimeout(timer);
    }
    prevCounterFireRef.current = count;
  }, [hud.phase, preaimState?.counterFireCount, preaimState?.counterFireSeq]);

  const minimapPreaimState = preaimState
    ? activePreaimRoute &&
      hud.phase === 'idle' &&
      !isRecorderActive &&
      preaimState.checkpointIndex == null &&
      !(preaimState.focusAngleIds && preaimState.focusAngleIds.length > 0)
      ? {
          ...preaimState,
          playerX: activePreaimRoute.playerSpawn[0],
          playerY: activePreaimRoute.playerSpawn[1],
          playerZ: activePreaimRoute.playerSpawn[2],
          playerYawRad: activePreaimRoute.playerSpawn[3],
        }
      : preaimState
    : null;
  const showRunningPreaimBar = isPreaimCorridor && isLive;

  const showDecisionCue =
    hud.phase === 'running' &&
    Boolean(scenario.decisionMode) &&
    Boolean(hud.decisionCueHex);
  const sphereAngDeg =
    scenario.targetShape === 'sphere'
      ? calcSphereAngularDiameterDeg(
          scenario.targetRadius,
          scenario.distanceMin,
          scenario.distanceMax,
          quickTweak.sizeMultiplier,
        )
      : 0;

  const restartKey = formatKeyCode(settings.controls.keybinds.restart, lang);
  const { forward, left, backward, right } = settings.controls.keybinds;
  const moveKeys = [forward, left, backward, right].map((code) => formatKeyCode(code, lang)).join('');

  const speedPct = clamp((hud.playerSpeed / 6.2) * 100, 0, 100);
  const warningDir = hud.flashState.warningDir;
  const warningHex = hud.flashState.warningColorHex ?? '#FFD666';
  const warningGlowStrong = hexToRgba(warningHex, 0.52) ?? 'rgba(255, 214, 102, 0.52)';
  const warningGlowMid = hexToRgba(warningHex, 0.22) ?? 'rgba(255, 255, 255, 0.22)';
  const warningPillBg = hexToRgba(warningHex, 0.24) ?? 'rgba(245, 158, 11, 0.25)';
  const warningPillBorder = hexToRgba(warningHex, 0.78) ?? 'rgba(252, 211, 77, 0.75)';
  const warningPillGlow = hexToRgba(warningHex, 0.35) ?? 'rgba(245, 158, 11, 0.35)';
  const rawWarningLabel = hud.flashState.warningLabel?.trim() || null;
  const warningHasArrow =
    rawWarningLabel !== null &&
    (rawWarningLabel.includes('◀') ||
      rawWarningLabel.includes('▶') ||
      rawWarningLabel.includes('▲'));
  const warningText = rawWarningLabel
    ? warningHasArrow
      ? rawWarningLabel
      : warningDir === 'left'
        ? `◀ ${rawWarningLabel}`
        : warningDir === 'right'
          ? `${rawWarningLabel} ▶`
          : `▲ ${rawWarningLabel}`
    : warningDir === 'left'
      ? pick(lang, '◀ 左侧闪光 · 快背身!', '◀ Flash Left · Turn Away!')
      : warningDir === 'right'
        ? pick(lang, '右侧闪光 · 快背身! ▶', 'Flash Right · Turn Away! ▶')
        : pick(lang, '▲ 高闪预警 · 快背身!', '▲ High Flash · Turn Away!');
  const blindAlpha = clamp(hud.flashState.blindAlpha, 0, 1);
  const blindCurtainColor = settings.flash.darkFlash
    ? '#090C10'
    : hud.flashState.blindTintHex || '#FFFFFF';
  const flashFeedback = hud.flashState.feedbackText;
  const flashFeedbackSuccess =
    flashFeedback !== null &&
    (flashFeedback.includes('✓') ||
      flashFeedback.includes('成功') ||
      flashFeedback.includes('背闪') ||
      flashFeedback.includes('免盲') ||
      flashFeedback.toLowerCase().includes('dodged') ||
      flashFeedback.toLowerCase().includes('blocked'));

  /**
   * Start button that waits for the 3D map pack. Pass `advancesSession` when it moves on to the next
   * session step: that step loads its own route, so the current one must not block it.
   */
  const renderStartCta = (
    label: string,
    onStart: () => void,
    className: string,
    advancesSession = false,
  ): React.ReactElement => {
    const isWaiting = preaimSectorLoading && !advancesSession;
    const needsRetry = preaimSectorFailed && !advancesSession;
    return (
      <button
        type="button"
        data-testid="hud-start-cta"
        disabled={isWaiting}
        aria-busy={isWaiting}
        onClick={onStart}
        className={`ms-btn-primary-darkring ${className}`}
      >
        {isWaiting ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : needsRetry ? (
          <RotateCcw className="h-4 w-4" />
        ) : (
          <Play className="h-4 w-4 fill-current" />
        )}
        <span>
          {isWaiting
            ? pick(lang, '正在加载 3D 地图扇区...', 'Loading 3D Map Sector...')
            : needsRetry
              ? pick(lang, '3D 地图扇区加载失败 · 点击重试', '3D Map Sector Failed · Retry')
              : label}
        </span>
      </button>
    );
  };

  const showImmersionDock = immersionMode && hud.phase === 'idle';
  const immersionDockItems = [
    {
      key: 'palette',
      icon: Search,
      label: pick(lang, '切换科目', 'Switch Drill'),
      shortcut: '⌘K',
      onClick: onOpenCommandPalette,
    },
    {
      key: 'preaim',
      icon: Crosshair,
      label: tr(lang, 'sidebar.preaim'),
      shortcut: null,
      onClick: onStartPreaim,
    },
    {
      key: 'playlists',
      icon: ListChecks,
      label: tr(lang, 'sidebar.playlists'),
      shortcut: null,
      onClick: onOpenPlaylists,
    },
    {
      key: 'theme',
      icon: Palette,
      label: pick(lang, '主题', 'Theme'),
      shortcut: null,
      onClick: onOpenThemeStudio,
    },
    // Fullscreen hides the shell on its own, so it has to be left before immersion mode matters.
    isFullscreen
      ? {
          key: 'exit-fullscreen',
          icon: Minimize2,
          label: tr(lang, 'hud.exitFullscreen'),
          shortcut: 'F11',
          onClick: onToggleFullscreen,
        }
      : {
          key: 'exit',
          icon: Minimize2,
          label: pick(lang, '退出沉浸', 'Exit Immersion'),
          shortcut: IMMERSION_SHORTCUT_LABEL,
          onClick: onToggleImmersion,
        },
  ].filter((item) => item.onClick);
  const renderImmersionDock = (positionClass: string): React.ReactElement | null =>
    showImmersionDock && immersionDockItems.length > 0 ? (
      <div
        data-testid="immersion-dock"
        role="toolbar"
        aria-label={pick(lang, '沉浸模式快捷栏', 'Immersion quick dock')}
        className={`pointer-events-auto absolute z-[35] flex items-center gap-0.5 rounded-full border border-white/16 bg-[#0B1118]/78 p-1 text-[11px] font-semibold text-slate-200 shadow-xl backdrop-blur-md ${positionClass}`}
      >
        {immersionDockItems.map(({ key, icon: Icon, label, shortcut, onClick }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 whitespace-nowrap transition-colors hover:bg-white/12 hover:text-white"
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
            {shortcut && (
              <kbd className="font-mono-num rounded border border-white/18 bg-white/8 px-1 py-px text-[9.5px] font-medium text-slate-300">
                {shortcut}
              </kbd>
            )}
          </button>
        ))}
      </div>
    ) : null;

  const preStartQuickBar =
    !isTunerTrial && !isComprehensivePending && !isPlaylistPending ? (
      <div className="pointer-events-auto mt-4 flex flex-wrap items-center justify-center gap-1.5 [@media(max-height:860px)]:mt-2.5">
        {scenario.targetShape === 'sphere' && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/16 bg-[#0B1118]/74 px-3 py-1.5 text-[11px] shadow-lg backdrop-blur-md">
            <span className="font-semibold text-slate-200">{tr(lang, 'hud.ballSize')}</span>
            <span
              className="font-mono-num rounded bg-teal-500/18 px-1.5 py-0.5 text-[10px] font-bold leading-none text-teal-200"
              title={pick(lang, '按当前平均距离与倍率计算的实时球体角直径', 'Live sphere angular diameter at current average distance and scale')}
            >
              {sphereAngDeg.toFixed(2)}°
            </span>
            <span className="h-3 w-[1px] bg-white/14" />
            <div className="flex items-center gap-1">
              {SPHERE_SIZE_PRESETS.map((preset) => {
                const isPresetActive = Math.abs(quickTweak.sizeMultiplier - preset) < 0.005;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={!onUpdateQuickTweak}
                    onClick={() => onUpdateQuickTweak?.({ sizeMultiplier: preset })}
                    className="font-mono-num cursor-pointer rounded-full border px-1.5 py-0.5 text-[10px] font-bold leading-none transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                    style={
                      isPresetActive
                        ? {
                            backgroundColor: 'rgba(0, 185, 170, 0.28)',
                            borderColor: 'rgba(45, 212, 191, 0.85)',
                            color: '#CCFBF1',
                          }
                        : {
                            backgroundColor: 'rgba(255, 255, 255, 0.06)',
                            borderColor: 'rgba(255, 255, 255, 0.14)',
                            color: '#CBD5E1',
                          }
                    }
                  >
                    {preset}×
                  </button>
                );
              })}
            </div>
            <input
              type="range"
              aria-label={pick(lang, '球大小倍率', 'Ball size multiplier')}
              disabled={!onUpdateQuickTweak}
              min={0.4}
              max={2.2}
              step={0.05}
              value={quickTweak.sizeMultiplier}
              onChange={(e) =>
                onUpdateQuickTweak?.({ sizeMultiplier: Number(e.target.value) })
              }
              style={{ width: 74 }}
              className="ms-slider shrink-0 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <span
              className="font-mono-num min-w-[36px] text-right text-[10.5px] font-bold"
              style={{
                color:
                  Math.abs(quickTweak.sizeMultiplier - 1) > 0.001 ? '#FF808B' : '#F1F5F9',
              }}
            >
              {quickTweak.sizeMultiplier.toFixed(2)}×
            </span>
          </div>
        )}

        <button
          type="button"
          disabled={scenario.requireCounterStrafe || !onUpdateQuickTweak}
          onClick={() => {
            if (!scenario.requireCounterStrafe) {
              onUpdateQuickTweak?.({
                forceCounterStrafe: !quickTweak.forceCounterStrafe,
              });
            }
          }}
          title={
            scenario.requireCounterStrafe
              ? pick(lang, '该项目原生已开启急停模式', 'Counter-strafe is built into this drill')
              : pick(lang, '开局前快速切换 WASD 移动与急停扩散', 'Toggle WASD movement and counter-strafe spread before starting')
          }
          className="inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold shadow-lg backdrop-blur-md transition-colors disabled:cursor-default"
          style={
            isCounterStrafeEnabled
              ? {
                  backgroundColor: 'rgba(0, 185, 170, 0.22)',
                  borderColor: 'rgba(45, 212, 191, 0.72)',
                  color: '#CCFBF1',
                }
              : {
                  backgroundColor: 'rgba(11, 17, 24, 0.74)',
                  borderColor: 'rgba(255, 255, 255, 0.16)',
                  color: '#CBD5E1',
                }
          }
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{
              backgroundColor: isCounterStrafeEnabled ? '#2DD4BF' : '#64748B',
              boxShadow: isCounterStrafeEnabled
                ? '0 0 6px rgba(45, 212, 191, 0.85)'
                : 'none',
            }}
          />
          <span>
            {isCounterStrafeEnabled ? tr(lang, 'hud.strafeOn') : tr(lang, 'hud.strafeOff')}
          </span>
          {scenario.requireCounterStrafe && (
            <span className="text-[9.5px] font-medium text-teal-200/75">{pick(lang, '原生', 'Built-in')}</span>
          )}
        </button>

        {scenario.scoringMode !== 'schulte' && (
          <button
            type="button"
            disabled={!onUpdateQuickTweak}
            onClick={() => onUpdateQuickTweak?.({ adaptiveSize: !isAdaptiveSizeActive })}
            title={tr(lang, 'right.adaptiveSizeSub')}
            className="inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold shadow-lg backdrop-blur-md transition-colors disabled:cursor-default"
            style={
              isAdaptiveSizeActive
                ? {
                    backgroundColor: 'rgba(0, 185, 170, 0.22)',
                    borderColor: 'rgba(45, 212, 191, 0.72)',
                    color: '#CCFBF1',
                  }
                : {
                    backgroundColor: 'rgba(11, 17, 24, 0.74)',
                    borderColor: 'rgba(255, 255, 255, 0.16)',
                    color: '#CBD5E1',
                  }
            }
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: isAdaptiveSizeActive ? '#2DD4BF' : '#64748B',
                boxShadow: isAdaptiveSizeActive ? '0 0 6px rgba(45, 212, 191, 0.85)' : 'none',
              }}
            />
            <span>{pick(lang, '自适应大小', 'Adaptive Size')}</span>
          </button>
        )}

        {isSniperDrill && (
          <div
            role="group"
            aria-label={pick(lang, '狙击开镜方式', 'Sniper scope mode')}
            className="inline-flex h-[30px] items-center gap-0.5 rounded-full border border-white/16 bg-[#0B1118]/78 p-0.5 text-[11px] shadow-lg backdrop-blur-md"
          >
            <button
              type="button"
              disabled={!onChangeAdsMode}
              onClick={() => onChangeAdsMode?.('hold')}
              title={pick(
                lang,
                '按住右键开镜，松开右键立即关镜归位',
                'Hold RMB to scope; release RMB to unscope immediately',
              )}
              className="inline-flex h-[24px] cursor-pointer items-center gap-1 rounded-full px-2.5 text-[10.5px] font-semibold transition-colors disabled:cursor-default"
              style={
                primaryScopeMode === 'hold'
                  ? {
                      backgroundColor: 'rgba(0, 185, 170, 0.28)',
                      color: '#CCFBF1',
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: '#94A3B8',
                    }
              }
            >
              <span>{pick(lang, '长按开镜', 'Hold Scope')}</span>
            </button>
            <button
              type="button"
              disabled={!onChangeAdsMode}
              onClick={() => onChangeAdsMode?.('toggle')}
              title={pick(
                lang,
                '单击右键开镜，再次单击右键立即关镜（不卡二段镜）',
                'Click RMB once to open scope; click RMB again to close immediately',
              )}
              className="inline-flex h-[24px] cursor-pointer items-center gap-1 rounded-full px-2.5 text-[10.5px] font-semibold transition-colors disabled:cursor-default"
              style={
                primaryScopeMode === 'toggle'
                  ? {
                      backgroundColor: 'rgba(0, 185, 170, 0.28)',
                      color: '#CCFBF1',
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: '#94A3B8',
                    }
              }
            >
              <span>{pick(lang, '单击开/关镜', 'Click Toggle')}</span>
            </button>
          </div>
        )}

        <div className="inline-flex h-[30px] items-center gap-1 rounded-full border border-white/16 bg-[#0B1118]/74 px-2.5 text-[11px] shadow-lg backdrop-blur-md">
          <button
            type="button"
            disabled={!onUpdateQuickTweak}
            onClick={() =>
              onUpdateQuickTweak?.({
                seedCode: activeSeed ? undefined : dailySeed,
              })
            }
            title={
              activeSeed
                ? pick(lang, '点击关闭同种子挑战并恢复随机序列', 'Click to clear seed and return to random spawns')
                : pick(lang, `一键开启今日全球同种子挑战 (${dailySeed})`, `Enable today's deterministic daily challenge (${dailySeed})`)
            }
            className="inline-flex cursor-pointer items-center gap-1.5 font-semibold transition-colors disabled:cursor-default"
            style={{ color: activeSeed ? '#FDA4AF' : '#CBD5E1' }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: activeSeed ? '#FF4655' : '#64748B',
                boxShadow: activeSeed ? '0 0 6px rgba(255, 70, 85, 0.85)' : 'none',
              }}
            />
            <span className="font-mono-num">
              {activeSeed
                ? isDailySeedActive
                  ? tr(lang, 'hud.dailySeed')
                  : tr(lang, 'hud.seedActive', { code: activeSeed })
                : tr(lang, 'hud.dailySeed')}
            </span>
          </button>
          {activeSeed && (
            <>
              <span className="mx-0.5 h-3 w-[1px] bg-white/14" />
              <button
                type="button"
                onClick={() => {
                  const url = buildSeedChallengeUrl(activeSeed, scenario.id);
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(url).catch(() => {});
                  }
                  setCopiedHudSeed(true);
                  window.setTimeout(() => setCopiedHudSeed(false), 1500);
                }}
                title={tr(lang, 'right.copySeed')}
                className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-semibold text-teal-200 hover:bg-white/10"
              >
                {copiedHudSeed ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              </button>
            </>
          )}
        </div>
      </div>
    ) : null;

  if (
    hud.phase === 'idle' &&
    !hud.scatterCloudVisible &&
    isPreaimCorridor &&
    (preaimTerrainPreview || isRecorderActive)
  ) {
    const previewRoute = getPreaimCatalogRoute(activePreaimRouteId);
    const handleExportOa6p = () => {
      const code = onExportCustomPreaimCode?.();
      if (!code) {
        setPreaimRecorderFeedback({
          ok: false,
          text: isEn
            ? 'Record at least 1 custom angle before exporting OA6P share code.'
            : '请先录制至少 1 个自定义架点再导出 OA6P 分享码',
        });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(code).catch(() => {});
      }
      setPreaimShareInput(code);
      setPreaimRecorderFeedback({
        ok: true,
        text: isEn ? 'Copied OA6P share code to clipboard!' : '已复制 OA6P 自定义预瞄分享码！',
      });
    };

    const handleImportOa6p = () => {
      if (!onImportCustomPreaimCode) return;
      const trimmed = preaimShareInput.trim();
      if (!trimmed) {
        setPreaimRecorderFeedback({
          ok: false,
          text: isEn ? 'Paste an OA6P-... code first.' : '请先粘贴 OA6P-... 分享码',
        });
        return;
      }
      const res = onImportCustomPreaimCode(trimmed);
      if (res.ok) {
        setPreaimShareOpen(false);
        setPreaimRecorderFeedback({
          ok: true,
          text: isEn ? 'Imported custom Pre-Aim angles!' : '已成功导入自定义预瞄架点！',
        });
      } else {
        const hasCjk = res.error ? /[\u4e00-\u9fff]/.test(res.error) : false;
        setPreaimRecorderFeedback({
          ok: false,
          text:
            isEn && (!res.error || hasCjk)
              ? 'Invalid OA6P custom Pre-Aim share code.'
              : (res.error ?? '导入失败'),
        });
      }
    };

    return (
      <div ref={rootRef} className="pointer-events-none absolute inset-0">
        {renderImmersionDock('left-4 top-4')}
        <div className="absolute right-4 top-4">
          <PreaimMinimap
            route={activePreaimRoute}
            loadFailed={preaimSectorFailed}
            lang={lang}
            teachingMode={activePreaimTeaching}
            state={minimapPreaimState}
            actualHfovDeg={hud.actualHfovDeg}
            onSelectCheckpoint={
              onSelectPreaimCheckpoint ? (idx) => onSelectPreaimCheckpoint(idx) : undefined
            }
          />
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-3 pb-3">
          {preaimRecorderFeedback && (
            <div
              className="pointer-events-auto rounded-full border px-3.5 py-1 text-xs font-semibold shadow-lg backdrop-blur-md"
              style={
                preaimRecorderFeedback.ok
                  ? {
                      backgroundColor: 'rgba(0, 185, 170, 0.25)',
                      borderColor: 'rgba(45, 212, 191, 0.75)',
                      color: '#CCFBF1',
                    }
                  : {
                      backgroundColor: 'rgba(255, 70, 85, 0.26)',
                      borderColor: 'rgba(255, 70, 85, 0.78)',
                      color: '#FFE4E6',
                    }
              }
            >
              {preaimRecorderFeedback.text}
            </div>
          )}

          {preaimShareOpen && (
            <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-white/18 bg-[#0B1118]/92 px-3 py-2 text-xs text-white shadow-xl backdrop-blur-md">
              <input
                type="text"
                value={preaimShareInput}
                onChange={(e) => setPreaimShareInput(e.target.value)}
                placeholder="OA6P-..."
                className="font-mono-num h-7 w-56 rounded-lg border border-white/20 bg-black/40 px-2.5 text-xs text-white outline-none focus:border-teal-400"
              />
              <button
                type="button"
                disabled={!onImportCustomPreaimCode}
                onClick={handleImportOa6p}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-teal-500/28 px-2.5 text-xs font-bold text-teal-100 hover:bg-teal-500/40 disabled:opacity-50"
              >
                <Upload className="h-3 w-3" />
                <span>{isEn ? 'Apply Code' : '应用分享码'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreaimShareOpen(false)}
                className="cursor-pointer rounded p-1 text-slate-400 hover:text-white"
                aria-label={isEn ? 'Close import bar' : '关闭导入栏'}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Custom Angle Recorder & Terrain Preview Toolbar */}
          <div
            data-testid="preaim-recorder-toolbar"
            className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 self-center rounded-xl border border-white/15 bg-[#0B1118]/88 px-3.5 py-2 text-xs text-white shadow-xl backdrop-blur-md"
          >
            <span className="font-bold text-slate-100">
              {isEn ? previewRoute.nameEn : previewRoute.nameZh}
            </span>

            <span className="h-4 w-[1px] bg-white/15" />

            {/* Free-Roam Recorder Toggle */}
            <button
              type="button"
              onClick={() => onTogglePreaimRecorder?.()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors"
              style={
                isRecorderActive
                  ? {
                      backgroundColor: 'rgba(0, 185, 170, 0.28)',
                      borderColor: 'rgba(45, 212, 191, 0.85)',
                      color: '#CCFBF1',
                    }
                  : {
                      backgroundColor: 'rgba(255, 255, 255, 0.07)',
                      borderColor: 'rgba(255, 255, 255, 0.16)',
                      color: '#E2E8F0',
                    }
              }
            >
              <MapPin className="h-3 w-3" />
              <span>
                {isRecorderActive
                  ? isEn
                    ? 'Recorder ON (WASD)'
                    : '漫游布点中 (WASD)'
                  : isEn
                    ? 'Custom Angles'
                    : '自由布点'}
              </span>
            </button>

            {/* 3-Step Recorder Controls: [B] Bot -> [N] Cover -> [M] Peek */}
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] p-1">
              <button
                type="button"
                data-testid="preaim-record-bot-btn"
                disabled={!onRecordPreaimStep}
                onClick={() => onRecordPreaimStep?.('bot')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:cursor-default disabled:opacity-55"
                style={
                  recorderDraft?.botPos
                    ? {
                        backgroundColor: 'rgba(45, 212, 191, 0.24)',
                        borderColor: 'rgba(45, 212, 191, 0.8)',
                        color: '#CCFBF1',
                      }
                    : {
                        backgroundColor: 'transparent',
                        borderColor: 'rgba(255, 255, 255, 0.12)',
                        color: '#E2E8F0',
                      }
                }
              >
                <span>{isEn ? '[B] Place Bot' : '[B] 放靶'}</span>
                {recorderDraft?.botPos && <Check className="h-3 w-3 text-teal-300" />}
              </button>

              <button
                type="button"
                data-testid="preaim-record-safe-btn"
                disabled={!onRecordPreaimStep}
                onClick={() => onRecordPreaimStep?.('safe')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:cursor-default disabled:opacity-55"
                style={
                  recorderDraft?.safePos
                    ? {
                        backgroundColor: 'rgba(45, 212, 191, 0.24)',
                        borderColor: 'rgba(45, 212, 191, 0.8)',
                        color: '#CCFBF1',
                      }
                    : {
                        backgroundColor: 'transparent',
                        borderColor: 'rgba(255, 255, 255, 0.12)',
                        color: '#E2E8F0',
                      }
                }
              >
                <span>{isEn ? '[N] Set Cover' : '[N] 记掩体'}</span>
                {recorderDraft?.safePos && <Check className="h-3 w-3 text-teal-300" />}
              </button>

              <button
                type="button"
                data-testid="preaim-record-peek-btn"
                disabled={!onRecordPreaimStep}
                onClick={() => onRecordPreaimStep?.('peek')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-400/55 bg-rose-500/22 px-2 py-0.5 text-[11px] font-bold text-rose-100 transition-colors hover:bg-rose-500/34 disabled:cursor-default disabled:opacity-55"
              >
                <Crosshair className="h-3 w-3" />
                <span>{isEn ? '[M] Set Peek' : '[M] 记拉枪点'}</span>
              </button>
            </div>

            {customAngleCount > 0 && (
              <span className="font-mono-num rounded-full border border-teal-400/45 bg-teal-500/18 px-2 py-0.5 text-[10.5px] font-bold text-teal-200">
                {isEn ? `${customAngleCount} Custom` : `已录 ${customAngleCount} 点`}
              </span>
            )}

            {/* OA6P Share Code Export / Import / Clear */}
            {(onExportCustomPreaimCode || onImportCustomPreaimCode || onClearCustomPreaim) && (
              <div className="inline-flex items-center gap-1">
                {onExportCustomPreaimCode && (
                  <button
                    type="button"
                    onClick={handleExportOa6p}
                    title={isEn ? 'Copy OA6P share code' : '导出并复制 OA6P 分享码'}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/16 bg-white/[0.06] px-2 py-1 text-[10.5px] font-semibold text-slate-200 hover:bg-white/14"
                  >
                    <Download className="h-3 w-3" />
                    <span>{isEn ? 'Export OA6P' : '导出码'}</span>
                  </button>
                )}
                {onImportCustomPreaimCode && (
                  <button
                    type="button"
                    onClick={() => setPreaimShareOpen((v) => !v)}
                    title={isEn ? 'Import OA6P share code' : '导入 OA6P 分享码'}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/16 bg-white/[0.06] px-2 py-1 text-[10.5px] font-semibold text-slate-200 hover:bg-white/14"
                  >
                    <Upload className="h-3 w-3" />
                    <span>{isEn ? 'Import OA6P' : '导入码'}</span>
                  </button>
                )}
                {onClearCustomPreaim && customAngleCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onClearCustomPreaim()}
                    title={isEn ? 'Clear custom angles' : '清空自定义布点并恢复官方点位'}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/16 px-2 py-1 text-[10.5px] font-semibold text-rose-200 hover:bg-rose-500/26"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{isEn ? 'Clear' : '清空'}</span>
                  </button>
                )}
              </div>
            )}

            <span className="h-4 w-[1px] bg-white/15" />

            <button
              type="button"
              data-testid="preaim-exit-preview-btn"
              onClick={() => {
                if (isRecorderActive) onTogglePreaimRecorder?.();
                setPreaimTerrainPreview(false);
              }}
              className="cursor-pointer rounded-lg border border-white/18 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-white/14"
            >
              {isEn ? 'Exit Preview' : '退出预览'}
            </button>
            {renderStartCta(
              isEn ? 'Start' : '开始训练',
              isComprehensivePending || isPlaylistPending ? handleContinueSession : onStartSingle,
              'inline-flex items-center gap-1.5 px-3.5 py-1 text-xs',
              isComprehensivePending || isPlaylistPending,
            )}
          </div>
        </div>
      </div>
    );
  }

  // The Pre-Aim ready card also carries the map, route, and mode controls, so its copy stays compact.
  // Below 860px of window height (1280x800 laptops) it gives up the description and the key legend,
  // so that every button still fits without scrolling.
  const sessionTitleClass = isPreaimCorridor
    ? 'mt-1 text-xl font-extrabold tracking-tight text-white sm:text-2xl'
    : 'mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-[34px]';
  const sessionDescriptionClass = isPreaimCorridor
    ? 'mt-1 max-w-xl text-xs leading-snug text-slate-300 [@media(max-height:860px)]:hidden'
    : 'mt-2.5 max-w-md text-xs leading-relaxed text-slate-300 sm:text-[13px]';
  // Start stays pinned to the card's lower edge while the rest scrolls on short viewports.
  const ctaRowClass = `pointer-events-auto flex flex-wrap items-center justify-center gap-3 ${
    isPreaimCorridor ? 'sticky bottom-0 z-10 mt-2 w-full rounded-xl bg-[#0B1118] py-2 [@media(max-height:860px)]:mt-1 [@media(max-height:860px)]:py-1' : 'mt-5'
  }`;

  const preaimToolButtons = (
    <>
      <button
        type="button"
        data-testid="preaim-terrain-preview-btn"
        onClick={() => setPreaimTerrainPreview(true)}
        className="pointer-events-auto cursor-pointer rounded-lg border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 [@media(max-height:860px)]:px-3 [@media(max-height:860px)]:text-xs"
      >
        {isEn ? 'Terrain Preview' : '预览地形'}
      </button>
      <button
        type="button"
        data-testid="preaim-custom-recorder-btn"
        onClick={() => {
          setPreaimTerrainPreview(true);
          if (!isRecorderActive) onTogglePreaimRecorder?.();
        }}
        className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-400/45 bg-teal-500/16 px-3.5 py-2 text-xs font-bold text-teal-100 transition-colors hover:bg-teal-500/26"
      >
        <MapPin className="h-3.5 w-3.5" />
        <span>{isEn ? 'Custom Angles' : '自由布点'}</span>
        {customAngleCount > 0 && (
          <span className="font-mono-num rounded-full bg-teal-400/25 px-1.5 py-0.5 text-[10px]">
            {customAngleCount}
          </span>
        )}
      </button>
    </>
  );
  const secondaryCtaSize = isPreaimCorridor
    ? 'h-11 px-4 [@media(max-height:860px)]:h-[34px] [@media(max-height:860px)]:px-3'
    : 'h-11 px-4';
  const secondaryCtas = (
    <>
      <button
        type="button"
        onClick={onStartComprehensive}
        className={`flex ${secondaryCtaSize} pointer-events-auto cursor-pointer items-center gap-1.5 rounded-[10px] border border-white/20 bg-white/8 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-colors hover:border-white/35 hover:bg-white/14`}
      >
        <span>{tr(lang, 'hud.startComp')}</span>
      </button>
      {(hud.scatterPointCount ?? 0) > 0 && onToggle3dScatter && (
        <button
          type="button"
          onClick={onToggle3dScatter}
          className={`flex ${secondaryCtaSize} pointer-events-auto cursor-pointer items-center gap-1.5 rounded-[10px] border border-teal-400/50 bg-teal-500/16 text-xs font-semibold text-teal-100 backdrop-blur-xs transition-colors hover:bg-teal-500/26`}
        >
          <Target className="h-3.5 w-3.5" />
          <span>
            {tr(lang, 'hud.inspect3dScatter')} ({hud.scatterPointCount})
          </span>
        </button>
      )}
    </>
  );
  const renderPreaimToolRow = (extra?: React.ReactNode): React.ReactNode =>
    isPreaimCorridor && (
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        {preaimToolButtons}
        {extra}
      </div>
    );

  return (
    <div
      ref={rootRef}
      className="@container pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Crosshair Overlay: full opacity in active/countdown, faint preview in idle */}
      {(hud.phase === 'running' || hud.phase === 'countdown') && (
        <CrosshairOverlay
          profile={crosshairProfile}
          sniper={settings.crosshair.sniper}
          isScoped={hud.isScoped}
          isSniper={isSniper}
          moveErrorNorm={hud.moveErrorNorm}
          fireErrorNorm={hud.fireErrorNorm}
          hitMarkerKind={settings.training.showHitFeedback ? hud.hitMarker.kind : 'none'}
          hitMarkerSeq={settings.training.showHitFeedback ? hud.hitMarker.seq : 0}
          previewScale={crosshairScale}
        />
      )}
      {hud.phase === 'idle' && (
        <div className="pointer-events-none absolute inset-0 opacity-35">
          <CrosshairOverlay
            profile={settings.crosshair.primary}
            sniper={settings.crosshair.sniper}
            previewScale={crosshairScale}
          />
        </div>
      )}

      {/* Flashbang directional warning edge glow */}
      {warningDir !== null && hud.phase === 'running' && (
        <div className="pointer-events-none absolute inset-0 z-20">
          {warningDir === 'left' && (
            <div
              className="absolute inset-y-0 left-0 w-36 animate-pulse"
              style={{
                background: `linear-gradient(90deg, ${warningGlowStrong} 0%, ${warningGlowMid} 45%, transparent 100%)`,
              }}
            />
          )}
          {warningDir === 'right' && (
            <div
              className="absolute inset-y-0 right-0 w-36 animate-pulse"
              style={{
                background: `linear-gradient(270deg, ${warningGlowStrong} 0%, ${warningGlowMid} 45%, transparent 100%)`,
              }}
            />
          )}
          {warningDir === 'center' && (
            <div
              className="absolute inset-x-0 top-0 h-36 animate-pulse"
              style={{
                background: `linear-gradient(180deg, ${warningGlowStrong} 0%, ${warningGlowMid} 52%, transparent 100%)`,
              }}
            />
          )}
          <div className="absolute left-1/2 top-24 -translate-x-1/2">
            <div
              className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-bold tracking-wide text-white shadow-lg"
              style={{
                ...tintedLiveSurface(warningPillBg),
                borderColor: warningPillBorder,
                boxShadow: `0 4px 18px ${warningPillGlow}`,
              }}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: warningHex,
                  boxShadow: `0 0 8px ${warningHex}`,
                }}
              />
              <span>{warningText}</span>
            </div>
          </div>
        </div>
      )}

      {/* Flashbang blind curtain (agent tint supported; eye-safe dark flash preserved) */}
      {blindAlpha > 0.005 && (
        <div
          className="pointer-events-none absolute inset-0 z-30"
          style={{
            backgroundColor: blindCurtainColor,
            opacity: blindAlpha,
          }}
        />
      )}

      {/* Flashbang feedback toast (e.g. dodged) */}
      {flashFeedback && (
        <div className="pointer-events-none absolute left-1/2 top-28 z-40 -translate-x-1/2">
          <div
            className="rounded-full border px-3.5 py-1 text-xs font-bold tracking-wide shadow-lg"
            style={
              flashFeedbackSuccess
                ? {
                    ...tintedLiveSurface('rgba(0, 185, 170, 0.24)'),
                    borderColor: 'rgba(45, 212, 191, 0.8)',
                    color: '#CCFBF1',
                  }
                : {
                    ...tintedLiveSurface('rgba(255, 70, 85, 0.24)'),
                    borderColor: 'rgba(255, 70, 85, 0.75)',
                    color: '#FFE4E6',
                  }
            }
          >
            {flashFeedback}
          </div>
        </div>
      )}

      {/* v6.0 Counter-Fire Red Screen-Edge Vignette & Toast */}
      {isPreaimCorridor &&
        hud.phase === 'running' &&
        (counterFirePulse || (preaimState?.maxThreatRatio ?? 0) >= 0.78) && (
          <div
            className="pointer-events-none absolute inset-0 z-[22] transition-opacity duration-150"
            style={{
              boxShadow: counterFirePulse
                ? 'inset 0 0 88px rgba(255, 46, 76, 0.65)'
                : 'inset 0 0 46px rgba(255, 70, 85, 0.28)',
            }}
          />
        )}

      {isPreaimCorridor &&
        hud.phase === 'running' &&
        (preaimState?.counterFireCount ?? 0) > 0 && (
          <div
            data-testid="preaim-counter-fire-toast"
            className="pointer-events-none absolute left-1/2 top-28 z-[35] -translate-x-1/2"
          >
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border border-rose-400/80 bg-[#1B0910]/94 px-3.5 py-1 text-xs font-extrabold tracking-wide text-rose-100 shadow-lg ${
                counterFirePulse ? 'animate-pulse' : ''
              }`}
              style={{ boxShadow: '0 0 18px rgba(255, 70, 85, 0.45)' }}
            >
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              <span>
                {(() => {
                  const rawCallout = preaimState?.counterFireCallout?.trim() || '';
                  const safeCallout =
                    rawCallout && !(isEn && /[\u4e00-\u9fff]/.test(rawCallout))
                      ? ` · ${rawCallout}`
                      : '';
                  return isEn
                    ? `COUNTER-FIRED ×${preaimState?.counterFireCount}${safeCallout}`
                    : `暴露被反击 ×${preaimState?.counterFireCount}${safeCallout}`;
                })()}
              </span>
            </div>
          </div>
        )}

      {/* v6.0 Rising Counter-Fire Threat Exposure Progress Bar */}
      {isPreaimCorridor &&
        hud.phase === 'running' &&
        (preaimState?.maxThreatRatio ?? 0) > 0.08 && (
          <div
            data-testid="preaim-threat-meter"
            className="pointer-events-none absolute left-1/2 top-1/2 z-[29] flex -translate-x-1/2 flex-col items-center gap-1"
            style={{ marginTop: isCounterStrafeEnabled ? '54px' : '36px' }}
          >
            <div className="relative h-[5px] w-28 overflow-hidden rounded-full border border-white/20 bg-[#0A0F15]/82">
              <div
                className="h-full rounded-full transition-[width,background-color] duration-75"
                style={{
                  width: `${Math.round(clamp((preaimState?.maxThreatRatio ?? 0) * 100, 8, 100))}%`,
                  backgroundColor:
                    (preaimState?.maxThreatRatio ?? 0) >= 0.72 ? '#FF4655' : '#F59E0B',
                  boxShadow:
                    (preaimState?.maxThreatRatio ?? 0) >= 0.72
                      ? '0 0 10px rgba(255, 70, 85, 0.9)'
                      : 'none',
                }}
              />
            </div>
            <span className="font-mono-num inline-flex items-center gap-1 text-[9.5px] font-bold tracking-wider text-rose-200/95">
              <Flame className="h-2.5 w-2.5 text-rose-400" />
              <span>
                {isEn
                  ? `THREAT ${Math.round(clamp((preaimState?.maxThreatRatio ?? 0) * 100, 0, 100))}%`
                  : `反制预警 ${Math.round(clamp((preaimState?.maxThreatRatio ?? 0) * 100, 0, 100))}%`}
              </span>
            </span>
          </div>
        )}

      {/* Top HUD bar */}
      <div className={`absolute inset-x-4 top-4 z-30 items-start justify-between gap-3 ${showRunningPreaimBar ? 'grid grid-cols-2 @min-[48rem]:grid-cols-[1fr_minmax(0,calc(100%-26rem))_1fr]' : 'flex'}`}>
        {/* Top-left: TIME REMAINING + metronome pulse + FPS / RAW INPUT */}
        <div
          className={`flex items-start gap-2 ${
            // The Pre-Aim ready card starts right below the clock, so the FPS badge sits beside it.
            isPreaimCorridor && hud.phase === 'idle' ? '' : 'flex-col'
          }`}
        >
          <div className="flex items-start gap-2">
            <div
              className={`relative min-w-[144px] overflow-hidden rounded-lg border border-white/8 px-3.5 py-2.5 ${hudSurface}`}
              style={{ borderTop: '2px solid var(--hud-accent)' }}
            >
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                TIME REMAINING
              </div>
              <div className="font-mono-num mt-0.5 text-[28px] font-bold leading-none tracking-tight text-white/92">
                {displayClock}
              </div>
              {/* Teal bottom hairline with live progress */}
              <div className="mt-2 h-[2px] w-full bg-white/10">
                <div
                  className="h-full transition-[width] duration-150 ease-linear"
                  style={{
                    width: `${timeProgress * 100}%`,
                    backgroundColor: 'var(--accent-teal)',
                  }}
                />
              </div>
            </div>

            {showMetronomePulse && (
              <div
                className={`flex items-center gap-1.5 rounded-lg border border-teal-400/25 px-2.5 py-1.5 ${LIVE_SURFACE}`}
                title={pick(
                  lang,
                  `节拍器已开启 · ${metronomeBpm} BPM`,
                  `Metronome active · ${metronomeBpm} BPM`,
                )}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: '#2DD4BF',
                    opacity: metronomeLit ? 1 : 0.3,
                    transform: metronomeLit ? 'scale(1.28)' : 'scale(0.92)',
                    boxShadow: metronomeLit ? '0 0 8px rgba(45, 212, 191, 0.72)' : 'none',
                    transition:
                      'opacity 150ms ease-out, transform 150ms ease-out, box-shadow 150ms ease-out',
                  }}
                />
                <span className="font-mono-num text-[10px] font-semibold tracking-wider text-teal-200/90">
                  {metronomeBpm} BPM
                </span>
              </div>
            )}
          </div>

          {settings.display.showPerfHud && (
            <div
              className={`flex max-w-[360px] flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-white/8 px-3 py-1.5 ${hudSurface}`}
            >
              <div className="font-mono-num flex items-baseline gap-1.5 text-[11px]">
                <span className="text-[9.5px] font-semibold tracking-wider text-slate-400">
                  FPS
                </span>
                <span className="font-bold text-slate-100">
                  {hud.fps > 0 ? Math.round(hud.fps) : '—'}
                </span>
                {hud.frameTimeMs > 0 && (
                  <span className="text-[10px] text-slate-400">
                    / {hud.frameTimeMs.toFixed(1)}ms
                  </span>
                )}
              </div>
              <span className="h-3 w-[1px] bg-white/12" />
              <div
                className="flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider"
                title={
                  isRawInputFallback
                    ? pick(
                        lang,
                        '浏览器未授予 unadjustedMovement 原始鼠标输入，当前回退至系统指针通道',
                        'Browser did not grant unadjustedMovement raw input; falling back to standard pointer input',
                      )
                    : undefined
                }
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      hud.rawInputActive && !isRawInputFallback ? '#2DD4BF' : '#F59E0B',
                  }}
                />
                <span
                  style={{
                    color: hud.rawInputActive && !isRawInputFallback ? '#99F6E4' : '#FDE68A',
                  }}
                >
                  {isRawInputFallback
                    ? pick(lang, 'BROWSER (原始输入未生效)', 'BROWSER (Raw Input Inactive)')
                    : hud.rawInputActive
                      ? 'RAW INPUT'
                      : 'BROWSER'}
                </span>
              </div>
              {isBelowTargetHz && (
                <span
                  className="rounded border border-amber-400/40 bg-amber-500/18 px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-amber-200"
                  title={pick(
                    lang,
                    `当前帧率低于目标刷新率 ${monitorHz}Hz 的 72%，可在设置中调低渲染倍率`,
                    `Frame rate is below 72% of target ${monitorHz}Hz; consider lowering render scale in Settings`,
                  )}
                >
                  {pick(
                    lang,
                    `低于 ${monitorHz}Hz · 可降渲染倍率`,
                    `Below ${monitorHz}Hz · Lower Render Scale`,
                  )}
                </span>
              )}
            </div>
          )}

          {hud.seedCode && isLive && (
            <div
              className={`font-mono-num inline-flex items-center gap-1.5 rounded-md border border-rose-400/35 px-2.5 py-1 text-[10px] font-bold tracking-wider text-rose-200 ${LIVE_SURFACE}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#FF4655]" />
              <span>{tr(lang, 'hud.seedActive', { code: hud.seedCode })}</span>
            </div>
          )}
        </div>

        {/* Top-center: Active session banner, Pre-Aim tactical route bar, Pointer Lock recovery & Decisionshot cue */}
        {(sessionBannerText ||
          showRunningPreaimBar ||
          showPointerLockRecovery ||
          showDecisionCue) && (
          <div className={`pointer-events-none flex min-w-0 flex-col items-center gap-1.5 ${showRunningPreaimBar ? 'col-span-2 row-start-2 mx-auto max-w-full @min-[48rem]:col-span-1 @min-[48rem]:col-start-2 @min-[48rem]:row-start-1' : ''}`}>
            {sessionBannerText && (
              <div
                className={`pointer-events-auto flex max-w-[420px] items-center gap-2 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg ${hudSurface}`}
              >
                <span
                  className="h-2 w-2 shrink-0 animate-pulse rounded-full"
                  style={{ backgroundColor: isTunerTrial ? '#2DD4BF' : 'var(--hud-accent)' }}
                />
                <span className="truncate">{sessionBannerText}</span>
                <button
                  type="button"
                  onClick={onCancelSession}
                  aria-label={isEn ? 'Exit active session' : '退出当前流程'}
                  title={isEn ? 'Exit active session' : '退出当前流程'}
                  className="ml-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-200 transition-colors hover:bg-white/20 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {showRunningPreaimBar && (
              <PreaimRouteBar
                lang={lang}
                routeId={activePreaimRouteId}
                onSelectRoute={(nextId) => onSelectPreaimRoute?.(nextId)}
                teachingMode={activePreaimTeaching}
                onToggleTeachingMode={(nextMode) => onTogglePreaimTeaching?.(nextMode)}
                spawnMode={activePreaimSpawnMode}
                onToggleSpawnMode={onTogglePreaimSpawnMode}
                threatLevel={activePreaimThreatLevel}
                onChangePreaimThreatLevel={onChangePreaimThreatLevel}
                checkpointIndex={preaimState?.checkpointIndex ?? null}
                focusAngleIds={preaimState?.focusAngleIds ?? null}
                customAngleCount={customAngleCount}
                customPreaimAngles={customPreaimAngles}
                onSelectPreaimCheckpoint={onSelectPreaimCheckpoint}
                onClearPreaimFocus={onClearPreaimFocus}
                activeAngleIds={preaimState?.activeAngleIds}
                totalAnglesOverride={preaimState?.totalAngles}
                currentAngleIndex={preaimState?.currentAngleIndex ?? 0}
                clearedCount={preaimState?.clearedCount}
                lastError={preaimState?.lastError ?? null}
                isOverPeek={Boolean(preaimState?.isOverPeek)}
                overPeekCount={preaimState?.overPeekCount ?? 2}
                interactive={false}
                compact
              />
            )}

            {showPointerLockRecovery && (
              <div
                className="pointer-events-none flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-wide shadow-md"
                style={
                  isPointerLockError
                    ? {
                        ...tintedLiveSurface('rgba(245, 158, 11, 0.2)'),
                        borderColor: 'rgba(251, 191, 36, 0.55)',
                        color: '#FEF3C7',
                      }
                    : {
                        backgroundColor: LIVE_SURFACE_RGBA,
                        borderColor: 'rgba(45, 212, 191, 0.45)',
                        color: '#CCFBF1',
                      }
                }
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
                  style={{
                    backgroundColor: isPointerLockError ? '#FBBF24' : '#2DD4BF',
                  }}
                />
                <span className="whitespace-nowrap">
                  {isPointerLockError
                    ? pick(
                        lang,
                        '鼠标锁定被浏览器拦截 · 点击靶场画面重试',
                        'Pointer lock blocked by browser · Click viewport to retry',
                      )
                    : pick(
                        lang,
                        '点击靶场画面锁定鼠标开始瞄准',
                        'Click the range viewport to lock mouse and start aiming',
                      )}
                </span>
              </div>
            )}

            {showDecisionCue && hud.decisionCueHex && (
              <div
                className={`pointer-events-none flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold tracking-wide text-white shadow-lg ${LIVE_SURFACE}`}
                style={{
                  borderColor:
                    hexToRgba(hud.decisionCueHex, 0.78) ?? hud.decisionCueHex,
                  boxShadow: `0 0 18px ${hexToRgba(hud.decisionCueHex, 0.34) ?? 'rgba(0, 212, 192, 0.3)'}`,
                }}
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/50"
                  style={{
                    backgroundColor: hud.decisionCueHex,
                    boxShadow: `0 0 10px ${hud.decisionCueHex}`,
                  }}
                />
                <span>{pick(lang, '击破同色目标', 'Shoot Matching Color')}</span>
              </div>
            )}
          </div>
        )}

        {/* Top-right: HITS / SHOTS + contextual metrics + fullscreen */}
        <div className={`flex flex-col items-end gap-2 ${showRunningPreaimBar ? 'col-start-2 row-start-1 @min-[48rem]:col-start-3' : ''}`}>
          <div
            className={`min-w-[152px] rounded-lg border border-white/8 px-3.5 py-2.5 text-right ${hudSurface}`}
            style={{ borderTop: '2px solid var(--hud-accent)' }}
          >
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              {scenario.scoringMode === 'tracking'
                ? 'TRACKING'
                : scenario.scoringMode === 'schulte'
                  ? 'PROGRESS'
                  : 'HITS / SHOTS'}
            </div>
            <div className="font-mono-num mt-0.5 text-[28px] font-bold leading-none tracking-tight text-white/92">
              {scenario.scoringMode === 'tracking'
                ? `${hud.trackingPct.toFixed(1)}%`
                : `${hud.hits}/${hud.shots}`}
            </div>
            <div className="font-mono-num mt-1.5 flex items-center justify-end gap-2 text-[10.5px] text-slate-300">
              {scenario.scoringMode === 'tracking' ? (
                <>
                  <span style={{ color: '#5EEAD4' }}>{isEn ? 'On-target' : '贴靶率'}</span>
                  <span className="text-white/25">·</span>
                  <span>
                    {isEn ? `${Math.round(hud.score)} pts` : `得分 ${Math.round(hud.score)}`}
                  </span>
                </>
              ) : scenario.scoringMode === 'schulte' ? (
                <>
                  <span style={{ color: '#5EEAD4' }}>
                    {isEn ? 'Next:' : '下一数字:'} {String(hud.schulteNext ?? 0).padStart(2, '0')}
                  </span>
                  <span className="text-white/25">·</span>
                  <span>{hud.accuracyPct.toFixed(0)}%</span>
                </>
              ) : (
                <>
                  <span style={{ color: '#5EEAD4' }}>{hud.accuracyPct.toFixed(0)}%</span>
                  <span className="text-white/25">·</span>
                  <span>{isEn ? `${Math.round(hud.score)} pts` : `${Math.round(hud.score)} 分`}</span>
                  {hud.streak >= 2 && (
                    <span
                      className="rounded px-1 py-0.5 text-[9.5px] font-bold leading-none"
                      style={{ backgroundColor: 'var(--accent-red)', color: 'var(--on-accent)' }}
                    >
                      ×{hud.streak}
                    </span>
                  )}
                </>
              )}
            </div>
            {(showPbGhostBadge && hud.pbTargetScore !== null) || hud.adaptiveScalePct != null ? (
              <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
                {hud.adaptiveScalePct != null && (
                  <span
                    className="font-mono-num inline-flex items-center rounded-full border border-teal-400/40 bg-teal-500/16 px-2 py-0.5 text-[10px] font-bold leading-none text-teal-200"
                    title={tr(lang, 'right.adaptiveSizeSub')}
                  >
                    {tr(lang, 'hud.adaptiveTag', { pct: hud.adaptiveScalePct })}
                  </span>
                )}
                {showPbGhostBadge && hud.pbTargetScore !== null && (
                  <span
                    className="font-mono-num inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none"
                    style={
                      isPbAhead
                        ? {
                            backgroundColor: 'rgba(45, 212, 191, 0.16)',
                            borderColor: 'rgba(45, 212, 191, 0.45)',
                            color: '#5EEAD4',
                          }
                        : {
                            backgroundColor: 'rgba(245, 158, 11, 0.16)',
                            borderColor: 'rgba(251, 191, 36, 0.45)',
                            color: '#FCD34D',
                          }
                    }
                    title={pick(
                      lang,
                      `对比历史最佳 ${Math.round(hud.pbTargetScore)} 分的实时进度差`,
                      `Live pace delta against Personal Best (${Math.round(hud.pbTargetScore)} pts)`,
                    )}
                  >
                    PB {isPbAhead ? '+' : ''}
                    {pbDeltaNormalized}
                  </span>
                )}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? tr(lang, 'hud.exitFullscreen') : tr(lang, 'hud.fullscreen')}
            title={isFullscreen ? tr(lang, 'hud.exitFullscreen') : tr(lang, 'hud.fullscreen')}
            className={`pointer-events-auto flex h-7 cursor-pointer items-center gap-1 rounded-md border border-white/12 px-2 text-[10.5px] font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white ${hudSurface}`}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3 w-3" />
                <span>{tr(lang, 'hud.exitFullscreen')}</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3" />
                <span>{tr(lang, 'hud.fullscreen')}</span>
              </>
            )}
          </button>
          {isPreaimCorridor && hud.phase !== 'finished' && (
            <PreaimMinimap
              route={activePreaimRoute}
              loadFailed={preaimSectorFailed}
              lang={lang}
              teachingMode={activePreaimTeaching}
              state={minimapPreaimState}
              actualHfovDeg={hud.actualHfovDeg}
              onSelectCheckpoint={
                hud.phase !== 'running' && onSelectPreaimCheckpoint
                  ? (idx) => onSelectPreaimCheckpoint(idx)
                  : undefined
              }
            />
          )}
        </div>
      </div>

      {/* Pre-Aim error toast (for custom non-corridor drills with measurePreaim enabled) */}
      {!isPreaimCorridor && hud.preaimLastErrorDeg != null && hud.phase === 'running' && (
        <div className="pointer-events-none absolute left-1/2 top-[60%] z-30 -translate-x-1/2">
          <div
            className={`font-mono-num rounded-full border px-3 py-1 text-[11px] font-bold ${LIVE_SURFACE}`}
            style={{
              borderColor:
                hud.preaimLastErrorDeg <= 2.0
                  ? 'rgba(45, 212, 191, 0.7)'
                  : hud.preaimLastErrorDeg <= 5.0
                    ? 'rgba(245, 158, 11, 0.7)'
                    : 'rgba(255, 70, 85, 0.75)',
              color:
                hud.preaimLastErrorDeg <= 2.0
                  ? '#5EEAD4'
                  : hud.preaimLastErrorDeg <= 5.0
                    ? '#FCD34D'
                    : '#FDA4AF',
            }}
          >
            {isEn ? 'Pre-Aim Error' : '预瞄误差'} {hud.preaimLastErrorDeg.toFixed(1)}°
          </div>
        </div>
      )}

      {/* 360° off-screen target radar chevrons */}
      {hud.phase === 'running' && hud.offscreenDir === 'left' && (
        <div className="pointer-events-none absolute left-4 top-1/2 z-[25] -translate-y-1/2">
          <div
            className={`animate-pulse rounded-full border border-[#FF4655]/75 px-3 py-1.5 text-xs font-bold tracking-wide text-[#FFE4E6] ${LIVE_SURFACE}`}
            style={{ boxShadow: '0 0 18px rgba(255, 70, 85, 0.38)' }}
          >
            {pick(lang, '◀ 左侧目标', '◀ Target Left')}
          </div>
        </div>
      )}
      {hud.phase === 'running' && hud.offscreenDir === 'right' && (
        <div className="pointer-events-none absolute right-4 top-1/2 z-[25] -translate-y-1/2">
          <div
            className={`animate-pulse rounded-full border border-[#FF4655]/75 px-3 py-1.5 text-xs font-bold tracking-wide text-[#FFE4E6] ${LIVE_SURFACE}`}
            style={{ boxShadow: '0 0 18px rgba(255, 70, 85, 0.38)' }}
          >
            {pick(lang, '右侧目标 ▶', 'Target Right ▶')}
          </div>
        </div>
      )}
      {hud.phase === 'running' && hud.offscreenDir === 'behind' && (
        <div
          className="pointer-events-none absolute left-1/2 z-[25] -translate-x-1/2"
          style={{ bottom: showCounterStrafeBar ? '104px' : '48px' }}
        >
          <div
            className={`animate-pulse whitespace-nowrap rounded-full border border-teal-400/75 px-3.5 py-1.5 text-xs font-bold tracking-wide text-teal-100 ${LIVE_SURFACE}`}
            style={{ boxShadow: '0 0 18px rgba(45, 212, 191, 0.35)' }}
          >
            {pick(lang, '⟲ 目标在身后 (180°)', '⟲ Target Behind (180°)')}
          </div>
        </div>
      )}

      {/* Detection mode pure-reaction waiting / go cue */}
      {hud.phase === 'running' && scenario.detectionMode && (
        <div className="pointer-events-none absolute left-1/2 top-[64%] z-30 -translate-x-1/2">
          {hud.detectionWaiting ? (
            <div
              className={`whitespace-nowrap rounded-full border border-white/10 px-3.5 py-1 text-[11.5px] font-medium tracking-wide text-slate-300/90 ${LIVE_SURFACE}`}
            >
              {pick(
                lang,
                '保持专注 · 目标亮起瞬间点击任意左键（勿抢跑）',
                'Stay focused · Left-click the instant the orb lights up (no false starts)',
              )}
            </div>
          ) : (
            <div
              className="rounded-full border border-teal-300/85 px-4 py-1 text-sm font-extrabold tracking-[0.12em] text-teal-50 shadow-lg"
              style={{
                ...tintedLiveSurface('rgba(20, 184, 166, 0.42)'),
                boxShadow: '0 0 20px rgba(45, 212, 191, 0.5)',
              }}
            >
              {pick(lang, '点！', 'CLICK!')}
            </div>
          )}
        </div>
      )}

      {/* Minimal zero-clutter Counter-Strafe speed-settlement bar (~34px below crosshair) + Early-Fire hint */}
      {isCounterStrafeEnabled && hud.phase === 'running' && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 z-[28] flex -translate-x-1/2 flex-col items-center"
          style={{ marginTop: '34px' }}
        >
          <div className="relative flex h-[4px] w-[78px] items-center justify-center overflow-hidden rounded-full border border-white/16 bg-[#0A0F15]/74">
            {/* Settled center deadzone reference band */}
            <div className="absolute inset-y-0 left-1/2 w-4 -translate-x-1/2 bg-teal-400/20" />
            <div
              className="h-full rounded-full transition-[width,background-color] duration-75"
              style={{
                width: `${
                  hud.counterStrafeClean && hud.moveErrorNorm <= 0.05
                    ? 22
                    : Math.round(clamp(22 + hud.moveErrorNorm * 78, 22, 100))
                }%`,
                backgroundColor:
                  hud.counterStrafeClean && hud.moveErrorNorm <= 0.05
                    ? '#2DD4BF'
                    : hud.moveErrorNorm <= 0.45
                      ? '#F59E0B'
                      : '#FF4655',
                boxShadow:
                  hud.counterStrafeClean && hud.moveErrorNorm <= 0.05
                    ? '0 0 8px rgba(45, 212, 191, 0.85)'
                    : 'none',
              }}
            />
          </div>

          {hud.earlyFireByMs != null && hud.earlyFireByMs > 0 && (
            <div
              key={hud.earlyFireSeq ?? hud.earlyFireByMs}
              className={`font-mono-num mt-1.5 whitespace-nowrap rounded-full border border-amber-400/55 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-200 shadow-md ${LIVE_SURFACE}`}
            >
              {tr(lang, 'hud.earlyFireHint', { ms: hud.earlyFireByMs })}
            </div>
          )}
        </div>
      )}

      {/* Valorant-style 1K..5K ACE bottom-center kill-streak badge pulse */}
      {hud.phase === 'running' && hud.streak >= 2 && (
        <div
          className="pointer-events-none absolute left-1/2 z-30 -translate-x-1/2"
          style={{ bottom: showCounterStrafeBar ? '92px' : '40px' }}
        >
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 transition-transform duration-150 ${LIVE_SURFACE}`}
            style={{
              transform: streakPulse ? 'scale(1.09)' : 'scale(1)',
              borderColor:
                hud.streak >= 5
                  ? 'rgba(251, 191, 36, 0.78)'
                  : 'rgba(45, 212, 191, 0.58)',
              boxShadow:
                hud.streak >= 5
                  ? '0 0 20px rgba(251, 191, 36, 0.36)'
                  : streakPulse
                    ? '0 0 14px rgba(45, 212, 191, 0.32)'
                    : 'none',
            }}
          >
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((pip) => {
                const lit = hud.streak >= pip;
                const isAce = hud.streak >= 5;
                return (
                  <span
                    key={pip}
                    className="h-1.5 w-1.5 rotate-45 transition-colors"
                    style={{
                      backgroundColor: lit
                        ? isAce
                          ? '#FBBF24'
                          : '#2DD4BF'
                        : 'rgba(255, 255, 255, 0.16)',
                      boxShadow: lit
                        ? isAce
                          ? '0 0 6px rgba(251, 191, 36, 0.85)'
                          : '0 0 5px rgba(45, 212, 191, 0.8)'
                        : 'none',
                    }}
                  />
                );
              })}
            </div>
            <span
              className="font-mono-num text-[11px] font-extrabold tracking-[0.14em]"
              style={{ color: hud.streak >= 5 ? '#FDE68A' : '#CCFBF1' }}
            >
              {hud.streak >= 5 ? `${hud.streak}K ACE` : `${hud.streak}K`}
            </span>
          </div>
        </div>
      )}

      {/* Counter-strafe velocity gauge (bottom-center during movement or forced counter-strafe drills) */}
      {showCounterStrafeBar && (
        <div className="pointer-events-none absolute bottom-10 left-1/2 z-30 w-56 -translate-x-1/2">
          <div className={`rounded-lg border border-white/10 px-3 py-2 ${LIVE_SURFACE}`}>
            <div className="mb-1 flex items-center justify-between text-[10px] font-bold">
              <span
                style={{
                  color: hud.counterStrafeClean ? '#2DD4BF' : '#FB7185',
                }}
              >
                {hud.counterStrafeClean
                  ? pick(lang, '● 急停稳定', '● Settled')
                  : pick(lang, '● 跑打偏移', '● Moving Spread')}
              </span>
              <span className="font-mono-num text-slate-300">
                {hud.playerSpeed.toFixed(1)} m/s
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className="h-full rounded-full transition-[width,background-color] duration-75"
                style={{
                  width: `${speedPct}%`,
                  backgroundColor: hud.counterStrafeClean
                    ? '#2DD4BF'
                    : speedPct > 65
                      ? '#FF4655'
                      : '#F59E0B',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Click-to-start glowing cyan center anchor sphere HUD prompt */}
      {hud.phase === 'countdown' && hud.clickToStartWaiting && (
        <div className="pointer-events-none absolute left-1/2 top-[61%] z-30 -translate-x-1/2">
          <div
            className={`inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-teal-300/65 px-4 py-1.5 text-xs font-bold tracking-wide text-teal-100 shadow-xl ${LIVE_SURFACE}`}
            style={{ boxShadow: '0 0 22px rgba(0, 245, 212, 0.28)' }}
          >
            <span
              className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#00F5D4]"
              style={{ boxShadow: '0 0 8px #00F5D4' }}
            />
            <span>{tr(lang, 'hud.clickToStartPrompt')}</span>
            <span className="h-3 w-[1px] bg-white/18" />
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-300">
              <kbd className="font-mono-num rounded border border-white/25 bg-white/10 px-1.5 py-0.5 text-[9.5px] font-bold text-teal-100">
                SPACE
              </kbd>
              <span>{tr(lang, 'hud.clickToStartSkip')}</span>
            </span>
          </div>
        </div>
      )}

      {/* Classic numeric countdown overlay */}
      {hud.phase === 'countdown' && !hud.clickToStartWaiting && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/20">
          <div
            className={`relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#00B9AA]/70 shadow-2xl ${LIVE_SURFACE}`}
          >
            <div className="absolute inset-1.5 rounded-full border border-[#FF4655]/55" />
            <span className="font-mono-num text-5xl font-black text-white">
              {Math.max(1, Math.ceil(hud.countdownValue))}
            </span>
          </div>
          <div className="mt-3 text-xs font-semibold tracking-[0.18em] text-slate-200">
            {scenario.name} · {pick(lang, '准备瞄准', 'GET READY')}
          </div>
        </div>
      )}

      {/* Unobstructed 3D Post-Run Hit/Miss Scatter Cloud Inspection Bar */}
      {hud.phase === 'idle' && hud.scatterCloudVisible && (
        <div className="pointer-events-auto absolute bottom-6 left-1/2 z-30 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-teal-400/45 bg-[#0A0F15]/88 px-4 py-2.5 text-xs text-white shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-1.5 font-bold text-teal-200">
            <Target className="h-3.5 w-3.5" />
            <span>{tr(lang, 'hud.scatterModeTitle')}</span>
          </div>
          <span className="h-3.5 w-[1px] bg-white/15" />
          <div className="font-mono-num flex items-center gap-2.5 text-[11px]">
            <span className="inline-flex items-center gap-1 text-teal-200">
              <span className="h-2 w-2 rounded-full bg-[#2DD4BF]" />
              {pick(lang, '命中', 'Hit')} <strong>{hud.scatterHitCount ?? 0}</strong>
            </span>
            <span className="inline-flex items-center gap-1 text-rose-200">
              <span className="h-2 w-2 rounded-full bg-[#FF4655]" />
              {pick(lang, '脱靶', 'Miss')} <strong>{hud.scatterMissCount ?? 0}</strong>
            </span>
          </div>
          <span className="h-3.5 w-[1px] bg-white/15" />
          <div className="flex items-center gap-2">
            {onToggle3dScatter && (
              <button
                type="button"
                onClick={onToggle3dScatter}
                className="cursor-pointer rounded-lg border border-white/18 bg-white/8 px-3 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:bg-white/16"
              >
                {tr(lang, 'hud.hide3dScatter')}
              </button>
            )}
            <button
              type="button"
              onClick={onStartSingle}
              className="ms-btn-primary-darkring inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11px]"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>{pick(lang, '再来一局', 'Play Again')}</span>
            </button>
          </div>
        </div>
      )}

      {renderImmersionDock(hud.scatterCloudVisible ? 'bottom-24 left-4' : 'bottom-4 left-4')}

      {/* Idle tactical start overlay */}
      {hud.phase === 'idle' && !hud.scatterCloudVisible && (
        <div
          className={`pointer-events-none absolute inset-0 z-[25] flex flex-col items-center justify-center px-6 text-center ${
            isPreaimCorridor
              ? `pt-24 pr-[172px] xl:pr-[200px] ${showImmersionDock ? 'pb-16' : 'pb-4'}`
              : `bg-gradient-to-b from-[#0A0F15]/25 via-[#0A0F15]/48 to-[#0A0F15]/35 pt-4 ${
                  showImmersionDock ? 'pb-16' : 'pb-4'
                }`
          }`}
        >
          <div
            className={
              isPreaimCorridor
                ? 'ms-scroll pointer-events-auto flex max-h-full max-w-4xl flex-col items-center overflow-y-auto rounded-2xl border border-white/15 bg-[#0B1118]/84 px-3 py-1 shadow-2xl backdrop-blur-md'
                : 'ms-scroll pointer-events-auto flex max-h-full max-w-xl flex-col items-center overflow-y-auto px-3'
            }
          >
            {isTunerTrial ? (
              <>
                <span
                  className="text-[11px] font-bold tracking-[0.16em]"
                  style={{ color: '#2DD4BF' }}
                >
                  {pick(
                    lang,
                    `灵敏度盲测 · 第 ${tunerSession.currentRound}/${tunerSession.totalRounds} 轮`,
                    `BLIND SENSITIVITY TUNER · ROUND ${tunerSession.currentRound}/${tunerSession.totalRounds}`,
                  )}
                </span>
                <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-[34px]">
                  {pick(
                    lang,
                    `测试 灵敏度 ${tunerWhichLabel}`,
                    `Trial Sensitivity ${tunerWhichLabel}`,
                  )}
                </h1>
                <p className="mt-2.5 max-w-md text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                  {pick(
                    lang,
                    `当前档位数值已隐藏。请专注完成本轮「${scenario.name}」，对比两档手感后做出选择。`,
                    `Exact sensitivity value is hidden. Focus on "${scenario.name}" and compare the feel of Trial A vs Trial B.`,
                  )}
                </p>
                <div className="pointer-events-auto mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onStartSingle}
                    className="ms-btn-primary-darkring flex h-11 items-center gap-2 px-7 text-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>
                      {pick(
                        lang,
                        `开始测试 灵敏度 ${tunerWhichLabel}`,
                        `Start Trial Sensitivity ${tunerWhichLabel}`,
                      )}
                    </span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onCancelSession}
                  className="pointer-events-auto mt-4 cursor-pointer text-xs font-medium text-slate-400 transition-colors hover:text-white"
                >
                  {pick(lang, '退出盲测流程', 'Exit Blind Tuner')}
                </button>
              </>
            ) : isComprehensiveActive ? (
              <>
                <span
                  className="text-[11px] font-bold tracking-[0.16em]"
                  style={{ color: 'var(--hud-accent)' }}
                >
                  {isComprehensivePending
                    ? pick(
                        lang,
                        `综合测试 · 已完成 ${comprehensive.currentIndex + 1}/${comprehensive.scenarioIds.length} 项`,
                        `BENCHMARK · COMPLETED ${comprehensive.currentIndex + 1}/${comprehensive.scenarioIds.length}`,
                      )
                    : pick(
                        lang,
                        `综合测试 · 第 ${comprehensive.currentIndex + 1}/${comprehensive.scenarioIds.length} 项`,
                        `BENCHMARK · DRILL ${comprehensive.currentIndex + 1}/${comprehensive.scenarioIds.length}`,
                      )}
                </span>
                <h1 className={sessionTitleClass}>
                  {isComprehensivePending
                    ? pick(
                        lang,
                        `准备进入第 ${comprehensiveNextNum} 项`,
                        `Ready for Drill ${comprehensiveNextNum}`,
                      )
                    : comprehensive.currentIndex === 0
                      ? pick(lang, '开始鼠标掌控测试', 'Start Mouse Control Benchmark')
                      : scenario.name}
                </h1>
                <p className={sessionDescriptionClass}>
                  {isComprehensivePending
                    ? pick(
                        lang,
                        `上一项「${scenario.name}」已完成，点击下方按钮加载并开始下一项测试。`,
                        `Completed "${scenario.name}". Click below to load and begin the next benchmark drill.`,
                      )
                    : comprehensive.currentIndex === 0
                      ? pick(
                          lang,
                          '依次完成四目标、人物跟枪、三目标、单球连击和反应单球。系统将综合分析点击精度、持续追踪、连续定位与视觉反应，完成后给出灵敏度建议。',
                          'Complete Four Targets, Bot Tracking, Three Targets, Single Chain, and Reaction Orb in sequence for a full biomechanics & sensitivity diagnosis.',
                        )
                      : scenario.description}
                </p>
                {isPreaimCorridor && (
                  <PreaimRouteBar
                    lang={lang}
                    routeId={activePreaimRouteId}
                    onSelectRoute={(nextId) => onSelectPreaimRoute?.(nextId)}
                    teachingMode={activePreaimTeaching}
                    onToggleTeachingMode={(nextMode) => onTogglePreaimTeaching?.(nextMode)}
                    spawnMode={activePreaimSpawnMode}
                    onToggleSpawnMode={onTogglePreaimSpawnMode}
                    threatLevel={activePreaimThreatLevel}
                    onChangePreaimThreatLevel={onChangePreaimThreatLevel}
                    checkpointIndex={preaimState?.checkpointIndex ?? null}
                    focusAngleIds={preaimState?.focusAngleIds ?? null}
                    customAngleCount={customAngleCount}
                    customPreaimAngles={customPreaimAngles}
                    onSelectPreaimCheckpoint={onSelectPreaimCheckpoint}
                    onClearPreaimFocus={onClearPreaimFocus}
                    activeAngleIds={preaimState?.activeAngleIds}
                    totalAnglesOverride={preaimState?.totalAngles}
                    currentAngleIndex={preaimState?.currentAngleIndex ?? 0}
                    clearedCount={preaimState?.clearedCount}
                    lastError={preaimState?.lastError ?? null}
                    isOverPeek={false}
                    interactive={Boolean(
                      onSelectPreaimRoute ||
                        onTogglePreaimTeaching ||
                        onChangePreaimThreatLevel ||
                        onSelectPreaimCheckpoint,
                    )}
                    compact={false}
                    className="mt-2.5"
                  />
                )}

                {preStartQuickBar}
                <div className={ctaRowClass}>
                  {renderStartCta(
                    isComprehensivePending
                      ? pick(
                          lang,
                          `继续下一项 (${comprehensiveNextNum}/${comprehensive.scenarioIds.length})`,
                          `Next Drill (${comprehensiveNextNum}/${comprehensive.scenarioIds.length})`,
                        )
                      : pick(
                          lang,
                          `开始第 ${comprehensive.currentIndex + 1} 项`,
                          `Start Drill ${comprehensive.currentIndex + 1}`,
                        ),
                    isComprehensivePending ? handleContinueSession : onStartSingle,
                    'flex h-11 items-center gap-2 px-8 text-sm',
                    isComprehensivePending,
                  )}
                </div>
                {renderPreaimToolRow()}
                <button
                  type="button"
                  onClick={onCancelSession}
                  className="pointer-events-auto mt-4 cursor-pointer text-xs font-medium text-slate-400 transition-colors hover:text-white"
                >
                  {pick(lang, '退出综合测试', 'Exit Benchmark')}
                </button>
              </>
            ) : isPlaylistActive ? (
              <>
                <span
                  className="text-[11px] font-bold tracking-[0.16em]"
                  style={{ color: 'var(--hud-accent)' }}
                >
                  {isPlaylistPending
                    ? pick(
                        lang,
                        `训练清单 · ${activePlaylistDisplay?.name ?? activePlaylist.playlist.name} (${playlistNextNum}/${activePlaylist.expandedQueue.length})`,
                        `PLAYLIST · ${activePlaylistDisplay?.name ?? activePlaylist.playlist.name} (${playlistNextNum}/${activePlaylist.expandedQueue.length})`,
                      )
                    : pick(
                        lang,
                        `训练清单 · ${activePlaylistDisplay?.name ?? activePlaylist.playlist.name} (${activePlaylist.currentIndex + 1}/${activePlaylist.expandedQueue.length})`,
                        `PLAYLIST · ${activePlaylistDisplay?.name ?? activePlaylist.playlist.name} (${activePlaylist.currentIndex + 1}/${activePlaylist.expandedQueue.length})`,
                      )}
                </span>
                <h1 className={sessionTitleClass}>
                  {isPlaylistPending
                    ? resolvePlaylistStepLabel(
                        activePlaylist.expandedQueue[activePlaylist.currentIndex + 1],
                        pick(lang, `准备进入第 ${playlistNextNum} 项`, `Ready for Step ${playlistNextNum}`),
                      )
                    : activePlaylistStepLabel}
                </h1>
                <p className={sessionDescriptionClass}>
                  {isPlaylistPending
                    ? pick(
                        lang,
                        `上一项「${activePlaylistStepLabel}」已完成，点击下方按钮继续下一项训练。`,
                        `Completed "${activePlaylistStepLabel}". Click below to start the next playlist step.`,
                      )
                    : scenario.description}
                </p>
                {isPreaimCorridor && (
                  <PreaimRouteBar
                    lang={lang}
                    routeId={activePreaimRouteId}
                    onSelectRoute={(nextId) => onSelectPreaimRoute?.(nextId)}
                    teachingMode={activePreaimTeaching}
                    onToggleTeachingMode={(nextMode) => onTogglePreaimTeaching?.(nextMode)}
                    spawnMode={activePreaimSpawnMode}
                    onToggleSpawnMode={onTogglePreaimSpawnMode}
                    threatLevel={activePreaimThreatLevel}
                    onChangePreaimThreatLevel={onChangePreaimThreatLevel}
                    checkpointIndex={preaimState?.checkpointIndex ?? null}
                    focusAngleIds={preaimState?.focusAngleIds ?? null}
                    customAngleCount={customAngleCount}
                    customPreaimAngles={customPreaimAngles}
                    onSelectPreaimCheckpoint={onSelectPreaimCheckpoint}
                    onClearPreaimFocus={onClearPreaimFocus}
                    activeAngleIds={preaimState?.activeAngleIds}
                    totalAnglesOverride={preaimState?.totalAngles}
                    currentAngleIndex={preaimState?.currentAngleIndex ?? 0}
                    clearedCount={preaimState?.clearedCount}
                    lastError={preaimState?.lastError ?? null}
                    isOverPeek={false}
                    interactive={Boolean(
                      onSelectPreaimRoute ||
                        onTogglePreaimTeaching ||
                        onChangePreaimThreatLevel ||
                        onSelectPreaimCheckpoint,
                    )}
                    compact={false}
                    className="mt-2.5"
                  />
                )}

                {preStartQuickBar}
                <div className={ctaRowClass}>
                  {renderStartCta(
                    isPlaylistPending
                      ? pick(
                          lang,
                          `继续下一项 (${playlistNextNum}/${activePlaylist.expandedQueue.length})`,
                          `Next Step (${playlistNextNum}/${activePlaylist.expandedQueue.length})`,
                        )
                      : pick(
                          lang,
                          `开始第 ${activePlaylist.currentIndex + 1} 项`,
                          `Start Step ${activePlaylist.currentIndex + 1}`,
                        ),
                    isPlaylistPending ? handleContinueSession : onStartSingle,
                    'flex h-11 items-center gap-2 px-8 text-sm',
                    isPlaylistPending,
                  )}
                </div>
                {renderPreaimToolRow()}
                <button
                  type="button"
                  onClick={onCancelSession}
                  className="pointer-events-auto mt-4 cursor-pointer text-xs font-medium text-slate-400 transition-colors hover:text-white"
                >
                  {pick(lang, '退出训练清单', 'Exit Playlist')}
                </button>
              </>
            ) : (
              <>
                {/* Scenario tags + active modifier pills */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span
                    className="text-[11.5px] font-bold tracking-[0.14em]"
                    style={{ color: 'var(--hud-accent)' }}
                  >
                    {scenario.tags.map((tag) => formatTag(lang, tag)).join(' · ')}
                  </span>
                  {isScaleTweakModified && (
                    <span className="font-mono-num rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      {pick(lang, '微调', 'Tweak')} {quickTweak.sizeMultiplier.toFixed(2)}× / {quickTweak.speedMultiplier.toFixed(2)}×
                    </span>
                  )}
                  {isForceStrafeActive && (
                    <span className="rounded-full border border-teal-400/50 bg-teal-500/15 px-2 py-0.5 text-[10px] font-semibold text-teal-200">
                      {pick(lang, '强制急停', 'Forced strafe')}
                    </span>
                  )}
                  {settings.flash.enabled && (
                    <span className="rounded-full border border-teal-400/50 bg-teal-500/15 px-2 py-0.5 text-[10px] font-semibold text-teal-200">
                      {tr(lang, 'hud.flashActive')}
                    </span>
                  )}
                </div>

                <h1
                  className={
                    isPreaimCorridor
                      ? sessionTitleClass
                      : 'mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-[36px]'
                  }
                >
                  {scenario.name}
                </h1>
                <p className={sessionDescriptionClass}>{scenario.description}</p>

                {isPreaimCorridor && (
                  <PreaimRouteBar
                    lang={lang}
                    routeId={activePreaimRouteId}
                    onSelectRoute={(nextId) => onSelectPreaimRoute?.(nextId)}
                    teachingMode={activePreaimTeaching}
                    onToggleTeachingMode={(nextMode) => onTogglePreaimTeaching?.(nextMode)}
                    spawnMode={activePreaimSpawnMode}
                    onToggleSpawnMode={onTogglePreaimSpawnMode}
                    threatLevel={activePreaimThreatLevel}
                    onChangePreaimThreatLevel={onChangePreaimThreatLevel}
                    checkpointIndex={preaimState?.checkpointIndex ?? null}
                    focusAngleIds={preaimState?.focusAngleIds ?? null}
                    customAngleCount={customAngleCount}
                    customPreaimAngles={customPreaimAngles}
                    onSelectPreaimCheckpoint={onSelectPreaimCheckpoint}
                    onClearPreaimFocus={onClearPreaimFocus}
                    activeAngleIds={preaimState?.activeAngleIds}
                    totalAnglesOverride={preaimState?.totalAngles}
                    currentAngleIndex={preaimState?.currentAngleIndex ?? 0}
                    clearedCount={preaimState?.clearedCount}
                    lastError={preaimState?.lastError ?? null}
                    isOverPeek={false}
                    interactive={Boolean(
                      onSelectPreaimRoute ||
                        onTogglePreaimTeaching ||
                        onChangePreaimThreatLevel ||
                        onSelectPreaimCheckpoint,
                    )}
                    compact={false}
                    className="mt-2.5"
                  />
                )}

                {preStartQuickBar}

                {/* Primary & secondary CTAs */}
                <div className={ctaRowClass}>
                  {renderStartCta(
                    tr(lang, 'hud.startDrill', { name: scenario.name }),
                    onStartSingle,
                    'flex h-11 items-center gap-2 px-6 text-sm',
                  )}
                  {!isPreaimCorridor && secondaryCtas}
                </div>
                {renderPreaimToolRow(secondaryCtas)}

                {/* Teal tuner quick link */}
                <button
                  type="button"
                  onClick={onOpenTuner}
                  className="pointer-events-auto mt-4 inline-flex shrink-0 [@media(max-height:860px)]:mt-2.5 cursor-pointer items-center gap-1 text-xs font-semibold transition-opacity hover:opacity-85"
                  style={{ color: '#2DD4BF' }}
                >
                  <span>{tr(lang, 'hud.openTuner').replace(/\s*→\s*$/, '')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {/* Keycap legend */}
            <div
              className={`flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-[11px] text-slate-400 ${
                isPreaimCorridor ? 'my-2 [@media(max-height:860px)]:hidden' : 'mt-6'
              }`}
            >
              <span>{isEn ? 'Mouse Aim' : '鼠标移动 瞄准'}</span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  {isEn ? 'LMB' : '左键'}
                </kbd>
                <span>{isEn ? 'Fire' : '射击'}</span>
              </span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  {isEn ? 'RMB' : '右键'}
                </kbd>
                <span>{isEn ? 'Scope' : '开镜'}</span>
              </span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="font-mono-num rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  {moveKeys}
                </kbd>
                <span>{isEn ? 'Move' : '移动'}</span>
              </span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="font-mono-num rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  {restartKey}
                </kbd>
                <span>{isEn ? 'Restart' : '重启'}</span>
              </span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="font-mono-num rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  ESC
                </kbd>
                <span>{isEn ? 'Pause' : '暂停'}</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Pause overlay with Zero-Interruption Quick Controls */}
      {hud.phase === 'paused' && (
        <div className={`pointer-events-auto absolute inset-0 z-40 flex flex-col items-center overflow-y-auto bg-[#090D12]/68 p-4 backdrop-blur-[5px] ${isPreaimCorridor ? 'pr-[172px] xl:pr-[200px]' : ''}`}>
          <div className="my-auto flex w-full flex-col items-center gap-3">
            {isPreaimCorridor && !isTunerTrial && (
              <PreaimRouteBar
                lang={lang}
                routeId={activePreaimRouteId}
                onSelectRoute={(nextId) => onSelectPreaimRoute?.(nextId)}
                teachingMode={activePreaimTeaching}
                onToggleTeachingMode={(nextMode) => onTogglePreaimTeaching?.(nextMode)}
                spawnMode={activePreaimSpawnMode}
                onToggleSpawnMode={onTogglePreaimSpawnMode}
                threatLevel={activePreaimThreatLevel}
                onChangePreaimThreatLevel={onChangePreaimThreatLevel}
                checkpointIndex={preaimState?.checkpointIndex ?? null}
                focusAngleIds={preaimState?.focusAngleIds ?? null}
                customAngleCount={customAngleCount}
                customPreaimAngles={customPreaimAngles}
                onSelectPreaimCheckpoint={onSelectPreaimCheckpoint}
                onClearPreaimFocus={onClearPreaimFocus}
                activeAngleIds={preaimState?.activeAngleIds}
                totalAnglesOverride={preaimState?.totalAngles}
                currentAngleIndex={preaimState?.currentAngleIndex ?? 0}
                clearedCount={preaimState?.clearedCount}
                lastError={preaimState?.lastError ?? null}
                isOverPeek={Boolean(preaimState?.isOverPeek)}
                overPeekCount={preaimState?.overPeekCount ?? 2}
                interactive={Boolean(
                  onSelectPreaimRoute ||
                    onTogglePreaimTeaching ||
                    onChangePreaimThreatLevel ||
                    onSelectPreaimCheckpoint,
                )}
                compact={false}
              />
            )}
            <div
              className="w-full max-w-[368px] overflow-hidden rounded-2xl border border-white/14 bg-[#121922]/94 shadow-2xl"
              style={{ borderTop: '3px solid var(--hud-accent)' }}
            >
              <div className="border-b border-white/10 px-5 py-3.5 text-center">
                <div
                  className="text-[10px] font-bold uppercase tracking-[0.18em]"
                  style={{ color: 'var(--hud-accent)' }}
                >
                  PAUSED
                </div>
                <h2 className="mt-0.5 text-lg font-bold text-white">{tr(lang, 'hud.paused')}</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {scenario.name} · {pick(lang, '剩余', 'Left')} {formatDurationClock(hud.timeRemainingSec)}
                </p>
              </div>

              {/* Inline Quick Controls (Sens stepper, Sniper Scope Mode, Target Size, Gun & Hit Volumes) */}
              {!isTunerTrial &&
                (onUpdateSens ||
                  onUpdateQuickTweak ||
                  onUpdateAudio ||
                  (isSniperDrill && onChangeAdsMode)) && (
                <div className="flex flex-col gap-2.5 border-b border-white/10 bg-black/20 px-4 py-3 text-xs">
                  {isSniperDrill && onChangeAdsMode && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">
                        {pick(lang, '右键开镜方式', 'RMB Scope Mode')}
                      </span>
                      <div
                        role="group"
                        aria-label={pick(lang, '狙击开镜方式', 'Sniper scope mode')}
                        className="inline-flex items-center gap-0.5 rounded-lg border border-white/14 bg-white/6 p-0.5 text-[10.5px]"
                      >
                        <button
                          type="button"
                          onClick={() => onChangeAdsMode('hold')}
                          className="cursor-pointer rounded-md px-2 py-0.5 font-semibold transition-colors"
                          style={
                            primaryScopeMode === 'hold'
                              ? {
                                  backgroundColor: 'rgba(0, 185, 170, 0.28)',
                                  color: '#CCFBF1',
                                }
                              : {
                                  backgroundColor: 'transparent',
                                  color: '#94A3B8',
                                }
                          }
                        >
                          {pick(lang, '长按开镜', 'Hold Scope')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeAdsMode('toggle')}
                          className="cursor-pointer rounded-md px-2 py-0.5 font-semibold transition-colors"
                          style={
                            primaryScopeMode === 'toggle'
                              ? {
                                  backgroundColor: 'rgba(0, 185, 170, 0.28)',
                                  color: '#CCFBF1',
                                }
                              : {
                                  backgroundColor: 'transparent',
                                  color: '#94A3B8',
                                }
                          }
                        >
                          {pick(lang, '单击开/关镜', 'Click Toggle')}
                        </button>
                      </div>
                    </div>
                  )}

                  {onUpdateSens && (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-300">
                          {tr(lang, 'sidebar.sensLabel')} ({GAME_PRESETS[settings.game.activeGame].shortName})
                        </span>
                        <span className="font-mono-num text-[10px] text-slate-400">
                          {pauseCm360.toFixed(1)} cm/360°
                        </span>
                      </div>
                      <div className="grid grid-cols-5 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => nudgePauseSens(-0.01)}
                          className="font-mono-num cursor-pointer rounded-md border border-white/14 bg-white/6 py-1 text-[10.5px] font-semibold text-slate-200 transition hover:bg-white/14"
                        >
                          -0.01
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgePauseSens(-0.005)}
                          className="font-mono-num cursor-pointer rounded-md border border-white/14 bg-white/6 py-1 text-[10.5px] font-semibold text-slate-200 transition hover:bg-white/14"
                        >
                          -.005
                        </button>
                        <div className="font-mono-num truncate rounded-md border border-rose-400/50 bg-rose-500/18 py-1 text-center text-[11px] font-bold text-rose-100">
                          {formatSens(activeSens, settings.game.activeGame)}
                        </div>
                        <button
                          type="button"
                          onClick={() => nudgePauseSens(0.005)}
                          className="font-mono-num cursor-pointer rounded-md border border-white/14 bg-white/6 py-1 text-[10.5px] font-semibold text-slate-200 transition hover:bg-white/14"
                        >
                          +.005
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgePauseSens(0.01)}
                          className="font-mono-num cursor-pointer rounded-md border border-white/14 bg-white/6 py-1 text-[10.5px] font-semibold text-slate-200 transition hover:bg-white/14"
                        >
                          +0.01
                        </button>
                      </div>
                    </div>
                  )}

                  {onUpdateQuickTweak && (
                    <label className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-300">
                          {tr(lang, 'right.targetSize')}
                        </span>
                        <span className="font-mono-num font-bold text-teal-200">
                          {quickTweak.sizeMultiplier.toFixed(2)}×
                          {scenario.targetShape === 'sphere'
                            ? ` (${sphereAngDeg.toFixed(2)}°)`
                            : ''}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={2.2}
                        step={0.05}
                        value={quickTweak.sizeMultiplier}
                        onChange={(e) =>
                          onUpdateQuickTweak({ sizeMultiplier: Number(e.target.value) })
                        }
                        className="ms-slider"
                      />
                    </label>
                  )}

                  {onUpdateAudio && (
                    <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                      <label className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[10.5px]">
                          <span className="text-slate-300">{tr(lang, 'hud.pauseGunVol')}</span>
                          <span className="font-mono-num font-semibold text-slate-200">
                            {Math.round(settings.audio.gunshot * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={settings.audio.gunshot}
                          onChange={(e) =>
                            onUpdateAudio({ gunshot: Number(e.target.value) })
                          }
                          className="ms-slider"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[10.5px]">
                          <span className="text-slate-300">{tr(lang, 'hud.pauseHitVol')}</span>
                          <span className="font-mono-num font-semibold text-teal-200">
                            {Math.round(settings.audio.hitKill * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={settings.audio.hitKill}
                          onChange={(e) =>
                            onUpdateAudio({ hitKill: Number(e.target.value) })
                          }
                          className="ms-slider"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2 p-4">
                <button
                  type="button"
                  onClick={onResume}
                  className="ms-btn-primary-darkring flex h-10 w-full items-center justify-center gap-2 text-sm"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{tr(lang, 'hud.resume')}</span>
                </button>

                {!isTunerTrial && onNextQuickDrill && nextQuickDrillLabel ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={onRestart}
                      className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/6 px-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/12"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {tr(lang, 'hud.restart')} ({restartKey})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onNextQuickDrill}
                      title={nextQuickDrillLabel}
                      className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-teal-400/40 bg-teal-500/14 px-2 text-xs font-semibold text-teal-100 transition-colors hover:bg-teal-500/24"
                    >
                      <SkipForward className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{nextQuickDrillLabel}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onRestart}
                    className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/14 bg-white/6 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/12"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>
                      {tr(lang, 'hud.restart')} ({restartKey})
                    </span>
                  </button>
                )}

                {!isFullscreen && onToggleFullscreen && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleFullscreen();
                      onResume();
                    }}
                    className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-teal-400/38 bg-teal-500/12 px-2 text-xs font-semibold text-teal-100 transition-colors hover:bg-teal-500/22"
                  >
                    <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {pick(lang, '全屏防鼠标移出并继续 (F11)', 'Fullscreen Cursor Lock & Resume (F11)')}
                    </span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/12"
                  >
                    <Settings className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tr(lang, 'hud.openSettings')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStopToIdle}
                    className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/4 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <Home className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tr(lang, 'hud.backHome')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Finished fallback overlay (prevents dead-end when result modal is dismissed) */}
      {hud.phase === 'finished' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#090D12]/55 p-4 backdrop-blur-[4px]">
          <div
            className="w-full max-w-xs overflow-hidden rounded-2xl border border-white/14 bg-[#121922]/90 shadow-2xl"
            style={{ borderTop: '3px solid var(--accent-teal)' }}
          >
            <div className="border-b border-white/10 px-6 py-4 text-center">
              <div
                className="text-[10px] font-bold uppercase tracking-[0.18em]"
                style={{ color: '#2DD4BF' }}
              >
                COMPLETED
              </div>
              <h2 className="mt-1 text-lg font-bold text-white">{tr(lang, 'hud.runEnded')}</h2>
              <p className="font-mono-num mt-0.5 text-xs text-slate-300">
                {scenario.name} · {Math.round(hud.score)} {pick(lang, '分', 'pts')} ·{' '}
                {scenario.scoringMode === 'tracking'
                  ? `${pick(lang, '贴靶', 'On-target')} ${hud.trackingPct.toFixed(1)}%`
                  : `${pick(lang, '命中', 'Acc')} ${hud.accuracyPct.toFixed(0)}%`}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 p-5">
              {nextSessionLabel && (
                <button
                  type="button"
                  onClick={handleContinueSession}
                  className="ms-btn-primary-darkring flex h-10 w-full items-center justify-center gap-2 text-sm"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{nextSessionLabel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRestart}
                className={
                  nextSessionLabel
                    ? 'flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/14 bg-white/6 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/12'
                    : 'ms-btn-primary-darkring flex h-10 w-full items-center justify-center gap-2 text-sm'
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>
                  {pick(lang, '再来一局', 'Play Again')} ({restartKey})
                </span>
              </button>
              {(hud.scatterPointCount ?? 0) > 0 && onToggle3dScatter && (
                <button
                  type="button"
                  onClick={onToggle3dScatter}
                  className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-teal-400/40 bg-teal-500/14 text-xs font-semibold text-teal-100 transition-colors hover:bg-teal-500/24"
                >
                  <Target className="h-3.5 w-3.5" />
                  <span>
                    {tr(lang, 'hud.inspect3dScatter')} ({hud.scatterPointCount})
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onStopToIdle}
                className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/4 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Home className="h-3.5 w-3.5" />
                <span>{tr(lang, 'hud.backHome')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-left tactical watermark. While idle, the Ready card and the dock need the space. */}
      {hud.phase !== 'idle' && (
        <div className="pointer-events-none absolute bottom-3.5 left-4 z-20 flex flex-col leading-tight">
          <span className="font-mono-num text-[11px] font-semibold tracking-[0.18em] text-white/40">
            RANGE // {scenario.arena.toUpperCase()}
          </span>
          <span className="mt-0.5 text-[10px] text-white/30">
            {restartKey} {pick(lang, '重启', 'Restart')} · ESC {pick(lang, '菜单', 'Menu')}
          </span>
        </div>
      )}

      {/* Bottom-right live flash counter when enabled */}
      {settings.flash.enabled && hud.phase === 'running' && (
        <div
          className={`pointer-events-none absolute bottom-3.5 right-4 z-20 rounded-md border border-teal-400/30 px-2.5 py-1 text-[10px] font-semibold text-teal-200 ${LIVE_SURFACE}`}
        >
          {pick(lang, '背闪成功', 'Flash dodged')}{' '}
          <span className="font-mono-num font-bold">
            {hud.flashState.dodged}/{hud.flashState.total}
          </span>
        </div>
      )}
    </div>
  );
}

export interface ViewportFooterMetaProps {
  hudStore: HudStore;
  scenario: ScenarioConfig;
  settings: AppSettings;
  durationSec: number;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export function ViewportFooterMeta({
  hudStore,
  scenario,
  settings,
  durationSec,
  isFullscreen,
  onToggleFullscreen,
}: ViewportFooterMetaProps): React.ReactElement {
  const lang = settings.display.language;
  const hud = useSyncExternalStore(
    hudStore.subscribe,
    hudStore.getSnapshot,
    hudStore.getSnapshot,
  );

  const preset = GAME_PRESETS[settings.game.activeGame];
  const activeSens = getActiveSens(settings.game);
  const yaw = getYawForGame(settings.game.activeGame, settings.game.customYaw);
  const nominalFov = computeActualFov(
    settings.game.activeGame,
    settings.display.aspectRatio,
    settings.game.customHfov,
  );
  const zoomedNominalFov =
    hud.zoomLevel > 1.01
      ? computeActualFov(
          settings.game.activeGame,
          settings.display.aspectRatio,
          settings.game.customHfov,
          hud.zoomLevel,
        )
      : nominalFov;

  const renderedHfov =
    Number.isFinite(hud.actualHfovDeg) && hud.actualHfovDeg > 0
      ? hud.actualHfovDeg
      : nominalFov.hfov;
  const renderedVfov =
    Number.isFinite(hud.actualVfovDeg) && hud.actualVfovDeg > 0
      ? hud.actualVfovDeg
      : nominalFov.vfov;

  const hfovDiff = Math.min(
    Math.abs(renderedHfov - nominalFov.hfov),
    Math.abs(renderedHfov - zoomedNominalFov.hfov),
  );
  const isMeasuredHfovDifferent = hfovDiff > 1.5;

  const safeDuration = Math.max(1, durationSec || scenario.defaultDurationSec);
  const isActiveProgress = hud.phase === 'running' || hud.phase === 'paused';
  const progressPct =
    hud.phase === 'finished'
      ? 100
      : isActiveProgress
        ? settings.training.freeplayMode
          ? 100
          : clamp((hud.elapsedSec / safeDuration) * 100, 0, 100)
        : 18;

  const metronomeBpm = Math.round(settings.training.metronomeBpm);

  return (
    <div
      className="mt-2 flex items-center justify-between gap-2.5 px-1 text-[10.5px] xl:text-[11px]"
      style={{ color: 'var(--text-muted)' }}
    >
      <div className="flex min-w-0 items-center gap-1.5 overflow-hidden sm:gap-2">
        <div
          className="hidden h-1 w-14 shrink-0 overflow-hidden rounded-full sm:block xl:w-24"
          style={{ backgroundColor: 'var(--border-main)' }}
        >
          <div
            className="h-full rounded-full transition-[width] duration-150 ease-linear"
            style={{
              width: `${progressPct}%`,
              backgroundColor:
                isActiveProgress || hud.phase === 'finished'
                  ? 'var(--accent-teal)'
                  : 'var(--border-strong)',
              opacity: isActiveProgress && settings.training.freeplayMode ? 0.6 : 1,
            }}
          />
        </div>
        <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
          {scenario.name}
        </span>
        {settings.flash.enabled && (
          <span
            className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none"
            style={{
              backgroundColor: 'var(--accent-teal-soft)',
              color: 'var(--accent-teal)',
            }}
          >
            {tr(lang, 'hud.flashActive')}
          </span>
        )}
        {settings.training.metronomeEnabled && (
          <span
            className="font-mono-num shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none"
            style={{
              backgroundColor: 'var(--accent-teal-soft)',
              color: 'var(--accent-teal)',
            }}
          >
            {tr(lang, 'hud.metronome')} {metronomeBpm}
          </span>
        )}
      </div>

      <div className="font-mono-num flex min-w-0 shrink items-center gap-2 tracking-wide sm:gap-2.5">
        <span
          className="truncate"
          title={
            isMeasuredHfovDifferent
              ? `${tr(lang, 'hud.windowMeasured')} HFOV ${renderedHfov.toFixed(2)}° (${pick(lang, '标称', 'nominal')} ${nominalFov.hfov.toFixed(2)}°) · VFOV ${renderedVfov.toFixed(2)}°`
              : `${preset.shortName} · SENS ${formatSens(activeSens, settings.game.activeGame)} · ${yaw}° YAW · ${renderedHfov.toFixed(2)}° HFOV · ${renderedVfov.toFixed(2)}° VFOV`
          }
        >
          {preset.shortName} · SENS {formatSens(activeSens, settings.game.activeGame)} · {yaw}° YAW ·{' '}
          {renderedHfov.toFixed(2)}° HFOV
          {isMeasuredHfovDifferent && (
            <span
              className="ml-0.5 font-sans text-[10px] font-semibold"
              style={{ color: 'var(--accent-amber)' }}
            >
              ({tr(lang, 'hud.windowMeasured')})
            </span>
          )}{' '}
          · {renderedVfov.toFixed(2)}° VFOV
        </span>
        <button
          type="button"
          onClick={onToggleFullscreen}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-sans text-[10px] font-medium whitespace-nowrap transition-colors hover:opacity-80"
          style={{
            borderColor: 'var(--border-main)',
            backgroundColor: 'var(--bg-card)',
            color: 'var(--text-secondary)',
          }}
          title={`${pick(lang, '全屏切换', 'Toggle fullscreen')} (F11)`}
        >
          {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          {isFullscreen ? tr(lang, 'hud.exitFullscreen') : `${tr(lang, 'hud.fullscreen')} F11`}
        </button>
      </div>
    </div>
  );
}

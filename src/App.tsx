import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BENCHMARK_DRILLS,
  BUILTIN_PLAYLISTS,
  BUILTIN_SCENARIOS,
  DEFAULT_SETTINGS,
  IDLE_COMPREHENSIVE_STATE,
  advanceComprehensiveSession,
  advancePlaylistSession,
  canTriggerCommandPalette,
  canTriggerImmersionToggle,
  clearAllLocalData,
  createComprehensiveSession,
  createHudStore,
  createPlaylistRun,
  createTunerSession,
  decodeCustomPreaimOverlay,
  decodeScenarioShareCode,
  encodeCustomPreaimOverlay,
  ensurePreaimRouteLoaded,
  exportFullBackup,
  exportRunsToCsv,
  getScenarioGameplaySyncKey,
  getTunerTrialOverrides,
  hasScenarioShareHash,
  isPreaimRouteLoaded,
  loadCustomAudio,
  loadCustomPlaylists,
  loadCustomPreaimOverlays,
  loadCustomScenarios,
  loadFavorites,
  loadHistory,
  loadRecent,
  loadScenarioTweaks,
  loadSettings,
  localizePlaylist,
  localizeScenario,
  markComprehensiveRetry,
  markPlaylistRetry,
  parseSeedChallengeHash,
  parseValorantCrosshairCode,
  prefetchAllPreaimPacksIdle,
  recordComprehensiveRun,
  recordPlaylistStepRun,
  recordTunerTrial,
  resolveEffectiveScene,
  saveCustomAudio,
  saveCustomPlaylists,
  saveCustomPreaimOverlays,
  saveCustomScenarios,
  saveFavorites,
  saveHistory,
  saveRecent,
  saveScenarioTweaks,
  saveSettings,
  submitTunerChoice,
  tr,
  validateAndParseFullBackup,
} from './core/appCore';
import type {
  ActiveModal,
  ActivePlaylistRun,
  ActivePlaylistStep,
  AppSettings,
  AudioSettings,
  ComprehensiveSessionState,
  CustomAudioMap,
  CustomAudioSlot,
  CustomPreaimAngleInput,
  CustomPreaimRouteOverlay,
  EngineRunOverrides,
  FlashAgentType,
  FlashSoundStyle,
  GameId,
  GunSoundStyle,
  HitSoundPreset,
  MeleeWeaponStyle,
  PeripheralProfile,
  PreaimRouteId,
  PreaimThreatLevel,
  QuickTweak,
  RunTelemetry,
  ScenarioConfig,
  ScopeInputMode,
  ShellShortcutContext,
  TrainingPlaylist,
  TunerMode,
  TunerSessionState,
  UiThemeId,
} from './core/appCore';
import { AimEngine } from './engine';
import { ChunkErrorBoundary } from './components/common/ChunkErrorBoundary';
// Eager: the palette has to own keyboard focus in the same frame that its hotkey is pressed.
import { CommandPaletteModal } from './components/modals/CommandPaletteModal';
import type { PaletteToolAction } from './components/modals/commandPaletteIndex';
import { formatGameName } from './components/modals/modalLocale';
// Eager: the first launch of the installed app may be offline, and only entry bundles are precached.
import { OnboardingModal } from './components/modals/OnboardingModal';
import {
  LeftSidebar,
  RightSidebar,
  TopBar,
  ViewportFooterMeta,
  ViewportHud,
  ViewportLockShield,
} from './components/shell';
import type { SidebarFilter } from './components/shell';

// Code-split every other modal dialog so the initial 3D shooting range loads fast
const SettingsModal = lazy(() =>
  import('./components/modals/settings/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const LibraryModal = lazy(() =>
  import('./components/modals/LibraryModal').then((m) => ({ default: m.LibraryModal })),
);
const ScenarioEditorModal = lazy(() =>
  import('./components/modals/ScenarioEditorModal').then((m) => ({
    default: m.ScenarioEditorModal,
  })),
);
const TunerModal = lazy(() =>
  import('./components/modals/TunerModal').then((m) => ({ default: m.TunerModal })),
);
const FlashModal = lazy(() =>
  import('./components/modals/FlashModal').then((m) => ({ default: m.FlashModal })),
);
const ConverterModal = lazy(() =>
  import('./components/modals/ConverterModal').then((m) => ({ default: m.ConverterModal })),
);
const RunResultModal = lazy(() =>
  import('./components/modals/RunResultModal').then((m) => ({ default: m.RunResultModal })),
);
const ComprehensiveResultModal = lazy(() =>
  import('./components/modals/ComprehensiveResultModal').then((m) => ({
    default: m.ComprehensiveResultModal,
  })),
);
const PlaylistsModal = lazy(() =>
  import('./components/modals/PlaylistsModal').then((m) => ({ default: m.PlaylistsModal })),
);
const PlaylistResultModal = lazy(() =>
  import('./components/modals/PlaylistResultModal').then((m) => ({
    default: m.PlaylistResultModal,
  })),
);
const HistoryModal = lazy(() =>
  import('./components/modals/HistoryModal').then((m) => ({ default: m.HistoryModal })),
);
const TrendModal = lazy(() =>
  import('./components/modals/TrendModal').then((m) => ({ default: m.TrendModal })),
);
const MetricsInfoModal = lazy(() =>
  import('./components/modals/MetricsInfoModal').then((m) => ({ default: m.MetricsInfoModal })),
);
const RankCardModal = lazy(() =>
  import('./components/modals/RankCardModal').then((m) => ({ default: m.RankCardModal })),
);
const ThemeStudioModal = lazy(() =>
  import('./components/modals/ThemeStudioModal').then((m) => ({ default: m.ThemeStudioModal })),
);

const PREAIM_SCENARIO_ID = 'preaim-peek';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getBestScoreForScenario(history: RunTelemetry[], scenarioId: string): number | null {
  let best: number | null = null;
  for (const r of history) {
    if (r.scenarioId === scenarioId && (best === null || r.score > best)) {
      best = r.score;
    }
  }
  return best;
}

const CORE_ERRORS_EN: ReadonlyArray<[RegExp, string]> = [
  [/^浏览器本地存储空间已满$/, 'browser storage is full'],
  [/^本地写入失败 \(([\w ]+)\)$/, 'local write failed ($1)'],
  [/^JSON 语法解析失败.*$/, 'the file is not valid JSON'],
  [/^根节点必须是 JSON 对象$/, 'the root must be a JSON object'],
  [/^不支持的备份版本 version=([\w.-]*)$/, 'unsupported backup version "$1"'],
  [/^字段 ([\w.]+) 类型错误.*$/, 'field "$1" has the wrong type'],
];

/** `core/storage` reports errors in Chinese only. */
function coreErrorInEnglish(error: string | undefined): string {
  const match = CORE_ERRORS_EN.find(([pattern]) => pattern.test(error ?? ''));
  return match ? (error ?? '').replace(match[0], match[1]) : 'unexpected error';
}

function isShellFullscreen(): boolean {
  return typeof document !== 'undefined' && Boolean(document.fullscreenElement);
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable ||
    Boolean(target.closest('[data-capturing-key="true"]'))
  );
}

interface DrillOptions {
  /** Explicit run tuning; defaults to what the player last used for this drill. */
  tweak?: QuickTweak;
  disableFreeplay?: boolean;
  /** Becomes the selected route, exactly as if it had been picked in the route bar. */
  preaimRouteId?: PreaimRouteId;
  /** Limits the drill to these angles of `preaimRouteId`. */
  preaimFocusAngleIds?: readonly string[];
}

export default function App(): React.ReactElement {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [history, setHistory] = useState<RunTelemetry[]>(() => loadHistory());
  const [customScenarios, setCustomScenarios] = useState<ScenarioConfig[]>(() =>
    loadCustomScenarios(),
  );
  const [customPlaylists, setCustomPlaylists] = useState<TrainingPlaylist[]>(() =>
    loadCustomPlaylists(),
  );
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecent());
  const [scenarioTweaks, setScenarioTweaks] = useState<Record<string, QuickTweak>>(() =>
    loadScenarioTweaks(),
  );
  const [customAudio, setCustomAudio] = useState<CustomAudioMap>(() => loadCustomAudio());
  const [customPreaimOverlays, setCustomPreaimOverlays] = useState<
    Record<string, CustomPreaimRouteOverlay>
  >(() => loadCustomPreaimOverlays());
  const [preaimCheckpointIndex, setPreaimCheckpointIndex] = useState<number | null>(null);
  const [preaimFocusAngleIds, setPreaimFocusAngleIds] = useState<string[] | null>(null);

  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter>('recent');
  const [activeScenarioId, setActiveScenarioId] = useState<string>('four-target');
  const [quickTweak, setQuickTweak] = useState<QuickTweak>(() => {
    const saved = loadScenarioTweaks()['four-target'];
    return (
      saved ?? {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: loadSettings().training.defaultDurationSec,
      }
    );
  });

  const [activeModal, setActiveModal] = useState<ActiveModal>(() =>
    loadSettings().onboardingDone ? null : 'onboarding',
  );
  const [editingScenario, setEditingScenario] = useState<ScenarioConfig | null>(null);
  const [rankCardInitialTab, setRankCardInitialTab] = useState<'overview' | 'benchmarks'>(
    'overview',
  );
  /** Theme Studio hover preview. Never persisted. */
  const [previewThemeId, setPreviewThemeId] = useState<UiThemeId | null>(null);
  const [trendScenarioId, setTrendScenarioId] = useState<string>('four-target');
  const [inspectedRun, setInspectedRun] = useState<RunTelemetry | null>(null);
  const [previousBestForRun, setPreviousBestForRun] = useState<number | null>(null);
  const [lastScatterRunId, setLastScatterRunId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(isShellFullscreen);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  // Multi-drill session states governed by pure state machines in src/core/session.ts
  const [comprehensive, setComprehensive] = useState<ComprehensiveSessionState>(
    IDLE_COMPREHENSIVE_STATE,
  );
  const [activePlaylist, setActivePlaylist] = useState<ActivePlaylistRun | null>(null);
  const [tunerSession, setTunerSession] = useState<TunerSessionState | null>(null);

  // External HUD store isolates 30Hz WebGL HUD updates from root App & modal trees
  const hudStoreRef = useRef<ReturnType<typeof createHudStore> | null>(null);
  if (!hudStoreRef.current) {
    hudStoreRef.current = createHudStore(settings.training.defaultDurationSec);
  }
  const hudStore = hudStoreRef.current;

  const lang = settings.display.language;
  const allScenarios = useMemo(
    () => [...BUILTIN_SCENARIOS, ...customScenarios].map((s) => localizeScenario(s, lang)),
    [customScenarios, lang],
  );
  const allPlaylists = useMemo(
    () => [...BUILTIN_PLAYLISTS.map((p) => localizePlaylist(p, lang)), ...customPlaylists],
    [customPlaylists, lang],
  );
  const activeScenario = useMemo(
    () => allScenarios.find((s) => s.id === activeScenarioId) ?? allScenarios[0],
    [allScenarios, activeScenarioId],
  );
  const trendScenario = useMemo(
    () => allScenarios.find((s) => s.id === trendScenarioId) ?? activeScenario,
    [allScenarios, trendScenarioId, activeScenario],
  );
  const inspectedScenario = useMemo(
    () => (inspectedRun ? allScenarios.find((s) => s.id === inspectedRun.scenarioId) ?? null : null),
    [allScenarios, inspectedRun],
  );

  const effectiveThemeId: UiThemeId = previewThemeId ?? settings.display.uiTheme;
  const effectiveScene = useMemo(
    () =>
      resolveEffectiveScene(settings.scene, effectiveThemeId, settings.display.syncSceneWithTheme),
    [settings.scene, effectiveThemeId, settings.display.syncSceneWithTheme],
  );

  // Refs for fresh state inside engine callbacks and event handlers
  const settingsRef = useRef(settings);
  const historyRef = useRef(history);
  const comprehensiveRef = useRef(comprehensive);
  const playlistRef = useRef(activePlaylist);
  const tunerRef = useRef(tunerSession);
  const activeScenarioRef = useRef(activeScenario);
  const quickTweakRef = useRef(quickTweak);
  const scenarioTweaksRef = useRef(scenarioTweaks);
  const customPreaimOverlaysRef = useRef(customPreaimOverlays);
  const preaimCheckpointRef = useRef(preaimCheckpointIndex);
  const preaimFocusRef = useRef(preaimFocusAngleIds);
  const effectiveSceneRef = useRef(effectiveScene);
  settingsRef.current = settings;
  historyRef.current = history;
  comprehensiveRef.current = comprehensive;
  playlistRef.current = activePlaylist;
  tunerRef.current = tunerSession;
  activeScenarioRef.current = activeScenario;
  quickTweakRef.current = quickTweak;
  scenarioTweaksRef.current = scenarioTweaks;
  customPreaimOverlaysRef.current = customPreaimOverlays;
  preaimCheckpointRef.current = preaimCheckpointIndex;
  preaimFocusRef.current = preaimFocusAngleIds;
  effectiveSceneRef.current = effectiveScene;

  // Toast helper
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);
  /** Shows a toast in the current UI language. */
  const notify = useCallback(
    (zh: string, en: string) =>
      showToast(settingsRef.current.display.language === 'en-US' ? en : zh),
    [showToast],
  );

  // Follows the hover preview as well, so it must stay apart from persistence below
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', effectiveThemeId);
  }, [effectiveThemeId]);

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-large-font',
      settings.display.largeFont ? 'true' : 'false',
    );
    document.documentElement.lang = settings.display.language;
    document.title =
      settings.display.language === 'en-US'
        ? 'OpenAim · Open FPS Aim Lab'
        : 'OpenAim · 开源练枪室';
  }, [settings.display.language, settings.display.largeFont]);

  // Persist changes with explicit quota/error surfacing
  const initialMountRef = useRef(true);
  useEffect(() => {
    const res = saveSettings(settings);
    if (!res.ok) {
      notify(
        `设置保存失败：${res.error}`,
        `Failed to save settings: ${coreErrorInEnglish(res.error)}`,
      );
    }
  }, [settings, notify]);

  useEffect(() => {
    if (initialMountRef.current) return;
    const res = saveHistory(history);
    if (!res.ok) {
      notify(
        `训练记录保存失败：${res.error}，建议导出 JSON 备份后清理旧记录`,
        `Failed to save runs: ${coreErrorInEnglish(res.error)}. Export a JSON backup, then clear old runs`,
      );
    } else if (res.trimmedTo) {
      notify(
        `存储空间紧张，已自动保留最近 ${res.trimmedTo} 条汇总记录`,
        `Storage is nearly full · kept summaries of the latest ${res.trimmedTo} runs`,
      );
    } else if (res.compacted) {
      notify(
        '已自动压缩较早记录的轨迹曲线以节省本地存储空间',
        'Compacted the trajectories of older runs to save local storage',
      );
    }
  }, [history, notify]);

  useEffect(() => {
    if (initialMountRef.current) return;
    const res = saveCustomScenarios(customScenarios);
    if (!res.ok) {
      notify(
        `自建项目保存失败：${res.error}`,
        `Failed to save custom drills: ${coreErrorInEnglish(res.error)}`,
      );
    }
  }, [customScenarios, notify]);

  useEffect(() => {
    if (initialMountRef.current) return;
    const res = saveCustomPlaylists(customPlaylists);
    if (!res.ok) {
      notify(
        `自建清单保存失败：${res.error}`,
        `Failed to save custom playlists: ${coreErrorInEnglish(res.error)}`,
      );
    }
  }, [customPlaylists, notify]);

  useEffect(() => {
    if (initialMountRef.current) return;
    saveFavorites(favorites);
  }, [favorites]);

  useEffect(() => {
    if (initialMountRef.current) return;
    saveRecent(recentIds);
  }, [recentIds]);

  useEffect(() => {
    if (initialMountRef.current) return;
    saveScenarioTweaks(scenarioTweaks);
  }, [scenarioTweaks]);

  useEffect(() => {
    engineRef.current?.setCustomAudio(customAudio);
    if (initialMountRef.current) return;
    const res = saveCustomAudio(customAudio);
    if (!res.ok) {
      notify(
        `自定义音频保存失败：${res.error}（建议单个音频小于 300KB）`,
        `Failed to save custom audio: ${coreErrorInEnglish(res.error)} (keep each file under 300KB)`,
      );
    }
  }, [customAudio, notify]);

  useEffect(() => {
    if (initialMountRef.current) return;
    const res = saveCustomPreaimOverlays(customPreaimOverlays);
    if (!res.ok) {
      notify(
        `自定义预瞄点位保存失败：${res.error}`,
        `Failed to save custom Pre-Aim angles: ${coreErrorInEnglish(res.error)}`,
      );
    }
  }, [customPreaimOverlays, notify]);

  useEffect(() => {
    initialMountRef.current = false;
  }, []);

  // Refs change together with the state: engine calls later in the same handler read them, and a
  // leftover playlist step or tuner trial would otherwise override the drill being started.
  const exitSessions = useCallback(() => {
    comprehensiveRef.current = IDLE_COMPREHENSIVE_STATE;
    setComprehensive(IDLE_COMPREHENSIVE_STATE);
    playlistRef.current = null;
    setActivePlaylist(null);
    tunerRef.current = null;
    setTunerSession(null);
  }, []);

  // Detect shared custom scenario links (#scenario=<base64url>) & seeded challenges (#seed=<code>&drill=<id>)
  useEffect(() => {
    const checkHash = () => {
      const h = window.location.hash;
      const seedChallenge = parseSeedChallengeHash(h);
      if (seedChallenge) {
        try {
          window.history.replaceState(
            null,
            '',
            `${window.location.pathname}${window.location.search}`,
          );
        } catch {
          // Ignore history restriction
        }
        const targetScen =
          (seedChallenge.scenarioId
            ? allScenarios.find((s) => s.id === seedChallenge.scenarioId)
            : null) ?? activeScenarioRef.current;
        const baseTweak = scenarioTweaksRef.current[targetScen.id];
        const nextTweak: QuickTweak = {
          sizeMultiplier: baseTweak?.sizeMultiplier ?? 1,
          speedMultiplier: baseTweak?.speedMultiplier ?? 1,
          durationSec:
            baseTweak?.durationSec ??
            targetScen.defaultDurationSec ??
            settingsRef.current.training.defaultDurationSec,
          forceCounterStrafe: baseTweak?.forceCounterStrafe,
          adaptiveSize: baseTweak?.adaptiveSize,
          seedCode: seedChallenge.seedCode,
        };
        exitSessions();
        setActiveScenarioId(targetScen.id);
        setQuickTweak(nextTweak);
        setScenarioTweaks((map) => ({ ...map, [targetScen.id]: nextTweak }));
        syncedScenarioJsonRef.current = JSON.stringify(targetScen);
        syncedTweakJsonRef.current = JSON.stringify(nextTweak);
        engineRef.current?.setScenario(targetScen, nextTweak);
        notify(
          `已载入同种子挑战「${targetScen.name}」· 种子 ${seedChallenge.seedCode}`,
          `Loaded Seed Challenge "${targetScen.name}" · Seed ${seedChallenge.seedCode}`,
        );
        return;
      }

      if (!hasScenarioShareHash(h)) return;
      const decoded = decodeScenarioShareCode(h);
      // Clear hash without adding history spam
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } catch {
        // Ignore history restriction
      }
      if (!decoded) {
        notify('分享链接无效或已损坏，已忽略', 'Ignored an invalid or corrupted share link');
        return;
      }
      setEditingScenario(decoded);
      setActiveModal('editor');
      notify(
        `已载入分享项目「${decoded.name}」，点击保存即可加入项目库`,
        `Loaded shared drill "${decoded.name}" · save it to add it to your library`,
      );
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, [allScenarios, exitSessions, notify]);

  const shellRootRef = useRef<HTMLDivElement | null>(null);
  const viewportFrameRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AimEngine | null>(null);
  const syncedScenarioJsonRef = useRef<string>('');
  const syncedTweakJsonRef = useRef<string>('');

  const syncEngineScenarioNow = useCallback((scen: ScenarioConfig, tw: QuickTweak) => {
    syncedScenarioJsonRef.current = getScenarioGameplaySyncKey(scen);
    syncedTweakJsonRef.current = JSON.stringify(tw);
    engineRef.current?.setScenario(scen, tw);
  }, []);

  /** The active playlist step, provided that it is the one that loads `scenarioId`. */
  const getPlaylistStep = useCallback((scenarioId: string): ActivePlaylistStep | null => {
    const pl = playlistRef.current;
    const step = pl && !pl.completed ? pl.expandedQueue[pl.currentIndex] : undefined;
    return step?.scenarioId === scenarioId ? step : null;
  }, []);

  const getEffectivePreaimRouteId = useCallback(
    (scenarioId: string): PreaimRouteId =>
      getPlaylistStep(scenarioId)?.preaimRouteId ?? settingsRef.current.training.preaimRouteId,
    [getPlaylistStep],
  );

  const isInTimedSession = useCallback((): boolean => {
    const comp = comprehensiveRef.current;
    const pl = playlistRef.current;
    return (comp.active && !comp.completed) || Boolean(pl && !pl.completed);
  }, []);

  const applyStandardOverrides = useCallback(
    (scenarioId: string, disableFreeplay: boolean) => {
      const step = getPlaylistStep(scenarioId);
      const inPlaylistStep = step !== null;
      const savedCustomAngles = inPlaylistStep
        ? null
        : (customPreaimOverlaysRef.current[settingsRef.current.training.preaimRouteId]?.angles ??
          null);
      const ov: EngineRunOverrides = {
        baseSens: null,
        sniperMult: null,
        forcedWeapon: step?.weaponOverride ?? null,
        requireScope: false,
        disableFreeplay,
        pbTargetScore: getBestScoreForScenario(historyRef.current, scenarioId),
        preaimRouteId: step?.preaimRouteId ?? null,
        preaimSpawnMode: step?.preaimSpawnMode ?? null,
        preaimThreatLevel: step?.preaimThreatLevel ?? null,
        preaimCheckpointIndex: step ? null : preaimCheckpointRef.current,
        preaimFocusAngleIds: step ? null : preaimFocusRef.current,
        customPreaimAngles:
          savedCustomAngles && savedCustomAngles.length > 0 ? savedCustomAngles : null,
        flashEnabledOverride: step?.flashEnabledOverride ?? null,
        goalReps: step?.goalReps ?? null,
        goalKills: step?.goalKills ?? null,
        disableCustomPreaimRecorder: inPlaylistStep,
      };
      engineRef.current?.setRunOverrides(ov);
    },
    [getPlaylistStep],
  );

  /** Playlist steps always play the official angles, so saved custom ones stay out of them. */
  const syncSavedPreaimAngles = useCallback((routeId: PreaimRouteId) => {
    if (playlistRef.current && !playlistRef.current.completed) return;
    const saved = customPreaimOverlaysRef.current[routeId]?.angles ?? null;
    engineRef.current?.setCustomPreaimAngles(saved && saved.length > 0 ? saved : null);
  }, []);

  const clearPreaimSelection = useCallback(() => {
    preaimCheckpointRef.current = null;
    setPreaimCheckpointIndex(null);
    preaimFocusRef.current = null;
    setPreaimFocusAngleIds(null);
  }, []);

  const preaimLoadGenRef = useRef(0);
  /**
   * Returns true when the route's map pack is loaded. Otherwise starts loading it and returns false;
   * the engine shows its loading state until the pack arrives, and the player then presses Start,
   * because pointer lock needs a fresh user gesture.
   */
  const ensureRouteReady = useCallback(
    (routeId: PreaimRouteId): boolean => {
      // Also bumped when the route is ready: a slower load of the previous route is superseded too.
      const gen = ++preaimLoadGenRef.current;
      if (isPreaimRouteLoaded(routeId)) {
        // A background prefetch registers packs without telling the engine, which may still show the
        // waiting floor. This builds the map in that case and leaves an already built one alone.
        engineRef.current?.notifyPreaimRouteLoaded(routeId);
        return true;
      }
      engineRef.current?.setPreaimRouteLoadingState(true, null);
      void ensurePreaimRouteLoaded(routeId).then(
        () => {
          if (gen !== preaimLoadGenRef.current) return;
          // Saved custom angles, focus and checkpoint may have changed during the download.
          const scen = activeScenarioRef.current;
          if (scen.arena === 'preaim_corridor') {
            applyStandardOverrides(scen.id, isInTimedSession());
          }
          engineRef.current?.notifyPreaimRouteLoaded(routeId);
        },
        () => {
          if (gen !== preaimLoadGenRef.current) return;
          const message =
            settingsRef.current.display.language === 'en-US'
              ? 'The 3D map sector failed to load. Check your connection and press Start to retry'
              : '3D 地图扇区加载失败，请检查网络后点击开始重试';
          engineRef.current?.setPreaimRouteLoadingState(false, message);
          showToast(message);
        },
      );
      return false;
    },
    [applyStandardOverrides, isInTimedSession, showToast],
  );

  /** Starts the loaded drill inside the user gesture, unless its map pack still has to load. */
  const startEngineRun = useCallback(
    (scen: ScenarioConfig): boolean => {
      if (
        scen.arena === 'preaim_corridor' &&
        !ensureRouteReady(getEffectivePreaimRouteId(scen.id))
      ) {
        notify(
          '正在加载 3D 地图扇区，加载完成后点击开始',
          'Loading the 3D map sector · press Start once it is ready',
        );
        return false;
      }
      engineRef.current?.start();
      return true;
    },
    [ensureRouteReady, getEffectivePreaimRouteId, notify],
  );

  const pushRecent = useCallback((id: string) => {
    setRecentIds((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 12));
  }, []);

  const inspectHistoricalRun = useCallback((run: RunTelemetry) => {
    const priorBest = historyRef.current
      .filter((r) => r.scenarioId === run.scenarioId && r.id !== run.id && r.timestamp < run.timestamp)
      .reduce<number | null>((best, r) => (best === null || r.score > best ? r.score : best), null);
    setInspectedRun(run);
    setPreviousBestForRun(priorBest);
    setActiveModal('run_result');
  }, []);

  const handleRunComplete = useCallback((rawRun: RunTelemetry) => {
    const mouseTag = settingsRef.current.peripherals.mouse.trim();
    const run: RunTelemetry = {
      ...rawRun,
      peripheralTag: mouseTag || rawRun.peripheralTag,
    };

    const prevBest = getBestScoreForScenario(historyRef.current, run.scenarioId);

    // 1. Active blind-test tuner trial (only consume if scenarioId matches!)
    const t = tunerRef.current;
    if (t && (t.stage === 'trial_a' || t.stage === 'trial_b') && run.scenarioId === t.scenarioId) {
      const updated = recordTunerTrial(t, run);
      setTunerSession(updated);
      engineRef.current?.setRunOverrides(null);
      engineRef.current?.stopToIdle();
      setActiveModal('tuner');
      return;
    }

    // Record normal / playlist / comprehensive runs to local history
    setHistory((prev) => [run, ...prev].slice(0, 300));
    setPreviousBestForRun(prevBest);
    setInspectedRun(run);
    setLastScatterRunId(
      (hudStore.getSnapshot().scatterPointCount ?? 0) > 0 ? run.id : null,
    );

    // 2. Comprehensive 5-item session (cursor stays at currentIndex until explicit advance!)
    const comp = comprehensiveRef.current;
    if (comp.active && !comp.completed) {
      const { next, allDone } = recordComprehensiveRun(comp, run);
      setComprehensive(next);
      setActiveModal(allDone ? 'comprehensive_result' : 'run_result');
      return;
    }

    // 3. Training playlist session (cursor stays at currentIndex until explicit advance!)
    const pl = playlistRef.current;
    if (pl && !pl.completed) {
      const { next, allDone } = recordPlaylistStepRun(pl, run);
      setActivePlaylist(next);
      setActiveModal(allDone ? 'playlist_result' : 'run_result');
      return;
    }

    setActiveModal('run_result');
  }, []);

  // Mount Three.js engine once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    syncedScenarioJsonRef.current = getScenarioGameplaySyncKey(activeScenarioRef.current);
    syncedTweakJsonRef.current = JSON.stringify(quickTweakRef.current);
    const engine = new AimEngine(
      host,
      { ...settingsRef.current, scene: effectiveSceneRef.current },
      activeScenarioRef.current,
      quickTweakRef.current,
      {
        onHudUpdate: (snapshot) => hudStore.setSnapshot(snapshot),
        onRunComplete: handleRunComplete,
        onCustomPreaimAnglesChange: (
          routeId: PreaimRouteId,
          angles: CustomPreaimAngleInput[],
        ) => {
          // Playlist steps play the official angles, so a list recorded there lacks the saved ones.
          if (playlistRef.current && !playlistRef.current.completed) return;
          setCustomPreaimOverlays((prev) => {
            const next: Record<string, CustomPreaimRouteOverlay> = {
              ...prev,
              [routeId]: {
                routeId,
                name: prev[routeId]?.name ?? `${routeId} Custom`,
                updatedAt: Date.now(),
                angles,
              },
            };
            customPreaimOverlaysRef.current = next;
            return next;
          });
        },
      },
    );
    const initialCustomAngles =
      customPreaimOverlaysRef.current[settingsRef.current.training.preaimRouteId]?.angles ?? null;
    engine.setRunOverrides({
      pbTargetScore: getBestScoreForScenario(historyRef.current, activeScenarioRef.current.id),
      customPreaimAngles:
        initialCustomAngles && initialCustomAngles.length > 0 ? initialCustomAngles : null,
    });
    engine.setCustomAudio(customAudio);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync settings into live engine (and restore saved custom overlay when switching Pre-Aim routes)
  const lastSyncedRouteRef = useRef<PreaimRouteId>(settings.training.preaimRouteId);
  useEffect(() => {
    const routeId = settings.training.preaimRouteId;
    const routeChanged = lastSyncedRouteRef.current !== routeId;
    lastSyncedRouteRef.current = routeId;
    engineRef.current?.updateSettings({ ...settings, scene: effectiveScene });
    if (routeChanged) {
      clearPreaimSelection();
      syncSavedPreaimAngles(routeId);
    }
    // A palette change without a settings change is a hover preview, which the next effect handles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, clearPreaimSelection, syncSavedPreaimAngles]);

  // Theme Studio live preview. Ending it makes `effectiveScene` the saved palette again.
  useEffect(() => {
    engineRef.current?.previewSceneColors(effectiveScene);
  }, [effectiveScene]);

  useEffect(() => {
    if (activeModal !== 'theme_studio' && previewThemeId !== null) setPreviewThemeId(null);
  }, [activeModal, previewThemeId]);

  /** Selects a route in the engine right away, so a run can start within the same user gesture. */
  const commitPreaimRoute = useCallback(
    (routeId: PreaimRouteId) => {
      clearPreaimSelection();
      const current = settingsRef.current;
      const next: AppSettings = {
        ...current,
        training: { ...current.training, preaimRouteId: routeId },
      };
      settingsRef.current = next;
      setSettings((prev) => ({
        ...prev,
        training: { ...prev.training, preaimRouteId: routeId },
      }));
      lastSyncedRouteRef.current = routeId;
      engineRef.current?.updateSettings({ ...next, scene: effectiveSceneRef.current });
    },
    [clearPreaimSelection],
  );

  // Sync scenario changes ONLY when gameplay config changed (ignores pure localized display strings!)
  useEffect(() => {
    const nextKey = getScenarioGameplaySyncKey(activeScenario);
    if (syncedScenarioJsonRef.current === nextKey) {
      engineRef.current?.syncScenarioMetadata(activeScenario);
      return;
    }
    syncedScenarioJsonRef.current = nextKey;
    syncedTweakJsonRef.current = JSON.stringify(quickTweakRef.current);
    engineRef.current?.setScenario(activeScenario, quickTweakRef.current);
    const activeTuner = tunerRef.current;
    if (activeTuner && (activeTuner.stage === 'trial_a' || activeTuner.stage === 'trial_b')) {
      const which = activeTuner.stage === 'trial_b' ? 'B' : 'A';
      engineRef.current?.setRunOverrides(getTunerTrialOverrides(activeTuner, which));
    } else {
      applyStandardOverrides(activeScenario.id, isInTimedSession());
    }
  }, [activeScenario, applyStandardOverrides, isInTimedSession]);

  // What the player actually gets: the overrides of the active playlist step, then the settings.
  const currentPlaylistStep =
    activePlaylist && !activePlaylist.completed
      ? activePlaylist.expandedQueue[activePlaylist.currentIndex]
      : undefined;
  const activePlaylistStep =
    currentPlaylistStep?.scenarioId === activeScenario.id ? currentPlaylistStep : undefined;
  const effectivePreaimRouteId =
    activePlaylistStep?.preaimRouteId ?? settings.training.preaimRouteId;
  const effectivePreaimSpawnMode =
    activePlaylistStep?.preaimSpawnMode ?? settings.training.preaimSpawnMode;
  const effectivePreaimThreatLevel =
    activePlaylistStep?.preaimThreatLevel ?? settings.training.preaimThreatLevel ?? 'off';

  // Load the map pack of the selected route. Must run after the settings and scenario syncs above.
  useEffect(() => {
    if (activeScenario.arena === 'preaim_corridor') {
      ensureRouteReady(effectivePreaimRouteId);
    } else {
      // The player left Pre-Aim: a pending load may finish, but must not report anything anymore.
      preaimLoadGenRef.current += 1;
    }
  }, [activeScenario.arena, effectivePreaimRouteId, ensureRouteReady]);

  // Warm the remaining map packs once the shell is interactive
  useEffect(() => {
    let cancelPrefetch: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      cancelPrefetch = prefetchAllPreaimPacksIdle();
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      cancelPrefetch?.();
    };
  }, []);

  // Non-destructive live quickTweak sync (never resets an active/paused run!)
  useEffect(() => {
    const twJson = JSON.stringify(quickTweak);
    if (syncedTweakJsonRef.current === twJson) return;
    syncedTweakJsonRef.current = twJson;
    engineRef.current?.updateQuickTweak(quickTweak);
  }, [quickTweak]);

  // Capture browser PWA install prompt when eligible
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferredInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(isShellFullscreen());
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    // The whole shell goes fullscreen: modals and toasts outside the fullscreen element are invisible
    const el = shellRootRef.current ?? viewportFrameRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const isInspectingActiveCompRun = useMemo(
    () =>
      Boolean(
        inspectedRun &&
          comprehensive.active &&
          !comprehensive.completed &&
          comprehensive.pendingAdvance &&
          comprehensive.runs[comprehensive.currentIndex]?.id === inspectedRun.id,
      ),
    [comprehensive, inspectedRun],
  );
  const isInspectingActivePlaylistRun = useMemo(
    () =>
      Boolean(
        inspectedRun &&
          activePlaylist &&
          !activePlaylist.completed &&
          activePlaylist.pendingAdvance &&
          activePlaylist.runs[activePlaylist.currentIndex]?.id === inspectedRun.id,
      ),
    [activePlaylist, inspectedRun],
  );

  // Retry currently inspected/loaded run without advancing continuous session cursor
  const retryCurrentStep = useCallback(() => {
    setActiveModal(null);
    const comp = comprehensiveRef.current;
    const pl = playlistRef.current;
    if (
      comp.active &&
      !comp.completed &&
      inspectedRun &&
      comp.runs[comp.currentIndex]?.id === inspectedRun.id
    ) {
      setComprehensive(markComprehensiveRetry(comp));
      applyStandardOverrides(activeScenarioRef.current.id, true);
      startEngineRun(activeScenarioRef.current);
      return;
    }
    if (
      pl &&
      !pl.completed &&
      inspectedRun &&
      pl.runs[pl.currentIndex]?.id === inspectedRun.id
    ) {
      const retried = markPlaylistRetry(pl);
      playlistRef.current = retried;
      setActivePlaylist(retried);
      applyStandardOverrides(activeScenarioRef.current.id, true);
      startEngineRun(activeScenarioRef.current);
      return;
    }
    // Retrying any historical run (even with the same scenarioId) must exit active continuous/tuner sessions
    // so the replay cannot overwrite the active session step or be hijacked into blind tuning.
    exitSessions();
    if (inspectedRun && inspectedRun.scenarioId !== activeScenarioRef.current.id) {
      const scen = allScenarios.find((s) => s.id === inspectedRun.scenarioId);
      if (scen) {
        setActiveScenarioId(scen.id);
        const tw: QuickTweak = {
          sizeMultiplier: 1,
          speedMultiplier: 1,
          durationSec: scen.defaultDurationSec,
        };
        setQuickTweak(tw);
        syncEngineScenarioNow(scen, tw);
        applyStandardOverrides(scen.id, false);
        startEngineRun(scen);
        return;
      }
    }
    applyStandardOverrides(activeScenarioRef.current.id, false);
    startEngineRun(activeScenarioRef.current);
  }, [
    allScenarios,
    applyStandardOverrides,
    exitSessions,
    inspectedRun,
    startEngineRun,
    syncEngineScenarioNow,
  ]);

  /**
   * Leaves a finished playlist or benchmark. The engine still holds the overrides of the last step
   * and would keep showing its route, weapon and threat under the player's own settings.
   */
  const leaveFinishedSession = useCallback(
    (nextModal: ActiveModal) => {
      exitSessions();
      const scen = activeScenarioRef.current;
      applyStandardOverrides(scen.id, false);
      if (scen.arena === 'preaim_corridor') {
        ensureRouteReady(settingsRef.current.training.preaimRouteId);
      }
      setActiveModal(nextModal);
      engineRef.current?.stopToIdle();
    },
    [applyStandardOverrides, ensureRouteReady, exitSessions],
  );

  // Dismiss result modal cleanly back to idle (prevents stuck `phase === 'finished'`)
  const dismissRunResult = useCallback(() => {
    // Also reached from a finished playlist, by inspecting one of its runs.
    if (playlistRef.current?.completed || comprehensiveRef.current.completed) {
      leaveFinishedSession(null);
      return;
    }
    setActiveModal(null);
    if (hudStore.getSnapshot().phase === 'finished') {
      engineRef.current?.stopToIdle();
    }
  }, [hudStore, leaveFinishedSession]);

  const toggleImmersionMode = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      display: { ...prev.display, immersionMode: !prev.display.immersionMode },
    }));
  }, []);

  // Global shell hotkeys: F11, R retry on the result modal, command palette, immersion mode.
  // Registered for the capture phase, so that a handled key never reaches the engine's own listener.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11' && e.cancelable) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      const restartCode = settingsRef.current.controls.keybinds.restart;
      const isCommandChord =
        (e.ctrlKey || e.metaKey || e.altKey) && !/^(?:Control|Meta|Alt)/.test(restartCode);
      if (
        activeModal === 'run_result' &&
        e.code === restartCode &&
        !isCommandChord &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        // The retry starts a countdown synchronously; the engine would restart it for the same key.
        e.stopImmediatePropagation();
        retryCurrentStep();
        return;
      }

      const isPaletteKey = e.code === 'KeyK';
      if (!isPaletteKey && e.code !== 'Backslash') return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (e.isComposing) return;
      const { phase, pointerLocked } = hudStore.getSnapshot();
      const shortcutCtx: ShellShortcutContext = {
        phase,
        pointerLocked,
        activeModal,
        isEditableTarget: isEditableEventTarget(e.target),
      };
      const admitted = isPaletteKey
        ? canTriggerCommandPalette(shortcutCtx)
        : canTriggerImmersionToggle(shortcutCtx);
      if (!admitted) return;
      // Key repeats never toggle, but are still swallowed: Ctrl+K also focuses the browser's search.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (isPaletteKey) {
        setActiveModal((m) => (m === 'command_palette' ? null : 'command_palette'));
      } else {
        toggleImmersionMode();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeModal, hudStore, retryCurrentStep, toggleFullscreen, toggleImmersionMode]);

  /** Loads a standalone drill into the idle range, leaving any session that was in progress. */
  const loadDrill = useCallback(
    (scen: ScenarioConfig, options: DrillOptions = {}) => {
      exitSessions();
      if (options.preaimRouteId) {
        commitPreaimRoute(options.preaimRouteId);
        if (options.preaimFocusAngleIds) {
          preaimFocusRef.current = [...options.preaimFocusAngleIds];
          setPreaimFocusAngleIds(preaimFocusRef.current);
        }
      }
      const tweak: QuickTweak = options.tweak ??
        scenarioTweaksRef.current[scen.id] ?? {
          sizeMultiplier: 1,
          speedMultiplier: 1,
          durationSec:
            scen.defaultDurationSec ?? settingsRef.current.training.defaultDurationSec,
        };
      setActiveScenarioId(scen.id);
      pushRecent(scen.id);
      setQuickTweak(tweak);
      syncEngineScenarioNow(scen, tweak);
      applyStandardOverrides(scen.id, options.disableFreeplay ?? false);
    },
    [applyStandardOverrides, commitPreaimRoute, exitSessions, pushRecent, syncEngineScenarioNow],
  );

  const selectScenario = useCallback(
    (id: string) => {
      const scen = allScenarios.find((s) => s.id === id);
      if (scen) loadDrill(scen);
    },
    [allScenarios, loadDrill],
  );

  /** Closes the active modal and loads a drill. Returns whether a run was started. */
  const launchDrill = useCallback(
    (scenarioId: string, playImmediately: boolean, options?: DrillOptions): boolean => {
      const scen = allScenarios.find((s) => s.id === scenarioId);
      if (!scen) return false;
      setActiveModal(null);
      loadDrill(scen, options);
      return playImmediately && startEngineRun(scen);
    },
    [allScenarios, loadDrill, startEngineRun],
  );
  const playDrill = useCallback(
    (scenarioId: string) => {
      launchDrill(scenarioId, true);
    },
    [launchDrill],
  );

  // Explicit step advancement for Comprehensive / Playlist (shared by RunResultModal AND idle HUD CTA!)
  const continueActiveSession = useCallback(() => {
    const comp = comprehensiveRef.current;
    if (comp.active && !comp.completed) {
      const { next, nextScenarioId } = advanceComprehensiveSession(comp);
      comprehensiveRef.current = next;
      setComprehensive(next);
      if (!nextScenarioId) return;
      const scen = allScenarios.find((s) => s.id === nextScenarioId);
      if (!scen) return;
      const tw: QuickTweak = {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: settingsRef.current.training.defaultDurationSec || 30,
      };
      setActiveScenarioId(scen.id);
      pushRecent(scen.id);
      setQuickTweak(tw);
      setActiveModal(null);
      syncEngineScenarioNow(scen, tw);
      applyStandardOverrides(scen.id, true);
      startEngineRun(scen);
      return;
    }

    const pl = playlistRef.current;
    if (pl && !pl.completed) {
      const { next, nextStep } = advancePlaylistSession(pl);
      playlistRef.current = next;
      setActivePlaylist(next);
      if (!nextStep) return;
      const scen = allScenarios.find((s) => s.id === nextStep.scenarioId);
      if (!scen) return;
      const tw: QuickTweak = {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: nextStep.durationSec,
      };
      setActiveScenarioId(scen.id);
      pushRecent(scen.id);
      setQuickTweak(tw);
      setActiveModal(null);
      syncEngineScenarioNow(scen, tw);
      applyStandardOverrides(scen.id, true);
      startEngineRun(scen);
    }
  }, [allScenarios, applyStandardOverrides, pushRecent, startEngineRun, syncEngineScenarioNow]);

  // Start actions
  const startSingle = useCallback(() => {
    setActiveModal(null);
    const t = tunerRef.current;
    if (t && (t.stage === 'trial_a' || t.stage === 'trial_b')) {
      const which = t.stage === 'trial_a' ? 'A' : 'B';
      const scen = allScenarios.find((s) => s.id === t.scenarioId) ?? activeScenarioRef.current;
      const tw: QuickTweak = {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: t.trialDurationSec,
      };
      if (activeScenarioRef.current.id !== scen.id) {
        setActiveScenarioId(scen.id);
        setQuickTweak(tw);
        syncEngineScenarioNow(scen, tw);
      }
      engineRef.current?.setRunOverrides(getTunerTrialOverrides(t, which));
      startEngineRun(scen);
      return;
    }

    const comp = comprehensiveRef.current;
    if (comp.active && !comp.completed && comp.pendingAdvance) {
      continueActiveSession();
      return;
    }
    const pl = playlistRef.current;
    if (pl && !pl.completed && pl.pendingAdvance) {
      continueActiveSession();
      return;
    }

    applyStandardOverrides(activeScenarioRef.current.id, isInTimedSession());
    startEngineRun(activeScenarioRef.current);
  }, [
    allScenarios,
    applyStandardOverrides,
    continueActiveSession,
    isInTimedSession,
    startEngineRun,
    syncEngineScenarioNow,
  ]);

  const startComprehensive = useCallback(() => {
    exitSessions();
    const nextComp = createComprehensiveSession();
    comprehensiveRef.current = nextComp;
    setComprehensive(nextComp);
    const firstId = nextComp.scenarioIds[0];
    setActiveScenarioId(firstId);
    pushRecent(firstId);
    const firstScen = allScenarios.find((s) => s.id === firstId) ?? BUILTIN_SCENARIOS[0];
    const nextTweak: QuickTweak = {
      sizeMultiplier: 1,
      speedMultiplier: 1,
      durationSec: settingsRef.current.training.defaultDurationSec || 30,
    };
    setQuickTweak(nextTweak);
    setActiveModal(null);
    syncEngineScenarioNow(firstScen, nextTweak);
    applyStandardOverrides(firstScen.id, true);
    startEngineRun(firstScen);
  }, [
    allScenarios,
    applyStandardOverrides,
    exitSessions,
    pushRecent,
    startEngineRun,
    syncEngineScenarioNow,
  ]);

  const startPlaylist = useCallback(
    (playlist: TrainingPlaylist) => {
      if (playlist.id === 'pl-comprehensive') {
        startComprehensive();
        return;
      }
      const nextRun = createPlaylistRun(playlist, allScenarios);
      if (!nextRun) {
        notify('清单内暂无有效训练项目', 'This playlist has no playable drills');
        return;
      }
      exitSessions();
      playlistRef.current = nextRun;
      setActivePlaylist(nextRun);
      const first = nextRun.expandedQueue[0];
      const firstScen = allScenarios.find((s) => s.id === first.scenarioId) ?? BUILTIN_SCENARIOS[0];
      const nextTweak: QuickTweak = {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: first.durationSec,
      };
      setActiveScenarioId(first.scenarioId);
      pushRecent(first.scenarioId);
      setQuickTweak(nextTweak);
      setActiveModal(null);
      syncEngineScenarioNow(firstScen, nextTweak);
      applyStandardOverrides(firstScen.id, true);
      startEngineRun(firstScen);
    },
    [
      allScenarios,
      applyStandardOverrides,
      exitSessions,
      notify,
      pushRecent,
      startComprehensive,
      startEngineRun,
      syncEngineScenarioNow,
    ],
  );

  // Next step label for RunResultModal (only shown when viewing the active session's just-completed step)
  const nextStepLabel = useMemo(() => {
    const isEn = settings.display.language === 'en-US';
    if (
      isInspectingActiveCompRun &&
      comprehensive.currentIndex + 1 < comprehensive.scenarioIds.length
    ) {
      const nextIdx = comprehensive.currentIndex + 1;
      const nextId = comprehensive.scenarioIds[nextIdx];
      const scen = allScenarios.find((s) => s.id === nextId);
      const title = scen?.name ?? nextId;
      return isEn
        ? `Next: ${title} (${nextIdx + 1}/${comprehensive.scenarioIds.length})`
        : `下一项：${title} (${nextIdx + 1}/${comprehensive.scenarioIds.length})`;
    }
    if (
      isInspectingActivePlaylistRun &&
      activePlaylist &&
      activePlaylist.currentIndex + 1 < activePlaylist.expandedQueue.length
    ) {
      const nextIdx = activePlaylist.currentIndex + 1;
      const step = activePlaylist.expandedQueue[nextIdx];
      return isEn
        ? `Next: ${step.label} (${nextIdx + 1}/${activePlaylist.expandedQueue.length})`
        : `下一项：${step.label} (${nextIdx + 1}/${activePlaylist.expandedQueue.length})`;
    }
    return null;
  }, [
    activePlaylist,
    allScenarios,
    comprehensive,
    isInspectingActiveCompRun,
    isInspectingActivePlaylistRun,
    settings.display.language,
  ]);

  const cancelSession = useCallback(() => {
    exitSessions();
    applyStandardOverrides(activeScenarioRef.current.id, false);
    engineRef.current?.stopToIdle();
    notify('已退出当前连续训练流程', 'Exited active training session');
  }, [applyStandardOverrides, exitSessions, notify]);

  // Settings update helpers
  const updateActiveSens = useCallback((sens: number) => {
    const safe = Math.round(Math.max(0.005, Math.min(50, sens)) * 1000) / 1000;
    setSettings((prev) => ({
      ...prev,
      game: {
        ...prev.game,
        sensByGame: {
          ...prev.game.sensByGame,
          [prev.game.activeGame]: safe,
        },
      },
    }));
  }, []);

  const updateAudioQuick = useCallback(
    (patch: Partial<Pick<AudioSettings, 'master' | 'gunshot' | 'hitKill'>>) => {
      setSettings((prev) => ({
        ...prev,
        audio: {
          ...prev.audio,
          ...patch,
        },
      }));
    },
    [],
  );

  const updateDpi = useCallback((dpi: number) => {
    const safe = Math.round(Math.max(50, Math.min(32000, dpi)));
    setSettings((prev) => ({
      ...prev,
      game: { ...prev.game, dpi: safe },
    }));
  }, []);

  const updatePeripherals = useCallback((patch: Partial<PeripheralProfile>) => {
    setSettings((prev) => ({
      ...prev,
      peripherals: { ...prev.peripherals, ...patch },
    }));
  }, []);

  const selectTheme = useCallback((themeId: UiThemeId) => {
    setPreviewThemeId(null);
    setSettings((prev) => ({
      ...prev,
      display: { ...prev.display, uiTheme: themeId },
    }));
  }, []);
  const updateSyncSceneWithTheme = useCallback((syncSceneWithTheme: boolean) => {
    setSettings((prev) => ({
      ...prev,
      display: { ...prev.display, syncSceneWithTheme },
    }));
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const handleApplySuggestedSens = useCallback(
    (sens: number) => {
      updateActiveSens(sens);
      notify(
        `已将当前灵敏度更新为 ${sens.toFixed(3)}`,
        `Sensitivity updated to ${sens.toFixed(3)}`,
      );
    },
    [notify, updateActiveSens],
  );

  // Tuner handlers
  const handleStartTunerSession = useCallback(
    (mode: TunerMode, totalRounds: number, trialDurationSec: number, baseSens: number) => {
      exitSessions();
      const next = createTunerSession({ mode, baseSens, totalRounds, trialDurationSec });
      tunerRef.current = next;
      setTunerSession(next);
    },
    [exitSessions],
  );

  const handleLaunchTunerTrial = useCallback(
    (which: 'A' | 'B') => {
      const t = tunerRef.current;
      if (!t) return;
      const scen = allScenarios.find((s) => s.id === t.scenarioId) ?? BUILTIN_SCENARIOS[0];
      const nextTweak: QuickTweak = {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: t.trialDurationSec,
      };
      setActiveScenarioId(scen.id);
      setQuickTweak(nextTweak);
      setActiveModal(null);
      syncEngineScenarioNow(scen, nextTweak);
      engineRef.current?.setRunOverrides(getTunerTrialOverrides(t, which));
      startEngineRun(scen);
    },
    [allScenarios, startEngineRun, syncEngineScenarioNow],
  );

  const handleSubmitTunerChoice = useCallback((chosen: 'A' | 'B') => {
    setTunerSession((prev) => (prev ? submitTunerChoice(prev, chosen) : null));
  }, []);

  const handleApplyTunerRecommendation = useCallback(
    (mode: TunerMode, value: number) => {
      const rounded = Math.round(value * 1000) / 1000;
      if (mode === 'sniper') {
        setSettings((prev) => ({
          ...prev,
          game: { ...prev.game, sniperMultiplier: rounded },
        }));
        notify(
          `已应用狙击开镜倍率 ${rounded.toFixed(3)}×`,
          `Applied sniper scope multiplier ${rounded.toFixed(3)}×`,
        );
      } else {
        updateActiveSens(rounded);
        notify(
          `已应用推荐灵敏度 ${rounded.toFixed(3)}`,
          `Applied recommended sensitivity ${rounded.toFixed(3)}`,
        );
      }
      engineRef.current?.setRunOverrides(null);
      setTunerSession(null);
      setActiveModal(null);
    },
    [notify, updateActiveSens],
  );

  // Custom scenario handlers
  const handleSaveCustomScenario = useCallback(
    (scenario: ScenarioConfig, playImmediately: boolean) => {
      const normalized: ScenarioConfig = {
        ...scenario,
        builtIn: false,
        tags: scenario.tags.includes('自定义') ? scenario.tags : [...scenario.tags, '自定义'],
      };
      setCustomScenarios((prev) => {
        const idx = prev.findIndex((s) => s.id === normalized.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = normalized;
          return copy;
        }
        return [normalized, ...prev];
      });
      setEditingScenario(null);
      setActiveModal(null);
      loadDrill(normalized, {
        tweak: {
          sizeMultiplier: 1,
          speedMultiplier: 1,
          durationSec: normalized.defaultDurationSec,
        },
      });
      if (playImmediately && !startEngineRun(normalized)) return;
      notify(`已保存自定义项目「${normalized.name}」`, `Saved custom drill "${normalized.name}"`);
    },
    [loadDrill, notify, startEngineRun],
  );

  const handleDeleteCustomScenario = useCallback(
    (id: string) => {
      setCustomScenarios((prev) => prev.filter((s) => s.id !== id));
      setFavorites((prev) => prev.filter((x) => x !== id));
      if (activeScenarioRef.current.id === id) {
        setActiveScenarioId('four-target');
      }
      notify('已删除自定义项目', 'Deleted custom drill');
    },
    [notify],
  );

  // Custom playlist handlers
  const handleSaveCustomPlaylist = useCallback(
    (pl: TrainingPlaylist) => {
      const normalized: TrainingPlaylist = { ...pl, builtIn: false };
      setCustomPlaylists((prev) => {
        const idx = prev.findIndex((p) => p.id === normalized.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = normalized;
          return copy;
        }
        return [normalized, ...prev];
      });
      notify(`已保存训练清单「${normalized.name}」`, `Saved playlist "${normalized.name}"`);
    },
    [notify],
  );

  const handleDeleteCustomPlaylist = useCallback(
    (id: string) => {
      setCustomPlaylists((prev) => prev.filter((p) => p.id !== id));
      notify('已删除自定义清单', 'Deleted custom playlist');
    },
    [notify],
  );

  // Backup export/import with strict field-level error messages
  const handleExportBackup = useCallback(() => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`openaim-backup-${stamp}.json`, exportFullBackup(), 'application/json');
    notify('已导出完整 JSON 备份', 'Full JSON backup exported');
  }, [notify]);

  const handleExportCsv = useCallback(() => {
    if (historyRef.current.length === 0) {
      notify('暂无训练记录可导出', 'No runs available to export');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `openaim-runs-${stamp}.csv`,
      exportRunsToCsv(historyRef.current),
      'text/csv;charset=utf-8',
    );
    notify(
      `已导出 ${historyRef.current.length} 条记录到 CSV`,
      `Exported ${historyRef.current.length} runs to CSV`,
    );
  }, [notify]);

  const handleImportBackup = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        const { bundle, error } = validateAndParseFullBackup(raw);
        if (!bundle) {
          notify(
            `备份导入失败：${error ?? '格式无效'}`,
            `Backup import failed: ${coreErrorInEnglish(error)}`,
          );
          return;
        }
        const nextSettings: AppSettings = { ...bundle.settings, onboardingDone: true };
        // `notify` below must already use the imported language, before the next render.
        settingsRef.current = nextSettings;
        setSettings(nextSettings);
        setHistory(bundle.history);
        setCustomScenarios(bundle.customScenarios);
        setCustomPlaylists(bundle.customPlaylists);
        setFavorites(bundle.favorites);
        notify(
          `已恢复备份：${bundle.history.length} 条记录 / ${bundle.customScenarios.length} 个自建项目`,
          `Backup restored: ${bundle.history.length} runs / ${bundle.customScenarios.length} custom drills`,
        );
      };
      reader.readAsText(file);
    },
    [notify],
  );

  const handleResetAllData = useCallback(() => {
    clearAllLocalData();
    const fresh: AppSettings = { ...structuredClone(DEFAULT_SETTINGS), onboardingDone: true };
    settingsRef.current = fresh; // As above: the toast uses the language after the reset
    setSettings(fresh);
    setHistory([]);
    setCustomScenarios([]);
    setCustomPlaylists([]);
    setFavorites(['four-target', 'bot-tracking', 'headshot-line']);
    setRecentIds([
      'four-target',
      'bot-tracking',
      'three-target',
      'single-chain',
      'reaction-single',
    ]);
    exitSessions();
    setActiveScenarioId('four-target');
    setScenarioTweaks({});
    setCustomAudio({});
    customPreaimOverlaysRef.current = {};
    setCustomPreaimOverlays({});
    clearPreaimSelection();
    setQuickTweak({
      sizeMultiplier: 1,
      speedMultiplier: 1,
      durationSec: fresh.training.defaultDurationSec,
    });
    engineRef.current?.setCustomAudio({});
    engineRef.current?.setCustomPreaimAngles(null);
    engineRef.current?.setRunOverrides(null);
    setActiveModal(null);
    notify('已初始化全部本地设置与记录', 'All local settings and runs were reset');
  }, [clearPreaimSelection, exitSessions, notify]);

  const handleUpdateCustomAudio = useCallback(
    (slot: CustomAudioSlot, dataUrl: string | null) => {
      setCustomAudio((prev) => {
        const next = { ...prev };
        if (dataUrl) {
          next[slot] = dataUrl;
        } else {
          delete next[slot];
        }
        return next;
      });
      if (dataUrl) {
        notify(`已更新自定义 ${slot} 音效`, `Updated the custom ${slot} sound`);
      } else {
        notify(`已恢复默认 ${slot} 音效`, `Restored the default ${slot} sound`);
      }
    },
    [notify],
  );

  const handleTestSound = useCallback(
    (
      kind: 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash' | 'dodge' | 'switch',
      preset?: HitSoundPreset,
      opts?: {
        gunStyle?: GunSoundStyle;
        flashAgent?: FlashAgentType;
        flashStyle?: FlashSoundStyle;
        meleeStyle?: MeleeWeaponStyle;
      },
    ) => {
      const audio = engineRef.current?.getAudio();
      if (!audio) return;
      audio.unlock();
      audio.testSound(kind, preset, opts);
    },
    [],
  );

  // Stable sidebar callbacks for React.memo efficiency
  const openSettings = useCallback(() => {
    engineRef.current?.pause();
    setActiveModal('settings');
  }, []);
  const openMetricsInfo = useCallback(() => setActiveModal('metrics_info'), []);
  const openConverter = useCallback(() => setActiveModal('converter'), []);
  const openHistory = useCallback(() => setActiveModal('history'), []);
  const openRankCard = useCallback(() => {
    setRankCardInitialTab('overview');
    setActiveModal('rank_card');
  }, []);
  const openCommandPalette = useCallback(() => setActiveModal('command_palette'), []);
  const openThemeStudio = useCallback(() => setActiveModal('theme_studio'), []);
  const handleToggleLang = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      display: {
        ...prev.display,
        language: prev.display.language === 'en-US' ? 'zh-CN' : 'en-US',
      },
    }));
  }, []);
  const handleInstallPwa = useCallback(() => {
    const ev = deferredInstallPrompt;
    if (!ev) return;
    void ev
      .prompt()
      .then(() => ev.userChoice)
      .then((choice) => {
        if (choice.outcome === 'accepted') {
          setDeferredInstallPrompt(null);
        }
      })
      .catch(() => {});
  }, [deferredInstallPrompt]);
  const handlePaletteTool = useCallback(
    (action: PaletteToolAction) => {
      switch (action) {
        case 'benchmarks':
          setRankCardInitialTab('benchmarks');
          setActiveModal('rank_card');
          break;
        case 'rank_card':
          openRankCard();
          break;
        case 'settings':
          openSettings();
          break;
        case 'toggle_immersion':
          setActiveModal(null);
          toggleImmersionMode();
          break;
        case 'toggle_lang':
          setActiveModal(null);
          handleToggleLang();
          break;
        case 'tuner':
        case 'converter':
        case 'theme_studio':
        case 'history':
          setActiveModal(action);
          break;
      }
    },
    [handleToggleLang, openRankCard, openSettings, toggleImmersionMode],
  );
  const handleApplyProCrosshair = useCallback(
    (code: string, label: string) => {
      setActiveModal(null);
      const { profile, error } = parseValorantCrosshairCode(code);
      if (error) {
        notify('准星代码无效，未做更改', 'Invalid crosshair code, nothing was changed');
        return;
      }
      // A share code describes the hip-fire crosshair only; ADS and sniper settings stay as they are.
      setSettings((prev) => ({ ...prev, crosshair: { ...prev.crosshair, primary: profile } }));
      notify(`已应用职业准星预设：${label}`, `Applied Pro Crosshair: ${label}`);
    },
    [notify],
  );
  const openLibrary = useCallback(() => setActiveModal('library'), []);
  const openTuner = useCallback(() => setActiveModal('tuner'), []);
  const openPlaylists = useCallback(() => setActiveModal('playlists'), []);
  const openFlash = useCallback(() => setActiveModal('flash'), []);
  const goHome = useCallback(() => {
    engineRef.current?.stopToIdle();
    setActiveModal(null);
  }, []);
  const openTrend = useCallback((id: string) => {
    setTrendScenarioId(id);
    setActiveModal('trend');
  }, []);
  const startPreaim = useCallback(() => {
    selectScenario(PREAIM_SCENARIO_ID);
    notify(
      '已切换至「预瞄挑战」· 支持全 12 图 42 条攻防与中路路线，使用 A/D 切角排点',
      'Switched to Tactical Map Pre-Aim · 12 Valorant maps, 42 Attack/Defense/Mid routes · Slice with A/D',
    );
  }, [notify, selectScenario]);
  const selectPreaimRoute = useCallback(
    (routeId: PreaimRouteId) => {
      if (routeId === settingsRef.current.training.preaimRouteId) clearPreaimSelection();
      else commitPreaimRoute(routeId);
      const scen = activeScenarioRef.current;
      if (scen.arena !== 'preaim_corridor' || getPlaylistStep(scen.id)) return;
      // Rebuilds the map only if the engine differs, so a paused run survives a repeated click.
      applyStandardOverrides(scen.id, isInTimedSession());
      ensureRouteReady(routeId);
    },
    [
      applyStandardOverrides,
      clearPreaimSelection,
      commitPreaimRoute,
      ensureRouteReady,
      getPlaylistStep,
      isInTimedSession,
    ],
  );
  const togglePreaimTeaching = useCallback((teachingMode: boolean) => {
    setSettings((prev) => ({
      ...prev,
      training: { ...prev.training, preaimTeachingMode: teachingMode },
    }));
  }, []);
  const togglePreaimSpawnMode = useCallback(
    (spawnMode: 'full' | 'random') => {
      preaimCheckpointRef.current = null;
      setPreaimCheckpointIndex(null);
      setSettings((prev) => ({
        ...prev,
        training: { ...prev.training, preaimSpawnMode: spawnMode },
      }));
    },
    [],
  );
  const changePreaimThreatLevel = useCallback((threatLevel: PreaimThreatLevel) => {
    setSettings((prev) => ({
      ...prev,
      training: { ...prev.training, preaimThreatLevel: threatLevel },
    }));
  }, []);
  const handleSelectPreaimCheckpoint = useCallback((idx: number | null) => {
    const clean =
      typeof idx === 'number' && Number.isFinite(idx) && idx >= 0 ? Math.floor(idx) : null;
    preaimCheckpointRef.current = clean;
    setPreaimCheckpointIndex(clean);
    engineRef.current?.setPreaimCheckpoint(clean);
  }, []);
  const handleClearPreaimFocus = useCallback(() => {
    preaimFocusRef.current = null;
    setPreaimFocusAngleIds(null);
    engineRef.current?.setPreaimFocusAngles(null);
  }, []);
  const handleDrillWeakPreaimAngles = useCallback(
    (routeId: PreaimRouteId, angleIds: string[]) => {
      if (!angleIds || angleIds.length === 0) return;
      const started = launchDrill(PREAIM_SCENARIO_ID, true, {
        preaimRouteId: routeId,
        preaimFocusAngleIds: angleIds,
      });
      if (!started) return;
      notify(
        `已开启弱点特训 · 仅针对本轮偏差最大的 ${angleIds.length} 个点位循环排点`,
        `Focused Weak-Angle Drill · ${angleIds.length} priority angles loaded`,
      );
    },
    [launchDrill, notify],
  );
  const handleTogglePreaimRecorder = useCallback(() => {
    engineRef.current?.togglePreaimRecorder();
  }, []);
  const handleRecordPreaimStep = useCallback((step: 'bot' | 'safe' | 'peek') => {
    engineRef.current?.recordCustomPreaimStep(step);
  }, []);
  const handleClearCustomPreaim = useCallback(() => {
    const routeId = settingsRef.current.training.preaimRouteId;
    setCustomPreaimOverlays((prev) => {
      const next = { ...prev };
      delete next[routeId];
      customPreaimOverlaysRef.current = next;
      return next;
    });
    engineRef.current?.setCustomPreaimAngles(null);
    notify(
      '已清空当前路线自定义架点，恢复官方标准点位',
      'Cleared custom Pre-Aim angles and restored official route holds',
    );
  }, [notify]);
  const handleExportCustomPreaimCode = useCallback((): string | null => {
    const routeId = settingsRef.current.training.preaimRouteId;
    const overlay = customPreaimOverlaysRef.current[routeId];
    if (!overlay || overlay.angles.length === 0) return null;
    return encodeCustomPreaimOverlay(overlay);
  }, []);
  const handleImportCustomPreaimCode = useCallback(
    (code: string): { ok: boolean; error?: string } => {
      const isEn = settingsRef.current.display.language === 'en-US';
      const { overlay, error } = decodeCustomPreaimOverlay(code);
      if (!overlay || overlay.angles.length === 0) {
        return {
          ok: false,
          error: isEn
            ? 'Invalid or corrupted OA6P Pre-Aim share code.'
            : (error ?? 'OA6P 预瞄分享码格式无效或已损坏'),
        };
      }
      const nextOverlays = { ...customPreaimOverlaysRef.current, [overlay.routeId]: overlay };
      customPreaimOverlaysRef.current = nextOverlays;
      setCustomPreaimOverlays(nextOverlays);
      // The engine keeps the angles while the map pack is loading and builds the map with them.
      commitPreaimRoute(overlay.routeId);
      syncSavedPreaimAngles(overlay.routeId);
      const scen = activeScenarioRef.current;
      if (scen.arena === 'preaim_corridor') ensureRouteReady(getEffectivePreaimRouteId(scen.id));
      notify(
        `已导入 ${overlay.angles.length} 个自定义预瞄架点（${overlay.routeId}）`,
        `Imported ${overlay.angles.length} custom Pre-Aim angles for ${overlay.routeId}`,
      );
      return { ok: true };
    },
    [
      commitPreaimRoute,
      ensureRouteReady,
      getEffectivePreaimRouteId,
      notify,
      syncSavedPreaimAngles,
    ],
  );
  const toggleFlashQuick = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      flash: { ...prev.flash, enabled: !prev.flash.enabled },
    }));
  }, []);
  const updateDuration = useCallback((sec: number) => {
    setQuickTweak((prev) => ({ ...prev, durationSec: sec }));
    setSettings((prev) => ({
      ...prev,
      training: { ...prev.training, defaultDurationSec: sec },
    }));
  }, []);
  const toggleRawInput = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      game: { ...prev.game, useRawInput: !prev.game.useRawInput },
    }));
  }, []);
  const updateAdsMode = useCallback((adsMode: ScopeInputMode) => {
    setSettings((prev) => ({
      ...prev,
      controls: { ...prev.controls, adsMode },
    }));
  }, []);
  const updateQuickTweak = useCallback((patch: Partial<QuickTweak>) => {
    setQuickTweak((prev) => {
      const next = { ...prev, ...patch };
      const id = activeScenarioRef.current.id;
      setScenarioTweaks((map) => ({ ...map, [id]: next }));
      return next;
    });
  }, []);
  const resetQuickTweak = useCallback(() => {
    const id = activeScenarioRef.current.id;
    const base: QuickTweak = {
      sizeMultiplier: 1,
      speedMultiplier: 1,
      durationSec: activeScenarioRef.current.defaultDurationSec,
      forceCounterStrafe: false,
      adaptiveSize: false,
      seedCode: undefined,
    };
    setQuickTweak(base);
    setScenarioTweaks((map) => {
      const next = { ...map };
      delete next[id];
      return next;
    });
  }, []);
  const openEditorForActive = useCallback(() => {
    setEditingScenario(activeScenarioRef.current);
    setActiveModal('editor');
  }, []);
  const openNewScenario = useCallback(() => {
    setEditingScenario(null);
    setActiveModal('editor');
  }, []);
  const resumeEngine = useCallback(() => engineRef.current?.resume(), []);
  const pauseEngine = useCallback(() => engineRef.current?.pause(), []);
  const requestEngineLock = useCallback(
    () => engineRef.current?.requestLockFromUserGesture(),
    [],
  );
  const restartEngine = useCallback(() => engineRef.current?.restart(), []);
  const stopEngineToIdle = useCallback(() => engineRef.current?.stopToIdle(), []);

  const handleToggle3dScatter = useCallback(() => {
    const next = !Boolean(hudStore.getSnapshot().scatterCloudVisible);
    engineRef.current?.setScatterCloudVisible(next);
    if (next && hudStore.getSnapshot().phase === 'finished') {
      setActiveModal(null);
      engineRef.current?.stopToIdle();
    }
  }, [hudStore]);

  const handleInspect3dScatter = useCallback(() => {
    setActiveModal(null);
    engineRef.current?.setScatterCloudVisible(true);
    if (hudStore.getSnapshot().phase === 'finished') {
      engineRef.current?.stopToIdle();
    }
  }, [hudStore]);

  // Quick-switch next drill for Pause overlay (advances active playlist/benchmark or cycles saved favorites)
  const nextQuickDrillTarget = useMemo(() => {
    if (
      activePlaylist &&
      !activePlaylist.completed &&
      activePlaylist.currentIndex + 1 < activePlaylist.expandedQueue.length
    ) {
      const nextStep = activePlaylist.expandedQueue[activePlaylist.currentIndex + 1];
      return {
        kind: 'playlist' as const,
        label: `${tr(lang, 'hud.nextPlaylistStep')} · ${nextStep.label}`,
      };
    }
    if (
      comprehensive.active &&
      !comprehensive.completed &&
      comprehensive.currentIndex + 1 < comprehensive.scenarioIds.length
    ) {
      const nextId = comprehensive.scenarioIds[comprehensive.currentIndex + 1];
      const scen = allScenarios.find((s) => s.id === nextId);
      return {
        kind: 'comprehensive' as const,
        label: `${tr(lang, 'hud.nextPlaylistStep')} · ${scen?.name ?? nextId}`,
      };
    }
    const validFavs = favorites.filter((id) => allScenarios.some((s) => s.id === id));
    const pool =
      validFavs.length >= 2 || (validFavs.length === 1 && validFavs[0] !== activeScenario.id)
        ? validFavs
        : allScenarios.map((s) => s.id);
    if (pool.length <= 1) return null;
    const curIdx = pool.indexOf(activeScenario.id);
    const nextId = pool[(curIdx + 1) % pool.length];
    const nextScen = allScenarios.find((s) => s.id === nextId);
    if (!nextScen) return null;
    return {
      kind: 'saved' as const,
      scenarioId: nextScen.id,
      label: `${tr(lang, 'hud.nextSavedDrill')} · ${nextScen.name}`,
    };
  }, [activePlaylist, activeScenario.id, allScenarios, comprehensive, favorites, lang]);

  const handleNextQuickDrill = useCallback(() => {
    if (!nextQuickDrillTarget) return;
    if (nextQuickDrillTarget.kind === 'playlist' && playlistRef.current) {
      const pl = playlistRef.current;
      const nextIdx = pl.currentIndex + 1;
      const nextStep = pl.expandedQueue[nextIdx];
      if (!nextStep) return;
      const scen = allScenarios.find((s) => s.id === nextStep.scenarioId);
      if (!scen) return;
      const updatedPl: ActivePlaylistRun = {
        ...pl,
        currentIndex: nextIdx,
        loadedScenarioId: nextStep.scenarioId,
        pendingAdvance: false,
      };
      playlistRef.current = updatedPl;
      setActivePlaylist(updatedPl);
      const tw: QuickTweak = {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: nextStep.durationSec,
      };
      setActiveScenarioId(scen.id);
      pushRecent(scen.id);
      setQuickTweak(tw);
      setActiveModal(null);
      syncEngineScenarioNow(scen, tw);
      applyStandardOverrides(scen.id, true);
      startEngineRun(scen);
      return;
    }
    if (nextQuickDrillTarget.kind === 'comprehensive' && comprehensiveRef.current.active) {
      const comp = comprehensiveRef.current;
      const nextIdx = comp.currentIndex + 1;
      const nextId = comp.scenarioIds[nextIdx];
      if (!nextId) return;
      const scen = allScenarios.find((s) => s.id === nextId);
      if (!scen) return;
      const updatedComp: ComprehensiveSessionState = {
        ...comp,
        currentIndex: nextIdx,
        loadedScenarioId: nextId,
        pendingAdvance: false,
      };
      comprehensiveRef.current = updatedComp;
      setComprehensive(updatedComp);
      const tw: QuickTweak = {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: settingsRef.current.training.defaultDurationSec || 30,
      };
      setActiveScenarioId(scen.id);
      pushRecent(scen.id);
      setQuickTweak(tw);
      setActiveModal(null);
      syncEngineScenarioNow(scen, tw);
      applyStandardOverrides(scen.id, true);
      startEngineRun(scen);
      return;
    }
    if (nextQuickDrillTarget.kind === 'saved') playDrill(nextQuickDrillTarget.scenarioId);
  }, [
    allScenarios,
    applyStandardOverrides,
    nextQuickDrillTarget,
    playDrill,
    pushRecent,
    startEngineRun,
    syncEngineScenarioNow,
  ]);

  const activeCustomPreaimAngles = useMemo(
    () =>
      activePlaylist && !activePlaylist.completed
        ? null
        : (customPreaimOverlays[settings.training.preaimRouteId]?.angles ?? null),
    [activePlaylist, customPreaimOverlays, settings.training.preaimRouteId],
  );

  const { immersionMode } = settings.display;
  // Fullscreen covers the whole shell so that modals and toasts stay visible. The range still has to
  // fill the screen exactly, because any chrome around it would change the aspect ratio and the FOV.
  const hideSurroundingShell = immersionMode || isFullscreen;

  return (
    <div
      ref={shellRootRef}
      className="ms-shell-bg flex h-screen w-screen flex-col overflow-hidden select-none"
    >
      {!isFullscreen && (
        <TopBar
          theme={effectiveThemeId}
          lang={settings.display.language}
          historyCount={history.length}
          canInstallPwa={Boolean(deferredInstallPrompt)}
          onInstallPwa={handleInstallPwa}
          onToggleLang={handleToggleLang}
          onOpenRankCard={openRankCard}
          onCycleTheme={selectTheme}
          onOpenSettings={openSettings}
          onOpenMetricsInfo={openMetricsInfo}
          onOpenConverter={openConverter}
          onOpenHistory={openHistory}
          onGoHome={goHome}
          immersionMode={immersionMode}
          onToggleImmersion={toggleImmersionMode}
          onOpenCommandPalette={openCommandPalette}
          onOpenThemeStudio={openThemeStudio}
        />
      )}

      {/* Main 3-column tactical dashboard */}
      <main
        className={`flex min-h-0 flex-1 overflow-hidden ${isFullscreen ? 'gap-0 p-0' : 'gap-3.5 px-3.5 py-3'}`}
      >
        {!hideSurroundingShell && (
          <LeftSidebar
            scenarios={allScenarios}
            activeScenarioId={activeScenario.id}
            filter={sidebarFilter}
            favorites={favorites}
            recentIds={recentIds}
            settings={settings}
            durationSec={quickTweak.durationSec}
            totalScenarioCount={allScenarios.length}
            onFilterChange={setSidebarFilter}
            onSelectScenario={selectScenario}
            onToggleFavorite={toggleFavorite}
            onOpenTrend={openTrend}
            onOpenLibrary={openLibrary}
            onOpenTuner={openTuner}
            onOpenPlaylists={openPlaylists}
            onStartPreaim={startPreaim}
            onOpenFlash={openFlash}
            onToggleFlashQuick={toggleFlashQuick}
            onUpdateDpi={updateDpi}
            onUpdateSens={updateActiveSens}
            onUpdateDuration={updateDuration}
            onToggleRawInput={toggleRawInput}
            onOpenConverter={openConverter}
            onOpenCommandPalette={openCommandPalette}
          />
        )}

        {/* Center 3D Shooting Range Viewport Column */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            ref={viewportFrameRef}
            className={`relative z-[40] min-h-0 flex-1 overflow-hidden ${
              isFullscreen ? 'rounded-none border-0 shadow-none' : 'rounded-2xl border shadow-lg'
            }`}
            style={{
              backgroundColor: 'var(--bg-range)',
              borderColor: 'var(--border-strong)',
            }}
          >
            {/* Three.js WebGL host */}
            <div ref={canvasHostRef} className="absolute inset-0 h-full w-full" />

            {/* Tactical HUD Overlay (narrowly subscribes to 30Hz hudStore) */}
            <ViewportHud
              hudStore={hudStore}
              scenario={activeScenario}
              settings={settings}
              quickTweak={quickTweak}
              isFullscreen={isFullscreen}
              comprehensive={comprehensive}
              activePlaylist={activePlaylist}
              tunerSession={tunerSession}
              onStartSingle={startSingle}
              onContinueSession={continueActiveSession}
              onUpdateQuickTweak={updateQuickTweak}
              onUpdateSens={updateActiveSens}
              onUpdateAudio={updateAudioQuick}
              onNextQuickDrill={handleNextQuickDrill}
              nextQuickDrillLabel={nextQuickDrillTarget?.label ?? null}
              onToggle3dScatter={handleToggle3dScatter}
              onSelectPreaimRoute={selectPreaimRoute}
              onTogglePreaimTeaching={togglePreaimTeaching}
              onTogglePreaimSpawnMode={togglePreaimSpawnMode}
              threatLevel={settings.training.preaimThreatLevel ?? 'off'}
              customPreaimAngles={activeCustomPreaimAngles}
              onChangePreaimThreatLevel={changePreaimThreatLevel}
              onSelectPreaimCheckpoint={handleSelectPreaimCheckpoint}
              onClearPreaimFocus={handleClearPreaimFocus}
              onTogglePreaimRecorder={activePlaylistStep ? undefined : handleTogglePreaimRecorder}
              onRecordPreaimStep={activePlaylistStep ? undefined : handleRecordPreaimStep}
              onClearCustomPreaim={handleClearCustomPreaim}
              onExportCustomPreaimCode={handleExportCustomPreaimCode}
              onImportCustomPreaimCode={handleImportCustomPreaimCode}
              onChangeAdsMode={updateAdsMode}
              onStartComprehensive={startComprehensive}
              onOpenTuner={openTuner}
              onResume={resumeEngine}
              onRestart={restartEngine}
              onStopToIdle={stopEngineToIdle}
              onOpenSettings={openSettings}
              onToggleFullscreen={toggleFullscreen}
              onCancelSession={cancelSession}
              immersionMode={hideSurroundingShell}
              onToggleImmersion={toggleImmersionMode}
              onStartPreaim={startPreaim}
              onOpenCommandPalette={openCommandPalette}
              onOpenPlaylists={openPlaylists}
              onOpenThemeStudio={openThemeStudio}
            />
          </div>

          {!hideSurroundingShell && (
            <ViewportFooterMeta
              hudStore={hudStore}
              scenario={activeScenario}
              settings={settings}
              durationSec={quickTweak.durationSec}
              isFullscreen={isFullscreen}
              onToggleFullscreen={toggleFullscreen}
            />
          )}
        </section>

        {!hideSurroundingShell && (
          <RightSidebar
            activeScenario={activeScenario}
            history={history}
            settings={settings}
            quickTweak={quickTweak}
            onUpdateSens={updateActiveSens}
            onUpdateQuickTweak={updateQuickTweak}
            onResetQuickTweak={resetQuickTweak}
            onUpdatePeripherals={updatePeripherals}
            onOpenTrend={openTrend}
            onInspectRun={inspectHistoricalRun}
            onOpenEditorForActive={openEditorForActive}
            onOpenNewScenario={openNewScenario}
            onExportBackup={handleExportBackup}
            onExportCsv={handleExportCsv}
            onImportBackup={handleImportBackup}
            activePreaimRouteId={effectivePreaimRouteId}
            activePreaimSpawnMode={effectivePreaimSpawnMode}
            threatLevel={effectivePreaimThreatLevel}
            onSelectPreaimRoute={selectPreaimRoute}
            onTogglePreaimTeaching={togglePreaimTeaching}
            onTogglePreaimSpawnMode={togglePreaimSpawnMode}
            onChangePreaimThreatLevel={changePreaimThreatLevel}
            // Checkpoint and focus belong to the single drill; a playlist step ignores both.
            preaimCheckpointIndex={activePlaylistStep ? null : preaimCheckpointIndex}
            preaimFocusAngleIds={activePlaylistStep ? null : preaimFocusAngleIds}
            customPreaimAngles={activeCustomPreaimAngles}
            onSelectPreaimCheckpoint={
              activePlaylistStep ? undefined : handleSelectPreaimCheckpoint
            }
            onClearPreaimFocus={activePlaylistStep ? undefined : handleClearPreaimFocus}
          />
        )}
      </main>

      <ViewportLockShield
        hudStore={hudStore}
        lang={settings.display.language}
        hasActiveModal={activeModal !== null}
        isFullscreen={isFullscreen}
        onRequestLock={requestEngineLock}
        onPause={pauseEngine}
        onToggleFullscreen={toggleFullscreen}
      />

      {/* Own boundary: an error in the palette must not take the range and the other modals down */}
      <ChunkErrorBoundary
        lang={settings.display.language}
        resetKey={activeModal}
        onDismiss={dismissRunResult}
      >
        <CommandPaletteModal
          open={activeModal === 'command_palette'}
          lang={settings.display.language}
          scenarios={allScenarios}
          playlists={allPlaylists}
          history={history}
          activeScenarioId={activeScenario.id}
          activePreaimRouteId={effectivePreaimRouteId}
          activeTheme={settings.display.uiTheme}
          immersionMode={immersionMode}
          onClose={() => setActiveModal(null)}
          onLaunchScenario={launchDrill}
          onLaunchPreaimRoute={(routeId, playImmediately) =>
            launchDrill(PREAIM_SCENARIO_ID, playImmediately, { preaimRouteId: routeId })
          }
          onStartPlaylist={startPlaylist}
          onSelectTheme={selectTheme}
          onApplyProCrosshair={handleApplyProCrosshair}
          onRunToolAction={handlePaletteTool}
        />
      </ChunkErrorBoundary>

      <ChunkErrorBoundary
        lang={settings.display.language}
        resetKey={activeModal}
        onDismiss={dismissRunResult}
      >
        {activeModal === 'onboarding' && (
          <OnboardingModal
            open
            settings={settings}
            onComplete={(game: GameId, sens: number, dpi: number) => {
              setSettings((prev) => ({
                ...prev,
                onboardingDone: true,
                game: {
                  ...prev.game,
                  activeGame: game,
                  dpi,
                  sensByGame: { ...prev.game.sensByGame, [game]: sens },
                },
              }));
              setActiveModal(null);
            }}
          />
        )}
      </ChunkErrorBoundary>

      {/* Lazy-loaded Modals: only mounted & fetched when active */}
      <ChunkErrorBoundary
        lang={settings.display.language}
        resetKey={activeModal}
        onDismiss={dismissRunResult}
      >
        <Suspense fallback={null}>
          {activeModal === 'settings' && (
            <SettingsModal
              open
              settings={settings}
              onClose={() => setActiveModal(null)}
              onSave={(next) => {
                setSettings(next);
                setQuickTweak((prev) => ({ ...prev, durationSec: next.training.defaultDurationSec }));
                setActiveModal(null);
                showToast(
                  next.display.language === 'en-US'
                    ? 'Settings saved and applied'
                    : '设置已保存并实时生效',
                );
              }}
              onResetAllData={handleResetAllData}
              onOpenConverter={openConverter}
              onTestSound={handleTestSound}
              customAudio={customAudio}
              onUpdateCustomAudio={handleUpdateCustomAudio}
            />
          )}

          {activeModal === 'library' && (
            <LibraryModal
              open
              lang={settings.display.language}
              scenarios={allScenarios}
              activeScenarioId={activeScenario.id}
              favorites={favorites}
              sceneSettings={effectiveScene}
              onClose={() => setActiveModal(null)}
              onSelectOnly={selectScenario}
              onSelectAndPlay={playDrill}
              onToggleFavorite={toggleFavorite}
              onCreateCustom={openNewScenario}
              onEditScenario={(scen) => {
                setEditingScenario(scen);
                setActiveModal('editor');
              }}
              onDeleteCustom={handleDeleteCustomScenario}
              onImportScenarioJson={(scen) => handleSaveCustomScenario(scen, false)}
            />
          )}

          {activeModal === 'editor' && (
            <ScenarioEditorModal
              open
              lang={settings.display.language}
              initialScenario={editingScenario}
              sceneSettings={effectiveScene}
              onClose={() => setActiveModal(null)}
              onSave={handleSaveCustomScenario}
            />
          )}

          {activeModal === 'tuner' && (
            <TunerModal
              open
              session={tunerSession}
              settings={settings}
              scenarios={allScenarios}
              onClose={() => setActiveModal(null)}
              onStartSession={handleStartTunerSession}
              onLaunchTrial={handleLaunchTunerTrial}
              onSubmitChoice={handleSubmitTunerChoice}
              onApplyRecommendation={handleApplyTunerRecommendation}
              onChangeAdsMode={updateAdsMode}
              onResetSession={() => {
                engineRef.current?.setRunOverrides(null);
                setTunerSession(null);
              }}
            />
          )}

          {activeModal === 'flash' && (
            <FlashModal
              open
              lang={settings.display.language}
              flash={settings.flash}
              flashSoundStyle={settings.audio.flashSoundStyle}
              onClose={() => setActiveModal(null)}
              onChange={(nextFlash) =>
                setSettings((prev) => ({
                  ...prev,
                  flash: nextFlash,
                }))
              }
              onChangeFlashSoundStyle={(style) =>
                setSettings((prev) => ({
                  ...prev,
                  audio: { ...prev.audio, flashSoundStyle: style },
                }))
              }
              onTestFlashAudio={() => handleTestSound('flash')}
              onTestAgentFlash={(agent, style) =>
                handleTestSound('flash', undefined, {
                  flashAgent: agent,
                  flashStyle: style ?? settings.audio.flashSoundStyle,
                })
              }
            />
          )}

          {activeModal === 'converter' && (
            <ConverterModal
              open
              settings={settings}
              onClose={() => setActiveModal(null)}
              onApply={(game, sens, dpi, customYaw) => {
                setSettings((prev) => ({
                  ...prev,
                  game: {
                    ...prev.game,
                    activeGame: game,
                    dpi,
                    customYaw: customYaw ?? prev.game.customYaw,
                    sensByGame: { ...prev.game.sensByGame, [game]: sens },
                  },
                }));
                setActiveModal(null);
                notify(
                  `已应用 ${formatGameName(game, false)} 灵敏度 ${sens.toFixed(3)} @ ${dpi} DPI`,
                  `Applied ${formatGameName(game, true)} sensitivity ${sens.toFixed(3)} @ ${dpi} DPI`,
                );
              }}
            />
          )}

          {activeModal === 'run_result' && (
            <RunResultModal
              open
              lang={settings.display.language}
              run={inspectedRun}
              scenario={inspectedScenario}
              previousBestScore={previousBestForRun}
              nextStepLabel={nextStepLabel}
              canInspect3dScatter={Boolean(
                inspectedRun && lastScatterRunId && inspectedRun.id === lastScatterRunId,
              )}
              onClose={dismissRunResult}
              onRetry={retryCurrentStep}
              onNextStep={nextStepLabel ? continueActiveSession : undefined}
              onInspect3dScatter={handleInspect3dScatter}
              onApplySuggestedSens={handleApplySuggestedSens}
              onDrillWeakPreaimAngles={handleDrillWeakPreaimAngles}
            />
          )}

          {activeModal === 'comprehensive_result' && (
            <ComprehensiveResultModal
              open
              runs={comprehensive.runs}
              settings={settings}
              onClose={() => leaveFinishedSession(null)}
              onRestart={startComprehensive}
              onApplySuggestedSens={handleApplySuggestedSens}
              onOpenTuner={() => leaveFinishedSession('tuner')}
            />
          )}

          {activeModal === 'playlists' && (
            <PlaylistsModal
              open
              lang={settings.display.language}
              playlists={allPlaylists}
              scenarios={allScenarios}
              history={history}
              onClose={() => setActiveModal(null)}
              onStartPlaylist={startPlaylist}
              onSaveCustomPlaylist={handleSaveCustomPlaylist}
              onDeleteCustomPlaylist={handleDeleteCustomPlaylist}
            />
          )}

          {activeModal === 'playlist_result' && (
            <PlaylistResultModal
              open
              lang={settings.display.language}
              playlist={activePlaylist?.playlist ?? null}
              runs={activePlaylist?.runs ?? []}
              onClose={() => leaveFinishedSession(null)}
              onRestart={() => {
                if (activePlaylist) startPlaylist(activePlaylist.playlist);
              }}
              onInspectRun={inspectHistoricalRun}
            />
          )}

          {activeModal === 'history' && (
            <HistoryModal
              open
              lang={settings.display.language}
              history={history}
              scenarios={allScenarios}
              onClose={() => setActiveModal(null)}
              onInspectRun={inspectHistoricalRun}
              onDeleteRun={(runId) => setHistory((prev) => prev.filter((r) => r.id !== runId))}
              onClearHistory={() => {
                setHistory([]);
                notify('已清空全部历史记录', 'Cleared all run history');
              }}
              onExportCsv={handleExportCsv}
              onExportJson={handleExportBackup}
              onImportJson={handleImportBackup}
            />
          )}

          {activeModal === 'trend' && (
            <TrendModal
              open
              lang={settings.display.language}
              scenario={trendScenario}
              history={history}
              onClose={() => setActiveModal(null)}
              onInspectRun={inspectHistoricalRun}
              onPlayScenario={playDrill}
            />
          )}

          {activeModal === 'rank_card' && (
            <RankCardModal
              open
              history={history}
              scenarios={allScenarios}
              settings={settings}
              onClose={() => setActiveModal(null)}
              initialTab={rankCardInitialTab}
              onPlayScenario={playDrill}
              onStartBenchmarkScenario={(id) => {
                const durationSec =
                  BENCHMARK_DRILLS.find((b) => b.scenarioId === id)?.durationSec ??
                  allScenarios.find((s) => s.id === id)?.defaultDurationSec ??
                  settings.training.defaultDurationSec;
                launchDrill(id, true, {
                  tweak: {
                    sizeMultiplier: 1,
                    speedMultiplier: 1,
                    durationSec,
                    forceCounterStrafe: false,
                    adaptiveSize: false,
                  },
                  disableFreeplay: true,
                });
              }}
            />
          )}

          {activeModal === 'metrics_info' && (
            <MetricsInfoModal
              open
              lang={settings.display.language}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'theme_studio' && (
            <ThemeStudioModal
              open
              lang={settings.display.language}
              activeTheme={settings.display.uiTheme}
              previewTheme={previewThemeId}
              syncSceneWithTheme={settings.display.syncSceneWithTheme}
              onPreviewTheme={setPreviewThemeId}
              onSelectTheme={selectTheme}
              onToggleSyncScene={updateSyncSceneWithTheme}
              onClose={() => setActiveModal(null)}
            />
          )}
        </Suspense>
      </ChunkErrorBoundary>

      {/* Floating confirmation toast */}
      {toast && (
        <div
          className="pointer-events-none fixed bottom-6 left-1/2 z-[120] -translate-x-1/2 rounded-full border px-4 py-2 text-xs font-semibold shadow-xl backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-dark)',
            borderColor: 'var(--accent-teal)',
            color: '#FFFFFF',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

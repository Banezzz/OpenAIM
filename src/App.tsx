import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILTIN_PLAYLISTS,
  BUILTIN_SCENARIOS,
  DEFAULT_SETTINGS,
  GAME_PRESETS,
  IDLE_COMPREHENSIVE_STATE,
  advanceComprehensiveSession,
  advancePlaylistSession,
  clearAllLocalData,
  createComprehensiveSession,
  createHudStore,
  createPlaylistRun,
  createTunerSession,
  decodeScenarioShareCode,
  exportFullBackup,
  exportRunsToCsv,
  getScenarioGameplaySyncKey,
  getTunerTrialOverrides,
  hasScenarioShareHash,
  loadCustomAudio,
  loadCustomPlaylists,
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
  recordComprehensiveRun,
  recordPlaylistStepRun,
  recordTunerTrial,
  saveCustomAudio,
  saveCustomPlaylists,
  saveCustomScenarios,
  saveFavorites,
  saveHistory,
  saveRecent,
  saveScenarioTweaks,
  saveSettings,
  submitTunerChoice,
  tr,
  validateAndParseFullBackup,
} from './core';
import type {
  ActiveModal,
  ActivePlaylistRun,
  AppSettings,
  AudioSettings,
  ComprehensiveSessionState,
  CustomAudioMap,
  CustomAudioSlot,
  DisplaySettings,
  EngineRunOverrides,
  FlashAgentType,
  FlashSoundStyle,
  GameId,
  GunSoundStyle,
  HitSoundPreset,
  MeleeWeaponStyle,
  PeripheralProfile,
  QuickTweak,
  RunTelemetry,
  ScenarioConfig,
  TrainingPlaylist,
  TunerMode,
  TunerSessionState,
} from './core';
import type { PreaimRouteId } from './core/preaimMaps';
import type { ScopeInputMode } from './core/sniperScope';
import { AimEngine } from './engine';
import {
  LeftSidebar,
  RightSidebar,
  TopBar,
  ViewportFooterMeta,
  ViewportHud,
} from './components/shell';
import type { SidebarFilter } from './components/shell';

// Code-split all modal dialogs so the initial 3D shooting range loads fast
const OnboardingModal = lazy(() =>
  import('./components/modals/OnboardingModal').then((m) => ({ default: m.OnboardingModal })),
);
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
  const [trendScenarioId, setTrendScenarioId] = useState<string>('four-target');
  const [inspectedRun, setInspectedRun] = useState<RunTelemetry | null>(null);
  const [previousBestForRun, setPreviousBestForRun] = useState<number | null>(null);
  const [lastScatterRunId, setLastScatterRunId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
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
    () => [...BUILTIN_SCENARIOS.map((s) => localizeScenario(s, lang)), ...customScenarios],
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

  // Toast helper
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  // Sync theme & persist changes with explicit quota/error surfacing
  const initialMountRef = useRef(true);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.display.uiTheme);
    document.documentElement.setAttribute(
      'data-large-font',
      settings.display.largeFont ? 'true' : 'false',
    );
    document.documentElement.lang = settings.display.language;
    document.title =
      settings.display.language === 'en-US'
        ? 'OpenAim · Open FPS Aim Lab'
        : 'OpenAim · 开源练枪室';
    const res = saveSettings(settings);
    if (!res.ok && res.error) showToast(res.error);
  }, [settings, showToast]);

  useEffect(() => {
    if (initialMountRef.current) return;
    const res = saveHistory(history);
    if (!res.ok && res.error) {
      showToast(`训练记录保存失败：${res.error}，建议导出 JSON 备份后清理旧记录`);
    } else if (res.trimmedTo) {
      showToast(`存储空间紧张，已自动保留最近 ${res.trimmedTo} 条汇总记录`);
    } else if (res.compacted) {
      showToast('已自动压缩较早记录的轨迹曲线以节省本地存储空间');
    }
  }, [history, showToast]);

  useEffect(() => {
    if (initialMountRef.current) return;
    const res = saveCustomScenarios(customScenarios);
    if (!res.ok && res.error) showToast(`自建项目保存失败：${res.error}`);
  }, [customScenarios, showToast]);

  useEffect(() => {
    if (initialMountRef.current) return;
    const res = saveCustomPlaylists(customPlaylists);
    if (!res.ok && res.error) showToast(`自建清单保存失败：${res.error}`);
  }, [customPlaylists, showToast]);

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
    if (!res.ok && res.error) {
      showToast(`自定义音频保存失败：${res.error}（建议单个音频小于 300KB）`);
    }
  }, [customAudio, showToast]);

  useEffect(() => {
    initialMountRef.current = false;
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
        setComprehensive(IDLE_COMPREHENSIVE_STATE);
        setActivePlaylist(null);
        setTunerSession(null);
        setActiveScenarioId(targetScen.id);
        setQuickTweak(nextTweak);
        setScenarioTweaks((map) => ({ ...map, [targetScen.id]: nextTweak }));
        syncedScenarioJsonRef.current = JSON.stringify(targetScen);
        syncedTweakJsonRef.current = JSON.stringify(nextTweak);
        engineRef.current?.setScenario(targetScen, nextTweak);
        showToast(
          settingsRef.current.display.language === 'en-US'
            ? `Loaded Seed Challenge "${targetScen.name}" · Seed ${seedChallenge.seedCode}`
            : `已载入同种子挑战「${targetScen.name}」· 种子 ${seedChallenge.seedCode}`,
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
        showToast('分享链接无效或已损坏，已忽略');
        return;
      }
      setEditingScenario(decoded);
      setActiveModal('editor');
      showToast(`已载入分享项目「${decoded.name}」，点击保存即可加入项目库`);
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, [allScenarios, showToast]);

  // Refs for fresh state inside engine callbacks
  const settingsRef = useRef(settings);
  const historyRef = useRef(history);
  const comprehensiveRef = useRef(comprehensive);
  const playlistRef = useRef(activePlaylist);
  const tunerRef = useRef(tunerSession);
  const activeScenarioRef = useRef(activeScenario);
  const quickTweakRef = useRef(quickTweak);
  const scenarioTweaksRef = useRef(scenarioTweaks);
  settingsRef.current = settings;
  historyRef.current = history;
  comprehensiveRef.current = comprehensive;
  playlistRef.current = activePlaylist;
  tunerRef.current = tunerSession;
  activeScenarioRef.current = activeScenario;
  quickTweakRef.current = quickTweak;
  scenarioTweaksRef.current = scenarioTweaks;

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

  const applyStandardOverrides = useCallback((scenarioId: string, disableFreeplay: boolean) => {
    const pb = getBestScoreForScenario(historyRef.current, scenarioId);
    const ov: EngineRunOverrides = {
      baseSens: null,
      sniperMult: null,
      forcedWeapon: null,
      requireScope: false,
      disableFreeplay,
      pbTargetScore: pb,
    };
    engineRef.current?.setRunOverrides(ov);
  }, []);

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
      settingsRef.current,
      activeScenarioRef.current,
      quickTweakRef.current,
      {
        onHudUpdate: (snapshot) => hudStore.setSnapshot(snapshot),
        onRunComplete: handleRunComplete,
      },
    );
    engine.setRunOverrides({
      pbTargetScore: getBestScoreForScenario(historyRef.current, activeScenarioRef.current.id),
    });
    engine.setCustomAudio(customAudio);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync settings into live engine
  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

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
      const inTimedSession =
        (comprehensiveRef.current.active && !comprehensiveRef.current.completed) ||
        Boolean(playlistRef.current && !playlistRef.current.completed);
      applyStandardOverrides(activeScenario.id, inTimedSession);
    }
  }, [activeScenario, applyStandardOverrides]);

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
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = viewportFrameRef.current;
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
      engineRef.current?.start();
      return;
    }
    if (
      pl &&
      !pl.completed &&
      inspectedRun &&
      pl.runs[pl.currentIndex]?.id === inspectedRun.id
    ) {
      setActivePlaylist(markPlaylistRetry(pl));
      applyStandardOverrides(activeScenarioRef.current.id, true);
      engineRef.current?.start();
      return;
    }
    // Retrying any historical run (even with the same scenarioId) must exit active continuous/tuner sessions
    // so the replay cannot overwrite the active session step or be hijacked into blind tuning.
    setComprehensive(IDLE_COMPREHENSIVE_STATE);
    setActivePlaylist(null);
    setTunerSession(null);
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
        engineRef.current?.start();
        return;
      }
    }
    applyStandardOverrides(activeScenarioRef.current.id, false);
    engineRef.current?.start();
  }, [allScenarios, applyStandardOverrides, inspectedRun, syncEngineScenarioNow]);

  // Dismiss result modal cleanly back to idle (prevents stuck `phase === 'finished'`)
  const dismissRunResult = useCallback(() => {
    setActiveModal(null);
    if (hudStore.getSnapshot().phase === 'finished') {
      engineRef.current?.stopToIdle();
    }
  }, [hudStore]);

  // Global hotkeys when modals are open (safe F11 cancelable check + R retry)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11' && e.cancelable) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (
        activeModal === 'run_result' &&
        e.code === settingsRef.current.controls.keybinds.restart &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        retryCurrentStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, retryCurrentStep, toggleFullscreen]);

  // Scenario selection helper — ALWAYS cleanly exits tuner/comprehensive/playlist on resetSession
  const selectScenario = useCallback(
    (id: string, durationOverride?: number, resetSession = true) => {
      const target = allScenarios.find((s) => s.id === id);
      if (!target) return;
      if (resetSession) {
        setComprehensive(IDLE_COMPREHENSIVE_STATE);
        setActivePlaylist(null);
        setTunerSession(null);
        applyStandardOverrides(target.id, false);
      }
      setActiveScenarioId(target.id);
      pushRecent(target.id);
      const remembered = resetSession ? scenarioTweaksRef.current[target.id] : undefined;
      const nextTweak: QuickTweak = remembered
        ? {
            ...remembered,
            durationSec: durationOverride ?? remembered.durationSec,
          }
        : {
            sizeMultiplier: resetSession ? 1 : quickTweakRef.current.sizeMultiplier,
            speedMultiplier: resetSession ? 1 : quickTweakRef.current.speedMultiplier,
            durationSec:
              durationOverride ??
              target.defaultDurationSec ??
              settingsRef.current.training.defaultDurationSec,
            forceCounterStrafe: resetSession ? undefined : quickTweakRef.current.forceCounterStrafe,
          };
      setQuickTweak(nextTweak);
      syncEngineScenarioNow(target, nextTweak);
    },
    [allScenarios, applyStandardOverrides, pushRecent, syncEngineScenarioNow],
  );

  // Explicit step advancement for Comprehensive / Playlist (shared by RunResultModal AND idle HUD CTA!)
  const continueActiveSession = useCallback(() => {
    const comp = comprehensiveRef.current;
    if (comp.active && !comp.completed) {
      const { next, nextScenarioId } = advanceComprehensiveSession(comp);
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
      engineRef.current?.start();
      return;
    }

    const pl = playlistRef.current;
    if (pl && !pl.completed) {
      const { next, nextStep } = advancePlaylistSession(pl);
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
      engineRef.current?.start();
    }
  }, [allScenarios, applyStandardOverrides, pushRecent, syncEngineScenarioNow]);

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
      engineRef.current?.start();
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

    const inTimedSession =
      (comp.active && !comp.completed) || Boolean(pl && !pl.completed);
    applyStandardOverrides(activeScenarioRef.current.id, inTimedSession);
    engineRef.current?.start();
  }, [allScenarios, applyStandardOverrides, continueActiveSession, syncEngineScenarioNow]);

  const startComprehensive = useCallback(() => {
    setActivePlaylist(null);
    setTunerSession(null);
    const nextComp = createComprehensiveSession();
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
    engineRef.current?.start();
  }, [allScenarios, applyStandardOverrides, pushRecent, syncEngineScenarioNow]);

  const startPlaylist = useCallback(
    (playlist: TrainingPlaylist) => {
      if (playlist.id === 'pl-comprehensive') {
        startComprehensive();
        return;
      }
      const nextRun = createPlaylistRun(playlist, allScenarios);
      if (!nextRun) {
        showToast('清单内暂无有效训练项目');
        return;
      }
      setComprehensive(IDLE_COMPREHENSIVE_STATE);
      setTunerSession(null);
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
      engineRef.current?.start();
    },
    [allScenarios, applyStandardOverrides, pushRecent, showToast, startComprehensive, syncEngineScenarioNow],
  );

  // Next step label for RunResultModal (only shown when viewing the active session's just-completed step)
  const nextStepLabel = useMemo(() => {
    if (
      isInspectingActiveCompRun &&
      comprehensive.currentIndex + 1 < comprehensive.scenarioIds.length
    ) {
      const nextIdx = comprehensive.currentIndex + 1;
      const nextId = comprehensive.scenarioIds[nextIdx];
      const scen = allScenarios.find((s) => s.id === nextId);
      return `下一项：${scen?.name ?? nextId} (${nextIdx + 1}/${comprehensive.scenarioIds.length})`;
    }
    if (
      isInspectingActivePlaylistRun &&
      activePlaylist &&
      activePlaylist.currentIndex + 1 < activePlaylist.expandedQueue.length
    ) {
      const nextIdx = activePlaylist.currentIndex + 1;
      const step = activePlaylist.expandedQueue[nextIdx];
      return `下一项：${step.label} (${nextIdx + 1}/${activePlaylist.expandedQueue.length})`;
    }
    return null;
  }, [
    activePlaylist,
    allScenarios,
    comprehensive,
    isInspectingActiveCompRun,
    isInspectingActivePlaylistRun,
  ]);

  const cancelSession = useCallback(() => {
    setComprehensive(IDLE_COMPREHENSIVE_STATE);
    setActivePlaylist(null);
    setTunerSession(null);
    applyStandardOverrides(activeScenarioRef.current.id, false);
    engineRef.current?.stopToIdle();
    showToast(
      settingsRef.current.display.language === 'en-US'
        ? 'Exited active training session'
        : '已退出当前连续训练流程',
    );
  }, [applyStandardOverrides, showToast]);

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

  const handleCycleTheme = useCallback((next: DisplaySettings['uiTheme']) => {
    setSettings((prev) => ({
      ...prev,
      display: { ...prev.display, uiTheme: next },
    }));
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const handleApplySuggestedSens = useCallback(
    (sens: number) => {
      updateActiveSens(sens);
      showToast(`已将当前灵敏度更新为 ${sens.toFixed(3)}`);
    },
    [showToast, updateActiveSens],
  );

  // Tuner handlers
  const handleStartTunerSession = useCallback(
    (mode: TunerMode, totalRounds: number, trialDurationSec: number, baseSens: number) => {
      setComprehensive(IDLE_COMPREHENSIVE_STATE);
      setActivePlaylist(null);
      const next = createTunerSession({ mode, baseSens, totalRounds, trialDurationSec });
      setTunerSession(next);
    },
    [],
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
      engineRef.current?.start();
    },
    [allScenarios, syncEngineScenarioNow],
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
        showToast(
          settingsRef.current.display.language === 'en-US'
            ? `Applied sniper scope multiplier ${rounded.toFixed(3)}×`
            : `已应用狙击开镜倍率 ${rounded.toFixed(3)}×`,
        );
      } else {
        updateActiveSens(rounded);
        showToast(
          settingsRef.current.display.language === 'en-US'
            ? `Applied recommended sensitivity ${rounded.toFixed(3)}`
            : `已应用推荐灵敏度 ${rounded.toFixed(3)}`,
        );
      }
      engineRef.current?.setRunOverrides(null);
      setTunerSession(null);
      setActiveModal(null);
    },
    [showToast, updateActiveSens],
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
      setComprehensive(IDLE_COMPREHENSIVE_STATE);
      setActivePlaylist(null);
      setTunerSession(null);
      setActiveScenarioId(normalized.id);
      pushRecent(normalized.id);
      const nextTweak: QuickTweak = {
        sizeMultiplier: 1,
        speedMultiplier: 1,
        durationSec: normalized.defaultDurationSec,
      };
      setQuickTweak(nextTweak);
      setEditingScenario(null);
      setActiveModal(null);
      showToast(`已保存自定义项目「${normalized.name}」`);
      syncEngineScenarioNow(normalized, nextTweak);
      applyStandardOverrides(normalized.id, false);
      if (playImmediately) {
        engineRef.current?.start();
      }
    },
    [applyStandardOverrides, pushRecent, showToast, syncEngineScenarioNow],
  );

  const handleDeleteCustomScenario = useCallback(
    (id: string) => {
      setCustomScenarios((prev) => prev.filter((s) => s.id !== id));
      setFavorites((prev) => prev.filter((x) => x !== id));
      if (activeScenarioRef.current.id === id) {
        setActiveScenarioId('four-target');
      }
      showToast('已删除自定义项目');
    },
    [showToast],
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
      showToast(`已保存训练清单「${normalized.name}」`);
    },
    [showToast],
  );

  const handleDeleteCustomPlaylist = useCallback(
    (id: string) => {
      setCustomPlaylists((prev) => prev.filter((p) => p.id !== id));
      showToast('已删除自定义清单');
    },
    [showToast],
  );

  // Backup export/import with strict field-level error messages
  const handleExportBackup = useCallback(() => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`openaim-backup-${stamp}.json`, exportFullBackup(), 'application/json');
    showToast(
      settingsRef.current.display.language === 'en-US'
        ? 'Full JSON backup exported'
        : '已导出完整 JSON 备份',
    );
  }, [showToast]);

  const handleExportCsv = useCallback(() => {
    if (historyRef.current.length === 0) {
      showToast(
        settingsRef.current.display.language === 'en-US'
          ? 'No runs available to export'
          : '暂无训练记录可导出',
      );
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `openaim-runs-${stamp}.csv`,
      exportRunsToCsv(historyRef.current),
      'text/csv;charset=utf-8',
    );
    showToast(
      settingsRef.current.display.language === 'en-US'
        ? `Exported ${historyRef.current.length} runs to CSV`
        : `已导出 ${historyRef.current.length} 条记录到 CSV`,
    );
  }, [showToast]);

  const handleImportBackup = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        const { bundle, error } = validateAndParseFullBackup(raw);
        if (!bundle) {
          showToast(`备份导入失败：${error ?? '格式无效'}`);
          return;
        }
        setSettings({ ...bundle.settings, onboardingDone: true });
        setHistory(bundle.history);
        setCustomScenarios(bundle.customScenarios);
        setCustomPlaylists(bundle.customPlaylists);
        setFavorites(bundle.favorites);
        showToast(
          `已恢复备份：${bundle.history.length} 条记录 / ${bundle.customScenarios.length} 个自建项目`,
        );
      };
      reader.readAsText(file);
    },
    [showToast],
  );

  const handleResetAllData = useCallback(() => {
    clearAllLocalData();
    const fresh: AppSettings = { ...structuredClone(DEFAULT_SETTINGS), onboardingDone: true };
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
    setComprehensive(IDLE_COMPREHENSIVE_STATE);
    setActivePlaylist(null);
    setTunerSession(null);
    setActiveScenarioId('four-target');
    setScenarioTweaks({});
    setCustomAudio({});
    setQuickTweak({
      sizeMultiplier: 1,
      speedMultiplier: 1,
      durationSec: fresh.training.defaultDurationSec,
    });
    engineRef.current?.setCustomAudio({});
    engineRef.current?.setRunOverrides(null);
    setActiveModal(null);
    showToast('已初始化全部本地设置与记录');
  }, [showToast]);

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
      showToast(dataUrl ? `已更新自定义 ${slot} 音效` : `已恢复默认 ${slot} 音效`);
    },
    [showToast],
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
  const openRankCard = useCallback(() => setActiveModal('rank_card'), []);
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
    selectScenario('preaim-peek');
    showToast(
      settingsRef.current.display.language === 'en-US'
        ? 'Switched to Tactical Map Pre-Aim · Pick any of 12 Valorant maps & slice with A/D'
        : '已切换至「预瞄挑战」· 支持全 12 图 30 条攻防路线，使用 A/D 切角排点',
    );
  }, [selectScenario, showToast]);
  const selectPreaimRoute = useCallback((routeId: PreaimRouteId) => {
    setSettings((prev) => ({
      ...prev,
      training: { ...prev.training, preaimRouteId: routeId },
    }));
  }, []);
  const togglePreaimTeaching = useCallback((teachingMode: boolean) => {
    setSettings((prev) => ({
      ...prev,
      training: { ...prev.training, preaimTeachingMode: teachingMode },
    }));
  }, []);
  const togglePreaimSpawnMode = useCallback(
    (spawnMode: 'full' | 'random') => {
      setSettings((prev) => ({
        ...prev,
        training: { ...prev.training, preaimSpawnMode: spawnMode },
      }));
    },
    [],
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
      setActivePlaylist({
        ...pl,
        currentIndex: nextIdx,
        loadedScenarioId: nextStep.scenarioId,
        pendingAdvance: false,
      });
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
      engineRef.current?.start();
      return;
    }
    if (nextQuickDrillTarget.kind === 'comprehensive' && comprehensiveRef.current.active) {
      const comp = comprehensiveRef.current;
      const nextIdx = comp.currentIndex + 1;
      const nextId = comp.scenarioIds[nextIdx];
      if (!nextId) return;
      const scen = allScenarios.find((s) => s.id === nextId);
      if (!scen) return;
      setComprehensive({
        ...comp,
        currentIndex: nextIdx,
        loadedScenarioId: nextId,
        pendingAdvance: false,
      });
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
      engineRef.current?.start();
      return;
    }
    if (nextQuickDrillTarget.kind === 'saved') {
      selectScenario(nextQuickDrillTarget.scenarioId);
      setActiveModal(null);
      engineRef.current?.start();
    }
  }, [
    allScenarios,
    applyStandardOverrides,
    nextQuickDrillTarget,
    pushRecent,
    selectScenario,
    syncEngineScenarioNow,
  ]);

  return (
    <div className="ms-shell-bg flex h-screen w-screen flex-col overflow-hidden select-none">
      <TopBar
        theme={settings.display.uiTheme}
        lang={settings.display.language}
        historyCount={history.length}
        canInstallPwa={Boolean(deferredInstallPrompt)}
        onInstallPwa={handleInstallPwa}
        onToggleLang={handleToggleLang}
        onOpenRankCard={openRankCard}
        onCycleTheme={handleCycleTheme}
        onOpenSettings={openSettings}
        onOpenMetricsInfo={openMetricsInfo}
        onOpenConverter={openConverter}
        onOpenHistory={openHistory}
        onGoHome={goHome}
      />

      {/* Main 3-column tactical dashboard */}
      <main className="flex min-h-0 flex-1 gap-3.5 overflow-hidden px-3.5 py-3">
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
        />

        {/* Center 3D Shooting Range Viewport Column */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            ref={viewportFrameRef}
            className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border shadow-lg"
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
              onChangeAdsMode={updateAdsMode}
              onStartComprehensive={startComprehensive}
              onOpenTuner={openTuner}
              onResume={resumeEngine}
              onRestart={restartEngine}
              onStopToIdle={stopEngineToIdle}
              onOpenSettings={openSettings}
              onToggleFullscreen={toggleFullscreen}
              onCancelSession={cancelSession}
            />
          </div>

          <ViewportFooterMeta
            hudStore={hudStore}
            scenario={activeScenario}
            settings={settings}
            durationSec={quickTweak.durationSec}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
          />
        </section>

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
          onSelectPreaimRoute={selectPreaimRoute}
          onTogglePreaimTeaching={togglePreaimTeaching}
          onTogglePreaimSpawnMode={togglePreaimSpawnMode}
        />
      </main>

      {/* Lazy-loaded Modals: only mounted & fetched when active */}
      <Suspense fallback={null}>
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
            sceneSettings={settings.scene}
            onClose={() => setActiveModal(null)}
            onSelectOnly={(id) => selectScenario(id)}
            onSelectAndPlay={(id) => {
              const scen = allScenarios.find((s) => s.id === id);
              if (!scen) return;
              selectScenario(id);
              setActiveModal(null);
              const tw: QuickTweak = {
                sizeMultiplier: 1,
                speedMultiplier: 1,
                durationSec: scen.defaultDurationSec,
              };
              syncEngineScenarioNow(scen, tw);
              applyStandardOverrides(scen.id, false);
              engineRef.current?.start();
            }}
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
            initialScenario={editingScenario}
            sceneSettings={settings.scene}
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
              showToast(`已应用 ${GAME_PRESETS[game].name} 灵敏度 ${sens.toFixed(3)} @ ${dpi} DPI`);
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
          />
        )}

        {activeModal === 'comprehensive_result' && (
          <ComprehensiveResultModal
            open
            runs={comprehensive.runs}
            settings={settings}
            onClose={() => {
              setComprehensive(IDLE_COMPREHENSIVE_STATE);
              setActiveModal(null);
              engineRef.current?.stopToIdle();
            }}
            onRestart={startComprehensive}
            onApplySuggestedSens={handleApplySuggestedSens}
            onOpenTuner={() => {
              setComprehensive(IDLE_COMPREHENSIVE_STATE);
              engineRef.current?.stopToIdle();
              setActiveModal('tuner');
            }}
          />
        )}

        {activeModal === 'playlists' && (
          <PlaylistsModal
            open
            lang={settings.display.language}
            playlists={allPlaylists}
            scenarios={allScenarios}
            onClose={() => setActiveModal(null)}
            onStartPlaylist={startPlaylist}
            onSaveCustomPlaylist={handleSaveCustomPlaylist}
            onDeleteCustomPlaylist={handleDeleteCustomPlaylist}
          />
        )}

        {activeModal === 'playlist_result' && (
          <PlaylistResultModal
            open
            playlist={activePlaylist?.playlist ?? null}
            runs={activePlaylist?.runs ?? []}
            onClose={() => {
              setActivePlaylist(null);
              setActiveModal(null);
              engineRef.current?.stopToIdle();
            }}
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
              showToast('已清空全部历史记录');
            }}
            onExportCsv={handleExportCsv}
            onExportJson={handleExportBackup}
            onImportJson={handleImportBackup}
          />
        )}

        {activeModal === 'trend' && (
          <TrendModal
            open
            scenario={trendScenario}
            history={history}
            onClose={() => setActiveModal(null)}
            onInspectRun={inspectHistoricalRun}
            onPlayScenario={(id) => {
              const scen = allScenarios.find((s) => s.id === id);
              if (!scen) return;
              selectScenario(id);
              setActiveModal(null);
              const tw: QuickTweak = {
                sizeMultiplier: 1,
                speedMultiplier: 1,
                durationSec: scen.defaultDurationSec,
              };
              syncEngineScenarioNow(scen, tw);
              applyStandardOverrides(scen.id, false);
              engineRef.current?.start();
            }}
          />
        )}

        {activeModal === 'rank_card' && (
          <RankCardModal
            open
            history={history}
            scenarios={allScenarios}
            settings={settings}
            onClose={() => setActiveModal(null)}
            onPlayScenario={(id) => {
              const scen = allScenarios.find((s) => s.id === id);
              if (!scen) return;
              selectScenario(id);
              setActiveModal(null);
              const remembered = scenarioTweaksRef.current[scen.id];
              const tw: QuickTweak = remembered ?? {
                sizeMultiplier: 1,
                speedMultiplier: 1,
                durationSec: scen.defaultDurationSec,
              };
              syncEngineScenarioNow(scen, tw);
              applyStandardOverrides(scen.id, false);
              engineRef.current?.start();
            }}
          />
        )}

        {activeModal === 'metrics_info' && (
          <MetricsInfoModal open onClose={() => setActiveModal(null)} />
        )}
      </Suspense>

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

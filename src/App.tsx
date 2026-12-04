import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import {
  BUILTIN_PLAYLISTS,
  BUILTIN_SCENARIOS,
  COMPREHENSIVE_SCENARIO_IDS,
  DEFAULT_SETTINGS,
  GAME_PRESETS,
  clearAllLocalData,
  computeActualFov,
  createTunerSession,
  exportFullBackup,
  exportRunsToCsv,
  getActiveSens,
  getYawForGame,
  loadCustomPlaylists,
  loadCustomScenarios,
  loadFavorites,
  loadHistory,
  loadRecent,
  loadSettings,
  parseFullBackup,
  recordTunerTrial,
  saveCustomPlaylists,
  saveCustomScenarios,
  saveFavorites,
  saveHistory,
  saveRecent,
  saveSettings,
  submitTunerChoice,
} from './core';
import type {
  ActiveModal,
  ActivePlaylistRun,
  AppSettings,
  ComprehensiveSessionState,
  DisplaySettings,
  GameId,
  HitSoundPreset,
  LiveHudSnapshot,
  PeripheralProfile,
  QuickTweak,
  RunTelemetry,
  ScenarioConfig,
  TrainingPlaylist,
  TunerMode,
  TunerSessionState,
} from './core';
import { AimEngine } from './engine';
import { LeftSidebar, RightSidebar, TopBar, ViewportHud } from './components/shell';
import type { SidebarFilter } from './components/shell';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { SettingsModal } from './components/modals/settings/SettingsModal';
import { LibraryModal } from './components/modals/LibraryModal';
import { ScenarioEditorModal } from './components/modals/ScenarioEditorModal';
import { TunerModal } from './components/modals/TunerModal';
import { FlashModal } from './components/modals/FlashModal';
import { ConverterModal } from './components/modals/ConverterModal';
import { RunResultModal } from './components/modals/RunResultModal';
import { ComprehensiveResultModal } from './components/modals/ComprehensiveResultModal';
import { PlaylistsModal } from './components/modals/PlaylistsModal';
import { PlaylistResultModal } from './components/modals/PlaylistResultModal';
import { HistoryModal } from './components/modals/HistoryModal';
import { TrendModal } from './components/modals/TrendModal';
import { MetricsInfoModal } from './components/modals/MetricsInfoModal';

function makeInitialHud(durationSec: number): LiveHudSnapshot {
  return {
    phase: 'idle',
    countdownValue: 0,
    timeRemainingSec: durationSec,
    elapsedSec: 0,
    score: 0,
    hits: 0,
    shots: 0,
    kills: 0,
    headshots: 0,
    accuracyPct: 0,
    streak: 0,
    trackingPct: 0,
    avgReactionMs: 0,
    fps: 0,
    frameTimeMs: 0,
    rawInputActive: false,
    pointerLocked: false,
    playerSpeed: 0,
    counterStrafeClean: true,
    isScoped: false,
    zoomLevel: 1,
    activeSlot: 'primary',
    flashState: {
      blindAlpha: 0,
      warningDir: null,
      feedbackText: null,
      dodged: 0,
      total: 0,
    },
    hitMarker: {
      kind: 'none',
      seq: 0,
    },
    preaimLastErrorDeg: null,
    moveErrorNorm: 0,
    fireErrorNorm: 0,
  };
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

const IDLE_COMPREHENSIVE: ComprehensiveSessionState = {
  active: false,
  scenarioIds: [...COMPREHENSIVE_SCENARIO_IDS],
  currentIndex: 0,
  runs: [],
  completed: false,
};

export default function App(): React.ReactElement {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [history, setHistory] = useState<RunTelemetry[]>(() => loadHistory());
  const [customScenarios, setCustomScenarios] = useState<ScenarioConfig[]>(() => loadCustomScenarios());
  const [customPlaylists, setCustomPlaylists] = useState<TrainingPlaylist[]>(() => loadCustomPlaylists());
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecent());

  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter>('recent');
  const [activeScenarioId, setActiveScenarioId] = useState<string>('four-target');
  const [quickTweak, setQuickTweak] = useState<QuickTweak>(() => ({
    sizeMultiplier: 1,
    speedMultiplier: 1,
    durationSec: loadSettings().training.defaultDurationSec,
  }));

  const [activeModal, setActiveModal] = useState<ActiveModal>(() =>
    loadSettings().onboardingDone ? null : 'onboarding',
  );
  const [editingScenario, setEditingScenario] = useState<ScenarioConfig | null>(null);
  const [trendScenarioId, setTrendScenarioId] = useState<string>('four-target');
  const [inspectedRun, setInspectedRun] = useState<RunTelemetry | null>(null);
  const [previousBestForRun, setPreviousBestForRun] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Multi-drill session states
  const [comprehensive, setComprehensive] = useState<ComprehensiveSessionState>(IDLE_COMPREHENSIVE);
  const [activePlaylist, setActivePlaylist] = useState<ActivePlaylistRun | null>(null);
  const [tunerSession, setTunerSession] = useState<TunerSessionState | null>(null);

  const [hud, setHud] = useState<LiveHudSnapshot>(() =>
    makeInitialHud(loadSettings().training.defaultDurationSec),
  );

  const allScenarios = useMemo(
    () => [...BUILTIN_SCENARIOS, ...customScenarios],
    [customScenarios],
  );
  const allPlaylists = useMemo(
    () => [...BUILTIN_PLAYLISTS, ...customPlaylists],
    [customPlaylists],
  );
  const activeScenario = useMemo(
    () => allScenarios.find((s) => s.id === activeScenarioId) ?? BUILTIN_SCENARIOS[0],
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
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist changes
  useEffect(() => {
    saveSettings(settings);
    document.documentElement.setAttribute('data-theme', settings.display.uiTheme);
    document.documentElement.setAttribute(
      'data-large-font',
      settings.display.largeFont ? 'true' : 'false',
    );
  }, [settings]);

  useEffect(() => saveHistory(history), [history]);
  useEffect(() => saveCustomScenarios(customScenarios), [customScenarios]);
  useEffect(() => saveCustomPlaylists(customPlaylists), [customPlaylists]);
  useEffect(() => saveFavorites(favorites), [favorites]);
  useEffect(() => saveRecent(recentIds), [recentIds]);

  // Refs for fresh state inside engine callbacks
  const settingsRef = useRef(settings);
  const historyRef = useRef(history);
  const comprehensiveRef = useRef(comprehensive);
  const playlistRef = useRef(activePlaylist);
  const tunerRef = useRef(tunerSession);
  settingsRef.current = settings;
  historyRef.current = history;
  comprehensiveRef.current = comprehensive;
  playlistRef.current = activePlaylist;
  tunerRef.current = tunerSession;

  const viewportFrameRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AimEngine | null>(null);
  const syncedScenarioKeyRef = useRef<string>('');

  const scenarioSyncKey = useCallback((scen: ScenarioConfig, tw: QuickTweak) => {
    return JSON.stringify([scen, tw]);
  }, []);

  const syncEngineScenario = useCallback(
    (scen: ScenarioConfig, tw: QuickTweak) => {
      const key = scenarioSyncKey(scen, tw);
      syncedScenarioKeyRef.current = key;
      engineRef.current?.setScenario(scen, tw);
    },
    [scenarioSyncKey],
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

    const prevBest = historyRef.current
      .filter((r) => r.scenarioId === run.scenarioId)
      .reduce<number | null>((best, r) => (best === null || r.score > best ? r.score : best), null);

    // 1. Check active blind-test tuner trial first (don't pollute normal leaderboard with blind outlier sens if desired? Still save to history? Keep blind trials clean inside tuner!)
    const t = tunerRef.current;
    if (t && (t.stage === 'trial_a' || t.stage === 'trial_b')) {
      const updated = recordTunerTrial(t, run);
      setTunerSession(updated);
      engineRef.current?.setSensitivityOverride(null);
      setActiveModal('tuner');
      return;
    }

    // Record normal / playlist / comprehensive runs to local history
    setHistory((prev) => [run, ...prev].slice(0, 300));
    setPreviousBestForRun(prevBest);
    setInspectedRun(run);

    // 2. Comprehensive 5-item session
    const comp = comprehensiveRef.current;
    if (comp.active && !comp.completed) {
      const nextRuns = [...comp.runs, run];
      const nextIndex = comp.currentIndex + 1;
      if (nextIndex >= comp.scenarioIds.length) {
        setComprehensive({
          ...comp,
          runs: nextRuns,
          currentIndex: nextIndex,
          completed: true,
        });
        setActiveModal('comprehensive_result');
      } else {
        setComprehensive({
          ...comp,
          runs: nextRuns,
          currentIndex: nextIndex,
        });
        setActiveModal('run_result');
      }
      return;
    }

    // 3. Training playlist session
    const pl = playlistRef.current;
    if (pl && !pl.completed) {
      const nextRuns = [...pl.runs, run];
      const nextIndex = pl.currentIndex + 1;
      if (nextIndex >= pl.expandedQueue.length) {
        setActivePlaylist({
          ...pl,
          runs: nextRuns,
          currentIndex: nextIndex,
          completed: true,
        });
        setActiveModal('playlist_result');
      } else {
        setActivePlaylist({
          ...pl,
          runs: nextRuns,
          currentIndex: nextIndex,
        });
        setActiveModal('run_result');
      }
      return;
    }

    setActiveModal('run_result');
  }, []);

  // Mount Three.js engine once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    syncedScenarioKeyRef.current = scenarioSyncKey(activeScenario, quickTweak);
    const engine = new AimEngine(
      host,
      settingsRef.current,
      activeScenario,
      quickTweak,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onRunComplete: handleRunComplete,
      },
    );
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

  // Sync active scenario & quickTweak into live engine ONLY when not already synced synchronously
  useEffect(() => {
    const key = scenarioSyncKey(activeScenario, quickTweak);
    if (syncedScenarioKeyRef.current === key) return;
    syncedScenarioKeyRef.current = key;
    engineRef.current?.setScenario(activeScenario, quickTweak);
  }, [activeScenario, quickTweak, scenarioSyncKey]);

  // Track browser fullscreen state + F11 toggle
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

  // Global hotkeys when modals are open (e.g. R to retry from RunResultModal)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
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
        setActiveModal(null);
        engineRef.current?.start();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, toggleFullscreen]);

  // Scenario selection helper
  const selectScenario = useCallback(
    (id: string, durationOverride?: number, resetSession = true) => {
      const target = allScenarios.find((s) => s.id === id);
      if (!target) return;
      if (resetSession) {
        setComprehensive(IDLE_COMPREHENSIVE);
        setActivePlaylist(null);
        if (tunerRef.current && (tunerRef.current.stage === 'trial_a' || tunerRef.current.stage === 'trial_b')) {
          engineRef.current?.setSensitivityOverride(null);
        }
      }
      setActiveScenarioId(target.id);
      pushRecent(target.id);
      setQuickTweak((prev) => ({
        sizeMultiplier: resetSession ? 1 : prev.sizeMultiplier,
        speedMultiplier: resetSession ? 1 : prev.speedMultiplier,
        durationSec: durationOverride ?? target.defaultDurationSec ?? settingsRef.current.training.defaultDurationSec,
      }));
      engineRef.current?.stopToIdle();
    },
    [allScenarios, pushRecent],
  );

  // Start actions
  const startSingle = useCallback(() => {
    setActiveModal(null);
    const t = tunerRef.current;
    if (t && (t.stage === 'trial_a' || t.stage === 'trial_b')) {
      const val = t.stage === 'trial_a' ? t.sensA : t.sensB;
      engineRef.current?.setSensitivityOverride(val, t.mode === 'sniper' ? 'sniper' : 'base');
    } else {
      engineRef.current?.setSensitivityOverride(null);
    }
    engineRef.current?.start();
  }, []);

  const startComprehensive = useCallback(() => {
    setActivePlaylist(null);
    setTunerSession(null);
    engineRef.current?.setSensitivityOverride(null);
    const firstId = COMPREHENSIVE_SCENARIO_IDS[0];
    setComprehensive({
      active: true,
      scenarioIds: [...COMPREHENSIVE_SCENARIO_IDS],
      currentIndex: 0,
      runs: [],
      completed: false,
    });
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
    syncEngineScenario(firstScen, nextTweak);
    engineRef.current?.start();
  }, [allScenarios, pushRecent, syncEngineScenario]);

  const startPlaylist = useCallback(
    (playlist: TrainingPlaylist) => {
      if (playlist.id === 'pl-comprehensive') {
        startComprehensive();
        return;
      }
      const expandedQueue: ActivePlaylistRun['expandedQueue'] = [];
      for (const item of playlist.items) {
        const scen = allScenarios.find((s) => s.id === item.scenarioId);
        if (!scen) continue;
        const reps = Math.max(1, item.reps);
        for (let r = 1; r <= reps; r++) {
          expandedQueue.push({
            scenarioId: scen.id,
            durationSec: item.durationSec,
            label: reps > 1 ? `${scen.name} (${r}/${reps})` : scen.name,
          });
        }
      }
      if (expandedQueue.length === 0) {
        showToast('清单内暂无有效训练项目');
        return;
      }
      setComprehensive(IDLE_COMPREHENSIVE);
      setTunerSession(null);
      engineRef.current?.setSensitivityOverride(null);
      setActivePlaylist({
        playlist,
        expandedQueue,
        currentIndex: 0,
        runs: [],
        completed: false,
      });
      const first = expandedQueue[0];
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
      syncEngineScenario(firstScen, nextTweak);
      engineRef.current?.start();
    },
    [allScenarios, pushRecent, showToast, startComprehensive, syncEngineScenario],
  );

  // Next step inside RunResultModal for Comprehensive / Playlist
  const nextStepInfo = useMemo(() => {
    if (comprehensive.active && !comprehensive.completed && comprehensive.currentIndex < comprehensive.scenarioIds.length) {
      const nextId = comprehensive.scenarioIds[comprehensive.currentIndex];
      const scen = allScenarios.find((s) => s.id === nextId);
      return {
        label: `下一项：${scen?.name ?? nextId} (${comprehensive.currentIndex + 1}/${comprehensive.scenarioIds.length})`,
        run: () => {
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
          syncEngineScenario(scen, tw);
          engineRef.current?.start();
        },
      };
    }
    if (activePlaylist && !activePlaylist.completed && activePlaylist.currentIndex < activePlaylist.expandedQueue.length) {
      const step = activePlaylist.expandedQueue[activePlaylist.currentIndex];
      const scen = allScenarios.find((s) => s.id === step.scenarioId);
      return {
        label: `下一项：${step.label} (${activePlaylist.currentIndex + 1}/${activePlaylist.expandedQueue.length})`,
        run: () => {
          if (!scen) return;
          const tw: QuickTweak = {
            sizeMultiplier: 1,
            speedMultiplier: 1,
            durationSec: step.durationSec,
          };
          setActiveScenarioId(scen.id);
          pushRecent(scen.id);
          setQuickTweak(tw);
          setActiveModal(null);
          syncEngineScenario(scen, tw);
          engineRef.current?.start();
        },
      };
    }
    return null;
  }, [activePlaylist, allScenarios, comprehensive, pushRecent, syncEngineScenario]);

  const cancelSession = useCallback(() => {
    setComprehensive(IDLE_COMPREHENSIVE);
    setActivePlaylist(null);
    setTunerSession(null);
    engineRef.current?.setSensitivityOverride(null);
    engineRef.current?.stopToIdle();
    showToast('已退出当前连续训练流程');
  }, [showToast]);

  // Settings update helpers
  const updateActiveSens = useCallback((sens: number) => {
    const safe = Math.round(Math.max(0.01, Math.min(20, sens)) * 1000) / 1000;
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
      setComprehensive(IDLE_COMPREHENSIVE);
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
      const val = which === 'A' ? t.sensA : t.sensB;
      setActiveScenarioId(scen.id);
      setQuickTweak(nextTweak);
      setActiveModal(null);
      syncEngineScenario(scen, nextTweak);
      engineRef.current?.setSensitivityOverride(val, t.mode === 'sniper' ? 'sniper' : 'base');
      engineRef.current?.start();
    },
    [allScenarios, syncEngineScenario],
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
        showToast(`已应用狙击开镜倍率 ${rounded.toFixed(3)}×`);
      } else {
        updateActiveSens(rounded);
        showToast(`已应用推荐灵敏度 ${rounded.toFixed(3)}`);
      }
      engineRef.current?.setSensitivityOverride(null);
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
      if (playImmediately) {
        syncEngineScenario(normalized, nextTweak);
        engineRef.current?.start();
      }
    },
    [pushRecent, showToast, syncEngineScenario],
  );

  const handleDeleteCustomScenario = useCallback(
    (id: string) => {
      setCustomScenarios((prev) => prev.filter((s) => s.id !== id));
      setFavorites((prev) => prev.filter((x) => x !== id));
      if (activeScenarioId === id) {
        setActiveScenarioId('four-target');
      }
      showToast('已删除自定义项目');
    },
    [activeScenarioId, showToast],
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

  // Backup export/import
  const handleExportBackup = useCallback(() => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`mslab-local-backup-${stamp}.json`, exportFullBackup(), 'application/json');
    showToast('已导出完整 JSON 备份');
  }, [showToast]);

  const handleExportCsv = useCallback(() => {
    if (history.length === 0) {
      showToast('暂无训练记录可导出');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`mslab-local-runs-${stamp}.csv`, exportRunsToCsv(history), 'text/csv;charset=utf-8');
    showToast(`已导出 ${history.length} 条记录到 CSV`);
  }, [history, showToast]);

  const handleImportBackup = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseFullBackup(raw);
        if (!parsed) {
          showToast('备份文件格式无效，请选择 MsLab Local JSON 备份');
          return;
        }
        setSettings({ ...parsed.settings, onboardingDone: true });
        setHistory(parsed.history);
        setCustomScenarios(parsed.customScenarios);
        setCustomPlaylists(parsed.customPlaylists);
        setFavorites(parsed.favorites);
        showToast(`已恢复备份：${parsed.history.length} 条记录 / ${parsed.customScenarios.length} 个自建项目`);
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
    setRecentIds(['four-target', 'bot-tracking', 'three-target', 'single-chain', 'reaction-single']);
    setActiveScenarioId('four-target');
    setQuickTweak({ sizeMultiplier: 1, speedMultiplier: 1, durationSec: fresh.training.defaultDurationSec });
    setActiveModal(null);
    showToast('已初始化全部本地设置与记录');
  }, [showToast]);

  const handleTestSound = useCallback(
    (kind: 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash' | 'dodge', preset?: HitSoundPreset) => {
      const audio = engineRef.current?.getAudio();
      if (!audio) return;
      audio.unlock();
      audio.testSound(kind, preset);
    },
    [],
  );

  const preset = GAME_PRESETS[settings.game.activeGame];
  const yaw = getYawForGame(settings.game.activeGame, settings.game.customYaw);
  const { hfov, vfov } = computeActualFov(
    settings.game.activeGame,
    settings.display.aspectRatio,
    settings.game.customHfov,
  );
  const activeSens = getActiveSens(settings.game);

  return (
    <div className="ms-shell-bg flex h-screen w-screen flex-col overflow-hidden select-none">
      <TopBar
        theme={settings.display.uiTheme}
        historyCount={history.length}
        onCycleTheme={handleCycleTheme}
        onOpenSettings={() => {
          engineRef.current?.pause();
          setActiveModal('settings');
        }}
        onOpenMetricsInfo={() => setActiveModal('metrics_info')}
        onOpenConverter={() => setActiveModal('converter')}
        onOpenHistory={() => setActiveModal('history')}
        onGoHome={() => {
          engineRef.current?.stopToIdle();
          setActiveModal(null);
        }}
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
          onSelectScenario={(id) => selectScenario(id)}
          onToggleFavorite={toggleFavorite}
          onOpenTrend={(id) => {
            setTrendScenarioId(id);
            setActiveModal('trend');
          }}
          onOpenLibrary={() => setActiveModal('library')}
          onOpenTuner={() => setActiveModal('tuner')}
          onOpenPlaylists={() => setActiveModal('playlists')}
          onStartPreaim={() => {
            selectScenario('preaim-peek');
            showToast('已切换至「预瞄挑战」· 使用 A/D 拉出掩体清点');
          }}
          onOpenFlash={() => setActiveModal('flash')}
          onToggleFlashQuick={() => {
            setSettings((prev) => ({
              ...prev,
              flash: { ...prev.flash, enabled: !prev.flash.enabled },
            }));
          }}
          onUpdateDpi={updateDpi}
          onUpdateSens={updateActiveSens}
          onUpdateDuration={(sec) => {
            setQuickTweak((prev) => ({ ...prev, durationSec: sec }));
            setSettings((prev) => ({
              ...prev,
              training: { ...prev.training, defaultDurationSec: sec },
            }));
          }}
          onToggleRawInput={() => {
            setSettings((prev) => ({
              ...prev,
              game: { ...prev.game, useRawInput: !prev.game.useRawInput },
            }));
          }}
          onOpenConverter={() => setActiveModal('converter')}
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

            {/* Tactical HUD Overlay */}
            <ViewportHud
              hud={hud}
              scenario={activeScenario}
              settings={settings}
              quickTweak={quickTweak}
              isFullscreen={isFullscreen}
              comprehensive={comprehensive}
              activePlaylist={activePlaylist}
              tunerSession={tunerSession}
              onStartSingle={startSingle}
              onStartComprehensive={startComprehensive}
              onOpenTuner={() => setActiveModal('tuner')}
              onResume={() => engineRef.current?.resume()}
              onRestart={() => engineRef.current?.restart()}
              onStopToIdle={() => engineRef.current?.stopToIdle()}
              onOpenSettings={() => setActiveModal('settings')}
              onToggleFullscreen={toggleFullscreen}
              onCancelSession={cancelSession}
            />
          </div>

          {/* Slim bottom viewport meta bar matching mslab.gg */}
          <div
            className="mt-2 flex items-center justify-between gap-3 px-1 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <div className="flex items-center gap-2 overflow-hidden">
              <div
                className="hidden h-1 w-28 overflow-hidden rounded-full sm:block"
                style={{ backgroundColor: 'var(--border-main)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width:
                      hud.phase === 'running' && quickTweak.durationSec > 0
                        ? `${Math.min(100, Math.max(0, (hud.elapsedSec / quickTweak.durationSec) * 100))}%`
                        : '18%',
                    backgroundColor:
                      hud.phase === 'running' ? 'var(--accent-teal)' : 'var(--border-strong)',
                  }}
                />
              </div>
              <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
                {activeScenario.name}
              </span>
              {settings.flash.enabled && (
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{
                    backgroundColor: 'var(--accent-teal-soft)',
                    color: 'var(--accent-teal)',
                  }}
                >
                  背闪开启
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-3 font-mono-num tracking-wide">
              <span>
                {preset.shortName} · SENS {activeSens.toFixed(3)} · {yaw}° YAW · {hfov.toFixed(2)}° HFOV ·{' '}
                {vfov.toFixed(2)}° VFOV
              </span>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-sans font-medium transition-colors hover:opacity-80"
                style={{
                  borderColor: 'var(--border-main)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-secondary)',
                }}
                title="全屏切换 (F11)"
              >
                {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                {isFullscreen ? '退出全屏' : '全屏 F11'}
              </button>
            </div>
          </div>
        </section>

        <RightSidebar
          activeScenario={activeScenario}
          history={history}
          settings={settings}
          quickTweak={quickTweak}
          onUpdateSens={updateActiveSens}
          onUpdateQuickTweak={(patch) => setQuickTweak((prev) => ({ ...prev, ...patch }))}
          onResetQuickTweak={() =>
            setQuickTweak({
              sizeMultiplier: 1,
              speedMultiplier: 1,
              durationSec: activeScenario.defaultDurationSec,
            })
          }
          onUpdatePeripherals={updatePeripherals}
          onOpenTrend={(id) => {
            setTrendScenarioId(id);
            setActiveModal('trend');
          }}
          onInspectRun={inspectHistoricalRun}
          onOpenEditorForActive={() => {
            setEditingScenario(activeScenario);
            setActiveModal('editor');
          }}
          onOpenNewScenario={() => {
            setEditingScenario(null);
            setActiveModal('editor');
          }}
          onExportBackup={handleExportBackup}
          onExportCsv={handleExportCsv}
          onImportBackup={handleImportBackup}
        />
      </main>

      {/* Modals */}
      <OnboardingModal
        open={activeModal === 'onboarding'}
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

      <SettingsModal
        open={activeModal === 'settings'}
        settings={settings}
        onClose={() => setActiveModal(null)}
        onSave={(next) => {
          setSettings(next);
          setQuickTweak((prev) => ({ ...prev, durationSec: next.training.defaultDurationSec }));
          setActiveModal(null);
          showToast('设置已保存并实时生效');
        }}
        onResetAllData={handleResetAllData}
        onOpenConverter={() => setActiveModal('converter')}
        onTestSound={handleTestSound}
      />

      <LibraryModal
        open={activeModal === 'library'}
        scenarios={allScenarios}
        activeScenarioId={activeScenario.id}
        favorites={favorites}
        sceneSettings={settings.scene}
        onClose={() => setActiveModal(null)}
        onSelectOnly={(id) => {
          selectScenario(id);
        }}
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
          syncEngineScenario(scen, tw);
          engineRef.current?.start();
        }}
        onToggleFavorite={toggleFavorite}
        onCreateCustom={() => {
          setEditingScenario(null);
          setActiveModal('editor');
        }}
        onEditScenario={(scen) => {
          setEditingScenario(scen);
          setActiveModal('editor');
        }}
        onDeleteCustom={handleDeleteCustomScenario}
        onImportScenarioJson={(scen) => handleSaveCustomScenario(scen, false)}
      />

      <ScenarioEditorModal
        open={activeModal === 'editor'}
        initialScenario={editingScenario}
        sceneSettings={settings.scene}
        onClose={() => setActiveModal(null)}
        onSave={handleSaveCustomScenario}
      />

      <TunerModal
        open={activeModal === 'tuner'}
        session={tunerSession}
        settings={settings}
        scenarios={allScenarios}
        onClose={() => setActiveModal(null)}
        onStartSession={handleStartTunerSession}
        onLaunchTrial={handleLaunchTunerTrial}
        onSubmitChoice={handleSubmitTunerChoice}
        onApplyRecommendation={handleApplyTunerRecommendation}
        onResetSession={() => {
          engineRef.current?.setSensitivityOverride(null);
          setTunerSession(null);
        }}
      />

      <FlashModal
        open={activeModal === 'flash'}
        flash={settings.flash}
        onClose={() => setActiveModal(null)}
        onChange={(nextFlash) =>
          setSettings((prev) => ({
            ...prev,
            flash: nextFlash,
          }))
        }
        onTestFlashAudio={() => handleTestSound('flash')}
      />

      <ConverterModal
        open={activeModal === 'converter'}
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

      <RunResultModal
        open={activeModal === 'run_result'}
        run={inspectedRun}
        scenario={inspectedScenario}
        previousBestScore={previousBestForRun}
        nextStepLabel={nextStepInfo?.label ?? null}
        onClose={() => setActiveModal(null)}
        onRetry={() => {
          setActiveModal(null);
          if (inspectedRun && inspectedRun.scenarioId !== activeScenario.id) {
            const scen = allScenarios.find((s) => s.id === inspectedRun.scenarioId);
            if (scen) {
              setActiveScenarioId(scen.id);
              const tw: QuickTweak = {
                sizeMultiplier: 1,
                speedMultiplier: 1,
                durationSec: scen.defaultDurationSec,
              };
              setQuickTweak(tw);
              syncEngineScenario(scen, tw);
            }
          }
          engineRef.current?.start();
        }}
        onNextStep={nextStepInfo?.run}
        onApplySuggestedSens={handleApplySuggestedSens}
      />

      <ComprehensiveResultModal
        open={activeModal === 'comprehensive_result'}
        runs={comprehensive.runs}
        settings={settings}
        onClose={() => {
          setComprehensive(IDLE_COMPREHENSIVE);
          setActiveModal(null);
        }}
        onRestart={startComprehensive}
        onApplySuggestedSens={handleApplySuggestedSens}
        onOpenTuner={() => {
          setComprehensive(IDLE_COMPREHENSIVE);
          setActiveModal('tuner');
        }}
      />

      <PlaylistsModal
        open={activeModal === 'playlists'}
        playlists={allPlaylists}
        scenarios={allScenarios}
        onClose={() => setActiveModal(null)}
        onStartPlaylist={startPlaylist}
        onSaveCustomPlaylist={handleSaveCustomPlaylist}
        onDeleteCustomPlaylist={handleDeleteCustomPlaylist}
      />

      <PlaylistResultModal
        open={activeModal === 'playlist_result'}
        playlist={activePlaylist?.playlist ?? null}
        runs={activePlaylist?.runs ?? []}
        onClose={() => {
          setActivePlaylist(null);
          setActiveModal(null);
        }}
        onRestart={() => {
          if (activePlaylist) startPlaylist(activePlaylist.playlist);
        }}
        onInspectRun={(run) => {
          setInspectedRun(run);
          setPreviousBestForRun(null);
          setActiveModal('run_result');
        }}
      />

      <HistoryModal
        open={activeModal === 'history'}
        history={history}
        scenarios={allScenarios}
        onClose={() => setActiveModal(null)}
        onInspectRun={(run) => {
          setInspectedRun(run);
          setPreviousBestForRun(null);
          setActiveModal('run_result');
        }}
        onDeleteRun={(runId) => setHistory((prev) => prev.filter((r) => r.id !== runId))}
        onClearHistory={() => {
          setHistory([]);
          showToast('已清空全部历史记录');
        }}
        onExportCsv={handleExportCsv}
        onExportJson={handleExportBackup}
        onImportJson={handleImportBackup}
      />

      <TrendModal
        open={activeModal === 'trend'}
        scenario={trendScenario}
        history={history}
        onClose={() => setActiveModal(null)}
        onInspectRun={(run) => {
          setInspectedRun(run);
          setPreviousBestForRun(null);
          setActiveModal('run_result');
        }}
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
          syncEngineScenario(scen, tw);
          engineRef.current?.start();
        }}
      />

      <MetricsInfoModal
        open={activeModal === 'metrics_info'}
        onClose={() => setActiveModal(null)}
      />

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

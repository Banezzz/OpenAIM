import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PreaimRouteBar } from '../../components/common/PreaimRouteBar';
import { PlaylistResultModal } from '../../components/modals/PlaylistResultModal';
import { PlaylistsModal } from '../../components/modals/PlaylistsModal';
import { RankCardModal } from '../../components/modals/RankCardModal';
import { RunResultModal } from '../../components/modals/RunResultModal';
import { V6_PRO_VALORANT_CROSSHAIRS } from '../../components/modals/settings/SceneCrosshairTabs';
import { SettingsModal } from '../../components/modals/settings/SettingsModal';
import { RightSidebar } from '../../components/shell/RightSidebar';
import { ViewportHud } from '../../components/shell/ViewportHud';
import { AimEngine } from '../../engine/AimEngine';
import {
  BENCHMARK_DRILLS,
  BUILTIN_PLAYLISTS,
  BUILTIN_SCENARIOS,
  DEFAULT_SETTINGS,
  IDLE_COMPREHENSIVE_STATE,
  PREAIM_ROUTES,
  buildWeaknessPrescription,
  createHudStore,
  createPlaylistRun,
  decodeCustomPreaimOverlay,
  encodeCustomPreaimOverlay,
  evaluateBenchmarkLadder,
  getDefenderHeadPosition,
  getPreaimRandomSlotCount,
  getPreaimRouteById,
  localizePlaylist,
  localizeScenario,
  resolveEffectivePreaimRoute,
  type AppSettings,
  type CustomPreaimAngleInput,
  type LiveHudSnapshot,
  type QuickTweak,
  type RunTelemetry,
} from '../index';

const CJK_REGEX = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

interface MockListenerTarget {
  addEventListener: (type: string, cb: (e: unknown) => void) => void;
  removeEventListener: (type: string, cb: (e: unknown) => void) => void;
  dispatch: (type: string, eventInit?: Record<string, unknown>) => void;
}

function createListenerTarget(): MockListenerTarget {
  const map = new Map<string, Set<(e: unknown) => void>>();
  return {
    addEventListener(type, cb) {
      let set = map.get(type);
      if (!set) {
        set = new Set();
        map.set(type, set);
      }
      set.add(cb);
    },
    removeEventListener(type, cb) {
      map.get(type)?.delete(cb);
    },
    dispatch(type, eventInit = {}) {
      const set = map.get(type);
      if (!set) return;
      const evt = {
        type,
        preventDefault: () => {},
        stopPropagation: () => {},
        ...eventInit,
      };
      for (const cb of [...set]) {
        cb(evt);
      }
    },
  };
}

interface HeadlessDomHarness {
  container: HTMLElement;
  dispatchCanvas: (type: string, eventInit?: Record<string, unknown>) => void;
  dispatchWindow: (type: string, eventInit?: Record<string, unknown>) => void;
  tickFrames: (frames: number, frameMs?: number) => void;
}

function withHeadlessBrowserDom<T>(run: (harness: HeadlessDomHarness) => T): T {
  const g = globalThis as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevGetComputedStyle = g.getComputedStyle;
  const prevHTMLElement = g.HTMLElement;
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevNow = performance.now.bind(performance);

  let clockMs = 1_000;
  let rafSeq = 0;
  let latestRafCb: ((ts: number) => void) | null = null;
  let lastCreatedCanvas: Record<string, unknown> | null = null;

  const winTarget = createListenerTarget();
  const docTarget = createListenerTarget();

  const makeMockElement = (
    tag: string,
  ): Record<string, unknown> & { __target: MockListenerTarget } => {
    const target = createListenerTarget();
    const children: unknown[] = [];
    const el: Record<string, unknown> & { __target: MockListenerTarget } = {
      tagName: tag.toUpperCase(),
      style: { position: 'static' },
      dataset: {},
      clientWidth: 1440,
      clientHeight: 900,
      width: 1440,
      height: 900,
      textContent: '',
      children,
      __target: target,
      appendChild(child: unknown) {
        children.push(child);
        return child;
      },
      removeChild(child: unknown) {
        const idx = children.indexOf(child);
        if (idx >= 0) children.splice(idx, 1);
        return child;
      },
      getBoundingClientRect() {
        return { left: 0, top: 0, width: 1440, height: 900, right: 1440, bottom: 900 };
      },
      addEventListener: target.addEventListener,
      removeEventListener: target.removeEventListener,
      getContext(contextId?: string) {
        if (contextId === '2d') {
          return new Proxy({} as CanvasRenderingContext2D, {
            get(t, prop) {
              if (prop in t) return Reflect.get(t, prop);
              return () => ({ addColorStop: () => {}, width: 40 });
            },
            set(t, prop, val) {
              return Reflect.set(t, prop, val);
            },
          });
        }
        return null;
      },
      requestPointerLock() {
        mockDoc.pointerLockElement = el;
        docTarget.dispatch('pointerlockchange');
      },
    };
    if (tag.toLowerCase() === 'canvas') {
      lastCreatedCanvas = el;
    }
    return el;
  };

  const mockDoc: Record<string, unknown> = {
    documentElement: { lang: 'zh-CN', dataset: {} },
    pointerLockElement: null,
    createElement: (tag: string) => makeMockElement(tag),
    querySelector: () => null,
    exitPointerLock() {
      if (mockDoc.pointerLockElement !== null) {
        mockDoc.pointerLockElement = null;
        docTarget.dispatch('pointerlockchange');
      }
    },
    addEventListener: docTarget.addEventListener,
    removeEventListener: docTarget.removeEventListener,
  };

  const mockWin: Record<string, unknown> = {
    devicePixelRatio: 1,
    innerWidth: 1440,
    innerHeight: 900,
    isSecureContext: true,
    requestAnimationFrame(cb: (ts: number) => void) {
      rafSeq += 1;
      latestRafCb = cb;
      return rafSeq;
    },
    cancelAnimationFrame() {
      latestRafCb = null;
    },
    addEventListener: winTarget.addEventListener,
    removeEventListener: winTarget.removeEventListener,
  };

  performance.now = () => clockMs;
  g.window = mockWin;
  g.document = mockDoc;
  g.HTMLElement = class MockHTMLElement {};
  g.getComputedStyle = (el: { style?: { position?: string } }) => ({
    position: el?.style?.position ?? 'static',
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: { webdriver: true, userAgent: 'HeadlessTest' },
    configurable: true,
  });

  const containerObj = makeMockElement('div');
  const container = containerObj as unknown as HTMLElement;
  const getEngineCanvas = ():
    | (Record<string, unknown> & { __target: MockListenerTarget })
    | null => {
    const children = containerObj.children as Array<
      Record<string, unknown> & { __target: MockListenerTarget }
    >;
    return children.find((c) => c.tagName === 'CANVAS') ?? (lastCreatedCanvas as never);
  };

  try {
    return run({
      container,
      dispatchCanvas(type, eventInit = {}) {
        const c = getEngineCanvas();
        c?.__target?.dispatch(type, { target: c, ...eventInit });
      },
      dispatchWindow(type, eventInit = {}) {
        winTarget.dispatch(type, eventInit);
      },
      tickFrames(frames, frameMs = 16.67) {
        for (let i = 0; i < frames; i++) {
          clockMs += frameMs;
          const cb = latestRafCb;
          if (cb) cb(clockMs);
        }
      },
    });
  } finally {
    performance.now = prevNow;
    g.window = prevWindow;
    g.document = prevDocument;
    g.HTMLElement = prevHTMLElement;
    g.getComputedStyle = prevGetComputedStyle;
    if (prevNavigator) {
      Object.defineProperty(globalThis, 'navigator', prevNavigator);
    }
  }
}

function makeBaseTweak(durationSec = 30): QuickTweak {
  return {
    sizeMultiplier: 1,
    speedMultiplier: 1,
    durationSec,
  };
}

describe('OpenAim v6.0 End-to-End Cross-Pillar Integration Suite', () => {
  it('expands Pre-Aim to 42 routes (21 Attack + 21 Defense), 502 angles across 30 3D sectors and roundtrips OA6P custom overlays', () => {
    expect(PREAIM_ROUTES.length).toBe(42);
    const totalAngles = PREAIM_ROUTES.reduce((acc, r) => acc + r.angles.length, 0);
    expect(totalAngles).toBe(502);

    const sectors = new Set(PREAIM_ROUTES.map((r) => r.floorZones));
    expect(sectors.size).toBe(30);

    // Haven & Lotus now cover all 3 sites (A, B, C), plus 4 surveyed Mid sectors
    for (const expectedId of [
      'ascent-mid-attack',
      'ascent-mid-defense',
      'haven-b-attack',
      'haven-b-defense',
      'split-mid-attack',
      'split-mid-defense',
      'breeze-mid-attack',
      'breeze-mid-defense',
      'lotus-b-attack',
      'lotus-b-defense',
      'sunset-mid-attack',
      'sunset-mid-defense',
    ] as const) {
      const route = getPreaimRouteById(expectedId);
      expect(route.angles.length).toBe(12);
    }

    const code = encodeCustomPreaimOverlay({
      routeId: 'ascent-mid-attack',
      name: 'Mid Top Cat Boosts',
      updatedAt: 1733800000000,
      angles: [
        {
          calloutZh: '中路高箱架点',
          calloutEn: 'Mid High Crate Hold',
          stance: 'crouch',
          position: [2.4, 1.35, -6.2],
          safePos: [0.5, 0, -1.2],
          peekPos: [1.6, 0, -1.2],
        },
      ],
    });
    expect(code.startsWith('OA6P-')).toBe(true);
    const decoded = decodeCustomPreaimOverlay(code);
    expect(decoded.overlay).not.toBeNull();
    expect(decoded.overlay?.routeId).toBe('ascent-mid-attack');
    expect(decoded.overlay?.angles).toHaveLength(1);
    expect(decoded.overlay?.angles[0].stance).toBe('crouch');
    expect(decoded.overlay?.angles[0].position).toEqual([2.4, 1.35, -6.2]);

    expect(decodeCustomPreaimOverlay('INVALID-CODE').overlay).toBeNull();

    // Forged routeId must be rejected by decodeCustomPreaimOverlay
    const forgedCode = encodeCustomPreaimOverlay({
      routeId: 'nonexistent-forged-route' as never,
      name: 'Forged',
      updatedAt: 1733800000000,
      angles: [
        {
          calloutZh: '点',
          calloutEn: 'Hold',
          stance: 'standing',
          position: [1, 0, -3],
          safePos: [0, 0, 0],
          peekPos: [1, 0, 0],
        },
      ],
    });
    expect(decodeCustomPreaimOverlay(forgedCode).overlay).toBeNull();

    // resolveEffectivePreaimRoute overlays custom angles for Minimap/RouteBar/RightSidebar
    const eff = resolveEffectivePreaimRoute('ascent-mid-attack', decoded.overlay!.angles);
    expect(eff.angles).toHaveLength(1);
    expect(eff.angles[0].id).toBe('ascent-mid-attack-custom-ang-1');
    expect(eff.angles[0].calloutEn).toBe('Mid High Crate Hold');
    expect(eff.playerSpawn.slice(0, 3)).toEqual([0.5, 0, -1.2]);
  });

  it('drives Pre-Aim custom recorder, checkpoint jump, weak-angle focus, radiant counter-fire, and goalReps auto-finish', () => {
    withHeadlessBrowserDom((h) => {
      const preaimScen = BUILTIN_SCENARIOS.find((s) => s.id === 'preaim-peek')!;
      const settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
      settings.training.clickToStart = false;
      settings.training.countdownSec = 0;
      settings.training.preaimRouteId = 'ascent-mid-attack';
      settings.training.preaimThreatLevel = 'radiant';

      const hudBox: { current: LiveHudSnapshot | null } = { current: null };
      const runBox: { current: RunTelemetry | null } = { current: null };
      const recordedCallbacks: Array<{ routeId: string; count: number }> = [];

      const engine = new AimEngine(h.container, settings, preaimScen, makeBaseTweak(45), {
        onHudUpdate: (snap) => {
          hudBox.current = snap;
        },
        onRunComplete: (run) => {
          runBox.current = run;
        },
        onCustomPreaimAnglesChange: (routeId, angles: CustomPreaimAngleInput[]) => {
          recordedCallbacks.push({ routeId, count: angles.length });
        },
      });

      try {
        // 1. Free-roam Custom Angle Recorder ([B] -> [N] -> [M])
        engine.togglePreaimRecorder(true);
        expect(hudBox.current?.preaimState?.recorderDraft?.active).toBe(true);
        engine.recordCustomPreaimStep('bot');
        expect(hudBox.current?.preaimState?.recorderDraft?.botPos).not.toBeNull();
        engine.recordCustomPreaimStep('safe');
        expect(hudBox.current?.preaimState?.recorderDraft?.safePos).not.toBeNull();
        const created = engine.recordCustomPreaimStep('peek');
        expect(created).not.toBeNull();
        expect(recordedCallbacks).toEqual([{ routeId: 'ascent-mid-attack', count: 1 }]);
        expect(hudBox.current?.preaimState?.customAngleCount).toBe(1);

        // Clear custom angles & disable recorder
        engine.togglePreaimRecorder(false);
        engine.setCustomPreaimAngles(null);
        expect(hudBox.current?.preaimState?.customAngleCount ?? 0).toBe(0);

        // 2. Checkpoint jump & random-mode checkpoint clamping
        engine.setPreaimCheckpoint(4);
        expect(hudBox.current?.preaimState?.checkpointIndex).toBe(4);
        expect(hudBox.current?.preaimState?.currentAngleIndex).toBe(4);

        const randomSettings = structuredClone(settings);
        randomSettings.training.preaimSpawnMode = 'random';
        engine.updateSettings(randomSettings);
        expect(hudBox.current?.preaimState?.checkpointIndex).toBeNull();
        engine.setPreaimCheckpoint(10);
        const expectedMaxIdx = getPreaimRandomSlotCount(12) - 1;
        expect(hudBox.current?.preaimState?.checkpointIndex).toBe(expectedMaxIdx);
        expect(hudBox.current?.preaimState?.currentAngleIndex).toBe(expectedMaxIdx);
        engine.updateSettings(settings);

        // 3. Weak-angle focus subset + Radiant threat counter-fire + goalReps: 1 auto-completion
        const route = getPreaimRouteById('ascent-mid-attack');
        const focusA = route.angles[0];
        const focusB = route.angles[1];
        engine.setRunOverrides({
          preaimRouteId: 'ascent-mid-attack',
          preaimThreatLevel: 'radiant',
          preaimFocusAngleIds: [focusA.id, focusB.id],
          goalReps: 1,
          disableFreeplay: true,
        });
        expect(hudBox.current?.preaimState?.totalAngles).toBe(2);

        engine.start();
        h.tickFrames(2, 16);

        // Place player at focusA.peekPos and wait > 215ms Radiant reaction window
        const internal = engine as unknown as {
          playerPos: { set: (x: number, y: number, z: number) => void };
          yawRad: number;
          pitchRad: number;
        };
        internal.playerPos.set(focusA.peekPos[0], focusA.peekPos[1], focusA.peekPos[2]);
        h.tickFrames(18, 20); // 360ms > 215ms Radiant reaction window
        expect(hudBox.current?.preaimState?.threatLevel).toBe('radiant');
        expect((hudBox.current?.preaimState?.counterFireCount ?? 0) >= 1).toBe(true);

        // Eliminate both focused angles so goalReps: 1 completes the run immediately
        for (const ang of [focusA, focusB]) {
          internal.playerPos.set(ang.peekPos[0], ang.peekPos[1], ang.peekPos[2]);
          const eyeY = ang.peekPos[1] + 1.62;
          const head = getDefenderHeadPosition(ang);
          const dx = head.x - ang.peekPos[0];
          const dy = head.y - eyeY;
          const dz = head.z - ang.peekPos[2];
          internal.yawRad = Math.atan2(-dx, -dz);
          internal.pitchRad = Math.atan2(dy, Math.hypot(dx, dz));
          h.tickFrames(2, 16);
          h.dispatchCanvas('mousedown', { button: 0 });
          h.tickFrames(1, 16);
          h.dispatchWindow('mouseup', { button: 0 });
          h.tickFrames(10, 20);
        }

        expect(runBox.current).not.toBeNull();
        expect(runBox.current!.preaimRouteId).toBe('ascent-mid-attack');
        expect((runBox.current!.preaimCounterFired ?? 0) >= 1).toBe(true);
        expect(runBox.current!.preaimAngles?.length).toBe(2);
      } finally {
        engine.dispose();
      }
    });
  });

  it('runs all 5 Valorant Combat-Transfer scenarios (incl. 3D smoke domes) and tags moving-shot flyers', () => {
    const combatIds = [
      'val-entry-dash',
      'val-spray-transfer',
      'val-double-swing',
      'val-audio-hold',
      'val-smoke-edge',
    ] as const;

    for (const id of combatIds) {
      const scen = BUILTIN_SCENARIOS.find((s) => s.id === id);
      expect(scen, `Missing built-in scenario ${id}`).toBeDefined();
      expect(scen!.builtIn).toBe(true);
      expect(scen!.isNew).toBe(true);
      expect(scen!.combatMechanic).toBeTruthy();

      const en = localizeScenario(scen!, 'en-US');
      expect(CJK_REGEX.test(`${en.name} ${en.subtitle} ${en.description}`)).toBe(false);

      withHeadlessBrowserDom((h) => {
        const settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
        settings.training.clickToStart = false;
        settings.training.countdownSec = 0;

        const hudBox: { current: LiveHudSnapshot | null } = { current: null };
        const engine = new AimEngine(h.container, settings, scen!, makeBaseTweak(15), {
          onHudUpdate: (snap) => {
            hudBox.current = snap;
          },
          onRunComplete: () => {},
        });
        try {
          engine.start();
          h.tickFrames(36, 18); // ~648ms (past audio_hold 450ms cue too)
          expect(hudBox.current?.phase).toBe('running');
          const activeTargets = (engine as unknown as { targets: unknown[] }).targets;
          expect(activeTargets.length).toBeGreaterThanOrEqual(1);
          if (id === 'val-spray-transfer' || id === 'val-double-swing') {
            expect(activeTargets.length).toBe(2);
          }
          if (id === 'val-smoke-edge') {
            const scene = (engine as unknown as { scene: { children: Array<{ name?: string }> } })
              .scene;
            expect(scene.children.length).toBeGreaterThan(0);
          }
        } finally {
          engine.dispose();
        }
      });
    }

    // Verify MissOffset.moving === true when firing while strafing in wide-swing-strafe
    withHeadlessBrowserDom((h) => {
      const strafeScen = BUILTIN_SCENARIOS.find((s) => s.id === 'wide-swing-strafe')!;
      const settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
      settings.training.clickToStart = false;
      settings.training.countdownSec = 0;

      const runBox: { current: RunTelemetry | null } = { current: null };
      const engine = new AimEngine(h.container, settings, strafeScen, makeBaseTweak(5), {
        onHudUpdate: () => {},
        onRunComplete: (run) => {
          runBox.current = run;
        },
      });
      try {
        engine.start();
        const internal = engine as unknown as { yawRad: number; pitchRad: number };
        internal.yawRad = 0.42;
        internal.pitchRad = 0.14;
        h.dispatchWindow('keydown', { code: 'KeyD', repeat: false });
        h.tickFrames(18, 20);
        h.dispatchCanvas('mousedown', { button: 0 });
        h.tickFrames(1, 16);
        h.dispatchWindow('mouseup', { button: 0 });
        h.dispatchWindow('keyup', { code: 'KeyD' });
        h.tickFrames(250, 22); // complete 5s run naturally
        expect(runBox.current).not.toBeNull();
        expect(runBox.current!.missOffsets.some((m) => m.moving === true)).toBe(true);
      } finally {
        engine.dispose();
      }
    });

    expect(V6_PRO_VALORANT_CROSSHAIRS.length).toBeGreaterThanOrEqual(5);
    const proNames = V6_PRO_VALORANT_CROSSHAIRS.map((p) => p.id).join(' ');
    expect(proNames).toContain('tenz');
    expect(proNames).toContain('demon1');
    expect(proNames).toContain('aspas');
  });

  it('validates parameterized playlists, Weakness Prescription, 6-Pillar Benchmarks, and zero-CJK en-US UI', () => {
    for (const plId of [
      'pl-preaim-world-tour',
      'pl-mid-control-mastery',
      'pl-valorant-combat-transfer',
      'pl-eco-to-gunround',
    ]) {
      const pl = BUILTIN_PLAYLISTS.find((p) => p.id === plId);
      expect(pl, `Missing playlist ${plId}`).toBeDefined();
      const zhPl = localizePlaylist(pl!, 'zh-CN');
      expect(CJK_REGEX.test(zhPl.name)).toBe(true);
      const enPl = localizePlaylist(pl!, 'en-US');
      expect(CJK_REGEX.test(`${enPl.name} ${enPl.subtitle} ${enPl.description}`)).toBe(false);
      const run = createPlaylistRun(enPl, BUILTIN_SCENARIOS);
      expect(run).not.toBeNull();
      expect(run!.expandedQueue.length).toBeGreaterThanOrEqual(5);
    }

    const ecoRun = createPlaylistRun(
      BUILTIN_PLAYLISTS.find((p) => p.id === 'pl-eco-to-gunround')!,
      BUILTIN_SCENARIOS,
    )!;
    expect(ecoRun.expandedQueue.map((s) => s.weaponOverride)).toEqual([
      'sheriff',
      'stinger',
      'guardian',
      'vandal',
      'operator',
    ]);

    // Cold-start prescription
    const coldRx = buildWeaknessPrescription([], BUILTIN_SCENARIOS, 'en-US');
    expect(coldRx.sampleRunCount).toBe(0);
    expect(coldRx.playlist.items.length).toBeGreaterThanOrEqual(3);
    expect(
      CJK_REGEX.test(
        `${coldRx.playlist.name} ${coldRx.playlist.subtitle} ${coldRx.playlist.description}`,
      ),
    ).toBe(false);

    // Telemetry-driven prescription + benchmark ladder
    const syntheticRun: RunTelemetry = {
      id: 'run-v6-test-1',
      scenarioId: 'preaim-peek',
      scenarioName: 'Tactical Map Pre-Aim',
      scoringMode: 'clicking',
      timestamp: Date.now(),
      durationSec: 45,
      score: 760,
      hits: 10,
      shots: 16,
      kills: 10,
      headshots: 7,
      accuracyPct: 62.5,
      headshotPct: 70,
      avgReactionMs: 390,
      avgTtkMs: 410,
      bestReactionMs: 310,
      trackingPct: 0,
      onTargetSec: 0,
      overshootRate: 0.42,
      undershootRate: 0.08,
      pathEfficiency: 0.74,
      counterStrafeRate: 0.58,
      avgPreaimErrorDeg: 5.2,
      flashesDodged: 0,
      flashesTotal: 0,
      maxStreak: 4,
      missOffsets: [
        { dxDeg: 1.8, dyDeg: -2.4, hit: false, moving: true },
        { dxDeg: -1.1, dyDeg: -1.9, hit: true, headshot: false, moving: false },
        { dxDeg: 0.3, dyDeg: -2.1, hit: true, headshot: false, moving: false },
        { dxDeg: -0.4, dyDeg: -1.8, hit: false, moving: true },
        { dxDeg: 0.6, dyDeg: -2.2, hit: true, headshot: false, moving: false },
        { dxDeg: -0.5, dyDeg: -2.0, hit: true, headshot: false, moving: false },
      ],
      velocitySamples: [180, 220, 195],
      sensitivity: 0.32,
      dpi: 800,
      edpi: 256,
      cm360: 51.0,
      gameId: 'valorant',
      diagnosis: {
        verdict: 'too_fast',
        headline: 'Slightly high overshoot rate',
        detail: 'Reduce base sensitivity slightly to stabilize micro-confirmations.',
        suggestedMultiplier: 0.95,
        suggestedSens: 0.304,
        confidence: 0.78,
      },
      preaimRouteId: 'ascent-mid-attack',
      preaimCounterFired: 3,
      preaimAngles: [
        {
          angleId: 'ascent-mid-attack-ang-1',
          order: 1,
          calloutZh: '中路高台',
          calloutEn: 'Mid Catwalk',
          cleared: true,
          errorDeg: 7.4,
          yawErrorDeg: 3.1,
          pitchErrorDeg: -2.8,
          exposureMs: 460,
          overPeeked: true,
          counterFired: 2,
        },
        {
          angleId: 'ascent-mid-attack-ang-2',
          order: 2,
          calloutZh: '披萨房深角',
          calloutEn: 'Pizza Cubby',
          cleared: true,
          errorDeg: 6.1,
          yawErrorDeg: -2.2,
          pitchErrorDeg: -2.1,
          exposureMs: 340,
          overPeeked: false,
          counterFired: 1,
        },
      ],
    };

    const warmRx = buildWeaknessPrescription([syntheticRun], BUILTIN_SCENARIOS, 'en-US');
    expect(warmRx.sampleRunCount).toBe(1);
    expect(warmRx.signals.length).toBeGreaterThanOrEqual(2);
    expect(
      CJK_REGEX.test(
        `${warmRx.playlist.name} ${warmRx.signals.map((s) => `${s.badgeEn} ${s.detailEn}`).join(' ')}`,
      ),
    ).toBe(false);

    expect(BENCHMARK_DRILLS.length).toBe(12);
    const ladder = evaluateBenchmarkLadder([
      { ...syntheticRun, scenarioId: 'four-target', score: 1350 },
    ]);
    expect(ladder.drills.length).toBe(12);
    expect(ladder.completedDrills).toBe(1);

    // Zero-CJK SSR verification across all v6.0 UI surfaces in en-US
    const enSettings: AppSettings = structuredClone(DEFAULT_SETTINGS);
    enSettings.display.language = 'en-US';
    enSettings.training.preaimRouteId = 'ascent-mid-attack';
    enSettings.training.preaimThreatLevel = 'hard';
    const enScenarios = BUILTIN_SCENARIOS.map((s) => localizeScenario(s, 'en-US'));
    const enPlaylists = BUILTIN_PLAYLISTS.map((p) => localizePlaylist(p, 'en-US'));
    const preaimEn = enScenarios.find((s) => s.id === 'preaim-peek')!;

    const hudStore = createHudStore(45);
    hudStore.setSnapshot({
      ...hudStore.getSnapshot(),
      phase: 'idle',
      preaimState: {
        routeId: 'ascent-mid-attack',
        spawnMode: 'full',
        threatLevel: 'hard',
        maxThreatRatio: 0,
        counterFireCount: 0,
        counterFireSeq: 0,
        counterFireCallout: null,
        checkpointIndex: 2,
        focusAngleIds: null,
        customAngleCount: 1,
        recorderDraft: {
          active: true,
          stance: 'standing',
          botPos: [1, 0, -4],
          safePos: [0, 0, 0],
        },
        activeAngleIds: ['ascent-mid-attack-ang-1'],
        overPeekAngleIds: [],
        playerX: 0,
        playerY: 0,
        playerZ: 0,
        playerYawRad: 0,
        clearedAngleIds: [],
        teachingMode: true,
        currentAngleIndex: 0,
        clearedCount: 0,
        totalAngles: 12,
        repsCompleted: 0,
        activeWaypointIndex: 0,
        lastError: null,
        isOverPeek: false,
        overPeekCount: 0,
      },
    });

    const surfaces: Array<[string, React.ReactElement]> = [
      [
        'PlaylistsModal',
        React.createElement(PlaylistsModal, {
          open: true,
          lang: 'en-US',
          playlists: enPlaylists,
          scenarios: enScenarios,
          history: [syntheticRun],
          onClose: () => {},
          onStartPlaylist: () => {},
          onSaveCustomPlaylist: () => {},
          onDeleteCustomPlaylist: () => {},
        }),
      ],
      [
        'RankCardModal-benchmarks',
        React.createElement(RankCardModal, {
          open: true,
          history: [syntheticRun],
          scenarios: enScenarios,
          settings: enSettings,
          initialTab: 'benchmarks',
          onClose: () => {},
          onPlayScenario: () => {},
          onStartBenchmarkScenario: () => {},
        }),
      ],
      [
        'RunResultModal',
        React.createElement(RunResultModal, {
          open: true,
          lang: 'en-US',
          run: syntheticRun,
          scenario: preaimEn,
          previousBestScore: 700,
          nextStepLabel: 'Next: Mid Control (2/6)',
          onClose: () => {},
          onRetry: () => {},
          onApplySuggestedSens: () => {},
          onDrillWeakPreaimAngles: () => {},
        }),
      ],
      [
        'SettingsModal-crosshair',
        React.createElement(SettingsModal, {
          open: true,
          settings: enSettings,
          initialTab: 'crosshair',
          onClose: () => {},
          onSave: () => {},
          onResetAllData: () => {},
          onOpenConverter: () => {},
          onTestSound: () => {},
        }),
      ],
      [
        'SettingsModal-scene',
        React.createElement(SettingsModal, {
          open: true,
          settings: enSettings,
          initialTab: 'scene',
          onClose: () => {},
          onSave: () => {},
          onResetAllData: () => {},
          onOpenConverter: () => {},
          onTestSound: () => {},
        }),
      ],
      [
        'PlaylistResultModal',
        React.createElement(PlaylistResultModal, {
          open: true,
          lang: 'en-US',
          playlist: enPlaylists.find((p) => p.id === 'pl-valorant-combat-transfer')!,
          runs: [syntheticRun],
          onClose: () => {},
          onRestart: () => {},
          onInspectRun: () => {},
        }),
      ],
      [
        'PreaimRouteBar-custom',
        React.createElement(PreaimRouteBar, {
          lang: 'en-US',
          routeId: 'ascent-mid-attack',
          teachingMode: true,
          spawnMode: 'full',
          threatLevel: 'hard',
          customAngleCount: 1,
          customPreaimAngles: [
            {
              calloutZh: '自定义架点 #1',
              calloutEn: 'Custom Hold #1',
              stance: 'standing',
              position: [1, 0, -5],
              safePos: [0, 0, 0],
              peekPos: [1, 0, 0],
            },
          ],
          activeAngleIds: ['ascent-mid-attack-custom-ang-1'],
          onSelectRoute: () => {},
          onToggleTeachingMode: () => {},
        }),
      ],
      [
        'PreaimRouteBar',
        React.createElement(PreaimRouteBar, {
          lang: 'en-US',
          routeId: 'ascent-mid-attack',
          teachingMode: true,
          spawnMode: 'random',
          threatLevel: 'hard',
          checkpointIndex: 2,
          customAngleCount: 1,
          onSelectRoute: () => {},
          onToggleTeachingMode: () => {},
          onToggleSpawnMode: () => {},
          onChangePreaimThreatLevel: () => {},
          onSelectPreaimCheckpoint: () => {},
        }),
      ],
      [
        'RightSidebar',
        React.createElement(RightSidebar, {
          activeScenario: preaimEn,
          history: [syntheticRun],
          settings: enSettings,
          quickTweak: makeBaseTweak(45),
          threatLevel: 'hard',
          preaimCheckpointIndex: 2,
          onUpdateSens: () => {},
          onUpdateQuickTweak: () => {},
          onResetQuickTweak: () => {},
          onUpdatePeripherals: () => {},
          onOpenTrend: () => {},
          onInspectRun: () => {},
          onOpenEditorForActive: () => {},
          onOpenNewScenario: () => {},
          onExportBackup: () => {},
          onExportCsv: () => {},
          onImportBackup: () => {},
          onSelectPreaimRoute: () => {},
          onTogglePreaimTeaching: () => {},
          onTogglePreaimSpawnMode: () => {},
          onChangePreaimThreatLevel: () => {},
          onSelectPreaimCheckpoint: () => {},
        }),
      ],
      [
        'ViewportHud-recorder',
        React.createElement(ViewportHud, {
          hudStore,
          scenario: preaimEn,
          settings: enSettings,
          quickTweak: makeBaseTweak(45),
          threatLevel: 'hard',
          isFullscreen: false,
          comprehensive: IDLE_COMPREHENSIVE_STATE,
          activePlaylist: null,
          tunerSession: null,
          onStartSingle: () => {},
          onStartComprehensive: () => {},
          onOpenTuner: () => {},
          onResume: () => {},
          onRestart: () => {},
          onStopToIdle: () => {},
          onOpenSettings: () => {},
          onToggleFullscreen: () => {},
          onCancelSession: () => {},
          onChangePreaimThreatLevel: () => {},
          onSelectPreaimCheckpoint: () => {},
          onTogglePreaimRecorder: () => {},
          onRecordPreaimStep: () => {},
          onClearCustomPreaim: () => {},
          onExportCustomPreaimCode: () => 'OA6P-TEST',
          onImportCustomPreaimCode: () => ({ ok: true }),
        }),
      ],
    ];

    for (const [label, el] of surfaces) {
      const html = renderToStaticMarkup(el);
      const match = html.match(CJK_REGEX);
      expect(match, `Unexpected CJK "${match?.[0]}" in en-US surface ${label}`).toBeNull();
      if (label === 'PreaimRouteBar-custom') {
        expect(html).toContain('Custom Hold #1');
        expect(html).toContain('1 / 1');
      }
    }

    const randomSidebarSettings: AppSettings = structuredClone(enSettings);
    randomSidebarSettings.training.preaimSpawnMode = 'random';
    const randomSidebarHtml = renderToStaticMarkup(
      React.createElement(RightSidebar, {
        activeScenario: preaimEn,
        history: [syntheticRun],
        settings: randomSidebarSettings,
        quickTweak: makeBaseTweak(45),
        threatLevel: 'hard',
        preaimCheckpointIndex: 10,
        onUpdateSens: () => {},
        onUpdateQuickTweak: () => {},
        onResetQuickTweak: () => {},
        onUpdatePeripherals: () => {},
        onOpenTrend: () => {},
        onInspectRun: () => {},
        onOpenEditorForActive: () => {},
        onOpenNewScenario: () => {},
        onExportBackup: () => {},
        onExportCsv: () => {},
        onImportBackup: () => {},
        onSelectPreaimRoute: () => {},
        onTogglePreaimTeaching: () => {},
        onTogglePreaimSpawnMode: () => {},
        onChangePreaimThreatLevel: () => {},
        onSelectPreaimCheckpoint: () => {},
      }),
    );
    expect(randomSidebarHtml).toContain('Checkpoint #7');
    expect(randomSidebarHtml).not.toContain('Checkpoint #11');
  });
});

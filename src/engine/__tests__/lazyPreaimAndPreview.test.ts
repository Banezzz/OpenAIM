import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/defaults';
import { ensurePreaimRouteLoaded } from '../../core/preaimPackLoader';
import { getAllLoadedPreaimRoutes, getLoadedPreaimRoute } from '../../core/preaimRouteStore';
import { PREAIM_BIOMES, PREAIM_STANDARD_GREYBOX, type PreaimRouteId } from '../../core/preaimTypes';
import { BUILTIN_SCENARIOS } from '../../core/scenarios';
import type { AppSettings, LiveHudSnapshot, RunTelemetry } from '../../core/types';
import { AimEngine } from '../AimEngine';
import type { SceneBuilder } from '../SceneBuilder';

// This file must never import `preaimMaps`: that module registers every pack synchronously, while
// these tests cover the browser case in which packs arrive one at a time.

let clockMs = 0;
let frame: ((ts: number) => void) | null = null;
let lockRequests = 0;

function makeElement(): Record<string, unknown> {
  return {
    style: { position: 'relative' },
    parentElement: null,
    appendChild: () => {},
    insertBefore: () => {},
    removeChild: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ width: 1280, height: 720 }),
    getContext: (id: string) =>
      id === '2d'
        ? new Proxy({}, { get: () => () => ({ addColorStop: () => {}, width: 40 }), set: () => true })
        : null,
    requestPointerLock: () => {
      lockRequests += 1;
    },
  };
}

beforeEach(() => {
  clockMs = 1_000;
  frame = null;
  lockRequests = 0;
  const events = { addEventListener: () => {}, removeEventListener: () => {} };
  vi.spyOn(performance, 'now').mockImplementation(() => clockMs);
  vi.stubGlobal('navigator', { webdriver: true, userAgent: 'HeadlessTest' });
  vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
  vi.stubGlobal('document', {
    ...events,
    documentElement: { lang: 'zh-CN', dataset: {} },
    pointerLockElement: null,
    createElement: makeElement,
    createElementNS: makeElement,
    querySelector: () => null,
    exitPointerLock: () => {},
  });
  vi.stubGlobal('window', {
    ...events,
    devicePixelRatio: 1,
    requestAnimationFrame: (cb: (ts: number) => void) => {
      frame = cb;
      return 1;
    },
    cancelAnimationFrame: () => {
      frame = null;
    },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function tick(frames: number): void {
  for (let i = 0; i < frames; i++) {
    clockMs += 16.67;
    frame?.(clockMs);
  }
}

interface EngineInternals {
  scene: THREE.Scene;
  sceneBuilder: SceneBuilder;
  renderer: unknown;
  camera: THREE.PerspectiveCamera;
  targets: Array<{
    hitFlash: number;
    handle: {
      hitMeshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
      setHitFlash: (amount: number, hitHex: string, baseHex: string) => void;
    };
  }>;
  audio: { updateSettings: (settings: unknown) => void };
  createWebGLRenderer: (antialias: boolean) => unknown;
  rebuildRenderer: (antialias: boolean) => void;
  webglAvailable: boolean;
}

function mount(scenarioId: string, routeId: PreaimRouteId = 'ascent-a-main') {
  const settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
  settings.training.preaimRouteId = routeId;
  settings.training.countdownSec = 0;
  settings.training.clickToStart = false;
  const snapshots: LiveHudSnapshot[] = [];
  const completed: RunTelemetry[] = [];
  const engine = new AimEngine(
    makeElement() as unknown as HTMLElement,
    settings,
    BUILTIN_SCENARIOS.find((s) => s.id === scenarioId)!,
    { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 60 },
    { onHudUpdate: (s) => snapshots.push(s), onRunComplete: (t) => completed.push(t) },
  );
  const selectRoute = (id: PreaimRouteId): void => {
    settings.training.preaimRouteId = id;
    engine.updateSettings(settings);
  };
  return {
    engine,
    settings,
    completed,
    selectRoute,
    hud: () => snapshots[snapshots.length - 1],
    internals: engine as unknown as EngineInternals,
  };
}

// Tests below run in order and load one more pack each, because the store is module state.
describe('Pre-Aim corridor with lazily loaded map packs', () => {
  it('runs a range scenario without any pack and without claiming to load one', () => {
    const { engine, hud, internals } = mount('four-target');
    expect(internals.sceneBuilder.getActivePreaimRoute()).toBeNull();
    engine.start();
    tick(5);
    expect(hud().phase).toBe('running');
    expect(hud().preaimRouteLoading).toBe(false);
    expect(getAllLoadedPreaimRoutes()).toHaveLength(0);
    engine.dispose();
  });

  it('waits in a neutral shell, refuses to run, then builds the requested map', async () => {
    const { engine, hud, internals, completed } = mount('preaim-peek', 'split-a-attack');
    const sky = () => `#${(internals.scene.background as THREE.Color).getHexString().toUpperCase()}`;

    expect(hud()).toMatchObject({ phase: 'idle', preaimState: null, preaimRouteLoading: true });
    expect(internals.scene.getObjectByName('preaim-waiting-floor')).toBeDefined();
    expect(sky()).toBe(PREAIM_STANDARD_GREYBOX.skyHex);

    engine.start();
    engine.restart();
    engine.togglePreaimRecorder(true);
    expect(engine.recordCustomPreaimStep('bot')).toBeNull();
    expect(engine.recordCustomPreaimStep('peek')).toBeNull();
    engine.setPreaimCheckpoint(2);
    engine.setPreaimCheckpoint(null);
    tick(30);
    expect(hud()).toMatchObject({ phase: 'idle', preaimState: null, preaimRouteLoading: true });
    expect(lockRequests).toBe(0);

    engine.setPreaimRouteLoadingState(false, 'network down');
    expect(hud()).toMatchObject({ preaimRouteLoading: false, preaimRouteLoadError: 'network down' });
    engine.setPreaimRouteLoadingState(true);
    expect(hud()).toMatchObject({ preaimRouteLoading: true, preaimRouteLoadError: null });

    const route = await ensurePreaimRouteLoaded('split-a-attack');
    engine.notifyPreaimRouteLoaded('split-a-attack');
    // The recorder is active, yet the shell's pose must not be carried onto the real map
    expect(hud()).toMatchObject({
      preaimRouteLoading: false,
      preaimRouteLoadError: null,
      preaimState: {
        routeId: 'split-a-attack',
        playerX: route.playerSpawn[0],
        playerZ: route.playerSpawn[2],
      },
    });
    expect(internals.scene.getObjectByName('preaim-waiting-floor')).toBeUndefined();
    expect(internals.scene.getObjectByName('preaim-map-split-a-attack')).toBeDefined();
    expect(sky()).toBe(PREAIM_BIOMES.split.skyHex);

    engine.togglePreaimRecorder(false);
    engine.start();
    tick(5);
    expect(hud().phase).toBe('running');
    expect(lockRequests).toBeGreaterThan(0);
    expect(completed).toHaveLength(0);
    engine.dispose();
  });

  it('ends a run whose route is replaced by one that is not loaded', async () => {
    const { engine, hud, internals, completed, selectRoute } = mount('preaim-peek', 'split-a-attack');
    engine.start();
    tick(5);
    expect(hud().phase).toBe('running');

    engine.setPreaimRouteLoadingState(false, 'stale error of the previous route');
    selectRoute('lotus-a-attack');
    tick(30);
    expect(hud()).toMatchObject({
      phase: 'idle',
      preaimState: null,
      preaimRouteLoading: true,
      preaimRouteLoadError: null,
    });
    expect(internals.sceneBuilder.getActivePreaimRoute()).toBeNull();
    expect(internals.scene.getObjectByName('preaim-map-split-a-attack')).toBeUndefined();
    expect(completed).toHaveLength(0);

    // A pack for a route that is no longer selected must not change what is shown
    engine.notifyPreaimRouteLoaded('split-a-attack');
    expect(hud()).toMatchObject({ preaimState: null, preaimRouteLoading: true });

    // A background prefetch registers packs without notifying the engine
    await ensurePreaimRouteLoaded('lotus-a-attack');
    engine.start();
    tick(5);
    expect(hud()).toMatchObject({ phase: 'running', preaimState: { routeId: 'lotus-a-attack' } });
    engine.dispose();
  });

  it('keeps a run untouched when its already built route is announced late', () => {
    const { engine, hud, internals } = mount('preaim-peek', 'split-a-attack');
    expect(getLoadedPreaimRoute('split-a-attack')).not.toBeNull();
    engine.start();
    tick(5);
    const before = [...internals.targets];
    engine.notifyPreaimRouteLoaded('split-a-attack');
    expect(internals.targets).toEqual(before);
    expect(internals.targets[0]).toBe(before[0]);
    expect(hud().phase).toBe('running');
    engine.dispose();
    expect(() => engine.notifyPreaimRouteLoaded('split-a-attack')).not.toThrow();
  });
});

describe('viewport and scene preview', () => {
  function fakeRenderer() {
    return {
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      render: vi.fn(),
      dispose: vi.fn(),
      domElement: makeElement(),
    };
  }

  it('touches the drawing buffer only when its dimensions change', () => {
    const { engine, settings, internals } = mount('four-target');
    const renderer = fakeRenderer();
    internals.renderer = renderer;
    engine.updateSettings(settings);
    expect(renderer.setPixelRatio).toHaveBeenCalledTimes(1);
    expect(renderer.setSize.mock.calls).toEqual([[1280, 720, false]]);

    settings.display.uiTheme = 'cyber_neon';
    settings.display.immersionMode = !settings.display.immersionMode;
    engine.updateSettings(settings);
    expect(renderer.setPixelRatio).toHaveBeenCalledTimes(1);
    expect(renderer.setSize).toHaveBeenCalledTimes(1);

    settings.display.renderScale = 0.75;
    engine.updateSettings(settings);
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(0.75);
    expect(renderer.setSize).toHaveBeenCalledTimes(1);

    settings.display.aspectRatio = '4:3';
    settings.display.stretched = true;
    engine.updateSettings(settings);
    expect(renderer.setSize).toHaveBeenLastCalledWith(960, 720, false);
    expect(internals.camera.aspect).toBeCloseTo(4 / 3, 5);

    // Same 960x720 buffer, so only the projection may change
    settings.display.stretched = false;
    engine.updateSettings(settings);
    expect(renderer.setSize).toHaveBeenCalledTimes(2);

    // A rebuilt renderer starts at the default canvas size and must be sized again
    const rebuilt = fakeRenderer();
    internals.webglAvailable = true;
    internals.createWebGLRenderer = () => rebuilt;
    internals.rebuildRenderer(!settings.display.antiAliasing);
    expect(rebuilt.setPixelRatio).toHaveBeenCalledWith(0.75);
    expect(rebuilt.setSize).toHaveBeenCalledWith(960, 720, false);
    engine.dispose();
  });

  it('previews arena, sky and target colors and reverts on the next settings sync', () => {
    const { engine, settings, internals } = mount('four-target');
    const renderer = fakeRenderer();
    internals.renderer = renderer;
    const audioSync = vi.spyOn(internals.audio, 'updateSettings');
    const fog = internals.scene.fog;
    const background = () => (internals.scene.background as THREE.Color).getHexString();
    const target = () => internals.targets[0].handle.hitMeshes[0].material.color.getHexString();
    const original = { sky: background(), target: target() };

    const preview = { ...settings.scene, skyColor: '#123456', targetColor: '#FF0000', autoComplementaryHit: true };
    engine.previewSceneColors(preview);
    expect(background()).toBe('123456');
    expect(target()).toBe('ff0000');
    expect(internals.scene.fog).toBe(fog);
    expect((fog as THREE.Fog).color.getHexString()).toBe('123456');

    // Full flash shows the complement of the previewed target color, not the saved hit color
    internals.targets[0].hitFlash = 1;
    engine.previewSceneColors(preview);
    expect(target()).toBe('00ffff');
    // The flash ends the way the frame loop ends it
    internals.targets[0].hitFlash = 0;
    internals.targets[0].handle.setHitFlash(0, '#00FFFF', '#FF0000');

    expect(audioSync).not.toHaveBeenCalled();
    expect(renderer.setSize).not.toHaveBeenCalled();

    engine.updateSettings(settings);
    expect(background()).toBe(original.sky);
    expect(target()).toBe(original.target);
    engine.dispose();
  });

  it('keeps the biome sky of a Pre-Aim map while previewing', () => {
    const { engine, settings, internals } = mount('preaim-peek', 'split-a-attack');
    engine.previewSceneColors({ ...settings.scene, skyColor: '#123456', wallColor: '#FF00FF' });
    expect(`#${(internals.scene.background as THREE.Color).getHexString().toUpperCase()}`).toBe(
      PREAIM_BIOMES.split.skyHex,
    );
    engine.dispose();
  });
});

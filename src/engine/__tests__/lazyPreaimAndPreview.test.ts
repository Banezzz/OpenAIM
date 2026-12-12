import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/defaults';
import { FLASH_AGENT_SPECS } from '../../core/flashMath';
import {
  __resetPreaimPackLoaderForTests,
  ensurePreaimRouteLoaded,
} from '../../core/preaimPackLoader';
import { getAllLoadedPreaimRoutes, getLoadedPreaimRoute } from '../../core/preaimRouteStore';
import {
  PREAIM_BIOMES,
  PREAIM_STANDARD_GREYBOX,
  type CustomPreaimAngleInput,
  type PreaimRouteId,
} from '../../core/preaimTypes';
import { BUILTIN_SCENARIOS } from '../../core/scenarios';
import type {
  AppSettings,
  FlashAgentType,
  LiveHudSnapshot,
  RunTelemetry,
} from '../../core/types';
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
  // Every test starts without any map pack and loads the ones it needs, so the order is irrelevant.
  __resetPreaimPackLoaderForTests();
  clockMs = 1_000;
  frame = null;
  lockRequests = 0;
  const events = { addEventListener: () => {}, removeEventListener: () => {} };
  vi.spyOn(performance, 'now').mockImplementation(() => clockMs);
  vi.stubGlobal('HTMLElement', class {});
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
  viewmodel: { triggerReload: () => void };
  spawnFlashOrb: () => void;
  clearActiveFlash: () => void;
  createWebGLRenderer: (antialias: boolean) => unknown;
  rebuildRenderer: (antialias: boolean) => void;
  handleKeyDown: (e: Partial<KeyboardEvent>) => void;
  handleKeyUp: (e: Partial<KeyboardEvent>) => void;
  handleWindowBlur: () => void;
  webglAvailable: boolean;
}

function mount(scenarioId: string, routeId: PreaimRouteId = 'ascent-a-main') {
  const settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
  settings.training.preaimRouteId = routeId;
  settings.training.countdownSec = 0;
  settings.training.clickToStart = false;
  const snapshots: LiveHudSnapshot[] = [];
  const completed: RunTelemetry[] = [];
  const recorded: CustomPreaimAngleInput[][] = [];
  const engine = new AimEngine(
    makeElement() as unknown as HTMLElement,
    settings,
    BUILTIN_SCENARIOS.find((s) => s.id === scenarioId)!,
    { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 60 },
    {
      onHudUpdate: (s) => snapshots.push(s),
      onRunComplete: (t) => completed.push(t),
      onCustomPreaimAnglesChange: (_routeId, angles) => recorded.push(angles),
    },
  );
  const selectRoute = (id: PreaimRouteId): void => {
    settings.training.preaimRouteId = id;
    engine.updateSettings(settings);
  };
  return {
    engine,
    settings,
    completed,
    recorded,
    selectRoute,
    hud: () => snapshots[snapshots.length - 1],
    internals: engine as unknown as EngineInternals,
  };
}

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
    await ensurePreaimRouteLoaded('split-a-attack');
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

  it('builds a map whose pack a background prefetch registered while the shell was waiting', async () => {
    const { engine, hud, internals } = mount('preaim-peek', 'abyss-a-attack');
    await ensurePreaimRouteLoaded('abyss-a-attack');

    // Clearing the flag alone leaves the waiting floor in place, so Start would stay disabled.
    engine.setPreaimRouteLoadingState(false, null);
    expect(hud()).toMatchObject({ preaimState: null, preaimRouteLoading: true });

    engine.notifyPreaimRouteLoaded('abyss-a-attack');
    expect(hud()).toMatchObject({
      phase: 'idle',
      preaimRouteLoading: false,
      preaimState: { routeId: 'abyss-a-attack' },
    });
    expect(internals.scene.getObjectByName('preaim-waiting-floor')).toBeUndefined();
    engine.dispose();
  });

  it('keeps a run untouched when its already built route is announced late', async () => {
    await ensurePreaimRouteLoaded('split-a-attack');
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

  it('keeps the biome sky of a Pre-Aim map while previewing', async () => {
    await ensurePreaimRouteLoaded('split-a-attack');
    const { engine, settings, internals } = mount('preaim-peek', 'split-a-attack');
    engine.previewSceneColors({ ...settings.scene, skyColor: '#123456', wallColor: '#FF00FF' });
    expect(`#${(internals.scene.background as THREE.Color).getHexString().toUpperCase()}`).toBe(
      PREAIM_BIOMES.split.skyHex,
    );
    engine.dispose();
  });
});

describe('flash warning', () => {
  it.each([
    ['en-US', /^[\x20-\x7e]+$/],
    ['zh-CN', /[\u4e00-\u9fff]|K\/O/],
  ] as const)('names every flash type in %s', (language, expected) => {
    const { engine, settings, hud, internals } = mount('four-target');
    settings.display.language = language;
    settings.flash.enabled = true;
    engine.updateSettings(settings);
    engine.start();
    tick(5);
    const labels = new Set<string>();
    for (const agent of Object.keys(FLASH_AGENT_SPECS) as FlashAgentType[]) {
      settings.flash.agentFlashes = Object.fromEntries(
        Object.keys(FLASH_AGENT_SPECS).map((id) => [id, id === agent]),
      ) as Record<FlashAgentType, boolean>;
      engine.updateSettings(settings);
      internals.spawnFlashOrb();
      tick(1);
      const label = hud().flashState.warningLabel;
      expect(label, agent).toMatch(expected);
      labels.add(label!);
      internals.clearActiveFlash();
    }
    expect(labels.size).toBe(6);
    engine.dispose();
  });
});

describe('keyboard chords', () => {
  function press(internals: EngineInternals, over: Partial<KeyboardEvent>) {
    const preventDefault = vi.fn();
    internals.handleKeyDown({
      target: null,
      repeat: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      ...over,
      preventDefault,
    });
    return preventDefault;
  }

  function startWithRestartBind(code: string) {
    const mounted = mount('four-target');
    mounted.settings.controls.keybinds.restart = code;
    mounted.engine.updateSettings(mounted.settings);
    mounted.engine.start();
    tick(5);
    expect(mounted.hud().phase).toBe('running');
    return { ...mounted, restart: vi.spyOn(mounted.engine, 'restart') };
  }

  it('leaves Ctrl+K to the shell while paused, even when Restart is bound to K', () => {
    const { engine, hud, internals, restart } = startWithRestartBind('KeyK');
    engine.pause();
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(press(internals, { code: 'KeyK', ...mod })).not.toHaveBeenCalled();
    }
    expect(restart).not.toHaveBeenCalled();
    expect(hud().phase).toBe('paused');

    press(internals, { code: 'KeyK' });
    expect(restart).toHaveBeenCalledTimes(1);
    expect(hud().phase).not.toBe('paused');
    engine.dispose();
  });

  it('restarts while crouching with Ctrl, and leaves Cmd+R and the paused Ctrl+R alone', () => {
    const { engine, hud, internals, restart } = startWithRestartBind('KeyR');
    // Cmd is no movement key, but the page must still survive it in a live run.
    expect(press(internals, { code: 'KeyR', metaKey: true })).toHaveBeenCalled();
    expect(restart).not.toHaveBeenCalled();
    press(internals, { code: 'ControlLeft', ctrlKey: true });
    expect(press(internals, { code: 'KeyR', ctrlKey: true })).toHaveBeenCalled();
    expect(restart).toHaveBeenCalledTimes(1);
    // The player keeps holding crouch through the restart.
    press(internals, { code: 'KeyR', ctrlKey: true });
    expect(restart).toHaveBeenCalledTimes(2);

    engine.pause();
    expect(hud().phase).toBe('paused');
    expect(press(internals, { code: 'KeyR', ctrlKey: true })).not.toHaveBeenCalled();
    expect(restart).toHaveBeenCalledTimes(2);
    engine.dispose();
  });

  it('tells the bound Ctrl key from the other one', () => {
    const { engine, internals, restart } = startWithRestartBind('KeyR');
    const ctrlR = () => press(internals, { code: 'KeyR', ctrlKey: true });

    // The right Ctrl is bound to nothing, so this is the browser's reload: blocked, but no restart.
    press(internals, { code: 'ControlRight', ctrlKey: true });
    expect(ctrlR()).toHaveBeenCalled();
    press(internals, { code: 'ControlLeft', ctrlKey: true });
    ctrlR();
    expect(restart).not.toHaveBeenCalled();
    internals.handleKeyUp({ code: 'ControlRight' });
    ctrlR();
    expect(restart).toHaveBeenCalledTimes(1);

    // After a blur nobody knows which key is down, until the next keydown says so.
    internals.handleWindowBlur();
    ctrlR();
    expect(restart).toHaveBeenCalledTimes(1);

    // A keyup that went to another window is noticed with the next key.
    press(internals, { code: 'ControlRight', ctrlKey: true });
    press(internals, { code: 'KeyW' });
    press(internals, { code: 'ControlLeft', ctrlKey: true });
    ctrlR();
    expect(restart).toHaveBeenCalledTimes(2);
    engine.dispose();
  });

  it('starts the clock with Space, but not with a chord that contains it', () => {
    const { engine, settings, hud, internals } = mount('four-target');
    settings.training.clickToStart = true;
    settings.controls.keybinds.crouch = 'KeyC';
    engine.updateSettings(settings);
    engine.start();
    tick(5);
    expect(hud().clickToStartWaiting).toBe(true);
    for (const [code, mod] of [
      ['ControlLeft', { ctrlKey: true }],
      ['AltLeft', { altKey: true }],
      ['MetaLeft', { metaKey: true }],
    ] as const) {
      press(internals, { code, ...mod });
      press(internals, { code: 'Space', ...mod });
      internals.handleKeyUp({ code });
      tick(1);
      expect(hud(), code).toMatchObject({ phase: 'countdown', clickToStartWaiting: true });
    }
    press(internals, { code: 'Space' });
    tick(1);
    expect(hud().phase).toBe('running');

    // Ctrl is the crouch key again, so a crouching player may start.
    settings.controls.keybinds.crouch = 'ControlLeft';
    engine.updateSettings(settings);
    engine.restart();
    press(internals, { code: 'ControlLeft', ctrlKey: true });
    press(internals, { code: 'Space', ctrlKey: true });
    tick(1);
    expect(hud().phase).toBe('running');
    engine.dispose();
  });

  it('never reloads the page on Ctrl+R in a live run, whatever Restart is bound to', () => {
    const { engine, hud, internals, restart } = startWithRestartBind('KeyK');
    for (const mod of [{ ctrlKey: true }, { metaKey: true }]) {
      for (const repeat of [false, true]) {
        expect(press(internals, { code: 'KeyR', repeat, ...mod })).toHaveBeenCalled();
      }
    }
    expect(restart).not.toHaveBeenCalled();
    engine.restart();
    expect(hud().phase).toBe('running');
    engine.dispose();
  });

  it('does not restart again while the key repeats', () => {
    const { engine, internals, restart } = startWithRestartBind('KeyR');
    expect(press(internals, { code: 'KeyR', ctrlKey: true, repeat: true })).toHaveBeenCalled();
    expect(restart).not.toHaveBeenCalled();
    engine.dispose();
  });

  it('still restarts when Restart is bound to a modifier key', () => {
    const { engine, internals, restart } = startWithRestartBind('AltLeft');
    press(internals, { code: 'AltLeft', altKey: true });
    expect(restart).toHaveBeenCalledTimes(1);
    tick(5);
    press(internals, { code: 'ControlLeft', altKey: true, ctrlKey: true });
    press(internals, { code: 'AltLeft', altKey: true, ctrlKey: true });
    expect(restart).toHaveBeenCalledTimes(2);
    engine.dispose();
  });

  it('reloads and switches weapons while crouching, but not for a foreign chord', () => {
    const { engine, settings, hud, internals } = startWithRestartBind('KeyR');
    const reload = vi.spyOn(internals.viewmodel, 'triggerReload');
    expect(settings.controls.keybinds).toMatchObject({ crouch: 'ControlLeft', reload: 'KeyG' });
    press(internals, { code: 'ControlLeft', ctrlKey: true });
    press(internals, { code: 'KeyG', ctrlKey: true });
    expect(reload).toHaveBeenCalledTimes(1);
    press(internals, { code: 'Digit3', ctrlKey: true });
    tick(1);
    expect(hud().activeSlot).toBe('melee');

    settings.controls.keybinds.crouch = 'KeyC';
    engine.updateSettings(settings);
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      press(internals, { code: 'KeyG', ...mod });
      press(internals, { code: 'Digit1', ...mod });
    }
    tick(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(hud().activeSlot).toBe('melee');
    press(internals, { code: 'KeyG' });
    expect(reload).toHaveBeenCalledTimes(2);
    engine.dispose();
  });

  it('leaves B / N / M chords to the browser while the recorder is off', async () => {
    await ensurePreaimRouteLoaded('split-a-attack');
    const { engine, internals } = mount('preaim-peek', 'split-a-attack');
    const record = vi.spyOn(engine, 'recordCustomPreaimStep');
    for (const code of ['KeyB', 'KeyN', 'KeyM']) {
      press(internals, { code, ctrlKey: true });
      press(internals, { code, metaKey: true });
    }
    expect(record).not.toHaveBeenCalled();
    press(internals, { code: 'KeyB' });
    expect(record).toHaveBeenCalledWith('bot');

    engine.start();
    tick(5);
    engine.pause();
    record.mockClear();
    press(internals, { code: 'KeyB', ctrlKey: true });
    expect(record).not.toHaveBeenCalled();
    engine.dispose();
  });

  it('keeps the recorder out of a playlist step, whose angles are the official ones', async () => {
    await ensurePreaimRouteLoaded('split-a-attack');
    const { engine, hud, internals, recorded } = mount('preaim-peek', 'split-a-attack');
    const saved: CustomPreaimAngleInput = {
      calloutZh: '甲',
      calloutEn: 'Alpha',
      stance: 'standing',
      position: [1, 0, -5],
      safePos: [0, 0, 0],
      peekPos: [1, 0, 0],
    };
    const recordAll = (): void => {
      for (const code of ['KeyB', 'KeyN', 'KeyM']) press(internals, { code });
    };

    engine.togglePreaimRecorder(true);
    engine.setRunOverrides({ customPreaimAngles: null, disableCustomPreaimRecorder: true });
    expect(hud().preaimState?.recorderDraft).toMatchObject({ active: false, botPos: null });
    recordAll();
    engine.togglePreaimRecorder(true);
    expect(hud().preaimState?.recorderDraft?.active).toBe(false);
    engine.start();
    tick(5);
    expect(hud().phase).toBe('running');
    // The setter passes every other override on, so it must not lose this one.
    engine.setSensitivityOverride(0.4);
    recordAll();
    expect(press(internals, { code: 'KeyM' })).not.toHaveBeenCalled();
    expect(engine.recordCustomPreaimStep('peek')).toBeNull();
    expect(hud().preaimState?.customAngleCount ?? 0).toBe(0);
    expect(recorded).toEqual([]);

    engine.stopToIdle();
    engine.setRunOverrides({ customPreaimAngles: [saved] });
    recordAll();
    expect(recorded).toHaveLength(1);
    expect(recorded[0].map((a) => a.calloutEn)).toEqual(['Alpha', 'Custom Hold #2']);
    engine.dispose();
  });

  it('records a crouched angle with the default Ctrl crouch key', async () => {
    await ensurePreaimRouteLoaded('split-a-attack');
    const { engine, hud, internals } = mount('preaim-peek', 'split-a-attack');
    engine.togglePreaimRecorder(true);
    press(internals, { code: 'ControlLeft', ctrlKey: true });
    expect(press(internals, { code: 'KeyB', ctrlKey: true })).toHaveBeenCalled();
    expect(hud().preaimState?.recorderDraft).toMatchObject({ active: true, stance: 'crouch' });
    expect(hud().preaimState?.recorderDraft?.botPos).toBeTruthy();
    const record = vi.spyOn(engine, 'recordCustomPreaimStep');
    press(internals, { code: 'KeyN', metaKey: true, ctrlKey: true });
    expect(record).not.toHaveBeenCalled();
    press(internals, { code: 'KeyN', ctrlKey: true });
    press(internals, { code: 'KeyM', ctrlKey: true });
    expect(record.mock.results.at(-1)?.value).toMatchObject({ stance: 'crouch' });
    engine.togglePreaimRecorder(false);

    engine.start();
    tick(5);
    expect(hud().phase).toBe('running');
    record.mockClear();
    press(internals, { code: 'ControlLeft', ctrlKey: true });
    press(internals, { code: 'KeyB', ctrlKey: true });
    expect(record).toHaveBeenCalledWith('bot');
    engine.dispose();
  });
});

describe('Windows Chrome pointer lock & simulation coupling (webdriver: false)', () => {
  it('requests pointer lock and blurs active button before HUD commit, freezes simulation while unlocked, and self-heals dropped locks', async () => {
    vi.useFakeTimers();
    try {
      const order: string[] = [];
      const docListeners = new Map<string, Set<() => void>>();
      const activeButton = {
        blur: vi.fn(() => {
          order.push('button.blur');
        }),
      };
      let grantNextLock = false;
      const container = makeElement();

      const mockDoc: Record<string, unknown> = {
        documentElement: { lang: 'zh-CN', dataset: {} },
        activeElement: activeButton,
        pointerLockElement: null,
        addEventListener: (type: string, fn: () => void) => {
          if (!docListeners.has(type)) docListeners.set(type, new Set());
          docListeners.get(type)!.add(fn);
        },
        removeEventListener: (type: string, fn: () => void) => {
          docListeners.get(type)?.delete(fn);
        },
        createElement: (tag: string) => {
          const el = makeElement();
          if (tag === 'canvas') {
            el.focus = vi.fn(() => {
              order.push('canvas.focus');
            });
            el.requestPointerLock = vi.fn(() => {
              order.push('requestPointerLock');
              if (grantNextLock) {
                mockDoc.pointerLockElement = el;
                docListeners.get('pointerlockchange')?.forEach((fn) => fn());
                return Promise.resolve();
              }
              // Simulate Windows Chrome silently ignoring lock request (stays pending until watchdog)
              return new Promise<void>(() => {});
            });
            return el;
          }
          return el;
        },
        createElementNS: makeElement,
        querySelector: () => null,
        exitPointerLock: () => {
          mockDoc.pointerLockElement = null;
          docListeners.get('pointerlockchange')?.forEach((fn) => fn());
        },
      };

      vi.stubGlobal('navigator', {
        webdriver: false,
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/134.0.0.0',
      });
      vi.stubGlobal('document', mockDoc);

      const settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
      settings.training.countdownSec = 3;
      settings.training.clickToStart = false;
      const snapshots: LiveHudSnapshot[] = [];
      const engine = new AimEngine(
        container as unknown as HTMLElement,
        settings,
        BUILTIN_SCENARIOS.find((s) => s.id === 'four-target')!,
        { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 30 },
        {
          onHudUpdate: (s) => {
            order.push(`hud:${s.phase}:${s.pointerLockStatus}`);
            snapshots.push(s);
          },
          onRunComplete: () => {},
        },
      );
      const hud = () => snapshots[snapshots.length - 1];

      order.length = 0;
      engine.start();

      // Canvas focus, active button blur, and requestPointerLock MUST run before React HUD update unmounts the clicked button
      expect(order.slice(0, 4)).toEqual([
        'canvas.focus',
        'button.blur',
        'requestPointerLock',
        'hud:countdown:pending',
      ]);
      expect((engine as unknown as { canvas: { tabIndex?: number } }).canvas.tabIndex).toBe(-1);

      // Simulation countdown MUST stay frozen at 3s while pointerLocked is false
      tick(40);
      expect(hud().phase).toBe('countdown');
      expect(hud().countdownValue).toBe(3);
      expect(hud().pointerLocked).toBe(false);

      // Watchdog transitions stuck 'pending' -> 'unlocked' after 280ms so full-window shield reveals recovery UI
      vi.advanceTimersByTime(300);
      expect(hud().pointerLockStatus).toBe('unlocked');
      expect(hud().countdownValue).toBe(3);

      // User clicks full-window shield -> requestLockFromUserGesture grants lock -> countdown & run advance
      grantNextLock = true;
      engine.requestLockFromUserGesture();
      await Promise.resolve();
      expect(hud().pointerLocked).toBe(true);
      expect(hud().pointerLockStatus).toBe('locked_raw');

      tick(200);
      expect(hud().phase).toBe('running');
      expect(hud().elapsedSec).toBeGreaterThan(0.1);

      // Simulate silent Windows Chrome pointerLockElement drop without pointerlockchange event -> next frame self-heals into paused
      mockDoc.pointerLockElement = null;
      tick(1);
      expect(hud().phase).toBe('paused');
      expect(hud().pointerLocked).toBe(false);
      expect(hud().pointerLockStatus).toBe('unlocked');

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('remembers NotSupportedError on raw input so the next gesture uses synchronous plain lock, and allows ESC pause while unlocked', async () => {
    const calls: Array<{ unadjustedMovement?: boolean } | undefined> = [];
    const docListeners = new Map<string, Set<() => void>>();
    let mode: 'reject_raw_then_security' | 'grant_plain' = 'reject_raw_then_security';

    const mockDoc: Record<string, unknown> = {
      documentElement: { lang: 'zh-CN', dataset: {} },
      activeElement: null,
      pointerLockElement: null,
      addEventListener: (type: string, fn: () => void) => {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        docListeners.get(type)?.delete(fn);
      },
      createElement: (tag: string) => {
        const el = makeElement();
        if (tag === 'canvas') {
          el.requestPointerLock = (opts?: { unadjustedMovement?: boolean }) => {
            calls.push(opts);
            if (opts?.unadjustedMovement) {
              return Promise.reject(Object.assign(new Error('Raw unsupported'), { name: 'NotSupportedError' }));
            }
            if (mode === 'reject_raw_then_security') {
              return Promise.reject(Object.assign(new Error('Lost gesture in microtask'), { name: 'SecurityError' }));
            }
            mockDoc.pointerLockElement = el;
            docListeners.get('pointerlockchange')?.forEach((fn) => fn());
            return Promise.resolve();
          };
        }
        return el;
      },
      createElementNS: makeElement,
      querySelector: () => null,
      exitPointerLock: () => {
        mockDoc.pointerLockElement = null;
        docListeners.get('pointerlockchange')?.forEach((fn) => fn());
      },
    };

    vi.stubGlobal('navigator', { webdriver: false, userAgent: 'Chrome/134 Windows' });
    vi.stubGlobal('document', mockDoc);

    const { engine, hud, internals, settings } = mount('four-target');
    engine.start();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // First attempt tried raw ({ unadjustedMovement: true }), fell back to plain, hit SecurityError -> stays frozen in running with 'error'
    expect(calls).toEqual([{ unadjustedMovement: true }, undefined]);
    expect(hud().phase).toBe('running');
    expect(hud().pointerLocked).toBe(false);
    expect(hud().pointerLockStatus).toBe('error');
    tick(30);
    expect(hud().elapsedSec).toBe(0);

    // Pressing ESC while unlocked in live phase cleanly opens Pause menu
    const preventDefault = vi.fn();
    internals.handleKeyDown({ code: 'Escape', key: 'Escape', repeat: false, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(hud().phase).toBe('paused');

    // Next user gesture remembers rawInputUnsupported -> calls plain requestPointerLock(undefined) synchronously and locks!
    calls.length = 0;
    mode = 'grant_plain';
    engine.resume();
    await Promise.resolve();
    expect(calls).toEqual([undefined]);
    expect(hud().phase).toBe('running');
    expect(hud().pointerLocked).toBe(true);
    expect(hud().pointerLockStatus).toBe('locked_browser');

    // Toggling useRawInput off and back on resets rawInputUnsupported so user can re-probe
    settings.game.useRawInput = false;
    engine.updateSettings(settings);
    settings.game.useRawInput = true;
    engine.updateSettings(settings);
    engine.pause();
    calls.length = 0;
    engine.resume();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls[0]).toEqual({ unadjustedMovement: true });

    engine.dispose();
  });
});

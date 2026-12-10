import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ModalShell } from '../../components/common/ModalShell';
import { drawPreaimMinimap } from '../../components/common/PreaimMinimap';
import { PreaimRouteBar } from '../../components/common/PreaimRouteBar';
import { SettingsModal } from '../../components/modals/settings/SettingsModal';
import { ViewportHud } from '../../components/shell/ViewportHud';
import { verifySegmentHitsCover } from './preaimInvariants';
import {
  computeRouteCoverBoxes, coverFootprintDistance, createOctagonalPillarBoxes, getFloorElevationAt,
  hasLineOfSight, hasWalkableFloorAt, getPreaimVoidBarriers, minWalkableFloorY, type PreaimMapRoute,
} from '../preaimMaps';
import { AimEngine } from '../../engine/AimEngine';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { SceneBuilder } from '../../engine/SceneBuilder';
import { createTarget } from '../../engine/TargetFactory';
import {
  ALL_SCOPE_MODE_OPTIONS,
  BUILTIN_SCENARIOS,
  createHudStore,
  createSeededRng,
  createTunerSession,
  deepMerge,
  DEFAULT_PREAIM_ROUTE_ID,
  DEFAULT_SETTINGS,
  formatPreaimSideLabel,
  getActiveSens,
  getDefenderHeadPosition,
  getPreaimMapById,
  PREAIM_PLAYER_EYE_HEIGHT,
  PREAIM_PLAYER_RADIUS,
  type PreaimRouteId,
  type Vec3Tuple,
  getPreaimRouteById,
  getPreaimRoutesForMap,
  getScenarioGameplaySyncKey,
  getTunerTrialOverrides,
  getYawForGame,
  IDLE_COMPREHENSIVE_STATE,
  isPreaimRouteId,
  localizeScenario,
  pickAntiSqueeze1DX,
  pickAntiSqueeze2D,
  PREAIM_BIOMES,
  PREAIM_MAPS,
  PREAIM_ROUTES,
  resolvePostShotScopeZoom,
  resolveScopePressZoom,
  resolveScopeReleaseZoom,
  validateAndParseFullBackup,
  WEAPON_SPECS,
  type LiveHudSnapshot,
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
  getCanvas: () => HTMLCanvasElement;
  dispatchCanvas: (type: string, eventInit?: Record<string, unknown>) => void;
  dispatchDocument: (type: string, eventInit?: Record<string, unknown>) => void;
  dispatchWindow: (type: string, eventInit?: Record<string, unknown>) => void;
  tickFrames: (frames: number, frameMs?: number) => void;
  setDocumentLang: (lang: string) => void;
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

  const makeMockElement = (tag: string): Record<string, unknown> & { __target: MockListenerTarget } => {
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
        // Return null for WebGL so AimEngine falls back cleanly to headless Three.js scene simulation in Node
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
  const getEngineCanvas = (): (Record<string, unknown> & { __target: MockListenerTarget }) | null => {
    const children = containerObj.children as Array<
      Record<string, unknown> & { __target: MockListenerTarget }
    >;
    return children.find((c) => c.tagName === 'CANVAS') ?? (lastCreatedCanvas as never);
  };

  try {
    return run({
      container,
      getCanvas: () => getEngineCanvas() as unknown as HTMLCanvasElement,
      dispatchCanvas(type, eventInit = {}) {
        const c = getEngineCanvas();
        c?.__target?.dispatch(type, { target: c, ...eventInit });
      },
      dispatchDocument(type, eventInit = {}) {
        docTarget.dispatch(type, eventInit);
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
      setDocumentLang(lang) {
        (mockDoc.documentElement as { lang: string }).lang = lang;
      },
    });
  } finally {
    performance.now = prevNow;
    if (prevWindow === undefined) delete g.window;
    else g.window = prevWindow;
    if (prevDocument === undefined) delete g.document;
    else g.document = prevDocument;
    if (prevGetComputedStyle === undefined) delete g.getComputedStyle;
    else g.getComputedStyle = prevGetComputedStyle;
    if (prevHTMLElement === undefined) delete g.HTMLElement;
    else g.HTMLElement = prevHTMLElement;
    if (prevNavigator) {
      Object.defineProperty(globalThis, 'navigator', prevNavigator);
    }
  }
}

function withRunningRoute(id: PreaimRouteId, run: (dom: HeadlessDomHarness, engine: AimEngine) => void) {
  withHeadlessBrowserDom(dom => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    Object.assign(settings.training, { preaimRouteId: id, countdownSec: 0, clickToStart: false });
    const scenario = BUILTIN_SCENARIOS.find(s => s.id === 'preaim-peek')!;
    const engine = new AimEngine(dom.container, settings, scenario,
      { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 60 },
      { onHudUpdate: () => {}, onRunComplete: () => {} });
    try {
      engine.start();
      run(dom, engine);
    } finally {
      engine.dispose();
    }
  });
}

describe('Pre-Aim route movement, shooting and visible geometry', () => {
  it('walks through Hell under a thin Heaven deck without capturing its waypoint', () => {
    withRunningRoute('ascent-a-main', (dom, engine) => {
      const base = getPreaimRouteById('ascent-a-main');
      const route: PreaimMapRoute = {
        ...base, carvedFloorOnly: true, boxes: [], roofRects: [], ramps: [],
        floorZones: [
          { id: 'hell', xRange: [-4, 4], zRange: [-12, -2], elevationY: 0, layer: 0 },
          { id: 'heaven', xRange: [-2, 2], zRange: [-10, -7], elevationY: 3.05, layer: 1, slabThickness: 0.28 },
        ],
        waypoints: [
          { ...base.waypoints[0], position: [0, 0, -4], index: 0 },
          { ...base.waypoints[1], position: [0, 3.05, -8], index: 1 },
        ],
      };
      const state = engine as unknown as {
        playerPos: THREE.Vector3; sceneBuilder: SceneBuilder; preaimActiveWaypointIdx: number; yawRad: number;
      };
      state.sceneBuilder.setPreaimRoute(route, DEFAULT_SETTINGS.scene);
      const boxes = state.sceneBuilder.getCoverBoxes();
      expect(getFloorElevationAt(route, 0, -8, 0)).toBe(0);
      expect(getFloorElevationAt(route, 0, -8, 3.05)).toBe(3.05);
      expect(hasLineOfSight([0, 1.58, -4], [0, 1.58, -10], boxes)).toBe(true);
      expect(hasLineOfSight([0, 1.58, -8], [0, 4.5, -8], boxes)).toBe(false);
      const vertical = new THREE.Raycaster(new THREE.Vector3(0, 1.58, -8), new THREE.Vector3(0, 1, 0));
      expect(vertical.intersectObjects(state.sceneBuilder.getEnvironmentMeshes())[0].point.y).toBeCloseTo(2.77, 5);
      state.playerPos.set(0, 0, -6);
      state.yawRad = 0;
      dom.dispatchWindow('keydown', { code: 'KeyW' });
      dom.tickFrames(30);
      expect(state.playerPos.z).toBeLessThan(-7.5);
      expect(state.playerPos.y).toBe(0);
      expect(state.preaimActiveWaypointIdx).toBe(0);
      state.playerPos.set(0, 3.05, -8);
      dom.tickFrames(1);
      expect(state.preaimActiveWaypointIdx).toBe(1);
    });
  });

  it('matches analytical, mesh, decal and player circle contact on a rotated wall', () => {
    withRunningRoute('ascent-a-main', (dom, engine) => {
      const yaw = Math.PI / 4;
      const wall = { id: 'angled-wall', kind: 'wall', size: [5, 4, 0.5], center: [1, 2, -8], yawRad: yaw } as const;
      const route: PreaimMapRoute = {
        ...getPreaimRouteById('ascent-a-main'), carvedFloorOnly: false, boxes: [wall], ramps: [], floorZones: [], roofRects: [],
      };
      const state = engine as unknown as {
        sceneBuilder: SceneBuilder; playerPos: THREE.Vector3; yawRad: number;
        raycastCoverBoxes(p: THREE.Vector3, d: THREE.Vector3, far: number): { normal: THREE.Vector3; dist: number };
      };
      state.sceneBuilder.setPreaimRoute(route, DEFAULT_SETTINGS.scene);
      const [box] = state.sceneBuilder.getCoverBoxes();
      const normal = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const tangent = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const point = new THREE.Vector3(1, 1.5, -8).addScaledVector(tangent, 0.7);
      const start = point.clone().addScaledVector(normal, 2);
      const dir = normal.clone().negate();
      const end = point.clone().addScaledVector(normal, -2);
      expect(hasLineOfSight(start, end, [box])).toBe(false);
      expect(verifySegmentHitsCover(start, end, box)).toBe(true);
      const inFront = start.clone().addScaledVector(dir, 1.74);
      expect(hasLineOfSight(start, inFront, [box])).toBe(true);
      expect(verifySegmentHitsCover(start, inFront, box)).toBe(false);
      const rendered = new THREE.Raycaster(start, dir).intersectObjects(state.sceneBuilder.getEnvironmentMeshes())[0];
      expect(rendered.object.name).toBe(wall.id);
      expect(rendered.distance).toBeCloseTo(1.75, 5);
      const hit = state.raycastCoverBoxes(start, dir, 4);
      expect(hit.dist).toBeCloseTo(rendered.distance, 5);
      expect(hit.normal.distanceTo(normal)).toBeLessThan(1e-5);
      const contact = { x: 0, z: 0 };
      expect(coverFootprintDistance(box, start.x, start.z, contact)).toBeCloseTo(1.75, 5);
      expect(Math.hypot(contact.x - normal.x, contact.z - normal.z)).toBeLessThan(1e-5);
      state.playerPos.set(start.x, 0, start.z);
      state.yawRad = yaw;
      dom.dispatchWindow('keydown', { code: 'KeyW' });
      dom.tickFrames(45);
      const center = rendered.point.clone().addScaledVector(normal, PREAIM_PLAYER_RADIUS);
      expect(Math.hypot(state.playerPos.x - center.x, state.playerPos.z - center.z)).toBeLessThan(1e-4);
    });
  });

  it.each([
    ['lotus-c-defense', 'lotus-c-f0-2', -24.25],
  ] as const)('%s slides along the rim during a jump', (id, zoneId, z) => {
    withRunningRoute(id, (dom, engine) => {
      const state = engine as unknown as { playerPos: THREE.Vector3; yawRad: number };
      const route = getPreaimRouteById(id);
      const zone = route.floorZones.find(zone => zone.id === zoneId)!;
      const edge = zone.xRange[1], floor = zone.elevationY;
      expect(zone.layer).toBe(0);
      expect(hasWalkableFloorAt(route, edge + 0.1, z)).toBe(false);
      expect(edge).toBeLessThan(route.arenaBounds.xMax);
      expect(hasLineOfSight([edge - 0.9, floor + 1, z], [edge + 0.1, floor + 1, z],
        computeRouteCoverBoxes(route))).toBe(true);
      state.playerPos.set(edge - 0.9, floor, z);
      state.yawRad = 0;
      for (const code of ['KeyD', 'KeyW', 'Space']) dom.dispatchWindow('keydown', { code });
      let apex = floor;
      for (let frame = 0; frame < 38; frame++) {
        dom.tickFrames(1);
        apex = Math.max(apex, state.playerPos.y);
        expect(state.playerPos.y).toBeGreaterThanOrEqual(floor - 0.05);
        expect(state.playerPos.x).toBeLessThanOrEqual(edge - PREAIM_PLAYER_RADIUS + 1e-6);
      }
      expect(apex - floor).toBeGreaterThan(0.75);
      expect(state.playerPos.z).toBeLessThan(z - 0.8);
      expect(state.playerPos.x).toBeCloseTo(edge - PREAIM_PLAYER_RADIUS, 4);
      for (const code of ['KeyD', 'KeyW', 'Space']) dom.dispatchWindow('keyup', { code });
      dom.tickFrames(15);
      expect(state.playerPos.y).toBeCloseTo(floor);
      state.playerPos.y = minWalkableFloorY(route) - 2.6;
      dom.tickFrames(1);
      expect(state.playerPos.toArray()).toEqual([...route.waypoints[0].position]);
    });
  });

  it.each([
    ['abyss-a-attack', 14.3, -1.37, 15, 1],
    ['abyss-b-defense', -12.8, 3.25, -13.5, -1],
  ] as const)('%s lets the player walk off the cliff, fall and respawn', (id, x, z, edge, sign) => {
    withRunningRoute(id, (dom, engine) => {
      const route = getPreaimRouteById(id);
      const state = engine as unknown as { playerPos: THREE.Vector3; yawRad: number };
      expect(getPreaimVoidBarriers(route)).toEqual([]);
      expect(hasWalkableFloorAt(route, edge - sign * 0.05, z)).toBe(true);
      expect(hasWalkableFloorAt(route, edge + sign * 0.05, z)).toBe(false);
      state.playerPos.set(x, getFloorElevationAt(route, x, z), z);
      state.yawRad = 0;
      const code = sign === 1 ? 'KeyD' : 'KeyA';
      dom.dispatchWindow('keydown', { code });
      const threshold = minWalkableFloorY(route) - 2.5;
      for (let i = 0; i < 180 && state.playerPos.y >= threshold; i++) dom.tickFrames(1);
      expect((state.playerPos.x - edge) * sign).toBeGreaterThan(0);
      expect(state.playerPos.y).toBeLessThan(threshold);
      dom.dispatchWindow('keyup', { code });
      dom.tickFrames(1);
      expect(state.playerPos.toArray()).toEqual([...route.waypoints[0].position]);
    });
  });

  it('respawns on the last visited Abyss A waypoint when the guide advances to the upper ledge', () => {
    withRunningRoute('abyss-a-attack', (dom, engine) => {
      const route = getPreaimRouteById('abyss-a-attack');
      const state = engine as unknown as {
        playerPos: THREE.Vector3; yawRad: number; pitchRad: number; preaimActiveWaypointIdx: number;
        tryFire(initial: boolean): void; kills: number;
      };
      for (const angle of route.angles.slice(0, 4)) {
        dom.tickFrames(30);
        state.playerPos.set(...angle.peekPos);
        const dir = new THREE.Vector3().copy(getDefenderHeadPosition(angle)).sub(state.playerPos);
        dir.y -= PREAIM_PLAYER_EYE_HEIGHT;
        dir.normalize();
        state.yawRad = Math.atan2(-dir.x, -dir.z);
        state.pitchRad = Math.asin(dir.y);
        state.tryFire(true);
      }
      expect(state.kills).toBe(4);
      expect(state.preaimActiveWaypointIdx).toBe(4);
      // The hit advanced the guide before this frame can register the lower waypoint.
      dom.tickFrames(1);
      state.playerPos.y = minWalkableFloorY(route) - 2.6;
      dom.tickFrames(1);
      expect(state.playerPos.toArray()).toEqual(route.waypoints[3].position);
    });
  });

  it('blocks a jump into the Bind Tower wall and permits movement on its deck', () => {
    withRunningRoute('bind-a-short', (dom, engine) => {
      const state = engine as unknown as { playerPos: THREE.Vector3; yawRad: number };
      const route = getPreaimRouteById('bind-a-short');
      const tower = route.floorZones.find(zone => zone.id === 'bind-a-f0-88')!;
      const edge = tower.zRange[1];
      expect(tower.elevationY).toBeGreaterThanOrEqual(2.5);
      state.playerPos.set(8.75, 0, edge + 0.9);
      state.yawRad = 0;
      dom.dispatchWindow('keydown', { code: 'Space' });
      dom.dispatchWindow('keydown', { code: 'KeyW' });
      let apex = 0;
      for (let frame = 0; frame < 60; frame++) {
        dom.tickFrames(1);
        apex = Math.max(apex, state.playerPos.y);
        expect(state.playerPos.z).toBeGreaterThanOrEqual(edge + PREAIM_PLAYER_RADIUS - 1e-6);
      }
      expect(apex).toBeGreaterThan(0.75);
      expect(apex).toBeLessThan(1);
      expect(state.playerPos.z).toBeCloseTo(edge + PREAIM_PLAYER_RADIUS, 4);
      expect(state.playerPos.y).toBeCloseTo(0);
    });
    withRunningRoute('bind-a-defense', (dom, engine) => {
      const state = engine as unknown as { playerPos: THREE.Vector3; yawRad: number };
      const deck = getPreaimRouteById('bind-a-defense').floorZones.find(zone => zone.id === 'bind-a-f0-21')!;
      state.playerPos.set(7, deck.elevationY, -21);
      const startX = state.playerPos.x;
      state.yawRad = 0;
      dom.dispatchWindow('keydown', { code: 'KeyA' });
      dom.tickFrames(12);
      expect(state.playerPos.x).toBeLessThan(startX - 0.4);
      expect(state.playerPos.y).toBeCloseTo(deck.elevationY);
    });
  });

  it('allows jumping onto 1.0m-1.25m single crates, blocks direct ground jumps onto 2.0m tall crates, and supports two-crate boosts', () => {
    withRunningRoute('ascent-a-main', (dom, engine) => {
      const base = getPreaimRouteById('ascent-a-main');
      // Carve a floor hole under the crates to also verify VoidBarrier never blocks jumping onto crate tops!
      const route: PreaimMapRoute = {
        ...base,
        carvedFloorOnly: true,
        ramps: [],
        roofRects: [],
        floorZones: [
          { id: 'approach', xRange: [-4, 4], zRange: [-3, 4], elevationY: 0, layer: 0 },
          { id: 'beyond', xRange: [-4, 4], zRange: [-10, -7], elevationY: 0, layer: 0 },
        ],
        boxes: [
          { id: 'single-crate', kind: 'head_glitch', center: [-0.8, 0.625, -4], size: [1.6, 1.25, 2.0] },
          { id: 'double-crate', kind: 'crate', center: [0.8, 1.0, -4], size: [1.6, 2.0, 2.0] },
        ],
      };
      const state = engine as unknown as {
        sceneBuilder: SceneBuilder;
        playerPos: THREE.Vector3;
        playerGrounded: boolean;
        yawRad: number;
      };
      state.sceneBuilder.setPreaimRoute(route, DEFAULT_SETTINGS.scene);

      // 1) Direct jump from 0m ground onto 2.0m double-crate is blocked
      state.playerPos.set(0.8, 0, -2.45);
      state.yawRad = 0;
      dom.dispatchWindow('keydown', { code: 'KeyW' });
      dom.dispatchWindow('keydown', { code: 'Space' });
      dom.tickFrames(45);
      dom.dispatchWindow('keyup', { code: 'KeyW' });
      dom.dispatchWindow('keyup', { code: 'Space' });
      expect(state.playerPos.y).toBeCloseTo(0, 3);
      expect(state.playerPos.z).toBeGreaterThan(-3.0);

      // 2) Jump from 0m ground onto 1.25m single-crate succeeds and lands stably on top
      state.playerPos.set(-0.8, 0, -2.55);
      state.yawRad = 0;
      dom.dispatchWindow('keydown', { code: 'KeyW' });
      dom.dispatchWindow('keydown', { code: 'Space' });
      dom.tickFrames(22);
      dom.dispatchWindow('keyup', { code: 'KeyW' });
      dom.dispatchWindow('keyup', { code: 'Space' });
      dom.tickFrames(12);
      expect(state.playerPos.y).toBeCloseTo(1.25, 3);
      expect(state.playerGrounded).toBe(true);

      // 3) From atop the 1.25m single-crate, boost-jump onto the adjacent 2.0m double-crate!
      state.yawRad = -Math.PI / 2; // face +X toward double-crate at x = [0, 1.6]
      dom.dispatchWindow('keydown', { code: 'KeyW' });
      dom.dispatchWindow('keydown', { code: 'Space' });
      dom.tickFrames(24);
      dom.dispatchWindow('keyup', { code: 'KeyW' });
      dom.dispatchWindow('keyup', { code: 'Space' });
      dom.tickFrames(14);
      expect(state.playerPos.y).toBeCloseTo(2.0, 3);
      expect(state.playerGrounded).toBe(true);
    });
  });

  const breezeRoute = getPreaimRouteById('breeze-b-defense');
  const lintel = breezeRoute.boxes.find(
    box => box.id.endsWith('-lintel') && box.center[0] === 21.25 && box.center[2] === 17.75,
  )!;
  const breezeSiteLintel = breezeRoute.boxes.find(
    box => box.id.endsWith('-lintel') && box.center[0] === -0.5 && box.center[2] === 18.25,
  )!;
  const [lintelX, lintelY, lintelZ] = lintel.center;
  const lintelBase = lintelY - lintel.size[1] / 2;
  const doorwayFloor = getFloorElevationAt(breezeRoute, lintelX, lintelZ);
  it.each([false, true])('uses current foot height at the B Elbow lintel (jump=%s)', jump => {
    withRunningRoute('breeze-b-defense', (dom, engine) => {
      const state = engine as unknown as { playerPos: THREE.Vector3; yawRad: number };
      const contactZ = lintelZ + lintel.size[2] / 2 + PREAIM_PLAYER_RADIUS;
      state.playerPos.set(lintelX, doorwayFloor, contactZ + 0.6);
      state.yawRad = 0;
      dom.dispatchWindow('keydown', { code: 'KeyW' });
      if (jump) dom.dispatchWindow('keydown', { code: 'Space' });
      if (jump) {
        dom.tickFrames(20);
        expect(state.playerPos.y).toBeGreaterThan(lintelBase - 1.72);
        expect(state.playerPos.z).toBeCloseTo(contactZ, 4);
      } else {
        dom.tickFrames(32);
        expect(state.playerPos.z).toBeLessThan(lintelZ - lintel.size[2] / 2 - PREAIM_PLAYER_RADIUS);
        expect(state.playerPos.y).toBeCloseTo(doorwayFloor);
      }
    });
  });

  it('stops an upward jump at the B Elbow lintel without lateral motion', () => {
    withRunningRoute('breeze-b-defense', (dom, engine) => {
      const { playerPos } = engine as unknown as { playerPos: THREE.Vector3 };
      playerPos.set(lintelX, doorwayFloor, lintelZ);
      dom.dispatchWindow('keydown', { code: 'Space' });
      let apex = doorwayFloor;
      for (let frame = 0; frame < 25; frame++) {
        dom.tickFrames(1);
        apex = Math.max(apex, playerPos.y);
        expect(playerPos.x).toBeCloseTo(lintelX, 4);
        expect(playerPos.z).toBeCloseTo(lintelZ, 4);
      }
      expect(apex).toBeCloseTo(lintelBase - 1.72, 5);
    });
  });

  it('leaves the Sanctuary bevel clear for both LOS and the rendered scene', () => {
    const base = getPreaimRouteById('lotus-c-defense');
    const [pillar] = createOctagonalPillarBoxes({ id: 'sanctuary-pillar', origin: [6, 0, -12.5] });
    const route = { ...base, boxes: [...base.boxes, pillar] };
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      const [x, , z] = pillar.center;
      // This line crosses the footprint's bounding square only at its cut corner.
      const a = new THREE.Vector3(x + 1.9, 1.5, z + 0.75), b = new THREE.Vector3(x + 0.75, 1.5, z + 1.9);
      expect(hasLineOfSight(a, b, computeRouteCoverBoxes(route))).toBe(true);
      expect(new THREE.Raycaster(a, b.clone().sub(a).normalize(), 0, a.distanceTo(b))
        .intersectObjects(scene.envMeshes)).toHaveLength(0);
    } finally { scene.dispose(); }
  });

  it('keeps the Ruined Pillar solid between its axial faces and resolves player contact against its bevel', () => {
    withRunningRoute('breeze-b-defense', (dom, engine) => {
      const { sceneBuilder, playerPos } = engine as unknown as { sceneBuilder: SceneBuilder; playerPos: THREE.Vector3 };
      const [spec] = createOctagonalPillarBoxes({ id: 'ruined-pillar', origin: [0.5, 0, -8] });
      sceneBuilder.setPreaimRoute({ ...breezeRoute, boxes: [...breezeRoute.boxes, spec] }, DEFAULT_SETTINGS.scene);
      const [cx, cy, cz] = spec.center;
      const ray = new THREE.Raycaster(new THREE.Vector3(cx + 0.895, cy + spec.size[1], cz + 0.895),
        new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObjects(sceneBuilder.getEnvironmentMeshes())[0].object.name).toBe(spec.id);
      playerPos.set(cx + 1.25, 0, cz + 1.25);
      dom.tickFrames(1);
      const contact = spec.size[0] * Math.SQRT1_2 / 2 + PREAIM_PLAYER_RADIUS * Math.SQRT1_2;
      expect(playerPos.x - cx).toBeCloseTo(contact, 5);
      expect(playerPos.z - cz).toBeCloseTo(contact, 5);
    });
  });

  it('blocks rays through the raised Bind Tower pedestal even when its floor is non-walkable', () => {
    const base = getPreaimRouteById('bind-a-short');
    const zoneId = 'bind-a-f0-88';
    const route = { ...base, floorZones: base.floorZones.map(zone =>
      zone.id === zoneId ? { ...zone, walkable: false } : zone) };
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      const a = new THREE.Vector3(8.75, 1.5, -11.5), b = new THREE.Vector3(8.75, 1.5, -13);
      expect(hasLineOfSight(a, b, computeRouteCoverBoxes(route))).toBe(false);
      expect(new THREE.Raycaster(a, b.clone().sub(a).normalize(), 0, a.distanceTo(b))
        .intersectObjects(scene.envMeshes)[0]?.object.name).toBe(zoneId);
    } finally { scene.dispose(); }
  });

  interface ShotProbe {
    routeId: PreaimRouteId;
    from: Vec3Tuple;
    index: number;
    offset: number;
    hit: boolean;
    obstruction?: string;
  }
  const shots: ShotProbe[] = [];
  for (const offset of [-0.12, 0.12]) {
    shots.push(
      { routeId: 'ascent-b-main', from: getPreaimRouteById('ascent-b-main').angles[0].safePos, index: 0, offset, hit: false },
      { routeId: 'bind-b-long', from: getPreaimRouteById('bind-b-long').angles[0].peekPos, index: 5, offset, hit: false },
    );
  }
  shots.push(
    { routeId: 'bind-b-long', from: getPreaimRouteById('bind-b-long').angles[1].safePos, index: 3, offset: -0.14, hit: false },
    { routeId: 'bind-b-long', from: getPreaimRouteById('bind-b-long').angles[1].peekPos, index: 4, offset: 0.08, hit: false },
    { routeId: 'corrode-b-defense', from: getPreaimRouteById('corrode-b-defense').angles[1].peekPos, index: 4, offset: -0.10, hit: false },
    { routeId: 'breeze-b-defense', from: breezeRoute.angles[0].peekPos, index: 0, offset: 0, hit: true },
    { routeId: 'bind-a-short', from: [7.5, 0, -19.5], index: 1, offset: 0, hit: false, obstruction: 'bind-a-f0-82' },
    { routeId: 'breeze-b-defense', from: [-0.5, -0.8, 22], index: 9, offset: 0, hit: false, obstruction: breezeSiteLintel.id },
    { routeId: 'ascent-b-main', from: getPreaimRouteById('ascent-b-main').angles[0].peekPos, index: 0, offset: 0, hit: true },
    { routeId: 'ascent-b-main', from: getPreaimRouteById('ascent-b-main').angles[0].peekPos,
      index: 0, offset: 0, hit: false, obstruction: 'test-canopy' },
  );
  it.each(shots)('$routeId resolves angle $index at lateral offset $offset from $from', probe => {
    withRunningRoute(probe.routeId, (_, engine) => {
      const state = engine as unknown as {
        playerPos: THREE.Vector3; yawRad: number; pitchRad: number; targets: { handle: ReturnType<typeof createTarget> }[];
        sceneBuilder: SceneBuilder; tryFire: (initial: boolean) => void; shots: number; hits: number; headshots: number;
      };
      const route = getPreaimRouteById(probe.routeId);
      const angle = route.angles[probe.index];
      state.playerPos.set(...probe.from);
      const eye = state.playerPos.clone();
      eye.y += PREAIM_PLAYER_EYE_HEIGHT;
      const direction = new THREE.Vector3().copy(getDefenderHeadPosition(angle)).sub(eye);
      const horizontal = Math.hypot(direction.x, direction.z);
      direction.add(new THREE.Vector3(direction.z, 0, -direction.x).multiplyScalar(probe.offset / horizontal));
      const distance = direction.length();
      direction.normalize();
      if (probe.obstruction === 'test-canopy') {
        const center = eye.clone().addScaledVector(direction, distance / 2);
        state.sceneBuilder.setPreaimRoute({ ...route, roofRects: [{
          id: probe.obstruction, xRange: [center.x - 0.25, center.x + 0.25],
          zRange: [center.z - 0.25, center.z + 0.25], bottomY: center.y - 0.1, thickness: 0.2,
        }] }, DEFAULT_SETTINGS.scene);
      }
      if (probe.obstruction) {
        const ray = new THREE.Raycaster(eye, direction, 0, distance);
        expect(ray.intersectObjects(state.sceneBuilder.getEnvironmentMeshes())[0]?.object.name).toBe(probe.obstruction);
      }
      state.yawRad = Math.atan2(-direction.x, -direction.z);
      state.pitchRad = Math.asin(direction.y);
      const target = state.targets[probe.index].handle;
      target.group.updateMatrixWorld(true);
      const raw = new THREE.Raycaster(eye, direction).intersectObjects(target.hitMeshes, false);
      expect(raw[0]?.object.userData.zone).toBe('head');
      state.tryFire(true);
      expect(state.shots).toBe(1);
      expect(state.hits).toBe(Number(probe.hit));
      expect(state.headshots).toBe(Number(probe.hit));
    });
  });

  it.each(PREAIM_ROUTES)('$id isolates actual target head meshes at each authored slice', async route => {
    // Let Node's poll I/O phase drain Vitest worker IPC task updates between heavy synchronous mesh scans on 2-vCPU CI.
    await new Promise<void>(resolve => setTimeout(resolve, 15));
    withRunningRoute(route.id, (dom, engine) => {
      const state = engine as unknown as {
        targets: { handle: ReturnType<typeof createTarget> }[];
        playerPos: THREE.Vector3; yawRad: number; pitchRad: number; headshots: number;
        tryFire(initial: boolean): void;
        raycastCoverBoxes(eye: THREE.Vector3, dir: THREE.Vector3, far: number): { dist: number } | null;
      };
      const boxes = [...computeRouteCoverBoxes(route)];
      const heads = state.targets.map(({ handle }, j) => {
        const targetHeadCenter = new THREE.Vector3().copy(getDefenderHeadPosition(route.angles[j]));
        const parts = handle.hitMeshes.filter(mesh => mesh.userData.zone === 'head').map(mesh => {
          if (!(mesh instanceof THREE.Mesh)) throw new Error('Expected a target head mesh');
          mesh.updateWorldMatrix(true, false);
          if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
          const sphere = mesh.geometry.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld);
          // During settling the bot turns toward the player. Enclose every yaw around its vertical axis.
          const center = new THREE.Vector3(targetHeadCenter.x, sphere.center.y, targetHeadCenter.z);
          const radius = center.distanceTo(sphere.center) + sphere.radius + 0.02;
          return { mesh, center, radiusSq: radius * radius };
        });
        return { targetHeadCenter, parts };
      });
      const ray = new THREE.Raycaster();
      const eye = new THREE.Vector3();
      const center = new THREE.Vector3();
      const side = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const candidates: THREE.Mesh[] = [];
      const hits: THREE.Intersection[] = [];
      const leaks: string[] = [];
      route.angles.forEach((angle, i) => {
        for (const pose of ['safePos', 'peekPos'] as const) {
          state.playerPos.set(...angle[pose]);
          dom.tickFrames(30);
          expect(state.playerPos.distanceTo(new THREE.Vector3(...angle[pose])), angle.id).toBeLessThan(1e-4);
          eye.copy(state.playerPos);
          eye.y += PREAIM_PLAYER_EYE_HEIGHT;
          for (let j = pose === 'safePos' ? i : i + 1; j < heads.length; j++) {
            const { targetHeadCenter, parts } = heads[j];
            center.subVectors(targetHeadCenter, eye);
            side.set(center.z, 0, -center.x).normalize();
            // Nearby rays often hit the same cover. Test the centerline blocker first, keeping every box.
            const blocker = boxes.findIndex(box => !hasLineOfSight(eye, targetHeadCenter, [box]));
            if (blocker > 0) [boxes[0], boxes[blocker]] = [boxes[blocker], boxes[0]];
            let samples = 0;
            let coverRaycastVerified = 0;
            scan: for (let x = -20; x <= 20; x++) {
              for (let y = -18; y <= 22; y++) {
                dir.copy(center).addScaledVector(side, x * 0.01);
                dir.y += y * 0.01;
                ray.set(eye, dir.normalize());
                candidates.length = 0;
                for (const part of parts) {
                  if (ray.ray.distanceSqToPoint(part.center) <= part.radiusSq) candidates.push(part.mesh);
                }
                if (!candidates.length) continue;
                hits.length = 0;
                const [head] = ray.intersectObjects(candidates, false, hits);
                if (!head) continue;
                samples++;
                // boxes[0] is the moved-to-front centerline blocker, giving O(1) early rejection across the 41x41 grid;
                // cross-check AimEngine.raycastCoverBoxes on a strided subgrid + whenever boxes[0] is not the sole blocker!
                const blockedByFirst = !hasLineOfSight(eye, head.point, [boxes[0]]);
                const needEngineCrossCheck = !blockedByFirst || coverRaycastVerified === 0 || (x % 8 === 0 && y % 8 === 0);
                if (
                  (!blockedByFirst && hasLineOfSight(eye, head.point, boxes)) ||
                  (needEngineCrossCheck && !state.raycastCoverBoxes(eye, dir, head.distance))
                ) {
                  leaks.push(`${angle.id} ${pose} -> ${route.angles[j].id} at ${x * 0.01},${y * 0.01}`);
                  break scan;
                }
                if (needEngineCrossCheck) coverRaycastVerified++;
              }
            }
            expect(samples, route.angles[j].id).toBeGreaterThan(0);
            expect(coverRaycastVerified, route.angles[j].id).toBeGreaterThan(0);
          }
        }
        state.playerPos.set(...angle.peekPos);
        dir.subVectors(heads[i].targetHeadCenter, state.playerPos);
        dir.y -= PREAIM_PLAYER_EYE_HEIGHT;
        dir.normalize();
        state.yawRad = Math.atan2(-dir.x, -dir.z);
        state.pitchRad = Math.asin(dir.y);
        state.tryFire(true);
        expect(state.headshots, angle.id).toBe(i + 1);
      });
      expect(leaks).toEqual([]);
    });
  }, 45_000);

  it('supports preaimSpawnMode full vs random (~60% ordered subset including elevated holds) and re-rolls on rep clear', () => {
    withHeadlessBrowserDom((dom) => {
      const preaimScenario = BUILTIN_SCENARIOS.find((s) => s.id === 'preaim-peek')!;
      const settings = structuredClone(DEFAULT_SETTINGS);
      settings.training.preaimRouteId = 'ascent-a-main';
      settings.training.preaimSpawnMode = 'full';
      settings.training.countdownSec = 0;
      settings.training.clickToStart = false;

      const hudHistory: LiveHudSnapshot[] = [];
      const engine = new AimEngine(
        dom.container,
        settings,
        preaimScenario,
        { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 60 },
        {
          onHudUpdate: (snap) => {
            hudHistory.push(snap);
          },
          onRunComplete: () => {},
        },
      );
      const latestHud = () => hudHistory[hudHistory.length - 1];
      try {
        engine.start();
        dom.tickFrames(2);
        const fullRoute = getPreaimRouteById('ascent-a-main');
        expect(latestHud()?.preaimState?.spawnMode).toBe('full');
        expect(latestHud()?.preaimState?.totalAngles).toBe(fullRoute.angles.length);
        expect(latestHud()?.preaimState?.activeAngleIds).toHaveLength(fullRoute.angles.length);

        // Switch live to 'random' deployment mode (~60% of 12 = 7 ordered angles, including >= 1 elevated/crate-top hold)
        const randomSettings = structuredClone(settings);
        randomSettings.training.preaimSpawnMode = 'random';
        engine.updateSettings(randomSettings);
        dom.tickFrames(2);

        const expectedRandomCount = Math.round(fullRoute.angles.length * 0.6);
        const firstDeployment = [...(latestHud()?.preaimState?.activeAngleIds ?? [])];
        expect(latestHud()?.preaimState?.spawnMode).toBe('random');
        expect(latestHud()?.preaimState?.totalAngles).toBe(expectedRandomCount);
        expect(firstDeployment).toHaveLength(expectedRandomCount);

        const deployedAngles = fullRoute.angles.filter((a) => firstDeployment.includes(a.id));
        expect(deployedAngles.map((a) => a.id)).toEqual(firstDeployment);
        expect(
          deployedAngles.some(
            (a) =>
              a.position[1] >
              getFloorElevationAt(fullRoute, a.position[0], a.position[2], a.position[1]) + 0.2,
          ),
        ).toBe(true);

        // Clear all deployed angles sequentially and verify 3D Teaching Ghost #01..#07 numbering, minimap active-subset dots, rep completion & fresh deployment on rep 2!
        const state = engine as unknown as {
          playerPos: THREE.Vector3;
          yawRad: number;
          pitchRad: number;
          scene: THREE.Scene;
          tryFire(initial: boolean): void;
        };
        const getGhostPlacardText = (): string => {
          let found = '';
          state.scene.traverse((obj) => {
            if (typeof obj.userData?.placardText === 'string' && obj.userData.placardText.startsWith('#')) {
              found = obj.userData.placardText;
            }
          });
          return found;
        };
        const minimapTexts: string[] = [];
        const recordingCtx = new Proxy({} as CanvasRenderingContext2D, {
          get(target, prop) {
            if (prop === 'fillText') {
              return (text: string) => {
                minimapTexts.push(text);
              };
            }
            if (prop in target) return Reflect.get(target, prop);
            return () => ({ addColorStop: () => {} });
          },
          set(target, prop, value) {
            return Reflect.set(target, prop, value);
          },
        });
        drawPreaimMinimap(recordingCtx, {
          route: fullRoute,
          lang: 'en-US',
          teachingMode: true,
          state: latestHud()?.preaimState ?? null,
          actualHfovDeg: 103,
        });
        expect(minimapTexts).toEqual([
          ...deployedAngles.map((_, idx) => String(idx + 1)),
          `1 · ${deployedAngles[0].calloutEn}`,
        ]);

        for (let stepIdx = 0; stepIdx < deployedAngles.length; stepIdx++) {
          const angle = deployedAngles[stepIdx];
          expect(getGhostPlacardText()).toContain(
            `#${String(stepIdx + 1).padStart(2, '0')}`,
          );
          state.playerPos.set(...angle.peekPos);
          dom.tickFrames(20);
          const eye = state.playerPos.clone();
          eye.y += PREAIM_PLAYER_EYE_HEIGHT;
          const head = getDefenderHeadPosition(angle);
          const dir = new THREE.Vector3(head.x, head.y, head.z).sub(eye).normalize();
          state.yawRad = Math.atan2(-dir.x, -dir.z);
          state.pitchRad = Math.asin(dir.y);
          state.tryFire(true);
        }
        dom.tickFrames(2);
        expect(latestHud()?.preaimState?.repsCompleted).toBe(1);
        expect(latestHud()?.preaimState?.totalAngles).toBe(expectedRandomCount);
        expect(latestHud()?.preaimState?.clearedCount).toBe(0);
      } finally {
        engine.dispose();
      }
    });
  });

  it.each(PREAIM_ROUTES)('$id keeps the aiming band clear of placards and the head center clear of masonry', async route => {
    await new Promise<void>(resolve => setTimeout(resolve, 10));
    withHeadlessBrowserDom(() => {
      const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
      try {
        scene.group.updateMatrixWorld(true);
        const signs = scene.group.getObjectByName('preaim-placards')!.children;
        expect(signs.length).toBeGreaterThan(0);
        for (const box of route.boxes.filter(b => b.labelEn && b.labelZh && !b.id.includes('-bound-'))) {
          const sign = signs.find(mesh => mesh.userData.mountId === box.id)!;
          const body = new THREE.Box3().setFromObject(scene.group.getObjectByName(box.id)!);
          const bounds = new THREE.Box3().setFromObject(sign);
          const gap = Math.hypot(...(['x', 'y', 'z'] as const).map(axis =>
            Math.max(0, body.min[axis] - bounds.max[axis], bounds.min[axis] - body.max[axis])));
          expect(gap, box.id).toBeCloseTo(0.035, 4);
          if (box.id === 'ascent-b-main-lane-parapet') {
            expect(Math.abs(sign.position.x - box.center[0])).toBeCloseTo(box.size[0] / 2 + 0.035, 4);
            expect(sign.position.z).toBeCloseTo(box.center[2], 4);
          }
        }
        const architecture = scene.group.getObjectByName('preaim-architecture')!;
        architecture.traverseVisible(object => {
          if (object instanceof THREE.Mesh && !object.material.transparent) {
            expect(scene.envMeshes.includes(object)).toBe(true);
          }
        });
        for (const angle of route.angles) {
          const eye = new THREE.Vector3(...angle.peekPos);
          eye.y += PREAIM_PLAYER_EYE_HEIGHT;
          const center = new THREE.Vector3().copy(getDefenderHeadPosition(angle)).sub(eye);
          const lateral = new THREE.Vector3(center.z, 0, -center.x).normalize();
          for (const x of [-0.16, 0, 0.16]) {
            for (const y of [-0.16, 0, 0.16]) {
              const dir = center.clone().addScaledVector(lateral, x);
              dir.y += y;
              const ray = new THREE.Raycaster(eye, dir.clone().normalize(), 0, dir.length());
              expect(ray.intersectObjects(signs).map(hit => hit.object.userData.placardText), angle.id).toEqual([]);
              if (x === 0 && y === 0) expect(ray.intersectObjects(scene.envMeshes), angle.id).toHaveLength(0);
            }
          }
        }
        for (const spec of route.boxes.filter(b => b.visualArchetype === 'octagonal_column')) {
          const body = scene.group.getObjectByName(spec.id) as THREE.Mesh;
          const p = body.geometry.getAttribute('position');
          const n = body.geometry.getAttribute('normal');
          const sides = new Set<string>();
          for (let i = 0; i < n.count; i++) {
            if (Math.abs(n.getY(i)) > 0.01) continue;
            sides.add([Math.round(n.getX(i) * 100), Math.round(n.getZ(i) * 100)].join(','));
            expect(Math.abs(p.getX(i))).toBeLessThanOrEqual(spec.size[0] / 2 + 1e-5);
            expect(Math.abs(p.getZ(i))).toBeLessThanOrEqual(spec.size[2] / 2 + 1e-5);
          }
          expect(sides).toEqual(new Set(['100,0', '-100,0', '0,100', '0,-100', '71,71', '71,-71', '-71,71', '-71,-71']));
        }
      } finally { scene.dispose(); }
    });
  }, 15_000);
});

describe('OpenAim v5.0 Cross-Module Integration Suite', () => {
  it('unifies all 12 official Valorant maps & 30 Attack/Defense routes with headless 3D greybox scenes and zero-CJK en-US PreaimRouteBar', () => {
    expect(PREAIM_MAPS).toHaveLength(12);
    expect(PREAIM_ROUTES).toHaveLength(42);

    const attackRoutes = PREAIM_ROUTES.filter((r) => r.side === 'attack');
    const defenseRoutes = PREAIM_ROUTES.filter((r) => r.side === 'defense');
    expect(attackRoutes).toHaveLength(21);
    expect(defenseRoutes).toHaveLength(21);

    const uniqueRouteIds = new Set(PREAIM_ROUTES.map((r) => r.id));
    expect(uniqueRouteIds.size).toBe(42);
    expect(isPreaimRouteId(DEFAULT_PREAIM_ROUTE_ID)).toBe(true);
    expect(isPreaimRouteId('invalid-route-id')).toBe(false);

    // Every single one of the 12 maps has both Attack and Defense routes and renders zero CJK in en-US
    for (const map of PREAIM_MAPS) {
      expect(getPreaimMapById(map.id).id).toBe(map.id);
      const mapAll = getPreaimRoutesForMap(map.id);
      const mapAttack = getPreaimRoutesForMap(map.id, 'attack');
      const mapDefense = getPreaimRoutesForMap(map.id, 'defense');

      expect(mapAttack.length).toBeGreaterThanOrEqual(1);
      expect(mapDefense.length).toBeGreaterThanOrEqual(1);
      expect(mapAll.length).toBe(mapAttack.length + mapDefense.length);
      expect(map.routeIds.length).toBe(mapAll.length);

      for (const route of [mapAttack[0], mapDefense[0]]) {
        const enHtml = renderToStaticMarkup(
          React.createElement(PreaimRouteBar, {
            lang: 'en-US',
            routeId: route.id,
            onSelectRoute: () => {},
            teachingMode: true,
            onToggleTeachingMode: () => {},
            currentAngleIndex: 0,
            clearedCount: 0,
            lastError: { totalDeg: 1.4, horizDeg: -1.1, vertDeg: 0.8 },
            isOverPeek: true,
            overPeekCount: 2,
          }),
        );
        expect(enHtml).toContain(map.nameEn);
        expect(enHtml).toContain(formatPreaimSideLabel('attack', 'en-US'));
        expect(enHtml).toContain(formatPreaimSideLabel('defense', 'en-US'));
        expect(
          CJK_REGEX.test(enHtml),
          `Expected zero CJK in en-US PreaimRouteBar for ${map.id} (${route.id})`,
        ).toBe(false);

        const compactEnHtml = renderToStaticMarkup(
          React.createElement(PreaimRouteBar, {
            lang: 'en-US',
            routeId: route.id,
            onSelectRoute: () => {},
            teachingMode: false,
            onToggleTeachingMode: () => {},
            currentAngleIndex: 1,
            compact: true,
            interactive: false,
          }),
        );
        expect(CJK_REGEX.test(compactEnHtml)).toBe(false);
      }
    }

    // Headless buildPreaimMapScene & SceneBuilder integration across all 30 routes
    const sceneBuilder = new SceneBuilder();
    for (const route of PREAIM_ROUTES) {
      expect(getPreaimRouteById(route.id).id).toBe(route.id);
      const handle = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene, {
        teachingMode: true,
        activeWaypointIdx: 0,
        nextAngleId: route.angles[0].id,
      });
      expect(handle.coverBoxes.length).toBeGreaterThan(4);
      expect(handle.envMeshes.length).toBeGreaterThan(8);
      handle.updateTeachingState({
        teachingMode: false,
        activeWaypointIdx: Math.min(1, route.waypoints.length - 1),
        nextAngleId: route.angles[1]?.id ?? null,
      });
      handle.dispose();
      expect(handle.envMeshes).toHaveLength(0);
    }

    // Verify SceneBuilder routes preaim_corridor through PreaimMapBuilder cleanly
    const lotusDef = getPreaimRouteById('lotus-c-defense');
    sceneBuilder.configurePreaimRoute(lotusDef, {
      teachingMode: true,
      activeWaypointIdx: 0,
      nextAngleId: lotusDef.angles[0].id,
    });
    sceneBuilder.setArena('preaim_corridor', DEFAULT_SETTINGS.scene);
    expect(sceneBuilder.getCoverBoxes().length).toBeGreaterThan(4);
    expect(sceneBuilder.getEnvironmentMeshes().length).toBeGreaterThan(8);
    sceneBuilder.dispose();

    // Verify TargetFactory standing/head-glitch (1.56m) vs crouch (1.08m) bot head Y alignment
    const aimPt = new THREE.Vector3();
    const standingBot = createTarget({
      targetId: 'bot-stand',
      shape: 'bot',
      radius: 1.0,
      maxHp: 100,
      sceneSettings: DEFAULT_SETTINGS.scene,
      crouched: false,
    });
    standingBot.group.position.set(2.5, 0.95, -14.0);
    standingBot.getAimPointWorld(aimPt, true);
    expect(aimPt.y).toBeCloseTo(0.95 + 1.56, 5);
    standingBot.dispose();

    const crouchedBot = createTarget({
      targetId: 'bot-crouch',
      shape: 'bot',
      radius: 1.0,
      maxHp: 100,
      sceneSettings: DEFAULT_SETTINGS.scene,
      crouched: true,
    });
    const crouchAngle = PREAIM_ROUTES.flatMap(r => r.angles).find((a) => a.stance === 'crouch')!;
    crouchedBot.group.position.set(
      crouchAngle.position[0],
      crouchAngle.position[1],
      crouchAngle.position[2],
    );
    crouchedBot.getAimPointWorld(aimPt, true);
    expect(aimPt.y).toBeCloseTo(getDefenderHeadPosition(crouchAngle).y, 5);
    crouchedBot.dispose();
  });

  it('switches biome sky, fog, overhead structure and HUD pose with the selected route', () => {
    withHeadlessBrowserDom(dom => {
      const settings = structuredClone(DEFAULT_SETTINGS);
      const scenario = BUILTIN_SCENARIOS.find(s => s.id === 'preaim-peek')!;
      const hud = { current: null as LiveHudSnapshot | null };
      const engine = new AimEngine(dom.container, settings, scenario,
        { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 60 },
        { onHudUpdate: snap => { hud.current = snap; }, onRunComplete: () => { } });
      try {
        const { scene } = engine as unknown as { scene: THREE.Scene };
        for (const id of ['icebox-a-attack', 'icebox-b-defense', 'abyss-b-defense', 'ascent-a-main'] as const) {
          const route = getPreaimRouteById(id);
          const biome = PREAIM_BIOMES[route.mapId];
          engine.updateSettings({ ...settings, training: { ...settings.training, preaimRouteId: id } });
          expect((scene.background as THREE.Color).getHexString()).toBe(biome.skyHex.slice(1).toLowerCase());
          const fog = scene.fog as THREE.Fog;
          expect(fog.color.getHexString()).toBe(biome.fogHex.slice(1).toLowerCase());
          expect([fog.near, fog.far]).toEqual([biome.fogNear, biome.fogFar]);
          expect(biome.environment).toBe('open_sky');
          expect(scene.getObjectByName('hangar-truss')).toBeUndefined();
          expect(scene.getObjectByName('cavern-rib')).toBeUndefined();
          expect(hud.current?.preaimState).toMatchObject({
            routeId: id, playerX: route.playerSpawn[0], playerY: route.playerSpawn[1], playerZ: route.playerSpawn[2], clearedAngleIds: [],
          });
        }
      } finally { engine.dispose(); }
    });
  });

  it('blocks grounded entry to voids and cliffs, walks ramps and slides against intersecting walls', () => {
    withHeadlessBrowserDom(dom => {
      const settings = structuredClone(DEFAULT_SETTINGS);
      settings.training.countdownSec = 0;
      settings.training.clickToStart = false;
      const scenario = BUILTIN_SCENARIOS.find(s => s.id === 'preaim-peek')!;
      const hud = { current: null as LiveHudSnapshot | null };
      const engine = new AimEngine(dom.container, settings, scenario,
        { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 60 },
        { onHudUpdate: snap => { hud.current = snap; }, onRunComplete: () => { } });
      try {
        engine.start();
        const fixture = engine as unknown as {
          sceneBuilder: SceneBuilder; playerPos: THREE.Vector3; yawRad: number;
        };
        const route = {
          ...getPreaimRouteById(settings.training.preaimRouteId),
          carvedFloorOnly: false,
          boxes: [
            { id: 'side', kind: 'wall', center: [2, 2, -2], size: [1, 4, 8] },
            { id: 'back', kind: 'wall', center: [0, 2, -4], size: [6, 4, 1] },
          ] as const,
          floorZones: [
            { id: 'void', xRange: [-6, -3], zRange: [-3, 1], elevationY: -6.5, walkable: false },
            { id: 'ledge', xRange: [-3, -1], zRange: [-3, 1], elevationY: 1.2 },
          ] as const,
          ramps: [{ id: 'climb', xRange: [-0.9, 0.9], zRange: [-2, 0], slopeAxis: 'z', yAtMin: 1, yAtMax: 0 }] as const
        };
        fixture.sceneBuilder.setPreaimRoute(route, settings.scene);
        fixture.yawRad = 0;
        for (const x of [-4, -2]) {
          fixture.playerPos.set(x, 0, 1.4);
          dom.dispatchWindow('keydown', { code: 'KeyW', repeat: false });
          dom.tickFrames(35);
          expect(hud.current?.preaimState?.playerZ).toBeGreaterThan(1);
          expect(fixture.playerPos.y).toBeCloseTo(0);
          dom.dispatchWindow('keyup', { code: 'KeyW' });
        }
        fixture.playerPos.set(0, 0, 0.2);
        dom.dispatchWindow('keydown', { code: 'KeyW', repeat: false });
        dom.tickFrames(18);
        expect(fixture.playerPos.y).toBeGreaterThan(0.2);
        dom.dispatchWindow('keydown', { code: 'KeyD', repeat: false });
        dom.tickFrames(100);
        expect(fixture.playerPos.x).toBeCloseTo(1.5 - 0.42, 4);
        expect(fixture.playerPos.z).toBeCloseTo(-3.5 + 0.42, 4);
        dom.tickFrames(20);
        expect(hud.current?.preaimState?.playerX).toBeCloseTo(1.5 - 0.42, 4);
        expect(hud.current?.preaimState?.playerZ).toBeCloseTo(-3.5 + 0.42, 4);
      } finally { engine.dispose(); }
    });
  });

  it('verifies Operator hold vs single-click toggle (1-click open / 1-click immediate close) vs toggle_cycle and HUD scope pills', () => {
    const op = WEAPON_SPECS.operator;
    expect(op.adsZoom).toBe(2.5);
    expect(op.secondaryZoom).toBe(5.0);
    expect(ALL_SCOPE_MODE_OPTIONS.map((o) => o.value)).toEqual([
      'hold',
      'toggle',
      'toggle_cycle',
    ]);

    // 1. 'hold' mode: opens 2.5x while held, closes immediately on RMB release
    let holdZoom = 1;
    holdZoom = resolveScopePressZoom(holdZoom, 'hold', op.adsZoom, op.secondaryZoom);
    expect(holdZoom).toBe(2.5);
    expect(resolvePostShotScopeZoom(holdZoom, 'hold', op.isSniper, true)).toBe(2.5);
    holdZoom = resolveScopeReleaseZoom(holdZoom, 'hold');
    expect(holdZoom).toBe(1);

    // 2. 'toggle' mode: 1st RMB click opens 2.5x, 2nd RMB click immediately closes to 1.0x (never trapped in 5.0x)
    let toggleZoom = 1;
    toggleZoom = resolveScopePressZoom(toggleZoom, 'toggle', op.adsZoom, op.secondaryZoom);
    toggleZoom = resolveScopeReleaseZoom(toggleZoom, 'toggle');
    expect(toggleZoom).toBe(2.5);
    toggleZoom = resolvePostShotScopeZoom(toggleZoom, 'toggle', op.isSniper, false);
    expect(toggleZoom).toBe(2.5);
    toggleZoom = resolveScopePressZoom(toggleZoom, 'toggle', op.adsZoom, op.secondaryZoom);
    toggleZoom = resolveScopeReleaseZoom(toggleZoom, 'toggle');
    expect(toggleZoom).toBe(1);

    // 3. 'toggle_cycle' mode: 1.0x -> 2.5x -> 5.0x -> 1.0x
    let cycleZoom = 1;
    cycleZoom = resolveScopePressZoom(cycleZoom, 'toggle_cycle', op.adsZoom, op.secondaryZoom);
    cycleZoom = resolveScopeReleaseZoom(cycleZoom, 'toggle_cycle');
    expect(cycleZoom).toBe(2.5);
    cycleZoom = resolveScopePressZoom(cycleZoom, 'toggle_cycle', op.adsZoom, op.secondaryZoom);
    cycleZoom = resolveScopeReleaseZoom(cycleZoom, 'toggle_cycle');
    expect(cycleZoom).toBe(5.0);
    cycleZoom = resolveScopePressZoom(cycleZoom, 'toggle_cycle', op.adsZoom, op.secondaryZoom);
    cycleZoom = resolveScopeReleaseZoom(cycleZoom, 'toggle_cycle');
    expect(cycleZoom).toBe(1);

    // 4. ViewportHud pre-start sniper quick pill renders cleanly in zh-CN & en-US (zero CJK in en-US)
    const quickScopeBase = BUILTIN_SCENARIOS.find((s) => s.id === 'quick-scope')!;
    const hudStore = createHudStore(quickScopeBase.defaultDurationSec);
    const enSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      display: { ...DEFAULT_SETTINGS.display, language: 'en-US' as const },
      controls: { ...DEFAULT_SETTINGS.controls, adsMode: 'toggle' as const },
    };
    const enSniperHud = renderToStaticMarkup(
      React.createElement(ViewportHud, {
        hudStore,
        scenario: localizeScenario(quickScopeBase, 'en-US'),
        settings: enSettings,
        quickTweak: { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 45 },
        onChangeAdsMode: () => {},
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
      }),
    );
    expect(enSniperHud).toContain('Hold Scope');
    expect(enSniperHud).toContain('Click Toggle');
    expect(CJK_REGEX.test(enSniperHud)).toBe(false);

    // Backup sanitization preserves all 3 scope modes & falls back invalid route IDs safely
    const mergedToggleCycle = deepMerge(
      DEFAULT_SETTINGS as unknown as Record<string, unknown>,
      {
        controls: { adsMode: 'toggle_cycle' },
        training: { preaimRouteId: 'corrode-b-defense', preaimTeachingMode: false },
      },
    );
    const parsed = validateAndParseFullBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-12-10T00:00:00.000Z',
        settings: mergedToggleCycle,
        history: [],
        customScenarios: [],
        customPlaylists: [],
        favorites: [],
      }),
    );
    expect(parsed.bundle?.settings.controls.adsMode).toBe('toggle_cycle');
    expect(parsed.bundle?.settings.training.preaimRouteId).toBe('corrode-b-defense');
    expect(parsed.bundle?.settings.training.preaimTeachingMode).toBe(false);
  });

  it('produces 100% deterministic anti-squeeze respawns on headshot-line with zero same-pocket camping', () => {
    const headshotLine = BUILTIN_SCENARIOS.find((s) => s.id === 'headshot-line')!;
    expect(headshotLine.targetCount).toBe(4);
    expect(headshotLine.spawnWidth).toBeCloseTo(16.4, 5);
    expect(headshotLine.minSpacing).toBeCloseTo(1.85, 5);

    const simulateSeededHeadshotLine = (seed: string) => {
      const rng = createSeededRng(`${seed}::${headshotLine.id}`);
      const halfW = headshotLine.spawnWidth * 0.5;
      const minSpace = Math.max(headshotLine.minSpacing, 1.15 * headshotLine.targetRadius);
      const targets: Array<{ x: number; y: number; z: number }> = [];
      let lastKilledPos: { x: number; y: number; z: number } | null = null;

      // Initial 4 bots
      for (let i = 0; i < headshotLine.targetCount; i++) {
        const pt = pickAntiSqueeze2D({
          halfWidth: halfW,
          halfHeight: 0,
          centerY: 0,
          minY: 0,
          maxY: 0,
          distMin: headshotLine.distanceMin,
          distMax: headshotLine.distanceMax,
          minSpacing: minSpace,
          existingPositions: targets,
          lastKilledPos,
          rng,
        });
        targets.push(pt);
      }

      const initialXs = targets.map((t) => t.x);
      const respawnLog: Array<{ x: number; z: number; jumpDist: number }> = [];

      // 240 kills mixing adversarial pocket-camping near x = -1.5m and target switching
      for (let step = 0; step < 240; step++) {
        let killIdx = 0;
        if (step % 4 === 3) {
          killIdx = step % targets.length;
        } else {
          let bestDist = Infinity;
          for (let i = 0; i < targets.length; i++) {
            const d = Math.abs(targets[i].x - -1.5);
            if (d < bestDist) {
              bestDist = d;
              killIdx = i;
            }
          }
        }
        const killed = targets.splice(killIdx, 1)[0];
        lastKilledPos = { ...killed };

        const next = pickAntiSqueeze2D({
          halfWidth: halfW,
          halfHeight: 0,
          centerY: 0,
          minY: 0,
          maxY: 0,
          distMin: headshotLine.distanceMin,
          distMax: headshotLine.distanceMax,
          minSpacing: minSpace,
          existingPositions: targets,
          lastKilledPos,
          rng,
        });

        // Verify strict spacing from all 3 living bots
        for (const living of targets) {
          expect(Math.abs(next.x - living.x)).toBeGreaterThanOrEqual(minSpace - 1e-6);
        }

        const jumpDist = Math.abs(next.x - killed.x);
        expect(jumpDist).toBeGreaterThanOrEqual(2.1);

        targets.push(next);
        respawnLog.push({ x: next.x, z: next.z, jumpDist });
      }

      // Direct 1D solver deterministic parity check
      const final1D = pickAntiSqueeze1DX({
        halfWidth: halfW,
        minSpacing: minSpace,
        existingXs: targets.map((t) => t.x),
        lastKilledX: lastKilledPos?.x ?? null,
        rng,
      });

      return { initialXs, respawnLog, final1D };
    };

    const runA = simulateSeededHeadshotLine('DAILY-2026-12-10');
    const runB = simulateSeededHeadshotLine('DAILY-2026-12-10');
    const runDifferent = simulateSeededHeadshotLine('DAILY-2026-12-11');

    expect(runA.initialXs).toEqual(runB.initialXs);
    expect(runA.respawnLog).toEqual(runB.respawnLog);
    expect(runA.final1D).toBe(runB.final1D);
    expect(runA.respawnLog).not.toEqual(runDifferent.respawnLog);

    const allXs = [...runA.initialXs, ...runA.respawnLog.map((r) => r.x)];
    const minX = Math.min(...allXs);
    const maxX = Math.max(...allXs);
    expect(minX).toBeLessThan(-6.5);
    expect(maxX).toBeGreaterThan(6.5);
  });

  it('supports pre-scoping during Click-to-Start orb wait across toggle and hold modes with zero hipfire penalty on run start', () => {
    withHeadlessBrowserDom((dom) => {
      const quickScope = BUILTIN_SCENARIOS.find((s) => s.id === 'quick-scope')!;
      const hudBox: { current: LiveHudSnapshot | null } = { current: null };
      const settings = {
        ...structuredClone(DEFAULT_SETTINGS),
        controls: { ...DEFAULT_SETTINGS.controls, adsMode: 'toggle' as const },
        training: { ...DEFAULT_SETTINGS.training, clickToStart: true, countdownSec: 3 },
      };

      const engine = new AimEngine(
        dom.container,
        settings,
        quickScope,
        { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 30 },
        {
          onHudUpdate: (snap) => {
            hudBox.current = snap;
          },
          onRunComplete: () => {},
        },
      );

      try {
        // 1. Toggle mode: pre-scope with RMB during clickToStartWaiting, then shoot center start orb
        engine.start();
        expect(hudBox.current?.phase).toBe('countdown');
        expect(hudBox.current?.clickToStartWaiting).toBe(true);
        expect(hudBox.current?.zoomLevel).toBe(1);
        expect(hudBox.current?.isScoped).toBe(false);

        dom.dispatchCanvas('mousedown', { button: 2 });
        dom.dispatchWindow('mouseup', { button: 2 });
        expect(hudBox.current?.phase).toBe('countdown');
        expect(hudBox.current?.clickToStartWaiting).toBe(true);
        expect(hudBox.current?.zoomLevel).toBe(2.5);
        expect(hudBox.current?.isScoped).toBe(true);

        // Advance clock past fire-rate guard and shoot straight ahead at the Click-to-Start center orb
        dom.tickFrames(8);
        dom.dispatchCanvas('mousedown', { button: 0 });
        dom.dispatchWindow('mouseup', { button: 0 });
        expect(hudBox.current?.phase).toBe('running');
        expect(hudBox.current?.clickToStartWaiting).toBe(false);
        expect(hudBox.current?.zoomLevel).toBe(2.5);
        expect(hudBox.current?.isScoped).toBe(true);
        expect(hudBox.current?.shots).toBe(0);

        // 2nd RMB click in toggle mode immediately closes scope to 1.0x (never trapped in 5.0x)
        dom.dispatchCanvas('mousedown', { button: 2 });
        dom.dispatchWindow('mouseup', { button: 2 });
        expect(hudBox.current?.zoomLevel).toBe(1);
        expect(hudBox.current?.isScoped).toBe(false);

        // 2. Hold mode: holding RMB while shooting the Click-to-Start orb enters running already at 2.5x
        engine.updateSettings({
          ...settings,
          controls: { ...settings.controls, adsMode: 'hold' },
        });
        engine.restart();
        expect(hudBox.current?.phase).toBe('countdown');
        expect(hudBox.current?.clickToStartWaiting).toBe(true);
        expect(hudBox.current?.zoomLevel).toBe(1);

        // Press & release RMB during Click-to-Start wait verifies live hold scoping before start
        dom.dispatchCanvas('mousedown', { button: 2 });
        expect(hudBox.current?.zoomLevel).toBe(2.5);
        expect(hudBox.current?.isScoped).toBe(true);
        dom.dispatchWindow('mouseup', { button: 2 });
        expect(hudBox.current?.zoomLevel).toBe(1);
        expect(hudBox.current?.isScoped).toBe(false);

        // Now hold RMB while shooting the Click-to-Start orb -> enters running phase scoped at 2.5x!
        dom.dispatchCanvas('mousedown', { button: 2 });
        expect(hudBox.current?.zoomLevel).toBe(2.5);
        dom.tickFrames(8);
        dom.dispatchCanvas('mousedown', { button: 0 });
        dom.dispatchWindow('mouseup', { button: 0 });
        expect(hudBox.current?.phase).toBe('running');
        expect(hudBox.current?.clickToStartWaiting).toBe(false);
        expect(hudBox.current?.zoomLevel).toBe(2.5);
        expect(hudBox.current?.isScoped).toBe(true);
        expect(hudBox.current?.shots).toBe(0);

        // Releasing RMB during running closes hold scope immediately
        dom.dispatchWindow('mouseup', { button: 2 });
        expect(hudBox.current?.zoomLevel).toBe(1);
        expect(hudBox.current?.isScoped).toBe(false);
      } finally {
        engine.dispose();
      }
    });
  });

  it('preserves active/paused runs and blind tuner overrides across language switches and resets Pre-Aim teaching ghost on countdown restart', () => {
    // 1. Gameplay-only scenario sync key ignores localized copy across all built-in drills
    for (const s of BUILTIN_SCENARIOS) {
      const zhLocalized = localizeScenario(s, 'zh-CN');
      const enLocalized = localizeScenario(s, 'en-US');
      expect(zhLocalized.name).not.toBe(enLocalized.name);
      expect(getScenarioGameplaySyncKey(zhLocalized)).toBe(getScenarioGameplaySyncKey(enLocalized));
    }
    const basePreaim = BUILTIN_SCENARIOS.find((s) => s.id === 'preaim-peek')!;
    expect(
      getScenarioGameplaySyncKey({ ...basePreaim, defaultDurationSec: basePreaim.defaultDurationSec + 15 }),
    ).not.toBe(getScenarioGameplaySyncKey(basePreaim));

    withHeadlessBrowserDom((dom) => {
      const hudBox: { current: LiveHudSnapshot | null } = { current: null };
      const zhSettings = {
        ...structuredClone(DEFAULT_SETTINGS),
        display: { ...DEFAULT_SETTINGS.display, language: 'zh-CN' as const },
        controls: { ...DEFAULT_SETTINGS.controls, adsMode: 'toggle' as const },
        training: {
          ...DEFAULT_SETTINGS.training,
          countdownSec: 0,
          clickToStart: false,
          preaimRouteId: 'ascent-a-main' as const,
          preaimTeachingMode: true,
        },
      };

      // 2. Blind Sniper Tuner trial + paused run survives mid-session zh-CN -> en-US switch
      const tunerSession = createTunerSession({
        mode: 'sniper',
        baseSens: 1.0,
        totalRounds: 5,
        rng: () => 0.25,
      });
      const rifleBaseScenario = BUILTIN_SCENARIOS.find((s) => s.id === 'four-target')!;
      const trialOverrides = getTunerTrialOverrides(tunerSession, 'A');

      const engine = new AimEngine(
        dom.container,
        zhSettings,
        localizeScenario(rifleBaseScenario, 'zh-CN'),
        { sizeMultiplier: 1, speedMultiplier: 1, durationSec: tunerSession.trialDurationSec },
        {
          onHudUpdate: (snap) => {
            hudBox.current = snap;
          },
          onRunComplete: () => {},
        },
      );

      try {
        engine.setRunOverrides(trialOverrides);
        engine.start();
        dom.tickFrames(10);
        expect(hudBox.current?.phase).toBe('running');

        engine.pause();
        expect(hudBox.current?.phase).toBe('paused');

        // Simulate App.tsx language switch (syncScenarioMetadata + updateSettings + preserve trial overrides)
        const enSettings = {
          ...zhSettings,
          display: { ...zhSettings.display, language: 'en-US' as const },
        };
        engine.syncScenarioMetadata(localizeScenario(rifleBaseScenario, 'en-US'));
        engine.updateSettings(enSettings);
        engine.setRunOverrides(trialOverrides);

        // Paused phase is preserved (never reset to idle) AND forced Operator 2.5x override remains active
        expect(hudBox.current?.phase).toBe('paused');
        engine.resume();
        expect(hudBox.current?.phase).toBe('running');
        dom.dispatchCanvas('mousedown', { button: 2 });
        dom.dispatchWindow('mouseup', { button: 2 });
        expect(hudBox.current?.zoomLevel).toBe(2.5);

        // 3. Pre-Aim countdown restart immediately resets 3D X-Ray teaching ghost to angle #1
        engine.setRunOverrides(null);
        engine.setScenario(localizeScenario(basePreaim, 'en-US'), {
          sizeMultiplier: 1,
          speedMultiplier: 1,
          durationSec: 60,
        });
        engine.start();
        dom.tickFrames(4);
        expect(hudBox.current?.phase).toBe('running');
        expect(hudBox.current?.preaimState?.routeId).toBe('ascent-a-main');
        expect(hudBox.current?.preaimState?.clearedCount).toBe(0);

        const route = getPreaimRouteById('ascent-a-main');
        const angle1Head = getDefenderHeadPosition(route.angles[0]);
        const angle2Head = getDefenderHeadPosition(route.angles[1]);

        const sceneRoot = (engine as unknown as { scene: THREE.Scene }).scene;
        const findTeachingGhostPos = (): THREE.Vector3 => {
          const teachingGroup = sceneRoot.getObjectByName('preaim-teaching-guides')!;
          expect(teachingGroup).toBeTruthy();
          expect(teachingGroup.visible).toBe(true);
          return (teachingGroup.children[0] as THREE.Mesh).position.clone();
        };

        const initialGhostPos = findTeachingGhostPos();
        expect(initialGhostPos.x).toBeCloseTo(angle1Head.x, 4);
        expect(initialGhostPos.y).toBeCloseTo(angle1Head.y, 4);
        expect(initialGhostPos.z).toBeCloseTo(angle1Head.z, 4);

        // Start the shot at the route-authored tight slice; the test exercises
        // actual mouse input, collision raycasts, target clearing and ghost reset.
        const { playerPos } = engine as unknown as { playerPos: THREE.Vector3 };
        playerPos.set(...route.angles[0].peekPos);
        dom.tickFrames(2);

        const cam = (engine as unknown as { camera: THREE.PerspectiveCamera }).camera;
        const eye = cam.position;
        const targetYawRad = Math.atan2(-(angle1Head.x - eye.x), -(angle1Head.z - eye.z));
        const horizDist = Math.hypot(angle1Head.x - eye.x, angle1Head.z - eye.z);
        const targetPitchRad = Math.atan2(angle1Head.y - eye.y, horizDist);

        const sens = getActiveSens(enSettings.game);
        const yawDegPerCount = getYawForGame(enSettings.game.activeGame, enSettings.game.customYaw);
        const radPerCount = sens * yawDegPerCount * (Math.PI / 180);
        const totalDx = -(targetYawRad - cam.rotation.y) / radPerCount;
        const totalDy = -(targetPitchRad - cam.rotation.x) / radPerCount;

        // Deliver mouse delta in realistic increments well below the OS warp guard
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(totalDx), Math.abs(totalDy)) / 64));
        for (let s = 0; s < steps; s++) {
          dom.dispatchDocument('mousemove', {
            movementX: totalDx / steps,
            movementY: totalDy / steps,
          });
        }
        dom.tickFrames(2);

        dom.dispatchCanvas('mousedown', { button: 0 });
        dom.dispatchWindow('mouseup', { button: 0 });
        dom.tickFrames(2);

        expect(hudBox.current?.preaimState?.clearedCount).toBe(1);
        expect(hudBox.current?.preaimState?.currentAngleIndex).toBe(1);

        const afterAngle1GhostPos = findTeachingGhostPos();
        expect(afterAngle1GhostPos.x).toBeCloseTo(angle2Head.x, 4);
        expect(afterAngle1GhostPos.y).toBeCloseTo(angle2Head.y, 4);
        expect(afterAngle1GhostPos.z).toBeCloseTo(angle2Head.z, 4);

        // Enable 2s countdown and restart: BEFORE countdown expires, 3D ghost MUST immediately reset to angle #1
        engine.updateSettings({
          ...enSettings,
          training: { ...enSettings.training, countdownSec: 2 },
        });
        engine.restart();

        expect(hudBox.current?.phase).toBe('countdown');
        expect(hudBox.current?.countdownValue).toBe(2);
        expect(hudBox.current?.preaimState?.clearedCount).toBe(0);
        expect(hudBox.current?.preaimState?.currentAngleIndex).toBe(0);

        const resetCountdownGhostPos = findTeachingGhostPos();
        expect(resetCountdownGhostPos.x).toBeCloseTo(angle1Head.x, 4);
        expect(resetCountdownGhostPos.y).toBeCloseTo(angle1Head.y, 4);
        expect(resetCountdownGhostPos.z).toBeCloseTo(angle1Head.z, 4);
      } finally {
        engine.dispose();
      }
    });
  });

  it('renders zero CJK characters in en-US across active Pre-Aim HUD, Blind Tuner HUD, draft SettingsModal AudioTab, ModalShell, and all 30 3D map placards', () => {
    const enSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      display: {
        ...DEFAULT_SETTINGS.display,
        language: 'en-US' as const,
        showPerfHud: true,
        showVelocityBar: true,
      },
      controls: { ...DEFAULT_SETTINGS.controls, adsMode: 'toggle' as const },
    };

    // 1. Active running preaim-peek HUD (pointer-lock recovery banner, counter-strafe states, 360° offscreen chevron, flash alert, raw-input fallback badge)
    const preaimScenario = localizeScenario(
      BUILTIN_SCENARIOS.find((s) => s.id === 'preaim-peek')!,
      'en-US',
    );
    const hudStore = createHudStore(60);

    // Idle preaim-peek HUD: verify top hero clearance (`pt-24`) & zero CJK
    const renderPreaimHud = (settings = enSettings) => renderToStaticMarkup(
      React.createElement(ViewportHud, {
        hudStore,
        scenario: preaimScenario,
        settings,
        quickTweak: { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 60 },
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
      }),
    );
    const idlePreaimHtml = renderPreaimHud();
    expect(idlePreaimHtml).toContain('pt-24');
    expect(idlePreaimHtml).toContain('preaim-terrain-preview-btn');
    expect(idlePreaimHtml).not.toContain('via-[#0A0F15]/48');
    expect(preaimScenario.defaultDurationSec).toBe(60);
    expect(idlePreaimHtml).toContain('Tactical minimap');
    expect(CJK_REGEX.test(idlePreaimHtml)).toBe(false);

    const examSettings = { ...enSettings, training: { ...enSettings.training, preaimTeachingMode: false } };
    const firstAngle = getPreaimRouteById('ascent-a-main').angles[0];
    for (const phase of ['running', 'paused'] as const) {
      hudStore.setSnapshot({
        ...hudStore.getSnapshot(), phase,
        preaimState: {
          routeId: 'ascent-a-main', teachingMode: false, currentAngleIndex: 0,
          totalAngles: 7, clearedCount: 0, repsCompleted: 0, activeWaypointIndex: 0,
          isOverPeek: true, overPeekCount: 2, lastError: { totalDeg: 1, horizDeg: 1, vertDeg: 0 },
        },
      });
      const exam = renderPreaimHud(examSettings);
      if (phase === 'paused') {
        const marker = 'aria-label="Practice mode"';
        expect(exam.split(marker)).toHaveLength(2);
        const overlay = exam.indexOf('pointer-events-auto absolute inset-0 z-40');
        expect(overlay).toBeGreaterThan(-1);
        expect(exam.indexOf(marker)).toBeGreaterThan(overlay);
        expect(exam.indexOf(marker)).toBeLessThan(exam.indexOf('PAUSED'));
      }
      expect(exam).toContain('Exam Blind · Clear Remaining Angles');
      expect(exam).toContain('0 / 7');
      expect(exam).toContain('OVER-PEEK');
      expect(exam).toContain('H: +1.0°');
      expect(exam).toContain('V: +0.0°');
      expect(exam).not.toContain('>' + firstAngle.calloutEn + '<');
      expect(exam).not.toContain('Standing');
      expect(exam).not.toContain(firstAngle.tipEn);
    }

    for (const cleanStrafe of [true, false]) {
      hudStore.setSnapshot({
        ...hudStore.getSnapshot(),
        phase: 'running',
        pointerLocked: false,
        pointerLockStatus: 'locked_browser',
        rawInputActive: false,
        fps: 240,
        frameTimeMs: 4.16,
        playerSpeed: cleanStrafe ? 0.1 : 3.8,
        counterStrafeClean: cleanStrafe,
        earlyFireByMs: cleanStrafe ? null : 42,
        offscreenDir: 'left',
        flashState: {
          blindAlpha: 0,
          warningDir: 'left',
          warningLabel: 'Skye Flash',
          warningColorHex: '#34D399',
          feedbackText: 'Turn-flash dodged! +120',
          dodged: 1,
          total: 1,
        },
        preaimLastErrorDeg: 1.8,
        preaimState: {
          routeId: 'ascent-a-main',
          teachingMode: true,
          currentAngleIndex: 1,
          totalAngles: getPreaimRouteById('ascent-a-main').angles.length,
          clearedCount: 1,
          repsCompleted: 0,
          activeWaypointIndex: 1,
          lastError: { totalDeg: 1.8, horizDeg: -1.2, vertDeg: 1.3 },
          isOverPeek: true,
          overPeekCount: 2,
        },
      });

      const runningHudHtml = renderToStaticMarkup(
        React.createElement(ViewportHud, {
          hudStore,
          scenario: { ...preaimScenario, requireCounterStrafe: true },
          settings: enSettings,
          quickTweak: {
            sizeMultiplier: 1,
            speedMultiplier: 1,
            durationSec: 60,
            forceCounterStrafe: true,
          },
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
        }),
      );
      expect(runningHudHtml).toContain(cleanStrafe ? 'Settled' : 'Moving Spread');
      expect(
        CJK_REGEX.test(runningHudHtml),
        `Expected zero CJK in active running en-US ViewportHud (cleanStrafe=${cleanStrafe})`,
      ).toBe(false);
    }

    // 2. Blind Sniper Tuner Trial A/B HUD (idle + running) in en-US
    const sniperTuner = createTunerSession({
      mode: 'sniper',
      baseSens: 1.0,
      totalRounds: 7,
      rng: () => 0.4,
    });
    const quickScopeEn = localizeScenario(
      BUILTIN_SCENARIOS.find((s) => s.id === 'quick-scope')!,
      'en-US',
    );
    for (const phase of ['idle', 'running'] as const) {
      hudStore.setSnapshot({
        ...hudStore.getSnapshot(),
        phase,
        pointerLocked: phase === 'running',
        preaimState: null,
      });
      const tunerHudHtml = renderToStaticMarkup(
        React.createElement(ViewportHud, {
          hudStore,
          scenario: quickScopeEn,
          settings: enSettings,
          quickTweak: { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 16 },
          onChangeAdsMode: () => {},
          isFullscreen: false,
          comprehensive: IDLE_COMPREHENSIVE_STATE,
          activePlaylist: null,
          tunerSession: sniperTuner,
          onStartSingle: () => {},
          onStartComprehensive: () => {},
          onOpenTuner: () => {},
          onResume: () => {},
          onRestart: () => {},
          onStopToIdle: () => {},
          onOpenSettings: () => {},
          onToggleFullscreen: () => {},
          onCancelSession: () => {},
        }),
      );
      expect(
        CJK_REGEX.test(tunerHudHtml),
        `Expected zero CJK in en-US Sniper Tuner HUD (phase=${phase})`,
      ).toBe(false);
    }

    // 3. Draft SettingsModal (AudioTab) & ModalShell while documentElement.lang is still 'zh-CN' (before Save)
    withHeadlessBrowserDom((dom) => {
      dom.setDocumentLang('zh-CN');

      const draftSettingsHtml = renderToStaticMarkup(
        React.createElement(SettingsModal, {
          open: true,
          settings: enSettings,
          initialTab: 'audio',
          onClose: () => {},
          onSave: () => {},
          onResetAllData: () => {},
          onOpenConverter: () => {},
          onTestSound: () => {},
        }),
      );
      expect(draftSettingsHtml).toContain('aria-label="Close dialog"');
      expect(draftSettingsHtml).toContain('aria-label="Settings categories"');
      expect(
        CJK_REGEX.test(draftSettingsHtml),
        'Expected zero CJK in draft en-US SettingsModal AudioTab even when document.documentElement.lang is zh-CN',
      ).toBe(false);

      const modalShellHtml = renderToStaticMarkup(
        React.createElement(ModalShell, {
          open: true,
          lang: 'en-US',
          title: 'Sensitivity Tuner',
          onClose: () => {},
          children: React.createElement('div', null, 'Blind Test Content'),
        }),
      );
      expect(modalShellHtml).toContain('aria-label="Close dialog"');
      expect(CJK_REGEX.test(modalShellHtml)).toBe(false);
    });

    // 4. All 30 3D greybox routes render strictly English-only floating & teaching ghost placards in en-US
    for (const route of PREAIM_ROUTES) {
      const handle = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene, {
        teachingMode: true,
        activeWaypointIdx: 0,
        nextAngleId: route.angles[0].id,
        language: 'en-US',
      });
      const placardGroup = handle.group.getObjectByName('preaim-placards')!;
      const staticTexts = (placardGroup.userData.placardTexts as string[]) ?? [];
      expect(staticTexts.length).toBeGreaterThan(0);
      for (const text of staticTexts) {
        expect(
          CJK_REGEX.test(text),
          `Expected zero CJK in en-US 3D placard "${text}" on route ${route.id}`,
        ).toBe(false);
      }

      const teachingGroup = handle.group.getObjectByName('preaim-teaching-guides')!;
      const ghostPlacard = teachingGroup.children[teachingGroup.children.length - 1];
      for (const angle of route.angles) {
        handle.updateTeachingState({
          teachingMode: true,
          activeWaypointIdx: angle.waypointIndex,
          nextAngleId: angle.id,
          language: 'en-US',
        });
        const ghostText = String(ghostPlacard.userData.placardText ?? '');
        expect(ghostText.length).toBeGreaterThan(3);
        expect(
          CJK_REGEX.test(ghostText),
          `Expected zero CJK in en-US 3D ghost placard "${ghostText}" on route ${route.id}`,
        ).toBe(false);
      }
      handle.dispose();
    }
  });
});

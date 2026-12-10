import React from 'react';
import * as THREE from 'three';
import { assertAuthenticRouteInvariants, walkPreaimPath } from './preaimInvariants';
import { drawPreaimMinimap, PreaimMinimap } from '../../components/common/PreaimMinimap';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PreaimRouteBar } from '../../components/common/PreaimRouteBar';
import type { LivePreaimHudState } from '../types';
import { DEFAULT_SETTINGS } from '../defaults';
import {
  computeIdealAimAnglesRad,
  createArchwayPortalBoxes,
  createEnclosedRoomBoxes,
  createHollowTubeContainerBoxes,
  createOctagonalPillarBoxes,
  createSteppedPyramidBoxes,
  createVehicleTruckBoxes,
  hasLineOfSight,

  computeRouteCoverBoxes,
  decomposePreaimError,
  evaluateOverPeekExposure,
  formatPreaimSideLabel,
  formatPreaimStanceLabel,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPreaimFloorSurface,
  getPlayerEyeAt,
  getPreaimMapById,
  getPreaimRouteById,
  getPreaimRoutesForMap,
  PREAIM_MAPS,
  PREAIM_BIOMES,
  PREAIM_STANDARD_GREYBOX,
  getPreaimVoidBarriers,
  hasWalkableFloorAt,
  minWalkableFloorY,
  coverFootprintDistance,
  PREAIM_PLAYER_EYE_HEIGHT,
  PREAIM_PLAYER_RADIUS,
  PREAIM_STEP_UP_HEIGHT,
  PREAIM_ROUTES,
  segmentIntersectsAabb,
  type AabbBox,
  type PreaimMapRoute,
  type Vec3Tuple,
} from '../preaimMaps';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';

const CJK_REGEX = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const HAS_HAN_REGEX = /[\u4E00-\u9FFF]/;

const classicRoutes = PREAIM_ROUTES.filter(r => ['ascent', 'bind', 'haven'].includes(r.mapId));

describe('Valorant Multi-Map Pre-Aim Registry & Bilingual Metadata', () => {
  it('ships all 12 official Valorant maps and 42 Attack/Defense routes (21 Attack + 21 Defense)', () => {
    expect(PREAIM_MAPS).toHaveLength(12);
    expect(PREAIM_MAPS.map((m) => m.id)).toEqual([
      'ascent',
      'bind',
      'haven',
      'split',
      'icebox',
      'breeze',
      'fracture',
      'pearl',
      'lotus',
      'sunset',
      'abyss',
      'corrode',
    ]);
    expect(PREAIM_ROUTES).toHaveLength(42);
    expect(PREAIM_ROUTES.filter((r) => r.side === 'attack')).toHaveLength(21);
    expect(PREAIM_ROUTES.filter((r) => r.side === 'defense')).toHaveLength(21);

    for (const map of PREAIM_MAPS) {
      const mapRoutes = getPreaimRoutesForMap(map.id);
      const attackRoutes = getPreaimRoutesForMap(map.id, 'attack');
      const defenseRoutes = getPreaimRoutesForMap(map.id, 'defense');
      expect(attackRoutes.length).toBeGreaterThanOrEqual(1);
      expect(defenseRoutes.length).toBeGreaterThanOrEqual(1);
      expect(mapRoutes.length).toBe(attackRoutes.length + defenseRoutes.length);
      expect(getPreaimMapById(map.id).id).toBe(map.id);
      for (const route of mapRoutes) {
        expect(getPreaimRouteById(route.id).id).toBe(route.id);
      }
    }

  });

  it('enforces complete zh-CN / en-US metadata with zero CJK characters in English strings', () => {
    for (const side of ['attack', 'defense'] as const) {
      expect(HAS_HAN_REGEX.test(formatPreaimSideLabel(side, 'zh-CN'))).toBe(true);
      expect(CJK_REGEX.test(formatPreaimSideLabel(side, 'en-US'))).toBe(false);
    }
    for (const stance of ['standing', 'crouch', 'head_glitch'] as const) {
      expect(HAS_HAN_REGEX.test(formatPreaimStanceLabel(stance, 'zh-CN'))).toBe(true);
      expect(CJK_REGEX.test(formatPreaimStanceLabel(stance, 'en-US'))).toBe(false);
    }

    for (const map of PREAIM_MAPS) {
      expect(HAS_HAN_REGEX.test(map.nameZh)).toBe(true);
      expect(HAS_HAN_REGEX.test(map.regionZh)).toBe(true);
      expect(map.nameEn.trim().length).toBeGreaterThan(2);
      expect(CJK_REGEX.test(map.nameEn)).toBe(false);
      expect(CJK_REGEX.test(map.regionEn)).toBe(false);
    }

  });

  it.each(PREAIM_ROUTES.filter(r => r.side === 'attack' || !classicRoutes.includes(r)))(
    '$id satisfies the shared route contract', route => {
      assertAuthenticRouteInvariants(route, classicRoutes.includes(route) ? 0.43 : undefined);
    });
});

describe('3D Geometry Clearance, Progressive Sightlines & Over-Peek Physics', () => {
  it('handles exact 3D slab segment-vs-AABB edge cases including axis-parallel segments', () => {
    const box: AabbBox = {
      min: { x: -1, y: 0, z: -6 },
      max: { x: 1, y: 2, z: -5 },
    };
    // Direct center hit along -Z
    expect(segmentIntersectsAabb([0, 1.5, 0], [0, 1.5, -10], box)).toBe(true);
    // Passes cleanly above top lip (y = 2.0)
    expect(segmentIntersectsAabb([0, 2.1, 0], [0, 2.1, -10], box)).toBe(false);
    // Stops short in front of box (z = -4.2)
    expect(segmentIntersectsAabb([0, 1.2, 0], [0, 1.2, -4.2], box)).toBe(false);
    // Parallel to X axis outside Z slab
    expect(segmentIntersectsAabb([-3, 1, -2], [3, 1, -2], box)).toBe(false);
    // Parallel to X axis piercing through box
    expect(segmentIntersectsAabb([-3, 1, -5.5], [3, 1, -5.5], box)).toBe(true);
  });

  it('triggers Over-Peek penalty (isOverPeek = true) when wide-swinging past cover into >= 2 uncleared angles', () => {
    for (const route of PREAIM_ROUTES) {
      const coverBoxes = computeRouteCoverBoxes(route);
      expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(1);

      for (const probe of route.overPeekProbes) {
        const wideEye = getPlayerEyeAt(route, probe.wideFloorPos[0], probe.wideFloorPos[2], false, probe.wideFloorPos[1]);
        const uncleared = route.angles.slice(probe.unclearedStartIndex);
        const res = evaluateOverPeekExposure(wideEye, uncleared, coverBoxes);

        expect(
          res.isOverPeek,
          `Expected over-peek probe ${probe.id} on ${route.id} to trigger isOverPeek`,
        ).toBe(true);
        expect(res.count).toBeGreaterThanOrEqual(2);
        expect(res.exposedAngleIds.length).toBe(res.count);

        // Once all exposed angles except one are marked cleared, isOverPeek drops to false
        const clearedExceptLast = uncleared.map((a, i) => ({
          ...a,
          cleared: i < uncleared.length - 1,
        }));
        const afterClear = evaluateOverPeekExposure(wideEye, clearedExceptLast, coverBoxes);
        expect(afterClear.count).toBeLessThanOrEqual(1);
        expect(afterClear.isOverPeek).toBe(false);
      }
    }
  });
});

describe('decomposePreaimError & getFloorElevationAt Math', () => {
  it('computes exact zero error, signed horizontal yaw offset, and signed vertical head-line offset', () => {
    const eye = { x: 0, y: PREAIM_PLAYER_EYE_HEIGHT, z: 0 };
    const head = { x: 0, y: PREAIM_PLAYER_EYE_HEIGHT, z: -12 };

    // Dead-center pre-aim
    const zero = decomposePreaimError(eye, 0, 0, head);
    expect(zero.totalDeg).toBeCloseTo(0, 6);
    expect(zero.horizDeg).toBeCloseTo(0, 6);
    expect(zero.vertDeg).toBeCloseTo(0, 6);

    // Crosshair aimed 3.5 deg RIGHT of target (+X direction -> negative Three.js yawRad)
    const degToRad = Math.PI / 180;
    const aimedRight = decomposePreaimError(eye, -3.5 * degToRad, 0, head);
    expect(aimedRight.horizDeg).toBeCloseTo(3.5, 4);
    expect(aimedRight.vertDeg).toBeCloseTo(0, 5);
    expect(aimedRight.totalDeg).toBeCloseTo(3.5, 4);

    // Crosshair aimed 2.2 deg LEFT of target (-X direction -> positive Three.js yawRad)
    const aimedLeft = decomposePreaimError(eye, 2.2 * degToRad, 0, head);
    expect(aimedLeft.horizDeg).toBeCloseTo(-2.2, 4);
    expect(aimedLeft.vertDeg).toBeCloseTo(0, 5);
    expect(aimedLeft.totalDeg).toBeCloseTo(2.2, 4);

    // Crosshair aimed 4.0 deg ABOVE target head-line (+pitchRad)
    const aimedHigh = decomposePreaimError(eye, 0, 4.0 * degToRad, head);
    expect(aimedHigh.horizDeg).toBeCloseTo(0, 5);
    expect(aimedHigh.vertDeg).toBeCloseTo(4.0, 4);
    expect(aimedHigh.totalDeg).toBeCloseTo(4.0, 4);

    // Crosshair aimed 2.8 deg BELOW target head-line (-pitchRad)
    const aimedLow = decomposePreaimError(eye, 0, -2.8 * degToRad, head);
    expect(aimedLow.horizDeg).toBeCloseTo(0, 5);
    expect(aimedLow.vertDeg).toBeCloseTo(-2.8, 4);
    expect(aimedLow.totalDeg).toBeCloseTo(2.8, 4);

    // Elevated Heaven Rafters target (2.5m deck -> head y = 4.06m): aiming flat horizon should register negative vertDeg (too low!)
    const heavenHead = { x: 3.85, y: 4.06, z: -23.2 };
    const ideal = computeIdealAimAnglesRad(eye, heavenHead);
    const perfectHeaven = decomposePreaimError(eye, ideal.yawRad, ideal.pitchRad, heavenHead);
    expect(perfectHeaven.totalDeg).toBeCloseTo(0, 4);
    expect(perfectHeaven.horizDeg).toBeCloseTo(0, 4);
    expect(perfectHeaven.vertDeg).toBeCloseTo(0, 4);

    const flatAtHeaven = decomposePreaimError(eye, ideal.yawRad, 0, heavenHead);
    expect(flatAtHeaven.vertDeg).toBeLessThan(-5);
    expect(flatAtHeaven.horizDeg).toBeCloseTo(0, 4);
  });

  it('keeps a bright standard wall, roof and cover palette under the default dark settings', () => {
    const studio = PREAIM_STANDARD_GREYBOX;
    expect(PREAIM_BIOMES.abyss.environment).toBe('open_sky');
    expect(PREAIM_BIOMES.abyss.skyHex).toBe(studio.skyHex);
    const route = {
      ...getPreaimRouteById('abyss-a-attack'), carvedFloorOnly: true, ramps: [], roofRects: [],
      floorZones: [{ id: 'plant', xRange: [-1, 1], zRange: [-1, 1], elevationY: -2, plantZone: true }] as const,
      boxes: Object.entries({
        wall: ['wall', studio.wallHex], 'door-lintel': ['trim', studio.secondaryWallHex],
        crate: ['crate', studio.tallCoverHex], sill: ['head_glitch', studio.lowCoverHex],
      } as const).map(([id, [kind, color]]) => ({
        id, kind, color, size: [1, 0.2, 1] as const, center: [0, 3, 0] as const, accentHex: '#000000',
      })),
    };
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      for (const { id, color } of [...route.boxes, { id: 'plant', color: studio.plantZoneHex }]) {
        const mesh = scene.group.getObjectByName(id) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[]>;
        const topMaterial = Array.isArray(mesh.material) ? mesh.material[2] : mesh.material;
        expect(topMaterial.color.getHexString()).toBe(color.slice(1).toLowerCase());
      }
      const mist = scene.group.getObjectByName('chasm-mist')!;
      expect(mist.position.y).toBe(-11.5);
      expect(scene.envMeshes).not.toContain(mist);
      const ray = new THREE.Raycaster(new THREE.Vector3(4, 10, 4), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObjects(scene.envMeshes)).toHaveLength(0);
    } finally { scene.dispose(); }
  });

  it('resolves bridge air, ramp seams and partial cliff openings at their actual height', () => {
    const route: PreaimMapRoute = {
      ...PREAIM_ROUTES[0], carvedFloorOnly: true, boxes: [], roofRects: [],
      floorZones: [
        { id: 'apron', xRange: [-4, 0], zRange: [-2, 2], elevationY: 0 },
        { id: 'bridge', xRange: [2, 6], zRange: [-0.8, 0.8], elevationY: 1, slabThickness: 0.3, layer: 1 },
      ],
      ramps: [{ id: 'approach', xRange: [0, 2], zRange: [-0.8, 0.8], slopeAxis: 'x', yAtMin: 0, yAtMax: 1 }],
    };
    expect(getFloorElevationAt(route, 3, 0, 0)).toBe(minWalkableFloorY(route) - 10);
    expect(getFloorElevationAt(route, 3, 0, 1)).toBe(1);
    expect(hasWalkableFloorAt(route, 3, 2)).toBe(false);
    const barriers = getPreaimVoidBarriers(route);
    const blocked = (x: number, z: number) => barriers.some(b => coverFootprintDistance(b, x, z) < 0);
    expect(blocked(0.04, 1)).toBe(true);
    expect(blocked(0.04, 0)).toBe(false);
    expect(blocked(2.04, 0)).toBe(false);
    expect(blocked(3, 0.84)).toBe(true);
    const rotated = { ...route, ramps: [{ ...route.ramps[0], yawRad: Math.PI / 2 }] };
    expect(getFloorElevationAt(rotated, 1, -0.9)).toBeCloseTo(0.95);
    expect(getFloorElevationAt(rotated, 1, 0.9)).toBeCloseTo(0.05);
  });

  it('renders both ramp axes at the same endpoint heights as movement', () => {
    for (const slopeAxis of ['x', 'z'] as const) {
      for (const rise of [-2, 2]) {
        const ramp = {
          id: 'test-ramp', slopeAxis, xRange: [-2, 4], zRange: [-3, 5],
          yAtMin: -1, yAtMax: -1 + rise
        } as const;
        const route = { ...PREAIM_ROUTES[0], ramps: [ramp], floorZones: [] };
        const handle = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
        try {
          const mesh = handle.group.getObjectByName('test-ramp-deck') as THREE.Mesh;
          mesh.updateWorldMatrix(true, false);
          const pos = mesh.geometry.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            const coord = p[slopeAxis], range = slopeAxis === 'x' ? ramp.xRange : ramp.zRange;
            const endpoint = Math.abs(coord - range[0]) < 0.001 ? 0 : 1;
            expect(coord).toBeCloseTo(range[endpoint], 5);
            expect(p.y).toBeCloseTo(endpoint ? ramp.yAtMax : ramp.yAtMin, 5);
          }
          expect(getFloorElevationAt(route, 1, 1)).toBeCloseTo(-1 + rise / 2, 6);
        } finally { handle.dispose(); }
      }
    }
  });

  it('retains base floor between separated pits and leaves the connecting ramp mouth open', () => {
    const route = {
      ...PREAIM_ROUTES[0], carvedFloorOnly: false, boxes: [], roofRects: [],
      arenaBounds: { xMin: -8, xMax: 8, zMin: -8, zMax: 8, ceilingY: 6 },
      floorZones: [
        { id: 'west', xRange: [-6, -3], zRange: [-2, 2], elevationY: -2 },
        { id: 'east', xRange: [3, 6], zRange: [-2, 2], elevationY: -1 },
      ] as const,
      ramps: [{ id: 'entry', slopeAxis: 'z', xRange: [-5, -4], zRange: [2, 5], yAtMin: -2, yAtMax: 0 }] as const
    };
    const handle = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      handle.group.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      for (const [x, z, height] of [[-4.5, 0, -2], [0, 0, 0], [4.5, 0, -1], [-4.5, 3.5, -1]]) {
        ray.set(new THREE.Vector3(x, 4, z), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObjects(handle.envMeshes)[0].point.y).toBeCloseTo(height, 4);
      }
      ray.set(new THREE.Vector3(-4.5, -1, 1.8), new THREE.Vector3(0, 0, 1));
      expect(ray.intersectObjects(handle.envMeshes).some(hit => hit.distance < 0.5)).toBe(false);
    } finally { handle.dispose(); }
  });

  it('cuts a rotated sunken pit out of the base sheet and shares its retaining walls with LOS', () => {
    const yaw = Math.PI / 4;
    const route: PreaimMapRoute = {
      ...PREAIM_ROUTES[0], carvedFloorOnly: false, roofRects: [], ramps: [], boxes: [],
      floorZones: [{ id: 'angled-pit', xRange: [-3, 3], zRange: [-1, 1], elevationY: -1, yawRad: yaw }],
    };
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      const inside = new THREE.Vector3(2, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const outside = new THREE.Vector3(2, 0, 0.95);
      for (const [p, expected] of [[inside, -1], [outside, 0]] as const) {
        expect(getFloorElevationAt(route, p.x, p.z)).toBe(expected);
        const ray = new THREE.Raycaster(new THREE.Vector3(p.x, 2, p.z), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObjects(scene.envMeshes)[0].point.y).toBeCloseTo(expected, 5);
      }
      const eye = new THREE.Vector3(0, -0.5, 0), normal = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      expect(hasLineOfSight(eye, eye.clone().addScaledVector(normal, 2), scene.coverBoxes)).toBe(false);
      expect(new THREE.Raycaster(eye, normal).intersectObjects(scene.envMeshes)[0].distance).toBeCloseTo(1, 5);
    } finally { scene.dispose(); }
  });

  it('matches compound portal, room, tier, truck and pillar silhouettes to their solid AABBs', () => {
    const origin = [0, 1, 0] as const;
    for (const axis of ['x', 'z'] as const) {
      const opts = { id: 'landmark', origin, axis };
      const through = (offset: number): readonly [Vec3Tuple, Vec3Tuple] => axis === 'z'
        ? [[offset, 2.5, -6], [offset, 2.5, 6]] as const : [[-6, 2.5, offset], [6, 2.5, offset]] as const;
      for (const build of [createArchwayPortalBoxes, createHollowTubeContainerBoxes]) {
        const parts = build(opts);
        const boxes = computeRouteCoverBoxes({ ...PREAIM_ROUTES[0], floorZones: [], roofRects: [], boxes: parts });
        expect(boxes).toHaveLength(3);
        expect(hasLineOfSight(...through(0), boxes)).toBe(true);
        expect(hasLineOfSight(...through(1.28), boxes)).toBe(false);
        expect(parts[2].center[1] - parts[2].size[1] / 2).toBeGreaterThanOrEqual(3.25);
        expect(parts[2].minimapRole).toBe('roof');
      }
      const room = createEnclosedRoomBoxes(opts);
      const scene = buildPreaimMapScene({ ...PREAIM_ROUTES[0], ...room }, DEFAULT_SETTINGS.scene);
      try {
        const roof = scene.group.getObjectByName(room.roofRects[0].id)!;
        expect(new THREE.Box3().setFromObject(roof).min.y).toBeCloseTo(4.2, 5);
        const end = axis === 'x' ? [6, 2, 0] as const : [0, 2, 6] as const;
        expect(hasLineOfSight([0, 2, 0], end, scene.coverBoxes)).toBe(true);
        const back = axis === 'x' ? [-6, 2, 0] as const : [0, 2, -6] as const;
        expect(hasLineOfSight([0, 2, 0], back, scene.coverBoxes)).toBe(false);
      } finally { scene.dispose(); }
    }
    const opts = { id: 'landmark', origin };
    const cover = (boxes: ReturnType<typeof createVehicleTruckBoxes>) =>
      computeRouteCoverBoxes({ ...PREAIM_ROUTES[0], floorZones: [], roofRects: [], boxes });
    const pyramid = cover(createSteppedPyramidBoxes(opts));
    expect(pyramid).toHaveLength(3);
    expect(hasLineOfSight([1.3, 1.5, -5], [1.3, 1.5, 5], pyramid)).toBe(false);
    expect(hasLineOfSight([1.3, 3, -5], [1.3, 3, 5], pyramid)).toBe(true);
    const truck = cover(createVehicleTruckBoxes(opts));
    expect(hasLineOfSight([-3, 2.5, 1], [3, 2.5, 1], truck)).toBe(true);
    expect(hasLineOfSight([-3, 2.3, 1], [3, 2.3, 1], truck)).toBe(false);
    expect(hasLineOfSight([-3, 3, -1.6], [3, 3, -1.6], truck)).toBe(false);
    const pillar = cover(createOctagonalPillarBoxes(opts));
    expect(hasLineOfSight([1.4, 0, 1.4], [1.4, 6, 1.4], pillar)).toBe(true);
    expect(hasLineOfSight([0, 0, 1.4], [0, 6, 1.4], pillar)).toBe(false);
  });

  it('reuses surface textures across scenes and relocalizes an oriented placard in place', () => {
    const paint = {
      fillRect: vi.fn(), strokeRect: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(),
      moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), fillText: vi.fn(),
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => paint }) });
    try {
      const route = { ...PREAIM_ROUTES[0], boxes: [{
        id: 'door', kind: 'wall', surface: 'brick', visualArchetype: 'blast_door',
        center: [0, 2, 0], size: [2, 4, 1], labelZh: '门', labelEn: 'Door',
        labelFacingYawRad: -Math.PI / 2,
      }] as const };
      const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene, { language: 'zh-CN' });
      const wall = scene.group.getObjectByName('door') as THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
      const texture = wall.material.map!;
      const disposed = vi.fn();
      texture.addEventListener('dispose', disposed);
      try {
        const placards = scene.group.getObjectByName('preaim-placards')!;
        const label = placards.children.find(child => child.userData.placardText === '门 · Door')!;
        expect(label.rotation.y).toBeCloseTo(-Math.PI / 2);
        expect(label.position.x).toBeLessThan(-1);
        scene.updateTeachingState({ language: 'en-US' });
        expect(label.userData.placardText).toBe('Door');
        expect(placards.userData.placardTexts.join(' ')).not.toMatch(CJK_REGEX);
        scene.updateSceneColors({ ...DEFAULT_SETTINGS.scene, floorColor: '#FFFFFF', wallColor: '#FFFFFF' });
        expect(wall.material.color.getHexString()).toBe(PREAIM_BIOMES[route.mapId].wallHex.slice(1).toLowerCase());
        expect(wall.material.bumpMap).toBeTruthy();
      } finally { scene.dispose(); }
      expect(disposed).not.toHaveBeenCalled();
      const next = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
      try {
        const other = next.group.getObjectByName('door') as typeof wall;
        expect(other.material.map).toBe(texture);
      } finally {
        texture.removeEventListener('dispose', disposed);
        next.dispose();
      }
    } finally { vi.unstubAllGlobals(); }
  });

  it('draws the live camera cone, caches the open portal footprint and conceals exam angles', () => {
    const floor = { save: vi.fn(), restore: vi.fn(), rotate: vi.fn(), translate: vi.fn(), scale: vi.fn(), fillRect: vi.fn(), strokeRect: vi.fn(), setLineDash: vi.fn() };
    const layer = { getContext: () => floor };
    const createElement = vi.fn(() => layer);
    vi.stubGlobal('document', { createElement });
    try {
      const route = {
        ...PREAIM_ROUTES[0], carvedFloorOnly: false, arenaBounds: { xMin: -10, xMax: 10, zMin: -16, zMax: 16, ceilingY: 6 },
        boxes: createArchwayPortalBoxes({ id: 'arch', origin: [0, 0, 0] }),
        ramps: [], floorZones: []
      };
      const paint = {
        setTransform: vi.fn(), fillRect: vi.fn(), clearRect: vi.fn(), drawImage: vi.fn(), beginPath: vi.fn(),
        moveTo: vi.fn(), arc: vi.fn(), closePath: vi.fn(), fill: vi.fn(), fillText: vi.fn()
      };
      const ctx = paint as unknown as CanvasRenderingContext2D;
      const state: LivePreaimHudState = {
        routeId: route.id, teachingMode: true,
        currentAngleIndex: 1, totalAngles: route.angles.length, clearedCount: 1, repsCompleted: 0,
        activeWaypointIndex: 0, isOverPeek: false, overPeekCount: 0, lastError: null,
        clearedAngleIds: [route.angles[0].id], playerYawRad: Math.PI / 2, playerX: 0, playerZ: 0
      };
      const props = { route, state, lang: 'en-US' as const, teachingMode: true, actualHfovDeg: 90 };
      drawPreaimMinimap(ctx, props);
      // Ground footprint and both uprights are present; the lintel never fills the doorway.
      expect(floor.fillRect).toHaveBeenCalledTimes(3);
      const [, , radius, start, end] = paint.arc.mock.calls[0];
      expect(radius).toBe(23);
      expect((start + end) / 2).toBeCloseTo(-Math.PI);
      expect(end - start).toBeCloseTo(Math.PI / 2);
      expect(paint.fillText.mock.calls.map(([text]) => text)).toContain('✓');
      expect(paint.fillText.mock.calls.flat().join(' ')).toContain(route.angles[1].calloutEn);
      expect(paint.fillText.mock.calls.flat().join(' ')).not.toMatch(CJK_REGEX);
      drawPreaimMinimap(ctx, { ...props, state: { ...state, playerX: 1, playerZ: -1 } });
      expect(createElement).toHaveBeenCalledTimes(1);
      const [x0, y0] = paint.moveTo.mock.calls[0], [x1, y1] = paint.moveTo.mock.calls[1];
      expect(x1).toBeGreaterThan(x0);
      expect(y1).toBeLessThan(y0);
      expect(x1 - x0).toBeCloseTo(y0 - y1);
      paint.fillText.mockClear();
      paint.arc.mockClear();
      drawPreaimMinimap(ctx, { ...props, teachingMode: false });
      expect(paint.fillText).not.toHaveBeenCalled();
      expect(paint.arc).toHaveBeenCalledTimes(3); // FOV cone and two-tone player dot
    } finally { vi.unstubAllGlobals(); }
  });

  it('strokes the outer Corrode A plant perimeter and leaves every shared minimap edge clear', () => {
    const route = getPreaimRouteById('corrode-a-attack');
    const zones = route.floorZones.filter(zone => zone.plantZone);
    const hasBorder = minimapPlantBorderAt(route);
    // Count the tiles sharing each half-metre edge independently of the renderer's clipping.
    const edges = new Map<string, number>();
    const count = (x: number, z: number) => {
      const key = x + ',' + z;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    };
    for (const { xRange: [left, right], zRange: [near, far] } of zones) {
      for (let x = left + 0.25; x < right; x += 0.5) { count(x, near); count(x, far); }
      for (let z = near + 0.25; z < far; z += 0.5) { count(left, z); count(right, z); }
    }
    expect([...edges.values()]).toContain(2);
    for (const [key, owners] of edges) {
      const [x, z] = key.split(',').map(Number);
      expect(hasBorder(x, z), 'plant edge at ' + key).toBe(owners === 1);
    }
  });

  it('keeps the Lotus C minimap perimeter and omits the stepped seam', () => {
    const hasBorder = minimapPlantBorderAt(getPreaimRouteById('lotus-c-defense'));
    expect(hasBorder(-11.5, 4.5)).toBe(true);
    for (let z = 2.75; z < 6.5; z += 0.25) expect(hasBorder(-7, z)).toBe(false);
  });

  it('renders a localized tactical minimap without exam spoilers', () => {
    const route = PREAIM_ROUTES[0];
    for (const teachingMode of [true, false]) {
      const html = renderToStaticMarkup(React.createElement(PreaimMinimap, {
        route, lang: 'en-US', teachingMode, actualHfovDeg: 103,
      }));
      expect(html).toContain('<canvas');
      expect(html).toContain('Tactical minimap');
      expect(html).not.toMatch(CJK_REGEX);
      if (!teachingMode) expect(html).not.toContain(route.angles[0].calloutEn);
    }
  });

  it.each(PREAIM_ROUTES)('builds and disposes the headless Three.js scene for $id', route => {
    const sceneHandle = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene, {
      teachingMode: true,
      activeWaypointIdx: 0,
      nextAngleId: route.angles[0].id,
    });

    expect(sceneHandle.coverBoxes).toHaveLength(computeRouteCoverBoxes(route).length);
    expect(sceneHandle.envMeshes.length).toBeGreaterThan(10);

    const teachingChild = sceneHandle.group.getObjectByName('preaim-teaching-guides');
    expect(teachingChild?.visible).toBe(true);

    // Switch to Exam mode via object overload
    sceneHandle.updateTeachingState({
      teachingMode: false,
      activeWaypointIdx: 1,
      nextAngleId: route.angles[1].id,
    });
    expect(teachingChild?.visible).toBe(false);

    // Re-enable Teaching mode via boolean overload
    sceneHandle.updateTeachingState(true, 2, route.angles[2].id);
    expect(teachingChild?.visible).toBe(true);

    sceneHandle.updateSceneColors({
      ...DEFAULT_SETTINGS.scene,
      wallColor: '#DCE3EA',
      floorColor: '#CBD5E1',
    });

    sceneHandle.dispose();
    expect(sceneHandle.envMeshes).toHaveLength(0);
  });

  it('renders PreaimRouteBar cleanly in both zh-CN and en-US with split H/V error and Over-Peek alert', () => {
    const zhHtml = renderToStaticMarkup(
      React.createElement(PreaimRouteBar, {
        lang: 'zh-CN',
        routeId: 'ascent-a-main',
        onSelectRoute: () => {},
        teachingMode: true,
        onToggleTeachingMode: () => {},
        currentAngleIndex: 3,
        lastError: { totalDeg: 1.26, horizDeg: 1.2, vertDeg: -0.4 },
        isOverPeek: true,
        overPeekCount: 2,
      }),
    );

    expect(zhHtml).toContain('亚海悬城');
    const ascent = getPreaimRouteById('ascent-a-main');
    expect(zhHtml).toContain(ascent.nameZh);
    expect(zhHtml).toContain('教学模式');
    expect(zhHtml).toContain('考核模式');
    expect(zhHtml).toContain('全点位清点');
    expect(zhHtml).toContain('实战随机布防');
    expect(zhHtml).toContain('4 / ' + ascent.angles.length);
    expect(zhHtml).toContain(ascent.angles[3].calloutEn);
    expect(zhHtml).toContain('H: +1.2°');
    expect(zhHtml).toContain('V: -0.4°');
    expect(zhHtml).toContain('拉身位过大 · 同时暴露 2 个架点');

    const enHtml = renderToStaticMarkup(
      React.createElement(PreaimRouteBar, {
        lang: 'en-US',
        routeId: 'bind-a-short',
        onSelectRoute: () => {},
        teachingMode: false,
        onToggleTeachingMode: () => {},
        currentAngleIndex: 2,
        lastError: { totalDeg: 2.5, horizDeg: -2.1, vertDeg: 1.3 },
        isOverPeek: true,
        overPeekCount: 3,
      }),
    );

    expect(enHtml).toContain('Bind');
    const bind = getPreaimRouteById('bind-a-short');
    expect(enHtml).toContain(bind.nameEn);
    expect(enHtml).toContain('Teaching');
    expect(enHtml).toContain('Exam');
    expect(enHtml).toContain('Full Clear');
    expect(enHtml).toContain('Random Hold');
    expect(enHtml).toContain('2 / ' + bind.angles.length);
    expect(enHtml).toContain('Exam Blind · Clear Remaining Angles');
    expect(enHtml).not.toContain(bind.angles[2].calloutEn);
    expect(enHtml).toContain('H: -2.1°');
    expect(enHtml).toContain('V: +1.3°');
    expect(enHtml).toContain('OVER-PEEK (3 ANGLES)');
    expect(CJK_REGEX.test(enHtml)).toBe(false);
  });
});

describe('Shared 3D site terrain', () => {
  it.each([
    ['ascent-a-main', 'ascent-a-retake', 'ascent_a', 'A Tree', [-21.61, -1.01, 6.76]],
    ['ascent-b-main', 'ascent-b-retake', 'ascent_b', 'B Boat House', [-20.94, -0.16, -2.27]],
    ['bind-a-short', 'bind-a-defense', 'bind_a', 'A Bath', [18.61, -0.02, 16.1]],
    ['bind-b-long', 'bind-b-defense', 'bind_b', 'B Window', [2.05, 1.94, 23.31]],
    ['haven-a-long', 'haven-a-defense', 'haven_a', 'A Sewer', [-28.49, -3.01, 12.79]],
    ['haven-c-long', 'haven-c-defense', 'haven_c', 'C Garage', [25.85, -1.02, 10.28]],
  ] as const)('%s and %s use the same carved terrain and anchors', (attackId, defenseId, siteId, callout, position) => {
    const attack = getPreaimRouteById(attackId);
    const defense = getPreaimRouteById(defenseId);
    expect([attack.side, defense.side]).toEqual(['attack', 'defense']);
    for (const route of [attack, defense]) {
      expect(route.siteId).toBe(siteId);
      expect(route.carvedFloorOnly).toBe(true);
      expect(route.hasOpenChasm).toBe(false);
      expect(route.baseFloorY).toBe(0);
      expect(route.anchorControlPoints).toContainEqual({ callout, position });
    }
    expect(attack.anchorControlPoints).toEqual(defense.anchorControlPoints);
    expect(attack.arenaBounds).toBe(defense.arenaBounds);
    expect(attack.floorZones).toBe(defense.floorZones);
    expect(attack.ramps).toBe(defense.ramps);
    expect(attack.boxes).toBe(defense.boxes);
  });

  it('resolves the Heaven slab above the walkable Hell floor at the same Ascent A coordinates', () => {
    const route = getPreaimRouteById('ascent-a-main');
    expect(getPreaimFloorSurface(route, -1, -16, 0)).toMatchObject({ elevationY: 0, layer: 0 });
    expect(getPreaimFloorSurface(route, -1, -16, 3)).toMatchObject({ elevationY: 3, layer: 1, slabThickness: 0.28 });
    const cover = computeRouteCoverBoxes(route);
    expect(hasLineOfSight([-1, 1.5, -16], [-1, 2.7, -16], cover)).toBe(true);
    expect(hasLineOfSight([-1, 2.7, -16], [-1, 3.1, -16], cover)).toBe(false);
  });

  it('blocks the same descending Lotus sightline in cover math and on the rendered floor', () => {
    const route = getPreaimRouteById('lotus-c-defense');
    const eye = getPlayerEyeAt(route, 1.0, 4.75, false, 0);
    const head = { x: 2.3, y: -1.0, z: 4.75 };
    expect(hasLineOfSight(eye, head, computeRouteCoverBoxes(route))).toBe(false);
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      const origin = new THREE.Vector3().copy(eye);
      const dir = new THREE.Vector3().copy(head).sub(origin);
      const far = dir.length();
      const ray = new THREE.Raycaster(origin, dir.normalize(), 0, far);
      expect(ray.intersectObjects(scene.envMeshes)[0]?.object.name).toBe('lotus-c-f0-134');
    } finally { scene.dispose(); }
  });

  it('keeps both Ascent slab tops on the same world grid at the half-metre seam', () => {
    const scene = buildPreaimMapScene(getPreaimRouteById('ascent-a-main'), DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      const ray = new THREE.Raycaster(new THREE.Vector3(-13.5, 4, -19.25), new THREE.Vector3(0, -1, 0));
      for (const id of ['ascent-a-f0-5', 'ascent-a-f0-10']) {
        const mesh = scene.group.getObjectByName(id) as THREE.Mesh;
        expect(mesh.geometry).toBeInstanceOf(THREE.BoxGeometry);
        const uv = ray.intersectObject(mesh)[0]?.uv;
        expect(uv?.x, id).toBeCloseTo(-13.5, 5);
        expect(uv?.y, id).toBeCloseTo(19.25, 5);
      }
    } finally { scene.dispose(); }
  });

  it.each([
    { id: 'corrode-a-attack', edgeX: 6, fromZ: -4.875, toZ: 5, outerX: 6.025, outerZ: -5.75 },
    { id: 'lotus-c-defense', edgeX: -7, fromZ: 2.75, toZ: 6.5, outerX: -11.475, outerZ: 4.5 },
  ] as const)('$id draws the outer plant perimeter and clears both sides of the shared edge', ({
    id, edgeX, fromZ, toZ, outerX, outerZ,
  }) => {
    const scene = buildPreaimMapScene(getPreaimRouteById(id), DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      const borders: THREE.Mesh[] = [];
      scene.group.traverse(mesh => {
        if (mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshBasicMaterial &&
          mesh.material.color.getHex() === 0xd5ece8) borders.push(mesh);
      });
      const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
      const hasBorder = (x: number, z: number) => {
        ray.ray.origin.set(x, 1, z);
        return ray.intersectObjects(borders, false).length > 0;
      };
      expect(hasBorder(outerX, outerZ)).toBe(true);
      for (let z = fromZ; z < toZ; z += 0.25) {
        expect(hasBorder(edgeX - 0.025, z) || hasBorder(edgeX + 0.025, z)).toBe(false);
      }
    } finally { scene.dispose(); }
  });

  it.each(PREAIM_ROUTES)('$id can reach every authored position from spawn and walk each tight slice', route => {
    const { walkTo, canReach } = walkablePathsFrom(route);
    const required = [...route.waypoints.map(w => w.position), ...route.overPeekProbes.map(p => p.wideFloorPos)];
    for (const angle of route.angles) {
      required.push(angle.safePos, angle.peekPos);
      const [x, y, z] = angle.safePos;
      expect(walkTo(x, z, y, angle.peekPos[0], angle.peekPos[2]), angle.id).toBeCloseTo(angle.peekPos[1], 4);
    }
    for (const pos of required) expect(canReach(pos), route.id + ' unreachable ' + pos).toBe(true);
  });

  it('walks from Lotus C spawn to every defense anchor through the stepped terrain', () => {
    const route = getPreaimRouteById('lotus-c-defense');
    const anchors = route.anchorControlPoints ?? [];
    expect(anchors.map(point => point.callout)).toEqual(['C Door', 'C Waterfall', 'C Link', 'C Mound', 'C Main']);
    const ledge: Vec3Tuple = [6.25, -0.75, -0.75];
    expect(walkablePathsFrom(route).canReach(ledge)).toBe(true);
    // The grounded BFS snaps to each floor. Walk the drop with gravity, then resume at the actual landing.
    const landing = walkPreaimPath(route, ledge, [[6.25, 3]]);
    expect(landing.y).toBe(-2);
    const basin = walkablePathsFrom(route, [landing.x, landing.y, landing.z]);
    for (const anchor of anchors) expect(basin.canReach(anchor.position), anchor.callout).toBe(true);
  });

  it('walks from Corrode B spawn past the eastern crates to the northern landing', () => {
    const route = getPreaimRouteById('corrode-b-defense');
    const passage: Vec3Tuple = [26.25, 1, -15.25];
    expect(walkablePathsFrom(route).canReach(passage)).toBe(true);
    expect(walkablePathsFrom(route, passage).canReach([17, 0, -24])).toBe(true);
  });

  it.each(classicRoutes)('$id keeps rendered floors, ramps and platforms out of every tight head sightline', route => {
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      for (const angle of route.angles) {
        const from = new THREE.Vector3(...angle.peekPos);
        from.y += PREAIM_PLAYER_EYE_HEIGHT;
        const head = getDefenderHeadPosition(angle);
        const direction = new THREE.Vector3(head.x, head.y, head.z).sub(from);
        ray.far = direction.length() - 0.01;
        ray.set(from, direction.normalize());
        expect(ray.intersectObjects(scene.envMeshes).map(hit => hit.object.name), angle.calloutEn).toEqual([]);
        const torso = new THREE.Vector3(...angle.position);
        torso.y += 1;
        expect(scene.coverBoxes.some(b => b.containsPoint(torso)), angle.calloutEn).toBe(false);
        if (angle.stance === 'head_glitch') {
          expect(hasLineOfSight(from, torso, scene.coverBoxes), angle.calloutEn).toBe(false);
        }
      }
    } finally { scene.dispose(); }
  });
});

function minimapPlantBorderAt(route: PreaimMapRoute) {
  const zones = route.floorZones.filter(zone => zone.plantZone);
  type Segment = [number, number, number, number];
  const strokes: Segment[] = [];
  let path: Segment[] = [];
  let x = 0, z = 0, centerX = 0, centerZ = 0;
  let projection: { scale: number; x0: number; z0: number } | undefined;
  const floor = {
    strokeStyle: '', fillStyle: '', save() {}, restore() {}, scale() {}, rotate() {},
    translate(tx: number, tz: number) { centerX = tx; centerZ = tz; },
    fillRect(_x: number, _z: number, width: number) {
      if (this.fillStyle !== '#437D78' || projection) return;
      const { xRange, zRange } = zones[0];
      const scale = width / (xRange[1] - xRange[0]);
      projection = { scale, x0: centerX - scale * (xRange[0] + xRange[1]) / 2,
        z0: centerZ - scale * (zRange[0] + zRange[1]) / 2 };
    },
    strokeRect() { expect(this.strokeStyle).not.toBe('#99F6E4'); },
    beginPath() { path = []; },
    moveTo(tx: number, tz: number) { x = tx; z = tz; },
    lineTo(tx: number, tz: number) { path.push([x, z, tx, tz]); x = tx; z = tz; },
    stroke() { if (this.strokeStyle === '#99F6E4') strokes.push(...path); },
  };
  const overlay = { setTransform() {}, fillRect() {}, drawImage() {}, beginPath() {},
    moveTo() {}, arc() {}, closePath() {}, fill() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => floor }) });
  try {
    drawPreaimMinimap(overlay as unknown as CanvasRenderingContext2D,
      { route, lang: 'zh-CN', teachingMode: false, actualHfovDeg: 90 });
  } finally { vi.unstubAllGlobals(); }
  expect(projection).toBeDefined();
  const { scale, x0, z0 } = projection!;
  return (x: number, z: number) => {
    const px = x0 + x * scale, pz = z0 + z * scale;
    return strokes.some(([ax, az, bx, bz]) =>
      px >= Math.min(ax, bx) - 1e-6 && px <= Math.max(ax, bx) + 1e-6 &&
      pz >= Math.min(az, bz) - 1e-6 && pz <= Math.max(az, bz) + 1e-6);
  };
}

/** Flood-fill with a player-sized disc. Sample edges too, so a thin wall or cliff can't join two cells. */
function walkablePathsFrom(
  route: PreaimMapRoute,
  [sx, sy, sz]: Vec3Tuple | PreaimMapRoute['playerSpawn'] = route.playerSpawn,
) {
  const boxes = [...computeRouteCoverBoxes(route), ...getPreaimVoidBarriers(route)];
  const { xMin, xMax, zMin, zMax } = route.arenaBounds;
  const step = 0.25;
  const cols = Math.ceil((xMax - xMin) / step);
  const rows = Math.ceil((zMax - zMin) / step);
  const cell = (x: number, z: number) => Math.round((z - zMin) / step) * cols + Math.round((x - xMin) / step);
  const offsets = [-cols - 1, -cols, -cols + 1, -1, 1, cols - 1, cols, cols + 1];
  const xAt = (k: number) => xMin + (k % cols) * step;
  const zAt = (k: number) => zMin + Math.floor(k / cols) * step;
  // Keep floor and footprint queries local while retaining authored surface order and layers.
  const geometryInTile = (tx: number, tz: number) => {
    const left = tx * 4, right = left + 4, near = tz * 4, far = near + 4;
    const intersects = (rect: { xRange: readonly number[]; zRange: readonly number[]; yawRad?: number }) =>
      rect.yawRad || (rect.xRange[0] <= right && rect.xRange[1] >= left && rect.zRange[0] <= far && rect.zRange[1] >= near);
    return {
      terrain: { ...route, floorZones: route.floorZones.filter(intersects), ramps: route.ramps.filter(intersects) },
      boxes: boxes.filter(b => b.min.x < right + PREAIM_PLAYER_RADIUS && b.max.x > left - PREAIM_PLAYER_RADIUS &&
        b.min.z < far + PREAIM_PLAYER_RADIUS && b.max.z > near - PREAIM_PLAYER_RADIUS),
    };
  };
  const tiles = new Map<string, ReturnType<typeof geometryInTile>>();
  const walkTo = (x: number, z: number, fromY: number, tx: number, tz: number): number | undefined => {
    const steps = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.125));
    let py = fromY;
    for (let i = 1; i <= steps; i++) {
      const sx = x + (tx - x) * i / steps, sz = z + (tz - z) * i / steps;
      if (sx < xMin + PREAIM_PLAYER_RADIUS || sx > xMax - PREAIM_PLAYER_RADIUS ||
        sz < zMin + PREAIM_PLAYER_RADIUS || sz > zMax - PREAIM_PLAYER_RADIUS) return;
      const tileX = Math.floor(sx / 4), tileZ = Math.floor(sz / 4), tileKey = tileX + ',' + tileZ;
      let tile = tiles.get(tileKey);
      if (!tile) { tile = geometryInTile(tileX, tileZ); tiles.set(tileKey, tile); }
      if (!hasWalkableFloorAt(tile.terrain, sx, sz)) return;
      const y = getFloorElevationAt(tile.terrain, sx, sz, py);
      if (y - py > PREAIM_STEP_UP_HEIGHT + 1e-4 || py - y > 2.2) return;
      if (tile.boxes.some(b => b.max.y > y + PREAIM_STEP_UP_HEIGHT && b.min.y < y + 1.72 &&
        coverFootprintDistance(b, sx, sz) < PREAIM_PLAYER_RADIUS)) return;
      py = y;
    }
    return py;
  };
  const start = cell(sx, sz);
  const startY = walkTo(sx, sz, sy, xAt(start), zAt(start));
  expect(startY, route.id + ' path start').toBeCloseTo(sy, 4);
  const queue = [{ k: start, y: startY! }];
  // Each horizontal cell can be reached on more than one floor.
  const reached = new Map<number, Map<number, number>>([[start, new Map([[Math.round(startY! * 2), startY!]])]]);
  for (let i = 0; i < queue.length; i++) {
    const { k, y } = queue[i];
    for (const offset of offsets) {
      const n = k + offset;
      if (n < 0 || n >= cols * rows || Math.abs(xAt(k) - xAt(n)) > step) continue;
      const nextY = walkTo(xAt(k), zAt(k), y, xAt(n), zAt(n));
      if (nextY === undefined) continue;
      let levels = reached.get(n);
      if (!levels) { levels = new Map(); reached.set(n, levels); }
      const level = Math.round(nextY * 2);
      if (!levels.has(level)) {
        levels.set(level, nextY);
        queue.push({ k: n, y: nextY });
      }
    }
  }
  const canReach = ([x, y, z]: Vec3Tuple) => {
    const k = cell(x, z);
    return [k, ...offsets.map(offset => k + offset)].some(n =>
      [...(reached.get(n)?.values() ?? [])].some(startHeight => {
        const endY = walkTo(xAt(n), zAt(n), startHeight, x, z);
        return endY !== undefined && Math.abs(endY - y) <= 1e-4;
      }));
  };
  return { walkTo, canReach };
}

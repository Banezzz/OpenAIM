import { coverFootprintDistance } from '../preaimTypes';
import { Raycaster, Vector3 } from 'three';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { DEFAULT_SETTINGS } from '../defaults';
import { assertAuthenticRouteInvariants } from './preaimInvariants';
import { describe, expect, it } from 'vitest';
import {
  computeRouteCoverBoxes,
  evaluateOverPeekExposure,
  formatPack3RouteSideLabel,
  formatPack3StanceLabel,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPlayerEyeAt,
  MAP_META_PACK_3,
  ROUTES_PACK_3,
  segmentIntersectsAabb,
  type AabbBox,
  type Vec3Tuple,
} from '../preaimPack3';

const CJK_REGEX = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const HAS_HAN_REGEX = /[\u4E00-\u9FFF]/;

function pointInsideExpandedBox(
  pt: { x: number; y: number; z: number },
  box: AabbBox,
  pad: number,
): boolean {
  return (
    coverFootprintDistance(box, pt.x, pt.z) < pad &&
    pt.x > box.min.x - pad &&
    pt.x < box.max.x + pad &&
    pt.y > box.min.y - pad &&
    pt.y < box.max.y + pad &&
    pt.z > box.min.z - pad &&
    pt.z < box.max.z + pad
  );
}

function horizDistToBox(x: number, z: number, box: AabbBox): number {
  return Math.max(0, coverFootprintDistance(box, x, z));
}

describe('Shard 3 (Fracture, Pearl, Lotus) Map Pack Registry & Bilingual Metadata', () => {
  it('exports 3 maps x (1 attack + 1 defense) = 6 tactical routes and 36 sequential angles', () => {
    expect(MAP_META_PACK_3).toHaveLength(3);
    expect(MAP_META_PACK_3.map((m) => m.id)).toEqual(['fracture', 'pearl', 'lotus']);
    expect(ROUTES_PACK_3).toHaveLength(6);

    for (const map of MAP_META_PACK_3) {
      const mapRoutes = ROUTES_PACK_3.filter((r) => r.mapId === map.id);
      expect(mapRoutes).toHaveLength(2);
      expect(mapRoutes.map((r) => r.id)).toEqual([...map.routeIds]);

      const sides = new Set(mapRoutes.map((r) => r.side));
      expect(sides).toEqual(new Set(['attack', 'defense']));

      for (const route of mapRoutes) {
        expect(route.angles).toHaveLength(6);
        expect(route.angles.map((a) => a.order)).toEqual([1, 2, 3, 4, 5, 6]);
        expect(route.waypoints.length).toBeGreaterThanOrEqual(3);
        expect(route.waypoints.every((wp, i) => wp.index === i)).toBe(true);
        expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('enforces complete zh-CN / en-US bilingual copy with zero CJK characters in any *En field', () => {
    for (const side of ['attack', 'defense'] as const) {
      expect(HAS_HAN_REGEX.test(formatPack3RouteSideLabel(side, 'zh-CN'))).toBe(true);
      expect(CJK_REGEX.test(formatPack3RouteSideLabel(side, 'en-US'))).toBe(false);
    }

    for (const stance of ['standing', 'crouch', 'head_glitch'] as const) {
      expect(HAS_HAN_REGEX.test(formatPack3StanceLabel(stance, 'zh-CN'))).toBe(true);
      expect(CJK_REGEX.test(formatPack3StanceLabel(stance, 'en-US'))).toBe(false);
    }

    for (const map of MAP_META_PACK_3) {
      expect(HAS_HAN_REGEX.test(map.nameZh)).toBe(true);
      expect(HAS_HAN_REGEX.test(map.regionZh)).toBe(true);
      expect(map.nameEn.trim().length).toBeGreaterThan(2);
      expect(CJK_REGEX.test(map.nameEn)).toBe(false);
      expect(CJK_REGEX.test(map.regionEn)).toBe(false);
    }

    for (const route of ROUTES_PACK_3) {
      expect(HAS_HAN_REGEX.test(route.nameZh)).toBe(true);
      expect(HAS_HAN_REGEX.test(route.calloutZh)).toBe(true);
      expect(HAS_HAN_REGEX.test(route.summaryZh)).toBe(true);

      for (const enField of [route.nameEn, route.calloutEn, route.summaryEn]) {
        expect(enField.trim().length).toBeGreaterThan(2);
        expect(CJK_REGEX.test(enField), `CJK found in route English field: ${enField}`).toBe(false);
      }

      for (const wp of route.waypoints) {
        expect(HAS_HAN_REGEX.test(wp.nameZh)).toBe(true);
        expect(wp.nameEn.trim().length).toBeGreaterThan(2);
        expect(CJK_REGEX.test(wp.nameEn)).toBe(false);
      }

      for (const box of route.boxes) {
        if (box.labelZh) expect(HAS_HAN_REGEX.test(box.labelZh)).toBe(true);
        if (box.labelEn) expect(CJK_REGEX.test(box.labelEn)).toBe(false);
      }

      for (const zone of route.floorZones) {
        if (zone.labelZh) expect(HAS_HAN_REGEX.test(zone.labelZh)).toBe(true);
        if (zone.labelEn) expect(CJK_REGEX.test(zone.labelEn)).toBe(false);
      }

      for (const ramp of route.ramps) {
        if (ramp.labelZh) expect(HAS_HAN_REGEX.test(ramp.labelZh)).toBe(true);
        if (ramp.labelEn) expect(CJK_REGEX.test(ramp.labelEn)).toBe(false);
      }

      for (const angle of route.angles) {
        expect(HAS_HAN_REGEX.test(angle.nameZh)).toBe(true);
        expect(HAS_HAN_REGEX.test(angle.calloutZh)).toBe(true);
        expect(HAS_HAN_REGEX.test(angle.tipZh)).toBe(true);

        for (const enField of [angle.nameEn, angle.calloutEn, angle.tipEn]) {
          expect(enField.trim().length).toBeGreaterThan(1);
          expect(CJK_REGEX.test(enField), `CJK found in angle English field: ${enField}`).toBe(
            false,
          );
        }
      }

      for (const probe of route.overPeekProbes) {
        expect(HAS_HAN_REGEX.test(probe.descriptionZh)).toBe(true);
        expect(CJK_REGEX.test(probe.descriptionEn)).toBe(false);
      }
    }
  });

  it('features multi-tier vertical topology (ramps, elevated rafters/mounds, sunken pits) and all 3 stances on every route', () => {
    for (const route of ROUTES_PACK_3) {
      expect(route.floorZones.length).toBeGreaterThanOrEqual(1);
      expect(route.ramps.length).toBeGreaterThanOrEqual(1);

      const routeStances = new Set(route.angles.map((a) => a.stance));
      expect(
        routeStances,
        `Route ${route.id} should feature standing, crouch, and head_glitch angles`,
      ).toEqual(new Set(['standing', 'crouch', 'head_glitch']));

      const hasElevatedOrSunken = route.angles.some((a) => Math.abs(a.position[1]) >= 0.6);
      expect(hasElevatedOrSunken, `Route ${route.id} should include vertical elevation angles`).toBe(
        true,
      );
    }
  });
});

describe('Shard 3 Pure Kay-Kajiya Slab Sightline & Over-Peek Geometric Proofs', () => {
  it('validates Kay-Kajiya 3D slab segment-vs-AABB intersection edge cases', () => {
    const box: AabbBox = {
      min: { x: -1.5, y: 0, z: -8 },
      max: { x: 1.5, y: 2.2, z: -7 },
    };
    expect(segmentIntersectsAabb([0, 1.58, 0], [0, 1.56, -14], box)).toBe(true);
    expect(segmentIntersectsAabb([0, 2.5, 0], [0, 2.5, -14], box)).toBe(false);
    expect(segmentIntersectsAabb([0, 1.2, 0], [0, 1.2, -6.5], box)).toBe(false);
    expect(segmentIntersectsAabb([-4, 1.1, -3], [4, 1.1, -3], box)).toBe(false);
    expect(segmentIntersectsAabb([-4, 1.1, -7.5], [4, 1.1, -7.5], box)).toBe(true);
  });

  it.each(ROUTES_PACK_3)('$id satisfies the scene, head cover and tight-slice contract', route => {
    assertAuthenticRouteInvariants(route, 0.43);
    expect(route.environment).toBe('open_sky');
    const boxes = computeRouteCoverBoxes(route);
    for (const angle of route.angles) {
      const safeEye = getPlayerEyeAt(route, angle.safePos[0], angle.safePos[2]);
      expect(evaluateOverPeekExposure(safeEye, route.angles.slice(angle.order - 1), boxes).count,
        angle.id + ' safe exposure').toBe(0);
      const [x, y, z] = angle.position;
      const boxUnderFeet = route.boxes.some(b => b.kind === 'platform' &&
        Math.abs(b.center[0] - x) <= b.size[0] / 2 && Math.abs(b.center[2] - z) <= b.size[2] / 2 &&
        Math.abs(b.center[1] + b.size[1] / 2 - y) < 0.001);
      if (!boxUnderFeet) expect(y, angle.id).toBeCloseTo(getFloorElevationAt(route, x, z), 4);
      expect(x).toBeGreaterThan(route.arenaBounds.xMin + 0.3);
      expect(x).toBeLessThan(route.arenaBounds.xMax - 0.3);
      expect(z).toBeGreaterThan(route.arenaBounds.zMin + 0.3);
      expect(z).toBeLessThan(route.arenaBounds.zMax - 0.3);
      const torso = { x, y: y + (angle.stance === 'crouch' ? 0.6 : 1), z };
      expect(boxes.some(box => pointInsideExpandedBox(torso, box, 0.15)), angle.id).toBe(false);
      const v = route.waypoints[angle.waypointIndex].peekVector;
      expect(Math.hypot(v[0], v[2])).toBeCloseTo(1);
      if (angle.stance === 'head_glitch') {
        const eye = getPlayerEyeAt(route, angle.peekPos[0], angle.peekPos[2]);
        const halfWalls = route.boxes.filter(b => b.kind === 'head_glitch' && b.size[1] === 1.4);
        const shields = computeRouteCoverBoxes({ ...route, boxes: halfWalls });
        expect(shields.some(b => segmentIntersectsAabb(eye, torso, b)), angle.id).toBe(true);
      }
    }
  });

  it.each(ROUTES_PACK_3)('$id can be walked from spawn through every slice and wide swing', route => {
    const boxes = computeRouteCoverBoxes(route);
    // Measure both sides of the aisle since a tight peek hugs one wall.
    const lateralReach = (x: number, z: number, nx: number, nz: number) => {
      let previous = getFloorElevationAt(route, x, z);
      for (let step = 1; step <= 36; step++) {
        const px = x + nx * step / 20;
        const pz = z + nz * step / 20;
        const floor = getFloorElevationAt(route, px, pz);
        if (Math.abs(previous - floor) > 0.36 || boxes.some(b => b.max.y > floor + 0.36 &&
          b.min.y < floor + 1.72 && horizDistToBox(px, pz, b) === 0)) return (step - 1) / 20;
        previous = floor;
      }
      return 1.8;
    };
    const walk = (from: readonly number[], to: readonly number[]) => {
      const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
      const steps = Math.max(1, Math.ceil(length / 0.05));
      let previous = from[1];
      for (let i = 0; i <= steps; i++) {
        const x = from[0] + (to[0] - from[0]) * i / steps;
        const z = from[2] + (to[2] - from[2]) * i / steps;
        const floor = getFloorElevationAt(route, x, z);
        expect(Math.abs(floor - previous), 'floor transition at ' + [x, z]).toBeLessThan(0.055);
        const clear = boxes.every(box => box.max.y <= floor + 0.36 || box.min.y >= floor + 1.72 ||
          horizDistToBox(x, z, box) >= 0.43);
        expect(clear, 'player clearance at ' + [x, z]).toBe(true);
        if (length > 0 && i % 4 === 0) {
          const nx = (to[2] - from[2]) / length;
          const nz = (from[0] - to[0]) / length;
          const width = lateralReach(x, z, nx, nz) + lateralReach(x, z, -nx, -nz);
          expect(width, 'aisle width at ' + [x, z]).toBeGreaterThanOrEqual(1.8);
        }
        previous = floor;
      }
      expect(previous).toBeCloseTo(to[1], 4);
    };
    let from: readonly number[] = route.playerSpawn;
    for (const angle of route.angles) {
      walk(from, route.waypoints[angle.waypointIndex].position);
      walk(route.waypoints[angle.waypointIndex].position, angle.safePos);
      walk(angle.safePos, angle.peekPos);
      from = angle.peekPos;
    }
    for (const probe of route.overPeekProbes) {
      const angle = route.angles[probe.unclearedStartIndex];
      const [dx, , dz] = route.waypoints[angle.waypointIndex].peekVector;
      const x = probe.wideFloorPos[0] - angle.peekPos[0];
      const z = probe.wideFloorPos[2] - angle.peekPos[2];
      expect(dx * x + dz * z).toBeGreaterThan(0);
      expect(dx * z - dz * x).toBeCloseTo(0);
      walk(angle.peekPos, probe.wideFloorPos);
    }
  });

  it.each(ROUTES_PACK_3)('$id exposes the called head through the rendered terrain', route => {
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      const meshes = [...scene.envMeshes, ...(route.roofRects ?? []).map(r => scene.group.getObjectByName(r.id)!)];
      const ray = new Raycaster();
      const visible = (from: Vec3Tuple, angle: typeof route.angles[number]) => {
        const eye = new Vector3(from[0], getPlayerEyeAt(route, from[0], from[2]).y, from[2]);
        const head = getDefenderHeadPosition(angle);
        const direction = new Vector3(head.x, head.y, head.z).sub(eye);
        ray.far = direction.length() - 0.01;
        ray.set(eye, direction.normalize());
        return ray.intersectObjects(meshes, false).length === 0;
      };
      for (const angle of route.angles) {
        expect(visible(angle.peekPos, angle), angle.id).toBe(true);
      }
      for (const probe of route.overPeekProbes) {
        expect(route.angles.slice(probe.unclearedStartIndex).filter(a =>
          visible(probe.wideFloorPos, a)).length, probe.id).toBeGreaterThanOrEqual(2);
      }
    } finally {
      scene.dispose();
    }
  });
});

describe('Landmark orientation from the approach', () => {
  const [fractureA, fractureB, pearlB, pearlA, lotusA, lotusC] = ROUTES_PACK_3;

  it('puts A Hall on the right and bridges the reactor upper floor to Ropes on the left', () => {
    const hall = fractureA.roofRects!.find(r => r.id === 'hall-roof')!;
    expect(hall.xRange[0]).toBeGreaterThan(0);
    expect(fractureA.playerSpawn[0]).toBeGreaterThan(hall.xRange[0]);
    expect(fractureA.playerSpawn[0]).toBeLessThan(hall.xRange[1]);
    expect(fractureA.boxes.some(b => b.visualArchetype === 'blast_door' && b.accentHex === '#EA580C')).toBe(true);
    const ropes = fractureA.boxes.find(b => b.id === 'ropes-deck')!;
    expect(ropes.center[0] + ropes.size[0] / 2).toBeLessThan(0);
    const deck = fractureA.boxes.find(b => b.id === 'reactor-mezzanine')!;
    expect(deck.kind).toBe('platform');
    expect(deck.center[1] + deck.size[1] / 2).toBeCloseTo(2.45);
    expect(deck.center[1] - deck.size[1] / 2).toBeGreaterThanOrEqual(2.25);
    expect(getFloorElevationAt(fractureA, deck.center[0], deck.center[2])).toBe(0);
  });

  it('places the two levels of Tower opposite B Main stairs', () => {
    const deck = fractureB.boxes.find(b => b.id === 'tower-balcony')!;
    const [x, y, z] = deck.center;
    expect(x).toBeGreaterThan(0);
    expect(y + deck.size[1] / 2).toBeCloseTo(1.55);
    expect(y - deck.size[1] / 2 - getFloorElevationAt(fractureB, x, z)).toBeGreaterThanOrEqual(2.25);
    expect(fractureB.ramps.find(r => r.id === 'main-stairs')!.xRange[1]).toBeLessThan(0);
  });

  it('leaves the eight-meter B Ramp open between Screen and Tower', () => {
    const ramp = pearlB.ramps.find(r => r.id === 'b-ramp')!;
    expect(ramp.xRange[1] - ramp.xRange[0]).toBe(8);
    expect([ramp.yAtMax, ramp.yAtMin]).toEqual([1.1, 0]);
    const screen = pearlB.boxes.find(b => b.id === 'b-screen')!;
    expect(screen.size[0]).toBe(4.6);
    expect(screen.center[0] + screen.size[0] / 2).toBeLessThan(0);
    const tower = pearlB.floorZones.find(f => f.id === 'b-tower')!;
    expect(tower.xRange[0]).toBeGreaterThan(0);
    expect(tower.elevationY).toBe(2.55);
    expect(computeRouteCoverBoxes(pearlB).some(b => b.max.x > ramp.xRange[0] && b.min.x < ramp.xRange[1] &&
      b.max.z > ramp.zRange[0] && b.min.z < ramp.zRange[1])).toBe(false);
  });

  it('splits Pearl A at the kiosk between the left pit and right Art steps', () => {
    const pit = pearlA.floorZones.find(f => f.id === 'dugout')!;
    const art = pearlA.floorZones.find(f => f.id === 'art-landing')!;
    expect(pit.xRange[1]).toBeLessThan(0);
    expect(pit.elevationY).toBe(-0.8);
    expect(art.xRange[0]).toBeGreaterThan(0);
    expect(art.elevationY).toBe(0.6);
    expect(pearlA.boxes.find(b => b.id === 'kiosk')!.center[0]).toBe(0);
  });

  it('opens Lotus A Main onto a central open-sided Hut and a high left Drop', () => {
    const left = lotusA.boxes.find(b => b.id === 'main-portal-left')!;
    const right = lotusA.boxes.find(b => b.id === 'main-portal-right')!;
    expect(right.center[0] - right.size[0] / 2 - left.center[0] - left.size[0] / 2).toBeCloseTo(7.5);
    const hut = lotusA.roofRects!.find(r => r.id === 'hut-roof')!;
    expect(hut.xRange[0]).toBeLessThan(0);
    expect(hut.xRange[1]).toBeGreaterThan(0);
    expect(lotusA.boxes.filter(b => b.id.startsWith('hut-pier-'))).toHaveLength(4);
    const drop = lotusA.floorZones.find(f => f.id === 'a-drop-door')!;
    expect(drop.xRange[1]).toBeLessThan(0);
    expect(drop.elevationY).toBe(2.25);
  });

  it('keeps C Mound behind the choke and Hall above the right gallery', () => {
    const mound = lotusC.floorZones.find(f => f.id === 'mound')!;
    expect(mound.zRange[1]).toBeLessThan(-21);
    expect(mound.elevationY).toBe(0.75);
    const rock = lotusC.boxes.find(b => b.id === 'mound-rock')!;
    expect(rock.center[2]).toBeCloseTo(-24.6);
    const hall = lotusC.floorZones.find(f => f.id === 'hall-gallery')!;
    expect(hall.xRange[0]).toBeGreaterThan(0);
    expect(hall.elevationY).toBe(1.35);
    expect(lotusC.floorZones.find(f => f.id === 'water-strip')?.surfaceHex).toBe('#1E4E5F');
  });
});

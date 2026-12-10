import { getPreaimFloorSurface, hasWalkableFloorAt } from '../preaimTypes';
import { Raycaster, Vector3 } from 'three';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { DEFAULT_SETTINGS } from '../defaults';
import { assertAuthenticRouteInvariants, walkPreaimPath } from './preaimInvariants';
import { describe, expect, it } from 'vitest';
import {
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
        expect(route.angles.length).toBeGreaterThanOrEqual(10);
        expect(route.angles.length).toBeLessThanOrEqual(16);
        expect(route.angles.map((a) => a.order)).toEqual(route.angles.map((_, i) => i + 1));
        expect(route.waypoints).toHaveLength(route.angles.length);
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

  it.each(ROUTES_PACK_3)('$id satisfies the scene, head cover and tight-slice contract', route => {
    expect(route.carvedFloorOnly).toBe(true);
    expect(route.baseFloorY).toBe(0);
    expect(route.hasOpenChasm).toBe(false);
    expect(route.environment).toBe('open_sky');
    assertAuthenticRouteInvariants(route, 0.43);
  });
});

describe('Shard 3 sightlines', () => {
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

  it.each(ROUTES_PACK_3)('$id exposes the called head through the rendered terrain', route => {
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      const meshes = [...scene.envMeshes, ...(route.roofRects ?? []).map(r => scene.group.getObjectByName(r.id)!)];
      const ray = new Raycaster();
      const visible = (from: Vec3Tuple, angle: typeof route.angles[number]) => {
        const eye = new Vector3(from[0], getPlayerEyeAt(route, from[0], from[2], false, from[1]).y, from[2]);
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

describe('Shard 3 surveyed architecture', () => {
  const [fractureA, fractureB, pearlB, pearlA, lotusA, lotusC] = ROUTES_PACK_3;

  it.each([
    { route: fractureA, siteId: 'fracture_a', callout: 'A Hall', position: [30.5, 0.5, 15.25] },
    { route: fractureB, siteId: 'fracture_b', callout: 'B Tower', position: [9.5, 2.5, 3.75] },
    { route: pearlB, siteId: 'pearl_b', callout: 'B Hall', position: [-16, 0, -15] },
    { route: pearlA, siteId: 'pearl_a', callout: 'A Dugout', position: [2, -1, -7] },
    { route: lotusA, siteId: 'lotus_a', callout: 'A Hut', position: [-2, 0, -6] },
    { route: lotusC, siteId: 'lotus_c', callout: 'C Waterfall', position: [23, -2, 0] },
  ])('$route.id retains its site and callout anchors', ({ route, siteId, callout, position }) => {
    expect(route.siteId).toBe(siteId);
    expect(route.anchorControlPoints).toHaveLength(5);
    expect(route.anchorControlPoints).toContainEqual({ callout, position });
  });

  it.each([
    { route: fractureA, x: -2, z: -7, lower: 0, upper: 3.5 },
    { route: fractureB, x: -9, z: 19.25, lower: -6.5, upper: -2 },
    { route: pearlB, x: 7.25, z: -10, lower: 0, upper: 4.5 },
  ])('$route.id has a walkable underpass beneath its upper slab', ({ route, x, z, lower, upper }) => {
    expect(getPreaimFloorSurface(route, x, z, lower)).toMatchObject({ layer: 0, elevationY: lower });
    expect(getPreaimFloorSurface(route, x, z, upper)).toMatchObject({
      layer: 1, elevationY: upper, slabThickness: 0.28,
    });
  });

  it('follows the surveyed Pearl B ramp up to the upper hall', () => {
    const profile = [
      [-23.5, 2.5], [-22.25, 2.75], [-20.5, 3], [-19.25, 3.25], [-17.5, 3.5],
      [-15.25, 3.75], [-14.25, 4], [-13.25, 4.25], [-12.25, 4.5],
    ];
    let previous = 2.5;
    for (let z = -23.5; z <= -12.25; z += 0.125) {
      const y = getFloorElevationAt(pearlB, 7.25, z, previous);
      expect(y - previous, 'ramp rise at z=' + z).toBeGreaterThanOrEqual(0);
      expect(y - previous, 'ramp rise at z=' + z).toBeLessThanOrEqual(0.25);
      previous = y;
    }
    for (const [z, y] of profile) {
      expect(getFloorElevationAt(pearlB, 7.25, z, y), 'ramp at z=' + z).toBe(y);
    }
    expect(walkPreaimPath(pearlB, [7.25, 2.5, -23.5], [[7.25, -12.25]]).y).toBeCloseTo(4.5);
  });

  it('places the sunken Pearl A Dugout below the plant floor', () => {
    expect(getFloorElevationAt(pearlA, 1.25, -9.25, -1)).toBe(-1);
    expect(getPreaimFloorSurface(pearlA, -8, -12)).toMatchObject({ elevationY: 0, plantZone: true });
  });

  it.each([
    { route: lotusA, corridor: [-17.25, 12.25, 0], plant: [-3, -12, 0], gap: [-12, -7] },
    { route: lotusC, corridor: [12.75, -19.25, 0], plant: [-10, 5, -1], gap: [12, -5] },
  ])('$route.id carves approach corridors and marks the plant floor', ({ route, corridor, plant, gap }) => {
    const approach = getPreaimFloorSurface(route, corridor[0], corridor[1]);
    expect(approach).toMatchObject({
      elevationY: corridor[2], layer: 0,
    });
    expect(approach).not.toHaveProperty('plantZone', true);
    expect(getPreaimFloorSurface(route, plant[0], plant[1])).toMatchObject({
      elevationY: plant[2], plantZone: true,
    });
    expect(hasWalkableFloorAt(route, gap[0], gap[1])).toBe(false);
  });
});

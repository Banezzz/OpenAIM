import { describe, expect, it } from 'vitest';
import { Box3, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { DEFAULT_SETTINGS } from '../defaults';
import { getPreaimFloorSurface, getPreaimRouteById, hasWalkableFloorAt, PREAIM_BIOMES } from '../preaimMaps';
import {
  formatPreaimSideLabel,
  getTargetHeadPosition,
  MAP_META_PACK_4,
  PREAIM_PACK4_PLAYER_EYE_HEIGHT,
  ROUTES_PACK_4,
  segmentIntersectsAabb,
  type AabbBox,
  type PreaimShardRoute,
} from '../preaimPack4';
import { assertAuthenticRouteInvariants, walkPreaimPath } from './preaimInvariants';

const CJK_REGEX = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const HAN_REGEX = /[\u4e00-\u9fff]/;

describe('Pre-Aim Pack 4 (Sunset, Abyss, Corrode — Attack + Defense Routes)', () => {
  it('registers Sunset, Abyss, and Corrode with both attack and defense routes', () => {
    expect(MAP_META_PACK_4.map((m) => m.id)).toEqual(['sunset', 'abyss', 'corrode']);
    expect(ROUTES_PACK_4).toHaveLength(6);

    expect(ROUTES_PACK_4.map((r) => r.id)).toEqual([
      'sunset-b-attack',
      'sunset-a-defense',
      'abyss-a-attack',
      'abyss-b-defense',
      'corrode-a-attack',
      'corrode-b-defense',
    ]);

    for (const mapMeta of MAP_META_PACK_4) {
      expect(mapMeta.routeIds).toHaveLength(2);
      const mapRoutes = ROUTES_PACK_4.filter((r) => r.mapId === mapMeta.id);
      expect(mapRoutes.map((r) => r.id)).toEqual([...mapMeta.routeIds]);
      const sides = new Set(mapRoutes.map((r) => r.side));
      expect(sides).toEqual(new Set(['attack', 'defense']));
    }

    expect(formatPreaimSideLabel('attack', 'en-US')).toBe('Attack Entry');
    expect(formatPreaimSideLabel('defense', 'en-US')).toBe('Defense & Retake');
    expect(formatPreaimSideLabel('attack', 'zh-CN')).toBe('进攻清点');
    expect(formatPreaimSideLabel('defense', 'zh-CN')).toBe('防守回防');
  });

  it('enforces bilingual completeness and zero CJK characters in every *En field', () => {
    for (const meta of MAP_META_PACK_4) {
      expect(meta.nameZh).toMatch(HAN_REGEX);
      expect(meta.regionZh).toMatch(HAN_REGEX);
      expect(meta.nameEn.length).toBeGreaterThan(0);
      expect(meta.regionEn.length).toBeGreaterThan(0);
      expect(meta.nameEn).not.toMatch(CJK_REGEX);
      expect(meta.regionEn).not.toMatch(CJK_REGEX);
    }

    for (const route of ROUTES_PACK_4) {
      for (const zh of [route.nameZh, route.calloutZh, route.summaryZh]) {
        expect(zh).toMatch(HAN_REGEX);
      }
      for (const en of [route.nameEn, route.calloutEn, route.summaryEn]) {
        expect(en.length).toBeGreaterThan(0);
        expect(en).not.toMatch(CJK_REGEX);
      }

      for (const zf of route.floorZones) {
        if (zf.labelZh !== undefined || zf.labelEn !== undefined) {
          expect(zf.labelZh).toMatch(HAN_REGEX);
          expect(zf.labelEn ?? '').not.toMatch(CJK_REGEX);
        }
      }

      for (const ramp of route.ramps) {
        if (ramp.labelZh !== undefined || ramp.labelEn !== undefined) {
          expect(ramp.labelZh).toMatch(HAN_REGEX);
          expect(ramp.labelEn ?? '').not.toMatch(CJK_REGEX);
        }
      }

      for (const box of route.boxes) {
        if (box.labelZh !== undefined || box.labelEn !== undefined) {
          expect(box.labelZh).toMatch(HAN_REGEX);
          expect((box.labelEn ?? '').length).toBeGreaterThan(0);
          expect(box.labelEn ?? '').not.toMatch(CJK_REGEX);
        }
      }

      for (const wp of route.waypoints) {
        expect(wp.nameZh).toMatch(HAN_REGEX);
        expect(wp.nameEn.length).toBeGreaterThan(0);
        expect(wp.nameEn).not.toMatch(CJK_REGEX);
      }

      for (const angle of route.angles) {
        for (const zh of [angle.nameZh, angle.calloutZh, angle.tipZh]) {
          expect(zh).toMatch(HAN_REGEX);
        }
        for (const en of [angle.nameEn, angle.calloutEn, angle.tipEn]) {
          expect(en.length).toBeGreaterThan(0);
          expect(en).not.toMatch(CJK_REGEX);
        }
      }

      for (const probe of route.overPeekProbes) {
        expect(probe.descriptionZh).toMatch(HAN_REGEX);
        expect(probe.descriptionEn.length).toBeGreaterThan(0);
        expect(probe.descriptionEn).not.toMatch(CJK_REGEX);
      }
    }
  });

  describe.each(ROUTES_PACK_4.map((r) => [r.id, r] as const))(
    'route %s geometric, topological & sightline invariants',
    (_routeId, route: PreaimShardRoute) => {
      it('matches the interactive scene, floor model and shared route invariants', () => {
        expect(getPreaimRouteById(route.id)).toBe(route);
        assertAuthenticRouteInvariants(route, 0.43);
      });

      it('keeps the head visible through the rendered scene at each peek', () => {
        const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
        try {
          scene.group.updateMatrixWorld(true);
          for (const angle of route.angles) {
            const eye = new Vector3(...angle.peekPos);
            eye.y += PREAIM_PACK4_PLAYER_EYE_HEIGHT;
            const target = new Vector3().copy(getTargetHeadPosition(angle));
            const direction = target.clone().sub(eye);
            const ray = new Raycaster(eye, direction.clone().normalize(), 0.001, direction.length() - 0.001);
            const hits = ray.intersectObjects(scene.envMeshes, false);
            expect(hits.length, angle.id + ' rendered geometry before target').toBe(0);
          }
        } finally {
          scene.dispose();
        }
      });

      it('uses the carved site with six anchored slices and no perimeter walls', () => {
        expect(route.carvedFloorOnly).toBe(true);
        expect(route.baseFloorY).toBe(0);
        expect(route.siteId).toBe(route.id.split('-').slice(0, 2).join('_'));
        expect(route.hasOpenChasm).toBe(route.mapId === 'abyss');
        expect(route.anchorControlPoints).toHaveLength(5);
        expect(route.boxes.filter(box => box.id.includes('-bound-'))).toHaveLength(0);
        expect(route.angles.length).toBeGreaterThanOrEqual(10);
        expect(route.angles.length).toBeLessThanOrEqual(16);
        expect(route.waypoints).toHaveLength(route.angles.length);
        expect(route.overPeekProbes).toHaveLength(2);
        route.angles.forEach((angle, index) => {
          const wp = route.waypoints[index];
          expect(angle.waypointIndex).toBe(index);
          expect(wp.index).toBe(index);
          expect(wp.position).toEqual(angle.safePos);
          expect(Math.hypot(...wp.peekVector)).toBeCloseTo(1, 3);
        });
      });
    },
  );

  it('covers edge cases in segmentIntersectsAabb (axis-parallel rays and misses)', () => {
    const unitBox: AabbBox = {
      min: { x: -1, y: 0, z: -1 },
      max: { x: 1, y: 2, z: 1 },
    };
    expect(segmentIntersectsAabb([0, 1, 3], [0, 1, -3], unitBox)).toBe(true);
    expect(segmentIntersectsAabb([2, 1, 3], [2, 1, -3], unitBox)).toBe(false);
    expect(segmentIntersectsAabb([-3, 3, 0], [3, 3, 0], unitBox)).toBe(false);
    expect(segmentIntersectsAabb([0, -2, 0], [0, 4, 0], unitBox)).toBe(true);
  });
});

describe('Abyss bridge and cliff geometry', () => {
  it.each([
    { id: 'abyss-a-attack', x: 14, z: -1.37, cliffX: 15.25 },
    { id: 'abyss-b-defense', x: -13.25, z: 3.25, cliffX: -14.25 },
  ] as const)('renders a suspended slab and sunlit mist beyond the edge on $id', ({ id, x, z, cliffX }) => {
    const route = getPreaimRouteById(id);
    const slab = getPreaimFloorSurface(route, x, z);
    expect(slab).toMatchObject({ slabThickness: 0.30 });
    expect(hasWalkableFloorAt(route, cliffX, z)).toBe(false);
    expect(route.environment).toBe('open_sky');
    expect(PREAIM_BIOMES[route.mapId]).toMatchObject({
      environment: 'open_sky', skyHex: '#DCE6F2', fogHex: '#DCE6F2',
    });
    expect(PREAIM_BIOMES[route.mapId].sunIntensity).toBeGreaterThan(1);
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      const deck = scene.group.getObjectByName(slab!.id)!;
      const bounds = new Box3().setFromObject(deck);
      expect(bounds.max.y - bounds.min.y).toBeCloseTo(0.30);
      const mist = scene.group.getObjectByName('chasm-mist');
      expect(mist).toBeInstanceOf(Mesh);
      expect((mist as Mesh<never, MeshBasicMaterial>).material.color.getHexString()).toBe('c6d7e8');
      expect(mist!.position.y).toBeLessThan(bounds.min.y);
    } finally {
      scene.dispose();
    }
  });
});

describe('Corrode terraces', () => {
  it.each(['corrode-a-attack', 'corrode-b-defense'] as const)('%s has seven consecutive quarter-metre tiers', id => {
    const route = getPreaimRouteById(id);
    const first = id === 'corrode-a-attack' ? -0.5 : 0;
    const heights = [...new Set(route.floorZones.map(zone => zone.elevationY))].sort((a, b) => a - b);
    expect(heights).toEqual(Array.from({ length: 7 }, (_, index) => first + 0.25 * index));
  });

  it('starts the A attack on approach ground outside the plant area', () => {
    const route = getPreaimRouteById('corrode-a-attack');
    const [x, y, z] = route.playerSpawn;
    const surface = getPreaimFloorSurface(route, x, z, y);
    expect(surface).toMatchObject({ elevationY: 0 });
    expect(surface).not.toHaveProperty('plantZone', true);
  });

  it('walks from defender spawn up the staircase to the B Tower deck', () => {
    const route = getPreaimRouteById('corrode-b-defense');
    const tower = route.anchorControlPoints!.find(anchor => anchor.callout === 'B Tower')!;
    const [x, y, z] = tower.position;
    const landed = walkPreaimPath(route, route.playerSpawn, [
      [-20, -24], [-16, -22.25], [-8, -22.25], [x, z],
    ]);
    expect(landed.y).toBeCloseTo(y);
    expect(y).toBe(1.5);
  });
});

import { describe, expect, it } from 'vitest';
import { Raycaster, Vector3 } from 'three';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { DEFAULT_SETTINGS } from '../defaults';
import { assertAuthenticRouteInvariants } from './preaimInvariants';
import { getFloorElevationAt, getPreaimFloorSurface, getPreaimRouteById } from '../preaimMaps';
import {
  computeShardRouteCoverBoxes,
  evaluateOverPeekExposure,
  formatPreaimSideLabel,
  getShardFloorElevationAt,
  getTargetHeadPosition,
  hasLineOfSight,
  isSolidCoverBox,
  MAP_META_PACK_4,
  PREAIM_PACK4_BOT_CROUCH_HEAD_OFFSET,
  PREAIM_PACK4_BOT_STANDING_HEAD_OFFSET,
  PREAIM_PACK4_PLAYER_EYE_HEIGHT,
  ROUTES_PACK_4,
  segmentIntersectsAabb,
  type AabbBox,
  type PreaimShardRoute,
  type Vec3Tuple,
} from '../preaimPack4';

const CJK_REGEX = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const HAN_REGEX = /[\u4e00-\u9fff]/;

/**
 * Independent Kay-Kajiya 3D slab-method line segment vs AABB intersection verifier
 * used to mathematically prove sightline & over-peek invariants without trusting module internals.
 */
function verifySlabSegmentHitsAabb(
  p0: readonly [number, number, number],
  p1: readonly [number, number, number],
  box: AabbBox,
  eps = 1e-4,
): boolean {
  let tMin = eps;
  let tMax = 1 - eps;

  const axes: ReadonlyArray<{
    origin: number;
    delta: number;
    minBound: number;
    maxBound: number;
  }> = [
    { origin: p0[0], delta: p1[0] - p0[0], minBound: box.min.x, maxBound: box.max.x },
    { origin: p0[1], delta: p1[1] - p0[1], minBound: box.min.y, maxBound: box.max.y },
    { origin: p0[2], delta: p1[2] - p0[2], minBound: box.min.z, maxBound: box.max.z },
  ];

  for (const { origin, delta, minBound, maxBound } of axes) {
    if (Math.abs(delta) < 1e-9) {
      if (origin < minBound || origin > maxBound) return false;
    } else {
      let t1 = (minBound - origin) / delta;
      let t2 = (maxBound - origin) / delta;
      if (t1 > t2) {
        const swap = t1;
        t1 = t2;
        t2 = swap;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }

  return tMax >= tMin;
}

function independentCoverBoxes(route: typeof ROUTES_PACK_4[number]): AabbBox[] {
  return route.boxes
    .filter((b) => (typeof b.solidCover === 'boolean' ? b.solidCover : b.kind !== 'trim' && b.kind !== 'railing'))
    .map((b) => ({
      min: {
        x: b.center[0] - b.size[0] * 0.5,
        y: b.center[1] - b.size[1] * 0.5,
        z: b.center[2] - b.size[2] * 0.5,
      },
      max: {
        x: b.center[0] + b.size[0] * 0.5,
        y: b.center[1] + b.size[1] * 0.5,
        z: b.center[2] + b.size[2] * 0.5,
      },
    })).concat(route.floorZones.filter(zone => zone.walkable !== false && zone.elevationY > route.baseFloorY + 0.01)
      .map(zone => ({
        min: { x: zone.xRange[0], y: route.baseFloorY, z: zone.zRange[0] },
        max: { x: zone.xRange[1], y: zone.elevationY, z: zone.zRange[1] },
      })));
}

function pointInsideExpandedAabb(
  pt: readonly [number, number, number],
  box: AabbBox,
  margin = 0,
): boolean {
  return (
    pt[0] >= box.min.x - margin &&
    pt[0] <= box.max.x + margin &&
    pt[1] >= box.min.y - margin &&
    pt[1] <= box.max.y + margin &&
    pt[2] >= box.min.z - margin &&
    pt[2] <= box.max.z + margin
  );
}

function playerBodyCollidesWithSolidBox(floorPos: Vec3Tuple, coverBoxes: readonly AabbBox[]): boolean {
  const radius = 0.38;
  const minY = floorPos[1] + 0.08;
  const maxY = floorPos[1] + 1.72;
  for (const box of coverBoxes) {
    if (maxY <= box.min.y || minY >= box.max.y) continue;
    const clampedX = Math.max(box.min.x, Math.min(floorPos[0], box.max.x));
    const clampedZ = Math.max(box.min.z, Math.min(floorPos[2], box.max.z));
    const distSq = (floorPos[0] - clampedX) ** 2 + (floorPos[2] - clampedZ) ** 2;
    if (distSq < radius * radius) {
      return true;
    }
  }
  return false;
}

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

      it('connects spawn, stage and peek positions across walkable ground', () => {
        const boxes = independentCoverBoxes(route);
        const points: Vec3Tuple[] = [
          [route.playerSpawn[0], route.playerSpawn[1], route.playerSpawn[2]],
          ...route.angles.flatMap(a => [a.safePos, a.peekPos]),
        ];
        for (const [i, end] of points.entries()) {
          const start = points[Math.max(i - 1, 0)];
          const steps = Math.max(1, Math.ceil(Math.hypot(end[0] - start[0], end[2] - start[2]) / 0.1));
          let previousY = start[1];
          for (let j = 0; j <= steps; j++) {
            const x = start[0] + (end[0] - start[0]) * j / steps;
            const z = start[2] + (end[2] - start[2]) * j / steps;
            const surface = getPreaimFloorSurface(route, x, z);
            const y = getFloorElevationAt(route, x, z);
            expect(surface && 'walkable' in surface && surface.walkable === false).toBeFalsy();
            expect(Math.abs(y - previousY)).toBeLessThan(0.09);
            const obstacles = boxes.filter(b => b.max.y > y + 0.08 && b.min.y < y + 1.72);
            const clearance = Math.min(...obstacles.map(b => Math.hypot(
              Math.max(0, b.min.x - x, x - b.max.x), Math.max(0, b.min.z - z, z - b.max.z))));
            expect(clearance, route.id + ' path at ' + [x, z]).toBeGreaterThanOrEqual(0.43);
            previousY = y;
          }
        }
      });

      it('has authentic 3D greybox topology, 3-4 sequential waypoints, and 6 mixed-stance angles', () => {
        expect(route.floorZones.length).toBeGreaterThanOrEqual(1);
        expect(route.ramps.length).toBeGreaterThanOrEqual(1);
        expect(route.boxes.some((b) => b.headLineTrim === true)).toBe(true);
        expect(route.boxes.filter((b) => Boolean(b.labelZh && b.labelEn)).length).toBeGreaterThanOrEqual(4);

        expect(route.waypoints.length).toBeGreaterThanOrEqual(3);
        expect(route.waypoints.length).toBeLessThanOrEqual(5);
        route.waypoints.forEach((wp, idx) => {
          expect(wp.index).toBe(idx);
          expect(wp.radius).toBeGreaterThan(0.5);
          expect(wp.peekVector[1]).toBe(0);
          expect(Math.hypot(wp.peekVector[0], wp.peekVector[2])).toBeCloseTo(1, 5);
        });

        expect(route.angles).toHaveLength(6);
        expect(route.angles.map((a) => a.order)).toEqual([1, 2, 3, 4, 5, 6]);

        const stances = new Set(route.angles.map((a) => a.stance));
        expect(stances.has('standing')).toBe(true);
        expect(stances.has('crouch')).toBe(true);
        expect(stances.has('head_glitch')).toBe(true);
        expect(route.angles.some((a) => Math.abs(a.position[1] - route.baseFloorY) > 0.35)).toBe(
          true,
        );

        let prevWpIdx = 0;
        for (const angle of route.angles) {
          expect(angle.waypointIndex).toBeGreaterThanOrEqual(prevWpIdx);
          expect(angle.waypointIndex).toBeLessThan(route.waypoints.length);
          prevWpIdx = angle.waypointIndex;
        }

        // Globally unique IDs inside route
        const seenIds = new Set<string>();
        for (const item of [
          ...route.floorZones,
          ...route.ramps,
          ...route.boxes,
          ...route.waypoints,
          ...route.angles,
          ...route.overPeekProbes,
        ]) {
          expect(seenIds.has(item.id)).toBe(false);
          seenIds.add(item.id);
        }
      });

      it('places player floor positions cleanly on walkable surfaces and target heads outside all solid cover', () => {
        const coverBoxes = independentCoverBoxes(route);
        expect(computeShardRouteCoverBoxes(route)).toEqual(coverBoxes);

        const { xMin, xMax, zMin, zMax, ceilingY } = route.arenaBounds;
        const playerPositions: Vec3Tuple[] = [
          [route.playerSpawn[0], route.playerSpawn[1], route.playerSpawn[2]],
          ...route.waypoints.map((w) => w.position),
          ...route.angles.map((a) => a.safePos),
          ...route.angles.map((a) => a.peekPos),
          ...route.overPeekProbes.map((p) => p.wideFloorPos),
        ];

        for (const pos of playerPositions) {
          expect(pos[0]).toBeGreaterThan(xMin + 0.42);
          expect(pos[0]).toBeLessThan(xMax - 0.42);
          expect(pos[2]).toBeGreaterThan(zMin + 0.42);
          expect(pos[2]).toBeLessThan(zMax - 0.42);
          expect(pos[1]).toBeCloseTo(getShardFloorElevationAt(route, pos[0], pos[2]), 5);
          expect(playerBodyCollidesWithSolidBox(pos, coverBoxes)).toBe(false);
        }

        const platformBoxes = route.boxes.filter((b) => b.kind === 'platform' && isSolidCoverBox(b));

        for (const angle of route.angles) {
          const [tx, ty, tz] = angle.position;
          expect(tx).toBeGreaterThan(xMin + 0.35);
          expect(tx).toBeLessThan(xMax - 0.35);
          expect(tz).toBeGreaterThan(zMin + 0.35);
          expect(tz).toBeLessThan(zMax - 0.35);

          // Target feet must rest either on a walkable floorZone/baseFloor or atop a platform deck
          const matchingPlatform = platformBoxes.find((p) => {
            const hx = p.size[0] * 0.5;
            const hz = p.size[2] * 0.5;
            const topY = p.center[1] + p.size[1] * 0.5;
            return (
              tx >= p.center[0] - hx &&
              tx <= p.center[0] + hx &&
              tz >= p.center[2] - hz &&
              tz <= p.center[2] + hz &&
              Math.abs(ty - topY) < 1e-4
            );
          });
          if (!matchingPlatform) {
            expect(ty).toBeCloseTo(getShardFloorElevationAt(route, tx, tz), 5);
          }

          const headOffset =
            angle.stance === 'crouch'
              ? PREAIM_PACK4_BOT_CROUCH_HEAD_OFFSET
              : PREAIM_PACK4_BOT_STANDING_HEAD_OFFSET;
          const headTuple: readonly [number, number, number] = [tx, ty + headOffset, tz];
          const helperHead = getTargetHeadPosition(angle);
          expect([helperHead.x, helperHead.y, helperHead.z]).toEqual([...headTuple]);
          expect(headTuple[1]).toBeLessThan(ceilingY - 0.3);

          // Zero target head positions embedded inside any solid coverBox (with 6cm head radius clearance)
          for (const box of coverBoxes) {
            expect(pointInsideExpandedAabb(headTuple, box, 0.06)).toBe(false);
            expect(pointInsideExpandedAabb([tx, ty + 1, tz], box)).toBe(false);
          }
        }
      });

      it('proves safePos occlusion, peekPos clear LOS, 1.40m head-glitch torso shielding, and 1v1 slice isolation', () => {
        const coverBoxes = independentCoverBoxes(route);

        route.angles.forEach((angle, angleIdx) => {
          const headOffset =
            angle.stance === 'crouch'
              ? PREAIM_PACK4_BOT_CROUCH_HEAD_OFFSET
              : PREAIM_PACK4_BOT_STANDING_HEAD_OFFSET;
          const headPos: readonly [number, number, number] = [
            angle.position[0],
            angle.position[1] + headOffset,
            angle.position[2],
          ];
          const safeEye: readonly [number, number, number] = [
            angle.safePos[0],
            angle.safePos[1] + PREAIM_PACK4_PLAYER_EYE_HEIGHT,
            angle.safePos[2],
          ];
          const peekEye: readonly [number, number, number] = [
            angle.peekPos[0],
            angle.peekPos[1] + PREAIM_PACK4_PLAYER_EYE_HEIGHT,
            angle.peekPos[2],
          ];

          // 1. At safePos, line-of-sight to target head MUST be occluded by >= 1 solid box
          const blockedAtSafe = coverBoxes.some((box) => verifySlabSegmentHitsAabb(safeEye, headPos, box));
          expect(blockedAtSafe, `${angle.id} must be occluded at safePos`).toBe(true);
          expect(hasLineOfSight(safeEye, headPos, coverBoxes)).toBe(false);

          // 2. At peekPos, line-of-sight to target head MUST be 100% clear/unobstructed
          const blockedAtPeek = coverBoxes.some((box) => verifySlabSegmentHitsAabb(peekEye, headPos, box));
          expect(blockedAtPeek, `${angle.id} must have clear LOS at peekPos`).toBe(false);
          expect(hasLineOfSight(peekEye, headPos, coverBoxes)).toBe(true);

          // 3. For head_glitch angles, torso center (+0.95m) MUST be shielded by solid cover at peekPos
          if (angle.stance === 'head_glitch') {
            const torsoPos: readonly [number, number, number] = [
              angle.position[0],
              angle.position[1] + 0.95,
              angle.position[2],
            ];
            const torsoShielded = coverBoxes.some((box) =>
              verifySlabSegmentHitsAabb(peekEye, torsoPos, box),
            );
            const waistHigh = independentCoverBoxes({
              ...route,
              boxes: route.boxes.filter(b => b.kind === 'head_glitch' && Math.abs(b.size[1] - 1.4) < 1e-6),
              floorZones: [],
            });
            expect(waistHigh.some(b => verifySlabSegmentHitsAabb(peekEye, [headPos[0], angle.position[1] + 1, headPos[2]], b)),
              angle.id + ' uses 1.40m cover').toBe(true);
            expect(torsoShielded, `${angle.id} torso must be shielded behind head_glitch cover`).toBe(
              true,
            );
          }

          // 4. Tight-slice 1v1 discipline: peeking angle[i] at peekPos must NOT over-peek uncleared angles [i+1..5]
          const remainingAngles = route.angles.slice(angleIdx);
          const sliceEval = evaluateOverPeekExposure(peekEye, remainingAngles, coverBoxes);
          expect(sliceEval.exposedAngleIds).toEqual([angle.id]);
          expect(sliceEval.count).toBe(1);
          expect(sliceEval.isOverPeek).toBe(false);
        });
      });

      it('proves at least 2 valid overPeekProbes simultaneously expose >= 2 uncleared angles', () => {
        const coverBoxes = independentCoverBoxes(route);
        expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(2);

        for (const probe of route.overPeekProbes) {
          expect(probe.unclearedStartIndex).toBeGreaterThanOrEqual(0);
          expect(probe.unclearedStartIndex).toBeLessThan(route.angles.length - 1);

          const wideEye: readonly [number, number, number] = [
            probe.wideFloorPos[0],
            probe.wideFloorPos[1] + PREAIM_PACK4_PLAYER_EYE_HEIGHT,
            probe.wideFloorPos[2],
          ];
          const unclearedAngles = route.angles.slice(probe.unclearedStartIndex);

          // Independent slab count
          let independentExposedCount = 0;
          for (const angle of unclearedAngles) {
            const headOffset =
              angle.stance === 'crouch'
                ? PREAIM_PACK4_BOT_CROUCH_HEAD_OFFSET
                : PREAIM_PACK4_BOT_STANDING_HEAD_OFFSET;
            const headPos: readonly [number, number, number] = [
              angle.position[0],
              angle.position[1] + headOffset,
              angle.position[2],
            ];
            const occluded = coverBoxes.some((box) => verifySlabSegmentHitsAabb(wideEye, headPos, box));
            if (!occluded) {
              independentExposedCount++;
            }
          }

          expect(independentExposedCount).toBeGreaterThanOrEqual(2);

          const evalResult = evaluateOverPeekExposure(wideEye, unclearedAngles, coverBoxes);
          expect(evalResult.count).toBe(independentExposedCount);
          expect(evalResult.count).toBeGreaterThanOrEqual(2);
          expect(evalResult.isOverPeek).toBe(true);
        }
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

describe('Pack 4 site landmarks in site-facing coordinates', () => {
  const [sunsetB, sunsetA, abyssA, abyssB, corrodeA, corrodeB] = ROUTES_PACK_4;

  it('places Market right of the central Monument and Boba below the rear of the deck', () => {
    const market = sunsetB.floorZones.find(z => z.id === 'market-landing')!;
    const patio = sunsetB.floorZones.find(z => z.id === 'boba-patio')!;
    expect(market.xRange[0]).toBeGreaterThan(0);
    expect(market.elevationY).toBe(0.95);
    expect(sunsetB.boxes.find(b => b.id === 'monument-pillar')).toMatchObject({
      center: [0, 2.95, -17.1], size: [3, 4.8, 3], visualArchetype: 'stepped_monument',
    });
    expect(getFloorElevationAt(sunsetB, 0, -17.1)).toBe(0.55);
    expect(patio.zRange[1]).toBeLessThan(-21);
    expect(patio.elevationY).toBe(0);
    expect(sunsetB.boxes.find(b => b.id === 'outer-parapet')!.center[0]).toBeLessThan(0);
  });

  it('places A Main and Elbow opposite Alley and its raised rear perch', () => {
    for (const label of ['A Main Choke', 'Deep Elbow']) {
      expect(sunsetA.angles.find(a => a.calloutEn === label)!.position[0]).toBeGreaterThan(0);
    }
    expect(getFloorElevationAt(sunsetA, -7, -17)).toBe(0.45);
    expect(getFloorElevationAt(sunsetA, -5.6, -22.9)).toBe(2.15);
  });

  it.each([abyssA, abyssB])('builds a non-walkable outer chasm on the right of $id', route => {
    expect(route.environment).toBe('cavern');
    expect(getPreaimFloorSurface(route, 8, -18)).toMatchObject({
      elevationY: -6.5, walkable: false, surfaceHex: '#090D16',
    });
    expect(getFloorElevationAt(route, 8, -18)).toBe(-6.5);
  });

  it('connects the suspended two-metre A Bridge at both ends opposite Tower', () => {
    expect(abyssA.floorZones.find(z => z.id === 'bridge-deck')).toMatchObject({
      xRange: [4.6, 6.6], zRange: [-22, -13.2], elevationY: 0, walkable: true,
    });
    expect(abyssA.boxes.find(b => b.id === 'bridge-girder')?.visualArchetype).toBe('catwalk_deck');
    for (const z of [-14, -21.4]) {
      for (let x = 2.9; x <= 5.6; x += 0.15) {
        expect(getPreaimFloorSurface(abyssA, x, z)).toMatchObject({ elevationY: 0, walkable: true });
      }
    }
    expect(getFloorElevationAt(abyssA, 3.8, -18)).toBe(-6.5);
    expect(getFloorElevationAt(abyssA, -6, -16)).toBe(2.45);
  });

  it('keeps B Danger above the drop, the Low Platform on the left and Nest deep', () => {
    expect(getPreaimFloorSurface(abyssB, 4.5, -18)).toMatchObject({ elevationY: 0, walkable: true });
    expect(getPreaimFloorSurface(abyssB, -6, -18)).toMatchObject({ elevationY: -0.6, walkable: true });
    const nest = abyssB.floorZones.find(z => z.id === 'nest')!;
    expect(nest.zRange[1]).toBeLessThan(-21);
    expect(nest.elevationY).toBe(1.85);
  });

  it('anchors the faceted salt silo centrally and cantilevers the boom over the right gantry', () => {
    const solidSilo = corrodeA.boxes.filter(b => b.visualArchetype === 'octagonal_column' && isSolidCoverBox(b));
    expect(solidSilo.length).toBeGreaterThanOrEqual(3);
    for (const part of solidSilo) {
      expect(part.center[0]).toBe(0);
      expect(part.surface).toBe('salt_crust');
      expect(part.accentHex).toBe('#F1F5F9');
    }
    expect(getPreaimFloorSurface(corrodeA, 0, -20)).toMatchObject({ surfaceHex: '#334E5C' });
    expect(getFloorElevationAt(corrodeA, 4.7, -21.4)).toBe(2.45);
    const boom = corrodeA.boxes.find(b => b.id === 'crane-boom')!;
    expect(boom.center[1]).toBe(4.9);
    expect(boom).toMatchObject({ solidCover: false, minimapRole: 'roof' });
  });

  it('faces the left brick kiln, central slag mound and right tower from CT', () => {
    const kiln = corrodeB.boxes.find(b => b.id === 'kiln-furnace')!;
    expect(kiln.center[0]).toBeLessThan(0);
    expect(kiln).toMatchObject({ surface: 'brick', visualArchetype: 'kiln_furnace' });
    expect(getFloorElevationAt(corrodeB, 0, -17.4)).toBe(0.45);
    expect(getFloorElevationAt(corrodeB, 4.45, -20.3)).toBe(2.2);
    expect(corrodeB.boxes.find(b => b.id === 'pipe-bridge')).toMatchObject({
      solidCover: false, minimapRole: 'roof',
    });
  });
});

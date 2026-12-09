import { Box3, Ray, Raycaster, Vector3 } from 'three';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { DEFAULT_SETTINGS } from '../defaults';
import { assertAuthenticRouteInvariants } from './preaimInvariants';
import { describe, expect, it } from 'vitest';
import {
  computeRouteCoverBoxes,
  evaluateOverPeekExposure,
  formatPreaimSideLabel,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPlayerEyeAt,
  hasLineOfSight,
  MAP_META_PACK_2,
  SPLIT_A_ATTACK_ROUTE, SPLIT_B_DEFENSE_ROUTE, ICEBOX_A_ATTACK_ROUTE,
  ICEBOX_B_DEFENSE_ROUTE, BREEZE_A_ATTACK_ROUTE, BREEZE_B_DEFENSE_ROUTE,
  PREAIM_BOT_CROUCH_HEAD_OFFSET,
  PREAIM_BOT_STANDING_HEAD_OFFSET,
  PREAIM_PLAYER_EYE_HEIGHT,
  ROUTES_PACK_2,
  segmentIntersectsAabb,
  type AabbBox,
  type AabbLike,
} from '../preaimPack2';

const CJK_REGEX = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const HAS_HAN_REGEX = /[\u4E00-\u9FFF]/;

/**
 * Independent pure Kay-Kajiya slab-method segment-vs-AABB oracle in the test suite
 * to cross-verify `segmentIntersectsAabb` and `hasLineOfSight` mathematically.
 */
function oracleSegmentHitsBox(
  p0: { x: number; y: number; z: number },
  p1: { x: number; y: number; z: number },
  box: AabbLike,
  eps = 1e-4,
): boolean {
  let tMin = eps;
  let tMax = 1 - eps;
  const axes = ['x', 'y', 'z'] as const;

  for (const axis of axes) {
    const origin = p0[axis];
    const delta = p1[axis] - origin;
    const minB = box.min[axis];
    const maxB = box.max[axis];

    if (Math.abs(delta) < 1e-9) {
      if (origin < minB || origin > maxB) return false;
    } else {
      let t1 = (minB - origin) / delta;
      let t2 = (maxB - origin) / delta;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return tMax >= tMin;
}

function pointInsideExpandedBox(
  pt: { x: number; y: number; z: number },
  box: AabbBox,
  pad: number,
): boolean {
  return (
    pt.x > box.min.x - pad &&
    pt.x < box.max.x + pad &&
    pt.y > box.min.y - pad &&
    pt.y < box.max.y + pad &&
    pt.z > box.min.z - pad &&
    pt.z < box.max.z + pad
  );
}

function horizDistToBox(x: number, y: number, z: number, box: AabbBox): number {
  if (box.max.y <= y + 0.36 || box.min.y >= y + 1.72) return Infinity;
  const cx = Math.max(box.min.x, Math.min(box.max.x, x));
  const cz = Math.max(box.min.z, Math.min(box.max.z, z));
  return Math.hypot(x - cx, z - cz);
}

describe('Pre-Aim Tactical Sandbox Shard 2 (Split, Icebox, Breeze)', () => {
  it('ships 3 official maps x (1 Attack + 1 Defense) with 6 or 7 sequential angles per route', () => {
    expect(MAP_META_PACK_2).toHaveLength(3);
    expect(MAP_META_PACK_2.map((m) => m.id)).toEqual(['split', 'icebox', 'breeze']);
    expect(ROUTES_PACK_2).toHaveLength(6);
    expect(ROUTES_PACK_2.map((r) => r.id)).toEqual([
      'split-a-attack',
      'split-b-defense',
      'icebox-a-attack',
      'icebox-b-defense',
      'breeze-a-attack',
      'breeze-b-defense',
    ]);

    for (const mapMeta of MAP_META_PACK_2) {
      const mapRoutes = ROUTES_PACK_2.filter((r) => r.mapId === mapMeta.id);
      expect(mapRoutes).toHaveLength(2);
      expect(mapRoutes.map((r) => r.id)).toEqual([...mapMeta.routeIds]);
      expect(new Set(mapRoutes.map((r) => r.side))).toEqual(new Set(['attack', 'defense']));
    }

    for (const route of ROUTES_PACK_2) {
      expect(route.angles.length).toBeGreaterThanOrEqual(6);
      expect(route.angles.length).toBeLessThanOrEqual(7);
      expect(route.angles.map(a => a.order)).toEqual(route.angles.map((_, i) => i + 1));
      expect(route.waypoints.length).toBeGreaterThanOrEqual(3);
      expect(route.waypoints.length).toBeLessThanOrEqual(5);
      expect(route.floorZones.length).toBeGreaterThanOrEqual(1);
      expect(route.ramps.length).toBeGreaterThanOrEqual(1);
      expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(2);

      // Every route uses a genuine mix of tactical stances including head_glitch & crouch
      const routeStances = new Set(route.angles.map((a) => a.stance));
      expect(routeStances.has('standing')).toBe(true);
      expect(routeStances.has('crouch')).toBe(true);
      expect(routeStances.has('head_glitch')).toBe(true);
    }
  });

  it('enforces complete zh-CN / en-US bilingual strings with zero CJK characters in any *En field', () => {
    for (const side of ['attack', 'defense'] as const) {
      expect(HAS_HAN_REGEX.test(formatPreaimSideLabel(side, 'zh-CN'))).toBe(true);
      expect(CJK_REGEX.test(formatPreaimSideLabel(side, 'en-US'))).toBe(false);
    }

    for (const map of MAP_META_PACK_2) {
      expect(HAS_HAN_REGEX.test(map.nameZh)).toBe(true);
      expect(HAS_HAN_REGEX.test(map.regionZh)).toBe(true);
      expect(map.nameEn.trim().length).toBeGreaterThan(2);
      expect(map.regionEn.trim().length).toBeGreaterThan(2);
      expect(CJK_REGEX.test(map.nameEn)).toBe(false);
      expect(CJK_REGEX.test(map.regionEn)).toBe(false);
    }

    for (const route of ROUTES_PACK_2) {
      for (const zhField of [route.nameZh, route.calloutZh, route.summaryZh]) {
        expect(HAS_HAN_REGEX.test(zhField), `Missing Chinese Han in ${route.id}`).toBe(true);
      }
      for (const enField of [route.nameEn, route.calloutEn, route.summaryEn]) {
        expect(enField.trim().length).toBeGreaterThan(2);
        expect(CJK_REGEX.test(enField), `Unexpected CJK in ${route.id}: ${enField}`).toBe(false);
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
        for (const zhField of [angle.nameZh, angle.calloutZh, angle.tipZh]) {
          expect(HAS_HAN_REGEX.test(zhField), `Missing Chinese Han in ${angle.id}`).toBe(true);
        }
        for (const enField of [angle.nameEn, angle.calloutEn, angle.tipEn]) {
          expect(enField.trim().length).toBeGreaterThan(1);
          expect(CJK_REGEX.test(enField), `Unexpected CJK in ${angle.id}: ${enField}`).toBe(false);
        }
      }

      for (const probe of route.overPeekProbes) {
        expect(HAS_HAN_REGEX.test(probe.descriptionZh)).toBe(true);
        expect(probe.descriptionEn.trim().length).toBeGreaterThan(5);
        expect(CJK_REGEX.test(probe.descriptionEn)).toBe(false);
      }
    }
  });

  it('verifies slab segment-vs-AABB edge cases accurately', () => {
    const box: AabbBox = {
      min: { x: -1.5, y: 0, z: -8 },
      max: { x: 1.5, y: 2.2, z: -7 },
    };
    expect(segmentIntersectsAabb([0, 1.58, 0], [0, 1.56, -14], box)).toBe(true);
    expect(segmentIntersectsAabb([0, 2.45, 0], [0, 2.45, -14], box)).toBe(false);
    expect(segmentIntersectsAabb([2.1, 1.2, 0], [2.1, 1.2, -14], box)).toBe(false);
    expect(segmentIntersectsAabb([-4, 1.1, -7.5], [4, 1.1, -7.5], box)).toBe(true);
    expect(segmentIntersectsAabb([-4, 1.1, -3.5], [4, 1.1, -3.5], box)).toBe(false);
  });

  it('guarantees zero target heads or player spawn/waypoint/peek coordinates collide with solid coverBoxes', () => {
    for (const route of ROUTES_PACK_2) {
      const coverBoxes = computeRouteCoverBoxes(route);
      expect(coverBoxes.length).toBeGreaterThan(6);

      const { xMin, xMax, zMin, zMax, ceilingY } = route.arenaBounds;
      const inArena = (x: number, z: number) =>
        x > xMin + 0.3 && x < xMax - 0.3 && z > zMin + 0.3 && z < zMax - 0.3;

      // Player spawn bounds, floor elevation & solid cover clearance
      const [sx, sy, sz] = route.playerSpawn;
      expect(inArena(sx, sz), `playerSpawn out of bounds on ${route.id}`).toBe(true);
      expect(sy).toBeCloseTo(getFloorElevationAt(route, sx, sz), 4);
      for (const box of coverBoxes) {
        expect(
          horizDistToBox(sx, sy, sz, box),
          `playerSpawn too close to solid cover on ${route.id}`,
        ).toBeGreaterThanOrEqual(0.43);
      }

      // Waypoint elevation & clearance
      route.waypoints.forEach((wp, idx) => {
        expect(wp.index).toBe(idx);
        const [wx, wy, wz] = wp.position;
        expect(inArena(wx, wz), `waypoint ${wp.id} out of bounds`).toBe(true);
        expect(wy).toBeCloseTo(getFloorElevationAt(route, wx, wz), 4);
        expect(Math.hypot(wp.peekVector[0], wp.peekVector[2])).toBeCloseTo(1, 5);
        expect(wp.peekVector[1]).toBe(0);
        for (const box of coverBoxes) {
          expect(
            horizDistToBox(wx, wy, wz, box),
            `waypoint ${wp.id} collides with solid cover`,
          ).toBeGreaterThanOrEqual(0.43);
        }
      });

      // Target head clearance & safePos/peekPos floor elevation + clearance
      for (const angle of route.angles) {
        const head = getDefenderHeadPosition(angle);
        const expectedHeadOffset =
          angle.stance === 'crouch'
            ? PREAIM_BOT_CROUCH_HEAD_OFFSET
            : PREAIM_BOT_STANDING_HEAD_OFFSET;
        expect(head.y).toBeCloseTo(angle.position[1] + expectedHeadOffset, 5);
        expect(inArena(head.x, head.z), `angle ${angle.id} out of bounds`).toBe(true);
        expect(head.y).toBeLessThan(ceilingY - 0.35);

        expect(angle.safePos[1]).toBeCloseTo(
          getFloorElevationAt(route, angle.safePos[0], angle.safePos[2]),
          4,
        );
        expect(angle.peekPos[1]).toBeCloseTo(
          getFloorElevationAt(route, angle.peekPos[0], angle.peekPos[2]),
          4,
        );

        for (const box of coverBoxes) {
          const torso = { ...head, y: angle.position[1] + 1 };
          expect(pointInsideExpandedBox(torso, box, 0), angle.id + ' torso').toBe(false);
          expect(
            pointInsideExpandedBox(head, box, 0.13),
            `Target head ${angle.id} embedded inside solid coverBox on ${route.id}`,
          ).toBe(false);
          expect(
            horizDistToBox(...angle.safePos, box),
            `safePos of ${angle.id} collides with solid cover`,
          ).toBeGreaterThanOrEqual(0.43);
          expect(
            horizDistToBox(...angle.peekPos, box),
            `peekPos of ${angle.id} collides with solid cover`,
          ).toBeGreaterThanOrEqual(0.43);
        }
      }

      // Over-peek probe clearance & floor height
      for (const probe of route.overPeekProbes) {
        const [px, py, pz] = probe.wideFloorPos;
        expect(inArena(px, pz)).toBe(true);
        expect(py).toBeCloseTo(getFloorElevationAt(route, px, pz), 4);
        for (const box of coverBoxes) {
          expect(
            horizDistToBox(px, py, pz, box),
            `wideFloorPos of ${probe.id} collides with solid cover`,
          ).toBeGreaterThanOrEqual(0.43);
        }
      }
    }
  });

  it('proves safePos occlusion, peekPos unobstructed LOS, head-glitch torso occlusion & tight-slice isolation for every angle', () => {
    for (const route of ROUTES_PACK_2) {
      const coverBoxes = computeRouteCoverBoxes(route);
      let prevWaypointIdx = 0;

      route.angles.forEach((angle, idx) => {
        expect(angle.order).toBe(idx + 1);
        expect(angle.waypointIndex).toBeGreaterThanOrEqual(prevWaypointIdx);
        expect(angle.waypointIndex).toBeLessThan(route.waypoints.length);
        prevWaypointIdx = angle.waypointIndex;

        const wp = route.waypoints[angle.waypointIndex];
        const stepX = angle.peekPos[0] - angle.safePos[0];
        const stepZ = angle.peekPos[2] - angle.safePos[2];
        const dot = stepX * wp.peekVector[0] + stepZ * wp.peekVector[2];
        expect(
          dot,
          `${angle.id} safePos -> peekPos must step positively along waypoint ${wp.id} peekVector`,
        ).toBeGreaterThan(0.2);

        const headPos = getDefenderHeadPosition(angle);
        const safeEye = {
          x: angle.safePos[0],
          y: angle.safePos[1] + PREAIM_PLAYER_EYE_HEIGHT,
          z: angle.safePos[2],
        };
        const peekEye = {
          x: angle.peekPos[0],
          y: angle.peekPos[1] + PREAIM_PLAYER_EYE_HEIGHT,
          z: angle.peekPos[2],
        };

        // Cross-check against getPlayerEyeAt
        expect(getPlayerEyeAt(route, angle.safePos[0], angle.safePos[2])).toEqual(safeEye);
        expect(getPlayerEyeAt(route, angle.peekPos[0], angle.peekPos[2])).toEqual(peekEye);

        // 1. At safePos, line-of-sight MUST be occluded by >= 1 solid coverBox
        const occludedByOracle = coverBoxes.some((b) => oracleSegmentHitsBox(safeEye, headPos, b));
        expect(
          occludedByOracle,
          `Oracle expected ${angle.id} (${route.id}) to be occluded at safePos`,
        ).toBe(true);
        expect(
          hasLineOfSight(safeEye, headPos, coverBoxes),
          `Expected ${angle.id} (${route.id}) to be OCCLUDED at safePos`,
        ).toBe(false);

        // 2. At peekPos, line-of-sight MUST be completely clear/unobstructed
        const blockedAtPeekByOracle = coverBoxes.some((b) =>
          oracleSegmentHitsBox(peekEye, headPos, b),
        );
        expect(
          blockedAtPeekByOracle,
          `Oracle expected ${angle.id} (${route.id}) to be clear at peekPos`,
        ).toBe(false);
        expect(
          hasLineOfSight(peekEye, headPos, coverBoxes),
          `Expected ${angle.id} (${route.id}) to be CLEAR at peekPos`,
        ).toBe(true);

        // 3. True 3D head-glitch physics: head is exposed while chest/torso (baseY + 1.00m) is blocked by cover
        if (angle.stance === 'head_glitch') {
          const chestPos = {
            x: angle.position[0],
            y: angle.position[1] + 1.0,
            z: angle.position[2],
          };
          expect(
            hasLineOfSight(peekEye, chestPos, coverBoxes),
            `Expected ${angle.id} torso to be occluded behind 1.40m head-glitch barrier`,
          ).toBe(false);
        }

        // 4. Tight-slice isolation: peeking angle k when [0..k-1] are cleared exposes ONLY angle k
        const remainingAngles = route.angles.slice(idx);
        const sliceEval = evaluateOverPeekExposure(peekEye, remainingAngles, coverBoxes);
        expect(
          sliceEval.exposedAngleIds,
          `Tight peekPos for ${angle.id} should isolate [${angle.id}] without over-peeking later angles`,
        ).toEqual([angle.id]);
        expect(sliceEval.isOverPeek).toBe(false);
      });
    }
  });

  it('proves >= 2 overPeekProbes per route simultaneously expose >= 2 uncleared angles (isOverPeek === true)', () => {
    for (const route of ROUTES_PACK_2) {
      const coverBoxes = computeRouteCoverBoxes(route);
      expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(2);

      for (const probe of route.overPeekProbes) {
        const wideEye = {
          x: probe.wideFloorPos[0],
          y: probe.wideFloorPos[1] + PREAIM_PLAYER_EYE_HEIGHT,
          z: probe.wideFloorPos[2],
        };
        const unclearedAngles = route.angles.slice(probe.unclearedStartIndex);
        const evaluation = evaluateOverPeekExposure(wideEye, unclearedAngles, coverBoxes);

        expect(
          evaluation.isOverPeek,
          `Expected probe ${probe.id} on ${route.id} to trigger isOverPeek === true`,
        ).toBe(true);
        expect(evaluation.count).toBeGreaterThanOrEqual(2);
        expect(evaluation.exposedAngleIds).toHaveLength(evaluation.count);

        // Verify oracle agrees on every exposed angle
        for (const exposedId of evaluation.exposedAngleIds) {
          const targetAngle = unclearedAngles.find((a) => a.id === exposedId)!;
          const headPos = getDefenderHeadPosition(targetAngle);
          expect(coverBoxes.some((b) => oracleSegmentHitsBox(wideEye, headPos, b))).toBe(false);
        }

        // Clearing all except the last angle resolves the over-peek state
        const clearedExceptLast = unclearedAngles.map((a, i) => ({
          ...a,
          cleared: i < unclearedAngles.length - 1,
        }));
        const resolved = evaluateOverPeekExposure(wideEye, clearedExceptLast, coverBoxes);
        expect(resolved.count).toBeLessThanOrEqual(1);
        expect(resolved.isOverPeek).toBe(false);
      }
    }
  });
});

describe('Pack 2 route geometry in the playable scene', () => {
  it.each(ROUTES_PACK_2)('$id meets the shared scene and sightline contract', route => {
    assertAuthenticRouteInvariants(route, 0.43);
    const cover = computeRouteCoverBoxes(route);
    for (const [i, angle] of route.angles.entries()) {
      const [x, , z] = angle.safePos;
      const safe = getPlayerEyeAt(route, x, z);
      expect(evaluateOverPeekExposure(safe, route.angles.slice(i), cover).count, angle.id).toBe(0);
    }
  });

  it.each(ROUTES_PACK_2)('$id has continuous clearance between consecutive markers', route => {
    const [x, y, z] = route.playerSpawn;
    const path = [[x, y, z] as const, ...route.angles.flatMap(a => [a.safePos, a.peekPos])];
    const cover = computeRouteCoverBoxes(route);
    // Sweep the cross-section normal to travel at every sample. Expanding only
    // the vertical interval includes every box that can contact the player.
    const obstacles = cover.map(b => new Box3(
      new Vector3(b.min.x, b.min.y - 1.72, b.min.z),
      new Vector3(b.max.x, b.max.y - 0.36, b.max.z),
    ));
    const hit = new Vector3();
    const origin = new Vector3();
    for (let i = 1; i < path.length; i++) {
      const [start, end] = [path[i - 1], path[i]];
      const steps = Math.max(1, Math.ceil(Math.hypot(end[0] - start[0], end[2] - start[2]) / 0.05));
      const normal = new Vector3(start[2] - end[2], 0, end[0] - start[0]).normalize();
      const crossSection = [new Ray(origin, normal), new Ray(origin, normal.clone().negate())];
      let width = Infinity;
      let lastY = start[1];
      let clearance = Infinity;
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const px = start[0] + (end[0] - start[0]) * t;
        const pz = start[2] + (end[2] - start[2]) * t;
        const py = getFloorElevationAt(route, px, pz);
        expect(Math.abs(py - lastY), route.id + ' elevation along segment ' + i).toBeLessThan(0.04);
        for (const box of cover) clearance = Math.min(clearance, horizDistToBox(px, py, pz, box));
        if (normal.lengthSq() > 0) {
          origin.set(px, py, pz);
          const [left, right] = crossSection.map(ray => {
            let nearest = Infinity;
            for (const box of obstacles) {
              if (ray.intersectBox(box, hit)) nearest = Math.min(nearest, hit.distanceTo(origin));
            }
            return nearest;
          });
          width = Math.min(width, left + right);
        }
        lastY = py;
      }
      expect(width, route.id + ' corridor width along segment ' + i).toBeGreaterThanOrEqual(1.8);
      expect(clearance, route.id + ' clearance along segment ' + i).toBeGreaterThanOrEqual(0.43);
    }
  });

  it.each(ROUTES_PACK_2)('$id renders every tight peek clear of terrain and cover', route => {
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      for (const angle of route.angles) {
        const eye = new Vector3(...angle.peekPos);
        eye.y += PREAIM_PLAYER_EYE_HEIGHT;
        const head = getDefenderHeadPosition(angle);
        const direction = new Vector3(head.x, head.y, head.z).sub(eye);
        const distance = direction.length();
        const ray = new Raycaster(eye, direction.normalize(), 0, distance);
        const hits = ray.intersectObjects(scene.envMeshes, false);
        expect(hits.map(hit => hit.object.name), angle.id).toEqual([]);
      }
    } finally {
      scene.dispose();
    }
  });

  it.each(ROUTES_PACK_2)('$id uses a 1.40m barrier at each head-glitch', route => {
    const lowCover = computeRouteCoverBoxes({ ...route, boxes: route.boxes.filter(b =>
      b.kind === 'head_glitch' && Math.abs(b.size[1] - 1.4) < 1e-8) });
    for (const angle of route.angles.filter(a => a.stance === 'head_glitch')) {
      const [x, , z] = angle.peekPos;
      const eye = getPlayerEyeAt(route, x, z);
      const torso = { x: angle.position[0], y: angle.position[1] + 1, z: angle.position[2] };
      expect(hasLineOfSight(eye, torso, lowCover), angle.id).toBe(false);
    }
  });

  it('places the Split balconies and Screens on the left, and both site pockets on the right', () => {
    const a = SPLIT_A_ATTACK_ROUTE;
    expect(a.ramps.find(r => r.id === 'a-ramp')!.xRange[1]).toBeLessThan(0);
    expect(a.boxes.find(b => b.id === 'heaven-rafters')!.center[0]).toBeLessThan(0);
    expect(a.angles.find(t => t.nameEn === 'Screens')!.position[0]).toBeLessThan(0);
    expect(a.angles.find(t => t.nameEn === 'A Elbow')!.position[0]).toBeGreaterThan(0);
    const b = SPLIT_B_DEFENSE_ROUTE;
    expect(b.angles.find(t => t.nameEn === 'Back Site Pocket')!.position[0]).toBeGreaterThan(0);
    expect(b.angles.find(t => t.nameEn === 'B Garage')!.position[0]).toBeLessThan(0);
    expect(b.boxes.find(box => box.id === 'b-pillar')!.size).toEqual([1.5, 4.8, 1.5]);
  });

  it('distinguishes the open-span A hangar from the outdoor B container yard', () => {
    const a = ICEBOX_A_ATTACK_ROUTE;
    expect(a.environment).toBe('indoor_hangar');
    expect(a.arenaBounds.ceilingY).toBe(7.6);
    expect(a.floorZones.find(z => z.id === 'belt-walkway')!.xRange[0]).toBeGreaterThan(0);
    expect(a.boxes.find(b => b.id === 'zipline-i-beam')!.solidCover).toBe(false);
    const b = ICEBOX_B_DEFENSE_ROUTE;
    expect(b.environment).toBe('open_sky');
    const yellow = b.boxes.find(box => box.id === 'yellow-container')!;
    expect(yellow.center[0]).toBeGreaterThan(0);
    expect(yellow).toMatchObject({ visualArchetype: 'container_wall', accentHex: '#EAB308' });
    expect(b.boxes.find(box => box.id === 'kitchen-balcony')!.center[0]).toBeLessThan(0);
  });

  it('shows both three-tier pyramids side by side from the cave arch', () => {
    const a = BREEZE_A_ATTACK_ROUTE;
    const bases = ['left-pyramid', 'right-pyramid'].map(id => {
      const tiers = a.boxes.filter(b => b.id.startsWith(id) && b.visualArchetype === 'stepped_monument');
      expect(tiers).toHaveLength(3);
      const otherCover = computeRouteCoverBoxes({ ...a, boxes: a.boxes.filter(b => !tiers.includes(b)) });
      const eye = getPlayerEyeAt(a, 3.1, -7.3);
      expect(hasLineOfSight(eye, tiers[2].center, otherCover)).toBe(true);
      return tiers[0].center;
    });
    expect(bases[0][0]).toBeLessThan(0);
    expect(bases[1][0]).toBeGreaterThan(0);
    expect(Math.abs(bases[0][2] - bases[1][2])).toBeLessThan(2);
    expect(a.floorZones.find(f => f.id === 'water-basin')).toMatchObject({
      elevationY: -0.15, surfaceHex: '#155E75',
    });
  });

  it('orders B Tunnel, Elbow and the high B Main window by depth from CT', () => {
    const b = BREEZE_B_DEFENSE_ROUTE;
    const depth = (name: string) => b.playerSpawn[2] - b.angles.find(a => a.nameEn === name)!.position[2];
    expect(depth('B Tunnel')).toBeLessThan(depth('B Elbow'));
    expect(depth('B Elbow')).toBeLessThan(depth('B Main Window'));
    expect(b.angles.find(a => a.nameEn === 'B Main Window')!.position[1]).toBe(1.1);
    expect(b.boxes.find(box => box.id === 'ruined-pillar-east-west')!.size[0]).toBe(3);
  });
});

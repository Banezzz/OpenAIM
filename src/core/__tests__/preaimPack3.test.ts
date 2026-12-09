import { describe, expect, it } from 'vitest';
import {
  computeRouteCoverBoxes,
  evaluateOverPeekExposure,
  formatPack3RouteSideLabel,
  formatPack3StanceLabel,
  getDefenderHeadOffsetY,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPlayerEyeAt,
  hasLineOfSight,
  MAP_META_PACK_3,
  PREAIM_PACK3_PLAYER_EYE_HEIGHT,
  ROUTES_PACK_3,
  segmentIntersectsAabb,
  type AabbBox,
} from '../preaimPack3';

const CJK_REGEX = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const HAS_HAN_REGEX = /[\u4E00-\u9FFF]/;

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

function horizDistToBox(x: number, z: number, box: AabbBox): number {
  const cx = Math.max(box.min.x, Math.min(box.max.x, x));
  const cz = Math.max(box.min.z, Math.min(box.max.z, z));
  return Math.hypot(x - cx, z - cz);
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
        expect(route.waypoints.length).toBeLessThanOrEqual(4);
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

  it('proves zero target heads or player spawn/waypoint/peek positions collide with solid coverBoxes', () => {
    const allIds = new Set<string>();

    for (const route of ROUTES_PACK_3) {
      expect(allIds.has(route.id)).toBe(false);
      allIds.add(route.id);

      const coverBoxes = computeRouteCoverBoxes(route);
      expect(coverBoxes.length).toBeGreaterThan(6);

      // Player spawn elevation & 2D collision radius clearance (> 0.42m)
      const [sx, sy, sz] = route.playerSpawn;
      expect(sy).toBeCloseTo(getFloorElevationAt(route, sx, sz), 5);
      for (const box of coverBoxes) {
        expect(
          horizDistToBox(sx, sz, box),
          `playerSpawn on ${route.id} too close to coverBox`,
        ).toBeGreaterThan(0.42);
      }

      // Waypoint elevation & clearance
      route.waypoints.forEach((wp, wpIdx) => {
        expect(wp.index).toBe(wpIdx);
        const [wx, wy, wz] = wp.position;
        expect(wy).toBeCloseTo(getFloorElevationAt(route, wx, wz), 5);
        expect(Math.hypot(wp.peekVector[0], wp.peekVector[2])).toBeCloseTo(1, 5);
        for (const box of coverBoxes) {
          expect(
            horizDistToBox(wx, wz, box),
            `waypoint ${wp.id} on ${route.id} collides with coverBox`,
          ).toBeGreaterThan(0.35);
        }
      });

      // Target head 3D clearance & safePos/peekPos floor + 2D clearance
      for (const angle of route.angles) {
        expect(allIds.has(angle.id)).toBe(false);
        allIds.add(angle.id);

        const head = getDefenderHeadPosition(angle);
        const torso = {
          x: angle.position[0],
          y: angle.position[1] + (angle.stance === 'crouch' ? 0.6 : 0.85),
          z: angle.position[2],
        };
        const expectedOffset = angle.stance === 'crouch' ? 1.08 : 1.56;
        expect(getDefenderHeadOffsetY(angle.stance)).toBe(expectedOffset);
        expect(head.y).toBeCloseTo(angle.position[1] + expectedOffset, 5);

        expect(angle.position[0]).toBeGreaterThan(route.arenaBounds.xMin + 0.3);
        expect(angle.position[0]).toBeLessThan(route.arenaBounds.xMax - 0.3);
        expect(angle.position[2]).toBeGreaterThan(route.arenaBounds.zMin + 0.3);
        expect(angle.position[2]).toBeLessThan(route.arenaBounds.zMax - 0.3);

        expect(angle.safePos[1]).toBeCloseTo(
          getFloorElevationAt(route, angle.safePos[0], angle.safePos[2]),
          5,
        );
        expect(angle.peekPos[1]).toBeCloseTo(
          getFloorElevationAt(route, angle.peekPos[0], angle.peekPos[2]),
          5,
        );

        for (const box of coverBoxes) {
          expect(
            pointInsideExpandedBox(head, box, 0.13),
            `Target head ${angle.id} embedded inside solid coverBox on ${route.id}`,
          ).toBe(false);
          expect(
            pointInsideExpandedBox(torso, box, 0.15),
            `Target torso ${angle.id} clips into solid coverBox on ${route.id}`,
          ).toBe(false);
          expect(
            horizDistToBox(angle.safePos[0], angle.safePos[2], box),
            `safePos of ${angle.id} collides with coverBox`,
          ).toBeGreaterThan(0.35);
          expect(
            horizDistToBox(angle.peekPos[0], angle.peekPos[2], box),
            `peekPos of ${angle.id} collides with coverBox`,
          ).toBeGreaterThan(0.35);
        }
      }
    }
  });

  it('proves safePos occlusion, peekPos LOS, head-glitch torso cover, and tight-slice isolation across all 36 angles', () => {
    for (const route of ROUTES_PACK_3) {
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
          `${angle.id} peek step must move positively along waypoint ${wp.id} peekVector`,
        ).toBeGreaterThan(0.2);

        const headPos = getDefenderHeadPosition(angle);
        const safeEye = getPlayerEyeAt(route, angle.safePos[0], angle.safePos[2]);
        const peekEye = getPlayerEyeAt(route, angle.peekPos[0], angle.peekPos[2]);

        expect(safeEye.y).toBeCloseTo(angle.safePos[1] + PREAIM_PACK3_PLAYER_EYE_HEIGHT, 5);
        expect(peekEye.y).toBeCloseTo(angle.peekPos[1] + PREAIM_PACK3_PLAYER_EYE_HEIGHT, 5);

        // 1. Occluded at safePos
        expect(
          hasLineOfSight(safeEye, headPos, coverBoxes),
          `Expected ${angle.id} (${route.id}) to be OCCLUDED at safePos`,
        ).toBe(false);

        // 2. Unobstructed at peekPos
        expect(
          hasLineOfSight(peekEye, headPos, coverBoxes),
          `Expected ${angle.id} (${route.id}) to be CLEAR at peekPos`,
        ).toBe(true);

        // 3. Head-glitch cover must block torso (position[1] + 1.00m) while exposing head
        if (angle.stance === 'head_glitch') {
          const chestPos = {
            x: angle.position[0],
            y: angle.position[1] + 1.0,
            z: angle.position[2],
          };
          expect(
            hasLineOfSight(peekEye, chestPos, coverBoxes),
            `Expected ${angle.id} torso to be occluded by 1.40m head-glitch cover`,
          ).toBe(false);
        }

        // 4. Tight-slice isolation: peeking angle[idx] must NOT prematurely expose later uncleared angles
        const remainingAngles = route.angles.slice(idx);
        const exposure = evaluateOverPeekExposure(peekEye, remainingAngles, coverBoxes);
        expect(
          exposure.exposedAngleIds,
          `Tight peek for ${angle.id} must isolate [${angle.id}] without over-peeking later angles`,
        ).toEqual([angle.id]);
        expect(exposure.isOverPeek).toBe(false);
      });
    }
  });

  it('proves >= 2 valid overPeekProbes per route simultaneously expose >= 2 uncleared angles', () => {
    for (const route of ROUTES_PACK_3) {
      const coverBoxes = computeRouteCoverBoxes(route);
      expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(2);

      for (const probe of route.overPeekProbes) {
        const [wx, wy, wz] = probe.wideFloorPos;
        expect(wy).toBeCloseTo(getFloorElevationAt(route, wx, wz), 5);
        for (const box of coverBoxes) {
          expect(
            horizDistToBox(wx, wz, box),
            `overPeekProbe ${probe.id} collides with coverBox`,
          ).toBeGreaterThan(0.35);
        }

        const wideEye = getPlayerEyeAt(route, wx, wz);
        const uncleared = route.angles.slice(probe.unclearedStartIndex);
        const evalResult = evaluateOverPeekExposure(wideEye, uncleared, coverBoxes);

        expect(
          evalResult.isOverPeek,
          `Expected overPeekProbe ${probe.id} on ${route.id} to flag isOverPeek`,
        ).toBe(true);
        expect(evalResult.count).toBeGreaterThanOrEqual(2);
        expect(evalResult.exposedAngleIds).toHaveLength(evalResult.count);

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

import { Raycaster, Vector3 } from 'three';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { getPreaimFloorSurface } from '../preaimTypes';
import { DEFAULT_SETTINGS } from '../defaults';
import { assertAuthenticRouteInvariants, verifySegmentHitsCover } from './preaimInvariants';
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
  type PreaimShardRoute,
} from '../preaimPack2';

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
      expect(route.angles.length).toBeGreaterThanOrEqual(10);
      expect(route.angles.length).toBeLessThanOrEqual(16);
      expect(route.angles.map(a => a.order)).toEqual(route.angles.map((_, i) => i + 1));
      expect(route.waypoints).toHaveLength(route.angles.length);
      expect(route.carvedFloorOnly).toBe(true);
      expect(route.baseFloorY).toBe(0);
      expect(route.hasOpenChasm).toBe(false);
      expect(route.siteId).toBe(route.mapId + (route.side === 'attack' ? '_a' : '_b'));
      expect(route.floorZones.some(zone => zone.plantZone)).toBe(true);
      expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(2);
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
      expect(sy).toBeCloseTo(getFloorElevationAt(route, sx, sz, sy), 4);
      expect(
        Math.min(...coverBoxes.map((box) => horizDistToBox(sx, sy, sz, box))),
        `playerSpawn too close to solid cover on ${route.id}`,
      ).toBeGreaterThanOrEqual(0.43);

      // Waypoint elevation & clearance
      route.waypoints.forEach((wp, idx) => {
        expect(wp.index).toBe(idx);
        const [wx, wy, wz] = wp.position;
        expect(inArena(wx, wz), `waypoint ${wp.id} out of bounds`).toBe(true);
        expect(wy).toBeCloseTo(getFloorElevationAt(route, wx, wz, wy), 4);
        const { safePos, peekPos } = route.angles[idx];
        const dx = peekPos[0] - safePos[0];
        const dz = peekPos[2] - safePos[2];
        const length = Math.hypot(dx, dz);
        expect(wp.peekVector[0]).toBeCloseTo(dx / length, 4);
        expect(wp.peekVector[2]).toBeCloseTo(dz / length, 4);
        expect(wp.peekVector[1]).toBe(0);
        expect(
          Math.min(...coverBoxes.map((box) => horizDistToBox(wx, wy, wz, box))),
          `waypoint ${wp.id} collides with solid cover`,
        ).toBeGreaterThanOrEqual(0.43);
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
          getFloorElevationAt(route, angle.safePos[0], angle.safePos[2], angle.safePos[1]),
          4,
        );
        expect(angle.peekPos[1]).toBeCloseTo(
          getFloorElevationAt(route, angle.peekPos[0], angle.peekPos[2], angle.peekPos[1]),
          4,
        );

        const torso = { ...head, y: angle.position[1] + 1 };
        expect(
          coverBoxes.some((box) => pointInsideExpandedBox(torso, box, 0)),
          angle.id + ' torso',
        ).toBe(false);
        expect(
          coverBoxes.some((box) => pointInsideExpandedBox(head, box, 0.13)),
          `Target head ${angle.id} embedded inside solid coverBox on ${route.id}`,
        ).toBe(false);
        expect(
          Math.min(...coverBoxes.map((box) => horizDistToBox(...angle.safePos, box))),
          `safePos of ${angle.id} collides with solid cover`,
        ).toBeGreaterThanOrEqual(0.43);
        expect(
          Math.min(...coverBoxes.map((box) => horizDistToBox(...angle.peekPos, box))),
          `peekPos of ${angle.id} collides with solid cover`,
        ).toBeGreaterThanOrEqual(0.43);
      }

      // Over-peek probe clearance & floor height
      for (const probe of route.overPeekProbes) {
        const [px, py, pz] = probe.wideFloorPos;
        expect(inArena(px, pz)).toBe(true);
        expect(py).toBeCloseTo(getFloorElevationAt(route, px, pz, py), 4);
        expect(
          Math.min(...coverBoxes.map((box) => horizDistToBox(px, py, pz, box))),
          `wideFloorPos of ${probe.id} collides with solid cover`,
        ).toBeGreaterThanOrEqual(0.43);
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
        expect(getPlayerEyeAt(route, angle.safePos[0], angle.safePos[2], false, angle.safePos[1])).toEqual(safeEye);
        expect(getPlayerEyeAt(route, angle.peekPos[0], angle.peekPos[2], false, angle.peekPos[1])).toEqual(peekEye);

        // 1. At safePos, line-of-sight MUST be occluded by >= 1 solid coverBox
        const occludedByOracle = coverBoxes.some((b) => verifySegmentHitsCover(safeEye, headPos, b));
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
          verifySegmentHitsCover(peekEye, headPos, b),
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
          expect(coverBoxes.some((b) => verifySegmentHitsCover(wideEye, headPos, b))).toBe(false);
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
      const [x, y, z] = angle.safePos;
      const safe = getPlayerEyeAt(route, x, z, false, y);
      expect(evaluateOverPeekExposure(safe, route.angles.slice(i), cover).count, angle.id).toBe(0);
    }
  });

  it.each(ROUTES_PACK_2)('$id has continuous floor and clearance through every tight peek', route => {
    const cover = computeRouteCoverBoxes(route);
    for (const angle of route.angles) {
      const [sx, sy, sz] = angle.safePos;
      const [px, py, pz] = angle.peekPos;
      const steps = Math.ceil(Math.hypot(px - sx, pz - sz) / 0.05);
      let floorY = sy;
      for (let i = 1; i <= steps; i++) {
        const x = sx + (px - sx) * i / steps;
        const z = sz + (pz - sz) * i / steps;
        expect(getPreaimFloorSurface(route, x, z, floorY), angle.id).toBeDefined();
        floorY = getFloorElevationAt(route, x, z, floorY);
        const clearance = Math.min(...cover.map(box => horizDistToBox(x, floorY, z, box)));
        expect(clearance + 1e-8, angle.id).toBeGreaterThanOrEqual(0.43);
      }
      expect(floorY, angle.id).toBe(py);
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

  function anchor(route: PreaimShardRoute, callout: string) {
    return route.anchorControlPoints?.find(point => point.callout === callout)?.position;
  }

  it('places Split Rafters and Towers above their respective site floors', () => {
    const a = SPLIT_A_ATTACK_ROUTE;
    expect(anchor(a, 'A Rafters')).toEqual([-15, 5.5, 7.5]);
    expect(getPreaimFloorSurface(a, -15.63, 7.38)).toMatchObject({ elevationY: 5.5 });
    expect(a.boxes.find(box => box.labelEn === 'A Tower')?.center).toEqual([-26.75, 7.5, 1.25]);
    expect(getPreaimFloorSurface(a, -26.75, 1.25)).toMatchObject({ elevationY: 6.5 });
    expect(getPreaimFloorSurface(a, 4, 0)).toMatchObject({ elevationY: 0, plantZone: true });

    const b = SPLIT_B_DEFENSE_ROUTE;
    expect(anchor(b, 'B Rafters')).toEqual([15, 5.25, 2.75]);
    expect(getPreaimFloorSurface(b, 15.38, 2.7)).toMatchObject({ elevationY: 5.25 });
    expect(b.boxes.find(box => box.labelEn === 'B Tower')?.center).toEqual([25.75, 6, 10.5]);
    expect(getPreaimFloorSurface(b, 25, 10)).toMatchObject({ elevationY: 5 });
    expect(getPreaimFloorSurface(b, 8, 0)).toMatchObject({ elevationY: 0, plantZone: true });
  });

  it('preserves Icebox Pipes, the elevated B Hall beside Kitchen and the Yellow yard', () => {
    const a = ICEBOX_A_ATTACK_ROUTE;
    expect(anchor(a, 'A Pipes')).toEqual([-2.75, -1, 27.25]);
    expect(getPreaimFloorSurface(a, -2.82, 27.27)).toMatchObject({ elevationY: -1 });
    expect(anchor(a, 'A Back')).toEqual([0, 0, -11]);
    expect(anchor(a, 'A Site')).toEqual([-0.25, 0, -0.25]);
    expect(getPreaimFloorSurface(a, -0.34, -0.23)).toMatchObject({ elevationY: 0 });

    const b = ICEBOX_B_DEFENSE_ROUTE;
    expect(anchor(b, 'B Hall')).toEqual([14.25, 3.75, -4.5]);
    expect(getPreaimFloorSurface(b, 14.33, -4.32)).toMatchObject({ elevationY: 3.75 });
    expect(anchor(b, 'B Yellow')).toEqual([-2.5, 0, 26.25]);
    expect(b.boxes.find(box => box.labelEn === 'B Yellow')?.center).toEqual([-3.75, 2.25, 26.5]);
    expect(getPreaimFloorSurface(b, -2.75, 26.25)).toMatchObject({ elevationY: 0 });
    expect(getPreaimFloorSurface(b, 7.25, 1.25, 0)).toMatchObject({ layer: 0, elevationY: 0 });
    expect(getPreaimFloorSurface(b, 7.25, 1.25, 4.25)).toMatchObject({
      layer: 1, elevationY: 4.25, slabThickness: 0.28,
    });
  });

  it('spans more than 40 metres between sampled courtyard floors on both Breeze sites', () => {
    const a = BREEZE_A_ATTACK_ROUTE;
    expect(anchor(a, 'A Shop')).toEqual([27.75, 1, 21]);
    expect(anchor(a, 'A Pyramids')).toEqual([-2.5, 0, 9.5]);
    const b = BREEZE_B_DEFENSE_ROUTE;
    expect(anchor(b, 'B Wall')).toEqual([22.25, 0, -13.75]);
    expect(anchor(b, 'B Elbow')).toEqual([23, -2, 24.75]);
    for (const [route, start, end] of [
      [a, [-21.25, 8.25], [26.75, 20.25]],
      [b, [21.25, -23.25], [7.25, 28.25]],
    ] as const) {
      expect(getPreaimFloorSurface(route, start[0], start[1])).toBeDefined();
      expect(getPreaimFloorSurface(route, end[0], end[1])).toBeDefined();
      expect(Math.hypot(end[0] - start[0], end[1] - start[1])).toBeGreaterThan(40);
    }
  });
});

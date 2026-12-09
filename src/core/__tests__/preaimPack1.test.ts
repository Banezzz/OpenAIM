import { describe, expect, it } from 'vitest';
import { assertAuthenticRouteInvariants } from './preaimInvariants';
import {
  computeRouteCoverBoxes,
  evaluateOverPeekExposure,
  formatPreaimSideLabel,
  getDefenderHeadOffsetY,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPlayerEyeAt,
  hasLineOfSight,
  MAP_META_PACK_1,
  pointInsideAabb,
  PREAIM_BOT_CROUCH_HEAD_OFFSET,
  PREAIM_BOT_STANDING_HEAD_OFFSET,
  PREAIM_HEAD_GLITCH_WALL_HEIGHT,
  PREAIM_PLAYER_EYE_HEIGHT,
  ROUTES_PACK_1,
  segmentIntersectsAabb,
  type AabbLike,
  type Vec3Tuple,
} from '../preaimPack1';

const CJK_REGEX = /[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/;

/**
 * Independent Kay-Kajiya 3D slab-method segment-vs-AABB verifier to cross-check sightline math.
 */
function verifySegmentHitsAabb(
  p0: readonly [number, number, number],
  p1: readonly [number, number, number],
  box: AabbLike,
  eps = 1e-4,
): boolean {
  let tMin = eps;
  let tMax = 1 - eps;
  const mins = [box.min.x, box.min.y, box.min.z];
  const maxs = [box.max.x, box.max.y, box.max.z];

  for (let axis = 0; axis < 3; axis++) {
    const d = p1[axis] - p0[axis];
    if (Math.abs(d) < 1e-9) {
      if (p0[axis] < mins[axis] || p0[axis] > maxs[axis]) {
        return false;
      }
    } else {
      let t1 = (mins[axis] - p0[axis]) / d;
      let t2 = (maxs[axis] - p0[axis]) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) {
        return false;
      }
    }
  }
  return tMax >= tMin;
}

describe('preaimPack1 — Shard 1 Defender Tactical Greybox Routes (Ascent, Bind, Haven)', () => {
  it.each(ROUTES_PACK_1)('$id satisfies the shared route contract with 0.43m clearance', route => {
    assertAuthenticRouteInvariants(route, 0.43);
  });

  it('verifies core constants and slab-method segmentIntersectsAabb edge cases', () => {
    expect(PREAIM_PLAYER_EYE_HEIGHT).toBe(1.58);
    expect(PREAIM_BOT_STANDING_HEAD_OFFSET).toBe(1.56);
    expect(PREAIM_BOT_CROUCH_HEAD_OFFSET).toBe(1.08);
    expect(PREAIM_HEAD_GLITCH_WALL_HEIGHT).toBe(1.4);

    const wall: AabbLike = {
      min: { x: -1, y: 0, z: -5.5 },
      max: { x: 1, y: 3, z: -4.5 },
    };

    // Direct perpendicular penetration
    expect(segmentIntersectsAabb([0, 1.58, 0], [0, 1.56, -10], wall)).toBe(true);
    // Lateral miss to the left
    expect(segmentIntersectsAabb([-2, 1.58, 0], [-2, 1.56, -10], wall)).toBe(false);
    // Vertical clearance over top of a 1.40m head-glitch wall
    const headGlitch: AabbLike = {
      min: { x: -1, y: 0, z: -9.4 },
      max: { x: 1, y: 1.4, z: -9.0 },
    };
    expect(segmentIntersectsAabb([0, 1.58, 0], [0, 1.56, -10], headGlitch)).toBe(false);
    expect(segmentIntersectsAabb([0, 1.58, 0], [0, 0.95, -10], headGlitch)).toBe(true);
  });

  it('exports all 3 classic maps and 6 defender routes with complete tactical callouts', () => {
    expect(MAP_META_PACK_1.map((m) => m.id)).toEqual(['ascent', 'bind', 'haven']);
    expect(ROUTES_PACK_1).toHaveLength(6);

    const expectedRoutes: Record<string, { mapId: string; callouts: string[] }> = {
      'ascent-a-retake': {
        mapId: 'ascent',
        callouts: ['Hell', 'Rafters', 'Dice', 'Generator', 'A-Main Choke', 'Wine'],
      },
      'ascent-b-retake': {
        mapId: 'ascent',
        callouts: ['Switch', 'Logs', 'Boat House', 'Lane', 'Stairs', 'B-Main Arch'],
      },
      'bind-a-defense': {
        mapId: 'bind',
        callouts: [
          'Showers Cubby',
          'Bench',
          'Triple',
          'Truck Head-Glitch',
          'Short Corner',
          'Lamps Exit',
        ],
      },
      'bind-b-defense': {
        mapId: 'bind',
        callouts: [
          'Cubby',
          'Back Site',
          'Elbow',
          'Garden Arch',
          'Pillar',
          'Window/Hookah Drop',
        ],
      },
      'haven-a-defense': {
        mapId: 'haven',
        callouts: [
          'Default Shrine',
          'Hell',
          'Short Sewer Exit',
          'Ramp Top',
          'Long Cubby',
          'Sandbags',
        ],
      },
      'haven-c-defense': {
        mapId: 'haven',
        callouts: [
          'Garage Window',
          'Back Plat',
          'Logs',
          'Center Plat',
          'C-Long Choke',
          'Cubby',
        ],
      },
    };

    expect(ROUTES_PACK_1.map((r) => r.id)).toEqual(Object.keys(expectedRoutes));

    for (const mapMeta of MAP_META_PACK_1) {
      expect(mapMeta.routeIds).toHaveLength(2);
      for (const routeId of mapMeta.routeIds) {
        const found = ROUTES_PACK_1.find((r) => r.id === routeId);
        expect(found?.mapId).toBe(mapMeta.id);
      }
    }

    for (const route of ROUTES_PACK_1) {
      expect(route.side).toBe('defense');
      expect(route.mapId).toBe(expectedRoutes[route.id].mapId);
      expect(route.angles).toHaveLength(6);
      expect(route.angles.map((a) => a.order)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(route.angles.map((a) => a.calloutEn)).toEqual(expectedRoutes[route.id].callouts);
      expect(route.waypoints.length).toBeGreaterThanOrEqual(3);
      expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(2);

      // Every route includes standing, crouch, and head_glitch angles
      const stances = new Set(route.angles.map((a) => a.stance));
      expect(stances.has('standing')).toBe(true);
      expect(stances.has('crouch')).toBe(true);
      expect(stances.has('head_glitch')).toBe(true);
    }
  });

  it('enforces bilingual zh-CN / en-US strings with zero CJK characters in any *En field', () => {
    expect(formatPreaimSideLabel('defense', 'en-US')).not.toMatch(CJK_REGEX);
    expect(formatPreaimSideLabel('attack', 'en-US')).not.toMatch(CJK_REGEX);
    expect(formatPreaimSideLabel('defense', 'zh-CN')).toMatch(CJK_REGEX);

    for (const meta of MAP_META_PACK_1) {
      expect(meta.nameZh.trim().length).toBeGreaterThan(0);
      expect(meta.regionZh.trim().length).toBeGreaterThan(0);
      expect(meta.nameEn.trim().length).toBeGreaterThan(0);
      expect(meta.regionEn.trim().length).toBeGreaterThan(0);
      expect(meta.nameEn).not.toMatch(CJK_REGEX);
      expect(meta.regionEn).not.toMatch(CJK_REGEX);
    }

    for (const route of ROUTES_PACK_1) {
      for (const zh of [route.nameZh, route.calloutZh, route.summaryZh]) {
        expect(zh.trim().length).toBeGreaterThan(0);
      }
      for (const en of [route.nameEn, route.calloutEn, route.summaryEn]) {
        expect(en.trim().length).toBeGreaterThan(0);
        expect(en, `CJK found in route ${route.id} English field`).not.toMatch(CJK_REGEX);
      }

      for (const zf of route.floorZones) {
        if (zf.labelEn) expect(zf.labelEn).not.toMatch(CJK_REGEX);
      }
      for (const ramp of route.ramps) {
        if (ramp.labelEn) expect(ramp.labelEn).not.toMatch(CJK_REGEX);
      }
      for (const box of route.boxes) {
        if (box.labelEn) expect(box.labelEn).not.toMatch(CJK_REGEX);
      }
      for (const wp of route.waypoints) {
        expect(wp.nameZh.trim().length).toBeGreaterThan(0);
        expect(wp.nameEn.trim().length).toBeGreaterThan(0);
        expect(wp.nameEn).not.toMatch(CJK_REGEX);
      }
      for (const angle of route.angles) {
        for (const zh of [angle.nameZh, angle.calloutZh, angle.tipZh]) {
          expect(zh.trim().length).toBeGreaterThan(0);
        }
        for (const en of [angle.nameEn, angle.calloutEn, angle.tipEn]) {
          expect(en.trim().length).toBeGreaterThan(0);
          expect(en, `CJK found in angle ${angle.id} English field`).not.toMatch(CJK_REGEX);
        }
      }
      for (const probe of route.overPeekProbes) {
        expect(probe.descriptionZh.trim().length).toBeGreaterThan(0);
        expect(probe.descriptionEn.trim().length).toBeGreaterThan(0);
        expect(probe.descriptionEn).not.toMatch(CJK_REGEX);
      }
    }
  });

  it('proves zero target heads or player staging positions are embedded inside solid coverBoxes', () => {
    for (const route of ROUTES_PACK_1) {
      const coverBoxes = computeRouteCoverBoxes(route);
      expect(coverBoxes.length).toBeGreaterThanOrEqual(10);

      const checkPlayerStandable = (pos: Vec3Tuple, tag: string): void => {
        const expectedFloorY = getFloorElevationAt(route, pos[0], pos[2]);
        expect(pos[1], `${route.id} ${tag} floor Y mismatch`).toBeCloseTo(expectedFloorY, 5);
        expect(pos[0]).toBeGreaterThan(route.arenaBounds.xMin + 0.45);
        expect(pos[0]).toBeLessThan(route.arenaBounds.xMax - 0.45);
        expect(pos[2]).toBeGreaterThan(route.arenaBounds.zMin + 0.45);
        expect(pos[2]).toBeLessThan(route.arenaBounds.zMax - 0.45);

        const eye: Vec3Tuple = [pos[0], pos[1] + PREAIM_PLAYER_EYE_HEIGHT, pos[2]];
        const waist: Vec3Tuple = [pos[0], pos[1] + 0.9, pos[2]];
        for (const box of coverBoxes) {
          expect(
            pointInsideAabb(eye, box, 0.25),
            `${route.id} ${tag} eye embedded in coverBox`,
          ).toBe(false);
          expect(
            pointInsideAabb(waist, box, 0.25),
            `${route.id} ${tag} torso embedded in coverBox`,
          ).toBe(false);
        }
      };

      checkPlayerStandable(
        [route.playerSpawn[0], route.playerSpawn[1], route.playerSpawn[2]],
        'playerSpawn',
      );

      for (const wp of route.waypoints) {
        checkPlayerStandable(wp.position, wp.id);
        const pvLen = Math.hypot(wp.peekVector[0], wp.peekVector[1], wp.peekVector[2]);
        expect(pvLen).toBeCloseTo(1, 5);
        expect(wp.peekVector[1]).toBe(0);
      }

      for (const angle of route.angles) {
        expect(angle.waypointIndex).toBeGreaterThanOrEqual(0);
        expect(angle.waypointIndex).toBeLessThan(route.waypoints.length);

        checkPlayerStandable(angle.safePos, `${angle.id}:safePos`);
        checkPlayerStandable(angle.peekPos, `${angle.id}:peekPos`);

        const headY =
          angle.position[1] + (angle.stance === 'crouch' ? 1.08 : 1.56);
        const head = getDefenderHeadPosition(angle);
        expect(head.y).toBeCloseTo(headY, 6);
        expect(head.y).toBeCloseTo(
          angle.position[1] + getDefenderHeadOffsetY(angle.stance),
          6,
        );

        expect(head.x).toBeGreaterThan(route.arenaBounds.xMin + 0.35);
        expect(head.x).toBeLessThan(route.arenaBounds.xMax - 0.35);
        expect(head.z).toBeGreaterThan(route.arenaBounds.zMin + 0.35);
        expect(head.z).toBeLessThan(route.arenaBounds.zMax - 0.35);
        expect(head.y).toBeLessThan(route.arenaBounds.ceilingY - 0.35);

        for (const box of coverBoxes) {
          expect(
            pointInsideAabb(head, box, 0.08),
            `${route.id} -> ${angle.id} head embedded inside solid coverBox`,
          ).toBe(false);
        }
      }

      for (const probe of route.overPeekProbes) {
        checkPlayerStandable(probe.wideFloorPos, probe.id);
      }
    }
  });

  it('proves 100% safePos occlusion, peekPos clear LOS, head-glitch chest cover, and single-angle tight-slice isolation across all 36 angles', () => {
    for (const route of ROUTES_PACK_1) {
      const coverBoxes = computeRouteCoverBoxes(route);

      for (let i = 0; i < route.angles.length; i++) {
        const angle = route.angles[i];
        const head = getDefenderHeadPosition(angle);
        const headTuple: Vec3Tuple = [head.x, head.y, head.z];

        const safeEye: Vec3Tuple = [
          angle.safePos[0],
          angle.safePos[1] + PREAIM_PLAYER_EYE_HEIGHT,
          angle.safePos[2],
        ];
        const peekEye: Vec3Tuple = [
          angle.peekPos[0],
          angle.peekPos[1] + PREAIM_PLAYER_EYE_HEIGHT,
          angle.peekPos[2],
        ];

        // Consistent with getPlayerEyeAt(route, x, z)
        expect(getPlayerEyeAt(route, angle.safePos[0], angle.safePos[2]).y).toBeCloseTo(
          safeEye[1],
          5,
        );
        expect(getPlayerEyeAt(route, angle.peekPos[0], angle.peekPos[2]).y).toBeCloseTo(
          peekEye[1],
          5,
        );

        // 1. At safePos, line-of-sight to target head MUST be occluded by >= 1 solid box
        expect(
          hasLineOfSight(safeEye, headTuple, coverBoxes),
          `${route.id} -> ${angle.id} must be occluded at safePos`,
        ).toBe(false);
        const safeBlockers = coverBoxes.filter((b) =>
          verifySegmentHitsAabb(safeEye, headTuple, b),
        );
        expect(
          safeBlockers.length,
          `${route.id} -> ${angle.id} independent slab check requires >= 1 blocker at safePos`,
        ).toBeGreaterThanOrEqual(1);

        // 2. At peekPos, line-of-sight to target head MUST be 100% clear/unobstructed
        expect(
          hasLineOfSight(peekEye, headTuple, coverBoxes),
          `${route.id} -> ${angle.id} must be clear at peekPos`,
        ).toBe(true);
        const peekBlockers = coverBoxes.filter((b) =>
          verifySegmentHitsAabb(peekEye, headTuple, b),
        );
        expect(
          peekBlockers,
          `${route.id} -> ${angle.id} independent slab check found unexpected blocker at peekPos`,
        ).toHaveLength(0);

        // 3. Authentic head_glitch check: 1.40m cover protects torso while exposing head
        if (angle.stance === 'head_glitch') {
          const chestTuple: Vec3Tuple = [
            angle.position[0],
            angle.position[1] + 0.92,
            angle.position[2],
          ];
          expect(
            hasLineOfSight(peekEye, chestTuple, coverBoxes),
            `${route.id} -> ${angle.id} head_glitch torso should be protected by 1.40m cover`,
          ).toBe(false);
        }

        // 4. Sequential tight-slice isolation: peeking angle[i] does NOT prematurely over-peek angles[i+1..]
        const remainingAngles = route.angles.slice(i);
        const sliceExposure = evaluateOverPeekExposure(peekEye, remainingAngles, coverBoxes);
        expect(
          sliceExposure.exposedAngleIds,
          `${route.id} -> ${angle.id} tight-slice peekPos should isolate exactly 1 angle`,
        ).toEqual([angle.id]);
        expect(sliceExposure.count).toBe(1);
        expect(sliceExposure.isOverPeek).toBe(false);
      }
    }
  });

  it('proves all >= 2 overPeekProbes per route simultaneously expose >= 2 uncleared angles', () => {
    const seenIds = new Set<string>();
    const registerUnique = (id: string, kind: string): void => {
      expect(seenIds.has(id), `Duplicate ${kind} id: ${id}`).toBe(false);
      seenIds.add(id);
    };

    for (const route of ROUTES_PACK_1) {
      registerUnique(route.id, 'route');
      for (const zf of route.floorZones) registerUnique(zf.id, 'floorZone');
      for (const r of route.ramps) registerUnique(r.id, 'ramp');
      for (const b of route.boxes) registerUnique(b.id, 'box');
      for (const wp of route.waypoints) registerUnique(wp.id, 'waypoint');
      for (const a of route.angles) registerUnique(a.id, 'angle');

      expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(2);
      const coverBoxes = computeRouteCoverBoxes(route);

      // Verify lateral peek segment [safePos -> peekPos] is 100% free of coverBox collisions
      for (const angle of route.angles) {
        const safeTorso: Vec3Tuple = [
          angle.safePos[0],
          angle.safePos[1] + 0.9,
          angle.safePos[2],
        ];
        const peekTorso: Vec3Tuple = [
          angle.peekPos[0],
          angle.peekPos[1] + 0.9,
          angle.peekPos[2],
        ];
        for (const box of coverBoxes) {
          expect(
            segmentIntersectsAabb(safeTorso, peekTorso, box),
            `${route.id} -> ${angle.id} strafe path [safePos -> peekPos] blocked by coverBox`,
          ).toBe(false);
        }
      }

      for (const probe of route.overPeekProbes) {
        registerUnique(probe.id, 'overPeekProbe');
        const wideEye: Vec3Tuple = [
          probe.wideFloorPos[0],
          probe.wideFloorPos[1] + PREAIM_PLAYER_EYE_HEIGHT,
          probe.wideFloorPos[2],
        ];
        const uncleared = route.angles.slice(probe.unclearedStartIndex);
        const evaluation = evaluateOverPeekExposure(wideEye, uncleared, coverBoxes);

        expect(
          evaluation.count,
          `${route.id} -> ${probe.id} should expose >= 2 uncleared angles (got ${evaluation.exposedAngleIds.join(', ')})`,
        ).toBeGreaterThanOrEqual(2);
        expect(evaluation.isOverPeek).toBe(true);
      }
    }
  });
});

describe('Defender views of the classic sites', () => {
  it.each([
    ['ascent-a-retake', 'hell-bunker', 'tree-door'],
    ['ascent-a-retake', 'dice-front', 'generator-housing'],
    ['ascent-b-retake', 'logs-top', 'ct-arch-lintel'],
    ['bind-a-defense', 'triple-front', 'truck-cab'],
    ['bind-b-defense', 'hookah-sill', 'garden-arch-lintel'],
    ['haven-a-defense', 'monastery-deck', 'sewer-arch-lintel'],
    ['haven-c-defense', 'garage-sill', 'plat-crate'],
  ] as const)('%s places %s to the left and %s to the right', (id, left, right) => {
    const route = ROUTES_PACK_1.find(r => r.id === id)!;
    const x = (name: string) => route.boxes.find(b => b.id === id + '-' + name)!.center[0];
    expect(x(left)).toBeLessThan(0);
    expect(x(right)).toBeGreaterThan(0);
  });

  it('connects the Heaven spawn to the ground arch down the right CT ramp', () => {
    const route = ROUTES_PACK_1.find(r => r.id === 'bind-a-defense')!;
    const [x, y, z] = route.playerSpawn;
    expect(y).toBe(2.65);
    expect(getFloorElevationAt(route, x, z)).toBe(y);
    expect(getFloorElevationAt(route, 5.3, 0)).toBe(y);
    expect(getFloorElevationAt(route, 5.3, -4.125)).toBe(y / 2);
    expect(getFloorElevationAt(route, 5.3, -8.7)).toBe(0);
    expect(hasLineOfSight([-1.2, y + 1.58, 1.4], [0, 1, -10], computeRouteCoverBoxes(route))).toBe(true);
  });

  it('descends the far A Long ramp to the Sandbags floor', () => {
    const route = ROUTES_PACK_1.find(r => r.id === 'haven-a-defense')!;
    expect(getFloorElevationAt(route, 5, -19.5)).toBe(0);
    expect(getFloorElevationAt(route, 5, -24.2)).toBe(-0.75);
    const sandbags = route.angles.find(a => a.calloutEn === 'Sandbags')!;
    expect(sandbags.position[1]).toBe(-0.75);
    expect(sandbags.stance).toBe('head_glitch');
  });
});

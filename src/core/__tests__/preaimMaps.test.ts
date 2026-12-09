import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PreaimRouteBar } from '../../components/common/PreaimRouteBar';
import { DEFAULT_SETTINGS } from '../defaults';
import {
  computeIdealAimAnglesRad,
  computeRouteCoverBoxes,
  decomposePreaimError,
  evaluateOverPeekExposure,
  formatPreaimSideLabel,
  formatPreaimStanceLabel,
  getDefenderHeadPosition,
  getFloorElevationAt,
  getPlayerEyeAt,
  getPreaimMapById,
  getPreaimRouteById,
  getPreaimRoutesForMap,
  hasLineOfSight,
  PREAIM_MAPS,
  PREAIM_PLAYER_EYE_HEIGHT,
  PREAIM_ROUTES,
  segmentIntersectsAabb,
  type AabbBox,
} from '../preaimMaps';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';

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

describe('Valorant Multi-Map Pre-Aim Registry & Bilingual Metadata', () => {
  it('ships all 12 official Valorant maps and 30 Attack/Defense routes (15 Attack + 15 Defense)', () => {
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
    expect(PREAIM_ROUTES).toHaveLength(30);
    expect(PREAIM_ROUTES.filter((r) => r.side === 'attack')).toHaveLength(15);
    expect(PREAIM_ROUTES.filter((r) => r.side === 'defense')).toHaveLength(15);

    let totalAngles = 0;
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
        expect(route.angles.length).toBeGreaterThanOrEqual(6);
        expect(route.angles.length).toBeLessThanOrEqual(7);
        totalAngles += route.angles.length;
      }
    }

    expect(totalAngles).toBe(184);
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

    for (const route of PREAIM_ROUTES) {
      expect(HAS_HAN_REGEX.test(route.nameZh)).toBe(true);
      expect(HAS_HAN_REGEX.test(route.calloutZh)).toBe(true);
      expect(HAS_HAN_REGEX.test(route.summaryZh)).toBe(true);

      for (const enField of [route.nameEn, route.calloutEn, route.summaryEn]) {
        expect(enField.trim().length).toBeGreaterThan(2);
        expect(CJK_REGEX.test(enField)).toBe(false);
      }

      for (const wp of route.waypoints) {
        expect(HAS_HAN_REGEX.test(wp.nameZh)).toBe(true);
        expect(wp.nameEn.trim().length).toBeGreaterThan(2);
        expect(CJK_REGEX.test(wp.nameEn)).toBe(false);
      }

      for (const box of route.boxes) {
        if (box.labelEn) {
          expect(CJK_REGEX.test(box.labelEn)).toBe(false);
        }
      }

      for (const zone of route.floorZones) {
        if (zone.labelEn) {
          expect(CJK_REGEX.test(zone.labelEn)).toBe(false);
        }
      }

      for (const ramp of route.ramps) {
        if (ramp.labelEn) {
          expect(CJK_REGEX.test(ramp.labelEn)).toBe(false);
        }
      }

      for (const angle of route.angles) {
        expect(HAS_HAN_REGEX.test(angle.nameZh)).toBe(true);
        expect(HAS_HAN_REGEX.test(angle.calloutZh)).toBe(true);
        expect(HAS_HAN_REGEX.test(angle.tipZh)).toBe(true);

        for (const enField of [angle.nameEn, angle.calloutEn, angle.tipEn]) {
          expect(enField.trim().length).toBeGreaterThan(1);
          expect(CJK_REGEX.test(enField)).toBe(false);
        }
      }

      for (const probe of route.overPeekProbes) {
        expect(HAS_HAN_REGEX.test(probe.descriptionZh)).toBe(true);
        expect(CJK_REGEX.test(probe.descriptionEn)).toBe(false);
      }
    }
  });

  it('includes signature Valorant elevations (Heaven 2.5m/2.6m/2.65m, Sunken Pit, Sloped Ramp) and all 3 stances', () => {
    const stancesSeen = new Set<string>();
    for (const r of PREAIM_ROUTES) {
      for (const a of r.angles) stancesSeen.add(a.stance);
    }
    expect(stancesSeen).toEqual(new Set(['standing', 'crouch', 'head_glitch']));

    const ascentA = getPreaimRouteById('ascent-a-main');
    expect(ascentA.angles.some((a) => a.calloutEn === 'Heaven Rafters' && a.position[1] === 2.5)).toBe(true);
    expect(ascentA.angles.some((a) => a.calloutEn === 'Hell' && a.stance === 'head_glitch')).toBe(true);

    const ascentB = getPreaimRouteById('ascent-b-main');
    expect(ascentB.angles.some((a) => a.position[1] < -0.5)).toBe(true);

    const bindA = getPreaimRouteById('bind-a-short');
    expect(bindA.angles.some((a) => a.calloutEn === 'Heaven Tower' && a.position[1] === 2.6)).toBe(true);
    expect(bindA.angles.some((a) => a.calloutEn === 'Truck' && a.stance === 'head_glitch')).toBe(true);

    const havenA = getPreaimRouteById('haven-a-long');
    expect(havenA.ramps.length).toBeGreaterThanOrEqual(1);
    expect(havenA.angles.some((a) => a.calloutEn === 'Heaven Window' && a.position[1] === 2.65)).toBe(true);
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

  it('guarantees zero defender heads or player peek/spawn positions are embedded inside solid coverBoxes', () => {
    for (const route of PREAIM_ROUTES) {
      const coverBoxes = computeRouteCoverBoxes(route);
      expect(coverBoxes.length).toBeGreaterThan(4);

      // Player spawn clearance
      const [sx, sy, sz] = route.playerSpawn;
      expect(sy).toBeCloseTo(getFloorElevationAt(route, sx, sz), 4);
      for (const box of coverBoxes) {
        expect(horizDistToBox(sx, sz, box)).toBeGreaterThan(0.42);
      }

      // Waypoint floor heights & wall clearance
      for (const wp of route.waypoints) {
        const [wx, wy, wz] = wp.position;
        expect(wy).toBeCloseTo(getFloorElevationAt(route, wx, wz), 4);
        for (const box of coverBoxes) {
          expect(horizDistToBox(wx, wz, box)).toBeGreaterThan(0.35);
        }
      }

      // Defender head clearance (0.13m head sphere radius) & safe/peek spot clearance
      for (const angle of route.angles) {
        const head = getDefenderHeadPosition(angle);
        const expectedOffset = angle.stance === 'crouch' ? 1.08 : 1.56;
        expect(head.y).toBeCloseTo(angle.position[1] + expectedOffset, 5);

        for (const box of coverBoxes) {
          expect(
            pointInsideExpandedBox(head, box, 0.13),
            `Defender head ${angle.id} embedded in cover box on ${route.id}`,
          ).toBe(false);
          expect(
            horizDistToBox(angle.safePos[0], angle.safePos[2], box),
            `safePos of ${angle.id} collides with cover`,
          ).toBeGreaterThan(0.35);
          expect(
            horizDistToBox(angle.peekPos[0], angle.peekPos[2], box),
            `peekPos of ${angle.id} collides with cover`,
          ).toBeGreaterThan(0.35);
        }
      }
    }
  });

  it('verifies progressive sightline unlocking & tight-slice isolation across all 6 routes and all 40 angles', () => {
    for (const route of PREAIM_ROUTES) {
      const coverBoxes = computeRouteCoverBoxes(route);
      let prevWaypointIdx = 0;

      route.angles.forEach((angle, idx) => {
        expect(angle.order).toBe(idx + 1);
        expect(angle.waypointIndex).toBeGreaterThanOrEqual(prevWaypointIdx);
        expect(angle.waypointIndex).toBeLessThan(route.waypoints.length);
        prevWaypointIdx = angle.waypointIndex;

        const wp = route.waypoints[angle.waypointIndex];
        // Verify stepping from safePos to peekPos moves positively along waypoint.peekVector
        const stepX = angle.peekPos[0] - angle.safePos[0];
        const stepZ = angle.peekPos[2] - angle.safePos[2];
        const dot = stepX * wp.peekVector[0] + stepZ * wp.peekVector[2];
        expect(
          dot,
          `${angle.id} peek step should align with waypoint ${wp.id} peekVector`,
        ).toBeGreaterThan(0.2);

        const headPos = getDefenderHeadPosition(angle);
        const safeEye = getPlayerEyeAt(route, angle.safePos[0], angle.safePos[2]);
        const peekEye = getPlayerEyeAt(route, angle.peekPos[0], angle.peekPos[2]);

        // 1. MUST be occluded before peeking from safePos
        expect(
          hasLineOfSight(safeEye, headPos, coverBoxes),
          `Expected ${angle.id} (${route.id}) to be OCCLUDED from safePos`,
        ).toBe(false);

        // 2. MUST become visible when stepping out to peekPos
        expect(
          hasLineOfSight(peekEye, headPos, coverBoxes),
          `Expected ${angle.id} (${route.id}) to be VISIBLE from peekPos`,
        ).toBe(true);

        // 3. True 3D head-glitch check: head is visible, torso (baseY + 1.00m) is occluded by cover!
        if (angle.stance === 'head_glitch') {
          const chestPos = {
            x: angle.position[0],
            y: angle.position[1] + 1.0,
            z: angle.position[2],
          };
          expect(
            hasLineOfSight(peekEye, chestPos, coverBoxes),
            `Expected ${angle.id} torso to be occluded by head-glitch cover`,
          ).toBe(false);
        }

        // 4. Tight-slice discipline: when prior angles [0..idx-1] are cleared, tight peekPos exposes ONLY this angle!
        const remainingAngles = route.angles.slice(idx);
        const exposure = evaluateOverPeekExposure(peekEye, remainingAngles, coverBoxes);
        expect(
          exposure.exposedAngleIds,
          `Tight peek for ${angle.id} should isolate [${angle.id}] without over-peeking later angles`,
        ).toEqual([angle.id]);
        expect(exposure.isOverPeek).toBe(false);
      });
    }
  });

  it('triggers Over-Peek penalty (isOverPeek = true) when wide-swinging past cover into >= 2 uncleared angles', () => {
    for (const route of PREAIM_ROUTES) {
      const coverBoxes = computeRouteCoverBoxes(route);
      expect(route.overPeekProbes.length).toBeGreaterThanOrEqual(1);

      for (const probe of route.overPeekProbes) {
        const wideEye = getPlayerEyeAt(route, probe.wideFloorPos[0], probe.wideFloorPos[2]);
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

  it('interpolates walkable ramps and sunken pits smoothly with zero cliff discontinuities', () => {
    const havenA = getPreaimRouteById('haven-a-long');
    expect(getFloorElevationAt(havenA, 0, 0)).toBe(0);
    expect(getFloorElevationAt(havenA, 0, -10.6)).toBeCloseTo(0, 5);
    expect(getFloorElevationAt(havenA, 0, -11.8)).toBeCloseTo(0.475, 5);
    expect(getFloorElevationAt(havenA, 0, -13.0)).toBeCloseTo(0.95, 5);
    expect(getFloorElevationAt(havenA, 2.0, -14.5)).toBeCloseTo(0.95, 5);
    expect(getFloorElevationAt(havenA, 0, -17.1)).toBeCloseTo(0.475, 5);
    expect(getFloorElevationAt(havenA, 0, -19.0)).toBe(0);

    // Continuity sweep along z = +2 .. -22 in 0.1m increments (max step <= 0.06m)
    let prevY = getFloorElevationAt(havenA, 1.0, 2.0);
    for (let z = 1.9; z >= -22.0; z -= 0.1) {
      const curY = getFloorElevationAt(havenA, 1.0, z);
      expect(Math.abs(curY - prevY)).toBeLessThan(0.06);
      prevY = curY;
    }

    // Ascent B sunken site pit (-0.85m)
    const ascentB = getPreaimRouteById('ascent-b-main');
    expect(getFloorElevationAt(ascentB, 0, -15.5)).toBeCloseTo(0, 5);
    expect(getFloorElevationAt(ascentB, 0, -17.0)).toBeCloseTo(-0.425, 5);
    expect(getFloorElevationAt(ascentB, 0, -18.5)).toBeCloseTo(-0.85, 5);
    expect(getFloorElevationAt(ascentB, -1.0, -21.0)).toBeCloseTo(-0.85, 5);
  });

  it('builds and disposes headless Three.js greybox scenes cleanly for all 6 routes', () => {
    for (const route of PREAIM_ROUTES) {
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
    }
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
    expect(zhHtml).toContain('A 大进点');
    expect(zhHtml).toContain('教学模式');
    expect(zhHtml).toContain('考核模式');
    expect(zhHtml).toContain('4 / 7');
    expect(zhHtml).toContain('发电机侧 Generator');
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
    expect(enHtml).toContain('A Short Push');
    expect(enHtml).toContain('Teaching');
    expect(enHtml).toContain('Exam');
    expect(enHtml).toContain('3 / 6');
    expect(enHtml).toContain('Truck');
    expect(enHtml).toContain('H: -2.1°');
    expect(enHtml).toContain('V: +1.3°');
    expect(enHtml).toContain('OVER-PEEK (3 ANGLES)');
    expect(CJK_REGEX.test(enHtml)).toBe(false);
  });
});

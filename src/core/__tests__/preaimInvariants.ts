import { expect } from 'vitest';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { DEFAULT_SETTINGS } from '../defaults';
import {
  computeRouteCoverBoxes, evaluateOverPeekExposure, getDefenderHeadPosition,
  getFloorElevationAt, getPlayerEyeAt, hasLineOfSight, PREAIM_TORSO_PROBE_OFFSET,
  PREAIM_BOT_STANDING_HEAD_OFFSET, type PreaimMapRoute,
} from '../preaimMaps';

const cjk = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
function bilingual(zh: string, en: string) {
  expect(zh).toMatch(/[\u3400-\u9FFF]/);
  expect(en.trim().length).toBeGreaterThan(0);
  expect(en).not.toMatch(cjk);
}

type Point = { x: number; y: number; z: number };

export function headSamples(eye: Point, head: Point, lateral = 0.15, crown = 0.14): Point[] {
  const dx = head.x - eye.x, dz = head.z - eye.z;
  const length = Math.hypot(dx, dz);
  const sideX = dz * lateral / length, sideZ = -dx * lateral / length;
  return [head, { x: head.x + sideX, y: head.y, z: head.z + sideZ },
    { x: head.x - sideX, y: head.y, z: head.z - sideZ }, { ...head, y: head.y + crown }];
}

export function assertAuthenticRouteInvariants(route: PreaimMapRoute, minClearance = 0.40): void {
  expect(route.angles.length).toBeGreaterThanOrEqual(6);
  expect(route.angles.length).toBeLessThanOrEqual(8);
  const objects = [...route.angles, ...route.waypoints, ...route.floorZones, ...route.ramps,
    ...route.boxes, ...route.overPeekProbes, ...(route.roofRects ?? [])];
  expect(new Set(objects.map(o => o.id)).size).toBe(objects.length);

  bilingual(route.nameZh, route.nameEn);
  bilingual(route.calloutZh, route.calloutEn);
  bilingual(route.summaryZh, route.summaryEn);
  for (const item of [...route.boxes, ...route.floorZones, ...route.ramps]) {
    if (item.labelEn !== undefined || item.labelZh !== undefined) {
      bilingual(item.labelZh ?? '', item.labelEn ?? '');
    }
  }
  for (const box of route.boxes.filter(b => b.id.endsWith('-lintel'))) {
    expect(box.solidCover, box.id).toBe(true);
    expect(box.minimapRole, box.id).toBe('roof');
    const floor = getFloorElevationAt(route, box.center[0], box.center[2]);
    expect(box.center[1] - box.size[1] / 2 - floor + 1e-8, box.id).toBeGreaterThanOrEqual(2.35);
  }
  const boxes = computeRouteCoverBoxes(route);
  const checkFloor = ([x, y, z]: readonly number[]) => {
    expect(y).toBeCloseTo(getFloorElevationAt(route, x, z), 4);
    for (const box of boxes) {
      if (box.max.y <= y + 0.36 || box.min.y >= y + 1.72) continue;
      const dx = Math.max(0, box.min.x - x, x - box.max.x);
      const dz = Math.max(0, box.min.z - z, z - box.max.z);
      expect(Math.hypot(dx, dz) + 1e-8, route.id + ' clearance at ' + [x, y, z]).toBeGreaterThanOrEqual(minClearance);
    }
  };
  checkFloor(route.playerSpawn);
  for (const wp of route.waypoints) {
    bilingual(wp.nameZh, wp.nameEn);
    checkFloor(wp.position);
  }
  route.angles.forEach((angle, i) => {
    bilingual(angle.nameZh, angle.nameEn);
    bilingual(angle.calloutZh, angle.calloutEn);
    bilingual(angle.tipZh, angle.tipEn);
    expect(angle.order).toBe(i + 1);
    expect(angle.waypointIndex).toBeGreaterThanOrEqual(route.angles[i - 1]?.waypointIndex ?? 0);
    const wp = route.waypoints[angle.waypointIndex];
    expect(wp).toBeDefined();
    expect((angle.peekPos[0] - angle.safePos[0]) * wp.peekVector[0] +
      (angle.peekPos[2] - angle.safePos[2]) * wp.peekVector[2]).toBeGreaterThan(0);
    checkFloor(angle.safePos);
    checkFloor(angle.peekPos);
    const head = getDefenderHeadPosition(angle);
    for (const b of boxes) {
      const distance = Math.hypot(Math.max(0, b.min.x - head.x, head.x - b.max.x),
        Math.max(0, b.min.y - head.y, head.y - b.max.y), Math.max(0, b.min.z - head.z, head.z - b.max.z));
      expect(distance, angle.id + ' head clearance').toBeGreaterThanOrEqual(0.13);
    }
    const safe = getPlayerEyeAt(route, angle.safePos[0], angle.safePos[2]);
    const peek = getPlayerEyeAt(route, angle.peekPos[0], angle.peekPos[2]);
    for (const [j, defender] of route.angles.entries()) {
      if (j < i) continue;
      const target = getDefenderHeadPosition(defender);
      for (const eye of j === i ? [safe] : [safe, peek]) {
        expect(headSamples(eye, target).some(point => hasLineOfSight(eye, point, boxes)),
          `${angle.id} ${eye === safe ? 'safe' : 'peek'} exposes ${defender.id}`).toBe(false);
      }
    }
    expect(hasLineOfSight(peek, head, boxes), angle.id).toBe(true);
    expect(evaluateOverPeekExposure(peek, route.angles.slice(i), boxes).exposedAngleIds).toEqual([angle.id]);
    if (angle.stance === 'head_glitch') {
      expect(head.y).toBeCloseTo(angle.position[1] + PREAIM_BOT_STANDING_HEAD_OFFSET, 6);
      expect(hasLineOfSight(peek, { ...head, y: angle.position[1] + PREAIM_TORSO_PROBE_OFFSET }, boxes)).toBe(false);
    }
  });
  expect(route.overPeekProbes.length).toBeGreaterThan(0);
  for (const probe of route.overPeekProbes) {
    bilingual(probe.descriptionZh, probe.descriptionEn);
    const [x, , z] = probe.wideFloorPos;
    expect(evaluateOverPeekExposure(getPlayerEyeAt(route, x, z),
      route.angles.slice(probe.unclearedStartIndex), boxes).count).toBeGreaterThanOrEqual(2);
  }
  const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
  try {
    expect(scene.coverBoxes.map(b => [b.min.toArray(), b.max.toArray()])).toEqual(
      boxes.map(b => [[b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z]]));
  } finally {
    scene.dispose();
  }
}

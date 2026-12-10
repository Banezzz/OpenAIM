import { expect } from 'vitest';
import { Vector3 } from 'three';
import { AimEngine } from '../../engine/AimEngine';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { DEFAULT_SETTINGS } from '../defaults';
import {
  coverFootprintDistance, computeRouteCoverBoxes, evaluateOverPeekExposure, getDefenderHeadPosition,
  getFloorElevationAt, getPreaimFloorSurface, getPreaimSupportElevationAt, getPreaimVoidBarriers, getPlayerEyeAt, hasWalkableFloorAt, hasLineOfSight, PREAIM_TORSO_PROBE_OFFSET,
  PREAIM_BOT_STANDING_HEAD_OFFSET, type PreaimMapRoute, type AabbLike, type Vec3Like, toVec3Obj,
} from '../preaimMaps';

const cjk = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
function bilingual(zh: string, en: string) {
  expect(zh).toMatch(/[\u3400-\u9FFF]/);
  expect(zh).not.toMatch(/[A-Za-z]{2,}/);
  expect(en.trim().length).toBeGreaterThan(0);
  expect(en).not.toMatch(cjk);
}

type Point = { x: number; y: number; z: number };

/** Drive the engine's walking physics against the rendered scene's cover without starting WebGL. */
export function walkPreaimPath(route: PreaimMapRoute, start: readonly number[], path: readonly (readonly [number, number])[]) {
  const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
  const position = new Vector3(start[0], start[1], start[2]);
  const binds = DEFAULT_SETTINGS.controls.keybinds;
  const pressedKeys = new Set([binds.forward, binds.walk]);
  const engine = Object.assign(Object.create(AimEngine.prototype), {
    settings: DEFAULT_SETTINGS, scenario: { allowPlayerMove: true, arena: 'preaim_corridor' },
    sceneBuilder: { getCoverBoxes: () => scene.coverBoxes, getActivePreaimRoute: () => route },
    playerPos: position, playerVel: new Vector3(), playerGrounded: true, pressedKeys,
    currentEyeY: 1.58, footprintNormal: { x: 0, z: 0 }, footstepAccumDist: 0,
    preaimRecorderDraft: { active: false, stance: 'standing', botPos: null, safePos: null },
  });
  try {
    for (const [x, z] of path) {
      for (let frame = 0; frame < 1200 && Math.hypot(x - position.x, z - position.z) > 0.05; frame++) {
        engine.yawRad = Math.atan2(position.x - x, position.z - z);
        engine.updatePlayerMovement(1 / 60);
      }
      expect(Math.hypot(x - position.x, z - position.z), route.id + ' walk to ' + [x, z]).toBeLessThanOrEqual(0.05);
    }
    pressedKeys.clear();
    for (let frame = 0; frame < 60; frame++) engine.updatePlayerMovement(1 / 60);
    return position;
  } finally { scene.dispose(); }
}

// Intersect the segment with each face half-space independently of the runtime slab code.
export function verifySegmentHitsCover(from: Vec3Like, to: Vec3Like, box: AabbLike): boolean {
  const a = toVec3Obj(from), b = toVec3Obj(to);
  const faceDistances = (p: Point) => {
    let { min, max } = box;
    if (box.center && box.halfSize && box.yawRad) {
      const dx = p.x - box.center.x, dz = p.z - box.center.z;
      const c = Math.cos(box.yawRad), s = Math.sin(box.yawRad);
      p = { x: dx * c - dz * s, y: p.y - box.center.y, z: dx * s + dz * c };
      max = box.halfSize;
      min = { x: -max.x, y: -max.y, z: -max.z };
    }
    const faces = [p.x - min.x, max.x - p.x, p.y - min.y, max.y - p.y, p.z - min.z, max.z - p.z];
    if (box.octagonalCut) {
      for (const x of [p.x - min.x, max.x - p.x]) {
        for (const z of [p.z - min.z, max.z - p.z]) faces.push(x + z - box.octagonalCut);
      }
    }
    return faces;
  };
  const starts = faceDistances(a), ends = faceDistances(b);
  let enter = 1e-4, exit = 1 - enter;
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i], end = ends[i];
    if (start < 0 && end < 0) return false;
    if (start < 0) enter = Math.max(enter, start / (start - end));
    if (end < 0) exit = Math.min(exit, start / (start - end));
  }
  return enter <= exit;
}

export function headSamples(eye: Point, head: Point): Point[] {
  const dx = head.x - eye.x, dz = head.z - eye.z;
  const length = Math.hypot(dx, dz);
  const offsets = [-0.15, -0.12, -0.09, -0.06, -0.03, 0, 0.03, 0.06, 0.09, 0.12, 0.15].map(x => [x, 0]);
  offsets.push([-0.12, 0.06], [0.12, 0.06], [-0.08, 0.11], [0.08, 0.11],
    [0, 0.15], [-0.09, -0.08], [0.09, -0.08], [0, -0.10]);
  return offsets.map(([x, y]) => ({ x: head.x + x * dz / length, y: head.y + y, z: head.z - x * dx / length }));
}

export function assertAuthenticRouteInvariants(route: PreaimMapRoute, minClearance = 0.43): void {
  expect(route.angles.length).toBeGreaterThanOrEqual(10);
  expect(route.angles.length).toBeLessThanOrEqual(16);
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
    const floor = getFloorElevationAt(route, box.center[0], box.center[2], box.center[1] - box.size[1] / 2);
    expect(box.center[1] - box.size[1] / 2 - floor + 1e-8, box.id).toBeGreaterThanOrEqual(2.35);
  }
  const boxes = computeRouteCoverBoxes(route);
  const obstacles = [...boxes, ...getPreaimVoidBarriers(route)];
  const checkClearance = ([x, y, z]: readonly number[], radius: number) => {
    let minClear = Infinity;
    for (const box of obstacles) {
      if (box.max.y <= y + 0.36 || box.min.y >= y + 1.72) continue;
      const d = coverFootprintDistance(box, x, z) + 1e-8;
      if (d < minClear) minClear = d;
    }
    expect(minClear, route.id + ' clearance at ' + [x, y, z]).toBeGreaterThanOrEqual(radius);
  };
  const checkFloor = (position: readonly number[]) => {
    const [x, y, z] = position;
    expect(y).toBeCloseTo(getFloorElevationAt(route, x, z, y), 4);
    checkClearance(position, minClearance);
  };
  if (route.side === 'attack') {
    const [x, y, z] = route.playerSpawn;
    const surface = getPreaimFloorSurface(route, x, z, y);
    expect(Boolean(surface && 'plantZone' in surface && surface.plantZone), route.id + ' attack spawn outside plantZone').toBe(false);
  }
  for (const anchor of route.anchorControlPoints ?? []) {
    const [x, y, z] = anchor.position;
    const label = route.id + ' anchor ' + anchor.callout;
    expect(hasWalkableFloorAt(route, x, z), label + ' walkable').toBe(true);
    expect(Math.abs(getFloorElevationAt(route, x, z, y) - y), label + ' elevation').toBeLessThanOrEqual(0.25);
    checkClearance(anchor.position, 0.44);
    const name = anchor.callout.toLowerCase();
    for (const box of route.boxes) {
      if (box.labelEn?.toLowerCase() !== name) continue;
      expect(Math.hypot(box.center[0] - x, box.center[2] - z), box.id + ' distance to ' + name).toBeLessThanOrEqual(16);
      expect(Math.abs(box.center[1] - box.size[1] / 2 - y), box.id + ' elevation above ' + name).toBeLessThanOrEqual(2.2);
    }
    for (const angle of route.angles) {
      const callout = angle.calloutEn.toLowerCase();
      if (callout !== name && !callout.startsWith(name + ' ')) continue;
      const [ax, ay, az] = angle.position;
      expect(Math.hypot(ax - x, az - z), angle.id + ' distance to ' + name).toBeLessThanOrEqual(16);
      expect(Math.abs(ay - y), angle.id + ' elevation above ' + name).toBeLessThanOrEqual(2.85);
    }
  }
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
    const supportY = getPreaimSupportElevationAt(route, angle.position[0], angle.position[2], angle.position[1]);
    expect(Math.abs(angle.position[1] - supportY), angle.id + ' physical floor or crate-top support').toBeLessThanOrEqual(0.08);
    const head = getDefenderHeadPosition(angle);
    let minHeadDist = Infinity;
    for (const b of boxes) {
      const distance = Math.hypot(Math.max(0, coverFootprintDistance(b, head.x, head.z)),
        Math.max(0, b.min.y - head.y, head.y - b.max.y));
      if (distance < minHeadDist) minHeadDist = distance;
    }
    expect(minHeadDist, angle.id + ' head clearance').toBeGreaterThanOrEqual(0.13);
    const safe = getPlayerEyeAt(route, angle.safePos[0], angle.safePos[2], false, angle.safePos[1]);
    const peek = getPlayerEyeAt(route, angle.peekPos[0], angle.peekPos[2], false, angle.peekPos[1]);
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
  expect(
    route.angles.some(
      (a) => a.position[1] > getFloorElevationAt(route, a.position[0], a.position[2], a.position[1]) + 0.25,
    ),
    route.id + ' includes at least one elevated crate-top defender',
  ).toBe(true);
  expect(route.overPeekProbes.length).toBeGreaterThan(0);
  for (const probe of route.overPeekProbes) {
    bilingual(probe.descriptionZh, probe.descriptionEn);
    checkFloor(probe.wideFloorPos);
    const [x, y, z] = probe.wideFloorPos;
    expect(evaluateOverPeekExposure(getPlayerEyeAt(route, x, z, false, y),
      route.angles.slice(probe.unclearedStartIndex), boxes).count).toBeGreaterThanOrEqual(2);
  }
  const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
  try {
    expect(scene.coverBoxes.map(b => [b.min.toArray(), b.max.toArray(), b.octagonalCut, b.yawRad, b.center, b.halfSize])).toEqual(
      boxes.map(b => [[b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z], b.octagonalCut, b.yawRad, b.center, b.halfSize]));
  } finally {
    scene.dispose();
  }
}

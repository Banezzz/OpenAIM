import { createArchwayPortalBoxes, createOctagonalPillarBoxes } from './preaimTypes';
import type { PreaimFloorZoneSpec, PreaimRampSpec, PreaimRoofRectSpec, Vec3Tuple } from './preaimTypes';
import type { AppLanguage } from './types';
import type {
  PreaimSide as PreaimRouteSide,
  PreaimStance,
  Vec3Like,
  AabbLike,
  AabbBox,
  PreaimBoxSpec,
  PreaimDefenderAngle,
  PreaimArenaBounds,
  OverPeekEvaluation,
  PreaimMapMeta,
  PreaimMapRoute,
} from './preaimTypes';
export type {
  PreaimSide as PreaimRouteSide,
  PreaimStance,
  Vec3Tuple,
  SpawnPoseTuple,
  Vec3Like,
  AabbLike,
  AabbBox,
  PreaimBoxKind,
  PreaimBoxSpec,
  PreaimRampSpec,
  PreaimFloorZoneSpec,
  PreaimWaypoint,
  PreaimDefenderAngle,
  PreaimOverPeekProbe,
  PreaimArenaBounds,
  OverPeekEvaluation,
} from './preaimTypes';
import {
  PREAIM_PLAYER_EYE_HEIGHT as PREAIM_PACK3_PLAYER_EYE_HEIGHT,
  PREAIM_PLAYER_CROUCH_EYE_HEIGHT as PREAIM_PACK3_PLAYER_CROUCH_EYE_HEIGHT,
  PREAIM_BOT_STANDING_HEAD_OFFSET as PREAIM_PACK3_BOT_STANDING_HEAD_OFFSET,
  PREAIM_BOT_CROUCH_HEAD_OFFSET as PREAIM_PACK3_BOT_CROUCH_HEAD_OFFSET,
} from './preaimTypes';
export {
  PREAIM_PLAYER_EYE_HEIGHT as PREAIM_PACK3_PLAYER_EYE_HEIGHT,
  PREAIM_PLAYER_CROUCH_EYE_HEIGHT as PREAIM_PACK3_PLAYER_CROUCH_EYE_HEIGHT,
  PREAIM_BOT_STANDING_HEAD_OFFSET as PREAIM_PACK3_BOT_STANDING_HEAD_OFFSET,
  PREAIM_BOT_CROUCH_HEAD_OFFSET as PREAIM_PACK3_BOT_CROUCH_HEAD_OFFSET,
  PREAIM_HEAD_GLITCH_WALL_HEIGHT as PREAIM_PACK3_HEAD_GLITCH_WALL_HEIGHT,
  PREAIM_PLAYER_RADIUS as PREAIM_PACK3_PLAYER_RADIUS,
} from './preaimTypes';

export type PreaimPack3MapId = 'fracture' | 'pearl' | 'lotus';

export type PreaimPack3RouteId =
  | 'fracture-a-attack'
  | 'fracture-b-defense'
  | 'pearl-b-attack'
  | 'pearl-a-defense'
  | 'lotus-a-attack'
  | 'lotus-c-defense';

export interface PreaimShardMapMeta extends PreaimMapMeta {
  id: PreaimPack3MapId;
  routeIds: readonly PreaimPack3RouteId[];
}

export interface PreaimShardRoute extends PreaimMapRoute {
  id: PreaimPack3RouteId;
  mapId: PreaimPack3MapId;
}

// ============================================================================
// Pure Coordinate, Elevation & Kay-Kajiya Slab Sightline Helpers
// ============================================================================

function toVec3Obj(v: Vec3Like): { x: number; y: number; z: number } {
  if (Array.isArray(v)) {
    return { x: v[0], y: v[1], z: v[2] };
  }
  const obj = v as { readonly x: number; readonly y: number; readonly z: number };
  return { x: obj.x, y: obj.y, z: obj.z };
}

function normalizeZero(v: number): number {
  return Math.abs(v) < 1e-12 ? 0 : v;
}

function facingToward(
  targetBasePos: readonly [number, number, number],
  peekPos: readonly [number, number, number],
): number {
  const dx = peekPos[0] - targetBasePos[0];
  const dz = peekPos[2] - targetBasePos[2];
  return Math.round(Math.atan2(dx, dz) * 10000) / 10000;
}

export function getDefenderHeadOffsetY(stance: PreaimStance): number {
  return stance === 'crouch'
    ? PREAIM_PACK3_BOT_CROUCH_HEAD_OFFSET
    : PREAIM_PACK3_BOT_STANDING_HEAD_OFFSET;
}

export function getDefenderHeadPosition(angle: PreaimDefenderAngle): {
  x: number;
  y: number;
  z: number;
} {
  return {
    x: angle.position[0],
    y: angle.position[1] + getDefenderHeadOffsetY(angle.stance),
    z: angle.position[2],
  };
}

export function getFloorElevationAt(route: Pick<PreaimShardRoute, 'ramps' | 'floorZones' | 'baseFloorY'>, x: number, z: number): number {
  for (let i = 0; i < route.ramps.length; i++) {
    const r = route.ramps[i];
    if (x >= r.xRange[0] && x <= r.xRange[1] && z >= r.zRange[0] && z <= r.zRange[1]) {
      if (r.slopeAxis === 'z') {
        const span = r.zRange[1] - r.zRange[0];
        const t = span > 1e-6 ? Math.max(0, Math.min(1, (z - r.zRange[0]) / span)) : 0;
        return normalizeZero(r.yAtMin + t * (r.yAtMax - r.yAtMin));
      }
      const span = r.xRange[1] - r.xRange[0];
      const t = span > 1e-6 ? Math.max(0, Math.min(1, (x - r.xRange[0]) / span)) : 0;
      return normalizeZero(r.yAtMin + t * (r.yAtMax - r.yAtMin));
    }
  }

  for (let i = route.floorZones.length - 1; i >= 0; i--) {
    const zf = route.floorZones[i];
    if (x >= zf.xRange[0] && x <= zf.xRange[1] && z >= zf.zRange[0] && z <= zf.zRange[1]) {
      return normalizeZero(zf.elevationY);
    }
  }

  return normalizeZero(route.baseFloorY);
}

export function getPlayerEyeAt(
  route: PreaimShardRoute,
  x: number,
  z: number,
  crouched = false,
): { x: number; y: number; z: number } {
  const floorY = getFloorElevationAt(route, x, z);
  return {
    x,
    y:
      floorY +
      (crouched ? PREAIM_PACK3_PLAYER_CROUCH_EYE_HEIGHT : PREAIM_PACK3_PLAYER_EYE_HEIGHT),
    z,
  };
}

export function isSolidCoverBox(spec: PreaimBoxSpec): boolean {
  if (typeof spec.solidCover === 'boolean') {
    return spec.solidCover;
  }
  return spec.kind !== 'trim' && spec.kind !== 'railing';
}

export function computeRouteCoverBoxes(route: PreaimShardRoute): AabbBox[] {
  const out: AabbBox[] = [];
  for (let i = 0; i < route.boxes.length; i++) {
    const b = route.boxes[i];
    if (!isSolidCoverBox(b)) continue;
    const hx = b.size[0] * 0.5;
    const hy = b.size[1] * 0.5;
    const hz = b.size[2] * 0.5;
    out.push({
      min: { x: b.center[0] - hx, y: b.center[1] - hy, z: b.center[2] - hz },
      max: { x: b.center[0] + hx, y: b.center[1] + hy, z: b.center[2] + hz },
    });
  }
  return out;
}

/**
 * Exact 3D Kay-Kajiya slab-method line segment `[p0, p1]` vs AABB intersection check.
 */
export function segmentIntersectsAabb(
  p0: Vec3Like,
  p1: Vec3Like,
  box: AabbLike,
  endpointEpsilon = 0,
): boolean {
  const a = toVec3Obj(p0);
  const b = toVec3Obj(p1);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;

  const eps = Math.max(0, Math.min(0.49, endpointEpsilon));
  let tMin = eps;
  let tMax = 1 - eps;

  if (Math.abs(dx) < 1e-9) {
    if (a.x < box.min.x || a.x > box.max.x) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (box.min.x - a.x) * inv;
    let t2 = (box.max.x - a.x) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  if (Math.abs(dy) < 1e-9) {
    if (a.y < box.min.y || a.y > box.max.y) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (box.min.y - a.y) * inv;
    let t2 = (box.max.y - a.y) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-9) {
    if (a.z < box.min.z || a.z > box.max.z) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (box.min.z - a.z) * inv;
    let t2 = (box.max.z - a.z) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  return tMax >= tMin;
}

export function hasLineOfSight(
  eyePos: Vec3Like,
  targetHeadPos: Vec3Like,
  coverBoxes: readonly AabbLike[],
): boolean {
  const e = toVec3Obj(eyePos);
  const t = toVec3Obj(targetHeadPos);
  const distSq = (t.x - e.x) ** 2 + (t.y - e.y) ** 2 + (t.z - e.z) ** 2;
  const eps = distSq > 1e-4 ? 1e-4 : 0;

  for (let i = 0; i < coverBoxes.length; i++) {
    if (segmentIntersectsAabb(e, t, coverBoxes[i], eps)) {
      return false;
    }
  }
  return true;
}

export function evaluateOverPeekExposure(
  eyePos: Vec3Like,
  activeAngles: ReadonlyArray<PreaimDefenderAngle & { readonly cleared?: boolean }>,
  coverBoxes: readonly AabbLike[],
): OverPeekEvaluation {
  const exposedAngleIds: string[] = [];
  for (let i = 0; i < activeAngles.length; i++) {
    const angle = activeAngles[i];
    if (angle.cleared === true) continue;
    const headPos = getDefenderHeadPosition(angle);
    if (hasLineOfSight(eyePos, headPos, coverBoxes)) {
      exposedAngleIds.push(angle.id);
    }
  }
  return {
    exposedAngleIds,
    count: exposedAngleIds.length,
    isOverPeek: exposedAngleIds.length >= 2,
  };
}

export function formatPack3RouteSideLabel(side: PreaimRouteSide, lang: AppLanguage): string {
  if (lang === 'en-US') {
    return side === 'attack' ? 'Attack Entry' : 'Defense & Retake';
  }
  return side === 'attack' ? '进攻清点' : '防守回防';
}

export function formatPack3StanceLabel(stance: PreaimStance, lang: AppLanguage): string {
  if (lang === 'en-US') {
    switch (stance) {
      case 'standing':
        return 'Standing';
      case 'crouch':
        return 'Crouch';
      case 'head_glitch':
        return 'Head-Glitch';
    }
  }
  switch (stance) {
    case 'standing':
      return '站姿直架';
    case 'crouch':
      return '蹲姿反架';
    case 'head_glitch':
      return '头皮位';
  }
}

// ============================================================================
// Shard 3 Map Metadata (Fracture, Pearl, Lotus)
// ============================================================================

export const MAP_META_PACK_3: readonly PreaimShardMapMeta[] = [
  {
    id: 'fracture',
    nameZh: '裂变峡谷',
    nameEn: 'Fracture',
    regionZh: '美国新墨西哥州 · 双生峡谷对撞设施',
    regionEn: 'Santa Fe, New Mexico, USA',
    accentHex: '#F97316',
    crateHex: '#C2410C',
    routeIds: ['fracture-a-attack', 'fracture-b-defense'],
  },
  {
    id: 'pearl',
    nameZh: '深海明珠',
    nameEn: 'Pearl',
    regionZh: '葡萄牙里斯本 · 海底穹顶都市',
    regionEn: 'Lisbon, Portugal',
    accentHex: '#06B6D4',
    crateHex: '#0E7490',
    routeIds: ['pearl-b-attack', 'pearl-a-defense'],
  },
  {
    id: 'lotus',
    nameZh: '莲华古城',
    nameEn: 'Lotus',
    regionZh: '印度西高止山脉 · 旋转石门遗迹',
    regionEn: 'Western Ghats, India',
    accentHex: '#F43F5E',
    crateHex: '#BE185D',
    routeIds: ['lotus-a-attack', 'lotus-c-defense'],
  },
] as const;

function createPerimeterWalls(prefix: string, bounds: PreaimArenaBounds): PreaimBoxSpec[] {
  const w = bounds.xMax - bounds.xMin;
  const d = bounds.zMax - bounds.zMin;
  const h = bounds.ceilingY;
  const cx = (bounds.xMin + bounds.xMax) * 0.5;
  const cz = (bounds.zMin + bounds.zMax) * 0.5;
  const t = 0.6;
  return [
    {
      id: `${prefix}-bound-back`,
      kind: 'wall',
      center: [cx, h * 0.5, bounds.zMin - t * 0.5],
      size: [w + t * 2, h, t],
      solidCover: true,
    },
    {
      id: `${prefix}-bound-rear`,
      kind: 'wall',
      center: [cx, h * 0.5, bounds.zMax + t * 0.5],
      size: [w + t * 2, h, t],
      solidCover: true,
    },
    {
      id: `${prefix}-bound-left`,
      kind: 'wall',
      center: [bounds.xMin - t * 0.5, h * 0.5, cz],
      size: [t, h, d],
      solidCover: true,
    },
    {
      id: `${prefix}-bound-right`,
      kind: 'wall',
      center: [bounds.xMax + t * 0.5, h * 0.5, cz],
      size: [t, h, d],
      solidCover: true,
    },
  ];
}

type Range = readonly [number, number];
type XZ = readonly [x: number, z: number];
interface Slice {
  id: string;
  target: readonly [nameEn: string, nameZh: string, stance: PreaimStance, feet: Vec3Tuple];
  approach: readonly [nameEn: string, nameZh: string, safe: XZ, peek: XZ];
  tip: readonly [en: string, zh: string];
}
type RoutePlan = Pick<PreaimShardRoute,
  'id' | 'mapId' | 'side' | 'nameEn' | 'nameZh' | 'summaryEn' | 'summaryZh' | 'playerSpawn' |
  'boxes' | 'ramps' | 'floorZones' | 'roofRects'> & {
  slices: readonly Slice[];
  wideSwings: readonly (readonly [start: number, position: XZ, alsoExposed: number])[];
};

function zone(id: string, xRange: Range, zRange: Range, elevationY: number,
  labelEn: string, labelZh: string, surfaceHex?: string): PreaimFloorZoneSpec {
  return { id, xRange, zRange, elevationY, walkable: true, labelEn, labelZh, surfaceHex };
}

function ramp(id: string, xRange: Range, zRange: Range, yAtMin: number, yAtMax: number,
  labelEn: string, labelZh: string, slopeAxis: 'x' | 'z' = 'z'): PreaimRampSpec {
  return { id, slopeAxis, xRange, zRange, yAtMin, yAtMax, labelEn, labelZh };
}

function roof(id: string, xRange: Range, zRange: Range, bottomY: number,
  surface: PreaimRoofRectSpec['surface']): PreaimRoofRectSpec {
  return { id, xRange, zRange, bottomY, surface, thickness: 0.2 };
}

// Author structural sections from their bottom face, including suspended decks.
function block(id: string, kind: PreaimBoxSpec['kind'], base: Vec3Tuple, size: Vec3Tuple,
  details: Partial<Pick<PreaimBoxSpec, 'labelZh' | 'labelEn' | 'surface' | 'accentHex' |
    'visualArchetype' | 'minimapRole'>> = {}): PreaimBoxSpec {
  return { id, kind, center: [base[0], base[1] + size[1] / 2, base[2]], size, ...details };
}

function buildRoute({ slices, wideSwings, ...plan }: RoutePlan): PreaimShardRoute {
  const terrain = { ...plan, baseFloorY: 0 };
  const floor = ([x, z]: XZ): Vec3Tuple => [x, getFloorElevationAt(terrain, x, z), z];
  const arenaBounds = { xMin: -9.5, xMax: 9.5, zMin: -28, zMax: 5.5, ceilingY: 6.8 };
  const angles = slices.map(({ id, target, approach, tip }, i) => {
    const [nameEn, nameZh, stance, position] = target;
    const [, , safe, peek] = approach;
    const [tipEn, tipZh] = tip;
    const peekPos = floor(peek);
    return {
      id, order: i + 1, waypointIndex: i,
      nameEn, nameZh, calloutEn: nameEn, calloutZh: nameZh, stance, position,
      safePos: floor(safe), peekPos, facingYawRad: facingToward(position, peekPos), tipEn, tipZh,
    };
  });
  const waypoints = angles.map((angle, index) => {
    const dx = angle.peekPos[0] - angle.safePos[0];
    const dz = angle.peekPos[2] - angle.safePos[2];
    const length = Math.hypot(dx, dz);
    const [nameEn, nameZh] = slices[index].approach;
    return {
      id: plan.id + '-wp-' + index, index, nameEn, nameZh,
      position: angle.safePos, radius: 0.75, guideYawRad: Math.atan2(-dx, -dz),
      peekVector: [dx / length, 0, dz / length] as Vec3Tuple,
    };
  });
  return {
    ...terrain, environment: 'open_sky', arenaBounds,
    accentHex: MAP_META_PACK_3.find(m => m.id === plan.mapId)!.accentHex,
    boxes: [...createPerimeterWalls(plan.id, arenaBounds), ...plan.boxes], angles, waypoints,
    calloutEn: angles.map(a => a.nameEn).join(' -> '), calloutZh: angles.map(a => a.nameZh).join(' → '),
    overPeekProbes: wideSwings.map(([start, pos, alsoExposed], i) => ({
      id: plan.id + '-wide-' + i, unclearedStartIndex: start, wideFloorPos: floor(pos),
      descriptionEn: 'Swinging past ' + angles[start].nameEn + ' also exposes ' + angles[alsoExposed].nameEn + '.',
      descriptionZh: '清理' + angles[start].nameZh + '时继续拉出，还会暴露给' + angles[alsoExposed].nameZh + '。',
    })),
  };
}

const fractureA = buildRoute({
  id: 'fracture-a-attack', mapId: 'fracture', side: 'attack',
  nameEn: 'A Hall to the reactor', nameZh: '从 A 厅进入反应堆',
  summaryEn: 'Use the sand window in Hall, then cross the hydraulic door to clear both levels of the reactor.',
  summaryZh: '先从大厅侧窗看向沙地，再穿过液压门，依次清理反应堆上下层。',
  playerSpawn: [5.9, 0, 3.4, 0],
  floorZones: [
    zone('a-hall', [2, 8.2], [-7, 4.5], 0, 'A Hall', 'A 大厅'),
    zone('a-main-deck', [1.4, 5.8], [-9.4, -7.5], 0.45, 'A Main', 'A 大平台'),
    zone('a-sand', [-8.5, -4], [-16, -12.5], -0.35, 'Sand', '沙地'),
    zone('a-drop', [2.2, 6.8], [-26, -22.5], 2.35, 'Drop', '卫星掉落高台'),
  ],
  ramps: [
    ramp('hall-threshold', [1.4, 5.8], [-7.5, -5.6], 0.45, 0, 'Door threshold', '液压门门槛'),
    ramp('main-descent', [1.4, 5.8], [-11.2, -9.4], 0, 0.45, 'Main apron', '平台缓坡'),
    ramp('sand-descent', [-8.5, -4], [-12.5, -10.6], -0.35, 0, 'Sand entry', '沙地入口'),
  ],
  roofRects: [roof('hall-roof', [2, 8.2], [-7, 4.5], 3.75, 'metal'),
    roof('ropes-roof', [-8.5, -4], [-19.5, -14.5], 5.65, 'metal')],
  boxes: [
    block('hall-service-locker', 'crate', [6.45, 0, -1.6], [2.9, 3.15, 1.35], { surface: 'metal' }),
    block('hall-east', 'wall', [8.2, 0, -1.2], [0.35, 3.75, 11.8]),
    block('hall-rear', 'wall', [5.1, 0, 4.52], [6.4, 3.75, 0.28]),
    block('hall-window-rear', 'wall', [2, 0, 2.5], [0.35, 3.75, 4]),
    block('hall-window-front', 'wall', [2, 0, -5.3], [0.35, 3.75, 3.4]),
    block('hall-window-sill', 'wall', [2, 0, -1.55], [0.35, 0.85, 4.1], { visualArchetype: 'window_sill' }),
    ...createArchwayPortalBoxes({ id: 'hydraulic-door', origin: [4, 0.45, -7.3],
      openingWidth: 3.6, wallWidth: 1.9, clearance: 3.2, surface: 'metal', accentHex: '#EA580C' })
      .map(b => ({ ...b, visualArchetype: 'blast_door' as const })),
    block('sand-parapet', 'head_glitch', [-6.1, -0.35, -13.6], [3.7, 1.4, 0.55], { surface: 'concrete' }),
    block('ropes-deck', 'platform', [-6.25, 2.25, -17], [4.5, 0.2, 5], { visualArchetype: 'catwalk_deck', minimapRole: 'elevated' }),
    block('ropes-bridge', 'platform', [-3.4, 2.25, -17.6], [1.2, 0.2, 2.1], { visualArchetype: 'catwalk_deck' }),
    block('ropes-back', 'wall', [-6.25, 2.45, -19.45], [4.5, 3.2, 0.25]),
    block('ropes-west', 'wall', [-8.45, 2.45, -17], [0.25, 3.2, 5]),
    block('reactor-mezzanine', 'platform', [-0.2, 2.25, -18], [5.2, 0.2, 7], {
      surface: 'metal', visualArchetype: 'catwalk_deck', minimapRole: 'elevated', labelEn: 'Top Site', labelZh: '反应堆上层' }),
    block('reactor-west', 'wall', [-2.65, 0, -19.3], [0.3, 2.25, 4.4]),
    block('reactor-pier', 'pillar', [1.95, 0, -14.95], [0.85, 2.25, 0.85]),
    block('default-reactor', 'radianite', [2.9, 0, -17.2], [1.9, 2.1, 2], { visualArchetype: 'radianite_stack' }),
    block('reactor-upper-east', 'wall', [2.3, 2.45, -16.8], [0.32, 2.55, 4.6], { surface: 'metal' }),
    block('reactor-upper-sill', 'wall', [-0.6, 2.45, -14.65], [4.3, 1.05, 0.3], { visualArchetype: 'window_sill' }),
    block('drop-bulkhead', 'wall', [4.5, 0, -22.67], [4.6, 2.35, 0.34], { surface: 'concrete' }),
    block('drop-frame', 'wall', [5.5, 2.35, -22.8], [2.6, 2.6, 0.4], { surface: 'metal' }),
    block('drop-return', 'wall', [6.65, 2.35, -24.3], [0.3, 2.5, 3.6]),
  ],
  slices: [
    {
      id: 'fracture-a-5-sand',
      target: ['Sand parapet', '沙地矮墙', 'head_glitch', [-6.4, -0.35, -14.55]],
      approach: ['Hall service locker', '大厅设备柜', [6, 1.5], [5, 1.5]],
      tip: ['Find the top of the parapet through the Hall cutout.', '从大厅侧窗找到沙地矮墙上沿。'],
    },
    {
      id: 'fracture-a-2-door',
      target: ['Hydraulic door', '液压门外侧', 'crouch', [6.5, 0, -8.6]],
      approach: ['Door approach', '液压门内侧', [3.5, -3.5], [3, -4]],
      tip: ['Lower the crosshair as the orange jamb clears.', '越过橙色门柱时压低准星。'],
    },
    {
      id: 'fracture-a-under',
      target: ['Under site', '反应堆下层', 'crouch', [-1.65, 0, -18.6]],
      approach: ['Main ramp foot', 'A 大坡脚', [5, -11], [4.5, -10.5]],
      tip: ['Look beneath the mezzanine beside its front pier.', '从前柱旁看向夹层下方。'],
    },
    {
      id: 'fracture-a-3-ropes',
      target: ['Ropes room', '绳索上层', 'standing', [-6, 2.45, -16.8]],
      approach: ['Main apron', 'A 大坡面', [4, -10.5], [2.5, -10.5]],
      tip: ['Lift to the room beneath the metal canopy.', '抬枪看向金属顶棚下的绳索房。'],
    },
    {
      id: 'fracture-a-top',
      target: ['Top site', '反应堆上层', 'standing', [-1.85, 2.45, -19.4]],
      approach: ['Reactor approach', '反应堆前场', [3, -11], [4.5, -11]],
      tip: ['Raise the crosshair above the edge of the upper deck.', '沿二层平台边缘抬起准星。'],
    },
    {
      id: 'fracture-a-4-drop',
      target: ['Dish drop', '卫星掉落点', 'standing', [4.5, 2.35, -24]],
      approach: ['Behind Default', '默认箱后侧', [4.5, -19.5], [3, -19.5]],
      tip: ['Clear the rear ledge beyond the reactor crate.', '越过反应箱检查后方高台。'],
    },
  ],
  wideSwings: [[0, [4.5, 1.5], 3], [2, [3.75, -9.75], 3]],
});

const fractureB = buildRoute({
  id: 'fracture-b-defense', mapId: 'fracture', side: 'defense',
  nameEn: 'B Tower balcony retake', nameZh: '从 B 塔阳台回防',
  summaryEn: 'Climb from Canteen into Tower and descend past the turbine to the split between Arcade and Tree.',
  summaryZh: '从食堂登塔，经阳台下坡绕过涡轮，清理游乐场和大树分岔口。',
  playerSpawn: [5.6, 0.75, 3.7, 0],
  floorZones: [
    zone('canteen', [2.4, 7.8], [1.5, 5], 0.75, 'B Canteen', 'B 食堂'),
    zone('tower-room', [1.2, 7.8], [-6, -1.5], 1.55, 'B Tower', 'B 高塔'),
    zone('tower-underpass', [1.2, 4.5], [-8.4, -6], -1.1, 'Under balcony', '阳台下层'),
    zone('main-tunnel', [-8.6, -4.2], [-20.5, -17], -1.1, 'B Main tunnel', 'B 大隧道'),
    zone('arcade-terrace', [3.8, 8.6], [-24, -14], 0.65, 'Arcade terrace', '游乐场露台'),
  ],
  ramps: [
    ramp('canteen-up', [2.4, 7.8], [-1.5, 1.5], 1.55, 0.75, 'Tower entrance', '高塔入口'),
    ramp('balcony-down', [4.5, 7.8], [-11.5, -6], 0, 1.55, 'Balcony ramp', '阳台外坡'),
    ramp('underpass-up', [1.2, 4.5], [-12.8, -8.4], 0, -1.1, 'Lower passage', '下层通道'),
    ramp('main-stairs', [-8.6, -6.4], [-17, -13.5], -1.1, 0, 'B Main stairs', 'B 大阶梯'),
    ramp('arcade-west-steps', [1.6, 3.8], [-18.5, -15], 0, 0.65, 'Arcade side steps', '游乐场侧阶', 'x'),
    ramp('arcade-step', [3.8, 8.6], [-14, -11.5], 0.65, 0, 'Arcade approach', '游乐场入口'),
  ],
  roofRects: [roof('tower-roof', [1.2, 7.8], [-8.4, -1.5], 4.95, 'metal'),
    roof('tunnel-roof', [-8.6, -4.2], [-20.5, -17], 1.55, 'concrete')],
  boxes: [
    block('canteen-west', 'wall', [2.4, 0.75, 3.1], [0.25, 3.1, 3.2], { surface: 'metal' }),
    block('canteen-rear', 'wall', [5.1, 0.75, 5], [5.4, 3.1, 0.25], { surface: 'concrete' }),
    block('tower-balcony', 'platform', [2.85, 1.35, -7.2], [3.3, 0.2, 2.4], { visualArchetype: 'catwalk_deck', minimapRole: 'elevated' }),
    block('tower-east', 'wall', [7.8, 1.55, -4.9], [0.3, 3.4, 6.8]),
    block('tower-window-rear', 'wall', [1.25, 1.55, -2.15], [0.35, 3.4, 1.3]),
    block('tower-window-sill', 'wall', [1.25, 1.55, -4.3], [0.35, 1.15, 3], { visualArchetype: 'window_sill' }),
    block('tower-window-front', 'wall', [1.25, 1.55, -6.7], [0.35, 3.4, 1.8]),
    ...createArchwayPortalBoxes({ id: 'tower-entry', origin: [5, 1.55, -1.6], openingWidth: 3, wallWidth: 1.45, surface: 'metal' }),
    block('balcony-pier', 'pillar', [4.35, 1.35, -7.8], [0.42, 3.6, 1.1]),
    block('stairs-crest', 'head_glitch', [-5.55, 0, -14.35], [2.1, 1.4, 0.55]),
    block('generator', 'crate', [-2, 0, -14.3], [2.4, 2.75, 3], { visualArchetype: 'machinery_generator', surface: 'metal', labelEn: 'Generator', labelZh: '涡轮发电机' }),
    block('generator-coupling', 'crate', [-3.35, 0, -14.5], [0.4, 1.75, 1.8], { surface: 'metal' }),
    block('dice-front', 'radianite', [-0.8, 0, -19.4], [1.7, 2.2, 1.7], { visualArchetype: 'radianite_stack' }),
    block('dice-back', 'radianite', [0.8, 0, -21], [1.8, 2.2, 1.8], { visualArchetype: 'radianite_stack' }),
    block('tree-return', 'wall', [-2.8, 0, -23], [0.8, 3.6, 3.2]),
    block('arcade-big-box', 'crate', [5.6, 0.65, -18.7], [2.7, 2.55, 2.6], { surface: 'container' }),
    block('arcade-bench', 'crate', [7.4, 0.65, -15.4], [1.8, 0.65, 0.85], { surface: 'wood' }),
  ],
  slices: [
    {
      id: 'fracture-b-bench',
      target: ['Bench', '游乐场长椅', 'crouch', [7.15, 0.65, -16.4]],
      approach: ['Canteen ramp', '食堂坡道', [3, 0], [3.5, -0.5]],
      tip: ['Track the bench at crouching height.', '按蹲姿头线检查长椅。'],
    },
    {
      id: 'fracture-b-1-generator',
      target: ['Generator', '发电机旁', 'standing', [-2.8, 0, -12.15]],
      approach: ['Tower entry', '高塔入口', [5.5, -3], [5.5, -4.5]],
      tip: ['Keep the turbine housing at the edge of the sightline.', '沿涡轮外壳边缘清角。'],
    },
    {
      id: 'fracture-b-3-stairs',
      target: ['Stair crest', '阶梯上沿', 'head_glitch', [-5.65, 0, -15.15]],
      approach: ['Tower window', '高塔侧窗', [5.5, -5], [5, -4.5]],
      tip: ['Sight down from Tower to the stair lip.', '从塔上瞄向阶梯矮墙。'],
    },
    {
      id: 'fracture-b-2-dice',
      target: ['Twin dice', '双箱后侧', 'crouch', [0.65, 0, -19.65]],
      approach: ['Arcade bench lane', '游乐场长椅过道', [6, -16.5], [5.5, -16]],
      tip: ['Clear the gap beside the offset crates.', '清理错位双箱侧边。'],
    },
    {
      id: 'fracture-b-4-arcade',
      target: ['Arcade big box', '游乐场大箱', 'standing', [4.5, 0.65, -20.65]],
      approach: ['Arcade side steps', '游乐场侧阶', [4, -16], [2.5, -16]],
      tip: ['Follow the terrace past the large container.', '沿露台拉过大箱边缘。'],
    },
    {
      id: 'fracture-b-tree',
      target: ['Tree corner', '大树转角', 'standing', [-3.7, 0, -23.9]],
      approach: ['Generator rear', '发电机后方', [-1, -16.5], [-2.5, -16.5]],
      tip: ['Check the return wall beyond Dice.', '沿双箱后方的折墙清点。'],
    },
  ],
  wideSwings: [[0, [4, -1], 3], [2, [4.75, -4.25], 3]],
});

const pearlB = buildRoute({
  id: 'pearl-b-attack', mapId: 'pearl', side: 'attack',
  nameEn: 'B Club and the long ramp', nameZh: '从 B 俱乐部沿长坡进点',
  summaryEn: 'Round the club wall onto the promenade. The ramp descends between the tiled Screen on the left and the Shops facade on the right.',
  summaryZh: '绕过俱乐部外墙进入步道，沿长坡下行，左手是瓷砖屏风，右手是商铺立面。',
  playerSpawn: [-5.4, 1.1, 3.6, -1.15],
  floorZones: [
    zone('b-long', [-9.3, 1.5], [-5.5, 5.2], 1.1, 'B Long promenade', 'B 长廊步道'),
    zone('b-tower', [2.2, 8.2], [-25.5, -20], 2.55, 'B Tower', 'B 塔阳台'),
  ],
  ramps: [ramp('b-ramp', [-6.5, 1.5], [-11.5, -5.5], 0, 1.1, 'B Ramp', 'B 大斜坡')],
  roofRects: [roof('club-awning', [-8, -3.3], [1.2, 5.1], 4.6, 'plaster'),
    roof('hall-colonnade', [-7.8, -1.5], [-26.5, -22.8], 3.5, 'stone_tile'),
    roof('tower-canopy', [2.2, 8.2], [-25.5, -22.6], 5.75, 'plaster')],
  boxes: [
    block('club-return', 'wall', [-6.05, 1.1, 0.7], [5.8, 3.6, 1], { surface: 'plaster' }),
    block('club-facade', 'wall', [-7.2, 1.1, -2.4], [1, 3.6, 6.2], { surface: 'brick' }),
    block('pillar-plinth', 'head_glitch', [-2.2, 1.1, -4.2], [2.4, 1.4, 1.9], { surface: 'stone_tile' }),
    block('pillar-shaft', 'pillar', [-2.72, 2.5, -4.3], [1.1, 2.5, 1.15], { surface: 'plaster' }),
    block('shops-corner', 'wall', [5.5, 0, -7.7], [8, 4.4, 4.4], { surface: 'plaster', labelEn: 'Shops', labelZh: '商铺街角' }),
    block('ramp-west', 'wall', [-7.1, 0, -8.5], [1.2, 3.1, 6], { surface: 'stone_tile' }),
    block('b-screen', 'wall', [-3.9, 0, -17.8], [4.6, 3.4, 0.9], { surface: 'stone_tile', accentHex: '#287C80', labelEn: 'B Screen', labelZh: 'B 屏风' }),
    block('screen-foot', 'crate', [-3.9, 0, -17.8], [4.8, 0.35, 1.4], { surface: 'stone_tile' }),
    block('b-default', 'radianite', [-1.55, 0, -19.65], [1.8, 1.9, 1.55], { visualArchetype: 'radianite_stack' }),
    ...createArchwayPortalBoxes({ id: 'b-link', origin: [6.6, 0, -16.2], openingWidth: 2.5, wallWidth: 1.05, surface: 'plaster' }),
    block('hall-parapet', 'head_glitch', [-5.9, 0, -22.95], [3.6, 1.4, 0.45], { surface: 'stone_tile' }),
    ...[-7.65, -4.75, -1.7].map((x,i) => block('hall-column-' + i, 'pillar', [x, 0, -22.95], [0.4, 3.5, 0.45], { surface: 'plaster' })),
    block('hall-rear', 'wall', [-4.65, 0, -26.4], [6.3, 3.5, 0.3]),
    block('tower-side', 'wall', [8.05, 2.55, -22.75], [0.3, 3.2, 5.5]),
    block('tower-sill', 'wall', [4.9, 2.55, -20.1], [4.9, 0.85, 0.32], { visualArchetype: 'window_sill' }),
  ],
  slices: [
    {
      id: 'pearl-b-2-pillar',
      target: ['Pillar plinth', '立柱基座', 'head_glitch', [-1.64, 1.1, -5.5]],
      approach: ['Club exit', '俱乐部出口', [-4.5, 3], [-3, 3]],
      tip: ['Clear the exposed shoulder beside the shaft.', '沿柱身侧边清理基座后的头线。'],
    },
    {
      id: 'pearl-b-3-screen',
      target: ['Screen', '屏风左侧', 'standing', [-6.8, 0, -18.4]],
      approach: ['Pillar shoulder', '立柱侧面', [-1, -2.5], [-0.5, -3]],
      tip: ['Open the left lane beside the tiled monolith.', '检查瓷砖屏风左侧通道。'],
    },
    {
      id: 'pearl-b-6-tower',
      target: ['Tower balcony', '高塔阳台', 'standing', [5.65, 2.55, -21.55]],
      approach: ['Upper ramp', '长坡上段', [1, -7.5], [-0.5, -7.5]],
      tip: ['Raise to the balcony behind Link.', '抬枪清理连接后方阳台。'],
    },
    {
      id: 'pearl-b-shops',
      target: ['Shops corner', '商铺拐角', 'crouch', [2.5, 0, -10.75]],
      approach: ['Ramp center', '长坡中段', [-0.5, -7.5], [-0.5, -9]],
      tip: ['Use the right edge of the ramp to check the storefront.', '沿长坡右沿看向商铺外角。'],
    },
    {
      id: 'pearl-b-4-link',
      target: ['Link doorway', '连接门口', 'standing', [6.45, 0, -17.8]],
      approach: ['Ramp foot', '长坡坡脚', [-1, -12], [-1, -13.5]],
      tip: ['Trace the far jamb of the Link arch.', '沿连接门远侧门柱清角。'],
    },
    {
      id: 'pearl-b-5-hall',
      target: ['Hall colonnade', '后厅柱廊', 'crouch', [-3.45, 0, -24.7]],
      approach: ['Screen right lane', '屏风右侧过道', [1, -16], [2.5, -16]],
      tip: ['Look through the open bay of the rear colonnade.', '透过后厅柱廊的开口清点。'],
    },
  ],
  wideSwings: [[0, [-2.25, 3], 1], [2, [-2, -7.5], 3]],
});

const pearlA = buildRoute({
  id: 'pearl-a-defense', mapId: 'pearl', side: 'defense',
  nameEn: 'Secret arch retake', nameZh: '从密道拱门回防',
  summaryEn: 'Pass Flowers and slice through Secret. The kiosk divides the sunken Dugout lane from the raised Art steps.',
  summaryZh: '经过花坛，从密道拱门切出。中央岗亭把下沉地坑和通往美术馆的台阶分在两侧。',
  playerSpawn: [3.4, 0, 3.8, 0],
  floorZones: [
    zone('flowers', [-3.8, 0.25], [-9.7, -6.3], 0.55, 'Flowers', '鲜花台地'),
    zone('dugout', [-8.6, -5.4], [-16.8, -11.8], -0.8, 'Dugout', '下沉地坑'),
    zone('art-landing', [4.8, 8.8], [-17.2, -13.6], 0.6, 'Art landing', '美术馆平台'),
  ],
  ramps: [
    ramp('flowers-steps', [-3.8, 0.25], [-6.3, -4.3], 0.55, 0, 'Flowers steps', '花坛台阶'),
    ramp('pit-steps', [-8.6, -5.4], [-11.8, -9], -0.8, 0, 'Dugout steps', '地坑阶梯'),
    ramp('art-steps', [4.8, 8.8], [-13.6, -11.2], 0.6, 0, 'Art steps', '美术馆台阶'),
  ],
  roofRects: [roof('secret-vault', [0.6, 4.8], [-8.2, -4.1], 3.55, 'plaster'),
    roof('kiosk-cap', [-2.2, 2.2], [-18.6, -14.2], 3.15, 'stone_tile')],
  boxes: [
    block('secret-return', 'wall', [4.05, 0, 0.5], [3.5, 3.5, 0.8], { surface: 'brick' }),
    block('ct-west', 'wall', [-0.1, 0, -0.4], [0.6, 3.4, 6.4], { surface: 'brick' }),
    block('flowers-planter', 'crate', [-2.25, 0.55, -7.2], [2.25, 1.05, 1.35], { surface: 'brick' }),
    block('secret-east', 'wall', [4.95, 0, -5.4], [0.4, 3.55, 5.4]),
    ...createArchwayPortalBoxes({ id: 'secret-arch', origin: [2.7, 0, -8.2], openingWidth: 4.2, wallWidth: 1.2, surface: 'plaster' }),
    block('dugout-lip', 'head_glitch', [-7.25, -0.8, -13.15], [2.6, 1.4, 0.5], { surface: 'brick' }),
    block('kiosk', 'wall', [0, 0, -16.4], [4, 3.15, 4], { surface: 'stone_tile', accentHex: '#427D87', labelEn: 'Site kiosk', labelZh: '包点岗亭' }),
    block('kiosk-counter', 'crate', [-1.25, 0, -14.25], [1.5, 0.95, 0.7], { surface: 'wood' }),
    block('front-radianite', 'radianite', [1.8, 0, -20.4], [2, 2.15, 1.9], { visualArchetype: 'radianite_stack' }),
    ...createArchwayPortalBoxes({ id: 'art-arch', origin: [6.8, 0.6, -15.5], openingWidth: 2.5, wallWidth: 0.9, surface: 'brick' }),
    block('art-outer-return', 'wall', [4.95, 0.6, -14.1], [0.32, 2.8, 1.45], { surface: 'brick' }),
    block('main-west', 'wall', [-3.25, 0, -25], [1.5, 3.9, 4.5], { surface: 'plaster' }),
    block('main-east', 'wall', [2.75, 0, -25.6], [1.7, 3.9, 4.2], { surface: 'plaster' }),
  ],
  slices: [
    {
      id: 'pearl-a-flowers',
      target: ['Flowers planter', '花坛边缘', 'crouch', [-1, 0.55, -8.8]],
      approach: ['CT return', '回防通道拐角', [3, 2.5], [2.5, 2]],
      tip: ['Follow the raised planter to its far edge.', '沿抬高的花坛看向远端。'],
    },
    {
      id: 'pearl-a-kiosk',
      target: ['Kiosk corner', '岗亭转角', 'standing', [2.6, 0, -16.2]],
      approach: ['Flowers approach', '花坛入口', [2.5, 1.5], [2, 2]],
      tip: ['Use the Secret arch to isolate the kiosk corner.', '借密道拱门遮挡，单独清理岗亭转角。'],
    },
    {
      id: 'pearl-a-1-dugout',
      target: ['Dugout lip', '地坑矮墙', 'head_glitch', [-7.5, -0.8, -14]],
      approach: ['Secret vestibule', '密道前厅', [0.5, -5], [0.5, -6.5]],
      tip: ['Drop from the planter line to the pit parapet.', '从花坛高度下调至地坑矮墙。'],
    },
    {
      id: 'pearl-a-3-art',
      target: ['Art connector', '美术馆连接', 'standing', [6.7, 0.6, -16.55]],
      approach: ['Outside Secret', '密道外侧', [3, -10], [3.5, -9.5]],
      tip: ['Aim up the steps through the Art arch.', '循台阶抬枪看向美术馆拱门。'],
    },
    {
      id: 'pearl-a-4-a-main',
      target: ['A Main choke', 'A 大隘口', 'standing', [-0.9, 0, -26.2]],
      approach: ['Kiosk forecourt', '岗亭前场', [-1.5, -13], [-3, -13]],
      tip: ['Look between the two walls of A Main.', '透过两侧巷墙检查 A 大深处。'],
    },
    {
      id: 'pearl-a-5-front-box',
      target: ['Front box', '岗亭后箱', 'crouch', [0.35, 0, -20.6]],
      approach: ['Kiosk left lane', '岗亭左侧过道', [-3.5, -16], [-5, -16]],
      tip: ['Check around the rear crate at crouch height.', '沿后箱侧面检查蹲位。'],
    },
  ],
  wideSwings: [[0, [2, 1.5], 1], [1, [1.5, 2.5], 3]],
});

const lotusA = buildRoute({
  id: 'lotus-a-attack', mapId: 'lotus', side: 'attack',
  nameEn: 'A Root through the temple gate', nameZh: '从树根穿过 A 大石门',
  summaryEn: 'Check Rubble and the breakable recess before entering Main. The rotating door leads right to Tree, opposite the upper Drop entrance.',
  summaryZh: '进点前清理碎石及可破坏墙凹位。穿过主门后右侧通向转门和大树，对面高处是落差入口。',
  playerSpawn: [-3.8, 0, 3.6, 0],
  floorZones: [
    zone('a-main', [-3.75, 3.75], [-14.3, -7.5], 0, 'A Main', 'A 大通道', '#786553'),
    zone('a-top', [-1, 6.4], [-26.5, -22.6], 1.35, 'Top site', '包点高台'),
    zone('a-drop-door', [-8.8, -4.8], [-23, -18.5], 2.25, 'A Drop', 'A 落差入口'),
  ],
  ramps: [ramp('top-stairs', [2.3, 6.4], [-22.6, -18.5], 1.35, 0, 'A Stairs', 'A 点阶梯')],
  roofRects: [roof('hut-roof', [-1.55, 1.95], [-20, -16.6], 3, 'sandstone'),
    roof('drop-canopy', [-8.8, -4.8], [-23, -18.5], 5.3, 'sandstone')],
  boxes: [
    block('root-return', 'wall', [-3.75, 0, -0.45], [3.8, 3.2, 1.2], { surface: 'basalt' }),
    block('rubble', 'head_glitch', [2.6, 0, -4.2], [3.2, 1.4, 1.55], { surface: 'sandstone', labelEn: 'A Rubble', labelZh: 'A 碎石' }),
    block('rubble-spine', 'pillar', [3.95, 0, -4.8], [1.3, 2.85, 2.25], { surface: 'sandstone' }),
    block('link-flank', 'wall', [-6.5, 0, -5.2], [2.65, 3.3, 0.85], { surface: 'basalt' }),
    block('breakable-panel', 'wall', [-8.45, 0, -6.95], [0.3, 2.7, 2.8], { surface: 'wood' }),
    ...createArchwayPortalBoxes({ id: 'main-portal', origin: [0, 0, -10], openingWidth: 7.5, wallWidth: 2.7,
      clearance: 4.1, depth: 1.3, surface: 'sandstone' }),
    ...createOctagonalPillarBoxes({ id: 'tree-rotating-door', origin: [6.45, 0, -15.2], width: 3.35, height: 3.9, surface: 'sandstone' }),
    block('tree-door-track', 'trim', [6.45, 0, -15.2], [4.1, 0.08, 4.1], { surface: 'metal' }),
    ...createArchwayPortalBoxes({ id: 'tree-exit', origin: [6.9, 0, -17.85], openingWidth: 2.65, wallWidth: 0.8, surface: 'sandstone' }),
    ...[-1.13, 1.53].flatMap((x,i) => [-19.55, -17.05].map((z,j) =>
      block('hut-pier-' + i + '-' + j, 'pillar', [x, 0,z], [0.52, 3, 0.52], { surface: 'sandstone' }))),
    block('hut-altar', 'crate', [0.2, 0, -19], [1.55, 1.1, 1], { surface: 'basalt' }),
    block('top-reliquary', 'crate', [1.2, 1.35, -24.4], [1.8, 1.85, 1.9], { surface: 'sandstone' }),
    ...createArchwayPortalBoxes({ id: 'drop-doorway', origin: [-6.8, 2.25, -20.3], openingWidth: 2.15, wallWidth: 0.95, surface: 'sandstone' }),
  ],
  slices: [
    {
      id: 'lotus-a-2-rubble',
      target: ['Rubble', '碎石矮墙', 'head_glitch', [2.35, 0, -5.55]],
      approach: ['Root corner', '树根拐角', [-6.5, 0.5], [-6.5, -1]],
      tip: ['Hold the top edge of the broken stone.', '按碎石顶沿预瞄。'],
    },
    {
      id: 'lotus-a-breakable',
      target: ['Breakable alcove', '可破坏墙凹位', 'crouch', [-7.15, 0, -6.9]],
      approach: ['Link approach', '连接入口', [-4.5, -4.5], [-4.5, -6]],
      tip: ['Round the flank of the breakable panel.', '沿可破坏墙侧面看入凹位。'],
    },
    {
      id: 'lotus-a-3-tree-door',
      target: ['Tree exit', '大树转门', 'standing', [7.25, 0, -18.45]],
      approach: ['Main gate west', '主门西侧', [-4, -7], [-4, -8.5]],
      tip: ['Slice past the stone drum toward the Tree exit.', '沿石转门外缘检查大树出口。'],
    },
    {
      id: 'lotus-a-drop',
      target: ['Drop doorway', '落差高门', 'standing', [-6.7, 2.25, -21.45]],
      approach: ['Main gate jamb', '主门门柱', [-3.5, -8.5], [-3, -9]],
      tip: ['Lift to the opening beneath the left canopy.', '抬枪看向左侧顶棚下的门洞。'],
    },
    {
      id: 'lotus-a-hut',
      target: ['Hut shrine', '小屋神龛', 'crouch', [-0.6, 0, -19.9]],
      approach: ['Temple threshold', '寺庙门槛', [0.5, -9.5], [0.5, -11]],
      tip: ['Look between the front pair of shrine columns.', '从小屋前方两根石柱之间看入。'],
    },
    {
      id: 'lotus-a-5-top-site',
      target: ['Top site', '阶梯高台', 'standing', [2.55, 1.35, -24.75]],
      approach: ['Hut forecourt', '小屋前场', [1, -15], [2, -15]],
      tip: ['Follow the stairs to the far side of the reliquary.', '顺着阶梯清理石龛远侧。'],
    },
  ],
  wideSwings: [[1, [-4.5, -8.25], 2], [3, [-2.5, -9.5], 5]],
});

const lotusC = buildRoute({
  id: 'lotus-c-defense', mapId: 'lotus', side: 'defense',
  nameEn: 'Waterfall to C Main', nameZh: '从瀑布经包点回防 C 大',
  summaryEn: 'Descend between Bend and the elevated stone gallery. The sanctuary divides the shallow water from the sightline to the mound beyond C Main.',
  summaryZh: '从瀑布走下台阶，左侧是弯道，右侧是石廊。绕过水边石柱，可看向 C 大隘口深处的土丘。',
  playerSpawn: [-2.7, 0.85, 3.55, 0],
  floorZones: [
    zone('waterfall', [-4.2, 0.2], [-7.6, 4.7], 0.85, 'Waterfall', '瀑布入口'),
    zone('water-strip', [-2.8, -1.8], [-18.4, -13.55], -0.2, 'Sanctuary water', '圣坛浅水', '#1E4E5F'),
    zone('hall-gallery', [3.8, 8.8], [-20.5, -12], 1.35, 'C Hall', 'C 石廊'),
    zone('mound', [-3, 1.6], [-26.8, -23.7], 0.75, 'C Mound', 'C 土丘', '#89755B'),
  ],
  ramps: [ramp('waterfall-stairs', [-4.2, 0.2], [-11, -7.6], 0, 0.85, 'Waterfall steps', '瀑布台阶'),
    ramp('gallery-stairs', [5.8, 8.8], [-12, -8.2], 1.35, 0, 'Gallery steps', '石廊阶梯'),
    ramp('mound-slope', [-3, 1.6], [-23.7, -21.5], 0.75, 0, 'Mound slope', '土丘缓坡')],
  roofRects: [roof('waterfall-roof', [-4.4, 0.4], [-7.8, -3.8], 4.35, 'basalt'),
    roof('gallery-roof', [3.8, 8.8], [-20.5, -12], 4.7, 'sandstone')],
  boxes: [
    block('waterfall-cascade', 'wall', [-3.15, 0.85, -1.4], [2.1, 3.25, 1.1], { surface: 'basalt' }),
    block('waterfall-east', 'wall', [0.35, 0.85, -0.8], [0.4, 3.5, 8], { surface: 'basalt' }),
    block('waterfall-west', 'wall', [-4.4, 0.85, -4.6], [0.4, 3.5, 5.8], { surface: 'basalt' }),
    ...createArchwayPortalBoxes({ id: 'waterfall-portal', origin: [-2, 0.85, -7.6], openingWidth: 4.4, wallWidth: 1.8, surface: 'sandstone' }),
    block('bend-front', 'wall', [-7.15, 0, -12.6], [3.3, 3.6, 2.2], { surface: 'sandstone' }),
    block('bend-middle', 'wall', [-7.6, 0, -15.25], [2.4, 3.6, 3.1], { surface: 'sandstone' }),
    block('bend-rear', 'wall', [-7.1, 0, -18.15], [3.4, 3.6, 2.7], { surface: 'sandstone' }),
    ...createOctagonalPillarBoxes({ id: 'sanctuary', origin: [0, 0, -16], width: 3.6, height: 3.65, surface: 'basalt' }),
    block('gravel-box', 'crate', [3.15, 0, -12.85], [1.2, 1.85, 1.75], { surface: 'sandstone', labelEn: 'Gravel', labelZh: '碎石箱' }),
    block('gallery-sill', 'wall', [3.95, 1.35, -16.55], [0.3, 0.85, 5.7], { visualArchetype: 'window_sill' }),
    ...[-12.4, -16, -20.05].map((z,i) => block('gallery-column-' + i, 'pillar', [4.1, 1.35,z], [0.55, 3.35, 0.55], { surface: 'sandstone' })),
    block('gallery-rear', 'wall', [8.65, 1.35, -16.25], [0.3, 3.35, 8.5]),
    ...createArchwayPortalBoxes({ id: 'main-choke', origin: [-0.7, 0, -21.4], openingWidth: 4.65, wallWidth: 1.9, clearance: 3.7, surface: 'sandstone' }),
    block('main-inner-return', 'wall', [1.75, 0, -22.65], [0.4, 3.7, 2.55], { surface: 'sandstone' }),
    block('mound-rock', 'head_glitch', [-0.6, 0.75, -24.6], [2.65, 1.4, 0.7], { surface: 'basalt' }),
  ],
  slices: [
    {
      id: 'lotus-c-3-pillar',
      target: ['Sanctuary pillar', '圣坛石柱', 'standing', [-1.65, 0, -14.2]],
      approach: ['Waterfall return', '瀑布折墙', [-3, 0], [-2, 0]],
      tip: ['Follow the pillar down to the shallow channel.', '沿石柱边缘检查浅水一侧。'],
    },
    {
      id: 'lotus-c-1-bend',
      target: ['Bend recess', '弯道凹位', 'crouch', [-5.95, 0, -15.35]],
      approach: ['Waterfall passage', '瀑布走廊', [-2, 0], [-1.5, -0.5]],
      tip: ['Clear the recess between the faces of Bend.', '检查弯道折墙之间的凹位。'],
    },
    {
      id: 'lotus-c-6-hall',
      target: ['C Hall', '石廊高位', 'standing', [4.6, 1.35, -13.1]],
      approach: ['Waterfall steps', '瀑布台阶', [-1.5, -9.5], [-2.5, -9.5]],
      tip: ['Raise to the space between the gallery columns.', '抬枪瞄向石廊两柱之间。'],
    },
    {
      id: 'lotus-c-4-gravel',
      target: ['Gravel box', '碎石箱侧', 'standing', [3.25, 0, -14.15]],
      approach: ['Waterfall landing', '瀑布坡脚', [-2.5, -9.5], [-2.5, -11]],
      tip: ['Find the side of the box below the gallery.', '清理高廊下方的箱侧。'],
    },
    {
      id: 'lotus-c-main-jamb',
      target: ['Main jamb', 'C 大门柱', 'crouch', [1.3, 0.375, -22.6]],
      approach: ['Bend exit', '弯道出口', [-5, -20.5], [-4.5, -20]],
      tip: ['Clear the return behind the right jamb.', '检查右侧门柱后的转角。'],
    },
    {
      id: 'lotus-c-2-mound',
      target: ['Mound rock', '土丘岩石', 'head_glitch', [-0.75, 0.75, -25.55]],
      approach: ['Main approach', 'C 大入口', [-4, -20], [-3.5, -19.5]],
      tip: ['Track the rock above the distant earthen slope.', '沿远端土坡抬枪找到岩石上沿。'],
    },
  ],
  wideSwings: [[0, [-1, 0], 1], [4, [-3.75, -19.25], 5]],
});

export const ROUTES_PACK_3: readonly PreaimShardRoute[] = [
  fractureA, fractureB, pearlB, pearlA, lotusA, lotusC,
];

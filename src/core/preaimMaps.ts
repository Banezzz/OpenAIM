import type { AppLanguage } from './types';
import { MAP_META_PACK_1, ROUTES_PACK_1 } from './preaimPack1';
import { MAP_META_PACK_2, ROUTES_PACK_2 } from './preaimPack2';
import { MAP_META_PACK_3, ROUTES_PACK_3 } from './preaimPack3';
import { MAP_META_PACK_4, ROUTES_PACK_4 } from './preaimPack4';

export type PreaimMapId =
  | 'ascent'
  | 'bind'
  | 'haven'
  | 'split'
  | 'icebox'
  | 'breeze'
  | 'fracture'
  | 'pearl'
  | 'lotus'
  | 'sunset'
  | 'abyss'
  | 'corrode';

export type PreaimRouteId =
  | 'ascent-a-main'
  | 'ascent-b-main'
  | 'bind-a-short'
  | 'bind-b-long'
  | 'haven-a-long'
  | 'haven-c-long'
  | 'ascent-a-retake'
  | 'ascent-b-retake'
  | 'bind-a-defense'
  | 'bind-b-defense'
  | 'haven-a-defense'
  | 'haven-c-defense'
  | 'split-a-attack'
  | 'split-b-defense'
  | 'icebox-a-attack'
  | 'icebox-b-defense'
  | 'breeze-a-attack'
  | 'breeze-b-defense'
  | 'fracture-a-attack'
  | 'fracture-b-defense'
  | 'pearl-b-attack'
  | 'pearl-a-defense'
  | 'lotus-a-attack'
  | 'lotus-c-defense'
  | 'sunset-b-attack'
  | 'sunset-a-defense'
  | 'abyss-a-attack'
  | 'abyss-b-defense'
  | 'corrode-a-attack'
  | 'corrode-b-defense';

export type PreaimSide = 'attack' | 'defense';

export type PreaimStance = 'standing' | 'crouch' | 'head_glitch';

export type PreaimPracticeMode = 'teaching' | 'exam';

export type Vec3Tuple = readonly [number, number, number];

/** Player spawn tuple: [x, y, z, yawRad] where yawRad = 0 faces -Z. */
export type SpawnPoseTuple = readonly [number, number, number, number];

export type Vec3Like =
  | { readonly x: number; readonly y: number; readonly z: number }
  | Vec3Tuple;

export interface AabbLike {
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
}

export interface AabbBox {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}

export const PREAIM_PLAYER_EYE_HEIGHT = 1.58;
export const PREAIM_PLAYER_CROUCH_EYE_HEIGHT = 1.08;
export const PREAIM_BOT_STANDING_HEAD_OFFSET = 1.56;
export const PREAIM_BOT_CROUCH_HEAD_OFFSET = 1.08;
export const PREAIM_HEAD_GLITCH_WALL_HEIGHT = 1.4;
export const PREAIM_PLAYER_RADIUS = 0.42;

const RAD_TO_DEG = 180 / Math.PI;

export type PreaimBoxKind =
  | 'wall'
  | 'pillar'
  | 'crate'
  | 'radianite'
  | 'head_glitch'
  | 'platform'
  | 'railing'
  | 'trim';

export interface PreaimBoxSpec {
  id: string;
  kind: PreaimBoxKind;
  /** World-space center [x, y, z] in meters. */
  center: Vec3Tuple;
  /** World-space dimensions [widthX, heightY, depthZ] in meters. */
  size: Vec3Tuple;
  /** Whether this box blocks shots, line-of-sight, and player movement (default true except 'trim' / 'railing'). */
  solidCover?: boolean;
  /** Optional bilingual structural placard label rendered in 3D greybox view. */
  labelZh?: string;
  labelEn?: string;
  /** Optional custom material accent hex. */
  accentHex?: string;
  /** Whether to render a crisp 1.58m local head-level horizon trim stripe. */
  headLineTrim?: boolean;
}

export interface PreaimRampSpec {
  id: string;
  /** Axis along which the ramp surface elevation interpolates linearly. */
  slopeAxis: 'x' | 'z';
  xRange: readonly [number, number];
  zRange: readonly [number, number];
  /** Surface Y (meters) at the minimum coordinate of `slopeAxis`. */
  yAtMin: number;
  /** Surface Y (meters) at the maximum coordinate of `slopeAxis`. */
  yAtMax: number;
  labelZh?: string;
  labelEn?: string;
}

export interface PreaimFloorZoneSpec {
  id: string;
  xRange: readonly [number, number];
  zRange: readonly [number, number];
  elevationY: number;
  labelZh?: string;
  labelEn?: string;
}

export interface PreaimWaypoint {
  index: number;
  id: string;
  nameZh: string;
  nameEn: string;
  /** Staging floor coordinate [x, y, z] where the attacker prepares to slice the next angle(s). */
  position: Vec3Tuple;
  /** Progression capture radius in meters on the XZ plane. */
  radius: number;
  /** Guiding floor chevron heading in radians (0 = -Z, +pi/2 = -X, -pi/2 = +X). */
  guideYawRad: number;
  /** Unit horizontal peek direction [dx, 0, dz] used when stepping out from cover at this waypoint. */
  peekVector: Vec3Tuple;
}

export interface PreaimDefenderAngle {
  id: string;
  /** 1-based sequential clearing order along the route. */
  order: number;
  nameZh: string;
  nameEn: string;
  calloutZh: string;
  calloutEn: string;
  stance: PreaimStance;
  /** Index into `route.waypoints` that stages and unlocks this defender angle. */
  waypointIndex: number;
  /** Exact 3D defender feet/base coordinate [x, y, z] in meters. */
  position: Vec3Tuple;
  /** Defender Three.js Y-axis facing rotation in radians toward the attacker peek point. */
  facingYawRad: number;
  /** Safe pre-peek attacker floor position [x, y, z] where this angle is still 100% occluded. */
  safePos: Vec3Tuple;
  /** Tight-slice attacker floor position [x, y, z] along `peekVector` that exposes this angle without over-peeking later angles. */
  peekPos: Vec3Tuple;
  tipZh: string;
  tipEn: string;
}

export interface PreaimOverPeekProbe {
  id: string;
  /** Attacker floor position [x, y, z] representing a reckless wide swing past cover. */
  wideFloorPos: Vec3Tuple;
  /** 0-based index into `route.angles` from which angles remain uncleared during this swing. */
  unclearedStartIndex: number;
  descriptionZh: string;
  descriptionEn: string;
}

export interface PreaimArenaBounds {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  ceilingY: number;
}

export interface PreaimMapMeta {
  id: PreaimMapId;
  nameZh: string;
  nameEn: string;
  regionZh: string;
  regionEn: string;
  accentHex: string;
  crateHex: string;
  routeIds: readonly PreaimRouteId[];
}

export interface PreaimMapRoute {
  id: PreaimRouteId;
  mapId: PreaimMapId;
  side: PreaimSide;
  nameZh: string;
  nameEn: string;
  calloutZh: string;
  calloutEn: string;
  summaryZh: string;
  summaryEn: string;
  accentHex: string;
  baseFloorY: number;
  arenaBounds: PreaimArenaBounds;
  /** Attacker initial spawn [x, y, z, yawRad]. */
  playerSpawn: SpawnPoseTuple;
  floorZones: readonly PreaimFloorZoneSpec[];
  ramps: readonly PreaimRampSpec[];
  boxes: readonly PreaimBoxSpec[];
  waypoints: readonly PreaimWaypoint[];
  angles: readonly PreaimDefenderAngle[];
  overPeekProbes: readonly PreaimOverPeekProbe[];
}

export interface OverPeekEvaluation {
  exposedAngleIds: string[];
  count: number;
  isOverPeek: boolean;
}

export interface PreaimErrorDecomposition {
  /** True 3D total angular error (degrees, >= 0) between crosshair forward ray and target head center. */
  totalDeg: number;
  /**
   * Signed horizontal yaw error in degrees:
   * +horizDeg means crosshair is aimed to the RIGHT of the target head;
   * -horizDeg means crosshair is aimed to the LEFT of the target head.
   */
  horizDeg: number;
  /**
   * Signed vertical pitch error in degrees:
   * +vertDeg means crosshair is aimed ABOVE the target head-line;
   * -vertDeg means crosshair is aimed BELOW the target head-line.
   */
  vertDeg: number;
}

// ============================================================================
// Pure Coordinate & Geometry Helpers
// ============================================================================

function toVec3Obj(v: Vec3Like): { x: number; y: number; z: number } {
  if (Array.isArray(v)) {
    return { x: v[0], y: v[1], z: v[2] };
  }
  const obj = v as { readonly x: number; readonly y: number; readonly z: number };
  return { x: obj.x, y: obj.y, z: obj.z };
}

function wrapAngleDeg(angleDeg: number): number {
  let a = (((angleDeg + 180) % 360) + 360) % 360 - 180;
  if (a === -180) a = 180;
  return Object.is(a, -0) ? 0 : a;
}

function normalizeZero(v: number): number {
  return Math.abs(v) < 1e-12 ? 0 : v;
}

/**
 * Returns vertical head center offset above defender base feet elevation for a given stance.
 * Matches `TargetFactory` standing bot head (1.56m) and crouched head (1.08m).
 */
export function getDefenderHeadOffsetY(stance: PreaimStance): number {
  return stance === 'crouch' ? PREAIM_BOT_CROUCH_HEAD_OFFSET : PREAIM_BOT_STANDING_HEAD_OFFSET;
}

/**
 * Computes exact 3D world-space head center `{ x, y, z }` for a defender angle.
 */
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

/**
 * Computes attacker standing/crouching 3D eye coordinate on a route at horizontal `(x, z)`.
 */
export function getPlayerEyeAt(
  route: PreaimMapRoute,
  x: number,
  z: number,
  crouched = false,
): { x: number; y: number; z: number } {
  const floorY = getFloorElevationAt(route, x, z);
  return {
    x,
    y: floorY + (crouched ? PREAIM_PLAYER_CROUCH_EYE_HEIGHT : PREAIM_PLAYER_EYE_HEIGHT),
    z,
  };
}

/**
 * Computes defender facing yaw (Three.js `group.rotation.y` where 0 faces +Z) toward a peek coordinate.
 */
function facingToward(
  defenderPos: readonly [number, number, number],
  targetPos: readonly [number, number, number],
): number {
  const dx = targetPos[0] - defenderPos[0];
  const dz = targetPos[2] - defenderPos[2];
  return Math.round(Math.atan2(dx, dz) * 10000) / 10000;
}

/**
 * Determines whether a `PreaimBoxSpec` acts as solid physical cover for LOS and movement.
 */
export function isSolidCoverBox(spec: PreaimBoxSpec): boolean {
  if (typeof spec.solidCover === 'boolean') {
    return spec.solidCover;
  }
  return spec.kind !== 'trim' && spec.kind !== 'railing';
}

/**
 * Builds pure AABB cover boxes for a route (1:1 identical to `PreaimMapBuilder`'s `THREE.Box3[]`).
 */
export function computeRouteCoverBoxes(route: PreaimMapRoute): AabbBox[] {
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
 * Exact 3D Kay-Kajiya slab-method line segment `[p0, p1]` vs axis-aligned bounding box intersection test.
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

  // X slab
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

  // Y slab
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

  // Z slab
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

/**
 * Returns true iff the 3D line-of-sight segment from `eyePos` to `targetHeadPos`
 * is completely unobstructed by every solid box in `coverBoxes`.
 */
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

/**
 * Counts how many uncleared defender head positions currently have unobstructed line-of-sight
 * to `eyePos`. Exposing >= 2 uncleared angles simultaneously flags an Over-Peek (`isOverPeek = true`).
 */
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

/**
 * Decomposes 3D pre-aim crosshair offset at the instant line-of-sight opens into:
 * - `totalDeg`: true 3D angular separation between camera forward ray and target head center,
 * - `horizDeg`: signed horizontal yaw offset (+ = crosshair aimed right of target, - = left),
 * - `vertDeg`: signed vertical head-line offset (+ = crosshair aimed above head-line, - = below).
 *
 * Matches `AimEngine` Three.js `'YXZ'` camera convention (`yaw = 0, pitch = 0` faces `-Z`).
 */
export function decomposePreaimError(
  eyePos: Vec3Like,
  yawRad: number,
  pitchRad: number,
  targetHeadPos: Vec3Like,
): PreaimErrorDecomposition {
  const eye = toVec3Obj(eyePos);
  const target = toVec3Obj(targetHeadPos);

  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const dz = target.z - eye.z;
  const horizDist = Math.hypot(dx, dz);
  const dist3d = Math.hypot(dx, dy, dz);

  if (dist3d < 1e-6) {
    return { totalDeg: 0, horizDeg: 0, vertDeg: 0 };
  }

  const targetYawDeg = Math.atan2(-dx, -dz) * RAD_TO_DEG;
  const targetPitchDeg = Math.atan2(dy, Math.max(1e-6, horizDist)) * RAD_TO_DEG;

  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const fwdX = -Math.sin(yawRad) * cosP;
  const fwdY = sinP;
  const fwdZ = -Math.cos(yawRad) * cosP;

  const dot = Math.max(-1, Math.min(1, (fwdX * dx + fwdY * dy + fwdZ * dz) / dist3d));
  const totalDeg = normalizeZero(Math.acos(dot) * RAD_TO_DEG);
  const horizDeg = normalizeZero(wrapAngleDeg(targetYawDeg - yawRad * RAD_TO_DEG));
  const vertDeg = normalizeZero(pitchRad * RAD_TO_DEG - targetPitchDeg);

  return {
    totalDeg,
    horizDeg,
    vertDeg,
  };
}

/**
 * Computes exact walkable floor/ramp/platform Y elevation (meters) under world `(x, z)`
 * so player `WASD` movement climbs sloped ramps and enters sunken pits smoothly.
 */
export function getFloorElevationAt(route: PreaimMapRoute, x: number, z: number): number {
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

/**
 * Computes ideal camera `(yawRad, pitchRad)` from `eyePos` directly onto `targetPos`.
 */
export function computeIdealAimAnglesRad(
  eyePos: Vec3Like,
  targetPos: Vec3Like,
): { yawRad: number; pitchRad: number } {
  const eye = toVec3Obj(eyePos);
  const target = toVec3Obj(targetPos);
  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const dz = target.z - eye.z;
  const horiz = Math.hypot(dx, dz);
  return {
    yawRad: Math.atan2(-dx, -dz),
    pitchRad: Math.atan2(dy, Math.max(1e-6, horiz)),
  };
}

// ============================================================================
// Map Metadata Registry (All 12 Official Valorant Maps)
// ============================================================================

const BASE_CLASSIC_MAPS: readonly PreaimMapMeta[] = [
  {
    id: 'ascent',
    nameZh: '亚海悬城',
    nameEn: 'Ascent',
    regionZh: '意大利 · 浮空古典城邦',
    regionEn: 'Venice, Italy',
    accentHex: '#38BDF8',
    crateHex: '#2B9C8F',
    routeIds: ['ascent-a-main', 'ascent-b-main'],
  },
  {
    id: 'bind',
    nameZh: '源工重镇',
    nameEn: 'Bind',
    regionZh: '摩洛哥 · 源能提炼站',
    regionEn: 'Rabat, Morocco',
    accentHex: '#F59E0B',
    crateHex: '#D97706',
    routeIds: ['bind-a-short', 'bind-b-long'],
  },
  {
    id: 'haven',
    nameZh: '隐世修所',
    nameEn: 'Haven',
    regionZh: '不丹 · 三包点古刹',
    regionEn: 'Thimphu, Bhutan',
    accentHex: '#2DD4BF',
    crateHex: '#0D9488',
    routeIds: ['haven-a-long', 'haven-c-long'],
  },
] as const;

export const PREAIM_MAPS: readonly PreaimMapMeta[] = [
  ...BASE_CLASSIC_MAPS.map((baseMap) => {
    const defenseMeta = MAP_META_PACK_1.find((m) => m.id === baseMap.id);
    return {
      ...baseMap,
      routeIds: defenseMeta
        ? ([...baseMap.routeIds, ...defenseMeta.routeIds] as readonly PreaimRouteId[])
        : baseMap.routeIds,
    };
  }),
  ...(MAP_META_PACK_2 as readonly PreaimMapMeta[]),
  ...(MAP_META_PACK_3 as readonly PreaimMapMeta[]),
  ...(MAP_META_PACK_4 as readonly PreaimMapMeta[]),
];

// ============================================================================
// Perimeter Enclosure Helper
// ============================================================================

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

// ============================================================================
// 6 Authentic Golden Attacking Routes (40 Verified Sequential Angles)
// ============================================================================

const ASCENT_A_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 5.5,
  ceilingY: 6.4,
};

const ASCENT_A_MAIN_ROUTE: PreaimMapRoute = {
  id: 'ascent-a-main',
  mapId: 'ascent',
  side: 'attack',
  nameZh: 'A 大进点',
  nameEn: 'A Main Entry',
  calloutZh: '红酒 → 树屋门 → 发电机 → 二楼/骰子',
  calloutEn: 'Wine -> Tree Door -> Generator -> Heaven / Dice',
  summaryZh: '先清红酒凹槽，再贴 A 大右侧掩体逐帧切角清理树屋、开关、发电机、桥下头皮位、2.5m 二楼高台与骰子箱。',
  summaryEn: 'Clear Wine alcove first, then slice right-to-left out of A Main choke across Tree Door, Switch, Generator, Hell head-glitch, 2.5m Heaven Rafters, and Dice.',
  accentHex: '#38BDF8',
  baseFloorY: 0,
  arenaBounds: ASCENT_A_BOUNDS,
  playerSpawn: [-0.6, 0, 3.4, 0],
  floorZones: [],
  ramps: [],
  boxes: [
    ...createPerimeterWalls('ascent-a', ASCENT_A_BOUNDS),
    // Left A-Lobby corner framing Wine alcove
    {
      id: 'ascent-a-wine-front-wall',
      kind: 'wall',
      center: [-5.5, 2.6, -2.25],
      size: [8.0, 5.2, 0.7],
      headLineTrim: true,
      labelZh: '红酒前墙',
      labelEn: 'WINE CORNER',
    },
    // Inner A-Main dogleg baffle separating Lobby Wine peek from A Site sightlines
    {
      id: 'ascent-a-lobby-baffle',
      kind: 'wall',
      center: [4.2, 2.6, -5.05],
      size: [10.6, 5.2, 0.7],
      headLineTrim: true,
    },
    // A-Main Choke Left & Right Arch Walls (opening x in [-1.8, +1.8] at z in [-9.6, -8.8])
    {
      id: 'ascent-a-choke-left',
      kind: 'wall',
      center: [-5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
      labelZh: 'A 大拱门',
      labelEn: 'A MAIN ARCH',
    },
    {
      id: 'ascent-a-choke-right',
      kind: 'wall',
      center: [5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
    },
    // Decorative upper archway lintel across A Main (solidCover: false so 2D player collision passes underneath)
    {
      id: 'ascent-a-choke-lintel',
      kind: 'trim',
      center: [0, 4.95, -9.2],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Tree Room doorway framing on left of A Site
    {
      id: 'ascent-a-tree-frame',
      kind: 'pillar',
      center: [-7.4, 2.2, -14.2],
      size: [1.2, 4.4, 1.4],
      labelZh: '树屋门',
      labelEn: 'TREE DOOR',
    },
    // Iconic dark-teal Radianite Generator block on center-left A Site
    {
      id: 'ascent-a-generator',
      kind: 'radianite',
      center: [-0.35, 1.35, -17.8],
      size: [1.5, 2.7, 1.8],
      accentHex: '#2B9C8F',
      headLineTrim: true,
      labelZh: '发电机',
      labelEn: 'GENERATOR',
    },
    // Hell 1.40m under-heaven head-glitch bunker cover
    {
      id: 'ascent-a-hell-cover',
      kind: 'head_glitch',
      center: [1.15, 0.7, -21.2],
      size: [2.2, 1.4, 0.45],
      headLineTrim: false,
      labelZh: '桥下掩体',
      labelEn: 'HELL BUNKER',
    },
    // Elevated Heaven Rafters overhang deck (top y = 2.50m, clear 2.26m underside above Hell)
    {
      id: 'ascent-a-heaven-deck',
      kind: 'platform',
      center: [2.8, 2.38, -23.7],
      size: [7.4, 0.24, 5.0],
      solidCover: true,
      labelZh: '二楼高台 2.5m',
      labelEn: 'HEAVEN 2.5M',
    },
    // Heaven support pillars (flanking Hell so under-heaven LOS remains wide open)
    {
      id: 'ascent-a-heaven-pillar-l',
      kind: 'pillar',
      center: [-0.55, 1.13, -21.4],
      size: [0.45, 2.26, 0.45],
    },
    {
      id: 'ascent-a-heaven-pillar-r',
      kind: 'pillar',
      center: [6.15, 1.13, -21.4],
      size: [0.45, 2.26, 0.45],
    },
    // Heaven low tactical safety railing
    {
      id: 'ascent-a-heaven-railing',
      kind: 'railing',
      center: [2.8, 2.92, -21.25],
      size: [7.4, 0.84, 0.08],
      solidCover: false,
    },
    // Right-side Dice double radianite boxes
    {
      id: 'ascent-a-dice',
      kind: 'radianite',
      center: [3.75, 1.15, -17.8],
      size: [1.3, 2.3, 1.3],
      accentHex: '#0EA5E9',
      headLineTrim: true,
      labelZh: '骰子箱',
      labelEn: 'DICE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'ascent-a-wp-0',
      nameZh: 'A 厅预瞄红酒',
      nameEn: 'A Lobby -> Wine Slice',
      position: [-0.6, 0, 0.6],
      radius: 1.5,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'ascent-a-wp-1',
      nameZh: 'A 大右贴墙切树屋',
      nameEn: 'A Main Right -> Tree & Switch',
      position: [4.35, 0, -7.2],
      radius: 1.4,
      guideYawRad: 0.78,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'ascent-a-wp-2',
      nameZh: '切角清发电机侧',
      nameEn: 'Slice Generator Side',
      position: [2.85, 0, -7.2],
      radius: 1.2,
      guideYawRad: 0.35,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'ascent-a-wp-3',
      nameZh: '双高低差清桥下与二楼',
      nameEn: 'Clear Hell & Heaven Rafters',
      position: [2.1, 0, -7.2],
      radius: 1.2,
      guideYawRad: 0.02,
      peekVector: [-1, 0, 0],
    },
    {
      index: 4,
      id: 'ascent-a-wp-4',
      nameZh: '拱门中线清骰子箱',
      nameEn: 'Choke Center -> Clear Dice',
      position: [1.12, 0, -7.2],
      radius: 1.3,
      guideYawRad: -0.44,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'ascent-a-1-wine',
      order: 1,
      nameZh: '红酒位',
      nameEn: 'Wine Alcove',
      calloutZh: '红酒位',
      calloutEn: 'Wine',
      stance: 'standing',
      waypointIndex: 0,
      position: [-4.2, 0, -5.4],
      facingYawRad: facingToward([-4.2, 0, -5.4], [1.85, 0, 0.6]),
      safePos: [-0.6, 0, 0.6],
      peekPos: [1.85, 0, 0.6],
      tipZh: '进 A 大前必须先向右横拉清理红酒死角，防止背身被偷。',
      tipEn: 'Step right in A Lobby to clear the deep Wine corner before entering A Main choke.',
    },
    {
      id: 'ascent-a-2-tree-door',
      order: 2,
      nameZh: '树屋门口',
      nameEn: 'Tree Door',
      calloutZh: '树屋门',
      calloutEn: 'Tree Door',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.8, 0, -14.4],
      facingYawRad: facingToward([-5.8, 0, -14.4], [3.55, 0, -7.2]),
      safePos: [4.35, 0, -7.2],
      peekPos: [3.55, 0, -7.2],
      tipZh: '贴住 A 大右侧门框小身位左切，第一枪先架树屋门交叉点。',
      tipEn: 'Hug the right A Main wall and micro-slice left to isolate Tree Door first.',
    },
    {
      id: 'ascent-a-3-switch',
      order: 3,
      nameZh: '关门开关蹲位',
      nameEn: 'Door Switch Crouch',
      calloutZh: '门开关位',
      calloutEn: 'Door Switch',
      stance: 'crouch',
      waypointIndex: 1,
      position: [-3.8, 0, -15.2],
      facingYawRad: facingToward([-3.8, 0, -15.2], [2.85, 0, -7.2]),
      safePos: [3.55, 0, -7.2],
      peekPos: [2.85, 0, -7.2],
      tipZh: '开关位常见防守方蹲姿反架（头线 1.08m），注意压低预瞄高度。',
      tipEn: 'Defenders frequently crouch-hold Door Switch (1.08m head line); lower pitch slightly.',
    },
    {
      id: 'ascent-a-4-generator',
      order: 4,
      nameZh: '发电机左侧',
      nameEn: 'Generator Side',
      calloutZh: '发电机侧',
      calloutEn: 'Generator',
      stance: 'standing',
      waypointIndex: 2,
      position: [-1.55, 0, -17.6],
      facingYawRad: facingToward([-1.55, 0, -17.6], [2.1, 0, -7.2]),
      safePos: [2.85, 0, -7.2],
      peekPos: [2.1, 0, -7.2],
      tipZh: '继续向左切约 0.7m，准星平置贴紧发电机左边缘头线。',
      tipEn: 'Slice another 0.7m left with crosshair anchored tight on Generator left edge.',
    },
    {
      id: 'ascent-a-5-hell',
      order: 5,
      nameZh: '二楼桥下头皮位',
      nameEn: 'Under-Heaven Hell',
      calloutZh: '桥下头皮位',
      calloutEn: 'Hell',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [1.15, 0, -22.0],
      facingYawRad: facingToward([1.15, 0, -22.0], [1.6, 0, -7.2]),
      safePos: [2.1, 0, -7.2],
      peekPos: [1.6, 0, -7.2],
      tipZh: '桥下仅露出 1.40m 掩体上方的头皮像素，严禁大拉同时暴露二楼！',
      tipEn: 'Only the top of the head peeks above the 1.40m Hell bunker; avoid wide-swinging into Heaven.',
    },
    {
      id: 'ascent-a-6-heaven',
      order: 6,
      nameZh: '二楼高台边缘',
      nameEn: 'Heaven Rafters',
      calloutZh: '二楼高台',
      calloutEn: 'Heaven Rafters',
      stance: 'standing',
      waypointIndex: 3,
      position: [3.85, 2.5, -23.2],
      facingYawRad: facingToward([3.85, 2.5, -23.2], [1.12, 0, -7.2]),
      safePos: [1.6, 0, -7.2],
      peekPos: [1.12, 0, -7.2],
      tipZh: '清完桥下立即抬高准星至 y=2.5m 二楼高台头线（约 +8.8° 仰角）。',
      tipEn: 'Elevate crosshair immediately to the 2.5m Heaven Rafters head line before slicing further left.',
    },
    {
      id: 'ascent-a-7-dice',
      order: 7,
      nameZh: '包点骰子箱后',
      nameEn: 'Dice Boxes',
      calloutZh: '骰子箱后',
      calloutEn: 'Dice',
      stance: 'standing',
      waypointIndex: 4,
      position: [5.15, 0, -17.4],
      facingYawRad: facingToward([5.15, 0, -17.4], [0.35, 0, -7.2]),
      safePos: [1.12, 0, -7.2],
      peekPos: [0.35, 0, -7.2],
      tipZh: '最后回落水平头线，切出拱门中心清理骰子箱外侧直架。',
      tipEn: 'Return pitch to ground head-level and clear the outer shoulder of Dice boxes.',
    },
  ],
  overPeekProbes: [
    {
      id: 'ascent-a-overpeek-choke',
      wideFloorPos: [0.35, 0, -7.2],
      unclearedStartIndex: 1,
      descriptionZh: '未逐个切角直接大拉至 A 大拱门正中，同时暴露树屋、发电机、桥下、二楼与骰子全部枪线',
      descriptionEn: 'Wide-swinging straight into A Main doorway center exposes all 6 site angles simultaneously',
    },
  ],
};

const ASCENT_B_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 5.5,
  ceilingY: 6.2,
};

const ASCENT_B_MAIN_ROUTE: PreaimMapRoute = {
  id: 'ascent-b-main',
  mapId: 'ascent',
  side: 'attack',
  nameZh: 'B 大进点',
  nameEn: 'B Main Entry',
  calloutZh: '拱门 → 台阶/市场 → 走廊 → 下沉包点/船屋',
  calloutEn: 'B Arch -> Stairs / Market -> Lane -> Sunken Pit / Boat House',
  summaryZh: '先清 B 大拱门近角，再贴左墙向右逐帧切开台阶、市场门、木头位、左侧走廊与 -0.85m 下沉包点及船屋口。',
  summaryEn: 'Clear B Main Arch close corner, then slice left-to-right across Stairs, Market Door, Logs, raised Lane, and the -0.85m sunken Site Pit & Boat House.',
  accentHex: '#38BDF8',
  baseFloorY: 0,
  arenaBounds: ASCENT_B_BOUNDS,
  playerSpawn: [0.6, 0, 3.4, 0],
  floorZones: [
    {
      id: 'ascent-b-sunken-pit',
      xRange: [-3.2, 3.2],
      zRange: [-25.5, -18.5],
      elevationY: -0.85,
      labelZh: '下沉包点 -0.85m',
      labelEn: 'SUNKEN PIT -0.85M',
    },
  ],
  ramps: [
    {
      id: 'ascent-b-stairs-ramp',
      slopeAxis: 'z',
      xRange: [-3.2, 3.2],
      zRange: [-18.5, -15.5],
      yAtMin: -0.85,
      yAtMax: 0,
      labelZh: '包点台阶斜坡',
      labelEn: 'SITE STAIRS RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('ascent-b', ASCENT_B_BOUNDS),
    // Right B-Lobby corner framing B Main Arch close corner
    {
      id: 'ascent-b-arch-front-wall',
      kind: 'wall',
      center: [5.5, 2.6, -2.25],
      size: [8.0, 5.2, 0.7],
      headLineTrim: true,
      labelZh: '拱门近墙',
      labelEn: 'B ARCH WALL',
    },
    // B-Main inner dogleg baffle
    {
      id: 'ascent-b-lobby-baffle',
      kind: 'wall',
      center: [-4.2, 2.6, -5.05],
      size: [10.6, 5.2, 0.7],
      headLineTrim: true,
    },
    // B-Main Exit Choke Walls (opening x in [-1.8, +1.8] at z in [-9.6, -8.8])
    {
      id: 'ascent-b-choke-left',
      kind: 'wall',
      center: [-5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
      labelZh: 'B 大出口',
      labelEn: 'B MAIN EXIT',
    },
    {
      id: 'ascent-b-choke-right',
      kind: 'wall',
      center: [5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
    },
    {
      id: 'ascent-b-choke-lintel',
      kind: 'trim',
      center: [0, 4.95, -9.2],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Market Door architectural frame on right side
    {
      id: 'ascent-b-market-frame',
      kind: 'pillar',
      center: [6.4, 2.3, -16.8],
      size: [1.3, 4.6, 1.4],
      labelZh: '市场门',
      labelEn: 'MARKET',
    },
    // Logs stack on right-center ledge
    {
      id: 'ascent-b-logs-stack',
      kind: 'crate',
      center: [2.85, 0.75, -18.2],
      size: [1.1, 1.5, 1.5],
      accentHex: '#B45309',
      labelZh: '木头位',
      labelEn: 'LOGS',
    },
    // Lane-to-Pit divider pillar separating raised left Lane from Sunken Site Pit
    {
      id: 'ascent-b-lane-pillar',
      kind: 'pillar',
      center: [-2.575, 1.2, -17.1],
      size: [1.45, 4.1, 0.6],
      headLineTrim: true,
      labelZh: '走廊隔柱',
      labelEn: 'LANE PILLAR',
    },
    // Sunken pit low 1.40m bunker wall (base at y = -0.85m -> top at y = +0.55m)
    {
      id: 'ascent-b-pit-headglitch',
      kind: 'head_glitch',
      center: [-2.45, -0.15, -19.9],
      size: [1.3, 1.4, 0.4],
    },
    // Central sunken B-Site Radianite Crate (base at -0.85m, height 2.35m -> top +1.50m)
    {
      id: 'ascent-b-site-crate',
      kind: 'radianite',
      center: [-1.05, 0.325, -20.0],
      size: [1.2, 2.35, 1.2],
      accentHex: '#2B9C8F',
      labelZh: '包点绿箱',
      labelEn: 'SITE CRATE',
    },
    // Boat House rear shed framing at back of sunken pit
    {
      id: 'ascent-b-boathouse-frame',
      kind: 'wall',
      center: [-2.5, 1.3, -24.2],
      size: [1.4, 4.3, 1.1],
      labelZh: '船屋口',
      labelEn: 'BOAT HOUSE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'ascent-b-wp-0',
      nameZh: 'B 厅清拱门近角',
      nameEn: 'B Lobby -> Arch Corner',
      position: [0.6, 0, 0.6],
      radius: 1.5,
      guideYawRad: -0.42,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'ascent-b-wp-1',
      nameZh: '贴左墙切台阶与市场',
      nameEn: 'Left Wall -> Stairs & Market',
      position: [-4.35, 0, -7.2],
      radius: 1.4,
      guideYawRad: -0.78,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'ascent-b-wp-2',
      nameZh: '切木头位蹲点',
      nameEn: 'Slice Logs Crouch',
      position: [-2.62, 0, -7.2],
      radius: 1.2,
      guideYawRad: -0.36,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'ascent-b-wp-3',
      nameZh: '清左侧走廊与下沉包点',
      nameEn: 'Clear Lane & Sunken Pit',
      position: [-1.65, 0, -7.2],
      radius: 1.2,
      guideYawRad: 0.25,
      peekVector: [1, 0, 0],
    },
    {
      index: 4,
      id: 'ascent-b-wp-4',
      nameZh: '横拉对枪船屋口',
      nameEn: 'Swing Boat House Door',
      position: [0.45, 0, -7.2],
      radius: 1.3,
      guideYawRad: 0.12,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'ascent-b-1-arch',
      order: 1,
      nameZh: 'B 大拱门近角',
      nameEn: 'B Main Arch Corner',
      calloutZh: '拱门近角',
      calloutEn: 'B Main Arch',
      stance: 'standing',
      waypointIndex: 0,
      position: [4.2, 0, -5.4],
      facingYawRad: facingToward([4.2, 0, -5.4], [-1.85, 0, 0.6]),
      safePos: [0.6, 0, 0.6],
      peekPos: [-1.85, 0, 0.6],
      tipZh: 'B 大前压霰弹枪常躲右侧拱门死角，先向左小拉清净近点。',
      tipEn: 'Shotgun defenders often tuck inside the right B Main Arch corner; slice left to clear.',
    },
    {
      id: 'ascent-b-2-stairs',
      order: 2,
      nameZh: '右侧台阶位',
      nameEn: 'B Stairs Crest',
      calloutZh: '台阶',
      calloutEn: 'Stairs',
      stance: 'standing',
      waypointIndex: 1,
      position: [5.8, 0, -14.4],
      facingYawRad: facingToward([5.8, 0, -14.4], [-3.55, 0, -7.2]),
      safePos: [-4.35, 0, -7.2],
      peekPos: [-3.55, 0, -7.2],
      tipZh: '贴紧 B 大左侧墙壁向右微切，第一时间锁定右侧台阶头线。',
      tipEn: 'Hug the left B Main wall and micro-slice right to isolate B Stairs first.',
    },
    {
      id: 'ascent-b-3-market',
      order: 3,
      nameZh: '市场门口直架',
      nameEn: 'Market Doorway',
      calloutZh: '市场门',
      calloutEn: 'Market Door',
      stance: 'standing',
      waypointIndex: 1,
      position: [4.2, 0, -16.8],
      facingYawRad: facingToward([4.2, 0, -16.8], [-2.62, 0, -7.2]),
      safePos: [-3.55, 0, -7.2],
      peekPos: [-2.62, 0, -7.2],
      tipZh: '市场门是冥驹/步枪高频主架点，切出前准星务必停在门框内侧。',
      tipEn: 'Market Door is the primary Operator hold; pre-place your crosshair inside the door jamb.',
    },
    {
      id: 'ascent-b-4-logs',
      order: 4,
      nameZh: '市场外木头蹲位',
      nameEn: 'Logs Stack Crouch',
      calloutZh: '木头位',
      calloutEn: 'Logs',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.7, 0, -18.0],
      facingYawRad: facingToward([1.7, 0, -18.0], [-2.1, 0, -7.2]),
      safePos: [-2.62, 0, -7.2],
      peekPos: [-2.1, 0, -7.2],
      tipZh: '木头位旁常有蹲姿交叉火力，切过市场门后微压准星。',
      tipEn: 'Check the crouched off-angle beside Logs immediately after clearing Market.',
    },
    {
      id: 'ascent-b-5-lane',
      order: 5,
      nameZh: '左侧高台走廊',
      nameEn: 'Outer Lane Walkway',
      calloutZh: '走廊',
      calloutEn: 'Lane',
      stance: 'standing',
      waypointIndex: 3,
      position: [-4.45, 0, -19.6],
      facingYawRad: facingToward([-4.45, 0, -19.6], [-0.85, 0, -7.2]),
      safePos: [-1.65, 0, -7.2],
      peekPos: [-0.85, 0, -7.2],
      tipZh: '走廊与 B 大同处 y=0m 平面，向右切过左门框时保持水平头线。',
      tipEn: 'Lane sits level with B Main at y=0m; keep your crosshair flat on the 1.56m horizon.',
    },
    {
      id: 'ascent-b-6-pit',
      order: 6,
      nameZh: '下沉包点头皮位',
      nameEn: 'Sunken Site Pit',
      calloutZh: '下沉包点位',
      calloutEn: 'Site Pit',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [-2.45, -0.85, -20.8],
      facingYawRad: facingToward([-2.45, -0.85, -20.8], [0.05, 0, -7.2]),
      safePos: [-0.85, 0, -7.2],
      peekPos: [0.05, 0, -7.2],
      tipZh: '包点整体下沉 -0.85m 且有矮墙头皮位，出枪前主动向下压枪约 3.6°！',
      tipEn: 'B Site Pit sits 0.85m below B Main behind low cover; pitch down ~3.6 deg before peeking.',
    },
    {
      id: 'ascent-b-7-boathouse',
      order: 7,
      nameZh: '后点船屋门口',
      nameEn: 'Boat House Entrance',
      calloutZh: '船屋口',
      calloutEn: 'Boat House',
      stance: 'standing',
      waypointIndex: 4,
      position: [-0.8, -0.85, -24.2],
      facingYawRad: facingToward([-0.8, -0.85, -24.2], [1.35, 0, -7.2]),
      safePos: [0.45, 0, -7.2],
      peekPos: [1.35, 0, -7.2],
      tipZh: '最后越过包点绿箱右侧边缘，清理同样位于下沉层 (-0.85m) 的船屋口。',
      tipEn: 'Step past the central site crate to clear Boat House at the back of the -0.85m pit.',
    },
  ],
  overPeekProbes: [
    {
      id: 'ascent-b-overpeek-choke',
      wideFloorPos: [0.05, 0, -7.2],
      unclearedStartIndex: 1,
      descriptionZh: '直接横拉至 B 大出口中心，同时暴露台阶、市场门、木头位、走廊与下沉包点 5 条枪线',
      descriptionEn: 'Wide-swinging to B Main center exposes Stairs, Market Door, Logs, Lane, and Site Pit at once',
    },
  ],
};

const BIND_A_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 5.5,
  ceilingY: 6.5,
};

const BIND_A_SHORT_ROUTE: PreaimMapRoute = {
  id: 'bind-a-short',
  mapId: 'bind',
  side: 'attack',
  nameZh: 'A 短推进',
  nameEn: 'A Short Push',
  calloutZh: '小黑屋 → 近点箱 → 卡车 → 三箱/浴室/高塔',
  calloutEn: 'Lamps -> Close Box -> Truck -> Triple / Showers / Tower',
  summaryZh: '先清 A 短左侧小黑屋口，再从 A 短出口由右向左依次切开近点箱、卡车头皮位、三箱、浴室出口与 2.6m 二楼高塔。',
  summaryEn: 'Clear Lamps Door first, then slice right-to-left out of A Short across Close Box, Truck head-glitch, Triple Box, Showers Exit, and 2.6m Heaven Tower.',
  accentHex: '#F59E0B',
  baseFloorY: 0,
  arenaBounds: BIND_A_BOUNDS,
  playerSpawn: [-0.6, 0, 3.4, 0],
  floorZones: [],
  ramps: [],
  boxes: [
    ...createPerimeterWalls('bind-a', BIND_A_BOUNDS),
    // Left A-Short wall framing Lamps Doorway alcove
    {
      id: 'bind-a-lamps-front-wall',
      kind: 'wall',
      center: [-5.5, 2.6, -2.25],
      size: [8.0, 5.2, 0.7],
      headLineTrim: true,
      labelZh: '小黑屋前墙',
      labelEn: 'LAMPS WALL',
    },
    // A-Short dogleg baffle
    {
      id: 'bind-a-short-baffle',
      kind: 'wall',
      center: [4.2, 2.6, -5.05],
      size: [10.6, 5.2, 0.7],
      headLineTrim: true,
    },
    // A-Short Exit Choke Walls (opening x in [-1.8, +1.8] at z in [-9.6, -8.8])
    {
      id: 'bind-a-choke-left',
      kind: 'wall',
      center: [-5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
      labelZh: 'A 短出口',
      labelEn: 'A SHORT',
    },
    {
      id: 'bind-a-choke-right',
      kind: 'wall',
      center: [5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
    },
    // Close left site crate beside Close Box defender
    {
      id: 'bind-a-close-crate',
      kind: 'crate',
      center: [-6.8, 1.1, -13.9],
      size: [1.3, 2.2, 1.3],
      accentHex: '#D97706',
      headLineTrim: true,
      labelZh: '近点箱',
      labelEn: 'CLOSE BOX',
    },
    // Bind A Truck flatbed 1.40m head-glitch cover + cab block on far left
    {
      id: 'bind-a-truck-bed',
      kind: 'head_glitch',
      center: [-2.4, 0.7, -15.9],
      size: [2.2, 1.4, 0.7],
      accentHex: '#CA8A04',
      labelZh: '卡车车斗',
      labelEn: 'TRUCK BED',
    },
    {
      id: 'bind-a-truck-cab',
      kind: 'crate',
      center: [-4.0, 1.25, -16.1],
      size: [1.0, 2.5, 1.3],
      accentHex: '#B45309',
    },
    // Iconic Bind A Triple Radianite Stack
    {
      id: 'bind-a-triple-box',
      kind: 'radianite',
      center: [-0.55, 1.35, -19.5],
      size: [1.5, 2.7, 1.5],
      accentHex: '#2B9C8F',
      headLineTrim: true,
      labelZh: '三箱',
      labelEn: 'TRIPLE BOX',
    },
    // Showers Exit arch column on right side of A Site
    {
      id: 'bind-a-showers-pillar',
      kind: 'pillar',
      center: [4.95, 2.3, -21.4],
      size: [1.2, 4.6, 1.3],
      labelZh: '浴室口',
      labelEn: 'SHOWERS',
    },
    // Elevated Bind A Heaven Tower platform (top y = 2.60m) + railing
    {
      id: 'bind-a-heaven-tower',
      kind: 'platform',
      center: [6.3, 1.3, -22.8],
      size: [3.8, 2.6, 3.6],
      solidCover: true,
      labelZh: '二楼高塔 2.6m',
      labelEn: 'TOWER 2.6M',
    },
    {
      id: 'bind-a-tower-railing',
      kind: 'railing',
      center: [6.3, 3.0, -21.05],
      size: [3.8, 0.8, 0.08],
      solidCover: false,
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'bind-a-wp-0',
      nameZh: 'A 短前段清小黑屋口',
      nameEn: 'A Short -> Lamps Door',
      position: [-0.6, 0, 0.6],
      radius: 1.5,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'bind-a-wp-1',
      nameZh: '贴右墙切近点箱与卡车',
      nameEn: 'Right Wall -> Close Box & Truck',
      position: [4.4, 0, -7.2],
      radius: 1.4,
      guideYawRad: 0.78,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'bind-a-wp-2',
      nameZh: '切包点中心三箱',
      nameEn: 'Slice Triple Box',
      position: [2.32, 0, -7.2],
      radius: 1.2,
      guideYawRad: 0.14,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'bind-a-wp-3',
      nameZh: '切浴室出口与二楼高塔',
      nameEn: 'Clear Showers & Heaven Tower',
      position: [1.7, 0, -7.2],
      radius: 1.3,
      guideYawRad: -0.32,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'bind-a-1-lamps',
      order: 1,
      nameZh: '小黑屋门口',
      nameEn: 'Lamps Doorway',
      calloutZh: '小黑屋口',
      calloutEn: 'Lamps Door',
      stance: 'standing',
      waypointIndex: 0,
      position: [-4.3, 0, -5.5],
      facingYawRad: facingToward([-4.3, 0, -5.5], [1.85, 0, 0.6]),
      safePos: [-0.6, 0, 0.6],
      peekPos: [1.85, 0, 0.6],
      tipZh: 'A 短推进生死点：先向右拉身位架死小黑屋口，避免出包点时遭侧翼背刺。',
      tipEn: 'Always clear Lamps Doorway on the left before committing out of A Short.',
    },
    {
      id: 'bind-a-2-close-box',
      order: 2,
      nameZh: 'A 短近点箱侧',
      nameEn: 'Close Box Crouch',
      calloutZh: '近点箱侧',
      calloutEn: 'Close Box',
      stance: 'crouch',
      waypointIndex: 1,
      position: [-5.6, 0, -14.2],
      facingYawRad: facingToward([-5.6, 0, -14.2], [3.55, 0, -7.2]),
      safePos: [4.4, 0, -7.2],
      peekPos: [3.55, 0, -7.2],
      tipZh: '出 A 短左侧近点箱常有判官/幻象蹲架（1.08m 头线），小身位先排近点。',
      tipEn: 'Check the close-left box crouch off-angle tightly before swinging wider onto Truck.',
    },
    {
      id: 'bind-a-3-truck',
      order: 3,
      nameZh: '卡车车斗头皮位',
      nameEn: 'Truck Head-Glitch',
      calloutZh: '卡车头皮位',
      calloutEn: 'Truck',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [-2.6, 0, -16.8],
      facingYawRad: facingToward([-2.6, 0, -16.8], [2.32, 0, -7.2]),
      safePos: [3.1, 0, -7.2],
      peekPos: [2.32, 0, -7.2],
      tipZh: '卡车车斗高 1.40m，防守方仅露头顶约 16cm，预瞄紧贴车斗上沿！',
      tipEn: 'Bind A Truck bed is a classic 1.40m head-glitch; anchor crosshair flush above the top rail.',
    },
    {
      id: 'bind-a-4-triple',
      order: 4,
      nameZh: '包点三箱右侧',
      nameEn: 'Triple Box Edge',
      calloutZh: '三箱',
      calloutEn: 'Triple Box',
      stance: 'standing',
      waypointIndex: 2,
      position: [0.65, 0, -19.2],
      facingYawRad: facingToward([0.65, 0, -19.2], [1.7, 0, -7.2]),
      safePos: [2.32, 0, -7.2],
      peekPos: [1.7, 0, -7.2],
      tipZh: '三箱边缘是包点核心交叉架点，保持标准 1.56m 站姿头线急停点射。',
      tipEn: 'Triple Box is the primary site anchor hold; counter-strafe cleanly at standing head level.',
    },
    {
      id: 'bind-a-5-showers',
      order: 5,
      nameZh: '浴室出口',
      nameEn: 'Showers Exit',
      calloutZh: '浴室出口',
      calloutEn: 'Showers Exit',
      stance: 'standing',
      waypointIndex: 3,
      position: [3.55, 0, -21.2],
      facingYawRad: facingToward([3.55, 0, -21.2], [1.22, 0, -7.2]),
      safePos: [1.7, 0, -7.2],
      peekPos: [1.22, 0, -7.2],
      tipZh: '切过三箱后优先排查浴室出口补防枪线，暂勿大拉暴露给二楼高塔。',
      tipEn: 'Isolate Showers Exit before exposing your shoulder to the elevated Heaven Tower.',
    },
    {
      id: 'bind-a-6-heaven-tower',
      order: 6,
      nameZh: '二楼高塔狙位',
      nameEn: 'Heaven Tower',
      calloutZh: '二楼高塔',
      calloutEn: 'Heaven Tower',
      stance: 'standing',
      waypointIndex: 3,
      position: [6.2, 2.6, -22.4],
      facingYawRad: facingToward([6.2, 2.6, -22.4], [0.55, 0, -7.2]),
      safePos: [1.22, 0, -7.2],
      peekPos: [0.55, 0, -7.2],
      tipZh: '二楼高塔海拔 y=2.6m，切出前先将准星大幅拉高对准塔台护栏上方头线！',
      tipEn: 'Heaven Tower sits at y=2.6m; elevate pitch sharply above the tower railing before peeking.',
    },
  ],
  overPeekProbes: [
    {
      id: 'bind-a-overpeek-short',
      wideFloorPos: [0.55, 0, -7.2],
      unclearedStartIndex: 1,
      descriptionZh: '从 A 短直接大步干拉出点，同时暴露近点箱、卡车、三箱、浴室与二楼高塔 5 个枪位',
      descriptionEn: 'Dry wide-swinging out of A Short exposes Close Box, Truck, Triple, Showers, and Heaven Tower at once',
    },
  ],
};

const BIND_B_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 5.5,
  ceilingY: 6.2,
};

const BIND_B_LONG_ROUTE: PreaimMapRoute = {
  id: 'bind-b-long',
  mapId: 'bind',
  side: 'attack',
  nameZh: 'B 长进点',
  nameEn: 'B Long Entry',
  calloutZh: '花园口 → 手肘 → 包点柱 → 后点/大厅/警家',
  calloutEn: 'Garden -> Elbow -> Site Pillar -> Back Site / Hall / CT',
  summaryZh: '先清花园口前顶，再从花园拱门由右向左逐帧切开手肘、包点集装箱柱侧、后点凹槽、大厅门与警家口。',
  summaryEn: 'Clear Garden Arch push first, then slice right-to-left through Garden across Elbow, Site Pillar, Back Site cubby, Hall Door, and CT Door.',
  accentHex: '#F59E0B',
  baseFloorY: 0,
  arenaBounds: BIND_B_BOUNDS,
  playerSpawn: [0.6, 0, 3.4, 0],
  floorZones: [
    {
      id: 'bind-b-hall-step',
      xRange: [2.2, 8.8],
      zRange: [-25.5, -18.4],
      elevationY: 0.35,
      labelZh: '大厅台阶 +0.35m',
      labelEn: 'HALL STEP +0.35M',
    },
  ],
  ramps: [
    {
      id: 'bind-b-hall-ramp',
      slopeAxis: 'z',
      xRange: [2.2, 8.8],
      zRange: [-18.4, -17.0],
      yAtMin: 0.35,
      yAtMax: 0,
    },
  ],
  boxes: [
    ...createPerimeterWalls('bind-b', BIND_B_BOUNDS),
    // Right B-Long corner wall framing Garden Arch alcove
    {
      id: 'bind-b-garden-front-wall',
      kind: 'wall',
      center: [5.5, 2.6, -2.25],
      size: [8.0, 5.2, 0.7],
      headLineTrim: true,
      labelZh: '花园前墙',
      labelEn: 'GARDEN WALL',
    },
    // B-Long dogleg baffle
    {
      id: 'bind-b-long-baffle',
      kind: 'wall',
      center: [-4.2, 2.6, -5.05],
      size: [10.6, 5.2, 0.7],
      headLineTrim: true,
    },
    // Garden Exit Choke Walls (opening x in [-1.8, +1.8] at z in [-9.6, -8.8])
    {
      id: 'bind-b-choke-left',
      kind: 'wall',
      center: [-5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
      labelZh: '花园拱门',
      labelEn: 'GARDEN ARCH',
    },
    {
      id: 'bind-b-choke-right',
      kind: 'wall',
      center: [5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
    },
    // Elbow doorway pillar on left of B Site
    {
      id: 'bind-b-elbow-frame',
      kind: 'pillar',
      center: [-7.1, 2.3, -14.2],
      size: [1.3, 4.6, 1.4],
      labelZh: '手肘口',
      labelEn: 'ELBOW',
    },
    // Iconic central B-Site Tube / Container Pillar
    {
      id: 'bind-b-site-tube',
      kind: 'radianite',
      center: [-1.15, 1.4, -17.6],
      size: [1.5, 2.8, 2.2],
      accentHex: '#D97706',
      headLineTrim: true,
      labelZh: '包点大柱',
      labelEn: 'SITE PILLAR',
    },
    // Back Site low alcove framing wall
    {
      id: 'bind-b-backsite-frame',
      kind: 'pillar',
      center: [-0.45, 2.1, -23.6],
      size: [1.0, 4.2, 1.0],
      labelZh: '后点凹槽',
      labelEn: 'BACK SITE',
    },
    // Hall Door 1.40m parapet on the +0.35m step (y: 0.35 .. 1.75m)
    {
      id: 'bind-b-hall-headglitch',
      kind: 'head_glitch',
      center: [3.55, 1.05, -21.1],
      size: [2.0, 1.4, 0.45],
      labelZh: '大厅矮墙',
      labelEn: 'HALL PARAPET',
    },
    // CT Door frame on far right
    {
      id: 'bind-b-ct-frame',
      kind: 'pillar',
      center: [7.1, 2.5, -19.4],
      size: [1.2, 5.0, 1.3],
      labelZh: '警家口',
      labelEn: 'CT DOOR',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'bind-b-wp-0',
      nameZh: 'B 长清花园口近点',
      nameEn: 'B Long -> Garden Arch',
      position: [0.6, 0, 0.6],
      radius: 1.5,
      guideYawRad: -0.42,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'bind-b-wp-1',
      nameZh: '花园右墙切手肘与包点柱',
      nameEn: 'Garden Right -> Elbow & Pillar',
      position: [4.35, 0, -7.2],
      radius: 1.4,
      guideYawRad: 0.78,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'bind-b-wp-2',
      nameZh: '切后点凹槽蹲位',
      nameEn: 'Slice Back Site Cubby',
      position: [2.25, 0, -7.2],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'bind-b-wp-3',
      nameZh: '切大厅门与警家口',
      nameEn: 'Clear Hall Door & CT Door',
      position: [1.62, 0, -7.2],
      radius: 1.3,
      guideYawRad: -0.35,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'bind-b-1-garden',
      order: 1,
      nameZh: '花园口前顶位',
      nameEn: 'Garden Arch Hold',
      calloutZh: '花园口',
      calloutEn: 'Garden Arch',
      stance: 'standing',
      waypointIndex: 0,
      position: [4.2, 0, -5.4],
      facingYawRad: facingToward([4.2, 0, -5.4], [-1.85, 0, 0.6]),
      safePos: [0.6, 0, 0.6],
      peekPos: [-1.85, 0, 0.6],
      tipZh: '进花园前先向左切开花园口前顶冥驹/步枪位，确认安全再贴近拱门。',
      tipEn: 'Slice left in B Long to clear aggressive Garden Arch holds before approaching site.',
    },
    {
      id: 'bind-b-2-elbow',
      order: 2,
      nameZh: '左侧手肘位',
      nameEn: 'Elbow Entrance',
      calloutZh: '手肘位',
      calloutEn: 'Elbow',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.6, 0, -14.4],
      facingYawRad: facingToward([-5.6, 0, -14.4], [3.5, 0, -7.2]),
      safePos: [4.35, 0, -7.2],
      peekPos: [3.5, 0, -7.2],
      tipZh: '绕到花园右侧掩体后，小步左切优先排净最左侧手肘出口。',
      tipEn: 'Stage on the right wall of Garden and micro-slice left to isolate Elbow first.',
    },
    {
      id: 'bind-b-3-pillar',
      order: 3,
      nameZh: '包点集装箱柱侧',
      nameEn: 'Site Pillar Side',
      calloutZh: '包点柱侧',
      calloutEn: 'Site Pillar',
      stance: 'standing',
      waypointIndex: 1,
      position: [-2.4, 0, -17.2],
      facingYawRad: facingToward([-2.4, 0, -17.2], [2.25, 0, -7.2]),
      safePos: [3.05, 0, -7.2],
      peekPos: [2.25, 0, -7.2],
      tipZh: '包点金属集装箱左边缘高频有人探头反清，保持水平头线预瞄。',
      tipEn: 'Keep crosshair tight on the left edge of the central B Site container pillar.',
    },
    {
      id: 'bind-b-4-backsite',
      order: 4,
      nameZh: '包点后点凹槽',
      nameEn: 'Back Site Cubby',
      calloutZh: '后点凹槽',
      calloutEn: 'Back Site',
      stance: 'crouch',
      waypointIndex: 2,
      position: [0.85, 0, -22.6],
      facingYawRad: facingToward([0.85, 0, -22.6], [1.62, 0, -7.2]),
      safePos: [2.25, 0, -7.2],
      peekPos: [1.62, 0, -7.2],
      tipZh: '后点深处凹槽极易藏蹲姿老六（1.08m 头线），远距离微调需极稳。',
      tipEn: 'Defenders often crouch deep in Back Site cubby; hold micro-precision at 15m+.',
    },
    {
      id: 'bind-b-5-hall',
      order: 5,
      nameZh: '后点大厅门头皮位',
      nameEn: 'Hall Door Parapet',
      calloutZh: '大厅门',
      calloutEn: 'Hall Door',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [3.65, 0.35, -22.0],
      facingYawRad: facingToward([3.65, 0.35, -22.0], [1.12, 0, -7.2]),
      safePos: [1.62, 0, -7.2],
      peekPos: [1.12, 0, -7.2],
      tipZh: '大厅门高出地面 +0.35m 且带矮墙掩护（头线 1.91m），预瞄略微上抬！',
      tipEn: 'Hall Door sits +0.35m higher behind a head-glitch parapet; raise crosshair slightly.',
    },
    {
      id: 'bind-b-6-ct',
      order: 6,
      nameZh: '右侧警家门口',
      nameEn: 'CT Spawn Door',
      calloutZh: '警家口',
      calloutEn: 'CT Door',
      stance: 'standing',
      waypointIndex: 3,
      position: [5.85, 0.35, -19.2],
      facingYawRad: facingToward([5.85, 0.35, -19.2], [0.4, 0, -7.2]),
      safePos: [1.12, 0, -7.2],
      peekPos: [0.4, 0, -7.2],
      tipZh: '最后切出花园中线，预瞄同样处于 +0.35m 台阶层的警家回防口。',
      tipEn: 'Finish the slice by pre-aiming CT Spawn Door on the +0.35m raised right ledge.',
    },
  ],
  overPeekProbes: [
    {
      id: 'bind-b-overpeek-garden',
      wideFloorPos: [0.4, 0, -7.2],
      unclearedStartIndex: 1,
      descriptionZh: '未切角直接冲出花园拱门正中，同时暴露手肘、包点柱、后点、大厅门与警家口 5 条枪线',
      descriptionEn: 'Swinging straight into Garden Arch center exposes Elbow, Site Pillar, Back Site, Hall Door, and CT Door simultaneously',
    },
  ],
};

const HAVEN_A_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -30.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

const HAVEN_A_LONG_ROUTE: PreaimMapRoute = {
  id: 'haven-a-long',
  mapId: 'haven',
  side: 'attack',
  nameZh: 'A 长接斜坡',
  nameEn: 'A Long & Ramp',
  calloutZh: 'A 长拐角 → 沙袋 → 斜坡顶 → 包点/桥下/二楼窗',
  calloutEn: 'Long Corner -> Sandbags -> Ramp Top -> Default / Hell / Heaven',
  summaryZh: '清完 A 长拐角与沙袋头皮位后，沿 A 长真实 3D 斜坡上行至 +0.95m 坡顶，依次切开包点箱、桥下、2.65m 二楼窗口与警家口。',
  summaryEn: 'Clear Long Corner and Sandbags head-glitch, climb the 3D sloped A-Long Ramp (+0.95m), then slice Ramp Top, Default, Hell, 2.65m Heaven Window, and CT.',
  accentHex: '#2DD4BF',
  baseFloorY: 0,
  arenaBounds: HAVEN_A_BOUNDS,
  playerSpawn: [-0.6, 0, 3.6, 0],
  floorZones: [
    {
      id: 'haven-a-ramp-top-deck',
      xRange: [-5.2, 5.5],
      zRange: [-16.2, -13.0],
      elevationY: 0.95,
      labelZh: '斜坡顶平台 +0.95m',
      labelEn: 'RAMP TOP +0.95M',
    },
    {
      id: 'haven-a-ramp-left-ledge',
      xRange: [-8.5, -5.2],
      zRange: [-21.5, -19.2],
      elevationY: 0.95,
    },
  ],
  ramps: [
    {
      id: 'haven-a-long-up-ramp',
      slopeAxis: 'z',
      xRange: [-4.8, 5.2],
      zRange: [-13.0, -10.6],
      yAtMin: 0.95,
      yAtMax: 0,
      labelZh: 'A 长上坡',
      labelEn: 'A LONG RAMP',
    },
    {
      id: 'haven-a-site-down-ramp',
      slopeAxis: 'z',
      xRange: [-5.2, 5.5],
      zRange: [-18.0, -16.2],
      yAtMin: 0,
      yAtMax: 0.95,
    },
  ],
  boxes: [
    ...createPerimeterWalls('haven-a', HAVEN_A_BOUNDS),
    // Left A-Lobby corner wall framing Long Corner
    {
      id: 'haven-a-long-corner-wall',
      kind: 'wall',
      center: [-5.5, 2.6, -1.85],
      size: [8.0, 5.2, 0.7],
      headLineTrim: true,
      labelZh: 'A 长拐角墙',
      labelEn: 'A LONG CORNER',
    },
    // Mid A-Long baffle wall separating Lobby from Sandbags
    {
      id: 'haven-a-lobby-baffle',
      kind: 'wall',
      center: [4.2, 2.6, -4.85],
      size: [10.6, 5.2, 0.7],
      headLineTrim: true,
    },
    // Right Bricks corner pillar framing Sandbags peek
    {
      id: 'haven-a-bricks-pillar',
      kind: 'wall',
      center: [4.95, 2.6, -7.25],
      size: [9.1, 5.2, 0.7],
      headLineTrim: true,
      labelZh: '砖墙拐角',
      labelEn: 'BRICKS CORNER',
    },
    // Sandbags 1.40m head-glitch barrier
    {
      id: 'haven-a-sandbags',
      kind: 'head_glitch',
      center: [3.3, 0.7, -8.75],
      size: [2.6, 1.4, 0.45],
      accentHex: '#B45309',
      labelZh: '沙袋掩体',
      labelEn: 'SANDBAGS',
    },
    // Ramp-foot left bend wall isolating Site sightlines from Mid A-Long
    {
      id: 'haven-a-ramp-foot-wall',
      kind: 'wall',
      center: [-4.55, 2.8, -10.3],
      size: [9.9, 5.6, 0.6],
      headLineTrim: true,
    },
    // A-Ramp Top Choke Walls (opening x in [-1.8, +1.8] at z in [-15.6, -14.8])
    {
      id: 'haven-a-choke-left',
      kind: 'wall',
      center: [-5.65, 3.1, -15.2],
      size: [7.7, 6.2, 0.8],
      headLineTrim: true,
      labelZh: 'A 坡顶出口',
      labelEn: 'A RAMP EXIT',
    },
    {
      id: 'haven-a-choke-right',
      kind: 'wall',
      center: [5.65, 3.1, -15.2],
      size: [7.7, 6.2, 0.8],
      headLineTrim: true,
    },
    // Haven A Default Site Radianite Box
    {
      id: 'haven-a-default-box',
      kind: 'radianite',
      center: [-1.05, 1.25, -23.5],
      size: [1.5, 2.5, 1.5],
      accentHex: '#0D9488',
      headLineTrim: true,
      labelZh: '包点默认箱',
      labelEn: 'SITE DEFAULT',
    },
    // Elevated Heaven Window overhang slab (top y = 2.65m, clear 2.41m underside above Hell)
    {
      id: 'haven-a-heaven-slab',
      kind: 'platform',
      center: [2.4, 2.53, -27.8],
      size: [6.8, 0.24, 4.0],
      solidCover: true,
      labelZh: '二楼窗口 2.65m',
      labelEn: 'HEAVEN 2.65M',
    },
    // Heaven Window framing side jambs & low window sill
    {
      id: 'haven-a-heaven-sill',
      kind: 'railing',
      center: [3.45, 3.05, -25.85],
      size: [2.6, 0.8, 0.12],
      solidCover: false,
    },
    {
      id: 'haven-a-heaven-jamb-l',
      kind: 'pillar',
      center: [1.5, 4.1, -25.9],
      size: [0.6, 2.9, 0.3],
      solidCover: false,
    },
    {
      id: 'haven-a-heaven-jamb-r',
      kind: 'pillar',
      center: [5.3, 4.1, -25.9],
      size: [0.6, 2.9, 0.3],
      solidCover: false,
    },
    // CT Connector arch pillar on right of A Site
    {
      id: 'haven-a-ct-pillar',
      kind: 'pillar',
      center: [7.0, 2.4, -23.6],
      size: [1.2, 4.8, 1.3],
      labelZh: '警家口',
      labelEn: 'CT ARCH',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'haven-a-wp-0',
      nameZh: 'A 厅切 A 长拐角',
      nameEn: 'A Lobby -> Long Corner',
      position: [-0.6, 0, 1.0],
      radius: 1.5,
      guideYawRad: 0.45,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'haven-a-wp-1',
      nameZh: 'A 长中段清沙袋头皮位',
      nameEn: 'Mid A Long -> Sandbags',
      position: [-0.6, 0, -5.9],
      radius: 1.4,
      guideYawRad: -0.78,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'haven-a-wp-2',
      nameZh: '登坡顶切斜坡顶与默认箱',
      nameEn: 'Ramp Crest -> Ramp Top & Default',
      position: [4.35, 0.95, -13.2],
      radius: 1.5,
      guideYawRad: 0.78,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'haven-a-wp-3',
      nameZh: '坡顶双层清桥下与二楼窗',
      nameEn: 'Ramp Crest -> Hell & Heaven Window',
      position: [2.22, 0.95, -13.2],
      radius: 1.3,
      guideYawRad: 0.05,
      peekVector: [-1, 0, 0],
    },
    {
      index: 4,
      id: 'haven-a-wp-4',
      nameZh: '坡顶中心清警家连接口',
      nameEn: 'Ramp Center -> CT Connector',
      position: [1.12, 0.95, -13.2],
      radius: 1.3,
      guideYawRad: -0.45,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'haven-a-1-long-corner',
      order: 1,
      nameZh: 'A 长左侧拐角',
      nameEn: 'A Long Corner',
      calloutZh: 'A 长拐角',
      calloutEn: 'Long Corner',
      stance: 'standing',
      waypointIndex: 0,
      position: [-4.2, 0, -4.8],
      facingYawRad: facingToward([-4.2, 0, -4.8], [2.15, 0, 1.0]),
      safePos: [-0.6, 0, 1.0],
      peekPos: [2.15, 0, 1.0],
      tipZh: '开局第一道前压重灾区：向右横拉优先架死 A 长左侧深拐角。',
      tipEn: 'Slice right from A Lobby to clear aggressive defenders holding A Long Corner.',
    },
    {
      id: 'haven-a-2-sandbags',
      order: 2,
      nameZh: 'A 长沙袋头皮位',
      nameEn: 'Sandbags Head-Glitch',
      calloutZh: '沙袋位',
      calloutEn: 'Sandbags',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [3.65, 0, -9.4],
      facingYawRad: facingToward([3.65, 0, -9.4], [-2.85, 0, -5.9]),
      safePos: [-0.6, 0, -5.9],
      peekPos: [-2.85, 0, -5.9],
      tipZh: '沙袋高 1.40m 仅露头顶，向左贴墙切出精准点杀后再上斜坡！',
      tipEn: 'Slice left to pick off the 1.40m Sandbags head-glitch before climbing A Long Ramp.',
    },
    {
      id: 'haven-a-3-ramp-top',
      order: 3,
      nameZh: '斜坡顶近角',
      nameEn: 'Ramp Top Ledge',
      calloutZh: '斜坡顶',
      calloutEn: 'Ramp Top',
      stance: 'standing',
      waypointIndex: 2,
      position: [-5.6, 0.95, -20.4],
      facingYawRad: facingToward([-5.6, 0.95, -20.4], [3.5, 0.95, -13.2]),
      safePos: [4.35, 0.95, -13.2],
      peekPos: [3.5, 0.95, -13.2],
      tipZh: '走上 +0.95m 斜坡顶平台后贴右墙左切，先排左侧斜坡顶同层近角。',
      tipEn: 'After climbing onto the +0.95m ramp crest, hug right cover and slice Ramp Top left ledge.',
    },
    {
      id: 'haven-a-4-site-default',
      order: 4,
      nameZh: '包点默认箱侧',
      nameEn: 'Site Default Box',
      calloutZh: '包点箱后',
      calloutEn: 'Site Default',
      stance: 'standing',
      waypointIndex: 2,
      position: [-2.3, 0, -23.2],
      facingYawRad: facingToward([-2.3, 0, -23.2], [2.22, 0.95, -13.2]),
      safePos: [3.05, 0.95, -13.2],
      peekPos: [2.22, 0.95, -13.2],
      tipZh: '你处于 +0.95m 坡顶俯视 y=0m 包点默认箱，预瞄需微向下压约 5.3°！',
      tipEn: 'You are +0.95m above A Site floor; pitch down ~5.3 deg toward Default Box head level.',
    },
    {
      id: 'haven-a-5-hell',
      order: 5,
      nameZh: '二楼桥下蹲位',
      nameEn: 'Under-Heaven Hell',
      calloutZh: '桥下',
      calloutEn: 'Hell',
      stance: 'crouch',
      waypointIndex: 3,
      position: [0.9, 0, -26.8],
      facingYawRad: facingToward([0.9, 0, -26.8], [1.62, 0.95, -13.2]),
      safePos: [2.22, 0.95, -13.2],
      peekPos: [1.62, 0.95, -13.2],
      tipZh: '桥下深处常有蹲姿阴人，切二楼窗口前先压低准星排查桥下暗角。',
      tipEn: 'Check the deep crouched Hell pocket under Heaven before elevating to the window.',
    },
    {
      id: 'haven-a-6-heaven-window',
      order: 6,
      nameZh: '二楼核心窗口',
      nameEn: 'Heaven Window',
      calloutZh: '二楼窗口',
      calloutEn: 'Heaven Window',
      stance: 'standing',
      waypointIndex: 3,
      position: [3.45, 2.65, -27.6],
      facingYawRad: facingToward([3.45, 2.65, -27.6], [1.12, 0.95, -13.2]),
      safePos: [1.62, 0.95, -13.2],
      peekPos: [1.12, 0.95, -13.2],
      tipZh: '隐世修所标志性 y=2.65m 二楼狙击窗！清完桥下立刻大幅抬枪预瞄窗心。',
      tipEn: 'Iconic y=2.65m Haven A Heaven Window! Snap pitch upward immediately after clearing Hell.',
    },
    {
      id: 'haven-a-7-ct',
      order: 7,
      nameZh: '警家回防连接口',
      nameEn: 'CT Connector Arch',
      calloutZh: '警家连接口',
      calloutEn: 'CT Connector',
      stance: 'standing',
      waypointIndex: 4,
      position: [5.65, 0, -23.4],
      facingYawRad: facingToward([5.65, 0, -23.4], [0.25, 0.95, -13.2]),
      safePos: [1.12, 0.95, -13.2],
      peekPos: [0.25, 0.95, -13.2],
      tipZh: '最后由高窗压回包点底层，切出坡顶中心架死右侧警家连接口。',
      tipEn: 'Drop pitch back down to ground site elevation to clear CT Connector on the far right.',
    },
  ],
  overPeekProbes: [
    {
      id: 'haven-a-overpeek-ramp',
      wideFloorPos: [0.25, 0.95, -13.2],
      unclearedStartIndex: 2,
      descriptionZh: '冲上 A 长坡顶后直接大拉到坡口中央，同时暴露斜坡顶、默认箱、桥下、二楼窗口与警家口 5 条枪线',
      descriptionEn: 'Cresting A Long Ramp straight into the middle exposes Ramp Top, Default, Hell, Heaven Window, and CT simultaneously',
    },
  ],
};

const HAVEN_C_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 5.5,
  ceilingY: 6.4,
};

const HAVEN_C_LONG_ROUTE: PreaimMapRoute = {
  id: 'haven-c-long',
  mapId: 'haven',
  side: 'attack',
  nameZh: 'C 长清点',
  nameEn: 'C Long Execution',
  calloutZh: '左侧凹槽 → 前台子 → 木头/车库 → 后高台/深角',
  calloutEn: 'C Cubby -> Front Plat -> Logs / Garage -> Back Plat / Corner',
  summaryZh: '先清 C 长中段左侧凹槽，再贴 C 长左墙向右逐帧切开前台子头皮位、木头位、车库侧门、后点高台、包点深角与警家回防口。',
  summaryEn: 'Clear C Long Cubby first, then hug the left C Long wall and slice right across Front Plat head-glitch, Logs, Garage Side, Back Plat, Site Corner, and CT Cross.',
  accentHex: '#2DD4BF',
  baseFloorY: 0,
  arenaBounds: HAVEN_C_BOUNDS,
  playerSpawn: [-0.6, 0, 3.4, 0],
  floorZones: [
    {
      id: 'haven-c-front-plat-zone',
      xRange: [3.6, 7.2],
      zRange: [-16.0, -13.6],
      elevationY: 0.55,
      labelZh: '前台子 +0.55m',
      labelEn: 'FRONT PLAT +0.55M',
    },
    {
      id: 'haven-c-back-plat-zone',
      xRange: [-2.4, 1.4],
      zRange: [-23.8, -19.8],
      elevationY: 0.65,
      labelZh: '后点高台 +0.65m',
      labelEn: 'BACK PLAT +0.65M',
    },
  ],
  ramps: [
    {
      id: 'haven-c-back-plat-ramp',
      slopeAxis: 'z',
      xRange: [-2.4, 1.4],
      zRange: [-19.8, -17.8],
      yAtMin: 0.65,
      yAtMax: 0,
      labelZh: '后高台斜坡',
      labelEn: 'PLAT RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('haven-c', HAVEN_C_BOUNDS),
    // Left C-Long Cubby framing wall
    {
      id: 'haven-c-cubby-front-wall',
      kind: 'wall',
      center: [-5.5, 2.6, -2.25],
      size: [8.0, 5.2, 0.7],
      headLineTrim: true,
      labelZh: '凹槽前墙',
      labelEn: 'C CUBBY WALL',
    },
    // C-Long mid dogleg baffle
    {
      id: 'haven-c-long-baffle',
      kind: 'wall',
      center: [4.2, 2.6, -5.05],
      size: [10.6, 5.2, 0.7],
      headLineTrim: true,
    },
    // C-Long Exit Choke Walls (opening x in [-1.8, +1.8] at z in [-9.6, -8.8])
    {
      id: 'haven-c-choke-left',
      kind: 'wall',
      center: [-5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
      labelZh: 'C 长出口',
      labelEn: 'C LONG EXIT',
    },
    {
      id: 'haven-c-choke-right',
      kind: 'wall',
      center: [5.65, 2.8, -9.2],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
    },
    // Front Plat 1.40m head-glitch parapet sitting on the +0.55m Front Plat (y: 0.55 .. 1.95m)
    {
      id: 'haven-c-front-plat-cover',
      kind: 'head_glitch',
      center: [5.2, 1.25, -14.0],
      size: [2.8, 1.4, 0.45],
      accentHex: '#0D9488',
      labelZh: '前台子掩体',
      labelEn: 'FRONT PLAT',
    },
    // Logs timber stack on C Site right
    {
      id: 'haven-c-logs',
      kind: 'crate',
      center: [5.1, 0.8, -17.4],
      size: [1.3, 1.6, 1.6],
      accentHex: '#92400E',
      labelZh: '木头堆',
      labelEn: 'LOGS',
    },
    // Garage Side doorframe column
    {
      id: 'haven-c-garage-frame',
      kind: 'pillar',
      center: [2.85, 2.3, -18.8],
      size: [1.1, 4.6, 1.2],
      labelZh: '车库侧门',
      labelEn: 'GARAGE',
    },
    // Central C-Site Radianite Crate beside Back Plat
    {
      id: 'haven-c-default-crate',
      kind: 'radianite',
      center: [0.45, 1.9, -21.8],
      size: [1.3, 2.5, 1.3],
      accentHex: '#2B9C8F',
      headLineTrim: true,
      labelZh: '后高台箱',
      labelEn: 'BACK PLAT',
    },
    // Deep C-Site Corner pillar
    {
      id: 'haven-c-corner-pillar',
      kind: 'pillar',
      center: [-4.8, 2.2, -23.4],
      size: [1.2, 4.4, 1.2],
      labelZh: '包点深角',
      labelEn: 'SITE CORNER',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'haven-c-wp-0',
      nameZh: 'C 长前段清左侧凹槽',
      nameEn: 'C Long -> Left Cubby',
      position: [-0.6, 0, 0.6],
      radius: 1.5,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'haven-c-wp-1',
      nameZh: '贴左墙切前台子与木头位',
      nameEn: 'Left Wall -> Front Plat & Logs',
      position: [-4.35, 0, -7.2],
      radius: 1.4,
      guideYawRad: -0.78,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'haven-c-wp-2',
      nameZh: '切车库侧门与后点高台',
      nameEn: 'Slice Garage & Back Plat',
      position: [-2.58, 0, -7.2],
      radius: 1.2,
      guideYawRad: -0.22,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'haven-c-wp-3',
      nameZh: '切包点深角与警家回防口',
      nameEn: 'Clear Site Corner & CT Cross',
      position: [-1.65, 0, -7.2],
      radius: 1.3,
      guideYawRad: 0.34,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'haven-c-1-cubby',
      order: 1,
      nameZh: 'C 长左侧凹槽',
      nameEn: 'C Long Cubby',
      calloutZh: '左侧凹槽',
      calloutEn: 'C Cubby',
      stance: 'standing',
      waypointIndex: 0,
      position: [-4.2, 0, -5.4],
      facingYawRad: facingToward([-4.2, 0, -5.4], [1.85, 0, 0.6]),
      safePos: [-0.6, 0, 0.6],
      peekPos: [1.85, 0, 0.6],
      tipZh: 'C 长推进必清左侧凹槽，确认无近点老六后再贴左侧长廊推进。',
      tipEn: 'Step right to check C Long left Cubby before hugging the left wall up toward site.',
    },
    {
      id: 'haven-c-2-front-plat',
      order: 2,
      nameZh: '前台子头皮位',
      nameEn: 'Front Plat Head-Glitch',
      calloutZh: '前台子头皮位',
      calloutEn: 'Front Plat',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [5.5, 0.55, -14.8],
      facingYawRad: facingToward([5.5, 0.55, -14.8], [-3.45, 0, -7.2]),
      safePos: [-4.35, 0, -7.2],
      peekPos: [-3.45, 0, -7.2],
      tipZh: '前台子高 +0.55m 且有掩体护胸（头线 2.11m），向右微切时准星略微上抬！',
      tipEn: 'Front Plat sits +0.55m up behind head-glitch cover; pre-elevate slightly above the lip.',
    },
    {
      id: 'haven-c-3-logs',
      order: 3,
      nameZh: '右侧木头蹲位',
      nameEn: 'Logs Stack Crouch',
      calloutZh: '木头位',
      calloutEn: 'Logs',
      stance: 'crouch',
      waypointIndex: 1,
      position: [3.9, 0, -17.2],
      facingYawRad: facingToward([3.9, 0, -17.2], [-2.58, 0, -7.2]),
      safePos: [-3.45, 0, -7.2],
      peekPos: [-2.58, 0, -7.2],
      tipZh: '清完前台子后把准星压回地面蹲姿头线，排查木头堆内侧暗架。',
      tipEn: 'Drop crosshair to ground crouch level beside Logs right after clearing Front Plat.',
    },
    {
      id: 'haven-c-4-garage',
      order: 4,
      nameZh: '车库侧门出口',
      nameEn: 'Garage Side Door',
      calloutZh: '车库侧门',
      calloutEn: 'Garage Side',
      stance: 'standing',
      waypointIndex: 2,
      position: [1.75, 0, -18.4],
      facingYawRad: facingToward([1.75, 0, -18.4], [-2.12, 0, -7.2]),
      safePos: [-2.58, 0, -7.2],
      peekPos: [-2.12, 0, -7.2],
      tipZh: '车库侧门补防极快，继续向右微切 0.45m 保持标准 1.56m 头线架死门口。',
      tipEn: 'Micro-slice 0.45m right at standard 1.56m head level to isolate Garage Side rotations.',
    },
    {
      id: 'haven-c-5-back-plat',
      order: 5,
      nameZh: '后点高台直架',
      nameEn: 'Back Plat Hold',
      calloutZh: '后点高台',
      calloutEn: 'Back Plat',
      stance: 'standing',
      waypointIndex: 2,
      position: [-0.85, 0.65, -21.6],
      facingYawRad: facingToward([-0.85, 0.65, -21.6], [-1.65, 0, -7.2]),
      safePos: [-2.12, 0, -7.2],
      peekPos: [-1.65, 0, -7.2],
      tipZh: '后点高台抬升 +0.65m（头线 2.21m），冥驹常在此直架 C 长大道！',
      tipEn: 'Back Plat rises +0.65m (2.21m head line) and is Haven C Long primary Operator perch.',
    },
    {
      id: 'haven-c-6-site-corner',
      order: 6,
      nameZh: '包点左后深角',
      nameEn: 'Deep Site Corner',
      calloutZh: '包点深角',
      calloutEn: 'Site Corner',
      stance: 'crouch',
      waypointIndex: 3,
      position: [-3.65, 0, -22.2],
      facingYawRad: facingToward([-3.65, 0, -22.2], [-1.12, 0, -7.2]),
      safePos: [-1.65, 0, -7.2],
      peekPos: [-1.12, 0, -7.2],
      tipZh: '包点左后深角极易漏清，由后高台回落蹲姿头线精准排点。',
      tipEn: 'Lower pitch from Back Plat down into the deep left Site Corner crouch pocket.',
    },
    {
      id: 'haven-c-7-ct-cross',
      order: 7,
      nameZh: '警家回防交叉口',
      nameEn: 'CT Spawn Cross',
      calloutZh: '警家回防口',
      calloutEn: 'CT Cross',
      stance: 'standing',
      waypointIndex: 3,
      position: [-5.75, 0, -19.2],
      facingYawRad: facingToward([-5.75, 0, -19.2], [-0.35, 0, -7.2]),
      safePos: [-1.12, 0, -7.2],
      peekPos: [-0.35, 0, -7.2],
      tipZh: '最后切至 C 长出口中线，架住左后侧警家回防过点通道。',
      tipEn: 'Finish slicing to C Long center to lock down the left-side CT Spawn retake cross.',
    },
  ],
  overPeekProbes: [
    {
      id: 'haven-c-overpeek-long',
      wideFloorPos: [-0.35, 0, -7.2],
      unclearedStartIndex: 1,
      descriptionZh: 'C 长未切角直接干拉出大道中央，同时暴露前台子、木头、车库、后高台、深角与警家 6 条枪线',
      descriptionEn: 'Wide-swinging C Long center exposes Front Plat, Logs, Garage, Back Plat, Site Corner, and CT Cross all at once',
    },
  ],
};

export const PREAIM_ROUTES: readonly PreaimMapRoute[] = [
  ASCENT_A_MAIN_ROUTE,
  ASCENT_B_MAIN_ROUTE,
  BIND_A_SHORT_ROUTE,
  BIND_B_LONG_ROUTE,
  HAVEN_A_LONG_ROUTE,
  HAVEN_C_LONG_ROUTE,
  ...(ROUTES_PACK_1 as readonly PreaimMapRoute[]),
  ...(ROUTES_PACK_2 as readonly PreaimMapRoute[]),
  ...(ROUTES_PACK_3 as readonly PreaimMapRoute[]),
  ...(ROUTES_PACK_4 as readonly PreaimMapRoute[]),
];

export const DEFAULT_PREAIM_MAP_ID: PreaimMapId = 'ascent';
export const DEFAULT_PREAIM_ROUTE_ID: PreaimRouteId = 'ascent-a-main';

const ROUTE_BY_ID = new Map<PreaimRouteId, PreaimMapRoute>(
  PREAIM_ROUTES.map((route) => [route.id, route]),
);

const MAP_BY_ID = new Map<PreaimMapId, PreaimMapMeta>(
  PREAIM_MAPS.map((map) => [map.id, map]),
);

export function isPreaimRouteId(value: unknown): value is PreaimRouteId {
  return typeof value === 'string' && ROUTE_BY_ID.has(value as PreaimRouteId);
}

export function getPreaimMapById(mapId: PreaimMapId): PreaimMapMeta {
  return MAP_BY_ID.get(mapId) ?? PREAIM_MAPS[0];
}

export function getPreaimRouteById(routeId: PreaimRouteId): PreaimMapRoute {
  return ROUTE_BY_ID.get(routeId) ?? ASCENT_A_MAIN_ROUTE;
}

export function getPreaimRoutesForMap(
  mapId: PreaimMapId,
  side?: PreaimSide,
): PreaimMapRoute[] {
  return PREAIM_ROUTES.filter((r) => r.mapId === mapId && (!side || r.side === side));
}

export function formatPreaimSideLabel(
  side: PreaimSide,
  lang: AppLanguage,
  variant: 'short' | 'full' = 'short',
): string {
  if (lang === 'en-US') {
    if (variant === 'full') {
      return side === 'defense' ? 'Defense Retake' : 'Attack Entry';
    }
    return side === 'defense' ? 'Defense' : 'Attack';
  }
  if (variant === 'full') {
    return side === 'defense' ? '防守方回防' : '进攻方进点';
  }
  return side === 'defense' ? '防守方' : '进攻方';
}

export function formatPreaimStanceLabel(stance: PreaimStance, lang: AppLanguage): string {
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

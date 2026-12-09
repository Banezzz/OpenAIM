import type { AppLanguage } from './types';

export type PreaimPack2MapId = 'split' | 'icebox' | 'breeze';

export type PreaimPack2RouteId =
  | 'split-a-attack'
  | 'split-b-defense'
  | 'icebox-a-attack'
  | 'icebox-b-defense'
  | 'breeze-a-attack'
  | 'breeze-b-defense';

export type PreaimSide = 'attack' | 'defense';

export type PreaimStance = 'standing' | 'crouch' | 'head_glitch';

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
  /** Staging floor coordinate [x, y, z] where the player prepares to slice the next angle(s). */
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
  /** Index into `route.waypoints` that stages and unlocks this target angle. */
  waypointIndex: number;
  /** Exact 3D target feet/base coordinate [x, y, z] in meters. */
  position: Vec3Tuple;
  /** Target Three.js Y-axis facing rotation in radians toward the player peek point. */
  facingYawRad: number;
  /** Safe pre-peek player floor position [x, y, z] where this angle is still 100% occluded. */
  safePos: Vec3Tuple;
  /** Tight-slice player floor position [x, y, z] along `peekVector` that exposes this angle without over-peeking later angles. */
  peekPos: Vec3Tuple;
  tipZh: string;
  tipEn: string;
}

export interface PreaimOverPeekProbe {
  id: string;
  /** Player floor position [x, y, z] representing a reckless wide swing past cover. */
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

export interface PreaimShardMapMeta {
  id: PreaimPack2MapId;
  nameZh: string;
  nameEn: string;
  regionZh: string;
  regionEn: string;
  accentHex: string;
  crateHex: string;
  routeIds: readonly PreaimPack2RouteId[];
}

export interface PreaimShardRoute {
  id: PreaimPack2RouteId;
  mapId: PreaimPack2MapId;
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
  /** Initial player spawn [x, y, z, yawRad]. */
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
  botPos: readonly [number, number, number],
  targetPos: readonly [number, number, number],
): number {
  const dx = targetPos[0] - botPos[0];
  const dz = targetPos[2] - botPos[2];
  return Math.round(Math.atan2(dx, dz) * 10000) / 10000;
}

export function getDefenderHeadOffsetY(stance: PreaimStance): number {
  return stance === 'crouch' ? PREAIM_BOT_CROUCH_HEAD_OFFSET : PREAIM_BOT_STANDING_HEAD_OFFSET;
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

export function getFloorElevationAt(route: PreaimShardRoute, x: number, z: number): number {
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
    y: floorY + (crouched ? PREAIM_PLAYER_CROUCH_EYE_HEIGHT : PREAIM_PLAYER_EYE_HEIGHT),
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

export function formatPreaimSideLabel(side: PreaimSide, lang: AppLanguage): string {
  if (lang === 'en-US') {
    return side === 'attack' ? 'Attack Execute' : 'Defense Retake';
  }
  return side === 'attack' ? '进攻清点' : '防守回防';
}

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
// Shard 2 Map Metadata: Split (霓虹町), Icebox (森寒冬港), Breeze (微风岛屿)
// ============================================================================

export const MAP_META_PACK_2: readonly PreaimShardMapMeta[] = [
  {
    id: 'split',
    nameZh: '霓虹町',
    nameEn: 'Split',
    regionZh: '日本东京 · 双层高差都市',
    regionEn: 'Tokyo, Japan',
    accentHex: '#A855F7',
    crateHex: '#7E22CE',
    routeIds: ['split-a-attack', 'split-b-defense'],
  },
  {
    id: 'icebox',
    nameZh: '森寒冬港',
    nameEn: 'Icebox',
    regionZh: '俄罗斯北极圈 · 极地货柜港',
    regionEn: 'Bennett Island, Russia',
    accentHex: '#22D3EE',
    crateHex: '#0284C7',
    routeIds: ['icebox-a-attack', 'icebox-b-defense'],
  },
  {
    id: 'breeze',
    nameZh: '微风岛屿',
    nameEn: 'Breeze',
    regionZh: '百慕大三角 · 热带古堡遗迹',
    regionEn: 'Bermuda Triangle, Atlantic',
    accentHex: '#34D399',
    crateHex: '#D97706',
    routeIds: ['breeze-a-attack', 'breeze-b-defense'],
  },
] as const;

// ============================================================================
// 1. Split A Attack: A Main -> Ramp -> Screens -> Default -> Elbow -> Heaven
// ============================================================================

const SPLIT_A_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.0,
  zMax: 5.5,
  ceilingY: 6.6,
};

export const SPLIT_A_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'split-a-attack',
  mapId: 'split',
  side: 'attack',
  nameZh: 'A 大斜坡进点',
  nameEn: 'A Main & Ramp Execute',
  calloutZh: 'A 大前点 -> 斜坡顶 -> 屏风 -> 默认箱 -> 手肘 -> 二楼高台',
  calloutEn: 'A Main -> Ramp -> Screens -> Default -> Elbow -> Heaven Rafters',
  summaryZh: '从 A 大入口先清前压拐角与 +1.35m 斜坡头皮位，再推进至包点拱门由左向右依次切开屏风、默认箱蹲位、手肘与 2.60m 二楼高台。',
  summaryEn: 'Clear A Main close corner and the +1.35m A Ramp head-glitch first, then advance to the A choke and slice left-to-right across Screens, Default crouch, Elbow, and 2.60m Heaven Rafters.',
  accentHex: '#A855F7',
  baseFloorY: 0,
  arenaBounds: SPLIT_A_ATTACK_BOUNDS,
  playerSpawn: [4.35, 0, 3.8, 0],
  floorZones: [
    {
      id: 'split-a-ramp-top-zone',
      xRange: [3.6, 8.8],
      zRange: [-9.2, -5.8],
      elevationY: 1.35,
      labelZh: 'A 斜坡平台 +1.35m',
      labelEn: 'A RAMP +1.35M',
    },
  ],
  ramps: [
    {
      id: 'split-a-ramp-slope',
      slopeAxis: 'z',
      xRange: [3.6, 8.8],
      zRange: [-5.8, -2.4],
      yAtMin: 1.35,
      yAtMax: 0,
      labelZh: 'A 斜坡',
      labelEn: 'A RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('split-a-atk', SPLIT_A_ATTACK_BOUNDS),
    // Right A-Lobby corner wall framing A Main entry & A Ramp split (x in [0.6, 9.5], z in [-1.95, -1.25])
    {
      id: 'split-a-entry-right',
      kind: 'wall',
      center: [5.05, 2.7, -1.6],
      size: [8.9, 5.4, 0.7],
      headLineTrim: true,
      labelZh: 'A 大入口右墙',
      labelEn: 'A MAIN ENTRY',
    },
    // Elevated A-Ramp 1.40m head-glitch half-wall barrier (y in [1.35, 2.75], z in [-7.16, -6.74])
    {
      id: 'split-a-ramp-headglitch',
      kind: 'head_glitch',
      center: [4.8, 2.05, -6.95],
      size: [2.2, 1.4, 0.42],
      accentHex: '#9333EA',
      labelZh: '斜坡半墙',
      labelEn: 'RAMP HALF-WALL',
    },
    // Mid A-Main dogleg baffle isolating A Lobby from A Site (x in [-9.5, 1.6], z in [-6.55, -5.85])
    {
      id: 'split-a-mid-baffle',
      kind: 'wall',
      center: [-3.95, 2.8, -6.2],
      size: [11.1, 5.6, 0.7],
      headLineTrim: true,
    },
    // A-Main Site Choke Left & Right Walls (opening x in [-1.8, +2.2] at z in [-10.8, -10.0])
    {
      id: 'split-a-choke-left',
      kind: 'wall',
      center: [-5.65, 3.0, -10.4],
      size: [7.7, 6.0, 0.8],
      headLineTrim: true,
      labelZh: 'A 大包点口',
      labelEn: 'A MAIN CHOKE',
    },
    {
      id: 'split-a-choke-right',
      kind: 'wall',
      center: [5.85, 3.0, -10.4],
      size: [7.3, 6.0, 0.8],
      headLineTrim: true,
    },
    {
      id: 'split-a-choke-lintel',
      kind: 'trim',
      center: [0.2, 5.2, -10.4],
      size: [4.0, 1.2, 0.84],
      solidCover: false,
    },
    // Back-right Screens doorway frame
    {
      id: 'split-a-screens-frame',
      kind: 'pillar',
      center: [7.8, 2.4, -19.8],
      size: [1.3, 4.8, 1.4],
      accentHex: '#A855F7',
      labelZh: '屏风门框',
      labelEn: 'SCREENS',
    },
    // Iconic Split A center Default Billboard / Radianite planter stack
    {
      id: 'split-a-default-box',
      kind: 'radianite',
      center: [0.3, 1.25, -20.2],
      size: [1.4, 2.5, 1.4],
      accentHex: '#7E22CE',
      headLineTrim: true,
      labelZh: '默认广告牌箱',
      labelEn: 'DEFAULT SIGN',
    },
    // Left A-Elbow corridor pillar
    {
      id: 'split-a-elbow-pillar',
      kind: 'pillar',
      center: [-1.3, 2.4, -23.6],
      size: [1.0, 4.8, 1.1],
      labelZh: '手肘柱',
      labelEn: 'ELBOW',
    },
    // Elevated Heaven Rafters overhang deck (top y = 2.60m)
    {
      id: 'split-a-rafters-deck',
      kind: 'platform',
      center: [-5.8, 2.48, -23.4],
      size: [5.0, 0.24, 3.4],
      solidCover: true,
      labelZh: '二楼走廊 2.60m',
      labelEn: 'RAFTERS 2.60M',
    },
    {
      id: 'split-a-rafters-railing',
      kind: 'railing',
      center: [-5.8, 3.0, -21.74],
      size: [5.0, 0.8, 0.08],
      solidCover: false,
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'split-a-atk-wp-0',
      nameZh: 'A 厅切 A 大前压角',
      nameEn: 'A Lobby -> A Main Corner',
      position: [4.35, 0, 0.8],
      radius: 1.4,
      guideYawRad: 0.45,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'split-a-atk-wp-1',
      nameZh: '横拉仰架 A 斜坡头皮位',
      nameEn: 'Slice A Ramp Head-Glitch',
      position: [-1.1, 0, 0.8],
      radius: 1.4,
      guideYawRad: -0.58,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'split-a-atk-wp-2',
      nameZh: 'A 大左贴墙切屏风与默认箱',
      nameEn: 'A Choke Left -> Screens & Default',
      position: [-3.55, 0, -8.4],
      radius: 1.4,
      guideYawRad: -0.62,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'split-a-atk-wp-3',
      nameZh: '切角清手肘与二楼走廊',
      nameEn: 'Slice Elbow & Heaven Rafters',
      position: [-2.02, 0, -8.4],
      radius: 1.3,
      guideYawRad: 0.24,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'split-a-atk-1-main',
      order: 1,
      nameZh: 'A 大前压死角',
      nameEn: 'A Main Close Corner',
      calloutZh: 'A 大拐角',
      calloutEn: 'A Main',
      stance: 'standing',
      waypointIndex: 0,
      position: [-4.8, 0, -4.8],
      facingYawRad: facingToward([-4.8, 0, -4.8], [2.85, 0, 0.8]),
      safePos: [4.35, 0, 0.8],
      peekPos: [2.85, 0, 0.8],
      tipZh: '进 A 大第一步先向左小身位切出，排查防守方前压阴在左侧下水道口近角。',
      tipEn: 'Micro-slice left from A Lobby cover first to clear aggressive defenders holding A Main corner.',
    },
    {
      id: 'split-a-atk-2-ramp',
      order: 2,
      nameZh: 'A 斜坡顶头皮位',
      nameEn: 'A Ramp Head-Glitch',
      calloutZh: 'A 斜坡顶',
      calloutEn: 'A Ramp',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [5.2, 1.35, -7.6],
      facingYawRad: facingToward([5.2, 1.35, -7.6], [-2.2, 0, 0.8]),
      safePos: [-1.1, 0, 0.8],
      peekPos: [-2.2, 0, 0.8],
      tipZh: 'A 斜坡高出地面 1.35m 且有 1.40m 半墙掩体，需抬高准星精准瞄准斜坡头皮线。',
      tipEn: 'Elevate pitch toward the +1.35m A Ramp crest where only the defender head peeks over the 1.40m barrier.',
    },
    {
      id: 'split-a-atk-3-screens',
      order: 3,
      nameZh: '后点屏风门口',
      nameEn: 'A Screens Exit',
      calloutZh: '屏风口',
      calloutEn: 'Screens',
      stance: 'standing',
      waypointIndex: 2,
      position: [6.2, 0, -19.6],
      facingYawRad: facingToward([6.2, 0, -19.6], [-2.78, 0, -8.4]),
      safePos: [-3.55, 0, -8.4],
      peekPos: [-2.78, 0, -8.4],
      tipZh: '贴紧 A 大出口左墙向右微切，第一条长枪线优先锁死右后方屏风出口。',
      tipEn: 'Hug the left A Main doorframe and slice right to isolate the deep Screens doorway first.',
    },
    {
      id: 'split-a-atk-4-default',
      order: 4,
      nameZh: '包点默认箱蹲位',
      nameEn: 'Site Default Crouch',
      calloutZh: '默认广告牌箱',
      calloutEn: 'Site Default',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.8, 0, -19.6],
      facingYawRad: facingToward([1.8, 0, -19.6], [-2.02, 0, -8.4]),
      safePos: [-2.78, 0, -8.4],
      peekPos: [-2.02, 0, -8.4],
      tipZh: '默认广告牌箱右侧常有防守方蹲姿卡点（1.08m 头线），切角时微压准星。',
      tipEn: 'Defenders often crouch beside the Default billboard stack (1.08m head height); lower pitch slightly.',
    },
    {
      id: 'split-a-atk-5-elbow',
      order: 5,
      nameZh: '手肘左后通道',
      nameEn: 'A Elbow Corner',
      calloutZh: '手肘位',
      calloutEn: 'Elbow',
      stance: 'standing',
      waypointIndex: 3,
      position: [-2.7, 0, -22.8],
      facingYawRad: facingToward([-2.7, 0, -22.8], [-1.32, 0, -8.4]),
      safePos: [-2.02, 0, -8.4],
      peekPos: [-1.32, 0, -8.4],
      tipZh: '继续向右切约 0.7m 回正水平头线，清理手肘拐角交叉架枪。',
      tipEn: 'Step 0.7m further right at ground head level to clear the deep A Elbow wrap.',
    },
    {
      id: 'split-a-atk-6-rafters',
      order: 6,
      nameZh: '二楼高台长廊',
      nameEn: 'Heaven Rafters',
      calloutZh: '二楼高台',
      calloutEn: 'Heaven Rafters',
      stance: 'standing',
      waypointIndex: 3,
      position: [-5.8, 2.6, -22.8],
      facingYawRad: facingToward([-5.8, 2.6, -22.8], [-0.45, 0, -8.4]),
      safePos: [-1.32, 0, -8.4],
      peekPos: [-0.45, 0, -8.4],
      tipZh: '清完手肘立刻大幅抬高准星至 y=2.60m 二楼高台头线，点掉高处狙击或步枪架点。',
      tipEn: 'Snap pitch upward to the 2.60m Heaven Rafters head line before committing onto A Site.',
    },
  ],
  overPeekProbes: [
    {
      id: 'split-a-atk-overpeek-entry',
      wideFloorPos: [-2.2, 0, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '在 A 厅入口不切角直接向左大拉，同时暴露 A 大前压角与 A 斜坡顶两条高低差枪线',
      descriptionEn: 'Wide-swinging left at A Main entry exposes both A Main Corner and elevated A Ramp simultaneously',
    },
    {
      id: 'split-a-atk-overpeek-site',
      wideFloorPos: [-0.45, 0, -8.4],
      unclearedStartIndex: 2,
      descriptionZh: '从 A 大拱门直接干拉至门心，同时暴露屏风、默认箱、手肘与二楼高台 4 个架点',
      descriptionEn: 'Swinging straight into A Main choke center exposes Screens, Default, Elbow, and Heaven Rafters at once',
    },
  ],
};

// ============================================================================
// 2. Split B Defense: Heaven/CT Retake -> Pillar, Back Site, Garage, Alley, Default, Mail
// ============================================================================

const SPLIT_B_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.5,
  zMax: 5.5,
  ceilingY: 6.6,
};

export const SPLIT_B_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'split-b-defense',
  mapId: 'split',
  side: 'defense',
  nameZh: 'B 二楼警家回防',
  nameEn: 'B Heaven & CT Retake',
  calloutZh: '包点大柱 -> 后点死角 -> B 车库口 -> 小巷 -> 默认箱 -> 信箱高台',
  calloutEn: 'Pillar -> Back Site -> B Garage Exit -> Alley -> Default -> Mail',
  summaryZh: '防守方从 +1.15m 警家连接台先切包点大柱与后点死角，沿台阶下至底层后逐帧反清 B 车库口、小巷、默认箱头皮位与 2.45m 信箱室断后枪线。',
  summaryEn: 'Retake from the +1.15m CT/Heaven landing by slicing Pillar and Back Site crouch first, then descend the stairs to clear B Garage Exit, Alley, Default head-glitch, and 2.45m Mail lurkers.',
  accentHex: '#C084FC',
  baseFloorY: 0,
  arenaBounds: SPLIT_B_DEFENSE_BOUNDS,
  playerSpawn: [4.2, 1.15, 3.6, 0],
  floorZones: [
    {
      id: 'split-b-ct-terrace',
      xRange: [-9.2, 9.2],
      zRange: [-2.8, 5.2],
      elevationY: 1.15,
      labelZh: '警家回防台 +1.15m',
      labelEn: 'CT LANDING +1.15M',
    },
  ],
  ramps: [
    {
      id: 'split-b-ct-stairs',
      slopeAxis: 'z',
      xRange: [-3.8, 3.8],
      zRange: [-5.6, -2.8],
      yAtMin: 0,
      yAtMax: 1.15,
      labelZh: '警家回防台阶',
      labelEn: 'CT RETAKE STAIRS',
    },
  ],
  boxes: [
    ...createPerimeterWalls('split-b-def', SPLIT_B_DEFENSE_BOUNDS),
    // Upper CT/Heaven threshold wall on right (x in [0.6, 9.5], z in [-2.15, -1.45])
    {
      id: 'split-b-terrace-right',
      kind: 'wall',
      center: [5.05, 3.2, -1.8],
      size: [8.9, 6.4, 0.7],
      headLineTrim: true,
      labelZh: '回防连廊墙',
      labelEn: 'CT CONNECTOR',
    },
    // Signature central B-Site concrete Pillar
    {
      id: 'split-b-pillar-monolith',
      kind: 'pillar',
      center: [-3.35, 2.3, -5.5],
      size: [1.1, 4.6, 1.1],
      headLineTrim: true,
      labelZh: '包点主柱',
      labelEn: 'B PILLAR',
    },
    // Mid B-Site structural baffle separating upper CT check from deep Garage/Mail sightlines (x in [-9.5, 1.7], z in [-7.85, -7.15])
    {
      id: 'split-b-mid-baffle',
      kind: 'wall',
      center: [-3.9, 2.9, -7.5],
      size: [11.2, 5.8, 0.7],
      headLineTrim: true,
    },
    // Retake site threshold arch (opening x in [-1.8, +2.2] at z in [-11.8, -11.0])
    {
      id: 'split-b-choke-left',
      kind: 'wall',
      center: [-5.65, 3.0, -11.4],
      size: [7.7, 6.0, 0.8],
      headLineTrim: true,
      labelZh: 'B 包点回防口',
      labelEn: 'B RETAKE ARCH',
    },
    {
      id: 'split-b-choke-right',
      kind: 'wall',
      center: [5.85, 3.0, -11.4],
      size: [7.3, 6.0, 0.8],
      headLineTrim: true,
    },
    // B Garage Exit industrial frame
    {
      id: 'split-b-garage-frame',
      kind: 'pillar',
      center: [7.8, 2.4, -20.8],
      size: [1.3, 4.8, 1.4],
      accentHex: '#A855F7',
      labelZh: 'B 车库出口',
      labelEn: 'B GARAGE',
    },
    // Alley divider crate stack
    {
      id: 'split-b-alley-crate',
      kind: 'crate',
      center: [0.3, 1.2, -21.0],
      size: [1.4, 2.4, 1.4],
      accentHex: '#7E22CE',
      headLineTrim: true,
      labelZh: '小巷掩体箱',
      labelEn: 'ALLEY BOX',
    },
    // Default Plant 1.40m wood/radianite head-glitch stack (x in [-3.45, -1.55], y in [0, 1.40], z in [-23.31, -22.89])
    {
      id: 'split-b-default-headglitch',
      kind: 'head_glitch',
      center: [-2.5, 0.7, -23.1],
      size: [1.9, 1.4, 0.42],
      accentHex: '#9333EA',
      labelZh: '默认下包箱',
      labelEn: 'DEFAULT STACK',
    },
    // Elevated Mail Room / B Heaven Rafters deck (top y = 2.45m)
    {
      id: 'split-b-mail-deck',
      kind: 'platform',
      center: [-5.8, 2.33, -24.4],
      size: [5.0, 0.24, 3.4],
      solidCover: true,
      labelZh: '信箱二楼 2.45m',
      labelEn: 'MAIL 2.45M',
    },
    {
      id: 'split-b-mail-railing',
      kind: 'railing',
      center: [-5.8, 2.85, -22.74],
      size: [5.0, 0.8, 0.08],
      solidCover: false,
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'split-b-def-wp-0',
      nameZh: '回防高台切包点大柱',
      nameEn: 'CT Terrace -> Slice Pillar',
      position: [4.2, 1.15, 0.6],
      radius: 1.4,
      guideYawRad: 0.52,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'split-b-def-wp-1',
      nameZh: '高台横切后点蹲位',
      nameEn: 'CT Terrace -> Clear Back Site',
      position: [-1.45, 1.15, 0.6],
      radius: 1.4,
      guideYawRad: -0.55,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'split-b-def-wp-2',
      nameZh: '下台阶切车库口与小巷',
      nameEn: 'Site Threshold -> Garage & Alley',
      position: [-3.55, 0, -9.4],
      radius: 1.4,
      guideYawRad: -0.62,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'split-b-def-wp-3',
      nameZh: '反清默认头皮位与信箱高台',
      nameEn: 'Clear Default & Mail Rafters',
      position: [-2.02, 0, -9.4],
      radius: 1.3,
      guideYawRad: 0.24,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'split-b-def-1-pillar',
      order: 1,
      nameZh: '包点主柱外侧',
      nameEn: 'B Pillar Wrap',
      calloutZh: '包点大柱',
      calloutEn: 'Pillar',
      stance: 'standing',
      waypointIndex: 0,
      position: [-4.8, 0, -5.2],
      facingYawRad: facingToward([-4.8, 0, -5.2], [2.75, 1.15, 0.6]),
      safePos: [4.2, 1.15, 0.6],
      peekPos: [2.75, 1.15, 0.6],
      tipZh: '站在 +1.15m 警家台俯视切出，第一枪先排贴住包点主柱绕后的进攻方。',
      tipEn: 'From the +1.15m CT landing, pitch slightly down and slice left to clear attackers wrapping B Pillar.',
    },
    {
      id: 'split-b-def-2-backsite',
      order: 2,
      nameZh: '包点后点蹲姿死角',
      nameEn: 'Back Site Pocket',
      calloutZh: '后点死角',
      calloutEn: 'Back Site',
      stance: 'crouch',
      waypointIndex: 1,
      position: [4.6, 0, -6.2],
      facingYawRad: facingToward([4.6, 0, -6.2], [-2.75, 1.15, 0.6]),
      safePos: [-1.45, 1.15, 0.6],
      peekPos: [-2.75, 1.15, 0.6],
      tipZh: '下包后进攻方极爱蹲藏在后点凹槽，你在高台需压低俯角精准爆头。',
      tipEn: 'Post-plant attackers frequently crouch in Back Site; adjust downward pitch from the raised CT landing.',
    },
    {
      id: 'split-b-def-3-garage',
      order: 3,
      nameZh: 'B 车库大门口',
      nameEn: 'B Garage Exit',
      calloutZh: 'B 车库口',
      calloutEn: 'B Garage Exit',
      stance: 'standing',
      waypointIndex: 2,
      position: [6.2, 0, -20.6],
      facingYawRad: facingToward([6.2, 0, -20.6], [-2.78, 0, -9.4]),
      safePos: [-3.55, 0, -9.4],
      peekPos: [-2.78, 0, -9.4],
      tipZh: '下台阶贴左门框向右微切，第一时间架死退守 B 车库通道的交叉长枪。',
      tipEn: 'Hug left cover at the bottom of the stairs and isolate the post-plant rifle holding inside B Garage Exit.',
    },
    {
      id: 'split-b-def-4-alley',
      order: 4,
      nameZh: '小巷侧翼反架位',
      nameEn: 'B Alley Cross',
      calloutZh: '小巷',
      calloutEn: 'Alley',
      stance: 'standing',
      waypointIndex: 2,
      position: [1.8, 0, -20.6],
      facingYawRad: facingToward([1.8, 0, -20.6], [-2.02, 0, -9.4]),
      safePos: [-2.78, 0, -9.4],
      peekPos: [-2.02, 0, -9.4],
      tipZh: '向右再切一步清理卡在小巷掩体侧边的近中距断后人员。',
      tipEn: 'Step one slice further right to clear attackers holding the Alley crossfire lane.',
    },
    {
      id: 'split-b-def-5-default',
      order: 5,
      nameZh: '默认木箱头皮位',
      nameEn: 'Default Plant Head-Glitch',
      calloutZh: '默认箱头皮位',
      calloutEn: 'Default',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [-2.7, 0, -23.8],
      facingYawRad: facingToward([-2.7, 0, -23.8], [-1.32, 0, -9.4]),
      safePos: [-2.02, 0, -9.4],
      peekPos: [-1.32, 0, -9.4],
      tipZh: '默认下包箱高 1.40m 仅露头顶，拆包前必须先点掉箱后头皮位。',
      tipEn: 'Only the top cranium shows above the 1.40m Default plant stack; eliminate it before tapping Spike.',
    },
    {
      id: 'split-b-def-6-mail',
      order: 6,
      nameZh: '二楼信箱室断后位',
      nameEn: 'Mail Room Rafters',
      calloutZh: '信箱高台',
      calloutEn: 'Mail',
      stance: 'standing',
      waypointIndex: 3,
      position: [-5.8, 2.45, -23.8],
      facingYawRad: facingToward([-5.8, 2.45, -23.8], [-0.45, 0, -9.4]),
      safePos: [-1.32, 0, -9.4],
      peekPos: [-0.45, 0, -9.4],
      tipZh: '最后抬枪至 y=2.45m 二楼信箱高台，防止中路摸进信箱的老六偷背身。',
      tipEn: 'Elevate crosshair to 2.45m Mail Rafters to shut down late Mid-to-Mail attacker lurkers.',
    },
  ],
  overPeekProbes: [
    {
      id: 'split-b-def-overpeek-terrace',
      wideFloorPos: [-2.75, 1.15, 0.6],
      unclearedStartIndex: 0,
      descriptionZh: '在警家高台未清包点主柱就直接大拉到底，同时暴露主柱与后点死角两条交叉枪线',
      descriptionEn: 'Wide-swinging across the CT landing exposes both Pillar and Back Site crouch simultaneously',
    },
    {
      id: 'split-b-def-overpeek-retake',
      wideFloorPos: [-0.45, 0, -9.4],
      unclearedStartIndex: 2,
      descriptionZh: '回防进点时直接冲出拱门中心，同时被 B 车库、小巷、默认箱与信箱高台 4 把枪集火',
      descriptionEn: 'Rushing wide through the retake arch exposes B Garage Exit, Alley, Default, and Mail all at once',
    },
  ],
};

// ============================================================================
// 3. Icebox A Attack: A Belt/Nest -> Pipes -> Rafters -> Maze -> Screens -> Back Site
// ============================================================================

const ICEBOX_A_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.5,
  zMax: 6.0,
  ceilingY: 7.2,
};

export const ICEBOX_A_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'icebox-a-attack',
  mapId: 'icebox',
  side: 'attack',
  nameZh: 'A 传送带立体进点',
  nameEn: 'A Belt & Pipes Execute',
  calloutZh: '传送带/鸟巢 -> 管道头皮位 -> 二楼高台 -> 迷宫 -> 屏风 -> 包点深处',
  calloutEn: 'A Belt/Nest -> Pipes -> Rafters -> Maze -> Screens -> Back Site',
  summaryZh: '沿 A 传送带斜坡登上 +1.85m 高台，先平切鸟巢口与右侧管道头皮位，再推进至传送带前沿依次仰切 2.65m 二楼高台并俯清底层迷宫、屏风与后点。',
  summaryEn: 'Climb the sloped ramp onto +1.85m A Belt, slice Nest and the Pipes head-glitch, then advance to the Belt lip to clear 2.65m Rafters above and Maze, Screens, and Back Site below.',
  accentHex: '#22D3EE',
  baseFloorY: 0,
  arenaBounds: ICEBOX_A_ATTACK_BOUNDS,
  playerSpawn: [3.2, 0, 4.8, 0],
  floorZones: [
    {
      id: 'icebox-a-belt-deck',
      xRange: [-9.0, 9.0],
      zRange: [-10.4, 1.4],
      elevationY: 1.85,
      labelZh: 'A 传送带高台 +1.85m',
      labelEn: 'A BELT +1.85M',
    },
  ],
  ramps: [
    {
      id: 'icebox-a-belt-ramp',
      slopeAxis: 'z',
      xRange: [-4.5, 4.5],
      zRange: [1.4, 3.8],
      yAtMin: 1.85,
      yAtMax: 0,
      labelZh: '传送带上坡',
      labelEn: 'A BELT RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('icebox-a-atk', ICEBOX_A_ATTACK_BOUNDS),
    // Upper A-Belt right bulkhead wall framing Nest & Pipes check (x in [0.6, 9.5], z in [-2.55, -1.85])
    {
      id: 'icebox-a-belt-wall-r',
      kind: 'wall',
      center: [5.05, 3.5, -2.2],
      size: [8.9, 7.0, 0.7],
      headLineTrim: true,
      labelZh: '传送带隔墙',
      labelEn: 'BELT BULKHEAD',
    },
    // A-Pipes 1.40m industrial guard barrier on +1.85m level (x in [3.15, 5.35], y in [1.85, 3.25], z in [-6.16, -5.74])
    {
      id: 'icebox-a-pipes-guard',
      kind: 'head_glitch',
      center: [4.25, 2.55, -5.95],
      size: [2.2, 1.4, 0.42],
      accentHex: '#0284C7',
      labelZh: '右侧管道掩体',
      labelEn: 'A PIPES',
    },
    // Mid-Belt container baffle separating Belt entry from A-Site hangar sightlines (x in [-9.5, 1.7], z in [-7.95, -7.25])
    {
      id: 'icebox-a-belt-baffle',
      kind: 'wall',
      center: [-3.9, 3.5, -7.6],
      size: [11.2, 7.0, 0.7],
      headLineTrim: true,
    },
    // Hangar Bulkhead Aperture framing A Site from Belt front lip (opening x in [-1.8, +2.2] at z in [-11.8, -11.0])
    {
      id: 'icebox-a-hangar-left',
      kind: 'wall',
      center: [-5.65, 3.5, -11.4],
      size: [7.7, 7.0, 0.8],
      headLineTrim: true,
      labelZh: 'A 机库高台口',
      labelEn: 'A HANGAR CHOKE',
    },
    {
      id: 'icebox-a-hangar-right',
      kind: 'wall',
      center: [5.85, 3.5, -11.4],
      size: [7.3, 7.0, 0.8],
      headLineTrim: true,
    },
    // Elevated A-Rafters deck on far back-right of hangar (top y = 2.65m)
    {
      id: 'icebox-a-rafters-deck',
      kind: 'platform',
      center: [6.0, 2.53, -21.2],
      size: [4.6, 0.24, 3.2],
      solidCover: true,
      labelZh: 'A 二楼高台 2.65m',
      labelEn: 'RAFTERS 2.65M',
    },
    {
      id: 'icebox-a-rafters-railing',
      kind: 'railing',
      center: [6.0, 3.05, -19.64],
      size: [4.6, 0.8, 0.08],
      solidCover: false,
    },
    // Ground-floor Maze container block
    {
      id: 'icebox-a-maze-container',
      kind: 'radianite',
      center: [0.3, 1.3, -21.0],
      size: [1.4, 2.6, 1.5],
      accentHex: '#0284C7',
      headLineTrim: true,
      labelZh: '迷宫货柜',
      labelEn: 'MAZE',
    },
    // Back-left Screens partition pillar
    {
      id: 'icebox-a-screens-wall',
      kind: 'pillar',
      center: [-1.3, 2.4, -24.4],
      size: [1.0, 4.8, 1.2],
      labelZh: '屏风隔墙',
      labelEn: 'SCREENS',
    },
    // Deep Back-Site generator container
    {
      id: 'icebox-a-backsite-crate',
      kind: 'crate',
      center: [-7.4, 1.35, -24.2],
      size: [1.6, 2.7, 1.6],
      accentHex: '#0EA5E9',
      labelZh: '后点货箱',
      labelEn: 'BACK SITE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'icebox-a-atk-wp-0',
      nameZh: '登传送带切鸟巢口',
      nameEn: 'A Belt -> Slice Nest',
      position: [4.35, 1.85, 0.2],
      radius: 1.4,
      guideYawRad: 0.52,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'icebox-a-atk-wp-1',
      nameZh: '平切右侧管道头皮位',
      nameEn: 'A Belt -> Clear Pipes Head-Glitch',
      position: [-1.45, 1.85, 0.2],
      radius: 1.4,
      guideYawRad: -0.58,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'icebox-a-atk-wp-2',
      nameZh: '传送带前沿切二楼与迷宫',
      nameEn: 'Belt Lip -> Rafters & Maze',
      position: [-3.55, 1.85, -9.4],
      radius: 1.4,
      guideYawRad: -0.62,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'icebox-a-atk-wp-3',
      nameZh: '俯清屏风出口与包点深处',
      nameEn: 'Belt Lip -> Screens & Back Site',
      position: [-2.02, 1.85, -9.4],
      radius: 1.3,
      guideYawRad: 0.24,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'icebox-a-atk-1-nest',
      order: 1,
      nameZh: '传送带对面鸟巢高台',
      nameEn: 'A Belt / Nest Perch',
      calloutZh: '鸟巢口',
      calloutEn: 'A Belt / Nest',
      stance: 'standing',
      waypointIndex: 0,
      position: [-4.8, 1.85, -5.4],
      facingYawRad: facingToward([-4.8, 1.85, -5.4], [2.85, 1.85, 0.2]),
      safePos: [4.35, 1.85, 0.2],
      peekPos: [2.85, 1.85, 0.2],
      tipZh: '登上 +1.85m 传送带后保持同层水平头线，向左微切先清鸟巢连廊直架。',
      tipEn: 'After cresting the +1.85m A Belt ramp, keep pitch level to clear the opposing Nest perch first.',
    },
    {
      id: 'icebox-a-atk-2-pipes',
      order: 2,
      nameZh: '右侧管道头皮位',
      nameEn: 'A Pipes Head-Glitch',
      calloutZh: '管道头皮位',
      calloutEn: 'Pipes',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [4.6, 1.85, -6.6],
      facingYawRad: facingToward([4.6, 1.85, -6.6], [-2.75, 1.85, 0.2]),
      safePos: [-1.45, 1.85, 0.2],
      peekPos: [-2.75, 1.85, 0.2],
      tipZh: '右侧管道位经常有捷风或尚勃勒卡 1.40m 护栏头皮位偷人，严禁不切直接往前冲！',
      tipEn: 'Defenders frequently hold behind the 1.40m Pipes guard; isolate that head-glitch before advancing.',
    },
    {
      id: 'icebox-a-atk-3-rafters',
      order: 3,
      nameZh: 'A 二楼高台狙击位',
      nameEn: 'A Rafters Overlook',
      calloutZh: '二楼高台',
      calloutEn: 'Rafters',
      stance: 'standing',
      waypointIndex: 2,
      position: [6.2, 2.65, -20.6],
      facingYawRad: facingToward([6.2, 2.65, -20.6], [-2.78, 1.85, -9.4]),
      safePos: [-3.55, 1.85, -9.4],
      peekPos: [-2.78, 1.85, -9.4],
      tipZh: '贴传送带前沿左墙向右切出，先微抬准星排查 2.65m 二楼高台远端直架。',
      tipEn: 'From the front Belt bulkhead, slice right with slight upward pitch toward the 2.65m Rafters deck.',
    },
    {
      id: 'icebox-a-atk-4-maze',
      order: 4,
      nameZh: '中场迷宫货柜蹲位',
      nameEn: 'Maze Container Crouch',
      calloutZh: '迷宫箱角',
      calloutEn: 'Maze',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.8, 0, -20.6],
      facingYawRad: facingToward([1.8, 0, -20.6], [-2.02, 1.85, -9.4]),
      safePos: [-2.78, 1.85, -9.4],
      peekPos: [-2.02, 1.85, -9.4],
      tipZh: '你位于 +1.85m 高台俯视地面 y=0m 迷宫蹲姿防守方，需果断大幅下压准星！',
      tipEn: 'Drop pitch sharply from +1.85m Belt down onto the ground-floor crouched defender tucked in Maze.',
    },
    {
      id: 'icebox-a-atk-5-screens',
      order: 5,
      nameZh: '后点屏风回防口',
      nameEn: 'A Screens Doorway',
      calloutZh: '屏风口',
      calloutEn: 'Screens',
      stance: 'standing',
      waypointIndex: 3,
      position: [-2.7, 0, -23.8],
      facingYawRad: facingToward([-2.7, 0, -23.8], [-1.32, 1.85, -9.4]),
      safePos: [-2.02, 1.85, -9.4],
      peekPos: [-1.32, 1.85, -9.4],
      tipZh: '保持俯视角度继续右切，封锁屏风门口补防出来的交叉火力。',
      tipEn: 'Maintain downward pitch from Belt while slicing right to lock down the A Screens rotation doorway.',
    },
    {
      id: 'icebox-a-atk-6-backsite',
      order: 6,
      nameZh: '包点深处死角锚点',
      nameEn: 'Back Site Anchor',
      calloutZh: '包点深处',
      calloutEn: 'Back Site',
      stance: 'standing',
      waypointIndex: 3,
      position: [-5.8, 0, -23.8],
      facingYawRad: facingToward([-5.8, 0, -23.8], [-0.45, 1.85, -9.4]),
      safePos: [-1.32, 1.85, -9.4],
      peekPos: [-0.45, 1.85, -9.4],
      tipZh: '最后切至传送带开口中线，俯清躲在包点左后深处的死点防守员。',
      tipEn: 'Finish slicing toward the Belt center opening to clear the deep Back-Site anchor below.',
    },
  ],
  overPeekProbes: [
    {
      id: 'icebox-a-atk-overpeek-belt',
      wideFloorPos: [-2.75, 1.85, 0.2],
      unclearedStartIndex: 0,
      descriptionZh: '登上 A 传送带后直接大拉横走，同时暴露鸟巢高台与右侧管道头皮位双向枪线',
      descriptionEn: 'Swinging wide across A Belt top exposes both Nest and A Pipes head-glitch simultaneously',
    },
    {
      id: 'icebox-a-atk-overpeek-hangar',
      wideFloorPos: [-0.45, 1.85, -9.4],
      unclearedStartIndex: 2,
      descriptionZh: '在传送带前沿不切角直接站到开口正中，同时暴露二楼高台、迷宫、屏风与后点全部高低差枪线',
      descriptionEn: 'Stepping straight to the center of the Belt lip exposes Rafters, Maze, Screens, and Back Site at once',
    },
  ],
};

// ============================================================================
// 4. Icebox B Defense: Snowman Retake -> Default, Yellow, Green, Garage, Kitchen, Orange
// ============================================================================

const ICEBOX_B_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.5,
  zMax: 5.5,
  ceilingY: 7.0,
};

export const ICEBOX_B_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'icebox-b-defense',
  mapId: 'icebox',
  side: 'defense',
  nameZh: 'B 雪人后点回防',
  nameEn: 'B Snowman & Site Retake',
  calloutZh: '默认箱头皮位 -> 黄箱拐角 -> 绿箱远道 -> B 车库 -> 厨房管道下 -> 橙箱死角',
  calloutEn: 'Default Crate -> Yellow Corner -> Green Lane -> B-Garage -> Kitchen Under-Tube -> Orange',
  summaryZh: '从 B 雪人掩体向右先切默认下包箱头皮位与标志性黄箱外角，随后登上 +0.75m 货柜雪坡台由右向左逐一反清绿箱远道、B 车库、2.25m 厨房管道口与橙箱。',
  summaryEn: 'Slice out of B Snowman to clear Default Crate head-glitch and Yellow Corner, then climb the +0.75m snow deck and slice right-to-left across Green Lane, B-Garage, 2.25m Kitchen Under-Tube, and Orange.',
  accentHex: '#38BDF8',
  baseFloorY: 0,
  arenaBounds: ICEBOX_B_DEFENSE_BOUNDS,
  playerSpawn: [-4.15, 0, 3.8, 0],
  floorZones: [
    {
      id: 'icebox-b-snow-deck',
      xRange: [-8.8, 8.8],
      zRange: [-10.6, -8.4],
      elevationY: 0.75,
      labelZh: '货柜雪坡台 +0.75m',
      labelEn: 'SNOW DECK +0.75M',
    },
  ],
  ramps: [
    {
      id: 'icebox-b-snow-ramp',
      slopeAxis: 'z',
      xRange: [-4.4, -1.7],
      zRange: [-8.4, -6.4],
      yAtMin: 0.75,
      yAtMax: 0,
      labelZh: '雪堆斜坡',
      labelEn: 'SNOW DRIFT RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('icebox-b-def', ICEBOX_B_DEFENSE_BOUNDS),
    // Snowman left shipping container wall (x in [-9.5, -0.6], z in [-1.95, -1.25])
    {
      id: 'icebox-b-snowman-left',
      kind: 'wall',
      center: [-5.05, 2.8, -1.6],
      size: [8.9, 5.6, 0.7],
      headLineTrim: true,
      labelZh: '雪人掩体墙',
      labelEn: 'SNOWMAN WALL',
    },
    // Default Crate 1.40m head-glitch plant box (x in [3.25, 5.45], y in [0, 1.40], z in [-4.76, -4.34])
    {
      id: 'icebox-b-default-headglitch',
      kind: 'head_glitch',
      center: [4.35, 0.7, -4.55],
      size: [2.2, 1.4, 0.42],
      accentHex: '#0D9488',
      labelZh: '默认下包绿箱',
      labelEn: 'DEFAULT CRATE',
    },
    // Iconic Icebox B Yellow Shipping Container (x in [-7.5, -5.3], z in [-6.4, -5.2])
    {
      id: 'icebox-b-yellow-container',
      kind: 'crate',
      center: [-6.4, 1.45, -5.8],
      size: [2.2, 2.9, 1.2],
      accentHex: '#FACC15',
      headLineTrim: true,
      labelZh: '黄箱',
      labelEn: 'YELLOW',
    },
    // Mid-site stacked container baffle (x in [-1.7, 9.5], z in [-7.55, -6.85])
    {
      id: 'icebox-b-container-baffle',
      kind: 'wall',
      center: [3.9, 3.1, -7.2],
      size: [11.2, 6.2, 0.7],
      headLineTrim: true,
    },
    // B-Site inner container choke (opening x in [-2.2, +1.8] at z in [-11.8, -11.0])
    {
      id: 'icebox-b-choke-left',
      kind: 'wall',
      center: [-5.85, 3.2, -11.4],
      size: [7.3, 6.4, 0.8],
      headLineTrim: true,
    },
    {
      id: 'icebox-b-choke-right',
      kind: 'wall',
      center: [5.65, 3.2, -11.4],
      size: [7.7, 6.4, 0.8],
      headLineTrim: true,
      labelZh: 'B 中场货柜口',
      labelEn: 'CONTAINER GAP',
    },
    // Far Green container marker on B Long lane
    {
      id: 'icebox-b-green-container',
      kind: 'radianite',
      center: [-7.8, 1.45, -20.8],
      size: [1.5, 2.9, 1.8],
      accentHex: '#10B981',
      labelZh: '绿箱通道',
      labelEn: 'GREEN LANE',
    },
    // B-Garage side divider crate
    {
      id: 'icebox-b-garage-divider',
      kind: 'crate',
      center: [-0.3, 1.25, -21.0],
      size: [1.4, 2.5, 1.4],
      accentHex: '#0284C7',
      headLineTrim: true,
      labelZh: 'B 车库口',
      labelEn: 'B GARAGE',
    },
    // Elevated Kitchen Under-Tube deck (top y = 2.25m, x in [1.4, 4.0])
    {
      id: 'icebox-b-kitchen-deck',
      kind: 'platform',
      center: [2.7, 2.13, -24.4],
      size: [2.6, 0.24, 2.8],
      solidCover: true,
      labelZh: '厨房管道台 2.25m',
      labelEn: 'KITCHEN 2.25M',
    },
    {
      id: 'icebox-b-kitchen-railing',
      kind: 'railing',
      center: [2.7, 2.65, -23.04],
      size: [2.6, 0.8, 0.08],
      solidCover: false,
    },
    // Iconic Orange shipping container on right flank (x in [6.5, 8.3])
    {
      id: 'icebox-b-orange-container',
      kind: 'crate',
      center: [7.4, 1.45, -23.8],
      size: [1.8, 2.9, 2.2],
      accentHex: '#FB923C',
      headLineTrim: true,
      labelZh: '橙箱',
      labelEn: 'ORANGE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'icebox-b-def-wp-0',
      nameZh: '雪人右切默认箱头皮位',
      nameEn: 'Snowman -> Default Head-Glitch',
      position: [-4.15, 0, 0.8],
      radius: 1.4,
      guideYawRad: -0.52,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'icebox-b-def-wp-1',
      nameZh: '横拉反架黄箱拐角',
      nameEn: 'Snowman -> Clear Yellow Corner',
      position: [1.45, 0, 0.8],
      radius: 1.4,
      guideYawRad: 0.58,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'icebox-b-def-wp-2',
      nameZh: '登雪坡台切绿箱与 B 车库',
      nameEn: 'Snow Deck -> Green & B-Garage',
      position: [3.55, 0.75, -9.4],
      radius: 1.4,
      guideYawRad: 0.62,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'icebox-b-def-wp-3',
      nameZh: '反清厨房管道口与橙箱',
      nameEn: 'Clear Kitchen Tube & Orange',
      position: [2.02, 0.75, -9.4],
      radius: 1.3,
      guideYawRad: -0.24,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'icebox-b-def-1-default',
      order: 1,
      nameZh: '默认绿箱头皮位',
      nameEn: 'Default Crate Head-Glitch',
      calloutZh: '默认箱头皮位',
      calloutEn: 'Default Crate',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [4.8, 0, -5.2],
      facingYawRad: facingToward([4.8, 0, -5.2], [-2.65, 0, 0.8]),
      safePos: [-4.15, 0, 0.8],
      peekPos: [-2.65, 0, 0.8],
      tipZh: '从雪人向右微切第一步，先点掉躲在 1.40m 默认下包箱后的头皮位枪手。',
      tipEn: 'Micro-slice right out of Snowman to eliminate the post-plant attacker behind the 1.40m Default Crate.',
    },
    {
      id: 'icebox-b-def-2-yellow',
      order: 2,
      nameZh: '黄箱外侧黄金架点',
      nameEn: 'Yellow Container Corner',
      calloutZh: '黄箱拐角',
      calloutEn: 'Yellow Corner',
      stance: 'standing',
      waypointIndex: 1,
      position: [-4.6, 0, -6.0],
      facingYawRad: facingToward([-4.6, 0, -6.0], [2.75, 0, 0.8]),
      safePos: [1.45, 0, 0.8],
      peekPos: [2.75, 0, 0.8],
      tipZh: '森寒冬港 B 点头号下包后死神架点！必须精准预瞄黄箱右侧边缘一发秒杀。',
      tipEn: 'Signature Icebox B post-plant hold! Anchor your crosshair tight on Yellow Container right edge.',
    },
    {
      id: 'icebox-b-def-3-green',
      order: 3,
      nameZh: '远端绿箱长通道',
      nameEn: 'Green Container Lane',
      calloutZh: '绿箱远道',
      calloutEn: 'Green Lane',
      stance: 'standing',
      waypointIndex: 2,
      position: [-6.2, 0, -20.6],
      facingYawRad: facingToward([-6.2, 0, -20.6], [2.78, 0.75, -9.4]),
      safePos: [3.55, 0.75, -9.4],
      peekPos: [2.78, 0.75, -9.4],
      tipZh: '登上 +0.75m 雪坡台贴右墙左切，先架死退回绿箱远道打大狙的进攻方。',
      tipEn: 'From the +0.75m snow deck, slice left to isolate long-range operators holding back in Green Lane.',
    },
    {
      id: 'icebox-b-def-4-garage',
      order: 4,
      nameZh: 'B 车库出口蹲位',
      nameEn: 'B-Garage Crouch',
      calloutZh: 'B 车库口',
      calloutEn: 'B-Garage',
      stance: 'crouch',
      waypointIndex: 2,
      position: [-1.8, 0, -20.6],
      facingYawRad: facingToward([-1.8, 0, -20.6], [2.02, 0.75, -9.4]),
      safePos: [2.78, 0.75, -9.4],
      peekPos: [2.02, 0.75, -9.4],
      tipZh: 'B 车库出口常有断后人员蹲姿反架，从高台向左再切半步并压低俯角。',
      tipEn: 'Lower pitch for the crouched lurker holding the B-Garage exit corner below your +0.75m deck.',
    },
    {
      id: 'icebox-b-def-5-kitchen',
      order: 5,
      nameZh: '厨房管道下高台',
      nameEn: 'Kitchen Under-Tube Ledge',
      calloutZh: '厨房管道口',
      calloutEn: 'Kitchen Under-Tube',
      stance: 'standing',
      waypointIndex: 3,
      position: [2.7, 2.25, -23.8],
      facingYawRad: facingToward([2.7, 2.25, -23.8], [1.32, 0.75, -9.4]),
      safePos: [2.02, 0.75, -9.4],
      peekPos: [1.32, 0.75, -9.4],
      tipZh: '立即抬枪瞄准 y=2.25m 厨房连廊下口高台，清理中路绕厨房的老六。',
      tipEn: 'Snap pitch up to the 2.25m Kitchen Under-Tube ledge to clear Mid-to-Kitchen flankers.',
    },
    {
      id: 'icebox-b-def-6-orange',
      order: 6,
      nameZh: '橙箱后侧隐蔽角',
      nameEn: 'Orange Container Corner',
      calloutZh: '橙箱死角',
      calloutEn: 'Orange',
      stance: 'standing',
      waypointIndex: 3,
      position: [5.8, 0, -23.8],
      facingYawRad: facingToward([5.8, 0, -23.8], [0.45, 0.75, -9.4]),
      safePos: [1.32, 0.75, -9.4],
      peekPos: [0.45, 0.75, -9.4],
      tipZh: '最后将准星压回底层，切出货柜口中心排清藏在橙箱侧翼的最后一名敌人。',
      tipEn: 'Return pitch to ground level and finish slicing left to clear the deep Orange container corner.',
    },
  ],
  overPeekProbes: [
    {
      id: 'icebox-b-def-overpeek-snowman',
      wideFloorPos: [2.75, 0, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '从雪人掩体直接向右干拉到底，同时暴露默认箱头皮位与黄箱外角双重火力',
      descriptionEn: 'Wide-swinging right out of Snowman exposes both Default Crate and Yellow Corner simultaneously',
    },
    {
      id: 'icebox-b-def-overpeek-mid',
      wideFloorPos: [0.45, 0.75, -9.4],
      unclearedStartIndex: 2,
      descriptionZh: '在货柜中场口不切角直接拉出正中，同时暴露绿箱、B 车库、厨房高台与橙箱 4 个架点',
      descriptionEn: 'Wide-swinging the container gap center exposes Green Lane, B-Garage, Kitchen Under-Tube, and Orange at once',
    },
  ],
};

// ============================================================================
// 5. Breeze A Attack: A Cave/Shop -> Left/Right Pyramids -> Stairs -> Bridge -> Wood Doors
// ============================================================================

const BREEZE_A_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -10.0,
  xMax: 10.0,
  zMin: -29.0,
  zMax: 5.5,
  ceilingY: 7.0,
};

export const BREEZE_A_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'breeze-a-attack',
  mapId: 'breeze',
  side: 'attack',
  nameZh: 'A 洞口双金字塔进点',
  nameEn: 'A Cave & Pyramids Execute',
  calloutZh: '洞口/商店 -> 左金字塔 -> 右金字塔 -> 后点台阶 -> 二楼铁桥 -> 双木门',
  calloutEn: 'A Cave/Shop -> Left Pyramid -> Right Pyramid -> Stairs -> Bridge -> Wood Doors',
  summaryZh: '出 A 洞口先清商店侧门与左金字塔底座蹲位，踏上 +0.45m 沙滩石阶后由左向右逐帧切开右金字塔、+0.95m 后点台阶头皮位、2.55m 二楼铁桥与中路双木门。',
  summaryEn: 'Exit A Cave by clearing Shop corner and Left Pyramid crouch, step onto the +0.45m beach threshold, and slice left-to-right across Right Pyramid, +0.95m Stairs head-glitch, 2.55m Metal Bridge, and Wood Doors.',
  accentHex: '#34D399',
  baseFloorY: 0,
  arenaBounds: BREEZE_A_ATTACK_BOUNDS,
  playerSpawn: [4.15, 0, 3.8, 0],
  floorZones: [
    {
      id: 'breeze-a-beach-threshold',
      xRange: [-9.2, 9.2],
      zRange: [-10.6, -8.4],
      elevationY: 0.45,
      labelZh: '沙滩石阶台 +0.45m',
      labelEn: 'BEACH STEP +0.45M',
    },
    {
      id: 'breeze-a-back-stairs-zone',
      xRange: [0.6, 3.4],
      zRange: [-22.8, -19.6],
      elevationY: 0.95,
      labelZh: '后点台阶 +0.95m',
      labelEn: 'BACK STAIRS +0.95M',
    },
  ],
  ramps: [
    {
      id: 'breeze-a-beach-ramp',
      slopeAxis: 'z',
      xRange: [1.7, 4.4],
      zRange: [-8.4, -6.6],
      yAtMin: 0.45,
      yAtMax: 0,
      labelZh: '洞口沙滩坡',
      labelEn: 'CAVE BEACH RAMP',
    },
    {
      id: 'breeze-a-back-stairs-ramp',
      slopeAxis: 'z',
      xRange: [0.6, 3.4],
      zRange: [-19.6, -18.0],
      yAtMin: 0.95,
      yAtMax: 0,
    },
  ],
  boxes: [
    ...createPerimeterWalls('breeze-a-atk', BREEZE_A_ATTACK_BOUNDS),
    // Right A-Cave stone wall (x in [0.6, 10.0], z in [-1.95, -1.25])
    {
      id: 'breeze-a-cave-right',
      kind: 'wall',
      center: [5.3, 2.8, -1.6],
      size: [9.4, 5.6, 0.7],
      headLineTrim: true,
      labelZh: 'A 洞口石墙',
      labelEn: 'A CAVE ARCH',
    },
    // Iconic Left Radianite Pyramid monument (x in [5.4, 7.6], z in [-7.0, -4.8])
    {
      id: 'breeze-a-pyramid-left',
      kind: 'radianite',
      center: [6.5, 1.5, -5.9],
      size: [2.2, 3.0, 2.2],
      accentHex: '#F59E0B',
      headLineTrim: true,
      labelZh: '左金字塔',
      labelEn: 'LEFT PYRAMID',
    },
    // Cave-to-Site stone arch baffle (x in [-10.0, 1.7], z in [-7.55, -6.85])
    {
      id: 'breeze-a-cave-baffle',
      kind: 'wall',
      center: [-4.15, 3.0, -7.2],
      size: [11.7, 6.0, 0.7],
      headLineTrim: true,
    },
    // Main A-Site Beach Choke Walls (opening x in [-1.8, +2.2] at z in [-11.8, -11.0])
    {
      id: 'breeze-a-arch-left',
      kind: 'wall',
      center: [-5.9, 3.1, -11.4],
      size: [8.2, 6.2, 0.8],
      headLineTrim: true,
      labelZh: 'A 包点主入口',
      labelEn: 'A SITE ENTRY',
    },
    {
      id: 'breeze-a-arch-right',
      kind: 'wall',
      center: [6.1, 3.1, -11.4],
      size: [7.8, 6.2, 0.8],
      headLineTrim: true,
    },
    // Twin Right Pyramid monument (x in [6.9, 8.9])
    {
      id: 'breeze-a-pyramid-right',
      kind: 'radianite',
      center: [7.9, 1.5, -20.8],
      size: [2.0, 3.0, 2.0],
      accentHex: '#D97706',
      headLineTrim: true,
      labelZh: '右金字塔',
      labelEn: 'RIGHT PYRAMID',
    },
    // Back Stairs 1.40m sandstone parapet head-glitch on +0.95m deck (x in [0.65, 2.45], y in [0.95, 2.35], z in [-20.15, -19.75])
    {
      id: 'breeze-a-stairs-headglitch',
      kind: 'head_glitch',
      center: [1.55, 1.65, -19.95],
      size: [1.8, 1.4, 0.4],
      accentHex: '#B45309',
      labelZh: '后台阶矮墙',
      labelEn: 'STAIRS PARAPET',
    },
    // Overhead Metal Bridge catwalk (top y = 2.55m, x in [-4.1, -1.3])
    {
      id: 'breeze-a-bridge-catwalk',
      kind: 'platform',
      center: [-2.7, 2.43, -24.4],
      size: [2.8, 0.24, 2.6],
      solidCover: true,
      labelZh: '二楼铁桥 2.55m',
      labelEn: 'BRIDGE 2.55M',
    },
    {
      id: 'breeze-a-bridge-railing',
      kind: 'railing',
      center: [-2.7, 2.95, -23.14],
      size: [2.8, 0.8, 0.08],
      solidCover: false,
    },
    // Mid Double Wood Doors frame on left flank
    {
      id: 'breeze-a-wood-doors-frame',
      kind: 'pillar',
      center: [-7.4, 2.4, -24.0],
      size: [1.4, 4.8, 1.5],
      accentHex: '#B45309',
      labelZh: '双木门',
      labelEn: 'WOOD DOORS',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'breeze-a-atk-wp-0',
      nameZh: '洞口切商店侧门角',
      nameEn: 'A Cave -> Shop Corner',
      position: [4.15, 0, 0.8],
      radius: 1.4,
      guideYawRad: 0.52,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'breeze-a-atk-wp-1',
      nameZh: '横拉清左金字塔蹲位',
      nameEn: 'A Cave -> Left Pyramid Crouch',
      position: [-1.45, 0, 0.8],
      radius: 1.4,
      guideYawRad: -0.58,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'breeze-a-atk-wp-2',
      nameZh: '沙滩台切右金字塔与后台阶',
      nameEn: 'Beach Step -> Right Pyramid & Stairs',
      position: [-3.55, 0.45, -9.4],
      radius: 1.4,
      guideYawRad: -0.62,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'breeze-a-atk-wp-3',
      nameZh: '切二楼铁桥与中路双木门',
      nameEn: 'Slice Metal Bridge & Wood Doors',
      position: [-2.02, 0.45, -9.4],
      radius: 1.3,
      guideYawRad: 0.24,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'breeze-a-atk-1-shop',
      order: 1,
      nameZh: '洞口合并商店侧角',
      nameEn: 'A Cave / Shop Merge',
      calloutZh: '商店侧角',
      calloutEn: 'A Cave / Shop',
      stance: 'standing',
      waypointIndex: 0,
      position: [-4.8, 0, -5.2],
      facingYawRad: facingToward([-4.8, 0, -5.2], [2.65, 0, 0.8]),
      safePos: [4.15, 0, 0.8],
      peekPos: [2.65, 0, 0.8],
      tipZh: '出 A 洞口先向左切开商店连接死角，防止防守方前顶商店偷侧身。',
      tipEn: 'Slice left at A Cave exit first to clear aggressive defenders holding from the A Shop merge.',
    },
    {
      id: 'breeze-a-atk-2-left-pyramid',
      order: 2,
      nameZh: '左金字塔基座蹲位',
      nameEn: 'Left Pyramid Base',
      calloutZh: '左金字塔',
      calloutEn: 'Left Pyramid',
      stance: 'crouch',
      waypointIndex: 1,
      position: [4.6, 0, -6.0],
      facingYawRad: facingToward([4.6, 0, -6.0], [-2.75, 0, 0.8]),
      safePos: [-1.45, 0, 0.8],
      peekPos: [-2.75, 0, 0.8],
      tipZh: '左金字塔侧翼常有防守方蹲姿贴塔反架（1.08m 头线），切出时微压准星。',
      tipEn: 'Defenders often crouch tight against Left Pyramid base (1.08m head line); adjust pitch slightly down.',
    },
    {
      id: 'breeze-a-atk-3-right-pyramid',
      order: 3,
      nameZh: '右金字塔外侧长架',
      nameEn: 'Right Pyramid Shoulder',
      calloutZh: '右金字塔',
      calloutEn: 'Right Pyramid',
      stance: 'standing',
      waypointIndex: 2,
      position: [6.2, 0, -20.6],
      facingYawRad: facingToward([6.2, 0, -20.6], [-2.78, 0.45, -9.4]),
      safePos: [-3.55, 0.45, -9.4],
      peekPos: [-2.78, 0.45, -9.4],
      tipZh: '登上 +0.45m 沙滩台贴左墙向右小切，远距离点射右金字塔外侧步枪。',
      tipEn: 'From the +0.45m beach threshold, micro-slice right to duel the defender holding Right Pyramid.',
    },
    {
      id: 'breeze-a-atk-4-stairs',
      order: 4,
      nameZh: '后点台阶矮墙头皮位',
      nameEn: 'Back Stairs Head-Glitch',
      calloutZh: '后点台阶',
      calloutEn: 'Stairs',
      stance: 'head_glitch',
      waypointIndex: 2,
      position: [1.8, 0.95, -20.6],
      facingYawRad: facingToward([1.8, 0.95, -20.6], [-2.02, 0.45, -9.4]),
      safePos: [-2.78, 0.45, -9.4],
      peekPos: [-2.02, 0.45, -9.4],
      tipZh: '微风岛屿经典远距头皮位！后台阶高 +0.95m 且带 1.40m 矮墙，需精细控枪点杀。',
      tipEn: 'Classic long-range Breeze head-glitch on +0.95m Back Stairs; aim precisely over the 1.40m parapet.',
    },
    {
      id: 'breeze-a-atk-5-bridge',
      order: 5,
      nameZh: '二楼铁桥俯架位',
      nameEn: 'Metal Bridge Catwalk',
      calloutZh: '二楼铁桥',
      calloutEn: 'Bridge',
      stance: 'standing',
      waypointIndex: 3,
      position: [-2.7, 2.55, -23.8],
      facingYawRad: facingToward([-2.7, 2.55, -23.8], [-1.32, 0.45, -9.4]),
      safePos: [-2.02, 0.45, -9.4],
      peekPos: [-1.32, 0.45, -9.4],
      tipZh: '向右再切半步同时抬高准星至 y=2.55m 二楼铁桥，严防上方大狙偷人。',
      tipEn: 'Elevate crosshair to the 2.55m Metal Bridge catwalk to clear overhead snipers and riflers.',
    },
    {
      id: 'breeze-a-atk-6-wood-doors',
      order: 6,
      nameZh: '中路双木门补防口',
      nameEn: 'Mid Wood Doors',
      calloutZh: '双木门',
      calloutEn: 'Wood Doors',
      stance: 'standing',
      waypointIndex: 3,
      position: [-5.8, 0, -23.8],
      facingYawRad: facingToward([-5.8, 0, -23.8], [-0.45, 0.45, -9.4]),
      safePos: [-1.32, 0.45, -9.4],
      peekPos: [-0.45, 0.45, -9.4],
      tipZh: '最后将准星回落底层头线，封锁从中路推开双木门回防的侧翼枪线。',
      tipEn: 'Drop pitch back down to ground level and clear defenders swinging out of Mid Wood Doors.',
    },
  ],
  overPeekProbes: [
    {
      id: 'breeze-a-atk-overpeek-cave',
      wideFloorPos: [-2.75, 0, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '刚出 A 洞口直接横向大拉，同时暴露商店侧角与左金字塔双向交叉火力',
      descriptionEn: 'Swinging wide out of A Cave exposes both A Shop and Left Pyramid crouch simultaneously',
    },
    {
      id: 'breeze-a-atk-overpeek-pyramids',
      wideFloorPos: [-0.45, 0.45, -9.4],
      unclearedStartIndex: 2,
      descriptionZh: '在开阔沙滩入口不切角干拉正中，同时暴露右金字塔、后台阶、铁桥与双木门 4 条远距枪线',
      descriptionEn: 'Wide-swinging the open A beach choke exposes Right Pyramid, Stairs, Bridge, and Wood Doors all at once',
    },
  ],
};

// ============================================================================
// 6. Breeze B Defense: Arches Retake -> Pillar, Window/Arch, Tunnel, Elbow, Half-Wall, Back Stack
// ============================================================================

const BREEZE_B_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -10.0,
  xMax: 10.0,
  zMin: -28.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

export const BREEZE_B_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'breeze-b-defense',
  mapId: 'breeze',
  side: 'defense',
  nameZh: 'B 石拱后点回防',
  nameEn: 'B Arches & Back-Site Retake',
  calloutZh: '中心石柱 -> B 大石窗 -> 连廊隧道 -> 手肘 -> 断墙头皮位 -> 后点箱堆',
  calloutEn: 'Pillar -> B-Main Window/Arch -> Tunnel Exit -> Elbow -> Half-Wall Head-Glitch -> Back Stack',
  summaryZh: '从警家石拱向右先切中心巨型石柱与 +1.10m B 大石窗架点，再推进至遗迹中场由右向左逐帧反清连廊隧道口、手肘、1.40m 断墙头皮位与 -0.55m 下沉后点箱堆。',
  summaryEn: 'Retake from CT Arches by slicing Center Pillar and the +1.10m B-Main Window first, then advance to clear Tunnel Exit, Elbow, the 1.40m Half-Wall head-glitch, and the -0.55m sunken Back Stack.',
  accentHex: '#10B981',
  baseFloorY: 0,
  arenaBounds: BREEZE_B_DEFENSE_BOUNDS,
  playerSpawn: [-4.15, 0, 3.8, 0],
  floorZones: [
    {
      id: 'breeze-b-sunken-ruins',
      xRange: [4.2, 8.2],
      zRange: [-25.5, -21.2],
      elevationY: -0.55,
      labelZh: '下沉遗迹坑 -0.55m',
      labelEn: 'RUINS BASIN -0.55M',
    },
  ],
  ramps: [
    {
      id: 'breeze-b-sunken-ramp',
      slopeAxis: 'z',
      xRange: [4.2, 8.2],
      zRange: [-21.2, -19.2],
      yAtMin: -0.55,
      yAtMax: 0,
      labelZh: '遗迹石阶坡',
      labelEn: 'RUINS STEP RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('breeze-b-def', BREEZE_B_DEFENSE_BOUNDS),
    // CT Arches left ruined stone wall (x in [-10.0, -0.6], z in [-1.95, -1.25])
    {
      id: 'breeze-b-arches-left',
      kind: 'wall',
      center: [-5.3, 2.8, -1.6],
      size: [9.4, 5.6, 0.7],
      headLineTrim: true,
      labelZh: '警家石拱墙',
      labelEn: 'CT ARCHES',
    },
    // Massive central B-Site ruined stone Pillar (x in [2.65, 3.95], z in [-6.05, -4.75])
    {
      id: 'breeze-b-center-pillar',
      kind: 'pillar',
      center: [3.3, 2.5, -5.4],
      size: [1.3, 5.0, 1.3],
      headLineTrim: true,
      labelZh: '中心巨石柱',
      labelEn: 'B PILLAR',
    },
    // Elevated B-Main Stone Window platform (top y = 1.10m, x in [-6.8, -3.6], z in [-6.8, -5.2])
    {
      id: 'breeze-b-window-platform',
      kind: 'platform',
      center: [-5.2, 0.55, -6.0],
      size: [3.2, 1.1, 1.6],
      solidCover: true,
      labelZh: 'B 大石窗 +1.10m',
      labelEn: 'B MAIN WINDOW',
    },
    // Mid-ruins stone partition baffle (x in [-1.7, 10.0], z in [-7.55, -6.85])
    {
      id: 'breeze-b-ruins-baffle',
      kind: 'wall',
      center: [4.15, 2.9, -7.2],
      size: [11.7, 5.8, 0.7],
      headLineTrim: true,
    },
    // Inner Ruins Retake Archway (opening x in [-2.2, +1.8] at z in [-11.8, -11.0])
    {
      id: 'breeze-b-choke-left',
      kind: 'wall',
      center: [-6.1, 3.0, -11.4],
      size: [7.8, 6.0, 0.8],
      headLineTrim: true,
    },
    {
      id: 'breeze-b-choke-right',
      kind: 'wall',
      center: [5.9, 3.0, -11.4],
      size: [8.2, 6.0, 0.8],
      headLineTrim: true,
      labelZh: '遗迹内拱门',
      labelEn: 'RUINS CHOKE',
    },
    // Tunnel Exit stone jamb on left
    {
      id: 'breeze-b-tunnel-jamb',
      kind: 'pillar',
      center: [-7.8, 2.4, -20.8],
      size: [1.4, 4.8, 1.4],
      labelZh: '连廊隧道口',
      labelEn: 'TUNNEL EXIT',
    },
    // B Elbow divider block
    {
      id: 'breeze-b-elbow-block',
      kind: 'crate',
      center: [-0.3, 1.25, -21.0],
      size: [1.4, 2.5, 1.4],
      accentHex: '#D97706',
      headLineTrim: true,
      labelZh: '手肘石墩',
      labelEn: 'B ELBOW',
    },
    // Iconic Breeze B 1.40m Ruined Half-Wall Head-Glitch (x in [1.55, 3.45], y in [0, 1.40], z in [-23.31, -22.89])
    {
      id: 'breeze-b-half-wall',
      kind: 'head_glitch',
      center: [2.5, 0.7, -23.1],
      size: [1.9, 1.4, 0.42],
      accentHex: '#059669',
      labelZh: '包点断墙 1.40m',
      labelEn: 'HALF-WALL',
    },
    // Sunken Back-Stack Radianite crates
    {
      id: 'breeze-b-back-stack-crate',
      kind: 'radianite',
      center: [7.2, 0.65, -24.0],
      size: [1.5, 2.4, 1.5],
      accentHex: '#D97706',
      labelZh: '后点箱堆',
      labelEn: 'BACK STACK',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'breeze-b-def-wp-0',
      nameZh: '石拱切中心大石柱',
      nameEn: 'CT Arches -> Center Pillar',
      position: [-4.15, 0, 0.8],
      radius: 1.4,
      guideYawRad: -0.52,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'breeze-b-def-wp-1',
      nameZh: '仰切 B 大石窗高台',
      nameEn: 'CT Arches -> B-Main Window',
      position: [1.45, 0, 0.8],
      radius: 1.4,
      guideYawRad: 0.58,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'breeze-b-def-wp-2',
      nameZh: '遗迹口切隧道与手肘',
      nameEn: 'Ruins Choke -> Tunnel & Elbow',
      position: [3.55, 0, -9.4],
      radius: 1.4,
      guideYawRad: 0.62,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'breeze-b-def-wp-3',
      nameZh: '清断墙头皮位与下沉箱堆',
      nameEn: 'Clear Half-Wall & Back Stack',
      position: [2.02, 0, -9.4],
      radius: 1.3,
      guideYawRad: -0.24,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'breeze-b-def-1-pillar',
      order: 1,
      nameZh: '包点中心巨柱侧',
      nameEn: 'Center Stone Pillar',
      calloutZh: '中心石柱',
      calloutEn: 'Pillar',
      stance: 'standing',
      waypointIndex: 0,
      position: [4.8, 0, -5.2],
      facingYawRad: facingToward([4.8, 0, -5.2], [-2.65, 0, 0.8]),
      safePos: [-4.15, 0, 0.8],
      peekPos: [-2.65, 0, 0.8],
      tipZh: '从警家石拱向右小切，第一枪必查贴着中心巨石柱绕圈周旋的下包手。',
      tipEn: 'Slice right out of CT Arches first to catch post-plant attackers playing around Center Pillar.',
    },
    {
      id: 'breeze-b-def-2-window',
      order: 2,
      nameZh: 'B 大石窗高台架点',
      nameEn: 'B-Main Window Arch',
      calloutZh: 'B 大石窗',
      calloutEn: 'B-Main Window/Arch',
      stance: 'standing',
      waypointIndex: 1,
      position: [-4.6, 1.1, -6.0],
      facingYawRad: facingToward([-4.6, 1.1, -6.0], [2.75, 0, 0.8]),
      safePos: [1.45, 0, 0.8],
      peekPos: [2.75, 0, 0.8],
      tipZh: 'B 大主石窗高出地面 1.10m，常有大狙或步枪退守石窗直架警家石拱。',
      tipEn: 'Elevate crosshair to the +1.10m B-Main Stone Window where post-plant rifles hold CT Arches.',
    },
    {
      id: 'breeze-b-def-3-tunnel',
      order: 3,
      nameZh: '中路连廊隧道口蹲位',
      nameEn: 'Tunnel Exit Crouch',
      calloutZh: '连廊隧道口',
      calloutEn: 'Tunnel Exit',
      stance: 'crouch',
      waypointIndex: 2,
      position: [-6.2, 0, -20.6],
      facingYawRad: facingToward([-6.2, 0, -20.6], [2.78, 0, -9.4]),
      safePos: [3.55, 0, -9.4],
      peekPos: [2.78, 0, -9.4],
      tipZh: '贴遗迹右墙向左微切，压低准星排查中路摸进连廊隧道口的蹲姿断后位。',
      tipEn: 'Hug right cover and slice left with lowered pitch to clear crouched lurkers at Tunnel Exit.',
    },
    {
      id: 'breeze-b-def-4-elbow',
      order: 4,
      nameZh: 'B 手肘绕后通道',
      nameEn: 'B Elbow Flank',
      calloutZh: '手肘通道',
      calloutEn: 'Elbow',
      stance: 'standing',
      waypointIndex: 2,
      position: [-1.8, 0, -20.6],
      facingYawRad: facingToward([-1.8, 0, -20.6], [2.02, 0, -9.4]),
      safePos: [2.78, 0, -9.4],
      peekPos: [2.02, 0, -9.4],
      tipZh: '恢复标准站姿头线继续左切，清理从手肘侧翼摸过来的夹击枪线。',
      tipEn: 'Restore standing head level as you slice further left to clear attackers wrapping B Elbow.',
    },
    {
      id: 'breeze-b-def-5-halfwall',
      order: 5,
      nameZh: '包点断墙头皮位',
      nameEn: 'Half-Wall Head-Glitch',
      calloutZh: '断墙头皮位',
      calloutEn: 'Half-Wall Head-Glitch',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [2.7, 0, -23.8],
      facingYawRad: facingToward([2.7, 0, -23.8], [1.32, 0, -9.4]),
      safePos: [2.02, 0, -9.4],
      peekPos: [1.32, 0, -9.4],
      tipZh: '微风岛屿 B 点最强 1.40m 断墙头皮位！仅露头顶像素，严禁扫射贪枪。',
      tipEn: 'Iconic Breeze B 1.40m Half-Wall head-glitch; tap precisely at the exposed top of the head.',
    },
    {
      id: 'breeze-b-def-6-backstack',
      order: 6,
      nameZh: '下沉后点箱堆死角',
      nameEn: 'Sunken Back Stack',
      calloutZh: '后点箱堆',
      calloutEn: 'Back Stack',
      stance: 'standing',
      waypointIndex: 3,
      position: [5.8, -0.55, -23.8],
      facingYawRad: facingToward([5.8, -0.55, -23.8], [0.45, 0, -9.4]),
      safePos: [1.32, 0, -9.4],
      peekPos: [0.45, 0, -9.4],
      tipZh: '后点遗迹坑下沉 -0.55m（头线仅 1.01m），最后切出时需微压枪口完成清场。',
      tipEn: 'The Back Stack basin sits -0.55m below floor grade (1.01m head Y); dip pitch slightly to finish the clear.',
    },
  ],
  overPeekProbes: [
    {
      id: 'breeze-b-def-overpeek-arches',
      wideFloorPos: [2.75, 0, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '从警家石拱直接向右大拉出掩体，同时暴露中心大石柱与 B 大石窗高低双枪线',
      descriptionEn: 'Wide-swinging right out of CT Arches exposes both Center Pillar and elevated B-Main Window at once',
    },
    {
      id: 'breeze-b-def-overpeek-ruins',
      wideFloorPos: [0.45, 0, -9.4],
      unclearedStartIndex: 2,
      descriptionZh: '在遗迹中场直接拉到拱门正中，同时暴露连廊隧道、手肘、断墙头皮位与后点箱堆 4 个架点',
      descriptionEn: 'Swinging straight into the Ruins choke center exposes Tunnel Exit, Elbow, Half-Wall, and Back Stack simultaneously',
    },
  ],
};

// ============================================================================
// Shard 2 Exported Route Registry (6 Routes, 36 Sequential Angles)
// ============================================================================

export const ROUTES_PACK_2: readonly PreaimShardRoute[] = [
  SPLIT_A_ATTACK_ROUTE,
  SPLIT_B_DEFENSE_ROUTE,
  ICEBOX_A_ATTACK_ROUTE,
  ICEBOX_B_DEFENSE_ROUTE,
  BREEZE_A_ATTACK_ROUTE,
  BREEZE_B_DEFENSE_ROUTE,
] as const;

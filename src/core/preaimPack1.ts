import type { AppLanguage } from './types';

export type PreaimRouteSide = 'attack' | 'defense';

export type PreaimPack1MapId = 'ascent' | 'bind' | 'haven';

export type PreaimPack1RouteId =
  | 'ascent-a-retake'
  | 'ascent-b-retake'
  | 'bind-a-defense'
  | 'bind-b-defense'
  | 'haven-a-defense'
  | 'haven-c-defense';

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
  /** Safe pre-peek floor position [x, y, z] where this angle is still 100% occluded. */
  safePos: Vec3Tuple;
  /** Tight-slice floor position [x, y, z] along `peekVector` that exposes this angle without over-peeking later angles. */
  peekPos: Vec3Tuple;
  tipZh: string;
  tipEn: string;
}

export interface PreaimOverPeekProbe {
  id: string;
  /** Floor position [x, y, z] representing a reckless wide swing past cover. */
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
  id: PreaimPack1MapId;
  nameZh: string;
  nameEn: string;
  regionZh: string;
  regionEn: string;
  accentHex: string;
  crateHex: string;
  routeIds: readonly PreaimPack1RouteId[];
}

export interface PreaimShardRoute {
  id: PreaimPack1RouteId;
  mapId: PreaimPack1MapId;
  side: PreaimRouteSide;
  nameZh: string;
  nameEn: string;
  calloutZh: string;
  calloutEn: string;
  summaryZh: string;
  summaryEn: string;
  accentHex: string;
  baseFloorY: number;
  arenaBounds: PreaimArenaBounds;
  /** Player initial spawn [x, y, z, yawRad]. */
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
// Pure Geometry & Slab-Method Sightline Helpers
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

export function pointInsideAabb(point: Vec3Like, box: AabbLike, margin = 0): boolean {
  const p = toVec3Obj(point);
  return (
    p.x >= box.min.x - margin &&
    p.x <= box.max.x + margin &&
    p.y >= box.min.y - margin &&
    p.y <= box.max.y + margin &&
    p.z >= box.min.z - margin &&
    p.z <= box.max.z + margin
  );
}

/**
 * Exact 3D Kay-Kajiya slab-method line segment `[p0, p1]` vs AABB intersection test.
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

export function formatPreaimSideLabel(side: PreaimRouteSide, lang: AppLanguage): string {
  if (lang === 'en-US') {
    return side === 'defense' ? 'Defender Retake / Hold' : 'Attacker Entry';
  }
  return side === 'defense' ? '防守方回防反清' : '进攻方清点进点';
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
// Shard 1 Map Metadata Registry (Ascent, Bind, Haven — Defender Retake Pack)
// ============================================================================

export const MAP_META_PACK_1: readonly PreaimShardMapMeta[] = [
  {
    id: 'ascent',
    nameZh: '亚海悬城',
    nameEn: 'Ascent',
    regionZh: '意大利 · 浮空古典城邦',
    regionEn: 'Venice, Italy',
    accentHex: '#38BDF8',
    crateHex: '#2B9C8F',
    routeIds: ['ascent-a-retake', 'ascent-b-retake'],
  },
  {
    id: 'bind',
    nameZh: '源工重镇',
    nameEn: 'Bind',
    regionZh: '摩洛哥 · 源能提炼站',
    regionEn: 'Rabat, Morocco',
    accentHex: '#F59E0B',
    crateHex: '#D97706',
    routeIds: ['bind-a-defense', 'bind-b-defense'],
  },
  {
    id: 'haven',
    nameZh: '隐世修所',
    nameEn: 'Haven',
    regionZh: '不丹 · 三包点古刹',
    regionEn: 'Thimphu, Bhutan',
    accentHex: '#2DD4BF',
    crateHex: '#0D9488',
    routeIds: ['haven-a-defense', 'haven-c-defense'],
  },
] as const;

// ============================================================================
// 1. ASCENT A RETAKE (`ascent-a-retake`, side: 'defense')
//    CT / Tree / Heaven Retake -> Hell, Rafters, Dice, Generator, A-Main Choke, Wine
// ============================================================================

const ASCENT_A_RETAKE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.0,
  zMax: 5.5,
  ceilingY: 6.5,
};

export const ASCENT_A_RETAKE_ROUTE: PreaimShardRoute = {
  id: 'ascent-a-retake',
  mapId: 'ascent',
  side: 'defense',
  nameZh: 'A 点警家/树屋回防',
  nameEn: 'A Site CT & Tree Retake',
  calloutZh: '桥下/二楼高台 → 骰子 → 发电机 → A 大拱门/红酒',
  calloutEn: 'Hell / Rafters -> Dice -> Generator -> A-Main Choke / Wine',
  summaryZh:
    '从警家回防连廊先切开桥下 1.40m 头皮位与 2.5m 二楼高台高低双架，再经树屋连廊掩体由右向左依次反清骰子箱、发电机、A 大拱门与红酒凹槽。',
  summaryEn:
    'Retake from CT link by isolating the 1.40m Hell bunker and 2.5m Heaven Rafters crossfire first, then slice right-to-left across Dice, Generator, A-Main Choke, and Wine.',
  accentHex: '#38BDF8',
  baseFloorY: 0,
  arenaBounds: ASCENT_A_RETAKE_BOUNDS,
  playerSpawn: [1.8, 0, 3.8, 0],
  floorZones: [],
  ramps: [],
  boxes: [
    ...createPerimeterWalls('ascent-a-ret', ASCENT_A_RETAKE_BOUNDS),
    // CT Retake Corner Wall (left edge at x = -1.2, z in [-2.5, -1.9])
    {
      id: 'ascent-a-ret-ct-corner',
      kind: 'wall',
      center: [4.15, 2.75, -2.2],
      size: [10.7, 5.5, 0.6],
      headLineTrim: true,
      labelZh: '警家回防墙',
      labelEn: 'CT RETAKE WALL',
    },
    // Hell 1.40m under-heaven head-glitch bunker (in front of Hell lurker at [-6.2, 0, -5.8])
    {
      id: 'ascent-a-ret-hell-bunker',
      kind: 'head_glitch',
      center: [-6.0, 0.7, -5.1],
      size: [1.9, 1.4, 0.42],
      labelZh: '桥下掩体',
      labelEn: 'HELL BUNKER',
    },
    // Elevated 2.50m Heaven Rafters overhang deck (top y = 2.50m, clear 2.26m underside above Hell)
    {
      id: 'ascent-a-ret-rafters-deck',
      kind: 'platform',
      center: [-4.8, 2.38, -6.0],
      size: [5.6, 0.24, 1.7],
      solidCover: true,
      labelZh: '二楼高台 2.5m',
      labelEn: 'RAFTERS 2.5M',
    },
    {
      id: 'ascent-a-ret-rafters-pillar-l',
      kind: 'pillar',
      center: [-7.35, 1.13, -5.3],
      size: [0.42, 2.26, 0.42],
    },
    {
      id: 'ascent-a-ret-rafters-pillar-r',
      kind: 'pillar',
      center: [-2.2, 1.13, -5.3],
      size: [0.42, 2.26, 0.42],
    },
    {
      id: 'ascent-a-ret-rafters-rail',
      kind: 'railing',
      center: [-4.8, 2.9, -5.18],
      size: [5.6, 0.8, 0.08],
      solidCover: false,
    },
    // Mid Heaven-to-Tree Baffle isolating CT stage from A Site sightlines (right opening x in [1.6, 9.5])
    {
      id: 'ascent-a-ret-mid-baffle',
      kind: 'wall',
      center: [-3.95, 2.8, -7.2],
      size: [11.1, 5.6, 0.6],
      headLineTrim: true,
    },
    // Site Retake Choke Walls (Tree/CT Link opening x in [-1.8, +1.8] at z in [-11.2, -10.4])
    {
      id: 'ascent-a-ret-choke-left',
      kind: 'wall',
      center: [-5.65, 2.85, -10.8],
      size: [7.7, 5.7, 0.8],
      headLineTrim: true,
    },
    {
      id: 'ascent-a-ret-choke-right',
      kind: 'wall',
      center: [5.65, 2.85, -10.8],
      size: [7.7, 5.7, 0.8],
      headLineTrim: true,
      labelZh: '树屋回防口',
      labelEn: 'TREE LINK ARCH',
    },
    {
      id: 'ascent-a-ret-choke-lintel',
      kind: 'trim',
      center: [0, 5.05, -10.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Dice double radianite stack framing left-site Dice crouch angle
    {
      id: 'ascent-a-ret-dice-box',
      kind: 'radianite',
      center: [-7.05, 1.15, -16.4],
      size: [1.3, 2.3, 1.3],
      accentHex: '#0EA5E9',
      headLineTrim: true,
      labelZh: '骰子箱',
      labelEn: 'DICE',
    },
    // Iconic dark-teal Radianite Generator in center A Site
    {
      id: 'ascent-a-ret-generator',
      kind: 'radianite',
      center: [-0.65, 1.35, -19.0],
      size: [1.5, 2.7, 1.7],
      accentHex: '#2B9C8F',
      headLineTrim: true,
      labelZh: '发电机',
      labelEn: 'GENERATOR',
    },
    // Far A-Main Choke left framing pillar
    {
      id: 'ascent-a-ret-amain-frame',
      kind: 'pillar',
      center: [-0.45, 2.3, -23.4],
      size: [1.1, 4.6, 1.2],
      labelZh: 'A 大拱门',
      labelEn: 'A-MAIN CHOKE',
    },
    // Deep Wine alcove brick pillar on far right beyond A-Main
    {
      id: 'ascent-a-ret-wine-pillar',
      kind: 'wall',
      center: [6.45, 2.3, -24.8],
      size: [1.5, 4.6, 1.4],
      headLineTrim: true,
      labelZh: '红酒位',
      labelEn: 'WINE ALCOVE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'ascent-a-ret-wp-0',
      nameZh: '警家口反清桥下与二楼',
      nameEn: 'CT Entry -> Clear Hell & Rafters',
      position: [2.65, 0, 0.6],
      radius: 1.5,
      guideYawRad: 0.72,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'ascent-a-ret-wp-1',
      nameZh: '树屋连廊切骰子与发电机',
      nameEn: 'Tree Link -> Slice Dice & Generator',
      position: [4.65, 0, -8.6],
      radius: 1.4,
      guideYawRad: 0.82,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'ascent-a-ret-wp-2',
      nameZh: '切角架死 A 大拱门',
      nameEn: 'Isolate A-Main Choke',
      position: [2.2, 0, -8.6],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'ascent-a-ret-wp-3',
      nameZh: '中线反清红酒死角',
      nameEn: 'Swing Deep Wine Alcove',
      position: [1.5, 0, -8.6],
      radius: 1.3,
      guideYawRad: -0.26,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'ascent-a-retake-1-hell',
      order: 1,
      nameZh: '桥下头皮反架位',
      nameEn: 'Under-Heaven Hell',
      calloutZh: '桥下头皮位',
      calloutEn: 'Hell',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [-6.2, 0, -5.8],
      facingYawRad: facingToward([-6.2, 0, -5.8], [1.45, 0, 0.6]),
      safePos: [2.65, 0, 0.6],
      peekPos: [1.45, 0, 0.6],
      tipZh: '下包后进攻方极爱钻进桥下 1.40m 掩体断警家回防，贴墙小身位先排桥下头皮！',
      tipEn: 'Post-plant lurkers tuck behind the 1.40m Hell bunker to cut CT rotations; micro-slice left first.',
    },
    {
      id: 'ascent-a-retake-2-rafters',
      order: 2,
      nameZh: '二楼高台前顶位',
      nameEn: 'Heaven Rafters Overlook',
      calloutZh: '二楼高台',
      calloutEn: 'Rafters',
      stance: 'standing',
      waypointIndex: 0,
      position: [-3.4, 2.5, -6.2],
      facingYawRad: facingToward([-3.4, 2.5, -6.2], [-0.45, 0, 0.6]),
      safePos: [1.45, 0, 0.6],
      peekPos: [-0.45, 0, 0.6],
      tipZh: '清完桥下立即将准星大幅抬升至 y=2.5m 二楼高台头线，提防上下双拉交叉火力。',
      tipEn: 'Snap pitch sharply upward to the 2.5m Heaven Rafters deck immediately after clearing Hell.',
    },
    {
      id: 'ascent-a-retake-3-dice',
      order: 3,
      nameZh: '骰子箱蹲姿藏点',
      nameEn: 'Dice Boxes Crouch',
      calloutZh: '骰子箱后',
      calloutEn: 'Dice',
      stance: 'crouch',
      waypointIndex: 1,
      position: [-5.8, 0, -16.2],
      facingYawRad: facingToward([-5.8, 0, -16.2], [3.55, 0, -8.6]),
      safePos: [4.65, 0, -8.6],
      peekPos: [3.55, 0, -8.6],
      tipZh: '残局进攻方常蹲藏骰子箱侧听拆包声（1.08m 头线），贴紧右门框先切最左端。',
      tipEn: 'Clutch attackers frequently crouch beside Dice listening for defuse taps; slice the left edge first.',
    },
    {
      id: 'ascent-a-retake-4-generator',
      order: 4,
      nameZh: '发电机左侧架枪',
      nameEn: 'Generator Post-Plant',
      calloutZh: '发电机侧',
      calloutEn: 'Generator',
      stance: 'standing',
      waypointIndex: 1,
      position: [-1.9, 0, -18.8],
      facingYawRad: facingToward([-1.9, 0, -18.8], [2.2, 0, -8.6]),
      safePos: [3.2, 0, -8.6],
      peekPos: [2.2, 0, -8.6],
      tipZh: '发电机是 A 点核心残局绕柱位，恢复标准 1.56m 站姿头线紧贴绿箱边缘切角。',
      tipEn: 'Generator is the primary A-site post-plant anchor; level your crosshair at 1.56m off its left edge.',
    },
    {
      id: 'ascent-a-retake-5-amain-choke',
      order: 5,
      nameZh: 'A 大拱门后撤直架',
      nameEn: 'A-Main Choke Hold',
      calloutZh: 'A 大拱门',
      calloutEn: 'A-Main Choke',
      stance: 'standing',
      waypointIndex: 2,
      position: [1.35, 0, -23.0],
      facingYawRad: facingToward([1.35, 0, -23.0], [1.5, 0, -8.6]),
      safePos: [2.2, 0, -8.6],
      peekPos: [1.5, 0, -8.6],
      tipZh: '下 A 大包后进攻方主狙与步枪必在 A 大拱门远点直架，小步急停精准定位。',
      tipEn: 'Attackers plant for A-Main and hold long from A-Main Choke; counter-strafe cleanly for the 15m duel.',
    },
    {
      id: 'ascent-a-retake-6-wine',
      order: 6,
      nameZh: '红酒凹槽深点反架',
      nameEn: 'Deep Wine Alcove',
      calloutZh: '红酒位',
      calloutEn: 'Wine',
      stance: 'crouch',
      waypointIndex: 3,
      position: [4.8, 0, -24.6],
      facingYawRad: facingToward([4.8, 0, -24.6], [0.55, 0, -8.6]),
      safePos: [1.5, 0, -8.6],
      peekPos: [0.55, 0, -8.6],
      tipZh: '红酒深角常留技能哥蹲架拖延拆包时间，切过拱门中线压低准星完成收尾。',
      tipEn: 'Lineup players often crouch deep inside Wine to stall the defuse; drop pitch slightly to finish the retake.',
    },
  ],
  overPeekProbes: [
    {
      id: 'ascent-a-retake-op-ct',
      wideFloorPos: [-0.45, 0, 0.6],
      unclearedStartIndex: 0,
      descriptionZh: '从警家口直接大步横拉，同时暴露给桥下 1.40m 头皮位与 2.5m 二楼高台上下双枪线',
      descriptionEn: 'Wide-swinging CT entry exposes you to both Hell head-glitch and 2.5m Heaven Rafters at once',
    },
    {
      id: 'ascent-a-retake-op-site',
      wideFloorPos: [0.55, 0, -8.6],
      unclearedStartIndex: 2,
      descriptionZh: '未切角直接冲出回防拱门正中，同时暴露骰子、发电机、A 大拱门与红酒全部 4 条残局枪线',
      descriptionEn: 'Dry-swinging the retake archway center exposes Dice, Generator, A-Main Choke, and Wine simultaneously',
    },
  ],
};

// ============================================================================
// 2. ASCENT B RETAKE (`ascent-b-retake`, side: 'defense')
//    CT / Market Retake -> Switch, Logs, Boat House, Lane, Stairs, B-Main Arch
// ============================================================================

const ASCENT_B_RETAKE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.0,
  zMax: 5.5,
  ceilingY: 6.3,
};

export const ASCENT_B_RETAKE_ROUTE: PreaimShardRoute = {
  id: 'ascent-b-retake',
  mapId: 'ascent',
  side: 'defense',
  nameZh: 'B 点市场/警家回防',
  nameEn: 'B Site Market & CT Retake',
  calloutZh: '门开关/木头位 → 下沉船屋 → 走廊 → 台阶/B 大拱门',
  calloutEn: 'Switch / Logs -> Boat House -> Lane -> Stairs / B-Main Arch',
  summaryZh:
    '由市场内部先向左切开市场门开关蹲位与木头堆头皮位，再从市场门向右至左俯清 -0.85m 下沉船屋口、高台走廊、台阶与 B 大拱门。',
  summaryEn:
    'Slice out of Market interior to clear Door Switch and Logs head-glitch, then fan right-to-left from Market Door across the -0.85m sunken Boat House, Lane, Stairs, and B-Main Arch.',
  accentHex: '#38BDF8',
  baseFloorY: 0,
  arenaBounds: ASCENT_B_RETAKE_BOUNDS,
  playerSpawn: [-1.8, 0, 3.8, 0],
  floorZones: [
    {
      id: 'ascent-b-ret-sunken-pit',
      xRange: [-7.4, -0.8],
      zRange: [-18.4, -14.0],
      elevationY: -0.85,
      labelZh: '下沉包点 -0.85m',
      labelEn: 'SUNKEN PIT -0.85M',
    },
  ],
  ramps: [
    {
      id: 'ascent-b-ret-pit-stairs',
      slopeAxis: 'z',
      xRange: [-7.4, -0.8],
      zRange: [-14.0, -12.0],
      yAtMin: -0.85,
      yAtMax: 0,
      labelZh: '包点台阶坡',
      labelEn: 'PIT STAIRS',
    },
  ],
  boxes: [
    ...createPerimeterWalls('ascent-b-ret', ASCENT_B_RETAKE_BOUNDS),
    // Stage 1 Market Interior Wall (right edge at x = +1.2, z in [-2.5, -1.9]; slice left-to-right!)
    {
      id: 'ascent-b-ret-market-wall',
      kind: 'wall',
      center: [-4.15, 2.75, -2.2],
      size: [10.7, 5.5, 0.6],
      headLineTrim: true,
      labelZh: '市场内墙',
      labelEn: 'MARKET WALL',
    },
    // Switch control console pillar framing Switch crouch pocket
    {
      id: 'ascent-b-ret-switch-console',
      kind: 'pillar',
      center: [7.35, 2.1, -5.9],
      size: [1.1, 4.2, 1.1],
      headLineTrim: true,
      labelZh: '卷帘门开关',
      labelEn: 'DOOR SWITCH',
    },
    // Logs 1.40m head-glitch stack outside Market window/ledge (in front of Logs bot at [3.4, 0, -6.2])
    {
      id: 'ascent-b-ret-logs-stack',
      kind: 'head_glitch',
      center: [3.2, 0.7, -5.45],
      size: [1.9, 1.4, 0.45],
      accentHex: '#B45309',
      labelZh: '木头堆',
      labelEn: 'LOGS STACK',
    },
    // Mid Market-to-CT Baffle (blocks x in [-1.6, +9.5] at z = -7.2, open corridor on left -> wraps to Market Door)
    {
      id: 'ascent-b-ret-mid-baffle',
      kind: 'wall',
      center: [3.95, 2.8, -7.2],
      size: [11.1, 5.6, 0.6],
      headLineTrim: true,
    },
    // Market Door / CT Retake Choke Walls (opening x in [-1.8, +1.8] at z in [-11.2, -10.4])
    {
      id: 'ascent-b-ret-door-left',
      kind: 'wall',
      center: [-5.65, 2.85, -10.8],
      size: [7.7, 5.7, 0.8],
      headLineTrim: true,
    },
    {
      id: 'ascent-b-ret-door-right',
      kind: 'wall',
      center: [5.65, 2.85, -10.8],
      size: [7.7, 5.7, 0.8],
      headLineTrim: true,
      labelZh: '市场大门',
      labelEn: 'MARKET DOOR',
    },
    {
      id: 'ascent-b-ret-door-lintel',
      kind: 'trim',
      center: [0, 5.05, -10.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Boat House shed wall framing sunken Boat House hold (base at -0.85m, top at +3.45m)
    {
      id: 'ascent-b-ret-boathouse-wall',
      kind: 'wall',
      center: [-7.05, 1.3, -16.4],
      size: [1.3, 4.3, 1.3],
      labelZh: '船屋口',
      labelEn: 'BOAT HOUSE',
    },
    // Central sunken B-Site Radianite Crate (base at -0.85m, height 2.35m -> top +1.50m)
    {
      id: 'ascent-b-ret-site-crate',
      kind: 'radianite',
      center: [-3.95, 0.325, -16.5],
      size: [1.3, 2.35, 1.3],
      accentHex: '#2B9C8F',
      labelZh: '下沉包点绿箱',
      labelEn: 'SITE CRATE',
    },
    // Raised Lane divider pillar framing Lane angle at y = 0
    {
      id: 'ascent-b-ret-lane-pillar',
      kind: 'pillar',
      center: [-0.55, 2.1, -19.2],
      size: [1.2, 4.2, 1.2],
      headLineTrim: true,
      labelZh: '高台走廊',
      labelEn: 'LANE WALKWAY',
    },
    // B Stairs parapet framing Stairs crouch angle
    {
      id: 'ascent-b-ret-stairs-pillar',
      kind: 'crate',
      center: [2.75, 1.1, -23.2],
      size: [1.3, 2.2, 1.3],
      accentHex: '#0284C7',
      headLineTrim: true,
      labelZh: '台阶掩体',
      labelEn: 'B STAIRS',
    },
    // Far B-Main Archway framing wall
    {
      id: 'ascent-b-ret-bmain-arch',
      kind: 'wall',
      center: [6.45, 2.4, -24.8],
      size: [1.5, 4.8, 1.4],
      headLineTrim: true,
      labelZh: 'B 大拱门',
      labelEn: 'B-MAIN ARCH',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'ascent-b-ret-wp-0',
      nameZh: '市场内清开关位与木头堆',
      nameEn: 'Market Inside -> Switch & Logs',
      position: [-2.65, 0, 0.6],
      radius: 1.5,
      guideYawRad: -0.72,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'ascent-b-ret-wp-1',
      nameZh: '市场门俯清船屋与走廊',
      nameEn: 'Market Door -> Boat House & Lane',
      position: [4.65, 0, -8.6],
      radius: 1.4,
      guideYawRad: 0.82,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'ascent-b-ret-wp-2',
      nameZh: '切角清 B 点台阶蹲位',
      nameEn: 'Slice B Stairs Crest',
      position: [2.2, 0, -8.6],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'ascent-b-ret-wp-3',
      nameZh: '对枪反清 B 大拱门',
      nameEn: 'Swing B-Main Arch Hold',
      position: [1.5, 0, -8.6],
      radius: 1.3,
      guideYawRad: -0.26,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'ascent-b-retake-1-switch',
      order: 1,
      nameZh: '市场卷帘门开关位',
      nameEn: 'Market Door Switch',
      calloutZh: '门开关位',
      calloutEn: 'Switch',
      stance: 'crouch',
      waypointIndex: 0,
      position: [6.2, 0, -5.8],
      facingYawRad: facingToward([6.2, 0, -5.8], [-1.45, 0, 0.6]),
      safePos: [-2.65, 0, 0.6],
      peekPos: [-1.45, 0, 0.6],
      tipZh: '进攻方进 B 后常留人贴门开关死角蹲阴市场回防，向右微切压低头线先排近角。',
      tipEn: 'Attackers frequently crouch right under Door Switch to ambush Market retakers; micro-slice right.',
    },
    {
      id: 'ascent-b-retake-2-logs',
      order: 2,
      nameZh: '市场外木头堆头皮位',
      nameEn: 'Logs Head-Glitch',
      calloutZh: '木头位',
      calloutEn: 'Logs',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [3.4, 0, -6.2],
      facingYawRad: facingToward([3.4, 0, -6.2], [0.45, 0, 0.6]),
      safePos: [-1.45, 0, 0.6],
      peekPos: [0.45, 0, 0.6],
      tipZh: '木头堆高 1.40m 仅露出头顶像素，清完开关后抬回 1.56m 头线紧贴木堆上沿！',
      tipEn: 'Logs forms a tight 1.40m head-glitch outside Market; raise crosshair flush above the top log.',
    },
    {
      id: 'ascent-b-retake-3-boathouse',
      order: 3,
      nameZh: '下沉包点船屋口',
      nameEn: 'Sunken Boat House',
      calloutZh: '船屋口',
      calloutEn: 'Boat House',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.8, -0.85, -16.2],
      facingYawRad: facingToward([-5.8, -0.85, -16.2], [3.55, 0, -8.6]),
      safePos: [4.65, 0, -8.6],
      peekPos: [3.55, 0, -8.6],
      tipZh: '船屋口处于 -0.85m 下沉包点层（头线仅 0.71m），出市场门前主动下压准星约 4.8°！',
      tipEn: 'Boat House sits in the -0.85m sunken pit; pitch downward ~4.8 deg before slicing out of Market Door.',
    },
    {
      id: 'ascent-b-retake-4-lane',
      order: 4,
      nameZh: '高台走廊架枪位',
      nameEn: 'Outer Lane Walkway',
      calloutZh: '走廊',
      calloutEn: 'Lane',
      stance: 'standing',
      waypointIndex: 1,
      position: [-1.9, 0, -18.8],
      facingYawRad: facingToward([-1.9, 0, -18.8], [2.2, 0, -8.6]),
      safePos: [3.2, 0, -8.6],
      peekPos: [2.2, 0, -8.6],
      tipZh: '走廊与市场门同高（y=0m），清完下沉船屋后立即把准星拉回水平 1.56m 头线！',
      tipEn: 'Lane sits back at y=0m floor height; level your pitch back to the 1.56m horizon immediately.',
    },
    {
      id: 'ascent-b-retake-5-stairs',
      order: 5,
      nameZh: 'B 点台阶顶蹲架',
      nameEn: 'B Stairs Crest Crouch',
      calloutZh: '台阶',
      calloutEn: 'Stairs',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.35, 0, -23.0],
      facingYawRad: facingToward([1.35, 0, -23.0], [1.5, 0, -8.6]),
      safePos: [2.2, 0, -8.6],
      peekPos: [1.5, 0, -8.6],
      tipZh: '台阶顶端常有进攻方蹲姿半身位架市场门，小步切出预瞄 1.08m 蹲姿头线。',
      tipEn: 'Post-plant rifles often crouch on B Stairs crest watching Market Door; pre-aim crouch head level.',
    },
    {
      id: 'ascent-b-retake-6-bmain-arch',
      order: 6,
      nameZh: 'B 大拱门远点架包',
      nameEn: 'B-Main Arch Post-Plant',
      calloutZh: 'B 大拱门',
      calloutEn: 'B-Main Arch',
      stance: 'standing',
      waypointIndex: 3,
      position: [4.8, 0, -24.6],
      facingYawRad: facingToward([4.8, 0, -24.6], [0.55, 0, -8.6]),
      safePos: [1.5, 0, -8.6],
      peekPos: [0.55, 0, -8.6],
      tipZh: '最后横拉瞄准 B 大拱门深处主架点，拿下残局拆包控制权。',
      tipEn: 'Finish the retake fan by clearing the long post-plant hold inside B-Main Arch.',
    },
  ],
  overPeekProbes: [
    {
      id: 'ascent-b-retake-op-market',
      wideFloorPos: [0.45, 0, 0.6],
      unclearedStartIndex: 0,
      descriptionZh: '在市场内直接大步拉出掩体，同时暴露给门开关近点蹲位与木头堆头皮位',
      descriptionEn: 'Wide-swinging Market interior exposes you to both Door Switch crouch and Logs head-glitch',
    },
    {
      id: 'ascent-b-retake-op-site',
      wideFloorPos: [0.55, 0, -8.6],
      unclearedStartIndex: 2,
      descriptionZh: '不切角直接冲出市场大门中央，同时暴露船屋、走廊、台阶与 B 大拱门 4 条高低差枪线',
      descriptionEn: 'Swinging straight out of Market Door center exposes Boat House, Lane, Stairs, and B-Main Arch at once',
    },
  ],
};

// ============================================================================
// 3. BIND A DEFENSE (`bind-a-defense`, side: 'defense')
//    Heaven (+1.60m) & CT Retake -> Showers Cubby, Bench, Triple, Truck Head-Glitch, Short Corner, Lamps Exit
// ============================================================================

const BIND_A_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.0,
  zMax: 5.5,
  ceilingY: 6.8,
};

export const BIND_A_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'bind-a-defense',
  mapId: 'bind',
  side: 'defense',
  nameZh: 'A 点二楼/警家立体回防',
  nameEn: 'A Site Heaven & CT Retake',
  calloutZh: '二楼俯清浴室凹槽/长椅 → 下坡清三箱/卡车 → A 短拐角/小黑屋',
  calloutEn: 'Heaven -> Showers Cubby / Bench -> Triple / Truck -> Short / Lamps',
  summaryZh:
    '从 +1.60m 二楼高台先俯清浴室凹槽与长椅死角，再沿警家斜坡下行至地面，由右向左依次切开三箱、卡车 1.40m 头皮位、A 短拐角与小黑屋出口。',
  summaryEn:
    'Start on the +1.60m Heaven deck to clear Showers Cubby and Bench from above, descend the CT ramp to ground level, and slice right-to-left across Triple, Truck Head-Glitch, Short Corner, and Lamps Exit.',
  accentHex: '#F59E0B',
  baseFloorY: 0,
  arenaBounds: BIND_A_DEFENSE_BOUNDS,
  playerSpawn: [1.8, 1.6, 3.8, 0],
  floorZones: [
    {
      id: 'bind-a-def-heaven-deck',
      xRange: [-9.5, 9.5],
      zRange: [-1.9, 5.5],
      elevationY: 1.6,
      labelZh: '二楼高台 +1.60m',
      labelEn: 'HEAVEN DECK +1.60M',
    },
  ],
  ramps: [
    {
      id: 'bind-a-def-ct-ramp',
      slopeAxis: 'z',
      xRange: [6.4, 8.8],
      zRange: [-6.8, -1.9],
      yAtMin: 0,
      yAtMax: 1.6,
      labelZh: '警家回防斜坡',
      labelEn: 'CT RETAKE RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('bind-a-def', BIND_A_DEFENSE_BOUNDS),
    // Heaven Overlook Window Wall (x in [-1.2, +6.4], leaving Heaven drop on left and CT ramp doorway on right)
    {
      id: 'bind-a-def-heaven-wall',
      kind: 'wall',
      center: [2.6, 3.3, -2.2],
      size: [7.6, 6.6, 0.6],
      headLineTrim: false,
      labelZh: '二楼高塔掩体',
      labelEn: 'HEAVEN TOWER WALL',
    },
    // Heaven balcony low tactical railing across left overlook (solidCover: false so downward shots pass cleanly)
    {
      id: 'bind-a-def-heaven-rail',
      kind: 'railing',
      center: [-5.3, 2.0, -1.95],
      size: [8.0, 0.8, 0.08],
      solidCover: false,
    },
    // Showers exit sandstone pillar framing Showers Cubby & Bench below Heaven
    {
      id: 'bind-a-def-showers-frame',
      kind: 'pillar',
      center: [-7.4, 2.3, -5.9],
      size: [1.2, 4.6, 1.2],
      headLineTrim: true,
      labelZh: '浴室出口',
      labelEn: 'SHOWERS CUBBY',
    },
    {
      id: 'bind-a-def-bench-crate',
      kind: 'crate',
      center: [-2.15, 0.95, -6.3],
      size: [1.1, 1.9, 1.0],
      accentHex: '#D97706',
      labelZh: '长椅木箱',
      labelEn: 'BENCH',
    },
    // Mid Heaven-to-Site Baffle isolating Heaven overlook targets from CT Doorway (open on right x in [1.6, 9.5])
    {
      id: 'bind-a-def-mid-baffle',
      kind: 'wall',
      center: [-3.95, 3.3, -7.2],
      size: [11.1, 6.6, 0.6],
      headLineTrim: true,
    },
    // CT Site Retake Archway Walls (opening x in [-1.8, +1.8] at z in [-11.2, -10.4])
    {
      id: 'bind-a-def-ct-left',
      kind: 'wall',
      center: [-5.65, 2.9, -10.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
    },
    {
      id: 'bind-a-def-ct-right',
      kind: 'wall',
      center: [5.65, 2.9, -10.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
      labelZh: '警家回防门',
      labelEn: 'CT RETAKE ARCH',
    },
    {
      id: 'bind-a-def-ct-lintel',
      kind: 'trim',
      center: [0, 5.1, -10.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Iconic Bind A Triple Radianite Boxes framing Triple hold on left-site
    {
      id: 'bind-a-def-triple-box',
      kind: 'radianite',
      center: [-7.1, 1.35, -16.4],
      size: [1.4, 2.7, 1.4],
      accentHex: '#2B9C8F',
      headLineTrim: true,
      labelZh: '三箱',
      labelEn: 'TRIPLE BOX',
    },
    // Bind A Truck 1.40m flatbed head-glitch cover (in front of Truck bot at [-1.9, 0, -18.8]) + cab block
    {
      id: 'bind-a-def-truck-bed',
      kind: 'head_glitch',
      center: [-1.65, 0.7, -18.0],
      size: [2.1, 1.4, 0.55],
      accentHex: '#CA8A04',
      labelZh: '卡车车斗 1.4m',
      labelEn: 'TRUCK HEAD-GLITCH',
    },
    {
      id: 'bind-a-def-truck-cab',
      kind: 'crate',
      center: [-0.25, 1.25, -19.1],
      size: [0.95, 2.5, 1.3],
      accentHex: '#B45309',
    },
    // A-Short Corner sandstone crate framing Short Corner crouch hold
    {
      id: 'bind-a-def-short-crate',
      kind: 'crate',
      center: [-0.2, 1.1, -23.3],
      size: [1.3, 2.2, 1.3],
      accentHex: '#D97706',
      headLineTrim: true,
      labelZh: 'A 短拐角箱',
      labelEn: 'SHORT CORNER',
    },
    // U-Hall Lamps Exit doorway frame on far right
    {
      id: 'bind-a-def-lamps-frame',
      kind: 'wall',
      center: [6.45, 2.4, -24.8],
      size: [1.5, 4.8, 1.4],
      headLineTrim: true,
      labelZh: '小黑屋出口',
      labelEn: 'LAMPS EXIT',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'bind-a-def-wp-0',
      nameZh: '二楼高台俯清浴室与长椅',
      nameEn: 'Heaven Deck -> Showers & Bench',
      position: [2.65, 1.6, 0.6],
      radius: 1.5,
      guideYawRad: 0.72,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'bind-a-def-wp-1',
      nameZh: '下警家坡切三箱与卡车头皮',
      nameEn: 'CT Arch -> Triple & Truck Head-Glitch',
      position: [4.65, 0, -8.6],
      radius: 1.4,
      guideYawRad: 0.82,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'bind-a-def-wp-2',
      nameZh: '切角清 A 短拐角蹲位',
      nameEn: 'Isolate A-Short Corner',
      position: [2.2, 0, -8.6],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'bind-a-def-wp-3',
      nameZh: '横拉反清小黑屋出口',
      nameEn: 'Swing U-Hall Lamps Exit',
      position: [1.5, 0, -8.6],
      radius: 1.3,
      guideYawRad: -0.26,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'bind-a-def-1-showers-cubby',
      order: 1,
      nameZh: '浴室出口凹槽蹲位',
      nameEn: 'Showers Cubby Crouch',
      calloutZh: '浴室凹槽',
      calloutEn: 'Showers Cubby',
      stance: 'crouch',
      waypointIndex: 0,
      position: [-6.2, 0, -5.8],
      facingYawRad: facingToward([-6.2, 0, -5.8], [1.45, 1.6, 0.6]),
      safePos: [2.65, 1.6, 0.6],
      peekPos: [1.45, 1.6, 0.6],
      tipZh: '站在 +1.60m 二楼高台向左微切俯射地面浴室凹槽蹲位，出枪前主动大幅压低俯角！',
      tipEn: 'From the +1.60m Heaven deck, pitch sharply downward to isolate the crouched lurker in Showers Cubby.',
    },
    {
      id: 'bind-a-def-2-bench',
      order: 2,
      nameZh: '浴室外长椅死角',
      nameEn: 'Bench Pocket Hold',
      calloutZh: '长椅位',
      calloutEn: 'Bench',
      stance: 'standing',
      waypointIndex: 0,
      position: [-3.4, 0, -6.2],
      facingYawRad: facingToward([-3.4, 0, -6.2], [-0.45, 1.6, 0.6]),
      safePos: [1.45, 1.6, 0.6],
      peekPos: [-0.45, 1.6, 0.6],
      tipZh: '长椅死角专门抓不搜高塔下方盲区的回防警家，继续左切俯清长椅站姿位。',
      tipEn: 'Bench punishes defenders who drop from Heaven without checking below; slice further left to clear it.',
    },
    {
      id: 'bind-a-def-3-triple',
      order: 3,
      nameZh: '包点三箱侧直架',
      nameEn: 'Triple Box Post-Plant',
      calloutZh: '三箱',
      calloutEn: 'Triple',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.8, 0, -16.2],
      facingYawRad: facingToward([-5.8, 0, -16.2], [3.55, 0, -8.6]),
      safePos: [4.65, 0, -8.6],
      peekPos: [3.55, 0, -8.6],
      tipZh: '沿警家斜坡落回地面层（y=0m），贴紧右门框率先切开三箱侧主包点架枪位。',
      tipEn: 'After descending the CT ramp to y=0m, hug the right arch jamb and isolate Triple Box first.',
    },
    {
      id: 'bind-a-def-4-truck',
      order: 4,
      nameZh: '卡车车斗头皮反架',
      nameEn: 'Truck Flatbed Head-Glitch',
      calloutZh: '卡车头皮位',
      calloutEn: 'Truck Head-Glitch',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [-1.9, 0, -18.8],
      facingYawRad: facingToward([-1.9, 0, -18.8], [2.2, 0, -8.6]),
      safePos: [3.2, 0, -8.6],
      peekPos: [2.2, 0, -8.6],
      tipZh: '卡车车斗高 1.40m 形成极强护胸头皮位，准星精准锁死车斗上沿 16cm 头部暴露区！',
      tipEn: 'The 1.40m Truck flatbed leaves only 16cm of head exposed; lock crosshair tight along the top rail.',
    },
    {
      id: 'bind-a-def-5-short-corner',
      order: 5,
      nameZh: 'A 短拐角蹲架位',
      nameEn: 'A-Short Corner Crouch',
      calloutZh: 'A 短拐角',
      calloutEn: 'Short Corner',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.35, 0, -23.0],
      facingYawRad: facingToward([1.35, 0, -23.0], [1.5, 0, -8.6]),
      safePos: [2.2, 0, -8.6],
      peekPos: [1.5, 0, -8.6],
      tipZh: '下三箱包后进攻方常退回 A 短箱角蹲架远点，小步左切压低准星至 1.08m 头线。',
      tipEn: 'Post-plant anchors retreat to A-Short Corner in crouch stance; micro-slice left at 1.08m head height.',
    },
    {
      id: 'bind-a-def-6-lamps-exit',
      order: 6,
      nameZh: '小黑屋出口侧翼断后',
      nameEn: 'U-Hall Lamps Exit',
      calloutZh: '小黑屋出口',
      calloutEn: 'Lamps Exit',
      stance: 'standing',
      waypointIndex: 3,
      position: [4.8, 0, -24.6],
      facingYawRad: facingToward([4.8, 0, -24.6], [0.55, 0, -8.6]),
      safePos: [1.5, 0, -8.6],
      peekPos: [0.55, 0, -8.6],
      tipZh: '拆包前务必切出拱门中线排清小黑屋出口老六，彻底封锁侧翼偷背风险。',
      tipEn: 'Clear U-Hall Lamps Exit on the far right before tapping the Spike so lurkers cannot swing your back.',
    },
  ],
  overPeekProbes: [
    {
      id: 'bind-a-def-op-heaven',
      wideFloorPos: [-0.45, 1.6, 0.6],
      unclearedStartIndex: 0,
      descriptionZh: '在二楼高台直接大拉出窗沿，同时暴露给下方浴室凹槽与长椅两条仰射枪线',
      descriptionEn: 'Wide-swinging the Heaven balcony ledge exposes you to both Showers Cubby and Bench simultaneously',
    },
    {
      id: 'bind-a-def-op-ct',
      wideFloorPos: [0.55, 0, -8.6],
      unclearedStartIndex: 2,
      descriptionZh: '从警家门直接干拉出包点中央，同时暴露三箱、卡车头皮位、A 短拐角与小黑屋 4 个枪位',
      descriptionEn: 'Dry-swinging CT archway center exposes Triple, Truck Head-Glitch, Short Corner, and Lamps Exit at once',
    },
  ],
};

// ============================================================================
// 4. BIND B DEFENSE (`bind-b-defense`, side: 'defense')
//    CT / Hall (+0.35m) Retake -> Back Site, Cubby, Elbow, Garden Arch, Pillar, Window/Hookah Drop (+1.45m)
// ============================================================================

const BIND_B_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.0,
  zMax: 5.5,
  ceilingY: 6.5,
};

export const BIND_B_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'bind-b-defense',
  mapId: 'bind',
  side: 'defense',
  nameZh: 'B 点警家/大厅回防',
  nameEn: 'B Site CT & Hall Retake',
  calloutZh: '后点凹槽/包点暗角 → 手肘 → 花园拱门/包点大柱 → 水烟高窗',
  calloutEn: 'Back Site / Cubby -> Elbow -> Garden Arch / Pillar -> Hookah Window',
  summaryZh:
    '立足 +0.35m 大厅台阶层先向右切清后点凹槽与大厅侧暗角，再从大厅门由左向右依次反清手肘、花园拱门、集装箱大柱与 +1.45m 水烟房窗口头皮位。',
  summaryEn:
    'Stage on the +0.35m B-Hall step to clear Back Site and Cubby, then slice left-to-right out of Hall across Elbow, Garden Arch, Site Pillar, and the elevated +1.45m Window/Hookah Drop.',
  accentHex: '#F59E0B',
  baseFloorY: 0,
  arenaBounds: BIND_B_DEFENSE_BOUNDS,
  playerSpawn: [-1.8, 0.35, 3.8, 0],
  floorZones: [
    {
      id: 'bind-b-def-hall-step',
      xRange: [-9.5, 9.5],
      zRange: [-11.2, 5.5],
      elevationY: 0.35,
      labelZh: 'B 大厅台阶 +0.35m',
      labelEn: 'B HALL STEP +0.35M',
    },
    {
      id: 'bind-b-def-hookah-ledge',
      xRange: [-8.5, -3.2],
      zRange: [-25.5, -21.6],
      elevationY: 1.45,
      labelZh: '水烟房高窗 +1.45m',
      labelEn: 'HOOKAH WINDOW +1.45M',
    },
  ],
  ramps: [
    {
      id: 'bind-b-def-hall-apron',
      slopeAxis: 'z',
      xRange: [-2.2, 2.2],
      zRange: [-12.6, -11.2],
      yAtMin: 0,
      yAtMax: 0.35,
    },
  ],
  boxes: [
    ...createPerimeterWalls('bind-b-def', BIND_B_DEFENSE_BOUNDS),
    // CT-to-Hall Corner Wall (right edge at x = +1.2, z in [-2.5, -1.9]; slice left-to-right!)
    {
      id: 'bind-b-def-ct-wall',
      kind: 'wall',
      center: [-4.15, 2.95, -2.2],
      size: [10.7, 5.9, 0.6],
      headLineTrim: false,
      labelZh: '大厅回防墙',
      labelEn: 'B HALL WALL',
    },
    // Back Site alcove framing pillar & Cubby partition
    {
      id: 'bind-b-def-backsite-pillar',
      kind: 'pillar',
      center: [7.4, 2.4, -5.9],
      size: [1.2, 4.8, 1.2],
      labelZh: '后点凹槽',
      labelEn: 'BACK SITE',
    },
    {
      id: 'bind-b-def-cubby-crate',
      kind: 'crate',
      center: [2.15, 1.35, -6.3],
      size: [1.1, 2.0, 1.0],
      accentHex: '#D97706',
      labelZh: '大厅侧暗角',
      labelEn: 'HALL CUBBY',
    },
    // Mid Hall Baffle isolating Back-Site pocket from Front B Site (open corridor on left x in [-9.5, -1.6])
    {
      id: 'bind-b-def-mid-baffle',
      kind: 'wall',
      center: [3.95, 2.95, -7.2],
      size: [11.1, 5.9, 0.6],
    },
    // B-Hall Front Archway Walls (opening x in [-1.8, +1.8] at z in [-11.2, -10.4])
    {
      id: 'bind-b-def-arch-left',
      kind: 'wall',
      center: [-5.65, 2.95, -10.8],
      size: [7.7, 5.9, 0.8],
      labelZh: '大厅正门',
      labelEn: 'HALL ARCHWAY',
    },
    {
      id: 'bind-b-def-arch-right',
      kind: 'wall',
      center: [5.65, 2.95, -10.8],
      size: [7.7, 5.9, 0.8],
    },
    {
      id: 'bind-b-def-arch-lintel',
      kind: 'trim',
      center: [0, 5.15, -10.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Elbow doorway frame on right side of B Site
    {
      id: 'bind-b-def-elbow-frame',
      kind: 'pillar',
      center: [7.1, 2.3, -16.4],
      size: [1.3, 4.6, 1.3],
      headLineTrim: true,
      labelZh: '手肘出口',
      labelEn: 'ELBOW',
    },
    // Iconic central orange Radianite Container Tube / Site Pillar
    {
      id: 'bind-b-def-site-pillar',
      kind: 'radianite',
      center: [-0.15, 1.4, -22.3],
      size: [1.4, 2.8, 1.7],
      accentHex: '#D97706',
      headLineTrim: true,
      labelZh: '包点集装箱柱',
      labelEn: 'SITE PILLAR',
    },
    // Garden Archway sandstone column framing B-Long Garden post-plant hold
    {
      id: 'bind-b-def-garden-frame',
      kind: 'wall',
      center: [3.45, 2.4, -19.2],
      size: [1.3, 4.8, 1.3],
      headLineTrim: true,
      labelZh: '花园拱门',
      labelEn: 'GARDEN ARCH',
    },
    // Hookah Window 1.40m head-glitch sill on +1.45m Hookah ledge (y: 1.45 .. 2.85m -> center y = 2.15m)
    {
      id: 'bind-b-def-hookah-sill',
      kind: 'head_glitch',
      center: [-4.8, 2.15, -21.85],
      size: [2.4, 1.4, 0.42],
      accentHex: '#CA8A04',
      labelZh: '水烟窗台 1.4m',
      labelEn: 'HOOKAH SILL',
    },
    {
      id: 'bind-b-def-hookah-jamb',
      kind: 'wall',
      center: [-6.65, 3.85, -22.6],
      size: [1.3, 4.8, 1.6],
      labelZh: '水烟房窗口',
      labelEn: 'HOOKAH WINDOW',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'bind-b-def-wp-0',
      nameZh: '大厅清后点凹槽与暗角',
      nameEn: 'B Hall -> Back Site & Cubby',
      position: [-2.65, 0.35, 0.6],
      radius: 1.5,
      guideYawRad: -0.72,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'bind-b-def-wp-1',
      nameZh: '大厅左墙切手肘与花园拱门',
      nameEn: 'Hall Left -> Elbow & Garden Arch',
      position: [-4.65, 0.35, -8.6],
      radius: 1.4,
      guideYawRad: -0.82,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'bind-b-def-wp-2',
      nameZh: '切角清包点集装箱大柱',
      nameEn: 'Slice Central Site Pillar',
      position: [-2.2, 0.35, -8.6],
      radius: 1.2,
      guideYawRad: -0.06,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'bind-b-def-wp-3',
      nameZh: '抬枪反清水烟房高窗',
      nameEn: 'Elevate onto Hookah Window',
      position: [-1.5, 0.35, -8.6],
      radius: 1.3,
      guideYawRad: 0.28,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'bind-b-def-1-backsite',
      order: 1,
      nameZh: '后点凹槽蹲姿藏点',
      nameEn: 'Back Site Alcove Crouch',
      calloutZh: '后点凹槽',
      calloutEn: 'Back Site',
      stance: 'crouch',
      waypointIndex: 0,
      position: [6.2, 0.35, -5.8],
      facingYawRad: facingToward([6.2, 0.35, -5.8], [-1.45, 0.35, 0.6]),
      safePos: [-2.65, 0.35, 0.6],
      peekPos: [-1.45, 0.35, 0.6],
      tipZh: '下完包进攻方常退进后点凹槽蹲藏抓警家过点，向右小身位先排最深处蹲位。',
      tipEn: 'Post-plant attackers often tuck into Back Site alcove in crouch stance; slice right tightly first.',
    },
    {
      id: 'bind-b-def-2-cubby',
      order: 2,
      nameZh: '大厅侧近点暗角',
      nameEn: 'Hall Side Cubby',
      calloutZh: '大厅侧凹槽',
      calloutEn: 'Cubby',
      stance: 'standing',
      waypointIndex: 0,
      position: [3.4, 0.35, -6.2],
      facingYawRad: facingToward([3.4, 0.35, -6.2], [0.45, 0.35, 0.6]),
      safePos: [-1.45, 0.35, 0.6],
      peekPos: [0.45, 0.35, 0.6],
      tipZh: '清完深角继续右拉，标准站姿头线排净紧贴大厅外墙的近点 Cubby 暗角。',
      tipEn: 'Step wider right at standing head height to clear the close Hall Cubby off-angle.',
    },
    {
      id: 'bind-b-def-3-elbow',
      order: 3,
      nameZh: '手肘出口绕后位',
      nameEn: 'Elbow Wrap Hold',
      calloutZh: '手肘位',
      calloutEn: 'Elbow',
      stance: 'standing',
      waypointIndex: 1,
      position: [5.8, 0, -16.2],
      facingYawRad: facingToward([5.8, 0, -16.2], [-3.55, 0.35, -8.6]),
      safePos: [-4.65, 0.35, -8.6],
      peekPos: [-3.55, 0.35, -8.6],
      tipZh: '大厅比包点高 +0.35m，贴左门框向右微切时略微压枪锁定右侧手肘出口。',
      tipEn: 'B Hall sits +0.35m above site floor; micro-slice right with slight downward pitch onto Elbow.',
    },
    {
      id: 'bind-b-def-4-garden-arch',
      order: 4,
      nameZh: '花园拱门远点蹲架',
      nameEn: 'Garden Arch Post-Plant',
      calloutZh: '花园拱门',
      calloutEn: 'Garden Arch',
      stance: 'crouch',
      waypointIndex: 1,
      position: [2.1, 0, -18.8],
      facingYawRad: facingToward([2.1, 0, -18.8], [-2.2, 0.35, -8.6]),
      safePos: [-3.2, 0.35, -8.6],
      peekPos: [-2.2, 0.35, -8.6],
      tipZh: 'B 长包标准架点就在花园拱门内侧蹲架，稳住远距离微调精准点射。',
      tipEn: 'Garden Arch is the textbook B-Long post-plant hold; keep micro-aim steady at crouch height.',
    },
    {
      id: 'bind-b-def-5-pillar',
      order: 5,
      nameZh: '包点集装箱大柱侧',
      nameEn: 'Central Container Pillar',
      calloutZh: '包点大柱',
      calloutEn: 'Pillar',
      stance: 'standing',
      waypointIndex: 2,
      position: [-1.35, 0, -22.0],
      facingYawRad: facingToward([-1.35, 0, -22.0], [-1.5, 0.35, -8.6]),
      safePos: [-2.2, 0.35, -8.6],
      peekPos: [-1.5, 0.35, -8.6],
      tipZh: '集装箱柱左侧极易藏身绕柱拖时间，切过中线前预瞄大柱外沿站姿头线。',
      tipEn: 'Attackers love jiggling the left edge of the central Container Pillar to stall the defuse.',
    },
    {
      id: 'bind-b-def-6-hookah-window',
      order: 6,
      nameZh: '水烟房高窗头皮位',
      nameEn: 'Window / Hookah Drop',
      calloutZh: '水烟房窗口',
      calloutEn: 'Window/Hookah Drop',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [-4.8, 1.45, -22.6],
      facingYawRad: facingToward([-4.8, 1.45, -22.6], [-0.55, 0.35, -8.6]),
      safePos: [-1.5, 0.35, -8.6],
      peekPos: [-0.55, 0.35, -8.6],
      tipZh: '水烟窗口高 +1.45m 且带 1.40m 窗台护胸（头线 3.01m），出枪前必须抬高准星架窗沿！',
      tipEn: 'Hookah Window sits at +1.45m behind a 1.40m window sill; elevate pitch onto the upper window lip.',
    },
  ],
  overPeekProbes: [
    {
      id: 'bind-b-def-op-hall',
      wideFloorPos: [0.45, 0.35, 0.6],
      unclearedStartIndex: 0,
      descriptionZh: '进大厅未切角直接大步横拉，同时暴露后点凹槽与大厅侧暗角双交叉枪线',
      descriptionEn: 'Wide-swinging into B Hall exposes both Back Site alcove and Hall Cubby simultaneously',
    },
    {
      id: 'bind-b-def-op-site',
      wideFloorPos: [-0.55, 0.35, -8.6],
      unclearedStartIndex: 2,
      descriptionZh: '直接冲出大厅正门中线，同时暴露手肘、花园拱门、包点大柱与水烟高窗 4 条立体枪线',
      descriptionEn: 'Swinging straight out of B Hall center exposes Elbow, Garden Arch, Pillar, and Hookah Window at once',
    },
  ],
};

// ============================================================================
// 5. HAVEN A DEFENSE (`haven-a-defense`, side: 'defense')
//    CT / Heaven Retake -> Default Crate, Hell, Short Sewer Exit (-0.45m), Ramp Top (+0.95m), Long Cubby (+0.95m), Sandbags (+0.95m)
// ============================================================================

const HAVEN_A_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -29.0,
  zMax: 5.5,
  ceilingY: 6.8,
};

export const HAVEN_A_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'haven-a-defense',
  mapId: 'haven',
  side: 'defense',
  nameZh: 'A 点警家/二楼回防',
  nameEn: 'A Site CT & Heaven Retake',
  calloutZh: '默认箱/桥下 → A 短下水道 → 斜坡顶/A 长凹槽/沙袋',
  calloutEn: 'Default Crate / Hell -> Short Sewer -> Ramp Top / Long Cubby / Sandbags',
  summaryZh:
    '从警家连接口先向右切开包点默认箱与二楼桥下暗位，再由右向左依次反清 -0.45m A 短下水道口，以及 +0.95m A 长坡顶、A 长凹槽与沙袋 1.40m 头皮位。',
  summaryEn:
    'Clear Default Crate and Under-Heaven Hell from CT connector first, then slice right-to-left across the -0.45m Short Sewer Exit and the elevated +0.95m Ramp Top, Long Cubby, and Sandbags head-glitch.',
  accentHex: '#2DD4BF',
  baseFloorY: 0,
  arenaBounds: HAVEN_A_DEFENSE_BOUNDS,
  playerSpawn: [-1.8, 0, 3.8, 0],
  floorZones: [
    {
      id: 'haven-a-def-sewer-step',
      xRange: [-7.6, -4.4],
      zRange: [-17.4, -14.8],
      elevationY: -0.45,
      labelZh: '下水道口 -0.45m',
      labelEn: 'SEWER EXIT -0.45M',
    },
    {
      id: 'haven-a-def-long-deck',
      xRange: [-3.2, 8.8],
      zRange: [-27.5, -18.4],
      elevationY: 0.95,
      labelZh: 'A 长高坡 +0.95m',
      labelEn: 'A-LONG CREST +0.95M',
    },
  ],
  ramps: [
    {
      id: 'haven-a-def-sewer-ramp',
      slopeAxis: 'z',
      xRange: [-7.6, -4.4],
      zRange: [-14.8, -13.4],
      yAtMin: -0.45,
      yAtMax: 0,
    },
    {
      id: 'haven-a-def-long-ramp',
      slopeAxis: 'z',
      xRange: [-3.2, 8.8],
      zRange: [-18.4, -15.6],
      yAtMin: 0.95,
      yAtMax: 0,
      labelZh: 'A 长斜坡',
      labelEn: 'A-LONG RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('haven-a-def', HAVEN_A_DEFENSE_BOUNDS),
    // Stage 1 CT Connector Wall (right edge at x = +1.2, z in [-2.5, -1.9]; slice left-to-right!)
    {
      id: 'haven-a-def-ct-wall',
      kind: 'wall',
      center: [-4.15, 2.8, -2.2],
      size: [10.7, 5.6, 0.6],
      headLineTrim: true,
      labelZh: '警家连接墙',
      labelEn: 'CT CONNECTOR',
    },
    // Haven A Default Radianite Crate framing Angle 1 Default Crate hold
    {
      id: 'haven-a-def-default-crate',
      kind: 'radianite',
      center: [7.45, 1.25, -5.9],
      size: [1.3, 2.5, 1.3],
      accentHex: '#0D9488',
      headLineTrim: true,
      labelZh: '包点默认箱',
      labelEn: 'DEFAULT CRATE',
    },
    // Elevated 2.65m Heaven Window slab overhanging Angle 2 Under-Heaven Hell crouch pocket
    {
      id: 'haven-a-def-heaven-slab',
      kind: 'platform',
      center: [4.1, 2.53, -6.1],
      size: [4.2, 0.24, 1.7],
      solidCover: true,
      labelZh: '二楼窗台 2.65m',
      labelEn: 'HEAVEN 2.65M',
    },
    {
      id: 'haven-a-def-heaven-rail',
      kind: 'railing',
      center: [4.1, 3.05, -5.28],
      size: [4.2, 0.8, 0.08],
      solidCover: false,
    },
    // Mid Site Baffle separating Hell/Default stage from front A-Long/Sewer retake fan
    {
      id: 'haven-a-def-mid-baffle',
      kind: 'wall',
      center: [3.95, 2.9, -7.2],
      size: [11.1, 5.8, 0.6],
      headLineTrim: true,
    },
    // A-Site Front Retake Archway Walls (opening x in [-1.8, +1.8] at z in [-11.2, -10.4])
    {
      id: 'haven-a-def-arch-left',
      kind: 'wall',
      center: [-5.65, 3.0, -10.8],
      size: [7.7, 6.0, 0.8],
      headLineTrim: true,
    },
    {
      id: 'haven-a-def-arch-right',
      kind: 'wall',
      center: [5.65, 3.0, -10.8],
      size: [7.7, 6.0, 0.8],
      headLineTrim: true,
      labelZh: 'A 点回防掩体',
      labelEn: 'A SITE RETAKE',
    },
    {
      id: 'haven-a-def-arch-lintel',
      kind: 'trim',
      center: [0, 5.2, -10.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Short Sewer tunnel exit framing wall on left (-0.45m sunken zone)
    {
      id: 'haven-a-def-sewer-arch',
      kind: 'wall',
      center: [-7.05, 1.9, -16.4],
      size: [1.2, 4.7, 1.3],
      labelZh: '下水道出口',
      labelEn: 'SHORT SEWER',
    },
    // Ramp Top brick pillar on +0.95m crest (y: 0.95 .. 5.15m)
    {
      id: 'haven-a-def-ramp-pillar',
      kind: 'pillar',
      center: [-0.55, 3.05, -19.2],
      size: [1.2, 4.2, 1.2],
      labelZh: 'A 长斜坡顶',
      labelEn: 'RAMP TOP',
    },
    // Long Cubby alcove crate on +0.95m A-Long deck
    {
      id: 'haven-a-def-cubby-wall',
      kind: 'crate',
      center: [0.0, 2.05, -23.3],
      size: [1.2, 2.2, 1.2],
      accentHex: '#0F766E',
      labelZh: 'A 长凹槽',
      labelEn: 'LONG CUBBY',
    },
    // Sandbags 1.40m head-glitch barrier on +0.95m A-Long deck (y: 0.95 .. 2.35m -> center y = 1.65m)
    {
      id: 'haven-a-def-sandbags',
      kind: 'head_glitch',
      center: [4.65, 1.65, -23.95],
      size: [2.3, 1.4, 0.42],
      accentHex: '#B45309',
      labelZh: '沙袋头皮位 1.4m',
      labelEn: 'SANDBAGS',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'haven-a-def-wp-0',
      nameZh: '警家口清默认箱与二楼桥下',
      nameEn: 'CT Entry -> Default Crate & Hell',
      position: [-2.65, 0, 0.6],
      radius: 1.5,
      guideYawRad: -0.72,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'haven-a-def-wp-1',
      nameZh: '切下水道口与 A 长斜坡顶',
      nameEn: 'Slice Short Sewer & Ramp Top',
      position: [4.65, 0, -8.6],
      radius: 1.4,
      guideYawRad: 0.82,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'haven-a-def-wp-2',
      nameZh: '切角清 A 长凹槽蹲位',
      nameEn: 'Isolate A-Long Cubby',
      position: [2.2, 0, -8.6],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'haven-a-def-wp-3',
      nameZh: '远距离反清沙袋头皮位',
      nameEn: 'Challenge Sandbags Head-Glitch',
      position: [1.5, 0, -8.6],
      radius: 1.3,
      guideYawRad: -0.26,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'haven-a-def-1-default',
      order: 1,
      nameZh: '包点默认箱后反架',
      nameEn: 'Default Crate Post-Plant',
      calloutZh: '默认箱',
      calloutEn: 'Default Crate',
      stance: 'standing',
      waypointIndex: 0,
      position: [6.2, 0, -5.8],
      facingYawRad: facingToward([6.2, 0, -5.8], [-1.45, 0, 0.6]),
      safePos: [-2.65, 0, 0.6],
      peekPos: [-1.45, 0, 0.6],
      tipZh: '出警家连接口第一步先向右小切，排净包点默认绿箱外侧近距离直架。',
      tipEn: 'Micro-slice right out of CT connector to clear the close Default Crate hold first.',
    },
    {
      id: 'haven-a-def-2-hell',
      order: 2,
      nameZh: '二楼桥下蹲姿老六',
      nameEn: 'Under-Heaven Hell Crouch',
      calloutZh: '桥下',
      calloutEn: 'Hell',
      stance: 'crouch',
      waypointIndex: 0,
      position: [3.4, 0, -6.2],
      facingYawRad: facingToward([3.4, 0, -6.2], [0.45, 0, 0.6]),
      safePos: [-1.45, 0, 0.6],
      peekPos: [0.45, 0, 0.6],
      tipZh: '二楼窗台下方的桥下死角高频藏有判官或短枪蹲架（1.08m 头线），压低准星彻底搜净！',
      tipEn: 'Attackers love crouching inside Under-Heaven Hell to ambush CT retakes; drop pitch to 1.08m.',
    },
    {
      id: 'haven-a-def-3-sewer',
      order: 3,
      nameZh: 'A 短下水道出口',
      nameEn: 'Short Sewer Exit',
      calloutZh: '下水道出口',
      calloutEn: 'Short Sewer Exit',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.8, -0.45, -16.2],
      facingYawRad: facingToward([-5.8, -0.45, -16.2], [3.55, 0, -8.6]),
      safePos: [4.65, 0, -8.6],
      peekPos: [3.55, 0, -8.6],
      tipZh: 'A 短下水道口低于包点 -0.45m，贴右墙左切时准星微向下沉锁定出口头线。',
      tipEn: 'Short Sewer Exit sits -0.45m below site level; lower pitch slightly as you slice left.',
    },
    {
      id: 'haven-a-def-4-ramp-top',
      order: 4,
      nameZh: 'A 长斜坡顶高点',
      nameEn: 'A-Long Ramp Top',
      calloutZh: '斜坡顶',
      calloutEn: 'Ramp Top',
      stance: 'standing',
      waypointIndex: 1,
      position: [-1.9, 0.95, -18.8],
      facingYawRad: facingToward([-1.9, 0.95, -18.8], [2.2, 0, -8.6]),
      safePos: [3.2, 0, -8.6],
      peekPos: [2.2, 0, -8.6],
      tipZh: '由 -0.45m 下水道切向 +0.95m 斜坡顶存在 1.40m 垂直落差，必须果断拉高仰角！',
      tipEn: 'Transitioning from -0.45m Sewer up to +0.95m Ramp Top spans 1.40m of elevation; elevate pitch cleanly.',
    },
    {
      id: 'haven-a-def-5-long-cubby',
      order: 5,
      nameZh: 'A 长砖墙凹槽蹲位',
      nameEn: 'A-Long Cubby Crouch',
      calloutZh: 'A 长凹槽',
      calloutEn: 'Long Cubby',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.35, 0.95, -23.0],
      facingYawRad: facingToward([1.35, 0.95, -23.0], [1.5, 0, -8.6]),
      safePos: [2.2, 0, -8.6],
      peekPos: [1.5, 0, -8.6],
      tipZh: 'A 长凹槽同处 +0.95m 坡顶层但为蹲姿（头线 2.03m），微调准星高度切出点射。',
      tipEn: 'Long Cubby sits on the +0.95m deck at crouch height (2.03m head line); adjust pitch subtly.',
    },
    {
      id: 'haven-a-def-6-sandbags',
      order: 6,
      nameZh: 'A 长沙袋远点头皮位',
      nameEn: 'A-Long Sandbags Head-Glitch',
      calloutZh: '沙袋位',
      calloutEn: 'Sandbags',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [4.8, 0.95, -24.8],
      facingYawRad: facingToward([4.8, 0.95, -24.8], [0.55, 0, -8.6]),
      safePos: [1.5, 0, -8.6],
      peekPos: [0.55, 0, -8.6],
      tipZh: '沙袋位于 +0.95m 高处且有 1.40m 掩体护身（头线 2.51m），远距离一发定位要求极高！',
      tipEn: 'Sandbags combines +0.95m elevation with a 1.40m head-glitch at 16m+; aim flush above the sandbag lip.',
    },
  ],
  overPeekProbes: [
    {
      id: 'haven-a-def-op-ct',
      wideFloorPos: [0.45, 0, 0.6],
      unclearedStartIndex: 0,
      descriptionZh: '从警家口直接横拉过猛，同时暴露给包点默认箱与二楼桥下双近点枪线',
      descriptionEn: 'Wide-swinging CT connector exposes you to both Default Crate and Under-Heaven Hell at once',
    },
    {
      id: 'haven-a-def-op-site',
      wideFloorPos: [0.55, 0, -8.6],
      unclearedStartIndex: 2,
      descriptionZh: '冲出包点掩体正中，同时暴露下水道、斜坡顶、A 长凹槽与沙袋 4 条跨高低差枪线',
      descriptionEn: 'Swinging wide past site cover exposes Short Sewer, Ramp Top, Long Cubby, and Sandbags simultaneously',
    },
  ],
};

// ============================================================================
// 6. HAVEN C DEFENSE (`haven-c-defense`, side: 'defense')
//    CT / Garage Retake -> Garage Window (+0.55m), Back Plat (+0.65m), Logs, Center Plat (+0.55m), C-Long Choke, Cubby
// ============================================================================

const HAVEN_C_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -28.5,
  zMax: 5.5,
  ceilingY: 6.5,
};

export const HAVEN_C_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'haven-c-defense',
  mapId: 'haven',
  side: 'defense',
  nameZh: 'C 点警家/车库回防',
  nameEn: 'C Site CT & Garage Retake',
  calloutZh: '车库侧窗/后点高台 → 木头堆 → 中心台子 → C 长大道/深凹槽',
  calloutEn: 'Garage Window / Back Plat -> Logs -> Center Plat -> C-Long / Cubby',
  summaryZh:
    '从警家连接道先向左切开车库侧窗 1.40m 头皮位与 +0.65m 后点高台交叉火力，再由右向左依次反清木头堆、中心台子头皮位、C 长大道口与深处凹槽。',
  summaryEn:
    'Isolate Garage Window head-glitch and +0.65m Back Plat from CT link first, then slice right-to-left across Logs, Center Plat head-glitch, C-Long Choke, and C-Long Cubby.',
  accentHex: '#2DD4BF',
  baseFloorY: 0,
  arenaBounds: HAVEN_C_DEFENSE_BOUNDS,
  playerSpawn: [1.8, 0, 3.8, 0],
  floorZones: [
    {
      id: 'haven-c-def-garage-floor',
      xRange: [-8.2, -5.0],
      zRange: [-6.8, -4.8],
      elevationY: 0.55,
      labelZh: '车库内层 +0.55m',
      labelEn: 'GARAGE +0.55M',
    },
    {
      id: 'haven-c-def-back-plat',
      xRange: [-4.6, -1.8],
      zRange: [-6.9, -5.0],
      elevationY: 0.65,
      labelZh: '后点高台 +0.65m',
      labelEn: 'BACK PLAT +0.65M',
    },
    {
      id: 'haven-c-def-center-plat',
      xRange: [-3.1, -0.4],
      zRange: [-20.2, -17.4],
      elevationY: 0.55,
      labelZh: '中心台子 +0.55m',
      labelEn: 'CENTER PLAT +0.55M',
    },
  ],
  ramps: [],
  boxes: [
    ...createPerimeterWalls('haven-c-def', HAVEN_C_DEFENSE_BOUNDS),
    // Stage 1 CT Retake Wall (left edge at x = -1.2, z in [-2.5, -1.9]; slice right-to-left!)
    {
      id: 'haven-c-def-ct-wall',
      kind: 'wall',
      center: [4.15, 2.8, -2.2],
      size: [10.7, 5.6, 0.6],
      headLineTrim: true,
      labelZh: 'C 警家回防墙',
      labelEn: 'CT RETAKE WALL',
    },
    // Garage Window 1.40m sill on +0.55m Garage floor (y: 0.55 .. 1.95m -> center y = 1.25m)
    {
      id: 'haven-c-def-garage-sill',
      kind: 'head_glitch',
      center: [-6.1, 1.25, -5.05],
      size: [2.0, 1.4, 0.4],
      accentHex: '#0F766E',
      labelZh: '车库侧窗 1.4m',
      labelEn: 'GARAGE WINDOW',
    },
    {
      id: 'haven-c-def-garage-jamb',
      kind: 'wall',
      center: [-7.65, 2.5, -5.8],
      size: [1.1, 5.0, 1.5],
    },
    // Back Plat radianite accent trim crate beside Back Plat defender
    {
      id: 'haven-c-def-backplat-crate',
      kind: 'radianite',
      center: [-2.15, 1.75, -6.3],
      size: [0.95, 2.2, 1.0],
      accentHex: '#0D9488',
      labelZh: '后高台绿箱',
      labelEn: 'BACK PLAT',
    },
    // Mid Site Baffle separating Back-Plat/Garage stage from Front C-Site & C-Long fan
    {
      id: 'haven-c-def-mid-baffle',
      kind: 'wall',
      center: [-3.95, 2.9, -7.2],
      size: [11.1, 5.8, 0.6],
      headLineTrim: true,
    },
    // C-Site Retake Choke Walls (opening x in [-1.8, +1.8] at z in [-11.2, -10.4])
    {
      id: 'haven-c-def-arch-left',
      kind: 'wall',
      center: [-5.65, 2.95, -10.8],
      size: [7.7, 5.9, 0.8],
      headLineTrim: true,
    },
    {
      id: 'haven-c-def-arch-right',
      kind: 'wall',
      center: [5.65, 2.95, -10.8],
      size: [7.7, 5.9, 0.8],
      headLineTrim: true,
      labelZh: 'C 点回防掩体',
      labelEn: 'C SITE RETAKE',
    },
    {
      id: 'haven-c-def-arch-lintel',
      kind: 'trim',
      center: [0, 5.15, -10.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Logs timber stack framing left-side Logs crouch angle
    {
      id: 'haven-c-def-logs-crate',
      kind: 'crate',
      center: [-7.1, 0.9, -16.4],
      size: [1.3, 1.8, 1.4],
      accentHex: '#B45309',
      headLineTrim: true,
      labelZh: '木头堆',
      labelEn: 'LOGS',
    },
    // Center Plat 1.40m radianite parapet on +0.55m Center Plat (y: 0.55 .. 1.95m -> center y = 1.25m)
    {
      id: 'haven-c-def-centerplat-cover',
      kind: 'head_glitch',
      center: [-1.75, 1.25, -18.0],
      size: [2.1, 1.4, 0.45],
      accentHex: '#0D9488',
      labelZh: '中心台子 1.4m',
      labelEn: 'CENTER PLAT',
    },
    // C-Long Choke stone archway frame
    {
      id: 'haven-c-def-clong-frame',
      kind: 'pillar',
      center: [-0.2, 2.4, -23.3],
      size: [1.2, 4.8, 1.3],
      headLineTrim: true,
      labelZh: 'C 长大道口',
      labelEn: 'C-LONG CHOKE',
    },
    // Deep C-Long Cubby framing wall on far right
    {
      id: 'haven-c-def-cubby-frame',
      kind: 'wall',
      center: [6.45, 2.4, -25.0],
      size: [1.5, 4.8, 1.4],
      headLineTrim: true,
      labelZh: 'C 长深凹槽',
      labelEn: 'C-LONG CUBBY',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'haven-c-def-wp-0',
      nameZh: '警家口清车库侧窗与后高台',
      nameEn: 'CT Link -> Garage Window & Back Plat',
      position: [2.65, 0, 0.6],
      radius: 1.5,
      guideYawRad: 0.72,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'haven-c-def-wp-1',
      nameZh: '切木头堆与包点中心台子',
      nameEn: 'Slice Logs & Center Plat',
      position: [4.65, 0, -8.6],
      radius: 1.4,
      guideYawRad: 0.82,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'haven-c-def-wp-2',
      nameZh: '切角对枪 C 长大道口',
      nameEn: 'Isolate C-Long Choke',
      position: [2.2, 0, -8.6],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'haven-c-def-wp-3',
      nameZh: '深拉排净 C 长凹槽',
      nameEn: 'Clear Deep C-Long Cubby',
      position: [1.5, 0, -8.6],
      radius: 1.3,
      guideYawRad: -0.26,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'haven-c-def-1-garage-window',
      order: 1,
      nameZh: '车库侧窗头皮断后位',
      nameEn: 'Garage Window Head-Glitch',
      calloutZh: '车库侧窗',
      calloutEn: 'Garage Window',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [-6.2, 0.55, -5.8],
      facingYawRad: facingToward([-6.2, 0.55, -5.8], [1.45, 0, 0.6]),
      safePos: [2.65, 0, 0.6],
      peekPos: [1.45, 0, 0.6],
      tipZh: '占领车库的进攻方必在 +0.55m 侧窗架头皮位断警家回防（头线 2.11m），先小切排窗沿！',
      tipEn: 'Garage lurkers hold a lethal +0.55m window head-glitch watching CT; isolate the window lip first.',
    },
    {
      id: 'haven-c-def-2-back-plat',
      order: 2,
      nameZh: '后点高台前压位',
      nameEn: 'Back Plat Hold',
      calloutZh: '后点高台',
      calloutEn: 'Back Plat',
      stance: 'standing',
      waypointIndex: 0,
      position: [-3.4, 0.65, -6.2],
      facingYawRad: facingToward([-3.4, 0.65, -6.2], [-0.45, 0, 0.6]),
      safePos: [1.45, 0, 0.6],
      peekPos: [-0.45, 0, 0.6],
      tipZh: '后点高台抬升 +0.65m（头线 2.21m），清完车库窗后保持微仰角继续左切高台。',
      tipEn: 'Back Plat sits +0.65m up (2.21m head line); keep your crosshair slightly elevated as you slice left.',
    },
    {
      id: 'haven-c-def-3-logs',
      order: 3,
      nameZh: '木头堆内侧蹲架',
      nameEn: 'Logs Stack Crouch',
      calloutZh: '木头位',
      calloutEn: 'Logs',
      stance: 'crouch',
      waypointIndex: 1,
      position: [-5.8, 0, -16.2],
      facingYawRad: facingToward([-5.8, 0, -16.2], [3.55, 0, -8.6]),
      safePos: [4.65, 0, -8.6],
      peekPos: [3.55, 0, -8.6],
      tipZh: '木头堆旁是近点残局最常见的蹲藏角落（1.08m 头线），贴右门框先切最左侧地面层。',
      tipEn: 'Logs is the classic C-site close crouch corner; hug the right wall and check 1.08m ground level first.',
    },
    {
      id: 'haven-c-def-4-center-plat',
      order: 4,
      nameZh: '包点中心台子头皮位',
      nameEn: 'Center Plat Head-Glitch',
      calloutZh: '中心台子',
      calloutEn: 'Center Plat',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [-1.9, 0.55, -18.8],
      facingYawRad: facingToward([-1.9, 0.55, -18.8], [2.2, 0, -8.6]),
      safePos: [3.2, 0, -8.6],
      peekPos: [2.2, 0, -8.6],
      tipZh: '中心台子抬高 +0.55m 并带 1.40m 半墙掩护（头线 2.11m），由木头蹲位迅速抬枪超过 1.0m！',
      tipEn: 'Center Plat sits +0.55m up behind a 1.40m half-wall; snap pitch upward over 1.0m from Logs crouch.',
    },
    {
      id: 'haven-c-def-5-clong-choke',
      order: 5,
      nameZh: 'C 长大道口主狙位',
      nameEn: 'C-Long Choke Operator Hold',
      calloutZh: 'C 长大道口',
      calloutEn: 'C-Long Choke',
      stance: 'standing',
      waypointIndex: 2,
      position: [1.35, 0, -23.0],
      facingYawRad: facingToward([1.35, 0, -23.0], [1.5, 0, -8.6]),
      safePos: [2.2, 0, -8.6],
      peekPos: [1.5, 0, -8.6],
      tipZh: '下 C 长包后冥驹必在 C 长大道口死架拆包点，回落地面 1.56m 头线一步急停秒杀！',
      tipEn: 'C-Long post-plant Operators hold straight down C-Long Choke; drop back to 1.56m and counter-strafe.',
    },
    {
      id: 'haven-c-def-6-cubby',
      order: 6,
      nameZh: 'C 长深处凹槽架包位',
      nameEn: 'Deep C-Long Cubby',
      calloutZh: 'C 长凹槽',
      calloutEn: 'Cubby',
      stance: 'standing',
      waypointIndex: 3,
      position: [4.8, 0, -24.8],
      facingYawRad: facingToward([4.8, 0, -24.8], [0.55, 0, -8.6]),
      safePos: [1.5, 0, -8.6],
      peekPos: [0.55, 0, -8.6],
      tipZh: '最后切至掩体中线排清 C 长深凹槽断后枪线，确保安全拆包。',
      tipEn: 'Finish slicing to center to clear the deep C-Long Cubby anchor before sticking the defuse.',
    },
  ],
  overPeekProbes: [
    {
      id: 'haven-c-def-op-ct',
      wideFloorPos: [-0.45, 0, 0.6],
      unclearedStartIndex: 0,
      descriptionZh: '从警家口直接大拉，同时暴露给车库侧窗头皮位与后点高台两条架点枪线',
      descriptionEn: 'Wide-swinging CT entry exposes you to both Garage Window head-glitch and Back Plat simultaneously',
    },
    {
      id: 'haven-c-def-op-site',
      wideFloorPos: [0.55, 0, -8.6],
      unclearedStartIndex: 2,
      descriptionZh: '未切角直接冲出回防掩体中央，同时暴露木头堆、中心台子、C 长大道与深凹槽 4 条枪线',
      descriptionEn: 'Dry-swinging C retake cover center exposes Logs, Center Plat, C-Long Choke, and Cubby at once',
    },
  ],
};

export const ROUTES_PACK_1: readonly PreaimShardRoute[] = [
  ASCENT_A_RETAKE_ROUTE,
  ASCENT_B_RETAKE_ROUTE,
  BIND_A_DEFENSE_ROUTE,
  BIND_B_DEFENSE_ROUTE,
  HAVEN_A_DEFENSE_ROUTE,
  HAVEN_C_DEFENSE_ROUTE,
] as const;

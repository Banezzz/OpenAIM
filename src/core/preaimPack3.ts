import type { AppLanguage } from './types';

export type PreaimPack3MapId = 'fracture' | 'pearl' | 'lotus';

export type PreaimPack3RouteId =
  | 'fracture-a-attack'
  | 'fracture-b-defense'
  | 'pearl-b-attack'
  | 'pearl-a-defense'
  | 'lotus-a-attack'
  | 'lotus-c-defense';

export type PreaimRouteSide = 'attack' | 'defense';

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

export const PREAIM_PACK3_PLAYER_EYE_HEIGHT = 1.58;
export const PREAIM_PACK3_PLAYER_CROUCH_EYE_HEIGHT = 1.08;
export const PREAIM_PACK3_BOT_STANDING_HEAD_OFFSET = 1.56;
export const PREAIM_PACK3_BOT_CROUCH_HEAD_OFFSET = 1.08;
export const PREAIM_PACK3_HEAD_GLITCH_WALL_HEIGHT = 1.4;
export const PREAIM_PACK3_PLAYER_RADIUS = 0.42;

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
  id: PreaimPack3MapId;
  nameZh: string;
  nameEn: string;
  regionZh: string;
  regionEn: string;
  accentHex: string;
  crateHex: string;
  routeIds: readonly PreaimPack3RouteId[];
}

export interface PreaimShardRoute {
  id: PreaimPack3RouteId;
  mapId: PreaimPack3MapId;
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
  /** Initial player spawn [x, y, z, yawRad] where yawRad = 0 faces -Z. */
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

// ============================================================================
// 1. Fracture A Attack (fracture-a-attack)
//    A Main/Hall -> Door -> Ropes -> Drop Ledge -> Sand -> Default Site
// ============================================================================

const FRACTURE_A_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -27.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

const FRACTURE_A_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'fracture-a-attack',
  mapId: 'fracture',
  side: 'attack',
  nameZh: 'A 厅与 A 大清点进包',
  nameEn: 'A Main & Hall Entry',
  calloutZh: 'A 厅 → 液压门 → 绳索二楼 → 掉落高台 → 沙地 → 默认包点',
  calloutEn: 'A Hall -> Door -> Ropes -> Drop Ledge -> Sand -> Default Site',
  summaryZh:
    '从 A 厅起步依次切开大厅拐角与液压门蹲位，登上 +0.45m A 大踏步平台后由右向左逐帧切角清理 2.45m 绳索二楼、2.35m 卫星掉落高台、沙地头皮位与包点默认反应箱。',
  summaryEn:
    'Start in A Hall to slice the close corner and hydraulic Door crouch, climb the +0.45m A Main deck, then slice right-to-left across 2.45m Ropes, 2.35m Drop Ledge, Sand head-glitch, and Default Site.',
  accentHex: '#F97316',
  baseFloorY: 0,
  arenaBounds: FRACTURE_A_ATTACK_BOUNDS,
  playerSpawn: [-0.25, 0, 3.4, 0],
  floorZones: [
    {
      id: 'fracture-a-main-deck',
      xRange: [-9.0, 9.0],
      zRange: [-9.2, -6.8],
      elevationY: 0.45,
      labelZh: 'A 大踏步层 +0.45m',
      labelEn: 'A MAIN DECK +0.45M',
    },
    {
      id: 'fracture-a-drop-ledge-zone',
      xRange: [-4.1, -1.2],
      zRange: [-25.6, -22.8],
      elevationY: 2.35,
      labelZh: '卫星掉落台 2.35m',
      labelEn: 'DROP LEDGE 2.35M',
    },
  ],
  ramps: [
    {
      id: 'fracture-a-hall-up-ramp',
      slopeAxis: 'z',
      xRange: [4.4, 8.8],
      zRange: [-6.8, -4.6],
      yAtMin: 0.45,
      yAtMax: 0,
      labelZh: 'A 厅上坡台阶',
      labelEn: 'A HALL STAIRS',
    },
    {
      id: 'fracture-a-site-down-ramp',
      slopeAxis: 'z',
      xRange: [-3.2, 3.2],
      zRange: [-11.8, -10.2],
      yAtMin: 0,
      yAtMax: 0.45,
      labelZh: 'A 大下包点坡',
      labelEn: 'SITE ENTRY RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('fracture-a', FRACTURE_A_ATTACK_BOUNDS),
    // Left A-Hall blast corner framing A Hall & Hydraulic Door pocket
    {
      id: 'fracture-a-hall-corner-wall',
      kind: 'wall',
      center: [-5.45, 2.6, -2.2],
      size: [8.1, 5.2, 0.7],
      headLineTrim: true,
      labelZh: 'A 厅折角墙',
      labelEn: 'A HALL CORNER',
    },
    // Hydraulic Door frame pillar on far left
    {
      id: 'fracture-a-door-jamb',
      kind: 'pillar',
      center: [-6.2, 2.3, -4.65],
      size: [1.3, 4.6, 1.1],
      accentHex: '#EA580C',
      labelZh: 'A 液压门',
      labelEn: 'HYDRAULIC DOOR',
    },
    // Inner A-Hall partition isolating Site sightlines from early Hall peeks
    {
      id: 'fracture-a-hall-baffle',
      kind: 'wall',
      center: [-2.95, 2.8, -5.8],
      size: [13.1, 5.6, 0.7],
      headLineTrim: true,
    },
    // A-Main Choke Left & Right Blast Walls (opening x in [-1.8, +1.8] at z in [-10.2, -9.4])
    {
      id: 'fracture-a-choke-left',
      kind: 'wall',
      center: [-5.65, 3.0, -9.8],
      size: [7.7, 6.0, 0.8],
      headLineTrim: true,
      labelZh: 'A 大主门框',
      labelEn: 'A MAIN CHOKE',
    },
    {
      id: 'fracture-a-choke-right',
      kind: 'wall',
      center: [5.65, 3.0, -9.8],
      size: [7.7, 6.0, 0.8],
      headLineTrim: true,
    },
    {
      id: 'fracture-a-choke-lintel',
      kind: 'trim',
      center: [0, 5.2, -9.8],
      size: [3.6, 1.2, 0.84],
      solidCover: false,
    },
    // Elevated A-Ropes upper catwalk slab on left (top y = 2.45m)
    {
      id: 'fracture-a-ropes-deck',
      kind: 'platform',
      center: [-6.1, 2.33, -16.0],
      size: [4.6, 0.24, 3.6],
      solidCover: true,
      labelZh: '绳索二楼 2.45m',
      labelEn: 'A ROPES 2.45M',
    },
    {
      id: 'fracture-a-ropes-railing',
      kind: 'railing',
      center: [-6.1, 2.85, -14.26],
      size: [4.5, 0.8, 0.08],
      solidCover: false,
    },
    // Drop Ledge balcony railing
    {
      id: 'fracture-a-drop-railing',
      kind: 'railing',
      center: [-2.65, 2.75, -22.84],
      size: [2.8, 0.8, 0.08],
      solidCover: false,
    },
    // A Sand 1.40m head-glitch parapet
    {
      id: 'fracture-a-sand-parapet',
      kind: 'head_glitch',
      center: [1.15, 0.7, -20.1],
      size: [2.1, 1.4, 0.42],
      accentHex: '#C2410C',
      labelZh: '沙地矮掩体',
      labelEn: 'SAND BUNKER',
    },
    // A Default Radianite Reactor Crate (defender holds outer right shoulder at x = 4.95)
    {
      id: 'fracture-a-default-crate',
      kind: 'radianite',
      center: [3.4, 1.25, -17.9],
      size: [1.5, 2.5, 1.5],
      accentHex: '#EA580C',
      headLineTrim: true,
      labelZh: '默认包点箱',
      labelEn: 'DEFAULT SITE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'fracture-a-wp-0',
      nameZh: 'A 厅切大厅角与液压门',
      nameEn: 'A Hall -> Hall & Door Slice',
      position: [-0.25, 0, 0.8],
      radius: 1.5,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'fracture-a-wp-1',
      nameZh: 'A 大右墙切绳索与掉落台',
      nameEn: 'A Main Right -> Ropes & Drop',
      position: [4.35, 0.45, -7.8],
      radius: 1.4,
      guideYawRad: 0.76,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'fracture-a-wp-2',
      nameZh: '压回地面切沙地头皮位',
      nameEn: 'A Main Mid -> Sand Head-Glitch',
      position: [2.15, 0.45, -7.8],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'fracture-a-wp-3',
      nameZh: '拱门中线清默认反应箱',
      nameEn: 'Choke Center -> Default Site',
      position: [1.25, 0.45, -7.8],
      radius: 1.3,
      guideYawRad: -0.42,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'fracture-a-1-hall',
      order: 1,
      nameZh: 'A 厅近点折角',
      nameEn: 'A Hall Close Corner',
      calloutZh: 'A 厅拐角',
      calloutEn: 'A Hall',
      stance: 'standing',
      waypointIndex: 0,
      position: [-2.6, 0, -4.85],
      facingYawRad: facingToward([-2.6, 0, -4.85], [1.15, 0, 0.8]),
      safePos: [-0.25, 0, 0.8],
      peekPos: [1.15, 0, 0.8],
      tipZh: '进 A 大前先向右横拉排清 A 厅折角前压位，保持水平 1.56m 头线。',
      tipEn: 'Step right in A Hall to clear aggressive defenders tucked inside the close corner.',
    },
    {
      id: 'fracture-a-2-door',
      order: 2,
      nameZh: 'A 液压门开关蹲位',
      nameEn: 'Hydraulic Door Crouch',
      calloutZh: '液压门口',
      calloutEn: 'A Door',
      stance: 'crouch',
      waypointIndex: 0,
      position: [-3.85, 0, -4.6],
      facingYawRad: facingToward([-3.85, 0, -4.6], [3.05, 0, 0.8]),
      safePos: [1.65, 0, 0.8],
      peekPos: [3.05, 0, 0.8],
      tipZh: '液压门侧常见蹲姿阴人架枪（1.08m 头线），继续右切时主动微压准星。',
      tipEn: 'Defenders frequently crouch-hold beside A Hydraulic Door; drop pitch to 1.08m head height.',
    },
    {
      id: 'fracture-a-3-ropes',
      order: 3,
      nameZh: '绳索二楼高窗',
      nameEn: 'A Ropes Upper Catwalk',
      calloutZh: '绳索二楼',
      calloutEn: 'Ropes',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.6, 2.45, -15.4],
      facingYawRad: facingToward([-5.6, 2.45, -15.4], [3.15, 0.45, -7.8]),
      safePos: [4.35, 0.45, -7.8],
      peekPos: [3.15, 0.45, -7.8],
      tipZh: '登上 +0.45m A 大平台贴右墙左切，第一枪大幅抬高预瞄 2.45m 绳索二楼口！',
      tipEn: 'Hug the right A Main jamb and elevate crosshair onto the 2.45m Ropes upper catwalk first.',
    },
    {
      id: 'fracture-a-4-drop',
      order: 4,
      nameZh: '卫星掉落高台边缘',
      nameEn: 'Satellite Drop Ledge',
      calloutZh: '掉落高台',
      calloutEn: 'Drop Ledge',
      stance: 'standing',
      waypointIndex: 1,
      position: [-2.5, 2.35, -23.6],
      facingYawRad: facingToward([-2.5, 2.35, -23.6], [2.15, 0.45, -7.8]),
      safePos: [3.15, 0.45, -7.8],
      peekPos: [2.15, 0.45, -7.8],
      tipZh: '保持高仰角头线向左微切，清理后方 2.35m 卫星掉落台远距离交叉枪线。',
      tipEn: 'Keep elevated pitch and slice another step left to isolate the 2.35m Drop Ledge.',
    },
    {
      id: 'fracture-a-5-sand',
      order: 5,
      nameZh: '沙地矮掩体头皮位',
      nameEn: 'A Sand Head-Glitch',
      calloutZh: '沙地头皮位',
      calloutEn: 'Sand',
      stance: 'head_glitch',
      waypointIndex: 2,
      position: [1.15, 0, -20.8],
      facingYawRad: facingToward([1.15, 0, -20.8], [1.45, 0.45, -7.8]),
      safePos: [2.15, 0.45, -7.8],
      peekPos: [1.45, 0.45, -7.8],
      tipZh: '由掉落高台迅速下压准星，瞄准 1.40m 沙地矮墙上沿露出的头皮像素。',
      tipEn: 'Snap pitch down from Drop Ledge to the 1.40m Sand parapet lip for a crisp head-glitch pick.',
    },
    {
      id: 'fracture-a-6-default',
      order: 6,
      nameZh: '包点默认反应箱侧',
      nameEn: 'Default Site Reactor Crate',
      calloutZh: '默认包点',
      calloutEn: 'Default Site',
      stance: 'standing',
      waypointIndex: 3,
      position: [4.95, 0, -17.6],
      facingYawRad: facingToward([4.95, 0, -17.6], [0.25, 0.45, -7.8]),
      safePos: [1.25, 0.45, -7.8],
      peekPos: [0.25, 0.45, -7.8],
      tipZh: '最后切出 A 大拱门中心，俯视清理 y=0m 默认反应箱外侧直架。',
      tipEn: 'Slice into A Main choke center to clear the defender holding outside Default Site crate.',
    },
  ],
  overPeekProbes: [
    {
      id: 'fracture-a-overpeek-hall',
      wideFloorPos: [3.05, 0, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '在 A 厅未分步切角直接大拉过墙，同时暴露大厅近角与液压门蹲位双枪线',
      descriptionEn:
        'Wide-swinging past the A Hall corner without slicing exposes both A Hall and Hydraulic Door simultaneously',
    },
    {
      id: 'fracture-a-overpeek-choke',
      wideFloorPos: [0.25, 0.45, -7.8],
      unclearedStartIndex: 2,
      descriptionZh: '直接横拉至 A 大主门框中心，同时暴露绳索二楼、掉落高台、沙地与默认包点 4 条枪线',
      descriptionEn:
        'Swinging straight into A Main choke center exposes Ropes, Drop Ledge, Sand, and Default Site all at once',
    },
  ],
};

// ============================================================================
// 2. Fracture B Defense (fracture-b-defense)
//    B Tower/Link retake -> Generator -> Dice -> B-Main Stairs -> Arcade Box -> Canteen -> Underpass
// ============================================================================

const FRACTURE_B_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -27.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

const FRACTURE_B_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'fracture-b-defense',
  mapId: 'fracture',
  side: 'defense',
  nameZh: 'B 二楼与警连回防反清',
  nameEn: 'B Tower & Link Retake',
  calloutZh: '发电机 → 骰子箱 → B 大台阶 → 游戏厅箱 → 食堂 → 地下通道',
  calloutEn: 'Generator -> Dice -> B-Main Stairs -> Arcade Box -> Canteen -> Underpass',
  summaryZh:
    '防守方自 +1.55m B 二楼高台切窗俯清包点发电机与骰子蹲位，再沿二楼斜坡落至警连拱门，依次切开 B 大台阶头皮位、+0.85m 游戏厅大箱、食堂侧口与 -0.90m 地下通道。',
  summaryEn:
    'Start on the +1.55m B Tower deck to clear Generator and Dice from above, descend the Tower ramp to Link arch, and slice B-Main Stairs, +0.85m Arcade Box, Canteen, and -0.90m Underpass.',
  accentHex: '#F97316',
  baseFloorY: 0,
  arenaBounds: FRACTURE_B_DEFENSE_BOUNDS,
  playerSpawn: [-0.25, 1.55, 3.4, 0],
  floorZones: [
    {
      id: 'fracture-b-tower-deck',
      xRange: [-9.2, 9.2],
      zRange: [-3.4, 5.2],
      elevationY: 1.55,
      labelZh: 'B 二楼高台 +1.55m',
      labelEn: 'B TOWER +1.55M',
    },
    {
      id: 'fracture-b-arcade-terrace',
      xRange: [-4.2, -1.2],
      zRange: [-25.2, -22.2],
      elevationY: 0.85,
      labelZh: '游戏厅高台 +0.85m',
      labelEn: 'ARCADE +0.85M',
    },
    {
      id: 'fracture-b-underpass-pit',
      xRange: [3.6, 6.4],
      zRange: [-20.6, -17.2],
      elevationY: -0.9,
      labelZh: '地下通道 -0.90m',
      labelEn: 'UNDERPASS -0.90M',
    },
  ],
  ramps: [
    {
      id: 'fracture-b-tower-down-ramp',
      slopeAxis: 'z',
      xRange: [4.4, 8.8],
      zRange: [-6.6, -3.4],
      yAtMin: 0,
      yAtMax: 1.55,
      labelZh: '二楼下警连斜坡',
      labelEn: 'TOWER LINK RAMP',
    },
    {
      id: 'fracture-b-underpass-stairs',
      slopeAxis: 'z',
      xRange: [3.6, 6.4],
      zRange: [-17.2, -14.8],
      yAtMin: -0.9,
      yAtMax: 0,
      labelZh: '地下通道台阶',
      labelEn: 'UNDERPASS STAIRS',
    },
  ],
  boxes: [
    ...createPerimeterWalls('fracture-b', FRACTURE_B_DEFENSE_BOUNDS),
    // B Tower Window left shutter wall framing downward peek onto Generator & Dice
    {
      id: 'fracture-b-tower-window-wall',
      kind: 'wall',
      center: [-5.45, 3.2, -2.2],
      size: [8.1, 6.4, 0.7],
      headLineTrim: true,
      labelZh: 'B 二楼侧窗',
      labelEn: 'B TOWER WINDOW',
    },
    // Generator Radianite Core beside Angle 1
    {
      id: 'fracture-b-generator-core',
      kind: 'radianite',
      center: [-1.15, 1.35, -4.95],
      size: [1.3, 2.7, 1.2],
      accentHex: '#0EA5E9',
      labelZh: 'B 发电机',
      labelEn: 'GENERATOR',
    },
    // Mid-Site Partition Baffle separating upper Tower window from Link retake arch
    {
      id: 'fracture-b-tower-baffle',
      kind: 'wall',
      center: [-2.95, 3.1, -5.8],
      size: [13.1, 6.2, 0.7],
      headLineTrim: true,
    },
    // Defender Link Retake Arch Walls (opening x in [-1.8, +1.8] at z in [-10.2, -9.4])
    {
      id: 'fracture-b-link-left',
      kind: 'wall',
      center: [-5.65, 2.9, -9.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
      labelZh: 'B 警连回防门',
      labelEn: 'B LINK ARCH',
    },
    {
      id: 'fracture-b-link-right',
      kind: 'wall',
      center: [5.65, 2.9, -9.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
    },
    {
      id: 'fracture-b-link-lintel',
      kind: 'trim',
      center: [0, 5.05, -9.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // B-Main Stairs 1.40m head-glitch parapet on far left
    {
      id: 'fracture-b-stairs-halfwall',
      kind: 'head_glitch',
      center: [-5.55, 0.7, -14.75],
      size: [1.9, 1.4, 0.42],
      accentHex: '#C2410C',
      labelZh: 'B 大台阶矮墙',
      labelEn: 'B MAIN STAIRS',
    },
    // Arcade Terrace Crate beside Angle 4
    {
      id: 'fracture-b-arcade-crate',
      kind: 'crate',
      center: [-3.65, 1.95, -23.8],
      size: [1.1, 2.2, 1.2],
      accentHex: '#EA580C',
      labelZh: '游戏厅大箱',
      labelEn: 'ARCADE BOX',
    },
    // Canteen doorway pillar framing Angle 5
    {
      id: 'fracture-b-canteen-pillar',
      kind: 'pillar',
      center: [2.45, 2.2, -21.2],
      size: [1.1, 4.4, 1.1],
      labelZh: '食堂走廊口',
      labelEn: 'CANTEEN',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'fracture-b-wp-0',
      nameZh: 'B 二楼切窗清发电机与骰子',
      nameEn: 'B Tower -> Generator & Dice',
      position: [-0.25, 1.55, 0.8],
      radius: 1.5,
      guideYawRad: 0.44,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'fracture-b-wp-1',
      nameZh: '落警连右墙切台阶与游戏厅',
      nameEn: 'B Link Right -> Stairs & Arcade',
      position: [4.35, 0, -7.8],
      radius: 1.4,
      guideYawRad: 0.75,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'fracture-b-wp-2',
      nameZh: '切角排查食堂绕后位',
      nameEn: 'B Link Mid -> Canteen Lurk',
      position: [2.15, 0, -7.8],
      radius: 1.2,
      guideYawRad: 0.05,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'fracture-b-wp-3',
      nameZh: '压枪清地下通道下沉口',
      nameEn: 'Link Center -> Underpass Pit',
      position: [1.25, 0, -7.8],
      radius: 1.3,
      guideYawRad: -0.44,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'fracture-b-1-generator',
      order: 1,
      nameZh: '包点发电机后架点',
      nameEn: 'B Generator Post-Plant',
      calloutZh: '发电机',
      calloutEn: 'Generator',
      stance: 'standing',
      waypointIndex: 0,
      position: [-2.6, 0, -4.85],
      facingYawRad: facingToward([-2.6, 0, -4.85], [1.15, 1.55, 0.8]),
      safePos: [-0.25, 1.55, 0.8],
      peekPos: [1.15, 1.55, 0.8],
      tipZh: '你在 +1.55m 二楼高台俯视包点，向右切窗前主动下压准星锁定发电机侧。',
      tipEn: 'Peeking from +1.55m B Tower: pitch downward before slicing right onto Generator.',
    },
    {
      id: 'fracture-b-2-dice',
      order: 2,
      nameZh: '骰子箱侧蹲姿架包',
      nameEn: 'B Dice Crouch Hold',
      calloutZh: '骰子箱',
      calloutEn: 'Dice',
      stance: 'crouch',
      waypointIndex: 0,
      position: [-3.85, 0, -4.6],
      facingYawRad: facingToward([-3.85, 0, -4.6], [3.05, 1.55, 0.8]),
      safePos: [1.65, 1.55, 0.8],
      peekPos: [3.05, 1.55, 0.8],
      tipZh: '下包后进攻方常蹲守骰子死角（1.08m 头线），继续右切并进一步压低俯角。',
      tipEn: 'Post-plant attackers often crouch behind Dice; lower your pitch further as you step right.',
    },
    {
      id: 'fracture-b-3-stairs',
      order: 3,
      nameZh: 'B 大台阶顶头皮位',
      nameEn: 'B-Main Stairs Head-Glitch',
      calloutZh: 'B 大台阶',
      calloutEn: 'B-Main Stairs',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [-5.55, 0, -15.4],
      facingYawRad: facingToward([-5.55, 0, -15.4], [3.15, 0, -7.8]),
      safePos: [4.35, 0, -7.8],
      peekPos: [3.15, 0, -7.8],
      tipZh: '沿斜坡下至警连平地后贴右墙左切，精准点掉 B 大台阶 1.40m 矮墙后的架包枪。',
      tipEn: 'At B Link ground level, micro-slice left onto the 1.40m B-Main Stairs head-glitch.',
    },
    {
      id: 'fracture-b-4-arcade',
      order: 4,
      nameZh: '游戏厅高台大箱侧',
      nameEn: 'Arcade Box Terrace',
      calloutZh: '游戏厅箱',
      calloutEn: 'Arcade Box',
      stance: 'standing',
      waypointIndex: 1,
      position: [-2.45, 0.85, -23.6],
      facingYawRad: facingToward([-2.45, 0.85, -23.6], [2.15, 0, -7.8]),
      safePos: [3.15, 0, -7.8],
      peekPos: [2.15, 0, -7.8],
      tipZh: '游戏厅外侧高于包点 +0.85m，切过台阶后微抬准星封锁游戏厅远端直架。',
      tipEn: 'Arcade terrace sits +0.85m higher than site floor; raise crosshair slightly before slicing.',
    },
    {
      id: 'fracture-b-5-canteen',
      order: 5,
      nameZh: '食堂侧门断后位',
      nameEn: 'Canteen Doorway Lurk',
      calloutZh: '食堂口',
      calloutEn: 'Canteen',
      stance: 'standing',
      waypointIndex: 2,
      position: [1.15, 0, -20.8],
      facingYawRad: facingToward([1.15, 0, -20.8], [1.45, 0, -7.8]),
      safePos: [2.15, 0, -7.8],
      peekPos: [1.45, 0, -7.8],
      tipZh: '回落标准平地头线，排查潜伏在食堂连接口抓回防侧身的断后敌军。',
      tipEn: 'Level crosshair back to y=0m horizon to clear late lurkers holding out of Canteen.',
    },
    {
      id: 'fracture-b-6-underpass',
      order: 6,
      nameZh: '地下通道下沉蹲位',
      nameEn: 'Underpass Sunken Crouch',
      calloutZh: '地下通道',
      calloutEn: 'Underpass',
      stance: 'crouch',
      waypointIndex: 3,
      position: [4.95, -0.9, -18.0],
      facingYawRad: facingToward([4.95, -0.9, -18.0], [0.25, 0, -7.8]),
      safePos: [1.25, 0, -7.8],
      peekPos: [0.25, 0, -7.8],
      tipZh: '地下通道口下沉 -0.90m 且为蹲姿，出中线前务必大幅压低预瞄俯角！',
      tipEn: 'Underpass sits at -0.90m elevation with a crouched lurker; pitch down sharply before swinging.',
    },
  ],
  overPeekProbes: [
    {
      id: 'fracture-b-overpeek-tower',
      wideFloorPos: [3.05, 1.55, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '在 B 二楼窗口直接大拉露全身，同时暴露下方发电机与骰子箱双交叉架包点',
      descriptionEn:
        'Swinging wide across B Tower window exposes you to both Generator and Dice post-plant holds at once',
    },
    {
      id: 'fracture-b-overpeek-link',
      wideFloorPos: [0.25, 0, -7.8],
      unclearedStartIndex: 2,
      descriptionZh: '从警连回防门直接冲出正中，同时暴露 B 大台阶、游戏厅、食堂与地下通道 4 条枪线',
      descriptionEn:
        'Wide-swinging B Link center exposes B-Main Stairs, Arcade Box, Canteen, and Underpass simultaneously',
    },
  ],
};

// ============================================================================
// 3. Pearl B Attack (pearl-b-attack)
//    B Long -> Pillar -> Screen -> Link -> Hall -> Tower Rafters
// ============================================================================

const PEARL_B_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -27.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

const PEARL_B_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'pearl-b-attack',
  mapId: 'pearl',
  side: 'attack',
  nameZh: 'B 长大道与斜坡进点',
  nameEn: 'B Long & Ramp Execute',
  calloutZh: 'B 长拐角 → 巨柱位 → 屏风墙 → 中路连接 → 后点长廊 → 二楼高塔',
  calloutEn: 'B Long -> Pillar -> Screen -> Link -> Hall -> Tower Rafters',
  summaryZh:
    '在 +0.85m B 长上层长廊向左切开外拐角与标志性 B 巨柱头皮位，沿 B 长斜坡推进至坡底拱门后，由左向右依次隔离屏风墙蹲位、中路连接门、后点长廊头皮位与 2.55m 二楼高塔。',
  summaryEn:
    'On the +0.85m B Long promenade, slice left to clear B Long corner and the iconic Pillar head-glitch, descend B Ramp, then slice left-to-right across Screen, Link, Hall, and 2.55m Tower Rafters.',
  accentHex: '#06B6D4',
  baseFloorY: 0,
  arenaBounds: PEARL_B_ATTACK_BOUNDS,
  playerSpawn: [0.25, 0.85, 3.4, 0],
  floorZones: [
    {
      id: 'pearl-b-long-promenade',
      xRange: [-9.2, 9.2],
      zRange: [-3.6, 5.2],
      elevationY: 0.85,
      labelZh: 'B 长上层大道 +0.85m',
      labelEn: 'B LONG +0.85M',
    },
  ],
  ramps: [
    {
      id: 'pearl-b-long-down-ramp',
      slopeAxis: 'z',
      xRange: [-8.8, -4.4],
      zRange: [-6.6, -3.6],
      yAtMin: 0,
      yAtMax: 0.85,
      labelZh: 'B 长斜坡',
      labelEn: 'B LONG RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('pearl-b', PEARL_B_ATTACK_BOUNDS),
    // Right B-Long promenade bend wall framing B Long Corner & Pillar
    {
      id: 'pearl-b-long-bend-wall',
      kind: 'wall',
      center: [5.45, 3.0, -2.2],
      size: [8.1, 6.0, 0.7],
      headLineTrim: true,
      labelZh: 'B 长弧形墙',
      labelEn: 'B LONG BEND',
    },
    // Iconic B-Long Pillar Plinth 1.40m head-glitch (base at +0.85m -> top at +2.25m)
    {
      id: 'pearl-b-pillar-plinth',
      kind: 'head_glitch',
      center: [3.85, 1.55, -4.0],
      size: [1.35, 1.4, 0.38],
      accentHex: '#0E7490',
      labelZh: 'B 长巨柱掩体',
      labelEn: 'B PILLAR',
    },
    // Upper-to-Lower B Ramp partition baffle
    {
      id: 'pearl-b-ramp-baffle',
      kind: 'wall',
      center: [2.95, 3.0, -5.8],
      size: [13.1, 6.0, 0.7],
      headLineTrim: true,
    },
    // B Ramp Foot Choke Arch Walls (opening x in [-1.8, +1.8] at z in [-10.2, -9.4])
    {
      id: 'pearl-b-choke-left',
      kind: 'wall',
      center: [-5.65, 2.9, -9.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
      labelZh: 'B 坡底出口',
      labelEn: 'B RAMP EXIT',
    },
    {
      id: 'pearl-b-choke-right',
      kind: 'wall',
      center: [5.65, 2.9, -9.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
    },
    {
      id: 'pearl-b-choke-lintel',
      kind: 'trim',
      center: [0, 5.05, -9.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // B Site Screen partition monolith on right site (defender crouches off inner left edge at x = 5.55)
    {
      id: 'pearl-b-screen-wall',
      kind: 'wall',
      center: [7.2, 1.9, -15.6],
      size: [1.8, 3.8, 0.55],
      accentHex: '#0891B2',
      headLineTrim: true,
      labelZh: '包点屏风墙',
      labelEn: 'B SCREEN',
    },
    // B Link Connector doorframe pillar
    {
      id: 'pearl-b-link-frame',
      kind: 'pillar',
      center: [3.8, 2.3, -23.2],
      size: [1.1, 4.6, 1.1],
      labelZh: '中路连接口',
      labelEn: 'B LINK',
    },
    // B Hall 1.40m bunker head-glitch cover
    {
      id: 'pearl-b-hall-bunker',
      kind: 'head_glitch',
      center: [-1.15, 0.7, -20.1],
      size: [2.1, 1.4, 0.42],
      accentHex: '#0E7490',
      labelZh: '长廊头皮掩体',
      labelEn: 'B HALL BUNKER',
    },
    // Elevated B Tower Rafters deck (top y = 2.55m)
    {
      id: 'pearl-b-tower-deck',
      kind: 'platform',
      center: [-5.6, 2.43, -18.5],
      size: [5.0, 0.24, 3.8],
      solidCover: true,
      labelZh: '二楼高塔 2.55m',
      labelEn: 'B TOWER 2.55M',
    },
    {
      id: 'pearl-b-tower-railing',
      kind: 'railing',
      center: [-5.6, 2.95, -16.65],
      size: [4.9, 0.8, 0.08],
      solidCover: false,
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'pearl-b-wp-0',
      nameZh: 'B 长上层切拐角与巨柱',
      nameEn: 'B Long -> Bend & Pillar Slice',
      position: [0.25, 0.85, 0.8],
      radius: 1.5,
      guideYawRad: -0.42,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'pearl-b-wp-1',
      nameZh: 'B 坡底贴左墙切屏风与连接',
      nameEn: 'Ramp Foot -> Screen & Link',
      position: [-4.35, 0, -7.8],
      radius: 1.4,
      guideYawRad: -0.76,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'pearl-b-wp-2',
      nameZh: '微切对枪后点长廊头皮位',
      nameEn: 'Ramp Mid -> B Hall Head-Glitch',
      position: [-2.15, 0, -7.8],
      radius: 1.2,
      guideYawRad: -0.06,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'pearl-b-wp-3',
      nameZh: '抬枪架二楼高塔横梁',
      nameEn: 'Ramp Center -> Tower Rafters',
      position: [-1.25, 0, -7.8],
      radius: 1.3,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'pearl-b-1-long',
      order: 1,
      nameZh: 'B 长弧形近角',
      nameEn: 'B Long Close Bend',
      calloutZh: 'B 长拐角',
      calloutEn: 'B Long',
      stance: 'standing',
      waypointIndex: 0,
      position: [2.6, 0.85, -4.85],
      facingYawRad: facingToward([2.6, 0.85, -4.85], [-1.15, 0.85, 0.8]),
      safePos: [0.25, 0.85, 0.8],
      peekPos: [-1.15, 0.85, 0.8],
      tipZh: 'B 长同处 +0.85m 平面，向左小步横拉先清右侧弧形墙后前顶步枪。',
      tipEn: 'Slice left along the +0.85m B Long promenade to clear aggressive defenders on the bend.',
    },
    {
      id: 'pearl-b-2-pillar',
      order: 2,
      nameZh: 'B 长巨柱头皮位',
      nameEn: 'B Pillar Head-Glitch',
      calloutZh: 'B 长巨柱',
      calloutEn: 'Pillar',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [3.85, 0.85, -4.6],
      facingYawRad: facingToward([3.85, 0.85, -4.6], [-3.05, 0.85, 0.8]),
      safePos: [-1.65, 0.85, 0.8],
      peekPos: [-3.05, 0.85, 0.8],
      tipZh: '深海明珠冥驹经典巨柱位！仅露 1.40m 基座上方头顶，严禁干拉过大。',
      tipEn: 'Signature Pearl B Pillar hold! Only the head shows above the 1.40m plinth; micro-slice tight.',
    },
    {
      id: 'pearl-b-3-screen',
      order: 3,
      nameZh: '包点屏风墙侧蹲位',
      nameEn: 'B Screen Edge Crouch',
      calloutZh: '屏风墙侧',
      calloutEn: 'Screen',
      stance: 'crouch',
      waypointIndex: 1,
      position: [5.55, 0, -15.4],
      facingYawRad: facingToward([5.55, 0, -15.4], [-3.15, 0, -7.8]),
      safePos: [-4.35, 0, -7.8],
      peekPos: [-3.15, 0, -7.8],
      tipZh: '下至坡底贴左墙向右微切，屏风墙边常有蹲姿交叉架枪（1.08m 头线）。',
      tipEn: 'At the foot of B Ramp, hug left cover and slice right onto the crouched Screen hold.',
    },
    {
      id: 'pearl-b-4-link',
      order: 4,
      nameZh: '中路连接门直架',
      nameEn: 'B Link Doorway',
      calloutZh: '中路连接',
      calloutEn: 'Link',
      stance: 'standing',
      waypointIndex: 1,
      position: [2.45, 0, -23.6],
      facingYawRad: facingToward([2.45, 0, -23.6], [-2.15, 0, -7.8]),
      safePos: [-3.15, 0, -7.8],
      peekPos: [-2.15, 0, -7.8],
      tipZh: '抬回标准站姿 1.56m 头线继续右切，封锁中路连接门补防枪线。',
      tipEn: 'Return pitch to standing 1.56m horizon and slice right to isolate B Link doorway.',
    },
    {
      id: 'pearl-b-5-hall',
      order: 5,
      nameZh: '后点长廊头皮位',
      nameEn: 'B Hall Bunker Head-Glitch',
      calloutZh: '后点长廊',
      calloutEn: 'Hall',
      stance: 'head_glitch',
      waypointIndex: 2,
      position: [-1.15, 0, -20.8],
      facingYawRad: facingToward([-1.15, 0, -20.8], [-1.45, 0, -7.8]),
      safePos: [-2.15, 0, -7.8],
      peekPos: [-1.45, 0, -7.8],
      tipZh: '后点长廊深处为极难处理的远端头皮位，预瞄紧贴 1.40m 掩体上沿点射。',
      tipEn: 'B Hall is a long-range 1.40m head-glitch; anchor crosshair right on the top bunker trim.',
    },
    {
      id: 'pearl-b-6-tower',
      order: 6,
      nameZh: '二楼高塔横梁',
      nameEn: 'B Tower Heaven Rafters',
      calloutZh: '二楼高塔',
      calloutEn: 'Tower Rafters',
      stance: 'standing',
      waypointIndex: 3,
      position: [-4.95, 2.55, -17.8],
      facingYawRad: facingToward([-4.95, 2.55, -17.8], [-0.25, 0, -7.8]),
      safePos: [-1.25, 0, -7.8],
      peekPos: [-0.25, 0, -7.8],
      tipZh: '最后大幅抬高准星至 y=2.55m 二楼高塔护栏上方，清理高台主狙位！',
      tipEn: 'Snap pitch upward onto the 2.55m B Tower Rafters balcony before stepping out to center.',
    },
  ],
  overPeekProbes: [
    {
      id: 'pearl-b-overpeek-long',
      wideFloorPos: [-3.05, 0.85, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '在 B 长上层直接横向大拉，同时暴露弧形近角与巨柱头皮位两条致命枪线',
      descriptionEn:
        'Wide-swinging across upper B Long exposes you to both B Long Bend and Pillar head-glitch at once',
    },
    {
      id: 'pearl-b-overpeek-ramp',
      wideFloorPos: [-0.25, 0, -7.8],
      unclearedStartIndex: 2,
      descriptionZh: '冲下 B 斜坡直接拉至出口中央，同时暴露屏风墙、连接门、后点长廊与二楼高塔 4 条枪线',
      descriptionEn:
        'Swinging straight out of B Ramp foot exposes Screen, Link, Hall, and Tower Rafters simultaneously',
    },
  ],
};

// ============================================================================
// 4. Pearl A Defense (pearl-a-defense)
//    A Flowers/Secret retake -> Dugout -> Back Site -> Art Connector -> A-Main Choke -> Front Box -> Pillar
// ============================================================================

const PEARL_A_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -27.5,
  zMax: 5.5,
  ceilingY: 6.6,
};

const PEARL_A_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'pearl-a-defense',
  mapId: 'pearl',
  side: 'defense',
  nameZh: 'A 花园与密道回防清点',
  nameEn: 'A Flowers & Secret Retake',
  calloutZh: '下沉深坑 → 包点后侧 → 艺术廊 → A 大主口 → 前点绿箱 → 中心石柱',
  calloutEn: 'Dugout -> Back Site -> Art Connector -> A-Main Choke -> Front Box -> Pillar',
  summaryZh:
    '防守方从花园口先行向右切角排查 -0.75m 下沉深坑头皮位与后点凹槽蹲位，随后转入密道拱门由右向左逐帧反清 +0.60m 艺术廊口、A 大主拱门、前点绿箱与包点中心石柱。',
  summaryEn:
    'Retake from A Flowers by slicing the -0.75m sunken Dugout head-glitch and Back Site crouch, then swing through Secret arch right-to-left across +0.60m Art Connector, A-Main Choke, Front Box, and Pillar.',
  accentHex: '#06B6D4',
  baseFloorY: 0,
  arenaBounds: PEARL_A_DEFENSE_BOUNDS,
  playerSpawn: [-0.25, 0, 3.4, 0],
  floorZones: [
    {
      id: 'pearl-a-dugout-pit',
      xRange: [-3.25, -1.75],
      zRange: [-5.3, -3.7],
      elevationY: -0.75,
      labelZh: '下沉深坑 -0.75m',
      labelEn: 'DUGOUT -0.75M',
    },
    {
      id: 'pearl-a-art-landing',
      xRange: [-7.4, -4.6],
      zRange: [-16.8, -14.2],
      elevationY: 0.6,
      labelZh: '艺术廊台阶 +0.60m',
      labelEn: 'ART +0.60M',
    },
  ],
  ramps: [
    {
      id: 'pearl-a-dugout-steps',
      slopeAxis: 'z',
      xRange: [-3.25, -1.75],
      zRange: [-3.7, -2.85],
      yAtMin: -0.75,
      yAtMax: 0,
      labelZh: '深坑短阶',
      labelEn: 'DUGOUT STEPS',
    },
  ],
  boxes: [
    ...createPerimeterWalls('pearl-a', PEARL_A_DEFENSE_BOUNDS),
    // Flowers exit left corner wall framing Dugout & Back Site
    {
      id: 'pearl-a-flowers-wall',
      kind: 'wall',
      center: [-5.45, 2.6, -2.2],
      size: [8.1, 5.2, 0.7],
      headLineTrim: true,
      labelZh: '花园出口墙',
      labelEn: 'A FLOWERS',
    },
    // Dugout 1.40m sunken parapet (base at -0.75m -> top at +0.65m)
    {
      id: 'pearl-a-dugout-lip',
      kind: 'head_glitch',
      center: [-2.55, -0.05, -4.25],
      size: [1.3, 1.4, 0.34],
      accentHex: '#0E7490',
      labelZh: '深坑矮墙',
      labelEn: 'DUGOUT LIP',
    },
    // Flowers-to-Secret connector baffle isolating main site angles
    {
      id: 'pearl-a-secret-baffle',
      kind: 'wall',
      center: [-2.95, 2.7, -5.8],
      size: [13.1, 5.4, 0.7],
      headLineTrim: true,
    },
    // Secret Retake Arch Walls (opening x in [-1.8, +1.8] at z in [-10.2, -9.4])
    {
      id: 'pearl-a-secret-left',
      kind: 'wall',
      center: [-5.65, 2.8, -9.8],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
      labelZh: '密道回防口',
      labelEn: 'A SECRET ARCH',
    },
    {
      id: 'pearl-a-secret-right',
      kind: 'wall',
      center: [5.65, 2.8, -9.8],
      size: [7.7, 5.6, 0.8],
      headLineTrim: true,
    },
    {
      id: 'pearl-a-secret-lintel',
      kind: 'trim',
      center: [0, 4.95, -9.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Art Connector archway pillar on left
    {
      id: 'pearl-a-art-pillar',
      kind: 'pillar',
      center: [-6.9, 2.5, -15.4],
      size: [1.1, 5.0, 1.2],
      labelZh: '艺术廊口',
      labelEn: 'ART CONNECTOR',
    },
    // Front Site Radianite Box (attacker crouches beside left edge at x = 1.15)
    {
      id: 'pearl-a-front-box',
      kind: 'radianite',
      center: [2.5, 1.2, -21.0],
      size: [1.3, 2.4, 1.3],
      accentHex: '#06B6D4',
      headLineTrim: true,
      labelZh: '前点绿箱',
      labelEn: 'FRONT BOX',
    },
    // Central A-Site Gazebo Pillar (attacker holds right edge at x = 4.95)
    {
      id: 'pearl-a-gazebo-pillar',
      kind: 'pillar',
      center: [3.5, 2.3, -17.9],
      size: [1.3, 4.6, 1.3],
      headLineTrim: true,
      labelZh: '包点中心柱',
      labelEn: 'SITE PILLAR',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'pearl-a-wp-0',
      nameZh: '花园口切深坑与后点凹槽',
      nameEn: 'Flowers -> Dugout & Back Site',
      position: [-0.25, 0, 0.8],
      radius: 1.5,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'pearl-a-wp-1',
      nameZh: '密道右墙切艺术廊与 A 大',
      nameEn: 'Secret Right -> Art & A-Main',
      position: [4.35, 0, -7.8],
      radius: 1.4,
      guideYawRad: 0.75,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'pearl-a-wp-2',
      nameZh: '压低准星切前点绿箱蹲位',
      nameEn: 'Secret Mid -> Front Box Crouch',
      position: [2.15, 0, -7.8],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'pearl-a-wp-3',
      nameZh: '横拉清包点中心石柱',
      nameEn: 'Secret Center -> Site Pillar',
      position: [1.25, 0, -7.8],
      radius: 1.3,
      guideYawRad: -0.42,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'pearl-a-1-dugout',
      order: 1,
      nameZh: '下沉深坑头皮位',
      nameEn: 'Sunken Dugout Head-Glitch',
      calloutZh: '下沉深坑',
      calloutEn: 'Dugout',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [-2.55, -0.75, -4.85],
      facingYawRad: facingToward([-2.55, -0.75, -4.85], [1.15, 0, 0.8]),
      safePos: [-0.25, 0, 0.8],
      peekPos: [1.15, 0, 0.8],
      tipZh: '深坑下沉 -0.75m 且仅露矮墙上方头皮（y=+0.81m），出花园前务必压低预瞄！',
      tipEn: 'Dugout sits -0.75m below floor behind low cover; pitch down to y=0.81m before slicing right.',
    },
    {
      id: 'pearl-a-2-back-site',
      order: 2,
      nameZh: '包点后侧凹槽蹲位',
      nameEn: 'Back Site Pocket Crouch',
      calloutZh: '包点后侧',
      calloutEn: 'Back Site',
      stance: 'crouch',
      waypointIndex: 0,
      position: [-3.85, 0, -4.6],
      facingYawRad: facingToward([-3.85, 0, -4.6], [3.05, 0, 0.8]),
      safePos: [1.65, 0, 0.8],
      peekPos: [3.05, 0, 0.8],
      tipZh: '清完深坑继续右切，微抬准星至平地 1.08m 蹲姿头线清理后点死角。',
      tipEn: 'Step right again and adjust pitch to ground 1.08m crouch height for Back Site pocket.',
    },
    {
      id: 'pearl-a-3-art',
      order: 3,
      nameZh: '艺术廊连接台阶',
      nameEn: 'Art Connector Step',
      calloutZh: '艺术廊口',
      calloutEn: 'Art Connector',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.55, 0.6, -15.4],
      facingYawRad: facingToward([-5.55, 0.6, -15.4], [3.15, 0, -7.8]),
      safePos: [4.35, 0, -7.8],
      peekPos: [3.15, 0, -7.8],
      tipZh: '转入密道贴右墙左切，艺术廊口高出地面 +0.60m，第一枪需略微上抬！',
      tipEn: 'Hug Secret right wall and elevate pitch slightly for the +0.60m Art Connector step.',
    },
    {
      id: 'pearl-a-4-a-main',
      order: 4,
      nameZh: 'A 大主拱门远架',
      nameEn: 'A-Main Choke Hold',
      calloutZh: 'A 大主口',
      calloutEn: 'A-Main Choke',
      stance: 'standing',
      waypointIndex: 1,
      position: [-2.45, 0, -23.6],
      facingYawRad: facingToward([-2.45, 0, -23.6], [2.15, 0, -7.8]),
      safePos: [3.15, 0, -7.8],
      peekPos: [2.15, 0, -7.8],
      tipZh: '下包后冥驹/步枪最爱退守 A 大主拱门直架密道，切出前准星必须锁死远端门心。',
      tipEn: 'Post-plant rifles routinely anchor deep A-Main Choke; pre-aim dead-center at ground horizon.',
    },
    {
      id: 'pearl-a-5-front-box',
      order: 5,
      nameZh: '包点前侧绿箱蹲位',
      nameEn: 'Front Radianite Box Crouch',
      calloutZh: '前点绿箱',
      calloutEn: 'Front Box',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.15, 0, -20.8],
      facingYawRad: facingToward([1.15, 0, -20.8], [1.45, 0, -7.8]),
      safePos: [2.15, 0, -7.8],
      peekPos: [1.45, 0, -7.8],
      tipZh: '前点绿箱侧常有半血残局蹲架，向左微切时压低至 1.08m 蹲姿头线。',
      tipEn: 'Drop crosshair to 1.08m crouch level as you slice left onto the Front Box shoulder.',
    },
    {
      id: 'pearl-a-6-pillar',
      order: 6,
      nameZh: '包点中心石柱绕点位',
      nameEn: 'Central Gazebo Pillar',
      calloutZh: '中心石柱',
      calloutEn: 'Pillar',
      stance: 'standing',
      waypointIndex: 3,
      position: [4.95, 0, -17.6],
      facingYawRad: facingToward([4.95, 0, -17.6], [0.25, 0, -7.8]),
      safePos: [1.25, 0, -7.8],
      peekPos: [0.25, 0, -7.8],
      tipZh: '最后回抬站姿头线切出密道中线，抓死贴中心石柱绕圈拖时间的残局敌方。',
      tipEn: 'Return to 1.56m standing head level and clear post-plant players wrapping Central Pillar.',
    },
  ],
  overPeekProbes: [
    {
      id: 'pearl-a-overpeek-flowers',
      wideFloorPos: [3.05, 0, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '从花园口直接横拉一步到位，同时暴露下沉深坑头皮位与包点后侧蹲位',
      descriptionEn:
        'Wide-swinging out of A Flowers exposes both the sunken Dugout head-glitch and Back Site pocket at once',
    },
    {
      id: 'pearl-a-overpeek-secret',
      wideFloorPos: [0.25, 0, -7.8],
      unclearedStartIndex: 2,
      descriptionZh: '未逐帧切角直接冲出密道回防口中央，同时暴露艺术廊、A 大、前点绿箱与中心柱 4 条枪线',
      descriptionEn:
        'Swinging straight into A Secret center exposes Art Connector, A-Main Choke, Front Box, and Pillar simultaneously',
    },
  ],
};

// ============================================================================
// 5. Lotus A Attack (lotus-a-attack)
//    A Root -> Rubble -> Tree Door -> Stairs -> Top Site -> Drop Hut
// ============================================================================

const LOTUS_A_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -27.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

const LOTUS_A_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'lotus-a-attack',
  mapId: 'lotus',
  side: 'attack',
  nameZh: 'A 树根碎石与多层进点',
  nameEn: 'A Root, Rubble & Site Execute',
  calloutZh: 'A 厅树根 → 碎石堆 → 旋转树门 → 包点石阶 → 二层高台 → 后点小屋',
  calloutEn: 'A Root -> Rubble -> Tree Door -> Stairs -> Top Site -> Drop Hut',
  summaryZh:
    '开局先向左切开 A 厅树根前压位与 A 大碎石堆头皮位，推进至主石门拱口后由左向右逐级抬枪，依次清理旋转树门、+0.80m 包点石阶、+1.35m 二层平台与 +2.35m 后点小屋高窗！',
  summaryEn:
    'Slice left in A Lobby to win the A Root and Rubble head-glitch duels, advance to A Main stone arch, then slice left-to-right climbing across Tree Door, +0.80m Stairs, +1.35m Top Site, and +2.35m Drop Hut.',
  accentHex: '#F43F5E',
  baseFloorY: 0,
  arenaBounds: LOTUS_A_ATTACK_BOUNDS,
  playerSpawn: [0.25, 0, 3.4, 0],
  floorZones: [
    {
      id: 'lotus-a-stairs-landing',
      xRange: [1.3, 4.1],
      zRange: [-25.0, -22.2],
      elevationY: 0.8,
      labelZh: '包点石阶层 +0.80m',
      labelEn: 'A STAIRS +0.80M',
    },
    {
      id: 'lotus-a-top-site-plateau',
      xRange: [-2.8, 0.3],
      zRange: [-22.6, -19.6],
      elevationY: 1.35,
      labelZh: '包点二层台 +1.35m',
      labelEn: 'TOP SITE +1.35M',
    },
  ],
  ramps: [
    {
      id: 'lotus-a-stairs-ramp',
      slopeAxis: 'z',
      xRange: [1.3, 4.1],
      zRange: [-22.2, -19.8],
      yAtMin: 0.8,
      yAtMax: 0,
      labelZh: 'A 包点石阶坡',
      labelEn: 'A STAIRS RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('lotus-a', LOTUS_A_ATTACK_BOUNDS),
    // Right A-Root ancient stone wall framing A Root & Rubble contest
    {
      id: 'lotus-a-root-wall',
      kind: 'wall',
      center: [5.45, 2.7, -2.2],
      size: [8.1, 5.4, 0.7],
      headLineTrim: true,
      labelZh: 'A 厅树根墙',
      labelEn: 'A ROOT WALL',
    },
    // Iconic A-Rubble 1.40m broken stone head-glitch slab
    {
      id: 'lotus-a-rubble-slab',
      kind: 'head_glitch',
      center: [3.85, 0.7, -4.0],
      size: [1.35, 1.4, 0.38],
      accentHex: '#BE185D',
      labelZh: '碎石堆掩体',
      labelEn: 'A RUBBLE',
    },
    // Mid A-Main monolith baffle isolating Site angles during Root/Rubble duel
    {
      id: 'lotus-a-main-baffle',
      kind: 'wall',
      center: [2.95, 2.8, -5.8],
      size: [13.1, 5.6, 0.7],
      headLineTrim: true,
    },
    // A Main Stone Arch Choke Walls (opening x in [-1.8, +1.8] at z in [-10.2, -9.4])
    {
      id: 'lotus-a-choke-left',
      kind: 'wall',
      center: [-5.65, 2.9, -9.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
      labelZh: 'A 大石门框',
      labelEn: 'A MAIN ARCH',
    },
    {
      id: 'lotus-a-choke-right',
      kind: 'wall',
      center: [5.65, 2.9, -9.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
    },
    {
      id: 'lotus-a-choke-lintel',
      kind: 'trim',
      center: [0, 5.05, -9.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Rotating Stone Tree Door frame on outer right flank
    {
      id: 'lotus-a-tree-door-jamb',
      kind: 'pillar',
      center: [7.1, 2.4, -15.5],
      size: [1.3, 4.8, 1.3],
      accentHex: '#E11D48',
      labelZh: '旋转树门',
      labelEn: 'TREE DOOR',
    },
    // Top Site Radianite Pillar behind Angle 5
    {
      id: 'lotus-a-top-site-crate',
      kind: 'radianite',
      center: [-2.15, 2.45, -21.4],
      size: [1.1, 2.2, 1.1],
      accentHex: '#F43F5E',
      labelZh: '二层绿箱',
      labelEn: 'TOP SITE BOX',
    },
    // Elevated A Drop Hut platform overhang on left-back (top y = 2.35m)
    {
      id: 'lotus-a-drop-hut-deck',
      kind: 'platform',
      center: [-5.6, 2.23, -18.5],
      size: [4.8, 0.24, 3.8],
      solidCover: true,
      labelZh: '后点小屋 2.35m',
      labelEn: 'DROP HUT 2.35M',
    },
    {
      id: 'lotus-a-drop-hut-sill',
      kind: 'railing',
      center: [-5.6, 2.75, -16.65],
      size: [4.7, 0.8, 0.08],
      solidCover: false,
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'lotus-a-wp-0',
      nameZh: 'A 厅抢点切树根与碎石堆',
      nameEn: 'A Lobby -> Root & Rubble',
      position: [0.25, 0, 0.8],
      radius: 1.5,
      guideYawRad: -0.42,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'lotus-a-wp-1',
      nameZh: '石门左贴墙切树门与石阶',
      nameEn: 'Arch Left -> Tree Door & Stairs',
      position: [-4.35, 0, -7.8],
      radius: 1.4,
      guideYawRad: -0.76,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'lotus-a-wp-2',
      nameZh: '抬枪切包点二层高台',
      nameEn: 'Arch Mid -> Top Site Plateau',
      position: [-2.15, 0, -7.8],
      radius: 1.2,
      guideYawRad: -0.06,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'lotus-a-wp-3',
      nameZh: '高仰角清后点小屋出口',
      nameEn: 'Arch Center -> Drop Hut',
      position: [-1.25, 0, -7.8],
      radius: 1.3,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'lotus-a-1-root',
      order: 1,
      nameZh: 'A 厅树根前压位',
      nameEn: 'A Root Contest Corner',
      calloutZh: 'A 厅树根',
      calloutEn: 'A Root',
      stance: 'standing',
      waypointIndex: 0,
      position: [2.6, 0, -4.85],
      facingYawRad: facingToward([2.6, 0, -4.85], [-1.15, 0, 0.8]),
      safePos: [0.25, 0, 0.8],
      peekPos: [-1.15, 0, 0.8],
      tipZh: '莲华古城开局必争之地：向左小步急停先排树根拐角前顶防守方。',
      tipEn: 'Lotus A opening contest: counter-strafe left to clear early pushes tucked behind A Root.',
    },
    {
      id: 'lotus-a-2-rubble',
      order: 2,
      nameZh: 'A 大碎石堆头皮位',
      nameEn: 'A Rubble Head-Glitch',
      calloutZh: '碎石堆',
      calloutEn: 'Rubble',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [3.85, 0, -4.6],
      facingYawRad: facingToward([3.85, 0, -4.6], [-3.05, 0, 0.8]),
      safePos: [-1.65, 0, 0.8],
      peekPos: [-3.05, 0, 0.8],
      tipZh: '碎石堆 1.40m 石块后仅露头顶，预瞄紧贴石沿上方切出完成一发爆头。',
      tipEn: 'Rubble exposes only the crown above 1.40m stone cover; lock crosshair on the top edge.',
    },
    {
      id: 'lotus-a-3-tree-door',
      order: 3,
      nameZh: '旋转树门口架枪',
      nameEn: 'Rotating Tree Door Exit',
      calloutZh: '旋转树门',
      calloutEn: 'Tree Door',
      stance: 'standing',
      waypointIndex: 1,
      position: [5.55, 0, -15.4],
      facingYawRad: facingToward([5.55, 0, -15.4], [-3.15, 0, -7.8]),
      safePos: [-4.35, 0, -7.8],
      peekPos: [-3.15, 0, -7.8],
      tipZh: '进主拱门前贴左墙向右微切，第一时间架死旋转树门侧拉交叉点。',
      tipEn: 'Hug the left A Main stone jamb and slice right to isolate Tree Door swings.',
    },
    {
      id: 'lotus-a-4-stairs',
      order: 4,
      nameZh: '包点石阶转角蹲位',
      nameEn: 'A Stairs Landing Crouch',
      calloutZh: '包点石阶',
      calloutEn: 'Stairs',
      stance: 'crouch',
      waypointIndex: 1,
      position: [2.45, 0.8, -23.6],
      facingYawRad: facingToward([2.45, 0.8, -23.6], [-2.15, 0, -7.8]),
      safePos: [-3.15, 0, -7.8],
      peekPos: [-2.15, 0, -7.8],
      tipZh: '石阶平台高 +0.80m 但对手为蹲姿（总头高 1.88m），预瞄略高于平地头线约 1.1°。',
      tipEn: 'A crouch on the +0.80m Stairs landing places the head at y=1.88m; pitch up ~1.1 deg.',
    },
    {
      id: 'lotus-a-5-top-site',
      order: 5,
      nameZh: '包点二层平台直架',
      nameEn: 'A Top Site Plateau',
      calloutZh: '二层高台',
      calloutEn: 'Top Site',
      stance: 'standing',
      waypointIndex: 2,
      position: [-1.15, 1.35, -20.8],
      facingYawRad: facingToward([-1.15, 1.35, -20.8], [-1.45, 0, -7.8]),
      safePos: [-2.15, 0, -7.8],
      peekPos: [-1.45, 0, -7.8],
      tipZh: '二层包点台高 +1.35m（站姿头高 2.91m），继续右切前果断上抬准星约 5.8°！',
      tipEn: 'Top Site sits at +1.35m (head y=2.91m); raise pitch ~5.8 deg before stepping right.',
    },
    {
      id: 'lotus-a-6-drop-hut',
      order: 6,
      nameZh: '后点小屋高窗出口',
      nameEn: 'A Drop Hut Overlook',
      calloutZh: '后点小屋',
      calloutEn: 'Drop Hut',
      stance: 'standing',
      waypointIndex: 3,
      position: [-4.95, 2.35, -17.8],
      facingYawRad: facingToward([-4.95, 2.35, -17.8], [-0.25, 0, -7.8]),
      safePos: [-1.25, 0, -7.8],
      peekPos: [-0.25, 0, -7.8],
      tipZh: '全图最高点 +2.35m 后点小屋（头高 3.91m），再向上抬枪对准小屋门心完成收官！',
      tipEn: 'Elevate crosshair further onto the +2.35m Drop Hut doorway to finish the 3-tier climb.',
    },
  ],
  overPeekProbes: [
    {
      id: 'lotus-a-overpeek-rubble',
      wideFloorPos: [-3.05, 0, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '开局直接向左大拉抢碎石堆，同时暴露树根近角与碎石堆头皮位双枪线',
      descriptionEn:
        'Wide-swinging A Lobby left without slicing exposes both A Root and Rubble head-glitch together',
    },
    {
      id: 'lotus-a-overpeek-arch',
      wideFloorPos: [-0.25, 0, -7.8],
      unclearedStartIndex: 2,
      descriptionZh: '直接横拉进 A 大石门中央，同时暴露旋转树门、石阶、二层高台与后点小屋 4 层高低差枪线',
      descriptionEn:
        'Swinging straight into A Main stone arch center exposes Tree Door, Stairs, Top Site, and Drop Hut at once',
    },
  ],
};

// ============================================================================
// 6. Lotus C Defense (lotus-c-defense)
//    C Waterfall/CT retake -> Bend -> Mound -> Pillar -> Gravel Choke -> Front Box -> Hall
// ============================================================================

const LOTUS_C_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -27.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

const LOTUS_C_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'lotus-c-defense',
  mapId: 'lotus',
  side: 'defense',
  nameZh: 'C 瀑布与警家回防清点',
  nameEn: 'C Waterfall & CT Retake',
  calloutZh: '弧形深弯 → 中心土丘 → 古石柱 → 碎石主道 → 前点石箱 → C 连高台',
  calloutEn: 'Bend -> Mound -> Pillar -> Gravel Choke -> Front Box -> Hall',
  summaryZh:
    '防守方自 +0.85m C 瀑布台向右切开深弯蹲位与 +0.75m 中心土丘头皮位，沿瀑布石阶落至神庙回防口后由右向左依次反清古石柱、C 大碎石主道口、前点石箱与 +1.35m C 连长廊。',
  summaryEn:
    'Retake from +0.85m C Waterfall by slicing C Bend crouch and the +0.75m Mound head-glitch, descend Waterfall steps, then slice right-to-left across Pillar, Gravel Choke, Front Box, and +1.35m C Hall.',
  accentHex: '#F43F5E',
  baseFloorY: 0,
  arenaBounds: LOTUS_C_DEFENSE_BOUNDS,
  playerSpawn: [-0.25, 0.85, 3.4, 0],
  floorZones: [
    {
      id: 'lotus-c-waterfall-ledge',
      xRange: [-9.2, 9.2],
      zRange: [-3.4, 5.2],
      elevationY: 0.85,
      labelZh: 'C 瀑布回防台 +0.85m',
      labelEn: 'C WATERFALL +0.85M',
    },
    {
      id: 'lotus-c-mound-island',
      xRange: [-5.1, -3.3],
      zRange: [-5.3, -3.7],
      elevationY: 0.75,
      labelZh: '包点中心土丘 +0.75m',
      labelEn: 'C MOUND +0.75M',
    },
  ],
  ramps: [
    {
      id: 'lotus-c-waterfall-steps',
      slopeAxis: 'z',
      xRange: [4.4, 8.8],
      zRange: [-6.6, -3.4],
      yAtMin: 0,
      yAtMax: 0.85,
      labelZh: '瀑布下行石阶',
      labelEn: 'WATERFALL STEPS',
    },
  ],
  boxes: [
    ...createPerimeterWalls('lotus-c', LOTUS_C_DEFENSE_BOUNDS),
    // Waterfall left stone wall framing Bend & Mound peeks
    {
      id: 'lotus-c-waterfall-wall',
      kind: 'wall',
      center: [-5.45, 3.0, -2.2],
      size: [8.1, 6.0, 0.7],
      headLineTrim: true,
      labelZh: '瀑布石壁',
      labelEn: 'C WATERFALL',
    },
    // C Mound 1.40m stone parapet head-glitch (base at +0.75m -> top at +2.15m)
    {
      id: 'lotus-c-mound-parapet',
      kind: 'head_glitch',
      center: [-3.85, 1.45, -4.0],
      size: [1.35, 1.4, 0.38],
      accentHex: '#BE185D',
      labelZh: '土丘石栏',
      labelEn: 'C MOUND',
    },
    // Sanctuary inner partition isolating lower C Site choke
    {
      id: 'lotus-c-sanctuary-baffle',
      kind: 'wall',
      center: [-2.95, 3.0, -5.8],
      size: [13.1, 6.0, 0.7],
      headLineTrim: true,
    },
    // C Sanctuary Retake Arch Walls (opening x in [-1.8, +1.8] at z in [-10.2, -9.4])
    {
      id: 'lotus-c-arch-left',
      kind: 'wall',
      center: [-5.65, 2.9, -9.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
      labelZh: '神庙回防拱门',
      labelEn: 'SANCTUARY ARCH',
    },
    {
      id: 'lotus-c-arch-right',
      kind: 'wall',
      center: [5.65, 2.9, -9.8],
      size: [7.7, 5.8, 0.8],
      headLineTrim: true,
    },
    {
      id: 'lotus-c-arch-lintel',
      kind: 'trim',
      center: [0, 5.05, -9.8],
      size: [3.6, 1.3, 0.84],
      solidCover: false,
    },
    // Tall Ancient C-Site Pillar beside Angle 3
    {
      id: 'lotus-c-ancient-pillar',
      kind: 'pillar',
      center: [-7.0, 2.4, -15.6],
      size: [1.3, 4.8, 1.3],
      headLineTrim: true,
      labelZh: '包点古石柱',
      labelEn: 'C PILLAR',
    },
    // C Front Stone Radianite Crate beside Angle 5
    {
      id: 'lotus-c-front-box',
      kind: 'radianite',
      center: [2.5, 1.2, -21.0],
      size: [1.3, 2.4, 1.3],
      accentHex: '#E11D48',
      headLineTrim: true,
      labelZh: '前点石箱',
      labelEn: 'FRONT BOX',
    },
    // Elevated C Hall / Link balcony deck on right (top y = 1.35m)
    {
      id: 'lotus-c-hall-deck',
      kind: 'platform',
      center: [5.6, 1.23, -18.4],
      size: [4.8, 0.24, 3.6],
      solidCover: true,
      labelZh: 'C 连长廊 +1.35m',
      labelEn: 'C HALL +1.35M',
    },
    {
      id: 'lotus-c-hall-railing',
      kind: 'railing',
      center: [5.6, 1.75, -16.65],
      size: [4.7, 0.8, 0.08],
      solidCover: false,
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'lotus-c-wp-0',
      nameZh: '瀑布台切深弯与中心土丘',
      nameEn: 'Waterfall -> Bend & Mound',
      position: [-0.25, 0.85, 0.8],
      radius: 1.5,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'lotus-c-wp-1',
      nameZh: '神庙右墙切古石柱与碎石道',
      nameEn: 'Arch Right -> Pillar & Gravel',
      position: [4.35, 0, -7.8],
      radius: 1.4,
      guideYawRad: 0.76,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'lotus-c-wp-2',
      nameZh: '微压准星切前点石箱蹲位',
      nameEn: 'Arch Mid -> Front Box Crouch',
      position: [2.15, 0, -7.8],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'lotus-c-wp-3',
      nameZh: '抬枪清 C 连长廊高台',
      nameEn: 'Arch Center -> C Hall Balcony',
      position: [1.25, 0, -7.8],
      radius: 1.3,
      guideYawRad: -0.42,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'lotus-c-1-bend',
      order: 1,
      nameZh: 'C 包点深弯蹲位',
      nameEn: 'C Bend Deep Crouch',
      calloutZh: '弧形深弯',
      calloutEn: 'Bend',
      stance: 'crouch',
      waypointIndex: 0,
      position: [-2.6, 0, -4.85],
      facingYawRad: facingToward([-2.6, 0, -4.85], [1.15, 0.85, 0.8]),
      safePos: [-0.25, 0.85, 0.8],
      peekPos: [1.15, 0.85, 0.8],
      tipZh: '从 +0.85m 瀑布口向右切出，先大幅下压准星搜清底层 y=0m 深弯蹲守残局位！',
      tipEn: 'Peeking from +0.85m C Waterfall: pitch down sharply to clear crouched post-plant holds in Bend.',
    },
    {
      id: 'lotus-c-2-mound',
      order: 2,
      nameZh: '中心土丘头皮位',
      nameEn: 'C Mound Head-Glitch',
      calloutZh: '中心土丘',
      calloutEn: 'Mound',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [-3.85, 0.75, -4.6],
      facingYawRad: facingToward([-3.85, 0.75, -4.6], [3.05, 0.85, 0.8]),
      safePos: [1.65, 0.85, 0.8],
      peekPos: [3.05, 0.85, 0.8],
      tipZh: '土丘高 +0.75m 与瀑布几乎同层，抬平准星精准点掉 1.40m 土丘石栏后的头皮位。',
      tipEn: 'C Mound (+0.75m) sits nearly level with Waterfall; flatten pitch onto the 1.40m Mound parapet.',
    },
    {
      id: 'lotus-c-3-pillar',
      order: 3,
      nameZh: '包点古石柱侧直架',
      nameEn: 'C Ancient Pillar Side',
      calloutZh: '古石柱侧',
      calloutEn: 'Pillar',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.55, 0, -15.4],
      facingYawRad: facingToward([-5.55, 0, -15.4], [3.15, 0, -7.8]),
      safePos: [4.35, 0, -7.8],
      peekPos: [3.15, 0, -7.8],
      tipZh: '下瀑布石阶至神庙右墙左切，先保持平地 1.56m 头线排清左侧古石柱。',
      tipEn: 'At the foot of Waterfall steps, hug right cover and slice left onto C Pillar.',
    },
    {
      id: 'lotus-c-4-gravel',
      order: 4,
      nameZh: 'C 大碎石主道口远架',
      nameEn: 'C Gravel Main Choke',
      calloutZh: '碎石主道口',
      calloutEn: 'Gravel Choke',
      stance: 'standing',
      waypointIndex: 1,
      position: [-2.45, 0, -23.6],
      facingYawRad: facingToward([-2.45, 0, -23.6], [2.15, 0, -7.8]),
      safePos: [3.15, 0, -7.8],
      peekPos: [2.15, 0, -7.8],
      tipZh: '进攻方下包后极爱退回 C 大碎石道直架瀑布/警家，切出前准星稳锁远端狭口。',
      tipEn: 'Post-plant Operators love retreating deep into Gravel Choke; pre-aim tight on the far corridor.',
    },
    {
      id: 'lotus-c-5-front-box',
      order: 5,
      nameZh: '包点前点石箱蹲位',
      nameEn: 'C Front Box Crouch',
      calloutZh: '前点石箱',
      calloutEn: 'Front Box',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.15, 0, -20.8],
      facingYawRad: facingToward([1.15, 0, -20.8], [1.45, 0, -7.8]),
      safePos: [2.15, 0, -7.8],
      peekPos: [1.45, 0, -7.8],
      tipZh: '前点石箱左肩常藏蹲姿近距离交叉火力，微压至 1.08m 头线小步左切。',
      tipEn: 'Lower crosshair to 1.08m crouch line before slicing the left shoulder of Front Box.',
    },
    {
      id: 'lotus-c-6-hall',
      order: 6,
      nameZh: 'C 连长廊高台断后',
      nameEn: 'C Hall Elevated Lurk',
      calloutZh: 'C 连高台',
      calloutEn: 'Hall',
      stance: 'standing',
      waypointIndex: 3,
      position: [4.95, 1.35, -17.8],
      facingYawRad: facingToward([4.95, 1.35, -17.8], [0.25, 0, -7.8]),
      safePos: [1.25, 0, -7.8],
      peekPos: [0.25, 0, -7.8],
      tipZh: '最后上抬准星至 +1.35m C 连长廊阳台，清除绕 C 连偷回防侧身的断后敌军！',
      tipEn: 'Snap pitch up to the +1.35m C Hall balcony to eliminate flankers lurking through Link.',
    },
  ],
  overPeekProbes: [
    {
      id: 'lotus-c-overpeek-waterfall',
      wideFloorPos: [3.05, 0.85, 0.8],
      unclearedStartIndex: 0,
      descriptionZh: '直接横拉冲出 C 瀑布口，同时暴露底层深弯蹲位与中心土丘头皮位双高低差枪线',
      descriptionEn:
        'Wide-swinging out of C Waterfall exposes you to both lower Bend crouch and raised Mound head-glitch at once',
    },
    {
      id: 'lotus-c-overpeek-sanctuary',
      wideFloorPos: [0.25, 0, -7.8],
      unclearedStartIndex: 2,
      descriptionZh: '从神庙回防口直接干拉中线，同时暴露古石柱、碎石主道、前点石箱与 C 连高台 4 条枪线',
      descriptionEn:
        'Swinging straight into Sanctuary Arch center exposes Pillar, Gravel Choke, Front Box, and C Hall simultaneously',
    },
  ],
};

// ============================================================================
// Exported Shard 3 Route Collection (6 Tactical Routes · 36 Verified Angles)
// ============================================================================

export const ROUTES_PACK_3: readonly PreaimShardRoute[] = [
  FRACTURE_A_ATTACK_ROUTE,
  FRACTURE_B_DEFENSE_ROUTE,
  PEARL_B_ATTACK_ROUTE,
  PEARL_A_DEFENSE_ROUTE,
  LOTUS_A_ATTACK_ROUTE,
  LOTUS_C_DEFENSE_ROUTE,
] as const;

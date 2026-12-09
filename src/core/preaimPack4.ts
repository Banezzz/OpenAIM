import type { AppLanguage } from './types';

export type PreaimPack4MapId = 'sunset' | 'abyss' | 'corrode';

export type PreaimPack4RouteId =
  | 'sunset-b-attack'
  | 'sunset-a-defense'
  | 'abyss-a-attack'
  | 'abyss-b-defense'
  | 'corrode-a-attack'
  | 'corrode-b-defense';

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

export const PREAIM_PACK4_PLAYER_EYE_HEIGHT = 1.58;
export const PREAIM_PACK4_PLAYER_CROUCH_EYE_HEIGHT = 1.08;
export const PREAIM_PACK4_BOT_STANDING_HEAD_OFFSET = 1.56;
export const PREAIM_PACK4_BOT_CROUCH_HEAD_OFFSET = 1.08;
export const PREAIM_PACK4_HEAD_GLITCH_WALL_HEIGHT = 1.4;
export const PREAIM_PACK4_PLAYER_RADIUS = 0.42;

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
  /** Index into `route.waypoints` that stages and unlocks this angle. */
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
  id: PreaimPack4MapId;
  nameZh: string;
  nameEn: string;
  regionZh: string;
  regionEn: string;
  accentHex: string;
  crateHex: string;
  routeIds: readonly PreaimPack4RouteId[];
}

/**
 * Self-contained structural route definition matching `PreaimMapRoute` 1:1 plus `side: 'attack' | 'defense'`.
 */
export interface PreaimShardRoute {
  id: PreaimPack4RouteId;
  mapId: PreaimPack4MapId;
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
  targetPos: readonly [number, number, number],
  peekPos: readonly [number, number, number],
): number {
  const dx = peekPos[0] - targetPos[0];
  const dz = peekPos[2] - targetPos[2];
  return Math.round(Math.atan2(dx, dz) * 10000) / 10000;
}

export function getTargetHeadOffsetY(stance: PreaimStance): number {
  return stance === 'crouch'
    ? PREAIM_PACK4_BOT_CROUCH_HEAD_OFFSET
    : PREAIM_PACK4_BOT_STANDING_HEAD_OFFSET;
}

export function getTargetHeadPosition(angle: PreaimDefenderAngle): {
  x: number;
  y: number;
  z: number;
} {
  return {
    x: angle.position[0],
    y: angle.position[1] + getTargetHeadOffsetY(angle.stance),
    z: angle.position[2],
  };
}

export function isSolidCoverBox(spec: PreaimBoxSpec): boolean {
  if (typeof spec.solidCover === 'boolean') {
    return spec.solidCover;
  }
  return spec.kind !== 'trim' && spec.kind !== 'railing';
}

export function computeShardRouteCoverBoxes(route: PreaimShardRoute): AabbBox[] {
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
    const headPos = getTargetHeadPosition(angle);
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

export function getShardFloorElevationAt(route: PreaimShardRoute, x: number, z: number): number {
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

export function formatPreaimSideLabel(side: PreaimSide, lang: AppLanguage): string {
  if (lang === 'en-US') {
    return side === 'attack' ? 'Attack Entry' : 'Defense & Retake';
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
// Pack 4 Map Metadata Registry: Sunset, Abyss & Corrode
// ============================================================================

export const MAP_META_PACK_4: readonly PreaimShardMapMeta[] = [
  {
    id: 'sunset',
    nameZh: '日落之城',
    nameEn: 'Sunset',
    regionZh: '美国 · 洛杉矶源能设施',
    regionEn: 'Los Angeles, USA',
    accentHex: '#FB923C',
    crateHex: '#EA580C',
    routeIds: ['sunset-b-attack', 'sunset-a-defense'],
  },
  {
    id: 'abyss',
    nameZh: '幽邃地窟',
    nameEn: 'Abyss',
    regionZh: '挪威 · 扬马延岛秘窟',
    regionEn: 'Jan Mayen, Norway',
    accentHex: '#818CF8',
    crateHex: '#4F46E5',
    routeIds: ['abyss-a-attack', 'abyss-b-defense'],
  },
  {
    id: 'corrode',
    nameZh: '盐海矿镇',
    nameEn: 'Corrode',
    regionZh: '法国 · 盐晶古堡矿镇',
    regionEn: 'Mont-Saint-Michel, France',
    accentHex: '#F43F5E',
    crateHex: '#E11D48',
    routeIds: ['corrode-a-attack', 'corrode-b-defense'],
  },
] as const;

// ============================================================================
// Route 1: Sunset B Attack (B Main -> Stairs -> Boba -> Market Door -> Pillar -> Back Site)
// ============================================================================

const SUNSET_B_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 5.5,
  ceilingY: 6.4,
};

const SUNSET_B_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'sunset-b-attack',
  mapId: 'sunset',
  side: 'attack',
  nameZh: 'B 大进攻清点',
  nameEn: 'B Main Attack Entry',
  calloutZh: 'B 大近角 → 台阶 → 奶茶店 → 市场门 → 包点柱 → 后点',
  calloutEn: 'B Main -> Stairs -> Boba -> Market Door -> Pillar -> Back Site',
  summaryZh:
    '先排清 B 大前厅近点蹲角，随后贴紧 B 大拱门右墙向左逐帧切开台阶头皮位、1.15m 奶茶店高台、市场门台阶、包点中心大柱与后点掩体。',
  summaryEn:
    'Clear the close B Main alcove first, then hug the right B Main jamb and micro-slice left across Stairs head-glitch, 1.15m Boba terrace, Market Door, Site Pillar, and Back Site.',
  accentHex: '#FB923C',
  baseFloorY: 0,
  arenaBounds: SUNSET_B_ATTACK_BOUNDS,
  playerSpawn: [-0.6, 0, 3.6, 0],
  floorZones: [
    {
      id: 'sunset-b-boba-terrace',
      xRange: [-6.6, -2.8],
      zRange: [-21.0, -15.4],
      elevationY: 1.15,
      labelZh: '奶茶店高台 +1.15m',
      labelEn: 'BOBA TERRACE +1.15M',
    },
    {
      id: 'sunset-b-market-landing',
      xRange: [-2.6, -0.7],
      zRange: [-20.2, -16.8],
      elevationY: 0.45,
      labelZh: '市场门台阶 +0.45m',
      labelEn: 'MARKET STEP +0.45M',
    },
  ],
  ramps: [
    {
      id: 'sunset-b-boba-ramp',
      slopeAxis: 'z',
      xRange: [-5.0, -2.8],
      zRange: [-15.4, -12.8],
      yAtMin: 1.15,
      yAtMax: 0,
      labelZh: '奶茶店斜坡',
      labelEn: 'BOBA RAMP',
    },
    {
      id: 'sunset-b-market-ramp',
      slopeAxis: 'z',
      xRange: [-2.6, -0.7],
      zRange: [-16.8, -14.8],
      yAtMin: 0.45,
      yAtMax: 0,
    },
  ],
  boxes: [
    ...createPerimeterWalls('sunset-b-atk', SUNSET_B_ATTACK_BOUNDS),
    // B-Main outer corner framing close B-Main cubby
    {
      id: 'sunset-b-main-front-wall',
      kind: 'wall',
      center: [-5.5, 2.6, -2.2],
      size: [8.0, 5.2, 0.7],
      headLineTrim: true,
      labelZh: 'B 大前墙',
      labelEn: 'B MAIN WALL',
    },
    // Inner dogleg baffle isolating B-Main cubby from B-Site sightlines
    {
      id: 'sunset-b-lobby-baffle',
      kind: 'wall',
      center: [4.2, 2.6, -5.0],
      size: [10.6, 5.2, 0.7],
      headLineTrim: true,
    },
    // B-Main Choke Archway (opening x in [-1.9, +1.9], z in [-9.6, -8.8])
    {
      id: 'sunset-b-choke-left',
      kind: 'wall',
      center: [-5.7, 2.8, -9.2],
      size: [7.6, 5.6, 0.8],
      headLineTrim: true,
      labelZh: 'B 大拱门',
      labelEn: 'B MAIN CHOKE',
    },
    {
      id: 'sunset-b-choke-right',
      kind: 'wall',
      center: [5.7, 2.8, -9.2],
      size: [7.6, 5.6, 0.8],
      headLineTrim: true,
    },
    {
      id: 'sunset-b-choke-lintel',
      kind: 'trim',
      center: [0, 4.95, -9.2],
      size: [3.8, 1.3, 0.84],
      solidCover: false,
    },
    // B Stairs 1.40m head-glitch parapet on close left
    {
      id: 'sunset-b-stairs-parapet',
      kind: 'head_glitch',
      center: [-5.35, 0.7, -13.4],
      size: [2.3, 1.4, 0.42],
      accentHex: '#EA580C',
      labelZh: '台阶掩体',
      labelEn: 'STAIRS PARAPET',
    },
    // Boba Terrace rear booth frame & front glass safety railing
    {
      id: 'sunset-b-boba-pillar',
      kind: 'pillar',
      center: [-5.9, 3.1, -18.8],
      size: [1.1, 3.9, 1.2],
      labelZh: '奶茶店亭',
      labelEn: 'BOBA BOOTH',
    },
    {
      id: 'sunset-b-boba-railing',
      kind: 'railing',
      center: [-3.9, 1.57, -15.45],
      size: [2.2, 0.84, 0.08],
      solidCover: false,
    },
    // Market Door frame jamb beside the +0.45m Market step
    {
      id: 'sunset-b-market-jamb',
      kind: 'pillar',
      center: [-0.35, 2.4, -18.3],
      size: [0.65, 4.8, 0.9],
      headLineTrim: true,
      labelZh: '市场门框',
      labelEn: 'MARKET DOOR',
    },
    // Iconic Sunset B-Site Central Pillar (positioned to the right of Angle 5 shoulder)
    {
      id: 'sunset-b-central-pillar',
      kind: 'pillar',
      center: [2.95, 2.5, -21.6],
      size: [1.3, 5.0, 1.3],
      headLineTrim: true,
      labelZh: '包点大柱',
      labelEn: 'SITE PILLAR',
    },
    // Back Site 1.40m bunker wall & radianite stack
    {
      id: 'sunset-b-backsite-bunker',
      kind: 'head_glitch',
      center: [4.8, 0.7, -18.75],
      size: [2.0, 1.4, 0.42],
      labelZh: '后点矮墙',
      labelEn: 'BACK SITE BUNKER',
    },
    {
      id: 'sunset-b-backsite-crate',
      kind: 'radianite',
      center: [6.4, 1.25, -20.8],
      size: [1.4, 2.5, 1.4],
      accentHex: '#EA580C',
      headLineTrim: true,
      labelZh: '后点源能箱',
      labelEn: 'BACK CRATE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'sunset-b-atk-wp-0',
      nameZh: 'B 前厅排 B 大近角',
      nameEn: 'B Lobby -> Clear B Main Corner',
      position: [-0.6, 0, 0.6],
      radius: 1.5,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'sunset-b-atk-wp-1',
      nameZh: '拱门右墙切台阶与奶茶店',
      nameEn: 'Right Jamb -> Stairs & Boba',
      position: [4.55, 0, -7.2],
      radius: 1.4,
      guideYawRad: 0.76,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'sunset-b-atk-wp-2',
      nameZh: '微切市场门与包点柱',
      nameEn: 'Micro-Slice Market & Pillar',
      position: [2.85, 0, -7.2],
      radius: 1.2,
      guideYawRad: 0.24,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'sunset-b-atk-wp-3',
      nameZh: '切出中线清包点后点',
      nameEn: 'Center Slice -> Back Site',
      position: [1.55, 0, -7.2],
      radius: 1.3,
      guideYawRad: -0.28,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'sunset-b-atk-1-bmain',
      order: 1,
      nameZh: 'B 大前厅蹲角',
      nameEn: 'B Main Close Recess',
      calloutZh: 'B 大近角',
      calloutEn: 'B Main',
      stance: 'crouch',
      waypointIndex: 0,
      position: [-4.2, 0, -5.3],
      facingYawRad: facingToward([-4.2, 0, -5.3], [1.9, 0, 0.6]),
      safePos: [-0.6, 0, 0.6],
      peekPos: [1.9, 0, 0.6],
      tipZh: 'B 大前压老六常蹲在左侧凹槽（1.08m 头线），进拱门前先向右横拉排净。',
      tipEn: 'Defenders frequently crouch-tuck inside B Main recess; step right to clear before approaching choke.',
    },
    {
      id: 'sunset-b-atk-2-stairs',
      order: 2,
      nameZh: 'B 台阶矮墙头皮位',
      nameEn: 'B Stairs Head-Glitch',
      calloutZh: '台阶位',
      calloutEn: 'Stairs',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [-5.8, 0, -14.2],
      facingYawRad: facingToward([-5.8, 0, -14.2], [3.65, 0, -7.2]),
      safePos: [4.55, 0, -7.2],
      peekPos: [3.65, 0, -7.2],
      tipZh: '贴紧 B 大右墙向左微切，第一枪精准锁定左侧台阶 1.40m 矮墙上方头皮线。',
      tipEn: 'Hug the right B Main wall and micro-slice left onto the 1.40m Stairs head-glitch lip.',
    },
    {
      id: 'sunset-b-atk-3-boba',
      order: 3,
      nameZh: '奶茶店高台直架',
      nameEn: 'Boba Terrace Hold',
      calloutZh: '奶茶店',
      calloutEn: 'Boba',
      stance: 'standing',
      waypointIndex: 1,
      position: [-3.9, 1.15, -16.0],
      facingYawRad: facingToward([-3.9, 1.15, -16.0], [2.85, 0, -7.2]),
      safePos: [3.65, 0, -7.2],
      peekPos: [2.85, 0, -7.2],
      tipZh: '奶茶店高台抬升 +1.15m（头线 2.71m），继续左切前主动上抬准星约 6°！',
      tipEn: 'Boba Terrace sits +1.15m higher (2.71m head level); elevate pitch before slicing left.',
    },
    {
      id: 'sunset-b-atk-4-market',
      order: 4,
      nameZh: '市场门口直架',
      nameEn: 'Market Doorway',
      calloutZh: '市场门',
      calloutEn: 'Market Door',
      stance: 'standing',
      waypointIndex: 2,
      position: [-1.6, 0.45, -17.6],
      facingYawRad: facingToward([-1.6, 0.45, -17.6], [2.2, 0, -7.2]),
      safePos: [2.85, 0, -7.2],
      peekPos: [2.2, 0, -7.2],
      tipZh: '市场门处于 +0.45m 台阶层且是冥驹高频架点，准星略高于平地头线紧贴门框。',
      tipEn: 'Market Door sits on a +0.45m landing and is a primary Operator hold; pre-aim tight on the jamb.',
    },
    {
      id: 'sunset-b-atk-5-pillar',
      order: 5,
      nameZh: '包点大柱左侧蹲位',
      nameEn: 'Central Pillar Crouch',
      calloutZh: '包点大柱',
      calloutEn: 'Pillar',
      stance: 'crouch',
      waypointIndex: 2,
      position: [1.9, 0, -21.6],
      facingYawRad: facingToward([1.9, 0, -21.6], [1.55, 0, -7.2]),
      safePos: [2.2, 0, -7.2],
      peekPos: [1.55, 0, -7.2],
      tipZh: '清过市场门后将准星压回地面 1.08m 蹲姿头线，排查包点中心大柱左侧贴墙位。',
      tipEn: 'Drop crosshair to ground 1.08m crouch height to clear the tight left shoulder of Site Pillar.',
    },
    {
      id: 'sunset-b-atk-6-backsite',
      order: 6,
      nameZh: '包点后点矮墙头皮位',
      nameEn: 'Back Site Bunker',
      calloutZh: '后点掩体',
      calloutEn: 'Back Site',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [4.8, 0, -19.6],
      facingYawRad: facingToward([4.8, 0, -19.6], [0.65, 0, -7.2]),
      safePos: [1.55, 0, -7.2],
      peekPos: [0.65, 0, -7.2],
      tipZh: '最后切至拱门中线回抬至 1.56m 站姿头皮高度，打掉后点掩体死守位。',
      tipEn: 'Finish slicing to choke center at 1.56m head height to clear the Back Site head-glitch anchor.',
    },
  ],
  overPeekProbes: [
    {
      id: 'sunset-b-overpeek-choke-center',
      wideFloorPos: [0.65, 0, -7.2],
      unclearedStartIndex: 1,
      descriptionZh: '未逐帧切角直接干拉到 B 大拱门正中，同时暴露台阶、奶茶店、市场门、包点柱与后点 5 条枪线',
      descriptionEn: 'Wide-swinging straight into B Main choke center exposes Stairs, Boba, Market Door, Pillar, and Back Site at once',
    },
    {
      id: 'sunset-b-overpeek-mid-slice',
      wideFloorPos: [1.55, 0, -7.2],
      unclearedStartIndex: 2,
      descriptionZh: '清完台阶后一步横拉过大越过奶茶店与市场门隔离线，同时暴露奶茶店、市场门与包点大柱',
      descriptionEn: 'Over-stepping left after Stairs simultaneously exposes Boba Terrace, Market Door, and Site Pillar',
    },
  ],
};

// ============================================================================
// Route 2: Sunset A Defense (A Link/Alley Retake: Default Box -> A-Elbow Choke -> A-Main Cubby -> Alley Crate -> Rafters/Top Box -> Back Corner)
// ============================================================================

const SUNSET_A_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 4.5,
  ceilingY: 6.4,
};

const SUNSET_A_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'sunset-a-defense',
  mapId: 'sunset',
  side: 'defense',
  nameZh: 'A 连回防反清',
  nameEn: 'A Link & Alley Retake',
  calloutZh: '默认箱 → A 拐角口 → A 大凹槽 → 小道箱 → 二层顶箱 → 后点死角',
  calloutEn: 'Default Box -> A-Elbow Choke -> A-Main Cubby -> Alley Crate -> Rafters/Top Box -> Back Corner',
  summaryZh:
    '防守方自 A 连通道回防进点，贴紧回防门左墙向右逐帧切角，依次反清默认箱头皮位、A 拐角通道、A 大凹槽、小道源能箱、2.15m 顶箱高台与近点死角。',
  summaryEn:
    'Retake A Site from A Link by hugging the left doorway wall and slicing right across Default Box, A-Elbow Choke, A-Main Cubby, Alley Crate, 2.15m Rafters/Top Box, and Back Corner.',
  accentHex: '#FB923C',
  baseFloorY: 0,
  arenaBounds: SUNSET_A_DEFENSE_BOUNDS,
  playerSpawn: [-3.2, 0.55, 2.6, 0],
  floorZones: [
    {
      id: 'sunset-a-link-stage-deck',
      xRange: [-8.8, 8.8],
      zRange: [-4.2, 4.0],
      elevationY: 0.55,
      labelZh: 'A 连回防台 +0.55m',
      labelEn: 'A LINK DECK +0.55M',
    },
    {
      id: 'sunset-a-alley-ledge',
      xRange: [-1.4, 1.4],
      zRange: [-21.0, -18.0],
      elevationY: 0.45,
      labelZh: '小道台阶 +0.45m',
      labelEn: 'ALLEY STEP +0.45M',
    },
  ],
  ramps: [
    {
      id: 'sunset-a-link-down-ramp',
      slopeAxis: 'z',
      xRange: [-7.5, 7.5],
      zRange: [-5.4, -4.2],
      yAtMin: 0,
      yAtMax: 0.55,
      labelZh: 'A 连下坡',
      labelEn: 'A LINK RAMP',
    },
    {
      id: 'sunset-a-alley-ramp',
      slopeAxis: 'z',
      xRange: [-1.4, 1.4],
      zRange: [-18.0, -16.2],
      yAtMin: 0.45,
      yAtMax: 0,
    },
  ],
  boxes: [
    ...createPerimeterWalls('sunset-a-def', SUNSET_A_DEFENSE_BOUNDS),
    // A-Link Retake Choke Walls (opening x in [-2.0, +2.0] at z in [-8.8, -8.0])
    {
      id: 'sunset-a-retake-left',
      kind: 'wall',
      center: [-5.75, 2.8, -8.4],
      size: [7.5, 5.6, 0.8],
      headLineTrim: true,
      labelZh: 'A 连回防门',
      labelEn: 'A LINK ARCH',
    },
    {
      id: 'sunset-a-retake-right',
      kind: 'wall',
      center: [5.75, 2.8, -8.4],
      size: [7.5, 5.6, 0.8],
      headLineTrim: true,
    },
    {
      id: 'sunset-a-retake-lintel',
      kind: 'trim',
      center: [0, 4.95, -8.4],
      size: [4.0, 1.3, 0.84],
      solidCover: false,
    },
    // Angle 1: Default Box 1.40m head-glitch planter on right side of site
    {
      id: 'sunset-a-default-headglitch',
      kind: 'head_glitch',
      center: [5.55, 0.7, -12.6],
      size: [2.4, 1.4, 0.42],
      accentHex: '#EA580C',
      labelZh: '默认箱矮墙',
      labelEn: 'DEFAULT BOX',
    },
    // Angle 2: A-Elbow Choke framing pillar
    {
      id: 'sunset-a-elbow-pillar',
      kind: 'pillar',
      center: [5.65, 2.4, -15.9],
      size: [1.1, 4.8, 1.1],
      headLineTrim: true,
      labelZh: 'A 拐角柱',
      labelEn: 'A ELBOW',
    },
    // Angle 3: A-Main Cubby framing crate (placed right of Angle 3 at x = 2.2)
    {
      id: 'sunset-a-main-cubby-wall',
      kind: 'crate',
      center: [3.35, 1.2, -17.9],
      size: [1.1, 2.4, 1.2],
      accentHex: '#C2410C',
      headLineTrim: true,
      labelZh: 'A 大凹槽箱',
      labelEn: 'A MAIN CUBBY',
    },
    // Angle 4: Alley Radianite Crate beside the +0.45m Alley ledge
    {
      id: 'sunset-a-alley-crate',
      kind: 'radianite',
      center: [0.95, 1.65, -19.5],
      size: [1.1, 2.4, 1.2],
      accentHex: '#EA580C',
      headLineTrim: true,
      labelZh: '小道源能箱',
      labelEn: 'ALLEY CRATE',
    },
    // Angle 5: Rafters / Top Box elevated 2.15m platform stack on left-back site
    {
      id: 'sunset-a-top-box-stack',
      kind: 'platform',
      center: [-2.8, 1.075, -21.6],
      size: [2.2, 2.15, 2.2],
      solidCover: true,
      labelZh: '二层顶箱 2.15m',
      labelEn: 'TOP BOX 2.15M',
    },
    {
      id: 'sunset-a-top-box-railing',
      kind: 'railing',
      center: [-2.8, 2.55, -20.54],
      size: [2.2, 0.8, 0.08],
      solidCover: false,
    },
    // Angle 6: Back Corner shelter wall
    {
      id: 'sunset-a-back-corner-wall',
      kind: 'pillar',
      center: [-6.8, 2.3, -19.8],
      size: [1.1, 4.6, 1.2],
      labelZh: '后点死角墙',
      labelEn: 'BACK CORNER',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'sunset-a-def-wp-0',
      nameZh: '下坡贴左墙切默认箱与拐角',
      nameEn: 'Left Jamb -> Default Box & Elbow',
      position: [-5.45, 0, -6.0],
      radius: 1.4,
      guideYawRad: -0.82,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'sunset-a-def-wp-1',
      nameZh: '切 A 大凹槽与小道箱',
      nameEn: 'Slice A-Main Cubby & Alley Crate',
      position: [-3.28, 0, -6.0],
      radius: 1.2,
      guideYawRad: -0.35,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'sunset-a-def-wp-2',
      nameZh: '抬枪清 2.15m 二层顶箱',
      nameEn: 'Elevate -> Rafters / Top Box',
      position: [-2.07, 0, -6.0],
      radius: 1.2,
      guideYawRad: 0.08,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'sunset-a-def-wp-3',
      nameZh: '回防门中心排左后死角',
      nameEn: 'Arch Center -> Back Corner',
      position: [-1.45, 0, -6.0],
      radius: 1.3,
      guideYawRad: 0.36,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'sunset-a-def-1-default',
      order: 1,
      nameZh: '包点默认箱头皮位',
      nameEn: 'Default Box Head-Glitch',
      calloutZh: '默认箱',
      calloutEn: 'Default Box',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [6.1, 0, -13.4],
      facingYawRad: facingToward([6.1, 0, -13.4], [-4.35, 0, -6.0]),
      safePos: [-5.45, 0, -6.0],
      peekPos: [-4.35, 0, -6.0],
      tipZh: '下包后进攻方最常卡默认箱 1.40m 掩体后架 A 连，贴左墙小步右切先摘头皮！',
      tipEn: 'Post-plant attackers love holding behind the 1.40m Default Box cover; micro-slice right first.',
    },
    {
      id: 'sunset-a-def-2-elbow',
      order: 2,
      nameZh: 'A 拐角通道直架',
      nameEn: 'A-Elbow Choke Hold',
      calloutZh: 'A 拐角口',
      calloutEn: 'A-Elbow Choke',
      stance: 'standing',
      waypointIndex: 0,
      position: [4.4, 0, -15.6],
      facingYawRad: facingToward([4.4, 0, -15.6], [-3.28, 0, -6.0]),
      safePos: [-4.35, 0, -6.0],
      peekPos: [-3.28, 0, -6.0],
      tipZh: '继续向右切开 A 拐角出口，保持 1.56m 标准站姿头线防止拐角交叉火力。',
      tipEn: 'Slice right at flat 1.56m head level to isolate the post-plant lurker in A-Elbow Choke.',
    },
    {
      id: 'sunset-a-def-3-amain',
      order: 3,
      nameZh: 'A 大凹槽蹲姿断后',
      nameEn: 'A-Main Cubby Crouch',
      calloutZh: 'A 大凹槽',
      calloutEn: 'A-Main Cubby',
      stance: 'crouch',
      waypointIndex: 1,
      position: [2.2, 0, -17.6],
      facingYawRad: facingToward([2.2, 0, -17.6], [-2.6, 0, -6.0]),
      safePos: [-3.28, 0, -6.0],
      peekPos: [-2.6, 0, -6.0],
      tipZh: 'A 大凹槽常藏蹲姿看包枪手（1.08m 头线），出枪前微压俯仰角。',
      tipEn: 'Lower crosshair pitch to 1.08m crouch height for post-plant anchors tucked in A-Main Cubby.',
    },
    {
      id: 'sunset-a-def-4-alley',
      order: 4,
      nameZh: 'A 小道源能箱侧',
      nameEn: 'Alley Crate Shoulder',
      calloutZh: '小道箱',
      calloutEn: 'Alley Crate',
      stance: 'standing',
      waypointIndex: 1,
      position: [-0.2, 0.45, -19.2],
      facingYawRad: facingToward([-0.2, 0.45, -19.2], [-2.07, 0, -6.0]),
      safePos: [-2.6, 0, -6.0],
      peekPos: [-2.07, 0, -6.0],
      tipZh: 'A 小道箱立于 +0.45m 台阶上（头线 2.01m），贴紧箱体左缘稳健排点。',
      tipEn: 'Alley Crate sits on a +0.45m step (2.01m head level); anchor tight on the crate left edge.',
    },
    {
      id: 'sunset-a-def-5-rafters',
      order: 5,
      nameZh: '二层顶箱高台位',
      nameEn: 'Rafters / Top Box Perch',
      calloutZh: '二层顶箱',
      calloutEn: 'Rafters/Top Box',
      stance: 'standing',
      waypointIndex: 2,
      position: [-2.8, 2.15, -21.4],
      facingYawRad: facingToward([-2.8, 2.15, -21.4], [-1.45, 0, -6.0]),
      safePos: [-2.07, 0, -6.0],
      peekPos: [-1.45, 0, -6.0],
      tipZh: '位移型决斗者常飞上 2.15m 顶箱反架（头线 3.71m），切角前大幅抬高准星！',
      tipEn: 'Mobility duelists frequently perch atop the 2.15m Top Box; snap crosshair upward before slicing.',
    },
    {
      id: 'sunset-a-def-6-corner',
      order: 6,
      nameZh: '包点左后死角蹲位',
      nameEn: 'Deep Back Corner',
      calloutZh: '后点死角',
      calloutEn: 'Back Corner',
      stance: 'crouch',
      waypointIndex: 3,
      position: [-5.6, 0, -19.6],
      facingYawRad: facingToward([-5.6, 0, -19.6], [-0.65, 0, -6.0]),
      safePos: [-1.45, 0, -6.0],
      peekPos: [-0.65, 0, -6.0],
      tipZh: '最后由高台大幅拉回地面 1.08m 蹲线，搜净左后死角残局老六。',
      tipEn: 'Drop crosshair sharply from Top Box back down to 1.08m crouch level to clear Back Corner.',
    },
  ],
  overPeekProbes: [
    {
      id: 'sunset-a-overpeek-retake-door',
      wideFloorPos: [-0.65, 0, -6.0],
      unclearedStartIndex: 1,
      descriptionZh: '回防未切角直接冲出 A 连拱门中央，同时暴露拐角、A 大凹槽、小道箱、顶箱与后点死角 5 条枪线',
      descriptionEn: 'Swinging wide into A Link doorway center exposes Elbow, A-Main Cubby, Alley Crate, Top Box, and Back Corner together',
    },
    {
      id: 'sunset-a-overpeek-alley-swing',
      wideFloorPos: [-1.45, 0, -6.0],
      unclearedStartIndex: 2,
      descriptionZh: '未排净 A 大凹槽与小道箱便大幅右拉，同时暴露 A 大凹槽、小道箱与二层顶箱高低双架',
      descriptionEn: 'Wide-stepping past the A-Main slice exposes A-Main Cubby, Alley Crate, and 2.15m Top Box crossfire',
    },
  ],
};

// ============================================================================
// Route 3: Abyss A Attack (A Main -> Security -> Bridge Ledge -> Tower Heaven -> Default -> Back Edge)
// ============================================================================

const ABYSS_A_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

const ABYSS_A_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'abyss-a-attack',
  mapId: 'abyss',
  side: 'attack',
  nameZh: 'A 大悬桥进点',
  nameEn: 'A Main & Bridge Entry',
  calloutZh: 'A 大前顶 → 保安室 → 悬崖窄桥 → 二楼高塔 → 默认箱 → 后点悬崖',
  calloutEn: 'A Main -> Security -> Bridge Ledge -> Tower Heaven -> Default -> Back Edge',
  summaryZh:
    '先排 A 大走廊前顶枪线，再贴紧 A 大出口右墙向左逐帧切开保安室、跨越 -0.90m 深渊裂隙的悬崖窄桥、2.40m 二楼高塔、默认源能箱与后缘深渊蹲角。',
  summaryEn:
    'Clear A Main corridor first, then slice left from the right A Choke jamb across Security, Bridge Ledge over the -0.90m abyss chasm, 2.40m Tower Heaven, Default, and Back Edge.',
  accentHex: '#818CF8',
  baseFloorY: 0,
  arenaBounds: ABYSS_A_ATTACK_BOUNDS,
  playerSpawn: [0.6, 0, 3.6, 0],
  floorZones: [
    {
      id: 'abyss-a-chasm-trench',
      xRange: [-5.1, -2.6],
      zRange: [-15.0, -12.6],
      elevationY: -0.9,
      labelZh: '深渊裂隙 -0.90m',
      labelEn: 'ABYSS CHASM -0.90M',
    },
  ],
  ramps: [
    {
      id: 'abyss-a-chasm-ramp',
      slopeAxis: 'z',
      xRange: [-5.1, -2.6],
      zRange: [-12.6, -10.6],
      yAtMin: -0.9,
      yAtMax: 0,
      labelZh: '窄桥引坡',
      labelEn: 'BRIDGE APPROACH',
    },
  ],
  boxes: [
    ...createPerimeterWalls('abyss-a-atk', ABYSS_A_ATTACK_BOUNDS),
    // Right A-Main outer wall framing aggressive A-Main hold
    {
      id: 'abyss-a-main-front-wall',
      kind: 'wall',
      center: [5.5, 2.7, -2.2],
      size: [8.0, 5.4, 0.7],
      headLineTrim: true,
      labelZh: 'A 大前墙',
      labelEn: 'A MAIN WALL',
    },
    // Inner A-Main dogleg baffle separating Lobby from A Site choke
    {
      id: 'abyss-a-lobby-baffle',
      kind: 'wall',
      center: [-4.2, 2.7, -5.0],
      size: [10.6, 5.4, 0.7],
      headLineTrim: true,
    },
    // A-Main Site Choke Archway (opening x in [-1.9, +1.9], z in [-9.6, -8.8])
    {
      id: 'abyss-a-choke-left',
      kind: 'wall',
      center: [-5.7, 2.9, -9.2],
      size: [7.6, 5.8, 0.8],
      headLineTrim: true,
      labelZh: 'A 点隘口',
      labelEn: 'A CHOKE',
    },
    {
      id: 'abyss-a-choke-right',
      kind: 'wall',
      center: [5.7, 2.9, -9.2],
      size: [7.6, 5.8, 0.8],
      headLineTrim: true,
    },
    {
      id: 'abyss-a-choke-lintel',
      kind: 'trim',
      center: [0, 5.1, -9.2],
      size: [3.8, 1.4, 0.84],
      solidCover: false,
    },
    // Angle 2: Security Room doorway pillar on far left
    {
      id: 'abyss-a-security-frame',
      kind: 'pillar',
      center: [-7.1, 2.4, -14.3],
      size: [1.2, 4.8, 1.3],
      headLineTrim: true,
      labelZh: '保安室门',
      labelEn: 'SECURITY',
    },
    // Angle 3: Bridge Ledge 1.40m parapet just beyond the -0.90m chasm trench
    {
      id: 'abyss-a-bridge-parapet',
      kind: 'head_glitch',
      center: [-3.9, 0.7, -15.25],
      size: [2.0, 1.4, 0.4],
      accentHex: '#4F46E5',
      labelZh: '窄桥护栏',
      labelEn: 'BRIDGE LEDGE',
    },
    // Angle 4: Tower Heaven 2.40m overhang balcony slab + safety railing
    {
      id: 'abyss-a-tower-slab',
      kind: 'platform',
      center: [-1.6, 2.28, -18.8],
      size: [3.2, 0.24, 3.6],
      solidCover: true,
      labelZh: '二楼高塔 2.40m',
      labelEn: 'TOWER 2.40M',
    },
    {
      id: 'abyss-a-tower-pillar-l',
      kind: 'pillar',
      center: [-3.0, 1.08, -17.2],
      size: [0.4, 2.16, 0.4],
    },
    {
      id: 'abyss-a-tower-pillar-r',
      kind: 'pillar',
      center: [-0.2, 1.08, -17.2],
      size: [0.4, 2.16, 0.4],
    },
    {
      id: 'abyss-a-tower-railing',
      kind: 'railing',
      center: [-1.6, 2.82, -17.05],
      size: [3.2, 0.84, 0.08],
      solidCover: false,
    },
    // Angle 5: Default Planter Radianite Block (right of Angle 5 shoulder at x = 1.9)
    {
      id: 'abyss-a-default-planter',
      kind: 'radianite',
      center: [3.05, 1.3, -21.6],
      size: [1.3, 2.6, 1.4],
      accentHex: '#4F46E5',
      headLineTrim: true,
      labelZh: '默认源能箱',
      labelEn: 'DEFAULT',
    },
    // Angle 6: Back Edge cliff marker pillar on far right
    {
      id: 'abyss-a-back-edge-pillar',
      kind: 'pillar',
      center: [6.2, 2.3, -19.8],
      size: [1.1, 4.6, 1.2],
      headLineTrim: true,
      labelZh: '后点悬崖柱',
      labelEn: 'BACK EDGE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'abyss-a-atk-wp-0',
      nameZh: 'A 厅左切清 A 大前顶',
      nameEn: 'A Lobby -> Clear A Main Hold',
      position: [0.6, 0, 0.6],
      radius: 1.5,
      guideYawRad: -0.42,
      peekVector: [-1, 0, 0],
    },
    {
      index: 1,
      id: 'abyss-a-atk-wp-1',
      nameZh: '隘口右墙切保安室与窄桥',
      nameEn: 'Right Jamb -> Security & Bridge',
      position: [4.55, 0, -7.2],
      radius: 1.4,
      guideYawRad: 0.78,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'abyss-a-atk-wp-2',
      nameZh: '抬枪清 2.4m 二楼高塔与默认箱',
      nameEn: 'Slice Tower Heaven & Default',
      position: [2.85, 0, -7.2],
      radius: 1.2,
      guideYawRad: 0.16,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'abyss-a-atk-wp-3',
      nameZh: '隘口中线排后点悬崖角',
      nameEn: 'Choke Center -> Back Edge',
      position: [1.55, 0, -7.2],
      radius: 1.3,
      guideYawRad: -0.32,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'abyss-a-atk-1-amain',
      order: 1,
      nameZh: 'A 大右侧前顶位',
      nameEn: 'A Main Aggressive Hold',
      calloutZh: 'A 大前顶',
      calloutEn: 'A Main',
      stance: 'standing',
      waypointIndex: 0,
      position: [4.2, 0, -5.3],
      facingYawRad: facingToward([4.2, 0, -5.3], [-1.9, 0, 0.6]),
      safePos: [0.6, 0, 0.6],
      peekPos: [-1.9, 0, 0.6],
      tipZh: '进 A 点隘口前先向左切开 A 大右侧深拐角，提防冥驹开局前压抽人。',
      tipEn: 'Slice left in A Lobby to clear aggressive Operator holds tucked in the right A Main corner.',
    },
    {
      id: 'abyss-a-atk-2-security',
      order: 2,
      nameZh: '保安室门口蹲架',
      nameEn: 'Security Door Crouch',
      calloutZh: '保安室',
      calloutEn: 'Security',
      stance: 'crouch',
      waypointIndex: 1,
      position: [-5.8, 0, -14.2],
      facingYawRad: facingToward([-5.8, 0, -14.2], [3.65, 0, -7.2]),
      safePos: [4.55, 0, -7.2],
      peekPos: [3.65, 0, -7.2],
      tipZh: '贴住 A 隘口右墙小步左切，先压低至 1.08m 蹲线清理左侧保安室门口。',
      tipEn: 'Hug the right A Choke jamb and micro-slice left at 1.08m crouch height onto Security Door.',
    },
    {
      id: 'abyss-a-atk-3-bridge',
      order: 3,
      nameZh: '悬崖窄桥护栏头皮位',
      nameEn: 'Bridge Ledge Head-Glitch',
      calloutZh: '悬崖窄桥',
      calloutEn: 'Bridge Ledge',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [-3.9, 0, -16.0],
      facingYawRad: facingToward([-3.9, 0, -16.0], [2.85, 0, -7.2]),
      safePos: [3.65, 0, -7.2],
      peekPos: [2.85, 0, -7.2],
      tipZh: '窄桥跨越深渊裂隙且有 1.40m 护栏掩护，准星精确锚定护栏上沿头皮像素。',
      tipEn: 'Bridge Ledge sits behind a 1.40m parapet across the chasm; anchor crosshair right above the rail.',
    },
    {
      id: 'abyss-a-atk-4-tower',
      order: 4,
      nameZh: '二楼高塔边缘直架',
      nameEn: 'Tower Heaven Overlook',
      calloutZh: '二楼高塔',
      calloutEn: 'Tower Heaven',
      stance: 'standing',
      waypointIndex: 2,
      position: [-1.6, 2.4, -17.6],
      facingYawRad: facingToward([-1.6, 2.4, -17.6], [2.2, 0, -7.2]),
      safePos: [2.85, 0, -7.2],
      peekPos: [2.2, 0, -7.2],
      tipZh: '二楼高塔高出包点 +2.40m（头线 3.96m），左切前务必大幅拉高仰角约 12°！',
      tipEn: 'Tower Heaven rises +2.40m (3.96m head line); elevate pitch ~12 deg before slicing past the jamb.',
    },
    {
      id: 'abyss-a-atk-5-default',
      order: 5,
      nameZh: '包点默认箱左肩',
      nameEn: 'Default Planter Side',
      calloutZh: '默认箱',
      calloutEn: 'Default',
      stance: 'standing',
      waypointIndex: 2,
      position: [1.9, 0, -21.6],
      facingYawRad: facingToward([1.9, 0, -21.6], [1.55, 0, -7.2]),
      safePos: [2.2, 0, -7.2],
      peekPos: [1.55, 0, -7.2],
      tipZh: '清完高塔立即将准星垂直压回地面 1.56m 标准头线，锁死默认源能箱左边缘。',
      tipEn: 'Snap pitch back down from Tower Heaven to ground 1.56m head level on Default left edge.',
    },
    {
      id: 'abyss-a-atk-6-backedge',
      order: 6,
      nameZh: '后点悬崖边角蹲位',
      nameEn: 'Back Abyss Edge Crouch',
      calloutZh: '后点悬崖角',
      calloutEn: 'Back Edge',
      stance: 'crouch',
      waypointIndex: 3,
      position: [4.8, 0, -19.6],
      facingYawRad: facingToward([4.8, 0, -19.6], [0.65, 0, -7.2]),
      safePos: [1.55, 0, -7.2],
      peekPos: [0.65, 0, -7.2],
      tipZh: '最后切至隘口中央，压枪排查右后悬崖边角极限蹲姿架枪位。',
      tipEn: 'Finish slicing to choke center and check the deep right Back Edge cliff crouch off-angle.',
    },
  ],
  overPeekProbes: [
    {
      id: 'abyss-a-overpeek-choke-wide',
      wideFloorPos: [0.65, 0, -7.2],
      unclearedStartIndex: 1,
      descriptionZh: 'A 隘口未切角直接横拉中路，同时暴露保安室、窄桥、二楼高塔、默认箱与后点悬崖 5 条高低差枪线',
      descriptionEn: 'Wide-swinging A Choke center exposes Security, Bridge Ledge, 2.4m Tower Heaven, Default, and Back Edge all at once',
    },
    {
      id: 'abyss-a-overpeek-tower-default',
      wideFloorPos: [1.55, 0, -7.2],
      unclearedStartIndex: 2,
      descriptionZh: '清完保安室后拉幅过大，同时暴露悬崖窄桥、2.4m 二楼高塔与地面默认箱垂直交叉火力',
      descriptionEn: 'Over-slicing past Security exposes Bridge Ledge, 2.4m Tower Heaven, and ground Default vertical crossfire',
    },
  ],
};

// ============================================================================
// Route 4: Abyss B Defense (B Link/Tower Retake: Nest -> Danger Ledge -> B-Main Choke -> Center Box -> Stairs -> Low Platform)
// ============================================================================

const ABYSS_B_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 4.5,
  ceilingY: 6.8,
};

const ABYSS_B_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'abyss-b-defense',
  mapId: 'abyss',
  side: 'defense',
  nameZh: 'B 连高塔回防',
  nameEn: 'B Link & Tower Retake',
  calloutZh: '鸟巢高台 → 悬崖危边 → B 大出口 → 包点中箱 → 阶梯口 → 下层矮台',
  calloutEn: 'Nest -> Danger Ledge -> B-Main Choke -> Center Box -> Stairs -> Low Platform',
  summaryZh:
    '防守方立于 +0.85m B 连高台向外逐帧右切俯瞰包点，依次清除 1.85m 鸟巢狙台、悬崖危边头皮位、B 大出口、包点中箱蹲位、阶梯坡口与 -0.60m 下沉矮台。',
  summaryEn:
    'Stage on the +0.85m B Link/Tower deck and slice right across 1.85m Nest, Danger Ledge head-glitch, B-Main Choke, Center Box, Stairs, and the -0.60m sunken Low Platform.',
  accentHex: '#818CF8',
  baseFloorY: 0,
  arenaBounds: ABYSS_B_DEFENSE_BOUNDS,
  playerSpawn: [-3.4, 0.85, 2.6, 0],
  floorZones: [
    {
      id: 'abyss-b-link-tower-deck',
      xRange: [-9.0, 9.0],
      zRange: [-7.6, 4.2],
      elevationY: 0.85,
      labelZh: 'B 连高台 +0.85m',
      labelEn: 'B LINK DECK +0.85M',
    },
    {
      id: 'abyss-b-sunken-low-plat',
      xRange: [-7.5, -4.0],
      zRange: [-23.0, -17.6],
      elevationY: -0.6,
      labelZh: '下层矮台 -0.60m',
      labelEn: 'LOW PLATFORM -0.60M',
    },
  ],
  ramps: [
    {
      id: 'abyss-b-link-front-ramp',
      slopeAxis: 'z',
      xRange: [-1.8, 1.8],
      zRange: [-10.4, -7.6],
      yAtMin: 0,
      yAtMax: 0.85,
      labelZh: '高塔下坡',
      labelEn: 'TOWER RAMP',
    },
    {
      id: 'abyss-b-low-plat-stairs',
      slopeAxis: 'z',
      xRange: [-7.5, -4.0],
      zRange: [-17.6, -15.2],
      yAtMin: -0.6,
      yAtMax: 0,
      labelZh: '包点阶梯',
      labelEn: 'SITE STAIRS',
    },
  ],
  boxes: [
    ...createPerimeterWalls('abyss-b-def', ABYSS_B_DEFENSE_BOUNDS),
    // B-Link / Tower Retake Archway (opening x in [-2.0, +2.0], z in [-8.8, -8.0])
    {
      id: 'abyss-b-retake-left',
      kind: 'wall',
      center: [-5.75, 3.1, -8.4],
      size: [7.5, 6.2, 0.8],
      headLineTrim: true,
      labelZh: 'B 连高台门',
      labelEn: 'B LINK ARCH',
    },
    {
      id: 'abyss-b-retake-right',
      kind: 'wall',
      center: [5.75, 3.1, -8.4],
      size: [7.5, 6.2, 0.8],
      headLineTrim: true,
    },
    {
      id: 'abyss-b-retake-lintel',
      kind: 'trim',
      center: [0, 5.4, -8.4],
      size: [4.0, 1.4, 0.84],
      solidCover: false,
    },
    // Angle 1: Elevated Nest Perch (topY = 1.85m) on right flank
    {
      id: 'abyss-b-nest-platform',
      kind: 'platform',
      center: [6.1, 0.925, -13.6],
      size: [2.2, 1.85, 2.2],
      solidCover: true,
      labelZh: '鸟巢高台 1.85m',
      labelEn: 'NEST 1.85M',
    },
    {
      id: 'abyss-b-nest-railing',
      kind: 'railing',
      center: [6.1, 2.25, -12.54],
      size: [2.2, 0.8, 0.08],
      solidCover: false,
    },
    // Angle 2: Danger Ledge 1.40m cliff parapet
    {
      id: 'abyss-b-danger-parapet',
      kind: 'head_glitch',
      center: [4.4, 0.7, -14.75],
      size: [1.8, 1.4, 0.4],
      accentHex: '#4F46E5',
      labelZh: '危边护栏',
      labelEn: 'DANGER LEDGE',
    },
    // Angle 3: B-Main Choke doorway pillar
    {
      id: 'abyss-b-main-choke-pillar',
      kind: 'pillar',
      center: [3.35, 2.4, -17.8],
      size: [1.0, 4.8, 1.1],
      headLineTrim: true,
      labelZh: 'B 大出口柱',
      labelEn: 'B MAIN CHOKE',
    },
    // Angle 4: Center Box Radianite Block (right of Angle 4 at x = -0.2)
    {
      id: 'abyss-b-center-box',
      kind: 'radianite',
      center: [0.95, 1.3, -19.3],
      size: [1.2, 2.6, 1.3],
      accentHex: '#4F46E5',
      headLineTrim: true,
      labelZh: '包点中箱',
      labelEn: 'CENTER BOX',
    },
    // Angle 5: Stairs crest framing pillar
    {
      id: 'abyss-b-stairs-pillar',
      kind: 'pillar',
      center: [-1.7, 2.3, -21.6],
      size: [1.0, 4.6, 1.0],
      headLineTrim: true,
      labelZh: '阶梯隔柱',
      labelEn: 'STAIRS PILLAR',
    },
    // Angle 6: Sunken Low Platform 1.40m head-glitch wall (base -0.60m -> top +0.80m)
    {
      id: 'abyss-b-lowplat-bunker',
      kind: 'head_glitch',
      center: [-5.6, 0.1, -18.75],
      size: [1.9, 1.4, 0.4],
      labelZh: '矮台掩体',
      labelEn: 'LOW PLAT COVER',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'abyss-b-def-wp-0',
      nameZh: '高台左墙切鸟巢与危边',
      nameEn: 'Tower Left -> Nest & Danger Ledge',
      position: [-5.45, 0.85, -6.0],
      radius: 1.4,
      guideYawRad: -0.82,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'abyss-b-def-wp-1',
      nameZh: '切 B 大出口与包点中箱',
      nameEn: 'Slice B-Main Choke & Center Box',
      position: [-3.28, 0.85, -6.0],
      radius: 1.2,
      guideYawRad: -0.34,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'abyss-b-def-wp-2',
      nameZh: '切包点阶梯口',
      nameEn: 'Slice Site Stairs Crest',
      position: [-2.07, 0.85, -6.0],
      radius: 1.2,
      guideYawRad: 0.06,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'abyss-b-def-wp-3',
      nameZh: '压俯角清 -0.6m 下层矮台',
      nameEn: 'Pitch Down -> Low Platform',
      position: [-1.45, 0.85, -6.0],
      radius: 1.3,
      guideYawRad: 0.35,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'abyss-b-def-1-nest',
      order: 1,
      nameZh: '右侧鸟巢高台直架',
      nameEn: 'Nest Perch Hold',
      calloutZh: '鸟巢高台',
      calloutEn: 'Nest',
      stance: 'standing',
      waypointIndex: 0,
      position: [6.1, 1.85, -13.4],
      facingYawRad: facingToward([6.1, 1.85, -13.4], [-4.35, 0.85, -6.0]),
      safePos: [-5.45, 0.85, -6.0],
      peekPos: [-4.35, 0.85, -6.0],
      tipZh: '鸟巢高台高 +1.85m（比 B 连高台仍高出 1m），第一帧右切需主动上抬准星！',
      tipEn: 'Nest sits at +1.85m (+1.0m above B Link deck); aim slightly upward on your opening slice.',
    },
    {
      id: 'abyss-b-def-2-danger',
      order: 2,
      nameZh: '悬崖危边头皮位',
      nameEn: 'Danger Ledge Head-Glitch',
      calloutZh: '悬崖危边',
      calloutEn: 'Danger Ledge',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [4.4, 0, -15.6],
      facingYawRad: facingToward([4.4, 0, -15.6], [-3.28, 0.85, -6.0]),
      safePos: [-4.35, 0.85, -6.0],
      peekPos: [-3.28, 0.85, -6.0],
      tipZh: '由鸟巢下压准星至悬崖危边 1.40m 护栏上沿，精准点掉贴崖架包位。',
      tipEn: 'Drop pitch from Nest onto the 1.40m Danger Ledge parapet to pick off cliffside post-plant holds.',
    },
    {
      id: 'abyss-b-def-3-bmain',
      order: 3,
      nameZh: 'B 大出口远程架包',
      nameEn: 'B-Main Choke Post-Plant',
      calloutZh: 'B 大出口',
      calloutEn: 'B-Main Choke',
      stance: 'standing',
      waypointIndex: 1,
      position: [2.2, 0, -17.6],
      facingYawRad: facingToward([2.2, 0, -17.6], [-2.6, 0.85, -6.0]),
      safePos: [-3.28, 0.85, -6.0],
      peekPos: [-2.6, 0.85, -6.0],
      tipZh: '进攻方下包后常退回 B 大出口远程拉枪线，从 +0.85m 高台向下微压约 3.8°。',
      tipEn: 'Attackers frequently play post-plant from B-Main Choke; hold ~3.8 deg downward pitch from B Link.',
    },
    {
      id: 'abyss-b-def-4-center',
      order: 4,
      nameZh: '包点中箱蹲姿藏点',
      nameEn: 'Center Box Crouch',
      calloutZh: '包点中箱',
      calloutEn: 'Center Box',
      stance: 'crouch',
      waypointIndex: 1,
      position: [-0.2, 0, -19.2],
      facingYawRad: facingToward([-0.2, 0, -19.2], [-2.07, 0.85, -6.0]),
      safePos: [-2.6, 0.85, -6.0],
      peekPos: [-2.07, 0.85, -6.0],
      tipZh: '包点源能中箱左侧常有蹲姿近战护包手（1.08m 头线），继续微压准星切出。',
      tipEn: 'Check the crouched anchor beside Center Box (1.08m head height) before pushing down the ramp.',
    },
    {
      id: 'abyss-b-def-5-stairs',
      order: 5,
      nameZh: '包点阶梯坡口直架',
      nameEn: 'Site Stairs Crest',
      calloutZh: '阶梯口',
      calloutEn: 'Stairs',
      stance: 'standing',
      waypointIndex: 2,
      position: [-2.8, 0, -21.4],
      facingYawRad: facingToward([-2.8, 0, -21.4], [-1.45, 0.85, -6.0]),
      safePos: [-2.07, 0.85, -6.0],
      peekPos: [-1.45, 0.85, -6.0],
      tipZh: '向右微切排清通往下层平台的阶梯坡口，防止敌人上下拉扯换位。',
      tipEn: 'Micro-slice right to lock down the Site Stairs crest connecting down to Low Platform.',
    },
    {
      id: 'abyss-b-def-6-lowplat',
      order: 6,
      nameZh: '下层矮台头皮死角',
      nameEn: 'Sunken Low Platform',
      calloutZh: '下层矮台',
      calloutEn: 'Low Platform',
      stance: 'head_glitch',
      waypointIndex: 3,
      position: [-5.6, -0.6, -19.6],
      facingYawRad: facingToward([-5.6, -0.6, -19.6], [-0.65, 0.85, -6.0]),
      safePos: [-1.45, 0.85, -6.0],
      peekPos: [-0.65, 0.85, -6.0],
      tipZh: '下层矮台下沉 -0.60m（相对高台落差达 1.45m），必须主动压低俯角打矮墙后头顶！',
      tipEn: 'Low Platform drops -0.60m (1.45m below B Link deck); pitch down sharply onto the bunker lip.',
    },
  ],
  overPeekProbes: [
    {
      id: 'abyss-b-overpeek-link-arch',
      wideFloorPos: [-0.65, 0.85, -6.0],
      unclearedStartIndex: 1,
      descriptionZh: '在 +0.85m B 连高台直接大拉至门中，同时暴露危边、B 大出口、中箱、阶梯与下层矮台 5 条枪线',
      descriptionEn: 'Wide-swinging B Link arch center exposes Danger Ledge, B-Main Choke, Center Box, Stairs, and Low Platform simultaneously',
    },
    {
      id: 'abyss-b-overpeek-center-stairs',
      wideFloorPos: [-1.45, 0.85, -6.0],
      unclearedStartIndex: 2,
      descriptionZh: '未排 B 大出口与中箱便向右横拉过深，同时吃满 B 大出口、包点中箱与阶梯口三向交叉枪线',
      descriptionEn: 'Over-swinging right before clearing B-Main Choke exposes B-Main, Center Box, and Stairs together',
    },
  ],
};

// ============================================================================
// Route 5: Corrode A Attack (A Main -> Salt Silo -> Catwalk Ramp -> Crane Box -> Heaven Overlook -> Back Site)
// ============================================================================

const CORRODE_A_ATTACK_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 5.5,
  ceilingY: 6.8,
};

const CORRODE_A_ATTACK_ROUTE: PreaimShardRoute = {
  id: 'corrode-a-attack',
  mapId: 'corrode',
  side: 'attack',
  nameZh: 'A 大盐仓进点',
  nameEn: 'A Main & Salt Silo Entry',
  calloutZh: 'A 大近角 → 盐仓侧 → 栈道斜坡 → 起重机箱 → 二楼瞭望台 → 后点',
  calloutEn: 'A Main -> Salt Silo -> Catwalk Ramp -> Crane Box -> Heaven Overlook -> Back Site',
  summaryZh:
    '先排 A 大石巷蹲角，再贴紧矿道拱门右墙逐帧左切，依次清除盐仓圆塔、+0.70m 栈道斜坡头皮位、起重机吊箱、2.45m 二楼瞭望台与包点后墙死守位。',
  summaryEn:
    'Clear the close A Main stone recess, then slice left from the right A Choke wall across Salt Silo, +0.70m Catwalk Ramp head-glitch, Crane Box, 2.45m Heaven Overlook, and Back Site.',
  accentHex: '#F43F5E',
  baseFloorY: 0,
  arenaBounds: CORRODE_A_ATTACK_BOUNDS,
  playerSpawn: [-0.6, 0, 3.6, 0],
  floorZones: [
    {
      id: 'corrode-a-catwalk-deck',
      xRange: [-5.1, -2.7],
      zRange: [-19.4, -15.2],
      elevationY: 0.7,
      labelZh: '栈道平台 +0.70m',
      labelEn: 'CATWALK +0.70M',
    },
  ],
  ramps: [
    {
      id: 'corrode-a-catwalk-ramp',
      slopeAxis: 'z',
      xRange: [-5.1, -2.7],
      zRange: [-15.2, -12.4],
      yAtMin: 0.7,
      yAtMax: 0,
      labelZh: '栈道斜坡',
      labelEn: 'CATWALK RAMP',
    },
  ],
  boxes: [
    ...createPerimeterWalls('corrode-a-atk', CORRODE_A_ATTACK_BOUNDS),
    // Left A-Main cobblestone wall framing close A-Main corner
    {
      id: 'corrode-a-main-front-wall',
      kind: 'wall',
      center: [-5.5, 2.7, -2.2],
      size: [8.0, 5.4, 0.7],
      headLineTrim: true,
      labelZh: 'A 大石墙',
      labelEn: 'A MAIN WALL',
    },
    // Inner A-Main dogleg baffle wall
    {
      id: 'corrode-a-lobby-baffle',
      kind: 'wall',
      center: [4.2, 2.7, -5.0],
      size: [10.6, 5.4, 0.7],
      headLineTrim: true,
    },
    // A-Site Refinery Choke Archway (opening x in [-1.9, +1.9], z in [-9.6, -8.8])
    {
      id: 'corrode-a-choke-left',
      kind: 'wall',
      center: [-5.7, 2.9, -9.2],
      size: [7.6, 5.8, 0.8],
      headLineTrim: true,
      labelZh: '盐场拱门',
      labelEn: 'REFINERY ARCH',
    },
    {
      id: 'corrode-a-choke-right',
      kind: 'wall',
      center: [5.7, 2.9, -9.2],
      size: [7.6, 5.8, 0.8],
      headLineTrim: true,
    },
    {
      id: 'corrode-a-choke-lintel',
      kind: 'trim',
      center: [0, 5.1, -9.2],
      size: [3.8, 1.4, 0.84],
      solidCover: false,
    },
    // Angle 2: Massive cylindrical-style Salt Silo tower pillar on left of A Site
    {
      id: 'corrode-a-salt-silo',
      kind: 'pillar',
      center: [-7.2, 2.6, -14.3],
      size: [1.5, 5.2, 1.5],
      headLineTrim: true,
      labelZh: '盐仓圆塔',
      labelEn: 'SALT SILO',
    },
    // Angle 3: Catwalk Ramp 1.40m iron head-glitch parapet on +0.70m deck (y: 0.70 .. 2.10m)
    {
      id: 'corrode-a-catwalk-parapet',
      kind: 'head_glitch',
      center: [-3.9, 1.4, -15.4],
      size: [1.9, 1.4, 0.36],
      accentHex: '#BE123C',
      labelZh: '栈道铁栏',
      labelEn: 'CATWALK RAIL',
    },
    // Angle 4: Industrial Crane Radianite Box + overhead crane beam trim
    {
      id: 'corrode-a-crane-box',
      kind: 'radianite',
      center: [-0.55, 1.25, -17.7],
      size: [1.1, 2.5, 1.2],
      accentHex: '#E11D48',
      headLineTrim: true,
      labelZh: '起重机箱',
      labelEn: 'CRANE BOX',
    },
    {
      id: 'corrode-a-crane-boom',
      kind: 'trim',
      center: [-1.1, 4.85, -17.7],
      size: [4.2, 0.45, 0.55],
      solidCover: false,
    },
    // Angle 5: Heaven Overlook 2.45m fortified balcony deck + railing
    {
      id: 'corrode-a-heaven-slab',
      kind: 'platform',
      center: [2.1, 2.33, -22.8],
      size: [3.6, 0.24, 3.6],
      solidCover: true,
      labelZh: '二楼瞭望台 2.45m',
      labelEn: 'HEAVEN 2.45M',
    },
    {
      id: 'corrode-a-heaven-pillar-l',
      kind: 'pillar',
      center: [0.5, 1.1, -21.2],
      size: [0.42, 2.2, 0.42],
    },
    {
      id: 'corrode-a-heaven-pillar-r',
      kind: 'pillar',
      center: [3.7, 1.1, -21.2],
      size: [0.42, 2.2, 0.42],
    },
    {
      id: 'corrode-a-heaven-railing',
      kind: 'railing',
      center: [2.1, 2.87, -21.05],
      size: [3.6, 0.84, 0.08],
      solidCover: false,
    },
    // Angle 6: Back Site stone buttress & crate
    {
      id: 'corrode-a-backsite-buttress',
      kind: 'crate',
      center: [6.15, 1.3, -19.8],
      size: [1.3, 2.6, 1.3],
      accentHex: '#BE123C',
      headLineTrim: true,
      labelZh: '后点盐箱',
      labelEn: 'BACK SITE',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'corrode-a-atk-wp-0',
      nameZh: 'A 石巷右拉排近角',
      nameEn: 'A Lane -> Clear A Main Recess',
      position: [-0.6, 0, 0.6],
      radius: 1.5,
      guideYawRad: 0.42,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'corrode-a-atk-wp-1',
      nameZh: '贴右墙切盐仓与栈道斜坡',
      nameEn: 'Right Jamb -> Salt Silo & Catwalk',
      position: [4.55, 0, -7.2],
      radius: 1.4,
      guideYawRad: 0.78,
      peekVector: [-1, 0, 0],
    },
    {
      index: 2,
      id: 'corrode-a-atk-wp-2',
      nameZh: '切起重机箱与二楼瞭望台',
      nameEn: 'Slice Crane Box & Heaven Overlook',
      position: [2.85, 0, -7.2],
      radius: 1.2,
      guideYawRad: 0.14,
      peekVector: [-1, 0, 0],
    },
    {
      index: 3,
      id: 'corrode-a-atk-wp-3',
      nameZh: '切出拱门清包点后点',
      nameEn: 'Arch Center -> Back Site',
      position: [1.55, 0, -7.2],
      radius: 1.3,
      guideYawRad: -0.32,
      peekVector: [-1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'corrode-a-atk-1-amain',
      order: 1,
      nameZh: 'A 大石巷蹲姿阴点',
      nameEn: 'A Main Cobble Recess',
      calloutZh: 'A 大近角',
      calloutEn: 'A Main',
      stance: 'crouch',
      waypointIndex: 0,
      position: [-4.2, 0, -5.3],
      facingYawRad: facingToward([-4.2, 0, -5.3], [1.9, 0, 0.6]),
      safePos: [-0.6, 0, 0.6],
      peekPos: [1.9, 0, 0.6],
      tipZh: '盐海矿镇 A 大石巷左侧凹槽极易藏判官/短枪蹲守，先向右横拉排清近角。',
      tipEn: 'Shotgun defenders frequently crouch inside the left A Main stone alcove; step right to clear first.',
    },
    {
      id: 'corrode-a-atk-2-silo',
      order: 2,
      nameZh: '盐仓圆塔右侧直架',
      nameEn: 'Salt Silo Shoulder',
      calloutZh: '盐仓侧',
      calloutEn: 'Salt Silo',
      stance: 'standing',
      waypointIndex: 1,
      position: [-5.8, 0, -14.2],
      facingYawRad: facingToward([-5.8, 0, -14.2], [3.65, 0, -7.2]),
      safePos: [4.55, 0, -7.2],
      peekPos: [3.65, 0, -7.2],
      tipZh: '贴紧盐场拱门右墙小身位左切，保持 1.56m 标准头线率先架住盐仓圆塔外沿。',
      tipEn: 'Hug the right Refinery Arch wall and micro-slice left onto Salt Silo outer shoulder.',
    },
    {
      id: 'corrode-a-atk-3-catwalk',
      order: 3,
      nameZh: '栈道斜坡铁栏头皮位',
      nameEn: 'Catwalk Ramp Head-Glitch',
      calloutZh: '栈道斜坡',
      calloutEn: 'Catwalk Ramp',
      stance: 'head_glitch',
      waypointIndex: 1,
      position: [-3.9, 0.7, -16.0],
      facingYawRad: facingToward([-3.9, 0.7, -16.0], [2.85, 0, -7.2]),
      safePos: [3.65, 0, -7.2],
      peekPos: [2.85, 0, -7.2],
      tipZh: '栈道斜坡顶抬升 +0.70m 且带 1.40m 铁栏掩护（头线 2.26m），出枪前微抬仰角！',
      tipEn: 'Catwalk Ramp crest sits at +0.70m behind a 1.40m iron rail (2.26m head line); pre-elevate slightly.',
    },
    {
      id: 'corrode-a-atk-4-crane',
      order: 4,
      nameZh: '起重机吊箱蹲姿反架',
      nameEn: 'Crane Box Crouch',
      calloutZh: '起重机箱',
      calloutEn: 'Crane Box',
      stance: 'crouch',
      waypointIndex: 2,
      position: [-1.6, 0, -17.6],
      facingYawRad: facingToward([-1.6, 0, -17.6], [2.2, 0, -7.2]),
      safePos: [2.85, 0, -7.2],
      peekPos: [2.2, 0, -7.2],
      tipZh: '由栈道压回地面 1.08m 蹲姿高度，精准切开包点中央起重机吊箱左肩。',
      tipEn: 'Drop crosshair from Catwalk down to ground 1.08m crouch height beside Crane Box.',
    },
    {
      id: 'corrode-a-atk-5-heaven',
      order: 5,
      nameZh: '二楼瞭望台高点直架',
      nameEn: 'Heaven Overlook Perch',
      calloutZh: '二楼瞭望台',
      calloutEn: 'Heaven Overlook',
      stance: 'standing',
      waypointIndex: 2,
      position: [1.9, 2.45, -21.6],
      facingYawRad: facingToward([1.9, 2.45, -21.6], [1.55, 0, -7.2]),
      safePos: [2.2, 0, -7.2],
      peekPos: [1.55, 0, -7.2],
      tipZh: '二楼瞭望台高达 +2.45m（头线 4.01m），切过吊箱后立刻大幅上拉准星抢点！',
      tipEn: 'Heaven Overlook towers at +2.45m (4.01m head level); snap pitch upward right after clearing Crane Box.',
    },
    {
      id: 'corrode-a-atk-6-backsite',
      order: 6,
      nameZh: '包点后点盐箱主锚位',
      nameEn: 'Back Site Anchor',
      calloutZh: '包点后点',
      calloutEn: 'Back Site',
      stance: 'standing',
      waypointIndex: 3,
      position: [4.8, 0, -19.6],
      facingYawRad: facingToward([4.8, 0, -19.6], [0.65, 0, -7.2]),
      safePos: [1.55, 0, -7.2],
      peekPos: [0.65, 0, -7.2],
      tipZh: '最后由二楼回落至 1.56m 标准地面头线，切出拱门中线清净后点盐箱。',
      tipEn: 'Return pitch from Heaven back to ground 1.56m head level to finish clearing Back Site.',
    },
  ],
  overPeekProbes: [
    {
      id: 'corrode-a-overpeek-refinery-arch',
      wideFloorPos: [0.65, 0, -7.2],
      unclearedStartIndex: 1,
      descriptionZh: '未切角直接冲至盐场拱门中央，同时暴露盐仓、栈道、起重机箱、二楼瞭望台与后点 5 条枪线',
      descriptionEn: 'Wide-swinging Refinery Arch center exposes Salt Silo, Catwalk Ramp, Crane Box, Heaven Overlook, and Back Site simultaneously',
    },
    {
      id: 'corrode-a-overpeek-catwalk-heaven',
      wideFloorPos: [1.55, 0, -7.2],
      unclearedStartIndex: 2,
      descriptionZh: '清完盐仓后一步跨幅过大，同时暴露 +0.7m 栈道、地面起重机箱与 +2.45m 二楼瞭望台三层高低差',
      descriptionEn: 'Over-slicing past Salt Silo exposes Catwalk Ramp, Crane Box, and 2.45m Heaven Overlook triple-elevation crossfire',
    },
  ],
};

// ============================================================================
// Route 6: Corrode B Defense (B Connector/CT Retake: Kiln Furnace -> Pipe Head-Glitch -> B-Main Arch -> Slag Pile -> Upper Ledge -> Corner)
// ============================================================================

const CORRODE_B_DEFENSE_BOUNDS: PreaimArenaBounds = {
  xMin: -9.5,
  xMax: 9.5,
  zMin: -26.5,
  zMax: 4.5,
  ceilingY: 6.6,
};

const CORRODE_B_DEFENSE_ROUTE: PreaimShardRoute = {
  id: 'corrode-b-defense',
  mapId: 'corrode',
  side: 'defense',
  nameZh: 'B 连警家回防',
  nameEn: 'B Connector & CT Retake',
  calloutZh: '盐窑熔炉 → 管道头皮位 → B 大拱门 → 矿渣堆 → 上层高台 → 近点死角',
  calloutEn: 'Kiln Furnace -> Pipe Head-Glitch -> B-Main Arch -> Slag Pile -> Upper Ledge -> Corner',
  summaryZh:
    '防守方经 B 连接与警家通道回防进点，贴紧回防石门左墙向右逐帧切角，依次排净盐窑熔炉、输盐管道头皮位、B 大石拱门、+0.45m 矿渣堆、2.20m 上层高台与左后死角。',
  summaryEn:
    'Retake B Site from B Connector/CT by hugging the left arch jamb and slicing right across Kiln Furnace, Pipe Head-Glitch, B-Main Arch, +0.45m Slag Pile, 2.20m Upper Ledge, and Corner.',
  accentHex: '#F43F5E',
  baseFloorY: 0,
  arenaBounds: CORRODE_B_DEFENSE_BOUNDS,
  playerSpawn: [-3.2, 0.4, 2.6, 0],
  floorZones: [
    {
      id: 'corrode-b-connector-step',
      xRange: [-8.8, 8.8],
      zRange: [-3.8, 4.0],
      elevationY: 0.4,
      labelZh: 'B 连石阶 +0.40m',
      labelEn: 'CONNECTOR +0.40M',
    },
    {
      id: 'corrode-b-slag-mound',
      xRange: [-1.4, 1.4],
      zRange: [-21.0, -18.0],
      elevationY: 0.45,
      labelZh: '矿渣堆台 +0.45m',
      labelEn: 'SLAG MOUND +0.45M',
    },
  ],
  ramps: [
    {
      id: 'corrode-b-connector-ramp',
      slopeAxis: 'z',
      xRange: [-7.5, 7.5],
      zRange: [-5.2, -3.8],
      yAtMin: 0,
      yAtMax: 0.4,
      labelZh: '警家回防坡',
      labelEn: 'CT RETAKE RAMP',
    },
    {
      id: 'corrode-b-slag-ramp',
      slopeAxis: 'z',
      xRange: [-1.4, 1.4],
      zRange: [-18.0, -16.2],
      yAtMin: 0.45,
      yAtMax: 0,
    },
  ],
  boxes: [
    ...createPerimeterWalls('corrode-b-def', CORRODE_B_DEFENSE_BOUNDS),
    // B-Connector / CT Retake Stone Archway (opening x in [-2.0, +2.0], z in [-8.8, -8.0])
    {
      id: 'corrode-b-retake-left',
      kind: 'wall',
      center: [-5.75, 2.9, -8.4],
      size: [7.5, 5.8, 0.8],
      headLineTrim: true,
      labelZh: 'B 连回防门',
      labelEn: 'B CONNECTOR ARCH',
    },
    {
      id: 'corrode-b-retake-right',
      kind: 'wall',
      center: [5.75, 2.9, -8.4],
      size: [7.5, 5.8, 0.8],
      headLineTrim: true,
    },
    {
      id: 'corrode-b-retake-lintel',
      kind: 'trim',
      center: [0, 5.05, -8.4],
      size: [4.0, 1.3, 0.84],
      solidCover: false,
    },
    // Angle 1: Heavy brick Kiln Furnace block on right flank (right of x = 6.1)
    {
      id: 'corrode-b-kiln-furnace',
      kind: 'radianite',
      center: [7.35, 1.5, -13.5],
      size: [1.5, 3.0, 1.6],
      accentHex: '#BE123C',
      headLineTrim: true,
      labelZh: '盐窑熔炉',
      labelEn: 'KILN FURNACE',
    },
    // Angle 2: Horizontal Brine Pipe 1.40m head-glitch barrier
    {
      id: 'corrode-b-brine-pipe',
      kind: 'head_glitch',
      center: [4.4, 0.7, -14.75],
      size: [1.9, 1.4, 0.42],
      accentHex: '#E11D48',
      labelZh: '输盐管道',
      labelEn: 'BRINE PIPE',
    },
    // Angle 3: B-Main Stone Archway jamb framing attacker post-plant hold
    {
      id: 'corrode-b-main-arch-pillar',
      kind: 'pillar',
      center: [3.35, 2.45, -17.8],
      size: [1.1, 4.9, 1.2],
      headLineTrim: true,
      labelZh: 'B 大石拱门',
      labelEn: 'B MAIN ARCH',
    },
    // Angle 4: Slag Pile industrial crate beside +0.45m Slag Mound
    {
      id: 'corrode-b-slag-crate',
      kind: 'crate',
      center: [0.95, 1.6, -19.4],
      size: [1.1, 2.3, 1.2],
      accentHex: '#9F1239',
      headLineTrim: true,
      labelZh: '矿渣箱堆',
      labelEn: 'SLAG PILE',
    },
    // Angle 5: Upper Ledge 2.20m elevated quarry platform + safety rail
    {
      id: 'corrode-b-upper-ledge-slab',
      kind: 'platform',
      center: [-2.8, 1.1, -21.6],
      size: [2.4, 2.2, 2.2],
      solidCover: true,
      labelZh: '上层高台 2.20m',
      labelEn: 'UPPER LEDGE 2.2M',
    },
    {
      id: 'corrode-b-upper-ledge-railing',
      kind: 'railing',
      center: [-2.8, 2.6, -20.54],
      size: [2.4, 0.8, 0.08],
      solidCover: false,
    },
    // Angle 6: Deep Corner retaining pillar on far left
    {
      id: 'corrode-b-corner-pillar',
      kind: 'pillar',
      center: [-6.8, 2.3, -19.8],
      size: [1.1, 4.6, 1.2],
      labelZh: '近点死角墙',
      labelEn: 'SITE CORNER',
    },
  ],
  waypoints: [
    {
      index: 0,
      id: 'corrode-b-def-wp-0',
      nameZh: '石门左墙切盐窑与管道位',
      nameEn: 'Left Jamb -> Kiln Furnace & Pipe',
      position: [-5.45, 0, -6.0],
      radius: 1.4,
      guideYawRad: -0.82,
      peekVector: [1, 0, 0],
    },
    {
      index: 1,
      id: 'corrode-b-def-wp-1',
      nameZh: '切 B 大石拱门与矿渣堆',
      nameEn: 'Slice B-Main Arch & Slag Pile',
      position: [-3.28, 0, -6.0],
      radius: 1.2,
      guideYawRad: -0.35,
      peekVector: [1, 0, 0],
    },
    {
      index: 2,
      id: 'corrode-b-def-wp-2',
      nameZh: '抬枪清 2.20m 上层高台',
      nameEn: 'Elevate -> Upper Ledge',
      position: [-2.07, 0, -6.0],
      radius: 1.2,
      guideYawRad: 0.08,
      peekVector: [1, 0, 0],
    },
    {
      index: 3,
      id: 'corrode-b-def-wp-3',
      nameZh: '石门中线搜左后死角',
      nameEn: 'Arch Center -> Deep Corner',
      position: [-1.45, 0, -6.0],
      radius: 1.3,
      guideYawRad: 0.36,
      peekVector: [1, 0, 0],
    },
  ],
  angles: [
    {
      id: 'corrode-b-def-1-kiln',
      order: 1,
      nameZh: '盐窑熔炉左侧断回防',
      nameEn: 'Kiln Furnace Lurk Hold',
      calloutZh: '盐窑熔炉',
      calloutEn: 'Kiln Furnace',
      stance: 'standing',
      waypointIndex: 0,
      position: [6.1, 0, -13.4],
      facingYawRad: facingToward([6.1, 0, -13.4], [-4.35, 0, -6.0]),
      safePos: [-5.45, 0, -6.0],
      peekPos: [-4.35, 0, -6.0],
      tipZh: '走下回防坡贴紧石门左墙，第一步右切率先清理盐窑熔炉侧翼断后枪手。',
      tipEn: 'Step down the Connector ramp, hug the left jamb, and micro-slice right onto Kiln Furnace first.',
    },
    {
      id: 'corrode-b-def-2-pipe',
      order: 2,
      nameZh: '输盐管道头皮位',
      nameEn: 'Brine Pipe Head-Glitch',
      calloutZh: '管道头皮位',
      calloutEn: 'Pipe Head-Glitch',
      stance: 'head_glitch',
      waypointIndex: 0,
      position: [4.4, 0, -15.6],
      facingYawRad: facingToward([4.4, 0, -15.6], [-3.28, 0, -6.0]),
      safePos: [-4.35, 0, -6.0],
      peekPos: [-3.28, 0, -6.0],
      tipZh: '输盐管道高 1.40m 仅露头顶像素，严控横拉步幅避免同时暴露 B 大石拱门！',
      tipEn: 'Only the crown peeks above the 1.40m Brine Pipe; keep your slice tight to stay hidden from B-Main.',
    },
    {
      id: 'corrode-b-def-3-bmain',
      order: 3,
      nameZh: 'B 大石拱门远程直架',
      nameEn: 'B-Main Arch Post-Plant',
      calloutZh: 'B 大拱门',
      calloutEn: 'B-Main Arch',
      stance: 'standing',
      waypointIndex: 1,
      position: [2.2, 0, -17.6],
      facingYawRad: facingToward([2.2, 0, -17.6], [-2.6, 0, -6.0]),
      safePos: [-3.28, 0, -6.0],
      peekPos: [-2.6, 0, -6.0],
      tipZh: 'B 大石拱门是残局冥驹与步枪看包核心位，保持 1.56m 标准水平头线果断预瞄。',
      tipEn: 'B-Main Arch is the primary post-plant rifle and Operator lane; pre-aim flat at 1.56m head level.',
    },
    {
      id: 'corrode-b-def-4-slag',
      order: 4,
      nameZh: '矿渣堆高坡蹲姿位',
      nameEn: 'Slag Pile Mound Crouch',
      calloutZh: '矿渣堆',
      calloutEn: 'Slag Pile',
      stance: 'crouch',
      waypointIndex: 1,
      position: [-0.2, 0.45, -19.2],
      facingYawRad: facingToward([-0.2, 0.45, -19.2], [-2.07, 0, -6.0]),
      safePos: [-2.6, 0, -6.0],
      peekPos: [-2.07, 0, -6.0],
      tipZh: '矿渣堆抬高 +0.45m 但对手常蹲姿藏身（头线 1.53m，近似平地站姿），莫盲目压太低！',
      tipEn: 'Crouching atop the +0.45m Slag Mound places the head at 1.53m — nearly level with flat standing height!',
    },
    {
      id: 'corrode-b-def-5-ledge',
      order: 5,
      nameZh: '矿场上层高台直架',
      nameEn: 'Upper Ledge Overlook',
      calloutZh: '上层高台',
      calloutEn: 'Upper Ledge',
      stance: 'standing',
      waypointIndex: 2,
      position: [-2.8, 2.2, -21.4],
      facingYawRad: facingToward([-2.8, 2.2, -21.4], [-1.45, 0, -6.0]),
      safePos: [-2.07, 0, -6.0],
      peekPos: [-1.45, 0, -6.0],
      tipZh: '上层高台高 +2.20m（头线 3.76m），继续右切前迅速抬枪锁定护栏上方人头。',
      tipEn: 'Upper Ledge rises +2.20m (3.76m head line); snap crosshair upward before slicing past center.',
    },
    {
      id: 'corrode-b-def-6-corner',
      order: 6,
      nameZh: '左后近点死角蹲位',
      nameEn: 'Deep Site Corner Crouch',
      calloutZh: '近点死角',
      calloutEn: 'Corner',
      stance: 'crouch',
      waypointIndex: 3,
      position: [-5.6, 0, -19.6],
      facingYawRad: facingToward([-5.6, 0, -19.6], [-0.65, 0, -6.0]),
      safePos: [-1.45, 0, -6.0],
      peekPos: [-0.65, 0, -6.0],
      tipZh: '最后将准星由 2.20m 高台快速拉回地面 1.08m 蹲线，排清左后死角拆包偷袭者。',
      tipEn: 'Snap pitch back down from Upper Ledge to ground 1.08m crouch height to clear Deep Corner.',
    },
  ],
  overPeekProbes: [
    {
      id: 'corrode-b-overpeek-connector-door',
      wideFloorPos: [-0.65, 0, -6.0],
      unclearedStartIndex: 1,
      descriptionZh: 'B 连回防未切角直接干拉出石门中心，同时暴露管道、B 大拱门、矿渣堆、上层高台与死角 5 条枪线',
      descriptionEn: 'Wide-swinging B Connector Arch center exposes Pipe Head-Glitch, B-Main Arch, Slag Pile, Upper Ledge, and Corner at once',
    },
    {
      id: 'corrode-b-overpeek-bmain-ledge',
      wideFloorPos: [-1.45, 0, -6.0],
      unclearedStartIndex: 2,
      descriptionZh: '清完管道位后一步右拉过宽，同时暴露 B 大石拱门、矿渣堆与 2.20m 上层高台立体交叉火力',
      descriptionEn: 'Over-stepping right past the Pipe slice exposes B-Main Arch, Slag Pile, and 2.20m Upper Ledge simultaneously',
    },
  ],
};

// ============================================================================
// Exported Pack 4 Route Collection
// ============================================================================

export const ROUTES_PACK_4: readonly PreaimShardRoute[] = [
  SUNSET_B_ATTACK_ROUTE,
  SUNSET_A_DEFENSE_ROUTE,
  ABYSS_A_ATTACK_ROUTE,
  ABYSS_B_DEFENSE_ROUTE,
  CORRODE_A_ATTACK_ROUTE,
  CORRODE_B_DEFENSE_ROUTE,
] as const;

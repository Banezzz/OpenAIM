import type { AppLanguage } from './types';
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
  | 'ascent-mid-attack'
  | 'bind-a-short'
  | 'bind-b-long'
  | 'haven-a-long'
  | 'haven-b-attack'
  | 'haven-c-long'
  | 'ascent-a-retake'
  | 'ascent-b-retake'
  | 'ascent-mid-defense'
  | 'bind-a-defense'
  | 'bind-b-defense'
  | 'haven-a-defense'
  | 'haven-b-defense'
  | 'haven-c-defense'
  | 'split-a-attack'
  | 'split-b-defense'
  | 'split-mid-attack'
  | 'split-mid-defense'
  | 'icebox-a-attack'
  | 'icebox-b-defense'
  | 'breeze-a-attack'
  | 'breeze-b-defense'
  | 'breeze-mid-attack'
  | 'breeze-mid-defense'
  | 'fracture-a-attack'
  | 'fracture-b-defense'
  | 'pearl-b-attack'
  | 'pearl-a-defense'
  | 'lotus-a-attack'
  | 'lotus-b-attack'
  | 'lotus-b-defense'
  | 'lotus-c-defense'
  | 'sunset-b-attack'
  | 'sunset-a-defense'
  | 'sunset-mid-attack'
  | 'sunset-mid-defense'
  | 'abyss-a-attack'
  | 'abyss-b-defense'
  | 'corrode-a-attack'
  | 'corrode-b-defense';

export const ALL_PREAIM_ROUTE_IDS: readonly PreaimRouteId[] = [
  'ascent-a-main',
  'ascent-b-main',
  'ascent-mid-attack',
  'bind-a-short',
  'bind-b-long',
  'haven-a-long',
  'haven-b-attack',
  'haven-c-long',
  'ascent-a-retake',
  'ascent-b-retake',
  'ascent-mid-defense',
  'bind-a-defense',
  'bind-b-defense',
  'haven-a-defense',
  'haven-b-defense',
  'haven-c-defense',
  'split-a-attack',
  'split-b-defense',
  'split-mid-attack',
  'split-mid-defense',
  'icebox-a-attack',
  'icebox-b-defense',
  'breeze-a-attack',
  'breeze-b-defense',
  'breeze-mid-attack',
  'breeze-mid-defense',
  'fracture-a-attack',
  'fracture-b-defense',
  'pearl-b-attack',
  'pearl-a-defense',
  'lotus-a-attack',
  'lotus-b-attack',
  'lotus-b-defense',
  'lotus-c-defense',
  'sunset-b-attack',
  'sunset-a-defense',
  'sunset-mid-attack',
  'sunset-mid-defense',
  'abyss-a-attack',
  'abyss-b-defense',
  'corrode-a-attack',
  'corrode-b-defense',
];

export const DEFAULT_PREAIM_MAP_ID: PreaimMapId = 'ascent';
export const DEFAULT_PREAIM_ROUTE_ID: PreaimRouteId = 'ascent-a-main';

const VALID_PREAIM_ROUTE_ID_SET = new Set<string>(ALL_PREAIM_ROUTE_IDS);

export function isValidPreaimRouteId(value: unknown): value is PreaimRouteId {
  return typeof value === 'string' && VALID_PREAIM_ROUTE_ID_SET.has(value);
}

export type PreaimSide = 'attack' | 'defense';

export type PreaimStance = 'standing' | 'crouch' | 'head_glitch';

export type PreaimPracticeMode = 'teaching' | 'exam';

export type PreaimSpawnMode = 'full' | 'random';

export type PreaimThreatLevel = 'off' | 'normal' | 'hard' | 'radiant';

export const PREAIM_THREAT_REACTION_MS: Record<Exclude<PreaimThreatLevel, 'off'>, number> = {
  normal: 480,
  hard: 310,
  radiant: 215,
};

export interface PreaimAngleTelemetry {
  angleId: string;
  order: number;
  calloutZh: string;
  calloutEn: string;
  cleared: boolean;
  errorDeg: number | null;
  yawErrorDeg: number | null;
  pitchErrorDeg: number | null;
  exposureMs: number | null;
  overPeeked: boolean;
  counterFired: number;
}

export interface CustomPreaimAngleInput {
  calloutZh: string;
  calloutEn: string;
  stance: PreaimStance;
  position: [number, number, number];
  safePos: [number, number, number];
  peekPos: [number, number, number];
}

export interface CustomPreaimRouteOverlay {
  routeId: PreaimRouteId;
  name: string;
  angles: CustomPreaimAngleInput[];
  updatedAt: number;
}

export function encodeCustomPreaimOverlay(overlay: CustomPreaimRouteOverlay): string {
  const compact = {
    v: 1,
    r: overlay.routeId,
    n: overlay.name.slice(0, 48),
    a: overlay.angles.map((ang) => ({
      cz: ang.calloutZh.slice(0, 32),
      ce: ang.calloutEn.slice(0, 32),
      s: ang.stance,
      p: ang.position.map((x) => Number(x.toFixed(2))),
      sf: ang.safePos.map((x) => Number(x.toFixed(2))),
      pk: ang.peekPos.map((x) => Number(x.toFixed(2))),
    })),
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `OA6P-${btoa(bin)}`;
}

export function decodeCustomPreaimOverlay(raw: string): {
  overlay: CustomPreaimRouteOverlay | null;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('OA6P-')) {
    return { overlay: null, error: '无效的自定义预瞄分享码（需以 OA6P- 开头）' };
  }
  try {
    const bin = atob(trimmed.slice(5));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      v?: number;
      r?: string;
      n?: string;
      a?: Array<{
        cz?: string;
        ce?: string;
        s?: string;
        p?: number[];
        sf?: number[];
        pk?: number[];
      }>;
    };
    if (!parsed || typeof parsed.r !== 'string' || !Array.isArray(parsed.a) || parsed.a.length === 0) {
      return { overlay: null, error: '分享码内容为空或格式缺失' };
    }
    if (!isValidPreaimRouteId(parsed.r)) {
      return { overlay: null, error: '分享码中的预瞄路线 ID 无效或不受支持' };
    }
    const isVec3 = (v: unknown): v is [number, number, number] =>
      Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
    const angles: CustomPreaimAngleInput[] = [];
    for (let i = 0; i < Math.min(20, parsed.a.length); i++) {
      const item = parsed.a[i];
      if (!item || !isVec3(item.p) || !isVec3(item.sf) || !isVec3(item.pk)) continue;
      const stance: PreaimStance =
        item.s === 'crouch' || item.s === 'head_glitch' ? item.s : 'standing';
      angles.push({
        calloutZh: typeof item.cz === 'string' && item.cz.trim() ? item.cz.trim() : `自定义架点 ${i + 1}`,
        calloutEn: typeof item.ce === 'string' && item.ce.trim() ? item.ce.trim() : `Custom Hold ${i + 1}`,
        stance,
        position: item.p,
        safePos: item.sf,
        peekPos: item.pk,
      });
    }
    if (angles.length === 0) {
      return { overlay: null, error: '分享码中未包含合法的三维坐标点位' };
    }
    return {
      overlay: {
        routeId: parsed.r as PreaimRouteId,
        name: typeof parsed.n === 'string' && parsed.n.trim() ? parsed.n.trim() : 'Custom Route',
        angles,
        updatedAt: Date.now(),
      },
    };
  } catch {
    return { overlay: null, error: '分享码解析失败，请检查是否复制完整' };
  }
}

export type Vec3Tuple = readonly [number, number, number];

/** Player spawn tuple: [x, y, z, yawRad] where yawRad = 0 faces -Z. */
export type SpawnPoseTuple = readonly [number, number, number, number];

export type Vec3Like =
  | { readonly x: number; readonly y: number; readonly z: number }
  | Vec3Tuple;

export interface AabbLike {
  /** Distance trimmed along each axis at an octagonal footprint corner. */
  readonly octagonalCut?: number;
  readonly center?: { readonly x: number; readonly y: number; readonly z: number };
  readonly halfSize?: { readonly x: number; readonly y: number; readonly z: number };
  readonly yawRad?: number;
  /** True when the box top acts as a walkable crate/ledge support surface. */
  readonly walkableTop?: boolean;
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
}

export interface AabbBox extends AabbLike {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}

export function toVec3Obj(v: Vec3Like): AabbLike['min'] {
  return 'x' in v ? v : { x: v[0], y: v[1], z: v[2] };
}

export function localCoverBounds(half: NonNullable<AabbLike['halfSize']>, octagonalCut?: number): AabbLike {
  return { min: { x: -half.x, y: -half.y, z: -half.z }, max: half, octagonalCut };
}

// Clip a parametric line against the three axial slabs and any chamfer planes.
// A ray starting inside cover hits its exit face, as THREE.Ray.intersectBox does.
export function coverIntersectionParameter(
  origin: AabbLike['min'], dx: number, dy: number, dz: number, box: AabbLike,
  tMin = -Infinity, tMax = Infinity,
): number | null {
  if (box.yawRad && box.center && box.halfSize) {
    const c = Math.cos(box.yawRad), s = Math.sin(box.yawRad);
    const x = origin.x - box.center.x, z = origin.z - box.center.z;
    return coverIntersectionParameter({ x: x * c - z * s, y: origin.y - box.center.y, z: x * s + z * c },
      dx * c - dz * s, dy, dx * s + dz * c, localCoverBounds(box.halfSize, box.octagonalCut), tMin, tMax);
  }
  function clip(start: number, delta: number, lo: number, hi: number): boolean {
    if (delta === 0) return start >= lo && start <= hi;
    const a = (lo - start) / delta, b = (hi - start) / delta;
    tMin = Math.max(tMin, Math.min(a, b));
    tMax = Math.min(tMax, Math.max(a, b));
    return tMin <= tMax;
  }

  const { min, max, octagonalCut } = box;
  if (!clip(origin.x, dx, min.x, max.x) || !clip(origin.y, dy, min.y, max.y) ||
      !clip(origin.z, dz, min.z, max.z)) return null;
  if (octagonalCut) {
    if (!clip(origin.x + origin.z, dx + dz, min.x + min.z + octagonalCut, max.x + max.z - octagonalCut) ||
        !clip(origin.x - origin.z, dx - dz, min.x - max.z + octagonalCut, max.x - min.z - octagonalCut)) return null;
  }
  if (tMax < 0) return null;
  return tMin >= 0 ? tMin : tMax;
}

export function segmentIntersectsAabb(
  p0: Vec3Like, p1: Vec3Like, box: AabbLike, endpointEpsilon = 0,
): boolean {
  const a = toVec3Obj(p0), b = toVec3Obj(p1);
  const eps = Math.max(0, Math.min(0.49, endpointEpsilon));
  return coverIntersectionParameter(a, b.x - a.x, b.y - a.y, b.z - a.z, box, eps, 1 - eps) !== null;
}

// Signed Euclidean distance to the footprint and the outward contact normal.
// Reflecting into one quadrant reduces an octagon to two axial faces and one bevel.
export function coverFootprintDistance(
  box: AabbLike, x: number, z: number, normal?: { x: number; z: number },
): number {
  if (box.yawRad && box.center && box.halfSize) {
    const c = Math.cos(box.yawRad), s = Math.sin(box.yawRad);
    const dx = x - box.center.x, dz = z - box.center.z;
    const distance = coverFootprintDistance(localCoverBounds(box.halfSize, box.octagonalCut),
      dx * c - dz * s, dx * s + dz * c, normal);
    if (normal) {
      const { x: nx, z: nz } = normal;
      normal.x = nx * c + nz * s;
      normal.z = -nx * s + nz * c;
    }
    return distance;
  }
  const hx = (box.max.x - box.min.x) / 2, hz = (box.max.z - box.min.z) / 2;
  const dx = x - (box.min.x + hx), dz = z - (box.min.z + hz);
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const qx = Math.abs(dx) - hx, qz = Math.abs(dz) - hz;
  const cut = box.octagonalCut ?? 0;
  const bevel = (qx + qz + cut) * Math.SQRT1_2;
  let distance = Math.max(qx, qz, cut ? bevel : -Infinity);
  let nx = qx >= qz ? 1 : 0, nz = 1 - nx;
  if (distance > 0) {
    let vx = Math.max(qx, 0), vz = Math.max(qz, 0);
    if (cut && Math.min(qx, 0) + Math.min(qz, 0) > -cut) {
      // Project onto the finite bevel, including the rounded circle/vertex contact.
      const along = Math.max(0, Math.min(cut, (qx - qz + cut) / 2));
      vx = qx + cut - along;
      vz = qz + along;
    }
    distance = Math.hypot(vx, vz);
    nx = vx / distance;
    nz = vz / distance;
  } else if (cut && distance === bevel) {
    nx = nz = Math.SQRT1_2;
  }
  if (normal) {
    normal.x = sx * nx;
    normal.z = sz * nz;
  }
  return distance;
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

export const PREAIM_STEP_UP_HEIGHT = 0.36;
export const PREAIM_PLAYER_EYE_HEIGHT = 1.58;
export const PREAIM_PLAYER_CROUCH_EYE_HEIGHT = 1.08;
export const PREAIM_BOT_STANDING_HEAD_OFFSET = 1.56;
export const PREAIM_BOT_CROUCH_HEAD_OFFSET = 1.08;
export const PREAIM_HEAD_GLITCH_WALL_HEIGHT = 1.4;
export const PREAIM_PLAYER_RADIUS = 0.42;

export const PREAIM_TORSO_PROBE_OFFSET = 1.0;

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
  yawRad?: number;
  id: string;
  kind: PreaimBoxKind;
  /** World-space center [x, y, z] in meters. */
  center: Vec3Tuple;
  /** Local dimensions [widthX, heightY, depthZ] in meters before yaw rotation. */
  size: Vec3Tuple;
  /** Include the box in movement and sightline AABBs (default true except 'trim' / 'railing'). Shots also intersect opaque meshes. */
  solidCover?: boolean;
  /** Optional bilingual structural placard label rendered in 3D greybox view. */
  labelZh?: string;
  labelEn?: string;
  /** Optional custom material accent hex. */
  accentHex?: string;
  /** Whether to render a crisp 1.58m local head-level horizon trim stripe. */
  headLineTrim?: boolean;
  surface?: PreaimSurfaceKind;
  visualArchetype?: PreaimVisualArchetype;
  labelFacingYawRad?: number;
  minimapRole?: 'wall' | 'cover' | 'elevated' | 'roof' | 'hidden';
}

export interface PreaimRampSpec {
  layer?: number;
  slabThickness?: number;
  yawRad?: number;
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
  layer?: number;
  slabThickness?: number;
  plantZone?: boolean;
  yawRad?: number;
  id: string;
  xRange: readonly [number, number];
  zRange: readonly [number, number];
  elevationY: number;
  walkable?: boolean;
  surfaceHex?: string;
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
  carvedFloorOnly?: boolean;
  hasOpenChasm?: boolean;
  siteId?: string;
  anchorControlPoints?: ReadonlyArray<{ readonly callout: string; readonly position: Vec3Tuple }>;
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
  environment?: PreaimEnvironmentKind;
  roofRects?: readonly PreaimRoofRectSpec[];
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

export type PreaimEnvironmentKind = 'open_sky' | 'indoor_hangar' | 'cavern';
export type PreaimSurfaceKind = 'plaster' | 'brick' | 'sandstone' | 'concrete' | 'wood'
  | 'metal' | 'container' | 'stone_tile' | 'salt_crust' | 'basalt';
export type PreaimVisualArchetype = 'default' | 'archway_frame' | 'blast_door'
  | 'machinery_generator' | 'radianite_stack' | 'vehicle_truck' | 'container_wall'
  | 'stepped_monument' | 'pagoda_tier' | 'window_sill' | 'octagonal_column'
  | 'kiln_furnace' | 'catwalk_deck' | 'roof_slab';

export interface PreaimRoofRectSpec {
  solidCover?: boolean;
  yawRad?: number;
  id: string;
  xRange: readonly [number, number];
  zRange: readonly [number, number];
  bottomY: number;
  thickness?: number;
  surface?: PreaimSurfaceKind;
  accentHex?: string;
}

export interface PreaimBiomeProfile {
  environment: PreaimEnvironmentKind;
  skyHex: string;
  fogHex: string;
  fogNear: number;
  fogFar: number;
  sunHex: string;
  sunIntensity: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  floorHex: string;
  pitFloorHex: string;
  wallHex: string;
  secondaryWallHex: string;
  trimHex: string;
  crateHex: string;
  wallSurface: PreaimSurfaceKind;
  floorSurface: PreaimSurfaceKind;
}

export const PREAIM_STANDARD_GREYBOX = {
  skyHex: '#DCE6F2', fogHex: '#DCE6F2', fogNear: 115, fogFar: 285,
  sunHex: '#FFFDF8', sunIntensity: 1.22, hemiSkyHex: '#F5F9FD', hemiGroundHex: '#B8C4D0',
  wallHex: '#DCE3EC', secondaryWallHex: '#CBD5E1', floorHex: '#8E9BA8', pitFloorHex: '#7A8794',
  plantZoneHex: '#6F9F9A', tallCoverHex: '#4E809E', lowCoverHex: '#D4955A',
  chasmMistHex: '#C6D7E8', trimHex: '#475569',
} as const;

const studio: PreaimBiomeProfile = {
  ...PREAIM_STANDARD_GREYBOX, environment: 'open_sky', crateHex: PREAIM_STANDARD_GREYBOX.tallCoverHex,
  wallSurface: 'concrete', floorSurface: 'concrete',
};

function makeDaylightBiome(overrides: Partial<PreaimBiomeProfile>): PreaimBiomeProfile {
  return { ...studio, ...overrides, environment: 'open_sky' };
}

export const PREAIM_BIOMES: Record<PreaimMapId, PreaimBiomeProfile> = {
  ascent: makeDaylightBiome({
    skyHex: '#DCE8F5', fogHex: '#DCE8F5', hemiGroundHex: '#C2B9AD',
    wallHex: '#EBE4D8', secondaryWallHex: '#D8CFC2', floorHex: '#9A948C', pitFloorHex: '#857F77',
    crateHex: '#3E7894', wallSurface: 'plaster', floorSurface: 'stone_tile',
  }),
  bind: makeDaylightBiome({
    skyHex: '#E5ECF5', fogHex: '#E5ECF5', hemiGroundHex: '#C9B9A6',
    wallHex: '#E9DBC7', secondaryWallHex: '#D7C6AF', floorHex: '#A69682', pitFloorHex: '#8E7F6D',
    crateHex: '#437A92', wallSurface: 'sandstone', floorSurface: 'sandstone',
  }),
  haven: makeDaylightBiome({
    skyHex: '#DDE7F2', fogHex: '#DDE7F2', hemiGroundHex: '#BFC0BE',
    wallHex: '#E6E0D6', secondaryWallHex: '#D2CCC2', floorHex: '#8E949B', pitFloorHex: '#7B8188',
    crateHex: '#3F7996', wallSurface: 'plaster', floorSurface: 'stone_tile',
  }),
  split: makeDaylightBiome({
    skyHex: '#DAE5F0', fogHex: '#DAE5F0', hemiGroundHex: '#B4BEC9',
    wallHex: '#DCE2E8', secondaryWallHex: '#C7D0D9', floorHex: '#89939F', pitFloorHex: '#76808C',
    crateHex: '#467D9B', wallSurface: 'concrete', floorSurface: 'concrete',
  }),
  icebox: makeDaylightBiome({
    skyHex: '#D8E6F4', fogHex: '#D8E6F4', hemiGroundHex: '#B9C8D6',
    wallHex: '#E0EAF3', secondaryWallHex: '#CBD8E5', floorHex: '#8D9DAC', pitFloorHex: '#798998',
    crateHex: '#3A7494', wallSurface: 'metal', floorSurface: 'concrete',
  }),
  breeze: makeDaylightBiome({
    skyHex: '#D8EAF6', fogHex: '#D8EAF6', hemiGroundHex: '#C4C0B4',
    wallHex: '#EAE7DF', secondaryWallHex: '#D6D2C8', floorHex: '#A29D91', pitFloorHex: '#8C877C',
    crateHex: '#3E7C98', wallSurface: 'brick', floorSurface: 'sandstone',
  }),
  fracture: makeDaylightBiome({
    skyHex: '#DEE7F1', fogHex: '#DEE7F1', hemiGroundHex: '#BEB9B1',
    wallHex: '#E0E3E6', secondaryWallHex: '#CCD1D6', floorHex: '#938F88', pitFloorHex: '#7E7B74',
    crateHex: '#447B97', wallSurface: 'concrete', floorSurface: 'stone_tile',
  }),
  pearl: makeDaylightBiome({
    skyHex: '#D7E5F2', fogHex: '#D7E5F2', hemiGroundHex: '#B5C2CE',
    wallHex: '#DEE6EE', secondaryWallHex: '#C9D4DF', floorHex: '#8895A2', pitFloorHex: '#75828F',
    crateHex: '#427A99', wallSurface: 'brick', floorSurface: 'stone_tile',
  }),
  lotus: makeDaylightBiome({
    skyHex: '#DFE9F2', fogHex: '#DFE9F2', hemiGroundHex: '#BEBDB4',
    wallHex: '#E5DACB', secondaryWallHex: '#D3C6B5', floorHex: '#8B948F', pitFloorHex: '#77807B',
    crateHex: '#3E7991', wallSurface: 'brick', floorSurface: 'stone_tile',
  }),
  sunset: makeDaylightBiome({
    skyHex: '#E2E9F3', fogHex: '#E2E9F3', hemiGroundHex: '#C2BABA',
    wallHex: '#E8E0D7', secondaryWallHex: '#D4CBC1', floorHex: '#909399', pitFloorHex: '#7C7F85',
    crateHex: '#477C9A', wallSurface: 'plaster', floorSurface: 'concrete',
  }),
  abyss: makeDaylightBiome({
    wallSurface: 'concrete', floorSurface: 'metal',
  }),
  corrode: makeDaylightBiome({
    skyHex: '#DCE5EF', fogHex: '#DCE5EF', hemiGroundHex: '#BBB9B4',
    wallHex: '#E2DFD8', secondaryWallHex: '#CFCBC2', floorHex: '#8E8D8A', pitFloorHex: '#7A7976',
    crateHex: '#457A96', wallSurface: 'salt_crust', floorSurface: 'stone_tile',
  }),
};

// The origin is the footprint center at floor level. With axis 'x', the
// longitudinal (+local Z) axis points along +world X. All outputs stay axis-aligned.
export interface PreaimLandmarkOptions {
  id: string;
  origin: Vec3Tuple;
  axis?: 'x' | 'z';
  surface?: PreaimSurfaceKind;
  accentHex?: string;
}

function landmarkCenter(opts: PreaimLandmarkOptions, [dx, dy, dz]: Vec3Tuple): Vec3Tuple {
  const [x, y, z] = opts.origin;
  return opts.axis === 'x' ? [x + dz, y + dy, z - dx] : [x + dx, y + dy, z + dz];
}

function landmarkPart(opts: PreaimLandmarkOptions, suffix: string, offset: Vec3Tuple,
  size: Vec3Tuple, kind: PreaimBoxKind, visualArchetype: PreaimVisualArchetype,
  solidCover = true, minimapRole?: PreaimBoxSpec['minimapRole']): PreaimBoxSpec {
  const rotated = opts.axis === 'x';
  return {
    id: opts.id + '-' + suffix, kind, visualArchetype, solidCover, minimapRole,
    surface: opts.surface, accentHex: opts.accentHex, center: landmarkCenter(opts, offset),
    size: rotated ? [size[2], size[1], size[0]] : size,
  };
}

export interface PreaimPortalOptions extends PreaimLandmarkOptions {
  openingWidth?: number;
  wallWidth?: number;
  clearance?: number;
  depth?: number;
  thickness?: number;
}

function portal(opts: PreaimPortalOptions, archetype: PreaimVisualArchetype, minimum: number,
  defaultDepth: number, defaultWall: number): PreaimBoxSpec[] {
  const gap = opts.openingWidth ?? 2.4;
  const w = opts.wallWidth ?? defaultWall;
  const h = Math.max(minimum, opts.clearance ?? minimum);
  const d = opts.depth ?? defaultDepth;
  const t = opts.thickness ?? 0.28;
  return [
    landmarkPart(opts, 'left', [-(gap + w) / 2, h / 2, 0], [w, h, d], 'wall', archetype),
    landmarkPart(opts, 'right', [(gap + w) / 2, h / 2, 0], [w, h, d], 'wall', archetype),
    landmarkPart(opts, 'lintel', [0, h + t / 2, 0], [gap + 2 * w, t, d], 'trim', 'roof_slab', true, 'roof'),
  ];
}

export function createArchwayPortalBoxes(opts: PreaimPortalOptions): PreaimBoxSpec[] {
  return portal(opts, 'archway_frame', 2.35, 0.65, 1);
}

export function createHollowTubeContainerBoxes(opts: PreaimPortalOptions): PreaimBoxSpec[] {
  return portal({ surface: 'container', ...opts }, 'container_wall', 2.35, 5, 0.16);
}

export function createSteppedPyramidBoxes(opts: PreaimLandmarkOptions & {
  width?: number; height?: number;
}): PreaimBoxSpec[] {
  const w = opts.width ?? 2.8;
  const tier = (opts.height ?? 3.2) / 3;
  return [1, 5 / 7, 3 / 7].map((scale, i) => landmarkPart(opts, 'tier-' + (i + 1),
    [0, tier * (i + 0.5), 0], [w * scale, tier, w * scale], 'pillar', 'stepped_monument'));
}

export function createVehicleTruckBoxes(opts: PreaimLandmarkOptions): PreaimBoxSpec[] {
  const bed = PREAIM_HEAD_GLITCH_WALL_HEIGHT;
  return [
    landmarkPart(opts, 'cab', [0, 1.225, -1.6], [2.2, 2.45, 1.8], 'crate', 'vehicle_truck'),
    landmarkPart(opts, 'flatbed', [0, bed / 2, 0.9], [2.2, bed, 3.2], 'head_glitch', 'vehicle_truck'),
    ...[-1.6, 1.6].map((z, i) => landmarkPart(opts, 'wheels-' + i, [0, 0.24, z],
      [2.2, 0.48, 0.64], 'trim', 'vehicle_truck', false, 'hidden')),
  ];
}

export function octagonalCut(width: number, depth: number): number {
  return Math.min(width, depth) * (1 - Math.SQRT1_2);
}

export function createOctagonalPillarBoxes(opts: PreaimLandmarkOptions & {
  width?: number; height?: number;
}): PreaimBoxSpec[] {
  const w = opts.width ?? 3;
  const h = opts.height ?? 4;
  return [landmarkPart(opts, 'core', [0, h / 2, 0], [w, h, w], 'pillar', 'octagonal_column')];
}

// Three continuous walls and a centered doorway at the +local Z end.
export function createEnclosedRoomBoxes(opts: PreaimLandmarkOptions & {
  width?: number; depth?: number; height?: number; openingWidth?: number; thickness?: number;
}): { boxes: PreaimBoxSpec[]; roofRects: PreaimRoofRectSpec[] } {
  const w = opts.width ?? 5, d = opts.depth ?? 5;
  const h = Math.max(2.35, opts.height ?? 3.2), t = opts.thickness ?? 0.25;
  const gap = opts.openingWidth ?? 2.4;
  const boxes = [
    landmarkPart(opts, 'back', [0, h / 2, -(d - t) / 2], [w, h, t], 'wall', 'default'),
    ...[-1, 1].map(sign => landmarkPart(opts, 'side-' + sign, [sign * (w - t) / 2, h / 2, 0],
      [t, h, d], 'wall', 'default')),
  ];
  const front = landmarkCenter(opts, [0, 0, (d - t) / 2]);
  boxes.push(...createArchwayPortalBoxes({
    ...opts, origin: front, openingWidth: gap,
    wallWidth: (w - gap) / 2, depth: t, clearance: 2.35, thickness: h - 2.35
  }).filter(b => b.size[1] > 0));
  const [x, y, z] = opts.origin;
  const [width, depth] = opts.axis === 'x' ? [d, w] : [w, d];
  return {
    boxes, roofRects: [{
      id: opts.id + '-roof', xRange: [x - width / 2, x + width / 2],
      zRange: [z - depth / 2, z + depth / 2], bottomY: y + h, thickness: t, surface: opts.surface,
      accentHex: opts.accentHex
    }]
  };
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

export function isWalkableTopBoxSpec(spec: PreaimBoxSpec): boolean {
  if (!isSolidCoverBox(spec)) return false;
  if (spec.minimapRole === 'roof' || spec.id.endsWith('-lintel') || spec.visualArchetype === 'roof_slab') {
    return false;
  }
  return (
    spec.kind === 'crate' ||
    spec.kind === 'radianite' ||
    spec.kind === 'head_glitch' ||
    spec.kind === 'platform'
  );
}

type FloorTerrain = Pick<PreaimMapRoute, 'baseFloorY' | 'floorZones' | 'ramps' | 'carvedFloorOnly'>;
type FloorSurface = PreaimFloorZoneSpec | PreaimRampSpec;
type Rect = Pick<PreaimFloorZoneSpec, 'xRange' | 'zRange' | 'yawRad'>;

function localPoint(rect: Rect, x: number, z: number) {
  if (!rect.yawRad) return { x, z };
  const cx = (rect.xRange[0] + rect.xRange[1]) / 2, cz = (rect.zRange[0] + rect.zRange[1]) / 2;
  const c = Math.cos(rect.yawRad), s = Math.sin(rect.yawRad);
  return { x: cx + (x - cx) * c - (z - cz) * s, z: cz + (x - cx) * s + (z - cz) * c };
}

export function floorRectContains(rect: Rect, x: number, z: number, tolerance = 1e-8) {
  const p = localPoint(rect, x, z);
  return p.x >= rect.xRange[0] - tolerance && p.x <= rect.xRange[1] + tolerance &&
    p.z >= rect.zRange[0] - tolerance && p.z <= rect.zRange[1] + tolerance;
}

function elevation(surface: FloorSurface, x: number, z: number) {
  if ('elevationY' in surface) return surface.elevationY;
  const [lo, hi] = surface.slopeAxis === 'x' ? surface.xRange : surface.zRange;
  const along = localPoint(surface, x, z)[surface.slopeAxis];
  return surface.yAtMin + (hi > lo ? (along - lo) / (hi - lo) : 0) * (surface.yAtMax - surface.yAtMin);
}

function layerSurfaces(route: FloorTerrain, x: number, z: number) {
  const layers = new Map<number, FloorSurface>();
  for (const zone of route.floorZones) {
    if ((!route.carvedFloorOnly || walkable(zone)) && floorRectContains(zone, x, z)) layers.set(zone.layer ?? 0, zone);
  }
  for (let i = route.ramps.length - 1; i >= 0; i--) {
    const ramp = route.ramps[i];
    if (floorRectContains(ramp, x, z)) layers.set(ramp.layer ?? 0, ramp);
  }
  return layers;
}

function walkable(surface: FloorSurface) {
  return !('walkable' in surface && surface.walkable === false);
}

export function minWalkableFloorY(route: FloorTerrain) {
  let min = route.carvedFloorOnly ? Infinity : route.baseFloorY;
  for (const zone of route.floorZones) if (walkable(zone)) min = Math.min(min, zone.elevationY);
  for (const ramp of route.ramps) min = Math.min(min, ramp.yAtMin, ramp.yAtMax);
  return Number.isFinite(min) ? min : route.baseFloorY;
}

function selectFloorSurface(layers: Map<number, FloorSurface>, x: number, z: number, refFootY?: number) {
  let selected: FloorSurface | undefined;
  let bestLayer = Infinity, bestY = -Infinity;
  for (const [layer, surface] of layers) {
    if (!walkable(surface)) continue;
    const y = elevation(surface, x, z);
    if (refFootY === undefined ? layer < bestLayer : y <= refFootY + PREAIM_STEP_UP_HEIGHT + 0.04 && y > bestY) {
      selected = surface;
      bestLayer = layer;
      bestY = y;
    }
  }
  return selected;
}

export function getPreaimFloorSurface(route: FloorTerrain, x: number, z: number, refFootY?: number) {
  const layers = layerSurfaces(route, x, z);
  const selected = selectFloorSurface(layers, x, z, refFootY);
  // Legacy static queries expose the authored pit bottom, including its walkability flag.
  return selected ?? (!route.carvedFloorOnly && refFootY === undefined ? layers.get(0) : undefined);
}

export function hasWalkableFloorAt(route: FloorTerrain, x: number, z: number) {
  const surfaces = layerSurfaces(route, x, z);
  return [...surfaces.values()].some(walkable) || (!route.carvedFloorOnly && !surfaces.has(0));
}

export function getFloorElevationAt(route: FloorTerrain, x: number, z: number, refFootY?: number) {
  const layers = layerSurfaces(route, x, z);
  const surface = selectFloorSurface(layers, x, z, refFootY);
  if (surface) {
    const y = elevation(surface, x, z);
    return Math.abs(y) < 1e-12 ? 0 : y;
  }
  if (!route.carvedFloorOnly) {
    const cutout = layers.get(0);
    if (cutout && !walkable(cutout)) return elevation(cutout, x, z);
  }
  return route.carvedFloorOnly && refFootY !== undefined ? minWalkableFloorY(route) - 10 : route.baseFloorY;
}

/**
 * Computes attacker standing/crouching 3D eye coordinate on a route at horizontal `(x, z)`.
 */
export function getPlayerEyeAt(
  route: FloorTerrain,
  x: number,
  z: number,
  crouched = false,
  refFootY?: number,
): { x: number; y: number; z: number } {
  const floorY = getFloorElevationAt(route, x, z, refFootY);
  return {
    x,
    y: floorY + (crouched ? PREAIM_PLAYER_CROUCH_EYE_HEIGHT : PREAIM_PLAYER_EYE_HEIGHT),
    z,
  };
}

function legacyVoidBarriers(route: PreaimMapRoute): AabbBox[] {
  const barriers: AabbBox[] = [];
  const surfaces = [...route.floorZones, ...route.ramps];
  for (const zone of route.floorZones) {
    if (zone.walkable !== false) continue;
    const cuts = (axis: 'xRange' | 'zRange') => {
      const [lo, hi] = zone[axis];
      return [...new Set([lo, hi, ...surfaces.flatMap(s => s[axis]).filter(v => lo < v && v < hi)])]
        .sort((a, b) => a - b);
    };
    const xs = cuts('xRange'), zs = cuts('zRange');
    for (let i = 1; i < xs.length; i++) {
      for (let j = 1; j < zs.length; j++) {
        if (layerSurfaces(route, (xs[i - 1] + xs[i]) / 2, (zs[j - 1] + zs[j]) / 2).get(zone.layer ?? 0) !== zone) continue;
        barriers.push({
          min: { x: xs[i - 1], y: -Infinity, z: zs[j - 1] },
          max: { x: xs[i], y: Infinity, z: zs[j] },
        });
      }
    }
  }
  return barriers;
}

function coverBox(center: Vec3Tuple, size: Vec3Tuple, yawRad = 0, cut?: number, walkableTop?: boolean): AabbBox {
  const [x, y, z] = center;
  const hx = size[0] / 2, hy = size[1] / 2, hz = size[2] / 2;
  const rotated = Math.abs(yawRad) > 1e-6;
  const c = rotated ? Math.abs(Math.cos(yawRad)) : 1, s = rotated ? Math.abs(Math.sin(yawRad)) : 0;
  const ex = c * hx + s * hz, ez = s * hx + c * hz;
  return {
    min: { x: x - ex, y: y - hy, z: z - ez }, max: { x: x + ex, y: y + hy, z: z + ez },
    ...(rotated && { center: { x, y, z }, halfSize: { x: hx, y: hy, z: hz }, yawRad }),
    ...(cut && { octagonalCut: cut }),
    ...(walkableTop && { walkableTop: true }),
  };
}

export function floorSlabBottom(route: FloorTerrain, zone: PreaimFloorZoneSpec) {
  if (zone.slabThickness !== undefined && zone.slabThickness > 0) return zone.elevationY - zone.slabThickness;
  if (zone.elevationY > route.baseFloorY + 0.01) return route.baseFloorY;
  if (route.carvedFloorOnly && zone.walkable !== false) return zone.elevationY - 0.16;
  return undefined;
}

function slabBox(rect: Rect, bottom: number, top: number): AabbBox {
  if (Math.abs(rect.yawRad ?? 0) <= 1e-6) {
    return { min: { x: rect.xRange[0], y: bottom, z: rect.zRange[0] },
      max: { x: rect.xRange[1], y: top, z: rect.zRange[1] } };
  }
  return coverBox([(rect.xRange[0] + rect.xRange[1]) / 2, (top + bottom) / 2, (rect.zRange[0] + rect.zRange[1]) / 2],
    [rect.xRange[1] - rect.xRange[0], top - bottom, rect.zRange[1] - rect.zRange[0]], rect.yawRad);
}

function boundedSurfaces(route: PreaimMapRoute) {
  return [...route.floorZones, ...route.ramps].map(surface => {
    const [x0, x1] = surface.xRange, [z0, z1] = surface.zRange;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const yaw = surface.yawRad ?? 0;
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    const hx = (c * (x1 - x0) + s * (z1 - z0)) / 2;
    const hz = (s * (x1 - x0) + c * (z1 - z0)) / 2;
    return { surface, minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
  });
}

/** Clip a segment parameterized by center + tangent * t to an oriented floor rectangle. */
export function clipFloorEdge(rect: Rect, x: number, z: number, tx: number, tz: number,
  half: number, tolerance = 1e-8): [number, number] | undefined {
  const start = localPoint(rect, x, z), next = localPoint(rect, x + tx, z + tz);
  let lo = -half, hi = half;
  for (const axis of ['x', 'z'] as const) {
    const delta = next[axis] - start[axis];
    const [min, max] = axis === 'x' ? rect.xRange : rect.zRange;
    if (Math.abs(delta) < 1e-8) {
      if (start[axis] < min - tolerance || start[axis] > max + tolerance) return;
    } else {
      const a = (min - start[axis]) / delta, b = (max - start[axis]) / delta;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    }
  }
  if (hi > lo) return [lo, hi];
}

// Partition each oriented edge at every neighbor's footprint and height transitions.
// This preserves narrow openings and rotated seams without a fixed spatial sampling grid.
function visitEdges(route: PreaimMapRoute, neighbors: ReturnType<typeof boundedSurfaces>, surface: FloorSurface, probe: number, visit: (
  center: Vec3Tuple, width: number, depth: number, outside: { x: number; z: number }, heightSpan: number
) => void, extraCutRects: ReadonlyArray<Rect & { minX: number; maxX: number; minZ: number; maxZ: number }> = []) {
  const yaw = surface.yawRad ?? 0, c = Math.cos(yaw), s = Math.sin(yaw);
  const cx = (surface.xRange[1] + surface.xRange[0]) / 2, cz = (surface.zRange[1] + surface.zRange[0]) / 2;
  const hx = surface.xRange[1] - cx, hz = surface.zRange[1] - cz;
  const margin = Math.max(Math.abs(probe), 0.05) + 0.05;
  for (const alongX of [true, false]) {
    for (const sign of [-1, 1]) {
      const nx = sign * (alongX ? s : c), nz = sign * (alongX ? c : -s);
      const tx = alongX ? c : s, tz = alongX ? -s : c;
      const half = alongX ? hx : hz, offset = alongX ? hz : hx;
      const ex = cx + nx * offset, ez = cz + nz * offset;
      const cuts = new Set([-half, half]);
      const cutAt = (value: number) => { if (value > -half && value < half) cuts.add(value); };
      const edgeSlope = elevation(surface, ex + tx, ez + tz) - elevation(surface, ex, ez);
      const extentX = Math.abs(tx) * half + margin, extentZ = Math.abs(tz) * half + margin;
      const minX = ex - extentX, maxX = ex + extentX, minZ = ez - extentZ, maxZ = ez + extentZ;
      for (const rect of extraCutRects) {
        if (rect.maxX < minX || rect.minX > maxX || rect.maxZ < minZ || rect.minZ > maxZ) continue;
        for (const gap of [probe, -0.0001]) {
          const interval = clipFloorEdge(rect, ex + nx * gap, ez + nz * gap, tx, tz, half);
          if (interval) { cutAt(interval[0]); cutAt(interval[1]); }
        }
      }
      for (const bounds of neighbors) {
        if (bounds.maxX < minX || bounds.minX > maxX || bounds.maxZ < minZ || bounds.minZ > maxZ) continue;
        const neighbor = bounds.surface;
        for (const gap of [probe, -0.0001]) {
          const px = ex + nx * gap, pz = ez + nz * gap;
          const interval = clipFloorEdge(neighbor, px, pz, tx, tz, half);
          if (!interval) continue;
          const [lo, hi] = interval;
          cutAt(lo);
          cutAt(hi);
          if (gap !== probe) continue;
          const y = elevation(neighbor, px, pz);
          const slope = elevation(neighbor, px + tx, pz + tz) - y - edgeSlope;
          if (Math.abs(slope) > 1e-8) {
            const diff = y - elevation(surface, ex, ez);
            const t = (PREAIM_STEP_UP_HEIGHT - diff) / slope;
            if (lo < t && t < hi) cutAt(t);
          }
        }
      }
      const splits = [...cuts].sort((a, b) => a - b);
      for (let i = 1; i < splits.length; i++) {
        const length = splits[i] - splits[i - 1];
        if (length < 1e-7) continue;
        const t = (splits[i] + splits[i - 1]) / 2;
        const x = ex + tx * t, z = ez + tz * t, y = elevation(surface, x, z);
        if (layerSurfaces(route, x - nx * 0.0001, z - nz * 0.0001).get(surface.layer ?? 0) !== surface) continue;
        visit([x + nx * 0.04, y, z + nz * 0.04], alongX ? length : 0.08, alongX ? 0.08 : length,
          { x: x + nx * probe, z: z + nz * probe }, Math.abs(edgeSlope * length));
      }
    }
  }
}

const routeStepWalls = new WeakMap<PreaimMapRoute, readonly AabbBox[]>();
export function computeFloorStepWallBoxes(route: PreaimMapRoute): AabbBox[] {
  const cached = routeStepWalls.get(route);
  if (cached) return cached.slice();
  const neighbors = boundedSurfaces(route);
  const walls: AabbBox[] = [];
  for (const zone of route.floorZones) {
    if (route.carvedFloorOnly ? (zone.layer ?? 0) !== 0 || !walkable(zone) : zone.elevationY >= route.baseFloorY - 0.01) continue;
    visitEdges(route, neighbors, zone, 0.0001, ([x, y, z], w, d, outside) => {
      const neighbor = layerSurfaces(route, outside.x, outside.z).get(0);
      if (neighbor && 'slopeAxis' in neighbor) return;
      if (route.carvedFloorOnly && (!neighbor || !walkable(neighbor))) return;
      const nextY = neighbor?.elevationY ?? route.baseFloorY;
      const top = route.carvedFloorOnly ? nextY : Math.min(route.baseFloorY, nextY);
      if (top - y > (route.carvedFloorOnly ? 0.08 : 0.000001)) {
        walls.push(coverBox([x, (top + y) / 2, z], [w, top - y, d], zone.yawRad));
      }
    });
  }
  routeStepWalls.set(route, walls);
  return walls.slice();
}

interface VoidBarrier extends AabbBox {
  ramp?: PreaimRampSpec;
}

export function rampEdgeHeightAt(ramp: PreaimRampSpec, x: number, z: number) {
  return Math.max(Math.min(ramp.yAtMin, ramp.yAtMax),
    Math.min(Math.max(ramp.yAtMin, ramp.yAtMax), elevation(ramp, x, z)));
}

const routeRims = new WeakMap<PreaimMapRoute, readonly VoidBarrier[]>();
export function getPreaimVoidBarriers(route: PreaimMapRoute): readonly VoidBarrier[] {
  const cached = routeRims.get(route);
  if (cached) return cached;
  const rims: VoidBarrier[] = route.carvedFloorOnly ? [] : legacyVoidBarriers(route);
  if (route.carvedFloorOnly && !route.hasOpenChasm) {
    const neighbors = boundedSurfaces(route);
    const walkableBoxes = route.boxes.filter(isWalkableTopBoxSpec).map(b => {
      const aabb = coverBox(b.center, b.size, b.yawRad,
        b.visualArchetype === 'octagonal_column' ? octagonalCut(b.size[0], b.size[2]) : undefined, true);
      const [cx, , cz] = b.center;
      const [w, , d] = b.size;
      return {
        aabb,
        rect: {
          xRange: [cx - w / 2, cx + w / 2] as const,
          zRange: [cz - d / 2, cz + d / 2] as const,
          yawRad: b.yawRad,
          minX: aabb.min.x, maxX: aabb.max.x, minZ: aabb.min.z, maxZ: aabb.max.z,
        },
      };
    });
    const boxCutRects = walkableBoxes.map(b => b.rect);
    for (const { surface } of neighbors) {
      if (!walkable(surface)) continue;
      visitEdges(route, neighbors, surface, 0.06, ([x, y, z], w, d, outside, heightSpan) => {
        const bottom = y - 0.25 - heightSpan / 2;
        let top = y + 2.55 + heightSpan / 2;
        for (const other of layerSurfaces(route, outside.x, outside.z).values()) {
          if (!walkable(other)) continue;
          const otherY = elevation(other, outside.x, outside.z);
          if (otherY - y <= PREAIM_STEP_UP_HEIGHT) return;
          // Guard the rise from below while leaving the upper landing clear for descent.
          top = Math.min(top, otherY);
        }
        for (const { aabb: box } of walkableBoxes) {
          if (box.min.y > y + PREAIM_STEP_UP_HEIGHT + 0.1 || box.max.y <= y) continue;
          if (coverFootprintDistance(box, outside.x, outside.z) <= 0.04) {
            if (box.max.y - y <= PREAIM_STEP_UP_HEIGHT) return;
            top = Math.min(top, box.max.y);
          }
        }
        if (top <= bottom + 0.05 || top <= y + 0.02) return;
        rims.push({ ...coverBox([x, (bottom + top) / 2, z], [w, top - bottom, d], surface.yawRad),
          ...(heightSpan > 1e-8 && 'slopeAxis' in surface && { ramp: surface }) });
      }, boxCutRects);
    }
  }
  routeRims.set(route, rims);
  return rims;
}

export function computeBoxAndFloorSlabs(route: PreaimMapRoute): AabbBox[] {
  const boxes = route.boxes.filter(isSolidCoverBox).map(b => coverBox(b.center, b.size, b.yawRad,
    b.visualArchetype === 'octagonal_column' ? octagonalCut(b.size[0], b.size[2]) : undefined,
    isWalkableTopBoxSpec(b)));
  for (const zone of route.floorZones) {
    const bottom = floorSlabBottom(route, zone);
    if (bottom !== undefined) boxes.push(slabBox(zone, bottom, zone.elevationY));
  }
  return boxes;
}

/**
 * Resolves the highest standable support Y at `(x, z)` combining walkable floorZones/ramps
 * with walkable crate, platform, and low-cover box tops that have clear vertical headroom.
 */
export function getPreaimSupportElevationAt(
  route: PreaimMapRoute,
  x: number,
  z: number,
  refFootY?: number,
  clearanceHeight = 1.66,
  climbAllowance = PREAIM_STEP_UP_HEIGHT + 0.04,
  coverBoxes?: readonly AabbLike[],
  supportMargin = PREAIM_PLAYER_RADIUS - 0.07,
): number {
  let bestY = getFloorElevationAt(route, x, z, refFootY);
  const boxes = coverBoxes ?? computeRouteCoverBoxes(route);
  const ceilingY = route.arenaBounds.ceilingY;
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (!box.walkableTop) continue;
    const topY = box.max.y;
    if (topY <= bestY) continue;
    if (refFootY !== undefined && topY > refFootY + climbAllowance) continue;
    if (topY + clearanceHeight > ceilingY + 1e-4) continue;
    if (coverFootprintDistance(box, x, z) > supportMargin) continue;
    let blockedAbove = false;
    for (let j = 0; j < boxes.length; j++) {
      if (i === j) continue;
      const other = boxes[j];
      if (other.max.y <= topY + 0.06 || other.min.y >= topY + clearanceHeight) continue;
      if (coverFootprintDistance(other, x, z) < 0.2) {
        blockedAbove = true;
        break;
      }
    }
    if (!blockedAbove) bestY = topY;
  }
  return Math.abs(bestY) < 1e-12 ? 0 : bestY;
}

const routeCover = new WeakMap<PreaimMapRoute, readonly AabbBox[]>();
export function computeRouteCoverBoxes(route: PreaimMapRoute): AabbBox[] {
  const cached = routeCover.get(route);
  if (cached) return cached.slice();
  const boxes = computeBoxAndFloorSlabs(route);
  boxes.push(...computeFloorStepWallBoxes(route));
  for (const roof of route.roofRects ?? []) {
    if (roof.solidCover !== false) boxes.push(slabBox(roof, roof.bottomY, roof.bottomY + (roof.thickness ?? 0.24)));
  }
  routeCover.set(route, boxes);
  return boxes.slice();
}

const RAD_TO_DEG = 180 / Math.PI;

// ============================================================================
// Pure Coordinate & Geometry Helpers
// ============================================================================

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

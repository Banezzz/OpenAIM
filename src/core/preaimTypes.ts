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
  /** Distance trimmed along each axis at an octagonal footprint corner. */
  readonly octagonalCut?: number;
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

// Clip a parametric line against the three axial slabs and any chamfer planes.
// A ray starting inside cover hits its exit face, as THREE.Ray.intersectBox does.
export function coverIntersectionParameter(
  origin: AabbLike['min'], dx: number, dy: number, dz: number, box: AabbLike,
  tMin = -Infinity, tMax = Infinity,
): number | null {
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
  id: string;
  kind: PreaimBoxKind;
  /** World-space center [x, y, z] in meters. */
  center: Vec3Tuple;
  /** World-space dimensions [widthX, heightY, depthZ] in meters. */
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

export const PREAIM_BIOMES: Record<PreaimMapId, PreaimBiomeProfile> = {
  ascent: {
    environment: 'open_sky', skyHex: '#7BB6E8', fogHex: '#B9CCDC', fogNear: 52, fogFar: 155,
    sunHex: '#FFF3D9', sunIntensity: 1.18, hemiSkyHex: '#B9CCDC', hemiGroundHex: '#5C6773',
    floorHex: '#5C6773', pitFloorHex: '#414D59', wallHex: '#C9BBA6', secondaryWallHex: '#9A5B47',
    trimHex: '#334155', crateHex: '#14B8A6', wallSurface: 'plaster', floorSurface: 'stone_tile',
  },
  bind: {
    environment: 'open_sky', skyHex: '#D8B88A', fogHex: '#D2BCA0', fogNear: 52, fogFar: 155,
    sunHex: '#FFE2BB', sunIntensity: 1.18, hemiSkyHex: '#D2BCA0', hemiGroundHex: '#7A654E',
    floorHex: '#7A654E', pitFloorHex: '#514437', wallHex: '#C49E72', secondaryWallHex: '#A47852',
    trimHex: '#5C3D28', crateHex: '#D97706', wallSurface: 'sandstone', floorSurface: 'sandstone',
  },
  haven: {
    environment: 'open_sky', skyHex: '#8AB4D8', fogHex: '#B4C7D1', fogNear: 52, fogFar: 155,
    sunHex: '#FFF0D5', sunIntensity: 1.18, hemiSkyHex: '#B4C7D1', hemiGroundHex: '#59626A',
    floorHex: '#59626A', pitFloorHex: '#424D54', wallHex: '#AEB6BF', secondaryWallHex: '#7C5338',
    trimHex: '#27323F', crateHex: '#0D9488', wallSurface: 'plaster', floorSurface: 'stone_tile',
  },
  split: {
    environment: 'open_sky', skyHex: '#7FA2C4', fogHex: '#ABC0D0', fogNear: 52, fogFar: 155,
    sunHex: '#E8F4FF', sunIntensity: 1.18, hemiSkyHex: '#ABC0D0', hemiGroundHex: '#464E59',
    floorHex: '#464E59', pitFloorHex: '#323A44', wallHex: '#8E97A2', secondaryWallHex: '#475569',
    trimHex: '#06B6D4', crateHex: '#0284C7', wallSurface: 'concrete', floorSurface: 'stone_tile',
  },
  icebox: {
    environment: 'indoor_hangar', skyHex: '#9BBBD4', fogHex: '#B4CADE', fogNear: 52, fogFar: 155,
    sunHex: '#E6F3FF', sunIntensity: 1.18, hemiSkyHex: '#B4CADE', hemiGroundHex: '#8A99A8',
    floorHex: '#8A99A8', pitFloorHex: '#5F7184', wallHex: '#64748B', secondaryWallHex: '#8A97A8',
    trimHex: '#EA580C', crateHex: '#EAB308', wallSurface: 'metal', floorSurface: 'concrete',
  },
  breeze: {
    environment: 'open_sky', skyHex: '#67B7E1', fogHex: '#A5D3DE', fogNear: 52, fogFar: 155,
    sunHex: '#FFF5D5', sunIntensity: 1.18, hemiSkyHex: '#A5D3DE', hemiGroundHex: '#6B7C85',
    floorHex: '#6B7C85', pitFloorHex: '#365968', wallHex: '#CFC6B4', secondaryWallHex: '#A89B84',
    trimHex: '#995F45', crateHex: '#0EA5E9', wallSurface: 'sandstone', floorSurface: 'stone_tile',
  },
  fracture: {
    environment: 'open_sky', skyHex: '#89B0D3', fogHex: '#C4BEAB', fogNear: 52, fogFar: 155,
    sunHex: '#FFE8C8', sunIntensity: 1.18, hemiSkyHex: '#C4BEAB', hemiGroundHex: '#525B66',
    floorHex: '#525B66', pitFloorHex: '#39434C', wallHex: '#949BA4', secondaryWallHex: '#9E6349',
    trimHex: '#484E56', crateHex: '#F97316', wallSurface: 'concrete', floorSurface: 'metal',
  },
  pearl: {
    environment: 'open_sky', skyHex: '#4FA3B8', fogHex: '#86B2BC', fogNear: 52, fogFar: 155,
    sunHex: '#D1F4FF', sunIntensity: 1.18, hemiSkyHex: '#86B2BC', hemiGroundHex: '#57636E',
    floorHex: '#57636E', pitFloorHex: '#384B57', wallHex: '#B8B5AA', secondaryWallHex: '#2D6A8E',
    trimHex: '#326081', crateHex: '#14B8A6', wallSurface: 'plaster', floorSurface: 'stone_tile',
  },
  lotus: {
    environment: 'open_sky', skyHex: '#B7C49E', fogHex: '#BCC7A4', fogNear: 52, fogFar: 155,
    sunHex: '#FFEAC7', sunIntensity: 1.18, hemiSkyHex: '#BCC7A4', hemiGroundHex: '#5E584E',
    floorHex: '#5E584E', pitFloorHex: '#474338', wallHex: '#AD7456', secondaryWallHex: '#6E785F',
    trimHex: '#445544', crateHex: '#10B981', wallSurface: 'sandstone', floorSurface: 'stone_tile',
  },
  sunset: {
    environment: 'open_sky', skyHex: '#D98A6C', fogHex: '#D6AA96', fogNear: 52, fogFar: 155,
    sunHex: '#FFD1AE', sunIntensity: 1.18, hemiSkyHex: '#D6AA96', hemiGroundHex: '#555963',
    floorHex: '#555963', pitFloorHex: '#3E404B', wallHex: '#B59886', secondaryWallHex: '#8F5849',
    trimHex: '#624459', crateHex: '#F43F5E', wallSurface: 'plaster', floorSurface: 'concrete',
  },
  abyss: {
    environment: 'cavern', skyHex: '#16202C', fogHex: '#263647', fogNear: 52, fogFar: 135,
    sunHex: '#DEB989', sunIntensity: 0.95, hemiSkyHex: '#263647', hemiGroundHex: '#2D3846',
    floorHex: '#2D3846', pitFloorHex: '#141D26', wallHex: '#475569', secondaryWallHex: '#697484',
    trimHex: '#D97706', crateHex: '#BF883D', wallSurface: 'basalt', floorSurface: 'basalt',
  },
  corrode: {
    environment: 'open_sky', skyHex: '#8FA6BC', fogHex: '#B7BFC4', fogNear: 52, fogFar: 155,
    sunHex: '#F1E6D1', sunIntensity: 1.18, hemiSkyHex: '#B7BFC4', hemiGroundHex: '#6D737A',
    floorHex: '#6D737A', pitFloorHex: '#484E54', wallHex: '#AFA99E', secondaryWallHex: '#8C463E',
    trimHex: '#E11D48', crateHex: '#BA6356', wallSurface: 'brick', floorSurface: 'salt_crust',
  },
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
      ...(b.visualArchetype === 'octagonal_column' && { octagonalCut: octagonalCut(b.size[0], b.size[2]) }),
      min: { x: b.center[0] - hx, y: b.center[1] - hy, z: b.center[2] - hz },
      max: { x: b.center[0] + hx, y: b.center[1] + hy, z: b.center[2] + hz },
    });
  }
  for (const zone of route.floorZones) {
    if (zone.elevationY <= route.baseFloorY + 0.01) continue;
    out.push({
      min: { x: zone.xRange[0], y: route.baseFloorY, z: zone.zRange[0] },
      max: { x: zone.xRange[1], y: zone.elevationY, z: zone.zRange[1] },
    });
  }
  return out;
}

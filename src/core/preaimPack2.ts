import type { AppLanguage } from './types';
import type {
  PreaimSide,
  Vec3Tuple,
  PreaimFloorZoneSpec,
  PreaimRampSpec,
  PreaimRoofRectSpec,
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
  PreaimSide,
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
  createArchwayPortalBoxes,
  createHollowTubeContainerBoxes,
  createOctagonalPillarBoxes,
  createSteppedPyramidBoxes,
  createEnclosedRoomBoxes,
  PREAIM_PLAYER_EYE_HEIGHT,
  PREAIM_PLAYER_CROUCH_EYE_HEIGHT,
  PREAIM_BOT_STANDING_HEAD_OFFSET,
  PREAIM_BOT_CROUCH_HEAD_OFFSET,
} from './preaimTypes';
export {
  PREAIM_PLAYER_EYE_HEIGHT,
  PREAIM_PLAYER_CROUCH_EYE_HEIGHT,
  PREAIM_BOT_STANDING_HEAD_OFFSET,
  PREAIM_BOT_CROUCH_HEAD_OFFSET,
  PREAIM_HEAD_GLITCH_WALL_HEIGHT,
  PREAIM_PLAYER_RADIUS,
} from './preaimTypes';

export type PreaimPack2MapId = 'split' | 'icebox' | 'breeze';

export type PreaimPack2RouteId =
  | 'split-a-attack'
  | 'split-b-defense'
  | 'icebox-a-attack'
  | 'icebox-b-defense'
  | 'breeze-a-attack'
  | 'breeze-b-defense';

export interface PreaimShardMapMeta extends PreaimMapMeta {
  id: PreaimPack2MapId;
  routeIds: readonly PreaimPack2RouteId[];
}

export interface PreaimShardRoute extends PreaimMapRoute {
  id: PreaimPack2RouteId;
  mapId: PreaimPack2MapId;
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

export function getFloorElevationAt(route: Pick<PreaimMapRoute, 'baseFloorY' | 'ramps' | 'floorZones'>, x: number, z: number): number {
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

function createPerimeterWalls(prefix: string, bounds: PreaimArenaBounds, h: number): PreaimBoxSpec[] {
  const w = bounds.xMax - bounds.xMin;
  const d = bounds.zMax - bounds.zMin;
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

type Span = readonly [number, number];
type FloorPoint = readonly [x: number, z: number];
type Geometry = Pick<PreaimShardRoute, 'floorZones' | 'ramps' | 'boxes' | 'roofRects'>;

// Solid dimensions are authored at the base, the same reference as floors, bots and portals.
function block(id: string, kind: PreaimBoxSpec['kind'], base: Vec3Tuple, size: Vec3Tuple,
  surface: PreaimBoxSpec['surface'],
  details: Pick<PreaimBoxSpec, 'visualArchetype' | 'accentHex' | 'solidCover' |
    'minimapRole' | 'labelZh' | 'labelEn'> = {}): PreaimBoxSpec {
  return { id, kind, center: [base[0], base[1] + size[1] / 2, base[2]], size, surface, ...details };
}

function zone(id: string, xRange: Span, zRange: Span, elevationY: number,
  surfaceHex: string): PreaimFloorZoneSpec {
  return { id, xRange, zRange, elevationY, walkable: true, surfaceHex };
}

function ramp(id: string, slopeAxis: 'x' | 'z', xRange: Span, zRange: Span,
  yAtMin: number, yAtMax: number): PreaimRampSpec {
  return { id, slopeAxis, xRange, zRange, yAtMin, yAtMax };
}

function roof(id: string, xRange: Span, zRange: Span, bottomY: number,
  surface: PreaimRoofRectSpec['surface']): PreaimRoofRectSpec {
  return { id, xRange, zRange, bottomY, surface };
}

function deck(id: string, top: Vec3Tuple, size: Span, surface: PreaimBoxSpec['surface']): PreaimBoxSpec {
  return block(id, 'platform', [top[0], top[1] - 0.24, top[2]], [size[0], 0.24, size[1]], surface,
    { visualArchetype: 'catwalk_deck', minimapRole: 'elevated' });
}

function container(id: string, base: Vec3Tuple, size: Vec3Tuple, accentHex: string): PreaimBoxSpec {
  return block(id, 'crate', base, size, 'container', { visualArchetype: 'container_wall', accentHex });
}

function halfWall(id: string, base: Vec3Tuple, footprint: Span, surface: PreaimBoxSpec['surface']): PreaimBoxSpec {
  return block(id, 'head_glitch', base, [footprint[0], 1.4, footprint[1]], surface, { minimapRole: 'cover' });
}

const splitA: Geometry = {
  floorZones: [
    zone('a-main-paving', [0.6, 5.4], [-9.2, 1], 0, '#586877'),
    zone('a-ramp-landing', [-8.4, -2.4], [-8.6, -6.4], 1.35, '#68768C'),
  ],
  ramps: [ramp('a-ramp', 'z', [-8.4, -2.4], [-6.4, -3.2], 1.35, 0)],
  roofRects: [
    roof('rail-overpass', [-1.2, 7.2], [-10, -8.1], 4.6, 'metal'),
    roof('screens-canopy', [-8.5, -2.2], [-27.4, -23.5], 3.3, 'metal'),
  ],
  boxes: [
    block('station-ticket-kiosk', 'wall', [3.85, 0, 0.75], [2.5, 3.5, 3.4], 'metal',
      { labelZh: '车站售票亭', labelEn: 'Station Tickets', accentHex: '#687988' }),
    block('lobby-station', 'wall', [-1.6, 0, 1.2], [4.4, 4.8, 5.8], 'concrete'),
    block('main-storefront', 'wall', [7.3, 0, -4.1], [3.8, 4.6, 10.2], 'plaster'),
    block('rail-east-abutment', 'wall', [5.2, 0, -9.2], [2.4, 4.6, 2.1], 'concrete'),
    block('rail-west-abutment', 'wall', [-1.25, 0, -9.2], [3.7, 4.6, 2.1], 'concrete'),
    { ...halfWall('ramp-half-wall', [-4.8, 1.35, -6.8], [3.2, 0.42], 'concrete'),
      labelZh: '斜坡半墙', labelEn: 'Ramp Half-Wall' },
    { ...deck('heaven-rafters', [-6.1, 2.6, -18], [5, 9], 'metal'),
      labelZh: '二楼长廊', labelEn: 'Heaven Rafters' },
    block('tower-core', 'wall', [-7.6, 0, -16], [1.8, 5.1, 5], 'concrete'),
    ...createArchwayPortalBoxes({ id: 'screens', origin: [-5.2, 0, -24.2], surface: 'metal', accentHex: '#22D3EE' }),
    block('screens-sign', 'trim', [-5.2, 2.7, -24.2], [3.5, 0.22, 0.7], 'metal', { accentHex: '#A855F7' }),
    block('kingdom-billboard', 'crate', [0.6, 0, -19.4], [3.1, 4, 2.4], 'metal',
      { labelZh: '王国电子广告牌', labelEn: 'Kingdom Billboard', accentHex: '#2563EB' }),
    block('elbow-inner-return', 'wall', [5, 0, -21.8], [1.1, 3.4, 4.1], 'concrete'),
    block('elbow-back-return', 'wall', [6.55, 0, -25], [4.2, 3.4, 0.6], 'concrete'),
    block('elbow-outer-return', 'wall', [8.4, 0, -22.7], [0.5, 3.4, 4.6], 'concrete'),
  ],
};

const splitB: Geometry = {
  floorZones: [zone('ct-landing', [-6.8, -1.4], [1, 5.4], 0.45, '#636E79')],
  ramps: [ramp('ct-alley-slope', 'z', [-6.8, -1.4], [-3, 1], 0, 0.45)],
  roofRects: [
    roof('ct-roof', [-7, -1.2], [-3, 5.4], 3.9, 'metal'),
    roof('alley-roof', [-6.8, 2.4], [-8.4, -3], 3.6, 'metal'),
    roof('mail-roof', [-8.8, -3.8], [-22.5, -12], 5.6, 'wood'),
    roof('garage-roof', [-6.1, -0.7], [-28, -24], 3.5, 'metal'),
  ],
  boxes: [
    block('ct-alley-outer-wall', 'wall', [-7.15, 0, 1.1], [0.5, 3.9, 8.1], 'concrete'),
    block('ct-inner-building', 'wall', [0.75, 0, 0.5], [4.3, 4.2, 7.4], 'concrete'),
    block('alley-west-building', 'wall', [-6, 0, -6.6], [6.1, 4, 6.5], 'plaster'),
    block('alley-east-building', 'wall', [5.8, 0, -5.5], [6.8, 3.8, 6.2], 'concrete'),
    block('back-site-wing', 'wall', [5, 0, -12.7], [1.2, 3.1, 4.1], 'concrete'),
    block('back-site-return', 'wall', [7.6, 0, -16.3], [2.6, 3.2, 0.65], 'concrete'),
    block('b-pillar', 'pillar', [-0.4, 0, -16.8], [1.5, 4.8, 1.5], 'concrete',
      { labelZh: '包点方柱', labelEn: 'B Pillar' }),
    { ...halfWall('new-box', [1.45, 0, -17.7], [1.7, 1.6], 'metal'),
      labelZh: '新箱', labelEn: 'New Box' },
    { ...deck('b-heaven-mail', [-6.3, 2.55, -17.25], [5, 10.5], 'wood'),
      labelZh: '二楼邮件室', labelEn: 'Heaven / Mail' },
    block('mail-stairwell', 'wall', [-8, 0, -18], [1.4, 5.4, 5], 'wood'),
    { ...halfWall('default-radianite', [-5.5, 0, -15.3], [2.5, 1.2], 'metal'),
      visualArchetype: 'radianite_stack', accentHex: '#14B8A6' },
    ...createHollowTubeContainerBoxes({ id: 'garage', origin: [-3.4, 0, -25.8], openingWidth: 3.6,
      wallWidth: 0.7, depth: 4, clearance: 3, surface: 'metal', accentHex: '#334155' }),
  ],
};

const iceboxA: Geometry = {
  floorZones: [
    { ...zone('belt-walkway', [2.8, 9], [-10.2, 1.2], 1.85, '#647F90'),
      labelZh: '传送带', labelEn: 'A Belt' },
    zone('pipes-platform', [-7.8, -4.1], [-14.5, -8.5], 1.85, '#8299A5'),
  ],
  ramps: [
    ramp('belt-ascent', 'z', [2.8, 9], [1.2, 4.6], 1.85, 0),
    ramp('belt-descent', 'z', [2.8, 9], [-15.2, -10.2], 0, 1.85),
  ],
  roofRects: [],
  boxes: [
    block('belt-foundation', 'platform', [5.9, 0, -4.5], [6.19, 1.84, 11.39], 'metal'),
    block('pipes-foundation', 'platform', [-5.95, 0, -11.5], [3.69, 1.84, 5.99], 'metal'),
    block('belt-winch', 'crate', [4.1, 0, 4.125], [2.2, 4.1, 1.75], 'metal',
      { visualArchetype: 'machinery_generator' }),
    container('belt-cargo', [6.9, 1.85, -1.8], [3.8, 3.1, 5.8], '#357A86'),
    container('belt-aft-locker', [4.05, 1.85, -8], [2.4, 2.65, 2.45], '#66858F'),
    { ...halfWall('pipes-guard', [-6, 1.85, -9.3], [3, 0.4], 'metal'),
      labelZh: '管道护栏', labelEn: 'Pipes' },
    deck('nest-platform', [-3.2, 2.4, -13], [2.2, 3.2], 'metal'),
    block('nest-cabin', 'wall', [-3.8, 2.4, -14.1], [1.1, 2.3, 1], 'metal'),
    block('zipline-i-beam', 'trim', [0, 4.8, -10.8], [15.5, 0.24, 0.22], 'metal',
      { solidCover: false, minimapRole: 'hidden', accentHex: '#EAB308' }),
    container('maze-container', [0.15, 0, -11.9], [2.6, 3, 5.8], '#667A89'),
    halfWall('maze-half-wall', [1.7, 0, -16.7], [3.1, 0.65], 'container'),
    container('410-lower', [-0.9, 0, -19.2], [4.5, 2.3, 3], '#526F82'),
    { ...container('410-upper', [-1.45, 2.3, -19.2], [3.2, 2.3, 2.8], '#D6DFDF'),
      labelZh: '四一零号货柜', labelEn: '410' },
    ...createArchwayPortalBoxes({ id: 'screens-exit', origin: [-6.9, 0, -24.3], surface: 'metal' }),
    ...createArchwayPortalBoxes({ id: 'screens-inner-exit', origin: [-7.55, 0, -26.5],
      openingWidth: 2.8, wallWidth: 0.55, surface: 'metal' }),
    block('screens-return', 'wall', [-8.8, 0, -25.7], [0.5, 3, 2.7], 'metal'),
    deck('a-rafters', [5.1, 2.65, -24.3], [6.7, 3.6], 'metal'),
    block('back-generator', 'crate', [5.9, 0, -20.7], [2.3, 2.8, 3], 'metal',
      { visualArchetype: 'machinery_generator', accentHex: '#EA580C' }),
  ],
};

const iceboxB: Geometry = {
  floorZones: [zone('snowman-apron', [2.1, 7.7], [-6.3, 5.3], 0, '#B7CFDA'),
    zone('kitchen-landing', [-9, -7.8], [-17.5, -12], 2.25, '#77909E')],
  ramps: [ramp('kitchen-stairs', 'z', [-9, -7.1], [-12, -6.3], 2.25, 0)],
  roofRects: [roof('kitchen-roof', [-9, -4.7], [-17.5, -12], 5.2, 'metal')],
  boxes: [
    block('snowman-refrigerator', 'crate', [4.25, 0, 0.25], [2.4, 3.4, 3.2], 'metal',
      { visualArchetype: 'machinery_generator' }),
    block('snowman-station', 'wall', [1, 0, 0.4], [3.7, 3.8, 6.4], 'metal'),
    container('snowfield-stores', [6.35, 0, -7.65], [2.9, 2.8, 5.8], '#91ADB7'),
    { ...container('site-container', [-0.9, 0, -14.1], [3.3, 2.5, 5.2], '#137F78'),
      labelZh: '包点双层货柜', labelEn: 'B Site' },
    deck('nest-bridge', [1.4, 2.5, -14.9], [2.9, 2.3], 'metal'),
    container('upper-nest', [-1.5, 2.5, -15.6], [2, 2.4, 1.9], '#208F82'),
    halfWall('default-crate', [1.45, 0, -13.3], [2.3, 1.4], 'container'),
    ...createHollowTubeContainerBoxes({ id: 'under-tube', origin: [-6.45, 0, -14.75],
      openingWidth: 2.6, clearance: 2.25, depth: 5.5 }).filter(part => part.id !== 'under-tube-lintel'),
    { ...deck('kitchen-balcony', [-6.45, 2.25, -14.75], [3.1, 5.5], 'metal'),
      labelZh: '厨房阳台', labelEn: 'Kitchen' },
    block('kitchen-west-wall', 'wall', [-8.1, 2.25, -15.8], [0.3, 2.8, 3.4], 'metal'),
    block('kitchen-rear', 'wall', [-6.5, 2.25, -17.3], [3.2, 2.8, 0.4], 'metal'),
    container('orange-container', [-5.4, 0, -19.6], [4, 2.65, 2.5], '#FB923C'),
    // Stagger the three bays along the snowfield diagonal. Each bay also supplies its collision hull.
    container('yellow-container-bow', [6.45, 0, -16.6], [2.7, 2.8, 1.8], '#FACC15'),
    { ...container('yellow-container', [6.1, 0, -18.4], [2.7, 2.8, 1.8], '#EAB308'),
      labelZh: '黄箱', labelEn: 'Yellow' },
    container('yellow-container-stern', [5.75, 0, -20.2], [2.7, 2.8, 1.8], '#FACC15'),
    block('yellow-corner-post', 'trim', [5.1, 0, -16.1], [0.13, 2.8, 0.24], 'metal',
      { accentHex: '#EAB308', minimapRole: 'hidden' }),
    container('green-lane', [0.8, 0, -25.4], [2.7, 2.8, 4.6], '#10B981'),
    ...createHollowTubeContainerBoxes({ id: 'b-garage', origin: [-4.6, 0, -25.8],
      openingWidth: 3, depth: 3.4, accentHex: '#527485' }),
  ],
};

const shop = createEnclosedRoomBoxes({ id: 'a-shop', origin: [-6.2, 0, -9.6],
  axis: 'x', width: 4.8, depth: 5, surface: 'sandstone', openingWidth: 2.6 });
const breezeA: Geometry = {
  floorZones: [
    zone('water-basin', [-9, 9], [-28.5, -9], -0.15, '#155E75'),
    zone('shop-floor', [-8.7, -3.7], [-12, -7.2], 0, '#B8AC95'),
    zone('doors-threshold', [-9, -7.4], [-20.5, -16.7], 0, '#938377'),
    zone('back-stairs-landing', [-4.6, -1.4], [-24.6, -22.6], 0.95, '#A89979'),
  ],
  ramps: [
    ramp('cave-basin-lip', 'z', [-2, 8.7], [-9, -7.5], -0.15, 0),
    ramp('back-stairs', 'z', [-3.85, -1.4], [-22.6, -19.3], 0.95, -0.15),
  ],
  roofRects: [roof('cave-vault', [0.2, 6.4], [-7.2, 5], 4.1, 'sandstone'), ...shop.roofRects],
  boxes: [
    block('cave-limestone-shoulder', 'wall', [4.6, 0, -0.5], [3.8, 4.2, 3.8], 'sandstone'),
    block('cave-west-rock', 'wall', [-1.2, 0, -1.15], [3.6, 4.4, 12.3], 'sandstone'),
    block('cave-east-rock', 'wall', [7.5, 0, -1.15], [3.8, 4.4, 12.3], 'sandstone'),
    ...createArchwayPortalBoxes({ id: 'cave-arch', origin: [3.1, 0, -7.2], openingWidth: 5,
      wallWidth: 1.8, clearance: 3.4, surface: 'sandstone' }),
    ...shop.boxes,
    ...createSteppedPyramidBoxes({ id: 'left-pyramid', origin: [-2.8, -0.15, -17.2],
      width: 3.9, height: 3.8, surface: 'metal' }),
    ...createSteppedPyramidBoxes({ id: 'right-pyramid', origin: [3, -0.15, -17.2],
      width: 3.9, height: 3.8, surface: 'metal' }),
    block('central-plinth', 'platform', [0.1, -0.15, -18.4], [1.9, 0.24, 1.3], 'stone_tile'),
    container('orange-freight', [-5.1, -0.15, -21.1], [2.3, 2.45, 3.3], '#EA580C'),
    ...createArchwayPortalBoxes({ id: 'double-doors', origin: [-7.8, 0, -18.6],
      axis: 'x', openingWidth: 2, surface: 'wood' }),
    { ...deck('a-hall', [-7.45, 2.55, -18.6], [3, 5.4], 'wood'),
      labelZh: '高架长廊', labelEn: 'A Hall' },
    { ...halfWall('back-stairs-parapet', [-2.9, 0.95, -23], [3.15, 0.45], 'sandstone'),
      labelZh: '后场石阶', labelEn: 'Back Stairs' },
    { ...deck('bridge-catwalk', [0.3, 2.55, -26.25], [7.8, 2.5], 'metal'),
      labelZh: '后场高架桥', labelEn: 'Bridge' },
  ],
};

const breezeB: Geometry = {
  floorZones: [
    zone('sunken-back-stack', [4.8, 8.6], [-18.5, -12.5], -0.45, '#607C80'),
    zone('b-main-window-landing', [-6.8, -3.6], [-27, -24.7], 1.1, '#9A927E'),
  ],
  ramps: [
    ramp('stack-descent', 'z', [4.8, 8.6], [-12.5, -9.4], -0.45, 0),
    ramp('window-stair', 'z', [-6.8, -3.6], [-24.7, -21.6], 1.1, 0),
  ],
  roofRects: [roof('ct-arch-vault', [-4.5, 4.5], [-7.2, 1], 4.2, 'sandstone'),
    roof('tunnel-roof', [-9, -6.3], [-13.5, -9.1], 3.2, 'sandstone')],
  boxes: [
    block('ct-central-arcade-pier', 'pillar', [0, 0, -3.7], [1.8, 4.2, 5.7], 'sandstone'),
    block('ct-west-buttress', 'wall', [-4.45, 0, -2], [1.6, 4.3, 9.4], 'sandstone'),
    block('ct-east-buttress', 'wall', [4.45, 0, -2], [1.6, 4.3, 9.4], 'sandstone'),
    ...createArchwayPortalBoxes({ id: 'ct-west-arch', origin: [-2.05, 0, -6.8],
      openingWidth: 3.3, wallWidth: 0.8, clearance: 3.4, surface: 'sandstone' }),
    ...createArchwayPortalBoxes({ id: 'ct-east-arch', origin: [2.05, 0, -6.8],
      openingWidth: 3.3, wallWidth: 0.8, clearance: 3.4, surface: 'sandstone' }).filter(part => part.id !== 'ct-east-arch-left'),
    block('tunnel-north-wall', 'wall', [-8.1, 0, -9.6], [2.6, 3.2, 0.65], 'sandstone'),
    block('tunnel-south-wall', 'wall', [-8.1, 0, -13.2], [2.6, 3.2, 0.65], 'sandstone'),
    ...createArchwayPortalBoxes({ id: 'b-tunnel', origin: [-6.8, 0, -11.4],
      axis: 'x', openingWidth: 2.3, surface: 'sandstone' }),
    ...createOctagonalPillarBoxes({ id: 'ruined-pillar', origin: [-0.4, 0, -16.4],
      width: 3, height: 4.8, surface: 'sandstone' }),
    { ...halfWall('ruined-half-wall', [1.8, 0, -17.2], [2.2, 0.65], 'sandstone'),
      labelZh: '遗迹半墙', labelEn: 'Half-Wall' },
    ...createArchwayPortalBoxes({ id: 'b-elbow', origin: [-6.6, 0, -19.4],
      openingWidth: 2.5, surface: 'sandstone' }),
    block('coastal-back-wall', 'wall', [8.25, -0.45, -15.6], [0.65, 3.5, 5.5], 'sandstone'),
    { ...block('back-stack', 'crate', [6.45, -0.45, -16], [2.1, 2.05, 2.6], 'wood'),
      labelZh: '低洼箱堆', labelEn: 'Back Stack' },
    ...createArchwayPortalBoxes({ id: 'b-main-gateway', origin: [1, 0, -25.8],
      openingWidth: 5.5, wallWidth: 1.5, clearance: 4, surface: 'sandstone' }),
    ...createArchwayPortalBoxes({ id: 'stone-window-frame', origin: [-5.2, 1.1, -25.4],
      openingWidth: 2.1, wallWidth: 0.8, clearance: 2.35, surface: 'sandstone' }),
    block('window-sill', 'wall', [-5.2, 1.1, -25.4], [3.05, 0.9, 0.65], 'sandstone',
      { visualArchetype: 'window_sill' }),
  ],
};

type Slice = readonly [
  landmark: string, nameZh: string, nameEn: string, stance: PreaimStance, position: Vec3Tuple,
  safe: FloorPoint, peek: FloorPoint, tipZh: string, tipEn: string,
];
type WideSwing = readonly [angleIndex: number, floor: FloorPoint, descriptionZh: string, descriptionEn: string];
type RouteInfo = Pick<PreaimShardRoute, 'id' | 'mapId' | 'side' | 'nameZh' | 'nameEn' |
  'summaryZh' | 'summaryEn'> & {
    spawn: FloorPoint;
    ceilingY: number;
    environment: NonNullable<PreaimMapRoute['environment']>;
  };

function buildRoute(info: RouteInfo, geometry: Geometry, stages: readonly (readonly [Slice, ...Slice[]])[],
  swings: readonly WideSwing[]): PreaimShardRoute {
  const { spawn, ceilingY, environment, ...names } = info;
  const floor = { ...geometry, baseFloorY: 0 };
  const onFloor = ([x, z]: FloorPoint): Vec3Tuple => [x, getFloorElevationAt(floor, x, z), z];
  const angles: PreaimDefenderAngle[] = [];
  const waypoints = stages.map((slices, index) => {
    let dx = 0;
    let dz = 0;
    for (const [landmark, nameZh, nameEn, stance, position, safe, peek, tipZh, tipEn] of slices) {
      const peekPos = onFloor(peek);
      angles.push({
        id: info.id + '-' + landmark, order: angles.length + 1, waypointIndex: index,
        nameZh, nameEn, calloutZh: nameZh, calloutEn: nameEn, stance, position,
        safePos: onFloor(safe), peekPos, facingYawRad: facingToward(position, peekPos), tipZh, tipEn,
      });
      dx += peek[0] - safe[0];
      dz += peek[1] - safe[1];
    }
    const distance = Math.hypot(dx, dz);
    const [, nameZh, nameEn, , , safe] = slices[0];
    const peekVector: Vec3Tuple = [dx / distance, 0, dz / distance];
    return {
      id: info.id + '-stage-' + (index + 1), index, nameZh, nameEn, position: onFloor(safe),
      peekVector, radius: 1.1, guideYawRad: Math.atan2(-dx, -dz),
    };
  });

  const arenaBounds = { xMin: -9.5, xMax: 9.5, zMin: -29, zMax: 5.8, ceilingY };
  return {
    ...names, ...floor, arenaBounds, playerSpawn: [...onFloor(spawn), 0],
    environment,
    accentHex: MAP_META_PACK_2.find(map => map.id === info.mapId)!.accentHex,
    boxes: [...createPerimeterWalls(info.id, arenaBounds, environment === 'open_sky' ? 3.4 : ceilingY), ...geometry.boxes],
    calloutZh: angles.map(a => a.calloutZh).join(' → '),
    calloutEn: angles.map(a => a.calloutEn).join(' -> '),
    angles, waypoints,
    overPeekProbes: swings.map(([unclearedStartIndex, floorPoint, descriptionZh, descriptionEn]) => ({
      id: info.id + '-wide-' + unclearedStartIndex, wideFloorPos: onFloor(floorPoint),
      unclearedStartIndex, descriptionZh, descriptionEn,
    })),
  };
}

export const SPLIT_A_ATTACK_ROUTE = buildRoute({
  id: 'split-a-attack', mapId: 'split', side: 'attack',
  nameZh: 'A 大与斜坡', nameEn: 'A Main and Ramp',
  summaryZh: '从车站售票亭进入 A 大。左侧斜坡在铁路桥前，桥后左侧分别是高台和屏风，右侧手肘绕到广告牌后方。',
  summaryEn: 'Enter A Main from the station kiosk. Ramp opens to the left before the rail bridge. Heaven and Screens overlook the left courtyard, with Elbow wrapping around the billboard on the right.',
  spawn: [3.8, 4], ceilingY: 6.6, environment: 'open_sky',
}, splitA, [
  [
    ['main', 'A 大外墙', 'A Main', 'standing', [3.65, 0, -9.95], [2.25, 3], [1.5, 2.25],
      '售票亭左缘首先露出 A 大靠铁路的一角。',
      'The left edge of the ticket kiosk reveals the rail-side corner of A Main.'],
    ['ramp', '斜坡半墙', 'Ramp Half-Wall', 'head_glitch', [-4.95, 1.35, -7.28], [2, 0.5], [2, -0.5],
      '斜坡位于 A 大左侧，半墙沿平台前缘延伸。',
      'Look left toward the half-wall along the raised Ramp landing.'],
  ],
  [
    ['screens', '屏风出口', 'Screens', 'standing', [-5.2, 0, -24.8], [2.25, -5.25], [3, -6],
      '桥墩外侧可见场地左后的青色屏风门。',
      'The cyan Screens doorway sits beyond the bridge pier at the back left.'],
    ['heaven', '二楼长廊', 'Heaven Rafters', 'standing', [-4.9, 2.6, -16.9], [3, -7], [3, -8],
      '沿桥墩前移，左侧阳台比屏风门高一层。',
      'Continue along the bridge pier to bring the left balcony above Screens into view.'],
  ],
  [
    ['default', '广告牌箱侧', 'Billboard Default', 'crouch', [-1.25, 0, -20.4], [0.75, -11], [-0.25, -11],
      '广告牌的左边缘遮住默认箱旁的低位。',
      'The left edge of the billboard conceals the low Default position.'],
  ],
  [
    ['elbow', '手肘通道', 'A Elbow', 'standing', [5.95, 0, -23.65], [4, -12], [5, -12],
      '沿广告牌右侧望向后墙，手肘夹在两段混凝土墙之间。',
      'Look past the billboard on the right into the return between the concrete walls.'],
  ],
], [
  [0, [2, -0.5], '从掩体拉出过远会同时看到A 大外墙、斜坡半墙。',
    'A wide swing brings A Main and Ramp Half-Wall into view together.'],
  [2, [3.75, -6.75], '从掩体拉出过远会同时看到二楼长廊、屏风出口。',
    'A wide swing brings Heaven Rafters and Screens into view together.'],
]);

export const SPLIT_B_DEFENSE_ROUTE = buildRoute({
  id: 'split-b-defense', mapId: 'split', side: 'defense',
  nameZh: '小巷回防 B 点', nameEn: 'B Alley Retake',
  summaryZh: '从略高的守方出生点沿小巷下坡。车库出口位于远左侧，木质二楼悬在默认箱上方，方柱右侧通往后点凹位。',
  summaryEn: 'Descend from CT through the covered alley. Garage opens at the far left, the wooden Mail balcony overhangs Default, and the right side of the pillar leads to the back pocket.',
  spawn: [-4.2, 3.6], ceilingY: 6.6, environment: 'open_sky',
}, splitB, [
  [
    ['alley', '小巷出口', 'B Alley', 'standing', [2.05, 0, -9.65], [-4.5, 3], [-4.5, 2],
      '沿小巷坡面往下看，出口在建筑右角旁。',
      'Follow the alley downhill to the corner at its right-hand exit.'],
  ],
  [
    ['garage', '车库隧道', 'B Garage', 'standing', [-3.4, 0, -26.25], [-3, -2.25], [-2.25, -3],
      '从小巷看向包点远左侧的车库门。',
      'Look through the alley toward the industrial Garage entrance at the far left.'],
  ],
  [
    ['mail', '二楼邮件室', 'Heaven Mail', 'standing', [-4.7, 2.55, -19.4], [-2.25, -5.25], [-1.5, -6],
      '木阳台高于默认箱，邮件室在其后端。',
      'The wooden balcony leads above Default to Mail at the back.'],
  ],
  [
    ['default', '默认箱', 'Default Stack', 'head_glitch', [-5.6, 0, -16.3], [-2, -7.25], [-1.25, -8],
      '默认箱在木阳台下方，两处高度相差一层。',
      'Look beneath the balcony for Default behind the radianite stack.'],
    ['pillar', '包点方柱', 'B Pillar', 'standing', [0.6, 0, -17.85], [-1, -9.25], [-0.25, -10],
      '方柱旁的新箱标出包点中央。',
      'New Box marks the center of the site beside the square pillar.'],
  ],
  [
    ['pocket', '后点凹位', 'Back Site Pocket', 'crouch', [6.65, 0, -14.5], [4.75, -10], [5.75, -10],
      '绕过混凝土翼墙，凹位在右侧后墙前。',
      'The concrete wing hides the recessed pocket on the right.'],
  ],
], [
  [2, [-0.75, -6.75], '从掩体拉出过远会同时看到包点方柱、默认箱、二楼邮件室。',
    'A wide swing brings B Pillar and Default Stack and Heaven Mail into view together.'],
  [3, [-0.5, -8.75], '从掩体拉出过远会同时看到包点方柱、默认箱。',
    'A wide swing brings B Pillar and Default Stack into view together.'],
]);

export const ICEBOX_A_ATTACK_ROUTE = buildRoute({
  id: 'icebox-a-attack', mapId: 'icebox', side: 'attack',
  nameZh: '传送带进 A 点', nameEn: 'A Belt Entry',
  summaryZh: '沿右侧传送带坡道进入机库。左侧管道与巢穴高于迷宫，四一零号双层货柜位于场中央，远端分为屏风、发电机和高架。',
  summaryEn: 'Climb the right-hand Belt into the hangar. Pipes and Nest overlook Maze from the left. The two-tier 410 container separates Screens from Generator and the rear Rafters.',
  spawn: [5.8, 4.6], ceilingY: 7.6, environment: 'indoor_hangar',
}, iceboxA, [
  [
    ['nest', '巢穴高台', 'A Nest', 'standing', [-2.7, 2.4, -12.65], [5.75, 4.75], [6.25, 4.75],
      '坡道旁的绞盘与巢穴相隔一片开阔机库。',
      'Look across the open hangar from the ramp winch to the elevated Nest.'],
  ],
  [
    ['pipes', '管道护栏', 'A Pipes', 'head_glitch', [-6, 1.85, -9.85], [6, 4.5], [6, 3.5],
      '管道平台比巢穴低，护栏横在平台前缘。',
      'Pipes sits below Nest with a metal guard across its front edge.'],
    ['410', '四一零号箱侧', '410 Container', 'standing', [0.85, 2.3, -18.75], [5.25, 2.25], [4.25, 2.25],
      '四一零号货柜的上层向左错开，右侧露出台面。',
      'The upper 410 container sits left of center, leaving a ledge on the right.'],
  ],
  [
    ['maze', '迷宫转角', 'Maze', 'crouch', [1.9, 0, -14.25], [3.75, -2.25], [3.25, -2.75],
      '从传送带左边缘往下看，迷宫转角位于机库地面。',
      'Look down from the left edge of Belt to the Maze corner on the hangar floor.'],
  ],
  [
    ['generator', '发电机后点', 'Generator', 'crouch', [7.5, 0, -21.6], [4.5, -5.25], [5.25, -6],
      '穿过两排货物间的空隙，望向后场右侧的发电机。',
      'Look between the Belt loads toward the generator at the back right.'],
    ['rafters', '后场高架', 'A Rafters', 'standing', [4.6, 2.65, -24], [5.25, -5.75], [6, -6.5],
      '发电机后方的高架高于传送带。',
      'The rear Rafters are above Belt and beyond the generator.'],
  ],
  [
    ['screens', '屏风出口', 'A Screens', 'standing', [-6.9, 0, -25], [8.25, -21.5], [8.25, -22.5],
      '沿传送带末端下坡后，斜对面是左后方的屏风出口。',
      'After the Belt descent, Screens is diagonally across the hangar at the back left.'],
  ],
], [
  [0, [6.75, 4.75], '从掩体拉出过远会同时看到管道护栏、巢穴高台。',
    'A wide swing brings A Pipes and A Nest into view together.'],
  [2, [3.25, 2.25], '从掩体拉出过远会同时看到迷宫转角、四一零号箱侧。',
    'A wide swing brings Maze and 410 Container into view together.'],
]);

export const ICEBOX_B_DEFENSE_ROUTE = buildRoute({
  id: 'icebox-b-defense', mapId: 'icebox', side: 'defense',
  nameZh: '雪人回防 B 点', nameEn: 'Snowman Retake',
  summaryZh: '从雪人进入露天货场。青绿货柜与二层连桥居中，厨房和橙箱在左，黄箱沿右侧雪地斜放，绿箱和车库在远端。',
  summaryEn: 'Leave Snowman for the open freight yard. The teal container and upper bridge stand between Kitchen and Orange on the left and the angled Yellow container on the right. Green and Garage mark the far lane.',
  spawn: [4.2, 3.6], ceilingY: 6.5, environment: 'open_sky',
}, iceboxB, [
  [
    ['default', '默认箱', 'B Default', 'head_glitch', [1.4, 0, -14.5], [6, 2.75], [6.75, 2],
      '青绿色上层连桥正下方是默认箱的地面点位。',
      'The ground-level Default crate sits beneath the teal upper bridge.'],
    ['kitchen', '厨房阳台', 'Kitchen Balcony', 'standing', [-6.6, 2.25, -14.8], [6.25, 0], [6.25, -1],
      '越过雪人制冷机的边缘，左侧高处是厨房阳台。',
      'The snowfield refrigerator frames the elevated Kitchen balcony on the left.'],
  ],
  [
    ['nest', '二层连桥', 'Nest Bridge', 'standing', [2.35, 2.5, -14.95], [6, -2], [5.25, -2.75],
      '连桥从青色货柜二层朝右伸出。',
      'The bridge projects right from the second level of the teal container.'],
    ['green', '绿箱通道', 'B Green', 'standing', [2.65, 0, -25.4], [5.25, -4], [4.25, -4],
      '越过中场货柜，远处绿箱右侧留有通道。',
      'The lane runs along the right edge of Green beyond the center containers.'],
  ],
  [
    ['garage', '车库出口', 'B Garage', 'standing', [-4.6, 0, -26.2], [4.25, -9.75], [4.25, -10.75],
      '车库位于厨房与橙箱后方的远左侧。',
      'Garage sits at the far left beyond Kitchen and Orange.'],
  ],
  [
    ['orange', '橙箱侧面', 'Orange', 'crouch', [-3, 0, -19.8], [5.75, -12], [6.75, -12],
      '左侧橙箱贴近厨房下方的通道。',
      'Orange borders the lane below Kitchen on the left.'],
    ['yellow', '黄箱外侧', 'Yellow', 'standing', [7.95, 0, -19.45], [7.25, -13.25], [8, -14],
      '黄箱沿外侧雪地斜放，外缘靠近右侧场界。',
      'Yellow angles across the outer snowfield beside the right boundary.'],
  ],
], [
  [0, [7.875, 0.875], '从掩体拉出过远会同时看到黄箱外侧、厨房阳台。',
    'A wide swing brings Yellow and Kitchen Balcony into view together.'],
  [5, [7.75, -12], '从掩体拉出过远会同时看到黄箱外侧、橙箱侧面。',
    'A wide swing brings Yellow and Orange into view together.'],
]);

export const BREEZE_A_ATTACK_ROUTE = buildRoute({
  id: 'breeze-a-attack', mapId: 'breeze', side: 'attack',
  nameZh: '洞窟进双塔水池', nameEn: 'A Cave to Pyramids',
  summaryZh: '穿过石拱进入浅水包点。双塔在同一排，商店与双开门在左，后场石阶高出水面，跨过包点的金属桥更高。',
  summaryEn: 'Exit the cave arch into the shallow basin. The pyramids stand side by side, with Shop and Wood Doors on the left. The back stairs rise above the water below the metal bridge.',
  spawn: [3.4, 3.8], ceilingY: 6.5, environment: 'open_sky',
}, breezeA, [
  [
    ['right', '右金字塔', 'Right Pyramid', 'crouch', [2.45, -0.15, -14.7], [3, 3.25], [2.25, 2.5],
      '洞内岩肩的左缘先露出右塔前方的水面。',
      'The left edge of the cave shoulder opens onto the water in front of Right Pyramid.'],
  ],
  [
    ['doors', '中路双开门', 'Mid Wood Doors', 'standing', [-8.15, 0, -18.7], [1.5, -5], [2.25, -5.75],
      '木质双开门位于水池远左侧的长廊下。',
      'The double wooden doors sit beneath Hall on the far left side of the basin.'],
    ['shop', '商店出口', 'A Shop', 'standing', [-4.5, 0, -9.65], [2, -6.25], [2, -7.25],
      '商店在洞口近左侧，门面朝向水池。',
      'Shop opens toward the basin just left of the cave mouth.'],
  ],
  [
    ['bridge', '高架桥面', 'Bridge', 'standing', [2.95, 2.55, -26.2], [1.5, -8.25], [0.75, -9],
      '后场金属桥横跨水池，比双塔后面的台阶更高。',
      'The metal bridge crosses the back of the basin above the rear stairs.'],
    ['left', '左金字塔', 'Left Pyramid', 'standing', [-4.95, -0.15, -17.1], [-1.25, -11], [-2, -11.75],
      '左塔西侧与木门之间有一条水道。',
      'A strip of water separates the west side of Left Pyramid from Wood Doors.'],
  ],
  [
    ['stairs', '后场石阶', 'Back Stairs', 'head_glitch', [-3, 0.95, -23.55], [-0.75, -14.25], [0, -15],
      '后场石栏立在高于水面的台阶顶端。',
      'The stone parapet follows the top landing above the water.'],
  ],
], [
  [1, [3, -6.5], '从掩体拉出过远会同时看到后场石阶、中路双开门。',
    'A wide swing brings Back Stairs and Mid Wood Doors into view together.'],
  [3, [-1.6875, -11.4375], '从掩体拉出过远会同时看到左金字塔、高架桥面。',
    'A wide swing brings Left Pyramid and Bridge into view together.'],
]);

export const BREEZE_B_DEFENSE_ROUTE = buildRoute({
  id: 'breeze-b-defense', mapId: 'breeze', side: 'defense',
  nameZh: '双拱门回防 B 点', nameEn: 'Twin Arches Retake',
  summaryZh: '守方双拱门外先到左侧隧道，再到手肘。中央残柱与半墙将右侧低洼箱堆隔开，主道石窗位于场地最远端。',
  summaryEn: 'The left tunnel is the nearest exit beyond CT Arches, followed by Elbow. The ruined pillar and half-wall divide the site from the sunken right stack. The stone window overlooks the far B Main gateway.',
  spawn: [-2.9, -1.25], ceilingY: 6.5, environment: 'open_sky',
}, breezeB, [
  [
    ['tunnel', '近侧隧道', 'B Tunnel', 'standing', [-6.17, 0, -10.85], [-1.75, -3.5], [-1.75, -4.5],
      '双拱门外最近的左侧开口通往隧道。',
      'The first opening on the left beyond CT Arches leads into Tunnel.'],
  ],
  [
    ['elbow', '手肘拱门', 'B Elbow', 'crouch', [-5.6, 0, -20.95], [-3, -7.75], [-4, -7.75],
      '手肘是隧道后方的第二个左侧石门。',
      'Elbow is the second stone opening down the left side beyond Tunnel.'],
    ['window', '主道石窗', 'B Main Window', 'standing', [-5.6, 1.1, -26.55], [-4.25, -7.75], [-5.25, -7.75],
      '主道石窗在手肘后方，窗台高出包点地面。',
      'The raised B Main window looks across the site from beyond Elbow.'],
    ['pillar', '遗迹石柱', 'B Pillar', 'standing', [-1.64, 0, -17.75], [-5.25, -7.75], [-6, -8.5],
      '残柱的多段柱面遮住中央偏左的低处。',
      'The facets of the ruined pillar conceal its left rear corner.'],
  ],
  [
    ['halfwall', '残垣半墙', 'Ruined Half-Wall', 'head_glitch', [1.29, 0, -17.93], [-0.25, -10], [0.75, -10],
      '半墙紧靠残柱右边，两处掩体高度不同。',
      'The low wall runs beside the right face of the taller ruined pillar.'],
  ],
  [
    ['backstack', '低洼箱堆', 'Back Stack', 'crouch', [7.45, -0.45, -17.95], [1.75, -15.25], [1.75, -16.25],
      '右侧箱堆比包点地面低，后方是沿海石墙。',
      'The right-hand stack sits below site level beside the coastal wall.'],
  ],
], [
  [0, [-1.75, -5.75], '从掩体拉出过远会同时看到近侧隧道、主道石窗。',
    'A wide swing brings B Tunnel and B Main Window into view together.'],
  [2, [-6.25, -7.75], '从掩体拉出过远会同时看到遗迹石柱、主道石窗。',
    'A wide swing brings B Pillar and B Main Window into view together.'],
]);

export const ROUTES_PACK_2: readonly PreaimShardRoute[] = [
  SPLIT_A_ATTACK_ROUTE, SPLIT_B_DEFENSE_ROUTE, ICEBOX_A_ATTACK_ROUTE,
  ICEBOX_B_DEFENSE_ROUTE, BREEZE_A_ATTACK_ROUTE, BREEZE_B_DEFENSE_ROUTE,
];

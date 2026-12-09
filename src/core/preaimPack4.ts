import type { AppLanguage } from './types';
import type {
  PreaimSide,
  Vec3Tuple,
  PreaimFloorZoneSpec,
  PreaimRampSpec,
  PreaimRoofRectSpec,
  PreaimSurfaceKind,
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
  createOctagonalPillarBoxes,
  PREAIM_BOT_STANDING_HEAD_OFFSET as PREAIM_PACK4_BOT_STANDING_HEAD_OFFSET,
  PREAIM_BOT_CROUCH_HEAD_OFFSET as PREAIM_PACK4_BOT_CROUCH_HEAD_OFFSET,
} from './preaimTypes';
export {
  PREAIM_PLAYER_EYE_HEIGHT as PREAIM_PACK4_PLAYER_EYE_HEIGHT,
  PREAIM_PLAYER_CROUCH_EYE_HEIGHT as PREAIM_PACK4_PLAYER_CROUCH_EYE_HEIGHT,
  PREAIM_BOT_STANDING_HEAD_OFFSET as PREAIM_PACK4_BOT_STANDING_HEAD_OFFSET,
  PREAIM_BOT_CROUCH_HEAD_OFFSET as PREAIM_PACK4_BOT_CROUCH_HEAD_OFFSET,
  PREAIM_HEAD_GLITCH_WALL_HEIGHT as PREAIM_PACK4_HEAD_GLITCH_WALL_HEIGHT,
  PREAIM_PLAYER_RADIUS as PREAIM_PACK4_PLAYER_RADIUS,
} from './preaimTypes';

export type PreaimPack4MapId = 'sunset' | 'abyss' | 'corrode';

export type PreaimPack4RouteId =
  | 'sunset-b-attack'
  | 'sunset-a-defense'
  | 'abyss-a-attack'
  | 'abyss-b-defense'
  | 'corrode-a-attack'
  | 'corrode-b-defense';

export interface PreaimShardMapMeta extends PreaimMapMeta {
  id: PreaimPack4MapId;
  routeIds: readonly PreaimPack4RouteId[];
}

export interface PreaimShardRoute extends PreaimMapRoute {
  id: PreaimPack4RouteId;
  mapId: PreaimPack4MapId;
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

export function getShardFloorElevationAt(
  route: Pick<PreaimShardRoute, 'floorZones' | 'ramps' | 'baseFloorY'>, x: number, z: number,
): number {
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

const arenaBounds: PreaimArenaBounds = { xMin: -9.5, xMax: 9.5, zMin: -26.5, zMax: 5.5, ceilingY: 7 };

type Range = readonly [number, number];
type PlanPoint = readonly [x: number, z: number];

function floor(id: string, xRange: Range, zRange: Range, elevationY: number,
  labelZh: string, labelEn: string, surfaceHex?: string, walkable = true): PreaimFloorZoneSpec {
  return { id, xRange, zRange, elevationY, labelZh, labelEn, surfaceHex, walkable };
}

function ramp(id: string, slopeAxis: 'x' | 'z', xRange: Range, zRange: Range,
  yAtMin: number, yAtMax: number): PreaimRampSpec {
  return { id, slopeAxis, xRange, zRange, yAtMin, yAtMax };
}

function roof(id: string, xRange: Range, zRange: Range, bottomY: number,
  surface: PreaimSurfaceKind): PreaimRoofRectSpec {
  return { id, xRange, zRange, bottomY, surface };
}

function box(id: string, kind: PreaimBoxSpec['kind'], center: Vec3Tuple, size: Vec3Tuple,
  surface: PreaimSurfaceKind, detail: Partial<Pick<PreaimBoxSpec, 'visualArchetype' |
    'accentHex' | 'minimapRole' | 'solidCover' | 'labelEn' | 'labelZh' | 'headLineTrim'>> = {}): PreaimBoxSpec {
  return { id, kind, center, size, surface, ...detail };
}

function sign(labelZh: string, labelEn: string) {
  return { labelZh, labelEn, headLineTrim: true };
}

function gate(id: string, origin: Vec3Tuple, openingWidth: number, surface: PreaimSurfaceKind,
  wallWidth = 1, axis: 'x' | 'z' = 'z') {
  return createArchwayPortalBoxes({ id, origin, openingWidth, wallWidth, surface, axis, clearance: 3.2 });
}

// The facade continues the arch jambs to the site walls.
function entrance(id: string, origin: Vec3Tuple, openingWidth: number, surface: PreaimSurfaceKind) {
  const [x, y, z] = origin;
  const left = x - openingWidth / 2 - 1;
  const right = x + openingWidth / 2 + 1;
  return [
    ...gate(id, origin, openingWidth, surface),
    box(id + '-west-wing', 'wall', [(left + arenaBounds.xMin) / 2, y + 2, z], [left - arenaBounds.xMin, 4, 0.65], surface),
    box(id + '-east-wing', 'wall', [(right + arenaBounds.xMax) / 2, y + 2, z], [arenaBounds.xMax - right, 4, 0.65], surface),
  ];
}

interface Slice {
  id: string;
  zh: string;
  en: string;
  stance: PreaimStance;
  target: PlanPoint;
  safe: PlanPoint;
  peek: PlanPoint;
  waypoint: number;
  tipZh: string;
  tipEn: string;
}

function slice(id: string, zh: string, en: string, stance: PreaimStance, target: PlanPoint,
  safe: PlanPoint, peek: PlanPoint, waypoint: number, tipZh: string, tipEn: string): Slice {
  return { id, zh, en, stance, target, safe, peek, waypoint, tipZh, tipEn };
}

interface Site extends Omit<PreaimShardRoute, 'angles' | 'waypoints' | 'overPeekProbes' |
  'baseFloorY' | 'arenaBounds' | 'accentHex' | 'calloutZh' | 'calloutEn'> {
  slices: readonly Slice[];
  wideSwings: readonly { from: number; at: PlanPoint }[];
}

function buildSite({ slices, wideSwings, ...site }: Site): PreaimShardRoute {
  const terrain = { baseFloorY: 0, floorZones: site.floorZones, ramps: site.ramps };
  const onFloor = ([x, z]: PlanPoint): Vec3Tuple => [x, getShardFloorElevationAt(terrain, x, z), z];
  const angles = slices.map((s, i) => {
    const position = onFloor(s.target);
    const peekPos = onFloor(s.peek);
    return {
      id: site.id + '-' + s.id, order: i + 1, waypointIndex: s.waypoint, stance: s.stance,
      nameZh: s.zh, nameEn: s.en, calloutZh: s.zh, calloutEn: s.en,
      position, safePos: onFloor(s.safe), peekPos, facingYawRad: facingToward(position, peekPos),
      tipZh: s.tipZh, tipEn: s.tipEn,
    };
  });
  const waypoints: PreaimShardRoute['waypoints'] = slices.filter((s, i) => slices[i - 1]?.waypoint !== s.waypoint).map(s => {
    const dx = s.peek[0] - s.safe[0], dz = s.peek[1] - s.safe[1];
    const length = Math.hypot(dx, dz);
    return {
      id: site.id + '-stage-' + s.id, index: s.waypoint, nameZh: s.zh, nameEn: s.en,
      position: onFloor(s.safe), radius: 0.8, guideYawRad: Math.atan2(-dx, -dz),
      peekVector: [dx / length, 0, dz / length],
    };
  });
  const overPeekProbes = wideSwings.map(({ from, at }, i) => ({
    id: site.id + '-wide-' + i, wideFloorPos: onFloor(at), unclearedStartIndex: from,
    descriptionZh: slices[from].zh + '外侧的开阔视野',
    descriptionEn: 'Wide view beyond ' + slices[from].en,
  }));
  return {
    ...site, baseFloorY: terrain.baseFloorY, arenaBounds, angles, waypoints, overPeekProbes,
    boxes: [...createPerimeterWalls(site.id, arenaBounds), ...site.boxes],
    accentHex: MAP_META_PACK_4.find(m => m.id === site.mapId)!.accentHex,
    calloutZh: slices.map(s => s.zh).join(' → '),
    calloutEn: slices.map(s => s.en).join(' -> '),
  };
}

const sunsetB = buildSite({
  id: 'sunset-b-attack', mapId: 'sunset', side: 'attack', environment: 'open_sky',
  nameZh: 'B 大进攻', nameEn: 'B Main Entry',
  summaryZh: '从大厅左转进入 B 大。中央纪念柱将外侧台阶与右侧市场隔开，柱后通往低处的奶茶店。',
  summaryEn: 'Turn left from Lobby into B Main. The monument divides Outer Stairs from Market, with Boba below the rear edge of the deck.',
  playerSpawn: [3.2, 0, 3.8, Math.PI / 2],
  floorZones: [
    floor('site-platform', [-6.8, 4.2], [-21.5, -13.2], 0.55, '包点平台', 'B Site Platform'),
    floor('market-landing', [4.5, 8.8], [-18.8, -13.5], 0.95, '市场门廊', 'Market Landing'),
    floor('boba-patio', [-2.5, 4.8], [-26, -21.8], 0, '奶茶店后院', 'Rear Boba Patio', '#73575F'),
  ],
  ramps: [
    ramp('main-stairs', 'z', [-4.4, 2.6], [-13.2, -10.2], 0.55, 0),
    ramp('market-steps', 'x', [2.5, 4.5], [-16.8, -14.5], 0.55, 0.95),
    ramp('boba-descent', 'z', [1.5, 4.1], [-23.5, -21.5], 0, 0.55),
  ],
  roofRects: [roof('main-roof', [-5.8, 1.8], [-9, -1], 3.8, 'plaster'),
    roof('market-roof', [4.5, 8.8], [-19, -13.5], 4.35, 'plaster'),
    roof('boba-awning', [-2.5, 4.8], [-26, -22.8], 3.15, 'metal')],
  boxes: [
    ...entrance('main-arch', [-1, 0, -9], 4.4, 'plaster'),
    box('main-east', 'wall', [1.85, 1.9, -4.6], [0.5, 3.8, 8.8], 'plaster', sign('主道', 'B Main')),
    box('cubby-front', 'wall', [-4.45, 1.9, -1.5], [0.5, 3.8, 4], 'brick'),
    box('cubby-back', 'wall', [-4.45, 1.9, -7.7], [0.5, 3.8, 2.6], 'brick'),
    box('cubby-front-return', 'wall', [-5.2, 1.9, -3.45], [1.5, 3.8, 0.3], 'brick'),
    box('cubby-back-return', 'wall', [-5.2, 1.9, -6.55], [1.5, 3.8, 0.3], 'brick'),
    box('cubby-west', 'wall', [-5.95, 1.9, -5], [0.3, 3.8, 3.4], 'brick'),
    box('monument-pillar', 'pillar', [0, 2.95, -17.1], [3, 4.8, 3], 'plaster',
      { ...sign('纪念柱', 'Monument Pillar'), visualArchetype: 'stepped_monument' }),
    box('monument-crown', 'pillar', [0, 5.54, -17.1], [2.6, 0.38, 2.6], 'metal', { accentHex: '#DEA26F' }),
    box('monument-fin', 'trim', [0, 3.15, -15.57], [0.5, 4, 0.08], 'metal', { accentHex: '#E5AE76' }),
    box('outer-parapet', 'head_glitch', [-5.1, 1.25, -15.3], [3.2, 1.4, 0.45], 'plaster', sign('外侧台阶', 'Outer Stairs')),
    box('back-tuck', 'wall', [-4.6, 2, -19], [2.8, 2.9, 0.8], 'brick'),
    ...gate('market-door', [5.5, 0.95, -16.2], 2.6, 'plaster', 1, 'x'),
    box('boba-counter', 'head_glitch', [0.8, 0.7, -23.8], [4, 1.4, 0.8], 'wood', sign('奶茶柜台', 'Boba Counter')),
    box('boba-neon-cyan', 'trim', [0.8, 2.85, -25.7], [6.5, 0.12, 0.15], 'metal', { accentHex: '#22D3EE' }),
    box('boba-neon-pink', 'trim', [0.8, 2.6, -25.7], [4.8, 0.12, 0.15], 'metal', { accentHex: '#F472B6' }),
  ],
  slices: [
    slice('cubby', '主道左凹位', 'B Main Cubby', 'crouch', [-5, -4.9], [-1.75, 1], [-1.75, -0.5], 0,
      '左墙在屋檐下向后凹进一格。', 'The left wall steps back beneath the B Main roof.'),
    slice('outer', '外侧台阶', 'Outer Stairs', 'head_glitch', [-5.4, -16.1], [-2.5, -6.5], [-1, -6.5], 1,
      '外侧矮墙立在抬高的包点台面上。', 'The outer parapet rises from the raised site deck.'),
    slice('pillar', '纪念柱侧面', 'Monument Flank', 'standing', [1.95, -18.1], [-0.25, -7.75], [0.25, -7.75], 1,
      '留意纪念柱右侧金属饰条旁的空隙。', 'Look along the right edge of the bronze-trimmed monument.'),
    slice('market', '市场门', 'Market Door', 'standing', [6.6, -16.1], [-0.75, -9.5], [-0.75, -10], 2,
      '市场门在右侧，门槛比包点台面更高。', 'The Market threshold on the right sits above the site deck.'),
    slice('boba', '后院奶茶店', 'Rear Boba', 'head_glitch', [0.9, -24.6], [1.75, -12.5], [2.25, -12.5], 3,
      '穿过柱后看向霓虹招牌，后院比包点低 0.55 米。', 'Look past the pillar to the neon sign. The patio is 0.55 m below the site deck.'),
    slice('tuck', '后点左角', 'Back Left Tuck', 'crouch', [-5.4, -20.3], [2.25, -18], [2.25, -18.5], 4,
      '最后的凹角在左后方砖墙与包点边沿之间。', 'The last recess sits between the rear brick wall and the left edge of the deck.'),
  ],
  wideSwings: [{ from: 1, at: [0, -6.5] }, { from: 2, at: [1, -11.5] }],
});

const sunsetA = buildSite({
  id: 'sunset-a-defense', mapId: 'sunset', side: 'defense', environment: 'open_sky',
  nameZh: '从中路回防 A 点', nameEn: 'Mid Top to A Site',
  summaryZh: '穿过靠左的联络门，右边通往主道和肘区，左巷的台阶通向后方箱顶。',
  summaryEn: 'Enter from Mid Top through the offset Link door. Main and Elbow sit on the right, opposite Alley and the stacked boxes.',
  playerSpawn: [-1.7, 0, 4.1, 0],
  floorZones: [floor('alley-deck', [-8.8, -4.2], [-19.8, -15.4], 0.45, '小巷台阶', 'Alley Landing'),
    floor('rafters', [-7.2, -4.6], [-24.5, -21], 2.15, '箱顶架位', 'Stacked Box Rafters')],
  ramps: [ramp('alley-stairs', 'z', [-7.8, -5.4], [-15.4, -12.9], 0.45, 0)],
  roofRects: [roof('link-roof', [-4.5, 1.1], [-8.3, -2], 3.65, 'plaster'),
    roof('alley-canopy', [-8.8, -5], [-19.8, -15.8], 3.8, 'wood')],
  boxes: [
    ...entrance('a-link', [-1.7, 0, -8.2], 4.2, 'plaster'),
    box('link-west', 'wall', [-4.45, 1.8, -4], [0.65, 3.6, 8], 'brick', sign('联络道', 'A Link')),
    box('link-east', 'wall', [1, 1.8, -5.5], [0.65, 3.6, 5.2], 'plaster'),
    box('left-pocket-return', 'wall', [-5.1, 1.55, -10.9], [2.7, 3.1, 0.6], 'plaster'),
    box('blast-wall', 'wall', [0, 1.8, -16.5], [1, 3.6, 4.6], 'metal',
      { ...sign('防爆墙', 'Blast Wall'), visualArchetype: 'blast_door' }),
    box('default-crate', 'head_glitch', [1.8, 0.7, -17.2], [2.5, 1.4, 1.4], 'metal',
      { ...sign('默认箱', 'Default Crate'), visualArchetype: 'radianite_stack', accentHex: '#55C396' }),
    box('default-band', 'trim', [1.8, 1.15, -16.48], [2.45, 0.12, 0.06], 'metal', { accentHex: '#F79040' }),
    ...gate('main-mouth', [5.8, 0, -14.2], 3.1, 'brick', 1.2, 'x'),
    box('elbow-wrap', 'wall', [4.4, 1.7, -19.4], [2.2, 3.4, 0.8], 'brick', sign('肘区', 'A Elbow')),
    box('alley-crate', 'crate', [-5.5, 1.35, -17.4], [1.8, 1.8, 1.8], 'wood'),
    box('rafter-stack', 'crate', [-5.9, 1.075, -22.75], [2.6, 2.15, 3.5], 'wood', sign('箱顶', 'Top Box')),
  ],
  slices: [
    slice('rafters', '后方箱顶', 'Back Rafters', 'standing', [-5.6, -22.9], [-2.75, -4.5], [-2.75, -5.5], 0,
      '从联络门能望见左后方最高的一层木箱。', 'The top of the rear-left box stack is visible through Link.'),
    slice('main', '主道入口', 'A Main Choke', 'standing', [6.6, -14.1], [-2.75, -5.5], [-2.75, -7], 0,
      '主道门洞开在包点右墙上。', 'The A Main opening cuts through the right-hand wall.'),
    slice('pocket', '近点左角', 'Left Pocket', 'crouch', [-5.1, -10.1], [-2.75, -7], [-2.75, -8.5], 0,
      '联络门左侧的短墙围出一处低矮凹位。', 'The short wall left of Link shelters a low recess.'),
    slice('default', '默认箱', 'Default', 'head_glitch', [1.8, -18.35], [-0.75, -11.5], [-0.25, -11.5], 1,
      '绿色箱子带有橙色饰条，位置在防爆墙右边。', 'Find the green crate with the orange band beside the blast wall.'),
    slice('alley', '小巷木箱', 'Alley Crate', 'standing', [-6.9, -17.6], [-4.5, -13.25], [-5, -13.25], 2,
      '木箱位于左巷台阶顶端。', 'The wooden crate stands at the top of the left Alley steps.'),
    slice('elbow', '深处肘区', 'Deep Elbow', 'crouch', [5.4, -21.4], [-3.5, -17.25], [-3.5, -17.75], 3,
      '沿主道向后看，肘区藏在右侧砖墙拐角后。', 'Beyond Main, Elbow wraps behind the brick return on the right.'),
  ],
  wideSwings: [{ from: 0, at: [-2.75, -6] }, { from: 1, at: [-2.75, -7.5] }],
});

const abyssA = buildSite({
  id: 'abyss-a-attack', mapId: 'abyss', side: 'attack', environment: 'cavern',
  nameZh: 'A 主洞进攻', nameEn: 'A Main to the Island',
  summaryZh: '穿过石门抵达中央孤岛。右侧吊桥横跨深渊，左侧塔楼俯瞰安保室入口。',
  summaryEn: 'The stone choke opens onto an island. A suspended bridge crosses the chasm on the right, with Tower and Security on the left.',
  playerSpawn: [-2.2, 0, 4, -0.28],
  floorZones: [
    floor('death-drop-chasm', [3.2, 9.5], [-25, -10.2], -6.5, '深渊', 'Death-Drop Chasm', '#090D16', false),
    floor('island', [-2.6, 3], [-23.5, -10.5], 0, '中央岩岛', 'Main Stone Island', '#455768'),
    floor('bridge-deck', [4.6, 6.6], [-22, -13.2], 0, '悬桥', 'A Bridge', '#687782'),
    floor('bridge-near-span', [2.8, 4.6], [-15.2, -13.2], 0, '前桥头', 'Near Bridge Landing', '#687782'),
    floor('bridge-far-span', [2.8, 4.6], [-22, -20], 0, '后桥头', 'Far Bridge Landing', '#687782'),
    floor('tower', [-8.8, -4.3], [-19.2, -14.5], 2.45, '塔楼', 'A Tower'),
  ],
  ramps: [ramp('tower-stairs', 'z', [-8.6, -6.5], [-14.5, -9.7], 2.45, 0)],
  roofRects: [roof('stone-choke-roof', [-2.3, 4.9], [-9.2, -2], 4, 'basalt'),
    roof('security-roof', [-8.9, -3.9], [-25.8, -21.3], 3.3, 'metal')],
  boxes: [
    ...entrance('stone-choke', [0.3, 0, -9.2], 4.2, 'basalt'),
    box('main-west', 'wall', [-2.15, 1.9, -5], [0.6, 3.8, 7.8], 'basalt', sign('主洞', 'A Main')),
    box('recess-lip', 'wall', [2.7, 1.9, -1.6], [0.65, 3.8, 3.8], 'basalt'),
    box('recess-end', 'wall', [2.7, 1.9, -7.7], [0.65, 3.8, 2.7], 'basalt'),
    box('recess-front-return', 'wall', [3.85, 1.9, -3.4], [2.3, 3.8, 0.3], 'basalt'),
    box('recess-back-return', 'wall', [3.85, 1.9, -6.4], [2.3, 3.8, 0.3], 'basalt'),
    box('recess-face', 'wall', [5, 2, -4.9], [0.5, 4, 3.8], 'basalt'),
    ...createOctagonalPillarBoxes({ id: 'default-obelisk', origin: [-0.4, 0, -16.6], width: 2.7, height: 3.8,
      surface: 'basalt', accentHex: '#B58855' }),
    box('bridge-girder', 'platform', [5.6, -0.17, -17.6], [2, 0.3, 8.8], 'metal',
      { ...sign('悬桥桥面', 'A Bridge Deck'), visualArchetype: 'catwalk_deck' }),
    box('bridge-parapet', 'head_glitch', [4.5, 0.7, -16.6], [0.2, 1.4, 3.4], 'basalt', sign('桥栏', 'Bridge Parapet')),
    box('tower-pier', 'platform', [-6.55, 1.225, -16.85], [4.5, 2.45, 4.7], 'basalt', sign('高塔', 'Tower Bastion')),
    ...gate('security-door', [-5.9, 0, -21.7], 2.5, 'metal', 1.35),
    box('cliff-spur', 'wall', [1.3, 1.25, -20.2], [1.65, 2.5, 1.45], 'basalt'),
  ],
  slices: [
    slice('recess', '主洞右凹位', 'Main Recess', 'crouch', [4.3, -4.9], [-0.25, -1.25], [-0.25, -1.75], 0,
      '主洞右壁在石门前向内凹进。', 'The recess breaks the right wall before the stone choke.'),
    slice('bridge', '吊桥护栏', 'Bridge Parapet', 'head_glitch', [5.25, -17.7], [0.5, -3.75], [0.5, -5.25], 1,
      '护栏沿吊桥内侧延伸，桥外是深渊。', 'The parapet follows the inner edge of the bridge above the chasm.'),
    slice('tower-perch', '塔楼高台', 'Tower Perch', 'standing', [-6, -16.7], [0, -6.25], [0, -7.75], 1,
      '左侧玄武岩塔楼比孤岛高 2.45 米。', 'The basalt tower on the left stands 2.45 m above the island.'),
    slice('security', '安保门', 'Security Door', 'standing', [-6.2, -23], [0.75, -8.75], [0.75, -10], 2,
      '安保室的门在塔楼后方，门槛回到孤岛高度。', 'Security is beyond Tower, with its threshold back at island level.'),
    slice('obelisk', '方尖碑', 'Default Obelisk', 'standing', [-1.9, -17.5], [-0.75, -12.5], [-1.5, -12.5], 3,
      '方尖碑左侧的棱面贴近孤岛西缘。', 'The left facet of the obelisk faces the west edge of the island.'),
    slice('back-cliff', '后方崖边', 'Back Cliff', 'crouch', [1.6, -22.5], [-3.75, -14.75], [-3.75, -15.25], 4,
      '后方低角位于突出岩块与断崖之间。', 'The low rear corner lies between the basalt spur and the cliff edge.'),
  ],
  wideSwings: [{ from: 0, at: [-0.25, -2.25] }, { from: 1, at: [0.5, -5.75] }],
});

const abyssB = buildSite({
  id: 'abyss-b-defense', mapId: 'abyss', side: 'defense', environment: 'cavern',
  nameZh: '从联络道回防 B 点', nameEn: 'B Link Descent',
  summaryZh: '从联络道下坡，右边窄岩台贴着深渊，左边台阶通往低台。鸟巢窗口位于后方主洞旁。',
  summaryEn: 'Descend from Link between the sunken left platform and the narrow Danger ledge. The Nest window overlooks the mouth of B Main.',
  playerSpawn: [-2.6, 0.85, 3.2, 0],
  floorZones: [
    floor('link-platform', [-5.6, 1.7], [-8.6, 5.5], 0.85, '联络道', 'B Link'),
    floor('outer-chasm', [5.2, 9.5], [-25.5, -10], -6.5, '外侧深渊', 'Outer Death-Drop Chasm', '#090D16', false),
    floor('danger-ledge', [3.8, 5.2], [-25.5, -10], 0, '危险崖道', 'B Danger Ledge', '#55606E'),
    floor('low-platform', [-8.2, -4.2], [-22.5, -15.5], -0.6, '下层平台', 'Low Platform', '#394654'),
    floor('nest', [-2, 1.4], [-25.5, -22], 1.85, '鸟巢窗口', 'B Nest Window'),
  ],
  ramps: [ramp('link-descent', 'z', [-4, 0.2], [-12, -8.6], 0, 0.85),
    ramp('low-stairs', 'z', [-7.9, -4.5], [-15.5, -12.4], -0.6, 0)],
  roofRects: [roof('link-arch-roof', [-5.5, 1.5], [-8.6, -3.3], 4.65, 'basalt'),
    roof('nest-roof', [-2.3, 1.7], [-25.8, -21.9], 4.5, 'metal')],
  boxes: [
    ...entrance('b-link', [-1.9, 0.85, -8.2], 4.2, 'basalt'),
    box('link-gallery', 'wall', [-5.55, 2.35, -5.8], [0.5, 4.7, 5], 'basalt', sign('联络廊', 'Link Gallery')),
    box('site-pillar', 'pillar', [-1.8, 2.3, -16.6], [2.15, 4.6, 2.9], 'basalt', sign('岩柱', 'B Pillar')),
    box('radianite-box', 'crate', [1.6, 1, -18.9], [1.7, 2, 2.4], 'metal',
      { visualArchetype: 'radianite_stack', accentHex: '#C2905E' }),
    box('cliff-parapet', 'head_glitch', [3.7, 0.7, -14.65], [0.2, 1.4, 3.6], 'basalt', sign('崖道护墙', 'Cliff Parapet')),
    box('low-retaining-pier', 'pillar', [-5.2, 0.8, -17.9], [1.25, 2.8, 1.5], 'basalt'),
    box('nest-sill', 'head_glitch', [-0.3, 2.55, -22.3], [3.4, 1.4, 0.45], 'metal',
      { ...sign('鸟巢窗台', 'Nest Sill'), visualArchetype: 'window_sill' }),
    ...gate('main-choke', [2.8, 0, -23.1], 2.4, 'basalt', 0.7),
  ],
  slices: [
    slice('low', '左侧低台', 'Low Platform', 'standing', [-6.9, -19.1], [1, -5.5], [0.5, -5.5], 0,
      '左侧岩阶通往比包点低 0.60 米的平台。', 'The stone steps lead to a platform 0.60 m below the site on the left.'),
    slice('danger', '右侧崖道', 'B Danger', 'head_glitch', [4.7, -15.75], [-1.25, -6], [-1.25, -7], 1,
      '沿右侧护栏可看到崖道，护栏外缘紧贴深渊。', 'Find the narrow Danger ledge beside the right-hand parapet and chasm.'),
    slice('pillar', '中央岩柱', 'Pillar Flank', 'crouch', [-3.25, -18.1], [-1.75, -9.5], [-2.25, -9.5], 2,
      '中央岩柱背面的左侧有一处低角。', 'The low corner is beside the rear-left face of the central pillar.'),
    slice('nest-window', '鸟巢窗台', 'Nest Window', 'head_glitch', [-0.4, -22.95], [-1, -11.5], [-0.25, -11.5], 3,
      '鸟巢窗台在主洞旁的高处，窗后地面高 1.85 米。', 'The Nest sill marks the window beside Main, 1.85 m above the site.'),
    slice('crate', '源能箱', 'Radianite Box', 'standing', [2.75, -19.2], [1.25, -13.5], [1.75, -13.5], 4,
      '金属箱立在岩柱右后方与主洞入口之间。', 'The metal crate stands between the pillar and the rear entrance to Main.'),
    slice('b-main', '后方主洞', 'Back B Main', 'standing', [2.45, -24.35], [2.25, -15], [2.75, -15], 4,
      '主洞石门在鸟巢右边，门内地面低于窗台。', 'The stone gateway right of Nest returns to the lower floor of B Main.'),
  ],
  wideSwings: [{ from: 0, at: [0, -5.5] }, { from: 4, at: [2.75, -13.5] }],
});

const corrodeA = buildSite({
  id: 'corrode-a-attack', mapId: 'corrode', side: 'attack', environment: 'open_sky',
  nameZh: '穿过精炼厂进攻 A 点', nameEn: 'Refinery Arch Entry',
  summaryZh: '从左侧石龛穿过精炼厂拱门。盐仓左边是金属栈道，右边是肘区，吊车平台位于右后方。',
  summaryEn: 'Pass the stone alcove into the refinery. The salt silo separates the left catwalk from Elbow and the crane gantry on the far right.',
  playerSpawn: [3, 0, 3.8, Math.PI / 2],
  floorZones: [floor('catwalk', [-6, -3.2], [-20.5, -15.5], 0.75, '金属栈道', 'Metal Catwalk', '#65717C'),
    floor('brine-strip', [-2.6, 2.8], [-21.1, -18.8], 0, '浅卤水渠', 'Flooded Brine Strip', '#334E5C'),
    floor('crane-deck', [1.8, 7.2], [-24.5, -20], 2.45, '起重机平台', 'A Crane Gantry', '#79818A')],
  ramps: [ramp('catwalk-ramp', 'z', [-5.7, -3.5], [-15.5, -12.2], 0.75, 0),
    ramp('crane-service-ramp', 'x', [-3.9, 1.8], [-24.2, -22.1], 0, 2.45)],
  roofRects: [roof('refinery-main', [-4, 2.3], [-9, -1], 3.9, 'brick'),
    roof('pocket-roof', [-5.6, -3.8], [-6.6, -3.5], 3, 'sandstone')],
  boxes: [
    ...entrance('refinery-arch', [-0.9, 0, -9], 4.6, 'sandstone'),
    box('main-buttress', 'wall', [2.25, 2, -4.9], [0.5, 4, 9.1], 'brick', sign('精炼厂', 'Refinery')),
    box('refinery-salt-bins', 'crate', [1.3, 1.35, -5.65], [1.4, 2.7, 2.2], 'wood',
      { ...sign('原盐料箱', 'Raw Salt Bins'), accentHex: '#CAC3B6' }),
    box('pocket-front', 'wall', [-4.2, 1.5, -1.65], [0.8, 3, 3.7], 'sandstone'),
    box('refinery-arch-abutment', 'wall', [-2.85, 1.8, -7.3], [2.8, 3.6, 0.8], 'sandstone'),
    box('pocket-back', 'wall', [-4.2, 1.5, -7.8], [0.8, 3, 2.4], 'sandstone'),
    box('pocket-front-return', 'wall', [-4.9, 1.5, -3.45], [1.4, 3, 0.3], 'brick'),
    box('pocket-back-return', 'wall', [-4.9, 1.5, -6.65], [1.4, 3, 0.3], 'brick'),
    box('pocket-outer', 'wall', [-5.6, 1.5, -5.1], [0.4, 3, 3.6], 'brick'),
    ...createOctagonalPillarBoxes({ id: 'salt-silo', origin: [0, 0, -16.8],
      width: 3.3, height: 5.2, surface: 'salt_crust', accentHex: '#F1F5F9' }),
    ...gate('link-door', [-6.2, 0, -14.9], 2.35, 'brick', 1, 'x'),
    box('catwalk-grate', 'platform', [-4.6, 0.64, -18], [2.8, 0.22, 5], 'metal',
      { ...sign('栈道', 'Catwalk'), visualArchetype: 'catwalk_deck' }),
    box('catwalk-rail', 'head_glitch', [-3.3, 1.45, -16.95], [0.2, 1.4, 2.9], 'metal', sign('护栏', 'Catwalk Rail')),
    box('elbow-return', 'wall', [5.65, 1.8, -17.8], [3.1, 3.6, 0.8], 'brick', sign('肘区', 'A Elbow')),
    box('crane-foundation', 'platform', [4.5, 1.225, -22.25], [5.4, 2.45, 4.5], 'metal'),
    box('crane-mast', 'pillar', [6.6, 3.75, -23.6], [0.8, 2.6, 0.8], 'metal'),
    box('crane-boom', 'trim', [3.5, 4.9, -23.6], [7.4, 0.45, 0.65], 'metal',
      { solidCover: false, minimapRole: 'roof', accentHex: '#D69B4A', ...sign('吊臂', 'Crane Boom') }),
  ],
  slices: [
    slice('pocket', '石龛', 'A Pocket', 'crouch', [-4.75, -5.1], [-1, 1.5], [-1, 0], 0,
      '从大厅看向左侧石龛，凹位上方有一小片屋顶。', 'The small roof marks the recessed stone pocket left of A Main.'),
    slice('crane', '吊车平台', 'A Crane', 'standing', [4.7, -21.4], [-0.5, -2.5], [-0.5, -3.75], 1,
      '右后方吊臂下的平台比包点高 2.45 米。', 'The deck beneath the far-right crane boom is 2.45 m above the site.'),
    slice('elbow', '右侧肘区', 'Fortress Elbow', 'standing', [6, -16.35], [-0.25, -6.5], [-0.25, -7.25], 2,
      '右边砖墙伸出的拐角通向肘区。', 'The projecting brick corner on the right marks Elbow.'),
    slice('link', '中路石门', 'A Link', 'standing', [-7.2, -15.1], [-1, -8.5], [-1, -10], 2,
      '通往中路的门洞位于盐仓左侧。', 'The opening to Mid lies left of the salt silo.'),
    slice('rail', '栈道护栏', 'Catwalk Rail', 'head_glitch', [-4.2, -18.1], [0, -12.5], [0.5, -12.5], 3,
      '金属坡道接到栈道，护栏下方能看到落差。', 'The metal ramp meets the raised catwalk beside its rail.'),
    slice('silo', '盐仓侧面', 'Silo Flank', 'crouch', [1.8, -17.6], [1.25, -14.75], [1.75, -14.75], 4,
      '浅色盐仓在卤水渠前，右侧棱面后有一道空隙。', 'At the brine strip, look beside the right facet of the pale silo.'),
  ],
  wideSwings: [{ from: 0, at: [-1, -1.25] }, { from: 1, at: [-0.5, -4.5] }],
});

const corrodeB = buildSite({
  id: 'corrode-b-defense', mapId: 'corrode', side: 'defense', environment: 'open_sky',
  nameZh: '从连接廊回防 B 点', nameEn: 'Connector to B Arch',
  summaryZh: '从右侧石拱门下坡，砖窑和卤水管在左，盐渣堆位于中央。右侧塔楼俯瞰后方双墩石门。',
  summaryEn: 'Descend from Connector to the right-hand arch. The kiln and brine pipe stand left of the slag mound, opposite Tower and the rear gateway.',
  playerSpawn: [2.9, 0.4, 3.9, 0],
  floorZones: [floor('ct-deck', [-1.5, 5.5], [-8.65, 5.5], 0.4, '连接廊', 'CT Connector'),
    floor('salt-slag-mound', [-2.4, 1.65], [-19.4, -15.3], 0.45, '盐渣堆', 'Salt Slag Mound', '#E5E7EB'),
    floor('tower-bastion', [2.8, 6.4], [-22.5, -18.5], 2.2, '石塔', 'B Tower Bastion')],
  ramps: [ramp('ct-downhill', 'z', [-0.4, 3.8], [-11.4, -8.65], 0, 0.4),
    ramp('slag-ramp', 'z', [-2, 1.6], [-15.3, -12.8], 0.45, 0)],
  roofRects: [roof('connector-roof', [-1.5, 5.5], [-8.65, -3.8], 4.15, 'sandstone'),
    roof('tower-canopy', [2.8, 6.4], [-22.5, -20.8], 5.5, 'wood')],
  boxes: [
    ...entrance('ct-arch', [1.7, 0.4, -8.2], 4.2, 'sandstone'),
    box('connector-return', 'wall', [5.3, 2, -4.9], [0.7, 4, 6.4], 'brick', sign('连接廊', 'Connector')),
    box('kiln-furnace', 'wall', [-7, 1.75, -13.8], [2.8, 3.5, 2.3], 'brick',
      { ...sign('盐窑', 'Kiln Furnace'), visualArchetype: 'kiln_furnace', accentHex: '#984A38' }),
    box('smokestack', 'pillar', [-7.4, 4.75, -14], [1, 2.5, 1], 'brick',
      { visualArchetype: 'kiln_furnace', accentHex: '#8A4133' }),
    box('brine-pipe', 'head_glitch', [-4.5, 0.7, -15.8], [3.1, 1.4, 0.68], 'metal', sign('卤水管', 'Brine Pipe')),
    box('slag-crate', 'crate', [-0.35, 1.65, -17.4], [2.05, 2.4, 1.9], 'salt_crust',
      { ...sign('盐晶箱', 'Salt Slag Crate'), accentHex: '#F1F5F9' }),
    box('pipe-bridge', 'trim', [-0.35, 4.4, -17.4], [14.6, 0.67, 0.78], 'metal', { solidCover: false, minimapRole: 'roof' }),
    box('tower-foot', 'platform', [4.6, 1.1, -20.5], [3.6, 2.2, 4], 'sandstone'),
    box('elbow-buttress', 'wall', [6.85, 1.65, -13], [2.1, 3.3, 1], 'sandstone', sign('肘区', 'B Elbow')),
    ...createArchwayPortalBoxes({ id: 'b-main-gateway', origin: [-1.2, 0, -23.7], openingWidth: 3.6,
      wallWidth: 1.8, clearance: 4.8, depth: 1.65, surface: 'sandstone' }),
  ],
  slices: [
    slice('tower', '右后方石塔', 'B Tower', 'standing', [4.45, -20.3], [3.5, -1], [2.25, -1], 0,
      '右后的石塔位于高处，能从连接廊看见平台边。', 'The elevated lip of the rear-right tower is visible from Connector.'),
    slice('elbow', '右侧肘区', 'B Elbow', 'crouch', [6.65, -15.2], [1, -3.75], [1, -5.25], 1,
      '右侧近点在肘区扶壁后，低于塔楼。', 'The near Elbow recess lies below Tower, behind the right buttress.'),
    slice('pipe', '卤水管', 'Brine Pipe', 'head_glitch', [-4.75, -16.65], [0.5, -6.5], [0.5, -7.75], 2,
      '横放的卤水管位于砖窑与盐渣堆之间。', 'The horizontal brine pipe runs between the kiln and the slag mound.'),
    slice('kiln', '砖窑侧面', 'Kiln Flank', 'standing', [-6.6, -12.25], [0.25, -8], [0.25, -9.5], 2,
      '左侧红砖烟囱标出了盐窑的位置。', 'The red-brick smokestack marks the kiln on the left.'),
    slice('slag', '盐渣堆', 'Slag Mound', 'standing', [-1.75, -18.55], [-0.5, -13.5], [-1, -13.5], 3,
      '包点中间的盐晶箱立在浅色凸台上。', 'The salt-crusted crate sits on the pale mound in the middle of the site.'),
    slice('gateway', '双墩石门', 'B Arch', 'crouch', [-1.1, -24.95], [-1.25, -15.25], [-1.75, -15.25], 3,
      '深处的主道由两座厚石墩围成。', 'The twin stone buttresses frame B Main at the back of the site.'),
  ],
  wideSwings: [{ from: 0, at: [1.25, -1] }, { from: 1, at: [1, -6.25] }],
});

export const ROUTES_PACK_4: readonly PreaimShardRoute[] = [sunsetB, sunsetA, abyssA, abyssB, corrodeA, corrodeB];

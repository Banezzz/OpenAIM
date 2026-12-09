import { MAP_META_PACK_1, ROUTES_PACK_1, ClassicSite, ascentMachinery, truckAndTriple,
  backSitePillars, shippingTube, hookah, garage, defaultStack, shrine, timberLogs, gallery, makeClassicRoute } from './preaimPack1';
import { MAP_META_PACK_2, ROUTES_PACK_2 } from './preaimPack2';
import { MAP_META_PACK_3, ROUTES_PACK_3 } from './preaimPack3';
import { MAP_META_PACK_4, ROUTES_PACK_4 } from './preaimPack4';

import type {
  PreaimMapId,
  PreaimRouteId,
  PreaimSide,
  PreaimStance,
  Vec3Like,
  AabbLike,
  AabbBox,
  PreaimDefenderAngle,
  PreaimMapMeta,
  PreaimMapRoute,
  OverPeekEvaluation,
  PreaimErrorDecomposition,
} from './preaimTypes';
import {
  PREAIM_PLAYER_EYE_HEIGHT,
  PREAIM_PLAYER_CROUCH_EYE_HEIGHT,
  PREAIM_BOT_STANDING_HEAD_OFFSET,
  PREAIM_BOT_CROUCH_HEAD_OFFSET,
} from './preaimTypes';

export * from './preaimTypes';

const RAD_TO_DEG = 180 / Math.PI;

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
export function getPreaimFloorSurface(route: PreaimMapRoute, x: number, z: number) {
  const contains = (rect: { xRange: readonly [number, number]; zRange: readonly [number, number] }) =>
    x >= rect.xRange[0] && x <= rect.xRange[1] && z >= rect.zRange[0] && z <= rect.zRange[1];
  for (const ramp of route.ramps) {
    if (contains(ramp)) return ramp;
  }
  for (let i = route.floorZones.length - 1; i >= 0; i--) {
    if (contains(route.floorZones[i])) return route.floorZones[i];
  }
  return undefined;
}

const routeRims = new WeakMap<PreaimMapRoute, AabbBox[]>();

/** Movement-only barriers. Overlaid bridge decks and ramps carve openings in a chasm. */
export function getPreaimVoidBarriers(route: PreaimMapRoute): readonly AabbBox[] {
  const cached = routeRims.get(route);
  if (cached) return cached;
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
        if (getPreaimFloorSurface(route, (xs[i - 1] + xs[i]) / 2, (zs[j - 1] + zs[j]) / 2) !== zone) continue;
        barriers.push({
          min: { x: xs[i - 1], y: -Infinity, z: zs[j - 1] },
          max: { x: xs[i], y: Infinity, z: zs[j] },
        });
      }
    }
  }
  routeRims.set(route, barriers);
  return barriers;
}

export function getFloorElevationAt(route: PreaimMapRoute, x: number, z: number): number {
  const surface = getPreaimFloorSurface(route, x, z);
  if (!surface) return route.baseFloorY;
  if ('elevationY' in surface) return normalizeZero(surface.elevationY);
  const alongX = surface.slopeAxis === 'x';
  const [lo, hi] = alongX ? surface.xRange : surface.zRange;
  const t = hi > lo ? ((alongX ? x : z) - lo) / (hi - lo) : 0;
  return normalizeZero(surface.yAtMin + t * (surface.yAtMax - surface.yAtMin));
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

function ascentAMain() {
  const s = new ClassicSite('brick');
  s.wall('main-west', -9.5, 0.4, -9, 1.2);
  s.wall('main-east', 4.8, 9.5, -4.9, 1.2);
  s.roof('main-hall-roof', [0.2, 5.1], [-9, 1.2]);
  s.room('wine', [6.8, 0, -6.8], 3.6, 4, '-x', 3.05, ['红酒凹室', 'Wine'], 'brick', '#9a5b47');
  s.block('wine-cabinet', [3.75, 0, -6.25], [2.3, 2.6, 0.34],
    { kind: 'crate', surface: 'wood', accentHex: '#74513d' }, ['酒柜', 'Wine Cabinet']);
  s.wall('wine-return', 3.7, 5.1, -8.65, -8.32);
  s.entrance('main-arch', 0.8, 4.4, -9, ['A 大砖拱', 'A Main']);
  s.room('tree', [-7.3, 0, -15.3], 4.1, 3.8, '+x', 2.4, ['树屋', 'Tree'], 'plaster');
  s.block('tree-door', [-6.95, 0, -14.1], [1.5, 2.7, 0.28], { surface: 'metal', visualArchetype: 'blast_door' });
  s.block('door-switch', [-5.3, 1, -16.9], [0.26, 0.52, 0.45], { surface: 'metal' }, ['关门开关', 'Door Switch']);
  ascentMachinery(s, [-1, -17.5], [3.25, -17.05], 1);
  gallery(s, 'heaven', [-7, 7.6], [-26, -21], 2.55, ['二楼栈桥', 'Heaven Rafters']);
  s.room('heaven-window', [-4.1, 2.55, -23.5], 5.6, 4.9, '+z', 3.7, ['二楼玻璃窗', 'Heaven Window']);
  s.block('window-glass', [-4.1, 2.55, -21.18], [3.7, 0.82, 0.08], { kind: 'railing', visualArchetype: 'window_sill' });
  s.block('rafter-rail', [3.1, 2.55, -21.1], [8.6, 0.62, 0.12], { kind: 'railing', surface: 'metal' });
  s.low('hell-bunker', [1.4, 0, -21.45], 2.1, 0.55, ['桥下矮墙', 'Hell']);
  return s;
}

const ASCENT_A_MAIN_ROUTE = makeClassicRoute(
  'ascent-a-main', 'ascent', 'attack', ['A 大进点', 'A Main Entry'],
  ['从大厅右转进入砖廊，清过红酒凹室后再从拱门观察露天包点。',
    'Turn from Lobby into the brick hall. Clear Wine before slicing the courtyard from the arch.'],
  [-3.4, 0, 4.2], ascentAMain(), [
    [['红酒', 'Wine'], 'standing', [7.75, 0, -7.6], [3.9, -3.7], [3.9, -4.6]],
    [['树屋门', 'Tree Door'], 'standing', [-5.95, 0, -14.75], [6.25, -6.95], [5.65, -6.95]],
    [['门开关', 'Door Switch'], 'crouch', [-5, 0, -16.35], [5.65, -6.95], [5.05, -6.95]],
    [['发电机', 'Generator'], 'standing', [-2.05, 0, -15.95], [5.05, -6.95], [4.45, -6.95]],
    [['桥下', 'Hell'], 'head_glitch', [1.4, 0, -22.3], [4.45, -6.95], [3.85, -6.95]],
    [['二楼栈桥', 'Heaven Rafters'], 'standing', [3.2, 2.55, -22.4], [3.85, -6.95], [3.65, -6.95]],
    [['骰子箱', 'Dice'], 'standing', [5.05, 0, -17.6], [3.65, -6.95], [3.15, -6.95]],
  ], [[[4.45, -6.95], 1], [[3.15, -6.95], 3]],
);

function ascentBMain() {
  const s = new ClassicSite('brick');
  s.wall('shed-west', -9.5, -4.8, -9, 1);
  s.wall('shed-east', -0.6, 9.5, -3.5, 1);
  s.wall('shed-return', -0.6, 1.2, -3.8, -3.5);
  s.wall('shed-corner', 0.9, 9.5, -9, -3.5);
  s.roof('shed-roof', [-5, -0.25], [-9, 1]);
  s.roof('shed-recess-roof', [-0.25, 1.2], [-9, -3.5]);
  s.entrance('b-main', -4.4, -0.8, -9, ['B 大拱门', 'B Main Arch']);
  s.low('lane-parapet', [-5.65, 0, -17.8], 0.44, 11.4, ['外道矮墙', 'Lane Parapet']);
  s.arch('ct-stairs', [4, 0, -14.65], 2.5, ['警家石拱', 'CT Stairs']);
  s.room('market', [7, 0, -17.9], 4, 4.3, '+z', 2.5, ['市场', 'Market']);
  s.block('market-door', [8.5, 0, -15.5], [0.82, 2.75, 0.38], { surface: 'metal', visualArchetype: 'blast_door' });
  timberLogs(s, 3.5, -17.8);
  s.floor('canal-pit', [-5.38, 2], [-23.5, -15.5], -1.05, ['下沉包点', 'Sunken Site']);
  s.ramp('site-stairs', 'z', [-5.38, 2], [-15.5, -12.5], -1.05, 0, ['包点石阶', 'Site Stairs']);
  s.crate('pit-crate', -2.5, -19, -1.05);
  s.crate('pit-crate-rear', -3.2, -20.7, -1.05);
  s.floor('boat-floor', [-4.95, 1.25], [-26.7, -23.5], -1.05, ['船屋地面', 'Boat House Floor']);
  s.room('boat-house', [-1.85, -1.05, -25.1], 6.2, 3.2, '+z', 3.1, ['船屋', 'Boat House'], 'wood');
  return s;
}

const ASCENT_B_MAIN_ROUTE = makeClassicRoute(
  'ascent-b-main', 'ascent', 'attack', ['B 大进点', 'B Main Entry'],
  ['从工棚拐角进入运河包点，沿上层步道观察市场，再下石阶清船屋。',
    'Turn through the shed onto the upper walkway. Check Market before descending the steps to Boat House.'],
  [2.8, 0, 4], ascentBMain(), [
    [['工棚内角', 'B Main Arch'], 'standing', [0.35, 0, -4.95], [-2.25, -1.25], [-2.85, -2.05]],
    [['警家石阶', 'Stairs'], 'standing', [2.85, 0, -16.25], [-3.15, -3.9], [-3.15, -5.15]],
    [['市场门', 'Market Door'], 'standing', [7.15, 0, -15.65], [-2.7, -16.65], [-3.45, -15.65]],
    [['木堆', 'Logs'], 'head_glitch', [4.55, 0, -18.7], [-3.35, -15.1], [-3.35, -14.1]],
    [['外道', 'Lane'], 'standing', [-7.65, 0, -18.9], [-3.75, -13.7], [-3.75, -12.7]],
    [['下沉包点', 'Site Pit'], 'crouch', [-1.75, -1.05, -20.55], [-1.85, -15], [-0.85, -15]],
    [['船屋', 'Boat House'], 'standing', [-3.05, -1.05, -25.45], [-0.75, -15.5], [-0.75, -16.5]],
  ], [[[-3.25, -6.25], 1], [[-3.75, -13], 3]],
);

function bindAShort() {
  const s = new ClassicSite('sandstone');
  s.wall('short-market', -1.3, 9.5, -4.4, 0.8);
  s.wall('short-turn', -1.3, 1.15, -4.7, -4.4);
  s.wall('short-east-return', 0.8, 9.5, -9, -4.7);
  s.wall('short-west', -9.5, -5.8, -9, -5.6);
  s.room('teleporter', [-7.45, 0, -3.6], 4.1, 3.2, '+x', 2.4, ['传送门凹室', 'Teleporter Cubby'], 'metal', '#436978');
  s.block('short-boxes', [-5.1, 0, -6.1], [1.35, 2, 1.65], { kind: 'crate', surface: 'wood', accentHex: '#886447' }, ['短道木箱', 'Short Boxes']);
  s.entrance('short-choke', -5.4, -1.2, -9, ['A 短入口', 'A Short']);
  s.room('lamps', [-7.8, 0, -12.25], 5.7, 3.45, '+x', 2.7, ['油灯房', 'Lamps']);
  s.block('close-box', [-4.75, 0, -13.45], [1.3, 1.7, 1.45], { kind: 'crate', surface: 'wood' });
  truckAndTriple(s, [-1.35, -17.1], [2.85, -18.9], 1);
  s.room('showers', [6.8, 0, -21.3], 4.6, 3.6, '+z', 2.65, ['浴室', 'Showers'], 'stone_tile', '#6397a4');
  s.floor('tower-floor', [-4.8, 1.5], [-27, -23.2], 2.65, ['高塔地板', 'Heaven Tower']);
  s.room('tower', [-1.65, 2.65, -25.1], 6.3, 3.8, '+z', 3.55, ['高塔窗口', 'Tower Window']);
  return s;
}

const BIND_A_SHORT_ROUTE = makeClassicRoute(
  'bind-a-short', 'bind', 'attack', ['A 短推进', 'A Short Push'],
  ['从短道木箱旁切入油灯房门线，以卡车平板和三箱为掩体查看浴室与高塔。',
    'Round Short Boxes toward Lamps, then use the flatbed and Triple to clear Bath and Tower.'],
  [3.2, 0, 3.8], bindAShort(), [
    [['油灯房门', 'Lamps Door'], 'standing', [-6.45, 0, -12.4], [0.25, -8], [-0.75, -8]],
    [['近点木箱', 'Close Box'], 'crouch', [-4.35, 0, -15.15], [0, -8], [-1, -8]],
    [['卡车平板', 'Truck'], 'head_glitch', [0.48, 0, -15.25], [-7.25, -10.25], [-8.25, -10.25]],
    [['三箱', 'Triple Box'], 'standing', [2.9, 0, -17.1], [-8.25, -10.5], [-7.25, -10.5]],
    [['浴室出口', 'Showers Exit'], 'standing', [7.15, 0, -19.4], [0.65, -15.45], [0.65, -14.45]],
    [['高塔窗口', 'Heaven Tower'], 'standing', [-2.3, 2.65, -25.2], [0.25, -14.5], [0.25, -13.5]],
  ], [[[-1.5, -8], 1], [[4.5, -16.5], 3]],
);

function bindBLong() {
  const s = new ClassicSite('sandstone');
  s.wall('long-east', -1.1, 9.5, -2.5, 5.8);
  s.room('b-teleporter', [-6.5, 0, 1.8], 3.6, 3.6, '+x', 2.5, ['传送门', 'B Teleporter'], 'metal', '#436978');
  // The four chamfers join the long walls to the short ends of the open garden.
  s.wall('garden-west', -6.4, -6, -8.9, -1.8);
  s.wall('garden-east', 2.4, 2.8, -8.9, -3.25);
  s.wall('garden-northeast', 0.8, 2.8, -3.25, -2.35);
  s.wall('garden-north-return', -1.1, 0.8, -2.65, -2.35);
  for (let i = 0; i < 4; i++) {
    const depth = (4 - i) * 0.38;
    const west = -6.4 + i * 0.4, east = 2.8 - i * 0.4;
    s.wall('garden-nw-' + i, west, west + 0.4, -1.8 - depth, -1.8);
    s.wall('garden-ne-' + i, east - 0.4, east, -2.8 - depth, -2.8);
    s.wall('garden-sw-' + i, west, west + 0.4, -9, -9 + depth);
    s.wall('garden-se-' + i, east - 0.4, east, -9, -9 + depth);
  }
  s.entrance('garden-arch', -3.2, 0.8, -9, ['花园拱门', 'Garden Arch']);
  s.room('elbow', [-7.15, 0, -15.5], 5.8, 3.8, '+x', 2.45, ['手肘通道', 'Elbow']);
  s.wall('elbow-turn', -9, -7.2, -15.75, -15.38);
  hookah(s, 6.8, -13.2, '-x');
  shippingTube(s, 0.05, -17.6);
  backSitePillars(s, -3.3, -21.9, -1);
  s.floor('hall-floor', [-6.55, 8.8], [-27.2, -23.55], 0.35, ['后厅地板', 'B Hall']);
  s.arch('hall-west', [-4.5, 0.35, -23.8], 2.6, ['左侧拱门', 'West Hall Arch']);
  s.arch('hall-east', [1.55, 0.35, -23.8], 2.6, ['右侧拱门', 'East Hall Arch']);
  s.wall('hall-pier', -1.5, -0.15, -24, -23.6, 0.35);
  s.low('hall-parapet', [-2.18, 0.35, -24.3], 1.8, 0.5, ['后厅矮墙', 'Hall Parapet']);
  s.room('ct-door', [6.7, 0.35, -25.5], 4, 3.3, '+z', 2.5, ['警家门', 'CT Door']);
  s.roof('hall-arcade', [-6.55, 4.25], [-27, -23.55], 3.8);
  return s;
}

const BIND_B_LONG_ROUTE = makeClassicRoute(
  'bind-b-long', 'bind', 'attack', ['B 长进点', 'B Long Entry'],
  ['穿过传送门旁的花园，依次查看手肘、钩子房窗口和橙色通道后的双拱。',
    'Cross Garden from the teleporter. Check Elbow and Hookah before the twin arches behind Tube.'],
  [-3.2, 0, 4], bindBLong(), [
    [['花园拱门', 'Garden Arch'], 'standing', [1.4, 0, -6.8], [-5.5, -1.3], [-4.5, -1.3]],
    [['手肘', 'Elbow'], 'standing', [-5.65, 0, -15.6], [-2.95, -6.5], [-0.05, -6.5]],
    [['钩子房窗口', 'Hookah Window'], 'standing', [5.85, 1.45, -12.65], [-3.05, -6.65], [-4.05, -6.65]],
    [['后点柱', 'Back Site'], 'crouch', [-4.45, 0, -23.35], [-1.9, -12.2], [-2.9, -12.2]],
    [['后厅矮墙', 'Hall Door'], 'head_glitch', [-2.8, 0.35, -25.55], [-2.25, -14], [-1.25, -14]],
    [['警家门', 'CT Door'], 'standing', [6.05, 0.35, -25.65], [1.45, -14.5], [2.45, -14.5]],
  ], [[[-1.75, -8], 1], [[1.5, -12], 3]],
);

function havenALong() {
  const s = new ClassicSite('plaster');
  s.floor('lower-long', [-0.5, 7.6], [-6, 6], -0.75, ['长道低位', 'Lower A Long']);
  s.wall('long-inner', -9.5, 1.55, -11.95, 1.6, -0.75, 4.3);
  s.wall('long-outer', 7.2, 9.5, -12, 5.7, -0.75, 4.3);
  s.low('sandbags', [5.9, -0.75, -4.85], 2.4, 0.8, ['长道沙袋', 'Sandbags'], 'stone_tile');
  s.ramp('long-ramp', 'z', [1.55, 7.2], [-12, -6], 0, -0.75, ['长道斜坡', 'A Long Ramp']);
  s.entrance('ramp-crest', 1.6, 5.4, -12, ['斜坡出口', 'Ramp Crest']);
  s.room('graffiti', [7.325, 0, -16.9], 4.8, 3.65, '-x', 2.7, ['涂鸦墙角', 'Graffiti Corner']);
  s.floor('sewer-floor', [-9, -6.6], [-18.5, -15], -0.65, ['短道下水道', 'Sewer']);
  s.ramp('sewer-exit', 'x', [-6.6, -3.5], [-18.5, -15], -0.65, 0, ['短道出口', 'Sewer Exit']);
  s.arch('sewer-arch', [-6.6, -0.65, -16.75], 2.55, ['下水道拱门', 'Sewer Arch'], 'x');
  s.arch('a-link', [-6.4, 0, -23.4], 2.8, ['警家连廊', 'A Link']);
  shrine(s, 0.15, -18.2);
  gallery(s, 'monastery', [-3.6, 4.2], [-27, -22.5], 2.65, ['二楼与桥下', 'Heaven and Hell']);
  s.room('heaven-window', [0.3, 2.65, -24.75], 7.8, 4.5, '+z', 4.1, ['寺院二楼窗', 'Heaven Window'], 'wood');
  return s;
}

const HAVEN_A_LONG_ROUTE = makeClassicRoute(
  'haven-a-long', 'haven', 'attack', ['A 长接斜坡', 'A Long and Ramp'],
  ['从长道低位越过沙袋线，上坡后查看涂鸦墙、下水道出口及寺院二楼。',
    'Start below site at Long, clear Sandbags and climb to the graffiti wall, Sewer and monastery window.'],
  [1.9, -0.75, 3.8], havenALong(), [
    [['沙袋', 'Sandbags'], 'head_glitch', [6.2, -0.75, -5.65], [0.35, 2.45], [1.35, 2.45]],
    [['涂鸦墙角', 'Graffiti Corner'], 'standing', [5.95, 0, -17.15], [4.25, -8.25], [3.65, -9.05]],
    [['下水道', 'Sewer Exit'], 'standing', [-7.15, -0.65, -16.9], [3.7, -11.1], [3.5, -12]],
    [['包点佛塔', 'Default Shrine'], 'standing', [-2.7, 0, -18.55], [3.7, -11.15], [2.9, -11.15]],
    [['桥下', 'Hell'], 'crouch', [0.3, 0, -24.5], [2.8, -13.5], [3.8, -13.5]],
    [['二楼窗口', 'Heaven Window'], 'standing', [2.4, 2.65, -24.65], [2.85, -13.5], [1.85, -13.5]],
    [['警家连廊', 'CT Connector'], 'standing', [-6.3, 0, -24.15], [1.75, -13.5], [0.75, -13.5]],
  ], [[[3.25, -10.25], 1], [[4.75, -8.75], 3]],
);

function havenCLong() {
  const s = new ClassicSite('plaster');
  s.wall('long-west', -9.5, -6.4, -9.6, 0.5);
  s.wall('long-east-near', -2.2, 9.5, -3.8, 0.5);
  s.wall('long-east-far', -2.2, 9.5, -9.6, -5.9);
  s.wall('cubby-back', 0.8, 9.5, -6.2, -3.5);
  s.wall('cubby-north', -2.2, 1.1, -3.8, -3.5);
  s.wall('cubby-south', -2.2, 1.1, -6.2, -5.9);
  s.entrance('long-choke', -5.45, -2.2, -9.6, ['C 长道出口', 'C Long']);
  timberLogs(s, 3.2, -13.8);
  garage(s, 7.2, -18.05, 1);
  defaultStack(s, 1);
  s.floor('back-plat', [-6.9, -3], [-24.3, -20.6], 0.65, ['包点后高台', 'Back Plat']);
  s.crate('plat-crate', -4.8, -21.55, 0.65);
  s.ramp('plat-steps', 'z', [-6.9, -3], [-20.6, -18.6], 0.65, 0, ['高台石阶', 'Plat Steps']);
  s.arch('c-link', [5.4, 0, -22.6], 2.8, ['警家连廊', 'C Link']);
  s.wall('corner-return', -9.3, -7.25, -24.6, -24.2);
  return s;
}

const HAVEN_C_LONG_ROUTE = makeClassicRoute(
  'haven-c-long', 'haven', 'attack', ['C 长清点', 'C Long Entry'],
  ['从大厅左转上长道，先排右手凹室，再切开木堆、车库及后高台。',
    'Turn left from Lobby onto Long. Clear the recessed Cubby before Logs, Garage and Back Plat.'],
  [2.5, 0, 3.8], havenCLong(), [
    [['长道凹室', 'C Cubby'], 'standing', [0.25, 0, -5.15], [-3.65, -2.75], [-3.75, -3.75]],
    [['木堆', 'Logs'], 'head_glitch', [4.1, 0, -15.45], [-4.35, -7.15], [-4.45, -8.05]],
    [['车库侧门', 'Garage Side'], 'standing', [6.15, 0, -16.55], [-4.35, -7.3], [-4.55, -8.2]],
    [['默认箱', 'Default Stack'], 'standing', [-1.13, 0, -19.05], [-2.85, -13.85], [-3.4, -14.95]],
    [['后高台', 'Back Plat'], 'standing', [-5.65, 0.65, -23.5], [-5, -11.25], [-6, -11.25]],
    [['深角', 'Site Corner'], 'crouch', [-7.8, 0, -26.95], [-5.25, -12], [-4.25, -12]],
    [['警家连廊', 'CT Cross'], 'standing', [4.75, 0, -24.1], [-4, -15.25], [-4, -16.25]],
  ], [[[-4.25, -8.75], 1], [[-6, -11.75], 3]],
);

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

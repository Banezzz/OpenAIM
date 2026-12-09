import type { AppLanguage } from './types';
import type {
  PreaimSide as PreaimRouteSide,
  PreaimStance,
  Vec3Like,
  AabbLike,
  AabbBox,
  PreaimBoxSpec,
  PreaimDefenderAngle,
  PreaimArenaBounds,
  PreaimRouteId, PreaimFloorZoneSpec, PreaimRampSpec, PreaimRoofRectSpec, PreaimSurfaceKind, Vec3Tuple,
  OverPeekEvaluation,
  PreaimMapMeta,
  PreaimMapRoute,
} from './preaimTypes';
export type {
  PreaimSide as PreaimRouteSide,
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
  createArchwayPortalBoxes, createEnclosedRoomBoxes, createHollowTubeContainerBoxes,
  createVehicleTruckBoxes, createOctagonalPillarBoxes,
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

export type PreaimPack1MapId = 'ascent' | 'bind' | 'haven';

export type PreaimPack1RouteId =
  | 'ascent-a-retake'
  | 'ascent-b-retake'
  | 'bind-a-defense'
  | 'bind-b-defense'
  | 'haven-a-defense'
  | 'haven-c-defense';

export interface PreaimShardMapMeta extends PreaimMapMeta {
  id: PreaimPack1MapId;
  routeIds: readonly PreaimPack1RouteId[];
}

export interface PreaimShardRoute extends PreaimMapRoute {
  id: PreaimPack1RouteId;
  mapId: PreaimPack1MapId;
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

export function getFloorElevationAt(route: Pick<PreaimMapRoute, 'ramps' | 'floorZones' | 'baseFloorY'>, x: number, z: number): number {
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

type XZ = readonly [number, number];
type Label = readonly [zh: string, en: string];
type Style = Pick<PreaimBoxSpec, 'surface' | 'accentHex' | 'kind' | 'visualArchetype' | 'minimapRole'>;
type Slice = readonly [callout: Label, stance: PreaimStance, feet: Vec3Tuple, safe: XZ, peek: XZ];
type WideSwing = readonly [position: XZ, unclearedStartIndex: number];

const classicBounds: PreaimArenaBounds = { xMin: -9.5, xMax: 9.5, zMin: -29, zMax: 6, ceilingY: 7.2 };

/** The boxes, minimap footprints and floor samples all use the same world coordinates. */
export class ClassicSite {
  readonly boxes: PreaimBoxSpec[] = [];
  readonly roofRects: PreaimRoofRectSpec[] = [];
  readonly floorZones: PreaimFloorZoneSpec[] = [];
  readonly ramps: PreaimRampSpec[] = [];
  readonly baseFloorY = 0;
  constructor(readonly surface: PreaimSurfaceKind) {}

  block(id: string, base: Vec3Tuple, size: Vec3Tuple, style: Partial<Style> = {}, label?: Label) {
    const brickHex = this.surface === 'brick' && !style.surface ? '#9a5b47' : undefined;
    this.boxes.push({ id, kind: 'wall', surface: this.surface, accentHex: brickHex, ...style,
      center: [base[0], base[1] + size[1] / 2, base[2]], size,
      ...(label && { labelZh: label[0], labelEn: label[1] }) });
  }

  wall(id: string, x0: number, x1: number, z0: number, z1: number, base = 0, height = 3.6) {
    this.block(id, [(x0 + x1) / 2, base, (z0 + z1) / 2], [x1 - x0, height, z1 - z0]);
  }

  roof(id: string, xRange: XZ, zRange: XZ, bottomY = 3.6) {
    this.roofRects.push({ id, xRange, zRange, bottomY, surface: this.surface });
  }

  floor(id: string, xRange: XZ, zRange: XZ, elevationY: number, label: Label) {
    this.floorZones.push({ id, xRange, zRange, elevationY, walkable: true, labelZh: label[0], labelEn: label[1] });
  }

  ramp(id: string, slopeAxis: 'x' | 'z', xRange: XZ, zRange: XZ, yAtMin: number, yAtMax: number, label: Label) {
    this.ramps.push({ id, slopeAxis, xRange, zRange, yAtMin, yAtMax, labelZh: label[0], labelEn: label[1] });
  }

  arch(id: string, origin: Vec3Tuple, openingWidth: number, label: Label, axis: 'x' | 'z' = 'z') {
    this.addParts(createArchwayPortalBoxes({ id, origin, openingWidth, axis, surface: this.surface,
      wallWidth: 0.45, clearance: 3.1 }), label);
  }

  /** Seal both sides of the site entrance up to the courtyard boundary. */
  entrance(id: string, left: number, right: number, z: number, label: Label, y = 0) {
    this.arch(id, [(left + right) / 2, y, z], right - left, label);
    this.wall(id + '-west-wing', classicBounds.xMin, left - 0.45, z - 0.32, z + 0.32, y);
    this.wall(id + '-east-wing', right + 0.45, classicBounds.xMax, z - 0.32, z + 0.32, y);
  }

  addParts(parts: PreaimBoxSpec[], label: Label, labelFacingYawRad = 0) {
    this.boxes.push(...parts.map((part, i) => i === 0
      ? { ...part, labelZh: label[0], labelEn: label[1], labelFacingYawRad } : part));
  }

  room(id: string, origin: Vec3Tuple, width: number, depth: number, mouth: '+z' | '-z' | '+x' | '-x',
    openingWidth: number, label: Label, surface = this.surface, accentHex?: string) {
    const room = createEnclosedRoomBoxes({ id, origin, width, depth, openingWidth, surface, accentHex,
      axis: mouth.endsWith('x') ? 'x' : 'z', height: 3.45 });
    const labelYaw = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 }[mouth];
    this.addParts(mouth.startsWith('-') ? halfTurn(room.boxes, origin) : room.boxes, label, labelYaw);
    this.roofRects.push(...room.roofRects);
  }

  crate(id: string, x: number, z: number, y = 0, height = 2.05) {
    this.block(id, [x, y, z], [1.65, height, 1.65], { kind: 'radianite', surface: 'metal',
      accentHex: '#359b83', visualArchetype: 'radianite_stack', minimapRole: 'cover' });
  }

  low(id: string, base: Vec3Tuple, width: number, depth: number, label: Label, surface = this.surface) {
    this.block(id, base, [width, 1.4, depth], { kind: 'head_glitch', surface, minimapRole: 'cover' }, label);
  }
}

function halfTurn(parts: PreaimBoxSpec[], origin: Vec3Tuple): PreaimBoxSpec[] {
  return parts.map(b => ({ ...b, center: [2 * origin[0] - b.center[0], b.center[1], 2 * origin[2] - b.center[2]] }));
}

export function ascentMachinery(s: ClassicSite, generator: XZ, dice: XZ, sign: 1 | -1) {
  const [x, z] = generator;
  const metal = { kind: 'crate', surface: 'metal', visualArchetype: 'machinery_generator',
    accentHex: '#275756', minimapRole: 'cover' } as const;
  s.block('generator-housing', [x, 0, z], [1.6, 2.65, 2.6], metal, ['发电机', 'Generator']);
  s.block('generator-vent', [x, 2.65, z - sign * 0.55], [1.3, 0.34, 1.2], metal);
  s.crate('dice-front', dice[0], dice[1]);
  s.crate('dice-rear', dice[0] + sign * 0.65, dice[1] - sign * 1.7);
}

export function truckAndTriple(s: ClassicSite, truck: XZ, triple: XZ, sign: 1 | -1) {
  const origin: Vec3Tuple = [truck[0], 0, truck[1]];
  const parts = createVehicleTruckBoxes({ id: 'truck', origin, surface: 'metal', accentHex: '#588372' });
  s.addParts(sign === 1 ? parts : halfTurn(parts, origin), ['辐能卡车', 'Radianite Truck']);
  s.crate('triple-front', triple[0], triple[1]);
  s.crate('triple-side', triple[0] + sign * 1.7, triple[1]);
  s.crate('triple-deep', triple[0], triple[1] - sign * 1.7);
}

export function backSitePillars(s: ClassicSite, x: number, z: number, sign: 1 | -1) {
  s.addParts(createOctagonalPillarBoxes({ id: 'back-pillar', origin: [x, 0, z],
    width: 1.7, height: 3.3, surface: 'sandstone' }), ['后点柱', 'Back Site Pillar']);
  const outer = x + sign * 3.4;
  s.boxes.push(...createOctagonalPillarBoxes({ id: 'outer-hall-pillar', origin: [outer, 0, z],
    width: 1.2, height: 3.3, surface: 'sandstone' }));
  const end = z + sign * 2.6;
  s.roof('back-site-canopy', [Math.min(x, outer) - 0.85, Math.max(x, outer) + 0.85],
    [Math.min(z, end) - 0.85, Math.max(z, end) + 0.85], 3.3);
}

export function shippingTube(s: ClassicSite, x: number, z: number) {
  s.floor('tube-plinth', [x - 1.5, x + 1.5], [z - 2.65, z + 2.65], 0.25, ['集装箱地台', 'Tube Plinth']);
  s.addParts(createHollowTubeContainerBoxes({ id: 'tube', origin: [x, 0.25, z],
    depth: 5.2, accentHex: '#c46833' }), ['橙色通道', 'Shipping Tube']);
}

export function hookah(s: ClassicSite, x: number, z: number, mouth: '+x' | '-x') {
  s.floor('hookah-deck', [x - 1.8, x + 1.8], [z - 2.25, z + 2.25], 1.45, ['钩子房', 'Hookah']);
  s.room('hookah-window', [x, 1.45, z], 4.5, 3.6, mouth, 2.7, ['钩子房窗口', 'Hookah Window']);
  s.block('hookah-sill', [x + (mouth === '+x' ? 1.62 : -1.62), 1.45, z], [0.35, 1.4, 2.7],
    { kind: 'head_glitch', visualArchetype: 'window_sill', surface: 'wood' });
}

export function defaultStack(s: ClassicSite, sign: 1 | -1) {
  s.crate('default-stack', -0.65 * sign, -17.6);
  s.crate('default-upper', -0.65 * sign, -17.6, 2.05, 1.25);
  s.crate('default-side', 1.05 * sign, -17.6 - 0.35 * sign);
}

export function garage(s: ClassicSite, x: number, z: number, side: 1 | -1) {
  const opening = x - side * 1.8;
  const doorZ = z + side * 1.55, windowZ = z - side * 1.55;
  const bay = (center: number, half: number): XZ => [center - half, center + half];
  s.wall('garage-back', x + side * 1.65 - 0.15, x + side * 1.65 + 0.15, z - 3.2, z + 3.2, 0, 4);
  s.wall('garage-north', x - 1.8, x + 1.8, z + 3, z + 3.2, 0, 4);
  s.wall('garage-south', x - 1.8, x + 1.8, z - 3.2, z - 3, 0, 4);
  s.arch('garage-side-door', [opening, 0, doorZ], 2.2, ['车库侧门', 'Garage Side Door'], 'x');
  s.arch('garage-window', [opening, 0.55, windowZ], 2.5, ['车库窗口', 'Garage Window'], 'x');
  s.block('garage-sill', [opening, 0.55, windowZ], [0.36, 1.4, 2.5],
    { kind: 'head_glitch', visualArchetype: 'window_sill', surface: 'wood' });
  s.floor('garage-floor', bay(x, 1.8), bay(windowZ, 1.55), 0.55, ['车库窗台', 'Garage Window Bay']);
  s.ramp('garage-steps', 'z', bay(x, 1.8), bay(z + side * 0.55, 0.55),
    side === 1 ? 0.55 : 0, side === 1 ? 0 : 0.55, ['车库台阶', 'Garage Steps']);
  s.roof('garage-roof', bay(x, 1.8), bay(z, 3.2), 4);
}

export function shrine(s: ClassicSite, x: number, z: number) {
  const style = { kind: 'pillar', surface: 'wood', accentHex: '#914a41', visualArchetype: 'pagoda_tier' } as const;
  s.block('shrine-base', [x, 0, z], [3, 1.95, 2.8], style, ['包点佛塔', 'Default Shrine']);
  s.block('shrine-eaves', [x, 1.95, z], [3.35, 0.28, 3.2], style);
  s.block('shrine-lantern', [x, 2.23, z], [1.75, 1.15, 1.6], style);
  s.block('shrine-cap', [x, 3.38, z], [2.15, 0.25, 2], style);
}

export function timberLogs(s: ClassicSite, x: number, z: number, alongX = true) {
  const size = (w: number, h: number, d: number): Vec3Tuple => alongX ? [w, h, d] : [d, h, w];
  const wood = { kind: 'head_glitch', surface: 'wood', accentHex: '#855d40' } as const;
  s.block('logs-base', [x, 0, z], size(2.55, 0.82, 1.25), wood, ['木堆', 'Logs']);
  s.block('logs-top', [x, 0.82, z], size(2.55, 0.58, 0.86), wood);
}

/** Upper storeys over playable lower rooms use a suspended slab, never a filled floor zone. */
export function gallery(s: ClassicSite, id: string, xRange: XZ, zRange: XZ, top: number, label: Label, openRight = false) {
  const [x0, x1] = xRange, [z0, z1] = zRange;
  s.block(id + '-deck', [(x0 + x1) / 2, top - 0.24, (z0 + z1) / 2],
    [x1 - x0, 0.24, z1 - z0], { kind: 'platform', visualArchetype: 'catwalk_deck', minimapRole: 'elevated' }, label);
  s.wall(id + '-back', x0, x1, z0, z0 + 0.25, 0, top + 2.7);
  s.wall(id + '-left', x0, x0 + 0.25, z0, z1, 0, top + 2.7);
  s.wall(id + '-right', x1 - 0.25, x1, z0, openRight ? z0 + 0.8 : z1, 0, top + 2.7);
}

export function makeClassicRoute<I extends PreaimRouteId, M extends PreaimPack1MapId>(
  id: I, mapId: M, side: PreaimRouteSide, name: Label, summary: Label, spawn: Vec3Tuple,
  site: ClassicSite, slices: readonly Slice[], swings: readonly WideSwing[],
): PreaimMapRoute & { id: I; mapId: M } {
  const prefix = (suffix: string) => id + '-' + suffix;
  const onFloor = ([x, z]: XZ): Vec3Tuple => [x, getFloorElevationAt(site, x, z), z];
  const angles = slices.map(([label, stance, position, safe, peek], i) => {
    const peekPos = onFloor(peek);
    const tip = stance === 'head_glitch' ? ['贴着矮掩体上沿预瞄', 'Hold just above the low cover at ']
      : stance === 'crouch' ? ['压低准星清蹲位', 'Lower your crosshair for the crouched hold at ']
        : ['平移出掩体清理', 'Slice out to clear '];
    return { id: prefix('angle-' + (i + 1)), order: i + 1, waypointIndex: i, stance, position,
      nameZh: label[0], nameEn: label[1], calloutZh: label[0], calloutEn: label[1],
      safePos: onFloor(safe), peekPos, facingYawRad: facingToward(position, peekPos),
      tipZh: tip[0] + '「' + label[0] + '」。', tipEn: tip[1] + label[1] + '.' };
  });
  const waypoints = angles.map((angle, index) => {
    const dx = angle.peekPos[0] - angle.safePos[0], dz = angle.peekPos[2] - angle.safePos[2];
    const distance = Math.hypot(dx, dz);
    return { index, id: prefix('stage-' + (index + 1)), nameZh: angle.nameZh, nameEn: angle.nameEn,
      position: angle.safePos, radius: 1.25, guideYawRad: Math.atan2(-dx, -dz),
      peekVector: [dx / distance, 0, dz / distance] as Vec3Tuple };
  });
  const scoped = <T extends { id: string }>(data: readonly T[]) => data.map(d => ({ ...d, id: prefix(d.id) }));
  return { id, mapId, side, nameZh: name[0], nameEn: name[1], summaryZh: summary[0], summaryEn: summary[1],
    calloutZh: angles.map(a => a.calloutZh).join(' → '), calloutEn: angles.map(a => a.calloutEn).join(' -> '),
    accentHex: MAP_META_PACK_1.find(m => m.id === mapId)!.accentHex, environment: 'open_sky', baseFloorY: 0,
    arenaBounds: classicBounds, playerSpawn: [...spawn, 0],
    boxes: [...createPerimeterWalls(id, classicBounds), ...scoped(site.boxes)],
    roofRects: scoped(site.roofRects), floorZones: scoped(site.floorZones), ramps: scoped(site.ramps),
    waypoints, angles, overPeekProbes: swings.map(([p, index], i) => ({ id: prefix('swing-' + i),
      wideFloorPos: onFloor(p), unclearedStartIndex: index, descriptionZh: '大拉会同时暴露多个未清架点。',
      descriptionEn: 'A wide swing opens multiple uncleared angles.' })) };
}

function ascentARetake() {
  const s = new ClassicSite('brick');
  s.wall('garden-west', -9.5, 0.5, -9.6, -0.5);
  s.wall('garden-return', -2, 0.5, -0.85, -0.5);
  s.wall('garden-east', 4.9, 9.5, -5.3, 0.7);
  s.wall('garden-door-recess', 7.8, 9.5, -9.6, -5.3);
  s.roof('garden-door-roof', [5.3, 7.8], [-9.6, -5.3]);
  s.roof('tree-connector', [0.12, 5.3], [-9.6, -4.8]);
  s.entrance('garden-arch', 0.6, 4.8, -9.6, ['树屋拱门', 'Garden Arch']);
  gallery(s, 'heaven', [-8.9, -2.6], [-18.3, -13.4], 2.55, ['二楼栈桥', 'Heaven Rafters'], true);
  s.room('window', [-7.4, 2.55, -15.85], 3, 4.9, '+z', 1.9, ['二楼窗', 'Heaven Window']);
  s.low('hell-bunker', [-4.25, 0, -13.65], 2.1, 0.55, ['桥下矮墙', 'Hell']);
  s.block('window-glass', [-7.4, 2.55, -13.52], [1.9, 0.82, 0.08], { kind: 'railing', visualArchetype: 'window_sill' });
  s.block('rafter-rail', [-4.4, 2.55, -13.5], [3.4, 0.62, 0.12], { kind: 'railing', surface: 'metal' });
  ascentMachinery(s, [0.85, -18.5], [-3.25, -20.05], -1);
  s.room('tree', [7.3, 0, -16.2], 4.1, 3.8, '-x', 2.4, ['树屋', 'Tree'], 'plaster');
  s.block('tree-door', [6.95, 0, -17.4], [1.5, 2.7, 0.28], { visualArchetype: 'blast_door', surface: 'metal' });
  s.block('door-switch', [5.3, 1, -14.6], [0.26, 0.52, 0.45], { surface: 'metal' }, ['关门开关', 'Door Switch']);
  s.arch('a-main', [-2.1, 0, -23.5], 3.4, ['A 大砖拱', 'A Main']);
  s.wall('main-west-jamb', -8.9, -4.24, -23.8, -23.18);
  s.wall('main-east-jamb', 0.04, 5, -23.8, -23.18);
  s.room('wine', [-5.8, 0, -25.65], 3.6, 4, '+x', 2.7, ['红酒凹室', 'Wine'], 'brick', '#9a5b47');
  s.roof('main-roof', [-3.9, -0.15], [-28.5, -23.55]);
  return s;
}

export const ASCENT_A_RETAKE_ROUTE = makeClassicRoute(
  'ascent-a-retake', 'ascent', 'defense', ['A 点警家回防', 'A Site Garden Retake'],
  ['从花园拱门查看左侧二楼与桥下，穿过骰子与发电机之间的空地反清 A 大。',
    'Retake from Garden past Hell and Rafters on the left, then cross between Dice and Generator toward A Main.'],
  [4.2, 0, 3.8], ascentARetake(), [
    [['桥下', 'Hell'], 'head_glitch', [-4.55, 0, -14.25], [7, -8.5], [6, -8.5]],
    [['二楼栈桥', 'Rafters'], 'standing', [-3.55, 2.55, -14.8], [6.25, -8.75], [5.25, -8.75]],
    [['骰子箱', 'Dice'], 'crouch', [-2.35, 0, -18.85], [6, -8.75], [5, -8.75]],
    [['发电机', 'Generator'], 'standing', [1.95, 0, -18.55], [0.75, -13.75], [1.75, -13.75]],
    [['A 大入口', 'A-Main Choke'], 'standing', [-3, 0, -24.2], [-2, -18], [-1, -18]],
    [['红酒', 'Wine'], 'standing', [-5.05, 0, -25.65], [-2, -21.75], [-2, -22.75]],
  ], [[[4.75, -8.75], 1], [[1.25, -13.75], 3]],
);

function ascentBRetake() {
  const s = new ClassicSite('brick');
  s.wall('market-north', -9.5, -2.3, 2.15, 2.45);
  s.wall('market-west', -9.5, -2.3, -8.8, 2.4);
  s.wall('market-counter', -2.3, -0.2, -4.5, -3.8);
  s.block('switch', [-1.9, 1.15, -4.64], [0.35, 0.5, 0.24], { surface: 'metal' }, ['门开关', 'Door Switch']);
  s.wall('market-east', 2.25, 9.5, -8.8, 1.4);
  s.roof('market-roof', [-2.65, 2.6], [-8.8, 4.7]);
  s.roof('market-entry-roof', [2.6, 5.8], [1.4, 4.7]);
  s.entrance('market-door', -1.6, 1.6, -8.8, ['市场门', 'Market Door']);
  s.block('market-shutter', [2.5, 0, -8.38], [1.55, 2.85, 0.2], { visualArchetype: 'blast_door', surface: 'metal' });
  timberLogs(s, -3.8, -13.45, false);
  s.arch('b-main', [-6.8, 0, -15.8], 3.6, ['B 大拱门', 'B Main Arch']);
  s.arch('ct-arch', [6.4, 0, -13.6], 2.5, ['警家石拱', 'CT Arch']);
  s.floor('canal-pit', [-3.7, 3.2], [-23.6, -15.2], -1.05, ['下沉包点', 'Sunken Site']);
  s.ramp('b-stairs', 'x', [3.2, 6.2], [-17.4, -15.2], -1.05, 0, ['包点台阶', 'B Stairs']);
  s.crate('pit-crate', -0.7, -18, -1.05);
  s.crate('pit-crate-rear', 0.95, -18.7, -1.05);
  s.floor('boat-floor', [3.2, 6.4], [-23.6, -17.4], -1.05, ['船屋地面', 'Boat House Floor']);
  s.room('boat-house', [4.8, -1.05, -20.5], 6.2, 3.2, '-x', 3.1, ['船屋', 'Boat House'], 'wood');
  s.low('lane-parapet', [-0.9, 0, -24.25], 11.4, 0.44, ['外道矮墙', 'Outer Lane']);
  return s;
}

export const ASCENT_B_RETAKE_ROUTE = makeClassicRoute(
  'ascent-b-retake', 'ascent', 'defense', ['B 点市场回防', 'B Site Market Retake'],
  ['清过市场里的开关，穿门查看左侧木堆、下沉包点与对面外道。',
    'Clear the switch inside Market. Slice the doorway toward Logs, the sunken canal and the opposite Lane.'],
  [3.6, 0, 3.4], ascentBRetake(), [
    [['市场开关', 'Switch'], 'crouch', [-1.55, 0, -5.25], [1.75, -2.75], [1.75, -3.75]],
    [['木堆', 'Logs'], 'head_glitch', [-4.75, 0, -13.95], [1.75, -3.75], [1.75, -5]],
    [['船屋', 'Boat House'], 'standing', [3.9, -1.05, -20.75], [-0.75, -7.75], [-1.75, -7.75]],
    [['外道', 'Lane'], 'standing', [1.25, 0, -25.3], [-1.75, -7.75], [-0.75, -7.75]],
    [['警家台阶', 'Stairs'], 'standing', [6.05, 0, -14.4], [1.75, -12.75], [0.5, -12.75]],
    [['B 大拱门', 'B-Main Arch'], 'standing', [-8.4, 0, -17.2], [0.25, -13], [-1, -13]],
  ], [[[1.75, -5.5], 1], [[-0.75, -8.25], 3]],
);

function bindADefense() {
  const s = new ClassicSite('sandstone');
  s.floor('tower-floor', [-4.6, 6.8], [0, 5.8], 2.65, ['高塔地板', 'Heaven Tower']);
  s.wall('tower-west', -4.6, -4.25, 0, 5.8, 2.65);
  s.wall('tower-back', -4.6, 6.8, 5.5, 5.8, 2.65);
  s.wall('tower-east', 6.5, 6.8, 0, 5.8, 2.65);
  s.arch('heaven-window', [-1.2, 2.65, 0.35], 3.6, ['二楼窗', 'Heaven Window']);
  s.wall('tower-front-left', -4.6, -3.45, 0.03, 0.67, 2.65);
  s.wall('tower-front-right', 1.05, 3.8, 0.03, 0.67, 2.65);
  s.roof('heaven-roof', [-4.6, 6.8], [0, 5.8], 6.25);
  s.ramp('ct-ramp', 'z', [3.8, 6.8], [-8.25, 0], 0, 2.65, ['警家斜坡', 'CT Ramp']);
  s.arch('ct-ground', [5.3, 0, -8.7], 2.8, ['警家地面拱门', 'CT Ground Arch']);
  s.wall('ct-arch-west', 1.8, 3.45, -9.02, -8.38);
  s.wall('ct-arch-east', 7.15, 8.9, -9.02, -8.38);
  s.room('showers', [-7.15, 0, -12.6], 4.2, 3.6, '+z', 2.65, ['浴室出口', 'Showers Exit'], 'stone_tile', '#6397a4');
  s.block('showers-bench', [-4.65, 0, -12.85], [0.76, 0.76, 2.8], { kind: 'crate', surface: 'wood', accentHex: '#886447' }, ['长凳', 'Bench']);
  truckAndTriple(s, [2.15, -17.2], [-2.95, -15.8], -1);
  s.arch('short-choke', [2.95, 0, -23.5], 3.7, ['A 短入口', 'Short Corner']);
  s.block('short-boxes', [0.25, 0, -24.3], [1.8, 2.15, 1.8], { kind: 'crate', surface: 'wood' });
  s.room('lamps', [7.35, 0, -21.45], 5.7, 3.8, '-x', 2.7, ['油灯房出口', 'Lamps Exit']);
  return s;
}

export const BIND_A_DEFENSE_ROUTE = makeClassicRoute(
  'bind-a-defense', 'bind', 'defense', ['A 点二楼回防', 'A Site Heaven Retake'],
  ['从高塔窗口清浴室，沿右侧警家斜坡下到地面，再利用三箱和卡车反清 A 短。',
    'Check Bath from the tower, descend the right CT ramp and work around Triple and Truck toward Short.'],
  [-1.5, 2.65, 3.4], bindADefense(), [
    [['浴室凹位', 'Showers Cubby'], 'standing', [-6.65, 0, -12], [2, 1.75], [1, 1.75]],
    [['长凳', 'Bench'], 'crouch', [-3.8, 0, -12.65], [5, -6.5], [4, -6.5]],
    [['三箱', 'Triple'], 'standing', [-4.15, 0, -14.55], [-2.75, -11.5], [-3.5, -11.5]],
    [['卡车平板', 'Truck Head-Glitch'], 'head_glitch', [0.68, 0, -18.1], [6.25, -14.5], [7.25, -14.5]],
    [['短道拐角', 'Short Corner'], 'standing', [2.9, 0, -24.45], [2.75, -14], [3.75, -14]],
    [['油灯房出口', 'Lamps Exit'], 'standing', [5.9, 0, -21.55], [4.75, -15.75], [3.75, -15.75]],
  ], [[[4.5, -6.25], 1], [[6.75, -14.5], 3]],
);

function bindBDefense() {
  const s = new ClassicSite('sandstone');
  s.floor('ct-floor', [-4.7, 6.7], [-8.8, 5.6], 0.35, ['后厅地板', 'B Hall']);
  s.wall('hall-west', -4.3, -3.9, -8.8, 1.75, 0.35);
  s.wall('hall-return', -4.3, 0.75, 1.45, 1.75, 0.35);
  s.wall('hall-east', 3.1, 9.5, -6.5, 1.75, 0.35);
  s.room('hall-cubby', [5.1, 0.35, -7.5], 2.6, 3.4, '-x', 1.95, ['后厅凹角', 'Hall Cubby']);
  s.roof('ct-turn-roof', [-4.3, 6.7], [1.45, 5.6], 3.95);
  s.roof('hall-roof', [-4.3, 3.5], [-8.8, 1.45], 3.95);
  s.arch('hall-west-arch', [-2, 0.35, -8.8], 2.6, ['后厅左拱', 'West Hall Arch']);
  s.arch('hall-east-arch', [2.15, 0.35, -8.8], 2.6, ['后厅右拱', 'East Hall Arch']);
  s.wall('hall-pier', -0.26, 0.41, -9.1, -8.5, 0.35);
  s.wall('west-wing', -9.5, -3.75, -9.1, -8.5, 0.35);
  s.low('hall-parapet', [4.8, 0.35, -8.8], 1.8, 0.5, ['后厅矮墙', 'Hall Parapet']);
  s.wall('east-wing', 5.7, 9.5, -9.1, -8.5, 0.35);
  backSitePillars(s, 5.1, -11.85, 1);
  hookah(s, -6.9, -18.6, '+x');
  shippingTube(s, 0.05, -17.6);
  s.arch('garden-arch', [2.65, 0, -23.7], 4, ['花园拱门', 'Garden Arch']);
  s.wall('garden-wing', -1.9, 0.2, -24, -23.4);
  s.room('elbow', [7.2, 0, -19.4], 5.8, 3.8, '-x', 2.45, ['手肘门', 'Elbow']);
  return s;
}

export const BIND_B_DEFENSE_ROUTE = makeClassicRoute(
  'bind-b-defense', 'bind', 'defense', ['B 点后厅回防', 'B Site Hall Retake'],
  ['从警家转入后厅，从双拱之间观察后点柱，再绕橙色通道查看花园、手肘与窗口。',
    'Turn from CT into Hall and clear the pillars through the twin arches, then work around Tube toward Garden and Hookah.'],
  [5.2, 0.35, 3.8], bindBDefense(), [
    [['后厅凹角', 'Cubby'], 'crouch', [5.55, 0.35, -7.4], [-0.5, -4.75], [-0.5, -5.75]],
    [['后点柱', 'Back Site'], 'standing', [6.9, 0, -11.9], [-0.5, -5.75], [-1.75, -5.75]],
    [['手肘', 'Elbow'], 'standing', [5.65, 0, -19.55], [-0.5, -7.5], [0.5, -7.5]],
    [['花园拱门', 'Garden Arch'], 'standing', [3.15, 0, -24.65], [0.5, -7.5], [1.5, -7.5]],
    [['柱侧', 'Pillar'], 'standing', [5.02, 0, -13.2], [-1.25, -8], [-1.25, -9]],
    [['钩子房窗口', 'Window/Hookah Drop'], 'head_glitch', [-5.85, 1.45, -18.75], [1.25, -8], [1.75, -8]],
  ], [[[-1.75, -5.25], 1], [[2, -7.5], 3]],
);

function havenADefense() {
  const s = new ClassicSite('plaster');
  s.wall('a-link-west', -9.5, -5.25, -8.2, -1.4);
  s.wall('a-link-east', -0.65, 9.5, -8.2, 1.2);
  s.roof('link-roof', [-5.6, -0.25], [-8.2, -1.4]);
  s.entrance('a-link', -4.8, -1, -8.2, ['警家连廊', 'A Link']);
  gallery(s, 'monastery', [-9.15, -3.25], [-14.8, -10.5], 2.65, ['二楼与桥下', 'Heaven and Hell']);
  s.room('heaven-window', [-6.2, 2.65, -12.65], 5.9, 4.3, '+z', 3.4, ['二楼窗', 'Heaven Window'], 'wood');
  s.room('graffiti', [-7.4, 0, -18.65], 4.8, 3.65, '+x', 2.7, ['涂鸦墙角', 'Graffiti Corner']);
  shrine(s, -0.15, -17.6);
  s.floor('sewer-floor', [6.6, 9], [-15.3, -11.8], -0.65, ['短道下水道', 'Sewer']);
  s.ramp('sewer-ramp', 'x', [3.5, 6.6], [-15.3, -11.8], 0, -0.65, ['短道斜坡', 'Sewer Exit']);
  s.arch('sewer-arch', [6.6, -0.65, -13.55], 2.55, ['下水道拱门', 'Sewer Arch'], 'x');
  s.arch('long-crest', [4.45, 0, -19.5], 3.8, ['长道坡顶', 'Ramp Top']);
  s.wall('long-inner', 1.9, 2.3, -28.5, -19.5, -0.75, 4.35);
  s.wall('long-outer', 7.2, 7.6, -28.5, -19.5, -0.75, 4.35);
  s.ramp('long-ramp', 'z', [2.3, 7.2], [-24.2, -19.5], -0.75, 0, ['长道斜坡', 'A Long Ramp']);
  s.floor('lower-long', [2.3, 7.2], [-28.5, -24.2], -0.75, ['长道低位', 'Lower A Long']);
  s.low('sandbags', [5.4, -0.75, -26], 2.4, 0.8, ['长道沙袋', 'Sandbags'], 'stone_tile');
  return s;
}

export const HAVEN_A_DEFENSE_ROUTE = makeClassicRoute(
  'haven-a-defense', 'haven', 'defense', ['A 点连廊回防', 'A Site Link Retake'],
  ['从警家连廊贴近桥下，绕过佛塔查看短道下水道，再从坡顶向下清长道沙袋。',
    'Enter from A Link, clear Hell and work past the shrine to Sewer before looking down Long toward Sandbags.'],
  [2.9, 0, 3.6], havenADefense(), [
    [['默认佛塔', 'Default Shrine'], 'standing', [-1.9, 0, -16.95], [-4.75, -6], [-3.75, -6]],
    [['桥下', 'Hell'], 'crouch', [-6.2, 0, -11.6], [-4.25, -6.75], [-3.25, -6.75]],
    [['短道下水道', 'Short Sewer Exit'], 'standing', [7.15, -0.65, -13.65], [-3.25, -6.75], [-3.25, -7.75]],
    [['长道坡顶', 'Ramp Top'], 'standing', [2.9, 0, -19.45], [-3.25, -8], [-2.25, -8]],
    [['长道低位', 'Long Cubby'], 'standing', [3.95, -0.75, -24.4], [2, -17.75], [2, -16.75]],
    [['沙袋', 'Sandbags'], 'head_glitch', [4.5, -0.75, -27.85], [2.25, -18.5], [3.25, -18.5]],
  ], [[[-3.25, -7.25], 1], [[0.25, -10.5], 3]],
);

function havenCDefense() {
  const s = new ClassicSite('plaster');
  s.wall('link-west', -9.5, -2.3, -8.2, 1.4);
  s.wall('link-east', 2.55, 9.5, -8.2, 2.5);
  s.roof('link-roof', [-2.65, 2.95], [-8.2, -2.8]);
  s.entrance('c-link', -1.8, 2, -8.2, ['警家连廊', 'C Link']);
  garage(s, -7.2, -14.2, -1);
  timberLogs(s, -4.1, -16.1);
  defaultStack(s, -1);
  s.floor('back-plat', [4.15, 7.85], [-17.6, -13.8], 0.65, ['包点后高台', 'Back Plat']);
  s.crate('plat-crate', 6.75, -16.65, 0.65);
  s.ramp('plat-steps', 'z', [4.15, 7.85], [-13.8, -11.8], 0.65, 0, ['高台石阶', 'Plat Steps']);
  s.wall('deep-corner', 7, 9.5, -21.2, -20.85);
  s.arch('long-choke', [-4.3, 0, -21.2], 4.2, ['长道出口', 'C Long Choke']);
  s.wall('long-west', -6.8, -6.4, -28.8, -21.2);
  s.wall('long-east', -2.2, -1.8, -23, -21.2);
  s.room('cubby', [-0.5, 0, -24.4], 2.8, 2.6, '-x', 2.05, ['长道凹室', 'C Cubby']);
  s.wall('long-east-tail', -2.2, -1.8, -28.8, -25.8);
  return s;
}

export const HAVEN_C_DEFENSE_ROUTE = makeClassicRoute(
  'haven-c-defense', 'haven', 'defense', ['C 点警家回防', 'C Site Link Retake'],
  ['从连廊逐步查看左侧车库窗口和木堆，绕过默认箱反清长道及凹室。',
    'Slice from C Link to the left Garage window and Logs, then clear Long and its recessed Cubby beyond Default.'],
  [3.65, 0, 3.6], havenCDefense(), [
    [['车库窗口', 'Garage Window'], 'head_glitch', [-6.1, 0.55, -12.65], [1.25, -5.5], [1.25, -6.5]],
    [['后高台', 'Back Plat'], 'standing', [5.65, 0.65, -15.8], [2, -7.25], [1, -7.25]],
    [['木堆', 'Logs'], 'crouch', [-3.3, 0, -17.55], [0.5, -8.75], [1.5, -8.75]],
    [['默认箱', 'Center Plat'], 'standing', [1.35, 0, -18.8], [2.5, -14.25], [3.75, -14.25]],
    [['长道出口', 'C-Long Choke'], 'standing', [-3.8, 0, -22.6], [0, -13.25], [-1, -13.25]],
    [['长道凹室', 'Cubby'], 'standing', [-1.8, 0, -24.6], [-2.5, -19.5], [-3.5, -19.5]],
  ], [[[0.5, -7.25], 1], [[-4.5, -14.25], 3]],
);

export const ROUTES_PACK_1: readonly PreaimShardRoute[] = [
  ASCENT_A_RETAKE_ROUTE,
  ASCENT_B_RETAKE_ROUTE,
  BIND_A_DEFENSE_ROUTE,
  BIND_B_DEFENSE_ROUTE,
  HAVEN_A_DEFENSE_ROUTE,
  HAVEN_C_DEFENSE_ROUTE,
] as const;

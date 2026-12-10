import {
  MAP_META_PACK_1,
  ROUTES_PACK_1,
  ASCENT_A_MAIN_ROUTE,
  ASCENT_B_MAIN_ROUTE,
  BIND_A_SHORT_ROUTE,
  BIND_B_LONG_ROUTE,
  HAVEN_A_LONG_ROUTE,
  HAVEN_C_LONG_ROUTE,
} from './preaimPack1';
import { MAP_META_PACK_2, ROUTES_PACK_2 } from './preaimPack2';
import { MAP_META_PACK_3, ROUTES_PACK_3 } from './preaimPack3';
import { MAP_META_PACK_4, ROUTES_PACK_4 } from './preaimPack4';
import { ROUTES_PACK_5 } from './preaimPack5';

import type {
  PreaimMapId,
  PreaimRouteId,
  PreaimSide,
  PreaimStance,
  Vec3Like,
  AabbLike,
  PreaimDefenderAngle,
  PreaimMapMeta,
  PreaimMapRoute,
  OverPeekEvaluation,
  PreaimErrorDecomposition,
} from './preaimTypes';
import {
  hasLineOfSight, toVec3Obj,
  PREAIM_BOT_STANDING_HEAD_OFFSET,
  PREAIM_BOT_CROUCH_HEAD_OFFSET,
} from './preaimTypes';

export * from './preaimTypes';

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
  ...(ROUTES_PACK_5 as readonly PreaimMapRoute[]),
];

const RAW_PREAIM_MAPS: readonly PreaimMapMeta[] = [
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

export const PREAIM_MAPS: readonly PreaimMapMeta[] = RAW_PREAIM_MAPS.map((mapMeta) => ({
  ...mapMeta,
  routeIds: PREAIM_ROUTES.filter((r) => r.mapId === mapMeta.id).map((r) => r.id),
}));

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

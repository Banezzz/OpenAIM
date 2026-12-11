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

import {
  getLoadedPreaimRoute,
  registerPreaimRoutes,
  resolveEffectiveLoadedPreaimRoute,
} from './preaimRouteStore';
import {
  isValidPreaimRouteId,
  type CustomPreaimAngleInput,
  type PreaimMapId,
  type PreaimMapMeta,
  type PreaimMapRoute,
  type PreaimRouteId,
  type PreaimSide,
} from './preaimTypes';

export * from './preaimTypes';
export { getPreaimRandomSlotCount } from './preaimRouteStore';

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

registerPreaimRoutes(PREAIM_ROUTES);

const MAP_BY_ID = new Map<PreaimMapId, PreaimMapMeta>(
  PREAIM_MAPS.map((map) => [map.id, map]),
);

export function isPreaimRouteId(value: unknown): value is PreaimRouteId {
  return isValidPreaimRouteId(value);
}

export function getPreaimMapById(mapId: PreaimMapId): PreaimMapMeta {
  return MAP_BY_ID.get(mapId) ?? PREAIM_MAPS[0];
}

export function getPreaimRouteById(routeId: PreaimRouteId): PreaimMapRoute {
  return getLoadedPreaimRoute(routeId) ?? ASCENT_A_MAIN_ROUTE;
}

export function getPreaimRoutesForMap(
  mapId: PreaimMapId,
  side?: PreaimSide,
): PreaimMapRoute[] {
  return PREAIM_ROUTES.filter((r) => r.mapId === mapId && (!side || r.side === side));
}

/**
 * Synchronous counterpart of `resolveEffectiveLoadedPreaimRoute`: this module registers every pack
 * at load time, so a route is always available here.
 */
export function resolveEffectivePreaimRoute(
  routeId: PreaimRouteId,
  customAngles?: readonly CustomPreaimAngleInput[] | null,
): PreaimMapRoute {
  const baseRoute = getPreaimRouteById(routeId);
  return resolveEffectiveLoadedPreaimRoute(baseRoute.id, customAngles) ?? baseRoute;
}

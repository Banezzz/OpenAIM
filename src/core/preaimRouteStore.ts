import type {
  CustomPreaimAngleInput,
  PreaimDefenderAngle,
  PreaimMapRoute,
  PreaimRouteId,
  PreaimWaypoint,
  Vec3Tuple,
} from './preaimTypes';

/**
 * Single owner of loaded Pre-Aim route geometry.
 *
 * Routes arrive either all at once (`preaimMaps.ts` registers every pack synchronously) or pack by
 * pack (`preaimPackLoader.ts`). This module never imports a pack and never substitutes another
 * route: a route whose pack has not loaded yet is reported as `null`.
 */
const loadedRoutes = new Map<PreaimRouteId, PreaimMapRoute>();

/**
 * Synthesized custom routes, keyed by the identity of the custom angle array so that renderers can
 * key their own per-route caches on a stable `PreaimMapRoute` reference.
 */
let effectiveRoutes = new WeakMap<
  readonly CustomPreaimAngleInput[],
  Map<PreaimRouteId, PreaimMapRoute>
>();

export function registerPreaimRoutes(routes: readonly PreaimMapRoute[]): void {
  for (const route of routes) {
    const previous = loadedRoutes.get(route.id);
    if (previous === route) continue;
    // Synthesized routes embed base geometry, so replacing a base route invalidates them.
    if (previous) effectiveRoutes = new WeakMap();
    loadedRoutes.set(route.id, route);
  }
}

/** Forgets every registered route, so that a test does not depend on the tests that ran before it. */
export function __resetPreaimRouteStoreForTests(): void {
  loadedRoutes.clear();
  effectiveRoutes = new WeakMap();
}

export function isPreaimRouteLoaded(routeId: PreaimRouteId): boolean {
  return loadedRoutes.has(routeId);
}

/** Returns `null` while the pack that owns `routeId` has not been registered. */
export function getLoadedPreaimRoute(routeId: PreaimRouteId): PreaimMapRoute | null {
  return loadedRoutes.get(routeId) ?? null;
}

/** Loaded routes in registration order. Use `PREAIM_ROUTE_CATALOG` for a stable full listing. */
export function getAllLoadedPreaimRoutes(): readonly PreaimMapRoute[] {
  return [...loadedRoutes.values()];
}

export function getPreaimRandomSlotCount(totalAngles: number): number {
  if (totalAngles <= 6) return totalAngles;
  return Math.max(6, Math.min(totalAngles - 1, Math.round(totalAngles * 0.6)));
}

function buildCustomRoute(
  baseRoute: PreaimMapRoute,
  customAngles: readonly CustomPreaimAngleInput[],
): PreaimMapRoute {
  const waypoints: PreaimWaypoint[] = [];
  const angles: PreaimDefenderAngle[] = [];

  for (let i = 0; i < customAngles.length; i++) {
    const item = customAngles[i];
    const dxPeek = item.peekPos[0] - item.safePos[0];
    const dzPeek = item.peekPos[2] - item.safePos[2];
    const peekLen = Math.hypot(dxPeek, dzPeek);
    const peekVector: Vec3Tuple =
      peekLen > 1e-4 ? [dxPeek / peekLen, 0, dzPeek / peekLen] : [1, 0, 0];

    const toBotX = item.position[0] - item.peekPos[0];
    const toBotZ = item.position[2] - item.peekPos[2];
    const guideYawRad =
      Math.hypot(toBotX, toBotZ) > 1e-4 ? Math.atan2(-toBotX, -toBotZ) : 0;
    const facingYawRad =
      Math.hypot(toBotX, toBotZ) > 1e-4
        ? Math.atan2(item.peekPos[0] - item.position[0], item.peekPos[2] - item.position[2])
        : 0;

    const labelZh = item.calloutZh?.trim() || `自定义架点 #${i + 1}`;
    const labelEn = item.calloutEn?.trim() || `Custom Hold #${i + 1}`;

    waypoints.push({
      index: i,
      id: `${baseRoute.id}-custom-wp-${i + 1}`,
      nameZh: labelZh,
      nameEn: labelEn,
      position: [item.safePos[0], item.safePos[1], item.safePos[2]],
      radius: 1.45,
      guideYawRad,
      peekVector,
    });

    angles.push({
      id: `${baseRoute.id}-custom-ang-${i + 1}`,
      order: i + 1,
      nameZh: labelZh,
      nameEn: labelEn,
      calloutZh: labelZh,
      calloutEn: labelEn,
      stance: item.stance,
      waypointIndex: i,
      position: [item.position[0], item.position[1], item.position[2]],
      facingYawRad,
      safePos: [item.safePos[0], item.safePos[1], item.safePos[2]],
      peekPos: [item.peekPos[0], item.peekPos[1], item.peekPos[2]],
      tipZh: '自定义点位：从安全掩体点小身位拉出预瞄头部',
      tipEn: 'Custom recorded angle: slice cleanly from safe cover to head height',
    });
  }

  const first = angles[0];
  const firstWp = waypoints[0];
  return {
    ...baseRoute,
    playerSpawn: [first.safePos[0], first.safePos[1], first.safePos[2], firstWp.guideYawRad],
    waypoints,
    angles,
  };
}

/**
 * Single source of truth used by AimEngine, ViewportHud, PreaimMinimap, PreaimRouteBar,
 * and RightSidebar to overlay recorded/imported custom Pre-Aim angles onto any base route.
 *
 * Returns the base route itself when there are no custom angles, and the same synthesized object
 * for repeated calls with the same `customAngles` array. Callers must therefore replace the array
 * instead of mutating it in place. Returns `null` while the base route is not loaded.
 */
export function resolveEffectiveLoadedPreaimRoute(
  routeId: PreaimRouteId,
  customAngles?: readonly CustomPreaimAngleInput[] | null,
): PreaimMapRoute | null {
  const baseRoute = getLoadedPreaimRoute(routeId);
  if (!baseRoute) return null;
  if (!customAngles || customAngles.length === 0) return baseRoute;

  let byRoute = effectiveRoutes.get(customAngles);
  if (!byRoute) {
    byRoute = new Map();
    effectiveRoutes.set(customAngles, byRoute);
  }
  let effective = byRoute.get(routeId);
  if (!effective) {
    effective = buildCustomRoute(baseRoute, customAngles);
    byRoute.set(routeId, effective);
  }
  return effective;
}

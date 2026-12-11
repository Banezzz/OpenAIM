import {
  __resetPreaimRouteStoreForTests,
  getLoadedPreaimRoute,
  registerPreaimRoutes,
} from './preaimRouteStore';
import { isValidPreaimRouteId, type PreaimMapRoute, type PreaimRouteId } from './preaimTypes';

export type PreaimPackId = 'pack1' | 'pack2' | 'pack3' | 'pack4' | 'pack5';

/** Exhaustive route ownership: adding a `PreaimRouteId` without a pack fails type checking. */
export const PREAIM_ROUTE_PACK: Readonly<Record<PreaimRouteId, PreaimPackId>> = {
  'ascent-a-main': 'pack1',
  'ascent-b-main': 'pack1',
  'ascent-a-retake': 'pack1',
  'ascent-b-retake': 'pack1',
  'bind-a-short': 'pack1',
  'bind-b-long': 'pack1',
  'bind-a-defense': 'pack1',
  'bind-b-defense': 'pack1',
  'haven-a-long': 'pack1',
  'haven-c-long': 'pack1',
  'haven-a-defense': 'pack1',
  'haven-c-defense': 'pack1',
  'split-a-attack': 'pack2',
  'split-b-defense': 'pack2',
  'icebox-a-attack': 'pack2',
  'icebox-b-defense': 'pack2',
  'breeze-a-attack': 'pack2',
  'breeze-b-defense': 'pack2',
  'fracture-a-attack': 'pack3',
  'fracture-b-defense': 'pack3',
  'pearl-b-attack': 'pack3',
  'pearl-a-defense': 'pack3',
  'lotus-a-attack': 'pack3',
  'lotus-c-defense': 'pack3',
  'sunset-b-attack': 'pack4',
  'sunset-a-defense': 'pack4',
  'abyss-a-attack': 'pack4',
  'abyss-b-defense': 'pack4',
  'corrode-a-attack': 'pack4',
  'corrode-b-defense': 'pack4',
  'ascent-mid-attack': 'pack5',
  'ascent-mid-defense': 'pack5',
  'haven-b-attack': 'pack5',
  'haven-b-defense': 'pack5',
  'split-mid-attack': 'pack5',
  'split-mid-defense': 'pack5',
  'breeze-mid-attack': 'pack5',
  'breeze-mid-defense': 'pack5',
  'lotus-b-attack': 'pack5',
  'lotus-b-defense': 'pack5',
  'sunset-mid-attack': 'pack5',
  'sunset-mid-defense': 'pack5',
};

const PACK_IMPORTERS: Record<PreaimPackId, () => Promise<readonly PreaimMapRoute[]>> = {
  // `ROUTES_PACK_1` only lists the defense routes; the six attack routes are separate exports.
  pack1: async () => {
    const pack = await import('./preaimPack1');
    return [
      pack.ASCENT_A_MAIN_ROUTE,
      pack.ASCENT_B_MAIN_ROUTE,
      pack.BIND_A_SHORT_ROUTE,
      pack.BIND_B_LONG_ROUTE,
      pack.HAVEN_A_LONG_ROUTE,
      pack.HAVEN_C_LONG_ROUTE,
      ...pack.ROUTES_PACK_1,
    ];
  },
  pack2: async () => (await import('./preaimPack2')).ROUTES_PACK_2,
  pack3: async () => (await import('./preaimPack3')).ROUTES_PACK_3,
  pack4: async () => (await import('./preaimPack4')).ROUTES_PACK_4,
  pack5: async () => (await import('./preaimPack5')).ROUTES_PACK_5,
};

const PACK_IDS = Object.keys(PACK_IMPORTERS) as PreaimPackId[];

/** In-flight or fulfilled pack loads. A rejected load is removed so the next call retries. */
const packLoads = new Map<PreaimPackId, Promise<void>>();

function loadPack(packId: PreaimPackId): Promise<void> {
  const existing = packLoads.get(packId);
  if (existing) return existing;
  const load = PACK_IMPORTERS[packId]().then(registerPreaimRoutes);
  packLoads.set(packId, load);
  load.catch(() => {
    packLoads.delete(packId);
  });
  return load;
}

/** Forgets every pack load and its routes, so that the next request registers the pack again. */
export function __resetPreaimPackLoaderForTests(): void {
  packLoads.clear();
  __resetPreaimRouteStoreForTests();
}

/**
 * Resolves with the route geometry, importing its pack on first use. Concurrent callers share one
 * import. Rejects when the id is unknown or the pack fails to load; it never resolves to a
 * different route.
 */
export async function ensurePreaimRouteLoaded(routeId: PreaimRouteId): Promise<PreaimMapRoute> {
  const loaded = getLoadedPreaimRoute(routeId);
  if (loaded) return loaded;
  if (!isValidPreaimRouteId(routeId)) {
    throw new Error(`Unknown Pre-Aim route id: ${String(routeId)}`);
  }
  const packId = PREAIM_ROUTE_PACK[routeId];
  await loadPack(packId);
  const route = getLoadedPreaimRoute(routeId);
  if (!route) throw new Error(`Pre-Aim ${packId} does not provide route ${routeId}`);
  return route;
}

function scheduleIdle(task: () => void): () => void {
  if (typeof globalThis.requestIdleCallback === 'function') {
    const handle = globalThis.requestIdleCallback(task);
    return () => globalThis.cancelIdleCallback(handle);
  }
  // Safari has no requestIdleCallback.
  const handle = globalThis.setTimeout(task, 200);
  return () => globalThis.clearTimeout(handle);
}

/**
 * Warms every pack one at a time during idle periods. Failures are ignored here because
 * `ensurePreaimRouteLoaded` retries and reports them. Returns a function that stops scheduling
 * further packs; an import that already started still completes.
 */
export function prefetchAllPreaimPacksIdle(): () => void {
  let cancelled = false;
  let cancelScheduled: () => void = () => {};

  const scheduleNext = (index: number): void => {
    if (cancelled || index >= PACK_IDS.length) return;
    cancelScheduled = scheduleIdle(() => {
      const next = (): void => scheduleNext(index + 1);
      loadPack(PACK_IDS[index]).then(next, next);
    });
  };
  scheduleNext(0);

  return () => {
    cancelled = true;
    cancelScheduled();
  };
}

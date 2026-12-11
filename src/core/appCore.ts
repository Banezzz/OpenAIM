/**
 * Core surface for the application entry graph.
 *
 * Must stay free of static imports that reach `preaimMaps.ts` or `preaimPack1..5.ts`: those carry
 * about 1.4 MB of route geometry. Read route metadata from `preaimCatalog`, and geometry through
 * `preaimPackLoader` + `preaimRouteStore`.
 */
export * from './types';
export * from './defaults';
export * from './themes';
export * from './shellShortcuts';
export * from './sensitivity';
export * from './crosshair';
export * from './scenarios';
export * from './playlists';
export * from './analytics';
export * from './tuner';
export * from './storage';
export * from './keyLabels';
export * from './session';
export * from './flashMath';
export * from './share';
export * from './hudStore';
export * from './i18n';
export * from './catalogI18n';
export * from './rankCard';
export * from './prng';
export * from './sniperScope';
export * from './spawnSpacing';
export * from './preaimTypes';
export * from './preaimCatalog';
export * from './preaimRouteStore';
export * from './preaimPackLoader';
export * from './prescription';
// `flashMath` and `preaimTypes` both declare `Vec3Like`; keep the established public meaning.
export type { Vec3Like } from './flashMath';
export type { Vec3Like as PreaimVec3Like } from './preaimTypes';

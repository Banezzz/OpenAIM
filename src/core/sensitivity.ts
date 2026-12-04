import { ASPECT_RATIO_VALUES, GAME_PRESETS } from './defaults';
import type { AspectRatioId, GameConfig, GameId } from './types';

const INCH_TO_CM = 2.54;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function getYawForGame(gameId: GameId, customYaw = 0.07): number {
  if (gameId === 'custom') return Math.max(0.0005, customYaw);
  return GAME_PRESETS[gameId].yawDegPerCount;
}

export function getActiveSens(config: GameConfig): number {
  return Math.max(0.001, config.sensByGame[config.activeGame] ?? GAME_PRESETS[config.activeGame].defaultSens);
}

export function calcEdpi(sens: number, dpi: number): number {
  return sens * Math.max(50, dpi);
}

export function calcCmPer360(sens: number, dpi: number, yawDegPerCount: number): number {
  const denom = Math.max(1e-6, sens * Math.max(50, dpi) * Math.max(1e-6, yawDegPerCount));
  return (360 / denom) * INCH_TO_CM;
}

export function calcInPer360(sens: number, dpi: number, yawDegPerCount: number): number {
  return calcCmPer360(sens, dpi, yawDegPerCount) / INCH_TO_CM;
}

export function calcSensFromCm360(cm360: number, dpi: number, yawDegPerCount: number): number {
  const clampedCm = Math.max(1, cm360);
  const inches = clampedCm / INCH_TO_CM;
  return 360 / (inches * Math.max(50, dpi) * Math.max(1e-6, yawDegPerCount));
}

export function convertSensitivity(
  sens: number,
  fromGame: GameId,
  toGame: GameId,
  customYaw = 0.07,
): number {
  const fromYaw = getYawForGame(fromGame, customYaw);
  const toYaw = getYawForGame(toGame, customYaw);
  return (sens * fromYaw) / toYaw;
}

export function hfovToVfov(hfovDeg: number, aspect: number): number {
  const safeAspect = Math.max(0.5, aspect);
  const halfH = (hfovDeg * DEG_TO_RAD) / 2;
  return 2 * Math.atan(Math.tan(halfH) / safeAspect) * RAD_TO_DEG;
}

export function vfovToHfov(vfovDeg: number, aspect: number): number {
  const safeAspect = Math.max(0.5, aspect);
  const halfV = (vfovDeg * DEG_TO_RAD) / 2;
  return 2 * Math.atan(Math.tan(halfV) * safeAspect) * RAD_TO_DEG;
}

/**
 * Computes actual horizontal and vertical FOV given game preset and target viewport aspect ratio.
 * - Valorant locks 103 HFOV @ 16:9 (70.53 VFOV) and crops horizontally on narrower ratios (unless stretched).
 * - CS2 uses Hor+ scaling anchored at 90 HFOV @ 4:3 (73.74 VFOV -> 106.26 HFOV @ 16:9).
 */
export function computeActualFov(
  gameId: GameId,
  aspectId: AspectRatioId,
  customHfov = 103,
  zoomFactor = 1,
): { hfov: number; vfov: number } {
  const preset = GAME_PRESETS[gameId];
  const baseHfov = gameId === 'custom' ? Math.min(135, Math.max(60, customHfov)) : preset.baseHfov;
  const baseVfov = hfovToVfov(baseHfov, preset.fovBaseAspect);
  const targetAspect = ASPECT_RATIO_VALUES[aspectId] ?? 16 / 9;

  let hfov: number;
  let vfov: number;

  if (gameId === 'valorant') {
    // Valorant maintains vertical FOV 70.53 deg for 16:9 and narrower (4:3 gives 85.4 deg HFOV when rendered natively)
    vfov = baseVfov;
    hfov = vfovToHfov(vfov, Math.min(targetAspect, 16 / 9));
  } else {
    vfov = baseVfov;
    hfov = vfovToHfov(vfov, targetAspect);
  }

  const safeZoom = Math.max(1, zoomFactor);
  if (safeZoom > 1) {
    // Standard rectilinear focal-length zoom: tan(fov/2) / zoom
    const zoomedHfov = 2 * Math.atan(Math.tan((hfov * DEG_TO_RAD) / 2) / safeZoom) * RAD_TO_DEG;
    const zoomedVfov = 2 * Math.atan(Math.tan((vfov * DEG_TO_RAD) / 2) / safeZoom) * RAD_TO_DEG;
    return { hfov: zoomedHfov, vfov: zoomedVfov };
  }

  return { hfov, vfov };
}

/**
 * Computes yaw/pitch radians for a raw mouse delta (counts from Pointer Lock movementX/Y).
 */
export function mouseDeltaToRadians(
  dx: number,
  dy: number,
  options: {
    sensX: number;
    sensY: number;
    yawDegPerCount: number;
    zoomFactor: number;
    scopeMultiplier: number;
    invertX: boolean;
    invertY: boolean;
  },
): { dYaw: number; dPitch: number } {
  const zoomScale = options.zoomFactor > 1 ? options.scopeMultiplier / options.zoomFactor : 1;
  const signX = options.invertX ? 1 : -1;
  const signY = options.invertY ? 1 : -1;
  const dYaw = signX * dx * options.sensX * options.yawDegPerCount * zoomScale * DEG_TO_RAD;
  const dPitch = signY * dy * options.sensY * options.yawDegPerCount * zoomScale * DEG_TO_RAD;
  return { dYaw, dPitch };
}

export function formatSens(sens: number, gameId: GameId): string {
  if (gameId === 'valorant' || gameId === 'custom') return sens.toFixed(3);
  return sens.toFixed(3);
}

export function computeComplementaryHex(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#00B9AA';
  const r = 255 - parseInt(clean.slice(0, 2), 16);
  const g = 255 - parseInt(clean.slice(2, 4), 16);
  const b = 255 - parseInt(clean.slice(4, 6), 16);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

/**
 * Computes angular diameter in degrees of a sphere target at average distance.
 */
export function calcSphereAngularDiameterDeg(
  radiusMeters: number,
  distanceMin: number,
  distanceMax: number,
  sizeMultiplier = 1,
): number {
  const avgDist = Math.max(1, (distanceMin + distanceMax) / 2);
  const effR = Math.max(0.02, radiusMeters * sizeMultiplier);
  return 2 * Math.atan(effR / avgDist) * RAD_TO_DEG;
}

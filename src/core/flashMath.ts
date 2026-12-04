export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export type FlashOutcome = 'occluded' | 'dodged' | 'partial' | 'blind';

export interface FlashEvaluationResult {
  outcome: FlashOutcome;
  blindRatio: number; // 0 (none) .. 1 (full blind)
  holdSec: number;
  yawDeg: number; // Horizontal top-down deviation angle (0..180)
  pan: number; // Stereo pan -1 (left) .. +1 (right)
}

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Evaluates flashbang detonation severity using:
 * 1) Solid cover occlusion (behind wall => 0 blind, 'occluded').
 * 2) Horizontal top-down yaw angle between camera facing and orb projection on XZ plane,
 *    preventing the "look straight down to dodge a high sky flash" exploit.
 */
export function evaluateFlashDetonation(params: {
  eyePos: Vec3Like;
  camYawRad: number;
  orbPos: Vec3Like;
  occluded: boolean;
}): FlashEvaluationResult {
  const { eyePos, camYawRad, orbPos, occluded } = params;

  const dx = orbPos.x - eyePos.x;
  const dz = orbPos.z - eyePos.z;
  const horizLen = Math.hypot(dx, dz);

  // Camera forward on XZ plane for Three.js YXZ Euler (yaw = 0 faces -Z)
  const fwdX = -Math.sin(camYawRad);
  const fwdZ = -Math.cos(camYawRad);
  // Camera right on XZ plane (yaw = 0 right is +X)
  const rightX = Math.cos(camYawRad);
  const rightZ = -Math.sin(camYawRad);

  let yawDeg = 0;
  let pan = 0;
  if (horizLen > 1e-4) {
    const nx = dx / horizLen;
    const nz = dz / horizLen;
    const dotFwd = Math.max(-1, Math.min(1, fwdX * nx + fwdZ * nz));
    yawDeg = Math.acos(dotFwd) * RAD_TO_DEG;
    const dotRight = Math.max(-1, Math.min(1, rightX * nx + rightZ * nz));
    pan = Math.max(-0.95, Math.min(0.95, dotRight));
  }

  if (occluded) {
    return {
      outcome: 'occluded',
      blindRatio: 0,
      holdSec: 0,
      yawDeg,
      pan,
    };
  }

  if (yawDeg >= 95) {
    return {
      outcome: 'dodged',
      blindRatio: 0.14,
      holdSec: 0,
      yawDeg,
      pan,
    };
  }

  if (yawDeg >= 50) {
    // Smooth interpolation from 0.72 at 50 deg down to 0.28 at 95 deg
    const t = (yawDeg - 50) / 45;
    return {
      outcome: 'partial',
      blindRatio: 0.72 - t * 0.44,
      holdSec: 0.12 * (1 - t),
      yawDeg,
      pan,
    };
  }

  return {
    outcome: 'blind',
    blindRatio: 0.98,
    holdSec: 0.42,
    yawDeg,
    pan,
  };
}

/**
 * Computes stereo pan (-0.95 .. +0.95) for any world-space sound source relative to player eye & yaw.
 */
export function computeStereoPan(eyePos: Vec3Like, camYawRad: number, sourcePos: Vec3Like): number {
  const dx = sourcePos.x - eyePos.x;
  const dz = sourcePos.z - eyePos.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return 0;
  const rightX = Math.cos(camYawRad);
  const rightZ = -Math.sin(camYawRad);
  const dot = (rightX * dx + rightZ * dz) / len;
  return Math.max(-0.95, Math.min(0.95, dot));
}

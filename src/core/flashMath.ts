import type { FlashAgentType, FlashFrequencyPreset, FlashModeSettings } from './types';

export interface FlashAgentSpec {
  id: FlashAgentType;
  name: string;
  shortName: string;
  subtitle: string;
  orbColorHex: string;
  haloColorHex: string;
  blindTintHex: string;
  defaultFuseSec: number;
  spawnKind: 'curve_side' | 'wall_charge' | 'bounce_orb' | 'sky_hawk' | 'high_pop' | 'cs2_lob';
  isOriginalMslab?: boolean;
}

export const FLASH_AGENT_SPECS: Record<FlashAgentType, FlashAgentSpec> = {
  phoenix: {
    id: 'phoenix',
    name: '火男闪光',
    shortName: '火男弯闪',
    subtitle: '贴墙急弯甩出 · 极短引信 0.50s',
    orbColorHex: '#FFB703',
    haloColorHex: '#FF6B00',
    blindTintHex: '#FFF1CC',
    defaultFuseSec: 0.5,
    spawnKind: 'curve_side',
    isOriginalMslab: true,
  },
  breach: {
    id: 'breach',
    name: '铁臂闪光',
    shortName: '铁臂穿墙',
    subtitle: '墙面钻鸣蓄力 · 橙绿震荡 0.65s',
    orbColorHex: '#D9FF3F',
    haloColorHex: '#FF7B00',
    blindTintHex: '#F3FFE0',
    defaultFuseSec: 0.65,
    spawnKind: 'wall_charge',
    isOriginalMslab: true,
  },
  yoru: {
    id: 'yoru',
    name: '夜露闪光',
    shortName: '夜露反弹',
    subtitle: '撞墙反弹叮嗡 · 幽蓝裂隙 0.62s',
    orbColorHex: '#4CC9F0',
    haloColorHex: '#4361EE',
    blindTintHex: '#E0F2FF',
    defaultFuseSec: 0.62,
    spawnKind: 'bounce_orb',
    isOriginalMslab: true,
  },
  skye: {
    id: 'skye',
    name: '斯凯飞鹰',
    shortName: '斯凯鹰闪',
    subtitle: '翠绿光鹰俯冲 · 鹰鸣蓄力 0.82s',
    orbColorHex: '#34D399',
    haloColorHex: '#059669',
    blindTintHex: '#E2FFF4',
    defaultFuseSec: 0.82,
    spawnKind: 'sky_hawk',
  },
  kayo: {
    id: 'kayo',
    name: 'K/O 瞬爆',
    shortName: 'K/O 高抛',
    subtitle: '高抛战术闪雷 · 电子滴声 0.78s',
    orbColorHex: '#7DD3FC',
    haloColorHex: '#38BDF8',
    blindTintHex: '#EFF8FF',
    defaultFuseSec: 0.78,
    spawnKind: 'high_pop',
  },
  cs2: {
    id: 'cs2',
    name: 'CS2 闪光弹',
    shortName: 'CS2 震撼',
    subtitle: '金属弹跳叮当 · 经典白闪 0.92s',
    orbColorHex: '#F8FAFC',
    haloColorHex: '#CBD5E1',
    blindTintHex: '#FFFFFF',
    defaultFuseSec: 0.92,
    spawnKind: 'cs2_lob',
  },
};

export const FLASH_FREQUENCY_PRESETS: Record<
  Exclude<FlashFrequencyPreset, 'custom'>,
  { label: string; minSec: number; maxSec: number; hint: string }
> = {
  easy: { label: '简单', minSec: 9.0, maxSec: 15.0, hint: '9–15s · 轻松适应' },
  medium: { label: '中等', minSec: 5.2, maxSec: 10.0, hint: '5–10s · 实战节奏' },
  expert: { label: '专家', minSec: 2.8, maxSec: 5.8, hint: '2.8–5.8s · 高压背闪' },
};

export function getEnabledFlashAgents(flash: FlashModeSettings): FlashAgentType[] {
  const keys = Object.keys(FLASH_AGENT_SPECS) as FlashAgentType[];
  const enabled = keys.filter((k) => Boolean(flash.agentFlashes?.[k]));
  return enabled.length > 0 ? enabled : ['phoenix', 'breach', 'yoru'];
}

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

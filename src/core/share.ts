import { createBlankCustomScenario } from './scenarios';
import type {
  ArenaLayout,
  MovementPattern,
  ScenarioConfig,
  ScenarioTag,
  ScoringMode,
  SpawnStyle,
  TargetShape,
  WeaponId,
} from './types';

const HASH_PREFIX = '#scenario=';

const VALID_SCORING: Set<ScoringMode> = new Set([
  'clicking',
  'tracking',
  'switching',
  'reaction',
  'schulte',
  'duel',
]);
const VALID_ARENAS: Set<ArenaLayout> = new Set([
  'range',
  'peek_corner',
  'iso_duel',
  'preaim_corridor',
  'five_windows',
  'head_glitch',
  'slope_ramp',
]);
const VALID_SHAPES: Set<TargetShape> = new Set(['sphere', 'bot', 'grid_number']);
const VALID_MOVEMENTS: Set<MovementPattern> = new Set([
  'static',
  'strafe',
  'erratic',
  'kinetic',
  'orbit',
  'floating',
  'peek',
  'center_return',
  'motion_return',
  'iso_peek',
  'bounce',
  'parabolic',
  'falling',
]);
const VALID_SPAWN_STYLES: Set<SpawnStyle> = new Set([
  'default',
  'preaim_corridor',
  'peek_corner',
  'iso_duel',
  'grid_4x4',
  'ring_360',
  'five_windows',
  'head_glitch',
  'slope_ramp',
]);
const VALID_TAGS: Set<ScenarioTag> = new Set([
  '定位',
  '跟枪',
  '微调',
  '反应',
  '动态',
  '急停',
  '架枪',
  '狙击',
  '专注',
  '360°',
  'AimLab',
  '自定义',
]);
const VALID_WEAPONS: Set<WeaponId> = new Set([
  'vandal',
  'phantom',
  'guardian',
  'stinger',
  'sheriff',
  'marshal',
  'operator',
  'odin',
]);

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

export function sanitizeSharedScenario(raw: unknown): ScenarioConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 48) : '';
  if (!name) return null;

  const base = createBlankCustomScenario();
  const rawTags = Array.isArray(r.tags)
    ? r.tags.filter((t): t is ScenarioTag => typeof t === 'string' && VALID_TAGS.has(t as ScenarioTag))
    : ['定位' as ScenarioTag];
  const tags: ScenarioTag[] = rawTags.includes('自定义') ? rawTags : [...rawTags, '自定义'];

  const distMin = clampNum(r.distanceMin, base.distanceMin, 5, 45);
  const distMax = Math.max(distMin, clampNum(r.distanceMax, distMin, 5, 45));
  const speedMin = clampNum(r.speedMin, base.speedMin, 0, 18);
  const speedMax = Math.max(speedMin, clampNum(r.speedMax, speedMin, 0, 18));
  const delayMin = clampNum(r.spawnDelayMinMs, base.spawnDelayMinMs, 0, 5000);
  const delayMax = Math.max(delayMin, clampNum(r.spawnDelayMaxMs, delayMin, 0, 5000));
  const strafeMin = clampNum(r.strafeIntervalMin, base.strafeIntervalMin, 0, 10);
  const strafeMax = Math.max(strafeMin, clampNum(r.strafeIntervalMax, strafeMin, 0, 10));

  const out: ScenarioConfig = {
    ...base,
    name,
    subtitle: typeof r.subtitle === 'string' ? r.subtitle.trim().slice(0, 64) : base.subtitle,
    description:
      typeof r.description === 'string' ? r.description.trim().slice(0, 260) : base.description,
    icon: typeof r.icon === 'string' && r.icon.length <= 24 ? r.icon : base.icon,
    tags,
    builtIn: false,
    scoringMode: VALID_SCORING.has(r.scoringMode as ScoringMode)
      ? (r.scoringMode as ScoringMode)
      : base.scoringMode,
    arena: VALID_ARENAS.has(r.arena as ArenaLayout) ? (r.arena as ArenaLayout) : base.arena,
    spawnStyle: VALID_SPAWN_STYLES.has(r.spawnStyle as SpawnStyle)
      ? (r.spawnStyle as SpawnStyle)
      : undefined,
    measurePreaim: typeof r.measurePreaim === 'boolean' ? r.measurePreaim : undefined,
    botCounterStrafePause:
      typeof r.botCounterStrafePause === 'boolean' ? r.botCounterStrafePause : undefined,
    enableRecoilPattern:
      typeof r.enableRecoilPattern === 'boolean' ? r.enableRecoilPattern : undefined,
    shrinkOverLifetime:
      typeof r.shrinkOverLifetime === 'boolean' ? r.shrinkOverLifetime : undefined,
    growAndPop: typeof r.growAndPop === 'boolean' ? r.growAndPop : undefined,
    decisionMode: typeof r.decisionMode === 'boolean' ? r.decisionMode : undefined,
    detectionMode: typeof r.detectionMode === 'boolean' ? r.detectionMode : undefined,
    lineTraceGuide: typeof r.lineTraceGuide === 'boolean' ? r.lineTraceGuide : undefined,
    recommendedBpm:
      typeof r.recommendedBpm === 'number' && Number.isFinite(r.recommendedBpm)
        ? Math.round(clampNum(r.recommendedBpm, 110, 60, 220))
        : undefined,
    targetShape: VALID_SHAPES.has(r.targetShape as TargetShape)
      ? (r.targetShape as TargetShape)
      : base.targetShape,
    targetCount: Math.round(clampNum(r.targetCount, base.targetCount, 1, 25)),
    targetRadius: clampNum(r.targetRadius, base.targetRadius, 0.05, 2.5),
    targetHp: Math.round(clampNum(r.targetHp, base.targetHp, 1, 99999)),
    headshotOnly: Boolean(r.headshotOnly),
    distanceMin: distMin,
    distanceMax: distMax,
    spawnWidth: clampNum(r.spawnWidth, base.spawnWidth, 1, 28),
    spawnHeight: clampNum(r.spawnHeight, base.spawnHeight, 0, 12),
    spawnCenterY: clampNum(r.spawnCenterY, base.spawnCenterY, 0, 8),
    minSpacing: clampNum(r.minSpacing, base.minSpacing, 0.2, 12),
    movement: VALID_MOVEMENTS.has(r.movement as MovementPattern)
      ? (r.movement as MovementPattern)
      : base.movement,
    speedMin,
    speedMax,
    strafeIntervalMin: strafeMin,
    strafeIntervalMax: strafeMax,
    spawnDelayMinMs: Math.round(delayMin),
    spawnDelayMaxMs: Math.round(delayMax),
    targetLifetimeSec: clampNum(r.targetLifetimeSec, base.targetLifetimeSec, 0, 30),
    allowPlayerMove: Boolean(r.allowPlayerMove),
    requireCounterStrafe: Boolean(r.requireCounterStrafe),
    forcedWeapon: VALID_WEAPONS.has(r.forcedWeapon as WeaponId)
      ? (r.forcedWeapon as WeaponId)
      : undefined,
    requireScope: typeof r.requireScope === 'boolean' ? r.requireScope : undefined,
    defaultDurationSec: Math.round(clampNum(r.defaultDurationSec, base.defaultDurationSec, 10, 300)),
    totalTargetsLimit:
      typeof r.totalTargetsLimit === 'number' && r.totalTargetsLimit > 0
        ? Math.round(clampNum(r.totalTargetsLimit, 16, 1, 200))
        : undefined,
  };

  return out;
}

export function encodeScenarioShareCode(scenario: ScenarioConfig): string {
  // Strip local-only id & builtIn flags so each import generates a clean unique custom id
  const { id: _id, builtIn: _builtIn, isNew: _isNew, ...payload } = scenario;
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export function decodeScenarioShareCode(codeOrHash: string): ScenarioConfig | null {
  try {
    let token = codeOrHash.trim();
    const hashIdx = token.indexOf(HASH_PREFIX);
    if (hashIdx >= 0) {
      token = token.slice(hashIdx + HASH_PREFIX.length);
    }
    if (!token || token.length > 8192) return null;
    const bytes = base64UrlToBytes(token);
    const json = new TextDecoder().decode(bytes);
    const parsed: unknown = JSON.parse(json);
    return sanitizeSharedScenario(parsed);
  } catch {
    return null;
  }
}

export function buildScenarioShareUrl(scenario: ScenarioConfig, originHref?: string): string {
  const code = encodeScenarioShareCode(scenario);
  const base =
    originHref ??
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '');
  return `${base}${HASH_PREFIX}${code}`;
}

export function hasScenarioShareHash(hash: string): boolean {
  return hash.startsWith(HASH_PREFIX) && hash.length > HASH_PREFIX.length;
}

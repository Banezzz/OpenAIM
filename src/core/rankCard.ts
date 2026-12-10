import type { RunTelemetry, ScenarioConfig } from './types';

export type SkillPillarId =
  | 'flicking'
  | 'tracking'
  | 'switching'
  | 'speed'
  | 'precision'
  | 'cognition';

export interface RankTierInfo {
  id: string;
  nameZh: string;
  nameEn: string;
  minScore: number;
  maxScore: number;
  colorHex: string;
  glowHex: string;
  badgeText: string;
}

export const RANK_TIERS: RankTierInfo[] = [
  { id: 'unranked', nameZh: '未定级', nameEn: 'Unranked', minScore: 0, maxScore: 1, colorHex: '#64748B', glowHex: 'rgba(100,116,139,0.28)', badgeText: '—' },
  { id: 'iron', nameZh: '黑铁', nameEn: 'Iron', minScore: 1, maxScore: 22, colorHex: '#78716C', glowHex: 'rgba(120,113,108,0.32)', badgeText: 'I' },
  { id: 'bronze', nameZh: '青铜', nameEn: 'Bronze', minScore: 22, maxScore: 34, colorHex: '#B45309', glowHex: 'rgba(180,83,9,0.34)', badgeText: 'II' },
  { id: 'silver', nameZh: '白银', nameEn: 'Silver', minScore: 34, maxScore: 46, colorHex: '#94A3B8', glowHex: 'rgba(148,163,184,0.38)', badgeText: 'III' },
  { id: 'gold', nameZh: '黄金', nameEn: 'Gold', minScore: 46, maxScore: 58, colorHex: '#EAB308', glowHex: 'rgba(234,179,8,0.36)', badgeText: 'IV' },
  { id: 'platinum', nameZh: '铂金', nameEn: 'Platinum', minScore: 58, maxScore: 68, colorHex: '#06B6D4', glowHex: 'rgba(6,182,212,0.38)', badgeText: 'V' },
  { id: 'diamond', nameZh: '钻石', nameEn: 'Diamond', minScore: 68, maxScore: 77, colorHex: '#818CF8', glowHex: 'rgba(129,140,248,0.42)', badgeText: 'VI' },
  { id: 'ascendant', nameZh: '超凡', nameEn: 'Ascendant', minScore: 77, maxScore: 85, colorHex: '#10B981', glowHex: 'rgba(16,185,129,0.42)', badgeText: 'VII' },
  { id: 'immortal', nameZh: '神话', nameEn: 'Immortal', minScore: 85, maxScore: 93, colorHex: '#F43F5E', glowHex: 'rgba(244,63,94,0.44)', badgeText: 'VIII' },
  { id: 'radiant', nameZh: '赋能', nameEn: 'Radiant', minScore: 93, maxScore: 98, colorHex: '#FDE047', glowHex: 'rgba(253,224,71,0.48)', badgeText: 'IX' },
  { id: 'apex', nameZh: '巅峰 Apex', nameEn: 'Apex', minScore: 98, maxScore: 101, colorHex: '#2DD4BF', glowHex: 'rgba(45,212,191,0.52)', badgeText: '★' },
];

export interface PillarMeta {
  id: SkillPillarId;
  labelZh: string;
  labelEn: string;
  recommendedIds: string[];
  colorHex: string;
}

export const PILLAR_METAS: PillarMeta[] = [
  { id: 'flicking', labelZh: '定位', labelEn: 'Flicking', recommendedIds: ['al-spidershot', 'four-target', 'two-target', 'anchor-flick'], colorHex: '#FF4655' },
  { id: 'tracking', labelZh: '跟枪', labelEn: 'Tracking', recommendedIds: ['bot-tracking', 'omni-track', 'reactive-track', 'micro-track'], colorHex: '#00B9AA' },
  { id: 'switching', labelZh: '转火', labelEn: 'Switching', recommendedIds: ['target-switch', 'al-switchtrack', 'burst-recoil-control'], colorHex: '#F59E0B' },
  { id: 'speed', labelZh: '速度', labelEn: 'Speed', recommendedIds: ['al-gridshot', 'al-multishot', 'al-reflexshot', 'single-chain'], colorHex: '#38BDF8' },
  { id: 'precision', labelZh: '精度', labelEn: 'Precision', recommendedIds: ['six-target', 'al-microshot', 'three-target-micro', 'head-glitch-tap'], colorHex: '#A855F7' },
  { id: 'cognition', labelZh: '认知', labelEn: 'Cognition', recommendedIds: ['al-decisionshot', 'al-detection', 'number-focus', 'reaction-single'], colorHex: '#10B981' },
];

export interface PillarScoreSummary {
  meta: PillarMeta;
  score: number; // 0..100
  runCount: number;
  tier: RankTierInfo;
  bestRunScenarioId?: string | null;
  bestRunScenarioName: string | null;
  bestRunScore: number | null;
}

export interface AimRankProfile {
  overallScore: number; // 0..100
  overallTier: RankTierInfo;
  nextTier: RankTierInfo | null;
  progressToNextPct: number;
  ratedPillars: number;
  totalRuns: number;
  totalMinutes: number;
  totalKills: number;
  avgAccuracyPct: number;
  avgReactionMs: number;
  avgEfficiencyPct: number;
  pillars: PillarScoreSummary[];
  weakestPillars: PillarScoreSummary[];
}

export function getTierForScore(score: number, hasData = true): RankTierInfo {
  if (!hasData || score <= 0) return RANK_TIERS[0];
  const clamped = Math.max(1, Math.min(100, score));
  for (let i = RANK_TIERS.length - 1; i >= 1; i--) {
    if (clamped >= RANK_TIERS[i].minScore) return RANK_TIERS[i];
  }
  return RANK_TIERS[1];
}

function classifyRunPillars(run: RunTelemetry, scen?: ScenarioConfig): SkillPillarId[] {
  const id = run.scenarioId;
  const tags = scen?.tags ?? [];
  const out = new Set<SkillPillarId>();

  if (run.scoringMode === 'tracking' || tags.includes('跟枪')) {
    if (run.scoringMode === 'switching') {
      out.add('switching');
    } else {
      out.add('tracking');
    }
  }
  if (run.scoringMode === 'switching' || id === 'target-switch' || id === 'al-switchtrack' || id === 'burst-recoil-control') {
    out.add('switching');
  }
  if (
    run.scoringMode === 'schulte' ||
    id === 'al-decisionshot' ||
    id === 'al-detection' ||
    id === 'number-focus' ||
    tags.includes('专注') ||
    tags.includes('反应')
  ) {
    out.add('cognition');
  }
  if (
    tags.includes('微调') ||
    id.includes('micro') ||
    id === 'six-target' ||
    id === 'headshot-line' ||
    id === 'head-glitch-tap' ||
    id === 'al-linetrace' ||
    scen?.headshotOnly
  ) {
    out.add('precision');
  }
  if (
    id === 'al-gridshot' ||
    id === 'al-multishot' ||
    id === 'al-reflexshot' ||
    id === 'single-chain' ||
    id === 'four-target' ||
    run.scoringMode === 'reaction'
  ) {
    out.add('speed');
  }
  if (tags.includes('定位') || tags.includes('狙击') || tags.includes('360°') || out.size === 0) {
    if (run.scoringMode !== 'tracking' && run.scoringMode !== 'schulte') {
      out.add('flicking');
    }
  }

  return [...out];
}

function scoreRunForPillar(run: RunTelemetry, pillar: SkillPillarId): number {
  const dur = Math.max(10, run.durationSec || 30);
  const kpm = (run.kills / dur) * 60;
  const spm = (run.score / dur) * 60;
  const acc = clamp(run.accuracyPct, 0, 100);
  const eff = run.pathSampleCount && run.pathSampleCount > 0 ? clamp(run.pathEfficiency * 100, 0, 100) : 0;
  const react = run.avgReactionMs > 0 ? clamp(run.avgReactionMs, 140, 850) : 0;

  switch (pillar) {
    case 'tracking':
      return clamp(run.trackingPct * 1.18, 5, 100);
    case 'switching': {
      const kpmNorm = clamp((kpm / 48) * 100, 0, 100);
      return clamp(kpmNorm * 0.58 + acc * 0.42, 5, 100);
    }
    case 'speed': {
      const kpmNorm = clamp((kpm / 115) * 100, 0, 100);
      const reactNorm = react > 0 ? clamp(((720 - react) / 520) * 100, 0, 100) : kpmNorm;
      return clamp(kpmNorm * 0.52 + reactNorm * 0.28 + acc * 0.2, 5, 100);
    }
    case 'precision': {
      const effPart = eff > 0 ? eff : acc * 0.92;
      const hsBonus = run.headshotPct > 0 ? Math.min(10, run.headshotPct * 0.1) : 0;
      const paceNorm = clamp((kpm / 65) * 100, 0, 100);
      return clamp(acc * 0.55 + effPart * 0.25 + paceNorm * 0.2 + hsBonus, 5, 100);
    }
    case 'cognition': {
      if (run.scoringMode === 'schulte') {
        const clearSpeed = clamp(((50 - Math.min(50, dur)) / 36) * 100, 15, 100);
        return clamp(clearSpeed * 0.65 + acc * 0.35, 5, 100);
      }
      const reactNorm = react > 0 ? clamp(((680 - react) / 510) * 100, 0, 100) : clamp((spm / 7200) * 100, 0, 100);
      return clamp(reactNorm * 0.68 + acc * 0.32, 5, 100);
    }
    case 'flicking':
    default: {
      const spmNorm = clamp((spm / 9500) * 100, 0, 100);
      const effPart = eff > 0 ? eff : acc * 0.9;
      return clamp(spmNorm * 0.48 + acc * 0.34 + effPart * 0.18, 5, 100);
    }
  }
}

/**
 * Computes a Voltaic / Aimlabs-inspired 6-pillar rank profile from local training history.
 * Uses top-3 average per pillar so one warm-up miss doesn't punish a player's true skill ceiling.
 */
export function computeAimRankProfile(
  history: RunTelemetry[],
  scenarios: ScenarioConfig[],
): AimRankProfile {
  const scenMap = new Map(scenarios.map((s) => [s.id, s]));
  const buckets = new Map<SkillPillarId, Array<{ val: number; run: RunTelemetry }>>();
  for (const m of PILLAR_METAS) buckets.set(m.id, []);

  for (const run of history) {
    const scen = scenMap.get(run.scenarioId);
    const pillars = classifyRunPillars(run, scen);
    for (const p of pillars) {
      buckets.get(p)!.push({ val: scoreRunForPillar(run, p), run });
    }
  }

  const pillars: PillarScoreSummary[] = PILLAR_METAS.map((meta) => {
    const entries = buckets.get(meta.id)!;
    if (entries.length === 0) {
      return {
        meta,
        score: 0,
        runCount: 0,
        tier: RANK_TIERS[0],
        bestRunScenarioId: null,
        bestRunScenarioName: null,
        bestRunScore: null,
      };
    }
    entries.sort((a, b) => b.val - a.val);
    const top = entries.slice(0, 3);
    const avgTop = Math.round(top.reduce((s, e) => s + e.val, 0) / top.length);
    return {
      meta,
      score: avgTop,
      runCount: entries.length,
      tier: getTierForScore(avgTop, true),
      bestRunScenarioId: entries[0].run.scenarioId,
      bestRunScenarioName: entries[0].run.scenarioName,
      bestRunScore: Math.round(entries[0].run.score),
    };
  });

  const rated = pillars.filter((p) => p.runCount > 0);
  const overallScore =
    rated.length > 0
      ? Math.round(rated.reduce((s, p) => s + p.score, 0) / rated.length)
      : 0;
  const overallTier = getTierForScore(overallScore, rated.length > 0);
  const tierIdx = RANK_TIERS.findIndex((t) => t.id === overallTier.id);
  const nextTier = tierIdx > 0 && tierIdx < RANK_TIERS.length - 1 ? RANK_TIERS[tierIdx + 1] : null;
  const progressToNextPct = nextTier
    ? clamp(
        Math.round(
          ((overallScore - overallTier.minScore) /
            Math.max(1, nextTier.minScore - overallTier.minScore)) *
            100,
        ),
        0,
        100,
      )
    : rated.length > 0
      ? 100
      : 0;

  const nonTrackRuns = history.filter((r) => r.scoringMode !== 'tracking' && r.shots > 0);
  const reactRuns = history.filter((r) => r.avgReactionMs > 0);
  const effRuns = history.filter((r) => (r.pathSampleCount ?? 0) > 0);

  const weakestPillars = [...pillars]
    .sort((a, b) => a.score - b.score || a.runCount - b.runCount)
    .slice(0, 3);

  return {
    overallScore,
    overallTier,
    nextTier,
    progressToNextPct,
    ratedPillars: rated.length,
    totalRuns: history.length,
    totalMinutes: Math.round((history.reduce((s, r) => s + (r.durationSec || 0), 0) / 60) * 10) / 10,
    totalKills: history.reduce((s, r) => s + (r.kills || 0), 0),
    avgAccuracyPct:
      nonTrackRuns.length > 0
        ? nonTrackRuns.reduce((s, r) => s + r.accuracyPct, 0) / nonTrackRuns.length
        : 0,
    avgReactionMs:
      reactRuns.length > 0
        ? reactRuns.reduce((s, r) => s + r.avgReactionMs, 0) / reactRuns.length
        : 0,
    avgEfficiencyPct:
      effRuns.length > 0
        ? (effRuns.reduce((s, r) => s + r.pathEfficiency, 0) / effRuns.length) * 100
        : 0,
    pillars,
    weakestPillars,
  };
}

// ============================================================================
// v6.0 Voltaic-Style 6-Pillar Benchmark Ladder (12 Canonical Drills)
// ============================================================================

export type BenchmarkRankTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'ascendant'
  | 'immortal'
  | 'radiant';

export const BENCHMARK_TIER_ORDER: readonly BenchmarkRankTierId[] = [
  'bronze',
  'silver',
  'gold',
  'platinum',
  'diamond',
  'ascendant',
  'immortal',
  'radiant',
] as const;

export interface BenchmarkDrillSpec {
  scenarioId: string;
  pillar: SkillPillarId;
  nameZh: string;
  nameEn: string;
  durationSec: number;
  thresholds: Record<BenchmarkRankTierId, number>;
}

export const BENCHMARK_DRILLS: readonly BenchmarkDrillSpec[] = [
  // 1. Flicking (2)
  {
    scenarioId: 'four-target',
    pillar: 'flicking',
    nameZh: '四目标',
    nameEn: 'Four Targets',
    durationSec: 30,
    thresholds: {
      bronze: 1800,
      silver: 2550,
      gold: 3300,
      platinum: 4050,
      diamond: 4800,
      ascendant: 5550,
      immortal: 6300,
      radiant: 7100,
    },
  },
  {
    scenarioId: 'al-spidershot',
    pillar: 'flicking',
    nameZh: '蜘蛛往返 · Spidershot',
    nameEn: 'Spidershot · Center Return',
    durationSec: 45,
    thresholds: {
      bronze: 2200,
      silver: 3050,
      gold: 3900,
      platinum: 4750,
      diamond: 5600,
      ascendant: 6450,
      immortal: 7300,
      radiant: 8200,
    },
  },
  // 2. Tracking (2)
  {
    scenarioId: 'bot-tracking',
    pillar: 'tracking',
    nameZh: '人物跟枪',
    nameEn: 'Bot Tracking',
    durationSec: 30,
    thresholds: {
      bronze: 850,
      silver: 1220,
      gold: 1600,
      platinum: 1980,
      diamond: 2350,
      ascendant: 2700,
      immortal: 3020,
      radiant: 3320,
    },
  },
  {
    scenarioId: 'reactive-track',
    pillar: 'tracking',
    nameZh: '疾变跟枪',
    nameEn: 'Reactive Tracking',
    durationSec: 30,
    thresholds: {
      bronze: 700,
      silver: 1040,
      gold: 1380,
      platinum: 1720,
      diamond: 2060,
      ascendant: 2400,
      immortal: 2740,
      radiant: 3080,
    },
  },
  // 3. Switching (2)
  {
    scenarioId: 'target-switch',
    pillar: 'switching',
    nameZh: '转火训练',
    nameEn: 'Target Switch',
    durationSec: 45,
    thresholds: {
      bronze: 1900,
      silver: 2650,
      gold: 3450,
      platinum: 4250,
      diamond: 5050,
      ascendant: 5850,
      immortal: 6650,
      radiant: 7500,
    },
  },
  {
    scenarioId: 'al-switchtrack',
    pillar: 'switching',
    nameZh: '切球追踪 · Switchtrack',
    nameEn: 'Switchtrack · Orb Switch',
    durationSec: 45,
    thresholds: {
      bronze: 1700,
      silver: 2420,
      gold: 3150,
      platinum: 3900,
      diamond: 4650,
      ascendant: 5400,
      immortal: 6150,
      radiant: 6950,
    },
  },
  // 4. Speed (2)
  {
    scenarioId: 'al-gridshot',
    pillar: 'speed',
    nameZh: '网格极速 · Gridshot',
    nameEn: 'Gridshot · 4x4 Speed Grid',
    durationSec: 45,
    thresholds: {
      bronze: 3200,
      silver: 4500,
      gold: 5850,
      platinum: 7200,
      diamond: 8600,
      ascendant: 10000,
      immortal: 11400,
      radiant: 13000,
    },
  },
  {
    scenarioId: 'al-reflexshot',
    pillar: 'speed',
    nameZh: '闪现反应 · Reflexshot',
    nameEn: 'Reflexshot · Flash Shrink',
    durationSec: 45,
    thresholds: {
      bronze: 1900,
      silver: 2700,
      gold: 3550,
      platinum: 4400,
      diamond: 5250,
      ascendant: 6100,
      immortal: 6950,
      radiant: 7850,
    },
  },
  // 5. Precision (2)
  {
    scenarioId: 'six-target',
    pillar: 'precision',
    nameZh: '六目标',
    nameEn: 'Sixshot',
    durationSec: 45,
    thresholds: {
      bronze: 2100,
      silver: 2950,
      gold: 3850,
      platinum: 4750,
      diamond: 5650,
      ascendant: 6550,
      immortal: 7450,
      radiant: 8400,
    },
  },
  {
    scenarioId: 'head-glitch-tap',
    pillar: 'precision',
    nameZh: '头皮位颗秒',
    nameEn: 'Head-Glitch One-Tap',
    durationSec: 45,
    thresholds: {
      bronze: 1600,
      silver: 2300,
      gold: 3050,
      platinum: 3800,
      diamond: 4550,
      ascendant: 5300,
      immortal: 6050,
      radiant: 6850,
    },
  },
  // 6. Cognition (2)
  {
    scenarioId: 'al-decisionshot',
    pillar: 'cognition',
    nameZh: '双色决策 · Decisionshot',
    nameEn: 'Decisionshot · Color Choice',
    durationSec: 45,
    thresholds: {
      bronze: 1600,
      silver: 2300,
      gold: 3050,
      platinum: 3800,
      diamond: 4550,
      ascendant: 5300,
      immortal: 6050,
      radiant: 6850,
    },
  },
  {
    scenarioId: 'reaction-single',
    pillar: 'cognition',
    nameZh: '反应单球',
    nameEn: 'Reaction Single',
    durationSec: 30,
    thresholds: {
      bronze: 1400,
      silver: 1980,
      gold: 2580,
      platinum: 3180,
      diamond: 3780,
      ascendant: 4380,
      immortal: 4980,
      radiant: 5600,
    },
  },
] as const;

export interface BenchmarkDrillEvaluation {
  spec: BenchmarkDrillSpec;
  runCount: number;
  pbScore: number;
  currentTier: RankTierInfo;
  achievedBenchmarkTier: BenchmarkRankTierId | null;
  nextTier: RankTierInfo | null;
  nextThreshold: number | null;
  deltaPointsNeeded: number;
  progressToNextPct: number;
}

export interface BenchmarkPillarEvaluation {
  pillar: SkillPillarId;
  meta: PillarMeta;
  drills: BenchmarkDrillEvaluation[];
  completedDrills: number;
  rankedDrills: number;
  tier: RankTierInfo;
}

export interface BenchmarkLadderEvaluation {
  drills: BenchmarkDrillEvaluation[];
  pillars: BenchmarkPillarEvaluation[];
  completedDrills: number;
  rankedDrills: number;
  totalDrills: number;
  completionPct: number;
  overallTier: RankTierInfo;
}

function getRankTierById(id: string): RankTierInfo {
  return RANK_TIERS.find((t) => t.id === id) ?? RANK_TIERS[0];
}

/**
 * Evaluates a player's Personal Bests across all 12 canonical 6-Pillar Benchmark Drills,
 * returning per-drill PB, current tier, next tier threshold, delta points needed,
 * and per-pillar + overall benchmark completion.
 */
export function evaluateBenchmarkLadder(
  history: readonly RunTelemetry[],
): BenchmarkLadderEvaluation {
  const runsByScenario = new Map<string, RunTelemetry[]>();
  for (const run of history) {
    const arr = runsByScenario.get(run.scenarioId);
    if (arr) arr.push(run);
    else runsByScenario.set(run.scenarioId, [run]);
  }

  const drillEvals: BenchmarkDrillEvaluation[] = BENCHMARK_DRILLS.map((spec) => {
    const runs = runsByScenario.get(spec.scenarioId) ?? [];
    const runCount = runs.length;
    const pbScore =
      runCount > 0 ? Math.max(0, Math.round(Math.max(...runs.map((r) => r.score || 0)))) : 0;

    let achievedIdx = -1;
    if (runCount > 0) {
      for (let i = BENCHMARK_TIER_ORDER.length - 1; i >= 0; i--) {
        const tid = BENCHMARK_TIER_ORDER[i];
        if (pbScore >= spec.thresholds[tid]) {
          achievedIdx = i;
          break;
        }
      }
    }

    const achievedBenchmarkTier: BenchmarkRankTierId | null =
      achievedIdx >= 0 ? BENCHMARK_TIER_ORDER[achievedIdx] : null;
    const currentTier: RankTierInfo =
      achievedBenchmarkTier !== null
        ? getRankTierById(achievedBenchmarkTier)
        : runCount > 0 && pbScore > 0
          ? getRankTierById('iron')
          : RANK_TIERS[0];

    const nextBenchmarkTierId: BenchmarkRankTierId | null =
      achievedIdx < BENCHMARK_TIER_ORDER.length - 1
        ? BENCHMARK_TIER_ORDER[achievedIdx + 1]
        : null;
    const nextTier = nextBenchmarkTierId ? getRankTierById(nextBenchmarkTierId) : null;
    const nextThreshold = nextBenchmarkTierId ? spec.thresholds[nextBenchmarkTierId] : null;
    const prevThreshold =
      achievedBenchmarkTier !== null ? spec.thresholds[achievedBenchmarkTier] : 0;

    const deltaPointsNeeded =
      nextThreshold !== null ? Math.max(1, nextThreshold - pbScore) : 0;
    const progressToNextPct =
      nextThreshold !== null
        ? clamp(
            Math.round(
              ((pbScore - prevThreshold) / Math.max(1, nextThreshold - prevThreshold)) * 100,
            ),
            0,
            99,
          )
        : runCount > 0
          ? 100
          : 0;

    return {
      spec,
      runCount,
      pbScore,
      currentTier,
      achievedBenchmarkTier,
      nextTier,
      nextThreshold,
      deltaPointsNeeded,
      progressToNextPct,
    };
  });

  const pillars: BenchmarkPillarEvaluation[] = PILLAR_METAS.map((meta) => {
    const pDrills = drillEvals.filter((d) => d.spec.pillar === meta.id);
    const completedDrills = pDrills.filter((d) => d.runCount > 0).length;
    const rankedDrills = pDrills.filter((d) => d.achievedBenchmarkTier !== null).length;

    let tier = RANK_TIERS[0];
    if (completedDrills > 0) {
      // Average achieved tier index across tested drills in this pillar (Iron = 0, Bronze..Radiant = 1..8)
      const tierPoints = pDrills
        .filter((d) => d.runCount > 0)
        .map((d) =>
          d.achievedBenchmarkTier !== null
            ? BENCHMARK_TIER_ORDER.indexOf(d.achievedBenchmarkTier) + 1
            : 0,
        );
      const avgTierPt = Math.floor(
        tierPoints.reduce((s, v) => s + v, 0) / Math.max(1, tierPoints.length),
      );
      tier =
        avgTierPt >= 1
          ? getRankTierById(BENCHMARK_TIER_ORDER[Math.min(BENCHMARK_TIER_ORDER.length - 1, avgTierPt - 1)])
          : getRankTierById('iron');
    }

    return {
      pillar: meta.id,
      meta,
      drills: pDrills,
      completedDrills,
      rankedDrills,
      tier,
    };
  });

  const completedDrills = drillEvals.filter((d) => d.runCount > 0).length;
  const rankedDrills = drillEvals.filter((d) => d.achievedBenchmarkTier !== null).length;
  const completionPct = Math.round((completedDrills / BENCHMARK_DRILLS.length) * 100);

  let overallTier = RANK_TIERS[0];
  if (completedDrills > 0) {
    const ratedDrillPts = drillEvals
      .filter((d) => d.runCount > 0)
      .map((d) =>
        d.achievedBenchmarkTier !== null
          ? BENCHMARK_TIER_ORDER.indexOf(d.achievedBenchmarkTier) + 1
          : 0,
      );
    const avgPt = Math.round(
      ratedDrillPts.reduce((s, v) => s + v, 0) / Math.max(1, ratedDrillPts.length),
    );
    overallTier =
      avgPt >= 1
        ? getRankTierById(BENCHMARK_TIER_ORDER[Math.min(BENCHMARK_TIER_ORDER.length - 1, avgPt - 1)])
        : getRankTierById('iron');
  }

  return {
    drills: drillEvals,
    pillars,
    completedDrills,
    rankedDrills,
    totalDrills: BENCHMARK_DRILLS.length,
    completionPct,
    overallTier,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

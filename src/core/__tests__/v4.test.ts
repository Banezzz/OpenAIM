import { describe, expect, it } from 'vitest';
import { computeAimRankProfile, getTierForScore, PILLAR_METAS } from '../rankCard';
import { formatTag, tr } from '../i18n';
import { localizePlaylist, localizeScenario, localizeScenarioName } from '../catalogI18n';
import { BUILTIN_PLAYLISTS } from '../playlists';
import {
  compactHistoryRuns,
  FULL_REPLAY_RUN_LIMIT,
  FULL_TELEMETRY_RUN_LIMIT,
} from '../storage';
import { BUILTIN_SCENARIOS } from '../scenarios';
import type { ReplayFrame, RunTelemetry } from '../types';

function mockRun(overrides: Partial<RunTelemetry> = {}): RunTelemetry {
  return {
    id: 'r1',
    timestamp: 1_700_000_000_000,
    scenarioId: 'four-target',
    scenarioName: 'Four Target',
    scoringMode: 'clicking',
    gameId: 'valorant',
    sensitivity: 0.32,
    dpi: 800,
    edpi: 256,
    cm360: 51.03,
    durationSec: 30,
    score: 4200,
    hits: 52,
    shots: 56,
    kills: 52,
    headshots: 0,
    accuracyPct: 92,
    headshotPct: 0,
    avgReactionMs: 300,
    avgTtkMs: 300,
    bestReactionMs: 220,
    trackingPct: 0,
    onTargetSec: 0,
    overshootRate: 0.2,
    undershootRate: 0.2,
    pathEfficiency: 0.88,
    pathSampleCount: 40,
    counterStrafeRate: 1,
    avgPreaimErrorDeg: 0,
    flashesDodged: 0,
    flashesTotal: 0,
    maxStreak: 20,
    missOffsets: [{ dxDeg: 0.2, dyDeg: -0.1, hit: true }],
    velocitySamples: [120, 180],
    diagnosis: {
      verdict: 'optimal',
      headline: 'ok',
      detail: 'ok',
      suggestedMultiplier: 1,
      suggestedSens: 0.32,
      confidence: 0.8,
    },
    ...overrides,
  };
}

/** One representative strong run per pillar. */
function representativeHistory(): RunTelemetry[] {
  return [
    mockRun({ id: 'flick', scenarioId: 'four-target', scenarioName: 'Four Target' }),
    mockRun({
      id: 'track',
      scenarioId: 'bot-tracking',
      scenarioName: 'Bot Tracking',
      scoringMode: 'tracking',
      trackingPct: 62,
      accuracyPct: 0,
    }),
    mockRun({
      id: 'switch',
      scenarioId: 'target-switch',
      scenarioName: 'Target Switch',
      scoringMode: 'switching',
      kills: 30,
      accuracyPct: 80,
    }),
    mockRun({
      id: 'speed',
      scenarioId: 'al-gridshot',
      scenarioName: 'Gridshot',
      kills: 70,
      score: 6000,
    }),
    mockRun({
      id: 'prec',
      scenarioId: 'six-target',
      scenarioName: 'Six Target',
      accuracyPct: 95,
    }),
    mockRun({
      id: 'cog',
      scenarioId: 'al-decisionshot',
      scenarioName: 'Decisionshot',
      scoringMode: 'reaction',
      avgReactionMs: 280,
      accuracyPct: 88,
    }),
  ];
}

describe('computeAimRankProfile', () => {
  it('returns unranked with zero score on empty history', () => {
    const p = computeAimRankProfile([], BUILTIN_SCENARIOS);
    expect(p.overallTier.id).toBe('unranked');
    expect(p.overallScore).toBe(0);
    expect(p.ratedPillars).toBe(0);
    expect(p.totalRuns).toBe(0);
    expect(p.pillars).toHaveLength(6);
    expect(p.pillars.every((x) => x.runCount === 0 && x.score === 0)).toBe(true);
    expect(p.weakestPillars).toHaveLength(3);
  });

  it('scores all 6 pillars from representative runs', () => {
    const p = computeAimRankProfile(representativeHistory(), BUILTIN_SCENARIOS);
    expect(p.ratedPillars).toBe(6);
    expect(p.totalRuns).toBe(6);
    expect(p.overallScore).toBeGreaterThan(30);
    expect(p.overallScore).toBeLessThanOrEqual(100);
    expect(p.overallTier.id).not.toBe('unranked');
    for (const meta of PILLAR_METAS) {
      const pillar = p.pillars.find((x) => x.meta.id === meta.id)!;
      expect(pillar.runCount, meta.id).toBeGreaterThan(0);
      expect(pillar.score, meta.id).toBeGreaterThan(0);
      expect(pillar.score, meta.id).toBeLessThanOrEqual(100);
      expect(pillar.bestRunScenarioName, meta.id).not.toBeNull();
    }
    expect(p.pillars.find((x) => x.meta.id === 'tracking')!.bestRunScenarioName).toBe(
      'Bot Tracking',
    );
    expect(p.pillars.find((x) => x.meta.id === 'cognition')!.bestRunScenarioName).toBe(
      'Decisionshot',
    );
  });

  it('uses the top-3 ceiling so a terrible warm-up does not lower a pillar', () => {
    const strong = [1, 2, 3].map((i) => mockRun({ id: `s${i}`, scenarioId: 'four-target' }));
    const before = computeAimRankProfile(strong, BUILTIN_SCENARIOS);
    const warmup = mockRun({
      id: 'warm',
      scenarioId: 'four-target',
      score: 100,
      kills: 2,
      accuracyPct: 10,
      pathEfficiency: 0.1,
      avgReactionMs: 800,
    });
    const after = computeAimRankProfile([warmup, ...strong], BUILTIN_SCENARIOS);
    const flickBefore = before.pillars.find((x) => x.meta.id === 'flicking')!;
    const flickAfter = after.pillars.find((x) => x.meta.id === 'flicking')!;
    const speedBefore = before.pillars.find((x) => x.meta.id === 'speed')!;
    const speedAfter = after.pillars.find((x) => x.meta.id === 'speed')!;
    expect(flickAfter.runCount).toBe(flickBefore.runCount + 1);
    expect(flickAfter.score).toBe(flickBefore.score);
    expect(speedAfter.score).toBe(speedBefore.score);
    expect(after.overallScore).toBe(before.overallScore);
  });

  it('ranks the weakest pillars first, unrated before rated', () => {
    const history = [
      mockRun({ id: 'a', scenarioId: 'four-target' }),
      mockRun({
        id: 'b',
        scenarioId: 'bot-tracking',
        scenarioName: 'Bot Tracking',
        scoringMode: 'tracking',
        trackingPct: 55,
      }),
    ];
    const p = computeAimRankProfile(history, BUILTIN_SCENARIOS);
    expect(p.weakestPillars).toHaveLength(3);
    // Four pillars are untested (score 0); the weakest list must contain only those.
    expect(p.weakestPillars.every((x) => x.runCount === 0)).toBe(true);
    const scores = p.weakestPillars.map((x) => x.score);
    expect([...scores].sort((x, y) => x - y)).toEqual(scores);
    const rated = p.pillars.filter((x) => x.runCount > 0);
    expect(rated.length).toBeGreaterThan(0);
    for (const w of p.weakestPillars) {
      for (const r of rated) expect(w.score).toBeLessThanOrEqual(r.score);
    }
  });

  it('maps score boundaries to tiers', () => {
    expect(getTierForScore(0).id).toBe('unranked');
    expect(getTierForScore(50, false).id).toBe('unranked');
    expect(getTierForScore(1).id).toBe('iron');
    expect(getTierForScore(46).id).toBe('gold');
    expect(getTierForScore(100).id).toBe('apex');
  });
});

describe('i18n helpers', () => {
  it('returns localized strings for zh-CN and en-US', () => {
    expect(tr('zh-CN', 'rank.title')).toBe('六维瞄准段位卡');
    expect(tr('en-US', 'rank.title')).toBe('Aim Skill Rank Card');
    expect(tr(undefined, 'rank.close')).toBe(tr('zh-CN', 'rank.close'));
    expect(tr('en-US', 'rank.practiceNow')).toBe('Play');
  });

  it('interpolates {var} placeholders', () => {
    const zh = tr('zh-CN', 'right.leaderboardSub', { n: 12 });
    const en = tr('en-US', 'right.leaderboardSub', { n: 12 });
    expect(zh).toContain('12');
    expect(zh).not.toContain('{n}');
    expect(en).toContain('12');
    expect(en).not.toContain('{n}');
    expect(tr('zh-CN', 'hud.startDrill', { name: 'Gridshot' })).toContain('Gridshot');
  });

  it('formats scenario tags per language', () => {
    expect(formatTag('zh-CN', '跟枪')).toBe('跟枪');
    expect(formatTag('en-US', '跟枪')).toBe('Track');
    expect(formatTag('en-US', '定位')).toBe('Flick');
    expect(formatTag(undefined, '微调')).toBe('微调');
  });

  it('localizes all 68 built-in scenarios and 22 playlists into English with zero untranslated CJK characters', () => {
    const cjkRegex = /[\u4e00-\u9fff]/;

    for (const scen of BUILTIN_SCENARIOS) {
      const zh = localizeScenario(scen, 'zh-CN');
      expect(zh).toBe(scen);

      const en = localizeScenario(scen, 'en-US');
      expect(en.name, `${scen.id} name not translated: ${en.name}`).not.toMatch(cjkRegex);
      expect(en.subtitle, `${scen.id} subtitle not translated: ${en.subtitle}`).not.toMatch(cjkRegex);
      expect(en.description, `${scen.id} description not translated: ${en.description}`).not.toMatch(cjkRegex);
      expect(localizeScenarioName(scen.id, scen.name, 'en-US')).toBe(en.name);
    }

    for (const pl of BUILTIN_PLAYLISTS) {
      const zh = localizePlaylist(pl, 'zh-CN');
      expect(zh).toBe(pl);

      const en = localizePlaylist(pl, 'en-US');
      expect(en.name, `${pl.id} name not translated: ${en.name}`).not.toMatch(cjkRegex);
      expect(en.subtitle, `${pl.id} subtitle not translated: ${en.subtitle}`).not.toMatch(cjkRegex);
      expect(en.description, `${pl.id} description not translated: ${en.description}`).not.toMatch(cjkRegex);
      if (en.rankHint) {
        expect(en.rankHint, `${pl.id} rankHint not translated: ${en.rankHint}`).not.toMatch(cjkRegex);
      }
    }
  });
});

describe('compactHistoryRuns tiered retention', () => {
  const frame = { t: 0 } as unknown as ReplayFrame;
  const runs = Array.from({ length: 60 }, (_, i) =>
    mockRun({ id: `r-${i}`, replayFrames: [frame, frame] }),
  );

  it('exposes the documented limits', () => {
    expect(FULL_REPLAY_RUN_LIMIT).toBe(15);
    expect(FULL_TELEMETRY_RUN_LIMIT).toBe(40);
  });

  it('strips replayFrames beyond 15 but keeps missOffsets for runs 16-40', () => {
    const out = compactHistoryRuns(runs);
    expect(out).toHaveLength(60);
    for (let i = 0; i < FULL_REPLAY_RUN_LIMIT; i++) {
      expect(out[i].replayFrames).toHaveLength(2);
      expect(out[i].replayCompacted).toBeUndefined();
    }
    for (let i = FULL_REPLAY_RUN_LIMIT; i < FULL_TELEMETRY_RUN_LIMIT; i++) {
      expect(out[i].replayFrames, `run ${i}`).toBeUndefined();
      expect(out[i].replayCompacted).toBe(true);
      expect(out[i].missOffsets.length, `run ${i}`).toBeGreaterThan(0);
      expect(out[i].velocitySamples.length).toBeGreaterThan(0);
    }
  });

  it('strips missOffsets and velocitySamples beyond 40', () => {
    const out = compactHistoryRuns(runs);
    for (let i = FULL_TELEMETRY_RUN_LIMIT; i < out.length; i++) {
      expect(out[i].replayFrames).toBeUndefined();
      expect(out[i].missOffsets).toHaveLength(0);
      expect(out[i].velocitySamples).toHaveLength(0);
      expect(out[i].samplesCompacted).toBe(true);
    }
    // Summary KPIs survive compaction.
    expect(out[59].score).toBe(runs[59].score);
    expect(out[59].accuracyPct).toBe(runs[59].accuracyPct);
  });
});

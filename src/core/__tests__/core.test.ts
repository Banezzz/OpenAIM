import { describe, expect, it } from 'vitest';
import {
  calcCmPer360,
  calcEdpi,
  calcSensFromCm360,
  computeActualFov,
  computeComplementaryHex,
  convertSensitivity,
  mouseDeltaToRadians,
} from '../sensitivity';
import { exportValorantCrosshairCode, parseValorantCrosshairCode } from '../crosshair';
import { createTunerSession, recordTunerTrial, submitTunerChoice } from '../tuner';
import { diagnoseSensitivity, exportRunsToCsv, summarizeComprehensiveRuns } from '../analytics';
import { BUILTIN_SCENARIOS } from '../scenarios';
import { BUILTIN_PLAYLISTS } from '../playlists';
import type { RunTelemetry } from '../types';

function mockRun(overrides: Partial<RunTelemetry> = {}): RunTelemetry {
  return {
    id: 'r1',
    timestamp: Date.now(),
    scenarioId: 'four-target',
    scenarioName: '四目标',
    scoringMode: 'clicking',
    gameId: 'valorant',
    sensitivity: 0.32,
    dpi: 800,
    edpi: 256,
    cm360: 51.03,
    durationSec: 30,
    score: 2600,
    hits: 42,
    shots: 48,
    kills: 42,
    headshots: 0,
    accuracyPct: 87.5,
    headshotPct: 0,
    avgReactionMs: 340,
    avgTtkMs: 340,
    bestReactionMs: 245,
    trackingPct: 0,
    onTargetSec: 0,
    overshootRate: 0.25,
    undershootRate: 0.25,
    pathEfficiency: 0.9,
    counterStrafeRate: 1,
    avgPreaimErrorDeg: 0,
    flashesDodged: 0,
    flashesTotal: 0,
    maxStreak: 15,
    missOffsets: [],
    velocitySamples: [],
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

describe('sensitivity math', () => {
  it('computes Valorant eDPI and cm/360 accurately', () => {
    expect(calcEdpi(0.32, 800)).toBeCloseTo(256, 3);
    // 360 / (0.32 * 800 * 0.07) * 2.54 = 51.02678...
    const cm = calcCmPer360(0.32, 800, 0.07);
    expect(cm).toBeCloseTo(51.027, 2);
    expect(calcSensFromCm360(cm, 800, 0.07)).toBeCloseTo(0.32, 4);
  });

  it('converts Valorant <-> CS2 preserving cm/360', () => {
    const cs2 = convertSensitivity(0.32, 'valorant', 'cs2');
    expect(cs2).toBeCloseTo(1.0182, 3);
    const back = convertSensitivity(cs2, 'cs2', 'valorant');
    expect(back).toBeCloseTo(0.32, 4);
  });

  it('computes exact Valorant 16:9 FOV and zoom focal reduction', () => {
    const base = computeActualFov('valorant', '16:9');
    expect(base.hfov).toBeCloseTo(103, 2);
    expect(base.vfov).toBeCloseTo(70.53, 2);
    const zoomed = computeActualFov('valorant', '16:9', 103, 2.5);
    const ratio =
      Math.tan((base.hfov * Math.PI) / 360) / Math.tan((zoomed.hfov * Math.PI) / 360);
    expect(ratio).toBeCloseTo(2.5, 4);
  });

  it('scales mouse delta with scope multiplier and invert flags', () => {
    const normal = mouseDeltaToRadians(100, 50, {
      sensX: 0.32,
      sensY: 0.32,
      yawDegPerCount: 0.07,
      zoomFactor: 1,
      scopeMultiplier: 1,
      invertX: false,
      invertY: false,
    });
    const scoped = mouseDeltaToRadians(100, 50, {
      sensX: 0.32,
      sensY: 0.32,
      yawDegPerCount: 0.07,
      zoomFactor: 2.5,
      scopeMultiplier: 1.0,
      invertX: true,
      invertY: false,
    });
    expect(scoped.dYaw).toBeCloseTo(-normal.dYaw / 2.5, 6);
    expect(scoped.dPitch).toBeCloseTo(normal.dPitch / 2.5, 6);
  });

  it('computes complementary hex color', () => {
    expect(computeComplementaryHex('#FF0000')).toBe('#00FFFF');
  });
});

describe('crosshair code import/export', () => {
  it('round-trips TenZ style Valorant crosshair code', () => {
    const { profile, error } = parseValorantCrosshairCode('0;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0');
    expect(error).toBeUndefined();
    expect(profile.colorPreset).toBe('cyan');
    expect(profile.outline).toBe(false);
    expect(profile.inner.lengthH).toBe(4);
    expect(profile.inner.offset).toBe(2);
    expect(profile.outer.show).toBe(false);

    const exported = exportValorantCrosshairCode(profile);
    const reparsed = parseValorantCrosshairCode(exported).profile;
    expect(reparsed.colorPreset).toBe('cyan');
    expect(reparsed.inner.lengthH).toBe(4);
    expect(reparsed.inner.offset).toBe(2);
    expect(reparsed.outer.show).toBe(false);
  });
});

describe('PSA blind-test sensitivity tuner', () => {
  it('converges toward consistently preferred higher sensitivity', () => {
    let session = createTunerSession({
      mode: 'basic',
      baseSens: 0.32,
      totalRounds: 7,
      rng: () => 0.1, // always unswapped: A = low, B = high
    });
    for (let r = 0; r < 7; r++) {
      session = recordTunerTrial(session, mockRun({ sensitivity: session.sensA }));
      session = recordTunerTrial(session, mockRun({ sensitivity: session.sensB }));
      session = submitTunerChoice(session, 'B', () => 0.1);
    }
    expect(session.stage).toBe('done');
    expect(session.history).toHaveLength(7);
    expect(session.recommendedValue).toBeGreaterThan(0.45);
  });
});

describe('analytics & data integrity', () => {
  it('flags overshooting clicking runs as too_fast', () => {
    const d = diagnoseSensitivity({
      currentSens: 0.45,
      scoringMode: 'clicking',
      shots: 35,
      hits: 24,
      accuracyPct: 68.5,
      trackingPct: 0,
      overshootRate: 0.68,
      undershootRate: 0.15,
      pathEfficiency: 0.72,
      durationSec: 30,
    });
    expect(d.verdict).toBe('too_fast');
    expect(d.suggestedSens).toBeLessThan(0.45);
  });

  it('summarizes comprehensive assessment and exports CSV', () => {
    const summary = summarizeComprehensiveRuns(
      [
        mockRun({ scenarioId: 'four-target', score: 3000 }),
        mockRun({ scenarioId: 'bot-tracking', scoringMode: 'tracking', trackingPct: 64 }),
        mockRun({ scenarioId: 'three-target', accuracyPct: 90 }),
        mockRun({ scenarioId: 'single-chain', accuracyPct: 88 }),
        mockRun({ scenarioId: 'reaction-single', scoringMode: 'reaction', avgReactionMs: 310 }),
      ],
      0.32,
    );
    expect(summary.overallScore).toBeGreaterThan(50);
    const csv = exportRunsToCsv([mockRun()]);
    expect(csv).toContain('scenario_id');
    expect(csv).toContain('four-target');
  });

  it('every playlist item references a valid built-in scenario', () => {
    const ids = new Set(BUILTIN_SCENARIOS.map((s) => s.id));
    expect(BUILTIN_SCENARIOS.length).toBe(24);
    for (const pl of BUILTIN_PLAYLISTS) {
      for (const item of pl.items) {
        expect(ids.has(item.scenarioId)).toBe(true);
      }
    }
  });
});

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
import {
  createTunerSession,
  getTunerTrialOverrides,
  recordTunerTrial,
  submitTunerChoice,
} from '../tuner';
import { diagnoseSensitivity, exportRunsToCsv, summarizeComprehensiveRuns } from '../analytics';
import { BUILTIN_SCENARIOS, createBlankCustomScenario } from '../scenarios';
import { BUILTIN_PLAYLISTS } from '../playlists';
import {
  advanceComprehensiveSession,
  advancePlaylistSession,
  createComprehensiveSession,
  createPlaylistRun,
  markComprehensiveRetry,
  recordComprehensiveRun,
  recordPlaylistStepRun,
} from '../session';
import { computeStereoPan, evaluateFlashDetonation } from '../flashMath';
import {
  compactHistoryRuns,
  deepMerge,
  validateAndParseFullBackup,
} from '../storage';
import { DEFAULT_SETTINGS } from '../defaults';
import { buildScenarioShareUrl, decodeScenarioShareCode, encodeScenarioShareCode } from '../share';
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
    pathSampleCount: 40,
    counterStrafeRate: 1,
    avgPreaimErrorDeg: 0,
    flashesDodged: 0,
    flashesTotal: 0,
    maxStreak: 15,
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

describe('sensitivity math', () => {
  it('computes Valorant eDPI and cm/360 accurately', () => {
    expect(calcEdpi(0.32, 800)).toBeCloseTo(256, 3);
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

  it('preserves outer independent vertical length (1v) and firing offset override (m)', () => {
    const { profile } = parseValorantCrosshairCode(
      '0;P;c;1;m;1;0b;1;0l;4;0o;2;1b;1;1l;3;1g;1;1v;7;1o;8;1a;0.6',
    );
    expect(profile.overrideFiringOffset).toBe(true);
    expect(profile.outer.independentV).toBe(true);
    expect(profile.outer.lengthH).toBe(3);
    expect(profile.outer.lengthV).toBe(7);

    const exported = exportValorantCrosshairCode(profile);
    expect(exported).toContain(';m;1;');
    expect(exported).toContain(';1g;1;1v;7');
    const back = parseValorantCrosshairCode(exported).profile;
    expect(back.overrideFiringOffset).toBe(true);
    expect(back.outer.independentV).toBe(true);
    expect(back.outer.lengthV).toBe(7);
  });
});

describe('PSA blind-test sensitivity tuner', () => {
  it('converges toward consistently preferred higher sensitivity and validates scenarioId', () => {
    let session = createTunerSession({
      mode: 'basic',
      baseSens: 0.32,
      totalRounds: 7,
      rng: () => 0.1,
    });
    // Mismatched scenario run must be ignored
    const ignored = recordTunerTrial(session, mockRun({ scenarioId: 'unrelated-drill' }));
    expect(ignored.stage).toBe('trial_a');
    expect(ignored.runA).toBeNull();

    for (let r = 0; r < 7; r++) {
      session = recordTunerTrial(
        session,
        mockRun({ scenarioId: session.scenarioId, sensitivity: session.sensA }),
      );
      session = recordTunerTrial(
        session,
        mockRun({ scenarioId: session.scenarioId, sensitivity: session.sensB }),
      );
      session = submitTunerChoice(session, 'B', () => 0.1);
    }
    expect(session.stage).toBe('done');
    expect(session.history).toHaveLength(7);
    expect(session.recommendedValue).toBeGreaterThan(0.45);
  });

  it('forces sniper rifle, scope, and disables freeplay across all sniper tuning rounds', () => {
    let session = createTunerSession({
      mode: 'sniper',
      baseSens: 1.0,
      totalRounds: 5,
      rng: () => 0.1,
    });
    for (let r = 0; r < 5; r++) {
      const ovA = getTunerTrialOverrides(session, 'A');
      const ovB = getTunerTrialOverrides(session, 'B');
      expect(ovA.forcedWeapon).toBe('operator');
      expect(ovA.requireScope).toBe(true);
      expect(ovA.disableFreeplay).toBe(true);
      expect(ovA.sniperMult).not.toBe(ovB.sniperMult);

      session = recordTunerTrial(session, mockRun({ scenarioId: session.scenarioId }));
      session = recordTunerTrial(session, mockRun({ scenarioId: session.scenarioId }));
      session = submitTunerChoice(session, 'A', () => 0.1);
    }
  });
});

describe('session state machine', () => {
  it('does not advance comprehensive cursor on completion and replaces run on retry', () => {
    let state = createComprehensiveSession();
    expect(state.currentIndex).toBe(0);

    const first = recordComprehensiveRun(state, mockRun({ scenarioId: 'four-target', score: 2000 }));
    expect(first.allDone).toBe(false);
    expect(first.next.currentIndex).toBe(0);
    expect(first.next.pendingAdvance).toBe(true);
    expect(first.next.runs).toHaveLength(1);

    // Retry step 0 -> should replace run[0] without skipping bot-tracking
    state = markComprehensiveRetry(first.next);
    const retry = recordComprehensiveRun(state, mockRun({ scenarioId: 'four-target', score: 2950 }));
    expect(retry.next.currentIndex).toBe(0);
    expect(retry.next.runs).toHaveLength(1);
    expect(retry.next.runs[0].score).toBe(2950);

    // Advance explicitly to step 1 (bot-tracking)
    const adv = advanceComprehensiveSession(retry.next);
    expect(adv.next.currentIndex).toBe(1);
    expect(adv.nextScenarioId).toBe('bot-tracking');
    expect(adv.next.pendingAdvance).toBe(false);
  });

  it('tracks playlist cursor cleanly without skipping items', () => {
    const pl = BUILTIN_PLAYLISTS.find((p) => p.id === 'pl-iso')!;
    const runState = createPlaylistRun(pl, BUILTIN_SCENARIOS)!;
    const step0 = recordPlaylistStepRun(
      runState,
      mockRun({ scenarioId: 'iso-duel-attack', score: 1500 }),
    );
    expect(step0.allDone).toBe(false);
    expect(step0.next.currentIndex).toBe(0);
    const adv = advancePlaylistSession(step0.next);
    expect(adv.next.currentIndex).toBe(1);
    expect(adv.nextStep?.scenarioId).toBe('iso-duel-defense');
    const step1 = recordPlaylistStepRun(
      adv.next,
      mockRun({ scenarioId: 'iso-duel-defense', score: 1800 }),
    );
    expect(step1.allDone).toBe(true);
    expect(step1.next.completed).toBe(true);
  });
});

describe('flashMath top-down yaw & occlusion', () => {
  it('prevents high-sky look-down cheat by evaluating horizontal XZ yaw', () => {
    // Player facing -Z (yaw=0), orb high in the sky directly ahead (z=-10, y=12)
    const res = evaluateFlashDetonation({
      eyePos: { x: 0, y: 1.58, z: 0 },
      camYawRad: 0,
      orbPos: { x: 0, y: 12, z: -10 },
      occluded: false,
    });
    expect(res.outcome).toBe('blind');
    expect(res.yawDeg).toBeCloseTo(0, 2);
  });

  it('treats occluded flash behind solid wall as zero blind', () => {
    const res = evaluateFlashDetonation({
      eyePos: { x: 0, y: 1.58, z: 0 },
      camYawRad: 0,
      orbPos: { x: 0, y: 2, z: -10 },
      occluded: true,
    });
    expect(res.outcome).toBe('occluded');
    expect(res.blindRatio).toBe(0);
  });

  it('dodges when turned >= 95 deg horizontally and computes stereo pan', () => {
    const dodged = evaluateFlashDetonation({
      eyePos: { x: 0, y: 1.58, z: 0 },
      camYawRad: (120 * Math.PI) / 180,
      orbPos: { x: 0, y: 2, z: -10 },
      occluded: false,
    });
    expect(dodged.outcome).toBe('dodged');
    expect(computeStereoPan({ x: 0, y: 1.58, z: 0 }, 0, { x: 10, y: 2, z: -1 })).toBeGreaterThan(0.8);
    expect(computeStereoPan({ x: 0, y: 1.58, z: 0 }, 0, { x: -10, y: 2, z: -1 })).toBeLessThan(-0.8);
  });
});

describe('storage safety & compaction', () => {
  it('never replaces nested objects with null during deepMerge and reports invalid backup path', () => {
    const merged = deepMerge(DEFAULT_SETTINGS as unknown as Record<string, unknown>, {
      game: null,
      audio: { master: 'bad', spatialAudio: false },
    }) as unknown as typeof DEFAULT_SETTINGS;
    expect(merged.game.activeGame).toBe('valorant');
    expect(merged.audio.master).toBe(DEFAULT_SETTINGS.audio.master);
    expect(merged.audio.spatialAudio).toBe(false);

    const bad = validateAndParseFullBackup(JSON.stringify({ version: 1, settings: { game: null } }));
    expect(bad.bundle).toBeNull();
    expect(bad.error).toContain('settings.game');
  });

  it('compacts old missOffsets and velocitySamples beyond full limit', () => {
    const many = Array.from({ length: 50 }, (_, i) => mockRun({ id: `r-${i}` }));
    const compacted = compactHistoryRuns(many, 40);
    expect(compacted[0].missOffsets.length).toBeGreaterThan(0);
    expect(compacted[39].missOffsets.length).toBeGreaterThan(0);
    expect(compacted[40].samplesCompacted).toBe(true);
    expect(compacted[40].missOffsets).toHaveLength(0);
    expect(compacted[40].velocitySamples).toHaveLength(0);
  });
});

describe('scenario share link codec', () => {
  it('round-trips custom scenario via base64url hash link', () => {
    const custom = createBlankCustomScenario({
      name: '我的头线练习',
      targetRadius: 0.21,
      spawnWidth: 28,
      enableRecoilPattern: true,
      recommendedBpm: 124,
    });
    const code = encodeScenarioShareCode(custom);
    const url = buildScenarioShareUrl(custom, 'https://openaim.example/');
    expect(url).toContain(`#scenario=${code}`);

    const decoded = decodeScenarioShareCode(url);
    expect(decoded).not.toBeNull();
    expect(decoded!.name).toBe('我的头线练习');
    expect(decoded!.targetRadius).toBeCloseTo(0.21, 3);
    expect(decoded!.spawnWidth).toBe(28);
    expect(decoded!.enableRecoilPattern).toBe(true);
    expect(decoded!.recommendedBpm).toBe(124);
    expect(decoded!.builtIn).toBe(false);
    expect(decoded!.tags).toContain('自定义');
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
      pathSampleCount: 24,
      durationSec: 30,
    });
    expect(d.verdict).toBe('too_fast');
    expect(d.suggestedSens).toBeLessThan(0.45);
  });

  it('returns insufficient_data for idle 0% tracking runs instead of fake optimal', () => {
    const d = diagnoseSensitivity({
      currentSens: 0.32,
      scoringMode: 'tracking',
      shots: 0,
      hits: 0,
      accuracyPct: 0,
      trackingPct: 0,
      overshootRate: 0,
      undershootRate: 0,
      pathEfficiency: 0,
      pathSampleCount: 0,
      trackingSampleSec: 0,
      durationSec: 30,
    });
    expect(d.verdict).toBe('insufficient_data');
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

  it('has unique built-in scenario IDs (>= 66), distinct multi-tier mslab/AimLab angular sphere sizes, and valid playlist references', () => {
    const ids = new Set(BUILTIN_SCENARIOS.map((s) => s.id));
    expect(BUILTIN_SCENARIOS.length).toBeGreaterThanOrEqual(66);
    expect(ids.size).toBe(BUILTIN_SCENARIOS.length);

    const angDegOf = (id: string): number => {
      const scen = BUILTIN_SCENARIOS.find((s) => s.id === id);
      expect(scen, `missing ${id}`).toBeDefined();
      const dAvg = (scen!.distanceMin + scen!.distanceMax) / 2;
      return (2 * Math.atan(scen!.targetRadius / dAvg) * 180) / Math.PI;
    };

    // Tier XL: Speed / Grid / Stimulus spheres (mslab 1.50x & AimLab Gridshot/Detection/Decisionshot: >= 2.5 deg)
    for (const id of ['al-gridshot', 'four-target', 'al-detection', 'anchor-flick', 'al-decisionshot']) {
      const deg = angDegOf(id);
      expect(deg, `${id} should be large (>= 2.5°), got ${deg.toFixed(2)}°`).toBeGreaterThanOrEqual(2.5);
    }
    expect(angDegOf('al-gridshot')).toBeGreaterThan(angDegOf('four-target'));
    expect(angDegOf('four-target')).toBeGreaterThan(3.2);

    // Tier L: Smooth 3D tracking & switchtracking orbs (mslab 0.75x ≈ half of four-target: 1.55 - 2.15 deg)
    for (const id of ['al-switchtrack', 'air-orb-track', 'omni-track', 'drop-track', 'al-motionshot']) {
      const deg = angDegOf(id);
      expect(deg, `${id} tracking/motion orb out of L range: ${deg.toFixed(2)}°`).toBeGreaterThanOrEqual(1.55);
      expect(deg, `${id} tracking/motion orb out of L range: ${deg.toFixed(2)}°`).toBeLessThanOrEqual(2.15);
    }

    // Tier M: Medium-small return/arc spheres (mslab 0.41x & AimLab Spidershot/Reflexshot/Popcorn: 1.10 - 1.50 deg)
    for (const id of ['al-reflexshot', 'al-spidershot', 'al-popcorn', 'center-return']) {
      const deg = angDegOf(id);
      expect(deg, `${id} out of M range: ${deg.toFixed(2)}°`).toBeGreaterThanOrEqual(1.1);
      expect(deg, `${id} out of M range: ${deg.toFixed(2)}°`).toBeLessThanOrEqual(1.5);
    }

    // Tier S: Standard 0.34x precision flicking & 6Shot (0.74 - 1.08 deg)
    for (const id of [
      'three-target',
      'single-chain',
      'reaction-single',
      'two-target',
      'six-target',
      'anchor-flick-micro',
      'micro-dynamic',
      'al-linetrace',
      'al-microflex',
    ]) {
      const deg = angDegOf(id);
      expect(deg, `${id} out of S range: ${deg.toFixed(2)}°`).toBeGreaterThanOrEqual(0.74);
      expect(deg, `${id} out of S range: ${deg.toFixed(2)}°`).toBeLessThanOrEqual(1.08);
    }

    // Tier XS: Extreme micro-precision (mslab 0.21x-0.30x & AimLab Microshot: < 0.74 deg)
    for (const id of [
      'al-microshot',
      'three-target-micro',
      'micro-horizontal-switch',
      'micro-track',
      'reaction-single-micro',
    ]) {
      const deg = angDegOf(id);
      expect(deg, `${id} micro drill too large: ${deg.toFixed(2)}°`).toBeLessThan(0.74);
      expect(deg, `${id} micro drill below floor: ${deg.toFixed(2)}°`).toBeGreaterThan(0.5);
    }

    // Ensure all AimLab classics exist
    const aimlabCount = BUILTIN_SCENARIOS.filter((s) => s.tags.includes('AimLab')).length;
    expect(aimlabCount).toBeGreaterThanOrEqual(12);

    // Ensure 20+ curated tiered playlists all point to valid scenarios
    expect(BUILTIN_PLAYLISTS.length).toBeGreaterThanOrEqual(22);
    for (const pl of BUILTIN_PLAYLISTS) {
      for (const item of pl.items) {
        expect(ids.has(item.scenarioId), `broken playlist ${pl.id} -> ${item.scenarioId}`).toBe(
          true,
        );
      }
    }
  });
});

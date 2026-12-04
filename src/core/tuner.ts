import type {
  EngineRunOverrides,
  RunTelemetry,
  TunerMode,
  TunerRoundRecord,
  TunerSessionState,
} from './types';

const MODE_DRILLS: Record<TunerMode, string[]> = {
  basic: ['four-target', 'bot-tracking', 'single-chain', 'three-target', 'center-return'],
  sniper: ['quick-scope', 'sniper-hold', 'sniper-flick', 'sniper-micro', 'five-window-sniper'],
  micro: ['three-target-micro', 'six-target', 'micro-track', 'headshot-line', 'al-microshot'],
};

const INITIAL_SPREAD: Record<TunerMode, number> = {
  basic: 0.42, // +/- 42% initial bracket (PSA-style wide sweep)
  sniper: 0.35, // +/- 35% sniper scope multiplier sweep
  micro: 0.14, // +/- 14% fine adjustment sweep
};

const DECAY_RATE: Record<TunerMode, number> = {
  basic: 0.72,
  sniper: 0.72,
  micro: 0.74,
};

function clampValue(mode: TunerMode, val: number): number {
  if (mode === 'sniper') {
    return Math.round(Math.max(0.25, Math.min(2.5, val)) * 1000) / 1000;
  }
  return Math.round(Math.max(0.02, Math.min(15, val)) * 1000) / 1000;
}

function makeRoundPair(
  mode: TunerMode,
  center: number,
  stepFactor: number,
  swapSeed: number,
): { sensA: number; sensB: number; low: number; high: number; swapped: boolean } {
  const low = clampValue(mode, center * (1 - stepFactor));
  const high = clampValue(mode, center * (1 + stepFactor));
  const swapped = swapSeed >= 0.5;
  return {
    sensA: swapped ? high : low,
    sensB: swapped ? low : high,
    low,
    high,
    swapped,
  };
}

export function createTunerSession(options: {
  mode: TunerMode;
  baseSens: number;
  totalRounds: number;
  trialDurationSec?: number;
  rng?: () => number;
}): TunerSessionState {
  const rng = options.rng ?? Math.random;
  const totalRounds = Math.max(3, Math.min(35, Math.round(options.totalRounds)));
  const stepFactor = INITIAL_SPREAD[options.mode];
  const baseSens = clampValue(options.mode, options.baseSens);
  const pair = makeRoundPair(options.mode, baseSens, stepFactor, rng());
  const drills = MODE_DRILLS[options.mode];

  return {
    mode: options.mode,
    totalRounds,
    currentRound: 1,
    stage: 'trial_a',
    baseSens,
    currentCenter: baseSens,
    stepFactor,
    sensA: pair.sensA,
    sensB: pair.sensB,
    swappedDisplay: pair.swapped,
    scenarioId: drills[0],
    trialDurationSec: options.trialDurationSec ?? (options.mode === 'basic' ? 18 : 16),
    runA: null,
    runB: null,
    history: [],
    recommendedValue: baseSens,
  };
}

/**
 * Returns the exact engine run overrides for a blind-test trial.
 * Ensures sniper tuning ALWAYS locks a sniper rifle & scope across every round,
 * and disables global freeplayMode so timed trials always complete reliably.
 */
export function getTunerTrialOverrides(
  session: TunerSessionState,
  which: 'A' | 'B',
): EngineRunOverrides {
  const val = which === 'A' ? session.sensA : session.sensB;
  if (session.mode === 'sniper') {
    return {
      baseSens: null,
      sniperMult: val,
      forcedWeapon: 'operator',
      requireScope: true,
      disableFreeplay: true,
    };
  }
  return {
    baseSens: val,
    sniperMult: null,
    forcedWeapon: null,
    requireScope: false,
    disableFreeplay: true,
  };
}

export function recordTunerTrial(session: TunerSessionState, run: RunTelemetry): TunerSessionState {
  // Guard against stray runs from unrelated scenarios overwriting blind trials
  if (run.scenarioId !== session.scenarioId) {
    return session;
  }
  if (session.stage === 'trial_a') {
    return {
      ...session,
      runA: run,
      stage: 'trial_b',
    };
  }
  if (session.stage === 'trial_b') {
    return {
      ...session,
      runB: run,
      stage: 'choose',
    };
  }
  return session;
}

/**
 * Updates the adaptive PSA bracket given the user's blind choice ('A' or 'B').
 * Pulls the bracket center smoothly toward the chosen side and decays step size.
 */
export function submitTunerChoice(
  session: TunerSessionState,
  chosen: 'A' | 'B',
  rng: () => number = Math.random,
): TunerSessionState {
  if (session.stage !== 'choose' || !session.runA || !session.runB) return session;

  const pickedValue = chosen === 'A' ? session.sensA : session.sensB;
  const lowBound = Math.min(session.sensA, session.sensB);
  const highBound = Math.max(session.sensA, session.sensB);

  // Move center 55% of the way toward the chosen candidate (classic PSA midpoint damping)
  const nextCenter = clampValue(session.mode, session.currentCenter * 0.45 + pickedValue * 0.55);

  const record: TunerRoundRecord = {
    round: session.currentRound,
    scenarioId: session.scenarioId,
    sensA: session.sensA,
    sensB: session.sensB,
    runA: session.runA,
    runB: session.runB,
    chosen,
    centerAfter: nextCenter,
    lowBound,
    highBound,
  };

  const history = [...session.history, record];

  if (session.currentRound >= session.totalRounds) {
    // Final estimate: average of last 2 centers weighted with final choice for stability
    const tail = history.slice(-2);
    const avgTail = tail.reduce((acc, h) => acc + h.centerAfter, 0) / tail.length;
    const recommendedValue = clampValue(session.mode, avgTail * 0.4 + nextCenter * 0.6);
    return {
      ...session,
      currentCenter: nextCenter,
      history,
      stage: 'done',
      recommendedValue,
    };
  }

  const nextRound = session.currentRound + 1;
  const nextStep = Math.max(0.025, session.stepFactor * DECAY_RATE[session.mode]);
  const pair = makeRoundPair(session.mode, nextCenter, nextStep, rng());
  const drills = MODE_DRILLS[session.mode];

  return {
    ...session,
    currentRound: nextRound,
    stage: 'trial_a',
    currentCenter: nextCenter,
    stepFactor: nextStep,
    sensA: pair.sensA,
    sensB: pair.sensB,
    swappedDisplay: pair.swapped,
    scenarioId: drills[(nextRound - 1) % drills.length],
    runA: null,
    runB: null,
    history,
    recommendedValue: nextCenter,
  };
}

/**
 * Computes an objective telemetry winner between trial A and B (shown AFTER the user submits or optional reveal).
 */
export function computeObjectiveTunerWinner(runA: RunTelemetry, runB: RunTelemetry): {
  winner: 'A' | 'B' | 'tie';
  scoreA: number;
  scoreB: number;
} {
  const metric = (r: RunTelemetry) => {
    if (r.scoringMode === 'tracking') {
      return r.trackingPct * 1.2 - Math.abs(r.overshootRate - r.undershootRate) * 20;
    }
    return r.score * 0.04 + r.accuracyPct * 0.6 + r.pathEfficiency * 30 - Math.abs(r.overshootRate - r.undershootRate) * 25;
  };
  const scoreA = metric(runA);
  const scoreB = metric(runB);
  if (Math.abs(scoreA - scoreB) < 1.5) return { winner: 'tie', scoreA, scoreB };
  return { winner: scoreA > scoreB ? 'A' : 'B', scoreA, scoreB };
}

import type { RunTelemetry, ScoringMode, SensitivityDiagnosis } from './types';

/**
 * Generates a sensitivity diagnosis from objective trajectory & hit metrics.
 */
export function diagnoseSensitivity(params: {
  currentSens: number;
  scoringMode: ScoringMode;
  shots: number;
  hits: number;
  accuracyPct: number;
  trackingPct: number;
  overshootRate: number;
  undershootRate: number;
  pathEfficiency: number;
  durationSec: number;
  pathSampleCount?: number;
  trackingSampleSec?: number;
}): SensitivityDiagnosis {
  const {
    currentSens,
    scoringMode,
    shots,
    accuracyPct,
    trackingPct,
    overshootRate,
    undershootRate,
    pathEfficiency,
    durationSec,
    pathSampleCount,
    trackingSampleSec,
  } = params;

  const isTracking = scoringMode === 'tracking';
  const hasTrackingDirectionEvidence =
    trackingSampleSec !== undefined
      ? trackingSampleSec >= 2.0 || (trackingPct >= 15 && durationSec >= 5)
      : trackingPct > 0 || overshootRate > 0 || undershootRate > 0;
  if (
    (!isTracking && shots < 6) ||
    (isTracking && (durationSec < 5 || !hasTrackingDirectionEvidence))
  ) {
    return {
      verdict: 'insufficient_data',
      headline: '样本偏少，暂不调整',
      detail: isTracking
        ? '本轮未采集到足够的有效跟枪追踪样本，请保持准星主动跟随目标至少 15 秒后再参考建议。'
        : '本轮有效样本不足，建议完成至少 15–30 秒完整训练后再参考灵敏度建议。',
      suggestedMultiplier: 1,
      suggestedSens: currentSens,
      confidence: 0.15,
    };
  }

  const bias = overshootRate - undershootRate; // positive -> overshooting (too fast), negative -> undershooting (too slow)
  const hasPathEvidence = pathSampleCount === undefined || pathSampleCount > 0;
  const efficiencyPenalty = hasPathEvidence ? Math.max(0, 0.86 - pathEfficiency) : 0;

  if (isTracking) {
    if (overshootRate > 0.56 && trackingPct < 68) {
      const mult = clamp(1 - (0.04 + (overshootRate - 0.56) * 0.18), 0.86, 0.96);
      return {
        verdict: 'too_fast',
        headline: '跟枪略抖 / 偏快',
        detail: `目标两侧反复越线（过冲率 ${(overshootRate * 100).toFixed(0)}%），建议微降 ${((1 - mult) * 100).toFixed(1)}% 提升平滑稳定度。`,
        suggestedMultiplier: mult,
        suggestedSens: roundSens(currentSens * mult),
        confidence: clamp(0.45 + (overshootRate - 0.5), 0.4, 0.85),
      };
    }
    if (undershootRate > 0.56 && trackingPct < 68) {
      const mult = clamp(1 + (0.04 + (undershootRate - 0.56) * 0.18), 1.04, 1.15);
      return {
        verdict: 'too_slow',
        headline: '变向滞后 / 偏慢',
        detail: `跟枪持续落后于目标身位（欠冲率 ${(undershootRate * 100).toFixed(0)}%），建议上调 ${((mult - 1) * 100).toFixed(1)}% 加快变向追赶。`,
        suggestedMultiplier: mult,
        suggestedSens: roundSens(currentSens * mult),
        confidence: clamp(0.45 + (undershootRate - 0.5), 0.4, 0.85),
      };
    }
    if (trackingPct < 8) {
      return {
        verdict: 'insufficient_data',
        headline: '有效贴靶偏低，暂不调整',
        detail: `本轮贴靶率仅 ${trackingPct.toFixed(1)}%，过冲与欠冲方向样本参考度有限，建议先熟悉目标横移节奏再重测。`,
        suggestedMultiplier: 1,
        suggestedSens: roundSens(currentSens),
        confidence: 0.2,
      };
    }
    return {
      verdict: 'optimal',
      headline: '跟枪控制均衡',
      detail: `有效贴靶率 ${trackingPct.toFixed(1)}%，过冲与欠冲基本对称，当前灵敏度适合持续保持。`,
      suggestedMultiplier: 1,
      suggestedSens: roundSens(currentSens),
      confidence: clamp(0.55 + trackingPct / 250, 0.55, 0.92),
    };
  }

  // Clicking / Reaction / Switching / Duel / Schulte
  if (bias > 0.16 || (overshootRate > 0.55 && accuracyPct < 82)) {
    const rawDrop = 0.03 + Math.max(0, bias - 0.12) * 0.22 + efficiencyPenalty * 0.12;
    const mult = clamp(1 - rawDrop, 0.85, 0.97);
    return {
      verdict: 'too_fast',
      headline: '偏快 · 过冲较多',
      detail: `过冲率 ${(overshootRate * 100).toFixed(0)}% 明显高于欠冲率 ${(undershootRate * 100).toFixed(0)}%，拉枪末端容易拉过头。建议尝试下调 ${((1 - mult) * 100).toFixed(1)}%。`,
      suggestedMultiplier: mult,
      suggestedSens: roundSens(currentSens * mult),
      confidence: clamp(0.4 + Math.min(shots, 40) / 100 + Math.abs(bias) * 0.4, 0.4, 0.9),
    };
  }

  if (bias < -0.16 || (undershootRate > 0.55 && accuracyPct < 82)) {
    const rawBoost = 0.03 + Math.max(0, -bias - 0.12) * 0.22;
    const mult = clamp(1 + rawBoost, 1.03, 1.16);
    return {
      verdict: 'too_slow',
      headline: '偏慢 · 欠冲较多',
      detail: `欠冲率 ${(undershootRate * 100).toFixed(0)}% 高于过冲率 ${(overshootRate * 100).toFixed(0)}%，首发定位常停在目标内侧。建议尝试上调 ${((mult - 1) * 100).toFixed(1)}%。`,
      suggestedMultiplier: mult,
      suggestedSens: roundSens(currentSens * mult),
      confidence: clamp(0.4 + Math.min(shots, 40) / 100 + Math.abs(bias) * 0.4, 0.4, 0.9),
    };
  }

  return {
    verdict: 'optimal',
    headline: '灵敏度落点均衡',
    detail: `命中率 ${accuracyPct.toFixed(1)}%，路径效率 ${(pathEfficiency * 100).toFixed(0)}%，过冲 (${(overshootRate * 100).toFixed(0)}%) 与欠冲 (${(undershootRate * 100).toFixed(0)}%) 分布健康。`,
    suggestedMultiplier: 1,
    suggestedSens: roundSens(currentSens),
    confidence: clamp(0.55 + Math.min(shots, 40) / 110, 0.55, 0.94),
  };
}

/**
 * Aggregates the 5-item comprehensive assessment into a single overall rating and sensitivity recommendation.
 */
export function summarizeComprehensiveRuns(runs: RunTelemetry[], baseSens: number): {
  overallScore: number;
  clickingRating: number;
  trackingRating: number;
  microRating: number;
  reactionRating: number;
  avgAccuracy: number;
  avgReactionMs: number;
  avgOvershoot: number;
  avgUndershoot: number;
  avgEfficiency: number;
  diagnosis: SensitivityDiagnosis;
} {
  if (runs.length === 0) {
    return {
      overallScore: 0,
      clickingRating: 0,
      trackingRating: 0,
      microRating: 0,
      reactionRating: 0,
      avgAccuracy: 0,
      avgReactionMs: 0,
      avgOvershoot: 0,
      avgUndershoot: 0,
      avgEfficiency: 0,
      diagnosis: {
        verdict: 'insufficient_data',
        headline: '尚未完成测试',
        detail: '完成全部 5 项综合测试后生成报告。',
        suggestedMultiplier: 1,
        suggestedSens: baseSens,
        confidence: 0,
      },
    };
  }

  const byId = new Map(runs.map((r) => [r.scenarioId, r]));
  const four = byId.get('four-target');
  const track = byId.get('bot-tracking');
  const three = byId.get('three-target');
  const single = byId.get('single-chain');
  const react = byId.get('reaction-single');

  const clickingRating = clamp(Math.round(((four?.score ?? 0) / 3600) * 60 + (four?.accuracyPct ?? 0) * 0.4), 0, 100);
  const trackingRating = clamp(Math.round((track?.trackingPct ?? 0) * 1.15), 0, 100);
  const microSource = [three, single].filter((x): x is RunTelemetry => Boolean(x));
  const microRating = microSource.length
    ? clamp(
        Math.round(
          microSource.reduce((acc, r) => acc + (r.accuracyPct * 0.5 + (r.pathEfficiency * 100) * 0.5), 0) /
            microSource.length,
        ),
        0,
        100,
      )
    : 0;
  const reactMs = react?.avgReactionMs || 550;
  const reactionRating = react
    ? clamp(Math.round(((780 - clamp(reactMs, 180, 780)) / 600) * 75 + react.accuracyPct * 0.25), 0, 100)
    : 0;

  const overallScore = Math.round(
    clickingRating * 0.28 + trackingRating * 0.24 + microRating * 0.26 + reactionRating * 0.22,
  );

  const avgAccuracy = mean(runs.filter((r) => r.scoringMode !== 'tracking').map((r) => r.accuracyPct));
  const avgReactionMs = mean(runs.filter((r) => r.avgReactionMs > 0).map((r) => r.avgReactionMs));
  const avgOvershoot = mean(runs.map((r) => r.overshootRate));
  const avgUndershoot = mean(runs.map((r) => r.undershootRate));
  const avgEfficiency = mean(runs.map((r) => r.pathEfficiency));

  // Weighted geometric blend of per-run suggested multipliers
  let weightSum = 0;
  let logMultSum = 0;
  for (const r of runs) {
    const w = Math.max(0.2, r.diagnosis.confidence);
    weightSum += w;
    logMultSum += w * Math.log(r.diagnosis.suggestedMultiplier);
  }
  const combinedMult = clamp(Math.exp(logMultSum / Math.max(1e-6, weightSum)), 0.84, 1.18);
  const deltaPct = Math.abs(1 - combinedMult) * 100;

  let verdict: SensitivityDiagnosis['verdict'] = 'optimal';
  let headline = '当前灵敏度综合匹配度优秀';
  let detail = `五项测试综合评分 ${overallScore}，平均过冲 ${(avgOvershoot * 100).toFixed(0)}%、欠冲 ${(avgUndershoot * 100).toFixed(0)}%。建议维持当前灵敏度继续巩固肌肉记忆。`;

  if (combinedMult < 0.975) {
    verdict = 'too_fast';
    headline = `综合偏快 · 建议下调 ${deltaPct.toFixed(1)}%`;
    detail = `五项测试整体呈现过冲倾向（均值 ${(avgOvershoot * 100).toFixed(0)}% vs 欠冲 ${(avgUndershoot * 100).toFixed(0)}%），微调与跟枪末端略不稳定，下调后可显著提升首枪确认率。`;
  } else if (combinedMult > 1.025) {
    verdict = 'too_slow';
    headline = `综合偏慢 · 建议上调 ${deltaPct.toFixed(1)}%`;
    detail = `五项测试整体呈现欠冲倾向（均值 ${(avgUndershoot * 100).toFixed(0)}% vs 过冲 ${(avgOvershoot * 100).toFixed(0)}%），大角度拉枪与跟枪变向略滞后，小幅上调更跟手。`;
  }

  return {
    overallScore,
    clickingRating,
    trackingRating,
    microRating,
    reactionRating,
    avgAccuracy,
    avgReactionMs,
    avgOvershoot,
    avgUndershoot,
    avgEfficiency,
    diagnosis: {
      verdict,
      headline,
      detail,
      suggestedMultiplier: combinedMult,
      suggestedSens: roundSens(baseSens * combinedMult),
      confidence: clamp(0.6 + runs.length * 0.07, 0.5, 0.96),
    },
  };
}

/**
 * Exports training runs as UTF-8 CSV with BOM for clean Excel/Numbers opening.
 */
export function exportRunsToCsv(runs: RunTelemetry[]): string {
  const headers = [
    'timestamp',
    'scenario_id',
    'scenario_name',
    'game',
    'sensitivity',
    'dpi',
    'edpi',
    'cm_per_360',
    'duration_sec',
    'score',
    'hits',
    'shots',
    'kills',
    'headshots',
    'accuracy_pct',
    'headshot_pct',
    'tracking_pct',
    'avg_reaction_ms',
    'overshoot_pct',
    'undershoot_pct',
    'path_efficiency_pct',
    'counter_strafe_pct',
    'flashes_dodged',
    'flashes_total',
    'peripheral',
  ];
  const rows = runs.map((r) => [
    new Date(r.timestamp).toISOString(),
    r.scenarioId,
    quoteCsv(r.scenarioName),
    r.gameId,
    r.sensitivity.toFixed(4),
    r.dpi,
    r.edpi.toFixed(1),
    r.cm360.toFixed(2),
    r.durationSec.toFixed(1),
    Math.round(r.score),
    r.hits,
    r.shots,
    r.kills,
    r.headshots,
    r.accuracyPct.toFixed(2),
    r.headshotPct.toFixed(2),
    r.trackingPct.toFixed(2),
    r.avgReactionMs.toFixed(1),
    (r.overshootRate * 100).toFixed(1),
    (r.undershootRate * 100).toFixed(1),
    (r.pathEfficiency * 100).toFixed(1),
    (r.counterStrafeRate * 100).toFixed(1),
    r.flashesDodged,
    r.flashesTotal,
    quoteCsv(r.peripheralTag ?? ''),
  ]);
  return '\uFEFF' + [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
}

function quoteCsv(v: string): string {
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundSens(v: number): number {
  return Math.round(Math.max(0.01, v) * 1000) / 1000;
}

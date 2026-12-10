import type { PreaimRouteId } from './preaimTypes';
import type {
  AppLanguage,
  PlaylistItem,
  RunTelemetry,
  ScenarioConfig,
  TrainingPlaylist,
} from './types';

export type WeaknessSignalId =
  | 'counter_strafe'
  | 'headline_sag'
  | 'flick_overshoot'
  | 'tracking_lag'
  | 'reaction_hold'
  | 'preaim_exposure';

export interface WeaknessSignal {
  id: string;
  severity: number;
  badgeZh: string;
  badgeEn: string;
  detailZh: string;
  detailEn: string;
}

export interface WeaknessPrescriptionResult {
  playlist: TrainingPlaylist;
  signals: Array<{
    id: string;
    severity: number;
    badgeZh: string;
    badgeEn: string;
    detailZh: string;
    detailEn: string;
  }>;
  sampleRunCount: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

interface PrescribedCandidate {
  signalId: WeaknessSignalId;
  severity: number;
  item: PlaylistItem;
}

/**
 * Inspects up to the 20 most recent runs in local telemetry history, detects up to 6 concrete
 * mechanical weakness signals, and synthesizes a personalized ~5-minute TrainingPlaylist.
 * Falls back gracefully when history is empty or all metrics are healthy, and validates every
 * prescribed scenario ID against the active `scenarios` catalog.
 */
export function buildWeaknessPrescription(
  history: readonly RunTelemetry[],
  scenarios: readonly ScenarioConfig[],
  lang: AppLanguage = 'zh-CN',
): WeaknessPrescriptionResult {
  const isEn = lang === 'en-US';
  const scenMap = new Map(scenarios.map((s) => [s.id, s]));

  const resolveScenarioId = (...candidates: string[]): string | null => {
    for (const id of candidates) {
      if (scenMap.has(id)) return id;
    }
    if (scenarios.length > 0) return scenarios[0].id;
    return candidates[0] ?? null;
  };

  // Sort copy by timestamp descending (preserving relative order on ties) and cap at 20 runs
  const recentRuns = [...history]
    .map((run, idx) => ({ run, idx }))
    .sort((a, b) => b.run.timestamp - a.run.timestamp || a.idx - b.idx)
    .slice(0, 20)
    .map((entry) => entry.run);

  const sampleRunCount = recentRuns.length;

  // Cold-start fallback when history is empty
  if (sampleRunCount === 0) {
    const diagItems: PlaylistItem[] = [];
    const sFlick = resolveScenarioId('four-target', 'al-gridshot');
    const sTrack = resolveScenarioId('bot-tracking', 'reactive-track');
    const sStrafe = resolveScenarioId('wide-swing-strafe', 'adad-duel', 'four-target');
    const sPreaim = resolveScenarioId('preaim-peek', 'angle-hold', 'headshot-line');

    if (sFlick) {
      diagItems.push({
        scenarioId: sFlick,
        durationSec: 60,
        reps: 1,
        noteZh: '采集大拉与微调路径效率基线',
        noteEn: 'Establish flick speed & path efficiency baseline',
      });
    }
    if (sTrack) {
      diagItems.push({
        scenarioId: sTrack,
        durationSec: 60,
        reps: 1,
        noteZh: '采集跟枪平滑度与变向欠冲/过冲率',
        noteEn: 'Measure tracking smoothness & reversal lag',
      });
    }
    if (sStrafe) {
      diagItems.push({
        scenarioId: sStrafe,
        durationSec: 60,
        reps: 1,
        noteZh: '检测移动开火急停合格率与未急停飞弹',
        noteEn: 'Diagnose WASD counter-strafe discipline',
      });
    }
    if (sPreaim) {
      diagItems.push({
        scenarioId: sPreaim,
        durationSec: 120,
        reps: 1,
        ...(sPreaim === 'preaim-peek'
          ? {
              preaimRouteId: 'ascent-a-main' as PreaimRouteId,
              preaimSpawnMode: 'random' as const,
              preaimThreatLevel: 'normal' as const,
              goalReps: 1,
            }
          : {}),
        noteZh: '采集实战随机布防预瞄偏角与搜点暴露度',
        noteEn: 'Measure random-hold pre-aim offset & over-peek exposure',
      });
    }

    return {
      playlist: {
        id: 'pl-rx-diagnostic-warmup',
        name: isEn ? 'Daily Ranked Diagnostic Warmup' : '今日排位诊断热身',
        subtitle: isEn
          ? `${diagItems.length} Drills · 5-Min Baseline Scan`
          : `${diagItems.length} 项基线采集 · 5 分钟排位前热身`,
        description: isEn
          ? 'No recent telemetry found yet. Complete this balanced 4-drill circuit (flicking, tracking, counter-strafe, and tactical pre-aim) to unlock personalized weakness prescriptions.'
          : '当前暂无本地训练遥测样本。完成这套覆盖定位、跟枪、急停与实战随机预瞄的 4 项基线热身，即可自动生成专属弱点处方。',
        tier: 'specialty',
        rankHint: isEn ? 'Diagnostic Warmup' : '排位诊断热身',
        illustration: 'comprehensive',
        builtIn: false,
        items: diagItems,
      },
      signals: [],
      sampleRunCount: 0,
    };
  }

  const signals: WeaknessSignal[] = [];
  const candidates: PrescribedCandidate[] = [];

  // 1. counter_strafe: counterStrafeRate > 0 && counterStrafeRate < 0.84 on move/strafe runs
  const moveRuns = recentRuns.filter((r) => {
    if (!(r.counterStrafeRate > 0)) return false;
    const sc = scenMap.get(r.scenarioId);
    const isMoveScenario = Boolean(
      sc?.requireCounterStrafe ||
        sc?.allowPlayerMove ||
        r.scenarioId.includes('strafe') ||
        r.scenarioId.includes('duel') ||
        r.scenarioId.includes('peek') ||
        r.scenarioId === 'swing-shoot',
    );
    return isMoveScenario || r.counterStrafeRate < 0.999;
  });
  if (moveRuns.length > 0) {
    const meanStrafe =
      moveRuns.reduce((sum, r) => sum + r.counterStrafeRate, 0) / moveRuns.length;
    const lowStrafeRuns = moveRuns.filter((r) => r.counterStrafeRate > 0 && r.counterStrafeRate < 0.84);
    const effectiveStrafe =
      meanStrafe < 0.84
        ? meanStrafe
        : lowStrafeRuns.length >= 2
          ? lowStrafeRuns.reduce((s, r) => s + r.counterStrafeRate, 0) / lowStrafeRuns.length
          : meanStrafe;

    if (effectiveStrafe > 0 && effectiveStrafe < 0.84) {
      const severity = clamp((0.84 - effectiveStrafe) / 0.34, 0.18, 1);
      const pctText = `${Math.round(effectiveStrafe * 100)}%`;
      signals.push({
        id: 'counter_strafe',
        severity,
        badgeZh: `急停不稳 (${pctText})`,
        badgeEn: `Unsettled Strafe (${pctText})`,
        detailZh: `移动对局平均急停合格率 ${pctText}（目标 ≥84%），存在跑打提前开火飞弹。`,
        detailEn: `Counter-strafe clean rate is ${pctText} (target >= 84%), causing movement spread flyers.`,
      });

      const d1 = resolveScenarioId('wide-swing-strafe', 'adad-duel');
      const d2 = resolveScenarioId('val-audio-hold', 'jiggle-peek-duel', 'angle-hold');
      if (d1) {
        candidates.push({
          signalId: 'counter_strafe',
          severity,
          item: {
            scenarioId: d1,
            durationSec: 60,
            reps: 1,
            noteZh: '强制速度归零瞬间开火，消除跑打早开火',
            noteEn: 'Drill zero-velocity counter-strafe shot timing',
          },
        });
      }
      if (d2) {
        candidates.push({
          signalId: 'counter_strafe',
          severity: severity * 0.94,
          item: {
            scenarioId: d2,
            durationSec: 60,
            reps: 1,
            noteZh: '掩体探头小身位急停与架枪宽度衔接',
            noteEn: 'Tight cover-edge jiggle stop & peek width control',
          },
        });
      }
    }
  }

  // 2. headline_sag: missOffsets mean dyDeg < -0.18 OR headshotPct < 55 on bot drills
  let offsetCount = 0;
  let dySum = 0;
  for (const r of recentRuns) {
    if (!Array.isArray(r.missOffsets)) continue;
    for (const o of r.missOffsets) {
      if (Number.isFinite(o.dyDeg)) {
        dySum += o.dyDeg;
        offsetCount += 1;
      }
    }
  }
  const meanDyDeg = offsetCount > 0 ? dySum / offsetCount : 0;
  const hasDySag = offsetCount >= 3 && meanDyDeg < -0.18;
  const singleOffsetSag = offsetCount > 0 && offsetCount < 3 && meanDyDeg < -0.18;

  const botClickRuns = recentRuns.filter((r) => {
    if (r.scoringMode === 'tracking' || r.scoringMode === 'schulte') return false;
    const sc = scenMap.get(r.scenarioId);
    const isBot = sc ? sc.targetShape === 'bot' : r.headshots > 0 || r.headshotPct > 0;
    return isBot && (r.hits > 0 || r.shots > 0 || r.headshotPct > 0);
  });
  const meanBotHsPct =
    botClickRuns.length > 0
      ? botClickRuns.reduce((s, r) => s + r.headshotPct, 0) / botClickRuns.length
      : 100;
  const hasLowHs = botClickRuns.length > 0 && meanBotHsPct < 55;

  if (hasDySag || singleOffsetSag || hasLowHs) {
    const sagSev = hasDySag || singleOffsetSag ? clamp((Math.abs(meanDyDeg) - 0.18) / 0.65, 0.2, 1) : 0;
    const hsSev = hasLowHs ? clamp((55 - meanBotHsPct) / 35, 0.2, 1) : 0;
    const severity = Math.max(sagSev, hsSev);
    const metricZh =
      hasDySag || singleOffsetSag
        ? `Y 轴均值 ${meanDyDeg.toFixed(2)}°`
        : `爆头率 ${Math.round(meanBotHsPct)}%`;
    const metricEn =
      hasDySag || singleOffsetSag
        ? `Mean Y ${meanDyDeg.toFixed(2)}°`
        : `HS ${Math.round(meanBotHsPct)}%`;

    signals.push({
      id: 'headline_sag',
      severity,
      badgeZh: `头线偏低 (${metricZh})`,
      badgeEn: `Head-Line Sag (${metricEn})`,
      detailZh: `弹着点存在明显下沉扫胸颈倾向（${metricZh}），需通过矮墙头皮位与斜坡高低差抬高准星基准线。`,
      detailEn: `Shots sag below head level (${metricEn}); elevate natural horizon discipline with head-glitch & slope drills.`,
    });

    const d1 = resolveScenarioId('head-glitch-tap', 'headshot-line');
    const d2 = resolveScenarioId('slope-flick', 'moving-headshot');
    if (d1) {
      candidates.push({
        signalId: 'headline_sag',
        severity,
        item: {
          scenarioId: d1,
          durationSec: 60,
          reps: 1,
          noteZh: '矮墙遮挡胸腹，强迫只打暴露头皮位',
          noteEn: 'Half-wall conceals torso to enforce pure head-line taps',
        },
      });
    }
    if (d2) {
      candidates.push({
        signalId: 'headline_sag',
        severity: severity * 0.93,
        item: {
          scenarioId: d2,
          durationSec: 60,
          reps: 1,
          noteZh: '修正高低差斜坡 Y 轴抬枪幅度',
          noteEn: 'Calibrate vertical Y-axis elevation across sloped ramps',
        },
      });
    }
  }

  // 3. flick_overshoot: overshootRate > 0.48
  const directionalRuns = recentRuns.filter((r) => r.overshootRate > 0 || r.undershootRate > 0);
  const meanOvershoot =
    directionalRuns.length > 0
      ? directionalRuns.reduce((s, r) => s + r.overshootRate, 0) / directionalRuns.length
      : 0;
  if (meanOvershoot > 0.48) {
    const severity = clamp((meanOvershoot - 0.48) / 0.28, 0.2, 1);
    const pct = Math.round(meanOvershoot * 100);
    signals.push({
      id: 'flick_overshoot',
      severity,
      badgeZh: `甩枪过冲 (${pct}%)`,
      badgeEn: `Flick Overshoot (${pct}%)`,
      detailZh: `平均过冲率达 ${pct}%（阈值 48%），拉枪末端制动不足，容易越过目标边缘空枪。`,
      detailEn: `Mean overshoot rate is ${pct}% (> 48%), indicating late braking past target edges.`,
    });

    const d1 = resolveScenarioId('six-target', 'three-target');
    const d2 = resolveScenarioId('three-target-micro', 'al-microshot');
    if (d1) {
      candidates.push({
        signalId: 'flick_overshoot',
        severity,
        item: {
          scenarioId: d1,
          durationSec: 60,
          reps: 1,
          noteZh: '远距小球强迫拉枪末端减速确认后再点击',
          noteEn: 'Small 6-sphere targets force clean deceleration before click',
        },
      });
    }
    if (d2) {
      candidates.push({
        signalId: 'flick_overshoot',
        severity: severity * 0.93,
        item: {
          scenarioId: d2,
          durationSec: 60,
          reps: 1,
          noteZh: '紧凑微球簇打磨指尖 1°–2° 急停制动',
          noteEn: 'Tight micro cluster refines 1°-2° wrist stopping control',
        },
      });
    }
  }

  // 4. tracking_lag: undershootRate > 0.48 OR trackingPct < 52 on tracking drills
  const meanUndershoot =
    directionalRuns.length > 0
      ? directionalRuns.reduce((s, r) => s + r.undershootRate, 0) / directionalRuns.length
      : 0;
  const trackRuns = recentRuns.filter(
    (r) => r.scoringMode === 'tracking' || scenMap.get(r.scenarioId)?.scoringMode === 'tracking',
  );
  const meanTrackPct =
    trackRuns.length > 0
      ? trackRuns.reduce((s, r) => s + r.trackingPct, 0) / trackRuns.length
      : 100;
  const hasUndershoot = meanUndershoot > 0.48;
  const hasLowTracking = trackRuns.length > 0 && meanTrackPct < 52;

  if (hasUndershoot || hasLowTracking) {
    const underSev = hasUndershoot ? clamp((meanUndershoot - 0.48) / 0.28, 0.2, 1) : 0;
    const trackSev = hasLowTracking ? clamp((52 - meanTrackPct) / 32, 0.2, 1) : 0;
    const severity = Math.max(underSev, trackSev);
    const tagZh = hasLowTracking
      ? `贴靶 ${Math.round(meanTrackPct)}%`
      : `欠冲 ${Math.round(meanUndershoot * 100)}%`;
    const tagEn = hasLowTracking
      ? `Track ${Math.round(meanTrackPct)}%`
      : `Undershoot ${Math.round(meanUndershoot * 100)}%`;

    signals.push({
      id: 'tracking_lag',
      severity,
      badgeZh: `跟枪滞后 (${tagZh})`,
      badgeEn: `Tracking Lag (${tagEn})`,
      detailZh: `变向追赶滞后（${tagZh}），准星常拖在横移或突进目标身后。`,
      detailEn: `Crosshair trails behind moving/dashing targets (${tagEn}); train reactive reversals & dash tracking.`,
    });

    const d1 = resolveScenarioId('reactive-track', 'bot-tracking');
    const d2 = resolveScenarioId('val-entry-dash', 'bot-tracking', 'kinetic-track');
    if (d1) {
      candidates.push({
        signalId: 'tracking_lag',
        severity,
        item: {
          scenarioId: d1,
          durationSec: 60,
          reps: 1,
          noteZh: '高频 ADAD 急停变向跟枪，缩短视觉纠偏延迟',
          noteEn: 'High-frequency erratic ADAD reversals to cut reaction lag',
        },
      });
    }
    if (d2 && d2 !== d1) {
      candidates.push({
        signalId: 'tracking_lag',
        severity: severity * 0.93,
        item: {
          scenarioId: d2,
          durationSec: 60,
          reps: 1,
          noteZh: '高速位移突进与滑铲减速衔接锁定',
          noteEn: 'Track explosive entry bursts into post-dash micro-strafes',
        },
      });
    } else {
      const altTrack = resolveScenarioId('kinetic-track', 'omni-track');
      if (altTrack) {
        candidates.push({
          signalId: 'tracking_lag',
          severity: severity * 0.93,
          item: {
            scenarioId: altTrack,
            durationSec: 60,
            reps: 1,
            noteZh: '大跨度变速横拉持续平滑追靶',
            noteEn: 'Wide variable-speed tracking to eliminate undershoot drag',
          },
        });
      }
    }
  }

  // 5. reaction_hold: avgReactionMs > 340
  const reactRuns = recentRuns.filter((r) => r.avgReactionMs > 0);
  const meanReactionMs =
    reactRuns.length > 0
      ? reactRuns.reduce((s, r) => s + r.avgReactionMs, 0) / reactRuns.length
      : 0;
  if (meanReactionMs > 340) {
    const severity = clamp((meanReactionMs - 340) / 180, 0.2, 1);
    const msRounded = Math.round(meanReactionMs);
    signals.push({
      id: 'reaction_hold',
      severity,
      badgeZh: `架枪反应偏慢 (${msRounded}ms)`,
      badgeEn: `Slow Hold Reflex (${msRounded}ms)`,
      detailZh: `平均首发反应 ${msRounded}ms（目标 ≤340ms），建议结合背闪干扰强化拐角第一枪触发。`,
      detailEn: `Average reaction is ${msRounded}ms (target <= 340ms); sharpen trigger reflex with anti-flash corner holds.`,
    });

    const d1 = resolveScenarioId('angle-hold', 'iso-duel-defense');
    const d2 = resolveScenarioId('val-double-swing', 'reaction-single-micro', 'reaction-single');
    if (d1) {
      candidates.push({
        signalId: 'reaction_hold',
        severity,
        item: {
          scenarioId: d1,
          durationSec: 60,
          reps: 1,
          flashEnabledOverride: true,
          noteZh: '拐角随机探头 + 自动开启背闪抗干扰首发反应',
          noteEn: 'Corner peek reflex hold with Flash Dodge pressure enabled',
        },
      });
    }
    if (d2) {
      candidates.push({
        signalId: 'reaction_hold',
        severity: severity * 0.93,
        item: {
          scenarioId: d2,
          durationSec: 60,
          reps: 1,
          flashEnabledOverride: true,
          noteZh: '高压双拉/微球闪现极限视觉触发',
          noteEn: 'High-pressure double-swing / micro stimulus trigger drill',
        },
      });
    }
  }

  // 6. preaim_exposure: avgPreaimErrorDeg > 3.0 OR preaimCounterFired > 0
  const preaimRuns = recentRuns.filter(
    (r) =>
      r.avgPreaimErrorDeg > 0 ||
      (r.preaimCounterFired ?? 0) > 0 ||
      (r.preaimAngles && r.preaimAngles.length > 0),
  );
  const preaimMeasuredRuns = preaimRuns.filter((r) => r.avgPreaimErrorDeg > 0);
  const meanPreaimErr =
    preaimMeasuredRuns.length > 0
      ? preaimMeasuredRuns.reduce((s, r) => s + r.avgPreaimErrorDeg, 0) /
        preaimMeasuredRuns.length
      : 0;
  const totalCounterFired = preaimRuns.reduce((s, r) => s + (r.preaimCounterFired ?? 0), 0);

  if (meanPreaimErr > 3.0 || totalCounterFired > 0) {
    const errSev = meanPreaimErr > 3.0 ? clamp((meanPreaimErr - 3.0) / 3.5, 0.24, 1) : 0;
    const cfSev = totalCounterFired > 0 ? clamp(0.35 + totalCounterFired * 0.14, 0.35, 1) : 0;
    const severity = Math.max(errSev, cfSev);
    const lastRouteId: PreaimRouteId =
      preaimRuns.find((r) => r.preaimRouteId)?.preaimRouteId ?? 'ascent-a-main';
    const statZh =
      totalCounterFired > 0
        ? `被反杀 ${totalCounterFired} 次`
        : `误差 ${meanPreaimErr.toFixed(1)}°`;
    const statEn =
      totalCounterFired > 0
        ? `${totalCounterFired} counter-fires`
        : `${meanPreaimErr.toFixed(1)}° offset`;

    signals.push({
      id: 'preaim_exposure',
      severity,
      badgeZh: `预瞄暴露偏大 (${statZh})`,
      badgeEn: `Pre-Aim Exposure (${statEn})`,
      detailZh: `清点破掩体偏角或暴露窗口超标（${statZh}），开启实战随机布防 + 黄金反制压力收紧切角。`,
      detailEn: `Excessive pre-aim offset or peek exposure (${statEn}); slice tighter under Gold threat & random deployment.`,
    });

    const preaimId = resolveScenarioId('preaim-peek', 'angle-hold');
    if (preaimId) {
      candidates.push({
        signalId: 'preaim_exposure',
        severity: Math.min(1, severity + 0.04),
        item: {
          scenarioId: preaimId,
          durationSec: 120,
          reps: 1,
          ...(preaimId === 'preaim-peek'
            ? {
                preaimRouteId: lastRouteId,
                preaimSpawnMode: 'random' as const,
                preaimThreatLevel: 'normal' as const,
                goalReps: 1,
              }
            : {}),
          noteZh: '实战随机布防 + 黄金反制（480ms），严控单点窄切不漏双枪线',
          noteEn: 'Random Hold + Gold Threat (480ms) single-angle slicing discipline',
        },
      });
    }
  }

  signals.sort((a, b) => b.severity - a.severity);
  candidates.sort((a, b) => b.severity - a.severity);

  // Deduplicate prescribed items while keeping highest-severity signals first
  const seenKeys = new Set<string>();
  const selectedItems: PlaylistItem[] = [];
  for (const c of candidates) {
    const key = `${c.item.scenarioId}::${c.item.preaimRouteId ?? ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    selectedItems.push({ ...c.item });
    if (selectedItems.length >= 5) break;
  }

  // Pad with high-value tactical maintenance drills so every prescription is a complete ~5-min (4-5 drill) routine
  const maintenancePool: Array<{ ids: string[]; item: Omit<PlaylistItem, 'scenarioId'> }> = [
    {
      ids: ['wide-swing-strafe', 'adad-duel'],
      item: {
        durationSec: 60,
        reps: 1,
        noteZh: '巩固移动急停与首发爆头节奏',
        noteEn: 'Reinforce WASD counter-strafe first-bullet accuracy',
      },
    },
    {
      ids: ['six-target', 'three-target-micro'],
      item: {
        durationSec: 60,
        reps: 1,
        noteZh: '保持指尖微调精度与高命中率',
        noteEn: 'Maintain fine micro-adjustment precision',
      },
    },
    {
      ids: ['reactive-track', 'bot-tracking'],
      item: {
        durationSec: 60,
        reps: 1,
        noteZh: '保持横移跟枪平滑稳定度',
        noteEn: 'Keep horizontal tracking smooth and locked',
      },
    },
    {
      ids: ['preaim-peek', 'angle-hold'],
      item: {
        durationSec: 90,
        reps: 1,
        preaimRouteId: 'ascent-a-main',
        preaimSpawnMode: 'random',
        preaimThreatLevel: 'normal',
        goalReps: 1,
        noteZh: '实战随机布防清点综合检验',
        noteEn: 'Tactical random-hold angle clearing verification',
      },
    },
  ];

  for (const filler of maintenancePool) {
    if (selectedItems.length >= 4) break;
    const sid = resolveScenarioId(...filler.ids);
    if (!sid) continue;
    const isPreaim = sid === 'preaim-peek';
    const key = `${sid}::${isPreaim ? (filler.item.preaimRouteId ?? '') : ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    selectedItems.push({
      scenarioId: sid,
      durationSec: filler.item.durationSec,
      reps: filler.item.reps,
      ...(isPreaim
        ? {
            preaimRouteId: filler.item.preaimRouteId,
            preaimSpawnMode: filler.item.preaimSpawnMode,
            preaimThreatLevel: filler.item.preaimThreatLevel,
            goalReps: filler.item.goalReps,
          }
        : {}),
      noteZh: filler.item.noteZh,
      noteEn: filler.item.noteEn,
    });
  }

  // Calibrate total duration to ~300s (5 minutes)
  if (selectedItems.length > 0) {
    const hasPreaimGoal = selectedItems.some((it) => it.scenarioId === 'preaim-peek');
    if (selectedItems.length === 4 && !hasPreaimGoal) {
      for (const it of selectedItems) it.durationSec = 75;
    } else if (selectedItems.length === 5 && !hasPreaimGoal) {
      for (const it of selectedItems) it.durationSec = 60;
    }
  }

  if (signals.length === 0) {
    return {
      playlist: {
        id: 'pl-rx-peak-maintenance',
        name: isEn ? '5-Min Peak Form Prescription' : '5 分钟巅峰手感保持处方',
        subtitle: isEn
          ? `${selectedItems.length} Drills · ${sampleRunCount} Recent Runs Clean`
          : `${selectedItems.length} 项巩固 · 近 ${sampleRunCount} 局指标健康`,
        description: isEn
          ? `Analyzed your latest ${sampleRunCount} runs with zero major mechanical leaks detected. Run this 5-minute high-transfer circuit to lock in peak ranked readiness.`
          : `已扫描最近 ${sampleRunCount} 局遥测数据，六项核心指标均处于健康区间。推荐完成这套 5 分钟高转化热身巩固巅峰手感。`,
        tier: 'advanced',
        rankHint: isEn ? 'All Metrics Healthy' : '各项指标健康',
        illustration: 'warmup',
        builtIn: false,
        items: selectedItems,
      },
      signals: [],
      sampleRunCount,
    };
  }

  const topBadgesZh = signals
    .slice(0, 2)
    .map((s) => s.badgeZh.replace(/\s*\([^)]*\)/, ''))
    .join(' + ');
  const topBadgesEn = signals
    .slice(0, 2)
    .map((s) => s.badgeEn.replace(/\s*\([^)]*\)/, ''))
    .join(' + ');

  return {
    playlist: {
      id: 'pl-rx-smart-weakness',
      name: isEn
        ? `Rx: ${topBadgesEn}`
        : `智能弱点处方 · ${topBadgesZh}`,
      subtitle: isEn
        ? `${selectedItems.length} Targeted Drills · 5-Min Custom (${sampleRunCount} Runs)`
        : `${selectedItems.length} 项靶向特训 · 5 分钟定制（基于近 ${sampleRunCount} 局）`,
      description: isEn
        ? signals.map((s) => s.detailEn).join(' ')
        : signals.map((s) => s.detailZh).join(' '),
      tier: 'specialty',
      rankHint: isEn ? `${signals.length} Signals Detected` : `检出 ${signals.length} 项短板`,
      illustration: 'headshot',
      builtIn: false,
      items: selectedItems,
    },
    signals,
    sampleRunCount,
  };
}

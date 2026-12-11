import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Film,
  Flame,
  Info,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  Trophy,
  User,
  Zap,
} from 'lucide-react';
import { localizeScenarioName } from '../../core/catalogI18n';
import { GAME_PRESETS } from '../../core/defaults';
import { tr } from '../../core/i18n';
import { formatDurationClock } from '../../core/keyLabels';
import type { PreaimAngleTelemetry, PreaimRouteId } from '../../core/preaimTypes';
import { calcCmPer360, formatSens, getYawForGame } from '../../core/sensitivity';
import { FULL_TELEMETRY_RUN_LIMIT } from '../../core/storage';
import type {
  AppLanguage,
  MissOffset,
  RunTelemetry,
  ScenarioConfig,
  SensitivityDiagnosis,
} from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { CHART_STROKE, CHART_TEXT } from './chartInk';
import { ScenarioIcon } from '../common/ScenarioIcon';
import { ReplayViewer } from './ReplayViewer';

export interface RunResultModalProps {
  open: boolean;
  run: RunTelemetry | null;
  scenario: ScenarioConfig | null;
  previousBestScore: number | null;
  nextStepLabel?: string | null;
  canInspect3dScatter?: boolean;
  onClose: () => void;
  onRetry: () => void;
  onNextStep?: () => void;
  onInspect3dScatter?: () => void;
  onApplySuggestedSens: (sens: number) => void;
  onDrillWeakPreaimAngles?: (routeId: PreaimRouteId, angleIds: string[]) => void;
  lang?: AppLanguage;
}

const CJK_DETECT_RE = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

/** Keeps the yellow headshot dot outlined against both light and dark panels. */
const HEADSHOT_RING = 'var(--text-primary)';

const VERDICT_META: Record<
  SensitivityDiagnosis['verdict'],
  { labelZh: string; labelEn: string; bg: string; color: string; border: string }
> = {
  too_fast: {
    labelZh: '偏快',
    labelEn: 'Too Fast',
    bg: 'var(--accent-red-soft)',
    color: 'var(--accent-red)',
    border: 'var(--accent-red-border)',
  },
  too_slow: {
    labelZh: '偏慢',
    labelEn: 'Too Slow',
    bg: 'rgba(245, 158, 11, 0.14)',
    color: 'var(--accent-amber)',
    border: 'rgba(245, 158, 11, 0.45)',
  },
  optimal: {
    labelZh: '均衡',
    labelEn: 'Balanced',
    bg: 'var(--accent-teal-soft)',
    color: 'var(--accent-teal)',
    border: 'rgba(0, 185, 170, 0.45)',
  },
  insufficient_data: {
    labelZh: '样本不足',
    labelEn: 'Low Sample',
    bg: 'var(--bg-subtle)',
    color: 'var(--text-muted)',
    border: 'var(--border-strong)',
  },
};

function formatSignedDeg(val: number): string {
  const sign = val > 0.005 ? '+' : '';
  return `${sign}${val.toFixed(2)}°`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function localizeDiagnosisCopy(
  run: RunTelemetry,
  diag: SensitivityDiagnosis,
  isEn: boolean,
): { headline: string; detail: string } {
  if (!isEn || (!CJK_DETECT_RE.test(diag.headline) && !CJK_DETECT_RE.test(diag.detail))) {
    return { headline: diag.headline, detail: diag.detail };
  }
  const isTracking = run.scoringMode === 'tracking';
  const overPct = Math.round(run.overshootRate * 100);
  const underPct = Math.round(run.undershootRate * 100);
  const pctChange = Math.abs((diag.suggestedMultiplier - 1) * 100).toFixed(1);

  switch (diag.verdict) {
    case 'too_fast':
      return isTracking
        ? {
            headline: 'Slightly Fast · Tracking Jitter',
            detail: `Frequent overshoot across target edges (${overPct}% overshoot). Lowering sensitivity by ${pctChange}% can improve tracking stability.`,
          }
        : {
            headline: 'Slightly Fast · High Overshoot',
            detail: `Overshoot (${overPct}%) exceeds undershoot (${underPct}%) near flick stops. Try lowering sensitivity by ${pctChange}%.`,
          };
    case 'too_slow':
      return isTracking
        ? {
            headline: 'Slightly Slow · Reversal Lag',
            detail: `Crosshair trails behind target reversals (${underPct}% undershoot). Raising sensitivity by ${pctChange}% helps catch direction changes.`,
          }
        : {
            headline: 'Slightly Slow · High Undershoot',
            detail: `Undershoot (${underPct}%) exceeds overshoot (${overPct}%) on initial flicks. Try raising sensitivity by ${pctChange}%.`,
          };
    case 'optimal':
      return isTracking
        ? {
            headline: 'Balanced Tracking Control',
            detail: `On-target rate ${run.trackingPct.toFixed(1)}% with symmetric overshoot (${overPct}%) and undershoot (${underPct}%). Keep current sensitivity.`,
          }
        : {
            headline: 'Balanced Flick Landing',
            detail: `Accuracy ${run.accuracyPct.toFixed(1)}%, path efficiency ${(run.pathEfficiency * 100).toFixed(0)}%, balanced overshoot (${overPct}%) vs undershoot (${underPct}%).`,
          };
    case 'insufficient_data':
    default:
      return {
        headline: 'More Samples Needed',
        detail: isTracking
          ? 'Track the target actively for at least 15 seconds to collect reliable directional calibration data.'
          : 'Complete a 15-30s round with more shots to unlock high-confidence sensitivity recommendations.',
      };
  }
}

/**
 * v6.0 Humanoid 2D Head & Shoulders Target Card mapped in angular degrees (`dxDeg`, `dyDeg`).
 * `(0°, 0°)` aligns with the bot visor/head aim center; negative `dyDeg` maps onto neck/chest sag.
 */
function HumanoidTargetCard({
  offsets,
  compacted,
  isEn,
}: {
  offsets: MissOffset[];
  compacted: boolean;
  isEn: boolean;
}): React.ReactElement {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const W = 252;
  const H = 246;
  // Head center origin (0°, 0°) sits in upper-middle so neck & shoulders span negative dyDeg below
  const originX = W / 2;
  const originY = 92;
  const degToPx = 38; // 1° = 38px -> ±3.0° horizontal, +2.0° to -3.8° vertical
  const maxDxDeg = 3.05;
  const maxDyUp = 2.05;
  const minDyDown = -3.75;

  const summary = useMemo(() => {
    let cleanHeadshots = 0;
    let lowHeadlineSag = 0;
    let lateralOffTarget = 0;
    let unstrafedFlyers = 0;

    for (const o of offsets) {
      if (o.moving === true) {
        unstrafedFlyers += 1;
      }
      if (o.hit && o.headshot) {
        cleanHeadshots += 1;
      } else if (o.hit && !o.headshot) {
        lowHeadlineSag += 1;
      } else if (!o.hit && !o.moving) {
        if (o.dyDeg < -0.42 && Math.abs(o.dxDeg) <= Math.abs(o.dyDeg) * 1.15) {
          lowHeadlineSag += 1;
        } else {
          lateralOffTarget += 1;
        }
      }
    }

    return {
      cleanHeadshots,
      lowHeadlineSag,
      lateralOffTarget,
      unstrafedFlyers,
    };
  }, [offsets]);

  const toCardPt = (dxDeg: number, dyDeg: number) => {
    const clampedX = clamp(dxDeg, -maxDxDeg, maxDxDeg);
    const clampedY = clamp(dyDeg, minDyDown, maxDyUp);
    const clipped =
      Math.abs(dxDeg) > maxDxDeg || dyDeg > maxDyUp || dyDeg < minDyDown;
    return {
      x: originX + clampedX * degToPx,
      y: originY - clampedY * degToPx,
      clipped,
    };
  };

  const hovered = hoveredIdx !== null ? offsets[hoveredIdx] ?? null : null;

  if (offsets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/55 px-4 py-8 text-center">
        <User className="h-10 w-10 text-[var(--text-muted)] opacity-50" />
        <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">
          {compacted
            ? isEn
              ? 'Shot offsets compacted for storage'
              : '散点明细已压缩归档'
            : isEn
              ? 'No discrete shot landing samples recorded'
              : '本局暂无有效射击落点记录'}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center" data-testid="humanoid-target-card">
      <div className="relative w-full max-w-[256px]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full select-none overflow-hidden rounded-xl border border-[var(--border-main)] bg-[#0D151F]"
          role="img"
          aria-label={
            isEn
              ? 'Humanoid Headbox 2D Target Card'
              : '人形头肩 2D 落点靶纸'
          }
        >
          <defs>
            <linearGradient id="oaHumanoidBody" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E293B" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#0F172A" stopOpacity={0.98} />
            </linearGradient>
            <linearGradient id="oaHumanoidVisor" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#00B9AA" stopOpacity={0.35} />
              <stop offset="50%" stopColor="#5EEAD4" stopOpacity={0.75} />
              <stop offset="100%" stopColor="#00B9AA" stopOpacity={0.35} />
            </linearGradient>
          </defs>

          {/* Subtle tactical degree grid */}
          {[-2, -1, 1, 2].map((deg) => (
            <line
              key={`vx-${deg}`}
              x1={originX + deg * degToPx}
              y1={10}
              x2={originX + deg * degToPx}
              y2={H - 10}
              stroke="rgba(148, 163, 184, 0.13)"
              strokeWidth={1}
              strokeDasharray="2 3"
            />
          ))}
          {[1, -1, -2, -3].map((deg) => (
            <g key={`hy-${deg}`}>
              <line
                x1={10}
                y1={originY - deg * degToPx}
                x2={W - 10}
                y2={originY - deg * degToPx}
                stroke="rgba(148, 163, 184, 0.13)"
                strokeWidth={1}
                strokeDasharray="2 3"
              />
              <text
                x={14}
                y={originY - deg * degToPx - 3}
                fontSize={8}
                fill="rgba(148, 163, 184, 0.58)"
                className="font-mono-num"
              >
                {deg > 0 ? `+${deg}°` : `${deg}°`}
              </text>
            </g>
          ))}

          {/* Upper Shoulders & Armored Chest Silhouette (dyDeg: -1.05° .. -3.75°) */}
          <path
            d={`M ${originX - 78} ${H - 6}
                L ${originX - 72} ${originY + 58}
                Q ${originX - 64} ${originY + 42} ${originX - 20} ${originY + 38}
                L ${originX + 20} ${originY + 38}
                Q ${originX + 64} ${originY + 42} ${originX + 72} ${originY + 58}
                L ${originX + 78} ${H - 6} Z`}
            fill="url(#oaHumanoidBody)"
            stroke="rgba(245, 158, 11, 0.5)"
            strokeWidth={1.4}
          />
          {/* Chest centerline plate */}
          <path
            d={`M ${originX - 28} ${originY + 54} L ${originX + 28} ${originY + 54} L ${originX + 20} ${H - 16} L ${originX - 20} ${H - 16} Z`}
            fill="rgba(245, 158, 11, 0.07)"
            stroke="rgba(245, 158, 11, 0.25)"
            strokeWidth={1}
          />

          {/* Neck Collar (dyDeg: -0.62° .. -1.05°) */}
          <rect
            x={originX - 12}
            y={originY + 22}
            width={24}
            height={17}
            rx={4}
            fill="#1E293B"
            stroke="rgba(245, 158, 11, 0.45)"
            strokeWidth={1.2}
          />

          {/* Tactical Humanoid Headbox Silhouette (radius ~0.62° around origin) */}
          <rect
            x={originX - 23}
            y={originY - 26}
            width={46}
            height={49}
            rx={21}
            fill="#172536"
            stroke="#2DD4BF"
            strokeWidth={1.8}
          />

          {/* Glowing Tactical Visor Band at Head-Line (0° pitch) */}
          <rect
            x={originX - 16}
            y={originY - 7}
            width={32}
            height={11}
            rx={4.5}
            fill="url(#oaHumanoidVisor)"
            stroke="#5EEAD4"
            strokeWidth={1}
          />

          {/* 0° Head-Line Horizon Reference Axis */}
          <line
            x1={10}
            y1={originY}
            x2={W - 10}
            y2={originY}
            stroke="rgba(45, 212, 191, 0.55)"
            strokeWidth={1.1}
            strokeDasharray="4 3"
          />
          <line
            x1={originX}
            y1={12}
            x2={originX}
            y2={H - 10}
            stroke="rgba(148, 163, 184, 0.28)"
            strokeWidth={1}
          />
          <text
            x={W - 12}
            y={originY - 4}
            textAnchor="end"
            fontSize={8.5}
            fontWeight={700}
            fill="#5EEAD4"
          >
            {isEn ? 'HEAD 0°' : '头线 0°'}
          </text>

          {/* Shot Landing Dots */}
          {offsets.map((o, idx) => {
            const pt = toCardPt(o.dxDeg, o.dyDeg);
            const isHovered = hoveredIdx === idx;
            const isHeadHit = o.hit && Boolean(o.headshot);
            const isBodyHit = o.hit && !o.headshot;
            const isMovingFlyer = o.moving === true;

            // Color coding per v6.0 spec:
            // Teal/Gold: Headshot hits (o.hit && o.headshot)
            // Amber: Body/Neck low-sag hits (o.hit && !o.headshot)
            // Red solid: Stationary aim misses (!o.hit && !o.moving)
            // Purple/Hollow ring: Unstrafed Movement Flyers (o.moving === true)
            if (isMovingFlyer && !o.hit) {
              return (
                <circle
                  key={`flyer-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 5.6 : 4.3}
                  fill="rgba(168, 85, 247, 0.14)"
                  stroke="#C084FC"
                  strokeWidth={isHovered ? 2.2 : 1.9}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            }

            const fill = isHeadHit ? '#FBBF24' : isBodyHit ? '#F59E0B' : '#FF4655';
            const stroke = isMovingFlyer
              ? '#C084FC'
              : isHeadHit
                ? '#2DD4BF'
                : isBodyHit
                  ? '#FEF3C7'
                  : '#0D151F';
            const radius = isHovered ? 5.2 : isHeadHit ? 3.9 : 3.3;

            return (
              <circle
                key={`shot-${idx}`}
                cx={pt.x}
                cy={pt.y}
                r={radius}
                fill={pt.clipped ? 'none' : fill}
                fillOpacity={isHovered ? 1 : 0.9}
                stroke={pt.clipped ? fill : stroke}
                strokeWidth={isMovingFlyer ? 2 : isHeadHit ? 1.4 : 1}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-2 right-2 rounded-lg border border-white/20 bg-[#0B1118]/95 px-2 py-1 text-[10px] text-white shadow-md backdrop-blur-xs">
            <div className="font-semibold">
              {hovered.moving && !hovered.hit
                ? isEn
                  ? 'Unstrafed Flyer'
                  : '未急停飞弹'
                : hovered.hit
                  ? hovered.headshot
                    ? isEn
                      ? 'Headshot Hit'
                      : '精准爆头'
                    : isEn
                      ? 'Neck / Torso Hit'
                      : '胸颈命中（头线偏低）'
                  : isEn
                    ? 'Stationary Miss'
                    : '静止偏靶脱靶'}
            </div>
            <div className="font-mono-num text-slate-300">
              X {formatSignedDeg(hovered.dxDeg)} · Y {formatSignedDeg(hovered.dyDeg)}
            </div>
          </div>
        )}
      </div>

      {/* 4 Breakdown Summary Pills */}
      <div className="mt-2.5 grid w-full grid-cols-2 gap-1.5 text-[10.5px]">
        <div className="flex items-center justify-between rounded-lg border border-teal-400/35 bg-[var(--accent-teal-soft)]/55 px-2 py-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <span className="h-2.5 w-2.5 rounded-full border border-[#2DD4BF] bg-[#FBBF24]" />
            <span>{isEn ? 'Clean Headshots' : '精准爆头'}</span>
          </span>
          <span className="font-mono-num font-bold text-[var(--text-primary)]">
            {summary.cleanHeadshots}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
            <span>{isEn ? 'Low Head-Line' : '头线偏低(胸颈)'}</span>
          </span>
          <span className="font-mono-num font-bold text-[var(--text-primary)]">
            {summary.lowHeadlineSag}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-[var(--accent-red-border)] bg-[var(--accent-red-soft)]/55 px-2 py-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#FF4655]" />
            <span>{isEn ? 'Lateral Misses' : '左右偏靶'}</span>
          </span>
          <span className="font-mono-num font-bold text-[var(--text-primary)]">
            {summary.lateralOffTarget}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-purple-400/40 bg-purple-500/10 px-2 py-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#C084FC] bg-transparent" />
            <span>{isEn ? 'Unstrafed Flyers' : '未急停飞弹'}</span>
          </span>
          <span className="font-mono-num font-bold text-[var(--text-primary)]">
            {summary.unstrafedFlyers}
          </span>
        </div>
      </div>
    </div>
  );
}

function AimScatterPlot({
  offsets,
  isTracking,
  compacted,
  isEn,
}: {
  offsets: MissOffset[];
  isTracking: boolean;
  compacted: boolean;
  isEn: boolean;
}): React.ReactElement {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const size = 236;
  const cx = size / 2;
  const cy = size / 2;
  const maxRingDeg = 4;
  const maxRingPx = 90;
  const clampDeg = 4.55;
  const degToPx = maxRingPx / maxRingDeg;

  const stats = useMemo(() => {
    const misses = offsets.filter((o) => !o.hit);
    const hits = offsets.filter((o) => o.hit && !o.headshot);
    const headshots = offsets.filter((o) => o.hit && o.headshot);
    const flyers = offsets.filter((o) => o.moving === true);
    const biasSource = misses.length > 0 ? misses : offsets;
    const meanX =
      biasSource.length > 0 ? biasSource.reduce((acc, o) => acc + o.dxDeg, 0) / biasSource.length : 0;
    const meanY =
      biasSource.length > 0 ? biasSource.reduce((acc, o) => acc + o.dyDeg, 0) / biasSource.length : 0;
    return {
      missesCount: misses.length,
      hitsCount: hits.length,
      headshotsCount: headshots.length,
      flyersCount: flyers.length,
      usingMissesForBias: misses.length > 0,
      meanX,
      meanY,
    };
  }, [offsets]);

  const toPoint = (dxDeg: number, dyDeg: number) => {
    const dist = Math.hypot(dxDeg, dyDeg);
    const clipped = dist > clampDeg;
    const ratio = clipped && dist > 0 ? clampDeg / dist : 1;
    const x = cx + dxDeg * ratio * degToPx;
    const y = cy - dyDeg * ratio * degToPx;
    return { x, y, clipped };
  };

  const biasPoint = toPoint(stats.meanX, stats.meanY);
  const hovered = hoveredIdx !== null ? offsets[hoveredIdx] ?? null : null;

  const biasHint = useMemo(() => {
    if (offsets.length === 0) return isEn ? 'No landing data' : '暂无落点数据';
    if (isEn) {
      const h = Math.abs(stats.meanX) < 0.12 ? '' : stats.meanX > 0 ? 'Right' : 'Left';
      const v = Math.abs(stats.meanY) < 0.12 ? '' : stats.meanY > 0 ? 'High' : 'Low';
      if (!h && !v) return 'Centered';
      return `Mean ${[h, v].filter(Boolean).join(' / ')}`;
    }
    const h = Math.abs(stats.meanX) < 0.12 ? '' : stats.meanX > 0 ? '偏右' : '偏左';
    const v = Math.abs(stats.meanY) < 0.12 ? '' : stats.meanY > 0 ? '偏上' : '偏下';
    if (!h && !v) return '整体居中';
    return `均值${h}${v}`;
  }, [offsets.length, stats.meanX, stats.meanY, isEn]);

  if (offsets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/55 px-4 py-8 text-center">
        <svg viewBox={`0 0 ${size} 148`} className="h-28 w-44 opacity-55" aria-hidden="true">
          <circle cx={cx} cy={74} r={54} fill="none" stroke="var(--border-strong)" strokeDasharray="3 4" />
          <circle cx={cx} cy={74} r={30} fill="none" stroke="var(--border-strong)" strokeDasharray="3 4" />
          <line x1={cx - 64} y1={74} x2={cx + 64} y2={74} stroke="var(--border-strong)" />
          <line x1={cx} y1={12} x2={cx} y2={136} stroke="var(--border-strong)" />
          <circle cx={cx} cy={74} r={4} fill="var(--accent-teal)" />
        </svg>
        <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
          {compacted
            ? isEn
              ? 'Scatter samples compacted for archive'
              : '散点明细已压缩归档'
            : isTracking
              ? isEn
                ? 'Continuous tracking mode has no discrete shots'
                : '纯跟枪模式无离散开火落点'
              : isEn
                ? 'No valid shot landing points recorded'
                : '本局暂无有效射击落点记录'}
        </p>
        {compacted ? (
          <div className="mt-2 inline-flex items-start gap-1.5 rounded-lg border border-[var(--accent-teal)]/35 bg-[var(--accent-teal-soft)]/70 px-2.5 py-1.5 text-left text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" />
            <span>
              {isEn
                ? `Runs older than ${FULL_TELEMETRY_RUN_LIMIT} entries compact raw scatter & velocity arrays to save local storage while keeping summary KPIs.`
                : `历史较早记录（>${FULL_TELEMETRY_RUN_LIMIT} 局）已自动压缩散点与速度曲线以节省本地存储，汇总 KPI 完整保留。`}
            </span>
          </div>
        ) : (
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {isTracking
              ? isEn
                ? 'Refer to on-target %, overshoot/undershoot balance, and angular velocity curve.'
                : '请结合贴靶率、过冲/欠冲平衡条与角速度曲线分析'
              : isEn
                ? 'Fire more shots to inspect 2D polar angular dispersion.'
                : '完成更多开火样本后将展示极坐标误差分布'}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full max-w-[248px]">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="h-auto w-full select-none overflow-visible"
          role="img"
          aria-label={isEn ? '2D Polar Aim Error Scatter Plot' : '瞄准误差 2D 极坐标散点图'}
        >
          <circle
            cx={cx}
            cy={cy}
            r={maxRingPx + 12}
            fill="var(--bg-subtle)"
            fillOpacity={0.5}
            stroke="var(--border-main)"
            strokeWidth={1}
          />

          {[4, 2, 1].map((deg) => (
            <g key={deg}>
              <circle
                cx={cx}
                cy={cy}
                r={deg * degToPx}
                fill={deg === 1 ? 'var(--accent-teal-soft)' : 'none'}
                fillOpacity={deg === 1 ? 0.55 : 0}
                stroke={deg === 1 ? 'var(--accent-teal)' : 'var(--border-strong)'}
                strokeOpacity={deg === 1 ? 0.45 : 0.7}
                strokeWidth={deg === 2 ? 1 : 0.9}
                strokeDasharray={deg === 4 ? 'none' : '3 3'}
              />
              <text
                x={cx + deg * degToPx * 0.707 + 2}
                y={cy - deg * degToPx * 0.707 - 2}
                fontSize={9}
                fill="var(--text-secondary)"
                className="font-mono-num"
              >
                {deg}°
              </text>
            </g>
          ))}

          <line
            x1={cx - maxRingPx - 12}
            y1={cy}
            x2={cx + maxRingPx + 12}
            y2={cy}
            stroke="var(--border-strong)"
            strokeWidth={1}
            strokeOpacity={0.75}
          />
          <line
            x1={cx}
            y1={cy - maxRingPx - 12}
            x2={cx}
            y2={cy + maxRingPx + 12}
            stroke="var(--border-strong)"
            strokeWidth={1}
            strokeOpacity={0.75}
          />

          <text x={cx} y={11} textAnchor="middle" fontSize={8.5} fill="var(--text-secondary)">
            {isEn ? 'UP +' : '上 +'}
          </text>
          <text x={cx} y={size - 3} textAnchor="middle" fontSize={8.5} fill="var(--text-secondary)">
            {isEn ? 'DN -' : '下 -'}
          </text>
          <text x={5} y={cy - 4} textAnchor="start" fontSize={8.5} fill="var(--text-secondary)">
            {isEn ? 'L -' : '左 -'}
          </text>
          <text x={size - 5} y={cy - 4} textAnchor="end" fontSize={8.5} fill="var(--text-secondary)">
            {isEn ? 'R +' : '右 +'}
          </text>

          <circle cx={cx} cy={cy} r={2} fill="var(--text-secondary)" opacity={0.7} />

          {offsets.map((offset, idx) => {
            const pt = toPoint(offset.dxDeg, offset.dyDeg);
            const isHovered = hoveredIdx === idx;
            const isHead = offset.hit && Boolean(offset.headshot);
            const isFlyer = !offset.hit && offset.moving === true;
            const fill = isHead
              ? '#FBBF24'
              : offset.hit
                ? CHART_STROKE.teal
                : isFlyer
                  ? 'none'
                  : CHART_STROKE.red;
            const stroke = isFlyer
              ? '#A855F7'
              : isHead
                ? HEADSHOT_RING
                : 'var(--bg-card)';
            const radius = isHovered ? 5.2 : isFlyer ? 3.9 : isHead ? 3.8 : offset.hit ? 3.1 : 3.2;

            return (
              <circle
                key={`${idx}-${offset.dxDeg.toFixed(2)}-${offset.dyDeg.toFixed(2)}`}
                cx={pt.x}
                cy={pt.y}
                r={radius}
                fill={pt.clipped ? 'none' : fill}
                fillOpacity={isHovered ? 1 : offset.hit ? 0.88 : 0.78}
                stroke={
                  pt.clipped
                    ? isFlyer
                      ? '#A855F7'
                      : isHead
                        ? CHART_STROKE.amber
                        : fill
                    : stroke
                }
                strokeWidth={pt.clipped || isFlyer ? 1.8 : isHovered ? 1.6 : isHead ? 1.2 : 0.8}
                className="cursor-pointer transition-all duration-100"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}

          <line
            x1={cx}
            y1={cy}
            x2={biasPoint.x}
            y2={biasPoint.y}
            stroke="var(--text-primary)"
            strokeWidth={1.2}
            strokeDasharray="2.5 2"
            opacity={0.75}
            pointerEvents="none"
          />
          <g transform={`translate(${biasPoint.x}, ${biasPoint.y})`} pointerEvents="none">
            <circle
              r={6.5}
              fill="var(--bg-card)"
              fillOpacity={0.7}
              stroke="var(--text-primary)"
              strokeWidth={1.4}
            />
            <line x1={-9} y1={0} x2={9} y2={0} stroke="var(--text-primary)" strokeWidth={1.3} />
            <line x1={0} y1={-9} x2={0} y2={9} stroke="var(--text-primary)" strokeWidth={1.3} />
          </g>
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-1.5 right-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)]/95 px-2 py-1 text-[10px] shadow-md backdrop-blur-xs">
            <div className="font-semibold text-[var(--text-primary)]">
              {hovered.hit
                ? hovered.headshot
                  ? isEn
                    ? 'Headshot'
                    : '爆头命中'
                  : isEn
                    ? 'Target Hit'
                    : '躯干/目标命中'
                : hovered.moving
                  ? isEn
                    ? 'Unstrafed Flyer'
                    : '未急停飞弹'
                  : isEn
                    ? 'Miss'
                    : '脱靶'}
            </div>
            <div className="font-mono-num text-[var(--text-secondary)]">
              X {formatSignedDeg(hovered.dxDeg)} · Y {formatSignedDeg(hovered.dyDeg)}
            </div>
          </div>
        )}
      </div>

      <div className="mt-2.5 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-2.5 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-2.5 text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: CHART_STROKE.teal }} />
            {isEn ? 'Hit' : '命中'}{' '}
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">{stats.hitsCount}</span>
          </span>
          {stats.headshotsCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full border bg-[#FBBF24]" style={{ borderColor: HEADSHOT_RING }} />
              {isEn ? 'HS' : '爆头'}{' '}
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">{stats.headshotsCount}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: CHART_STROKE.red }} />
            {isEn ? 'Miss' : '脱靶'}{' '}
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">{stats.missesCount}</span>
          </span>
          {stats.flyersCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full border border-purple-500" />
              {isEn ? 'Flyer' : '飞弹'}{' '}
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">{stats.flyersCount}</span>
            </span>
          )}
        </div>
        <span className="text-[10px] text-[var(--text-muted)]">{biasHint}</span>
      </div>

      <div className="mt-1.5 flex w-full items-center justify-between text-[11px] text-[var(--text-secondary)]">
        <span>
          {stats.usingMissesForBias
            ? isEn
              ? 'Mean Miss Offset'
              : '脱靶均值十字偏移'
            : isEn
              ? 'Mean Shot Offset'
              : '弹着点均值十字偏移'}
        </span>
        <span className="font-mono-num font-semibold text-[var(--text-primary)]">
          X {formatSignedDeg(stats.meanX)} / Y {formatSignedDeg(stats.meanY)}
        </span>
      </div>
    </div>
  );
}

function DualBalanceBar({
  undershootRate,
  overshootRate,
  isEn,
}: {
  undershootRate: number;
  overshootRate: number;
  isEn: boolean;
}): React.ReactElement {
  const underPct = clamp(undershootRate * 100, 0, 100);
  const overPct = clamp(overshootRate * 100, 0, 100);
  const diff = overPct - underPct;

  const badgeText =
    Math.abs(diff) < 6
      ? isEn
        ? 'Balanced'
        : '分布均衡'
      : diff > 0
        ? isEn
          ? `Overshoot +${diff.toFixed(0)}%`
          : `偏向过冲 +${diff.toFixed(0)}%`
        : isEn
          ? `Undershoot +${Math.abs(diff).toFixed(0)}%`
          : `偏向欠冲 +${Math.abs(diff).toFixed(0)}%`;

  const badgeStyle =
    Math.abs(diff) < 6
      ? { background: 'var(--accent-teal-soft)', color: CHART_TEXT.teal }
      : diff > 0
        ? { background: 'var(--accent-red-soft)', color: CHART_TEXT.red }
        : { background: 'rgba(245, 158, 11, 0.14)', color: CHART_TEXT.amber };

  return (
    <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          {isEn ? 'Undershoot / Overshoot Balance' : '欠冲 / 过冲平衡'}
        </span>
        <span
          className="font-mono-num rounded-full px-2 py-0.5 text-[10px] font-semibold"
          style={badgeStyle}
        >
          {badgeText}
        </span>
      </div>

      <div className="mb-1.5 flex items-baseline justify-between text-xs">
        <div className="flex items-baseline gap-1.5">
          <span className="font-medium" style={{ color: CHART_TEXT.amber }}>
            {isEn ? 'Undershoot' : '欠冲率'}
          </span>
          <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
            {underPct.toFixed(1)}%
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
            {overPct.toFixed(1)}%
          </span>
          <span className="font-medium" style={{ color: CHART_TEXT.red }}>
            {isEn ? 'Overshoot' : '过冲率'}
          </span>
        </div>
      </div>

      <div className="relative flex h-3.5 w-full overflow-hidden rounded-full border border-[var(--border-main)] bg-[var(--bg-subtle)]">
        <div className="flex h-full w-1/2 justify-end">
          <div
            className="h-full rounded-l-full transition-all duration-300"
            style={{
              width: `${underPct}%`,
              background: CHART_STROKE.amber,
            }}
          />
        </div>
        <div className="flex h-full w-1/2 justify-start">
          <div
            className="h-full rounded-r-full transition-all duration-300"
            style={{
              width: `${overPct}%`,
              background: CHART_STROKE.red,
            }}
          />
        </div>
        <div
          className="absolute top-0 bottom-0 left-1/2 w-[2px] -translate-x-1/2 bg-[var(--text-primary)]"
          title={isEn ? 'Balance axis' : '均衡中轴'}
        />
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
        <span>{isEn ? '<- Short flicks (Sens slow)' : '← 拉枪偏短（灵敏度偏慢）'}</span>
        <span className="font-mono-num">{isEn ? 'Center' : '中轴'}</span>
        <span>{isEn ? 'Past target (Sens fast) ->' : '拉过目标（灵敏度偏快）→'}</span>
      </div>
    </div>
  );
}

function VelocitySparkline({
  samples,
  durationSec,
  compacted,
  isEn,
}: {
  samples: number[];
  durationSec: number;
  compacted: boolean;
  isEn: boolean;
}): React.ReactElement {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 380;
  const height = 108;
  const padL = 36;
  const padR = 10;
  const padT = 12;
  const padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const clean = useMemo(
    () => samples.map((v) => (Number.isFinite(v) && v >= 0 ? v : 0)),
    [samples],
  );

  const summary = useMemo(() => {
    if (clean.length === 0) return { avg: 0, peak: 0, peakIdx: 0, maxY: 100 };
    let peak = 0;
    let peakIdx = 0;
    let sum = 0;
    for (let i = 0; i < clean.length; i += 1) {
      const v = clean[i];
      sum += v;
      if (v > peak) {
        peak = v;
        peakIdx = i;
      }
    }
    const avg = sum / clean.length;
    const maxY = Math.max(20, Math.ceil((peak * 1.15) / 10) * 10);
    return { avg, peak, peakIdx, maxY };
  }, [clean]);

  if (clean.length < 2) {
    return (
      <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Activity className="h-3.5 w-3.5 text-[var(--accent-teal)]" />
            {isEn ? 'Angular Velocity Curve (deg/s)' : '鼠标角速度曲线 (deg/s)'}
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">
            {compacted
              ? isEn
                ? 'Compacted'
                : '已压缩归档'
              : isEn
                ? 'Low sample'
                : '样本不足'}
          </span>
        </div>
        {compacted ? (
          <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-[var(--accent-teal)]/35 bg-[var(--accent-teal-soft)]/70 px-3 py-2.5 text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" />
            <span>
              {isEn
                ? `Runs older than ${FULL_TELEMETRY_RUN_LIMIT} entries compact raw velocity samples while preserving summary KPIs.`
                : `历史较早记录（>${FULL_TELEMETRY_RUN_LIMIT} 局）已自动压缩散点与速度曲线以节省本地存储，汇总 KPI 完整保留。`}
            </span>
          </div>
        ) : (
          <div className="mt-3 flex h-16 items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/45 text-[11px] text-[var(--text-muted)]">
            {isEn ? 'Not enough velocity samples recorded' : '暂无足够的角速度采样点'}
          </div>
        )}
      </div>
    );
  }

  const getX = (i: number) => padL + (i / (clean.length - 1)) * plotW;
  const getY = (v: number) => padT + plotH - clamp(v / summary.maxY, 0, 1) * plotH;

  const linePoints = clean.map((v, i) => `${getX(i).toFixed(1)},${getY(v).toFixed(1)}`).join(' ');
  const areaPath = `M ${getX(0).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${clean
    .map((v, i) => `${getX(i).toFixed(1)} ${getY(v).toFixed(1)}`)
    .join(' L ')} L ${getX(clean.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const avgY = getY(summary.avg);
  const peakX = getX(summary.peakIdx);
  const peakY = getY(summary.peak);
  const activeIdx = hoverIdx !== null ? clamp(hoverIdx, 0, clean.length - 1) : null;
  const activeVal = activeIdx !== null ? clean[activeIdx] : null;
  const activeSec =
    activeIdx !== null ? ((activeIdx / Math.max(1, clean.length - 1)) * durationSec).toFixed(1) : null;

  return (
    <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <Activity className="h-3.5 w-3.5 text-[var(--accent-teal)]" />
          {isEn ? 'Angular Velocity Curve (deg/s)' : '鼠标角速度曲线 (deg/s)'}
        </span>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-[var(--text-secondary)]">
            {isEn ? 'Mean ' : '均值 '}
            <strong className="font-mono-num" style={{ color: CHART_TEXT.teal }}>
              {Math.round(summary.avg)}°/s
            </strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            {isEn ? 'Peak ' : '峰值 '}
            <strong className="font-mono-num" style={{ color: CHART_TEXT.red }}>
              {Math.round(summary.peak)}°/s
            </strong>
          </span>
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label={isEn ? 'Mouse angular velocity timeline' : '鼠标角速度变化曲线'}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * width;
            const norm = clamp((relX - padL) / plotW, 0, 1);
            setHoverIdx(Math.round(norm * (clean.length - 1)));
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="msVelocityGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-teal)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--accent-teal)" stopOpacity={0.02} />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((t) => {
            const val = summary.maxY * t;
            const y = getY(val);
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="var(--border-main)"
                  strokeWidth={0.9}
                  strokeDasharray={t === 0 ? 'none' : '3 3'}
                />
                <text
                  x={padL - 5}
                  y={y + 3}
                  textAnchor="end"
                  fontSize={8.5}
                  fill="var(--text-secondary)"
                  className="font-mono-num"
                >
                  {Math.round(val)}
                </text>
              </g>
            );
          })}

          <line
            x1={padL}
            y1={avgY}
            x2={width - padR}
            y2={avgY}
            stroke={CHART_STROKE.teal}
            strokeWidth={1}
            strokeOpacity={0.8}
            strokeDasharray="4 3"
          />

          <path d={areaPath} fill="url(#msVelocityGrad)" />
          <polyline
            points={linePoints}
            fill="none"
            stroke={CHART_STROKE.teal}
            strokeWidth={1.8}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          <circle cx={peakX} cy={peakY} r={3} fill={CHART_STROKE.red} stroke="var(--bg-card)" strokeWidth={1} />

          {activeIdx !== null && activeVal !== null && (
            <g pointerEvents="none">
              <line
                x1={getX(activeIdx)}
                y1={padT}
                x2={getX(activeIdx)}
                y2={padT + plotH}
                stroke="var(--text-muted)"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
              <circle
                cx={getX(activeIdx)}
                cy={getY(activeVal)}
                r={3.8}
                fill={CHART_STROKE.teal}
                stroke="var(--bg-card)"
                strokeWidth={1.4}
              />
            </g>
          )}

          <text x={padL} y={height - 4} fontSize={8.5} fill="var(--text-secondary)" className="font-mono-num">
            0s
          </text>
          <text
            x={padL + plotW / 2}
            y={height - 4}
            textAnchor="middle"
            fontSize={8.5}
            fill="var(--text-secondary)"
            className="font-mono-num"
          >
            {(durationSec / 2).toFixed(0)}s
          </text>
          <text
            x={width - padR}
            y={height - 4}
            textAnchor="end"
            fontSize={8.5}
            fill="var(--text-secondary)"
            className="font-mono-num"
          >
            {durationSec.toFixed(0)}s
          </text>
        </svg>

        {activeVal !== null && activeSec !== null && (
          <div className="font-mono-num pointer-events-none absolute top-0.5 right-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-card)]/95 px-2 py-0.5 text-[10px] text-[var(--text-primary)] shadow-xs">
            {activeSec}s · {Math.round(activeVal)}°/s
          </div>
        )}
      </div>
    </div>
  );
}

function scorePreaimAngleWeakness(a: PreaimAngleTelemetry): number {
  return (
    a.counterFired * 120 +
    (a.overPeeked ? 38 : 0) +
    (!a.cleared ? 24 : 0) +
    (a.errorDeg ?? 0) * 5 +
    (a.exposureMs ?? 0) / 140
  );
}

function PreaimAngleBreakdownSection({
  angles,
  routeId,
  counterFiredTotal,
  isEn,
  onDrillWeakPreaimAngles,
}: {
  angles: readonly PreaimAngleTelemetry[];
  routeId: PreaimRouteId;
  counterFiredTotal: number;
  isEn: boolean;
  onDrillWeakPreaimAngles?: (routeId: PreaimRouteId, angleIds: string[]) => void;
}): React.ReactElement {
  const { worstThreeIds, worstSet, overPeekCount, clearedCount, avgExposureMs } = useMemo(() => {
    const ranked = [...angles]
      .sort((a, b) => scorePreaimAngleWeakness(b) - scorePreaimAngleWeakness(a) || a.order - b.order)
      .slice(0, Math.min(3, angles.length));
    const ids = ranked.map((a) => a.angleId);
    const expAngles = angles.filter((a) => typeof a.exposureMs === 'number' && a.exposureMs > 0);
    const meanExp =
      expAngles.length > 0
        ? expAngles.reduce((s, a) => s + (a.exposureMs ?? 0), 0) / expAngles.length
        : 0;
    return {
      worstThreeIds: ids,
      worstSet: new Set(ids),
      overPeekCount: angles.filter((a) => a.overPeeked).length,
      clearedCount: angles.filter((a) => a.cleared).length,
      avgExposureMs: meanExp,
    };
  }, [angles]);

  return (
    <div
      data-testid="preaim-angle-breakdown"
      className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--text-primary)]">
              <ShieldAlert className="h-4 w-4 text-[var(--accent-red)]" />
              {isEn
                ? 'Pre-Aim Angle Breakdown & Weak-Angle Drill'
                : '预瞄逐点战报与弱项死磕'}
            </span>
            <span className="font-mono-num rounded-full border border-[var(--border-main)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
              {isEn
                ? `Cleared ${clearedCount}/${angles.length}`
                : `已清 ${clearedCount}/${angles.length}`}
            </span>
            {overPeekCount > 0 && (
              <span className="font-mono-num rounded-full border border-[var(--accent-red-border)] bg-[var(--accent-red-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-red)]">
                {isEn ? `Over-Peek ${overPeekCount}` : `过曝 ${overPeekCount} 处`}
              </span>
            )}
            {counterFiredTotal > 0 && (
              <span className="font-mono-num rounded-full border border-amber-500/45 bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold text-amber-600">
                {isEn ? `Counter-Fired ×${counterFiredTotal}` : `被反杀 ×${counterFiredTotal}`}
              </span>
            )}
            {avgExposureMs > 0 && (
              <span className="font-mono-num text-[10.5px] text-[var(--text-muted)]">
                {isEn
                  ? `Mean Exposure ${Math.round(avgExposureMs)}ms`
                  : `平均暴露 ${Math.round(avgExposureMs)}ms`}
              </span>
            )}
          </div>
        </div>

        {worstThreeIds.length > 0 && (
          <button
            type="button"
            data-testid="drill-weakest-preaim-btn"
            disabled={!onDrillWeakPreaimAngles}
            onClick={() => onDrillWeakPreaimAngles?.(routeId, worstThreeIds)}
            className="ms-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>
              {isEn
                ? `Drill Weakest ${worstThreeIds.length} Angles`
                : `只练最差 ${worstThreeIds.length} 个点位`}
            </span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {angles.map((a) => {
          const isWorst = worstSet.has(a.angleId);
          return (
            <div
              key={`${a.angleId}-${a.order}`}
              className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
              style={{
                backgroundColor: isWorst ? 'var(--accent-red-soft)' : 'var(--bg-panel)',
                borderColor: isWorst ? 'var(--accent-red-border)' : 'var(--border-main)',
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-num rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                    #{a.order}
                  </span>
                  <span className="truncate font-bold text-[var(--text-primary)]">
                    {isEn ? a.calloutEn : a.calloutZh}
                  </span>
                  {isWorst && (
                    <span className="rounded bg-[var(--accent-red)] px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                      {isEn ? 'WORST 3' : '最差 TOP 3'}
                    </span>
                  )}
                </div>

                <div className="font-mono-num mt-1 flex flex-wrap items-center gap-2 text-[10.5px] text-[var(--text-secondary)]">
                  <span>
                    {isEn ? 'Err ' : '偏角 '}
                    <strong className="text-[var(--text-primary)]">
                      {a.errorDeg !== null ? `${a.errorDeg.toFixed(1)}°` : '—'}
                    </strong>
                    {a.yawErrorDeg !== null && a.pitchErrorDeg !== null && (
                      <span className="ml-1 text-[10px] text-[var(--text-muted)]">
                        (H {formatSignedDeg(a.yawErrorDeg)} / V {formatSignedDeg(a.pitchErrorDeg)})
                      </span>
                    )}
                  </span>
                  <span>·</span>
                  <span>
                    {isEn ? 'Exp ' : '暴露 '}
                    <strong className="text-[var(--text-primary)]">
                      {a.exposureMs !== null ? `${Math.round(a.exposureMs)}ms` : '—'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                {a.overPeeked && (
                  <span className="inline-flex items-center gap-0.5 rounded border border-[var(--accent-red-border)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--accent-red)]">
                    <AlertTriangle className="h-2.5 w-2.5" />
                    {isEn ? 'OVER-PEEK' : '拉大过曝'}
                  </span>
                )}
                {a.counterFired > 0 && (
                  <span className="font-mono-num rounded border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-600">
                    {isEn ? `Hit ×${a.counterFired}` : `被反杀 ×${a.counterFired}`}
                  </span>
                )}
                {!a.overPeeked && a.counterFired === 0 && a.cleared && (
                  <span className="rounded bg-[var(--accent-teal-soft)] px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--accent-teal)]">
                    {isEn ? 'Clean' : '干净肃清'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface KpiCardItem {
  label: string;
  value: string;
  sub?: string;
  accent?: string;
  icon: React.ReactNode;
}

export function RunResultModal(props: RunResultModalProps): React.ReactElement | null {
  if (!props.open || !props.run) return null;
  return <RunResultModalInner {...props} run={props.run} />;
}

function RunResultModalInner({
  open,
  run,
  scenario,
  previousBestScore,
  nextStepLabel,
  canInspect3dScatter,
  onClose,
  onRetry,
  onNextStep,
  onInspect3dScatter,
  onApplySuggestedSens,
  onDrillWeakPreaimAngles,
  lang,
}: RunResultModalProps & { run: RunTelemetry }): React.ReactElement {
  const effectiveLang: AppLanguage = lang === 'en-US' ? 'en-US' : 'zh-CN';
  const isEn = effectiveLang === 'en-US';
  const [appliedSens, setAppliedSens] = useState(false);
  const hasReplay = (run.replayFrames?.length ?? 0) > 2;
  const [replayOpen, setReplayOpen] = useState(hasReplay);

  const isTracking = run.scoringMode === 'tracking';
  const isBotTarget = scenario?.targetShape === 'bot';
  const isBot = isBotTarget || run.headshots > 0 || run.headshotPct > 0;
  const [scatterMode, setScatterMode] = useState<'humanoid' | 'polar'>(
    isBotTarget ? 'humanoid' : 'polar',
  );

  useEffect(() => {
    setReplayOpen(hasReplay);
  }, [run.id, hasReplay]);

  useEffect(() => {
    setAppliedSens(false);
    setScatterMode(isBotTarget ? 'humanoid' : 'polar');
  }, [run.id, isBotTarget]);

  const gamePreset = GAME_PRESETS[run.gameId];
  const roundedScore = Math.round(run.score);
  const roundedPrev = previousBestScore !== null ? Math.round(previousBestScore) : null;
  const isNewPb = roundedPrev === null ? roundedScore > 0 : roundedScore > roundedPrev;
  const scoreDelta = roundedPrev !== null ? roundedScore - roundedPrev : null;

  const diag = run.diagnosis;
  const verdictMeta = VERDICT_META[diag.verdict];
  const verdictLabel = isEn ? verdictMeta.labelEn : verdictMeta.labelZh;
  const localizedDiag = localizeDiagnosisCopy(run, diag, isEn);
  const canApplySuggestion = diag.verdict === 'too_fast' || diag.verdict === 'too_slow';
  const suggestedCm360 =
    run.cm360 > 0 && run.sensitivity > 0 && diag.suggestedSens > 0
      ? (run.cm360 * run.sensitivity) / diag.suggestedSens
      : calcCmPer360(diag.suggestedSens, run.dpi, getYawForGame(run.gameId));
  const sensDiffPct =
    run.sensitivity > 0 ? ((diag.suggestedSens - run.sensitivity) / run.sensitivity) * 100 : 0;

  const showCounterStrafe =
    Boolean(scenario?.requireCounterStrafe) ||
    (Boolean(scenario?.allowPlayerMove) && run.shots > 0) ||
    (run.counterStrafeRate > 0 && run.counterStrafeRate < 1);

  const kpis: KpiCardItem[] = [];

  if (isTracking) {
    kpis.push({
      label: isEn ? 'On-Target Rate' : '有效贴靶率',
      value: `${run.trackingPct.toFixed(1)}%`,
      sub: isEn
        ? `Locked ${run.onTargetSec.toFixed(1)}s / ${run.durationSec.toFixed(0)}s`
        : `贴靶 ${run.onTargetSec.toFixed(1)}s / ${run.durationSec.toFixed(0)}s`,
      accent: 'var(--accent-teal)',
      icon: <Target className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
    });
  } else {
    kpis.push({
      label: isEn ? 'Accuracy' : '命中率',
      value: `${run.accuracyPct.toFixed(1)}%`,
      sub: isEn
        ? `${run.hits} hits / ${run.shots} shots`
        : `${run.hits} 命中 / ${run.shots} 开火`,
      accent: 'var(--accent-teal)',
      icon: <Crosshair className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
    });
  }

  if (isBot && !isTracking) {
    kpis.push({
      label: isEn ? 'Headshot Rate' : '爆头率',
      value: `${run.headshotPct.toFixed(1)}%`,
      sub: isEn ? `${run.headshots} headshots` : `${run.headshots} 次爆头`,
      accent: '#F59E0B',
      icon: <Sparkles className="h-3.5 w-3.5 text-[var(--accent-amber)]" />,
    });
  }

  kpis.push({
    label: isTracking
      ? isEn
        ? 'Kills / Tracking'
        : '击杀 / 贴靶'
      : isEn
        ? 'Hits / Shots / Kills'
        : '命中 / 开火 / 击杀',
    value: isTracking
      ? isEn
        ? `${run.kills} kills`
        : `${run.kills} 击杀`
      : `${run.hits} / ${run.shots} / ${run.kills}`,
    sub: isTracking
      ? isEn
        ? `Accuracy ${run.accuracyPct.toFixed(1)}%`
        : `命中率 ${run.accuracyPct.toFixed(1)}%`
      : isEn
        ? `${run.kills} targets eliminated`
        : `有效击杀 ${run.kills} 个目标`,
    icon: <Target className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
  });

  if (run.avgReactionMs > 0 || !isTracking) {
    const ttkSub =
      run.avgTtkMs > 0 && Math.abs(run.avgTtkMs - run.avgReactionMs) > 12
        ? isEn
          ? `TTK ${Math.round(run.avgTtkMs)} ms · Best ${run.bestReactionMs > 0 ? Math.round(run.bestReactionMs) : '--'} ms`
          : `TTK ${Math.round(run.avgTtkMs)} ms · 最快 ${run.bestReactionMs > 0 ? Math.round(run.bestReactionMs) : '--'} ms`
        : run.bestReactionMs > 0
          ? isEn
            ? `Best ${Math.round(run.bestReactionMs)} ms`
            : `最快 ${Math.round(run.bestReactionMs)} ms`
          : isEn
            ? 'No single-shot reaction sample'
            : '暂无单次最快记录';
    kpis.push({
      label: isEn ? 'Avg Reaction / TTK' : '平均反应 / TTK',
      value: run.avgReactionMs > 0 ? `${Math.round(run.avgReactionMs)} ms` : '--',
      sub: ttkSub,
      icon: <Timer className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
    });
  }

  kpis.push({
    label: isEn ? 'Best Streak' : '最高连击',
    value: `${run.maxStreak}`,
    sub: isTracking
      ? isEn
        ? 'Continuous lock / kill streak'
        : '连续击杀/锁定'
      : isEn
        ? 'Peak consecutive hits'
        : '连续命中峰值',
    icon: <Flame className="h-3.5 w-3.5 text-[var(--accent-red)]" />,
  });

  const pathUnmeasured = run.pathSampleCount === 0 || (isTracking && !run.pathSampleCount);
  kpis.push({
    label: isEn ? 'Path Efficiency' : '路径效率',
    value: pathUnmeasured
      ? isEn
        ? 'N/A'
        : '未测量'
      : `${(run.pathEfficiency * 100).toFixed(0)}%`,
    sub: pathUnmeasured
      ? isEn
        ? 'No flick path samples'
        : '无有效拉枪路径样本'
      : run.pathEfficiency >= 0.85
        ? isEn
          ? 'Clean straight flick pathing'
          : '拉枪轨迹干脆'
        : isEn
          ? 'Curved micro-corrections detected'
          : '存在多余弧线修正',
    icon: <Activity className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
  });

  if (showCounterStrafe) {
    kpis.push({
      label: isEn ? 'Counter-Strafe Clean' : '急停合格率',
      value: `${(run.counterStrafeRate * 100).toFixed(0)}%`,
      sub: isEn ? 'Shots fired at settled velocity' : '低速静止窗口开火占比',
      accent: run.counterStrafeRate >= 0.8 ? 'var(--accent-teal)' : 'var(--accent-amber)',
      icon: <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
    });
  }

  if (run.avgPreaimErrorDeg > 0) {
    kpis.push({
      label: isEn ? 'Avg Pre-Aim Offset' : '平均预瞄误差',
      value: `${run.avgPreaimErrorDeg.toFixed(2)}°`,
      sub:
        run.avgPreaimErrorDeg <= 1.5
          ? isEn
            ? 'Crisp pre-peek placement'
            : '准星预放精准'
          : isEn
            ? 'Tighten pre-aim before peeking'
            : '出掩体前可收紧预瞄',
      icon: <Crosshair className="h-3.5 w-3.5 text-[var(--accent-amber)]" />,
    });
  }

  if ((run.preaimCounterFired ?? 0) > 0) {
    kpis.push({
      label: isEn ? 'Counter-Fired Taken' : '预瞄被反杀',
      value: `${run.preaimCounterFired}`,
      sub: isEn ? 'Exceeded threat exposure window' : '暴露超时触发防守靶反击',
      accent: 'var(--accent-red)',
      icon: <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent-red)]" />,
    });
  }

  if (run.flashesTotal > 0) {
    const dodgePct = (run.flashesDodged / run.flashesTotal) * 100;
    kpis.push({
      label: isEn ? 'Flashes Dodged' : '背闪成功',
      value: `${run.flashesDodged} / ${run.flashesTotal}`,
      sub: isEn ? `Dodge rate ${dodgePct.toFixed(0)}%` : `背闪率 ${dodgePct.toFixed(0)}%`,
      accent: dodgePct >= 70 ? 'var(--accent-teal)' : 'var(--accent-red)',
      icon: <Zap className="h-3.5 w-3.5 text-[var(--accent-amber)]" />,
    });
  }

  const handleApply = () => {
    onApplySuggestedSens(diag.suggestedSens);
    setAppliedSens(true);
  };

  const safeNextStepLabel =
    nextStepLabel && isEn && CJK_DETECT_RE.test(nextStepLabel)
      ? 'Next Step'
      : nextStepLabel;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          {isEn ? 'Close' : '关闭'}
        </button>
        {canInspect3dScatter && onInspect3dScatter && (
          <button
            type="button"
            onClick={onInspect3dScatter}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--accent-teal)] bg-[var(--accent-teal-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-teal)] transition hover:brightness-95"
          >
            <Target className="h-3.5 w-3.5" />
            <span>{tr(effectiveLang, 'hud.inspect3dScatter')}</span>
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onRetry}
          className={
            safeNextStepLabel && onNextStep
              ? 'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]'
              : 'ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs'
          }
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {isEn ? 'Play Again (R)' : '再来一局 (R)'}
        </button>
        {safeNextStepLabel && onNextStep && (
          <button
            type="button"
            onClick={onNextStep}
            className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs"
          >
            <span>{safeNextStepLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  const headerRight = (
    <div className="font-mono-num hidden items-center gap-2 text-[11px] sm:flex">
      {run.seedCode && (
        <span className="rounded-md border border-teal-300/35 bg-teal-400/15 px-2 py-0.5 text-teal-200">
          SEED · {run.seedCode}
        </span>
      )}
      <span className="rounded-md border border-white/15 bg-white/8 px-2 py-0.5 text-white/85">
        {gamePreset.shortName} · {formatSens(run.sensitivity, run.gameId)}
      </span>
      <span className="rounded-md border border-white/15 bg-white/8 px-2 py-0.5 text-white/75">
        {run.cm360.toFixed(1)} cm/360°
      </span>
    </div>
  );

  const modalTitle = localizeScenarioName(
    run.scenarioId,
    scenario?.name ?? run.scenarioName,
    effectiveLang,
  );
  const cleanPeripheralTag =
    run.peripheralTag && !(isEn && CJK_DETECT_RE.test(run.peripheralTag))
      ? ` · ${run.peripheralTag}`
      : '';
  const modalSubtitle = isEn
    ? `${gamePreset.shortName} · ${run.dpi} DPI · eDPI ${Math.round(run.edpi)} · Time ${formatDurationClock(run.durationSec)}${cleanPeripheralTag}`
    : `${gamePreset.name} · ${run.dpi} DPI · eDPI ${Math.round(run.edpi)} · 用时 ${formatDurationClock(run.durationSec)}${cleanPeripheralTag}`;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      lang={effectiveLang}
      eyebrow={isEn ? 'POST-RUN TELEMETRY' : 'POST-RUN TELEMETRY · 结算分析'}
      title={modalTitle}
      subtitle={modalSubtitle}
      maxWidthClass="max-w-4xl"
      darkHeader
      headerRight={headerRight}
      footer={footer}
      bodyClassName="p-5 space-y-4"
    >
      {/* Hero Score Banner */}
      <div
        className="relative overflow-hidden rounded-2xl border border-[var(--border-main)] p-4 sm:p-5"
        style={{
          background: isNewPb
            ? 'linear-gradient(115deg, var(--accent-teal-soft) 0%, var(--bg-card) 52%, var(--accent-red-soft) 100%)'
            : 'linear-gradient(115deg, var(--bg-subtle) 0%, var(--bg-card) 60%, var(--accent-red-soft) 100%)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] shadow-xs">
              <ScenarioIcon icon={scenario?.icon ?? 'crosshair'} className="h-6 w-6 text-[var(--accent-red)]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  {isEn ? 'FINAL SCORE' : '本局总分'}
                </span>
                {isNewPb && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white shadow-xs"
                    style={{
                      background: 'linear-gradient(90deg, var(--accent-teal), var(--accent-red))',
                    }}
                  >
                    <Trophy className="h-3 w-3" />
                    NEW PB!
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                <span className="font-mono-num text-4xl leading-none font-black tracking-tight text-[var(--text-primary)] sm:text-5xl">
                  {roundedScore.toLocaleString('en-US')}
                </span>
                {scoreDelta !== null ? (
                  <span
                    className="font-mono-num rounded-md px-2 py-0.5 text-xs font-bold"
                    style={{
                      background:
                        scoreDelta > 0
                          ? 'var(--accent-teal-soft)'
                          : scoreDelta < 0
                            ? 'var(--accent-red-soft)'
                            : 'var(--bg-subtle)',
                      color:
                        scoreDelta > 0
                          ? 'var(--accent-teal)'
                          : scoreDelta < 0
                            ? 'var(--accent-red)'
                            : 'var(--text-secondary)',
                    }}
                  >
                    {scoreDelta > 0
                      ? `+${scoreDelta}`
                      : scoreDelta === 0
                        ? isEn
                          ? 'Tied'
                          : '持平'
                        : `${scoreDelta}`}{' '}
                    vs PB ({roundedPrev?.toLocaleString('en-US')})
                  </span>
                ) : (
                  <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                    {isEn ? 'First recorded run' : '该项目首次纪录'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)]/90 px-4 py-2.5 backdrop-blur-xs">
            <div className="text-right">
              <div className="text-[10px] text-[var(--text-muted)]">
                {isTracking ? (isEn ? 'On-Target' : '贴靶率') : isEn ? 'Accuracy' : '命中率'}
              </div>
              <div className="font-mono-num text-xl font-extrabold text-[var(--accent-teal)]">
                {(isTracking ? run.trackingPct : run.accuracyPct).toFixed(1)}%
              </div>
            </div>
            <div className="h-8 w-px bg-[var(--border-main)]" />
            <div className="text-right">
              <div className="text-[10px] text-[var(--text-muted)]">
                {isEn ? 'Sens Verdict' : '灵敏度状态'}
              </div>
              <div
                className="mt-0.5 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold"
                style={{
                  background: verdictMeta.bg,
                  color: verdictMeta.color,
                  borderColor: verdictMeta.border,
                }}
              >
                {verdictLabel}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] px-3.5 py-2.5 shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--text-muted)]">
              <span className="truncate">{item.label}</span>
              {item.icon}
            </div>
            <div
              className="font-mono-num mt-1 text-lg font-bold tracking-tight"
              style={{ color: item.accent ?? 'var(--text-primary)' }}
            >
              {item.value}
            </div>
            {item.sub && (
              <div className="mt-0.5 truncate text-[10px] text-[var(--text-secondary)]">{item.sub}</div>
            )}
          </div>
        ))}
      </div>

      {/* v6.0 Pre-Aim Angle Breakdown & Weak-Angle Focus Drill */}
      {run.preaimAngles && run.preaimAngles.length > 0 && (
        <PreaimAngleBreakdownSection
          angles={run.preaimAngles}
          routeId={run.preaimRouteId ?? 'ascent-a-main'}
          counterFiredTotal={run.preaimCounterFired ?? 0}
          isEn={isEn}
          onDrillWeakPreaimAngles={onDrillWeakPreaimAngles}
        />
      )}

      {/* Main Analytics Row: 2D Target Card / Polar Scatter + Balance Bar & Velocity Sparkline */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5 lg:col-span-5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Crosshair className="h-3.5 w-3.5 text-[var(--accent-red)]" />
              {isBotTarget && scatterMode === 'humanoid'
                ? isEn
                  ? 'Humanoid Headbox 2D Card'
                  : '人形头肩 2D 落点靶纸'
                : isEn
                  ? '2D Aim Error Scatter'
                  : '2D 瞄准误差分布'}
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              {isBotTarget && (
                <div className="inline-flex rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)] p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    data-testid="scatter-mode-humanoid"
                    onClick={() => setScatterMode('humanoid')}
                    className={`cursor-pointer rounded-md px-2 py-0.5 transition ${
                      scatterMode === 'humanoid'
                        ? 'bg-[var(--bg-dark)] text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isEn ? 'Headbox' : '人形靶纸'}
                  </button>
                  <button
                    type="button"
                    data-testid="scatter-mode-polar"
                    onClick={() => setScatterMode('polar')}
                    className={`cursor-pointer rounded-md px-2 py-0.5 transition ${
                      scatterMode === 'polar'
                        ? 'bg-[var(--bg-dark)] text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isEn ? 'Polar' : '极坐标'}
                  </button>
                </div>
              )}

              {canInspect3dScatter && onInspect3dScatter && (
                <button
                  type="button"
                  onClick={onInspect3dScatter}
                  className="cursor-pointer rounded-md border border-[var(--accent-teal)] bg-[var(--accent-teal-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-teal)] transition hover:brightness-95"
                >
                  {tr(effectiveLang, 'hud.inspect3dScatter')}
                </button>
              )}
            </div>
          </div>

          {isBotTarget && scatterMode === 'humanoid' ? (
            <HumanoidTargetCard
              offsets={run.missOffsets}
              compacted={Boolean(run.samplesCompacted)}
              isEn={isEn}
            />
          ) : (
            <AimScatterPlot
              offsets={run.missOffsets}
              isTracking={isTracking}
              compacted={Boolean(run.samplesCompacted)}
              isEn={isEn}
            />
          )}
        </div>

        <div className="flex flex-col gap-3.5 lg:col-span-7">
          <DualBalanceBar
            undershootRate={run.undershootRate}
            overshootRate={run.overshootRate}
            isEn={isEn}
          />

          <VelocitySparkline
            samples={run.velocitySamples}
            durationSec={run.durationSec}
            compacted={Boolean(run.samplesCompacted)}
            isEn={isEn}
          />

          {/* Smart Sensitivity Diagnosis Card */}
          <div
            className="rounded-xl border p-3.5"
            style={{
              background: 'var(--bg-card)',
              borderColor: verdictMeta.border,
            }}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full border px-2 py-0.5 text-[10px] font-bold"
                    style={{
                      background: verdictMeta.bg,
                      color: verdictMeta.color,
                      borderColor: verdictMeta.border,
                    }}
                  >
                    {verdictLabel}
                  </span>
                  <h4 className="text-sm font-bold text-[var(--text-primary)]">
                    {localizedDiag.headline}
                  </h4>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {localizedDiag.detail}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-[10px] text-[var(--text-muted)]">
                  {isEn ? 'Confidence' : '诊断置信度'}
                </div>
                <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                  {Math.round(clamp(diag.confidence, 0, 1) * 100)}%
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)]/60 px-3 py-2">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    {isEn ? 'Current Sens' : '当前灵敏度'}
                  </span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {formatSens(run.sensitivity, run.gameId)}
                  </span>
                  <span className="font-mono-num ml-1 text-[10px] text-[var(--text-muted)]">
                    ({run.cm360.toFixed(1)} cm/360°)
                  </span>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <div>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    {isEn ? 'Suggested Sens' : '推荐灵敏度'}
                  </span>
                  <span
                    className="font-mono-num font-bold"
                    style={{ color: canApplySuggestion ? verdictMeta.color : 'var(--accent-teal)' }}
                  >
                    {formatSens(diag.suggestedSens, run.gameId)}
                  </span>
                  <span className="font-mono-num ml-1 text-[10px] text-[var(--text-muted)]">
                    ({suggestedCm360.toFixed(1)} cm/360°
                    {canApplySuggestion
                      ? ` · ${sensDiffPct > 0 ? '+' : ''}${sensDiffPct.toFixed(1)}%`
                      : ''}
                    )
                  </span>
                </div>
              </div>

              {canApplySuggestion && (
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={appliedSens}
                  className={
                    appliedSens
                      ? 'inline-flex items-center gap-1 rounded-lg border border-[var(--accent-teal)] bg-[var(--accent-teal-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-teal)]'
                      : 'ms-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs'
                  }
                >
                  {appliedSens ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {isEn
                        ? `Applied (${formatSens(diag.suggestedSens, run.gameId)})`
                        : `已应用 (${formatSens(diag.suggestedSens, run.gameId)})`}
                    </>
                  ) : isEn ? (
                    <>Apply Suggested ({formatSens(diag.suggestedSens, run.gameId)})</>
                  ) : (
                    <>应用推荐灵敏度 ({formatSens(diag.suggestedSens, run.gameId)})</>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2D mouse trajectory replay */}
      <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5">
        <button
          type="button"
          onClick={() => setReplayOpen((v) => !v)}
          aria-expanded={replayOpen}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Film className="h-3.5 w-3.5 text-[var(--accent-teal)]" />
            {tr(effectiveLang, 'replay.title')}
          </span>
          {replayOpen ? (
            <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          )}
        </button>
        {replayOpen && (
          <div className="mt-2.5">
            <ReplayViewer
              frames={run.replayFrames}
              durationSec={run.durationSec}
              replayCompacted={run.replayCompacted}
              lang={effectiveLang}
            />
          </div>
        )}
      </div>
    </ModalShell>
  );
}

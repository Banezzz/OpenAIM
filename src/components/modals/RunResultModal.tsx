import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Film,
  Flame,
  Info,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react';
import { GAME_PRESETS } from '../../core/defaults';
import { formatDurationClock } from '../../core/keyLabels';
import { tr } from '../../core/i18n';
import { calcCmPer360, formatSens, getYawForGame } from '../../core/sensitivity';
import { FULL_TELEMETRY_RUN_LIMIT } from '../../core/storage';
import type { AppLanguage, MissOffset, RunTelemetry, ScenarioConfig, SensitivityDiagnosis } from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { ReplayViewer } from './ReplayViewer';
import { ScenarioIcon } from '../common/ScenarioIcon';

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
  lang?: AppLanguage;
}

const VERDICT_META: Record<
  SensitivityDiagnosis['verdict'],
  { label: string; bg: string; color: string; border: string }
> = {
  too_fast: {
    label: '偏快',
    bg: 'var(--accent-red-soft)',
    color: 'var(--accent-red)',
    border: 'var(--accent-red-border)',
  },
  too_slow: {
    label: '偏慢',
    bg: 'rgba(245, 158, 11, 0.14)',
    color: 'var(--accent-amber)',
    border: 'rgba(245, 158, 11, 0.45)',
  },
  optimal: {
    label: '均衡',
    bg: 'var(--accent-teal-soft)',
    color: 'var(--accent-teal)',
    border: 'rgba(0, 185, 170, 0.45)',
  },
  insufficient_data: {
    label: '样本不足',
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

function AimScatterPlot({
  offsets,
  isTracking,
  compacted,
}: {
  offsets: MissOffset[];
  isTracking: boolean;
  compacted: boolean;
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
    const biasSource = misses.length > 0 ? misses : offsets;
    const meanX =
      biasSource.length > 0 ? biasSource.reduce((acc, o) => acc + o.dxDeg, 0) / biasSource.length : 0;
    const meanY =
      biasSource.length > 0 ? biasSource.reduce((acc, o) => acc + o.dyDeg, 0) / biasSource.length : 0;
    return {
      missesCount: misses.length,
      hitsCount: hits.length,
      headshotsCount: headshots.length,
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
    // Screen Y decreases upward so positive dyDeg renders above center.
    const y = cy - dyDeg * ratio * degToPx;
    return { x, y, clipped };
  };

  const biasPoint = toPoint(stats.meanX, stats.meanY);
  const hovered = hoveredIdx !== null ? offsets[hoveredIdx] ?? null : null;

  const biasHint = useMemo(() => {
    if (offsets.length === 0) return '暂无落点数据';
    const h = Math.abs(stats.meanX) < 0.12 ? '' : stats.meanX > 0 ? '偏右' : '偏左';
    const v = Math.abs(stats.meanY) < 0.12 ? '' : stats.meanY > 0 ? '偏上' : '偏下';
    if (!h && !v) return '整体居中';
    return `均值${h}${v}`;
  }, [offsets.length, stats.meanX, stats.meanY]);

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
            ? '散点明细已压缩归档'
            : isTracking
              ? '纯跟枪模式无离散开火落点'
              : '本局暂无有效射击落点记录'}
        </p>
        {compacted ? (
          <div className="mt-2 inline-flex items-start gap-1.5 rounded-lg border border-[var(--accent-teal)]/35 bg-[var(--accent-teal-soft)]/70 px-2.5 py-1.5 text-left text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" />
            <span>
              历史较早记录（&gt;{FULL_TELEMETRY_RUN_LIMIT} 局）已自动压缩散点与速度曲线以节省本地存储，汇总 KPI 完整保留。
            </span>
          </div>
        ) : (
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {isTracking
              ? '请结合贴靶率、过冲/欠冲平衡条与角速度曲线分析'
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
          aria-label="瞄准误差 2D 极坐标散点图"
        >
          {/* Outer subtle polar backdrop */}
          <circle
            cx={cx}
            cy={cy}
            r={maxRingPx + 12}
            fill="var(--bg-subtle)"
            fillOpacity={0.5}
            stroke="var(--border-main)"
            strokeWidth={1}
          />

          {/* Concentric rings: 4°, 2°, 1° */}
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
                fill="var(--text-muted)"
                className="font-mono-num"
              >
                {deg}°
              </text>
            </g>
          ))}

          {/* Crosshair axis lines */}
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

          {/* Cardinal labels */}
          <text x={cx} y={11} textAnchor="middle" fontSize={8.5} fill="var(--text-muted)">
            上 +
          </text>
          <text x={cx} y={size - 3} textAnchor="middle" fontSize={8.5} fill="var(--text-muted)">
            下 -
          </text>
          <text x={5} y={cy - 4} textAnchor="start" fontSize={8.5} fill="var(--text-muted)">
            左 -
          </text>
          <text x={size - 5} y={cy - 4} textAnchor="end" fontSize={8.5} fill="var(--text-muted)">
            右 +
          </text>

          {/* Center origin dot */}
          <circle cx={cx} cy={cy} r={2} fill="var(--text-secondary)" opacity={0.7} />

          {/* Shot scatter dots */}
          {offsets.map((offset, idx) => {
            const pt = toPoint(offset.dxDeg, offset.dyDeg);
            const isHovered = hoveredIdx === idx;
            const isHead = offset.hit && Boolean(offset.headshot);
            const fill = isHead
              ? '#FBBF24'
              : offset.hit
                ? 'var(--accent-teal)'
                : 'var(--accent-red)';
            const stroke = isHead ? '#22D3EE' : 'var(--bg-card)';
            const radius = isHovered ? 5.2 : isHead ? 3.8 : offset.hit ? 3.1 : 3.2;

            return (
              <circle
                key={`${idx}-${offset.dxDeg.toFixed(2)}-${offset.dyDeg.toFixed(2)}`}
                cx={pt.x}
                cy={pt.y}
                r={radius}
                fill={pt.clipped ? 'none' : fill}
                fillOpacity={isHovered ? 1 : offset.hit ? 0.88 : 0.78}
                stroke={pt.clipped ? fill : stroke}
                strokeWidth={pt.clipped ? 1.8 : isHovered ? 1.6 : isHead ? 1.2 : 0.8}
                className="cursor-pointer transition-all duration-100"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}

          {/* Mean bias vector + crosshair */}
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
              {hovered.hit ? (hovered.headshot ? '爆头命中' : '躯干/目标命中') : '脱靶'}
            </div>
            <div className="font-mono-num text-[var(--text-secondary)]">
              X {formatSignedDeg(hovered.dxDeg)} · Y {formatSignedDeg(hovered.dyDeg)}
            </div>
          </div>
        )}
      </div>

      {/* Legend & mean bias summary */}
      <div className="mt-2.5 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-2.5 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-2.5 text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-teal)]" />
            命中 <span className="font-mono-num font-semibold text-[var(--text-primary)]">{stats.hitsCount}</span>
          </span>
          {stats.headshotsCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full border border-[#22D3EE] bg-[#FBBF24]" />
              爆头{' '}
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">{stats.headshotsCount}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-red)]" />
            脱靶 <span className="font-mono-num font-semibold text-[var(--text-primary)]">{stats.missesCount}</span>
          </span>
        </div>
        <span className="text-[10px] text-[var(--text-muted)]">{biasHint}</span>
      </div>

      <div className="mt-1.5 flex w-full items-center justify-between text-[11px] text-[var(--text-secondary)]">
        <span>{stats.usingMissesForBias ? '脱靶均值十字偏移' : '弹着点均值十字偏移'}</span>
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
}: {
  undershootRate: number;
  overshootRate: number;
}): React.ReactElement {
  const underPct = clamp(undershootRate * 100, 0, 100);
  const overPct = clamp(overshootRate * 100, 0, 100);
  const diff = overPct - underPct;

  const badgeText =
    Math.abs(diff) < 6
      ? '分布均衡'
      : diff > 0
        ? `偏向过冲 +${diff.toFixed(0)}%`
        : `偏向欠冲 +${Math.abs(diff).toFixed(0)}%`;

  const badgeStyle =
    Math.abs(diff) < 6
      ? { background: 'var(--accent-teal-soft)', color: 'var(--accent-teal)' }
      : diff > 0
        ? { background: 'var(--accent-red-soft)', color: 'var(--accent-red)' }
        : { background: 'rgba(245, 158, 11, 0.14)', color: 'var(--accent-amber)' };

  return (
    <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">欠冲 / 过冲平衡</span>
        <span
          className="rounded-full px-2 py-0.5 text-[10px] font-semibold font-mono-num"
          style={badgeStyle}
        >
          {badgeText}
        </span>
      </div>

      <div className="mb-1.5 flex items-baseline justify-between text-xs">
        <div className="flex items-baseline gap-1.5">
          <span className="font-medium text-[var(--accent-amber)]">欠冲率</span>
          <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
            {underPct.toFixed(1)}%
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
            {overPct.toFixed(1)}%
          </span>
          <span className="font-medium text-[var(--accent-red)]">过冲率</span>
        </div>
      </div>

      {/* Diverging horizontal balance bar from center */}
      <div className="relative flex h-3.5 w-full overflow-hidden rounded-full border border-[var(--border-main)] bg-[var(--bg-subtle)]">
        {/* Left half: undershoot growing right-to-left */}
        <div className="flex h-full w-1/2 justify-end">
          <div
            className="h-full rounded-l-full transition-all duration-300"
            style={{
              width: `${underPct}%`,
              background: 'linear-gradient(270deg, rgba(245, 158, 11, 0.95), rgba(245, 158, 11, 0.62))',
            }}
          />
        </div>
        {/* Right half: overshoot growing left-to-right */}
        <div className="flex h-full w-1/2 justify-start">
          <div
            className="h-full rounded-r-full transition-all duration-300"
            style={{
              width: `${overPct}%`,
              background: 'linear-gradient(90deg, var(--accent-red), rgba(255, 70, 85, 0.62))',
            }}
          />
        </div>
        {/* Center balance marker */}
        <div
          className="absolute top-0 bottom-0 left-1/2 w-[2px] -translate-x-1/2 bg-[var(--text-primary)]"
          title="均衡中轴"
        />
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
        <span>← 拉枪偏短（灵敏度偏慢）</span>
        <span className="font-mono-num">中轴</span>
        <span>拉过目标（灵敏度偏快）→</span>
      </div>
    </div>
  );
}

function VelocitySparkline({
  samples,
  durationSec,
  compacted,
}: {
  samples: number[];
  durationSec: number;
  compacted: boolean;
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
            鼠标角速度曲线 (deg/s)
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">
            {compacted ? '已压缩归档' : '样本不足'}
          </span>
        </div>
        {compacted ? (
          <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-[var(--accent-teal)]/35 bg-[var(--accent-teal-soft)]/70 px-3 py-2.5 text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" />
            <span>
              历史较早记录（&gt;{FULL_TELEMETRY_RUN_LIMIT} 局）已自动压缩散点与速度曲线以节省本地存储，汇总 KPI 完整保留。
            </span>
          </div>
        ) : (
          <div className="mt-3 flex h-16 items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/45 text-[11px] text-[var(--text-muted)]">
            暂无足够的角速度采样点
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
          鼠标角速度曲线 (deg/s)
        </span>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-[var(--text-secondary)]">
            均值{' '}
            <strong className="font-mono-num text-[var(--accent-teal)]">
              {Math.round(summary.avg)}°/s
            </strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            峰值{' '}
            <strong className="font-mono-num text-[var(--accent-red)]">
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
          aria-label="鼠标角速度变化曲线"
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

          {/* Gridlines */}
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
                  fill="var(--text-muted)"
                  className="font-mono-num"
                >
                  {Math.round(val)}
                </text>
              </g>
            );
          })}

          {/* Average reference line */}
          <line
            x1={padL}
            y1={avgY}
            x2={width - padR}
            y2={avgY}
            stroke="var(--accent-teal)"
            strokeWidth={1}
            strokeOpacity={0.65}
            strokeDasharray="4 3"
          />

          {/* Area & sparkline */}
          <path d={areaPath} fill="url(#msVelocityGrad)" />
          <polyline
            points={linePoints}
            fill="none"
            stroke="var(--accent-teal)"
            strokeWidth={1.8}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Peak dot */}
          <circle cx={peakX} cy={peakY} r={3} fill="var(--accent-red)" stroke="var(--bg-card)" strokeWidth={1} />

          {/* Hover indicator */}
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
                fill="var(--accent-teal)"
                stroke="var(--bg-card)"
                strokeWidth={1.4}
              />
            </g>
          )}

          {/* X-axis endpoints */}
          <text x={padL} y={height - 4} fontSize={8.5} fill="var(--text-muted)" className="font-mono-num">
            0s
          </text>
          <text
            x={padL + plotW / 2}
            y={height - 4}
            textAnchor="middle"
            fontSize={8.5}
            fill="var(--text-muted)"
            className="font-mono-num"
          >
            {(durationSec / 2).toFixed(0)}s
          </text>
          <text
            x={width - padR}
            y={height - 4}
            textAnchor="end"
            fontSize={8.5}
            fill="var(--text-muted)"
            className="font-mono-num"
          >
            {durationSec.toFixed(0)}s
          </text>
        </svg>

        {activeVal !== null && activeSec !== null && (
          <div className="pointer-events-none absolute top-0.5 right-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-card)]/95 px-2 py-0.5 text-[10px] font-mono-num text-[var(--text-primary)] shadow-xs">
            {activeSec}s · {Math.round(activeVal)}°/s
          </div>
        )}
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
  lang,
}: RunResultModalProps & { run: RunTelemetry }): React.ReactElement {
  const isEn = lang === 'en-US';
  const [appliedSens, setAppliedSens] = useState(false);
  const hasReplay = (run.replayFrames?.length ?? 0) > 2;
  const [replayOpen, setReplayOpen] = useState(hasReplay);

  useEffect(() => {
    setReplayOpen(hasReplay);
  }, [run.id, hasReplay]);

  useEffect(() => {
    setAppliedSens(false);
  }, [run.id]);

  const isTracking = run.scoringMode === 'tracking';
  const isBot = scenario?.targetShape === 'bot' || run.headshots > 0 || run.headshotPct > 0;
  const gamePreset = GAME_PRESETS[run.gameId];
  const roundedScore = Math.round(run.score);
  const roundedPrev = previousBestScore !== null ? Math.round(previousBestScore) : null;
  const isNewPb = roundedPrev === null ? roundedScore > 0 : roundedScore > roundedPrev;
  const scoreDelta = roundedPrev !== null ? roundedScore - roundedPrev : null;

  const diag = run.diagnosis;
  const verdictMeta = VERDICT_META[diag.verdict];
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
      label: '有效贴靶率',
      value: `${run.trackingPct.toFixed(1)}%`,
      sub: `贴靶 ${run.onTargetSec.toFixed(1)}s / ${run.durationSec.toFixed(0)}s`,
      accent: 'var(--accent-teal)',
      icon: <Target className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
    });
  } else {
    kpis.push({
      label: '命中率',
      value: `${run.accuracyPct.toFixed(1)}%`,
      sub: `${run.hits} 命中 / ${run.shots} 开火`,
      accent: 'var(--accent-teal)',
      icon: <Crosshair className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
    });
  }

  if (isBot && !isTracking) {
    kpis.push({
      label: '爆头率',
      value: `${run.headshotPct.toFixed(1)}%`,
      sub: `${run.headshots} 次爆头`,
      accent: '#F59E0B',
      icon: <Sparkles className="h-3.5 w-3.5 text-[var(--accent-amber)]" />,
    });
  }

  kpis.push({
    label: isTracking ? '击杀 / 贴靶' : '命中 / 开火 / 击杀',
    value: isTracking ? `${run.kills} 击杀` : `${run.hits} / ${run.shots} / ${run.kills}`,
    sub: isTracking ? `命中率 ${run.accuracyPct.toFixed(1)}%` : `有效击杀 ${run.kills} 个目标`,
    icon: <Target className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
  });

  if (run.avgReactionMs > 0 || !isTracking) {
    const ttkSub =
      run.avgTtkMs > 0 && Math.abs(run.avgTtkMs - run.avgReactionMs) > 12
        ? `TTK ${Math.round(run.avgTtkMs)} ms · 最快 ${run.bestReactionMs > 0 ? Math.round(run.bestReactionMs) : '--'} ms`
        : run.bestReactionMs > 0
          ? `最快 ${Math.round(run.bestReactionMs)} ms`
          : '暂无单次最快记录';
    kpis.push({
      label: '平均反应 / TTK',
      value: run.avgReactionMs > 0 ? `${Math.round(run.avgReactionMs)} ms` : '--',
      sub: ttkSub,
      icon: <Timer className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
    });
  }

  kpis.push({
    label: '最高连击',
    value: `${run.maxStreak}`,
    sub: isTracking ? '连续击杀/锁定' : '连续命中峰值',
    icon: <Flame className="h-3.5 w-3.5 text-[var(--accent-red)]" />,
  });

  const pathUnmeasured = run.pathSampleCount === 0 || (isTracking && !run.pathSampleCount);
  kpis.push({
    label: '路径效率',
    value: pathUnmeasured ? '未测量' : `${(run.pathEfficiency * 100).toFixed(0)}%`,
    sub: pathUnmeasured
      ? '无有效拉枪路径样本'
      : run.pathEfficiency >= 0.85
        ? '拉枪轨迹干脆'
        : '存在多余弧线修正',
    icon: <Activity className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
  });

  if (showCounterStrafe) {
    kpis.push({
      label: '急停合格率',
      value: `${(run.counterStrafeRate * 100).toFixed(0)}%`,
      sub: '低速静止窗口开火占比',
      accent: run.counterStrafeRate >= 0.8 ? 'var(--accent-teal)' : 'var(--accent-amber)',
      icon: <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
    });
  }

  if (run.avgPreaimErrorDeg > 0) {
    kpis.push({
      label: '平均预瞄误差',
      value: `${run.avgPreaimErrorDeg.toFixed(2)}°`,
      sub: run.avgPreaimErrorDeg <= 1.5 ? '准星预放精准' : '出掩体前可收紧预瞄',
      icon: <Crosshair className="h-3.5 w-3.5 text-[var(--accent-amber)]" />,
    });
  }

  if (run.flashesTotal > 0) {
    const dodgePct = (run.flashesDodged / run.flashesTotal) * 100;
    kpis.push({
      label: '背闪成功',
      value: `${run.flashesDodged} / ${run.flashesTotal}`,
      sub: `背闪率 ${dodgePct.toFixed(0)}%`,
      accent: dodgePct >= 70 ? 'var(--accent-teal)' : 'var(--accent-red)',
      icon: <Zap className="h-3.5 w-3.5 text-[var(--accent-amber)]" />,
    });
  }

  const handleApply = () => {
    onApplySuggestedSens(diag.suggestedSens);
    setAppliedSens(true);
  };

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
            <span>{tr(lang, 'hud.inspect3dScatter')}</span>
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onRetry}
          className={
            nextStepLabel && onNextStep
              ? 'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]'
              : 'ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs'
          }
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {isEn ? 'Play Again (R)' : '再来一局 (R)'}
        </button>
        {nextStepLabel && onNextStep && (
          <button
            type="button"
            onClick={onNextStep}
            className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs"
          >
            <span>{nextStepLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  const headerRight = (
    <div className="hidden items-center gap-2 text-[11px] font-mono-num sm:flex">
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

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      eyebrow="POST-RUN TELEMETRY · 结算分析"
      title={run.scenarioName}
      subtitle={`${gamePreset.name} · ${run.dpi} DPI · eDPI ${Math.round(run.edpi)} · 用时 ${formatDurationClock(run.durationSec)}${run.peripheralTag ? ` · ${run.peripheralTag}` : ''}`}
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
                  本局总分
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
                  {roundedScore.toLocaleString()}
                </span>
                {scoreDelta !== null ? (
                  <span
                    className="rounded-md px-2 py-0.5 text-xs font-bold font-mono-num"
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
                    {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta === 0 ? '持平' : `${scoreDelta}`} vs PB (
                    {roundedPrev?.toLocaleString()})
                  </span>
                ) : (
                  <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                    该项目首次纪录
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)]/90 px-4 py-2.5 backdrop-blur-xs">
            <div className="text-right">
              <div className="text-[10px] text-[var(--text-muted)]">
                {isTracking ? '贴靶率' : '命中率'}
              </div>
              <div className="font-mono-num text-xl font-extrabold text-[var(--accent-teal)]">
                {(isTracking ? run.trackingPct : run.accuracyPct).toFixed(1)}%
              </div>
            </div>
            <div className="h-8 w-px bg-[var(--border-main)]" />
            <div className="text-right">
              <div className="text-[10px] text-[var(--text-muted)]">灵敏度状态</div>
              <div
                className="mt-0.5 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold"
                style={{
                  background: verdictMeta.bg,
                  color: verdictMeta.color,
                  borderColor: verdictMeta.border,
                }}
              >
                {verdictMeta.label}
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

      {/* Main Analytics Row: 2D Scatter + Balance Bar & Velocity Sparkline */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5 lg:col-span-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Crosshair className="h-3.5 w-3.5 text-[var(--accent-red)]" />
              {isEn ? '2D Aim Error Scatter' : '2D 瞄准误差分布'}
            </span>
            <div className="flex items-center gap-2">
              {canInspect3dScatter && onInspect3dScatter && (
                <button
                  type="button"
                  onClick={onInspect3dScatter}
                  className="cursor-pointer rounded-md border border-[var(--accent-teal)] bg-[var(--accent-teal-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-teal)] transition hover:brightness-95"
                >
                  {tr(lang, 'hud.inspect3dScatter')}
                </button>
              )}
              <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                {isEn ? 'Rings 1° / 2° / 4°' : '环距 1° / 2° / 4°'}
              </span>
            </div>
          </div>
          <AimScatterPlot
            offsets={run.missOffsets}
            isTracking={isTracking}
            compacted={Boolean(run.samplesCompacted)}
          />
        </div>

        <div className="flex flex-col gap-3.5 lg:col-span-7">
          <DualBalanceBar
            undershootRate={run.undershootRate}
            overshootRate={run.overshootRate}
          />

          <VelocitySparkline
            samples={run.velocitySamples}
            durationSec={run.durationSec}
            compacted={Boolean(run.samplesCompacted)}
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
                    {verdictMeta.label}
                  </span>
                  <h4 className="text-sm font-bold text-[var(--text-primary)]">{diag.headline}</h4>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{diag.detail}</p>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-[10px] text-[var(--text-muted)]">诊断置信度</div>
                <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                  {Math.round(clamp(diag.confidence, 0, 1) * 100)}%
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)]/60 px-3 py-2">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div>
                  <span className="block text-[10px] text-[var(--text-muted)]">当前灵敏度</span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {formatSens(run.sensitivity, run.gameId)}
                  </span>
                  <span className="font-mono-num ml-1 text-[10px] text-[var(--text-muted)]">
                    ({run.cm360.toFixed(1)} cm/360°)
                  </span>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <div>
                  <span className="block text-[10px] text-[var(--text-muted)]">推荐灵敏度</span>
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
                      已应用 ({formatSens(diag.suggestedSens, run.gameId)})
                    </>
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
            {tr(lang, 'replay.title')}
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
              lang={lang}
            />
          </div>
        )}
      </div>
    </ModalShell>
  );
}

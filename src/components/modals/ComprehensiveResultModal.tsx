import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Compass, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { summarizeComprehensiveRuns } from '../../core/analytics';
import { COMPREHENSIVE_SCENARIO_IDS, GAME_PRESETS } from '../../core/defaults';
import { calcCmPer360, calcEdpi, formatSens, getActiveSens, getYawForGame } from '../../core/sensitivity';
import type { AppSettings, RunTelemetry, SensitivityDiagnosis } from '../../core/types';
import { ModalShell } from '../common/ModalShell';

export interface ComprehensiveResultModalProps {
  open: boolean;
  runs: RunTelemetry[];
  settings: AppSettings;
  onClose: () => void;
  onRestart: () => void;
  onApplySuggestedSens: (sens: number) => void;
  onOpenTuner: () => void;
}

const DRILL_FALLBACK_NAMES: Record<string, string> = {
  'four-target': '四目标定位',
  'bot-tracking': '人物跟枪',
  'three-target': '三目标微调',
  'single-chain': '单球连击',
  'reaction-single': '反应单球',
};

const VERDICT_STYLE: Record<
  SensitivityDiagnosis['verdict'],
  { label: string; bg: string; color: string; border: string }
> = {
  too_fast: {
    label: '综合偏快',
    bg: 'var(--accent-red-soft)',
    color: 'var(--accent-red)',
    border: 'var(--accent-red-border)',
  },
  too_slow: {
    label: '综合偏慢',
    bg: 'rgba(245, 158, 11, 0.14)',
    color: 'var(--accent-amber)',
    border: 'rgba(245, 158, 11, 0.45)',
  },
  optimal: {
    label: '匹配均衡',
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getTierLabel(score: number): { rank: string; color: string } {
  if (score >= 90) return { rank: 'S+ 职业级', color: 'var(--accent-teal)' };
  if (score >= 80) return { rank: 'S 精英级', color: 'var(--accent-teal)' };
  if (score >= 68) return { rank: 'A 进阶稳定', color: '#3B82F6' };
  if (score >= 54) return { rank: 'B 良好成长', color: 'var(--accent-amber)' };
  return { rank: 'C 建议热身巩固', color: 'var(--accent-red)' };
}

function OverallScoreRing({ score }: { score: number }): React.ReactElement {
  const clamped = clamp(Math.round(score), 0, 100);
  const size = 186;
  const stroke = 13;
  const r = (size - stroke) / 2 - 6;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - clamped / 100);
  const tier = getTierLabel(clamped);

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative h-44 w-44">
        <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" role="img" aria-label={`综合评分 ${clamped}`}>
          <defs>
            <linearGradient id="msCompRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--accent-teal)" />
              <stop offset="100%" stopColor="var(--accent-red)" />
            </linearGradient>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r + 8}
            fill="none"
            stroke="var(--border-main)"
            strokeWidth={1}
            strokeDasharray="3 4"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--bg-subtle)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="url(#msCompRingGrad)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            综合评分
          </span>
          <span className="font-mono-num text-5xl leading-none font-black text-[var(--text-primary)]">
            {clamped}
          </span>
          <span className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">/ 100</span>
        </div>
      </div>
      <span
        className="mt-1 rounded-full border border-[var(--border-main)] bg-[var(--bg-subtle)] px-3 py-0.5 text-xs font-bold"
        style={{ color: tier.color }}
      >
        {tier.rank}
      </span>
    </div>
  );
}

function FourAxisRadar({
  clicking,
  tracking,
  micro,
  reaction,
}: {
  clicking: number;
  tracking: number;
  micro: number;
  reaction: number;
}): React.ReactElement {
  const size = 256;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 76;

  // Top, Right, Bottom, Left axes
  const axes = [
    { key: 'clicking', label: '静态定位', value: clamp(clicking, 0, 100), dx: 0, dy: -1, anchor: 'middle' as const, lx: 0, ly: -18 },
    { key: 'tracking', label: '持续跟枪', value: clamp(tracking, 0, 100), dx: 1, dy: 0, anchor: 'start' as const, lx: 12, ly: -3 },
    { key: 'micro', label: '精细微调', value: clamp(micro, 0, 100), dx: 0, dy: 1, anchor: 'middle' as const, lx: 0, ly: 17 },
    { key: 'reaction', label: '视觉反应', value: clamp(reaction, 0, 100), dx: -1, dy: 0, anchor: 'end' as const, lx: -12, ly: -3 },
  ];

  const diamondPoints = (ratio: number) =>
    axes.map((a) => `${(cx + a.dx * maxR * ratio).toFixed(1)},${(cy + a.dy * maxR * ratio).toFixed(1)}`).join(' ');

  const valuePoints = axes
    .map((a) => {
      const r = (Math.max(6, a.value) / 100) * maxR;
      return `${(cx + a.dx * r).toFixed(1)},${(cy + a.dy * r).toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto h-52 w-full max-w-[280px] select-none overflow-visible"
      role="img"
      aria-label="四维瞄准能力雷达图"
    >
      <defs>
        <linearGradient id="msRadarFill" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--accent-red)" stopOpacity={0.32} />
          <stop offset="100%" stopColor="var(--accent-teal)" stopOpacity={0.32} />
        </linearGradient>
      </defs>

      {/* Concentric diamond grid rings */}
      {[1, 0.75, 0.5, 0.25].map((ratio) => (
        <polygon
          key={ratio}
          points={diamondPoints(ratio)}
          fill={ratio === 1 ? 'var(--bg-subtle)' : 'none'}
          fillOpacity={ratio === 1 ? 0.45 : 0}
          stroke="var(--border-strong)"
          strokeOpacity={ratio === 1 ? 0.75 : 0.45}
          strokeWidth={ratio === 1 ? 1.1 : 0.85}
          strokeDasharray={ratio === 1 ? 'none' : '3 3'}
        />
      ))}

      {/* Axis spokes */}
      <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} stroke="var(--border-strong)" strokeWidth={1} />
      <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} stroke="var(--border-strong)" strokeWidth={1} />

      {/* Ring scale ticks on top axis */}
      {[50, 100].map((v) => (
        <text
          key={v}
          x={cx + 4}
          y={cy - (v / 100) * maxR + 9}
          fontSize={8}
          fill="var(--text-muted)"
          className="font-mono-num"
        >
          {v}
        </text>
      ))}

      {/* User polygon */}
      <polygon
        points={valuePoints}
        fill="url(#msRadarFill)"
        stroke="var(--accent-red)"
        strokeWidth={2}
        strokeLinejoin="round"
      />

      {/* Vertex points and labels */}
      {axes.map((a) => {
        const px = cx + a.dx * (Math.max(6, a.value) / 100) * maxR;
        const py = cy + a.dy * (Math.max(6, a.value) / 100) * maxR;
        const tx = cx + a.dx * maxR + a.lx;
        const ty = cy + a.dy * maxR + a.ly;
        return (
          <g key={a.key}>
            <circle cx={px} cy={py} r={4} fill="var(--accent-teal)" stroke="var(--bg-card)" strokeWidth={1.6} />
            <text
              x={tx}
              y={ty}
              textAnchor={a.anchor}
              fontSize={11}
              fontWeight={600}
              fill="var(--text-primary)"
            >
              {a.label}
            </text>
            <text
              x={tx}
              y={ty + 13}
              textAnchor={a.anchor}
              fontSize={10.5}
              fontWeight={700}
              fill="var(--accent-red)"
              className="font-mono-num"
            >
              {Math.round(a.value)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function ComprehensiveResultModal({
  open,
  runs,
  settings,
  onClose,
  onRestart,
  onApplySuggestedSens,
  onOpenTuner,
}: ComprehensiveResultModalProps): React.ReactElement | null {
  const [applied, setApplied] = useState(false);

  const runSignature = useMemo(() => runs.map((r) => r.id).join('|'), [runs]);
  useEffect(() => {
    setApplied(false);
  }, [runSignature]);

  const activeGame = settings.game.activeGame;
  const gamePreset = GAME_PRESETS[activeGame];
  const activeSens = getActiveSens(settings.game);
  const yaw = getYawForGame(activeGame, settings.game.customYaw);
  const dpi = settings.game.dpi;

  const summary = useMemo(() => summarizeComprehensiveRuns(runs, activeSens), [runs, activeSens]);

  const orderedRows = useMemo(() => {
    const map = new Map(runs.map((r) => [r.scenarioId, r]));
    const rows: Array<{
      index: number;
      scenarioId: string;
      name: string;
      run: RunTelemetry | null;
    }> = COMPREHENSIVE_SCENARIO_IDS.map((id, idx) => ({
      index: idx + 1,
      scenarioId: id,
      name: map.get(id)?.scenarioName ?? DRILL_FALLBACK_NAMES[id] ?? id,
      run: map.get(id) ?? null,
    }));
    // Append any extra non-standard runs if present
    const standardSet = new Set<string>(COMPREHENSIVE_SCENARIO_IDS);
    for (const r of runs) {
      if (!standardSet.has(r.scenarioId)) {
        rows.push({
          index: rows.length + 1,
          scenarioId: r.scenarioId,
          name: r.scenarioName,
          run: r,
        });
      }
    }
    return rows;
  }, [runs]);

  if (!open) return null;

  const diag = summary.diagnosis;
  const vStyle = VERDICT_STYLE[diag.verdict];
  const currentEdpi = calcEdpi(activeSens, dpi);
  const currentCm = calcCmPer360(activeSens, dpi, yaw);
  const recSens = diag.suggestedSens;
  const recEdpi = calcEdpi(recSens, dpi);
  const recCm = calcCmPer360(recSens, dpi, yaw);
  const deltaPct = activeSens > 0 ? ((recSens - activeSens) / activeSens) * 100 : 0;
  const confidencePct = Math.round(clamp(diag.confidence, 0, 1) * 100);
  const hasChange = diag.verdict === 'too_fast' || diag.verdict === 'too_slow';

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <button
        type="button"
        onClick={onClose}
        className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
      >
        关闭
      </button>
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onRestart}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重新进行 5 项测试
        </button>
        <button
          type="button"
          onClick={onOpenTuner}
          className="ms-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          进一步进行盲测调试 →
        </button>
      </div>
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      eyebrow="COMPREHENSIVE REPORT · 五项综合评估"
      title="综合测试分析报告"
      subtitle={`${gamePreset.name} · 当前灵敏度 ${formatSens(activeSens, activeGame)} · ${dpi} DPI · 已完成 ${runs.length}/5 项`}
      maxWidthClass="max-w-4xl"
      darkHeader
      footer={footer}
      bodyClassName="p-5 space-y-4"
    >
      {/* Top Hero: Score Ring + 4-Axis Radar + Key Averages */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)] md:col-span-4">
          <OverallScoreRing score={summary.overallScore} />
          <div className="mt-3 grid w-full grid-cols-2 gap-2 border-t border-[var(--border-main)] pt-3 text-center">
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">平均命中</div>
              <div className="font-mono-num text-sm font-bold text-[var(--accent-teal)]">
                {summary.avgAccuracy.toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">平均反应</div>
              <div className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                {summary.avgReactionMs > 0 ? `${Math.round(summary.avgReactionMs)} ms` : '--'}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)] md:col-span-8">
          <div className="mb-1 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Compass className="h-3.5 w-3.5 text-[var(--accent-red)]" />
              四维瞄准能力画像
            </span>
            <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
              平均路径效率 {(summary.avgEfficiency * 100).toFixed(0)}%
            </span>
          </div>

          <FourAxisRadar
            clicking={summary.clickingRating}
            tracking={summary.trackingRating}
            micro={summary.microRating}
            reaction={summary.reactionRating}
          />

          <div className="mt-1 grid grid-cols-4 gap-2 text-center">
            {[
              { label: '静态定位', val: summary.clickingRating, weight: '28%' },
              { label: '持续跟枪', val: summary.trackingRating, weight: '24%' },
              { label: '精细微调', val: summary.microRating, weight: '26%' },
              { label: '视觉反应', val: summary.reactionRating, weight: '22%' },
            ].map((dim) => (
              <div
                key={dim.label}
                className="rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-2 py-1.5"
              >
                <div className="text-[10px] text-[var(--text-muted)]">{dim.label}</div>
                <div className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                  {dim.val}
                </div>
                <div className="font-mono-num text-[9px] text-[var(--text-muted)]">权重 {dim.weight}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Combined Sensitivity Recommendation Card */}
      <div
        className="rounded-2xl border p-4 shadow-[var(--shadow-card)]"
        style={{
          background: 'linear-gradient(120deg, var(--bg-card) 0%, var(--bg-subtle) 100%)',
          borderColor: vStyle.border,
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                style={{ background: vStyle.bg, color: vStyle.color, borderColor: vStyle.border }}
              >
                <Sparkles className="h-3 w-3" />
                {vStyle.label}
              </span>
              <h3 className="text-base font-bold text-[var(--text-primary)]">{diag.headline}</h3>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{diag.detail}</p>
          </div>

          <div className="w-full min-w-[150px] sm:w-44">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-muted)]">推荐置信度</span>
              <span className="font-mono-num font-bold text-[var(--text-primary)]">{confidencePct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-card)] ring-1 ring-[var(--border-main)]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${confidencePct}%`,
                  background: 'linear-gradient(90deg, var(--accent-teal), var(--accent-red))',
                }}
              />
            </div>
            <div className="font-mono-num mt-1 flex justify-between text-[10px] text-[var(--text-muted)]">
              <span>过冲 {(summary.avgOvershoot * 100).toFixed(0)}%</span>
              <span>欠冲 {(summary.avgUndershoot * 100).toFixed(0)}%</span>
            </div>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-1 items-center gap-3 rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <div className="text-[10px] font-medium text-[var(--text-muted)]">当前配置</div>
            <div className="font-mono-num mt-0.5 text-xl font-extrabold text-[var(--text-primary)]">
              {formatSens(activeSens, activeGame)}
            </div>
            <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
              eDPI {Math.round(currentEdpi)} · {currentCm.toFixed(1)} cm/360°
            </div>
          </div>

          <div className="flex items-center justify-start gap-2 sm:col-span-1 sm:justify-center">
            <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" />
          </div>

          <div className="sm:col-span-4">
            <div className="flex items-center gap-2 text-[10px] font-medium text-[var(--text-muted)]">
              <span>综合推荐值</span>
              <span
                className="font-mono-num rounded px-1.5 py-0.5 font-bold"
                style={{ background: vStyle.bg, color: vStyle.color }}
              >
                {Math.abs(deltaPct) < 0.2 ? '0.0%' : `${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}%`}
              </span>
            </div>
            <div
              className="font-mono-num mt-0.5 text-xl font-extrabold"
              style={{ color: hasChange ? vStyle.color : 'var(--accent-teal)' }}
            >
              {formatSens(recSens, activeGame)}
            </div>
            <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
              eDPI {Math.round(recEdpi)} · {recCm.toFixed(1)} cm/360°
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-1.5 sm:col-span-3 sm:items-end">
            <button
              type="button"
              onClick={() => {
                onApplySuggestedSens(recSens);
                setApplied(true);
              }}
              disabled={runs.length === 0 || applied}
              className={
                applied
                  ? 'inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--accent-teal)] bg-[var(--accent-teal-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-teal)]'
                  : 'ms-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50'
              }
            >
              {applied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  已应用推荐值
                </>
              ) : (
                '一键应用推荐值'
              )}
            </button>
            <button
              type="button"
              onClick={onOpenTuner}
              className="cursor-pointer text-[11px] font-medium text-[var(--accent-red)] transition hover:underline"
            >
              进一步进行盲测调试 →
            </button>
          </div>
        </div>
      </div>

      {/* Per-item Breakdown Table */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-4 py-2.5">
          <span className="text-xs font-semibold text-[var(--text-primary)]">分项成绩明细 (5 项)</span>
          <span className="text-[11px] text-[var(--text-muted)]">过冲 / 欠冲用于加权计算综合灵敏度倍率</span>
        </div>
        <div className="ms-scroll overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-main)] text-[11px] text-[var(--text-muted)]">
                <th className="px-4 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">训练项目</th>
                <th className="px-3 py-2 text-right font-medium">总分</th>
                <th className="px-3 py-2 text-right font-medium">命中 / 贴靶</th>
                <th className="px-3 py-2 text-right font-medium">平均反应</th>
                <th className="px-3 py-2 text-right font-medium">过冲 / 欠冲</th>
                <th className="px-4 py-2 text-right font-medium">单项判定</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-main)]">
              {orderedRows.map((row) => {
                const r = row.run;
                if (!r) {
                  return (
                    <tr key={row.scenarioId} className="text-[var(--text-muted)]">
                      <td className="font-mono-num px-4 py-2.5">{row.index}</td>
                      <td className="px-3 py-2.5 font-medium">{row.name}</td>
                      <td colSpan={5} className="px-4 py-2.5 text-right text-[11px]">
                        未完成
                      </td>
                    </tr>
                  );
                }
                const isTrack = r.scoringMode === 'tracking';
                const rowVerdict = VERDICT_STYLE[r.diagnosis.verdict];
                return (
                  <tr key={row.scenarioId} className="transition hover:bg-[var(--bg-card-hover)]">
                    <td className="font-mono-num px-4 py-2.5 text-[var(--text-muted)]">{row.index}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[var(--text-primary)]">{row.name}</div>
                      <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                        {isTrack ? `贴靶 ${r.onTargetSec.toFixed(1)}s` : `${r.hits}/${r.shots} · ${r.kills} 击杀`}
                      </div>
                    </td>
                    <td className="font-mono-num px-3 py-2.5 text-right font-bold text-[var(--text-primary)]">
                      {Math.round(r.score).toLocaleString()}
                    </td>
                    <td className="font-mono-num px-3 py-2.5 text-right font-semibold text-[var(--accent-teal)]">
                      {isTrack ? `${r.trackingPct.toFixed(1)}%` : `${r.accuracyPct.toFixed(1)}%`}
                      <span className="ml-1 text-[10px] font-normal text-[var(--text-muted)]">
                        {isTrack ? '贴靶' : '命中'}
                      </span>
                    </td>
                    <td className="font-mono-num px-3 py-2.5 text-right text-[var(--text-secondary)]">
                      {r.avgReactionMs > 0 ? `${Math.round(r.avgReactionMs)} ms` : '--'}
                    </td>
                    <td className="font-mono-num px-3 py-2.5 text-right">
                      <span className="text-[var(--accent-red)]">{(r.overshootRate * 100).toFixed(0)}%</span>
                      <span className="mx-1 text-[var(--text-muted)]">/</span>
                      <span className="text-[var(--accent-amber)]">{(r.undershootRate * 100).toFixed(0)}%</span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className="inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          background: rowVerdict.bg,
                          color: rowVerdict.color,
                          borderColor: rowVerdict.border,
                        }}
                      >
                        {r.diagnosis.verdict === 'too_fast'
                          ? '偏快'
                          : r.diagnosis.verdict === 'too_slow'
                            ? '偏慢'
                            : r.diagnosis.verdict === 'optimal'
                              ? '均衡'
                              : '样本少'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </ModalShell>
  );
}

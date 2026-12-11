import type React from 'react';
import { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Crosshair,
  Hash,
  Play,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { localizeScenario } from '../../core/catalogI18n';
import { GAME_PRESETS } from '../../core/defaults';
import { formatTag } from '../../core/i18n';
import { formatSens } from '../../core/sensitivity';
import type { AppLanguage, GameId, RunTelemetry, ScenarioConfig } from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { ScenarioIcon } from '../common/ScenarioIcon';
import { CHART_STROKE, CHART_TEXT } from './chartInk';
import { resolveModalLang } from './modalLocale';

export interface TrendModalProps {
  open: boolean;
  lang?: AppLanguage;
  scenario: ScenarioConfig | null;
  history: RunTelemetry[];
  onClose: () => void;
  onInspectRun: (run: RunTelemetry) => void;
  onPlayScenario: (scenarioId: string) => void;
}

interface SensBucket {
  key: string;
  gameId: GameId;
  sens: number;
  sensLabel: string;
  avgCm360: number;
  count: number;
  avgScore: number;
  bestScore: number;
  avgAcc: number;
  avgOvershoot: number;
  avgUndershoot: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

function DualTrendChart({
  runs,
  isTracking,
  pbScore,
  isEn,
  onInspectRun,
}: {
  runs: RunTelemetry[];
  isTracking: boolean;
  pbScore: number;
  isEn: boolean;
  onInspectRun: (run: RunTelemetry) => void;
}): React.ReactElement {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const rateLabel = isEn
    ? isTracking
      ? 'On-Target %'
      : 'Accuracy %'
    : isTracking
      ? '贴靶率 %'
      : '命中率 %';

  const width = 740;
  const height = 216;
  const padL = 50;
  const padR = 46;
  const padT = 20;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { minScore, maxScore } = useMemo(() => {
    if (runs.length === 0) return { minScore: 0, maxScore: 100 };
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of runs) {
      if (r.score < lo) lo = r.score;
      if (r.score > hi) hi = r.score;
    }
    if (lo === hi) {
      const margin = Math.max(50, Math.round(hi * 0.16));
      return { minScore: Math.max(0, Math.floor(lo - margin)), maxScore: Math.ceil(hi + margin) };
    }
    const span = hi - lo;
    return {
      minScore: Math.max(0, Math.floor(lo - span * 0.14)),
      maxScore: Math.ceil(hi + span * 0.12),
    };
  }, [runs]);

  const getAcc = (r: RunTelemetry) => (isTracking ? r.trackingPct : r.accuracyPct);
  const getX = (i: number) =>
    runs.length === 1 ? padL + plotW / 2 : padL + (i / (runs.length - 1)) * plotW;
  const getScoreY = (score: number) =>
    padT + plotH - clamp((score - minScore) / Math.max(1, maxScore - minScore), 0, 1) * plotH;
  const getAccY = (acc: number) => padT + plotH - clamp(acc / 100, 0, 1) * plotH;

  const scorePoints = runs.map((r, i) => `${getX(i).toFixed(1)},${getScoreY(r.score).toFixed(1)}`).join(' ');
  const accPoints = runs.map((r, i) => `${getX(i).toFixed(1)},${getAccY(getAcc(r)).toFixed(1)}`).join(' ');
  const areaPath =
    runs.length > 1
      ? `M ${getX(0).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${runs
          .map((r, i) => `${getX(i).toFixed(1)} ${getScoreY(r.score).toFixed(1)}`)
          .join(' L ')} L ${getX(runs.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const pbY = getScoreY(pbScore);
  const hovered = hoverIdx !== null ? runs[hoverIdx] ?? null : null;

  return (
    <div className="rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[var(--text-primary)]">
            {isEn
              ? `Score & ${isTracking ? 'On-Target Rate' : 'Accuracy'} Trend`
              : `历史成绩与${isTracking ? '贴靶率' : '命中率'}双轴趋势`}
          </span>
          <span className="text-[10.5px] text-[var(--text-muted)]">{isEn ? 'Click any point to open that run' : '点击任意数据点查看当次结算报告'}</span>
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART_STROKE.red }} />
            {isEn ? 'Score' : '总分'}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART_STROKE.teal }} />
            {rateLabel}
          </span>
        </div>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full select-none" role="img" aria-label={isEn ? 'Dual-axis score trend for this drill' : '单项目双轴趋势折线图'}>
          <defs>
            <linearGradient id="msTrendScoreGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-red)" stopOpacity={0.25} />
              <stop offset="100%" stopColor="var(--accent-red)" stopOpacity={0.01} />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + plotH * (1 - t);
            const sVal = Math.round(minScore + (maxScore - minScore) * t);
            const aVal = Math.round(t * 100);
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="var(--border-main)"
                  strokeWidth={t === 0 ? 1.1 : 0.85}
                  strokeDasharray={t === 0 ? 'none' : '3 3'}
                />
                {(t === 0 || t === 0.5 || t === 1) && (
                  <>
                    <text
                      x={padL - 7}
                      y={y + 3}
                      textAnchor="end"
                      fontSize={9.5}
                      fill={CHART_TEXT.red}
                      className="font-mono-num"
                    >
                      {sVal}
                    </text>
                    <text
                      x={width - padR + 7}
                      y={y + 3}
                      textAnchor="start"
                      fontSize={9.5}
                      fill={CHART_TEXT.teal}
                      className="font-mono-num"
                    >
                      {aVal}%
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {/* PB reference line */}
          {runs.length > 1 && (
            <g pointerEvents="none">
              <line
                x1={padL}
                y1={pbY}
                x2={width - padR}
                y2={pbY}
                stroke={CHART_STROKE.amber}
                strokeWidth={1.2}
                strokeDasharray="5 3"
              />
              <text
                x={width - padR - 4}
                y={Math.max(padT + 9, pbY - 4)}
                textAnchor="end"
                fontSize={8.5}
                fontWeight={700}
                fill={CHART_TEXT.amber}
                className="font-mono-num"
              >
                PB {Math.round(pbScore)}
              </text>
            </g>
          )}

          {areaPath && <path d={areaPath} fill="url(#msTrendScoreGrad)" />}

          {runs.length > 1 && (
            <>
              <polyline
                points={accPoints}
                fill="none"
                stroke={CHART_STROKE.teal}
                strokeWidth={1.8}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <polyline
                points={scorePoints}
                fill="none"
                stroke={CHART_STROKE.red}
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Hover vertical guideline */}
          {hoverIdx !== null && runs[hoverIdx] && (
            <line
              x1={getX(hoverIdx)}
              y1={padT}
              x2={getX(hoverIdx)}
              y2={padT + plotH}
              stroke="var(--text-muted)"
              strokeWidth={1}
              strokeDasharray="2 2"
              pointerEvents="none"
            />
          )}

          {/* Interactive nodes */}
          {runs.map((r, i) => {
            const x = getX(i);
            const sy = getScoreY(r.score);
            const ay = getAccY(getAcc(r));
            const isHover = hoverIdx === i;
            const isPbPoint = Math.round(r.score) === Math.round(pbScore);
            return (
              <g
                key={r.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => onInspectRun(r)}
              >
                <rect
                  x={x - Math.max(9, plotW / Math.max(2, runs.length) / 2)}
                  y={padT}
                  width={Math.max(18, plotW / Math.max(1, runs.length))}
                  height={plotH}
                  fill="transparent"
                />
                <circle
                  cx={x}
                  cy={ay}
                  r={isHover ? 4.6 : 3}
                  fill={CHART_STROKE.teal}
                  stroke="var(--bg-card)"
                  strokeWidth={1.2}
                />
                <circle
                  cx={x}
                  cy={sy}
                  r={isHover ? 5.6 : isPbPoint ? 4.5 : 3.4}
                  fill={isPbPoint ? CHART_STROKE.amber : CHART_STROKE.red}
                  stroke="var(--bg-card)"
                  strokeWidth={1.4}
                />
              </g>
            );
          })}

          {/* X-axis labels */}
          <text x={padL} y={height - 6} fontSize={9} fill="var(--text-secondary)" className="font-mono-num">
            #1 ({formatShortTime(runs[0].timestamp)})
          </text>
          {runs.length > 2 && (
            <text
              x={padL + plotW / 2}
              y={height - 6}
              textAnchor="middle"
              fontSize={9}
              fill="var(--text-secondary)"
              className="font-mono-num"
            >
              #{Math.floor(runs.length / 2) + 1}
            </text>
          )}
          {runs.length > 1 && (
            <text
              x={width - padR}
              y={height - 6}
              textAnchor="end"
              fontSize={9}
              fill="var(--text-secondary)"
              className="font-mono-num"
            >
              #{runs.length} ({formatShortTime(runs[runs.length - 1].timestamp)})
            </text>
          )}
        </svg>

        {hovered && hoverIdx !== null && (
          <div className="pointer-events-none absolute top-1 left-14 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)]/96 px-3 py-2 text-[11px] shadow-md backdrop-blur-xs">
            <div className="flex items-center gap-2 font-mono-num text-[10px] text-[var(--text-muted)]">
              <span>{isEn ? `Run ${hoverIdx + 1}` : `第 ${hoverIdx + 1} 局`}</span>
              <span>·</span>
              <span>{formatShortTime(hovered.timestamp)}</span>
              <span>·</span>
              <span>{isEn ? 'Click to open results' : '点击打开结算'}</span>
            </div>
            <div className="font-mono-num mt-0.5 flex flex-wrap items-center gap-3">
              <span className="font-extrabold" style={{ color: CHART_TEXT.red }}>
                {Math.round(hovered.score).toLocaleString()} {isEn ? 'pts' : '分'}
              </span>
              <span className="font-bold" style={{ color: CHART_TEXT.teal }}>
                {getAcc(hovered).toFixed(1)}%{' '}
                {isEn ? (isTracking ? 'on target' : 'accuracy') : isTracking ? '贴靶' : '命中'}
              </span>
              <span className="text-[var(--text-secondary)]">
                Sens {formatSens(hovered.sensitivity, hovered.gameId)} ({hovered.cm360.toFixed(1)}cm)
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function TrendModal({
  open,
  lang,
  scenario,
  history,
  onClose,
  onInspectRun,
  onPlayScenario,
}: TrendModalProps): React.ReactElement | null {
  const scenarioRuns = useMemo(() => {
    if (!scenario) return [];
    return history
      .filter((r) => r.scenarioId === scenario.id)
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [history, scenario]);

  const isTracking = scenario?.scoringMode === 'tracking';

  const metrics = useMemo(() => {
    const count = scenarioRuns.length;
    if (count === 0) {
      return {
        count: 0,
        pbScore: 0,
        avgScore: 0,
        recent5Avg: 0,
        recentDelta: 0,
        avgAcc: 0,
      };
    }
    let pbScore = -Infinity;
    let scoreSum = 0;
    let accSum = 0;
    for (const r of scenarioRuns) {
      if (r.score > pbScore) pbScore = r.score;
      scoreSum += r.score;
      accSum += isTracking ? r.trackingPct : r.accuracyPct;
    }
    const avgScore = scoreSum / count;
    const recentSlice = scenarioRuns.slice(-5);
    const recent5Avg = recentSlice.reduce((acc, r) => acc + r.score, 0) / recentSlice.length;
    const recentDelta = recent5Avg - avgScore;
    return {
      count,
      pbScore,
      avgScore,
      recent5Avg,
      recentDelta,
      avgAcc: accSum / count,
    };
  }, [scenarioRuns, isTracking]);

  const sensBuckets = useMemo<SensBucket[]>(() => {
    if (scenarioRuns.length === 0) return [];
    const distinctGames = new Set(scenarioRuns.map((r) => r.gameId)).size;
    const map = new Map<string, RunTelemetry[]>();

    for (const r of scenarioRuns) {
      const label = formatSens(r.sensitivity, r.gameId);
      const key = distinctGames > 1 ? `${r.gameId}:${label}` : label;
      const arr = map.get(key);
      if (arr) arr.push(r);
      else map.set(key, [r]);
    }

    const buckets: SensBucket[] = [];
    for (const [key, list] of map.entries()) {
      const first = list[0];
      const count = list.length;
      const avgScore = list.reduce((a, r) => a + r.score, 0) / count;
      const bestScore = Math.max(...list.map((r) => r.score));
      const avgAcc =
        list.reduce((a, r) => a + (isTracking ? r.trackingPct : r.accuracyPct), 0) / count;
      const avgOvershoot = list.reduce((a, r) => a + r.overshootRate, 0) / count;
      const avgUndershoot = list.reduce((a, r) => a + r.undershootRate, 0) / count;
      const avgCm360 = list.reduce((a, r) => a + r.cm360, 0) / count;
      buckets.push({
        key,
        gameId: first.gameId,
        sens: first.sensitivity,
        sensLabel: formatSens(first.sensitivity, first.gameId),
        avgCm360,
        count,
        avgScore,
        bestScore,
        avgAcc,
        avgOvershoot,
        avgUndershoot,
      });
    }

    return buckets.sort((a, b) => b.avgScore - a.avgScore);
  }, [scenarioRuns, isTracking]);

  if (!open || !scenario) return null;

  const effectiveLang = resolveModalLang(lang);
  const isEn = effectiveLang === 'en-US';
  const scen = localizeScenario(scenario, effectiveLang);
  const tagText = scen.tags.map((tag) => formatTag(effectiveLang, tag)).join(' / ');
  const multiGame = new Set(scenarioRuns.map((r) => r.gameId)).size > 1;
  const maxBucketScore = Math.max(1, ...sensBuckets.map((b) => Math.max(b.avgScore, b.bestScore)));
  const bestBucketKey = sensBuckets[0]?.key ?? null;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <button
        type="button"
        onClick={onClose}
        className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
      >
        {isEn ? 'Close' : '关闭'}
      </button>
      <button
        type="button"
        onClick={() => onPlayScenario(scenario.id)}
        className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs"
      >
        <Play className="h-3.5 w-3.5 fill-current" />
        {isEn ? 'Play This Drill' : '开始训练此项目'}
      </button>
    </div>
  );

  const headerRight = (
    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10">
      <ScenarioIcon icon={scenario.icon} className="h-5 w-5 text-[var(--accent-red)]" />
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      lang={effectiveLang}
      eyebrow={isEn ? 'SCENARIO TREND' : 'SCENARIO TREND · 专项趋势分析'}
      title={scen.name}
      subtitle={`${scen.subtitle} · ${tagText}`}
      maxWidthClass="max-w-4xl"
      darkHeader
      headerRight={headerRight}
      footer={footer}
      bodyClassName="p-5 space-y-4"
    >
      {scenarioRuns.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)] px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-red-soft)] text-[var(--accent-red)]">
            <BarChart3 className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">
            {isEn ? `No runs recorded for "${scen.name}" yet` : `「${scen.name}」暂无历史趋势数据`}
          </h3>
          <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">
            {isEn
              ? `Finish at least one run to see your score and ${isTracking ? 'on-target rate' : 'accuracy'} over time, plus how you perform at each sensitivity.`
              : `完成至少 1 局训练后，这里会自动生成分数与${isTracking ? '贴靶率' : '命中率'}双轴趋势折线，并按不同灵敏度档位对比你的真实发挥。`}
          </p>
          <button
            type="button"
            onClick={() => onPlayScenario(scenario.id)}
            className="ms-btn-primary mt-4 inline-flex items-center gap-1.5 px-5 py-2 text-xs"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {isEn ? 'Play Your First Run' : '立即开打第一局'}
          </button>
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] px-3.5 py-2.5 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span>{isEn ? 'Best Score (PB)' : '最高分 (PB)'}</span>
                <Trophy className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
              </div>
              <div className="font-mono-num mt-1 text-xl font-black text-[var(--text-primary)]">
                {Math.round(metrics.pbScore).toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] px-3.5 py-2.5 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span>{isEn ? 'All-Time Average' : '历史平均分'}</span>
                <BarChart3 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-[var(--text-primary)]">
                {Math.round(metrics.avgScore).toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] px-3.5 py-2.5 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span>{isEn ? 'Last 5 Average' : '近 5 局均值'}</span>
                {metrics.recentDelta >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5 text-[var(--accent-teal)]" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5 text-[var(--accent-red)]" />
                )}
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono-num text-xl font-extrabold text-[var(--text-primary)]">
                  {Math.round(metrics.recent5Avg).toLocaleString()}
                </span>
                {metrics.count > 1 && (
                  <span
                    className="font-mono-num text-[10.5px] font-bold"
                    style={{
                      color:
                        metrics.recentDelta > 0.5
                          ? CHART_TEXT.teal
                          : metrics.recentDelta < -0.5
                            ? CHART_TEXT.red
                            : 'var(--text-muted)',
                    }}
                  >
                    {metrics.recentDelta > 0.5
                      ? `▲+${Math.round(metrics.recentDelta)}`
                      : metrics.recentDelta < -0.5
                        ? `▼${Math.round(metrics.recentDelta)}`
                        : '—'}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] px-3.5 py-2.5 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span>
                  {isEn
                    ? `Average ${isTracking ? 'On-Target' : 'Accuracy'}`
                    : `平均${isTracking ? '贴靶率' : '命中率'}`}
                </span>
                <Crosshair className="h-3.5 w-3.5 text-[var(--accent-teal)]" />
              </div>
              <div className="font-mono-num mt-1 text-xl font-extrabold" style={{ color: CHART_TEXT.teal }}>
                {metrics.avgAcc.toFixed(1)}%
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] px-3.5 py-2.5 shadow-[var(--shadow-card)] sm:col-span-1">
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span>{isEn ? 'Total Runs' : '累计局数'}</span>
                <Hash className="h-3.5 w-3.5 text-[var(--accent-red)]" />
              </div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-[var(--text-primary)]">
                {metrics.count}
              </div>
            </div>
          </div>

          {/* Dual-series Trend Chart */}
          <DualTrendChart
            runs={scenarioRuns}
            isTracking={Boolean(isTracking)}
            pbScore={metrics.pbScore}
            isEn={isEn}
            onInspectRun={onInspectRun}
          />

          {/* Sensitivity Performance Comparison Table & Bar Chart */}
          <div className="overflow-hidden rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[var(--accent-teal)]" />
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {isEn ? 'Performance by Sensitivity (Sorted by Average)' : '不同灵敏度实战表现对比（按均分排序）'}
                </span>
              </div>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                {isEn
                  ? `${sensBuckets.length} ${sensBuckets.length === 1 ? 'sensitivity' : 'sensitivities'}`
                  : `共 ${sensBuckets.length} 个灵敏度档位`}
              </span>
            </div>

            <div className="ms-scroll overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-main)] text-[11px] text-[var(--text-muted)]">
                    <th className="px-4 py-2 font-medium">{isEn ? 'Sens / cm360' : '灵敏度 / cm360'}</th>
                    <th className="px-3 py-2 text-center font-medium">{isEn ? 'Runs' : '局数'}</th>
                    <th className="w-44 px-3 py-2 font-medium">{isEn ? 'Average (marker = best)' : '均分表现对比（虚线为最高分）'}</th>
                    <th className="px-3 py-2 text-right font-medium">{isEn ? 'Average' : '平均分'}</th>
                    <th className="px-3 py-2 text-right font-medium">{isEn ? 'Best' : '最高分'}</th>
                    <th className="px-3 py-2 text-right font-medium">
                      {isEn
                        ? isTracking
                          ? 'On-Target'
                          : 'Accuracy'
                        : isTracking
                          ? '平均贴靶'
                          : '平均命中'}
                    </th>
                    <th className="px-4 py-2 text-right font-medium">{isEn ? 'Over / Under' : '过冲 / 欠冲'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-main)]">
                  {sensBuckets.map((b) => {
                    const isBest = b.key === bestBucketKey && sensBuckets.length > 1;
                    const avgPct = clamp((b.avgScore / maxBucketScore) * 100, 4, 100);
                    const bestPct = clamp((b.bestScore / maxBucketScore) * 100, 4, 100);
                    return (
                      <tr
                        key={b.key}
                        className="transition hover:bg-[var(--bg-card-hover)]"
                        style={isBest ? { background: 'var(--accent-teal-soft)' } : undefined}
                      >
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <div className="flex items-center gap-1.5">
                            {multiGame && (
                              <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--text-secondary)]">
                                {GAME_PRESETS[b.gameId]?.shortName ?? b.gameId}
                              </span>
                            )}
                            <span className="font-mono-num text-sm font-extrabold text-[var(--text-primary)]">
                              {b.sensLabel}
                            </span>
                            {isBest && (
                              <span className="rounded-full border border-current bg-[var(--bg-card)] px-1.5 py-0.5 text-[9px] font-bold" style={{ color: CHART_TEXT.teal }}>
                                {isEn ? 'Best Avg' : '最佳均分'}
                              </span>
                            )}
                          </div>
                          <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                            {b.avgCm360.toFixed(1)} cm/360°
                          </div>
                        </td>
                        <td className="font-mono-num px-3 py-2.5 text-center font-semibold text-[var(--text-secondary)]">
                          {b.count}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="relative h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)] ring-1 ring-[var(--border-main)]">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${avgPct}%`,
                                background: isBest ? CHART_STROKE.teal : CHART_STROKE.red,
                              }}
                            />
                            <div
                              className="absolute top-0 bottom-0 w-[2px]"
                              style={{
                                left: `calc(${bestPct}% - 1px)`,
                                background: CHART_STROKE.amber,
                              }}
                              title={`${isEn ? 'Best' : '最高分'} ${Math.round(b.bestScore)}`}
                            />
                          </div>
                        </td>
                        <td className="font-mono-num px-3 py-2.5 text-right font-extrabold text-[var(--text-primary)]">
                          {Math.round(b.avgScore).toLocaleString()}
                        </td>
                        <td className="font-mono-num px-3 py-2.5 text-right font-semibold" style={{ color: CHART_TEXT.amber }}>
                          {Math.round(b.bestScore).toLocaleString()}
                        </td>
                        <td className="font-mono-num px-3 py-2.5 text-right font-bold" style={{ color: CHART_TEXT.teal }}>
                          {b.avgAcc.toFixed(1)}%
                        </td>
                        <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-right">
                          <span style={{ color: CHART_TEXT.red }}>
                            {(b.avgOvershoot * 100).toFixed(0)}%
                          </span>
                          <span className="mx-1 text-[var(--text-muted)]">/</span>
                          <span style={{ color: CHART_TEXT.amber }}>
                            {(b.avgUndershoot * 100).toFixed(0)}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </ModalShell>
  );
}

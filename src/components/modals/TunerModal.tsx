import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  Lock,
  MousePointerClick,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { localizeScenario, localizeScenarioName } from '../../core/catalogI18n';
import { GAME_PRESETS } from '../../core/defaults';
import { calcCmPer360, calcEdpi, getActiveSens, getYawForGame } from '../../core/sensitivity';
import {
  normalizePrimaryScopeMode,
  type PrimaryScopeInputMode,
  SCOPE_MODE_OPTIONS,
} from '../../core/sniperScope';
import { computeObjectiveTunerWinner } from '../../core/tuner';
import type {
  AppSettings,
  RunTelemetry,
  ScenarioConfig,
  TunerMode,
  TunerRoundRecord,
  TunerSessionState,
} from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { ScenarioIcon } from '../common/ScenarioIcon';

export interface TunerModalProps {
  open: boolean;
  session: TunerSessionState | null;
  settings: AppSettings;
  scenarios: ScenarioConfig[];
  onClose: () => void;
  onStartSession: (
    mode: TunerMode,
    totalRounds: number,
    trialDurationSec: number,
    baseSens: number,
  ) => void;
  onLaunchTrial: (which: 'A' | 'B') => void;
  onSubmitChoice: (chosen: 'A' | 'B') => void;
  onApplyRecommendation: (mode: TunerMode, value: number) => void;
  onResetSession: () => void;
  onChangeAdsMode?: (mode: 'hold' | 'toggle') => void;
  initialSetupMode?: TunerMode;
}

const MODE_CARDS: Array<{
  id: TunerMode;
  title: string;
  titleEn: string;
  en: string;
  spreadLabel: string;
  spreadLabelEn: string;
  desc: string;
  descEn: string;
  drillsNote: string;
  drillsNoteEn: string;
}> = [
  {
    id: 'basic',
    title: '灵敏度调试（基础）',
    titleEn: 'Base Sensitivity (Wide)',
    en: 'PSA WIDE SWEEP',
    spreadLabel: '初始 ±42%',
    spreadLabelEn: 'Initial ±42%',
    desc: '经典双向自适应区间盲测，综合定位、跟枪与往返项目，快速锁定最顺手的基础灵敏度。',
    descEn:
      'Adaptive A/B blind sweep across flicking, tracking, and return drills to lock in your base sensitivity.',
    drillsNote: '四目标 · 人物跟枪 · 单球连击 · 三目标 · 定点往返',
    drillsNoteEn: 'Four Targets · Bot Track · Single Chain · Three Targets · Center Return',
  },
  {
    id: 'sniper',
    title: '狙击专用调试',
    titleEn: 'Sniper Scope Multiplier',
    en: 'SNIPER SCOPE',
    spreadLabel: '初始 ±35%',
    spreadLabelEn: 'Initial ±35%',
    desc: '专门校准狙击镜灵敏度倍率（sniperMultiplier），重点打磨开镜瞬狙甩枪与架枪微调。',
    descEn:
      'Calibrates your scoped zoom sensitivity multiplier across quick-scope flicks and corner holds.',
    drillsNote: '瞬狙训练 · 架枪反应 · 定点往返',
    drillsNoteEn: 'Quick-Scope · Sniper Micro · Sniper Flick · Corner Hold',
  },
  {
    id: 'micro',
    title: '灵敏度微调',
    titleEn: 'Fine Micro Convergence',
    en: 'FINE CONVERGE',
    spreadLabel: '初始 ±14%',
    spreadLabelEn: 'Initial ±14%',
    desc: '针对已有稳定手感的玩家进行窄幅精细收敛，消除远距爆头过冲或欠冲。',
    descEn:
      'Narrow ±14% refinement for dialed-in players to eliminate distant headshot over- or undershooting.',
    drillsNote: '三目标微调 · 六目标 · 头线定位 · 疾变跟枪',
    drillsNoteEn: 'Three Targets Micro · Sixshot · Headshot Line · Reactive Track',
  },
];

const ROUND_PRESETS = [
  { rounds: 7, label: '7 轮快速', labelEn: '7 Rounds · Quick', est: '~4min' },
  { rounds: 15, label: '15 轮标准', labelEn: '15 Rounds · Standard', est: '~8min' },
  { rounds: 25, label: '25 轮深度', labelEn: '25 Rounds · Deep', est: '~14min' },
];

const DURATION_PRESETS = [12, 18, 25];

function SniperScopeModeSelector({
  mode,
  isEn,
  compact = false,
  onChange,
}: {
  mode: PrimaryScopeInputMode;
  isEn: boolean;
  compact?: boolean;
  onChange: (nextMode: PrimaryScopeInputMode) => void;
}): React.ReactElement {
  return (
    <div
      className={`rounded-xl bg-[var(--bg-card)] border border-[var(--accent-teal)]/45 shadow-[var(--shadow-card)] ${
        compact ? 'p-3 space-y-2' : 'p-3.5 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-lg bg-[var(--bg-dark)] text-[#2DD4BF] inline-flex items-center justify-center shrink-0">
            <MousePointerClick className="w-3.5 h-3.5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                {isEn ? 'Sniper Scope Input (Right-Click)' : '狙击开镜触发方式（鼠标右键）'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] text-[10px] font-bold">
                {isEn ? 'Live Sync' : '即时生效'}
              </span>
            </div>
            {!compact ? (
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {isEn
                  ? 'Match your Valorant / CS2 scoping habit — Toggle mode closes scope immediately on the 2nd click without cycling into 5.0×.'
                  : '还原你平时实战的右键开镜肌肉记忆；单击模式下第二次右键将立即关镜，不会误入冥驹 5.0× 二段镜。'}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label={isEn ? 'Sniper Scope Input Mode' : '狙击开镜触发方式'}
        className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-main)]"
      >
        {SCOPE_MODE_OPTIONS.map((opt) => {
          const active = mode === opt.value;
          const label = isEn ? opt.tunerLabelEn : opt.tunerLabelZh;
          const desc = isEn ? opt.descEn : opt.descZh;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.value)}
              className={`text-left rounded-lg border transition-all cursor-pointer ${
                compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
              } ${
                active
                  ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/45 shadow-sm'
                  : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--accent-teal)]/55'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      active
                        ? 'bg-[#2DD4BF] shadow-[0_0_6px_rgba(45,212,191,0.8)]'
                        : 'border border-[var(--border-strong)] bg-transparent'
                    }`}
                  />
                  <span>{label}</span>
                </span>
                {active ? (
                  <span className="px-1.5 py-0.5 rounded bg-[#00B9AA]/20 text-[#5EEAD4] text-[9px] font-bold tracking-wider uppercase shrink-0">
                    {isEn ? 'ACTIVE' : '当前'}
                  </span>
                ) : null}
              </div>
              <p
                className={`mt-1 text-[11px] leading-snug pl-4 ${
                  active ? 'text-white/75' : 'text-[var(--text-muted)]'
                }`}
              >
                {desc}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BlindConvergenceSparkline({
  history,
  totalRounds,
  isEn,
}: {
  history: TunerRoundRecord[];
  totalRounds: number;
  isEn: boolean;
}): React.ReactElement | null {
  if (history.length === 0) return null;
  const w = 340;
  const h = 44;
  const padX = 10;
  const padY = 6;
  const values = history.flatMap((r) => [r.lowBound, r.highBound, r.centerAfter]);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = Math.max(1e-4, maxV - minV);
  const xFor = (idx: number) =>
    padX + (idx / Math.max(1, totalRounds - 1)) * (w - padX * 2);
  const yFor = (v: number) => padY + (1 - (v - minV) / span) * (h - padY * 2);

  const upper = history.map((r, i) => `${xFor(i).toFixed(1)},${yFor(r.highBound).toFixed(1)}`);
  const lower = [...history]
    .reverse()
    .map((r, ri) => `${xFor(history.length - 1 - ri).toFixed(1)},${yFor(r.lowBound).toFixed(1)}`);
  const poly = [...upper, ...lower].join(' ');
  const line = history
    .map((r, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(r.centerAfter).toFixed(1)}`)
    .join(' ');

  const firstWidth = history[0].highBound - history[0].lowBound;
  const lastWidth = history[history.length - 1].highBound - history[history.length - 1].lowBound;
  const narrowedPct =
    firstWidth > 0 ? Math.max(0, Math.min(99, Math.round((1 - lastWidth / firstWidth) * 100))) : 0;

  return (
    <div className="p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] flex flex-col sm:flex-row items-center justify-between gap-3">
      <div className="text-[11px] shrink-0">
        <div className="font-bold text-[var(--text-primary)]">
          {isEn ? 'Bracket Convergence (Values Hidden)' : '区间收敛趋势（数值已隐藏）'}
        </div>
        <div className="text-[var(--text-muted)]">
          {isEn ? (
            <>
              Completed {history.length} {history.length === 1 ? 'round' : 'rounds'} · Narrowed{' '}
            </>
          ) : (
            <>已完成 {history.length} 轮 · 区间收窄 </>
          )}
          <span className="font-mono-num font-semibold text-[var(--accent-teal)]">
            {narrowedPct}%
          </span>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full sm:w-72 h-11" aria-hidden="true">
        <rect x="0" y="0" width={w} height={h} rx="6" fill="var(--bg-subtle)" />
        {history.length >= 2 ? (
          <polygon points={poly} fill="rgba(0, 185, 170, 0.22)" />
        ) : (
          <line
            x1={xFor(0)}
            y1={yFor(history[0].lowBound)}
            x2={xFor(0)}
            y2={yFor(history[0].highBound)}
            stroke="#00B9AA"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.4"
          />
        )}
        <path d={line} fill="none" stroke="#FF4655" strokeWidth="2" strokeLinecap="round" />
        {history.map((r, i) => (
          <circle key={r.round} cx={xFor(i)} cy={yFor(r.centerAfter)} r="2.8" fill="#FF4655" />
        ))}
      </svg>
    </div>
  );
}

function FullConvergenceChart({
  session,
  isEn,
}: {
  session: TunerSessionState;
  isEn: boolean;
}): React.ReactElement {
  const { history, baseSens, recommendedValue, mode } = session;
  const suffix = mode === 'sniper' ? '×' : '';
  const w = 680;
  const h = 220;
  const padL = 56;
  const padR = 26;
  const padT = 20;
  const padB = 30;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const allVals = [
    baseSens,
    recommendedValue,
    ...history.flatMap((r) => [r.lowBound, r.highBound, r.centerAfter]),
  ];
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const padVal = Math.max(0.01, (rawMax - rawMin) * 0.14);
  const minV = Math.max(0, rawMin - padVal);
  const maxV = rawMax + padVal;
  const span = Math.max(1e-4, maxV - minV);

  const count = Math.max(1, history.length);
  const xForRound = (roundIndexZeroBased: number) =>
    count === 1 ? padL + innerW / 2 : padL + (roundIndexZeroBased / (count - 1)) * innerW;
  const yFor = (val: number) => padT + (1 - (val - minV) / span) * innerH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minV + t * span);

  const upperPts = history.map(
    (r, i) => `${xForRound(i).toFixed(1)},${yFor(r.highBound).toFixed(1)}`,
  );
  const lowerPts = [...history]
    .reverse()
    .map(
      (r, ri) =>
        `${xForRound(history.length - 1 - ri).toFixed(1)},${yFor(r.lowBound).toFixed(1)}`,
    );
  const bandPoly = [...upperPts, ...lowerPts].join(' ');
  const centerPath = history
    .map(
      (r, i) =>
        `${i === 0 ? 'M' : 'L'} ${xForRound(i).toFixed(1)} ${yFor(r.centerAfter).toFixed(1)}`,
    )
    .join(' ');

  return (
    <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[var(--text-primary)]">
          {isEn ? 'PSA Bracket Convergence Curve (SVG)' : 'PSA 区间收敛曲线（SVG）'}
        </span>
        <div className="flex items-center gap-3 text-[10px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-2 rounded-xs bg-[#00B9AA]/30 border border-[#00B9AA]" />
            {isEn ? 'A/B Search Bracket' : 'A/B 搜索区间'}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-0.5 bg-[#FF4655]" />
            {isEn ? 'Center Estimate' : '收敛中心线'}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-0.5 border-t border-dashed border-[var(--text-muted)]" />
            {isEn ? 'Initial Baseline' : '初始基准'}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-52"
        role="img"
        aria-label={isEn ? 'Sensitivity convergence chart' : '灵敏度收敛图表'}
      >
        {/* Horizontal Grid & Y Labels */}
        {yTicks.map((val, idx) => {
          const y = yFor(val);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="var(--border-main)"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fill="var(--text-muted)"
                fontSize="10"
                className="font-mono-num"
              >
                {val.toFixed(3)}
                {suffix}
              </text>
            </g>
          );
        })}

        {/* Baseline reference */}
        <line
          x1={padL}
          y1={yFor(baseSens)}
          x2={w - padR}
          y2={yFor(baseSens)}
          stroke="var(--text-muted)"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />

        {/* Shaded low-high bracket */}
        {history.length >= 2 ? (
          <polygon
            points={bandPoly}
            fill="rgba(0, 185, 170, 0.18)"
            stroke="rgba(0, 185, 170, 0.55)"
            strokeWidth="1"
          />
        ) : history.length === 1 ? (
          <line
            x1={xForRound(0)}
            y1={yFor(history[0].lowBound)}
            x2={xForRound(0)}
            y2={yFor(history[0].highBound)}
            stroke="#00B9AA"
            strokeWidth="8"
            opacity="0.3"
            strokeLinecap="round"
          />
        ) : null}

        {/* Final recommended horizontal line */}
        <line
          x1={padL}
          y1={yFor(recommendedValue)}
          x2={w - padR}
          y2={yFor(recommendedValue)}
          stroke="#00B9AA"
          strokeWidth="1"
          strokeDasharray="2 3"
          opacity="0.7"
        />

        {/* Center line */}
        {history.length > 0 ? (
          <path
            d={centerPath}
            fill="none"
            stroke="#FF4655"
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}

        {/* Points & X labels */}
        {history.map((r, i) => {
          const cx = xForRound(i);
          const cy = yFor(r.centerAfter);
          const showLabel =
            history.length <= 10 || i === 0 || i === history.length - 1 || (i + 1) % 3 === 0;
          return (
            <g key={r.round}>
              <circle cx={cx} cy={cy} r="3.8" fill="#FF4655" stroke="#FFFFFF" strokeWidth="1.5" />
              {showLabel ? (
                <text
                  x={cx}
                  y={h - 10}
                  textAnchor="middle"
                  fill="var(--text-muted)"
                  fontSize="10"
                  className="font-mono-num"
                >
                  R{r.round}
                </text>
              ) : null}
            </g>
          );
        })}

        {/* Final recommended highlight ring */}
        {history.length > 0 ? (
          <circle
            cx={xForRound(history.length - 1)}
            cy={yFor(recommendedValue)}
            r="6.5"
            fill="none"
            stroke="#00B9AA"
            strokeWidth="2"
          />
        ) : null}
      </svg>
    </div>
  );
}

function TrialTelemetryPeek({
  run,
  isWinner,
  isEn,
}: {
  run: RunTelemetry;
  isWinner: boolean;
  isEn: boolean;
}): React.ReactElement {
  return (
    <div className="mt-3 p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)] space-y-1.5 text-[11px]">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-[var(--text-secondary)]">
          {isEn ? 'Objective Telemetry' : '客观遥测摘要'}
        </span>
        {isWinner ? (
          <span className="px-1.5 py-0.5 rounded bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] text-[10px] font-bold">
            {isEn ? 'Slight Edge' : '数据略优'}
          </span>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono-num">
        <div className="flex justify-between">
          <span className="text-[var(--text-muted)]">{isEn ? 'Score' : '得分'}</span>
          <span className="font-bold text-[var(--text-primary)]">{Math.round(run.score)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--text-muted)]">
            {run.scoringMode === 'tracking'
              ? isEn
                ? 'Track %'
                : '跟枪率'
              : isEn
                ? 'Accuracy'
                : '命中率'}
          </span>
          <span className="font-bold text-[var(--text-primary)]">
            {(run.scoringMode === 'tracking' ? run.trackingPct : run.accuracyPct).toFixed(1)}%
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--text-muted)]">{isEn ? 'Over / Under' : '过冲 / 欠冲'}</span>
          <span className="text-[var(--text-secondary)]">
            {Math.round(run.overshootRate * 100)}% / {Math.round(run.undershootRate * 100)}%
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--text-muted)]">{isEn ? 'Path Eff.' : '路径效率'}</span>
          <span className="text-[var(--text-secondary)]">
            {run.pathSampleCount === 0 || (run.scoringMode === 'tracking' && !run.pathSampleCount)
              ? isEn
                ? 'N/A'
                : '未测量'
              : `${Math.round(run.pathEfficiency * 100)}%`}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TunerModal(props: TunerModalProps): React.ReactElement | null {
  if (!props.open) return null;
  return <TunerModalInner {...props} />;
}

function TunerModalInner({
  open,
  session,
  settings,
  scenarios,
  onClose,
  onStartSession,
  onLaunchTrial,
  onSubmitChoice,
  onApplyRecommendation,
  onResetSession,
  onChangeAdsMode,
  initialSetupMode,
}: TunerModalProps): React.ReactElement {
  const [setupMode, setSetupMode] = useState<TunerMode>(() => initialSetupMode ?? 'basic');
  const [totalRounds, setTotalRounds] = useState<number>(15);
  const [trialDurationSec, setTrialDurationSec] = useState<number>(18);
  const [baseSensText, setBaseSensText] = useState<string>(() =>
    getActiveSens(settings.game).toFixed(3),
  );
  const [revealObjective, setRevealObjective] = useState<boolean>(false);
  const [showHistoryTable, setShowHistoryTable] = useState<boolean>(false);
  const [applied, setApplied] = useState<boolean>(false);

  const externalAdsMode = normalizePrimaryScopeMode(settings.controls.adsMode);
  const [localAdsMode, setLocalAdsMode] = useState<PrimaryScopeInputMode>(externalAdsMode);

  useEffect(() => {
    setLocalAdsMode(externalAdsMode);
  }, [externalAdsMode]);

  const handleSelectAdsMode = (nextMode: PrimaryScopeInputMode) => {
    setLocalAdsMode(nextMode);
    onChangeAdsMode?.(nextMode);
  };

  const lang = settings.display.language;
  const isEn = lang === 'en-US';
  const activeGame = settings.game.activeGame;
  const activeYaw = getYawForGame(activeGame, settings.game.customYaw);
  const currentBaseForMode =
    setupMode === 'sniper' ? settings.game.sniperMultiplier : getActiveSens(settings.game);

  useEffect(() => {
    setApplied(false);
    setRevealObjective(false);
    if (!session) {
      setBaseSensText(
        (setupMode === 'sniper'
          ? settings.game.sniperMultiplier
          : getActiveSens(settings.game)
        ).toFixed(3),
      );
    }
  }, [session, settings.game, setupMode]);

  useEffect(() => {
    // Always re-hide objective metrics at start of each new round
    setRevealObjective(false);
  }, [session?.currentRound, session?.stage]);

  const parsedBase = Number(baseSensText);
  const safeBase =
    Number.isFinite(parsedBase) && parsedBase > 0
      ? setupMode === 'sniper'
        ? Math.max(0.25, Math.min(2.5, parsedBase))
        : Math.max(0.02, Math.min(15, parsedBase))
      : currentBaseForMode;

  const activeScenario = useMemo(() => {
    if (!session) return null;
    const found = scenarios.find((s) => s.id === session.scenarioId) ?? null;
    return found ? localizeScenario(found, lang) : null;
  }, [session, scenarios, lang]);

  const objectiveResult = useMemo(() => {
    if (!session || session.stage !== 'choose' || !session.runA || !session.runB) return null;
    return computeObjectiveTunerWinner(session.runA, session.runB);
  }, [session]);

  const stage = session?.stage ?? 'setup';
  const modeMeta = MODE_CARDS.find((m) => m.id === (session?.mode ?? setupMode)) ?? MODE_CARDS[0];

  const handleModeSwitch = (nextMode: TunerMode) => {
    setSetupMode(nextMode);
    const nextDefault =
      nextMode === 'sniper' ? settings.game.sniperMultiplier : getActiveSens(settings.game);
    setBaseSensText(nextDefault.toFixed(3));
  };

  const renderSetup = () => {
    const previewCm = calcCmPer360(safeBase, settings.game.dpi, activeYaw);
    const estMinutes = Math.max(1, Math.round((totalRounds * trialDurationSec * 2) / 60));
    return (
      <div className="space-y-5">
        {/* Mode cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {MODE_CARDS.map((card) => {
            const active = setupMode === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleModeSwitch(card.id)}
                className={`relative text-left p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/45 shadow-md'
                    : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-bold tracking-[0.12em] uppercase ${
                        active ? 'text-[#2DD4BF]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {card.en}
                    </span>
                    <span className="ms-new-badge">NEW</span>
                  </div>
                  <div className="text-sm font-bold">{isEn ? card.titleEn : card.title}</div>
                  <p
                    className={`text-xs leading-relaxed ${
                      active ? 'text-white/75' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {isEn ? card.descEn : card.desc}
                  </p>
                  {card.id === 'sniper' ? (
                    <div
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold leading-snug ${
                        active
                          ? 'border-[#00B9AA]/55 bg-[#00B9AA]/18 text-[#5EEAD4]'
                          : 'border-[var(--accent-teal)]/35 bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]'
                      }`}
                    >
                      <Lock className="w-2.5 h-2.5 shrink-0" />
                      <span>
                        {isEn
                          ? 'Locks scoped Operator across all trials · disables freeplay'
                          : '全轮次强制锁定冥驹开镜 · 自动关闭自由练习模式'}
                      </span>
                    </div>
                  ) : null}
                </div>
                <div
                  className={`pt-2 border-t text-[10px] space-y-1 ${
                    active
                      ? 'border-white/15 text-white/60'
                      : 'border-[var(--border-main)] text-[var(--text-muted)]'
                  }`}
                >
                  <div className="font-semibold text-[#00B9AA]">
                    {isEn ? card.spreadLabelEn : card.spreadLabel}
                  </div>
                  <div className="truncate">{isEn ? card.drillsNoteEn : card.drillsNote}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Inline Sniper Scope Mode Toggle (Setup View) */}
        {setupMode === 'sniper' ? (
          <SniperScopeModeSelector
            mode={localAdsMode}
            isEn={isEn}
            onChange={handleSelectAdsMode}
          />
        ) : null}

        {/* Config Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Round count */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              {isEn ? 'Blind Rounds' : '盲测轮数'}
            </div>
            <div className="space-y-1.5">
              {ROUND_PRESETS.map((r) => {
                const active = totalRounds === r.rounds;
                return (
                  <button
                    key={r.rounds}
                    type="button"
                    onClick={() => setTotalRounds(r.rounds)}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs border transition cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)] font-bold'
                        : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span>{isEn ? r.labelEn : r.label}</span>
                    <span className="font-mono-num text-[10px] opacity-75">{r.est}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Trial duration */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--text-primary)]">
                {isEn ? 'Trial Duration' : '单次试打时长'}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {DURATION_PRESETS.map((sec) => {
                  const active = trialDurationSec === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTrialDurationSec(sec)}
                      className={`py-2.5 rounded-lg text-xs font-mono-num font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                          : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {sec}s
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {isEn ? (
                <>
                  Each round runs A &amp; B for{' '}
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {trialDurationSec * 2}s
                  </span>{' '}
                  total (~
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {estMinutes} min
                  </span>
                  ).
                </>
              ) : (
                <>
                  每轮需分别试打 A 与 B 共{' '}
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {trialDurationSec * 2}s
                  </span>
                  ，总计约{' '}
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {estMinutes} 分钟
                  </span>
                  。
                </>
              )}
            </p>
          </div>

          {/* Base sensitivity / multiplier */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2 flex flex-col justify-between">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--text-primary)] block">
                {setupMode === 'sniper'
                  ? isEn
                    ? 'Starting Scope Multiplier'
                    : '起始狙击镜倍率'
                  : isEn
                    ? `Starting Sens (${GAME_PRESETS[activeGame].shortName})`
                    : `起始灵敏度（${GAME_PRESETS[activeGame].name}）`}
              </label>
              <input
                type="number"
                step="0.001"
                min={setupMode === 'sniper' ? 0.25 : 0.02}
                max={setupMode === 'sniper' ? 2.5 : 15}
                value={baseSensText}
                onChange={(e) => setBaseSensText(e.target.value)}
                className="w-full px-3 py-2 text-lg font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
              />
            </div>
            <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
              {setupMode === 'sniper'
                ? isEn
                  ? `Current setting: ${settings.game.sniperMultiplier.toFixed(2)}×`
                  : `当前设置倍率：${settings.game.sniperMultiplier.toFixed(2)}×`
                : isEn
                  ? `~${previewCm.toFixed(1)} cm/360° · eDPI ${Math.round(
                      calcEdpi(safeBase, settings.game.dpi),
                    )}`
                  : `约 ${previewCm.toFixed(1)} cm/360° · eDPI ${Math.round(
                      calcEdpi(safeBase, settings.game.dpi),
                    )}`}
            </div>
          </div>
        </div>

        {/* Blind Test Integrity Notice */}
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--accent-teal-soft)] border border-[var(--accent-teal)]/35 text-xs">
          <ShieldCheck className="w-4.5 h-4.5 text-[var(--accent-teal)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[var(--text-primary)]">
                {isEn
                  ? 'Strict Double-Blind Protocol (Zero Bias)'
                  : '严格双盲机制（消除心理暗示）'}
              </span>
              {setupMode === 'sniper' ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-teal)]/45 bg-[var(--bg-card)]/85 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-teal)]">
                  <Lock className="w-2.5 h-2.5" />
                  {isEn
                    ? 'Locks scoped Operator · disables freeplay'
                    : '全轮次强制锁定冥驹开镜 · 自动关闭自由练习模式'}
                </span>
              ) : null}
            </div>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              {isEn ? (
                <>
                  Candidate A and B values are randomly shuffled each round and completely masked
                  until the final convergence report. Global Freeplay mode is temporarily bypassed
                  so every trial settles automatically on time.
                  {settings.training.freeplayMode
                    ? ' (Freeplay detected — automatically suspended during blind trials.)'
                    : ''}
                </>
              ) : (
                <>
                  调试过程中，每轮 A / B 候选值的高低顺序会随机打乱，且具体数值将被完全隐藏，直到全部轮次结束生成收敛报告时才揭晓。盲测期间会自动绕过全局「自由练习（无限时长）」模式，确保每次试打按设定时长自动结算。
                  {settings.training.freeplayMode
                    ? '（检测到当前已开启自由练习，盲测时将自动临时关闭）'
                    : ''}
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    );
  };

  const renderTrialStage = (s: TunerSessionState) => {
    const isTrialA = s.stage === 'trial_a';
    const doneA = !isTrialA;
    const progressPct = ((s.currentRound - 1 + (doneA ? 0.5 : 0)) / s.totalRounds) * 100;

    return (
      <div className="space-y-4">
        {/* Progress Header */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[var(--bg-dark)] text-[#2DD4BF] text-[10px] font-bold">
                {isEn ? modeMeta.titleEn : modeMeta.title}
              </span>
              <span className="font-bold text-[var(--text-primary)] font-mono-num">
                {isEn
                  ? `Round ${s.currentRound} / ${s.totalRounds}`
                  : `第 ${s.currentRound} / ${s.totalRounds} 轮`}
              </span>
            </div>
            <span className="text-[11px] text-[var(--text-muted)] font-mono-num">
              {isEn ? `${Math.round(progressPct)}% complete` : `进度 ${Math.round(progressPct)}%`}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[var(--accent-red)] to-[var(--accent-teal)] transition-all duration-300"
              style={{ width: `${Math.max(4, progressPct)}%` }}
            />
          </div>
        </div>

        {/* Active Drill Card */}
        <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[var(--bg-dark)] text-[var(--accent-red)] flex items-center justify-center shrink-0">
            <ScenarioIcon icon={activeScenario?.icon ?? 'grid4'} className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-[var(--text-primary)]">
                {isEn
                  ? `Active Drill: ${activeScenario?.name ?? s.scenarioId}`
                  : `本轮测试项目：${activeScenario?.name ?? s.scenarioId}`}
              </span>
              <span className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[10px] font-mono-num font-semibold">
                {isEn ? `${s.trialDurationSec}s / trial` : `${s.trialDurationSec}s / 次`}
              </span>
              {s.mode === 'sniper' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--accent-teal)]/45 bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] text-[10px] font-bold">
                  <Lock className="w-2.5 h-2.5" />
                  {isEn
                    ? 'Scoped Operator locked · Freeplay disabled'
                    : '全轮次强制锁定冥驹开镜 · 自动关闭自由练习模式'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--border-main)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[10px] font-medium">
                  {isEn
                    ? 'Freeplay disabled · Timed auto-finish'
                    : '自动关闭自由练习模式 · 限时自动结算'}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {activeScenario?.description ??
                (isEn
                  ? 'Complete Trial A and Trial B, then pick whichever sensitivity feels more natural.'
                  : '完成 A 与 B 两轮试打后，选择拉枪更自然顺手的一组。')}
            </p>
          </div>
        </div>

        {/* Inline Sniper Scope Mode Toggle (Active Trial A / Trial B View) */}
        {s.mode === 'sniper' ? (
          <SniperScopeModeSelector
            mode={localAdsMode}
            isEn={isEn}
            compact
            onChange={handleSelectAdsMode}
          />
        ) : null}

        {/* Status Chips A & B */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            className={`p-4 rounded-xl border transition ${
              isTrialA
                ? 'bg-[var(--accent-red-soft)] border-[var(--accent-red)] ring-1 ring-[var(--accent-red-border)]'
                : 'bg-[var(--accent-teal-soft)]/70 border-[var(--accent-teal)]/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--text-primary)]">
                {isEn ? 'Candidate A' : '灵敏度 A'}
              </span>
              {doneA ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent-teal)]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isEn ? 'Completed' : '已完成'}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-[var(--accent-red)] text-white text-[10px] font-bold">
                  {isEn ? 'Ready · Up Next' : '就绪 · 待测'}
                </span>
              )}
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <EyeOff className="w-3.5 h-3.5" />
              <span>{isEn ? 'Value masked (blind protection)' : '数值已隐藏（盲测保护）'}</span>
            </div>
          </div>

          <div
            className={`p-4 rounded-xl border transition ${
              !isTrialA
                ? 'bg-[var(--accent-red-soft)] border-[var(--accent-red)] ring-1 ring-[var(--accent-red-border)]'
                : 'bg-[var(--bg-subtle)] border-[var(--border-main)] opacity-75'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--text-primary)]">
                {isEn ? 'Candidate B' : '灵敏度 B'}
              </span>
              {!isTrialA ? (
                <span className="px-2 py-0.5 rounded bg-[var(--accent-red)] text-white text-[10px] font-bold">
                  {isEn ? 'Ready · Up Next' : '就绪 · 待测'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  <Lock className="w-3.5 h-3.5" />
                  {isEn ? 'Finish A first' : '先完成 A'}
                </span>
              )}
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <EyeOff className="w-3.5 h-3.5" />
              <span>{isEn ? 'Value masked (blind protection)' : '数值已隐藏（盲测保护）'}</span>
            </div>
          </div>
        </div>

        {/* Launch Big CTA */}
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => onLaunchTrial(isTrialA ? 'A' : 'B')}
            className="ms-btn-primary inline-flex items-center gap-2.5 px-8 py-3.5 text-sm"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>
              {isTrialA
                ? isEn
                  ? 'Enter Range · Test Candidate A'
                  : '进入靶场测试 灵敏度 A'
                : isEn
                  ? 'Enter Range · Test Candidate B'
                  : '进入靶场测试 灵敏度 B'}
            </span>
          </button>
        </div>

        <BlindConvergenceSparkline
          history={s.history}
          totalRounds={s.totalRounds}
          isEn={isEn}
        />
      </div>
    );
  };

  const renderChooseStage = (s: TunerSessionState) => {
    const progressPct = ((s.currentRound - 0.15) / s.totalRounds) * 100;
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[var(--text-primary)] font-mono-num">
                {isEn
                  ? `Round ${s.currentRound} / ${s.totalRounds} · Blind Choice`
                  : `第 ${s.currentRound} / ${s.totalRounds} 轮 · 盲选比较`}
              </span>
              {s.mode === 'sniper' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--accent-teal)]/45 bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] text-[10px] font-bold">
                  <Lock className="w-2.5 h-2.5" />
                  {isEn
                    ? 'Scoped Operator locked · Freeplay disabled'
                    : '全轮次强制锁定冥驹开镜 · 自动关闭自由练习模式'}
                </span>
              ) : null}
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">
              {isEn
                ? `Drill: ${activeScenario?.name ?? s.scenarioId}`
                : `项目：${activeScenario?.name ?? s.scenarioId}`}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[var(--accent-red)] to-[var(--accent-teal)]"
              style={{ width: `${Math.min(100, progressPct)}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--text-secondary)]">
            {isEn
              ? 'Based on your flick & micro-correction feel across both trials, which felt cleaner to stop on target?'
              : '凭刚才两轮的拉枪与微调手感，哪一组更容易停在目标上？'}
          </p>
          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={revealObjective}
              onChange={(e) => setRevealObjective(e.target.checked)}
              className="w-3.5 h-3.5 accent-[var(--accent-teal)]"
            />
            {revealObjective ? (
              <Eye className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            <span>
              {isEn
                ? 'Peek objective telemetry first (off by default)'
                : '先看客观数据再选（默认关闭以保持纯盲测）'}
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(['A', 'B'] as const).map((side) => {
            const run = side === 'A' ? s.runA : s.runB;
            const isObjWinner = objectiveResult?.winner === side;
            return (
              <div
                key={side}
                className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-strong)] shadow-[var(--shadow-card)] flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-base font-extrabold text-[var(--text-primary)]">
                      <span className="w-7 h-7 rounded-lg bg-[var(--bg-dark)] text-white flex items-center justify-center text-sm font-mono-num">
                        {side}
                      </span>
                      {isEn ? `Candidate ${side}` : `灵敏度 ${side}`}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[10px] font-semibold text-[var(--text-muted)]">
                      <EyeOff className="w-3 h-3" />
                      {isEn ? 'Masked' : '隐藏数值'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">
                    {isEn
                      ? `Completed ${s.trialDurationSec}s trial; exact values unlock once all rounds finish.`
                      : `已完成 ${s.trialDurationSec}s 试打，具体数值在全部轮次结束后统一揭晓。`}
                  </p>
                  {revealObjective && run ? (
                    <TrialTelemetryPeek run={run} isWinner={isObjWinner} isEn={isEn} />
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => onSubmitChoice(side)}
                  className="w-full py-3 rounded-xl text-sm font-bold bg-[var(--bg-dark)] text-white hover:bg-[var(--accent-red)] transition cursor-pointer shadow-sm"
                >
                  {isEn ? `Prefer ${side}` : `${side} 更顺手`}
                </button>
              </div>
            );
          })}
        </div>

        <BlindConvergenceSparkline
          history={s.history}
          totalRounds={s.totalRounds}
          isEn={isEn}
        />
      </div>
    );
  };

  const renderDoneStage = (s: TunerSessionState) => {
    const isSniper = s.mode === 'sniper';
    const oldVal = s.baseSens;
    const newVal = s.recommendedValue;
    const deltaPct = oldVal > 0 ? ((newVal - oldVal) / oldVal) * 100 : 0;
    const oldCm = calcCmPer360(oldVal, settings.game.dpi, activeYaw);
    const newCm = calcCmPer360(newVal, settings.game.dpi, activeYaw);
    const oldEdpi = calcEdpi(oldVal, settings.game.dpi);
    const newEdpi = calcEdpi(newVal, settings.game.dpi);

    const scenarioNameMap = new Map(
      scenarios.map((sc) => [sc.id, localizeScenarioName(sc.id, sc.name, lang)]),
    );

    return (
      <div className="space-y-4">
        {/* Celebration Hero Card */}
        <div className="p-5 rounded-2xl bg-[var(--bg-dark)] text-white border border-[#00B9AA]/50 shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#2DD4BF]">
              <Trophy className="w-4 h-4" />
              <span>
                {isEn
                  ? `BLIND TUNING COMPLETE · ${s.history.length} ROUNDS`
                  : `BLIND TUNING COMPLETE · ${s.history.length} 轮收敛`}
              </span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="text-4xl font-extrabold font-mono-num tracking-tight">
                {newVal.toFixed(3)}
                {isSniper ? '×' : ''}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-mono-num font-bold ${
                  Math.abs(deltaPct) < 2
                    ? 'bg-white/15 text-white'
                    : deltaPct > 0
                      ? 'bg-[#FF4655]/25 text-[#FF8C96]'
                      : 'bg-[#00B9AA]/25 text-[#5EEAD4]'
                }`}
              >
                {deltaPct >= 0 ? '+' : ''}
                {deltaPct.toFixed(1)}%
              </span>
            </div>
            <p className="text-xs text-white/70">
              {isEn ? (
                <>
                  Recommended{' '}
                  {isSniper
                    ? 'Sniper Scope Multiplier'
                    : `${GAME_PRESETS[activeGame].shortName} Base Sensitivity`}{' '}
                  (from{' '}
                  <span className="font-mono-num text-white">
                    {oldVal.toFixed(3)}
                    {isSniper ? '×' : ''}
                  </span>
                  )
                </>
              ) : (
                <>
                  推荐{isSniper ? '狙击镜倍率' : `${GAME_PRESETS[activeGame].name} 基础灵敏度`}（原值{' '}
                  <span className="font-mono-num text-white">
                    {oldVal.toFixed(3)}
                    {isSniper ? '×' : ''}
                  </span>
                  ）
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onApplyRecommendation(s.mode, newVal);
              setApplied(true);
            }}
            className="ms-btn-primary-darkring inline-flex items-center gap-2 px-6 py-3 text-sm shrink-0"
          >
            {applied ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>{isEn ? 'Applied to Settings' : '已应用到设置'}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>{isEn ? 'Apply Sensitivity' : '应用此灵敏度'}</span>
              </>
            )}
          </button>
        </div>

        {/* Comparison strip */}
        {!isSniper ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)]">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {isEn ? 'Sensitivity' : '灵敏度对比'}
              </div>
              <div className="mt-1 text-sm font-mono-num font-bold text-[var(--text-primary)]">
                {oldVal.toFixed(3)} →{' '}
                <span className="text-[var(--accent-red)]">{newVal.toFixed(3)}</span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)]">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {isEn ? 'cm/360° Physical Distance' : 'cm/360° 物理距离'}
              </div>
              <div className="mt-1 text-sm font-mono-num font-bold text-[var(--text-primary)]">
                {oldCm.toFixed(1)} →{' '}
                <span className="text-[var(--accent-teal)]">{newCm.toFixed(1)} cm</span>
                <span className="ml-1.5 text-[11px] font-normal text-[var(--text-muted)]">
                  ({newCm - oldCm >= 0 ? '+' : ''}
                  {(newCm - oldCm).toFixed(1)})
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)]">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                eDPI (@{settings.game.dpi} DPI)
              </div>
              <div className="mt-1 text-sm font-mono-num font-bold text-[var(--text-primary)]">
                {Math.round(oldEdpi)} → <span>{Math.round(newEdpi)}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)]">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {isEn ? 'Previous Scope Multiplier' : '原狙击镜倍率'}
              </div>
              <div className="mt-1 text-base font-mono-num font-bold text-[var(--text-secondary)]">
                {oldVal.toFixed(3)}×
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)]">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {isEn ? 'Recommended Scope Multiplier' : '推荐狙击镜倍率'}
              </div>
              <div className="mt-1 text-base font-mono-num font-bold text-[var(--accent-teal)]">
                {newVal.toFixed(3)}×
              </div>
            </div>
          </div>
        )}

        {/* Full SVG Convergence Chart */}
        <FullConvergenceChart session={s} isEn={isEn} />

        {/* Collapsible Round History Table */}
        <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowHistoryTable((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-2.5 bg-[var(--bg-subtle)] text-xs font-bold text-[var(--text-primary)] cursor-pointer hover:brightness-97 transition"
          >
            <span>
              {isEn
                ? `Round-by-Round Blind Breakdown & Objective Winner (${s.history.length} rounds)`
                : `展开逐轮盲测明细与客观胜者（共 ${s.history.length} 轮）`}
            </span>
            {showHistoryTable ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>

          {showHistoryTable ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--border-main)] text-[var(--text-muted)]">
                    <th className="py-2 px-3">{isEn ? 'Round' : '轮次'}</th>
                    <th className="py-2 px-3">{isEn ? 'Drill' : '项目'}</th>
                    <th className="py-2 px-3">{isEn ? 'Actual A' : '实际 A'}</th>
                    <th className="py-2 px-3">{isEn ? 'Actual B' : '实际 B'}</th>
                    <th className="py-2 px-3">{isEn ? 'Your Pick' : '你的选择'}</th>
                    <th className="py-2 px-3">{isEn ? 'Objective' : '客观胜者'}</th>
                    <th className="py-2 px-3 text-right">{isEn ? 'Center' : '收敛中心'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-main)] font-mono-num">
                  {s.history.map((r) => {
                    const obj = computeObjectiveTunerWinner(r.runA, r.runB);
                    const suffix = isSniper ? '×' : '';
                    return (
                      <tr key={r.round} className="hover:bg-[var(--bg-panel)]">
                        <td className="py-2 px-3 font-bold text-[var(--text-primary)]">
                          R{r.round}
                        </td>
                        <td className="py-2 px-3 font-sans text-[var(--text-secondary)]">
                          {scenarioNameMap.get(r.scenarioId) ?? r.scenarioId}
                        </td>
                        <td
                          className={`py-2 px-3 ${
                            r.chosen === 'A'
                              ? 'font-bold text-[var(--accent-red)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {r.sensA.toFixed(3)}
                          {suffix}
                        </td>
                        <td
                          className={`py-2 px-3 ${
                            r.chosen === 'B'
                              ? 'font-bold text-[var(--accent-red)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {r.sensB.toFixed(3)}
                          {suffix}
                        </td>
                        <td className="py-2 px-3 font-bold text-[var(--text-primary)]">
                          {isEn ? `Pick ${r.chosen}` : `选 ${r.chosen}`}
                        </td>
                        <td className="py-2 px-3">
                          {obj.winner === 'tie' ? (
                            <span className="text-[var(--text-muted)]">
                              {isEn ? 'Tie' : '持平'}
                            </span>
                          ) : (
                            <span
                              className={
                                obj.winner === r.chosen
                                  ? 'text-[var(--accent-teal)] font-bold'
                                  : 'text-[var(--accent-amber)] font-semibold'
                              }
                            >
                              {obj.winner}
                              {isEn
                                ? ` (${obj.winner === r.chosen ? 'Match' : 'Split'})`
                                : `（${obj.winner === r.chosen ? '一致' : '分歧'}）`}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-[var(--text-primary)]">
                          {r.centerAfter.toFixed(3)}
                          {suffix}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
      <div>
        {session ? (
          <button
            type="button"
            onClick={onResetSession}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red-soft)] cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {stage === 'done'
              ? isEn
                ? 'Start New Session'
                : '开始新一轮调试'
              : isEn
                ? 'Discard & Reset'
                : '放弃并重置进度'}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <Crosshair className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
            {isEn
              ? 'Powered by adaptive PSA double-blind binary convergence'
              : '基于自适应 PSA 区间二分收敛算法'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          {stage === 'trial_a' || stage === 'trial_b' || stage === 'choose'
            ? isEn
              ? 'Save & Pause'
              : '暂存并返回'
            : isEn
              ? 'Close'
              : '关闭'}
        </button>

        {!session || stage === 'setup' ? (
          <button
            type="button"
            onClick={() => onStartSession(setupMode, totalRounds, trialDurationSec, safeBase)}
            className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {isEn ? 'Start Blind Test' : '开始盲测调试'}
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <ModalShell
      lang={settings.display.language}
      open={open}
      onClose={onClose}
      darkHeader
      eyebrow="SENSITIVITY TUNING"
      title={isEn ? 'Double-Blind Sensitivity Tuner' : '盲测灵敏度调试器'}
      subtitle={
        session && stage !== 'setup'
          ? isEn
            ? `${modeMeta.titleEn} · Round ${Math.min(session.currentRound, session.totalRounds)} / ${session.totalRounds}`
            : `${modeMeta.title} · 第 ${Math.min(session.currentRound, session.totalRounds)} / ${session.totalRounds} 轮`
          : isEn
            ? 'Converge onto your natural muscle-memory sensitivity through double-blind A/B trials'
            : '通过多轮 A/B 双盲试打，科学收敛出最贴合你肌肉记忆的黄金灵敏度'
      }
      maxWidthClass="max-w-4xl"
      footer={footer}
    >
      {!session || stage === 'setup'
        ? renderSetup()
        : stage === 'trial_a' || stage === 'trial_b'
          ? renderTrialStage(session)
          : stage === 'choose'
            ? renderChooseStage(session)
            : renderDoneStage(session)}
    </ModalShell>
  );
}

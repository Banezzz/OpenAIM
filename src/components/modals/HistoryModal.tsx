import type React from 'react';
import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Clock,
  Crosshair,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  RotateCcw,
  Search,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import { localizeScenarioName } from '../../core/catalogI18n';
import { GAME_PRESETS } from '../../core/defaults';
import { formatSens } from '../../core/sensitivity';
import { FULL_TELEMETRY_RUN_LIMIT, MAX_HISTORY_RUNS } from '../../core/storage';
import type { AppLanguage, GameId, RunTelemetry, ScenarioConfig } from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { formatGameName } from './modalLocale';

export interface HistoryModalProps {
  open: boolean;
  lang?: AppLanguage;
  history: RunTelemetry[];
  scenarios: ScenarioConfig[];
  onClose: () => void;
  onInspectRun: (run: RunTelemetry) => void;
  onDeleteRun: (runId: string) => void;
  onClearHistory: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
}

type SortKey = 'timestamp' | 'scenarioName' | 'sensitivity' | 'score' | 'accuracy' | 'reaction' | 'overshoot';
type SortDir = 'asc' | 'desc';

function formatRunDate(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

function getEffectiveAcc(run: RunTelemetry): number {
  return run.scoringMode === 'tracking' ? run.trackingPct : run.accuracyPct;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function RecentTrendChart({
  runs,
  lang,
  onInspectRun,
}: {
  runs: RunTelemetry[];
  lang?: AppLanguage;
  onInspectRun: (run: RunTelemetry) => void;
}): React.ReactElement {
  const isEn = lang === 'en-US';
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Oldest to newest, capped at last 40 runs for legibility
  const points = useMemo(() => {
    const sorted = [...runs].sort((a, b) => a.timestamp - b.timestamp);
    return sorted.slice(-40);
  }, [runs]);

  const width = 760;
  const height = 152;
  const padL = 46;
  const padR = 42;
  const padT = 16;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { minScore, maxScore } = useMemo(() => {
    if (points.length === 0) return { minScore: 0, maxScore: 100 };
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of points) {
      if (r.score < lo) lo = r.score;
      if (r.score > hi) hi = r.score;
    }
    if (lo === hi) {
      const pad = Math.max(50, Math.round(hi * 0.15));
      return { minScore: Math.max(0, Math.floor(lo - pad)), maxScore: Math.ceil(hi + pad) };
    }
    const span = hi - lo;
    return {
      minScore: Math.max(0, Math.floor(lo - span * 0.12)),
      maxScore: Math.ceil(hi + span * 0.12),
    };
  }, [points]);

  if (points.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/40 text-xs text-[var(--text-muted)]">
        {isEn ? 'No runs match the current filters' : '当前筛选条件下暂无训练数据可绘制趋势图'}
      </div>
    );
  }

  const getX = (i: number) =>
    points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const getScoreY = (score: number) => {
    const ratio = (score - minScore) / Math.max(1, maxScore - minScore);
    return padT + plotH - clamp(ratio, 0, 1) * plotH;
  };
  const getAccY = (acc: number) => padT + plotH - clamp(acc / 100, 0, 1) * plotH;

  const scoreLine = points.map((r, i) => `${getX(i).toFixed(1)},${getScoreY(r.score).toFixed(1)}`).join(' ');
  const accLine = points
    .map((r, i) => `${getX(i).toFixed(1)},${getAccY(getEffectiveAcc(r)).toFixed(1)}`)
    .join(' ');
  const scoreArea =
    points.length > 1
      ? `M ${getX(0).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points
          .map((r, i) => `${getX(i).toFixed(1)} ${getScoreY(r.score).toFixed(1)}`)
          .join(' L ')} L ${getX(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const hovered = hoverIdx !== null ? points[hoverIdx] ?? null : null;

  return (
    <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--text-primary)]">
            {isEn
              ? `Recent trend (oldest to newest · ${runs.length > 40 ? 'last 40 runs' : `${points.length} runs`})`
              : `近期趋势（按时间顺序${runs.length > 40 ? ' · 最近 40 局' : ` · 共 ${points.length} 局`}）`}
          </span>
          <span className="hidden text-[10px] text-[var(--text-muted)] sm:inline">
            {isEn ? 'Click a point to inspect that run' : '点击节点可查看该局详情'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-red)]" />
            {isEn ? 'Score (left axis)' : '总分（左轴）'}
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-teal)]" />
            {isEn ? 'Hit / On-target % (right axis)' : '命中 / 贴靶 %（右轴）'}
          </span>
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label={isEn ? 'Recent score and accuracy trend' : '近期训练分数与命中率趋势图'}
        >
          <defs>
            <linearGradient id="msHistScoreArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-red)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--accent-red)" stopOpacity={0.01} />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines */}
          {[0, 0.5, 1].map((t) => {
            const y = padT + plotH * (1 - t);
            const sTick = Math.round(minScore + (maxScore - minScore) * t);
            const aTick = Math.round(t * 100);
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
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize={9}
                  fill="var(--accent-red)"
                  className="font-mono-num"
                >
                  {sTick}
                </text>
                <text
                  x={width - padR + 6}
                  y={y + 3}
                  textAnchor="start"
                  fontSize={9}
                  fill="var(--accent-teal)"
                  className="font-mono-num"
                >
                  {aTick}%
                </text>
              </g>
            );
          })}

          {scoreArea && <path d={scoreArea} fill="url(#msHistScoreArea)" />}

          {points.length > 1 && (
            <>
              <polyline
                points={accLine}
                fill="none"
                stroke="var(--accent-teal)"
                strokeWidth={1.6}
                strokeDasharray="4 2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <polyline
                points={scoreLine}
                fill="none"
                stroke="var(--accent-red)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Hover vertical guide */}
          {hoverIdx !== null && points[hoverIdx] && (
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

          {/* Data nodes */}
          {points.map((r, i) => {
            const x = getX(i);
            const sy = getScoreY(r.score);
            const ay = getAccY(getEffectiveAcc(r));
            const active = hoverIdx === i;
            return (
              <g
                key={r.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => onInspectRun(r)}
              >
                <rect
                  x={x - Math.max(8, plotW / Math.max(2, points.length) / 2)}
                  y={padT}
                  width={Math.max(16, plotW / Math.max(1, points.length))}
                  height={plotH}
                  fill="transparent"
                />
                <circle
                  cx={x}
                  cy={ay}
                  r={active ? 4.2 : 2.6}
                  fill="var(--accent-teal)"
                  stroke="var(--bg-card)"
                  strokeWidth={1}
                />
                <circle
                  cx={x}
                  cy={sy}
                  r={active ? 4.8 : 3.2}
                  fill="var(--accent-red)"
                  stroke="var(--bg-card)"
                  strokeWidth={1.2}
                />
              </g>
            );
          })}

          {/* X-axis date anchors */}
          <text x={padL} y={height - 5} fontSize={9} fill="var(--text-muted)" className="font-mono-num">
            {formatRunDate(points[0].timestamp)}
          </text>
          {points.length > 2 && (
            <text
              x={padL + plotW / 2}
              y={height - 5}
              textAnchor="middle"
              fontSize={9}
              fill="var(--text-muted)"
              className="font-mono-num"
            >
              {formatRunDate(points[Math.floor(points.length / 2)].timestamp)}
            </text>
          )}
          {points.length > 1 && (
            <text
              x={width - padR}
              y={height - 5}
              textAnchor="end"
              fontSize={9}
              fill="var(--text-muted)"
              className="font-mono-num"
            >
              {formatRunDate(points[points.length - 1].timestamp)}
            </text>
          )}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-1 left-14 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)]/95 px-2.5 py-1.5 text-[10.5px] shadow-md backdrop-blur-xs">
            <div className="font-bold text-[var(--text-primary)]">
              {localizeScenarioName(hovered.scenarioId, hovered.scenarioName, lang)}{' '}
              <span className="font-mono-num font-normal text-[var(--text-muted)]">
                {formatRunDate(hovered.timestamp)}
              </span>
            </div>
            <div className="font-mono-num mt-0.5 flex items-center gap-2.5">
              <span className="font-bold text-[var(--accent-red)]">
                {Math.round(hovered.score).toLocaleString()} {isEn ? 'pts' : '分'}
              </span>
              <span className="font-bold text-[var(--accent-teal)]">
                {getEffectiveAcc(hovered).toFixed(1)}%{' '}
                {hovered.scoringMode === 'tracking'
                  ? isEn
                    ? 'on target'
                    : '贴靶'
                  : isEn
                    ? 'hit'
                    : '命中'}
              </span>
              <span className="text-[var(--text-muted)]">
                Sens {formatSens(hovered.sensitivity, hovered.gameId)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function HistoryModal(props: HistoryModalProps): React.ReactElement | null {
  if (!props.open) return null;
  return <HistoryModalInner {...props} />;
}

function HistoryModalInner({
  open,
  lang,
  history,
  scenarios,
  onClose,
  onInspectRun,
  onDeleteRun,
  onClearHistory,
  onExportCsv,
  onExportJson,
  onImportJson,
}: HistoryModalProps): React.ReactElement {
  const isEn = lang === 'en-US';
  const [scenarioFilter, setScenarioFilter] = useState<string>('all');
  const [gameFilter, setGameFilter] = useState<string>('all');
  const [peripheralFilter, setPeripheralFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('timestamp');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [confirmClear, setConfirmClear] = useState(false);

  const importRef = useRef<HTMLInputElement | null>(null);

  const scenarioOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of scenarios) map.set(s.id, s.name);
    for (const r of history) {
      if (!map.has(r.scenarioId)) {
        map.set(r.scenarioId, localizeScenarioName(r.scenarioId, r.scenarioName, lang));
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [scenarios, history, lang]);

  const gameOptions = useMemo(() => {
    const set = new Set<GameId>(history.map((r) => r.gameId));
    return Array.from(set);
  }, [history]);

  const peripheralOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of history) {
      const tag = r.peripheralTag?.trim();
      if (tag) set.add(tag);
    }
    return Array.from(set).sort();
  }, [history]);

  const filteredRuns = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((r) => {
      if (scenarioFilter !== 'all' && r.scenarioId !== scenarioFilter) return false;
      if (gameFilter !== 'all' && r.gameId !== gameFilter) return false;
      if (peripheralFilter === '__none__' && r.peripheralTag?.trim()) return false;
      if (peripheralFilter !== 'all' && peripheralFilter !== '__none__' && (r.peripheralTag?.trim() ?? '') !== peripheralFilter) {
        return false;
      }
      if (q) {
        const gameName = GAME_PRESETS[r.gameId]?.name.toLowerCase() ?? '';
        const gameShort = GAME_PRESETS[r.gameId]?.shortName.toLowerCase() ?? '';
        const shownName = localizeScenarioName(r.scenarioId, r.scenarioName, lang);
        const hay = `${shownName} ${r.scenarioName} ${r.scenarioId} ${gameName} ${gameShort} ${r.peripheralTag ?? ''} ${r.sensitivity.toFixed(3)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [history, scenarioFilter, gameFilter, peripheralFilter, query, lang]);

  const sortedRuns = useMemo(() => {
    const factor = sortDir === 'asc' ? 1 : -1;
    return [...filteredRuns].sort((a, b) => {
      switch (sortKey) {
        case 'timestamp':
          return (a.timestamp - b.timestamp) * factor;
        case 'scenarioName':
          return (
            localizeScenarioName(a.scenarioId, a.scenarioName, lang).localeCompare(
              localizeScenarioName(b.scenarioId, b.scenarioName, lang),
              lang ?? 'zh-CN',
            ) * factor
          );
        case 'sensitivity':
          return (a.sensitivity - b.sensitivity) * factor;
        case 'score':
          return (a.score - b.score) * factor;
        case 'accuracy':
          return (getEffectiveAcc(a) - getEffectiveAcc(b)) * factor;
        case 'reaction':
          return (a.avgReactionMs - b.avgReactionMs) * factor;
        case 'overshoot':
          return (a.overshootRate - b.overshootRate) * factor;
      }
    });
  }, [filteredRuns, sortKey, sortDir, lang]);

  const summary = useMemo(() => {
    const totalSec = filteredRuns.reduce((acc, r) => acc + r.durationSec, 0);
    const totalKills = filteredRuns.reduce((acc, r) => acc + r.kills, 0);
    const avgAcc =
      filteredRuns.length > 0
        ? filteredRuns.reduce((acc, r) => acc + getEffectiveAcc(r), 0) / filteredRuns.length
        : 0;
    return {
      count: filteredRuns.length,
      totalMin: totalSec / 60,
      totalKills,
      avgAcc,
    };
  }, [filteredRuns]);

  const hasActiveFilter =
    scenarioFilter !== 'all' ||
    gameFilter !== 'all' ||
    peripheralFilter !== 'all' ||
    query.trim().length > 0;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'scenarioName' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="h-3 w-3 text-[var(--accent-red)]" />
    ) : (
      <ArrowUp className="h-3 w-3 text-[var(--accent-red)]" />
    );
  };

  const retentionNote = isEn
    ? `Keeps the last ${MAX_HISTORY_RUNS} runs · full scatter and velocity data for the latest ${FULL_TELEMETRY_RUN_LIMIT}`
    : `保留近 ${MAX_HISTORY_RUNS} 局 · 最近 ${FULL_TELEMETRY_RUN_LIMIT} 局含完整散点/速度曲线`;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onExportCsv}
          disabled={history.length === 0}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--accent-teal)]" />
          {isEn ? 'Export CSV' : '导出 CSV'}
        </button>
        <button
          type="button"
          onClick={onExportJson}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
        >
          <Download className="h-3.5 w-3.5" />
          {isEn ? 'Export Full JSON' : '导出完整备份 JSON'}
        </button>
        <button
          type="button"
          onClick={() => importRef.current?.click()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
        >
          <Upload className="h-3.5 w-3.5" />
          {isEn ? 'Import Backup' : '导入备份'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {history.length > 0 &&
          (confirmClear ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-red-border)] bg-[var(--accent-red-soft)] px-2.5 py-1 text-xs">
              <span className="font-semibold text-[var(--accent-red)]">
                {isEn ? `Clear all ${history.length} runs?` : `确认清空全部 ${history.length} 条记录？`}
              </span>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="cursor-pointer rounded bg-[var(--bg-card)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
              >
                {isEn ? 'Cancel' : '取消'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="cursor-pointer rounded bg-[var(--accent-red)] px-2 py-0.5 text-[11px] font-bold text-white"
              >
                {isEn ? 'Clear All' : '确认清空'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--accent-red-border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--accent-red)] transition hover:bg-[var(--accent-red-soft)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isEn ? 'Clear History' : '清空记录'}
            </button>
          ))}
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          {isEn ? 'Close' : '关闭'}
        </button>
      </div>
    </div>
  );

  return (
    <ModalShell
      open={open}
      lang={lang}
      onClose={onClose}
      eyebrow={isEn ? 'TRAINING HISTORY' : 'TRAINING HISTORY · 历史档案'}
      title={isEn ? 'Training Run History' : '训练历史记录'}
      subtitle={
        isEn
          ? `${history.length} local runs saved (up to ${MAX_HISTORY_RUNS}) · filter, sort, and export CSV / JSON backups`
          : `本地已保存 ${history.length} 局训练遥测（最多保留 ${MAX_HISTORY_RUNS} 局），支持多维筛选、排序与 CSV / JSON 备份`
      }
      maxWidthClass="max-w-6xl"
      headerRight={
        <span className="hidden md:inline-flex items-center rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--text-secondary)]">
          {retentionNote}
        </span>
      }
      footer={footer}
      bodyClassName="p-5 space-y-3.5"
    >
      <div className="md:hidden">
        <span className="inline-flex items-center rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--text-secondary)]">
          {retentionNote}
        </span>
      </div>
      <input
        ref={importRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onImportJson(file);
        }}
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-2.5">
        <select
          value={scenarioFilter}
          onChange={(e) => setScenarioFilter(e.target.value)}
          aria-label={isEn ? 'Filter by drill' : '按训练项目筛选'}
          className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
        >
          <option value="all">
            {isEn ? 'All drills' : '全部项目'} ({scenarioOptions.length})
          </option>
          {scenarioOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name}
            </option>
          ))}
        </select>

        <select
          value={gameFilter}
          onChange={(e) => setGameFilter(e.target.value)}
          aria-label={isEn ? 'Filter by game' : '按游戏筛选'}
          className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
        >
          <option value="all">{isEn ? 'All games' : '全部游戏'}</option>
          {gameOptions.map((gid) => (
            <option key={gid} value={gid}>
              {GAME_PRESETS[gid] ? formatGameName(gid, isEn) : gid}
            </option>
          ))}
        </select>

        <select
          value={peripheralFilter}
          onChange={(e) => setPeripheralFilter(e.target.value)}
          aria-label={isEn ? 'Filter by gear tag' : '按外设标签筛选'}
          className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
        >
          <option value="all">{isEn ? 'All gear' : '全部外设'}</option>
          {peripheralOptions.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
          <option value="__none__">{isEn ? 'No gear tag' : '未标记外设'}</option>
        </select>

        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isEn ? 'Search drill, game, gear, or sensitivity...' : '搜索项目、游戏、外设或灵敏度...'
            }
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
          />
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={() => {
              setScenarioFilter('all');
              setGameFilter('all');
              setPeripheralFilter('all');
              setQuery('');
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" />
            {isEn ? 'Reset' : '重置'}
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          {
            label: isEn ? 'Total Runs' : '总局数',
            value: `${summary.count}`,
            sub: hasActiveFilter
              ? isEn
                ? `of ${history.length} saved`
                : `总库 ${history.length} 局`
              : isEn
                ? 'All saved runs'
                : '全部历史样本',
            icon: <History className="h-3.5 w-3.5 text-[var(--accent-red)]" />,
          },
          {
            label: isEn ? 'Training Time' : '累计训练分钟',
            value: `${summary.totalMin.toFixed(1)} min`,
            sub: isEn
              ? `About ${Math.round(summary.totalMin * 60)}s of active training`
              : `约 ${Math.round(summary.totalMin * 60)} 秒有效训练`,
            icon: <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
          },
          {
            label: isEn ? 'Total Kills' : '总击杀',
            value: summary.totalKills.toLocaleString(),
            sub:
              summary.count > 0
                ? isEn
                  ? `${(summary.totalKills / summary.count).toFixed(1)} per run`
                  : `场均 ${(summary.totalKills / summary.count).toFixed(1)}`
                : isEn
                  ? 'No data yet'
                  : '暂无数据',
            icon: <Target className="h-3.5 w-3.5 text-[var(--accent-amber)]" />,
          },
          {
            label: isEn ? 'Average Accuracy' : '平均命中率',
            value: `${summary.avgAcc.toFixed(1)}%`,
            sub: isEn ? 'Tracking drills count time on target' : '跟枪项计入贴靶率',
            icon: <Crosshair className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] px-3.5 py-2.5 shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>{kpi.label}</span>
              {kpi.icon}
            </div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-[var(--text-primary)]">
              {kpi.value}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Recent Trend SVG Chart */}
      <RecentTrendChart runs={filteredRuns} lang={lang} onInspectRun={onInspectRun} />

      {/* Sortable Dense Data Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)]">
        <div className="ms-scroll max-h-[34vh] overflow-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border-main)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-secondary)]">
              <tr>
                <th className="px-3 py-2 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('timestamp')}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text-primary)]"
                  >
                    {isEn ? 'Date' : '时间'} {renderSortIcon('timestamp')}
                  </button>
                </th>
                <th className="px-3 py-2 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('scenarioName')}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text-primary)]"
                  >
                    {isEn ? 'Drill' : '项目'} {renderSortIcon('scenarioName')}
                  </button>
                </th>
                <th className="px-3 py-2 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('sensitivity')}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text-primary)]"
                  >
                    {isEn ? 'Game / Sens / cm360' : '游戏 / 灵敏度 / cm360'}{' '}
                    {renderSortIcon('sensitivity')}
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('score')}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text-primary)]"
                  >
                    {isEn ? 'Score' : '总分'} {renderSortIcon('score')}
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('accuracy')}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text-primary)]"
                  >
                    {isEn ? 'Hit / On-target' : '命中/贴靶'} {renderSortIcon('accuracy')}
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('reaction')}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text-primary)]"
                  >
                    {isEn ? 'Reaction ms' : '反应 ms'} {renderSortIcon('reaction')}
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('overshoot')}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text-primary)]"
                  >
                    {isEn ? 'Over / Undershoot' : '过冲/欠冲'} {renderSortIcon('overshoot')}
                  </button>
                </th>
                <th className="px-3 py-2 font-semibold">{isEn ? 'Gear' : '外设'}</th>
                <th className="px-3 py-2 text-right font-semibold">{isEn ? 'Actions' : '操作'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-main)]">
              {sortedRuns.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                    {history.length === 0
                      ? isEn
                        ? 'No runs yet. Play a drill to see it here!'
                        : '还没有训练记录，快去靶场打一局吧！'
                      : isEn
                        ? 'No runs match the current filters.'
                        : '没有符合当前筛选条件的记录。'}
                  </td>
                </tr>
              ) : (
                sortedRuns.map((run) => {
                  const isTrack = run.scoringMode === 'tracking';
                  const preset = GAME_PRESETS[run.gameId];
                  return (
                    <tr key={run.id} className="transition hover:bg-[var(--bg-card-hover)]">
                      <td className="font-mono-num whitespace-nowrap px-3 py-2 text-[11px] text-[var(--text-muted)]">
                        {formatRunDate(run.timestamp)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="max-w-[160px] truncate font-semibold text-[var(--text-primary)]">
                          {localizeScenarioName(run.scenarioId, run.scenarioName, lang)}
                        </div>
                        <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                          {Math.round(run.durationSec)}s · {run.kills} {isEn ? 'kills' : '击杀'}
                        </div>
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                        <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                          {isEn && preset ? formatGameName(run.gameId, true) : (preset?.shortName ?? run.gameId)}
                        </span>{' '}
                        <span className="font-bold text-[var(--text-primary)]">
                          {formatSens(run.sensitivity, run.gameId)}
                        </span>{' '}
                        <span className="text-[var(--text-muted)]">/ {run.cm360.toFixed(1)}cm</span>
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2 text-right font-extrabold text-[var(--text-primary)]">
                        {Math.round(run.score).toLocaleString()}
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2 text-right font-bold text-[var(--accent-teal)]">
                        {getEffectiveAcc(run).toFixed(1)}%
                        <span className="ml-0.5 text-[9.5px] font-normal text-[var(--text-muted)]">
                          {isTrack ? (isEn ? 'TRK' : '贴') : ''}
                        </span>
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2 text-right text-[var(--text-secondary)]">
                        {run.avgReactionMs > 0 ? Math.round(run.avgReactionMs) : '--'}
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2 text-right text-[11px]">
                        <span className="text-[var(--accent-red)]">
                          {(run.overshootRate * 100).toFixed(0)}%
                        </span>
                        <span className="mx-0.5 text-[var(--text-muted)]">/</span>
                        <span className="text-[var(--accent-amber)]">
                          {(run.undershootRate * 100).toFixed(0)}%
                        </span>
                      </td>
                      <td className="max-w-[120px] truncate px-3 py-2 text-[11px] text-[var(--text-muted)]">
                        {run.peripheralTag?.trim() || '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onInspectRun(run)}
                            title={isEn ? 'Inspect details' : '查看详情'}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)]"
                          >
                            <Eye className="h-3 w-3" />
                            {isEn ? 'Inspect' : '查看'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRun(run.id)}
                            title={isEn ? 'Delete run' : '删除记录'}
                            aria-label={isEn ? 'Delete run' : '删除记录'}
                            className="inline-flex cursor-pointer items-center rounded-md border border-[var(--border-main)] bg-[var(--bg-panel)] p-1 text-[var(--text-muted)] transition hover:border-[var(--accent-red-border)] hover:bg-[var(--accent-red-soft)] hover:text-[var(--accent-red)]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ModalShell>
  );
}

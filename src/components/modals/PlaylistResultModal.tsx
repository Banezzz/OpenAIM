import type React from 'react';
import { useMemo } from 'react';
import { CheckCircle2, ChevronRight, Clock, Crosshair, RotateCcw, Target, Timer, Trophy } from 'lucide-react';
import { formatDurationClock } from '../../core/keyLabels';
import type { RunTelemetry, TrainingPlaylist } from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { PlaylistArtwork } from '../common/PlaylistArtwork';

export interface PlaylistResultModalProps {
  open: boolean;
  playlist: TrainingPlaylist | null;
  runs: RunTelemetry[];
  onClose: () => void;
  onRestart: () => void;
  onInspectRun: (run: RunTelemetry) => void;
}

export function PlaylistResultModal({
  open,
  playlist,
  runs,
  onClose,
  onRestart,
  onInspectRun,
}: PlaylistResultModalProps): React.ReactElement | null {
  const stats = useMemo(() => {
    const totalDuration = runs.reduce((acc, r) => acc + r.durationSec, 0);
    const totalKills = runs.reduce((acc, r) => acc + r.kills, 0);
    const totalScore = runs.reduce((acc, r) => acc + r.score, 0);
    const accRuns = runs.map((r) => (r.scoringMode === 'tracking' ? r.trackingPct : r.accuracyPct));
    const avgAccuracy = accRuns.length > 0 ? accRuns.reduce((a, b) => a + b, 0) / accRuns.length : 0;
    const reactRuns = runs.filter((r) => r.avgReactionMs > 0);
    const avgReactionMs =
      reactRuns.length > 0
        ? reactRuns.reduce((acc, r) => acc + r.avgReactionMs, 0) / reactRuns.length
        : 0;
    const totalPlanned = playlist
      ? playlist.items.reduce((acc, item) => acc + Math.max(1, item.reps), 0)
      : runs.length;

    return {
      totalDuration,
      totalKills,
      totalScore,
      avgAccuracy,
      avgReactionMs,
      totalPlanned,
    };
  }, [playlist, runs]);

  if (!open || !playlist) return null;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <button
        type="button"
        onClick={onClose}
        className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
      >
        返回靶场
      </button>
      <button
        type="button"
        onClick={onRestart}
        className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        重新挑战清单
      </button>
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      eyebrow="PLAYLIST COMPLETE · 清单结算"
      title={playlist.name}
      subtitle={playlist.subtitle}
      maxWidthClass="max-w-3xl"
      darkHeader
      footer={footer}
      bodyClassName="p-5 space-y-4"
    >
      {/* Hero Banner */}
      <div
        className="flex flex-col gap-4 rounded-2xl border border-[var(--border-main)] p-4 sm:flex-row sm:items-center"
        style={{
          background:
            'linear-gradient(120deg, var(--accent-teal-soft) 0%, var(--bg-card) 55%, var(--accent-red-soft) 100%)',
        }}
      >
        <div className="aspect-[2/1] w-full shrink-0 overflow-hidden rounded-xl border border-[var(--border-main)] bg-[var(--bg-subtle)] sm:w-44">
          <PlaylistArtwork kind={playlist.illustration} className="h-full w-full rounded-none border-0" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-teal-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-teal)]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            训练清单已完成
          </div>
          <h3 className="mt-1.5 text-lg font-extrabold text-[var(--text-primary)]">{playlist.name}</h3>
          <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">{playlist.description}</p>
        </div>
        <div className="shrink-0 rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)]/90 px-4 py-2.5 text-right">
          <div className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
            <Trophy className="h-3 w-3 text-[var(--accent-amber)]" />
            累计总分
          </div>
          <div className="font-mono-num text-2xl font-black text-[var(--text-primary)]">
            {Math.round(stats.totalScore).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {[
          {
            label: '完成项目数',
            value: `${runs.length} / ${stats.totalPlanned}`,
            icon: <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
          },
          {
            label: '总训练时长',
            value: formatDurationClock(stats.totalDuration),
            icon: <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
          },
          {
            label: '总击杀',
            value: `${stats.totalKills}`,
            icon: <Target className="h-3.5 w-3.5 text-[var(--accent-red)]" />,
          },
          {
            label: '平均命中率',
            value: `${stats.avgAccuracy.toFixed(1)}%`,
            icon: <Crosshair className="h-3.5 w-3.5 text-[var(--accent-teal)]" />,
          },
          {
            label: '平均反应',
            value: stats.avgReactionMs > 0 ? `${Math.round(stats.avgReactionMs)} ms` : '--',
            icon: <Timer className="h-3.5 w-3.5 text-[var(--text-muted)]" />,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] px-3 py-2.5 shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
              <span>{kpi.label}</span>
              {kpi.icon}
            </div>
            <div className="font-mono-num mt-1 text-base font-extrabold text-[var(--text-primary)]">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Clickable Completed Runs List */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-4 py-2.5">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            分项记录（点击任意一项查看完整散点与诊断）
          </span>
          <span className="font-mono-num text-[11px] text-[var(--text-muted)]">共 {runs.length} 局</span>
        </div>

        {runs.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
            本次清单尚无已完成的训练记录。
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-main)]">
            {runs.map((run, idx) => {
              const isTracking = run.scoringMode === 'tracking';
              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => onInspectRun(run)}
                  className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[var(--bg-card-hover)]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-subtle)] text-[11px] font-bold text-[var(--text-secondary)]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {run.scenarioName}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {formatDurationClock(run.durationSec)} ·{' '}
                        {isTracking
                          ? `贴靶 ${run.onTargetSec.toFixed(1)}s`
                          : `${run.hits}/${run.shots} 命中 · ${run.kills} 击杀`}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-4 text-right">
                    <div>
                      <div className="font-mono-num text-sm font-extrabold text-[var(--text-primary)]">
                        {Math.round(run.score).toLocaleString()}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">总分</div>
                    </div>
                    <div className="hidden w-16 sm:block">
                      <div className="font-mono-num text-xs font-bold text-[var(--accent-teal)]">
                        {(isTracking ? run.trackingPct : run.accuracyPct).toFixed(1)}%
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {isTracking ? '贴靶率' : '命中率'}
                      </div>
                    </div>
                    <div className="hidden w-16 md:block">
                      <div className="font-mono-num text-xs font-semibold text-[var(--text-secondary)]">
                        {run.avgReactionMs > 0 ? `${Math.round(run.avgReactionMs)} ms` : '--'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">反应</div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[var(--text-muted)] transition group-hover:translate-x-0.5 group-hover:text-[var(--accent-red)]" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

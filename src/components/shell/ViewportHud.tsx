import React from 'react';
import {
  ArrowRight,
  Home,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Settings,
  X,
} from 'lucide-react';
import { WEAPON_SPECS } from '../../core/defaults';
import { formatDurationClock, formatKeyCode } from '../../core/keyLabels';
import type {
  ActivePlaylistRun,
  AppSettings,
  ComprehensiveSessionState,
  LiveHudSnapshot,
  QuickTweak,
  ScenarioConfig,
  TunerSessionState,
} from '../../core/types';
import { CrosshairOverlay } from '../common/CrosshairOverlay';

export interface ViewportHudProps {
  hud: LiveHudSnapshot;
  scenario: ScenarioConfig;
  settings: AppSettings;
  quickTweak: QuickTweak;
  isFullscreen: boolean;
  comprehensive: ComprehensiveSessionState;
  activePlaylist: ActivePlaylistRun | null;
  tunerSession: TunerSessionState | null;
  onStartSingle: () => void;
  onStartComprehensive: () => void;
  onOpenTuner: () => void;
  onResume: () => void;
  onRestart: () => void;
  onStopToIdle: () => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
  onCancelSession: () => void;
}

export function ViewportHud({
  hud,
  scenario,
  settings,
  quickTweak,
  isFullscreen,
  comprehensive,
  activePlaylist,
  tunerSession,
  onStartSingle,
  onStartComprehensive,
  onOpenTuner,
  onResume,
  onRestart,
  onStopToIdle,
  onOpenSettings,
  onToggleFullscreen,
  onCancelSession,
}: ViewportHudProps): React.ReactElement {
  const effectiveWeaponId = scenario.forcedWeapon ?? settings.game.weapon;
  const weaponSpec = WEAPON_SPECS[effectiveWeaponId];
  const isSniper = Boolean(weaponSpec?.isSniper);
  const crosshairProfile =
    hud.isScoped && !isSniper ? settings.crosshair.ads : settings.crosshair.primary;

  const targetDuration = Math.max(1, quickTweak.durationSec || scenario.defaultDurationSec);
  const displayClock =
    settings.training.freeplayMode && hud.phase === 'running'
      ? `∞ ${formatDurationClock(hud.elapsedSec)}`
      : formatDurationClock(hud.phase === 'idle' ? targetDuration : hud.timeRemainingSec);
  const timeProgress =
    hud.phase === 'idle' || settings.training.freeplayMode
      ? 1
      : Math.max(0, Math.min(1, hud.timeRemainingSec / targetDuration));

  const isTunerTrial =
    tunerSession !== null &&
    (tunerSession.stage === 'trial_a' || tunerSession.stage === 'trial_b');
  const isComprehensiveActive = comprehensive.active && !comprehensive.completed;
  const isPlaylistActive = activePlaylist !== null && !activePlaylist.completed;

  const sessionBannerText = isTunerTrial
    ? `盲测第 ${tunerSession.currentRound}/${tunerSession.totalRounds} 轮 · 灵敏度 ${tunerSession.stage === 'trial_b' ? 'B' : 'A'}（已隐藏数值）`
    : isComprehensiveActive
      ? `综合测试 · ${comprehensive.currentIndex + 1}/${comprehensive.scenarioIds.length} ${scenario.name}`
      : isPlaylistActive
        ? `${activePlaylist.playlist.name} · ${activePlaylist.currentIndex + 1}/${activePlaylist.expandedQueue.length} ${activePlaylist.expandedQueue[activePlaylist.currentIndex]?.label ?? scenario.name}`
        : null;

  const isTweakModified =
    Math.abs(quickTweak.sizeMultiplier - 1) > 0.001 ||
    Math.abs(quickTweak.speedMultiplier - 1) > 0.001;

  const restartKey = formatKeyCode(settings.controls.keybinds.restart);
  const moveKeys = `${formatKeyCode(settings.controls.keybinds.forward)}${formatKeyCode(settings.controls.keybinds.left)}${formatKeyCode(settings.controls.keybinds.backward)}${formatKeyCode(settings.controls.keybinds.right)}`;

  const speedPct = Math.max(0, Math.min(100, (hud.playerSpeed / 6.2) * 100));
  const warningDir = hud.flashState.warningDir;
  const blindAlpha = Math.max(0, Math.min(1, hud.flashState.blindAlpha));
  const flashFeedback = hud.flashState.feedbackText;
  const flashFeedbackSuccess =
    flashFeedback !== null &&
    (flashFeedback.includes('✓') || flashFeedback.includes('成功') || flashFeedback.includes('背闪'));

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      {/* Crosshair Overlay: full opacity in active/countdown, faint preview in idle */}
      {(hud.phase === 'running' || hud.phase === 'countdown') && (
        <CrosshairOverlay
          profile={crosshairProfile}
          sniper={settings.crosshair.sniper}
          isScoped={hud.isScoped}
          isSniper={isSniper}
          moveErrorNorm={hud.moveErrorNorm}
          fireErrorNorm={hud.fireErrorNorm}
          hitMarkerKind={settings.training.showHitFeedback ? hud.hitMarker.kind : 'none'}
          hitMarkerSeq={settings.training.showHitFeedback ? hud.hitMarker.seq : 0}
        />
      )}
      {hud.phase === 'idle' && (
        <div className="pointer-events-none absolute inset-0 opacity-35">
          <CrosshairOverlay
            profile={settings.crosshair.primary}
            sniper={settings.crosshair.sniper}
          />
        </div>
      )}

      {/* Flashbang directional warning edge glow */}
      {warningDir !== null && hud.phase === 'running' && (
        <div className="pointer-events-none absolute inset-0 z-20">
          {warningDir === 'left' && (
            <div
              className="absolute inset-y-0 left-0 w-36 animate-pulse"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255, 214, 102, 0.52) 0%, rgba(255, 255, 255, 0.22) 45%, transparent 100%)',
              }}
            />
          )}
          {warningDir === 'right' && (
            <div
              className="absolute inset-y-0 right-0 w-36 animate-pulse"
              style={{
                background:
                  'linear-gradient(270deg, rgba(255, 214, 102, 0.52) 0%, rgba(255, 255, 255, 0.22) 45%, transparent 100%)',
              }}
            />
          )}
          {warningDir === 'center' && (
            <div
              className="absolute inset-x-0 top-0 h-36 animate-pulse"
              style={{
                background:
                  'linear-gradient(180deg, rgba(255, 224, 130, 0.56) 0%, rgba(255, 255, 255, 0.2) 52%, transparent 100%)',
              }}
            />
          )}
          <div className="absolute left-1/2 top-24 -translate-x-1/2">
            <div className="rounded-full border border-amber-300/70 bg-amber-500/25 px-3.5 py-1 text-xs font-bold tracking-wide text-amber-100 shadow-lg backdrop-blur-sm">
              {warningDir === 'left'
                ? '◀ 左侧闪光 · 快背身!'
                : warningDir === 'right'
                  ? '右侧闪光 · 快背身! ▶'
                  : '▲ 高闪预警 · 快背身!'}
            </div>
          </div>
        </div>
      )}

      {/* Flashbang blind curtain (eye-safe dark flash option supported) */}
      {blindAlpha > 0.005 && (
        <div
          className="pointer-events-none absolute inset-0 z-30"
          style={{
            backgroundColor: settings.flash.darkFlash ? '#090C10' : '#F8FAFC',
            opacity: blindAlpha,
          }}
        />
      )}

      {/* Flashbang feedback toast (e.g. dodged) */}
      {flashFeedback && (
        <div className="pointer-events-none absolute left-1/2 top-28 z-40 -translate-x-1/2">
          <div
            className="rounded-full border px-3.5 py-1 text-xs font-bold tracking-wide shadow-lg backdrop-blur-sm"
            style={
              flashFeedbackSuccess
                ? {
                    backgroundColor: 'rgba(0, 185, 170, 0.24)',
                    borderColor: 'rgba(45, 212, 191, 0.8)',
                    color: '#CCFBF1',
                  }
                : {
                    backgroundColor: 'rgba(255, 70, 85, 0.24)',
                    borderColor: 'rgba(255, 70, 85, 0.75)',
                    color: '#FFE4E6',
                  }
            }
          >
            {flashFeedback}
          </div>
        </div>
      )}

      {/* Top HUD bar */}
      <div className="absolute inset-x-4 top-4 z-30 flex items-start justify-between gap-3">
        {/* Top-left: TIME REMAINING + FPS / RAW INPUT */}
        <div className="flex flex-col gap-2">
          <div
            className="relative min-w-[144px] overflow-hidden rounded-lg border border-white/8 bg-[#0A0F15]/75 px-3.5 py-2.5 backdrop-blur-xs"
            style={{ borderTop: '2px solid var(--accent-red)' }}
          >
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              TIME REMAINING
            </div>
            <div className="font-mono-num mt-0.5 text-[28px] font-bold leading-none tracking-tight text-white/92">
              {displayClock}
            </div>
            {/* Teal bottom hairline with live progress */}
            <div className="mt-2 h-[2px] w-full bg-white/10">
              <div
                className="h-full transition-[width] duration-150 ease-linear"
                style={{
                  width: `${timeProgress * 100}%`,
                  backgroundColor: 'var(--accent-teal)',
                }}
              />
            </div>
          </div>

          {settings.display.showPerfHud && (
            <div className="flex items-center gap-2.5 rounded-lg border border-white/8 bg-[#0A0F15]/70 px-3 py-1.5 backdrop-blur-xs">
              <div className="font-mono-num flex items-baseline gap-1.5 text-[11px]">
                <span className="text-[9.5px] font-semibold tracking-wider text-slate-400">
                  FPS
                </span>
                <span className="font-bold text-slate-100">
                  {hud.fps > 0 ? Math.round(hud.fps) : '—'}
                </span>
                {hud.frameTimeMs > 0 && (
                  <span className="text-[10px] text-slate-400">
                    / {hud.frameTimeMs.toFixed(1)}ms
                  </span>
                )}
              </div>
              <span className="h-3 w-[1px] bg-white/12" />
              <div className="flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: hud.rawInputActive ? '#2DD4BF' : '#F59E0B',
                  }}
                />
                <span style={{ color: hud.rawInputActive ? '#99F6E4' : '#FDE68A' }}>
                  {hud.rawInputActive ? 'RAW INPUT' : 'BROWSER'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Top-center: Active session banner */}
        {sessionBannerText && (
          <div className="pointer-events-auto flex max-w-[420px] items-center gap-2 rounded-full border border-white/15 bg-[#0B1118]/85 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md">
            <span
              className="h-2 w-2 shrink-0 animate-pulse rounded-full"
              style={{ backgroundColor: isTunerTrial ? '#2DD4BF' : 'var(--accent-red)' }}
            />
            <span className="truncate">{sessionBannerText}</span>
            <button
              type="button"
              onClick={onCancelSession}
              aria-label="退出当前流程"
              title="退出当前流程"
              className="ml-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-200 transition-colors hover:bg-white/20 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Top-right: HITS / SHOTS + contextual metrics + fullscreen */}
        <div className="flex flex-col items-end gap-2">
          <div
            className="min-w-[152px] rounded-lg border border-white/8 bg-[#0A0F15]/75 px-3.5 py-2.5 text-right backdrop-blur-xs"
            style={{ borderTop: '2px solid var(--accent-red)' }}
          >
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              {scenario.scoringMode === 'tracking'
                ? 'TRACKING'
                : scenario.scoringMode === 'schulte'
                  ? 'PROGRESS'
                  : 'HITS / SHOTS'}
            </div>
            <div className="font-mono-num mt-0.5 text-[28px] font-bold leading-none tracking-tight text-white/92">
              {scenario.scoringMode === 'tracking'
                ? `${hud.trackingPct.toFixed(1)}%`
                : `${hud.hits}/${hud.shots}`}
            </div>
            <div className="font-mono-num mt-1.5 flex items-center justify-end gap-2 text-[10.5px] text-slate-300">
              {scenario.scoringMode === 'tracking' ? (
                <>
                  <span style={{ color: '#5EEAD4' }}>贴靶率</span>
                  <span className="text-white/25">·</span>
                  <span>得分 {Math.round(hud.score)}</span>
                </>
              ) : scenario.scoringMode === 'schulte' ? (
                <>
                  <span style={{ color: '#5EEAD4' }}>
                    下一数字: {String(hud.schulteNext ?? 0).padStart(2, '0')}
                  </span>
                  <span className="text-white/25">·</span>
                  <span>{hud.accuracyPct.toFixed(0)}%</span>
                </>
              ) : (
                <>
                  <span style={{ color: '#5EEAD4' }}>{hud.accuracyPct.toFixed(0)}%</span>
                  <span className="text-white/25">·</span>
                  <span>{Math.round(hud.score)} 分</span>
                  {hud.streak >= 2 && (
                    <span
                      className="rounded px-1 py-0.5 text-[9.5px] font-bold leading-none text-white"
                      style={{ backgroundColor: 'var(--accent-red)' }}
                    >
                      ×{hud.streak}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? '退出全屏' : '进入全屏'}
            title={isFullscreen ? '退出全屏' : '进入全屏'}
            className="pointer-events-auto flex h-7 cursor-pointer items-center gap-1 rounded-md border border-white/12 bg-[#0A0F15]/70 px-2 text-[10.5px] font-medium text-slate-300 backdrop-blur-xs transition-colors hover:border-white/25 hover:text-white"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3 w-3" />
                <span>退出全屏</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3" />
                <span>全屏</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Pre-Aim error toast */}
      {hud.preaimLastErrorDeg != null && hud.phase === 'running' && (
        <div className="pointer-events-none absolute left-1/2 top-[60%] z-30 -translate-x-1/2">
          <div
            className="font-mono-num rounded-full border bg-[#0A0F15]/82 px-3 py-1 text-[11px] font-bold backdrop-blur-xs"
            style={{
              borderColor:
                hud.preaimLastErrorDeg <= 2.0
                  ? 'rgba(45, 212, 191, 0.7)'
                  : hud.preaimLastErrorDeg <= 5.0
                    ? 'rgba(245, 158, 11, 0.7)'
                    : 'rgba(255, 70, 85, 0.75)',
              color:
                hud.preaimLastErrorDeg <= 2.0
                  ? '#5EEAD4'
                  : hud.preaimLastErrorDeg <= 5.0
                    ? '#FCD34D'
                    : '#FDA4AF',
            }}
          >
            预瞄误差 {hud.preaimLastErrorDeg.toFixed(1)}°
          </div>
        </div>
      )}

      {/* Counter-strafe velocity gauge (bottom-center during movement drills) */}
      {scenario.allowPlayerMove && hud.phase === 'running' && (
        <div className="pointer-events-none absolute bottom-10 left-1/2 z-30 w-56 -translate-x-1/2">
          <div className="rounded-lg border border-white/10 bg-[#0A0F15]/78 px-3 py-2 backdrop-blur-xs">
            <div className="mb-1 flex items-center justify-between text-[10px] font-bold">
              <span
                style={{
                  color: hud.counterStrafeClean ? '#2DD4BF' : '#FB7185',
                }}
              >
                {hud.counterStrafeClean ? '● 急停稳定' : '● 跑打偏移'}
              </span>
              <span className="font-mono-num text-slate-300">
                {hud.playerSpeed.toFixed(1)} m/s
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className="h-full rounded-full transition-[width,background-color] duration-75"
                style={{
                  width: `${speedPct}%`,
                  backgroundColor: hud.counterStrafeClean
                    ? '#2DD4BF'
                    : speedPct > 65
                      ? '#FF4655'
                      : '#F59E0B',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Countdown overlay */}
      {hud.phase === 'countdown' && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/20">
          <div className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#00B9AA]/70 bg-[#0A0F15]/70 shadow-2xl backdrop-blur-xs">
            <div className="absolute inset-1.5 rounded-full border border-[#FF4655]/55" />
            <span className="font-mono-num text-5xl font-black text-white">
              {Math.max(1, Math.ceil(hud.countdownValue))}
            </span>
          </div>
          <div className="mt-3 text-xs font-semibold tracking-[0.18em] text-slate-200">
            {scenario.name} · 准备瞄准
          </div>
        </div>
      )}

      {/* Idle tactical start overlay matching mslab.gg */}
      {hud.phase === 'idle' && (
        <div className="pointer-events-none absolute inset-0 z-[25] flex flex-col items-center justify-center bg-gradient-to-b from-[#0A0F15]/25 via-[#0A0F15]/48 to-[#0A0F15]/35 px-6 text-center">
          <div className="flex max-w-lg flex-col items-center">
            {isTunerTrial ? (
              <>
                <span
                  className="text-[11px] font-bold tracking-[0.16em]"
                  style={{ color: '#2DD4BF' }}
                >
                  灵敏度盲测 · 第 {tunerSession.currentRound}/{tunerSession.totalRounds} 轮
                </span>
                <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-[34px]">
                  测试 灵敏度 {tunerSession.stage === 'trial_b' ? 'B' : 'A'}
                </h1>
                <p className="mt-2.5 max-w-md text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                  当前档位数值已隐藏。请专注完成本轮「{scenario.name}」，对比两档手感后做出选择。
                </p>
                <div className="pointer-events-auto mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onStartSingle}
                    className="ms-btn-primary-darkring flex h-11 items-center gap-2 px-7 text-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>
                      开始测试 灵敏度 {tunerSession.stage === 'trial_b' ? 'B' : 'A'}
                    </span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onCancelSession}
                  className="pointer-events-auto mt-4 cursor-pointer text-xs font-medium text-slate-400 transition-colors hover:text-white"
                >
                  退出盲测流程
                </button>
              </>
            ) : isComprehensiveActive ? (
              <>
                <span
                  className="text-[11px] font-bold tracking-[0.16em]"
                  style={{ color: 'var(--accent-red)' }}
                >
                  综合测试 · 第 {comprehensive.currentIndex + 1}/{comprehensive.scenarioIds.length} 项
                </span>
                <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-[34px]">
                  {comprehensive.currentIndex === 0
                    ? '开始鼠标掌控测试'
                    : scenario.name}
                </h1>
                <p className="mt-2.5 max-w-md text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                  {comprehensive.currentIndex === 0
                    ? '依次完成四目标、人物跟枪、三目标、单球连击和反应单球。系统将综合分析点击精度、持续追踪、连续定位与视觉反应，完成后给出灵敏度建议。'
                    : scenario.description}
                </p>
                <div className="pointer-events-auto mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onStartSingle}
                    className="ms-btn-primary-darkring flex h-11 items-center gap-2 px-8 text-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>开始第 {comprehensive.currentIndex + 1} 项</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onCancelSession}
                  className="pointer-events-auto mt-4 cursor-pointer text-xs font-medium text-slate-400 transition-colors hover:text-white"
                >
                  退出综合测试
                </button>
              </>
            ) : isPlaylistActive ? (
              <>
                <span
                  className="text-[11px] font-bold tracking-[0.16em]"
                  style={{ color: 'var(--accent-red)' }}
                >
                  训练清单 · {activePlaylist.playlist.name} ({activePlaylist.currentIndex + 1}/
                  {activePlaylist.expandedQueue.length})
                </span>
                <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-[34px]">
                  {activePlaylist.expandedQueue[activePlaylist.currentIndex]?.label ?? scenario.name}
                </h1>
                <p className="mt-2.5 max-w-md text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                  {scenario.description}
                </p>
                <div className="pointer-events-auto mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onStartSingle}
                    className="ms-btn-primary-darkring flex h-11 items-center gap-2 px-8 text-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>开始第 {activePlaylist.currentIndex + 1} 项</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onCancelSession}
                  className="pointer-events-auto mt-4 cursor-pointer text-xs font-medium text-slate-400 transition-colors hover:text-white"
                >
                  退出训练清单
                </button>
              </>
            ) : (
              <>
                {/* Scenario tags + active modifier pills */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span
                    className="text-[11.5px] font-bold tracking-[0.14em]"
                    style={{ color: 'var(--accent-red)' }}
                  >
                    {scenario.tags.join(' · ')}
                  </span>
                  {isTweakModified && (
                    <span className="font-mono-num rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      微调 {quickTweak.sizeMultiplier.toFixed(2)}× / {quickTweak.speedMultiplier.toFixed(2)}×
                    </span>
                  )}
                  {settings.flash.enabled && (
                    <span className="rounded-full border border-teal-400/50 bg-teal-500/15 px-2 py-0.5 text-[10px] font-semibold text-teal-200">
                      背闪已开启
                    </span>
                  )}
                </div>

                <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-[36px]">
                  {scenario.name}
                </h1>
                <p className="mt-2.5 max-w-md text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                  {scenario.description}
                </p>

                {/* Primary & secondary CTAs */}
                <div className="pointer-events-auto mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onStartSingle}
                    className="ms-btn-primary-darkring flex h-11 items-center gap-2 px-6 text-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>开始训练 · {scenario.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStartComprehensive}
                    className="flex h-11 cursor-pointer items-center gap-1.5 rounded-[10px] border border-white/20 bg-white/8 px-4 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-colors hover:border-white/35 hover:bg-white/14"
                  >
                    <span>开始 5 项综合测试</span>
                  </button>
                </div>

                {/* Teal tuner quick link */}
                <button
                  type="button"
                  onClick={onOpenTuner}
                  className="pointer-events-auto mt-4 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold transition-opacity hover:opacity-85"
                  style={{ color: '#2DD4BF' }}
                >
                  <span>或进入灵敏度盲测调试</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {/* Keycap legend */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-[11px] text-slate-400">
              <span>鼠标移动 瞄准</span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  左键
                </kbd>
                <span>射击</span>
              </span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  右键
                </kbd>
                <span>开镜</span>
              </span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="font-mono-num rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  {moveKeys}
                </kbd>
                <span>移动</span>
              </span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="font-mono-num rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  {restartKey}
                </kbd>
                <span>重启</span>
              </span>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="font-mono-num rounded border border-white/20 bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  ESC
                </kbd>
                <span>暂停</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Pause overlay */}
      {hud.phase === 'paused' && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#090D12]/65 p-4 backdrop-blur-[5px]">
          <div
            className="w-full max-w-xs overflow-hidden rounded-2xl border border-white/14 bg-[#121922]/92 shadow-2xl"
            style={{ borderTop: '3px solid var(--accent-red)' }}
          >
            <div className="border-b border-white/10 px-6 py-4 text-center">
              <div
                className="text-[10px] font-bold uppercase tracking-[0.18em]"
                style={{ color: 'var(--accent-red)' }}
              >
                PAUSED
              </div>
              <h2 className="mt-1 text-lg font-bold text-white">训练已暂停</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {scenario.name} · 剩余 {formatDurationClock(hud.timeRemainingSec)}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 p-5">
              <button
                type="button"
                onClick={onResume}
                className="ms-btn-primary-darkring flex h-10 w-full items-center justify-center gap-2 text-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>继续训练</span>
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/14 bg-white/6 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/12"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>重新开始 ({restartKey})</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-teal-400/35 bg-teal-500/12 text-xs font-semibold text-teal-200 transition-colors hover:bg-teal-500/20"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>打开设置</span>
              </button>
              <button
                type="button"
                onClick={onStopToIdle}
                className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-slate-400 transition-colors hover:bg-white/6 hover:text-white"
              >
                <Home className="h-3.5 w-3.5" />
                <span>返回主页</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-left tactical watermark */}
      <div className="pointer-events-none absolute bottom-3.5 left-4 z-20 flex flex-col leading-tight">
        <span className="font-mono-num text-[11px] font-semibold tracking-[0.18em] text-white/40">
          RANGE // {scenario.arena.toUpperCase()}
        </span>
        <span className="mt-0.5 text-[10px] text-white/30">
          {restartKey} 重启 · ESC 菜单
        </span>
      </div>

      {/* Bottom-right live flash counter when enabled */}
      {settings.flash.enabled && hud.phase === 'running' && (
        <div className="pointer-events-none absolute bottom-3.5 right-4 z-20 rounded-md border border-teal-400/30 bg-[#0A0F15]/72 px-2.5 py-1 text-[10px] font-semibold text-teal-200 backdrop-blur-xs">
          背闪成功{' '}
          <span className="font-mono-num font-bold">
            {hud.flashState.dodged}/{hud.flashState.total}
          </span>
        </div>
      )}
    </div>
  );
}

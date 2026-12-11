import type React from 'react';
import { useEffect, useState } from 'react';
import { ArrowRight, Crosshair, Gauge, Mouse } from 'lucide-react';
import { GAME_PRESETS } from '../../core/defaults';
import { calcCmPer360, calcEdpi, calcInPer360, getYawForGame } from '../../core/sensitivity';
import type { AppSettings, GameId } from '../../core/types';
import { formatGameBadge, formatGameName } from './modalLocale';

export interface OnboardingModalProps {
  open: boolean;
  settings: AppSettings;
  onComplete: (game: GameId, sens: number, dpi: number) => void;
}

const GAME_ORDER: GameId[] = ['valorant', 'cs2', 'apex', 'delta', 'ow2', 'custom'];
const DPI_QUICK_VALUES = [400, 800, 1600, 3200];

function describeCmBand(cm360: number, isEn: boolean): { label: string; toneClass: string } {
  if (cm360 >= 55) {
    return {
      label: isEn ? 'Low Sens · Stable' : '低敏稳控',
      toneClass: 'text-[#00B9AA] bg-[var(--accent-teal-soft)]',
    };
  }
  if (cm360 >= 30) {
    return {
      label: isEn ? 'Balanced Range' : '均衡区间',
      toneClass: 'text-[#00B9AA] bg-[var(--accent-teal-soft)]',
    };
  }
  if (cm360 >= 18) {
    return {
      label: isEn ? 'Medium-High Sens · Agile' : '中高敏灵活',
      toneClass: 'text-[var(--accent-amber)] bg-amber-500/10',
    };
  }
  return {
    label: isEn ? 'Very High Sens' : '极高敏',
    toneClass: 'text-[var(--accent-red)] bg-[var(--accent-red-soft)]',
  };
}

export function OnboardingModal({
  open,
  settings,
  onComplete,
}: OnboardingModalProps): React.ReactElement | null {
  const [selectedGame, setSelectedGame] = useState<GameId>(settings.game.activeGame);
  const [sensMap, setSensMap] = useState<Record<GameId, string>>(() => ({
    valorant: String(settings.game.sensByGame.valorant),
    cs2: String(settings.game.sensByGame.cs2),
    apex: String(settings.game.sensByGame.apex),
    delta: String(settings.game.sensByGame.delta),
    ow2: String(settings.game.sensByGame.ow2),
    custom: String(settings.game.sensByGame.custom),
  }));
  const [dpiText, setDpiText] = useState<string>(String(settings.game.dpi));

  useEffect(() => {
    if (!open) return;
    setSelectedGame(settings.game.activeGame);
    setSensMap({
      valorant: String(settings.game.sensByGame.valorant),
      cs2: String(settings.game.sensByGame.cs2),
      apex: String(settings.game.sensByGame.apex),
      delta: String(settings.game.sensByGame.delta),
      ow2: String(settings.game.sensByGame.ow2),
      custom: String(settings.game.sensByGame.custom),
    });
    setDpiText(String(settings.game.dpi));
  }, [open, settings]);

  if (!open) return null;

  const isEn = settings.display.language === 'en-US';

  const rawSens = Number(sensMap[selectedGame]);
  const preset = GAME_PRESETS[selectedGame];
  const validSens = Number.isFinite(rawSens) && rawSens > 0 ? Math.min(50, Math.max(0.001, rawSens)) : preset.defaultSens;
  const rawDpi = Number(dpiText);
  const validDpi = Number.isFinite(rawDpi) && rawDpi >= 50 ? Math.min(32000, Math.round(rawDpi)) : 800;

  const yaw = getYawForGame(selectedGame, settings.game.customYaw);
  const cm360 = calcCmPer360(validSens, validDpi, yaw);
  const in360 = calcInPer360(validSens, validDpi, yaw);
  const edpi = calcEdpi(validSens, validDpi);
  const band = describeCmBand(cm360, isEn);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onComplete(selectedGame, validSens, validDpi);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Game and sensitivity setup' : '初始化游戏与灵敏度'}
    >
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-[640px] rounded-2xl overflow-hidden bg-[var(--bg-panel)] border border-[var(--border-main)] shadow-[var(--shadow-modal)]"
      >
        {/* Top coral tactical accent bar with subtle teal notch */}
        <div className="flex h-1.5 w-full">
          <div className="flex-1 bg-[var(--accent-red)]" />
          <div className="w-20 bg-[var(--accent-teal)]" />
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.16em] uppercase text-[var(--accent-red)]">
                <Crosshair className="w-3.5 h-3.5" />
                <span>OPENAIM · QUICK SETUP</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {isEn ? 'Pick your main game & sensitivity' : '选择主玩游戏与灵敏度'}
              </h1>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                {isEn
                  ? 'We sync your 3D range feel to the real in-game YAW and FOV. Everything can be changed later.'
                  : '我们将按真实游戏 YAW 与 FOV 精确同步你的 3D 靶场手感，所有参数稍后均可随时调整。'}
              </p>
            </div>
            <div className="hidden sm:flex flex-col items-end shrink-0 px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)]">
              <span className="text-[10px] tracking-wider uppercase text-[var(--text-muted)]">{isEn ? 'Local · Offline' : '本地离线'}</span>
              <span className="text-xs font-semibold text-[var(--text-primary)]">{isEn ? 'OpenAim · Open FPS Aim Lab' : 'OpenAim · 开源练枪室'}</span>
            </div>
          </div>

          {/* 2x3 Game Picker Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="font-medium">{isEn ? 'Target game preset' : '目标游戏预设'}</span>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                YAW {yaw.toFixed(4)}°/count · HFOV {selectedGame === 'custom' ? settings.game.customHfov : preset.baseHfov}°
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {GAME_ORDER.map((id) => {
                const g = GAME_PRESETS[id];
                const badge = formatGameBadge(id, isEn);
                const isActive = selectedGame === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedGame(id)}
                    className={`group relative text-left px-3.5 py-3 rounded-xl border transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/45 shadow-md'
                        : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-bold tracking-[0.12em] uppercase ${
                          isActive ? 'text-[#00B9AA]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {g.shortName}
                      </span>
                      {badge ? (
                        <span
                          className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                            isActive
                              ? 'bg-[#00B9AA]/20 text-[#2DD4BF] border border-[#00B9AA]/40'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {badge}
                        </span>
                      ) : isActive ? (
                        <span className="w-2 h-2 rounded-full bg-[#00B9AA] shadow-[0_0_8px_#00B9AA]" />
                      ) : null}
                    </div>
                    <div className="mt-1 text-sm font-bold leading-snug">{formatGameName(id, isEn)}</div>
                    <div
                      className={`mt-1 text-[10px] font-mono-num ${
                        isActive ? 'text-white/60' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {isEn ? 'Default' : '默认'} {g.defaultSens}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sensitivity & DPI Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2">
              <label
                htmlFor="onboarding-sens-input"
                className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-[var(--accent-red)]" />
                  {isEn
                    ? `In-game sensitivity (${formatGameName(selectedGame, true)})`
                    : `游戏内灵敏度（${preset.name}）`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSensMap((prev) => ({
                      ...prev,
                      [selectedGame]: String(preset.defaultSens),
                    }))
                  }
                  className="text-[11px] font-normal text-[var(--text-muted)] hover:text-[var(--accent-red)] cursor-pointer"
                >
                  {isEn ? 'Reset to' : '重置'} {preset.defaultSens}
                </button>
              </label>
              <input
                id="onboarding-sens-input"
                type="number"
                step="0.001"
                min="0.001"
                max="50"
                value={sensMap[selectedGame]}
                onChange={(e) =>
                  setSensMap((prev) => ({
                    ...prev,
                    [selectedGame]: e.target.value,
                  }))
                }
                className="w-full px-3 py-2.5 text-2xl font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)] focus:ring-2 focus:ring-[var(--accent-red-soft)]"
              />
              <p className="text-[11px] text-[var(--text-muted)]">
                {isEn
                  ? 'Up to 3 decimals. Not sure? Use the blind tuner once you are in.'
                  : '支持最多 3 位小数，不确定可在进入后使用盲测调试器。'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2">
              <label
                htmlFor="onboarding-dpi-input"
                className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Mouse className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                  {isEn ? 'Mouse DPI' : '鼠标 DPI'}
                </span>
                <span className="text-[11px] font-normal text-[var(--text-muted)]">
                  {isEn ? 'Used for cm/360°' : '用于计算 cm/360°'}
                </span>
              </label>
              <input
                id="onboarding-dpi-input"
                type="number"
                step="50"
                min="50"
                max="32000"
                value={dpiText}
                onChange={(e) => setDpiText(e.target.value)}
                className="w-full px-3 py-2.5 text-2xl font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-teal)] focus:ring-2 focus:ring-[var(--accent-teal-soft)]"
              />
              <div className="flex items-center gap-1.5">
                {DPI_QUICK_VALUES.map((d) => {
                  const active = validDpi === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDpiText(String(d))}
                      className={`flex-1 py-1 text-[11px] font-mono-num font-semibold rounded-md border transition cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-transparent hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Live Readout Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-main)]">
            <div className="flex items-center gap-5">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">cm/360°</div>
                <div className="text-lg font-bold font-mono-num text-[var(--text-primary)]">
                  {cm360.toFixed(1)} <span className="text-xs font-normal text-[var(--text-muted)]">cm</span>
                </div>
              </div>
              <div className="h-7 w-px bg-[var(--border-strong)]" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">eDPI</div>
                <div className="text-lg font-bold font-mono-num text-[var(--text-primary)]">
                  {Math.round(edpi)}
                </div>
              </div>
              <div className="hidden sm:block h-7 w-px bg-[var(--border-strong)]" />
              <div className="hidden sm:block">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">in/360°</div>
                <div className="text-sm font-semibold font-mono-num text-[var(--text-secondary)]">
                  {in360.toFixed(2)} in
                </div>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${band.toneClass}`}>
              {band.label}
            </span>
          </div>

          {/* CTA */}
          <div className="flex items-center justify-between gap-4 pt-1">
            <span className="text-xs text-[var(--text-muted)]">
              {isEn
                ? 'All training data stays in your local browser. No sign-in required.'
                : '所有训练数据仅保存在本地浏览器，无需登录。'}
            </span>
            <button
              type="submit"
              className="ms-btn-primary inline-flex items-center gap-2 px-6 py-3 text-sm shrink-0"
            >
              <span>{isEn ? 'Enter OpenAim' : '进入 OpenAim'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

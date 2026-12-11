import type React from 'react';
import { useEffect, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Link2, Ruler } from 'lucide-react';
import { GAME_PRESETS } from '../../core/defaults';
import {
  calcCmPer360,
  calcEdpi,
  calcSensFromCm360,
  getActiveSens,
  getYawForGame,
} from '../../core/sensitivity';
import type { AppSettings, GameId } from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { formatGameName } from './modalLocale';

export interface ConverterModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onApply: (game: GameId, sens: number, dpi: number, customYaw?: number) => void;
}

const GAME_ORDER: GameId[] = ['valorant', 'cs2', 'apex', 'delta', 'ow2', 'custom'];
const DPI_CHIPS = [400, 800, 1600, 3200];
const INCH_TO_CM = 2.54;

export function ConverterModal({
  open,
  settings,
  onClose,
  onApply,
}: ConverterModalProps): React.ReactElement | null {
  const [fromGame, setFromGame] = useState<GameId>(settings.game.activeGame);
  const [sourceSensText, setSourceSensText] = useState<string>(String(getActiveSens(settings.game)));
  const [sourceDpiText, setSourceDpiText] = useState<string>(String(settings.game.dpi));
  const [targetDpiText, setTargetDpiText] = useState<string>(String(settings.game.dpi));
  const [sameDpi, setSameDpi] = useState<boolean>(true);
  const [customYawText, setCustomYawText] = useState<string>(String(settings.game.customYaw));
  const [cmInputText, setCmInputText] = useState<string>('');
  const [inInputText, setInInputText] = useState<string>('');
  const [editingDistance, setEditingDistance] = useState<'none' | 'cm' | 'in'>('none');
  const [copiedId, setCopiedId] = useState<GameId | null>(null);

  useEffect(() => {
    if (!open) return;
    const g = settings.game.activeGame;
    const sens = getActiveSens(settings.game);
    const dpi = settings.game.dpi;
    const cYaw = settings.game.customYaw;
    const cm = calcCmPer360(sens, dpi, getYawForGame(g, cYaw));
    setFromGame(g);
    setSourceSensText(sens.toFixed(3));
    setSourceDpiText(String(dpi));
    setTargetDpiText(String(dpi));
    setSameDpi(true);
    setCustomYawText(String(cYaw));
    setCmInputText(cm.toFixed(2));
    setInInputText((cm / INCH_TO_CM).toFixed(2));
    setEditingDistance('none');
    setCopiedId(null);
  }, [open, settings]);

  const rawCustomYaw = Number(customYawText);
  const safeCustomYaw =
    Number.isFinite(rawCustomYaw) && rawCustomYaw >= 0.0005 ? rawCustomYaw : settings.game.customYaw;

  const rawSourceDpi = Number(sourceDpiText);
  const safeSourceDpi = Number.isFinite(rawSourceDpi) && rawSourceDpi >= 50 ? rawSourceDpi : 800;

  const rawTargetDpi = Number(sameDpi ? sourceDpiText : targetDpiText);
  const safeTargetDpi = Number.isFinite(rawTargetDpi) && rawTargetDpi >= 50 ? rawTargetDpi : safeSourceDpi;

  const rawSourceSens = Number(sourceSensText);
  const safeSourceSens =
    Number.isFinite(rawSourceSens) && rawSourceSens > 0
      ? rawSourceSens
      : GAME_PRESETS[fromGame].defaultSens;

  const fromYaw = getYawForGame(fromGame, safeCustomYaw);
  const cm360 = calcCmPer360(safeSourceSens, safeSourceDpi, fromYaw);
  const in360 = cm360 / INCH_TO_CM;

  const displayedCm = editingDistance === 'cm' ? cmInputText : cm360.toFixed(2);
  const displayedIn = editingDistance === 'in' ? inInputText : in360.toFixed(2);

  const handleCmChange = (next: string) => {
    setEditingDistance('cm');
    setCmInputText(next);
    const val = Number(next);
    if (Number.isFinite(val) && val >= 1 && val <= 500) {
      const nextSens = calcSensFromCm360(val, safeSourceDpi, fromYaw);
      setSourceSensText(nextSens.toFixed(4));
      setInInputText((val / INCH_TO_CM).toFixed(2));
    }
  };

  const handleInChange = (next: string) => {
    setEditingDistance('in');
    setInInputText(next);
    const val = Number(next);
    if (Number.isFinite(val) && val >= 0.5 && val <= 200) {
      const cm = val * INCH_TO_CM;
      const nextSens = calcSensFromCm360(cm, safeSourceDpi, fromYaw);
      setSourceSensText(nextSens.toFixed(4));
      setCmInputText(cm.toFixed(2));
    }
  };

  const handleSourceDpiChange = (next: string) => {
    setSourceDpiText(next);
    if (sameDpi) {
      setTargetDpiText(next);
    }
    setEditingDistance('none');
  };

  const handleCopy = (id: GameId, val: number) => {
    const formatted = val.toFixed(3);
    void navigator.clipboard?.writeText(formatted).catch(() => undefined);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  const handleApplyRow = (id: GameId, convertedSens: number) => {
    const rounded = Math.round(convertedSens * 1000) / 1000;
    onApply(id, rounded, Math.round(safeTargetDpi), id === 'custom' ? safeCustomYaw : undefined);
    onClose();
  };

  const isEn = settings.display.language === 'en-US';
  return (
    <ModalShell
      lang={settings.display.language}
      open={open}
      onClose={onClose}
      darkHeader
      eyebrow="SENSITIVITY CALCULATOR"
      title={isEn ? 'Cross-Game Sensitivity & DPI Converter' : '跨游戏灵敏度与 DPI 计算器'}
      subtitle={
        isEn
          ? 'Lossless FPS sensitivity conversion via physical 360° turn distance (cm/360°), including DPI migration'
          : '按物理 360° 移动距离（cm/360°）无损换算各 FPS 游戏灵敏度，支持不同 DPI 迁移'
      }
      maxWidthClass="max-w-3xl"
      footer={
        <div className="flex items-center justify-between w-full text-xs text-[var(--text-muted)]">
          <span>
            {isEn
              ? 'Formula: cm/360° = (360 ÷ (Sens × DPI × YAW)) × 2.54'
              : '公式：cm/360° = (360 ÷ (Sens × DPI × YAW)) × 2.54'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer transition"
          >
            {isEn ? 'Close' : '关闭'}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Source Game & Sensitivity / DPI Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-7 p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--accent-red)]" />
                {isEn ? 'Source Setup' : '来源参数'}
              </span>
              <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                {isEn ? 'Source eDPI' : '来源 eDPI'} {Math.round(calcEdpi(safeSourceSens, safeSourceDpi))}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  {isEn ? 'Source Game' : '来源游戏'}
                </label>
                <select
                  value={fromGame}
                  onChange={(e) => {
                    const nextG = e.target.value as GameId;
                    setFromGame(nextG);
                    setSourceSensText(settings.game.sensByGame[nextG].toFixed(3));
                    setEditingDistance('none');
                  }}
                  className="w-full px-2.5 py-2 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
                >
                  {GAME_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {isEn
                        ? formatGameName(id, true)
                        : `${GAME_PRESETS[id].name}（${GAME_PRESETS[id].shortName}）`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  {isEn ? 'Source Sensitivity' : '来源灵敏度'}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="100"
                  value={sourceSensText}
                  onChange={(e) => {
                    setEditingDistance('none');
                    setSourceSensText(e.target.value);
                  }}
                  className="w-full px-2.5 py-2 text-xs font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  {isEn ? 'Source DPI' : '来源 DPI'}
                </label>
                <input
                  type="number"
                  step="50"
                  min="50"
                  max="32000"
                  value={sourceDpiText}
                  onChange={(e) => handleSourceDpiChange(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
                />
                <div className="flex gap-1 pt-0.5">
                  {DPI_CHIPS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleSourceDpiChange(String(d))}
                      className={`flex-1 py-0.5 text-[10px] font-mono-num rounded border cursor-pointer ${
                        Math.round(safeSourceDpi) === d
                          ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-transparent hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                    {isEn ? 'Target DPI' : '目标 DPI'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !sameDpi;
                      setSameDpi(next);
                      if (next) setTargetDpiText(sourceDpiText);
                    }}
                    className={`inline-flex items-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                      sameDpi ? 'text-[var(--accent-teal)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <Link2 className="w-3 h-3" />
                    {sameDpi ? (isEn ? 'Synced' : '已同步') : isEn ? 'Separate' : '独立设置'}
                  </button>
                </div>
                <input
                  type="number"
                  step="50"
                  min="50"
                  max="32000"
                  disabled={sameDpi}
                  value={sameDpi ? sourceDpiText : targetDpiText}
                  onChange={(e) => setTargetDpiText(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] disabled:opacity-60 focus:outline-none focus:border-[var(--accent-teal)]"
                />
                <div className="flex gap-1 pt-0.5">
                  {DPI_CHIPS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setSameDpi(false);
                        setTargetDpiText(String(d));
                      }}
                      className={`flex-1 py-0.5 text-[10px] font-mono-num rounded border cursor-pointer ${
                        !sameDpi && Math.round(safeTargetDpi) === d
                          ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-transparent hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Direct Physical Distance Lock */}
          <div className="md:col-span-5 p-4 rounded-xl bg-[var(--bg-dark)] text-white border border-white/10 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-[#00B9AA]">
                <Ruler className="w-3.5 h-3.5" />
                {isEn ? 'Physical Turn Distance' : '锁定物理距离'}
              </span>
              <span className="text-[10px] text-white/55">{isEn ? 'Two-way editable' : '可直接反算'}</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[10px] uppercase tracking-wider text-white/60">cm/360°</label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="500"
                  value={displayedCm}
                  onFocus={() => {
                    setCmInputText(cm360.toFixed(2));
                    setEditingDistance('cm');
                  }}
                  onBlur={() => setEditingDistance('none')}
                  onChange={(e) => handleCmChange(e.target.value)}
                  className="w-full px-2.5 py-2 text-lg font-bold font-mono-num rounded-lg bg-white/8 border border-white/20 text-white focus:outline-none focus:border-[#00B9AA]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] uppercase tracking-wider text-white/60">in/360°</label>
                <input
                  type="number"
                  step="0.2"
                  min="0.5"
                  max="200"
                  value={displayedIn}
                  onFocus={() => {
                    setInInputText(in360.toFixed(2));
                    setEditingDistance('in');
                  }}
                  onBlur={() => setEditingDistance('none')}
                  onChange={(e) => handleInChange(e.target.value)}
                  className="w-full px-2.5 py-2 text-lg font-bold font-mono-num rounded-lg bg-white/8 border border-white/20 text-white focus:outline-none focus:border-[#00B9AA]"
                />
              </div>
            </div>

            <div className="space-y-1 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-[10px] text-white/65">
                <span>{isEn ? 'Custom Game YAW (°/count)' : '自定义游戏 YAW (°/count)'}</span>
                <span className="font-mono-num text-[#2DD4BF]">0.0005 – 1.0</span>
              </div>
              <input
                type="number"
                step="0.0005"
                min="0.0005"
                max="1"
                value={customYawText}
                onChange={(e) => {
                  setCustomYawText(e.target.value);
                  setEditingDistance('none');
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg bg-white/8 border border-white/15 text-white focus:outline-none focus:border-[#00B9AA]"
              />
            </div>
          </div>
        </div>

        {/* 6-Game Conversion Matrix */}
        <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-main)]">
            <span className="text-xs font-bold text-[var(--text-primary)]">
              {isEn ? 'Equivalent Sensitivity Matrix (Target DPI: ' : '全游戏等价灵敏度矩阵（目标 DPI: '}
              <span className="font-mono-num">{Math.round(safeTargetDpi)}</span>
              {isEn ? ')' : '）'}
            </span>
            <span className="text-[11px] font-mono-num text-[var(--accent-teal)] font-semibold">
              {cm360.toFixed(2)} cm/360°
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11px] text-[var(--text-muted)] border-b border-[var(--border-main)]">
                  <th className="py-2.5 px-4 font-semibold">{isEn ? 'Game' : '游戏'}</th>
                  <th className="py-2.5 px-3 font-semibold">YAW</th>
                  <th className="py-2.5 px-3 font-semibold">{isEn ? 'Converted Sens' : '等价灵敏度'}</th>
                  <th className="py-2.5 px-3 font-semibold">{isEn ? 'Target eDPI' : '目标 eDPI'}</th>
                  <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">{isEn ? 'Base HFOV' : '基准 HFOV'}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{isEn ? 'Actions' : '操作'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-main)] text-xs">
                {GAME_ORDER.map((id) => {
                  const preset = GAME_PRESETS[id];
                  const rowYaw = getYawForGame(id, safeCustomYaw);
                  const converted = calcSensFromCm360(cm360, safeTargetDpi, rowYaw);
                  const rowEdpi = calcEdpi(converted, safeTargetDpi);
                  const isCurrent = settings.game.activeGame === id;
                  const isSource = fromGame === id;
                  const isCopied = copiedId === id;

                  return (
                    <tr
                      key={id}
                      className={`transition ${
                        isCurrent ? 'bg-[var(--accent-red-soft)]/55' : 'hover:bg-[var(--bg-panel)]'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[var(--text-primary)]">
                            {formatGameName(id, isEn)}
                          </span>
                          {isSource && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                              {isEn ? 'Source' : '来源'}
                            </span>
                          )}
                          {isCurrent && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-red)] text-white">
                              {isEn ? 'Active' : '当前'}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] tracking-wider text-[var(--text-muted)]">
                          {preset.shortName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-[var(--text-secondary)]">
                        {rowYaw.toFixed(4)}°
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-sm font-bold text-[var(--text-primary)]">
                        {converted.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-[var(--text-secondary)]">
                        {Math.round(rowEdpi)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-[var(--text-muted)] hidden sm:table-cell">
                        {id === 'custom' ? settings.game.customHfov : preset.baseHfov}°
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopy(id, converted)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--border-main)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3 h-3 text-[var(--accent-teal)]" />
                                <span className="text-[var(--accent-teal)]">{isEn ? 'Copied' : '已复制'}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>{isEn ? 'Copy' : '复制'}</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplyRow(id, converted)}
                            className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--bg-dark)] text-white hover:bg-[var(--accent-red)] cursor-pointer transition"
                          >
                            {isEn ? 'Apply' : '应用到当前设置'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

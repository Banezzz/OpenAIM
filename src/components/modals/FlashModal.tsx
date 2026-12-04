import type React from 'react';
import { EyeOff, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../core/defaults';
import type { FlashModeSettings } from '../../core/types';
import { ModalShell } from '../common/ModalShell';

export interface FlashModalProps {
  open: boolean;
  flash: FlashModeSettings;
  onClose: () => void;
  onChange: (next: FlashModeSettings) => void;
  onTestFlashAudio: () => void;
}

const FLASH_SOURCE_ITEMS: Array<{
  key: keyof FlashModeSettings['flashTypes'];
  label: string;
  desc: string;
}> = [
  { key: 'popLeftRight', label: '左右低位瞬爆闪', desc: '模拟凤凰/夜露贴墙瞬爆闪，需迅速向反方向甩头。' },
  { key: 'highSky', label: '高空过墙闪', desc: '模拟斯凯/K/O 高抛过墙闪，视野上方出现高亮提示。' },
  { key: 'peekCorner', label: '掩体探头闪', desc: '模拟铁臂/雷娜近点探头闪，考验架枪时听声反应。' },
];

export function FlashModal(props: FlashModalProps): React.ReactElement | null {
  if (!props.open) return null;
  return <FlashModalInner {...props} />;
}

function FlashModalInner({
  open,
  flash,
  onClose,
  onChange,
  onTestFlashAudio,
}: FlashModalProps): React.ReactElement {
  const activeSourceCount =
    Number(flash.flashTypes.popLeftRight) +
    Number(flash.flashTypes.highSky) +
    Number(flash.flashTypes.peekCorner);

  const updateSource = (key: keyof FlashModeSettings['flashTypes']) => {
    const nextVal = !flash.flashTypes[key];
    // Ensure at least one flash source stays enabled
    if (!nextVal && activeSourceCount <= 1) return;
    onChange({
      ...flash,
      flashTypes: {
        ...flash.flashTypes,
        [key]: nextVal,
      },
    });
  };

  const handleMinChange = (val: number) => {
    const clamped = Math.max(2, Math.min(20, val));
    onChange({
      ...flash,
      intervalMinSec: clamped,
      intervalMaxSec: Math.max(clamped + 0.5, flash.intervalMaxSec),
    });
  };

  const handleMaxChange = (val: number) => {
    const clamped = Math.max(2.5, Math.min(25, val));
    onChange({
      ...flash,
      intervalMinSec: Math.min(flash.intervalMinSec, clamped - 0.5),
      intervalMaxSec: clamped,
    });
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onTestFlashAudio}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          <Volume2 className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
          试听提示音
        </button>
        <button
          type="button"
          onClick={() => onChange(structuredClone(DEFAULT_SETTINGS.flash))}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          恢复默认
        </button>
      </div>
      <button type="button" onClick={onClose} className="ms-btn-primary px-5 py-2 text-xs">
        完成设置
      </button>
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      darkHeader
      eyebrow="FLASH DODGE MODULE"
      title="背闪训练设置"
      subtitle="在常规瞄准训练中随机投掷闪光弹，强化听声辨位与瞬时转身背闪"
      maxWidthClass="max-w-2xl"
      footer={footer}
    >
      <div className="space-y-5">
        {/* Master Toggle Card */}
        <div
          className={`flex items-center justify-between gap-4 p-4 rounded-xl border transition ${
            flash.enabled
              ? 'bg-[var(--accent-red-soft)] border-[var(--accent-red-border)]'
              : 'bg-[var(--bg-card)] border-[var(--border-main)]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                flash.enabled
                  ? 'bg-[var(--accent-red)] text-white'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
              }`}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[var(--text-primary)]">启用背闪干扰模式</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                    flash.enabled
                      ? 'bg-[var(--accent-red)] text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {flash.enabled ? 'ON' : 'OFF'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                开启后，3D 靶场会按设定间隔触发闪光提示音与方向告警，单局结束后统计背闪成功率。
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={flash.enabled}
            onClick={() => onChange({ ...flash, enabled: !flash.enabled })}
            className={`relative w-12 h-6.5 rounded-full transition-colors shrink-0 cursor-pointer ${
              flash.enabled ? 'bg-[var(--accent-red)]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5.5 h-5.5 rounded-full bg-white shadow transition-transform ${
                flash.enabled ? 'translate-x-5.5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Left column: Sliders & Eye-safe mode */}
          <div className="md:col-span-7 space-y-4">
            <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-4">
              <div className="text-xs font-bold tracking-wide text-[var(--text-primary)]">触发节奏与预警</div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">最短触发间隔</span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {flash.intervalMinSec.toFixed(1)} s
                  </span>
                </div>
                <input
                  type="range"
                  className="ms-slider"
                  min={2}
                  max={20}
                  step={0.5}
                  value={flash.intervalMinSec}
                  onChange={(e) => handleMinChange(Number(e.target.value))}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">最长触发间隔</span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {flash.intervalMaxSec.toFixed(1)} s
                  </span>
                </div>
                <input
                  type="range"
                  className="ms-slider"
                  min={2.5}
                  max={25}
                  step={0.5}
                  value={flash.intervalMaxSec}
                  onChange={(e) => handleMaxChange(Number(e.target.value))}
                />
              </div>

              <div className="space-y-1.5 pt-1 border-t border-[var(--border-main)]">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">引信预警时长（听声反应窗口）</span>
                  <span className="font-mono-num font-bold text-[var(--accent-red)]">
                    {flash.fuseTimeSec.toFixed(2)} s
                  </span>
                </div>
                <input
                  type="range"
                  className="ms-slider"
                  min={0.4}
                  max={1.4}
                  step={0.05}
                  value={flash.fuseTimeSec}
                  onChange={(e) => onChange({ ...flash, fuseTimeSec: Number(e.target.value) })}
                />
                <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
                  <span>0.40s 极速瞬爆</span>
                  <span>0.75s 实战标准</span>
                  <span>1.40s 轻松练习</span>
                </div>
              </div>
            </div>

            {/* Eye-safe dark flash toggle */}
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] cursor-pointer hover:border-[var(--border-strong)] transition">
              <div className="flex items-center gap-2.5">
                <EyeOff className="w-4 h-4 text-[var(--accent-teal)] shrink-0" />
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">护眼黑闪模式</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    致盲时使用深黑遮罩替代刺眼强白光，适合夜间长时间训练
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={flash.darkFlash}
                onChange={(e) => onChange({ ...flash, darkFlash: e.target.checked })}
                className="w-4 h-4 accent-[var(--accent-red)] cursor-pointer"
              />
            </label>
          </div>

          {/* Right column: Angle Cone SVG Diagram */}
          <div className="md:col-span-5 p-4 rounded-xl bg-[var(--bg-dark)] text-white border border-white/10 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#00B9AA]">
                DODGE CONE
              </span>
              <span className="text-[10px] text-white/60">俯视判定角</span>
            </div>

            <svg viewBox="0 0 220 190" className="w-full h-40 my-1" aria-label="背闪判定角度示意图">
              {/* Outer reference ring */}
              <circle cx="110" cy="108" r="66" fill="none" stroke="rgba(255,255,255,0.1)" strokeDasharray="3 3" />

              {/* >95 deg safe dodge zone (bottom arc, teal) */}
              <path
                d="M 110 108 L 175.7 113.8 A 66 66 0 1 1 44.3 113.8 Z"
                fill="rgba(0, 185, 170, 0.24)"
                stroke="#00B9AA"
                strokeWidth="1.5"
              />

              {/* 50-95 deg partial blind zones (amber) */}
              <path
                d="M 110 108 L 160.6 65.6 A 66 66 0 0 1 175.7 113.8 Z"
                fill="rgba(245, 158, 11, 0.22)"
                stroke="#F59E0B"
                strokeWidth="1.2"
              />
              <path
                d="M 110 108 L 44.3 113.8 A 66 66 0 0 1 59.4 65.6 Z"
                fill="rgba(245, 158, 11, 0.22)"
                stroke="#F59E0B"
                strokeWidth="1.2"
              />

              {/* <50 deg full blind cone (top sector, coral red) */}
              <path
                d="M 110 108 L 59.4 65.6 A 66 66 0 0 1 160.6 65.6 Z"
                fill="rgba(255, 70, 85, 0.34)"
                stroke="#FF4655"
                strokeWidth="1.8"
              />

              {/* Flash orb at top */}
              <circle cx="110" cy="24" r="10" fill="rgba(255, 224, 130, 0.28)" />
              <circle cx="110" cy="24" r="5" fill="#FFE082" stroke="#FFFFFF" strokeWidth="1.5" />
              <line x1="110" y1="32" x2="110" y2="108" stroke="rgba(255,255,255,0.28)" strokeDasharray="2 3" />
              <text x="110" y="10" textAnchor="middle" fill="#FFE082" fontSize="9" fontWeight="700">
                闪光爆点 0°
              </text>

              {/* Player icon in center */}
              <circle cx="110" cy="108" r="7" fill="#FFFFFF" stroke="#141311" strokeWidth="2" />
              <text x="110" y="75" textAnchor="middle" fill="#FF8C96" fontSize="9.5" fontWeight="700">
                &lt;50° 全盲
              </text>
              <text x="190" y="92" textAnchor="middle" fill="#FBBF24" fontSize="8.5" fontWeight="600">
                半盲
              </text>
              <text x="30" y="92" textAnchor="middle" fill="#FBBF24" fontSize="8.5" fontWeight="600">
                半盲
              </text>
              <text x="110" y="152" textAnchor="middle" fill="#5EEAD4" fontSize="10" fontWeight="700">
                &gt;95° 成功背闪
              </text>
              <text x="172" y="128" textAnchor="start" fill="rgba(255,255,255,0.55)" fontSize="8">
                95°
              </text>
              <text x="48" y="128" textAnchor="end" fill="rgba(255,255,255,0.55)" fontSize="8">
                95°
              </text>
            </svg>

            <div className="grid grid-cols-3 gap-1.5 text-[10px] pt-2 border-t border-white/10">
              <div className="flex items-center gap-1 text-white/80">
                <span className="w-2 h-2 rounded-full bg-[#FF4655]" />
                <span>&lt;50° 全盲</span>
              </div>
              <div className="flex items-center gap-1 text-white/80">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                <span>50–95° 半盲</span>
              </div>
              <div className="flex items-center gap-1 text-white/80">
                <span className="w-2 h-2 rounded-full bg-[#00B9AA]" />
                <span>&gt;95° 闪避</span>
              </div>
            </div>
            <p className="mt-2 pt-2 border-t border-white/10 text-[10px] leading-relaxed text-[#5EEAD4]/90">
              水平俯视偏航角判定（低头无法逃避高空闪）· 实心掩体后自动免盲 · 支持左右耳立体声辨位
            </p>
          </div>
        </div>

        {/* Flash Source Checkboxes */}
        <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--text-primary)]">闪光弹来源类型</span>
            <span className="text-[11px] text-[var(--text-muted)]">至少保留 1 种来源</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {FLASH_SOURCE_ITEMS.map((item) => {
              const checked = flash.flashTypes[item.key];
              const lockedLast = checked && activeSourceCount <= 1;
              return (
                <label
                  key={item.key}
                  className={`flex flex-col gap-1.5 p-3 rounded-xl border transition ${
                    checked
                      ? 'bg-[var(--bg-panel)] border-[var(--accent-teal)] shadow-xs'
                      : 'bg-[var(--bg-subtle)]/50 border-[var(--border-main)] opacity-75'
                  } ${lockedLast ? 'cursor-not-allowed' : 'cursor-pointer hover:border-[var(--border-strong)]'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={lockedLast}
                      onChange={() => updateSource(item.key)}
                      className="w-4 h-4 accent-[var(--accent-teal)] cursor-pointer"
                    />
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">{item.desc}</p>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

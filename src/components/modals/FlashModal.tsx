import type React from 'react';
import { EyeOff, Flame, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../core/defaults';
import {
  FLASH_AGENT_SPECS,
  FLASH_FREQUENCY_PRESETS,
  getEnabledFlashAgents,
} from '../../core/flashMath';
import type {
  AppLanguage,
  FlashAgentType,
  FlashFrequencyPreset,
  FlashModeSettings,
  FlashSoundStyle,
} from '../../core/types';
import { ModalShell } from '../common/ModalShell';

export interface FlashModalProps {
  open: boolean;
  lang?: AppLanguage;
  flash: FlashModeSettings;
  flashSoundStyle?: FlashSoundStyle;
  onClose: () => void;
  onChange: (next: FlashModeSettings) => void;
  onChangeFlashSoundStyle?: (style: FlashSoundStyle) => void;
  onTestFlashAudio: () => void;
  onTestAgentFlash?: (agent: FlashAgentType, style?: FlashSoundStyle) => void;
}

const AGENT_SPEC_LIST = Object.values(FLASH_AGENT_SPECS);

const AGENT_EN: Record<FlashAgentType, { name: string; subtitle: string }> = {
  phoenix: { name: 'Phoenix Curveball', subtitle: 'Tight corner curve · 0.50s short fuse' },
  breach: { name: 'Breach Flashpoint', subtitle: 'Through-wall drill charge · 0.65s fuse' },
  yoru: { name: 'Yoru Blindside', subtitle: 'Wall-bounce dimensional pop · 0.62s fuse' },
  skye: { name: 'Skye Guiding Light', subtitle: 'Diving emerald hawk screech · 0.82s fuse' },
  kayo: { name: 'KAY/O FLASH/drive', subtitle: 'High-arc tactical pop grenade · 0.78s fuse' },
  cs2: { name: 'CS2 Flashbang', subtitle: 'Metallic bounce clink · classic white pop 0.92s' },
};

const FREQUENCY_OPTIONS: Array<{
  id: FlashFrequencyPreset;
  label: string;
  labelEn: string;
  range: string;
  rangeEn?: string;
}> = [
  { id: 'easy', label: FLASH_FREQUENCY_PRESETS.easy.label, labelEn: 'Easy', range: '9–15s' },
  { id: 'medium', label: FLASH_FREQUENCY_PRESETS.medium.label, labelEn: 'Medium', range: '5–10s' },
  { id: 'expert', label: FLASH_FREQUENCY_PRESETS.expert.label, labelEn: 'Expert', range: '2.8–5.8s' },
  { id: 'custom', label: '自定义', labelEn: 'Custom', range: '手动滑块', rangeEn: 'Manual' },
];

const FLASH_SOUND_STYLES: Array<{
  id: FlashSoundStyle;
  label: string;
  labelEn: string;
  desc: string;
  descEn: string;
}> = [
  { id: 'agent', label: '各特工原味', labelEn: 'Agent Authentic', desc: '专属甩闪/鹰鸣', descEn: 'Distinct agent cues' },
  { id: 'tactical', label: '战术电子', labelEn: 'Tactical Digital', desc: '清脆雷达预警', descEn: 'Crisp radar ping' },
  { id: 'cs2', label: 'CS2 金属', labelEn: 'CS2 Metallic', desc: '弹跳叮当质感', descEn: 'Pin & bounce clink' },
  { id: 'soft', label: '护耳柔和', labelEn: 'Ear-Safe Soft', desc: '低刺激柔波', descEn: 'Gentle warm chime' },
];

export function FlashModal(props: FlashModalProps): React.ReactElement | null {
  if (!props.open) return null;
  return <FlashModalInner {...props} />;
}

function FlashModalInner({
  open,
  lang,
  flash,
  flashSoundStyle = 'agent',
  onClose,
  onChange,
  onChangeFlashSoundStyle,
  onTestFlashAudio,
  onTestAgentFlash,
}: FlashModalProps): React.ReactElement {
  const isEn = lang === 'en-US';
  const enabledAgents = getEnabledFlashAgents(flash);
  const enabledAgentSet = new Set<FlashAgentType>(enabledAgents);
  const enabledCount = enabledAgents.length;
  const activePreset: FlashFrequencyPreset = flash.frequencyPreset ?? 'medium';

  const buildNormalizedAgentMap = (): Record<FlashAgentType, boolean> => ({
    phoenix: enabledAgentSet.has('phoenix'),
    breach: enabledAgentSet.has('breach'),
    yoru: enabledAgentSet.has('yoru'),
    skye: enabledAgentSet.has('skye'),
    kayo: enabledAgentSet.has('kayo'),
    cs2: enabledAgentSet.has('cs2'),
  });

  const toggleAgent = (agentId: FlashAgentType) => {
    const map = buildNormalizedAgentMap();
    const nextVal = !map[agentId];
    // Guarantee at least one agent flash remains selected
    if (!nextVal && enabledCount <= 1) return;
    onChange({
      ...flash,
      agentFlashes: {
        ...map,
        [agentId]: nextVal,
      },
    });
  };

  const setAgentGroup = (mode: 'all' | 'original') => {
    onChange({
      ...flash,
      agentFlashes: {
        phoenix: true,
        breach: true,
        yoru: true,
        skye: mode === 'all',
        kayo: mode === 'all',
        cs2: mode === 'all',
      },
    });
  };

  const handleSelectPreset = (presetId: FlashFrequencyPreset) => {
    if (presetId === 'custom') {
      onChange({ ...flash, frequencyPreset: 'custom' });
      return;
    }
    const spec = FLASH_FREQUENCY_PRESETS[presetId];
    onChange({
      ...flash,
      frequencyPreset: presetId,
      intervalMinSec: spec.minSec,
      intervalMaxSec: spec.maxSec,
    });
  };

  const handleMinChange = (val: number) => {
    const clamped = Math.round(Math.max(1.5, Math.min(20, val)) * 10) / 10;
    onChange({
      ...flash,
      frequencyPreset: 'custom',
      intervalMinSec: clamped,
      intervalMaxSec: Math.round(Math.max(clamped + 0.5, flash.intervalMaxSec) * 10) / 10,
    });
  };

  const handleMaxChange = (val: number) => {
    const clamped = Math.round(Math.max(2.0, Math.min(25, val)) * 10) / 10;
    onChange({
      ...flash,
      frequencyPreset: 'custom',
      intervalMinSec: Math.round(Math.min(flash.intervalMinSec, clamped - 0.5) * 10) / 10,
      intervalMaxSec: clamped,
    });
  };

  const handleFuseChange = (val: number) => {
    onChange({
      ...flash,
      frequencyPreset: 'custom',
      fuseTimeSec: Math.round(val * 100) / 100,
    });
  };

  const triggerAgentPreview = (agent: FlashAgentType, style: FlashSoundStyle = flashSoundStyle) => {
    if (onTestAgentFlash) {
      onTestAgentFlash(agent, style);
    } else {
      onTestFlashAudio();
    }
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => triggerAgentPreview(enabledAgents[0] ?? 'phoenix', flashSoundStyle)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          <Volume2 className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
          {isEn ? 'Preview Flash Sound' : '试听当前闪光音'}
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(structuredClone(DEFAULT_SETTINGS.flash));
            onChangeFlashSoundStyle?.(DEFAULT_SETTINGS.audio.flashSoundStyle);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {isEn ? 'Reset Default' : '恢复默认'}
        </button>
      </div>
      <button type="button" onClick={onClose} className="ms-btn-primary px-5 py-2 text-xs">
        {isEn ? 'Done' : '完成设置'}
      </button>
    </div>
  );

  return (
    <ModalShell
      lang={lang}
      open={open}
      onClose={onClose}
      darkHeader
      eyebrow="FLASH DODGE MODULE · 6 AGENTS"
      title={isEn ? 'Flash Dodge Setup' : '背闪训练设置'}
      subtitle={
        isEn
          ? 'Spawn 6 agent & tactical flashbangs mid-drill to train directional stereo reaction and 180° flash turning'
          : '在常规瞄准训练中投掷 6 种特工/战术闪光，强化听声辨位与瞬时转身背闪'
      }
      maxWidthClass="max-w-4xl"
      bodyClassName="p-4 sm:p-5"
      footer={footer}
    >
      <div className="space-y-4">
        {/* Top Mode Switches: Master + Dark Flash + Chaos Mode */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {/* Master Toggle */}
          <div
            className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition ${
              flash.enabled
                ? 'bg-[var(--accent-red-soft)] border-[var(--accent-red-border)]'
                : 'bg-[var(--bg-card)] border-[var(--border-main)]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  flash.enabled
                    ? 'bg-[var(--accent-red)] text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    {isEn ? 'Enable Flashbangs' : '生成背闪'}
                  </span>
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                      flash.enabled
                        ? 'bg-[var(--accent-red)] text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {flash.enabled ? 'ON' : 'OFF'}
                  </span>
                </div>
                <p className="text-[10.5px] text-[var(--text-secondary)] truncate mt-0.5">
                  {isEn ? 'Throw random flashes & score dodge rate' : '训练中随机投掷并统计背闪率'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-label={isEn ? 'Spawn flashes' : '生成背闪'}
              aria-checked={flash.enabled}
              onClick={() => onChange({ ...flash, enabled: !flash.enabled })}
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                flash.enabled ? 'bg-[var(--accent-red)]' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  flash.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Eye-Safe Dark Flash */}
          <div
            className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition ${
              flash.darkFlash
                ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA]/60'
                : 'bg-[var(--bg-card)] border-[var(--border-main)]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  flash.darkFlash
                    ? 'bg-[#00B9AA]/20 text-[#5EEAD4]'
                    : 'bg-[var(--bg-subtle)] text-[var(--accent-teal)]'
                }`}
              >
                <EyeOff className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div
                  className={`text-xs font-bold ${
                    flash.darkFlash ? 'text-white' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {isEn ? 'Eye-Safe Dark Flash' : '护眼黑闪模式'}
                </div>
                <p
                  className={`text-[10.5px] truncate mt-0.5 ${
                    flash.darkFlash ? 'text-white/65' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {isEn ? 'Dark eclipse instead of harsh white glare' : '深黑遮罩替代刺眼强白光'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-label={isEn ? 'Eye-Safe Dark Flash' : '护眼黑闪模式'}
              aria-checked={flash.darkFlash}
              onClick={() => onChange({ ...flash, darkFlash: !flash.darkFlash })}
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                flash.darkFlash ? 'bg-[#00B9AA]' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  flash.darkFlash ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Chaos Mode */}
          <div
            className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition ${
              flash.chaosMode
                ? 'bg-amber-500/12 border-amber-500/55'
                : 'bg-[var(--bg-card)] border-[var(--border-main)]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  flash.chaosMode
                    ? 'bg-amber-500 text-[#141311]'
                    : 'bg-[var(--bg-subtle)] text-amber-500'
                }`}
              >
                <Flame className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {isEn ? 'Chaos Mode (Rapid)' : '耍起模式（高频连闪）'}
                </div>
                <p className="text-[10.5px] text-[var(--text-secondary)] leading-tight mt-0.5">
                  {isEn ? '1.3–2.9s rapid chain + double cross-flashes' : '1.3–2.9s 疾速连发 + 偶发反侧双闪'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-label={isEn ? 'Chaos Mode (Rapid)' : '耍起模式（高频连闪）'}
              aria-checked={Boolean(flash.chaosMode)}
              onClick={() => onChange({ ...flash, chaosMode: !flash.chaosMode })}
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                flash.chaosMode ? 'bg-amber-500' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  flash.chaosMode ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* 6 Agent / Tactical Flash Selection Grid */}
        <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                {isEn ? 'Agent & Tactical Flash Types' : '特工 / 战术闪光类型'}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono-num font-bold bg-[var(--bg-dark)] text-white">
                {enabledCount} / {AGENT_SPEC_LIST.length}
              </span>
              <span className="hidden sm:inline text-[11px] text-[var(--text-muted)]">
                {isEn ? 'Keep at least 1 · click speaker to preview' : '至少保留 1 种 · 点击右侧喇叭可单独试听'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setAgentGroup('original')}
                className="px-2 py-0.5 rounded-md border border-[var(--border-main)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition"
              >
                {isEn ? 'Core 3' : '仅原版 3 种'}
              </button>
              <button
                type="button"
                onClick={() => setAgentGroup('all')}
                className="px-2 py-0.5 rounded-md border border-[var(--accent-teal)]/40 bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] font-semibold hover:brightness-95 cursor-pointer transition"
              >
                {isEn ? 'Select All 6' : '全选 6 种'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {AGENT_SPEC_LIST.map((spec) => {
              const checked = enabledAgentSet.has(spec.id);
              const lockedLast = checked && enabledCount <= 1;
              const agentName = isEn ? AGENT_EN[spec.id].name : spec.name;
              return (
                <div
                  key={spec.id}
                  onClick={() => {
                    if (!lockedLast) toggleAgent(spec.id);
                  }}
                  className={`flex flex-col justify-between gap-1.5 p-2.5 rounded-xl border transition ${
                    checked
                      ? 'bg-[var(--bg-panel)] border-[var(--accent-teal)] shadow-xs'
                      : 'bg-[var(--bg-subtle)]/45 border-[var(--border-main)] opacity-75'
                  } ${lockedLast ? 'cursor-default' : 'cursor-pointer hover:border-[var(--border-strong)]'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-black/20"
                        style={{
                          backgroundColor: spec.orbColorHex,
                          boxShadow: `0 0 8px ${spec.haloColorHex}`,
                        }}
                      />
                      <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {agentName}
                      </span>
                      {spec.isOriginalMslab ? (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-main)] shrink-0">
                          {isEn ? 'CORE' : '原版'}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-wide bg-[var(--accent-red)] text-white shrink-0">
                          NEW
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        title={isEn ? `Preview ${agentName}` : `试听${agentName}`}
                        aria-label={isEn ? `Preview ${agentName}` : `试听${agentName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerAgentPreview(spec.id, flashSoundStyle);
                        }}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] cursor-pointer transition"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>{isEn ? 'Test' : '试听'}</span>
                      </button>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockedLast}
                        aria-label={isEn ? `Enable ${agentName}` : `启用${agentName}`}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleAgent(spec.id)}
                        className="w-4 h-4 accent-[var(--accent-teal)] cursor-pointer disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>

                  <p className="text-[10.5px] leading-snug text-[var(--text-secondary)] pl-5">
                    {isEn ? AGENT_EN[spec.id].subtitle : spec.subtitle}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Lower Split: Rhythm + Sound Pack (left) | SVG Dodge Cone (right) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-7 space-y-3">
            {/* Frequency Presets & Sliders */}
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-[var(--text-primary)]">
                  {isEn ? 'Frequency Presets & Fuse Window' : '出现频率预设与引信'}
                </span>
                {flash.chaosMode ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/35">
                    {isEn
                      ? 'Chaos Mode active: overrides to 1.3–2.9s chains'
                      : '耍起模式生效中：覆盖为 1.3–2.9s 连闪'}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-main)]">
                {FREQUENCY_OPTIONS.map((opt) => {
                  const active = activePreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectPreset(opt.id)}
                      className={`px-2 py-1.5 rounded-lg text-center transition cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-dark)] text-white shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]/70'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">
                        {isEn ? opt.labelEn : opt.label}
                      </div>
                      <div
                        className={`text-[9.5px] font-mono-num mt-0.5 ${
                          active ? 'text-[#5EEAD4]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {isEn && opt.rangeEn ? opt.rangeEn : opt.range}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">
                      {isEn ? 'Min Spawn Interval' : '最短触发间隔'}
                    </span>
                    <span className="font-mono-num font-bold text-[var(--text-primary)]">
                      {flash.intervalMinSec.toFixed(1)} s
                    </span>
                  </div>
                  <input
                    type="range"
                    className="ms-slider"
                    min={1.5}
                    max={20}
                    step={0.1}
                    value={flash.intervalMinSec}
                    onChange={(e) => handleMinChange(Number(e.target.value))}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">
                      {isEn ? 'Max Spawn Interval' : '最长触发间隔'}
                    </span>
                    <span className="font-mono-num font-bold text-[var(--text-primary)]">
                      {flash.intervalMaxSec.toFixed(1)} s
                    </span>
                  </div>
                  <input
                    type="range"
                    className="ms-slider"
                    min={2.0}
                    max={25}
                    step={0.1}
                    value={flash.intervalMaxSec}
                    onChange={(e) => handleMaxChange(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t border-[var(--border-main)]">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">
                    {isEn ? 'Fuse Warning Window (Audio Reaction)' : '引信预警时长（听声反应窗口）'}
                  </span>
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
                  onChange={(e) => handleFuseChange(Number(e.target.value))}
                />
                <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
                  <span>{isEn ? '0.40s Pop Flash' : '0.40s 极速瞬爆'}</span>
                  <span>{isEn ? '0.75s Match Standard' : '0.75s 实战标准'}</span>
                  <span>{isEn ? '1.40s Relaxed' : '1.40s 轻松练习'}</span>
                </div>
              </div>
            </div>

            {/* Flash Sound Pack Selector */}
            <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {isEn ? 'Flash Sound Style' : '闪光音效包切换'}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">
                  {isEn ? 'Click to switch & preview' : '点击切换并即时试听'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {FLASH_SOUND_STYLES.map((st) => {
                  const active = flashSoundStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      disabled={!onChangeFlashSoundStyle}
                      onClick={() => {
                        onChangeFlashSoundStyle?.(st.id);
                        triggerAgentPreview(enabledAgents[0] ?? 'phoenix', st.id);
                      }}
                      className={`p-2 rounded-lg border text-left transition ${
                        active
                          ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/40'
                          : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                      } ${onChangeFlashSoundStyle ? 'cursor-pointer' : 'opacity-65 cursor-default'}`}
                    >
                      <div className="text-[11px] font-bold leading-tight">
                        {isEn ? st.labelEn : st.label}
                      </div>
                      <div
                        className={`text-[9.5px] mt-0.5 ${
                          active ? 'text-white/65' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {isEn ? st.descEn : st.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right column: Angle Cone SVG Diagram */}
          <div className="md:col-span-5 p-3.5 rounded-xl bg-[var(--bg-dark)] text-white border border-white/10 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#00B9AA]">
                DODGE CONE
              </span>
              <span className="text-[10px] text-white/60">
                {isEn ? 'Top-Down Yaw' : '俯视判定角'}
              </span>
            </div>

            <svg
              viewBox="0 0 220 190"
              className="w-full h-38 my-1"
              aria-label={isEn ? 'Flash dodge angle diagram' : '背闪判定角度示意图'}
            >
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
                {isEn ? 'Flash Pop 0°' : '闪光爆点 0°'}
              </text>

              {/* Player icon in center */}
              <circle cx="110" cy="108" r="7" fill="#FFFFFF" stroke="#141311" strokeWidth="2" />
              <text x="110" y="75" textAnchor="middle" fill="#FF8C96" fontSize="9.5" fontWeight="700">
                {isEn ? '<50° Blind' : '<50° 全盲'}
              </text>
              <text x="190" y="92" textAnchor="middle" fill="#FBBF24" fontSize="8.5" fontWeight="600">
                {isEn ? 'Half' : '半盲'}
              </text>
              <text x="30" y="92" textAnchor="middle" fill="#FBBF24" fontSize="8.5" fontWeight="600">
                {isEn ? 'Half' : '半盲'}
              </text>
              <text x="110" y="152" textAnchor="middle" fill="#5EEAD4" fontSize="10" fontWeight="700">
                {isEn ? '>95° Dodged' : '>95° 成功背闪'}
              </text>
              <text x="172" y="128" textAnchor="start" fill="rgba(255,255,255,0.55)" fontSize="8">
                95°
              </text>
              <text x="48" y="128" textAnchor="end" fill="rgba(255,255,255,0.55)" fontSize="8">
                95°
              </text>
            </svg>

            <div>
              <div className="grid grid-cols-3 gap-1.5 text-[10px] pt-2 border-t border-white/10">
                <div className="flex items-center gap-1 text-white/80">
                  <span className="w-2 h-2 rounded-full bg-[#FF4655]" />
                  <span>{isEn ? '<50° Blind' : '<50° 全盲'}</span>
                </div>
                <div className="flex items-center gap-1 text-white/80">
                  <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                  <span>{isEn ? '50–95° Half' : '50–95° 半盲'}</span>
                </div>
                <div className="flex items-center gap-1 text-white/80">
                  <span className="w-2 h-2 rounded-full bg-[#00B9AA]" />
                  <span>{isEn ? '>95° Dodged' : '>95° 闪避'}</span>
                </div>
              </div>
              <p className="mt-2 pt-2 border-t border-white/10 text-[10px] leading-relaxed text-[#5EEAD4]/90">
                {isEn
                  ? 'Top-down horizontal yaw check (looking straight down will not dodge sky flashes) · solid cover occlusion · directional stereo cues'
                  : '水平俯视偏航角判定（低头无法逃避高空闪）· 实心掩体后自动免盲 · 支持左右耳立体声辨位'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

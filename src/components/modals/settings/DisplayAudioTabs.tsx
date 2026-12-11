import type React from 'react';
import { useState } from 'react';
import { RotateCcw, Swords, Upload, Volume2, X } from 'lucide-react';
import { tr } from '../../../core/i18n';
import { computeActualFov } from '../../../core/sensitivity';
import { getUiThemePreset, UI_THEME_IDS } from '../../../core/themes';
import type {
  AppLanguage,
  AspectRatioId,
  AudioSettings,
  CustomAudioMap,
  CustomAudioSlot,
  DecalConfig,
  DisplaySettings,
  FlashAgentType,
  FlashSoundStyle,
  GameId,
  GunSoundStyle,
  HitSoundPreset,
  MeleeWeaponStyle,
  WeaponVisualStyle,
} from '../../../core/types';
import { resolveModalLang } from '../modalLocale';
import { ColorHexField, SettingsCard, SliderRow, ToggleRow } from './settingsUi';

export type HitPresetChoiceId =
  | 'valorant'
  | 'crisp'
  | 'pop'
  | 'woodblock'
  | 'glass'
  | 'bell'
  | 'soft';

export type ExtendedHitSoundPresetOption = HitSoundPreset | HitPresetChoiceId;

export type SettingsTestSoundFn = (
  kind: 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash' | 'dodge' | 'switch',
  preset?: HitSoundPreset,
  opts?: {
    gunStyle?: GunSoundStyle;
    flashAgent?: FlashAgentType;
    flashStyle?: FlashSoundStyle;
    meleeStyle?: MeleeWeaponStyle;
  },
) => void;

const MAX_CUSTOM_AUDIO_BYTES = 512 * 1024;

function asHitSoundPreset(id: ExtendedHitSoundPresetOption): HitSoundPreset {
  return id as unknown as HitSoundPreset;
}

function resolveActiveHitPresetId(raw: HitSoundPreset | string | undefined): HitPresetChoiceId {
  switch (raw) {
    case 'valorant':
    case 'crisp':
    case 'pop':
    case 'woodblock':
    case 'glass':
    case 'bell':
    case 'soft':
      return raw;
    case 'bubble':
      return 'pop';
    case 'wood':
      return 'woodblock';
    default:
      return 'valorant';
  }
}

const WEAPON_STYLES: Array<{
  id: WeaponVisualStyle;
  label: string;
  enLabel: string;
  desc: string;
  enDesc: string;
  accent: string;
}> = [
  {
    id: 'tactical',
    label: '战术标准',
    enLabel: 'Tactical Standard',
    desc: '哑光导轨 · 均衡稳重',
    enDesc: 'Matte rail · balanced profile',
    accent: '#64748B',
  },
  {
    id: 'compact',
    label: '精简竞技',
    enLabel: 'Pro Compact',
    desc: '低遮挡紧凑 · 扩大视野',
    enDesc: 'Minimal occlusion · wide FOV',
    accent: '#00B9AA',
  },
  {
    id: 'cyber',
    label: '科幻能量',
    enLabel: 'Cyber Energy',
    desc: '霓虹能量纹 · 未来枪身',
    enDesc: 'Neon accents · futuristic frame',
    accent: '#38BDF8',
  },
  {
    id: 'classic_wood',
    label: '经典复古',
    enLabel: 'Classic Wood',
    desc: '实木护木 · 硬派金属',
    enDesc: 'Walnut handguard · brushed steel',
    accent: '#D97706',
  },
];

const MELEE_STYLES: Array<{
  id: MeleeWeaponStyle;
  label: string;
  enLabel: string;
  desc: string;
  enDesc: string;
  accent: string;
}> = [
  {
    id: 'karambit',
    label: '爪刀 Karambit',
    enLabel: 'Karambit',
    desc: '弧形爪刃 · 指环甩转',
    enDesc: 'Curved talon · finger-ring spin',
    accent: '#FF4655',
  },
  {
    id: 'butterfly',
    label: '蝴蝶刀 Butterfly',
    enLabel: 'Butterfly Knife',
    desc: '双柄折叠 · 花式翻刀',
    enDesc: 'Twin-handle balisong flip',
    accent: '#00B9AA',
  },
  {
    id: 'katana',
    label: '短武士刀 Katana',
    enLabel: 'Short Katana',
    desc: '寒光直刃 · 拔刀横斩',
    enDesc: 'Crisp steel draw & slash',
    accent: '#A855F7',
  },
  {
    id: 'kunai',
    label: '苦无 Kunai',
    enLabel: 'Kunai',
    desc: '轻盈飞镖 · 疾速旋柄',
    enDesc: 'Agile throwing dagger spin',
    accent: '#F59E0B',
  },
];

const ASPECT_RATIOS: AspectRatioId[] = ['16:9', '16:10', '4:3', '5:4', '1.45:1'];
const RENDER_SCALES = [0.5, 0.75, 1, 1.25, 1.5];
const FPS_CAPS = [0, 60, 120, 144, 165, 240, 300, 360, 500];

export const HIT_SOUND_PRESETS: Array<{
  id: HitPresetChoiceId;
  label: string;
  enLabel: string;
  desc: string;
  enDesc: string;
  dot: string;
}> = [
  {
    id: 'valorant',
    label: '瓦式清脆',
    enLabel: 'Valorant Tactical',
    desc: '扎实命中 + 双频爆头叮响',
    enDesc: 'Tactile thud + armor headshot dink',
    dot: '#FF4655',
  },
  {
    id: 'crisp',
    label: '利落脉冲',
    enLabel: 'Crisp Click',
    desc: '微秒瞬态 · 极低延迟反馈',
    enDesc: 'Micro-transient · ultra-low latency',
    dot: '#38BDF8',
  },
  {
    id: 'pop',
    label: '气泡微弹 (Pop)',
    enLabel: 'Droplet Pop',
    desc: 'Aim Lab / KovaaK 上扬水滴微弹',
    enDesc: 'KovaaK / Aim Lab pitch-up micro-pop',
    dot: '#00B9AA',
  },
  {
    id: 'woodblock',
    label: '极紧木鱼 (Wood)',
    enLabel: 'Tight Woodblock',
    desc: '<25ms 短促清脆 · 高速连点零疲劳',
    enDesc: '<25ms osu-style click · zero ear fatigue',
    dot: '#F59E0B',
  },
  {
    id: 'glass',
    label: '晶莹玻璃 (Glass)',
    enLabel: 'Crystal Glass',
    desc: '高解析度清透玻璃脆鸣',
    enDesc: 'High-definition crystalline glass tick',
    dot: '#34D399',
  },
  {
    id: 'bell',
    label: '清越钟鸣 (Bell)',
    enLabel: 'Resonant Bell',
    desc: '纯净双泛音短促金属铃',
    enDesc: 'Clean harmonic chime bell tick',
    dot: '#A855F7',
  },
  {
    id: 'soft',
    label: '护耳柔击 (Soft)',
    enLabel: 'Soft Felt',
    desc: '温暖低通阻尼 · 长时训练护耳',
    enDesc: 'Warm damped thock · marathon friendly',
    dot: '#94A3B8',
  },
];

const GUN_SOUND_STYLES: Array<{
  id: GunSoundStyle;
  label: string;
  enLabel: string;
  desc: string;
  enDesc: string;
  dot: string;
}> = [
  {
    id: 'classic',
    label: '原皮经典',
    enLabel: 'Classic Firearms',
    desc: '击锤瞬态 + 靶场早期反射',
    enDesc: 'Hammer transient + range acoustics',
    dot: '#94A3B8',
  },
  {
    id: 'reaver',
    label: '暗影重低音',
    enLabel: 'Reaver Dark Bell',
    desc: '深沉软削波低频 + 幽冥钟鸣',
    enDesc: 'Saturated sub punch + dark bell tail',
    dot: '#A855F7',
  },
  {
    id: 'prime',
    label: '星际激光',
    enLabel: 'Prime Plasma',
    desc: '紧凑高压脉冲 + 干净低频',
    enDesc: 'Focused plasma snap + tight punch',
    dot: '#38BDF8',
  },
  {
    id: 'gaia',
    label: '水晶通透',
    enLabel: 'Gaia Crystal',
    desc: '木质弹道 + 双晶石清鸣泛音',
    enDesc: 'Organic crack + dual quartz chime',
    dot: '#34D399',
  },
  {
    id: 'chaos',
    label: '混沌重击',
    enLabel: 'Chaos Heavy',
    desc: '重型枪机撞击 + 饱和失真重炮',
    enDesc: 'Heavy breech slam + saturated growl',
    dot: '#FF4655',
  },
  {
    id: 'cs2',
    label: 'CS2 写实',
    enLabel: 'CS2 Ballistic',
    desc: '干脆撞针火药爆鸣 + 靶场空间感',
    enDesc: 'Crisp firing-pin bark + range slap',
    dot: '#F59E0B',
  },
];

const FLASH_SOUND_STYLES: Array<{
  id: FlashSoundStyle;
  label: string;
  enLabel: string;
  desc: string;
  enDesc: string;
}> = [
  {
    id: 'agent',
    label: '各特工原味',
    enLabel: 'Agent Originals',
    desc: '按 6 种特工区分甩闪/鹰鸣',
    enDesc: 'Distinct cues across 6 flash styles',
  },
  {
    id: 'tactical',
    label: '战术电子',
    enLabel: 'Tactical Radar',
    desc: '统一清脆雷达预警音',
    enDesc: 'Unified crisp radar double-beep',
  },
  {
    id: 'cs2',
    label: 'CS2 金属',
    enLabel: 'CS2 Pin & Spoon',
    desc: '金属拉环弹跳叮当质感',
    enDesc: 'Metallic pin pull & bounce clink',
  },
  {
    id: 'soft',
    label: '护耳柔和',
    enLabel: 'Eye/Ear Safe Soft',
    desc: '低刺激柔和滤波提示',
    enDesc: 'Gentle low-passed warning chime',
  },
];

const CUSTOM_AUDIO_SLOTS: Array<{
  slot: CustomAudioSlot;
  label: string;
  enLabel: string;
  hint: string;
  enHint: string;
}> = [
  {
    slot: 'gunshot',
    label: '枪声',
    enLabel: 'Gunshot',
    hint: '开火瞬间替换默认合成枪声',
    enHint: 'Overrides procedural weapon fire sound',
  },
  {
    slot: 'hit',
    label: '身体命中',
    enLabel: 'Body Hit',
    hint: '普通身体命中反馈音效',
    enHint: 'Overrides non-lethal body hit tick',
  },
  {
    slot: 'headshot',
    label: '爆头',
    enLabel: 'Headshot',
    hint: '爆头高光清脆提示音',
    enHint: 'Overrides dual-band headshot dink',
  },
  {
    slot: 'kill',
    label: '击杀',
    enLabel: 'Kill Confirm',
    hint: '目标击杀确认音效',
    enHint: 'Overrides 1–5K kill banner chord',
  },
  {
    slot: 'flash',
    label: '闪光预警',
    enLabel: 'Flash Cue',
    hint: '背闪投掷 / 引信提示音',
    enHint: 'Overrides incoming flash throw warning',
  },
];

function DecalCard({
  title,
  config,
  isEn,
  onChange,
}: {
  title: string;
  config: DecalConfig;
  isEn: boolean;
  onChange: (next: DecalConfig) => void;
}): React.ReactElement {
  return (
    <div className="p-3.5 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-main)] space-y-3">
      <ToggleRow
        label={title}
        checked={config.enabled}
        onChange={(checked) => onChange({ ...config, enabled: checked })}
        compact
      />
      <div className={`space-y-3 ${config.enabled ? '' : 'opacity-45 pointer-events-none'}`}>
        <SliderRow
          label={isEn ? 'Decal Size' : '弹孔尺寸'}
          value={config.size}
          min={0.4}
          max={2.5}
          step={0.1}
          displayValue={`${config.size.toFixed(1)}×`}
          onChange={(v) => onChange({ ...config, size: v })}
        />
        <SliderRow
          label={isEn ? 'Fade Duration' : '停留时长'}
          value={config.durationSec}
          min={0.2}
          max={5.0}
          step={0.1}
          displayValue={`${config.durationSec.toFixed(1)} s`}
          onChange={(v) => onChange({ ...config, durationSec: v })}
        />
        <ColorHexField
          label={isEn ? 'Decal Color' : '弹孔颜色'}
          value={config.color}
          onChange={(hex) => onChange({ ...config, color: hex })}
        />
      </div>
    </div>
  );
}

export function DisplayTab({
  display,
  activeGame,
  customHfov,
  onChange,
  onTestSound,
}: {
  display: DisplaySettings;
  activeGame: GameId;
  customHfov: number;
  onChange: (next: DisplaySettings) => void;
  onTestSound?: SettingsTestSoundFn;
}): React.ReactElement {
  const lang = resolveModalLang(display.language);
  const isEn = lang === 'en-US';
  const fov = computeActualFov(activeGame, display.aspectRatio, customHfov, 1);
  const currentWeaponStyle: WeaponVisualStyle = display.weaponStyle ?? 'tactical';
  const currentMeleeStyle: MeleeWeaponStyle = display.meleeStyle ?? 'karambit';

  return (
    <div className="space-y-4">
      <SettingsCard title={isEn ? 'Theme & View Preferences' : '界面主题与视图偏好'}>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" data-testid="display-theme-grid">
          {UI_THEME_IDS.map((id) => {
            const t = getUiThemePreset(id);
            const active = display.uiTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...display, uiTheme: t.id })}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? 'border-[var(--accent-red)] ring-1 ring-[var(--accent-red-border)] bg-[var(--accent-red-soft)]/45'
                    : 'border-[var(--border-main)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1 mb-2">
                  {t.swatches.map((hex, idx) => (
                    <span
                      key={idx}
                      className="h-4 flex-1 rounded border border-black/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                    {isEn ? t.nameEn : t.nameZh}
                  </span>
                  <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                    {tr(lang, t.isDark ? 'themeStudio.darkTag' : 'themeStudio.lightTag')}
                  </span>
                </div>
                <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[var(--text-secondary)]">
                  {isEn ? t.taglineEn : t.taglineZh}
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-1 border-t border-[var(--border-main)]">
          <ToggleRow
            label={tr(lang, 'themeStudio.syncScene')}
            description={tr(lang, 'themeStudio.syncSceneDesc')}
            checked={display.syncSceneWithTheme}
            onChange={(checked) => onChange({ ...display, syncSceneWithTheme: checked })}
            compact
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-main)]">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              {isEn ? 'Interface Language' : '界面语言 (Interface Language)'}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              {isEn ? 'OpenAim · Simplified Chinese / English' : 'OpenAim · 简体中文 / English'}
            </div>
          </div>
          <div
            className="flex shrink-0 items-center rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)] p-0.5"
            role="group"
            aria-label="Interface Language"
          >
            {(
              [
                { id: 'zh-CN', label: isEn ? 'Simplified Chinese' : '简体中文' },
                { id: 'en-US', label: 'English' },
              ] as const
            ).map((opt) => {
              const active = (display.language === 'en-US' ? 'en-US' : 'zh-CN') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...display, language: opt.id })}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-[var(--bg-card)] text-[var(--accent-red)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 pt-2 border-t border-[var(--border-main)]">
          <ToggleRow
            label={isEn ? 'Left-Handed Viewmodel' : '持枪反转（左手）'}
            checked={display.leftHanded}
            onChange={(checked) => onChange({ ...display, leftHanded: checked })}
            compact
          />
          <ToggleRow
            label={isEn ? 'Show Weapon Viewmodel' : '显示武器模型'}
            checked={display.showViewmodel}
            onChange={(checked) => onChange({ ...display, showViewmodel: checked })}
            compact
          />
          <ToggleRow
            label={isEn ? 'Large UI Text' : '大字号版'}
            checked={display.largeFont}
            onChange={(checked) => onChange({ ...display, largeFont: checked })}
            compact
          />
        </div>
      </SettingsCard>

      <SettingsCard
        title={isEn ? 'Weapon & Melee Viewmodel Styles' : '武器把式与近战刀型'}
        right={
          !display.showViewmodel ? (
            <span className="text-[10.5px] text-[var(--text-muted)]">
              {isEn ? 'Viewmodel currently hidden' : '当前已隐藏武器模型'}
            </span>
          ) : (
            <span className="text-[10.5px] font-medium text-[var(--accent-teal)]">
              {isEn ? 'Live 3D Viewmodel' : '实时 3D 持枪外观'}
            </span>
          )
        }
      >
        <div className="space-y-3.5">
          {/* Primary Weapon Visual Style */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              {isEn ? 'Primary Firearm Style' : '主武器把式 / 造型风格'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {WEAPON_STYLES.map((ws) => {
                const active = currentWeaponStyle === ws.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => onChange({ ...display, weaponStyle: ws.id })}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-dark)] text-white border-[var(--accent-red)] ring-1 ring-[var(--accent-red-border)]'
                        : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className="w-5 h-1.5 rounded-full"
                        style={{ backgroundColor: ws.accent }}
                      />
                    </div>
                    <div className="text-xs font-bold leading-tight">
                      {isEn ? ws.enLabel : ws.label}
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 leading-snug ${
                        active ? 'text-white/65' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {isEn ? ws.enDesc : ws.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Melee Knife Style */}
          <div className="space-y-2 pt-3 border-t border-[var(--border-main)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  {isEn ? 'Melee Knife Style' : '近战刀型风格'}
                </span>
              </div>
              {onTestSound ? (
                <button
                  type="button"
                  onClick={() =>
                    onTestSound('switch', undefined, { meleeStyle: currentMeleeStyle })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] transition cursor-pointer"
                >
                  <Volume2 className="w-3 h-3" />
                  <span>{isEn ? 'Preview Equip' : '试听切刀音'}</span>
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {MELEE_STYLES.map((ms) => {
                const active = currentMeleeStyle === ms.id;
                return (
                  <button
                    key={ms.id}
                    type="button"
                    onClick={() => onChange({ ...display, meleeStyle: ms.id })}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/40'
                        : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: ms.accent }}
                      />
                    </div>
                    <div className="text-xs font-bold leading-tight">
                      {isEn ? ms.enLabel : ms.label}
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 leading-snug ${
                        active ? 'text-white/65' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {isEn ? ms.enDesc : ms.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              {isEn
                ? 'Press 3 / Q in-range to equip melee, and F to trigger inspect animation.'
                : '对局按 3 / Q 切刀，按 F 触发专属检视旋转动画'}
            </p>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard
        title={isEn ? 'Aspect Ratio & 3D Render Performance' : '画幅比例与 3D 渲染性能'}
        right={
          <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
            HFOV {fov.hfov.toFixed(1)}° · VFOV {fov.vfov.toFixed(1)}°
          </span>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              {isEn ? 'Aspect Ratio' : '画面宽高比'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ASPECT_RATIOS.map((ar) => {
                const active = display.aspectRatio === ar;
                return (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => onChange({ ...display, aspectRatio: ar })}
                    className={`px-3 py-1.5 text-xs font-mono-num font-semibold rounded-lg border transition cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                        : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {ar}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-[var(--border-main)]">
            <ToggleRow
              label={isEn ? 'Stretched View' : '真实拉伸（Stretched）'}
              description={
                isEn
                  ? 'Stretch non-16:9 aspect ratios horizontally across the viewport to widen target silhouettes.'
                  : '在非 16:9 比例下横向拉伸填满视口，放大目标视觉宽度（否则两侧保留黑边）'
              }
              checked={display.stretched}
              onChange={(checked) => onChange({ ...display, stretched: checked })}
              compact
            />
            <ToggleRow
              label={isEn ? 'Strict Letterbox Aspect Lock' : '严格锁定画面比例'}
              description={
                isEn
                  ? 'Enforce exact target aspect ratio with letterbox bars even in windowed 16:9 mode.'
                  : '关闭时窗口模式 16:9 自动铺满并显示真实容器 HFOV；开启后严格留黑边锁定目标宽高比'
              }
              checked={display.strictAspectRatio}
              onChange={(checked) => onChange({ ...display, strictAspectRatio: checked })}
              compact
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[var(--border-main)]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                {isEn ? '3D Render Scale' : '3D 渲染分辨率倍率'}
              </span>
              <span className="font-mono-num font-bold text-[var(--text-primary)]">
                {Math.round(display.renderScale * 100)}%
              </span>
            </div>
            <div className="flex gap-1.5">
              {RENDER_SCALES.map((sc) => {
                const active = Math.abs(display.renderScale - sc) < 0.01;
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => onChange({ ...display, renderScale: sc })}
                    className={`flex-1 py-1.5 text-xs font-mono-num font-semibold rounded-lg border transition cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                        : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {Math.round(sc * 100)}%
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[var(--border-main)]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                {isEn ? 'FPS Cap' : 'FPS 帧率上限'}
              </span>
              <span className="font-mono-num font-bold text-[var(--text-primary)]">
                {display.fpsCap === 0
                  ? isEn
                    ? 'Unlimited'
                    : '不限'
                  : `${display.fpsCap} FPS`}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FPS_CAPS.map((cap) => {
                const active = display.fpsCap === cap;
                return (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => onChange({ ...display, fpsCap: cap })}
                    className={`px-2.5 py-1 text-[11px] font-mono-num font-semibold rounded-lg border transition cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                        : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {cap === 0 ? (isEn ? 'Max' : '不限') : cap}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              {isEn
                ? 'Phase-accumulator pacing inside browser VSync (Max = native monitor refresh rate for lowest latency).'
                : '在浏览器 VSync 内采用相位累加节拍限帧（0 / 不限 = 跟随显示器原生刷新率，低延迟首选）。'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 pt-2 border-t border-[var(--border-main)]">
            <ToggleRow
              label={isEn ? 'Anti-Aliasing (MSAA)' : '抗锯齿（FXAA / MSAA）'}
              description={
                isEn
                  ? 'Smooth target and wall edges; hot-rebuilds WebGL canvas safely when idle or saved.'
                  : '平滑目标与轮廓边缘锯齿；空闲或保存设置时将安全热重建 WebGL 画布生效'
              }
              checked={display.antiAliasing}
              onChange={(checked) => onChange({ ...display, antiAliasing: checked })}
              compact
            />
            <ToggleRow
              label={isEn ? 'Performance HUD' : '显示性能 HUD'}
              description={
                isEn
                  ? 'Display live FPS, frame time, and Raw Input status in the top-right corner.'
                  : '训练时右上角显示 FPS、帧时间与 Raw Input 状态'
              }
              checked={display.showPerfHud}
              onChange={(checked) => onChange({ ...display, showPerfHud: checked })}
              compact
            />
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title={isEn ? 'Impact Decals' : '弹孔标记（Decal）'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <DecalCard
            title={isEn ? 'Hit Decal' : '命中弹孔（Hit Decal）'}
            config={display.hitDecal}
            isEn={isEn}
            onChange={(hitDecal) => onChange({ ...display, hitDecal })}
          />
          <DecalCard
            title={isEn ? 'Miss Decal' : '未命中弹孔（Miss Decal）'}
            config={display.missDecal}
            isEn={isEn}
            onChange={(missDecal) => onChange({ ...display, missDecal })}
          />
        </div>
      </SettingsCard>
    </div>
  );
}

export function AudioTab({
  lang,
  audio,
  customAudio,
  onChange,
  onUpdateCustomAudio,
  onTestSound,
}: {
  lang?: AppLanguage;
  audio: AudioSettings;
  customAudio?: CustomAudioMap;
  onChange: (next: AudioSettings) => void;
  onUpdateCustomAudio?: (slot: CustomAudioSlot, dataUrl: string | null) => void;
  onTestSound: SettingsTestSoundFn;
}): React.ReactElement {
  const [uploadNotice, setUploadNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const isEn = resolveModalLang(lang) === 'en-US';
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const currentGunStyle: GunSoundStyle = audio.gunSoundStyle ?? 'classic';
  const currentFlashStyle: FlashSoundStyle = audio.flashSoundStyle ?? 'agent';
  const activeHitPresetId = resolveActiveHitPresetId(audio.hitSoundPreset);
  const activeHitPresetValue = asHitSoundPreset(activeHitPresetId);

  const handleCustomAudioFile = (
    slot: CustomAudioSlot,
    label: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_CUSTOM_AUDIO_BYTES) {
      const sizeKb = Math.ceil(file.size / 1024);
      setUploadNotice({
        ok: false,
        text: isEn
          ? `"${label}" file is too large (${sizeKb}KB). Please upload a short audio clip ≤ 512KB.`
          : `「${label}」音频过大（${sizeKb}KB），请上传 ≤ 512KB 的短促音频文件。`,
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:audio/')) {
        setUploadNotice({
          ok: false,
          text: isEn
            ? `Unsupported audio format for "${label}". Use WAV, MP3, OGG, or M4A.`
            : `「${label}」文件格式不支持，请选择常见音频格式（WAV / MP3 / OGG / M4A）。`,
        });
        return;
      }
      onUpdateCustomAudio?.(slot, result);
      setUploadNotice({
        ok: true,
        text: isEn
          ? `Imported custom "${label}" sound (${file.name} · ${Math.max(1, Math.round(file.size / 1024))}KB).`
          : `已导入自定义「${label}」音效（${file.name} · ${Math.max(1, Math.round(file.size / 1024))}KB）`,
      });
    };
    reader.onerror = () => {
      setUploadNotice({
        ok: false,
        text: isEn
          ? `Failed to read "${label}" audio file. Please try again.`
          : `读取「${label}」音频文件失败，请重试。`,
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <SettingsCard title={isEn ? 'Master & Channel Mixer' : '主音量与分通道混音'}>
        <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)]">
          <SliderRow
            label={isEn ? 'Master Volume' : '主音量（Master）'}
            value={audio.master}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.master)}
            onChange={(v) => onChange({ ...audio, master: v })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <SliderRow
            label={isEn ? 'Gunshots' : '枪声'}
            value={audio.gunshot}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.gunshot)}
            onChange={(v) => onChange({ ...audio, gunshot: v })}
          />
          <SliderRow
            label={isEn ? 'Hit & Kill Feedback' : '命中与击杀'}
            value={audio.hitKill}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.hitKill)}
            onChange={(v) => onChange({ ...audio, hitKill: v })}
          />
          <SliderRow
            label={isEn ? 'Weapon & Melee Switch' : '换枪 / 近战'}
            value={audio.weaponSwitch}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.weaponSwitch)}
            onChange={(v) => onChange({ ...audio, weaponSwitch: v })}
          />
          <SliderRow
            label={isEn ? 'Footsteps & Movement' : '脚步与落地'}
            value={audio.footsteps}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.footsteps)}
            onChange={(v) => onChange({ ...audio, footsteps: v })}
          />
          <SliderRow
            label={isEn ? 'UI Cues (Countdown / Finish)' : '提示音（倒计时 / 结算）'}
            value={audio.uiCues}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.uiCues)}
            onChange={(v) => onChange({ ...audio, uiCues: v })}
          />
          <SliderRow
            label={isEn ? 'Flash & Dodge Cues' : '闪光与背闪'}
            value={audio.flash}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.flash)}
            onChange={(v) => onChange({ ...audio, flash: v })}
          />
        </div>

        <div className="pt-2 border-t border-[var(--border-main)]">
          <ToggleRow
            label={isEn ? 'Spatial Stereo Audio (StereoPanner)' : '立体声空间定位 (StereoPanner)'}
            description={
              isEn
                ? 'Directional left/right stereo panning for incoming flashes, peek footsteps, and target hits.'
                : '耳机听声辨别左右闪光弹、探头脚步与命中方位'
            }
            checked={audio.spatialAudio}
            onChange={(checked) => onChange({ ...audio, spatialAudio: checked })}
            compact
          />
        </div>
      </SettingsCard>

      {/* Gun Sound Pack Selector (6 skins) */}
      <SettingsCard
        title={
          isEn
            ? 'Gunshot Style Packs (6 Saturated + Range Acoustics Skins)'
            : '枪声风格包（6 套击锤瞬态 + 靶场空间混响）'
        }
        right={
          <button
            type="button"
            onClick={() => onTestSound('gunshot', undefined, { gunStyle: currentGunStyle })}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] cursor-pointer transition"
          >
            <Volume2 className="w-3 h-3" />
            <span>{isEn ? 'Preview Active' : '试听当前'}</span>
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {GUN_SOUND_STYLES.map((gs) => {
            const active = currentGunStyle === gs.id;
            const displayLabel = isEn ? gs.enLabel : gs.label;
            return (
              <div
                key={gs.id}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white border-[var(--accent-red)] ring-1 ring-[var(--accent-red-border)]'
                    : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onChange({ ...audio, gunSoundStyle: gs.id })}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: gs.dot }}
                    />
                    <span className="text-xs font-bold truncate">{displayLabel}</span>
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 truncate ${
                      active ? 'text-white/65' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {isEn ? gs.enDesc : gs.desc}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={isEn ? `Preview ${displayLabel} gunshot` : `试听${displayLabel}枪声`}
                  onClick={() => onTestSound('gunshot', undefined, { gunStyle: gs.id })}
                  className={`inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-semibold border shrink-0 cursor-pointer transition ${
                    active
                      ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                      : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)]'
                  }`}
                >
                  <Volume2 className="w-3 h-3" />
                  <span>{isEn ? 'Test' : '试听'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </SettingsCard>

      {/* Flash Sound Style Selector (4 packs) */}
      <SettingsCard
        title={isEn ? 'Flash Warning Styles (4 Packs)' : '闪光音效风格（4 套）'}
        right={
          <button
            type="button"
            onClick={() => onTestSound('flash', undefined, { flashStyle: currentFlashStyle })}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] cursor-pointer transition"
          >
            <Volume2 className="w-3 h-3" />
            <span>{isEn ? 'Preview Active' : '试听当前'}</span>
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {FLASH_SOUND_STYLES.map((fs) => {
            const active = currentFlashStyle === fs.id;
            const displayLabel = isEn ? fs.enLabel : fs.label;
            return (
              <div
                key={fs.id}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/40'
                    : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onChange({ ...audio, flashSoundStyle: fs.id })}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="text-xs font-bold truncate">{displayLabel}</div>
                  <div
                    className={`text-[10px] mt-0.5 line-clamp-1 ${
                      active ? 'text-white/65' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {isEn ? fs.enDesc : fs.desc}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={isEn ? `Preview ${displayLabel} flash` : `试听${displayLabel}闪光音`}
                  onClick={() => onTestSound('flash', undefined, { flashStyle: fs.id })}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg text-[10px] font-semibold border shrink-0 cursor-pointer transition ${
                    active
                      ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                      : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)]'
                  }`}
                >
                  <Volume2 className="w-3 h-3" />
                  <span>{isEn ? 'Test' : '试听'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </SettingsCard>

      {/* Hit Sound Presets (7 presets with instant preview buttons) */}
      <SettingsCard
        title={isEn ? 'Hit Sound Presets (7 Micro-Latency Styles)' : '命中音效风格（7 套微秒级预设）'}
        right={
          <span className="text-[10.5px] font-medium text-[var(--accent-teal)]">
            {isEn
              ? 'Dual-band headshot dink + 1–5K Ace kill chords'
              : '双频爆头金属叮响 + 1–5K 连杀升调和弦'}
          </span>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {HIT_SOUND_PRESETS.map((p) => {
            const active = activeHitPresetId === p.id;
            const presetVal = asHitSoundPreset(p.id);
            const displayLabel = isEn ? p.enLabel : p.label;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/40'
                    : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onChange({ ...audio, hitSoundPreset: presetVal });
                    onTestSound('hit', presetVal);
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: p.dot }}
                    />
                    <span className="text-xs font-bold truncate">{displayLabel}</span>
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 truncate ${
                      active ? 'text-white/65' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {isEn ? p.enDesc : p.desc}
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={
                      isEn ? `Preview ${displayLabel} body hit` : `试听${displayLabel}身体命中`
                    }
                    onClick={() => onTestSound('hit', presetVal)}
                    className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer transition ${
                      active
                        ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                        : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)]'
                    }`}
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>{isEn ? 'Hit' : '命中'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={
                      isEn
                        ? `Preview ${displayLabel} headshot dink`
                        : `试听${displayLabel}爆头金属音`
                    }
                    onClick={() => onTestSound('headshot', presetVal)}
                    className={`inline-flex items-center px-1.5 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer transition ${
                      active
                        ? 'border-[#00B9AA]/55 bg-[#00B9AA]/20 text-[#5EEAD4] hover:bg-[#00B9AA]/30'
                        : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)]'
                    }`}
                  >
                    <span>{isEn ? 'Dink' : '爆头'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-3 border-t border-[var(--border-main)] space-y-2">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">
            {isEn
              ? 'Instant Soundboard (Web Audio DSP · Repeated "Kill (1–5K)" clicks step through 1K → 5K Ace chords)'
              : '即时试听面板（基于 Web Audio 实时合成 · 连续点击「试听连杀」可依次体验 1K → 5K Ace 升调和弦）'}
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { kind: 'gunshot', label: '试听枪声', enLabel: 'Gunshot' },
                { kind: 'hit', label: '试听命中', enLabel: 'Body Hit' },
                { kind: 'headshot', label: '试听爆头', enLabel: 'Headshot Dink' },
                { kind: 'kill', label: '试听连杀 (1–5K)', enLabel: 'Kill (1–5K)' },
                { kind: 'flash', label: '试听闪光', enLabel: 'Flash' },
                { kind: 'dodge', label: '试听背闪', enLabel: 'Flash Dodge' },
                { kind: 'switch', label: '试听切刀', enLabel: 'Melee Equip' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.kind}
                type="button"
                onClick={() =>
                  onTestSound(
                    btn.kind,
                    activeHitPresetValue,
                    btn.kind === 'gunshot'
                      ? { gunStyle: currentGunStyle }
                      : btn.kind === 'flash'
                        ? { flashStyle: currentFlashStyle }
                        : undefined,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] transition cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{isEn ? btn.enLabel : btn.label}</span>
              </button>
            ))}
          </div>
        </div>
      </SettingsCard>

      {/* Custom Local Audio Upload Section (5 slots) */}
      <SettingsCard
        title={isEn ? 'Custom Local Audio Import' : '自定义本地音频导入'}
        right={
          <span className="text-[10.5px] font-mono-num text-[var(--text-muted)]">
            {isEn ? '≤ 512KB per clip · Local storage only' : '单文件 ≤ 512KB · 本地即时生效'}
          </span>
        }
      >
        <p className="text-[11px] text-[var(--text-muted)] leading-snug">
          {isEn
            ? 'Import your own WAV / MP3 / OGG sound clips to override procedural synthesis (stored locally in your browser, never uploaded).'
            : '导入自己的 WAV / MP3 / OGG 音效覆盖内置合成音（仅保存在浏览器本地，不上传服务器）。'}
        </p>

        {uploadNotice ? (
          <div
            className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[11px] font-medium border ${
              uploadNotice.ok
                ? 'bg-[var(--accent-teal-soft)] border-[var(--accent-teal)]/35 text-[var(--accent-teal)]'
                : 'bg-[var(--accent-red-soft)] border-[var(--accent-red-border)] text-[var(--accent-red)]'
            }`}
          >
            <span>{uploadNotice.text}</span>
            <button
              type="button"
              aria-label={isEn ? 'Dismiss notice' : '关闭提示'}
              onClick={() => setUploadNotice(null)}
              className="opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        <div className="divide-y divide-[var(--border-main)] rounded-xl border border-[var(--border-main)] bg-[var(--bg-panel)] overflow-hidden">
          {CUSTOM_AUDIO_SLOTS.map(({ slot, label, enLabel, hint, enHint }) => {
            const hasCustom = Boolean(customAudio?.[slot]);
            const displayLabel = isEn ? enLabel : label;
            return (
              <div
                key={slot}
                className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      {displayLabel}
                    </span>
                    <code className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10px] font-mono-num text-[var(--text-muted)]">
                      {slot}
                    </code>
                    {hasCustom ? (
                      <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] border border-[var(--accent-teal)]/35">
                        {isEn ? 'Custom' : '已自定义'}
                      </span>
                    ) : (
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {isEn ? 'Procedural DSP' : '默认合成'}
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)] truncate mt-0.5">
                    {isEn ? enHint : hint}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <label
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] transition ${
                      onUpdateCustomAudio
                        ? 'hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] cursor-pointer'
                        : 'opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>
                      {hasCustom
                        ? isEn
                          ? 'Replace'
                          : '替换音频'
                        : isEn
                          ? 'Import'
                          : '导入音频'}
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      disabled={!onUpdateCustomAudio}
                      aria-label={isEn ? `Import ${displayLabel} audio` : `导入${displayLabel}音频`}
                      onChange={(e) => handleCustomAudioFile(slot, displayLabel, e)}
                      className="sr-only"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      onTestSound(
                        slot,
                        activeHitPresetValue,
                        slot === 'gunshot'
                          ? { gunStyle: currentGunStyle }
                          : slot === 'flash'
                            ? { flashStyle: currentFlashStyle }
                            : undefined,
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] cursor-pointer transition"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>{isEn ? 'Test' : '试听'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!hasCustom || !onUpdateCustomAudio}
                    onClick={() => {
                      onUpdateCustomAudio?.(slot, null);
                      setUploadNotice({
                        ok: true,
                        text: isEn
                          ? `Restored "${displayLabel}" to default procedural sound.`
                          : `已将「${displayLabel}」恢复为默认合成音效。`,
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-red-border)] hover:text-[var(--accent-red)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isEn ? 'Reset' : '恢复默认'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </SettingsCard>
    </div>
  );
}

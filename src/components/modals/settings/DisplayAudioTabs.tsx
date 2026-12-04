import type React from 'react';
import { useState } from 'react';
import { RotateCcw, Swords, Upload, Volume2, X } from 'lucide-react';
import { computeActualFov } from '../../../core/sensitivity';
import type {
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
import { ColorHexField, SettingsCard, SliderRow, ToggleRow } from './settingsUi';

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

const UI_THEMES: Array<{
  id: DisplaySettings['uiTheme'];
  label: string;
  desc: string;
  swatches: [string, string, string];
}> = [
  { id: 'light', label: '经典米白', desc: '清爽高对比', swatches: ['#F3EFE8', '#141311', '#FF4655'] },
  { id: 'dark', label: '暗黑战术', desc: '低光护眼', swatches: ['#0D1014', '#1A212B', '#FF4D5E'] },
  { id: 'cute', label: '♥可爱UI', desc: '粉樱柔光', swatches: ['#FDF2F5', '#2B1F27', '#FF5C8A'] },
];

const WEAPON_STYLES: Array<{
  id: WeaponVisualStyle;
  label: string;
  desc: string;
  accent: string;
}> = [
  { id: 'tactical', label: '战术标准', desc: '哑光导轨 · 均衡稳重', accent: '#64748B' },
  { id: 'compact', label: '精简竞技', desc: '低遮挡紧凑 · 扩大视野', accent: '#00B9AA' },
  { id: 'cyber', label: '科幻能量', desc: '霓虹能量纹 · 未来枪身', accent: '#38BDF8' },
  { id: 'classic_wood', label: '经典复古', desc: '实木护木 · 硬派金属', accent: '#D97706' },
];

const MELEE_STYLES: Array<{
  id: MeleeWeaponStyle;
  label: string;
  desc: string;
  accent: string;
}> = [
  { id: 'karambit', label: '爪刀 Karambit', desc: '弧形爪刃 · 指环甩转', accent: '#FF4655' },
  { id: 'butterfly', label: '蝴蝶刀 Butterfly', desc: '双柄折叠 · 花式翻刀', accent: '#00B9AA' },
  { id: 'katana', label: '短武士刀 Katana', desc: '寒光直刃 · 拔刀横斩', accent: '#A855F7' },
  { id: 'kunai', label: '苦无 Kunai', desc: '轻盈飞镖 · 疾速旋柄', accent: '#F59E0B' },
];

const ASPECT_RATIOS: AspectRatioId[] = ['16:9', '16:10', '4:3', '5:4', '1.45:1'];
const RENDER_SCALES = [0.5, 0.75, 1, 1.25, 1.5];
const FPS_CAPS = [0, 60, 120, 144, 165, 240, 300, 360, 500];

const HIT_SOUND_PRESETS: Array<{ id: HitSoundPreset; label: string; desc: string }> = [
  { id: 'valorant', label: '瓦式清脆', desc: '双谐波 + 1–5K 升调' },
  { id: 'crisp', label: '利落脉冲', desc: '短促高频低延迟感' },
  { id: 'glass', label: '玻璃碎鸣', desc: '晶莹通透击中音' },
  { id: 'bubble', label: '气泡轻弹', desc: '柔和护耳水滴音' },
  { id: 'wood', label: '木鱼敲击', desc: '沉稳节奏反馈音' },
];

const GUN_SOUND_STYLES: Array<{
  id: GunSoundStyle;
  label: string;
  desc: string;
  dot: string;
}> = [
  { id: 'classic', label: '原皮经典', desc: '均衡机械击发', dot: '#94A3B8' },
  { id: 'reaver', label: '暗影重低音', desc: '深沉钟鸣低频', dot: '#A855F7' },
  { id: 'prime', label: '星际激光', desc: '清脆脉冲能量', dot: '#38BDF8' },
  { id: 'gaia', label: '水晶通透', desc: '晶石清鸣弹道', dot: '#34D399' },
  { id: 'chaos', label: '混沌重击', desc: '狂暴失真重炮', dot: '#FF4655' },
  { id: 'cs2', label: 'CS2 写实', desc: '干脆火药抛壳', dot: '#F59E0B' },
];

const FLASH_SOUND_STYLES: Array<{
  id: FlashSoundStyle;
  label: string;
  desc: string;
}> = [
  { id: 'agent', label: '各特工原味', desc: '按 6 种特工区分甩闪/鹰鸣' },
  { id: 'tactical', label: '战术电子', desc: '统一清脆雷达预警音' },
  { id: 'cs2', label: 'CS2 金属', desc: '金属弹跳叮当质感' },
  { id: 'soft', label: '护耳柔和', desc: '低刺激柔和滤波提示' },
];

const CUSTOM_AUDIO_SLOTS: Array<{
  slot: CustomAudioSlot;
  label: string;
  hint: string;
}> = [
  { slot: 'gunshot', label: '枪声', hint: '开火瞬间替换默认合成枪声' },
  { slot: 'hit', label: '身体命中', hint: '普通命中反馈音效' },
  { slot: 'headshot', label: '爆头', hint: '爆头高光清脆提示音' },
  { slot: 'kill', label: '击杀', hint: '目标击杀确认音效' },
  { slot: 'flash', label: '闪光预警', hint: '背闪投掷 / 引信提示音' },
];

function DecalCard({
  title,
  config,
  onChange,
}: {
  title: string;
  config: DecalConfig;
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
          label="弹孔尺寸"
          value={config.size}
          min={0.4}
          max={2.5}
          step={0.1}
          displayValue={`${config.size.toFixed(1)}×`}
          onChange={(v) => onChange({ ...config, size: v })}
        />
        <SliderRow
          label="停留时长"
          value={config.durationSec}
          min={0.2}
          max={5.0}
          step={0.1}
          displayValue={`${config.durationSec.toFixed(1)} s`}
          onChange={(v) => onChange({ ...config, durationSec: v })}
        />
        <ColorHexField
          label="弹孔颜色"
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
  const fov = computeActualFov(activeGame, display.aspectRatio, customHfov, 1);
  const currentWeaponStyle: WeaponVisualStyle = display.weaponStyle ?? 'tactical';
  const currentMeleeStyle: MeleeWeaponStyle = display.meleeStyle ?? 'karambit';

  return (
    <div className="space-y-4">
      <SettingsCard title="界面主题与视图偏好">
        <div className="grid grid-cols-3 gap-2.5">
          {UI_THEMES.map((t) => {
            const active = display.uiTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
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
                <div className="text-xs font-bold text-[var(--text-primary)]">{t.label}</div>
                <div className="text-[10px] text-[var(--text-muted)]">{t.desc}</div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-main)]">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              界面语言 (Interface Language)
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              OpenAim · 简体中文 / English
            </div>
          </div>
          <div
            className="flex shrink-0 items-center rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)] p-0.5"
            role="group"
            aria-label="界面语言 (Interface Language)"
          >
            {(
              [
                { id: 'zh-CN', label: '简体中文' },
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
            label="持枪反转（左手）"
            checked={display.leftHanded}
            onChange={(checked) => onChange({ ...display, leftHanded: checked })}
            compact
          />
          <ToggleRow
            label="显示武器模型"
            checked={display.showViewmodel}
            onChange={(checked) => onChange({ ...display, showViewmodel: checked })}
            compact
          />
          <ToggleRow
            label="大字号版"
            checked={display.largeFont}
            onChange={(checked) => onChange({ ...display, largeFont: checked })}
            compact
          />
        </div>
      </SettingsCard>

      <SettingsCard
        title="武器把式与近战刀型"
        right={
          !display.showViewmodel ? (
            <span className="text-[10.5px] text-[var(--text-muted)]">
              当前已隐藏武器模型
            </span>
          ) : (
            <span className="text-[10.5px] font-medium text-[var(--accent-teal)]">
              实时 3D 持枪外观
            </span>
          )
        }
      >
        <div className="space-y-3.5">
          {/* Primary Weapon Visual Style */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              主武器把式 / 造型风格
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
                    <div className="text-xs font-bold leading-tight">{ws.label}</div>
                    <div
                      className={`text-[10px] mt-0.5 leading-snug ${
                        active ? 'text-white/65' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {ws.desc}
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
                  近战刀型风格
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
                  <span>试听切刀音</span>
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
                    <div className="text-xs font-bold leading-tight">{ms.label}</div>
                    <div
                      className={`text-[10px] mt-0.5 leading-snug ${
                        active ? 'text-white/65' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {ms.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              对局按 3 / Q 切刀，按 F 触发专属检视旋转动画
            </p>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard
        title="画幅比例与 3D 渲染性能"
        right={
          <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
            HFOV {fov.hfov.toFixed(1)}° · VFOV {fov.vfov.toFixed(1)}°
          </span>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[var(--text-secondary)]">画面宽高比</div>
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
              label="真实拉伸（Stretched）"
              description="在非 16:9 比例下横向拉伸填满视口，放大目标视觉宽度（否则两侧保留黑边）"
              checked={display.stretched}
              onChange={(checked) => onChange({ ...display, stretched: checked })}
              compact
            />
            <ToggleRow
              label="严格锁定画面比例"
              description="关闭时窗口模式 16:9 自动铺满并显示真实容器 HFOV；开启后严格留黑边锁定目标宽高比"
              checked={display.strictAspectRatio}
              onChange={(checked) => onChange({ ...display, strictAspectRatio: checked })}
              compact
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[var(--border-main)]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">3D 渲染分辨率倍率</span>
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
              <span className="font-medium text-[var(--text-secondary)]">FPS 帧率上限</span>
              <span className="font-mono-num font-bold text-[var(--text-primary)]">
                {display.fpsCap === 0 ? '不限' : `${display.fpsCap} FPS`}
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
                    {cap === 0 ? '不限' : cap}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              在浏览器 VSync 内采用相位累加节拍限帧（0 / 不限 = 跟随显示器原生刷新率，低延迟首选）。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 pt-2 border-t border-[var(--border-main)]">
            <ToggleRow
              label="抗锯齿（FXAA / MSAA）"
              description="平滑目标与轮廓边缘锯齿；空闲或保存设置时将安全热重建 WebGL 画布生效"
              checked={display.antiAliasing}
              onChange={(checked) => onChange({ ...display, antiAliasing: checked })}
              compact
            />
            <ToggleRow
              label="显示性能 HUD"
              description="训练时右上角显示 FPS、帧时间与 Raw Input 状态"
              checked={display.showPerfHud}
              onChange={(checked) => onChange({ ...display, showPerfHud: checked })}
              compact
            />
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="弹孔标记（Decal）">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <DecalCard
            title="命中弹孔（Hit Decal）"
            config={display.hitDecal}
            onChange={(hitDecal) => onChange({ ...display, hitDecal })}
          />
          <DecalCard
            title="未命中弹孔（Miss Decal）"
            config={display.missDecal}
            onChange={(missDecal) => onChange({ ...display, missDecal })}
          />
        </div>
      </SettingsCard>
    </div>
  );
}

export function AudioTab({
  audio,
  customAudio,
  onChange,
  onUpdateCustomAudio,
  onTestSound,
}: {
  audio: AudioSettings;
  customAudio?: CustomAudioMap;
  onChange: (next: AudioSettings) => void;
  onUpdateCustomAudio?: (slot: CustomAudioSlot, dataUrl: string | null) => void;
  onTestSound: SettingsTestSoundFn;
}): React.ReactElement {
  const [uploadNotice, setUploadNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const currentGunStyle: GunSoundStyle = audio.gunSoundStyle ?? 'classic';
  const currentFlashStyle: FlashSoundStyle = audio.flashSoundStyle ?? 'agent';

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
        text: `「${label}」音频过大（${sizeKb}KB），请上传 ≤ 512KB 的短促音频文件。`,
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:audio/')) {
        setUploadNotice({
          ok: false,
          text: `「${label}」文件格式不支持，请选择常见音频格式（WAV / MP3 / OGG / M4A）。`,
        });
        return;
      }
      onUpdateCustomAudio?.(slot, result);
      setUploadNotice({
        ok: true,
        text: `已导入自定义「${label}」音效（${file.name} · ${Math.max(1, Math.round(file.size / 1024))}KB）`,
      });
    };
    reader.onerror = () => {
      setUploadNotice({ ok: false, text: `读取「${label}」音频文件失败，请重试。` });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <SettingsCard title="主音量与分通道混音">
        <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)]">
          <SliderRow
            label="主音量（Master）"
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
            label="枪声"
            value={audio.gunshot}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.gunshot)}
            onChange={(v) => onChange({ ...audio, gunshot: v })}
          />
          <SliderRow
            label="命中与击杀"
            value={audio.hitKill}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.hitKill)}
            onChange={(v) => onChange({ ...audio, hitKill: v })}
          />
          <SliderRow
            label="换枪 / 近战"
            value={audio.weaponSwitch}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.weaponSwitch)}
            onChange={(v) => onChange({ ...audio, weaponSwitch: v })}
          />
          <SliderRow
            label="脚步与落地"
            value={audio.footsteps}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.footsteps)}
            onChange={(v) => onChange({ ...audio, footsteps: v })}
          />
          <SliderRow
            label="提示音（倒计时 / 结算）"
            value={audio.uiCues}
            min={0}
            max={1}
            step={0.01}
            displayValue={pct(audio.uiCues)}
            onChange={(v) => onChange({ ...audio, uiCues: v })}
          />
          <SliderRow
            label="闪光与背闪"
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
            label="立体声空间定位 (StereoPanner)"
            description="耳机听声辨别左右闪光弹、探头脚步与命中方位"
            checked={audio.spatialAudio}
            onChange={(checked) => onChange({ ...audio, spatialAudio: checked })}
            compact
          />
        </div>
      </SettingsCard>

      {/* Gun Sound Pack Selector (6 skins) */}
      <SettingsCard
        title="枪声风格包（6 套皮肤手感）"
        right={
          <button
            type="button"
            onClick={() => onTestSound('gunshot', undefined, { gunStyle: currentGunStyle })}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] cursor-pointer transition"
          >
            <Volume2 className="w-3 h-3" />
            <span>试听当前</span>
          </button>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {GUN_SOUND_STYLES.map((gs) => {
            const active = currentGunStyle === gs.id;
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
                    <span className="text-xs font-bold truncate">{gs.label}</span>
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 truncate ${
                      active ? 'text-white/65' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {gs.desc}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`试听${gs.label}枪声`}
                  onClick={() => onTestSound('gunshot', undefined, { gunStyle: gs.id })}
                  className={`inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-semibold border shrink-0 cursor-pointer transition ${
                    active
                      ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                      : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)]'
                  }`}
                >
                  <Volume2 className="w-3 h-3" />
                  <span>试听</span>
                </button>
              </div>
            );
          })}
        </div>
      </SettingsCard>

      {/* Flash Sound Style Selector (4 packs) */}
      <SettingsCard
        title="闪光音效风格（4 套）"
        right={
          <button
            type="button"
            onClick={() => onTestSound('flash', undefined, { flashStyle: currentFlashStyle })}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] cursor-pointer transition"
          >
            <Volume2 className="w-3 h-3" />
            <span>试听当前</span>
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {FLASH_SOUND_STYLES.map((fs) => {
            const active = currentFlashStyle === fs.id;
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
                  <div className="text-xs font-bold truncate">{fs.label}</div>
                  <div
                    className={`text-[10px] mt-0.5 line-clamp-1 ${
                      active ? 'text-white/65' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {fs.desc}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`试听${fs.label}闪光音`}
                  onClick={() => onTestSound('flash', undefined, { flashStyle: fs.id })}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg text-[10px] font-semibold border shrink-0 cursor-pointer transition ${
                    active
                      ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                      : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)]'
                  }`}
                >
                  <Volume2 className="w-3 h-3" />
                  <span>试听</span>
                </button>
              </div>
            );
          })}
        </div>
      </SettingsCard>

      <SettingsCard
        title="命中音效风格"
        right={
          <span className="text-[10.5px] font-medium text-[var(--accent-teal)]">
            支持无畏契约风格 1–5K 连杀升调和弦
          </span>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {HIT_SOUND_PRESETS.map((p) => {
            const active = audio.hitSoundPreset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onChange({ ...audio, hitSoundPreset: p.id });
                  onTestSound('headshot', p.id);
                }}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/40'
                    : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="text-xs font-bold">{p.label}</div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    active ? 'text-white/65' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {p.desc}
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-[var(--border-main)] space-y-2">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">
            即时试听（基于 Web Audio 实时合成 · 连续击杀附带 1–5K 递增升调提示音）
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { kind: 'gunshot', label: '试听枪声' },
                { kind: 'hit', label: '试听命中' },
                { kind: 'headshot', label: '试听爆头' },
                { kind: 'kill', label: '试听击杀' },
                { kind: 'flash', label: '试听闪光' },
                { kind: 'dodge', label: '试听背闪' },
                { kind: 'switch', label: '试听切刀' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.kind}
                type="button"
                onClick={() =>
                  onTestSound(
                    btn.kind,
                    audio.hitSoundPreset,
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
                <span>{btn.label}</span>
              </button>
            ))}
          </div>
        </div>
      </SettingsCard>

      {/* Custom Local Audio Upload Section (5 slots) */}
      <SettingsCard
        title="自定义本地音频导入"
        right={
          <span className="text-[10.5px] font-mono-num text-[var(--text-muted)]">
            单文件 ≤ 512KB · 本地即时生效
          </span>
        }
      >
        <p className="text-[11px] text-[var(--text-muted)] leading-snug">
          导入自己的 WAV / MP3 / OGG 音效覆盖内置合成音（仅保存在浏览器本地，不上传服务器）。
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
              aria-label="关闭提示"
              onClick={() => setUploadNotice(null)}
              className="opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        <div className="divide-y divide-[var(--border-main)] rounded-xl border border-[var(--border-main)] bg-[var(--bg-panel)] overflow-hidden">
          {CUSTOM_AUDIO_SLOTS.map(({ slot, label, hint }) => {
            const hasCustom = Boolean(customAudio?.[slot]);
            return (
              <div
                key={slot}
                className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[var(--text-primary)]">{label}</span>
                    <code className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10px] font-mono-num text-[var(--text-muted)]">
                      {slot}
                    </code>
                    {hasCustom ? (
                      <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] border border-[var(--accent-teal)]/35">
                        已自定义
                      </span>
                    ) : (
                      <span className="text-[10px] text-[var(--text-muted)]">默认合成</span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)] truncate mt-0.5">
                    {hint}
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
                    <span>{hasCustom ? '替换音频' : '导入音频'}</span>
                    <input
                      type="file"
                      accept="audio/*"
                      disabled={!onUpdateCustomAudio}
                      aria-label={`导入${label}音频`}
                      onChange={(e) => handleCustomAudioFile(slot, label, e)}
                      className="sr-only"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      onTestSound(
                        slot,
                        audio.hitSoundPreset,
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
                    <span>试听</span>
                  </button>

                  <button
                    type="button"
                    disabled={!hasCustom || !onUpdateCustomAudio}
                    onClick={() => {
                      onUpdateCustomAudio?.(slot, null);
                      setUploadNotice({ ok: true, text: `已将「${label}」恢复为默认合成音效。` });
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-red-border)] hover:text-[var(--accent-red)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>恢复默认</span>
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

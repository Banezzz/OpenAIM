import type React from 'react';
import { Volume2 } from 'lucide-react';
import { computeActualFov } from '../../../core/sensitivity';
import type {
  AspectRatioId,
  AudioSettings,
  DecalConfig,
  DisplaySettings,
  GameId,
  HitSoundPreset,
} from '../../../core/types';
import { ColorHexField, SettingsCard, SliderRow, ToggleRow } from './settingsUi';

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
}: {
  display: DisplaySettings;
  activeGame: GameId;
  customHfov: number;
  onChange: (next: DisplaySettings) => void;
}): React.ReactElement {
  const fov = computeActualFov(activeGame, display.aspectRatio, customHfov, 1);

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
  onChange,
  onTestSound,
}: {
  audio: AudioSettings;
  onChange: (next: AudioSettings) => void;
  onTestSound: (
    kind: 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash' | 'dodge',
    preset?: HitSoundPreset,
  ) => void;
}): React.ReactElement {
  const pct = (v: number) => `${Math.round(v * 100)}%`;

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
              ] as const
            ).map((btn) => (
              <button
                key={btn.kind}
                type="button"
                onClick={() => onTestSound(btn.kind, audio.hitSoundPreset)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] hover:text-[var(--accent-teal)] transition cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{btn.label}</span>
              </button>
            ))}
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}

import type React from 'react';
import { useMemo, useState } from 'react';
import { Check, Copy, Download, Sparkles } from 'lucide-react';
import {
  exportValorantCrosshairCode,
  parseValorantCrosshairCode,
  PRO_CROSSHAIR_PRESETS,
} from '../../../core/crosshair';
import { CROSSHAIR_COLOR_PRESETS, SCENE_THEME_PRESETS } from '../../../core/defaults';
import { BUILTIN_SCENARIOS } from '../../../core/scenarios';
import { computeComplementaryHex } from '../../../core/sensitivity';
import type {
  CrosshairLines,
  CrosshairProfile,
  CrosshairSettings,
  SceneSettings,
} from '../../../core/types';
import { CrosshairOverlay } from '../../common/CrosshairOverlay';
import { ScenarioPreviewCanvas } from '../../common/ScenarioPreviewCanvas';
import { ColorHexField, normalizeHex, SettingsCard, SliderRow, ToggleRow } from './settingsUi';

const PREVIEW_BOT_SCENARIO =
  BUILTIN_SCENARIOS.find((s) => s.id === 'headshot-line') ?? BUILTIN_SCENARIOS[1];
const PREVIEW_SPHERE_SCENARIO = BUILTIN_SCENARIOS[0];

const CROSSHAIR_BG_OPTIONS = [
  { id: 'dark_blue', label: '暗蓝靶场', bg: '#18222B', grid: 'rgba(255,255,255,0.06)' },
  { id: 'light_gray', label: '浅灰墙壁', bg: '#CBD2D9', grid: 'rgba(15,23,42,0.06)' },
  { id: 'violet', label: '紫罗兰场', bg: '#241B38', grid: 'rgba(155,93,229,0.14)' },
  { id: 'bright_white', label: '亮白背景', bg: '#F4F6F8', grid: 'rgba(15,23,42,0.05)' },
] as const;

type SimState = 'idle' | 'move' | 'fire';
type CrosshairSubTab = 'primary' | 'ads' | 'sniper';

export function SceneTab({
  scene,
  onChange,
}: {
  scene: SceneSettings;
  onChange: (next: SceneSettings) => void;
}): React.ReactElement {
  const updateTargetColor = (hex: string) => {
    const next: SceneSettings = { ...scene, targetColor: hex };
    if (scene.autoComplementaryHit && /^#[0-9A-Fa-f]{6}$/.test(hex)) {
      next.targetHitColor = computeComplementaryHex(hex);
    }
    onChange(next);
  };

  const toggleAutoComplementary = (checked: boolean) => {
    const safeTarget = normalizeHex(scene.targetColor, '#FF4655');
    onChange({
      ...scene,
      autoComplementaryHit: checked,
      targetHitColor: checked ? computeComplementaryHex(safeTarget) : scene.targetHitColor,
    });
  };

  const applyPreset = (patch: Partial<SceneSettings>) => {
    const merged: SceneSettings = { ...scene, ...patch };
    if (merged.autoComplementaryHit) {
      merged.targetHitColor = computeComplementaryHex(normalizeHex(merged.targetColor, '#FF4655'));
    }
    onChange(merged);
  };

  return (
    <div className="space-y-4">
      {/* Live Dual Scene Preview (Bot + Spheres) */}
      <SettingsCard
        title="实时场景预览"
        right={<span className="text-[11px] text-[var(--text-muted)]">同步展示球体与人形轮廓</span>}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative rounded-xl overflow-hidden border border-[var(--border-strong)]">
            <ScenarioPreviewCanvas
              scenario={PREVIEW_SPHERE_SCENARIO}
              sceneSettings={scene}
              animate
              height={138}
              className="w-full block"
            />
            <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded text-[10px] font-semibold bg-black/60 text-white backdrop-blur-xs">
              球体定位视图
            </span>
          </div>
          <div className="relative rounded-xl overflow-hidden border border-[var(--border-strong)]">
            <ScenarioPreviewCanvas
              scenario={PREVIEW_BOT_SCENARIO}
              sceneSettings={scene}
              animate
              height={138}
              className="w-full block"
            />
            <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded text-[10px] font-semibold bg-black/60 text-white backdrop-blur-xs">
              人形机器人 & 轮廓视图
            </span>
          </div>
        </div>
      </SettingsCard>

      {/* One-click Theme Presets */}
      <SettingsCard title="一键配色主题">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {SCENE_THEME_PRESETS.map((preset) => {
            const isMatch =
              scene.floorColor.toUpperCase() === (preset.scene.floorColor ?? '').toUpperCase() &&
              scene.wallColor.toUpperCase() === (preset.scene.wallColor ?? '').toUpperCase() &&
              scene.targetColor.toUpperCase() === (preset.scene.targetColor ?? '').toUpperCase();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.scene)}
                className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                  isMatch
                    ? 'border-[var(--accent-red)] ring-1 ring-[var(--accent-red-border)] bg-[var(--accent-red-soft)]/50'
                    : 'border-[var(--border-main)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex h-5 rounded-md overflow-hidden border border-black/15 mb-1.5">
                  <span className="flex-1" style={{ background: preset.scene.skyColor }} />
                  <span className="flex-1" style={{ background: preset.scene.wallColor }} />
                  <span className="flex-1" style={{ background: preset.scene.floorColor }} />
                  <span className="w-3.5" style={{ background: preset.scene.targetColor }} />
                  <span className="w-2.5" style={{ background: preset.scene.targetHitColor }} />
                </div>
                <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                  {preset.name}
                </div>
              </button>
            );
          })}
        </div>
      </SettingsCard>

      {/* Color Pickers */}
      <SettingsCard title="环境与目标色彩">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <ColorHexField
            label="地面颜色"
            value={scene.floorColor}
            onChange={(hex) => onChange({ ...scene, floorColor: hex })}
          />
          <ColorHexField
            label="墙壁颜色"
            value={scene.wallColor}
            onChange={(hex) => onChange({ ...scene, wallColor: hex })}
          />
          <ColorHexField
            label="天空背景"
            value={scene.skyColor}
            onChange={(hex) => onChange({ ...scene, skyColor: hex })}
          />
          <ColorHexField
            label="目标默认色（未命中）"
            value={scene.targetColor}
            onChange={updateTargetColor}
          />
          <ColorHexField
            label="目标受击色（命中）"
            value={scene.targetHitColor}
            disabled={scene.autoComplementaryHit}
            badge={scene.autoComplementaryHit ? '自动互补色' : undefined}
            onChange={(hex) => onChange({ ...scene, targetHitColor: hex })}
          />
          <ColorHexField
            label="地面/墙面网格色"
            value={scene.gridColor}
            disabled={!scene.showGrid}
            onChange={(hex) => onChange({ ...scene, gridColor: hex })}
          />
          <ColorHexField
            label="头线/中心参考线色"
            value={scene.crossLineColor}
            disabled={!scene.showCrossLine}
            onChange={(hex) => onChange({ ...scene, crossLineColor: hex })}
          />
          <ColorHexField
            label="人形高亮轮廓色"
            value={scene.botOutlineColor}
            disabled={!scene.botOutline}
            onChange={(hex) => onChange({ ...scene, botOutlineColor: hex })}
          />
        </div>
      </SettingsCard>

      {/* Scene Toggles */}
      <SettingsCard title="参考线与高亮轮廓">
        <div className="divide-y divide-[var(--border-main)]">
          <ToggleRow
            label="受击颜色自动互补"
            description="自动计算目标默认色的反相 RGB 互补色，提升跟枪命中辨识度"
            checked={scene.autoComplementaryHit}
            onChange={toggleAutoComplementary}
            compact
          />
          <ToggleRow
            label="显示空间网格"
            description="在靶场地面与墙面显示网格参考线，增强距离感"
            checked={scene.showGrid}
            onChange={(checked) => onChange({ ...scene, showGrid: checked })}
            compact
          />
          <ToggleRow
            label="显示水平头线与中心准线"
            description="在靶墙上标记标准爆头线高度与中轴线"
            checked={scene.showCrossLine}
            onChange={(checked) => onChange({ ...scene, showCrossLine: checked })}
            compact
          />
          <div className="pt-2 space-y-2.5">
            <ToggleRow
              label="启用人形机器人高亮描边"
              description="模拟无畏契约敌方高亮描边效果"
              checked={scene.botOutline}
              onChange={(checked) => onChange({ ...scene, botOutline: checked })}
              compact
            />
            <SliderRow
              label="轮廓描边粗细"
              value={scene.botOutlineThickness}
              min={0.4}
              max={3.0}
              step={0.1}
              displayValue={`${scene.botOutlineThickness.toFixed(1)}×`}
              disabled={!scene.botOutline}
              onChange={(v) => onChange({ ...scene, botOutlineThickness: v })}
            />
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}

function LinesEditorCard({
  title,
  lines,
  maxLength,
  maxOffset,
  onChange,
}: {
  title: string;
  lines: CrosshairLines;
  maxLength: number;
  maxOffset: number;
  onChange: (next: CrosshairLines) => void;
}): React.ReactElement {
  return (
    <SettingsCard
      title={title}
      right={
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer">
          <span>显示</span>
          <input
            type="checkbox"
            checked={lines.show}
            onChange={(e) => onChange({ ...lines, show: e.target.checked })}
            className="w-4 h-4 accent-[var(--accent-red)] cursor-pointer"
          />
        </label>
      }
    >
      <div className={`space-y-3 ${lines.show ? '' : 'opacity-45 pointer-events-none'}`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <SliderRow
            label="不透明度"
            value={lines.opacity}
            min={0}
            max={1}
            step={0.05}
            displayValue={lines.opacity.toFixed(2)}
            onChange={(v) => onChange({ ...lines, opacity: v })}
          />
          <SliderRow
            label="线条粗细"
            value={lines.thickness}
            min={1}
            max={10}
            step={0.5}
            displayValue={`${lines.thickness} px`}
            onChange={(v) => onChange({ ...lines, thickness: v })}
          />
          <SliderRow
            label={lines.independentV ? '水平线长度' : '线条长度'}
            value={lines.lengthH}
            min={0}
            max={maxLength}
            step={0.5}
            displayValue={`${lines.lengthH} px`}
            onChange={(v) =>
              onChange({
                ...lines,
                lengthH: v,
                lengthV: lines.independentV ? lines.lengthV : v,
              })
            }
          />
          <SliderRow
            label="中心偏移（Gap）"
            value={lines.offset}
            min={0}
            max={maxOffset}
            step={0.5}
            displayValue={`${lines.offset} px`}
            onChange={(v) => onChange({ ...lines, offset: v })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-[var(--border-main)] text-xs">
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={lines.independentV}
              onChange={(e) =>
                onChange({
                  ...lines,
                  independentV: e.target.checked,
                  lengthV: e.target.checked ? lines.lengthV : lines.lengthH,
                })
              }
              className="w-3.5 h-3.5 accent-[var(--accent-teal)]"
            />
            <span>独立垂直长度</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={lines.movementError}
              onChange={(e) => onChange({ ...lines, movementError: e.target.checked })}
              className="w-3.5 h-3.5 accent-[var(--accent-red)]"
            />
            <span>移动误差扩散</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={lines.firingError}
              onChange={(e) => onChange({ ...lines, firingError: e.target.checked })}
              className="w-3.5 h-3.5 accent-[var(--accent-red)]"
            />
            <span>射击误差扩散</span>
          </label>
        </div>

        {lines.independentV ? (
          <SliderRow
            label="垂直线长度"
            value={lines.lengthV}
            min={0}
            max={maxLength}
            step={0.5}
            displayValue={`${lines.lengthV} px`}
            onChange={(v) => onChange({ ...lines, lengthV: v })}
          />
        ) : null}
      </div>
    </SettingsCard>
  );
}

export function CrosshairTab({
  crosshair,
  onChange,
}: {
  crosshair: CrosshairSettings;
  onChange: (next: CrosshairSettings) => void;
}): React.ReactElement {
  const [subTab, setSubTab] = useState<CrosshairSubTab>('primary');
  const [simState, setSimState] = useState<SimState>('idle');
  const [bgId, setBgId] = useState<(typeof CROSSHAIR_BG_OPTIONS)[number]['id']>('dark_blue');
  const [previewScale, setPreviewScale] = useState<number>(1.5);
  const [importText, setImportText] = useState<string>('');
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  const activeProfile: CrosshairProfile = subTab === 'ads' ? crosshair.ads : crosshair.primary;
  const exportedCode = useMemo(() => exportValorantCrosshairCode(activeProfile), [activeProfile]);
  const bgOption = CROSSHAIR_BG_OPTIONS.find((b) => b.id === bgId) ?? CROSSHAIR_BG_OPTIONS[0];

  const moveErrorNorm = simState === 'move' ? 0.9 : simState === 'fire' ? 0.2 : 0;
  const fireErrorNorm = simState === 'fire' ? 1.0 : 0;

  const updateActiveProfile = (next: CrosshairProfile) => {
    if (subTab === 'ads') {
      onChange({ ...crosshair, ads: next });
    } else {
      onChange({ ...crosshair, primary: next });
    }
  };

  const handleImportCode = (raw: string, label?: string) => {
    const res = parseValorantCrosshairCode(raw);
    if (res.error) {
      setImportFeedback({ ok: false, text: res.error });
      return;
    }
    updateActiveProfile(res.profile);
    setImportFeedback({
      ok: true,
      text: label
        ? `已套用预设「${label}」到${subTab === 'ads' ? '开镜准星' : '主准星'}`
        : `已成功导入准星代码到${subTab === 'ads' ? '开镜准星' : '主准星'}`,
    });
  };

  const handleCopyExport = () => {
    void navigator.clipboard?.writeText(exportedCode).catch(() => undefined);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1500);
  };

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-main)]">
          {(
            [
              { id: 'primary', label: '主准星' },
              { id: 'ads', label: '开镜准星' },
              { id: 'sniper', label: '狙击镜中心点' },
            ] as const
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSubTab(tab.id);
                  setImportFeedback(null);
                }}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={crosshair.scaleWithResolution}
            onChange={(e) => onChange({ ...crosshair, scaleWithResolution: e.target.checked })}
            className="w-3.5 h-3.5 accent-[var(--accent-red)]"
          />
          <span>随分辨率等比缩放</span>
        </label>
      </div>

      {/* Sticky Live Crosshair Preview */}
      <div className="sticky top-0 z-10 p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-strong)] shadow-[var(--shadow-card)] space-y-2.5">
        <div
          className="relative h-32 rounded-lg overflow-hidden border border-black/15 flex items-center justify-center"
          style={{
            backgroundColor: bgOption.bg,
            backgroundImage: `linear-gradient(${bgOption.grid} 1px, transparent 1px), linear-gradient(90deg, ${bgOption.grid} 1px, transparent 1px)`,
            backgroundSize: '20px 20px',
          }}
        >
          <CrosshairOverlay
            profile={activeProfile}
            sniper={crosshair.sniper}
            isScoped={subTab === 'ads' || subTab === 'sniper'}
            isSniper={subTab === 'sniper'}
            moveErrorNorm={moveErrorNorm}
            fireErrorNorm={fireErrorNorm}
            previewScale={previewScale}
          />

          <div className="absolute top-2 left-2 z-30 px-2 py-0.5 rounded bg-black/55 text-white text-[10px] font-semibold backdrop-blur-xs">
            {subTab === 'primary' ? '主准星预览' : subTab === 'ads' ? '开镜准星预览' : '狙击镜预览'}
          </div>
          <div className="absolute top-2 right-2 z-30 flex items-center gap-1 bg-black/55 p-0.5 rounded-md backdrop-blur-xs">
            {[1, 1.5, 2].map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setPreviewScale(sc)}
                className={`px-1.5 py-0.5 text-[10px] font-mono-num rounded cursor-pointer ${
                  previewScale === sc ? 'bg-white text-black font-bold' : 'text-white/75 hover:text-white'
                }`}
              >
                {sc}×
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {/* State simulator */}
          <div className="flex items-center gap-1">
            <span className="text-[var(--text-muted)] mr-1">状态模拟：</span>
            {(
              [
                { id: 'idle', label: '静止' },
                { id: 'move', label: '移动' },
                { id: 'fire', label: '连续射击' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={subTab === 'sniper'}
                onClick={() => setSimState(s.id)}
                className={`px-2 py-1 rounded-md font-semibold border transition cursor-pointer disabled:opacity-40 ${
                  simState === s.id
                    ? 'bg-[var(--accent-red)] text-white border-[var(--accent-red)]'
                    : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Background switcher */}
          <div className="flex items-center gap-1">
            <span className="text-[var(--text-muted)] mr-1">背景：</span>
            {CROSSHAIR_BG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBgId(opt.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-medium transition cursor-pointer ${
                  bgId === opt.id
                    ? 'border-[var(--accent-teal)] bg-[var(--accent-teal-soft)] text-[var(--text-primary)] font-bold'
                    : 'border-[var(--border-main)] bg-[var(--bg-panel)] text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/25"
                  style={{ backgroundColor: opt.bg }}
                />
                <span className="hidden sm:inline">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {subTab === 'sniper' ? (
        <SettingsCard title="狙击镜中心点与十字镜线">
          <ToggleRow
            label="显示狙击镜中心点"
            checked={crosshair.sniper.show}
            onChange={(checked) =>
              onChange({ ...crosshair, sniper: { ...crosshair.sniper, show: checked } })
            }
            compact
          />
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--text-secondary)]">中心点颜色</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {CROSSHAIR_COLOR_PRESETS.filter((c) => c.id !== 'custom').map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.label}
                  onClick={() =>
                    onChange({ ...crosshair, sniper: { ...crosshair.sniper, color: c.hex } })
                  }
                  className={`w-7 h-7 rounded-lg border-2 cursor-pointer transition ${
                    crosshair.sniper.color.toUpperCase() === c.hex
                      ? 'border-[var(--accent-red)] scale-110'
                      : 'border-black/20'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
              <div className="ml-auto min-w-[190px]">
                <ColorHexField
                  label="自定义色"
                  value={crosshair.sniper.color}
                  onChange={(hex) =>
                    onChange({ ...crosshair, sniper: { ...crosshair.sniper, color: hex } })
                  }
                />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <SliderRow
              label="中心点不透明度"
              value={crosshair.sniper.opacity}
              min={0}
              max={1}
              step={0.05}
              displayValue={crosshair.sniper.opacity.toFixed(2)}
              disabled={!crosshair.sniper.show}
              onChange={(v) =>
                onChange({ ...crosshair, sniper: { ...crosshair.sniper, opacity: v } })
              }
            />
            <SliderRow
              label="中心点大小"
              value={crosshair.sniper.thickness}
              min={1}
              max={8}
              step={0.5}
              displayValue={`${crosshair.sniper.thickness} px`}
              disabled={!crosshair.sniper.show}
              onChange={(v) =>
                onChange({ ...crosshair, sniper: { ...crosshair.sniper, thickness: v } })
              }
            />
            <SliderRow
              label="黑十字镜线不透明度"
              value={crosshair.sniper.scopeLinesOpacity}
              min={0}
              max={1}
              step={0.05}
              displayValue={crosshair.sniper.scopeLinesOpacity.toFixed(2)}
              onChange={(v) =>
                onChange({ ...crosshair, sniper: { ...crosshair.sniper, scopeLinesOpacity: v } })
              }
            />
            <div className="flex items-center">
              <ToggleRow
                label="中心点黑色描边"
                checked={crosshair.sniper.outline}
                onChange={(checked) =>
                  onChange({ ...crosshair, sniper: { ...crosshair.sniper, outline: checked } })
                }
                compact
              />
            </div>
          </div>
        </SettingsCard>
      ) : (
        <>
          {/* Pro Presets & Valorant Code Import/Export */}
          <SettingsCard
            title="职业选手预设 & 瓦式准星代码"
            right={
              subTab === 'ads' ? (
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...crosshair, ads: structuredClone(crosshair.primary) })
                  }
                  className="text-[11px] font-semibold text-[var(--accent-teal)] hover:underline cursor-pointer"
                >
                  从主准星复制
                </button>
              ) : undefined
            }
          >
            <div className="flex flex-wrap gap-1.5">
              {PRO_CROSSHAIR_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => handleImportCode(p.code, p.name)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-main)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)] transition cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-[var(--accent-red)]" />
                  {p.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-main)]">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--text-secondary)]">导出当前准星代码</span>
                  <button
                    type="button"
                    onClick={handleCopyExport}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent-teal)] hover:underline cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedCode ? '已复制' : '复制代码'}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={2}
                  value={exportedCode}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full px-2.5 py-1.5 text-[11px] font-mono-num rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)] text-[var(--text-secondary)] resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--text-secondary)]">导入 Valorant 准星代码</span>
                  <button
                    type="button"
                    onClick={() => handleImportCode(importText)}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent-red)] hover:underline cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    立即导入
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="粘贴如 0;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0"
                  className="w-full px-2.5 py-1.5 text-[11px] font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] resize-none focus:outline-none focus:border-[var(--accent-red)]"
                />
              </div>
            </div>

            {importFeedback ? (
              <div
                className={`text-[11px] px-2.5 py-1.5 rounded-lg font-medium ${
                  importFeedback.ok
                    ? 'bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]'
                    : 'bg-[var(--accent-red-soft)] text-[var(--accent-red)]'
                }`}
              >
                {importFeedback.text}
              </div>
            ) : null}
          </SettingsCard>

          {/* General color, outline, center dot */}
          <SettingsCard title="颜色、轮廓与中心点">
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)]">准星颜色</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {CROSSHAIR_COLOR_PRESETS.map((c) => {
                  const selected =
                    c.id === 'custom'
                      ? activeProfile.colorPreset === 'custom'
                      : activeProfile.colorPreset === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        updateActiveProfile({
                          ...activeProfile,
                          colorPreset: c.id,
                          color: c.id === 'custom' ? activeProfile.color : c.hex,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] border transition cursor-pointer ${
                        selected
                          ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)] font-bold'
                          : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/25"
                        style={{
                          backgroundColor: c.id === 'custom' ? activeProfile.color : c.hex,
                        }}
                      />
                      <span>{c.label}</span>
                    </button>
                  );
                })}
              </div>
              <ColorHexField
                label="自定义 Hex 颜色"
                value={activeProfile.color}
                onChange={(hex) =>
                  updateActiveProfile({
                    ...activeProfile,
                    colorPreset: 'custom',
                    color: hex,
                  })
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-main)]">
              <div className="space-y-2.5 p-3 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)]">
                <ToggleRow
                  label="黑色外轮廓"
                  checked={activeProfile.outline}
                  onChange={(checked) =>
                    updateActiveProfile({ ...activeProfile, outline: checked })
                  }
                  compact
                />
                <SliderRow
                  label="轮廓不透明度"
                  value={activeProfile.outlineOpacity}
                  min={0}
                  max={1}
                  step={0.05}
                  displayValue={activeProfile.outlineOpacity.toFixed(2)}
                  disabled={!activeProfile.outline}
                  onChange={(v) =>
                    updateActiveProfile({ ...activeProfile, outlineOpacity: v })
                  }
                />
                <SliderRow
                  label="轮廓厚度"
                  value={activeProfile.outlineThickness}
                  min={1}
                  max={6}
                  step={0.5}
                  displayValue={`${activeProfile.outlineThickness} px`}
                  disabled={!activeProfile.outline}
                  onChange={(v) =>
                    updateActiveProfile({ ...activeProfile, outlineThickness: v })
                  }
                />
              </div>

              <div className="space-y-2.5 p-3 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)]">
                <ToggleRow
                  label="中心点（Center Dot）"
                  checked={activeProfile.centerDot}
                  onChange={(checked) =>
                    updateActiveProfile({ ...activeProfile, centerDot: checked })
                  }
                  compact
                />
                <SliderRow
                  label="中心点不透明度"
                  value={activeProfile.centerDotOpacity}
                  min={0}
                  max={1}
                  step={0.05}
                  displayValue={activeProfile.centerDotOpacity.toFixed(2)}
                  disabled={!activeProfile.centerDot}
                  onChange={(v) =>
                    updateActiveProfile({ ...activeProfile, centerDotOpacity: v })
                  }
                />
                <SliderRow
                  label="中心点粗细"
                  value={activeProfile.centerDotThickness}
                  min={1}
                  max={6}
                  step={0.5}
                  displayValue={`${activeProfile.centerDotThickness} px`}
                  disabled={!activeProfile.centerDot}
                  onChange={(v) =>
                    updateActiveProfile({ ...activeProfile, centerDotThickness: v })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 pt-1 border-t border-[var(--border-main)]">
              <ToggleRow
                label="射击误差时淡出上方准星线"
                description="连射压枪时隐藏上准星线，减少视野遮挡"
                checked={activeProfile.fadeTopOnError}
                onChange={(checked) =>
                  updateActiveProfile({ ...activeProfile, fadeTopOnError: checked })
                }
                compact
              />
              <ToggleRow
                label="用准星偏移覆盖射击误差"
                checked={activeProfile.overrideFiringOffset}
                onChange={(checked) =>
                  updateActiveProfile({ ...activeProfile, overrideFiringOffset: checked })
                }
                compact
              />
            </div>
          </SettingsCard>

          <LinesEditorCard
            title="内准星线（Inner Lines）"
            lines={activeProfile.inner}
            maxLength={20}
            maxOffset={20}
            onChange={(inner) => updateActiveProfile({ ...activeProfile, inner })}
          />

          <LinesEditorCard
            title="外准星线（Outer Lines）"
            lines={activeProfile.outer}
            maxLength={10}
            maxOffset={40}
            onChange={(outer) => updateActiveProfile({ ...activeProfile, outer })}
          />
        </>
      )}
    </div>
  );
}

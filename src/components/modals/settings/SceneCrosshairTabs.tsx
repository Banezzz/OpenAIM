import type React from 'react';
import { useMemo, useState } from 'react';
import { Check, Copy, Download, Link2, Sparkles, Unlink } from 'lucide-react';
import {
  exportValorantCrosshairCode,
  parseValorantCrosshairCode,
  V6_PRO_VALORANT_CROSSHAIRS,
  type ProValorantCrosshairPreset,
} from '../../../core/crosshair';
import { CROSSHAIR_COLOR_PRESETS, SCENE_THEME_PRESETS } from '../../../core/defaults';
import { BUILTIN_SCENARIOS } from '../../../core/scenarios';
import { computeComplementaryHex } from '../../../core/sensitivity';
import { getUiThemePreset, resolveEffectiveScene, type UiThemeId } from '../../../core/themes';
import type {
  AppLanguage,
  CrosshairLines,
  CrosshairProfile,
  CrosshairSettings,
  SceneSettings,
} from '../../../core/types';
import { CrosshairOverlay } from '../../common/CrosshairOverlay';
import { LocalizedScenarioPreview } from '../LocalizedScenarioPreview';
import { resolveModalLang } from '../modalLocale';
import { ColorHexField, normalizeHex, SettingsCard, SliderRow, ToggleRow } from './settingsUi';

const PREVIEW_BOT_SCENARIO =
  BUILTIN_SCENARIOS.find((s) => s.id === 'headshot-line') ?? BUILTIN_SCENARIOS[1];
const PREVIEW_SPHERE_SCENARIO = BUILTIN_SCENARIOS[0];

const CROSSHAIR_BG_OPTIONS = [
  { id: 'dark_blue', labelZh: '暗蓝靶场', labelEn: 'Dark Range', bg: '#18222B', grid: 'rgba(255,255,255,0.06)' },
  { id: 'light_gray', labelZh: '浅灰墙壁', labelEn: 'Light Wall', bg: '#CBD2D9', grid: 'rgba(15,23,42,0.06)' },
  { id: 'violet', labelZh: '紫罗兰场', labelEn: 'Violet Duel', bg: '#241B38', grid: 'rgba(155,93,229,0.14)' },
  { id: 'bright_white', labelZh: '亮白背景', labelEn: 'Bright Sky', bg: '#F4F6F8', grid: 'rgba(15,23,42,0.05)' },
] as const;

const SCENE_PRESET_NAME_EN: Record<string, string> = {
  mslab_dark: 'MsLab Dark Blue',
  high_contrast_gray: 'High-Contrast Slate',
  clean_bright: 'Clean Light Studio',
  warm_sand: 'Warm Sand Arena',
  iso_violet: 'Violet Hex Duel',
};

const COLOR_PRESET_LABEL_EN: Record<string, string> = {
  white: 'White',
  green: 'Green',
  yellowgreen: 'Yellow-Green',
  greenyellow: 'Lime',
  yellow: 'Yellow',
  cyan: 'Cyan',
  pink: 'Pink',
  red: 'Red',
  custom: 'Custom',
};

// Re-exported so existing importers keep one entry point; the list itself lives in core.
export { V6_PRO_VALORANT_CROSSHAIRS };
export type { ProValorantCrosshairPreset };

type SimState = 'idle' | 'move' | 'fire';
type CrosshairSubTab = 'primary' | 'ads' | 'sniper';

function resolveIsEn(lang?: AppLanguage): boolean {
  return resolveModalLang(lang) === 'en-US';
}

/**
 * Flips the auto-complementary hit color. While the theme drives the range only the flag changes:
 * the engine derives the hit color from the themed target, and writing it into the saved palette
 * would count as a color edit, which unlinks the theme.
 */
export function withAutoComplementaryHit(
  scene: SceneSettings,
  checked: boolean,
  syncSceneWithTheme: boolean,
): SceneSettings {
  const next: SceneSettings = { ...scene, autoComplementaryHit: checked };
  if (checked && !syncSceneWithTheme) {
    next.targetHitColor = computeComplementaryHex(normalizeHex(scene.targetColor, '#FF4655'));
  }
  return next;
}

/** Explains which palette the range renders and offers the matching one-click switch. */
function SceneThemeSyncBanner({
  isEn,
  synced,
  themeId,
  onToggle,
}: {
  isEn: boolean;
  synced: boolean;
  themeId?: UiThemeId;
  onToggle: (sync: boolean) => void;
}): React.ReactElement {
  const preset = themeId ? getUiThemePreset(themeId) : null;
  const themeName = preset ? (isEn ? preset.nameEn : preset.nameZh) : null;
  return (
    <div
      role="status"
      data-testid="scene-theme-sync-banner"
      data-synced={synced}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
        synced
          ? 'border-[var(--accent-teal)] bg-[var(--accent-teal-soft)]'
          : 'border-[var(--border-main)] bg-[var(--bg-card)]'
      }`}
    >
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
          {synced ? (
            <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" />
          ) : (
            <Unlink className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          )}
          <span>
            {synced
              ? isEn
                ? `Range colors follow your theme${themeName ? ` (${themeName})` : ''}`
                : `靶场配色正在跟随主题${themeName ? `「${themeName}」` : ''}`
              : isEn
                ? 'Your custom range palette is active'
                : '正在使用你的自定义靶场配色'}
          </span>
        </div>
        <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
          {synced
            ? isEn
              ? 'The colors below are your saved palette, kept safe underneath. Editing any of them unlinks the theme and applies your palette.'
              : '下方是你保存的自定义配色，始终原样保留。修改任意颜色会自动解除主题联动，并改用这套配色。'
            : isEn
              ? 'Link again anytime to match the range to your theme. This palette stays saved.'
              : '可随时重新联动主题配色，当前这套自定义配色会继续保留。'}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onToggle(!synced)}
        className="shrink-0 cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-teal)]"
      >
        {synced
          ? isEn
            ? 'Unlink Theme Preset to Customize'
            : '解除主题联动以单独调色'
          : isEn
            ? 'Match Theme Colors'
            : '重新联动主题配色'}
      </button>
    </div>
  );
}

export function SceneTab({
  scene,
  onChange,
  lang,
  themeId,
  syncSceneWithTheme = false,
  onToggleSyncSceneWithTheme,
}: {
  /** The user's own palette. It is what the pickers edit, even while the theme drives the range. */
  scene: SceneSettings;
  onChange: (next: SceneSettings) => void;
  lang?: AppLanguage;
  themeId?: UiThemeId;
  syncSceneWithTheme?: boolean;
  onToggleSyncSceneWithTheme?: (sync: boolean) => void;
}): React.ReactElement {
  const isEn = resolveIsEn(lang);
  const previewScene = useMemo(
    () => (themeId ? resolveEffectiveScene(scene, themeId, syncSceneWithTheme) : scene),
    [scene, themeId, syncSceneWithTheme],
  );

  const updateTargetColor = (hex: string) => {
    const next: SceneSettings = { ...scene, targetColor: hex };
    if (scene.autoComplementaryHit && /^#[0-9A-Fa-f]{6}$/.test(hex)) {
      next.targetHitColor = computeComplementaryHex(hex);
    }
    onChange(next);
  };

  const toggleAutoComplementary = (checked: boolean) =>
    onChange(withAutoComplementaryHit(scene, checked, syncSceneWithTheme));

  const applyPreset = (patch: Partial<SceneSettings>) => {
    const merged: SceneSettings = { ...scene, ...patch };
    if (merged.autoComplementaryHit) {
      merged.targetHitColor = computeComplementaryHex(normalizeHex(merged.targetColor, '#FF4655'));
    }
    onChange(merged);
    // Picking a preset is an explicit request to see it, even when it equals the saved palette.
    if (syncSceneWithTheme) onToggleSyncSceneWithTheme?.(false);
  };

  return (
    <div className="space-y-4">
      {onToggleSyncSceneWithTheme ? (
        <SceneThemeSyncBanner
          isEn={isEn}
          synced={syncSceneWithTheme}
          themeId={themeId}
          onToggle={onToggleSyncSceneWithTheme}
        />
      ) : null}

      {/* Live Dual Scene Preview (Bot + Spheres) */}
      <SettingsCard
        title={isEn ? 'Live Range Preview' : '实时场景预览'}
        right={
          <span className="text-[11px] text-[var(--text-muted)]">
            {isEn ? 'Live sphere & humanoid bot preview' : '同步展示球体与人形轮廓'}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative overflow-hidden rounded-xl border border-[var(--border-strong)]">
            <LocalizedScenarioPreview
              isEn={isEn}
              scenario={PREVIEW_SPHERE_SCENARIO}
              sceneSettings={previewScene}
              animate
              height={138}
              className="block w-full"
            />
            <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
              {isEn ? 'Sphere Flick View' : '球体定位视图'}
            </span>
          </div>
          <div className="relative overflow-hidden rounded-xl border border-[var(--border-strong)]">
            <LocalizedScenarioPreview
              isEn={isEn}
              scenario={PREVIEW_BOT_SCENARIO}
              sceneSettings={previewScene}
              animate
              height={138}
              className="block w-full"
            />
            <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
              {isEn ? 'Humanoid Bot & Outline View' : '人形机器人 & 轮廓视图'}
            </span>
          </div>
        </div>
      </SettingsCard>

      {/* One-click Theme Presets */}
      <SettingsCard title={isEn ? '1-Click Scene Color Themes' : '一键配色主题'}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {SCENE_THEME_PRESETS.map((preset) => {
            const isMatch =
              !syncSceneWithTheme &&
              scene.floorColor.toUpperCase() === (preset.scene.floorColor ?? '').toUpperCase() &&
              scene.wallColor.toUpperCase() === (preset.scene.wallColor ?? '').toUpperCase() &&
              scene.targetColor.toUpperCase() === (preset.scene.targetColor ?? '').toUpperCase();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.scene)}
                className={`cursor-pointer rounded-xl border p-2 text-left transition ${
                  isMatch
                    ? 'border-[var(--accent-red)] bg-[var(--accent-red-soft)]/50 ring-1 ring-[var(--accent-red-border)]'
                    : 'border-[var(--border-main)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="mb-1.5 flex h-5 overflow-hidden rounded-md border border-black/15">
                  <span className="flex-1" style={{ background: preset.scene.skyColor }} />
                  <span className="flex-1" style={{ background: preset.scene.wallColor }} />
                  <span className="flex-1" style={{ background: preset.scene.floorColor }} />
                  <span className="w-3.5" style={{ background: preset.scene.targetColor }} />
                  <span className="w-2.5" style={{ background: preset.scene.targetHitColor }} />
                </div>
                <div className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                  {isEn ? (SCENE_PRESET_NAME_EN[preset.id] ?? preset.id) : preset.name}
                </div>
              </button>
            );
          })}
        </div>
      </SettingsCard>

      {/* Color Pickers */}
      <SettingsCard title={isEn ? 'Environment & Target Colors' : '环境与目标色彩'}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <ColorHexField
            label={isEn ? 'Floor Color' : '地面颜色'}
            value={scene.floorColor}
            onChange={(hex) => onChange({ ...scene, floorColor: hex })}
          />
          <ColorHexField
            label={isEn ? 'Wall Color' : '墙壁颜色'}
            value={scene.wallColor}
            onChange={(hex) => onChange({ ...scene, wallColor: hex })}
          />
          <ColorHexField
            label={isEn ? 'Sky Background' : '天空背景'}
            value={scene.skyColor}
            onChange={(hex) => onChange({ ...scene, skyColor: hex })}
          />
          <ColorHexField
            label={isEn ? 'Target Default Color' : '目标默认色（未命中）'}
            value={scene.targetColor}
            onChange={updateTargetColor}
          />
          <ColorHexField
            label={isEn ? 'Target Hit Color' : '目标受击色（命中）'}
            value={scene.targetHitColor}
            disabled={scene.autoComplementaryHit}
            badge={
              scene.autoComplementaryHit
                ? isEn
                  ? 'Auto complementary'
                  : '自动互补色'
                : undefined
            }
            onChange={(hex) => onChange({ ...scene, targetHitColor: hex })}
          />
          <ColorHexField
            label={isEn ? 'Floor & Wall Grid Color' : '地面/墙面网格色'}
            value={scene.gridColor}
            disabled={!scene.showGrid}
            onChange={(hex) => onChange({ ...scene, gridColor: hex })}
          />
          <ColorHexField
            label={isEn ? 'Head-Line Guide Color' : '头线/中心参考线色'}
            value={scene.crossLineColor}
            disabled={!scene.showCrossLine}
            onChange={(hex) => onChange({ ...scene, crossLineColor: hex })}
          />
          <ColorHexField
            label={isEn ? 'Humanoid Bot Outline Color' : '人形高亮轮廓色'}
            value={scene.botOutlineColor}
            disabled={!scene.botOutline}
            onChange={(hex) => onChange({ ...scene, botOutlineColor: hex })}
          />
        </div>
      </SettingsCard>

      {/* Scene Toggles */}
      <SettingsCard title={isEn ? 'Reference Guides & Bot Outline' : '参考线与高亮轮廓'}>
        <div className="divide-y divide-[var(--border-main)]">
          <ToggleRow
            label={isEn ? 'Auto-Complementary Hit Color' : '受击颜色自动互补'}
            description={
              isEn
                ? 'Automatically compute inverse RGB complementary hit tint for crisp tracking feedback'
                : '自动计算目标默认色的反相 RGB 互补色，提升跟枪命中辨识度'
            }
            checked={scene.autoComplementaryHit}
            onChange={toggleAutoComplementary}
            compact
          />
          <ToggleRow
            label={isEn ? 'Show Spatial Grid' : '显示空间网格'}
            description={
              isEn
                ? 'Display floor and back-wall reference gridlines for depth perception'
                : '在靶场地面与墙面显示网格参考线，增强距离感'
            }
            checked={scene.showGrid}
            onChange={(checked) => onChange({ ...scene, showGrid: checked })}
            compact
          />
          <ToggleRow
            label={isEn ? 'Show Head-Level Horizon & Center Axis' : '显示水平头线与中心准线'}
            description={
              isEn
                ? 'Mark standard headshot horizon elevation and centerline on the range wall'
                : '在靶墙上标记标准爆头线高度与中轴线'
            }
            checked={scene.showCrossLine}
            onChange={(checked) => onChange({ ...scene, showCrossLine: checked })}
            compact
          />
          <div className="space-y-2.5 pt-2">
            <ToggleRow
              label={isEn ? 'Enable Humanoid Enemy Outline' : '启用人形机器人高亮描边'}
              description={
                isEn
                  ? 'Simulate Valorant enemy highlight silhouette outline'
                  : '模拟无畏契约敌方高亮描边效果'
              }
              checked={scene.botOutline}
              onChange={(checked) => onChange({ ...scene, botOutline: checked })}
              compact
            />
            <SliderRow
              label={isEn ? 'Outline Thickness' : '轮廓描边粗细'}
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
  isEn,
}: {
  title: string;
  lines: CrosshairLines;
  maxLength: number;
  maxOffset: number;
  onChange: (next: CrosshairLines) => void;
  isEn: boolean;
}): React.ReactElement {
  return (
    <SettingsCard
      title={title}
      right={
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
          <span>{isEn ? 'Show' : '显示'}</span>
          <input
            type="checkbox"
            checked={lines.show}
            onChange={(e) => onChange({ ...lines, show: e.target.checked })}
            className="h-4 w-4 cursor-pointer accent-[var(--accent-red)]"
          />
        </label>
      }
    >
      <div className={`space-y-3 ${lines.show ? '' : 'pointer-events-none opacity-45'}`}>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <SliderRow
            label={isEn ? 'Opacity' : '不透明度'}
            value={lines.opacity}
            min={0}
            max={1}
            step={0.05}
            displayValue={lines.opacity.toFixed(2)}
            onChange={(v) => onChange({ ...lines, opacity: v })}
          />
          <SliderRow
            label={isEn ? 'Line Thickness' : '线条粗细'}
            value={lines.thickness}
            min={1}
            max={10}
            step={0.5}
            displayValue={`${lines.thickness} px`}
            onChange={(v) => onChange({ ...lines, thickness: v })}
          />
          <SliderRow
            label={
              lines.independentV
                ? isEn
                  ? 'Horizontal Length'
                  : '水平线长度'
                : isEn
                  ? 'Line Length'
                  : '线条长度'
            }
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
            label={isEn ? 'Center Offset (Gap)' : '中心偏移（Gap）'}
            value={lines.offset}
            min={0}
            max={maxOffset}
            step={0.5}
            displayValue={`${lines.offset} px`}
            onChange={(v) => onChange({ ...lines, offset: v })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--border-main)] pt-2 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-primary)]">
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
              className="h-3.5 w-3.5 accent-[var(--accent-teal)]"
            />
            <span>{isEn ? 'Independent Vertical Length' : '独立垂直长度'}</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={lines.movementError}
              onChange={(e) => onChange({ ...lines, movementError: e.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--accent-red)]"
            />
            <span>{isEn ? 'Movement Error' : '移动误差扩散'}</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={lines.firingError}
              onChange={(e) => onChange({ ...lines, firingError: e.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--accent-red)]"
            />
            <span>{isEn ? 'Firing Error' : '射击误差扩散'}</span>
          </label>
        </div>

        {lines.independentV ? (
          <SliderRow
            label={isEn ? 'Vertical Length' : '垂直线长度'}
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
  lang,
}: {
  crosshair: CrosshairSettings;
  onChange: (next: CrosshairSettings) => void;
  lang?: AppLanguage;
}): React.ReactElement {
  const isEn = resolveIsEn(lang);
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
      setImportFeedback({
        ok: false,
        text: isEn
          ? 'Invalid crosshair share code (expected semicolon-delimited Valorant code).'
          : res.error,
      });
      return;
    }
    updateActiveProfile(res.profile);
    const targetName = subTab === 'ads' ? (isEn ? 'ADS Crosshair' : '开镜准星') : isEn ? 'Primary Crosshair' : '主准星';
    setImportFeedback({
      ok: true,
      text: label
        ? isEn
          ? `Applied preset "${label}" to ${targetName}.`
          : `已套用预设「${label}」到${targetName}`
        : isEn
          ? `Imported Valorant crosshair code to ${targetName}.`
          : `已成功导入准星代码到${targetName}`,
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
        <div className="inline-flex rounded-xl border border-[var(--border-main)] bg-[var(--bg-subtle)] p-1">
          {(
            [
              { id: 'primary', zh: '主准星', en: 'Primary' },
              { id: 'ads', zh: '开镜准星', en: 'ADS' },
              { id: 'sniper', zh: '狙击镜中心点', en: 'Sniper Dot' },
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
                className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isEn ? tab.en : tab.zh}
              </button>
            );
          })}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={crosshair.scaleWithResolution}
            onChange={(e) => onChange({ ...crosshair, scaleWithResolution: e.target.checked })}
            className="h-3.5 w-3.5 accent-[var(--accent-red)]"
          />
          <span>{isEn ? 'Scale with Resolution' : '随分辨率等比缩放'}</span>
        </label>
      </div>

      {/* Sticky Live Crosshair Preview */}
      <div className="sticky top-0 z-10 space-y-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-3 shadow-[var(--shadow-card)]">
        <div
          className="relative flex h-32 items-center justify-center overflow-hidden rounded-lg border border-black/15"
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

          <div className="absolute top-2 left-2 z-30 rounded bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            {subTab === 'primary'
              ? isEn
                ? 'Primary Preview'
                : '主准星预览'
              : subTab === 'ads'
                ? isEn
                  ? 'ADS Preview'
                  : '开镜准星预览'
                : isEn
                  ? 'Sniper Scope Preview'
                  : '狙击镜预览'}
          </div>
          <div className="absolute top-2 right-2 z-30 flex items-center gap-1 rounded-md bg-black/55 p-0.5 backdrop-blur-xs">
            {[1, 1.5, 2].map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setPreviewScale(sc)}
                className={`font-mono-num cursor-pointer rounded px-1.5 py-0.5 text-[10px] ${
                  previewScale === sc ? 'bg-white font-bold text-black' : 'text-white/75 hover:text-white'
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
            <span className="mr-1 text-[var(--text-muted)]">
              {isEn ? 'Simulate:' : '状态模拟：'}
            </span>
            {(
              [
                { id: 'idle', zh: '静止', en: 'Idle' },
                { id: 'move', zh: '移动', en: 'Moving' },
                { id: 'fire', zh: '连续射击', en: 'Firing' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={subTab === 'sniper'}
                onClick={() => setSimState(s.id)}
                className={`cursor-pointer rounded-md border px-2 py-1 font-semibold transition disabled:opacity-40 ${
                  simState === s.id
                    ? 'border-[var(--accent-red)] bg-[var(--accent-red)] text-white'
                    : 'border-[var(--border-main)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {isEn ? s.en : s.zh}
              </button>
            ))}
          </div>

          {/* Background switcher */}
          <div className="flex items-center gap-1">
            <span className="mr-1 text-[var(--text-muted)]">
              {isEn ? 'Backdrop:' : '背景：'}
            </span>
            {CROSSHAIR_BG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBgId(opt.id)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                  bgId === opt.id
                    ? 'border-[var(--accent-teal)] bg-[var(--accent-teal-soft)] font-bold text-[var(--text-primary)]'
                    : 'border-[var(--border-main)] bg-[var(--bg-panel)] text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-black/25"
                  style={{ backgroundColor: opt.bg }}
                />
                <span className="hidden sm:inline">{isEn ? opt.labelEn : opt.labelZh}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {subTab === 'sniper' ? (
        <SettingsCard title={isEn ? 'Sniper Scope Dot & Reticle Lines' : '狙击镜中心点与十字镜线'}>
          <ToggleRow
            label={isEn ? 'Show Sniper Center Dot' : '显示狙击镜中心点'}
            checked={crosshair.sniper.show}
            onChange={(checked) =>
              onChange({ ...crosshair, sniper: { ...crosshair.sniper, show: checked } })
            }
            compact
          />
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              {isEn ? 'Center Dot Color' : '中心点颜色'}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {CROSSHAIR_COLOR_PRESETS.filter((c) => c.id !== 'custom').map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={isEn ? (COLOR_PRESET_LABEL_EN[c.id] ?? c.id) : c.label}
                  onClick={() =>
                    onChange({ ...crosshair, sniper: { ...crosshair.sniper, color: c.hex } })
                  }
                  className={`h-7 w-7 cursor-pointer rounded-lg border-2 transition ${
                    crosshair.sniper.color.toUpperCase() === c.hex
                      ? 'scale-110 border-[var(--accent-red)]'
                      : 'border-black/20'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
              <div className="ml-auto min-w-[190px]">
                <ColorHexField
                  label={isEn ? 'Custom Color' : '自定义色'}
                  value={crosshair.sniper.color}
                  onChange={(hex) =>
                    onChange({ ...crosshair, sniper: { ...crosshair.sniper, color: hex } })
                  }
                />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
            <SliderRow
              label={isEn ? 'Center Dot Opacity' : '中心点不透明度'}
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
              label={isEn ? 'Center Dot Size' : '中心点大小'}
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
              label={isEn ? 'Scope Reticle Lines Opacity' : '黑十字镜线不透明度'}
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
                label={isEn ? 'Center Dot Black Outline' : '中心点黑色描边'}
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
          {/* Pro Valorant Crosshair Presets & Share Code Import/Export */}
          <SettingsCard
            title={
              isEn
                ? 'Pro Valorant Crosshair Presets & Share Codes'
                : '职业选手预设 & 瓦式准星代码'
            }
            right={
              subTab === 'ads' ? (
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...crosshair, ads: structuredClone(crosshair.primary) })
                  }
                  className="cursor-pointer text-[11px] font-semibold text-[var(--accent-teal)] hover:underline"
                >
                  {isEn ? 'Copy from Primary' : '从主准星复制'}
                </button>
              ) : undefined
            }
          >
            <div className="flex flex-wrap gap-1.5" data-testid="pro-crosshair-presets-bar">
              {V6_PRO_VALORANT_CROSSHAIRS.map((p) => {
                const label = isEn ? p.labelEn : p.labelZh;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`pro-crosshair-${p.id}`}
                    onClick={() => handleImportCode(p.code, label)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-main)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-red)] hover:text-[var(--accent-red)]"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-black/30"
                      style={{ backgroundColor: p.swatchHex }}
                    />
                    <Sparkles className="h-3 w-3 text-[var(--accent-red)]" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-main)] pt-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {isEn ? 'Export Active Crosshair Code' : '导出当前准星代码'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyExport}
                    className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--accent-teal)] hover:underline"
                  >
                    {copiedCode ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedCode
                      ? isEn
                        ? 'Copied'
                        : '已复制'
                      : isEn
                        ? 'Copy Code'
                        : '复制代码'}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={2}
                  value={exportedCode}
                  onFocus={(e) => e.currentTarget.select()}
                  className="font-mono-num w-full resize-none rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {isEn ? 'Import Valorant Crosshair Code' : '导入 Valorant 准星代码'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleImportCode(importText)}
                    className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--accent-red)] hover:underline"
                  >
                    <Download className="h-3 w-3" />
                    {isEn ? 'Import Now' : '立即导入'}
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Paste e.g. 0;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0'
                      : '粘贴如 0;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0'
                  }
                  className="font-mono-num w-full resize-none rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] focus:border-[var(--accent-red)] focus:outline-none"
                />
              </div>
            </div>

            {importFeedback ? (
              <div
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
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
          <SettingsCard title={isEn ? 'Color, Outlines & Center Dot' : '颜色、轮廓与中心点'}>
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                {isEn ? 'Crosshair Color' : '准星颜色'}
              </div>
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
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition ${
                        selected
                          ? 'border-[var(--bg-dark)] bg-[var(--bg-dark)] font-bold text-white'
                          : 'border-[var(--border-main)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-black/25"
                        style={{
                          backgroundColor: c.id === 'custom' ? activeProfile.color : c.hex,
                        }}
                      />
                      <span>{isEn ? (COLOR_PRESET_LABEL_EN[c.id] ?? c.id) : c.label}</span>
                    </button>
                  );
                })}
              </div>
              <ColorHexField
                label={isEn ? 'Custom Hex Color' : '自定义 Hex 颜色'}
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

            <div className="grid grid-cols-1 gap-4 border-t border-[var(--border-main)] pt-2 sm:grid-cols-2">
              <div className="space-y-2.5 rounded-lg border border-[var(--border-main)] bg-[var(--bg-panel)] p-3">
                <ToggleRow
                  label={isEn ? 'Black Outlines' : '黑色外轮廓'}
                  checked={activeProfile.outline}
                  onChange={(checked) =>
                    updateActiveProfile({ ...activeProfile, outline: checked })
                  }
                  compact
                />
                <SliderRow
                  label={isEn ? 'Outline Opacity' : '轮廓不透明度'}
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
                  label={isEn ? 'Outline Thickness' : '轮廓厚度'}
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

              <div className="space-y-2.5 rounded-lg border border-[var(--border-main)] bg-[var(--bg-panel)] p-3">
                <ToggleRow
                  label={isEn ? 'Center Dot' : '中心点（Center Dot）'}
                  checked={activeProfile.centerDot}
                  onChange={(checked) =>
                    updateActiveProfile({ ...activeProfile, centerDot: checked })
                  }
                  compact
                />
                <SliderRow
                  label={isEn ? 'Center Dot Opacity' : '中心点不透明度'}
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
                  label={isEn ? 'Center Dot Thickness' : '中心点粗细'}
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

            <div className="grid grid-cols-1 gap-x-6 border-t border-[var(--border-main)] pt-1 sm:grid-cols-2">
              <ToggleRow
                label={isEn ? 'Fade Crosshair with Firing Error' : '射击误差时淡出上方准星线'}
                description={
                  isEn
                    ? 'Hide top crosshair arm during sustained spray recoil'
                    : '连射压枪时隐藏上准星线，减少视野遮挡'
                }
                checked={activeProfile.fadeTopOnError}
                onChange={(checked) =>
                  updateActiveProfile({ ...activeProfile, fadeTopOnError: checked })
                }
                compact
              />
              <ToggleRow
                label={isEn ? 'Override Firing Error Offset with Crosshair Offset' : '用准星偏移覆盖射击误差'}
                checked={activeProfile.overrideFiringOffset}
                onChange={(checked) =>
                  updateActiveProfile({ ...activeProfile, overrideFiringOffset: checked })
                }
                compact
              />
            </div>
          </SettingsCard>

          <LinesEditorCard
            title={isEn ? 'Inner Lines' : '内准星线（Inner Lines）'}
            lines={activeProfile.inner}
            maxLength={20}
            maxOffset={20}
            onChange={(inner) => updateActiveProfile({ ...activeProfile, inner })}
            isEn={isEn}
          />

          <LinesEditorCard
            title={isEn ? 'Outer Lines' : '外准星线（Outer Lines）'}
            lines={activeProfile.outer}
            maxLength={10}
            maxOffset={40}
            onChange={(outer) => updateActiveProfile({ ...activeProfile, outer })}
            isEn={isEn}
          />
        </>
      )}
    </div>
  );
}

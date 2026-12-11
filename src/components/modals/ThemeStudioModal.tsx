import type React from 'react';
import { useEffect, useId, useRef } from 'react';
import { Check, Eye, Link2, Unlink } from 'lucide-react';
import { tr } from '../../core/i18n';
import {
  getUiThemePreset,
  UI_THEME_IDS,
  type UiThemeId,
  type UiThemePreset,
} from '../../core/themes';
import type { AppLanguage } from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { CHART_TEXT } from './chartInk';

export interface ThemeStudioModalProps {
  open: boolean;
  lang: AppLanguage;
  activeTheme: UiThemeId;
  previewTheme: UiThemeId | null;
  syncSceneWithTheme: boolean;
  onPreviewTheme: (themeId: UiThemeId | null) => void;
  onSelectTheme: (themeId: UiThemeId) => void;
  onToggleSyncScene: (sync: boolean) => void;
  onClose: () => void;
}

/** Miniature shell around a 3D range, painted only with the preset's own colors. */
function ThemePreviewArt({ preset }: { preset: UiThemePreset }): React.ReactElement {
  const [shell, card, primary, secondary] = preset.swatches;
  const scene = preset.scenePreset;
  return (
    <svg viewBox="0 0 240 132" className="block h-auto w-full" aria-hidden="true">
      <rect width="240" height="132" fill={shell} />

      {/* Top bar */}
      <rect x="6" y="5" width="228" height="11" rx="3" fill={card} />
      <rect x="10" y="8.5" width="20" height="4" rx="2" fill={primary} />
      <rect x="198" y="8.5" width="14" height="4" rx="2" fill={secondary} />
      <rect x="216" y="8.5" width="14" height="4" rx="2" fill={primary} opacity="0.45" />

      {/* Left rail */}
      <rect x="6" y="20" width="42" height="106" rx="4" fill={card} />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect
          key={i}
          x="10"
          y={25 + i * 15}
          width="34"
          height="11"
          rx="2.5"
          fill={i === 1 ? primary : shell}
        />
      ))}
      <rect x="10" y="106" width="34" height="15" rx="3" fill={secondary} opacity="0.85" />

      {/* Right rail */}
      <rect x="192" y="20" width="42" height="106" rx="4" fill={card} />
      <rect x="196" y="25" width="34" height="30" rx="3" fill={shell} />
      <polyline
        points="199,49 206,42 213,45 220,34 227,30"
        fill="none"
        stroke={primary}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x="196" y={62 + i * 13} width="34" height="4" rx="2" fill={shell} />
          <rect x="196" y={62 + i * 13} width={26 - i * 7} height="4" rx="2" fill={secondary} />
        </g>
      ))}

      {/* 3D range: sky, back wall, perspective floor */}
      <svg x="52" y="20" width="136" height="106" viewBox="0 0 136 106">
        <rect width="136" height="106" rx="4" fill={scene.skyColor} />
        <rect x="18" y="20" width="100" height="46" fill={scene.wallColor} />
        <polygon points="18,66 118,66 136,106 0,106" fill={scene.floorColor} />
        <g stroke={scene.gridColor} strokeWidth="0.8" fill="none">
          <path d="M38 20V66M58 20V66M78 20V66M98 20V66M18 35H118M18 50H118" />
          <path d="M38 66L27 106M58 66L54 106M78 66L82 106M98 66L109 106M12 79H124M6 92H130" />
        </g>
        <path d="M18 42H118" stroke={scene.crossLineColor} strokeWidth="1" opacity="0.8" />

        {/* Outlined bot standing on the floor, head on the aim line */}
        <g
          fill={scene.wallColor}
          stroke={scene.botOutlineColor}
          strokeWidth="1.6"
          strokeLinejoin="round"
        >
          <path d="M88 72V57c0-4 3-6.5 7-6.5s7 2.5 7 6.5v15z" />
          <circle cx="95" cy="43" r="5.5" />
        </g>
        <circle cx="38" cy="34" r="6.5" fill={scene.targetColor} />
        <circle cx="62" cy="54" r="5" fill={scene.targetColor} />
        <circle cx="68" cy="30" r="5" fill={scene.targetHitColor} />
        <circle
          cx="68"
          cy="30"
          r="8.5"
          fill="none"
          stroke={scene.targetHitColor}
          strokeWidth="1"
          opacity="0.6"
        />
      </svg>
    </svg>
  );
}

function ThemeCard({
  preset,
  lang,
  active,
  previewing,
  onPreview,
  onSelect,
}: {
  preset: UiThemePreset;
  lang: AppLanguage;
  active: boolean;
  previewing: boolean;
  onPreview: (on: boolean) => void;
  onSelect: () => void;
}): React.ReactElement {
  const isEn = lang === 'en-US';
  return (
    <button
      type="button"
      aria-pressed={active}
      data-theme-card={preset.id}
      onMouseEnter={() => onPreview(true)}
      onMouseLeave={() => onPreview(false)}
      onFocus={() => onPreview(true)}
      onBlur={() => onPreview(false)}
      onClick={onSelect}
      className={`flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-[var(--bg-card)] text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-teal)] ${
        active
          ? 'border-[var(--accent-red)] ring-1 ring-[var(--accent-red-border)]'
          : 'border-[var(--border-main)] hover:border-[var(--border-strong)]'
      }`}
    >
      <ThemePreviewArt preset={preset} />
      <span className="flex w-full flex-1 flex-col gap-1 border-t border-[var(--border-main)] px-3 py-2.5">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-[13px] font-bold text-[var(--text-primary)]">
            {isEn ? preset.nameEn : preset.nameZh}
          </span>
          <span className="shrink-0 rounded-md border border-[var(--border-main)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
            {tr(lang, preset.isDark ? 'themeStudio.darkTag' : 'themeStudio.lightTag')}
          </span>
        </span>
        <span className="line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]">
          {isEn ? preset.taglineEn : preset.taglineZh}
        </span>
        <span className="mt-auto flex min-h-4.5 items-center gap-1 pt-1 text-[11px] font-semibold">
          {active ? (
            <span className="inline-flex items-center gap-1" style={{ color: CHART_TEXT.red }}>
              <Check className="h-3 w-3" />
              {tr(lang, 'themeStudio.active')}
            </span>
          ) : previewing ? (
            <span className="inline-flex items-center gap-1" style={{ color: CHART_TEXT.teal }}>
              <Eye className="h-3 w-3" />
              {isEn ? 'Previewing · click to apply' : '预览中 · 点击应用'}
            </span>
          ) : (
            <span className="text-[var(--text-secondary)]">
              {isEn ? preset.badgeEn : preset.badgeZh}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

export function ThemeStudioModal({
  open,
  lang,
  activeTheme,
  previewTheme,
  syncSceneWithTheme,
  onPreviewTheme,
  onSelectTheme,
  onToggleSyncScene,
  onClose,
}: ThemeStudioModalProps): React.ReactElement | null {
  const isEn = lang === 'en-US';
  const syncLabelId = useId();
  const syncDescId = useId();

  const onPreviewThemeRef = useRef(onPreviewTheme);
  useEffect(() => {
    onPreviewThemeRef.current = onPreviewTheme;
  }, [onPreviewTheme]);

  // A preview must not outlive the studio, whichever way it closes. The ref keeps an inline parent
  // callback from re-running this cleanup and cancelling the preview in the middle of a hover.
  useEffect(() => {
    if (!open) return;
    return () => onPreviewThemeRef.current(null);
  }, [open]);

  if (!open) return null;

  return (
    <ModalShell
      open={open}
      onClose={() => {
        onPreviewTheme(null);
        onClose();
      }}
      lang={lang}
      darkHeader
      title={tr(lang, 'themeStudio.title')}
      subtitle={
        isEn ? 'Hover a theme to preview it live, click to apply' : '悬停即可实时预览，点击应用'
      }
      maxWidthClass="max-w-5xl"
      bodyClassName="p-4 sm:p-5 space-y-4"
    >
      <div
        className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 ${
          syncSceneWithTheme
            ? 'border-[var(--accent-teal)] bg-[var(--accent-teal-soft)]'
            : 'border-[var(--border-main)] bg-[var(--bg-card)]'
        }`}
      >
        <div className="min-w-0">
          <div
            id={syncLabelId}
            className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--text-primary)]"
          >
            {syncSceneWithTheme ? (
              <Link2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Unlink className="h-3.5 w-3.5 shrink-0" />
            )}
            {isEn ? 'Sync 3D Range Atmosphere' : '联动 3D 靶场环境光影'}
          </div>
          <p id={syncDescId} className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
            {syncSceneWithTheme
              ? isEn
                ? 'The 3D range follows your theme. Your own range colors stay saved underneath and return the moment you turn this off.'
                : '3D 靶场跟随主题变化。你手动调好的靶场颜色会原样保留，关闭联动即刻恢复。'
              : isEn
                ? 'The 3D range is using your own colors. Turn this on to match your theme without overwriting them.'
                : '3D 靶场正在使用你的自定义颜色。开启后跟随主题变化，不会覆盖这套颜色。'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={syncSceneWithTheme}
          aria-labelledby={syncLabelId}
          aria-describedby={syncDescId}
          onClick={() => onToggleSyncScene(!syncSceneWithTheme)}
          className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)] ${
            syncSceneWithTheme ? 'bg-[var(--accent-teal)]' : 'bg-[var(--border-strong)]'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
              syncSceneWithTheme ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {UI_THEME_IDS.map((id) => getUiThemePreset(id)).map((preset) => (
          <ThemeCard
            key={preset.id}
            preset={preset}
            lang={lang}
            active={preset.id === activeTheme}
            previewing={preset.id === previewTheme}
            onPreview={(on) => onPreviewTheme(on ? preset.id : null)}
            onSelect={() => onSelectTheme(preset.id)}
          />
        ))}
      </div>
    </ModalShell>
  );
}

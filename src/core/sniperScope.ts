import type { AppLanguage } from './types';

export type ScopeInputMode = 'hold' | 'toggle' | 'toggle_cycle';

export type PrimaryScopeInputMode = 'hold' | 'toggle';

export interface ScopeModeOption<M extends ScopeInputMode = PrimaryScopeInputMode> {
  value: M;
  labelZh: string;
  labelEn: string;
  tunerLabelZh: string;
  tunerLabelEn: string;
  descZh: string;
  descEn: string;
}

/** Zoom threshold above hipfire (1.0x) considered actively scoped. */
export const SCOPE_ZOOM_EPSILON = 1.01;

/**
 * Primary 2-way scoping preferences surfaced in Sniper Sensitivity Tuner
 * and standard player controls: Hold-to-Scope vs Crisp Single-Click Open/Close.
 */
export const SCOPE_MODE_OPTIONS: ReadonlyArray<ScopeModeOption<PrimaryScopeInputMode>> = [
  {
    value: 'hold',
    labelZh: '长按开镜',
    labelEn: 'Hold RMB',
    tunerLabelZh: '长按开镜（按住右键）',
    tunerLabelEn: 'Hold RMB to Scope',
    descZh: '按住右键开镜，松开右键立即关镜归位',
    descEn: 'Hold RMB to open scope; release RMB to unscope immediately',
  },
  {
    value: 'toggle',
    labelZh: '单击开/关镜',
    labelEn: 'Click Toggle',
    tunerLabelZh: '单击开/关镜（点按切换）',
    tunerLabelEn: 'Click RMB Toggle (Open/Close)',
    descZh: '单击右键开镜，再次单击直接关镜（不强制进二段高倍镜）',
    descEn: 'Single-click RMB to open scope; click RMB again to close immediately',
  },
];

/**
 * Full 3-way option catalog including optional 2-stage zoom cycling (`1x -> 2.5x -> 5.0x -> 1x`)
 * for advanced settings screens that offer multi-stage Operator zoom cycling.
 */
export const ALL_SCOPE_MODE_OPTIONS: ReadonlyArray<ScopeModeOption<ScopeInputMode>> = [
  ...SCOPE_MODE_OPTIONS,
  {
    value: 'toggle_cycle',
    labelZh: '二段倍镜循环',
    labelEn: '2-Stage Cycle',
    tunerLabelZh: '二段倍镜循环（1× → 2.5× → 5.0×）',
    tunerLabelEn: '2-Stage Zoom Cycle (1× → 2.5× → 5.0×)',
    descZh: '冥驹右键依次循环一段镜、二段镜与关镜',
    descEn: 'Cycles primary zoom, secondary zoom (Operator 5.0×), then hipfire',
  },
];

export function isZoomScoped(currentZoom: number): boolean {
  return Number.isFinite(currentZoom) && currentZoom > SCOPE_ZOOM_EPSILON;
}

/**
 * Normalizes any `ScopeInputMode` (including `'toggle_cycle'` or persisted strings)
 * onto the primary 2-way `'hold' | 'toggle'` choice used by the Sniper Tuner toggle.
 */
export function normalizePrimaryScopeMode(
  mode: ScopeInputMode | string | undefined,
): PrimaryScopeInputMode {
  if (mode === 'toggle' || mode === 'toggle_cycle') {
    return 'toggle';
  }
  return 'hold';
}

export function getScopeModeOption(mode: ScopeInputMode): ScopeModeOption<ScopeInputMode> {
  return ALL_SCOPE_MODE_OPTIONS.find((opt) => opt.value === mode) ?? ALL_SCOPE_MODE_OPTIONS[0];
}

export function formatScopeModeLabel(
  mode: ScopeInputMode,
  lang: AppLanguage = 'zh-CN',
  variant: 'short' | 'tuner' = 'short',
): string {
  const opt = getScopeModeOption(mode);
  if (lang === 'en-US') {
    return variant === 'tuner' ? opt.tunerLabelEn : opt.labelEn;
  }
  return variant === 'tuner' ? opt.tunerLabelZh : opt.labelZh;
}

/**
 * Computes the next zoom level when the ADS / Scope button (RMB) is pressed.
 *
 * - `'hold'`: enters `adsZoom` immediately while held.
 * - `'toggle'`: crisp 1-click open (`adsZoom`) / 1-click close (`1`), never trapping
 *   multi-zoom snipers like Operator in `5.0x` when the player wants to unscope.
 * - `'toggle_cycle'`: cycles `1 -> adsZoom -> secondaryZoom (if > adsZoom) -> 1`.
 */
export function resolveScopePressZoom(
  currentZoom: number,
  mode: ScopeInputMode,
  adsZoom: number,
  secondaryZoom?: number,
): number {
  if (!Number.isFinite(adsZoom) || adsZoom <= SCOPE_ZOOM_EPSILON) {
    return 1;
  }

  const safeCurrent = Number.isFinite(currentZoom) && currentZoom >= 1 ? currentZoom : 1;

  if (mode === 'hold') {
    return adsZoom;
  }

  if (mode === 'toggle') {
    return safeCurrent <= SCOPE_ZOOM_EPSILON ? adsZoom : 1;
  }

  // mode === 'toggle_cycle'
  if (safeCurrent <= SCOPE_ZOOM_EPSILON) {
    return adsZoom;
  }
  if (
    typeof secondaryZoom === 'number' &&
    Number.isFinite(secondaryZoom) &&
    secondaryZoom > adsZoom + 0.01 &&
    safeCurrent < secondaryZoom - 0.05
  ) {
    return secondaryZoom;
  }
  return 1;
}

/**
 * Computes the next zoom level when the ADS / Scope button (RMB) is released.
 *
 * - `'hold'`: immediately unscopes to `1`.
 * - `'toggle'` / `'toggle_cycle'`: preserves `currentZoom`.
 */
export function resolveScopeReleaseZoom(currentZoom: number, mode: ScopeInputMode): number {
  const safeCurrent = Number.isFinite(currentZoom) && currentZoom >= 1 ? currentZoom : 1;
  if (mode === 'hold') {
    return 1;
  }
  return safeCurrent;
}

/**
 * Computes post-shot / post-chamber scope zoom state cleanly across bolt-action snipers and rifles.
 *
 * - Unscoped shots (`currentZoom <= 1.01`) always remain at `1`.
 * - Bolt-action snipers (`isBoltSniper = true`) unscope to `1` if `autoRescope` is disabled;
 *   otherwise in `'hold'` mode they stay scoped only while `rmbHeld` remains true, and in
 *   `'toggle'` / `'toggle_cycle'` modes they preserve `currentZoom` so a single RMB click closes scope.
 * - Non-bolt weapons (`isBoltSniper = false`) never bolt-unscope; `'hold'` follows `rmbHeld`.
 */
export function resolvePostShotScopeZoom(
  currentZoom: number,
  mode: ScopeInputMode,
  isBoltSniper: boolean,
  rmbHeld: boolean,
  autoRescope = true,
): number {
  const safeCurrent = Number.isFinite(currentZoom) && currentZoom >= 1 ? currentZoom : 1;
  if (safeCurrent <= SCOPE_ZOOM_EPSILON) {
    return 1;
  }
  if (isBoltSniper && !autoRescope) {
    return 1;
  }
  if (mode === 'hold') {
    return rmbHeld ? safeCurrent : 1;
  }
  return safeCurrent;
}

/** Integrator aliases for AimEngine ADS press/release wiring. */
export const resolveAdsPressZoom = resolveScopePressZoom;
export const resolveAdsReleaseZoom = resolveScopeReleaseZoom;

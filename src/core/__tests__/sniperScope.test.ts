import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TunerModal } from '../../components/modals/TunerModal';
import { DEFAULT_SETTINGS, WEAPON_SPECS } from '../defaults';
import { BUILTIN_SCENARIOS } from '../scenarios';
import {
  ALL_SCOPE_MODE_OPTIONS,
  formatScopeModeLabel,
  getScopeModeOption,
  isZoomScoped,
  normalizePrimaryScopeMode,
  resolveAdsPressZoom,
  resolveAdsReleaseZoom,
  resolvePostShotScopeZoom,
  resolveScopePressZoom,
  resolveScopeReleaseZoom,
  SCOPE_MODE_OPTIONS,
} from '../sniperScope';
import { createTunerSession } from '../tuner';

const CJK_REGEX = /[\u4e00-\u9fff]/;

describe('sniperScope pure state transitions', () => {
  const operator = WEAPON_SPECS.operator; // adsZoom: 2.5, secondaryZoom: 5.0
  const marshal = WEAPON_SPECS.marshal; // adsZoom: 3.5, secondaryZoom: undefined
  const vandal = WEAPON_SPECS.vandal; // adsZoom: 1.25, isSniper: false
  const sheriff = WEAPON_SPECS.sheriff; // adsZoom: 1.0, isSniper: false

  describe('Operator (adsZoom: 2.5, secondaryZoom: 5.0)', () => {
    it('supports hold-to-scope: press opens 2.5x, release closes immediately to 1.0x', () => {
      let zoom = 1;
      zoom = resolveScopePressZoom(zoom, 'hold', operator.adsZoom, operator.secondaryZoom);
      expect(zoom).toBe(2.5);
      expect(isZoomScoped(zoom)).toBe(true);

      // Releasing RMB immediately exits scope
      zoom = resolveScopeReleaseZoom(zoom, 'hold');
      expect(zoom).toBe(1);
      expect(isZoomScoped(zoom)).toBe(false);
    });

    it('supports single-click toggle: 1st click -> 2.5x, release -> stays 2.5x, 2nd click -> 1.0x immediately (never traps in 5.0x)', () => {
      let zoom = 1;

      // 1st click opens primary 2.5x scope
      zoom = resolveScopePressZoom(zoom, 'toggle', operator.adsZoom, operator.secondaryZoom);
      expect(zoom).toBe(2.5);

      // Releasing RMB keeps 2.5x scope open
      zoom = resolveScopeReleaseZoom(zoom, 'toggle');
      expect(zoom).toBe(2.5);

      // 2nd click closes scope directly back to 1.0x instead of entering 5.0x
      zoom = resolveScopePressZoom(zoom, 'toggle', operator.adsZoom, operator.secondaryZoom);
      expect(zoom).toBe(1);

      // Releasing RMB at hipfire stays at 1.0x
      zoom = resolveScopeReleaseZoom(zoom, 'toggle');
      expect(zoom).toBe(1);

      // 3rd click cleanly re-opens 2.5x
      zoom = resolveScopePressZoom(zoom, 'toggle', operator.adsZoom, operator.secondaryZoom);
      expect(zoom).toBe(2.5);

      // Even if zoom was previously at 5.0x (e.g. switched from toggle_cycle), toggle click closes to 1.0x
      expect(resolveScopePressZoom(5.0, 'toggle', operator.adsZoom, operator.secondaryZoom)).toBe(
        1,
      );
    });

    it('supports optional toggle_cycle: cycles 1.0x -> 2.5x -> 5.0x -> 1.0x', () => {
      let zoom = 1;

      // 1st press -> 2.5x
      zoom = resolveScopePressZoom(zoom, 'toggle_cycle', operator.adsZoom, operator.secondaryZoom);
      expect(zoom).toBe(2.5);
      zoom = resolveScopeReleaseZoom(zoom, 'toggle_cycle');
      expect(zoom).toBe(2.5);

      // 2nd press -> 5.0x
      zoom = resolveScopePressZoom(zoom, 'toggle_cycle', operator.adsZoom, operator.secondaryZoom);
      expect(zoom).toBe(5.0);
      zoom = resolveScopeReleaseZoom(zoom, 'toggle_cycle');
      expect(zoom).toBe(5.0);

      // 3rd press -> 1.0x
      zoom = resolveScopePressZoom(zoom, 'toggle_cycle', operator.adsZoom, operator.secondaryZoom);
      expect(zoom).toBe(1);
      zoom = resolveScopeReleaseZoom(zoom, 'toggle_cycle');
      expect(zoom).toBe(1);
    });
  });

  describe('Marshal (adsZoom: 3.5, no secondaryZoom)', () => {
    it('handles hold, toggle, and toggle_cycle cleanly at 3.5x', () => {
      // Hold
      const held = resolveScopePressZoom(1, 'hold', marshal.adsZoom, marshal.secondaryZoom);
      expect(held).toBe(3.5);
      expect(resolveScopeReleaseZoom(held, 'hold')).toBe(1);

      // Toggle (1-click open, 1-click close)
      let toggleZoom = resolveScopePressZoom(1, 'toggle', marshal.adsZoom, marshal.secondaryZoom);
      expect(toggleZoom).toBe(3.5);
      toggleZoom = resolveScopeReleaseZoom(toggleZoom, 'toggle');
      expect(toggleZoom).toBe(3.5);
      toggleZoom = resolveScopePressZoom(
        toggleZoom,
        'toggle',
        marshal.adsZoom,
        marshal.secondaryZoom,
      );
      expect(toggleZoom).toBe(1);

      // toggle_cycle without secondaryZoom wraps directly 1.0 -> 3.5 -> 1.0
      let cycleZoom = resolveScopePressZoom(
        1,
        'toggle_cycle',
        marshal.adsZoom,
        marshal.secondaryZoom,
      );
      expect(cycleZoom).toBe(3.5);
      cycleZoom = resolveScopePressZoom(
        cycleZoom,
        'toggle_cycle',
        marshal.adsZoom,
        marshal.secondaryZoom,
      );
      expect(cycleZoom).toBe(1);
    });
  });

  describe('Edge cases, post-shot chamber transitions & integrator aliases', () => {
    it('keeps non-ADS weapons (Sheriff 1.0x) and malformed inputs unscoped at 1.0x', () => {
      expect(resolveScopePressZoom(1, 'hold', sheriff.adsZoom)).toBe(1);
      expect(resolveScopePressZoom(1, 'toggle', sheriff.adsZoom)).toBe(1);
      expect(resolveScopePressZoom(1, 'toggle_cycle', sheriff.adsZoom)).toBe(1);
      expect(resolveScopePressZoom(Number.NaN, 'toggle', operator.adsZoom, 5.0)).toBe(2.5);
      expect(resolveScopePressZoom(2.5, 'toggle_cycle', 2.5, 2.5)).toBe(1);
      expect(resolveScopeReleaseZoom(Number.NaN, 'toggle')).toBe(1);
    });

    it('resolves post-shot chamber zoom accurately across bolt snipers and rifles', () => {
      // Hipfire / no-scope shots stay at 1.0x
      expect(resolvePostShotScopeZoom(1, 'hold', true, true)).toBe(1);
      expect(resolvePostShotScopeZoom(1, 'toggle', true, false)).toBe(1);

      // Hold mode on bolt sniper respects live RMB hold state
      expect(resolvePostShotScopeZoom(2.5, 'hold', true, true)).toBe(2.5);
      expect(resolvePostShotScopeZoom(2.5, 'hold', true, false)).toBe(1);

      // Toggle mode preserves zoom by default so 2nd RMB click closes scope predictably
      expect(resolvePostShotScopeZoom(2.5, 'toggle', true, false)).toBe(2.5);
      expect(resolvePostShotScopeZoom(5.0, 'toggle_cycle', true, false)).toBe(5.0);

      // When autoRescope is disabled, bolt snipers unscope to 1.0x while rifles keep ADS
      expect(resolvePostShotScopeZoom(2.5, 'toggle', true, false, false)).toBe(1);
      expect(resolvePostShotScopeZoom(vandal.adsZoom, 'toggle', false, false, false)).toBe(1.25);
    });

    it('exposes resolveAdsPressZoom / resolveAdsReleaseZoom aliases and complete bilingual metadata', () => {
      expect(resolveAdsPressZoom).toBe(resolveScopePressZoom);
      expect(resolveAdsReleaseZoom).toBe(resolveScopeReleaseZoom);

      expect(SCOPE_MODE_OPTIONS.map((o) => o.value)).toEqual(['hold', 'toggle']);
      expect(ALL_SCOPE_MODE_OPTIONS.map((o) => o.value)).toEqual([
        'hold',
        'toggle',
        'toggle_cycle',
      ]);

      for (const opt of ALL_SCOPE_MODE_OPTIONS) {
        expect(opt.labelZh.length).toBeGreaterThan(0);
        expect(opt.tunerLabelZh.length).toBeGreaterThan(0);
        expect(opt.descZh.length).toBeGreaterThan(0);
        expect(opt.labelEn.length).toBeGreaterThan(0);
        expect(opt.tunerLabelEn.length).toBeGreaterThan(0);
        expect(opt.descEn.length).toBeGreaterThan(0);
        expect(CJK_REGEX.test(opt.labelEn)).toBe(false);
        expect(CJK_REGEX.test(opt.tunerLabelEn)).toBe(false);
        expect(CJK_REGEX.test(opt.descEn)).toBe(false);
      }

      expect(normalizePrimaryScopeMode('hold')).toBe('hold');
      expect(normalizePrimaryScopeMode('toggle')).toBe('toggle');
      expect(normalizePrimaryScopeMode('toggle_cycle')).toBe('toggle');
      expect(normalizePrimaryScopeMode(undefined)).toBe('hold');

      expect(getScopeModeOption('toggle').value).toBe('toggle');
      expect(formatScopeModeLabel('hold', 'zh-CN', 'tuner')).toBe('长按开镜（按住右键）');
      expect(formatScopeModeLabel('toggle', 'zh-CN', 'tuner')).toBe('单击开/关镜（点按切换）');
      expect(formatScopeModeLabel('hold', 'en-US', 'tuner')).toBe('Hold RMB to Scope');
      expect(formatScopeModeLabel('toggle', 'en-US', 'tuner')).toBe(
        'Click RMB Toggle (Open/Close)',
      );
    });
  });
});

describe('TunerModal inline Sniper Scope Mode selector', () => {
  const noop = () => {};

  it('renders the 2-way Sniper Scope Mode toggle in both Setup and Trial views (zh-CN & en-US)', () => {
    const zhSettings = {
      ...DEFAULT_SETTINGS,
      display: { ...DEFAULT_SETTINGS.display, language: 'zh-CN' as const },
      controls: { ...DEFAULT_SETTINGS.controls, adsMode: 'toggle' as const },
    };

    const setupHtmlZh = renderToStaticMarkup(
      React.createElement(TunerModal, {
        open: true,
        session: null,
        settings: zhSettings,
        scenarios: BUILTIN_SCENARIOS,
        initialSetupMode: 'sniper',
        onClose: noop,
        onStartSession: noop,
        onLaunchTrial: noop,
        onSubmitChoice: noop,
        onApplyRecommendation: noop,
        onResetSession: noop,
      }),
    );

    expect(setupHtmlZh).toContain('长按开镜（按住右键）');
    expect(setupHtmlZh).toContain('单击开/关镜（点按切换）');

    const sniperSession = createTunerSession({
      mode: 'sniper',
      baseSens: 1.0,
      totalRounds: 7,
      trialDurationSec: 18,
      rng: () => 0.25,
    });

    const enSettings = {
      ...DEFAULT_SETTINGS,
      display: { ...DEFAULT_SETTINGS.display, language: 'en-US' as const },
      controls: { ...DEFAULT_SETTINGS.controls, adsMode: 'hold' as const },
    };

    const trialHtmlEn = renderToStaticMarkup(
      React.createElement(TunerModal, {
        open: true,
        session: sniperSession,
        settings: enSettings,
        scenarios: BUILTIN_SCENARIOS,
        onClose: noop,
        onStartSession: noop,
        onLaunchTrial: noop,
        onSubmitChoice: noop,
        onApplyRecommendation: noop,
        onResetSession: noop,
      }),
    );

    expect(trialHtmlEn).toContain('Hold RMB to Scope');
    expect(trialHtmlEn).toContain('Click RMB Toggle (Open/Close)');
    // Strip shared ModalShell close button aria-label before asserting zero CJK inside TunerModal body
    expect(CJK_REGEX.test(trialHtmlEn.replace('aria-label="关闭弹窗"', ''))).toBe(false);

    const setupHtmlEn = renderToStaticMarkup(
      React.createElement(TunerModal, {
        open: true,
        session: null,
        settings: enSettings,
        scenarios: BUILTIN_SCENARIOS,
        initialSetupMode: 'sniper',
        onClose: noop,
        onStartSession: noop,
        onLaunchTrial: noop,
        onSubmitChoice: noop,
        onApplyRecommendation: noop,
        onResetSession: noop,
      }),
    );
    expect(setupHtmlEn).toContain('Hold RMB to Scope');
    expect(setupHtmlEn).toContain('Click RMB Toggle (Open/Close)');
    expect(CJK_REGEX.test(setupHtmlEn.replace('aria-label="关闭弹窗"', ''))).toBe(false);

    // Basic mode setup does not render sniper scope selector
    const basicSetupHtml = renderToStaticMarkup(
      React.createElement(TunerModal, {
        open: true,
        session: null,
        settings: enSettings,
        scenarios: BUILTIN_SCENARIOS,
        initialSetupMode: 'basic',
        onClose: noop,
        onStartSession: noop,
        onLaunchTrial: noop,
        onSubmitChoice: noop,
        onApplyRecommendation: noop,
        onResetSession: noop,
      }),
    );
    expect(basicSetupHtml).not.toContain('Hold RMB to Scope');
  });
});

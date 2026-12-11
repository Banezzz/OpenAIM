import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { localizePlaylist, localizeScenario } from '../../../core/catalogI18n';
import { V6_PRO_VALORANT_CROSSHAIRS as CORE_CROSSHAIRS } from '../../../core/crosshair';
import { COMPREHENSIVE_SCENARIO_IDS, DEFAULT_SETTINGS } from '../../../core/defaults';
import { BUILTIN_PLAYLISTS } from '../../../core/playlists';
import { PREAIM_ROUTE_CATALOG } from '../../../core/preaimCatalog';
import { BUILTIN_SCENARIOS } from '../../../core/scenarios';
import { resolveEffectiveScene, UI_THEME_IDS } from '../../../core/themes';
import type {
  AppLanguage,
  AppSettings,
  RunTelemetry,
  ScoringMode,
  SensitivityDiagnosis,
} from '../../../core/types';
import { CommandPaletteModal } from '../CommandPaletteModal';
import {
  buildPaletteEntries,
  queryPalette,
  type PaletteCategory,
  type PaletteIndexInput,
  type PaletteSection,
} from '../commandPaletteIndex';
import { ComprehensiveResultModal } from '../ComprehensiveResultModal';
import { MetricsInfoModal } from '../MetricsInfoModal';
import { ScenarioEditorModal } from '../ScenarioEditorModal';
import { applySceneEdit } from '../settings/sceneThemeLink';
import { V6_PRO_VALORANT_CROSSHAIRS as TAB_CROSSHAIRS } from '../settings/SceneCrosshairTabs';
import { SettingsModal, type SettingsTabId } from '../settings/SettingsModal';
import { ThemeStudioModal } from '../ThemeStudioModal';
import { TrendModal } from '../TrendModal';

const CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/;
const noop = (): void => {};

/** Surrounding text of the first CJK character, so a failure names the missing translation. */
function firstCjk(html: string): string | null {
  const at = html.search(CJK);
  return at < 0 ? null : html.slice(Math.max(0, at - 60), at + 40);
}

const CHINESE_HEADLINE = '偏快 · 过冲较多';

function makeRun(
  id: string,
  scenarioId: string,
  verdict: SensitivityDiagnosis['verdict'],
  over: Partial<RunTelemetry> = {},
): RunTelemetry {
  const scoringMode: ScoringMode =
    BUILTIN_SCENARIOS.find((s) => s.id === scenarioId)?.scoringMode ?? 'clicking';
  const suggestedMultiplier = verdict === 'too_fast' ? 0.9 : verdict === 'too_slow' ? 1.1 : 1;
  return {
    id,
    timestamp: 1_700_000_000_000,
    scenarioId,
    scenarioName: BUILTIN_SCENARIOS.find((s) => s.id === scenarioId)?.name ?? scenarioId,
    scoringMode,
    gameId: 'valorant',
    sensitivity: 0.32,
    dpi: 800,
    edpi: 256,
    cm360: 51,
    durationSec: 30,
    score: 900,
    hits: 30,
    shots: 40,
    kills: 30,
    headshots: 0,
    accuracyPct: 75,
    headshotPct: 0,
    avgReactionMs: 410,
    avgTtkMs: 420,
    bestReactionMs: 220,
    trackingPct: 48,
    onTargetSec: 14,
    overshootRate: 0.55,
    undershootRate: 0.2,
    pathEfficiency: 0.8,
    counterStrafeRate: 0.6,
    avgPreaimErrorDeg: 0,
    flashesDodged: 0,
    flashesTotal: 0,
    maxStreak: 5,
    missOffsets: [],
    velocitySamples: [],
    diagnosis: {
      verdict,
      headline: CHINESE_HEADLINE,
      detail: CHINESE_HEADLINE,
      suggestedMultiplier,
      suggestedSens: 0.32 * suggestedMultiplier,
      confidence: 0.8,
    },
    ...over,
  };
}

function settingsFor(lang: AppLanguage): AppSettings {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.display.language = lang;
  return settings;
}

function paletteInput(lang: AppLanguage, over: Partial<PaletteIndexInput> = {}): PaletteIndexInput {
  return {
    lang,
    // The app passes copies that are already localized to the UI language.
    scenarios: BUILTIN_SCENARIOS.map((s) => localizeScenario(s, lang)),
    playlists: BUILTIN_PLAYLISTS.map((p) => localizePlaylist(p, lang)),
    history: [],
    activeScenarioId: 'four-target',
    activePreaimRouteId: 'ascent-a-main',
    activeTheme: 'protocol_v',
    immersionMode: false,
    ...over,
  };
}

function search(
  lang: AppLanguage,
  query: string,
  category: PaletteCategory = 'all',
): PaletteSection[] {
  return queryPalette(buildPaletteEntries(paletteInput(lang)), query, category);
}

function matchedCallouts(sections: PaletteSection[]): string[] {
  return sections
    .flatMap((s) => s.hits)
    .flatMap((h) => h.matchedAngles.map((a) => `${h.entry.id}:${a.calloutEn}`));
}

describe('command palette search', () => {
  it('finds every Pre-Aim callout by its Chinese and its English name', () => {
    const entries = buildPaletteEntries(paletteInput('en-US'));
    let checked = 0;
    for (const route of PREAIM_ROUTE_CATALOG) {
      for (const angle of route.angles) {
        for (const callout of [angle.calloutZh, angle.calloutEn]) {
          const hit = queryPalette(entries, callout, 'maps')[0]?.hits.find(
            (h) => h.entry.id === `route-${route.id}`,
          );
          expect(hit?.matchedAngles.map((a) => a.id), `${route.id}: ${callout}`).toContain(angle.id);
        }
        checked += 1;
      }
    }
    expect(checked).toBe(502);
  });

  it.each(['Pizza', 'A Hell', 'Market', 'B Pillars', '披萨房', '树屋'])(
    'highlights matching callouts for %s in both languages',
    (query) => {
      const zh = matchedCallouts(search('zh-CN', query, 'maps'));
      expect(zh.length).toBeGreaterThan(0);
      expect(matchedCallouts(search('en-US', query, 'maps'))).toEqual(zh);
    },
  );

  it('combines a map name with a callout and ignores spacing in Chinese', () => {
    expect(matchedCallouts(search('en-US', 'ascent pizza', 'maps'))).toEqual([
      'route-ascent-mid-defense:Mid Pizza',
    ]);
    expect(matchedCallouts(search('zh-CN', 'A树屋', 'maps'))).toEqual(
      matchedCallouts(search('zh-CN', 'A 树屋', 'maps')),
    );
  });

  it('searches both languages even though the app passes English-only copies', () => {
    expect(search('en-US', '四目标')[0].hits[0].entry.title).toBe('Four Targets');
    expect(search('zh-CN', 'four targets')[0].hits[0].entry.id).toBe('drill-four-target');
    expect(search('en-US', '粉樱')[0].hits[0].entry.id).toBe('theme-cute');
  });

  it('puts the best match first and never matches stray letters or punctuation', () => {
    expect(search('en-US', 'oled')[0].hits[0].entry.id).toBe('theme-oled_abyss');
    expect(search('en-US', 'settings')[0].hits[0].entry.id).toBe('tool-settings');
    expect(search('zh-CN', '处方')[0].hits[0].entry.id).toBe('smart-weakness-rx');
    // The route that holds the angle beats the one that only mentions it in its name.
    expect(search('en-US', 'Pizza')[0].hits[0].entry.id).toBe('route-ascent-mid-defense');
    expect(search('en-US', 'B Pillars')[0].hits[0].entry.id).toBe('route-lotus-b-attack');
    expect(search('en-US', 'A Main Entry')[0].hits[0].entry.id).toBe('route-ascent-a-main');
    expect(search('en-US', 'zzzz')).toEqual([]);
    expect(search('en-US', '???')).toEqual([]);
  });

  it('offers the smart prescription first and lists complete categories', () => {
    expect(search('zh-CN', '')[0].hits[0].entry.id).toBe('smart-weakness-rx');
    expect(search('zh-CN', '', 'drills')[0].hits).toHaveLength(BUILTIN_SCENARIOS.length);
    expect(search('zh-CN', '', 'maps')[0].hits).toHaveLength(PREAIM_ROUTE_CATALOG.length);
    const ids = buildPaletteEntries(paletteInput('zh-CN')).map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps visible English copy free of CJK for every entry', () => {
    const history = [makeRun('r1', 'four-target', 'too_fast')];
    for (const immersionMode of [false, true]) {
      for (const entry of buildPaletteEntries(paletteInput('en-US', { history, immersionMode }))) {
        const shown = [entry.title, entry.subtitle, entry.badge ?? ''].join(' ');
        expect(firstCjk(shown), entry.id).toBeNull();
      }
    }
  });
});

describe('scene theme link', () => {
  const synced = settingsFor('en-US');

  it('unlinks the theme when a themed color changes, so the saved scene is what renders', () => {
    const next = applySceneEdit(synced, { ...synced.scene, floorColor: '#123456' });
    expect(next.display.syncSceneWithTheme).toBe(false);
    const { uiTheme, syncSceneWithTheme } = next.display;
    expect(resolveEffectiveScene(next.scene, uiTheme, syncSceneWithTheme).floorColor).toBe('#123456');
  });

  it('keeps the link for user-owned fields and hex case normalization', () => {
    const toggled = applySceneEdit(synced, { ...synced.scene, showGrid: !synced.scene.showGrid });
    expect(toggled.display.syncSceneWithTheme).toBe(true);
    const lower = applySceneEdit(synced, {
      ...synced.scene,
      wallColor: synced.scene.wallColor.toLowerCase(),
    });
    expect(lower.display.syncSceneWithTheme).toBe(true);
  });
});

describe('en-US modal copy', () => {
  const settings = settingsFor('en-US');
  const scenarioIds = [...COMPREHENSIVE_SCENARIO_IDS];
  const verdictRuns = (verdict: SensitivityDiagnosis['verdict']): RunTelemetry[] =>
    scenarioIds.map((id, i) => makeRun(`${verdict}-${i}`, id, verdict));
  const trendHistory = [1, 2, 3].map((i) =>
    makeRun(`t${i}`, 'bot-tracking', 'optimal', {
      timestamp: 1_700_000_000_000 + i * 1000,
      sensitivity: 0.3 + i * 0.02,
      score: 800 + i * 40,
    }),
  );
  const rawScenario = (id: string) => BUILTIN_SCENARIOS.find((s) => s.id === id)!;

  const paletteElement = (lang: AppLanguage): React.ReactElement =>
    React.createElement(CommandPaletteModal, {
      open: true,
      ...paletteInput(lang, { history: verdictRuns('too_fast') }),
      scenarios: BUILTIN_SCENARIOS,
      playlists: BUILTIN_PLAYLISTS,
      history: verdictRuns('too_fast'),
      onClose: noop,
      onLaunchScenario: noop,
      onLaunchPreaimRoute: noop,
      onStartPlaylist: noop,
      onSelectTheme: noop,
      onApplyProCrosshair: noop,
      onRunToolAction: noop,
    });

  const studioElement = (lang: AppLanguage, sync: boolean): React.ReactElement =>
    React.createElement(ThemeStudioModal, {
      open: true,
      lang,
      activeTheme: 'protocol_v',
      previewTheme: 'cute',
      syncSceneWithTheme: sync,
      onPreviewTheme: noop,
      onSelectTheme: noop,
      onToggleSyncScene: noop,
      onClose: noop,
    });

  const trendElement = (scenarioId: string, history: RunTelemetry[]): React.ReactElement =>
    React.createElement(TrendModal, {
      open: true,
      lang: 'en-US',
      scenario: rawScenario(scenarioId),
      history,
      onClose: noop,
      onInspectRun: noop,
      onPlayScenario: noop,
    });

  const reportElement = (runs: RunTelemetry[]): React.ReactElement =>
    React.createElement(ComprehensiveResultModal, {
      open: true,
      runs,
      settings,
      onClose: noop,
      onRestart: noop,
      onApplySuggestedSens: noop,
      onOpenTuner: noop,
    });

  const editorElement = (scenarioId: string | null): React.ReactElement =>
    React.createElement(ScenarioEditorModal, {
      open: true,
      lang: 'en-US',
      initialScenario: scenarioId ? rawScenario(scenarioId) : null,
      sceneSettings: settings.scene,
      onClose: noop,
      onSave: noop,
    });

  const settingsElement = (
    tab: SettingsTabId,
    over: (draft: AppSettings) => void = noop,
  ): React.ReactElement => {
    const draft = structuredClone(settings);
    over(draft);
    return React.createElement(SettingsModal, {
      open: true,
      settings: draft,
      initialTab: tab,
      onClose: noop,
      onSave: noop,
      onResetAllData: noop,
      onOpenConverter: noop,
      onTestSound: noop,
    });
  };

  const surfaces: Array<[string, React.ReactElement]> = [
    ['CommandPaletteModal', paletteElement('en-US')],
    ['ThemeStudioModal synced', studioElement('en-US', true)],
    ['ThemeStudioModal unlinked', studioElement('en-US', false)],
    ['TrendModal tracking', trendElement('bot-tracking', trendHistory)],
    ['TrendModal clicking', trendElement('four-target', [makeRun('c', 'four-target', 'optimal')])],
    ['TrendModal empty', trendElement('four-target', [])],
    ['MetricsInfoModal', React.createElement(MetricsInfoModal, { open: true, lang: 'en-US', onClose: noop })],
    ['Comprehensive too_fast', reportElement(verdictRuns('too_fast'))],
    ['Comprehensive too_slow', reportElement(verdictRuns('too_slow'))],
    ['Comprehensive optimal', reportElement(verdictRuns('optimal'))],
    ['Comprehensive empty', reportElement([])],
    ['ScenarioEditorModal new', editorElement(null)],
    ['ScenarioEditorModal clone', editorElement('bot-tracking')],
    ...(['game', 'controls', 'training', 'scene', 'crosshair', 'display', 'audio'] as const).map(
      (tab): [string, React.ReactElement] => [`SettingsModal ${tab}`, settingsElement(tab)],
    ),
    [
      'SettingsModal game custom XY',
      settingsElement('game', (d) => {
        d.game.activeGame = 'custom';
        d.game.separateXY = true;
      }),
    ],
    [
      'SettingsModal controls unbound and duplicate',
      settingsElement('controls', (d) => {
        d.controls.keybinds.inspect = '';
        d.controls.keybinds.reload = 'ShiftLeft';
        d.controls.keybinds.walk = 'ShiftLeft';
      }),
    ],
    [
      'SettingsModal scene unlinked',
      settingsElement('scene', (d) => {
        d.display.syncSceneWithTheme = false;
      }),
    ],
  ];

  it.each(surfaces)('%s renders zero CJK', (_name, element) => {
    const html = renderToStaticMarkup(element);
    expect(html.length).toBeGreaterThan(500);
    expect(firstCjk(html)).toBeNull();
  });

  it('keeps the Chinese UI in Chinese', () => {
    expect(renderToStaticMarkup(paletteElement('zh-CN'))).toContain('智能弱点处方 · 5 分钟定制');
    expect(renderToStaticMarkup(studioElement('zh-CN', true))).toContain('联动 3D 靶场环境光影');
    const metrics = renderToStaticMarkup(
      React.createElement(MetricsInfoModal, { open: true, onClose: noop }),
    );
    expect(metrics).toContain('指标原理与快捷键速查');
    expect(metrics).not.toContain('{&#x27;');
  });

  it('offers all 8 themes in the studio and in display settings', () => {
    const studio = renderToStaticMarkup(studioElement('en-US', true));
    for (const id of UI_THEME_IDS) expect(studio).toContain(`data-theme-card="${id}"`);
    const display = renderToStaticMarkup(settingsElement('display'));
    for (const name of ['Protocol V', 'OLED Abyss', 'Classic Ivory']) expect(display).toContain(name);
    expect(display).toContain('Match range colors to theme');
  });
});

describe('crosshair presets', () => {
  it('share one list between core and the settings tab', () => {
    expect(TAB_CROSSHAIRS).toBe(CORE_CROSSHAIRS);
  });
});

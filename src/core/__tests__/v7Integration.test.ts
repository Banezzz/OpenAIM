// @ts-expect-error The project has no `@types/node`; Vitest runs in Node.
import { execFileSync } from 'node:child_process';
// @ts-expect-error See above.
import * as fs from 'node:fs';
// @ts-expect-error See above.
import { tmpdir } from 'node:os';
// @ts-expect-error See above.
import { createContext, runInContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { ChunkErrorBoundary } from '../../components/common/ChunkErrorBoundary';
import { ScenarioPreviewCanvas } from '../../components/common/ScenarioPreviewCanvas';
import { CommandPaletteModal } from '../../components/modals/CommandPaletteModal';
import { buildPaletteEntries, queryPalette } from '../../components/modals/commandPaletteIndex';
import { ComprehensiveResultModal } from '../../components/modals/ComprehensiveResultModal';
import { ConverterModal } from '../../components/modals/ConverterModal';
import { FlashModal } from '../../components/modals/FlashModal';
import { HistoryModal } from '../../components/modals/HistoryModal';
import { LibraryModal } from '../../components/modals/LibraryModal';
import { MetricsInfoModal } from '../../components/modals/MetricsInfoModal';
import { OnboardingModal } from '../../components/modals/OnboardingModal';
import { PlaylistResultModal } from '../../components/modals/PlaylistResultModal';
import { PlaylistsModal, parseImportedPlaylists } from '../../components/modals/PlaylistsModal';
import { RankCardModal } from '../../components/modals/RankCardModal';
import { RunResultModal } from '../../components/modals/RunResultModal';
import { ScenarioEditorModal } from '../../components/modals/ScenarioEditorModal';
import { withAutoComplementaryHit } from '../../components/modals/settings/SceneCrosshairTabs';
import { applySceneEdit } from '../../components/modals/settings/sceneThemeLink';
import { SettingsModal, type SettingsTabId } from '../../components/modals/settings/SettingsModal';
import { ThemeStudioModal } from '../../components/modals/ThemeStudioModal';
import { TrendModal } from '../../components/modals/TrendModal';
import { TunerModal } from '../../components/modals/TunerModal';
import { LeftSidebar, RightSidebar, TopBar, ViewportHud } from '../../components/shell';
import {
  BUILTIN_PLAYLISTS,
  BUILTIN_SCENARIOS,
  COMPREHENSIVE_SCENARIO_IDS,
  DEFAULT_SETTINGS,
  IDLE_COMPREHENSIVE_STATE,
  PREAIM_ROUTE_CATALOG,
  UI_THEME_IDS,
  UI_THEME_PRESETS,
  canTriggerCommandPalette,
  canTriggerImmersionToggle,
  createHudStore,
  createPlaylistRun,
  isUiThemeId,
  loadCustomPreaimOverlays,
  loadCustomPlaylists,
  loadCustomScenarios,
  loadSettings,
  localizePlaylist,
  localizeScenario,
  resolveEffectiveLoadedPreaimRoute,
  resolveEffectiveScene,
  sanitizeSharedScenario,
  saveCustomPlaylists,
  saveCustomPreaimOverlays,
  saveCustomScenarios,
  saveSettings,
  validateAndParseFullBackup,
  type ActiveModal,
  type AppSettings,
  type CustomPreaimAngleInput,
  type LiveHudSnapshot,
  type RunTelemetry,
  type ScenarioConfig,
  type SceneSettings,
  type SensitivityDiagnosis,
  type ShellShortcutContext,
  type TunerSessionState,
} from '../appCore';
import { formatKeyCode } from '../keyLabels';
import { PREAIM_ROUTES } from '../preaimMaps';
import { getPreaimRandomSlotCount } from '../preaimRouteStore';

const CJK = /[　-〿㐀-䶿一-鿿豈-﫿＀-￯]/;
const noop = (): void => {};
const SRC_ROOT = new URL('../../', import.meta.url);

function readSource(path: string): string {
  return fs.readFileSync(new URL(path, SRC_ROOT), 'utf8') as string;
}

/** Text around the first CJK character, so that a failure names the missing translation. */
function firstCjk(text: string): string | null {
  const at = text.search(CJK);
  return at < 0 ? null : text.slice(Math.max(0, at - 60), at + 40);
}

/** Paths of every `.tsx` file under `dir`, relative to `src/`. */
function listTsx(dir: string): string[] {
  return (fs.readdirSync(new URL(`${dir}/`, SRC_ROOT), { recursive: true }) as string[])
    .filter((path) => path.endsWith('.tsx'))
    .map((path) => `${dir}/${path}`);
}

/** Elements with white text on an inline theme accent, which is unreadable on the bright accents. */
function whiteOnInlineAccent(path: string, source: string): string[] {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const attribute = (name: string): string =>
        node.attributes.properties
          .find((p) => ts.isJsxAttribute(p) && p.name.getText() === name)
          ?.getText() ?? '';
      const style = attribute('style');
      if (
        /(?<![\w:-])text-white(?![\w/-])/.test(attribute('className')) &&
        /var\(--accent-(?:red|teal)\)/.test(style) &&
        !style.includes('--on-accent')
      ) {
        found.push(`${path}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function makeSettings(edit: (draft: AppSettings) => void = noop): AppSettings {
  const draft = structuredClone(DEFAULT_SETTINGS);
  draft.display.language = 'en-US';
  edit(draft);
  return draft;
}

let storage: Map<string, string>;

beforeEach(() => {
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('v7 themes', () => {
  /** Token declarations of every block whose selector list names exactly `[data-theme="..."]`. */
  function parseThemeBlocks(): Map<string, Map<string, string>> {
    const css = readSource('index.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const blocks = new Map<string, Map<string, string>>();
    for (const [, selectors, body] of css.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
      for (const selector of selectors.split(',')) {
        const id = /^\[data-theme="([^"]+)"\]$/.exec(selector.trim())?.[1];
        if (!id) continue;
        expect(blocks.has(id), `duplicate block for ${id}`).toBe(false);
        blocks.set(
          id,
          new Map([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])),
        );
      }
    }
    return blocks;
  }

  function luminance(hex: string | undefined): number {
    expect(hex).toMatch(/^#[0-9A-Fa-f]{6}$/);
    const [r, g, b] = [1, 3, 5].map((i) => {
      const channel = parseInt(hex!.slice(i, i + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a: string | undefined, b: string | undefined): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  const blocks = parseThemeBlocks();

  it('computes WCAG contrast correctly', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  it('defines one CSS block for each registered theme, each with the complete token set', () => {
    expect([...blocks.keys()].sort()).toEqual([...UI_THEME_IDS].sort());
    expect(Object.keys(UI_THEME_PRESETS).sort()).toEqual([...UI_THEME_IDS].sort());
    const allTokens = [...new Set([...blocks.values()].flatMap((b) => [...b.keys()]))].sort();
    expect(allTokens).toEqual(
      expect.arrayContaining([
        '--accent-red',
        '--accent-red-border',
        '--accent-red-soft',
        '--accent-teal',
        '--accent-teal-soft',
        '--bg-card',
        '--bg-dark',
        '--bg-panel',
        '--bg-shell',
        '--border-main',
        '--on-accent',
        '--shadow-modal',
        '--text-primary',
        '--text-secondary',
      ]),
    );
    for (const [id, tokens] of blocks) expect([...tokens.keys()].sort(), id).toEqual(allTokens);
  });

  it.each([...UI_THEME_IDS])('%s meets the WCAG contrast and dark toast contracts', (id) => {
    const tokens = blocks.get(id)!;
    expect(contrast(tokens.get('--accent-red'), tokens.get('--on-accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens.get('--bg-card'), tokens.get('--text-primary'))).toBeGreaterThanOrEqual(4.5);
    expect(luminance(tokens.get('--bg-dark'))).toBeLessThan(0.08);
  });

  it('never pairs white text with an inline accent fill in any component', () => {
    const bad = `const a = <b className="x text-white" style={{ background: 'var(--accent-red)' }} />;`;
    expect(whiteOnInlineAccent('bad.tsx', bad)).toEqual(['bad.tsx:1']);

    const files = listTsx('components');
    expect(files.length).toBeGreaterThan(30);
    expect(files.flatMap((path) => whiteOnInlineAccent(path, readSource(path)))).toEqual([]);
  });

  it('derives the themed range without touching the custom scene', () => {
    const custom: SceneSettings = Object.freeze({
      ...DEFAULT_SETTINGS.scene,
      floorColor: '#123456',
      showGrid: false,
      botOutlineThickness: 2.5,
    });
    const before = structuredClone(custom);

    const themed = resolveEffectiveScene(custom, 'cyber_neon', true);
    expect(themed).toMatchObject(UI_THEME_PRESETS.cyber_neon.scenePreset);
    expect(themed).toMatchObject({ showGrid: false, botOutlineThickness: 2.5 });
    expect(themed.floorColor).not.toBe('#123456');
    expect(custom).toEqual(before);

    expect(resolveEffectiveScene(custom, 'cyber_neon', false)).toEqual(before);
  });
});

describe('v6 -> v7 storage migration', () => {
  /** Persists what v6 wrote: no sync flag, no immersion mode, no schema version. */
  function storeV6(uiTheme: string, scene: Partial<SceneSettings> = {}): void {
    const v6 = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
    const { syncSceneWithTheme, immersionMode, themeSchemaVersion, ...display } =
      DEFAULT_SETTINGS.display;
    expect([syncSceneWithTheme, immersionMode, themeSchemaVersion]).toEqual([true, false, 2]);
    v6.display = { ...display, uiTheme };
    v6.scene = { ...DEFAULT_SETTINGS.scene, ...scene };
    saveSettings(v6 as unknown as AppSettings);
  }

  it('moves untouched v6 defaults to Protocol V with a synced range', () => {
    storeV6('light');
    expect(loadSettings().display).toMatchObject({
      uiTheme: 'protocol_v',
      syncSceneWithTheme: true,
      themeSchemaVersion: 2,
    });
  });

  it('keeps a customized range and an explicitly chosen theme', () => {
    storeV6('cute', { floorColor: '#123456' });
    const settings = loadSettings();
    expect(settings.display).toMatchObject({
      uiTheme: 'cute',
      syncSceneWithTheme: false,
      themeSchemaVersion: 2,
    });
    expect(settings.scene.floorColor).toBe('#123456');
    const { uiTheme, syncSceneWithTheme } = settings.display;
    expect(resolveEffectiveScene(settings.scene, uiTheme, syncSceneWithTheme).floorColor).toBe(
      '#123456',
    );
  });

  it('keeps the range synced when only user-owned toggles were changed in v6', () => {
    storeV6('light', {
      showGrid: false,
      showCrossLine: false,
      botOutline: !DEFAULT_SETTINGS.scene.botOutline,
      botOutlineThickness: 3,
      autoComplementaryHit: true,
    });
    const settings = loadSettings();
    expect(settings.display).toMatchObject({ uiTheme: 'protocol_v', syncSceneWithTheme: true });
    expect(settings.scene).toMatchObject({ showGrid: false, botOutlineThickness: 3 });
  });

  it.each(Object.keys(UI_THEME_PRESETS.light.scenePreset) as Array<keyof SceneSettings>)(
    'keeps the light theme that was paired with a custom %s',
    (key) => {
      storeV6('light', { [key]: '#123456' });
      expect(loadSettings().display).toMatchObject({ uiTheme: 'light', syncSceneWithTheme: false });
    },
  );

  it('keeps the theme link when only the auto-complementary toggle is flipped', () => {
    const linked = makeSettings();
    expect(linked.display.syncSceneWithTheme).toBe(true);
    const toggled = applySceneEdit(linked, withAutoComplementaryHit(linked.scene, true, true));
    expect(toggled.display.syncSceneWithTheme).toBe(true);
    expect(toggled.scene).toEqual({ ...linked.scene, autoComplementaryHit: true });

    // Without the link the saved palette is what renders, so it stores the derived color.
    const red = { ...linked.scene, targetColor: '#FF0000' };
    expect(withAutoComplementaryHit(red, true, false).targetHitColor).toBe('#00FFFF');
  });

  it('migrates only once, so a later switch back to the light theme survives', () => {
    storeV6('light');
    const migrated = loadSettings();
    saveSettings({ ...migrated, display: { ...migrated.display, uiTheme: 'light' } });
    expect(loadSettings().display.uiTheme).toBe('light');
  });

  it('rejects theme ids that only exist on Object.prototype', () => {
    for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty', '', null, 3]) {
      expect(isUiThemeId(id), String(id)).toBe(false);
    }
    saveSettings(
      makeSettings((d) => {
        d.display.uiTheme = 'constructor' as never;
      }),
    );
    expect(loadSettings().display.uiTheme).toBe('protocol_v');
  });

  it('drops malformed custom angles and keeps the valid ones playable', () => {
    const valid = {
      calloutZh: '甲',
      calloutEn: 'Alpha',
      stance: 'standing',
      position: [1, 0, -5],
      safePos: [0, 0, 0],
      peekPos: [1, 0, 0],
    };
    saveCustomPreaimOverlays({
      'ascent-a-main': {
        routeId: 'bind-a-short',
        name: 7,
        updatedAt: 'x',
        angles: [null, 5, { ...valid, position: [1, null, 2] }, { ...valid, stance: 'prone' }, valid],
      },
      'bind-a-short': null,
      'bind-b-long': { angles: null },
      'haven-a-long': { angles: [null] },
      constructor: { angles: [valid] },
    } as never);
    const overlays = loadCustomPreaimOverlays();
    expect(Object.keys(overlays)).toEqual(['ascent-a-main']);
    expect(overlays['ascent-a-main']).toMatchObject({ routeId: 'ascent-a-main', angles: [valid] });
    const route = resolveEffectiveLoadedPreaimRoute(
      'ascent-a-main',
      overlays['ascent-a-main']!.angles,
    );
    expect(route?.angles.map((a) => a.calloutEn)).toEqual(['Alpha']);
  });

  it('completes minimal drills and playlists so that nothing that lists them can crash', () => {
    const customPlaylists = [
      {
        id: 'pl-min',
        name: 'Minimal playlist',
        tier: 'constructor',
        illustration: 'toString',
        items: [
          {
            scenarioId: 'custom-min',
            weaponOverride: 42,
            preaimSpawnMode: 'sideways',
            preaimThreatLevel: 'extreme',
            flashEnabledOverride: 'yes',
            goalReps: 0,
            goalKills: 2.5,
            noteZh: 7,
            __extra: true,
          },
          {
            scenarioId: 'preaim-peek',
            durationSec: 60,
            reps: 2,
            weaponOverride: 'sheriff',
            preaimRouteId: 'split-a-attack',
            preaimSpawnMode: 'random',
            preaimThreatLevel: 'hard',
            flashEnabledOverride: false,
            goalReps: 3,
            goalKills: 20,
            noteEn: 'Slow down',
          },
          { scenarioId: 'four-target', weaponOverride: 'constructor' },
        ],
      },
    ];
    const customScenarios = [
      { id: 'custom-min', name: 'Minimal drill' },
      { id: 'custom-bad', name: 'Bad enums', tags: [null, 5, '定位'], arena: 'moon', movement: 9 },
      { id: '', name: 'No id' },
      { id: 'no-name', name: '  ' },
      null,
    ];
    const { bundle, error } = validateAndParseFullBackup(
      JSON.stringify({ version: 1, customPlaylists, customScenarios }),
    );
    expect(error).toBeUndefined();
    const { customPlaylists: playlists, customScenarios: scenarios } = bundle!;

    expect(playlists).toEqual([
      {
        id: 'pl-min',
        name: 'Minimal playlist',
        subtitle: '',
        description: '',
        illustration: 'comprehensive',
        builtIn: false,
        items: [
          { scenarioId: 'custom-min', durationSec: 45, reps: 1 },
          customPlaylists[0].items[1],
          { scenarioId: 'four-target', durationSec: 45, reps: 1 },
        ],
      },
    ]);
    expect(scenarios.map((s) => s.id)).toEqual(['custom-min', 'custom-bad']);
    for (const s of scenarios) {
      expect(s).toMatchObject({ subtitle: '', builtIn: false, arena: 'range', movement: 'static' });
      expect(s.tags.length).toBeGreaterThan(0);
      expect(s.tags.every((tag) => typeof tag === 'string')).toBe(true);
    }

    // The same data read from storage goes through the same checks.
    saveCustomPlaylists(customPlaylists as never);
    saveCustomScenarios(customScenarios as never);
    expect(loadCustomPlaylists()).toEqual(playlists);
    expect(loadCustomScenarios()).toEqual(scenarios);

    for (const lang of ['zh-CN', 'en-US'] as const) {
      const render = (
        shownPlaylists: typeof playlists,
        shownScenarios: ScenarioConfig[],
      ): ReturnType<typeof buildPaletteEntries> =>
        buildPaletteEntries({
          lang,
          scenarios: shownScenarios,
          playlists: shownPlaylists,
          history: [],
          activeScenarioId: 'four-target',
          activePreaimRouteId: 'ascent-a-main',
          activeTheme: 'protocol_v',
          immersionMode: false,
        });
      const entries = render(playlists, [...BUILTIN_SCENARIOS, ...scenarios]);
      expect(queryPalette(entries, 'Minimal drill', 'drills')[0].hits[0].entry.id).toBe(
        'drill-custom-min',
      );
      // The index also survives data that reached it without passing the sanitizer.
      expect(() => render(customPlaylists as never, customScenarios.slice(0, 2) as never)).not.toThrow();

      const html = renderToStaticMarkup(
        React.createElement(PlaylistsModal, {
          open: true,
          lang,
          playlists,
          scenarios: [...BUILTIN_SCENARIOS, ...scenarios],
          history: [],
          onClose: noop,
          onStartPlaylist: noop,
          onSaveCustomPlaylist: noop,
          onDeleteCustomPlaylist: noop,
        }),
      );
      expect(html).toContain('Minimal playlist');
      expect(html).toContain('Sheriff');
    }
  });

  it('gives imported entries that reuse an id one of their own, without moving other entries', () => {
    const drill = (id: string, name: string) => ({ id, name });
    const playlist = (id: string, name: string) => ({
      id,
      name,
      items: [{ scenarioId: 'four-target' }],
    });
    const taken = BUILTIN_PLAYLISTS[0].id;
    const customScenarios = [
      drill('four-target', 'A'),
      drill('custom-four-target', 'B'),
      drill('mine', 'C'),
      drill('mine', 'D'),
      drill('four-target', 'E'),
    ];
    const customPlaylists = [playlist(taken, 'A'), playlist(taken, 'B'), playlist('mine', 'C')];
    const { bundle } = validateAndParseFullBackup(
      JSON.stringify({ version: 1, customScenarios, customPlaylists }),
    );
    expect(bundle!.customScenarios.map((s) => [s.name, s.id])).toEqual([
      ['A', 'custom-four-target-2'],
      ['B', 'custom-four-target'],
      ['C', 'mine'],
      ['D', 'custom-mine'],
      ['E', 'custom-four-target-3'],
    ]);
    expect(bundle!.customPlaylists.map((p) => [p.name, p.id])).toEqual([
      ['A', `custom-${taken}`],
      ['B', `custom-${taken}-2`],
      ['C', 'mine'],
    ]);
    // A step keeps launching what it launched before: the built-in drill.
    expect(bundle!.customPlaylists[0].items[0].scenarioId).toBe('four-target');

    const builtInIds = new Set([...BUILTIN_SCENARIOS, ...BUILTIN_PLAYLISTS].map((e) => e.id));
    saveCustomScenarios(customScenarios as never);
    saveCustomPlaylists(customPlaylists as never);
    expect(loadCustomScenarios()).toEqual(bundle!.customScenarios);
    expect(loadCustomPlaylists()).toEqual(bundle!.customPlaylists);
    for (const entry of [...loadCustomScenarios(), ...loadCustomPlaylists()]) {
      expect(builtInIds.has(entry.id), entry.id).toBe(false);
    }
    // Once stored, the new ids stay as they are.
    saveCustomScenarios(bundle!.customScenarios);
    expect(loadCustomScenarios()).toEqual(bundle!.customScenarios);
  });

  it('returns saved custom drills unchanged', () => {
    const copies = BUILTIN_SCENARIOS.map(
      ({ isNew: _isNew, ...s }): ScenarioConfig => ({
        ...s,
        id: `custom-${s.id}`,
        name: `${s.name} ${'x'.repeat(60)}`,
        builtIn: false,
        tags: s.tags.includes('自定义') ? s.tags : [...s.tags, '自定义'],
      }),
    );
    saveCustomScenarios(copies);
    expect(loadCustomScenarios()).toEqual(copies);
  });

  it('sanitizes playlists from storage and from an imported backup', () => {
    const playlists = [
      { id: 'a', name: 'null items', items: null },
      { id: 'b', name: 'nothing playable', items: [null, { scenarioId: '' }] },
      {
        id: 'c',
        name: 'kept',
        items: [null, { scenarioId: 'preaim-peek', reps: 1e9, preaimRouteId: 'constructor' }],
      },
    ];
    const expected = [
      { id: 'c', builtIn: false, items: [{ scenarioId: 'preaim-peek', durationSec: 45, reps: 20 }] },
    ];
    saveCustomPlaylists(playlists as never);
    expect(loadCustomPlaylists()).toMatchObject(expected);

    const { bundle, error } = validateAndParseFullBackup(
      JSON.stringify({
        version: 1,
        settings: { display: { uiTheme: 'constructor' } },
        history: [null, { id: 1 }],
        customPlaylists: playlists,
      }),
    );
    expect(error).toBeUndefined();
    expect(bundle?.customPlaylists).toMatchObject(expected);
    expect(bundle?.customPlaylists[0].items[0]).not.toHaveProperty('preaimRouteId');
    expect(bundle?.settings.display.uiTheme).toBe('protocol_v');
    expect(bundle?.history).toEqual([]);

    expect(validateAndParseFullBackup('{"version":1,"settings":{"scene":null}}').bundle).toBeNull();
    expect(validateAndParseFullBackup('not json').bundle).toBeNull();
  });
});

describe('untrusted values', () => {
  it('turns any stored or imported language into one that the app has copy for', () => {
    for (const [value, expected] of [
      ['en', 'en-US'],
      ['EN-gb', 'en-US'],
      ['en-US', 'en-US'],
      ['zh-TW', 'zh-CN'],
      ['constructor', 'zh-CN'],
    ]) {
      const raw = { display: { language: value } };
      storage.set('mslab_local_settings_v1', JSON.stringify(raw));
      expect(loadSettings().display.language, value).toBe(expected);
      const { bundle } = validateAndParseFullBackup(JSON.stringify({ version: 1, settings: raw }));
      expect(bundle?.settings.display.language, value).toBe(expected);
      expect(formatKeyCode('Space', value as 'en-US')).toBe(expected === 'en-US' ? 'Space' : '空格');
      expect(formatKeyCode('KeyR', value as 'en-US')).toBe('R');
    }

    storage.set(
      'mslab_local_settings_v1',
      JSON.stringify({ onboardingDone: true, display: { language: 'en' } }),
    );
    const html = renderToStaticMarkup(React.createElement(App));
    expect(html).toContain('data-testid="hud-start-cta"');
    expect(firstCjk(html)).toBeNull();
  });

  it('validates an imported playlist file like a stored playlist', () => {
    const known = new Set(BUILTIN_SCENARIOS.map((s) => s.id));
    const file = {
      name: ' Shared ',
      illustration: 'toString',
      items: [
        {
          scenarioId: 'preaim-peek',
          durationSec: 900,
          reps: 1,
          preaimRouteId: 'retired-route',
          noteEn: { old: 'note' },
          noteZh: '保留',
          weaponOverride: 'bazooka',
        },
        { scenarioId: 'preaim-peek', durationSec: 60, reps: 1, preaimRouteId: 'split-a-attack' },
        { scenarioId: 'drill-of-another-user', durationSec: 60, reps: 1 },
        null,
      ],
    };
    const [playlist, ...rest] = parseImportedPlaylists(file, known, true);
    expect(rest).toEqual([]);
    expect(playlist).toMatchObject({
      name: 'Shared',
      subtitle: expect.stringContaining('2 Drills'),
      illustration: 'comprehensive',
      builtIn: false,
      items: [
        { scenarioId: 'preaim-peek', durationSec: 300, reps: 1, noteZh: '保留' },
        { scenarioId: 'preaim-peek', durationSec: 60, reps: 1, preaimRouteId: 'split-a-attack' },
      ],
    });
    expect(Object.keys(playlist.items[0]).sort()).toEqual(
      ['durationSec', 'noteZh', 'reps', 'scenarioId'].sort(),
    );

    // An id of the file may belong to a playlist that exists already.
    const twice = parseImportedPlaylists([{ ...file, id: 'pl-warmup' }, file], known, true);
    expect(new Set([...twice.map((p) => p.id), 'pl-warmup']).size).toBe(3);
    for (const bad of [null, 'x', [], {}, { name: 'x' }, { name: 'x', items: [{ scenarioId: '?' }] }]) {
      expect(parseImportedPlaylists(bad, known, true)).toEqual([]);
    }
    // The file picker goes through this function only.
    expect(readSource('components/modals/PlaylistsModal.tsx').match(/JSON\.parse/g)).toHaveLength(1);
  });
});

describe('global shell shortcuts', () => {
  const PHASES: Record<LiveHudSnapshot['phase'], true> = {
    idle: true,
    countdown: true,
    running: true,
    paused: true,
    finished: true,
  };
  // Keyed by the union, so a new modal fails type checking until it is covered here.
  const MODALS: Record<NonNullable<ActiveModal>, true> = {
    onboarding: true,
    settings: true,
    library: true,
    editor: true,
    tuner: true,
    flash: true,
    converter: true,
    metrics_info: true,
    playlists: true,
    history: true,
    trend: true,
    rank_card: true,
    run_result: true,
    comprehensive_result: true,
    playlist_result: true,
    command_palette: true,
    theme_studio: true,
  };
  const contexts: ShellShortcutContext[] = (
    Object.keys(PHASES) as Array<LiveHudSnapshot['phase']>
  ).flatMap((phase) =>
    [null, ...(Object.keys(MODALS) as Array<NonNullable<ActiveModal>>)].flatMap((activeModal) =>
      [false, true].flatMap((pointerLocked) =>
        [false, true].map((isEditableTarget) => ({
          phase,
          activeModal,
          pointerLocked,
          isEditableTarget,
        })),
      ),
    ),
  );
  const admittedBy = (gate: (ctx: ShellShortcutContext) => boolean): string[] =>
    contexts
      .filter(gate)
      .map(
        (c) =>
          `${c.phase}/${c.activeModal ?? 'shell'}${c.isEditableTarget ? '/typing' : ''}${c.pointerLocked ? '/locked' : ''}`,
      )
      .sort();

  it('admits nothing except the listed contexts out of the full matrix', () => {
    expect(contexts).toHaveLength(5 * 18 * 2 * 2);
    expect(admittedBy(canTriggerCommandPalette)).toEqual([
      'finished/command_palette',
      'finished/command_palette/typing',
      'finished/shell',
      'idle/command_palette',
      'idle/command_palette/typing',
      'idle/shell',
      'paused/command_palette',
      'paused/command_palette/typing',
      'paused/shell',
    ]);
    expect(admittedBy(canTriggerImmersionToggle)).toEqual([
      'finished/shell',
      'idle/shell',
      'paused/shell',
    ]);
  });

  it('stays out of the Pre-Aim recorder, which roams with pointer lock while idle', () => {
    const recorder: ShellShortcutContext = {
      phase: 'idle',
      pointerLocked: true,
      activeModal: null,
      isEditableTarget: false,
    };
    expect(canTriggerCommandPalette(recorder)).toBe(false);
    expect(canTriggerImmersionToggle(recorder)).toBe(false);
  });
});

describe('application entry graph', () => {
  const parse = (path: string): ts.SourceFile =>
    ts.createSourceFile(path, readSource(path), ts.ScriptTarget.Latest, true);

  function resolveModule(from: string, specifier: string): string | null {
    if (!specifier.startsWith('.')) return null;
    const base = new URL(specifier, new URL(from, SRC_ROOT)).href.slice(SRC_ROOT.href.length);
    const found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
      .map((suffix) => base + suffix)
      .find((path) => /\.\w+$/.test(path) && fs.existsSync(new URL(path, SRC_ROOT)));
    expect(found, `${from} -> ${specifier}`).toBeDefined();
    return found!;
  }

  /** Modules whose code has to be downloaded before `path` can run. */
  function runtimeImports(path: string): string[] {
    const out: string[] = [];
    for (const node of parse(path).statements) {
      if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
      if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
      if (ts.isExportDeclaration(node) ? node.isTypeOnly : node.importClause?.isTypeOnly) continue;
      const bindings = ts.isImportDeclaration(node)
        ? node.importClause?.namedBindings
        : node.exportClause;
      const onlyTypes =
        bindings !== undefined &&
        (ts.isNamedImports(bindings) || ts.isNamedExports(bindings)) &&
        bindings.elements.length > 0 &&
        (bindings.elements as ts.NodeArray<ts.ImportSpecifier | ts.ExportSpecifier>).every(
          (e) => e.isTypeOnly,
        );
      if (onlyTypes) continue;
      const resolved = resolveModule(path, node.moduleSpecifier.text);
      if (resolved) out.push(resolved);
    }
    return out;
  }

  function runtimeGraph(entry: string): Set<string> {
    const seen = new Set([entry]);
    for (const path of seen) {
      if (!/\.tsx?$/.test(path)) continue;
      for (const next of runtimeImports(path)) seen.add(next);
    }
    return seen;
  }

  const isForbidden = (path: string): boolean =>
    /^core\/(index|preaimMaps|preaimPack\d)\.ts$/.test(path);

  it('never reaches the core barrel or a map pack through static imports', () => {
    for (const entry of ['App.tsx', 'main.tsx', 'core/appCore.ts']) {
      const graph = runtimeGraph(entry);
      expect(graph.has('core/preaimPackLoader.ts'), entry).toBe(true);
      expect([...graph].filter(isForbidden), entry).toEqual([]);
    }
    // The same walk does find the packs where they are expected.
    expect([...runtimeGraph('core/index.ts')].filter(isForbidden)).toHaveLength(7);
  });

  it('loads the palette and onboarding eagerly and every other modal lazily', () => {
    const modals = [...runtimeGraph('App.tsx')].filter((p) => /Modal\.tsx$/.test(p));
    expect(modals.sort()).toEqual([
      'components/modals/CommandPaletteModal.tsx',
      'components/modals/OnboardingModal.tsx',
    ]);
    expect(readSource('App.tsx')).toContain("import('./components/modals/ThemeStudioModal')");
  });

  const SCENARIO_TAGS = new Set<string>(BUILTIN_SCENARIOS.flatMap((s) => s.tags));

  /** Chinese display strings of a component that no English counterpart stands next to. */
  function untranslatedStrings(path: string, source = readSource(path)): string[] {
    const contains = (outer: ts.Node, inner: ts.Node): boolean =>
      inner.pos >= outer.pos && inner.end <= outer.end;
    const isEnglish = (node: ts.Node | undefined): boolean =>
      node !== undefined && !CJK.test(node.getText());
    const testsLanguage = (node: ts.Node): boolean => /isEn|en-US|^zh$/.test(node.getText());

    const isPaired = (node: ts.Node, parent: ts.Node): boolean => {
      // isEn ? 'English' : '中文'
      if (ts.isConditionalExpression(parent)) {
        return (
          testsLanguage(parent.condition) &&
          (contains(parent.whenFalse, node)
            ? isEnglish(parent.whenTrue)
            : /^(?:zh$|!)/.test(parent.condition.getText()) && isEnglish(parent.whenFalse))
        );
      }
      // pick(lang, '中文', 'English') and notify('中文', 'English')
      if (ts.isCallExpression(parent) && /^(?:pick|notify)$/.test(parent.expression.getText())) {
        const at = parent.arguments.findIndex((arg) => contains(arg, node));
        return at >= 0 && isEnglish(parent.arguments[at + 1]);
      }
      // { label: '中文', labelEn: 'English' }
      if (ts.isPropertyAssignment(parent) && ts.isObjectLiteralExpression(parent.parent)) {
        return parent.parent.properties.some(
          (p) =>
            p.name !== undefined &&
            /^en(?:[A-Z]|$)|En$|^'en-US'$/.test(p.name.getText()) &&
            isEnglish(p),
        );
      }
      // if (isEn) { …; return 'English'; } return '中文';
      if (ts.isBlock(parent)) {
        return parent.statements.some(
          (s) =>
            s.end <= node.pos &&
            ts.isIfStatement(s) &&
            s.expression.getText() === 'isEn' &&
            /\breturn\b/.test(s.thenStatement.getText()),
        );
      }
      return false;
    };

    const found: string[] = [];
    const visit = (node: ts.Node): void => {
      // Looked up through `localizeScenarioName`, which the render of that modal covers.
      if (ts.isVariableDeclaration(node) && node.name.getText() === 'DRILL_FALLBACK_NAMES') return;
      ts.forEachChild(node, visit);
      const isText =
        ts.isStringLiteralLike(node) ||
        ts.isJsxText(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddleOrTemplateTail(node);
      if (!isText || !CJK.test(node.text)) return;
      // Tag ids, and checks of text that the engine has already localized, are not displayed.
      if (ts.isStringLiteralLike(node) && !ts.isJsxAttribute(node.parent)) {
        if (SCENARIO_TAGS.has(node.text) || ['自定义', '全部'].includes(node.text)) return;
        if (ts.isCallExpression(node.parent) && /\.includes$/.test(node.parent.expression.getText())) {
          return;
        }
      }
      for (let p: ts.Node | undefined = node.parent; p; p = p.parent) if (isPaired(node, p)) return;
      found.push(node.getText());
    };
    visit(ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
    return found;
  }

  it('recognizes strings without an English counterpart', () => {
    const bad = `const a = [
      <b aria-label="生成">{on ? <i>生效中</i> : null}</b>,
      { label: '枪声', hint: 'x' },
      \`试听${'${name}'}\`,
      isEn ? '清空' : '清空',
    ];`;
    expect(untranslatedStrings('bad.tsx', bad)).toHaveLength(6);
    const good = `const a = [
      <b aria-label={isEn ? 'Spawn' : '生成'}>{pick(lang, '命中', 'Hit')}</b>,
      { label: '枪声', enLabel: 'Gunshot' },
    ];`;
    expect(untranslatedStrings('good.tsx', good)).toEqual([]);
  });

  // Covers the states that a server render cannot reach, such as import errors and open menus.
  it.each(['App.tsx', ...listTsx('components')])(
    'gives every Chinese string in %s an English counterpart',
    (path) => {
      expect(untranslatedStrings(path)).toEqual([]);
    },
  );

  it('translates every toast and never interpolates a Chinese core error', () => {
    let toasts = 0;
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && node.expression.getText() === 'notify') {
        toasts += 1;
        expect(node.arguments, node.getText()).toHaveLength(2);
        const [zh, en] = node.arguments.map((arg) => arg.getText());
        expect(zh).toMatch(CJK);
        expect(firstCjk(en)).toBeNull();
        expect(en).not.toMatch(/\$\{(?:res\.)?error\b/);
      }
      ts.forEachChild(node, visit);
    };
    visit(parse('App.tsx'));
    expect(toasts).toBeGreaterThanOrEqual(25);
  });

  it('switches to the imported or reset settings before the toast about it', () => {
    const bodies = new Map<string, string>();
    const visit = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node)) bodies.set(node.name.getText(), node.getText());
      ts.forEachChild(node, visit);
    };
    visit(parse('App.tsx'));
    for (const [handler, toast] of [
      ['handleImportBackup', 'Backup restored'],
      ['handleResetAllData', 'were reset'],
    ]) {
      const body = bodies.get(handler)!;
      const at = body.search(/settingsRef\.current = (?:nextSettings|fresh);/);
      expect(at, handler).toBeGreaterThan(0);
      expect(body.indexOf(toast), handler).toBeGreaterThan(at);
    }
  });

  it('tells the engine about a pack that a prefetch loaded before the route was requested', () => {
    // `lazyPreaimAndPreview.test.ts` covers what the engine does with it.
    const branches: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isIfStatement(node) && node.expression.getText() === 'isPreaimRouteLoaded(routeId)') {
        branches.push(node.thenStatement.getText());
      }
      ts.forEachChild(node, visit);
    };
    visit(parse('App.tsx'));
    expect(branches).toHaveLength(1);
    expect(branches[0]).toContain('notifyPreaimRouteLoaded(routeId)');
  });

  it('mirrors all 42 routes and 502 angles in the lightweight catalog', () => {
    const summary = PREAIM_ROUTES.map((r) => ({
      id: r.id,
      mapId: r.mapId,
      side: r.side,
      names: [r.nameZh, r.nameEn, r.summaryZh, r.summaryEn],
      angles: r.angles.map((a) => [a.id, a.order, a.calloutZh, a.calloutEn, a.stance]),
    }));
    expect(
      PREAIM_ROUTE_CATALOG.map((r) => ({
        id: r.id,
        mapId: r.mapId,
        side: r.side,
        names: [r.nameZh, r.nameEn, r.descZh, r.descEn],
        angles: r.angles.map((a) => [a.id, a.order, a.calloutZh, a.calloutEn, a.stance]),
      })),
    ).toEqual(summary);
    expect(summary).toHaveLength(42);
    expect(new Set(summary.flatMap((r) => r.angles.map((a) => a[0]))).size).toBe(502);
  });

  it('returns a stable route reference per custom angle array', () => {
    const makeAngles = (): CustomPreaimAngleInput[] => [
      {
        calloutZh: '甲',
        calloutEn: 'Alpha',
        stance: 'crouch',
        position: [1, 0, -5],
        safePos: [0, 0, 0],
        peekPos: [1, 0, 0],
      },
    ];
    const angles = makeAngles();
    const first = resolveEffectiveLoadedPreaimRoute('lotus-b-attack', angles);
    expect(first?.angles[0].calloutEn).toBe('Alpha');
    expect(resolveEffectiveLoadedPreaimRoute('lotus-b-attack', angles)).toBe(first);

    const otherRoute = resolveEffectiveLoadedPreaimRoute('lotus-b-defense', angles);
    expect(otherRoute?.id).toBe('lotus-b-defense');
    expect(resolveEffectiveLoadedPreaimRoute('lotus-b-attack', angles)).toBe(first);
    expect(resolveEffectiveLoadedPreaimRoute('lotus-b-attack', makeAngles())).not.toBe(first);

    const base = PREAIM_ROUTES.find((r) => r.id === 'lotus-b-attack');
    for (const none of [undefined, null, []]) {
      expect(resolveEffectiveLoadedPreaimRoute('lotus-b-attack', none)).toBe(base);
    }
  });
});

describe('en-US surfaces', () => {
  const scenarios = BUILTIN_SCENARIOS.map((s) => localizeScenario(s, 'en-US'));
  const playlists = BUILTIN_PLAYLISTS.map((p) => localizePlaylist(p, 'en-US'));
  const scenario = (id: string) => scenarios.find((s) => s.id === id)!;
  const settings = makeSettings();
  const boundToSpecialKeys = makeSettings((d) => {
    Object.assign(d.controls.keybinds, {
      restart: 'Space',
      jump: 'AltRight',
      forward: 'ShiftRight',
      inspect: '',
    });
  });

  function makeRun(
    id: string,
    scenarioId: string,
    verdict: SensitivityDiagnosis['verdict'],
  ): RunTelemetry {
    const source = BUILTIN_SCENARIOS.find((s) => s.id === scenarioId)!;
    const suggestedMultiplier = verdict === 'too_fast' ? 0.9 : verdict === 'too_slow' ? 1.1 : 1;
    return {
      id,
      timestamp: 1_700_000_000_000,
      scenarioId,
      // Runs recorded under the Chinese UI keep their Chinese copy in storage.
      scenarioName: source.name,
      scoringMode: source.scoringMode,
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
        headline: '偏快 · 过冲较多',
        detail: '建议略微降低灵敏度',
        suggestedMultiplier,
        suggestedSens: 0.32 * suggestedMultiplier,
        confidence: 0.8,
      },
    };
  }

  const history = COMPREHENSIVE_SCENARIO_IDS.map((id, i) => makeRun(`r${i}`, id, 'too_fast'));
  const paletteData = {
    lang: 'en-US' as const,
    scenarios,
    playlists,
    history,
    activeScenarioId: 'preaim-peek',
    activePreaimRouteId: 'lotus-a-attack' as const,
    activeTheme: 'protocol_v' as const,
    immersionMode: false,
  };

  const topBar = (immersionMode: boolean): React.ReactElement =>
    React.createElement(TopBar, {
      lang: 'en-US',
      theme: 'oled_abyss',
      historyCount: 3,
      canInstallPwa: true,
      immersionMode,
      onInstallPwa: noop,
      onToggleLang: noop,
      onOpenRankCard: noop,
      onCycleTheme: noop,
      onOpenSettings: noop,
      onOpenMetricsInfo: noop,
      onOpenConverter: noop,
      onOpenHistory: noop,
      onGoHome: noop,
      onToggleImmersion: noop,
      onOpenCommandPalette: noop,
      onOpenThemeStudio: noop,
    });

  const leftSidebar = React.createElement(LeftSidebar, {
    scenarios,
    activeScenarioId: 'preaim-peek',
    filter: 'recent',
    favorites: ['four-target'],
    recentIds: ['four-target', 'preaim-peek'],
    settings,
    durationSec: 30,
    totalScenarioCount: scenarios.length,
    onFilterChange: noop,
    onSelectScenario: noop,
    onToggleFavorite: noop,
    onOpenTrend: noop,
    onOpenLibrary: noop,
    onOpenTuner: noop,
    onOpenPlaylists: noop,
    onStartPreaim: noop,
    onOpenFlash: noop,
    onToggleFlashQuick: noop,
    onUpdateDpi: noop,
    onUpdateSens: noop,
    onUpdateDuration: noop,
    onToggleRawInput: noop,
    onOpenConverter: noop,
    onOpenCommandPalette: noop,
  });

  const rightSidebar = (
    props: Partial<React.ComponentProps<typeof RightSidebar>> = {},
  ): React.ReactElement =>
    React.createElement(RightSidebar, {
      activeScenario: scenario('preaim-peek'),
      history: [makeRun('side', 'preaim-peek', 'optimal')],
      settings,
      quickTweak: { sizeMultiplier: 1.2, speedMultiplier: 1, durationSec: 30, seedCode: 'DUEL' },
      onUpdateSens: noop,
      onUpdateQuickTweak: noop,
      onResetQuickTweak: noop,
      onUpdatePeripherals: noop,
      onOpenTrend: noop,
      onInspectRun: noop,
      onOpenEditorForActive: noop,
      onOpenNewScenario: noop,
      onExportBackup: noop,
      onExportCsv: noop,
      onImportBackup: noop,
      onSelectPreaimRoute: noop,
      onTogglePreaimTeaching: noop,
      onTogglePreaimSpawnMode: noop,
      onChangePreaimThreatLevel: noop,
      onSelectPreaimCheckpoint: noop,
      onClearPreaimFocus: noop,
      ...props,
    });

  const viewportHud = (
    immersionMode: boolean,
    over: Partial<LiveHudSnapshot> = {},
    props: Partial<React.ComponentProps<typeof ViewportHud>> = {},
  ): React.ReactElement => {
    const hudStore = createHudStore(30);
    hudStore.setSnapshot({ ...hudStore.getSnapshot(), ...over });
    return React.createElement(ViewportHud, {
      hudStore,
      scenario: scenario('preaim-peek'),
      settings,
      quickTweak: { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 30 },
      isFullscreen: false,
      comprehensive: IDLE_COMPREHENSIVE_STATE,
      activePlaylist: null,
      tunerSession: null,
      immersionMode,
      onStartSingle: noop,
      onStartComprehensive: noop,
      onOpenTuner: noop,
      onResume: noop,
      onRestart: noop,
      onStopToIdle: noop,
      onOpenSettings: noop,
      onToggleFullscreen: noop,
      onCancelSession: noop,
      onUpdateQuickTweak: noop,
      onSelectPreaimRoute: noop,
      onTogglePreaimRecorder: noop,
      onToggleImmersion: noop,
      onOpenCommandPalette: noop,
      onOpenPlaylists: noop,
      onOpenThemeStudio: noop,
      ...props,
    });
  };

  const settingsModal = (initialTab: SettingsTabId): React.ReactElement =>
    React.createElement(SettingsModal, {
      open: true,
      settings: boundToSpecialKeys,
      initialTab,
      onClose: noop,
      onSave: noop,
      onResetAllData: noop,
      onOpenConverter: noop,
      onTestSound: noop,
    });

  const historyModal = (runs: RunTelemetry[]): React.ReactElement =>
    React.createElement(HistoryModal, {
      open: true,
      lang: 'en-US',
      history: runs,
      scenarios,
      onClose: noop,
      onInspectRun: noop,
      onDeleteRun: noop,
      onClearHistory: noop,
      onExportCsv: noop,
      onExportJson: noop,
      onImportJson: noop,
    });
  const GAMES = ['valorant', 'cs2', 'apex', 'delta', 'ow2', 'custom'] as const;
  const mixedHistory = [...history, ...history].map((run, i) => ({
    ...run,
    id: `mixed-${i}`,
    gameId: GAMES[i % GAMES.length],
  }));

  const tunerSession = (
    mode: TunerSessionState['mode'],
    stage: TunerSessionState['stage'],
  ): TunerSessionState => {
    const runA = makeRun('a', 'four-target', 'too_fast');
    const runB = makeRun('b', 'four-target', 'optimal');
    return {
      mode,
      stage,
      totalRounds: 7,
      currentRound: 3,
      baseSens: 0.32,
      currentCenter: 0.3,
      stepFactor: 0.2,
      sensA: 0.28,
      sensB: 0.34,
      swappedDisplay: false,
      scenarioId: 'four-target',
      trialDurationSec: 18,
      runA,
      runB,
      history: [1, 2].map((round) => ({
        round,
        scenarioId: round === 1 ? 'four-target' : 'bot-tracking',
        sensA: 0.28,
        sensB: 0.34,
        runA,
        runB,
        chosen: round === 1 ? 'A' : 'B',
        centerAfter: 0.3,
        lowBound: 0.25,
        highBound: 0.38,
      })),
      recommendedValue: 0.3,
    };
  };
  const tunerModal = (
    session: TunerSessionState | null,
    initialSetupMode?: TunerSessionState['mode'],
  ): React.ReactElement =>
    React.createElement(TunerModal, {
      open: true,
      session,
      initialSetupMode,
      settings,
      scenarios,
      onClose: noop,
      onStartSession: noop,
      onLaunchTrial: noop,
      onSubmitChoice: noop,
      onApplyRecommendation: noop,
      onResetSession: noop,
      onChangeAdsMode: noop,
    });

  const rankCardModal = (initialTab: 'overview' | 'benchmarks'): React.ReactElement =>
    React.createElement(RankCardModal, {
      open: true,
      history,
      scenarios,
      settings,
      initialTab,
      onClose: noop,
      onPlayScenario: noop,
      onStartBenchmarkScenario: noop,
    });

  const runResultModal = (run: RunTelemetry, scenarioId: string): React.ReactElement =>
    React.createElement(RunResultModal, {
      open: true,
      lang: 'en-US',
      run,
      scenario: scenario(scenarioId),
      previousBestScore: 1200,
      nextStepLabel: 'Next Step (2/5)',
      canInspect3dScatter: true,
      onClose: noop,
      onRetry: noop,
      onNextStep: noop,
      onInspect3dScatter: noop,
      onApplySuggestedSens: noop,
      onDrillWeakPreaimAngles: noop,
    });
  const replayFrames: RunTelemetry['replayFrames'] = Array.from({ length: 12 }, (_, i) => ({
    t: i / 10,
    y: Math.sin(i),
    p: Math.cos(i),
    ty: 0,
    tp: 0,
    ...(i % 4 === 0 ? { ev: 'hit' as const } : {}),
  }));
  const preaimAngles = PREAIM_ROUTE_CATALOG[0].angles.map((angle, i) => ({
    angleId: angle.id,
    order: angle.order,
    calloutZh: angle.calloutZh,
    calloutEn: angle.calloutEn,
    cleared: i % 3 !== 0,
    errorDeg: i,
    yawErrorDeg: i,
    pitchErrorDeg: -i,
    exposureMs: 200 + i,
    overPeeked: i % 2 === 0,
    counterFired: i % 2,
  }));

  const flashModal = (chaosMode: boolean): React.ReactElement =>
    React.createElement(FlashModal, {
      open: true,
      lang: 'en-US',
      flash: {
        ...settings.flash,
        enabled: chaosMode,
        chaosMode,
        frequencyPreset: chaosMode ? 'medium' : 'custom',
      },
      onClose: noop,
      onChange: noop,
      onChangeFlashSoundStyle: noop,
      onTestFlashAudio: noop,
      onTestAgentFlash: noop,
    });

  const libraryModal = (shown: ScenarioConfig[]): React.ReactElement =>
    React.createElement(LibraryModal, {
      open: true,
      lang: 'en-US',
      scenarios: shown,
      activeScenarioId: 'four-target',
      favorites: ['four-target'],
      sceneSettings: settings.scene,
      onClose: noop,
      onSelectAndPlay: noop,
      onSelectOnly: noop,
      onToggleFavorite: noop,
      onCreateCustom: noop,
      onEditScenario: noop,
      onDeleteCustom: noop,
      onImportScenarioJson: noop,
    });

  // An update of the static markup is impossible, so the boundary is put into its failed state.
  const failedBoundary = (error: Error): React.ReactElement => {
    const boundary = new ChunkErrorBoundary({ children: null, lang: 'en-US' });
    boundary.state = ChunkErrorBoundary.getDerivedStateFromError(error);
    return React.createElement(React.Fragment, null, boundary.render());
  };

  // Each surface names a text that proves the intended state was rendered.
  const surfaces: Array<[string, React.ReactElement, string]> = [
    ['TopBar cockpit', topBar(false), 'OLED Abyss'],
    ['TopBar immersion', topBar(true), 'topbar-immersion-toggle'],
    ['LeftSidebar', leftSidebar, 'Four Targets'],
    ['RightSidebar Pre-Aim', rightSidebar(), 'Valorant Map &amp; Route'],
    [
      'RightSidebar without runs',
      rightSidebar({ activeScenario: scenario('four-target'), history: [] }),
      'Four Targets',
    ],
    ['ViewportHud cockpit', viewportHud(false), 'hud-start-cta'],
    ...(['countdown', 'running', 'paused', 'finished'] as const).map(
      (phase): [string, React.ReactElement, string] => [
        `ViewportHud ${phase} with keys that have names`,
        viewportHud(false, { phase, countdownValue: 2 }, { settings: boundToSpecialKeys }),
        phase === 'finished' ? 'pts' : 'Space',
      ],
    ),
    [
      'ViewportHud immersion, map loading',
      viewportHud(true, { preaimRouteLoading: true }),
      'Loading 3D Map Sector',
    ],
    [
      'ViewportHud immersion, map failed',
      viewportHud(true, { preaimRouteLoadError: 'offline' }),
      '3D Map Sector Failed',
    ],
    [
      'CommandPaletteModal',
      React.createElement(CommandPaletteModal, {
        ...paletteData,
        open: true,
        onClose: noop,
        onLaunchScenario: noop,
        onLaunchPreaimRoute: noop,
        onStartPlaylist: noop,
        onSelectTheme: noop,
        onApplyProCrosshair: noop,
        onRunToolAction: noop,
      }),
      'Recommended for You',
    ],
    ...UI_THEME_IDS.map((id): [string, React.ReactElement, string] => [
      `ThemeStudioModal ${id}`,
      React.createElement(ThemeStudioModal, {
        open: true,
        lang: 'en-US',
        activeTheme: id,
        previewTheme: id === 'cute' ? 'dark' : 'cute',
        syncSceneWithTheme: id !== 'light',
        onPreviewTheme: noop,
        onSelectTheme: noop,
        onToggleSyncScene: noop,
        onClose: noop,
      }),
      UI_THEME_PRESETS[id].nameEn,
    ]),
    [
      'TrendModal',
      React.createElement(TrendModal, {
        open: true,
        lang: 'en-US',
        scenario: scenario('four-target'),
        history,
        onClose: noop,
        onInspectRun: noop,
        onPlayScenario: noop,
      }),
      'Four Targets',
    ],
    [
      'MetricsInfoModal',
      React.createElement(MetricsInfoModal, { open: true, lang: 'en-US', onClose: noop }),
      'eDPI',
    ],
    [
      'ComprehensiveResultModal',
      React.createElement(ComprehensiveResultModal, {
        open: true,
        runs: history,
        settings,
        onClose: noop,
        onRestart: noop,
        onApplySuggestedSens: noop,
        onOpenTuner: noop,
      }),
      'Too Fast',
    ],
    [
      'ScenarioEditorModal',
      React.createElement(ScenarioEditorModal, {
        open: true,
        lang: 'en-US',
        initialScenario: scenario('bot-tracking'),
        sceneSettings: resolveEffectiveScene(settings.scene, 'cyber_neon', true),
        onClose: noop,
        onSave: noop,
      }),
      'Tactical Duel',
    ],
    ['HistoryModal, tracking and flick runs', historyModal(mixedHistory), 'TRK'],
    ['HistoryModal, empty', historyModal([]), 'No runs yet'],
    ['SettingsModal game', settingsModal('game'), 'Apex Legends'],
    ['SettingsModal controls', settingsModal('controls'), 'Right Alt'],
    ['SettingsModal training', settingsModal('training'), 'TRAINING'],
    ['SettingsModal scene', settingsModal('scene'), '#'],
    ['SettingsModal crosshair', settingsModal('crosshair'), 'Primary'],
    ['SettingsModal display', settingsModal('display'), 'Protocol V'],
    ['SettingsModal audio', settingsModal('audio'), 'Reaver Dark Bell'],
    ...([0.01, 0.1, 0.2, 0.32] as const).map((sens): [string, React.ReactElement, string] => [
      `OnboardingModal at sensitivity ${sens}`,
      React.createElement(OnboardingModal, {
        open: true,
        settings: makeSettings((d) => {
          d.game.sensByGame.valorant = sens;
          d.game.dpi = 1600;
        }),
        onComplete: noop,
      }),
      'Delta Force',
    ]),
    [
      'ConverterModal',
      React.createElement(ConverterModal, {
        open: true,
        settings,
        onClose: noop,
        onApply: noop,
      }),
      '<option value="apex">Apex Legends</option>',
    ],
    ['LibraryModal', libraryModal(scenarios), 'aria-label="Four Targets scenario preview"'],
    ['LibraryModal, nothing to show', libraryModal([]), 'No matching drills'],
    ['FlashModal, custom rhythm', flashModal(false), 'aria-label="Preview Phoenix Curveball"'],
    ['FlashModal, chaos mode', flashModal(true), 'Chaos Mode active'],
    ['TunerModal setup', tunerModal(null), 'Base Sensitivity (Wide)'],
    ['TunerModal sniper setup', tunerModal(null, 'sniper'), 'Sniper Scope Input'],
    ...(['trial_a', 'trial_b', 'choose', 'done'] as const).flatMap((stage) =>
      (['micro', 'sniper'] as const).map((mode): [string, React.ReactElement, string] => [
        `TunerModal ${mode} ${stage}`,
        tunerModal(tunerSession(mode, stage)),
        stage === 'done' ? 'BLIND TUNING COMPLETE' : 'Four Targets',
      ]),
    ),
    [
      'PlaylistsModal',
      React.createElement(PlaylistsModal, {
        open: true,
        lang: 'en-US',
        playlists,
        scenarios,
        history,
        onClose: noop,
        onStartPlaylist: noop,
        onSaveCustomPlaylist: noop,
        onDeleteCustomPlaylist: noop,
      }),
      'AimLab Classic',
    ],
    [
      'PlaylistResultModal',
      React.createElement(PlaylistResultModal, {
        open: true,
        lang: 'en-US',
        playlist: BUILTIN_PLAYLISTS[0],
        runs: history,
        onClose: noop,
        onRestart: noop,
        onInspectRun: noop,
      }),
      'Four Targets',
    ],
    ['RankCardModal overview', rankCardModal('overview'), 'Export PNG'],
    ['RankCardModal benchmarks', rankCardModal('benchmarks'), 'Export PNG'],
    ...(['too_fast', 'too_slow', 'optimal', 'insufficient_data'] as const).flatMap((verdict) =>
      ['four-target', 'bot-tracking'].map((id): [string, React.ReactElement, string] => [
        `RunResultModal ${id} ${verdict}, with replay`,
        runResultModal(
          {
            ...makeRun('rr', id, verdict),
            missOffsets: [
              { dxDeg: 1, dyDeg: 1, hit: false },
              { dxDeg: 0.5, dyDeg: 0.4, hit: true, headshot: true },
            ],
            velocitySamples: [10, 80, 40, 120],
            replayFrames,
          },
          id,
        ),
        'Full path',
      ]),
    ),
    [
      'RunResultModal Pre-Aim, compacted',
      runResultModal(
        {
          ...makeRun('rp', 'preaim-peek', 'optimal'),
          preaimRouteId: PREAIM_ROUTE_CATALOG[0].id,
          preaimAngles,
          samplesCompacted: true,
          replayCompacted: true,
        },
        'preaim-peek',
      ),
      preaimAngles[0].calloutEn,
    ],
    [
      'ChunkErrorBoundary, missing chunk',
      failedBoundary(new TypeError('Failed to fetch dynamically imported module')),
      'This panel could not be loaded',
    ],
    ['ChunkErrorBoundary, crash', failedBoundary(new Error('x')), 'This panel ran into an error'],
  ];

  it.each(surfaces)('%s renders zero CJK', (_name, element, marker) => {
    const html = renderToStaticMarkup(element);
    expect(html).toContain(marker);
    expect(firstCjk(html)).toBeNull();
  });

  it('finds every built-in drill, route, and playlist by its exact id', () => {
    expect(scenarios).toHaveLength(73);
    const entries = buildPaletteEntries(paletteData);
    const found = (id: string, category: 'drills' | 'maps' | 'playlists'): string[] =>
      queryPalette(entries, id, category).flatMap((s) => s.hits.map((h) => h.entry.id));
    for (const s of scenarios) expect(found(s.id, 'drills')[0], s.id).toBe(`drill-${s.id}`);
    for (const r of PREAIM_ROUTE_CATALOG) {
      expect(found(r.id, 'maps')[0], r.id).toBe(`route-${r.id}`);
      expect(found(r.mapId, 'maps'), r.mapId).toContain(`route-${r.id}`);
    }
    for (const p of playlists) expect(found(p.id, 'playlists'), p.id).toContain(`playlist-${p.id}`);
  });

  it('shows the route and threat of a playlist step while its map pack is loading', () => {
    const routeName = (id: string): string => PREAIM_ROUTE_CATALOG.find((r) => r.id === id)!.nameEn;
    const run = (
      preaimRouteId: 'split-a-attack' | 'ascent-a-main',
      preaimThreatLevel: 'hard' | 'off',
    ) =>
      createPlaylistRun(
        {
          id: 'custom',
          name: 'Cold',
          subtitle: '',
          description: '',
          illustration: 'headshot',
          builtIn: false,
          items: [
            { scenarioId: 'preaim-peek', durationSec: 60, reps: 1, preaimRouteId, preaimThreatLevel },
          ],
        },
        scenarios,
      )!;
    const render = (activePlaylist: ReturnType<typeof run> | null): string =>
      renderToStaticMarkup(
        viewportHud(
          false,
          { preaimState: null, preaimRouteLoading: true },
          { activePlaylist, threatLevel: 'off', onChangePreaimThreatLevel: noop },
        ),
      );
    const selectedThreat = (html: string): string[] =>
      ['Off', 'Gold', 'Immortal', 'Radiant'].filter((label) => {
        const button = new RegExp(`<button[^>]*>${label}</button>`).exec(html)?.[0];
        expect(button, label).toBeDefined();
        return !button!.includes('transparent');
      });

    expect(settings.training.preaimRouteId).toBe('ascent-a-main');
    const cold = render(run('split-a-attack', 'hard'));
    expect(cold).toContain(`>${routeName('split-a-attack')}<`);
    expect(cold).not.toContain(`>${routeName('ascent-a-main')}<`);
    expect(selectedThreat(cold)).toEqual(['Immortal']);

    // Without a playlist step the player's own settings apply.
    const standalone = render(null);
    expect(standalone).toContain(`>${routeName('ascent-a-main')}<`);
    expect(selectedThreat(standalone)).toEqual(['Off']);
  });

  it('shows imported drills without copy of their own in English', () => {
    const imported = sanitizeSharedScenario({ name: 'Practice' })!;
    const localized = localizeScenario(imported, 'en-US');
    expect(localized).toEqual({
      ...imported,
      subtitle: 'Custom Scenario',
      description: 'Custom player-created training scenario.',
    });
    expect(localizeScenario(imported, 'zh-CN')).toBe(imported);
    const own = { ...imported, subtitle: '我的副标题', description: 'constructor' };
    expect(localizeScenario(own, 'en-US')).toBe(own);

    // Both surfaces get the drill as it is stored.
    const html = renderToStaticMarkup(libraryModal([imported]));
    expect(html).toContain('Custom Scenario');
    expect(firstCjk(html)).toBeNull();
    const entry = buildPaletteEntries({ ...paletteData, scenarios: [imported] }).find(
      (e) => e.id === `drill-${imported.id}`,
    )!;
    expect(entry).toMatchObject({ title: 'Practice', subtitle: 'Custom Scenario' });
    expect(firstCjk(`${entry.title} ${entry.subtitle} ${entry.badge}`)).toBeNull();

    // The stored copy stays neutral, so switching back to Chinese shows the Chinese default.
    saveCustomScenarios([imported]);
    saveSettings(makeSettings((d) => void (d.onboardingDone = true)));
    expect(firstCjk(renderToStaticMarkup(React.createElement(App)))).toBeNull();
    expect(loadCustomScenarios()[0].subtitle).toBe(imported.subtitle);
  });

  it('opens the first-run setup without loading another chunk', () => {
    saveSettings(makeSettings((d) => void (d.onboardingDone = false)));
    // A lazy modal would render nothing here, just as it does while the app is offline.
    expect(renderToStaticMarkup(React.createElement(App))).toContain(
      'aria-label="Game and sensitivity setup"',
    );
  });

  it('names keys in the requested language, or in the language of the document', () => {
    expect(formatKeyCode('Space', 'en-US')).toBe('Space');
    expect(formatKeyCode('ControlLeft', 'en-US')).toBe('Left Ctrl');
    expect(formatKeyCode('', 'en-US')).toBe('Unbound');
    expect(formatKeyCode('Space', 'zh-CN')).toBe('空格');
    expect(formatKeyCode('Space')).toBe('空格');
    const preview = (lang?: 'zh-CN' | 'en-US'): string =>
      renderToStaticMarkup(
        React.createElement(ScenarioPreviewCanvas, { scenario: scenario('four-target'), lang }),
      );
    expect(preview()).toContain('场景预览');

    vi.stubGlobal('document', { documentElement: { lang: 'en-US' } });
    expect(formatKeyCode('Space')).toBe('Space');
    expect(formatKeyCode('')).toBe('Unbound');
    expect(formatKeyCode('', 'zh-CN')).toBe('未绑定');
    expect(preview()).toContain('Four Targets scenario preview');
    expect(preview('zh-CN')).toContain('场景预览');
  });

  it('shows the playlist step route, threat and angle count in the right sidebar', () => {
    const selected = (html: string, label: string): string =>
      new RegExp(`<select[^>]*aria-label="${label}".*?<option[^>]*selected=""[^>]*>([^<]*)<`).exec(
        html,
      )![1];
    const plain = renderToStaticMarkup(rightSidebar());
    expect(selected(plain, 'Select Valorant map')).toContain('Ascent');

    const step = renderToStaticMarkup(
      rightSidebar({
        activePreaimRouteId: 'split-a-attack',
        activePreaimSpawnMode: 'random',
        threatLevel: 'hard',
      }),
    );
    const total = PREAIM_ROUTE_CATALOG.find((r) => r.id === 'split-a-attack')!.angles.length;
    expect(selected(step, 'Select Valorant map')).toContain('Split');
    expect(step).toContain('310ms');
    expect(plain).not.toContain('310ms');
    expect(step).toContain(`${getPreaimRandomSlotCount(total)}/${total} ANGLES`);

    const customPreaimAngles: CustomPreaimAngleInput[] = [
      {
        calloutZh: '甲',
        calloutEn: 'Alpha',
        stance: 'standing',
        position: [1, 0, -5],
        safePos: [0, 0, 0],
        peekPos: [1, 0, 0],
      },
    ];
    expect(
      renderToStaticMarkup(rightSidebar({ activePreaimSpawnMode: 'random', customPreaimAngles })),
    ).toContain('1/1 ANGLES');

    // The sidebar gets the same values as the map pack loader and the HUD.
    expect(readSource('App.tsx')).toMatch(
      /<RightSidebar\b[^]*?activePreaimRouteId=\{effectivePreaimRouteId\}[^]*?threatLevel=\{effectivePreaimThreatLevel\}[^]*?\/>/,
    );
  });

  it('offers Pre-Aim in the immersion dock and leaves the idle corner to the Ready card', () => {
    const dock = (props: Partial<React.ComponentProps<typeof ViewportHud>>): string => {
      const html = renderToStaticMarkup(viewportHud(true, {}, props));
      expect(html).not.toContain('RANGE //');
      return /data-testid="immersion-dock".*?<\/div>/.exec(html)![0];
    };
    expect(dock({ onStartPreaim: noop, scenario: scenario('four-target') })).toContain('Pre-Aim Drill');
    expect(dock({})).not.toContain('Pre-Aim Drill');
    expect(dock({})).toContain('Exit Immersion');
    expect(dock({ isFullscreen: true })).toContain('Exit Fullscreen');
    expect(renderToStaticMarkup(viewportHud(true, { phase: 'paused' }))).toContain('RANGE //');
  });

  it('paints accent buttons with the paired ink', () => {
    const rankCard = renderToStaticMarkup(
      React.createElement(RankCardModal, {
        open: true,
        history,
        scenarios,
        settings,
        onClose: noop,
        onPlayScenario: noop,
      }),
    );
    const runResult = renderToStaticMarkup(
      React.createElement(RunResultModal, {
        open: true,
        lang: 'en-US',
        run: makeRun('pb', 'four-target', 'optimal'),
        scenario: scenario('four-target'),
        previousBestScore: 100,
        onClose: noop,
        onRetry: noop,
        onApplySuggestedSens: noop,
      }),
    );
    const ink = 'style="background-color:var(--accent-red);color:var(--on-accent)"';
    for (const [html, label] of [
      [rankCard, 'Export PNG'],
      [runResult, 'NEW PB!'],
    ]) {
      const at = html.indexOf(label);
      expect(at, label).toBeGreaterThan(0);
      const opening = html.slice(0, at).lastIndexOf('class="inline-flex');
      expect(html.slice(opening, at), label).toContain(ink);
      expect(html.slice(opening, at), label).not.toContain('text-white');
    }
  });

  it.each(['Pizza', 'A Hell', 'ascent mid', '披萨房', 'prescription', '处方'])(
    'palette results for "%s" show only English copy',
    (query) => {
      const hits = queryPalette(buildPaletteEntries(paletteData), query, 'all').flatMap(
        (section) => section.hits,
      );
      expect(hits.length).toBeGreaterThan(0);
      const shown = hits.flatMap(({ entry, matchedAngles }) => [
        entry.title,
        entry.subtitle,
        entry.badge ?? '',
        ...matchedAngles.map((a) => a.calloutEn),
      ]);
      expect(firstCjk(shown.join('\n'))).toBeNull();
    },
  );

  it('renders the whole app in English, with and without the surrounding shell', () => {
    const renderApp = (immersionMode: boolean): string => {
      saveSettings(
        makeSettings((d) => {
          d.onboardingDone = true;
          d.display.immersionMode = immersionMode;
        }),
      );
      return renderToStaticMarkup(React.createElement(App));
    };
    const count = (html: string, needle: string): number => html.split(needle).length - 1;

    const cockpit = renderApp(false);
    expect(firstCjk(cockpit)).toBeNull();
    expect(count(cockpit, '<aside')).toBe(2);
    expect(cockpit).not.toContain('data-testid="immersion-dock"');
    expect(cockpit).not.toContain('role="dialog"');

    const immersion = renderApp(true);
    expect(firstCjk(immersion)).toBeNull();
    expect(count(immersion, '<aside')).toBe(0);
    expect(immersion).toContain('data-testid="immersion-dock"');
    expect(immersion).toContain('data-testid="topbar-immersion-toggle"');
    expect(immersion).toContain('data-testid="hud-start-cta"');

    for (const html of [cockpit, immersion]) expect(html).toContain('rounded-2xl border shadow-lg');

    // Fullscreen applies to the shell root, so everything around the range has to make way for it.
    vi.stubGlobal('document', { fullscreenElement: {}, documentElement: { lang: 'en-US' } });
    const fullscreen = renderApp(false);
    expect(firstCjk(fullscreen)).toBeNull();
    expect(count(fullscreen, '<aside')).toBe(0);
    expect(fullscreen).not.toContain('<header');
    expect(fullscreen).not.toContain('Fullscreen F11');
    expect(fullscreen).toMatch(/<main class="[^"]*\bgap-0 p-0"/);
    expect(fullscreen).toContain('rounded-none border-0 shadow-none');
    expect(fullscreen).not.toContain('rounded-2xl border shadow-lg');
    expect(fullscreen).toContain('data-testid="immersion-dock"');
    expect(fullscreen).toContain('Exit Fullscreen');
  });
});

describe('playlist session in the mounted app', () => {
  type Props = Record<string, (arg?: unknown) => void>;

  /** As much of a DOM node as react-dom, the modals and the engine touch. */
  class FakeNode {
    childNodes: FakeNode[] = [];
    parentNode: FakeNode | null = null;
    attributes = new Map<string, string>();
    style = { setProperty: noop };
    dataset = {};
    options = [];
    nodeValue = '';
    namespaceURI = 'http://www.w3.org/1999/xhtml';
    clientWidth = 1280;
    clientHeight = 720;
    addEventListener = noop;
    removeEventListener = noop;
    focus = noop;
    scrollTo = noop;
    contains = (): boolean => false;
    closest = (): null => null;
    querySelector = (): FakeNode | null => null;
    querySelectorAll = (): FakeNode[] => [];
    /** A 2D context whose methods all do nothing; WebGL is unavailable. */
    getContext = (id: string): unknown =>
      id === '2d'
        ? new Proxy({}, { get: () => () => ({ addColorStop: noop, width: 40 }), set: () => true })
        : null;
    getBoundingClientRect = () => ({ left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 });

    constructor(
      public nodeType: number,
      public nodeName: string,
      public ownerDocument: FakeNode | null,
    ) {}
    get tagName(): string {
      return this.nodeName;
    }
    get parentElement(): FakeNode | null {
      return this.parentNode;
    }
    get firstChild(): FakeNode | null {
      return this.childNodes[0] ?? null;
    }
    get lastChild(): FakeNode | null {
      return this.childNodes.at(-1) ?? null;
    }
    get nextSibling(): FakeNode | null {
      const siblings = this.parentNode?.childNodes ?? [];
      return siblings[siblings.indexOf(this) + 1] ?? null;
    }
    get textContent(): string {
      return this.nodeValue + this.childNodes.map((c) => c.textContent).join('');
    }
    set textContent(text: string) {
      this.nodeValue = text;
      this.childNodes = [];
    }
    appendChild(child: FakeNode): FakeNode {
      return this.insertBefore(child, null);
    }
    insertBefore(child: FakeNode, next: FakeNode | null): FakeNode {
      child.parentNode?.removeChild(child);
      this.childNodes.splice(next ? this.childNodes.indexOf(next) : this.childNodes.length, 0, child);
      child.parentNode = this;
      return child;
    }
    removeChild(child: FakeNode): FakeNode {
      this.childNodes = this.childNodes.filter((c) => c !== child);
      child.parentNode = null;
      return child;
    }
    setAttribute(name: string, value: unknown): void {
      this.attributes.set(name, String(value));
    }
    removeAttribute(name: string): void {
      this.attributes.delete(name);
    }
    getAttribute(name: string): string | null {
      return this.attributes.get(name) ?? null;
    }
    tree(): FakeNode[] {
      return [this as FakeNode, ...this.childNodes.flatMap((c) => c.tree())];
    }
    /** Handlers that React attached to this element. */
    get props(): Props {
      const key = Object.keys(this).find((k) => k.startsWith('__reactProps$'));
      return key ? (this as unknown as Record<string, Props>)[key] : {};
    }
  }

  /** Runs the real `App` with the real engine; only the browser around them is replaced. */
  async function mountApp() {
    const doc = new FakeNode(9, '#document', null);
    const element = (tag: string): FakeNode => new FakeNode(1, tag.toUpperCase(), doc);
    const dialog = (): FakeNode | null =>
      doc.tree().find((n) => n.getAttribute('role') === 'dialog') ?? null;
    const body = element('body');
    let clockMs = 1_000;
    let frames: Array<(ts: number) => void> = [];
    const keydown = new Set<(e: unknown) => void>();
    const events = { addEventListener: noop, removeEventListener: noop };
    const browser = {
      document: Object.assign(doc, {
        ...events,
        body,
        documentElement: element('html'),
        activeElement: body,
        pointerLockElement: null,
        fullscreenElement: null,
        exitPointerLock: noop,
        createElement: element,
        createElementNS: (_ns: string, tag: string) => element(tag),
        createTextNode: (text: string) =>
          Object.assign(new FakeNode(3, '#text', doc), { nodeValue: text }),
        querySelector: (selector: string) => (selector === '[role="dialog"]' ? dialog() : null),
      }),
      HTMLElement: FakeNode,
      HTMLInputElement: class {},
      HTMLTextAreaElement: class {},
      HTMLIFrameElement: class {},
      ResizeObserver: class {
        observe = noop;
        disconnect = noop;
      },
      navigator: { webdriver: true, userAgent: 'HeadlessTest' },
      getComputedStyle: () => ({ position: 'relative' }),
      requestAnimationFrame: (cb: (ts: number) => void) => frames.push(cb),
      cancelAnimationFrame: noop,
    };
    doc.appendChild(browser.document.documentElement).appendChild(body);
    for (const [name, value] of Object.entries(browser)) vi.stubGlobal(name, value);
    vi.stubGlobal('window', {
      ...browser,
      devicePixelRatio: 1,
      location: { hash: '', pathname: '/', search: '' },
      setTimeout,
      clearTimeout,
      addEventListener: (type: string, fn: (e: unknown) => void) =>
        void (type === 'keydown' && keydown.add(fn)),
      removeEventListener: (_type: string, fn: (e: unknown) => void) => void keydown.delete(fn),
    });
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => clockMs);

    // react-dom looks for a DOM while it is being imported.
    const { createRoot } = await import('react-dom/client');
    const root = createRoot(body.appendChild(element('div')) as unknown as Element);
    await React.act(async () => root.render(React.createElement(App)));

    /** Lazy modals arrive some time after the click that opens them. */
    const find = async (what: string, get: () => FakeNode | null | undefined): Promise<FakeNode> => {
      for (let i = 0; i < 200; i++) {
        const node = get();
        if (node) return node;
        await React.act(async () => void (await new Promise((resolve) => setTimeout(resolve, 10))));
      }
      throw new Error(`No ${what} in: ${body.textContent.slice(0, 400)}`);
    };
    return {
      body,
      dialog,
      find,
      /** Clicks the last, i.e. innermost, clickable element with this text or label. */
      click: async (label: string): Promise<void> => {
        const target = await find(label, () =>
          doc
            .tree()
            .filter(
              (n) =>
                n.props.onClick &&
                (n.textContent.includes(label) || n.getAttribute('aria-label') === label),
            )
            .at(-1),
        );
        await React.act(async () => target.props.onClick({ stopPropagation: noop }));
      },
      press: (code: string): Promise<void> =>
        React.act(async () => {
          const event = { code, target: null, preventDefault: noop, stopImmediatePropagation: noop };
          for (const fn of [...keydown]) fn(event);
        }),
      play: async (seconds: number): Promise<void> => {
        for (let i = 0; i < seconds * 60; i++) {
          clockMs += 1000 / 60;
          await React.act(async () => {
            for (const frame of frames.splice(0)) frame(clockMs);
          });
        }
      },
      unmount: async (): Promise<void> => {
        await React.act(async () => root.unmount());
        frames = [];
        clock.mockRestore();
      },
    };
  }

  const savedAngles = (): Record<string, string[]> =>
    Object.fromEntries(
      Object.entries(loadCustomPreaimOverlays()).map(([id, o]) => [id, o!.angles.map((a) => a.calloutEn)]),
    );

  it.each([
    ['the summary', []],
    ['a run inspected from the summary', ['Tactical Map Pre-Aim']],
  ])('plays official angles only and returns to the own route after closing %s', async (_name, path) => {
    const overlay = (routeId: 'ascent-a-main' | 'split-a-attack') => ({
      routeId,
      name: 'Mine',
      updatedAt: 1,
      angles: ['Alpha', 'Bravo'].map((calloutEn): CustomPreaimAngleInput => ({
        calloutZh: calloutEn,
        calloutEn,
        stance: 'standing',
        position: [1, 0, -5],
        safePos: [0, 0, 0],
        peekPos: [1, 0, 0],
      })),
    });
    saveCustomPreaimOverlays({
      'ascent-a-main': overlay('ascent-a-main'),
      'split-a-attack': overlay('split-a-attack'),
    });
    saveCustomPlaylists([
      {
        id: 'pl-mine',
        name: 'My Split List',
        subtitle: '',
        description: '',
        illustration: 'warmup',
        builtIn: false,
        items: [
          { scenarioId: 'preaim-peek', durationSec: 5, reps: 1, preaimRouteId: 'split-a-attack' },
        ],
      },
    ]);
    saveSettings(
      makeSettings((d) => {
        d.onboardingDone = true;
        d.training.countdownSec = 0;
        expect(d.training.preaimRouteId).toBe('ascent-a-main');
      }),
    );

    const app = await mountApp();
    try {
      // A checkpoint of the single drill must not show up as if it applied to the playlist step.
      await app.click('Tactical Map Pre-Aim');
      const checkpoint = await app.find('checkpoint selector', () =>
        app.body
          .tree()
          .find((n) => n.nodeName === 'SELECT' && n.textContent.startsWith('Full Pass (#1)')),
      );
      await React.act(async () => checkpoint.props.onChange({ target: { value: '1' } }));
      expect(app.body.textContent).toContain('Checkpoint #2');

      await app.click('Playlists');
      await app.click('My Split List');
      await app.click('Start Playlist');
      await app.play(1);
      expect(app.dialog()).toBeNull();
      expect(app.body.textContent).not.toContain('Checkpoint #2');
      for (const code of ['KeyB', 'KeyN', 'KeyM']) await app.press(code);
      const untouched = ['Alpha', 'Bravo'];
      expect(savedAngles()).toEqual({ 'ascent-a-main': untouched, 'split-a-attack': untouched });

      await app.play(5);
      await app.find('summary', () =>
        app.dialog()?.textContent.includes('Training Playlist Completed') ? app.dialog() : null,
      );
      for (const label of path) await app.click(label);
      await app.click('Close dialog');
      expect(app.dialog()).toBeNull();
      expect(app.body.textContent).toContain('Checkpoint #2');

      // The engine is on the player's route again and extends the angles saved for it.
      await app.press('KeyM');
      expect(savedAngles()).toEqual({
        'ascent-a-main': [...untouched, 'Custom Hold #3'],
        'split-a-attack': untouched,
      });
    } finally {
      await app.unmount();
    }
  });
});

describe('service worker', () => {
  const ORIGIN = 'https://openaim.test';
  const ENTRY_ASSETS = [
    '/assets/index-Dw9iCYfa.js',
    '/assets/react-vendor-BjXWrvmJ.js',
    '/assets/three-vendor-_8W1KxEq.js',
    '/assets/index-DgUz5Mp-.css',
  ];
  const INDEX_HTML = `<!doctype html><link rel="icon" href="/icon.svg" />
    <script type="module" crossorigin src="${ENTRY_ASSETS[0]}"></script>
    <link rel="modulepreload" crossorigin href="${ENTRY_ASSETS[1]}">
    <link rel="modulepreload" crossorigin href="${ENTRY_ASSETS[2]}">
    <link rel="stylesheet" crossorigin href="${ENTRY_ASSETS[3]}"><div id="root"></div>`;

  type Listener = (event: Record<string, unknown>) => void;
  const pathOf = (req: string | { url: string }): string =>
    new URL(typeof req === 'string' ? req : req.url, ORIGIN).pathname;

  /** Runs the shipped worker against an in-memory server and Cache Storage. */
  function bootWorker(missing: string[] = []) {
    const background: Array<Promise<unknown>> = [];
    const listeners = new Map<string, Listener>();
    const stores = new Map<string, Map<string, Response>>();
    const open = async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        put: async (req: string | { url: string }, res: Response) => void store.set(pathOf(req), res),
        match: async (req: string | { url: string }) => store.get(pathOf(req))?.clone(),
      };
    };
    const state = { online: true, skippedWaiting: false, html: INDEX_HTML, fetched: [] as string[] };
    /** Responses of these paths are held back until their promise resolves. */
    const gates = new Map<string, Promise<void>>();
    const fetchStub = async (req: string | { url: string }): Promise<Response> => {
      if (!state.online) throw new TypeError('Failed to fetch');
      const path = pathOf(req);
      state.fetched.push(path);
      await gates.get(path);
      if (missing.includes(path)) return new Response('', { status: 404 });
      const isDocument = path === '/' || path === '/index.html';
      return new Response(isDocument ? state.html : `body of ${path}`, {
        headers: { 'content-type': isDocument ? 'text/html' : 'application/octet-stream' },
      });
    };
    const context = {
      URL,
      Request: class {
        url: string;
        constructor(url: string) {
          this.url = new URL(url, ORIGIN).href;
        }
      },
      fetch: fetchStub,
      caches: {
        open,
        keys: async () => [...stores.keys()],
        delete: async (name: string) => stores.delete(name),
        match: async (req: string) => {
          for (const store of stores.values()) {
            const hit = store.get(pathOf(req));
            if (hit) return hit.clone();
          }
          return undefined;
        },
      },
      self: {
        location: { origin: ORIGIN },
        clients: { claim: async () => {} },
        skipWaiting: async () => void (state.skippedWaiting = true),
        addEventListener: (type: string, fn: Listener) => void listeners.set(type, fn),
      },
    };
    runInContext(readSource('../public/sw.js'), createContext(context));

    const lifecycle = async (type: 'install' | 'activate'): Promise<void> => {
      const pending: Array<Promise<unknown>> = [];
      listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => pending.push(p) });
      expect(pending).toHaveLength(1);
      await Promise.all(pending);
    };
    const request = async (path: string, mode = 'cors'): Promise<Response> => {
      let answer: Promise<Response> | undefined;
      listeners.get('fetch')!({
        request: { url: ORIGIN + path, method: 'GET', mode },
        waitUntil: (p: Promise<unknown>) => void background.push(p),
        respondWith: (p: Promise<Response>) => {
          answer = p;
        },
      });
      expect(answer, path).toBeDefined();
      return answer!;
    };
    /** Waits for the cache updates that outlive their response. Fails if one of them rejects. */
    const idle = async (): Promise<void> => void (await Promise.all(background.splice(0)));
    return { state, stores, gates, background, open, lifecycle, request, idle };
  }

  it('can start the new release offline right after an upgrade', async () => {
    const { state, stores, open, lifecycle, request } = bootWorker();
    await (await open('openaim-shell-v6')).put('/index.html', new Response('old release'));

    await lifecycle('install');
    expect(state.skippedWaiting).toBe(true);
    await lifecycle('activate');
    expect([...stores.keys()]).toEqual(['openaim-shell-v7']);
    expect([...stores.get('openaim-shell-v7')!.keys()].sort()).toEqual(
      ['/', '/index.html', '/manifest.webmanifest', '/icon.svg', ...ENTRY_ASSETS].sort(),
    );

    state.online = false;
    const page = await request('/', 'navigate');
    const html = await page.text();
    const referenced = html.match(/\/assets\/[^"]+/g)!;
    expect(referenced).toEqual(ENTRY_ASSETS);
    for (const path of referenced) {
      const res = await request(path);
      expect(res.status, path).toBe(200);
      expect(await res.text()).toBe(`body of ${path}`);
    }
  });

  it('replaces the offline document only together with its entry bundles', async () => {
    const nextEntry = '/assets/index-NEXT0001.js';
    const missing = [nextEntry];
    const { state, lifecycle, request, idle } = bootWorker(missing);
    await lifecycle('install');
    await lifecycle('activate');
    const offlineStart = async (): Promise<string> => {
      state.online = false;
      const html = await (await request('/', 'navigate')).text();
      for (const path of html.match(/\/assets\/[^"]+/g)!) {
        expect(await (await request(path)).text()).toBe(`body of ${path}`);
      }
      state.online = true;
      return html;
    };

    // The new document arrives, but the connection drops before its entry bundle does.
    state.html = INDEX_HTML.replace(ENTRY_ASSETS[0], nextEntry);
    expect(await (await request('/', 'navigate')).text()).toBe(state.html);
    await idle();
    expect(await offlineStart()).toBe(INDEX_HTML);

    missing.length = 0;
    state.fetched.length = 0;
    await request('/', 'navigate');
    await idle();
    expect(await offlineStart()).toBe(state.html);
    // Bundles that both releases share are immutable and not downloaded again.
    expect(state.fetched).toEqual(['/', nextEntry]);
  });

  it.each([
    ['a maintenance page', '<!doctype html><title>Maintenance</title>'],
    ['a portal with assets of its own', '<script src="/assets/portal.js"></script><p>Log in</p>'],
    ['an app shell without bundles', '<!doctype html><div id="root"></div>'],
  ])('never keeps %s as the offline document', async (_name, html) => {
    const { state, lifecycle, request, idle } = bootWorker();
    await lifecycle('install');
    await lifecycle('activate');
    state.html = html;
    expect(await (await request('/', 'navigate')).text()).toBe(html);
    await idle();
    state.online = false;
    expect(await (await request('/', 'navigate')).text()).toBe(INDEX_HTML);

    const fresh = bootWorker();
    fresh.state.html = html;
    await expect(fresh.lifecycle('install')).rejects.toThrow('Invalid OpenAim shell document');
    expect(fresh.state.skippedWaiting).toBe(false);
  });

  it('never lets a slow older navigation replace a newer document', async () => {
    const { state, gates, background, lifecycle, request, idle } = bootWorker();
    await lifecycle('install');
    await lifecycle('activate');
    const [entryB, entryC] = ['/assets/index-BBBBBBBB.js', '/assets/index-CCCCCCCC.js'];
    let releaseB = noop;
    gates.set(entryB, new Promise((resolve) => (releaseB = resolve)));

    state.html = INDEX_HTML.replace(ENTRY_ASSETS[0], entryB);
    await request('/', 'navigate');
    const documentC = (state.html = INDEX_HTML.replace(ENTRY_ASSETS[0], entryC));
    await request('/', 'navigate');
    expect(background).toHaveLength(2);
    await background[1];
    const offlineDocument = async (): Promise<string> => {
      state.online = false;
      const html = await (await request('/', 'navigate')).text();
      state.online = true;
      return html;
    };
    releaseB();
    await idle();
    expect(state.fetched).toEqual(expect.arrayContaining([entryB, entryC]));
    expect(await offlineDocument()).toBe(documentC);
  });

  it('does not take over with an incomplete release', async () => {
    const { state, stores, lifecycle } = bootWorker([ENTRY_ASSETS[2]]);
    await expect(lifecycle('install')).rejects.toThrow(ENTRY_ASSETS[2]);
    expect(state.skippedWaiting).toBe(false);
    expect(stores.get('openaim-shell-v7')!.has('/index.html')).toBe(false);
  });
});

describe('deploy script', () => {
  const REMOTE_SCRIPT = /<<'REMOTE'\n([^]*?)\nREMOTE\n/.exec(readSource('../deploy/deploy.sh'))![1];
  const PACKS = [1, 2, 3, 4, 5].map((n) => `preaim-pack-${n}-HASH.js`);
  let dir: string;

  const write = (path: string, text: string): void => {
    fs.mkdirSync(`${dir}/${path}`.replace(/\/[^/]*$/, ''), { recursive: true });
    fs.writeFileSync(`${dir}/${path}`, text, { mode: 0o755 });
  };
  const read = (path: string): string => fs.readFileSync(`${dir}/${path}`, 'utf8');
  const inode = (path: string): number => fs.statSync(`${dir}/${path}`).ino;
  const entries = (): string[] =>
    (fs.readdirSync(`${dir}/srv`) as string[]).filter((n) => !n.startsWith('.deploy.lock')).sort();

  beforeEach(() => {
    dir = fs.mkdtempSync(`${tmpdir()}/openaim-deploy-test-`);
    // A container keeps the directory that was mounted when it was created, by inode.
    write(
      'bin/docker',
      `#!/bin/sh
n=$(($(cat ../calls 2>/dev/null || echo 0) + 1)); echo "$n" > ../calls
if [ -f ../docker-down ] || [ "$n" = "$(cat ../docker-fails-on 2>/dev/null)" ]; then echo "Cannot connect to the Docker daemon" >&2; exit 1; fi
ls -di dist | awk '{print $1}' > ../mounted
`,
    );
    write(
      'bin/curl',
      `#!/bin/sh
# nginx workers are not root: without world access to the mounted directory they answer 403.
case "$(ls -ld dist)" in d??????r-x*) ;; *) echo "403 Forbidden" >&2; exit 22 ;; esac
if grep -q broken dist/index.html; then exit 22; fi
echo '<div id="root"></div>'
`,
    );
    write('bin/sleep', '#!/bin/sh\n');
    write('srv/dist/index.html', 'release A');
    write('srv/dist/assets/index-A.js', 'A');
    write('srv/nginx.conf', 'nginx A');
    write('srv/docker-compose.yml', 'compose A');
    write('srv/release-assets.txt', 'index-A.js\n');
    stage();
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function stage(index = '<script src="/assets/index-B.js"></script>', packs = PACKS): void {
    const root = 'srv/.dist.stage.run';
    fs.rmSync(`${dir}/${root}`, { recursive: true, force: true });
    write(`${root}/index.html`, index);
    write(`${root}/assets/index-B.js`, 'B');
    for (const pack of packs) write(`${root}/assets/${pack}`, 'pack');
    write(`${root}/.config/nginx.conf`, 'nginx B');
    write(`${root}/.config/docker-compose.yml`, 'compose B');
  }

  function deploy(): { ok: boolean; stderr: string } {
    try {
      execFileSync('sh', ['-s', '--', `${dir}/srv`, 'run', '1'], {
        input: REMOTE_SCRIPT,
        env: { PATH: `${dir}/bin:/usr/bin:/bin:/usr/sbin:/sbin` },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      return { ok: true, stderr: '' };
    } catch (error) {
      return { ok: false, stderr: String((error as { stderr: unknown }).stderr) };
    }
  }

  function expectReleaseA(oldInode: number): void {
    expect(entries()).toEqual(['dist', 'docker-compose.yml', 'nginx.conf', 'release-assets.txt']);
    expect(inode('srv/dist')).toBe(oldInode);
    expect(read('srv/dist/index.html')).toBe('release A');
    expect(fs.readdirSync(`${dir}/srv/dist/assets`)).toEqual(['index-A.js']);
    expect(read('srv/nginx.conf')).toBe('nginx A');
    expect(read('srv/docker-compose.yml')).toBe('compose A');
    expect(read('srv/release-assets.txt')).toBe('index-A.js\n');
  }

  it('installs a healthy release, keeps superseded chunks, and leaves nothing behind', () => {
    expect(deploy()).toEqual({ ok: true, stderr: '' });
    expect(entries()).toEqual(['dist', 'docker-compose.yml', 'nginx.conf', 'release-assets.txt']);
    expect(read('srv/nginx.conf')).toBe('nginx B');
    expect((fs.readdirSync(`${dir}/srv/dist/assets`) as string[]).sort()).toEqual(
      ['index-A.js', 'index-B.js', ...PACKS].sort(),
    );
    expect(read('srv/release-assets.txt').trim().split('\n')).toEqual(['index-B.js', ...PACKS]);
    expect(Number(read('mounted'))).toBe(inode('srv/dist'));
  });

  it('hands the mounted directory back when the container could not be recreated', () => {
    const before = inode('srv/dist');
    write('docker-down', '');
    const { ok, stderr } = deploy();
    expect(ok).toBe(false);
    expect(stderr).toContain('Cannot connect to the Docker daemon');
    expectReleaseA(before);
  });

  it('remounts the previous release when the new one does not serve the application', () => {
    const before = inode('srv/dist');
    stage('broken');
    const { ok, stderr } = deploy();
    expect(ok).toBe(false);
    expect(stderr).toContain('does not serve the application');
    expectReleaseA(before);
    expect(read('calls').trim()).toBe('2');
    expect(Number(read('mounted'))).toBe(before);
  });

  it('keeps the mounted release and the backup when the rollback cannot recreate the container', () => {
    const before = inode('srv/dist');
    stage('broken candidate');
    write('docker-fails-on', '2');
    const { ok, stderr } = deploy();
    expect(ok).toBe(false);
    expect(stderr).toContain('Could not recreate the container for the previous release');
    expect(stderr).toContain('It still serves dist.failed.run');
    expect(read('calls').trim()).toBe('2');

    // The container still runs on the candidate, whose files must not vanish under it.
    expect(Number(read('mounted'))).toBe(inode('srv/dist.failed.run'));
    expect(read('srv/dist.failed.run/index.html')).toBe('broken candidate');
    expect(read('srv/dist.failed.run/assets/index-B.js')).toBe('B');
    // The next start of a container uses the previous release again.
    expect(inode('srv/dist')).toBe(before);
    expect(read('srv/dist/index.html')).toBe('release A');
    for (const root of ['srv', 'srv/.config.old.run']) {
      expect(read(`${root}/nginx.conf`), root).toBe('nginx A');
      expect(read(`${root}/docker-compose.yml`), root).toBe('compose A');
      expect(read(`${root}/release-assets.txt`), root).toBe('index-A.js\n');
    }
    expect(entries()).toEqual([
      '.config.old.run',
      'dist',
      'dist.failed.run',
      'docker-compose.yml',
      'nginx.conf',
      'release-assets.txt',
    ]);
  });

  const mode = (path: string): number => fs.statSync(`${dir}/${path}`).mode & 0o777;

  it('publishes a private upload so that nginx workers can read it', () => {
    fs.chmodSync(`${dir}/srv/.dist.stage.run`, 0o700);
    fs.chmodSync(`${dir}/srv/.dist.stage.run/index.html`, 0o600);
    fs.chmodSync(`${dir}/srv/.dist.stage.run/assets`, 0o700);
    fs.chmodSync(`${dir}/srv/dist/assets/index-A.js`, 0o600);
    expect(deploy()).toEqual({ ok: true, stderr: '' });
    expect(mode('srv/dist')).toBe(0o755);
    expect(mode('srv/dist/assets')).toBe(0o755);
    expect(mode('srv/dist/index.html')).toBe(0o644);
    expect(mode('srv/dist/assets/index-A.js')).toBe(0o644);
  });

  it.each([
    ['', 0o700, 'release root is not world-readable'],
    ['/index.html', 0o600, 'index.html is not world-readable'],
  ])('rejects a release whose "%s" stays private', (path, privateMode, message) => {
    const before = inode('srv/dist');
    fs.chmodSync(`${dir}/srv/.dist.stage.run${path}`, privateMode);
    write('bin/chmod', '#!/bin/sh\n');
    expect(deploy().stderr).toContain(message);
    expectReleaseA(before);
    expect(fs.existsSync(`${dir}/calls`)).toBe(false);
  });

  it('carries a build from its private temporary directory to a readable live release', () => {
    // The whole script, with stand-ins for the build tools and for the connection to the server.
    write('repo/deploy/deploy.sh', readSource('../deploy/deploy.sh'));
    write('repo/deploy/nginx.conf', 'nginx B');
    write('repo/deploy/docker-compose.yml', 'compose B');
    write('repo/node_modules/.bin/tsc', '#!/bin/sh\n');
    write(
      'repo/node_modules/.bin/vite',
      `#!/bin/sh
umask 077
ls -ld "$3" > "${dir}/build-root"
mkdir "$3/assets"
echo '<script src="/assets/index-B.js"></script>' > "$3/index.html"
for name in index-B.js ${PACKS.join(' ')}; do echo B > "$3/assets/$name"; done
`,
    );
    write('bin/ssh', '#!/bin/sh\nshift\nexec sh -c "$*"\n');
    write('bin/scp', '#!/bin/sh\ncp "$2" "$3" "${4#*:}"\n');
    // Like GNU tar as root: restores the archived modes, including the one of the root directory.
    write(
      'bin/tar',
      `#!/bin/sh
for arg do
  shift
  case "$arg" in --warning=*) ;; *) set -- "$@" "$arg" ;; esac
done
exec /usr/bin/tar -p "$@"
`,
    );
    write('tmp/.keep', '');
    fs.rmSync(`${dir}/srv/.dist.stage.run`, { recursive: true });
    const output: string = execFileSync('bash', [`${dir}/repo/deploy/deploy.sh`], {
      encoding: 'utf8',
      env: {
        PATH: `${dir}/bin:/usr/bin:/bin:/usr/sbin:/sbin`,
        TMPDIR: `${dir}/tmp`,
        DEPLOY_HOST: 'server',
        DEPLOY_DIR: `${dir}/srv`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    expect(output).toContain('Deployed to server:');
    expect(read('build-root')).toMatch(/^drwxr-xr-x/);
    expect(mode('srv/dist')).toBe(0o755);
    expect(mode('srv/dist/assets')).toBe(0o755);
    expect(mode('srv/dist/index.html')).toBe(0o644);
    expect(mode(`srv/dist/assets/${PACKS[4]}`)).toBe(0o644);
    expect(read('srv/nginx.conf')).toBe('nginx B');
    expect(entries()).toEqual(['dist', 'docker-compose.yml', 'nginx.conf', 'release-assets.txt']);
    expect(fs.readdirSync(`${dir}/tmp`)).toEqual(['.keep']);
  });

  it.each(PACKS)('rejects an upload without %s before touching the live release', (pack) => {
    const before = inode('srv/dist');
    stage(undefined, PACKS.filter((p) => p !== pack));
    // An empty file is as bad as a missing one.
    write(`srv/.dist.stage.run/assets/${pack}`, '');
    expect(deploy().stderr).toContain(`missing map pack ${pack.split('-')[2]}`);
    expectReleaseA(before);
    expect(fs.existsSync(`${dir}/calls`)).toBe(false);
  });

  it('keeps the files of a failed first deploy, which has nothing to return to', () => {
    for (const name of ['dist', 'nginx.conf', 'docker-compose.yml', 'release-assets.txt']) {
      fs.rmSync(`${dir}/srv/${name}`, { recursive: true });
    }
    write('docker-down', '');
    expect(deploy().ok).toBe(false);
    expect(entries()).toEqual(['dist', 'docker-compose.yml', 'nginx.conf', 'release-assets.txt']);
    expect(read('srv/nginx.conf')).toBe('nginx B');
  });
});

describe('Windows Chrome full-window ViewportLockShield & post-unlock inertia guard', () => {
  it('renders zero-CJK full-window lock shields in en-US, re-locks on primary mousedown, and arms 380ms post-unlock inertia guard', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('navigator', {
        webdriver: false,
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/134.0.0.0',
      });
      const { ViewportLockShield, POST_UNLOCK_INERTIA_MS } = await import(
        '../../components/shell/ViewportLockShield'
      );
      const hudStore = createHudStore(30);
      let lockCalls = 0;
      let pauseCalls = 0;
      let fullscreenCalls = 0;

      // 1. Live unlocked ('unlocked' and 'error') in en-US: zero CJK, full-window z-[95] shield
      for (const status of ['unlocked', 'error'] as const) {
        hudStore.setSnapshot({
          ...hudStore.getSnapshot(),
          phase: 'running',
          pointerLocked: false,
          pointerLockStatus: status,
        });
        const html = renderToStaticMarkup(
          React.createElement(ViewportLockShield, {
            hudStore,
            lang: 'en-US',
            hasActiveModal: false,
            isFullscreen: false,
            onRequestLock: () => {
              lockCalls += 1;
            },
            onPause: () => {
              pauseCalls += 1;
            },
            onToggleFullscreen: () => {
              fullscreenCalls += 1;
            },
          }),
        );
        expect(html).toContain('data-testid="aim-lock-shield"');
        expect(html).toContain('fixed inset-0 z-[95]');
        expect(/[\u3400-\u9FFF\uF900-\uFAFF]/.test(html)).toBe(false);
      }

      // 2. Mount live React root to verify mousedown re-lock & 380ms post-unlock inertia guard lifecycle
      const docListeners = new Map<string, Set<() => void>>();
      const noop = () => {};
      class TestNode {
        childNodes: TestNode[] = [];
        parentNode: TestNode | null = null;
        nodeValue = '';
        style: Record<string, string> = {};
        dataset: Record<string, string> = {};
        attributes = new Map<string, string>();
        addEventListener = noop;
        removeEventListener = noop;
        constructor(
          public nodeType: number,
          public nodeName: string,
          public ownerDocument: TestNode | null,
        ) {}
        get tagName(): string {
          return this.nodeName;
        }
        get firstChild(): TestNode | null {
          return this.childNodes[0] ?? null;
        }
        appendChild(c: TestNode): TestNode {
          return this.insertBefore(c, null);
        }
        insertBefore(c: TestNode, next: TestNode | null): TestNode {
          c.parentNode?.removeChild(c);
          this.childNodes.splice(
            next ? this.childNodes.indexOf(next) : this.childNodes.length,
            0,
            c,
          );
          c.parentNode = this;
          return c;
        }
        removeChild(c: TestNode): TestNode {
          this.childNodes = this.childNodes.filter((n) => n !== c);
          c.parentNode = null;
          return c;
        }
        setAttribute(k: string, v: unknown): void {
          this.attributes.set(k, String(v));
        }
        removeAttribute(k: string): void {
          this.attributes.delete(k);
        }
        getAttribute(k: string): string | null {
          return this.attributes.get(k) ?? null;
        }
        tree(): TestNode[] {
          return [this, ...this.childNodes.flatMap((c) => c.tree())];
        }
        get props(): Record<string, (...args: unknown[]) => void> {
          const key = Object.keys(this).find((k) => k.startsWith('__reactProps$'));
          return key
            ? (this as unknown as Record<string, Record<string, (...args: unknown[]) => void>>)[key]
            : {};
        }
      }

      const doc = new TestNode(9, '#document', null);
      const makeEl = (tag: string) => new TestNode(1, tag.toUpperCase(), doc);
      const body = makeEl('body');
      doc.appendChild(makeEl('html')).appendChild(body);
      const fakeDoc = Object.assign(doc, {
        body,
        documentElement: doc.firstChild,
        activeElement: body,
        createElement: makeEl,
        createElementNS: (_ns: string, tag: string) => makeEl(tag),
        createTextNode: (t: string) => Object.assign(new TestNode(3, '#text', doc), { nodeValue: t }),
        addEventListener: (type: string, fn: () => void) => {
          if (!docListeners.has(type)) docListeners.set(type, new Set());
          docListeners.get(type)!.add(fn);
        },
        removeEventListener: (type: string, fn: () => void) => docListeners.get(type)?.delete(fn),
      });
      vi.stubGlobal('document', fakeDoc);
      vi.stubGlobal('HTMLElement', TestNode);
      vi.stubGlobal('HTMLIFrameElement', class {});
      vi.stubGlobal('window', {
        document: fakeDoc,
        HTMLElement: TestNode,
        HTMLIFrameElement: class {},
        setTimeout,
        clearTimeout,
        addEventListener: noop,
        removeEventListener: noop,
      });
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

      const { createRoot } = await import('react-dom/client');
      const host = body.appendChild(makeEl('div'));
      const root = createRoot(host as unknown as Element);

      await React.act(async () => {
        root.render(
          React.createElement(ViewportLockShield, {
            hudStore,
            lang: 'zh-CN',
            hasActiveModal: false,
            isFullscreen: false,
            onRequestLock: () => {
              lockCalls += 1;
            },
            onPause: () => {
              pauseCalls += 1;
            },
            onToggleFullscreen: () => {
              fullscreenCalls += 1;
            },
          }),
        );
      });

      const byTestId = (id: string) =>
        host.tree().find((n) => n.getAttribute('data-testid') === id) ?? null;

      // Primary mousedown anywhere on the full-window shield re-locks immediately; right-click does not
      const shield = byTestId('aim-lock-shield')!;
      expect(shield).not.toBeNull();
      await React.act(async () => {
        shield.props.onMouseDown({ button: 2, preventDefault: noop, stopPropagation: noop });
      });
      expect(lockCalls).toBe(0);
      await React.act(async () => {
        shield.props.onMouseDown({ button: 0, preventDefault: noop, stopPropagation: noop });
      });
      expect(lockCalls).toBe(1);

      // Action buttons inside the shield card trigger Fullscreen+Lock and Pause without double-firing backdrop
      const fsBtn = byTestId('aim-lock-fullscreen-btn')!;
      await React.act(async () => {
        fsBtn.props.onClick({ stopPropagation: noop });
      });
      expect(fullscreenCalls).toBe(1);
      expect(lockCalls).toBe(2);

      const pauseBtn = byTestId('aim-lock-pause-btn')!;
      await React.act(async () => {
        pauseBtn.props.onClick({ stopPropagation: noop });
      });
      expect(pauseCalls).toBe(1);

      // Transition to locked running -> shield unmounts cleanly
      await React.act(async () => {
        hudStore.setSnapshot({
          ...hudStore.getSnapshot(),
          phase: 'running',
          pointerLocked: true,
          pointerLockStatus: 'locked_raw',
        });
      });
      expect(byTestId('aim-lock-shield')).toBeNull();
      expect(byTestId('pause-perimeter-shield')).toBeNull();

      // Simulate involuntary mid-flick Windows Chrome pointer lock drop (pointerLocked: true -> false into 'paused')
      await React.act(async () => {
        hudStore.setSnapshot({
          ...hudStore.getSnapshot(),
          phase: 'paused',
          pointerLocked: false,
          pointerLockStatus: 'unlocked',
        });
      });
      expect(byTestId('pause-perimeter-shield')).not.toBeNull();
      expect(byTestId('unlock-inertia-guard')).not.toBeNull();

      // After POST_UNLOCK_INERTIA_MS (380ms), the inertia guard clears while the perimeter shield continues protecting sidebars/topbar
      await React.act(async () => {
        vi.advanceTimersByTime(POST_UNLOCK_INERTIA_MS + 20);
      });
      expect(byTestId('unlock-inertia-guard')).toBeNull();
      expect(byTestId('pause-perimeter-shield')).not.toBeNull();

      await React.act(async () => root.unmount());
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

// @ts-expect-error The project has no `@types/node`; Vitest runs in Node.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
// @ts-expect-error See above.
import { createContext, runInContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { CommandPaletteModal } from '../../components/modals/CommandPaletteModal';
import { buildPaletteEntries, queryPalette } from '../../components/modals/commandPaletteIndex';
import { ComprehensiveResultModal } from '../../components/modals/ComprehensiveResultModal';
import { HistoryModal } from '../../components/modals/HistoryModal';
import { MetricsInfoModal } from '../../components/modals/MetricsInfoModal';
import { PlaylistsModal } from '../../components/modals/PlaylistsModal';
import { RankCardModal } from '../../components/modals/RankCardModal';
import { RunResultModal } from '../../components/modals/RunResultModal';
import { ScenarioEditorModal } from '../../components/modals/ScenarioEditorModal';
import { withAutoComplementaryHit } from '../../components/modals/settings/SceneCrosshairTabs';
import { applySceneEdit } from '../../components/modals/settings/sceneThemeLink';
import { SettingsModal } from '../../components/modals/settings/SettingsModal';
import { ThemeStudioModal } from '../../components/modals/ThemeStudioModal';
import { TrendModal } from '../../components/modals/TrendModal';
import { LeftSidebar, TopBar, ViewportHud } from '../../components/shell';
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
} from '../appCore';
import { PREAIM_ROUTES } from '../preaimMaps';

const CJK = /[　-〿㐀-䶿一-鿿豈-﫿＀-￯]/;
const noop = (): void => {};
const SRC_ROOT = new URL('../../', import.meta.url);

function readSource(path: string): string {
  return readFileSync(new URL(path, SRC_ROOT), 'utf8') as string;
}

/** Text around the first CJK character, so that a failure names the missing translation. */
function firstCjk(text: string): string | null {
  const at = text.search(CJK);
  return at < 0 ? null : text.slice(Math.max(0, at - 60), at + 40);
}

/** Paths of every `.tsx` file under `dir`, relative to `src/`. */
function listTsx(dir: string): string[] {
  return (readdirSync(new URL(`${dir}/`, SRC_ROOT), { recursive: true }) as string[])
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
      .find((path) => /\.\w+$/.test(path) && existsSync(new URL(path, SRC_ROOT)));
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

  it('loads the palette eagerly and every other modal lazily', () => {
    const modals = [...runtimeGraph('App.tsx')].filter((p) => /Modal\.tsx$/.test(p));
    expect(modals).toEqual(['components/modals/CommandPaletteModal.tsx']);
    expect(readSource('App.tsx')).toContain("import('./components/modals/ThemeStudioModal')");
  });

  it.each([
    ['App.tsx', 25],
    ['components/modals/HistoryModal.tsx', 0],
  ])('gives every Chinese string in %s an English counterpart', (path, minToasts) => {
    const contains = (outer: ts.Node, inner: ts.Node): boolean =>
      inner.pos >= outer.pos && inner.end <= outer.end;
    let toasts = 0;
    const unpaired: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && node.expression.getText() === 'notify') {
        toasts += 1;
        expect(node.arguments, node.getText()).toHaveLength(2);
        const [zh, en] = node.arguments.map((arg) => arg.getText());
        expect(zh).toMatch(CJK);
        expect(firstCjk(en)).toBeNull();
        // Core reports errors in Chinese, so they must not be interpolated untranslated.
        expect(en).not.toMatch(/\$\{(?:res\.)?error\b/);
      }
      if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node) || ts.isJsxText(node)) {
        if (CJK.test(node.getText())) {
          let paired = node.getText() === "'自定义'"; // Scenario tag id, not display text
          for (let p: ts.Node | undefined = node.parent; p && !paired; p = p.parent) {
            paired = ts.isConditionalExpression(p)
              ? contains(p.whenFalse, node) && !CJK.test(p.whenTrue.getText())
              : ts.isCallExpression(p) &&
                p.expression.getText() === 'notify' &&
                contains(p.arguments[0], node);
          }
          if (!paired) unpaired.push(node.getText());
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(parse(path));
    expect(unpaired).toEqual([]);
    expect(toasts).toBeGreaterThanOrEqual(minToasts);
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

  const settingsModal = (initialTab: 'display' | 'scene'): React.ReactElement =>
    React.createElement(SettingsModal, {
      open: true,
      settings,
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

  // Each surface names a text that proves the intended state was rendered.
  const surfaces: Array<[string, React.ReactElement, string]> = [
    ['TopBar cockpit', topBar(false), 'OLED Abyss'],
    ['TopBar immersion', topBar(true), 'topbar-immersion-toggle'],
    ['LeftSidebar', leftSidebar, 'Four Targets'],
    ['ViewportHud cockpit', viewportHud(false), 'hud-start-cta'],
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
    ['SettingsModal display', settingsModal('display'), 'Protocol V'],
    ['SettingsModal scene', settingsModal('scene'), '#'],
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
    const state = { online: true, skippedWaiting: false };
    const fetchStub = async (req: string | { url: string }): Promise<Response> => {
      if (!state.online) throw new TypeError('Failed to fetch');
      const path = pathOf(req);
      if (missing.includes(path)) return new Response('', { status: 404 });
      const isDocument = path === '/' || path === '/index.html';
      return new Response(isDocument ? INDEX_HTML : `body of ${path}`, {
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
        waitUntil: () => {},
        respondWith: (p: Promise<Response>) => {
          answer = p;
        },
      });
      expect(answer, path).toBeDefined();
      return answer!;
    };
    return { state, stores, open, lifecycle, request };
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

  it('does not take over with an incomplete release', async () => {
    const { state, stores, lifecycle } = bootWorker([ENTRY_ASSETS[2]]);
    await expect(lifecycle('install')).rejects.toThrow(ENTRY_ASSETS[2]);
    expect(state.skippedWaiting).toBe(false);
    expect(stores.get('openaim-shell-v7')!.has('/index.html')).toBe(false);
  });
});

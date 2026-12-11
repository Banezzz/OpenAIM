// @ts-expect-error The project has no `@types/node`; Vitest runs in Node.
import { existsSync, readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { CommandPaletteModal } from '../../components/modals/CommandPaletteModal';
import { buildPaletteEntries, queryPalette } from '../../components/modals/commandPaletteIndex';
import { ComprehensiveResultModal } from '../../components/modals/ComprehensiveResultModal';
import { MetricsInfoModal } from '../../components/modals/MetricsInfoModal';
import { ScenarioEditorModal } from '../../components/modals/ScenarioEditorModal';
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
  isUiThemeId,
  loadCustomPreaimOverlays,
  loadCustomPlaylists,
  loadSettings,
  localizePlaylist,
  localizeScenario,
  resolveEffectiveLoadedPreaimRoute,
  resolveEffectiveScene,
  saveCustomPlaylists,
  saveCustomPreaimOverlays,
  saveSettings,
  validateAndParseFullBackup,
  type ActiveModal,
  type AppSettings,
  type CustomPreaimAngleInput,
  type LiveHudSnapshot,
  type RunTelemetry,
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

  it('gives every Chinese string in App.tsx an English counterpart', () => {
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
    visit(parse('App.tsx'));
    expect(unpaired).toEqual([]);
    expect(toasts).toBeGreaterThan(25);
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
    ['SettingsModal display', settingsModal('display'), 'Protocol V'],
    ['SettingsModal scene', settingsModal('scene'), '#'],
  ];

  it.each(surfaces)('%s renders zero CJK', (_name, element, marker) => {
    const html = renderToStaticMarkup(element);
    expect(html).toContain(marker);
    expect(firstCjk(html)).toBeNull();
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
  });
});

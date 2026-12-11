import { localizePlaylist, localizeScenario } from '../../core/catalogI18n';
import { V6_PRO_VALORANT_CROSSHAIRS } from '../../core/crosshair';
import { formatTag, tr, type I18nKey } from '../../core/i18n';
import { BUILTIN_PLAYLISTS, resolvePlaylistLocale } from '../../core/playlists';
import {
  getPreaimCatalogMap,
  PREAIM_ROUTE_CATALOG,
  type PreaimCatalogAngle,
} from '../../core/preaimCatalog';
import type { PreaimRouteId } from '../../core/preaimTypes';
import { buildWeaknessPrescription } from '../../core/prescription';
import { BUILTIN_SCENARIOS } from '../../core/scenarios';
import { getUiThemePreset, UI_THEME_IDS, type UiThemeId } from '../../core/themes';
import type {
  AppLanguage,
  RunTelemetry,
  ScenarioConfig,
  TrainingPlaylist,
} from '../../core/types';

export type PaletteToolAction =
  | 'rank_card'
  | 'benchmarks'
  | 'tuner'
  | 'converter'
  | 'theme_studio'
  | 'settings'
  | 'history'
  | 'toggle_immersion'
  | 'toggle_lang';

export type PaletteCategory = 'all' | 'drills' | 'maps' | 'playlists' | 'tools';

export type PaletteGroupId =
  | 'smart'
  | 'drills'
  | 'maps'
  | 'playlists'
  | 'themes'
  | 'crosshairs'
  | 'tools';

/** What running an entry does. The modal maps each kind onto exactly one callback. */
export type PaletteCommand =
  | { kind: 'scenario'; scenarioId: string }
  | { kind: 'route'; routeId: PreaimRouteId }
  | { kind: 'playlist'; playlist: TrainingPlaylist }
  | { kind: 'theme'; themeId: UiThemeId }
  | { kind: 'crosshair'; code: string; label: string }
  | { kind: 'tool'; action: PaletteToolAction };

export interface PaletteEntry {
  /** Unique and safe to use as a DOM id suffix. */
  id: string;
  group: PaletteGroupId;
  command: PaletteCommand;
  /** Copy in the UI language. This is the only text the modal renders. */
  title: string;
  subtitle: string;
  badge?: string;
  active: boolean;
  /** Last time the drill was played; recent drills lead the `all` overview. */
  lastUsedAt?: number;
  scenarioIcon?: string;
  swatches?: readonly string[];
  /** Bilingual search keys, strongest first. They may hold the language that is not on screen. */
  titleKeys: readonly SearchKey[];
  detailKeys: readonly SearchKey[];
  angles?: readonly IndexedAngle[];
}

interface IndexedAngle {
  angle: PreaimCatalogAngle;
  keys: readonly SearchKey[];
}

export interface PaletteHit {
  entry: PaletteEntry;
  score: number;
  /** Callouts that satisfied the query on their own, in clearing order. */
  matchedAngles: readonly PreaimCatalogAngle[];
}

export interface PaletteSection {
  group: PaletteGroupId;
  hits: PaletteHit[];
  /** Hits hidden by the per-group cap of the `all` category. */
  hiddenCount: number;
}

// --- Text matching ------------------------------------------------------------------------------

export const CJK_PATTERN = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/;

export interface SearchKey {
  /** Lowercase words separated by single spaces. */
  words: string;
  /** Same text without spaces, so `A树屋` finds `A 树屋`. Only used for CJK queries. */
  compact: string;
}

/** Non-text input yields an empty key, which matches nothing. */
export function toSearchKey(value: unknown): SearchKey {
  const words = (typeof value === 'string' ? value : '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return { words, compact: words.replaceAll(' ', '') };
}

const NO_MATCH = 0;
/** Lowest phrase score that means "the key starts with the query". */
const START_SCORE = 85;

/** Scores a whole phrase against one key: exact > prefix > word start > substring. */
function scorePhrase(key: SearchKey, query: SearchKey): number {
  if (!query.words) return NO_MATCH;
  if (CJK_PATTERN.test(query.compact)) {
    if (key.compact === query.compact) return 100;
    const at = key.compact.indexOf(query.compact);
    if (at < 0) return NO_MATCH;
    return at === 0 ? START_SCORE : 70;
  }
  if (key.words === query.words) return 100;
  if (key.words.startsWith(`${query.words} `)) return 90;
  if (key.words.startsWith(query.words)) return START_SCORE;
  if (key.words.includes(` ${query.words}`)) return 72;
  // One or two Latin letters inside a word (`a` in `market`) are noise, not a match.
  return query.words.length > 2 && key.words.includes(query.words) ? 45 : NO_MATCH;
}

function bestScore(keys: readonly SearchKey[], query: SearchKey): number {
  let best = NO_MATCH;
  for (const key of keys) best = Math.max(best, scorePhrase(key, query));
  return best;
}

/**
 * Field tiers. A title that starts with the query wins, but a title that merely mentions it ranks
 * below a callout: `Pizza` must lead to the route that holds that angle, not one named after it.
 */
const TITLE_START_BASE = 300;
const ANGLE_BASE = 250;
const TITLE_MENTION_BASE = 200;
const DETAIL_BASE = 100;

function titleTier(score: number): number {
  if (score === NO_MATCH) return NO_MATCH;
  return (score >= START_SCORE ? TITLE_START_BASE : TITLE_MENTION_BASE) + score;
}

/**
 * The route title alone satisfied the words, so callouts are a hint rather than a requirement: show
 * the ones that match the most words, unless they are so common on the route that they say nothing.
 */
function pickDistinctiveAngles(
  angles: readonly IndexedAngle[],
  tokens: readonly SearchKey[],
): PreaimCatalogAngle[] {
  const counts = angles.map(
    (a) => tokens.filter((t) => t.compact.length > 1 && bestScore(a.keys, t) > NO_MATCH).length,
  );
  const most = Math.max(0, ...counts);
  if (most === 0) return [];
  const picked = angles.filter((_, i) => counts[i] === most);
  return picked.length * 2 > angles.length ? [] : picked.map((a) => a.angle);
}

function matchEntry(
  entry: PaletteEntry,
  query: SearchKey,
  tokens: readonly SearchKey[],
): PaletteHit | null {
  const angles = entry.angles ?? [];

  const phraseAngles = angles.filter((a) => bestScore(a.keys, query) > NO_MATCH);
  const title = bestScore(entry.titleKeys, query);
  const angle = phraseAngles.reduce((best, a) => Math.max(best, bestScore(a.keys, query)), NO_MATCH);
  const detail = bestScore(entry.detailKeys, query);
  const phraseScore = Math.max(
    titleTier(title),
    angle && ANGLE_BASE + angle,
    detail && DETAIL_BASE + detail,
  );
  if (phraseScore > 0) {
    return { entry, score: phraseScore, matchedAngles: phraseAngles.map((a) => a.angle) };
  }
  if (tokens.length < 2) return null;

  // Words may be spread over several fields, e.g. `ascent pizza` = map name + callout.
  const fieldKeys = [...entry.titleKeys, ...entry.detailKeys];
  const calloutOnly = tokens.filter((t) => bestScore(fieldKeys, t) === NO_MATCH);
  if (calloutOnly.length === 0) {
    return { entry, score: DETAIL_BASE, matchedAngles: pickDistinctiveAngles(angles, tokens) };
  }
  const tokenAngles = angles.filter((a) =>
    calloutOnly.every((t) => bestScore(a.keys, t) > NO_MATCH),
  );
  if (tokenAngles.length === 0) return null;
  return { entry, score: DETAIL_BASE + 20, matchedAngles: tokenAngles.map((a) => a.angle) };
}

// --- Entry construction -------------------------------------------------------------------------

const BUILTIN_SCENARIO_BY_ID = new Map(BUILTIN_SCENARIOS.map((s) => [s.id, s]));
const BUILTIN_PLAYLIST_BY_ID = new Map(BUILTIN_PLAYLISTS.map((p) => [p.id, p]));

/** Route callout keys never depend on props, so they are built once, on first use. */
let routeAngleKeys: ReadonlyMap<PreaimRouteId, readonly IndexedAngle[]> | null = null;

function getRouteAngleKeys(): ReadonlyMap<PreaimRouteId, readonly IndexedAngle[]> {
  routeAngleKeys ??= new Map(
    PREAIM_ROUTE_CATALOG.map((route) => [
      route.id,
      route.angles.map((angle) => ({
        angle,
        keys: [toSearchKey(angle.calloutZh), toSearchKey(angle.calloutEn)],
      })),
    ]),
  );
  return routeAngleKeys;
}

interface ToolSpec {
  action: PaletteToolAction;
  zh: string;
  en: string;
  hintZh: string;
  hintEn: string;
  keywords: readonly string[];
}

const TOOL_SPECS: readonly ToolSpec[] = [
  {
    action: 'theme_studio',
    zh: '主题工作室',
    en: 'Theme Studio',
    hintZh: '8 套主题，悬停即可实时预览',
    hintEn: '8 themes with live hover preview',
    keywords: ['skin', 'color', 'appearance', '皮肤', '外观', '配色'],
  },
  {
    action: 'rank_card',
    zh: '段位卡',
    en: 'Rank Card',
    hintZh: '六维能力与综合段位',
    hintEn: 'Six-pillar skill rank',
    keywords: ['radar', 'tier', '六维', '雷达'],
  },
  {
    action: 'benchmarks',
    zh: '基准阶梯',
    en: 'Benchmarks',
    hintZh: '12 项基准成绩与进阶目标',
    hintEn: '12 benchmark drills and next goals',
    keywords: ['ladder', 'voltaic', '标杆', '评测'],
  },
  {
    action: 'tuner',
    zh: '灵敏度盲测调试',
    en: 'Sensitivity Blind Tuner',
    hintZh: 'PSA 盲测，找到最适合你的灵敏度',
    hintEn: 'Find your sensitivity with blind A/B trials',
    keywords: ['psa', 'sens', '调试'],
  },
  {
    action: 'converter',
    zh: '灵敏度换算器',
    en: 'Sensitivity Converter',
    hintZh: '跨游戏换算灵敏度、DPI 与 cm/360°',
    hintEn: 'Convert sensitivity, DPI, and cm/360° across games',
    keywords: ['edpi', 'cm360', 'cs2', 'valorant', '计算器'],
  },
  {
    action: 'history',
    zh: '测试历史',
    en: 'Run History',
    hintZh: '查看每一局成绩与回放',
    hintEn: 'Review past runs and replays',
    keywords: ['replay', 'results', '回放', '成绩', '记录'],
  },
  {
    action: 'settings',
    zh: '设置中心',
    en: 'Settings',
    hintZh: '游戏、键位、准星、画面与音频',
    hintEn: 'Game, keys, crosshair, display, and audio',
    keywords: ['options', 'preferences', 'audio', 'keybind', '选项', '键位', '音频'],
  },
];

export interface PaletteIndexInput {
  lang: AppLanguage;
  scenarios: readonly ScenarioConfig[];
  playlists: readonly TrainingPlaylist[];
  history: readonly RunTelemetry[];
  activeScenarioId: string;
  activePreaimRouteId: PreaimRouteId;
  activeTheme: UiThemeId;
  immersionMode: boolean;
}

function buildSmartEntry(input: PaletteIndexInput): PaletteEntry {
  const isEn = input.lang === 'en-US';
  const rx = buildWeaknessPrescription(input.history, input.scenarios, input.lang);
  return {
    id: 'smart-weakness-rx',
    group: 'smart',
    command: { kind: 'playlist', playlist: rx.playlist },
    title: isEn ? 'Smart Weakness Prescription (5-Min)' : '智能弱点处方 · 5 分钟定制',
    subtitle:
      rx.signals.length > 0
        ? rx.signals
            .slice(0, 2)
            .map((s) => (isEn ? s.badgeEn : s.badgeZh))
            .join(' · ')
        : `${rx.playlist.name} · ${rx.playlist.subtitle}`,
    active: false,
    titleKeys: ['智能弱点处方 5 分钟定制', 'Smart Weakness Prescription', 'weakness', 'prescription', 'rx', '弱点处方'].map(
      toSearchKey,
    ),
    detailKeys: rx.signals.flatMap((s) => [toSearchKey(s.badgeZh), toSearchKey(s.badgeEn)]),
  };
}

function buildScenarioEntry(
  scenario: ScenarioConfig,
  input: PaletteIndexInput,
  lastUsedAt: number | undefined,
): PaletteEntry {
  // The app may pass copies already localized to English, so read the Chinese original by id.
  const zh = (scenario.builtIn ? BUILTIN_SCENARIO_BY_ID.get(scenario.id) : undefined) ?? scenario;
  const en = localizeScenario(zh, 'en-US');
  const shown = input.lang === 'en-US' ? en : zh;
  const tags = Array.isArray(zh.tags) ? zh.tags : [];
  return {
    id: `drill-${scenario.id}`,
    group: 'drills',
    command: { kind: 'scenario', scenarioId: scenario.id },
    title: shown.name,
    subtitle: shown.subtitle ?? '',
    badge: tags[0] ? formatTag(input.lang, tags[0]) : undefined,
    active: scenario.id === input.activeScenarioId,
    lastUsedAt,
    scenarioIcon: scenario.icon,
    titleKeys: [zh.name, en.name, scenario.id].map(toSearchKey),
    detailKeys: [
      toSearchKey(zh.subtitle),
      toSearchKey(en.subtitle),
      ...tags.flatMap((tag) => [toSearchKey(tag), toSearchKey(formatTag('en-US', tag))]),
    ],
  };
}

function buildRouteEntries(input: PaletteIndexInput): PaletteEntry[] {
  const isEn = input.lang === 'en-US';
  const angleKeys = getRouteAngleKeys();
  return PREAIM_ROUTE_CATALOG.map((route) => {
    const map = getPreaimCatalogMap(route.mapId);
    const isAttack = route.side === 'attack';
    const side = isEn ? (isAttack ? 'Attack' : 'Defense') : isAttack ? '进攻' : '防守';
    return {
      id: `route-${route.id}`,
      group: 'maps',
      command: { kind: 'route', routeId: route.id },
      title: isEn ? `${map.nameEn} · ${route.nameEn}` : `${map.nameZh} · ${route.nameZh}`,
      subtitle: isEn ? `${route.angleCount} angles` : `${route.angleCount} 处架点`,
      badge: side,
      active: route.id === input.activePreaimRouteId,
      scenarioIcon: 'preaim',
      titleKeys: [
        `${map.nameZh} ${route.nameZh}`,
        `${map.nameEn} ${route.nameEn}`,
        route.nameZh,
        route.nameEn,
        route.id,
      ].map(toSearchKey),
      detailKeys: [
        ...(isAttack
          ? ['进攻 预瞄 地图', 'attack pre-aim preaim map']
          : ['防守 回防 预瞄 地图', 'defense retake pre-aim preaim map']),
        route.mapId,
      ].map(toSearchKey),
      angles: angleKeys.get(route.id),
    };
  });
}

function buildPlaylistEntry(playlist: TrainingPlaylist, input: PaletteIndexInput): PaletteEntry {
  const source =
    (playlist.builtIn ? BUILTIN_PLAYLIST_BY_ID.get(playlist.id) : undefined) ?? playlist;
  const zh = resolvePlaylistLocale(source, 'zh-CN');
  const en = resolvePlaylistLocale(localizePlaylist(source, 'en-US'), 'en-US');
  const shown = input.lang === 'en-US' ? en : zh;
  return {
    id: `playlist-${playlist.id}`,
    group: 'playlists',
    command: { kind: 'playlist', playlist },
    title: shown.name,
    subtitle: shown.subtitle ?? '',
    badge: shown.rankHint,
    active: false,
    titleKeys: [toSearchKey(zh.name), toSearchKey(en.name)],
    detailKeys: [zh.subtitle, en.subtitle, zh.rankHint, en.rankHint, playlist.id].map(toSearchKey),
  };
}

function buildThemeEntry(themeId: UiThemeId, input: PaletteIndexInput): PaletteEntry {
  const isEn = input.lang === 'en-US';
  const preset = getUiThemePreset(themeId);
  return {
    id: `theme-${themeId}`,
    group: 'themes',
    command: { kind: 'theme', themeId },
    title: isEn ? preset.nameEn : preset.nameZh,
    subtitle: isEn ? preset.taglineEn : preset.taglineZh,
    badge: tr(input.lang, preset.isDark ? 'themeStudio.darkTag' : 'themeStudio.lightTag'),
    active: themeId === input.activeTheme,
    swatches: preset.swatches,
    titleKeys: [preset.nameZh, preset.nameEn, themeId].map(toSearchKey),
    detailKeys: [
      preset.taglineZh,
      preset.taglineEn,
      preset.isDark ? '主题 深色' : '主题 浅色',
      preset.isDark ? 'theme dark' : 'theme light',
    ].map(toSearchKey),
  };
}

function buildCrosshairEntries(input: PaletteIndexInput): PaletteEntry[] {
  const isEn = input.lang === 'en-US';
  return V6_PRO_VALORANT_CROSSHAIRS.map((preset) => {
    const label = isEn ? preset.labelEn : preset.labelZh;
    return {
      id: `crosshair-${preset.id}`,
      group: 'crosshairs',
      command: { kind: 'crosshair', code: preset.code, label },
      title: label,
      subtitle: isEn ? 'Apply as primary crosshair' : '应用为主准星',
      active: false,
      swatches: [preset.swatchHex],
      titleKeys: [toSearchKey(preset.labelZh), toSearchKey(preset.labelEn)],
      detailKeys: ['职业选手 准星', 'pro crosshair'].map(toSearchKey),
    };
  });
}

function buildToolEntries(input: PaletteIndexInput): PaletteEntry[] {
  const isEn = input.lang === 'en-US';
  const tools: PaletteEntry[] = TOOL_SPECS.map((spec) => ({
    id: `tool-${spec.action}`,
    group: 'tools',
    command: { kind: 'tool', action: spec.action },
    title: isEn ? spec.en : spec.zh,
    subtitle: isEn ? spec.hintEn : spec.hintZh,
    active: false,
    titleKeys: [toSearchKey(spec.zh), toSearchKey(spec.en)],
    detailKeys: spec.keywords.map(toSearchKey),
  }));
  const immersionKey: I18nKey = input.immersionMode ? 'immersion.exit' : 'immersion.enter';
  tools.push(
    {
      id: 'tool-toggle_immersion',
      group: 'tools',
      command: { kind: 'tool', action: 'toggle_immersion' },
      title: tr(input.lang, immersionKey),
      subtitle: tr(input.lang, 'immersion.shortcutHint'),
      active: input.immersionMode,
      titleKeys: [tr('zh-CN', immersionKey), tr('en-US', immersionKey)].map(toSearchKey),
      detailKeys: ['沉浸模式 隐藏侧栏', 'immersion focus hide sidebar fullscreen'].map(toSearchKey),
    },
    {
      id: 'tool-toggle_lang',
      group: 'tools',
      command: { kind: 'tool', action: 'toggle_lang' },
      title: isEn ? 'Switch to Simplified Chinese' : '切换为 English 界面',
      subtitle: isEn ? 'Change the interface language' : '更改界面语言',
      active: false,
      titleKeys: ['切换语言', 'switch language'].map(toSearchKey),
      detailKeys: ['中文 简体 英文 语言', 'language chinese english'].map(toSearchKey),
    },
  );
  return tools;
}

/** Every palette entry in default display order. */
export function buildPaletteEntries(input: PaletteIndexInput): PaletteEntry[] {
  const lastUsed = new Map<string, number>();
  for (const run of input.history) {
    lastUsed.set(run.scenarioId, Math.max(run.timestamp, lastUsed.get(run.scenarioId) ?? 0));
  }
  return [
    buildSmartEntry(input),
    ...input.scenarios.map((s) => buildScenarioEntry(s, input, lastUsed.get(s.id))),
    ...buildRouteEntries(input),
    ...input.playlists.map((p) => buildPlaylistEntry(p, input)),
    ...UI_THEME_IDS.map((id) => buildThemeEntry(id, input)),
    ...buildCrosshairEntries(input),
    ...buildToolEntries(input),
  ];
}

// --- Querying -----------------------------------------------------------------------------------

const CATEGORY_GROUPS: Record<PaletteCategory, readonly PaletteGroupId[]> = {
  all: ['smart', 'drills', 'maps', 'playlists', 'tools', 'themes', 'crosshairs'],
  drills: ['drills'],
  maps: ['maps'],
  playlists: ['smart', 'playlists'],
  tools: ['tools', 'themes', 'crosshairs'],
};

/** Category that lists a group without a cap. */
export const GROUP_CATEGORY: Record<PaletteGroupId, PaletteCategory> = {
  smart: 'playlists',
  drills: 'drills',
  maps: 'maps',
  playlists: 'playlists',
  themes: 'tools',
  crosshairs: 'tools',
  tools: 'tools',
};

/** Overview order: the active item, then recently used ones, then catalog order. */
function browseScore(entry: PaletteEntry): number {
  return entry.active ? Number.MAX_SAFE_INTEGER : (entry.lastUsedAt ?? 0);
}

const BROWSE_CAP = 6;
const SEARCH_CAP = 10;

/**
 * Filters and groups entries. With a query, hits are ranked inside each group and the groups are
 * ordered by their best hit, so the first row (what Enter runs) is always the strongest match.
 */
export function queryPalette(
  entries: readonly PaletteEntry[],
  rawQuery: string,
  category: PaletteCategory,
): PaletteSection[] {
  const query = toSearchKey(rawQuery);
  const hasQuery = query.words.length > 0;
  // Punctuation-only input is a real query that matches nothing.
  if (!hasQuery && rawQuery.trim().length > 0) return [];

  const tokens = hasQuery ? query.words.split(' ').map(toSearchKey) : [];
  const byGroup = new Map<PaletteGroupId, PaletteHit[]>(
    CATEGORY_GROUPS[category].map((group) => [group, []]),
  );
  for (const entry of entries) {
    const bucket = byGroup.get(entry.group);
    if (!bucket) continue;
    const hit: PaletteHit | null = hasQuery
      ? matchEntry(entry, query, tokens)
      : { entry, score: browseScore(entry), matchedAngles: [] };
    if (hit) bucket.push(hit);
  }

  const cap = category === 'all' ? (hasQuery ? SEARCH_CAP : BROWSE_CAP) : Infinity;
  const sections: PaletteSection[] = [];
  for (const [group, hits] of byGroup) {
    if (hits.length === 0) continue;
    // Full category lists keep catalog order while browsing; capped or ranked lists sort by score.
    if (hasQuery || category === 'all') hits.sort((a, b) => b.score - a.score);
    sections.push({
      group,
      hits: hits.slice(0, cap),
      hiddenCount: Math.max(0, hits.length - cap),
    });
  }
  if (hasQuery) sections.sort((a, b) => b.hits[0].score - a.hits[0].score);
  return sections;
}

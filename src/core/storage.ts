import { DEFAULT_SETTINGS, WEAPON_SPECS } from './defaults';
import { normalizeAppLanguage } from './keyLabels';
import { BUILTIN_PLAYLISTS } from './playlists';
import {
  DEFAULT_PREAIM_ROUTE_ID,
  isValidPreaimRouteId,
  type CustomPreaimAngleInput,
  type CustomPreaimRouteOverlay,
  type PreaimRouteId,
  type PreaimStance,
  type PreaimThreatLevel,
} from './preaimTypes';
import { BUILTIN_SCENARIOS } from './scenarios';
import { sanitizeSharedScenario } from './share';
import { isUiThemeId, type UiThemeScenePreset } from './themes';
import type {
  AppSettings,
  CombatScenarioMechanic,
  CustomAudioMap,
  PlaylistItem,
  PlaylistTier,
  QuickTweak,
  RunTelemetry,
  ScenarioConfig,
  TrainingPlaylist,
  WeaponId,
} from './types';

const KEYS = {
  settings: 'mslab_local_settings_v1',
  history: 'mslab_local_history_v1',
  customScenarios: 'mslab_local_custom_scenarios_v1',
  customPlaylists: 'mslab_local_custom_playlists_v1',
  favorites: 'mslab_local_favorites_v1',
  recent: 'mslab_local_recent_v1',
  scenarioTweaks: 'mslab_local_scenario_tweaks_v1',
  customAudio: 'mslab_local_custom_audio_v1',
  customPreaim: 'mslab_local_custom_preaim_v1',
} as const;

export const MAX_HISTORY_RUNS = 300;
export const FULL_TELEMETRY_RUN_LIMIT = 40;
export const FULL_REPLAY_RUN_LIMIT = 15;

export interface StorageWriteResult {
  ok: boolean;
  compacted?: boolean;
  trimmedTo?: number;
  error?: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Type-safe deep merge against a trusted defaults template.
 * Prevents corrupted/null JSON fields (e.g. `settings.game = null`) from replacing required objects or primitives.
 */
export function deepMerge<T extends Record<string, unknown>>(base: T, patch: unknown): T {
  if (!isPlainObject(patch)) return structuredClone(base);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in out)) continue;
    if (v === undefined || v === null) continue;
    const baseVal = out[k as keyof T];
    if (isPlainObject(baseVal)) {
      if (isPlainObject(v)) {
        (out as Record<string, unknown>)[k] = deepMerge(baseVal, v);
      }
      continue;
    }
    if (Array.isArray(baseVal)) {
      if (Array.isArray(v)) {
        (out as Record<string, unknown>)[k] = structuredClone(v);
      }
      continue;
    }
    if (typeof baseVal === 'number') {
      if (typeof v === 'number' && Number.isFinite(v)) {
        (out as Record<string, unknown>)[k] = v;
      }
      continue;
    }
    if (typeof baseVal === typeof v) {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): StorageWriteResult {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : 'StorageError';
    return {
      ok: false,
      error: name === 'QuotaExceededError' ? '浏览器本地存储空间已满' : `本地写入失败 (${name})`,
    };
  }
}

/**
 * Strips heavy replay timelines beyond `replayLimit` and per-shot scatter / velocity
 * arrays beyond `fullLimit`, preserving all summary KPIs.
 */
export function compactHistoryRuns(
  runs: RunTelemetry[],
  fullLimit = FULL_TELEMETRY_RUN_LIMIT,
  replayLimit = FULL_REPLAY_RUN_LIMIT,
): RunTelemetry[] {
  return runs.slice(0, MAX_HISTORY_RUNS).map((run, idx) => {
    const dropReplay = idx >= replayLimit && Array.isArray(run.replayFrames) && run.replayFrames.length > 0;
    const dropTelemetry =
      idx >= fullLimit &&
      !(run.samplesCompacted && run.missOffsets.length === 0 && run.velocitySamples.length === 0);

    if (!dropReplay && !dropTelemetry) return run;
    return {
      ...run,
      ...(dropReplay ? { replayFrames: undefined, replayCompacted: true } : {}),
      ...(dropTelemetry ? { missOffsets: [], velocitySamples: [], samplesCompacted: true } : {}),
    };
  });
}

/** Every range color a theme drives. Toggles and outline thickness stay user-owned under any theme. */
const SCENE_COLOR_KEYS: ReadonlyArray<keyof UiThemeScenePreset> = [
  'floorColor',
  'wallColor',
  'skyColor',
  'gridColor',
  'crossLineColor',
  'targetColor',
  'targetHitColor',
  'botOutlineColor',
];

/** True when a persisted scene holds at least one range color that differs from the defaults. */
function hasCustomizedScene(rawScene: unknown): boolean {
  if (!isPlainObject(rawScene)) return false;
  return SCENE_COLOR_KEYS.some((key) => {
    const value = rawScene[key];
    // `deepMerge` discards values of another type, so they never reached the user's range.
    if (typeof value !== 'string') return false;
    return value.toLowerCase() !== DEFAULT_SETTINGS.scene[key].toLowerCase();
  });
}

/**
 * One-time v6 -> v7 theme migration. `raw` is the persisted JSON before defaults are merged in;
 * afterwards a missing field can no longer be told apart from a saved one.
 *
 * v6 persisted `uiTheme: 'light'` for everybody on first mount, so it is not a deliberate choice,
 * unless the user also tuned the range colors to go with it.
 * Once `themeSchemaVersion` is stamped, an explicit switch back to `'light'` is respected.
 */
function migrateThemeSettings(raw: unknown, merged: AppSettings): void {
  if (!isPlainObject(raw)) return;
  const rawDisplay = isPlainObject(raw.display) ? raw.display : {};
  if (rawDisplay.themeSchemaVersion === DEFAULT_SETTINGS.display.themeSchemaVersion) return;

  const customizedColors = hasCustomizedScene(raw.scene);
  merged.display.syncSceneWithTheme = !customizedColors;
  if (
    rawDisplay.uiTheme === undefined ||
    (rawDisplay.uiTheme === 'light' && !customizedColors)
  ) {
    merged.display.uiTheme = DEFAULT_SETTINGS.display.uiTheme;
  }
  merged.display.themeSchemaVersion = DEFAULT_SETTINGS.display.themeSchemaVersion;
}

/** Turns untrusted persisted or imported settings JSON into complete, valid v7 settings. */
function hydrateSettings(raw: unknown): AppSettings {
  const merged = deepMerge(
    DEFAULT_SETTINGS as unknown as Record<string, unknown>,
    raw,
  ) as unknown as AppSettings;
  migrateThemeSettings(raw, merged);
  return sanitizeMergedSettings(merged);
}

function isPreaimThreatLevel(value: unknown): value is PreaimThreatLevel {
  return value === 'off' || value === 'normal' || value === 'hard' || value === 'radiant';
}

function sanitizeMergedSettings(settings: AppSettings): AppSettings {
  settings.display.language = normalizeAppLanguage(settings.display.language);
  if (!isUiThemeId(settings.display.uiTheme)) {
    settings.display.uiTheme = DEFAULT_SETTINGS.display.uiTheme;
  }
  if (!isValidPreaimRouteId(settings.training.preaimRouteId)) {
    settings.training.preaimRouteId = DEFAULT_PREAIM_ROUTE_ID;
  }
  if (settings.training.preaimSpawnMode !== 'full' && settings.training.preaimSpawnMode !== 'random') {
    settings.training.preaimSpawnMode = 'full';
  }
  if (!isPreaimThreatLevel(settings.training.preaimThreatLevel)) {
    settings.training.preaimThreatLevel = 'off';
  }
  const ads = settings.controls.adsMode;
  if (ads !== 'hold' && ads !== 'toggle' && ads !== 'toggle_cycle') {
    settings.controls.adsMode = 'hold';
  }
  return settings;
}

export function loadSettings(): AppSettings {
  return hydrateSettings(readJson<unknown>(KEYS.settings, null));
}

export function saveSettings(settings: AppSettings): StorageWriteResult {
  return writeJson(KEYS.settings, settings);
}

export function loadHistory(): RunTelemetry[] {
  const list = readJson<unknown>(KEYS.history, []);
  if (!Array.isArray(list)) return [];
  return list.filter(
    (item): item is RunTelemetry =>
      isPlainObject(item) &&
      typeof item.id === 'string' &&
      typeof item.scenarioId === 'string' &&
      typeof item.score === 'number' &&
      Number.isFinite(item.score),
  );
}

/**
 * Saves training history with automatic progressive compaction on QuotaExceededError.
 */
export function saveHistory(runs: RunTelemetry[]): StorageWriteResult {
  const baseline = compactHistoryRuns(runs, FULL_TELEMETRY_RUN_LIMIT, FULL_REPLAY_RUN_LIMIT);
  const first = writeJson(KEYS.history, baseline);
  if (first.ok) return first;

  // Retry 1: keep replays only for newest 5 runs
  if (writeJson(KEYS.history, compactHistoryRuns(runs, FULL_TELEMETRY_RUN_LIMIT, 5)).ok) {
    return { ok: true, compacted: true };
  }

  // Retry 2: strip replays and keep full scatter telemetry only for newest 10 runs
  const slim10 = compactHistoryRuns(runs, 10, 0);
  if (writeJson(KEYS.history, slim10).ok) {
    return { ok: true, compacted: true };
  }

  // Retry 3: strip telemetry & replays from all runs
  const slim0 = compactHistoryRuns(runs, 0, 0);
  if (writeJson(KEYS.history, slim0).ok) {
    return { ok: true, compacted: true };
  }

  // Retry 4: progressively trim oldest runs
  for (const limit of [150, 80, 40, 20]) {
    if (slim0.length <= limit) continue;
    const trimmed = slim0.slice(0, limit);
    if (writeJson(KEYS.history, trimmed).ok) {
      return { ok: true, compacted: true, trimmedTo: limit };
    }
  }

  return first;
}

const COMBAT_MECHANICS: Record<CombatScenarioMechanic, true> = {
  entry_dash: true,
  spray_transfer: true,
  double_swing: true,
  audio_hold: true,
  smoke_edge: true,
};

/**
 * Returns a function that gives every custom entry of `list` an id of its own. Lookups search the
 * built-in catalog first, so an entry that reuses a built-in id could be listed but never launched.
 * Only the colliding entry is renamed, always to the same id for the same list, and never to an id
 * that another entry of the list already carries.
 */
function createUniqueIds(
  builtIns: ReadonlyArray<{ id: string }>,
  list: readonly unknown[],
): (id: string) => string {
  const reservedIds = new Set(builtIns.map((entry) => entry.id));
  const listedIds = new Set(list.map((raw) => (isPlainObject(raw) ? raw.id : undefined)));
  return (id) => {
    let uniqueId = id;
    if (reservedIds.has(id)) {
      uniqueId = `custom-${id}`;
      for (let suffix = 2; reservedIds.has(uniqueId) || listedIds.has(uniqueId); suffix++) {
        uniqueId = `custom-${id}-${suffix}`;
      }
    }
    reservedIds.add(uniqueId);
    return uniqueId;
  };
}

/**
 * Turns untrusted persisted or imported drills into complete ones. Gameplay fields go through the
 * share-code validator, whose ranges cover everything the editor can produce. What that validator
 * drops or shortens for links is restored, so a saved drill survives the round trip unchanged.
 */
function sanitizeCustomScenarios(list: readonly unknown[]): ScenarioConfig[] {
  const uniqueId = createUniqueIds(BUILTIN_SCENARIOS, list);
  const scenarios: ScenarioConfig[] = [];
  for (const raw of list) {
    if (!isPlainObject(raw) || !isNonEmptyText(raw.id) || !isNonEmptyText(raw.name)) continue;
    const valid = sanitizeSharedScenario(raw);
    if (!valid) continue;
    const scenario: ScenarioConfig = {
      ...valid,
      id: uniqueId(raw.id),
      name: raw.name,
      subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
      description: typeof raw.description === 'string' ? raw.description : '',
      // Copies of `al-detection` keep its 0.4 m wide spawn area, which links round up to 1 m.
      spawnWidth: clampFinite(raw.spawnWidth, 0, 28, valid.spawnWidth),
      builtIn: false,
    };
    if (isKeyOf(COMBAT_MECHANICS, raw.combatMechanic)) scenario.combatMechanic = raw.combatMechanic;
    scenarios.push(scenario);
  }
  return scenarios;
}

export function loadCustomScenarios(): ScenarioConfig[] {
  const list = readJson<unknown>(KEYS.customScenarios, []);
  return Array.isArray(list) ? sanitizeCustomScenarios(list) : [];
}

export function saveCustomScenarios(scenarios: ScenarioConfig[]): StorageWriteResult {
  return writeJson(KEYS.customScenarios, scenarios);
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function isNonEmptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** Own keys only, so `constructor` and other `Object.prototype` members are rejected. */
function isKeyOf<K extends string>(record: Readonly<Record<K, unknown>>, value: unknown): value is K {
  return typeof value === 'string' && Object.hasOwn(record, value);
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1;
}

/** Copies known, valid fields one by one; an invalid optional field falls back to "not set". */
function sanitizePlaylistItems(rawItems: readonly unknown[]): PlaylistItem[] {
  const items: PlaylistItem[] = [];
  for (const raw of rawItems) {
    if (!isPlainObject(raw)) continue;
    if (!isNonEmptyText(raw.scenarioId)) continue;
    const item: PlaylistItem = {
      scenarioId: raw.scenarioId,
      durationSec: clampFinite(raw.durationSec, 5, 600, 45),
      reps: Math.round(clampFinite(raw.reps, 1, 20, 1)),
    };
    // An unknown route has no map pack to load; the step then uses the player's current route.
    if (isValidPreaimRouteId(raw.preaimRouteId)) item.preaimRouteId = raw.preaimRouteId;
    if (raw.preaimSpawnMode === 'full' || raw.preaimSpawnMode === 'random') {
      item.preaimSpawnMode = raw.preaimSpawnMode;
    }
    if (isPreaimThreatLevel(raw.preaimThreatLevel)) item.preaimThreatLevel = raw.preaimThreatLevel;
    if (isKeyOf<WeaponId>(WEAPON_SPECS, raw.weaponOverride)) {
      item.weaponOverride = raw.weaponOverride;
    }
    if (typeof raw.flashEnabledOverride === 'boolean') {
      item.flashEnabledOverride = raw.flashEnabledOverride;
    }
    if (isPositiveInteger(raw.goalReps)) item.goalReps = raw.goalReps;
    if (isPositiveInteger(raw.goalKills)) item.goalKills = raw.goalKills;
    if (typeof raw.noteZh === 'string') item.noteZh = raw.noteZh;
    if (typeof raw.noteEn === 'string') item.noteEn = raw.noteEn;
    items.push(item);
  }
  return items;
}

const PLAYLIST_TIERS: Record<PlaylistTier, true> = {
  beginner: true,
  intermediate: true,
  advanced: true,
  aimlab: true,
  specialty: true,
};

const PLAYLIST_ILLUSTRATIONS: Record<TrainingPlaylist['illustration'], true> = {
  comprehensive: true,
  numbers: true,
  warmup: true,
  precision: true,
  switching: true,
  reaction: true,
  strafe: true,
  tracking: true,
  sniper: true,
  headshot: true,
  iso: true,
};

/**
 * Turns untrusted playlists from storage, a backup or a shared file into complete ones. Drops
 * malformed items, and playlists left without any playable item.
 */
export function sanitizeCustomPlaylists(list: readonly unknown[]): TrainingPlaylist[] {
  const uniqueId = createUniqueIds(BUILTIN_PLAYLISTS, list);
  const playlists: TrainingPlaylist[] = [];
  for (const raw of list) {
    if (!isPlainObject(raw) || !isNonEmptyText(raw.id) || !isNonEmptyText(raw.name)) continue;
    if (!Array.isArray(raw.items)) continue;
    const items = sanitizePlaylistItems(raw.items);
    if (items.length === 0) continue;
    const playlist: TrainingPlaylist = {
      id: uniqueId(raw.id),
      name: raw.name,
      subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
      description: typeof raw.description === 'string' ? raw.description : '',
      illustration: isKeyOf(PLAYLIST_ILLUSTRATIONS, raw.illustration)
        ? raw.illustration
        : 'comprehensive',
      builtIn: false,
      items,
    };
    if (isKeyOf(PLAYLIST_TIERS, raw.tier)) playlist.tier = raw.tier;
    if (typeof raw.rankHint === 'string') playlist.rankHint = raw.rankHint;
    playlists.push(playlist);
  }
  return playlists;
}

export function loadCustomPlaylists(): TrainingPlaylist[] {
  const list = readJson<unknown>(KEYS.customPlaylists, []);
  return Array.isArray(list) ? sanitizeCustomPlaylists(list) : [];
}

export function saveCustomPlaylists(playlists: TrainingPlaylist[]): StorageWriteResult {
  return writeJson(KEYS.customPlaylists, playlists);
}

export function loadFavorites(): string[] {
  const list = readJson<unknown>(KEYS.favorites, ['four-target', 'bot-tracking', 'headshot-line']);
  if (!Array.isArray(list)) return ['four-target', 'bot-tracking', 'headshot-line'];
  return list.filter((x): x is string => typeof x === 'string');
}

export function saveFavorites(ids: string[]): StorageWriteResult {
  return writeJson(KEYS.favorites, ids);
}

export function loadRecent(): string[] {
  const fallback = ['four-target', 'bot-tracking', 'three-target', 'single-chain', 'reaction-single'];
  const list = readJson<unknown>(KEYS.recent, fallback);
  if (!Array.isArray(list)) return fallback;
  return list.filter((x): x is string => typeof x === 'string');
}

export function saveRecent(ids: string[]): StorageWriteResult {
  return writeJson(KEYS.recent, ids.slice(0, 12));
}

export function loadScenarioTweaks(): Record<string, QuickTweak> {
  const raw = readJson<unknown>(KEYS.scenarioTweaks, {});
  if (!isPlainObject(raw)) return {};
  const out: Record<string, QuickTweak> = {};
  for (const [id, val] of Object.entries(raw)) {
    if (!isPlainObject(val)) continue;
    const size = typeof val.sizeMultiplier === 'number' && Number.isFinite(val.sizeMultiplier)
      ? Math.max(0.4, Math.min(2.2, val.sizeMultiplier))
      : 1;
    const speed = typeof val.speedMultiplier === 'number' && Number.isFinite(val.speedMultiplier)
      ? Math.max(0.4, Math.min(2.2, val.speedMultiplier))
      : 1;
    const dur = typeof val.durationSec === 'number' && Number.isFinite(val.durationSec)
      ? Math.max(10, Math.min(300, Math.round(val.durationSec)))
      : 30;
    const rawSeed = typeof val.seedCode === 'string' ? val.seedCode.trim().slice(0, 36) : '';
    out[id] = {
      sizeMultiplier: size,
      speedMultiplier: speed,
      durationSec: dur,
      forceCounterStrafe: typeof val.forceCounterStrafe === 'boolean' ? val.forceCounterStrafe : undefined,
      adaptiveSize: typeof val.adaptiveSize === 'boolean' ? val.adaptiveSize : undefined,
      seedCode: rawSeed || undefined,
    };
  }
  return out;
}

export function saveScenarioTweaks(map: Record<string, QuickTweak>): StorageWriteResult {
  return writeJson(KEYS.scenarioTweaks, map);
}

export function loadCustomAudio(): CustomAudioMap {
  const raw = readJson<unknown>(KEYS.customAudio, {});
  if (!isPlainObject(raw)) return {};
  const out: CustomAudioMap = {};
  for (const key of ['gunshot', 'hit', 'headshot', 'kill', 'flash'] as const) {
    const val = raw[key];
    if (typeof val === 'string' && val.startsWith('data:audio/') && val.length <= 900_000) {
      out[key] = val;
    }
  }
  return out;
}

export function saveCustomAudio(map: CustomAudioMap): StorageWriteResult {
  return writeJson(KEYS.customAudio, map);
}

export interface FullBackupBundle {
  version: 1;
  exportedAt: string;
  settings: AppSettings;
  history: RunTelemetry[];
  customScenarios: ScenarioConfig[];
  customPlaylists: TrainingPlaylist[];
  favorites: string[];
}

export interface BackupParseResult {
  bundle: FullBackupBundle | null;
  error?: string;
}

export function exportFullBackup(): string {
  const bundle: FullBackupBundle = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    history: loadHistory(),
    customScenarios: loadCustomScenarios(),
    customPlaylists: loadCustomPlaylists(),
    favorites: loadFavorites(),
  };
  return JSON.stringify(bundle, null, 2);
}

export function validateAndParseFullBackup(raw: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { bundle: null, error: 'JSON 语法解析失败，请确认文件完整未被截断' };
  }
  if (!isPlainObject(parsed)) {
    return { bundle: null, error: '根节点必须是 JSON 对象' };
  }
  if (parsed.version !== 1) {
    return { bundle: null, error: `不支持的备份版本 version=${String(parsed.version)}` };
  }
  if (parsed.settings !== undefined && !isPlainObject(parsed.settings)) {
    return { bundle: null, error: '字段 settings 类型错误（应为对象）' };
  }
  if (isPlainObject(parsed.settings)) {
    for (const section of [
      'game',
      'controls',
      'training',
      'scene',
      'crosshair',
      'display',
      'audio',
      'flash',
      'peripherals',
    ]) {
      const val = parsed.settings[section];
      if (val !== undefined && !isPlainObject(val)) {
        return { bundle: null, error: `字段 settings.${section} 类型错误（不能为 null 或非对象）` };
      }
    }
  }
  if (parsed.history !== undefined && !Array.isArray(parsed.history)) {
    return { bundle: null, error: '字段 history 类型错误（应为数组）' };
  }
  if (parsed.customScenarios !== undefined && !Array.isArray(parsed.customScenarios)) {
    return { bundle: null, error: '字段 customScenarios 类型错误（应为数组）' };
  }
  if (parsed.customPlaylists !== undefined && !Array.isArray(parsed.customPlaylists)) {
    return { bundle: null, error: '字段 customPlaylists 类型错误（应为数组）' };
  }
  if (parsed.favorites !== undefined && !Array.isArray(parsed.favorites)) {
    return { bundle: null, error: '字段 favorites 类型错误（应为字符串数组）' };
  }

  const safeHistory = Array.isArray(parsed.history)
    ? compactHistoryRuns(
        parsed.history.filter(
          (item): item is RunTelemetry =>
            isPlainObject(item) &&
            typeof item.id === 'string' &&
            typeof item.scenarioId === 'string' &&
            typeof item.score === 'number' &&
            Number.isFinite(item.score),
        ),
      )
    : [];

  const safeScenarios = Array.isArray(parsed.customScenarios)
    ? sanitizeCustomScenarios(parsed.customScenarios)
    : [];

  const safePlaylists = Array.isArray(parsed.customPlaylists)
    ? sanitizeCustomPlaylists(parsed.customPlaylists)
    : [];

  const safeFavorites = Array.isArray(parsed.favorites)
    ? parsed.favorites.filter((x): x is string => typeof x === 'string')
    : [];

  return {
    bundle: {
      version: 1,
      exportedAt:
        typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      settings: hydrateSettings(parsed.settings),
      history: safeHistory,
      customScenarios: safeScenarios,
      customPlaylists: safePlaylists,
      favorites: safeFavorites,
    },
  };
}

export function parseFullBackup(raw: string): FullBackupBundle | null {
  return validateAndParseFullBackup(raw).bundle;
}

function toFiniteVec3(value: unknown): [number, number, number] | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const [x, y, z] = value as unknown[];
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
    ? [x as number, y as number, z as number]
    : null;
}

function isPreaimStance(value: unknown): value is PreaimStance {
  return value === 'standing' || value === 'crouch' || value === 'head_glitch';
}

function nonEmptyText(value: unknown, fallback: string): string {
  return (typeof value === 'string' && value.trim()) || fallback;
}

/** Keeps only angles that can be turned into route geometry without throwing. */
function sanitizeCustomPreaimAngles(rawAngles: readonly unknown[]): CustomPreaimAngleInput[] {
  const angles: CustomPreaimAngleInput[] = [];
  for (const raw of rawAngles) {
    if (!isPlainObject(raw) || !isPreaimStance(raw.stance)) continue;
    const position = toFiniteVec3(raw.position);
    const safePos = toFiniteVec3(raw.safePos);
    const peekPos = toFiniteVec3(raw.peekPos);
    if (!position || !safePos || !peekPos) continue;
    const order = angles.length + 1;
    angles.push({
      calloutZh: nonEmptyText(raw.calloutZh, `自定义架点 ${order}`),
      calloutEn: nonEmptyText(raw.calloutEn, `Custom Hold ${order}`),
      stance: raw.stance,
      position,
      safePos,
      peekPos,
    });
  }
  return angles;
}

export function loadCustomPreaimOverlays(): Partial<Record<PreaimRouteId, CustomPreaimRouteOverlay>> {
  const raw = readJson<unknown>(KEYS.customPreaim, {});
  if (!isPlainObject(raw)) return {};
  const out: Partial<Record<PreaimRouteId, CustomPreaimRouteOverlay>> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isValidPreaimRouteId(k) || !isPlainObject(v) || !Array.isArray(v.angles)) continue;
    const angles = sanitizeCustomPreaimAngles(v.angles);
    if (angles.length === 0) continue;
    out[k] = {
      routeId: k,
      name: nonEmptyText(v.name, `${k} Custom`),
      angles,
      updatedAt: clampFinite(v.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0),
    };
  }
  return out;
}

export function saveCustomPreaimOverlays(
  map: Partial<Record<PreaimRouteId, CustomPreaimRouteOverlay>>,
): StorageWriteResult {
  return writeJson(KEYS.customPreaim, map);
}

export function clearAllLocalData(): void {
  for (const key of Object.values(KEYS)) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors on clear
    }
  }
}

import { DEFAULT_SETTINGS } from './defaults';
import type { AppSettings, RunTelemetry, ScenarioConfig, TrainingPlaylist } from './types';

const KEYS = {
  settings: 'mslab_local_settings_v1',
  history: 'mslab_local_history_v1',
  customScenarios: 'mslab_local_custom_scenarios_v1',
  customPlaylists: 'mslab_local_custom_playlists_v1',
  favorites: 'mslab_local_favorites_v1',
  recent: 'mslab_local_recent_v1',
} as const;

const MAX_HISTORY_RUNS = 300;

function deepMerge<T extends Record<string, unknown>>(base: T, patch: unknown): T {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return structuredClone(base);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (!(k in out)) continue;
    const baseVal = out[k as keyof T];
    if (
      baseVal &&
      typeof baseVal === 'object' &&
      !Array.isArray(baseVal) &&
      v &&
      typeof v === 'object' &&
      !Array.isArray(v)
    ) {
      (out as Record<string, unknown>)[k] = deepMerge(baseVal as Record<string, unknown>, v);
    } else if (v !== undefined) {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadSettings(): AppSettings {
  const saved = readJson<unknown>(KEYS.settings, null);
  return deepMerge(DEFAULT_SETTINGS as unknown as Record<string, unknown>, saved) as unknown as AppSettings;
}

export function saveSettings(settings: AppSettings): void {
  writeJson(KEYS.settings, settings);
}

export function loadHistory(): RunTelemetry[] {
  const list = readJson<RunTelemetry[]>(KEYS.history, []);
  return Array.isArray(list) ? list : [];
}

export function saveHistory(runs: RunTelemetry[]): void {
  writeJson(KEYS.history, runs.slice(0, MAX_HISTORY_RUNS));
}

export function loadCustomScenarios(): ScenarioConfig[] {
  const list = readJson<ScenarioConfig[]>(KEYS.customScenarios, []);
  return Array.isArray(list) ? list.map((s) => ({ ...s, builtIn: false })) : [];
}

export function saveCustomScenarios(scenarios: ScenarioConfig[]): void {
  writeJson(KEYS.customScenarios, scenarios);
}

export function loadCustomPlaylists(): TrainingPlaylist[] {
  const list = readJson<TrainingPlaylist[]>(KEYS.customPlaylists, []);
  return Array.isArray(list) ? list.map((p) => ({ ...p, builtIn: false })) : [];
}

export function saveCustomPlaylists(playlists: TrainingPlaylist[]): void {
  writeJson(KEYS.customPlaylists, playlists);
}

export function loadFavorites(): string[] {
  const list = readJson<string[]>(KEYS.favorites, ['four-target', 'bot-tracking', 'headshot-line']);
  return Array.isArray(list) ? list : [];
}

export function saveFavorites(ids: string[]): void {
  writeJson(KEYS.favorites, ids);
}

export function loadRecent(): string[] {
  const list = readJson<string[]>(KEYS.recent, [
    'four-target',
    'bot-tracking',
    'three-target',
    'single-chain',
    'reaction-single',
  ]);
  return Array.isArray(list) ? list : [];
}

export function saveRecent(ids: string[]): void {
  writeJson(KEYS.recent, ids.slice(0, 12));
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

export function parseFullBackup(raw: string): FullBackupBundle | null {
  try {
    const parsed = JSON.parse(raw) as Partial<FullBackupBundle>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    return {
      version: 1,
      exportedAt: parsed.exportedAt ?? new Date().toISOString(),
      settings: deepMerge(
        DEFAULT_SETTINGS as unknown as Record<string, unknown>,
        parsed.settings,
      ) as unknown as AppSettings,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY_RUNS) : [],
      customScenarios: Array.isArray(parsed.customScenarios)
        ? parsed.customScenarios.map((s) => ({ ...s, builtIn: false }))
        : [],
      customPlaylists: Array.isArray(parsed.customPlaylists)
        ? parsed.customPlaylists.map((p) => ({ ...p, builtIn: false }))
        : [],
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
    };
  } catch {
    return null;
  }
}

export function clearAllLocalData(): void {
  for (const key of Object.values(KEYS)) {
    try {
      localStorage.removeItem(key);
    } catch {}
  }
}

import { GAME_PRESETS, WEAPON_SPECS } from '../../core/defaults';
import { formatKeyCode } from '../../core/keyLabels';
import type { AppLanguage, GameId, WeaponId } from '../../core/types';

/** An explicit `lang` prop wins; otherwise follow the language the app wrote on `<html lang>`. */
export function resolveModalLang(lang?: AppLanguage): AppLanguage {
  if (lang !== undefined) return lang;
  return typeof document !== 'undefined' && document.documentElement?.lang === 'en-US'
    ? 'en-US'
    : 'zh-CN';
}

const GAME_NAME_EN: Record<GameId, string> = {
  valorant: 'VALORANT',
  cs2: 'CS2',
  apex: 'Apex Legends',
  delta: 'Delta Force',
  ow2: 'Overwatch 2',
  custom: 'Custom Game',
};

export function formatGameName(id: GameId, isEn: boolean): string {
  return isEn ? GAME_NAME_EN[id] : GAME_PRESETS[id].name;
}

const GAME_BADGE_EN: Partial<Record<GameId, string>> = {
  delta: 'Unlocked',
  custom: 'Custom YAW',
};

export function formatGameBadge(id: GameId, isEn: boolean): string | undefined {
  return isEn ? GAME_BADGE_EN[id] : GAME_PRESETS[id].badge;
}

const WEAPON_NAME_EN: Record<WeaponId, string> = {
  vandal: 'Vandal',
  phantom: 'Phantom (Suppressed)',
  guardian: 'Guardian (Semi-Auto)',
  stinger: 'Stinger / Spectre',
  sheriff: 'Sheriff / Ghost',
  marshal: 'Marshal / Outlaw',
  operator: 'Operator',
  odin: 'Odin / Ares',
};

export function formatWeaponName(id: WeaponId, isEn: boolean): string {
  return isEn ? WEAPON_NAME_EN[id] : WEAPON_SPECS[id].name;
}

const KEY_LABEL_EN: Record<string, string> = {
  Space: 'Space',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt',
  AltRight: 'Right Alt',
};

export function formatKeyLabel(code: string, isEn: boolean): string {
  if (!isEn) return formatKeyCode(code);
  if (!code) return 'Unbound';
  return KEY_LABEL_EN[code] ?? formatKeyCode(code);
}

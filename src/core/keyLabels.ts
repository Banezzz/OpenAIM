import type { AppLanguage } from './types';

const SPECIAL_LABELS: Record<AppLanguage, Readonly<Record<string, string>>> = {
  'zh-CN': {
    Space: '空格',
    ShiftLeft: '左 Shift',
    ShiftRight: '右 Shift',
    ControlLeft: '左 Ctrl',
    ControlRight: '右 Ctrl',
    AltLeft: '左 Alt',
    AltRight: '右 Alt',
    CapsLock: 'Caps',
    Escape: 'ESC',
  },
  'en-US': {
    Space: 'Space',
    ShiftLeft: 'Left Shift',
    ShiftRight: 'Right Shift',
    ControlLeft: 'Left Ctrl',
    ControlRight: 'Right Ctrl',
    AltLeft: 'Left Alt',
    AltRight: 'Right Alt',
    CapsLock: 'Caps',
    Escape: 'ESC',
  },
};

/** Maps any language value, e.g. `en` from an edited backup, to one that the app has copy for. */
export function normalizeAppLanguage(value: unknown): AppLanguage {
  return typeof value === 'string' && value.toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN';
}

/** An explicit `lang` wins; otherwise follow the language the app wrote on `<html lang>`. */
export function formatKeyCode(code: string, lang?: AppLanguage): string {
  const effectiveLang = normalizeAppLanguage(
    lang ?? (typeof document !== 'undefined' ? document.documentElement?.lang : undefined),
  );
  if (!code) return effectiveLang === 'en-US' ? 'Unbound' : '未绑定';
  const special = SPECIAL_LABELS[effectiveLang][code];
  if (special) return special;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export function formatDurationClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

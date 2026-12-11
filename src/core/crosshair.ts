import { DEFAULT_CROSSHAIR_PROFILE } from './defaults';
import type { CrosshairProfile } from './types';

const VAL_COLOR_INDEX: Record<number, { preset: string; hex: string }> = {
  0: { preset: 'white', hex: '#FFFFFF' },
  1: { preset: 'green', hex: '#00FF00' },
  2: { preset: 'yellowgreen', hex: '#7FFF00' },
  3: { preset: 'greenyellow', hex: '#DFFF00' },
  4: { preset: 'yellow', hex: '#FFFF00' },
  5: { preset: 'cyan', hex: '#00FFFF' },
  6: { preset: 'pink', hex: '#FF4DFF' },
  7: { preset: 'red', hex: '#FF2E3B' },
  8: { preset: 'custom', hex: '#6FFFE9' },
};

const PRESET_TO_INDEX: Record<string, number> = {
  white: 0,
  green: 1,
  yellowgreen: 2,
  greenyellow: 3,
  yellow: 4,
  cyan: 5,
  pink: 6,
  red: 7,
  custom: 8,
};

/**
 * Parses a standard Valorant crosshair profile share code (e.g. "0;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0")
 * into our CrosshairProfile structure.
 */
export function parseValorantCrosshairCode(raw: string): { profile: CrosshairProfile; error?: string } {
  const code = raw.trim();
  if (!code || !code.includes(';')) {
    return { profile: structuredClone(DEFAULT_CROSSHAIR_PROFILE), error: '无效的准星代码格式（需使用分号分隔的瓦式代码）' };
  }

  const tokens = code.split(';');
  const p = structuredClone(DEFAULT_CROSSHAIR_PROFILE);
  // Reset defaults to Valorant's standard baseline when importing
  p.color = '#FFFFFF';
  p.colorPreset = 'white';
  p.outline = true;
  p.outlineOpacity = 0.5;
  p.outlineThickness = 1;
  p.centerDot = false;
  p.centerDotOpacity = 1;
  p.centerDotThickness = 2;
  p.inner = {
    show: true,
    opacity: 0.8,
    lengthH: 6,
    lengthV: 6,
    independentV: false,
    thickness: 2,
    offset: 3,
    movementError: false,
    firingError: true,
  };
  p.outer = {
    show: true,
    opacity: 0.35,
    lengthH: 2,
    lengthV: 2,
    independentV: false,
    thickness: 2,
    offset: 10,
    movementError: true,
    firingError: true,
  };

  // Focus on primary segment ("P") if present, otherwise parse full token list
  let inPrimary = !tokens.includes('P');
  for (let i = 0; i < tokens.length; i++) {
    const key = tokens[i];
    if (key === 'P') {
      inPrimary = true;
      continue;
    }
    if (key === 'A' || key === 'S') {
      if (inPrimary && tokens.includes('P')) break;
      continue;
    }
    if (!inPrimary) continue;
    const val = tokens[i + 1];
    if (val === undefined) break;

    const num = Number(val);
    switch (key) {
      case 'c': {
        const entry = VAL_COLOR_INDEX[num];
        if (entry) {
          p.colorPreset = entry.preset;
          p.color = entry.hex;
        }
        i++;
        break;
      }
      case 'u': {
        const hex6 = val.replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
        if (hex6.length === 6) {
          p.color = `#${hex6.toUpperCase()}`;
          p.colorPreset = 'custom';
        }
        i++;
        break;
      }
      case 'h':
        p.outline = num === 1;
        i++;
        break;
      case 'o':
        p.outlineOpacity = clamp(num, 0, 1);
        i++;
        break;
      case 't':
        p.outlineThickness = clamp(num, 1, 6);
        i++;
        break;
      case 'd':
        p.centerDot = num === 1;
        i++;
        break;
      case 'a':
        p.centerDotOpacity = clamp(num, 0, 1);
        i++;
        break;
      case 'z':
        p.centerDotThickness = clamp(num, 1, 6);
        i++;
        break;
      case 'f':
        p.fadeTopOnError = num === 1;
        i++;
        break;
      case 'm':
        p.overrideFiringOffset = num === 1;
        i++;
        break;
      case '0b':
        p.inner.show = num === 1;
        i++;
        break;
      case '0a':
        p.inner.opacity = clamp(num, 0, 1);
        i++;
        break;
      case '0l':
        p.inner.lengthH = clamp(num, 0, 20);
        if (!p.inner.independentV) p.inner.lengthV = p.inner.lengthH;
        i++;
        break;
      case '0v':
        p.inner.lengthV = clamp(num, 0, 20);
        p.inner.independentV = true;
        i++;
        break;
      case '0g':
        p.inner.independentV = num === 1;
        i++;
        break;
      case '0t':
        p.inner.thickness = clamp(num, 1, 10);
        i++;
        break;
      case '0o':
        p.inner.offset = clamp(num, 0, 20);
        i++;
        break;
      case '0m':
        p.inner.movementError = num === 1;
        i++;
        break;
      case '0f':
        p.inner.firingError = num === 1;
        i++;
        break;
      case '1b':
        p.outer.show = num === 1;
        i++;
        break;
      case '1a':
        p.outer.opacity = clamp(num, 0, 1);
        i++;
        break;
      case '1l':
        p.outer.lengthH = clamp(num, 0, 10);
        if (!p.outer.independentV) p.outer.lengthV = p.outer.lengthH;
        i++;
        break;
      case '1v':
        p.outer.lengthV = clamp(num, 0, 10);
        p.outer.independentV = true;
        i++;
        break;
      case '1g':
        p.outer.independentV = num === 1;
        i++;
        break;
      case '1t':
        p.outer.thickness = clamp(num, 1, 10);
        i++;
        break;
      case '1o':
        p.outer.offset = clamp(num, 0, 40);
        i++;
        break;
      case '1m':
        p.outer.movementError = num === 1;
        i++;
        break;
      case '1f':
        p.outer.firingError = num === 1;
        i++;
        break;
      default:
        break;
    }
  }
  return { profile: p };
}

export function exportValorantCrosshairCode(p: CrosshairProfile): string {
  const parts: string[] = ['0', 'P'];
  const cIdx = PRESET_TO_INDEX[p.colorPreset] ?? 8;
  parts.push('c', String(cIdx));
  if (cIdx === 8) {
    parts.push('u', `${p.color.replace('#', '').toUpperCase()}FF`);
  }
  parts.push('h', p.outline ? '1' : '0');
  if (p.outline) {
    parts.push('t', String(p.outlineThickness), 'o', p.outlineOpacity.toFixed(2));
  }
  parts.push('d', p.centerDot ? '1' : '0');
  if (p.centerDot) {
    parts.push('z', String(p.centerDotThickness), 'a', p.centerDotOpacity.toFixed(2));
  }
  parts.push('f', p.fadeTopOnError ? '1' : '0');
  if (p.overrideFiringOffset) {
    parts.push('m', '1');
  }
  parts.push('0b', p.inner.show ? '1' : '0');
  if (p.inner.show) {
    parts.push(
      '0t',
      String(p.inner.thickness),
      '0l',
      String(p.inner.lengthH),
      '0o',
      String(p.inner.offset),
      '0a',
      p.inner.opacity.toFixed(2),
      '0m',
      p.inner.movementError ? '1' : '0',
      '0f',
      p.inner.firingError ? '1' : '0',
    );
    if (p.inner.independentV) {
      parts.push('0g', '1', '0v', String(p.inner.lengthV));
    }
  }
  parts.push('1b', p.outer.show ? '1' : '0');
  if (p.outer.show) {
    parts.push(
      '1t',
      String(p.outer.thickness),
      '1l',
      String(p.outer.lengthH),
      '1o',
      String(p.outer.offset),
      '1a',
      p.outer.opacity.toFixed(2),
      '1m',
      p.outer.movementError ? '1' : '0',
      '1f',
      p.outer.firingError ? '1' : '0',
    );
    if (p.outer.independentV) {
      parts.push('1g', '1', '1v', String(p.outer.lengthV));
    }
  }
  return parts.join(';');
}

export interface ProValorantCrosshairPreset {
  id: string;
  labelZh: string;
  labelEn: string;
  swatchHex: string;
  code: string;
}

export const V6_PRO_VALORANT_CROSSHAIRS: readonly ProValorantCrosshairPreset[] = [
  {
    id: 'tenz',
    labelZh: 'TenZ · 青色经典十字',
    labelEn: 'TenZ · Classic Cyan Cross',
    swatchHex: '#00FFFF',
    code: '0;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0',
  },
  {
    id: 'demon1',
    labelZh: 'Demon1 · 极简白点/微十字',
    labelEn: 'Demon1 · Minimal White Micro',
    swatchHex: '#FFFFFF',
    code: '0;P;c;0;h;1;t;1;o;1;d;0;0t;1;0l;3;0o;2;0a;1;0f;0;1b;0',
  },
  {
    id: 'aspas',
    labelZh: 'Aspas · 翠绿紧凑十字',
    labelEn: 'Aspas · Emerald Tight Cross',
    swatchHex: '#00FF00',
    code: '0;P;c;1;h;0;0t;1;0l;4;0o;1;0a;1;0f;0;1b;0',
  },
  {
    id: 'zmjjkk',
    labelZh: 'ZmjjKK · 纯白锐利短十字',
    labelEn: 'ZmjjKK · Sharp White Cross',
    swatchHex: '#FFFFFF',
    code: '0;P;c;0;h;0;0t;1;0l;3;0o;2;0a;1;0f;0;1b;0',
  },
  {
    id: 'primmie',
    labelZh: 'Primmie · 无外框微点',
    labelEn: 'Primmie · Outlineless Micro Dot',
    swatchHex: '#00FFFF',
    code: '0;P;c;5;h;0;d;1;z;2;a;1;0b;0;1b;0',
  },
  {
    id: 'f0rsaken',
    labelZh: 'f0rsakeN · 黄色动态外框',
    labelEn: 'f0rsakeN · Yellow Dynamic Frame',
    swatchHex: '#FFFF00',
    code: '0;P;c;4;h;1;t;1;o;0.7;0l;3;0o;2;0a;1;0m;0;0f;0;1b;1;1l;2;1o;6;1a;0.45;1m;1;1f;1',
  },
  {
    id: 'mslab',
    labelZh: 'MsLab · 青色描边十字',
    labelEn: 'MsLab · Outlined Teal Cross',
    swatchHex: '#6FFFE9',
    code: '0;P;c;8;u;6FFFE9FF;h;1;t;1;o;0.65;0t;2;0l;5;0o;3;0a;1;0f;0;1b;0',
  },
] as const;

export const PRO_CROSSHAIR_PRESETS: Array<{ name: string; code: string }> =
  V6_PRO_VALORANT_CROSSHAIRS.map((p) => ({ name: p.labelZh, code: p.code }));

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

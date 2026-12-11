import { DEFAULT_SETTINGS } from './defaults';
import type { SceneSettings } from './types';

export type UiThemeId =
  | 'protocol_v'
  | 'cyber_neon'
  | 'dark'
  | 'optic_lab'
  | 'oled_abyss'
  | 'cute'
  | 'retro_crt'
  | 'light';

/** Display order of the theme picker. */
export const UI_THEME_IDS: readonly UiThemeId[] = [
  'protocol_v',
  'cyber_neon',
  'dark',
  'optic_lab',
  'oled_abyss',
  'cute',
  'retro_crt',
  'light',
];

const UI_THEME_ID_SET = new Set<string>(UI_THEME_IDS);

export function isUiThemeId(value: unknown): value is UiThemeId {
  return typeof value === 'string' && UI_THEME_ID_SET.has(value);
}

/** Range colors a theme may drive. Toggles and outline thickness always stay user-owned. */
export type UiThemeScenePreset = Pick<
  SceneSettings,
  | 'floorColor'
  | 'wallColor'
  | 'skyColor'
  | 'gridColor'
  | 'crossLineColor'
  | 'targetColor'
  | 'targetHitColor'
  | 'botOutlineColor'
>;

export interface UiThemePreset {
  id: UiThemeId;
  nameZh: string;
  nameEn: string;
  taglineZh: string;
  taglineEn: string;
  badgeZh: string;
  badgeEn: string;
  isDark: boolean;
  /** `[shellHex, cardHex, primaryAccentHex, secondaryAccentHex]` */
  swatches: readonly [string, string, string, string];
  scenePreset: UiThemeScenePreset;
}

export const UI_THEME_PRESETS: Readonly<Record<UiThemeId, UiThemePreset>> = {
  protocol_v: {
    id: 'protocol_v',
    nameZh: '无畏红黑',
    nameEn: 'Protocol V',
    taglineZh: '战术黑曜石底色，绯红与源能青双强调',
    taglineEn: 'Tactical obsidian with crimson and radianite accents',
    badgeZh: '默认',
    badgeEn: 'Default',
    isDark: true,
    swatches: ['#090C12', '#121824', '#FF4655', '#00E5C3'],
    scenePreset: {
      skyColor: '#0B1018',
      floorColor: '#121A24',
      wallColor: '#182230',
      gridColor: '#28384C',
      crossLineColor: '#FF4655',
      targetColor: '#FF4655',
      targetHitColor: '#00E5C3',
      botOutlineColor: '#FF4655',
    },
  },
  cyber_neon: {
    id: 'cyber_neon',
    nameZh: '赛博霓虹',
    nameEn: 'Cyber Neon',
    taglineZh: '合成波紫靛夜色，电光青与品红',
    taglineEn: 'Synthwave violet night with electric cyan and magenta',
    badgeZh: '霓虹',
    badgeEn: 'Synthwave',
    isDark: true,
    swatches: ['#090616', '#140E2A', '#00E5FF', '#FF2A85'],
    scenePreset: {
      skyColor: '#080514',
      floorColor: '#100B24',
      wallColor: '#171033',
      gridColor: '#2E1F5E',
      crossLineColor: '#00E5FF',
      targetColor: '#FF2A85',
      targetHitColor: '#00E5FF',
      botOutlineColor: '#FF2A85',
    },
  },
  dark: {
    id: 'dark',
    nameZh: '碳纤竞赛',
    nameEn: 'Carbon Pro',
    taglineZh: '低眩光石墨灰，长时间训练更稳定',
    taglineEn: 'Low-glare graphite built for long sessions',
    badgeZh: '竞技',
    badgeEn: 'Pro',
    isDark: true,
    swatches: ['#0D1015', '#171C24', '#FF4D5E', '#2DD4BF'],
    scenePreset: {
      skyColor: '#0B0F14',
      floorColor: '#141B22',
      wallColor: '#1C252F',
      gridColor: '#2C3947',
      crossLineColor: '#FF4D5E',
      targetColor: '#FF4D5E',
      targetHitColor: '#2DD4BF',
      botOutlineColor: '#FF4D5E',
    },
  },
  optic_lab: {
    id: 'optic_lab',
    nameZh: '光学实验室',
    nameEn: 'Optic Lab',
    taglineZh: '冷钛白界面，搭配深蓝灰测试靶场',
    taglineEn: 'Cool titanium studio over a slate test range',
    badgeZh: '明亮',
    badgeEn: 'Bright',
    isDark: false,
    swatches: ['#EEF2F7', '#FFFFFF', '#E11D48', '#0284C7'],
    scenePreset: {
      skyColor: '#16202C',
      floorColor: '#1F2D3D',
      wallColor: '#28384B',
      gridColor: '#3B5068',
      crossLineColor: '#FB7185',
      targetColor: '#FB7185',
      targetHitColor: '#38BDF8',
      botOutlineColor: '#FB7185',
    },
  },
  oled_abyss: {
    id: 'oled_abyss',
    nameZh: '纯黑深渊',
    nameEn: 'OLED Abyss',
    taglineZh: '纯黑像素熄灭，琥珀目标适合暗室',
    taglineEn: 'True-black pixels with amber targets for dark rooms',
    badgeZh: '纯黑',
    badgeEn: 'True Black',
    isDark: true,
    swatches: ['#000000', '#080B10', '#F59E0B', '#2DD4BF'],
    scenePreset: {
      skyColor: '#020406',
      floorColor: '#080C10',
      wallColor: '#0D131A',
      gridColor: '#1B2634',
      crossLineColor: '#F59E0B',
      targetColor: '#F59E0B',
      targetHitColor: '#2DD4BF',
      botOutlineColor: '#F59E0B',
    },
  },
  cute: {
    id: 'cute',
    nameZh: '粉樱电玩',
    nameEn: 'Sakura Pulse',
    taglineZh: '樱粉柔光界面，街机紫夜靶场',
    taglineEn: 'Soft sakura shell over an arcade pastel night',
    badgeZh: '可爱',
    badgeEn: 'Pastel',
    isDark: false,
    swatches: ['#FDF2F7', '#FFFFFF', '#EC4899', '#14B8A6'],
    scenePreset: {
      skyColor: '#181326',
      floorColor: '#211A33',
      wallColor: '#2B2240',
      gridColor: '#433560',
      crossLineColor: '#FF5C8A',
      targetColor: '#FF5C8A',
      targetHitColor: '#2EC4B6',
      botOutlineColor: '#FF5C8A',
    },
  },
  retro_crt: {
    id: 'retro_crt',
    nameZh: '战术雷达',
    nameEn: 'Phosphor Radar',
    taglineZh: '磷光绿雷达屏，琥珀色目标信号',
    taglineEn: 'Phosphor-green radar with amber contacts',
    badgeZh: '复古',
    badgeEn: 'Retro',
    isDark: true,
    swatches: ['#050E09', '#0B1A12', '#10B981', '#FBBF24'],
    scenePreset: {
      skyColor: '#040B07',
      floorColor: '#08160E',
      wallColor: '#0D2115',
      gridColor: '#183D27',
      crossLineColor: '#10B981',
      targetColor: '#FBBF24',
      targetHitColor: '#10B981',
      botOutlineColor: '#FBBF24',
    },
  },
  light: {
    id: 'light',
    nameZh: '经典暖白',
    nameEn: 'Classic Ivory',
    taglineZh: '初代暖白界面与经典暗蓝靶场',
    taglineEn: 'The original warm ivory shell and dark blue range',
    badgeZh: '经典',
    badgeEn: 'Classic',
    isDark: false,
    swatches: ['#F3EFE8', '#FFFFFF', '#FF4655', '#00B9AA'],
    scenePreset: {
      skyColor: DEFAULT_SETTINGS.scene.skyColor,
      floorColor: DEFAULT_SETTINGS.scene.floorColor,
      wallColor: DEFAULT_SETTINGS.scene.wallColor,
      gridColor: DEFAULT_SETTINGS.scene.gridColor,
      crossLineColor: DEFAULT_SETTINGS.scene.crossLineColor,
      targetColor: DEFAULT_SETTINGS.scene.targetColor,
      targetHitColor: DEFAULT_SETTINGS.scene.targetHitColor,
      botOutlineColor: DEFAULT_SETTINGS.scene.botOutlineColor,
    },
  },
};

export function getUiThemePreset(id: UiThemeId): UiThemePreset {
  return UI_THEME_PRESETS[id];
}

/**
 * Derives the scene to render. The persisted `settings.scene` stays the user's own palette and is
 * never written by a theme switch, so turning sync off always restores it.
 *
 * Returns `baseScene` itself when sync is off and a new object otherwise; memoize in render paths.
 */
export function resolveEffectiveScene(
  baseScene: SceneSettings,
  themeId: UiThemeId,
  syncSceneWithTheme: boolean,
): SceneSettings {
  if (!syncSceneWithTheme) return baseScene;
  return { ...baseScene, ...getUiThemePreset(themeId).scenePreset };
}

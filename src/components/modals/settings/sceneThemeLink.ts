import { getUiThemePreset, type UiThemeScenePreset } from '../../../core/themes';
import type { AppSettings, SceneSettings } from '../../../core/types';

/**
 * Applies a scene edit to the settings draft. While the theme drives the range, changing any color
 * it controls unlinks the theme in the same update, so the saved settings always render what the
 * user just picked. Edits to user-owned fields (toggles, outline thickness) keep the link.
 */
export function applySceneEdit(prev: AppSettings, scene: SceneSettings): AppSettings {
  if (!prev.display.syncSceneWithTheme) return { ...prev, scene };
  const themedKeys = Object.keys(
    getUiThemePreset(prev.display.uiTheme).scenePreset,
  ) as Array<keyof UiThemeScenePreset>;
  const changedThemedColor = themedKeys.some(
    (key) => scene[key].toUpperCase() !== prev.scene[key].toUpperCase(),
  );
  if (!changedThemedColor) return { ...prev, scene };
  return { ...prev, scene, display: { ...prev.display, syncSceneWithTheme: false } };
}

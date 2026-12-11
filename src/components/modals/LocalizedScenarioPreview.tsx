import React from 'react';
import { localizeScenario } from '../../core/catalogI18n';
import type { ScenarioConfig, SceneSettings } from '../../core/types';
import { ScenarioPreviewCanvas } from '../common/ScenarioPreviewCanvas';

/**
 * `ScenarioPreviewCanvas` hardcodes a Chinese `aria-label`, so the English UI overrides it here.
 * The canvas is always called as a hook-bearing function, which keeps hook order stable.
 */
export function LocalizedScenarioPreview({
  isEn,
  scenario,
  sceneSettings,
  animate,
  height,
  className,
}: {
  isEn: boolean;
  scenario: ScenarioConfig;
  sceneSettings: SceneSettings;
  animate?: boolean;
  height?: number;
  className?: string;
}): React.ReactElement {
  const localized = isEn ? localizeScenario(scenario, 'en-US') : scenario;
  const el = ScenarioPreviewCanvas({
    scenario: localized,
    sceneSettings,
    animate,
    height,
    className,
  });
  return isEn
    ? React.cloneElement(
        el as React.ReactElement<React.CanvasHTMLAttributes<HTMLCanvasElement>>,
        { 'aria-label': `${localized.name} scene preview` },
      )
    : el;
}

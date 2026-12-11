/**
 * Theme-safe chart inks.
 *
 * Raw accents such as `--accent-amber` or `--accent-teal` drop to roughly 2:1 on light panels.
 * Mixing toward `--text-primary` darkens an accent on light themes and lightens it on dark ones,
 * so a single definition stays readable in all 8 themes. Text needs more contrast than strokes.
 */
function mixWithText(accentVar: string, accentPct: number): string {
  return `color-mix(in srgb, var(${accentVar}) ${accentPct}%, var(--text-primary))`;
}

const STROKE_PCT = 76;
const TEXT_PCT = 60;

export const CHART_STROKE = {
  red: mixWithText('--accent-red', STROKE_PCT),
  teal: mixWithText('--accent-teal', STROKE_PCT),
  amber: mixWithText('--accent-amber', STROKE_PCT),
} as const;

export const CHART_TEXT = {
  red: mixWithText('--accent-red', TEXT_PCT),
  teal: mixWithText('--accent-teal', TEXT_PCT),
  amber: mixWithText('--accent-amber', TEXT_PCT),
} as const;

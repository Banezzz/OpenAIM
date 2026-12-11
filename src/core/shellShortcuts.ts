import type { ActiveModal, LiveHudSnapshot } from './types';

/** Everything the shell needs to know before it may act on a global hotkey. */
export interface ShellShortcutContext {
  phase: LiveHudSnapshot['phase'];
  pointerLocked: boolean;
  activeModal: ActiveModal;
  /** True when the key event targets an input, textarea, select, or contenteditable element. */
  isEditableTarget: boolean;
}

export const IMMERSION_SHORTCUT_LABEL = 'Ctrl+\\';

/** Shell hotkeys must never steal input or move layout under a live run. */
function isRunInputActive(ctx: ShellShortcutContext): boolean {
  return ctx.pointerLocked || ctx.phase === 'running' || ctx.phase === 'countdown';
}

/**
 * The palette opens from the bare shell only. While it is already open the same shortcut is
 * admitted from its own search field so that it can toggle the palette closed.
 */
export function canTriggerCommandPalette(ctx: ShellShortcutContext): boolean {
  if (isRunInputActive(ctx)) return false;
  if (ctx.activeModal === 'command_palette') return true;
  return ctx.activeModal === null && !ctx.isEditableTarget;
}

/** Immersion mode resizes the viewport, so it is limited to the bare shell outside live runs. */
export function canTriggerImmersionToggle(ctx: ShellShortcutContext): boolean {
  return !isRunInputActive(ctx) && ctx.activeModal === null && !ctx.isEditableTarget;
}

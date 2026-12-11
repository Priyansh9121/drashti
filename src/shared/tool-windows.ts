import type { MessageTemplate } from './messages';
import { type QuickBarResult, type QuickPin, withPin, withoutPin } from './quick-bar';
import type { BridgePage } from './bridge-page';

/*
 * The operator's tool windows (popped out of the tool dock): Messages and Timers, and since alpha.28 (P8) Picture in
 * Picture's own window, opened from the top bar (the owner: "a button in the top bar only, opening a simple window to go
 * live or off"). Each may send its own engine commands through tools.command and none of another's.
 */
export type ToolWindowKind = 'messages' | 'timers' | 'pip';
export const isToolWindowKind = (value: unknown): value is ToolWindowKind =>
  value === 'messages' || value === 'timers' || value === 'pip';

const COMMANDS: Readonly<Record<ToolWindowKind, readonly string[]>> = {
  messages: ['showMessage', 'hideMessage'],
  timers: ['startTimer', 'pauseTimer', 'resetTimer', 'showAudienceTimer', 'hideAudienceTimer'],
  // The box alone: put up (what is in it, where), taken off, swapped, moved. Never a clear, a slide or a cover.
  pip: ['showPip', 'hidePip', 'swapPip', 'placePip'],
};

/**
 * The page each kind shows: Messages and Timers share the Tools page; Picture in Picture has a page of its own
 * (pip.html), so its bridge is only what it uses and the Tools page gains nothing of it.
 */
export const toolWindowPage = (kind: ToolWindowKind): Extract<BridgePage, 'tools' | 'pip'> =>
  kind === 'pip' ? 'pip' : 'tools';

/** Scope only. Main still parses the complete command and checks the current engine revision. */
export function toolCommandAllowed(kind: ToolWindowKind, command: unknown): boolean {
  if (command === null || typeof command !== 'object' || !('type' in command)) return false;
  return typeof command.type === 'string' && COMMANDS[kind].includes(command.type);
}

/** Only one saved message can be pinned/unpinned; no caller-supplied whole-bar replacement. */
export function messagePinChange(
  pins: readonly QuickPin[],
  templateId: string,
  template: Pick<MessageTemplate, 'id' | 'name'> | null,
  on: boolean,
): QuickBarResult {
  if (!on) return { ok: true, pins: withoutPin(pins, `message:${templateId}`) };
  if (template?.id !== templateId) return { ok: false, message: 'That message no longer exists.' };
  const next = withPin(pins, { kind: 'message', templateId, label: template.name });
  return next.full
    ? { ok: false, message: 'The quick bar is full. Unpin an item before adding another.' }
    : { ok: true, pins: next.pins };
}

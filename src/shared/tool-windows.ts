import type { MessageTemplate } from './messages';
import { type QuickBarResult, type QuickPin, withPin, withoutPin } from './quick-bar';
export type ToolWindowKind = 'messages' | 'timers';
export const isToolWindowKind = (value: unknown): value is ToolWindowKind =>
  value === 'messages' || value === 'timers';

const COMMANDS: Readonly<Record<ToolWindowKind, readonly string[]>> = {
  messages: ['showMessage', 'hideMessage'],
  timers: ['startTimer', 'pauseTimer', 'resetTimer', 'showAudienceTimer', 'hideAudienceTimer'],
};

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
  if (!template || template.id !== templateId)
    return { ok: false, message: 'That message no longer exists.' };
  const next = withPin(pins, { kind: 'message', templateId, label: template.name });
  return next.full
    ? { ok: false, message: 'The quick bar is full. Unpin an item before adding another.' }
    : { ok: true, pins: next.pins };
}

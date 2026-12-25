import type { BridgePage } from '../bridge/bridge-page';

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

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

import { engineSeenSchema } from '../../shared/controls/controller-actions';
import { type CommandResult, parseEngineCommand } from '../../shared/engine/commands';
import type { ShowEngine } from '../engine/show/show-engine';

/**
 * Validates and runs one engine command that arrived over IPC.
 * `allowed` says whether the sending page may control the show.
 */
export function runEngineCommand(
  engine: ShowEngine,
  raw: unknown,
  allowed: boolean,
  seen?: unknown,
): CommandResult {
  if (!allowed)
    return { ok: false, error: 'forbidden', message: 'Only the operator window can control the show' };
  if (seen !== undefined) {
    const checked = engineSeenSchema.safeParse(seen);
    const press = (raw as { type?: string } | null | undefined)?.type;
    if (!checked.success || !engine.acceptsPress(checked.data.rev, checked.data.session, press))
      return {
        ok: false,
        error: 'forbidden',
        message: 'The show already moved. Check LIVE and press again.',
      };
  }
  const parsed = parseEngineCommand(raw);
  if (!parsed.ok) return { ok: false, error: 'invalid-command', message: parsed.message };
  return engine.dispatch(parsed.command);
}

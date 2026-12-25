import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/bridge/ipc';
import { handle } from '../ipc/handle';

/**
 * As the practice show begins (review 10), the operator window has the Messages and Timers windows closed, at once,
 * as quitting does: popped out of the tool dock, they work the hall's real screens (tools.command) and never hear of
 * the practice show, which lives in the operator window alone. No other page may close them.
 */
export function handleToolWindowsClose(o: {
  fromOperator: (e: IpcMainInvokeEvent) => boolean;
  windows: () => { close(): void } | null;
}): void {
  handle(IPC.tools.close, (e) => {
    if (o.fromOperator(e)) o.windows()?.close();
    return null;
  });
}

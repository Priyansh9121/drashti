import { useQuickBar } from '../quick-bar/quick-bar-store';
import { isToolWindowKind } from '../../../shared/tool-windows';
import { usePractice } from '../practice/practice-store';
import { useNotice } from './actions';

/** True when this tool opens in its own window instead of disclosing the dock drawer. */
export function openToolWindow(id: unknown): boolean {
  if (!isToolWindowKind(id)) return false;
  void window.drashti.tools
    .open(id)
    .then((result) => {
      if (!result.ok) useNotice.setState({ text: result.message });
    })
    .catch(() => useNotice.setState({ text: 'The tool window couldn’t open. Try again.' }));
  return true;
}

/**
 * As the practice show begins (review 10), the Messages and Timers windows close: popped out of the tool dock, they
 * work the hall's real screens and never hear of it. Only that is asked of the main process; the practice itself
 * stays in the operator window. Followed once by the operator window (App); gives back the unfollow.
 */
export function closeToolWindowsAsPracticeBegins(): () => void {
  return usePractice.subscribe((now, was) => {
    if (now.on && !was.on) void window.drashti.tools.close().catch(() => null);
  });
}

export async function pinToolMessage(templateId: string, on: boolean): Promise<void> {
  try {
    const result = await window.drashti.tools.pinMessage(templateId, on);
    if (result.ok) useQuickBar.setState({ pins: result.pins });
    else useNotice.setState({ text: result.message });
  } catch {
    useNotice.setState({ text: 'The message couldn’t be pinned. Try again.' });
  }
}

export async function openToolCalendar(): Promise<void> {
  try {
    if (await window.drashti.tools.calendar()) return;
  } catch {
    /* The notice is the same if the operator window went away. */
  }
  useNotice.setState({ text: 'The calendar couldn’t open. Try again.' });
}

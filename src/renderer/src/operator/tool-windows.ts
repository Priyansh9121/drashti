import { useQuickBar } from '../quick-bar/quick-bar-store';
import { isToolWindowKind } from '../../../shared/tool-windows';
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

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

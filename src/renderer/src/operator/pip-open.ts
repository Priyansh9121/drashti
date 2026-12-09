import { usePractice } from '../practice/practice-store';
import { openPipDialog, usePipUi } from './pip-store';
import { toolDockStore } from './tool-dock-store';

/*
 * Where Picture in Picture opens (alpha.27, pipux10; the owner, 9 Dec: "it was hard for users to figure out how to use
 * it"): the top bar's Picture in Picture, the bottom strip's (unlit) and Tools › Picture in Picture… open its panel
 * beside LIVE (PipPanel.tsx), where the whole job is done in view of LIVE with the show's keys still working, not the
 * dialog over everything. The dialog stays as the panel's More choices… (a border, rounded corners, how it comes on).
 * The practice show has no tools beside LIVE: there they open the dialog, which only chooses and previews (rc4 review 9).
 */

/** The panel's tool beside LIVE (live-tools.ts). */
export const PIP_TOOL = 'picture-in-picture';

/** The tool dock as openPip asks it (tool-dock-store.ts request). */
interface Dock {
  request(id: typeof PIP_TOOL, cause: 'external'): 'applied' | 'queued' | 'ignored';
}

/** Open Picture in Picture's panel beside LIVE (practising, or with no panel to open, its dialog). */
export function openPip(dock: Dock = toolDockStore): void {
  if (usePractice.getState().on) {
    openPipDialog();
    return;
  }
  // Queued while a dialog is open: the panel opens as it closes.
  if (dock.request(PIP_TOOL, 'external') === 'ignored') {
    openPipDialog();
    return;
  }
  usePipUi.setState({ asked: Date.now() });
}

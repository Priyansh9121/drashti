import { usePractice } from '../practice/practice-store';
import { openPipDialog } from './pip-store';
import { openToolWindow } from './tool-windows';

/*
 * Where Picture in Picture opens (alpha.28 P8; the owner, 10 Dec 2026: "Opening Picture in picture opens a new tab is
 * what i wanted, in that a simpler window. not on right side, only on top, i click and a new window opens"): its own
 * window (pip/PipWindow.tsx), from the top bar's Picture in Picture ↗, Tools › Picture in Picture… and LIVE's Change….
 * Until alpha.28 they opened its panel beside LIVE (alpha.27, pipux10: PipPanel.tsx). Since alpha.31 Simple Mode has it
 * this way alone too: its section under LIVE is gone.
 * The practice show has no box: there they open the dialog, which only chooses and previews (rc4 review 9); the window
 * works the hall's screens, so it closes as practice begins (tool-windows.ts closeToolWindowsAsPracticeBegins).
 */

/** Open Picture in Picture's own window (practising, its dialog). `open`: how a tool window opens (tool-windows.ts). */
export function openPip(open: (kind: 'pip') => unknown = openToolWindow): void {
  if (usePractice.getState().on) {
    openPipDialog();
    return;
  }
  open('pip');
}

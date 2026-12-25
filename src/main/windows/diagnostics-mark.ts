import type { BrowserWindow } from 'electron';
import { log } from '../logs/log';
import { packaged, sw } from '../app/switches';

/*
 * ELEC-1 C (alpha.27, reports/n-a27-switches.md): a packaged Drashti started with DRASHTI_DIAGNOSTICS=1 has a
 * Diagnostics menu, Developer Tools in it. Its windows' titles say so, and the log, so a variable left set
 * (setx on Windows, launchctl on a Mac: every start from the icon then has it) never hides behind Windows'
 * hidden menu bar. Development and the tests are never marked.
 */

/** OWNER-CONFIRM (alpha.27): what a window's title gains while diagnostics is on; may be reworded later. */
export const DIAGNOSTICS_ON = 'Diagnostics on';
const SUFFIX = ` — ${DIAGNOSTICS_ON}`;

/** Whether this Drashti marks its windows: packaged, with diagnostics on. */
export function diagnosticsMarked(): boolean {
  return packaged() && sw('DRASHTI_DIAGNOSTICS') === '1';
}

/** A title with the mark (once), or as it is. */
export function markedTitle(title: string, marked: boolean): string {
  return marked && !title.endsWith(SUFFIX) ? `${title}${SUFFIX}` : title;
}

/** Keep a window's title marked, whatever its page sets it to (the operator window's and the node's). */
export function keepTitleMarked(
  win: Pick<BrowserWindow, 'getTitle' | 'setTitle' | 'on'>,
  marked: boolean,
  which: string,
): void {
  if (!marked) return;
  win.setTitle(markedTitle(win.getTitle(), true));
  win.on('page-title-updated', (event, title) => {
    event.preventDefault();
    win.setTitle(markedTitle(title, true));
  });
  log.warn(
    `Diagnostics on (DRASHTI_DIAGNOSTICS=1): the ${which} shows the Diagnostics menu; its title says so`,
  );
}

import { playingHolds } from '../../../../shared/library/save-waits';
import { getCurrentEngineState } from '../../engine/engine-store';
import { sinceShowChanged } from '../../engine/show-changed';
import { engineNow } from '../timer/clock';
import { lastSeconds, showStands } from '../timer-shows/ahead';
import { handsOff } from './hands-off';
import { hidden } from './when-still';

/*
 * When the unseen warm-up may draw a little more beside the show (alpha.33): nobody presses, moves or types in the
 * operator window, and nothing of the show moves, plays, has just changed or is about to go up. On an older iMac the
 * whole of it held the hall's first picture back for some five seconds, and made each press wait.
 */

/** How long nobody may have pressed before its first turn: the window has only just opened. */
export const FIRST_TURN_MS = 3000;
/**
 * How long nobody may have pressed before each turn after it. Somebody who switches Pro and Simple, or looks for a song,
 * presses every few seconds: a second after each press it drew between two of them, the next press waited for the
 * graphics chip, and the hall's frames came 100 to 160 ms apart.
 */
const HANDS_MS = 5000;
/** How soon a show that moves is looked at again. */
const LOOK_MS = 500;

/** Resolves at the next such moment on this page; `within`: where the show is drawn on it. */
export async function stillTurn(within: () => ParentNode | null, atStartMs = HANDS_MS): Promise<void> {
  for (;;) {
    await handsOff(atStartMs, HANDS_MS);
    const state = getCurrentEngineState();
    const now = engineNow();
    const page = within();
    if (
      page !== null &&
      !hidden() &&
      !state?.videoCue &&
      playingHolds(state, now) !== 'video' &&
      !lastSeconds(state?.timers ?? [], now) &&
      showStands(page, sinceShowChanged())
    )
      return;
    await new Promise((resolve) => {
      // eslint-disable-next-line no-restricted-syntax -- paces the unseen warm-up's drawing: no frame waits on it
      setTimeout(resolve, LOOK_MS);
    });
  }
}

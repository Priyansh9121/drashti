import { showAsked31 } from '../motion/show-asked31';
import { consolePointerMotion30 } from '../ui/use-console-motion30';

/**
 * Whether a switch chosen in the Appearance window may move now: for the mouse alone, with motion on, and never while
 * anything is live, on air or recorded. Plain keeps its own small movement as it was.
 */
export const switchMayMove = (): boolean => consolePointerMotion30() && !showAsked31();

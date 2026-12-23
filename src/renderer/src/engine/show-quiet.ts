import { sinceShowChanged } from './show-changed';

/** Nothing of the window's own starts to move for this long after the show changed (Session 40; the owner's calm). */
export const QUIET_MS = 800;

/** The show has not changed for that long: a movement may start now. What already moves plays out. */
export const showQuiet = (): boolean => sinceShowChanged() > QUIET_MS;

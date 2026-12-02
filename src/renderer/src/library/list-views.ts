import type { LibraryFilters } from './KirtanFilters';

/*
 * Which view a library list's rows are in, for its structural motion (ui/structure-motion.ts, useListMotion): rows
 * whose membership changes within one view slide and fade; a change of view starts a fresh snapshot, so nothing is
 * swept from one view's rows into another's.
 */

/** The presentation list's view: its tab and whether it is searching. */
export function presentationsView(tab: string, searching: boolean, _filters: LibraryFilters): string {
  return `${tab}:${String(searching)}`;
}

/** The media list's view. */
export function mediaView(_dropOnly: boolean): string {
  return 'media';
}

import type { LibraryFilters } from './KirtanFilters';

/*
 * Which view a library list's rows are in, for its structural motion (ui/structure-motion.ts, useListMotion): rows
 * whose membership changes within one view slide and fade; a change of view starts a fresh snapshot, so nothing is
 * swept from one view's rows into another's.
 */

/**
 * The presentation list's view: its tab, whether it is searching, and each kirtan filter. The rows a filter lets in or
 * out appear and go at once, as a tab's or a search's do, never as if added to or taken out of the library.
 */
export function presentationsView(tab: string, searching: boolean, filters: LibraryFilters): string {
  return JSON.stringify([tab, searching, filters.category, filters.kavi, filters.raag, filters.occasion]);
}

/**
 * The media list's view: all of Media, or only what came from the drop folder (From the drop folder). `dropped`: how
 * many items came from it.
 */
export function mediaView(dropOnly: boolean, _dropped: number): string {
  return dropOnly ? 'media:drop-folder' : 'media';
}

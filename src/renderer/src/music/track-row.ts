import { cx } from '../ui/cx';

/*
 * A track's row in an audio playlist (MusicPanel): its own look, with an edge for the track the find box is on and for
 * the tracks marked. Marked, it also names that state as every list's row does (ListRow.tsx's rowClass,
 * list-row-marked), so in Windows' contrast themes (forced colours) list-row-forced-colors.css frames it as it frames
 * the other lists' marked rows (F2); the find box's track keeps it, as the open playlist's rows do. The find box's
 * edge is important, as the open playlist's is (OpenPlaylist.tsx's `border-accent!`), so a marked track the find box
 * is on keeps that edge round its frame, as a marked row there does. Outside forced colours neither draws anything
 * new: the row looks as before. Pinned by track-row.test.ts.
 */
export function trackRowClass({ found, marked }: { found: boolean; marked: boolean }): string {
  return cx(
    // d-row (P0's, styles/layouts.css): a row the operator points at answers as every list's row does, in its Layout.
    'd-row flex items-center gap-1 rounded-md border px-1.5 py-1 transition-colors',
    found
      ? 'border-accent! bg-panel-2'
      : marked
        ? 'border-second/70 bg-panel-3'
        : // A click plays from it into the hall, so it answers the pointer (alpha.28 UI pass, ui29 audit TL5): its edge
          // lights to the control's, its ground is d-row's. The found and marked states keep their edges.
          'border-line bg-panel-2 hover:border-field',
    marked && 'list-row-marked',
  );
}

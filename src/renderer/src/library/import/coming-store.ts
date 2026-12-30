import { create } from 'zustand';
import type { ComingMedia, ComingNote } from '../../../../shared/library/import';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import { listedMedia, useMedia } from '../list/library-store';

/*
 * Files that have their row while Drashti still copies them (alpha.33): in Media at once, and what each says of itself.
 */

const useComing = create<{ notes: ReadonlyMap<string, string | null> }>(() => ({ notes: new Map() }));

/** What a row's file says while it is not copied yet: null with nothing in the way, undefined once it is in. */
export const useComingNote = (mediaId: string): string | null | undefined =>
  useComing((s) => s.notes.get(mediaId));
/** Whether its file is still being copied. */
export const isComing = (mediaId: string): boolean => useComing.getState().notes.has(mediaId);
export const useComingNotes = () => useComing((s) => s.notes);

function heard(notes: readonly ComingNote[]): void {
  const { notes: had } = useComing.getState();
  if (notes.length === had.size && notes.every((n) => had.has(n.id) && had.get(n.id) === n.note)) return;
  useComing.setState({ notes: new Map(notes.map((n) => [n.id, n.note])) });
}

const byName = new Intl.Collator('en', { sensitivity: 'accent' });

/**
 * The rows into Media's list where they will stand, before it is read again: only what is new. As Main's own word, so a
 * delete on its way there, or refused, leaves them in.
 */
function rowsIn(rows: readonly ComingMedia[]): void {
  if (!useMedia.getState().loaded) return;
  listedMedia.heard((media) => {
    const there = new Set(media.map((m) => m.id));
    const fresh = rows
      .filter((r) => !r.in && !there.has(r.id))
      .map((r): MediaSummary => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        missing: false,
        unplayable: r.unplayable,
        format: r.format,
        convertedTo: null,
      }));
    if (fresh.length === 0) return media;
    return [...media, ...fresh].sort((a, b) => byName.compare(a.name, b.name));
  });
}

/** An import's own word of the rows its files were given, until it is over (`off`). */
const givers = new Set<(rows: readonly ComingMedia[]) => void>();
export function onRowsGiven(paths: readonly string[], given: (rows: ComingMedia[]) => void): () => void {
  const mine = new Set(paths);
  const hear = (rows: readonly ComingMedia[]) => {
    const its = rows.filter((r) => mine.has(r.path));
    if (its.length > 0) given(its);
  };
  givers.add(hear);
  return () => void givers.delete(hear);
}

let watching = false;
export function watchComing(): void {
  if (watching) return;
  watching = true;
  const { library } = window.drashti;
  library.onComing(({ rows, notes }) => {
    heard(notes);
    rowsIn(rows);
    for (const hear of givers) hear(rows);
  });
  void library
    .comingNotes()
    .then(heard)
    .catch(() => undefined);
}

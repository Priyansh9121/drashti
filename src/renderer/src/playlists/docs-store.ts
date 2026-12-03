import { useEffect } from 'react';
import { create } from 'zustand';
import type { PresentationDoc } from '../../../shared/library';
import { isRepeatId } from '../../../shared/repeat';
import { isPassageId } from '../../../shared/shastra';
import { keepSame } from '../library/keep-same';
import { keepSlides } from '../library/keep-slides';

/*
 * The slides of the presentations the open playlist shows as rows (Session 55, Part 4): its presentations and passages,
 * and a Repeat Slides playlist's steps. Only lists that hold a doc read it, and it is let go once none holds it (F2,
 * alpha.27; the library's chosen presentation is not here: LibraryRows reads its own, library-store). Each is read once,
 * by its id, and read again when the library changes (an import, a save in Edit slides, a passage's text loaded again,
 * a playlist changed for a Repeat Slides playlist's steps). Null: it could not be read (the rows say so, with Try
 * again).
 */

interface DocsView {
  docs: Record<string, PresentationDoc | null>;
}

export const useDocs = create<DocsView>(() => ({ docs: {} }));

/** Ids asked for and not answered yet: never asked twice at once. */
const asking = new Set<string>();
let watching = false;

async function read(id: string): Promise<void> {
  if (asking.has(id)) return;
  asking.add(id);
  let doc: PresentationDoc | null;
  try {
    doc = await window.drashti.library.getPresentation(id);
  } catch {
    doc = null;
  } finally {
    asking.delete(id);
  }
  // Read again as it was (another presentation changed: every 2 s during an import), it stays the very same, and each
  // unchanged slide of a changed one too, moved on by a slide put in or taken out or not (keep-slides.ts), so its rows
  // draw again only where it changed (responsiveness, item 7; alpha.27 F3).
  const { docs } = useDocs.getState();
  const had = docs[id];
  const kept = had && doc ? keepSlides(had, keepSame(had, doc)) : doc;
  if (Object.hasOwn(docs, id) && kept === had) return;
  useDocs.setState((s) => ({ docs: { ...s.docs, [id]: kept } }));
}

/** Read again what the library changed: every presentation, a passage's text, or a Repeat Slides playlist's steps. */
function forget(which: (id: string) => boolean): void {
  const known = Object.keys(useDocs.getState().docs).filter(which);
  for (const id of known) void read(id);
}

function watch(): void {
  if (watching) return;
  watching = true;
  window.drashti.library.onChanged((what, ids) => {
    if (what === 'presentations') {
      // Only what this change may have changed (F1, alpha.27): those it names, or every one when it names none (media,
      // a book, an import's end after media others show changed: F6). Repeat Slides steps are other presentations'
      // slides; one that could not be read is tried again.
      const { docs } = useDocs.getState();
      forget(
        (id) =>
          !isPassageId(id) && (ids === undefined || ids.includes(id) || isRepeatId(id) || docs[id] === null),
      );
    } else if (what === 'shastra') forget(isPassageId);
  });
  // A Repeat Slides playlist's steps are its items: read again when the playlists change.
  window.drashti.playlists.onChanged(() => {
    forget(isRepeatId);
  });
}

/**
 * How many of the lists shown hold each doc (F2, alpha.27): the open playlist's rows hold theirs while it is open. One
 * no list holds is let go, so the store keeps what is shown, never every presentation of every playlist opened since
 * Drashti started (each read again at every change that names none).
 */
const held = new Map<string, number>();
let sweeping = false;

/** Let go of each doc no list holds, once the lists that changed in this turn have said what they hold now. */
function sweep(): void {
  sweeping = false;
  const { docs } = useDocs.getState();
  if (Object.keys(docs).every((id) => held.has(id))) return;
  useDocs.setState({ docs: Object.fromEntries(Object.entries(docs).filter(([id]) => held.has(id))) });
}

/**
 * Read these presentations' slides (each once, until the library changes) and hold them. The function it gives back
 * lets them go (once): those no other list holds then leave the store.
 */
export function wantDocs(ids: readonly string[]): () => void {
  watch();
  const these = [...new Set(ids)];
  for (const id of these) held.set(id, (held.get(id) ?? 0) + 1);
  const { docs } = useDocs.getState();
  for (const id of these) if (!(id in docs)) void read(id);
  let holding = true;
  return () => {
    if (!holding) return;
    holding = false;
    for (const id of these) {
      const n = (held.get(id) ?? 0) - 1;
      if (n > 0) held.set(id, n);
      else held.delete(id);
    }
    // After this turn: rows that ask for a new set let go of the old one first (React's cleanup, then its effect).
    if (!sweeping) {
      sweeping = true;
      queueMicrotask(sweep);
    }
  };
}

/** Read one again (Try again). */
export function readDocAgain(id: string): Promise<void> {
  return read(id);
}

/**
 * The slides of these presentations, asked for as the list shows them (joined into one key, so it asks once), and let
 * go when it shows others or none (F2).
 */
export function useWantDocs(ids: readonly string[]): void {
  const key = [...new Set(ids)].sort().join(' ');
  useEffect(() => (key === '' ? undefined : wantDocs(key.split(' '))), [key]);
}

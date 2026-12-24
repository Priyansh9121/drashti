import { useEffect } from 'react';
import { create } from 'zustand';
import type { PresentationDoc } from '../../../shared/library';
import { isRepeatId } from '../../../shared/repeat';
import { isPassageId } from '../../../shared/shastra';
import { keepSame } from '../library/keep-same';
import { keepSlides } from '../library/keep-slides';
import { A_TURN, nextTurn } from '../ui/rows-drawn';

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
  /** Of them, those whose slides' rows are still to be drawn: known at once, for the numbers, and drawn in turns. */
  coming: ReadonlySet<string>;
}

export const useDocs = create<DocsView>(() => ({ docs: {}, coming: new Set() }));

/** Ids asked for and not answered yet: never asked twice at once. */
const asking = new Set<string>();
let watching = false;

/**
 * Read, and not shown yet. Each answer comes in a turn of its own, and shown so, a sabha of sixty presentations had its
 * whole list drawn again sixty times as it opened (alpha.31: seconds on an older Mac). They wait for one another: until
 * about a screenful of slides has come and as many as are shown already, or the last of those asked for, and never
 * longer than SHOWN_WITHIN_MS. A screenful alone drew a list of three hundred fifty times as a hundred were put back.
 */
const arrived = new Map<string, PresentationDoc | null>();
const SLIDES_AT_ONCE = 40;
const SHOWN_WITHIN_MS = 100;
let within: ReturnType<typeof setTimeout> | undefined;
/** They are shown in the next turn. */
let next = false;

const slidesIn = (docs: Iterable<PresentationDoc | null>): number => {
  let slides = 0;
  for (const doc of docs) for (const group of doc?.groups ?? []) slides += group.slides.length;
  return slides;
};

/** Draws the first of these, until about so many of their slides are; those left still wait. */
function draw(waiting: Iterable<string>, docs: DocsView['docs'], slides: number): ReadonlySet<string> {
  const left = new Set(waiting);
  for (const id of left) {
    if (slides <= 0) break;
    left.delete(id);
    slides -= slidesIn([docs[id] ?? null]);
  }
  return left;
}

let turn: ReturnType<typeof setTimeout> | undefined;
/**
 * The rest a few a turn, as a long list's rows are (ui/rows-drawn.ts): the 2,000 slides of a hundred rows put back,
 * drawn in one change, held the window for 2.8 s, a press of Next with it (alpha.31). `size` slides, the turn before
 * having begun at `from`.
 */
function drawInTurns(size = A_TURN, from = 0): void {
  turn ??= setTimeout(() => {
    turn = undefined;
    const { docs, coming } = useDocs.getState();
    if (coming.size === 0) return;
    const now = performance.now();
    const slides = from > 0 ? nextTurn(size, now - from) : size;
    useDocs.setState({ coming: draw(coming, docs, slides) });
    drawInTurns(slides, now);
  });
}

/**
 * Show what has arrived, in one change: a screenful of its slides, and the rest in turns. More than that come into a
 * list shown already wait for their turns, each of them: the change draws every number below them.
 */
function show(): void {
  clearTimeout(within);
  within = undefined;
  next = false;
  const { docs, coming } = useDocs.getState();
  const now = { ...docs };
  const first: string[] = [];
  let changed = false;
  for (const [id, doc] of arrived) {
    // Read again as it was (another presentation changed: every 2 s during an import), it stays the very same, and each
    // unchanged slide of a changed one too, moved on by a slide put in or taken out or not (keep-slides.ts), so its rows
    // draw again only where it changed (responsiveness, item 7; alpha.27 F3).
    const had = docs[id];
    const kept = had && doc ? keepSlides(had, keepSame(had, doc)) : doc;
    if (Object.hasOwn(docs, id) && kept === had) continue;
    if (!Object.hasOwn(docs, id)) first.push(id);
    now[id] = kept;
    changed = true;
  }
  arrived.clear();
  if (!changed) return;
  const later =
    coming.size > 0 ||
    (Object.keys(docs).length > 0 && slidesIn(first.map((id) => now[id] ?? null)) > SLIDES_AT_ONCE);
  useDocs.setState({
    docs: now,
    coming: later ? new Set([...coming, ...first]) : draw(first, now, SLIDES_AT_ONCE),
  });
  drawInTurns();
}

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
  arrived.set(id, doc);
  const enough = Math.max(SLIDES_AT_ONCE, slidesIn(Object.values(useDocs.getState().docs)));
  if (next) return;
  // In a turn of its own, behind what this window has been told since: a press waits until the one before it is seen
  // here (operator/actions.ts), and that news stood behind these answers.
  next = asking.size === 0 || slidesIn(arrived.values()) >= enough;
  if (next) {
    clearTimeout(within);
    within = setTimeout(show);
  } else within ??= setTimeout(show, SHOWN_WITHIN_MS);
}

/** Read again what the library changed: every presentation, a passage's text, or a Repeat Slides playlist's steps. */
function forget(which: (id: string) => boolean): void {
  // One read just before this change is known too, or it would stay as it was read.
  show();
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
  const { docs, coming } = useDocs.getState();
  if (Object.keys(docs).every((id) => held.has(id))) return;
  useDocs.setState({
    docs: Object.fromEntries(Object.entries(docs).filter(([id]) => held.has(id))),
    coming: new Set([...coming].filter((id) => held.has(id))),
  });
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
  for (const id of these) if (!(id in docs) && !arrived.has(id)) void read(id);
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
export async function readDocAgain(id: string): Promise<void> {
  await read(id);
  show();
}

/**
 * The slides of these presentations, asked for as the list shows them (joined into one key, so it asks once), and let
 * go when it shows others or none (F2). In the list's order: its rows come from the top down, each numbered once.
 */
export function useWantDocs(ids: readonly string[]): void {
  const key = [...new Set(ids)].join(' ');
  useEffect(() => (key === '' ? undefined : wantDocs(key.split(' '))), [key]);
}

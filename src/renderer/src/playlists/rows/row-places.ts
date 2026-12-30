import { type RefObject, useLayoutEffect, useRef } from 'react';

/*
 * Where each row of the open playlist stands: its place and its number for jumping to it. A row taken out, put in or
 * moved gives every row after it another, and nothing else of it changes. Drawn by React, all of a playlist of 2,000
 * were drawn again for it, 25 elements each, and laid out again (alpha.33). So the list writes them itself: those in
 * sight before the picture, the others a few hundred a turn, so a press made meanwhile is answered between two.
 */

export interface RowPlace {
  id: string;
  index: number;
  /** Null where the row never goes up, and for a presentation's name. */
  number: number | null;
  /** How many numbered rows stand before a presentation's own: its slides' count on from there. */
  before?: number;
}

/** What each open deck's slides count on from, as last written, and who shows it (SlideRow.tsx, DeckNumbers). */
const befores = new Map<string, number>();
const shownBy = new Map<string, Set<() => void>>();
export const beforeOf = (id: string): number | undefined => befores.get(id);
export function followBefore(id: string, changed: () => void): () => void {
  const all = shownBy.get(id) ?? new Set();
  shownBy.set(id, all.add(changed));
  return () => {
    all.delete(changed);
    if (all.size > 0) return;
    shownBy.delete(id);
    befores.delete(id);
  };
}
function writeBefore(id: string, before: number): void {
  const all = shownBy.get(id);
  if (!all || befores.get(id) === before) return;
  befores.set(id, before);
  for (const changed of all) changed();
}

/** So many rows a turn: a few milliseconds on an older Mac. */
const A_TURN = 250;
/** Beyond what is in sight on either side, for the first movement of a scroll. */
const AROUND = 10;

function put(row: Element, { id, index, number, before }: RowPlace): void {
  const at = String(index);
  if (row.getAttribute('data-item-index') !== at) row.setAttribute('data-item-index', at);
  if (before !== undefined) writeBefore(id, before);
  if (number === null) return;
  const button = row.querySelector('[data-testid="playlist-item"]');
  const says = String(number);
  if (!button || button.getAttribute('data-row-number') === says) return;
  button.setAttribute('data-row-number', says);
  const text = button.querySelector('[data-testid="row-number"]')?.firstChild;
  if (text) text.nodeValue = says;
}

/** The first of `rows`, which stand one under another, whose foot is below `y`. */
function firstBelow(rows: readonly Element[], y: number): number {
  let [low, high] = [0, rows.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((rows[middle]?.getBoundingClientRect().bottom ?? 0) > y) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** Writes each row's place and number: those in sight now, the others in turns. Returns what stops the turns to come. */
export function writePlaces(list: HTMLElement, places: readonly RowPlace[]): () => void {
  const by = new Map(places.map((place) => [place.id, place]));
  const rows = [...list.children].filter((row) => by.has(row.getAttribute('data-item-row') ?? ''));
  const write = (from: number, to: number) => {
    for (const row of rows.slice(from, to)) {
      const place = by.get(row.getAttribute('data-item-row') ?? '');
      if (place) put(row, place);
    }
  };
  if (rows.length <= A_TURN) {
    write(0, rows.length);
    return () => undefined;
  }
  const { top, bottom } = list.getBoundingClientRect();
  const from = Math.max(0, firstBelow(rows, top) - AROUND);
  write(from, firstBelow(rows, bottom) + 1 + AROUND);
  let turn = 0;
  let timer = setTimeout(function next() {
    write(turn, turn + A_TURN);
    turn += A_TURN;
    if (turn < rows.length) timer = setTimeout(next);
  });
  return () => {
    clearTimeout(timer);
  };
}

/** Follows `places` (the same array while nothing of them changed) in the list, whose rows are drawn up to `drawn`. */
export function useRowPlaces(
  list: RefObject<HTMLElement | null>,
  places: readonly RowPlace[],
  drawn: unknown,
): void {
  const stop = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (list.current) stop.current = writePlaces(list.current, places);
    return () => {
      stop.current?.();
    };
  }, [list, places, drawn]);
}

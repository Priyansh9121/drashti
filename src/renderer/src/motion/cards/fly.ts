import { create } from 'zustand';
import type { NewItem } from '../../../../shared/playlists/playlists';
import { consolePress31 } from '../../ui/buttons/use-console-motion';
import { CONSOLE_LINEAR30 } from '../console/console-motion';
import { trackConsoleAnimation30 } from '../console/console-transition';
import { followShow31 } from '../showpieces/show-asked';
import { showpiece31 } from '../showpieces/showpiece';

/*
 * What is added to a playlist flies there (alpha.31; the owner's pictures: "moving in arcs", an item added to its list,
 * and his 23 Dec "this seems that not much has been used"). Once the add has succeeded, a small picture of it rises from
 * the place that was pressed, goes in an arc to its playlist's row and grows small on the way; the row's own picture
 * gives a soft bounce and its count pops as it lands (ui/numbers/RollNumber.tsx). Several go as a fan, one after another.
 *
 * Where the list is under the library's sheet it lands on the new row's picture in the open playlist instead, and where
 * the row is out of sight it goes out at the list's edge. The add never waits for any of it. Places are read once, as it
 * leaves; the way there is one animation of transform and opacity a picture (playlists/rows/Flying31.tsx draws them).
 */

export const FLY31 = {
  /** One picture's whole time, and how long after another the next one leaves. */
  ms: 820,
  apart: 80,
  most: 5,
  bounce: 480,
  /** A row's picture (OpenPlaylist's ItemPicture) is this wide, and is this much larger in the air. */
  width: 80,
  large: 1.7,
  /** A press older than this (an import's) is no longer where the operator's hand is: only its button counts. */
  fresh: 1500,
} as const;
const OPENS = 0.2;
const LEAVES = 0.24;
const STEPS = 30;

interface Place31 {
  x: number;
  y: number;
}
/** Where an add was asked for: the place pressed, and the button there (a menu's own, for a menu's row). */
export interface TakeOff31 extends Place31 {
  on: Element | null;
  at: number;
}
interface Landing31 {
  to: Place31;
  /** Its size as it lands, as a share of a row's picture. */
  small: number;
  /** Into a row of the list, onto the new row's own picture, or out at the edge of what cannot be seen. */
  ends: 'row' | 'picture' | 'edge';
  row: HTMLElement | null;
}
export interface Flight31 extends Landing31 {
  key: number;
  what: NewItem;
  from: Place31;
  /** Its place in the fan. */
  nth: number;
  of: number;
}

/** What is in the air now. */
export const useFlights31 = create<{ flights: readonly Flight31[] }>(() => ({ flights: [] }));

const clamp = (n: number, low = 0, high = 1): number => Math.max(low, Math.min(high, n));
const smooth = (n: number): number => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};
const between = (a: number, b: number, t: number): number => a + (b - a) * t;
const tidy = (n: number): string => String(Math.round(n * 1000) / 1000 + 0);

/** The whole way of one picture: it opens out of the press, waits a moment in its fan, then follows its curve down. */
export function flightFrames31(
  flight: Pick<Flight31, 'from' | 'to' | 'small' | 'ends' | 'nth' | 'of'>,
): Keyframe[] {
  const { from, to, small, ends, nth, of } = flight;
  const place = nth - (of - 1) / 2;
  const start = { x: from.x + place * 30, y: from.y - 46 + Math.abs(place) * 7 };
  const across = to.x - start.x;
  const far = Math.hypot(across, to.y - start.y);
  // Over the higher of the two, and to the side where one is straight above the other.
  const bend = {
    x: (start.x + to.x) / 2 + (Math.abs(across) < 160 ? 110 : 0),
    y: Math.max(40, Math.min(start.y, to.y) - clamp(far * 0.34, 40, 210)),
  };
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    const open = smooth(t / OPENS);
    const way = smooth((t - LEAVES) / (1 - LEAVES));
    const curve = (a: number, b: number, c: number): number =>
      between(between(a, b, way), between(b, c, way), way);
    const x = way > 0 ? curve(start.x, bend.x, to.x) : between(from.x, start.x, open);
    const y = way > 0 ? curve(start.y, bend.y, to.y) : between(from.y, start.y, open);
    const turn = place * 9 * open * (1 - way) + Math.sign(across) * 12 * Math.sin(Math.PI * way);
    const size = way > 0 ? between(FLY31.large, small, way ** 1.3) : between(0.3, FLY31.large, open);
    const out = ends === 'edge' ? (way - 0.6) / 0.4 : (way - 0.985) / 0.015;
    return {
      offset: t,
      transform: `translate(${tidy(x)}px, ${tidy(y)}px) rotate(${tidy(turn)}deg) scale(${tidy(size)})`,
      opacity: Math.min(clamp(t / 0.08), 1 - smooth(out)),
    };
  });
}

/**
 * Asked as something is pressed that adds to a playlist: where that was, for what is added to leave from. Null where
 * nothing may fly (the keyboard, something live, Moving on Calm or Off, no window), and never asked by a drop: what is
 * dropped has already been carried there by hand.
 */
export function takeOff31(): TakeOff31 | null {
  if (typeof document === 'undefined' || !showpiece31()) return null;
  const press = consolePress31();
  if (!press) return null;
  const on = press.on.closest('[role="menu"]')
    ? document.querySelector('[aria-haspopup="menu"][aria-expanded="true"]')
    : press.on.closest('button');
  return { x: press.x, y: press.y, on, at: performance.now() };
}

const middleOf = (box: DOMRect): Place31 => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
const seenBox = (el: Element | null | undefined): DOMRect | null => {
  const box = el?.getBoundingClientRect();
  return box && box.width > 0 && box.height > 0 ? box : null;
};

/** Where it leaves from now: the press itself, or for an import, which takes its time, the button that asked for it. */
function leavesFrom(from: TakeOff31): Place31 | null {
  if (performance.now() - from.at < FLY31.fresh) return from;
  const box = from.on?.isConnected ? seenBox(from.on) : null;
  return box && middleOf(box);
}

/** The row in the list: the playlist's own, or that of the folder it is folded in; null where the list is covered. */
function inList(path: readonly string[]): Landing31 | null {
  const list = document.querySelector('[data-testid="playlist-tree"]');
  const room = list?.closest('[inert]') ? null : seenBox(list);
  if (room)
    for (const id of path) {
      const row = list?.querySelector<HTMLElement>(
        `[data-testid="playlist-node"][data-node-id="${CSS.escape(id)}"]`,
      );
      const box = seenBox(row);
      if (!row || !box) continue;
      const at = middleOf(seenBox(row.querySelector('[data-row-icon31]')) ?? box);
      const seen = box.top >= room.top - 1 && box.bottom <= room.bottom + 1;
      return seen
        ? { to: at, small: 0.28, ends: 'row', row }
        : { to: { x: at.x, y: clamp(at.y, room.top, room.bottom) }, small: 0.4, ends: 'edge', row: null };
    }
  // Not in the list as it is shown (the templates, a name being typed): its heading.
  const heading = document.querySelector('[data-left-column] :is(h2, [role="tablist"])');
  const box = heading?.closest('[inert]') ? null : seenBox(heading);
  return box && { to: { x: box.left + 40, y: middleOf(box).y }, small: 0.4, ends: 'edge', row: null };
}

/** The new row's own picture in the open playlist, or the edge it is past. */
function inPlaylist(id: string): Landing31 | null {
  const row = document.querySelector(`[data-item-row="${CSS.escape(id)}"]`);
  const list = document.querySelector('[data-testid="playlist-items"]');
  const room = seenBox(list);
  if (!room) return null;
  const box = seenBox(row?.querySelector('[data-item-preview]'));
  if (box && box.top >= room.top - 1 && box.bottom <= room.bottom + 1)
    return { to: middleOf(box), small: box.width / FLY31.width, ends: 'picture', row: null };
  const at = box ? middleOf(box) : { x: room.left + 80, y: room.bottom };
  return { to: { x: at.x, y: clamp(at.y, room.top, room.bottom) }, small: 0.4, ends: 'edge', row: null };
}

let last = 0;
let sentAt = -1;
/** Whether something was sent flying since then (also what leaves with the next frame, or has landed already). */
export const flownSince31 = (at: number): boolean => sentAt >= at;
let stopWatching: (() => void) | null = null;

function launch(from: Place31, going: readonly { what: NewItem; landing: Landing31 }[]): void {
  if (going.length > 0) sentAt = performance.now();
  const { flights } = useFlights31.getState();
  const shown = going.slice(0, FLY31.most - flights.length);
  if (shown.length === 0) return;
  const made = shown.map(({ what, landing }, nth): Flight31 => ({
    ...landing,
    key: ++last,
    what,
    from: { x: from.x, y: from.y },
    nth,
    of: shown.length,
  }));
  // The count's old figure stays until the first one lands (ui/numbers/RollNumber.tsx reads it as the count changes).
  const lands = String(Math.round(performance.now() + FLY31.ms * 0.94));
  for (const { row } of made) row?.setAttribute('data-lands31', lands);
  useFlights31.setState({ flights: [...flights, ...made] });
  // The show moved on: the operator's eye belongs to it.
  stopWatching ??= followShow31(() => {
    if (!showpiece31()) for (const { key } of useFlights31.getState().flights) landed31(key, false);
  });
  // Gone whatever happens to its animation.
  setTimeout(
    () => {
      for (const { key } of made) landed31(key, false);
    },
    FLY31.ms + FLY31.apart * made.length + 600,
  );
}

const pictured = (items: readonly NewItem[]) =>
  items.flatMap((what, i) => (what.kind === 'header' ? [] : [{ what, i }]));

/**
 * The add has succeeded: into its playlist's row in the list, before the list is read again. `path` is the playlist, then
 * the folders it is in. False where the list cannot be seen: flyToRows31 then, once the new rows are there.
 */
export function flyToPlaylist31(
  from: TakeOff31 | null,
  path: readonly string[],
  items: readonly NewItem[],
): boolean {
  if (!from || typeof document === 'undefined' || !showpiece31()) return true;
  const start = leavesFrom(from);
  const landing = start && inList(path);
  if (!start || !landing) return !start;
  launch(
    start,
    pictured(items).map(({ what }) => ({ what, landing })),
  );
  return true;
}

/** Onto the new rows of the open playlist, each its own, as soon as they are drawn. */
export function flyToRows31(from: TakeOff31 | null, items: readonly NewItem[], ids: readonly string[]): void {
  if (!from || typeof document === 'undefined' || !showpiece31()) return;
  const start = leavesFrom(from);
  if (!start) return;
  if (pictured(items).length > 0) sentAt = performance.now();
  requestAnimationFrame(() => {
    if (!showpiece31()) return;
    launch(
      start,
      pictured(items).flatMap(({ what, i }) => {
        const landing = inPlaylist(ids[i] ?? '');
        return landing ? [{ what, landing }] : [];
      }),
    );
  });
}

/** One is down, or was called back: its picture goes, its row answers, and the count under it is as it is. */
export function landed31(key: number, arrived: boolean): void {
  const { flights } = useFlights31.getState();
  const flight = flights.find((f) => f.key === key);
  if (!flight) return;
  const left = flights.filter((f) => f !== flight);
  useFlights31.setState({ flights: left });
  if (left.length === 0) {
    stopWatching?.();
    stopWatching = null;
  }
  const { row, of } = flight;
  if (!row) return;
  if (arrived) bounce31(row, of > 1 ? 1.25 : 1.5);
  if (left.some((f) => f.row === row)) return;
  row.removeAttribute('data-lands31');
  if (!arrived)
    for (const figures of row.querySelectorAll('[data-roll-figures31]'))
      for (const move of figures.getAnimations({ subtree: true })) move.cancel();
}

/** The row's icon alone, added to any bounce still going: the row, its words and what is pressed stay where they are. */
function bounce31(row: HTMLElement, peak: number): void {
  const icon = row.querySelector('[data-row-icon31]');
  if (!icon || !showpiece31()) return;
  const at = (offset: number, scale: number, turn = 0): Keyframe => ({
    offset,
    transform: `scale(${String(scale)}) rotate(${String(turn)}deg)`,
  });
  trackConsoleAnimation30(
    icon.animate(
      [at(0, 1), at(0.26, peak, -7), at(0.55, 1 - (peak - 1) / 4, 3), at(0.8, 1 + (peak - 1) / 8), at(1, 1)],
      { duration: FLY31.bounce, easing: CONSOLE_LINEAR30, composite: 'add' },
    ),
  );
}

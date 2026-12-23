import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useEngine } from '../engine/engine-store';
import { MORPH31 } from './answers31';
import { trackConsoleAnimation30 } from './console-transition30';
import { flourish31 } from './showpiece31';
import './cascade31.css';

/*
 * A list that opens comes in row by row (alpha.31, the owner: "this seems that not much has been used"): the first six
 * rows in sight rise 14 px into place, 40 ms apart, whole, their words and pictures and not an empty box behind them.
 *
 * Paint alone, and used from its first frame: what takes the press never moves, on a playlist's rows least of all, which
 * put slides up. A flourish (motion/showpiece31.ts), so for the mouse and only while nothing is live; and once for a
 * list opened, never for a letter typed in its search or a row that comes later.
 */
export const CASCADE31 = {
  rows: 6,
  step: 40,
  rise: 14,
  ms: 280,
  /** How long a list that opens empty is waited for, while its rows are read. */
  wait: 2000,
} as const;

const SHOW = '[data-show-control]';
const PRESSED = `button, a[href], input, select, textarea, summary, [role="button"], [role="switch"], [tabindex], [draggable="true"], ${SHOW}`;
/** A playlist's own rows: a presentation's name, and each of its slides. */
export const MIDDLE31 = '[data-testid="playlist-item"], [data-testid="slide-thumb"]';
const SOON = 'data-cascade-soon31';

/** What is drawn in a row, in as few parts as hold nothing that takes a press: those may move, the rest stays. */
export function paintParts31(row: Element): Element[] {
  if (!row.matches(PRESSED) && !row.querySelector(PRESSED)) return [row];
  return [...row.children].flatMap(paintParts31);
}
/** When each row starts: six one after another, the rest in sight with the sixth. */
export const cascadeDelay31 = (row: number): number => Math.min(row, CASCADE31.rows - 1) * CASCADE31.step;

const playing = new Set<Animation>();
let stopWatching: (() => void) | null = null;
function run(node: Element, from: Keyframe, delay: number): void {
  // To however it is drawn at rest: a row may be dim, or a part of it set aside by its own style.
  const animation = trackConsoleAnimation30(
    node.animate([{ ...from, offset: 0 }], {
      duration: CASCADE31.ms,
      delay,
      easing: MORPH31,
      fill: 'backwards',
    }),
  );
  // Drawn off its place, a part never takes the press of the row it is drawn over.
  if (from['translate'] !== undefined) node.setAttribute('data-cascade31', '');
  playing.add(animation);
  const over = () => {
    node.removeAttribute('data-cascade31');
    playing.delete(animation);
    if (playing.size > 0) return;
    stopWatching?.();
    stopWatching = null;
  };
  animation.addEventListener('finish', over, { once: true });
  animation.addEventListener('cancel', over, { once: true });
}

/** Rows in their order, each with whether it may be drawn lower than it is; `rise` below nothing falls into place. */
export function cascadeRows31(
  rows: readonly { row: Element; stays?: boolean }[],
  rise: number = CASCADE31.rise,
): boolean {
  if (rows.length === 0 || !flourish31()) return false;
  const plan = rows.map(({ row, stays = false }, i) => ({
    row,
    shows: row.matches(SHOW) || row.querySelector(SHOW) !== null,
    // Every place and style is read before the first of them moves.
    parts: paintParts31(row).map((part) => ({
      part,
      stays: stays || i >= CASCADE31.rows || getComputedStyle(part).translate !== 'none',
    })),
  }));
  plan.forEach(({ row, shows, parts }, i) => {
    const delay = cascadeDelay31(i);
    // A row of the show keeps its own ground and edge as they are: only what is drawn on it comes in.
    const from = new Map<Element, Keyframe>(shows ? [] : [[row, { opacity: 0 }]]);
    for (const { part, stays } of parts)
      if (shows || !stays)
        from.set(part, {
          ...((shows || part === row) && { opacity: 0 }),
          ...(!stays && { translate: `0 ${String(rise)}px` }),
        });
    for (const [node, frame] of from) run(node, frame, delay);
  });
  // Something went up meanwhile (a clicker, a phone): every row is where it belongs at once.
  stopWatching ??= useEngine.subscribe(() => {
    if (!flourish31()) for (const animation of [...playing]) animation.cancel();
  });
  return true;
}

/** The rows of a list in sight, from its first. */
export function seenRows31(list: HTMLElement): { row: Element; stays: boolean }[] {
  const middle = list.querySelectorAll(MIDDLE31);
  const all =
    middle.length > 0 ? middle : list.querySelectorAll('li:not([aria-hidden="true"], [role="none"], li li)');
  if (all.length === 0) return [];
  let scroller: HTMLElement | null = all[0]?.parentElement ?? null;
  while (scroller && !/auto|scroll/u.test(getComputedStyle(scroller).overflowY))
    scroller = scroller.parentElement;
  const pane = (scroller ?? list).getBoundingClientRect();
  const bottom = Math.min(pane.bottom, innerHeight);
  // Where everything fits, a row drawn lower than its list would give the list a scrollbar for a moment.
  const fits = scroller !== null && scroller.scrollHeight <= scroller.clientHeight;
  const seen: { row: Element; stays: boolean }[] = [];
  for (const row of all) {
    const box = row.getBoundingClientRect();
    if (box.height === 0 || box.bottom <= pane.top) continue;
    if (box.top >= bottom) break;
    seen.push({ row, stays: fits && box.bottom + CASCADE31.rise > pane.bottom });
  }
  return seen;
}

/** A list has opened: its rows come in, now or as soon as they are read. Returns what gives up waiting for them. */
export function openList31(list: HTMLElement): () => void {
  if (!flourish31() || cascadeRows31(seenRows31(list))) return () => undefined;
  const doc = list.ownerDocument;
  const observer = new MutationObserver(() => {
    if (cascadeRows31(seenRows31(list)) || !flourish31()) stop();
  });
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    list.removeAttribute(SOON);
    doc.removeEventListener('pointerdown', stop, true);
    doc.removeEventListener('keydown', stop, true);
  };
  const timer = setTimeout(stop, CASCADE31.wait);
  list.setAttribute(SOON, '');
  observer.observe(list, { childList: true, subtree: true });
  doc.addEventListener('pointerdown', stop, true);
  doc.addEventListener('keydown', stop, true);
  return stop;
}
/** Its rows come in whole once they are here: nothing smaller is played on them (motion/operator-bindings.ts). */
export const comingIn31 = (row: Element): boolean => row.closest(`[${SOON}]`) !== null;

/** Opens `list` once for each `key`; nothing for none, as while it is searched. */
export function useCascade31(list: RefObject<HTMLElement | null>, key: string | null): void {
  const last = useRef<string | null>(null);
  const waiting = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (key === null || key === last.current) return;
    last.current = key;
    waiting.current?.();
    waiting.current = list.current ? openList31(list.current) : null;
  }, [list, key]);
  useLayoutEffect(() => () => waiting.current?.(), []);
}

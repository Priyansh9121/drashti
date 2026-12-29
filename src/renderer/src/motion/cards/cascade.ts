import { useLayoutEffect, useRef, type RefObject } from 'react';
import { MORPH31 } from '../answers/answers';
import { trackConsoleAnimation30 } from '../console/console-transition';
import { followShow31 } from '../showpieces/show-asked';
import { paced31, plain31 } from '../showpieces/brisk';
import { flourish31 } from '../showpieces/showpiece';
import './cascade.css';

/*
 * A list that opens comes in row by row (alpha.31, the owner: "this seems that not much has been used"): the first six
 * rows in sight rise 14 px into place, 40 ms apart, whole, their words and pictures and not an empty box behind them.
 *
 * Paint alone, and used from its first frame: what takes the press never moves, on a playlist's rows least of all, which
 * put slides up. A flourish (motion/showpieces/showpiece.ts), so for the mouse and only while nothing is live; and once for a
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
const SOON = 'data-cascade-soon';

/** What is drawn in a row, in as few parts as hold nothing that takes a press: those may move, the rest stays. */
export function paintParts31(row: Element): Element[] {
  if (!row.matches(PRESSED) && !row.querySelector(PRESSED)) return [row];
  return [...row.children].flatMap(paintParts31);
}
/** When each row starts: six one after another, the rest in sight with the sixth. */
export const cascadeDelay31 = (row: number): number => Math.min(row, CASCADE31.rows - 1) * CASCADE31.step;

const playing = new Set<Animation>();
let stopWatching: (() => void) | null = null;
/** Plays a part in, from `from` to its place. The caller has asked whether it may (motion/showpieces/showpiece.ts). */
export function comeIn31(
  node: Element,
  from: Keyframe,
  delay: number,
  ms: number = paced31(CASCADE31.ms),
  easing: string = MORPH31,
): void {
  // To however it is drawn at rest: a row may be dim, or a part of it set aside by its own style.
  const animation = trackConsoleAnimation30(
    node.animate([{ ...from, offset: 0 }], {
      duration: ms,
      delay,
      easing,
      fill: 'backwards',
    }),
  );
  // Drawn off its place, a part never takes the press of the row it is drawn over.
  if (from['translate'] !== undefined) node.setAttribute('data-cascade', '');
  playing.add(animation);
  const over = () => {
    node.removeAttribute('data-cascade');
    playing.delete(animation);
    if (playing.size > 0) return;
    stopWatching?.();
    stopWatching = null;
  };
  animation.addEventListener('finish', over, { once: true });
  animation.addEventListener('cancel', over, { once: true });
  // Something went up meanwhile (a clicker, a phone): every part is where it belongs at once.
  stopWatching ??= followShow31(() => {
    if (!flourish31()) for (const each of [...playing]) each.cancel();
  });
}

/** What is on its way in stands where it is drawn, or goes on from there; what was ended is left alone. */
export function holdParts31(held: boolean): void {
  const [now, does] = held ? (['running', 'pause'] as const) : (['paused', 'play'] as const);
  for (const each of playing) if (each.playState === now) each[does]();
}

/**
 * A part that slides to its place whole: at its full strength in half the time, so that the way it comes is seen and not
 * only that it is there.
 */
export function slideIn31(
  node: Element,
  transform: string,
  delay: number,
  ms: number,
  easing?: string,
): void {
  comeIn31(node, { opacity: 0 }, delay, ms / 2);
  comeIn31(node, { transform }, delay, ms, easing);
}

/**
 * Rows in their order, each with whether it may be drawn lower than it is; `rise` below nothing falls into place, the
 * first of them `after` so long.
 */
export function cascadeRows31(
  rows: readonly { row: Element; stays?: boolean }[],
  rise: number = CASCADE31.rise,
  after = 0,
): boolean {
  if (rows.length === 0 || plain31() || !flourish31()) return false;
  const plan = rows.map(({ row, stays = false }, i) => ({
    row,
    shows: row.matches(SHOW) || row.querySelector(SHOW) !== null,
    // Every place and style is read before the first of them moves.
    parts: paintParts31(row)
      // The words of a show control in a row ("Show" beside a name) are there at once: only a row that is one itself,
      // a playlist's, has what is drawn on it come in.
      .filter((part) => [null, row].includes(part.closest(SHOW)))
      .map((part) => ({
        part,
        stays: stays || i >= CASCADE31.rows || getComputedStyle(part).translate !== 'none',
      })),
  }));
  plan.forEach(({ row, shows, parts }, i) => {
    const delay = after + paced31(cascadeDelay31(i));
    // A row of the show keeps its own ground and edge as they are: only what is drawn on it comes in.
    const from = new Map<Element, Keyframe>(shows ? [] : [[row, { opacity: 0 }]]);
    for (const { part, stays } of parts)
      if (shows || !stays)
        from.set(part, {
          ...((shows || part === row) && { opacity: 0 }),
          ...(!stays && { translate: `0 ${String(rise)}px` }),
        });
    for (const [node, frame] of from) comeIn31(node, frame, delay);
  });
  return true;
}

/**
 * Today's cards (the owner's twenty hero movements, 23 Dec, his 10th: the bento build): laid on the page one after
 * another as it is opened, Continue first, each from a little over its place. They are the operator's own ways in and
 * never the show's, so here the card itself moves, and takes a press wherever it is drawn. From above and not from
 * below: drawn lower than its place, the last would give Today a scrollbar for a moment.
 */
export const BENTO31 = { cards: 6, step: 45, ms: 260, over: 16, turn: 0.9, near: 1.025 } as const;
const CARDS31 = '.today-card, .today-recent > li, .today-quick > li';
/** When a card starts: six one after another, the rest with the sixth. */
export const bentoDelay31 = (card: number): number => Math.min(card, BENTO31.cards - 1) * BENTO31.step;
export function layToday31(after = 0): boolean {
  const cards = document.querySelectorAll(`[data-today] :is(${CARDS31})`);
  if (cards.length === 0 || plain31() || !flourish31()) return false;
  cards.forEach((card, i) => {
    const { cards: most, over, near, turn, ms } = BENTO31;
    const transform = `translateY(-${String(over)}px) scale(${String(near)}) rotate(${String(i % 2 === 0 ? -turn : turn)}deg)`;
    if (i < most) slideIn31(card, transform, after + bentoDelay31(i), ms);
    else comeIn31(card, { opacity: 0 }, after + bentoDelay31(i), ms);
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
  if (plain31() || !flourish31() || cascadeRows31(seenRows31(list))) return () => undefined;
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
/** Its rows come in whole once they are here: nothing smaller is played on them (motion/operator/operator-bindings.ts). */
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

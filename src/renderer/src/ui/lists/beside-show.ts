import { followShow31, showAsked31 } from '../../motion/showpieces/show-asked';
import { LIT31 } from '../../motion/cards/stage';

/*
 * Dialogs while the show is on (alpha.31, the critic's first point): the Manual lay over the tops of the bar's clears and
 * over Next while something was live, so a volunteer who looked something up had to close it to go on. What a dialog's dim
 * leaves lit (motion/cards/stage.ts) answers then, whatever stands open: Next, Back, Black-out, the clears. The keyboard and
 * what is typed stay the dialog's. And a dialog in the middle keeps clear of LIVE's column, which has Next and Back in it:
 * the Manual always, every other where all of its width fits beside it, never narrower for it.
 */

export interface Edges31 {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Round the dialog, as a dialog has it from the window's own edges (p-4). */
export const BESIDE_GAP31 = 16;

/** A long read has at least this much each way, or it goes over the show: beside it at 400 % it was 2 px wide (alpha.32). */
const READ_LEAST = 160;

const HEADER = '[data-header]';
const BAR = "[data-testid='layer-bar'], [data-testid='simple-buttons']";
const LIVE = "[data-arrangement-slot='live'], [data-testid='live-column']";

/**
 * How far in from each edge of the window the dialog stays. LIVE's column stands at one side of the window: all from it to
 * that side is left free, so what lies past it (the tools' rail) is too. What is not there takes no room.
 */
export function besideShow31(
  width: number,
  height: number,
  at: { header?: Edges31 | null; bar?: Edges31 | null; live?: Edges31 | null },
): Edges31 {
  const drawn = (box: Edges31 | null | undefined) =>
    box && box.right > box.left && box.bottom > box.top ? box : null;
  const [header, bar, live] = [drawn(at.header), drawn(at.bar), drawn(at.live)];
  const inside = (px: number, most: number) => Math.min(Math.max(Math.ceil(px), 0), most) + BESIDE_GAP31;
  const atRight = live !== null && (live.left + live.right) / 2 >= width / 2;
  return {
    left: inside(live && !atRight ? live.right : 0, width),
    top: inside(header ? header.bottom : 0, height),
    right: inside(live && atRight ? width - live.left : 0, width),
    bottom: inside(bar ? height - bar.top : 0, height),
  };
}

/**
 * Keeps what a dialog stands in (`room`, over the whole window) to that place, as its padding, for as long as the dialog is
 * there. Its last place stays on it after that: the dialog goes from where it stood. `paper`: the dialog, when it keeps its
 * size: it goes beside LIVE's column alone, and only while it fits there.
 */
export function keepBeside31(room: HTMLElement, paper?: HTMLElement): () => void {
  const doc = room.ownerDocument;
  const win = doc.defaultView ?? window;
  const place = () => {
    const box = (what: string) => doc.querySelector(what)?.getBoundingClientRect() ?? null;
    const live = box(LIVE);
    const edges = besideShow31(
      win.innerWidth,
      win.innerHeight,
      paper ? { live } : { header: box(HEADER), bar: box(BAR), live },
    );
    room.style.padding = '';
    const wide = win.innerWidth - edges.left - edges.right;
    const high = win.innerHeight - edges.top - edges.bottom;
    if (paper ? wide < paper.offsetWidth : Math.min(wide, high) < READ_LEAST) return;
    room.style.padding = [edges.top, edges.right, edges.bottom, edges.left]
      .map((px) => `${String(px)}px`)
      .join(' ');
  };
  place();
  // LIVE's column dragged wider, the bar on another row.
  const sizes = new ResizeObserver(place);
  for (const node of doc.querySelectorAll(`${HEADER}, ${BAR}, ${LIVE}`)) sizes.observe(node);
  win.addEventListener('resize', place);
  return () => {
    sizes.disconnect();
    win.removeEventListener('resize', place);
  };
}

/**
 * A dialog while the show is on. `place`: where one in the middle goes. `fits`: as it opens, beside LIVE if there is room;
 * opened before the show it stays where it is, under its reader's hand. `always`: a long read goes there whatever its
 * width, also when the show starts later, and never back. Null: a sheet, which has its own edge.
 */
export function standBeside31(
  room: HTMLElement,
  paper: HTMLElement,
  place: 'fits' | 'always' | null,
): () => void {
  const doc = room.ownerDocument;
  let end: (() => void) | null = null;
  const look = (opening: boolean) => {
    const on = showAsked31();
    // The place over the window takes no press then; the dim, cut open over what is lit, and the paper do (Dialog.tsx).
    room.toggleAttribute('data-beside-show', on);
    if (on && !end && (place === 'always' || (opening && place === 'fits')))
      end = keepBeside31(room, place === 'always' ? undefined : paper);
  };
  look(true);
  const forget = followShow31(() => {
    look(false);
  });
  // A press on what is lit takes no focus: the next letter, Enter or Space is the dialog's.
  const press = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest(LIT31)) event.preventDefault();
  };
  doc.addEventListener('mousedown', press);
  return () => {
    forget();
    doc.removeEventListener('mousedown', press);
    end?.();
  };
}

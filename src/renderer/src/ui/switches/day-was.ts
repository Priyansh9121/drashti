import { showpiece31 } from '../../motion/showpieces/showpiece';
import { holedCut31 } from '../../motion/cards/holed-cut';
import { seenOf } from '../panels/fold';
import { copyCanvases } from '../movement/motion';
import { wordsOf } from '../movement/sheet-words';

/*
 * The window as it was, over the window as it is, for the sun switch's crossing (day-crossing.ts): a copy of its parts in a
 * closed root of their own, drawn by the window's own styles and the colours it had, as a copy that leaves is
 * (ui/movement/motion.ts). Nothing is captured; the copy takes no press, is read out by nothing and found by nothing.
 *
 * As the window changes its colours, the browser styles the copy anew with it, though nothing in it changes: the longest
 * frame of a crossing was twice as long for it. So it has only what is in sight, and it is made while the hand rests on
 * the switch, not in the press.
 */

/** A window with more in it than this changes at once: to copy it would hold up the press. */
export const MOST = 6000;

/** The copy's first element, which is to its styles what the document's is to the page's (window-change.css, 3). */
const FIRST = 'data-day-first';
/** The page's styles for a copy of the window, each made once and gone with its own. */
const kept = new WeakMap<CSSStyleSheet, CSSStyleSheet>();
/** All of them now. */
export function windowStyles(): CSSStyleSheet[] {
  return [...document.styleSheets].map((sheet) => {
    const had = kept.get(sheet);
    if (had) return had;
    const made = new CSSStyleSheet();
    made.replaceSync(wordsOf(sheet).replaceAll(':root', `[${FIRST}]`));
    kept.set(sheet, made);
    return made;
  });
}

/** What stays in its place on top of the light, seen through the copy: the switches, and moving pictures. */
const HOLES = 'video, [data-day-switch], [data-day-key]';
/** What a copy never has: a tooltip, and all that leaves, is on its way out with the press. */
const NOT_COPIED =
  "[data-showpiece], [data-day-was], [role='tooltip'], [data-leaving-host], script, style, iframe";
/**
 * The light that moves by itself behind some colours (appearance/MovingLight.tsx), some twelve steps a second: no change of
 * the window. Taken for one, it kept every copy from being made before the press, which then had to make it.
 */
const LIGHT = '.light31';
/** Longer than the top bar takes to open for the switch (day-bar.ts), in ms. */
const BAR_MOVES = 400;
/** So far out of sight a part's shade may still be seen, in px. */
const SHADE = 24;

export const frame = (): Promise<number> => new Promise((next) => requestAnimationFrame(next));

interface Sight {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Whether anything of a part, or in it, is seen where so much of the window is left to it. What in it is not goes in `unseen`. */
function inSight(part: Element, look: CSSStyleDeclaration, left: Sight, unseen: Set<Element>): boolean {
  if (look.display === 'none' || look.opacity === '0') return false;
  const box = part.getBoundingClientRect();
  const own: Sight = {
    left: Math.max(left.left, box.left),
    top: Math.max(left.top, box.top),
    right: Math.min(left.right, box.right),
    bottom: Math.min(left.bottom, box.bottom),
  };
  const shown = own.right - own.left > -SHADE && own.bottom - own.top > -SHADE;
  const cuts = look.overflowX !== 'visible' || look.overflowY !== 'visible';
  if (cuts && !shown) return false;
  let any = shown && look.visibility === 'visible';
  // The lines of a drawing are seen with it.
  if (part.localName === 'svg' || part.matches(HOLES)) return any;
  for (const child of part.children) {
    const its = getComputedStyle(child);
    const freed = its.position === 'fixed' || (its.position === 'absolute' && look.position === 'static');
    if (inSight(child, its, cuts && !freed ? own : left, unseen)) any = true;
    // Only a box of its own can stand empty for what was in it, and only where no line of words goes by it.
    else if (its.display === 'none' || (its.width !== 'auto' && !/^(?:inline|table)/u.test(its.display)))
      unseen.add(child);
  }
  return any;
}

/** A copy of a part and of all in it; what nobody sees is an empty box of the same size. */
function copyOf(part: Element, unseen: ReadonlySet<Element>, pairs: [Element, Element][]): Element {
  const copy = part.cloneNode() as HTMLElement;
  pairs.push([part, copy]);
  if (unseen.has(part) || part.matches(HOLES)) {
    const { width, height, display } = getComputedStyle(part);
    if (display !== 'none')
      Object.assign(copy.style, { width, height, minWidth: 0, minHeight: 0, flex: 'none' });
    copy.removeAttribute('src');
    return copy;
  }
  for (const child of part.childNodes)
    if (!(child instanceof Element)) copy.append(child.cloneNode());
    else if (!child.matches(NOT_COPIED)) copy.append(copyOf(child, unseen, pairs));
  // A clone of a list to choose from stands at its first again.
  if (part instanceof HTMLSelectElement) (copy as HTMLSelectElement).selectedIndex = part.selectedIndex;
  return copy;
}

/** The window as it was, over itself but not yet seen, and `drawn` for its canvases. */
interface Was {
  node: HTMLElement;
  drawn: () => void;
}

function windowAsItWas(): Was {
  const node = document.createElement('div');
  node.dataset['dayWas'] = '';
  node.inert = true;
  const root = node.attachShadow({ mode: 'closed' });
  root.adoptedStyleSheets = windowStyles();
  const first = document.documentElement.cloneNode() as HTMLElement;
  first.setAttribute(FIRST, '');
  const unseen = new Set<Element>();
  const all = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  inSight(document.body, getComputedStyle(document.body), all, unseen);
  const pairs: [Element, Element][] = [];
  first.append(copyOf(document.body, unseen, pairs));
  root.append(first);
  const dialog = [...document.querySelectorAll("[aria-modal='true']")].at(-1);
  const holes = [...document.querySelectorAll(HOLES)]
    // One under a dialog is not in sight.
    .filter((hole) => !dialog || dialog.contains(hole))
    .map((hole) => ({
      ...seenOf(hole),
      round: parseFloat(getComputedStyle(hole).borderTopLeftRadius) || 0,
    }));
  first.style.clipPath = holedCut31(innerWidth, innerHeight, holes);
  const scrolled = pairs.filter(([part]) => part.scrollTop !== 0 || part.scrollLeft !== 0);
  // Once it has its sizes: a copy starts at its top.
  requestAnimationFrame(() => {
    for (const [part, copy] of scrolled) copy.scrollTo(part.scrollLeft, part.scrollTop);
  });
  const canvases = pairs.filter(([part]) => part.localName === 'canvas');
  const lights = pairs.filter(([part]) => part.parentElement?.matches(LIGHT));
  const grounds = pairs.filter(([part]) => part.matches(LIGHT));
  // As late as may be: they are drawn on, and the light has moved.
  const drawn = () => {
    for (const [part, copy] of lights)
      (copy as HTMLElement).style.cssText = (part as HTMLElement).style.cssText;
    // It may have come to rest since, or moved on: then it is drawn in another way (MovingLight.tsx).
    for (const [part, copy] of grounds) copy.toggleAttribute('data-rests', part.hasAttribute('data-rests'));
    copyCanvases(
      canvases.map(([part]) => part),
      canvases.map(([, copy]) => copy),
    );
  };
  return { node, drawn };
}

/** The copy that waits for a press: none while the window has changed since, or is changing. */
let ready: Was | null = null;
/** Ends the waiting for it. */
let end: (() => void) | null = null;

/**
 * A hand rests on this switch: the window's copy is made ready once the window has been quiet so long (ms), and made anew
 * when it has changed, each time after a longer quiet, so that a window that changes all the time is let be.
 */
export function near(hand: Element, quiet = 60): void {
  // A switch that is taken away under the hand says nothing of its leaving.
  const may = () => showpiece31() && hand.matches(':hover');
  if (end || !may()) return;
  let due: ReturnType<typeof setTimeout> | undefined;
  const make = () => {
    if (document.getElementsByTagName('*').length > MOST) return;
    try {
      ready = windowAsItWas();
      ready.node.style.opacity = '0';
      document.body.append(ready.node);
    } catch {
      // The press then makes its own, or changes the colours at once.
      end?.();
    }
  };
  const soon = () => {
    if (ready) quiet *= 2;
    ready?.node.remove();
    ready = null;
    clearTimeout(due);
    // Going live changes the window too. And while the top bar opens for the switch nothing else is made: it says when.
    if (may()) due = setTimeout(make, hand.closest('[data-day-moving]') ? BAR_MOVES : quiet);
    else end?.();
  };
  const watch = new MutationObserver((all) => {
    const here = ({ target, addedNodes, removedNodes }: MutationRecord) =>
      (target instanceof Element ? target : target.parentElement)?.closest(
        `${HOLES}, ${NOT_COPIED}, ${LIGHT}`,
      ) == null &&
      ![...addedNodes, ...removedNodes].some((node) => node instanceof Element && node.matches(NOT_COPIED));
    if (all.some(here)) soon();
  });
  watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const ends = new AbortController();
  addEventListener('scroll', soon, { capture: true, passive: true, signal: ends.signal });
  addEventListener('resize', soon, { signal: ends.signal });
  end = () => {
    end = null;
    clearTimeout(due);
    watch.disconnect();
    ends.abort();
    ready?.node.remove();
    ready = null;
  };
  hand.addEventListener('pointerleave', end, { signal: ends.signal });
  soon();
}

/**
 * The show's own, which nothing ever holds, whatever its size or place: LIVE with Up next, Next, Back and Oops, and the bar
 * with Clear all, the other clears and Black-out. The top bar too: it says what is live, and as that changes it measures
 * what has room in it (operator/top-bar/top-bar-fold.ts), where a held part has the size it had.
 */
const SHOW =
  "[data-testid='live-column'], [data-testid='arrangement-live'], [data-testid='layer-bar'], [data-header]";
/** No part is held longer than this (ms), whatever becomes of the window's frames or of the change. */
const HELD_AT_MOST = 300;

/**
 * The window's parts under the copy are held as they are, each in its own size; the answer frees them, and so does the
 * hand on its way to one of them, for a held part takes no press. What the copy lets through is not held either, nor what
 * has the focus or is scrolled: either would be lost.
 */
function holdUnder(): () => void {
  const never = `${SHOW}, ${HOLES}`;
  const shown = () => document.documentElement.dataset['appearance'];
  const was = shown();
  const parts: [HTMLElement, string][] = [];
  const find = (part: Element) => {
    if (!(part instanceof HTMLElement) || part.matches(`${never}, ${NOT_COPIED}`)) return;
    const look = getComputedStyle(part);
    if (look.display === 'none' || part === document.activeElement) return;
    // One on its way in or out, and all in it, has not the size it is seen at.
    if (look.transform !== 'none' || look.scale !== 'none') return;
    if (
      look.display === 'contents' ||
      part.scrollTop !== 0 ||
      part.scrollLeft !== 0 ||
      part.contains(document.activeElement) ||
      part.querySelector(never)
    )
      for (const child of part.children) find(child);
    else {
      // To the very part of a pixel: rounded, the rest of a row moved by half of one.
      const { width, height } = part.getBoundingClientRect();
      const within = (all: number, ...edges: string[]) =>
        `${String(edges.reduce((left, edge) => left - parseFloat(edge), all))}px`;
      parts.push([
        part,
        `${within(width, look.paddingLeft, look.paddingRight, look.borderLeftWidth, look.borderRightWidth)} ${within(height, look.paddingTop, look.paddingBottom, look.borderTopWidth, look.borderBottomWidth)}`,
      ]);
    }
  };
  for (const child of document.body.children) find(child);
  const leaves = (event: Event) => {
    if (!(event.target instanceof Element && event.target.closest(HOLES))) free();
  };
  const free = () => {
    clearTimeout(late);
    removeEventListener('pointermove', leaves, true);
    for (const [{ style }] of parts) style.containIntrinsicSize = style.contentVisibility = '';
    // Held, they missed the end the preload put to every fade: let go, they would fade from the old colours now.
    if (shown() === was) return;
    for (const fade of document.getAnimations()) if (fade instanceof CSSTransition) fade.cancel();
  };
  // Before the first of them is held: a window that is hidden has no next frame.
  const late = setTimeout(free, HELD_AT_MOST);
  addEventListener('pointermove', leaves, true);
  for (const [{ style }, size] of parts) {
    style.containIntrinsicSize = size;
    style.contentVisibility = 'hidden';
  }
  return free;
}

/** The window as it was, over it. */
interface Laid {
  was: HTMLElement;
  /**
   * The window changes under it, and has as the promise ends with true: the copy is styled in one frame and the window in
   * the next, for the two together were one long one.
   */
  turned: (change: () => Promise<boolean>) => Promise<boolean>;
}

/** Lays the window as it was over it, under this light: the copy that waits, or one made now. It is gone with the light. */
export function layWas(light: Element): Laid {
  const { node, drawn } = ready ?? windowAsItWas();
  // Taken: it is no longer the waiting's to take away.
  ready = null;
  end?.();
  let free = (): void => undefined;
  // The light is over, something goes live, or another movement is laid over the window: at once.
  const watch = new MutationObserver(() => {
    if (light.isConnected) return;
    watch.disconnect();
    free();
    node.remove();
  });
  watch.observe(document.body, { childList: true });
  if (!node.isConnected) light.before(node);
  drawn();
  // By its own style: a rule for it would have all of the copy styled again in the press.
  node.style.opacity = '';
  const turned = async (change: () => Promise<boolean>) => {
    try {
      if (node.isConnected) free = holdUnder();
    } catch {
      // Then the change is one longer frame.
    }
    const is = await change();
    if (node.isConnected) {
      await frame();
      await frame();
    }
    free();
    return is;
  };
  return { was: node, turned };
}

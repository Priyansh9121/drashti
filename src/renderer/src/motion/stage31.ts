import { layer31, play31 } from './answers31';
import { CONSOLE_LINEAR30 } from './console-motion30';
import type { Box31 } from './console-choice-motion30';
import { showpiece31 } from './showpiece31';
import { seenOf } from '../ui/fold';

/*
 * Stage the focus (alpha.31, the sixth of the owner's nine rules, 23 Dec): while a dialog, a menu or a dragged card has
 * the hand, what is round it steps back. LIVE, Next, Back, Oops, Black-out, Clear all and what warns the operator never
 * do: the dim has a hole there. It is paint alone: a dialog still takes every press outside it (but for a long read
 * beside the show, which leaves these to be pressed: ui/Dialog.tsx, besideShow), and a menu's or a drag's dim takes none.
 */
const CLEAR = [
  "[data-arrangement-slot='live']",
  "[data-testid='live-still']",
  "[data-testid='layer-bar']",
  "[data-testid='simple-buttons']",
  "[data-testid='show-back']",
  "[data-testid='show-next']",
  '[data-arrangement-alerts]',
  // Notices in a stack are one place (notice-stack31.ts): they lie over each other, and two holes that cross fill up.
  "[data-testid='notice-area'][data-stack31]",
  "[data-testid='notice-area']:not([data-stack31]) [data-notice-card]",
].join(', ');

/** The window but for these places, as one cut. A place inside another is left to that one: two holes would fill up. */
export function holedCut31(width: number, height: number, holes: readonly Box31[], round = 10): string {
  const px = (n: number) => String(Math.round(n * 10) / 10);
  const whole = holes.filter((hole) => hole.width > 0 && hole.height > 0);
  const inside = (a: Box31, b: Box31) =>
    a.left >= b.left - 1 &&
    a.top >= b.top - 1 &&
    a.left + a.width <= b.left + b.width + 1 &&
    a.top + a.height <= b.top + b.height + 1;
  const outer = whole.filter(
    (hole, i) => !whole.some((other, j) => i !== j && inside(hole, other) && (!inside(other, hole) || j < i)),
  );
  // Two that cross would fill up where they do: the later one gives way.
  const apart = outer.filter(
    (hole, i) =>
      !outer
        .slice(0, i)
        .some(
          (other) =>
            hole.left < other.left + other.width &&
            other.left < hole.left + hole.width &&
            hole.top < other.top + other.height &&
            other.top < hole.top + hole.height,
        ),
  );
  if (apart.length === 0) return 'none';
  const cuts = apart.map(({ left, top, width: w, height: h }) => {
    const r = Math.min(round, w / 2, h / 2);
    const arc = (x: number, y: number) => `a${px(r)} ${px(r)} 0 0 1 ${px(x)} ${px(y)}`;
    return `M${px(left + r)} ${px(top)}h${px(w - 2 * r)}${arc(r, r)}v${px(h - 2 * r)}${arc(-r, r)}h${px(2 * r - w)}${arc(-r, -r)}v${px(2 * r - h)}${arc(r, -r)}z`;
  });
  return `path(evenodd, "M0 0H${px(width)}V${px(height)}H0z${cuts.join('')}")`;
}

/** Keeps a dim's holes where LIVE and the warnings are, for as long as it is there. `also`: what else stays in the light. */
export function keepClear31(dim: HTMLElement, also: readonly Element[] = []): () => void {
  const doc = dim.ownerDocument;
  const win = doc.defaultView ?? window;
  const cut = () => {
    const holes = [...doc.querySelectorAll(CLEAR), ...also]
      .filter((node) => !node.closest("[aria-modal='true']"))
      // As far as each is in sight: notices that scroll in a low place are taller than it, and what of them lies past it
      // would cross LIVE's hole and lose their own.
      .map(seenOf);
    dim.style.clipPath = holedCut31(win.innerWidth, win.innerHeight, holes);
  };
  cut();
  // LIVE's column dragged wider, a notice come or gone.
  const sizes = new ResizeObserver(cut);
  for (const node of doc.querySelectorAll(
    `${CLEAR}, [data-testid='notice-area'], [data-testid='notice-place']`,
  ))
    sizes.observe(node);
  win.addEventListener('resize', cut);
  return () => {
    sizes.disconnect();
    win.removeEventListener('resize', cut);
  };
}

/** How dark it gets round a menu or a dragged card: enough to be felt, and every word is still read. */
export const STAGE31 = { menu: 0.16, drag: 0.2, in: 160, out: 140 } as const;
/** A dark window needs more of it to be seen than pale paper does. */
const DARKER = 1.6;

/** What is round a menu or a dragged card steps back, until the answer is called. Null while something is live, or in Calm. */
export function stage31(over: Element, dark: number, light: readonly Element[]): (() => void) | null {
  if (!showpiece31()) return null;
  const doc = over.ownerDocument;
  const dim = layer31('stage', over);
  const share = doc.documentElement.dataset['base'] === 'light' ? dark : dark * DARKER;
  Object.assign(dim.style, { inset: '0', zIndex: '39', background: `rgb(0 0 0 / ${String(share)})` });
  doc.body.append(dim);
  const free = keepClear31(dim, light);
  play31(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: STAGE31.in, easing: CONSOLE_LINEAR30 });
  let over31 = false;
  return () => {
    if (over31) return;
    over31 = true;
    free();
    play31(
      dim,
      [{ opacity: getComputedStyle(dim).opacity }, { opacity: 0 }],
      { duration: STAGE31.out, easing: CONSOLE_LINEAR30, fill: 'forwards' },
      () => dim.remove(),
    );
  };
}

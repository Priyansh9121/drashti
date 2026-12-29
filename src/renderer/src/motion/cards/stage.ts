import { layer31, play31 } from '../answers/answers';
import { CONSOLE_LINEAR30 } from '../console/console-motion';
import { showpiece31 } from '../showpieces/showpiece';
import { holedCut31 } from './holed-cut';
import { seenOf } from '../../ui/panels/fold';

/*
 * Stage the focus (alpha.31, the sixth of the owner's nine rules, 23 Dec): while a dialog, a menu or a dragged card has
 * the hand, what is round it steps back. LIVE, Next, Back, Oops, Black-out, Clear all and what warns the operator never
 * do: the dim has a hole there. It is paint alone: with nothing on the screens a dialog still takes every press
 * outside it; while the show is on, these answer (ui/lists/beside-show.ts), and a menu's or a drag's dim takes none.
 */
export const LIT31 = [
  "[data-arrangement-slot='live']",
  "[data-testid='live-still']",
  "[data-testid='layer-bar']",
  "[data-testid='simple-buttons']",
  "[data-testid='show-back']",
  "[data-testid='show-next']",
  '[data-arrangement-alerts]',
  // Notices in a stack are one place (notice-stack.ts): they lie over each other, and two holes that cross fill up.
  "[data-testid='notice-area'][data-stack]",
  "[data-testid='notice-area']:not([data-stack]) [data-notice-card]",
].join(', ');

/** The tools' round key (operator/tools/AllTools.tsx). */
const EDGE = '.all-tools-key';

/**
 * Keeps a dim's holes where LIVE and the warnings are, for as long as it is there. `also`: what else stays in the light;
 * `lids`: the dialogs already open under it.
 */
export function keepClear31(
  dim: HTMLElement,
  also: readonly Element[] = [],
  lids: readonly Element[] = [],
): () => void {
  const doc = dim.ownerDocument;
  const win = doc.defaultView ?? window;
  const cut = () => {
    const holes = [...doc.querySelectorAll(LIT31), ...also]
      .filter((node) => !node.closest("[aria-modal='true']"))
      // As far as each is in sight: notices that scroll in a low place are taller than it, and what of them lies past it
      // would cross LIVE's hole and lose their own.
      .map(seenOf);
    // The tools' round key stands half on LIVE's edge: it is dimmed whole, as its column is.
    const keys = [...doc.querySelectorAll(EDGE)].map((key) => {
      const { left, top, width, height } = key.getBoundingClientRect();
      return { left, top, width, height, round: width / 2 };
    });
    const over = [
      ...lids.filter((lid) => lid.isConnected).map((lid) => lid.getBoundingClientRect()),
      ...keys,
    ];
    dim.style.clipPath = holedCut31(win.innerWidth, win.innerHeight, holes, undefined, over);
  };
  cut();
  // LIVE's column dragged wider, a notice come or gone.
  const sizes = new ResizeObserver(cut);
  for (const node of doc.querySelectorAll(
    `${LIT31}, [data-testid='notice-area'], [data-testid='notice-place']`,
  ))
    sizes.observe(node);
  win.addEventListener('resize', cut);
  return () => {
    sizes.disconnect();
    win.removeEventListener('resize', cut);
  };
}

/**
 * The dim as a part of what fades it (alpha.33). Its holes on the very thing that fades had the graphics chip draw all of
 * the window into a picture of its own and cut that, in every frame of the fade; in a part, they are cut out once.
 */
export function dimIn31(fades: HTMLElement, dim: HTMLElement): void {
  const paint = fades.ownerDocument.createElement('span');
  paint.className = dim.className;
  paint.style.clipPath = dim.style.clipPath;
  fades.append(paint);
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
  Object.assign(dim.style, { inset: '0', zIndex: '39' });
  // Its holes on a part of it, as dimIn31 says.
  const paint = doc.createElement('span');
  Object.assign(paint.style, {
    position: 'absolute',
    inset: '0',
    background: `rgb(0 0 0 / ${String(share)})`,
  });
  dim.append(paint);
  doc.body.append(dim);
  const free = keepClear31(paint, light);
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

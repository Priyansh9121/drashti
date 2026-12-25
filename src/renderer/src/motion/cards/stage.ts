import { layer31, play31 } from '../answers/answers';
import { CONSOLE_LINEAR30 } from '../console/console-motion';
import type { Box31 } from '../console/console-choice-motion';
import { showpiece31 } from '../showpieces/showpiece';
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

/** What two boxes share; of no size where they do not meet. */
const shared = (a: Box31, b: Box31): Box31 => {
  const [left, top] = [Math.max(a.left, b.left), Math.max(a.top, b.top)];
  return {
    left,
    top,
    width: Math.max(0, Math.min(a.left + a.width, b.left + b.width) - left),
    height: Math.max(0, Math.min(a.top + a.height, b.top + b.height) - top),
  };
};

const px = (n: number) => String(Math.round(n * 10) / 10);

/** A box's outline, each corner as round as `round` says: its left or right, its top or foot. */
function outline31(
  { left, top, width: w, height: h }: Box31,
  round: (right: boolean, foot: boolean) => number,
): string {
  const [a, b, c, d] = [round(false, false), round(true, false), round(true, true), round(false, true)];
  const arc = (r: number, x: number, y: number) =>
    r > 0 ? `a${px(r)} ${px(r)} 0 0 1 ${px(x * r)} ${px(y * r)}` : '';
  return `M${px(left + a)} ${px(top)}h${px(w - a - b)}${arc(b, 1, 1)}v${px(h - b - c)}${arc(c, -1, 1)}h${px(c + d - w)}${arc(d, -1, -1)}v${px(d + a - h)}${arc(a, 1, -1)}z`;
}

/**
 * The window but for these places, as one cut (`round`: their corners, unless one says its own). A place inside another is left to that one: two holes would fill up.
 * `lids`: dialogs that lie over the places already. What they cover is not in sight, so it is dimmed as they are: the
 * second dialog left a white slab of the first one lit where LIVE stood behind it. A lid that says how round it is keeps
 * its own corners.
 */
export function holedCut31(
  width: number,
  height: number,
  holes: readonly (Box31 & { round?: number })[],
  round = 10,
  lids: readonly (Box31 & { round?: number })[] = [],
): string {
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
  const cuts = apart.flatMap((hole) => {
    const covered = lids
      .map((lid) => ({ ...shared(hole, lid), own: lid.round ?? 0 }))
      .filter((lid) => lid.width > 0 && lid.height > 0)
      .sort((a, b) => b.width * b.height - a.width * a.height);
    if (covered[0] && inside(hole, covered[0])) return [];
    const r = Math.min(hole.round ?? round, hole.width / 2, hole.height / 2);
    const right = (box: Box31) => box.left + box.width;
    const foot = (box: Box31) => box.top + box.height;
    const near = (apart: number) => Math.abs(apart) < 0.5;
    return [
      outline31(hole, () => r),
      // A hole in the hole is dim again. The widest of those that meet is enough. A corner it shares with the hole is as
      // round as the hole's: a square one left a speck of light outside the hole's own.
      ...covered
        .filter(
          (lid, i) =>
            !covered.slice(0, i).some((wider) => shared(lid, wider).width * shared(lid, wider).height),
        )
        .map((lid) =>
          outline31(lid, (atRight, atFoot) => {
            const side = near(atRight ? right(lid) - right(hole) : lid.left - hole.left);
            const end = near(atFoot ? foot(lid) - foot(hole) : lid.top - hole.top);
            return side && end ? r : side || end ? 0 : lid.own;
          }),
        ),
    ];
  });
  if (cuts.length === 0) return 'none';
  return `path(evenodd, "M0 0H${px(width)}V${px(height)}H0z${cuts.join('')}")`;
}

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

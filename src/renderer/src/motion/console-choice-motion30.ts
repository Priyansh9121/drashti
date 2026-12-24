import { showQuiet } from '../engine/show-quiet';
import { trackConsoleAnimation30 } from './console-transition30';
import { ANSWERS31, MORPH31 } from './answers31';
import { CASCADE31, cascadeDelay31 } from './cascade31';
import { CONSOLE_MOTION30, CONSOLE_OUT30, CONSOLE_GLIDE30, CONSOLE_LINEAR30 } from './console-motion30';
import { inset31 } from './cut31';
export interface ChoiceRect30 {
  left: number;
  top: number;
  width: number;
  height?: number;
}
export function choicePlan30(
  kind: 'toggle' | 'pill' | 'menu' | 'search',
  eligible: boolean,
): KeyframeAnimationOptions | null {
  return eligible
    ? {
        duration: CONSOLE_MOTION30.move,
        easing: kind === 'search' || kind === 'menu' ? CONSOLE_OUT30 : CONSOLE_GLIDE30,
        fill: 'none',
      }
    : null;
}
export function toggleFrames30(delta: number, startX = 1, startY = 1): Keyframe[] {
  return [
    { offset: 0, easing: CONSOLE_OUT30, transform: `translateX(${delta}px) scale(${startX}, ${startY})` },
    { offset: 0.4, easing: CONSOLE_OUT30, transform: `translateX(${delta * 0.6}px) scale(${4 / 3}, 0.875)` },
    { offset: 1, transform: 'translateX(0px) scale(1, 1)' },
  ];
}
export function pillFrames30(from: ChoiceRect30, to: ChoiceRect30): Keyframe[] {
  return [
    {
      transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scaleX(${from.width / to.width})`,
    },
    { transform: 'translate(0px, 0px) scaleX(1)' },
  ];
}
/**
 * The Pro / Simple knob (alpha.31): across its groove, never out of it (the two modes' top bars are not one height),
 * longer and a little flatter in the middle of the way.
 */
export function knobFrames31(from: ChoiceRect30, to: ChoiceRect30): Keyframe[] {
  const way = (from.left - to.left) / 2;
  const width = Math.max(from.width, to.width) * 1.12;
  const middle = (from.width - to.width) / 4 + way + to.width / 2;
  const [start = {}, end = {}] = pillFrames30({ ...from, top: to.top }, to);
  return [
    { ...start, offset: 0 },
    {
      offset: 0.5,
      transform: `translate(${middle - width / 2}px, 0px) scaleX(${width / to.width}) scaleY(0.92)`,
    },
    { ...end, offset: 1 },
  ];
}
export type Box31 = Required<ChoiceRect30>;
/** The pointer's own place, where a menu asked for with the right button begins. */
const POINTED = 16;
/**
 * What a menu grows out of: the button that opened it, where the menu stands beside it; or the place it was asked for
 * (a right-click's menu begins at the pointer, on a row it has nothing else to do with).
 */
export function menuSource31(menu: Box31, at: { x: number; y: number }, opener: Box31 | null): Box31 {
  if (opener && opener.width > 0) {
    const inside =
      at.x > opener.left &&
      at.x < opener.left + opener.width &&
      at.y > opener.top &&
      at.y < opener.top + opener.height;
    const away = Math.max(
      opener.left - (menu.left + menu.width),
      menu.left - (opener.left + opener.width),
      opener.top - (menu.top + menu.height),
      menu.top - (opener.top + opener.height),
    );
    if (!inside && away <= POINTED) return opener;
  }
  return { left: at.x - POINTED / 2, top: at.y - POINTED / 2, width: POINTED, height: POINTED };
}
/** Everything a menu's face covers on its way: its button's place and its own. */
export function around31(a: Box31, b: Box31): Box31 {
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  return {
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  };
}
/** A place in a box as a cut of it, `by` inside its edge. */
export const cutTo31 = (box: Box31, to: Box31, round: number, by = 0): string =>
  inset31(
    box,
    [
      to.top - box.top + by,
      box.left + box.width - to.left - to.width + by,
      box.top + box.height - to.top - to.height + by,
      to.left - box.left + by,
    ],
    `${String(Math.max(0, Math.min(round, to.height / 2, to.width / 2) - by))}px`,
  );
/** When each row of a menu follows its face, in ms: the first eight one after another, the rest with the eighth. */
export const rowDelay31 = (row: number): number => (Math.min(row, ANSWERS31.rows - 1) + 3) * ANSWERS31.row;
/** A menu this long is a list: while nothing is live its rows come as a list's do (motion/cascade31.ts). */
export const longMenu31 = (rows: number, lively: boolean): boolean => lively && rows >= CASCADE31.rows;

const shadowsOf = (shadows: string, within: boolean): string =>
  shadows
    .split(/,(?![^(]*\))/u)
    .filter((shadow) => /\binset\b/u.test(shadow) === within)
    .join(',')
    .trim() || 'none';
/** The lights within a box, of all its shadows. */
export const insetOf31 = (shadows: string): string => shadowsOf(shadows, true);
/** The shadows outside it. */
export const outsetOf31 = (shadows: string): string => shadowsOf(shadows, false);

/** A menu's own ground stands aside while its face opens in its stead; the answer puts it back. */
export function groundAside31(node: HTMLElement): () => void {
  const { backgroundColor, borderColor, boxShadow, isolation } = node.style;
  Object.assign(node.style, {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    boxShadow: 'none',
    isolation: 'isolate',
  });
  return () => Object.assign(node.style, { backgroundColor, borderColor, boxShadow, isolation });
}

/** The button a menu comes out of, as it was pressed: what it is made of (motion/pour31.ts, faceOf31), and its corners. */
export interface Key31 {
  readonly ground: string | null;
  readonly round: number;
}
/** The part of a menu's growing in which it is of the button's own stuff still. */
const WORN = 0.35;
/**
 * A menu's face grows out of its button, and is the button at first: its place, its corners and its colour, which goes as
 * the menu's own ground comes through. It is paint of its own under the menu's rows: a line and what is in it, cut to
 * the button's place and opened to the menu's. The menu itself, its rows and where they are pressed are in their final
 * place from the first frame; the rows only come into sight as the face passes them.
 */
export function growMenu31(
  node: HTMLElement,
  face: HTMLElement,
  rows: HTMLElement,
  from: Box31,
  { lively = false, key = null }: { lively?: boolean; key?: Key31 | null } = {},
): { animations: Animation[]; restore: () => void } {
  const box = node.getBoundingClientRect();
  const style = getComputedStyle(node);
  const round = parseFloat(style.borderTopLeftRadius);
  const line = parseFloat(style.borderTopWidth);
  // A menu taller than the window cuts what is drawn outside it: it opens inside itself.
  const whole = style.overflowY === 'visible' ? around31(from, box) : box;
  const doc = node.ownerDocument;
  const [shadow, fill] = [doc.createElement('span'), doc.createElement('span')];
  Object.assign(face.style, {
    display: 'block',
    position: 'absolute',
    left: `${String(whole.left - box.left - line)}px`,
    top: `${String(whole.top - box.top - line)}px`,
    width: `${String(whole.width)}px`,
    height: `${String(whole.height)}px`,
    pointerEvents: 'none',
    zIndex: '-1',
    backgroundColor: style.borderTopColor,
  });
  Object.assign(fill.style, { position: 'absolute', inset: '0', backgroundColor: style.backgroundColor });
  Object.assign(shadow.style, {
    position: 'absolute',
    inset: `-${String(line)}px`,
    pointerEvents: 'none',
    zIndex: '-2',
    borderRadius: style.borderRadius,
    // Outside it alone: the lights within would be seen as a second edge where the face has not come yet.
    boxShadow: outsetOf31(style.boxShadow),
  });
  // The light along the menu's edge (styles/buttons31.css) lies on its ground: here on the fill, at the menu's own place.
  const edge = doc.createElement('span');
  Object.assign(edge.style, {
    position: 'absolute',
    left: `${String(box.left - whole.left + line)}px`,
    top: `${String(box.top - whole.top + line)}px`,
    width: `${String(box.width - 2 * line)}px`,
    height: `${String(box.height - 2 * line)}px`,
    borderRadius: `${String(Math.max(0, round - line))}px`,
    boxShadow: insetOf31(style.boxShadow),
  });
  fill.append(edge);
  face.replaceChildren(fill);
  node.prepend(shadow);
  const groundBack = groundAside31(node);
  // Held at its end until the menu's own ground is back, or one frame between the two would show the face uncut.
  const grow = { duration: ANSWERS31.grow, easing: MORPH31, fill: 'both' as const };
  const opens = (by: number) => [
    { clipPath: cutTo31(whole, from, key?.round ?? round, by) },
    { clipPath: cutTo31(whole, box, round, by) },
  ];
  const animations = [
    face.animate(opens(0), grow),
    fill.animate(opens(line), grow),
    face.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1 }], {
      ...grow,
      easing: CONSOLE_LINEAR30,
    }),
    // Its shadow and the light along its edge are the whole menu's: they come as the face gets there. Seen before, the
    // light was a second edge across the face, which begins as high as the button.
    ...[shadow, edge].map((part) =>
      part.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], {
        ...grow,
        easing: CONSOLE_LINEAR30,
      }),
    ),
  ];
  if (key?.ground) {
    const worn = doc.createElement('span');
    Object.assign(worn.style, { position: 'absolute', inset: '0', background: key.ground });
    face.append(worn);
    animations.push(
      worn.animate([{ opacity: 1 }, { opacity: 0, offset: WORN }, { opacity: 0 }], {
        ...grow,
        easing: CONSOLE_LINEAR30,
      }),
    );
  }
  const FACE = animations.length;
  const long = longMenu31(rows.querySelectorAll(':scope > button').length, lively);
  let row = 0;
  for (const part of rows.children) {
    const follow = {
      duration: long ? CASCADE31.ms / 2 : ANSWERS31.grow / 4,
      delay: long ? rowDelay31(0) + cascadeDelay31(row) : rowDelay31(row),
      easing: CONSOLE_LINEAR30,
      fill: 'backwards' as const,
    };
    // To however solid it is: a choice that cannot be made now is dim.
    animations.push(part.animate([{ opacity: 0, offset: 0 }], follow));
    if (part.localName !== 'button') continue;
    if (row++ < ANSWERS31.rows)
      for (const word of part.querySelectorAll('.motionui-visual'))
        animations.push(
          word.animate([{ translate: `0 ${String(long ? CASCADE31.rise : 8)}px` }, { translate: '0 0' }], {
            ...follow,
            easing: CONSOLE_OUT30,
          }),
        );
  }
  let over = false;
  return {
    animations,
    restore: () => {
      if (over) return;
      over = true;
      for (const animation of animations.slice(0, FACE)) animation.cancel();
      groundBack();
      face.style.display = 'none';
      face.replaceChildren();
      shadow.remove();
    },
  };
}

export const searchFrames30 = (open: boolean, share = 0.176): Keyframe[] =>
  open
    ? [
        { transform: `scaleX(${share})`, opacity: 0 },
        { transform: 'scaleX(1)', opacity: 1 },
      ]
    : [
        { transform: 'scaleX(1)', opacity: 1 },
        { transform: `scaleX(${share})`, opacity: 0 },
      ];
/**
 * Back to the part of a menu nearest what it came out of, as wide as that is and as high as one row; from as far as it
 * had `grown`, for one closed as it opens. `by` cuts what is inside its line.
 */
export function foldFrames31(menu: Box31, from: Box31, round: number, grown = 1, by = 0): Keyframe[] {
  const width = Math.min(Math.max(from.width, FOLDED), menu.width);
  const height = Math.min(FOLDED, menu.height);
  const near = (at: number, size: number, start: number, room: number) =>
    Math.max(start, Math.min(at + size / 2, start + room));
  const to = {
    left: Math.min(
      Math.max(menu.left, near(from.left, from.width, menu.left, menu.width) - width / 2),
      menu.left + menu.width - width,
    ),
    top: Math.min(
      Math.max(menu.top, near(from.top, from.height, menu.top, menu.height) - height / 2),
      menu.top + menu.height - height,
    ),
    width,
    height,
  };
  const between = (a: number, b: number) => a + (b - a) * grown;
  const seen = {
    left: between(from.left, menu.left),
    top: between(from.top, menu.top),
    width: between(from.width, menu.width),
    height: between(from.height, menu.height),
  };
  return [{ clipPath: cutTo31(menu, seen, round, by) }, { clipPath: cutTo31(menu, to, round, by) }];
}
const FOLDED = 28;
/** How long a menu's words are seen in it as it goes back, in ms. */
const WORDS_GO = 90;
const ROW_LOOK = [
  'font',
  'letterSpacing',
  'color',
  'display',
  'alignItems',
  'justifyContent',
  'padding',
  'border',
  'borderRadius',
] as const;
/**
 * What a menu's rows say, where they say it: its icons and its words as they are drawn, for paint alone. In a closed root
 * of its own, so nothing reads them, finds them or presses them.
 */
function drawnRows31(menu: HTMLElement, box: DOMRect, into: HTMLElement): HTMLElement {
  const drawn = menu.ownerDocument.createElement('span');
  Object.assign(drawn.style, { position: 'absolute', inset: '0', zIndex: '1' });
  for (const part of menu.querySelectorAll<HTMLElement | SVGElement>(
    'button :is(svg, .motionui-visual, span)',
  )) {
    const icon = part.localName === 'svg';
    if (!icon && ![...part.childNodes].some((one) => one.nodeType === 3 && one.textContent?.trim())) continue;
    const at = part.getBoundingClientRect();
    const seen = getComputedStyle(part);
    const copy = icon ? (part.cloneNode(true) as SVGElement) : menu.ownerDocument.createElement('span');
    if (!icon) copy.textContent = part.textContent;
    const look: readonly (typeof ROW_LOOK)[number][] = icon ? ['color'] : ROW_LOOK;
    const row = part.closest('button');
    Object.assign(copy.style, Object.fromEntries(look.map((name) => [name, seen[name]])), {
      position: 'absolute',
      boxSizing: 'border-box',
      left: `${String(at.left - box.left)}px`,
      top: `${String(at.top - box.top)}px`,
      // A little over, or a line that just fits its own box may break here.
      width: `${String(at.width + (icon ? 0 : 1))}px`,
      height: `${String(at.height)}px`,
      // A choice that cannot be made now is dim.
      opacity: row ? getComputedStyle(row).opacity : '1',
    });
    drawn.append(copy);
  }
  into.attachShadow({ mode: 'closed' }).append(drawn);
  return drawn;
}
const exiting = new WeakMap<Document, Animation>();
/**
 * An inert exit, never another menu or a second set of focusable controls: the menu's own box, folded back towards what it
 * came out of, with what its rows say fading in it.
 */
export function leaveChoiceMenu30(node: HTMLElement, from: Box31, grown = 1) {
  const doc = node.ownerDocument,
    win = doc.defaultView;
  if (
    !win ||
    doc.documentElement.dataset['consoleMotion30'] !== 'on' ||
    doc.documentElement.dataset['consolePointer30'] !== 'yes' ||
    !showQuiet()
  )
    return;
  exiting.get(doc)?.cancel();
  const box = node.getBoundingClientRect(),
    style = win.getComputedStyle(node),
    paint = doc.createElement('span');
  paint.setAttribute('aria-hidden', 'true');
  paint.inert = true;
  paint.dataset['consoleChoiceExit'] = '';
  Object.assign(paint.style, {
    position: 'fixed',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    background: style.backgroundColor,
    border: style.border,
    borderRadius: style.borderRadius,
    boxShadow: style.boxShadow,
    pointerEvents: 'none',
    zIndex: '50',
  });
  // Its line goes round whatever it is cut to, as growMenu31's: a ground in the line's colour and, on it, its own cut
  // inside the line. Both are drawn by the one part (ui/answers31.css); its words are over them, and cut with it.
  const line = parseFloat(style.borderTopWidth);
  paint.style.setProperty('--fold-line31', style.borderTopColor);
  paint.style.setProperty('--fold-ground31', style.backgroundColor);
  paint.style.setProperty('--fold-edge31', `-${String(line)}px`);
  // From inside its line: that is a border of the part they are placed in.
  const words = drawnRows31(node, new DOMRect(box.left + line, box.top + line, box.width, box.height), paint);
  doc.body.append(paint);
  const wordsGo = words.animate([{ opacity: grown }, { opacity: 0 }], {
    duration: WORDS_GO,
    easing: CONSOLE_LINEAR30,
    fill: 'forwards',
  });
  const plan = { duration: ANSWERS31.fold, easing: MORPH31, fill: 'forwards' as const };
  const folds = (by: number) => foldFrames31(box, from, parseFloat(style.borderTopLeftRadius), grown, by);
  const animation = paint.animate(folds(0), plan);
  const ground = paint.animate(folds(line), { ...plan, pseudoElement: '::after' });
  const fade = paint.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], {
    ...plan,
    easing: CONSOLE_LINEAR30,
  });
  trackConsoleAnimation30(animation);
  trackConsoleAnimation30(fade);
  exiting.set(doc, animation);
  const cancel = () => {
    if (
      doc.hidden ||
      doc.documentElement.dataset['consoleMotion30'] !== 'on' ||
      doc.documentElement.dataset['consolePointer30'] !== 'yes'
    )
      animation.cancel();
  };
  const observer = new MutationObserver(cancel);
  observer.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-console-motion30', 'data-console-pointer30'],
  });
  doc.addEventListener('visibilitychange', cancel);
  const remove = () => {
    observer.disconnect();
    doc.removeEventListener('visibilitychange', cancel);
    // All of it stops, or its parts would play on unseen after Off.
    for (const part of [animation, ground, fade, wordsGo]) part.cancel();
    paint.remove();
    if (exiting.get(doc) === animation) exiting.delete(doc);
  };
  animation.onfinish = remove;
  animation.oncancel = remove;
}

export const toggleSquashFrames30 = (startX = 1, startY = 1): Keyframe[] =>
  toggleFrames30(0, startX, startY).map((frame) => ({
    ...frame,
    transform: String(frame['transform']).replace(/^translateX\([^)]*\) /u, ''),
  }));

import { groundAside31 } from '../../motion/console/console-choice-motion';
import { CONSOLE_LINEAR30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { inset31 } from '../../motion/showpieces/cut';
import './goo-menu.css';

/*
 * A plus menu's opening (alpha.31, the owner's twenty, 5): the choices bud out of the button like drops of liquid, part
 * from it and run together into the menu. Only a plain layer behind the choices is drawn through the filter, for as
 * long as the opening takes; the words and icons stand over it, sharp, and each choice can be pressed where it will be
 * from the first frame.
 */
export const GOO31 = { ms: 300, apart: 15, words: 130, line: 80 } as const;

interface Box31 {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** One drop: the room of a choice in the menu (they meet, and the first and last reach its ends), and its way there. */
export interface Drop31 extends Box31 {
  /** From the button, as a drop of its own size, to where the choice stands. */
  dx: number;
  dy: number;
  small: { x: number; y: number };
  delay: number;
}
const DROP = 24;

/** The drops for a menu's choices, in the menu's own coordinates; `from` is where on the button they come out. */
export function dropsOf31(
  menu: Pick<Box31, 'width' | 'height'>,
  choices: readonly Box31[],
  from: { x: number; y: number },
): Drop31[] {
  return choices.map((choice, i) => {
    const before = choices[i - 1];
    const after = choices[i + 1];
    const top = before ? (before.top + before.height + choice.top) / 2 : 0;
    const bottom = after ? (choice.top + choice.height + after.top) / 2 : menu.height;
    const height = bottom - top;
    return {
      left: 0,
      top,
      width: menu.width,
      height,
      dx: from.x - menu.width / 2,
      dy: from.y - (top + height / 2),
      small: { x: DROP / menu.width, y: DROP / height },
      delay: i * GOO31.apart,
    };
  });
}

let nth = 0;

/**
 * The filter, in the page only while a menu buds: what is soft at the drops' edges is cut to one liquid outline, drawn
 * in the menu's own edge colour, so that they are seen on a ground as dark as they are.
 */
function filter(doc: Document, id: string, edge: string): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const make = (name: string, says: Record<string, string>, ...inner: Element[]) => {
    const node = doc.createElementNS(NS, name);
    for (const [key, value] of Object.entries(says)) node.setAttribute(key, value);
    node.append(...inner);
    return node;
  };
  return make(
    'svg',
    { width: '0', height: '0' },
    make(
      'filter',
      { id, x: '-15%', y: '-10%', width: '130%', height: '120%', 'color-interpolation-filters': 'sRGB' },
      make('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: '6', result: 'soft' }),
      make('feColorMatrix', {
        in: 'soft',
        values: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10',
        result: 'liquid',
      }),
      make('feMorphology', { in: 'liquid', operator: 'dilate', radius: '1', result: 'wider' }),
      make('feFlood', { 'flood-color': edge }),
      make('feComposite', { in2: 'wider', operator: 'in' }),
      make('feComposite', { in: 'liquid', operator: 'over' }),
    ),
  ) as SVGSVGElement;
}

/**
 * Open `menu` out of the button at `from` (both as they stand in the window). `face` is given the menu's own paint and
 * stands in for its background, which the drops turn into. The first animation is the face's: with it, all is done.
 */
export function budMenu31(
  menu: HTMLElement,
  face: HTMLElement,
  from: Box31,
): { animations: Animation[]; restore: () => void } {
  const doc = menu.ownerDocument;
  const { backgroundColor, border, borderRadius, boxShadow } = getComputedStyle(menu);
  Object.assign(face.style, {
    display: 'block',
    position: 'absolute',
    inset: '-1px',
    pointerEvents: 'none',
    zIndex: '-1',
    backgroundColor,
    border,
    borderRadius,
    boxShadow,
  });
  const groundBack = groundAside31(menu);
  const at = menu.getBoundingClientRect();
  const rows = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  const place = (node: Element): Box31 => {
    const box = node.getBoundingClientRect();
    return { left: box.left - at.left, top: box.top - at.top, width: box.width, height: box.height };
  };
  const edge = from.top + from.height - at.top;
  const source = { x: from.left + from.width / 2 - at.left, y: edge - DROP / 4 };
  const id = `goo31-${String(++nth)}`;
  const layer = doc.createElement('span');
  layer.setAttribute('data-goo31', '');
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  // Nothing of it is drawn over the button: the drops come out from under its lower edge.
  layer.style.clipPath = `inset(${String(edge)}px -24px -24px)`;
  const liquid = doc.createElement('span');
  liquid.style.filter = `url(#${id})`;
  layer.append(filter(doc, id, doc.defaultView?.getComputedStyle(face).borderTopColor ?? 'gray'), liquid);
  const moves: Animation[] = [];
  const drop = (box: Box31, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const node = doc.createElement('i');
    Object.assign(node.style, {
      left: `${String(box.left)}px`,
      top: `${String(box.top)}px`,
      width: `${String(box.width)}px`,
      height: `${String(box.height)}px`,
      background: face.style.backgroundColor,
    });
    liquid.append(node);
    moves.push(node.animate(frames, { fill: 'both', ...options }));
  };
  const drops = dropsOf31({ width: at.width, height: at.height }, rows.map(place), source);
  // What stays at the button's edge a moment, so that the drops part from it and not from nothing.
  drop(
    { left: source.x - 17, top: edge - 12, width: 34, height: 24 },
    [
      { transform: 'scale(.4)' },
      { transform: 'none', offset: 0.3 },
      { transform: 'scale(.7, .5)', offset: 0.6 },
      { transform: 'scale(0)' },
    ],
    { duration: GOO31.ms - 40, easing: CONSOLE_LINEAR30 },
  );
  for (const one of drops) {
    const small = `scale(${String(one.small.x)}, ${String(one.small.y)})`;
    drop(
      one,
      [
        { transform: `translate(${String(one.dx)}px, ${String(one.dy)}px) ${small}`, easing: CONSOLE_OUT30 },
        {
          transform: `translate(${String(one.dx * 0.6)}px, 0px) scale(${String(one.small.x * 2.6)}, ${String(Math.min(1, one.small.y * 1.4))})`,
          offset: 0.42,
          easing: CONSOLE_OUT30,
        },
        { transform: 'none' },
      ],
      { duration: GOO31.ms - one.delay, delay: one.delay, easing: CONSOLE_LINEAR30 },
    );
  }
  menu.prepend(layer);
  // Its outline runs a little outside the menu: cut to the menu as that comes, so that no edge is ever drawn twice.
  const inside = { width: menu.clientWidth, height: menu.clientHeight };
  const cut = (out: number) => inset31(inside, [edge, out, out, out]);
  moves.push(
    layer.animate(
      [
        { clipPath: cut(-24) },
        { clipPath: cut(-6), offset: 0.76 },
        { clipPath: cut(0), offset: 0.9 },
        { clipPath: cut(0) },
      ],
      { duration: GOO31.ms, easing: CONSOLE_LINEAR30, fill: 'both' },
    ),
  );
  // Each choice shows as its drop reaches its words: where it stands, so pressed there it is chosen from the first frame.
  rows.forEach((row, i) => {
    const options: KeyframeAnimationOptions = {
      duration: GOO31.words,
      delay: Math.min(GOO31.ms - GOO31.words, 140 + i * 8),
      easing: CONSOLE_OUT30,
      fill: 'backwards',
    };
    moves.push(row.animate([{ opacity: 0 }, { opacity: 1 }], options));
    for (const words of row.querySelectorAll('.motionui-visual'))
      moves.push(words.animate([{ transform: 'translateY(-10px)' }, { transform: 'none' }], options));
  });
  for (const line of menu.querySelectorAll('[role="separator"]'))
    moves.push(
      line.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: GOO31.line,
        delay: GOO31.ms - GOO31.line,
        fill: 'backwards',
      }),
    );
  // The menu's own edge and shadow come as the drops have run together.
  const own = face.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], {
    duration: GOO31.ms,
    easing: CONSOLE_LINEAR30,
  });
  const end = () => {
    for (const move of moves) move.cancel();
    layer.remove();
  };
  own.addEventListener('finish', end, { once: true });
  own.addEventListener('cancel', end, { once: true });
  return {
    animations: [own, ...moves],
    restore: () => {
      groundBack();
      face.style.display = 'none';
    },
  };
}

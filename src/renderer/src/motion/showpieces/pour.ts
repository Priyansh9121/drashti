import { onShowChanged } from '../../engine/show-changed';
import { end31, layer31, MORPH31, play31, standOver31 } from '../answers/answers';
import type { Box31 } from '../console/console-choice-motion';
import { CONSOLE_LINEAR30, CONSOLE_MOTION30 } from '../console/console-motion';
import { inset31 } from './cut';
import {
  justPressed31,
  lastPress31,
  lookOf31,
  openedBy31,
  pressStands31,
  whatOpened31,
  type Look31,
} from '../answers/press';
import { dimIn31 } from '../cards/stage';
import { paced31, watchPictures31 } from './brisk';
import { showpiece31 } from './showpiece';
import { backgroundOf, clipInside, seenOf } from '../../ui/panels/fold';
import { leave } from '../../ui/movement/motion';

/*
 * What a press opens grows out of what was pressed, and goes back into it (alpha.31, the second of the owner's nine
 * rules, 23 Dec: "expand the same element"): a dialog or a sheet out of its button, a tool's panel out of the tool's
 * button, the Library out of Library, a playlist out of its card on Today. It is the thing itself that moves, on its own
 * box: drawn small where the button is, cut to the button's shape and in the button's colour, it opens to its place.
 *
 * Nothing waits for it. It has the keyboard and is read out from its first frame, where it will stand; a press made
 * meanwhile ends the movement at once and counts for what stands in that place. What holds the screens' pictures or a
 * control of the show is neither moved nor cut: a picture lies over it, and an edge that starts at the button clears
 * that away. What is under it takes every press itself, as if nothing lay there.
 */
export const POUR31 = {
  open: 340,
  /** A card into its whole page: farther to go. */
  page: 420,
  /** Its words by then: later they would stand across the page's own. */
  words: 90,
  fold: CONSOLE_MOTION30.handoff,
  /** How long after a press what opens is still that press's. A window's first dialog of a kind is read from the disk. */
  within: 1500,
  /** The least part of its size it is drawn at: from a pointer's place, a point would be nothing at all. */
  least: 0.12,
  /** What a dialog's shadow needs outside its box. */
  shade: 64,
  /** What is copied to fold away, at most: more would hold the window up. */
  most: 2500,
} as const;

/** The show's own controls and the screens' pictures. A picture on a card to choose from (a colour's) is none of them. */
const HELD =
  '[data-show-control], [data-a11y-picture]:not([role="radio"] *), [data-live-preview], [data-slide-id]';
export const heldIn31 = (node: Element): boolean => node.matches(HELD) || node.querySelector(HELD) !== null;

/**
 * From a button's place to a panel's, as the panel's own frames: drawn at one size both ways, so nothing in it is
 * squashed, just large enough to fill the button, and cut to the button's shape.
 */
export function pourFrames31(from: Box31, to: Box31, corner: { from: number; to: number }): Keyframe[] {
  const size = Math.min(1, Math.max(from.width / to.width, from.height / to.height, POUR31.least));
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  const side = (whole: number, seen: number) => Math.max(0, (whole - seen / size) / 2);
  const [down, across] = [side(to.height, from.height), side(to.width, from.width)];
  const { shade } = POUR31;
  return [
    {
      transform: `translate(${String(x)}px, ${String(y)}px) scale(${String(size)})`,
      clipPath: inset31(to, [down, across, down, across], `${String(corner.from / size)}px`),
    },
    {
      transform: 'translate(0px, 0px) scale(1)',
      clipPath: inset31(to, [-shade, -shade, -shade, -shade], `${String(corner.to)}px`),
    },
  ];
}
type Pair31 = readonly [across: number, down: number];
/** The part of `to` nearest to `from`, as large as that is: where a page starts to be uncovered. */
export function nearest31(from: Box31, to: Box31): Box31 {
  const width = Math.min(from.width, to.width);
  const height = Math.min(from.height, to.height);
  return {
    left: Math.min(Math.max(from.left, to.left), to.left + to.width - width),
    top: Math.min(Math.max(from.top, to.top), to.top + to.height - height),
    width,
    height,
  };
}
/** What of `to` is seen, `done` (0 to 1) of the way from the button. */
const between31 = (from: Box31, to: Box31, done: number): Box31 => {
  const at = (side: keyof Box31) => from[side] + (to[side] - from[side]) * done;
  return { left: at('left'), top: at('top'), width: at('width'), height: at('height') };
};
/**
 * What lies over a page, cleared away from the part nearest the button outwards: the picture's own frames. All of it but
 * for a round place whose rim is soft, and it fades as it goes: a hard edge ran upright through the words it crossed,
 * however faint (Timers, 23 Dec). Its size is said in shares of the page too: a panel that gets its rows a moment after it
 * opened is covered whole.
 */
export function clearFrames31(from: Box31, to: Box31): Keyframe[] {
  const start = nearest31(from, to);
  /** Where the round place is, in px, and how large: a share of the page and px. */
  const place = ([x, y]: Pair31, share: number, [across, down]: Pair31, opacity: number): Keyframe => {
    const long = (px: number) => `calc(${String(share)}% + ${px.toFixed(2)}px)`;
    return {
      maskImage: 'radial-gradient(closest-side, #000 70%, transparent), linear-gradient(#000, #000)',
      maskRepeat: 'no-repeat',
      maskComposite: 'exclude',
      maskPosition: `${x.toFixed(2)}px ${y.toFixed(2)}px, 0px 0px`,
      maskSize: `${long(across)} ${long(down)}, 100% 100%`,
      opacity,
    };
  };
  return [
    place([start.left - to.left, start.top - to.top], 0, [start.width, start.height], 1),
    // Five times the page, round its middle: its rim too is past the corners.
    place([-2 * to.width, -2 * to.height], 500, [0, 0], 0),
  ];
}
/** Nothing it came out of is known (the menu bar's choice): a dialog rises to its size, a sheet comes in from its side. */
export const risingFrames31 = (side: boolean): Keyframe[] =>
  side
    ? [{ transform: 'translateX(100%)' }, { transform: 'translateX(0%)' }]
    : [
        { transform: 'translateY(24px) scale(0.9)', opacity: 0 },
        { opacity: 1, offset: 0.4 },
        { transform: 'translateY(0px) scale(1)', opacity: 1 },
      ];

const NOTHING = /^(?:transparent|rgba\([^)]*, 0\))$/u;
/** What is on its way in, and how to end it now. */
const pouring = new WeakMap<Element, () => void>();

/** What is told to hold what lies over it: how it was placed before, and how many lie there. */
const holding = new WeakMap<Element, { was: string; layers: number }>();

/** The button's face over what grows out of it, going as that opens; over a page, the page's own ground, cleared away. */
function faceOver31(
  node: HTMLElement,
  background: string,
  frames: Keyframe[],
  time: KeyframeAnimationOptions,
  gone?: () => void,
) {
  const face = layer31('pour', node);
  Object.assign(face.style, {
    position: 'absolute',
    inset: '0',
    margin: '0',
    zIndex: '3',
    borderRadius: 'inherit',
    background,
  });
  // What moves holds what is laid over it; a page that stays must be told to, for as long as anything lies there.
  const holds =
    holding.get(node) ??
    (getComputedStyle(node).position === 'static' ? { was: node.style.position, layers: 0 } : null);
  if (holds) {
    holds.layers += 1;
    holding.set(node, holds);
    node.style.position = 'relative';
  }
  // First, not last: under all but its last part a panel keeps a gap, and it would be 8 px taller for as long.
  node.prepend(face);
  const goes = play31(face, frames, { fill: 'forwards', ...time }, () => {
    face.remove();
    gone?.();
    if (!holds) return;
    holds.layers -= 1;
    if (holds.layers > 0) return;
    holding.delete(node);
    node.style.position = holds.was;
  });
  return { face, goes };
}
/** The page's own ground over the page, cleared away by a moving edge; gone at once when something goes live. */
function clearOver31(page: HTMLElement, frames: Keyframe[], duration: number, gone?: () => void): void {
  const time = { duration, easing: MORPH31 };
  const { goes: clears } = faceOver31(page, backgroundOf(page), frames, time, gone);
  watchPictures31(clears);
  const end = () => end31(clears);
  const unhear = onShowChanged(end);
  const over = () => {
    unhear();
    if (pouring.get(page) === end) pouring.delete(page);
  };
  pouring.set(page, end);
  clears.addEventListener('finish', over, { once: true });
  clears.addEventListener('cancel', over, { once: true });
}
/**
 * A tab's page is uncovered by an edge that goes the way of the tabs (the fifth of the nine rules: reveal with masks),
 * in place of a fade. False where it is not to move now. `from`: more than 0 where the page is one farther on.
 */
export function wipeIn31(page: HTMLElement, from: number): boolean {
  if (!showpiece31()) return false;
  pouring.get(page)?.();
  const gone = from > 0 ? 'inset(0px 100% 0px 0px)' : 'inset(0px 0px 0px 100%)';
  clearOver31(page, [{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: gone }], paced31(POUR31.open));
  return true;
}
/** The parts of a list, at its own commas. */
const listed = (list: string): string[] =>
  (list.match(/(?:[^,(]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/gu) ?? []).map((part) => part.trim());
/**
 * What a button is made of, as the ground of what grows out of it: its metal or enamel, as wide and from where it is drawn
 * on the button. The lights on a key (its round gradients) stay with the key: they are as large as what they lie on, and
 * on a page the key's gloss was a white arc across it. Null for a button of nothing.
 */
export function faceOf31({ face, fit, place, ground }: Pick<Look31, 'face' | 'fit' | 'place' | 'ground'>) {
  const [fits, places] = [listed(fit), listed(place)];
  const parts = listed(face).flatMap((part, i) =>
    /^(?:none$|radial-gradient)/u.test(part)
      ? []
      : [`${part} ${places[i % places.length] ?? '0% 0%'} / ${fits[i % fits.length] ?? 'auto'}`],
  );
  if (parts.length === 0) return NOTHING.test(ground) ? null : ground;
  return `${parts.join(', ')} ${ground}`;
}

/**
 * A press while something opens is a press in its place, wherever it is drawn just now: it is there at once, and the
 * press counts. And it takes none where it is only drawn on its way: a tool that passed over Calendar took Calendar's
 * press, and once its own Countdown button had it (23 Dec). No press is ever lost.
 */
function catchPresses31(node: HTMLElement, end: () => void, grew: () => void): () => void {
  const doc = node.ownerDocument;
  const there = node.getBoundingClientRect();
  const cover = layer31('catch', node);
  cover.inert = false;
  cover.style.pointerEvents = 'auto';
  const took = node.style.pointerEvents;
  node.style.pointerEvents = 'none';
  // No farther than the panel is seen: a tool longer than its room would lie over the levels and the bar under it.
  standOver31(cover, seenOf(node));
  // Its rows came a moment later (Messages): it stands there with them, or a press on them would fall between.
  const tall = node.offsetHeight;
  const grows = new ResizeObserver(() => {
    if (node.offsetHeight !== tall) grew();
  });
  grows.observe(node);
  let held = false;
  let meant: Element | null = null;
  const win = doc.defaultView;
  /**
   * Another window came to the front with the button down. Its end may still be heard here, and then it counts; if not,
   * nothing is left lying over the panel once this window is back.
   */
  const away = () => {
    if (held) win?.addEventListener('focus', drop);
  };
  const drop = () => {
    cover.remove();
    win?.removeEventListener('blur', away);
    win?.removeEventListener('focus', drop);
  };
  win?.addEventListener('blur', away);
  const under = (event: MouseEvent) => {
    // Under every cover: a tool closed again while it opened leaves its own there for a moment.
    const covers = doc.querySelectorAll<HTMLElement>("[data-answer-layer='catch']");
    for (const each of covers) each.style.pointerEvents = 'none';
    const at = doc.elementFromPoint(event.clientX, event.clientY);
    for (const each of covers) each.style.pointerEvents = 'auto';
    return at;
  };
  /**
   * Whether what stands at this point can be dragged once the panel is there. A drag is the browser's own and cannot be
   * handed on. The panel is drawn elsewhere just now, and smaller, as much both ways: so is the point.
   */
  const drags = ({ clientX, clientY }: MouseEvent) => {
    const now = node.getBoundingClientRect();
    const size = now.width / there.width;
    const x = now.left + (clientX - there.left) * size;
    const y = now.top + (clientY - there.top) * size;
    return [...node.querySelectorAll("[draggable='true']")].some((part) => {
      const { left, top, width, height } = part.getBoundingClientRect();
      return x >= left && x < left + width && y >= top && y < top + height;
    });
  };
  cover.addEventListener('pointerdown', (event) => {
    // No click comes of another button: the cover goes with the movement, and its menu is for what stands there.
    held = event.button === 0;
    end();
    meant = under(event);
    if (!held || !slides(meant)) return;
    // A level goes with the hand from the press on, as it does when nothing lies over it.
    cover.setPointerCapture(event.pointerId);
    slideTo31(meant, event.clientX);
  });
  const over = (event: PointerEvent) => {
    if (held) {
      // Let go where nothing heard it: a level stays where the hand left it, and nothing lies here any longer.
      if (event.buttons === 0) drop();
      else if (slides(meant)) slideTo31(meant, event.clientX);
    } else if (drags(event)) end();
  };
  // Both: a hand that rests where the panel opens never moves onto it.
  for (const comes of ['pointerenter', 'pointermove'] as const) cover.addEventListener(comes, over);
  cover.addEventListener('lostpointercapture', () => {
    drop();
    if (!slides(meant)) return;
    meant.focus({ preventScroll: true });
    meant.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // What has the keyboard keeps it until the press has found its own place.
  cover.addEventListener('mousedown', (event) => event.preventDefault());
  cover.addEventListener('click', (event) => {
    const now = under(event);
    drop();
    if (!meant || !now || !(now === meant || now.contains(meant) || meant.contains(now))) return;
    // The keys held with it too: with Shift or Cmd a row is chosen beside the others.
    const { clientX, clientY, detail, shiftKey, metaKey, ctrlKey, altKey } = event;
    const keys = { shiftKey, metaKey, ctrlKey, altKey };
    now
      .closest<HTMLElement>('input, textarea, select, button, a[href], [tabindex]')
      ?.focus({ preventScroll: true });
    // It answers to the press itself, and not to its click.
    if (now instanceof HTMLSelectElement && !now.disabled) now.showPicker();
    now.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX,
        clientY,
        detail,
        ...keys,
      }),
    );
  });
  for (const gone of ['contextmenu', 'pointercancel', 'pointerleave'])
    cover.addEventListener(gone, () => {
      if (held) drop();
    });
  doc.body.append(cover);
  return () => {
    grows.disconnect();
    node.style.pointerEvents = took;
    if (!held) drop();
  };
}

const slides = (part: Element | null): part is HTMLInputElement =>
  part instanceof HTMLInputElement && part.type === 'range' && !part.disabled;
/** A slider with the hand at `x`: set there, and said as the browser says it. */
function slideTo31(field: HTMLInputElement, x: number): void {
  const box = field.getBoundingClientRect();
  const [least, most] = [Number(field.min || 0), Number(field.max || 100)];
  const part = Math.min(1, Math.max(0, (x - box.left) / Math.max(1, box.width)));
  // Past React's own note of the value, or it would think that nothing changed.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
    field,
    String(least + (most - least) * part),
  );
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

export interface PourOptions31 {
  /** A sheet at the window's side. */
  side?: boolean;
  /** With no button to come out of, it is still. */
  only?: boolean;
}
/** It is coming out of what was pressed just now, or being uncovered: it needs no other movement. */
export const pours31 = (node: HTMLElement): boolean => pouring.has(node);
/** It is taken away, though it may be opening yet: nothing of that is left lying where it stood. */
export const endPour31 = (node: HTMLElement): void => pouring.get(node)?.();
/** What the last press opened grows out of it. False: it is not to move now, and stands there. */
export function pourIn31(node: HTMLElement, options: PourOptions31 = {}): boolean {
  if (pouring.has(node)) return true;
  const last = lastPress31();
  const press = last && performance.now() - last.at < POUR31.within ? last : null;
  openedBy31(node, press);
  if (!showpiece31() || (options.only && !press) || press?.control?.closest('[data-show-control]'))
    return false;
  const to = node.getBoundingClientRect();
  if (to.width === 0 || to.height === 0) return false;
  if (heldIn31(node)) {
    if (press) clearOver31(node, clearFrames31(press.box, to), paced31(POUR31.open));
    return press !== null;
  }
  const ms = paced31(POUR31.open);
  const corner = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0;
  const frames = press
    ? pourFrames31(press.box, to, { from: press.look.round, to: corner })
    : risingFrames31(options.side ?? false);
  const end = () => end31(opens);
  /**
   * It got its rows, which may hold the show's own keys (Messages), and those never move: it stands in its place at once
   * and every press on it is its own. What is drawn on its column's ground has no edge that would jump, and is only
   * uncovered from there on, by the end it had: from what was seen of it, where the button's face goes on going. All is
   * asked before anything is changed, or the window would work its styles out again at each question.
   */
  let stays = false;
  const grew = () => {
    const at = Number(opens.currentTime ?? ms);
    if (bare && press && at < ms) {
      const seen = between31(press.box, to, opens.effect?.getComputedTiming().progress ?? 1);
      const now = { left: to.left, top: to.top, width: node.offsetWidth, height: node.offsetHeight };
      stays = true;
      clearOver31(node, clearFrames31(seen, now), ms - at, () => {
        if (slab) end31(slab.goes);
      });
      const sides = [
        seen.top - now.top,
        now.left + now.width - seen.left - seen.width,
        now.top + now.height - seen.top - seen.height,
        seen.left - now.left,
      ];
      if (slab) slab.face.style.inset = sides.map((side) => `${String(side)}px`).join(' ');
    }
    end();
  };
  const uncatch = catchPresses31(node, end, grew);
  // What is drawn on its column's ground brings that ground along, or its words would cross what is under it.
  const { backgroundColor, boxShadow } = node.style;
  const bare = NOTHING.test(getComputedStyle(node).backgroundColor);
  if (bare) {
    node.style.backgroundColor = backgroundOf(node);
    node.style.boxShadow = 'var(--shadow-overlay)';
  }
  const ground = press && faceOf31(press.look);
  const slab = ground
    ? faceOver31(node, ground, [{ opacity: 1 }, { opacity: 0 }], {
        duration: ms * 0.4,
        easing: CONSOLE_LINEAR30,
      })
    : null;
  const inside = [...node.children].filter((part) => !part.hasAttribute('data-answer-layer'));
  const fades = inside.map((part) =>
    play31(
      part,
      [{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }],
      {
        duration: ms,
        easing: CONSOLE_LINEAR30,
      },
    ),
  );
  const opens = play31(node, frames, { duration: ms, easing: MORPH31 }, () => {
    unhear();
    if (pouring.get(node) === end) pouring.delete(node);
    uncatch();
    if (bare) Object.assign(node.style, { backgroundColor, boxShadow });
    if (slab && !stays) end31(slab.goes);
    for (const fade of fades) end31(fade);
  });
  watchPictures31(opens);
  // Something goes live while it opens: it is there.
  const unhear = onShowChanged(end);
  pouring.set(node, end);
  return true;
}

/** Plays a leaving copy of a dialog (ui/movement/motion.ts, leave) back into what it came out of. */
export type Folding31 = (copy: HTMLElement, gone: () => void) => void;
/**
 * How a closing dialog, or a page, goes back into the button it came out of: null where it is not to move now. Asked
 * while it is still on the page. `panel` is found in the copy by its place among the parts. A page has no other way to
 * go; a dialog whose button has gone sinks where it stands.
 */
export function foldsBack31(
  node: HTMLElement,
  panel: HTMLElement,
  into: 'its own button' | 'any' = 'any',
): Folding31 | null {
  // Gone with a change of mode, or once a long task is done, it is no answer to a press: nothing folds away by itself.
  if (!showpiece31() || !justPressed31()) return null;
  if (heldIn31(panel) || panel.querySelectorAll('*').length > POUR31.most) return null;
  const to = panel.getBoundingClientRect();
  if (to.width === 0 || to.height === 0) return null;
  const press = whatOpened31(panel);
  const page = into === 'its own button';
  // Library's own button stands there again in the frame the Library goes in.
  const home = press && (pressStands31(press)?.box ?? (page ? press.box : null));
  if (page && !home) return null;
  const corner = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0;
  const [first, last] =
    press && home
      ? pourFrames31(home, to, { from: press.look.round, to: corner })
      : risingFrames31(false).filter((frame) => frame['transform'] !== undefined);
  const nth = [node, ...node.querySelectorAll('*')].indexOf(panel);
  return (copy, gone) => {
    const paper = [copy, ...copy.querySelectorAll<HTMLElement>('*')][nth];
    if (!paper || !first || !last) {
      gone();
      return;
    }
    const plan = { duration: POUR31.fold, fill: 'both' as const };
    play31(paper, [last, first], { ...plan, easing: MORPH31 }, gone);
    play31(paper, [{ opacity: 1 }, { opacity: 1, offset: home ? 0.6 : 0.1 }, { opacity: 0 }], {
      ...plan,
      easing: CONSOLE_LINEAR30,
    });
    for (const part of paper.children)
      play31(part, [{ opacity: 1 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], {
        ...plan,
        easing: CONSOLE_LINEAR30,
      });
    for (const dim of copy.querySelectorAll<HTMLElement>('[data-dim31]')) {
      const fades = copy.ownerDocument.createElement('span');
      Object.assign(fades.style, { position: 'absolute', inset: '0' });
      dimIn31(fades, dim);
      dim.replaceWith(fades);
      play31(fades, [{ opacity: 1 }, { opacity: 0 }], { ...plan, easing: CONSOLE_LINEAR30 });
    }
  };
}

/** A tool's panel goes back into the tool's own button. Called as the button is pressed, before the panel is taken away. */
export function foldTool31(): void {
  if (!showpiece31()) return;
  const body = document.querySelector<HTMLElement>("[data-testid='tool-drawer'] [data-tool-body]");
  const folds = body && foldsBack31(body, body, 'its own button');
  if (body && folds) leave(body, 'sheet', { clip: 'none', background: backgroundOf(body) }, undefined, folds);
}
/** A tool's panel out of the tool's own button (motion/operator/operator-bindings.ts, as the panel comes on the page). */
export function pourTool31(body: HTMLElement): void {
  const by = lastPress31()?.control;
  if (by?.matches("[data-testid^='tool-rail-'], [aria-controls]")) pourIn31(body, { only: true });
}

/**
 * A card's copy stands outside Today, and Today's width is what a card's measures and its layouts in a narrow window go by
 * (its container, operator/today/layout-today.css): without it the picture took its share of the whole window, and the words
 * were a letter or two wide. The frame that stands for Today round the copy is made as wide, and draws nothing.
 */
export function asWide31(copy: HTMLElement, today: Element): void {
  const frame = copy.parentElement?.closest<HTMLElement>('[data-today]');
  if (!frame) return;
  const { container, width, padding } = getComputedStyle(today);
  Object.assign(frame.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    height: '0',
    boxSizing: 'border-box',
  });
  Object.assign(frame.style, { container, width, padding });
  frame.style.setProperty('display', 'block', 'important');
}

/** What a part is painted with; and where it lies, for one laid over the others. */
const PAINT31 = ['color', 'border-color', 'border-radius', 'box-shadow', 'background-color'].concat(
  ['image', 'size', 'position', 'repeat', 'origin', 'clip'].map((of) => `background-${of}`),
);
const LAID31 = ['position', 'inset', 'width', 'height', 'display', 'overflow', 'opacity', 'z-index'];
/**
 * A card's copy looks as the card does at that moment, each part of it. A key's rules ask for the window's <body>, which a
 * copy has not round it: it came without its metal, its rim and its depth, and the soft light laid over a card stood in
 * the row with its words and pushed them aside. Read all at once and then written, so the window is styled once.
 */
export function asItWas31(copy: HTMLElement, card: Element): void {
  const parts = [copy, ...copy.querySelectorAll<HTMLElement>('*')];
  const read = (part: Element) => {
    const style = getComputedStyle(part);
    return [...PAINT31, ...LAID31].map((name): [string, string] => [name, style.getPropertyValue(name)]);
  };
  const were = [card, ...card.querySelectorAll('*')].map(read);
  const are = parts.map(read);
  parts.forEach((part, i) => {
    const other = new Map(were[i]?.filter(([, was], n) => was !== are[i]?.[n]?.[1]));
    // The copy itself is placed by ui/movement/motion.ts, and cut at its box: a key's rim and what it stands on are outside that.
    const laid = part !== copy && other.has('position');
    for (const [name, was] of other)
      if (laid || PAINT31.includes(name)) {
        part.style.transition = 'none';
        part.style.setProperty(name, was);
      }
  });
  copy.style.overflow = 'visible';
}

/** A card's own words, on its buttons too (operator/today/Today.tsx); those on its picture are the picture's. */
const WORDS31 = 'p, .today-thumb + span, [data-console-label]';
/**
 * A card on Today opens into its playlist: that stands there whole from the first frame, and the card, words and picture,
 * grows from its own place to the middle of it and goes. It is a picture, and every press is the playlist's own. Today
 * leaves none of its own: a copy of all of it came out as an empty slab over the playlist's name (23 Dec).
 */
export function openCard31(open: () => Promise<void>): Promise<void> {
  const card = lastPress31()?.control?.closest<HTMLElement>('.today-card, .today-tile');
  const page = card?.closest<HTMLElement>('[data-today-place]');
  const today = card?.closest<HTMLElement>('[data-today]');
  if (!card || !page || !today || !showpiece31()) return open();
  const box = card.getBoundingClientRect();
  const to = page.getBoundingClientRect();
  const clip = clipInside(to, { width: innerWidth, height: innerHeight });
  const plan = { duration: paced31(POUR31.page), fill: 'forwards' as const };
  leave(card, 'sheet', { clip, background: lookOf31(card).ground }, undefined, (copy, gone) => {
    asWide31(copy, today);
    asItWas31(copy, card);
    const size = Math.min(to.width / box.width, to.height / box.height, 2.4);
    const x = to.left + to.width / 2 - box.left - box.width / 2;
    const y = to.top + to.height / 2 - box.top - box.height / 2;
    const grown = `translate(${String(x)}px, ${String(y)}px) scale(${String(size)})`;
    play31(
      copy,
      [{ transform: 'translate(0px, 0px) scale(1)' }, { transform: grown }],
      { ...plan, easing: MORPH31 },
      gone,
    );
    play31(
      copy,
      [{ opacity: 1 }, { opacity: 0.9, offset: 0.1 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }],
      { ...plan, easing: CONSOLE_LINEAR30 },
    );
    for (const words of copy.querySelectorAll(WORDS31))
      play31(words, [{ opacity: 1 }, { opacity: 0 }], {
        ...plan,
        duration: POUR31.words,
        easing: CONSOLE_LINEAR30,
      });
  });
  return open();
}

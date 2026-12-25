import {
  ANSWERS31,
  byKey31,
  channels31,
  drawTick31,
  end31,
  isTick31,
  layer31,
  MORPH31,
  moving31,
  play31,
  standOver31,
} from '../answers/answers';
import { CONSOLE_LINEAR30, CONSOLE_OUT30 } from '../console/console-motion';
import { inset31, type Sides31 } from '../showpieces/cut';

/*
 * A notice opens out of a pill round its icon and folds back into it (alpha.31, the owner's twenty small movements).
 * Its frame, its room and what is pressed in it hold still from the first frame: what opens is a face of its own behind
 * them, and only words that take no pointer travel.
 */
const coming = new WeakMap<Element, Animation>();
const mine = new WeakSet<Element>();
/** The notices that open from their pill: the operator's own layer passes them by (motion/operator/operator-bindings.ts). */
export const isPillNotice31 = (node: Element): boolean => mine.has(node);

/** What opens with whatever it says in it already: a dialog, a tab's page, a tool. */
const PLACES = "[role='dialog'], [role='alertdialog'], [role='tabpanel'], [data-tool-body]";
/** Each with its id then: one tab's page takes the place of another in the same element, under its own. */
const open = new WeakMap<Element, string>();
/** It is in sight now (usePlace31): a notice that comes into it from here on is news. */
export function settlePlace31(place: Element): void {
  open.set(place, place.id);
}
/** Said as its place opens: it is there with it, and only the place arrives. */
export function cameWithItsPlace31(node: Element): boolean {
  for (let at = node.closest(PLACES); at; at = at.parentElement?.closest(PLACES) ?? null)
    if (open.get(at) !== at.id) return true;
  return false;
}

/** The round place about a notice's icon that it opens from: as high as the icon and the room above it, twice. */
export function pillAt31(
  box: { width: number; height: number },
  icon: { left: number; top: number; width: number; height: number },
): { top: number; right: number; bottom: number; left: number; round: number } {
  const round = Math.min(icon.width / 2 + 8, box.height / 2);
  const middle = Math.max(round, Math.min(icon.top + icon.height / 2, box.height - round));
  const from = icon.left + icon.width / 2 - round;
  const start = from < 4 ? 0 : from;
  return {
    top: middle - round,
    bottom: box.height - middle - round,
    left: start,
    right: Math.max(0, box.width - start - 2 * round),
    round,
  };
}
/** The same about a button it opens out of: the button, with a little room round it. */
export function pillRound31(
  box: { width: number; height: number },
  key: { left: number; top: number; width: number; height: number },
): { top: number; right: number; bottom: number; left: number; round: number } {
  const room = 4;
  const top = Math.max(0, key.top - room);
  const bottom = Math.max(0, box.height - key.top - key.height - room);
  return {
    top,
    right: Math.max(0, box.width - key.left - key.width - room),
    bottom,
    left: Math.max(0, key.left - room),
    round: Math.min(12, (box.height - top - bottom) / 2),
  };
}
const LINES = ['Top', 'Right', 'Bottom', 'Left'] as const;
/** The pill, and the whole notice, as cuts of its face; and as cuts of its ground, inside its line. */
function cuts(
  node: HTMLElement,
  box: DOMRect,
  seen: CSSStyleDeclaration,
  key: Element | null = null,
): Record<'face' | 'ground', [pill: string, whole: string]> {
  // One without an icon of its own opens from its beginning, never from the ✕ at its end.
  const icon = key ?? node.querySelector(':scope > svg');
  const at = icon?.getBoundingClientRect() ?? new DOMRect(box.left + 8, box.top + box.height / 2 - 8, 16, 16);
  const pill = (key ? pillRound31 : pillAt31)(box, {
    left: at.left - box.left,
    top: at.top - box.top,
    width: at.width,
    height: at.height,
  });
  const lines = LINES.map((side) => parseFloat(seen[`border${side}Width`]));
  const cut = (sides: Sides31, round: number, [top = 0, right = 0, bottom = 0, left = 0]: number[]) => {
    const less = (by: number) => `${String(Math.max(0, round - by))}px`;
    return inset31(
      box,
      [sides[0] + top, sides[1] + right, sides[2] + bottom, sides[3] + left],
      `${less(left)} ${less(right)} ${less(right)} ${less(left)} / ${less(top)}`,
    );
  };
  const both = (inside: number[]): [string, string] => [
    cut([pill.top, pill.right, pill.bottom, pill.left], pill.round, inside),
    cut([0, 0, 0, 0], parseFloat(seen.borderTopLeftRadius), inside),
  ];
  return { face: both([]), ground: both(lines) };
}
/**
 * A notice's own look on another part: its line, and on it its ground, so that the line goes round whatever the two are cut
 * to. Where its ground lets what is behind it through, the line is a border of the one part.
 */
function faceOf(doc: Document, seen: CSSStyleDeclaration): { face: HTMLElement; ground: HTMLElement | null } {
  const face = doc.createElement('span');
  face.setAttribute('aria-hidden', 'true');
  face.dataset['answerFace31'] = '';
  face.style.borderRadius = seen.borderRadius;
  if (seen.backgroundImage === 'none' && channels31(seen.backgroundColor, doc)[3] === 1) {
    const ground = doc.createElement('span');
    Object.assign(ground.style, { position: 'absolute', inset: '0', background: seen.backgroundColor });
    const { borderLeftColor: edge, borderLeftWidth: wide, borderTopColor: line } = seen;
    face.style.background = `linear-gradient(90deg, ${edge} ${wide}, ${line} ${wide}), ${seen.backgroundColor}`;
    face.append(ground);
    return { face, ground };
  }
  for (const side of LINES)
    face.style[`border${side}`] =
      `${seen[`border${side}Width`]} ${seen[`border${side}Style`]} ${seen[`border${side}Color`]}`;
  face.style.background = seen.background;
  return { face, ground: null };
}
/** Its shadow, apart: it is outside what the face is cut to, and comes and goes with the whole of it. */
function shadeOf(doc: Document, seen: CSSStyleDeclaration): HTMLElement | null {
  if (seen.boxShadow === 'none') return null;
  const shade = doc.createElement('span');
  shade.setAttribute('aria-hidden', 'true');
  shade.dataset['answerFace31'] = '';
  Object.assign(shade.style, { boxShadow: seen.boxShadow, borderRadius: seen.borderRadius });
  return shade;
}
/** Held: it has a show control in it, or is in one, or the page's moves are not on. */
const still = (node: HTMLElement): boolean =>
  !node.isConnected ||
  !moving31(node.ownerDocument) ||
  node.closest('[data-show-control]') !== null ||
  node.querySelector('[data-show-control]') !== null;

/** Folded into the stack behind a newer one (notice-stack.css): only its edge shows, and nothing opens or folds there. */
const inTheBack31 = (node: HTMLElement): boolean =>
  node.dataset['stand31'] === 'behind' && getComputedStyle(node).contain.includes('size');

/** Into sight, to however solid it is: what cannot be pressed now is dim. */
const COMES: Keyframe[] = [{ opacity: 0, offset: 0 }];

/**
 * Called as a notice comes, before it is drawn. False where it does not play, and what was there before does. `key`: the
 * button in it that it is there for (the Undo line's Undo): it opens out of that, which stands there from the first frame.
 */
export function arriveNotice31(node: HTMLElement | null, key: Element | null = null): boolean {
  if (!node || still(node) || byKey31(node.ownerDocument) || cameWithItsPlace31(node)) return false;
  if (inTheBack31(node)) return false;
  const box = node.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return false;
  mine.add(node);
  const seen = getComputedStyle(node);
  const cut = cuts(node, box, seen, key);
  const { face, ground } = faceOf(node.ownerDocument, seen);
  const shade = shadeOf(node.ownerDocument, seen);
  for (const part of [face, shade])
    if (part)
      Object.assign(part.style, {
        top: `-${seen.borderTopWidth}`,
        right: `-${seen.borderRightWidth}`,
        bottom: `-${seen.borderBottomWidth}`,
        left: `-${seen.borderLeftWidth}`,
      });
  const { style } = node;
  const kept = {
    background: style.background,
    borderColor: style.borderColor,
    boxShadow: style.boxShadow,
    position: style.position,
    isolation: style.isolation,
  };
  const position = seen.position;
  Object.assign(style, {
    background: 'transparent',
    borderColor: 'transparent',
    boxShadow: 'none',
    isolation: 'isolate',
    ...(position === 'static' ? { position: 'relative' } : {}),
  });
  const parts = [...node.children];
  if (shade) node.append(shade);
  node.append(face);
  // The pill first, round the icon; then it opens.
  const frames = ([pill, whole]: [string, string]) => [
    { clipPath: pill, easing: CONSOLE_LINEAR30 },
    { clipPath: pill, offset: 0.3, easing: MORPH31 },
    { clipPath: whole },
  ];
  const plan = { duration: ANSWERS31.pill, easing: CONSOLE_LINEAR30, fill: 'forwards' as const };
  if (ground) play31(ground, frames(cut.ground), plan);
  const opens = play31(face, frames(cut.face), plan, () => {
    coming.delete(node);
    Object.assign(style, kept);
    face.remove();
    shade?.remove();
  });
  coming.set(node, opens);
  play31(face, [{ opacity: 0 }, { opacity: 1 }], { duration: ANSWERS31.pill / 5, easing: CONSOLE_LINEAR30 });
  if (shade)
    play31(shade, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], {
      duration: ANSWERS31.pill,
      easing: CONSOLE_LINEAR30,
    });
  parts.forEach((part) => {
    if (key && part.contains(key)) return;
    if (part instanceof SVGElement) {
      if (isTick31(part)) drawTick31(part);
      else
        play31(part, COMES, {
          duration: ANSWERS31.pill / 3,
          easing: CONSOLE_OUT30,
        });
      return;
    }
    // Each comes as the face gets to it. Those that can be pressed or chosen only come into sight.
    const at = part.getBoundingClientRect();
    const share = (at.left + at.width / 2 - box.left) / box.width;
    const follow = {
      duration: ANSWERS31.pill * 0.35,
      delay: ANSWERS31.pill * (0.35 + 0.3 * Math.min(1, Math.max(0, share))),
      easing: CONSOLE_OUT30,
      fill: 'backwards' as const,
    };
    const words = [part, ...part.querySelectorAll('*')].filter(
      (one) => one instanceof HTMLElement && getComputedStyle(one).pointerEvents === 'none',
    );
    // Out of its button: read from the first frame, they come only from the gap between them, never from under it.
    if (key) {
      if (words.includes(part))
        play31(part, [{ translate: '8px 0' }, { translate: '0 0' }], {
          duration: ANSWERS31.pill,
          easing: MORPH31,
        });
      return;
    }
    play31(part, COMES, follow);
    if (words.includes(part)) play31(part, [{ translate: '-12px 0' }, { translate: '0 0' }], follow);
  });
  return true;
}

/** Called as a notice goes, while it is still there. */
export function leaveNotice31(node: HTMLElement): boolean {
  // A phone's message keeps the close it was approved with, which its own evidence measures (M1-09).
  if (still(node) || node.dataset['testid'] === 'chat-pop') return false;
  const doc = node.ownerDocument;
  // Closed by a key, it is simply gone, as everything a key closes.
  if (byKey31(doc) || inTheBack31(node)) return true;
  const box = node.getBoundingClientRect();
  if (box.width === 0) return true;
  const opens = coming.get(node);
  if (opens) end31(opens);
  const seen = getComputedStyle(node);
  const cut = cuts(node, box, seen);
  const paint = layer31('notice', node);
  standOver31(paint, box);
  const { face, ground } = faceOf(doc, seen);
  const shade = shadeOf(doc, seen);
  for (const part of [shade, face])
    if (part) {
      Object.assign(part.style, { position: 'absolute', inset: '0' });
      paint.append(part);
    }
  const icon = node.querySelector(':scope > svg');
  if (icon) {
    const at = icon.getBoundingClientRect();
    const copy = icon.cloneNode(true) as SVGElement;
    // From inside its line, where that is a border of the face.
    const [left, top] = ground ? [0, 0] : [parseFloat(seen.borderLeftWidth), parseFloat(seen.borderTopWidth)];
    Object.assign(copy.style, {
      position: 'absolute',
      left: `${String(at.left - box.left - left)}px`,
      top: `${String(at.top - box.top - top)}px`,
      margin: '0',
      color: getComputedStyle(icon).color,
    });
    face.append(copy);
  }
  doc.body.append(paint);
  const plan = { duration: ANSWERS31.tuck, easing: CONSOLE_LINEAR30, fill: 'forwards' as const };
  const folds = ([pill, whole]: [string, string]) => [{ clipPath: whole }, { clipPath: pill }];
  play31(face, folds(cut.face), { ...plan, easing: MORPH31 });
  if (ground) play31(ground, folds(cut.ground), { ...plan, easing: MORPH31 });
  if (shade) play31(shade, [{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], plan);
  play31(paint, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], plan, () => paint.remove());
  return true;
}

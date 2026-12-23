import {
  ANSWERS31,
  answering31,
  drawTick31,
  end31,
  isTick31,
  layer31,
  MORPH31,
  play31,
  standOver31,
} from './answers31';
import { CONSOLE_LINEAR30, CONSOLE_OUT30 } from './console-motion30';

/*
 * A notice opens out of a pill round its icon and folds back into it (alpha.31, the owner's twenty small movements).
 * Its frame, its room and what is pressed in it hold still from the first frame: what opens is a face of its own behind
 * them, and only words that take no pointer travel.
 */
const coming = new WeakMap<Element, Animation>();
const mine = new WeakSet<Element>();
/** The notices that open from their pill: the operator's own layer passes them by (motion/operator-bindings.ts). */
export const isPillNotice31 = (node: Element): boolean => mine.has(node);

/** What opens with whatever it says in it already: a dialog, a tab's page, a tool. */
const PLACES = "[role='dialog'], [role='alertdialog'], [role='tabpanel'], [data-tool-body]";
const open = new WeakSet<Element>();
/** These are in sight now: a notice that comes into one of them from here on is news. */
export function settlePlaces31(places: Iterable<Element>): void {
  for (const place of places) open.add(place);
}
export const placesIn31 = (doc: Document): Iterable<Element> => doc.querySelectorAll(PLACES);
/** Said as its place opens: it is there with it, and only the place arrives. */
function cameWithItsPlace(node: Element): boolean {
  for (let at = node.closest(PLACES); at; at = at.parentElement?.closest(PLACES) ?? null)
    if (!open.has(at)) return true;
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
/** The pill, and the whole notice, as cuts of its face. */
function cuts(node: HTMLElement, box: DOMRect, round: number): [pill: string, whole: string] {
  const icon = node.querySelector('svg');
  const at = icon?.getBoundingClientRect() ?? new DOMRect(box.left + 8, box.top + box.height / 2 - 8, 16, 16);
  const pill = pillAt31(box, {
    left: at.left - box.left,
    top: at.top - box.top,
    width: at.width,
    height: at.height,
  });
  const sides = [pill.top, pill.right, pill.bottom, pill.left].map((side) => `${String(side)}px`).join(' ');
  return [`inset(${sides} round ${String(pill.round)}px)`, `inset(0px 0px 0px 0px round ${String(round)}px)`];
}
const LINES = ['Top', 'Right', 'Bottom', 'Left'] as const;
/** A notice's own ground and line, on another part. */
function dress(part: HTMLElement, seen: CSSStyleDeclaration): void {
  for (const side of LINES)
    part.style[`border${side}`] =
      `${seen[`border${side}Width`]} ${seen[`border${side}Style`]} ${seen[`border${side}Color`]}`;
  Object.assign(part.style, {
    background: seen.background,
    borderRadius: seen.borderRadius,
  });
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
  !answering31(node.ownerDocument) ||
  node.closest('[data-show-control]') !== null ||
  node.querySelector('[data-show-control]') !== null;

/** Called as a notice comes, before it is drawn. False where it does not play, and what was there before does. */
export function arriveNotice31(node: HTMLElement | null): boolean {
  if (!node || still(node) || cameWithItsPlace(node)) return false;
  const box = node.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return false;
  mine.add(node);
  const seen = getComputedStyle(node);
  const [pill, whole] = cuts(node, box, parseFloat(seen.borderTopLeftRadius));
  const face = node.ownerDocument.createElement('span');
  face.setAttribute('aria-hidden', 'true');
  face.dataset['answerFace31'] = '';
  dress(face, seen);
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
  const opens = play31(
    face,
    [
      { clipPath: pill, easing: CONSOLE_LINEAR30 },
      { clipPath: pill, offset: 0.2, easing: MORPH31 },
      { clipPath: whole },
    ],
    { duration: ANSWERS31.pill, easing: CONSOLE_LINEAR30, fill: 'forwards' },
    () => {
      coming.delete(node);
      Object.assign(style, kept);
      face.remove();
      shade?.remove();
    },
  );
  coming.set(node, opens);
  play31(face, [{ opacity: 0 }, { opacity: 1 }], { duration: ANSWERS31.pill / 5, easing: CONSOLE_LINEAR30 });
  if (shade)
    play31(shade, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], {
      duration: ANSWERS31.pill,
      easing: CONSOLE_LINEAR30,
    });
  parts.forEach((part) => {
    if (part instanceof SVGElement) {
      if (isTick31(part)) drawTick31(part);
      else
        play31(part, [{ opacity: 0 }, { opacity: 1 }], {
          duration: ANSWERS31.pill / 3,
          easing: CONSOLE_OUT30,
        });
      return;
    }
    // The words come as the face passes them. Those that can be pressed or chosen only come into sight.
    const follow = {
      duration: ANSWERS31.pill * 0.6,
      delay: ANSWERS31.pill * 0.4,
      easing: CONSOLE_OUT30,
      fill: 'backwards' as const,
    };
    play31(part, [{ opacity: 0 }, { opacity: 1 }], follow);
    const words = [part, ...part.querySelectorAll('*')].filter(
      (one) => one instanceof HTMLElement && getComputedStyle(one).pointerEvents === 'none',
    );
    if (words.includes(part)) play31(part, [{ translate: '-12px 0' }, { translate: '0 0' }], follow);
  });
  return true;
}

/** Called as a notice goes, while it is still there. */
export function leaveNotice31(node: HTMLElement): boolean {
  if (still(node)) return false;
  const doc = node.ownerDocument;
  // Closed by a key, it is simply gone, as everything a key closes.
  if (doc.documentElement.dataset['consolePointer30'] !== 'yes') return true;
  const box = node.getBoundingClientRect();
  if (box.width === 0) return true;
  const opens = coming.get(node);
  if (opens) end31(opens);
  const seen = getComputedStyle(node);
  const [pill, whole] = cuts(node, box, parseFloat(seen.borderTopLeftRadius));
  const paint = layer31('notice', node);
  standOver31(paint, box);
  const face = doc.createElement('span');
  dress(face, seen);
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
    Object.assign(copy.style, {
      position: 'absolute',
      left: `${String(at.left - box.left - parseFloat(seen.borderLeftWidth))}px`,
      top: `${String(at.top - box.top - parseFloat(seen.borderTopWidth))}px`,
      margin: '0',
      color: getComputedStyle(icon).color,
    });
    face.append(copy);
  }
  doc.body.append(paint);
  const plan = { duration: ANSWERS31.tuck, easing: CONSOLE_LINEAR30, fill: 'forwards' as const };
  play31(face, [{ clipPath: whole }, { clipPath: pill }], { ...plan, easing: MORPH31 });
  if (shade) play31(shade, [{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], plan);
  play31(paint, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], plan, () => paint.remove());
  return true;
}

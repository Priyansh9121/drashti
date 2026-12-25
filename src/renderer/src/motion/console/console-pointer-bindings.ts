import { showQuiet } from '../../engine/show-quiet';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from './console-motion';
import {
  magneticOffset30,
  magneticReach31,
  pointerCardAllowed30,
  pointerLight30,
  POINTER_CARD30,
  POINTER_CARD31,
  type Edges31,
} from './console-pointer-drag';
import { discAt31, edgeSpan31 } from '../cards/edge-light';
import { headlineLight31 } from '../showpieces/headline-light';
import { followShow31 } from '../showpieces/show-asked';
import { flourish31 } from '../showpieces/showpiece';
import './console-pointer.css';

/** Explicitly private, positively gated, and never a screen-changing target. */
interface PointerDocument30 {
  documentElement?: { dataset?: DOMStringMap };
  body?: { matches?: (selector: string) => boolean };
}
export function consolePointerEnabled30(doc?: PointerDocument30): boolean {
  const root = doc?.documentElement?.dataset,
    body = doc?.body;
  return (
    root?.['consoleMotion30'] === 'on' &&
    root['consolePointer30'] === 'yes' &&
    root['arrangement'] === 'console' &&
    typeof body?.matches === 'function' &&
    body.matches('.operator,.editor,[data-console-private30]') &&
    !body.matches('.output,.web,.program')
  );
}

/** A movement may start now: as above, and never right after the show changed. One under way follows the hand on. */
export const consolePointerStarts30 = (doc?: PointerDocument30): boolean =>
  showQuiet() && consolePointerEnabled30(doc);

export const consoleLayout30 = (doc?: PointerDocument30): boolean =>
  doc?.documentElement?.dataset?.['arrangement'] === 'console';

const forbidden =
  '[data-show-control], [data-live-preview], [data-slide-id], [data-testid="live-preview"], [data-testid="slide-grid"]';
/**
 * A card that can lean in 3D (motion/cards/card-tilt.ts) is never drawn aside as well, leaning now or not: each puts the
 * card's own paint aside and back, and the second would keep the first one's nothing as the card's own, for good.
 */
export const MAGNETIC30 =
  '[data-console-magnetic30]:not([data-tilt31]), [data-testid="empty-new-playlist"], [data-testid="playlist-new"], [data-testid="import-button"], [data-testid="library-import"]';
/**
 * The keys a band of light crosses, besides the leaning ones: the editor's. In the operator window no other key has it
 * (motion/operator/operator-motion.css), so that one pointed at is drawn once. Which of them now, styles/buttons.css (12) says.
 */
const keys =
  "body.editor :is([data-variant='secondary'], [data-variant='strong'], .placed-tool-trigger[data-variant], .placed-tool-more[data-variant]):not([data-show-control], [data-header] *)";
const cards = '[data-console-pointer-light30], [data-today-tile], [data-today-card]';

/*
 * More to be felt while nothing is live (alpha.31, the owner: "could be more better in all sense, with buttons"): the
 * one button that leads in its place is drawn too, up to 10 px where it stands alone, and a light runs along the edge
 * of a card pointed at. What is pressed keeps its place; the keys of the show are never among them.
 */
const leads31 =
  '[data-variant="primary"]:not([data-show-control], [data-header] *, [data-tilt31] *, [data-testid="layer-bar"] *, [data-testid="simple-buttons"] *)';
const edged31 = `${cards}, [data-tilt31]`;
/** What a face drawn aside must not reach. */
const pressed31 = 'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"]';
/** How far off the next button is looked for, on each side. */
const LOOKED31 = [5, 13] as const;

/** No clones or listeners per card. At most one card's light and one magnetic face are active. */
export function installConsolePointer30(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win) return () => undefined;
  let held: HTMLElement | null = null;
  /** It was taken while nothing was live, so it may be drawn further than alpha.30 draws it. */
  let heldLively = false;
  let lightHost: HTMLElement | null = null;
  let light: HTMLSpanElement | null = null;
  let edgeHost: HTMLElement | null = null;
  let edge: HTMLSpanElement | null = null;
  const dimming = new Set<HTMLElement>();
  /** Where what is pointed at stands, and how far it may be drawn: read once, not at every movement. */
  let boxes = new Map<Element, DOMRect>();
  let reach: { x: number; y: number } = { x: POINTER_CARD30.magnetic, y: POINTER_CARD30.magnetic };
  const boxOf = (node: Element): DOMRect => {
    const known = boxes.get(node);
    if (known) return known;
    const box = node.getBoundingClientRect();
    boxes.set(node, box);
    return box;
  };
  const forget = () => {
    boxes = new Map();
  };
  const headline = headlineLight31(win, boxOf);
  const animations = new Map<HTMLElement, Animation>();
  const originals = new Map<HTMLElement, string>();
  const surfaces = new Map<
    HTMLElement,
    { face: HTMLElement; background: string; borderColor: string; boxShadow: string }
  >();
  let bandHost: Element | null = null;
  let band: HTMLSpanElement | null = null;
  const bandOfLight = () => {
    const cut = doc.createElement('span');
    cut.setAttribute('data-console-band31', '');
    cut.setAttribute('aria-hidden', 'true');
    cut.append(doc.createElement('i'));
    return cut;
  };
  /** One key at a time has it, and only while the pointer is there: no layer is left standing on the others. */
  const cross = (key: Element | null) => {
    if (key === bandHost) return;
    band?.remove();
    band = key && bandOfLight();
    if (band) key?.prepend(band);
    bandHost = key;
  };
  const restoreSurface = (host: HTMLElement) => {
    const saved = surfaces.get(host);
    if (!saved) return;
    host.style.background = saved.background;
    host.style.borderColor = saved.borderColor;
    host.style.boxShadow = saved.boxShadow;
    saved.face.remove();
    surfaces.delete(host);
    host.removeAttribute('data-console-magnetic-active30');
  };
  const surface = (host: HTMLElement) => {
    if (surfaces.has(host)) return;
    const style = win.getComputedStyle(host);
    const face = doc.createElement('span');
    face.setAttribute('data-console-magnetic-face30', '');
    face.setAttribute('data-console-magnetic-surface30', '');
    face.setAttribute('aria-hidden', 'true');
    face.inert = true;
    Object.assign(face.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      borderRadius: style.borderRadius,
      boxSizing: 'border-box',
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      backgroundSize: style.backgroundSize,
      backgroundPosition: style.backgroundPosition,
      border: style.border,
      boxShadow: style.boxShadow,
    });
    face.append(bandOfLight());
    surfaces.set(host, {
      face,
      background: host.style.background,
      borderColor: host.style.borderColor,
      boxShadow: host.style.boxShadow,
    });
    host.style.background = 'transparent';
    host.style.borderColor = 'transparent';
    host.style.boxShadow = 'none';
    host.setAttribute('data-console-magnetic-active30', '');
    host.prepend(face);
  };
  const move = (node: HTMLElement, translate: string, ms: number, returning = false, done?: () => void) => {
    const from = win.getComputedStyle(node).translate;
    animations.get(node)?.cancel();
    if (!originals.has(node)) originals.set(node, node.style.translate);
    node.style.translate = translate;
    const a = node.animate([{ translate: from }, { translate }], { duration: ms, easing: CONSOLE_OUT30 });
    animations.set(node, a);
    a.onfinish = () => {
      if (animations.get(node) === a) {
        animations.delete(node);
        a.cancel();
        if (returning) {
          node.style.translate = originals.get(node) ?? '';
          originals.delete(node);
          done?.();
        }
      }
    };
  };
  const faces = (host: HTMLElement) =>
    [...host.children].filter(
      (child): child is HTMLElement =>
        child instanceof win.HTMLElement &&
        (child.hasAttribute('data-console-magnetic-face30') ||
          child.hasAttribute('data-console-motion-paint30') ||
          child.matches('[data-console-button-paint30]') ||
          (host.hasAttribute('data-today-tile') &&
            !child.hasAttribute('data-console-pointer-light-paint30'))),
    );
  /** The room round a button: the ones beside it, and the box it is seen in. */
  const reachOf = (host: HTMLElement) => {
    const as30 = { x: POINTER_CARD30.magnetic, y: POINTER_CARD30.magnetic };
    if (!flourish31()) return as30;
    const box = boxOf(host);
    const others = new Set<Element>();
    for (const off of LOOKED31)
      for (const part of [0.15, 0.5, 0.85]) {
        const x = box.left + box.width * part;
        const y = box.top + box.height * part;
        for (const [atX, atY] of [
          [box.left - off, y],
          [box.right + off, y],
          [x, box.top - off],
          [x, box.bottom + off],
        ] as const) {
          const other = doc.elementFromPoint(atX, atY)?.closest(pressed31);
          if (other && other !== host && !other.contains(host)) others.add(other);
        }
      }
    const room: Edges31 = { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
    for (let around = host.parentElement; around && around !== doc.body; around = around.parentElement) {
      const { overflowX, overflowY } = win.getComputedStyle(around);
      if (overflowX === 'visible' && overflowY === 'visible') continue;
      const seen = around.getBoundingClientRect();
      room.left = Math.max(room.left, seen.left);
      room.top = Math.max(room.top, seen.top);
      room.right = Math.min(room.right, seen.right);
      room.bottom = Math.min(room.bottom, seen.bottom);
    }
    return magneticReach31(
      box,
      [...others].map((other) => other.getBoundingClientRect()),
      room,
    );
  };
  const dim = (now: boolean) => {
    const going = edge;
    edge = null;
    edgeHost?.removeAttribute('data-card-edged31');
    edgeHost = null;
    if (now) {
      going?.remove();
      for (const left of dimming) left.remove();
      dimming.clear();
      return;
    }
    if (!going) return;
    dimming.add(going);
    const a = going.animate([{ opacity: 1 }, { opacity: 0 }], CONSOLE_MOTION30.hover);
    a.onfinish = a.oncancel = () => {
      dimming.delete(going);
      going.remove();
    };
  };
  /** One light, on the edge of the card pointed at; on a card that holds its button, round the button. */
  const follow = (card: HTMLElement | null, x: number, y: number) => {
    const inner = card?.dataset['tilt31'] ? card.querySelector<HTMLElement>(card.dataset['tilt31']) : card;
    const host = inner?.matches(':disabled, [aria-disabled="true"]') || !flourish31() ? null : inner;
    if (host !== edgeHost) {
      dim(false);
      if (host) {
        const style = win.getComputedStyle(host);
        edge = edgeSpan31(doc);
        // On the card's own line; inside it where the card cuts what is drawn past its inside.
        if (style.overflowX === 'visible')
          edge.style.inset = [
            style.borderTopWidth,
            style.borderRightWidth,
            style.borderBottomWidth,
            style.borderLeftWidth,
          ]
            .map((width) => `-${width}`)
            .join(' ');
        if (style.position === 'static') host.setAttribute('data-card-edged31', '');
        host.prepend(edge);
        edge.animate([{ opacity: 0 }, { opacity: 1 }], CONSOLE_MOTION30.hover);
      }
      edgeHost = host;
    }
    if (!edge || !host) return;
    const box = boxOf(host);
    (edge.firstElementChild as HTMLElement).style.transform = discAt31(
      x - box.left,
      y - box.top,
      POINTER_CARD31.edge,
    );
  };
  const release = (immediate = false) => {
    const released = held;
    if (immediate) headline.back();
    dim(immediate);
    forget();
    if (released)
      for (const face of faces(released)) {
        if (!immediate && consolePointerEnabled30(doc))
          move(face, originals.get(face) ?? 'none', CONSOLE_MOTION30.move, true, () => {
            if (held !== released) restoreSurface(released);
          });
        else {
          animations.get(face)?.cancel();
          animations.delete(face);
          face.style.translate = originals.get(face) ?? '';
          originals.delete(face);
        }
      }
    held = null;
    light?.remove();
    light = null;
    lightHost = null;
    if (immediate) {
      animations.forEach((a) => a.cancel());
      animations.clear();
      originals.forEach((value, node) => {
        node.style.translate = value;
      });
      originals.clear();
      for (const host of surfaces.keys()) restoreSurface(host);
    }
  };
  /** The button that leads in its place, while nothing is live: as things were, it kept still. */
  const leading = (target: Element) =>
    held?.contains(target) && held.matches(leads31)
      ? held
      : flourish31()
        ? target.closest<HTMLElement>(leads31)
        : null;
  const pointed = (event: Event) => {
    const e = event as PointerEvent;
    const target = e.target instanceof win.Element ? e.target : null;
    const enabled = consolePointerEnabled30(doc);
    const starts = showQuiet();
    const key = enabled && e.pointerType === 'mouse' ? target?.closest(keys) : null;
    cross(key && !key.matches(MAGNETIC30) && (starts || key === bandHost) ? key : null);
    if (!target || !pointerCardAllowed30(enabled, e.pointerType, !!target.closest(forbidden))) {
      release(true);
      return;
    }
    const drawn = target.closest<HTMLElement>(MAGNETIC30) ?? leading(target);
    const host = starts || drawn === held ? drawn : null;
    if (host !== held) {
      release();
      held = host;
      heldLively = flourish31();
      if (host) reach = reachOf(host);
    }
    // Not while its face still follows its new words (motion/answers/answers.ts): each would keep the other's nothing.
    if (
      host &&
      !host.matches(':disabled,[aria-disabled="true"]') &&
      !host.closest(forbidden) &&
      !host.querySelector(':scope > [data-answer-face31]')
    ) {
      surface(host);
      const box = boxOf(host);
      const by = magneticOffset30(
        e.clientX - box.left - box.width / 2,
        e.clientY - box.top - box.height / 2,
        box.width / 2,
        box.height / 2,
        reach,
      );
      for (const face of faces(host)) move(face, `${by.x}px ${by.y}px`, CONSOLE_MOTION30.press);
    }
    const lit = target.closest<HTMLElement>(cards);
    const card = starts || lit === lightHost ? lit : null;
    if (card !== lightHost) {
      light?.remove();
      light = null;
      lightHost = card;
      if (card) {
        light = doc.createElement('span');
        light.setAttribute('data-console-pointer-light-paint30', '');
        light.setAttribute('aria-hidden', 'true');
        light.inert = true;
        light.append(doc.createElement('i'));
        card.prepend(light);
      }
    }
    if (light && card) {
      const box = boxOf(card),
        p = pointerLight30(e.clientX - box.left, e.clientY - box.top);
      const paint = light.firstElementChild as HTMLElement;
      paint.style.transform = `translate(${p.x}px, ${p.y}px)`;
    }
    follow(target.closest<HTMLElement>(edged31), e.clientX, e.clientY);
    headline.follow(flourish31() ? target : null, e.clientX);
  };
  const out = (event: Event) => {
    const e = event as PointerEvent;
    const related = e.relatedTarget instanceof win.Node ? e.relatedTarget : null;
    if (!related) {
      cross(null);
      headline.back();
    }
    if (
      !related ||
      (held && !held.contains(related)) ||
      (lightHost && !lightHost.contains(related)) ||
      (edgeHost && !edgeHost.contains(related))
    )
      release();
  };
  const reset = () => release(true);
  const changed = (records: MutationRecord[]) => {
    if (
      !consolePointerEnabled30(doc) ||
      held?.matches(':disabled,[aria-disabled="true"],[data-console-work-state30="busy"]') ||
      records.some((record) => record.attributeName === 'data-appearance')
    )
      reset();
  };
  const observer = new win.MutationObserver(changed);
  observer.observe(doc.documentElement, {
    attributes: true,
    subtree: true,
    attributeFilter: [
      'data-console-motion30',
      'data-console-pointer30',
      'data-arrangement',
      'data-appearance',
      'disabled',
      'aria-disabled',
      'data-console-work-state30',
    ],
  });
  // Something went up while it was drawn aside or lit (a clicker, a phone): it is as it was. One held live already
  // stays where it is: a slide that changes moves nothing.
  const stopShow = followShow31(() => {
    if (flourish31()) return;
    headline.back();
    if ((held && heldLively) || edge) release();
  });
  const resized = () => {
    forget();
    headline.back();
  };
  // Scrolled, or a window made larger: what was read stands somewhere else.
  doc.addEventListener('scroll', forget, { capture: true, passive: true });
  win.addEventListener('resize', resized);
  doc.addEventListener('pointermove', pointed, { capture: true, passive: true });
  doc.addEventListener('pointerout', out, true);
  doc.addEventListener('keydown', reset, true);
  doc.addEventListener('visibilitychange', reset);
  win.addEventListener('blur', reset);
  return () => {
    cross(null);
    reset();
    observer.disconnect();
    stopShow();
    doc.removeEventListener('scroll', forget, true);
    win.removeEventListener('resize', resized);
    doc.removeEventListener('pointermove', pointed, true);
    doc.removeEventListener('pointerout', out, true);
    doc.removeEventListener('keydown', reset, true);
    doc.removeEventListener('visibilitychange', reset);
    win.removeEventListener('blur', reset);
  };
}

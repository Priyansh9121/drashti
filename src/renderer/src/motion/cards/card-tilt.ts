import { consolePointerEnabled30 } from '../console/console-pointer-bindings';
import { followShow31 } from '../showpieces/show-asked';
import { flourish31 } from '../showpieces/showpiece';
import './card-tilt.css';

/*
 * Cards that lean toward the pointer in real 3D (alpha.31, the owner's twenty, 1): the side pointed at comes nearer, a
 * soft light slides the other way, and the card lies flat again as the pointer leaves.
 *
 * What is pressed is the flat card: the card's own box never turns. A copy of its paint, and each thing in it, are
 * turned as one sheet instead (the same turn, about the middle of the card), so a press at its very edge is never lost.
 * One card at a time; everything it added is taken away again once it is flat.
 */
export const CARD_TILT31 = {
  /** The most a card leans. */
  degrees: 7,
  /** The most of one with a code on it that a camera reads (`CODE`): less, no nearer, and with no light over it. */
  code: 4,
  /** How near its edge comes: a wide card leans less, so that its words do not swim. */
  nearest: 26,
  lift: 16,
  perspective: 800,
  /** How long it takes to follow the pointer, and to lie flat again. */
  followMs: 140,
  flatMs: 260,
  pressMs: 90,
} as const;

/**
 * A card. One that is not itself the button names its button here (a CSS selector): that leans with it, and a press on
 * the flat card just off its leaning edge is the button's too.
 */
const CARD = '[data-tilt31]';
/** What keeps its place on a leaning card: a button in it, which must be where it was when it is pressed. */
const STILL = '[data-tilt-still31]';
/** A card with a QR code on it. */
const CODE = 'tiltCode31';
const FORBIDDEN =
  '[data-show-control], [data-live-preview], [data-slide-id], [data-testid="live-preview"], [data-testid="slide-grid"]';
/** A tile lower than this is a row of a list (the wallpapers in a narrow column): rows never lean. */
const ROW_HEIGHT = 44;

/** What a card is drawn by, on itself: chosen or not, and its class. */
const WORN = ['class', 'data-chosen', 'aria-pressed', 'aria-checked'];
/** Whether what changed (on the card, or on the page) gives a card new paint: the copy that leans must wear it too. */
export const newPaint31 = (changed: readonly (string | null)[]): boolean =>
  changed.some((name) => name === 'data-appearance' || (name !== null && WORN.includes(name)));

type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
/** How far outside its flat box a leaning card's edge may be drawn: its nearest corner stands about 3 px out. */
const RIM = 4;
export const onRim31 = (box: Edges, at: { clientX: number; clientY: number }): boolean =>
  at.clientX >= box.left - RIM &&
  at.clientX <= box.right + RIM &&
  at.clientY >= box.top - RIM &&
  at.clientY <= box.bottom + RIM;
/**
 * Whether a press the page gave to `target` began on the card: on it, or on its rim with nothing under the pointer but
 * what holds the card. Never where something else was pressed.
 */
export const pressBegan31 = (
  target: Pick<Element, 'contains'>,
  card: { host: Element; box: Edges },
  at: { clientX: number; clientY: number },
): boolean => card.host.contains(target as Element) || (target.contains(card.host) && onRim31(card.box, at));

const within = (n: number) => Math.max(-1, Math.min(1, n));

/** The turn for a pointer `x`, `y` from the card's top left. The side pointed at comes nearer. */
export function cardTilt31(
  x: number,
  y: number,
  width: number,
  height: number,
  degrees: number = CARD_TILT31.degrees,
) {
  const across = width > 0 ? within((x / width) * 2 - 1) : 0;
  const down = height > 0 ? within((y / height) * 2 - 1) : 0;
  const most = (size: number) =>
    Math.min(degrees, (Math.asin(Math.min(1, CARD_TILT31.nearest / (size / 2))) * 180) / Math.PI);
  const near = (n: number) => Math.round(n * 100) / 100 + 0;
  return {
    x: near(height > 0 ? down * most(height) : 0),
    y: near(width > 0 ? -across * most(width) : 0),
    /** The light goes the other way, in hundredths of its own width. */
    light: near(-across * 22),
  };
}
const turn = (x: number, y: number, lift: number) =>
  `perspective(${String(CARD_TILT31.perspective)}px) translateZ(${String(lift)}px) rotateX(${String(x)}deg) rotateY(${String(y)}deg)`;

/** The parts that turn: each thing on the card, but round what keeps its place. */
function parts(host: Element): Element[] {
  return [...host.children].flatMap((child) =>
    child.matches(STILL) ? [] : child.querySelector(STILL) ? parts(child) : [child],
  );
}

interface Held {
  host: HTMLElement;
  box: DOMRect;
  sheet: HTMLElement;
  light: HTMLElement;
  turned: Set<Element>;
  own: Record<'background' | 'borderColor' | 'boxShadow', string>;
}

export function installCardTilt31(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win) return () => undefined;
  let held: Held | null = null;
  let frame = 0;
  let at = { x: 0, y: 0 };
  let pressed = false;
  let repaint = false;
  /** Cards on their way back to flat. */
  const leaving = new Map<Element, Held>();

  /** The card's own paint, as it is with the pointer on it (or pressed), onto the sheet that turns in its stead. */
  const paint = ({ host, sheet, light, own }: Held) => {
    // As it will be, not as it is on its way to being: a pointed-at colour is still coming in.
    host.style.transition = 'none';
    Object.assign(host.style, own);
    const style = win.getComputedStyle(host);
    Object.assign(sheet.style, {
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      backgroundSize: style.backgroundSize,
      backgroundPosition: style.backgroundPosition,
      backgroundRepeat: style.backgroundRepeat,
      backgroundOrigin: style.backgroundOrigin,
      border: style.border,
      borderRadius: style.borderRadius,
      boxShadow: style.boxShadow,
      inset: `-${style.borderTopWidth} -${style.borderRightWidth} -${style.borderBottomWidth} -${style.borderLeftWidth}`,
    });
    const button = host.dataset['tilt31'] ? host.querySelector(host.dataset['tilt31']) : null;
    light.style.borderRadius =
      style.borderRadius === '0px' && button ? win.getComputedStyle(button).borderRadius : style.borderRadius;
    light.style.inset = sheet.style.inset;
    Object.assign(host.style, { background: 'transparent', borderColor: 'transparent', boxShadow: 'none' });
  };
  const hold = (host: HTMLElement): Held => {
    const back = leaving.get(host);
    if (back) {
      leaving.delete(host);
      return back;
    }
    const box = host.getBoundingClientRect();
    const { background, borderColor, boxShadow } = host.style;
    const sheet = doc.createElement('span');
    sheet.setAttribute('data-tilt-sheet31', '');
    const light = doc.createElement('span');
    light.setAttribute('data-tilt-light31', '');
    light.append(doc.createElement('i'));
    for (const made of [sheet, light]) {
      made.setAttribute('aria-hidden', 'true');
      made.inert = true;
    }
    return { host, box, sheet, light, turned: new Set(), own: { background, borderColor, boxShadow } };
  };

  const clear = (card: Held) => {
    leaving.delete(card.host);
    const { host } = card;
    card.sheet.remove();
    card.light.remove();
    for (const part of card.turned) {
      part.removeAttribute('data-tilt-part31');
      (part as HTMLElement).style.removeProperty('transform');
      (part as HTMLElement).style.removeProperty('transform-origin');
    }
    // Its own paint is back in one frame: eased, the card would fade in under its words.
    Object.assign(host.style, card.own);
    host.style.removeProperty('--tilt-ms31');
    host.removeAttribute('data-tilting31');
    host.getBoundingClientRect();
    host.style.removeProperty('transition');
  };

  const draw = (card: Held, x: number, y: number, lift: number, light: number, ms: number) => {
    const { host, box } = card;
    host.style.setProperty('--tilt-ms31', `${String(ms)}ms`);
    const to = turn(x, y, lift);
    for (const part of parts(host)) {
      const { style } = part as HTMLElement;
      if (!card.turned.has(part)) {
        const place = part.getBoundingClientRect();
        style.transformOrigin = `${String(box.left + box.width / 2 - place.left)}px ${String(box.top + box.height / 2 - place.top)}px`;
        card.turned.add(part);
        // Flat first, so that what is new on the card turns with the rest rather than standing there turned.
        style.transform = turn(0, 0, 0);
        part.getBoundingClientRect();
        part.setAttribute('data-tilt-part31', '');
      }
      style.transform = to;
    }
    (card.light.firstElementChild as HTMLElement).style.transform = `translateX(${String(light)}%)`;
  };

  const flatten = (ms: number) => {
    wearing.disconnect();
    win.cancelAnimationFrame(frame);
    frame = 0;
    const card = held;
    if (!card) return;
    held = null;
    pressed = false;
    if (ms === 0 || !card.host.isConnected || !card.sheet.isConnected) {
      clear(card);
      return;
    }
    leaving.set(card.host, card);
    card.light.removeAttribute('data-lit');
    draw(card, 0, 0, 0, 0, ms);
    // `finished` and not a clock, so a movement held still (a test's, a slow computer's) is never cut short.
    void Promise.allSettled(card.sheet.getAnimations().map((a) => a.finished)).then(() => {
      if (leaving.get(card.host) === card) clear(card);
    });
  };
  const stop = () => {
    flatten(0);
    for (const card of [...leaving.values()]) clear(card);
  };

  const lean = () => {
    frame = 0;
    if (!held) return;
    if (!held.host.isConnected) {
      stop();
      return;
    }
    const { box, host, sheet, light } = held;
    // Drawn here, a frame after it was first pointed at: by then the card wears its pointed-at paint.
    if (!sheet.isConnected) {
      paint(held);
      host.prepend(sheet);
      host.append(light);
    } else if (repaint) paint(held);
    repaint = false;
    const code = CODE in host.dataset;
    const most = code ? CARD_TILT31.code : CARD_TILT31.degrees;
    const to = cardTilt31(at.x - box.left, at.y - box.top, box.width, box.height, most);
    if (!code) light.setAttribute('data-lit', '');
    if (pressed) draw(held, 0, 0, 0, to.light, CARD_TILT31.pressMs);
    else draw(held, to.x, to.y, code ? 0 : CARD_TILT31.lift, to.light, CARD_TILT31.followMs);
  };
  const soon = () => {
    frame ||= win.requestAnimationFrame(lean);
  };

  // Chosen, or in another colour, while it leans: its copy is painted again.
  const worn = (records: MutationRecord[]) => {
    if (!held || !newPaint31(records.map((record) => record.attributeName))) return;
    repaint = true;
    soon();
  };
  const wearing = new win.MutationObserver(worn);

  const pointed = (event: PointerEvent) => {
    const target = event.target instanceof win.Element ? event.target : null;
    const found = target?.closest<HTMLElement>(CARD) ?? null;
    if (found === null && held === null) return;
    const may =
      found !== null &&
      event.pointerType === 'mouse' &&
      (event.buttons === 0 || pressed) &&
      !found.matches(':disabled, [aria-disabled="true"]') &&
      target?.closest(FORBIDDEN) === null &&
      consolePointerEnabled30(doc) &&
      flourish31();
    if (!may) {
      flatten(CARD_TILT31.flatMs);
      return;
    }
    at = { x: event.clientX, y: event.clientY };
    if (held?.host !== found) {
      flatten(CARD_TILT31.flatMs);
      if (found.offsetHeight < ROW_HEIGHT) return;
      found.setAttribute('data-tilting31', '');
      held = hold(found);
      // One just let go comes back with the copy it had, from before it was chosen.
      repaint = true;
      wearing.observe(found, { attributes: true, attributeFilter: WORN });
    }
    soon();
  };
  const out = (event: PointerEvent) => {
    if (!held) return;
    const to = event.relatedTarget;
    if (!(to instanceof win.Node) || !held.host.contains(to)) flatten(CARD_TILT31.flatMs);
  };
  /** The button of the card a press began on, or just outside, and where it stands with the card flat. */
  let pressedOn: { host: HTMLElement; button: HTMLElement; box: DOMRect } | null = null;
  const buttonOf = ({ host, box }: Held): typeof pressedOn => {
    const named = host.dataset['tilt31'];
    const button = named ? host.querySelector<HTMLElement>(named) : host;
    if (!button) return null;
    return {
      host,
      button,
      box:
        button === host
          ? box
          : new win.DOMRect(
              box.left + button.offsetLeft,
              box.top + button.offsetTop,
              button.offsetWidth,
              button.offsetHeight,
            ),
    };
  };
  // Pressed, it goes flat under the finger; let go, it is itself again, so what the press changed on it is seen at once.
  const down = (event: PointerEvent) => {
    pressedOn = null;
    const { target } = event;
    if (!(target instanceof win.Element)) return;
    const card = [...(held ? [held] : []), ...leaving.values()].find((one) =>
      pressBegan31(target, one, event),
    );
    if (card && !target.closest(STILL)) pressedOn = buttonOf(card);
    if (!held?.host.contains(target)) return;
    pressed = true;
    repaint = true;
    soon();
  };
  const up = () => {
    if (pressed) flatten(CARD_TILT31.pressMs);
  };
  /**
   * A press on its button's drawn edge that the button did not hear: the edge stood outside the flat card, or the button
   * lay down under the finger and was let go of beside it. The page then clicks what holds them both.
   */
  const clicked = (event: MouseEvent) => {
    const on = pressedOn;
    pressedOn = null;
    const { target } = event;
    if (!on?.host.isConnected || !(target instanceof win.Element)) return;
    // Not on the button itself, nor on another thing of the card's own (its Favourite).
    if (!on.button.contains(target) && target.contains(on.host) && onRim31(on.box, event)) on.button.click();
  };
  const watching = new win.MutationObserver((records) => {
    if (!consolePointerEnabled30(doc)) stop();
    else worn(records);
  });
  watching.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: [
      'data-console-motion30',
      'data-console-pointer30',
      'data-arrangement',
      'data-appearance',
    ],
  });
  // Something went up while a card leant (a clicker, a phone): it lies down.
  const stopShow = followShow31(() => {
    if (held && !flourish31()) flatten(CARD_TILT31.flatMs);
  });
  const passive = { capture: true, passive: true } as const;
  doc.addEventListener('pointermove', pointed, passive);
  doc.addEventListener('pointerout', out, passive);
  doc.addEventListener('pointerdown', down, passive);
  doc.addEventListener('pointerup', up, passive);
  doc.addEventListener('click', clicked);
  // Where the card was measured is not where it is any more.
  doc.addEventListener('scroll', stop, passive);
  doc.addEventListener('dragstart', stop, true);
  win.addEventListener('keydown', stop, true);
  win.addEventListener('blur', stop);
  win.addEventListener('resize', stop);
  return () => {
    stop();
    watching.disconnect();
    stopShow();
    doc.removeEventListener('pointermove', pointed, true);
    doc.removeEventListener('pointerout', out, true);
    doc.removeEventListener('pointerdown', down, true);
    doc.removeEventListener('pointerup', up, true);
    doc.removeEventListener('click', clicked);
    doc.removeEventListener('scroll', stop, true);
    doc.removeEventListener('dragstart', stop, true);
    win.removeEventListener('keydown', stop, true);
    win.removeEventListener('blur', stop);
    win.removeEventListener('resize', stop);
  };
}

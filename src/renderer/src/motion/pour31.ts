import { onShowChanged } from '../engine/show-changed';
import { end31, layer31, MORPH31, play31, standOver31 } from './answers31';
import { type Box31, cutTo31, foldFrames31 } from './console-choice-motion30';
import { CONSOLE_LINEAR30, CONSOLE_MOTION30 } from './console-motion30';
import { lastPress31, lookOf31, openedBy31, pressStands31, whatOpened31, type Look31 } from './press31';
import { showpiece31 } from './showpiece31';
import { backgroundOf } from '../ui/fold';
import { leave } from '../ui/motion';

/*
 * What a press opens grows out of what was pressed, and goes back into it (alpha.31, the second of the owner's nine
 * rules, 23 Dec: "expand the same element"): a dialog or a sheet out of its button, a tool's panel out of the tool's
 * button, the Library out of Library, a playlist out of its card on Today. It is the thing itself that moves, on its own
 * box: drawn small where the button is, cut to the button's shape and in the button's colour, it opens to its place.
 *
 * Nothing waits for it. It has the keyboard and is read out from its first frame, where it will stand; a press made
 * meanwhile ends the movement at once and counts for what stands in that place. What holds the screens' pictures or a
 * control of the show is never moved: such a page is only uncovered, by an edge that starts at the button.
 */
export const POUR31 = {
  open: 340,
  /** A card into its whole page: farther to go. */
  page: 420,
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
  const cut = `${String(side(to.height, from.height))}px ${String(side(to.width, from.width))}px`;
  return [
    {
      transform: `translate(${String(x)}px, ${String(y)}px) scale(${String(size)})`,
      clipPath: `inset(${cut} round ${String(corner.from / size)}px)`,
    },
    {
      transform: 'translate(0px, 0px) scale(1)',
      clipPath: `inset(-${String(POUR31.shade)}px -${String(POUR31.shade)}px round ${String(corner.to)}px)`,
    },
  ];
}
/** The same for what may not move: uncovered from the part of it nearest the button. */
export function uncoverFrames31(from: Box31, to: Box31, corner: number): Keyframe[] {
  const start = foldFrames31(to, from, corner)[1]?.['clipPath'];
  return [{ clipPath: start }, { clipPath: cutTo31(to, to, corner) }];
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
export const isPouring31 = (node: Element): boolean => pouring.has(node);

/** The button's face over what grows out of it, going as that opens. */
function faceOver31(node: HTMLElement, look: Look31, ms: number, moves: boolean): (() => void) | null {
  if (look.face === 'none' && NOTHING.test(look.ground)) return null;
  const face = layer31('pour', node);
  Object.assign(face.style, {
    position: 'absolute',
    inset: '0',
    zIndex: '3',
    borderRadius: 'inherit',
    background: look.face === 'none' ? look.ground : `${look.face} ${look.ground}`,
  });
  // What moves holds what is laid over it; what is only uncovered must be told to.
  const was = node.style.position;
  const placed = !moves && getComputedStyle(node).position === 'static';
  if (placed) node.style.position = 'relative';
  node.append(face);
  const goes = play31(
    face,
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: ms * 0.4, easing: CONSOLE_LINEAR30, fill: 'forwards' },
    () => {
      face.remove();
      if (placed) node.style.position = was;
    },
  );
  return () => end31(goes);
}

/**
 * A press while something opens is a press in its place, wherever it is drawn just now: it is there at once, and the
 * press counts. All but one on a control of the show that was not uncovered yet: nobody presses what they cannot see.
 */
function catchPresses31(node: HTMLElement, end: () => void): () => void {
  const doc = node.ownerDocument;
  const cover = layer31('catch', node);
  cover.inert = false;
  cover.style.pointerEvents = 'auto';
  standOver31(cover, node.getBoundingClientRect());
  let held = false;
  let meant: Element | null = null;
  const under = (event: MouseEvent) => {
    cover.style.pointerEvents = 'none';
    const at = doc.elementFromPoint(event.clientX, event.clientY);
    cover.style.pointerEvents = 'auto';
    return at;
  };
  cover.addEventListener('pointerdown', (event) => {
    const seen = under(event);
    held = true;
    end();
    const now = under(event);
    meant = now?.closest('[data-show-control]') && !node.contains(seen) ? null : now;
  });
  // What has the keyboard keeps it until the press has found its own place.
  cover.addEventListener('mousedown', (event) => event.preventDefault());
  cover.addEventListener('click', (event) => {
    const now = under(event);
    cover.remove();
    if (!meant || !now || !(now === meant || now.contains(meant) || meant.contains(now))) return;
    const { clientX, clientY, detail } = event;
    now
      .closest<HTMLElement>('input, textarea, select, button, a[href], [tabindex]')
      ?.focus({ preventScroll: true });
    now.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX, clientY, detail }),
    );
  });
  for (const gone of ['pointercancel', 'pointerleave'])
    cover.addEventListener(gone, () => held && cover.remove());
  doc.body.append(cover);
  return () => {
    if (!held) cover.remove();
  };
}

export interface PourOptions31 {
  /** What it grows out of, where that is more than the button pressed: the button's whole card. */
  card?: { box: Box31; look: Look31 };
  ms?: number;
  /** A sheet at the window's side. */
  side?: boolean;
  /** With no button to come out of, it is still. */
  only?: boolean;
  /** Only ever uncovered: its slides may not be there yet, and they measure themselves as they come. */
  cut?: boolean;
  corner?: number;
}
/** What the last press opened grows out of it. False: it is not to move now, and stands there. */
export function pourIn31(node: HTMLElement, options: PourOptions31 = {}): boolean {
  if (pouring.has(node)) return true;
  const last = lastPress31();
  const press = last && performance.now() - last.at < POUR31.within ? last : null;
  openedBy31(node, press);
  if (!showpiece31() || (options.only && !press) || press?.control.closest('[data-show-control]'))
    return false;
  const to = node.getBoundingClientRect();
  if (to.width === 0 || to.height === 0) return false;
  const held = options.cut === true || heldIn31(node);
  if (held && !press) return false;
  const from = options.card ?? press;
  const ms = options.ms ?? POUR31.open;
  const corner = options.corner ?? (parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0);
  const frames = !from
    ? risingFrames31(options.side ?? false)
    : held
      ? uncoverFrames31(from.box, to, corner)
      : pourFrames31(from.box, to, { from: from.look.round, to: corner });
  const end = () => end31(opens);
  const uncatch = catchPresses31(node, end);
  // What is drawn on its column's ground brings that ground along, or its words would cross what is under it.
  const { backgroundColor, boxShadow } = node.style;
  const bare = NOTHING.test(getComputedStyle(node).backgroundColor);
  if (bare) {
    node.style.backgroundColor = backgroundOf(node);
    if (!held) node.style.boxShadow = 'var(--shadow-overlay)';
  }
  const face = from ? faceOver31(node, from.look, ms, !held) : null;
  const inside = held ? [] : [...node.children].filter((part) => !part.hasAttribute('data-answer-layer31'));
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
    pouring.delete(node);
    uncatch();
    if (bare) Object.assign(node.style, { backgroundColor, boxShadow });
    face?.();
    for (const fade of fades) end31(fade);
  });
  // Something goes live while it opens: it is there.
  const unhear = onShowChanged(end);
  pouring.set(node, end);
  return true;
}

/** Plays a leaving copy of a dialog (ui/motion.ts, leave) back into what it came out of. */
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
  if (!showpiece31() || heldIn31(panel) || panel.querySelectorAll('*').length > POUR31.most) return null;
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
      dim.style.visibility = 'visible';
      play31(dim, [{ opacity: 1 }, { opacity: 0 }], { ...plan, easing: CONSOLE_LINEAR30 });
    }
  };
}

/** A tool's panel goes back into the tool's own button. Called as the button is pressed, before the panel is taken away. */
export function foldTool31(): void {
  const body = document.querySelector<HTMLElement>("[data-testid='tool-drawer'] [data-tool-body]");
  const folds = body && foldsBack31(body, body, 'its own button');
  if (body && folds) leave(body, 'sheet', { clip: 'none', background: backgroundOf(body) }, undefined, folds);
}
/** A tool's panel out of the tool's own button (motion/operator-bindings.ts, as the panel comes on the page). */
export function pourTool31(body: HTMLElement): void {
  const by = lastPress31()?.control;
  if (by?.matches("[data-testid^='tool-rail-'], [aria-controls]")) pourIn31(body, { only: true });
}

/**
 * A card on Today opens into its playlist: the card, words and picture, grows and goes as the page under it is
 * uncovered from the card's own place. The playlist is there from the first frame, and what is pressed in it counts.
 */
export function openCard31(open: () => Promise<void>): Promise<void> {
  const card = lastPress31()?.control.closest<HTMLElement>('.today-card, .today-tile');
  const page = card?.closest<HTMLElement>("[data-zone='middle']");
  if (!card || !page || !showpiece31()) return open();
  const box = card.getBoundingClientRect();
  const look = lookOf31(card);
  const to = page.getBoundingClientRect();
  leave(card, 'sheet', undefined, undefined, (copy, gone) => {
    const size = Math.min(to.width / box.width, to.height / box.height, 2.4);
    const x = to.left + to.width / 2 - box.left - box.width / 2;
    const y = to.top + to.height / 2 - box.top - box.height / 2;
    play31(
      copy,
      [
        { transform: 'translate(0px, 0px) scale(1)' },
        { transform: `translate(${String(x)}px, ${String(y)}px) scale(${String(size)})` },
      ],
      { duration: POUR31.page, easing: MORPH31, fill: 'forwards' },
      gone,
    );
    play31(
      copy,
      [{ opacity: 1 }, { opacity: 0.9, offset: 0.1 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }],
      {
        duration: POUR31.page,
        easing: CONSOLE_LINEAR30,
        fill: 'forwards',
      },
    );
  });
  const opened = open();
  // Once the playlist's page has taken Today's place, and before that is drawn.
  requestAnimationFrame(() =>
    pourIn31(page, { card: { box, look }, only: true, cut: true, ms: POUR31.page }),
  );
  return opened;
}

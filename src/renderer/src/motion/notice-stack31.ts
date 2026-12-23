import { byKey31, end31, MORPH31, play31 } from './answers31';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from './console-motion30';
import { keepsOrder31 } from './notice-order31';
import { followShow31, showAsked31 } from './show-asked31';
import { flourish31 } from './showpiece31';
import './notice-stack31.css';

/*
 * Notices that stand at once lie as a stack of cards (alpha.31, the owner's twenty, the seventeenth): the newest whole
 * in front, an edge of one or two behind it above, each a little narrower, and "2 more" on them. Pointed at, they fan
 * out so each can be read and pressed; left, they fold. With the keyboard in them they are all open, and one who has
 * them read out reaches every one, folded or not. One notice alone stands as it did.
 *
 * The stacking is information, so it is there live and with Moving off, in one step. Only where a flourish may play
 * (showpiece31.ts), and never for a key, do the cards travel. What the cards hold stays where React put it: this gives
 * them their order and their place (notice-stack31.css), and nothing is copied.
 */
export const STACK31 = {
  /** What shows of a card behind, how much narrower it is at either side, and how high it is drawn. */
  show: 8,
  inset: 10,
  strip: 14,
  /** So many behind the front one show an edge. The rest are there for the keyboard and for reading out. */
  deep: 2,
  /** Pointed at for so long before it opens: a hand on its way past leaves it. Left for so long before it folds. */
  rest: 90,
  linger: 260,
  /** An open stack is not left by a hand this near. */
  near: 10,
  /** A press this long ago is what moved the focus: a button pressed by the mouse does not hold the stack open. */
  press: 400,
} as const;

/** What passes by, newest last; the status cards under them say what is so now, and stand whole. */
export const PASSING31 =
  "[data-testid='import-notice'], [data-testid='operator-notice'], [data-testid='stream-completion30']";
/** The line over the imports that are not drawn: how many, and Dismiss all. */
const MORE = '[data-more31]';

/**
 * Notices that came together, oldest first: they are drawn newest first, and one that waits for the operator (Try again,
 * Find…) goes in front of one that only tells.
 */
export function comeInOrder31<T>(news: readonly T[], waits: (one: T) => boolean): T[] {
  const oldest = [...news].reverse();
  return [...oldest.filter((one) => !waits(one)), ...oldest.filter(waits)];
}

export type Stands31 = 'front' | 'behind' | 'under';
export const stands31 = (depth: number): Stands31 =>
  depth === 0 ? 'front' : depth <= STACK31.deep ? 'behind' : 'under';

export const moreWords31 = (waiting: number): string => `${waiting.toLocaleString('en')} more`;

/** A card's step to its place from the one it had, `from` cards behind the front: up as it goes back, down as it comes. */
export function stepFrames31(from: number, to: number, width: number): Keyframe[] {
  const was = Math.min(from, STACK31.deep + 1);
  const less = (depth: number) => width - 2 * STACK31.inset * depth;
  const size = less(was) / less(to);
  return [
    {
      transformOrigin: '50% 0',
      transform: `translateY(${String((to - was) * STACK31.show)}px) scale(${size.toFixed(4)})`,
      ...(from > STACK31.deep ? { opacity: 0 } : {}),
    },
    { transformOrigin: '50% 0', transform: 'none', ...(from > STACK31.deep ? { opacity: 1 } : {}) },
  ];
}

/** An open card as it was in the stack, and as it is: its edge above the front one, then the whole of it. */
export function fanFrames31(
  depth: number,
  card: { top: number; width: number; height: number },
  front: number,
  round: string,
): Keyframe[] {
  const seen = Math.min(depth, STACK31.deep);
  const size = (card.width - 2 * STACK31.inset * seen) / card.width;
  const under = Math.max(0, card.height - STACK31.strip / size);
  const hidden = depth > STACK31.deep;
  return [
    {
      transformOrigin: '50% 0',
      transform: `translateY(${String(front - STACK31.show * seen - card.top)}px) scale(${size.toFixed(4)})`,
      clipPath: `inset(0 0 ${under.toFixed(1)}px 0 round ${round})`,
      ...(hidden ? { opacity: 0 } : {}),
    },
    {
      transformOrigin: '50% 0',
      transform: 'none',
      clipPath: `inset(0 0 0 0 round ${round})`,
      ...(hidden ? { opacity: 1 } : {}),
    },
  ];
}

export interface NoticeStack31 {
  /** The area's ref. */
  readonly install: (area: HTMLElement | null) => (() => void) | undefined;
  readonly subscribe: (changed: () => void) => () => void;
  /** How many stand behind the front one. */
  readonly waiting: () => number;
  /** "2 more", pressed. */
  readonly openAll: () => void;
}

export function noticeStack31(): NoticeStack31 {
  const heard = new Set<() => void>();
  let behind = 0;
  let open: (() => void) | null = null;
  const tell = (count: number) => {
    if (count === behind) return;
    behind = count;
    for (const changed of [...heard]) changed();
  };
  return {
    install: (area) => {
      if (!area) return undefined;
      const stack = stackIn31(area, tell);
      open = stack.openAll;
      return () => {
        stack.end();
        open = null;
        tell(0);
      };
    },
    subscribe: (changed) => {
      heard.add(changed);
      return () => {
        heard.delete(changed);
      };
    },
    waiting: () => behind,
    openAll: () => open?.(),
  };
}

function stackIn31(
  area: HTMLElement,
  tell: (waiting: number) => void,
): { openAll: () => void; end: () => void } {
  const doc = area.ownerDocument;
  const win = doc.defaultView ?? window;
  const came = new WeakMap<Element, number>();
  let first = 0;
  let last = 0;
  /** Oldest first; empty while no two stand at once. */
  let cards: HTMLElement[] = [];
  let depths = new Map<Element, number>();
  /** Open as it is wanted, and as it is laid out: a stack that folds is laid out open until its cards are home. */
  let open = false;
  let laid = false;
  let run: Animation[] = [];
  let pointed = false;
  let keyed = false;
  let pinned = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let at: { x: number; y: number } | null = null;
  let pressedAt = -Infinity;
  let hears: AbortController | null = null;

  const moves = () => flourish31() && !byKey31(doc);
  const held = () => {
    const on = doc.activeElement;
    return on !== null && area.contains(on) && on.closest(`${PASSING31}, ${MORE}`) !== null;
  };
  const lay = () => {
    laid = open;
    area.dataset['stack31'] = open ? 'open' : 'folded';
  };
  /** What plays ends now, and the stack stands as it is wanted. */
  const settleNow = () => {
    const over = run;
    run = [];
    for (const animation of over) end31(animation);
    if (cards.length > 0 && laid !== open) lay();
  };

  const fan = () => {
    const front = cards.at(-1);
    if (!front) return;
    const top = front.getBoundingClientRect().top;
    const round = getComputedStyle(front).borderTopLeftRadius;
    const way = (frames: Keyframe[]) => (open ? frames : [...frames].reverse());
    const plan: KeyframeAnimationOptions = {
      duration: open ? CONSOLE_MOTION30.move : CONSOLE_MOTION30.handoff,
      easing: MORPH31,
      fill: 'both',
    };
    // Read before anything plays: one card's movement would be in the next one's measure.
    const boxes = cards.slice(0, -1).map((card) => ({ card, box: card.getBoundingClientRect() }));
    boxes.forEach(({ card, box }, i) => {
      // The first says when all of them are home, or are called off.
      const done = i === 0 ? settleNow : undefined;
      run.push(play31(card, way(fanFrames31(cards.length - 1 - i, box, top, round)), plan, done));
      const words = open
        ? [{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1 }]
        : [{ opacity: 1 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }];
      for (const part of card.children) run.push(play31(part, words, plan));
    });
  };
  const turn = (to: boolean) => {
    if (open === to || cards.length === 0) return;
    open = to;
    // Turned back half-way.
    if (run.length > 0) {
      for (const animation of run) animation.reverse();
      return;
    }
    // One scrolled away from its end would jump as it folds: then it is folded at once.
    const scrolls = area.parentElement;
    if (!moves() || (!to && scrolls !== null && scrolls.scrollTop !== 0)) {
      lay();
      return;
    }
    if (to) lay();
    fan();
  };
  const judge = () => {
    clearTimeout(timer);
    turn(pointed || keyed || pinned);
  };

  /** On the cards as they are drawn, and no window of the app over them. */
  const on = (x: number, y: number): boolean => {
    const near = open ? STACK31.near : 0;
    const place = area.closest("[data-testid='notice-place']")?.getBoundingClientRect();
    if (place && (y < place.top || y > place.bottom || x < place.left || x > place.right)) return false;
    const within = [...cards, ...area.querySelectorAll('[data-stack-pill31] > button')].some((card) => {
      const box = card.getBoundingClientRect();
      return (
        box.width > 0 &&
        x >= box.left - near &&
        x <= box.right + near &&
        y >= box.top - near &&
        y <= box.bottom + near
      );
    });
    return within && doc.querySelector("[aria-modal='true']") === null;
  };
  const point = (now: boolean) => {
    if (now === pointed) return;
    pointed = now;
    clearTimeout(timer);
    timer = setTimeout(judge, now ? STACK31.rest : STACK31.linger);
  };

  const listen = () => {
    if (hears) return;
    hears = new win.AbortController();
    const { signal } = hears;
    doc.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType === 'touch') return;
        at = { x: event.clientX, y: event.clientY };
        // Something carried past does not open it.
        if (event.buttons === 0 || pointed) point(on(at.x, at.y));
      },
      { signal, passive: true },
    );
    doc.documentElement.addEventListener(
      'pointerleave',
      () => {
        at = null;
        point(false);
      },
      { signal },
    );
    doc.addEventListener(
      'pointerdown',
      (event) => {
        pressedAt = area.contains(event.target as Node | null) ? event.timeStamp : -Infinity;
        if (!pinned || on(event.clientX, event.clientY)) return;
        pinned = false;
        judge();
      },
      { signal, capture: true, passive: true },
    );
    area.addEventListener(
      'focusin',
      (event) => {
        if (event.timeStamp - pressedAt < STACK31.press || !held()) return;
        keyed = true;
        judge();
        if (event.target instanceof win.Element) event.target.scrollIntoView({ block: 'nearest' });
      },
      { signal },
    );
    area.addEventListener(
      'keydown',
      () => {
        keyed = held();
        judge();
      },
      { signal },
    );
    area.addEventListener(
      'focusout',
      () => {
        // Where it went is known once this is over; a window that is only left keeps it.
        setTimeout(() => {
          if (!keyed || held()) return;
          keyed = false;
          judge();
        });
      },
      { signal },
    );
  };
  const rest = () => {
    clearTimeout(timer);
    hears?.abort();
    hears = null;
    open = laid = pointed = keyed = pinned = false;
    at = null;
  };

  const cameBefore = (card: HTMLElement): boolean => {
    const over = card.previousElementSibling;
    return over !== null && came.has(over) && over.getAttribute('data-testid') === card.dataset['testid'];
  };
  const settle = () => {
    const now = [...area.querySelectorAll<HTMLElement>(PASSING31)];
    const news = now.filter((card) => !came.has(card));
    if (news.length === 0 && now.length === depths.size) return;
    // An import that comes into sight as one over it is dismissed was there all along: it goes to the back.
    for (const card of news) if (cameBefore(card)) came.set(card, --first);
    const fresh = news.filter((card) => !came.has(card));
    for (const card of comeInOrder31(fresh, (one) => 'waits31' in one.dataset)) came.set(card, ++last);
    settleNow();
    now.sort((a, b) => (came.get(a) ?? 0) - (came.get(b) ?? 0));
    const was = depths;
    depths = new Map(now.map((card, i) => [card, now.length - 1 - i]));
    if (now.length < 2) {
      cards = [];
      rest();
      delete area.dataset['stack31'];
      area.style.removeProperty('--front31');
      for (const card of now) {
        delete card.dataset['stand31'];
        card.style.removeProperty('--behind31');
        card.style.order = '';
      }
      tell(0);
    } else {
      cards = now;
      listen();
      now.forEach((card, i) => {
        const depth = now.length - 1 - i;
        card.dataset['stand31'] = stands31(depth);
        card.style.setProperty('--behind31', String(depth));
        // "2 more" has the place just before the front one.
        card.style.order = String(depth === 0 ? now.length + 1 : i + 1);
      });
      area.style.setProperty('--front31', String(now.length));
      // One that was pressed away took the focus with it; the hand may be on nothing now.
      if (keyed && !held()) keyed = false;
      open = pointed || keyed || pinned;
      lay();
      const undrawn = Number(area.querySelector<HTMLElement>(MORE)?.dataset['more31'] ?? 0);
      tell(now.length - 1 + undrawn);
      if (pointed && (!at || !on(at.x, at.y))) point(false);
    }
    if (open || was.size === 0 || !moves()) return;
    for (const card of now) {
      const from = was.get(card);
      const to = depths.get(card) ?? 0;
      if (from === undefined || from === to || to > STACK31.deep) continue;
      const plan = { duration: CONSOLE_MOTION30.move, easing: CONSOLE_OUT30 };
      play31(card, stepFrames31(from, to, card.offsetWidth + 2 * STACK31.inset * to), plan);
      // Its words come out as it comes to the front.
      if (to === 0) for (const part of card.children) play31(part, [{ opacity: 0 }, { opacity: 1 }], plan);
    }
  };

  const comings = new win.MutationObserver(settle);
  comings.observe(area, { childList: true, subtree: true });
  const leave = keepsOrder31(area, settle);
  const unfollow = followShow31(() => {
    if (run.length > 0 && showAsked31()) settleNow();
  });
  settle();
  return {
    openAll: () => {
      if (!pointed) pinned = true;
      judge();
    },
    end: () => {
      comings.disconnect();
      leave();
      unfollow();
      settleNow();
      rest();
    },
  };
}

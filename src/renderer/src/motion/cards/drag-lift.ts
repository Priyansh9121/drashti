import { MIDDLE31, paintParts31 } from './cascade';
import {
  CONSOLE_GLIDE30,
  CONSOLE_LINEAR30,
  CONSOLE_MOTION30,
  CONSOLE_OUT30,
} from '../console/console-motion';
import { trackConsoleAnimation30 } from '../console/console-transition';
import { followShow31 } from '../showpieces/show-asked';
import { flourish31 } from '../showpieces/showpiece';
import './drag-lift.css';

/*
 * A row dragged by the mouse is lifted (alpha.31, the owner: "could be more better in all sense"): it is a card in the
 * hand with a deep shadow, its old place a hollow, the rows on both sides of the drop line make way for it, and it
 * lands in its place while the others glide to theirs. Refused, it flies back (motion/console/console-native-drag.ts, whose
 * drag this is). A flourish (motion/showpieces/showpiece.ts): while the show is on it is the quiet copy of before.
 *
 * Paint alone. The browser's own drag, its data and the drop stay as they are, and so does every row the pointer is
 * over: where a drop lands is read off the rows' own boxes, which never move for this.
 */
export const DRAG31 = {
  /** How far the first, second and third row on each side of the line make way; in a grid, the two beside it. */
  room: [10, 5, 2],
  across: [8, 3],
  roomMs: 160,
  /** How long a landing waits for its row to be in the list: the drop is saved first. */
  wait: 700,
} as const;
const LIST = '[data-testid="playlist-items"]';

/**
 * Where the rows in and near sight are, and the one in the hand. A deck out of sight is measured once, not each of its
 * slides: a playlist of 300 decks has 6,000, and their insides are not even laid out (ui/lists/far-rows.ts).
 */
export function placesInSight31<T extends Pick<Element, 'closest' | 'getBoundingClientRect'>>(
  rows: readonly T[],
  source: T,
  height: number,
): Map<T, DOMRect> {
  const near = (at: DOMRect) => at.bottom > -200 && at.top < height + 200;
  const decks = new Map<Element, boolean>();
  const places = new Map<T, DOMRect>();
  for (const row of rows) {
    const deck = row.closest('[data-item-row]');
    const seen = deck === null || (decks.get(deck) ?? near(deck.getBoundingClientRect()));
    if (deck) decks.set(deck, seen);
    if (row !== source && !seen) continue;
    const at = row.getBoundingClientRect();
    if (row === source || near(at)) places.set(row, at);
  }
  return places;
}

/** Which rows make way for a line before row `line`, and how far. None beside the dragged row's own place. */
export function roomFor31(
  line: number,
  own: { first: number; last: number } | null,
  rows: number,
  shifts: readonly number[] = DRAG31.room,
): Map<number, number> {
  const room = new Map<number, number>();
  if (own && line >= own.first && line <= own.last + 1) return room;
  const may = (row: number) => row >= 0 && row < rows && !(own && row >= own.first && row <= own.last);
  shifts.forEach((by, k) => {
    if (may(line - 1 - k)) room.set(line - 1 - k, -by);
    if (may(line + k)) room.set(line + k, by);
  });
  return room;
}
/** Where a row this high lies once dropped at a line, one from `above` it having left its room to the rows between. */
export function landingTop31(
  row: { top: number; bottom: number },
  side: 'before' | 'after',
  gap: number,
  height: number,
  above: boolean,
): number {
  if (side === 'before') return above ? row.top - gap - height : row.top;
  return above ? row.bottom - height : row.bottom + gap;
}
/** How solid a computed colour is. */
export function solid31(color: string): number {
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/u.exec(color);
  if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
  const comma = /^rgba\((?:[^,]+,){3}\s*([\d.]+)\)$/u.exec(color);
  return comma ? Number(comma[1]) : 1;
}

interface Place31 {
  left: number;
  top: number;
}
/** Where it was let go: in the list, whose rows come to it, or on something that takes it in. */
type Drop31 = { list: HTMLElement; to: Place31; stays: boolean } | { into: Place31 };

export interface Lift31 {
  /** Something went live while it was in the hand: `then` takes the card down, and the rows close up. */
  whenCalm: (then: () => void) => void;
  /** Flies to where it was dropped, from how it hangs in the hand; false where it was not. */
  land: (from: Keyframe, over: () => void) => boolean;
  /** Its shadow goes, as it flies back. */
  settle: () => void;
  /** Its place is whole again and the rows are where they belong. */
  end: () => void;
}

export function liftDrag31(
  source: HTMLElement,
  ghost: HTMLElement,
  box: DOMRect,
  hand: { clientX: number; clientY: number },
): Lift31 {
  const doc = source.ownerDocument;
  const middle = () => {
    const list = doc.querySelector<HTMLElement>(LIST);
    return { list, rows: list ? [...list.querySelectorAll<HTMLElement>(MIDDLE31)] : [] };
  };

  // Rows are drawn on the list's own ground: in the hand it has that ground with it, so nothing shows through.
  const grounds: string[] = [];
  let under = '';
  for (let node: Element | null = source; node && !under; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor;
    const solid = solid31(color);
    if (solid >= 1) under = color;
    else if (solid > 0) grounds.push(`linear-gradient(${color}, ${color})`);
  }
  Object.assign(ghost.style, {
    backgroundColor: under || 'var(--color-panel)',
    backgroundImage: grounds.join(', ') || 'none',
    transformOrigin: `${String(hand.clientX - box.left)}px ${String(hand.clientY - box.top)}px`,
    willChange: 'translate, rotate, scale',
  });
  ghost.setAttribute('data-drag-card31', '');
  const shadow = doc.createElement('span');
  shadow.setAttribute('data-drag-shadow31', '');
  ghost.prepend(shadow);
  shadow.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: CONSOLE_MOTION30.hover,
    easing: CONSOLE_OUT30,
  });
  source.setAttribute('data-lifted31', '');

  /** Rows drawn aside: what each part is on its way to, and what takes it there. */
  const aside = new Map<HTMLElement, { to: string; animation: Animation }>();
  const roomy = new Set<HTMLElement>();
  const own = new WeakSet<HTMLElement>();
  const partsOf = (row: HTMLElement) => {
    const parts = (paintParts31(row) as HTMLElement[]).filter((part) => {
      if (!aside.has(part) && getComputedStyle(part).translate !== 'none') own.add(part);
      return !own.has(part);
    });
    if (parts.length > 0) roomy.add(row);
    return parts;
  };
  /** Each part from where it is drawn now, `off` it by a place its row has just left, to where it goes. */
  const glide = (to: Map<HTMLElement, string>, off: Map<HTMLElement, Place31>, ms: number) => {
    const from = [...to].map(([part]) => {
      const [x = '0', y = '0'] = getComputedStyle(part).translate.replace('none', '0').split(' ');
      const by = off.get(part) ?? { left: 0, top: 0 };
      return `${String(parseFloat(x) + by.left)}px ${String(parseFloat(y) + by.top)}px`;
    });
    for (const row of roomy) row.setAttribute('data-roomy31', '');
    [...to].forEach(([part, goal], i) => {
      aside.get(part)?.animation.cancel();
      part.style.translate = goal;
      const animation = trackConsoleAnimation30(
        part.animate([{ translate: from[i] }, { translate: goal || 'none' }], {
          duration: ms,
          easing: CONSOLE_GLIDE30,
        }),
      );
      aside.set(part, { to: goal, animation });
      const over = () => {
        if (!goal && aside.get(part)?.animation === animation) aside.delete(part);
        if (aside.size > 0) return;
        for (const row of roomy) row.removeAttribute('data-roomy31');
        roomy.clear();
      };
      animation.addEventListener('finish', over, { once: true });
      animation.addEventListener('cancel', over, { once: true });
    });
  };
  const closeUp = () => {
    const back = new Map([...aside].filter(([, { to }]) => to !== '').map(([part]) => [part, '']));
    glide(back, new Map(), DRAG31.roomMs);
  };
  const spanOf = (rows: readonly HTMLElement[]) => {
    const name = source.matches('[data-testid="playlist-item"]') ? source.closest('[data-item-row]') : null;
    const mine = (row: HTMLElement) => row === source || (name?.contains(row) ?? false);
    const first = rows.findIndex(mine);
    return first < 0 ? null : { first, last: rows.findLastIndex(mine) };
  };
  const lineOf = (list: HTMLElement | null, rows: readonly HTMLElement[]) => {
    const row = list?.querySelector<HTMLElement>('[data-drop]');
    if (!row) return null;
    const side = row.dataset['drop'] === 'after' ? 'after' : 'before';
    const inside = (button: HTMLElement) => row.contains(button);
    const at = side === 'after' ? rows.findLastIndex(inside) + 1 : rows.findIndex(inside);
    const across =
      row.closest('[data-playlist-layout="grid"]') !== null &&
      !row.matches('[data-item-group="true"], [data-item-kind="header"]');
    return at < 0 || (side === 'after' && at === 0) ? null : ({ row, side, at, across } as const);
  };
  // The line moved, not the pointer: a few times in a drag.
  const makeWay = () => {
    const { list, rows } = middle();
    const line = lineOf(list, rows);
    const to = new Map<HTMLElement, string>(
      [...aside].filter(([, { to }]) => to !== '').map(([part]) => [part, '']),
    );
    if (line) {
      const beside = rows[line.side === 'after' ? line.at - 1 : line.at]?.getBoundingClientRect().top;
      const room = roomFor31(line.at, spanOf(rows), rows.length, line.across ? DRAG31.across : DRAG31.room);
      for (const [at, by] of room) {
        const row = rows[at];
        if (!row || (line.across && Math.abs(row.getBoundingClientRect().top - (beside ?? 0)) > 4)) continue;
        for (const part of partsOf(row))
          to.set(part, line.across ? `${String(by)}px 0px` : `0px ${String(by)}px`);
      }
    }
    for (const [part, goal] of to) if (aside.get(part)?.to === goal) to.delete(part);
    glide(to, new Map(), DRAG31.roomMs);
  };
  const lines = new MutationObserver(makeWay);
  lines.observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['data-drop'] });

  let dropped: Drop31 | null = null;
  /** The rows in sight, and where each was, for them to glide from once it is among them. */
  let places = new Map<HTMLElement, Place31>();
  let known = new Set<HTMLElement>();
  const read = (rows: readonly HTMLElement[]) => {
    places = placesInSight31(rows, source, innerHeight);
  };
  // Before anything else hears of it: the line is still in the list.
  const drop = (event: DragEvent) => {
    const { list, rows } = middle();
    const line = lineOf(list, rows);
    const target = event.target instanceof Element ? event.target : null;
    read(rows);
    known = new Set(rows);
    if (list && line) {
      const at = line.row.getBoundingClientRect();
      const mine = spanOf(rows);
      const stays = mine !== null && line.at >= mine.first && line.at <= mine.last + 1;
      const row = source.closest<HTMLElement>('li') ?? source;
      const gap = parseFloat(getComputedStyle(line.row).getPropertyValue('--drop-gap')) || 4;
      const top = landingTop31(
        at,
        line.side,
        gap,
        row.getBoundingClientRect().height,
        !line.across && mine !== null && mine.first < line.at,
      );
      dropped = { list, to: stays ? box : { left: at.left, top }, stays };
    } else if (list && rows.length === 0 && target?.closest('[data-testid="open-playlist"]')) {
      const at = list.getBoundingClientRect();
      dropped = { list, to: { left: at.left + 12, top: at.top + 8 }, stays: false };
    } else if (target) {
      const at = (target.closest('button, li, [data-testid]') ?? target).getBoundingClientRect();
      dropped = { into: { left: at.left + at.width / 2, top: at.top + Math.min(at.height, 80) / 2 } };
    }
  };
  addEventListener('drop', drop, true);

  let calm: (() => void) | null = null;
  const stopShow = followShow31(() => {
    if (!calm || flourish31()) return;
    lines.disconnect();
    closeUp();
    calm();
    calm = null;
  });
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    calm = null;
    stopShow();
    lines.disconnect();
    removeEventListener('drop', drop, true);
    source.removeAttribute('data-lifted31');
    closeUp();
  };
  const settle = () => {
    calm = null;
    shadow.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: CONSOLE_MOTION30.move,
      easing: CONSOLE_OUT30,
      fill: 'forwards',
    });
  };

  const land = (from: Keyframe, over: () => void): boolean => {
    if (!dropped || !flourish31()) return false;
    const landing = dropped;
    settle();
    const inList = 'list' in landing;
    const wayTo = (at: Place31, gone: boolean): Keyframe[] => [
      from,
      { opacity: 1, offset: 0.55 },
      {
        translate: `${String(at.left - box.left)}px ${String(at.top - box.top)}px`,
        rotate: '0deg',
        scale: '1',
        opacity: gone ? 0 : 1,
      },
    ];
    // Into a playlist in the left list, or Music: it goes small into what took it, under the hand that let it go.
    const taken = (at: Place31): Keyframe[] => [
      from,
      {
        translate: `${String(at.left - hand.clientX)}px ${String(at.top - hand.clientY)}px`,
        rotate: '0deg',
        scale: '0.3',
        opacity: 0,
      },
    ];
    const flight = trackConsoleAnimation30(
      ghost.animate(inList ? wayTo(landing.to, false) : taken(landing.into), {
        duration: CONSOLE_MOTION30.move,
        easing: CONSOLE_GLIDE30,
        fill: 'forwards',
      }),
    );
    let there = !inList || landing.stays;
    let flown = false;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      saved.disconnect();
      end();
      over();
    };
    const timer = setTimeout(finish, DRAG31.wait);
    const maybe = () => {
      if (there && flown) finish();
    };
    // Its row is in the list: the card goes to where that really is, and every other glides there from where it was.
    const saved = new MutationObserver(() => {
      if (!inList) return;
      const rows = [...landing.list.querySelectorAll<HTMLElement>(MIDDLE31)];
      const was = places.get(source);
      const now = source.isConnected && was ? source.getBoundingClientRect() : null;
      const moved = now && was && (Math.abs(now.top - was.top) > 1 || Math.abs(now.left - was.left) > 1);
      const mine = moved ? source : rows.find((row) => !known.has(row));
      const old = places;
      read(rows);
      const to = new Map<HTMLElement, string>();
      const off = new Map<HTMLElement, Place31>();
      for (const [row, at] of places) {
        const before = old.get(row);
        if (!before || row === mine || row === source) continue;
        const by = { left: before.left - at.left, top: before.top - at.top };
        if (Math.abs(by.left) < 1 && Math.abs(by.top) < 1) continue;
        for (const part of partsOf(row)) {
          to.set(part, '');
          off.set(part, by);
        }
      }
      glide(to, off, CONSOLE_MOTION30.move);
      if (!mine || there) return;
      there = true;
      const at = mine.getBoundingClientRect();
      const left = Math.max(0, CONSOLE_MOTION30.move - Number(flight.currentTime ?? 0));
      if (left > 0) (flight.effect as KeyframeEffect).setKeyframes(wayTo(at, mine !== source));
      // A new row says what it is as the card that brought it goes.
      if (mine !== source)
        for (const part of paintParts31(mine))
          trackConsoleAnimation30(
            part.animate([{ opacity: 0, offset: 0 }], {
              duration: CONSOLE_MOTION30.press,
              delay: Math.max(0, left - CONSOLE_MOTION30.press),
              easing: CONSOLE_LINEAR30,
              fill: 'backwards',
            }),
          );
      maybe();
    });
    if (inList) saved.observe(landing.list, { childList: true, subtree: true });
    lines.disconnect();
    closeUp();
    flight.addEventListener('finish', () => {
      flown = true;
      maybe();
    });
    flight.addEventListener('cancel', finish);
    return true;
  };
  return {
    whenCalm: (then) => {
      calm = then;
    },
    land,
    settle,
    end,
  };
}

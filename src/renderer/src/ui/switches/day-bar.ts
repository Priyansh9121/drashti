import { MORPH31 } from '../../motion/answers/answers';
import { inset31 } from '../../motion/showpieces/cut';
import { DAY_WIDE, foldAgain } from '../../operator/top-bar/top-bar-fold';
import { goStraight, now, partOf } from './day-crossing';
import { standAt } from './day-look';

/*
 * The sun switch in the top bar: at rest a round key; pressed, the pill grows out of it to the left, and all that stands
 * before it in the bar goes left with it, so nothing ever lies over anything; and back the same way (the owner, 25 Dec
 * 2026: "make all move to the left when opening the toggle and move to the right when it collapses"). The bar has its open
 * places the whole way: only what is drawn moves, and what is pressed is what is seen there.
 */

/** Out of its key, or back into it, in ms. */
const OPENS = 280;
/** Where the knob is as the round key: about the last stop's place. */
const KEY_AT = 3.1;

const groupOf = (whole: Element) => whole.closest<HTMLElement>('[data-top-group]');

/** The word in Audience and in Stage for how it stands: "Off", in some looks nothing for on. */
const wordsOf = (group: Element | null) => [
  ...(group?.querySelectorAll<HTMLElement>("[data-top-keys] [role='switch'] [data-header-words] > span") ??
    []),
];
const isShown = (word: Element) => getComputedStyle(word).display !== 'none';

/**
 * The bar takes its open places, or its closed ones. Open, each switch goes on saying what it said (day-switch.css): with
 * "Off" it is wider, and a press on it would move the keys under the hand.
 */
function widen(whole: Element, open: boolean): void {
  const group = groupOf(whole);
  if (open) for (const word of wordsOf(group)) word.dataset['daySays'] = isShown(word) ? 'word' : 'none';
  group?.toggleAttribute(DAY_WIDE, open);
  foldAgain();
}

type Places = ReadonlyMap<Element, DOMRect>;
/** All that stands before the switch, and every key of a tray by itself. */
function places(whole: Element): Places {
  const before = (part: Element | null) => {
    const all = [...(part?.parentElement?.children ?? [])];
    return part ? all.slice(0, all.indexOf(part)) : [];
  };
  // The tools too, where they are in the bar. What is live, before them, gives up the room.
  const tools = before(groupOf(whole));
  const parts = [
    ...tools.slice(tools.findIndex((part) => part.matches('[data-header-states]')) + 1),
    ...before(whole),
  ];
  const keys = [...(whole.parentElement?.querySelectorAll('[data-top-keys] > *') ?? [])].flatMap((key) =>
    key.matches("[role='group']") ? [...key.children] : [key],
  );
  return new Map([...parts, ...keys].map((part) => [part, part.getBoundingClientRect()]));
}

/** What a part has of its way, and how much of its width is not there yet: with the bar closed, and with it open. */
interface Way {
  part: Element;
  box: DOMRect;
  far: [shut: number, open: number];
  less: [shut: number, open: number];
}
/** The words that came while it was open. */
let came: HTMLElement[] = [];
/**
 * The bar being open. All of it is one width closed and open, but for a switch that was pressed meanwhile: on its way it
 * has its wider word, which comes out, or goes, under the edge of its key.
 */
function waysOf(whole: Element): Way[] {
  const group = groupOf(whole);
  const open = places(whole);
  group?.toggleAttribute(DAY_WIDE, false);
  const shut = places(whole);
  came = wordsOf(group).filter((word) => word.dataset['daySays'] === 'none' && isShown(word));
  group?.toggleAttribute(DAY_WIDE, true);
  for (const word of came) delete word.dataset['daySays'];
  const now = came.length > 0 ? places(whole) : open;
  const to = (all: Places, part: Element, edge: 'left' | 'right' | 'width') =>
    (all.get(part)?.[edge] ?? 0) - (now.get(part)?.[edge] ?? 0);
  return [...now].map(([part, box]) => {
    const tray = part.parentElement?.closest('[data-top-keys]');
    // A tray goes with its right end, and each key in it from place to place.
    const far = (all: Places) =>
      tray ? to(all, part, 'left') - to(all, tray, 'right') : to(all, part, 'right');
    return {
      part,
      box,
      far: [far(shut), far(open)],
      less: [-to(shut, part, 'width'), -to(open, part, 'width')],
    };
  });
}

/** The movement now: from how far open to how far, from 0 to 1. */
interface Grows {
  whole: Element;
  from: number;
  to: number;
  ways: Way[];
  moves: Animation[];
}
let grows: Grows | null = null;
const openNow = ({ from, to, moves }: Grows): number => from + (to - from) * partOf(moves);

/** What is on its way for this switch: another's went with its bar. */
const goingOn = (whole: Element) => (grows?.whole === whole ? grows : null);

/** True once it is there, still drawn as it came until `rest`; false if it was turned round on the way. */
async function grow(whole: HTMLElement, open: boolean, stop: number, ways: Way[]): Promise<boolean> {
  const old = goingOn(whole);
  const from = old ? openNow(old) : open ? 0 : 1;
  const to = open ? 1 : 0;
  const { width, height } = whole.getBoundingClientRect();
  const by = width - height;
  const over = (draw: (part: number) => Keyframe) =>
    Array.from({ length: 13 }, (_, i) => draw(from + ((to - from) * i) / 12));
  const x = (much: number): Keyframe => ({ transform: `translateX(${String(much)}px)` });
  const timing = { duration: OPENS, easing: MORPH31, fill: 'both' } as const;
  const [cut, pill] = whole.querySelectorAll('[data-day-grows], [data-day-grows] > *');
  const moves = [
    ...ways.map(({ part, box, far, less }) => {
      const at = ([shut, wide]: [number, number], p: number) => shut + (wide - shut) * p;
      // A tray at its left end, a key at its right one; its foot and its shade are outside its box.
      const inset = (much: number) =>
        part.matches('[data-top-keys]')
          ? inset31(box, [-2, -12, -12, much], '11px 0 0 11px')
          : inset31(box, [-2, much, -12, -2]);
      const cuts = Math.max(...less) > 0.5;
      return part.animate(
        over((p) => ({ ...x(at(far, p)), ...(cuts && { clipPath: inset(at(less, p)) }) })),
        timing,
      );
    }),
    // The pill stands in its place from the first and is uncovered from its key on.
    ...(cut
      ? [
          cut.animate(
            over((p) => x((1 - p) * by)),
            timing,
          ),
        ]
      : []),
    ...(pill
      ? [
          pill.animate(
            over((p) => x((p - 1) * by)),
            timing,
          ),
        ]
      : []),
    ...[...whole.querySelectorAll('[data-day-key]')].map((key) =>
      key.animate(
        over((p) => ({ opacity: Math.max(0, 1 - p / 0.15) })),
        timing,
      ),
    ),
  ];
  const mine: Grows = { whole, from, to, ways, moves };
  grows = mine;
  for (const move of old?.moves ?? []) move.cancel();
  whole.dataset['dayMoving'] = '';
  const face = whole.querySelector('[data-day-switch]');
  if (face && stop >= 0) {
    const wide = standAt(stop);
    const key = { ...wide, at: KEY_AT };
    void goStraight([face], (old && now(face)) ?? (open ? key : wide), open ? wide : key, OPENS);
  }
  await Promise.allSettled(moves.map((move) => move.finished));
  return grows === mine;
}
/** Nothing of the bar moves any more: everything is drawn where it is. */
function rest(whole: HTMLElement): void {
  for (const move of grows?.moves ?? []) move.cancel();
  grows = null;
  delete whole.dataset['dayMoving'];
}
/** What a hand has pressed on its way stays under it until it lets go. */
addEventListener(
  'pointerdown',
  () => {
    const held = grows;
    if (!held) return;
    // At the place it has now: paused alone, a movement goes on until the next frame.
    for (const move of held.moves) {
      const { currentTime } = move;
      move.pause();
      move.currentTime = currentTime;
    }
    const on = () => {
      if (grows === held) for (const move of held.moves) move.play();
    };
    const lets = new AbortController();
    for (const type of ['pointerup', 'pointercancel'])
      addEventListener(
        type,
        () => {
          lets.abort();
          // Once its click is through.
          setTimeout(on);
        },
        { capture: true, signal: lets.signal },
      );
  },
  true,
);

/** `draw` puts the pill there, or takes it away; `moves`, whether it is seen to open. */
export interface DayBar {
  stop: number;
  moves: boolean;
  draw: () => void;
}
/** The switch opens; half closed, it turns round. */
export async function openDay(whole: HTMLElement, { stop, moves, draw }: DayBar): Promise<void> {
  let ways = goingOn(whole)?.ways;
  if (!ways) {
    // The bar's new places and the first of the movement in one turn, before either is seen.
    widen(whole, true);
    draw();
    if (moves) ways = waysOf(whole);
  }
  if (!ways || !(await grow(whole, true, stop, ways))) return;
  for (const word of came) word.dataset['daySays'] = 'none';
  rest(whole);
}
/** The switch closes; true once it has. */
export async function shutDay(whole: HTMLElement, { stop, moves, draw }: DayBar): Promise<boolean> {
  if (moves && !(await grow(whole, false, stop, goingOn(whole)?.ways ?? waysOf(whole)))) return false;
  widen(whole, false);
  draw();
  rest(whole);
  return true;
}

import { cascadeRows31, comeIn31, holdParts31, layToday31, seenRows31, slideIn31 } from '../cards/cascade';
import { CONSOLE_GLIDE30, CONSOLE_MOTION30 } from '../console/console-motion';
import { stopConsoleAnimations30 } from '../console/console-transition';
import { followShow31, showAsked31 } from './show-asked';
import { showpiece31, useBuilding31 } from './showpiece';
import { lay31 } from './window-change';

/*
 * The window builds itself, once, as the opening's photo clears (alpha.31, the owner's twenty hero movements of 23 Dec:
 * his 4th, 5th, 8th and 10th): the lists swing in from the left, the middle rises, Today's words unfold and its cards are
 * laid on it, the tools come in from the right one after another, and a light runs once along the top bar.
 *
 * LIVE's picture, Up next, Back, Next, Oops, the bar with Black-out and Clear all, the Wallpaper and the top bar's own
 * keys are not in it: they stand in their places under the photo and are only uncovered. Slides in the middle keep their
 * places too: only what is drawn on them comes in (cascade.ts).
 *
 * The window under it is whole and works from before its first frame: every part is in the page, is moved by its paint
 * alone and by a few pixels, and takes the press wherever it is drawn, so nothing is usable any later for it
 * (OpeningAtStart.tsx lets presses through from here on). A showpiece (showpiece.ts), but with no hand asked for: none
 * has touched the window yet. It ends at once, everything in its place, for a key or for anything that goes live.
 */
export const BUILD31 = {
  /** So far into the photo's clearing: a good half of it is gone, and the first part is seen from its first frame. */
  into: 210,
  /** Every part is in its place by here, counted from then; the greeting's last small word comes a little later. */
  all: 700,
  // No corner of a part is drawn further than 28 px from its place, its lean counted in (window-build.test.ts).
  lists: { at: 0, ms: 460, from: 18, turn: 6 },
  middle: { at: 40, ms: 460, from: 20, turn: 4 },
  words: 60,
  cards: 200,
  tools: { at: 110, step: 26, ms: 320, from: 18, turn: 36 },
  shine: 80,
} as const;
/** The tools after this one come with it, however many a window has. */
const LAST_TOOL = 10;
interface Size {
  width: number;
  height: number;
}
/** How near the eye is to a tool: nearer, a small thing turns as plainly as a large one. Never nearer than it is wide. */
const TOOL_EYE = 420;
/** A tool wider than this turns the less the wider it is, as Simple Mode's Audio, alone in its row, is. */
const WIDE_TOOL = 240;
/** And to a panel: further from a large one, whose corners the same lean would take further than a small one's. */
const eye = ({ width, height }: Size): number => Math.max(1200, (width * height) / 220);

/** When a tool comes in, after the window's first part. */
export const toolDelay31 = (tool: number): number =>
  BUILD31.tools.at + Math.min(tool, LAST_TOOL) * BUILD31.tools.step;

const px = (n: number) => `${String(n)}px`;
const deg = (n: number) => `${String(n)}deg`;

/** The lists, hung on the window's edge like a door: the far side comes forward as they slide in. */
const listsFrom = (size: Size) => {
  const { from, turn } = BUILD31.lists;
  const half = size.width / 2;
  return `perspective(${px(eye(size))}) translateX(${px(-from - half)}) rotateY(${deg(turn)}) translateX(${px(half)})`;
};
/** The middle, leaning back as it comes up. */
const middleFrom = (size: Size) =>
  `perspective(${px(eye(size))}) translateY(${px(BUILD31.middle.from)}) rotateX(${deg(BUILD31.middle.turn)})`;
/** A tool, its near side first, turning to face the operator. */
const toolFrom = (width: number) => {
  const turn = BUILD31.tools.turn * Math.min(1, WIDE_TOOL / width);
  return `perspective(${px(Math.max(TOOL_EYE, width))}) translateX(${px(BUILD31.tools.from)}) rotateY(${deg(turn)})`;
};

/** The light over the metal of the top bar, once from end to end. */
function shine(after: number): void {
  const bar = document.querySelector('[data-header]')?.getBoundingClientRect();
  if (!bar) return;
  lay31('build', ['shine'], ([light]) => {
    if (!light?.parentElement) return [];
    light.parentElement.style.height = px(bar.height);
    return [
      light.animate(
        { transform: [`translateX(${px(-light.offsetWidth)})`, `translateX(${px(bar.width)})`] },
        { duration: CONSOLE_MOTION30.shine, delay: after, easing: CONSOLE_GLIDE30, fill: 'both' },
      ),
    ];
  });
}

const PRESS = ['pointerdown', 'pointerup', 'pointercancel', 'pointermove'] as const;
let asked = false;
let end: (() => void) | null = null;

/**
 * The window builds itself, from `after` ms on, and until then waits where it comes from, under the photo. Says whether
 * it does. Asked once a page, as the opening goes: never as the window comes back or its mode changes.
 */
export function buildWindow31(after: number): boolean {
  if (asked) return false;
  asked = true;
  useBuilding31.setState({ words: after + BUILD31.words });
  if (!showpiece31()) {
    useBuilding31.setState({ words: null });
    return false;
  }
  const lists = document.querySelector<HTMLElement>(
    // Simple Mode has its Wallpaper in the same column: there the playlists alone.
    '[data-arrangement-slot="left"], [data-testid="simple-mode"] [data-testid="playlists"]',
  );
  const middle = document.querySelector<HTMLElement>('[data-testid="column-middle"] > main');
  const today = middle?.querySelector('[data-today]') ?? null;
  // Every place is read before the first part moves.
  const size = (of: HTMLElement): Size => ({ width: of.offsetWidth, height: of.offsetHeight });
  const listsStart = lists && listsFrom(size(lists));
  const middleStart = middle && today && middleFrom(size(middle));
  const slides = middle && !today ? seenRows31(middle) : [];
  // The rail's empty room for its open tool's panel is no tool.
  const tools = [
    ...document.querySelectorAll<HTMLElement>('[data-testid="tool-rail-scroll"] > :not([data-tool-room])'),
  ].map((tool) => ({ tool, start: toolFrom(tool.offsetWidth) }));
  shine(after + BUILD31.shine);
  // The two panels gather way as the photo thins, and are at their quickest once it has all but gone.
  if (listsStart) slideIn31(lists, listsStart, after + BUILD31.lists.at, BUILD31.lists.ms, CONSOLE_GLIDE30);
  if (middleStart)
    slideIn31(middle, middleStart, after + BUILD31.middle.at, BUILD31.middle.ms, CONSOLE_GLIDE30);
  else if (middle) comeIn31(middle, { opacity: 0 }, after + BUILD31.middle.at);
  if (today) layToday31(after + BUILD31.cards);
  else cascadeRows31(slides, undefined, after + BUILD31.cards);
  tools.forEach(({ tool, start }, i) => {
    slideIn31(tool, start, after + toolDelay31(i), BUILD31.tools.ms);
  });
  const over = () => {
    end = null;
    clearTimeout(timer);
    leave();
    window.removeEventListener('keydown', endBuild31, true);
    for (const kind of PRESS) window.removeEventListener(kind, press, true);
    holdParts31(false);
    useBuilding31.setState({ words: null });
  };
  const whole = after + BUILD31.all + CONSOLE_MOTION30.move;
  let timer = setTimeout(over, whole);
  const leave = followShow31(() => {
    if (showAsked31()) endBuild31();
  });
  window.addEventListener('keydown', endBuild31, true);
  // What is pressed stands still under the finger until it is let go, however long that is, or the click would find
  // something else there. What stood still has its way before it yet: the end is counted anew from there.
  let held = false;
  const press = (event: PointerEvent) => {
    const down = event.type === 'pointerdown';
    // Let go where nothing heard it, a move has no button down.
    if (event.type === 'pointermove' && !(held && event.buttons === 0)) return;
    if (down === held) return;
    held = down;
    holdParts31(held);
    clearTimeout(timer);
    if (!held) timer = setTimeout(over, whole);
  };
  for (const kind of PRESS) window.addEventListener(kind, press, true);
  end = over;
  return true;
}

/** At once, everything in its place: a key, or something live. */
export function endBuild31(): void {
  if (!end) return;
  end();
  stopConsoleAnimations30();
}

import { cascadeRows31, comeIn31, layToday31, seenRows31 } from './cascade31';
import { CONSOLE_GLIDE30, CONSOLE_MOTION30 } from './console-motion30';
import { stopConsoleAnimations30 } from './console-transition30';
import { followShow31, showAsked31 } from './show-asked31';
import { showpiece31, useBuilding31 } from './showpiece31';
import { lay31 } from './window-change31';

/*
 * The window builds itself, once, as the opening's photo clears (alpha.31, the owner's twenty hero movements of 23 Dec:
 * his 4th, 5th, 8th and 10th): the lists swing in from the left, the middle rises, Today's words unfold and its cards are
 * laid on it, the tools come in from the right one after another, and a light runs once along the top bar.
 *
 * LIVE's picture, Up next, Back, Next, Oops, the bar with Black-out and Clear all, the Wallpaper and the top bar's own
 * keys are not in it: they stand in their places under the photo and are only uncovered. Slides in the middle keep their
 * places too: only what is drawn on them comes in (cascade31.ts).
 *
 * The window under it is whole and works from before its first frame: every part is in the page, is moved by its paint
 * alone and by a few pixels, and takes the press wherever it is drawn, so nothing is usable any later for it
 * (OpeningAtStart.tsx lets presses through from here on). A showpiece (showpiece31.ts), but with no hand asked for: none
 * has touched the window yet. It ends at once, everything in its place, for a key or for anything that goes live.
 */
export const BUILD31 = {
  /** So far into the photo's clearing: a good half of it is gone, and the first part is seen from its first frame. */
  into: 210,
  /** Every part is in its place by here, counted from then. */
  all: 700,
  lists: { at: 0, ms: 420, from: 28, turn: 16 },
  middle: { at: 40, ms: 420, from: 18, turn: 5 },
  words: 60,
  cards: 170,
  tools: { at: 90, step: 28, ms: 320, from: 24, turn: 38 },
  shine: 80,
} as const;
/** The tools after this one come with it, however many a window has. */
const LAST_TOOL = 10;
/** How near the eye is to a panel, and to a tool: nearer, a small thing turns as plainly as a large one. */
const EYE = { panel: 1200, tool: 420 } as const;

/** When a tool comes in, after the window's first part. */
export const toolDelay31 = (tool: number): number =>
  BUILD31.tools.at + Math.min(tool, LAST_TOOL) * BUILD31.tools.step;

const px = (n: number) => `${String(n)}px`;
const deg = (n: number) => `${String(n)}deg`;

/** The lists, hung on the window's edge like a door: the far side comes forward as they slide in. */
const listsFrom = (width: number) => {
  const { from, turn } = BUILD31.lists;
  return `perspective(${px(EYE.panel)}) translateX(${px(-from - width / 2)}) rotateY(${deg(turn)}) translateX(${px(width / 2)})`;
};
/** The middle, leaning back as it comes up. */
const middleFrom = () =>
  `perspective(${px(EYE.panel)}) translateY(${px(BUILD31.middle.from)}) rotateX(${deg(BUILD31.middle.turn)})`;
/** A tool, turning to face the operator. */
const toolFrom = () =>
  `perspective(${px(EYE.tool)}) translateX(${px(BUILD31.tools.from)}) rotateY(${deg(-BUILD31.tools.turn)})`;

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
  const width = lists?.offsetWidth ?? 0;
  const slides = middle && !today ? seenRows31(middle) : [];
  shine(after + BUILD31.shine);
  if (lists)
    comeIn31(lists, { opacity: 0, transform: listsFrom(width) }, after + BUILD31.lists.at, BUILD31.lists.ms);
  if (middle)
    comeIn31(
      middle,
      { opacity: 0, ...(today && { transform: middleFrom() }) },
      after + BUILD31.middle.at,
      BUILD31.middle.ms,
    );
  if (today) layToday31(after + BUILD31.cards);
  else cascadeRows31(slides, undefined, after + BUILD31.cards);
  document.querySelectorAll('[data-testid="tool-rail-scroll"] > *').forEach((tool, i) => {
    comeIn31(tool, { opacity: 0, transform: toolFrom() }, after + toolDelay31(i), BUILD31.tools.ms);
  });
  const over = () => {
    end = null;
    clearTimeout(timer);
    leave();
    window.removeEventListener('keydown', endBuild31, true);
    useBuilding31.setState({ words: null });
  };
  const timer = setTimeout(over, after + BUILD31.all + CONSOLE_MOTION30.page);
  const leave = followShow31(() => {
    if (showAsked31()) endBuild31();
  });
  window.addEventListener('keydown', endBuild31, true);
  end = over;
  return true;
}

/** At once, everything in its place: a key, or something live. */
export function endBuild31(): void {
  if (!end) return;
  end();
  stopConsoleAnimations30();
}

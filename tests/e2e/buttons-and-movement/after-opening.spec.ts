import { expect, type Page, test } from '@playwright/test';
import { openingHeld, simpleUsedOnce, usedOnce } from './after-opening';
import { letOpeningGo } from '../pictures/opening-hold';
import { holdStill, type PageGlobals } from '../helpers/helpers';

/*
 * As the opening's photo goes, the window under it is simply there (alpha.33, the owner's word of 29 Dec 2026: "no opening
 * animations"): with everything allowed to move, no part of it comes in, and no light or word plays. Today's cards are
 * laid one after another only when the mouse opens it. Placeholder names only.
 */
const STANDS = {
  'LIVE’s picture': '[data-testid="live-preview"]',
  'the LIVE column': '[data-arrangement-slot="live"]',
  Next: '[data-testid="show-next"]',
  Back: '[data-testid="show-back"]',
  Oops: '[data-testid="show-oops"]',
  'Black-out': '[data-testid="blackout-button"]',
  'Clear all': '[data-bar-room="clear-all"] button',
  'the bottom bar': '[data-arrangement-slot="bar"]',
  'the Wallpaper': '[data-arrangement-slot="wallpaper"]',
  'the top bar': '[data-testid="app-header"]',
} as const;
const STANDS_IN_SIMPLE = {
  'LIVE’s picture': '[data-testid="live-preview"]',
  Next: '[data-testid="show-next"]',
  Back: '[data-testid="show-back"]',
  'Black-out': '[data-testid="simple-blackout"]',
  'Clear all': '[data-testid="simple-clear-all"]',
  'the Wallpapers': '[data-left-column] [data-testid="wallpapers"]',
  'the top bar': '[data-header]',
} as const;
const MOVES = {
  lists: '[data-arrangement-slot="left"], [data-testid="simple-mode"] [data-testid="playlists"]',
  middle: '[data-testid="column-middle"] > main',
  cards: '.today-card, .today-recent > li, .today-quick > li, .today-steps > li',
  tools: '[data-testid="tool-rail-scroll"] > *',
  over: '[data-showpiece], [data-showpiece] *',
} as const;

interface Movement {
  part: string;
  delay: number;
  ms: number;
  properties: string[];
  /** What it holds of the show, or lies in: nothing, always. */
  show: string[];
}
interface Seen {
  movements: Movement[];
  /** Where each part of the show was, in every frame: one place each. */
  places: Record<string, string[]>;
  /** The furthest any edge of the lists, the middle, a tool or a card was drawn from its place, in px. */
  furthest: number;
  frames: number;
  /** Whether the greeting's words unfolded, and whether the line was ever drawn under them a second time. */
  greeting: { unfolds: boolean; twice: boolean };
}
type SeenGlobals = typeof globalThis & { afterOpening?: Seen };

/** From here on the page itself notes every movement as it is made, and in every frame where each part is. */
async function watch(win: Page, stands: Record<string, string> = STANDS): Promise<void> {
  await win.evaluate(
    ({ stands, moves }) => {
      const seen: Seen = {
        movements: [],
        places: {},
        furthest: 0,
        frames: 0,
        greeting: { unfolds: false, twice: false },
      };
      (globalThis as SeenGlobals).afterOpening = seen;
      const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
      Element.prototype.animate = function (this: Element, frames, options) {
        const part = Object.entries(moves).find(([, words]) => this.matches(words))?.[0];
        const animation = own.call(this, frames, options);
        if (part) {
          const { delay = 0, duration } = animation.effect?.getTiming() ?? {};
          seen.movements.push({
            part,
            delay,
            ms: Number(duration),
            properties: [
              ...new Set(
                ((animation.effect as KeyframeEffect | null)?.getKeyframes() ?? [])
                  .flatMap((frame) => Object.keys(frame))
                  .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
              ),
            ].sort(),
            show: Object.entries(stands)
              .filter(([, words]) => {
                const of = document.querySelector(words);
                return of !== null && part !== 'over' && (this.contains(of) || of.contains(this));
              })
              .map(([name]) => name),
          });
        }
        return animation;
      };
      const others = [moves.lists, moves.middle, moves.tools, moves.cards].flatMap((words) => [
        ...document.querySelectorAll(words),
      ]);
      const edgesOf = (part: Element) => {
        const { left, top, right, bottom } = part.getBoundingClientRect();
        return [left, top, right, bottom];
      };
      const homes = others.map(edgesOf);
      const off = (part: Element, i: number) =>
        Math.max(...edgesOf(part).map((edge, n) => Math.abs(edge - (homes[i]?.[n] ?? edge))));
      const look = () => {
        seen.frames++;
        const line = document.querySelector('[data-today-greeting]:has([data-word-reveal])');
        if (line) {
          seen.greeting.unfolds = true;
          if (getComputedStyle(line).backgroundImage !== 'none') seen.greeting.twice = true;
        }
        for (const [name, words] of Object.entries(stands)) {
          const box = document.querySelector(words)?.getBoundingClientRect();
          const at = box
            ? [box.x, box.y, box.width, box.height].map((n) => n.toFixed(2)).join(' ')
            : 'not there';
          const known = (seen.places[name] ??= []);
          if (!known.includes(at)) known.push(at);
        }
        others.forEach((part, i) => {
          if (part.isConnected) seen.furthest = Math.max(seen.furthest, off(part, i));
        });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    },
    { stands, moves: MOVES },
  );
}
const seen = (win: Page) =>
  win.evaluate(() => {
    const now = (globalThis as SeenGlobals).afterOpening;
    if (!now) throw new Error('nothing is watched');
    return now;
  });
const over = (win: Page) => expect(win.getByTestId('opening-start')).toHaveCount(0);
/** Nothing left running or lying about: every part in its place. */
const inPlace = (win: Page) =>
  expect
    .poll(() =>
      win.evaluate(
        (moves) =>
          document
            .getAnimations()
            .filter(
              ({ effect }) =>
                effect instanceof KeyframeEffect &&
                Object.values(moves).some((words) => effect.target?.matches(words)),
            ).length + document.querySelectorAll('[data-showpiece], [data-cascade]').length,
        MOVES,
      ),
    )
    .toBe(0);
const middleOf = async (win: Page, words: string) => {
  const box = await win.locator(words).first().boundingBox();
  if (!box) throw new Error(`Not in the window: ${words}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const blackout = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.blackout);

for (const { mode, size } of [
  { mode: 'pro', size: { width: 1440, height: 860 } },
  { mode: 'pro', size: { width: 2560, height: 1400 } },
  { mode: 'simple', size: { width: 1440, height: 860 } },
] as const)
  test(`as the photo goes the window is simply there, whole and in its place (${mode}, ${String(size.width)} px)`, async () => {
    test.setTimeout(120_000);
    const simple = mode === 'simple';
    const stands = simple ? STANDS_IN_SIMPLE : STANDS;
    const { app, win } = await openingHeld(await (simple ? simpleUsedOnce() : usedOnce()), size);
    try {
      await watch(win, stands);
      await letOpeningGo(win);
      await over(win);
      await win.evaluate(async () => {
        for (let frame = 0; frame < 60; frame++) await new Promise((drawn) => requestAnimationFrame(drawn));
      });
      const { movements, places, furthest, frames, greeting } = await seen(win);
      expect(movements).toEqual([]);
      expect(furthest).toBe(0);
      expect(greeting).toEqual({ unfolds: false, twice: false });
      for (const name of Object.keys(stands)) {
        expect(places[name], `${name}, in ${String(frames)} frames`).toHaveLength(1);
        expect(places[name], name).not.toContain('not there');
      }
      await inPlace(win);
    } finally {
      await app.close();
    }
  });

test('a press on the photo is the opening’s own, and the next one acts at once', async () => {
  test.setTimeout(120_000);
  const { app, win } = await openingHeld(await usedOnce());
  try {
    const at = await middleOf(win, STANDS['Black-out']);
    await win.mouse.click(at.x, at.y);
    await holdStill(
      async () => !(await blackout(win)),
      400,
      'the click that ended the opening is not Black-out’s',
    );
    await win.mouse.click(at.x, at.y);
    await expect.poll(() => blackout(win)).toBe(true);
  } finally {
    await app.close();
  }
});

test('Today’s cards are laid one after another as the mouse opens it, and are simply there for a key', async () => {
  test.setTimeout(120_000);
  const { app, win } = await openingHeld(await usedOnce());
  try {
    await letOpeningGo(win);
    await over(win);
    await watch(win);
    const laid = async () => (await seen(win)).movements.filter(({ part }) => part === 'cards');
    const leave = async () => {
      await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder youth' }).click();
      await expect(win.getByTestId('today')).toHaveCount(0);
    };
    await leave();
    await win.getByTestId('drashti-home').click();
    await expect(win.getByTestId('today')).toBeVisible();
    await expect.poll(async () => (await laid()).length).toBeGreaterThan(3);
    const cards = await laid();
    // Seven are there: Continue, two recent playlists and four quick starts. Six slide, the seventh only comes up.
    const slide = cards.filter(({ properties }) => properties.includes('transform'));
    expect(slide.map(({ delay }) => delay)).toEqual([0, 45, 90, 135, 180, 225]);
    expect(cards.filter(({ properties }) => properties.includes('opacity'))).toHaveLength(7);
    await expect(win.locator('[data-today-greeting] [data-word-reveal]')).toHaveCount(0);
    expect((await seen(win)).greeting).toEqual({ unfolds: true, twice: false });
    expect(Math.max(...cards.map(({ delay, ms }) => delay + ms))).toBeLessThanOrEqual(550);
    await inPlace(win);

    await leave();
    await win.getByTestId('drashti-home').focus();
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('today')).toBeVisible();
    await win.evaluate(async () => {
      for (let frame = 0; frame < 20; frame++) await new Promise((drawn) => requestAnimationFrame(drawn));
    });
    expect(await laid()).toHaveLength(cards.length);
  } finally {
    await app.close();
  }
});

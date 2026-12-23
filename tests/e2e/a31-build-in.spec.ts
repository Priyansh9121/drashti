import { expect, type Page, test } from '@playwright/test';
import { letGo, openingHeld, simpleUsedOnce, usedOnce } from './a31-build-in';
import { holdStill, type PageGlobals } from './helpers';

/*
 * The window builds itself once, as the opening's photo clears (alpha.31, the owner's hero movements of 23 Dec:
 * motion/window-build31.ts), and Today's cards are laid one after another whenever it is opened by the mouse. What the
 * show is run with never moves, a press in the middle of it counts, and with something live, in Calm or Reduced, or on a
 * slow computer the window is simply there. Placeholder names only.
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
  'the Wallpapers': 'section:has([aria-label="Wallpapers"], [aria-label="No wallpapers yet"])',
  'the top bar': '[data-header]',
} as const;
const MOVES = {
  lists: '[data-arrangement-slot="left"], [data-testid="simple-mode"] [data-testid="playlists"]',
  middle: '[data-testid="column-middle"] > main',
  cards: '.today-card, .today-recent > li, .today-quick > li, .today-steps > li',
  tools: '[data-testid="tool-rail-scroll"] > *',
  shine: '[data-showpiece31="build"] > *',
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
  pressed: boolean;
  /** How far the part under that press was drawn from its place, in px. */
  pressedOff: number;
}
type SeenGlobals = typeof globalThis & { build31?: Seen; made31?: Animation[] };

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
        pressed: false,
        pressedOff: 0,
      };
      (globalThis as SeenGlobals).build31 = seen;
      const made: Animation[] = [];
      (globalThis as SeenGlobals).made31 = made;
      const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
      Element.prototype.animate = function (this: Element, frames, options) {
        const part = Object.entries(moves).find(([, words]) => this.matches(words))?.[0];
        const animation = own.call(this, frames, options);
        if (part) {
          made.push(animation);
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
                return of !== null && part !== 'shine' && (this.contains(of) || of.contains(this));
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
      addEventListener(
        'pointerdown',
        ({ target }) => {
          if (seen.pressed) return;
          seen.pressed = true;
          others.forEach((part, i) => {
            if (target instanceof Node && part.contains(target))
              seen.pressedOff = Math.max(seen.pressedOff, off(part, i));
          });
        },
        true,
      );
      const look = () => {
        seen.frames++;
        const line = document.querySelector('[data-today-greeting]:has([data-word-reveal31])');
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
    const now = (globalThis as SeenGlobals).build31;
    if (!now) throw new Error('nothing is watched');
    return now;
  });
const kinds = async (win: Page) => [...new Set((await seen(win)).movements.map(({ part }) => part))].sort();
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
            ).length + document.querySelectorAll('[data-showpiece31], [data-cascade31]').length,
        MOVES,
      ),
    )
    .toBe(0);
/**
 * The photo goes on, and is held with the build as both stand `after` ms into it, so that the slowest computer is in the
 * middle of it; how many movements are under way then.
 */
async function letGoAndHoldAt(win: Page, after: number): Promise<number> {
  // The page waits for it before the photo goes on: however late this answers, it is held in time.
  const held = win.evaluate(async (ms) => {
    const CLEARS = 1550;
    const BUILDS = 210;
    const frame = () => new Promise((drawn) => requestAnimationFrame(drawn));
    const { build31: now, made31: made = [] } = globalThis as SeenGlobals;
    const photo = document.querySelector('[data-testid="opening-start"]');
    while (made.length === 0) await frame();
    for (const part of photo?.getAnimations({ subtree: true }) ?? []) {
      part.pause();
      part.currentTime = CLEARS + BUILDS + ms;
    }
    const first = Math.min(...(now?.movements ?? []).map(({ delay }) => delay));
    for (const move of made) {
      move.pause();
      move.currentTime = first + ms;
    }
    // From here on the photo takes no press.
    while (photo && getComputedStyle(photo).pointerEvents !== 'none') {
      if (!photo.isConnected) throw new Error('the opening was over before it could be held');
      await frame();
    }
    await frame();
    return made.filter(({ playState }) => playState === 'paused').length;
  }, after);
  await letGo(win);
  return held;
}
/** What is still held goes on to its place. */
const goOn = (win: Page) =>
  win.evaluate(() => {
    for (const move of (globalThis as SeenGlobals).made31 ?? []) if (move.playState === 'paused') move.play();
  });
const middleOf = async (win: Page, words: string) => {
  const box = await win.locator(words).first().boundingBox();
  if (!box) throw new Error(`Not in the window: ${words}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const blackout = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.blackout);

for (const size of [
  { width: 1440, height: 860 },
  { width: 2560, height: 1400 },
])
  test(`the window builds itself once as the photo clears, and nothing the show is run with moves (${String(size.width)} px)`, async () => {
    test.setTimeout(120_000);
    const { app, win } = await openingHeld(await usedOnce(), {}, size);
    try {
      await watch(win);
      await letGo(win);
      // The greeting's words unfold with it, though no mouse has moved yet.
      await expect(win.locator('[data-today] [data-word-reveal31]').first()).toBeAttached();
      await over(win);
      await inPlace(win);
      await expect(win.locator('[data-today] [data-word-reveal31]')).toHaveCount(0);

      const { movements, places, furthest, frames, greeting } = await seen(win);
      expect(await kinds(win)).toEqual(['cards', 'lists', 'middle', 'shine', 'tools']);
      expect(movements.filter(({ part }) => part === 'cards').length).toBeGreaterThan(3);
      expect(movements.filter(({ part }) => part === 'tools').length).toBeGreaterThan(5);
      const starts = movements.map(({ delay }) => delay);
      expect(
        Math.max(...movements.map(({ delay, ms }) => delay + ms)) - Math.min(...starts),
      ).toBeLessThanOrEqual(700);
      expect([...new Set(movements.flatMap(({ properties }) => properties))].sort()).toEqual([
        'opacity',
        'transform',
      ]);
      expect(movements.flatMap(({ show }) => show)).toEqual([]);
      expect(frames).toBeGreaterThan(10);
      expect(greeting).toEqual({ unfolds: true, twice: false });
      for (const name of Object.keys(STANDS)) {
        expect(places[name], `${name}, in ${String(frames)} frames`).toHaveLength(1);
        expect(places[name], name).not.toContain('not there');
      }
      // It did move, and never further than a press may be out by.
      expect(furthest).toBeGreaterThan(8);
      expect(furthest).toBeLessThanOrEqual(28);

      // Once: not as the window's mode changes and comes back.
      for (const mode of ['simple', 'pro'] as const)
        await win.evaluate((to) => (globalThis as PageGlobals).drashti.app.setMode(to), mode);
      await expect(win.locator(MOVES.lists)).toBeVisible();
      await win.evaluate(async () => {
        for (let frame = 0; frame < 30; frame++) await new Promise((drawn) => requestAnimationFrame(drawn));
      });
      const again = (await seen(win)).movements.slice(movements.length);
      expect(again.filter(({ part }) => part === 'lists' || part === 'shine')).toEqual([]);
    } finally {
      await app.close();
    }
  });

test('in Simple Mode the playlists, the middle and its tools come in, and the show’s controls and the Wallpapers stand', async () => {
  test.setTimeout(120_000);
  const { app, win } = await openingHeld(await simpleUsedOnce());
  try {
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await watch(win, STANDS_IN_SIMPLE);
    await letGo(win);
    await over(win);
    await inPlace(win);
    const { movements, places, furthest } = await seen(win);
    // Its Audio is a tool in the same rail as Pro Mode's; Today's cards are not there.
    expect(await kinds(win)).toEqual(['lists', 'middle', 'shine', 'tools']);
    expect(movements.flatMap(({ show }) => show)).toEqual([]);
    for (const name of Object.keys(STANDS_IN_SIMPLE)) {
      expect(places[name], name).toHaveLength(1);
      expect(places[name], name).not.toContain('not there');
    }
    expect(furthest).toBeGreaterThan(8);
    expect(furthest).toBeLessThanOrEqual(28);
  } finally {
    await app.close();
  }
});

for (const { what, moves, press, does } of [
  {
    what: 'a tool before it is in its place',
    moves: true,
    press: '.placed-tool-trigger:has-text("Timers")',
    does: (win: Page) =>
      expect(win.locator('.placed-tool-trigger:has-text("Timers")')).toHaveAttribute('aria-expanded', 'true'),
  },
  {
    what: 'a card before it is in its place',
    moves: true,
    press: '.today-card button:has-text("Open playlist")',
    does: (win: Page) => expect(win.getByTestId('today')).toHaveCount(0),
  },
  {
    what: 'Black-out',
    moves: false,
    press: STANDS['Black-out'],
    does: (win: Page) => expect.poll(() => blackout(win)).toBe(true),
  },
])
  test(`a press on ${what}, 100 ms after it begins, counts, and takes the rest of the photo away`, async () => {
    test.setTimeout(120_000);
    const { app, win } = await openingHeld(await usedOnce());
    try {
      const at = await middleOf(win, press);
      await watch(win);
      expect(await letGoAndHoldAt(win, 100)).toBeGreaterThan(20);
      await expect(win.getByTestId('opening-start')).toHaveCount(1);
      await win.mouse.click(at.x, at.y);
      await does(win);
      await over(win);
      const { pressedOff } = await seen(win);
      test
        .info()
        .annotations.push({ type: 'pressed', description: `${pressedOff.toFixed(1)} px from its place` });
      // What is pressed is drawn beside its place at that moment, and it is pressed where it will stand.
      if (moves) expect(pressedOff).toBeGreaterThan(5);
      else expect(pressedOff).toBe(0);
      await goOn(win);
      await inPlace(win);
    } finally {
      await app.close();
    }
  });

test('a press before it begins is still the opening’s own, and the next one acts at once', async () => {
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

for (const { what, env, before } of [
  {
    what: 'in Motion Calm',
    env: {},
    // Its data folder keeps the Lively it was made with, so Calm is chosen, as an operator would.
    before: async (win: Page) => {
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('calm'));
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'calm');
    },
  },
  {
    what: 'with Motion Reduced',
    env: {},
    before: (win: Page) => win.emulateMedia({ reducedMotion: 'reduce' }),
  },
  {
    what: 'on a slow computer',
    env: { DRASHTI_TEST_PERFORMANCE: 'light' },
    before: (win: Page) => expect(win.locator('html')).toHaveAttribute('data-perf', 'light'),
  },
  {
    what: 'with something live',
    env: {},
    before: async (win: Page) => {
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const deck = (await d.library.listPresentations())[0];
        if (deck) await d.engine.dispatch({ type: 'goLive', presentationId: deck.id, slideIndex: 0 });
      });
      await expect(win.getByTestId('today')).toBeVisible();
    },
  },
] as { what: string; env: Record<string, string>; before: (win: Page) => Promise<void> }[])
  test(`the window is simply there ${what}`, async () => {
    test.setTimeout(120_000);
    const { app, win } = await openingHeld(await usedOnce(), env);
    try {
      await before(win);
      await watch(win);
      await letGo(win);
      await over(win);
      await inPlace(win);
      expect((await seen(win)).movements).toEqual([]);
      await expect(win.locator('[data-word-reveal31]')).toHaveCount(0);
    } finally {
      await app.close();
    }
  });

test('everything is in its place at once when something goes live in the middle of it', async () => {
  test.setTimeout(120_000);
  const { app, win } = await openingHeld(await usedOnce());
  try {
    await watch(win);
    expect(await letGoAndHoldAt(win, 100)).toBeGreaterThan(20);
    const left = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const deck = (await d.library.listPresentations())[0];
      if (deck) await d.engine.dispatch({ type: 'goLive', presentationId: deck.id, slideIndex: 0 });
      while ((await d.engine.snapshot()).state.layers.slide === null)
        await new Promise((drawn) => requestAnimationFrame(drawn));
      await new Promise((drawn) => requestAnimationFrame(drawn));
      return document.querySelectorAll('[data-cascade31], [data-word-reveal31]').length;
    });
    expect(left).toBe(0);
    await inPlace(win);
  } finally {
    await app.close();
  }
});

test('Today’s cards are laid one after another as the mouse opens it, and are simply there for a key', async () => {
  test.setTimeout(120_000);
  const { app, win } = await openingHeld(await usedOnce());
  try {
    await letGo(win);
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
    await expect(win.locator('[data-today-greeting] [data-word-reveal31]')).toHaveCount(0);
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

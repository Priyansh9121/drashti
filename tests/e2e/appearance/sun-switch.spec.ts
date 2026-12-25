import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  chooseMenuItem,
  closeLibrary,
  openLibrary,
  type OutputGlobals,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { expectLiveWords } from '../helpers/seeing/live-words';
import { launchMotionApp, owner } from '../helpers/operator-motion-native';
import { cutOff, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The sun switch (the owner, 25 Dec 2026: "figure out how we get 4 colours in a toggle"): Sunrise, Day, Dusk and Night in
 * one pill of glass. The colours are the window's at once and a light spreads from the knob and takes away what they were;
 * nothing on the window is ever dimmed or out of reach on the way; a second press turns it round; live, by key and with
 * movement off it is a plain change. In the top bar it is a round key until it is pressed: how it opens and closes there,
 * and what makes room for it, is sun-switch-bar.spec.ts. Placeholder words only.
 */
type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
const choose = (win: Page, id: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), id);
/** The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/movement/motion.ts). */
const quiet = (win: Page) =>
  expect
    .poll(async () => (await owner(win)).sinceShow ?? 0, 'the window’s own quiet after the show changed')
    .toBeGreaterThan(800);

const STOPS = [
  ['Sunrise', 's75'],
  ['Day', 's82'],
  ['Dusk', 's92'],
  ['Night', 's83'],
] as const;
const stop = (pill: Locator, name: string) => pill.getByRole('radio', { name, exact: true });
/** The window in this colour, the pill at this stop, and everything come to rest. */
async function rests(win: Page, pill: Locator, name: string): Promise<void> {
  const id = STOPS.find(([one]) => one === name)?.[1] ?? '';
  await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
  await expect(stop(pill, name)).toBeChecked();
  await expect(win.locator("[data-showpiece='day']")).toHaveCount(0);
  // Its knob stands there: over the middle of the stop, at the two ends a twelfth of one further in (the pill's rim).
  await expect
    .poll(async () => {
      const [knob, at] = await Promise.all([
        pill.locator("[data-day-part='knob']").boundingBox(),
        stop(pill, name).boundingBox(),
      ]);
      return knob && at ? Math.abs(knob.x + knob.width / 2 - at.x - at.width / 2) / at.width : 1;
    })
    .toBeLessThan(0.1);
}
/** The top bar's switch, open under the hand and come to rest. */
async function opened(win: Page): Promise<Locator> {
  const bar = win.getByTestId('app-header');
  const pill = bar.getByTestId('day-switch');
  // One that a hand has left goes first.
  await win.mouse.move(700, 500);
  await expect(pill).toHaveCount(0);
  await bar.getByTestId('day-key').click();
  await expect(pill).toBeVisible();
  await expect(bar.locator('[data-day-moving]')).toHaveCount(0);
  return pill;
}
interface Way {
  /** How many crossings were laid over the window, the most at one time, and whether one took a press. */
  lights: number;
  most: number;
  takes: boolean;
  chosen: string[];
}
/** From here on the page counts its crossings and the colours it is drawn in. */
const watch = (win: Page) =>
  win.evaluate(() => {
    const way: Way = { lights: 0, most: 0, takes: false, chosen: [] };
    Object.assign(globalThis, { sunWay: way });
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof HTMLElement && node.dataset['showpiece'] === 'day') {
            way.lights++;
            way.most = Math.max(way.most, document.querySelectorAll("[data-showpiece='day']").length);
            // All over the window, what a press would meet: never the look that is going.
            for (let x = 8; x < innerWidth; x += 24)
              for (let y = 8; y < innerHeight; y += 24)
                way.takes ||= node.contains(document.elementFromPoint(x, y));
          }
    }).observe(document.body, { childList: true });
    new MutationObserver(() => {
      const id = document.documentElement.dataset['appearance'] ?? '';
      if (way.chosen.at(-1) !== id) way.chosen.push(id);
    }).observe(document.documentElement, { attributeFilter: ['data-appearance'] });
  });
const counted = (win: Page): Promise<Way> =>
  win.evaluate(() => {
    const way = (globalThis as unknown as { sunWay: Way }).sunWay;
    const was = { ...way, chosen: [...way.chosen] };
    Object.assign(way, { lights: 0, most: 0, takes: false, chosen: [] });
    return was;
  });
test('the pill in the top bar: a press, a second one half-way, the knob, the hand and the keys', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await choose(win, 's82');
    await dispatch(win, { type: 'clearAll' });
    const pill = await opened(win);
    await rests(win, pill, 'Day');
    await expect(pill).toHaveAccessibleName('Time of day');
    expect(await cutOff(pill)).toMatchObject({ width: 0, height: 0 });
    for (const [name] of STOPS) {
      const box = await stop(pill, name).boundingBox();
      expect(
        Math.min(box?.width ?? 0, box?.height ?? 0),
        `${name}'s room for a press`,
      ).toBeGreaterThanOrEqual(32);
    }
    await watch(win);
    await quiet(win);

    // Straight there, past the stop between, in one crossing; nothing it lays there takes a press.
    await stop(pill, 'Night').click();
    await rests(win, pill, 'Night');
    expect(await counted(win)).toEqual({ lights: 1, most: 1, takes: false, chosen: ['s83'] });

    // It leaves nothing behind: no copy of the window once the hand is gone, and no part of the window held under one.
    await win.mouse.move(700, 500);
    await expect(win.locator('[data-day-was], [style*="contain-intrinsic-size"]')).toHaveCount(0);

    // Pressed again on the way, back to where it was: the same light turns round.
    await stop(pill, 'Day').click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's82');
    await stop(pill, 'Night').click();
    await rests(win, pill, 'Night');
    const back = await counted(win);
    expect(back.most).toBe(1);
    expect(back.chosen.at(-1)).toBe('s83');

    // The knob itself has nothing to change: a press on it closes the pill, and opens it again as it was.
    const knob = pill.locator("[data-day-part='knob']");
    const press = async () => {
      const box = await knob.boundingBox();
      if (!box) throw new Error('The knob is not drawn.');
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    await win.mouse.click(...(await press()));
    await expect(pill).toHaveCount(0);
    await expect(win.getByTestId('day-key')).toHaveAccessibleName('Time of day: Night');
    await opened(win);
    await stop(pill, 'Sunrise').click();
    await rests(win, pill, 'Sunrise');

    // Taken along and let go near the dusk.
    const [x, y] = await press();
    const dusk = await stop(pill, 'Dusk').boundingBox();
    if (!dusk) throw new Error('Dusk is not drawn.');
    await win.mouse.move(x, y);
    await win.mouse.down();
    await win.mouse.move(dusk.x + dusk.width * 0.3, y, { steps: 6 });
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's75');
    await win.mouse.up();
    await rests(win, pill, 'Dusk');

    // The mouse has not taken the keyboard: a clicker's arrows are still the show's.
    expect(await pill.evaluate((el) => el.contains(document.activeElement))).toBe(false);

    // By key: each press the next stop at once, and Home and End.
    await counted(win);
    await stop(pill, 'Dusk').focus();
    for (const [key, name] of [
      ['ArrowRight', 'Night'],
      ['Home', 'Sunrise'],
      ['ArrowRight', 'Day'],
      ['End', 'Night'],
    ] as const) {
      await win.keyboard.press(key);
      await rests(win, pill, name);
      await expect(stop(pill, name)).toBeFocused();
    }
    expect((await counted(win)).lights).toBe(0);
  } finally {
    await app.close();
  }
});

/** At 1024 in the night's look, the first of three slides live, and the crossings counted from here on. */
async function liveAt1024(app: Parameters<typeof sizeOperatorWindow>[0], win: Page) {
  await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
  await choose(win, 's83');
  await dispatch(win, { type: 'clearAll' });
  await win.getByTestId('slide-thumb').first().click();
  await expectLiveWords(win, 'Language test slides · slide 1 of 3');
  await watch(win);
  return { key: win.getByTestId('day-key'), pill: win.getByTestId('day-switch') };
}

test('no press for the show is lost: opened by the mouse, the round key’s pill leaves the arrows to the slides', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    const { key, pill } = await liveAt1024(app, win);
    await key.click();
    await expect(pill).toBeVisible();
    await win.keyboard.press('ArrowRight');
    await expectLiveWords(win, 'Language test slides · slide 2 of 3');
    await expect(pill).toBeVisible();
    expect((await counted(win)).chosen).toEqual([]);
    await win.keyboard.press('Escape');
    await expect(pill).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('opened by the keyboard it has the arrows, and one held down is one choice and no slide', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    const { key, pill } = await liveAt1024(app, win);
    await key.press('Enter');
    await expect(stop(pill, 'Night')).toBeFocused();
    for (let i = 0; i < 6; i++) await win.keyboard.down('ArrowLeft');
    await win.keyboard.up('ArrowLeft');
    await rests(win, pill, 'Dusk');
    await expect(stop(pill, 'Dusk')).toBeFocused();
    // The next one, pressed anew, goes on from there.
    await win.keyboard.press('ArrowLeft');
    await rests(win, pill, 'Day');
    expect((await counted(win)).chosen).toEqual(['s92', 's82']);
    await expectLiveWords(win, 'Language test slides · slide 1 of 3');
  } finally {
    await app.close();
  }
});

test('out of another colour and back with Undo, the large one in Appearance, and the menu', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await choose(win, 's76');
    await dispatch(win, { type: 'clearAll' });
    await chooseMenuItem(app, 'appearance-window');
    const part = win.getByTestId('appearance-day');
    const pill = part.getByTestId('day-switch');
    await expect(pill.getByRole('radio', { checked: true })).toHaveCount(0);
    await expect(part).toContainText('is chosen now');
    expect((await pill.boundingBox())?.height).toBe(104);
    await quiet(win);

    await stop(pill, 'Day').click();
    await rests(win, pill, 'Day');
    // The top bar's stands with it.
    await expect(win.getByTestId('day-key')).toHaveAccessibleName('Time of day: Day');
    await win.keyboard.press('Escape');
    await win.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's76');

    await chooseMenuItem(app, 'time-of-day-s83');
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's83');
    await rests(win, await opened(win), 'Night');
  } finally {
    await app.close();
  }
});

test('while anything is live, and with movement off, it is a plain change of colours at once', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await choose(win, 's82');
    const pill = win.getByTestId('day-switch');
    // A press elsewhere, or the hand's leaving, closes it: each press here has it open first.
    await dispatch(win, { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } });
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
    await watch(win);
    await quiet(win);
    await opened(win);
    await stop(pill, 'Night').click();
    await rests(win, pill, 'Night');
    expect(await counted(win)).toEqual({ lights: 0, most: 0, takes: false, chosen: ['s83'] });

    await dispatch(win, { type: 'clearAll' });
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await quiet(win);
    await opened(win);
    await stop(pill, 'Sunrise').click();
    await rests(win, pill, 'Sunrise');
    expect((await counted(win)).lights).toBe(0);

    // And it would have been counted: the same press, with nothing in its way.
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await quiet(win);
    await opened(win);
    await stop(pill, 'Night').click();
    await rests(win, pill, 'Night');
    expect((await counted(win)).lights).toBe(1);
  } finally {
    await app.close();
  }
});

/** The show's own, by name: no change of colours ever holds one of them. */
const SHOW_OWN = {
  LIVE: '[data-testid="live-preview"]',
  'Up next': '[data-testid="up-next"]',
  Next: '[data-testid="show-next"]',
  Back: '[data-testid="show-back"]',
  Oops: '[data-testid="show-oops"]',
  'Black-out': '[data-testid="blackout-button"]',
  'Clear all': '[data-testid="layer-bar"] button',
  // Held, it took a line that comes live in that moment for longer than it is, and gave up its keys' words for nothing.
  'The top bar': '[data-testid="app-header"]',
};
/** What the browser says of a part that moved with no press on it. */
interface Shift {
  sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[];
}
/** A part of the window held under the copy of it (ui/switches/day-was.ts). */
const HELD = '[style*="content-visibility: hidden"][style*="contain-intrinsic-size"]';

test('under its copy the window is held for a moment: never the show’s own, and nothing in it is lost', async () => {
  test.setTimeout(170_000);
  const { app, win } = await launchMotionApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_WINDOWED_OUTPUTS: '1',
  });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 645 });
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await choose(win, 's82');
    const pill = win.getByTestId('day-switch');
    await dispatch(win, { type: 'clearAll' });

    // More playlists than there is room for, and more slides than Next will need.
    await win.evaluate(async () => {
      const { library, playlists } = (globalThis as PageGlobals).drashti;
      const made = await library.newFromWords(
        'Placeholder A',
        Array.from({ length: 48 }, (_, i) => `Placeholder ${String(i + 1)}`).join('\n\n'),
      );
      if (!made.ok) throw new Error(made.message);
      for (let i = 1; i <= 40; i++) await playlists.create(`Placeholder list ${String(i)}`, null, false);
    });
    await openLibrary(win);
    await win.getByTestId('presentation-row').filter({ hasText: 'Placeholder A' }).click();
    await expect(win.getByTestId('slide-list').getByTestId('slide-thumb')).toHaveCount(48);

    // A list scrolled down, and a field with words and a place in them, as a hand leaves them for the switch.
    const sheet = await openLibrary(win);
    // It has come in, to its last part of a pixel.
    await sheet.evaluate(async (el) => {
      const box = () => JSON.stringify(el.getBoundingClientRect());
      let had = '';
      for (let same = 0; same < 12;) {
        await new Promise((next) => requestAnimationFrame(next));
        const now = box();
        same = now === had ? same + 1 : 0;
        had = now;
      }
    });
    const field = sheet.getByRole('searchbox').first();
    await field.fill('placeholder');
    await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(3, 7));
    // What it found is there.
    await expect(win.getByTestId('search-results').locator('li').first()).toBeVisible();
    await opened(win);
    await rests(win, pill, 'Day');
    await quiet(win);
    await win.evaluate(
      ({ own, held }) => {
        const lists = [...document.querySelectorAll('*')].filter(
          (part) =>
            part.scrollHeight > part.clientHeight + 24 &&
            /auto|scroll/u.test(getComputedStyle(part).overflowY) &&
            part.clientHeight > 40,
        );
        for (const list of lists) list.scrollTop = 17;
        const typed = document.activeElement as HTMLInputElement;
        const state = () => ({
          scrolled: lists.map((list) => list.scrollTop),
          words: typed.value,
          cursor: [typed.selectionStart, typed.selectionEnd],
          focused: document.activeElement === typed,
        });
        const kept = {
          before: state(),
          state,
          moved: [] as string[],
          names: Object.entries(own).flatMap(([name, what]) => (document.querySelector(what) ? [name] : [])),
          parts: 0,
          own: [] as string[],
          sizes: [] as string[],
          places: [] as string[],
          frames: 0,
        };
        Object.assign(globalThis, { sunKept: kept });
        // As a held part is free again the browser counts what is in it as moved, from its place twice as far out (it
        // adds the part's own place a second time). So what it names there is asked of the places themselves, below.
        const heldOnce = new Set<Element>();
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as Shift[])
            for (const { node, previousRect: was, currentRect: is } of entry.sources)
              if (!node || ![...heldOnce].some((part) => part.contains(node)))
                kept.moved.push(
                  `${node instanceof Element ? `${node.localName} ${node.getAttribute('data-testid') ?? node.className}` : 'text'}: ${[was.x, was.y, was.width, was.height].join(' ')} is ${[is.x, is.y, is.width, is.height].join(' ')}`,
                );
        }).observe({ type: 'layout-shift' });
        const size = (part: Element) => {
          const { left, top, width, height } = part.getBoundingClientRect();
          return [left, top, width, height].join(' ');
        };
        const rows = [...document.querySelectorAll('body *')].filter(
          // Not the switch's own drawing, nor its key's, unseen under the pill and drawn anew with the colour; nor the
          // drawing kept warm under its cover, which moves a pixel there every 5 s (PanelWarmUp.tsx PanelKindKeeper).
          (part) =>
            part.closest(
              '[data-day-switch], [data-day-key] *, [data-day-was], [data-showpiece], [data-chip-warm-up], svg',
            ) === null,
        );
        const sizes = new Map(rows.map((part) => [part, size(part)]));
        // Every part there is to see, in every frame: where it was before the press.
        const look = () => {
          for (const [part, had] of sizes) {
            const hold = part.closest(held);
            if ((hold === null || hold === part) && had !== size(part))
              kept.places.push(`${part.localName} ${part.className.slice(0, 40)}: ${had} is ${size(part)}`);
          }
          kept.frames += 1;
          if (kept.places.length < 20) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
        new MutationObserver(() => {
          const now = [...document.querySelectorAll(held)];
          if (now.length === 0) return;
          kept.parts = Math.max(kept.parts, now.length);
          for (const part of now) {
            heldOnce.add(part);
            for (const [name, what] of Object.entries(own))
              for (const one of document.querySelectorAll(what))
                if (part.contains(one) || one.contains(part)) kept.own.push(name);
            const had = sizes.get(part);
            if (had !== undefined && had !== size(part)) kept.sizes.push(`${had} is ${size(part)}`);
          }
        }).observe(document.body, { subtree: true, attributeFilter: ['style'] });
      },
      { own: SHOW_OWN, held: HELD },
    );
    await stop(pill, 'Night').click();
    await rests(win, pill, 'Night');
    const kept = await win.evaluate(() => {
      const { sunKept } = globalThis as unknown as {
        sunKept: {
          before: { scrolled: number[] };
          state: () => unknown;
          moved: string[];
          names: string[];
          parts: number;
          own: string[];
          sizes: string[];
          places: string[];
          frames: number;
        };
      };
      return { ...sunKept, now: sunKept.state(), state: undefined };
    });
    expect.soft(kept.parts, 'parts held').toBeGreaterThan(3);
    expect.soft(kept.names, 'the show’s own is all there').toEqual(Object.keys(SHOW_OWN));
    expect.soft(kept.own, 'the show’s own among them').toEqual([]);
    expect.soft(kept.sizes, 'parts of another size while held').toEqual([]);
    expect.soft(kept.moved, 'what the browser saw move').toEqual([]);
    expect.soft(kept.frames, 'frames looked at').toBeGreaterThan(10);
    expect.soft(kept.places, 'what was elsewhere in any frame').toEqual([]);
    expect.soft(kept.before.scrolled).toContain(17);
    expect.soft(kept.now).toEqual(kept.before);
    await closeLibrary(win);
    await expect(win.locator(HELD)).toHaveCount(0);

    // Pressed in the very frame of the hold, or the one after: done at once, and in the hall as soon as with a plain
    // change of colours in that moment, which the main process does first.
    let colour: 'Day' | 'Night' = 'Night';
    const pressed = async (what: 'mouse' | 'key' | 'black', after: 0 | 1 | 'plain' | null) => {
      await dispatch(win, { type: 'setBlackout', on: false });
      // Next has a slide to go on to.
      await win.getByTestId('slide-thumb').first().click();
      await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
      await dispatch(win, { type: 'clearAll' });
      await quiet(win);
      const pressing = typeof after === 'number';
      if (pressing) await opened(win);
      const { rev } = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
      const button = what === 'black' ? SHOW_OWN['Black-out'] : SHOW_OWN.Next;
      const doing = win.evaluate(
        ({ button, key, after, held, plain }) =>
          new Promise<{ at: number; held: number; hit: boolean }>((done) => {
            const act = () => {
              const at = performance.timeOrigin + performance.now();
              const parts = document.querySelectorAll(held).length;
              const one = document.querySelector<HTMLElement>(button);
              const { left, top, width, height } = one?.getBoundingClientRect() ?? new DOMRect();
              // What a press there would meet.
              const met = document.elementFromPoint(left + width / 2, top + height / 2);
              if (key)
                document.body.dispatchEvent(
                  new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }),
                );
              else met?.closest('button')?.click();
              done({ at, held: parts, hit: one?.contains(met) ?? false });
            };
            if (after === null || after === 'plain') {
              requestAnimationFrame(() => {
                // Another colour by itself, with nothing laid over the window.
                if (after === 'plain') void (globalThis as PageGlobals).drashti.appearance.choose(plain);
                act();
              });
              return;
            }
            const watch = new MutationObserver(() => {
              if (document.querySelector(held) === null) return;
              watch.disconnect();
              if (after === 0) act();
              else requestAnimationFrame(act);
            });
            watch.observe(document.body, { subtree: true, attributeFilter: ['style'] });
          }),
        { button, key: what === 'key', after, held: HELD, plain: colour === 'Day' ? 's83' : 's82' },
      );
      if (after !== null) colour = colour === 'Day' ? 'Night' : 'Day';
      if (pressing) await stop(pill, colour).click();
      const { at, held, hit } = await doing;
      expect.soft(hit, `${what}: the button is there to be pressed`).toBe(true);
      expect.soft(held > 0, `${what}: while the window is held`).toBe(pressing);
      const paint = () =>
        hall.evaluate(
          (rev) =>
            (globalThis as OutputGlobals).drashtiPaintLog?.find((one) => one.rev > rev)?.wallAt ?? null,
          rev,
        );
      await expect.poll(paint, `${what}: its picture in the hall`).not.toBeNull();
      if (pressing) await rests(win, pill, colour);
      else await expect(win.getByTestId('day-key')).toHaveAccessibleName(`Time of day: ${colour}`);
      await expect(win.locator(HELD)).toHaveCount(0);
      return ((await paint()) ?? 0) - at;
    };
    for (const what of ['mouse', 'key', 'black'] as const) {
      const took: Record<'still' | 'plain' | 'held' | 'next', number[]> = {
        still: [],
        plain: [],
        held: [],
        next: [],
      };
      for (let i = 0; i < 3; i++) {
        took.still.push(await pressed(what, null));
        took.plain.push(await pressed(what, 'plain'));
        took.held.push(await pressed(what, 0));
        took.next.push(await pressed(what, 1));
      }
      console.log(`${what}: press to picture in the hall`, JSON.stringify(took));
      const least = Math.min(...took.plain);
      expect
        .soft(Math.min(...took.held), `${what}, in the frame of the hold`)
        .toBeLessThanOrEqual(least + 17);
      expect.soft(Math.min(...took.next), `${what}, in the one after`).toBeLessThanOrEqual(least + 17);
      // And by itself, whatever the rest takes: nobody waits for a picture in the hall.
      expect.soft(Math.max(...took.held, ...took.next), `${what}, every press`).toBeLessThanOrEqual(50);
    }

    // A window that is hidden has no next frame: all of it is free again all the same, in its new colour.
    await dispatch(win, { type: 'setBlackout', on: false });
    await dispatch(win, { type: 'clearAll' });
    await quiet(win);
    await opened(win);
    const without = win.evaluate(
      (held) =>
        new Promise<number>((done) => {
          const watch = new MutationObserver(() => {
            if (document.querySelector(held) === null) return;
            watch.disconnect();
            window.requestAnimationFrame = () => 0;
            setTimeout(() => {
              done(document.querySelectorAll(held).length);
            }, 1000);
          });
          watch.observe(document.body, { subtree: true, attributeFilter: ['style'] });
        }),
      HELD,
    );
    await stop(pill, 'Dusk').click();
    expect(await without).toBe(0);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's92');
  } finally {
    await app.close();
  }
});

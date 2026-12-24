import { expect, type Locator, type Page, test } from '@playwright/test';
import { chooseMenuItem, type PageGlobals } from './helpers';
import { expectLiveWords } from './live-words';
import { launchMotionApp, owner } from './ui29-operator-motion-native';
import { cutOff, sizeOperatorWindow } from './window-size';

/*
 * The sun switch (the owner, 25 Dec 2026: "figure out how we get 4 colours in a toggle"): Sunrise, Day, Dusk and Night in
 * one pill of glass. The colours are the window's at once and a light spreads from the knob and takes away what they were;
 * nothing on the window is ever dimmed or out of reach on the way; a second press turns it round; live, by key and with
 * movement off it is a plain change. Placeholder words only.
 */
type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
const choose = (win: Page, id: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), id);
/** The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/motion.ts). */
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
  await expect(win.locator("[data-showpiece31='day']")).toHaveCount(0);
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
          if (node instanceof HTMLElement && node.dataset['showpiece31'] === 'day') {
            way.lights++;
            way.most = Math.max(way.most, document.querySelectorAll("[data-showpiece31='day']").length);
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
/** Every part of the top bar, where it stands. */
const barParts = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll('[data-header] button:not([data-day-small] *), [data-header-states]')].map(
      (part) => {
        const { left, top, width, height } = part.getBoundingClientRect();
        return [part.getAttribute('data-testid') ?? part.textContent, left, top, width, height].join(' ');
      },
    ),
  );

test('the pill in the top bar: a press, a second one half-way, the knob, the hand and the keys', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1470, height: 860 });
    await choose(win, 's82');
    await dispatch(win, { type: 'clearAll' });
    const pill = win.getByTestId('day-switch');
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

    // The knob itself goes one on: from the night to the sunrise.
    const knob = pill.locator("[data-day-part='knob']");
    const press = async () => {
      const box = await knob.boundingBox();
      if (!box) throw new Error('The knob is not drawn.');
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    await win.mouse.click(...(await press()));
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

test('at 1024 a round key opens it over the bar: nothing else there moves or is cut, and it closes with the choice', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await choose(win, 's83');
    await dispatch(win, { type: 'clearAll' });
    const key = win.getByTestId('day-key');
    const pill = win.getByTestId('day-switch');
    await expect(key).toHaveAccessibleName('Time of day: Night');
    await expect(pill).toHaveCount(0);
    const box = await key.boundingBox();
    expect([box?.width, box?.height]).toEqual([32, 32]);
    expect(await cutOff(key)).toMatchObject({ width: 0, height: 0 });
    const parts = await barParts(win);
    await quiet(win);

    await key.click();
    await expect(pill).toBeVisible();
    await expect(key).toHaveAttribute('aria-expanded', 'true');
    expect(await cutOff(pill)).toMatchObject({ width: 0, height: 0 });
    expect(await barParts(win)).toEqual(parts);
    await stop(pill, 'Dusk').click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's92');
    await expect(pill).toHaveCount(0);
    await expect(key).toHaveAccessibleName('Time of day: Dusk');
    await expect(key).toBeFocused();
    expect(await barParts(win)).toEqual(parts);

    // Escape and a press elsewhere put it away and choose nothing.
    await key.click();
    await expect(pill).toBeVisible();
    await win.keyboard.press('Escape');
    await expect(pill).toHaveCount(0);
    await expect(key).toBeFocused();
    await key.click();
    await expect(pill).toBeVisible();
    await win.locator('[data-header-states]').click();
    await expect(pill).toHaveCount(0);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's92');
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
    await sizeOperatorWindow(app, win, { width: 1470, height: 860 });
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
    await expect(win.locator('[data-header] [data-day-switch] [aria-checked="true"]')).toHaveAccessibleName(
      'Day',
    );
    await win.keyboard.press('Escape');
    await win.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's76');

    await chooseMenuItem(app, 'time-of-day-s83');
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's83');
    await rests(win, win.getByTestId('day-switch'), 'Night');
  } finally {
    await app.close();
  }
});

test('while anything is live, and with movement off, it is a plain change of colours at once', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1470, height: 860 });
    await choose(win, 's82');
    const pill = win.getByTestId('day-switch');
    await dispatch(win, { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } });
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
    await watch(win);
    await quiet(win);
    await stop(pill, 'Night').click();
    await rests(win, pill, 'Night');
    expect(await counted(win)).toEqual({ lights: 0, most: 0, takes: false, chosen: ['s83'] });

    await dispatch(win, { type: 'clearAll' });
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await quiet(win);
    await stop(pill, 'Sunrise').click();
    await rests(win, pill, 'Sunrise');
    expect((await counted(win)).lights).toBe(0);

    // And it would have been counted: the same press, with nothing in its way.
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await quiet(win);
    await stop(pill, 'Night').click();
    await rests(win, pill, 'Night');
    expect((await counted(win)).lights).toBe(1);
  } finally {
    await app.close();
  }
});

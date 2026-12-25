import { expect, type Page, test } from '@playwright/test';
import { closeLibrary, holdStill, letTimePass, openLibrary, type PageGlobals } from '../helpers/helpers';
import { expectLiveWords } from '../helpers/seeing/live-words';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { cutOff, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The sun switch in the top bar (the owner, 25 Dec 2026: "make all move to the left when opening the toggle and move to
 * the right when it collapses"): at rest one round key at every width; pressed, the pill grows out of it to the left and
 * every key before it goes left with it; and back. Nothing ever lies on or under anything, a key is pressed where it is
 * seen, and only a live name gives way, for that time. Placeholder words only.
 */
type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
const choose = (win: Page, id: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), id);

const LONG = 'Placeholder evening 2';
const LONGER = 'Placeholder programme for the evening';
const SHORT = 'Placeholder A';
async function lists(win: Page): Promise<void> {
  await win.evaluate(
    async (names) => {
      const { library } = (globalThis as PageGlobals).drashti;
      for (const name of names) {
        const words = Array.from({ length: 12 }, (_, i) => `Placeholder ${String(i + 1)}`).join('\n\n');
        const made = await library.newFromWords(name, words);
        if (!made.ok) throw new Error(made.message);
      }
    },
    [LONG, SHORT, LONGER],
  );
}
async function goLive(win: Page, name: string): Promise<void> {
  await openLibrary(win);
  await win.getByTestId('presentation-row').filter({ hasText: name }).first().click();
  await closeLibrary(win);
  await win.getByTestId('slide-thumb').first().click();
  await expectLiveWords(win, new RegExp(`^${name} · slide 1 of `, 'u'));
}

/** The bar in one frame: where each key and all beside them is drawn, from left to right as they stand in it. */
interface Frame {
  at: number;
  parts: [name: string, left: number, right: number][];
  /** How wide the keys' tray is, and how far each of them begins from its left end. */
  tray: number[];
}
interface Barred {
  frames: Frame[];
  look: () => Frame;
  on: boolean;
}
/** From here on the page keeps every frame of the bar in which something in it stood elsewhere than in the one before. */
const watch = (win: Page) =>
  win.evaluate(() => {
    const seen = (part: Element): [number, number] => {
      // What is cut off, of it or of what it stands in, is neither drawn nor pressed.
      const box = part.getBoundingClientRect();
      let { right } = box;
      for (let at: Element | null = part; at?.closest('[data-top-keys] *'); at = at.parentElement) {
        const cut = /^inset\(\S+ ([\d.]+)%/u.exec(getComputedStyle(at).clipPath)?.[1] ?? 0;
        const whole = at.getBoundingClientRect();
        right = Math.min(right, whole.right - (whole.width * Number(cut)) / 100);
      }
      return [box.left, right];
    };
    const barred: Barred = {
      frames: [],
      on: true,
      look: () => {
        const bar = document.querySelector('[data-header]');
        const states = bar?.querySelector('[data-header-states]');
        const live = states?.querySelector('[data-testid="live-status"]') ?? states;
        const small = bar?.querySelector('[data-day-small]');
        const pill = small?.querySelector('[data-day-grows]');
        const mode = bar
          ?.querySelector('[data-testid="simple-mode-switch"]')
          ?.closest('[data-top-group] > *');
        const parts: Frame['parts'] = [];
        if (live) parts.push(['what is live', ...seen(live)]);
        for (const key of bar?.querySelectorAll('[data-top-keys] button') ?? [])
          parts.push([key.getAttribute('data-testid') ?? key.textContent, ...seen(key)]);
        // Of the pill only what has come out of its key is drawn.
        if (small) {
          const [left, right] = seen(small);
          parts.push(['day', pill ? Math.max(left, seen(pill)[0]) : right - 32, right]);
        }
        if (mode) parts.push(['mode', ...seen(mode)]);
        const keys = [...(bar?.querySelectorAll('[data-top-keys], [data-top-keys] button') ?? [])].map(seen);
        const [[left, right] = [0, 0], ...inIt] = keys;
        return { at: performance.now(), parts, tray: [right - left, ...inIt.map(([x]) => x - left)] };
      },
    };
    Object.assign(globalThis, { barred });
    const frame = () => {
      const now = barred.look();
      if (JSON.stringify(now.parts) !== JSON.stringify(barred.frames.at(-1)?.parts)) barred.frames.push(now);
      if (barred.on) requestAnimationFrame(frame);
    };
    frame();
  });
const frames = (win: Page): Promise<Frame[]> =>
  win.evaluate(() => {
    const { barred } = globalThis as unknown as { barred: Barred };
    return barred.frames.splice(0, barred.frames.length - 1).concat(barred.look());
  });
/** What lies over its neighbour in a frame, to half a pixel. */
const crossed = ({ parts }: Frame): string[] =>
  parts.slice(1).flatMap(([name, left], i) => {
    const [before = '', , right = 0] = parts[i] ?? [];
    return left < right - 0.5
      ? [`${name} at ${left.toFixed(1)} is over ${before} to ${right.toFixed(1)}`]
      : [];
  });
const leftOf = (frame: Frame | undefined, part: string): number =>
  frame?.parts.find(([name]) => name === part)?.[1] ?? NaN;
const rightOf = (frame: Frame | undefined, part: string): number =>
  frame?.parts.find(([name]) => name === part)?.[2] ?? NaN;

const bar = (win: Page) => win.getByTestId('app-header');
const still = (win: Page) => expect(bar(win).locator('[data-day-moving]')).toHaveCount(0);
async function open(win: Page): Promise<void> {
  await bar(win).getByTestId('day-key').click();
  await expect(bar(win).getByTestId('day-switch')).toBeVisible();
  await still(win);
}
/** The keys that say what they are in words now, the others their sign alone. */
const worded = (win: Page) =>
  bar(win).evaluate((header) =>
    [...header.querySelectorAll('[data-top-keys] [data-header-words]')]
      .filter((words) => words.getBoundingClientRect().width > 20)
      .map((words) => /Picture in Picture|[A-Z][a-z]+/u.exec(words.textContent)?.[0]),
  );
const WORDS = ['Stream', 'Phones', 'Picture in Picture', 'Audience', 'Stage'];
/** The mouse goes to where nothing listens, or to a place in the middle of the window. */
const away = (win: Page) => win.mouse.move(700, 500);

test('every key goes left as it opens and right as it closes, at every width, and nothing lies over anything', async () => {
  test.setTimeout(240_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await choose(win, 's81');
    await sizeOperatorWindow(app, win, { width: 1440, height: 645 });
    await lists(win);
    const states: [string, () => Promise<unknown>][] = [
      ['nothing live', () => dispatch(win, { type: 'clearAll' })],
      ['a short name', () => goLive(win, SHORT)],
      ['a short name, Black-out', () => dispatch(win, { type: 'setBlackout', on: true })],
      ['a long name', () => goLive(win, LONG)],
      ['a long name, Black-out', () => dispatch(win, { type: 'setBlackout', on: true })],
      ['a longer name', () => goLive(win, LONGER)],
      ['a longer name, Black-out', () => dispatch(win, { type: 'setBlackout', on: true })],
      [
        'a longer name, Black-out, Audience and Stage off',
        async () => {
          for (const key of ['switch-audience', 'switch-stage']) {
            const one = bar(win).getByTestId(key);
            if ((await one.getAttribute('data-on')) === 'true') await one.click();
            await expect(one).toHaveAttribute('data-on', 'false');
          }
        },
      ],
    ];
    await watch(win);
    for (const [state, make] of states) {
      await sizeOperatorWindow(app, win, { width: 1440, height: 645 });
      await make();
      for (const width of [1024, 1152, 1280, 1366, 1440, 1920]) {
        const when = `${String(width)}, ${state}`;
        await sizeOperatorWindow(app, win, { width, height: 645 });
        await away(win);
        await frames(win);
        const shut = await win.evaluate(() => (globalThis as unknown as { barred: Barred }).barred.look());
        // Volunteers read words: from 1440 px on they have them, but beside a long name that is live and could not be
        // whole with them. Open, they are what they were: only the name gives way.
        const words = await worded(win);
        if (width === 1920 || (width === 1440 && /^(nothing live|a short name|a long name)$/u.test(state)))
          expect.soft(words, when).toEqual(WORDS);
        await open(win);
        expect.soft(await worded(win), `${when}, open`).toEqual(words);
        const out = await frames(win);
        const [wide] = out.slice(-1);
        // All of it is whole, each key and each of the four, and the slide's number.
        expect
          .soft(await cutOff(bar(win).getByTestId('day-switch')), when)
          .toMatchObject({ width: 0, height: 0 });
        const cut = await bar(win).evaluate((header) =>
          [...header.querySelectorAll('button, [data-badge], [data-testid="live-text"] > span + span')]
            .filter((part) => part.getBoundingClientRect().width > 1)
            .filter((part) => {
              const { left, right } = part.getBoundingClientRect();
              const states = part.closest('[data-header-states]')?.getBoundingClientRect();
              return (
                left < (states?.left ?? 0) - 0.5 ||
                right > (states?.right ?? innerWidth) + 0.5 ||
                (part.scrollWidth > part.clientWidth + 1 && part.localName !== 'button')
              );
            })
            .map((part) => part.getAttribute('data-testid') ?? part.textContent),
        );
        expect.soft(cut, `${when}: what is cut`).toEqual([]);
        await away(win);
        await expect(bar(win).getByTestId('day-switch')).toHaveCount(0);
        const back = await frames(win);

        expect.soft([...out, ...back].flatMap(crossed), `${when}: what lies over what`).toEqual([]);
        // The tray goes as one piece: as wide in every frame, open and shut, and each key as far from its left end.
        const off = [...out, ...back].flatMap(({ tray }) =>
          tray.map((x, i) => Math.abs(x - (shut.tray[i] ?? NaN))),
        );
        expect
          .soft(Math.max(...off), `${when}: the tray's width and its keys' places in it`)
          .toBeLessThan(0.6);
        for (const [name, way, moved] of [
          ['opens', 1, out],
          ['closes', -1, back],
        ] as const) {
          expect.soft(moved.length, `${when}, ${name}: frames`).toBeGreaterThan(5);
          for (const key of ['open-stream', 'switch-stage']) {
            const at = moved.map((one) => leftOf(one, key));
            const steps = at.slice(1).map((x, i) => ((at[i] ?? 0) - x) * way);
            expect
              .soft(Math.min(...steps), `${when}, ${name}: ${key} never goes the other way`)
              .toBeGreaterThan(-0.6);
            // Out of its place softly, in no jump of a hand's width.
            expect.soft(Math.max(...steps), `${when}, ${name}: ${key}, one step`).toBeLessThan(60);
          }
        }
        // The keys have made just that much room, and are back to the point.
        expect.soft(rightOf(shut, 'switch-stage') - rightOf(wide, 'switch-stage'), when).toBeGreaterThan(99);
        expect.soft(back.at(-1)?.parts, `${when}: back where all was`).toEqual(shut.parts);
      }
    }
  } finally {
    await app.close();
  }
});

test('a key pressed in the middle of the movement is the one that is seen there, and stays under the hand', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await lists(win);
    await goLive(win, SHORT);
    const small = bar(win).locator('[data-day-small]');
    for (const [key, opens] of [
      ['open-stream', true],
      ['switch-stage', true],
      ['open-stream', false],
      ['switch-stage', false],
    ] as const) {
      const when = `${key} as it ${opens ? 'opens' : 'closes'}`;
      if (!opens) await open(win);
      const button = bar(win).getByTestId(key);
      // The movement as slow as it takes a test to press in it.
      await win.evaluate(() => {
        const heard: string[] = [];
        Object.assign(globalThis, { heard });
        const over = new AbortController();
        addEventListener(
          'click',
          (event) => {
            const on = event.target instanceof Element && event.target.closest('button');
            if (event.isTrusted && on) heard.push(on.dataset['testid'] ?? '');
          },
          { capture: true, signal: over.signal },
        );
        const slow = new MutationObserver(() => {
          const moving = document.querySelector('[data-day-moving]');
          if (moving)
            for (const move of document.querySelector('[data-header]')?.getAnimations({ subtree: true }) ??
              [])
              move.playbackRate = 0.05;
          else over.abort();
        });
        slow.observe(document.body, { subtree: true, attributeFilter: ['data-day-moving'] });
        over.signal.addEventListener('abort', () => {
          slow.disconnect();
        });
      });
      const from = await button.boundingBox();
      // A press elsewhere, or on its key: the mouse is on neither, so nothing holds the movement up.
      if (opens) await bar(win).getByTestId('day-key').click();
      else await win.getByTestId('live-preview').click();
      await expect(small, when).toHaveAttribute('data-day-moving', '');
      await expect
        .poll(async () => Math.abs(((await button.boundingBox())?.x ?? 0) - (from?.x ?? 0)))
        .toBeGreaterThan(20);
      // Where it is seen now; a hand is a while in pressing.
      const box = await button.boundingBox();
      if (!box) throw new Error(`${when}: not drawn`);
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await win.mouse.down();
      const down = await button.boundingBox();
      await letTimePass(win, 150, 'a hand holds a key down so long');
      const held = await button.boundingBox();
      await win.mouse.up();
      expect.soft(Math.abs((down?.x ?? 0) - (from?.x ?? 0)), `${when}: it was on its way`).toBeLessThan(150);
      expect.soft(held?.x, `${when}: held under the hand`).toBeCloseTo(down?.x ?? 0, 0);
      const heard = await win.evaluate(() => (globalThis as unknown as { heard: string[] }).heard);
      expect.soft(heard.at(-1), when).toBe(key);
      await expect(small, `${when}: it goes on`).not.toHaveAttribute('data-day-moving');
      if (key === 'open-stream') {
        await expect.soft(button, when).toHaveAttribute('data-chosen', '');
        await win.keyboard.press('Escape');
        await expect(button).not.toHaveAttribute('data-chosen');
      } else {
        const now = opens ? 'false' : 'true';
        await expect.soft(button, when).toHaveAttribute('data-on', now);
      }
      await away(win);
      await win.keyboard.press('Escape');
      await expect(bar(win).getByTestId('day-switch')).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});

test('it stays open under the hand and closes when the hand has gone, never a key away from under it', async () => {
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await choose(win, 's82');
    await lists(win);
    await goLive(win, SHORT);
    const pill = bar(win).getByTestId('day-switch');
    const key = bar(win).getByTestId('day-key');
    const html = win.locator('html');
    const sign = (name: string) => pill.getByRole('radio', { name, exact: true });
    await expect(key).toHaveAccessibleName('Time of day: Day');
    await expect(pill).toHaveCount(0);
    expect(await cutOff(key)).toMatchObject({ width: 0, height: 0 });

    // One after the other, live, with the hand on it: it stays.
    await open(win);
    for (const [name, id] of [
      ['Sunrise', 's75'],
      ['Night', 's83'],
      ['Dusk', 's92'],
    ] as const) {
      await sign(name).click();
      await expect(html).toHaveAttribute('data-appearance', id);
      await expect(sign(name)).toBeChecked();
      await holdStill(() => pill.isVisible(), 500, `after ${name} it stays open`);
    }
    // The names wait for a hand that lies still a whole second: under them is LIVE.
    const tip = win.getByRole('tooltip');
    await sign('Day').hover();
    await holdStill(async () => (await tip.count()) === 0, 600, 'no name yet');
    await expect(tip).toHaveText('Day: Pearl Day');

    // The hand goes, and comes back in time.
    await away(win);
    await holdStill(() => pill.isVisible(), 400, 'it waits for the hand');
    await sign('Night').hover();
    await holdStill(() => pill.isVisible(), 1000, 'the hand is back on it');
    // It goes for good, by a key of the tray: nothing moves while it is there, however long.
    const audience = bar(win).getByTestId('switch-audience');
    await audience.hover();
    await holdStill(() => pill.isVisible(), 1500, 'the hand is on a key of the tray');
    // Turned off there, it says Off as the bar closes: until then no key moves for it, and none under the hand.
    const before = await win.evaluate(() =>
      [...document.querySelectorAll('[data-top-keys] button')].map((one) => one.getBoundingClientRect().left),
    );
    await audience.click();
    // Its colour, its name for a screen reader and its card (gone with the press, there again with the hand) say so at once.
    await expect(audience).toHaveAttribute('data-on', 'false');
    await expect(audience).not.toBeChecked();
    await bar(win).getByTestId('open-pip').hover();
    await audience.hover();
    await expect(win.getByTestId('top-card')).toContainText('Press to turn them on');
    await expect(pill).toBeVisible();
    await letTimePass(win, 400, 'any movement would have ended');
    const after = await win.evaluate(() =>
      [...document.querySelectorAll('[data-top-keys] button')].map((one) => one.getBoundingClientRect().left),
    );
    after.forEach((x, i) => {
      expect.soft(Math.abs(x - (before[i] ?? 0)), `key ${String(i)}`).toBeLessThan(0.6);
    });
    const says = audience.locator('[data-header-words] > span');
    await expect(says).toBeHidden();
    await watch(win);
    await away(win);
    await expect(pill).toHaveCount(0);
    await expect(key).toHaveAccessibleName('Time of day: Dusk');
    await expect(says).toBeVisible();
    await expect(says).toHaveText('Off');
    // It came in the same movement: nothing lay over anything, and no key went the other way or jumped.
    const closes = await frames(win);
    expect(closes.flatMap(crossed)).toEqual([]);
    for (const one of ['open-stream', 'open-pip', 'switch-stage']) {
      const at = closes.map((frame) => leftOf(frame, one));
      const steps = at.slice(1).map((x, i) => x - (at[i] ?? 0));
      expect.soft(Math.min(...steps), `${one} goes right`).toBeGreaterThan(-0.6);
      expect.soft(Math.max(...steps), `${one}, one step`).toBeLessThan(60);
      expect.soft((at.at(-1) ?? 0) - (at[0] ?? 0), `${one}: how far`).toBeGreaterThan(60);
    }
    // On again it says nothing more; open, that waits too, and the other way about.
    await open(win);
    await audience.click();
    await expect(audience).toHaveAttribute('data-on', 'true');
    await expect(says).toBeVisible();
    await away(win);
    await expect(pill).toHaveCount(0);
    await expect(says).toBeHidden();

    // A press elsewhere closes it at once, and so does a second one on the knob; neither chooses anything.
    await open(win);
    await win.getByTestId('live-preview').click();
    await expect(pill).toHaveCount(0, { timeout: 700 });
    await open(win);
    await letTimePass(win, 500, 'two presses, not a double one');
    await sign('Dusk').click();
    await expect(pill).toHaveCount(0, { timeout: 700 });
    // A double press on the key is one.
    await away(win);
    await key.dblclick();
    await expect(pill).toBeVisible();
    await holdStill(() => pill.isVisible(), 600, 'the second press of a double one closes nothing');
    await expect(html).toHaveAttribute('data-appearance', 's92');

    // What happens on the screens is nothing to it: it stays as it is, open or shut.
    const small = bar(win).locator('[data-day-small]');
    const place = () =>
      small.evaluate((el) => {
        const { left, right } = el.getBoundingClientRect();
        return [left, right];
      });
    for (const wide of [true, false]) {
      if (!wide) {
        await win.keyboard.press('Escape');
        await expect(pill).toHaveCount(0);
        await away(win);
      }
      const at = await place();
      await win.keyboard.press('ArrowRight');
      await expectLiveWords(win, /slide \d+ of 12$/u);
      expect(await place()).toEqual(at);
      await dispatch(win, { type: 'clearAll' });
      expect(await place()).toEqual(at);
      await win.keyboard.press('ArrowRight');
      await expectLiveWords(win, /slide \d+ of 12$/u);
      expect(await place()).toEqual(at);
      await expect(pill).toHaveCount(wide ? 1 : 0);
    }
  } finally {
    await app.close();
  }
});

test('once closed the bar stands still, whatever closed it, and a double press only opens it at any stop', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 645 });
    await choose(win, 's82');
    await lists(win);
    await goLive(win, SHORT);
    const pill = bar(win).getByTestId('day-switch');
    const key = bar(win).getByTestId('day-key');
    const sign = (name: string) => pill.getByRole('radio', { name, exact: true });
    await watch(win);
    // From the press that closes it on the keys go right, and none of them ever left again by itself.
    const closes = async (why: string, press: () => Promise<void>) => {
      await frames(win);
      await press();
      await expect(pill).toHaveCount(0);
      // Longer than the bar waits for a hand to come back to it.
      await letTimePass(win, 1200, why);
      await still(win);
      const at = (await frames(win)).map((one) => leftOf(one, 'open-stream'));
      expect.soft((at.at(-1) ?? 0) - (at[0] ?? 0), why).toBeGreaterThan(90);
      expect
        .soft(
          at.slice(1).filter((x, i) => x < (at[i] ?? 0) - 0.5),
          why,
        )
        .toEqual([]);
    };
    // The hand leaves it, and a press elsewhere closes it before the bar would have done so itself.
    await open(win);
    await closes('closed by a press elsewhere', () => win.getByTestId('live-preview').click());
    // The knob closes it, and the hand leaves it on the way.
    await open(win);
    await sign('Day').hover();
    await letTimePass(win, 500, 'two presses, not a double one');
    await closes('closed by the knob', async () => {
      await win.mouse.down();
      await win.mouse.up();
      await expect(bar(win).locator('[data-day-small]')).toHaveAttribute('data-day-moving', '');
      await away(win);
    });

    // At night the knob comes to stand where the key was: under the second press.
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await choose(win, 's83');
    await expect(key).toHaveAccessibleName('Time of day: Night');
    // As a hand does it: the pill stands there by the second press.
    await key.dblclick({ delay: 60 });
    await expect(pill).toBeVisible();
    await holdStill(() => pill.isVisible(), 600, 'the second press of a double one closes nothing');
    await expect(sign('Night')).toBeChecked();
    // A press after it is one of its own.
    await sign('Night').click();
    await expect(pill).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('by the keyboard, and with movement off, it is open and shut at once', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await choose(win, 's83');
    await lists(win);
    await goLive(win, SHORT);
    const pill = bar(win).getByTestId('day-switch');
    const key = bar(win).getByTestId('day-key');
    const sign = (name: string) => pill.getByRole('radio', { name, exact: true });
    await watch(win);
    const stream = async () => {
      const now = await win.evaluate(() => (globalThis as unknown as { barred: Barred }).barred.look());
      return Math.round(leftOf(now, 'open-stream'));
    };
    for (const press of ['Enter', 'ArrowLeft']) {
      await key.focus();
      await frames(win);
      const shut = await stream();
      await win.keyboard.press(press);
      await expect(sign('Night')).toBeFocused();
      const open = await stream();
      expect(shut - open, press).toBeGreaterThan(99);
      await win.keyboard.press('ArrowLeft');
      await expect(sign('Dusk')).toBeFocused();
      await expect(win.locator('html')).toHaveAttribute('data-appearance', 's92');
      await win.keyboard.press('ArrowRight');
      await expect(sign('Night')).toBeFocused();
      await win.keyboard.press('Escape');
      await expect(pill).toHaveCount(0);
      await expect(key).toBeFocused();
      // Two places, open and shut, and none between.
      const places = (await frames(win)).map((one) => Math.round(leftOf(one, 'open-stream')));
      expect(
        places.filter((at) => at !== shut && at !== open),
        press,
      ).toEqual([]);
      expect(await stream(), press).toBe(shut);
    }
    await expectLiveWords(win, `${SHORT} · slide 1 of 12`);
    // Tab goes on, and it closes behind.
    await key.press('Enter');
    await expect(sign('Night')).toBeFocused();
    await win.keyboard.press('Tab');
    await expect(pill).toHaveCount(0);

    await win.emulateMedia({ reducedMotion: 'reduce' });
    await away(win);
    await frames(win);
    const shut = await stream();
    await key.click();
    await expect(pill).toBeVisible();
    const open = await stream();
    expect(shut - open, 'movement off').toBeGreaterThan(99);
    await win.mouse.move(700, 400);
    await expect(pill).toHaveCount(0);
    const places = (await frames(win)).map((one) => Math.round(leftOf(one, 'open-stream')));
    expect(
      places.filter((at) => at !== shut && at !== open),
      'movement off',
    ).toEqual([]);
    expect(await stream(), 'movement off').toBe(shut);
  } finally {
    await app.close();
  }
});

test('the notice about a colour asks for no report, and is gone with the next colour', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await choose(win, 's81');
    await dispatch(win, { type: 'clearAll' });
    const key = bar(win).getByTestId('day-key');
    // Another colour is on: the key still says what it is, and is seen.
    await expect(key).toHaveAccessibleName('Time of day: another colour');
    await expect(key.locator('[data-day-sign] :is(path, circle)')).toHaveCount(4);
    await open(win);
    await bar(win).getByRole('radio', { name: 'Sunrise', exact: true }).click();
    const notice = win.getByTestId('operator-notice');
    await expect(notice).toContainText(/^Palace Sunrise, in place of /u);
    await expect(notice.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(notice.getByRole('button', { name: 'Report this' })).toHaveCount(0);
    await choose(win, 's81');
    await expect(notice).toHaveCount(0);
  } finally {
    await app.close();
  }
});

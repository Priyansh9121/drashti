import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import { LIFT_GLIDE_MS, liftGlideHeight } from '../../../src/renderer/src/render/transition/lift-glide';
import { NEW_LOWER_THIRD } from '../../../src/shared/lower-thirds/lower-thirds';
import { DEFAULT_MESSAGE_LOOK, type MessageLook } from '../../../src/shared/messages-and-timers/message-look';
import { DEFAULT_TIMER_LOOK } from '../../../src/shared/messages-and-timers/timer-look';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { engineState, holdClock } from '../helpers/shows/placeholder-slides';

/*
 * alpha.27 (ui-output12): what the hall and the stream see keeps its words inside title-safe and never draws one
 * message over another. Measured on the output at 1920 x 1080, 1280 x 720 and a 4:3 canvas (1024 x 768), in canvas
 * pixels (each box's laid-out place, which no entrance's transform changes):
 * - the standard messages' band keeps its words 5% in from each side;
 * - a band of two lines or more: the messages with a look of their own along the bottom sit above all of it (they
 *   were placed above one line's guess), and a box in a row with a band sits clear of that band too.
 * Placeholder words only.
 */

const SCREENS = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
] as const;

const LONG =
  'Placeholder message long enough to take two lines of the band along the bottom on every screen size, ' +
  'the widest one too, so that what sits above it must clear all of it';

const look = (place: MessageLook['place'], behind: MessageLook['behind']): MessageLook => ({
  ...DEFAULT_MESSAGE_LOOK,
  place,
  behind,
});

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Each element's laid-out box in canvas pixels (its offsets up to the scene), by selector; the words' ink too. */
function placesOn(output: Page, selectors: Record<string, string>) {
  return output.evaluate((selectors) => {
    const scene = document.querySelector('[data-testid="scene"]');
    const place = (el: HTMLElement): Box => {
      let top = 0;
      let left = 0;
      let at: HTMLElement | null = el;
      while (at && at !== scene) {
        top += at.offsetTop;
        left += at.offsetLeft;
        at = at.offsetParent as HTMLElement | null;
      }
      return { top, left, bottom: top + el.offsetHeight, right: left + el.offsetWidth };
    };
    const found: Record<string, Box | null> = {};
    for (const [name, selector] of Object.entries(selectors)) {
      const el = document.querySelector<HTMLElement>(selector);
      found[name] = el ? place(el) : null;
    }
    // The standard band's words: where its lines start and end, as a share of the scene's drawn width.
    const band = document.querySelector('[data-layer="messages"]');
    const rect = scene?.getBoundingClientRect();
    let words: { left: number; right: number; lines: number } | null = null;
    if (band && rect) {
      const range = document.createRange();
      range.selectNodeContents(band);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0);
      words = {
        left: (Math.min(...lines.map((r) => r.left)) - rect.left) / rect.width,
        right: (Math.max(...lines.map((r) => r.right)) - rect.left) / rect.width,
        lines: new Set(lines.map((r) => Math.round(r.top))).size,
      };
    }
    return { found, words };
  }, selectors);
}

/**
 * Watch for the moment the output takes `canvas`, and keep the places then (alpha.28, fix-output-places): read in a
 * mutation observer as the scene's size changes, before any later frame or task, where the settled read below may come
 * after the measure that put the bands right. True when a change is coming (the scene is not at `canvas` already).
 */
function watchFirstPlaces(output: Page, canvas: string, selectors: Record<string, string>) {
  return output.evaluate(
    ({ canvas, selectors }) => {
      const g = globalThis as { firstPlaces?: Record<string, Box | null> | null };
      g.firstPlaces = null;
      const scene = document.querySelector('[data-testid="scene"]');
      if (!scene) return false;
      const watch = new MutationObserver(() => {
        if (scene.getAttribute('data-canvas') !== canvas) return;
        watch.disconnect();
        const found: Record<string, Box | null> = {};
        for (const [name, selector] of Object.entries(selectors)) {
          const el = document.querySelector<HTMLElement>(selector);
          if (!el) {
            found[name] = null;
            continue;
          }
          // As placesOn reads them: offsets up to the scene.
          let top = 0;
          let left = 0;
          let at: HTMLElement | null = el;
          while (at && at !== scene) {
            top += at.offsetTop;
            left += at.offsetLeft;
            at = at.offsetParent as HTMLElement | null;
          }
          found[name] = { top, left, bottom: top + el.offsetHeight, right: left + el.offsetWidth };
        }
        g.firstPlaces = found;
      });
      watch.observe(scene, { attributes: true, attributeFilter: ['data-canvas'] });
      return scene.getAttribute('data-canvas') !== canvas;
    },
    { canvas, selectors },
  );
}

test('message bands keep their words inside title-safe, and nothing sits over a band of two lines or more', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const screenId = await setUpScreen(win);
    const output = await outputPage(app);
    await outputReady(output);
    const messages = [
      { id: 'standard', text: LONG },
      { id: 'band', text: 'Placeholder band', look: look({ row: 'bottom', column: 'left' }, 'band') },
      { id: 'box', text: 'Placeholder box', look: look({ row: 'bottom', column: 'centre' }, 'box') },
      { id: 'corner', text: 'Placeholder corner', look: look({ row: 'bottom', column: 'right' }, 'none') },
    ];
    await win.evaluate(async (messages) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const message of messages) await d.engine.dispatch({ type: 'showMessage', message });
    }, messages);

    const selectors = {
      standard: '[data-layer="messages"]',
      band: '[data-message-group="bottom-band"]',
      box: '[data-message-group="bottom-centre-box"]',
      corner: '[data-message-group="bottom-right-box"]',
    };
    let firstChecked = 0;
    for (const size of SCREENS) {
      const at = `at ${String(size.width)} x ${String(size.height)}`;
      const changing = await watchFirstPlaces(
        output,
        `${String(size.width)}x${String(size.height)}`,
        selectors,
      );
      await win.evaluate(
        ({ id, size }) =>
          (globalThis as PageGlobals).drashti.screens.updateScreen(id, {
            canvasWidth: size.width,
            canvasHeight: size.height,
          }),
        { id: screenId, size },
      );
      await expect(output.getByTestId('scene')).toHaveAttribute(
        'data-canvas',
        `${String(size.width)}x${String(size.height)}`,
      );
      await expect(output.locator('[data-message-group]')).toHaveCount(3);
      // Clear from the first moment the canvas is new: the bands' heights are measured as it changes, before it is
      // drawn (alpha.28, fix-output-places: at 1024 x 768 the row's band sat over the standard band's new fourth line
      // until a ResizeObserver's measure was rendered, a frame or more later).
      if (changing) {
        const first = await output.evaluate(
          () => (globalThis as { firstPlaces?: Record<string, Box | null> | null }).firstPlaces ?? null,
        );
        const when = `${at}, the first moment`;
        if (!first?.['standard'] || !first['band'] || !first['box'] || !first['corner'])
          throw new Error(`not all drawn ${when}`);
        expect(first['band'].bottom, when).toBeLessThanOrEqual(first['standard'].top + 0.5);
        expect(first['box'].bottom, when).toBeLessThanOrEqual(first['band'].top + 0.5);
        expect(first['corner'].bottom, when).toBeLessThanOrEqual(first['band'].top + 0.5);
        firstChecked += 1;
      }
      const read = () => placesOn(output, selectors);
      // Settled: the places as the band's last measure left them (a font arriving re-measures it).
      let places = await read();
      await expect
        .poll(async () => {
          const next = await read();
          const same = JSON.stringify(next) === JSON.stringify(places);
          places = next;
          return same;
        }, at)
        .toBe(true);
      const { found, words } = places;
      const { standard, band, box, corner } = found;
      if (!standard || !band || !box || !corner || !words) throw new Error(`not all drawn ${at}`);
      // Two lines or more, its words 5% in from each side.
      expect(words.lines, at).toBeGreaterThanOrEqual(2);
      expect(words.left, at).toBeGreaterThanOrEqual(0.05 - 0.002);
      expect(words.right, at).toBeLessThanOrEqual(0.95 + 0.002);
      // The row's band on the standard band, the boxes above both: nothing drawn over another.
      expect(standard.bottom, at).toBe(size.height);
      expect(band.bottom, at).toBeLessThanOrEqual(standard.top + 0.5);
      expect(box.bottom, at).toBeLessThanOrEqual(band.top + 0.5);
      expect(corner.bottom, at).toBeLessThanOrEqual(band.top + 0.5);
    }
    // The canvas changed at least twice (to 1280 x 720 and to 1024 x 768): each first moment was checked.
    expect(firstChecked).toBeGreaterThanOrEqual(2);
  } finally {
    await app.close();
  }
});

const run = async (win: Page, command: EngineCommand) => {
  const result = await win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), command);
  expect(result.ok).toBe(true);
};

/**
 * Wait until a band change's move is over by the engine's clock (the real one: the engine stamps its times), so the
 * next starts from the lower third's place. One coming while it still moves starts from where it is drawn then (the
 * A wave), pinned in render/transition/lift-glide.test.ts.
 */
const moveOver = (at: number) => expect.poll(() => Date.now(), { intervals: [50] }).toBeGreaterThan(at + 250);

/** The lower third's place: laid out (canvas px from the scene's bottom, by its offsets) and its transform as drawn. */
const lowerThirdOn = (output: Page) =>
  output.evaluate(() => {
    const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
    const third = document.querySelector<HTMLElement>('[data-testid="lower-third-layer"]');
    if (!scene || !third) return null;
    let top = 0;
    let at: HTMLElement | null = third;
    while (at && at !== scene) {
      top += at.offsetTop;
      at = at.offsetParent as HTMLElement | null;
    }
    return { bottom: scene.offsetHeight - (top + third.offsetHeight), transform: third.style.transform };
  });

test('a lower third on air moves up out of the standard band’s way as the band comes in and back down as it goes (its last message taken off or given a look of its own), by the engine’s clock, with reduced motion on the show computer too', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const output = await outputPage(app);
    await outputReady(output);
    await run(win, {
      type: 'showLowerThird',
      lowerThird: {
        ...NEW_LOWER_THIRD,
        id: 'glide-third',
        lines: ['Placeholder name', 'Placeholder title', ''],
      },
    });
    const third = output.getByTestId('lower-third-layer');
    await expect(third).toHaveAttribute('data-lt-phase', 'still');
    const own = await lowerThirdOn(output);
    if (!own) throw new Error('no lower third');
    expect(own.transform).toBe('');

    let went = 0;
    for (const reduced of [false, true]) {
      const id = reduced ? 'glide-reduced' : 'glide-message';
      await output.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      // The screens' clock held just before the band goes up: the move waits at its start.
      await moveOver(went);
      await holdClock(app, Date.now());
      await run(win, { type: 'showMessage', message: { id, text: 'Placeholder message' } });
      await expect(output.locator('[data-layer="messages"]')).toHaveCount(1);
      const shownAt = (await engineState(win)).layers.messages.find((m) => m.id === id)?.shownAt;
      if (shownAt === undefined) throw new Error('no time up');
      // Laid out at its place above the band from the start.
      await expect.poll(async () => (await lowerThirdOn(output))?.bottom ?? 0).toBeGreaterThan(own.bottom);
      const start = await lowerThirdOn(output);
      if (!start) throw new Error('no lower third');
      // Drawn at its own height at the start: moved down by just the difference. Reduced motion on the show computer
      // changes nothing the audience screens draw (docs/design.md, section 40).
      const offset = Number(/^translateY\(([\d.]+)px\)$/.exec(start.transform)?.[1]);
      expect(
        Math.abs(offset - (start.bottom - own.bottom)),
        reduced ? 'reduced motion' : 'motion',
      ).toBeLessThanOrEqual(1.5);
      // At its place a quarter of a second after the band went up, nothing left moved.
      await holdClock(app, shownAt + 250);
      await expect.poll(async () => (await lowerThirdOn(output))?.transform).toBe('');
      // The band goes (the screens' clock held just before): laid out at its own height at once, drawn where the band
      // had it, and back down by a quarter of a second after the engine says the band went.
      const lifted = await lowerThirdOn(output);
      if (!lifted) throw new Error('no lower third');
      await moveOver(shownAt);
      await holdClock(app, Date.now());
      await run(win, { type: 'hideMessage', messageId: id });
      await expect(output.locator('[data-layer="messages"]')).toHaveCount(0);
      const bandOff = (await engineState(win)).standardBandOff;
      if (bandOff === undefined) throw new Error('no time the band went');
      went = bandOff;
      await expect.poll(async () => (await lowerThirdOn(output))?.bottom).toBe(own.bottom);
      const going = await lowerThirdOn(output);
      const above = Number(/^translateY\(-([\d.]+)px\)$/.exec(going?.transform ?? '')?.[1]);
      expect(
        Math.abs(above - (lifted.bottom - own.bottom)),
        reduced ? 'reduced motion' : 'motion',
      ).toBeLessThanOrEqual(1.5);
      await holdClock(app, bandOff + 250);
      await expect.poll(async () => (await lowerThirdOn(output))?.transform).toBe('');
      await holdClock(app, null);
    }

    // The band's last standard message given a look of its own while up (the A wave): the band has gone, so the lower
    // third moves back down from when the engine says so, as for Take off, where it cut before.
    await moveOver(went);
    await holdClock(app, Date.now());
    await run(win, { type: 'showMessage', message: { id: 'glide-look', text: 'Placeholder message' } });
    await expect(output.locator('[data-layer="messages"]')).toHaveCount(1);
    const bandUp = (await engineState(win)).layers.messages.find((m) => m.id === 'glide-look')?.shownAt;
    if (bandUp === undefined) throw new Error('no time up');
    await holdClock(app, bandUp + 250);
    await expect.poll(async () => (await lowerThirdOn(output))?.bottom ?? 0).toBeGreaterThan(own.bottom);
    await expect.poll(async () => (await lowerThirdOn(output))?.transform).toBe('');
    const clear = await lowerThirdOn(output);
    if (!clear) throw new Error('no lower third');
    const wentBefore = (await engineState(win)).standardBandOff;
    await moveOver(bandUp);
    await holdClock(app, Date.now());
    await run(win, {
      type: 'showMessage',
      message: { id: 'glide-look', text: 'Placeholder message', look: { ...DEFAULT_MESSAGE_LOOK } },
    });
    await expect.poll(async () => (await engineState(win)).standardBandOff).not.toBe(wentBefore);
    const lookOff = (await engineState(win)).standardBandOff;
    if (lookOff === undefined) throw new Error('no time the band went');
    await expect.poll(async () => (await lowerThirdOn(output))?.bottom).toBe(own.bottom);
    const lookGoing = await lowerThirdOn(output);
    const lookAbove = Number(/^translateY\(-([\d.]+)px\)$/.exec(lookGoing?.transform ?? '')?.[1]);
    expect(Math.abs(lookAbove - (clear.bottom - own.bottom))).toBeLessThanOrEqual(1.5);
    await holdClock(app, lookOff + 250);
    await expect.poll(async () => (await lowerThirdOn(output))?.transform).toBe('');
    await holdClock(app, null);

    // The band gone before the lower third is up (the A wave): it moves back down from where it is drawn then, not from
    // where the band has it. A message shown, drawn once, and taken off at once. The start is checked against the
    // engine's two times, not frames: part way up when the band went inside a quarter of a second, else from the top.
    await run(win, { type: 'hideMessage', messageId: 'glide-look' });
    await moveOver(lookOff);
    await holdClock(app, Date.now());
    await run(win, { type: 'showMessage', message: { id: 'glide-quick', text: 'Placeholder message' } });
    const quickUp = (await engineState(win)).layers.messages.find((m) => m.id === 'glide-quick')?.shownAt;
    if (quickUp === undefined) throw new Error('no time up');
    // Drawn with the band up (laid out above it) before it goes, so the screen saw it come.
    let quickLifted = 0;
    await expect
      .poll(
        async () => {
          quickLifted = (await lowerThirdOn(output))?.bottom ?? 0;
          return quickLifted;
        },
        { intervals: [10] },
      )
      .toBeGreaterThan(own.bottom);
    await run(win, { type: 'hideMessage', messageId: 'glide-quick' });
    await expect.poll(async () => (await engineState(win)).standardBandOff).not.toBe(lookOff);
    const quickOff = (await engineState(win)).standardBandOff;
    if (quickOff === undefined) throw new Error('no time the band went');
    const gap = quickOff - quickUp;
    const way = gap < LIFT_GLIDE_MS ? 'part way up' : 'all the way up';
    test
      .info()
      .annotations.push({ type: 'band gone', description: `${String(gap)} ms after it came (${way})` });
    // Where the move up had it when the band went, by the engine's clock: the move down starts there.
    const from = liftGlideHeight(
      quickLifted,
      { distance: quickLifted - own.bottom, start: quickUp },
      quickOff,
    );
    await expect.poll(async () => (await lowerThirdOn(output))?.bottom).toBe(own.bottom);
    const quick = await lowerThirdOn(output);
    if (!quick) throw new Error('no lower third');
    const quickAbove =
      quick.transform === '' ? 0 : Number(/^translateY\(-([\d.]+)px\)$/.exec(quick.transform)?.[1]);
    expect(Math.abs(quickAbove - (from - own.bottom))).toBeLessThanOrEqual(1.5);
    await holdClock(app, quickOff + 250);
    await expect.poll(async () => (await lowerThirdOn(output))?.transform).toBe('');
    await holdClock(app, null);
  } finally {
    await app.close();
  }
});

/** The audience timer's block in a corner and the lower third's band, laid out (canvas px from the scene's top). */
const timerAndThird = (output: Page) =>
  output.evaluate(() => {
    const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
    const corner = document.querySelector<HTMLElement>('[data-layer="timer"] > div');
    const band = document.querySelector<HTMLElement>('[data-testid="lower-third-layer"] [data-lt-band]');
    if (!scene || !corner) return null;
    const box = (element: HTMLElement) => {
      let left = 0;
      let top = 0;
      let at: HTMLElement | null = element;
      while (at && at !== scene) {
        left += at.offsetLeft;
        top += at.offsetTop;
        at = at.offsetParent as HTMLElement | null;
      }
      return { left, top, right: left + element.offsetWidth, bottom: top + element.offsetHeight };
    };
    return { height: scene.offsetHeight, timer: box(corner), third: band ? box(band) : null };
  });

test('an audience timer in a bottom corner sits just above a lower third on air on its side, at 1080 lines and on a 4:3 screen; in the other corner, or once the lower third goes, where it was', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const screenId = await setUpScreen(win);
    const output = await outputPage(app);
    await outputReady(output);
    const timerId = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.timers.create({
        name: 'Placeholder corner timer',
        kind: 'countdown',
        durationMs: 300_000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!made.ok) throw new Error(made.message);
      const timer = (await d.engine.snapshot()).state.timers.find(
        (t) => t.name === 'Placeholder corner timer',
      );
      if (!timer) throw new Error('no timer');
      return timer.id;
    });
    const placeTimer = (place: 'bottom-left' | 'bottom-right') =>
      win.evaluate(
        async ({ timerId, place, base }) => {
          const d = (globalThis as PageGlobals).drashti;
          const t = (await d.engine.snapshot()).state.timers.find((x) => x.id === timerId);
          if (!t) throw new Error('no timer');
          const saved = await d.timers.update(timerId, {
            name: t.name,
            kind: t.kind,
            durationMs: t.durationMs,
            targetTime: t.targetTime,
            allowsOverrun: t.allowsOverrun,
            look: { ...base, ...t.look, place },
          });
          if (!saved.ok) throw new Error(saved.message);
        },
        { timerId, place, base: DEFAULT_TIMER_LOOK },
      );
    await placeTimer('bottom-left');
    await win.evaluate(async (timerId) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.engine.dispatch({ type: 'startTimer', timerId });
      await d.engine.dispatch({ type: 'showAudienceTimer', timerId });
    }, timerId);
    await expect(output.locator('[data-layer="timer"]')).toHaveAttribute('data-place', 'bottom-left');
    await run(win, {
      type: 'showLowerThird',
      lowerThird: {
        ...NEW_LOWER_THIRD,
        id: 'corner-third',
        lines: ['Placeholder name', 'Placeholder title', ''],
      },
    });
    await expect(output.getByTestId('lower-third-layer')).toHaveAttribute('data-lt-phase', 'still');

    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1024, height: 768 },
    ]) {
      const at = `at ${String(size.width)} x ${String(size.height)}`;
      await win.evaluate(
        ({ id, size }) =>
          (globalThis as PageGlobals).drashti.screens.updateScreen(id, {
            canvasWidth: size.width,
            canvasHeight: size.height,
          }),
        { id: screenId, size },
      );
      await expect(output.getByTestId('scene')).toHaveAttribute(
        'data-canvas',
        `${String(size.width)}x${String(size.height)}`,
      );
      // On the lower third's side (it is on the left): just above its band, a 2% gap between, none over the other.
      const gap = Math.round(size.height * 0.02);
      await expect
        .poll(async () => {
          const on = await timerAndThird(output);
          return on?.third ? on.third.top - on.timer.bottom : null;
        }, at)
        .toBeGreaterThanOrEqual(gap - 1);
      const on = await timerAndThird(output);
      if (!on?.third) throw new Error('no lower third');
      expect(on.timer.left, at).toBeLessThan(on.third.right);
      expect(on.third.top - on.timer.bottom, at).toBeLessThanOrEqual(gap + 1);
    }

    // In the other corner, which the lower third does not reach: where it was, 5% up.
    await placeTimer('bottom-right');
    await expect(output.locator('[data-layer="timer"]')).toHaveAttribute('data-place', 'bottom-right');
    const fivePercent = async () => {
      const on = await timerAndThird(output);
      return on ? Math.abs(on.height - on.timer.bottom - on.height * 0.05) : null;
    };
    await expect.poll(fivePercent).toBeLessThanOrEqual(1);
    // Back on the lower third's side, and the lower third taken off: where it was again.
    await placeTimer('bottom-left');
    await expect(output.locator('[data-layer="timer"]')).toHaveAttribute('data-place', 'bottom-left');
    await expect.poll(fivePercent).toBeGreaterThan(1);
    await run(win, { type: 'hideLowerThird' });
    await expect(output.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 10_000 });
    await expect.poll(fivePercent).toBeLessThanOrEqual(1);
  } finally {
    await app.close();
  }
});

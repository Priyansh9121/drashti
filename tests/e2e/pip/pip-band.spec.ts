import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import { PIP_MARGIN } from '../../../src/renderer/src/render/pip-box/pip';
import { DEFAULT_PIP_PLACE } from '../../../src/shared/pip/pip';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { engineState, goLive, holdClock, makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * alpha.28 (a28-output; ui-output12's "seen, not changed" item 2): a picture-in-picture box in a bottom corner (its
 * default place) was drawn partly under the band of standard messages. On the hall's screen now: laid out clear of
 * the band, keeping its margin from it (two lines of it too), moved there from its own place in a quarter of a second
 * from when the band went up, by the engine's clock, and back down the same way from when the engine says it went, as
 * a lower third does (a27-output-places). LIVE's handle to drag the box is where LIVE draws it. In canvas pixels, each
 * box's laid-out place (its offsets up to the scene), which no transform changes. Placeholder words only.
 */

const run = async (win: Page, command: EngineCommand) => {
  const result = await win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), command);
  expect(result.ok).toBe(true);
};

/** Wait until a band change's move is over by the engine's clock (the real one: the engine stamps its times). */
const moveOver = (at: number) => expect.poll(() => Date.now(), { intervals: [50] }).toBeGreaterThan(at + 250);

const LONG =
  'Placeholder message long enough to take two lines of the band along the bottom on every screen size, ' +
  'the widest one too, so that a box above it must clear all of it';

/**
 * The box on a screen: its laid-out gap to the scene's bottom, its top, its transform as drawn, and the standard band's
 * laid-out top and height (none: null), canvas pixels.
 */
const boxOn = (page: Page) =>
  page.evaluate(() => {
    const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
    const box = scene?.querySelector<HTMLElement>('[data-testid="pip-box"]');
    if (!scene || !box) return null;
    const topOf = (el: HTMLElement) => {
      let top = 0;
      let at: HTMLElement | null = el;
      while (at && at !== scene) {
        top += at.offsetTop;
        at = at.offsetParent as HTMLElement | null;
      }
      return top;
    };
    const band = scene.querySelector<HTMLElement>('[data-layer="messages"]');
    const top = topOf(box);
    return {
      height: scene.offsetHeight,
      top,
      gap: scene.offsetHeight - (top + box.offsetHeight),
      transform: box.style.transform,
      band: band ? { top: topOf(band), height: band.offsetHeight } : null,
    };
  });

/** How far LIVE's handle to drag the box is from the box LIVE draws (canvas pixels, its top; none: Infinity). */
const handleOffBox = (win: Page) =>
  win.evaluate(() => {
    const live = document.querySelector('[data-testid="live-preview"]');
    const scene = live?.querySelector<HTMLElement>('[data-testid="scene"]');
    const box = scene?.querySelector<HTMLElement>('[data-testid="pip-box"]');
    const handle = live?.querySelector<HTMLElement>('[data-testid="live-pip-handle"]');
    if (!scene || !box || !handle) return Number.POSITIVE_INFINITY;
    let top = 0;
    let at: HTMLElement | null = box;
    while (at && at !== scene) {
      top += at.offsetTop;
      at = at.offsetParent as HTMLElement | null;
    }
    return Math.abs(Number.parseFloat(handle.style.top) - top);
  });

test('a box in a bottom corner moves clear of the standard messages’ band as it comes in, keeping its margin from it (two lines of it too), and back down as it goes, by the engine’s clock; LIVE’s handle is where LIVE draws it', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const output = await outputPage(app);
    await outputReady(output);
    const slides = await makeSlides(win, 'Placeholder band box', [{ words: 'Placeholder words one' }], {
      kind: 'cut',
      durationMs: 0,
    });
    await goLive(win, slides, 0);
    await run(win, { type: 'showPip', source: { kind: 'slides' }, place: DEFAULT_PIP_PLACE });
    const box = output.getByTestId('pip-box');
    await expect(box).toHaveAttribute('data-pip-phase', 'still');
    const own = await boxOn(output);
    if (!own) throw new Error('no box');
    const margin = Math.round(own.height * PIP_MARGIN);
    expect(own.gap).toBe(margin);
    expect(own.transform).toBe('');
    await expect.poll(() => handleOffBox(win)).toBeLessThanOrEqual(0.5);

    // The screens' clock held just before the band goes up: the move waits at its start.
    await holdClock(app, Date.now());
    await run(win, { type: 'showMessage', message: { id: 'band-box', text: 'Placeholder message' } });
    const shownAt = (await engineState(win)).layers.messages.find((m) => m.id === 'band-box')?.shownAt;
    if (shownAt === undefined) throw new Error('no time up');
    // Laid out clear of the band as drawn (measured), keeping its margin from it.
    await expect
      .poll(async () => {
        const now = await boxOn(output);
        return now?.band ? Math.abs(now.gap - (now.band.height + margin)) : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(0.5);
    const start = await boxOn(output);
    if (!start?.band) throw new Error('no band');
    // Drawn at its own place at the start: moved down by just the difference.
    const offset = Number(/^translateY\(([\d.]+)px\)$/u.exec(start.transform)?.[1]);
    expect(Math.abs(offset - (start.gap - own.gap))).toBeLessThanOrEqual(1.5);
    // Clear of it a quarter of a second after the band went up: nothing left moved, its bottom above the band's top.
    await holdClock(app, shownAt + 250);
    await expect.poll(async () => (await boxOn(output))?.transform).toBe('');
    const lifted = await boxOn(output);
    if (!lifted?.band) throw new Error('no band');
    expect(lifted.height - lifted.gap).toBeLessThanOrEqual(lifted.band.top - margin + 0.5);
    await expect.poll(() => handleOffBox(win)).toBeLessThanOrEqual(0.5);

    // The band goes (the screens' clock held just before): laid out at its own place at once, drawn where the band had
    // it, and back down a quarter of a second after the engine says the band went.
    await moveOver(shownAt);
    await holdClock(app, Date.now());
    await run(win, { type: 'hideMessage', messageId: 'band-box' });
    await expect(output.locator('[data-layer="messages"]')).toHaveCount(0);
    const bandOff = (await engineState(win)).standardBandOff;
    if (bandOff === undefined) throw new Error('no time the band went');
    await expect.poll(async () => (await boxOn(output))?.gap).toBe(own.gap);
    const going = await boxOn(output);
    const above = Number(/^translateY\(-([\d.]+)px\)$/u.exec(going?.transform ?? '')?.[1]);
    expect(Math.abs(above - (lifted.gap - own.gap))).toBeLessThanOrEqual(1.5);
    await holdClock(app, bandOff + 250);
    await expect.poll(async () => (await boxOn(output))?.transform).toBe('');
    await expect.poll(() => handleOffBox(win)).toBeLessThanOrEqual(0.5);
    await holdClock(app, null);

    // A band of two lines: the box clears all of it, keeping its margin.
    await moveOver(bandOff);
    await run(win, { type: 'showMessage', message: { id: 'band-long', text: LONG } });
    await expect
      .poll(async () => {
        const now = await boxOn(output);
        if (!now?.band || now.transform !== '') return Number.POSITIVE_INFINITY;
        return Math.abs(now.band.top - (now.height - now.gap) - margin);
      })
      .toBeLessThanOrEqual(0.5);
    const two = await boxOn(output);
    expect(two?.band?.height ?? 0, 'two lines').toBeGreaterThan((lifted.band.height * 3) / 2);
    await expect.poll(() => handleOffBox(win)).toBeLessThanOrEqual(0.5);
  } finally {
    await app.close();
  }
});

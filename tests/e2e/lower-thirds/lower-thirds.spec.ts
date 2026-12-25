import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { ProbeRead } from '../../../src/renderer/src/render/transition/big-moments/motion-probe';
import { LOWER_THIRD_TEMPLATES } from '../../../src/shared/lower-thirds/templates/lower-third-templates';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import type { PageGlobals } from '../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputPages,
  outputReady,
  setUpScreen,
  testDisplays,
} from '../helpers/helpers';
import { engineState, goLive, holdClock, makeSlides, setMovement } from '../helpers/shows/placeholder-slides';

/*
 * Lower thirds that move (Session 27, the design lab's): a key and fill group draws a kirtan's slides as a lower third
 * (Session 55: by its role, as Looks went; until then a Look could ask it of any group), which comes in as its slide
 * goes up, its box holds while its words change to the next slide's, and it leaves with a short fade (Calm 180 ms,
 * Bold 310 ms) when the slide is taken off on its own; Clear all takes it off at once. All by the engine's
 * clock: outputs held at moments (a test switch) draw the same, and a key and fill pair draws it alike.
 * Placeholder words only.
 */

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** The lower third as an output draws it now: what it is doing, and the styles that move it. */
const drawn = (out: Page) =>
  out.evaluate(() => {
    const root = document.querySelector<HTMLElement>('[data-testid="lower-third"]');
    if (!root) return null;
    const box = root.querySelector<HTMLElement>('[data-lt-box]');
    const old = root.querySelector<HTMLElement>('[data-lt-words="old"]');
    return {
      phase: root.dataset['ltPhase'] ?? '',
      at: root.dataset['ltAt'] ?? '',
      opacity: root.style.opacity,
      clip: box?.style.clipPath ?? '',
      old: old ? old.style.opacity : null,
      lines: [...root.querySelectorAll<HTMLElement>('[data-lt-line]')].map(
        (l) => `${l.style.opacity}|${l.style.top}`,
      ),
    };
  });

/**
 * A key and fill group, which draws slides as lower thirds (Session 55), on the test's main display (its fill's
 * screen) or on none (`display` false): the screen's id, '' with none.
 */
async function keyFillGroup(win: Page, display = true): Promise<string> {
  const displayId = display ? ((await testDisplays(win))[0]?.id ?? -1) : null;
  return win.evaluate(async (displayId) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.screens.createGroup('Placeholder switcher');
    if (!made.ok) throw new Error(made.message);
    const group = made.snapshot.groups.find((g) => g.name === 'Placeholder switcher')?.id ?? '';
    const role = await d.screens.setGroupRole(group, 'keyfill');
    if (!role.ok) throw new Error(role.message);
    if (displayId === null) return '';
    const used = await d.screens.assignDisplay(group, displayId, { coverOperator: true });
    if (!used.ok) throw new Error(used.message);
    // Keep these screens? (Session 50), in a test that asks it: kept, as a test needs the output.
    if ((await d.screens.pending()) !== null) await d.screens.keep();
    return used.snapshot.groups.find((g) => g.id === group)?.screens[0]?.id ?? '';
  }, displayId);
}

const WORDS = [
  'Placeholder lower third one\nPlaceholder line two',
  'Placeholder lower third three\nPlaceholder line four',
  'Placeholder lower third five',
];

/** Held before a change, so it waits at its start on every screen; then the change; its engine time. */
async function heldChange(app: ElectronApplication, change: () => Promise<unknown>): Promise<void> {
  await holdClock(app, Date.now() - 60_000);
  await change();
}

test('a slide with more lines than a lower third holds says so under LIVE, “Lower third shows 6 of 7 lines” (Sessions 31–36, SLD-8)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const seven = Array.from({ length: 7 }, (_, i) => `Placeholder line ${String(i + 1)}`).join('\n');
  const id = await makeSlides(
    win,
    'Placeholder long lower third',
    [{ words: seven }, { words: 'Placeholder short\nPlaceholder two' }],
    { kind: 'cut', durationMs: 0 },
  );
  await setUpScreen(win);
  const note = win.getByTestId('preview-lower-third');
  // The hall draws the slide as designed: nothing to say.
  await goLive(win, id, 0);
  await expect(win.getByTestId('live-text')).toContainText('slide 1 of 2');
  await expect(note).toHaveCount(0);
  // A key and fill group draws slides as a lower third: the first six of seven show, and LIVE says so.
  await keyFillGroup(win, false);
  await expect(note).toHaveText('Lower third shows 6 of 7 lines');
  // A slide that fits: nothing to say.
  await goLive(win, id, 1);
  await expect(win.getByTestId('live-text')).toContainText('slide 2 of 2');
  await expect(note).toHaveCount(0);
  await app.close();
});

test('a key and fill group’s lower third comes in, changes as its box holds, and leaves with a short fade; Clear all takes it off at once (Calm and Bold)', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const id = await makeSlides(
    win,
    'Placeholder lower third slides',
    WORDS.map((words) => ({ words })),
    { kind: 'cut', durationMs: 0 },
  );
  // The fill of a key and fill group (its only screen here).
  await keyFillGroup(win);
  const out = await outputPage(app);
  await outputReady(out);
  for (const movement of ['calm', 'bold'] as const) {
    await setMovement(app, movement);
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
    await holdClock(app, null);
    await dispatch(win, { type: 'clearAll' });
    await expect(out.getByTestId('lower-third')).toHaveCount(0);
    const bold = movement === 'bold';

    // In: part-way, coming (Calm fading as a whole, Bold's box opening from the middle); then still.
    await heldChange(app, () => goLive(win, id, 0));
    const shownAt = (await engineState(win)).layers.slide?.shownAt ?? 0;
    await holdClock(app, shownAt + 120);
    await expect
      .poll(async () => `${(await drawn(out))?.phase ?? ''} ${(await drawn(out))?.at ?? ''}`)
      .toBe('in 120');
    const coming = await drawn(out);
    if (bold) expect(coming?.clip, 'Bold opens its box from the middle').toMatch(/^inset\(0px [\d.]+%/u);
    else expect(Number(coming?.opacity), 'Calm fades in as a whole').toBeGreaterThan(0);
    if (!bold) expect(Number(coming?.opacity)).toBeLessThan(1);
    await holdClock(app, shownAt + 2000);
    await expect.poll(async () => (await drawn(out))?.phase).toBe('still');
    expect(await drawn(out)).toMatchObject({ opacity: '', clip: '', old: null, at: '' });

    // A change: the box holds (whole, not cut) while the old words go and the new come.
    await heldChange(app, () => goLive(win, id, 1));
    const changedAt = (await engineState(win)).layers.slide?.shownAt ?? 0;
    await holdClock(app, changedAt + 150);
    await expect
      .poll(async () => `${(await drawn(out))?.phase ?? ''} ${(await drawn(out))?.at ?? ''}`)
      .toBe('change 150');
    const changing = await drawn(out);
    expect(changing).toMatchObject({ opacity: '', clip: '' });
    expect(changing?.old, 'the old words are still there, going').not.toBeNull();
    await holdClock(app, changedAt + 2000);
    await expect.poll(async () => (await drawn(out))?.phase).toBe('still');
    expect((await drawn(out))?.old).toBeNull();

    // Taken off on its own (the slide layer cleared): it leaves with a short fade, then it is gone.
    await heldChange(app, () => dispatch(win, { type: 'clearLayer', layer: 'slide' }));
    const off = (await engineState(win)).slideOff;
    expect(off?.at).toEqual(expect.any(Number));
    const outAt = bold ? 150 : 90;
    await holdClock(app, (off?.at ?? 0) + outAt);
    await expect
      .poll(async () => `${(await drawn(out))?.phase ?? ''} ${(await drawn(out))?.at ?? ''}`)
      .toBe(`out ${String(outAt)}`);
    const going = await drawn(out);
    if (bold) expect(going?.clip, 'Bold closes its box').toMatch(/^inset\(/u);
    else expect(Number(going?.opacity), 'Calm fades out').toBeLessThan(1);
    await holdClock(app, (off?.at ?? 0) + 2000);
    await expect(out.getByTestId('lower-third')).toHaveCount(0);

    // Clear all: everything at once, the lower third with it.
    await holdClock(app, null);
    await goLive(win, id, 2);
    await expect.poll(async () => (await drawn(out))?.phase, { timeout: 10_000 }).toBe('still');
    await heldChange(app, () => dispatch(win, { type: 'clearAll' }));
    expect((await engineState(win)).slideOff).toBeNull();
    await expect(out.getByTestId('lower-third')).toHaveCount(0);
    await holdClock(app, null);
  }
  await app.close();
});

test('a key and fill pair draws its moving lower third alike at every held moment', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  const id = await makeSlides(
    win,
    'Placeholder key lower thirds',
    WORDS.map((words) => ({ words })),
    { kind: 'cut', durationMs: 0 },
  );
  const screens = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.screens.createGroup('Placeholder switcher');
    if (!made.ok) throw new Error(made.message);
    const group = made.snapshot.groups.find((g) => g.name === 'Placeholder switcher');
    const role = await d.screens.setGroupRole(group?.id ?? '', 'keyfill');
    if (!role.ok) throw new Error(role.message);
    // Two displays, the fill's and the key's, however many this computer has.
    for (const display of made.snapshot.displays.slice(0, 2)) {
      const used = await d.screens.assignDisplay(group?.id ?? '', display.id, { coverOperator: true });
      if (!used.ok) throw new Error(used.message);
    }
    return (await d.screens.get()).groups.find((g) => g.id === group?.id)?.screens ?? [];
  });
  expect(screens.map((s) => s.feed)).toEqual(['fill', 'key']);
  await expect.poll(() => outputPages(app).length).toBe(2);
  // Each page drawn far enough to say its feed (a window open before its page has drawn says none).
  const feeds = () =>
    Promise.all(outputPages(app).map((p) => p.getByTestId('output-root').getAttribute('data-feed')));
  await expect.poll(async () => (await feeds()).sort()).toEqual(['fill', 'key']);
  const byFeed = async (feed: string) => {
    for (const p of outputPages(app))
      if ((await p.getByTestId('output-root').getAttribute('data-feed')) === feed) return p;
    throw new Error(`no ${feed} output`);
  };
  const [fill, key] = [await byFeed('fill'), await byFeed('key')];
  // Both ready to draw the show (fonts in, the GPU warmed up: a window under another draws no frames, so it
  // may wait for the warm-up's longest, 8 s).
  for (const p of [fill, key]) await outputReady(p);
  for (const movement of ['calm', 'bold'] as const) {
    await setMovement(app, movement);
    for (const p of [fill, key])
      await expect(p.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
    await holdClock(app, null);
    await dispatch(win, { type: 'clearAll' });
    for (const p of [fill, key]) await expect(p.getByTestId('lower-third')).toHaveCount(0);
    const moments = async (at: number, offsets: number[], what: string) => {
      for (const t of offsets) {
        await holdClock(app, at + t);
        // Each has drawn the held moment (or is over, still or gone), then the two are the same.
        for (const p of [fill, key])
          await expect
            .poll(async () => {
              const d = await drawn(p);
              return d === null || d.at === '' || d.at === String(t);
            })
            .toBe(true);
        expect(JSON.stringify(await drawn(key)), `${movement} ${what} at ${String(t)} ms`).toBe(
          JSON.stringify(await drawn(fill)),
        );
      }
    };
    await heldChange(app, () => goLive(win, id, 0));
    await moments((await engineState(win)).layers.slide?.shownAt ?? 0, [60, 180, 400, 2000], 'in');
    await heldChange(app, () => goLive(win, id, 1));
    await moments((await engineState(win)).layers.slide?.shownAt ?? 0, [60, 200, 2000], 'a change');
    await heldChange(app, () => dispatch(win, { type: 'clearLayer', layer: 'slide' }));
    await moments((await engineState(win)).slideOff?.at ?? 0, [40, 120, 250], 'out');
    await holdClock(app, null);
  }
  await app.close();
});

async function startHeldOutput(env: Record<string, string> = {}) {
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
    ...env,
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const out = await outputPage(app);
    await outputReady(out);
    return { app, win, out };
  } catch (error) {
    await app.close();
    throw error;
  }
}

test('a lower third finishes its entrance when the held clock is let go', async () => {
  const { app, win, out } = await startHeldOutput();
  try {
    // Letter by letter in Bold only: in Calm, which every room starts in, the entrance is over in a quarter of a second.
    await setMovement(app, 'bold');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    const lowerThird = {
      id: 'placeholder-resume-lower-third',
      // The long letter entrance leaves time to hold it mid-flight before the clock is let go.
      lines: ['Placeholder '.repeat(7) + 'words'],
      where: 'both',
      look: DEFAULT_LOWER_THIRD_LOOK,
      animation: 'letter-type-band-fade-steady',
    };
    await heldChange(app, () => dispatch(win, { type: 'showLowerThird', lowerThird }));
    const shownAt = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
    expect(shownAt).toBeGreaterThan(0);
    const layer = out.getByTestId('lower-third-layer');
    await holdClock(app, shownAt + 120);
    await expect(layer).toHaveAttribute('data-lt-at', '120');
    await expect(layer).toHaveAttribute('data-lt-phase', 'in');
    await holdClock(app, null);
    expect(await layer.getAttribute('data-lt-phase')).toBe('in');
    await expect(layer).toHaveAttribute('data-lt-phase', 'still');
  } finally {
    await app.close();
  }
});

test('the motion probe sees a design’s accent move before its words and panel', async () => {
  const { app, win, out } = await startHeldOutput({ DRASHTI_TEST_MOTION_PROBE: '1' });
  // Screens follow the room's Movement (owner ruling 15 Dec 2026), and every room starts Calm: drawn in Bold.
  await setMovement(app, 'bold');
  await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
  try {
    const design = LOWER_THIRD_TEMPLATES.find((template) => template.id === 'gold-underline');
    if (!design) throw new Error('The Gold underline fixture is missing');
    const lowerThird = { ...design.input, id: 'placeholder-probe-lower-third' };
    await heldChange(app, () => dispatch(win, { type: 'showLowerThird', lowerThird }));
    const shownAt = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
    expect(shownAt).toBeGreaterThan(0);
    const layer = out.getByTestId('lower-third-layer');
    const accent = layer.locator('[data-lt-accent]');
    const read = (from: number): Promise<ProbeRead | undefined> =>
      out.evaluate((from) => window.drashtiMotionProbe?.read(from, Number.MAX_SAFE_INTEGER), from);
    const frames = async () => (await read(0))?.frames.length ?? 0;
    await holdClock(app, shownAt + 40);
    await expect(layer).toHaveAttribute('data-lt-at', '40');
    const firstPose = await accent.evaluate((element: HTMLElement) => element.style.transform);
    await expect.poll(frames).toBeGreaterThan(await frames());
    // Every frame from here on is one the probe has not yet seen: counted by the probe's own frames, never by a time
    // (it stamps a frame with when it began, and on a slow Mac a frame's callbacks run long after that, so the frame
    // that draws the move below can carry a time from before a Date.now() read here: Session 58, the gate split's run).
    const seen = await frames();

    // The first 126 ms draw only the accent. The layer, band and words look the same at both frames.
    await holdClock(app, shownAt + 100);
    await expect(layer).toHaveAttribute('data-lt-at', '100');
    expect(await accent.evaluate((element: HTMLElement) => element.style.transform)).not.toBe(firstPose);
    await expect
      .poll(async () => ((await read(0))?.changes['lowerThird'] ?? []).filter((i) => i >= seen).length)
      .toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});

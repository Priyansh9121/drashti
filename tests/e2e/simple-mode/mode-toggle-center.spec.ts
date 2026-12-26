import { expectLiveWords } from '../helpers/seeing/live-words';
import { expect, test, type Page } from '@playwright/test';
import { settled } from '../helpers/a11y';
import { sizeWindow } from '../helpers/seeing/fit-sweep';
import { dispatch } from '../helpers/seeing/hall-looks';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * A30-MODE-TOGGLE-CENTER (the owner's screenshot, 19 Dec 2026, alpha.29): the top bar's Simple Mode switch drew its
 * icon pinned to its left edge with an empty pill beside it, with the arrangement Night and the layout Ek, Pro Mode, a
 * window about 1960 px wide. What the switch draws sits in the middle of its pill: read in its own pixels (whatever
 * hides words, a clip, a colour or a font still loading, an empty room shows), the room left of what it draws and right
 * of it differ by 2 px at most. The owner's case first, then every arrangement and layout at the owner's width and at
 * 1280 (the narrowest the bar keeps every word), with nothing live and with a long live line (which takes the bar's
 * room from the words), so the report names every case.
 */

const ACTIVE_ARRANGEMENTS = ['console'] as const;
const ACTIVE_LAYOUTS = ['saral'] as const;

const SWITCH = 'simple-mode-switch';
const OWNERS_WINDOW = { width: 1960, height: 1100 };
const NARROW_WINDOW = { width: 1280, height: 800 };
/** A colour this far (summed over red, green and blue, 0-765) from the pill's own is something drawn. */
const INK = 60;
const LONG_NAME = 'Placeholder evening sabha with a long name, as a real programme is called on the night';

interface Room {
  left: number;
  right: number;
  width: number;
}

/**
 * The room left and right of what the switch draws, in its own pixels, or why it cannot be read. alpha.31's toggle is a
 * dark groove, a little lighter towards its foot, whose end is round: so each row's fill is the colour that most of the
 * row is like. (The groove is drawn in two or three shades by turns, so in a row through the letters their one white may
 * be its commonest single colour: at 1960 the groove itself was read as drawn, 26 Dec.) What lies outside the pill's
 * round ends (the bar's metal) and its 2 px edge are left out. So is the shadow that Pro's raised key throws into it from
 * the left, seen on a light groove alone: it begins at that edge and only fades.
 */
async function pixelRoom(win: Page): Promise<Room | string> {
  const button = win.getByTestId(SWITCH);
  if (!(await button.isVisible())) return 'no switch shown';
  const { width, height, rgba } = decodePng(
    await button.screenshot({ scale: 'css', animations: 'disabled' }),
  );
  /** The colour of a point, as one number; and how far two are apart, summed over red, green and blue. */
  const colour = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return ((rgba[i] ?? 0) << 16) | ((rgba[i + 1] ?? 0) << 8) | (rgba[i + 2] ?? 0);
  };
  const apart = (a: number, b: number) =>
    [16, 8, 0].reduce((sum, by) => sum + Math.abs(((a >> by) & 255) - ((b >> by) & 255)), 0);
  let first = Infinity;
  let last = -Infinity;
  for (let y = 2; y < height - 2; y++) {
    const radius = height / 2;
    const end = Math.ceil(radius - Math.sqrt(Math.max(0, (radius - 2) ** 2 - (y + 0.5 - radius) ** 2)));
    const counts = new Map<number, number>();
    for (let x = end; x < width - end; x++) {
      const key = colour(x, y);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const like = (key: number) =>
      [...counts].reduce((sum, [other, n]) => sum + (apart(key, other) > INK ? 0 : n), 0);
    const fill = [...counts].sort(([a, n], [b, m]) => like(b) - like(a) || m - n)[0]?.[0] ?? 0;
    const far = (x: number) => apart(colour(x, y), fill);
    let from = end;
    while (from < width - end && far(from) < far(from - 1)) from++;
    for (let x = from; x < width - end; x++) {
      if (far(x) > INK) {
        first = Math.min(first, x);
        last = Math.max(last, x);
      }
    }
  }
  if (first > last) return 'draws nothing';
  return { left: first, right: width - 1 - last, width };
}

/** The same room by the page's own boxes (the icon's and the words' boxes), for the report beside the pixels. */
const boxRoom = (win: Page) =>
  win.evaluate((id) => {
    const button = document.querySelector(`[data-testid="${id}"]`);
    if (!button) return 'no switch';
    const box = button.getBoundingClientRect();
    const parts = [
      ...button.querySelectorAll('svg'),
      ...button.querySelectorAll('[data-header-words], .console-mode-label-short'),
    ]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 1 && r.height > 1);
    if (!parts.length) return 'no box';
    return {
      left: Math.round((Math.min(...parts.map((p) => p.left)) - box.left) * 10) / 10,
      right: Math.round((box.right - Math.max(...parts.map((p) => p.right))) * 10) / 10,
      width: Math.round(box.width * 10) / 10,
    };
  }, SWITCH);

async function choose(
  win: Page,
  arrangement: string,
  layout: (typeof ACTIVE_LAYOUTS)[number],
): Promise<void> {
  expect(
    await win.evaluate(
      (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
      `arrangement:${arrangement}`,
    ),
  ).toEqual({ ok: true });
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', arrangement);
  await expect(win.locator('html')).toHaveAttribute('data-layout', layout);
  // Its fonts, every change of size or colour over (a layout's change eases), then a drawn frame.
  await win.evaluate(async () => {
    await document.fonts.ready;
  });
  await settled(win);
  await win.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

const offCentre = (room: Room | string) =>
  typeof room === 'string' ? room : Math.abs(room.left - room.right) > 2 ? JSON.stringify(room) : null;

test('A30-MODE-TOGGLE-CENTER: Console mode words draw in the middle of their pill at 1960 and 1280, idle and with a long live line', async () => {
  test.setTimeout(600_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const longId = await win.evaluate(async (name) => {
      const made = await (globalThis as PageGlobals).drashti.library.newFromWords(name, 'Placeholder one');
      if (!made.ok) throw new Error(made.message);
      return made.id;
    }, LONG_NAME);
    const off: string[] = [];
    let cases = 0;
    const check = async (what: string) => {
      cases++;
      const pixels = await pixelRoom(win);
      const bad = offCentre(pixels);
      if (bad) off.push(`${what}: pixels ${bad}, boxes ${JSON.stringify(await boxRoom(win))}`);
      return pixels;
    };
    for (const live of ['nothing live', 'a long live line'] as const) {
      if (live === 'a long live line') {
        await dispatch(win, { type: 'goLive', presentationId: longId, slideIndex: 0 });
        // The top bar's live line: what takes its room.
        await expect(win.locator('header').first()).toContainText('Placeholder evening sabha');
        await expectLiveWords(win, 'Placeholder evening sabha', true);
      }
      await sizeWindow(app, win, 'index.html', OWNERS_WINDOW);
      await choose(win, 'console', 'saral');
      const owners = await check(`Console 1960, ${live} (the owner's case)`);
      console.log(
        `A30_MODE_TOGGLE_CENTER the owner's case, ${live}: pixels ${JSON.stringify(owners)}, boxes ${JSON.stringify(await boxRoom(win))}`,
      );
      for (const size of [OWNERS_WINDOW, NARROW_WINDOW]) {
        await sizeWindow(app, win, 'index.html', size);
        for (const arrangement of ACTIVE_ARRANGEMENTS)
          for (const layout of ACTIVE_LAYOUTS) {
            await choose(win, arrangement, layout);
            await check(`${arrangement} ${layout} ${String(size.width)}, ${live}`);
          }
      }
    }
    console.log(
      `A30_MODE_TOGGLE_CENTER ${String(off.length)} of ${String(cases)} cases off centre\n  ${off.join('\n  ')}`,
    );
    expect(cases).toBe(2 * (1 + 2 * ACTIVE_ARRANGEMENTS.length * ACTIVE_LAYOUTS.length));
    await win.getByTestId(SWITCH).screenshot({
      path: test.info().outputPath('simple-mode-switch.png'),
      scale: 'css',
      animations: 'disabled',
    });
    await win
      .getByRole('group', { name: 'Interface mode: Pro', exact: true })
      .screenshot({ path: test.info().outputPath('mode-group.png'), scale: 'css', animations: 'disabled' });
    expect(off, 'every case: the switch draws in the middle of its pill').toEqual([]);
  } finally {
    await app.close();
  }
});

import { expect, test, type Page } from '@playwright/test';
import films from '../every-colour/a31-lower-thirds.json';
import { faultsIn, SCRIPTS, seenAs } from '../every-colour/scripts';
import { dispatch } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { engineState, holdClock, setMovement } from '../helpers/shows/placeholder-slides';

/*
 * The lower thirds with a story of their own (render/films/) on a hall screen, the engine's clock held at each moment:
 * drawn by the graphics chip where there is one, else as their plain card; perfectly still while the name is read; gone
 * at the end of their going and not after it. A name of any script is whole on them, and in its own reading order.
 */

const LINES = ['Placeholder Longfirstname Verylongfamilyname', 'Placeholder role', ''];
const own = films.flatMap((d) =>
  /^(?:LG|CL)-/u.test(d.id) ? [{ id: d.id, inMs: d.inMs, outMs: d.outMs ?? Number.NaN }] : [],
);

const show = (win: Page, id: string, name: string, lines: readonly string[]) =>
  dispatch(win, {
    type: 'showLowerThird',
    lowerThird: {
      id: name,
      lines: [...lines],
      look: {
        text: '#ffffff',
        band: '#101828',
        bandOpacity: 1,
        font: 'Noto Sans',
        weight: 700,
        size: 5,
        align: 'left',
        bottom: 8,
        style: `lt30-${id}`,
      },
      where: 'both',
      animation: 'slide-left-steady',
    },
  });

for (const chip of [true, false])
  test(`${chip ? 'with' : 'without'} a graphics chip: each comes, rests still and goes`, async () => {
    test.setTimeout(240_000);
    // One colour space for the whole run, as in a31-lower-thirds.strict.ts: its pictures are compared byte for byte.
    const { app } = await launchApp(
      {
        DRASHTI_TEST_CLOCK_HOLD: '1',
        DRASHTI_WINDOWED_OUTPUTS: '1',
        DRASHTI_TEST_GPU_COMPOSITING: chip ? 'enabled' : 'disabled_software',
      },
      undefined,
      {},
      ['--force-color-profile=srgb'],
    );
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await setUpScreen(win, 'Main Hall', 0);
      const hall = await outputPage(app);
      await outputReady(hall);
      await setMovement(app, 'bold');
      await expect(hall.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
      const empty = await hall.screenshot();
      expect(own.length).toBeGreaterThanOrEqual(6);
      for (const d of own) {
        await holdClock(app, Date.now() - 60_000);
        const shown = await show(win, d.id, `placeholder-film-${d.id}`, LINES);
        expect(shown, d.id).toMatchObject({ ok: true });
        const at = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
        const film = hall.locator(`[data-lt30="${d.id}"]`);

        await holdClock(app, at + Math.round(d.inMs * 0.7));
        await expect(film, d.id).toHaveAttribute('data-film', chip ? 'graphics' : 'card');
        await expect(film, d.id).toHaveAttribute('data-lt-phase', 'in');
        const coming = await hall.screenshot();
        expect(coming.equals(empty), `${d.id}: it is seen as it comes`).toBe(false);

        await holdClock(app, at + d.inMs + 100);
        await expect(film, d.id).toHaveAttribute('data-lt-phase', 'still');
        const rest = await hall.screenshot();
        expect(rest.equals(coming), `${d.id}: it comes`).toBe(false);
        await holdClock(app, at + d.inMs + 3700);
        await hall.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        expect((await hall.screenshot()).equals(rest), `${d.id}: still while it is read`).toBe(true);

        // Its whole plate is on the screen, its words within the picture.
        const words = await film.locator('[data-film-line]').evaluateAll((all) =>
          all.map((el) => {
            const box = el.getBoundingClientRect();
            return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
          }),
        );
        expect(words, `${d.id}: its two lines`).toEqual([true, true]);

        await dispatch(win, { type: 'hideLowerThird' });
        const off = (await engineState(win)).lowerThirdOff?.at ?? 0;
        expect(off, d.id).toBeGreaterThan(0);
        await holdClock(app, off + Math.round(d.outMs * 0.4));
        await expect(film, d.id).toHaveAttribute('data-lt-phase', 'out');
        expect((await hall.screenshot()).equals(rest), `${d.id}: it goes`).toBe(false);
        await holdClock(app, off + d.outMs);
        await expect(film, `${d.id}: gone in ${String(d.outMs)} ms`).toHaveCount(0);
        expect(d.outMs, d.id).toBeLessThanOrEqual(700);
        expect((await hall.screenshot()).equals(empty), `${d.id}: it leaves nothing behind`).toBe(true);
        await holdClock(app, null);
      }
    } finally {
      await app.close();
    }
  });

test('a name in Tamil, in Arabic, and in Hebrew and English is whole on each, in its own reading order', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_TEST_CLOCK_HOLD: '1', DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    const faults: string[] = [];
    for (const d of own)
      for (const script of ['Tamil', 'Arabic', 'Hebrew and English']) {
        const words = (SCRIPTS[script]?.words ?? '').replace(/ 2026.$/u, '!');
        await holdClock(app, Date.now() - 60_000);
        const shown = await show(win, d.id, `placeholder-film-${d.id}-${script}`, [words, words, '']);
        expect(shown, d.id).toMatchObject({ ok: true });
        const at = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
        await holdClock(app, at + d.inMs + 100);
        const film = hall.locator(`[data-lt30="${d.id}"][data-lt-phase="still"]`);
        await expect(film, d.id).toHaveAttribute('data-film', /graphics|card/u);
        const lines = film.locator('[data-film-line]:not([data-film-old])');
        await expect(lines, `${d.id}, ${script}: its two lines`).toHaveText([words, words]);
        for (const line of [0, 1])
          faults.push(
            ...faultsIn(
              `${d.id}, line ${String(line + 1)}`,
              script,
              await seenAs(hall, `[data-lt30="${d.id}"] [data-film-line="${String(line)}"]`, words),
            ),
          );
      }
    expect(faults).toEqual([]);
  } finally {
    await app.close();
  }
});

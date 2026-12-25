import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { dispatch } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';

/*
 * alpha.31: the real operator window with a slide live, beside the Console design the owner approved. The pictures are
 * kept for the owner; the paint the design names is read from the window. A31_COLOURS picks the colours.
 */
const colours = (process.env['A31_COLOURS'] ?? '15,01,36,63').split(',');

test(`the Console look with a slide live, in ${colours.join(', ')}`, async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const presentationId = await win.evaluate(async () => {
      const words = 'Placeholder one\n\nPlaceholder two\n\nPlaceholder three';
      const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
        'Placeholder slides',
        words,
      );
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    expect(await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 })).toMatchObject({
      ok: true,
    });
    for (const id of colours) {
      const chosen = await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
      expect(chosen).toEqual({ ok: true });
      await letTimePass(win, 700, 'the colours have glided to the new ones');
      const path = (name: string) => join('test-results', 'a31-look-pictures', `${id}-${name}.png`);
      await win.screenshot({ path: path('live') });
      await win.getByTestId('show-next').hover();
      await letTimePass(win, 900, 'the shine has slid across Next');
      await win.screenshot({ path: path('pointer-over') });
      await win.mouse.move(400, 500);
    }
  } finally {
    await app.close();
  }
});

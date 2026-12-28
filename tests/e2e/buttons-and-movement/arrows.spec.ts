import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { settled } from '../helpers/a11y';
import { chooseMenuItem, importAndGetIds, openSection, type PageGlobals } from '../helpers/helpers';
import { makeTestTone } from '../helpers/shows/test-media';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * How arrows move (src/renderer/src/ui/movement/arrows.css, motion/answers/arrows.ts): paint in their own place, for the mouse alone, and
 * nothing of it left. Their shapes are ui/movement/arrows.test.ts's.
 */

type Watched = typeof globalThis & { arrowsGone?: string[] };
/** The arrows that go from now on, by their icons' names, and the rows that glide. */
async function watch(win: Page): Promise<void> {
  await win.evaluate(() => {
    const w = globalThis as Watched;
    if (w.arrowsGone) {
      w.arrowsGone = [];
      return;
    }
    w.arrowsGone = [];
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
    Element.prototype.animate = function (this: Element, frames, options) {
      if (Array.isArray(frames) && frames[0] && '--arrow-run' in frames[0])
        w.arrowsGone?.push([...this.classList].filter((name) => name.startsWith('lucide-')).join(' '));
      else if (this.hasAttribute('data-track-id')) w.arrowsGone?.push('a row');
      return own.call(this, frames, options);
    };
  });
}
const gone = (win: Page) => win.evaluate(() => (globalThis as Watched).arrowsGone);
/** No second arrow, no mark and nothing running: the window at rest. */
const atRest = (win: Page) =>
  expect
    .poll(() =>
      win.evaluate(() => [
        document.querySelectorAll('[data-arrow], [data-next]').length,
        // The two keys of an empty window move for as long as nothing is there (the owner, 28 Dec 2026): theirs alone.
        [...document.querySelectorAll('svg')]
          .flatMap((svg) => svg.getAnimations({ subtree: true }))
          .filter(
            (one) =>
              !(
                one instanceof CSSAnimation &&
                one.animationName.startsWith('floating-') &&
                (one.effect as KeyframeEffect | null)?.target?.closest('[data-floating]')
              ),
          ).length,
      ]),
    )
    .toEqual([0, 0]);
/** Exactly these have gone, and nothing after them: an arrow leaves a few ms after its click, as its part is asked for. */
const went = async (win: Page, arrows: string[]) => {
  await expect.poll(() => gone(win)).toEqual(arrows);
  await atRest(win);
  expect(await gone(win), 'and no other').toEqual(arrows);
};
/** None has gone, some frames later either. */
const stood = async (win: Page) => {
  await win.evaluate(async () => {
    for (let i = 0; i < 10; i++) await new Promise((next) => requestAnimationFrame(next));
  });
  expect(await gone(win)).toEqual([]);
};
const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('It is not on screen');
  return box;
};

test('↗ lifts off under the mouse and its button stands; Help’s underline takes 200 ms; keyboard and Reduced are still', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    for (const id of ['bar-lower-thirds', 'open-pip']) {
      const button = win.getByTestId(id),
        arrow = button.locator('[data-opens-window]');
      const box = await boxOf(button);
      await watch(win);
      await button.hover();
      await expect(arrow).toHaveCSS('--arrow-turn', '1');
      await expect.poll(() => gone(win)).toEqual(['lucide-arrow-up-right']);
      expect(await boxOf(button)).toEqual(box);
      await win.mouse.move(5, 5);
      await expect(arrow).toHaveCSS('--arrow-turn', '0');
      await atRest(win);
    }
    // The tools' round key, after the left side was folded and opened: by key and by mouse their panel opens, and the
    // key's arrow goes over to the other side with it, and back as it folds.
    const tools = win.getByTestId('all-tools-key'),
      over = tools.locator('svg');
    for (const open of ['false', 'true']) {
      await win.getByTestId('left-fold').click();
      await expect(win.getByTestId('left-fold')).toHaveAttribute('aria-expanded', open);
    }
    for (const how of ['key', 'mouse'])
      for (const [open, turn] of [
        ['true', '0'],
        ['false', '1'],
      ] as const) {
        await (how === 'key' ? tools.press('Enter') : tools.click());
        await expect(tools).toHaveAttribute('aria-expanded', open);
        await expect(over).toHaveCSS('--arrow-turn', turn);
      }
    await chooseMenuItem(app, 'manual');
    const dialog = win.getByRole('dialog', { name: 'Drashti Manual', exact: true });
    await expect(dialog).toBeVisible();
    // It grows to its size as it opens, its links with it: their places are read once it is there.
    await settled(win);
    const link = dialog.locator('nav button[data-help-text-link]').first(),
      words = link.locator('[data-help-link-words]');
    const box = await link.boundingBox();
    await link.hover();
    await expect
      .poll(() => words.evaluate((n) => new DOMMatrix(getComputedStyle(n, '::after').transform).a))
      .toBe(1);
    expect(await link.boundingBox()).toEqual(box);
    expect(await words.evaluate((n) => getComputedStyle(n, '::after').transitionDuration)).toBe('0.2s');
    await win.keyboard.press('Tab');
    expect(await words.evaluate((n) => new DOMMatrix(getComputedStyle(n, '::after').transform).a)).toBe(0);
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await link.hover();
    expect(await words.evaluate((n) => new DOMMatrix(getComputedStyle(n, '::after').transform).a)).toBe(0);
  } finally {
    await app.close();
  }
});

test('Up in a list: its arrow goes, for the mouse alone, and the rows stand; live, only what is pressed moves', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-arrows-'));
    const tones = await importAndGetIds(
      win,
      ['one', 'two', 'three', 'four'].map((name) =>
        makeTestTone(join(dir, `Placeholder tone ${name}.wav`), { seconds: 1 }),
      ),
    );
    await win.evaluate(async (ids) => {
      const { music } = (globalThis as PageGlobals).drashti;
      const list = await music.create('Placeholder arrows');
      if (!list.ok || list.id === undefined) throw new Error(list.ok ? 'no list' : list.message);
      await music.addTracks(list.id, ids, null);
    }, tones);
    await openSection(win, 'audio');
    await win.getByTestId('music-playlist').filter({ hasText: 'Placeholder arrows' }).click();
    const list = win.getByTestId('music-tracks');
    const rows = list.getByTestId('music-track');
    await expect(rows).toHaveCount(4);
    const order = () => rows.evaluateAll((all) => all.map((row) => row.getAttribute('data-track-id')));
    const before = await order();
    const up = rows.nth(2).getByRole('button', { name: 'Up', exact: true });
    await up.scrollIntoViewIfNeeded();
    await settled(win);
    await watch(win);
    await up.click();
    const [first, second, third, ...rest] = before;
    await expect.poll(order).toEqual([first, third, second, ...rest]);
    // The rows are at their places at once.
    await went(win, ['lucide-arrow-up']);

    // By key the same is done, and nothing moves.
    await watch(win);
    await rows.nth(1).getByRole('button', { name: 'Down', exact: true }).focus();
    await win.keyboard.press('Enter');
    await expect.poll(order).toEqual(before);
    await stood(win);
    await atRest(win);

    // Something is live: an arrow pointed at stands still, and one that is pressed still answers.
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setBlackout', on: true }),
    );
    await expect(win.getByTestId('blackout-button')).toHaveAttribute('data-lit', 'true');
    const pip = win.getByTestId('open-pip');
    await watch(win);
    await pip.hover();
    // The button itself is the mouse's (once the show's change is 0.8 s old): the arrow could have gone then.
    await expect
      .poll(async () => {
        await pip.hover({ position: { x: 8, y: 8 } });
        await pip.hover();
        return pip.getAttribute('data-hand31');
      })
      .toBe('yes');
    await stood(win);
    await up.click();
    await expect.poll(order).not.toEqual(before);
    await went(win, ['lucide-arrow-up']);

    await win.emulateMedia({ reducedMotion: 'reduce' });
    await watch(win);
    await up.click();
    await stood(win);
  } finally {
    await app.close();
  }
});

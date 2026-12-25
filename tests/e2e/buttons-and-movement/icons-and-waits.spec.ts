import { expect, test, type Page } from '@playwright/test';
import { chooseMenuItem, windowShowing, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp, owner } from '../helpers/operator-motion-native';

/*
 * alpha.31: an icon says what it does, once, for a hand that rests on it (while something is live only for a press, by a
 * key never, and never a key of the show), and each kind of waiting has a sign of its own that moves on the page's one
 * clock. Placeholder presentations only.
 */

interface Moved {
  icon: string;
  on: boolean;
  /** By the page's clock. */
  at: number;
  /** In a key of the show, or one of the hall's switches. */
  show: boolean;
}
type Watch = typeof globalThis & { movedIcons?: Moved[]; pressedAt?: number };

/** Every icon that starts or stops to move in the page from now on, and when the mouse was last pressed. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const w = globalThis as Watch;
    const moved: Moved[] = (w.movedIcons = []);
    addEventListener('pointerdown', (e) => (w.pressedAt = e.timeStamp), true);
    new MutationObserver((changes) => {
      for (const { target } of changes) {
        const icon = target as SVGElement;
        moved.push({
          icon: /lucide-[\w-]+/u.exec(icon.getAttribute('class') ?? '')?.[0] ?? '?',
          on: icon.hasAttribute('data-moves'),
          at: performance.now(),
          show: icon.closest('[data-show-control], [data-testid="screen-switches"]') !== null,
        });
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-moves'] });
  });
const moves = (page: Page, icon: string) =>
  page.evaluate((icon) => ((globalThis as Watch).movedIcons ?? []).filter((m) => m.icon === icon), icon);
/** It moved so many times in all, and is still again. */
const movedTimes = async (page: Page, icon: string, times: number, why: string) => {
  await expect.poll(async () => (await moves(page, icon)).filter((m) => !m.on).length, why).toBe(times);
  expect((await moves(page, icon)).length, why).toBe(2 * times);
};

test('an icon answers the hand that rests on it, once; live only the pressed one; never a key of the show', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await win.locator('#live-preview-title').click();
    await watch(win);
    const timers = win.getByTestId('tool-rail-timers');
    const audio = win.getByTestId('tool-rail-audio');
    await timers.hover();
    await movedTimes(win, 'lucide-timer', 1, 'the stopwatch, as the hand rests on it');
    // The hand moves on over the same button: it stays still. The next icon's own movement says that time has passed.
    const box = await timers.boundingBox();
    if (!box) throw new Error('not on screen');
    await win.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 + 2, { steps: 3 });
    await audio.hover();
    await movedTimes(win, 'lucide-music', 1, 'the note, as the hand rests on it');
    await movedTimes(win, 'lucide-timer', 1, 'the stopwatch, the hand still on it');
    // One movement at a time in the icon, and none that goes on.
    expect(await win.evaluate(() => document.querySelectorAll('[data-moves]').length)).toBe(0);

    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const id = (await d.library.listPresentations()).find((p) => p.slideCount > 2)?.id ?? '';
      await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
    });
    await expect(win.locator('#live-preview-title')).toHaveAttribute('data-lit', 'true');
    // For 0.8 s after the show changes nothing in the window starts to move (engine/show-quiet.ts).
    await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
    await timers.hover();
    await timers.click();
    await movedTimes(win, 'lucide-timer', 2, 'the stopwatch, pressed while something is live');
    const pressed = await win.evaluate(() => (globalThis as Watch).pressedAt ?? 0);
    expect(
      (await moves(win, 'lucide-timer'))[2]?.at,
      'by the press, not as the hand came',
    ).toBeGreaterThanOrEqual(pressed);

    // Next and what else runs the show keep still, and a key of the keyboard moves nothing.
    await win
      .getByRole('button', { name: /^Next\b/u })
      .first()
      .click();
    await audio.focus();
    await win.keyboard.press('Enter');
    await expect(audio).toHaveAttribute('aria-expanded', 'true');
    await movedTimes(win, 'lucide-music', 1, 'the note, by the keyboard');
    expect(await win.evaluate(() => (globalThis as Watch).movedIcons?.some((m) => m.show))).toBe(false);
  } finally {
    await app.close();
  }
});

test('the six signs of waiting move in step, and stand with reduced motion', async () => {
  const { app } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively', DRASHTI_DIAGNOSTICS: '1' });
  try {
    await chooseMenuItem(app, 'component-gallery');
    const parts = await windowShowing(app, (p) => p.url().includes('gallery.html'), 'the parts');
    const signs = parts.locator('[data-waiting]');
    await signs.first().scrollIntoViewIfNeeded();
    const now = () =>
      parts.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-waiting][data-going]')].map((sign) => ({
          kind: sign.dataset['waiting'],
          clocks: [...new Set(sign.getAnimations({ subtree: true }).map((a) => a.startTime))],
        })),
      );
    await expect
      .poll(async () => [...new Set((await now()).map((s) => s.kind))].sort(), 'all six in sight')
      .toEqual(['files', 'joining', 'long', 'making', 'searching', 'short']);
    for (const sign of await now()) {
      expect(sign.clocks, `${String(sign.kind)} by the page’s own clock`).toEqual([0]);
    }
    await parts.emulateMedia({ reducedMotion: 'reduce' });
    await expect
      .poll(() =>
        parts.evaluate(
          () =>
            document
              .getAnimations()
              .filter((a) => a instanceof CSSAnimation && a.animationName.startsWith('wait-')).length,
        ),
      )
      .toBe(0);
    await expect(signs.first()).toBeVisible();
  } finally {
    await app.close();
  }
});

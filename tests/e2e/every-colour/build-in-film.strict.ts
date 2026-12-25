import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openingHeld, usedOnce } from '../buttons-and-movement/build-in';

/*
 * The window that builds itself (alpha.31), moment by moment, to judge by eye (it judges nothing): the photo and every
 * part are held, then set to each moment in turn.
 *   A31_COLOUR=s76   A31_OUT=<a folder for the pictures>   A31_PHOTO=<another opening photo than the tests' own>
 */
const colour = process.env['A31_COLOUR'] ?? 's76';
const out = process.env['A31_OUT'] ?? join('test-results', 'a31-build-in-film');
/** Since the photo began to clear. */
const MOMENTS = [0, 100, 200, 250, 300, 350, 400, 450, 500, 560, 620, 700, 800, 920];

test(`the window that builds itself, in ${colour}`, async () => {
  test.setTimeout(180_000);
  const { app, win } = await openingHeld(
    await usedOnce(colour),
    process.env['A31_PHOTO'] ? { DRASHTI_TEST_OPENING_PHOTO: process.env['A31_PHOTO'] } : {},
  );
  try {
    await win.evaluate(() => {
      const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
      Element.prototype.animate = function (this: Element, frames, options) {
        const animation = own.call(this, frames, options);
        animation.pause();
        return animation;
      };
      // Its own clock stands too: a moment lasts as long as its picture takes.
      const later = window.setTimeout.bind(window);
      window.setTimeout = ((run: () => void, ms?: number) =>
        later(run, (ms ?? 0) > 800 ? 600_000 : ms)) as typeof window.setTimeout;
    });
    mkdirSync(out, { recursive: true });
    for (const [i, at] of MOMENTS.entries()) {
      await win.evaluate(async (t) => {
        const photo = document.querySelector('[data-testid="opening"]');
        const draw = () => new Promise((drawn) => requestAnimationFrame(drawn));
        const set = () => {
          for (const a of document.getAnimations()) {
            const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
            if (!target) continue;
            a.pause();
            // The build is asked for one millisecond into the clearing (OpeningAtStart.tsx's first look at it).
            a.currentTime = photo?.contains(target)
              ? Math.min(1999, 1550 + Math.max(1, t))
              : Math.max(0, t - 1);
          }
        };
        set();
        await draw();
        await draw();
        await draw();
        set();
        const cover = document.querySelector<HTMLElement>('[data-testid="opening-start"]');
        if (cover && t >= 450) cover.style.visibility = 'hidden';
        await draw();
      }, at);
      writeFileSync(
        join(out, `${colour}-${String(i).padStart(2, '0')}-${String(at)}ms.png`),
        await win.screenshot({ scale: 'css' }),
      );
    }
    await expect(win.getByTestId('today')).toBeVisible();
  } finally {
    await app.close();
  }
});

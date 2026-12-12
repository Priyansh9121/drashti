import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, slidesOf } from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow, WELCOME } from './placeholder-show';

/*
 * The NEXT row (alpha.28, P12 Signature 3; the owner's approved mockup): in the running order, the row of the slide
 * Next will put up has a bhagwa edge and a NEXT tag in bhagwa's words, just after the LIVE row, and it moves with the
 * show at once. Only one row is NEXT, never the LIVE one, and none when a picture is next. Placeholder content only.
 */

/** A colour as this window draws it, from one of its tokens. */
const tokenColour = (where: Locator, token: string) =>
  where.evaluate((el, t) => {
    const probe = document.createElement('span');
    probe.style.color = `var(--color-${t})`;
    el.ownerDocument.body.append(probe);
    const drawn = getComputedStyle(probe).color;
    probe.remove();
    return drawn;
  }, token);

test('the NEXT row: a bhagwa edge and a NEXT tag on the slide Next puts up, moving with the show (alpha.28 P12)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  const open = win.getByTestId('open-playlist');
  const kirtan = slidesOf(win, KIRTAN);
  await kirtan.nth(1).click();
  await expect(kirtan.nth(1)).toHaveAttribute('aria-current', 'true');

  // The row after LIVE is NEXT: its tag, its words to a screen reader, and only that row.
  const tags = open.locator('[data-next-tag]');
  await expect(tags).toHaveCount(1);
  await expect(kirtan.nth(2).locator('[data-next-tag]')).toHaveText('NEXT');
  await expect(kirtan.nth(2)).toHaveAttribute('data-next', 'true');
  await expect(kirtan.nth(2)).toHaveAttribute('aria-label', /, next/u);
  await expect(kirtan.nth(1)).not.toHaveAttribute('data-next', 'true');
  // In the signal's own colours: the tag in `next-fg`, the edge in `next`.
  const tag = kirtan.nth(2).locator('[data-next-tag]');
  expect(await tag.evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColour(tag, 'next-fg'));
  expect(await kirtan.nth(2).evaluate((el) => getComputedStyle(el).boxShadow)).toContain(
    await tokenColour(tag, 'next'),
  );

  // Next: NEXT moves on with LIVE, at once.
  await win.getByTestId('show-next').click();
  await expect(kirtan.nth(2)).toHaveAttribute('aria-current', 'true');
  await expect(kirtan.nth(3).locator('[data-next-tag]')).toHaveCount(1);
  await expect(tags).toHaveCount(1);

  // The kirtan's last slide up: a picture is next, so no slide's row is NEXT.
  await kirtan.nth(4).click();
  await expect(kirtan.nth(4)).toHaveAttribute('aria-current', 'true');
  await expect(tags).toHaveCount(0);

  // The welcome's slide up: Next starts the kirtan, at its first slide.
  await slidesOf(win, WELCOME).nth(0).click();
  await expect(slidesOf(win, WELCOME).nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(kirtan.nth(0).locator('[data-next-tag]')).toHaveCount(1);
  await expect(tags).toHaveCount(1);
  await app.close();
});

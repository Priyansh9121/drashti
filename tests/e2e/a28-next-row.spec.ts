import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, slidesOf } from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow, WELCOME } from './placeholder-show';

/*
 * The NEXT row (alpha.28, P12 Signature 3; the owner's approved mockup): in the running order, the row of the slide
 * Next will put up has an edge and a NEXT tag in the signal's words, just after the LIVE row, and it moves with the show
 * at once. Only one row is NEXT, never the LIVE one, and none when a picture is next. Since alpha.31 (the owner's shiny
 * colours, 22 Dec 2026) the edge is a strip of the colour's metal, 4 px wide down the row's start, no longer a ring of
 * the signal round the row. Placeholder content only.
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

/** The strip down a row's start, if any: its paint, its size and that it is drawn once, from the row's own edge. */
const strip = (row: Locator) =>
  row.evaluate((el) => {
    const s = getComputedStyle(el);
    if (s.backgroundImage === 'none') return null;
    return {
      paint: s.backgroundImage,
      at: [s.backgroundSize, s.backgroundPosition, s.backgroundRepeat, s.backgroundOrigin],
    };
  });

test('the NEXT row: a metal edge and a NEXT tag on the slide Next puts up, moving with the show (alpha.28 P12)', async () => {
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
  // In the signal's own colours: the tag in `next-fg`; the edge the colour's metal (its `eds`), which has `next` in it.
  const tag = kirtan.nth(2).locator('[data-next-tag]');
  expect(await tag.evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColour(tag, 'next-fg'));
  const metal = await tag.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.backgroundImage = 'linear-gradient(180deg, var(--console-eds))';
    el.ownerDocument.body.append(probe);
    const drawn = getComputedStyle(probe).backgroundImage;
    probe.remove();
    return drawn;
  });
  expect(metal, 'the signal’s own colour in the metal').toContain(await tokenColour(tag, 'next'));
  expect(await strip(kirtan.nth(2))).toEqual({
    paint: metal,
    at: ['4px 100%', '0% 0%', 'no-repeat', 'border-box'],
  });
  // No other row has it: LIVE's is its own red, and a row that is neither has none.
  expect((await strip(kirtan.nth(1)))?.paint).not.toBe(metal);
  expect(await strip(kirtan.nth(3))).toBeNull();

  // Next: NEXT moves on with LIVE, at once.
  await win.getByTestId('show-next').click();
  await expect(kirtan.nth(2)).toHaveAttribute('aria-current', 'true');
  await expect(kirtan.nth(3).locator('[data-next-tag]')).toHaveCount(1);
  await expect(tags).toHaveCount(1);
  await expect.poll(async () => (await strip(kirtan.nth(3)))?.paint).toBe(metal);
  expect((await strip(kirtan.nth(2)))?.paint, 'the row now live').not.toBe(metal);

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

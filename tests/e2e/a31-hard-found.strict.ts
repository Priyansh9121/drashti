import { expect, test } from '@playwright/test';
import { apart, Child, say, type Step } from './a31-hard-monkey';
import { letTimePass, type PageGlobals } from './helpers';
import { VIDEO } from './placeholder-show';

/*
 * What a31-hard-monkey.strict.ts came upon, looked into and kept as tests of its own. Placeholder words only.
 */

/** Pro at its smallest: the Sound row's More opens down over the bottom bar, and lies on Black-out while it is open. */
test('Black-out answers at the first go while a menu lies half over it: the key B, and a press on what is seen of it', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1024, height: 645, colour: 's76' });
  const { win } = child;
  const step = async (s: Step) => {
    expect(await child.step(s), say(s)).toEqual([]);
  };
  const black = async () => (await child.engine()).blackout;
  try {
    await step({ do: 'put', what: 'sound' });
    const button = win.getByTestId('blackout-button');
    const menu = win.getByRole('menu');
    const open = async () => {
      await win.getByTestId('time-bar-row').getByTestId('time-bar-more').first().click();
      await expect(menu).toBeVisible();
    };
    await expect(button).toBeVisible();

    await open();
    await win.keyboard.press('b');
    await expect.poll(black, { message: 'the key B with the menu open' }).toBe(true);
    await win.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await win.keyboard.press('b');
    await expect.poll(black).toBe(false);

    await open();
    const seen = await button.evaluate((el) => {
      const r = el.getBoundingClientRect();
      for (let x = r.left + 6; x < r.right - 6; x += 2)
        if (el.contains(document.elementFromPoint(x, r.top + r.height / 2)))
          return { x, y: r.top + r.height / 2 };
      return null;
    });
    expect(seen, 'some of Black-out is seen beside the menu').not.toBeNull();
    if (seen) await win.mouse.click(seen.x, seen.y);
    await expect.poll(black, { message: 'one press on what is seen of it' }).toBe(true);
    await expect(menu, 'and the menu goes').toHaveCount(0);
  } finally {
    await child.close();
  }
});

/** Seen by the walk: the window's own highlight lay over LIVE's picture, 38 of 255 off what the hall showed. */
test('Select All with no field focused leaves LIVE’s picture as the hall shows it', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1280, height: 720, colour: 's76' });
  const { win } = child;
  try {
    const picture = win.locator('[data-testid="live-preview"] [data-testid="wallpaper-picture"] img').first();
    await expect(picture, 'the chosen wallpaper in LIVE').toBeVisible();
    const selected = () => win.evaluate(() => (getSelection()?.toString() ?? '').trim().length > 0);
    const box = await picture.boundingBox();
    expect(box).not.toBeNull();
    const clip = {
      x: (box?.x ?? 0) + (box?.width ?? 0) * 0.3,
      y: (box?.y ?? 0) + (box?.height ?? 0) * 0.3,
      width: (box?.width ?? 0) * 0.4,
      height: (box?.height ?? 0) * 0.3,
    };
    const before = await win.screenshot({ clip });
    await win.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
    await win.keyboard.press('ControlOrMeta+a');
    await expect.poll(selected, { message: 'the window is selected' }).toBe(true);
    const after = await win.screenshot({ clip });
    expect(apart(before, after), 'the most one part of LIVE changed, of 255').toBeLessThan(3);
  } finally {
    await child.close();
  }
});

/** A two-second video cleared by mistake: Oops, four seconds later, found it over and it went again in the same moment. */
test('Oops brings back a short video taken off by mistake, though it would be over by now, and it plays on in the hall', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1280, height: 720, colour: 's76' });
  const { win } = child;
  const send = (command: object) =>
    win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
  const up = async () => {
    const bg = (await child.engine()).layers.background;
    return bg?.kind === 'media' ? bg.mediaId : null;
  };
  try {
    const clip = await win.evaluate(
      async (name) =>
        (await (globalThis as PageGlobals).drashti.library.listMedia()).find((m) => m.name.startsWith(name))
          ?.id ?? '',
      VIDEO,
    );
    expect(clip, 'the short video is in the library').not.toBe('');
    expect((await child.engine()).chosenWallpaper ?? null, 'a wallpaper is chosen').not.toBeNull();
    const hall = child.hall();
    if (!hall) throw new Error('no audience window');
    // The hall notes each moment of the video that it draws, never its last one held: a shared Mac may look late.
    await hall.evaluate((id) => {
      const drawn: number[] = [];
      (globalThis as typeof globalThis & { a31Drawn?: number[] }).a31Drawn = drawn;
      const look = () => {
        const at = document.querySelector<HTMLVideoElement>(
          `[data-layer="background"] video[data-media-id="${id}"]`,
        )?.currentTime;
        if (at !== undefined && at > 0 && at < 1.9 && at !== drawn.at(-1)) drawn.push(at);
        requestAnimationFrame(look);
      };
      look();
    }, clip);
    const drawn = () =>
      hall.evaluate(() => (globalThis as typeof globalThis & { a31Drawn?: number[] }).a31Drawn?.length ?? 0);

    await send({
      type: 'setBackground',
      background: { kind: 'media', mediaId: clip, media: 'video', fit: 'fit', loop: false },
    });
    await expect.poll(drawn, { message: 'it plays in the hall', intervals: [50] }).toBeGreaterThan(3);
    await send({ type: 'clearLayer', layer: 'background' });
    await expect.poll(up).toBeNull();
    await letTimePass(win, 4_000, 'the hand goes to Oops: the two-second video would be over');
    const before = await drawn();
    await win.keyboard.press('F9');
    await expect.poll(drawn, { message: 'it plays on in the hall' }).toBeGreaterThan(before + 3);
    await expect.poll(up, { message: 'and goes at its end', timeout: 15_000 }).toBeNull();
  } finally {
    await child.close();
  }
});

import { expect, test } from '@playwright/test';
import { apart, Child, say, type Step } from './hard-monkey';
import { chooseMenuItem, holdStill, letTimePass, openSection, type PageGlobals } from '../helpers/helpers';

/*
 * What hard-monkey.strict.ts came upon, looked into and kept as tests of its own. Placeholder words only.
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

/** A twelve-second video cleared by mistake: Oops, once it would be over, had it go again in the same moment. */
test('Oops brings back a video taken off by mistake, though it would be over by now, and it plays on in the hall', async () => {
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
    const clip = child.ids.video;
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
        if (at !== undefined && at > 0 && at < 11.5 && at !== drawn.at(-1)) drawn.push(at);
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
    await letTimePass(win, 12_500, 'the hand goes to Oops late: the video would be over');
    const before = await drawn();
    await win.keyboard.press('F9');
    await expect.poll(drawn, { message: 'it plays on in the hall' }).toBeGreaterThan(before + 3);
    await expect.poll(up, { message: 'and goes at its end', timeout: 30_000 }).toBeNull();
  } finally {
    await child.close();
  }
});

/** The Lower Thirds window has an Undo of its own, beside its Delete; a hurried double click there takes one, not two. */
test('a lower third deleted in the Lower Thirds window comes back whole, in its place, by the Undo there', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1280, height: 720, colour: 's76' });
  const { win } = child;
  const list = () => win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.list());
  try {
    const before = await list();
    const id = child.ids.lowerThird;
    expect(before.length, 'more than one, so that a second could go').toBeGreaterThan(1);
    expect(before.map((l) => l.id)).toContain(id);
    await win.evaluate((id) => (globalThis as PageGlobals).drashti.lowerThirds.studio({ id }), id);
    await expect.poll(() => child.page('lower-thirds.html') !== null).toBe(true);
    const studio = child.page('lower-thirds.html');
    if (!studio) throw new Error('the Lower Thirds window did not open');
    await expect(studio.getByTestId('studio-delete')).toBeEnabled();
    await studio.getByTestId('studio-delete').dblclick();
    await expect(studio.getByTestId('studio-deleted')).toBeVisible();
    await expect
      .poll(async () => (await list()).map((l) => l.id))
      .toEqual(before.map((l) => l.id).filter((l) => l !== id));
    await studio.getByTestId('studio-undo').click();
    await expect.poll(list).toEqual(before);
    await expect(studio.getByTestId('studio-deleted')).toHaveCount(0);
  } finally {
    await child.close();
  }
});

/** Oops passed over what plays: with music started by mistake it took the slide out of the hall, and the music went on. */
test('Oops takes back the music started by mistake, or the Pause, and never the slide in the hall instead', async () => {
  test.setTimeout(240_000);
  const child = await Child.start({ mode: 'pro', width: 1280, height: 720, colour: 's76' });
  const { win } = child;
  const step = async (s: Step) => {
    expect(await child.step(s), say(s)).toEqual([]);
  };
  const oops = win.getByTestId('show-oops');
  /** What is up, as the engine has it: the slide, the sound's file, and whether the video waits. */
  const up = async () => {
    const { layers } = await child.engine();
    const bg = layers.background;
    return {
      slide: layers.slide?.slide.id ?? null,
      music: layers.audio?.music?.playlistId ?? null,
      video: bg?.kind === 'media' ? (bg.seek?.paused ? 'waits' : 'plays') : null,
    };
  };
  const hallVideo = (what: 'paused' | 'at') =>
    child.hall()?.evaluate((what) => {
      const v = document.querySelector<HTMLVideoElement>('[data-layer="background"] video');
      return v && (what === 'paused' ? v.paused : v.currentTime);
    }, what);
  try {
    // Only music plays: Oops is lit, and takes it off.
    await step({ do: 'put', what: 'music' });
    await expect.poll(up).toEqual({ slide: null, music: child.ids.music, video: null });
    await expect(oops, 'lit when only music plays').toBeEnabled();
    await step({ do: 'press', on: { id: 'show-oops', name: 'Oops', nth: 0 }, how: 'click' });
    await expect.poll(up).toEqual({ slide: null, music: null, video: null });

    // Music started over a slide: the slide stays in the hall and in LIVE (each step compares them).
    await step({ do: 'put', what: 'slide' });
    const { slide } = await up();
    expect(slide).not.toBeNull();
    await step({ do: 'put', what: 'music' });
    await expect.poll(up).toEqual({ slide, music: child.ids.music, video: null });
    await step({ do: 'key', key: 'F9' });
    await expect.poll(up).toEqual({ slide, music: null, video: null });

    // A video paused by mistake: it plays on in the hall from where it waits.
    await win.keyboard.press('F1');
    await step({ do: 'put', what: 'video' });
    await expect.poll(() => hallVideo('at'), { message: 'it plays in the hall' }).toBeGreaterThan(0.3);
    await win.getByTestId('time-bar-row').getByTestId('time-bar-pause').click();
    await expect.poll(async () => (await up()).video).toBe('waits');
    await expect.poll(() => hallVideo('paused')).toBe(true);
    const at = Number(await hallVideo('at'));
    await letTimePass(win, 1_500, 'the volunteer sees it stands still');
    await win.keyboard.press('F9');
    await expect.poll(async () => (await up()).video, { message: 'Oops of the Pause' }).toBe('plays');
    await expect.poll(() => hallVideo('paused')).toBe(false);
    const on = Number(await hallVideo('at'));
    expect(on, 'from where it waited, not where it would be by now').toBeLessThan(at + 1.2);
    await expect.poll(() => hallVideo('at'), { message: 'and it plays on' }).toBeGreaterThan(on);

    // A hand on the time bar, and then Oops: the slide put up before it goes, and the video never stops.
    await step({ do: 'put', what: 'slide' });
    const bar = await win.getByTestId('time-bar-row').getByRole('slider').first().boundingBox();
    if (!bar) throw new Error('no time bar');
    const y = bar.y + bar.height / 2;
    await win.mouse.move(bar.x + bar.width * 0.2, y);
    await win.mouse.down();
    for (const part of [0.25, 0.3, 0.2, 0.12]) {
      await win.mouse.move(bar.x + bar.width * part, y);
      await letTimePass(win, 170, 'the picture follows the hand');
    }
    await expect.poll(async () => (await up()).video, { message: 'it waits under the hand' }).toBe('waits');
    await win.mouse.up();
    await expect.poll(async () => (await up()).video).toBe('plays');
    await win.keyboard.press('F9');
    await expect.poll(async () => (await up()).slide, { message: 'Oops after the drag' }).toBeNull();
    expect((await up()).video, 'the drag is no step').toBe('plays');
    await expect.poll(() => hallVideo('paused')).toBe(false);
  } finally {
    await child.close();
  }
});

/** One of two lower thirds deleted with the keyboard: it had gone on to the other one's Delete, and Enter took that too. */
test('after a delete with the keyboard one more Enter deletes nothing, and the keyboard is on the row in its place', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
  const { win } = child;
  try {
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      for (const n of ['one', 'two']) {
        await d.messages.create({ name: `Placeholder ${n}`, template: `Placeholder ${n}`, fields: {} });
        await d.music.create(`Placeholder music ${n}`);
      }
    });
    for (const [section, list, key] of [
      ['lower-thirds', 'lower-thirds', 'lower-third-delete'],
      ['messages', 'messages', 'message-delete'],
      // Only the chosen one has a Delete there, and the next one is chosen as it goes.
      ['audio', 'music-playlists', 'music-delete'],
      // Chosen, its Delete is shown; the next one is not chosen by itself.
      [null, 'playlist-tree', 'row-delete'],
    ] as const)
      await test.step(list, async () => {
        if (section) await openSection(win, section);
        const rows = win.getByTestId(list).locator('li');
        if (!section)
          await rows.getByTestId('playlist-node').filter({ hasText: 'Placeholder Evening' }).click();
        // Only the shown Delete of a chosen row, or the first row's.
        const remove = win.getByTestId(list).getByTestId(key).filter({ visible: true }).first();
        // A playlist, of either kind, is asked about first.
        const asked = section === 'audio' || section === null;
        const sure = win.locator('[aria-modal="true"]').getByRole('button', { name: 'Delete', exact: true });
        // Down to two, so that the one left is alone.
        while (section && (await rows.count()) > 2) {
          const all = await rows.count();
          await remove.click();
          if (asked) await sure.click();
          await expect(rows).toHaveCount(all - 1);
        }
        const left = (await rows.count()) - 1;
        await remove.focus();
        await win.keyboard.press('Enter');
        if (asked) await sure.press('Enter');
        await expect(rows).toHaveCount(left);
        const on = () =>
          win.evaluate(() => {
            const el = document.activeElement;
            return el === document.body
              ? 'nowhere'
              : `${el?.tagName ?? ''} ${el?.getAttribute('data-testid') ?? ''}`;
          });
        await expect.poll(on).not.toBe('nowhere');
        const now = await on();
        await win.keyboard.press('Enter');
        await holdStill(
          async () => (await rows.count()) === left,
          700,
          `one more Enter deletes nothing (the keyboard was on: ${now})`,
        );
        expect(now, 'on the row, not on one of its keys').toMatch(/^LI /u);
      });
  } finally {
    await child.close();
  }
});

/** The question is asked again by the new mode's window; what opened it, and the first question, went with the old one. */
test('a delete question open as the mode is switched leaves the keyboard in the window when it is answered', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
  const { app, win } = child;
  try {
    const cancel = win.locator('[aria-modal="true"]').getByRole('button', { name: 'Cancel', exact: true });
    const node = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Evening' });
    for (const to of ['simple', 'pro'] as const)
      for (const asks of ['its Delete button', 'the Delete key'] as const)
        await test.step(`${asks}, to ${to}`, async () => {
          const from = to === 'simple' ? 'pro' : 'simple';
          const shown = (mode: string) =>
            win.getByTestId(mode === 'pro' ? 'simple-mode-switch' : 'simple-leave').filter({ visible: true });
          if (!(await shown(from).count())) await chooseMenuItem(app, 'switch-mode');
          await expect(shown(from)).toHaveCount(1);
          // Only the chosen row has the button.
          await node.click();
          if (asks === 'its Delete button')
            await win.getByRole('button', { name: 'Delete playlist “Placeholder Evening”' }).focus();
          await win.keyboard.press(asks === 'its Delete button' ? 'Enter' : 'Delete');
          await expect(cancel).toBeFocused();
          await chooseMenuItem(app, 'switch-mode');
          await expect(shown(to)).toHaveCount(1);
          await expect(cancel).toBeFocused();
          await win.keyboard.press('Space');
          await expect(cancel).toHaveCount(0);
          await expect
            .poll(() => win.evaluate(() => document.activeElement?.tagName), 'the keyboard is in the window')
            .not.toBe('BODY');
        });
  } finally {
    await child.close();
  }
});

/** At 1024 wide its card, in the window's middle, lay over the corner of LIVE's picture. */
test('a row’s number being typed is shown over the playlist, never over LIVE or a show control', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1024, height: 645, colour: 's76' });
  const { app, win } = child;
  try {
    for (const mode of ['pro', 'simple'] as const)
      await test.step(mode, async () => {
        if (mode === 'simple') {
          await chooseMenuItem(app, 'switch-mode');
          await expect(win.getByTestId('simple-leave').filter({ visible: true })).toHaveCount(1);
        }
        await win.keyboard.type('9999');
        const card = win.getByTestId('jump-box');
        await expect(card).toBeVisible();
        const [box, middle] = [
          await card.boundingBox(),
          await win.getByTestId('column-middle').boundingBox(),
        ];
        if (!box || !middle) throw new Error('no card, or no playlist');
        expect(box.x, 'from the playlist’s left').toBeGreaterThanOrEqual(middle.x);
        expect(box.x + box.width, 'to its right').toBeLessThanOrEqual(middle.x + middle.width);
        await win.keyboard.press('Escape');
        await expect(card).toHaveCount(0);
      });
  } finally {
    await child.close();
  }
});

/** Seen by the walk (26 Dec): the copy that leaves asked for About's lamps in the wrong folder, and they went out at once. */
test('About closed: its lamps go with it, and no picture is asked for where there is none', async () => {
  test.setTimeout(120_000);
  const child = await Child.start({ mode: 'simple', width: 1024, height: 645, colour: 's76' });
  const lost: string[] = [];
  child.win.on('requestfailed', (r) => lost.push(r.url()));
  try {
    expect(await child.step({ do: 'menu', id: 'about', then: 900 })).toEqual([]);
    await expect(child.win.locator('[data-about-flames] > span').first()).toBeVisible();
    const close = { id: 'button', name: 'Close About Drashti', nth: 0 };
    expect(await child.step({ do: 'press', on: close, how: 'click', then: 500 })).toEqual([]);
    await expect(child.win.locator('[data-about-flames]')).toHaveCount(0);
    expect(lost).toEqual([]);
  } finally {
    await child.close();
  }
});

/** A walk's error: its picture's address was let go before the copy of Pro that leaves had asked for it, and it was white. */
test('the Sabha flow’s PDF page keeps its picture in the window that goes as the mode is switched', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1280, height: 720, colour: 's02' });
  const { win } = child;
  try {
    if ((await win.getByTestId('sabha-flow-tab-page').count()) === 0)
      await win.getByTestId('sabha-flow-button').click();
    await win.getByTestId('sabha-flow-tab-page').click();
    const page = win.getByTestId('flow-page').first();
    await expect.poll(() => page.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    expect(await child.step({ do: 'mode', then: 900 })).toEqual([]);
  } finally {
    await child.close();
  }
});

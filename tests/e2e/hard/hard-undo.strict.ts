import { expect, type Locator, type Page, test } from '@playwright/test';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import { Child } from './hard-monkey';
import {
  editorGroup,
  holdStill,
  letTimePass,
  openLibrary,
  openSection,
  type PageGlobals,
  slideEditorWindow,
} from '../helpers/helpers';
import { PLAYLIST } from '../helpers/shows/placeholder-show';
import { openPanel } from '../sabha-flow/sabha-flow';
import { editorClosed, openEditor, openToolPanel } from '../helpers/seeing/tool-window';

/*
 * alpha.31, the hard testing: a hand that presses everything twice. Whatever has a Delete is deleted by a double click
 * and asked back by a double click on Undo: the library must then be what it was, all of it and in its order (its words,
 * looks, rows and sounds), with the change made before it still made, and nothing on the screens touched. Placeholder
 * words only.
 */

/** A hand's double click: the second press comes a tenth of a second later, on whatever is there by then. */
async function twice(on: Locator): Promise<void> {
  await on.hover();
  const box = await on.boundingBox();
  if (!box) throw new Error('nothing to press');
  const { mouse } = on.page();
  const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await mouse.click(...at);
  await letTimePass(on.page(), 100, 'the hand comes down again');
  await mouse.move(at[0], at[1] + 1);
  await mouse.down({ clickCount: 2 });
  await mouse.up({ clickCount: 2 });
}

const QUESTION = '[data-testid$="remove-confirm"], [data-testid$="delete-confirm"], [role="alertdialog"]';

/** What is alone in the walk's Drashti, with one more before it and one after it: put back, it has a place to find. */
async function threeOfEach({ win, ids }: Child): Promise<void> {
  await win.evaluate(async ({ picture, sound }) => {
    const d = (globalThis as PageGlobals).drashti;
    const must = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
      if (!r.ok) throw new Error((r as unknown as { message: string }).message);
      return r as Extract<T, { ok: true }>;
    };
    for (const which of ['middle', 'last']) {
      must(
        await d.messages.create({ name: `Placeholder ${which}`, template: `${which} {plate}`, fields: {} }),
      );
      const list = must(await d.music.create(`Placeholder ${which}`)).id ?? '';
      for (let n = 0; n < 3; n++) must(await d.music.addTracks(list, [sound], null));
    }
    const middle = must(await d.wallpapers.add([picture], null)).ids[0] ?? '';
    must(await d.wallpapers.add([picture], null));
    must(await d.wallpapers.choose(middle));
    for (const list of [
      await d.messages.list(),
      (await d.music.view()).playlists,
      (await d.wallpapers.view()).wallpapers,
    ])
      if (list.length !== 3) throw new Error(`${String(list.length)} of a kind, not three`);
  }, ids);
}
const musicMiddle = async (win: Page) => {
  await openSection(win, 'audio');
  const music = win.getByTestId('music-panel');
  await music.getByTestId('music-playlist').filter({ hasText: 'Placeholder middle' }).click();
  return music;
};

/** A change made before the one that is undone: a lower third deleted, which has an Undo of its own. */
async function changeBefore(win: Page): Promise<void> {
  await openSection(win, 'lower-thirds');
  await win.evaluate(
    (look) =>
      (globalThis as PageGlobals).drashti.lowerThirds.save(null, {
        lines: ['Placeholder before', '', ''],
        look,
        where: 'both',
        animation: 'fade-quick',
      }),
    DEFAULT_LOWER_THIRD_LOOK,
  );
  await win.getByTestId('lower-thirds-panel').getByTestId('lower-third-delete').first().click();
  await expect(win.getByTestId('undo-removal')).toContainText('Deleted “Placeholder');
}

/** Each kind: what deletes one, ready to be pressed. */
const KINDS: Record<string, (win: Page) => Promise<Locator>> = {
  'a message': async (win) =>
    (await openToolPanel(win, 'messages'))
      .getByTestId('message-row')
      .filter({ hasText: 'Placeholder middle' })
      .getByTestId('message-delete'),
  'a sound of a music list': async (win) => (await musicMiddle(win)).getByTestId('music-track-delete').nth(1),
  'a music list': async (win) => (await musicMiddle(win)).getByTestId('music-delete'),
  'a wallpaper': async (win) => {
    await win.locator('[data-arrangement-slot="wallpaper"]').getByTestId('wallpaper-choose').click();
    await win
      .getByTestId('wallpaper-picker')
      .getByTestId('wallpaper-tile')
      .and(win.locator('[aria-pressed="true"]'))
      .click({ button: 'right' });
    return win.getByRole('menuitem', { name: 'Delete…' });
  },
  'a row of a playlist': async (win) => {
    const open = win.getByTestId('open-playlist');
    await open.getByTestId('playlist-item').first().hover();
    return open.getByRole('button', { name: /^Remove “.*” from the playlist$/u }).first();
  },
  'a playlist': async (win) => {
    const panel = win.getByTestId('playlists');
    await panel.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).hover();
    return panel.getByRole('button', { name: `Delete playlist “${PLAYLIST}”` });
  },
  'a presentation in a playlist': async (win) => {
    const sheet = await openLibrary(win);
    await sheet.getByTestId('library-tab-presentations').click();
    await sheet.getByTestId('presentation-row').first().hover();
    return sheet.getByRole('button', { name: /^Delete “/u }).first();
  },
  'a picture used as a wallpaper': async (win) => {
    const sheet = await openLibrary(win);
    await sheet.getByTestId('library-tab-media').click();
    await sheet.getByTestId('media-item').filter({ hasText: 'Placeholder wall' }).hover();
    return sheet.getByRole('button', { name: 'Delete “Placeholder wall.png”' });
  },
  'a sound used in a music list': async (win) => {
    const sheet = await openLibrary(win);
    await sheet.getByTestId('library-tab-media').click();
    await sheet.getByTestId('media-item').filter({ hasText: 'Placeholder tone' }).hover();
    return sheet.getByRole('button', { name: 'Delete “Placeholder tone.wav”' });
  },
  'an item of the Sabha flow': async (win) => {
    const library = win.getByTestId('library-close');
    if (await library.isVisible()) await library.click();
    const panel = await openPanel(win);
    await panel.getByTestId('flow-row').nth(2).click({ button: 'right' });
    return win.getByRole('menuitem', { name: 'Remove', exact: true });
  },
};

test('each kind deleted by a double click comes back whole by a double click on Undo, and the change before it stays made', async () => {
  test.setTimeout(420_000);
  const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
  const { win } = child;
  // The wallpaper chosen, whole but for when it was chosen: put back, it is chosen again.
  const kept = async () => {
    const { chosenWallpaper: wall } = await child.engine();
    return JSON.stringify([await child.lib(), wall && { ...wall, since: 0 }], null, 1);
  };
  const screens = async () => {
    const { live, layers, blackout } = await child.engine();
    return JSON.stringify([live, layers, blackout]);
  };
  const line = win.getByTestId('undo-removal');
  // Every kind is tried, whatever one before it came to.
  const wrong: string[] = [];
  try {
    await threeOfEach(child);
    await child.step({ do: 'put', what: 'long slide', then: 900 });
    for (const [kind, trashOf] of Object.entries(KINDS)) {
      await test
        .step(kind, async () => {
          await changeBefore(win);
          const before = await kept();
          const up = await screens();

          await twice(await trashOf(win));
          const question = win.locator(QUESTION).last();
          await expect
            .poll(async () => (await question.isVisible()) || (await kept()) !== before, {
              message: `${kind}: deleted, or asked first`,
            })
            .toBe(true);
          if (await question.isVisible())
            await twice(question.getByRole('button', { name: /^(Delete|Remove)/u }));
          await expect.poll(kept, { message: `${kind}: deleted` }).not.toBe(before);
          await expect(win.locator(QUESTION)).toHaveCount(0);
          expect(await screens(), 'the second click put nothing up').toBe(up);
          const picker = win.getByTestId('wallpaper-picker-close');
          if (await picker.isVisible()) await picker.click();

          await twice(line.getByRole('button', { name: 'Undo' }));
          await expect(async () => {
            expect(await kept(), 'as it was').toBe(before);
          }).toPass({ timeout: 6_000 });
          // Asked for one change, the Undo takes back no more a moment later.
          await holdStill(
            async () => (await kept()) === before,
            700,
            `${kind}: the change before it stays made`,
          );
        })
        .catch(async (error: unknown) => {
          wrong.push(`${kind}: ${String(error).split('\n').slice(0, 12).join(' ')}`);
          await child.step({ do: 'close all' });
        });
    }
    expect(wrong).toEqual([]);
  } finally {
    await child.close();
  }
});

test('a timer deleted by a double click while a slide and a message show it and a row starts it comes back as itself, in its place', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
  const { app, win, ids } = child;
  const kept = async () => JSON.stringify([await child.lib(), (await child.engine()).timers], null, 1);
  try {
    // One before it (the show's own), one after it.
    const row = await win.evaluate(
      async ({ long, name }) => {
        const d = (globalThis as PageGlobals).drashti;
        const must = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
          if (!r.ok) throw new Error((r as unknown as { message: string }).message);
          return r as Extract<T, { ok: true }>;
        };
        const make = async (which: string) =>
          must(
            await d.timers.create({
              name: `Placeholder ${which}`,
              kind: 'countdown',
              durationMs: 300_000,
              targetTime: null,
              allowsOverrun: false,
            }),
          ).id;
        const timerId = await make('middle');
        await make('last');
        const { doc, stamp } = must(await d.library.slidesForEdit(long));
        const slide = doc.groups[0]?.slides[0];
        const words = slide?.elements.find((e) => e.kind === 'text');
        if (!slide || !words) throw new Error('no slide with words');
        slide.elements.push({
          id: 'placeholder-timer',
          kind: 'timer',
          timerId,
          frame: { x: 0, y: 0, width: doc.width, height: doc.height / 4 },
          style: words.style,
        });
        must(await d.library.saveSlides(long, doc, stamp));
        const playlistId = (await d.playlists.tree()).find((n) => n.name === name)?.id ?? '';
        const itemId = (await d.playlists.items(playlistId)).find((i) => i.kind === 'presentation')?.id ?? '';
        must(await d.playlists.setTimers(itemId, [{ timerId, action: 'start' }]));
        await d.engine.dispatch({ type: 'goLive', presentationId: long, slideIndex: 0 });
        await d.engine.dispatch({
          type: 'showMessage',
          message: {
            id: 'placeholder-timed',
            text: 'Placeholder starts in',
            parts: [
              { kind: 'text', text: 'Placeholder starts in ' },
              { kind: 'timer', timerId },
            ],
          },
        });
        return { playlistId, itemId };
      },
      { long: ids.long, name: PLAYLIST },
    );
    expect((await child.engine()).timers.map((t) => t.name)).toEqual([
      'Sabha starts in',
      'Placeholder middle',
      'Placeholder last',
    ]);
    const hall = child.hall();
    if (!hall) throw new Error('no audience window');
    const onSlide = () =>
      hall.locator('[data-layer="slide"] [data-timer-element]').first().getAttribute('data-time');
    const onMessage = hall.locator('[data-layer="messages"]');
    await expect.poll(onSlide).toBe('5:00');
    await expect(onMessage).toContainText('5:00');

    await changeBefore(win);
    const before = await kept();
    const panel = await openToolPanel(win, 'timers');
    const timer = panel.getByTestId('timer-row').filter({ hasText: 'Placeholder middle' });
    const small = await openEditor(app, timer.getByRole('button', { name: 'Edit' }), 'timers');
    // The window goes with the first press; the second may find it gone.
    await small
      .getByRole('button', { name: 'Delete' })
      .dblclick()
      .catch(() => undefined);
    await editorClosed(app, 'timers');
    await expect(timer).toHaveCount(0);
    await expect.poll(onSlide, { message: 'gone, its slide says so' }).toBe('--:--');
    await expect(onMessage).toContainText('--:--');
    expect(await child.step({ do: 'agree' }), 'LIVE, the hall and the engine say the same').toEqual([]);

    const line = win.getByTestId('undo-removal');
    await expect(line).toContainText('Deleted the timer “Placeholder middle”');
    await twice(line.getByRole('button', { name: 'Undo' }));
    await expect.poll(kept, { message: 'as it was, and the change before it still made' }).toBe(before);
    await expect.poll(onSlide).toBe('5:00');
    await expect(onMessage).toContainText('5:00');
    await win.evaluate(
      (row) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', ...row }),
      row,
    );
    await expect(timer, 'its row starts it').toHaveAttribute('data-running', 'true');
  } finally {
    await child.close();
  }
});

test('the wallpaper’s question answers a hand quicker than it opens, and stays for a press beside it', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
  const { win } = child;
  const wallpapers = async () => Object.keys((await child.lib())['wallpapers'] ?? {}).length;
  const askFor = KINDS['a wallpaper'];
  if (!askFor) throw new Error('no wallpaper to delete');
  try {
    await threeOfEach(child);
    const before = await wallpapers();
    await (await askFor(win)).click();
    const question = win.getByTestId('wallpaper-delete-confirm');
    const yes = question.getByRole('button', { name: 'Delete' });
    await yes.hover();
    const at = await yes.boundingBox();
    if (!at) throw new Error('the question has no Delete');
    // Beside it, on what is dimmed: the question and the picker stay.
    await win.mouse.click(20, 300);
    await holdStill(() => question.isVisible(), 700, 'a press beside the question takes nothing away');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toHaveCount(0);
    await win.getByTestId('wallpaper-picker-close').click();

    const again = await askFor(win);
    await again.hover();
    await win.mouse.down();
    await win.mouse.up();
    await question.waitFor({ state: 'attached' });
    await win.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await expect.poll(wallpapers, { message: 'deleted by the first press on Delete' }).toBe(before - 1);
    await expect(question).toHaveCount(0);
  } finally {
    await child.close();
  }
});

test('slides deleted by a double click in the slide editor come back by its Undo, each in its place', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
  const { app, win } = child;
  try {
    await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.slideEditor.open(id, null),
      child.ids.long,
    );
    const { ed, editor } = await slideEditorWindow(app);
    // Every slide's words, its picture brought near first: one far down the list has none until then (SmallSlide.tsx), and
    // the one an Undo went back to brings those round it near, which had only their number before.
    const outline = () =>
      ed.getByTestId('editor-slide-thumb').evaluateAll(async (all) => {
        const says: string[] = [];
        for (const t of all) {
          t.scrollIntoView({ block: 'nearest' });
          while (t.isConnected && !t.querySelector('[data-a11y-picture]')?.hasChildNodes())
            await new Promise(requestAnimationFrame);
          says.push(
            `${t.getAttribute('data-slide-id') ?? ''} ${t.getAttribute('aria-label') ?? ''} ${t.textContent}`,
          );
        }
        return says;
      });
    const before = await outline();
    await editorGroup(ed, 'Slides');
    await ed.getByTestId('editor-slide-thumb').nth(5).click();
    await twice(editor.getByTestId('slide-delete'));
    await expect.poll(async () => (await outline()).length).toBeLessThan(before.length);
    const went = before.length - (await outline()).length;
    const undo = ed.getByRole('button', { name: 'Undo', exact: true });
    for (let n = 0; n < went; n++) await undo.click();
    await expect.poll(outline).toEqual(before);
  } finally {
    await child.close();
  }
});

import { expect, type Locator, type Page, test } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SWITCH_STYLES } from '../../../src/shared/appearance/switches/switches';
import {
  chooseMenuItem,
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  type PageGlobals,
  relaunchApp,
  slideEditorWindow,
} from '../helpers/helpers';
import { OPERATOR_OWNER, owner } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The switches (alpha.31): one chosen and tried in the Appearance window is every on/off switch in every window, and is
 * there at the next start. It moves once for the mouse, can be turned round half-way, and then nothing of it is drawn
 * again; by key, with Motion on Reduced and while anything is live it is there at once. Its pixels are looked at in
 * every frame the window draws. Real presses; placeholder names only.
 */

const MOVES = {
  ...OWN_APPEARANCE,
  DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  DRASHTI_TEST_MOTION_AT_START: 'lively',
};
const FRAMES = 45;

type Seen = typeof globalThis & { switchPictures?: { seen: string[]; frames: number; turn: boolean } };

/** Look at a drawn switch in every frame from now on: each picture it shows, in order, told apart by what is in it. */
async function look(canvas: Locator, turnRound = false): Promise<void> {
  await canvas.evaluate((node, turnRound) => {
    if (!(node instanceof HTMLCanvasElement)) throw new Error('this switch is not a drawn one');
    const now = () => {
      const data = node.getContext('2d')?.getImageData(0, 0, node.width, node.height).data ?? [];
      let sum = 7;
      for (const value of data) sum = (Math.imul(sum, 31) + value) | 0;
      return String(sum);
    };
    const kept = { seen: [now()], frames: 0, turn: turnRound };
    (globalThis as Seen).switchPictures = kept;
    const each = () => {
      if ((globalThis as Seen).switchPictures !== kept) return;
      kept.frames++;
      const picture = now();
      if (picture !== kept.seen.at(-1)) kept.seen.push(picture);
      // The hand turns it round while it is on its way: at the third picture, however fast this computer draws.
      if (kept.turn && kept.seen.length === 3) {
        kept.turn = false;
        node.closest('button')?.click();
      }
      requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
  }, turnRound);
}
/** Every picture seen, once it has stood still for a good while. */
async function pictures(page: Page): Promise<string[]> {
  return page.evaluate(
    (frames) =>
      new Promise<string[]>((resolve) => {
        const kept = (globalThis as Seen).switchPictures;
        if (!kept) throw new Error('nothing was looked at');
        let [many, since] = [kept.seen.length, 0];
        const each = () => {
          since = kept.seen.length === many ? since + 1 : 0;
          many = kept.seen.length;
          if (since < frames) requestAnimationFrame(each);
          else {
            delete (globalThis as Seen).switchPictures;
            resolve(kept.seen);
          }
        };
        requestAnimationFrame(each);
      }),
    FRAMES,
  );
}
/** The show has not changed for 0.8 s: only then does anything begin to move (engine/show-quiet.ts). */
const quiet = (win: Page) =>
  expect.poll(async () => (await owner(win, OPERATOR_OWNER)).sinceShow ?? 0).toBeGreaterThan(800);

test('the switches: chosen where they are tried, the same in every window, moved once and then still', async () => {
  test.setTimeout(240_000);
  const { app, userData } = await launchApp(MOVES);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-switches-')), 'Placeholder switches.txt');
    writeFileSync(file, '[Verse]\nPlaceholder words\n');
    const [id = ''] = await importAndGetIds(win, [file]);

    await chooseMenuItem(app, 'appearance-window');
    const dialog = win.getByTestId('appearance-dialog');
    const section = dialog.getByTestId('appearance-switches');
    await section.scrollIntoViewIfNeeded();
    const cards = section.getByTestId('appearance-switches-choice');
    await expect(cards).toHaveCount(4);
    await section.getByTestId('appearance-switches-all').click();
    await expect(cards).toHaveCount(1 + SWITCH_STYLES.length);
    await expect(section.getByText('For a children’s sabha')).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    await test.info().attach('all thirteen', { body: await dialog.screenshot(), contentType: 'image/png' });

    // A new install starts with Ink (alpha.32), and keeps it.
    const kept = () => JSON.parse(readFileSync(join(userData, 'drashti-appearance.json'), 'utf8')) as object;
    const asTheColour = section.locator('[data-switches-choice="colour"]');
    await expect(section.locator('[data-switches-choice="ink"]')).toHaveAttribute('aria-checked', 'true');
    await expect(win.locator('html')).toHaveAttribute('data-switches', 'ink');
    expect(kept()).toMatchObject({ switches: 'ink' });
    // As the colour has them (this computer's is of glass), the first card says so. A key held down is one step, and the
    // way back takes the word out of the file.
    await asTheColour.click();
    await expect(asTheColour).toHaveAttribute('aria-checked', 'true');
    await expect.poll(kept).not.toHaveProperty('switches');
    await expect(asTheColour).toContainText('As the colour (Glass)');
    await expect(win.locator('html')).toHaveAttribute('data-switches', 'glass');
    await asTheColour.focus();
    for (let i = 0; i < 6; i++) await win.keyboard.down('ArrowRight');
    await win.keyboard.up('ArrowRight');
    const plain = section.locator('[data-switches-choice="plain"]');
    await expect(plain).toHaveAttribute('aria-checked', 'true');
    await expect(plain).toBeFocused();
    await expect(win.locator('html')).toHaveAttribute('data-switches', 'plain');
    expect(kept()).toMatchObject({ switches: 'plain' });
    await win.keyboard.press('ArrowLeft');
    await expect(asTheColour).toHaveAttribute('aria-checked', 'true');
    await expect(win.locator('html')).toHaveAttribute('data-switches', 'glass');
    expect(kept()).not.toHaveProperty('switches');

    // Pressed, it is chosen and moves; pressed again, it goes off, and stays the one chosen.
    const card = section.locator('[data-switches-choice="tide"]');
    await card.scrollIntoViewIfNeeded();
    const large = card.locator('canvas[data-switch-face="tide"]');
    await expect(large).toBeVisible();
    await quiet(win);
    await card.hover();
    await look(large);
    await card.click();
    await expect(card).toHaveAttribute('aria-checked', 'true');
    const tried = await pictures(win);
    expect(tried.length, 'it moved across').toBeGreaterThan(5);
    await expect(win.locator('html')).toHaveAttribute('data-switches', 'tide');
    await look(large);
    await card.click();
    const back = await pictures(win);
    expect(back.at(-1), 'off again, as it stood before').toBe(tried[0]);
    await expect(card).toHaveAttribute('aria-checked', 'true');

    // The colours' keys are the same: held down, the next one and no further, and one back.
    const colours = dialog.getByTestId('appearance-choices').getByRole('radio');
    await expect(colours.first()).toHaveAttribute('aria-checked', 'true');
    await colours.first().focus();
    for (let i = 0; i < 6; i++) await win.keyboard.down('ArrowRight');
    await win.keyboard.up('ArrowRight');
    await expect(colours.nth(1)).toHaveAttribute('aria-checked', 'true');
    await expect(colours.nth(1)).toBeFocused();
    await win.keyboard.press('ArrowLeft');
    await expect(colours.first()).toHaveAttribute('aria-checked', 'true');
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // An ordinary switch of the window.
    await chooseMenuItem(app, 'keyboard-shortcuts');
    const toggle = win.getByTestId('keys-sheet').getByTestId('keys-single');
    const face = toggle.locator('canvas[data-switch-face="tide"]');
    await expect(face).toBeVisible();
    expect(await face.boundingBox()).toMatchObject({ width: 44, height: 24 });
    const before = await toggle.getAttribute('aria-checked');
    const after = before === 'true' ? 'false' : 'true';
    await toggle.hover();
    await look(face);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', after);
    const [rest = '', ...way] = await pictures(win);
    const there = way.at(-1);
    expect(way.length, 'it moved across').toBeGreaterThan(5);

    // Turned round half-way: it goes back from where it is, never by way of the end it was going to.
    await toggle.hover();
    await look(face, true);
    await toggle.click();
    await expect.poll(() => win.evaluate(() => (globalThis as Seen).switchPictures?.turn)).toBe(false);
    const turned = await pictures(win);
    await expect(toggle).toHaveAttribute('aria-checked', after);
    expect(turned[0]).toBe(there);
    expect(turned.at(-1)).toBe(there);
    expect(turned).not.toContain(rest);

    // By key it is there at once: two pictures, and none between.
    await toggle.focus();
    await look(face);
    await toggle.press('Space');
    await expect(toggle).toHaveAttribute('aria-checked', before ?? '');
    expect(await pictures(win)).toEqual([there, rest]);

    // The same for the mouse with Motion on Reduced, and while something is live.
    const motion = (to: 'off' | 'lively') =>
      win.evaluate((m) => (globalThis as PageGlobals).drashti.appearance.setMotion(m), to);
    await motion('off');
    await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'off');
    await toggle.hover();
    await look(face);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', after);
    expect(await pictures(win)).toEqual([rest, there]);
    await motion('lively');
    await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
    await win.evaluate(
      (pid) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId: pid,
          slideIndex: 0,
        }),
      id,
    );
    await quiet(win);
    await toggle.hover();
    await look(face);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', before ?? '');
    expect(await pictures(win)).toEqual([there, rest]);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
    await win.keyboard.press('Escape');

    // A window of its own: the slide editor's.
    await win.evaluate((pid) => (globalThis as PageGlobals).drashti.slideEditor.open(pid, null), id);
    const { ed, editor } = await slideEditorWindow(app);
    await expect(ed.locator('html')).toHaveAttribute('data-switches', 'tide');
    await expect(editor.locator('[role="switch"] [data-toggle-track]')).toHaveCount(0);
    // Another chosen here is drawn there too, at once.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setSwitches('glass'));
    await expect(ed.locator('html')).toHaveAttribute('data-switches', 'glass');
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setSwitches('lava' as never)),
    ).toMatchObject({ ok: false });
  } finally {
    await app.close();
  }

  const again = await relaunchApp(userData, MOVES);
  try {
    const win = await operatorPage(again.app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-switches', 'glass');
    await chooseMenuItem(again.app, 'keyboard-shortcuts');
    await expect(win.getByTestId('keys-single').locator('[data-switch-face="glass"]')).toBeVisible();
  } finally {
    await again.app.close();
  }
});

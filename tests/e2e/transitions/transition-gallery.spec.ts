import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import {
  editorGroup,
  importAndGetIds,
  letTimePass,
  openSection,
  sizeSlideEditor,
  slideEditorWindow,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The slide changes as a gallery (alpha.31, the owner's 23 Dec "not much has been used": the Big moments were only
 * words at the foot of a list), and the Lower Thirds studio's chosen template, which grows from its card into the big
 * preview. Placeholder words only. The pictures it takes are for the owner's eyes: they are kept with the run.
 */
type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
const choose = (win: Page, look: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), look);

const gallery = (page: Page) => page.getByTestId('transition-gallery');
const tile = (page: Page, kind: string) => gallery(page).locator(`[role="option"][data-kind="${kind}"]`);
const focused = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset['kind']);

/** Which samples' pictures changed in this long. */
async function moving(page: Page, ms = 260): Promise<string[]> {
  const pictures = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-sample]')].map(
        (sample) =>
          [
            sample.dataset['sample'] ?? '',
            sample.querySelector('canvas')?.toDataURL() ?? sample.innerHTML,
          ] as const,
      ),
    );
  const before = new Map(await pictures());
  await letTimePass(page, ms, 'a sample that moves is not the same picture by then');
  return (await pictures()).filter(([kind, now]) => before.get(kind) !== now).map(([kind]) => kind);
}
/**
 * The samples in sight are drawn, one after another as the window is free, and those a little ahead of the scrolling
 * (TransitionGallery.tsx): so none is on its way when what is drawn is counted.
 */
const drawn = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const room = document.querySelector('.tg31-scroll')?.getBoundingClientRect();
        const seen = [...document.querySelectorAll<HTMLElement>('[data-sample]')].filter((sample) => {
          const box = sample.getBoundingClientRect();
          return room !== undefined && box.top < room.bottom + 160 && box.bottom > room.top - 160;
        });
        return seen.length > 0 && seen.every((sample) => sample.childElementCount > 0);
      }),
    )
    .toBe(true);
/** Nothing in the gallery is cut off or goes sideways. */
const fits = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-testid="transition-gallery"]');
    if (!box) return ['no gallery'];
    const faults = [...box.querySelectorAll('*')].filter(
      (part) =>
        // Words for a screen reader alone are drawn in one pixel.
        !part.closest('[data-sample], .sr-only') &&
        part.scrollWidth > part.clientWidth + 1 &&
        part.clientWidth > 0,
    );
    const names = [...box.querySelectorAll('.tg-name > :first-child')].filter((name) => {
      const own = name.getBoundingClientRect();
      const card = name.closest('button')?.getBoundingClientRect();
      return !card || own.bottom > card.bottom || own.right > card.right;
    });
    return [...faults, ...names].map((part) => part.className || part.tagName);
  });

async function openEditor(app: ElectronApplication, win: Page): Promise<{ ed: Page; editor: Locator }> {
  const file = test.info().outputPath('Placeholder changes.txt');
  writeFileSync(file, '[Verse]\nPlaceholder words\n\nPlaceholder second words\n');
  const [id = ''] = await importAndGetIds(win, [file]);
  const opened = await win.evaluate(
    (pid) => (globalThis as PageGlobals).drashti.slideEditor.open(pid, null),
    id,
  );
  expect(opened.ok).toBe(true);
  const shown = await slideEditorWindow(app);
  await sizeSlideEditor(app, shown.ed, { width: 1440, height: 900 });
  await expect(shown.editor.getByTestId('slide-panel')).toBeVisible();
  return shown;
}

test('the slide changes open as a gallery: Water, glass and light first, then the Big moments, and only the one pointed at moves', async () => {
  test.setTimeout(150_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await choose(win, 's76');
    await dispatch(win, { type: 'clearAll' });
    const { ed, editor } = await openEditor(app, win);
    const faults: string[] = [];
    ed.on('pageerror', (error) => faults.push(error.message));
    const list = editor.getByTestId('slide-transition');
    await list.selectOption('dissolve');

    await test.step('the mouse', async () => {
      await list.click();
      await expect(gallery(ed)).toBeVisible();
      await expect(ed.getByRole('listbox', { name: 'Comes on with' })).toBeVisible();
      const groups = gallery(ed).locator('[role="group"] > h3');
      await expect(groups.first()).toHaveText('Water, glass and light');
      await expect(groups.nth(1)).toHaveText('Big moments');
      await expect(gallery(ed).getByRole('option', { selected: true })).toHaveAttribute(
        'data-kind',
        'dissolve',
      );
      expect(await focused(ed)).toBe('dissolve');
      await drawn(ed);
      await letTimePass(ed, 500, 'the dialog has arrived');
      expect(await moving(ed)).toEqual([]);
      const note = ed.getByTestId('transition-gallery-note');
      for (const kind of [
        'liquid',
        'dawn',
        'gold-dust',
        'letter-portal',
        'whirlwind',
        'universes',
        'slide',
      ]) {
        await tile(ed, kind).hover();
        await letTimePass(ed, 420, 'the slide before stands a moment, then the change is on its way');
        expect(await moving(ed)).toEqual([kind]);
      }
      await tile(ed, 'lens').hover();
      await expect(note).toContainText('The whole slide changes, its picture too.');
      // Curved reveal, one of the rest further down.
      const curved = tile(ed, 'curved-reveal');
      await curved.scrollIntoViewIfNeeded();
      await drawn(ed);
      await curved.screenshot({ path: test.info().outputPath('curved-still.png') });
      await curved.hover();
      await letTimePass(ed, 420, 'the change is on its way');
      expect(await moving(ed)).toEqual(['curved-reveal']);
      await expect(note).toContainText('from below behind a curve');
      await curved.screenshot({ path: test.info().outputPath('curved-moving.png') });
      await tile(ed, 'whirlwind').hover();
      await expect(note).toContainText('Not for a slide with a murti or a saint’s photo.');
      // The longest of them, whole: the dialog's narrow measure for paragraphs cut it off.
      expect(await note.evaluate((bar) => bar.scrollHeight - bar.clientHeight)).toBeLessThanOrEqual(1);
      await ed.mouse.move(5, 5);
      await letTimePass(ed, 100, 'the pointer has left');
      expect(await moving(ed)).toEqual([]);
      await tile(ed, 'whirlwind').click();
      await expect(gallery(ed)).toHaveCount(0);
      await expect(list).toHaveValue('whirlwind');
      await expect(list).toBeFocused();
      await expect(editor.getByTestId('slide-transition-bold-note')).toContainText('The boldest change');
    });

    await test.step('the keyboard', async () => {
      await list.press('Enter');
      await expect(gallery(ed)).toBeVisible();
      await expect.poll(() => focused(ed)).toBe('whirlwind');
      // Opened by the keyboard, the chosen one is the one it is on. Opened by the mouse (above) nothing moved.
      await drawn(ed);
      await letTimePass(ed, 420, 'the change is on its way');
      expect(await moving(ed)).toEqual(['whirlwind']);
      for (const [key, kind] of [
        ['ArrowLeft', 'line-drawing'],
        ['ArrowDown', 'light-first'],
        // Six in every row: up again is where down came from.
        ['ArrowUp', 'line-drawing'],
        ['End', 'gl-pixel'],
        ['Home', 'none'],
        ['g', 'gold-dust'],
        ['ArrowRight', 'photo-tunnel'],
      ] as const) {
        await ed.keyboard.press(key);
        expect(await focused(ed), key).toBe(kind);
        if (key !== 'End') continue;
        // Tiles went past under the resting mouse: the keyboard's own still has its turn.
        await drawn(ed);
        await letTimePass(ed, 420, 'the change is on its way');
        expect(await moving(ed)).toEqual([kind]);
      }
      await drawn(ed);
      await letTimePass(ed, 300, 'the slide before stands a moment');
      expect(await moving(ed)).toEqual(['photo-tunnel']);
      await ed.keyboard.press('Escape');
      await expect(gallery(ed)).toHaveCount(0);
      await expect(list).toHaveValue('whirlwind');
      await expect(list).toBeFocused();
      await ed.keyboard.press('ArrowDown');
      await expect(gallery(ed)).toBeVisible();
      await ed.keyboard.press('Home');
      await ed.keyboard.press('ArrowRight');
      await ed.keyboard.press('Enter');
      await expect(gallery(ed)).toHaveCount(0);
      await expect(list).toHaveValue('cut');
    });

    await test.step('every sample is drawn, and names of any script fit', async () => {
      await editorGroup(ed, 'Motion');
      await editor.getByTestId('motion-transition').click();
      for (const kind of ['slide', 'wipe', 'dip-white', 'orbit', 'lines', 'gl-pixel']) {
        await tile(ed, kind).scrollIntoViewIfNeeded();
        await drawn(ed);
      }
      expect(faults).toEqual([]);
      expect(await fits(ed)).toEqual([]);
      await ed.evaluate(() => {
        const names = document.querySelectorAll('.tg-name > :first-child');
        names.forEach((name, i) => {
          name.textContent = i % 2 ? 'ધીમેથી ખૂલતો સુવર્ણ પ્રકાશ' : 'धीरे-धीरे खुलती सुनहरी रोशनी';
        });
      });
      expect(await fits(ed)).toEqual([]);
      await ed.screenshot({ path: test.info().outputPath('gallery-indic.png') });
      await ed.keyboard.press('Escape');
    });

    await test.step('as the owner sees it', async () => {
      for (const look of ['s76', 's79']) {
        await choose(win, look);
        await expect(ed.locator('html')).toHaveAttribute('data-appearance', look);
        for (const [width, height] of [
          [1440, 900],
          [1024, 645],
        ] as const) {
          await sizeSlideEditor(app, ed, { width, height });
          await list.selectOption('gold-dust');
          await list.click();
          await drawn(ed);
          await letTimePass(ed, 400, 'the dialog has arrived');
          expect(await fits(ed)).toEqual([]);
          const name = `gallery-${look}-${String(width)}`;
          await ed.screenshot({ path: test.info().outputPath(`${name}.png`) });
          await tile(ed, 'whirlwind').hover();
          await letTimePass(ed, 900, 'the whirlwind is up');
          await ed.screenshot({ path: test.info().outputPath(`${name}-pointed.png`) });
          await tile(ed, 'wipe').scrollIntoViewIfNeeded();
          await drawn(ed);
          await ed.screenshot({ path: test.info().outputPath(`${name}-more.png`) });
          await ed.keyboard.press('Escape');
          await expect(gallery(ed)).toHaveCount(0);
        }
      }
    });
  } finally {
    await app.close();
  }
});

test('beside a live show a sample plays once and rests; with movement off none moves; Repeat Slides has the gallery too', async () => {
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.getByRole('button', { name: 'New playlist or folder' }).click();
    await win.getByRole('menuitem', { name: 'Repeat Slides' }).click();
    await win.getByRole('textbox', { name: 'Playlist name' }).fill('Placeholder Lobby');
    await win.keyboard.press('Enter');
    const list = win.getByTestId('repeat-transition');
    await expect(list).toBeVisible();
    await dispatch(win, { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } });
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');

    await list.click();
    await expect(tile(win, 'cut')).toHaveCount(1);
    await expect(tile(win, 'none')).toHaveCount(0);
    await drawn(win);
    await letTimePass(win, 500, 'the dialog has arrived');
    expect(await moving(win)).toEqual([]);
    await tile(win, 'gold-dust').hover();
    await letTimePass(win, 420, 'the change is on its way');
    expect(await moving(win)).toEqual(['gold-dust']);
    // Once: the change, the next slide for a while, and its still picture from then on.
    await letTimePass(win, 2600, 'a sample beside a live show plays once');
    expect(await moving(win)).toEqual([]);
    // What is live is as it was: a sample is only a picture here.
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
    await win.screenshot({ path: test.info().outputPath('gallery-repeat.png') });
    await win.keyboard.press('Escape');

    await win.emulateMedia({ reducedMotion: 'reduce' });
    await list.press(' ');
    await expect(gallery(win)).toContainText('Movement is off');
    await drawn(win);
    await tile(win, 'gold-dust').hover();
    await letTimePass(win, 420, 'it would be on its way');
    expect(await moving(win)).toEqual([]);
    await tile(win, 'stack').click();
    await expect(list).toHaveValue('stack');
    await expect(win.getByTestId('repeat-transition-seconds')).toHaveValue('0.7');
  } finally {
    await app.close();
  }
});

test('the studio’s chosen template grows from its card into the big preview, and its heart sparks', async () => {
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await dispatch(win, { type: 'clearAll' });
    await openSection(win, 'lower-thirds');
    await win.getByTestId('lower-third-studio').click();
    const studio = await windowShowing(
      app,
      (page) => page.url().includes('lower-thirds.html'),
      'the Lower Thirds studio',
    );
    await expect(studio.getByTestId('lt-studio')).toBeVisible({ timeout: 30_000 });
    // What moved: the big preview from where, and the sparks.
    await studio.evaluate(() => {
      type Seen = typeof globalThis & { seen31?: string[] };
      const seen: string[] = ((globalThis as Seen).seen31 = []);
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own element below
      const animate = Element.prototype.animate;
      // Held a moment after it begins, to be seen on its way.
      Element.prototype.animate = function (this: Element, frames, options) {
        const made = animate.call(this, frames, options);
        if (this instanceof HTMLElement && this.dataset['testid'] === 'lower-third-preview') {
          seen.push(String((frames as Keyframe[])[0]?.['transform']));
          made.pause();
          made.currentTime = 70;
        }
        return made;
      };
      new MutationObserver((changes) => {
        for (const { addedNodes } of changes)
          for (const node of addedNodes)
            if (node instanceof HTMLElement && node.dataset['showpiece'])
              seen.push(node.dataset['showpiece']);
      }).observe(document.body, { childList: true });
    });
    const seen = () =>
      studio.evaluate(() => {
        const page = globalThis as typeof globalThis & { seen31?: string[] };
        return page.seen31?.splice(0) ?? [];
      });
    const picker = studio.getByRole('dialog', { name: 'Lower third templates' });
    const card = picker.getByTestId('studio-template').nth(1);
    const preview = studio.getByTestId('lower-third-preview');

    await studio.getByTestId('studio-templates').click();
    await letTimePass(studio, 900, 'the window’s own quiet');
    await picker
      .getByRole('button', { name: /^Favourite / })
      .nth(1)
      .click();
    await expect.poll(seen).toEqual(['sparks']);
    await picker
      .getByRole('button', { name: /^Favourite / })
      .nth(1)
      .click();
    expect(await seen()).toEqual([]);

    await card.click();
    await expect(picker).toHaveCount(0);
    await expect.poll(seen).toEqual([expect.stringMatching(/^translate\(.+\) scale\(0\.\d+, 0\.\d+\)$/u)]);
    await letTimePass(studio, 200, 'the gallery has gone');
    await studio.screenshot({ path: test.info().outputPath('studio-growing.png') });
    await preview.evaluate((el) => {
      for (const growing of el.getAnimations()) growing.play();
    });
    // It ends where it stands, and nothing is left on it.
    await expect.poll(() => preview.evaluate((el) => el.getAnimations().length)).toBe(0);
    expect(await preview.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    await studio.screenshot({ path: test.info().outputPath('studio-grown.png') });

    // Not once it had to ask first, not from the keyboard, and not beside a live show: chosen all the same.
    const throwAway = studio.getByRole('button', { name: 'Throw them away' });
    const still = async () => {
      await expect(picker).toHaveCount(0);
      await letTimePass(studio, 200, 'it would have begun');
      expect(await seen()).toEqual([]);
      await expect(studio.getByRole('textbox', { name: /^First line/u })).not.toHaveValue('');
    };
    await studio.getByTestId('studio-templates').click();
    await card.click();
    await throwAway.click();
    await still();
    const blank = async () => {
      await studio.getByRole('button', { name: 'New', exact: true }).click();
      await throwAway.click();
      await expect(studio.getByRole('textbox', { name: /^First line/u })).toHaveValue('');
    };
    await blank();
    await studio.getByTestId('studio-templates').click();
    await card.press('Enter');
    await still();
    await blank();
    await dispatch(win, { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } });
    await letTimePass(studio, 900, 'the window’s own quiet after the show changed');
    await studio.getByTestId('studio-templates').click();
    await card.click();
    await still();
  } finally {
    await app.close();
  }
});

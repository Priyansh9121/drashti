import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeDeckFixture } from '../../../src/main/import/deck/powerpoint/native-deck-fixture';
import type { EditDoc } from '../../../src/shared/decks/slide-edit';
import { ffmpeg, makeDeckFiles, standInDecks, writeDeck } from '../decks/deck-stand-in';
import {
  letTimePass,
  closeLibrary,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  sizeSlideEditor,
  slideEditorWindow,
} from '../helpers/helpers';
import { generatedPdf } from '../pdf/pdf-tools-fixtures';
import { changeOver, engineState, goLive, holdClock, makeSlides } from '../helpers/shows/placeholder-slides';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { openMore } from '../helpers/menu-more';

/*
 * Slide changes is found at once (the owner, 25 Dec 2026: "cant fiind slide changes", with a PDF open): a key beside
 * Edit slides for all the slides, and one in the slide editor's first row for the page shown or for all. The list is
 * the one there always was. Placeholder slides only.
 */
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1440, height: 830 },
] as const;
const PAGES = 6;

const gallery = (page: Page) => page.getByTestId('transition-gallery');
const tile = (page: Page, kind: string) => gallery(page).locator(`[role="option"][data-kind="${kind}"]`);

async function start(): Promise<{ app: ElectronApplication; win: Page; hall: Page }> {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_NO_CONVERTER: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  // Wide enough for the key beside Edit slides, which a small window keeps in the slides' own menu (Middle.tsx).
  await sizeOperatorWindow(app, win, { width: 1440, height: 830 });
  await setUpScreen(win, 'Placeholder hall', 0);
  const hall = await outputPage(app);
  await outputReady(hall);
  await hall.emulateMedia({ reducedMotion: 'no-preference' });
  return { app, win, hall };
}

/** A PDF of made-up pages, as a file dropped into the library is. */
async function programme(win: Page): Promise<string> {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-changes-')), 'Placeholder programme.pdf');
  const pages = Array.from({ length: PAGES }, (_, i) => ({
    width: 960,
    height: 540,
    marker: `Placeholder page ${String(i + 1)}`,
    oldWords: `Page ${String(i + 1)}`,
  }));
  writeFileSync(file, generatedPdf(pages));
  const [id = ''] = await importAndGetIds(win, [file]);
  return id;
}

/** It is open in the main window, its slides as rows. */
async function openHere(win: Page, name: string): Promise<Locator> {
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: new RegExp(`^${name}`, 'u') })
    .click();
  await closeLibrary(win);
  const slides = win.getByRole('region', { name: `Slides of ${name}` });
  await expect(slides.getByTestId('slide-thumb').first()).toBeVisible();
  return slides;
}

const stored = (win: Page, id: string): Promise<EditDoc> =>
  win.evaluate(async (id) => {
    const read = await (globalThis as PageGlobals).drashti.library.slidesForEdit(id, { stored: true });
    if (!read.ok) throw new Error(read.message);
    return read.doc;
  }, id);
const kinds = (doc: EditDoc) =>
  doc.groups.flatMap((g) => g.slides).map((s) => (s.deck ? s.deck.drashti?.transition : s.transition)?.kind);

/** What the hall shows, to the pixel, and since when. */
const shown = async (win: Page, hall: Page) => {
  const { layers, live } = await engineState(win);
  return {
    since: layers.slide?.shownAt,
    place: live,
    from: await hall.locator('[data-layer="slide"]').getAttribute('data-fade-start'),
    picture: (await hall.screenshot()).toString('base64'),
  };
};
const settled = async (win: Page, hall: Page) => {
  await changeOver(win);
  await expect(hall.locator('[data-layer="slide"]')).not.toHaveAttribute('data-fading', 'true');
};
/** Next, as a volunteer presses it, puts up the slide at `index`, which comes by `kind`. */
async function next(win: Page, index: number, kind = 'universes'): Promise<void> {
  await win.getByRole('button', { name: /^Next/u }).first().click();
  await expect.poll(async () => (await engineState(win)).live.slideIndex).toBe(index);
  expect((await engineState(win)).layers.slide?.transition?.kind).toBe(kind);
}
/**
 * The first Next after the choice brings the slide in through the universes in the hall, once its worlds are made, as the
 * hall says itself (big-moment-ahead.ts); before that it is a Fade (a30-big-moments). Followed past its half: what cannot
 * be drawn is given up after a few frames, and a Fade goes on in its place.
 */
async function nextComesThroughTheUniverses(win: Page, hall: Page, index: number): Promise<void> {
  await expect(hall.locator('html')).toHaveAttribute('data-worlds', 'ready');
  await next(win, index);
  await expect(hall.locator('[data-transition-shader="universes"]')).toBeVisible();
  await expect(hall.locator('[data-transition="universes"]')).toHaveAttribute('data-fade', /^0\.[5-9]/u);
}
/** Nothing in the row with this key is cut off, and the key is whole in it. */
async function wholeInItsRow(key: Locator, row: Locator): Promise<void> {
  await expect(key).toBeVisible();
  const faults = await row.evaluate((row) => {
    const room = row.getBoundingClientRect();
    return [...row.querySelectorAll('button')]
      .filter((button) => button.getClientRects().length > 0)
      .filter((button) => {
        const box = button.getBoundingClientRect();
        return (
          box.left < room.left - 0.5 ||
          box.right > Math.min(room.right, innerWidth) + 0.5 ||
          button.scrollWidth > button.clientWidth + 1
        );
      })
      .map((button) => button.textContent);
  });
  expect(faults, 'cut off in its row').toEqual([]);
}

test('a PDF: Slide changes stands beside Edit slides, is for all its pages, and plays from the next Next', async () => {
  test.setTimeout(240_000);
  const { app, win, hall } = await start();
  try {
    const id = await programme(win);
    const slides = await openHere(win, 'Placeholder programme');
    const key = slides.getByRole('button', { name: 'Slide changes', exact: true });
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      await wholeInItsRow(
        slides.getByRole('button', { name: 'Edit slides' }),
        slides.getByTestId('slides-actions'),
      );
      // Beside it, or where there is no room for it in its menu; there by the same words at any size.
      await expect(key).toHaveCount(size.width > 1100 ? 1 : 0);
      await slides.getByTestId('presentation-menu').click();
      await win.getByRole('menuitem', { name: 'Slide changes…' }).click();
      await expect(gallery(win)).toContainText(`For all ${String(PAGES)} pages`);
      await win.keyboard.press('Escape');
      await expect(gallery(win)).toHaveCount(0);
    }

    await slides.getByTestId('slide-thumb').first().click();
    await settled(win, hall);
    const before = await shown(win, hall);
    await key.click();
    await tile(win, 'universes').click();
    await expect(gallery(win)).toHaveCount(0);
    await expect(win.getByTestId('undo-removal')).toContainText(
      `Through the universes for all ${String(PAGES)} pages of “Placeholder programme”`,
    );
    expect((await stored(win, id)).transition?.kind).toBe('universes');
    expect(await shown(win, hall), 'nothing in the hall changes by choosing').toEqual(before);
    await nextComesThroughTheUniverses(win, hall, 1);

    await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
    await expect.poll(async () => (await stored(win, id)).transition).toBeNull();
  } finally {
    await app.close();
  }
});

test('a PowerPoint as it comes in today: the change chosen for all plays on the first Next', async () => {
  test.setTimeout(240_000);
  const { app, win, hall } = await start();
  try {
    const name = 'Placeholder deck today';
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-changes-')), `${name}.pptx`);
    writeFileSync(file, nativeDeckFixture());
    const [id = ''] = await importAndGetIds(win, [file]);
    const slides = await openHere(win, name);
    /** Chosen in the list by the key; then the first slide, all its clicks done, so Next brings the second one. */
    const choose = async (kind: string) => {
      await slides.getByRole('button', { name: 'Slide changes', exact: true }).click();
      await expect(gallery(win)).toContainText('For all 2 slides');
      await tile(win, kind).click();
      await expect.poll(async () => kinds(await stored(win, id))).toEqual([kind, kind]);
      expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
      const clicks = (await engineState(win)).layers.slide?.slide.deck?.motion?.stepsMs.length ?? 0;
      expect(clicks, 'drawn by Drashti itself, by its clicks').toBeGreaterThan(1);
      for (let click = 1; click < clicks; click++) {
        await win.getByRole('button', { name: /^Next/u }).first().click();
        await expect.poll(async () => (await engineState(win)).layers.slide?.step).toBe(click);
      }
      await settled(win, hall);
    };
    await choose('universes');
    await nextComesThroughTheUniverses(win, hall, 1);

    for (const kind of ['barn-doors-v', 'liquid']) {
      await settled(win, hall);
      await choose(kind);
      // The hall's clock is held: a busy computer is no reason for the Fade here, only a slide that cannot be drawn is.
      await holdClock(app, Date.now());
      await next(win, 1, kind);
      const { shownAt = 0, transition } = (await engineState(win)).layers.slide ?? {};
      for (const part of [0.01, 0.6]) {
        await holdClock(app, shownAt + part * (transition?.durationMs ?? 0));
        await expect(hall.locator(`[data-transition-shader="${kind}"]`)).toBeVisible();
      }
      await expect(hall.locator('[data-layer="slide"]')).toHaveAttribute('data-transition', kind);
      await holdClock(app, null);
    }
  } finally {
    await app.close();
  }
});

test('a PowerPoint whose slides are clips: its slides come in Drashti’s way instead of its own, and its own comes back', async () => {
  test.skip(!ffmpeg, 'the stand-in deck needs the bundled FFmpeg');
  test.setTimeout(240_000);
  const { app, win, hall } = await start();
  try {
    const files = await makeDeckFiles(win);
    const [first, second] = standInDecks(files);
    if (!first || !second) throw new Error('no deck');
    const id = await writeDeck(win, 'Placeholder deck', [
      { ...first, steps: first.steps.slice(0, 1) },
      second,
    ]);
    const slides = await openHere(win, 'Placeholder deck');
    await slides.getByTestId('slide-thumb').first().click();
    await settled(win, hall);
    const key = slides.getByRole('button', { name: 'Slide changes', exact: true });
    await key.click();
    await expect(gallery(win)).toContainText('For all 2 slides');
    const own = gallery(win).getByRole('option', { name: 'The PowerPoint’s own' });
    await expect(own).toHaveAttribute('aria-selected', 'true');
    await tile(win, 'universes').click();
    await expect.poll(async () => kinds(await stored(win, id))).toEqual(['universes', 'universes']);
    // The hall's clock is held in the change: a Fade in its place takes half a second, over before a busy computer looks.
    await holdClock(app, Date.now());
    await next(win, 1);
    await holdClock(app, ((await engineState(win)).layers.slide?.shownAt ?? 0) + 200);
    // Brought in by an older Drashti, or played as PowerPoint's video on Windows: a clip is seen moving, so no picture of
    // the slide is right, and the hall fades (operator-guide.md, "Transitions").
    const layer = hall.locator('[data-layer="slide"]');
    await expect(layer).toHaveAttribute('data-transition-requested', 'universes');
    await expect(layer).toHaveAttribute('data-transition', 'dissolve');
    await holdClock(app, null);

    await key.click();
    await expect(tile(win, 'universes')).toHaveAttribute('aria-selected', 'true');
    await own.click();
    await expect.poll(async () => kinds(await stored(win, id))).toEqual([undefined, undefined]);

    await test.step('and one of its slides in the editor, by the key there and by the box in Motion', async () => {
      await slides.getByRole('button', { name: 'Edit slides' }).click();
      const { ed, editor } = await slideEditorWindow(app, { simple: true });
      await editor.getByTestId('slide-changes').click();
      await expect(gallery(ed)).toContainText('For this slide');
      await tile(ed, 'dissolve').click();
      await editor.getByTestId('editor-more').click();
      await editor.getByRole('tab', { name: 'Motion' }).click();
      const box = editor.getByTestId('motion-transition');
      await expect(editor.getByRole('group', { name: 'Slide change', exact: true })).toBeVisible();
      await expect(box).toBeEnabled();
      await expect(box).toHaveValue('dissolve');
      // The mouse rests on it before the press: its own long list never opens over the gallery (alpha.33).
      await box.hover();
      await letTimePass(ed, 1000, 'the list in the window’s own look is read');
      await box.click();
      await expect(gallery(ed)).toBeVisible();
      await expect(ed.getByTestId('choices-list')).toHaveCount(0);
      await ed.keyboard.press('Escape');
      await expect(gallery(ed)).toHaveCount(0);
      await box.selectOption({ label: 'The PowerPoint’s own' });
      await expect(box).toHaveValue('none');
      await expect(editor.getByTestId('save-slides')).toBeEnabled();
    });
  } finally {
    await app.close();
  }
});

test('an ordinary presentation, by the keyboard alone: a slide with its own keeps it until the tick says too', async () => {
  test.setTimeout(240_000);
  const { app, win, hall } = await start();
  try {
    const words = ['one', 'two', 'three'].map((n) => ({
      words: `Placeholder ${n}`,
      wordsColor: '#faf0d4',
      background: '#101b2e',
    }));
    const id = await makeSlides(win, 'Placeholder welcome', words, { kind: 'cut', durationMs: 0 });
    await win.evaluate(async (id) => {
      const { library } = (globalThis as PageGlobals).drashti;
      const read = await library.slidesForEdit(id);
      if (!read.ok) throw new Error(read.message);
      const last = read.doc.groups.flatMap((g) => g.slides).at(-1);
      if (last) last.transition = { kind: 'dissolve', durationMs: 500 };
      const saved = await library.saveSlides(id, read.doc, read.stamp);
      if (!saved.ok) throw new Error(saved.message);
    }, id);
    const slides = await openHere(win, 'Placeholder welcome');
    await slides.getByTestId('slide-thumb').first().click();
    await settled(win, hall);
    const key = slides.getByRole('button', { name: 'Slide changes', exact: true });

    await slides.getByRole('button', { name: 'Edit slides' }).focus();
    await win.keyboard.press('Tab');
    await expect(key).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(gallery(win)).toContainText('For all 3 slides');
    await expect(gallery(win).getByLabel('1 slide has its own; use this for it too')).not.toBeChecked();
    // The first that begins so, and on to the last of the Big moments.
    await win.keyboard.type('Through');
    for (let i = 0; i < 3; i++) await win.keyboard.press('ArrowRight');
    await expect(tile(win, 'universes')).toBeFocused();
    await win.keyboard.press('Enter');
    await expect.poll(async () => (await stored(win, id)).transition?.kind).toBe('universes');
    expect(kinds(await stored(win, id))).toEqual([undefined, undefined, 'dissolve']);
    await expect(key, 'the keyboard is back where it was').toBeFocused();
    await nextComesThroughTheUniverses(win, hall, 1);

    await key.focus();
    await win.keyboard.press('Enter');
    const tick = gallery(win).getByLabel('1 slide has its own; use this for it too');
    await expect(tile(win, 'universes'), 'the one it has').toBeFocused();
    await win.keyboard.press('Tab');
    await expect(tick).toBeFocused();
    await win.keyboard.press('Space');
    await expect(tick).toBeChecked();
    await win.keyboard.press('Shift+Tab');
    await win.keyboard.press('Enter');
    await expect.poll(async () => kinds(await stored(win, id))).toEqual([undefined, undefined, undefined]);
    await settled(win, hall);
    await nextComesThroughTheUniverses(win, hall, 2);
  } finally {
    await app.close();
  }
});

test('the slide editor’s first row has the key for a PDF’s page, and for all of them', async () => {
  test.setTimeout(240_000);
  const { app, win } = await start();
  try {
    const id = await programme(win);
    const slides = await openHere(win, 'Placeholder programme');
    await slides.getByRole('button', { name: 'Edit slides' }).click();
    const { ed, editor } = await slideEditorWindow(app, { simple: true });
    const key = editor.getByRole('button', { name: 'Slide changes…' });
    for (const size of SIZES) {
      await sizeSlideEditor(app, ed, size);
      await wholeInItsRow(key, editor.getByTestId('editor-quick'));
    }
    await key.click();
    await expect(gallery(ed)).toContainText('For this page');
    await tile(ed, 'dissolve').click();
    await expect(editor.getByText('Fade for this page.')).toBeVisible();

    await key.click();
    await expect(tile(ed, 'dissolve')).toHaveAttribute('aria-selected', 'true');
    await gallery(ed)
      .getByLabel(`For all ${String(PAGES)} pages`)
      .check();
    await expect(gallery(ed)).toContainText(`For all ${String(PAGES)} pages. Point at one`);
    await gallery(ed).getByLabel('1 page has its own; use this for it too').check();
    await tile(ed, 'universes').click();
    await editor.getByTestId('save-slides').click();
    await expect.poll(async () => (await stored(win, id)).transition?.kind).toBe('universes');
    expect(kinds(await stored(win, id))).toEqual(Array.from({ length: PAGES }, () => undefined));
  } finally {
    await app.close();
  }
});

test('open in the slide editor with work not saved, the main window’s key sends the person there and writes nothing', async () => {
  test.setTimeout(240_000);
  const { app, win } = await start();
  try {
    const id = await programme(win);
    const slides = await openHere(win, 'Placeholder programme');
    await slides.getByRole('button', { name: 'Edit slides' }).click();
    const { ed, editor } = await slideEditorWindow(app, { simple: true });
    await editor.getByRole('button', { name: 'Slide changes…' }).click();
    await tile(ed, 'dissolve').click();
    await expect(editor.getByTestId('save-slides')).toBeEnabled();
    const before = await stored(win, id);

    await slides.getByRole('button', { name: 'Slide changes', exact: true }).click();
    await expect(
      win.getByText('“Placeholder programme” is open in Edit slides. Press Slide changes… there.'),
    ).toBeVisible();
    await expect(gallery(win)).toHaveCount(0);
    expect(await stored(win, id)).toEqual(before);
    // The work there is still there, and is saved with nothing asked.
    await editor.getByTestId('save-slides').click();
    await expect.poll(async () => kinds(await stored(win, id))[0]).toBe('dissolve');
  } finally {
    await app.close();
  }
});

test('a New Timer Slide from the main window leaves the open editor’s work: Save asks, and Save mine keeps it', async () => {
  test.setTimeout(240_000);
  const { app, win } = await start();
  try {
    const id = await programme(win);
    await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name: 'Placeholder countdown',
        kind: 'countdown',
        durationMs: 60_000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!made.ok) throw new Error(made.message);
    });
    const slides = await openHere(win, 'Placeholder programme');
    await slides.getByRole('button', { name: 'Edit slides' }).click();
    const { ed, editor } = await slideEditorWindow(app, { simple: true });
    await editor.getByRole('button', { name: 'Slide changes…' }).click();
    await tile(ed, 'dissolve').click();
    await expect(editor.getByTestId('save-slides')).toBeEnabled();

    await slides.getByTestId('slide-thumb').first().click({ button: 'right' });
    await openMore(win);
    await win.getByRole('menuitem', { name: 'New Timer Slide…' }).click();
    await win
      .getByTestId('new-timer-slide-timer')
      .selectOption({ label: 'Placeholder countdown (Countdown)' });
    await win.getByTestId('new-timer-slide-add').click();
    await expect.poll(async () => kinds(await stored(win, id)).length).toBe(PAGES + 1);

    await editor.getByTestId('save-slides').click();
    const question = ed.getByTestId('conflict-confirm');
    await expect(question).toContainText('Save over the other change?');
    await question.getByRole('button', { name: 'Save mine' }).click();
    await expect.poll(async () => kinds(await stored(win, id))[0]).toBe('dissolve');
    // Saved, and as after any Save there, its window closes.
    await expect.poll(() => ed.isClosed()).toBe(true);
  } finally {
    await app.close();
  }
});

test('a Next pressed while a change for all the slides is saved is not later than a frame', async () => {
  test.setTimeout(240_000);
  const { app, win } = await start();
  try {
    const id = await programme(win);
    const slides = await openHere(win, 'Placeholder programme');
    await slides.getByTestId('slide-thumb').first().click();
    const waited = await win.evaluate(async (id) => {
      const { library, engine } = (globalThis as PageGlobals).drashti;
      const middle = (all: number[]) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;
      const press = async (type: 'next' | 'previous') => {
        const from = performance.now();
        await engine.dispatch({ type });
        return performance.now() - from;
      };
      const alone: number[] = [];
      const during: number[] = [];
      for (let i = 0; i < 24; i++) {
        const type = i % 4 < 2 ? 'next' : 'previous';
        if (i % 2 === 0) {
          alone.push(await press(type));
          continue;
        }
        const read = await library.slidesForEdit(id, { stored: true });
        if (!read.ok) throw new Error(read.message);
        const transition = { kind: i % 4 === 1 ? ('dissolve' as const) : ('cut' as const), durationMs: 300 };
        const groups = read.doc.groups.map((group) => ({
          ...group,
          slides: group.slides.map((slide) => ({ id: slide.id, same: true as const })),
        }));
        const saving = library.saveSlides(id, { ...read.doc, transition, groups }, read.stamp, false);
        during.push(await press(type));
        const saved = await saving;
        if (!saved.ok) throw new Error(saved.message);
      }
      return { alone: middle(alone), during: middle(during) };
    }, id);
    test.info().annotations.push({ type: 'Next (ms)', description: JSON.stringify(waited) });
    expect(waited.during - waited.alone, JSON.stringify(waited)).toBeLessThan(1000 / 60);
  } finally {
    await app.close();
  }
});

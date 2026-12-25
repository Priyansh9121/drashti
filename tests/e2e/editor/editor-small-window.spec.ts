import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import { smallestContent } from '../helpers/seeing/fit-sweep';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  placedEditorSlide,
  sizeSlideEditor,
  slideEditorWindow,
  type PageGlobals,
} from '../helpers/helpers';
import { generatedPdf, PDF_PAGES } from '../pdf/pdf-tools-fixtures';
import { CI_WINDOW } from '../helpers/seeing/window-size';

/*
 * The slide editor in a small window (a22-ribbonfold; QA23-X95N-1, 1b and 1c, lead 2's A): at its least window with
 * 200% text the top and the ribbon took 241-279 of 260 CSS px and the slide list (176 px) and the Inspector (288 px)
 * more than the window's 442, so the slide was 96 x 54 (24 x 16 for a PDF) and below the window (run 45509623792).
 * In a short window the ribbon folds to its group tabs, a tab dropping its ribbon over the slide; in a narrow one the
 * Inspector folds behind a button, opening over the slide; each can be kept open. Nothing changes at 1024 x 645 or
 * larger at 100%. Placeholder presentations only.
 */

async function openEditor(
  mode: 'pro' | 'simple',
  format: 'native' | 'PDF',
  prepare?: (win: Page) => Promise<void>,
): Promise<{ app: ElectronApplication; ed: Page; editor: Locator }> {
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await prepare?.(win);
    const file = join(userData, `Placeholder small window.${format === 'PDF' ? 'pdf' : 'txt'}`);
    writeFileSync(
      file,
      // Its last page can only stay a picture, which the editor has to say: a sound PDF has no notes.
      format === 'PDF'
        ? generatedPdf([
            ...PDF_PAGES,
            { width: 480, height: 320, marker: 'Placeholder page D', crowded: true },
          ])
        : '[Verse]\nPlaceholder small window words\n',
    );
    const [id] = await importAndGetIds(win, [file]);
    if (!id) throw new Error('Placeholder presentation did not import');
    const opened = await win.evaluate(
      async ({ id, mode }) => {
        const d = (globalThis as PageGlobals).drashti;
        // Simple Mode edits the presentations of its playlist.
        const list = await d.playlists.create('Placeholder small window playlist', null, false);
        if (!list.ok || !list.ids[0]) throw new Error('No placeholder playlist');
        const added = await d.playlists.addItems(list.ids[0], null, [
          { kind: 'presentation', presentationId: id },
        ]);
        if (!added.ok) throw new Error(added.message);
        const changed = await d.app.setMode(mode);
        if (!changed.ok) throw new Error(changed.message);
        return d.slideEditor.open(id, null);
      },
      { id, mode },
    );
    expect(opened.ok).toBe(true);
    const { ed, editor } = await slideEditorWindow(app);
    return { app, ed, editor };
  } catch (error) {
    await app.close();
    throw error;
  }
}

/**
 * The editor's text made `factor` times as large (as the system's text size does), landed: the page laid out at its
 * new size and the editor caught up with it, its slide placed for its area as the area is now (as sizeSlideEditor
 * does for a new window size). The editor hears of the new size by its ResizeObserver, and of what folds by its media
 * queries, both only with the page's next frame, and CI's Mac can draw none for a while after the text size changes:
 * Mac run 45934112148 read the slide 30, 345 and 361 ms after 200% text landed at its 100% place and size (372 × 209
 * at 208, 164, in an area now 274 wide, the room round it still 32 px: the fold not heard of either), so two reads
 * 250 ms apart agreed. No frame was drawn in that time; at 200% the editor places it 258 × 145 at 184, 97.
 * A centered slide can also still use the old 32 px room after its area has resized. Check the current fit before
 * placement: at 200% the folded editor's specified room is 8 px, independently of when React hears the query.
 */
async function zoomEditor(app: ElectronApplication, ed: Page, factor: number): Promise<void> {
  const before = await ed.evaluate(() => innerWidth);
  await app.evaluate(({ webContents }, f) => {
    const page = webContents.getAllWebContents().find((w) => w.getURL().includes('slide-editor.html'));
    if (!page) throw new Error('No editor page');
    page.setZoomFactor(f);
  }, factor);
  await expect.poll(() => ed.evaluate(() => innerWidth)).toBeLessThan(before * 0.75);
  const reads: {
    before?: Awaited<ReturnType<typeof currentEditorFit>>;
    ready?: Awaited<ReturnType<typeof currentEditorFit>>;
  } = {};
  const attach = () =>
    test.info().attach('editor-fit-readiness.json', {
      body: Buffer.from(JSON.stringify(reads)),
      contentType: 'application/json',
    });
  try {
    await expect
      .poll(
        async () => {
          const read = await currentEditorFit(ed);
          reads.before ??= read;
          reads.ready = read;
          return read.ready ? 'ready' : JSON.stringify(read);
        },
        { message: 'the fitted slide uses the current area and media-query padding' },
      )
      .toBe('ready');
  } catch (error) {
    await attach().catch(() => undefined);
    throw error;
  }
  await attach();
  await placedEditorSlide(ed);
  await settled(ed);
}

/** Independently specified fit, read with its unscaled document plane and actual canvas in one page evaluation. */
async function currentEditorFit(ed: Page) {
  return ed.evaluate(() => {
    const area = document.querySelector<HTMLElement>('[data-testid="editor-canvas-area"]');
    const canvas = area?.querySelector<HTMLElement>(':scope > [data-testid="editor-canvas"]');
    const plane = canvas?.querySelector<HTMLElement>(':scope > div');
    if (!area || !canvas || !plane) return { ready: false, why: 'no fitted document plane' };
    const page = { width: parseFloat(plane.style.width), height: parseFloat(plane.style.height) };
    const size = { width: area.clientWidth, height: area.clientHeight };
    const actual = { width: parseFloat(canvas.style.width), height: parseFloat(canvas.style.height) };
    const folded = matchMedia('(max-height: 400px)').matches || matchMedia('(max-width: 640px)').matches;
    const pad = folded ? 8 : 32;
    const valid = [page.width, page.height, size.width, size.height, actual.width, actual.height].every(
      (value) => Number.isFinite(value) && value > 0,
    );
    const fit = valid
      ? Math.max(0.05, Math.min((size.width - 2 * pad) / page.width, (size.height - 2 * pad) / page.height))
      : null;
    const fitted = area.firstElementChild === canvas;
    const ready =
      fitted &&
      fit !== null &&
      canvas.dataset['fit'] === fit.toFixed(4) &&
      canvas.dataset['scale'] === fit.toFixed(4) &&
      Math.abs(actual.width - page.width * fit) < 0.01 &&
      Math.abs(actual.height - page.height * fit) < 0.01;
    return {
      ready,
      fitted,
      folded,
      pad,
      page,
      size,
      actual,
      expectedFit: fit,
      fit: canvas.dataset['fit'],
      scale: canvas.dataset['scale'],
    };
  });
}

/** The slide's box (the editor's canvas) where the editor has placed it for its area as it is now, read in one step. */
async function placedCanvas(ed: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const slide = await placedEditorSlide(ed);
  if (!slide) throw new Error('No slide in the editor');
  return { x: slide.x, y: slide.y, width: slide.width, height: slide.height };
}

const pageSize = (ed: Page) =>
  ed.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    scrollsDown: document.documentElement.scrollHeight > innerHeight + 1,
  }));

for (const mode of ['pro', 'simple'] as const)
  for (const format of ['native', 'PDF'] as const)
    test(`at its least window with 200% text, the ${format} slide in ${mode} mode stays inside the window, at least 100 px each way`, async () => {
      test.setTimeout(120_000);
      const { app, ed, editor } = await openEditor(mode, format);
      try {
        await sizeSlideEditor(app, ed, await smallestContent(app, 'slide-editor.html'));
        await zoomEditor(app, ed, 2);
        const box = await placedCanvas(ed);
        const page = await pageSize(ed);
        const what = `${format}, ${mode}: the slide ${JSON.stringify(box)} in the page ${JSON.stringify(page)}`;
        expect(box.width, what).toBeGreaterThanOrEqual(100);
        expect(box.height, what).toBeGreaterThanOrEqual(100);
        expect(box.x, what).toBeGreaterThanOrEqual(0);
        expect(box.y, what).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, what).toBeLessThanOrEqual(page.width);
        expect(box.y + box.height, what).toBeLessThanOrEqual(page.height);
        expect(page.scrollsDown, what).toBe(false);
        // A slide of the list is seen, not a strip of it, and no button stands on the words under the slide.
        const list = await editor.locator('[data-slides-in-view]').boundingBox();
        expect(list?.height, `${format}, ${mode}: the slide list`).toBeGreaterThanOrEqual(60);
        const settings = await editor
          .getByRole('button', { name: 'Settings of what is chosen', exact: true })
          .boundingBox();
        const words = await editor.getByTestId('editor-line').locator('p:visible').first().boundingBox();
        expect(words?.x, `${format}, ${mode}: the words under the slide`).toBeGreaterThanOrEqual(
          (settings?.x ?? 0) + (settings?.width ?? 0),
        );

        // The ribbon, folded: its group tabs say so, and a tab drops its group's ribbon over the slide.
        const tabs = editor.getByRole('tablist', { name: 'The editor’s groups' }).getByRole('tab');
        const chosen = editor.getByRole('tab', { selected: true });
        await expect(chosen).toHaveAttribute('aria-expanded', 'false');
        const ribbon = editor.getByRole('tabpanel');
        await expect(ribbon).toBeHidden();
        await chosen.focus();
        await ed.keyboard.press('Enter');
        await expect(ribbon).toBeVisible();
        await expect(chosen).toHaveAttribute('aria-expanded', 'true');
        await expect(ribbon.getByRole('button', { name: 'Keep the tools open' })).toBeVisible();
        await expectNoSeriousA11yIssues(ed, `${format} editor, ${mode}: the dropped ribbon`);
        // Escape folds it again, back on its tab; the arrow keys drop the next group's.
        await ed.keyboard.press('Escape');
        await expect(ribbon).toBeHidden();
        await expect(chosen).toBeFocused();
        await ed.keyboard.press('ArrowRight');
        const next = editor.getByRole('tab', { selected: true });
        await expect(next).toBeFocused();
        await expect(next).toHaveAttribute('aria-expanded', 'true');
        await expect(ribbon).toBeVisible();
        expect(await tabs.count()).toBeGreaterThan(1);
        // A click outside it (the window's title, not covered by it) folds it.
        await editor.getByRole('heading', { level: 1 }).click();
        await expect(ribbon).toBeHidden();
        // Show the ribbon keeps it open, in its place, until Fold the ribbon.
        await next.click();
        await ribbon.getByRole('button', { name: 'Keep the tools open' }).click();
        await expect(ribbon).toBeVisible();
        await expect(next).not.toHaveAttribute('aria-expanded', /./u);
        await editor.getByRole('heading', { level: 1 }).click();
        await expect(ribbon).toBeVisible();
        await ed.getByRole('button', { name: 'Fold the tools' }).click();
        await expect(ribbon).toBeHidden();
        // The keyboard goes to what takes the button's place, not to the page (a22-review-ribbonfold R2-S1).
        await expect(editor.getByRole('tab', { selected: true })).toBeFocused();

        // The Inspector, folded behind its button: it opens over the slide and keeps the keyboard.
        const inspector = editor.getByRole('complementary', { name: 'Settings of what is chosen' });
        const opener = editor.getByRole('button', { name: 'Settings of what is chosen', exact: true });
        await expect(inspector).toBeHidden();
        await expect(opener).toHaveAttribute('aria-expanded', 'false');
        await opener.focus();
        await ed.keyboard.press('Enter');
        await expect(inspector).toBeVisible();
        await expect(opener).toHaveAttribute('aria-expanded', 'true');
        await expectNoSeriousA11yIssues(ed, `${format} editor, ${mode}: the Inspector over the slide`);
        await ed.keyboard.press('Escape');
        await expect(inspector).toBeHidden();
        await expect(opener).toBeFocused();
        // Keep it open: in its place beside the slide, until Fold the Inspector.
        await opener.click();
        await editor.getByRole('button', { name: 'Keep it open' }).click();
        await expect(inspector).toBeVisible();
        await expect(opener).toBeHidden();
        await expect(editor.getByRole('button', { name: 'Fold the settings' })).toBeFocused();
        await editor.getByRole('button', { name: 'Fold the settings' }).click();
        await expect(inspector).toBeHidden();
        await expect(opener).toBeVisible();
        await expect(opener).toBeFocused();
      } finally {
        await app.close();
      }
    });

// A PDF's "Source document limits" notes (QA23-X95N-1d, lead 2's A): in a short window they took the room under the
// top (190+ of 260 px at 200%, run 45516285077), so they fold behind a warning-coloured button over the slide's top
// left, opening over the slide; Escape folds them first, as it does the ribbon and the Inspector. Never dropped.
test('at its least window with 200% text, a PDF’s source notes fold behind a button over the slide, opening and closing there', async () => {
  test.setTimeout(120_000);
  const { app, ed, editor } = await openEditor('pro', 'PDF');
  try {
    await sizeSlideEditor(app, ed, await smallestContent(app, 'slide-editor.html'));
    await zoomEditor(app, ed, 2);
    const notes = editor.getByTestId('editor-source-issues');
    const button = editor.getByRole('button', { name: 'About this file', exact: true });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(notes).toBeHidden();
    // Over the slide's area, at its top left, inside the window.
    const area = await editor.getByTestId('editor-canvas-area').boundingBox();
    const place = await button.boundingBox();
    const page = await pageSize(ed);
    if (!area || !place) throw new Error('no slide area or button');
    expect(place.x).toBeGreaterThanOrEqual(area.x);
    expect(place.y).toBeGreaterThanOrEqual(area.y);
    expect(place.x + place.width).toBeLessThanOrEqual(area.x + area.width / 2 + place.width);
    expect(place.y + place.height).toBeLessThanOrEqual(page.height);
    // Enter opens the notes over the slide; Escape folds them first, the keyboard back on the button.
    await button.focus();
    await ed.keyboard.press('Enter');
    await expect(notes).toBeVisible();
    await expect(notes).toContainText('About this file');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expectNoSeriousA11yIssues(ed, 'PDF editor: the source notes over the slide');
    await ed.keyboard.press('Escape');
    await expect(notes).toBeHidden();
    await expect(button).toBeFocused();
    await expect(editor.getByTestId('editor-canvas')).toBeVisible();
    // Their close button, and a press elsewhere in the editor, close them too.
    await button.click();
    await expect(notes).toBeVisible();
    await editor.getByRole('button', { name: 'Close About this file' }).click();
    await expect(notes).toBeHidden();
    await button.click();
    await expect(notes).toBeVisible();
    await editor.getByRole('heading', { level: 1 }).click();
    await expect(notes).toBeHidden();
  } finally {
    await app.close();
  }
});

/** The last control in `box` the keyboard can reach, given the keyboard. */
const focusLast = (box: Locator) =>
  box.evaluate((root) => {
    const reachable = [
      ...root.querySelectorAll<HTMLElement>('button, input, select, textarea, [href], [tabindex]'),
    ].filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled') && el.getClientRects().length > 0);
    const last = reachable.at(-1);
    if (!last) throw new Error('nothing to reach');
    last.focus();
  });

/** The control with the keyboard is not covered: at its middle the window shows it, not something over it. */
async function expectFocusUncovered(ed: Page, what: string): Promise<void> {
  const seen = await ed.evaluate(() => {
    const named = (el: Element | null) =>
      el
        ? `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 40)}"`
        : 'nothing';
    const at = document.activeElement;
    if (!(at instanceof HTMLElement) || at === document.body)
      return { ok: false, why: 'nothing has the keyboard' };
    const r = at.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      ok: hit !== null && (hit === at || at.contains(hit)),
      why: `${named(at)} at ${String(Math.round(x))}, ${String(Math.round(y))} is under ${named(hit)}`,
    };
  });
  expect(seen.ok, `${what}: ${seen.why}`).toBe(true);
}

// The keyboard never stops on a control covered by what is open over the slide (a22-review-ribbonfold M1, WCAG
// 2.4.11): leaving what is open folds it, and what is open never covers its own button.
test('at its least window with 200% text, Tab and Shift+Tab never stop on a control covered by what is open over the slide', async () => {
  test.setTimeout(120_000);
  const { app, ed, editor } = await openEditor('pro', 'PDF');
  try {
    await sizeSlideEditor(app, ed, await smallestContent(app, 'slide-editor.html'));
    await zoomEditor(app, ed, 2);
    // Tab past the dropped ribbon's last control: the slides under it.
    await editor.getByRole('tab', { selected: true }).click();
    const ribbon = editor.getByRole('tabpanel');
    await expect(ribbon).toBeVisible();
    await focusLast(ribbon);
    await ed.keyboard.press('Tab');
    await expectFocusUncovered(ed, 'Tab past the dropped ribbon');
    await expect(ribbon).toBeHidden();
    // Shift+Tab from the Inspector's Keep it open: its own button.
    const opener = editor.getByRole('button', { name: 'Settings of what is chosen', exact: true });
    await opener.click();
    await editor.getByRole('button', { name: 'Keep it open' }).focus();
    await ed.keyboard.press('Shift+Tab');
    await expectFocusUncovered(ed, 'Shift+Tab from Keep it open');
    await ed.keyboard.press('Escape');
    await expect(editor.getByRole('complementary', { name: 'Settings of what is chosen' })).toBeHidden();
    // Tab out of the source notes: the Inspector's button below them.
    await editor.getByRole('button', { name: 'About this file', exact: true }).click();
    const notes = editor.getByTestId('editor-source-issues');
    await expect(notes).toBeVisible();
    await editor.getByRole('button', { name: 'Close About this file' }).focus();
    await ed.keyboard.press('Tab');
    await expectFocusUncovered(ed, 'Tab out of the source notes');
  } finally {
    await app.close();
  }
});

// The dropped ribbon is reached by the keyboard alone (a22-review-ribbonfold R2-M1, WCAG 2.1.1): from the chosen tab,
// Tab goes through the rest of the top into the ribbon, which stays dropped, never covering what has the keyboard.
test('at its least window with 200% text, Tab from the chosen tab reaches the dropped ribbon, which stays dropped', async () => {
  test.setTimeout(120_000);
  const { app, ed, editor } = await openEditor('pro', 'native');
  try {
    await sizeSlideEditor(app, ed, await smallestContent(app, 'slide-editor.html'));
    await zoomEditor(app, ed, 2);
    const ribbon = editor.getByRole('tabpanel');
    await editor.getByRole('tab', { selected: true }).focus();
    await ed.keyboard.press('Enter');
    await expect(ribbon).toBeVisible();
    let inside = false;
    for (let n = 1; n <= 12 && !inside; n += 1) {
      await ed.keyboard.press('Tab');
      await expect(ribbon, `after Tab ${String(n)}`).toBeVisible();
      await expectFocusUncovered(ed, `Tab ${String(n)} from the chosen tab`);
      inside = await ribbon.evaluate((panel) => panel.contains(document.activeElement));
    }
    expect(inside, 'the keyboard reached the dropped ribbon by Tab').toBe(true);
    // Shift+Tab from its first control, Show the ribbon, goes back into the top, the ribbon still dropped.
    await ribbon.getByRole('button', { name: 'Keep the tools open' }).focus();
    await ed.keyboard.press('Shift+Tab');
    await expect(ribbon).toBeVisible();
    expect(await editor.locator('header').evaluate((top) => top.contains(document.activeElement))).toBe(true);
    await expectFocusUncovered(ed, 'Shift+Tab from Show the ribbon');
  } finally {
    await app.close();
  }
});

// A field the Inspector keeps only as it lets go of the keyboard (a timer's Length) keeps what was typed when a press
// elsewhere closes the Inspector over the slide (a22-review-ribbonfold S2), as it does beside the slide.
test('at its least window with 200% text, a timer length typed in the Inspector over the slide is kept at a press elsewhere', async () => {
  test.setTimeout(120_000);
  let timerId = '';
  let operator: Page | null = null;
  const { app, ed, editor } = await openEditor('pro', 'native', async (win) => {
    operator = win;
    timerId = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name: 'Placeholder small countdown',
        kind: 'countdown',
        durationMs: 90_000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
  });
  try {
    await sizeSlideEditor(app, ed, await smallestContent(app, 'slide-editor.html'));
    await zoomEditor(app, ed, 2);
    // A Timer from the dropped Insert ribbon, then the ribbon folded.
    await editor.getByTestId('editor-tab-insert').click();
    await editor.getByTestId('add-timer').click();
    await ed.getByRole('menuitem', { name: 'Placeholder small countdown (Countdown)' }).click();
    await ed.keyboard.press('Escape');
    await expect(editor.getByRole('tabpanel')).toBeHidden();
    // Its Length typed in the Inspector over the slide, then a press elsewhere.
    await editor.getByRole('button', { name: 'Settings of what is chosen', exact: true }).click();
    const length = editor.getByTestId('inspector-timer').getByTestId('field-timer-length');
    await length.fill('0:04');
    await editor.getByRole('heading', { level: 1 }).click();
    await expect(editor.getByRole('complementary', { name: 'Settings of what is chosen' })).toBeHidden();
    const win = operator as Page | null;
    if (!win) throw new Error('no operator window');
    const kept = () =>
      win.evaluate(
        async (id) =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.timers.find((t) => t.id === id)
            ?.durationMs,
        timerId,
      );
    await expect.poll(kept).toBe(4000);
    // And at Escape, which folds the Inspector first (a22-review-ribbonfold round 2's nit).
    await editor.getByRole('button', { name: 'Settings of what is chosen', exact: true }).click();
    await length.fill('0:07');
    await ed.keyboard.press('Escape');
    await expect(editor.getByRole('complementary', { name: 'Settings of what is chosen' })).toBeHidden();
    await expect(
      editor.getByRole('button', { name: 'Settings of what is chosen', exact: true }),
    ).toBeFocused();
    await expect.poll(kept).toBe(7000);
  } finally {
    await app.close();
  }
});

// At 1024 x 645 and 100% a PDF's notes are where they are at every size (alpha.31): behind their button at the slide's
// top left, and over the slide, whole, once asked for. They stood above the slides and took a quarter of their height.
test('at 1024 x 645 and 100% a PDF’s notes are behind one button at the slide’s top left, and whole over it', async () => {
  const { app, ed, editor } = await openEditor('pro', 'PDF');
  try {
    await sizeSlideEditor(app, ed, CI_WINDOW);
    await settled(ed);
    const notes = editor.getByTestId('editor-source-issues');
    const about = editor.getByRole('button', { name: 'About this file', exact: true });
    await expect(notes).toHaveCount(0);
    await expect(about).toHaveAttribute('aria-expanded', 'false');
    const button = await about.boundingBox();
    const area = await editor.getByTestId('editor-canvas-area').boundingBox();
    if (!button || !area) throw new Error('no button or slide');
    expect(button.x - area.x, 'at the slide’s left').toBeLessThan(40);
    expect(button.y - area.y, 'at its top').toBeLessThan(40);
    await about.click();
    await expect(notes).toBeVisible();
    await expect(notes.getByRole('listitem').first()).toBeVisible();
    const box = await notes.boundingBox();
    if (!box) throw new Error('no notes');
    expect(box.x).toBeGreaterThanOrEqual(area.x);
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
    expect(box.y + box.height, 'whole over the slide').toBeLessThanOrEqual(area.y + area.height);
    await editor.getByRole('button', { name: 'Close About this file' }).click();
    await expect(notes).toHaveCount(0);
    await expect(about).toBeFocused();
  } finally {
    await app.close();
  }
});

// At CI's 1024 x 645 and at 100% the editor is as it was: the ribbon and the Inspector in their places, no folding.
test('at 1024 x 645 and 100% nothing folds: the ribbon and the Inspector in their places, as in the guides’ pictures', async () => {
  const { app, ed, editor } = await openEditor('pro', 'native');
  try {
    await sizeSlideEditor(app, ed, CI_WINDOW);
    await settled(ed);
    await expect(editor.getByRole('tabpanel')).toBeVisible();
    await expect(editor.getByRole('complementary', { name: 'Settings of what is chosen' })).toBeVisible();
    await expect(editor.getByRole('tab', { selected: true })).not.toHaveAttribute('aria-expanded', /./u);
    for (const name of [
      'Keep the tools open',
      'Fold the tools',
      'Inspector',
      'Keep it open',
      'Fold the settings',
    ])
      await expect(editor.getByRole('button', { name, exact: true }), name).toHaveCount(0);
  } finally {
    await app.close();
  }
});

import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import {
  importAndGetIds,
  letTimePass,
  openLibrary,
  type PageGlobals,
  sizeSlideEditor,
  slideEditorWindow,
} from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * How a press ends (alpha.31): on a list pulled past its end, on a dialog closed or let go of while it opens. No press
 * may be lost, come late or land on something else. Real presses in the real window; placeholder names only.
 */
type Seen = typeof globalThis & {
  press31?: { down: string; off: number; click?: string };
  left31?: number[];
};
const lively = () => launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
const middle = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('it is not drawn');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const quiet = (win: Page) => letTimePass(win, 900, 'the window’s own quiet after the show changed');
const COVER = "[data-answer-layer31='catch']";

/** Turns of a trackpad, sent together: `by` px down each (nine-rules.spec.ts says why not Playwright's own wheel). */
const trackpad = async (app: ElectronApplication, win: Page, at: { x: number; y: number }, turns: number) => {
  const native = await app.browserWindow(win);
  await native.evaluate(
    (w: BrowserWindow, { x, y, many }) => {
      for (let turn = 0; turn < many; turn++)
        w.webContents.sendInputEvent({
          type: 'mouseWheel',
          x: Math.round(x),
          y: Math.round(y),
          deltaX: 0,
          deltaY: -47,
          wheelTicksX: 0,
          wheelTicksY: (-47 * 3) / 120,
          hasPreciseScrollingDeltas: true,
          canScroll: true,
        });
    },
    { x: at.x, y: at.y, many: turns },
  );
};

test('a row pressed in a list pulled past its end is the row that gets the click, however long it is held', async () => {
  test.setTimeout(120_000);
  const { app, win } = await lively();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      for (let n = 1; n <= 40; n++) await d.playlists.create(`Placeholder list ${String(n)}`, null, false);
      await d.engine.dispatch({ type: 'clearAll' });
    });
    const nodes = win.getByTestId('playlist-node');
    await expect(
      win.getByTestId('playlist-node-name').filter({ hasText: /^Placeholder list 40$/u }),
    ).toHaveCount(1);
    await quiet(win);
    const list = nodes.first().locator('xpath=ancestor::*[contains(@class,"overflow-y-auto")][1]');
    await list.evaluate((node) => {
      node.scrollTo(0, node.scrollHeight);
      const page = globalThis as Seen;
      const row = (event: Event) =>
        event.target instanceof Element
          ? (event.target.closest('[data-testid="playlist-node"]')?.textContent ?? 'no row')
          : 'nothing';
      addEventListener(
        'pointerdown',
        (event) => {
          page.press31 = { down: row(event), off: new DOMMatrix(getComputedStyle(node).transform).f };
        },
        true,
      );
      addEventListener('click', (event) => page.press31 && (page.press31.click = row(event)), true);
    });
    let off = 0;
    for (let go = 0; go < 8 && off > -18; go++) {
      await list.evaluate((node) => node.scrollTo(0, node.scrollHeight));
      await expect.poll(() => list.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
      // 6 px under the edge of a row pulled 24 px up: back in its place, the row before it is there.
      const at = await list.evaluate((node) => {
        const { left, top, bottom, width } = node.getBoundingClientRect();
        const rows = [...node.querySelectorAll('[data-testid="playlist-node"]')]
          .map((row) => row.getBoundingClientRect().top)
          .filter((row) => row > top + 60 && row < bottom - 40);
        return { x: left + width / 2, y: (rows[1] ?? 0) - 24 + 6 };
      });
      await win.mouse.move(at.x, at.y);
      await trackpad(app, win, at, 4);
      await win.mouse.down();
      await letTimePass(win, 420, 'the list would be back in its place by now');
      await win.mouse.up();
      const press = await win.evaluate(() => (globalThis as Seen).press31);
      off = press?.off ?? 0;
      expect(press?.click, `drawn ${String(off)} px off its place as it was pressed`).toBe(press?.down);
      expect(press?.down).toContain('Placeholder list');
    }
    expect(off, 'no press came while it was pulled: this run proves nothing').toBeLessThanOrEqual(-18);
    await expect.poll(() => list.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
  } finally {
    await app.close();
  }
});

test('nothing is left lying where a dialog was closed as it opened, nor by a press whose end nothing heard; one held long counts', async () => {
  test.setTimeout(120_000);
  const { app, win } = await lively();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
    await quiet(win);
    const library = await openLibrary(win);
    await expect.poll(() => library.evaluate((node) => node.getAnimations().length)).toBe(0);
    const open = win.getByTestId('library-tools').getByRole('button', { name: 'New…' });
    const editor = win.getByTestId('words-editor');
    const cancel = editor.getByRole('button', { name: 'Cancel', exact: true });
    const from = await middle(open);
    const covers = () => win.evaluate((of) => document.querySelectorAll(of).length, COVER);
    /** New… pressed, and the dialog on its way: false where this Mac was too slow to be there in time. */
    const opening = async () => {
      await win.mouse.move(from.x, from.y);
      await win.mouse.down();
      await win.mouse.up();
      await expect(editor).toHaveCount(1);
      return (await covers()) > 0;
    };
    /** Does `what` until its press came while the dialog was opening, as it says: six goes. */
    const whileItOpens = async (what: () => Promise<boolean>) => {
      for (let go = 0; go < 6; go++) {
        const caught = (await opening()) && (await what());
        if ((await editor.count()) > 0) await win.keyboard.press('Escape');
        await expect(editor).toHaveCount(0);
        if (caught) return;
      }
      throw new Error('no press came while it was opening: this run proves nothing');
    };

    // Closed by Esc: asked in the very moment the dialog leaves the page.
    await win.evaluate((of) => {
      const page = globalThis as Seen;
      page.left31 = [];
      new MutationObserver((changes) => {
        for (const { removedNodes } of changes)
          for (const node of removedNodes)
            if (node instanceof Element && node.querySelector('[data-testid="words-editor"]'))
              page.left31?.push(document.querySelectorAll(of).length);
      }).observe(document.body, { childList: true });
    }, COVER);
    let seen = 0;
    for (let go = 0; go < 6 && seen === 0; go++) {
      const opens = await opening();
      const still = await covers();
      await win.keyboard.press('Escape');
      await expect(editor).toHaveCount(0);
      if (opens && still > 0) seen += 1;
    }
    expect(seen, 'it was never closed as it opened: this run proves nothing').toBe(1);
    expect.soft(await win.evaluate(() => (globalThis as Seen).left31)).not.toContain(1);

    // Where Cancel stands once the dialog is there.
    await open.click();
    await expect.poll(() => editor.evaluate((node) => node.getAnimations().length)).toBe(0);
    const inDialog = await middle(cancel);
    await cancel.click();
    await expect(editor).toHaveCount(0);

    // Held far past the end of the opening, by a still hand: it counts as it is let go.
    await whileItOpens(async () => {
      await win.mouse.move(inDialog.x, inDialog.y);
      await win.mouse.down();
      const caught = (await covers()) > 0;
      await letTimePass(win, 700, 'the dialog has long been there');
      await expect(editor).toHaveCount(1);
      await win.mouse.up();
      await expect(editor).toHaveCount(0);
      return caught;
    });

    // Let go where nothing heard it: the mouse comes back with no button down.
    await whileItOpens(async () => {
      await win.mouse.move(inDialog.x, inDialog.y);
      await win.mouse.down();
      const caught = (await covers()) > 0;
      const mouse = await win.context().newCDPSession(win);
      await mouse.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: inDialog.x + 2,
        y: inDialog.y - 60,
        button: 'none',
        buttons: 0,
      });
      await expect.poll(covers).toBe(0);
      await win.mouse.up();
      await mouse.detach();
      return caught;
    });
  } finally {
    await app.close();
  }
});

test('a slide change’s sample that came into sight on a busy page is drawn', async () => {
  test.setTimeout(120_000);
  const { app, win } = await lively();
  try {
    const file = test.info().outputPath('Placeholder changes.txt');
    writeFileSync(file, '[Verse]\nPlaceholder words\n');
    const [id = ''] = await importAndGetIds(win, [file]);
    await win.evaluate((pid) => (globalThis as PageGlobals).drashti.slideEditor.open(pid, null), id);
    const { ed, editor } = await slideEditorWindow(app);
    await sizeSlideEditor(app, ed, { width: 1440, height: 900 });
    await expect(editor.getByTestId('slide-panel')).toBeVisible();
    // A busy page tells of two changes in one go: first what was, then what is.
    await ed.evaluate(() => {
      const Real = globalThis.IntersectionObserver;
      globalThis.IntersectionObserver = class extends Real {
        constructor(say: IntersectionObserverCallback, how?: IntersectionObserverInit) {
          super((said, of) => {
            const both = said.flatMap((now) => [
              { target: now.target, isIntersecting: !now.isIntersecting } as IntersectionObserverEntry,
              now,
            ]);
            say(both, of);
          }, how);
        }
      };
    });
    const list = editor.getByTestId('slide-transition');
    await list.selectOption('dissolve');
    await list.click();
    const gallery = ed.getByTestId('transition-gallery');
    await expect(gallery).toBeVisible();
    // The one chosen is scrolled to; and only what is in sight is drawn.
    await expect(gallery.locator('[data-sample="dissolve"] > *').first()).toBeAttached();
    const empty = await gallery
      .locator('[data-sample]')
      .evaluateAll((all) => all.filter((sample) => sample.childElementCount === 0).length);
    expect(empty).toBeGreaterThan(20);
  } finally {
    await app.close();
  }
});

import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * K25 (alpha.29 bug hunt, 17 Dec; bh-opui, the K22 class): a column splitter dragged by the mouse keeps the keyboard,
 * with no ring (ui29 R4), and its arrows were its own: an operator who widened the playlists or the live column
 * mid-sabha and then pressed → for Next moved the column, not the slide, at every press until something else was
 * clicked. And on any focused splitter ⌘↩ (Ctrl+Enter on Windows), Go cued video, put the column's width back instead,
 * the Go swallowed. Now a splitter a drag focused leaves its arrows to the show, and no splitter takes a key with Cmd,
 * Ctrl or Alt; one the keyboard reached (Tab) still resizes with its arrows, and Enter alone still puts its width back
 * (ui/panels/Splitter.tsx's splitterTakes, splitter-targets.test.ts).
 */

/** The slide the top bar says is live ("Live: … · slide 2 of 3"), or 0. */
async function slideOf(win: Page): Promise<number> {
  const words = (await win.getByTestId('live-text').textContent()) ?? '';
  return Number(/slide (\d+) of/u.exec(words)?.[1] ?? 0);
}

/** Two frames: whatever a key did in the page has been drawn. */
const settled = (win: Page) =>
  win.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

/** grow: which way → moves the width (the live column's narrows as its splitter goes right). */
const SPLITTERS = [
  { name: 'Resize the playlists', grow: 1 },
  { name: 'Resize the live column', grow: -1 },
] as const;

/** The operator window, the first presentation's first slide live. */
async function setUp(): Promise<{ app: ElectronApplication; win: Page; first: string }> {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // Wide enough that a 12 px drag and a step move both columns either way: in CI's least windows (1008 on Windows,
  // 1024 on the Mac) the live column opens at its least, 300, and the drag, which narrows it, could not move it.
  await sizeOperatorWindow(app, win, { width: 1280, height: 645 });
  const first = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id ?? '',
  );
  expect(first, 'a presentation to show').not.toBe('');
  return { app, win, first };
}

async function slideOneLive(win: Page, presentationId: string): Promise<void> {
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    presentationId,
  );
  await expect.poll(() => slideOf(win)).toBe(1);
}

/** A 12 px drag of the splitter by the mouse: its width moves, and it keeps the keyboard (no ring). */
async function drag(win: Page, name: string): Promise<{ before: number; dragged: number }> {
  const sep = win.getByRole('separator', { name });
  const width = async () => Number(await sep.getAttribute('aria-valuenow'));
  const box = await sep.boundingBox();
  expect(box, `${name} laid out`).not.toBeNull();
  const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
  const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
  const before = await width();
  await win.mouse.move(x, y);
  await win.mouse.down();
  await win.mouse.move(x + 12, y, { steps: 3 });
  await win.mouse.up();
  await expect.poll(width, { message: `${name}: the drag moves it` }).not.toBe(before);
  await expect(sep).toBeFocused();
  return { before, dragged: await width() };
}

/** The keyboard off the splitter and back onto it (Tab, Shift+Tab): reached by the keyboard. */
async function tabBack(win: Page, name: string): Promise<void> {
  const sep = win.getByRole('separator', { name });
  await win.keyboard.press('Tab');
  await expect(sep).not.toBeFocused();
  await win.keyboard.press('Shift+Tab');
  await expect(sep).toBeFocused();
}

test('a column splitter dragged by the mouse leaves → and ← to the slides; reached by Tab, its arrows resize it (K25)', async () => {
  test.setTimeout(120_000);
  const { app, win, first } = await setUp();
  try {
    for (const { name, grow } of SPLITTERS) {
      await slideOneLive(win, first);
      const sep = win.getByRole('separator', { name });
      const state = async () => ({
        slide: await slideOf(win),
        width: Number(await sep.getAttribute('aria-valuenow')),
      });
      const { before, dragged } = await drag(win, name);

      // → is Next slide and ← Previous: the slide moves, the column stays.
      await win.keyboard.press('ArrowRight');
      await expect
        .poll(state, { message: `${name}: → after the drag` })
        .toEqual({ slide: 2, width: dragged });
      await win.keyboard.press('ArrowLeft');
      await expect
        .poll(state, { message: `${name}: ← after the drag` })
        .toEqual({ slide: 1, width: dragged });
      console.log(
        `BH_OPUI K25 ${name}: dragged ${String(before)} -> ${String(dragged)}; → and ← moved the slide`,
      );

      // Reached by the keyboard: → resizes it by its step, and the slide stays.
      await tabBack(win, name);
      await win.keyboard.press('ArrowRight');
      await settled(win);
      await expect
        .poll(state, { message: `${name}: → reached by Tab` })
        .toEqual({ slide: 1, width: dragged + 16 * grow });
    }
  } finally {
    await app.close();
  }
});

test('⌘↩ (Ctrl+Enter), Go cued video, on a focused column splitter never puts its width back; Enter alone still does (K25)', async () => {
  test.setTimeout(120_000);
  const { app, win, first } = await setUp();
  try {
    for (const { name } of SPLITTERS) {
      await slideOneLive(win, first);
      const sep = win.getByRole('separator', { name });
      const width = async () => Number(await sep.getAttribute('aria-valuenow'));
      const { before, dragged } = await drag(win, name);

      // After the drag (none cued here, so Go does nothing): the width stays.
      await win.keyboard.press('ControlOrMeta+Enter');
      await settled(win);
      expect(await width(), `${name}: ⌘↩ after the drag`).toBe(dragged);
      // Reached by the keyboard: the same.
      await tabBack(win, name);
      await win.keyboard.press('ControlOrMeta+Enter');
      await settled(win);
      expect(await width(), `${name}: ⌘↩ reached by Tab`).toBe(dragged);
      console.log(
        `BH_OPUI K25 ${name}: dragged ${String(before)} -> ${String(dragged)}; ⌘↩ left it there twice`,
      );
      // Enter alone, on the splitter the keyboard reached, still puts its default width back (ui/panels/Splitter.tsx, U02;
      // the layout's default, not always the width it opened at).
      await win.keyboard.press('Enter');
      await expect.poll(width, { message: `${name}: Enter reached by Tab` }).not.toBe(dragged);
    }
  } finally {
    await app.close();
  }
});

/*
 * alpha.33 (hard/random.strict.ts): Cancel pressed twice, in a dialog over LIVE's divider, shut the dialog with the first
 * press; the second was on the divider, which took it for its own double-click and put LIVE's width back: Back and Next
 * moved. Here a button lies over the divider and goes at its first press, as such a dialog does.
 */
test('a double-click begun on what lay over a column splitter leaves its width; one of its own puts it back', async () => {
  test.setTimeout(120_000);
  const { app, win } = await setUp();
  try {
    for (const { name } of SPLITTERS) {
      const sep = win.getByRole('separator', { name });
      const width = async () => Number(await sep.getAttribute('aria-valuenow'));
      const { before, dragged } = await drag(win, name);
      const next = await win.getByTestId('show-next').boundingBox();
      const box = await sep.boundingBox();
      const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
      const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
      await win.evaluate(
        ({ x, y }) => {
          const over = document.createElement('button');
          over.id = 'lies-over';
          over.style.cssText = `position:fixed;z-index:2147483647;width:80px;height:32px;left:${String(x - 40)}px;top:${String(y - 16)}px`;
          over.addEventListener('click', () => {
            over.remove();
          });
          document.body.append(over);
        },
        { x, y },
      );
      await win.mouse.dblclick(x, y);
      await expect(win.locator('#lies-over')).toHaveCount(0);
      await expect(sep, 'the second press was on the splitter').toBeFocused();
      await settled(win);
      expect(await width(), `${name}: its width after a double-click begun over it`).toBe(dragged);
      expect(await win.getByTestId('show-next').boundingBox(), 'Next stands').toEqual(next);
      // Its own double-click still puts the default back.
      await win.keyboard.press('Tab');
      await win.mouse.dblclick(x, y);
      await expect.poll(width, { message: `${name}: its own double-click` }).not.toBe(dragged);
      console.log(
        `SPLITTER_TWICE ${name}: ${String(before)} dragged ${String(dragged)}, back ${String(await width())}`,
      );
    }
  } finally {
    await app.close();
  }
});

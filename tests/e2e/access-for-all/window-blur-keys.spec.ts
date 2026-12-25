import type { CDPSession, ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady, setUpScreen } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { chooseInPanel, ENGLISH, openPanel, writeFlows } from '../sabha-flow/sabha-flow';

/*
 * K26 (alpha.29 bug hunt, 17 Dec; review-2's residual of K22 and K25, ruled in by the lead): an operator switches away
 * mid-sabha (Cmd+Tab to the stream or the chat) and back. The window's blur blurred the row a click marked Now (K22)
 * or the splitter a drag left focused (K25), which cleared its mark, and on the way back the same row or splitter had
 * the keyboard again: F2 opened Edit over the show again, → moved the column again. Now only a move inside the window
 * clears the mark (document.hasFocus() in their onBlur).
 *
 * In the real app: Playwright tells a page it is focused whatever its window is (focus emulation), so here that is off
 * and the operator page follows its real focus, taken by Electron and given back (awayAndBack).
 */

/** The slide the top bar says is live ("Live: … · slide 2 of 3"), or 0. */
async function slideOf(win: Page): Promise<number> {
  const words = (await win.getByTestId('live-text').textContent()) ?? '';
  return Number(/slide (\d+) of/u.exec(words)?.[1] ?? 0);
}

/**
 * The operator switching away and back: the page loses the keyboard (the focused element's blur, with
 * document.hasFocus() false), then has it again, the same element focused. Playwright keeps a page focused whatever
 * its window is (focus emulation), so that is off meanwhile and the page follows its real focus. Electron takes it from
 * the page and gives it back (BrowserWindow.blurWebView(), focusOnWebView(); what a window's blur and focus do to its
 * page): a test run's app is not always the Mac's front app, and a click gives the page the keyboard without the
 * window, so BrowserWindow.blur() or another window's focus() takes nothing from it (bh-opui's probe, 17 Dec). Each
 * step is checked, so a run where the focus never left fails here and not as a false green.
 */
async function awayAndBack(app: ElectronApplication, win: Page, cdp: CDPSession): Promise<void> {
  type Counted = typeof globalThis & { blurredUnfocused?: number };
  const was = await win.evaluate(() => {
    const el = document.activeElement;
    (globalThis as Counted).blurredUnfocused = 0;
    el?.addEventListener(
      'blur',
      () => {
        if (!document.hasFocus()) (globalThis as Counted).blurredUnfocused = 1;
      },
      { once: true },
    );
    return el?.outerHTML.slice(0, 80) ?? 'none';
  });
  const hasFocus = () => win.evaluate(() => document.hasFocus());
  // Playwright's own session turned it on; this session's off would be a no-op until this session has it on too.
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  const away = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('/index.html'));
    w?.blurWebView();
    return w ? 'the page blurred' : 'no operator window';
  });
  console.log(`BH_OPUI K26 away: ${away}`);
  await expect.poll(hasFocus, { message: 'the page lost the focus' }).toBe(false);
  await expect
    .poll(() => win.evaluate(() => (globalThis as Counted).blurredUnfocused), {
      message: 'the focused element was blurred with the page',
    })
    .toBe(1);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((b) => b.webContents.getURL().includes('/index.html'))
      ?.focusOnWebView();
  });
  const back = await expect
    .poll(hasFocus, { timeout: 3_000 })
    .toBe(true)
    .then(
      () => 'has',
      () => 'has not',
    );
  console.log(`BH_OPUI K26 back: the page ${back} the focus`);
  // Emulation on again, as Playwright had it: the page focused, whatever its window is.
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await expect.poll(hasFocus, { message: 'the page has the focus again' }).toBe(true);
  expect(
    await win.evaluate(() => document.activeElement?.outerHTML.slice(0, 80) ?? 'none'),
    'the same element',
  ).toBe(was);
}

/** The operator window (with a screen set up for the Sabha flow, as K22's spec has it), the first slide live. */
async function setUp(
  screen = false,
): Promise<{ app: ElectronApplication; win: Page; cdp: CDPSession; first: string }> {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  if (screen) await setUpScreen(win);
  const cdp = await app.context().newCDPSession(win);
  const first = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id ?? '',
  );
  expect(first, 'a presentation to show').not.toBe('');
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    first,
  );
  await expect.poll(() => slideOf(win)).toBe(1);
  return { app, win, cdp, first };
}

test('a column splitter dragged by the mouse, the window left and come back to: → is still Next slide; Tab away and back, → resizes (K26)', async () => {
  test.setTimeout(120_000);
  const { app, win, cdp } = await setUp();
  try {
    // On GitHub's small displays the playlists have no room to grow: none at all at 1008 px wide (Windows), 16 at 1024.
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    const sep = win.getByRole('separator', { name: 'Resize the playlists' });
    const width = async () => Number(await sep.getAttribute('aria-valuenow'));
    const state = async () => ({ slide: await slideOf(win), width: await width() });
    const box = await sep.boundingBox();
    expect(box, 'the splitter laid out').not.toBeNull();
    const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
    const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
    const before = await width();
    await win.mouse.move(x, y);
    await win.mouse.down();
    await win.mouse.move(x + 12, y, { steps: 3 });
    await win.mouse.up();
    await expect.poll(width, { message: 'the drag moves it' }).not.toBe(before);
    await expect(sep).toBeFocused();
    const dragged = await width();

    await awayAndBack(app, win, cdp);
    await expect(sep).toBeFocused();
    await win.keyboard.press('ArrowRight');
    await expect
      .poll(state, { message: '→ after the window came back' })
      .toEqual({ slide: 2, width: dragged });
    console.log(
      `BH_OPUI K26 splitter: dragged ${String(before)} -> ${String(dragged)}; away and back, → moved the slide`,
    );

    // Tab away inside the window and back: reached by the keyboard, → resizes, the slide stays.
    await win.keyboard.press('Tab');
    await expect(sep).not.toBeFocused();
    await win.keyboard.press('Shift+Tab');
    await expect(sep).toBeFocused();
    await win.keyboard.press('ArrowRight');
    await expect.poll(state, { message: '→ reached by Tab' }).toEqual({ slide: 2, width: dragged + 16 });
  } finally {
    await app.close();
  }
});

test('a Sabha flow row clicked (Now), the window left and come back to: F2 still clears the slide, no Edit dialog; Tab away and back, F2 edits (K26)', async () => {
  test.setTimeout(150_000);
  const { english } = await writeFlows({ english: ENGLISH });
  const { app, win, cdp } = await setUp(true);
  try {
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    const rows = panel.getByTestId('flow-row');
    await expect(rows).toHaveCount(5, { timeout: 30_000 });
    const dialog = win.getByTestId('flow-item-dialog');
    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute('aria-current', 'step');
    await expect(rows.nth(1)).toBeFocused();

    await awayAndBack(app, win, cdp);
    await expect(rows.nth(1)).toBeFocused();
    await win.keyboard.press('F2');
    await expect
      .poll(
        async () => ({
          live: ((await win.getByTestId('live-text').textContent()) ?? '').trim().slice(0, 8),
          editDialog: await dialog.count(),
        }),
        { message: 'F2 after the window came back' },
      )
      .toEqual({ live: 'Cleared:', editDialog: 0 });
    console.log('BH_OPUI K26 flow row: clicked, away and back, F2 cleared the slide, no dialog');

    // Tab away inside the window and back: reached by the keyboard, F2 edits the row.
    await win.keyboard.press('Tab');
    await expect(rows.nth(1)).not.toBeFocused();
    await win.keyboard.press('Shift+Tab');
    await expect(rows.nth(1)).toBeFocused();
    await win.keyboard.press('F2');
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('2');
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  } finally {
    await app.close();
  }
});

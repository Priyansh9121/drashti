import type { CDPSession, ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { selectLiveTool } from '../helpers/seeing/live-tools';

/*
 * K31 (alpha.29 bug hunt, 17 Dec; bh-opui's last pass on FINAL 656b1a0aa3, the K22 and K25 class): alpha.29's tools
 * toolbar took ← and → as well as ↑ and ↓ (tool-rail-layout.ts toolRailKey), so a tool the operator clicked mid-sabha
 * (Lower Thirds, Timers, Audio…) kept them: → moved the keyboard along the tools and the slide stayed, until something
 * else was clicked. In alpha.28 → and ← there were Next and Previous slide. The keys sheet's Esc gives the keyboard
 * back to that tool, so the same after it. Now a tool (or More) a pointer focused leaves ← and → to the show until the
 * keyboard leaves it (as the window loses the focus or a dialog takes it, the mark stays); reached by Tab, the toolbar
 * roves with them as before. ↑, ↓, Home and End are as they were (ToolRail.tsx, toolbarTakes and pointerMarkStays).
 */

/** The slide the top bar says is live ("Live: … · slide 2 of 3"), or 0. */
async function slideOf(win: Page): Promise<number> {
  const words = (await win.getByTestId('live-text').textContent()) ?? '';
  return Number(/slide (\d+) of/u.exec(words)?.[1] ?? 0);
}

/** What has the keyboard: its test id, or its tag. */
const focused = (win: Page) =>
  win.evaluate(
    () => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? '',
  );

async function setUp(): Promise<{ app: ElectronApplication; win: Page; first: string }> {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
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

/** The tool chosen with the mouse, as the operator does (More first where the top bar folds it): the keyboard on it. */
async function clickTool(win: Page, id: 'audio' | 'lower-thirds' | 'timers'): Promise<string> {
  await selectLiveTool(win, id);
  const on = await focused(win);
  expect([`tool-rail-${id}`, 'tool-more'], `${id} clicked: the keyboard on it (or on More)`).toContain(on);
  return on;
}

/**
 * The page's focus taken and given back, as the operator's Cmd+Tab away and back does to it (ui29-window-blur-keys:
 * Playwright's focus emulation off meanwhile; Electron's blurWebView and focusOnWebView).
 */
async function awayAndBack(app: ElectronApplication, win: Page, cdp: CDPSession): Promise<void> {
  const hasFocus = () => win.evaluate(() => document.hasFocus());
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((b) => b.webContents.getURL().includes('/index.html'))
      ?.blurWebView(),
  );
  await expect.poll(hasFocus, { message: 'the page lost the focus' }).toBe(false);
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((b) => b.webContents.getURL().includes('/index.html'))
      ?.focusOnWebView(),
  );
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await expect.poll(hasFocus, { message: 'the page has the focus again' }).toBe(true);
}

test('a tool clicked mid-sabha leaves → and ← to the slides; reached by Tab, the toolbar roves with them (K31)', async () => {
  test.setTimeout(120_000);
  const { app, win, first } = await setUp();
  try {
    for (const id of ['lower-thirds', 'timers'] as const) {
      await slideOneLive(win, first);
      const on = await clickTool(win, id);
      await win.keyboard.press('ArrowRight');
      await expect
        .poll(async () => ({ slide: await slideOf(win), focused: await focused(win) }), {
          message: `${id}: → after the click`,
        })
        .toEqual({ slide: 2, focused: on });
      await win.keyboard.press('ArrowLeft');
      await expect
        .poll(async () => ({ slide: await slideOf(win), focused: await focused(win) }), {
          message: `${id}: ← after the click`,
        })
        .toEqual({ slide: 1, focused: on });
      console.log(`BH_OPUI K31 ${id}: clicked (the keyboard on ${on}); → and ← moved the slide`);

      // Reached by the keyboard (Tab away, Shift+Tab back): → goes along the tools, the slide stays.
      await win.keyboard.press('Tab');
      await win.keyboard.press('Shift+Tab');
      const stop = await focused(win);
      expect(stop, `${id}: Shift+Tab back onto the toolbar`).toMatch(/^tool-(rail-|more$)/u);
      await win.keyboard.press('ArrowRight');
      await expect
        .poll(() => focused(win), { message: `${id}: → reached by Tab goes along the tools` })
        .not.toBe(stop);
      expect(await focused(win)).toMatch(/^tool-(rail-|more$)/u);
      expect(await slideOf(win), `${id}: → reached by Tab leaves the slide`).toBe(1);
    }
  } finally {
    await app.close();
  }
});

test('after the keys sheet’s Esc and after a window switch, a clicked tool still leaves → and ← to the slides (K31)', async () => {
  test.setTimeout(120_000);
  const { app, win, first } = await setUp();
  try {
    const cdp = await app.context().newCDPSession(win);
    await slideOneLive(win, first);
    const on = await clickTool(win, 'audio');

    // The keys sheet over it (the menu's Keyboard Shortcuts), shut with Esc: the keyboard back on the clicked tool.
    await chooseMenuItem(app, 'keyboard-shortcuts');
    await expect(win.getByTestId('keys-sheet')).toBeVisible();
    await win.keyboard.press('Escape');
    await expect(win.getByTestId('keys-sheet')).toHaveCount(0);
    await expect.poll(() => focused(win), { message: 'the keys sheet gives the keyboard back' }).toBe(on);
    await win.keyboard.press('ArrowRight');
    await expect
      .poll(async () => ({ slide: await slideOf(win), focused: await focused(win) }), {
        message: '→ after the keys sheet’s Esc',
      })
      .toEqual({ slide: 2, focused: on });

    // Away (Cmd+Tab to the stream or the chat) and back: the same.
    await awayAndBack(app, win, cdp);
    expect(await focused(win), 'the same tool has the keyboard again').toBe(on);
    await win.keyboard.press('ArrowLeft');
    await expect
      .poll(async () => ({ slide: await slideOf(win), focused: await focused(win) }), {
        message: '← after the window came back',
      })
      .toEqual({ slide: 1, focused: on });
    console.log(
      `BH_OPUI K31 audio: clicked (${on}); after the keys sheet's Esc → and after a switch ← moved the slide`,
    );
  } finally {
    await app.close();
  }
});

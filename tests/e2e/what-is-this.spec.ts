import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { manualChapter } from '../../src/shared/manual';
import { PANEL_HELP } from '../../src/shared/panel-help';
import { expectNoSeriousA11yIssues } from './a11y';
import { NETWORK_ENV, networkOn } from './devices';
import type { PageGlobals } from './helpers';
import {
  chooseMenuItem,
  closeLibrary,
  holdStill,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  slidesOf,
} from './helpers';
import { helpOn, settledRead } from './help';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { CI_WINDOW } from './window-size';
import { openPanel } from './sabha-flow';
import { EXPECTED_LIVE_TOOLS, SIMPLE_ONLY_LIVE_TOOLS, selectLiveTool, visitEachLiveTool } from './live-tools';
import { expectTopBarFold } from './top-bar-fold';

/*
 * "What is this?" on the operator panels (Session 25): the ? on a panel's heading opens its two or
 * three sentences, never over the show controls (since alpha.24, helpcards: in a card over the window, beside its ?'s
 * column in the middle or under its ?, so nothing moves; in the flow under the heading until then); Got it (or Esc)
 * closes them and gives the keyboard back to the ?. Pro Mode only. Open the manual (x37, the owner's "Yes, A" to Q60-25: Read more
 * until then) opens the Drashti Manual at that panel's chapter.
 */

/** Open the placeholder playlist and put the kirtan's second slide live. */
async function showRunning(win: Page) {
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  // Its slides are rows under its name (Session 55).
  await slidesOf(win, KIRTAN).nth(1).click();
  await expect(win.getByTestId('live-text')).toContainText(`${KIRTAN} · slide 2 of 5`);
}

test('What is this? opens a panel’s words by its heading, never over the show controls', async () => {
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await helpOn(win);
  // A playlist open, so the open playlist's ? shows, and the network on (Sessions 31–36).
  await setUpPlaceholderShow(win);
  await networkOn(win);
  await showRunning(win);

  // Every panel and column heading has its ?, one each (each section under LIVE has its own on its heading, folded
  // or not: alpha.22), and the places added in Sessions 31–36.
  // The library's is in its sheet (Session 44).
  await openLibrary(win);
  const globalTopics = [
    'playlists',
    'library',
    'live',
    'wallpapers',
    'sabhaflow',
    'playlist',
    'controls',
    'nextback',
    'stream',
    'phones',
  ] as const;
  // Picture in Picture's topic is its window's since the owner's "only keep on top" (11 Dec 2026): still one of the
  // union, visited there below.
  const expectedTopics = [
    ...globalTopics,
    ...EXPECTED_LIVE_TOOLS.map((tool) => tool.help),
    ...SIMPLE_ONLY_LIVE_TOOLS.map((tool) => tool.help),
  ].sort();
  // Stream's and Phones' ? are in their panels' headers since alpha.27 (ui-top11, the lead's call A), not the window's.
  const inPanels = ['stream', 'phones'] as const;
  const inWindow = globalTopics.filter((id) => !(inPanels as readonly string[]).includes(id));
  expect(
    Object.keys(PANEL_HELP)
      .filter((id) => id !== 'slides')
      .sort(),
    'the complete original Help topic union',
  ).toEqual(expectedTopics);
  const coveredTopics = new Set<string>();
  await visitEachLiveTool(win, async (tool) => {
    await openLibrary(win);
    for (const state of ['library', 'flow'] as const) {
      if (state === 'flow') {
        await closeLibrary(win);
        await openPanel(win);
      }
      const absent = state === 'library' ? 'sabhaflow' : 'library';
      const topics = inWindow.filter((id) => id !== absent);
      const identities = () =>
        win
          .locator('[data-what-is-this]')
          .evaluateAll((asks) => asks.map((ask) => ask.getAttribute('data-testid') ?? '').sort());
      // alpha.29: the Wallpapers' ? is in the picker the Wallpaper row's ▾ opens, at the end of its hint line
      // (781956238, 33ed72189; ui29 CHANGES-29.md Layout §5: "The picker does exactly what alpha.28's Wallpapers panel
      // does"; design-zones/BUILD-SPEC.md §1b; the lead's Wallpaper picker ruling), so the set is read with the picker
      // shut, without it, and again open, where it is the whole set as before (help-targets.spec.ts reads it so since
      // 6ba1f3080).
      expect(
        await identities(),
        `${tool.name}, ${state} open, the Wallpaper picker shut: exact Help identity set`,
      ).toEqual(
        [...topics.filter((id) => id !== 'wallpapers'), tool.help].map((id) => `what-is-this-${id}`).sort(),
      );
      await win.getByTestId('wallpaper-choose').click();
      const picker = win.getByTestId('wallpaper-picker');
      await expect(picker).toBeVisible();
      expect(await identities(), `${tool.name}, ${state} open: exact Help identity set`).toEqual(
        [...topics, tool.help].map((id) => `what-is-this-${id}`).sort(),
      );
      await expect(picker.getByTestId('what-is-this-wallpapers')).toHaveCount(1);
      expect(await win.getByTestId(`what-is-this-${absent}`).count(), `${state}: other space absent`).toBe(0);
      for (const id of topics) {
        await expect(win.getByTestId(`what-is-this-${id}`)).toHaveCount(1);
        coveredTopics.add(id);
      }
      await picker.getByTestId('wallpaper-picker-close').click();
      await expect(picker).toHaveCount(0);
      for (const root of EXPECTED_LIVE_TOOLS)
        await expect(
          win.getByTestId(`what-is-this-${root.help}`),
          `${tool.name}: only its own root Help is present`,
        ).toHaveCount(root.id === tool.id ? 1 : 0);
      coveredTopics.add(tool.help);
      if (state === 'flow') {
        await win.getByTestId('sabha-flow-close').click();
        expect(await win.getByTestId('what-is-this-sabhaflow').count(), 'closed flow has no Help').toBe(0);
      }
    }
  });
  for (const [topic, opener, panel, close] of [
    ['stream', 'open-stream', 'stream-panel', 'Close stream'],
    ['phones', 'open-network', 'network-panel', 'Close phones and tablets'],
  ] as const) {
    await win.getByTestId(opener).click();
    const dialog = win.getByTestId(panel);
    await expect(dialog.getByTestId(`what-is-this-${topic}`), `${topic}: its panel's ?`).toBeVisible();
    await expect(win.getByTestId('app-header').getByTestId(`what-is-this-${topic}`)).toHaveCount(0);
    coveredTopics.add(topic);
    await dialog.getByRole('button', { name: close }).click();
    await expect(dialog).toHaveCount(0);
  }
  // Picture in Picture's ? was on Pro Mode's panel heading. Since the owner's "only keep on top" (11 Dec 2026) Pro Mode
  // has no such panel: its window, from the top bar, is its panel, and its ? is in the window's own header (as Stream's
  // and Phones' are in their panels'), drawn with Help on; none in the main window. It opens the topic's words, Got it
  // on the keyboard, and Got it gives the keyboard back to the ?.
  const opening = app.waitForEvent('window');
  await win.getByTestId('open-pip').click();
  const pip = await opening;
  await pip.waitForURL(/pip\.html/u);
  for (const tool of SIMPLE_ONLY_LIVE_TOOLS) {
    const pipAsk = pip.getByTestId(`what-is-this-${tool.help}`);
    await expect(pipAsk, `${tool.name}: its ? in its window's header`).toHaveCount(1);
    await expect(pipAsk).toBeVisible();
    await expect(pipAsk).toHaveAccessibleName(`What is this? ${PANEL_HELP[tool.help].title}`);
    expect(
      await win.getByTestId(`what-is-this-${tool.help}`).count(),
      `${tool.name}: none in the main window`,
    ).toBe(0);
    await pipAsk.click();
    const pipCard = pip.getByTestId('what-is-this');
    await expect(pipCard).toContainText(PANEL_HELP[tool.help].text);
    await expect(pipCard.getByRole('button', { name: 'Got it' })).toBeFocused();
    await expect(pipAsk).toHaveAttribute('aria-expanded', 'true');
    await pip.keyboard.press('Enter');
    await expect(pipCard).toHaveCount(0);
    await expect(pipAsk).toBeFocused();
    coveredTopics.add(tool.help);
  }
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('/pip.html'))
      ?.close();
  });
  await expect.poll(() => app.windows().filter((page) => page.url().includes('/pip.html')).length).toBe(0);
  expect([...coveredTopics].sort(), 'all13 root topics and every original global topic were visited').toEqual(
    expectedTopics,
  );
  // Restore the original Library-open base for the panel card and accessibility checks that follow.
  await openLibrary(win);
  const messages = await selectLiveTool(win, 'messages');
  await helpOn(messages);

  // (Looks' was the one asked here until Session 55 took Looks out.)
  const ask = messages.getByTestId('what-is-this-messages');
  await expect(ask).toHaveAccessibleName('What is this? Messages');
  await ask.click();
  const card = messages.getByTestId('what-is-this');
  await expect(card).toContainText(PANEL_HELP.messages.text);
  await expect(card.getByRole('button', { name: 'Got it' })).toBeFocused();
  await expect(ask).toHaveAttribute('aria-expanded', 'true');
  await expectNoSeriousA11yIssues(messages, 'a panel’s What is this?');
  // Over the window in the middle, by its heading: the show controls along the bottom are still what is at their middle.
  const covered = await win
    .getByTestId('layer-bar')
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons
        .filter((b) => {
          const r = b.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return at !== null && !b.contains(at);
        })
        .map((b) => b.textContent),
    );
  expect(covered).toEqual([]);
  // Got it closes it, and the keyboard is back on the ?.
  await messages.keyboard.press('Enter');
  await expect(card).toHaveCount(0);
  await expect(ask).toBeFocused();
  // Esc closes it too.
  await messages.keyboard.press('Enter');
  await expect(card).toBeVisible();
  await messages.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(ask).toBeFocused();

  // Simple Mode has none.
  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect(win.locator('[data-testid^="what-is-this"]')).toHaveCount(0);
  await expect(messages.locator('[data-testid^="what-is-this"]')).toHaveCount(0);
  await app.close();
});

test('Open the manual opens the Drashti Manual at the panel’s chapter, at its feature; Esc closes it, and Space moves the show at once (x37, the owner’s “Yes, A”)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await helpOn(win);
  await setUpPlaceholderShow(win);
  await showRunning(win);
  // Next and Back's words, in their place, then Open the manual (Read more until x37).
  await win.getByTestId('what-is-this-nextback').click();
  const card = win.getByTestId('what-is-this');
  await expect(card).toContainText(PANEL_HELP.nextback.text);
  await expect(card.getByRole('button', { name: 'Read more' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Open the manual' }).click();
  const manual = win.getByTestId('manual');
  await expect(manual).toBeVisible();
  // At its chapter, the feature marked and in view.
  await expect(manual.getByRole('heading', { level: 1 })).toHaveText(
    manualChapter(PANEL_HELP.nextback.chapter).title,
  );
  const shown = manual.locator('[data-passage][data-current="true"]');
  await expect(shown).toHaveText(PANEL_HELP.nextback.feature);
  await expect(shown).toBeInViewport();
  // The show waits while the manual is open...
  await win.keyboard.press('Space');
  await expect(win.getByTestId('live-text')).toContainText(`${KIRTAN} · slide 2 of 5`);
  // ...Esc closes it, and Space moves the show straight after.
  await win.keyboard.press('Escape');
  await expect(manual).toBeHidden();
  await win.keyboard.press('Space');
  await expect(win.getByTestId('live-text')).toContainText(`${KIRTAN} · slide 3 of 5`);
  // Got it puts Next and Back's words away (one card open at a time below).
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toHaveCount(0);
  // Another panel's chapter is read in its own Messages window.
  const messages = await selectLiveTool(win, 'messages');
  await helpOn(messages);
  await messages.getByTestId('what-is-this-messages').click();
  const messageCard = messages.getByTestId('what-is-this');
  await expect(messageCard).toHaveCount(1);
  await expect(messageCard).toContainText(PANEL_HELP.messages.text);
  await messageCard.getByRole('button', { name: 'Open the manual' }).click();
  const messageManual = messages.getByTestId('manual');
  await expect(messageManual.getByRole('heading', { level: 1 })).toHaveText(
    manualChapter(PANEL_HELP.messages.chapter).title,
  );
  const messageShown = messageManual.locator('[data-passage][data-current="true"]');
  await expect(messageShown).toHaveText(PANEL_HELP.messages.feature);
  await expect(messageShown).toBeInViewport();
  await messages.keyboard.press('Escape');
  await expect(messageManual).toBeHidden();
  await app.close();
});

/** The controls of a target: what fit.ts counts as one. */
const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="combobox"], [role="spinbutton"]';

/**
 * Where everything a card could move is: the top bar, the three columns, LIVE's picture and its parts, the quick bar,
 * the bottom bar and the status bar as wholes, and every control in the columns and the bottom bar (but the card's own).
 * The top bar's and the status bar's own controls are left out: their words come and go by themselves (a25 item 17).
 */
const layout = (win: Page) =>
  win.evaluate((controls) => {
    const out: string[] = [];
    const card = document.querySelector('[data-testid="what-is-this"]');
    const put = (what: string, el: Element) => {
      const r = el.getBoundingClientRect();
      out.push(
        `${what}: ${r.left.toFixed(1)}, ${r.top.toFixed(1)}, ${r.width.toFixed(1)} × ${r.height.toFixed(1)}`,
      );
    };
    const wholes = [
      'app-header',
      'column-left',
      'column-middle',
      'column-right',
      'live-preview',
      'live-still',
    ];
    for (const id of [...wholes, 'live-rest', 'quick-bar', 'layer-bar']) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (el && el.getClientRects().length > 0) put(id, el);
    }
    // The status bar until alpha.28.1; its news since in cards with the notices, each one a whole that a ? may not cover.
    for (const card of document.querySelectorAll('[data-notice-card]'))
      if (card.getClientRects().length > 0) put('a status card', card);
    for (const zone of document.querySelectorAll('[data-zone]'))
      for (const el of zone.querySelectorAll(controls)) {
        if (card?.contains(el) || el.getClientRects().length === 0) continue;
        const name =
          el.getAttribute('data-testid') ??
          el.getAttribute('aria-label') ??
          el.textContent.trim().slice(0, 30);
        put(name, el);
      }
    return out;
  }, CONTROLS);

/** What is wrong with where the open card is: past the window, or over the top bar, LIVE's column or the bottom bar. */
const cardFaults = (win: Page) =>
  win.evaluate(() => {
    const boxOf = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? null;
    const card = boxOf('[data-testid="what-is-this"]');
    if (!card) return ['no card'];
    const faults: string[] = [];
    const px = (n: number) => `${n.toFixed(1)} px`;
    if (card.left < 0 || card.right > innerWidth)
      faults.push(`past the window's side (${px(card.left)}, ${px(card.right)})`);
    if (card.top < 0 || card.bottom > innerHeight)
      faults.push(`past the window's top or foot (${px(card.top)})`);
    const header = boxOf('[data-testid="app-header"]');
    if (header && card.top < header.bottom - 0.5)
      faults.push(`over the top bar by ${px(header.bottom - card.top)}`);
    const bar = boxOf('[data-testid="layer-bar"]');
    if (bar && card.bottom > bar.top + 0.5)
      faults.push(`over the bottom bar by ${px(card.bottom - bar.top)}`);
    const live = boxOf('[data-testid="column-right"]');
    if (live && card.right > live.left + 0.5 && card.left < live.right - 0.5)
      faults.push(
        `over LIVE's column by ${px(Math.min(card.right, live.right) - Math.max(card.left, live.left))}`,
      );
    return faults;
  });

/** The window's layout once it holds still (two reads 50 ms apart the same): a scroll into view has been laid out. */
async function steadyLayout(win: Page): Promise<string[]> {
  let got: string[] = [];
  let last = '';
  await expect
    .poll(
      async () => {
        got = await layout(win);
        const now = JSON.stringify(got);
        const same = now === last;
        last = now;
        return same;
      },
      { message: 'the window holds still', intervals: [50] },
    )
    .toBe(true);
  return got;
}

for (const tool of EXPECTED_LIVE_TOOLS)
  test(`every ? card with ${tool.name} selected is drawn over the window, not in it: nothing moves as it opens, and it is whole in sight in the middle, clear of the top bar, LIVE’s column and the bottom bar, at 1024 × 645 and 1410 × 900 (helpcards)`, async () => {
    test.setTimeout(240_000);
    const { app } = await launchApp(NETWORK_ENV);
    const win = await operatorPage(app);
    await operatorReady(win);
    await helpOn(win);
    // The open playlist's ? too, the network on, a slide up, the selected section under LIVE open (its ?), and a
    // pin in the quick bar (the bottom bar's card moved it 151-171 px: a25 item 22).
    await setUpPlaceholderShow(win);
    await networkOn(win);
    await showRunning(win);
    await selectLiveTool(win, tool.id);
    const set = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.quickBar.set([
        { kind: 'message', templateId: 'placeholder-message-1', label: 'Placeholder hello' },
      ]),
    );
    expect(set.ok).toBe(true);
    await expect(win.getByTestId('quick-bar').getByRole('button')).toHaveCount(1);
    const card = win.getByTestId('what-is-this');
    for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
      const at = `${String(size.width)} × ${String(size.height)}`;
      await win.setViewportSize(size);
      await settledRead(win, size, () => layout(win), `the window at ${at}`);
      const ids = await win
        .locator('[data-what-is-this]')
        .evaluateAll((asks) =>
          asks.filter((a) => a.getClientRects().length > 0).map((a) => a.getAttribute('data-testid') ?? ''),
        );
      // The Wallpapers' ? (alpha.28: in its panel under the playlists, in sight with the rest) is in the Wallpaper row's
      // picker in alpha.29, at the end of its hint line (781956238; ui29 CHANGES-29.md Layout §5; BUILD-SPEC.md §1b): it
      // is in the set with the picker open, and its card visited there below (help-targets.spec.ts the same, 6ba1f3080).
      const expected = [
        'playlists',
        'playlist',
        'controls',
        'nextback',
        'live',
        tool.help,
        // Stream's and Phones' in their panels since alpha.27 (ui-top11, call A); the status bar's went with the bar
        // (alpha.28.1).
      ]
        .map((id) => `what-is-this-${id}`)
        .sort();
      expect([...ids].sort(), `the exact branch global + ${tool.name} Help identity set at ${at}`).toEqual(
        expected,
      );
      const visited = new Set<string>();
      const visitCard = async (id: string) => {
        const where = `${id} at ${at}`;
        const ask = win.getByTestId(id);
        await ask.scrollIntoViewIfNeeded();
        const before = await steadyLayout(win);
        await ask.click();
        await expect(card).toBeVisible();
        await expect(
          card.getByRole('button', { name: 'Got it' }),
          `${where}: the keyboard on Got it`,
        ).toBeFocused();
        // Over the window, not in it: nothing moves (a25 items 20 and 22), then or after.
        expect(await layout(win), `${where}: nothing moves as its card opens`).toEqual(before);
        await holdStill(
          async () => JSON.stringify(await layout(win)) === JSON.stringify(before),
          300,
          `${where}: nothing moves while its card is open`,
        );
        // Whole in sight (Stage's had its top under the top bar at 1024 × 645: a25 item 26), in the middle.
        expect(await cardFaults(win), `${where}: its card whole in sight, in the middle`).toEqual([]);
        // Its name said once: no description repeating it (a25 item 37).
        await expect(ask, `${where}: no description repeating its name`).toHaveAccessibleDescription('');
        await win.keyboard.press('Escape');
        await expect(card).toHaveCount(0);
        await expect(ask, `${where}: the keyboard back on its ?`).toBeFocused();
        visited.add(id);
      };
      for (const id of ids) await visitCard(id);
      expect(await win.getByTestId('what-is-this-sabhaflow').count(), `${at}: flow closed`).toBe(0);
      const space = await openPanel(win);
      // Settle the new flow base before opening its Help. The original immediate comparison and holdStill after
      // the card opens still detect every layout change caused by that card.
      await settledRead(win, size, () => layout(win), `${at}: the open-flow card's base at rest`);
      const flowIds = await win.locator('[data-what-is-this]').evaluateAll((asks) =>
        asks
          .filter((ask) => ask.getClientRects().length > 0)
          .map((ask) => ask.getAttribute('data-testid') ?? '')
          .sort(),
      );
      expect(flowIds, `${at}: exact open-flow + ${tool.name} Help identity set`).toEqual(
        [...expected, 'what-is-this-sabhaflow'].sort(),
      );
      await visitCard('what-is-this-sabhaflow');
      await space.getByTestId('sabha-flow-close').click();
      await settledRead(win, size, () => layout(win), `${at}: the closed-flow base restored`);
      const closedIds = await win.locator('[data-what-is-this]').evaluateAll((asks) =>
        asks
          .filter((ask) => ask.getClientRects().length > 0)
          .map((ask) => ask.getAttribute('data-testid') ?? '')
          .sort(),
      );
      expect(closedIds, `${at}: exact closed identities restored`).toEqual(expected);
      // The Wallpaper row's picker open: its ? with the rest, its card visited as every other, the picker shut again.
      const picker = win.getByTestId('wallpaper-picker');
      await win.getByTestId('wallpaper-choose').click();
      await expect(picker).toBeVisible();
      await settledRead(win, size, () => layout(win), `${at}: the open picker's card base at rest`);
      const pickerIds = await win.locator('[data-what-is-this]').evaluateAll((asks) =>
        asks
          .filter((ask) => ask.getClientRects().length > 0)
          .map((ask) => ask.getAttribute('data-testid') ?? '')
          .sort(),
      );
      expect(pickerIds, `${at}: exact open-picker + ${tool.name} Help identity set`).toEqual(
        [...expected, 'what-is-this-wallpapers'].sort(),
      );
      await visitCard('what-is-this-wallpapers');
      await picker.getByTestId('wallpaper-picker-close').click();
      await expect(picker).toHaveCount(0);
      expect([...visited].sort(), `${at}: every original global + selected-root Help card visited`).toEqual(
        [...expected, 'what-is-this-sabhaflow', 'what-is-this-wallpapers'].sort(),
      );
    }
    // An inline tool loses its owned Help portal as its root goes; the operator's dialog still returns focus through
    // its normal modal boundary.
    const ownAsk = win.getByTestId(`what-is-this-${tool.help}`);
    const ownCard = win.getByTestId('what-is-this');
    const trigger = win.getByTestId(`tool-rail-${tool.id}`);
    await ownAsk.click();
    await expect(ownCard.getByRole('button', { name: 'Got it' })).toBeFocused();
    // Another tool whose Tools item opens a dialog (Picture in Picture's opens its panel since alpha.27, pipux10).
    const other = tool.id === 'qr-code' ? 'midi' : 'qr-code';
    // The Tools menu's own item (menu.ts: tools-<tool>); a bare tool name names no item, and nothing opens.
    await chooseMenuItem(app, `tools-${other}`);
    await expect(card).toHaveCount(0);
    await expect(ownAsk).toHaveCount(0);
    const dialog = win.getByTestId(other === 'qr-code' ? 'qr-dialog' : 'midi-dialog');
    await expect(dialog).toBeVisible();
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    // The focus back on what stands for the tool in the top bar: its chip, or More where the top bar measures no room
    // for it and folds it (lead-approved, 16 Dec: the measured fold, ./top-bar-fold.ts; ToolRail.tsx "A closed folded
    // tool returns focus to its visible More trigger, never a hidden menu item"). At 1410 × 900 with a show running the
    // fold can now take the last tools, where alpha.29's 1280 px rule never folded any.
    const folded = (await trigger.getAttribute('role')) === 'menuitem';
    if (folded) expect(await expectTopBarFold(win, `${tool.name}, back from ${other}`)).toContain(tool.id);
    await expect(folded ? win.getByTestId('tool-more') : trigger).toBeFocused();
    await selectLiveTool(win, tool.id);
    await expect(ownCard, 'reopening a stable root never resurrects its old card').toHaveCount(0);
    await expect(ownAsk).toHaveAttribute('aria-expanded', 'false');
    // Keep the same card open while the columns apply their new widths after each native resize event.
    await win.getByTestId('what-is-this-live').click();
    await expect(card).toBeVisible();
    for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
      await win.setViewportSize(size);
      await settledRead(win, size, () => layout(win), 'the resized window with its card still open');
      await expect
        .poll(() => cardFaults(win), { message: 'the open card follows the resized columns' })
        .toEqual([]);
      await expect(card.getByRole('button', { name: 'Got it' })).toBeFocused();
    }
    await win.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await app.close();
  });

test('the keyboard and a ? card: in and out of it beside its ?, a click elsewhere closes it, and Help › Show Help off puts the keyboard on the Help switch, never on nothing (helpcards)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await helpOn(win);
  const help = win.getByTestId('help-toggle');
  const ask = win.getByTestId('what-is-this-live');
  const card = win.getByTestId('what-is-this');
  const manual = card.getByRole('button', { name: 'Open the manual' });
  const gotIt = card.getByRole('button', { name: 'Got it' });

  // By the keyboard: the card's buttons come straight after its ? (wherever the card is drawn), both ways.
  await ask.focus();
  await win.keyboard.press('Enter');
  await expect(gotIt).toBeFocused();
  await win.keyboard.press('Shift+Tab');
  await expect(manual).toBeFocused();
  await win.keyboard.press('Shift+Tab');
  await expect(ask).toBeFocused();
  await win.keyboard.press('Tab');
  await expect(manual).toBeFocused();
  await win.keyboard.press('Tab');
  await expect(gotIt).toBeFocused();
  // Out of it: on to what follows the ? in LIVE's column, and back into the card from there.
  await win.keyboard.press('Tab');
  const after = await win.evaluate(() => {
    const at = document.activeElement;
    return {
      body: at === document.body,
      inCard: document.querySelector('[data-testid="what-is-this"]')?.contains(at) ?? false,
      inLive: document.querySelector('[data-testid="column-right"]')?.contains(at) ?? false,
    };
  });
  expect(after, 'Tab from Got it: on to what follows the ?, in LIVE’s column').toEqual({
    body: false,
    inCard: false,
    inLive: true,
  });
  await expect(card, 'the card stays open as the keyboard passes').toBeVisible();
  await win.keyboard.press('Shift+Tab');
  await expect(gotIt).toBeFocused();

  // Help › Show Help off with the keyboard on Got it (a25 item 23): the card and every ? go, and the keyboard is on
  // the Help switch, which says Help is off.
  await chooseMenuItem(app, 'help-switch');
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  await expect(card).toHaveCount(0);
  await expect(help, 'Help off by the menu: the keyboard on the Help switch').toBeFocused();
  // On again, the keyboard on a ? itself, and off by the menu: on the switch too.
  await chooseMenuItem(app, 'help-switch');
  await expect(help).toHaveAttribute('aria-pressed', 'true');
  await ask.focus();
  await chooseMenuItem(app, 'help-switch');
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  await expect(help, 'Help off by the menu from a ?: the keyboard on the Help switch').toBeFocused();
  // The show's keys work from there at once.
  await expect(win.getByTestId('show-next')).toBeVisible();

  // By the pointer: its ? opens and closes it; a click anywhere else in the window closes it too.
  await help.click();
  await expect(help).toHaveAttribute('aria-pressed', 'true');
  await ask.click();
  await expect(card).toBeVisible();
  await ask.click();
  await expect(card).toHaveCount(0);
  await ask.click();
  await expect(card).toBeVisible();
  await card.getByText(PANEL_HELP.live.text).click();
  await expect(card, 'a click on its words keeps it open').toBeVisible();
  await win.locator('#live-preview-title').click();
  await expect(card, 'a click elsewhere in the window closes it').toHaveCount(0);
  await app.close();
});

/** Stable identities for a full circuit; newly portalled card actions have their own names. */
async function cardTabCircuit(win: Page, backward = false) {
  const first = win.getByTestId('app-header').getByRole('button').first();
  await first.focus();
  const start = await first.getAttribute('data-helpcards-tab');
  const stops: { id: string; region: string }[] = [];
  for (let n = 0; n < 400; n++) {
    await win.keyboard.press(backward ? 'Shift+Tab' : 'Tab');
    const at = await win.evaluate(() => {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement) || el === document.body) return null;
      const card = el.closest('[data-testid="what-is-this"]');
      const landmark = el.closest('header, nav, main, aside, footer, section[aria-label]');
      // The middle shows either a playlist or standalone slides. Both are the same region in the required order.
      const zone = el.closest('[data-zone]')?.getAttribute('data-zone');
      const regions: Record<string, string> = { left: 'Playlists', middle: 'Slides', right: 'Live' };
      return {
        id: card ? `card: ${el.textContent.trim()}` : (el.dataset['helpcardsTab'] ?? 'unmarked'),
        region: card
          ? 'card'
          : ((zone ? regions[zone] : undefined) ??
            landmark?.getAttribute('aria-label') ??
            landmark?.tagName.toLowerCase() ??
            'none'),
      };
    });
    if (!at) continue;
    if (at.id === start) return stops;
    stops.push(at);
    // A repeated control means a loop, so report the actual circuit immediately.
    if (stops.slice(0, -1).some((s) => s.id === at.id)) break;
  }
  throw new Error(`Tab circuit did not return to the header: ${JSON.stringify(stops)}`);
}

/** Read-only diagnostics for a changed Tab stop; the complete, exact circuit assertions below remain authoritative. */
async function tabControlSnapshot(win: Page) {
  return win.locator('[data-helpcards-tab]').evaluateAll((els) =>
    Object.fromEntries(
      els.map((el) => {
        const row = el.closest('[data-item-row]');
        const style = getComputedStyle(el);
        return [
          el.getAttribute('data-helpcards-tab') ?? '',
          {
            tag: el.tagName.toLowerCase(),
            testId: el.getAttribute('data-testid'),
            label: (el.getAttribute('aria-label') ?? el.getAttribute('title') ?? el.textContent).slice(
              0,
              160,
            ),
            tabIndex: el.getAttribute('tabindex'),
            disabled: el.hasAttribute('disabled'),
            visibility: style.visibility,
            display: style.display,
            hasRect: el.getClientRects().length > 0,
            hovered: el.matches(':hover'),
            rowKind: row?.getAttribute('data-item-kind') ?? null,
            rowHovered: row?.matches(':hover') ?? false,
            rowChosen:
              row?.querySelector('[data-testid="playlist-item"]')?.getAttribute('aria-pressed') ?? null,
          },
        ];
      }),
    ),
  );
}

async function reportTabDifference(
  win: Page,
  direction: string,
  initial: Awaited<ReturnType<typeof tabControlSnapshot>>,
  expected: { id: string; region: string }[],
  actual: { id: string; region: string }[],
) {
  const missing = expected.filter((stop) => !actual.some((at) => at.id === stop.id));
  const extra = actual.filter((stop) => !expected.some((at) => at.id === stop.id));
  if (missing.length === 0 && extra.length === 0) return;
  const current = await tabControlSnapshot(win);
  const ids = [...new Set([...missing, ...extra].map((stop) => stop.id))];
  console.log(
    `HELPCARDS_TAB_V1 ${JSON.stringify({
      direction,
      missing,
      extra,
      controls: ids.map((id) => ({ id, initial: initial[id], current: current[id] })),
    })}`,
  );
}

test('an open card has exactly one position in a whole Tab circuit, through every region in both directions (helpcards MUST-1)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize(CI_WINDOW);
  await operatorReady(win);
  await helpOn(win);
  await setUpPlaceholderShow(win);
  await showRunning(win);
  await win.locator('button, a[href], input, select, textarea, [tabindex]').evaluateAll((els) => {
    els.forEach((el, n) => el.setAttribute('data-helpcards-tab', String(n)));
  });
  const before = await cardTabCircuit(win);
  const initialControls = await tabControlSnapshot(win);
  // Every region in the window, in order: no Status region since alpha.28.1 (the status bar's, gone: the owner's "also
  // remove this line from bottom"); its controls are in the regions here now, and no other region may stand in for it.
  const expectedRegions = ['header', 'Playlists', 'Slides', 'Live', 'Show controls'];
  expect(
    [...new Set(before.map((s) => s.region.replace(/^Slides of .*/u, 'Slides')))].filter((r) =>
      expectedRegions.includes(r),
    ),
  ).toEqual(expectedRegions);
  expect(before.map((s) => s.region)).not.toContain('Status');
  const ask = win.getByTestId('what-is-this-live');
  const askId = await ask.getAttribute('data-helpcards-tab');
  await ask.focus();
  await win.keyboard.press('Enter');
  const card = win.getByTestId('what-is-this');
  await expect(card.getByRole('button', { name: 'Got it' })).toBeFocused();
  const forward = await cardTabCircuit(win);
  const expected = [...before];
  expected.splice(
    before.findIndex((s) => s.id === askId) + 1,
    0,
    { id: 'card: Open the manual', region: 'card' },
    { id: 'card: Got it', region: 'card' },
  );
  await reportTabDifference(win, 'forward', initialControls, expected, forward);
  expect(forward).toEqual(expected);
  const backward = await cardTabCircuit(win, true);
  await reportTabDifference(win, 'backward', initialControls, expected.toReversed(), backward);
  expect(backward).toEqual(expected.toReversed());
  await expect(card).toBeVisible();
  await app.close();
});

/*
 * alpha.29 (lead-approved, 16 Dec: the legacy fixture is retired, d10581c36 and 847a5be00): what MUST-2 guards, a
 * keyboard opening of an adjacent card closing the older one with backward focus visible, is the Help cards' own
 * (WhatIsThis.tsx), not a fold's, so it is checked in the built Console window, not a fixture. Its pair was MIDI's and
 * OSC's sections, adjacent in alpha.28's column (the legacy fixture kept them so after the one-body rail, 5c9296208,
 * its OSC header between their two ?). The Console's tool slot holds one tool at a time (ToolDock.tsx), so no two tool
 * sections are adjacent there; the adjacent pair in that right column is LIVE's ? (LivePreview.tsx, LIVE's title line)
 * and Back and Next's ? (NextBack.tsx, Up next's line), both in the arranged LIVE (ArrangementLive.tsx; 2d2aa5976).
 * Nothing between them takes the keyboard (Up next's picture and words are not focusable; the live zoom's buttons come
 * only with a zoomable picture, LiveZoom.tsx), so one Tab from the older card's Got it reaches the next ?, as from
 * MIDI's ? it reached OSC's before the fixture (62f9b6848); backward, each stop is visible with its ring as before.
 */
test('keyboard opening an adjacent card closes the older card and keeps backward focus visible (helpcards MUST-2)', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await win.setViewportSize(CI_WINDOW);
    await operatorReady(win);
    await helpOn(win);
    const live = win.getByTestId('what-is-this-live');
    const nextBack = win.getByTestId('what-is-this-nextback');
    for (const ask of [live, nextBack])
      expect(
        await ask.evaluate(
          (el) => el.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null,
        ),
        'the ? in the arranged LIVE’s slot',
      ).toBe('live');
    await live.focus();
    await win.keyboard.press('Enter');
    const card = win.getByTestId('what-is-this');
    await expect(card).toContainText(PANEL_HELP.live.text);
    await expect(card.getByRole('button', { name: 'Got it' })).toBeFocused();
    await win.keyboard.press('Tab');
    await expect(nextBack).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(PANEL_HELP.nextback.text);
    await expect(live).toHaveAttribute('aria-expanded', 'false');
    await expect(card.getByRole('button', { name: 'Got it' })).toBeFocused();
    for (const target of [card.getByRole('button', { name: 'Open the manual' }), nextBack, live]) {
      await win.keyboard.press('Shift+Tab');
      await expect(target).toBeFocused();
      expect(
        await target.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const style = getComputedStyle(el);
          const ring =
            (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) ||
            (style.boxShadow !== '' && style.boxShadow !== 'none');
          return at !== null && el.contains(at) && ring;
        }),
        'the focused action is visible with its ring',
      ).toBe(true);
    }
    await expect(card).toHaveCount(1);
  } finally {
    await app.close();
  }
});

/*
 * alpha.29: the tools are the top bar's toolbar (ToolRail.tsx PlacedToolRail, placement 'topbar'; 2d2aa5976, eb8aa9072),
 * its one Tab stop the selected tool's chip, or More where the top bar folds that tool into it (at 1024 QR code, MIDI
 * and OSC: design-zones/BUILD-SPEC.md §2; the lead's ruling, folded or not); the open tool is in the grid's tool slot
 * under LIVE, its own scroll box a stop before its controls (ToolDock.tsx; d10581c36). So the trigger is no longer the
 * stop just before the open tool's controls, as alpha.28's rail beside LIVE was: the keyboard walks to the toolbar's stop
 * and back with Tab (as focus-keeper.spec.ts reads the toolbar's stop natively since 642aabf61), and the walk from MIDI
 * to OSC is the toolbar's own: Right along the chips or, folded, More's menu opened with Enter on the tool it was on,
 * then Down (388b23aa8; ui29-tool-more.spec.ts); choosing from it gives the keyboard back to More.
 */
test('keyboard rail navigation removes an outgoing Help portal before another tool opens, and the new card keeps backward focus visible', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await win.setViewportSize(CI_WINDOW);
    await operatorReady(win);
    await helpOn(win);
    await selectLiveTool(win, 'midi');
    const midi = win.getByTestId('what-is-this-midi');
    const card = win.getByTestId('what-is-this');
    await midi.focus();
    await win.keyboard.press('Enter');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(PANEL_HELP.midi.text);
    await expect(midi).toHaveAttribute('aria-expanded', 'true');
    await expect(card.getByRole('button', { name: 'Got it' })).toBeFocused();
    // While LIVE stands the tool drawer is a Tab stop of its own (ToolDock, alpha.27's a-drawerfocus); its own tabindex
    // says whether it is one here. Since alpha.28's labelled tools (ui29 P4) it is the one box the tools and the open
    // tool scroll in, so its stop comes before the tools, not between them and the open tool.
    const drawer = win.getByTestId('tool-drawer-scroll');
    const drawerStop = async () => ((await drawer.getAttribute('tabindex')) === '0' ? [drawer] : []);
    for (const target of [
      card.getByRole('button', { name: 'Open the manual' }),
      midi,
      win.getByTestId('group-midi-toggle'),
      ...(await drawerStop()),
    ]) {
      await win.keyboard.press('Shift+Tab');
      await expect(target).toBeFocused();
    }
    const focused = () => win.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');
    /** Tab (or Shift+Tab) from where the keyboard is until it is on `id`: the stops it passed, at most `most`. */
    const walk = async (key: 'Tab' | 'Shift+Tab', id: string, most = 120) => {
      const passed: string[] = [];
      for (let i = 0; i < most && (await focused()) !== id; i++) {
        passed.push(await focused());
        await win.keyboard.press(key);
      }
      expect(await focused(), `${key} reaches ${id}`).toBe(id);
      return passed;
    };
    // The toolbar's one stop: MIDI's chip, or More while the top bar folds MIDI into it (alpha.29, above).
    const midiRail = win.getByTestId('tool-rail-midi');
    const oscRail = win.getByTestId('tool-rail-osc');
    const more = win.getByTestId('tool-more');
    const folded = (await more.count()) === 1 && !(await midiRail.isVisible());
    await walk('Shift+Tab', folded ? 'tool-more' : 'tool-rail-midi');
    if (folded) {
      // More opens on the tool it was on, MIDI; Down goes on to OSC.
      await win.keyboard.press('Enter');
      await expect(win.getByTestId('tool-more-menu')).toBeVisible();
      await expect(midiRail).toBeFocused();
      await win.keyboard.press('ArrowDown');
    } else await win.keyboard.press('ArrowRight');
    await expect(oscRail).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(oscRail).toHaveAttribute('aria-expanded', 'true');
    await expect(midiRail).toHaveAttribute('aria-expanded', 'false');
    await expect(card).toHaveCount(0);
    await expect(midi).toHaveCount(0);
    // Chosen from More, the keyboard is back on More (ToolRail.tsx: a folded tool's trigger is its visible More).
    if (folded) await expect(more).toBeFocused();
    const oscToggle = win.getByTestId('group-osc-toggle');
    const osc = win.getByTestId('what-is-this-osc');
    // Back down to the open OSC: the tool slot's own stop, where it is one, just before its controls.
    const passed = await walk('Tab', 'group-osc-toggle');
    if ((await drawerStop()).length)
      expect(passed.at(-1), 'the drawer’s stop just before OSC').toBe('tool-drawer-scroll');
    await win.keyboard.press('Tab');
    await expect(osc).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(PANEL_HELP.osc.text);
    await expect(osc).toHaveAttribute('aria-expanded', 'true');
    await expect(card.getByRole('button', { name: 'Got it' })).toBeFocused();
    const backward = [card.getByRole('button', { name: 'Open the manual' }), osc, oscToggle];
    for (const target of [...backward, ...(await drawerStop())]) {
      await win.keyboard.press('Shift+Tab');
      await expect(target).toBeFocused();
      // The drawer is a box round the tool, not an action: the card may stand over its middle.
      if (target === drawer) continue;
      expect(
        await target.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const style = getComputedStyle(el);
          const ring =
            (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) ||
            (style.boxShadow !== '' && style.boxShadow !== 'none');
          return hit !== null && el.contains(hit) && ring;
        }),
        'the focused action is visible with its ring',
      ).toBe(true);
    }
    await expect(card).toHaveCount(1);
  } finally {
    await app.close();
  }
});

import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from './a11y';
import type { LiveSection, PageGlobals } from './helpers';
import {
  chooseMenuItem,
  closeLibrary,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  windowShowing,
} from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

/*
 * The library's button and the setup tools (Session 60, x36; the owner, 19 Nov 2026, using alpha.19): "remove the
 * library option above that, we dont need it" (his answer to A, "Yes, all": the Library button hidden only while the
 * library is open, where it repeats the sheet's own Library header; kept while it is closed, the way to open it besides
 * Cmd+F), and "we want to keep the QR code as well, but somewhere accesibble, … maybe somewhere we can access and
 * remember easily, below lower thirds?" (his answer: "A, More tools + menu"): Show a Window…, Add a Video Input…,
 * Picture in Picture… and QR code… in More tools under Lower Thirds and the MIDI controller, each with its line, and in
 * a Tools menu in the menu bar (Pro Mode); the library's rows keep Import… and New…. Since alpha.22 (the owner: "remove
 * more tools, bring out all the features with collapsable"), each is a section of its own under LIVE, after Lower
 * Thirds and before the MIDI controller, folded at the start. Show a Window… went after alpha.25 (the owner's item 4).
 * At CI's window size.
 */

const TOOLS: readonly { testId: string; name: string; dialog: string; section: LiveSection }[] = [
  {
    testId: 'add-video-input',
    name: 'Add a Video Input…',
    dialog: 'video-input-dialog',
    section: 'video-inputs',
  },
  // No Picture in Picture: the top bar's alone in Pro Mode since the owner's look of 11 Dec 2026 ~18:27 ("remove picture
  // in picture from right side. only keep on top."), its panel and More choices… gone with its tool (Tools › Picture in
  // Picture… still opens its window, below).
  { testId: 'qr-code-open', name: 'QR code…', dialog: 'qr-dialog', section: 'qr-code' },
];

/** The menu bar's top-level menus, and the Tools menu's items (not its separators), by their words. */
const menus = (app: ElectronApplication) =>
  app.evaluate(({ Menu }) => {
    const bar = Menu.getApplicationMenu()?.items ?? [];
    const tools = bar.find((i) => i.label === 'Tools');
    return {
      bar: bar.map((i) => i.label),
      tools:
        tools?.submenu?.items.filter((i) => i.type !== 'separator').map((i) => `${i.id}: ${i.label}`) ?? null,
    };
  });

/*
 * alpha.29, Pro Mode (the Console arrangement it opens in, 68105b6ba): the tools are the top bar's chips, one toolbar,
 * in the same order as alpha.28's (the dock's own order; ToolRail.tsx PlacedToolRail, placement 'topbar'; 2d2aa5976,
 * eb8aa9072, 4dd45994e; ui29 CHANGES-29.md Layout §4), and each opens its section in the open tool's place under LIVE,
 * the grid's `tool` slot in its right column (ArrangementLive.tsx; design-zones/BUILD-SPEC.md §1, `right`), where alpha.28
 * held both in its complementary "Live". Where the top bar is narrow it folds QR code, MIDI and OSC into its More
 * (`tool-more`, its menu `tool-more-menu`; tool-rail-layout.ts); whether it should at a given size is the owner's open
 * question, so it is asserted neither way here: a folded trigger is reached as the operator reaches it, More first.
 */

/** The whole right column (LIVE, the open tool's place, the Sound desk): what alpha.28's live column held. */
const rightColumn = (win: Page) => win.getByTestId('arrangement-grid').getByTestId('column-right');

/** The open tool's place under LIVE, the grid's `tool` slot. */
const toolPlace = (win: Page) =>
  win.getByTestId('arrangement-grid').locator('[data-arrangement-slot="tool"]');

/** A tool's trigger in sight: its chip, or More's item with More's menu open where the top bar folds it. */
async function reachTrigger(win: Page, section: LiveSection): Promise<void> {
  const trigger = win.getByTestId(`tool-rail-${section}`);
  if (!(await trigger.isVisible())) await win.getByTestId('tool-more').click();
  await expect(trigger).toBeVisible();
}

/**
 * Axe over what alpha.28's live-rest held (the tools and the open section), now in two places: the top bar's tools and
 * the open tool's place.
 */
async function expectToolsA11y(win: Page, what: string): Promise<void> {
  await expectNoSeriousA11yIssues(
    win,
    `${what}: the tools in the top bar`,
    '[data-arrangement-slot="top"] .placed-tools',
  );
  await expectNoSeriousA11yIssues(win, what, '[data-arrangement-slot="tool"]');
}

/** A dialog of the operator window, open, then shut with Esc. */
async function opensAndShuts(win: Page, dialog: string): Promise<void> {
  const box = win.getByTestId(dialog);
  await expect(box).toBeVisible();
  await win.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
}

test('the Library button: there while the library is closed, gone while it is open (the sheet’s own Library header at the column’s top), back with the keyboard on it as the library closes', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const column = win.getByRole('region', { name: 'Playlists' });
  const button = win.getByTestId('library-button');
  const sheet = win.getByTestId('library-sheet');

  // Closed: the button opens it.
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(sheet).toBeVisible();
  await expect(win.locator('#library-search')).toBeFocused();
  // Open: one Library at the top of the column, the sheet's own header; no button above it.
  await expect(button).toHaveCount(0);
  await expect(column.getByRole('button', { name: 'Library', exact: true })).toHaveCount(0);
  await expect(column.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  const tops = await win.evaluate(() => {
    const top = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().top ?? -1;
    return { column: top('section[aria-label="Playlists"]'), sheet: top('[data-testid="library-sheet"]') };
  });
  expect(Math.abs(tops.sheet - tops.column), 'the sheet starts at the column’s top').toBeLessThanOrEqual(1);
  await expectNoSeriousA11yIssues(win, 'the open library', 'section[aria-label="Playlists"]');

  // Esc shuts it: the button is back, with the keyboard.
  await win.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeVisible();
  await expect(button).toBeFocused();

  // Cmd+F (Ctrl+F) opens it at the search box, with no button over it; its own close button shuts it.
  await win.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
  await expect(sheet).toBeVisible();
  await expect(win.locator('#library-search')).toBeFocused();
  await expect(button).toHaveCount(0);
  await win.getByTestId('library-close').click();
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeFocused();
  await app.close();
});

test('the setup tools in their own sections under LIVE and a Tools menu: Add a Video Input…, Picture in Picture… and QR code…, each folded at the start, then with its line, after Lower Thirds and before the MIDI controller; the library keeps Import… and New…; none in Simple Mode but Picture in Picture’s button at the top', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);

  // The library's rows: Import… and New… in Presentations and in Media, nothing more.
  const sheet = await openLibrary(win);
  const rowOf = sheet.getByTestId('library-tools');
  await expect(rowOf.getByRole('button')).toHaveText(['Import…', 'New…']);
  await sheet.getByTestId('library-tab-media').click();
  await expect(rowOf.getByRole('button')).toHaveText(['Import…', 'New…']);
  for (const tool of TOOLS) await expect(win.getByTestId(tool.testId)).toHaveCount(0);
  await expect(win.getByTestId('pip-open')).toHaveCount(0);
  await closeLibrary(win);

  // Each setup tool in its own section under LIVE (alpha.22; More tools' from alpha.20), after Lower Thirds and before
  // the MIDI controller: folded at the start, then opened, its line and its button, which opens its window.
  // alpha.29: the whole right column, where alpha.28's live column was (above).
  const live = rightColumn(win);
  await expect(win.getByTestId('more-tools')).toHaveCount(0);
  // In reading order (alpha.28's labelled tools are a grid: by row, then left to right in it; alpha.29's are the top
  // bar's chips, left to right, then, where it folds some into More, its menu's items under it, top to bottom).
  const triggers = [
    'tool-rail-lower-thirds',
    ...TOOLS.map((t) => `tool-rail-${t.section}`),
    'tool-rail-midi',
  ];
  const more = win.getByTestId('tool-more');
  const folded = (await Promise.all(triggers.map((id) => win.getByTestId(id).isVisible()))).includes(false);
  if (folded) {
    await more.click();
    await expect(win.getByTestId('tool-more-menu')).toBeVisible();
  }
  for (const id of triggers) await expect(win.getByTestId(id), `${id} in sight`).toBeVisible();
  const order = await win.evaluate(
    (ids) =>
      ids.map((id) => {
        const box = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
        return box ? Math.round(box.top) * 10_000 + Math.round(box.left) : null;
      }),
    triggers,
  );
  if (folded) {
    await more.click();
    await expect(win.getByTestId('tool-more-menu')).toBeHidden();
  }
  expect(order, 'every section there').not.toContain(null);
  for (let i = 1; i < order.length; i++)
    expect(
      order[i - 1] ?? 0,
      'Lower Thirds, the setup tools in order, then the MIDI controller',
    ).toBeLessThan(order[i] ?? 0);
  for (const tool of TOOLS) {
    const section = live.getByTestId(`section-${tool.section}`);
    await expect(win.getByTestId(`tool-rail-${tool.section}`)).toHaveAttribute('aria-expanded', 'false');
    await expect(section.getByTestId(tool.testId)).toHaveCount(0);
    await reachTrigger(win, tool.section);
    await openSection(win, tool.section);
    // In the open tool's place under LIVE (alpha.29's arranged grid).
    await expect(toolPlace(win).getByTestId(`section-${tool.section}`)).toBeVisible();
    const line = section.getByTestId(`${tool.testId}-line`);
    await expect(line).toBeVisible();
    const said = (await line.innerText()).trim();
    expect(said.length, `${tool.name}: its line`).toBeGreaterThan(20);
    // One card, the whole of it the button (alpha.28, ui29 audit TL7): named by its name alone, its words its name and
    // then its line.
    await expect(section.getByTestId(tool.testId)).toHaveAccessibleName(tool.name);
    await expect(section.getByTestId(tool.testId)).toHaveText(`${tool.name}${said}`);
    await section.getByTestId(tool.testId).click();
    await opensAndShuts(win, tool.dialog);
    await expectToolsA11y(win, `${tool.name}'s selected section`);
  }
  await expectToolsA11y(win, 'the setup tools’ sections, open');
  // Picture in Picture only on top: no tool, no section, no More choices….
  await expect(win.getByTestId('tool-rail-picture-in-picture')).toHaveCount(0);
  await expect(live.getByTestId('section-picture-in-picture')).toHaveCount(0);

  // The Tools menu, after View and before Window (Mac and Windows): the setup tools, then Lower Thirds, MIDI and OSC,
  // then Ready? (out of the top bar since alpha.27, the owner's review of 8 Dec, item 10; Pro Mode's, as it was).
  const { bar, tools } = await menus(app);
  expect(bar.indexOf('Tools'), 'a Tools menu').toBeGreaterThan(-1);
  expect(bar.indexOf('Tools')).toBe(bar.indexOf('View') + 1);
  expect(bar.indexOf('Window')).toBe(bar.indexOf('Tools') + 1);
  expect(tools).toEqual([
    'tools-add-video-input: Add a Video Input…',
    'tools-picture-in-picture: Picture in Picture…',
    'tools-qr-code: QR code…',
    'tools-lower-thirds-studio: Lower Thirds Studio…',
    'tools-midi: MIDI Controller…',
    'tools-osc: OSC Control…',
    'tools-ready: Ready? Check Before the Sabha…',
  ]);
  for (const [item, dialog] of [
    ['tools-add-video-input', 'video-input-dialog'],
    ['tools-qr-code', 'qr-dialog'],
    ['tools-midi', 'midi-dialog'],
    ['tools-osc', 'osc-dialog'],
  ] as const) {
    await chooseMenuItem(app, item);
    await opensAndShuts(win, dialog);
  }
  // Picture in Picture opens its own window (alpha.28 P8; its panel beside LIVE in alpha.27, pipux10), no panel and
  // no dialog in this one.
  const isPip = (p: Page) => p.url().includes('pip.html');
  await chooseMenuItem(app, 'tools-picture-in-picture');
  const pipWindow = await windowShowing(app, isPip, 'the Picture in Picture window');
  await expect(pipWindow.getByRole('main', { name: 'Picture in Picture window' })).toBeVisible();
  await expect(live.getByTestId('pip-panel')).toHaveCount(0);
  await expect(win.getByTestId('pip-dialog')).toHaveCount(0);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('pip.html'))
      ?.close();
  });
  await expect.poll(() => app.windows().some(isPip)).toBe(false);
  await chooseMenuItem(app, 'tools-lower-thirds-studio');
  const isStudio = (p: Page) => p.url().includes('lower-thirds.html');
  const studio = await windowShowing(app, isStudio, 'the Lower Thirds studio');
  await expect(studio.getByTestId('lt-studio')).toBeVisible({ timeout: 30_000 });
  // Shut as its window's close button does: nothing changed in it, nothing asked.
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('lower-thirds.html'))
      ?.close();
  });
  await expect.poll(() => app.windows().some(isStudio)).toBe(false);

  // Simple Mode has none of them: no Tools menu, none of their sections in the window.
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect.poll(async () => (await menus(app)).bar.includes('Tools')).toBe(false);
  for (const tool of TOOLS) await expect(win.getByTestId(tool.testId)).toHaveCount(0);
  // Picture in Picture alone is there (alpha.31), as in Pro Mode: the button at the top, never a tool under LIVE.
  await expect(win.getByTestId('open-pip')).toBeVisible();
  for (const id of ['tool-rail-picture-in-picture', 'section-picture-in-picture', 'pip-open'])
    await expect(win.getByTestId(id), id).toHaveCount(0);
  await app.close();
});

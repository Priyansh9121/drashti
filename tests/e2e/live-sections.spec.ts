import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from './a11y';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady, relaunchApp } from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';
import { type ExpectedLiveTool, selectLiveTool } from './live-tools';

/*
 * The sections under LIVE (alpha.22; the owner, 24 Nov 2026: "remove more tools, bring out all the features with
 * collapsable, like this. and by default it should be collapsed, we can uncollapse it when we want."): no More tools;
 * under the LIVE block, Audio, the Stage screen, Messages, the phones' Chat (alpha.23, QA23-CHAT-1) and Timers, then each tool in a folding section of its own,
 * looking and working as those four do. Every section is folded at each start, and stays as the operator leaves it
 * while Drashti runs. Placeholder words only.
 */

/**
 * The sections in their order: each heading's words, its fold button's id, and what shows only while it is open (and
 * `also`, more of it held to the same).
 */
interface Section {
  title: string;
  id: ExpectedLiveTool;
  shows: (s: Locator) => Locator;
  also?: (s: Locator) => Locator;
}

const SECTIONS: readonly Section[] = [
  { title: 'Audio', id: 'audio', shows: (s: Locator) => s.getByTestId('music-panel') },
  { title: 'Stage screen', id: 'stage', shows: (s: Locator) => s.getByTestId('stage-preview') },
  {
    title: 'Messages',
    id: 'messages',
    shows: (s: Locator) => s.getByRole('button', { name: 'New message' }),
  },
  // The phones' group chat (alpha.23, QA23-CHAT-1: the owner's ask, the operator's window gets a Chat section too).
  { title: 'Chat', id: 'chat', shows: (s: Locator) => s.getByTestId('chat-contents') },
  { title: 'Timers', id: 'timers', shows: (s: Locator) => s.getByTestId('open-calendar') },
  { title: 'Lower Thirds', id: 'lower-thirds', shows: (s: Locator) => s.getByTestId('lower-third-new') },
  { title: 'Video inputs', id: 'video-inputs', shows: (s: Locator) => s.getByTestId('add-video-input') },
  // No Picture in Picture: the top bar's alone in Pro Mode (the owner, 11 Dec 2026 ~18:27: "remove picture in picture
  // from right side. only keep on top."), a28-ui-pip-window.spec.ts.
  { title: 'QR code', id: 'qr-code', shows: (s: Locator) => s.getByTestId('qr-code-open') },
  { title: 'MIDI controller', id: 'midi', shows: (s: Locator) => s.getByTestId('open-midi') },
  { title: 'OSC control', id: 'osc', shows: (s: Locator) => s.getByTestId('open-osc') },
] as const;

const toggleOf = (live: Locator, id: string) => live.getByTestId(`tool-rail-${id}`);

/** Literal tool order in the one-tab-stop toolbar; inactive roots are excluded from the accessibility tree. */
const togglesInOrder = (live: Locator) =>
  live
    .getByRole('toolbar', { name: 'Tools', exact: true })
    .locator('[data-testid^="tool-rail-"]')
    .evaluateAll((all) => all.map((el) => el.getAttribute('data-testid')));

/*
 * alpha.29, Pro Mode: alpha.28's complementary "Live" held both the tools and their sections. The Console arrangement
 * Pro opens in (68105b6ba) keeps the tools in the top bar, one horizontal toolbar (ToolRail.tsx PlacedToolRail, placement
 * 'topbar'; 2d2aa5976, eb8aa9072, 4dd45994e; ui29 CHANGES-29.md Layout §4, "Top bar: A, D, E, G, H"), and the open
 * tool's section in its own place under LIVE, the grid's `tool` slot in its right column (ArrangementLive.tsx: "the grid
 * keeps the tool and fixed Sound desk in their own slots"; design-zones/BUILD-SPEC.md §1, `right`). So the helpers below
 * take where the toggles are (`live`) and, apart, where the sections are (`sections`): for Pro Mode the top bar and the
 * whole right column (LIVE, the open tool's place and the Sound desk, all alpha.28's live column held); for Simple Mode,
 * which keeps alpha.28's live column (SimpleApp.tsx; CHANGES-29 Layout §9), its complementary "Live" for both.
 */
const proToolsOf = (win: Page) =>
  win.getByTestId('arrangement-grid').locator('[data-arrangement-slot="top"]');
const proSectionsOf = (win: Page) => win.getByTestId('arrangement-grid').getByTestId('column-right');

/**
 * The operator window's own size as it opens (src/main/windows/operator-window.ts: 1440 × 900), held so the top bar
 * keeps all ten tools as chips whatever the display: it folds QR code, MIDI and OSC into More only below 1440 px
 * (ArrangementLiveTools.tsx useCompactTools; tool-rail-layout.ts), where whether it should is the owner's open question.
 */
const OPERATOR_OPENS = { width: 1440, height: 900 } as const;

async function expectAllFolded(live: Locator, sections: Locator = live): Promise<void> {
  await expect(sections.locator('[data-tool-slot]:not([hidden])')).toHaveCount(0);
  for (const s of SECTIONS) {
    await expect(toggleOf(live, s.id), `${s.title} starts closed`).toHaveAttribute('aria-expanded', 'false');
    await expect(s.shows(sections), `${s.title}'s body is absent`).toHaveCount(0);
    if (s.also) await expect(s.also(sections), `${s.title}'s complete body is absent`).toHaveCount(0);
  }
}

async function expectSelected(
  live: Locator,
  id: (typeof SECTIONS)[number]['id'],
  sections: Locator = live,
): Promise<void> {
  await expect(sections.locator('[data-tool-slot]:not([hidden])')).toHaveCount(1);
  for (const s of SECTIONS) {
    await expect(toggleOf(live, s.id)).toHaveAttribute('aria-expanded', s.id === id ? 'true' : 'false');
    if (s.id === id) {
      await expect(sections.getByTestId(`group-${s.id}-toggle`)).toHaveAttribute('aria-expanded', 'true');
      await expect(sections.getByRole('heading', { name: s.title, exact: true })).toHaveCount(1);
      await expect(s.shows(sections), `${s.title} shows its real tool`).toBeVisible();
      if (s.also) await expect(s.also(sections), `${s.title} shows all of it`).toBeVisible();
    } else {
      await expect(sections.getByRole('heading', { name: s.title, exact: true })).toHaveCount(0);
      await expect(s.shows(sections), `${s.title}'s inactive body is absent`).toHaveCount(0);
      if (s.also) await expect(s.also(sections)).toHaveCount(0);
    }
  }
}

async function setMode(win: Page, mode: 'pro' | 'simple'): Promise<void> {
  await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
}

test('under LIVE: no More tools, ten named tools in one toolbar, Pro starts closed and each real body opens alone by pointer and Enter at 1024 × 645', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const live = win.getByRole('complementary', { name: 'Live', exact: true });
  await expect(win.getByTestId('more-tools')).toHaveCount(0);
  await expect(win.getByTestId('group-more-tools-toggle')).toHaveCount(0);
  await expect(live.getByText(/more tools/iu)).toHaveCount(0);
  const toolbar = live.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(toolbar).toHaveAttribute('aria-orientation', 'vertical');
  expect(await togglesInOrder(live)).toEqual(SECTIONS.map((s) => `tool-rail-${s.id}`));
  await expect(toolbar.locator('button[tabindex="0"]')).toHaveCount(1);
  for (const s of SECTIONS) await expect(toggleOf(live, s.id)).toHaveAccessibleName(s.title);
  await expectAllFolded(live);
  await expectNoSeriousA11yIssues(win, 'the tools under LIVE, closed', '[data-testid="live-rest"]');

  for (const s of SECTIONS) {
    await selectLiveTool(win, s.id);
    await expectSelected(live, s.id);
    await expectNoSeriousA11yIssues(win, `${s.title} selected under LIVE`, '[data-testid="live-rest"]');
    // Its own real header closes it before that header/body leave the drawer.
    await live.getByTestId(`group-${s.id}-toggle`).click();
    await expectAllFolded(live);
  }

  // One Tab stop, complete Arrow traversal, Enter on every real tool. Space keeps Next in the show keymap.
  const [firstSection] = SECTIONS;
  if (!firstSection) throw new Error('No tools under LIVE');
  await toggleOf(live, firstSection.id).focus();
  const reached: string[] = [];
  for (const [index, s] of SECTIONS.entries()) {
    const trigger = toggleOf(live, s.id);
    await expect(trigger).toBeFocused();
    reached.push((await trigger.getAttribute('data-testid')) ?? '');
    await win.keyboard.press('Enter');
    await expectSelected(live, s.id);
    await win.keyboard.press('Enter');
    await expectAllFolded(live);
    if (index < SECTIONS.length - 1) await win.keyboard.press('ArrowDown');
  }
  expect(reached).toEqual(SECTIONS.map((s) => `tool-rail-${s.id}`));
  await win.keyboard.press('Home');
  await expect(toggleOf(live, 'audio')).toBeFocused();
  await win.keyboard.press('End');
  await expect(toggleOf(live, 'osc')).toBeFocused();
  await win.keyboard.press('ArrowDown');
  await expect(toggleOf(live, 'audio')).toBeFocused();
  await expect(toolbar.locator('button[tabindex="0"]')).toHaveCount(1);
  await app.close();
});

test('the selected Pro tool is retained across Simple Mode and back, each mode keeps its own selection, and a real restart resets Pro closed and Simple Audio', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, OPERATOR_OPENS);
  // Simple Mode's tools and sections: its live column. Pro Mode's: the top bar and the right column (above).
  const live = win.getByRole('complementary', { name: 'Live', exact: true });
  const tools = proToolsOf(win);
  const sections = proSectionsOf(win);
  await expectAllFolded(tools, sections);
  for (const id of ['messages', 'lower-thirds', 'video-inputs'] as const) {
    await selectLiveTool(win, id);
    await expectSelected(tools, id, sections);
  }
  await setMode(win, 'simple');
  await expect(toggleOf(live, 'stage')).toHaveCount(0);
  await expect(toggleOf(live, 'audio')).toHaveAttribute('aria-expanded', 'true');
  expect(await togglesInOrder(live)).toEqual(['tool-rail-audio']);
  await toggleOf(live, 'audio').click();
  await expect(toggleOf(live, 'audio')).toHaveAttribute('aria-expanded', 'false');
  await setMode(win, 'pro');
  // Read as Pro Mode's arranged top bar comes back (it mounts with the grid), the same exact ten in order.
  await expect.poll(() => togglesInOrder(tools)).toEqual(SECTIONS.map((s) => `tool-rail-${s.id}`));
  await expectSelected(tools, 'video-inputs', sections);
  await setMode(win, 'simple');
  await expect(toggleOf(live, 'audio')).toHaveAttribute('aria-expanded', 'false');
  await setMode(win, 'pro');
  await app.close();

  const again = await relaunchApp(userData);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  const live2 = win2.getByRole('complementary', { name: 'Live', exact: true });
  await expectAllFolded(proToolsOf(win2), proSectionsOf(win2));
  await setMode(win2, 'simple');
  await expect(toggleOf(live2, 'audio')).toHaveAttribute('aria-expanded', 'true');
  await expect(live2.getByTestId('music-panel')).toBeVisible();
  await again.app.close();
});

/**
 * Chromium's own names (its accessibility tree, what VoiceOver and NVDA are given) of the window's headings, buttons
 * and regions. Playwright's names never apply text-transform, so only this tree shows a heading drawn in capitals
 * being named in them.
 */
async function chromiumNames(win: Page): Promise<{ role: string; name: string }[]> {
  const cdp = await win.context().newCDPSession(win);
  try {
    await cdp.send('Accessibility.enable');
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    return nodes.flatMap((n) => {
      const role = String(n.role?.value ?? '');
      return ['heading', 'button', 'region'].includes(role)
        ? [{ role, name: String(n.name?.value ?? '') }]
        : [];
    });
  } finally {
    await cdp.detach();
  }
}

test('a screen reader receives every selected tool heading, button and region in its own words, while inactive headings and bodies stay out of Chromium’s accessibility tree', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  for (const s of SECTIONS) {
    await selectLiveTool(win, s.id);
    await expect(win.getByTestId(`group-${s.id}-toggle`)).toHaveCSS('text-transform', 'uppercase');
    const names = await chromiumNames(win);
    for (const role of ['heading', 'button', 'region'])
      expect(
        names.filter((n) => n.role === role && n.name === s.title).length,
        `${s.title}: its ${role}, in its own words`,
      ).toBeGreaterThanOrEqual(1);
    expect(
      names.filter((n) => n.name === s.title.toUpperCase()),
      `${s.title}: no capitals in its name`,
    ).toEqual([]);
    for (const inactive of SECTIONS.filter((other) => other.id !== s.id))
      expect(
        names.filter((n) => ['heading', 'region'].includes(n.role) && n.name === inactive.title),
        `${inactive.title}: inactive heading and region excluded`,
      ).toEqual([]);
  }
  await app.close();
});

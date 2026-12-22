import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { helpOn } from './help';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { CI_WINDOW, liveColumnToTop, sizeOperatorWindow } from './window-size';
import { EXPECTED_LIVE_TOOLS, selectLiveTool, type ExpectedLiveTool } from './live-tools';
import { expectTopBarFold } from './top-bar-fold';

/*
 * Where the keyboard goes when the control it pressed goes away (alpha.24, lead 2's focus piece; alpha.25 list items
 * 18 and 35, the joined-tree access hands-on's S2 BASE): a Pro Mode lit clear that can no longer be pressed, Close the
 * playlist, the status bar's Turn on Stage, the screens line's X and its Set up Stage screen… (Screens, then Esc), and
 * the Simple/Pro switch by Enter twice. Until alpha.24 the keyboard fell to the window's body every time, so a screen
 * reader said nothing and the next Tab began again from the top of the window. Now it stays in the part of the window it
 * was in (ui/focus-keeper.ts), never on a show control or a field (Enter there presses nothing; Space and the arrows
 * still run the show). And item 11: a control Tab reaches at the edge of LIVE's scroller has its whole focus ring in
 * sight (it was cut by 3-4 px at the scroller's foot).
 */

/** Stage off at the start, as an installed Drashti starts (stage-switch.spec.ts), and no display set to Stage. */
const STAGE_OFF = { DRASHTI_TEST_STAGE_AT_START: '' };

/** Where the keyboard is: the window's body, or the landmark or group it is in (its label, or its kind). */
const keyboardAt = (win: Page) =>
  win.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return 'BODY';
    const place = el.closest(
      '[role="group"][aria-label], header, footer, main, aside, nav, section[aria-label], [role="dialog"]',
    );
    if (!place) return 'outside any landmark';
    return place.getAttribute('aria-label') ?? place.tagName.toLowerCase();
  });

/** What the keyboard is on: its tag and test id, and whether it is a show control or a field. */
const keyboardOn = (win: Page) =>
  win.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return 'BODY';
    const kind = el.hasAttribute('data-show-control')
      ? ' (a show control)'
      : el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
        ? ' (a field)'
        : '';
    return `${el.tagName.toLowerCase()}${el.dataset['testid'] ? `#${el.dataset['testid']}` : ''}${kind}`;
  });

/** What the show has up (the engine's own word). */
const showState = (win: Page) =>
  win.evaluate(async () => {
    const s = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state;
    return {
      slide: s.layers.slide ? `${s.layers.slide.presentationId} #${String(s.layers.slide.slideIndex)}` : '',
      blackout: s.blackout,
      wallpaper: s.wallpaper,
    };
  });

/** The placeholder presentation's first slide up, as in a show. */
const slideUp = (win: Page) =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [p] = await d.library.listPresentations();
    if (!p) throw new Error('no placeholder presentation');
    await d.engine.dispatch({ type: 'goLive', presentationId: p.id, slideIndex: 0 });
  });

test('Pro Mode at 1024 × 645: Enter on a lit clear (it can then no longer be pressed) leaves the keyboard in the show controls, never on the window’s body, and on no show control: Enter again does nothing, and the next Tab goes on from there', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await slideUp(win);
    const clear = win.getByRole('button', { name: 'Clear slide (on screen)' });
    await clear.focus();
    await win.keyboard.press('Enter');
    await expect.poll(async () => (await showState(win)).slide).toBe('');
    await expect(win.getByRole('button', { name: 'Clear slide', exact: true })).toBeDisabled();
    await expect.poll(() => keyboardAt(win), { message: 'where the keyboard went' }).toBe('Clear one layer');
    expect(await keyboardOn(win), 'never on a show control or a field').not.toMatch(
      /BODY|show control|field/u,
    );
    // Enter there presses nothing (a show control beside it would have been pressed).
    const before = await showState(win);
    await win.keyboard.press('Enter');
    expect(await showState(win), 'Enter where the keyboard was kept').toEqual(before);
    // The next Tab goes on in the show controls (from the window's body it began again at the top bar): to Lower
    // Thirds, the first thing after the clears that can be pressed (alpha.27, the owner's review of 8 Dec, item 12;
    // Picture in Picture before it until alpha.28, P7: the top bar's alone since).
    await win.keyboard.press('Tab');
    await expect.poll(() => keyboardAt(win), { message: 'the next Tab' }).toBe('Show controls');
    expect(await keyboardOn(win), 'the next Tab').toBe('button#bar-lower-thirds');
  } finally {
    await app.close();
  }
});

test('Pro Mode: Close the playlist from the keyboard leaves the keyboard in the middle (Playlist and slides), never on the window’s body', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win, { video: false });
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await expect(win.getByTestId('playlist-title')).toHaveText(PLAYLIST);
    await win.getByTestId('playlist-close').focus();
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('playlist-close')).toHaveCount(0);
    await expect
      .poll(() => keyboardAt(win), { message: 'where the keyboard went' })
      .toBe('Playlist and slides');
    expect(await keyboardOn(win)).not.toMatch(/BODY|show control|field/u);
  } finally {
    await app.close();
  }
});

test('Pro Mode, Stage on with no Stage screen: Stage off’s Turn on Stage, the screens line’s Set up Stage screen… (Screens, then Esc) and its X each leave the keyboard in the LIVE column, where their status cards are (the status bar until alpha.28.1), never on the window’s body', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp(STAGE_OFF);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await slideUp(win);
    const line = win.locator('[data-testid="screens-said"][data-kind="no-stage"]');
    const turnOn = win.getByTestId('switch-off-stage').getByRole('button', { name: 'Turn on Stage' });
    // Turn on Stage: it goes as Stage comes on.
    await turnOn.focus();
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('switch-off-stage')).toHaveCount(0);
    await expect(line).toHaveCount(1);
    // In the LIVE column, whose foot holds the status cards since alpha.28.1 (the Status region, the bar, until then).
    await expect.poll(() => keyboardAt(win), { message: 'after Turn on Stage' }).toBe('Live');
    expect(await keyboardOn(win)).not.toMatch(/BODY|show control|field/u);
    // Set up Stage screen…: the line goes as Screens opens; Esc closes Screens, and the keyboard comes back to the
    // LIVE column, where what opened it was (item 18; the status bar until alpha.28.1).
    await line.getByTestId('screens-said-set-up-stage').focus();
    await win.keyboard.press('Enter');
    const screens = win.getByRole('dialog', { name: 'Screens' });
    await expect(screens).toBeVisible();
    await expect(line).toHaveCount(0);
    await win.keyboard.press('Escape');
    await expect(screens).toHaveCount(0);
    await expect.poll(() => keyboardAt(win), { message: 'after Screens closed' }).toBe('Live');
    expect(await keyboardOn(win)).not.toMatch(/BODY|show control|field/u);
    // Stage off and on again: the line again; its X closes it.
    const off = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.screenSwitches.turn('stage', false),
    );
    expect(off.ok).toBe(true);
    await expect(win.getByTestId('switch-off-stage')).toHaveCount(1);
    await turnOn.click();
    await expect(line).toHaveCount(1);
    await line.getByRole('button', { name: 'Dismiss' }).focus();
    await win.keyboard.press('Enter');
    await expect(line).toHaveCount(0);
    await expect.poll(() => keyboardAt(win), { message: 'after the X' }).toBe('Live');
    expect(await keyboardOn(win)).not.toMatch(/BODY|show control|field/u);
  } finally {
    await app.close();
  }
});

test('Simple Mode by Enter twice on its switch, and Pro Mode again by Enter twice on Simple Mode’s: the keyboard stays in the window’s header, never on its body', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.locator('header[data-header]').getByRole('button', { name: 'Simple Mode' }).focus();
    await win.keyboard.press('Enter');
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await expect.poll(() => keyboardAt(win), { message: 'in Simple Mode' }).toBe('header');
    expect(
      await win.evaluate(() => document.activeElement?.closest('[data-testid="simple-mode"]') !== null),
    ).toBe(true);
    await win.getByTestId('simple-leave').focus();
    await win.keyboard.press('Enter');
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    await expect.poll(() => keyboardAt(win), { message: 'in Pro Mode again' }).toBe('header');
  } finally {
    await app.close();
  }
});

/*
 * alpha.29, Pro Mode: what alpha.28's live column (its complementary "Live") held is in two places in the Console
 * arrangement Pro opens in (68105b6ba). The tools are one horizontal toolbar in the top bar (ToolRail.tsx PlacedToolRail,
 * placement 'topbar'; 2d2aa5976, eb8aa9072; CHANGES-29.md Layout §4); LIVE (the grid's `live` slot, `arrangement-live`),
 * the open tool's place under it (the `tool` slot, its scroll box `tool-drawer-scroll`) and the Sound desk (the `desk`
 * slot: the sound output and the two levels, alpha.28.1's Audio and Video rows) are the grid's right column
 * (ArrangementGrid.tsx `column-right`; ArrangementLive.tsx: "the grid keeps the tool and fixed Sound desk in their own
 * slots"; design-zones/BUILD-SPEC.md §1). LiveColumn is Simple Mode's alone (d10581c36). Read by their slots: in Pro the
 * complementary "Live" is the arranged LIVE alone (ArrangementLive.tsx), and the tool slot a region also named Live
 * (b1203b558).
 */
const RIGHT_COLUMN = '[data-testid="arrangement-grid"] [data-testid="column-right"]';
const TOP_BAR_TOOLS =
  '[data-testid="arrangement-grid"] [data-arrangement-slot="top"] [role="toolbar"][aria-label="Tools"]';

/**
 * Where the focused control's ring is cut (item 11): by each part around it that clips what it holds (its overflow not
 * visible) or by the window, by more than half a pixel; with its name, and whether it is inside `within`.
 */
const ringCut = (win: Page, within: string) =>
  win.evaluate((within) => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return null;
    const style = getComputedStyle(el);
    const width = style.outlineStyle === 'none' ? 0 : Number.parseFloat(style.outlineWidth);
    const out = width + (Number.parseFloat(style.outlineOffset) || 0);
    const r = el.getBoundingClientRect();
    const ring = { top: r.top - out, bottom: r.bottom + out, left: r.left - out, right: r.right + out };
    const cuts: string[] = [];
    const cutBy = (box: { top: number; bottom: number; left: number; right: number }) =>
      Math.max(box.top - ring.top, ring.bottom - box.bottom, box.left - ring.left, ring.right - box.right);
    for (let at = el.parentElement; at && at !== document.body; at = at.parentElement) {
      const s = getComputedStyle(at);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const b = at.getBoundingClientRect();
      const top = b.top + at.clientTop;
      const left = b.left + at.clientLeft;
      const by = cutBy({ top, left, bottom: top + at.clientHeight, right: left + at.clientWidth });
      if (by > 0.5) cuts.push(`${at.dataset['testid'] ?? at.tagName.toLowerCase()} ${by.toFixed(1)} px`);
    }
    const window = cutBy({ top: 0, left: 0, bottom: innerHeight, right: innerWidth });
    if (window > 0.5) cuts.push(`the window ${window.toFixed(1)} px`);
    const shown = el.cloneNode(true) as HTMLElement;
    for (const hidden of shown.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
    const name = (el.getAttribute('aria-label') ?? shown.textContent)
      .trim()
      .replace(/\s+/gu, ' ')
      .slice(0, 50);
    return {
      name,
      identity:
        el.dataset['focusKeeperKey'] ??
        el.dataset['testid'] ??
        (el.id || `${el.tagName.toLowerCase()}:${name}`),
      inside: el.closest(within) !== null,
      ring: width >= 2,
      cuts,
    };
  }, within);

interface LiveTabFixtureControl {
  key: string;
  selector: string;
  disabled?: boolean;
}

/**
 * Literal controls for the seeded placeholder show: its welcome slide is up, its one message is not shown, its one
 * countdown is stopped, and Audio/Chat/Lower Thirds have no rows. Disabled controls are required too, so a missing
 * or unexpectedly disabled control cannot disappear from both the expected manifest and the native traversal.
 */
const LIVE_STILL_TAB_CONTROLS: readonly LiveTabFixtureControl[] = [
  { key: 'show-back', selector: '[data-testid="show-back"]' },
  { key: 'show-next', selector: '[data-testid="show-next"]' },
  { key: 'show-oops', selector: '[data-testid="show-oops"]' },
  // Where the sound goes, on the Audio row before its name (alpha.28.1: the status bar's until then); it opens Screens.
  // alpha.29: the Sound desk's output, its levels beside it (SoundDesk.tsx), in the right column (above).
  { key: 'sound-status', selector: '[data-testid="sound-status"]' },
  { key: 'sound-level-audio-slider', selector: '[data-testid="sound-level-audio-slider"]' },
  { key: 'sound-mute-audio', selector: '[data-testid="sound-mute-audio"]' },
  { key: 'sound-level-video-slider', selector: '[data-testid="sound-level-video-slider"]' },
  { key: 'sound-mute-video', selector: '[data-testid="sound-mute-video"]' },
];

const TOOL_TAB_CONTROLS: Record<ExpectedLiveTool, readonly LiveTabFixtureControl[]> = {
  audio: [
    { key: 'audio-add', selector: '[data-testid="audio-add"]' },
    { key: 'music-steps-aside-switch', selector: '[data-testid="music-steps-aside-switch"]' },
    { key: 'audio-create-playlist', selector: 'button:text-is("Create playlist")' },
    { key: 'audio-import-sounds', selector: 'button:text-is("Import sounds…")' },
    { key: 'audio-from-link', selector: 'button:text-is("From a Link…")' },
  ],
  stage: [
    { key: 'stage-preview-open', selector: '[data-testid="stage-preview-open"]' },
    { key: 'stage-edit-layout', selector: '[data-testid="stage-edit-layout"]' },
    { key: 'stage-set-up', selector: '[data-testid="stage-set-up"]' },
    { key: 'stage-layout-choice', selector: '[data-testid="stage-layout-choice"]' },
    { key: 'stage-message-text', selector: 'input[aria-label="Message for the stage"]' },
    { key: 'stage-message-show', selector: 'button:text-is("Show")', disabled: true },
    { key: 'stage-message-size', selector: 'select[aria-label="Size of the stage message"]' },
    { key: 'stage-message-flash', selector: 'input[type="checkbox"]' },
    { key: 'stage-message-colours', selector: 'select[aria-label="Colours of the stage message"]' },
    { key: 'stage-audience-choice', selector: 'select[aria-label="Timer for the audience"]' },
    {
      key: 'stage-audience-start',
      selector: '[data-testid="stage-audience-timer"] button[aria-label="Start"]',
    },
    {
      key: 'stage-audience-reset',
      selector: '[data-testid="stage-audience-timer"] button[aria-label="Reset"]',
    },
    {
      key: 'stage-audience-show',
      selector: '[data-testid="stage-audience-timer"] button:text-is("Show for the audience")',
    },
  ],
  messages: [
    { key: 'message-new', selector: 'button:text-is("New message")' },
    { key: 'message-pin', selector: '[data-testid="message-pin"]' },
    { key: 'message-plate', selector: '[data-testid="message-row"] input[aria-label="plate"]' },
    { key: 'message-show', selector: '[data-testid="message-row"] button:text-is("Show")' },
    { key: 'message-edit', selector: '[data-testid="message-row"] button:text-is("Edit")' },
    { key: 'message-delete', selector: '[data-testid="message-delete"]' },
  ],
  chat: [
    { key: 'chat-open-logs', selector: '[data-testid="chat-open-logs"]' },
    { key: 'chat-clear', selector: '[data-testid="chat-clear"]', disabled: true },
    { key: 'chat-text-box', selector: '[data-testid="chat-text-box"]' },
    { key: 'chat-send', selector: '[data-testid="chat-send"]', disabled: true },
    { key: 'chat-people-toggle', selector: '[data-testid="chat-people-toggle"]' },
  ],
  timers: [
    { key: 'open-calendar', selector: '[data-testid="open-calendar"]' },
    { key: 'timer-new', selector: 'button:text-is("New timer")' },
    { key: 'timer-countdown-to-start', selector: 'button:text-is("Countdown to the start…")' },
    { key: 'timer-start', selector: '[data-testid="timer-row"] button[aria-label="Start"]' },
    { key: 'timer-reset', selector: '[data-testid="timer-row"] button[aria-label="Reset"]' },
    { key: 'timer-show', selector: '[data-testid="timer-show"]' },
    { key: 'timer-look-open', selector: '[data-testid="timer-look-open"]' },
    { key: 'timer-edit', selector: '[data-testid="timer-row"] button:text-is("Edit")' },
  ],
  'lower-thirds': [
    { key: 'lower-third-studio', selector: '[data-testid="lower-third-studio"]' },
    { key: 'lower-third-new', selector: '[data-testid="lower-third-new"]' },
  ],
  'video-inputs': [{ key: 'add-video-input', selector: '[data-testid="add-video-input"]' }],
  // Its panel (alpha.27, pipux10), as a fresh profile opens it with the fixture's one picture: the chosen kind (Picture
  // or video, no camera here), which picture, Show on the screens, the first-time hint's Got it (in the line under Show
  // since alpha.27 A), the chosen corner and size (one Tab stop each), and More choices….
  'picture-in-picture': [
    { key: 'pip-panel-kind', selector: '[data-testid="pip-panel-kind-media"]' },
    { key: 'pip-panel-media', selector: '[data-testid="pip-panel-media"]' },
    { key: 'pip-panel-show', selector: '[data-testid="pip-panel-show"]' },
    { key: 'pip-panel-hint-ok', selector: '[data-testid="pip-panel-hint-ok"]' },
    { key: 'pip-panel-corner', selector: '[data-testid="pip-panel-corner-bottom-right"]' },
    { key: 'pip-panel-size', selector: '[data-testid="pip-panel-size-medium"]' },
    { key: 'pip-open', selector: '[data-testid="pip-open"]' },
  ],
  'qr-code': [{ key: 'qr-code-open', selector: '[data-testid="qr-code-open"]' }],
  midi: [{ key: 'open-midi', selector: '[data-testid="open-midi"]' }],
  osc: [{ key: 'open-osc', selector: '[data-testid="open-osc"]' }],
};

/**
 * The Tab stops inside `scope`, in native DOM order: each one's manifest key, or what it is where it is in none (so a
 * stop missing or one too many fails).
 */
const tabStopsIn = (win: Page, scope: string) =>
  win
    .locator(scope)
    .evaluate((root) =>
      [
        ...root.querySelectorAll<HTMLElement>(
          'button, a[href], input, select, textarea, [tabindex], [contenteditable="true"]',
        ),
      ]
        .filter(
          (el) =>
            el.tabIndex >= 0 &&
            !el.matches(':disabled') &&
            el.closest('[inert], [hidden]') === null &&
            el.getClientRects().length > 0 &&
            getComputedStyle(el).visibility === 'visible',
        )
        .map((el) => el.dataset['focusKeeperKey'] ?? `UNEXPECTED:${el.outerHTML.slice(0, 250)}`),
    );

/**
 * The top bar toolbar's own Tab stops (alpha.29; alpha.28's were the rail's in the live column): its one roving stop,
 * `stop` (the selected tool's chip, or More where the top bar folds the selected tool into it), keyed by its test id.
 */
async function toolbarTabStops(win: Page, stop: string): Promise<string[]> {
  const toolbar = win.locator(TOP_BAR_TOOLS);
  await expect(toolbar.getByTestId(stop), `the toolbar's ${stop} is rendered`).toBeVisible();
  await toolbar.getByTestId(stop).evaluate((el, key) => el.setAttribute('data-focus-keeper-key', key), stop);
  return tabStopsIn(win, TOP_BAR_TOOLS);
}

/** Native DOM order is read only after exact completeness against the independent literal fixture manifest. */
async function liveTabIdentities(
  win: Page,
  tool: (typeof EXPECTED_LIVE_TOOLS)[number],
  help: boolean,
): Promise<string[]> {
  // alpha.29: the right column (above); the tools' one toolbar stop is the top bar's (toolbarTabStops).
  const live = win.locator(RIGHT_COLUMN);
  const manifest: LiveTabFixtureControl[] = [
    ...LIVE_STILL_TAB_CONTROLS,
    { key: `group-${tool.id}-toggle`, selector: `[data-testid="group-${tool.id}-toggle"]` },
    ...TOOL_TAB_CONTROLS[tool.id],
    ...(help
      ? [
          { key: 'what-is-this-live', selector: '[data-testid="what-is-this-live"]' },
          { key: 'what-is-this-nextback', selector: '[data-testid="what-is-this-nextback"]' },
          { key: `what-is-this-${tool.help}`, selector: `[data-testid="what-is-this-${tool.help}"]` },
        ]
      : []),
  ];
  const keys = manifest.map((control) => control.key);
  expect(new Set(keys).size, 'literal manifest keys are unique').toBe(keys.length);
  await win.locator('[data-focus-keeper-key]').evaluateAll((controls) => {
    for (const control of controls) control.removeAttribute('data-focus-keeper-key');
  });
  for (const control of manifest) {
    const target = live.locator(control.selector);
    await expect(target, `${tool.name}: required literal ${control.key}`).toHaveCount(1);
    await expect(target, `${tool.name}: ${control.key} is rendered`).toBeVisible();
    if (control.disabled) await expect(target, `${control.key} is disabled in this fixture`).toBeDisabled();
    else {
      await expect(target, `${control.key} must remain enabled`).toBeEnabled();
      expect(
        await target.evaluate((el) => (el as HTMLElement).tabIndex),
        `${control.key} is a Tab stop`,
      ).toBeGreaterThanOrEqual(0);
    }
    await target.evaluate((el, key) => {
      if (el.hasAttribute('data-focus-keeper-key')) throw new Error(`Two manifest entries matched ${key}`);
      el.setAttribute('data-focus-keeper-key', key);
    }, control.key);
  }
  // While LIVE stands the tool drawer is the box that scrolls, and always a Tab stop of its own, named by the open tool
  // or "No tool open" (ToolDock, alpha.27's a-drawerfocus: what it holds may have no stop, and axe's
  // scrollable-region-focusable asks one then); not standing, none. alpha.29: the arranged grid's tool slot always
  // scrolls its own box, so the drawer is always that stop (ToolDock.tsx `drawerStopName(arranged || standing, ...)`,
  // 2d2aa5976); Pro has no LiveColumn and no standing verdict to read (d10581c36). A stop missing or one too many fails.
  await live
    .getByTestId('tool-drawer-scroll')
    .evaluate((el) => el.setAttribute('data-focus-keeper-key', 'tool-drawer-scroll'));
  const ordered = await tabStopsIn(win, RIGHT_COLUMN);
  const expected = [
    ...manifest.filter((control) => !control.disabled).map((control) => control.key),
    'tool-drawer-scroll',
  ];
  expect([...ordered].sort(), `${tool.name}: complete independently literal LIVE + body union`).toEqual(
    [...expected].sort(),
  );
  return ordered;
}

for (const help of [false, true])
  for (const tool of EXPECTED_LIVE_TOOLS)
    test(`Pro Mode${help ? ' with Help on' : ''}, ${tool.name} selected, at 1024 × 645 and 1410 × 900: every native Tab stop and all eleven roving triggers keep their complete focus rings`, async () => {
      test.setTimeout(150_000);
      const { app } = await launchApp();
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        const show = await setUpPlaceholderShow(win, { video: false });
        const started = await win.evaluate(
          (id) =>
            (globalThis as PageGlobals).drashti.engine.dispatch({
              type: 'goLive',
              presentationId: id,
              slideIndex: 0,
            }),
          show.welcomeId,
        );
        expect(started.ok, 'the literal fixture welcome slide is up').toBe(true);
        await selectLiveTool(win, tool.id);
        if (help) await helpOn(win);
        // alpha.29: the right column and the top bar's toolbar (above).
        const live = win.locator(RIGHT_COLUMN);
        const toolbar = win.locator(TOP_BAR_TOOLS);
        const more = toolbar.getByTestId('tool-more');
        const menu = win.getByTestId('tool-more-menu');
        for (const size of [
          { ...CI_WINDOW, folds: true },
          { width: 1410, height: 900, folds: false },
        ]) {
          await sizeOperatorWindow(app, win, { width: size.width, height: size.height });
          const where = `${tool.name}, ${String(size.width)} × ${String(size.height)}`;
          // The top bar's last tools in More at 1024, as it measures the room its live status needs, and all ten chips
          // at 1410 (top-bar-fold.ts; the lead's rulings of 16 Dec 2026, in place of QR code, MIDI and OSC below 1280).
          const inMore: readonly string[] = await expectTopBarFold(win, where);
          expect(inMore.length > 0, `${where}: tools folded into More`).toBe(size.folds);
          await expect(more, `${where}: More only where the top bar folds`).toHaveCount(size.folds ? 1 : 0);
          // The toolbar's one roving Tab stop is the selected tool's: its chip, or More where More holds it (ToolRail.tsx,
          // 2d2aa5976: a folded tool is no stop while its menu is shut, More is). Focused as before, so it is the stop.
          const stop = inMore.includes(tool.id) ? 'tool-more' : `tool-rail-${tool.id}`;
          await liveColumnToTop(live);
          await toolbar.getByTestId(stop).focus();
          const expected = await liveTabIdentities(win, tool, help);
          expect(await toolbarTabStops(win, stop), `${where}: one toolbar Tab stop`).toEqual([stop]);
          expect(expected, `${where}: selected real header is in the circuit`).toContain(
            `group-${tool.id}-toggle`,
          );
          await win.evaluate(() => {
            const last = [...document.querySelectorAll<HTMLElement>('main button:not([disabled])')]
              .filter((el) => el.getClientRects().length > 0)
              .at(-1);
            last?.focus();
          });
          const cut: string[] = [];
          const reached: string[] = [];
          for (let i = 0; i < 250; i++) {
            await win.keyboard.press('Tab');
            const at = await ringCut(win, RIGHT_COLUMN);
            if (!at) continue;
            if (!at.inside) {
              if (reached.length > 0) break;
              continue;
            }
            reached.push(at.identity);
            expect(at.ring, `${where}: ${at.name} shows its at-least-2px ring`).toBe(true);
            if (at.cuts.length > 0) cut.push(`${at.name}: ${at.cuts.join(', ')}`);
          }
          expect(reached, `${where}: exact complete LIVE + selected-body Tab identities`).toEqual(expected);
          // The toolbar's stop, natively: Shift+Tab leaves the toolbar, Tab comes back onto that stop alone with its whole
          // ring, and the next Tab leaves the toolbar.
          await toolbar.getByTestId(stop).focus();
          await win.keyboard.press('Shift+Tab');
          expect((await ringCut(win, TOP_BAR_TOOLS))?.inside, `${where}: Shift+Tab leaves the toolbar`).toBe(
            false,
          );
          await win.keyboard.press('Tab');
          const onStop = await ringCut(win, TOP_BAR_TOOLS);
          expect(onStop?.identity, `${where}: Tab comes onto the toolbar's one stop`).toBe(stop);
          expect(onStop?.ring, `${where}: ${onStop?.name ?? stop} shows its at-least-2px ring`).toBe(true);
          const stopCuts = onStop?.cuts ?? [];
          if (stopCuts.length > 0) cut.push(`${onStop?.name ?? stop}: ${stopCuts.join(', ')}`);
          await win.keyboard.press('Tab');
          expect(
            (await ringCut(win, TOP_BAR_TOOLS))?.inside,
            `${where}: the next Tab leaves the toolbar`,
          ).toBe(false);
          expect(cut, `${where}: no ring is clipped by more than0.5px`).toEqual([]);

          // Arrow traversal visits every literal identity separately, so one Tab stop never drops rail coverage: along
          // the toolbar with Right (laid along the top bar; tool-rail-layout.ts toolRailKey), and where it folds, onto
          // More, whose Down opens its menu at the first folded tool, and Down on in it (388b23aa8;
          // ui29-tool-more.spec.ts). More, a roving trigger of its own there, keeps its ring too.
          const inMenu: (typeof EXPECTED_LIVE_TOOLS)[number][] = EXPECTED_LIVE_TOOLS.filter((item) =>
            inMore.includes(item.id),
          );
          const chips = EXPECTED_LIVE_TOOLS.filter((item) => !inMenu.includes(item));
          const walk = [
            ...chips.map((item) => ({ id: `tool-rail-${item.id}`, name: item.name, key: 'ArrowRight' })),
            ...(size.folds ? [{ id: 'tool-more', name: 'More', key: 'ArrowDown' }] : []),
            ...inMenu.map((item) => ({ id: `tool-rail-${item.id}`, name: item.name, key: 'ArrowDown' })),
          ];
          await toolbar.getByTestId('tool-rail-audio').focus();
          await win.keyboard.press('Home');
          for (const [index, item] of walk.entries()) {
            await expect(win.getByTestId(item.id)).toBeFocused();
            const at = await ringCut(win, TOP_BAR_TOOLS);
            expect(at?.identity).toBe(item.id);
            expect(at?.ring, `${where}: ${item.name}'s ring`).toBe(true);
            expect(at?.cuts, `${where}: ${item.name}'s full ring`).toEqual([]);
            if (index < walk.length - 1) await win.keyboard.press(item.key);
          }
          expect(
            walk.filter((item) => item.id !== 'tool-more').map((item) => item.id),
            `${where}: every tool reached, in order`,
          ).toEqual(EXPECTED_LIVE_TOOLS.map((item) => `tool-rail-${item.id}`));
          if (size.folds) {
            // Escape: from the menu back to More.
            await win.keyboard.press('Escape');
            await expect(menu).toBeHidden();
            await expect(more).toBeFocused();
          }
          await win.keyboard.press('Home');
          await expect(win.getByTestId('tool-rail-audio')).toBeFocused();
          await win.keyboard.press('End');
          if (size.folds) {
            // The toolbar's end is More, whose Up opens its menu at the last tool.
            await expect(more).toBeFocused();
            await win.keyboard.press('ArrowUp');
          }
          await expect(win.getByTestId('tool-rail-osc')).toBeFocused();
          if (size.folds) {
            await win.keyboard.press('Escape');
            await expect(menu).toBeHidden();
          }
          await expect(win.getByTestId(`tool-rail-${tool.id}`)).toHaveAttribute('aria-expanded', 'true');
        }
      } finally {
        await app.close();
      }
    });

// Mandatory replacement for the protected show-control part of the old top-bar
// circuit above. It makes no claim about retired More folding or tool placement.
test('the five show controls keep complete 2px focus rings through native Tab at 1024 × 645 and 1410 × 900, Help off and on', async () => {
  test.setTimeout(180_000);
  const controls = [
    { key: 'protected-back', selector: '[data-testid="show-back"]' },
    { key: 'protected-next', selector: '[data-testid="show-next"]' },
    { key: 'protected-oops', selector: '[data-testid="show-oops"]' },
    { key: 'protected-clear-all', selector: '[data-bar-room="clear-all"] > button' },
    { key: 'protected-blackout', selector: '[data-testid="blackout-button"]' },
  ] as const;
  for (const help of [false, true]) {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const show = await setUpPlaceholderShow(win, { video: false });
      for (const [presentationId, slideIndex] of [
        [show.welcomeId, 0],
        [show.kirtanId, 1],
      ] as const) {
        const result = await win.evaluate(
          ({ presentationId, slideIndex }) =>
            (globalThis as PageGlobals).drashti.engine.dispatch({
              type: 'goLive',
              presentationId,
              slideIndex,
            }),
          { presentationId, slideIndex },
        );
        expect(result.ok).toBe(true);
      }
      if (help) await helpOn(win);
      else await expect(win.getByTestId('help-toggle')).toHaveAttribute('aria-pressed', 'false');
      for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
        await sizeOperatorWindow(app, win, size);
        const where = `${size.width} × ${size.height}, Help ${help ? 'on' : 'off'}`;
        for (const control of controls) {
          const target = win.locator(control.selector);
          await expect(target, `${where}: exactly one ${control.key}`).toHaveCount(1);
          await expect(target, `${where}: visible ${control.key}`).toBeVisible();
          await expect(target, `${where}: enabled ${control.key}`).toBeEnabled();
          expect(
            await target.evaluate((node) => (node as HTMLElement).tabIndex),
            `${where}: native stop ${control.key}`,
          ).toBeGreaterThanOrEqual(0);
          await target.evaluate((node, key) => node.setAttribute('data-focus-keeper-key', key), control.key);
        }
        // Start outside the protected buttons; only real Tab events may reach them.
        await win.getByTestId('help-toggle').focus();
        const reached: string[] = [];
        for (let count = 0; count < 200 && new Set(reached).size < controls.length; count++) {
          await win.keyboard.press('Tab');
          const at = await ringCut(win, 'body');
          if (!at || !controls.some((control) => control.key === at.identity)) continue;
          expect(at.ring, `${where}: ${at.identity} has its at-least-2px native ring`).toBe(true);
          expect(at.cuts, `${where}: ${at.identity} ring is not clipped by more than 0.5px`).toEqual([]);
          reached.push(at.identity);
        }
        expect(
          reached.slice().sort(),
          `${where}: all five literal show controls reached once by native Tab`,
        ).toEqual(controls.map((control) => control.key).sort());
      }
    } finally {
      await app.close();
    }
  }
});

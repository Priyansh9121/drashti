import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { sizeToolWindow } from './tool-window';
import { helpOn } from './help';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { CI_WINDOW, liveColumnToTop, sizeOperatorWindow } from './window-size';
import { EXPECTED_LIVE_TOOLS, opensToolWindow, selectLiveTool, type ExpectedLiveTool } from './live-tools';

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

test('Pro Mode, Stage on with no Stage screen: the status bar’s Turn on Stage, the screens line’s Set up Stage screen… (Screens, then Esc) and its X each leave the keyboard in the status bar, never on the window’s body', async () => {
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
    await expect.poll(() => keyboardAt(win), { message: 'after Turn on Stage' }).toBe('Status');
    expect(await keyboardOn(win)).not.toMatch(/BODY|show control|field/u);
    // Set up Stage screen…: the line goes as Screens opens; Esc closes Screens, and the keyboard comes back to the
    // status bar, where what opened it was (item 18).
    await line.getByTestId('screens-said-set-up-stage').focus();
    await win.keyboard.press('Enter');
    const screens = win.getByRole('dialog', { name: 'Screens' });
    await expect(screens).toBeVisible();
    await expect(line).toHaveCount(0);
    await win.keyboard.press('Escape');
    await expect(screens).toHaveCount(0);
    await expect.poll(() => keyboardAt(win), { message: 'after Screens closed' }).toBe('Status');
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
    await expect.poll(() => keyboardAt(win), { message: 'after the X' }).toBe('Status');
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

/**
 * Where the focused control's ring is cut (item 11): by each part around it that clips what it holds (its overflow not
 * visible) or by the window, by more than half a pixel; with its name, and whether it is in LIVE's column.
 */
const ringCut = (win: Page) =>
  win.evaluate(() => {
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
      live: el.closest('aside[aria-label="Live"]') !== null,
      ring: width >= 2,
      cuts,
    };
  });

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

/** Native DOM order is read only after exact completeness against the independent literal fixture manifest. */
async function liveTabIdentities(
  win: Page,
  tool: (typeof EXPECTED_LIVE_TOOLS)[number],
  help: boolean,
): Promise<string[]> {
  const live = win.getByRole('complementary', { name: 'Live', exact: true });
  const manifest: LiveTabFixtureControl[] = [
    ...LIVE_STILL_TAB_CONTROLS,
    { key: `tool-rail-${tool.id}`, selector: `[data-testid="tool-rail-${tool.id}"]` },
    ...(opensToolWindow(tool.id)
      ? []
      : [
          { key: `group-${tool.id}-toggle`, selector: `[data-testid="group-${tool.id}-toggle"]` },
          ...TOOL_TAB_CONTROLS[tool.id],
        ]),
    ...(help
      ? [
          { key: 'what-is-this-live', selector: '[data-testid="what-is-this-live"]' },
          { key: 'what-is-this-nextback', selector: '[data-testid="what-is-this-nextback"]' },
          ...(opensToolWindow(tool.id)
            ? []
            : [{ key: `what-is-this-${tool.help}`, selector: `[data-testid="what-is-this-${tool.help}"]` }]),
        ]
      : []),
  ];
  const keys = manifest.map((control) => control.key);
  expect(new Set(keys).size, 'literal manifest keys are unique').toBe(keys.length);
  await live.locator('[data-focus-keeper-key]').evaluateAll((controls) => {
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
  // scrollable-region-focusable asks one then); not standing, none. LIVE's own verdict (data-still) is read in the same
  // moment as the stops, so a verdict that settles late cannot split them, and a stop missing or one too many fails.
  await live
    .getByTestId('tool-drawer-scroll')
    .evaluate((el) => el.setAttribute('data-focus-keeper-key', 'tool-drawer-scroll'));
  const { ordered, standing } = await live.evaluate((column) => ({
    standing: column.dataset['still'] === 'true',
    ordered: [
      ...column.querySelectorAll<HTMLElement>(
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
  }));
  const expected = [
    ...manifest.filter((control) => !control.disabled).map((control) => control.key),
    ...(standing ? ['tool-drawer-scroll'] : []),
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
        const toolPage = await selectLiveTool(win, tool.id);
        if (help) await helpOn(win);
        const live = win.getByRole('complementary', { name: 'Live', exact: true });
        if (opensToolWindow(tool.id)) {
          const toggle = toolPage.getByTestId('help-toggle');
          if ((await toggle.getAttribute('aria-pressed')) !== String(help)) await toggle.click();
          const manifest: LiveTabFixtureControl[] = [
            ...TOOL_TAB_CONTROLS[tool.id],
            { key: 'help-toggle', selector: '[data-testid="help-toggle"]' },
            ...(help
              ? [{ key: `what-is-this-${tool.help}`, selector: `[data-testid="what-is-this-${tool.help}"]` }]
              : []),
          ];
          for (const control of manifest) {
            const target = toolPage.locator(control.selector);
            await expect(target).toHaveCount(1);
            await expect(target).toBeVisible();
            if (control.disabled) await expect(target).toBeDisabled();
            else await expect(target).toBeEnabled();
            await target.evaluate(
              (node, key) => node.setAttribute('data-focus-keeper-key', key),
              control.key,
            );
          }
          const identities = await toolPage
            .getByRole('main')
            .evaluate((root) =>
              [...root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')]
                .filter(
                  (node) =>
                    node.tabIndex >= 0 &&
                    !node.matches(':disabled') &&
                    !node.closest('[inert], [hidden]') &&
                    node.getClientRects().length > 0 &&
                    getComputedStyle(node).visibility === 'visible',
                )
                .map(
                  (node) => node.dataset['focusKeeperKey'] ?? `UNEXPECTED:${node.outerHTML.slice(0, 200)}`,
                ),
            );
          expect([...identities].sort()).toEqual(
            manifest
              .filter((control) => !control.disabled)
              .map((control) => control.key)
              .sort(),
          );
          for (const size of [{ width: 400, height: 360 }, CI_WINDOW, { width: 1410, height: 900 }]) {
            await sizeToolWindow(app, tool.id, size);
            await toolPage.getByRole('main').evaluate((root) => {
              root.tabIndex = -1;
              root.focus();
            });
            const reached: string[] = [];
            for (const identity of identities) {
              await toolPage.keyboard.press('Tab');
              const at = await ringCut(toolPage);
              expect(at?.identity).toBe(identity);
              expect(at?.ring, `${tool.name}: native 2px focus ring`).toBe(true);
              expect(at?.cuts, `${tool.name}: native ring never clipped over 0.5px`).toEqual([]);
              reached.push(at?.identity ?? 'MISSING');
            }
            expect(reached).toEqual(identities);
          }
          await win.bringToFront();
        }
        for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
          await sizeOperatorWindow(app, win, size);
          await liveColumnToTop(live);
          await live.getByTestId(`tool-rail-${tool.id}`).focus();
          const where = `${tool.name}, ${String(size.width)} × ${String(size.height)}`;
          const expected = await liveTabIdentities(win, tool, help);
          expect(
            expected.filter((id) => id.startsWith('tool-rail-')),
            `${where}: one toolbar Tab stop`,
          ).toHaveLength(1);
          if (opensToolWindow(tool.id)) expect(expected.filter((id) => id.startsWith('group-'))).toEqual([]);
          else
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
            const at = await ringCut(win);
            if (!at) continue;
            if (!at.live) {
              if (reached.length > 0) break;
              continue;
            }
            reached.push(at.identity);
            expect(at.ring, `${where}: ${at.name} shows its at-least-2px ring`).toBe(true);
            if (at.cuts.length > 0) cut.push(`${at.name}: ${at.cuts.join(', ')}`);
          }
          expect(reached, `${where}: exact complete LIVE + selected-body Tab identities`).toEqual(expected);
          expect(cut, `${where}: no ring is clipped by more than0.5px`).toEqual([]);

          // Arrow traversal visits every literal identity separately, so one Tab stop never drops rail coverage.
          await win.getByTestId('tool-rail-audio').focus();
          await win.keyboard.press('Home');
          for (const [index, item] of EXPECTED_LIVE_TOOLS.entries()) {
            await expect(win.getByTestId(`tool-rail-${item.id}`)).toBeFocused();
            const at = await ringCut(win);
            expect(at?.identity).toBe(`tool-rail-${item.id}`);
            expect(at?.ring, `${where}: ${item.name}'s ring`).toBe(true);
            expect(at?.cuts, `${where}: ${item.name}'s full ring`).toEqual([]);
            if (index < EXPECTED_LIVE_TOOLS.length - 1) await win.keyboard.press('ArrowDown');
          }
          await win.keyboard.press('Home');
          await expect(win.getByTestId('tool-rail-audio')).toBeFocused();
          await win.keyboard.press('End');
          await expect(win.getByTestId('tool-rail-osc')).toBeFocused();
          if (opensToolWindow(tool.id)) {
            await expect(live.getByTestId(`tool-rail-${tool.id}`)).toHaveAttribute('aria-expanded', 'false');
            await expect(win.locator('[data-tool-body]')).toHaveCount(0);
            await expect(win.locator('[data-tool-slot]:not([hidden])')).toHaveCount(0);
            await expect(
              toolPage.getByRole('main', {
                name: tool.id === 'messages' ? 'Messages window' : 'Timers window',
              }),
            ).toBeVisible();
          } else
            await expect(live.getByTestId(`tool-rail-${tool.id}`)).toHaveAttribute('aria-expanded', 'true');
        }
      } finally {
        await app.close();
      }
    });

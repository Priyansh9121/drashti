import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchApp, letTimePass, operatorPage, operatorReady, slidesOf } from './helpers';
import {
  EXPECTED_LIVE_TOOLS,
  selectLiveTool,
  launchRailComponents,
  type ExpectedLiveTool,
  type RailComponentGlobals,
} from './live-tools';
import { helpOn } from './help';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { expectTopBarFold } from './top-bar-fold';
import { bubble, openChatSection, operatorSays } from './chat-people';

/*
 * alpha.29: Pro opens in the Console arrangement (68105b6ba), whose tools are chips in the top bar, one horizontal
 * toolbar (ToolRail.tsx PlacedToolRail, placement 'topbar'; 2d2aa5976, eb8aa9072, 4dd45994e; BUILD-SPEC.md §2 A,
 * "tools: top bar"), each tool's panel in the open tool's place under LIVE. Where the top bar has no room for its live
 * status beside them it folds its last tools into More (`tool-more`, its menu `tool-more-menu`; tool-rail-layout.ts),
 * as many as it measures (top-bar-fold.ts; the lead's rulings of 16 Dec 2026, in place of BUILD-SPEC.md §2's "At 1024
 * px, QR, MIDI and OSC fold into More" and 0f80bde1a's 1280 px; ./top-bar-fold.ts checks it). The shared live-tools.ts
 * reads the same (expectProToolInventory: the toolbar where the arrangement places it, 5b1240a0c4, with the measured
 * fold; selectLiveTool: a folded tool reached through More, 45dd54aa3); these local equals check it here as well. CI's
 * window pins that the top bar folds there.
 */

/** The place a node lies in the arranged grid. */
const placeOf = (node: Locator) =>
  node.evaluate((el) => el.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null);

/**
 * Pro's ten tools in the top bar's toolbar, in order, those it folds after them in More's menu (`folded`, where pinned),
 * and one Tab stop in the toolbar.
 */
async function expectTopBarTools(win: Page, folded: readonly string[] | null): Promise<void> {
  const bar = win.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(bar).toBeVisible();
  await expect(bar).toHaveAttribute('aria-orientation', 'horizontal');
  expect(await placeOf(bar), 'the tools in the top bar').toBe('top');
  const ids = (scope: Locator) =>
    scope
      .locator('[data-testid^="tool-rail-"]')
      .evaluateAll((all) => all.map((el) => el.getAttribute('data-testid')));
  const read = async () => {
    const inBar = await ids(bar);
    const inMore = await ids(win.getByTestId('tool-more-menu'));
    return { all: [...inBar, ...inMore], ...(folded === null ? {} : { inMore }) };
  };
  await expect.poll(read).toEqual({
    all: EXPECTED_LIVE_TOOLS.map((tool) => `tool-rail-${tool.id}`),
    ...(folded === null ? {} : { inMore: folded }),
  });
  await expect(bar.locator('button[tabindex="0"]')).toHaveCount(1);
}

/** Press a tool's trigger as the operator does: its chip, or More and then its item where the top bar folds it. */
async function pressTool(win: Page, id: ExpectedLiveTool): Promise<void> {
  const trigger = win.getByTestId(`tool-rail-${id}`);
  if (!(await trigger.isVisible())) await win.getByTestId('tool-more').click();
  await trigger.click();
}

/** selectLiveTool, its trigger reached through More where the top bar folds it; More's menu closed again after. */
async function chooseTool(win: Page, id: ExpectedLiveTool): Promise<Page> {
  const trigger = win.getByTestId(`tool-rail-${id}`);
  const more = win.getByTestId('tool-more');
  if (!(await trigger.isVisible())) await more.click();
  const page = await selectLiveTool(win, id);
  if ((await more.count()) === 1 && (await more.getAttribute('aria-expanded')) === 'true') await more.click();
  await expect(win.getByTestId('tool-more-menu')).toBeHidden();
  return page;
}

// Current-product red: these assertions target the production operator window, never an injected fixture UI.
// Ten since Picture in Picture became the top bar's alone in Pro Mode (the owner, 11 Dec 2026 ~18:27: "remove picture in picture from right side. only keep on top.").
test('Pro has ten real tools in the top bar with one dock body or a separate native window after every switch', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    // The top bar folds its last tools into More at CI's window, more than one, as many as it measures.
    const folded = await expectTopBarFold(win, 'CI’s window');
    expect(folded.length, 'tools folded into More at CI’s window').toBeGreaterThan(1);
    await expectTopBarTools(
      win,
      folded.map((id) => `tool-rail-${id}`),
    );
    await expect(win.locator('[data-tool-slot]:not([hidden])')).toHaveCount(0);
    for (const tool of EXPECTED_LIVE_TOOLS) {
      await chooseTool(win, tool.id);
      await expect(win.getByTestId('show-next')).toBeInViewport({ ratio: 1 });
    }
    await pressTool(win, 'osc');
    await expect(win.locator('[data-tool-slot]:not([hidden])')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

/*
 * alpha.29 (lead-approved, 16 Dec (847a5be00: a fold makes no exit; fold.ts:57/354)): the operator window's motion is
 * the operator motion owner's (operator-bindings.ts, installed by main.tsx), so newMotionNow() is null (fold.ts:57) and
 * pressFold returns before any leave() (fold.ts:354): a header fold makes no exit at all, neither alpha.28's
 * `data-leaving-host` copy nor the owner's paint-only ghost (`data-operator-motion-paint`, made only through
 * leaveOperatorPaint). Where alpha.28 required exactly the fold's own copy, alive until the next press and gone after
 * it, the same press now makes no new node of either kind (by identity, before and after it, in the same browser task),
 * QR code then opens from the race's own press, the three unrelated exits are kept, and none is left anywhere after.
 * Both motions run, with the graphics chip and a quiet show, so alpha.28's fold would have moved.
 */
for (const motion of ['calm', 'lively'] as const)
  test(`${motion}: header fold then immediate different top-bar tool: the fold makes no exit, QR code opens, every unrelated exit kept`, async () => {
    // Folds animate only with a graphics chip (motion.ts), and CI's Windows runner reports none, so the chip is chosen
    // here as motionlooks.spec.ts and motionpanels.spec.ts choose it; the data-chip check below proves it took.
    const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1410, height: 900 });
      // 1410 lies where the fold is the owner's open question: the ten in order, the toolbar's and More's together.
      await expectTopBarTools(win, null);
      expect(
        await win.evaluate(
          (value) => (globalThis as PageGlobals).drashti.appearance.setMotion(value),
          motion,
        ),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
      await expect(win.locator('html')).toHaveAttribute('data-opened', '');
      await selectLiveTool(win, 'video-inputs');
      // QR code's trigger in sight as the operator reaches it: its chip, or More's item where the top bar folds it.
      const qr = win.getByTestId('tool-rail-qr-code');
      if (!(await qr.isVisible())) await win.getByTestId('tool-more').click();
      await expect(qr).toBeVisible();
      await letTimePass(win, 900, 'the show quiet past the fold guard, where alpha.28’s fold would move');

      // Both activations use real mounted production controls in one browser task, before an exit can time out.
      // The inert pop/dialog/other-fold nodes are ownership negative controls, not native popup-animation evidence.
      const race = await win.evaluate(() => {
        const header = document.querySelector<HTMLButtonElement>('[data-testid="group-video-inputs-toggle"]');
        // The tool after Video inputs: QR code since Picture in Picture became the top bar's alone in Pro Mode (the
        // owner, 11 Dec 2026: "only keep on top"), a panel root as Picture in Picture's was.
        const next = document.querySelector<HTMLButtonElement>('[data-testid="tool-rail-qr-code"]');
        if (!header || !next) throw new Error('Both production controls are required for the race');
        const unrelated = ['pop', 'dialog', 'fold'].map((kind) => {
          const node = document.createElement('div');
          node.dataset['leavingHost'] = kind;
          node.dataset['railNegativeControl'] = '';
          node.inert = true;
          node.setAttribute('aria-hidden', 'true');
          node.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px';
          document.body.append(node);
          return node;
        });
        try {
          // Every exit there can be: alpha.28's copy and the operator motion owner's paint (its ghost among them).
          const exits = '[data-leaving-host], [data-operator-motion-paint]';
          const before = new Set(document.querySelectorAll(exits));
          const expandedBefore = header.getAttribute('aria-expanded');
          header.click();
          const own = [...document.querySelectorAll<HTMLElement>(exits)].filter((node) => !before.has(node));
          const created = own.map((node) =>
            node.dataset['leavingHost'] === undefined
              ? `paint ${node.dataset['operatorMotionPaint'] ?? ''}`
              : `leaving ${node.dataset['leavingHost']}`,
          );
          next.click();
          return {
            expandedBefore,
            created,
            ownedRemaining: own.filter((node) => node.isConnected).length,
            unrelatedPreserved: unrelated.map((node) => node.isConnected),
          };
        } finally {
          for (const node of unrelated) node.remove();
        }
      });
      expect(race.expandedBefore, 'Video inputs open as its header is pressed').toBe('true');
      expect(race.created, 'the header fold makes no exit: no copy, no paint').toEqual([]);
      expect(race.ownedRemaining).toBe(0);
      expect(race.unrelatedPreserved).toEqual([true, true, true]);
      // QR code opened by the race's own press; selectLiveTool then finds it open and checks its body.
      await expect(win.getByTestId('tool-rail-qr-code')).toHaveAttribute('aria-expanded', 'true');
      await chooseTool(win, 'qr-code');
      await expect(win.locator('[data-leaving-host]'), 'no exit copy left anywhere').toHaveCount(0);
      for (const id of ['show-next', 'show-back']) {
        const control = win.getByTestId(id);
        await expect(control).toBeInViewport({ ratio: 1 });
        expect(
          await control.evaluate((node) => {
            const box = node.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return hit !== null && node.contains(hit);
          }),
        ).toBe(true);
      }
    } finally {
      await app.close();
    }
  });

/** Identity accounting catches added leaks and missing persistent listeners; final unmount checks all motion cleanup. */
async function expectRailListenersClean(win: Page): Promise<void> {
  const empty = { addedKeys: 0, missingKeys: 0, addedFocus: 0, missingFocus: 0 };
  expect(await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.listeners())).toEqual(
    empty,
  );
  await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.unmount());
  await expect
    .poll(() => win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.listeners(true)))
    .toEqual(empty);
}

// These mount the real components in a separate hidden native window. They do not certify App/Panel wiring.
test('isolated components: actual nested Dialog cleanup restores focus before queued body replacement', async () => {
  const { app, win } = await launchRailComponents(test.info());
  try {
    await win.locator('#open-audio').click();
    await expect(win.locator('#outer-field-audio')).toBeFocused();
    await win.locator('#nested-audio').click();
    await expect(win.locator('#inner-field-audio')).toBeFocused();
    expect(
      await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.request('chat')),
    ).toBe('queued');
    await win.keyboard.press('Escape');
    await expect(win.getByTestId('component-inner')).toHaveCount(0);
    await expect(win.locator('#nested-audio')).toBeFocused();
    const first = await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.samples());
    expect(first).toEqual([
      { modal: true, activeId: 'nested-audio', keyTraps: 1, topTraps: 0, bodies: ['audio'] },
    ]);
    expect(await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.selected())).toBe(
      'audio',
    );
    await win.keyboard.press('Escape');
    await expect(win.getByTestId('component-outer')).toHaveCount(0);
    await expect(win.locator('[data-component-body="chat"]')).toHaveCount(1);
    await expect(win.locator('[data-component-body="audio"]')).toHaveCount(0);
    const samples = await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.samples());
    expect(samples).toHaveLength(2);
    expect(samples[1]).toEqual({
      modal: false,
      activeId: 'open-audio',
      keyTraps: 0,
      topTraps: 0,
      bodies: ['audio'],
    });
    await expect(win.getByTestId('tool-rail-audio')).toBeFocused();
    expect(
      await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.bodyMounts()),
    ).toEqual({ mounted: ['audio', 'chat'], unmounted: ['audio'] });
    await expectRailListenersClean(win);
  } finally {
    await app.close();
  }
});

test('isolated components: on-top Dialog retains focus while a non-held portal closes', async () => {
  const { app, win } = await launchRailComponents(test.info());
  try {
    await win.locator('#top-audio').click();
    await expect(win.locator('#outer-field-audio')).toBeFocused();
    await win.locator('#nested-audio').click();
    await expect(win.getByTestId('component-inner')).toBeVisible();
    await expect(win.locator('#nested-audio')).toBeFocused();
    expect(
      await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.request('chat')),
    ).toBe('queued');
    await win.locator('#under-close-audio').click();
    await expect(win.getByTestId('component-inner')).toHaveCount(0);
    expect(await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.samples())).toEqual(
      [],
    );
    await expect(win.locator('#under-close-audio')).toBeFocused();
    await win.keyboard.press('Escape');
    await expect(win.locator('[data-component-body="chat"]')).toHaveCount(1);
    expect(await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.samples())).toEqual([
      { modal: false, activeId: 'top-audio', keyTraps: 0, topTraps: 0, bodies: ['audio'] },
    ]);
    await expectRailListenersClean(win);
  } finally {
    await app.close();
  }
});

test('isolated components: real body-owned Menu portal gives focus to a persistent trigger before body removal', async () => {
  const { app, win } = await launchRailComponents(test.info());
  try {
    await win.getByRole('button', { name: 'Placeholder menu audio', exact: true }).click();
    await expect(win.getByRole('menu')).toBeVisible();
    await expect(win.getByRole('menuitem', { name: 'Placeholder choice' })).toBeFocused();
    expect(
      await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.request('chat')),
    ).toBe('applied');
    await expect(win.getByRole('menu')).toHaveCount(0);
    await expect(win.locator('[data-component-body="audio"]')).toHaveCount(0);
    await expect(win.locator('[data-component-body="chat"]')).toHaveCount(1);
    await expect(win.getByTestId('tool-rail-audio')).toBeFocused();
    expect(
      await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.bodyMounts()),
    ).toEqual({ mounted: ['audio', 'chat'], unmounted: ['audio'] });
  } finally {
    await app.close();
  }
});

test('actual mode changes hand owned field, Help, Menu and Dialog focus to the incoming rail without changing the show', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    for (const feature of ['chat', 'timers'] as const)
      expect(
        await win.evaluate(
          (id) => (globalThis as PageGlobals).drashti.app.setSimpleFeature(id, true),
          feature,
        ),
      ).toMatchObject({ ok: true });
    const before = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state,
    );
    const mode = async (next: 'pro' | 'simple', focus: string) => {
      expect(
        await win.evaluate((value) => (globalThis as PageGlobals).drashti.app.setMode(value), next),
      ).toMatchObject({ ok: true, mode: next });
      await expect(win.getByTestId('simple-mode')).toHaveCount(next === 'simple' ? 1 : 0);
      await expect(win.getByTestId(`tool-rail-${focus}`)).toBeFocused();
      await expect(win.locator('[data-tool-body]')).toHaveCount(1);
    };
    await selectLiveTool(win, 'chat');
    await win.getByTestId('chat-text-box').fill('Placeholder mode draft');
    await mode('simple', 'chat');
    await expect(win.getByTestId('tool-rail-audio')).toHaveAttribute('aria-expanded', 'true');
    await expect(win.getByTestId('chat-contents')).toHaveCount(0);
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('chat-text-box')).toHaveValue('Placeholder mode draft');
    await win.getByTestId('chat-text-box').focus();
    await mode('pro', 'chat');
    await expect(win.getByTestId('chat-text-box')).toHaveValue('Placeholder mode draft');

    // Timers is on the side again (alpha.28 UI P11, the owner's "Messages and Timers on the side"), so its ? is the
    // operator window's and a mode change hands its focus to the incoming rail's Timers, as before alpha.27's windows.
    await helpOn(win);
    await selectLiveTool(win, 'timers');
    await win.getByTestId('what-is-this-timers').click();
    await expect(
      win.getByTestId('what-is-this').getByRole('button', { name: 'Got it', exact: true }),
    ).toBeFocused();
    await mode('simple', 'timers');
    await expect(win.getByTestId('what-is-this')).toHaveCount(0);
    await mode('pro', 'timers');
    await expect(win.getByTestId('what-is-this-timers')).toHaveAttribute('aria-expanded', 'false');
    await expect(win.getByTestId('what-is-this')).toHaveCount(0);

    await selectLiveTool(win, 'audio');
    await win.getByTestId('audio-add').click();
    await expect(win.getByRole('menu').getByRole('menuitem').first()).toBeFocused();
    await mode('simple', 'audio');
    await expect(win.getByRole('menu')).toHaveCount(0);
    await mode('pro', 'audio');
    await expect(win.getByRole('menu')).toHaveCount(0);

    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.chat.send('Placeholder mode message')),
    ).toMatchObject({ ok: true });
    await selectLiveTool(win, 'chat');
    await win.getByTestId('chat-clear').click();
    const dialog = win.getByTestId('chat-clear-confirm');
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    await mode('simple', 'chat');
    await expect(dialog).toHaveCount(0);
    await mode('pro', 'chat');
    await expect(dialog).toHaveCount(0);
    expect(
      await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.chat.view()).messages.filter(
            (message) => message.text === 'Placeholder mode message',
          ).length,
      ),
    ).toBe(1);
    expect(
      await win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state),
    ).toEqual(before);
  } finally {
    await app.close();
  }
});

// 'legacy fixture calibration uses actual Columns and LiveColumn at the captured production geometry' is retired
// (lead-approved supersede, 16 Dec), with the legacy fixture it calibrated (live-tools.ts mountLegacyLiveTools): Pro
// mounts no Columns/LiveColumn to calibrate against since d10581c36, and the fold motions the fixture served are
// stopped by 847a5be00's operator motion (fold.ts:57, :354).

test('rail keys keep Space as real Next and a running timer survives body switches with fixed LIVE controls', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(0).click();
    await expect(win.getByTestId('live-text')).toContainText(`${KIRTAN} · slide 1 of 5`);
    const state = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);
    // LIVE's block is the arranged LIVE in the grid's live slot (`arrangement-live`, where LiveColumn's `live-still`
    // stood in Pro until d10581c36; BUILD-SPEC.md §2 A).
    expect(await placeOf(win.getByTestId('arrangement-live'))).toBe('live');
    const controls = () =>
      win.evaluate(() =>
        Object.fromEntries(
          ['arrangement-live', 'show-next', 'show-back'].map((id) => {
            const node = document.querySelector(`[data-testid="${id}"]`);
            if (!node) throw new Error('Every actual fixed LIVE control is required');
            const { x, y, width, height } = node.getBoundingClientRect();
            return [id, { x, y, width, height }];
          }),
        ),
      );
    const before = await state();
    const fixed = await controls();
    const audio = win.getByTestId('tool-rail-audio');
    await audio.focus();
    await win.keyboard.press('ArrowDown');
    await expect(win.getByTestId('tool-rail-stage')).toBeFocused();
    await expect(win.locator('[data-tool-body]')).toHaveCount(0);
    // The toolbar's last item at CI's window is More, which holds the top bar's last tools (top-bar-fold.ts; ToolRail.tsx
    // walks the chips, then More); from it the walk goes round to Audio. Down on More opens its menu, as a menu button
    // does (388b23aa8), so the walk goes on along the top bar with Right (tool-rail-layout.ts toolRailKey).
    await win.keyboard.press('End');
    await expect(win.getByTestId('tool-more')).toBeFocused();
    await win.keyboard.press('ArrowRight');
    await expect(audio).toBeFocused();
    expect(await state()).toEqual(before);
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('music-panel')).toBeVisible();
    expect(await state()).toEqual(before);
    expect(await controls()).toEqual(fixed);
    await win.keyboard.press('Space');
    await expect(win.getByTestId('live-text')).toContainText(`${KIRTAN} · slide 2 of 5`);
    await expect(audio).toHaveAttribute('aria-expanded', 'true');
    await win.keyboard.press('Escape');
    await expect(audio).toHaveAttribute('aria-expanded', 'true');
    const timers = await selectLiveTool(win, 'timers');
    await timers
      .getByTestId('timer-row')
      .filter({ hasText: 'Sabha starts in' })
      .getByRole('button', { name: 'Start', exact: true })
      .click();
    // The running timer's status is in its own button since alpha.28 (ui29 P4c), not a fixed line above the tools: the
    // grid scrolls in the dock's box to show a later tool, and the mark goes with its button, never moving within it.
    const status = win.getByTestId('tool-status-timers');
    await expect(status).toHaveAttribute('data-tool-status', 'running');
    const inItsButton = () =>
      status.evaluate((mark) => {
        const button = mark.closest('[data-testid="tool-rail-timers"]');
        if (!button) throw new Error('The timer status mark is in the Timers button');
        const own = mark.getBoundingClientRect();
        const box = button.getBoundingClientRect();
        return {
          x: own.x - box.x,
          y: own.y - box.y,
          width: own.width,
          height: own.height,
          inside:
            own.left >= box.left && own.right <= box.right && own.top >= box.top && own.bottom <= box.bottom,
        };
      });
    const statusBox = await inItsButton();
    expect(statusBox.inside).toBe(true);
    const running = await state();
    const liveWithTimer = await controls();
    for (const id of ['qr-code', 'midi', 'osc'] as const) {
      await chooseTool(win, id);
      await expect(win.getByTestId('timer-row')).toHaveCount(0);
      await expect(status).toHaveAttribute('data-tool-status', 'running');
      expect(await inItsButton()).toEqual(statusBox);
      expect(await controls()).toEqual(liveWithTimer);
      expect(await state()).toEqual(running);
    }
    // A press on the mark is a press on its button: Timers opens, on the side again (alpha.28 UI P11; alpha.27 opened
    // it in its own window), its timer still running there.
    await status.click();
    await expect(win.getByTestId('tool-rail-timers')).toHaveAttribute('aria-expanded', 'true');
    await expect(
      timers
        .getByTestId('timer-row')
        .filter({ hasText: 'Sabha starts in' })
        .getByRole('button', { name: 'Pause', exact: true }),
    ).toBeVisible();
    expect(await state()).toEqual(running);
  } finally {
    await app.close();
  }
});

/** LIVE's three scrollers drawing their bars as Windows does (11 px, taking room), as a25-ui1-depth-targets draws them. */
const WINDOWS_BARS = `
  :is([data-testid="live-scroll"], [data-testid="live-rest"], [data-testid="tool-drawer-scroll"]) { scrollbar-width: auto; scrollbar-color: auto; }
  :is([data-testid="live-scroll"], [data-testid="live-rest"], [data-testid="tool-drawer-scroll"])::-webkit-scrollbar { width: 11px; }
  :is([data-testid="live-scroll"], [data-testid="live-rest"], [data-testid="tool-drawer-scroll"])::-webkit-scrollbar-track { background: var(--color-panel); }
  :is([data-testid="live-scroll"], [data-testid="live-rest"], [data-testid="tool-drawer-scroll"])::-webkit-scrollbar-thumb { background: var(--color-field); }`;

/*
 * The case above's buttons, where the system draws a scrollbar that takes room (GA28 rehearsal 2, Windows: the Timers
 * mark 277 px into its button for 129, every button gone from two a row to one once a taller panel opened). The tools'
 * box is a container, two a row from 21rem (tool-accordion.ts); it lies in the box the open panel scrolls in, so a
 * bar taking room as a panel overflows narrowed it, and at 1024 × 645 so did one on LIVE's room above it (live-rest,
 * as MIDI's and OSC's panels overflow it). Mac draws its bars over the content, so here LIVE's three scrollers draw
 * theirs as Windows does (11 px, as a25-ui1-depth-targets draws them). Each keeps a bar's room whether it overflows or
 * not (LiveColumn.tsx, ToolDock.tsx), so every tool opened leaves the tools' box and each button as they were, at
 * CI's window, and at least one panel overflows.
 *
 * alpha.29: the tools' box is the top bar's toolbar, apart from the box the open panel scrolls in (that box,
 * `tool-drawer-scroll`, in the open tool's place under LIVE: BUILD-SPEC.md §2 A; eb8aa9072), so the same reads are taken
 * of the toolbar and its buttons, as a taller panel draws its bar in its own box.
 */
test('a taller panel never moves the tools: with a scrollbar that takes room, their box and buttons stay as they were at CI’s window', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.addStyleTag({ content: WINDOWS_BARS });
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await setUpPlaceholderShow(win);
    const tools = win.getByRole('toolbar', { name: 'Tools', exact: true });
    expect(await placeOf(tools), 'the tools in the top bar').toBe('top');
    const read = () =>
      tools.evaluate((bar) => {
        const scroll = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
        const buttons = [...bar.querySelectorAll<HTMLElement>('[data-testid^="tool-rail-"]')];
        if (!scroll || scroll.contains(bar) || buttons.length === 0)
          throw new Error('The tools are in their box');
        return {
          box: bar.clientWidth,
          buttons: buttons.map(
            (b) => `${b.dataset['testid'] ?? ''} ${String(b.getBoundingClientRect().width)}`,
          ),
          overflows: scroll.scrollHeight > scroll.clientHeight,
        };
      });
    const opened: boolean[] = [];
    await selectLiveTool(win, 'timers');
    const first = await read();
    opened.push(first.overflows);
    for (const id of ['qr-code', 'midi', 'osc'] as const) {
      await chooseTool(win, id);
      const now = await read();
      opened.push(now.overflows);
      expect({ box: now.box, buttons: now.buttons }, `${id} open, as with Timers open`).toEqual({
        box: first.box,
        buttons: first.buttons,
      });
    }
    expect(opened, 'a panel overflows the box, so its bar is drawn').toContain(true);
  } finally {
    await app.close();
  }
});

/*
 * The same bars (GA28b, CI Windows: look-depth :563 read the tools' right edge 10 px inside LIVE's picture's). The tools'
 * scroll box lines up with LIVE's picture at both edges whatever opens: LIVE's room keeps no bar's room of its own, and
 * never draws a bar, as it never scrolls. What a panel keeps for screen readers alone (.sr-only, positioned) stays in
 * the box the panel scrolls in (tool-drawer-scroll), never past LIVE's room (MIDI's and OSC's reached 31 px past it at
 * CI's window, so LIVE's room scrolled and drew a bar that moved the tools, a25-rail-drawer's case above).
 *
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE)): Pro mounts no LiveColumn (d10581c36; SimpleApp.tsx alone keeps it).
 * LIVE's scroller and LIVE's room (live-scroll, live-rest) are the arranged grid's live slot and, under it, the open
 * tool's slot (ArrangementGrid.tsx; 2d2aa5976, eb8aa9072; BUILD-SPEC.md §2 A, "right: LIVE, open tool, Sound desk"),
 * so the same 11 px bars are drawn on those slots too (ARRANGED_BARS). The tools' box (tool-drawer-scroll) lies in the
 * tool slot across the right column, as LIVE's slot does, while LIVE's picture keeps LIVE's own sides inside that slot
 * (arrangement-live.css), so the edges the box lines up with are LIVE's slot's: at both (the same 0.5 px), its top on
 * LIVE's foot within ±1 px, as a28-ui-tools (13f6bd24a) reads the open tool's place. LIVE's room is the tool slot
 * (live-rest → the tool slot, the lead's accepted equal), which never scrolls. QR code, MIDI and OSC are reached
 * through More at CI's window (chooseTool; BUILD-SPEC.md §2, 0f80bde1a).
 */
const ARRANGED_BARS = WINDOWS_BARS.replaceAll(
  '[data-testid="live-scroll"]',
  '[data-arrangement-slot="live"]',
).replaceAll('[data-testid="live-rest"]', '[data-arrangement-slot="tool"]');

test('with a scrollbar that takes room, the tools’ box lines up with LIVE’s slot and LIVE’s room never scrolls, whatever opens, at CI’s window', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.addStyleTag({ content: WINDOWS_BARS });
    await win.addStyleTag({ content: ARRANGED_BARS });
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await setUpPlaceholderShow(win);
    for (const id of ['timers', 'qr-code', 'midi', 'osc', 'chat'] as const) {
      await chooseTool(win, id);
      const read = await win.evaluate(() => {
        const one = (selector: string) => {
          const all = document.querySelectorAll<HTMLElement>(selector);
          if (all.length !== 1 || !all[0]) throw new Error(`Exactly one ${selector}`);
          return all[0];
        };
        const live = one('[data-arrangement-slot="live"]').getBoundingClientRect();
        const box = one('[data-testid="tool-drawer-scroll"]');
        const tools = box.getBoundingClientRect();
        const room = one('[data-arrangement-slot="tool"]');
        return {
          place: box.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null,
          edges: [tools.left - live.left, live.right - tools.right],
          foot: tools.top - live.bottom,
          over: room.scrollHeight - room.clientHeight,
        };
      });
      expect(read.place, `${id} open: the tools’ box in the open tool’s slot under LIVE`).toBe('tool');
      expect(
        read.edges.map((edge) => Math.abs(edge) <= 0.5),
        `${id} open: the tools’ box at LIVE’s slot’s edges (${read.edges.join(', ')} px)`,
      ).toEqual([true, true]);
      expect(read.foot, `${id} open: the tools’ box on LIVE’s foot`).toBeGreaterThanOrEqual(-1);
      expect(read.foot, `${id} open: the tools’ box on LIVE’s foot`).toBeLessThanOrEqual(1);
      expect(read.over, `${id} open: LIVE’s room never scrolls`).toBeLessThanOrEqual(0);
    }
  } finally {
    await app.close();
  }
});

/*
 * Chat chosen in the rail in a short window (alpha.26: ui3-help-rail's residual, ruled required by the lead), measured
 * again for alpha.28's UI (ui29 P4e): below 700 px tall an open tool panel scrolls in its own room under LIVE, the
 * column never scrolls and LIVE never moves (the owner's "Compact LIVE block" and the lead's ruling). Until then,
 * wherever the drawer was shorter than the messages, LIVE stopped standing and the whole column scrolled (live-stand.ts,
 * wholeNeeds). Now LIVE stands, its picture where it was, the messages are no taller than the drawer (ChatSection.tsx),
 * so seen whole in it once scrolled to, and the operator's newest message is in sight without scrolling, as
 * chat-safety.spec.ts checks. The two sizes are short windows: CI Windows' unsized 1008 × 681, and 1280 × 690. Since
 * alpha.28 (ui29 P4c, the owner's design) each tool's status is in its own button, so nothing stands over the messages
 * in the room but its own edges (checked here too). The messages' box is one height, however many messages it holds,
 * so it is the window's height that decides, not their number. The operator may send five messages at once
 * (CHAT_RATE's burst), so each is long enough to wrap, and five more than fill the box.
 *
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE)): Chat is chosen by its chip in the top bar (2d2aa5976, eb8aa9072,
 * 4dd45994e) and opens in the open tool's slot under LIVE, its panel scrolling in its own box there
 * (`tool-drawer-scroll`, the drawer). Pro mounts no LiveColumn (d10581c36), so "LIVE stands" (alpha.28's `data-still`)
 * is the lead's accepted equal (expectLiveStands): the live slot whole and unscrolled, the arranged LIVE in it
 * unscrolled, its picture whole in the window; "LIVE never moves" is LIVE's, its picture's, Back's, Next's and the Sound
 * desk's boxes as they were (standingBoxes; the picture's box is the one checked before), and no scroll of the live
 * slot or of LIVE is heard as the messages come and are scrolled to.
 */
const LIVE_SLOT = '[data-arrangement-slot="live"]';

/** Pro's "LIVE stands" since alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE)), where alpha.28 read `data-still` true. */
async function expectLiveStands(win: Page, why: string): Promise<void> {
  await expect
    .poll(
      () =>
        win.locator(LIVE_SLOT).evaluate((slot) => {
          const live = slot.querySelector('[data-testid="arrangement-live"]');
          if (!live) throw new Error('No arranged LIVE in the live slot');
          return {
            whole: slot.scrollHeight <= slot.clientHeight,
            slot: slot.scrollTop,
            live: live.scrollTop,
          };
        }),
      { message: why },
    )
    .toEqual({ whole: true, slot: 0, live: 0 });
  await expect(win.locator(LIVE_SLOT).getByTestId('live-preview'), why).toBeInViewport({ ratio: 1 });
}

/** What stands with LIVE (the same ruling): the arranged LIVE, its picture, Back and Next, and the Sound desk's slot. */
const STANDING = {
  live: `${LIVE_SLOT} [data-testid="arrangement-live"]`,
  picture: `${LIVE_SLOT} [data-testid="live-preview"]`,
  back: `${LIVE_SLOT} [data-testid="show-back"]`,
  next: `${LIVE_SLOT} [data-testid="show-next"]`,
  desk: '[data-arrangement-slot="desk"]',
} as const;

/** Where each of STANDING is now, by its name. */
const standingBoxes = (win: Page) =>
  win.evaluate(
    (parts) =>
      Object.fromEntries(
        Object.entries(parts).map(([name, selector]) => {
          const all = document.querySelectorAll(selector);
          if (all.length !== 1 || !all[0]) throw new Error(`Exactly one ${selector}`);
          const { x, y, width, height } = all[0].getBoundingClientRect();
          return [name, { x, y, width, height }];
        }),
      ),
    STANDING,
  );

/** Every scroll of the live slot and of the arranged LIVE in it from now on, heard as it happens. */
const hearLiveScrolls = (win: Page) =>
  win.locator(LIVE_SLOT).evaluate((slot) => {
    const heard: number[] = [];
    (globalThis as unknown as { railDrawerLiveScrolls?: number[] }).railDrawerLiveScrolls = heard;
    const live = slot.querySelector('[data-testid="arrangement-live"]');
    if (!live) throw new Error('No arranged LIVE in the live slot');
    for (const box of [slot, live])
      box.addEventListener('scroll', () => {
        heard.push(box.scrollTop);
      });
  });

/** The scrolls heard so far, two frames on (a scroll is heard in the frame after it). */
const liveScrollsHeard = (win: Page) =>
  win.evaluate(
    () =>
      new Promise<number[] | null>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done(
              (globalThis as unknown as { railDrawerLiveScrolls?: number[] }).railDrawerLiveScrolls ?? null,
            );
          });
        });
      }),
  );

for (const size of [
  { width: 1008, height: 681 },
  { width: 1280, height: 690 },
  // D211 (A29-OPEN-ITEMS-SWEEP; SC-HOVER2-REPORT.md "Open issues" 6): above 740 px the tools' box is no size container
  // (arrangement-live.css), so the messages box is its own clamp(10rem, 30vh, 20rem), not capped by the drawer, and
  // 741 to 899 px tall was never measured after 9c8d7f52f5. The same checks there, at CI Windows' width and a wide one.
  { width: 1008, height: 741 },
  { width: 1410, height: 741 },
  { width: 1008, height: 800 },
  { width: 1410, height: 800 },
  { width: 1008, height: 899 },
  { width: 1410, height: 899 },
] as const)
  test(`Chat chosen in the top bar at ${String(size.width)} × ${String(size.height)} in Pro Mode: LIVE stands still, the messages seen whole in the drawer, the newest own message in sight`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      await expect(win.getByTestId('simple-mode')).toHaveCount(0);
      // LIVE's block is the arranged LIVE in the grid's live slot (f13cd1c9d's pattern; BUILD-SPEC.md §2 A).
      expect(await placeOf(win.getByTestId('arrangement-live')), 'LIVE in its slot').toBe('live');
      await expectLiveStands(win, 'nothing chosen yet: LIVE stands');
      const before = await standingBoxes(win);
      await hearLiveScrolls(win);
      const section = await openChatSection(win);
      expect(await placeOf(section), 'Chat in the open tool’s slot under LIVE').toBe('tool');
      for (let i = 1; i <= 5; i++)
        await operatorSays(
          section,
          `Placeholder rail drawer message ${String(i)}, with words enough to wrap onto more lines in the drawer`,
        );
      await expect(section.getByTestId('chat-message')).toHaveCount(5);
      await expectLiveStands(win, 'the panel scrolls in its own room: LIVE stands');
      // No status line over the messages: each tool's status is in its own button (P4c).
      await expect(win.getByTestId('tool-dock-status')).toHaveCount(0);
      const newest = bubble(section, 'Placeholder rail drawer message 5');
      await expect(newest).toBeInViewport();
      expect(await standingBoxes(win), 'LIVE never moves').toEqual(before);
      // The messages, scrolled to in the drawer: whole inside it, the newest still in sight.
      const messages = section.getByTestId('chat-messages-box');
      await messages.scrollIntoViewIfNeeded();
      const cut = await messages.evaluate((el) => {
        const drawer = el.closest('[data-testid="tool-drawer-scroll"]');
        if (!drawer) return null;
        const r = el.getBoundingClientRect();
        const d = drawer.getBoundingClientRect();
        return {
          above: Math.max(0, Math.round(d.top - r.top)),
          below: Math.max(0, Math.round(r.bottom - d.bottom)),
        };
      });
      expect(cut, 'the messages are seen whole in the drawer').toEqual({ above: 0, below: 0 });
      await expect(newest).toBeInViewport();
      await expectLiveStands(win, 'LIVE stands');
      expect(await standingBoxes(win), 'LIVE never moves').toEqual(before);
      expect(await liveScrollsHeard(win), 'nothing under LIVE scrolls LIVE or its slot').toEqual([]);
    } finally {
      await app.close();
    }
  });

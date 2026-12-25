import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { SIMPLE_MODE_REFUSAL } from '../../../src/shared/controls/mode';
import type { SimpleFeature } from '../../../src/shared/controls/simple-features';
import { SIMPLE_FEATURES, SIMPLE_FEATURES_FULL } from '../../../src/shared/controls/simple-features';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  launchApp,
  operatorPage,
  operatorReady,
  relaunchApp,
  windowShowing,
} from '../helpers/helpers';
import {
  closePipWindow,
  expectWindowPreviewAt,
  isPipWindow,
  openPipWindow,
  pipWindows,
} from '../pip/pip-window';
import { DEFAULT_PIP_PLACE } from '../../../src/shared/pip/pip';
import { engineState } from '../helpers/shows/placeholder-slides';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Edit › Simple Mode Features… (alpha.22; the owner, 24 Nov 2026: "put a control of features for users who have access
 * to pro and simple mode. in edit, saying that the features can be brought to simple mode, only 1-2 and max 3. so that
 * the meaning of simple mode doesnt go away, the features can be toggled and can be brought to simple mode, like an on
 * and off button"): in Pro Mode only, an on/off switch for each of Pro Mode's tools under LIVE that Simple Mode lacks,
 * Picture in Picture alone on to begin with (alpha.31; none until then), up to three. In Simple Mode each chosen tool is
 * its own folding section under Audio, folded to begin with, with only what runs the show: its settings stay Pro Mode's,
 * in the window and the main process. Picture in Picture has no section: it is the button at the top of the window,
 * which opens its own window (the owner, 10 Dec 2026: "only on top, i click and a new window opens").
 * Placeholder words only.
 */

const chosen = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.app.simpleFeatures());

const set = (win: Page, feature: SimpleFeature, on: boolean) =>
  win.evaluate(([f, o]) => (globalThis as PageGlobals).drashti.app.setSimpleFeature(f, o), [
    feature,
    on,
  ] as const);

async function setMode(win: Page, mode: 'pro' | 'simple'): Promise<void> {
  await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
  await expect.poll(() => win.evaluate(() => (globalThis as PageGlobals).drashti.app.getMode())).toBe(mode);
  await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
}

const menuLabel = (app: ElectronApplication, id: string) =>
  app.evaluate(({ Menu }, item) => Menu.getApplicationMenu()?.getMenuItemById(item)?.label ?? null, id);

/** Every section's fold button under LIVE, in the column's order, by its id. */
const sectionsIn = (live: Locator) =>
  live
    .getByTestId('live-rest')
    .getByRole('toolbar', { name: 'Tools', exact: true })
    .locator('[data-testid^="tool-rail-"]')
    .evaluateAll((all) => all.map((el) => el.getAttribute('data-testid')));

test('Edit › Simple Mode Features… in Pro Mode: a line saying to keep it to a few, an on/off switch for each tool, Picture in Picture alone on to begin with, at most three; Simple Mode has no such item and cannot change it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  expect(await chosen(win)).toEqual(['picture-in-picture']);
  // The item is Pro Mode's Edit menu's.
  expect(await menuLabel(app, 'simple-features')).toBe('Simple Mode Features…');
  await chooseMenuItem(app, 'simple-features');
  const dialog = win.getByTestId('simple-features-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Bring up to 3 of Pro Mode’s tools into Simple Mode.');
  await expect(dialog).toContainText('Keeping it to one or two keeps Simple Mode simple.');
  const switchOf = (id: SimpleFeature) => dialog.getByTestId(`simple-feature-${id}`);
  for (const f of SIMPLE_FEATURES) {
    await expect(dialog.getByRole('switch', { name: f.name, exact: true })).toHaveAttribute(
      'aria-checked',
      f.id === 'picture-in-picture' ? 'true' : 'false',
    );
    await expect(switchOf(f.id)).toBeEnabled();
    await expect(dialog.getByText(f.line, { exact: true })).toBeVisible();
  }
  await expect(dialog.getByTestId('simple-features-full')).toBeEmpty();
  await expectNoSeriousA11yIssues(
    win,
    'Simple Mode Features, as a new library has them',
    '[data-testid="simple-features-dialog"]',
  );
  // It can be turned off too: none on, which is kept as chosen (never Picture in Picture back by itself).
  await switchOf('picture-in-picture').click();
  await expect(switchOf('picture-in-picture')).toHaveAttribute('aria-checked', 'false');
  await expect.poll(() => chosen(win)).toEqual([]);
  await expectNoSeriousA11yIssues(
    win,
    'Simple Mode Features, none on',
    '[data-testid="simple-features-dialog"]',
  );

  // Two on, then a third: the rest then wait, saying why.
  await switchOf('messages').click();
  await expect(switchOf('messages')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => chosen(win)).toEqual(['messages']);
  await switchOf('picture-in-picture').click();
  await switchOf('timers').click();
  await expect.poll(() => chosen(win)).toEqual(['messages', 'timers', 'picture-in-picture']);
  await expect(dialog.getByTestId('simple-features-full')).toHaveText(SIMPLE_FEATURES_FULL);
  for (const f of SIMPLE_FEATURES) {
    const on = ['messages', 'timers', 'picture-in-picture'].includes(f.id);
    await expect(switchOf(f.id), f.id).toHaveAttribute('aria-checked', on ? 'true' : 'false');
    if (on) await expect(switchOf(f.id), f.id).toBeEnabled();
    else await expect(switchOf(f.id), f.id).toBeDisabled();
  }
  await expectNoSeriousA11yIssues(
    win,
    'Simple Mode Features, three on',
    '[data-testid="simple-features-dialog"]',
  );
  // A fourth asked for anyway (the main process keeps the rule too): refused, saying why.
  expect(await set(win, 'stage', true)).toEqual({ ok: false, message: SIMPLE_FEATURES_FULL });
  expect(await chosen(win)).toEqual(['messages', 'timers', 'picture-in-picture']);
  // One off: another can come on again.
  await switchOf('timers').click();
  await expect(switchOf('timers')).toHaveAttribute('aria-checked', 'false');
  await expect(switchOf('stage')).toBeEnabled();
  await expect(dialog.getByTestId('simple-features-full')).toBeEmpty();
  await expect.poll(() => chosen(win)).toEqual(['messages', 'picture-in-picture']);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);

  // Simple Mode: no such item, and the choice is not its to change.
  await setMode(win, 'simple');
  await expect.poll(() => menuLabel(app, 'simple-features')).toBeNull();
  expect(await set(win, 'timers', true)).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
  expect(await chosen(win)).toEqual(['messages', 'picture-in-picture']);
  await setMode(win, 'pro');
  await expect.poll(() => menuLabel(app, 'simple-features')).toBe('Simple Mode Features…');
  await app.close();
});

test('in Simple Mode each chosen tool is its own section under Audio, folded to begin with, in Pro Mode’s order, with only what runs the show, and Picture in Picture the button at the top, which opens its own window; turned off in Pro Mode, gone; kept over a restart', async () => {
  test.setTimeout(150_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const live = win.getByRole('complementary', { name: 'Live', exact: true });
  const toggleOf = (id: string) => live.getByTestId(`tool-rail-${id}`);
  // A message made in Pro Mode, to show from Simple Mode.
  await win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.messages.create({
      name: 'Placeholder notice',
      template: 'Placeholder notice words',
      fields: {},
    });
    if (!made.ok) throw new Error('could not make the placeholder message');
  });

  // Before anything is changed: Audio alone under LIVE, and Picture in Picture, chosen to begin with, at the top alone.
  const topPip = win.getByTestId('open-pip');
  await setMode(win, 'simple');
  await expect(toggleOf('audio')).toBeVisible();
  expect(await sectionsIn(live)).toEqual(['tool-rail-audio']);
  await expect(topPip).toBeVisible();
  await expect(topPip).toHaveAccessibleName('Picture in Picture');
  await expect(live.getByTestId('section-picture-in-picture')).toHaveCount(0);
  await expect(win.getByTestId('pip-open')).toHaveCount(0);
  await setMode(win, 'pro');

  // Three chosen in Pro Mode (Picture in Picture again, Timers first): two sections, in Pro Mode's order, and the button.
  expect(await set(win, 'picture-in-picture', false)).toEqual({ ok: true, chosen: [] });
  expect(await set(win, 'picture-in-picture', true)).toEqual({ ok: true, chosen: ['picture-in-picture'] });
  expect(await set(win, 'timers', true)).toEqual({ ok: true, chosen: ['timers', 'picture-in-picture'] });
  expect(await set(win, 'messages', true)).toEqual({
    ok: true,
    chosen: ['messages', 'timers', 'picture-in-picture'],
  });
  await setMode(win, 'simple');
  await expect(toggleOf('messages')).toBeVisible();
  expect(await sectionsIn(live)).toEqual(['tool-rail-audio', 'tool-rail-messages', 'tool-rail-timers']);
  await expect(topPip).toBeVisible();
  for (const id of ['messages', 'timers'])
    await expect(toggleOf(id), id).toHaveAttribute('aria-expanded', 'false');
  await expectNoSeriousA11yIssues(win, 'Simple Mode with two tools, folded', '[data-testid="live-rest"]');
  // From the keyboard as in Pro Mode: Enter opens and folds a heading; Space stays Next, the heading as it was.
  await toggleOf('messages').focus();
  await win.keyboard.press('Enter');
  await expect(toggleOf('messages')).toHaveAttribute('aria-expanded', 'true');
  await win.keyboard.press('Enter');
  await expect(toggleOf('messages')).toHaveAttribute('aria-expanded', 'false');
  await win.keyboard.press('Space');
  await expect(toggleOf('messages')).toHaveAttribute('aria-expanded', 'false');

  // Messages, on the side (alpha.28, P11): Show and Take off; nothing to make, change, delete or pin.
  await toggleOf('messages').click();
  const messages = live.getByTestId('messages');
  const row = messages.getByTestId('message-row').filter({ hasText: 'Placeholder notice' });
  await expect(row).toBeVisible();
  await expect(messages.getByRole('button', { name: 'New message' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(row.getByTestId('message-pin')).toHaveCount(0);
  await expect(row.getByTestId('message-delete')).toHaveCount(0);
  await row.getByRole('button', { name: 'Show', exact: true }).click();
  await expect.poll(async () => (await engineState(win)).layers.messages.length).toBe(1);
  await row.getByRole('button', { name: 'Take off' }).click();
  await expect.poll(async () => (await engineState(win)).layers.messages.length).toBe(0);
  // Its settings stay Pro Mode's in the main process too.
  expect(
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.messages.create({
        name: 'Placeholder other',
        template: 'Placeholder other words',
        fields: {},
      }),
    ),
  ).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });

  // Picture in Picture: its own window from the button at the top, the slides in the box, Swap and Take off under LIVE.
  // What sets it up stays Pro Mode's: no Edit layouts… there, and no ? (Simple Mode has none anywhere).
  const pip = await openPipWindow(app, win);
  await expectWindowPreviewAt(pip, DEFAULT_PIP_PLACE);
  await expect(pip.getByTestId('pip-window-edit-layouts')).toHaveCount(0);
  await expect(pip.getByTestId('what-is-this-pip')).toHaveCount(0);
  await expectNoSeriousA11yIssues(pip, 'the Picture in Picture window in Simple Mode');
  await pip.getByTestId('pip-window-kind-slides').click();
  await expect(pip.getByTestId('pip-window-kind-slides')).toHaveAttribute('aria-checked', 'true');
  await pip.getByTestId('pip-window-go-live').click();
  await expect
    .poll(async () => (await engineState(win)).layers.pip?.source ?? null)
    .toEqual({ kind: 'slides' });
  await expect(topPip).toHaveAttribute('data-live', 'true');
  await win.getByTestId('live-pip-swap').click();
  await expect.poll(async () => (await engineState(win)).layers.pip?.swapped ?? null).toBe(true);
  await win.getByTestId('live-pip-take-off').click();
  await expect.poll(async () => (await engineState(win)).layers.pip ?? null).toBeNull();
  await expect(topPip).not.toHaveAttribute('data-live', 'true');
  await expectNoSeriousA11yIssues(win, 'Simple Mode with two tools, open', '[data-testid="live-rest"]');

  // What was not chosen stays Pro Mode's.
  const refused = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    return {
      chooseInput: await d.videoInputs.choose('placeholder-input'),
      input: await d.engine.dispatch({ type: 'toggleInput', inputId: 'placeholder-input' }),
    };
  });
  expect(refused.chooseInput).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
  expect(refused.input.ok).toBe(false);

  // Turned off in Pro Mode: gone from Simple Mode, and its box refused again. Its window, left open: Pro Mode's while
  // Pro Mode is on (Edit layouts… back in it), and closed as Simple Mode comes without it.
  await setMode(win, 'pro');
  await expect(pip.getByTestId('pip-window-edit-layouts')).toBeVisible();
  expect(await set(win, 'timers', false)).toEqual({ ok: true, chosen: ['messages', 'picture-in-picture'] });
  expect(await set(win, 'picture-in-picture', false)).toEqual({ ok: true, chosen: ['messages'] });
  expect(pipWindows(app)).toHaveLength(1);
  await setMode(win, 'simple');
  await expect.poll(() => pipWindows(app).length).toBe(0);
  await expect(toggleOf('messages')).toBeVisible();
  expect(await sectionsIn(live)).toEqual(['tool-rail-audio', 'tool-rail-messages']);
  await expect(topPip).toHaveCount(0);
  const box = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'showPip', source: { kind: 'slides' } }),
  );
  expect(box.ok).toBe(false);
  // Its window opened there anyway can do no more: Go live is refused, saying why, and nothing goes up.
  await win.evaluate(() => (globalThis as PageGlobals).drashti.tools.open('pip', null));
  const anyway = await windowShowing(app, isPipWindow, 'Picture in Picture');
  await anyway.getByTestId('pip-window-kind-slides').click();
  await anyway.getByTestId('pip-window-go-live').click();
  await expect(anyway.getByTestId('pip-window-problem')).toHaveText(SIMPLE_MODE_REFUSAL);
  expect((await engineState(win)).layers.pip ?? null).toBeNull();
  await closePipWindow(app);

  // A lifted request really runs in the main process: with Timers chosen, Countdown to the start (the one-minute
  // answer, the lead's S2); with Timers turned off again, refused as before.
  const countdown = () =>
    win.evaluate(() => (globalThis as PageGlobals).drashti.timers.startCountdown('23:59'));
  expect(await countdown()).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
  await setMode(win, 'pro');
  expect(await set(win, 'timers', true)).toEqual({ ok: true, chosen: ['messages', 'timers'] });
  await setMode(win, 'simple');
  await expect(toggleOf('timers')).toBeVisible();
  const ran = await countdown();
  // It ran: up on the screens, or its own words that the time has come: in the day's last minute, and until six in the
  // morning, when 23:59 is the night's before (shared/messages-and-timers/timers.ts timeAt).
  expect(ran).not.toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
  if (ran.ok) {
    await expect.poll(async () => (await engineState(win)).layers.timer?.timerId ?? null).toBe(ran.id);
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'hideAudienceTimer' }),
    );
  } else expect(ran.message).toBe('That time has already come: write one still to come.');
  await setMode(win, 'pro');
  expect(await set(win, 'timers', false)).toEqual({ ok: true, chosen: ['messages'] });
  await setMode(win, 'simple');
  expect(await countdown()).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
  await setMode(win, 'pro');
  await app.close();

  // Kept with this computer's library over a restart.
  const again = await relaunchApp(userData);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  expect(await chosen(win2)).toEqual(['messages']);
  await again.app.close();
});

test('the Stage screen in Simple Mode: the message and the stage’s timers; its Colours, the layout, its editor and the video input stay Pro Mode’s, and a message there takes the colours chosen in Pro Mode', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  // Where each mode keeps the Stage screen tool. Pro Mode (alpha.29, the Console arrangement: 68105b6ba): its chip in
  // the top bar's Tools toolbar (ToolRail.tsx placement 'topbar'; 2d2aa5976, 4dd45994e; ui29 CHANGES-29.md Layout §4;
  // never folded into More: only QR code, MIDI and OSC are, below 1280 px), its panel in the grid's own `tool` slot
  // under LIVE (eb8aa9072; ArrangementLive.tsx: "the grid keeps the tool and fixed Sound desk in their own slots").
  // Simple Mode keeps alpha.28's live column, both inside its complementary "Live" (SimpleApp.tsx; CHANGES-29.md Layout
  // §9). Each place exists only in its own mode (App.tsx mounts SimpleApp or ProApp), so either finds the one there.
  const grid = win.getByTestId('arrangement-grid');
  const live = win.getByTestId('simple-mode').getByRole('complementary', { name: 'Live', exact: true });
  const toggle = grid
    .locator('[data-arrangement-slot="rail"]')
    .getByRole('toolbar', { name: 'Tools', exact: true })
    .getByTestId('tool-rail-stage')
    .or(live.getByTestId('tool-rail-stage'));
  const panel = grid
    .locator('[data-arrangement-slot="tool"]')
    .getByTestId('stage-message-control')
    .or(live.getByTestId('stage-message-control'));
  const colours = () => panel.getByRole('combobox', { name: 'Colours of the stage message' });
  // Its colours chosen in Pro Mode (kept on this computer for the next message), then folded again.
  await toggle.click();
  await colours().selectOption({ label: 'Blue, white words' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await set(win, 'stage', true)).toEqual({ ok: true, chosen: ['stage', 'picture-in-picture'] });

  await setMode(win, 'simple');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  const words = panel.getByRole('textbox', { name: 'Message for the stage' });
  await expect(words).toBeVisible();
  // What sets the stage up stays Pro Mode's: no Colours (nor its sample), no layout or its editor, no video input.
  await expect(colours()).toHaveCount(0);
  await expect(panel.getByTestId('stage-colours-sample')).toHaveCount(0);
  await expect(panel.getByTestId('stage-layout-choice')).toHaveCount(0);
  await expect(panel.getByTestId('stage-edit-layout')).toHaveCount(0);
  await expect(panel.getByTestId('stage-input-choice')).toHaveCount(0);
  await expectNoSeriousA11yIssues(win, 'Simple Mode’s Stage screen', '[data-testid="live-rest"]');
  // The message goes up in the colours Pro Mode chose, and Hide takes it off.
  await words.fill('Placeholder: two minutes left');
  await panel.getByRole('button', { name: 'Show', exact: true }).click();
  await expect.poll(async () => (await engineState(win)).stageMessage).toBe('Placeholder: two minutes left');
  expect((await engineState(win)).stageCall).toMatchObject({ boxColor: '#1d4ed8', textColor: '#ffffff' });
  await panel.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect.poll(async () => (await engineState(win)).stageMessage).toBeNull();
  // A message sent with no colours of its own (as a phone's or OSC's) has them too (alpha.22), and Simple Mode's window
  // may tell the show this computer's colours (as it does when Drashti starts in Simple Mode).
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'setStageMessage',
      text: 'Placeholder: from the phone',
    }),
  );
  expect((await engineState(win)).stageCall).toMatchObject({ boxColor: '#1d4ed8', textColor: '#ffffff' });
  expect(
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'setStageColours',
        boxColor: '#1d4ed8',
        textColor: '#ffffff',
      }),
    ),
  ).toMatchObject({ ok: true });
  // The layout stays Pro Mode's in the main process too.
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stageLayouts.choose(null)),
  ).toMatchObject({ ok: false, message: SIMPLE_MODE_REFUSAL });
  await setMode(win, 'pro');
  await app.close();
});

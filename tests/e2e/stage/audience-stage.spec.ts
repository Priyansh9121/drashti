import { consoleColumn } from '../helpers/seeing/console-columns';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { IPC } from '../../../src/shared/bridge/ipc';
import type { StreamStatus } from '../../../src/shared/stream/stream';
import {
  type IconAloneButton,
  MAY_SHOW_ICON_ALONE,
} from '../../../src/renderer/src/operator/top-bar/top-bar';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from '../helpers/shows/devices';
import { expectPhoneRefuses } from '../helpers/shows/phone-refuses';
import { settled } from '../helpers/a11y';
import { expectFits } from '../helpers/seeing/fit';
import {
  chooseMenuItem,
  holdStill,
  launchApp,
  needsRealScreen,
  NO_PLACEHOLDERS,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  type PageGlobals,
  relaunchApp,
  setUpScreen,
  windowShowing,
} from '../helpers/helpers';

/*
 * Audience and Stage (Session 50): two switches. Audience gives this computer's hall screens back to the computer,
 * and takes them again: off closes those output windows. Stage off (Session 55) keeps the stage screens, which show
 * exactly the audience picture until it is on again. The show carries on (the engine, LIVE, the other switch's
 * screens). Turning one off asks first while its screens show something; on never asks. The
 * status bar says "Audience off" or "Stage off" with Turn on, in Simple Mode too (which can only turn them on).
 * Audience is on again at every start; Stage starts as it was left (alpha.22: off in a new library, stage-switch.spec.ts;
 * these tests start with it on, as launchApp does). Mod+1 and Mod+2 are the page's keys: the View menu's items show them without
 * binding them (Session 51), so one press acts once.
 *
 * Two outputs on one computer, as quiet runs make them: windowed, the second on a pretend display. No window is
 * assumed wider than 1024: the keys and the status bar do the switching here, never a header button that a
 * narrow window could crowd. Placeholder words only.
 */

const OUTPUTS = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

const roleOf = (p: Page) => p.getByTestId('output-root').getAttribute('data-role');
/** The roles of the output windows open now, sorted. */
const openRoles = async (app: ElectronApplication) =>
  (await Promise.all(outputPages(app).map(roleOf))).sort();
const outputWith = async (app: ElectronApplication, role: string) => {
  for (const p of outputPages(app)) if ((await roleOf(p)) === role) return p;
  throw new Error(`No ${role} output is open`);
};

/** The hall's screen on the first display and the stage screen on the second; their screen ids. */
async function hallAndStage(win: Page, app: ElectronApplication): Promise<{ hall: string; stage: string }> {
  const hall = await setUpScreen(win, 'Main Hall', 0);
  const stage = await setUpScreen(win, 'Stage', 1);
  await win.evaluate(async (screenId) => {
    const d = (globalThis as PageGlobals).drashti;
    const group = (await d.screens.get()).groups.find((g) => g.screens.some((x) => x.id === screenId));
    const set = await d.screens.setGroupRole(group?.id ?? '', 'stage');
    if (!set.ok) throw new Error(set.message);
  }, stage);
  await expect.poll(() => openRoles(app)).toEqual(['audience', 'stage']);
  return { hall, stage };
}

/** A placeholder presentation of two slides, its first slide up on the screens; its id. */
async function slideUp(win: Page): Promise<string> {
  return win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.library.newFromWords(
      'Placeholder switches',
      'Placeholder switch line one\n\nPlaceholder switch line two',
    );
    if (!made.ok) throw new Error(made.message);
    const live = await d.engine.dispatch({ type: 'goLive', presentationId: made.id, slideIndex: 0 });
    if (!live.ok) throw new Error(live.message);
    return made.id;
  });
}

const switches = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.screenSwitches.get());

/** How a screen stands now, and the display it is on (or opens on again). */
const standing = (win: Page, screenId: string) =>
  win.evaluate(async (id) => {
    const st = (await (globalThis as PageGlobals).drashti.screens.get()).status.find(
      (s) => s.screenId === id,
    );
    return st ? { state: st.state, displayId: st.displayId } : null;
  }, screenId);

const slideOnScreens = (win: Page) =>
  win.evaluate(async () => {
    const slide = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide;
    return slide ? slide.slideIndex : null;
  });

test('Mod+1 asks first while the hall’s screens show something; off closes only them, the show carries on, and on opens them where they were', async () => {
  test.setTimeout(120_000);
  // Its own slides only (Session 50): with the tests' placeholder presentations, the first would be open in the
  // middle, and Next would start it rather than go on in the slides that are up.
  const { app } = await launchApp({ ...OUTPUTS, ...NO_PLACEHOLDERS });
  const win = await operatorPage(app);
  await operatorReady(win);
  const { hall } = await hallAndStage(win, app);
  const hallPlace = await standing(win, hall);
  expect(hallPlace?.state).toBe('showing');
  await slideUp(win);
  // This window's copy of the show has it too: what it asks depends on that.
  await expect(win.getByTestId('live-text')).toContainText('slide 1 of 2');
  const ask = win.getByTestId('screen-switch-ask');
  const audienceSwitch = win.getByTestId('switch-audience');
  await expect(audienceSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(audienceSwitch).toContainText('On');

  // Something is up: Mod+1 asks first, in the words asked for. Cancel changes nothing.
  await win.keyboard.press(`${MOD}+1`);
  await expect(ask).toContainText('Turn Audience off?');
  await expect(ask).toContainText('The hall’s screens will show this computer’s desktop.');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toHaveCount(0);
  expect(await openRoles(app)).toEqual(['audience', 'stage']);
  expect(await switches(win)).toEqual({ audience: true, stage: true });

  // Again, and Turn off: only the hall's window closes; the stage screen carries on.
  await win.keyboard.press(`${MOD}+1`);
  await ask.getByRole('button', { name: 'Turn off' }).click();
  await expect.poll(() => openRoles(app)).toEqual(['stage']);
  expect(await switches(win)).toEqual({ audience: false, stage: true });
  // Said in words, in the top bar and the status bar; off on purpose, never failed.
  await expect(audienceSwitch).toHaveAttribute('aria-checked', 'false');
  await expect(audienceSwitch).toContainText('Off');
  await expect(win.getByTestId('switch-off-audience')).toContainText('Audience off');
  await expect(win.getByTestId('switch-off-stage')).toHaveCount(0);
  expect(await standing(win, hall)).toEqual({ state: 'switched-off', displayId: hallPlace?.displayId });
  // Screens: the hall's screen (named after its display) says so, and how it comes back.
  await win.keyboard.press(`${MOD}+Shift+S`);
  const row = win.getByTestId('screen-row').filter({ has: win.getByTestId('screen-switched-off') });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('screen-state')).toHaveText('Switched off');
  await expect(row.getByTestId('screen-switched-off')).toContainText('Audience is off');
  await win.keyboard.press('Escape');
  await expect(win.locator('[aria-modal="true"]')).toHaveCount(0);
  await win.getByTestId('screens-summary').click();
  const card = win.locator(`[data-testid="dashboard-display"][data-screen="${hall}"]`);
  await expect(card.getByTestId('dashboard-state')).toHaveText('Audience off');
  await win.keyboard.press('Escape');
  await expect(win.locator('[aria-modal="true"]')).toHaveCount(0);

  // The show carries on: the slide is still up, LIVE says so, and Next moves on, the stage screen following.
  expect(await slideOnScreens(win)).toBe(0);
  await expect(win.getByTestId('live-text')).toContainText('slide 1 of 2');
  await win.keyboard.press('ArrowRight');
  await expect(win.getByTestId('live-text')).toContainText('slide 2 of 2');
  const stage = await outputWith(app, 'stage');
  await expect(stage.getByTestId('stage-current')).toContainText('Placeholder switch line two');

  // Mod+1 again: on at once, never asked, on the display it was on, showing the show as it is now.
  await win.keyboard.press(`${MOD}+1`);
  await expect.poll(() => openRoles(app)).toEqual(['audience', 'stage']);
  await expect(ask).toHaveCount(0);
  expect(await standing(win, hall)).toEqual({ state: 'showing', displayId: hallPlace?.displayId });
  await expect(win.getByTestId('switch-off-audience')).toHaveCount(0);
  await expect(audienceSwitch).toHaveAttribute('aria-checked', 'true');
  const back = await outputWith(app, 'audience');
  await expect(back.locator('[data-layer="slide"]')).toContainText('Placeholder switch line two');
  expect(await slideOnScreens(win)).toBe(1);
  await app.close();
});

test('Mod+2 asks first whenever a stage screen is open; off, the stage screens stay and show the audience picture; the status bar’s Turn on brings their own view back; a Remote is told, and cannot turn it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...OUTPUTS, ...NETWORK_ENV });
  const win = await operatorPage(app);
  await operatorReady(win);
  const { stage } = await hallAndStage(win, app);
  const hallWindow = await outputWith(app, 'audience');
  const stageWindow = await outputWith(app, 'stage');
  const stageShows = () => stageWindow.getByTestId('output-root').getAttribute('data-stage-shows');
  const { port } = await networkOn(win);
  const token = await pairToken(win, port, 'remote', 'Placeholder phone');
  const hallAnswer = () => apiCall(port, '/api/v1/hall', { token }).then((r) => r.json['switches']);
  expect(await hallAnswer()).toEqual({ audience: true, stage: true });

  // Nothing is up, but the stage screens always show the stage view: asked first.
  const ask = win.getByTestId('screen-switch-ask');
  await win.keyboard.press(`${MOD}+2`);
  await expect(ask).toContainText('Turn Stage off?');
  await expect(ask).toContainText('The stage screens will show the audience picture.');
  expect(await stageShows()).toBe('standard');
  await ask.getByRole('button', { name: 'Turn off' }).click();
  // Session 55: the stage screen stays, the same window, and shows exactly the audience picture.
  await expect.poll(stageShows).toBe('audience');
  await expect(stageWindow.getByTestId('stage-audience-picture')).toBeVisible();
  expect(await openRoles(app)).toEqual(['audience', 'stage']);
  // Both windows are the same ones, never closed or opened again.
  expect(hallWindow.isClosed()).toBe(false);
  expect(stageWindow.isClosed()).toBe(false);
  expect((await standing(win, stage))?.state).toBe('showing');
  const off = win.getByTestId('switch-off-stage');
  await expect(off).toContainText('Stage off');
  await expect(win.getByTestId('switch-stage')).toContainText('Off');
  // A Remote is told which are off (what is live, in both modes), and since alpha.23 (QA23-PHONE-1) cannot turn them
  // (from Session 54 it turned them as the window does): refused in words, Stage still off.
  await expect.poll(hallAnswer).toEqual({ audience: true, stage: false });
  await expectPhoneRefuses(
    { win, port, token },
    'POST',
    '/api/v1/switches/stage',
    { on: true },
    'computer',
    () => win.evaluate(() => (globalThis as PageGlobals).drashti.screenSwitches.get()),
  );
  expect(await stageShows()).toBe('audience');

  // One click in the status bar: on again, never asked, the stage view in the same window.
  await off.getByRole('button', { name: 'Turn on Stage' }).click();
  await expect.poll(stageShows).toBe('standard');
  expect(await openRoles(app)).toEqual(['audience', 'stage']);
  await expect(off).toHaveCount(0);
  await expect(ask).toHaveCount(0);
  expect(hallWindow.isClosed()).toBe(false);
  expect(stageWindow.isClosed()).toBe(false);
  await expect.poll(hallAnswer).toEqual({ audience: true, stage: true });
  await app.close();
});

test('one press acts once: the View menu’s Audience and Stage show their keys unbound, their ticks follow, and Uncover leaves them alone', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(OUTPUTS);
  const win = await operatorPage(app);
  await operatorReady(win);
  const hall = await setUpScreen(win, 'Main Hall', 0);
  await expect.poll(() => openRoles(app)).toEqual(['audience']);
  // Each item as the menu has it now, built again with every change: its tick, and its key shown and left unbound
  // (Session 51; function-keys.spec.ts presses the keys in a field and under a dialog).
  const item = (id: string) =>
    app.evaluate(({ Menu }, itemId) => {
      const found = Menu.getApplicationMenu()?.getMenuItemById(itemId);
      return found
        ? {
            checked: found.checked,
            accelerator: found.accelerator ?? null,
            registerAccelerator: found.registerAccelerator,
          }
        : null;
    }, id);
  const shown = (checked: boolean, accelerator: string) => ({
    checked,
    accelerator,
    registerAccelerator: false,
  });
  expect(await item('screen-switch-audience')).toEqual(shown(true, 'CommandOrControl+1'));
  expect(await item('screen-switch-stage')).toEqual(shown(true, 'CommandOrControl+2'));

  // Nothing is up on the hall's screen: Mod+1 turns it off at once, and once (a second act would turn it back on).
  await win.keyboard.press(`${MOD}+1`);
  await expect.poll(() => openRoles(app)).toEqual([]);
  await holdStill(
    async () => !(await switches(win)).audience && outputPages(app).length === 0,
    1500,
    'one press of Mod+1 turned Audience off once, and nothing turned it back on',
  );
  await expect(win.getByTestId('screen-switch-ask')).toHaveCount(0);
  await expect.poll(() => item('screen-switch-audience')).toEqual(shown(false, 'CommandOrControl+1'));
  expect(await item('screen-switch-stage')).toEqual(shown(true, 'CommandOrControl+2'));

  // Uncover the controls works as before, apart from the switches: it leaves them as they are (windowed outputs
  // never cover the controls, so here it turns nothing off either).
  await win.evaluate(() => (globalThis as PageGlobals).drashti.screens.uncoverOperator());
  expect(await switches(win)).toEqual({ audience: false, stage: true });
  expect((await standing(win, hall))?.state).toBe('switched-off');

  // The View menu's item turns it on (nothing to ask), and its tick follows.
  await chooseMenuItem(app, 'screen-switch-audience');
  await expect.poll(() => openRoles(app)).toEqual(['audience']);
  await expect.poll(() => item('screen-switch-audience')).toEqual(shown(true, 'CommandOrControl+1'));
  await app.close();
});

test('Audience is on again at every start, never remembered; Simple Mode only turns them on: Mod+1 and the status bar, never off', async () => {
  test.setTimeout(150_000);
  const { app, userData } = await launchApp(OUTPUTS);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  await expect.poll(() => openRoles(app)).toEqual(['audience']);
  await win.keyboard.press(`${MOD}+1`);
  await expect.poll(() => openRoles(app)).toEqual([]);
  expect(await switches(win)).toEqual({ audience: false, stage: true });

  // Quit with Audience off, and start again: Audience on, never remembered (Stage as it was left: on here).
  await app.close();
  const again = await relaunchApp(userData, OUTPUTS);
  const next = await operatorPage(again.app);
  await operatorReady(next);
  await expect.poll(() => openRoles(again.app)).toEqual(['audience']);
  expect(await switches(next)).toEqual({ audience: true, stage: true });
  await expect(next.getByTestId('switch-off-audience')).toHaveCount(0);

  // Off in Pro Mode, then Simple Mode: it says so, and turns it on; it never turns one off.
  await next.keyboard.press(`${MOD}+1`);
  await expect.poll(() => openRoles(again.app)).toEqual([]);
  await chooseMenuItem(again.app, 'switch-mode');
  await expect(next.getByTestId('simple-mode')).toBeVisible();
  // Simple Mode's View menu has neither switch.
  expect(
    await again.app.evaluate(
      ({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('screen-switch-audience') ?? null,
    ),
  ).toBeNull();
  const off = next.getByTestId('switch-off-audience');
  await expect(off).toContainText('Audience off');
  await next.keyboard.press(`${MOD}+1`);
  await expect.poll(() => openRoles(again.app)).toEqual(['audience']);
  await expect(off).toHaveCount(0);
  await next.keyboard.press(`${MOD}+1`);
  await holdStill(
    () => outputPages(again.app).length === 1,
    1000,
    'Mod+1 in Simple Mode leaves an Audience that is on as it is',
  );
  const refused = await next.evaluate(() =>
    (globalThis as PageGlobals).drashti.screenSwitches.turn('audience', false),
  );
  expect(refused).toMatchObject({ ok: false });
  expect(await switches(next)).toEqual({ audience: true, stage: true });
  // Stage off from Pro Mode is still Simple Mode's to turn on, from the status bar.
  await next.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const leave = await d.app.setMode('pro');
    if (!leave.ok) throw new Error(leave.message);
    const turned = await d.screenSwitches.turn('stage', false);
    if (!turned.ok) throw new Error(turned.message);
    const back = await d.app.setMode('simple');
    if (!back.ok) throw new Error(back.message);
  });
  await expect(next.getByTestId('simple-mode')).toBeVisible();
  const stageOff = next.getByTestId('switch-off-stage');
  await expect(stageOff).toContainText('Stage off');
  await stageOff.getByRole('button', { name: 'Turn on Stage' }).click();
  await expect(stageOff).toHaveCount(0);
  expect(await switches(next)).toEqual({ audience: true, stage: true });
  await again.app.close();
});

// ---- Session 51: the reviewers' S2 items ----------------------------------------------------------------------

/** The change waiting for Keep these screens?, as the main process has it. */
const pending = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.screens.pending());

/**
 * The top bar as laid out now (Session 51, S2-3): its name, every button and the states' panel inside the window,
 * none over another, each button's words fitting, nothing scrolling sideways; and what the states' panel holds (ON
 * AIR, REC and No sound, the network's badge, LIVE's or Off's) inside it, in sight.
 */
async function expectTopBarFits(win: Page, what: string): Promise<void> {
  // Measured as drawn: two frames for what fits itself to the change (ResizeObserver), and its motion ended.
  await win.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await settled(win);
  const problems = await win.evaluate(() => {
    const out: string[] = [];
    const vw = window.innerWidth;
    if (document.documentElement.scrollWidth > vw) {
      // Which parts go past the window's right edge, the furthest first, so a failure names them. Each is named by
      // its nearest test id, its own or a parent's, and only once, so one wide part's children cannot fill the list.
      const furthest = new Map<string, number>();
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const right = el.getBoundingClientRect().right;
        if (right <= vw + 0.5) continue;
        const part = el.closest<HTMLElement>('[data-testid]')?.dataset['testid'] ?? el.tagName.toLowerCase();
        furthest.set(part, Math.max(right, furthest.get(part) ?? right));
      }
      const past = [...furthest]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([part, right]) => `${part} to ${right.toFixed(0)}`);
      out.push(
        `the page scrolls sideways (${String(document.documentElement.scrollWidth)} > ${String(vw)}: ${past.join(', ')})`,
      );
    }
    const header = document.querySelector('[data-testid="app-header"]');
    const states = document.querySelector('[data-testid="header-states"]');
    if (!header || !states) return ['no top bar'];
    if (header.scrollWidth > header.clientWidth + 1) out.push('the top bar scrolls sideways');
    const name = (el: Element) =>
      el.getAttribute('aria-label') ?? el.getAttribute('data-testid') ?? el.textContent.trim().slice(0, 40);
    const box = (el: Element) => el.getBoundingClientRect();
    const parts = [...header.querySelectorAll('h1, button'), states].filter((el) => box(el).width > 0);
    for (const el of parts) {
      const r = box(el);
      if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5)
        out.push(`${name(el)} is cut off by the window edge`);
      if (el instanceof HTMLButtonElement && el.scrollWidth > el.clientWidth + 1)
        out.push(`${name(el)}: its words do not fit`);
    }
    parts.forEach((one, i) => {
      for (const other of parts.slice(i + 1)) {
        if (one.contains(other) || other.contains(one)) continue;
        const a = box(one);
        const b = box(other);
        const overlap =
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        if (overlap) out.push(`${name(one)} is over ${name(other)}`);
      }
    });
    const panel = box(states);
    for (const el of states.querySelectorAll(
      '[data-testid="on-air"], [data-testid="rec"], [data-testid="no-sound"], [data-testid="network-badge"], [data-badge]',
    )) {
      const r = box(el);
      if (r.width === 0) out.push(`${name(el)} cannot be seen`);
      else if (r.left < panel.left - 0.5 || r.right > panel.right + 0.5)
        out.push(`${name(el)} spills out of the states' panel`);
    }
    return out;
  });
  expect(problems, what).toEqual([]);
}

/**
 * ON AIR and REC in the top bar (Session 51, S2-3's review), and No sound when asked, as the stream's state that
 * the window reads says them: the window alone is told the stream is live (or reconnecting) and recording.
 * Nothing is started or sent anywhere.
 */
async function onAirAndRec(
  app: ElectronApplication,
  win: Page,
  live: 'live' | 'reconnecting',
  noSound: boolean,
): Promise<void> {
  const status = await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());
  const told: StreamStatus = {
    ...status,
    live: { ...status.live, state: live },
    recording: { ...status.recording, state: 'recording' },
    noSound: noSound
      ? { since: 0, why: 'quiet', message: 'Placeholder: no sound has reached the stream.' }
      : null,
  };
  await app.evaluate(
    ({ BrowserWindow }, { channel, payload }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().includes('index.html'))
        ?.webContents.send(channel, payload);
    },
    { channel: IPC.stream.changed, payload: told },
  );
  await expect(win.getByTestId('on-air')).toHaveText(live === 'live' ? 'On air' : 'On air · reconnecting');
  await expect(win.getByTestId('rec')).toBeVisible();
  await expect(win.getByTestId('no-sound')).toHaveCount(noSound ? 1 : 0);
}

/**
 * The window at this size once the columns have taken it: Layout.tsx reads the width on `resize`, after Playwright's
 * change (gate4's macOS run 46978121290 measured 1145 > 1024 44 ms after 1280 → 1024). As a25-ui1-depth-targets'
 * sizeColumns waits: the live column's splitter has this width's maximum (room − middle − least left).
 * alpha.29 moved the numbers on purpose: Pro Mode's columns are the console arrangement's (6883eeb92 grid, 96a5ae10b
 * sizing; ui29 design-zones/BUILD-SPEC.md §2: 224 · 1fr · 300 at 1024), and its splitters lie over the columns with no
 * room of their own (arrangement-grid.css `.arrangement-divider`), so the most is the window less the 400 px middle and
 * the playlists' least 224 (arrangement-columns.ts `liveMax`; arrangement-columns.test.tsx: [224, '1fr', 400] at 1024):
 * 400 at 1024 (alpha.28: 380, Layout.tsx's 1 px dividers and least 242), at 1280 still 620.
 */
async function atSize(win: Page, width: number, height: number): Promise<void> {
  await win.setViewportSize({ width, height });
  await expect(win.getByRole('separator', { name: 'Resize the live column', exact: true })).toHaveAttribute(
    'aria-valuemax',
    String(consoleColumn(width, 'live').max),
  );
}

test('the top bar fits at 1024 × 645 and 1280 × 720 with Phones on: nothing cut off, nothing over another, no sideways scroll', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  await networkOn(win);
  const header = win.getByTestId('app-header');
  await expect(header.getByTestId('network-badge')).toBeVisible();
  // No button says who is at the controls (Session 54, E5: roles are gone).
  await expect(header.getByTestId('role-chip')).toHaveCount(0);
  const sizes = [
    [1024, 645],
    [1280, 720],
  ] as const;
  for (const [width, height] of sizes) {
    await atSize(win, width, height);
    await expectTopBarFits(win, `the top bar at ${String(width)} × ${String(height)}, with Phones on`);
    // Crowded, its buttons keep their names for the keyboard and screen readers; Screens and the switches their words.
    for (const words of ['Stream', 'Phones', 'Simple Mode'])
      await expect(header.getByRole('button', { name: words, exact: true })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Screens', exact: true })).toContainText('Screens');
    await expect(header.getByTestId('switch-audience')).toContainText('On');
    await expect(header.getByTestId('switch-stage')).toContainText('On');
  }
  // On air and recording too, and reconnecting, or with No sound: still nothing cut off or over another.
  const streams = [
    { live: 'live', noSound: false, words: 'on air and recording' },
    { live: 'reconnecting', noSound: false, words: 'reconnecting and recording' },
    { live: 'live', noSound: true, words: 'on air and recording, with no sound' },
  ] as const;
  for (const [width, height] of sizes)
    for (const stream of streams) {
      await atSize(win, width, height);
      await onAirAndRec(app, win, stream.live, stream.noSound);
      const where = `the top bar at ${String(width)} × ${String(height)}, ${stream.words}`;
      await expectTopBarFits(win, where);
      // The compact header must keep the same 48 px live-line minimum as the word-return breakpoints below.
      const line = (await win.getByTestId('live-text').boundingBox())?.width ?? 0;
      expect(line, `${where}: what is live keeps 48 px`).toBeGreaterThanOrEqual(47.5);
    }
  await app.close();
});

/*
 * The top bar's words (alpha.24, uitop; the release lead's review S3): Simple Mode, Picture in Picture, Phones and
 * Stream may each show its icon alone. alpha.28 gave each a width of its own to show its words from (top-bar.ts
 * WORDS_FROM; Design A, below). alpha.29's arranged top bar draws them otherwise (the lead's re-pin of 16 Dec 2026,
 * after Windows part 4 found these tests still on alpha.28's widths):
 * - below 1440 px each is its icon alone, 32 px square, its words its name and in its tooltip (header-arrangement.css
 *   `@media (width < 1440px)`, badcdf7ba3, the parity photos);
 * - from 1440 px its words show exactly where the bar marks room for them, data-header-words-fit (top-bar-fold.ts,
 *   9f117c0018: ruling A, the group's words the first to give way as the bar narrows).
 * With Phones off and on, on air as the stream says it longest (reconnecting and REC, or No sound), the bar fits and
 * what is live keeps 48 px.
 */
const TOP_BAR_BUTTON: Record<IconAloneButton, (header: Locator) => Locator> = {
  simple: (h) => h.getByRole('button', { name: 'Simple Mode', exact: true }),
  pip: (h) => h.getByTestId('open-pip'),
  phones: (h) => h.getByTestId('open-network'),
  stream: (h) => h.getByTestId('open-stream'),
};
/** Each one's words: its name, and the start of its tooltip (Header.tsx). */
const GROUP_WORDS: Record<IconAloneButton, string> = {
  stream: 'Stream',
  phones: 'Phones',
  pip: 'Picture in Picture',
  simple: 'Simple Mode',
};
/** Its icon alone, its words still its name and in its tooltip, as the pointer rests on it. */
async function iconsAloneNamed(win: Page, header: Locator, where: string): Promise<void> {
  for (const b of MAY_SHOW_ICON_ALONE) {
    const button = TOP_BAR_BUTTON[b](header);
    if (b === 'simple') {
      await expect(button.locator('.console-mode-label-short')).toBeVisible();
      await expect(button.locator('.console-mode-label-short')).toHaveText('Simple');
      expect(
        (await button.boundingBox())?.width,
        `${where}: the approved mode target`,
      ).toBeGreaterThanOrEqual(44);
    } else expect((await button.boundingBox())?.width, `${where}: ${b}'s icon alone`).toBe(32);
    await expect(button, `${where}: ${b}'s words its name`).toHaveAccessibleName(
      new RegExp(`^${GROUP_WORDS[b]}`, 'u'),
    );
    await button.hover();
    await expect(
      win.getByRole('tooltip').filter({ hasText: GROUP_WORDS[b] }).first(),
      `${where}: ${b}'s words in its tooltip`,
    ).toBeVisible();
    await win.mouse.move(4, 400);
    await expect(win.getByRole('tooltip')).toHaveCount(0);
  }
}

test('the top bar’s words: below 1440 px each of Simple Mode, Picture in Picture, Phones and Stream is its icon alone, its words its name and tooltip; from 1440 px they show exactly where the bar marks room for them; Phones off and on, on air, the bar fits and what is live keeps 48 px (uitop; alpha.29)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const header = win.getByTestId('app-header');
  const streams = [
    { live: 'live', noSound: false, words: 'on air and recording' },
    { live: 'reconnecting', noSound: false, words: 'reconnecting and recording' },
    { live: 'live', noSound: true, words: 'on air and recording, with no sound' },
  ] as const;
  // alpha.28's widths for Simple Mode (1248 Phones off, 1504 Phones on), each side of 1440, and a wide window.
  const widths = [1248, 1439, 1440, 1504, 1920] as const;
  const withWords: string[] = [];
  /** Below 1440 its icon alone; from 1440 its words exactly where the bar marks room for them. */
  const wordsWhereMarked = async (where: string, width: number) => {
    const fit = (await header.getAttribute('data-header-words-fit')) !== null;
    const shown = width >= 1440 && fit;
    if (shown) withWords.push(where);
    for (const b of MAY_SHOW_ICON_ALONE) {
      const drawn = (await TOP_BAR_BUTTON[b](header).boundingBox())?.width ?? 0;
      if (b === 'simple') {
        await expect(TOP_BAR_BUTTON[b](header).locator('.console-mode-label-short')).toBeVisible();
        await expect(TOP_BAR_BUTTON[b](header).locator('.console-mode-label-short')).toHaveText('Simple');
        expect(drawn, `${where}: the approved Simple mode target`).toBeGreaterThanOrEqual(44);
        continue;
      }
      if (shown) expect(drawn, `${where}: ${b} with its words, the bar marking room`).toBeGreaterThan(40);
      else
        expect(drawn, `${where}: ${b}'s icon alone (${width < 1440 ? 'below 1440' : 'no room marked'})`).toBe(
          32,
        );
    }
  };
  // First, nothing on air, Phones off, in a wide window: the most room the words have (on air, the bar's ON AIR, REC
  // and No sound take it).
  await win.setViewportSize({ width: 1920, height: 720 });
  await expectTopBarFits(win, 'Phones off at 1920 px, nothing on air');
  await wordsWhereMarked('Phones off at 1920 px, nothing on air', 1920);
  for (const crowded of [false, true]) {
    if (crowded) {
      await networkOn(win);
      await expect(header.getByTestId('network-badge')).toBeVisible();
    }
    const said = crowded ? 'Phones on' : 'Phones off';
    for (const width of widths) {
      await win.setViewportSize({ width, height: 720 });
      for (const stream of streams) {
        await onAirAndRec(app, win, stream.live, stream.noSound);
        const where = `${said} at ${String(width)} px, ${stream.words}`;
        await expectTopBarFits(win, where);
        const line = (await win.getByTestId('live-text').boundingBox())?.width ?? 0;
        expect(line, `${where}: what is live keeps 48 px`).toBeGreaterThanOrEqual(47.5);
        await wordsWhereMarked(where, width);
      }
    }
    await win.setViewportSize({ width: 1248, height: 720 });
    await expectTopBarFits(win, `${said} at 1248 px`);
    await iconsAloneNamed(win, header, `${said} at 1248 px`);
  }
  // The words come back where the bar has room for them (from 1440, as it measures), not nowhere.
  test.info().annotations.push({ type: 'the group’s words shown', description: withWords.join('; ') });
  expect(withWords.length, 'the group’s words shown in some window from 1440 px').toBeGreaterThan(0);
  await app.close();
});

/*
 * Design A (alpha.28, P6; the owner, 10 Dec: "Design A (Recommended)") said every button's words at 1280 × 720 with
 * Phones off. alpha.29's arranged top bar (the lead's re-pin of 16 Dec 2026): Stream, Phones, Picture in Picture and
 * Simple Mode are their icons alone below 1440 px, 32 px square, each's words its name and in its tooltip
 * (header-arrangement.css, badcdf7ba3, the parity photos); Screens, Audience and Stage say theirs. On air as the stream
 * says it longest the bar still fits and what is live keeps 48 px.
 */
test('at 1280 × 720 with Phones off Simple Mode, Picture in Picture, Phones and Stream are their icons alone, their words their names and tooltips, Screens, Audience and Stage say theirs, and on air the bar fits and what is live keeps 48 px (alpha.28 Design A; alpha.29)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await atSize(win, 1280, 720);
  const header = win.getByTestId('app-header');
  await expect(header.getByTestId('network-badge')).toHaveCount(0);
  const said = async (where: string) => {
    for (const b of MAY_SHOW_ICON_ALONE) {
      const button = TOP_BAR_BUTTON[b](header);
      if (b === 'simple') {
        // Owner-approved Console uses the short Simple label, rather than the retired mode icon.
        const label = button.locator('.console-mode-label-short');
        await expect(label).toHaveText('Simple');
        await expect(label).toBeVisible();
        expect((await button.boundingBox())?.width, `${where}: the mode target`).toBeGreaterThanOrEqual(44);
        expect(
          await label.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const ink = range.getBoundingClientRect();
            const button = el.closest('button')?.getBoundingClientRect();
            return (
              button !== undefined && ink.width > 0 && ink.left >= button.left && ink.right <= button.right
            );
          }),
          `${where}: whole Simple label`,
        ).toBe(true);
      } else expect((await button.boundingBox())?.width, `${where}: ${b}'s icon alone`).toBe(32);
      await expect(button, `${where}: ${b}'s words its name`).toHaveAccessibleName(
        new RegExp(`^${GROUP_WORDS[b]}`, 'u'),
      );
    }
    await expect(header.getByRole('button', { name: 'Screens', exact: true })).toContainText('Screens');
    await expect(header.getByTestId('switch-audience')).toContainText(/On|Off/u);
    await expect(header.getByTestId('switch-stage')).toContainText(/On|Off/u);
  };
  await said('nothing on air');
  await expectTopBarFits(win, 'the top bar at 1280 × 720, Phones off');
  await iconsAloneNamed(win, header, 'the top bar at 1280 × 720, Phones off');
  for (const stream of [
    { live: 'live', noSound: false, words: 'on air and recording' },
    { live: 'reconnecting', noSound: false, words: 'reconnecting and recording' },
    { live: 'live', noSound: true, words: 'on air and recording, with no sound' },
  ] as const) {
    await onAirAndRec(app, win, stream.live, stream.noSound);
    const where = `the top bar at 1280 × 720, Phones off, ${stream.words}`;
    await said(where);
    await expectTopBarFits(win, where);
    const line = (await win.getByTestId('live-text').boundingBox())?.width ?? 0;
    expect(line, `${where}: what is live keeps 48 px`).toBeGreaterThanOrEqual(47.5);
  }
  await app.close();
});

test('Stage off and on again moves nothing in the top bar: On and Off keep the same room (uitop, lead 2’s hands-on pass)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  const header = win.getByTestId('app-header');
  const stage = header.getByTestId('switch-stage');
  await expect(stage).toBeEnabled();
  /**
   * Where each of the top bar group's buttons is, from the group's end, and how wide: the switches' own room (the
   * page's own scroll, which moved the whole group, is checked apart, below).
   */
  const places = () =>
    header.locator('[data-top-group]').evaluate((group) => {
      const end = group.getBoundingClientRect().right;
      return [...group.querySelectorAll('button')].map((b) => {
        const r = b.getBoundingClientRect();
        return [end - r.x, r.width];
      });
    });
  /**
   * The page's own scroll: its room and what it holds, the same either way. With Stage off, the status bar's Stage off
   * and its Turn on (28 px tall in a 28 px bar) made it 3 px taller than the window (720, 723 on CI's Windows, run
   * a22-uitop-1127-093143-70913), so the page scrolled and its scrollbar took 10 px from the whole window.
   */
  const page = () =>
    win.evaluate(() => {
      const d = document.documentElement;
      return { width: [d.clientWidth, d.scrollWidth], height: [d.clientHeight, d.scrollHeight] };
    });
  const before = await places();
  const was = (await stage.getAttribute('aria-checked')) === 'true';
  const room = await page();
  expect(room.height[1], 'the page fits the window').toBeLessThanOrEqual(room.height[0] ?? 0);
  // Nothing shows on a stage screen here: turned either way at once, asking nothing.
  await win.keyboard.press(`${MOD}+2`);
  await expect(stage).toHaveAttribute('aria-checked', was ? 'false' : 'true');
  expect(await page(), `Stage ${was ? 'off' : 'on'}: the page scrolls no more than before`).toEqual(room);
  expect(await places(), 'Stage the other way: every button where it was in the group, 0 px').toEqual(before);
  await win.keyboard.press(`${MOD}+2`);
  await expect(stage).toHaveAttribute('aria-checked', was ? 'true' : 'false');
  expect(await places()).toEqual(before);
  await app.close();
});

test('a hall screen switched off, turned off and on again in Screens, asks nothing; Audience on, it is back where it was', async () => {
  test.setTimeout(120_000);
  // Keep these screens? asks here, as it does for the operators.
  const { app } = await launchApp({ ...OUTPUTS, DRASHTI_TEST_KEEP_SCREENS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const hall = await setUpScreen(win, 'Main Hall', 0);
  await expect.poll(() => openRoles(app)).toEqual(['audience']);
  const place = await standing(win, hall);
  expect(place?.state).toBe('showing');
  // Nothing up: Mod+1 turns it off at once.
  await win.keyboard.press(`${MOD}+1`);
  await expect.poll(() => openRoles(app)).toEqual([]);

  // In Screens, its On, off and on again: no output is put on a display while Audience is off, so nothing asks.
  await win.keyboard.press(`${MOD}+Shift+S`);
  const state = win.getByTestId('screen-state');
  await expect(state).toHaveText('Switched off');
  const on = win.getByTestId('screen-row').getByRole('switch', { name: 'On', exact: true });
  await on.click();
  await expect(state).toHaveText('Off');
  await on.click();
  await expect(state).toHaveText('Switched off');
  await holdStill(
    async () => (await pending(win)) === null && outputPages(app).every((p) => p.isClosed()),
    1500,
    'turned on again while Audience is off, nothing is asked and nothing opens',
  );
  await expect(win.getByTestId('keep-screens')).toHaveCount(0);
  expect(await standing(win, hall)).toEqual({ state: 'switched-off', displayId: place?.displayId });
  await win.keyboard.press('Escape');
  await expect(win.locator('[aria-modal="true"]')).toHaveCount(0);

  // Audience on: on the display it was on, never asked.
  await win.getByTestId('switch-off-audience').getByRole('button', { name: 'Turn on Audience' }).click();
  await expect.poll(() => openRoles(app)).toEqual(['audience']);
  expect(await standing(win, hall)).toEqual({ state: 'showing', displayId: place?.displayId });
  expect(await pending(win)).toBeNull();
  await expect(win.getByTestId('keep-screens')).toHaveCount(0);
  await app.close();
});

test('the screens dashboard shows a switched-off screen as off, never its last picture', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(OUTPUTS);
  const win = await operatorPage(app);
  await operatorReady(win);
  const hall = await setUpScreen(win, 'Main Hall', 0);
  await expect.poll(() => openRoles(app)).toEqual(['audience']);
  await win.getByTestId('screens-summary').click();
  const card = win.locator(`[data-testid="dashboard-display"][data-screen="${hall}"]`);
  // Its picture first, as it shows the show (taken every 3 s while the dashboard is open).
  await expect(card.getByTestId('dashboard-thumb')).toBeVisible({ timeout: 20_000 });
  /** Audience off or on, as the switch does (the dashboard has the keyboard while it is open). */
  const audience = (on: boolean) =>
    win.evaluate(async (isOn) => {
      const turned = await (globalThis as PageGlobals).drashti.screenSwitches.turn('audience', isOn);
      if (!turned.ok) throw new Error(turned.message);
    }, on);

  await audience(false);
  await expect.poll(() => openRoles(app)).toEqual([]);
  await expect(card.getByTestId('dashboard-state')).toHaveText('Audience off');
  await expect(card.getByTestId('dashboard-thumb')).toHaveCount(0);
  await expect(card.getByTestId('dashboard-no-picture')).toHaveText('This computer’s desktop');
  // Past the next picture or two the dashboard takes: its last one never comes back while it is off.
  await holdStill(
    async () => (await card.getByTestId('dashboard-thumb').count()) === 0,
    4000,
    'a switched-off screen shows no picture on the dashboard',
  );

  // On again: showing, with a picture of its own again.
  await audience(true);
  await expect(card.getByTestId('dashboard-state')).toHaveText('Showing');
  await expect(card.getByTestId('dashboard-thumb')).toBeVisible({ timeout: 20_000 });
  await app.close();
});

test('in the first moments, before the window knows which screens are open, turning one off asks', async () => {
  test.setTimeout(150_000);
  const { app, userData } = await launchApp(OUTPUTS);
  const win = await operatorPage(app);
  await operatorReady(win);
  await hallAndStage(win, app);
  await app.close();

  // Started again, the window told the screens 20 s after it asks for them (a test's first moments, held).
  const again = await relaunchApp(userData, { ...OUTPUTS, DRASHTI_TEST_SCREENS_LATE_MS: '20000' });
  const next = await operatorPage(again.app);
  await operatorReady(next);
  await expect.poll(() => openRoles(again.app)).toEqual(['audience', 'stage']);
  // The window does not know them yet.
  await expect(next.getByTestId('screens-summary')).toContainText('No screens set up');
  // Nothing is up, but nothing is known: asked first, the safe side.
  const ask = next.getByTestId('screen-switch-ask');
  await next.keyboard.press(`${MOD}+1`);
  await expect(ask).toContainText('Turn Audience off?');
  await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toHaveCount(0);
  expect(await switches(next)).toEqual({ audience: true, stage: true });
  expect(await openRoles(again.app)).toEqual(['audience', 'stage']);
  await again.app.close();
});

test('covering the controls: Mod+1’s question shows on that output too; Esc cancels, the output’s own answer counts, Enter turns Audience off', async () => {
  needsRealScreen();
  test.setTimeout(150_000);
  // Real outputs (CI's one display, 1024 wide): the hall's picture over the controls.
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const count = await app.evaluate(({ screen }) => screen.getAllDisplays().length);
    test.skip(count > 1, 'Another display is free: the controls move there instead of being covered');
    const controls = await app.evaluate(({ BrowserWindow, screen }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'));
      return w ? screen.getDisplayMatching(w.getBounds()).id : -1;
    });
    // On the controls' display, as Screens puts it once the operator agreed.
    await win.evaluate(async (displayId) => {
      const d = (globalThis as PageGlobals).drashti;
      const created = await d.screens.createGroup('Main Hall');
      if (!created.ok) throw new Error(created.message);
      const groupId = created.snapshot.groups.find((g) => g.name === 'Main Hall')?.id ?? '';
      const assigned = await d.screens.assignDisplay(groupId, displayId, { coverOperator: true });
      if (!assigned.ok) throw new Error(assigned.message);
    }, controls);
    const out = await windowShowing(
      app,
      (p) => p.url().includes('output.html') && !p.url().includes('identify=') && !p.isClosed(),
      'output',
    );
    // A real full-screen output draws once its fonts are in and its warm-up is done (up to 8 s on CI's Mac).
    await outputReady(out);
    await slideUp(win);
    await expect(out.locator('[data-layer="slide"]')).toContainText('Placeholder switch line one');
    const ask = win.getByTestId('screen-switch-ask');
    const big = out.getByTestId('switch-question');

    // Mod+1: asked in the window under it and, large, on the output; Turn off has the keyboard, so Enter does it.
    await win.keyboard.press(`${MOD}+1`);
    await expect(big).toContainText('Turn Audience off?');
    await expect(big).toContainText('The hall’s screens will show this computer’s desktop.');
    await expect(big).toContainText('Enter turns Audience off');
    await expectFits(big, 'Turn Audience off? on the output over the controls');
    await expect(ask.getByTestId('screen-switch-covered')).toBeVisible();
    await expect(ask.getByTestId('screen-switch-turn-off')).toBeFocused();
    // Esc: nothing changes, and the question goes from both.
    await win.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
    await expect(big).toHaveCount(0);
    expect(await switches(win)).toEqual({ audience: true, stage: true });
    expect(out.isClosed()).toBe(false);

    // The output's own Esc, as it sends it when it has the keyboard (a windowed output): the same. Answered once the
    // window's own question is open with Turn off focused, as in the first round (the output asks a moment sooner).
    await win.keyboard.press(`${MOD}+1`);
    await expect(big).toBeVisible();
    await expect(ask.getByTestId('screen-switch-turn-off')).toBeFocused();
    await out.evaluate(() => {
      void (globalThis as PageGlobals).drashti.output.switchAnswer(false);
    });
    await expect(ask).toHaveCount(0);
    await expect(big).toHaveCount(0);
    expect(await switches(win)).toEqual({ audience: true, stage: true });

    // Enter: Audience off; the output over the controls closes, and with it the question. Pressed once Turn off has the
    // keyboard, as in the first round: the output shows its question a moment before the window's has the focus (alpha.22's
    // gate, run 45399099984: an Enter 57 ms after the ask found no button there).
    await win.keyboard.press(`${MOD}+1`);
    await expect(big).toBeVisible();
    await expect(ask.getByTestId('screen-switch-turn-off')).toBeFocused();
    await win.keyboard.press('Enter');
    await expect.poll(() => switches(win)).toEqual({ audience: false, stage: true });
    await expect.poll(() => outputPages(app).filter((p) => !p.isClosed()).length).toBe(0);
    await expect(ask).toHaveCount(0);
  } finally {
    await app.close();
  }
});

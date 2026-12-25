import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { launchApp, operatorPage, operatorReady, type PageGlobals, windowShowing } from '../helpers/helpers';
import { openEditor, openToolPanel } from '../helpers/seeing/tool-window';
import { engineState } from '../helpers/shows/placeholder-slides';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Picture in Picture's own window (alpha.28 P8; the owner, 10 Dec 2026: "Opening Picture in picture opens a new tab is
 * what i wanted, in that a simpler window. not on right side, only on top, i click and a new window opens, simple way to
 * go live in picture in picture and go off live"). The top bar's Picture in Picture ↗ opens it (lit red with a dot while
 * the box is up); in it, a big Go live in Picture in Picture and a clear Go off, what to show small, where and how big
 * (the place P10's layouts take), Swap big and small, and Border and motion…. The bottom bar has no Picture in Picture
 * any more (P7): Lower Thirds there is an opener marked ↗, and the bar ends 12 px from the window's edge.
 * Its page is its own (pip.html), its bridge narrower than the Tools page's: the box's four commands and the reading it
 * needs, nothing else. Chromium's fake camera, placeholder names only. Quiet.
 */

const CAMERA = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' };

/** The window's words (test-owned: never read from the product). */
const WORDS = {
  window: 'Picture in Picture window',
  off: 'OFF',
  nothing: 'Nothing small on the screens',
  live: 'LIVE',
  goLive: 'Go live in Picture in Picture',
  isLive: 'Live in Picture in Picture',
  instead: 'Put this in instead',
  goOff: 'Go off',
  swap: 'Swap big and small',
  more: 'Border and motion…',
  slot: 'Layout',
  where: 'Where and how big',
  classic: 'Slides big, speaker small',
  sideBySide: 'Side by side',
  speakerBig: 'Speaker big, slides small',
  editLayouts: 'Edit layouts…',
  preview: 'How the audience screen will look',
} as const;

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** The box as the engine has it now. */
const pipNow = async (win: Page) => (await engineState(win)).layers.pip;

/** Chromium's fake camera named under Video inputs: its id. */
async function addCamera(win: Page, name = 'Placeholder camera'): Promise<string> {
  const device = await win.evaluate(async () => {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.find((d) => d.kind === 'videoinput' && d.label !== '')?.label ?? 'fake_device_0';
  });
  return win.evaluate(
    async ({ name, device }) => {
      const made = await (globalThis as PageGlobals).drashti.videoInputs.add({ name, device, fit: 'fit' });
      if (!made.ok) throw new Error(made.message);
      return made.view.inputs.find((i) => i.name === name)?.id ?? '';
    },
    { name, device },
  );
}

/** Whether a page is the Picture in Picture window's. */
function isPip(page: Page): boolean {
  try {
    return new URL(page.url()).pathname.endsWith('/pip.html');
  } catch {
    return false;
  }
}

/** The top bar's Picture in Picture pressed: its own window, opened (or brought forward). */
async function openFromTopBar(app: ElectronApplication, win: Page): Promise<Page> {
  await win.getByTestId('open-pip').click();
  // Found by its page, never taken as the next "window" event: another page can open first (a28-fix-pip-window).
  const page = await windowShowing(app, isPip, 'Picture in Picture');
  await expect(page.getByRole('main', { name: WORDS.window })).toBeVisible();
  return page;
}

function parts(pip: Page) {
  const kinds = pip.getByRole('radiogroup', { name: 'What to show small', exact: true });
  const slot = pip.getByTestId('pip-window-layout');
  return {
    state: pip.getByTestId('pip-window-state'),
    kinds,
    kind: (name: 'Camera' | 'Picture or video' | 'The slides') =>
      kinds.getByRole('radio', { name, exact: true }),
    camera: pip.getByRole('combobox', { name: 'Camera', exact: true }),
    slot,
    corner: (name: 'Top left' | 'Top right' | 'Bottom left' | 'Bottom right') =>
      slot.getByRole('radiogroup', { name: 'Where', exact: true }).getByRole('radio', { name, exact: true }),
    size: (name: 'Small' | 'Medium' | 'Large') =>
      slot.getByRole('radiogroup', { name: 'Size', exact: true }).getByRole('radio', { name, exact: true }),
    preview: pip.getByTestId('pip-window-preview'),
    goLive: pip.getByTestId('pip-window-go-live'),
    goOff: pip.getByTestId('pip-window-go-off'),
    swap: pip.getByTestId('pip-window-swap'),
    more: pip.getByTestId('pip-window-more'),
    look: pip.getByTestId('pip-window-look'),
  };
}

test('the top bar opens Picture in Picture’s own window; Go live in Picture in Picture puts the camera small on the screens and Go off takes it off; the top bar is lit while it is up', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(CAMERA);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const cameraId = await addCamera(win);
    const topBar = win.getByTestId('open-pip');
    await expect(topBar).toHaveAccessibleName('Picture in Picture');
    // ↗: it opens a window of its own.
    await expect(topBar.locator('[data-opens-window]')).toHaveCount(1);
    await expect(topBar).not.toHaveAttribute('data-live', 'true');

    const pip = await openFromTopBar(app, win);
    const p = parts(pip);
    // Nothing went to the operator window: no panel beside LIVE, no dialog over it.
    await expect(win.getByTestId('pip-panel')).toHaveCount(0);
    await expect(win.getByTestId('pip-dialog')).toHaveCount(0);
    // Only on top (the owner, 11 Dec 2026 ~18:27: "remove picture in picture from right side. only keep on top."; it
    // replaced his "Keep both for 28"): no Picture in Picture among Pro Mode's tools, nor its panel.
    await expect(win.getByRole('toolbar', { name: 'Tools', exact: true })).toBeVisible();
    await expect(win.getByTestId('tool-rail-picture-in-picture')).toHaveCount(0);
    await expect(win.getByTestId('tool-slot-picture-in-picture')).toHaveCount(0);

    // Off: said in words, with OFF; Go off cannot be pressed, nor Swap.
    await expect(p.state).toContainText(WORDS.off);
    await expect(p.state).toContainText(WORDS.nothing);
    await expect(p.state).not.toHaveAttribute('data-live', 'true');
    await expect(p.goLive).toHaveText(WORDS.goLive);
    await expect(p.goLive).toBeEnabled();
    await expect(p.goOff).toHaveText(WORDS.goOff);
    await expect(p.goOff).toBeDisabled();
    await expect(p.swap).toHaveText(WORDS.swap);
    await expect(p.swap).toBeDisabled();
    // The camera chosen by itself (the first thing a volunteer wants small), by its name.
    await expect(p.kind('Camera')).toHaveAttribute('aria-checked', 'true');
    // Opened by the mouse, nothing there has the keyboard (alpha.31): one kind alone looks chosen, and the show's keys are
    // the show's (pip-panel.spec). By the keyboard, the chosen kind has it (there too).
    await expect(pip.locator(':focus'), 'nothing has the keyboard').toHaveCount(0);
    await expect(p.camera).toHaveValue(cameraId);
    await expect(p.camera.locator('option:checked')).toHaveText('Placeholder camera');
    // The layout slot (P10's layouts through the window's one seam, pip-layouts-seam.ts; the pip/pipl join): the three
    // built in, the classic box chosen, and Edit layouts… (it opens the editor); then, for the classic box, where and
    // how big.
    await expect(p.slot.getByRole('heading', { name: WORDS.slot, exact: true })).toBeVisible();
    const layouts = p.slot.getByRole('radiogroup', { name: WORDS.slot, exact: true });
    await expect(layouts.getByRole('radio')).toHaveText([WORDS.classic, WORDS.sideBySide, WORDS.speakerBig]);
    await expect(layouts.getByRole('radio', { name: WORDS.classic, exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    const edit = p.slot.getByRole('button', { name: WORDS.editLayouts, exact: true });
    await expect(edit).toBeEnabled();
    await expect(p.slot.getByRole('heading', { name: WORDS.where, exact: true })).toBeVisible();
    await expect(p.corner('Bottom right')).toHaveAttribute('aria-checked', 'true');
    await expect(p.size('Medium')).toHaveAttribute('aria-checked', 'true');
    await expect(p.preview).toContainText(WORDS.preview);
    await expectNoSeriousA11yIssues(pip, 'the Picture in Picture window, off');

    // Go live: the camera small on the screens, bottom right, Medium.
    await p.goLive.click();
    await expect
      .poll(async () => {
        const box = await pipNow(win);
        return box && { source: box.source.kind, corner: box.place.corner, size: box.place.size };
      })
      .toEqual({ source: 'input', corner: 'bottom-right', size: 'medium' });
    expect((await pipNow(win))?.source).toMatchObject({ kind: 'input', inputId: cameraId });
    await expect(p.state).toHaveAttribute('data-live', 'true');
    await expect(p.state).toContainText(WORDS.live);
    await expect(p.state).toContainText('Placeholder camera');
    await expect(p.goLive).toHaveText(WORDS.isLive);
    await expect(p.goLive).toHaveAttribute('aria-disabled', 'true');
    await expect(p.goOff).toBeEnabled();
    await expect(p.swap).toBeEnabled();
    // The top bar lit red with a dot while it is up; the same name.
    await expect(topBar).toHaveAttribute('data-live', 'true');
    await expect(topBar).toHaveAccessibleName('Picture in Picture');
    await expectNoSeriousA11yIssues(pip, 'the Picture in Picture window, live');

    // Pressing Live in Picture in Picture again changes nothing.
    const before = await pipNow(win);
    await p.goLive.click({ force: true });
    expect(await pipNow(win)).toEqual(before);

    // A corner and a size move it at once.
    await p.corner('Top left').click();
    await expect.poll(async () => (await pipNow(win))?.place.corner).toBe('top-left');
    await p.size('Large').click();
    await expect.poll(async () => (await pipNow(win))?.place.size).toBe('large');

    // Something else chosen waits for Put this in instead.
    await p.kind('The slides').click();
    await expect(p.goLive).toHaveText(WORDS.instead);
    expect((await pipNow(win))?.source.kind).toBe('input');
    await p.goLive.click();
    await expect.poll(async () => (await pipNow(win))?.source.kind).toBe('slides');
    await expect(p.goLive).toHaveText(WORDS.isLive);

    // Swap big and small.
    await p.swap.click();
    await expect.poll(async () => (await pipNow(win))?.swapped).toBe(true);

    // Border and motion…: the box's border at once.
    await expect(p.more).toHaveText(WORDS.more);
    await expect(p.more).toHaveAttribute('aria-expanded', 'false');
    await p.more.click();
    await expect(p.more).toHaveAttribute('aria-expanded', 'true');
    const border = p.look.getByRole('checkbox', { name: 'Border', exact: true });
    await expect(border).toBeChecked();
    await border.click();
    await expect.poll(async () => (await pipNow(win))?.place.border).toBe(false);

    // Go off: only the box comes off; the window says so, the top bar unlit.
    await p.goOff.click();
    await expect.poll(() => pipNow(win)).toBeNull();
    await expect(p.state).not.toHaveAttribute('data-live', 'true');
    await expect(p.state).toContainText(WORDS.nothing);
    await expect(p.goLive).toHaveText(WORDS.goLive);
    await expect(p.goOff).toBeDisabled();
    await expect(topBar).not.toHaveAttribute('data-live', 'true');

    // Pressed again with the window open: the same window, brought forward; no second one.
    await openFromTopBar(app, win);
    expect(app.windows().filter((page) => page.url().includes('pip.html'))).toHaveLength(1);
  } finally {
    await app.close();
  }
});

test('a box put up elsewhere shows in the window at once, and Go off there takes it off', async () => {
  const { app } = await launchApp(CAMERA);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const pip = await openFromTopBar(app, win);
    const p = parts(pip);
    await expect(p.state).toContainText(WORDS.nothing);
    expect((await dispatch(win, { type: 'showPip', source: { kind: 'slides' } })).ok).toBe(true);
    await expect(p.state).toHaveAttribute('data-live', 'true');
    await expect(p.state).toContainText('The slides');
    // The window shows what is up: The slides chosen.
    await expect(p.kind('The slides')).toHaveAttribute('aria-checked', 'true');
    await expect(win.getByTestId('open-pip')).toHaveAttribute('data-live', 'true');
    await p.goOff.click();
    await expect.poll(() => pipNow(win)).toBeNull();
    await expect(p.state).toContainText(WORDS.nothing);
  } finally {
    await app.close();
  }
});

test('the bottom bar has no Picture in Picture (P7): Lower Thirds is an opener marked ↗; the bar’s end keeps Black-out off the window’s edge, never scrolling', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const size of [CI_WINDOW, { width: 1280, height: 720 }]) {
      await sizeOperatorWindow(app, win, size);
      const bar = win.getByTestId('layer-bar');
      const at = `${String(size.width)} × ${String(size.height)}`;
      for (const up of [false, true]) {
        if (up) expect((await dispatch(win, { type: 'showPip', source: { kind: 'slides' } })).ok).toBe(true);
        else if (await pipNow(win)) expect((await dispatch(win, { type: 'hidePip' })).ok).toBe(true);
        await expect.poll(async () => (await pipNow(win)) !== null, at).toBe(up);
        const state = `${at}, ${up ? 'a box up' : 'nothing up'}`;
        await expect(win.getByTestId('bar-pip'), state).toHaveCount(0);
        await expect(bar.locator('[data-bar-room="pip"]'), state).toHaveCount(0);
        await expect(bar.getByRole('button', { name: /Picture in Picture/u }), state).toHaveCount(0);
        await expect(bar.getByRole('group', { name: /Picture in Picture/u }), state).toHaveCount(0);
      }
      const lowerThirds = bar.getByTestId('bar-lower-thirds');
      await expect(lowerThirds).toHaveAccessibleName('Lower Thirds');
      await expect(lowerThirds).toHaveAttribute('data-opener', '');
      await expect(lowerThirds.locator('[data-opens-window]')).toHaveCount(1);
      // The bar's end: 12 px in every look, the Depth look (the window's own here) too since the owner's "Yes, 12 px"
      // (11 Dec 2026; look-depth.css, look-depth.test.ts, bar-centre.spec.ts), P7's pr-3 in the others
      // (bar-openers.test.ts). Black-out never meets the edge, and the bar never scrolls.
      // alpha.29: Pro Mode's arranged bottom strip (6d21cc92d "Arrange the bottom strip while preserving show
      // actions") sets its own ends, the same in every look (arrangement-bottom.css on
      // `[data-testid='layer-bar'][data-zone='bar'][data-arrangement-bottom='true']`, which outranks look-depth.css's).
      // 6d21cc92d made them 6 px; the lead ruled (16 Dec) that the owner's "Yes, 12 px" wins, as 6 px has no design
      // source: 4 px at the start, 12 px at the end, so this is the owner's 12 px again. Its last button, Black-out, ends
      // there.
      const ends = await win.evaluate(() => {
        const section = document.querySelector<HTMLElement>('[data-testid="layer-bar"]');
        const blackout = document.querySelector<HTMLElement>('[data-testid="blackout-button"]');
        if (!section || !blackout) throw new Error('No bar');
        return {
          arranged: section.dataset['arrangementBottom'] === 'true',
          padding: getComputedStyle(section).paddingRight,
          gap: Math.round((innerWidth - blackout.getBoundingClientRect().right) * 100) / 100,
          scrolls: section.scrollWidth > section.clientWidth,
        };
      });
      expect(ends, at).toEqual({ arranged: true, padding: '12px', gap: 12, scrolls: false });
    }
  } finally {
    await app.close();
  }
});

test('the window’s bridge is its own: the box’s commands only, nothing of Messages, Timers or the operator; and the Messages window cannot put a box up', async () => {
  const { app } = await launchApp(CAMERA);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const pip = await openFromTopBar(app, win);
    const bridge = await pip.evaluate(() => {
      const d = (globalThis as PageGlobals).drashti as unknown as Record<string, Record<string, unknown>>;
      return Object.fromEntries(
        Object.entries(d).map(([group, methods]) => [group, Object.keys(methods).sort()]),
      );
    });
    expect(bridge).toEqual({
      // The mode to read alone (alpha.31): in Simple Mode it leaves out Edit layouts…. Never to change it.
      app: ['getMode', 'onModeChanged', 'renderError'],
      engine: ['onMessage', 'snapshot', 'subscribe'],
      // Owner-approved numeric health reporting adds no output-control authority.
      health: ['report'],
      library: ['listMedia', 'onChanged'],
      pip: ['chooseLayout', 'layouts', 'onLayoutsChanged', 'openLayoutEditor', 'place'],
      // Heard, never asked: that the keyboard brought the window forward (alpha.31).
      tools: ['command', 'onByKeyboard'],
      videoInputs: ['list', 'onChanged'],
    });
    // Anything but the box's four commands is refused, and nothing changes.
    const refused = await pip.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const results = [];
      for (const command of [
        { type: 'toggleBlackout' },
        { type: 'clearAll' },
        { type: 'showMessage', text: 'Placeholder' },
        { type: 'clearLayer', layer: 'pip' },
      ])
        results.push((await d.tools.command(command as never)).ok);
      return results;
    });
    expect(refused).toEqual([false, false, false, false]);
    expect((await engineState(win)).blackout).toBe(false);
    // Its own four work.
    expect(
      await pip.evaluate(
        async () =>
          (
            await (globalThis as PageGlobals).drashti.tools.command({
              type: 'showPip',
              source: { kind: 'slides' },
            })
          ).ok,
      ),
    ).toBe(true);
    await expect.poll(async () => (await pipNow(win))?.source.kind).toBe('slides');
    expect(
      await pip.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.tools.command({ type: 'hidePip' })).ok,
      ),
    ).toBe(true);
    await expect.poll(() => pipNow(win)).toBeNull();
    // The Messages window (since alpha.28 P11 the small one New message opens) may not send the box's commands.
    const panel = await openToolPanel(win, 'messages');
    const messages = await openEditor(app, panel.getByRole('button', { name: 'New message' }), 'messages');
    const fromMessages = await messages.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      return (await d.tools.command({ type: 'showPip', source: { kind: 'slides' } })).ok;
    });
    expect(fromMessages).toBe(false);
    expect(await pipNow(win)).toBeNull();
  } finally {
    await app.close();
  }
});

test('the window’s layouts (the pip/pipl join): one chosen there is the box’s, up or next, the corners for the classic box alone; Edit layouts… opens the editor at it in Drashti’s main window; making or deleting one is not the window’s', async () => {
  const { app } = await launchApp(CAMERA);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await addCamera(win);
    const pip = await openFromTopBar(app, win);
    const p = parts(pip);
    const layouts = p.slot.getByRole('radiogroup', { name: WORDS.slot, exact: true });
    const layout = (name: string) => layouts.getByRole('radio', { name, exact: true });
    const chosenId = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.pip.layouts()).chosenId);

    // Chosen with nothing up: the next box's, remembered; a layout places its boxes itself, so no corners or sizes.
    await layout(WORDS.sideBySide).click();
    await expect(layout(WORDS.sideBySide)).toHaveAttribute('aria-checked', 'true');
    await expect.poll(chosenId).toBe('side-by-side');
    await expect(p.slot.getByRole('heading', { name: WORDS.where, exact: true })).toHaveCount(0);
    expect(await pipNow(win)).toBeNull();
    // The preview draws it as the screens will (owner look, 11 Dec): the speaker's box at Side by side's place
    // (66% from the left, 25% down, 32% x 50%), not the classic corner.
    await expect
      .poll(() =>
        pip.getByTestId('pip-window-preview-box').evaluate((el) => {
          const s = (el as HTMLElement).style;
          return [s.left, s.top, s.width, s.height].map((v) => Math.round(Number.parseFloat(v) * 100) / 100);
        }),
      )
      .toEqual([66, 25, 32, 50]);

    // Go live: the box comes up in it.
    await p.goLive.click();
    await expect.poll(async () => (await pipNow(win))?.layout?.id).toBe('side-by-side');

    // Chosen while up: the box up goes into it; Slides big is the classic box again, its corners back.
    await layout(WORDS.speakerBig).click();
    await expect.poll(async () => (await pipNow(win))?.layout?.id).toBe('speaker-big');
    await layout(WORDS.classic).click();
    await expect.poll(async () => (await pipNow(win))?.layout ?? null).toBeNull();
    await expect.poll(chosenId).toBe('slides-big');
    await expect(p.corner('Bottom right')).toBeVisible();
    // Chosen in the main window, the window follows.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.pip.chooseLayout('side-by-side'));
    await expect(layout(WORDS.sideBySide)).toHaveAttribute('aria-checked', 'true');

    // Edit layouts…: the editor in Drashti's main window, at the layout chosen.
    await p.slot.getByRole('button', { name: WORDS.editLayouts, exact: true }).click();
    const editor = win.getByTestId('pip-layout-editor');
    await expect(editor).toBeVisible();
    await expect(editor.locator('[data-layout-id="side-by-side"]')).toHaveAttribute('aria-current', 'true');
    await expectNoSeriousA11yIssues(pip, 'the Picture in Picture window, a layout chosen');

    // Making, changing and deleting a layout stay the editor's: this window's bridge has none of them.
    const own = await pip.evaluate(() => {
      const d = (globalThis as PageGlobals).drashti.pip as unknown as Record<string, unknown>;
      return ['saveLayout', 'removeLayout', 'onEditLayouts', 'savePlace'].filter((m) => m in d);
    });
    expect(own).toEqual([]);
  } finally {
    await app.close();
  }
});

/** The header's height, the state chip's place and width, its words' start, and where the window's body begins. */
const headerPlaces = (pip: Page) =>
  pip.getByTestId('pip-window-state').evaluate((state) => {
    const box = (el: Element | null | undefined) => {
      const r = el?.getBoundingClientRect();
      return r ? [r.x, r.y, r.width, r.height].map((n) => Number(n.toFixed(2))) : null;
    };
    const status = state.querySelector('[role="status"]');
    return {
      header: box(state),
      chip: box(status?.children[0]),
      words: box(status?.children[1])?.slice(0, 2) ?? null,
      body: box(document.querySelector('[data-testid="pip-window-kind"]'))?.slice(0, 2) ?? null,
    };
  });

test('the window is steady as the box goes live and off (a28-live-steady, L2 and L3): the header keeps its height, the state’s chip its width and its words their place, and Go live, Go off and Swap are show controls', async () => {
  const { app } = await launchApp(CAMERA);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const pip = await openFromTopBar(app, win);
    const p = parts(pip);
    for (const button of [p.goLive, p.goOff, p.swap])
      await expect(button).toHaveAttribute('data-show-control', '');
    await expect(p.state).toContainText(WORDS.nothing);
    const off = await headerPlaces(pip);
    expect(off.chip, 'the chip is drawn').not.toBeNull();
    expect((await dispatch(win, { type: 'showPip', source: { kind: 'slides' } })).ok).toBe(true);
    await expect(p.state).toHaveAttribute('data-live', 'true');
    const live = await headerPlaces(pip);
    expect(live.header, 'the header keeps its box').toEqual(off.header);
    expect(live.chip, 'the chip keeps its place and width').toEqual(off.chip);
    expect(live.words?.[0], 'the words start where they did').toBe(off.words?.[0]);
    expect(live.body, 'nothing under the header moves').toEqual(off.body);
    for (const button of [p.goLive, p.goOff, p.swap])
      await expect(button).toHaveAttribute('data-show-control', '');
    await p.goOff.click();
    await expect.poll(() => pipNow(win)).toBeNull();
    await expect(p.state).not.toHaveAttribute('data-live', 'true');
    expect(await headerPlaces(pip), 'off again').toEqual(off);
  } finally {
    await app.close();
  }
});

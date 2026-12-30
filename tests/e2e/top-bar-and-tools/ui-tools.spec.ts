import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { activePaint } from '../helpers/seeing/approved-appearance-axis';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { selectLiveTool } from '../helpers/seeing/live-tools';
import { editorClosed, openEditor } from '../helpers/seeing/tool-window';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The tools under LIVE are labelled (alpha.28 UI, Direction A; ui29 R2): each shows its name, not an icon alone, in two
 * columns below 1360 px wide and one from 1360 up, and an open tool's panel lies right under its own button, across the
 * column's width (no 40 px icon rail beside it). Until the owner's look at 11 Dec 2026 ~18:27 it lay under all of them
 * ("opening audio, and all features are as it is, but then i realised audio tab opened underneath. why this logic?
 * doesnt make sense."; his card answer: "Right under its button (Recommended)").
 *
 * alpha.29: Pro opens in the Console arrangement (68105b6ba), whose tools are chips in the top bar's one row, each its
 * icon over its short name (BUILD-SPEC.md §2: "Top bar: 30 px round chips with 11 px names, in a 60 px column"; the
 * approved mock's `.tool`, design-zones/mock.src.html:24, and its short names, :242; 2d2aa5976 tool-rail-layout.ts
 * toolChipCaption, tool-rail-placement.css), and the open tool's panel lies in the open tool's own place right under
 * LIVE (BUILD-SPEC.md §2 A, "right: LIVE, open tool, Sound desk"; eb8aa9072's `tool` slot; HANDOVER-codex-ui29-live.md
 * :163, "panel in arrangement TOOL space"). Below 1440 px the top bar folds QR code, MIDI and OSC into More
 * (ArrangementLiveTools.tsx useCompactTools; BUILD-SPEC.md §2 names 1024); whether it folds at 1280 is the owner's open
 * question, so nothing here depends on it there: the row's count is pinned only where the notes and the code agree.
 *
 * alpha.31: the approved Console keeps the ten tools in a rail down the window's far right, all of them at every width
 * and none in More (DESIGN.md, "tools down the far right", "All ten tools are in view at 1024 × 700"; the owner chose it on
 * 19 and 20 Dec 2026). So what was held of the top bar's row is held of the rail's column. The chips' own sizes and
 * colours are not held here.
 */

/** The short names the chips show (mock.src.html:242, tool-rail-layout.ts). */
const CHIP_NAMES: Record<string, string> = {
  'tool-rail-audio': 'Audio',
  'tool-rail-stage': 'Stage',
  'tool-rail-messages': 'Messages',
  'tool-rail-chat': 'Chat',
  'tool-rail-timers': 'Timers',
  'tool-rail-lower-thirds': 'Lower 3rds',
  'tool-rail-video-inputs': 'Video in',
  'tool-rail-qr-code': 'QR',
  'tool-rail-midi': 'MIDI',
  'tool-rail-osc': 'OSC',
};

/** LIVE's own place in the arranged grid, and the open tool's under it. */
const LIVE_SLOT = '[data-arrangement-slot="live"]';
const TOOL_SLOT = '[data-arrangement-slot="tool"]';

/**
 * The room Console gives the open tool's sides where the window has it (the owner, 20 Dec 2026, "a few spacing would be
 * good"; console-look.css --room-tool-body-pad: 0 px in a small window, 4 px in a large one), never more.
 */
const sidePad = async (win: Page) => {
  const pad = await win
    .getByTestId('tool-drawer-scroll')
    .evaluate((box) => Number.parseFloat(getComputedStyle(box).paddingLeft));
  expect([0, 4], 'the room at the open tool’s sides').toContain(pad);
  return pad;
};

for (const size of [
  { width: 1280, height: 720 },
  { width: 1512, height: 982 },
]) {
  test(`the tools show their names, in the rail's one column at the window's far right, at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const tools = win.getByRole('toolbar', { name: 'Tools' });
      const audio = tools.getByRole('button', { name: 'Audio', exact: true });
      await expect(audio).toBeVisible();
      await expect(audio).toContainText('Audio');
      // Each of the ten with its name drawn whole under its icon (not an icon alone), in one column right of every other
      // place, none over another, each at least 32 px (DESIGN.md: "Every target is at least 32 px"), all in the window.
      const layout = () =>
        tools.evaluate((bar, names) => {
          const buttons = [...bar.querySelectorAll<HTMLElement>('button')];
          const boxes = buttons.map((b) => b.getBoundingClientRect());
          const labelled = buttons.every((b) => {
            const want = names[b.dataset['testid'] ?? ''];
            const name = [...b.querySelectorAll<HTMLElement>('span')].find((s) => s.textContent === want);
            const drawn = name?.getBoundingClientRect();
            const icon = b.querySelector('[data-tool-icon]')?.getBoundingClientRect();
            return (
              name !== undefined &&
              drawn !== undefined &&
              icon !== undefined &&
              drawn.width > 1 &&
              drawn.height > 1 &&
              name.scrollWidth <= name.clientWidth &&
              drawn.top >= icon.bottom - 0.5
            );
          });
          const live = document.querySelector('[data-testid="column-right"]')?.getBoundingClientRect();
          return {
            ids: buttons.map((b) => b.dataset['testid'] ?? ''),
            labelled,
            oneColumn: boxes.every((b) => Math.abs(b.left - (boxes[0]?.left ?? 0)) < 1),
            inOrder: boxes.every((b, i) => i === 0 || b.top >= (boxes[i - 1]?.bottom ?? Infinity) - 0.5),
            farRight: live !== undefined && boxes.every((b) => b.left >= live.right - 0.5),
            targets: boxes.every((b) => b.width >= 32 && b.height >= 32),
            whole: boxes.every((b) => b.top >= 0 && b.bottom <= innerHeight && b.right <= innerWidth),
          };
        }, CHIP_NAMES);
      await expect.poll(layout).toEqual({
        ids: Object.keys(CHIP_NAMES),
        labelled: true,
        oneColumn: true,
        inOrder: true,
        farRight: true,
        targets: true,
        whole: true,
      });
      await audio.click();
      // Right under LIVE, in the open tool's place (BUILD-SPEC.md §2 A), at that place's own left edge.
      const drawer = win.getByTestId('tool-drawer');
      const [slot, live, body] = await Promise.all([
        win.locator(TOOL_SLOT).boundingBox(),
        win.locator(LIVE_SLOT).boundingBox(),
        drawer.boundingBox(),
      ]);
      if (!slot || !live || !body) throw new Error('No LIVE, open tool’s place or drawer');
      expect(
        await drawer.evaluate((d) =>
          d.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot'),
        ),
        'the open tool in its own place',
      ).toBe('tool');
      expect(body.y, 'the open tool lies under LIVE').toBeGreaterThanOrEqual(live.y + live.height - 1);
      expect(body.y, 'right under it').toBeLessThanOrEqual(live.y + live.height + 5);
      const pad = await sidePad(win);
      expect(Math.abs(body.x - slot.x - pad), 'at the same left edge').toBeLessThanOrEqual(1);
    } finally {
      await app.close();
    }
  });
}

/*
 * P4b (alpha.28 UI): the open tool tied to its panel. The panel lies right under its button's row (the owner, 11 Dec
 * 2026) and outside the toolbar (ARIA allows only the toolbar's items inside it), so the open button draws the tie: a
 * bar along its own bottom edge, inside
 * its border, in the brand's gold since Signature 3 (alpha.28 P12, brand.ts: the look's accent where no gold holds;
 * Highlight in forced colours), and no closed button has one. Its aria-controls names
 * the panel, and the drawer keeps its named stop while LIVE stands.
 *
 * alpha.29: the chip in the top bar and its panel in the open tool's place right under LIVE (BUILD-SPEC.md §2 A;
 * HANDOVER-codex-ui29-live.md:163, "panel in arrangement TOOL space"), outside the toolbar still; the open chip keeps
 * alpha.28's gold bar along its own bottom, inside it (CHANGES-29.md Layout §4, "The open tool keeps alpha.28's gold
 * bar"; 5b2f90ee4 "Keep arranged tool selection markers inside their triggers"), and its aria-controls names the panel.
 * Every button of the toolbar is read by its own test id, More's too where the top bar has one.
 */

/** The bars drawn along a tool button's bottom edge: each one's box against the button's, and its colour. */
const bars = (win: Page, testid: string) =>
  win.getByTestId(testid).evaluate((button) => {
    const box = button.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(button).borderBottomWidth);
    return [...button.querySelectorAll<HTMLElement>('[data-tool-open-bar]')].map((bar) => {
      const r = bar.getBoundingClientRect();
      const drawn = getComputedStyle(bar);
      return {
        hidden: bar.getAttribute('aria-hidden') === 'true',
        // Inside the border, on the bottom edge, at least 2 px tall, across most of the button.
        onEdge: r.bottom <= box.bottom - border + 0.01 && r.bottom >= box.bottom - border - 2.01,
        tall: r.height >= 2,
        across: r.width >= box.width * 0.75 && r.left >= box.left && r.right <= box.right,
        colour: drawn.backgroundColor,
        // Seen against the button it sits in (forced colours may repaint both).
        differs: drawn.backgroundColor !== getComputedStyle(button).backgroundColor,
        seen: drawn.display !== 'none' && drawn.visibility === 'visible' && drawn.opacity === '1',
      };
    });
  });

for (const size of [
  { width: 1280, height: 720 },
  { width: 1512, height: 982 },
]) {
  test(`the open tool's button stands in a ring of the colour's own (in forced colours a bar at its bottom) and names its panel, at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const tools = win.getByRole('toolbar', { name: 'Tools' });
      // alpha.31 (the owner's approved picture, 22 Dec 2026): the open one in a ring all round, in place of the bar.
      const ring = (id: string) =>
        win
          .getByTestId(id)
          .evaluate(
            (el) =>
              /^(rgb\([^)]*\)) 0px 0px 0px 2px inset/u.exec(getComputedStyle(el).boxShadow)?.[1] ?? null,
          );
      const ids = await tools
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((b) => b.dataset['testid'] ?? ''));
      expect(ids.length).toBeGreaterThan(4);
      for (const id of ids) expect(await bars(win, id), `${id}: no tool open, no bar`).toEqual([]);

      const audio = win.getByTestId('tool-rail-audio');
      await audio.click();
      await expect(audio).toHaveAttribute('aria-expanded', 'true');
      const drawn = (await ring('tool-rail-audio')) ?? '';
      const own = activePaint((await win.locator('html').getAttribute('data-appearance')) ?? '');
      const hex = `#${(drawn.match(/\d+/gu) ?? []).map((c) => Number(c).toString(16).padStart(2, '0')).join('')}`;
      for (const ground of [own.s1, own.s2, own.s3])
        expect(contrastRatio(hex, ground), `the ring ${hex} on ${ground}`).toBeGreaterThanOrEqual(3);
      expect(
        (await bars(win, 'tool-rail-audio')).map((bar) => bar.seen),
        'no bar beside it',
      ).toEqual([false]);
      for (const id of ids.filter((i) => i !== 'tool-rail-audio')) {
        expect(await bars(win, id), `${id}: closed, no bar`).toEqual([]);
        expect(await ring(id), `${id}: closed, no ring`).toBeNull();
      }

      // The panel its aria-controls names: there, shown, in the open tool's place right under LIVE and outside the
      // toolbar.
      const panelId = await audio.getAttribute('aria-controls');
      expect(panelId).toBeTruthy();
      const where = await win.evaluate(
        ({ id, live: liveSlot }) => {
          const panel = document.getElementById(id);
          const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
          const live = document.querySelector(liveSlot);
          if (!panel || !bar || !live) return null;
          const gap = panel.getBoundingClientRect().top - live.getBoundingClientRect().bottom;
          return {
            outside: !bar.contains(panel),
            shown: !panel.hidden && panel.getBoundingClientRect().height > 0,
            place: panel.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null,
            under: gap >= -0.5 && gap <= 5,
          };
        },
        { id: panelId ?? '', live: LIVE_SLOT },
      );
      expect(where).toEqual({ outside: true, shown: true, place: 'tool', under: true });
      // While LIVE stands the drawer is a named stop of its own: the open tool's name.
      const drawer = win.getByTestId('tool-drawer-scroll');
      if ((await drawer.getAttribute('tabindex')) === '0')
        await expect(drawer).toHaveAttribute('aria-label', 'Audio');

      // In forced colours the bar is still drawn, in the system's colour for what is chosen.
      await win.emulateMedia({ forcedColors: 'active' });
      const forced = await bars(win, 'tool-rail-audio');
      expect(forced.map((b) => ({ ...b, colour: b.colour !== 'rgba(0, 0, 0, 0)' }))).toEqual([
        { hidden: true, onEdge: true, tall: true, across: true, colour: true, differs: true, seen: true },
      ]);
      await win.emulateMedia({ forcedColors: 'none' });

      // Pressed again it closes: no bar anywhere, no panel named.
      await audio.click();
      await expect(audio).toHaveAttribute('aria-expanded', 'false');
      expect(await audio.getAttribute('aria-controls')).toBeNull();
      // Its ring fades as it lets go: on a busy computer a last bit of it was still there at the first look.
      await expect.poll(() => ring('tool-rail-audio'), { timeout: 1000 }).toBeNull();
      for (const id of ids) {
        expect(await bars(win, id), `${id}: closed again, no bar`).toEqual([]);
        expect(await ring(id), `${id}: closed again, no ring`).toBeNull();
      }
    } finally {
      await app.close();
    }
  });
}

/*
 * P4c (alpha.28 UI): each tool shows its own status in its button, in place of alpha.27's separate line of rooms above
 * the tools. A running timer's mark lies in the Timers button's own line, inside its padding: its tone's icon at every
 * width, its words one a row (from 1360 px) only, the whole words in the button's description and tip. Nothing moves as
 * it starts (no button, the grid or the panel under it), and the change is said once, outside the toolbar.
 *
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE): rewritten to the Console layout, as strict): each tool's status still
 * shows in its own chip in the top bar, as a badge of its own at the chip's top right corner, on the chip's icon row
 * above its name (2d2aa5976 "Build live monitor and canonical arranged tool host", tool-rail-placement.css
 * `.placed-tools [data-tool-status]`: absolute, top 0, right 0, inside the chip, position: relative, over its 2 px
 * padding). Its tone's icon at every width; its words never drawn in a chip (`.placed-tools [data-tool-status-words]`
 * display: none, 2d2aa5976: a chip is a 60 px column, its icon over its short name; 6d606bdb4 gave the chips their
 * identity icons), so at 1512 as at 1280 the words are where alpha.28's two-a-row buttons kept them: the chip's
 * description and tip, read whole below. Nothing moves as it starts: no chip, nor the top bar's row, nor the open
 * panel in the open tool's place under LIVE (the badge is out of the chip's flow).
 */

/**
 * A placeholder timer, made and started in the Timers tool. Its panel is on the side and New timer opens a small window
 * for the form, which closes as it saves (alpha.28 UI P11, the owner's "Messages and Timers on the side").
 */
async function startTimer(app: ElectronApplication, win: Page) {
  const toolPage = await selectLiveTool(win, 'timers');
  const timers = toolPage.getByTestId('timers');
  const editor = await openEditor(
    app,
    timers.getByRole('button', { name: 'New timer', exact: true }),
    'timers',
  );
  const form = editor.getByTestId('timer-form');
  await form.getByRole('textbox', { name: 'Timer name' }).fill('Placeholder timer');
  await form.getByRole('textbox', { name: 'Length' }).fill('5:00');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await editorClosed(app, 'timers');
  const row = timers.getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
  // Its Start in sight before anything is measured: Timers' panel is under the tools (P11), its row below the window's
  // foot at 1512 × 982 with the tools one a row, and a click first scrolls to what it presses. So what is measured
  // moving is the timer's start, not the click's reach. (alpha.29: the panel is in the open tool's place under LIVE,
  // its row brought into that place's own box, `tool-drawer-scroll`.)
  const start = row.getByRole('button', { name: 'Start', exact: true });
  await start.evaluate((button) => {
    button.scrollIntoView({ block: 'center' });
  });
  return () => start.click();
}

for (const size of [
  { width: 1280, height: 720 },
  { width: 1512, height: 982 },
]) {
  test(`a running tool's status shows in its own button, nothing moving, at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      const tools = win.getByRole('toolbar', { name: 'Tools' });
      // No separate line of running tools: the buttons hold what runs.
      await expect(win.getByTestId('tool-dock-status')).toHaveCount(0);
      await expect(win.getByRole('group', { name: 'Running tools' })).toHaveCount(0);
      await expect(tools.locator('[data-tool-status]')).toHaveCount(0);

      const start = await startTimer(app, win);
      const boxes = () =>
        tools.evaluate((bar) =>
          [bar, ...bar.querySelectorAll('button'), document.querySelector('[data-testid="tool-drawer"]')].map(
            (el) => {
              const r = (el as Element).getBoundingClientRect();
              return [r.x, r.y, r.width, r.height];
            },
          ),
        );
      const before = await boxes();
      await start();
      const button = win.getByTestId('tool-rail-timers');
      const mark = win.getByTestId('tool-status-timers');
      await expect(mark).toHaveAttribute('data-tool-status', 'running');
      expect(await mark.evaluate((m) => m.closest('button')?.dataset['testid'])).toBe('tool-rail-timers');
      await expect(tools.locator('[data-tool-status]')).toHaveCount(1);
      await expect(button).toHaveAccessibleName('Timers');
      await expect(button).toHaveAccessibleDescription('Timers: 1 running');
      await expect(mark).toHaveAttribute('aria-hidden', 'true');
      expect(await boxes(), 'no chip, nor the top bar’s row, nor the open panel under LIVE, moved').toEqual(
        before,
      );

      // alpha.29 (ARR-CONSOLE, lead-approved 16 Dec): the badge inside the chip's own box, at its top right corner (the
      // chip's padding box is the badge's containing block: top 0, right 0, 2d2aa5976), on the icon row above the chip's
      // name (alpha.28: after the name in its line), its tone's icon whole, the name whole, its words not drawn
      // (display: none in a chip at every width, 2d2aa5976; alpha.28 drew none two a row either).
      const drawn = await button.evaluate((b, caption) => {
        const box = b.getBoundingClientRect();
        const s = getComputedStyle(b);
        const inner = {
          left: box.left + parseFloat(s.borderLeftWidth),
          right: box.right - parseFloat(s.borderRightWidth),
          top: box.top + parseFloat(s.borderTopWidth),
          bottom: box.bottom - parseFloat(s.borderBottomWidth),
        };
        const markEl = b.querySelector<HTMLElement>('[data-tool-status]');
        const icon = markEl?.querySelector('svg')?.getBoundingClientRect();
        // The chip's name: its short caption (tool-rail-layout.ts toolChipCaption), as the names test reads it.
        const name =
          [...b.querySelectorAll<HTMLElement>('span')].find((x) => x.textContent === caption) ?? null;
        const words = markEl?.querySelector<HTMLElement>('[data-tool-status-words]');
        const m = markEl?.getBoundingClientRect();
        return {
          inside:
            m !== undefined &&
            m.left >= inner.left - 0.5 &&
            m.right <= inner.right + 0.5 &&
            m.top >= inner.top - 0.5 &&
            m.bottom <= inner.bottom + 0.5,
          corner:
            m !== undefined && Math.abs(m.top - inner.top) <= 0.5 && Math.abs(m.right - inner.right) <= 0.5,
          aboveName: m !== undefined && name !== null && m.bottom <= name.getBoundingClientRect().top,
          icon: icon !== undefined && icon.width >= 12 && icon.height >= 12,
          nameWhole: name !== null && name.scrollWidth <= name.clientWidth,
          words:
            words && getComputedStyle(words).display !== 'none' && words.getBoundingClientRect().width > 0
              ? { text: words.textContent, whole: words.scrollWidth <= words.clientWidth }
              : null,
        };
      }, CHIP_NAMES['tool-rail-timers']);
      expect(drawn).toEqual({
        inside: true,
        corner: true,
        aboveName: true,
        icon: true,
        nameWhole: true,
        words: null,
      });

      // Pointed at, it says under its name what goes on there (in a small window it keeps that to itself), the running timer's own time (alpha.31: a tip beside it
      // lay over LIVE and Next); a screen reader has the whole status. The pointer is still where it pressed Start, so it
      // leaves for LIVE's heading and comes back to the button, as a hand would.
      await win.bringToFront();
      await win.getByRole('heading', { name: 'LIVE', exact: true }).hover();
      await expect(win.getByRole('tooltip', { includeHidden: true })).toHaveCount(0);
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await button.hover();
      await expect(button.locator('.placed-tool-now')).toHaveText(/^\d+:\d\d left$/u);
      await expect(button).toHaveAccessibleName('Timers');
      await expect(button).toHaveAccessibleDescription('Timers: 1 running');
      await expect(win.getByRole('tooltip', { includeHidden: true })).toHaveCount(0);
      // Said once, politely, by the status region outside the toolbar.
      const region = win.getByTestId('tool-status-said');
      await expect(region).toHaveText('Timers: 1 running');
      await expect(region).toHaveAttribute('role', 'status');
      expect(await region.evaluate((r) => r.closest('[role="toolbar"]') === null)).toBe(true);
    } finally {
      await app.close();
    }
  });
}

/*
 * A tool's panel opens right under its own button (the owner, 11 Dec 2026 ~18:27: "opening audio, and all features are
 * as it is, but then i realised audio tab opened underneath. why this logic? doesnt make sense."; his card answer:
 * "Right under its button (Recommended): Audio's panel opens directly below the Audio button and the buttons under it
 * move down. One open at a time; click again to close."). Two a row, the panel spans both columns under its button's
 * row; the buttons after that row move down under it. The opened panel is scrolled into view with its button.
 *
 * alpha.29: the panel opens in the open tool's own place right under LIVE, across that place (BUILD-SPEC.md §2 A,
 * "right: LIVE, open tool, Sound desk"; HANDOVER-codex-ui29-live.md:163, "panel in arrangement TOOL space"), one at a
 * time, pressed again to close; the chips stay in the top bar's one row above it, none moving down under it; the dock
 * brings the panel's top into its own box as it opens (ToolDock.tsx, arranged: "only the tool body scrolls"), its chip
 * whole in the window. That place begins at LIVE's foot (SC-SPECS-REPORT.md's probe: the tool slot's top is LIVE's
 * bottom exactly, 331 at 1024 × 645, 353.5 from 1280 × 720) and the panel at the place's top (no drawer inset when
 * arranged, ToolDock.tsx), so 0 px under LIVE where alpha.28's grid gap gave 4: the same ±1 px about it. A tool folded
 * into More is pressed by More's item, and the focus then stays on More (ToolRail.tsx: a closed folded tool's focus is
 * its visible More trigger, never a hidden menu item).
 */

/**
 * Press a tool's own trigger: its chip, or where the top bar folds it into More, More and then its item (the menu
 * button's path, ToolRail.tsx). Gives what stands for it in the top bar's row: its chip, or More.
 */
async function pressTool(win: Page, id: string): Promise<{ own: Locator; testid: string }> {
  const trigger = win.getByTestId(`tool-rail-${id}`);
  if (await trigger.isVisible()) {
    await trigger.click();
    return { own: trigger, testid: `tool-rail-${id}` };
  }
  const more = win.getByTestId('tool-more');
  await more.click();
  await expect(trigger).toBeVisible();
  await trigger.click();
  return { own: more, testid: 'tool-more' };
}

/**
 * The top bar's row (each of the toolbar's buttons, More's too), every tool trigger's state (More's items too), the
 * open panel and its place, LIVE's foot, the open tool's box from side to side, and the box the panel scrolls in.
 */
const placed = (win: Page) =>
  win.evaluate((liveSlot) => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
    const live = document.querySelector(liveSlot);
    if (!bar || !live) throw new Error('No Tools toolbar or LIVE');
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const row = [...bar.querySelectorAll<HTMLElement>('button')].map((b) => ({
      ...box(b),
      id: b.dataset['testid'] ?? '',
    }));
    const triggers = [...document.querySelectorAll<HTMLElement>('button[data-testid^="tool-rail-"]')].map(
      (b) => ({
        id: (b.dataset['testid'] ?? '').replace('tool-rail-', ''),
        open: b.getAttribute('aria-expanded') === 'true',
        controls: b.getAttribute('aria-controls'),
      }),
    );
    const shown = [...document.querySelectorAll<HTMLElement>('[data-tool-slot]:not([hidden])')];
    const first = shown[0];
    const panel = first
      ? {
          ...box(first),
          id: first.id,
          tool: first.dataset['toolSlot'] ?? '',
          place: first.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null,
        }
      : null;
    const body = first?.closest<HTMLElement>('[data-testid="tool-drawer-scroll"]') ?? null;
    const b = body?.getBoundingClientRect();
    const across =
      b && body
        ? { left: b.left + body.clientLeft, right: b.left + body.clientLeft + body.clientWidth }
        : null;
    let scroller: HTMLElement | null = first?.parentElement ?? null;
    while (scroller) {
      const style = getComputedStyle(scroller);
      if (/(auto|scroll)/u.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight) break;
      scroller = scroller.parentElement;
    }
    const s = scroller?.getBoundingClientRect();
    const view =
      s && scroller
        ? { top: s.top + scroller.clientTop, bottom: s.top + scroller.clientTop + scroller.clientHeight }
        : { top: 0, bottom: window.innerHeight };
    return {
      row,
      triggers,
      panels: shown.length,
      panel,
      live: live.getBoundingClientRect().bottom,
      across,
      view,
      height: window.innerHeight,
    };
  }, LIVE_SLOT);

/**
 * alpha.29 (ARR-CONSOLE): what an opened tool's follow keeps in view. The top bar's chips (each of the toolbar's
 * buttons, More's too), the open panel's box (and whether the tools' box holds it), LIVE's foot, and the box the panel
 * scrolls in: the open tool's place's own, ToolDock.tsx's `tool-drawer-scroll` (`.arrangement-tool-body`, overflow-y
 * auto, arrangement-live.css), its room (inside its border) and its scrollTop.
 */
const opened = (win: Page) =>
  win.evaluate((liveSlot) => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
    const live = document.querySelector(liveSlot);
    const scroller = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
    if (!bar || !live || !scroller) throw new Error('No Tools toolbar, LIVE or tools’ box');
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const chips = [...bar.querySelectorAll<HTMLElement>('button')].map((b) => ({
      ...box(b),
      id: b.dataset['testid'] ?? '',
    }));
    const shown = [...document.querySelectorAll<HTMLElement>('[data-tool-slot]:not([hidden])')];
    const first = shown[0];
    const panel = first
      ? { ...box(first), tool: first.dataset['toolSlot'] ?? '', inBox: scroller.contains(first) }
      : null;
    const s = scroller.getBoundingClientRect();
    const top = s.top + scroller.clientTop;
    return {
      chips,
      panels: shown.length,
      panel,
      live: live.getBoundingClientRect().bottom,
      view: { top, bottom: top + scroller.clientHeight },
      scrollTop: scroller.scrollTop,
      height: window.innerHeight,
    };
  }, LIVE_SLOT);

for (const size of [
  { width: 1280, height: 720 },
  { width: 1512, height: 982 },
  // CI's window.
  { width: 1024, height: 645 },
]) {
  test(`a tool's panel opens right under LIVE, one at a time, at ${String(size.width)} × ${String(size.height)}`, async () => {
    test.setTimeout(150_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      // The rail's ten, with no tool open: where every opening below must leave them.
      const closed = (await placed(win)).row;
      expect(closed.map((b) => b.id)).toEqual(Object.keys(CHIP_NAMES));
      for (const id of ['audio', 'timers', 'lower-thirds', 'osc']) {
        const trigger = win.getByTestId(`tool-rail-${id}`);
        const { own: ownTrigger, testid } = await pressTool(win, id);
        await expect(trigger).toHaveAttribute('aria-expanded', 'true');
        await expect(
          ownTrigger,
          `${id}: the focus stays on its button (More, where it is folded)`,
        ).toBeFocused();
        await expect(win.locator('[data-tool-slot]:not([hidden])')).toHaveCount(1);
        await expect.poll(async () => (await placed(win)).panel?.tool, `${id}: its panel shown`).toBe(id);
        // Settled: two reads alike.
        let now = JSON.stringify(await placed(win));
        await expect
          .poll(async () => {
            const last = now;
            now = JSON.stringify(await placed(win));
            return now === last;
          })
          .toBe(true);
        const got = JSON.parse(now) as Awaited<ReturnType<typeof placed>>;
        const panel = got.panel;
        if (!panel || !got.across) throw new Error(`${id}: no panel`);
        const own = got.row.find((b) => b.id === testid);
        if (!own) throw new Error(`${id}: no button`);
        // One open at a time: its trigger alone says so, and names this panel.
        expect(got.triggers.filter((b) => b.open).map((b) => b.id)).toEqual([id]);
        expect(got.triggers.find((b) => b.id === id)?.controls).toBe(panel.id);
        // The rail's ten stay exactly where they were with no tool open: none moves, folds or goes.
        expect(got.row, `${id} open: no tool moved`).toEqual(closed);
        // In the open tool's place, right under LIVE (0 px: the place's top is LIVE's foot), across the place.
        const pad = await sidePad(win);
        expect(panel.place, `${id}: in the open tool's place`).toBe('tool');
        expect(panel.top - got.live, `${id}: right under LIVE`).toBeGreaterThanOrEqual(-1);
        expect(panel.top - got.live, `${id}: right under LIVE`).toBeLessThanOrEqual(1);
        expect(panel.left, `${id}: from the place's left`).toBeLessThanOrEqual(got.across.left + pad + 0.5);
        expect(panel.right, `${id}: to the place's right`).toBeGreaterThanOrEqual(
          got.across.right - pad - 0.5,
        );
        // The rail beside it: no button over the panel, nor under it.
        for (const b of got.row)
          expect(b.left, `${b.id} beside ${id}'s panel`).toBeGreaterThanOrEqual(panel.right - 0.5);
        // In view: its button whole in the window; the panel's top in the box it scrolls in, all of it where the room
        // allows.
        expect(own.top, `${id}: its button in view`).toBeGreaterThanOrEqual(-0.5);
        expect(own.bottom, `${id}: its button in view`).toBeLessThanOrEqual(got.height + 0.5);
        expect(panel.top, `${id}: its panel's top in view`).toBeGreaterThanOrEqual(got.view.top - 0.5);
        expect(panel.top, `${id}: its panel's top in view`).toBeLessThan(got.view.bottom - 24);
        if (panel.bottom - panel.top <= got.view.bottom - got.view.top)
          expect(panel.bottom, `${id}: all of its panel in view`).toBeLessThanOrEqual(got.view.bottom + 0.5);
      }
      // Pressed again, the open one closes: no panel, and what is on the screens back under LIVE (alpha.31's list).
      const osc = win.getByTestId('tool-rail-osc');
      await pressTool(win, 'osc');
      await expect(osc).toHaveAttribute('aria-expanded', 'false');
      await expect(win.locator('[data-tool-slot]:not([hidden])')).toHaveCount(0);
      const line = await win.getByTestId('on-screen-list').boundingBox();
      const live = await win.locator(LIVE_SLOT).boundingBox();
      if (!line || !live) throw new Error('No list or LIVE');
      expect(line.y, 'the list under LIVE').toBeGreaterThanOrEqual(live.y + live.height);
    } finally {
      await app.close();
    }
  });
}

/*
 * What a tool's panel holds can arrive after it opens (OSC's state, read from the main process; Chat's messages; the
 * inputs the system lists). H28's SOLO run (2febdac98, 1280 × 720) read OSC's panel 96 px under the tools' box 45 ms after
 * it opened: it was brought into view as it opened, in its next frame and as its motion ended, and it had grown between.
 * So the opened tool follows its panel's size into view (tool-accordion.ts followOpenTool) until the operator acts:
 * here content arriving late, after its motion, too tall for the box, puts its button at the box's top with as much of
 * the panel as the box holds; then the operator's own scroll is kept as more arrives.
 *
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE): rewritten to the Console layout, as strict): the tool's chip is in the
 * top bar, which never scrolls, and its panel in the open tool's place under LIVE, in that place's own box
 * (`tool-drawer-scroll`, ToolDock.tsx: "only the tool body scrolls"). The arranged dock's reveal, as it opens, in its
 * next frame, as its motion ends and on every size change the follow hears until the operator acts, puts that box at
 * its top (ToolDock.tsx: `panelScroller.current.scrollTop = 0`; followOpenTool, tool-accordion.ts, unchanged). So late
 * content too tall for the box leaves the panel's top at the box's top (scrollTop 0), right under LIVE (±1, as the
 * accordion test), its chip where it was and whole in the window; then the operator's own scroll (the wheel, down from
 * the box's top) is kept as more arrives. OSC is a chip at 1280 (the top bar folds only below 1280: 0f80bde1a,
 * ArrangementLiveTools.tsx useCompactTools); pressed by its own trigger (pressTool) either way.
 */

/** Late content of `px`, at the end of the open panel: what a panel holds arriving after it opens. */
const lateContent = (win: Page, px: number) =>
  win.evaluate((height) => {
    const slot = document.querySelector('[data-tool-slot]:not([hidden])');
    if (!slot) throw new Error('No open panel');
    const late = document.createElement('div');
    late.dataset['lateContent'] = '';
    late.style.height = `${String(height)}px`;
    slot.append(late);
  }, px);

test('an opened tool stays in view with its button as its panel grows after opening, until the operator scrolls the box, at 1280 × 720', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const osc = win.getByTestId('tool-rail-osc');
    const { testid } = await pressTool(win, 'osc');
    await expect(osc).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => (await opened(win)).panel?.tool).toBe('osc');
    // Read only after the page has drawn: a size change is heard as a frame is drawn, so two reads with no frame between
    // are alike whatever follows (the first run of this test read 8 ms after the content arrived, no frame drawn).
    const frames = () =>
      win.evaluate(
        () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
    const settled = async () => {
      await expect
        .poll(() =>
          win.evaluate(
            () =>
              document.querySelector('[data-tool-slot]:not([hidden])')?.getAnimations({ subtree: true })
                .length ?? -1,
          ),
        )
        .toBe(0);
      await frames();
      let now = JSON.stringify(await opened(win));
      await expect
        .poll(async () => {
          await frames();
          const last = now;
          now = JSON.stringify(await opened(win));
          return now === last;
        })
        .toBe(true);
      return JSON.parse(now) as Awaited<ReturnType<typeof opened>>;
    };
    const first = await settled();
    const chip = first.chips.find((b) => b.id === testid);
    if (!chip) throw new Error('No OSC chip');
    // The tools' box's scrollTop (alpha.28: the nearest box round the panel that scrolled, LIVE's column's).
    const scrolled = () => win.getByTestId('tool-drawer-scroll').evaluate((box) => box.scrollTop);

    // Late content, too tall for the box: the panel's top at the box's top (the box at its top, where the arranged dock
    // puts it), right under LIVE, its chip where it was and in view, the panel filling the rest of the box.
    await lateContent(win, 300);
    const grown = await settled();
    const own = grown.chips.find((b) => b.id === testid);
    if (!own || !grown.panel) throw new Error('No OSC chip or panel');
    expect(grown.panel.inBox, 'its panel in the tools’ box').toBe(true);
    expect(grown.panel.bottom - grown.panel.top, 'taller than the box now').toBeGreaterThan(
      grown.view.bottom - grown.view.top,
    );
    expect(
      Math.abs(grown.panel.top - grown.view.top),
      'its panel’s top at the box’s top',
    ).toBeLessThanOrEqual(0.5);
    expect(grown.scrollTop, 'the box at its top').toBe(0);
    expect(grown.panel.top - grown.live, 'its panel right under LIVE').toBeGreaterThanOrEqual(-1);
    expect(grown.panel.top - grown.live, 'its panel right under LIVE').toBeLessThanOrEqual(1);
    expect(own, 'its chip where it was: the top bar never scrolls').toEqual(chip);
    expect(own.top, 'its chip in view').toBeGreaterThanOrEqual(-0.5);
    expect(own.bottom, 'its chip in view').toBeLessThanOrEqual(grown.height + 0.5);

    // The operator scrolls the box: theirs is kept as more arrives.
    await win.mouse.move(
      (grown.panel.left + grown.panel.right) / 2,
      (grown.view.top + grown.view.bottom) / 2,
    );
    const before = await scrolled();
    expect(before, 'the box at its top, where the dock put it').toBe(0);
    await win.mouse.wheel(0, 60);
    await expect.poll(scrolled, 'the wheel scrolls the box down').toBeGreaterThan(before);
    let theirs = await scrolled();
    await expect
      .poll(async () => {
        await frames();
        const last = theirs;
        theirs = await scrolled();
        return theirs === last;
      })
      .toBe(true);
    await lateContent(win, 120);
    await settled();
    expect(await scrolled(), 'the operator’s scroll kept').toBe(theirs);
  } finally {
    await app.close();
  }
});

/*
 * Help's switch moves nothing in the tools' box however it is pressed (help-switch.spec.ts). A screen reader's or Voice
 * Control's press is a click alone, with no press or key before it, as help-switch.spec.ts's own dispatchEvent('click').
 * GA28b's help-switch :456 (CI's Mac VM, try 1, QR code open at 1024 × 645) turned Help on so, and the tools' box
 * scrolled 100 px: exactly QR code's button's distance under the box's top, where liveColumnToTop had put it back. The
 * follow that keeps an opened tool in view as its panel settles (tool-accordion.ts followOpenTool) was still on, as no
 * press, key, wheel or touch had come, and a size change heard as Help switched brought the button up to the box's top.
 * A click ends the follow, as a press or a key does: after it, a size change brings nothing into view. Here the size
 * change is 1 px of late content in the open panel (on this Mac Help's words change no size: on CI's they did), and
 * each step waits for drawn frames, so the order is the same each run.
 *
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE): rewritten to the Console layout, as strict): the tools' box is the open
 * tool's place's own (`tool-drawer-scroll`, under LIVE), and the arranged dock's reveal, which the follow repeats on each
 * size change until the operator acts, puts that box at its top (ToolDock.tsx: `panelScroller.current.scrollTop = 0`,
 * "only the tool body scrolls"; followOpenTool and its acts, the click among them, unchanged in tool-accordion.ts). So
 * the box is put away from its top by the page (`awayFromTop`), as alpha.28's test put it back at its top away from
 * where its reveal brought the button; after Help's click alone the 1 px change must leave the box's scrollTop, the top
 * bar's Tools, the panel and LIVE's own scroll (the live slot and `arrangement-live`) where they were. Console's tool
 * slot is 156 px tall at 1024 × 645 (this chat's probe: 331–487), which QR code's panel may fit whole: 200 px of late
 * content first gives the box room to scroll (the follow, still on, keeps it at its top). QR code is opened at 1024,
 * folded into More by design (BUILD-SPEC.md §2; 0f80bde1a), More then its item (selectLiveTool): opened wider and folded
 * by the resize its chip would be a new node, and the opening's follow, holding the old one (no longer in the page),
 * would bring nothing whatever came (ToolDock.tsx's reveal asks `button.isConnected`); opened at 1024 its trigger is
 * More, which stays.
 */

/**
 * alpha.29 (ARR-CONSOLE): the tools' box (ToolDock.tsx's `tool-drawer-scroll`, the open tool's place's own box under
 * LIVE) and what would move in it: its scrollTop, the top bar's Tools toolbar's top (alpha.28's rail), the open panel's
 * top, how far that top is above the box's top and its foot past the box's foot; and LIVE's own scroll, the live slot's
 * and `arrangement-live`'s scrollTops (the lead's "LIVE stands" equal for Pro: the live slot unscrolled).
 */
const toolBox = (win: Page) =>
  win.evaluate((liveSlot) => {
    const box = document.querySelector<HTMLElement>('[data-testid="tool-drawer-scroll"]');
    const panel = document.querySelector('[data-tool-slot]:not([hidden])');
    const rail = document.querySelector('[data-testid="tool-rail-scroll"]');
    const live = document.querySelector(liveSlot);
    const block = document.querySelector('[data-testid="arrangement-live"]');
    if (!box || !panel || !rail || !live || !block)
      throw new Error('No tools’ box, top bar’s Tools, LIVE or open panel');
    const top = box.getBoundingClientRect().top + box.clientTop;
    const shown = panel.getBoundingClientRect();
    return {
      scrollTop: box.scrollTop,
      rail: rail.getBoundingClientRect().top,
      panel: shown.top,
      above: top - shown.top,
      past: shown.bottom - (top + box.clientHeight),
      live: live.scrollTop,
      block: block.scrollTop,
    };
  }, LIVE_SLOT);

/**
 * The tools' box put halfway down what it scrolls, by the page: a scrollTop set, none of the operator's acts that end the
 * follow (a wheel, a press, a key, a touch, a click: tool-accordion.ts OPERATOR_ACTS). Away from its top, where the
 * arranged dock's reveal puts it (ToolDock.tsx). Gives the scrollTop it took.
 */
const awayFromTop = (win: Page) =>
  win.getByTestId('tool-drawer-scroll').evaluate((box) => {
    box.scrollTop = Math.floor((box.scrollHeight - box.clientHeight) / 2);
    return box.scrollTop;
  });

test('after a click alone (a screen reader’s press on Help), a size change in the open panel scrolls nothing in the tools’ box, QR code open at 1024 × 645', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await selectLiveTool(win, 'qr-code');
    const frames = () =>
      win.evaluate(
        () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
    await frames();
    // Room to scroll, arriving while the follow is on; then two reads alike, a frame apart, before the box is put away.
    await lateContent(win, 200);
    let now = JSON.stringify(await toolBox(win));
    await expect
      .poll(async () => {
        await frames();
        const last = now;
        now = JSON.stringify(await toolBox(win));
        return now === last;
      })
      .toBe(true);
    const put = await awayFromTop(win);
    await frames();
    const before = await toolBox(win);
    // The premise: the box where it was put, away from its top, the panel's top above the box's top and its foot past
    // the box's foot, so the dock's reveal (the box at its top) would move them; LIVE at its top, unscrolled.
    expect(put, 'the box put away from its top').toBeGreaterThan(0);
    expect(before.scrollTop, 'the box where it was put').toBe(put);
    expect(before.above, 'the panel’s top above the box’s top').toBeGreaterThan(0);
    expect(before.past, 'the panel past the box’s bottom').toBeGreaterThan(0);
    expect({ live: before.live, block: before.block }, 'LIVE unscrolled').toEqual({ live: 0, block: 0 });
    const help = win.getByTestId('help-toggle');
    await help.dispatchEvent('click');
    await expect(help).toHaveAttribute('aria-pressed', 'true');
    await expect(win.getByTestId('what-is-this-qrcode')).toBeVisible();
    await frames();
    await lateContent(win, 1);
    await frames();
    const after = await toolBox(win);
    expect(
      {
        scrollTop: after.scrollTop,
        rail: after.rail,
        panel: after.panel,
        live: after.live,
        block: after.block,
      },
      'nothing in the tools’ box, nor LIVE, moved',
    ).toEqual({
      scrollTop: before.scrollTop,
      rail: before.rail,
      panel: before.panel,
      live: before.live,
      block: before.block,
    });
  } finally {
    await app.close();
  }
});

/*
 * The opening's own reveals bring nothing after the operator acts. Opening a tool brings it into view at once, in its
 * next frame and as its motion ends (ToolDock.tsx); the follow stops at the operator's first act, and those two did not.
 * GA28c to GA28f's help-switch :456 on CI's Mac VM (pro Mode at 1024 × 645; Audio, Stage, Chat, Lower Thirds, QR code):
 * the test put the box back at its top, Help's press came, and then the box scrolled by the reveal's own distance (Audio
 * 4 px, Lower Thirds 68, QR code 100: the tool's button at the box's top), where that opening's frame came late. Here
 * the page's frame callbacks are held from before the opening until after Help's press, so its next frame comes after
 * it each run; its motion has ended before the box is put back.
 *
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE): rewritten to the Console layout, as strict): the arranged dock's
 * reveal, at once, in the opening's next frame and as its motion ends, puts the open tool's place's own box at its top
 * (ToolDock.tsx: `panelScroller.current.scrollTop = 0` on `tool-drawer-scroll`; after the operator's first act, told by
 * followOpenTool's `acted`, none of them comes: unchanged). So, its motion over, the box is put away from its top by the
 * page (`awayFromTop`), as alpha.28's test put it back at its top away from where the reveal brought the button; the
 * held frame, let go after Help's press, must leave the box's scrollTop, the top bar's Tools, the panel and LIVE's own
 * scroll where they were. As the test above, 200 px of late content first gives the 156 px tool slot room to scroll (the
 * follow, still on, keeps the box at its top); the page's own frames are kept aside for the test's waits alone
 * (`zzFrame`), the app's still held.
 */
test('the opening’s own reveals bring nothing after the operator acts: Audio opened at 1024 × 645, its next frame held until after Help’s press', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    await win.evaluate(() => {
      const page = globalThis as unknown as {
        requestAnimationFrame: (callback: FrameRequestCallback) => number;
        cancelAnimationFrame: (id: number) => void;
        zzHeld: (FrameRequestCallback | null)[];
        zzFrame: (callback: FrameRequestCallback) => number;
      };
      page.zzFrame = page.requestAnimationFrame.bind(globalThis);
      page.zzHeld = [];
      page.requestAnimationFrame = (callback) => page.zzHeld.push(callback);
      page.cancelAnimationFrame = (id) => {
        page.zzHeld[id - 1] = null;
      };
    });
    // Two of the page's drawn frames, for this test's waits alone: none of the app's held callbacks runs.
    const frames = () =>
      win.evaluate(
        () =>
          new Promise<void>((r) => {
            const frame = (globalThis as unknown as { zzFrame: (callback: FrameRequestCallback) => number })
              .zzFrame;
            frame(() => frame(() => r()));
          }),
      );
    const trigger = win.getByTestId('tool-rail-audio');
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const slot = win.getByTestId('tool-slot-audio');
    await expect(slot).toBeVisible();
    // Its opening motion over, as on CI before the box was put back.
    await slot.evaluate((panel) =>
      Promise.allSettled(panel.getAnimations({ subtree: true }).map((motion) => motion.finished)).then(
        () => undefined,
      ),
    );
    // Room to scroll, arriving while the follow is on; then two reads alike, a frame apart, before the box is put away.
    await lateContent(win, 200);
    let now = JSON.stringify(await toolBox(win));
    await expect
      .poll(async () => {
        await frames();
        const last = now;
        now = JSON.stringify(await toolBox(win));
        return now === last;
      })
      .toBe(true);
    const put = await awayFromTop(win);
    await frames();
    const before = await toolBox(win);
    // The premise: the box where it was put, away from its top, Audio's panel's top above the box's top and its foot
    // past the box's foot, so the dock's reveal (the box at its top) would move them; LIVE at its top, unscrolled; and
    // its opening's next frame still to come.
    expect(put, 'the box put away from its top').toBeGreaterThan(0);
    expect(before.scrollTop, 'the box where it was put').toBe(put);
    expect(before.above, 'the panel’s top above the box’s top').toBeGreaterThan(0);
    expect(before.past, 'the panel past the box’s bottom').toBeGreaterThan(0);
    expect({ live: before.live, block: before.block }, 'LIVE unscrolled').toEqual({ live: 0, block: 0 });
    expect(
      await win.evaluate(
        () => (globalThis as unknown as { zzHeld: unknown[] }).zzHeld.filter(Boolean).length,
      ),
      'its next frame held',
    ).toBeGreaterThan(0);
    const help = win.getByTestId('help-toggle');
    await help.dispatchEvent('click');
    await expect(help).toHaveAttribute('aria-pressed', 'true');
    // The held frame comes, after Help's press.
    await win.evaluate(() => {
      const page = globalThis as unknown as { zzHeld: (FrameRequestCallback | null)[] };
      const held = page.zzHeld;
      page.zzHeld = [];
      for (const callback of held) callback?.(performance.now());
    });
    const after = await toolBox(win);
    expect(
      {
        scrollTop: after.scrollTop,
        rail: after.rail,
        panel: after.panel,
        live: after.live,
        block: after.block,
      },
      'nothing in the tools’ box, nor LIVE, moved',
    ).toEqual({
      scrollTop: before.scrollTop,
      rail: before.rail,
      panel: before.panel,
      live: before.live,
      block: before.block,
    });
  } finally {
    await app.close();
  }
});

/*
 * The case above with no frame after each press: the app's frame callbacks and ResizeObserver held from the start, as
 * GA28b's CI Mac VM gave none in time (a28-ui-tools :343 at 1512 × 982, both tries: Audio's panel 901.3125, 3.5 px under
 * the box's 897.8125, the box never scrolled). Opening a tool brings it into view as it opens, in the dock's layout
 * effect, which runs before LiveColumn's (LIVE standing or giving way, and with it whether the tools' box scrolls); what
 * changed after it in that task was brought into view only by a frame (its next frame's reveal, the follow's
 * ResizeObserver). Held here, the panel stood where it opened, the box never scrolled: 901.31 on this Mac too. A change in the page is heard before the task ends (tool-accordion.ts followOpenTool),
 * so nothing waits for a frame. Each read is taken once two reads agree; no frame ever comes to change them.
 *
 * alpha.29: as the case above, the panel in the open tool's place 0 ±1 px under LIVE, its chip (More, where it is
 * folded) whole in the window, the panel's top in the box it scrolls in; the arranged dock puts that box back at its
 * top in its layout effect (ToolDock.tsx), so here too nothing waits for a frame.
 */
for (const size of [
  { width: 1512, height: 982 },
  { width: 1280, height: 720 },
  { width: 1024, height: 645 },
]) {
  test(`with no frame after each press, a tool's panel still opens in view under LIVE, at ${String(size.width)} × ${String(size.height)}`, async () => {
    test.setTimeout(150_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      await win.evaluate(() => {
        const held = globalThis as unknown as {
          requestAnimationFrame: (callback: FrameRequestCallback) => number;
          ResizeObserver: unknown;
        };
        held.requestAnimationFrame = () => 0;
        held.ResizeObserver = class {
          observe(): void {
            return undefined;
          }
          unobserve(): void {
            return undefined;
          }
          disconnect(): void {
            return undefined;
          }
        };
      });
      for (const id of ['audio', 'timers', 'lower-thirds', 'osc']) {
        const trigger = win.getByTestId(`tool-rail-${id}`);
        const { testid } = await pressTool(win, id);
        await expect(trigger).toHaveAttribute('aria-expanded', 'true');
        await expect(win.locator('[data-tool-slot]:not([hidden])')).toHaveCount(1);
        await expect.poll(async () => (await placed(win)).panel?.tool, `${id}: its panel shown`).toBe(id);
        let now = JSON.stringify(await placed(win));
        await expect
          .poll(async () => {
            const last = now;
            now = JSON.stringify(await placed(win));
            return now === last;
          })
          .toBe(true);
        const got = JSON.parse(now) as Awaited<ReturnType<typeof placed>>;
        const panel = got.panel;
        const own = got.row.find((b) => b.id === testid);
        if (!panel || !own) throw new Error(`${id}: no panel or button`);
        expect(panel.place, `${id}: in the open tool's place`).toBe('tool');
        expect(panel.top - got.live, `${id}: right under LIVE`).toBeGreaterThanOrEqual(-1);
        expect(panel.top - got.live, `${id}: right under LIVE`).toBeLessThanOrEqual(1);
        expect(own.top, `${id}: its button in view`).toBeGreaterThanOrEqual(-0.5);
        expect(own.bottom, `${id}: its button in view`).toBeLessThanOrEqual(got.height + 0.5);
        expect(panel.top, `${id}: its panel's top in view`).toBeGreaterThanOrEqual(got.view.top - 0.5);
        expect(panel.top, `${id}: its panel's top in view`).toBeLessThan(got.view.bottom - 24);
        if (panel.bottom - panel.top <= got.view.bottom - got.view.top)
          expect(panel.bottom, `${id}: all of its panel in view`).toBeLessThanOrEqual(got.view.bottom + 0.5);
      }
    } finally {
      await app.close();
    }
  });
}

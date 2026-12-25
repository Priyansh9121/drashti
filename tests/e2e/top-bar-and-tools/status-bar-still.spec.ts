import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { answerAgain, stopAnswering } from '../helpers/access';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { topBar, topBarFaults } from './top-bar-fold';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The status bar's steady controls hold still (alpha.24, lead 2's statusbar; alpha.25 list items 17, 34, 41, 11, 5, 48),
 * in their homes since the bar went in alpha.28.1 (the owner: "also remove this line from bottom"; the file keeps its
 * name): the screens' count in the top bar's group, Sound on LIVE's Audio row, the calendar last of the left column's
 * space buttons (its room held) and Help in the strip of show controls (after the strip's ?, so the ? comes in room of
 * its own). What came and went in the bar comes and goes with the notices (Audience off and Stage off with Turn on,
 * Stage's line, what is muted) or in the top bar's states (the access line). So none of the steady ones moves, to the
 * hundredth of a pixel, as anything comes or goes: Stage off going as Stage goes on (until alpha.24 Sound and Help moved
 * 162.66 px), Audience off coming (183.52 px), Stage's line, a kind muted, Help on and off, "No access list" coming and
 * going; and no control in the top bar or the strip moves as the access line comes and goes but the top bar's tools,
 * which fold into More for it exactly as the bar's measured rule has it (alpha.29; expectOnlyTheFold); in Pro and
 * Simple Mode, at CI's 1024 × 645 and at 1410 × 900. And every control that was the bar's is a 24 px target at least,
 * its focus ring whole inside the window and every part that clips it (the bar's 24 px controls lost the ring's bottom
 * 2.5 px to the window's edge). Placeholder words only.
 */

/** Stage off at the start, as an installed Drashti starts (stage-switch.spec.ts), and no display set to Stage. */
const STAGE_OFF = { DRASHTI_TEST_STAGE_AT_START: '' };

/** Checks every 2 s, each given 1 s, the access line after 12 s with no answer; its 10 minutes here. */
const QUICK = {
  DRASHTI_TEST_ACCESS_CHECK_MS: '2000',
  DRASHTI_TEST_ACCESS_TIMEOUT_MS: '1000',
  DRASHTI_TEST_ACCESS_BAR_MS: '12000',
  DRASHTI_TEST_ACCESS_STOP_MS: '600000',
};

const WIDE = { width: 1410, height: 900 } as const;

/**
 * The steady controls, by their test ids (the calendar's held room under its own), each in its home: none may move as
 * anything else comes or goes.
 */
const STEADY = [
  'screens-summary',
  'sound-status',
  'sound-warning',
  'today-calendar',
  'today-calendar-room',
  'help-toggle',
];

const said = (win: Page) => win.getByTestId('screens-said');

/** Where each steady control is, to the hundredth of a pixel; the calendar and its held room as one. */
const steadyParts = (win: Page) =>
  win.evaluate((ids) => {
    if (document.querySelector('footer[aria-label="Status"]')) return ['a status bar'];
    const out: string[] = [];
    for (const id of ids) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const name = id === 'today-calendar-room' ? 'today-calendar' : id;
      out.push(`${name}: ${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`);
    }
    return out;
  }, STEADY);

/**
 * Every control in the top bar and the strip of show controls but their ?s, to the hundredth of a pixel (the access
 * line coming and going moves none of them).
 */
const fixedControls = (win: Page) =>
  win.evaluate(() => {
    const rows = [
      document.querySelector('[data-header]'),
      document.querySelector('section[aria-label="Show controls"]'),
    ];
    if (rows.some((row) => row === null)) return ['the top bar or the strip missing'];
    const out: string[] = [];
    for (const row of rows)
      for (const el of row?.querySelectorAll('button') ?? []) {
        if (el.hasAttribute('data-what-is-this')) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const id = el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent.trim();
        out.push(`${id}: ${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`);
      }
    return out;
  });

/** A control's line from fixedControls: its name, and its box as drawn. */
function controlLine(line: string): { id: string; x: number; y: string; w: number; h: string } {
  const at = line.lastIndexOf(': ');
  const [place = '', size = ''] = line.slice(at + 2).split(' ');
  const [x = '', y = ''] = place.split(',');
  const [w = '', h = ''] = size.split('×');
  return { id: line.slice(0, at), x: Number.parseFloat(x), y, w: Number.parseFloat(w), h };
}
const isTool = (id: string) => id.startsWith('tool-rail-') || id === 'tool-more';

/**
 * The top bar and the strip as "No access list" comes or goes, against how they were (`first`). The top bar folds its
 * tools into More for the line, and brings them back as it goes, exactly as its measured rule has it for what the bar
 * now holds (top-bar-fold.ts; ./top-bar-fold.ts topBarFaults: the fewest the floor needs, from the last, never one
 * alone): so the lead's ruling of 16 Dec 2026, after CI's Mac and Windows parts on 26e20bbe4c found QR code, MIDI and
 * OSC folded at 1410 × 900 and the tools 120 px along (decision C; the rule, 9f117c0018, came after this spec's "none
 * moves"). The tools stay at the toolbar's end, which holds still: each tool still in the bar is where that end, less a
 * chip for it and each one after it (More last), puts it, to the hundredth of a pixel, its size the same; More takes the
 * last one's room. Every other control does not move, to the hundredth of a pixel.
 */
async function expectOnlyTheFold(win: Page, first: string[], where: string): Promise<void> {
  const now = await settled(() => fixedControls(win), where);
  const bar = await topBar(win);
  expect(topBarFaults(bar), `${where}: the top bar folded as measured`).toEqual([]);
  const tools = first.map(controlLine).filter((c) => isTool(c.id));
  const expected = first.filter((line) => !isTool(controlLine(line).id));
  const last = tools.at(-1);
  if (last) {
    const end = last.x + last.w;
    const items = [...bar.chips, ...(bar.folded.length > 0 ? ['tool-more'] : [])];
    const placed = items.map(
      (id, k) =>
        `${id}: ${(end - last.w * (items.length - k)).toFixed(2)},${last.y} ${last.w.toFixed(2)}×${last.h}`,
    );
    const at = first.findIndex((line) => isTool(controlLine(line).id));
    expected.splice(at, 0, ...placed);
  }
  expect(now, `${where}: only the tools the bar folds or brings back move`).toEqual(expected);
}

/** The same at two looks a second apart: the window once its parts have come (each as its store connects). */
async function settled(read: () => Promise<string[]>, what: string): Promise<string[]> {
  let last: string[] = [];
  await expect
    .poll(
      async () => {
        const now = await read();
        const same = now.length > 0 && JSON.stringify(now) === JSON.stringify(last);
        last = now;
        return same;
      },
      { message: `${what}: the window settles`, intervals: [1000] },
    )
    .toBe(true);
  return last;
}

/** Audience or Stage turned, from Pro Mode in Simple Mode (Simple Mode only turns the screens on). */
async function turn(
  win: Page,
  mode: 'pro' | 'simple',
  which: 'audience' | 'stage',
  on: boolean,
): Promise<void> {
  const viaPro = mode === 'simple' && !on;
  if (viaPro) {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
  }
  const turned = await win.evaluate(
    ([w, o]) => (globalThis as PageGlobals).drashti.screenSwitches.turn(w, o),
    [which, on] as const,
  );
  expect(turned.ok).toBe(true);
  if (viaPro) {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
  }
  await expect(win.getByTestId(`switch-off-${which}`)).toHaveCount(on ? 0 : 1);
}

/**
 * What came and went in the bar (with the notices since alpha.28.1), each with how to see it has: in the order the
 * operator meets them.
 */
const ACTS: { what: string; act: (win: Page, mode: 'pro' | 'simple') => Promise<void> }[] = [
  {
    what: 'Stage on with no Stage screen (Stage off goes, Stage’s line comes)',
    act: async (win, mode) => {
      await turn(win, mode, 'stage', true);
      await expect(said(win)).toHaveAttribute('data-kind', 'no-stage');
    },
  },
  {
    what: 'Stage’s line dismissed',
    act: async (win) => {
      await said(win).getByRole('button', { name: 'Dismiss' }).click();
      await expect(said(win)).toHaveCount(0);
    },
  },
  { what: 'Audience off', act: (win, mode) => turn(win, mode, 'audience', false) },
  { what: 'Audience on', act: (win, mode) => turn(win, mode, 'audience', true) },
  {
    what: 'Audio muted',
    act: async (win) => {
      await win.evaluate(() => (globalThis as PageGlobals).drashti.sound.setMuted('audio', true));
      await expect(win.getByTestId('sound-muted-status')).toHaveText('Audio muted');
    },
  },
  {
    what: 'Audio on again',
    act: async (win) => {
      await win.evaluate(() => (globalThis as PageGlobals).drashti.sound.setMuted('audio', false));
      await expect(win.getByTestId('sound-muted-status')).toHaveText('');
    },
  },
  {
    what: 'Stage off again',
    act: async (win, mode) => {
      await turn(win, mode, 'stage', false);
      await expect(said(win)).toHaveCount(0);
    },
  },
];

for (const mode of ['pro', 'simple'] as const)
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode at 1024 × 645 and 1410 × 900: the screens’ count, Sound, the calendar and Help (the status bar’s until alpha.28.1) hold still to the hundredth of a pixel as Stage off, Audience off, Stage’s line, a kind muted, Help and “No access list” come and go, and the top bar and the strip as “No access list” does`, async () => {
    test.setTimeout(240_000);
    const { app, access: list } = await launchApp({ ...STAGE_OFF, ...QUICK });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      await expect(win.getByTestId('switch-off-stage')).toHaveCount(1);
      for (const size of [CI_WINDOW, WIDE]) {
        await sizeOperatorWindow(app, win, size);
        const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} × ${String(size.height)}`;
        const first = await settled(() => steadyParts(win), where);
        expect(
          first.map((p) => p.split(':')[0]),
          where,
        ).toEqual(
          expect.arrayContaining(['screens-summary', 'sound-status', 'today-calendar', 'help-toggle']),
        );
        for (const { what, act } of ACTS) {
          await act(win, mode);
          expect(await settled(() => steadyParts(win), `${where}, ${what}`), `${where}, ${what}`).toEqual(
            first,
          );
        }
        // Help on and off: none of them moves (the strip's ?, before Help, comes in room of its own; the strip's other
        // buttons show their keys with Help on, as they always have).
        const help = win.getByTestId('help-toggle');
        for (const pressed of ['true', 'false']) {
          await help.dispatchEvent('click');
          await expect(help).toHaveAttribute('aria-pressed', pressed);
          const what = `${where}, Help ${pressed === 'true' ? 'on' : 'off'}`;
          expect(await settled(() => steadyParts(win), what), what).toEqual(first);
        }
      }
      // "No access list" coming and going (last of the top bar's states since alpha.28.1, in the version's room until
      // then): at 1410 × 900, then at 1024 × 645.
      for (const size of [WIDE, CI_WINDOW]) {
        await sizeOperatorWindow(app, win, size);
        const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} × ${String(size.height)}`;
        const first = await settled(() => fixedControls(win), where);
        const steady = await steadyParts(win);
        stopAnswering(list);
        await expect(win.getByTestId('access-offline-notice'), where).toBeVisible({ timeout: 30_000 });
        await expectOnlyTheFold(win, first, `${where}, No access list`);
        expect(await steadyParts(win), where).toEqual(steady);
        answerAgain(list);
        await expect(win.getByTestId('access-offline-notice'), where).toHaveCount(0, { timeout: 30_000 });
        await expectOnlyTheFold(win, first, `${where}, the list answers`);
        expect(await steadyParts(win), where).toEqual(steady);
      }
    } finally {
      await app.close();
    }
  });

/**
 * Where the keyboard is: which control, and, for one that was the bar's (a steady one, the strip's ? beside Help, or one
 * in the status cards with the notices since alpha.28.1), whether it is a 24 px target at least (WCAG 2.5.8) and whether
 * its focus ring is whole inside the window and inside every part that clips it.
 */
const ringAndTarget = (win: Page) =>
  win.evaluate((steady) => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return null;
    const id = el.dataset['testid'] ?? '';
    const ours =
      steady.includes(id) ||
      id === 'what-is-this-controls' ||
      el.closest('[data-testid="status-cards"]') !== null;
    const label = (el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/gu, ' ').slice(0, 40);
    if (!ours) return { name: id || label, ours, problems: [] };
    const style = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const out = Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth);
    const ring = { left: r.left - out, top: r.top - out, right: r.right + out, bottom: r.bottom + out };
    const problems: string[] = [];
    if (r.width < 24 - 0.01 || r.height < 24 - 0.01)
      problems.push(`${r.width.toFixed(1)} × ${r.height.toFixed(1)}, under 24 px`);
    if (!el.matches(':focus-visible') || style.outlineStyle === 'none') problems.push('no ring');
    const cut = (what: string, box: { left: number; top: number; right: number; bottom: number }) => {
      const sides = [
        ['top', box.top - ring.top],
        ['bottom', ring.bottom - box.bottom],
        ['left', box.left - ring.left],
        ['right', ring.right - box.right],
      ] as const;
      for (const [side, by] of sides)
        if (by > 0.01) problems.push(`its ring cut ${by.toFixed(1)} px at the ${side} by ${what}`);
    };
    cut('the window', { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      cut(p.getAttribute('data-testid') ?? p.tagName.toLowerCase(), p.getBoundingClientRect());
    }
    return { name: id || label, ours, problems };
  }, STEADY);

for (const mode of ['pro', 'simple'] as const)
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode at 1024 × 645 and 1410 × 900, Help on, Stage off and Stage’s line: every control that was the status bar’s (until alpha.28.1) a 24 px target, its focus ring whole inside the window`, async () => {
    test.setTimeout(150_000);
    const { app } = await launchApp(STAGE_OFF);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const help = win.getByTestId('help-toggle');
      await help.dispatchEvent('click');
      await expect(help).toHaveAttribute('aria-pressed', 'true');
      // Stage's line, then Stage off beside it (Audience off): Turn on, Set up Stage screen… and the X all with the notices.
      await turn(win, mode, 'stage', true);
      await expect(said(win)).toHaveAttribute('data-kind', 'no-stage');
      await turn(win, mode, 'audience', false);
      for (const size of [CI_WINDOW, WIDE]) {
        await sizeOperatorWindow(app, win, size);
        const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} × ${String(size.height)}`;
        await expect(win.locator('[data-header]').getByTestId('screens-summary'), where).toBeVisible();
        // From the screens' count by the keyboard, once round the window: every stop that was the bar's.
        const count = win.getByTestId('screens-summary');
        await count.focus();
        await win.keyboard.press('Shift+Tab');
        // Where the screens' count is the page's first stop (Simple Mode), Shift+Tab takes the focus out of the page and
        // Electron hands it back to the page's last stop a moment later (4 to 85 ms: a round trip through the main
        // process). A Tab in that moment lands first, on the count, and the late hand-back then takes it to the last
        // stop, so the walk began there and ended at once (sc-more round 9, SC-MORE9-318-wrap-probe.log: 3 of 3 with the
        // keys sent together; seen under load, here and on CI's Mac). So the focus has landed before Tab, and the walk starts at the
        // count (Tab from the last stop is handed back the same way: toBeFocused waits for it).
        await expect
          .poll(
            () =>
              win.evaluate(() => {
                const at = document.activeElement;
                return (
                  at !== null && at !== document.body && at.getAttribute('data-testid') !== 'screens-summary'
                );
              }),
            { message: `${where}: Shift+Tab from the screens' count lands on the stop before it` },
          )
          .toBe(true);
        await win.keyboard.press('Tab');
        await expect(count, `${where}: the walk starts at the screens' count`).toBeFocused();
        const seen: string[] = [];
        const problems: string[] = [];
        for (let i = 0; i < 300; i++) {
          const at = await ringAndTarget(win);
          if (at === null || (i > 0 && at.name === 'screens-summary')) break;
          if (!at.ours) {
            await win.keyboard.press('Tab');
            continue;
          }
          seen.push(at.name);
          for (const p of at.problems) problems.push(`${at.name}: ${p}`);
          await win.keyboard.press('Tab');
        }
        expect(seen, where).toEqual(expect.arrayContaining(['screens-summary', 'help-toggle', 'Dismiss']));
        // Sound, on LIVE's Audio row, opens Screens in Pro Mode (no calendar here: its room is no stop until one gives
        // the day).
        if (mode === 'pro')
          expect(seen, where).toEqual(expect.arrayContaining(['Turn on Audience', 'sound-status']));
        if (mode === 'pro' && size === WIDE) expect(seen, where).toContain('what-is-this-controls');
        expect(problems, `${where}: the bar's controls' targets and focus rings`).toEqual([]);
      }
    } finally {
      await app.close();
    }
  });

/**
 * The screens' line's action buttons describe what they do to a screen reader (alpha.25 item 48): their tooltips'
 * words had reached the eye only.
 */
test('Pro Mode: Set up Stage screen… says what it does as its description, its name unchanged', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp(STAGE_OFF);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await turn(win, 'pro', 'stage', true);
    const button = said(win).getByTestId('screens-said-set-up-stage');
    await expect(button).toHaveAccessibleName('Set up Stage screen…');
    await expect(button).toHaveAttribute(
      'aria-description',
      'Opens Screens, to give a display the Stage job.',
    );
  } finally {
    await app.close();
  }
});

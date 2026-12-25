import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { LowerThirdInput } from '../../../src/shared/lower-thirds/lower-thirds';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  holdStill,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  relaunchApp,
} from '../helpers/helpers';
import { CI_WINDOW, columnsLaidOutFor, liveColumnToTop } from '../helpers/seeing/window-size';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from '../helpers/seeing/live-tools';

/*
 * Help on demand (alpha.24, the owner's "we also want a really innovative and non-congusted UI"): the status bar's Help
 * switch, where its ? was, is off at a first start. Off, no ? is drawn anywhere (so none is a Tab stop) and the keys
 * beside the buttons' words are hidden to the eye, each button still read out with its key; Alt (Option on a Mac) held
 * on its own shows the keys while it is held, and a look at them never gives Windows' menu bar the keyboard. On, every ?
 * and every key shows as before. It is remembered on this computer. Simple Mode the same, with no ? of its own.
 */

/**
 * Whether a key is where the eye sees it. Hidden to the eye it is a box of 1 px, or (in a show control, which keeps
 * its room) drawn see-through; read out all the same either way.
 */
const seen = (key: Locator) =>
  key.evaluate((k) => {
    if (k.getBoundingClientRect().width <= 1) return false;
    for (let at: Element | null = k; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.visibility !== 'visible' || Number(style.opacity) < 0.05) return false;
    }
    return true;
  });

/**
 * Every show control along the bottom, in the quick bar and under LIVE (Back, Next, Oops), and the Undo line's Undo:
 * where each is and how big, and where its first word or icon is (what the eye is on: Next's "Next", a pin's icon, the
 * bar's words), its key never counted.
 */
const keyedButtons = (win: Page) =>
  win.evaluate(() => {
    const at = (r: DOMRect) =>
      `${r.left.toFixed(1)}, ${r.top.toFixed(1)}, ${r.width.toFixed(1)} × ${r.height.toFixed(1)}`;
    const first = (el: Element): string => {
      for (const part of el.childNodes) {
        if (part.nodeType === Node.TEXT_NODE) {
          if (part.textContent?.trim() === '') continue;
          const range = document.createRange();
          range.selectNodeContents(part);
          const r = range.getBoundingClientRect();
          if (r.width > 0) return `“${part.textContent?.trim() ?? ''}” at ${at(r)}`;
          continue;
        }
        if (!(part instanceof Element) || part.matches('kbd, [data-keys]')) continue;
        const r = part.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) return `${part.tagName.toLowerCase()} at ${at(r)}`;
      }
      return 'nothing';
    };
    return [
      ...document.querySelectorAll(
        '[data-zone="bar"] button, [data-testid="quick-bar"] button, [data-testid="show-back"], [data-testid="show-next"], [data-testid="show-oops"], [data-testid="undo-removal"] button',
      ),
    ]
      .filter((el) => el.getClientRects().length > 0 && !el.matches('[data-what-is-this]'))
      .map((el) => {
        const name = el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent.trim();
        // Pro Mode's Clear all: its box here, exactly; its first part by clearAllFirst, as it moves on purpose.
        const inside = el.matches('[data-bar-room="clear-all"] > button') ? 'by clearAllFirst' : first(el);
        return `${name}: ${at(el.getBoundingClientRect())}; first ${inside}`;
      });
  });

/**
 * Pro Mode's Clear all since alpha.27 (ui-live11's pass 2, the lead's ruling b), as a lit clear: its key out of the
 * flow while the keys are hidden, so its icon and words are centred in it, and in the flow once they show, so they step
 * aside for it, the whole still centred (bar-centre.spec.ts). Where its first part (its icon from 1280 px, its
 * words below) sits, whether its key is in the flow, and the key's room: half its width and the gap before it, how far
 * the first part moves as the key comes into the flow. null where there is none (Simple Mode's bar).
 */
const clearAllFirst = (win: Page) =>
  win.evaluate(() => {
    const button = document.querySelector('[data-bar-room="clear-all"] > button');
    const key = button?.querySelector(':scope > kbd');
    const part = [...(button?.children ?? [])].find(
      (c) => !c.matches('kbd, [data-keys]') && c.getBoundingClientRect().width > 1,
    );
    if (!button || !key || !part || button.getClientRects().length === 0) return null;
    const r = part.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(button).columnGap);
    return {
      left: r.left,
      top: r.top,
      inFlow: getComputedStyle(key).position !== 'absolute',
      room: (key.getBoundingClientRect().width + (Number.isNaN(gap) ? 0 : gap)) / 2,
    };
  });

type ClearAllFirst = Awaited<ReturnType<typeof clearAllFirst>>;

/**
 * How far Clear all's first part is from where it belongs, in px (Infinity with its key in the flow, or out of it,
 * when it should not be): where it was at rest, or that less its key's room with the keys shown. 0 with no Clear all.
 */
const clearAllOff = (now: ClearAllFirst, rest: ClearAllFirst, shown: boolean): number => {
  if (rest === null) return now === null ? 0 : Number.POSITIVE_INFINITY;
  if (now?.inFlow !== shown) return Number.POSITIVE_INFINITY;
  return Math.max(Math.abs(now.left - (rest.left - (shown ? now.room : 0))), Math.abs(now.top - rest.top));
};

/**
 * The window laid out at `size` after a resize, then what keyedButtons reads, once the columns are laid out for it and
 * every box has held still for half a second (the columns take their widths from the window's after its resize event,
 * a frame or more later: the Mac's CI read them mid-way once). It waits for that, then measures; it changes nothing
 * that is compared.
 */
async function settledButtons(win: Page, size: { width: number; height: number }): Promise<string[]> {
  await expect
    .poll(() => win.evaluate(() => [window.innerWidth, window.innerHeight]), {
      message: `the page at ${String(size.width)} × ${String(size.height)}`,
    })
    .toEqual([size.width, size.height]);
  // The columns laid out for that width first, as :531 waits (window-size.ts, columnsLaidOutFor): they take it from the
  // resize event, which a slow Mac can bring late, and until it comes every box holds still at the old width's layout,
  // so stillness alone can read that. GitHub's Mac, job 153159333900: "Pro Mode at 1440 × 820: Alt held, every one
  // where it was", the one step that crosses LIVE's 1400 px (380 to 420 px) and the grid's widths.
  await columnsLaidOutFor(win, size.width);
  return stillFor(() => keyedButtons(win), `at ${String(size.width)} × ${String(size.height)}`);
}

/** What `read` reads once it has read the same for half a second (the layout settled); it waits, it compares nothing. */
async function stillFor(read: () => Promise<string[]>, where: string): Promise<string[]> {
  let last = '';
  let since = 0;
  let got: string[] = [];
  await expect
    .poll(
      async () => {
        got = await read();
        const now = JSON.stringify(got);
        if (now !== last) {
          last = now;
          since = Date.now();
        }
        return Date.now() - since >= 500;
      },
      { message: `every box still for half a second ${where}`, intervals: [100] },
    )
    .toBe(true);
  return got;
}

/**
 * What the open tool still owes once the window has its new size, done: every reveal an opening has left comes with a
 * drawn frame (ToolDock.tsx: its next frame, its motion's end, and its follow as the panel or the tools' box changes
 * size), so LIVE is at rest only after two frames drawn at that size and its motions' end. Read before them, a frame that
 * came late on CI's Mac VM brought the open tool into view after the at-rest read, before Help's press (GA28c to GA28f's
 * :456 at 1024 × 645: the rail 4 px up for Audio, 68 for Lower Thirds, 100 for QR code). It waits for those events, not
 * for time; nothing the reads compare is loosened.
 */
const drawn = async (win: Page): Promise<void> => {
  const frames = () =>
    win.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
  await frames();
  await win.evaluate(() =>
    Promise.allSettled(
      [...document.querySelectorAll('[data-tool-slot]:not([hidden])')].flatMap((slot) =>
        slot
          .getAnimations({ subtree: true })
          .filter((motion) => motion.effect?.getComputedTiming().iterations !== Infinity)
          .map((motion) => motion.finished),
      ),
    ).then(() => undefined),
  );
  await frames();
};

/** Exact selected root/header/actions and persistent show controls, measured independently of disclosure metadata. */
const liveParts = (win: Page) =>
  win.evaluate(() => {
    const out: string[] = [];
    const put = (key: string, el: Element | null) => {
      if (!el || el.getClientRects().length === 0) return;
      const r = el.getBoundingClientRect();
      out.push(
        `${key} = ${r.left.toFixed(1)}, ${r.top.toFixed(1)}, ${r.width.toFixed(1)} × ${r.height.toFixed(1)}`,
      );
    };
    for (const id of ['live-preview', 'show-back', 'show-next', 'show-oops', 'sound-levels'])
      put(`fixed:${id}`, document.querySelector(`[data-testid="${id}"]`));
    // Since alpha.28 (ui29 P4c) the running tools' line is gone: each status is in its tool's button, in the rail.
    for (const id of ['tool-rail-scroll', 'tool-drawer-scroll'])
      put(`dock:${id}`, document.querySelector(`[data-testid="${id}"]`));
    for (const slot of document.querySelectorAll<HTMLElement>('[data-tool-slot]:not([hidden])')) {
      const id = slot.dataset['toolSlot'] ?? '';
      const root = slot.querySelector('section');
      put(`tool:${id}:root`, root);
      const header = root?.querySelector(':scope > header') ?? null;
      put(`tool:${id}:header`, header);
      for (const control of header?.querySelectorAll('button:not([data-what-is-this])') ?? []) {
        const key =
          control.getAttribute('data-testid') ??
          control.getAttribute('aria-label') ??
          control.textContent.trim();
        put(`tool:${id}:action:${key}`, control);
      }
      for (const show of slot.querySelectorAll('[data-testid="timer-show"]'))
        put(`tool:${id}:timer-show`, show);
    }
    return out;
  });

/** Every ? in the window. */
const asks = (win: Page) => win.locator('[data-what-is-this]');

/** Hold Alt for a look at the keys (as long as an operator does: past the half second that makes it a look). */
async function lookWithAlt(win: Page, key: Locator): Promise<void> {
  const focused = () => win.evaluate(() => document.hasFocus());
  const before = await focused();
  await win.keyboard.down('Alt');
  await expect.poll(() => seen(key), { message: 'the key shown while Alt is held' }).toBe(true);
  await holdStill(
    async () => (await seen(key)) && (await asks(win).count()) === 0,
    600,
    'Alt held for a look: the keys stay, and no ? comes with them',
  );
  await win.keyboard.up('Alt');
  await expect.poll(() => seen(key), { message: 'the key hidden once Alt is let go' }).toBe(false);
  // The window keeps the keyboard as it had it: no menu bar took it (Windows).
  expect(await focused()).toBe(before);
}

test('Pro Mode: Help off at a first start: no ?, the keys hidden but read out, Alt held shows them; Help on shows every ? and key, remembered on this computer', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // In the show controls' strip since alpha.28.1 (the status bar's until then: the owner, "also remove this line from
  // bottom").
  const help = win
    .getByRole('region', { name: 'Show controls' })
    .getByRole('button', { name: 'Help', exact: true });
  await expect(help).toHaveAttribute('data-testid', 'help-toggle');
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  // No ? anywhere: there were 12 in sight at this size until alpha.24.
  await expect(asks(win)).toHaveCount(0);
  const next = win.getByTestId('show-next');
  const nextKey = next.locator('kbd');
  const clearAll = win.getByTestId('layer-bar').getByRole('button', { name: /^Clear all/u });
  const clearAllKey = clearAll.locator('kbd');
  await expect.poll(() => seen(nextKey)).toBe(false);
  await expect.poll(() => seen(clearAllKey)).toBe(false);
  // Read out with its key all the same: Space since alpha.28 (UI P5, the key the operators press; → until then).
  await expect(next).toHaveAccessibleName(/^Next\s*Space$/u);
  await expect(clearAll).toHaveAccessibleName(/^Clear all\s*F1$/u);
  await expectNoSeriousA11yIssues(win, 'Help off');

  await lookWithAlt(win, nextKey);
  // Alt with another key is a shortcut, not Alt on its own: the keys hide.
  await win.keyboard.down('Alt');
  await expect.poll(() => seen(clearAllKey)).toBe(true);
  await win.keyboard.down('Shift');
  await expect.poll(() => seen(clearAllKey)).toBe(false);
  await win.keyboard.up('Shift');
  await win.keyboard.up('Alt');

  // Help on: every ? and key as before.
  await help.click();
  await expect(help).toHaveAttribute('aria-pressed', 'true');
  await expect(win.getByTestId('what-is-this-live')).toBeVisible();
  // No status bar, so no ? of its own (alpha.28.1); the strip's ?, just before Help there, as before.
  await expect(win.getByTestId('what-is-this-statusbar')).toHaveCount(0);
  await expect(win.getByTestId('what-is-this-controls')).toBeVisible();
  // In CI's 1024 × 645 the switch is its round ? alone, in the ?'s own 24 px, so the strip it is in holds no more than
  // it can: nothing runs past the window, and the strip does not scroll sideways.
  await win.setViewportSize({ width: 1024, height: 645 });
  await expect.poll(async () => (await help.boundingBox())?.width).toBe(24);
  await expect(help).toHaveAccessibleName('Help');
  await expect
    .poll(() => win.evaluate(() => document.documentElement.scrollWidth <= innerWidth), {
      message: 'the page does not scroll sideways at 1024 × 645',
    })
    .toBe(true);
  await expect
    .poll(
      () =>
        win
          .getByRole('region', { name: 'Show controls' })
          .evaluate((strip) => strip.scrollWidth <= strip.clientWidth),
      { message: 'the strip of show controls does not scroll sideways at 1024 × 645, Help on' },
    )
    .toBe(true);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.getByTestId('what-is-this-controls')).toBeVisible();
  await expect.poll(() => seen(nextKey)).toBe(true);
  await expect.poll(() => seen(clearAllKey)).toBe(true);
  await expect(next).toHaveAccessibleName(/^Next\s*Space$/u);
  await expect(clearAll).toHaveAccessibleName(/^Clear all\s*F1$/u);
  // A ? opens its words as before.
  await win.getByTestId('what-is-this-live').click();
  const card = win.getByTestId('what-is-this');
  await expect(card).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'Help on, a ? open');
  // Help off, by the keyboard: the card and every ? go, the keys hide; on again, the card is not open again.
  await help.focus();
  await win.keyboard.press('Enter');
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  await expect(card).toHaveCount(0);
  await expect(asks(win)).toHaveCount(0);
  await expect.poll(() => seen(nextKey)).toBe(false);
  await win.keyboard.press('Enter');
  await expect(help).toHaveAttribute('aria-pressed', 'true');
  await expect(win.getByTestId('what-is-this-live')).toBeVisible();
  await expect(card).toHaveCount(0);
  await app.close();

  // Remembered on this computer: on after a new start, and off again once turned off.
  const again = await relaunchApp(userData);
  const win2 = await operatorPage(again.app);
  await win2.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win2);
  const help2 = win2.getByTestId('help-toggle');
  await expect(help2).toHaveAttribute('aria-pressed', 'true');
  await expect(win2.getByTestId('what-is-this-live')).toBeVisible();
  await help2.click();
  await expect(asks(win2)).toHaveCount(0);
  await again.app.close();
  const third = await relaunchApp(userData);
  const win3 = await operatorPage(third.app);
  await operatorReady(win3);
  await expect(win3.getByTestId('help-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(asks(win3)).toHaveCount(0);
  await third.app.close();
});

test('Simple Mode: the keys hidden at rest, Alt held shows them, Help on shows them; never a ?', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  const help = win
    .getByRole('region', { name: 'Show controls' })
    .getByRole('button', { name: 'Help', exact: true });
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  const blackout = win.getByTestId('simple-blackout');
  const blackoutKey = blackout.locator('kbd');
  const nextKey = win.getByTestId('show-next').locator('kbd');
  await expect.poll(() => seen(blackoutKey)).toBe(false);
  await expect.poll(() => seen(nextKey)).toBe(false);
  await expect(blackout).toHaveAccessibleName(/^Black-out\s*B$/u);
  await lookWithAlt(win, blackoutKey);
  await help.click();
  await expect(help).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => seen(blackoutKey)).toBe(true);
  await expect.poll(() => seen(nextKey)).toBe(true);
  await expect(asks(win)).toHaveCount(0);
  await expectNoSeriousA11yIssues(win, 'Simple Mode, Help on');
  await app.close();
});

/** A lower third, placeholder words only: one deleted is a change the Undo line says. */
const lowerThird = (name: string): LowerThirdInput => ({
  lines: [name, 'Placeholder title', ''],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'hall',
  animation: 'fade-quick',
});

test('nothing moves as the keys come and go but Clear all’s icon and words, by its key’s room: Help off, Alt held and Help on draw every show control and the Undo line, and what is on them, in place, at 1024 × 645 and 1440 × 820, in Pro and Simple Mode', async () => {
  test.setTimeout(150_000);
  // The Undo line's clock held (its test switch), so it stays while it is measured.
  const { app } = await launchApp({ DRASHTI_TEST_UNDO_LINE: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  // Two pins in the quick bar (Pro Mode's), so its keys are measured too.
  const set = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.quickBar.set([
      { kind: 'message', templateId: 'placeholder-message-1', label: 'Placeholder hello' },
      { kind: 'message', templateId: 'placeholder-message-2', label: 'Placeholder thanks' },
    ]),
  );
  expect(set.ok).toBe(true);
  await expect(win.getByTestId('quick-bar').getByRole('button')).toHaveCount(2);
  // A lower third deleted with its trash: the Undo line at the left column's foot, with Undo and its key.
  await win.evaluate(async (i) => {
    const made = await (globalThis as PageGlobals).drashti.lowerThirds.save(null, i);
    if (!made.ok) throw new Error(made.message);
  }, lowerThird('Placeholder one'));
  await openSection(win, 'lower-thirds');
  await win.getByTestId('lower-thirds-panel').getByTestId('lower-third-delete').click();
  const undoLine = win.getByTestId('undo-removal');
  await expect(undoLine).toContainText('Deleted “Placeholder one”');
  const help = win.getByTestId('help-toggle');
  const nextKey = win.getByTestId('show-next').locator('kbd');
  for (const mode of ['pro', 'simple'] as const) {
    if (mode === 'simple') {
      await chooseMenuItem(app, 'switch-mode');
      await expect(win.getByTestId('simple-mode')).toBeVisible();
    }
    for (const size of [CI_WINDOW, { width: 1440, height: 820 }]) {
      const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} × ${String(size.height)}`;
      await win.setViewportSize(size);
      await expect(help).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(() => seen(nextKey), { message: `${where}: Next's key hidden` }).toBe(false);
      if (mode === 'pro') await expect(undoLine.getByRole('button', { name: /^Undo/u })).toBeVisible();
      // Measured once the resize has settled (the Mac's CI once read the boxes 17 ms after it, mid-layout).
      const atRest = await settledButtons(win, size);
      // Pro Mode's 14 less the bar's Ticker clear (F7), which went with the ticker after alpha.25 (layer-clears.ts,
      // 37eb236f7). Simple Mode's bar never had it (Slide, Background and Audio only), so its 8 stand.
      expect(atRest.length, `${where}: what is measured`).toBeGreaterThanOrEqual(mode === 'pro' ? 13 : 8);
      // And Pro Mode's one-layer clears by name, exactly: the Ticker's gone, each other one still measured.
      if (mode === 'pro')
        expect(
          atRest.map((b) => b.slice(0, b.indexOf(': '))).filter((name) => /^Clear (?!all)/u.test(name)),
          `${where}: the bar's one-layer clears`,
        ).toEqual(['Clear slide', 'Clear background', 'Clear audio', 'Clear messages']);
      // Pro Mode's Clear all's first part at rest, its key out of the flow; with the keys shown it steps aside by
      // exactly its key's room, within bar-centre.spec.ts's 0.5 px, and comes back.
      const firstAtRest = await clearAllFirst(win);
      if (mode === 'pro') {
        expect(firstAtRest, `${where}: Clear all's first part`).not.toBeNull();
        expect(firstAtRest?.inFlow, `${where}: Clear all's key out of the flow at rest`).toBe(false);
      }
      const clearAllWhere = async (shown: boolean, why: string) => {
        const now = await clearAllFirst(win);
        expect(
          clearAllOff(now, firstAtRest, shown),
          `${why}: Clear all's first part ${JSON.stringify(now)}, at rest ${JSON.stringify(firstAtRest)}`,
        ).toBeLessThanOrEqual(0.5);
      };
      // Alt held for a look: the keys come, and nothing moves all the while it is held (Clear all's insides as above).
      await win.keyboard.down('Alt');
      await expect.poll(() => seen(nextKey), { message: `${where}: Next's key shown with Alt` }).toBe(true);
      await holdStill(
        async () =>
          JSON.stringify(await keyedButtons(win)) === JSON.stringify(atRest) &&
          clearAllOff(await clearAllFirst(win), firstAtRest, true) <= 0.5,
        600,
        `${where}: Alt held, every one where it was`,
      );
      expect(await keyedButtons(win), `${where}: Alt held`).toEqual(atRest);
      await clearAllWhere(true, `${where}: Alt held`);
      await win.keyboard.up('Alt');
      await expect.poll(() => seen(nextKey), { message: `${where}: Next's key hidden again` }).toBe(false);
      expect(await keyedButtons(win), `${where}: Alt let go`).toEqual(atRest);
      await clearAllWhere(false, `${where}: Alt let go`);
      // Help on: the keys come, and nothing moves; Help off again.
      await help.dispatchEvent('click');
      await expect(help).toHaveAttribute('aria-pressed', 'true');
      await expect
        .poll(() => seen(nextKey), { message: `${where}: Next's key shown with Help on` })
        .toBe(true);
      expect(await keyedButtons(win), `${where}: Help on`).toEqual(atRest);
      await clearAllWhere(true, `${where}: Help on`);
      await help.dispatchEvent('click');
      await expect(help).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(() => seen(nextKey)).toBe(false);
      expect(await keyedButtons(win), `${where}: Help off again`).toEqual(atRest);
      await clearAllWhere(false, `${where}: Help off again`);
    }
  }
  await app.close();
});

test('in forced colours (a contrast theme), Help pressed and not pressed look different', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await win.emulateMedia({ forcedColors: 'active' });
  const help = win.getByTestId('help-toggle');
  const ground = () => help.evaluate((b) => getComputedStyle(b).backgroundColor);
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  const off = await ground();
  await help.dispatchEvent('click');
  await expect(help).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(ground, { message: 'Help on draws a ground of its own' }).not.toBe(off);
  // And one that is not the bar's own it stands on (the system paints both its Canvas without help.css's highlight:
  // the release lead's re-review, SHOULD-R1, as a see-through Canvas and an opaque one already differ): the show
  // controls' strip since alpha.28.1, the status bar's until then.
  const bar = () =>
    win.getByRole('region', { name: 'Show controls' }).evaluate((f) => getComputedStyle(f).backgroundColor);
  expect(await ground(), 'Help on, against the show controls’ ground').not.toBe(await bar());
  await win.emulateMedia({ forcedColors: 'none' });
  await app.close();
});

/*
 * alpha.29, Pro Mode: Pro opens in the Console arrangement (68105b6ba), whose tools are chips in the top bar's one
 * horizontal toolbar (ToolRail.tsx PlacedToolRail, placement 'topbar', `tool-rail-scroll`; 2d2aa5976, eb8aa9072,
 * 4dd45994e; ui29 CHANGES-29.md Layout §4), and below 1280 px QR code, MIDI and OSC are folded into its More
 * (`tool-more`, its menu `tool-more-menu`; ArrangementLiveTools.tsx useCompactTools, 0f80bde1a; BUILD-SPEC.md §2: "At
 * 1024 px, QR, MIDI and OSC fold into More"). The open tool's panel lies in the grid's own `tool` slot under LIVE
 * (`tool-drawer-scroll` in it; ArrangementLive.tsx: "the grid keeps the tool and fixed Sound desk in their own slots"),
 * not in LIVE's complementary as in alpha.28's live column, which Simple Mode keeps (CHANGES-29.md Layout §9).
 * live-tools.ts's expectProToolInventory reads the same toolbar where the arrangement places it (5b1240a0c4) and the top
 * bar's measured fold (top-bar-fold.ts); these local equals read the top bar as well.
 */

/** The place a node lies in the arranged grid. */
const placeOf = (node: Locator) =>
  node.evaluate((el) => el.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null);

/**
 * Pro Mode's tools: exactly the ten EXPECTED_LIVE_TOOLS names, in order, the top bar's chips and then More's items
 * where it folds some (whether it does at the window's size is not read here), along one horizontal toolbar in the top
 * slot, one Tab stop in it.
 */
async function expectTopBarTools(win: Page): Promise<void> {
  const bar = win.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(bar).toBeVisible();
  await expect(bar).toHaveAttribute('aria-orientation', 'vertical');
  expect(await placeOf(bar), 'the approved Console side rail').toBe('rail');
  const ids = (scope: Locator) =>
    scope
      .locator('[data-testid^="tool-rail-"]')
      .evaluateAll((all) => all.map((el) => el.getAttribute('data-testid')));
  await expect
    .poll(async () => [...(await ids(bar)), ...(await ids(win.getByTestId('tool-more-menu')))])
    .toEqual(EXPECTED_LIVE_TOOLS.map((tool) => `tool-rail-${tool.id}`));
  await expect(bar.locator('button[tabindex="0"]')).toHaveCount(1);
}

for (const mode of ['pro', 'simple'] as const)
  for (const tool of mode === 'pro' ? EXPECTED_LIVE_TOOLS : [EXPECTED_LIVE_TOOLS[0]])
    test(`turning Help on or off moves no root, heading, action or show control with ${tool.name} selected in ${mode} Mode at 1024 × 645 and 1410 × 900`, async () => {
      test.setTimeout(150_000);
      const { app } = await launchApp();
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.evaluate(async () => {
        const made = await (globalThis as PageGlobals).drashti.timers.create({
          name: 'Placeholder timer',
          kind: 'countdown',
          durationMs: 300_000,
          targetTime: null,
          allowsOverrun: false,
        });
        if (!made.ok) throw new Error(made.message);
      });
      if (mode === 'simple') {
        await chooseMenuItem(app, 'switch-mode');
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      // Pro Mode's tools are exactly the ones EXPECTED_LIVE_TOOLS names, in order, so neither Show a Window nor Show a
      // Stream Link, which went after alpha.25 (37eb236f7): s60-helpcount's sections by name, as the top bar draws them
      // (alpha.29; alpha.28's rail beside LIVE until then).
      if (mode === 'pro') await expectTopBarTools(win);
      // A tool the top bar folds into More is chosen through More, as the operator does (live-tools.ts selectLiveTool).
      await selectLiveTool(win, tool.id);
      // Timers is on the side again (alpha.28 UI P11): its Show is under LIVE as before alpha.27, and holds still too.
      await expect(win.getByTestId('timers').getByTestId('timer-show')).toHaveCount(
        tool.id === 'timers' ? 1 : 0,
      );
      const help = win.getByTestId('help-toggle');
      // Under LIVE, where each mode keeps the open tool: Pro Mode's grid `tool` slot (alpha.29), Simple Mode's live
      // column, its complementary "Live" (alpha.28).
      const live =
        mode === 'pro'
          ? win.getByTestId('arrangement-grid').locator('[data-arrangement-slot="tool"]')
          : win.getByRole('complementary', { name: 'Live' });
      for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
        const where = `${mode} Mode, ${tool.name}, at ${String(size.width)} × ${String(size.height)}`;
        await win.setViewportSize(size);
        await expect
          .poll(() => win.evaluate(() => [window.innerWidth, window.innerHeight]))
          .toEqual([size.width, size.height]);
        if (mode === 'pro') {
          // The arranged grid takes its columns from the window's resize event (a frame or more later), then the open
          // tool's panel in the `tool` slot under LIVE.
          await columnsLaidOutFor(win, size.width);
          expect(await placeOf(win.getByTestId(`tool-slot-${tool.id}`)), `${where}: its panel`).toBe('tool');
        }
        // The open tool's reveals at this size done (drawn), then LIVE's column (Pro Mode: the open tool's place under
        // LIVE) put back at its top, and that drawn.
        await drawn(win);
        await liveColumnToTop(live);
        await drawn(win);
        await expect(help).toHaveAttribute('aria-pressed', 'false');
        const atRest = await stillFor(() => liveParts(win), `under LIVE, ${where}`);
        const keys = atRest.map((entry) => entry.split(' = ')[0]);
        expect(
          keys.filter((key) => key?.endsWith(':root')),
          `${where}: exactly its selected root`,
        ).toEqual([`tool:${tool.id}:root`]);
        expect(
          keys.filter((key) => key?.endsWith(':header')),
          `${where}: exactly its selected header`,
        ).toEqual([`tool:${tool.id}:header`]);
        expect(
          keys.filter((key) => key?.startsWith('fixed:')),
          `${where}: exact fixed show controls`,
        ).toEqual([
          'fixed:live-preview',
          'fixed:show-back',
          'fixed:show-next',
          ...(mode === 'pro' ? ['fixed:show-oops'] : []),
          'fixed:sound-levels',
        ]);
        expect(keys.filter((key) => key?.startsWith('dock:'))).toEqual([
          'dock:tool-rail-scroll',
          'dock:tool-drawer-scroll',
        ]);
        expect(keys).toContain(`tool:${tool.id}:action:group-${tool.id}-toggle`);
        expect(keys.filter((key) => key === 'tool:timers:timer-show')).toHaveLength(
          tool.id === 'timers' ? 1 : 0,
        );
        await help.dispatchEvent('click');
        await expect(help).toHaveAttribute('aria-pressed', 'true');
        if (mode === 'pro') await expect(win.getByTestId(`what-is-this-${tool.help}`)).toBeVisible();
        else await expect(win.locator('[data-what-is-this]')).toHaveCount(0);
        expect(await stillFor(() => liveParts(win), `with Help on, ${where}`), `${where}: Help on`).toEqual(
          atRest,
        );
        await help.dispatchEvent('click');
        await expect(help).toHaveAttribute('aria-pressed', 'false');
        await expect(win.locator('[data-what-is-this]')).toHaveCount(0);
        expect(
          await stillFor(() => liveParts(win), `with Help off again, ${where}`),
          `${where}: Help off`,
        ).toEqual(atRest);
      }
      await app.close();
    });

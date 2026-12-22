import { DEFAULT_DARK, DEFAULT_LIGHT } from './approved-appearance-axis';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FOLLOW } from '../../src/shared/appearance/appearances';
import { chooseMenuItem, holdStill, launchApp, operatorPage, operatorReady, OWN_APPEARANCE } from './helpers';
import { logText } from './log-lines';

/*
 * Live appearances (Session 60, the owner's Q60-36 (3), his motion safety rule "Yes, A" and Q60-45): a live look's
 * touch moves only in the header and the band, behind every word, by transform and opacity alone, never on LIVE or
 * the show's controls; it never moves without a graphics chip (CI's Windows draws without one: there it must never
 * appear), and Moving: Off, interface motion Off and Reduce motion hold it still, as does streaming or recording on
 * a slow computer (four logical cores or fewer); it comes back by itself. A still look never draws it. Placeholder
 * content only; recording into a folder of the test's own, never to the internet.
 *
 * alpha.29 (a lead-approved supersede, 16 Dec): the old appearances are gone, and the live (moving) ones with them
 * (CHANGES-29.md Colour §1 "The old appearances are gone", §4 "every other old appearance -> Black or White by that
 * setting"). Main starts with the bundled colour catalogues alone (cf6f14bd1 "Start Main with the twenty bundled colour
 * catalogues", on bc490edcf "Prepare strict catalogue service mount"; 0fa3a7e34 sc-pstart): every set is
 * combinationAppearance's, which has no `moving`, and no catalogue of the twenty has one, so <html>'s
 * data-look-motion is always empty (appearance-service.ts now(): `shown.moving?.kinds ?? []`) and LookMotion and
 * LiveSurfaces, still mounted, draw nothing. An alpha.28 choice other than Black or White is read as Follow the
 * computer (59c653fd4 "Persist arrangement choices": migrateLegacyColourChoice; legacy-appearance-ids.v1.json).
 * Retired with them, each test block removed:
 *  - "a live look moves in the header and the band only, behind every word, by transform and opacity; never LIVE or
 *    the show's controls, and never without a graphics chip" (Diwali): no look moves;
 *  - "Moving: Off, interface motion Off and Reduce motion hold a live look still, and it comes back by itself" (Dusk
 *    Slate): nothing moves to be held or to come back (the Moving switch itself: appearance-window.spec.ts);
 *  - "streaming or recording holds a live look still on a slow computer (four logical cores or fewer), and not on a
 *    faster one" (Sandhya): the same;
 *  - "without a graphics chip a live look never moves, and a still look never draws a touch": its live look
 *    (Uttarayan) is Follow now, so its first half had nothing to hold; its second half is kept, stricter, below.
 * One check stands: a saved alpha.28 live appearance opens without error in its still form, with nothing moving.
 */

const look = (win: Page, where: 'header' | 'band') => win.getByTestId(`look-motion-${where}`);

/** The window has opened settled (ui/motion.ts): only then may anything move. */
async function opened(win: Page): Promise<void> {
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
}

/**
 * What could move for a live look: a touch animating in a look's layer (LookMotion.tsx), and a surface light's
 * clock (LiveSurfaces.tsx, live-surfaces.css), with the root's data-live-surfaces.
 */
const motions = (win: Page) =>
  win.evaluate(() => {
    const all = document.getAnimations();
    return {
      touches: all.filter((a) => {
        const target = (a.effect as KeyframeEffect | null)?.target ?? null;
        return target !== null && target.closest('[data-touch-layer]') !== null;
      }).length,
      surfaces: all.filter((a) => a instanceof CSSAnimation && a.animationName === 'live-surface-drift')
        .length,
      state: document.documentElement.getAttribute('data-live-surfaces'),
    };
  });
/** No look's layer, no touch animating and no surface light. */
const nothingMoves = async (win: Page) =>
  (await look(win, 'header').count()) === 0 &&
  (await look(win, 'band').count()) === 0 &&
  JSON.stringify(await motions(win)) === JSON.stringify({ touches: 0, surfaces: 0, state: null });

/** The tests' chip switch (stream-warm.spec.ts's WITH_A_CHIP): so a missing chip never holds a live look here. */
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };

test('a saved alpha.28 live appearance (Diwali, Moving On) opens without error in its still form, Black or White by the computer, and a still look never draws a touch', async () => {
  // alpha.28's own file, as its writeAppearance wrote it (d516cc4d0 "Release 1.0.0-alpha.28": no arrangement, no
  // colourState), Diwali chosen (a live look: its glow in the header, its light on the surfaces) and Moving On. In Ek,
  // so the file is seen read: one set aside starts in Saral (CHANGES-29 Colour §4: "Saral, Ek and Rekha are
  // untouched").
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
  writeFileSync(
    join(userData, 'drashti-appearance.json'),
    JSON.stringify(
      {
        version: 1,
        choice: 'diwali',
        motion: 'calm',
        layout: 'ek',
        own: [],
        seconds: {},
        moving: true,
        favourites: [],
      },
      null,
      2,
    ),
  );
  // Its own appearance (not the run's switch), with a graphics chip, Calm and no Reduce motion: nothing but the look
  // itself may hold it still (shared/appearance/moving.ts movingNow).
  const { app } = await launchApp({ ...OWN_APPEARANCE, ...WITH_A_CHIP }, userData);
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await opened(win);
    const html = win.locator('html');
    await expect(html).toHaveAttribute('data-chip', 'yes');
    await expect(html).toHaveAttribute('data-window-visible', 'yes');
    // Opened without error: the file read, never set aside or said unreadable, its settings kept.
    expect(readdirSync(userData).filter((name) => name.startsWith('drashti-appearance.unreadable'))).toEqual(
      [],
    );
    expect(logText(userData)).not.toContain('drashti-appearance.json could not be read');
    await expect(html).toHaveAttribute('data-layout', 'saral');
    await expect(html).toHaveAttribute('data-interface-motion', 'calm');
    await expect(html).toHaveAttribute('data-moving', 'on');
    // Its still form: Follow the computer (59c653fd4), so Black on a dark computer and White on a light one
    // (CHANGES-29 Colour §4), the shown set's motions none.
    const computer = await app.evaluate(({ nativeTheme }) => ({
      source: nativeTheme.themeSource,
      dark: nativeTheme.shouldUseDarkColors,
    }));
    expect(computer.source).toBe('system');
    const first = computer.dark ? DEFAULT_DARK.id : DEFAULT_LIGHT.id;
    await expect(html).toHaveAttribute('data-appearance', first);
    await expect(html).toHaveAttribute('data-look-motion', '');
    await holdStill(() => nothingMoves(win), 1500, `${first}: a still look never draws a touch`);
    // No error notice: none in the operator window's notice place (Pro's, in the tool slot: ArrangementNotices.tsx;
    // a warning's or an error's card is an alert, Notice.tsx and StatusBar.tsx NoticeCard), none in the Appearance
    // window, which has Follow chosen, Moving On and the shown set still, and offers no Diwali.
    const notices = win.locator('[data-arrangement-slot="tool"] [data-testid="notice-place"]');
    await expect(notices).toHaveCount(1);
    await expect(notices.getByRole('alert')).toHaveCount(0);
    await chooseMenuItem(app, 'appearance-window');
    const sheet = win.getByTestId('appearance-dialog');
    await expect(sheet).toBeVisible();
    const follow = sheet.locator(`[data-testid="appearance-choice"][data-choice="${FOLLOW}"]`);
    await expect(follow).toHaveAttribute('aria-checked', 'true');
    await expect(follow).toContainText(`(now ${computer.dark ? DEFAULT_DARK.name : DEFAULT_LIGHT.name})`);
    await expect(sheet.locator('[data-testid="appearance-choice"][aria-checked="true"]')).toHaveCount(1);
    await expect(sheet.getByRole('switch', { name: 'Moving' })).toHaveAttribute('aria-checked', 'true');
    await expect(sheet.getByTestId('appearance-moving-words')).toContainText(
      `${computer.dark ? DEFAULT_DARK.name : DEFAULT_LIGHT.name} is still.`,
    );
    await expect(sheet.locator('[data-choice="diwali"]')).toHaveCount(0);
    await expect(sheet.getByTestId('appearance-problem')).toHaveCount(0);
    await expect(sheet.getByRole('alert')).toHaveCount(0);
    // The computer turning dark, then light (Electron's own setting stands in for it): each still form in turn.
    for (const [source, set, name] of [
      ['dark', DEFAULT_DARK.id, DEFAULT_DARK.name],
      ['light', DEFAULT_LIGHT.id, DEFAULT_LIGHT.name],
    ] as const) {
      await app.evaluate(({ nativeTheme }, s) => {
        nativeTheme.themeSource = s;
      }, source);
      await expect(html).toHaveAttribute('data-appearance', set);
      await expect(follow).toContainText(`(now ${name})`);
      await expect(sheet.getByTestId('appearance-moving-words')).toContainText(`${name} is still.`);
      await expect(html).toHaveAttribute('data-moving', 'on');
      await expect(html).toHaveAttribute('data-look-motion', '');
      await holdStill(() => nothingMoves(win), 1500, `${set}: a still look never draws a touch`);
    }
  } finally {
    await app.close();
  }
});

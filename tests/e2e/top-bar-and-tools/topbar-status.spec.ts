import { expectLiveWords } from '../helpers/seeing/live-words';
import { ACTIVE_ARRANGEMENTS } from '../helpers/seeing/approved-appearance-axis';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { answerAgain, stopAnswering } from '../helpers/access';
import { NETWORK_ENV, networkOn } from '../helpers/shows/devices';
import { fitFaults } from '../helpers/seeing/fit';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { settle, topBar, topBarFaults as faults, type TopBar } from './top-bar-fold';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The top bar's live status is always drawn whole (the lead's ruling of 16 Dec 2026, after the 1280 px More fold left
 * "Nothing live" cut short in 36 of the BASICS probe's 80 cells, and the access line took it away at 1024): "Nothing
 * live", its badge and the on-air states beside it. As the bar narrows it gives way in one order (the lead's second
 * ruling that day): the group's words become icons, then a long live line (a deck's name · slide) shortens, its full
 * words in its title, to the room "Nothing live" takes, then the network's badge (Phones on) becomes its icon and count
 * (the lead's third ruling, after operator-fit:276), and only then do tools fold into More, from the last one, no
 * more of them than that floor needs: one fewer folded would not fit (with top-bar-fold.ts's margin, so the bar never
 * folds and unfolds a chip, or its words, again and again). One tool alone is never folded, as More would take its place
 * and free nothing. So going live never folds a tool, and at 1440 px, where દૃષ્ટિ joins, a slide live keeps as many
 * tools in view as at 1410.
 */

const ARRANGEMENTS = ACTIVE_ARRANGEMENTS;
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1410, height: 900 },
  { width: 1440, height: 900 },
  { width: 1512, height: 982 },
  { width: 1920, height: 1080 },
] as const;
/** A deck of three slides named `title`, its first slide live, once the top bar is measured for it. */
async function goLive(win: Page, title: string) {
  const made = await win.evaluate(
    ([name, text]) => (globalThis as PageGlobals).drashti.library.newFromWords(name, text),
    [title, 'One\n\nTwo\n\nThree'] as const,
  );
  if (!made.ok) throw new Error(made.message);
  await win.evaluate(
    (presentationId) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId,
        slideIndex: 0,
      }),
    made.id,
  );
  await expectLiveWords(win, `${title} · slide 1 of 3`, true);
  await settle(win);
  return topBar(win);
}

/** A deck name long enough to be shortened at every width the top bar is tried at here. */
const LONG = 'Morning sabha · Shri Harililamrut, the long verses of the evening katha, sung twice · '
  .repeat(2)
  .trim();

test('Console’s live status stays whole from1024 to1920 with all ten tools in the approved rail', async () => {
  test.setTimeout(5 * 60_000);
  const { app } = await launchApp();
  const cells: (TopBar & { arrangement: string; width: number })[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      for (const id of ARRANGEMENTS) {
        expect(
          await win.evaluate(
            (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
            `arrangement:${id}`,
          ),
        ).toEqual({ ok: true });
        await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', id);
        await settle(win);
        cells.push({ ...(await topBar(win)), arrangement: id, width: size.width });
      }
    }
  } finally {
    const out = process.env['UI29_TOPBAR_OUT'];
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'top-bar-folds.json'), JSON.stringify(cells, null, 1));
    }
    await app.close();
  }
  expect(cells).toHaveLength(ARRANGEMENTS.length * SIZES.length);
  for (const cell of cells) expect(cell.placement, 'Console reads its real rail').toBe('rail');
  const wrong = cells.flatMap((cell) =>
    faults(cell).map((line) => `${cell.arrangement} ${String(cell.width)}: ${line}`),
  );
  expect(wrong, `${String(wrong.length)} top-bar fault(s)`).toEqual([]);
});

test('a long live line at 1280 × 720 shortens, its full words in its title, and folds no tool; a shorter one shortens less', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await settle(win);
    const idle = await topBar(win);
    expect(idle.words).toBe('Nothing live');
    expect(idle.short).toBe(0);
    expect(faults(idle)).toEqual([]);
    const long = await goLive(win, LONG);
    expect(faults(long)).toEqual([]);
    expect(long.short, 'the long line shortened').toBeGreaterThan(0);
    expect(long.title).toBe(`${LONG} · slide 1 of 3`);
    expect(long.folded, 'no tool folded for a live line').toEqual(idle.folded);
    // A shorter one ("Live: Om · slide 1 of 3", still wider than "Nothing live") is shortened less, and folds none.
    const short = await goLive(win, 'Om');
    expect(faults(short)).toEqual([]);
    expect(short.short, 'a shorter line shortened less').toBeLessThan(long.short);
    expect(short.folded).toEqual(idle.folded);
  } finally {
    await app.close();
  }
});

test('at 1440 × 900 with a slide live no fewer tools are in view than at 1410; the line shortens first, the words stay icons', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1410, height: 900 });
    await settle(win);
    const at1410 = await goLive(win, LONG);
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await settle(win);
    const at1440 = await topBar(win);
    for (const bar of [at1410, at1440]) {
      expect(bar.placement).toBe('rail');
      expect(faults(bar)).toEqual([]);
      expect(bar.short, `the long line shortened (${bar.words})`).toBeGreaterThan(0);
      expect(bar.shownWords).toBe(false);
    }
    expect(at1440.chips.length, 'tools in view at 1440').toBeGreaterThanOrEqual(at1410.chips.length);
    expect(at1440.folded).toEqual([]);
  } finally {
    await app.close();
  }
});

test('the access line at1024 ×645 leaves live status whole and all rail tools available as it comes and goes', async () => {
  test.setTimeout(150_000);
  // As access-stop.spec.ts's QUICK: a check every 2 s, the line after 12 s with no answer; "the hour" 10 minutes.
  const { app, access } = await launchApp({
    DRASHTI_TEST_ACCESS_CHECK_MS: '2000',
    DRASHTI_TEST_ACCESS_TIMEOUT_MS: '1000',
    DRASHTI_TEST_ACCESS_BAR_MS: '12000',
    DRASHTI_TEST_ACCESS_STOP_MS: '600000',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await settle(win);
    const before = await topBar(win);
    expect(faults(before)).toEqual([]);
    stopAnswering(access);
    const line = win.getByTestId('access-offline-notice');
    await expect(line).toBeVisible({ timeout: 60_000 });
    await settle(win);
    const crowded = await topBar(win);
    expect(faults(crowded)).toEqual([]);
    expect(crowded.words).toBe('Nothing live');
    expect(crowded.folded).toEqual([]);
    expect(before.folded).toEqual([]);
    answerAgain(access);
    await expect(line).toHaveCount(0, { timeout: 30_000 });
    await settle(win);
    const after = await topBar(win);
    expect(faults(after)).toEqual([]);
    expect(after.folded).toEqual([]);
  } finally {
    await app.close();
  }
});

test('with Phones on the network badge gives up its words for its icon and count before any tool folds, its words in its tooltip, and lies over no chip, 1024 to 1920 px', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await networkOn(win);
    const badge = win.getByTestId('network-badge');
    await expect(badge).toBeVisible();
    const bars: Record<number, TopBar> = {};
    for (const size of [
      { width: 1024, height: 645 },
      { width: 1280, height: 720 },
      { width: 1410, height: 900 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      await sizeOperatorWindow(app, win, size);
      await settle(win);
      const where = `${String(size.width)} × ${String(size.height)}`;
      const bar = await topBar(win);
      bars[size.width] = bar;
      expect(bar.placement, where).toBe('rail');
      expect(faults(bar), where).toEqual([]);
      // Nothing in the top bar over another (operator-fit:276 at 1280: "devices" over the Audio chip).
      expect(
        (await fitFaults(win, [])).filter((line) => line.startsWith('the header')),
        `${where}: nothing in the top bar over another`,
      ).toEqual([]);
      // Its words are always its name for screen readers.
      await expect(badge, where).toContainText('Network on');
    }
    // How many tools fold with Phones on, for the docs (C091 in A29-OPEN-ITEMS-SWEEP.md): recorded, not pinned, as the
    // measured rule decides them (faults() above checks it folds no more than the floor needs).
    const folds = Object.fromEntries(
      Object.entries(bars).map(([width, bar]) => [
        width,
        { folded: bar.folded.length, badgeIcon: bar.badgeIcon },
      ]),
    );
    test.info().annotations.push({
      type: 'folded with Phones on',
      description: [1024, 1280, 1440]
        .map((w) => `${String(w)}: ${String(bars[w]?.folded.length)}`)
        .join(', '),
    });
    const out = process.env['UI29_TOPBAR_OUT'];
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'phones-on-folds.json'), JSON.stringify(folds, null, 1));
    }
    // The owner-approved side rail frees the former header tools' room (E8). At1280 the full badge now fits;
    // retain its accessible name and tooltip, and the unchanged fit/give-way guards at every measured size.
    const at1280 = bars[1280];
    expect(at1280?.badgeIcon, 'the full badge fits beside the approved rail at1280').toBe(false);
    expect(at1280?.badgeWords).toBeGreaterThan(1);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await settle(win);
    await badge.hover();
    // The window's own tooltip, aria-hidden as the words are its name already (NetworkBadge.tsx: describes={false}).
    await expect(win.locator('[role="tooltip"]')).toContainText('Network on');
  } finally {
    await app.close();
  }
});

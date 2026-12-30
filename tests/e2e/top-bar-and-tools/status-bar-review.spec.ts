import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EventChannel, EventContract } from '../../../src/shared/bridge/ipc';
import { IPC } from '../../../src/shared/bridge/ipc';
import { festivalsLine, samvatLine, type CalendarDay } from '../../../src/shared/calendar/calendar';
import { silentWords, type SoundLevels } from '../../../src/shared/video-and-sound/sound';
import type { ScreenStatus } from '../../../src/shared/screens/screens';
import type { SaveJob } from '../../../src/shared/video-and-sound/trim';
import { stopAnswering } from '../helpers/access';
import { fitFaults } from '../helpers/seeing/fit';
import {
  closeLibrary,
  dropFiles,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { tooltipOf } from '../helpers/seeing/window-tooltip';

/* The release lead's three statusbar MUSTs (28 Nov): combined warnings must fit without moving Sound/Help,
 * failed screens must not widen the summary, and task buttons must keep their entire 24 px edge and focus ring.
 * IPC fixtures deliver real production payloads to the operator only; no output or show-engine code is replaced.
 * Since alpha.28.1 there is no status bar (the owner: "also remove this line from bottom"; the file keeps its name):
 * each MUST holds where the bar's parts went: the screens' count and the access line in the top bar, Sound on LIVE's
 * Audio row, the calendar last of the left column's space buttons, Help in the strip of show controls, and what came
 * and went (the switches' Turn on, the screens' line, what is muted, the warnings, the tasks) in the status cards
 * with the notices, at the LIVE column's foot.
 */
// Owner's natural-date brief: independent Intl expectation, never read back from the app.
const naturalCalendarDate = () =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
const WIDE = { width: 1410, height: 900 } as const;
// 1344 (alpha.28 UI pass, P1: audit topbar S1): the least width with the screens' summary and Sound in their full rooms.
const SIZES = [CI_WINDOW, { width: 1280, height: 720 }, { width: 1344, height: 720 }, WIDE];
const QUICK = {
  DRASHTI_TEST_ACCESS_CHECK_MS: '2000',
  DRASHTI_TEST_ACCESS_TIMEOUT_MS: '1000',
  DRASHTI_TEST_ACCESS_BAR_MS: '12000',
  DRASHTI_TEST_ACCESS_STOP_MS: '600000',
};

async function tell<C extends EventChannel>(app: ElectronApplication, channel: C, value: EventContract[C]) {
  await app.evaluate(
    ({ BrowserWindow }, { channel, value }) => {
      const operator = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().includes('index.html'),
      );
      if (!operator) throw new Error('no operator window');
      operator.webContents.send(channel, value);
    },
    { channel, value },
  );
}

const steady = (win: Page) =>
  win.evaluate(() => {
    const selectors = [
      '[data-testid="screens-summary"]',
      '[data-testid="sound-status"], [data-testid="sound-warning"]',
      // The calendar's room is held before it comes (alpha.28.1: one 24 px box either way).
      '[data-testid="today-calendar"], [data-testid="today-calendar-room"]',
      '[data-testid="help-toggle"]',
      '[data-show-control]',
    ];
    return selectors.flatMap((selector) =>
      [...document.querySelectorAll(selector)].map((el) => {
        const r = el.getBoundingClientRect();
        return `${selector}: ${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`;
      }),
    );
  });

/** ResizeObserver updates the columns after the viewport changes: compare only once their baseline is stable. */
async function settledSteady(win: Page): Promise<string[]> {
  let last: string[] = [];
  await expect
    .poll(
      async () => {
        const now = await steady(win);
        const same = now.length > 0 && JSON.stringify(now) === JSON.stringify(last);
        last = now;
        return same;
      },
      { message: 'operator layout settles before the state change', intervals: [1000] },
    )
    .toBe(true);
  return last;
}

/** The unrelated top notice changes the column height; its ResizeObserver must restore LIVE after Dismiss.
 * Windows' non-overlay scrollbar otherwise leaves a one-frame 10 px narrower picture in this footer fixture.
 * Require the SAME exact baseline for every footer/show control; a real movement never satisfies this fence.
 */
async function dismissStoppedNotice(win: Page, before: string[]) {
  const notice = win.getByTestId('screen-stopped-notice');
  if (await notice.count()) await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
  await expect
    .poll(() => steady(win), {
      message:
        'the independent stopped-screen notice has closed and LIVE has returned to its original bounds',
      intervals: [50, 100, 250],
    })
    .toEqual(before);
}

/**
 * Everything that was the status bar's fits in its home (alpha.28.1; until then one 28 px row needing no more than its
 * width, nothing outside it, no words cut): the top bar needs no more than its width, with the screens' count (32 px
 * tall as the group's buttons, 24 wide at least, its pill 24 px tall inside it) and the access line inside it; each status card is whole in the LIVE column's width and needs
 * no more than its own, its controls and its words in sight inside it (a button's words inside the button); Sound is a
 * 24 px button inside LIVE's Audio row, which needs no more than its width; the calendar is inside the top bar (alpha.29:
 * 24 px tall, its 24 px box below 1100 px and in Simple Mode); and fit.ts finds nothing wrong in the top bar or the LIVE
 * column, the live line apart (cut before any button is).
 */
async function fits(win: Page, where: string) {
  expect
    .soft(
      // alpha.29's top bar states (PARITY-PHOTOS item 9, the owner's approved photos): "the line is cut before any
      // button is", whole in its title; at 1024 px a screen's fault in the count leaves the live line less room.
      (await fitFaults(win, [], [{ selector: '[data-testid="live-text"]', words: 'Nothing live' }])).filter(
        (f) => f.startsWith('the header') || f.startsWith('the live column'),
      ),
      where,
    )
    .toEqual([]);
  expect
    .soft(
      await win.evaluate(() => {
        const faults: string[] = [];
        if (document.querySelector('footer[aria-label="Status"]')) faults.push('a status bar');
        const header = document.querySelector<HTMLElement>('[data-header]');
        const cards = document.querySelector<HTMLElement>('[data-testid="status-cards"]');
        const place = document.querySelector<HTMLElement>('[data-testid="notice-place"]');
        const left = document.querySelector<HTMLElement>('[data-testid="column-left"]');
        if (!header || !cards || !place || !left)
          return ['the top bar, the cards, their place or the left column missing'];
        const name = (el: Element) =>
          el.getAttribute('data-testid') ??
          el.getAttribute('aria-label') ??
          el.textContent.trim().slice(0, 40);
        const outside = (r: DOMRect, box: DOMRect) =>
          r.left < box.left - 0.01 ||
          r.right > box.right + 0.01 ||
          r.top < box.top - 0.01 ||
          r.bottom > box.bottom + 0.01;
        const drawn = (el: Element) => {
          for (let at: Element | null = el; at; at = at.parentElement) {
            const style = getComputedStyle(at);
            const r = at.getBoundingClientRect();
            if (style.display === 'none' || style.visibility === 'hidden' || (r.width <= 1 && r.height <= 1))
              return false;
          }
          return true;
        };
        // The top bar.
        const top = header.getBoundingClientRect();
        if (header.scrollWidth > header.clientWidth + 1)
          faults.push(`the top bar needs ${header.scrollWidth} px of ${header.clientWidth}`);
        for (const id of ['screens-summary', 'access-offline-notice']) {
          const el = document.querySelector(`[data-testid="${id}"]`);
          if (el && drawn(el) && (!header.contains(el) || outside(el.getBoundingClientRect(), top)))
            faults.push(`${id}: outside the top bar`);
        }
        // The screens' count: as tall as the group's buttons (32 px), 24 wide at least, its pill 24 px tall inside it.
        const count = header.querySelector('[data-testid="screens-summary"]');
        const summary = count?.getBoundingClientRect();
        const pill = count?.querySelector('[aria-hidden="true"]')?.getBoundingClientRect();
        if (!summary || !pill) faults.push('no screens count in the top bar');
        else {
          if (summary.height !== 32 || summary.width < 24)
            faults.push(`the screens' count ${summary.width.toFixed(2)} × ${summary.height.toFixed(2)}`);
          if (pill.height !== 24 || pill.width < 24 || outside(pill, summary))
            faults.push(
              `the screens' pill ${pill.width.toFixed(2)} × ${pill.height.toFixed(2)}, not whole in its button`,
            );
        }
        // The status cards.
        const column = place.getBoundingClientRect();
        for (const card of cards.querySelectorAll('[data-notice-card]')) {
          if (!drawn(card)) continue;
          const r = card.getBoundingClientRect();
          if (r.left < column.left - 0.01 || r.right > column.right + 0.01)
            faults.push(`${name(card)}: wider than the LIVE column`);
          if (card.scrollWidth > card.clientWidth + 1)
            faults.push(`${name(card)} needs ${card.scrollWidth} px of ${card.clientWidth}`);
          for (const el of card.querySelectorAll('button')) {
            if (drawn(el) && outside(el.getBoundingClientRect(), r))
              faults.push(`${name(el)}: outside its card`);
          }
          const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const words = node.textContent?.trim();
            const parent = node.parentElement;
            if (!words || !parent || !drawn(parent)) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            const box = range.getBoundingClientRect();
            const room = parent.closest('button')?.getBoundingClientRect() ?? r;
            if (
              box.left < room.left - 0.01 ||
              box.right > room.right + 0.01 ||
              box.top < r.top - 0.01 ||
              box.bottom > r.bottom + 0.01
            )
              faults.push(`visible words cut: ${words}`);
          }
        }
        // Sound on LIVE's Audio row.
        const sound = document.querySelector('[data-testid="sound-status"], [data-testid="sound-warning"]');
        const row = sound?.closest('[data-testid="sound-level-audio"]');
        if (!sound || !row) faults.push('no Sound on the Audio row');
        else {
          const r = sound.getBoundingClientRect();
          // In the Sound desk it is a key as tall as those beside it, 24 px wide still where the desk is narrow (alpha.31).
          const desk = sound.closest('.sound-desk')?.getBoundingClientRect();
          // Under 780 px of window all the desk's keys are 26 px tall (alpha.33, sound-desk.css).
          const [wide, high] = !desk ? [24, 24] : [desk.width < 330 ? 24 : 28, innerHeight < 780 ? 26 : 28];
          if (r.width !== wide || r.height !== high)
            faults.push(`Sound ${r.width.toFixed(2)} × ${r.height.toFixed(2)}`);
          if (outside(r, row.getBoundingClientRect())) faults.push('Sound: outside its row');
          const mute = row.querySelector('[data-testid="sound-mute-audio"]')?.getBoundingClientRect();
          if (desk && (!mute || r.left - mute.right < 8)) faults.push('Sound: not 8 px clear of Mute');
          // Each part's own box, one after the other within the row (alpha.31: its press area, 4 px round it, is not
          // drawn). In a narrow column the name stands over its number (alpha.31): over nothing else, and in its row.
          const parts = [...row.children].filter(drawn);
          const placed = parts.filter((part) => getComputedStyle(part).position === 'absolute');
          for (const part of placed) {
            const box = part.getBoundingClientRect();
            if (outside(box, row.getBoundingClientRect())) faults.push(`${name(part)}: outside its row`);
            for (const other of parts) {
              const its = other.getBoundingClientRect();
              if (
                other !== part &&
                box.left < its.right - 0.01 &&
                box.right > its.left + 0.01 &&
                box.top < its.bottom - 0.01 &&
                box.bottom > its.top + 0.01
              )
                faults.push(`the Audio row: ${name(part)} lies over ${name(other)}`);
            }
          }
          let from = row.getBoundingClientRect().left;
          for (const part of parts.filter((one) => !placed.includes(one))) {
            const box = part.getBoundingClientRect();
            if (box.left < from - 0.01)
              faults.push(
                `the Audio row: ${name(part)} ${(from - box.left).toFixed(2)} px over what is before it`,
              );
            from = box.right;
          }
          const over = from - row.getBoundingClientRect().right;
          if (over > 0.01) faults.push(`the Audio row needs ${over.toFixed(2)} px more`);
        }
        // The calendar, or its held room: in the top bar in both modes, once (alpha.29, PARITY-PHOTOS item 5: Pro Mode's
        // top bar date is the Calendar button, its icon and "Sabha · date", the icon alone in alpha.28.1's 24 px box
        // below 1100 px; Simple Mode's its 24 px icon as before).
        const simple = document.querySelector('[data-testid="simple-mode"]') !== null;
        const home = header;
        const held = '[data-testid="today-calendar"], [data-testid="today-calendar-room"]';
        const today = home.querySelector(held);
        if (document.querySelectorAll(held).length !== 1) faults.push('not one calendar in the window');
        if (!today) faults.push('no calendar room in the top bar');
        else {
          const r = today.getBoundingClientRect();
          const iconAlone = simple || innerWidth < 1100;
          if (r.height !== 24 || (iconAlone ? r.width !== 24 : r.width < 24))
            faults.push(`the calendar ${r.width.toFixed(2)} × ${r.height.toFixed(2)}`);
          if (outside(r, home.getBoundingClientRect())) faults.push('the calendar: outside its home');
        }
        return faults;
      }),
      where,
    )
    .toEqual([]);
}

test('a stale pointer request without pointerout cannot replace the current Sound tooltip', async () => {
  const { app, access } = await launchApp({ ...QUICK, DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1344, height: 720 });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    stopAnswering(access);
    const old = win.getByTestId('access-offline-notice');
    await expect(old).toBeVisible({ timeout: 30_000 });
    await win.mouse.move(1, 1);
    // Model Chromium's missing pointerout after a mode remount: queue the old anchor's enter,
    // but leave the real pointer elsewhere. Sound's following hover is an actual pointer action.
    await old.dispatchEvent('pointerover', { pointerType: 'mouse', clientX: 1, clientY: 1 });
    await win.getByTestId('sound-status').hover();
    const tip = win.getByRole('tooltip', { includeHidden: true });
    await expect(tip).toHaveText(/Sound: System default/);
    await letTimePass(win, 500, 'past both delayed opening requests: stale words must not replace Sound');
    await expect(tip).toHaveText(/Sound: System default/);
    await win.mouse.move(1, 1);
    await expect(tip).toHaveCount(0);
  } finally {
    await app.close();
  }
});

for (const mode of ['pro', 'simple'] as const)
  for (const size of SIZES)
    test(`MUST-1 ${mode} ${size.width}: mirroring, access countdown, both screens off, Audio muted and disconnected Sound all fit; steady controls never move`, async () => {
      const { app, access } = await launchApp({
        ...QUICK,
        DRASHTI_TEST_AUTO_SCREENS: 'pretend',
        DRASHTI_TEST_MIRRORED_ONTO: 'PLACEHOLDER PJ',
        DRASHTI_TEST_FAKE_DEVICES: '1',
      });
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, size);
        await expect(win.getByTestId('screens-said')).toHaveAttribute('data-kind', 'mirroring');
        await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          for (const which of ['audience', 'stage'] as const) {
            const result = await d.screenSwitches.turn(which, false);
            if (!result.ok) throw new Error(result.message);
          }
        });
        if (mode === 'simple')
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        stopAnswering(access);
        await expect(win.getByTestId('access-offline-notice')).toBeVisible({ timeout: 30_000 });
        await expect(win.getByTestId('sound-status')).toBeVisible();
        const snapshot = await win.evaluate(() => (globalThis as PageGlobals).drashti.screens.get());
        const showing: ScreenStatus = { screenId: 'placeholder-1', state: 'showing', displayId: 1 };
        const healthy: ScreenStatus = { screenId: 'placeholder-2', state: 'showing', displayId: 2 };
        await tell(app, IPC.screens.changed, { ...snapshot, status: [showing, healthy] });
        const before = await settledSteady(win);
        for (const missing of [false, true, false]) {
          // Selecting a missing mixer is a real operator action; returning to System default must restore the same slot.
          if (mode === 'simple')
            await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
          await win.evaluate(
            (missing) =>
              (globalThis as PageGlobals).drashti.audio.setOutput(
                missing ? { id: 'placeholder-mixer', label: 'Placeholder Mixer' } : null,
              ),
            missing,
          );
          if (mode === 'simple')
            await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
          const sound = win.getByTestId(missing ? 'sound-warning' : 'sound-status');
          await expect(sound).toBeVisible();
          const soundWords = missing
            ? 'Sound output "Placeholder Mixer" not connected'
            : 'Sound: System default';
          await expect(sound).toHaveAccessibleName(soundWords);
          expect
            .soft(await tooltipOf(win, sound))
            .toMatch(new RegExp(missing ? 'Placeholder Mixer.*not connected' : 'Sound: System default'));
          for (const [audience, stage] of [
            [false, false],
            [true, false],
            [false, true],
            [true, true],
          ] as const) {
            await tell(app, IPC.screenSwitches.changed, { audience, stage });
            await expect(win.getByTestId('switch-off-audience')).toHaveCount(audience ? 0 : 1);
            await expect(win.getByTestId('switch-off-stage')).toHaveCount(stage ? 0 : 1);
            for (const muted of [true, false]) {
              await win.evaluate(
                (muted) => (globalThis as PageGlobals).drashti.sound.setMuted('audio', muted),
                muted,
              );
              await expect(win.getByTestId('sound-muted-status')).toHaveText(muted ? 'Audio muted' : '');
              const faults: ScreenStatus[] = [
                healthy,
                { ...healthy, state: 'missing-display' },
                { ...healthy, state: 'stopped' },
                { ...healthy, restarts: 4 },
              ];
              for (const fault of faults) {
                await tell(app, IPC.screens.changed, { ...snapshot, status: [showing, fault] });
                const words = fault.restarts
                  ? '1 keeps restarting'
                  : fault.state === 'stopped'
                    ? '1 stopped'
                    : fault.state === 'missing-display'
                      ? '1 display not connected'
                      : '2 screens showing';
                await expect(win.getByTestId('screens-summary')).toContainText(words);
                if (fault.state === 'stopped') await dismissStoppedNotice(win, before);
                const where = `${mode} ${size.width}, missing ${missing}, muted ${muted}, Audience ${audience}, Stage ${stage}, ${words}`;
                expect.soft(await steady(win), where).toEqual(before);
                await fits(win, where);
              }
            }
          }
        }
      } finally {
        await app.close();
      }
    });

for (const mode of ['pro', 'simple'] as const)
  test(`MUST-2 ${mode}: missing, stopped and restarting screens hold steady, including calendar, mirroring and all warnings`, async () => {
    const { app, userData } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      const beforeCalendar = await settledSteady(win);
      const now = new Date();
      const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const file = join(userData, 'placeholder-calendar.json');
      writeFileSync(
        file,
        JSON.stringify({
          format: 'drashti-calendar',
          version: 1,
          name: 'Placeholder calendar',
          days: [
            {
              date,
              samvat: 1001,
              month: { en: 'Month' },
              paksha: { en: 'Half' },
              tithi: { en: 'Day' },
              festivals: [],
            },
          ],
        }),
      );
      await win.evaluate((file) => (globalThis as PageGlobals).drashti.library.importPaths([file]), file);
      const calendar = win.getByTestId('today-calendar');
      await expect(calendar).toBeVisible();
      const calendarWords = 'Samvat 1001, Month Half Day';
      // alpha.29 (PARITY-PHOTOS item 5; header-calendar.test.tsx): Pro Mode's top bar date is the Calendar button, named
      // as the Calendar and the date it shows, then the day's own words. The date as the window formats it (HeaderCalendar).
      const shown = await win.evaluate(naturalCalendarDate);
      await expect.soft(calendar).toHaveAccessibleName(`Calendar. Sabha · ${shown} · ${calendarWords}`);
      expect.soft(await tooltipOf(win, calendar)).toContain(calendarWords);
      expect.soft(await calendar.evaluate((el) => el.getBoundingClientRect().width)).toBe(24);
      // The calendar's place exists before its date arrives (since alpha.28.1 the very box it comes in), so it and Help
      // and the show controls stay put.
      expect.soft(await steady(win)).toEqual(beforeCalendar);
      await ring(win, calendar, `${mode}: compact calendar edge and keyboard ring`);
      // Its tooltip shows while the keyboard is on it, as every tooltip's does (alpha.28 UI pass, P1: a tooltip in place
      // of its title): the keyboard leaves it, so the screens' summary's own is read alone below.
      await calendar.blur();
      if (mode === 'simple')
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
      const snapshot = await win.evaluate(() => (globalThis as PageGlobals).drashti.screens.get());
      const showing: ScreenStatus[] = [1, 2].map((n) => ({
        screenId: `placeholder-${n}`,
        state: 'showing',
        displayId: n,
      }));
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        await tell(app, IPC.screens.changed, { ...snapshot, status: showing });
        await expect(win.getByTestId('screens-summary')).toHaveAccessibleName('2 screens showing');
        const before = await settledSteady(win);
        const faults: ScreenStatus[] = [
          { screenId: 'placeholder-2', state: 'missing-display', displayId: 2 },
          { screenId: 'placeholder-2', state: 'stopped', displayId: 2 },
          { screenId: 'placeholder-2', state: 'showing', displayId: 2, restarts: 4 },
        ];
        for (const fault of faults) {
          await tell(app, IPC.screens.changed, {
            ...snapshot,
            status: [{ screenId: 'placeholder-1', state: 'showing', displayId: 1 }, fault],
          });
          const words = fault.restarts
            ? 'keeps restarting'
            : fault.state === 'stopped'
              ? 'stopped'
              : 'display not connected';
          await expect(win.getByTestId('screens-summary')).toContainText(words);
          await expect(win.getByTestId('screens-summary')).toHaveAccessibleName(new RegExp(words));
          expect.soft(await tooltipOf(win, win.getByTestId('screens-summary'))).toMatch(new RegExp(words));
          // The separate, existing top-of-window stopped-screen notice is outside this regression (the status bar's).
          // Close it as an operator may, leaving the stopped state and every position/fit assertion intact.
          if (fault.state === 'stopped') await dismissStoppedNotice(win, before);
          const where = `${mode} ${size.width}, ${words}`;
          expect.soft(await steady(win), where).toEqual(before);
          await fits(win, where);
        }
        await tell(app, IPC.screenSwitches.changed, { audience: false, stage: false });
        await win.evaluate(() => (globalThis as PageGlobals).drashti.sound.setMuted('audio', true));
        await expect(win.getByTestId('sound-muted-status')).toHaveText('Audio muted');
        await tell(app, IPC.audio.status, {
          chosen: { id: 'placeholder-mixer', label: 'Placeholder Mixer' },
          devices: [],
          state: 'missing',
          checked: true,
        });
        await expect(win.getByTestId('sound-warning')).toBeVisible();
        expect.soft(await steady(win), `${mode} ${size.width}, calendar and all warnings`).toEqual(before);
        await fits(win, `${mode} ${size.width}, calendar and all warnings`);
        await tell(app, IPC.screens.said, {
          id: 11000 + size.width,
          kind: 'mirroring',
          displayIds: [],
          text: 'The computer screen is mirrored onto PLACEHOLDER PJ. Extend the displays to show a separate audience picture.',
        });
        await expect(win.getByTestId('screens-said')).toHaveAttribute('data-kind', 'mirroring');
        expect
          .soft(await steady(win), `${mode} ${size.width}, calendar, mirroring and all warnings`)
          .toEqual(before);
        await fits(win, `${mode} ${size.width}, calendar, mirroring and all warnings`);
        await win.getByTestId('screens-said').getByRole('button', { name: 'Dismiss' }).click();
        await expect(win.getByTestId('screens-said')).toHaveCount(0);
        await tell(app, IPC.screenSwitches.changed, { audience: true, stage: true });
        await win.evaluate(() => (globalThis as PageGlobals).drashti.sound.setMuted('audio', false));
        await tell(app, IPC.audio.status, { chosen: null, devices: [], state: 'default', checked: true });
        await expect(win.getByTestId('sound-status')).toBeVisible();
        await tell(app, IPC.screens.changed, { ...snapshot, status: showing });
        await expect(win.getByTestId('screens-summary')).toHaveAccessibleName('2 screens showing');
        expect.soft(await steady(win)).toEqual(before);
      }
    } finally {
      await app.close();
    }
  });

async function statusMode(win: Page, mode: 'pro' | 'simple') {
  await win.evaluate((mode) => (globalThis as PageGlobals).drashti.app.setMode(mode), mode);
  await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
}

/** Production calendar import: fixtures are placeholder words only, including the schema's longest valid festivals. */
async function loadStatusCalendar(win: Page, userData: string, day: CalendarDay, tag: string) {
  const file = join(userData, `placeholder-status-${tag}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      format: 'drashti-calendar',
      version: 1,
      name: 'Placeholder status calendar',
      days: [day],
    }),
  );
  // Use the real renderer import flow: it records finishedRun; the preload API alone does not.
  await openLibrary(win);
  await dropFiles(win, win.getByTestId('library-drop'), [file]);
  const result = win.getByTestId('import-result');
  await expect(result).toBeVisible();
  await closeLibrary(win);
  await result.getByRole('button', { name: 'Dismiss' }).click();
  await expect(result).toHaveCount(0);
}

const statusDay = (): CalendarDay => {
  const now = new Date();
  return {
    date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    samvat: 1001,
    month: { en: 'Month' },
    paksha: { en: 'Half' },
    tithi: { en: 'Day' },
    festivals: [],
  };
};

for (const mode of ['pro', 'simple'] as const)
  test(`MUST-1 continued ${mode}: loaded calendar, mirroring, access room, both screens off and disconnected Sound fit with every two-kind silence state`, async () => {
    const { app, userData } = await launchApp({
      DRASHTI_TEST_AUTO_SCREENS: 'pretend',
      DRASHTI_TEST_MIRRORED_ONTO: 'PLACEHOLDER PJ',
    });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      await expect(win.getByTestId('screens-said')).toHaveAttribute('data-kind', 'mirroring');
      await loadStatusCalendar(win, userData, statusDay(), 'silence');
      await expect(win.getByTestId('today-calendar')).toBeVisible();
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        for (const which of ['audience', 'stage'] as const) {
          const result = await d.screenSwitches.turn(which, false);
          if (!result.ok) throw new Error(result.message);
        }
        await d.audio.setOutput({ id: 'placeholder-mixer', label: 'Placeholder Mixer' });
      });
      await expect(win.getByTestId('sound-warning')).toBeVisible();
      if (mode === 'simple') await statusMode(win, 'simple');
      const before = await settledSteady(win);
      const cases: SoundLevels[] = [
        { audio: { level: 1, muted: true }, video: { level: 1, muted: true } },
        { audio: { level: 1, muted: true }, video: { level: 0, muted: false } },
        { audio: { level: 0, muted: false }, video: { level: 1, muted: true } },
        { audio: { level: 0, muted: false }, video: { level: 0, muted: false } },
        { audio: { level: 1, muted: false }, video: { level: 1, muted: false } },
      ];
      for (const levels of cases) {
        await win.evaluate(async (levels) => {
          const sound = (globalThis as PageGlobals).drashti.sound;
          for (const kind of ['audio', 'video'] as const) {
            await sound.setLevel(kind, levels[kind].level);
            await sound.setMuted(kind, levels[kind].muted);
          }
        }, levels);
        const words = silentWords(levels);
        await expect(win.getByTestId('sound-muted-status')).toHaveText(words);
        expect.soft(await steady(win), `${mode}: ${words}`).toEqual(before);
        await fits(win, `${mode}: ${words}`);
      }
    } finally {
      await app.close();
    }
  });

for (const mode of ['pro', 'simple'] as const)
  for (const size of [
    { width: 1535, height: 900 },
    { width: 1536, height: 900 },
    { width: 1600, height: 900 },
  ])
    test(`MUST-4 ${mode} ${size.width}: calendar loading, removal and changed date/festival words never move the space buttons beside it, Help or the steady controls; 24 px at every width, its words its name and tooltip (alpha.28.1)`, async () => {
      const { app, userData } = await launchApp({
        DRASHTI_TEST_AUTO_SCREENS: 'pretend',
        DRASHTI_TEST_MIRRORED_ONTO: 'PLACEHOLDER PJ',
      });
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, size);
        await expect(win.getByTestId('screens-said')).toHaveAttribute('data-kind', 'mirroring');
        await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          for (const which of ['audience', 'stage'] as const) {
            const result = await d.screenSwitches.turn(which, false);
            if (!result.ok) throw new Error(result.message);
          }
          await d.audio.setOutput({ id: 'placeholder-mixer', label: 'Placeholder Mixer' });
          await d.sound.setMuted('audio', true);
          await d.sound.setMuted('video', true);
        });
        await expect(win.getByTestId('sound-warning')).toBeVisible();
        await expect(win.getByTestId('sound-muted-status')).toHaveText('Audio and Video muted');
        if (mode === 'simple') await statusMode(win, 'simple');
        // The steady controls, the calendar's own box among them: its room is held (alpha.28.1), so it comes and goes,
        // and its words change, in that same 24 px box.
        const neighbours = () => steady(win);
        // What is beside it (it was after Help in the status bar from alpha.27, ui-top11, call B, until alpha.28.1): Pro
        // Mode's space buttons in the left column, and every button of the top bar (Simple Mode's home for it): none
        // moves as it comes and goes.
        const beside = () =>
          win
            .locator(
              '[data-testid="column-left"] [data-testid="library-button"], [data-testid="column-left"] [data-testid="sabha-flow-button"], [data-header] button:not([data-testid="today-calendar"])',
            )
            .evaluateAll((buttons) =>
              buttons.map((b) => {
                const r = b.getBoundingClientRect();
                return `${b.getAttribute('data-testid') ?? b.textContent}: ${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`;
              }),
            );
        const before = await settledSteady(win);
        const controls = await beside();
        expect(
          controls.length,
          `${mode} ${size.width}: the space buttons beside the calendar`,
        ).toBeGreaterThan(0);
        // alpha.29 (badcdf7ba "Place Header controls and Calendar to match parity photos"; design-zones/PARITY-PHOTOS.md
        // item 5; HeaderCalendar.tsx): Pro Mode's calendar is the top bar's Calendar button, there with or without a
        // calendar, its icon and "Sabha · <date>" from 1100 px, named as the Calendar and that date, then the day's own
        // words (as MUST-2 reads it since 0b8f74760); Simple Mode keeps its 24 px icon, its words its name, as before.
        const pro = mode === 'pro';
        const shown = await win.evaluate(naturalCalendarDate);
        const box = (el: Element) => {
          const r = el.getBoundingClientRect();
          return [r.width, r.height];
        };
        // Pro Mode's box before any calendar came: the date's words alone, so a day's words never widen it.
        const proBox = pro ? await win.getByTestId('today-calendar').evaluate(box) : null;
        for (const [index, day] of [
          statusDay(),
          {
            ...statusDay(),
            samvat: 1002,
            tithi: { en: 'Another placeholder day' },
            festivals: Array.from({ length: 12 }, (_, i) => ({
              en: `Placeholder ${i} ${'long '.repeat(21)}`.trim(),
            })),
          },
        ].entries()) {
          // Imports are a Pro action; put Simple back before measuring.
          if (mode === 'simple') await statusMode(win, 'pro');
          await loadStatusCalendar(win, userData, day, `wide-${index}`);
          if (mode === 'simple') await statusMode(win, 'simple');
          const words = `${samvatLine(day, 'en')}${festivalsLine(day, 'en') ? ` · ${festivalsLine(day, 'en')}` : ''}`;
          const calendar = win.getByTestId('today-calendar');
          await expect(calendar).toHaveAccessibleName(pro ? `Calendar. Sabha · ${shown} · ${words}` : words);
          expect.soft(await tooltipOf(win, calendar)).toContain(words);
          await expect.poll(neighbours).toEqual(before);
          expect.soft(await neighbours()).toEqual(before);
          expect.soft(await beside()).toEqual(controls);
          // 24 px at every width since alpha.28.1 (the status bar drew short words from 1536 px): its words are its name
          // and its tooltip, checked above. alpha.29's Pro Mode: 24 px tall, as wide as it was before any calendar came.
          if (proBox) expect.soft(await calendar.evaluate(box)).toEqual([proBox[0], 24]);
          else expect.soft(await calendar.evaluate((el) => el.getBoundingClientRect().width)).toBe(24);
          await fits(win, `${mode} ${size.width}: calendar ${index}`);
        }
        if (mode === 'simple') await statusMode(win, 'pro');
        await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          for (const calendar of (await d.calendar.view()).calendars) {
            const result = await d.calendar.remove(calendar.id);
            if (!result.ok) throw new Error(result.message);
          }
        });
        // alpha.29: Pro Mode's Calendar button stays, its name the date's alone (above); Simple Mode's goes, its room held.
        await expect(win.getByTestId('today-calendar')).toHaveCount(1);
        await expect(win.getByTestId('today-calendar')).toHaveAccessibleName(`Calendar. Sabha · ${shown}`);
        if (mode === 'simple') {
          await statusMode(win, 'simple');
          await expect(win.getByTestId('today-calendar')).toHaveCount(0);
        }
        await expect.poll(neighbours).toEqual(before);
        expect.soft(await neighbours()).toEqual(before);
        expect.soft(await beside()).toEqual(controls);
        await fits(win, `${mode} ${size.width}: calendar removed`);
      } finally {
        await app.close();
      }
    });

async function ring(win: Page, button: Locator, where: string) {
  await button.focus();
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  await expect(button).toBeFocused();
  const faults = await button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const out = Math.max(0, Number.parseFloat(s.outlineOffset) + Number.parseFloat(s.outlineWidth));
    const faults: string[] = [];
    if (r.height !== 24 || r.width < 24)
      faults.push(`target ${r.width.toFixed(2)} × ${r.height.toFixed(2)} (height must be 24)`);
    if (!el.matches(':focus-visible') || s.outlineStyle === 'none') faults.push('no keyboard ring');
    const check = (box: { left: number; top: number; right: number; bottom: number }, what: string) => {
      if (
        r.left - out < box.left - 0.01 ||
        r.right + out > box.right + 0.01 ||
        r.top - out < box.top - 0.01 ||
        r.bottom + out > box.bottom + 0.01
      )
        faults.push(`edge or ring cut by ${what}`);
    };
    check({ left: 0, top: 0, right: innerWidth, bottom: innerHeight }, 'window');
    for (let p = el.parentElement; p; p = p.parentElement) {
      const style = getComputedStyle(p);
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible')
        check(p.getBoundingClientRect(), p.tagName);
    }
    return faults;
  });
  expect.soft(faults, where).toEqual([]);
}

for (const mode of ['pro', 'simple'] as const)
  test(`MUST-3 ${mode}: import Cancel/Dismiss, MP4 Stop/Show/Dismiss and conversion Stop are exactly 24 px with their edge and keyboard ring whole`, async () => {
    const { app, userData } = await launchApp({ DRASHTI_TEST_STAGE_AT_START: '' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const file = join(userData, 'Placeholder status task.txt');
      writeFileSync(file, 'title: Placeholder task\n\nPlaceholder first line\nPlaceholder second line\n');
      await openLibrary(win);
      await dropFiles(win, win.getByTestId('library-drop'), [file]);
      const result = win.getByTestId('import-result');
      await expect(result).toBeVisible();
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        await ring(win, result.getByRole('button', { name: 'Dismiss' }), `import result ${size.width}`);
        await tell(app, IPC.library.importProgress, {
          runId: 'placeholder-import',
          phase: 'importing',
          done: 1,
          total: 2,
          current: 'Placeholder task.txt',
        });
        await expect(win.getByTestId('import-progress')).toBeVisible();
        await ring(
          win,
          win.getByTestId('import-progress').getByRole('button', { name: 'Cancel' }),
          `import Cancel ${size.width}`,
        );
        await tell(app, IPC.library.importProgress, {
          runId: 'placeholder-import',
          phase: 'finished',
          done: 2,
          total: 2,
          current: null,
        });
        await expect(result).toBeVisible();
        const job: SaveJob = {
          id: `placeholder-save-${size.width}`,
          mediaId: 'placeholder-media',
          name: 'Placeholder MP4',
          state: 'saving',
          progress: 0.5,
          note: null,
          message: null,
          path: null,
          added: false,
        };
        await tell(app, IPC.media.savesChanged, [job]);
        await expect(win.getByTestId('save-progress')).toBeVisible();
        await ring(win, win.getByTestId('save-stop'), `save Stop ${size.width}`);
        await tell(app, IPC.media.savesChanged, [{ ...job, state: 'done', progress: 1 }]);
        const save = win.getByTestId('save-result');
        await expect(save).toBeVisible();
        for (const button of await save.getByRole('button').all())
          await ring(win, button, `save result ${size.width}`);
        await tell(app, IPC.media.savesChanged, []);
        await tell(app, IPC.media.conversionsChanged, [
          {
            id: 'placeholder-conversion',
            mediaId: 'placeholder-media',
            name: 'Placeholder link',
            state: 'converting',
            progress: 0.5,
            note: null,
            message: null,
            maxHeight: 720,
            convertedId: null,
            convertedName: null,
            conversionId: null,
          },
        ]);
        const stop = win
          .getByTestId('link-conversion-status')
          .getByRole('button', { name: 'Stop converting Placeholder link' });
        await expect(stop).toBeVisible();
        await ring(win, stop, `conversion Stop ${size.width}`);
        await tell(app, IPC.media.conversionsChanged, []);
      }
    } finally {
      await app.close();
    }
  });

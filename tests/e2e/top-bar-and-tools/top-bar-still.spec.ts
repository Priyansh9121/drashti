import { expectLiveWords } from '../helpers/seeing/live-words';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import { networkOn, NETWORK_ENV } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, type PageGlobals, slidesOf } from '../helpers/helpers';
import { settledRead } from '../helpers/help';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { settle, topBar as foldBar, topBarFaults } from './top-bar-fold';
import { CI_WINDOW } from '../helpers/seeing/window-size';

/*
 * The top bar (alpha.24, topbar; the a25 list's items 4, 6, 32 and 39). Its LIVE says anything on the audience
 * screens, the stream or the hall's sound, and names it: a lower third (one for the stream alone too), a message, the
 * audio, the audience's timer, as well as a slide, a background or the picture-in-picture box (the owner's delegate's
 * A to item 4). The badge's room holds whether it says LIVE or Off, so nothing in the bar moves as the names come and
 * go, the longest cut short at CI's 1024 × 645. With everything cleared it says Off and "Cleared: …", never "Live:"
 * beside Off (item 32). The sound's part beside the line (♪ and its name) gives way wholly before any tool folds, its
 * name then in the line's own tooltip, so the audio going live moves no chip either (the lead's ruling of 16 Dec 2026). Turning
 * Help on or off moves none of the bar's buttons: the ? beside Stream and Phones keep their room while Help is off
 * (item 6). Audience and Stage say their names first in their tooltips (item 39). The
 * Announcements button, and its colours changing at once (item 30), were taken out after alpha.25.
 * Placeholder content only.
 */

function dispatch(win: Page, command: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) {
  return win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), command);
}

/**
 * Where everything in the top bar is (to a tenth of a pixel): its name, every button, LIVE's badge room and where
 * what is live starts; the words of what is live are left out, as they are what changes.
 */
const barBoxes = (win: Page) =>
  win.evaluate(() => {
    const header = document.querySelector('[data-header]');
    if (!header) return ['no top bar'];
    const at = (r: DOMRect) =>
      `${r.left.toFixed(1)}, ${r.top.toFixed(1)}, ${r.width.toFixed(1)} × ${r.height.toFixed(1)}`;
    const name = (el: Element) =>
      el.getAttribute('data-testid') ??
      el.getAttribute('aria-label') ??
      (el.hasAttribute('data-live-badge-room') ? 'LIVE’s badge room' : el.textContent.trim().slice(0, 30));
    // The ? buttons come and go by design. Compare every persistent control, including LIVE's held room.
    const parts = [
      ...header.querySelectorAll('h1, button:not([data-testid^="what-is-this-"]), [data-live-badge-room]'),
    ].filter((el) => el.getClientRects().length > 0);
    const text = header.querySelector('[data-testid="live-text"]');
    return [
      ...parts.map((el) => `${name(el)}: ${at(el.getBoundingClientRect())}`),
      `what is live starts at ${text ? text.getBoundingClientRect().left.toFixed(1) : 'nowhere'}`,
    ];
  });

/** The top bar's live line: its first badge (LIVE or Off) and its words. */
function topBar(win: Page) {
  const status = win.getByTestId('header-states').getByTestId('live-status');
  return { status, badge: status.locator('[data-badge]').first(), text: status.getByTestId('live-text') };
}

const LONG =
  'Placeholder: the longest message the hall may be shown, about the prasad after arti, the car park, the shoes and the children’s class';

test('anything on the audience screens, the stream or the hall’s sound is LIVE in the top bar and named; Off says Cleared, never Live; the badge’s room holds, so nothing in the bar moves, at 1024 × 645 in Pro and Simple Mode (topbar, items 4 and 32)', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize(CI_WINDOW);
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  const timer = await win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder countdown',
      kind: 'countdown',
      durationMs: 60_000,
      targetTime: null,
      allowsOverrun: false,
    });
    if (!made.ok) throw new Error(made.message);
    return made.id;
  });
  const lowerThird = (where: 'hall' | 'stream' | 'both') =>
    ({
      type: 'showLowerThird',
      lowerThird: {
        id: `placeholder-lt-${where}`,
        lines: ['Placeholder speaker', 'Placeholder role'],
        look: DEFAULT_LOWER_THIRD_LOOK,
        where,
        animation: 'fade-steady',
      },
    }) as const;
  // Each thing up alone: what the line says, then what takes it off.
  const ups = [
    {
      what: 'a lower third',
      up: lowerThird('both'),
      words: 'Lower third · Placeholder speaker',
      off: { type: 'hideLowerThird' },
    },
    {
      what: 'a lower third for the stream alone',
      up: lowerThird('stream'),
      words: 'Lower third · Placeholder speaker',
      off: { type: 'hideLowerThird' },
    },
    {
      what: 'a message',
      up: { type: 'showMessage', message: { id: 'placeholder-m', text: 'Placeholder message' } },
      words: 'Message · Placeholder message',
      off: { type: 'hideMessage', messageId: 'placeholder-m' },
    },
    {
      what: 'the audio',
      up: {
        type: 'playAudio',
        audio: { id: 'placeholder-a', title: 'Placeholder audio', mediaId: null, volume: 1, loop: true },
      },
      words: 'Audio',
      off: { type: 'clearLayer', layer: 'audio' },
    },
    {
      what: 'the audience’s timer',
      up: { type: 'showAudienceTimer', timerId: timer },
      words: 'Timer · Placeholder countdown',
      off: { type: 'hideAudienceTimer' },
    },
    {
      what: 'the longest message',
      up: { type: 'showMessage', message: { id: 'placeholder-long', text: LONG } },
      words: `Message · ${LONG}`,
      off: { type: 'hideMessage', messageId: 'placeholder-long' },
    },
  ] as const;

  const setMode = async (mode: 'pro' | 'simple') => {
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
    await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
  };
  for (const mode of ['pro', 'simple'] as const) {
    await setMode(mode);
    const bar = topBar(win);
    await expect(bar.badge, mode).toHaveText('Off');
    await expect(bar.text, mode).toHaveText('Nothing live');
    // Measured once the window has settled after the switch.
    const atRest = await settledRead(win, CI_WINDOW, () => barBoxes(win), `${mode}: the top bar settled`);
    expect(atRest.length, `${mode}: what is measured`).toBeGreaterThanOrEqual(mode === 'pro' ? 10 : 3);

    for (const { what, up, words, off } of ups) {
      expect((await dispatch(win, up as never)).ok, `${mode}: ${what} up`).toBe(true);
      await expect(bar.badge, `${mode}: ${what}`).toHaveText('Live');
      await expectLiveWords(win, words);
      expect(await barBoxes(win), `${mode}: ${what} up, nothing in the top bar moved`).toEqual(atRest);
      expect(topBarFaults(await foldBar(win)), `${mode}: ${what} up, the top bar as measured`).toEqual([]);
      if (what === 'the longest message') {
        // Cut short with an ellipsis, inside the states' panel, never over the buttons beside it.
        const cut = await bar.text.evaluate((el) => {
          const states = el.closest('[data-testid="header-states"]')?.getBoundingClientRect();
          return {
            short: el.scrollWidth > el.clientWidth,
            inside: states ? el.getBoundingClientRect().right <= states.right + 0.5 : false,
          };
        });
        expect(cut, `${mode}: the longest name`).toEqual({ short: true, inside: true });
      }
      expect((await dispatch(win, off as never)).ok, `${mode}: ${what} off`).toBe(true);
      await expect(bar.badge, `${mode}: ${what} off`).toHaveText('Off');
      await expect(bar.text, `${mode}: ${what} off`).toHaveText('Nothing live');
      expect(await barBoxes(win), `${mode}: ${what} off, nothing in the top bar moved`).toEqual(atRest);
    }
  }

  // Pro Mode: a slide up, then cleared (F2) with nothing else up: Off, and the cleared place said Cleared (item 32);
  // a message up then: LIVE, the cleared place and the message.
  await setMode('pro');
  const bar = topBar(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, KIRTAN).nth(1).click();
  await expect(bar.badge).toHaveText('Live');
  await expectLiveWords(win, `${KIRTAN} · slide 2 of 5`);
  const withSlide = await barBoxes(win);
  await win.keyboard.press('F2');
  await expect(bar.badge).toHaveText('Off');
  await expect(bar.text).toHaveText(`Cleared: ${KIRTAN} · slide 2 of 5`);
  expect(await barBoxes(win), 'the slide cleared, nothing in the top bar moved').toEqual(withSlide);
  await dispatch(win, { type: 'showMessage', message: { id: 'placeholder-m', text: 'Placeholder message' } });
  await expect(bar.badge).toHaveText('Live');
  await expectLiveWords(win, `${KIRTAN} · slide 2 of 5 (cleared) · Message · Placeholder message`);
  expect(await barBoxes(win), 'a message up under the cleared slide, nothing moved').toEqual(withSlide);
  await app.close();
});

test('the sound’s part beside the line gives way wholly before any tool folds, its name then in the line’s own tooltip, and is drawn where it fits: the audio going live or off moves no chip, at 1024 × 645 and 1410 × 900 in Pro Mode (the lead’s ruling of 16 Dec 2026)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const bar = topBar(win);
  for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
    const where = `${String(size.width)} × ${String(size.height)}`;
    await win.setViewportSize(size);
    await expect(bar.text, where).toHaveText('Nothing live');
    const atRest = await settledRead(win, size, () => barBoxes(win), `${where}: the top bar settled`);
    // The line is one part whatever the sound does, never drawn anew (sc-trproof's review of b332d42842: aria-live
    // read it all again, and a resting pointer lost its tip): this same node is the line after the audio comes and goes.
    await bar.text.evaluate((el) => {
      el.setAttribute('data-test-same-line', '');
    });
    const sameLine = win.locator('[data-test-same-line]');
    expect(
      (
        await dispatch(win, {
          type: 'playAudio',
          audio: { id: 'placeholder-a', title: 'Placeholder audio', mediaId: null, volume: 1, loop: true },
        })
      ).ok,
      `${where}: the audio up`,
    ).toBe(true);
    await expectLiveWords(win, 'Audio');
    await expect(sameLine, `${where}: the audio up, the line not drawn anew`).toHaveText('Audio');
    await settle(win);
    const up = await foldBar(win);
    expect(topBarFaults(up), `${where}: the audio up, the top bar as measured`).toEqual([]);
    expect(await barBoxes(win), `${where}: the audio up, nothing in the top bar moved`).toEqual(atRest);
    // Its name read with the line whether drawn or given way, and, given way, in the line's own tooltip.
    expect(up.soundName, where).toBe('Placeholder audio');
    await expect(win.getByTestId('audio-status'), where).toHaveText('Placeholder audio');
    if (up.soundHidden) {
      await bar.text.hover();
      await expect(win.locator('[role="tooltip"]'), `${where}: the line's tooltip`).toHaveText(
        'Audio · Placeholder audio',
      );
      await win.mouse.move(1, 1);
      await expect(win.locator('[role="tooltip"]'), `${where}: its tooltip gone`).toHaveCount(0);
    }
    expect((await dispatch(win, { type: 'clearLayer', layer: 'audio' })).ok, `${where}: the audio off`).toBe(
      true,
    );
    await expect(bar.text, where).toHaveText('Nothing live');
    await expect(sameLine, `${where}: the audio off, the line not drawn anew`).toHaveText('Nothing live');
    await bar.text.evaluate((el) => {
      el.removeAttribute('data-test-same-line');
    });
    await settle(win);
    expect(await barBoxes(win), `${where}: the audio off, nothing in the top bar moved`).toEqual(atRest);
    expect(topBarFaults(await foldBar(win)), `${where}: the audio off, the top bar as measured`).toEqual([]);
  }
  await app.close();
});

test('turning Help on or off moves nothing in the top bar: Stream, Phones and every other button keep their places, with Phones off and on, at 1024 × 645 and 1410 × 900 (topbar, item 6)', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const header = win.getByTestId('app-header');
  const help = win.getByTestId('help-toggle');
  for (const phones of ['off', 'on'] as const) {
    if (phones === 'on') {
      await networkOn(win);
      await expect(header.getByTestId('network-badge')).toBeVisible();
    }
    for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
      const where = `Phones ${phones}, ${String(size.width)} × ${String(size.height)}`;
      await win.setViewportSize(size);
      await expect(help, where).toHaveAttribute('aria-pressed', 'false');
      // No ? in the top bar, nor a ?'s room, since alpha.27 (ui-top11, the lead's call A): Stream's and Phones' are in
      // their panels' headers.
      await expect(header.locator('[data-what-is-this], [data-what-is-this-room]'), where).toHaveCount(0);
      const atRest = await settledRead(
        win,
        size,
        () => barBoxes(win),
        `${where}: the top bar settled after the resize`,
      );
      // Help on: still no ? in the bar, and nothing in it moves.
      await help.dispatchEvent('click');
      await expect(help, where).toHaveAttribute('aria-pressed', 'true');
      await expect(win.getByTestId('what-is-this-live'), where).toHaveCount(1);
      await expect(header.locator('[data-what-is-this], [data-what-is-this-room]'), where).toHaveCount(0);
      expect(await barBoxes(win), `${where}: Help on, nothing in the top bar moved`).toEqual(atRest);
      // And off again.
      await help.dispatchEvent('click');
      await expect(help, where).toHaveAttribute('aria-pressed', 'false');
      await expect(header.locator('[data-what-is-this], [data-what-is-this-room]'), where).toHaveCount(0);
      expect(await barBoxes(win), `${where}: Help off again, nothing in the top bar moved`).toEqual(atRest);
    }
  }
  await app.close();
});

test('Audience and Stage say their names first, then what a press does, in their card and in the keyboard’s tooltip (topbar, item 39)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // Audience and Stage: their names first, then what pressing does.
  for (const [which, name] of [
    ['audience', 'Audience'],
    ['stage', 'Stage'],
  ] as const) {
    const button = win.getByTestId(`switch-${which}`);
    // A new library starts with Stage off. Set and check each state explicitly, for both switches.
    for (const on of [true, false]) {
      const result = await win.evaluate(
        ({ which, on }) => (globalThis as PageGlobals).drashti.screenSwitches.turn(which, on),
        { which, on },
      );
      expect(result.ok, `${name}: set ${on ? 'on' : 'off'}`).toBe(true);
      await expect(button).toHaveAttribute('aria-checked', String(on));
      await button.hover();
      const tip = win.getByRole('tooltip');
      await expect(tip).toBeVisible();
      await expect(tip).toContainText(new RegExp(`^${name}${on ? 'On' : 'Off'}`, 'u'));
      await expect(tip).toContainText(
        on ? /Press to turn the (?:hall’s|stage) screens off/u : 'Press to turn them on',
      );
      // Away to the bar's name, which has no tooltip.
      await win.locator('[data-header] h1').hover();
      await expect(tip).toHaveCount(0);
      // By keyboard, the words it always had.
      await button.focus();
      await win.keyboard.press('Tab');
      await win.keyboard.press('Shift+Tab');
      await expect(button).toBeFocused();
      await expect(tip).toContainText(new RegExp(`^${name}: turn ${on ? 'off' : 'on'} `, 'u'));
      await win.keyboard.press('Escape');
      await expect(tip).toHaveCount(0);
    }
  }
  await app.close();
});

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import type { AccessStandIn } from '../../access-standin';
import { answersLate } from '../every-colour/cards';
import { approvedToken, PLACEHOLDER_PERSON } from '../helpers/access';
import {
  chooseMenuItem,
  importAndGetIds,
  launchApp,
  lockPage,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  setUpScreen,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { openEditor, openToolPanel } from '../helpers/seeing/tool-window';

/*
 * The small controls (alpha.31; the owner's recordings of 25 Dec 2026, "add all this"): a time of day typed straight in,
 * turned by a quarter of an hour, by its arrow keys and by hand; what goes for good, held for; files over the Library,
 * which says what they are and what letting go does; a slider that says its value while it is held. Placeholder names only.
 */
const LIVELY = {
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_TEST_MOTION_AT_START: 'lively',
  // GitHub's Windows has no graphics chip, and without one a held key shows no filling.
  DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
};

/**
 * Where a part stands, once it does: in one place for ten frames and 0.3 s, and nothing it is in moving. `settled` looks
 * once at what moves, and what a press opens may still begin to grow after its words can be read.
 */
const standing = async (part: Locator) => {
  await part.evaluate(async (part) => {
    let was = '';
    let since = 0;
    let now = 0;
    for (let still = 0; still < 10 || now - since < 300; still++) {
      now = await new Promise<number>((next) => requestAnimationFrame(next));
      const { x, y, width, height } = part.getBoundingClientRect();
      const is = [x, y, width, height].join();
      const moves = document
        .getAnimations()
        .some(
          (a) =>
            a.playState === 'running' &&
            a.effect?.getComputedTiming().iterations !== Infinity &&
            (a.effect as KeyframeEffect | null)?.target?.contains(part),
        );
      if (is === was && !moves) continue;
      was = is;
      since = now;
      still = 0;
    }
  });
  const box = await part.boundingBox();
  if (!box) throw new Error('what was measured is gone');
  return box;
};
const middle = async (part: Locator) => {
  const box = await standing(part);
  return { ...box, midX: box.x + box.width / 2, midY: box.y + box.height / 2 };
};

/** What is drawn of a held key in every frame from now on until it is gone: how full it is, and whether its bin is open. */
type Seen = { filled: number; open: boolean }[];
const watchKey = (key: Locator) =>
  key.evaluate((key) => {
    const seen: Seen = [];
    (globalThis as typeof globalThis & { keySeen?: Seen }).keySeen = seen;
    const face = key.querySelector('[data-hold-fill] > span');
    const look = () => {
      if (!key.isConnected || !face) return;
      const left = parseFloat(getComputedStyle(face).translate) || 0;
      const lids = [...key.querySelectorAll('svg > path:nth-child(n + 4)')];
      seen.push({
        filled: 100 + left,
        open:
          key.querySelector('svg[data-moves]') !== null ||
          lids.some((lid) => (parseFloat(getComputedStyle(lid).rotate) || 0) !== 0),
      });
      requestAnimationFrame(look);
    };
    look();
  });
const keySeen = (page: Page) =>
  page.evaluate(() => (globalThis as typeof globalThis & { keySeen?: Seen }).keySeen ?? []);

test('a time of day: typed as it is said, a quarter of an hour on, by the arrow keys and by hand', async () => {
  const { app } = await launchApp(LIVELY);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await openSection(win, 'timers');
    // Whether this computer says 1 PM or 13 is known before the first picture: as wide in every frame as in that one.
    const widths = win.evaluate(
      () =>
        new Promise<number[]>((done) => {
          const seen: number[] = [];
          const look = () => {
            const field = document.querySelector<HTMLElement>('[data-testid="sabha-time"]');
            if (field) seen.push(field.offsetWidth);
            if (seen.length < 30) requestAnimationFrame(look);
            else done([...new Set(seen)]);
          };
          look();
        }),
    );
    await win.getByTestId('timers').getByRole('button', { name: 'Countdown to the start…' }).click();
    const time = win.getByTestId('sabha-time');
    expect(await widths, 'its widths in its first thirty frames').toHaveLength(1);
    const hours = time.getByRole('spinbutton', { name: 'Hours', exact: true });
    const minutes = time.getByRole('spinbutton', { name: 'Minutes', exact: true });
    const stands = (h: number, m: number) =>
      expect
        .poll(async () => [
          await hours.getAttribute('aria-valuenow'),
          await minutes.getAttribute('aria-valuenow'),
        ])
        .toEqual([String(h), String(m)]);

    // Said as "half past seven in the evening", with the keyboard on the hours and nothing chosen first.
    await hours.focus();
    await win.keyboard.type('730p');
    await stands(19, 30);
    // The small clock goes with it: 19:30 is 225 degrees round for the hour hand, 180 for the minutes'.
    await expect(time.locator('[data-hand="hour"]')).toHaveCSS('rotate', '225deg');
    await expect(time.locator('[data-hand="minute"]')).toHaveCSS('rotate', '180deg');
    await hours.focus();
    await win.keyboard.type('645a');
    await stands(6, 45);
    // A quarter on takes the hour with it.
    await time.getByRole('button', { name: /quarter of an hour later/iu }).click();
    await stands(7, 0);
    await minutes.focus();
    await win.keyboard.press('ArrowUp');
    await stands(7, 1);
    // By hand: a row up is the next one.
    const drum = await middle(time.locator('[data-time-drum="hour"]'));
    await win.mouse.move(drum.midX, drum.midY);
    await win.mouse.down();
    await win.mouse.move(drum.midX, drum.midY - 36, { steps: 6 });
    await win.mouse.up();
    await stands(9, 1);
  } finally {
    await app.close();
  }
});

test('what goes for good is held for: let go early it stays, held it goes; by key, twice', async () => {
  const { app } = await launchApp(LIVELY);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Placeholder Hall', 0);
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const rows = win.getByTestId('screen-row');
    const remove = rows.first().getByRole('button', { name: /^Remove/u });
    const ask = win.getByTestId('screen-remove-confirm');
    const key = ask.locator('[data-hold]');

    // At rest nothing of the filling is there; its own key clips it as it comes.
    await remove.click();
    await expect(key).toHaveAccessibleName('Hold to remove');
    await expect(key.locator('[data-hold-fill]')).toBeHidden();
    // Its size once the dialog stands: until then it grows out of the button pressed.
    const was = await standing(key);
    // Once the window answers the hand (not for 0.8 s after the show changed), its bin keeps shut all the same.
    await watchKey(key);
    await expect(async () => {
      await ask.getByRole('heading').hover();
      await key.hover();
      await expect(key).toHaveAttribute('data-hand31', 'yes', { timeout: 200 });
    }).toPass();
    // Let go early: it asks for longer, keeps its size, and the screen stays.
    await key.click({ delay: 200 });
    await expect(key).toHaveAccessibleName('Keep holding');
    const seen = await keySeen(win);
    expect(seen.filter(({ filled }) => filled > 5).length).toBeGreaterThan(3);
    expect(seen.filter(({ open }) => open)).toEqual([]);
    expect(await key.boundingBox()).toEqual(was);
    await expect(rows).toHaveCount(1);
    await expect(key).toHaveAccessibleName('Hold to remove');

    // One press of a key asks for the second; Tab away and back, and it is asked for afresh.
    await key.focus();
    await win.keyboard.press('Enter');
    await expect(key).toHaveAccessibleName('Press again');
    await expect(ask.getByRole('status')).toHaveText('Press it again to remove.');
    await win.keyboard.press('Shift+Tab');
    await expect(key).toHaveAccessibleName('Hold to remove');
    await key.focus();
    await win.keyboard.press('Space');
    await expect(rows).toHaveCount(1);
    await win.keyboard.press('Space');
    await expect(ask).toHaveCount(0);
    await expect(rows).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('held by the mouse until it is full, it is done', async () => {
  const { app } = await launchApp(LIVELY);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Placeholder Hall', 0);
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const rows = win.getByTestId('screen-row');
    await rows
      .first()
      .getByRole('button', { name: /^Remove/u })
      .click();
    const key = win.getByTestId('screen-remove-confirm').locator('[data-hold]');
    const at = await middle(key);
    await watchKey(key);
    await win.mouse.move(at.midX, at.midY);
    await win.mouse.down();
    // It fills, also just after the show has changed (the screen above), inside the key alone, and is gone when it is full,
    // the button still down.
    await expect(key).toHaveAttribute('data-hold', 'held');
    const fill = await key.locator('[data-hold-fill]').boundingBox();
    expect(fill && fill.x >= at.x && fill.x + fill.width <= at.x + at.width).toBe(true);
    await expect(rows).toHaveCount(0);
    await win.mouse.up();
    // Its bin stays shut, pointed at and pressed as well, until the key is more than half full; then it opens.
    const seen = await keySeen(win);
    expect(seen.filter(({ filled }) => filled > 5 && filled < 50).length).toBeGreaterThan(3);
    expect(seen.filter(({ filled, open }) => filled < 50 && open)).toEqual([]);
    expect(seen.some(({ open }) => open)).toBe(true);
  } finally {
    await app.close();
  }
});

test('files over the Library: their kinds, the side they come from, and what letting go does; nothing left as they go', async () => {
  const { app } = await launchApp(LIVELY);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const sheet = await openLibrary(win);
    const at = await standing(sheet);
    const files = await win.evaluateHandle(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['x'], 'placeholder.pdf', { type: 'application/pdf' }));
      dt.items.add(new File(['x'], 'placeholder.jpg', { type: 'image/jpeg' }));
      dt.items.add(new File(['x'], 'placeholder.mp4', { type: 'video/mp4' }));
      return dt;
    });
    const over = { dataTransfer: files, clientX: at.x + 4, clientY: at.y + at.height / 2 };
    await sheet.dispatchEvent('dragenter', over);
    await sheet.dispatchEvent('dragover', over);
    const cover = win.getByTestId('drop-overlay');
    await expect(cover).toBeVisible();
    await expect(cover).toContainText('Let go to add all 3 to the library');
    await expect(cover.locator('[data-drop-light]')).toHaveAttribute('data-drop-light', 'left');
    const kinds = () =>
      cover
        .locator('[data-sheet]')
        .evaluateAll((sheets) => sheets.map((s) => s.getAttribute('data-sheet')).sort());
    expect(await kinds()).toEqual(['PDF', 'Picture', 'Video']);
    // Nothing under it has moved.
    expect(await sheet.boundingBox()).toEqual(at);
    await sheet.dispatchEvent('dragleave', { dataTransfer: files });
    await expect(cover).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('a slider held says its value over its knob, and a place with a name draws the hand', async () => {
  const { app } = await launchApp(LIVELY);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openToolPanel(win, 'messages');
    const made = await openEditor(app, panel.getByRole('button', { name: 'New message' }), 'messages');
    const slider = made.getByLabel('See-through');
    await slider.scrollIntoViewIfNeeded();
    const rail = await standing(slider);
    // The knob's middle goes from 7 px in to 7 px before the end (ui/panels/level.css).
    const x = (percent: number) => rail.x + 7 + ((rail.width - 14) * percent) / 100;
    const y = rail.y + rail.height / 2;
    await made.mouse.move(x(30), y);
    await made.mouse.down();
    await made.mouse.move(x(50.9), y, { steps: 4 });
    const says = made.locator('[data-slider-says] b');
    await expect(says).toHaveAttribute('data-value', '50%');
    await expect(says).toHaveAttribute('data-stop', 'Half');
    await expect(slider).toHaveValue('50');
    await made.mouse.up();
    await expect(says).toHaveCount(0);
    // The arrow keys go to every value.
    await slider.press('ArrowRight');
    await expect(slider).toHaveValue('51');
  } finally {
    await app.close();
  }
});

/** How a key that waits for its answer is drawn, and how it would be if it were `disabled`; it is left as it was. */
const bothLooks = (key: Locator) =>
  key.evaluate((key: HTMLButtonElement) => {
    const look = () => {
      const { opacity, color, cursor, filter, boxShadow, borderColor, backgroundColor, backgroundImage } =
        getComputedStyle(key);
      return { opacity, color, cursor, filter, boxShadow, borderColor, backgroundColor, backgroundImage };
    };
    // Its colours take 160 ms, by a rule with !important in the operator window.
    key.style.setProperty('transition', 'none', 'important');
    const busy = look();
    const said = ['data-busy', 'aria-busy', 'aria-disabled'].map(
      (name) => [name, key.getAttribute(name) ?? ''] as const,
    );
    for (const [name] of said) key.removeAttribute(name);
    const rests = look();
    key.disabled = true;
    const disabled = look();
    key.disabled = false;
    for (const [name, value] of said) key.setAttribute(name, value);
    key.style.transition = '';
    return { busy, disabled, rests };
  });

/** An answer held back, and let go of: how often it was asked for meanwhile. */
interface Late {
  hold: () => Promise<unknown>;
  letGo: () => Promise<number>;
}
const late = (app: ElectronApplication, channel: string): Late => ({
  hold: () => answersLate(app, channel, 60_000),
  letGo: () => answersLate(app, channel, 0),
});
/** The access list's own: the access page is told by the main process that it asks, once it does. */
const listLate = (list: AccessStandIn, op: string): Late => {
  const heard = () => list.calls.filter((call) => call === op).length;
  const before = heard();
  let go: (() => void) | undefined;
  return {
    hold: () => {
      list.wait = new Promise((done) => {
        go = done;
      });
      return Promise.resolve();
    },
    letGo: async () => {
      await expect.poll(heard, 'the list has heard').toBeGreaterThan(before);
      list.wait = null;
      go?.();
      return heard() - before;
    },
  };
};
/** Pressed by the keyboard, and pressed again while the answer is held back, however slow the computer is. */
const pressedTwice = async (key: Locator, answer: Late) => {
  const page = key.page();
  await answer.hold();
  // Come to with Tab, as the keyboard does: on a key a click came to, Space is the show's Next (focus-origin.ts).
  await key.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(key).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(key).toBeDisabled();
  // A `disabled` key loses it at the next frame: this is asked after two.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(
    await key.evaluate((key) => key === document.activeElement),
    'the keyboard is on it while its answer is on the way',
  ).toBe(true);
  const { busy, disabled, rests } = await bothLooks(key);
  expect(busy, 'as a disabled key').toEqual(disabled);
  expect(busy, 'and not as one that rests').not.toEqual(rests);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(key, 'after two more presses').toBeFocused();
  await expect(key).toHaveAttribute('aria-busy', 'true');
  expect(await answer.letGo(), 'sent once').toBe(1);
};
/** The keyboard is somewhere in the window: on a key, a field, or the part around the one that went. */
const keyboardKept = (page: Page, after: string) =>
  expect(page.locator(':focus'), `the keyboard after ${after}`).toHaveCount(1);

test('a key whose own answer is on the way keeps the keyboard, looks switched off, and sends once', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_NETWORK_LOCAL: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await openSection(win, 'osc');
    await win.getByTestId('open-osc').click();
    const osc = win.getByTestId('osc-dialog');
    const save = osc.getByTestId('osc-save');
    await pressedTwice(save, late(app, 'osc:configure'));
    await expect(save).toBeEnabled();
    await expect(save, 'and once it came').toBeFocused();
    await osc.getByRole('button', { name: 'Close OSC', exact: true }).click();

    // A glass one, whose keys have rules of their own.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s82'));
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's82');
    await win.getByTestId('open-network').click();
    const wifi = win.getByTestId('wifi-join-card');
    await wifi.getByRole('button', { name: 'Set up Wi-Fi QR', exact: true }).click();
    await wifi.getByLabel('Network name', { exact: true }).fill('Placeholder network');
    await wifi.getByLabel('Wi-Fi security', { exact: true }).selectOption('nopass');
    const remember = wifi.getByRole('button', { name: 'Remember on this computer', exact: true });
    await pressedTwice(remember, late(app, 'wifi:save'));
    await expect(wifi.getByRole('button', { name: 'Edit Wi-Fi details', exact: true })).toBeFocused();
    // This one goes with its answer: there is nothing to forget any more.
    const forget = wifi.getByRole('button', { name: 'Forget Wi-Fi details', exact: true });
    await pressedTwice(forget, late(app, 'wifi:forget'));
    await expect(forget).toHaveCount(0);
    await expect(wifi.getByRole('button', { name: 'Set up Wi-Fi QR', exact: true })).toBeFocused();
  } finally {
    await app.close();
  }
});

test('the access page, chat, the studio, Report a Problem and Combine videos: Enter twice sends once, and the keyboard is never nowhere', async () => {
  test.setTimeout(150_000);
  const { app, access } = await launchApp({}, undefined, { as: 'locked' });
  try {
    const lock = await lockPage(app);
    await lock.getByTestId('access-gmail').fill(PLACEHOLDER_PERSON);
    await pressedTwice(lock.getByTestId('access-request'), listLate(access, 'request'));
    await expect(lock.getByTestId('access-lock')).toHaveAttribute('data-step', 'waiting');
    await keyboardKept(lock, 'Request Access');
    await lock.getByTestId('access-have-token').click();
    await lock.getByTestId('access-token').fill(approvedToken(access, PLACEHOLDER_PERSON));
    // Somebody new is given Simple, which has no chat of its own.
    access.setMode(PLACEHOLDER_PERSON, 'pro');
    await pressedTwice(lock.getByTestId('access-redeem'), listLate(access, 'redeem'));

    const win = await operatorPage(app);
    await operatorReady(win);
    await openSection(win, 'chat');
    const chat = win.getByTestId('section-chat');
    await chat.getByTestId('chat-text-box').fill('Placeholder words');
    await pressedTwice(chat.getByTestId('chat-send'), late(app, 'chat:send'));
    await expect(chat.getByTestId('chat-message')).toHaveCount(1);
    await expect(chat.getByTestId('chat-text-box')).toHaveValue('');
    await keyboardKept(win, 'Send');
    // With the keyboard nowhere, Space was the show's Next: it put a slide on the screens.
    const live = win.getByTestId('live-status');
    await expect(live, 'the show has not moved').not.toHaveAttribute('data-on-air');

    await openSection(win, 'lower-thirds');
    await win.getByTestId('lower-third-studio').click();
    const studio = await windowShowing(
      app,
      (page) => page.url().includes('lower-thirds.html'),
      'the Lower Thirds studio',
    );
    await studio.getByTestId('lower-third-line').first().fill('Placeholder name');
    await pressedTwice(studio.getByTestId('lower-third-save'), late(app, 'lowerthirds:save'));
    await keyboardKept(studio, 'Save');

    await chooseMenuItem(app, 'report-problem');
    const report = win.getByRole('dialog', { name: 'Report a Problem' });
    await report.getByLabel('Find a feature').fill('markers');
    await report.getByRole('checkbox', { name: 'Markers', exact: true }).click();
    await report.getByLabel('What went wrong with Markers?').fill('Placeholder: a marker is lost.');
    await pressedTwice(report.getByRole('button', { name: 'Review…' }), late(app, 'report:prepare'));
    await expect(report.getByTestId('report-review-subject')).toBeVisible();
    await keyboardKept(win, 'Review…');
    // Sent, the same key says Done: pressed for that, it closed the window before it said whether it went.
    const send = report.getByRole('button', { name: /^(Send|Done)$/u });
    await pressedTwice(send, late(app, 'report:send'));
    await expect(report.getByText(/^Sent: the admin has it\./u)).toBeVisible();
    await expect(send).toHaveText('Done');
    await expect(send).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(report).toHaveCount(0);

    const dir = mkdtempSync(join(tmpdir(), 'drashti-controls-'));
    // Two lengths: two files that are the same to the byte are one in the library.
    const videos = ['Placeholder one.mp4', 'Placeholder two.mp4'].map((name) => join(dir, name));
    for (const [i, video] of videos.entries())
      await makeTestVideo(win, video, { seconds: 1 + i, h264: true });
    await importAndGetIds(win, videos);
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.playlists.create('Placeholder playlist', null, false),
    );
    await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    const media = (name: string) =>
      win.getByTestId('media-item').filter({ has: win.getByText(name, { exact: true }) });
    await media('Placeholder one.mp4').click();
    const two = media('Placeholder two.mp4');
    await two.click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
    await two.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Combine videos…', exact: true }).click();
    const combine = win.getByTestId('combine-videos');
    await combine
      .getByLabel('Save combined video in playlist')
      .selectOption({ label: 'Placeholder playlist' });
    await pressedTwice(
      combine.getByRole('button', { name: 'Combine', exact: true }),
      late(app, 'media:combine-videos'),
    );
    await expect(combine.getByTestId('combine-videos-job')).toHaveCount(1);
    await keyboardKept(win, 'Combine');
    await expect(live, 'the show has not moved').not.toHaveAttribute('data-on-air');
  } finally {
    await app.close();
  }
});

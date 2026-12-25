import { expect, type Page, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * The dialogs the main window starts without (25 December 2026, operator/LazyDialogs.tsx; tests/rules/code/light-page-imports.test.ts
 * keeps them out of its start): their code is read at the window's first idle moment, with no press asked for, so the first
 * press finds them: each stands in the very next drawing after it. No clock, no wait.
 */

const FIRST = [
  'KeysSheet',
  'MarkersDialog',
  'TimerLookDialog',
  'TimeInput',
  'PictureEditor',
  'PipDialog',
  'BackupsDialog',
];

/** Which of them this window has asked for: each stands in its head as it is read. */
const read = (win: Page) =>
  win.evaluate(
    (names) =>
      names.filter((name) => document.querySelector(`link[rel='modulepreload'][href*='/${name}-']`) !== null),
    FIRST,
  );

/** Whether `opened` stands in the next drawing after the press on `key`. */
const thereAtOnce = (win: Page, key: string, opened: string) =>
  win.evaluate(
    async ([key, opened]) => {
      document.querySelector<HTMLElement>(key)?.click();
      await new Promise(requestAnimationFrame);
      return document.querySelector(opened) !== null;
    },
    [key, opened] as const,
  );

test('the dialogs the main window starts without are read by themselves, and stand there at the first press', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder activity',
      kind: 'countdown',
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    }),
  );
  await expect.poll(() => read(win), { message: 'read with nothing pressed' }).toEqual(FIRST);

  const keys = await win.evaluate(async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }));
    await new Promise(requestAnimationFrame);
    return document.querySelector('[data-testid="keys-sheet"]') !== null;
  });
  expect(keys, 'the keys’ sheet').toBe(true);
  await win.keyboard.press('Escape');
  await expect(win.getByTestId('keys-sheet')).toHaveCount(0);

  await openSection(win, 'timers');
  const timers = win.getByTestId('timers');
  const mark = (name: string, id: string) =>
    timers
      .getByRole('button', { name })
      .first()
      .evaluate((key, id) => key.setAttribute('data-first-press', id), id);
  await mark('Countdown to the start', 'time');
  expect(
    await thereAtOnce(win, '[data-first-press="time"]', '[data-testid="sabha-time"]'),
    'the countdown’s field for a time',
  ).toBe(true);
  await mark('How it looks for the audience', 'look');
  expect(
    await thereAtOnce(win, '[data-first-press="look"]', '[data-testid="timer-look"]'),
    'a timer’s look for the audience',
  ).toBe(true);
  await app.close();
});

// Until 25 Dec 2026 both kept what they had read the first time: opened again they showed what had been before, and closing
// the markers asked whether to lose a start nobody had touched.
test('what was just saved is there when the same file is opened again: a video’s start, and a picture’s look', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-late-dialogs-'));
  const video = await makeTestVideo(win, join(dir, 'Placeholder clip.webm'), {
    seconds: 4,
    hue: 200,
    tone: 330,
  });
  const picture = join(dir, 'Placeholder picture.png');
  const png = await win.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    canvas.getContext('2d')?.fillRect(0, 0, 320, 360);
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  });
  writeFileSync(picture, Buffer.from(png, 'base64'));
  await importAndGetIds(win, [video, picture]);
  await openLibrary(win);
  await win.getByRole('tab', { name: 'Media' }).click();

  const markers = win.getByTestId('markers-dialog');
  await win.getByTestId('media-markers').first().click();
  await markers.getByRole('textbox').first().fill('0:01');
  await markers.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(markers).toHaveCount(0);
  await win.getByTestId('media-markers').first().click();
  await expect(markers.getByRole('textbox').first()).toHaveValue(/^0:01(?:\.0)?$/u);
  // Nothing was changed: it closes without a question.
  await win.keyboard.press('Escape');
  await expect(markers).toHaveCount(0);

  const editor = win.getByTestId('picture-editor');
  const row = win
    .getByTestId('media-row')
    .filter({ hasText: 'Placeholder picture' })
    .getByTestId('media-picture');
  const zoom = editor.getByRole('slider').first();
  await row.click();
  await expect(zoom).toBeVisible();
  const was = await zoom.inputValue();
  await zoom.focus();
  await win.keyboard.press('ArrowRight');
  await win.keyboard.press('ArrowRight');
  const set = await zoom.inputValue();
  expect(set, 'moved').not.toBe(was);
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await row.click();
  await expect(zoom).toHaveValue(set);
  await app.close();
});

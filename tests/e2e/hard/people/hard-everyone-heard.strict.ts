import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heard, listen } from './everyone';
import { dispatch, showPicture, wallpaperAndPicture } from '../../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../../helpers/helpers';
import { goLive, makeSlides } from '../../helpers/shows/placeholder-slides';

/*
 * alpha.31: what a volunteer who hears Drashti, and does not see it, is told as the show goes on. Everything that
 * changes what the hall sees or hears is said, once ("one, not five"), in words that say what it was.
 *   A31_OUT=<folder>   everything heard, kept there
 */

test('what goes on the screens and off them is said, once', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  await outputReady(await outputPage(app));
  const picture = await wallpaperAndPicture(win, mkdtempSync(join(tmpdir(), 'drashti-a31-heard-')));
  const slides = await makeSlides(
    win,
    'Placeholder songs',
    Array.from({ length: 12 }, (_, i) => ({ words: `Placeholder ${String(i + 1)}` })),
    { kind: 'cut', durationMs: 0 },
  );
  const timer = await win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder countdown',
      kind: 'countdown',
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    } as never);
    if (!made.ok) throw new Error(made.message);
    return made.id;
  });
  const message = { id: 'a31-message', text: 'Placeholder car lights are on' };
  const third = {
    id: 'a31-third',
    lines: ['Placeholder speaker', '', ''],
    look: {
      text: '#ffffff',
      band: '#101828',
      bandOpacity: 1,
      font: 'Noto Sans',
      weight: 700,
      size: 5,
      align: 'left',
      bottom: 8,
    },
    where: 'both',
    animation: 'fade-steady',
  };
  const go = (command: Record<string, unknown>) => () => dispatch(win, command);
  /** What is done, how, what must be among the words, and the most that may be said. */
  const acts: [string, () => Promise<unknown>, RegExp, number?][] = [
    ['a picture goes up with nothing else up', () => showPicture(win, picture), /picture/iu],
    ['a slide goes up', () => goLive(win, slides, 0), /placeholder songs.*slide 1/iu],
    ['Next', go({ type: 'next' }), /slide 2/iu],
    ['Back', go({ type: 'back' }), /slide 1/iu],
    ['Black-out on', go({ type: 'setBlackout', on: true }), /black/iu],
    ['Black-out off', go({ type: 'setBlackout', on: false }), /black|live|slide 1/iu],
    ['the Wallpaper on', go({ type: 'setWallpaper', on: true }), /wallpaper/iu],
    ['the Wallpaper off', go({ type: 'setWallpaper', on: false }), /wallpaper|live|slide 1/iu],
    ['a message goes up over a slide', go({ type: 'showMessage', message }), /message/iu],
    ['the message comes off', go({ type: 'hideMessage', messageId: message.id }), /message/iu],
    [
      'a lower third goes up over a slide',
      go({ type: 'showLowerThird', lowerThird: third }),
      /lower third/iu,
    ],
    ['the lower third comes off', go({ type: 'hideLowerThird' }), /lower third/iu],
    ['a timer starts', go({ type: 'startTimer', timerId: timer }), /timer/iu],
    ['the timer goes up for the audience', go({ type: 'showAudienceTimer', timerId: timer }), /timer/iu],
    ['the timer comes off', go({ type: 'hideAudienceTimer' }), /timer/iu],
    ['a stage message goes up', go({ type: 'setStageMessage', text: 'Placeholder wait' }), /stage/iu],
    ['the stage message comes off', go({ type: 'clearStageMessage' }), /stage/iu],
    ['Clear all', go({ type: 'clearAll' }), /clear|off|nothing/iu],
    ['Put it back', go({ type: 'putBack' }), /slide 1/iu],
    [
      'ten quick Nexts',
      async () => {
        for (let i = 0; i < 10; i++) await dispatch(win, { type: 'next' });
      },
      /slide 11/iu,
      3,
    ],
    ['the slide comes off', go({ type: 'clearLayer', layer: 'slide' }), /clear|off|nothing/iu],
  ];
  await listen(win);
  await letTimePass(win, 1500, 'the window is quiet before it is listened to');
  await heard(win);
  const log: string[] = [];
  const faults: string[] = [];
  for (const [what, act, wants, most = 2] of acts) {
    const done = (await act()) as { ok?: boolean; message?: string } | undefined;
    if (done?.ok === false) throw new Error(`${what}: ${done.message ?? ''}`);
    await letTimePass(win, 1600, 'everything it says is said');
    const all = await heard(win);
    const said = all.filter((h) => !h.cameWithWords);
    log.push(
      `${what}\n${all.map((h) => `    ${h.cameWithWords ? '(not surely heard) ' : ''}[${h.where}] ${h.words}`).join('\n') || '    nothing'}`,
    );
    if (!said.some((h) => wants.test(h.words)))
      faults.push(
        `${what}: ${said.length ? `said only "${said.map((h) => h.words).join('", "')}"` : 'nothing is said'}`,
      );
    if (said.length > most)
      faults.push(
        `${what}: said ${String(said.length)} times: ${said.map((h) => `"${h.words}"`).join(', ')}`,
      );
    const twice = said.filter((h, i) => said.findIndex((o) => o.words === h.words) !== i);
    if (twice.length) faults.push(`${what}: said again: "${twice.map((h) => h.words).join('", "')}"`);
  }
  const out = process.env['A31_OUT'];
  if (out) writeFileSync(join(out, 'heard.txt'), `${log.join('\n')}\n\nFaults\n${faults.join('\n')}\n`);
  expect(faults).toEqual([]);
  await app.close();
});

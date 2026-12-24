import { test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { cardsShow, catchAt, letGo } from './a31-cards';
import { chooseMenuItem, letTimePass, openSection, type PageGlobals } from './helpers';
import { launchMotionApp } from './ui29-operator-motion-native';
import { sizeOperatorWindow } from './window-size';

/*
 * Pictures of the small answers from the owner's recordings of 25 Dec, to be looked at: each at rest, half-way and done, in
 * a dark and a light colour, at 1440 and at 1024. Placeholder content only.
 */
const out = process.env['MOMENTS_PICS'] ?? 'test-results/moments';
const colours = (process.env['MOMENTS_COLOURS'] ?? '15,36').split(',');
const wanted = (process.env['MOMENTS'] ?? '').split(',').filter(Boolean);
const wants = (name: string) => wanted.length === 0 || wanted.includes(name);
const sizes = [
  [1440, 900],
  [1024, 645],
] as const;
const quiet = (win: Page) => letTimePass(win, 1000, 'the show is quiet');

for (const id of colours)
  for (const [width, height] of sizes)
    test(`pictures in colour ${id} at ${String(width)}`, async () => {
      test.setTimeout(230_000);
      const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
      const shoot = (name: string) =>
        win.screenshot({ path: join(out, `${name}-${id}-${String(width)}.png`), animations: 'allow' });
      try {
        await cardsShow(win);
        await win.evaluate(async (colour) => {
          const d = (globalThis as PageGlobals).drashti;
          await d.appearance.choose(colour);
          for (const name of ['Car to move', 'Lost item', 'Prasad is ready'])
            await d.messages.create({ name, template: 'Placeholder words for the hall', fields: {} });
          await d.timers.create({
            name: 'Placeholder timer',
            kind: 'countdown',
            durationMs: 60_000,
            targetTime: null,
            allowsOverrun: false,
          });
        }, id);
        await sizeOperatorWindow(app, win, { width, height });
        await quiet(win);
        if (wants('send')) {
          await openSection(win, 'chat');
          const chat = win.getByTestId('section-chat');
          await chat.getByRole('textbox').fill('Placeholder message to the team');
          await quiet(win);
          await shoot('send-1-rest');
          const caught = catchAt(win, 280, "[data-answer-layer31='plane']");
          await chat.getByTestId('chat-send').click();
          await caught;
          await shoot('send-2-half');
          await letGo(win);
          await shoot('send-3-done');
        }
        if (wants('message')) {
          await openSection(win, 'messages');
          const row = win.getByTestId('message-row').filter({ hasText: 'Prasad is ready' });
          await quiet(win);
          await shoot('message-1-rest');
          const flies = catchAt(win, 280, "[data-answer-layer31='plane']");
          await row.getByRole('button', { name: 'Show', exact: true }).click();
          await flies;
          await shoot('message-2-half');
          await letGo(win);
          await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
          await quiet(win);
          const rows = win.getByTestId('message-row');
          await rows.filter({ hasText: 'Car to move' }).scrollIntoViewIfNeeded();
          const rises = catchAt(win, 80, '[data-pin-moves]');
          await rows.filter({ hasText: 'Lost item' }).getByTestId('message-pin').click();
          await rises;
          await shoot('pin-2-half');
          await letGo(win);
          await shoot('pin-3-done');
        }
        if (wants('choices')) {
          await openSection(win, 'timers');
          await win
            .getByTestId('timer-row')
            .filter({ hasText: 'Placeholder timer' })
            .getByRole('button', { name: 'How it looks for the audience…' })
            .click();
          const look = win.getByTestId('timer-look');
          const left = look.getByRole('combobox', { name: 'Time left' });
          await left.scrollIntoViewIfNeeded();
          await left.hover();
          await letGo(win);
          await quiet(win);
          await shoot('choices-1-rest');
          const opens = catchAt(win, 80, '[data-choices-here]');
          await left.click();
          await opens;
          await shoot('choices-2-half');
          await letGo(win);
          await shoot('choices-3-open');
          await win.keyboard.press('Escape');
          await look.getByRole('combobox', { name: 'Font' }).click();
          await letGo(win);
          await shoot('choices-4-long');
          await win.keyboard.press('Escape');
          await win.keyboard.press('Escape');
        }
        if (wants('ready')) {
          await chooseMenuItem(app, 'tools-ready');
          const again = win.getByTestId('ready-again');
          await letGo(win);
          await quiet(win);
          const prints = catchAt(win, 330, '[data-slip-paper]');
          await again.click();
          await prints;
          await shoot('ready-2-half');
          await letGo(win);
          await shoot('ready-3-done');
        }
      } finally {
        await app.close();
      }
    });

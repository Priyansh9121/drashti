import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { CHAT_API } from '../../src/shared/chat';
import { cardsShow, catchAt, letGo } from './a31-cards';
import { apiCall, connectStages, NETWORK_ENV, networkOn, pairToken } from './devices';
import { chooseMenuItem, letTimePass, openSection, type PageGlobals } from './helpers';
import { allReady } from './ready-facts';
import { launchMotionApp } from './ui29-operator-motion-native';
import { sizeOperatorWindow } from './window-size';

/*
 * Pictures of the small answers from the owner's recordings of 25 Dec, to be looked at: each at rest, half-way and done, in
 * a dark and a light colour, at 1440 and at 1024. Placeholder content only.
 */
const out = process.env['MOMENTS_PICS'] ?? 'test-results/moments';
const colours = (process.env['MOMENTS_COLOURS'] ?? 's83,s82').split(',');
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
      const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively', ...NETWORK_ENV });
      let lines: Awaited<ReturnType<typeof connectStages>> = [];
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
          await rows.first().evaluate((node) => node.scrollIntoView({ block: 'start' }));
          const rises = catchAt(win, 100, '[data-pin-moves]');
          await rows.nth(1).getByTestId('message-pin').click();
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
          // As on a computer where nothing needs a look.
          await allReady(app);
          await quiet(win);
          const stamps = catchAt(win, 880, '[data-slip-stamp]');
          await again.click();
          await stamps;
          // The paper is out by then.
          await win
            .locator('[data-slip-paper]')
            .evaluate((paper) => paper.getAnimations().forEach((one) => one.finish()));
          await shoot('stamp-2-half');
          await letGo(win);
          await shoot('stamp-3-done');
          await win.keyboard.press('Escape');
          await expect(win.getByTestId('ready-dialog')).toHaveCount(0);
        }
        if (wants('home')) {
          // A place that never answers: the plane turns back.
          await chooseMenuItem(app, 'events-out');
          const dialog = win.getByTestId('events-dialog');
          await dialog.getByTestId('events-url').fill('http://127.0.0.1:9/placeholder');
          await dialog.getByTestId('events-add').click();
          await dialog.getByRole('button', { name: 'Done', exact: true }).click();
          await quiet(win);
          const turns = catchAt(win, 170, "[data-answer-layer31='plane']");
          await dialog.getByTestId('events-test-0').click();
          await turns;
          await shoot('home-2-half');
          await letGo(win);
          await shoot('home-3-done');
          await win.keyboard.press('Escape');
          await expect(dialog).toHaveCount(0);
        }
        if (wants('phones')) {
          const { port } = await networkOn(win);
          const token = await pairToken(win, port, 'remote', 'Placeholder phone');
          const say = (path: string, body: object) => apiCall(port, path, { method: 'POST', token, body });
          await say(CHAT_API.name, { name: 'Placeholder sender' });
          for (const n of ['1', '2', '3']) await say(CHAT_API.send, { text: `Placeholder ${n}` });
          // The words that pop up for one of them are gone by then.
          await letTimePass(win, 11_000, 'a new message pops up for 10 s');
          await openSection(win, 'messages');
          await quiet(win);
          await shoot('unread-1-rest');
          const reads = catchAt(win, 110, '[data-read] [data-envelope]');
          await win.getByTestId('tool-rail-chat').click();
          await reads;
          await shoot('unread-2-half');
          await letGo(win);
          lines = await connectStages(win, port, [
            'Placeholder door',
            'Kitchen',
            'Side room',
            'Office',
            'Mandap',
          ]);
          await win.getByTestId('open-network').click();
          const panel = win.getByTestId('network-panel');
          await quiet(win);
          // Its frames stand still at 170 ms, some figures there and some still running.
          await win.evaluate(() => {
            const frame = window.requestAnimationFrame.bind(window);
            const held: FrameRequestCallback[] = [];
            let from = 0;
            window.requestAnimationFrame = (does) =>
              frame((now) => {
                if (from === 0 && document.querySelector('[data-code-cell][data-runs]')) from = now;
                if (from > 0 && now - from > 170) held.push(does);
                else does(now);
              });
            (globalThis as { goOn?: () => void }).goOn = () => {
              window.requestAnimationFrame = frame;
              held.forEach((does) => frame(does));
            };
          });
          await panel.getByTestId('pair-remote').click();
          await letTimePass(win, 600, 'longer than its figures run');
          await panel.getByTestId('pairing-code').scrollIntoViewIfNeeded();
          await letTimePass(win, 300, 'the panel has scrolled');
          await shoot('code-2-half');
          await win.evaluate(() => (globalThis as { goOn?: () => void }).goOn?.());
          await letTimePass(win, 600, 'longer than its figures run');
          const faces = panel.getByTestId('faces');
          await faces.scrollIntoViewIfNeeded();
          await letGo(win);
          await shoot('faces-1-rest');
          const fans = catchAt(win, 90, "[data-testid='faces-fan']");
          // Not by the mouse: a picture brings a move of the computer's own, and the fan would fold again.
          await faces.dispatchEvent('pointerover', { pointerType: 'mouse', bubbles: true });
          await fans;
          await shoot('faces-2-half');
          await letGo(win);
          await shoot('faces-3-open');
        }
      } finally {
        for (const line of lines) line.close();
        await app.close();
      }
    });

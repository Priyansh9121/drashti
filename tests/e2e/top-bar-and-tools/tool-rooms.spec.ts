import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { bubble, openChatSection, operatorSays } from '../chat/chat-people';
import { NETWORK_ENV, networkOn } from '../helpers/shows/devices';
import { standsStill } from '../helpers/seeing/every-frame';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.31, the tools under LIVE in Pro Mode. Chat's messages took the tool's whole room, so its box to type in was out
 * of sight as it opened, with nothing to say it was there; and the foot of Audio's + lay over the box under it.
 * Placeholder words only.
 */

/** How much of `box` is out of sight in its tool's room with nothing scrolled (px). */
const outOfSight = (box: Locator) =>
  box.evaluate((el) => {
    const room = el.closest('.arrangement-tool-body');
    if (!room) return null;
    room.scrollTop = 0;
    const seen = room.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    return Math.round(
      Math.max(0, seen.top - own.top) + Math.max(0, own.bottom - Math.min(seen.bottom, innerHeight)),
    );
  });

test('Chat’s box to type in is whole and in sight with no messages, a few and many, and with Phones off', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const chat = await openChatSection(win);
    const box = chat.getByTestId('chat-text-box');
    const seenAtEverySize = async (what: string) => {
      for (const [width, height] of [
        [1280, 720],
        [1440, 831],
        [1920, 1080],
      ] as const) {
        await sizeOperatorWindow(app, win, { width, height });
        await standsStill(
          win,
          ['[data-testid="chat-text-box"]', '.arrangement-tool-body'],
          `Chat in its room at ${String(width)} × ${String(height)}`,
        );
        expect(await outOfSight(box), `${what} at ${String(width)} × ${String(height)}`).toBe(0);
      }
    };
    await expect(chat.getByTestId('chat-unreachable')).toBeVisible();
    await seenAtEverySize('Phones off, no messages');
    await networkOn(win);
    await seenAtEverySize('no messages');
    let said = 0;
    // Five fill the box over and over, and Chat takes no more said this fast.
    for (const many of [2, 5]) {
      while (said < many) {
        said += 1;
        await operatorSays(
          chat,
          `Placeholder message ${String(said)}, with words enough to go onto another line`,
        );
      }
      await seenAtEverySize(`${String(many)} messages`);
      await expect(bubble(chat, `Placeholder message ${String(many)},`)).toBeInViewport();
    }
    // A video input chosen: its key takes a row from Chat, so Chat's own head scrolls away as it opens.
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.videoInputs.add({
        name: 'Placeholder input',
        device: 'Placeholder device',
        fit: 'fit',
      }),
    );
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await expect(win.getByTestId('input-on-audience')).toBeVisible();
    await win.getByTestId('tool-rail-chat').click();
    await expect(box).not.toBeVisible();
    await win.getByTestId('tool-rail-chat').click();
    await expect(box).toBeInViewport({ ratio: 0.99 });
    await expect(chat.getByTestId('chat-messages-box')).toBeInViewport({ ratio: 0.99 });
  } finally {
    await app.close();
  }
});

test('Audio’s + stands clear of what is under its line', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.getByTestId('tool-rail-audio').click();
    const plus = win.getByTestId('audio-add');
    await expect(plus).toBeVisible();
    const gap = await plus.evaluate((key) => {
      const under = key.closest('[data-tool-strip]')?.nextElementSibling;
      return under && under.getBoundingClientRect().top - key.getBoundingClientRect().bottom;
    });
    expect(gap, 'room for the key’s foot, 3 px').toBeGreaterThanOrEqual(3);
  } finally {
    await app.close();
  }
});

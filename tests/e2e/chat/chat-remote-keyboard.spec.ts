import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { device, type Engine, networkOn, NETWORK_ENV, pairByQr, pairingCode } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * A Remote phone's Chat tab with the on-screen keyboard up (owner, 11 Dec 2026, alpha.28, on his iPhone: "when
 * connected a remote device, i cant type name in chat to start"). Some browsers make the page shorter under the
 * keyboard (some apps' own browsers, older Android browsers): an upright phone's page about 330 px high,
 * which the Remote took for a phone held sideways and laid out again under the finger, so the name field, its words
 * and the keyboard went at each try. Here the keyboard is the page made that short while a field has the focus. The
 * chat page (/chat) has no such layouts. Typed key by key, as a person does (fill() sets a value at once and never
 * met it). Placeholder names only; codes are made at run time and never printed.
 */

test.use({ actionTimeout: 20_000 });

/** What an upright phone keeps of its page under a keyboard and its suggestions (CSS pixels high). */
const UNDER_KEYBOARD = 330;

/** The keyboard comes up: the page as short as such a browser makes it. The page's size before, for when it goes. */
async function keyboardUp(p: Page): Promise<{ width: number; height: number }> {
  const size = p.viewportSize();
  if (!size) throw new Error('the phone has no viewport size');
  await p.setViewportSize({ width: size.width, height: UNDER_KEYBOARD });
  return size;
}

const PHONES: readonly { engine: Engine; who: string }[] = [
  { engine: 'webkit', who: 'an iPhone' },
  { engine: 'chromium', who: 'an Android phone' },
];

for (const { engine, who } of PHONES)
  test(`${who} paired as a Remote types its name and a message in Chat with the keyboard up; Join the chat starts the chat; a phone turned still turns its layout`, async () => {
    test.setTimeout(150_000);
    const { app } = await launchApp(NETWORK_ENV);
    const phone = await device(engine);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const { base } = await networkOn(win);
      const p = phone.page;
      await pairByQr(p, base, await pairingCode(win, 'remote', 'Placeholder Remote phone'), '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      const remote = p.getByTestId('remote');
      await expect(remote).toHaveAttribute('data-layout', 'phone');
      await p.getByTestId('remote-tab-chat').tap();
      await expect(p.getByTestId('remote-tab-chat')).toHaveAttribute('aria-selected', 'true');

      // The name, key by key; the keyboard comes up under the first letters, the rest typed with it up.
      const name = p.getByTestId('chat-name');
      await name.tap();
      await p.keyboard.type('Placeholder', { delay: 20 });
      const upright = await keyboardUp(p);
      await p.keyboard.type(' Volunteer', { delay: 20 });
      await expect(name).toHaveValue('Placeholder Volunteer');
      await expect(name).toBeFocused();
      await expect(remote).toHaveAttribute('data-layout', 'phone');
      // Join the chat, the keyboard still up: the chat starts under this name.
      await p.getByTestId('chat-name-save').tap();
      await expect(p.getByTestId('chat-own-name')).toHaveText('Placeholder Volunteer');

      // The keyboard goes; then a message, typed with it up again, stays in the box and is sent.
      await p.setViewportSize(upright);
      await expect(remote).toHaveAttribute('data-layout', 'phone');
      const box = p.getByTestId('chat-text-box');
      await box.tap();
      await keyboardUp(p);
      await p.keyboard.type('Placeholder hello from the Remote', { delay: 10 });
      await expect(box).toHaveValue('Placeholder hello from the Remote');
      await expect(box).toBeFocused();
      await expect(remote).toHaveAttribute('data-layout', 'phone');
      await p.getByTestId('chat-send').tap();
      await expect(
        p.getByTestId('chat-message').filter({ hasText: 'Placeholder hello from the Remote' }),
      ).toHaveAttribute('data-own', 'true');

      // The phone turned while the box has the focus: a new width is no keyboard, so the layout turns at once.
      await p.setViewportSize(upright);
      await box.tap();
      await p.setViewportSize({ width: upright.height, height: upright.width });
      await expect(remote).toHaveAttribute('data-layout', 'sideways');
      // Turned back upright: the phone's tabs again.
      await p.setViewportSize(upright);
      await expect(remote).toHaveAttribute('data-layout', 'phone');
    } finally {
      await phone.close();
      await app.close();
    }
  });

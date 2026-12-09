import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { CHAT_API } from '../../src/shared/chat';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from './devices';
import { launchApp, openSection, operatorPage, operatorReady } from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

/*
 * A chat message's Delete shown as a screen reader's cursor comes to the message (alpha.27, a-hidden23; ui-flows12's
 * sweep, item 3). The Delete shows under the pointer and with the keyboard's focus anywhere in its message; a screen
 * reader reading the chat line by line met "Delete … message of …" while it could not be seen, its message never taking
 * the focus. Now a message with a Delete takes the focus as such a cursor comes to it (VoiceOver's and Narrator's move
 * the focus with them), without being a Tab stop or showing a ring at a click, and its Delete shows. NVDA's and JAWS's
 * browse mode move no focus: there it is still see-through. chat-operator.spec keeps the Delete itself.
 */

const section = (win: Page) =>
  win.getByRole('complementary', { name: 'Live', exact: true }).getByTestId('section-chat');

test('a chat message takes the focus as a screen reader’s cursor comes to it, not as a Tab stop, and its Delete shows while it has it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const { port } = await networkOn(win);
    const token = await pairToken(win, port, 'remote', 'Placeholder phone');
    expect(
      (await apiCall(port, CHAT_API.name, { method: 'POST', token, body: { name: 'Placeholder Sender' } }))
        .status,
    ).toBe(200);
    expect(
      (await apiCall(port, CHAT_API.send, { method: 'POST', token, body: { text: 'Placeholder words' } }))
        .status,
    ).toBe(200);
    await openSection(win, 'chat');
    const message = section(win).getByTestId('chat-message');
    await expect(message).toHaveCount(1);
    await message.scrollIntoViewIfNeeded();
    const remove = message.getByRole('button', { name: /^Delete Placeholder Sender’s message of / });

    // Nothing on it: see-through.
    await win.mouse.move(1, 1);
    await expect(remove).toHaveCSS('opacity', '0');

    // A screen reader's cursor on the message (it moves the focus there): the message has it, and its Delete shows.
    await message.focus();
    await expect(message, 'the message takes the focus').toBeFocused();
    await expect(remove).toHaveCSS('opacity', '1');
    // Not a Tab stop: the keyboard's Tab order is as it was. From the message, Tab goes on to its Delete; Shift+Tab
    // from the Delete goes back past the message, to what was before it.
    await expect(message).toHaveAttribute('tabindex', '-1');
    await win.keyboard.press('Tab');
    await expect(remove).toBeFocused();
    await win.keyboard.press('Shift+Tab');
    await expect(message, 'the message is no Tab stop').not.toBeFocused();
    await expect(remove).not.toBeFocused();
    // The focus gone from it: see-through again.
    await expect(remove).toHaveCSS('opacity', '0');

    // A click on the message's words (it takes the focus): no focus ring, a click's focus never shows one.
    await message.getByTestId('chat-text').click();
    expect(
      await message.evaluate((m) => ({
        ring: getComputedStyle(m).outlineStyle,
        keyboard: m.matches(':focus-visible'),
      })),
      'a click on the message',
    ).toEqual({ ring: 'none', keyboard: false });
  } finally {
    await app.close();
  }
});

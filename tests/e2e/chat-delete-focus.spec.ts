import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import consoleCatalogue from '../../src/shared/appearance/catalogues/console.json';
import { parseDraftCatalogue } from '../../src/shared/appearance/draft-combination-schema';
import { CHAT_API } from '../../src/shared/chat';
import { contrastRatio } from '../../src/shared/contrast';
import { chatSection } from './chat-people';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from './devices';
import { chooseMenuItem, launchApp, openSection, operatorPage, operatorReady } from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

/*
 * A chat message's Delete for a screen reader (ui-flows12's sweep, item 3). The Delete showed only under the pointer
 * and with the keyboard's focus anywhere in its message; a screen reader reading the chat line by line met "Delete …
 * message of …" while it could not be seen. alpha.27 (a-hidden23): a message with a Delete takes the focus as such a
 * cursor comes to it (VoiceOver's and Narrator's move the focus with them), without being a Tab stop or showing a ring
 * at a click, and its Delete shows. alpha.28 (a28-hidden, option B): the Delete is always there, faint, never
 * see-through, so NVDA's and JAWS's browse mode, which move no focus, read out only what can be seen; it keeps 3:1 on
 * its message (a control's least, WCAG 1.4.11) in Black, White and a contrast theme (forced colours), and comes up to
 * muted with the focus in its message. chat-operator.spec keeps the Delete itself.
 */

/**
 * The Chat section under LIVE, where each mode keeps the open tool (chat-people.ts chatSection): Pro Mode's own `tool`
 * slot in the arrangement grid (alpha.29: ArrangementLiveTools.tsx, the open tool in its own slot under the LIVE
 * monitor, not inside LIVE's complementary; 2d2aa5976, eb8aa9072), Simple Mode's complementary "Live" (CHANGES-29
 * Layout §9).
 */
const section = (win: Page) => chatSection(win);

/** One of a Console catalogue colour set's own tokens, as supplied (console.json as promoted in 1d450e89c). */
const catalogueToken = (id: string, name: string): string => {
  const value = parseDraftCatalogue(consoleCatalogue).combinations.find((set) => set.id === id)?.tokens[name];
  if (value === undefined) throw new Error(`${id} has no ${name} in the Console catalogue`);
  return value.toLowerCase();
};

const hex = (rgb: string) => {
  const [r, g, b] = (rgb.match(/\d+(\.\d+)?/gu) ?? []).map(Number);
  return `#${[r, g, b]
    .map((c) =>
      Math.round(c ?? 0)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};

/** How the Delete is drawn on its message: whole or faded, its colour, the faint and muted tokens, and its contrast. */
async function drawn(remove: Locator) {
  const read = await remove.evaluate((b) => {
    const s = getComputedStyle(b);
    const message = b.closest('li');
    return {
      opacity: s.opacity,
      visibility: s.visibility,
      color: s.color,
      under: message ? getComputedStyle(message).backgroundColor : '',
      faint: s.getPropertyValue('--color-faint').trim().toLowerCase(),
      muted: s.getPropertyValue('--color-muted').trim().toLowerCase(),
    };
  });
  return { ...read, color: hex(read.color), contrast: contrastRatio(hex(read.color), hex(read.under)) };
}

test('a chat message’s Delete is always there, faint, at 3:1 in Black, White and forced colours; its message takes the focus as a screen reader’s cursor comes to it, not as a Tab stop, and its Delete comes up while it has it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    // Black first, whatever the computer's own appearance: CI's computers are light, so a Drashti there follows them
    // into White (ci.yml; only its Black job and a dark Mac start in Black), and the White step below compares the two.
    await chooseMenuItem(app, 'appearance-black');
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 'black');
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

    // Nothing on it: there, faint, never see-through, at 3:1 or more on its message.
    await win.mouse.move(1, 1);
    await expect(remove).toHaveCSS('opacity', '1');
    const rest = await drawn(remove);
    expect(rest.visibility, 'at rest').toBe('visible');
    expect(rest.color, 'at rest: the faint colour').toBe(rest.faint);
    expect(rest.contrast, 'at rest, on its message').toBeGreaterThanOrEqual(3);

    // A screen reader's cursor on the message (it moves the focus there): the message has it, and its Delete shows.
    await message.focus();
    await expect(message, 'the message takes the focus').toBeFocused();
    await expect
      .poll(async () => (await drawn(remove)).color, 'with the focus in its message: muted')
      .toBe(rest.muted);
    // Not a Tab stop: the keyboard's Tab order is as it was. From the message, Tab goes on to its Delete; Shift+Tab
    // from the Delete goes back past the message, to what was before it.
    await expect(message).toHaveAttribute('tabindex', '-1');
    await win.keyboard.press('Tab');
    await expect(remove).toBeFocused();
    await win.keyboard.press('Shift+Tab');
    await expect(message, 'the message is no Tab stop').not.toBeFocused();
    await expect(remove).not.toBeFocused();
    // The focus gone from it: faint again, still there.
    await expect
      .poll(async () => (await drawn(remove)).color, 'the focus gone: faint again')
      .toBe(rest.faint);
    await expect(remove).toHaveCSS('opacity', '1');

    // A click on the message's words (it takes the focus): no focus ring, a click's focus never shows one.
    await message.getByTestId('chat-text').click();
    expect(
      await message.evaluate((m) => ({
        ring: getComputedStyle(m).outlineStyle,
        keyboard: m.matches(':focus-visible'),
      })),
      'a click on the message',
    ).toEqual({ ring: 'none', keyboard: false });

    // White (a light appearance): faint again once the focus has gone, at 3:1 or more.
    await section(win).getByTestId('chat-text-box').focus();
    await win.mouse.move(1, 1);
    await chooseMenuItem(app, 'appearance-white');
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 'white');
    // alpha.29 (lead-approved, 16 Dec: stale after the colour sets' contrast fixes, fad93211e9): the Delete is in the
    // tool slot, drawn in that slot's zone (the right one in the Console), and the Console catalogue's White draws that
    // zone exactly as its Black does (console.json: both --zone-right-surface #000000 and --zone-right-muted #c8ccd3;
    // 1d450e89c), so White's faint there is no colour of its own, Black's being the same. Faint again: exactly White's
    // own faint for the zone it is drawn in (app.css: a zone's --color-faint is its --zone-<zone>-muted), the Delete in it.
    const zone = await remove.evaluate((b) => b.closest('[data-zone]')?.getAttribute('data-zone') ?? 'none');
    const whiteFaint = catalogueToken('white', `--zone-${zone}-muted`);
    await expect
      .poll(async () => {
        const white = await drawn(remove);
        return [white.color, white.faint];
      }, `White: its ${zone} zone's own faint colour`)
      .toEqual([whiteFaint, whiteFaint]);
    expect((await drawn(remove)).contrast, 'White, at rest').toBeGreaterThanOrEqual(3);

    // A contrast theme (forced colours): the system's colours draw it whole, at 3:1 or more.
    await win.emulateMedia({ forcedColors: 'active' });
    await expect(remove).toHaveCSS('opacity', '1');
    expect((await drawn(remove)).contrast, 'forced colours, at rest').toBeGreaterThanOrEqual(3);
    await win.emulateMedia({ forcedColors: 'none' });
  } finally {
    await app.close();
  }
});

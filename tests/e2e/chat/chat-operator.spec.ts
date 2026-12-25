import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { CHAT_API, CHAT_TEXT_MAX, chatDeletePath } from '../../../src/shared/phones/chat';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from '../helpers/shows/devices';
import { expectFits, fitFaults } from '../helpers/seeing/fit';
import { engineState, goLive, makeSlides } from '../helpers/shows/placeholder-slides';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  closeLibrary,
  holdTo,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { showChatQr } from './chat-people';
import { logLines } from '../helpers/log-lines';

/*
 * The operator window's Chat section (alpha.23, QA23-CHAT-1; the owner: "a few people scan and a group is created, with
 * the same chat … user's name who message something like in whatsapp groups"): under LIVE, after Messages, folded at
 * the start; the day's messages WhatsApp-style, Send as the operator (every word shown as words), the count near the
 * limit, Clear chat asked first; a phone's message counted on the folded heading and named above; a person removed
 * (cut off at once); the Phones panel's Chat QR; Simple Mode with Chat chosen (read and send only); and Report a
 * Problem's picture of the window with the chat blanked. Never on a screen. Placeholder names and words only; codes
 * and tokens are made at run time and never printed.
 */

/**
 * Under LIVE, where each mode keeps the open tool. Pro Mode (alpha.29): the arrangement grid's own `tool` slot, under the
 * LIVE monitor, not inside LIVE's complementary (ArrangementLive.tsx: "the grid keeps the tool and fixed Sound desk in
 * their own slots"; 2d2aa5976, eb8aa9072). Simple Mode keeps alpha.28's live column (SimpleApp.tsx; ui29 CHANGES-29.md
 * Layout §9), the section inside its complementary "Live". Each place exists only in its own mode.
 */
const live = (win: Page) =>
  win
    .getByTestId('arrangement-grid')
    .locator('[data-arrangement-slot="tool"]')
    .or(win.getByTestId('simple-mode').getByRole('complementary', { name: 'Live', exact: true }));
const section = (win: Page) => live(win).getByTestId('section-chat');
const toggle = (win: Page) => win.getByTestId('tool-rail-chat');

async function openChat(win: Page): Promise<Locator> {
  await openSection(win, 'chat');
  await section(win).scrollIntoViewIfNeeded();
  return section(win);
}

/**
 * The fit rule for the section in the live column at 1024 × 645 (nothing cut short): the section can be taller than the
 * part of the column in sight (it scrolls, as Audio and Lower Thirds open do), so it is checked part by part: nothing
 * sideways (expectFits' own checks of the window's width and every button's words), and each part, brought into sight
 * by its scroller, whole inside that scroller's visible box and the window. Since alpha.28 (ui29 P4e: below 700 px tall
 * an open panel scrolls in its own room under LIVE, which never moves) that scroller is the room of about 100 px, which
 * the people's block with its list open outgrows: it is checked line by line (its toggle, the Remove all line, the list
 * or the line saying no one is in it), each whole, as the messages are (each list no taller than the room there).
 */
async function expectSectionFits(chat: Locator, what: string): Promise<void> {
  const parts: Locator[] = ['chat-messages-box', 'chat-composer', 'chat-invite-slot'].map((id) =>
    chat.getByTestId(id),
  );
  parts.push(...(await chat.getByTestId('chat-people').locator(':scope > *').all()));
  for (const part of parts) {
    const id = (await part.getAttribute('data-testid')) ?? `“${(await part.textContent()) ?? ''}”`;
    await part.scrollIntoViewIfNeeded();
    const problems = await part.evaluate((el) => {
      const out: string[] = [];
      let scroller: HTMLElement | null = el.parentElement;
      while (scroller && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY))
        scroller = scroller.parentElement;
      const r = el.getBoundingClientRect();
      const s = scroller?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
      const top = Math.max(s.top, 0);
      const bottom = Math.min(s.bottom, innerHeight);
      if (r.top < top - 0.5 || r.bottom > bottom + 0.5 || r.left < -0.5 || r.right > innerWidth + 0.5)
        out.push(
          `cut off: ${[r.left, r.top, r.right, r.bottom].map(Math.round).join(',')} in ${[s.left, top, s.right, bottom].map(Math.round).join(',')}`,
        );
      for (const b of el.querySelectorAll('button'))
        if (b.getBoundingClientRect().width > 0 && b.scrollWidth > b.clientWidth + 1)
          out.push(`“${b.textContent}”: its words do not fit`);
      if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
      return out;
    });
    expect(problems, `${what}: ${id}`).toEqual([]);
  }
}

const chatView = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.chat.view());

/** Every part of the window that scrolls, at its top or at its end, then two frames (as operator-fit.spec.ts does). */
async function scrollEverything(win: Page, end: boolean): Promise<void> {
  await win.evaluate((end) => {
    for (const el of document.querySelectorAll('*')) {
      if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) continue;
      const y = getComputedStyle(el).overflowY;
      if (y === 'auto' || y === 'scroll') el.scrollTop = end ? el.scrollHeight : 0;
    }
  }, end);
  await win.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

test('the Chat section under LIVE: folded after Messages, then Send as the operator (its words stay words), the count near the limit, Clear chat asked first; it fits 1024 × 645 ', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);

  // Under LIVE, after Messages and before Timers, folded at the start.
  await expect(toggle(win)).toHaveAttribute('aria-expanded', 'false');
  // In reading order (alpha.28's labelled tools are a grid: by row, then left to right in it).
  const tops = await win.evaluate(() =>
    ['tool-rail-messages', 'tool-rail-chat', 'tool-rail-timers'].map((id) => {
      const box = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      return box ? Math.round(box.top) * 10_000 + Math.round(box.left) : null;
    }),
  );
  expect(tops).not.toContain(null);
  expect((tops[0] ?? 0) < (tops[1] ?? 0) && (tops[1] ?? 0) < (tops[2] ?? 0), 'Messages, Chat, Timers').toBe(
    true,
  );

  const chat = await openChat(win);
  await expect(chat.getByTestId('chat-empty')).toContainText('No messages yet today');
  await expect(chat.getByTestId('chat-clear')).toBeDisabled();

  // Sent with Enter, as the operator: on the right, no name above, its words as words (never HTML).
  const box = chat.getByTestId('chat-text-box');
  const words = '<b>Placeholder</b> words & 👍🏽';
  await box.fill(words);
  await box.press('Enter');
  const mine = chat.getByTestId('chat-message');
  await expect(mine).toHaveCount(1);
  await expect(mine).toHaveAttribute('data-mine', 'true');
  await expect(mine.getByTestId('chat-text')).toHaveText(words);
  await expect(mine.locator('b')).toHaveCount(0);
  await expect(mine.getByTestId('chat-sender')).toHaveCount(0);
  await expect(box).toHaveValue('');
  // Sent, the box keeps the keyboard for the next message (alpha.31; what a clicker sends is the show's: below).
  await expect(box).toBeFocused();
  await win.keyboard.type('Placeholder half typed');
  // Escape leaves the box, the words kept: the next key is the show's (a22-review-chat O-S2).
  await box.press('Escape');
  await expect(box).not.toBeFocused();
  expect(await win.evaluate(() => document.activeElement?.tagName)).not.toBe('TEXTAREA');
  await expect(box).toHaveValue('Placeholder half typed');
  await expect.poll(async () => (await chatView(win)).messages.map((m) => m.text)).toEqual([words]);

  // Shift+Enter starts a new line; Enter sends both.
  await box.fill('Placeholder line one');
  await box.press('Shift+Enter');
  await box.pressSequentially('Placeholder line two');
  await box.press('Enter');
  await expect(chat.getByTestId('chat-message')).toHaveCount(2);
  await expect(chat.getByTestId('chat-text').last()).toHaveText('Placeholder line one\nPlaceholder line two');

  // Near the limit the box says how many are left; past it, how many too many, and Send waits (the words all kept).
  await box.fill('a'.repeat(CHAT_TEXT_MAX - 20));
  await expect(chat.getByTestId('chat-composer-line')).toHaveText('20 characters left');
  await expect(chat.getByTestId('chat-send')).toBeEnabled();
  await box.fill('a'.repeat(CHAT_TEXT_MAX + 1));
  await expect(chat.getByTestId('chat-composer-line')).toHaveText(
    `1 character too many: ${String(CHAT_TEXT_MAX)} at most`,
  );
  await expect(chat.getByTestId('chat-send')).toBeDisabled();
  await expect(box).toHaveValue('a'.repeat(CHAT_TEXT_MAX + 1));
  await box.fill('');

  // Laid out at CI's window, and for a screen reader and the keyboard.
  await chat.getByTestId('chat-people-toggle').click();
  await expectSectionFits(chat, 'the Chat section, open, at 1024 × 645');
  await chat.getByTestId('chat-people-toggle').click();
  await expectNoSeriousA11yIssues(win, 'the Chat section, open', '[data-testid="section-chat"]');

  // Clear chat: asked first; Cancel keeps it; Clear chat empties it.
  await chat.getByTestId('chat-clear').click();
  const confirm = win.getByTestId('chat-clear-confirm');
  await expect(confirm).toContainText('This cannot be undone.');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(chat.getByTestId('chat-message')).toHaveCount(2);
  await chat.getByTestId('chat-clear').click();
  await holdTo(confirm, 'clear chat');
  await expect(chat.getByTestId('chat-empty')).toBeVisible();
  await expect.poll(async () => (await chatView(win)).messages.length).toBe(0);
  await app.close();
});

// Until alpha.31 the box let the keyboard go as a message was sent, and the next one, typed straight on, was the show's
// keys: its "b" was Black-out and each space Next, in the hall.
test('the next message typed straight on after Send is written in the box; a clicker moves the show from there', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const slides = await makeSlides(
      win,
      'Placeholder show',
      Array.from({ length: 6 }, (_, i) => ({ words: `Placeholder words ${String(i + 1)}` })),
      { kind: 'cut', durationMs: 0 },
    );
    // Chosen in the library too, as an operator's would be: else Next starts the one that is (operator/actions.ts).
    const presentation = (await openLibrary(win))
      .getByTestId('presentation-row')
      .filter({ hasText: 'Placeholder show' });
    await presentation.click();
    await expect(presentation).toHaveAttribute('aria-current', 'true');
    await closeLibrary(win);
    await goLive(win, slides, 1);
    /** The slide up in the hall: null with none, 'another' with another presentation's. */
    const hall = async () => {
      const { layers, blackout } = await engineState(win);
      const up = layers.slide;
      return { slide: up && (up.presentationId === slides ? up.slideIndex : 'another'), blackout };
    };
    const at = (slide: number | null) => expect.poll(hall).toEqual({ slide, blackout: false });
    await at(1);

    const chat = await openChat(win);
    const box = chat.getByTestId('chat-text-box');
    await box.click();
    await win.keyboard.type('Placeholder one');
    await win.keyboard.press('Enter');
    await win.keyboard.type('back at 12. b');
    await expect(box).toHaveValue('back at 12. b');
    await win.keyboard.press('Enter');
    await expect(chat.getByTestId('chat-text')).toHaveText(['Placeholder one', 'back at 12. b']);
    await at(1);

    // The box has the keyboard, empty and with words in it: what a clicker sends is the show's.
    await expect(box).toBeFocused();
    await win.keyboard.press('PageDown');
    await at(2);
    await win.keyboard.press('ArrowRight');
    await at(3);
    await win.keyboard.type('ab');
    await win.keyboard.press('PageDown');
    await at(4);
    await win.keyboard.press('PageUp');
    await at(3);
    // The arrow is the words' own now.
    await win.keyboard.press('ArrowLeft');
    await win.keyboard.type('c');
    await expect(box).toHaveValue('acb');
    await at(3);

    // Send by the mouse leaves the keyboard in the box, and by the keyboard gives it to the box.
    await chat.getByTestId('chat-send').click();
    await win.keyboard.type('b one');
    await expect(box).toHaveValue('b one');
    await win.keyboard.press('Tab');
    await expect(chat.getByTestId('chat-send')).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(chat.getByTestId('chat-message')).toHaveCount(4);
    await expect(box).toBeFocused();
    await at(3);
    // The F-keys write nothing either; with Esc every key is the show's again.
    await win.keyboard.press('F1');
    await at(null);
    await win.keyboard.press('Escape');
    await win.keyboard.press('b');
    await expect.poll(hall).toEqual({ slide: null, blackout: true });
  } finally {
    await app.close();
  }
});

test('a phone’s message: counted on the folded heading, named above it on the left, the count gone once opened; the person removed is cut off at once; the Chat QR in Phones', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const { port } = await networkOn(win);
  const token = await pairToken(win, port, 'remote', 'Placeholder phone');
  const named = await apiCall(port, CHAT_API.name, {
    method: 'POST',
    token,
    body: { name: 'Placeholder Sender' },
  });
  expect(named.status).toBe(200);

  // Folded: a message from the phone is counted on the heading, in words for a screen reader.
  await expect(toggle(win)).toHaveAttribute('aria-expanded', 'false');
  const sent = await apiCall(port, CHAT_API.send, {
    method: 'POST',
    token,
    body: { text: 'Placeholder from a phone' },
  });
  expect(sent.status).toBe(200);
  // The count in Chat's own button (alpha.28, ui29 P4c): its mark seen, its words the button's description.
  const unread = win.getByTestId('tool-status-chat');
  await expect(unread).toBeVisible();
  await expect(unread).toHaveAttribute('data-tool-status', 'attention');
  await expect(toggle(win)).toHaveAccessibleDescription('Chat: 1 new message');
  await expect(toggle(win)).toHaveAccessibleName('Chat');

  // Opened: named above, on the left; the count goes.
  const chat = await openChat(win);
  const theirs = chat.getByTestId('chat-message');
  await expect(theirs).toHaveCount(1);
  // More coming in move nothing under the section (a22-review-chat O-S1): Timers' heading stays where it is.
  const timersTop = async () => (await win.getByTestId('tool-rail-timers').boundingBox())?.y ?? null;
  const before = await timersTop();
  for (const n of [2, 3, 4])
    expect(
      (
        await apiCall(port, CHAT_API.send, {
          method: 'POST',
          token,
          body: { text: `Placeholder more ${String(n)}` },
        })
      ).status,
    ).toBe(200);
  await expect(theirs).toHaveCount(4);
  expect(await timersTop()).toBe(before);
  for (const one of await theirs.all()) await expect(one).toHaveAttribute('data-mine', 'false');
  // Named above the first of the run only, as a WhatsApp group does.
  await expect(chat.getByTestId('chat-sender')).toHaveText(['Placeholder Sender']);
  await expect(theirs.getByTestId('chat-text').first()).toHaveText('Placeholder from a phone');
  await expect(unread).toHaveCount(0);

  // The people: Remove… asks first, then the phone is cut off at once.
  await chat.getByTestId('chat-people-toggle').click();
  const person = chat.getByTestId('chat-person').filter({ hasText: 'Placeholder Sender' });
  await expect(person).toContainText('Remote');
  await person.getByTestId('chat-remove-person').click();
  const confirm = win.getByTestId('chat-remove-confirm');
  await expect(confirm).toContainText('Placeholder Sender’s phone is cut off at once');
  await expect(confirm.getByRole('heading')).not.toContainText('Placeholder Sender');
  await holdTo(confirm, 'remove');
  await expect(chat.getByTestId('chat-person')).toHaveCount(0);
  const after = await apiCall(port, CHAT_API.send, {
    method: 'POST',
    token,
    body: { text: 'Placeholder again' },
  });
  expect(after.status).toBe(401);

  // The Chat QR in Phones: shown with how long it works, then stopped.
  await win.getByTestId('open-network').click();
  const panel = win.getByTestId('network-panel');
  const invite = panel.getByTestId('chat-invite');
  await invite.getByTestId('chat-invite-show').click();
  await expect(invite.getByTestId('qr-code')).toBeVisible();
  await expect(invite.getByTestId('chat-invite-left')).toContainText(/Works for \d+:\d\d more/u);
  await expect
    .poll(() =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.network.status()).chatInvite),
    )
    .not.toBeNull();
  await expectFits(panel, 'the Phones panel with the Chat QR');
  await invite.getByTestId('chat-invite-end').click();
  await expect(invite.getByTestId('chat-invite-show')).toBeVisible();
  await expect.poll(async () => (await chatView(win)).invite).toBeNull();
  await app.close();
});

test('Simple Mode with Chat chosen: the section under Audio, reading and sending; no Clear chat, no Remove…', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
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
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setSimpleFeature('chat', true)),
  ).toEqual({ ok: true, chosen: ['chat', 'picture-in-picture'] });
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toHaveCount(1);

  const chat = await openChat(win);
  await expect(chat.getByTestId('chat-clear')).toHaveCount(0);
  const box = chat.getByTestId('chat-text-box');
  await box.fill('Placeholder from Simple Mode');
  await box.press('Enter');
  await expect(chat.getByTestId('chat-message')).toHaveCount(1);
  await chat.getByTestId('chat-people-toggle').click();
  await expect(chat.getByTestId('chat-person')).toHaveCount(1);
  await expect(chat.getByTestId('chat-remove-person')).toHaveCount(0);
  await expectSectionFits(chat, 'Simple Mode’s Chat section at 1024 × 645');
  // The live column's full rule too (operator-fit.spec.ts's fitFaults, unchanged; a22-review-chat): the column the
  // Chat section lives in, Simple Mode's LIVE column, with Chat and its people open, every scroller at its top and at
  // its end. The names given here may be cut short with an ellipsis; Drashti's own words may not. The other columns
  // stay operator-fit.spec.ts's (lead 2: Simple Mode's day playlist name in the left column is QA23-STAGE8-5's).
  const given = ['Placeholder Sender', 'Placeholder phone', 'Placeholder from Simple Mode'];
  for (const end of [false, true]) {
    await scrollEverything(win, end);
    const inLive = (await fitFaults(win, given)).filter((fault) => fault.startsWith('the live column:'));
    expect(
      inLive,
      `Simple Mode's live column, Chat and its people open${end ? ', scrolled to the end' : ''}`,
    ).toEqual([]);
  }
  // Its Clear chat and Remove stay Pro Mode's in the main process too.
  const refused = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    return [await d.chat.clear(), await d.chat.remove('placeholder-id'), await d.chat.invite()].map(
      (r) => r.ok,
    );
  });
  expect(refused).toEqual([false, false, false]);

  // Chat turned off in Pro Mode: gone from Simple Mode, and its Send refused there.
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
  await expect(win.getByTestId('simple-mode')).toHaveCount(0);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setSimpleFeature('chat', false));
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toHaveCount(1);
  await expect(toggle(win)).toHaveCount(0);
  const send = await win.evaluate(() => (globalThis as PageGlobals).drashti.chat.send('Placeholder refused'));
  expect(send.ok).toBe(false);
  await app.close();
});

test('Report a Problem’s picture of the window has the open Chat section blanked: none of its words or names', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const chat = await openChat(win);
  // Words that draw dark and light marks across the box, so a picture that kept them could never read as one grey.
  const box = chat.getByTestId('chat-text-box');
  for (const line of [
    'Placeholder WWWW MMMM 8888',
    'Placeholder ████ ▓▓▓▓',
    'Placeholder words half typed',
  ]) {
    await box.fill(line);
    if (!line.includes('half typed')) await box.press('Enter');
  }
  await expect(chat.getByTestId('chat-message')).toHaveCount(2);
  // Where the private box is, as a share of the window (the picture's small copy is the window at 320 wide), as much of
  // it as the room under LIVE shows: alpha.29's arranged tool slot's scroll box (2d2aa5976; ToolDock.tsx
  // tool-drawer-scroll, between LIVE and the notices' place, as alpha.28's live-rest was).
  const share = await win.evaluate(() => {
    const el = document.querySelector('[data-testid="section-chat"][data-report-private]');
    const scroller = document.querySelector(
      '[data-arrangement-slot="tool"] [data-testid="tool-drawer-scroll"]',
    );
    if (!el || !scroller) return null;
    const r = el.getBoundingClientRect();
    const s = scroller.getBoundingClientRect();
    const top = Math.max(r.top, s.top);
    const bottom = Math.min(r.bottom, s.bottom, innerHeight);
    return {
      left: r.left / innerWidth,
      right: r.right / innerWidth,
      top: top / innerHeight,
      bottom: bottom / innerHeight,
    };
  });
  expect(share).not.toBeNull();
  expect((share?.bottom ?? 0) - (share?.top ?? 0), 'the open section is in sight').toBeGreaterThan(0.1);

  await chooseMenuItem(app, 'report-problem');
  const dialog = win.getByRole('dialog', { name: 'Report a Problem' });
  await expect(dialog).toBeVisible();
  const thumb = dialog.locator('img[src^="data:image/jpeg"]');
  await expect(thumb).toHaveCount(1);
  // Every pixel well inside the box is the flat grey the blanking draws (a JPEG's few levels either way).
  const seen = await thumb.evaluate(async (img: HTMLImageElement, at) => {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const g = canvas.getContext('2d');
    if (!g || !at) return null;
    g.drawImage(img, 0, 0);
    const x0 = Math.ceil(at.left * canvas.width) + 3;
    const x1 = Math.floor(at.right * canvas.width) - 3;
    const y0 = Math.ceil(at.top * canvas.height) + 3;
    const y1 = Math.floor(at.bottom * canvas.height) - 3;
    const data = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    let off = 0;
    for (let i = 0; i < data.length; i += 4)
      off = Math.max(off, ...[0, 1, 2].map((c) => Math.abs((data[i + c] ?? 0) - 128)));
    return { pixels: data.length / 4, off };
  }, share);
  expect(seen?.pixels ?? 0, 'pixels looked at').toBeGreaterThan(200);
  expect(seen?.off ?? 255, 'the furthest any pixel in the box is from the blank grey').toBeLessThanOrEqual(
    12,
  );
  await app.close();
});

test('Remove all chat phones (O4 NET-10 C): asked first in the owner’s words, every chat phone cut off at once, a Remote and the messages stay, then said done; Simple Mode refuses it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const { port } = await networkOn(win);
  const say = (token: string, text: string) =>
    apiCall(port, CHAT_API.send, { method: 'POST', token, body: { text } });
  const join = async (code: string, name: string): Promise<string> => {
    const paired = await apiCall(port, '/api/v1/pair', { method: 'POST', body: { code } });
    expect(paired.status, `${name} joins by the Chat QR`).toBe(200);
    const token = String(paired.json['token']);
    expect((await apiCall(port, CHAT_API.name, { method: 'POST', token, body: { name } })).status).toBe(200);
    return token;
  };
  const remote = await pairToken(win, port, 'remote', 'Placeholder phone');
  const named = await apiCall(port, CHAT_API.name, {
    method: 'POST',
    token: remote,
    body: { name: 'Placeholder Remote' },
  });
  expect(named.status).toBe(200);
  const { code } = await showChatQr(win);
  const phones = [await join(code, 'Placeholder Chat One'), await join(code, 'Placeholder Chat Two')];
  expect((await say(remote, 'Placeholder before')).status).toBe(200);

  const chat = await openChat(win);
  await chat.getByTestId('chat-people-toggle').click();
  await expect(chat.getByTestId('chat-person')).toHaveCount(3);
  // Asked first, in the owner's words; Cancel leaves everyone in.
  await chat.getByTestId('chat-remove-all').click();
  const confirm = win.getByTestId('chat-remove-all-confirm');
  await expect(confirm.getByRole('heading')).toHaveText('Remove all chat phones?');
  await expect(confirm).toContainText('They’ll need to scan the Chat QR again to rejoin.');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(chat.getByTestId('chat-person')).toHaveCount(3);
  await chat.getByTestId('chat-remove-all').click();
  await holdTo(confirm, 'remove all chat phones');

  // Every chat phone out and cut off at once; the Remote and the day's messages stay; said done where it was.
  await expect(chat.getByTestId('chat-person')).toHaveCount(1);
  await expect(chat.getByTestId('chat-person')).toContainText('Placeholder Remote');
  await expect(chat.getByTestId('chat-removed-all')).toHaveText('All chat phones removed.');
  await expect(chat.getByTestId('chat-remove-all')).toHaveCount(0);
  for (const token of phones) expect((await say(token, 'Placeholder after')).status).toBe(401);
  expect((await say(remote, 'Placeholder after')).status).toBe(200);
  await expect(chat.getByTestId('chat-message')).toHaveCount(2);
  await expectSectionFits(chat, 'the Chat section, all chat phones removed');
  await expectNoSeriousA11yIssues(
    win,
    'the Chat section, all chat phones removed',
    '[data-testid="section-chat"]',
  );

  // Simple Mode with Chat chosen: no button, and the main process refuses it (a chat phone back in stays in).
  const back = await join((await showChatQr(win)).code, 'Placeholder Chat Back');
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setSimpleFeature('chat', true)),
  ).toEqual({ ok: true, chosen: ['chat', 'picture-in-picture'] });
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toHaveCount(1);
  const simple = await openChat(win);
  // The people stay open as they were left (the chat's own store), or are opened.
  const people = simple.getByTestId('chat-people-toggle');
  if ((await people.getAttribute('aria-expanded')) !== 'true') await people.click();
  await expect(simple.getByTestId('chat-person')).toHaveCount(2);
  await expect(simple.getByTestId('chat-remove-all')).toHaveCount(0);
  const refused = await win.evaluate(() => (globalThis as PageGlobals).drashti.chat.removeChatPhones());
  expect(refused.ok).toBe(false);
  expect((await say(back, 'Placeholder still in')).status).toBe(200);
  await app.close();
});

test('a message deleted for everyone (alpha.27): the operator deletes any, asked first; a phone deletes its own; gone from the window and the phone’s read; the day’s chat log keeps both', async () => {
  test.setTimeout(120_000);
  // Chat logs opens its folder in Finder or File Explorer: in a test, said in the log instead.
  const { app, userData } = await launchApp({ ...NETWORK_ENV, DRASHTI_TEST_REPORT_SHOW: 'log' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const { port } = await networkOn(win);
  const token = await pairToken(win, port, 'remote', 'Placeholder phone');
  expect(
    (await apiCall(port, CHAT_API.name, { method: 'POST', token, body: { name: 'Placeholder Sender' } }))
      .status,
  ).toBe(200);
  const sent: string[] = [];
  for (const text of ['Placeholder first', 'Placeholder second']) {
    const answer = await apiCall(port, CHAT_API.send, { method: 'POST', token, body: { text } });
    expect(answer.status).toBe(200);
    sent.push((answer.json['message'] as { id: string }).id);
  }
  const chat = await openChat(win);
  const messages = chat.getByTestId('chat-message');
  await expect(messages).toHaveCount(2);

  // The operator: Delete on a phone's message asks first; Cancel keeps it; Delete takes it off everywhere.
  const first = messages.filter({ hasText: 'Placeholder first' });
  await first.hover();
  await first.getByRole('button', { name: /^Delete Placeholder Sender’s message of / }).click();
  const confirm = win.getByTestId('chat-delete-confirm');
  await expect(confirm).toContainText('It stays in today’s chat log.');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(messages).toHaveCount(2);
  await first.hover();
  await first.getByTestId('chat-delete').click();
  await holdTo(win.getByTestId('chat-delete-confirm'), 'delete');
  await expect(messages).toHaveCount(1);
  await expect(messages.getByTestId('chat-text')).toHaveText('Placeholder second');
  const read = await apiCall(port, CHAT_API.read, { token });
  const phoneChat = read.json['chat'] as { messages: { text: string }[]; deleted: string[] };
  expect(phoneChat.messages.map((m) => m.text)).toEqual(['Placeholder second']);
  expect(phoneChat.deleted).toEqual([sent[0]]);

  // The phone deletes its own: gone from the window too; another time, it is no longer there.
  const own = chatDeletePath(sent[1] ?? '');
  expect((await apiCall(port, own, { method: 'POST', token, body: {} })).status).toBe(200);
  await expect(messages).toHaveCount(0);
  expect((await apiCall(port, own, { method: 'POST', token, body: {} })).status).toBe(404);

  // Chat logs (Pro Mode): opens the logs' folder.
  await section(win).getByTestId('chat-open-logs').click();
  await expect
    .poll(() => logLines(userData).some((l) => l.includes('Chat: would open the chat logs’ folder')))
    .toBe(true);
  await app.close();

  // The day's chat log keeps both messages, and who deleted each; Drashti's own log has no word or name of them.
  const folder = join(userData, 'chat', 'logs');
  const days = readdirSync(folder).filter((n) => n.endsWith('.txt'));
  expect(days).toHaveLength(1);
  const text = readFileSync(join(folder, days[0] ?? ''), 'utf8');
  expect(text).toMatch(/^Drashti chat log, /u);
  expect(text).toContain('  Placeholder Sender: Placeholder first\n');
  expect(text).toContain('  Placeholder Sender: Placeholder second\n');
  expect(text).toMatch(
    / {2}Operator deleted Placeholder Sender’s message of [\d:]+ \(“Placeholder first”\)\n/u,
  );
  expect(text).toMatch(/ {2}Placeholder Sender deleted their message of [\d:]+ \(“Placeholder second”\)\n/u);
  for (const line of logLines(userData)) {
    expect(line).not.toContain('Placeholder first');
    expect(line).not.toContain('Placeholder second');
    expect(line).not.toContain('Placeholder Sender');
  }
});

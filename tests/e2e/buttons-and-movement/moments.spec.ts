import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { CHAT_API } from '../../../src/shared/phones/chat';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { cardsShow, catchAt, letGo } from '../every-colour/cards';
import { apiCall, connectStages, NETWORK_ENV, networkOn, pairToken } from '../helpers/shows/devices';
import {
  chooseMenuItem,
  closeLibrary,
  letTimePass,
  openLibrary,
  openSection,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { engineState, goLive as goLiveAt, makeSlides } from '../helpers/shows/placeholder-slides';
import { allReady } from '../helpers/shows/ready-facts';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Small answers from the owner's recordings of 25 Dec (alpha.31), in the real window: what was sent flies off, Ready?
 * prints its slip, a dropdown opens in its own key. Each is caught half-way and then left to end: nothing of it may stay in
 * the page, and nothing of it is there while anything is live. Placeholder content only.
 */
const PLANE = "[data-answer-layer='plane']";

async function start() {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively', ...NETWORK_ENV });
  await cardsShow(win);
  await quiet(win);
  return { app, win };
}
/** Such a movement waits until the show has been quiet for 800 ms (ui/movement/motion.ts QUIET_MS). */
const quiet = (win: Page) => letTimePass(win, 1000, 'the show is quiet');
const goLive = (win: Page) =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const show = (await d.library.listPresentations())[0];
    if (show) await d.engine.dispatch({ type: 'goLive', presentationId: show.id, slideIndex: 0 });
  });
/** Whether anything `what` names was in the page while `act` was done and a little after. */
async function seenDuring(win: Page, what: string, act: () => Promise<unknown>): Promise<boolean> {
  await win.evaluate((selector) => {
    const at = globalThis as { seen?: boolean; watch?: MutationObserver };
    at.seen = false;
    at.watch = new MutationObserver(() => {
      if (document.querySelector(selector)) at.seen = true;
    });
    at.watch.observe(document.body, { attributes: true, childList: true, subtree: true });
  }, what);
  await act();
  await letTimePass(win, 300, 'longer than it takes to begin');
  return win.evaluate(() => {
    const at = globalThis as { seen?: boolean; watch?: MutationObserver };
    at.watch?.disconnect();
    return at.seen ?? false;
  });
}
const middleOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('it has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test('a chat message flies off from Send to its place in the chat, and only then says Sent', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    await openSection(win, 'chat');
    const chat = win.getByTestId('section-chat');
    const send = chat.getByTestId('chat-send');
    const say = async (words: string) => {
      await chat.getByRole('textbox').fill(words);
      await send.click();
    };
    await quiet(win);
    const wide = (await send.boundingBox())?.width;
    const caught = catchAt(win, 280, PLANE);
    await say('Placeholder first message');
    // The plane, and the dots behind it.
    expect(await caught).toBe(2);
    const sent = chat.getByTestId('chat-message').filter({ hasText: 'Placeholder first message' });
    await expect(sent).toHaveCount(1);
    await expect(send).toHaveText('Sent');
    // It keeps its size, so nothing beside it moves, and no face of the Send lies under its new words.
    await expect(send.locator('[data-answer-face]')).toHaveCount(0);
    expect((await send.boundingBox())?.width).toBe(wide);
    const [from, plane, to] = [
      await middleOf(send),
      await middleOf(win.locator(`${PLANE} > svg`).last()),
      await middleOf(sent),
    ];
    expect(plane.y).toBeLessThan(from.y);
    expect(Math.abs(plane.x - to.x)).toBeLessThan(Math.abs(from.x - to.x) + 1);
    expect(await win.locator(PLANE).evaluate((node) => (node as HTMLElement).inert)).toBe(true);
    await letGo(win);
    await expect(win.locator(PLANE)).toHaveCount(0);
    await expect(send).toHaveText('Send');
    // More to say, and it is a Send at once.
    await say('Placeholder second message');
    await expect(send).toHaveText('Sent');
    await chat.getByRole('textbox').fill('Placeholder third');
    await expect(send).toHaveText('Send');
    await expect(send).toBeEnabled();
    await chat.getByRole('textbox').fill('');
    // By the keyboard, and with anything live, nothing flies: it says Sent, and no more.
    await quiet(win);
    expect(
      await seenDuring(win, PLANE, async () => {
        await chat.getByRole('textbox').fill('Placeholder by key');
        await win.keyboard.press('Enter');
        await expect(send).toHaveText('Sent');
      }),
      'by key',
    ).toBe(false);
    await goLive(win);
    await quiet(win);
    expect(await seenDuring(win, PLANE, () => say('Placeholder while live')), 'live').toBe(false);
    await expect(send).toHaveText('Sent');
  } finally {
    await app.close();
  }
});

test('a test that no one answers turns back, its reason stands there, and it never says Sent', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  let answer = 500;
  const server = createServer((request, response) => {
    request.resume();
    response.writeHead(answer).end();
  });
  await new Promise<void>((there) => server.listen(0, '127.0.0.1', there));
  try {
    const { port } = server.address() as AddressInfo;
    await chooseMenuItem(app, 'events-out');
    const dialog = win.getByTestId('events-dialog');
    await dialog.getByTestId('events-url').fill(`http://127.0.0.1:${String(port)}/placeholder`);
    await dialog.getByTestId('events-add').click();
    const key = dialog.getByTestId('events-test-0');
    await expect(key).toHaveText('Send a test');
    await quiet(win);
    const caught = catchAt(win, 200, PLANE);
    const seen = seenDuring(win, "[data-send='sent']", async () => {
      await key.click();
      await caught;
      await letGo(win);
    });
    expect(await seen).toBe(false);
    await expect(dialog.getByTestId('events-test-result-0')).toContainText('500');
    await expect(key).toHaveText('Send a test');
    await expect(win.locator(PLANE)).toHaveCount(0);
    answer = 204;
    await key.click();
    await expect(key).toHaveText('Sent');
    await expect(dialog.getByTestId('events-test-result-0')).toContainText('204');
    await expect(key).toHaveText('Send a test');
  } finally {
    await app.close();
    server.close();
  }
});

test('a message for the hall is up first, then a plane goes to where Messages says so; with anything live nothing flies', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.messages.create({
        name: 'Placeholder notice',
        template: 'Placeholder words for the hall',
        fields: {},
      }),
    );
    await openSection(win, 'messages');
    const row = win.getByTestId('message-row').filter({ hasText: 'Placeholder notice' });
    const show = row.getByRole('button', { name: 'Show', exact: true });
    await quiet(win);
    const place = await show.boundingBox();
    const caught = catchAt(win, 250, PLANE);
    await show.click();
    // The plane alone: its way is over the message's words.
    expect(await caught).toBe(1);
    const up = () =>
      win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.messages.length,
      );
    expect(await up()).toBe(1);
    // The control itself has not moved, and nothing on it does.
    const update = row.getByRole('button', { name: 'Update', exact: true });
    expect(await update.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
    expect((await update.boundingBox())?.x).toBe(place?.x);
    await letGo(win);
    await expect(win.locator(PLANE)).toHaveCount(0);
    await row.getByRole('button', { name: 'Take off', exact: true }).click();
    await expect.poll(up).toBe(0);
    await goLive(win);
    await quiet(win);
    expect(await seenDuring(win, PLANE, () => show.click()), 'live').toBe(false);
    expect(await up()).toBe(1);
  } finally {
    await app.close();
  }
});

test('Ready? prints its slip out of its slot, all of it in the page from the first moment, and a press puts it in place', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    await chooseMenuItem(app, 'tools-ready');
    const dialog = win.getByTestId('ready-dialog');
    const again = dialog.getByTestId('ready-again');
    await expect(again).toHaveText('Check again');
    await letGo(win);
    const paper = dialog.locator('[data-slip-paper]');
    const rest = await paper.boundingBox();
    await quiet(win);
    const caught = catchAt(win, 300, '[data-slip-paper]');
    await again.click();
    expect(await caught).toBeGreaterThan(0);
    const out = await paper.boundingBox();
    expect(out?.y).toBeLessThan((rest?.y ?? 0) - 20);
    expect(out?.height).toBe(rest?.height);
    await expect(dialog.getByTestId('ready-lines').getByRole('listitem')).toHaveCount(8);
    await expect(dialog.getByTestId('ready-count')).toHaveText(/^\d of 8 ready$/u);
    // A press on it, and it is where it belongs.
    await paper.dispatchEvent('pointerdown');
    expect((await paper.boundingBox())?.y).toBe(rest?.y);
    expect(await paper.evaluate((node) => node.getAnimations().length)).toBe(0);
    // What needs a look stands first; the stamp is only for a sabha where nothing does.
    const colours = await dialog
      .getByTestId('ready-lines')
      .getByRole('listitem')
      .evaluateAll((lines) => lines.map((line) => line.getAttribute('data-ready')));
    expect(colours).toEqual([...colours].sort());
    const stamp = dialog.getByTestId('ready-stamp');
    await expect(stamp).toHaveCount(colours.includes('amber') ? 0 : 1);
    await allReady(app);
    await quiet(win);
    const stamped = catchAt(win, 880, '[data-slip-stamp]');
    await again.click();
    expect(await stamped).toBeGreaterThan(0);
    expect(await stamp.evaluate((node) => Number(getComputedStyle(node).scale))).toBeGreaterThan(1);
    await expect(dialog.getByTestId('ready-count')).toHaveText('8 of 8 ready');
    await letGo(win);
    await expect(stamp).toHaveCSS('opacity', '1');
    await goLive(win);
    await quiet(win);
    await again.click();
    await expect(again).toHaveText('Check again');
    expect(await paper.evaluate((node) => node.getAnimations().length), 'live').toBe(0);
  } finally {
    await app.close();
  }
});

/** A timer of the test's own, and how it looks for the audience: a dialog with short dropdowns and a long one. */
async function openTimerLook(win: Page): Promise<Locator> {
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder timer',
      kind: 'countdown',
      durationMs: 60_000,
      targetTime: null,
      allowsOverrun: false,
    }),
  );
  await openSection(win, 'timers');
  await win
    .getByTestId('timers')
    .getByTestId('timer-row')
    .filter({ hasText: 'Placeholder timer' })
    .getByRole('button', { name: 'How it looks for the audience…' })
    .click();
  return win.getByTestId('timer-look');
}

/** The mouse comes to it, as it does before any press: the code of its choices is read then. */
async function comeTo(win: Page, key: Locator): Promise<void> {
  await key.scrollIntoViewIfNeeded();
  await key.hover();
  await letTimePass(win, 300, 'its code is read as the mouse comes');
}

test('a dropdown of a few choices opens in its own key and is a key again; a long one has a search line', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    const look = await openTimerLook(win);
    const left = look.getByRole('combobox', { name: 'Time left' });
    await comeTo(win, left);
    await letGo(win);
    const key = await left.boundingBox();
    const caught = catchAt(win, 90, '[data-choices-here]');
    await left.click();
    expect(await caught).toBeGreaterThan(0);
    const row = win.getByTestId('choices-row');
    await letGo(win);
    const open = await row.boundingBox();
    if (!key || !open) throw new Error('no row');
    // On whole pixels over the key.
    expect(Math.abs(open.y - key.y)).toBeLessThan(1);
    expect(open.y + open.height).toBeGreaterThanOrEqual(key.y + key.height);
    expect(open.height - key.height).toBeLessThan(2);
    await expect(row.getByRole('radio')).toHaveText(['A ring', 'A bar', 'Neither']);
    await expectNoSeriousA11yIssues(win, 'choices in their key', '[data-testid="timer-look"]');
    await row.getByRole('radio', { name: 'A bar' }).click();
    // Chosen at once; the row goes in its own time.
    await expect(left).toHaveValue('bar');
    await expect(row).toHaveCount(0);
    await expect(left).toBeFocused();
    // Esc closes the row alone, and a press elsewhere does what it is for.
    await left.click();
    await expect(row).toBeVisible();
    await win.keyboard.press('Escape');
    await expect(row).toHaveCount(0);
    await expect(look).toBeVisible();

    const font = look.getByRole('combobox', { name: 'Font' });
    await font.scrollIntoViewIfNeeded();
    await font.click();
    const list = win.getByTestId('choices-list');
    const search = list.getByRole('combobox');
    await expect(search).toBeFocused();
    await expect(list.getByRole('option')).toHaveCount(await font.locator('option').count());
    await letGo(win);
    await expectNoSeriousA11yIssues(win, 'a long list', '[data-testid="timer-look"]');
    await search.fill('sans guj');
    await expect(list.getByRole('option')).toHaveText(['Noto Sans Gujarati']);
    await win.keyboard.press('Enter');
    await expect(list).toHaveCount(0);
    await expect(font).toHaveValue('Noto Sans Gujarati');
    await font.click();
    await search.fill('zzz');
    await expect(list.getByRole('status')).toContainText('zzz');
    await win.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await expect(look).toBeVisible();
  } finally {
    await app.close();
  }
});

test('a clicker’s Next and Back go on while a dropdown is open, and one press on Next closes it and is Next', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    const slides = await makeSlides(
      win,
      'Placeholder keys',
      Array.from({ length: 6 }, (_, i) => ({ words: `Placeholder words ${String(i + 1)}` })),
      { kind: 'cut', durationMs: 0 },
    );
    const up = async () => {
      const { slide } = (await engineState(win)).layers;
      return slide?.presentationId === slides ? slide.slideIndex : null;
    };
    // In the smallest window there is no room for the row, and the system's own list opens.
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    // Open in the window too: Next is the next of what is open there.
    const sheet = await openLibrary(win);
    await sheet.getByTestId('presentation-row').filter({ hasText: 'Placeholder keys' }).click();
    await closeLibrary(win);
    await openSection(win, 'stage');
    const size = win.getByRole('combobox', { name: 'Size of the stage message' });
    const row = win.getByTestId('choices-row');
    const list = win.getByTestId('choices-list');
    await comeTo(win, size);
    await size.click();
    await expect(row).toBeVisible();
    await letGo(win);
    await win.keyboard.press('Escape');
    await expect(row).toHaveCount(0);

    await goLiveAt(win, slides, 2);
    await expect.poll(up).toBe(2);
    const chosen = await size.inputValue();
    for (const [key, slide] of [
      ['PageDown', 3],
      ['PageUp', 2],
    ] as const) {
      await size.click();
      await expect(row).toBeVisible();
      await win.keyboard.press(key);
      await expect.poll(up, { message: `${key} over a row of choices` }).toBe(slide);
      await expect(size).toHaveValue(chosen);
      if (await row.isVisible()) await win.keyboard.press('Escape');
      await expect(row).toHaveCount(0);
    }
    // Next itself is never held up by an open row: one press closes it and is Next.
    await size.click();
    await expect(row).toBeVisible();
    await win.getByTestId('show-next').click();
    await expect.poll(up).toBe(3);
    await expect(row).toHaveCount(0);

    // Closed, and reached with Tab: the speaker's press is no less the show's.
    await size.focus();
    await win.keyboard.press('Shift+Tab');
    await win.keyboard.press('Tab');
    await expect(size).toBeFocused();
    await win.keyboard.press('PageUp');
    await expect.poll(up, { message: 'PageUp on a closed dropdown' }).toBe(2);
    await win.keyboard.press('PageDown');
    await expect.poll(up, { message: 'PageDown on a closed dropdown' }).toBe(3);
    await expect(size).toHaveValue(chosen);

    // A long one has the keyboard in its search line: a clicker's keys are still the show's.
    const look = await openTimerLook(win);
    const font = look.locator('select[aria-label="Font"]');
    const face = await font.inputValue();
    await font.click();
    await expect(list.getByRole('combobox')).toBeFocused();
    await win.keyboard.press('PageDown');
    await expect.poll(up).toBe(4);
    await win.keyboard.press('PageUp');
    await expect.poll(up).toBe(3);
    await expect(list).toBeVisible();
    await expect(font).toHaveValue(face);
    await win.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('a row of choices that opens at the window’s edge never makes the page wider', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    await setUpScreen(win, 'Main Hall');
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const shows = win.getByTestId('group-role');
    await comeTo(win, shows);
    // Held as it starts, moved the most: the first choice over the key, the row's other end past the window's.
    const caught = catchAt(win, 0, '[data-choices-here]');
    await shows.click();
    expect(await caught).toBeGreaterThan(0);
    const row = await win.getByTestId('choices-row').boundingBox();
    expect((row?.x ?? 0) + (row?.width ?? 0), 'it starts from past the edge').toBeGreaterThan(1280);
    const wider = () =>
      win.evaluate(() => {
        const page = document.scrollingElement;
        return page ? page.scrollWidth - page.clientWidth : -1;
      });
    expect(await wider()).toBe(0);
    await letGo(win);
    await win.getByTestId('choices-row').getByRole('radio', { name: 'Stage', exact: false }).click();
    await expect(shows).toHaveValue('stage');
    await expect(win.getByTestId('choices-row')).toHaveCount(0);
    expect(await wider()).toBe(0);
  } finally {
    await app.close();
  }
});

test('a press on a control that an open dropdown half covers only closes it, and presses nothing under it', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    const look = await openTimerLook(win);
    const row = win.getByTestId('choices-row');
    // "Its colour" looks out from under the row of "Time left"; with "Neither" it is switched off.
    const left = look.getByRole('combobox', { name: 'Time left' });
    const colour = look.locator('input[type="color"]').filter({ visible: true });
    await comeTo(win, left);
    await left.click();
    await row.getByRole('radio', { name: 'A ring' }).click();
    await expect(left).toHaveValue('ring');
    await expect(row).toHaveCount(0);
    await left.click();
    await expect(row).toBeVisible();
    await letGo(win);
    const over = await row.boundingBox();
    const keys = await colour.evaluateAll((all) =>
      all.map((one) => one.getBoundingClientRect().toJSON() as DOMRect),
    );
    const at = keys.findIndex((key) => over && key.top < over.y + over.height && key.bottom > over.y);
    const key = keys[at];
    if (!over || !key) throw new Error('no colour beside it');
    expect(key.left, 'the row lies over a part of it').toBeLessThan(over.x + over.width);
    expect(key.right - 3, 'and its end looks out').toBeGreaterThan(over.x + over.width);
    await colour.nth(at).evaluate((one) => {
      for (const type of ['mousedown', 'mouseup', 'click'])
        one.addEventListener(type, (event) => {
          one.toggleAttribute('data-pressed', true);
          // The computer's own panel of colours stays shut.
          event.preventDefault();
        });
    });
    const press = () => win.mouse.click(key.right - 3, key.top + key.height / 2);
    await press();
    await expect(row).toHaveCount(0);
    await letTimePass(win, 200, 'long enough for a press to be heard');
    await expect(colour.nth(at)).not.toHaveAttribute('data-pressed', '');
    await expect(left).toHaveValue('ring');
    // The next one, at the same place, is the colour's own.
    await press();
    await expect(colour.nth(at)).toHaveAttribute('data-pressed', '');
  } finally {
    await app.close();
  }
});

test('a message pinned to the quick bar rises over the others to the top of Messages, and goes back down', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    await win.evaluate(async () => {
      const { messages } = (globalThis as PageGlobals).drashti;
      for (const name of ['Placeholder A', 'Placeholder B', 'Placeholder C'])
        await messages.create({ name, template: 'Placeholder words', fields: {} });
    });
    await openSection(win, 'messages');
    // The made-up library has a message of its own already.
    const rows = win.getByTestId('message-row').filter({ hasText: /Placeholder [ABC]/u });
    const names = async () =>
      (await rows.allTextContents()).map((words) => /Placeholder ([ABC])/u.exec(words)?.[1] ?? '').join('');
    await expect.poll(names).toBe('ABC');
    const row = rows.filter({ hasText: 'Placeholder C' });
    await quiet(win);
    const caught = catchAt(win, 90, '[data-pin-moves]');
    await row.getByTestId('message-pin').click();
    expect(await caught).toBeGreaterThan(0);
    await expect.poll(names).toBe('CAB');
    const over = await row.evaluate((node) => getComputedStyle(node));
    expect(over.zIndex).toBe('1');
    expect(over.boxShadow).not.toBe('none');
    // It alone moves: the others stand in their new places at once.
    expect(await rows.evaluateAll((all) => all.map((one) => one.getAnimations().length > 0))).toEqual([
      true,
      false,
      false,
    ]);
    await letGo(win);
    await expect(row).toHaveCSS('z-index', 'auto');
    // Back down by the keyboard: there at once, and the key it was pressed on keeps the keyboard.
    await quiet(win);
    await row.getByTestId('message-pin').focus();
    expect(await seenDuring(win, '[data-pin-moves]', () => win.keyboard.press('Enter'))).toBe(false);
    await expect.poll(names).toBe('ABC');
    await expect(row.getByTestId('message-pin')).toBeFocused();
    // With anything live it is there at once too.
    await goLive(win);
    await quiet(win);
    expect(await seenDuring(win, '[data-pin-moves]', () => row.getByTestId('message-pin').click())).toBe(
      false,
    );
    await expect.poll(names).toBe('CAB');
  } finally {
    await app.close();
  }
});

test('a new pairing code’s figures run and stop from left to right, and the code is there to be read from the first moment', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    await networkOn(win);
    await win.getByTestId('open-network').click();
    const panel = win.getByTestId('network-panel');
    await expect(panel.getByTestId('pair-remote')).toBeVisible();
    await letGo(win);
    // What the page says at each frame, from the code's first.
    await win.evaluate(() => {
      const at = globalThis as { codes?: { text: string; runs: number[] }[] };
      at.codes = [];
      const look = () => {
        const code = document.querySelector('[data-testid="pairing-code"]');
        if (code)
          at.codes?.push({
            text: `${code.getAttribute('aria-label') ?? ''}|${code.textContent}`,
            runs: [...code.querySelectorAll('[data-code-cell]')].flatMap((cell, i) =>
              cell.hasAttribute('data-runs') ? [i] : [],
            ),
          });
        if ((at.codes?.length ?? 0) < 60) requestAnimationFrame(look);
      };
      look();
    });
    await panel.getByTestId('pair-remote').click();
    const seen = () =>
      win.evaluate(() => (globalThis as { codes?: { text: string; runs: number[] }[] }).codes ?? []);
    await expect.poll(async () => (await seen()).length).toBe(60);
    const codes = await seen();
    expect(new Set(codes.map(({ text }) => text)).size).toBe(1);
    expect(codes[0]?.text).toMatch(/^(?:\d ){5}\d\|\d{6}$/u);
    expect(codes[0]?.runs.length).toBeGreaterThan(0);
    // Those still running are always the last ones.
    for (const { runs } of codes) expect(runs).toEqual(runs.map((_, i) => 6 - runs.length + i));
    expect(codes.at(-1)?.runs).toEqual([]);
  } finally {
    await app.close();
  }
});

test('connected phones are letters one over the other, which fan out over their names; nothing beside them moves', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  let lines: Awaited<ReturnType<typeof connectStages>> = [];
  try {
    const { port } = await networkOn(win);
    lines = await connectStages(win, port, ['Placeholder door', 'Kitchen', 'Side room', 'Office', 'Mandap']);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await win.getByTestId('open-network').click();
    const panel = win.getByTestId('network-panel');
    const faces = panel.getByTestId('faces');
    const fan = panel.getByTestId('faces-fan');
    await expect(faces.locator('[data-face]')).toHaveText([/^\p{Lu}$/u, /^\p{Lu}$/u, /^\p{Lu}$/u, '+2']);
    await expect(faces).toHaveAccessibleName(/^Connected: (?:[\w ]+, ){4}[\w ]+$/u);
    const places = () =>
      panel.getByTestId('device-row').evaluateAll((all) => all.map((row) => row.getBoundingClientRect().top));
    await faces.scrollIntoViewIfNeeded();
    await letGo(win);
    const before = await places();
    const box = await faces.boundingBox();
    await faces.hover();
    await catchAt(win, 90, "[data-testid='faces-fan']");
    expect(await fan.locator('> span').count()).toBe(5);
    await letGo(win);
    await expect(fan).toContainText('Placeholder door');
    expect(await places()).toEqual(before);
    // With air between it and its row, within its panel's sides and the window, in the smallest window too.
    const open = await fan.boundingBox();
    const card = await faces.locator('xpath=ancestor::section[1]').boundingBox();
    if (!box || !open || !card) throw new Error('no fan');
    expect(open.y + open.height <= box.y - 6 || open.y >= box.y + box.height + 6, 'off its row').toBe(true);
    expect(open.y).toBeGreaterThanOrEqual(0);
    expect(open.y + open.height).toBeLessThanOrEqual(645);
    expect(open.x).toBeGreaterThanOrEqual(card.x - 1);
    expect(open.x + open.width).toBeLessThanOrEqual(card.x + card.width + 1);
    // Going from it puts it away.
    await win.mouse.move(2, 2);
    await expect(fan).toHaveCount(0);
    // By the keyboard it is there at once, and Esc puts it away, not the panel.
    await faces.focus();
    await win.keyboard.press('Enter');
    await expect(fan).toBeVisible();
    expect(await fan.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
    await win.keyboard.press('Escape');
    await expect(fan).toHaveCount(0);
    await expect(panel).toBeVisible();
    // Only pointed at, it goes as a tip does: Esc puts it away, and still does what it does here.
    await panel
      .getByTestId('device-row')
      .first()
      .click({ position: { x: 4, y: 4 } });
    await faces.hover();
    await expect(fan).toBeVisible();
    await win.keyboard.press('Escape');
    await expect(fan).toHaveCount(0);
    await expect(panel).toHaveCount(0);
  } finally {
    for (const line of lines) line.close();
    await app.close();
  }
});

test('what is unread stands on Chat’s key as an envelope; read, it opens as its number goes down, and is gone', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    const { port } = await networkOn(win);
    const token = await pairToken(win, port, 'remote', 'Placeholder phone');
    const say = (path: string, body: object) => apiCall(port, path, { method: 'POST', token, body });
    expect((await say(CHAT_API.name, { name: 'Placeholder sender' })).status).toBe(200);
    const mark = win.getByTestId('tool-status-chat');
    const number = mark.locator('[data-tool-status-badge]');
    for (const n of ['1', '2', '3']) {
      expect((await say(CHAT_API.send, { text: `Placeholder ${n}` })).status).toBe(200);
      await expect(number).toHaveText(n);
    }
    await expect(mark.locator('[data-envelope]')).toBeVisible();
    await expect(mark).not.toHaveAttribute('data-read', '');
    await quiet(win);
    const key = win.getByTestId('tool-rail-chat');
    const { width, height } = (await key.boundingBox()) ?? {};
    await key.click();
    // On the key that was pressed: open, and down to none.
    await expect(mark).toHaveAttribute('data-read', '');
    await expect(number).toHaveText('0');
    expect(await key.boundingBox()).toMatchObject({ width, height });
    await expect(mark).toHaveCount(0);
    // Read by a key press, it is gone at once.
    await key.click();
    expect((await say(CHAT_API.send, { text: 'Placeholder 4' })).status).toBe(200);
    await expect(number).toHaveText('1');
    await key.focus();
    const opened = await seenDuring(win, "[data-testid='tool-status-chat'][data-read]", () =>
      win.keyboard.press('Enter'),
    );
    await expect(win.getByTestId('chat-text')).toHaveCount(4);
    expect(opened).toBe(false);
    await expect(mark).toHaveCount(0);
  } finally {
    await app.close();
  }
});

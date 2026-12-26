import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady, relaunchApp } from '../helpers/helpers';
import { applyRun, launchMotionApp } from '../helpers/operator-motion-native';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';

/*
 * Today (alpha.28 UI pass, P8: operator/today/Today.tsx, today-store.ts): the middle's welcome, in place of Start here.
 * An operator who left off somewhere is greeted as the window opens, with Continue where they left off and their
 * recent playlists; it is simply there (nothing arrives as the window opens), it puts nothing on the screens, Esc or
 * a pick on the left leaves it, and "Drashti" in the top bar brings it back. Placeholder names.
 */

const SABHA = 'Placeholder today sabha';
const YOUTH = 'Placeholder today youth';

/**
 * Continue at the window's size, with a Windows scrollbar's 17 px taken from it (codex-lead's Windows review of P8,
 * 12 Dec): its words keep 12rem, as each first step's do (Session 51), and every part of it stays inside its card,
 * the card inside the middle. Where a bar of its own already takes room, only what a Windows one has more is taken: the
 * same words are asked beside the same bar. What is wrong, in words; none, an empty list.
 */
const continueProblems = (win: Page) =>
  win.getByTestId('today-continue').evaluate((card) => {
    let own = 0;
    for (let el = card.parentElement; el; el = el.parentElement)
      if (/auto|scroll/u.test(getComputedStyle(el).overflowY))
        own += el.offsetWidth - el.clientWidth - 2 * el.clientLeft;
    const SCROLLBAR = Math.max(0, 17 - own);
    const out: string[] = [];
    const c = card.getBoundingClientRect();
    const middle = document.querySelector('[data-testid="column-middle"]')?.getBoundingClientRect();
    if (!middle) return ['no middle'];
    if (c.left < middle.left - 0.5 || c.right > middle.right + 0.5)
      out.push('the card sticks out of the middle');
    const group = card.querySelector('[data-today-words]');
    const words =
      group && getComputedStyle(group).display === 'contents'
        ? group.querySelector('.today-card-name')?.getBoundingClientRect()
        : group?.getBoundingClientRect();
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (!words) return ['no words'];
    if (words.width - SCROLLBAR < 12 * rem - 0.5)
      out.push(`its words have ${String(Math.round(words.width - SCROLLBAR))} px beside a scrollbar`);
    for (const el of card.querySelectorAll('button, p')) {
      const r = el.getBoundingClientRect();
      if (r.left < c.left - 0.5 || r.right > c.right + 0.5)
        out.push(`“${el.textContent.trim()}” sticks out of its card`);
    }
    return out;
  });

/** What is on the screens: the live presentation and slide, and its playlist row. */
const live = (win: Page) =>
  win.evaluate(async () => {
    const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
    return state.live;
  });

test('Today greets an operator with somewhere to continue, simply there; it puts nothing up; Esc and a pick leave it, “Drashti” brings it back', async () => {
  test.setTimeout(120_000);
  const first = await launchApp();
  const win = await operatorPage(first.app);
  await operatorReady(win);
  // A playlist with a presentation, one of its slides put up from it (so Continue has its row and slide), and one more.
  await win.evaluate(
    async ({ sabha, youth }) => {
      const d = (globalThis as PageGlobals).drashti;
      const deck = (await d.library.listPresentations())[0];
      if (!deck) throw new Error('no placeholder presentation');
      const made = await d.playlists.create(sabha, null, false);
      if (!made.ok) throw new Error(made.message);
      const playlistId = made.ids[0] ?? '';
      const added = await d.playlists.addItems(playlistId, null, [
        { kind: 'presentation', presentationId: deck.id },
      ]);
      if (!added.ok) throw new Error(added.message);
      const row = (await d.playlists.items(playlistId))[0];
      if (!row) throw new Error('no row');
      const other = await d.playlists.create(youth, null, false);
      if (!other.ok) throw new Error(other.message);
      await d.engine.dispatch({
        type: 'goLive',
        presentationId: deck.id,
        slideIndex: 1,
        playlist: { playlistId, itemId: row.id },
      });
    },
    { sabha: SABHA, youth: YOUTH },
  );
  await expect
    .poll(() =>
      win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.playlists.today()).continueAt?.slideIndex,
      ),
    )
    .toBe(1);
  await first.app.close();

  // Opened again, nothing on the screens: Today is there as the window opens, with nothing arriving in it.
  const { app } = await relaunchApp(first.userData);
  const again = await operatorPage(app);
  await operatorReady(again);
  const today = again.getByTestId('today');
  await expect(today).toBeVisible();
  await expect(today.getByRole('heading', { level: 2 })).toHaveText('જય સ્વામિનારાયણ');
  expect(
    await today.evaluate((place) =>
      document
        .getAnimations()
        .filter((a) => {
          const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
          if (!(target instanceof Element) || !place.contains(target)) return false;
          // Button hover arrival/departure may change colour under the owner's motion rule; it cannot move Today.
          if (
            a instanceof CSSTransition &&
            target.closest('button') &&
            ['background-color', 'border-color', 'color'].includes(a.transitionProperty)
          )
            return false;
          return true;
        })
        .map((a) => ({
          state: a.playState,
          node:
            a.effect instanceof KeyframeEffect && a.effect.target instanceof Element
              ? a.effect.target.outerHTML.slice(0, 450)
              : '',
          frames: a.effect instanceof KeyframeEffect ? a.effect.getKeyframes() : [],
        })),
    ),
  ).toHaveLength(0);
  const card = today.getByTestId('today-continue');
  await expect(card).toContainText(SABHA);
  await expect(card.getByTestId('today-open-at')).toHaveText('Open at slide 2');
  await expect(today.getByTestId('today-recent').filter({ hasText: YOUTH })).toBeVisible();
  // It covers what the library chose as the window opened, so its footer line says how to leave it.
  await expect(today.locator('[data-today-foot]')).toBeVisible();
  expect((await live(again)).presentationId).toBeNull();

  // Open at slide 2: the playlist open with that slide in sight, and nothing put up.
  await card.getByTestId('today-open-at').click();
  await expect(today).toHaveCount(0);
  await expect(again.getByTestId('open-playlist')).toContainText(SABHA);
  await expect(again.locator('[data-testid="slide-thumb"][data-index="1"]')).toBeInViewport();
  expect((await live(again)).presentationId).toBeNull();

  // "Drashti" comes back to Today, over what is open; Esc goes back to it.
  await again.getByTestId('drashti-home').click();
  await expect(today).toBeVisible();
  await expect(today.locator('[data-today-foot]')).toBeVisible();
  await again.keyboard.press('Escape');
  await expect(today).toHaveCount(0);
  await expect(again.getByTestId('open-playlist')).toContainText(SABHA);

  // A pick on the left leaves it too: that playlist opens.
  await again.getByTestId('drashti-home').click();
  await expect(today).toBeVisible();
  await again.getByTestId('playlist-node').filter({ hasText: YOUTH }).click();
  await expect(today).toHaveCount(0);
  await expect(again.getByTestId('open-playlist')).toContainText(YOUTH);
  expect((await live(again)).presentationId).toBeNull();

  // The way back is on "Drashti", which shows at every width (only દૃષ્ટિ beside it gives way in a narrow window):
  // the same button, name and action at 1024 × 645 and 1280 × 720, by the pointer and by the keyboard.
  for (const size of [CI_WINDOW, { width: 1280, height: 720 }]) {
    const where = `${String(size.width)} × ${String(size.height)}`;
    await sizeOperatorWindow(app, again, size);
    const home = again.getByTestId('app-header').getByRole('heading', { level: 1 }).getByRole('button', {
      name: 'Drashti',
      exact: true,
    });
    await expect(home, `the way back at ${where}`).toBeVisible();
    await expect(home).toHaveAttribute('data-testid', 'drashti-home');
    await home.click();
    await expect(today, `Today from “Drashti” at ${where}`).toBeVisible();
    await again.keyboard.press('Escape');
    await expect(today).toHaveCount(0);
    await home.focus();
    await again.keyboard.press('Enter');
    await expect(today, `Today from “Drashti” by the keyboard at ${where}`).toBeVisible();
    await again.keyboard.press('Escape');
    await expect(today).toHaveCount(0);
  }

  // Continue leaves the same scrollbar/word room at both windows in both approved light/dark paints; runtime Saral replaces the retired Ek axis.
  await again.getByTestId('drashti-home').click();
  await expect(today.getByTestId('today-continue')).toBeVisible();
  for (const size of [CI_WINDOW, { width: 1280, height: 720 }]) {
    await sizeOperatorWindow(app, again, size);
    for (const appearance of [DEFAULT_DARK, DEFAULT_LIGHT]) {
      expect(
        await again.evaluate(
          (id) => (globalThis as PageGlobals).drashti.appearance.choose(id),
          appearance.id,
        ),
      ).toEqual({ ok: true });
      await expect(again.locator('html')).toHaveAttribute('data-layout', 'saral');
      await expect
        .poll(() => continueProblems(again), {
          message: `Continue at ${String(size.width)} × ${String(size.height)} in ${appearance.name}`,
        })
        .toEqual([]);
    }
  }
  await app.close();
});

/*
 * alpha.31: a long deck is read, then drawn thirty slides at once and the rest a few a turn, all of them after its row.
 * "Open at slide 50" stopped at the row, so the deck's first slides stood there and slide 50 far under them.
 */
test('Today’s “Open at slide 50” brings slide 50 of a 60-slide deck into sight in a window just opened, and puts nothing up', async () => {
  test.setTimeout(120_000);
  const first = await launchApp();
  const win = await operatorPage(first.app);
  await operatorReady(win);
  await win.evaluate(async (sabha) => {
    const d = (globalThis as PageGlobals).drashti;
    const words = Array.from({ length: 60 }, (_, i) => `Placeholder line ${String(i + 1)}`);
    const deck = await d.library.newFromWords('Placeholder long deck', words.join('\n\n'));
    if (!deck.ok) throw new Error(deck.message);
    const long = (await d.library.listPresentations()).find((p) => p.name === 'Placeholder long deck');
    if (!long) throw new Error('no long deck');
    const made = await d.playlists.create(sabha, null, false);
    if (!made.ok) throw new Error(made.message);
    const playlistId = made.ids[0] ?? '';
    const added = await d.playlists.addItems(playlistId, null, [
      { kind: 'presentation', presentationId: long.id },
    ]);
    if (!added.ok) throw new Error(added.message);
    const row = (await d.playlists.items(playlistId))[0];
    if (!row) throw new Error('no row');
    await d.engine.dispatch({
      type: 'goLive',
      presentationId: long.id,
      slideIndex: 49,
      playlist: { playlistId, itemId: row.id },
    });
  }, SABHA);
  await expect
    .poll(() =>
      win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.playlists.today()).continueAt?.slideIndex,
      ),
    )
    .toBe(49);
  await first.app.close();

  const { app } = await relaunchApp(first.userData);
  const again = await operatorPage(app);
  await operatorReady(again);
  const open = again.getByTestId('today-continue').getByTestId('today-open-at');
  await expect(open).toHaveText('Open at slide 50');
  await open.click();
  await expect(again.getByTestId('open-playlist')).toContainText(SABHA);
  // All of the deck is drawn, and slide 50 stays whole in sight.
  await expect(again.getByTestId('open-playlist').getByTestId('slide-thumb')).toHaveCount(60);
  await expect(again.locator('[data-testid="slide-thumb"][data-index="49"]')).toBeInViewport({ ratio: 1 });
  expect((await live(again)).presentationId).toBeNull();
  await app.close();
});

/** The four widths an operator's window is judged at (alpha.31), the first two with a small laptop's height. */
const WIDTHS31 = [
  { width: 1024, height: 700 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;
/** Today with a Gujarati playlist to continue: a presentation of the placeholders', its second slide the last put up. */
async function todayToContinue31(win: Page, name: string): Promise<void> {
  await win.evaluate(async (called) => {
    const d = (globalThis as PageGlobals).drashti;
    const deck = (await d.library.listPresentations())[0];
    if (!deck) throw new Error('no placeholder presentation');
    const made = await d.playlists.create(called, null, false);
    if (!made.ok) throw new Error(made.message);
    const playlistId = made.ids[0] ?? '';
    await d.playlists.addItems(playlistId, null, [{ kind: 'presentation', presentationId: deck.id }]);
    const row = (await d.playlists.items(playlistId))[0];
    if (!row) throw new Error('no row');
    await d.engine.dispatch({
      type: 'goLive',
      presentationId: deck.id,
      slideIndex: 1,
      playlist: { playlistId, itemId: row.id },
    });
    await d.engine.dispatch({ type: 'clearAll' });
  }, name);
  await win.getByTestId('drashti-home').click();
  await expect(win.getByTestId('today-continue')).toContainText(name);
}
/** At each width, and at 125 % and 150 % text: what `problems` says is wrong there, in words. */
async function atEveryWidth31(
  app: Awaited<ReturnType<typeof launchApp>>['app'],
  win: Page,
  problems: () => Promise<string[]>,
): Promise<void> {
  for (const size of WIDTHS31) {
    await sizeOperatorWindow(app, win, size);
    for (const text of ['100%', '125%', '150%']) {
      await win.evaluate((percent) => {
        document.documentElement.style.fontSize = percent;
      }, text);
      await expect
        .poll(problems, { message: `Today ${String(size.width)} px wide, text at ${text}` })
        .toEqual([]);
    }
    await win.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  }
}

test('the Gujarati greeting is the largest thing on Today, one whole line at every width and at larger text', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await todayToContinue31(win, 'રવિવારની સભા');
  await atEveryWidth31(app, win, () =>
    win.getByTestId('today').evaluate((place) => {
      const out: string[] = [];
      const greeting = place.querySelector<HTMLElement>('[data-today-greeting]');
      const today = place.querySelector('[data-today]');
      if (!greeting || !today) return ['no greeting'];
      const words = document.createRange();
      words.selectNodeContents(greeting);
      const lines = [...words.getClientRects()].filter((r) => r.width > 0);
      const style = getComputedStyle(today);
      const room = today.getBoundingClientRect();
      const [left, right] = [
        room.left + Number.parseFloat(style.paddingLeft),
        room.right - Number.parseFloat(style.paddingRight),
      ];
      const size = Number.parseFloat(getComputedStyle(greeting).fontSize);
      if (new Set(lines.map((r) => Math.round(r.top))).size !== 1) out.push('it is not one line');
      for (const r of lines)
        if (r.left < left - 0.5 || r.right > right + 0.5) out.push('it sticks out of the middle');
      // Its paint is cut at its box: the box holds the tallest letter and the lowest mark.
      const pen = document.createElement('canvas').getContext('2d');
      if (!pen) return ['no pen'];
      const face = getComputedStyle(greeting);
      pen.font = `${face.fontWeight} ${face.fontSize} ${face.fontFamily}`;
      const ink = pen.measureText(greeting.textContent);
      const box = greeting.getBoundingClientRect();
      const line = lines[0];
      if (!line) return ['no words'];
      const base = line.top + (line.height - ink.fontBoundingBoxDescent + ink.fontBoundingBoxAscent) / 2;
      if (base - ink.actualBoundingBoxAscent < box.top || base + ink.actualBoundingBoxDescent > box.bottom)
        out.push('a mark over or under the line is cut off');
      for (const el of place.querySelectorAll('[data-today] *'))
        if (
          !greeting.contains(el) &&
          !el.closest('[data-today-thumb], [data-card-fan]') &&
          Number.parseFloat(getComputedStyle(el).fontSize) * 1.5 > size
        )
          out.push(`“${el.textContent.trim().slice(0, 30)}” is nearly as large`);
      return out;
    }),
  );
  await app.close();
});

test('“Good evening.” stays whole beside a calendar’s long day, at every width and at larger text', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await todayToContinue31(win, 'Placeholder today sabha');
  const word = { gu: 'નમૂનો', en: 'Placeholder' };
  const now = new Date();
  // Today's and its neighbours': the day may turn, or be another in UTC.
  const days = [-1, 0, 1].map((by) => {
    const day = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + by));
    return {
      date: day.toISOString().slice(0, 10),
      samvat: 1001,
      month: word,
      paksha: word,
      tithi: word,
      festivals: [],
    };
  });
  const file = test.info().outputPath('placeholder-calendar.json');
  writeFileSync(
    file,
    JSON.stringify({ format: 'drashti-calendar', version: 1, name: 'Placeholder calendar', days }),
  );
  await importAndGetIds(win, [file]);
  await expect(win.getByTestId('today').locator('.today-samvat')).toContainText('Placeholder Placeholder');
  await atEveryWidth31(app, win, () =>
    win.getByTestId('today').evaluate((place) => {
      const line = place.querySelector('.today-line');
      const day = place.querySelector('.today-date');
      if (!line || !day) return ['no first line'];
      const [box, before] = [line.getBoundingClientRect(), day.getBoundingClientRect()];
      const words = document.createRange();
      words.selectNodeContents(line);
      const drawn = [...words.getClientRects()].filter((r) => r.width > 0);
      const out = new Set<string>();
      const rows = new Set(drawn.map((r) => Math.round(r.top))).size;
      if (rows > (document.documentElement.style.fontSize === '100%' ? 1 : 2)) out.add('it is broken up');
      if (drawn.some((r) => r.right > box.right + 1)) out.add('it sticks out of its place');
      if (box.right > place.getBoundingClientRect().right) out.add('it sticks out of the middle');
      if (before.right > box.left) out.add('the day lies over it');
      return [...out];
    }),
  );
  await app.close();
});

test('Continue’s picture fills its card to the edges, its words and buttons stand clear of it, and Today fits 1280 × 720', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await todayToContinue31(win, 'રવિવારની સભા');
  await expect(win.locator('[data-today-thumb="card"][data-picture]')).toBeVisible();
  await atEveryWidth31(app, win, () =>
    win.getByTestId('today-continue').evaluate((card) => {
      const out: string[] = [];
      const thumb = card.querySelector('[data-today-thumb="card"]');
      const name = card.querySelector('.today-card-name');
      if (!thumb || !name) return ['no picture or no name'];
      const [c, p] = [card.getBoundingClientRect(), thumb.getBoundingClientRect()];
      const buttons = [...card.querySelectorAll('button')].map((button) => ({
        words: button.textContent.trim(),
        box: button.getBoundingClientRect(),
      }));
      const same = (a: number, b: number) => Math.abs(a - b) <= 1;
      if (!same(p.left, c.left) || !same(p.top, c.top)) out.push('a frame at the card’s left or top');
      // To its foot too, or, where the buttons have a row of their own, down to them.
      const own = buttons.some(({ box }) => box.left < p.right - 1);
      if (!own && !same(p.bottom, c.bottom)) out.push('a frame at the card’s foot');
      for (const { words, box } of buttons) {
        if (box.right > c.right || box.bottom > c.bottom) out.push(`“${words}” sticks out`);
        if (own && box.top < p.bottom - 1) out.push(`“${words}” lies on the picture`);
      }
      // The words begin where the picture has melted into the ground: its last tenth is all but gone.
      for (const line of card.querySelectorAll('p')) {
        const words = document.createRange();
        words.selectNodeContents(line);
        const r = words.getBoundingClientRect();
        const beside = r.top < p.bottom - 1;
        if (beside && r.left < p.left + p.width * 0.93) out.push('its words lie on the picture');
        if (r.right > c.right) out.push('its words stick out');
      }
      return out;
    }),
  );
  await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
  // No scrolling, with 8 px to spare; and there the buttons stand beside the picture (the lead's choice, 23 Dec).
  await expect
    .poll(() =>
      win.getByTestId('today').evaluate((place) => {
        const today = place.querySelector('[data-today]')?.getBoundingClientRect().height ?? Infinity;
        return place.clientHeight - today;
      }),
    )
    .toBeGreaterThanOrEqual(8);
  const picture = await win.locator('[data-today-thumb="card"]').boundingBox();
  const open = await win.getByTestId('today-open').boundingBox();
  if (!picture || !open) throw new Error('no picture or no button');
  expect(open.x).toBeGreaterThanOrEqual(picture.x + picture.width - 1);
  await app.close();
});

test('a light in the greeting’s metal lies under the mouse, goes back as it leaves, and is still while something is live', async () => {
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp();
  await applyRun(win, { label: 'Bold', saved: 'lively', systemReduced: false });
  await todayToContinue31(win, 'રવિવારની સભા');
  const greeting = win.locator('[data-today-greeting]');
  // Its words have unfolded: the plain line is back.
  await expect(greeting.locator('.word31')).toHaveCount(0);
  const seen = () =>
    greeting.evaluate((words) => {
      const box = words.getBoundingClientRect();
      const style = getComputedStyle(words);
      return {
        lit: words.hasAttribute('data-lit31'),
        moved: Number.parseFloat(style.backgroundPositionX) / Number.parseFloat(style.fontSize),
        letters: [words.innerHTML, box.left, box.top, box.width, box.height],
      };
    });
  const still = await seen();
  expect(still).toMatchObject({ lit: false, moved: 0 });
  const box = await greeting.boundingBox();
  if (!box) throw new Error('no greeting');
  /** The mouse a third of the way along the words, a pixel to and fro: a flourish waits until the show has been quiet. */
  let step = 0;
  const point = () => win.mouse.move(box.x + box.width / 3 + (step++ % 2), box.y + box.height / 2);
  const away = () => win.mouse.move(box.x + box.width / 2, box.y + box.height + 260);
  const lit = async () => {
    await point();
    return (await seen()).lit;
  };
  await expect.poll(lit, { timeout: 20_000 }).toBe(true);
  await expect.poll(async () => Math.abs((await seen()).moved)).toBeGreaterThan(0.5);
  expect((await seen()).letters).toEqual(still.letters);
  await away();
  await expect.poll(seen).toEqual(still);

  await expect.poll(lit, { timeout: 20_000 }).toBe(true);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const deck = (await d.library.listPresentations())[0];
    await d.engine.dispatch({ type: 'goLive', presentationId: deck?.id ?? '', slideIndex: 0 });
  });
  await expect.poll(async () => (await seen()).lit).toBe(false);
  for (let i = 0; i < 6; i++) expect(await lit()).toBe(false);
  await expect.poll(async () => (await seen()).moved).toBe(0);
  await app.close();
});

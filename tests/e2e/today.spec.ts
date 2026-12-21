import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady, relaunchApp } from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';
import { DEFAULT_DARK, DEFAULT_LIGHT } from './approved-appearance-axis';

/*
 * Today (alpha.28 UI pass, P8: operator/Today.tsx, today-store.ts): the middle's welcome, in place of Start here.
 * An operator who left off somewhere is greeted as the window opens, with Continue where they left off and their
 * recent playlists; it is simply there (nothing arrives as the window opens), it puts nothing on the screens, Esc or
 * a pick on the left leaves it, and "Drashti" in the top bar brings it back. Placeholder names.
 */

const SABHA = 'Placeholder today sabha';
const YOUTH = 'Placeholder today youth';

/**
 * Continue at the window's size, with a Windows scrollbar's 17 px taken from it (codex-lead's Windows review of P8,
 * 12 Dec): its words keep 12rem, as each first step's do (Session 51), and every part of it stays inside its card,
 * the card inside the middle. What is wrong, in words; none, an empty list.
 */
const continueProblems = (win: Page) =>
  win.getByTestId('today-continue').evaluate((card) => {
    const SCROLLBAR = 17;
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

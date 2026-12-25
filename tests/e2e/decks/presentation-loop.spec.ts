import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTestPptx, type TestPptxShow } from '../../../src/main/import/testing/make-pptx';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * A presentation that loops (alpha.27, the owner's "loop continuously until Esc", as PowerPoint's Set Up Slide Show
 * has it). A PowerPoint deck set to Loop continuously comes in looping; after its last slide its first comes up again,
 * by Next and by its slides' own time, never on to the next playlist item, and up next at its last slide is its
 * first. A deck that does not loop goes on to the next item as before. Placeholder decks made in the test.
 */

const snapshot = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** LIVE's presentation and slide, and what Next shows next (its presentation, slide and item). */
async function where(win: Page) {
  const state = await snapshot(win);
  const next = state.next?.kind === 'slide' ? state.next : null;
  return {
    presentation: state.live.presentationId,
    slide: state.live.slideIndex,
    next: next ? { presentation: next.presentationId, slide: next.slideIndex, item: next.itemId } : null,
  };
}

const next = (win: Page) =>
  win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'next' });
  });

/** A deck of three placeholder slides, each `advanceMs` long in its slide show when given, its show as `show` says. */
function deck(dir: string, name: string, show: TestPptxShow | undefined, advanceMs?: number): string {
  const path = join(dir, `${name}.pptx`);
  const slide = (text: string, color: string) => ({
    text,
    color,
    ...(advanceMs === undefined ? {} : { advanceMs }),
  });
  writeFileSync(
    path,
    makeTestPptx(
      [slide(`${name} one`, '1E3A8A'), slide(`${name} two`, '7F1D1D'), slide(`${name} three`, '14532D')],
      '16:9',
      show,
    ),
  );
  return path;
}

test('a deck set to loop goes round by Next and shows its first slide up next at its last; one that does not goes on', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-loop-'));
  const [looping = '', plain = '', after = ''] = await importAndGetIds(win, [
    deck(dir, 'Placeholder looping', { loop: true }),
    deck(dir, 'Placeholder plain', undefined),
    deck(dir, 'Placeholder after', undefined),
  ]);
  for (const id of [looping, plain, after]) expect(id).not.toBe('');
  const { playlistId, items } = await win.evaluate(
    async (ids) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create('Placeholder loop service', null, false);
      if (!made.ok) throw new Error(made.message);
      const id = made.ids[0] ?? '';
      const added = await d.playlists.addItems(
        id,
        null,
        ids.map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
      );
      if (!added.ok) throw new Error(added.message);
      return { playlistId: id, items: (await d.playlists.items(id)).map((i) => i.id) };
    },
    [looping, plain, after],
  );
  const [loopItem = '', plainItem = '', afterItem = ''] = items;

  // The looping deck, from its item: Next to its last slide, whose up next is its first.
  await win.evaluate(
    async ({ pl, itemId }) => {
      await (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId: pl, itemId });
    },
    { pl: playlistId, itemId: loopItem },
  );
  await expect.poll(() => where(win)).toMatchObject({ presentation: looping, slide: 0 });
  await next(win);
  await next(win);
  await expect
    .poll(() => where(win))
    .toEqual({
      presentation: looping,
      slide: 2,
      next: { presentation: looping, slide: 0, item: null },
    });
  // Next at its last slide: its first again (the wrap at the last slide), not the next item; and on round.
  await next(win);
  await expect.poll(() => where(win)).toMatchObject({ presentation: looping, slide: 0 });
  await next(win);
  await expect.poll(() => where(win)).toMatchObject({ presentation: looping, slide: 1 });

  // The deck that does not loop, from its item: Next at its last slide goes on to the next item.
  await win.evaluate(
    async ({ pl, itemId }) => {
      await (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId: pl, itemId });
    },
    { pl: playlistId, itemId: plainItem },
  );
  await expect.poll(() => where(win)).toMatchObject({ presentation: plain, slide: 0 });
  await next(win);
  await next(win);
  await expect
    .poll(() => where(win))
    .toEqual({
      presentation: plain,
      slide: 2,
      next: { presentation: after, slide: 0, item: afterItem },
    });
  await next(win);
  await expect.poll(() => where(win)).toMatchObject({ presentation: after, slide: 0 });
  await app.close();
});

test('a deck set to loop whose slides move on by themselves goes from its last slide to its first with no Next', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-loop-timed-'));
  const [timed = ''] = await importAndGetIds(win, [deck(dir, 'Placeholder timed', { loop: true }, 2000)]);
  expect(timed).not.toBe('');
  await win.evaluate(async (id) => {
    await (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'goLive',
      presentationId: id,
      slideIndex: 2,
    });
  }, timed);
  await expect.poll(() => where(win)).toMatchObject({ presentation: timed, slide: 2 });
  // Its own 2 s, then its first slide, by itself.
  expect((await snapshot(win)).autoAdvance?.durationMs).toBeGreaterThanOrEqual(2000);
  await expect.poll(() => where(win), { timeout: 10_000 }).toMatchObject({ presentation: timed, slide: 0 });
  await app.close();
});

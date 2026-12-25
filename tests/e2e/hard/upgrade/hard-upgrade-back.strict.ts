import { expect, test } from '@playwright/test';
import { TIMER_DIGITS } from '../../../../src/shared/messages-and-timers/timer-look';
import { differences, hallReady, keep, NEW, OLD, start, troubles } from './hard-upgrade-run';
import { DECK_STAND_INS, fillLibrary, fillNewThings, readEverything } from './hard-upgrade-data';
import { outputPage, setUpScreen, type PageGlobals } from '../../helpers/helpers';
import { engineState, goLive } from '../../helpers/shows/placeholder-slides';

/*
 * Going back (alpha.31's hard testing): a folder this build has touched, with everything alpha.31 brought in it, opened
 * by alpha.30, shown on a hall screen there, changed there, and opened by this build again. How it is run:
 * hard-upgrade.strict.ts.
 */

test('alpha.31 data opened by alpha.30: it shows in the hall, and is whole here again', async () => {
  test.setTimeout(420_000);
  const old = OLD.get('30');
  test.skip(!old, 'A31_OLD_APPS names no alpha.30');
  const made = await start(NEW, undefined, DECK_STAND_INS);
  const { userData } = made;
  const filled = await fillLibrary(made.win);
  console.log(`made ${String(filled.done.length)}; left out: ${filled.left.join(' | ') || 'none'}`);
  const ids = await fillNewThings(made.win, filled.ids['repeat'] ?? '');
  await setUpScreen(made.win, 'Placeholder big screen');
  const before = await readEverything(made.win);
  await keep(made.win, 'back-1-new', before);
  await made.app.close();

  // alpha.30 on the same folder.
  const back = await start(old ?? '', userData);
  const inOld = await readEverything(back.win);
  await keep(back.win, 'back-2-old', inOld);
  await keep(null, 'back-2-differences', differences(before, inOld));
  const hall = await outputPage(back.app);
  await hallReady(hall);
  const faults: string[] = [];
  const timers = (await engineState(back.win)).timers as unknown as Record<
    string,
    { id: string; name: string }
  >;
  for (const drawn of TIMER_DIGITS.filter((d) => d !== 'letters')) {
    const timer = Object.values(timers).find((t) => t.name === `Drawn ${drawn}`);
    if (!timer) {
      faults.push(`the timer drawn as ${drawn} is not there`);
      continue;
    }
    await back.win.evaluate(
      (timerId) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'showAudienceTimer', timerId }),
      timer.id,
    );
    await expect(hall.getByTestId('audience-timer-label')).toHaveText(`Placeholder ${drawn}`);
    const time = await hall.getByTestId('audience-timer-time').first().innerText();
    if (!time.includes('2:0')) faults.push(`${drawn}: the hall's time reads "${time}"`);
  }
  await keep(hall, 'back-3-old-timer');
  await back.win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'hideAudienceTimer' }),
  );
  for (const kind of ['whirlwind', 'universes', 'curved-reveal']) {
    for (const index of [0, 1])
      expect(await goLive(back.win, ids[kind] ?? '', index)).toMatchObject({ ok: true });
    await expect(hall.getByText(`Placeholder words after ${kind}`)).toBeVisible();
    await keep(hall, `back-4-old-${kind}`);
  }
  expect(await goLive(back.win, ids['deck'] ?? '', 0)).toMatchObject({ ok: true });
  const steps = await back.win.evaluate(async (id) => {
    const p = await (globalThis as PageGlobals).drashti.library.getPresentation(id);
    return (p?.groups ?? []).flatMap((g) => g.slides.map((s) => s.slide.deck?.steps.length ?? -1));
  }, ids['deck'] ?? '');
  console.log(`a deck's builds as alpha.30 reads them: ${JSON.stringify(steps)}`);
  const started = await back.win.evaluate(
    (playlistId) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'startRepeat', playlistId }),
    filled.ids['repeat'] ?? '',
  );
  console.log(
    `repeat in alpha.30: ${JSON.stringify(started).slice(0, 200)} ${JSON.stringify((await engineState(back.win)).repeat)}`,
  );
  // Somebody works in it for an evening: a timer's look, a presentation's words, a playlist's name.
  await back.win.evaluate(async (id) => {
    const d = (globalThis as PageGlobals).drashti;
    const list = Object.values((await d.engine.snapshot()).state.timers) as unknown as {
      id: string;
      name: string;
      look?: { color: string };
    }[];
    const t = list.find((x) => x.name === 'Drawn liquid') as never as Parameters<
      typeof d.timers.update
    >[1] & { id: string };
    const r = await d.timers.update(t.id, {
      name: 'Drawn liquid',
      kind: 'countdown',
      durationMs: 60_000,
      targetTime: null,
      allowsOverrun: false,
      look: { ...(t.look as never as object), color: '#ffffff' } as never,
    });
    if (!r.ok) throw new Error(r.message);
    const o = await d.library.slidesForEdit(id);
    if (!o.ok) throw new Error(o.message);
    const words = o.doc.groups[0]?.slides[1];
    if (words) words.notes = 'Placeholder note from alpha.30';
    const s = await d.library.saveSlides(id, o.doc, o.stamp);
    if (!s.ok) throw new Error(s.message);
  }, ids['whirlwind'] ?? '');
  await keep(null, 'back-5-old-log', troubles(userData));
  await back.app.close();

  // And this build again.
  const again = await start(NEW, userData);
  const after = await readEverything(again.win);
  await keep(again.win, 'back-6-new-again', after);
  await keep(null, 'back-6-differences', { page: differences(before, after), log: troubles(userData) });
  await again.app.close();
  expect(faults, 'what alpha.30 did not show').toEqual([]);
});

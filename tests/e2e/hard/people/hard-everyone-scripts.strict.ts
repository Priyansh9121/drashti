import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import designs from '../../every-colour/a31-lower-thirds.json';
import { faultsIn, fontsOf, SCRIPTS, seenAs } from '../../every-colour/scripts';
import { DEFAULT_TIMER_LOOK } from '../../../../src/shared/messages-and-timers/timer-look';
import { dispatch, streamWatched } from '../../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../../helpers/helpers';
import {
  engineState,
  goLive,
  holdClock,
  makeSlides,
  setMovement,
} from '../../helpers/shows/placeholder-slides';

/*
 * alpha.31: words of every script (tests/e2e/every-colour/scripts.ts) everywhere Drashti shows words: the library, the slides,
 * the hall, the stage, the stream page, messages, the stage message, lower thirds and moving words. Each must be there
 * whole, in its own reading order, its letters joined as they are written, with a font that has them.
 *   A31_EVERY=1   every design and every animation, not one of each kind (long: crew/HARDRUNS.md)
 *   A31_PART=2/8  with it, the second eighth of the designs, for a run of ten minutes
 */

/** The slide changes that move words or letters one by one. */
const MOVING: readonly string[] = [
  'words',
  'word-rise',
  'lines',
  'line-cascade',
  'letters-rise',
  'typewriter',
  'verse-by-verse',
];

const EVERY = process.env['A31_EVERY'] === '1';
const [PART = 1, PARTS = 1] = (process.env['A31_PART'] ?? '1/1').split('/').map(Number);
const scripts = Object.entries(SCRIPTS);
/** One of each kind of writing, where every one would take an hour. */
const some = scripts.filter(
  ([s]) => EVERY || ['Gujarati', 'Tamil', 'Arabic', 'Hebrew and English', 'Emoji'].includes(s),
);
let app: ElectronApplication;
let win: Page;
let hall: Page;
let stage: Page;
let stream: Page;

const HALL = '[data-testid="output-root"]';
const PROGRAM = '[data-testid="program-root"]';

test.beforeAll(async () => {
  test.setTimeout(240_000);
  ({ app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
  }));
  win = await operatorPage(app);
  await operatorReady(win);
  const ids = [await setUpScreen(win, 'Hall', 0), await setUpScreen(win, 'Stage', 1)];
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const group = (await d.screens.get()).groups.find((g) => g.name === 'Stage');
    const set = await d.screens.setGroupRole(group?.id ?? '', 'stage');
    if (!set.ok) throw new Error(set.message);
  });
  const found: Page[] = [];
  for (const [i, id] of ids.entries())
    await expect
      .poll(
        async () => {
          for (const p of outputPages(app))
            if ((await p.getByTestId('output-root').getAttribute('data-screen')) === id) found[i] = p;
          return found[i] !== undefined;
        },
        { timeout: 90_000 },
      )
      .toBe(true);
  const [h, s] = found;
  if (!h || !s) throw new Error('no hall or stage');
  [hall, stage] = [h, s];
  await outputReady(hall);
  await outputReady(stage);
  stream = await streamWatched(app, win);
});
test.afterAll(async () => {
  await app.close();
});

/** What `where` shows of these words once they are there (or, never there, its fault). */
async function judge(
  page: Page,
  root: string,
  where: string,
  script: string,
  words: string,
): Promise<string[]> {
  await expect
    .poll(async () => (await seenAs(page, root, words)).whole, { timeout: 8000 })
    .toBe(true)
    .catch(() => undefined);
  return faultsIn(where, script, await seenAs(page, root, words));
}

test('names and slides: the library, the slides’ rows, the hall, the stage and the stream', async () => {
  test.setTimeout(300_000);
  const faults: string[] = [];
  const fonts: string[] = [];
  for (const [script, { words }] of scripts) {
    const id = await win.evaluate(
      async ({ name, words }) => {
        const made = await (globalThis as PageGlobals).drashti.library.newFromWords(name, words);
        if (!made.ok) throw new Error(made.message);
        return made.id;
      },
      { name: words, words: `${words}\n${words}` },
    );
    const sheet = await openLibrary(win);
    // By its last two words: a letter with its marks may be kept in fewer pieces than it was typed in.
    const row = sheet
      .getByTestId('presentation-row')
      .filter({ hasText: words.split(' ').slice(-2).join(' ') })
      .first();
    await row.scrollIntoViewIfNeeded();
    // A long name is cut at its end with "…", in Hebrew on the left: past the edge is right there.
    faults.push(
      ...(
        await judge(win, '[data-testid="presentation-row"] span', 'its name in the library', script, words)
      ).filter((line) => !line.includes('past the edge')),
    );
    await row.click();
    await expect(win.getByTestId('slide-thumb').first()).toBeVisible();
    faults.push(...(await judge(win, '[data-testid="slide-thumb"]', 'the slides’ list', script, words)));
    await goLive(win, id, 0);
    faults.push(...(await judge(hall, `${HALL} [data-element]`, 'the hall', script, words)));
    faults.push(...(await judge(stage, '[data-testid="stage-current"]', 'the stage', script, words)));
    faults.push(...(await judge(stream, `${PROGRAM} [data-element]`, 'the stream', script, words)));
    fonts.push(`${script}: ${(await fontsOf(hall, `${HALL} [data-element]`, words)).join(', ')}`);
  }
  await dispatch(win, { type: 'clearAll' });
  console.log(fonts.join('\n'));
  expect
    .soft(
      fonts.filter((f) => /LastResort/iu.test(f)),
      'a box where a letter should be',
    )
    .toEqual([]);
  expect(faults).toEqual([]);
});

test('messages and the stage message: every way a message comes in', async () => {
  test.setTimeout(EVERY ? 3_600_000 : 300_000);
  const all = [
    ['standard', undefined],
    ...[
      'fade-steady',
      'line-rise-band-fade-quick',
      'word-fade-band-fade-quick',
      'letter-type-band-fade-quick',
    ].map((a) => [a, a] as const),
  ] as const;
  const faults: string[] = [];
  for (const [script, { words }] of some) {
    for (const [name, animation] of all) {
      await dispatch(win, {
        type: 'showMessage',
        message: {
          id: 'a31-message',
          text: words,
          ...(animation
            ? {
                look: {
                  place: { row: 'middle', column: 'centre' },
                  animation,
                  font: 'Noto Sans',
                  size: 0,
                  color: '#ffffff',
                  weight: 500,
                  behind: 'box',
                  behindColor: '#000000',
                  behindOpacity: 0.72,
                },
              }
            : {}),
        },
      });
      await letTimePass(win, 1000, 'the message is in');
      faults.push(...(await judge(hall, '[data-message]', `a message (${name})`, script, words)));
      await dispatch(win, { type: 'hideMessage', messageId: 'a31-message' });
      await expect(hall.locator('[data-message]')).toHaveCount(0, { timeout: 8000 });
    }
    await dispatch(win, { type: 'setStageMessage', text: words });
    faults.push(
      ...(await judge(
        stage,
        '[data-testid="stage-message"], [data-testid="stage-message-banner"]',
        'the stage message',
        script,
        words,
      )),
    );
    await dispatch(win, { type: 'clearStageMessage' });
  }
  expect(faults).toEqual([]);
});

test('a timer’s words over it and its message at the end, in letters and in an animation', async () => {
  test.setTimeout(EVERY ? 1_200_000 : 240_000);
  const faults: string[] = [];
  for (const [script, { words }] of some)
    for (const digits of ['letters', 'rocket'] as const) {
      const short = words.replace(/ 2026.$/u, '!').slice(0, 80);
      const id = await win.evaluate(
        async (look) => {
          const made = await (globalThis as PageGlobals).drashti.timers.create({
            name: 'Placeholder timer',
            kind: 'countdown',
            durationMs: 6000,
            targetTime: null,
            allowsOverrun: false,
            look,
          } as never);
          if (!made.ok) throw new Error(made.message);
          return made.id;
        },
        { ...DEFAULT_TIMER_LOOK, digits, label: short, atZero: 'message', zeroText: words } as const,
      );
      await dispatch(win, { type: 'startTimer', timerId: id });
      await dispatch(win, { type: 'showAudienceTimer', timerId: id });
      faults.push(
        ...(await judge(
          hall,
          '[data-testid="audience-timer-label"]',
          `the words over a timer (${digits})`,
          script,
          short,
        )),
        ...(await judge(
          hall,
          '[data-testid="audience-timer-message"]',
          `a timer’s message at the end (${digits})`,
          script,
          words,
        )),
      );
      await dispatch(win, { type: 'hideAudienceTimer' });
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.timers.remove(id), id);
    }
  expect(faults).toEqual([]);
});

test('lower thirds: the designs, and the older ones by line, word and letter', async () => {
  test.setTimeout(EVERY ? 3_600_000 : 420_000);
  const look = {
    text: '#ffffff',
    band: '#101828',
    bandOpacity: 1,
    font: 'Noto Sans',
    weight: 700,
    size: 5,
    align: 'left',
    bottom: 8,
  };
  const older = [
    'fade-steady',
    'line-rise-band-fade-quick',
    'word-fade-band-fade-quick',
    'letter-type-band-fade-quick',
  ];
  const drawn = designs.filter((_, i) => (EVERY ? i % PARTS === PART - 1 : i % 20 === 0));
  expect(drawn.length, 'designs in this part').toBeGreaterThan(0);
  const faults: string[] = [];
  let n = 0;
  for (const [style, animation] of [
    ...(PART === 1 ? older : []).map((a) => ['band', a] as const),
    ...drawn.map((d) => [`lt30-${d.id}`, 'slide-left-steady'] as const),
  ])
    for (const [script, { words }] of some.filter(
      ([s]) => !style.startsWith('lt30') || EVERY || /Arab|Hebr|Tamil/u.test(s),
    )) {
      n += 1;
      const short = words.replace(/ 2026.$/u, '!');
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: {
          id: `a31-${String(n)}`,
          lines: [short, short, ''],
          look: { ...look, style },
          where: 'both',
          animation,
        },
      });
      const design = designs.find((d) => `lt30-${d.id}` === style);
      await letTimePass(win, (design ? Math.max(design.inMs, 2500) : 1200) + 400, 'it rests');
      faults.push(
        ...(await judge(
          hall,
          // Not the unseen words a drawn design keeps for a screen reader; one with a story of its own writes film lines.
          '[data-lt-line]:not([data-lt-reading-plane] *), [data-lt30-placement], [data-film-line]:not([data-film-old])',
          design ? `lower third ${design.id}` : `a lower third (${animation})`,
          script,
          short,
        )),
      );
    }
  await dispatch(win, { type: 'hideLowerThird' });
  expect(faults).toEqual([]);
});

test('moving words: a slide’s words word by word and letter by letter stand where they will rest', async () => {
  test.setTimeout(420_000);
  const faults: string[] = [];
  await setMovement(app, 'bold');
  for (const kind of MOVING)
    for (const [script, { words }] of some) {
      const id = await makeSlides(win, `Moving ${kind} ${script}`, [{ words: 'Placeholder' }, { words }], {
        kind,
        durationMs: 3000,
      } as never);
      await goLive(win, id, 0);
      await letTimePass(win, 500, 'the first slide is up');
      // The clock held just before the end: every word and letter has nearly come to its place.
      await holdClock(app, 0);
      await goLive(win, id, 1);
      const at = (await engineState(win)).layers.slide?.shownAt ?? 0;
      // As long as it is drawn for, which may be less than was asked.
      const layer = hall.locator(`${HALL} [data-transition-ms]`).first();
      await expect(layer).toHaveAttribute('data-fade-start', String(at));
      await holdClock(app, at + Number(await layer.getAttribute('data-transition-ms')) - 50);
      const units =
        '[data-words-in] :is([data-reveal-word], [data-reveal-grapheme], [data-rework-word], [data-reveal-line])';
      await expect
        .poll(() => hall.locator(units).count(), { timeout: 8000 })
        .toBeGreaterThan(0)
        .catch(() => faults.push(`moving words (${kind}), ${script}: no word of it moves by itself`));
      const seen = await seenAs(hall, `${HALL} [data-words-in]`, words);
      faults.push(...faultsIn(`moving words (${kind})`, script, { ...seen, outside: [] }));
      await holdClock(app, null);
    }
  expect(faults).toEqual([]);
});

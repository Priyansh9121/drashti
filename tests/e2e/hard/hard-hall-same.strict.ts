import { expect, type Page, test } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  STILLS_RUN6_LINES,
  STILLS_RUN6_NOTO,
  writeStillsDeck,
} from '../../../src/main/import/testing/powerpoint-comparison-stills';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { makeSlides } from '../helpers/shows/placeholder-slides';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * The hall's picture of every slide of two decks and of a few songs, once all fonts have come: the same after one more
 * arrival of fonts, and the same when the slide comes back after another (its texts gone and new). A31_OUT=<folder>
 * keeps the pictures, and A31_BEFORE=<folder>, a run's of another build, are compared with them dot by dot.
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts a31-hard-hall-same
 * Placeholder words only.
 */
const OUT = process.env['A31_OUT'] ?? mkdtempSync(join(tmpdir(), 'a31-hall-same-'));
const BEFORE = process.env['A31_BEFORE'];

const SONGS = [
  'Placeholder words',
  'જય સ્વામિનારાયણ\nપ્લેસહોલ્ડર શબ્દો',
  'प्लेसहोल्डर शब्द\nPlaceholder words under them',
  Array.from(
    { length: 14 },
    (_, i) => `A long placeholder line that has to be made smaller, ${String(i + 1)}`,
  ).join('\n'),
];

const dispatch = (win: Page, command: EngineCommand) =>
  win.evaluate(async (c) => {
    await (globalThis as PageGlobals).drashti.engine.dispatch(c);
  }, command);

/** The hall as it stands once nothing in it moves any more: two pictures in a row the same. */
async function still(out: Page): Promise<Buffer> {
  let last = await out.screenshot({ scale: 'css' });
  for (let n = 0; n < 40; n++) {
    await out.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    const now = await out.screenshot({ scale: 'css' });
    if (now.equals(last)) return now;
    last = now;
  }
  throw new Error('the hall never came to rest');
}

/** How many dots of two pictures are not the same (all of them where their sizes differ). */
function differing(a: Buffer, b: Buffer): number {
  if (a.equals(b)) return 0;
  const [x, y] = [decodePng(a), decodePng(b)];
  if (x.width !== y.width || x.height !== y.height) return x.width * x.height;
  let count = 0;
  for (let i = 0; i < x.rgba.length; i += 4)
    if ([0, 1, 2].some((c) => x.rgba[i + c] !== y.rgba[i + c])) count++;
  return count;
}

test('the hall draws every slide the same after fonts arrive, after another slide, and as the build before did', async () => {
  test.setTimeout(600_000);
  mkdirSync(OUT, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-hall-same-'));
  const decks = [STILLS_RUN6_LINES, STILLS_RUN6_NOTO];
  const files: string[] = [];
  for (const [i, deck] of decks.entries()) {
    mkdirSync(join(dir, String(i)));
    files.push(await writeStillsDeck(join(dir, String(i)), deck));
  }
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const ids = await importAndGetIds(win, files);
    const songs = await makeSlides(
      win,
      'Placeholder songs',
      SONGS.map((words) => ({ words, background: '#102040' })),
      { kind: 'cut', durationMs: 0 },
    );
    await setUpScreen(win, 'Main Hall', 0);
    const out = await outputPage(app);
    await outputReady(out);
    const slides = [
      ...decks.flatMap((deck, d) =>
        deck.slides.map((_, i) => ({
          name: `deck ${String(d)} slide ${String(i)}`,
          id: ids[d] ?? '',
          at: i,
        })),
      ),
      ...SONGS.map((_, i) => ({ name: `song slide ${String(i)}`, id: songs, at: i })),
    ];
    const show = ({ id, at }: (typeof slides)[number]) =>
      dispatch(win, { type: 'goLive', presentationId: id, slideIndex: at });
    const [first] = slides;
    if (!first) throw new Error('no slide');
    await show(first);
    // The studio's faces come one at a time once the show is drawn: all of them, or no picture is the last one.
    await expect
      .poll(() => out.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length), {
        timeout: 60_000,
      })
      .toBeGreaterThan(40);
    await expect
      .poll(
        async () => {
          const loaded = () =>
            out.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length);
          const before = await loaded();
          await out.evaluate(
            () => new Promise<void>((done) => requestIdleCallback(() => done(), { timeout: 1000 })),
          );
          return (await loaded()) - before;
        },
        { intervals: [500], timeout: 60_000 },
      )
      .toBe(0);
    const pictures = new Map<string, Buffer>();
    const wrong: string[] = [];
    const same = (name: string, when: string, now: Buffer, then: Buffer) => {
      const dots = differing(now, then);
      if (dots > 0) wrong.push(`${name}, ${when}: ${String(dots)} dots differ`);
    };
    for (const slide of slides) {
      await show(slide);
      const now = await still(out);
      pictures.set(slide.name, now);
      writeFileSync(join(OUT, `${slide.name}.png`), now);
      await out.evaluate(() => document.fonts.dispatchEvent(new Event('loadingdone')));
      same(slide.name, 'after one more arrival of fonts', await still(out), now);
    }
    for (const slide of slides) {
      await show(slide);
      same(
        slide.name,
        'come back after others',
        await still(out),
        pictures.get(slide.name) ?? Buffer.alloc(0),
      );
      const before = BEFORE ? join(BEFORE, `${slide.name}.png`) : '';
      if (existsSync(before))
        same(
          slide.name,
          'as the build before',
          pictures.get(slide.name) ?? Buffer.alloc(0),
          readFileSync(before),
        );
      else if (BEFORE) wrong.push(`${slide.name}: no picture of the build before`);
    }
    // Slides that all look alike would compare as equal whatever was drawn.
    const looks = new Set([...pictures.values()].map((p) => p.toString('base64')));
    expect(looks.size, 'the slides differ from each other').toBeGreaterThan(slides.length / 2);
    expect(wrong).toEqual([]);
  } finally {
    await app.close();
  }
});

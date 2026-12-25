import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_TIMER_LOOK } from '../../../../src/shared/messages-and-timers/timer-look';
import { dispatch } from '../../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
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
import { decodePng } from '../../helpers/seeing/png-decode';

/*
 * What fitted before a long word was let go on to the next line stands where it stood (alpha.31): every older style of
 * lower third, whole and by line, word and letter, with ordinary words and with a line that fills its band to the last
 * letter, at rest and twice on its way in; and the words over a timer, full screen and in a corner over a slide.
 * Run it twice: on the build before (it writes what it saw into A31_OUT), then on the new one with
 *   A31_BEFORE=<the first run's folder>
 * Every letter must stand in its place, and the picture be the same. In both, no word is broken in two.
 */
const OUT = process.env['A31_OUT'] ?? join('test-results', 'a31-same');
const BEFORE = process.env['A31_BEFORE'];
mkdirSync(OUT, { recursive: true });

const STYLES = [
  ...['box', 'band', 'pill', 'ribbon', 'outline', 'glass'],
  ...['split', 'accent', 'underline', 'slant', 'stacked', 'words'],
];
/** Each way in, and two moments on it: ordinary words are at rest after 250, 650, 1050 and 1800 ms. */
const COMES_IN = {
  whole: { animation: 'fade-steady', early: 100, late: 190 },
  'by line': { animation: 'line-rise-band-fade-quick', early: 260, late: 490 },
  'by word': { animation: 'word-fade-band-fade-quick', early: 420, late: 790 },
  'by letter': { animation: 'letter-type-band-fade-quick', early: 720, late: 1350 },
};
const FULL =
  'Placeholder words for one long line that fills its band to the very last letter and then goes on under itself';
const HALL = '[data-testid="output-root"]';
const LINES = '[data-lt-line]:not([data-lt-reading-plane] *)';

interface Line {
  text: string;
  /** Each letter's left, top, width and height, to a tenth of a pixel. */
  at: number[][];
}
type Seen = Record<string, Line[]>;

let app: ElectronApplication;
let win: Page;
let hall: Page;
const seen: Seen = {};
const texts: Record<string, string> = BEFORE
  ? (JSON.parse(readFileSync(join(BEFORE, 'texts.json'), 'utf8')) as Record<string, string>)
  : {};
const before: Seen = BEFORE ? (JSON.parse(readFileSync(join(BEFORE, 'seen.json'), 'utf8')) as Seen) : {};
const faults: string[] = [];

test.beforeAll(async () => {
  test.setTimeout(240_000);
  // One colour space for both runs: a Mac's screen may change its own between two pictures, and gold is then another gold.
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' }, undefined, {}, [
    '--force-color-profile=srgb',
  ]));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Hall', 0);
  await expect.poll(() => outputPages(app).length, { timeout: 90_000 }).toBeGreaterThan(0);
  const [first] = outputPages(app);
  if (!first) throw new Error('no hall page');
  hall = first;
  await outputReady(hall);
  await setMovement(app, 'bold');
  await letTimePass(win, 800, 'it is told to the hall');
});
test.afterAll(async () => {
  writeFileSync(join(OUT, 'seen.json'), JSON.stringify(seen));
  writeFileSync(join(OUT, 'texts.json'), JSON.stringify(texts));
  writeFileSync(join(OUT, 'faults.txt'), `${faults.join('\n')}\n`);
  await app.close();
});

/** Every letter in these places, and where it stands. */
const lettersIn = (selector: string): Promise<Line[]> =>
  hall.evaluate(
    ([root, selector]) =>
      [...document.querySelectorAll(`${root} :is(${selector})`)].map((el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const line = { text: '', at: [] as number[][] };
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const text = n.textContent ?? '';
          for (let i = 0; i < text.length; i++) {
            const range = document.createRange();
            range.setStart(n, i);
            range.setEnd(n, i + 1);
            const r = range.getBoundingClientRect();
            line.text += text[i] ?? '';
            line.at.push([r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10));
          }
        }
        return line;
      }),
    [HALL, selector] as const,
  );

/** The words of a line whose letters stand on two lines. */
function broken(line: Line): string[] {
  const out: string[] = [];
  for (const word of line.text.matchAll(/\S+/gu)) {
    const at = line.at.slice(word.index, word.index + word[0].length);
    const tops = at.map((b) => b[1] ?? 0);
    if (Math.max(...tops) - Math.min(...tops) > (at[0]?.[3] ?? 0) * 0.6) out.push(word[0]);
  }
  return out;
}

const frames = (): Promise<void> =>
  hall.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

/** That more than a few of its pixels are bright: white words are there. */
function lit(picture: Buffer): boolean {
  const { rgba } = decodePng(picture);
  let bright = 0;
  for (let i = 0; i < rgba.length; i += 4)
    if (Math.min(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0) > 200) bright++;
  return bright > 500;
}

/** What stands there now: kept, and set beside what stood there before. */
async function look(key: string, selector: string, rest: boolean, around?: string): Promise<Buffer> {
  await frames();
  const now = await lettersIn(selector);
  seen[key] = now;
  if (now.length === 0) faults.push(`${key}: nothing is there`);
  if (rest)
    for (const line of now)
      for (const word of broken(line)) faults.push(`${key}: the word “${word}” is broken in two`);
  const picture = await hall.screenshot();
  const file = `${key.replace(/[^\w-]+/gu, '-')}.png`;
  writeFileSync(join(OUT, file), picture);
  // Two black pictures are the same, and say nothing.
  if (rest && !lit(picture)) faults.push(`${key}: nothing is seen in the picture`);
  if (!BEFORE) return picture;
  const was = before[key];
  if (!was) {
    faults.push(`${key}: was not looked at before`);
    return picture;
  }
  let far = 0;
  was.forEach((line, i) => {
    if (line.text !== now[i]?.text) far = Infinity;
    line.at.forEach((box, j) => {
      box.forEach((v, k) => (far = Math.max(far, Math.abs(v - (now[i]?.at[j]?.[k] ?? Infinity)))));
    });
  });
  if (far > 0.5) faults.push(`${key}: a letter stands ${far.toFixed(1)} px from where it stood`);
  if (!existsSync(join(BEFORE, file))) return picture;
  const [a, b] = [decodePng(readFileSync(join(BEFORE, file))), decodePng(picture)];
  let other = a.width === b.width && a.height === b.height ? 0 : Infinity;
  // The whole picture, or only the ground these words stand on: an animation's own picture is not the same twice.
  let [x0, y0, x1, y1] = [0, 0, a.width, a.height];
  if (around !== undefined) {
    const at = now.find((line) => line.text === around)?.at ?? [];
    if (at.length === 0) faults.push(`${key}: “${around}” is not there to look around`);
    const scale = a.width / (await hall.evaluate(() => innerWidth));
    x0 = Math.floor((Math.min(...at.map((box) => box[0] ?? 0)) - 4) * scale);
    y0 = Math.floor((Math.min(...at.map((box) => box[1] ?? 0)) - 4) * scale);
    x1 = Math.ceil((Math.max(...at.map((box) => (box[0] ?? 0) + (box[2] ?? 0))) + 4) * scale);
    y1 = Math.ceil((Math.max(...at.map((box) => (box[1] ?? 0) + (box[3] ?? 0))) + 4) * scale);
  }
  let looked = 0;
  for (let i = 0; i < a.rgba.length && other !== Infinity; i += 4) {
    const [x, y] = [(i / 4) % a.width, Math.floor(i / 4 / a.width)];
    if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
    looked++;
    if ([0, 1, 2].some((k) => Math.abs((a.rgba[i + k] ?? 0) - (b.rgba[i + k] ?? 0)) > 24)) other++;
  }
  if (looked < 1000) faults.push(`${key}: only ${String(looked)} pixels were compared`);
  if (other > 40) faults.push(`${key}: ${String(other)} pixels of the picture are not as they were`);
  return picture;
}

let n = 0;
/** A lower third, taken; when it was. */
async function take(style: string, animation: string, align: string, lines: string[]): Promise<number> {
  await holdClock(app, null);
  await dispatch(win, { type: 'hideLowerThird' });
  await expect(hall.locator(`${HALL} [data-lt-line]`)).toHaveCount(0, { timeout: 10_000 });
  n += 1;
  const id = `a31-same-${String(n)}`;
  await dispatch(win, {
    type: 'showLowerThird',
    lowerThird: {
      id,
      lines,
      look: {
        ...{ text: '#ffffff', band: '#101828', bandOpacity: 1, font: 'Noto Sans', weight: 700 },
        ...{ size: 5, align, bottom: 8, style },
      },
      where: 'both',
      animation,
    },
  });
  await expect(hall.locator(`${HALL} [data-lt-line]`).first()).toBeAttached({ timeout: 10_000 });
  const shownAt = (await engineState(win)).layers.lowerThird?.shownAt;
  if (!shownAt) throw new Error('No lower third is on the screen.');
  return shownAt;
}

/** The longest beginning of FULL that stands on one line in this style. */
async function filling(style: string): Promise<string> {
  let [low, high] = [8, FULL.length];
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const text = FULL.slice(0, mid).trimEnd();
    await holdClock(app, (await take(style, 'fade-steady', 'left', [text, 'Placeholder', ''])) + 20_000);
    await frames();
    const at = (await lettersIn(LINES))[0]?.at ?? [];
    const tops = at.map((b) => b[1] ?? 0);
    const one = Math.max(...tops) - Math.min(...tops) < (at[0]?.[3] ?? 0) * 0.6;
    const hallWide = await hall.evaluate(() => innerWidth);
    if (one && at.every((b) => (b[0] ?? 0) + (b[2] ?? 0) <= hallWide)) low = mid;
    else high = mid - 1;
  }
  return FULL.slice(0, low).trimEnd();
}

test('every older lower third stands where it stood, whole and by line, word and letter', async () => {
  test.setTimeout(1_200_000);
  for (const [i, style] of STYLES.entries()) {
    const full = (texts[style] ??= await filling(style));
    for (const [j, [how, { animation, early, late }]] of Object.entries(COMES_IN).entries())
      for (const [what, lines] of [
        ['ordinary words', ['Placeholder Name', 'Placeholder words for a role in the sabha', '']],
        ['a full line', [full, 'Placeholder words', '']],
      ] as const) {
        const align = ['left', 'centre', 'right'][(i + j) % 3] ?? 'left';
        const at = await take(style, animation, align, [...lines]);
        const pictures: Buffer[] = [];
        for (const [when, ms] of [
          ['early', early],
          ['late', late],
          ['at rest', 20_000],
        ] as const) {
          await holdClock(app, at + ms);
          pictures.push(await look(`${style}, ${how}, ${what}, ${align}, ${when}`, LINES, ms === 20_000));
        }
        // Three moments, three pictures: else the clock stood somewhere else.
        const [first, second, third] = pictures;
        if (!first || !second || !third || first.equals(second) || second.equals(third))
          faults.push(`${style}, ${how}, ${what}: two of its moments look alike: it was not seen coming in`);
      }
  }
  await holdClock(app, null);
  await dispatch(win, { type: 'hideLowerThird' });
  console.log(`${String(Object.keys(seen).length)} pictures, ${String(faults.length)} faults`);
  expect(faults).toEqual([]);
});

test('the words over a timer stand where they stood, full screen and in a corner over a slide', async () => {
  test.setTimeout(600_000);
  const had = faults.length;
  const slides = await makeSlides(win, 'Beside a timer', [{ words: 'Placeholder words of a slide' }], {
    kind: 'cut',
    durationMs: 0,
  } as never);
  await goLive(win, slides, 0);
  await letTimePass(win, 1500, 'the slide is up');
  for (const digits of ['letters', 'dots', 'rocket'] as const)
    for (const place of ['full', 'top-left', 'bottom-right'] as const)
      for (const label of ['Placeholder starts in', 'Placeholder words over a timer that go on for two']) {
        const id = await win.evaluate(
          async (look) => {
            const made = await (globalThis as PageGlobals).drashti.timers.create({
              name: 'Placeholder timer',
              kind: 'countdown',
              durationMs: 300_000,
              targetTime: null,
              allowsOverrun: false,
              look,
            } as never);
            if (!made.ok) throw new Error(made.message);
            return made.id;
          },
          { ...DEFAULT_TIMER_LOOK, digits, place, label },
        );
        await dispatch(win, { type: 'startTimer', timerId: id });
        await dispatch(win, { type: 'showAudienceTimer', timerId: id });
        const words = '[data-testid="audience-timer-label"], [data-testid="audience-timer-time"]';
        await expect(hall.locator(`${HALL} [data-testid="audience-timer-label"]`)).toBeAttached();
        // An animation's picture is loaded the first time it is shown.
        await letTimePass(win, 2500, 'its picture is there');
        // From when it went up, not from its start: steam and clouds go by that, and the time between the two is not
        // the same twice.
        const shown = (await engineState(win)).layers.timer?.shownAt;
        if (!shown) throw new Error('No timer is on the screen.');
        await holdClock(app, shown + 10_500);
        await look(
          `timer in ${digits}, ${place}, ${label.length > 25 ? 'many' : 'few'} words`,
          words,
          true,
          digits === 'rocket' ? label : undefined,
        );
        await holdClock(app, null);
        await dispatch(win, { type: 'hideAudienceTimer' });
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.timers.remove(id), id);
      }
  expect(faults.slice(had)).toEqual([]);
});

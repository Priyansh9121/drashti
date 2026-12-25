import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import designs from './a31-lower-thirds.json';
import { asRead, unseenOf, unseenOn, wordsOn } from './words';
import { dispatch, streamWatched, wallpaperAndPicture } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { faultsOf, recordNeverBlank, said, screenOf } from '../helpers/seeing/never-blank';

/*
 * alpha.31: each of the owner's 94 lower thirds in the real app, on the hall and the stream, with the names a Sabha
 * has: long, three lines, Gujarati, one short word, and letters a page could take for its own code.
 */

const NAMES: readonly { kind: string; lines: [string, string, string] }[] = [
  { kind: 'plain', lines: ['Placeholder One', 'Placeholder role', ''] },
  {
    kind: 'long',
    lines: [
      'Placeholder Longfirstname Verylongfamilyname-Secondname',
      'Placeholder coordinator, sound, video and live stream team',
      '',
    ],
  },
  { kind: 'three lines', lines: ['Placeholder Two', 'Placeholder second line', 'Placeholder third line'] },
  { kind: 'Gujarati', lines: ['સ્વાગત પ્રવચન', 'કથા અને કીર્તન', ''] },
  { kind: 'code-like', lines: ['<b onclick="x">A & B</b>', '<img src=x onerror="a31Ran=1">', ''] },
  { kind: 'one word', lines: ['Om', '', ''] },
];
/** The names the designs were drawn with: never to be seen in a hall. */
const SAMPLE_NAMES = ['Nikhil', 'Jay Desai', 'Your name', 'Your role'];
/** Today, as a design with a date or a clock on it may say it. */
const today = (): string[] => {
  const now = new Date();
  const part = (o: Intl.DateTimeFormatOptions) => asRead(now.toLocaleString('en-AU', o));
  return [
    part({ day: 'numeric' }),
    part({ month: 'long', year: 'numeric' }),
    asRead(`${String(now.getHours() % 12 || 12)}:${String(now.getMinutes()).padStart(2, '0')}`),
  ];
};
/** Straight: a line's letters level within this share of the screen's height (1.6 px at 1080). */
const LEVEL = 0.0015;
/** The smallest the first line may be drawn, as a share of the screen's height, however long the name. */
const SMALLEST = 0.032;
/** A longest wait for a movement to end, past its own time. */
const SETTLE_MS = 400;

const only = process.env['A31_ONLY'];
/** Only the names hardest to fit, at rest: a quick look over every design. */
const resting = process.env['A31_RESTING'] === '1';
const HARDEST = ['long', 'three lines', 'Gujarati'];
const slower = Number(process.env['A31_CPU'] ?? 1);
let app: ElectronApplication;
let win: Page;
let hall: Page;
let stream: Page;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  // One colour space for the whole run: the Mac keeps a wide-colour screen's picture in one of its own for some designs,
  // and the same colours are then other numbers in a screenshot, though nothing on the screen differs.
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }, undefined, {}, [
    '--force-color-profile=srgb',
  ]));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
  // A picture behind them, never the Wallpaper: that covers everything, as Black-out does.
  const mediaId = await wallpaperAndPicture(win, mkdtempSync(join(tmpdir(), 'drashti-a31-lt-')));
  expect(
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'image', fit: 'fill', loop: false },
    }),
  ).toMatchObject({ ok: true });
  stream = await streamWatched(app, win);
  if (slower > 1)
    for (const page of [hall, stream]) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
    }
});
test.afterAll(async () => {
  await app.close();
});

/** Design `id` up with these lines, as the library's own template makes it. */
const show = async (id: string, key: string, lines: readonly string[]) => {
  const done = await dispatch(win, {
    type: 'showLowerThird',
    lowerThird: {
      id: `placeholder-a31-${key}`,
      lines,
      look: {
        text: '#ffffff',
        band: '#101828',
        bandOpacity: 1,
        font: 'Noto Sans',
        weight: 700,
        size: 5,
        align: 'left',
        bottom: 8,
        style: `lt30-${id}`,
      },
      where: 'both',
      animation: 'slide-left-steady',
    },
  });
  expect(done, `${id} goes up`).toMatchObject({ ok: true });
};

const gone = (page: Page) => expect(page.locator('[data-lt30]')).toHaveCount(0, { timeout: 15_000 });

/** Its first entrance, a name change and its exit, every frame judged. Returns the words as the change ended. */
async function moves(
  d: (typeof designs)[number],
  first: (typeof NAMES)[number],
  second: (typeof NAMES)[number],
  changeMs: number,
  before: Buffer,
) {
  const rec = await recordNeverBlank(app, [
    { name: 'hall', page: hall },
    { name: 'stream', page: stream },
  ]);
  rec.mark('in');
  await show(d.id, 'a', first.lines);
  await expect(hall.locator(`[data-lt30="${d.id}"]`)).toHaveCount(1);
  expect(asRead((await wordsOn(hall)).all), 'the next name is not there early').not.toContain(
    asRead(second.lines[0]),
  );
  await letTimePass(win, d.inMs + SETTLE_MS, 'its entrance');
  rec.mark('name change');
  await show(d.id, 'b', second.lines);
  await letTimePass(win, changeMs + SETTLE_MS, 'its name change');
  const changed = await wordsOn(hall);
  rec.mark('out');
  await dispatch(win, { type: 'hideLowerThird' });
  await letTimePass(win, d.inMs + SETTLE_MS, 'its exit');
  const report = await rec.stop();
  for (const name of ['hall', 'stream']) {
    const faults = faultsOf(screenOf(report, name));
    expect.soft(said(report, faults.black), `${name}: black frames`).toEqual([]);
    expect.soft(said(report, faults.blank), `${name}: blank frames`).toEqual([]);
    expect.soft(said(report, faults.gaps), `${name}: waits over 100 ms between frames`).toEqual([]);
  }
  await gone(hall);
  await letTimePass(win, SETTLE_MS, 'the hall is still again');
  expect.soft((await hall.screenshot()).equals(before), 'it leaves nothing behind').toBe(true);
  return changed;
}

for (const d of designs.filter((x) => !only || x.id === only))
  test(`${d.id} ${d.name}: every name, on the hall and the stream`, async () => {
    test.setTimeout(180_000);
    const changeMs = Math.max(d.inMs, ('nextMs' in d ? d.nextMs : 0) ?? 0, 2500);
    await dispatch(win, { type: 'hideLowerThird' });
    await gone(hall);
    await letTimePass(win, SETTLE_MS, 'the hall is still before it is kept');
    const before = await hall.screenshot();

    const [first, second] = NAMES;
    if (!first || !second) throw new Error('no names');
    const changed = resting ? undefined : await moves(d, first, second, changeMs, before);

    // Every kind of name, at rest.
    for (const [i, name] of NAMES.entries()) {
      if (resting && !HARDEST.includes(name.kind)) continue;
      await show(d.id, `n${String(i)}`, name.lines);
      await letTimePass(win, (i === 0 ? d.inMs : changeMs) + SETTLE_MS, 'it rests');
      const on = { hall: await wordsOn(hall), stream: await wordsOn(stream) };
      // Kept, passed or not, for the owner to look through.
      const picture = await hall.screenshot({
        path: join('test-results', 'a31-lower-third-pictures', `${d.id}-${name.kind.replace(' ', '-')}.png`),
      });
      expect.soft(picture.equals(before), `${name.kind} name: it is really seen on the hall`).toBe(false);
      const unseen = await unseenOn(hall, picture, on.hall.runs);
      const lines = name.lines.filter(Boolean);
      expect
        .soft(
          lines.map((line) => [line, unseenOf(line, on.hall.runs, unseen)]).filter(([, letters]) => letters),
          `${name.kind} name: every letter is seen`,
        )
        .toEqual([]);
      // Nothing is said that nobody typed: only the name's own lines, its first letters, and today.
      const said = new Set(on.hall.runs.map((r) => asRead(r.text)).filter((t) => /[\p{L}\p{N}]/u.test(t)));
      expect
        .soft(
          [...said].filter(
            (t) =>
              ![...lines, lines.slice(1).join('')].some((line) => asRead(line).includes(t)) &&
              !today().includes(t) &&
              !(Array.from(t).length <= 8 && Array.from(t).every((c) => asRead(lines[0] ?? '').includes(c))),
          ),
          `${name.kind} name: no words that nobody typed`,
        )
        .toEqual([]);
      for (const [screen, seen] of Object.entries(on)) {
        const at = `${name.kind} name on the ${screen}`;
        for (const line of name.lines.filter(Boolean))
          expect.soft(asRead(seen.text), `${at}: shows "${line}"`).toContain(asRead(line));
        for (const other of [...NAMES.filter((n) => n !== name).map((n) => n.lines[0]), ...SAMPLE_NAMES])
          expect.soft(asRead(seen.all), `${at}: not "${other}"`).not.toContain(asRead(other));
        expect.soft(seen.foreign, `${at}: its words stay words, never parts of the page`).toBe(0);
        expect
          .soft(
            seen.runs.filter((r) => r.lean > LEVEL).map((r) => `${r.text}: ${r.lean.toFixed(4)}`),
            `${at}: straight`,
          )
          .toEqual([]);
        expect
          .soft(
            seen.runs
              .filter((r) => r.left < 0 || r.right > 1 || r.top < 0 || r.bottom > 1)
              .map((r) => r.text),
            `${at}: nothing off the screen`,
          )
          .toEqual([]);
        const own = seen.runs.filter((r) => asRead(name.lines[0]).includes(asRead(r.text)) && asRead(r.text));
        const tallest = Math.max(0, ...own.map((r) => r.bottom - r.top));
        expect
          .soft(tallest, `${at}: its first line is large enough to read`)
          .toBeGreaterThanOrEqual(SMALLEST);
      }
      expect
        .soft(
          on.stream.runs.map((r) => r.text),
          `${name.kind}: the stream shows what the hall shows`,
        )
        .toEqual(on.hall.runs.map((r) => r.text));
      // The end of the name change above is this name's resting picture.
      if (changed && name === second)
        for (const [j, r] of on.hall.runs.entries())
          for (const side of ['left', 'right', 'top', 'bottom'] as const)
            expect
              .soft(changed.runs[j]?.[side] ?? NaN, `the name change ends where "${r.text}" rests (${side})`)
              .toBeCloseTo(r[side], 2);
    }
    expect(await hall.evaluate(() => 'a31Ran' in globalThis), 'no code in a name ever runs').toBe(false);
  });

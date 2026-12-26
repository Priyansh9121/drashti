import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOWER_THIRD_DESIGNS_30 } from '../../../src/shared/lower-thirds/lifecycle/lower-third-clock';
import { asRead, unseenOf, unseenOn, wordsOn } from '../every-colour/words';
import { dispatch, streamWatched, wallpaperAndPicture } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { engineState, holdClock } from '../helpers/shows/placeholder-slides';

const NAMES = [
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
] as const;
const LEVEL = 0.0015;
const SMALLEST = 0.032; // Owner/Claude 8714b2b6b8: actual first-line ink height.
const pictures = process.env['A30_FIT_PICTURES'];
const requested = process.env['A30_FIT_ONLY'];
const ids = requested
  ?.split(',')
  .map((id) => id.trim())
  .filter(Boolean);
if (requested !== undefined && !ids?.length) throw new Error('A30_FIT_ONLY must name catalogue IDs');
for (const id of ids ?? [])
  if (!LOWER_THIRD_DESIGNS_30.some((design) => design.id === id))
    throw new Error(`Unknown A30_FIT_ONLY design ${id}`);
const designs = LOWER_THIRD_DESIGNS_30.filter((design) => !ids || ids.includes(design.id));

let app: ElectronApplication;
let win: Page;
let hall: Page;
let stream: Page;
const runtimeErrors: string[] = [];
test.beforeAll(async () => {
  test.setTimeout(240_000);
  expect(LOWER_THIRD_DESIGNS_30.filter((design) => design.group !== 'film')).toHaveLength(94);
  if (pictures) mkdirSync(pictures, { recursive: true });
  // The windowed hall is 960 px wide, half a real hall. Two device pixels each draw it at 1920, as a hall's screen does:
  // at one (CI) a comma of a long name's second line is about a pixel of ink, too little to measure.
  ({ app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' },
    undefined,
    undefined,
    ['--force-device-scale-factor=2'],
  ));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
  // Whatever this computer's display leaves it: GitHub's Windows has 1024 × 768 pixels, half that at two pixels each.
  const cdp = await hall.context().newCDPSession(hall);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 960,
    height: 540,
    deviceScaleFactor: 2,
    mobile: false,
  });
  const mediaId = await wallpaperAndPicture(win, mkdtempSync(join(tmpdir(), 'drashti-a30-rest-fit-')));
  expect(
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'image', fit: 'fill', loop: false },
    }),
  ).toMatchObject({ ok: true });
  stream = await streamWatched(app, win);
  for (const page of [hall, stream]) {
    page.on('pageerror', (error) => runtimeErrors.push(error.stack ?? error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') {
        console.error('LOWER_THIRD_RENDERER_ERROR', message.text());
        if (message.text().startsWith('Render error in')) runtimeErrors.push(message.text());
      }
    });
  }
});
test.afterEach(() => {
  expect(runtimeErrors, 'Output runtime errors').toEqual([]);
});
test.afterAll(async () => {
  await holdClock(app, null);
  await app.close();
});

const currentDateWords = (at: number) => {
  const date = new Date(at);
  const part = (options: Intl.DateTimeFormatOptions) =>
    asRead(new Intl.DateTimeFormat('en-AU', options).format(date));
  return [
    part({ day: 'numeric' }),
    part({ month: 'long', year: 'numeric' }),
    asRead(`${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`),
  ];
};

for (const design of designs)
  test(`${design.id}: natural held rest fits every supplied letter on hall and stream`, async () => {
    const info = test.info();
    test.setTimeout(180_000);
    for (const name of NAMES) {
      await holdClock(app, null);
      await dispatch(win, { type: 'hideLowerThird' });
      await holdClock(app, Date.now() + 10_000);
      for (const page of [hall, stream])
        await expect(page.locator('[data-lt30]')).toHaveCount(0, { timeout: 15_000 });
      await holdClock(app, null);
      const layerId = `a30-rest-${design.id}-${name.kind}`;
      expect(
        await dispatch(win, {
          type: 'showLowerThird',
          lowerThird: {
            id: layerId,
            lines: name.lines,
            look: {
              text: '#ffffff',
              band: '#101828',
              bandOpacity: 0.85,
              font: 'Noto Sans',
              weight: 700,
              size: 5,
              align: 'left',
              bottom: 8,
              style: `lt30-${design.id}`,
            },
            where: 'both',
            animation: 'slide-left-steady',
          },
        }),
      ).toMatchObject({ ok: true });
      const shownAt = (await engineState(win)).layers.lowerThird?.shownAt;
      expect(shownAt).toBeGreaterThan(0);
      if (!shownAt) throw new Error('No native lower-third shownAt');
      const heldAt = shownAt + Math.max(design.inMs, design.nextMs ?? 0, 2500) + 1000;
      await holdClock(app, heldAt);
      expect(runtimeErrors, `${design.id}: output renderer remains healthy`).toEqual([]);
      const rendered: Awaited<ReturnType<typeof wordsOn>>[] = [];
      for (const [screen, page] of [
        ['hall', hall],
        ['stream', stream],
      ] as const) {
        const root = page.locator(`[data-lt30='${design.id}']`);
        await expect(root, `renderer exceptions: ${runtimeErrors.join('\n')}`).toHaveAttribute(
          'data-lt-id',
          layerId,
        );
        await expect(root).toHaveAttribute('data-lt-template-phase', 'hold');
        await expect(root).toHaveAttribute('data-lt-phase', 'still');
        // A film's drawing is made ready on the chip first, plate and words together (render/lower-third/films/late.ts).
        await expect(root).not.toHaveAttribute('data-film', 'waiting');
        await page.evaluate(() => document.fonts.ready);
        const seen = await wordsOn(page);
        const picture = await page.screenshot();
        if (pictures)
          writeFileSync(
            join(pictures, `${design.id}-${name.kind.replaceAll(' ', '-')}-${screen}.png`),
            picture,
          );
        await info.attach(`${design.id}-${name.kind}-${screen}`, { body: picture, contentType: 'image/png' });
        const unseen = await unseenOn(page, picture, seen.runs);
        const lines = name.lines.filter(Boolean);
        expect
          .soft(
            lines.map((line) => [line, unseenOf(line, seen.runs, unseen)]).filter(([, letters]) => letters),
            `${design.id} ${name.kind} ${screen}: every letter has visible ink`,
          )
          .toEqual([]);
        for (const line of lines)
          expect.soft(asRead(seen.text), `${screen}: full supplied ${line}`).toContain(asRead(line));
        expect.soft(seen.foreign, `${screen}: words remain inert text`).toBe(0);
        expect
          .soft(
            seen.runs.filter((run) => run.lean > LEVEL).map((run) => run.text),
            `${screen}: level words`,
          )
          .toEqual([]);
        expect
          .soft(
            seen.runs
              .filter((run) => run.left < 0 || run.right > 1 || run.top < 0 || run.bottom > 1)
              .map((run) => run.text),
            `${screen}: words within screen`,
          )
          .toEqual([]);
        const own = seen.runs.filter(
          (run) => asRead(name.lines[0]).includes(asRead(run.text)) && asRead(run.text),
        );
        expect
          .soft(
            Math.max(0, ...own.map((run) => run.bottom - run.top)),
            `${screen}: readable first-line height`,
          )
          .toBeGreaterThanOrEqual(SMALLEST);
        const said = new Set(
          seen.runs.map((run) => asRead(run.text)).filter((text) => /[\p{L}\p{N}]/u.test(text)),
        );
        expect
          .soft(
            [...said].filter(
              (text) =>
                ![...lines, lines.slice(1).join('')].some((line) => asRead(line).includes(text)) &&
                !currentDateWords(heldAt).includes(text) &&
                !(
                  Array.from(text).length <= 8 &&
                  Array.from(text).every((letter) => asRead(name.lines[0]).includes(letter))
                ),
            ),
            `${screen}: no invented labels or stale date`,
          )
          .toEqual([]);
        rendered.push(seen);
      }
      expect(
        rendered[1]?.runs.map((run) => run.text),
        'stream matches hall supplied words',
      ).toEqual(rendered[0]?.runs.map((run) => run.text));
    }
  });

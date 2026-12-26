import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { NEW_LOWER_THIRD } from '../../../src/shared/lower-thirds/lower-thirds';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  TIMER_SHOWS,
} from '../../../src/shared/messages-and-timers/timer-look';
import { timerElement } from '../../../src/shared/messages-and-timers/timer-slides';
import { movedClockArgs, setClockBy } from '../helpers/hard-clock';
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
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { engineState, goLive, holdClock, makeSlides } from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * What stands on the wall, against sums made outside Drashti (alpha.31, the hard clock tests): the time of day and the
 * countdowns to one over New Year, 29 February and the days the clocks change, in four zones; every count's first and
 * last seconds, in letters, in dots and in each animated timer; a computer that writes other digits; and the clock of a
 * computer set back and on in the middle of a show. Time is held or moved inside Drashti only. Run by hand:
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts hard-clock
 * A31_OUT=<folder> keeps pictures. Placeholder words and made pictures only.
 */

const OUT = process.env['A31_OUT'] ?? mkdtempSync(join(tmpdir(), 'a31-hard-clock-'));
mkdirSync(OUT, { recursive: true });

/**
 * Per zone: a moment, the time of day there, a time counted to, and what is left of it. Reckoned by Python's zoneinfo
 * from the zones' own tables, not by Drashti or this computer.
 */
const DAYS: Record<string, readonly (readonly [string, string, string, string])[]> = {
  'Australia/Sydney': [
    ['2026-12-31T12:59:30Z', '23:59', '00:00', '0:30'], // 2026-12-31 23:59:30
    ['2026-12-31T12:00:00Z', '23:00', '00:00', '1:00:00'], // 2026-12-31 23:00:00
    ['2026-12-31T13:00:01Z', '00:00', '00:00', '0:00'], // 2027-01-01 00:00:01
    ['2026-12-31T13:00:30Z', '00:00', '00:05', '4:30'], // 2027-01-01 00:00:30
    ['2026-12-31T08:29:01Z', '19:29', '19:30', '0:59'], // 2026-12-31 19:29:01
    ['2028-02-28T12:59:00Z', '23:59', '00:01', '2:00'], // 2028-02-28 23:59:00
    ['2028-02-29T01:00:00Z', '12:00', '19:30', '7:30:00'], // 2028-02-29 12:00:00
    ['2028-02-29T12:59:59Z', '23:59', '00:00', '0:01'], // 2028-02-29 23:59:59
    ['2028-02-29T13:00:00Z', '00:00', '00:00', '0:00'], // 2028-03-01 00:00:00
    ['2027-10-02T15:30:00Z', '01:30', '03:30', '1:00:00'], // 2027-10-03 01:30:00
    ['2027-10-02T15:59:59Z', '01:59', '03:00', '0:01'], // 2027-10-03 01:59:59
    ['2027-10-02T16:00:00Z', '03:00', '04:15', '1:15:00'], // 2027-10-03 03:00:00
    ['2027-04-03T14:30:00Z', '01:30', '04:00', '3:30:00'], // 2027-04-04 01:30:00
    ['2027-04-03T15:30:00Z', '02:30', '04:00', '2:30:00'], // 2027-04-04 02:30:00
    ['2027-04-03T16:30:00Z', '02:30', '04:00', '1:30:00'], // 2027-04-04 02:30:00 the second time
  ],
  'Europe/London': [
    ['2026-12-31T23:59:30Z', '23:59', '00:00', '0:30'], // 2026-12-31 23:59:30
    ['2026-12-31T23:00:00Z', '23:00', '00:00', '1:00:00'], // 2026-12-31 23:00:00
    ['2027-01-01T00:00:01Z', '00:00', '00:00', '0:00'], // 2027-01-01 00:00:01
    ['2027-01-01T00:00:30Z', '00:00', '00:05', '4:30'], // 2027-01-01 00:00:30
    ['2026-12-31T19:29:01Z', '19:29', '19:30', '0:59'], // 2026-12-31 19:29:01
    ['2028-02-28T23:59:00Z', '23:59', '00:01', '2:00'], // 2028-02-28 23:59:00
    ['2028-02-29T12:00:00Z', '12:00', '19:30', '7:30:00'], // 2028-02-29 12:00:00
    ['2028-02-29T23:59:59Z', '23:59', '00:00', '0:01'], // 2028-02-29 23:59:59
    ['2028-03-01T00:00:00Z', '00:00', '00:00', '0:00'], // 2028-03-01 00:00:00
    ['2027-03-28T00:30:00Z', '00:30', '03:00', '1:30:00'], // 2027-03-28 00:30:00
    ['2027-03-28T01:00:00Z', '02:00', '03:00', '1:00:00'], // 2027-03-28 02:00:00
    ['2027-10-30T23:30:00Z', '00:30', '03:00', '3:30:00'], // 2027-10-31 00:30:00
    ['2027-10-31T00:30:00Z', '01:30', '03:00', '2:30:00'], // 2027-10-31 01:30:00
    ['2027-10-31T01:30:00Z', '01:30', '03:00', '1:30:00'], // 2027-10-31 01:30:00 the second time
  ],
  'America/New_York': [
    ['2027-01-01T04:59:30Z', '23:59', '00:00', '0:30'], // 2026-12-31 23:59:30
    ['2027-01-01T04:00:00Z', '23:00', '00:00', '1:00:00'], // 2026-12-31 23:00:00
    ['2027-01-01T05:00:01Z', '00:00', '00:00', '0:00'], // 2027-01-01 00:00:01
    ['2027-01-01T05:00:30Z', '00:00', '00:05', '4:30'], // 2027-01-01 00:00:30
    ['2027-01-01T00:29:01Z', '19:29', '19:30', '0:59'], // 2026-12-31 19:29:01
    ['2028-02-29T04:59:00Z', '23:59', '00:01', '2:00'], // 2028-02-28 23:59:00
    ['2028-02-29T17:00:00Z', '12:00', '19:30', '7:30:00'], // 2028-02-29 12:00:00
    ['2028-03-01T04:59:59Z', '23:59', '00:00', '0:01'], // 2028-02-29 23:59:59
    ['2028-03-01T05:00:00Z', '00:00', '00:00', '0:00'], // 2028-03-01 00:00:00
    ['2027-03-14T06:30:00Z', '01:30', '04:00', '1:30:00'], // 2027-03-14 01:30:00
    ['2027-03-14T06:59:59Z', '01:59', '03:00', '0:01'], // 2027-03-14 01:59:59
    ['2027-11-07T05:30:00Z', '01:30', '03:00', '2:30:00'], // 2027-11-07 01:30:00
    ['2027-11-07T06:30:00Z', '01:30', '03:00', '1:30:00'], // 2027-11-07 01:30:00 the second time
  ],
  'Asia/Kolkata': [
    ['2026-12-31T18:29:30Z', '23:59', '00:00', '0:30'], // 2026-12-31 23:59:30
    ['2026-12-31T17:30:00Z', '23:00', '00:00', '1:00:00'], // 2026-12-31 23:00:00
    ['2026-12-31T18:30:01Z', '00:00', '00:00', '0:00'], // 2027-01-01 00:00:01
    ['2026-12-31T18:30:30Z', '00:00', '00:05', '4:30'], // 2027-01-01 00:00:30
    ['2026-12-31T13:59:01Z', '19:29', '19:30', '0:59'], // 2026-12-31 19:29:01
    ['2028-02-28T18:29:00Z', '23:59', '00:01', '2:00'], // 2028-02-28 23:59:00
    ['2028-02-29T06:30:00Z', '12:00', '19:30', '7:30:00'], // 2028-02-29 12:00:00
    ['2028-02-29T18:29:59Z', '23:59', '00:00', '0:01'], // 2028-02-29 23:59:59
    ['2028-02-29T18:30:00Z', '00:00', '00:00', '0:00'], // 2028-03-01 00:00:00
    ['2026-12-31T12:45:15Z', '18:15', '19:45', '1:29:45'], // 2026-12-31 18:15:15
    ['2027-03-27T20:00:00Z', '01:30', '03:00', '1:30:00'], // 2027-03-28 01:30:00
  ],
};

let app: ElectronApplication;
/** The same, for the close after each test: a test that is skipped has opened none. */
let opened: ElectronApplication | null = null;
let win: Page;
let hall: Page;

async function start(env: Record<string, string>, args: string[] = []): Promise<void> {
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', ...env }, undefined, {}, [
    ...args,
    ...PLAIN_COLOURS,
  ]));
  opened = app;
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
}
test.afterEach(async () => {
  await opened?.close();
  opened = null;
});

const run = (command: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) =>
  win.evaluate(async (command) => {
    const done = await (globalThis as PageGlobals).drashti.engine.dispatch(command);
    if (!done.ok) throw new Error(`${command.type}: ${done.message}`);
  }, command);

type Made = Parameters<PageGlobals['drashti']['timers']['create']>[0];
const LOOK: AudienceTimerLook = { ...DEFAULT_TIMER_LOOK, atZero: 'stay' };
const makeTimer = (more: Partial<Made> & { look?: AudienceTimerLook }) =>
  win.evaluate(
    async (timer) => {
      const made = await (globalThis as PageGlobals).drashti.timers.create(timer);
      if (!made.ok) throw new Error(made.message);
      return made.id;
    },
    {
      name: 'Placeholder timer',
      kind: 'countdown',
      durationMs: 60_000,
      targetTime: null,
      allowsOverrun: false,
      look: LOOK,
      ...more,
    } as Made,
  );
const startedAt = async (timerId: string) => {
  const at = (await engineState(win)).timers.find((t) => t.id === timerId)?.startedAt;
  if (at == null) throw new Error('the timer did not start');
  return at;
};

/** What the hall says the timer up shows: read as text, and whether it can be seen. */
const onTheWall = () =>
  hall.evaluate(() => {
    const layer = document.querySelector('[data-layer="timer"]');
    const e = layer?.querySelector<HTMLElement>('[data-testid="audience-timer-time"]');
    return layer && e ? (e.dataset['time'] ?? e.textContent) : 'nothing';
  });

/**
 * Each moment held in turn, and what the wall must say then. Two that must look the same never follow each other, so
 * what is read is always what the wall changed to, never what stood there before.
 */
async function readAt(
  what: string,
  wanted: readonly { at: number; says: string; when: string }[],
  read: () => Promise<string | null> = onTheWall,
): Promise<number> {
  const left = [...wanted];
  let last = '';
  let looked = 0;
  while (left.length > 0) {
    const i = left.findIndex((w) => w.says !== last);
    const next = i >= 0 ? left.splice(i, 1)[0] : wanted.find((w) => w.says !== last);
    if (!next) throw new Error(`${what}: every moment says the same`);
    await holdClock(app, next.at);
    await expect
      .poll(read, { message: `${what}, ${next.when}: the wall must say ${next.says}`, timeout: 15_000 })
      .toBe(next.says);
    last = next.says;
    looked++;
  }
  return looked;
}

/** "1:02:03", "4:05": a length in whole seconds. */
function clockwise(seconds: number): string {
  const s = Math.abs(seconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return `${seconds < 0 ? '-' : ''}${h > 0 ? `${String(h)}:${pad(m)}` : String(m)}:${pad(s % 60)}`;
}

for (const [zone, days] of Object.entries(DAYS))
  test(`in ${zone}: the time of day, and what is left until one, over New Year, 29 February and the clocks' changes`, async () => {
    test.setTimeout(420_000);
    await start({
      DRASHTI_TEST_CLOCK_HOLD: '1',
      TZ: zone,
      DRASHTI_TEST_CLOCK_STYLE: `en-GB ${zone}`,
    });
    const clock = await makeTimer({ kind: 'clock' });
    await run({ type: 'showAudienceTimer', timerId: clock });
    await readAt(
      `${zone}, the clock`,
      // An hour before ten has no nought before it, as English (Britain) writes it by CLDR 48: "1:30", "0:00".
      days.map(([at, says]) => ({ at: Date.parse(at), says: says.replace(/^0/u, ''), when: at })),
    );
    for (const until of new Set(days.map((d) => d[2]))) {
      const timerId = await makeTimer({ kind: 'countdown_to_time', targetTime: until });
      await run({ type: 'showAudienceTimer', timerId });
      const rows = days.filter((d) => d[2] === until);
      // A minute earlier of each too, so that one row alone is still a change.
      await readAt(
        `${zone}, until ${until}`,
        rows.flatMap(([at, , , says]) => {
          const [s = 0, m = 0, h = 0] = says.split(':').reverse().map(Number);
          const ms = Date.parse(at);
          const wanted = { at: ms, says, when: at };
          return says === '0:00'
            ? [wanted]
            : [
                wanted,
                { at: ms - 30_000, says: clockwise(h * 3600 + m * 60 + s + 30), when: `30 s before ${at}` },
              ];
        }),
      );
    }
    writeFileSync(join(OUT, `${zone.replace('/', '-')}.png`), await hall.screenshot());
  });

/** A31_PART=1/3: a third of the animated timers in one short turn; left out, all of them. */
const [PART = 1, OF = 1] = (process.env['A31_PART'] ?? '1/1').split('/').map(Number);

test('every count’s first and last seconds, in letters, in dots and in each animated timer', async () => {
  test.setTimeout(1_200_000);
  await start({ DRASHTI_TEST_CLOCK_HOLD: '1', TZ: 'Asia/Kolkata' });
  let looked = 0;
  const count = async (seconds: number, look: AudienceTimerLook, name: string, more: Partial<Made> = {}) => {
    const D = seconds * 1000;
    const timerId = await makeTimer({ durationMs: D, look, ...more });
    await run({ type: 'startTimer', timerId });
    await run({ type: 'showAudienceTimer', timerId });
    const from = await startedAt(timerId);
    const up = more.kind === 'countup';
    const over = more.allowsOverrun === true;
    // The dots, full screen: a countdown's last ten seconds stand alone, 10, 9 ... 1.
    const alone = (ms: number) => look.digits === 'dots' && !up && ms < D && D - ms <= 10_000;
    // What is left rounds up, what has gone rounds down, and past zero as what has gone.
    const says = (ms: number) =>
      up
        ? clockwise(Math.floor(ms / 1000))
        : alone(ms)
          ? String(Math.ceil((D - ms) / 1000))
          : ms <= D
            ? clockwise(Math.ceil((D - ms) / 1000))
            : over && ms - D >= 1000
              ? clockwise(-Math.floor((ms - D) / 1000))
              : '0:00';
    const edges = [0, 1, 999, 1000, 1001, 1999, 2000, D / 2];
    for (let s = 12; s >= 0; s--) edges.push(D - s * 1000 - 1, D - s * 1000, D - s * 1000 + 1);
    for (const at of [60, 3600, 36_000]) edges.push(D - at * 1000 - 1, D - at * 1000, D - at * 1000 + 1);
    edges.push(D + 1, D + 999, D + 1000, D + 61_000, D + 3_601_000);
    const moments = [...new Set(edges.map(Math.round))].filter((ms) => ms >= 0).sort((a, b) => a - b);
    looked += await readAt(
      `${name} of ${String(seconds)} s`,
      moments.map((ms) => ({ at: from + ms, says: says(ms), when: `${String(ms)} ms in` })),
    );
    if (seconds === 3605 && !up) await sheet(look.digits ?? 'letters', from, D);
    await run({ type: 'hideAudienceTimer' });
  };
  /**
   * What an animated timer says beside its picture is read above; what it draws only eyes can read. One sheet of
   * pictures each, 0.7 s into its second: 1:00:05, 1:00:00, 59:59, 1:01, 1:00, 0:59, 0:11 ... 0:01, 0:00, 0:00 after 61 s.
   */
  const sheet = async (name: string, from: number, D: number) => {
    const ffmpeg = testFfmpeg();
    if (!ffmpeg) throw new Error('no FFmpeg to lay the pictures out with');
    const dir = mkdtempSync(join(tmpdir(), 'a31-hard-clock-sheet-'));
    const lefts = [3605, 3600, 3599, 61, 60, 59, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, -61];
    for (const [i, left] of lefts.entries()) {
      await holdClock(app, from + D - left * 1000 + 700);
      await expect.poll(onTheWall).toBe(clockwise(Math.max(0, left)));
      await hall.evaluate(
        () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      );
      writeFileSync(join(dir, `${String(i).padStart(2, '0')}.png`), await hall.screenshot());
    }
    execFileSync(ffmpeg, [
      ...['-loglevel', 'error', '-y', '-i', join(dir, '%02d.png')],
      ...['-vf', 'scale=480:-2,tile=4x5:padding=6:color=gray', '-frames:v', '1'],
      join(OUT, `sheet ${name}.png`),
    ]);
  };
  // The letters and the dots with the first part.
  if (PART === 1) {
    for (const seconds of [1, 59, 60, 3599, 3600, 86_400]) {
      await count(seconds, LOOK, 'letters: a countdown');
      await count(seconds, { ...LOOK, digits: 'dots' }, 'dots: a countdown');
    }
    await count(60, LOOK, 'letters: a countdown going on past zero', { allowsOverrun: true });
    await count(3600, LOOK, 'letters: a count-up', { kind: 'countup' });
    await count(3605, LOOK, 'letters: a countdown');
  }
  const shows = TIMER_SHOWS.filter((_, i) => i % OF === PART - 1);
  for (const show of shows) await count(3605, { ...LOOK, digits: show }, `${show}: a countdown`);
  // The numbers looked at, for the report: never fewer than were asked for, 60 and more of each animated timer.
  expect(looked).toBeGreaterThan(60 * shows.length + (PART === 1 ? 700 : 0));
  writeFileSync(join(OUT, `counts-${String(PART)}-of-${String(OF)}.txt`), `${String(looked)} moments read\n`);
});

for (const [locale, zone] of [
  ['mr-IN', 'Asia/Kolkata'],
  ['ar-EG', 'Africa/Cairo'],
  ['fa-IR', 'Asia/Tehran'],
] as const)
  test(`on a computer in ${locale}: the time of day is the right one, in letters, dots and an animated clock`, async () => {
    test.setTimeout(420_000);
    await start({ DRASHTI_TEST_CLOCK_HOLD: '1', TZ: zone, DRASHTI_TEST_CLOCK_STYLE: `${locale} ${zone}` });
    /** Its digits in ours: every one of these scripts has its ten in a row. */
    const plain = (text: string | null) =>
      (text ?? '').replace(/\p{Nd}/gu, (d) => {
        let zero = d.codePointAt(0) ?? 0;
        while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && (d.codePointAt(0) ?? 0) - zero < 9) zero--;
        return String((d.codePointAt(0) ?? 0) - zero);
      });
    const offset = { 'Asia/Kolkata': 330, 'Africa/Cairo': 120, 'Asia/Tehran': 210 }[zone];
    for (const digits of ['letters', 'dots', TIMER_SHOWS[0]] as const) {
      const timerId = await makeTimer({ kind: 'clock', look: { ...LOOK, digits, place: 'full' } });
      await run({ type: 'showAudienceTimer', timerId });
      for (const [h, m] of [
        [23, 59],
        [0, 0],
        [9, 5],
        [16, 38],
      ] as const) {
        await holdClock(app, Date.UTC(2027, 0, 20, h, m, 30) - offset * 60_000);
        const minutes = String(m).padStart(2, '0');
        const right = new RegExp(`(^|\\D)(0?${String(h)}|0?${String(h % 12 || 12)}):${minutes}($|\\D)`, 'u');
        await expect
          .poll(async () => plain(await onTheWall()), {
            message: `${locale}, ${digits}: at ${String(h)}:${minutes} the wall says another time`,
            timeout: 15_000,
          })
          .toMatch(right);
      }
      writeFileSync(join(OUT, `${locale}-${digits}.png`), await hall.screenshot());
      await run({ type: 'hideAudienceTimer' });
    }
  });

const HOUR = 3_600_000;
/** What stands on the wall as the clock is set, each known by its element. */
const PARTS = [
  'video',
  '[data-layer="slide"] *',
  '[data-testid="lower-third-layer"]',
  '[data-testid="audience-timer-time"]',
  '[data-layer="messages"] *',
];
interface Marked {
  hardParts?: () => { other: string[]; jumps: number };
}
interface Seen {
  at: number;
  /** The computer's clock, as it is set then. */
  now: number;
  time: string;
  timer: number;
  video: number;
  playing: boolean;
  slide: string;
  /** Each time on the slide, by the digits that stand there now. */
  times: string[];
  message: string;
  third: string;
}

/** Every frame of the wall for `ms`: what it shows, by the page's own clock, which nobody can set. */
const watch = (ms: number) =>
  hall.evaluate(
    (ms) =>
      new Promise<Seen[]>((done) => {
        const seen: Seen[] = [];
        const until = performance.now() + ms;
        const shown = (e: Element | null) => {
          let o = e ? 1 : 0;
          for (let x = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
          return o;
        };
        const look = () => {
          const time = document.querySelector<HTMLElement>('[data-testid="audience-timer-time"]');
          const v = document.querySelector('video');
          const words = (where: string) => {
            const e = document.querySelector<HTMLElement>(where);
            return e && shown(e) > 0.9 ? e.innerText.replace(/\s+/gu, ' ').trim() : '';
          };
          seen.push({
            at: performance.now(),
            now: Date.now(),
            // An animated one is drawn in dots of its own, and says beside them what it draws.
            time: [time?.textContent, time?.dataset['time']].find(Boolean) ?? '',
            timer: shown(time),
            video: v?.currentTime ?? -1,
            playing: v !== null && !v.paused && !v.ended,
            slide: words('[data-layer="slide"]'),
            times: [...document.querySelectorAll('[data-layer="slide"] [data-timer-element]')].map((e) =>
              [...e.querySelectorAll('[data-digit-now]')].map((d) => d.textContent).join(''),
            ),
            message: words('[data-layer="messages"]'),
            third: words('[data-testid="lower-third-layer"]'),
          });
          if (performance.now() < until) requestAnimationFrame(look);
          else done(seen);
        };
        look();
      }),
    ms,
  );
/** A moment of this computer's own clock, by the one of the hall's page that nobody can set. */
const onTheHall = (at: number) =>
  hall.evaluate((at) => {
    const real = (globalThis as { hardClock?: { real: () => number } }).hardClock?.real() ?? Date.now();
    return performance.now() - (real - at);
  }, at);
const seconds = (text: string) => text.split(':').reduce((s, n) => s * 60 + Number(n), 0);

test('the computer’s clock set back and on in the middle of a show: nothing on the wall minds', async () => {
  test.setTimeout(900_000);
  await start({}, movedClockArgs());
  const dir = mkdtempSync(join(tmpdir(), 'a31-hard-clock-media-'));
  const video = await makeTestVideo(hall, join(dir, 'Placeholder background.mp4'), {
    seconds: 120,
    width: 640,
    height: 360,
    fps: 30,
    h264: true,
  });
  const [mediaId = ''] = await importAndGetIds(win, [video]);
  const deck = await makeSlides(win, 'Placeholder deck', [{ words: 'Placeholder one' }], {
    kind: 'dissolve',
    durationMs: 700,
  });
  const timerId = await makeTimer({ durationMs: 1_200_000, look: { ...LOOK, place: 'top-right' } });
  const wrong: string[] = [];
  let by = 0;
  for (const [name, step] of [
    ['an hour back', -HOUR],
    ['an hour on', HOUR],
    ['a day on', 24 * HOUR],
    ['a day back', -24 * HOUR],
    ['ten years back', -3653 * 24 * HOUR],
    ['ten years on', 3653 * 24 * HOUR],
  ] as const) {
    await run({ type: 'clearAll' });
    await run({ type: 'resetTimer', timerId });
    await run({
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: false },
    });
    await goLive(win, deck, 0);
    await run({
      type: 'showLowerThird',
      lowerThird: { ...NEW_LOWER_THIRD, id: `third ${name}`, lines: ['Placeholder name', '', ''] },
    });
    await run({ type: 'startTimer', timerId });
    await run({ type: 'showAudienceTimer', timerId });
    await run({ type: 'showMessage', message: { id: 'm', text: 'Placeholder message', seconds: 600 } });
    await expect
      .poll(async () => (await watch(0))[0], { timeout: 30_000 })
      .toMatchObject({ timer: 1, playing: true, slide: 'Placeholder one', message: 'Placeholder message' });
    await expect
      .poll(async () => (await watch(0))[0]?.third, { timeout: 30_000 })
      .toContain('Placeholder name');
    const [was] = (await watch(1000)).slice(-1);
    if (!was) throw new Error('nothing seen');
    await hall.evaluate((parts) => {
      const kept = parts.map((where) => document.querySelector(where));
      let jumps = 0;
      const video = document.querySelector('video');
      for (const event of ['seeking', 'emptied', 'loadstart', 'pause'])
        video?.addEventListener(event, () => {
          jumps += 1;
        });
      (globalThis as Marked).hardParts = () => ({
        other: parts.filter((where, i) => kept[i] === null || document.querySelector(where) !== kept[i]),
        jumps,
      });
    }, PARTS);
    const after = watch(10_500);
    by += step;
    const set = await onTheHall(await setClockBy(app, by));
    // The step was there to be minded, on the wall's page and in Main.
    for (const told of [await hall.evaluate(() => Date.now()), await app.evaluate(() => Date.now())])
      expect(Math.abs(told - Date.now() - by), `${name}: the clock was not set`).toBeLessThan(2000);
    const seen = await after;
    writeFileSync(join(OUT, `step ${name}.png`), await hall.screenshot());
    writeFileSync(join(OUT, `step ${name}.json`), JSON.stringify({ was, set, seen }, null, 1));
    // Every frame of them, those before Main has seen that its clock was set too.
    const later = seen;
    const say = (what: string, bad: Seen[]) => {
      if (bad.length > 0)
        wrong.push(
          `${name}: ${what} in ${String(bad.length)} of ${String(later.length)} frames, as at ${String(Math.round((bad[0]?.at ?? 0) - set))} ms: ${JSON.stringify(bad[0])}`,
        );
    };
    expect(later.length, `${name}: too few frames to judge by`).toBeGreaterThan(20);
    say(
      'the countdown cannot be seen',
      later.filter((s) => s.timer < 0.99),
    );
    say(
      'the countdown says another time',
      later.filter((s) => Math.abs(seconds(was.time) - (s.at - was.at) / 1000 - seconds(s.time)) > 1.5),
    );
    say(
      'the video stands',
      later.filter((s) => !s.playing),
    );
    say(
      'the video is at another place',
      later.filter((s) => Math.abs(was.video + (s.at - was.at) / 1000 - s.video) > 1),
    );
    const { other, jumps } = await hall.evaluate(
      () => (globalThis as Marked).hardParts?.() ?? { other: ['nothing was marked'], jumps: 0 },
    );
    if (other.length > 0) wrong.push(`${name}: drawn anew: ${other.join(', ')}`);
    if (jumps > 0)
      wrong.push(`${name}: the video was sent elsewhere, stopped or loaded again: ${String(jumps)} times`);
    say(
      'the slide is gone',
      seen.filter((s) => s.slide !== was.slide),
    );
    say(
      'the message is gone',
      seen.filter((s) => s.message !== was.message),
    );
    say(
      'the lower third is gone',
      seen.filter((s) => s.third !== was.third),
    );
  }
  expect(wrong).toEqual([]);
});

test('a countdown pressed in its last second, frame by frame: longer, shorter, paused, and two that end together', async () => {
  test.setTimeout(300_000);
  await start({});
  /** Each change of what the wall says for `ms`, by the clock of this computer. */
  const words = (ms: number) =>
    hall.evaluate(
      (ms) =>
        new Promise<{ at: number; says: string; slide: string }[]>((done) => {
          const seen: { at: number; says: string; slide: string }[] = [];
          const until = performance.now() + ms;
          const look = () => {
            const at = Date.now();
            const time = document.querySelector<HTMLElement>('[data-testid="audience-timer-time"]');
            const says = time?.textContent ?? 'nothing';
            const slide =
              document
                .querySelector<HTMLElement>('[data-layer="slide"]')
                ?.innerText.replace(/\s+/gu, ' ')
                .trim() ?? '';
            const last = seen.at(-1);
            if (last?.says !== says || last.slide !== slide) seen.push({ at, says, slide });
            if (performance.now() < until) requestAnimationFrame(look);
            else done(seen);
          };
          look();
        }),
      ms,
    );
  /** Runs `press` when `left` ms are left of the countdown, as near as this computer can, inside the page. */
  const pressAt = (at: number, timerId: string, press: 'pause' | 'reset' | number) =>
    win.evaluate(
      async ({ at, timerId, press, look }) => {
        const { drashti } = globalThis as PageGlobals;
        await new Promise<void>((done) => {
          const wait = () => {
            if (Date.now() >= at) done();
            else requestAnimationFrame(wait);
          };
          wait();
        });
        const answer =
          typeof press === 'number'
            ? await drashti.timers.update(timerId, {
                name: 'Placeholder timer',
                kind: 'countdown',
                durationMs: press,
                targetTime: null,
                allowsOverrun: false,
                look,
              })
            : await drashti.engine.dispatch({
                type: press === 'pause' ? 'pauseTimer' : 'resetTimer',
                timerId,
              });
        if (!answer.ok) throw new Error(answer.message);
      },
      { at, timerId, press, look: LOOK },
    );
  const length = 4000;
  for (const [name, press, left] of [
    ['a minute longer in its last second', length + 60_000, 500],
    ['a minute longer just before its zero', length + 60_000, 40],
    ['a minute longer just after its zero', length + 60_000, -60],
    ['shorter than what has gone, in its last second', 1000, 600],
    ['paused in its last second', 'pause', 500],
    ['paused at its zero', 'pause', 0],
    ['put back at its zero', 'reset', 0],
  ] as const) {
    const timerId = await makeTimer({ durationMs: length });
    await run({ type: 'showAudienceTimer', timerId });
    await run({ type: 'startTimer', timerId });
    const from = await startedAt(timerId);
    const seen = words(6500);
    await pressAt(from + length - left, timerId, press);
    const now = (await engineState(win)).timers.find((t) => t.id === timerId);
    if (!now) throw new Error('the timer is gone');
    const all = await seen;
    const end = Date.now();
    const what = `${name}: ${JSON.stringify(all.map((s) => [s.at - from, s.says]))}`;
    // What it says in the end, by the sum: what is left of its length now, from what Main says has gone of it.
    const gone = now.elapsedMs + (now.startedAt === null ? 0 : end - now.startedAt);
    const says = (at: number) => clockwise(Math.max(0, Math.ceil((now.durationMs - at) / 1000)));
    expect([says(gone), says(gone - 300)], what).toContain(all.at(-1)?.says);
    // Never a second twice, never one left out, and nothing else in between.
    const numbers = all.map((s) => s.says.split(':').reduce((n, x) => n * 60 + Number(x), 0));
    const jumps = numbers.filter((n, i) => i > 0 && n !== (numbers[i - 1] ?? 0) - 1).length;
    expect(jumps, `one jump at most, at the press: ${what}`).toBeLessThanOrEqual(1);
    await run({ type: 'hideAudienceTimer' });
  }

  // Two that end together, each bringing on the next slide: one slide, not two.
  const pair = [await makeTimer({ durationMs: 3000 }), await makeTimer({ durationMs: 3000 })];
  const deck = await makeSlides(
    win,
    'Placeholder pair',
    [
      {
        elements: pair.map((id, n) => ({
          ...timerElement(
            `pair-${String(n)}`,
            id,
            { x: 200, y: 200 + n * 400, width: 1500, height: 300 },
            { fontFamily: null, fontSize: 80, fontWeight: 500, color: '#fde68a', shadow: true },
            281,
            'middle',
          ),
          atZero: 'next' as const,
        })),
      },
      { words: 'Placeholder second' },
      { words: 'Placeholder third' },
    ],
    { kind: 'cut', durationMs: 0 },
  );
  await goLive(win, deck, 0);
  const seen = words(6000);
  await Promise.all(pair.map((timerId) => run({ type: 'startTimer', timerId })));
  const slides = [...new Set((await seen).map((s) => s.slide))];
  expect(slides.at(-1), slides.join(' | ')).toBe('Placeholder second');
  expect(slides.join(' ')).not.toContain('third');
});

/** Set, the clock is set at random for so long (A31_MINUTES), by this seed (A31_SEED); the show stays up all the while. */
const MINUTES = Number(process.env['A31_MINUTES'] ?? 0);
const SEED = Number(process.env['A31_SEED'] ?? 1);
const LENGTH = 120;

test('one show, and a clock that is set at random again and again: every frame of the hall', async () => {
  test.skip(MINUTES === 0, 'by hand: A31_MINUTES=60');
  test.setTimeout(MINUTES * 60_000 + 600_000);
  let state = SEED;
  const chance = () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
  const zone = 'Australia/Sydney';
  await start({ TZ: zone, DRASHTI_TEST_CLOCK_STYLE: `en-GB ${zone}` }, movedClockArgs());
  const dir = mkdtempSync(join(tmpdir(), 'a31-hard-clock-media-'));
  const file = join(dir, 'Placeholder background.mp4');
  const size = { seconds: LENGTH, width: 640, height: 360, fps: 30, h264: true };
  const [mediaId = ''] = await importAndGetIds(win, [await makeTestVideo(hall, file, size)]);
  const clock = await makeTimer({ kind: 'clock' });
  const place = { x: 200, y: 600, width: 1500, height: 300 };
  const ink = { fontFamily: null, fontSize: 80, fontWeight: 500, color: '#fde68a', shadow: true };
  const deck = await makeSlides(
    win,
    'Placeholder deck',
    [{ elements: [timerElement('time-of-day', clock, place, ink, 281, 'middle')] }],
    { kind: 'cut', durationMs: 0 },
  );
  const timerId = await makeTimer({ durationMs: 86_400_000, look: { ...LOOK, place: 'top-right' } });
  await run({
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  await goLive(win, deck, 0);
  await run({
    type: 'showLowerThird',
    lowerThird: { ...NEW_LOWER_THIRD, id: 'third', lines: ['Placeholder name', '', ''] },
  });
  await run({ type: 'startTimer', timerId });
  await run({ type: 'showAudienceTimer', timerId });
  await expect
    .poll(async () => (await watch(0))[0], { timeout: 30_000 })
    .toMatchObject({ timer: 1, playing: true, third: 'Placeholder name' });
  const [was] = (await watch(1000)).slice(-1);
  if (!was) throw new Error('nothing seen');
  const today = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  /** The time of day on a slide, right within so long after a minute or a step (ms). */
  const LATE = 1500;
  const wrong: string[] = [];
  let [by, steps, frames, sets] = [0, 0, 0, -Infinity];
  let [offTimer, offVideo, message] = [0, 0, { from: -Infinity, to: -Infinity, id: '' }];
  const end = was.at + MINUTES * 60_000;
  let at = was.at;
  while (at < end && wrong.length < 20) {
    // Up for some seconds of the show's own time, whatever the clock is set to meanwhile.
    if (at > message.to + 2000 && chance() < 0.4) {
      const seconds = 5 + Math.floor(chance() * 25);
      const id = `m${String(steps)}`;
      const from = await hall.evaluate(() => performance.now());
      await run({ type: 'showMessage', message: { id, text: `Placeholder ${id}`, seconds } });
      message = { from, to: from + seconds * 1000, id };
    }
    const looking = watch(4500 + chance() * 9000);
    // From 1.5 s to ten years, on or back, and never further than that from the right time.
    const step = Math.round(1500 * 210_000_000 ** chance()) * (chance() < 0.5 ? -1 : 1);
    by = Math.abs(by + step) > 3650 * 24 * HOUR ? 0 : by + step;
    const before = await onTheHall(await setClockBy(app, by));
    steps++;
    const seen = await looking;
    // By each frame's own clock: `before` is known to a millisecond, and a frame may come within it.
    const [first] = seen;
    const stepped = (f: Seen) => first && Math.abs(f.now - f.at - (first.now - first.at)) > 750;
    for (const f of seen) {
      frames++;
      const gone = (f.at - was.at) / 1000;
      const left = Math.abs(seconds(was.time) - gone - seconds(f.time));
      const round = (((was.video + gone - f.video) % LENGTH) + LENGTH) % LENGTH;
      const far = Math.min(round, LENGTH - round);
      offTimer = Math.max(offTimer, left);
      offVideo = Math.max(offVideo, far);
      const up = f.at > message.from + 1500 && f.at < message.to - 1000;
      const down = f.at > message.to + 1500;
      const says = [f.now, f.now - LATE].map((ms) => today.format(ms).replace(/^0/u, ''));
      const [time = ''] = f.times;
      const settled = !stepped(f) || f.at > before + LATE;
      const bad = [
        f.timer < 0.99 && 'the countdown cannot be seen',
        left > 1.5 && `the countdown is ${left.toFixed(2)} s out`,
        !f.playing && 'the video stands',
        far > 1 && `the video is ${far.toFixed(2)} s out`,
        f.third !== was.third && 'the lower third is gone',
        up && f.message !== `Placeholder ${message.id}` && 'the message is gone before its time',
        down && f.message !== '' && 'the message stays after its time',
        settled && !says.includes(time) && `the slide's time of day should be ${says.join(' or ')}`,
      ].find(Boolean);
      if (bad) {
        const when = `${((f.at - was.at) / 60_000).toFixed(2)} min, ${String(Math.round(f.at - before))} ms after step ${String(steps)} of ${String(step)} ms`;
        wrong.push(`${when}: ${bad}: ${JSON.stringify(f)}`);
        break;
      }
    }
    sets = before;
    at = seen.at(-1)?.at ?? at;
  }
  expect(sets, 'the clock was never set').toBeGreaterThan(0);
  const sum = `seed ${String(SEED)}: ${String(steps)} steps, ${String(frames)} frames in ${((at - was.at) / 60_000).toFixed(1)} min; the countdown at most ${offTimer.toFixed(2)} s out, the video ${offVideo.toFixed(2)} s`;
  writeFileSync(join(OUT, `chance-${String(SEED)}.txt`), [sum, ...wrong, ''].join('\n'));
  await hall.screenshot({ path: join(OUT, `chance-${String(SEED)}.png`) });
  expect(wrong, sum).toEqual([]);
});

/** A zone with its midnight soon, so that a real one is crossed, no clock held or moved: A31_MIDNIGHT=Asia/Kolkata. */
const MIDNIGHT = process.env['A31_MIDNIGHT'];

test('a real midnight, no clock held or moved: every frame from a minute before to two minutes after', async () => {
  test.skip(!MIDNIGHT, 'by hand: A31_MIDNIGHT=<a zone whose midnight is 4 to 30 minutes away>');
  const zone = MIDNIGHT ?? '';
  test.setTimeout(45 * 60_000);
  const there = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeStyle: 'medium', hourCycle: 'h23' });
  const now = Date.now();
  const midnight = Math.floor(now / 1000) * 1000 + (86_400 - seconds(there.format(now))) * 1000;
  const away = (midnight - now) / 60_000;
  expect(away, `midnight in ${zone} is ${away.toFixed(1)} minutes away`).toBeGreaterThan(4);
  expect(away, `midnight in ${zone} is ${away.toFixed(1)} minutes away`).toBeLessThan(30);
  await start({ TZ: zone, DRASHTI_TEST_CLOCK_STYLE: `en-GB ${zone}` });
  const dir = mkdtempSync(join(tmpdir(), 'a31-hard-clock-media-'));
  const file = join(dir, 'Placeholder background.mp4');
  const size = { seconds: LENGTH, width: 640, height: 360, fps: 30, h264: true };
  const [mediaId = ''] = await importAndGetIds(win, [await makeTestVideo(hall, file, size)]);
  const clock = await makeTimer({ kind: 'clock' });
  // Counts to a minute into the next day.
  const until = await makeTimer({ kind: 'countdown_to_time', targetTime: '00:01' });
  const animated = await makeTimer({
    kind: 'clock',
    look: { ...LOOK, digits: 'flaps', place: 'top-right' },
  });
  const place = { x: 200, y: 350, width: 1500, height: 300 };
  const ink = { fontFamily: null, fontSize: 80, fontWeight: 500, color: '#fde68a', shadow: true };
  const deck = await makeSlides(
    win,
    'Placeholder deck',
    [
      {
        elements: [
          timerElement('time-of-day', clock, place, ink, 281, 'middle'),
          timerElement('left', until, { ...place, y: 700 }, ink, 281, 'middle'),
        ],
      },
    ],
    { kind: 'cut', durationMs: 0 },
  );
  await run({
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  await goLive(win, deck, 0);
  await run({
    type: 'showLowerThird',
    lowerThird: { ...NEW_LOWER_THIRD, id: 'third', lines: ['Placeholder name', '', ''] },
  });
  await run({ type: 'showAudienceTimer', timerId: animated });
  await run({ type: 'showMessage', message: { id: 'm', text: 'Placeholder message', seconds: 3000 } });
  await expect
    .poll(async () => (await watch(0))[0], { timeout: 30_000 })
    .toMatchObject({ timer: 1, playing: true, third: 'Placeholder name', message: 'Placeholder message' });
  await expect
    .poll(() => Date.now(), { timeout: 31 * 60_000, intervals: [1000] })
    .toBeGreaterThan(midnight - 60_000);
  const looking = watch(180_000);
  for (const at of [-1000, 1500, 30_000, 62_000]) {
    await expect
      .poll(() => Date.now(), { timeout: 130_000, intervals: [100] })
      .toBeGreaterThan(midnight + at);
    writeFileSync(join(OUT, `midnight ${String(at / 1000)} s.png`), await hall.screenshot());
  }
  const seen = await looking;
  const wrong: string[] = [];
  const read = new Set<string>();
  const [first] = seen;
  if (!first) throw new Error('nothing seen');
  let far = 0;
  for (const f of seen) {
    const past = (f.now - midnight) / 1000;
    const left = Math.max(0, 60 - past);
    const [day = '', counted = ''] = f.times;
    const off = seconds(counted) - left;
    far = Math.max(far, Math.abs(off - 0.5));
    const time = (s: number) => {
      const m = Math.floor((86_400 + s) / 60) % 1440;
      return `${String(Math.floor(m / 60))}:${String(m % 60).padStart(2, '0')}`;
    };
    const says = [time(past), time(past - 1.5)];
    const round = (((first.video + (f.at - first.at) / 1000 - f.video) % LENGTH) + LENGTH) % LENGTH;
    read.add(`${day}, ${counted}, ${f.time}`);
    const bad = [
      f.timer < 0.99 && 'the animated clock cannot be seen',
      f.slide === '' && 'the slide cannot be seen',
      // Rounded up to a whole second, and at most a slow frame late.
      (off < -0.05 || off > 1.5) && `the countdown should have ${left.toFixed(2)} s left`,
      !says.includes(day) && `the slide should say ${says.join(' or ')}`,
      !says.includes(f.time) && `the animated clock should say ${says.join(' or ')}`,
      !f.playing && 'the video stands',
      Math.min(round, LENGTH - round) > 1 && 'the video jumped',
      f.third !== first.third && 'the lower third is gone',
      f.message !== first.message && 'the message is gone',
    ].filter(Boolean);
    if (bad.length > 0 && wrong.length < 20)
      wrong.push(`${past.toFixed(2)} s after midnight: ${bad.join(', ')}: ${JSON.stringify(f)}`);
  }
  const sum = `${zone}, ${new Date(midnight).toISOString()}: ${String(seen.length)} frames from ${((first.now - midnight) / 1000).toFixed(1)} s to ${(((seen.at(-1)?.now ?? 0) - midnight) / 1000).toFixed(1)} s, ${String(read.size)} different readings; the countdown at most ${far.toFixed(2)} s from the middle of its second`;
  writeFileSync(join(OUT, 'midnight.txt'), [sum, ...wrong, [...read].join(', '), ''].join('\n'));
  expect(wrong, sum).toEqual([]);
  // A minute before midnight and the one after it, second by second, and what stood at zero.
  expect(read.size, sum).toBeGreaterThan(100);
});

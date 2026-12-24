import { describe, expect, it } from 'vitest';
import { type AudienceTimerLook, DEFAULT_TIMER_LOOK } from '../../../../shared/timer-look';
import type { TimerState } from '../../../../shared/timers';
import { framesAhead, showStands } from './ahead';
import { END_MS } from './frame';
import { drawnFor, showMoment, standing } from './moment';

const T0 = new Date(2026, 11, 23, 19, 30, 0, 0).getTime();
const timer = (over: Partial<TimerState> = {}): TimerState => ({
  id: 't',
  name: 'Placeholder',
  kind: 'countdown',
  durationMs: 300_000,
  targetTime: null,
  allowsOverrun: false,
  startedAt: T0,
  elapsedMs: 0,
  ...over,
});
const at = (now: number, over: Partial<TimerState> = {}, look: Partial<AudienceTimerLook> = {}) =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, ...look },
      timer: timer(over),
      shownAt: T0 - 1000,
      style: { locale: 'en-US', timeZone: 'UTC', hour12: true } as never,
    },
    now,
    1920,
    1080,
  );
const ZERO = T0 + 300_000;

describe('the moment an animated timer draws', () => {
  it('has the time, what it was, how long ago it changed, and what is left', () => {
    expect(at(T0 + 57_400)).toMatchObject({
      text: '4:03',
      was: '4:04',
      since: 400,
      left: 242_600,
      past: null,
    });
    expect(at(T0 + 57_400).share).toBeCloseTo(242_600 / 300_000);
    expect(at(T0 + 57_400).t).toBe(58_400);
  });

  it.each([10_000, 5000, 3000, 60_000, 61_000, 600_000])(
    'has no number before its first, started at %i ms, until it changes',
    (durationMs) => {
      const first = at(T0, { startedAt: null, durationMs }).text;
      for (const since of [0, 1, 40, 400, 999])
        expect(at(T0 + since, { durationMs })).toMatchObject({ text: first, was: first, since: Infinity });
      expect(at(T0 + 1040, { durationMs })).toMatchObject({ was: first, since: 40 });
      // A count up too: its nought was there before it was started.
      expect(at(T0 + 40, { kind: 'countup' })).toMatchObject({ text: '0:00', was: '0:00', since: Infinity });
    },
  );

  it('goes on from a pause on the number it stood at, and starts anew in the middle of its end', () => {
    const elapsedMs = 293_030;
    const seven = { text: '0:07', was: '0:07', since: Infinity };
    expect(at(T0 + 9000, { startedAt: null, elapsedMs })).toMatchObject(seven);
    expect(at(T0 + 960, { elapsedMs })).toMatchObject(seven);
    expect(at(T0 + 1000, { elapsedMs })).toMatchObject({ text: '0:06', was: '0:07', since: 30 });
    expect(at(ZERO + 920, { startedAt: ZERO + 900, durationMs: 10_000 })).toMatchObject({
      ...{ text: '0:10', was: '0:10', since: Infinity },
      past: null,
    });
  });

  it('stands while it is paused or not started', () => {
    expect(at(T0 + 900, { startedAt: null })).toMatchObject({ text: '5:00', since: Infinity, left: 300_000 });
    expect(at(T0, { startedAt: null, elapsedMs: 121_300 })).toMatchObject({ text: '2:59', since: Infinity });
  });

  it.each(['stay', 'message', 'wallpaper', 'gone'] as const)(
    'plays its end whole when it does “%s” at zero',
    (atZero) => {
      const look = { atZero, zeroText: 'Placeholder' };
      expect(at(ZERO - 1, {}, look)).toMatchObject({ past: null, text: '0:01', message: false });
      // Wanted so: 0:00 stands only where the timer stays. Where it goes, or leaves the wallpaper, as under a message, the
      // finished scene is alone, so that no time comes back half made as it fades.
      for (const past of [0, 40, 1600, END_MS - 1, END_MS])
        expect(at(ZERO + past, {}, look)).toMatchObject({
          past,
          left: -past || 0,
          text: atZero === 'stay' ? '0:00' : '',
          message: atZero === 'message',
        });
      expect(at(ZERO + 60_000, {}, look).past).toBe(END_MS);
      // One that may count on below zero does so only when it stays.
      expect(at(ZERO + 2500, { allowsOverrun: true }, look).text).toBe(atZero === 'stay' ? '-0:02' : '');
    },
  );

  it('is over for one paused past zero, and for one with nothing to count', () => {
    expect(at(T0, { startedAt: null, elapsedMs: 300_100 }).past).toBe(END_MS);
    expect(at(T0, { startedAt: null, durationMs: 0 }).past).toBe(END_MS);
  });

  it('is never before its end’s beginning: one of no length, on a page whose clock is a little behind', () => {
    for (const early of [1, 40, 1388, 10_321])
      expect(at(T0 - early, { durationMs: 0 }).past, `${String(early)} ms`).toBe(0);
  });

  it('has no end for a clock, a count up and a countdown to no time', () => {
    const none = { left: null, share: 1, past: null };
    expect(at(T0, { kind: 'clock' })).toMatchObject(none);
    expect(at(T0 + 65_100, { kind: 'countup' })).toMatchObject({ ...none, text: '1:05' });
    expect(at(T0, { kind: 'countdown_to_time', startedAt: null })).toMatchObject(none);
    // Its digits alone, without the half of the day some computers write.
    expect(at(T0, { kind: 'clock' }).text).toMatch(/^\d{1,2}:\d{2}$/u);
  });

  it('has what a count up has counted, from its first second on, and still while it is paused', () => {
    const up = { kind: 'countup' } as const;
    expect(at(T0 + 400, up)).toMatchObject({ since: Infinity, counted: 400 });
    expect(at(T0 + 65_100, up)).toMatchObject({ since: 100, counted: 65_100 });
    for (const now of [T0, T0 + 1700])
      expect(at(now, { ...up, startedAt: null, elapsedMs: 5300 })).toMatchObject({ counted: 5300 });
    for (const over of [{}, { kind: 'clock' as const }]) expect(at(T0 + 900, over).counted).toBeNull();
  });

  it('has a clock in plain digits on a computer that writes its own', () => {
    for (const locale of ['mr', 'bn', 'fa', 'ar-EG', 'ar-SA', 'en-AU', 'gu', 'hi', 'fi', 'ko'])
      for (let minute = 0; minute < 24 * 60; minute += 7) {
        const now = Date.UTC(2026, 11, 31, 0, minute);
        const said = (language: string) =>
          showMoment(
            {
              look: DEFAULT_TIMER_LOOK,
              timer: timer({ kind: 'clock' }),
              shownAt: now,
              style: { locale: language, timeZone: 'Asia/Kolkata' },
            },
            now,
            1920,
            1080,
          ).text;
        // Of 24 hours or of 12, as the language has it.
        expect([said('en-GB'), said('en-IN')], locale).toContain(said(locale).replace(/^0(\d)/u, '$1'));
      }
  });

  it('keeps its own colours until the operator chooses others', () => {
    expect(at(ZERO - 5000)).toMatchObject({ color: null, warn: null });
    const look = { color: '#7fa6ff', warn: { fromMs: 30_000, color: '#ff5a3c' } };
    expect(at(ZERO - 31_000, {}, look)).toMatchObject({ color: '#7fa6ff', warn: null });
    expect(at(ZERO - 29_000, {}, look)).toMatchObject({ color: '#7fa6ff', warn: '#ff5a3c' });
  });

  it('leaves the top to a label, and never reaches out of the picture', () => {
    for (const label of ['', 'Placeholder ends in'])
      for (let size = -3; size <= 4; size++) {
        const { numbers: n } = at(T0, {}, { label, size });
        expect(n.y).toBeGreaterThanOrEqual(1080 * (label === '' ? 0.18 : 0.26));
        expect(n.y + n.h).toBeLessThanOrEqual(1080 * 0.95);
      }
  });
});

describe('a timer whose animation comes to stand on a slow page', () => {
  it('is drawn once more, standing, however far it was: under a message at zero and in the middle of a minute too', () => {
    const message = at(ZERO + 900, {}, { atZero: 'message', zeroText: 'Placeholder' });
    const clock = at(T0 + 60_050, { kind: 'clock' });
    for (const moving of [message, clock, at(T0 + 57_050)]) {
      expect(drawnFor(moving, true)).not.toBe(drawnFor(moving, false));
      expect(standing(moving)).toMatchObject({
        since: Infinity,
        t: 0,
        past: moving.past === null ? null : END_MS,
      });
    }
  });

  it('then only as its time, its warning or its end comes', () => {
    const look = { warn: { fromMs: 30_000, color: '#ff5a3c' } };
    const key = (now: number) => drawnFor(at(now, {}, look), true);
    expect(key(T0 + 1100)).toBe(key(T0 + 1900));
    expect(key(T0 + 1900)).not.toBe(key(T0 + 2100));
    expect(key(ZERO + 10)).toBe(key(ZERO + 3000));
    const none = at(T0, { startedAt: null }, look);
    expect(drawnFor({ ...none, warn: '#ff5a3c' }, true)).not.toBe(drawnFor(none, true));
  });
});

describe('the moments whose pictures are made before a timer goes up', () => {
  const ahead = (over: Partial<TimerState> = {}) =>
    framesAhead(
      { look: DEFAULT_TIMER_LOOK, timer: timer({ startedAt: null, ...over }), style: null },
      T0,
      960,
      540,
    );

  it('are its end, each of the last ten seconds, the last minute, and last the time it goes up with', () => {
    const frames = ahead();
    expect(frames.every((f) => f.w === 960 && f.h === 540)).toBe(true);
    expect(frames[0]).toMatchObject({ past: 300 });
    expect(frames.slice(1, 11).map((f) => Math.ceil((f.left ?? 0) / 1000))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(frames.some((f) => f.left === 45_000)).toBe(true);
    expect(frames.at(-1)).toMatchObject({ left: 300_000, past: null });
  });

  it('have every digit at the size it stands at', () => {
    for (const over of [
      {},
      { durationMs: 3_900_000 },
      { kind: 'clock' as const },
      { kind: 'countup' as const },
    ]) {
      const frames = ahead(over);
      const last = frames.at(-1);
      const alike = frames.filter((f) => f.left === last?.left);
      expect(new Set(alike.flatMap((f) => f.text.match(/\d/gu) ?? [])).size).toBe(10);
      expect(new Set(alike.map((f) => f.text.length)).size).toBe(1);
    }
  });

  it('are made only while the show stands still: not as something has just gone up, nor beside what moves', () => {
    const page = (up: string[], videos: { paused: boolean; ended: boolean }[] = []) =>
      ({
        querySelector: (asked: string) => asked.split(',').find((one) => up.includes(one)) ?? null,
        querySelectorAll: () => videos,
      }) as unknown as Document;
    expect(showStands(page([]), 60_000)).toBe(true);
    expect(showStands(page([], [{ paused: true, ended: false }]), 60_000)).toBe(true);
    // The next thing is up: a video still loads, a lower third comes in, a message slides.
    for (const since of [0, 60, 800, 2900]) expect(showStands(page([]), since)).toBe(false);
    for (const moving of [
      '[data-transition]',
      'canvas[data-timer-show]',
      '[data-testid="lower-third"]',
      '[data-testid="lower-third-layer"]',
      '[data-layer="pip"]',
    ])
      expect(showStands(page([moving]), 60_000)).toBe(false);
    // A hall whose background is a video has them ready too.
    expect(showStands(page([], [{ paused: false, ended: false }]), 60_000)).toBe(true);
  });

  it('end with where a timer stands that has been stopped on its way', () => {
    expect(ahead({ elapsedMs: 296_000 }).at(-1)).toMatchObject({ left: 4000 });
  });
});

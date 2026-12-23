import { afterAll, describe, expect, it } from 'vitest';
import { atOrPastZero, audienceTimerText, startTimeGone } from './audience-timer';
import { DEFAULT_TIMER_LOOK } from './timer-look';
import { changedAt, changesAt, formatTimer, type TimerState, timerValue, zeroAt } from './timers';

/*
 * The timers against sums of their own, at the clock's worst moments: over midnight and New Year, on 29 February, in the
 * hour that is skipped and the one that comes twice, in zones a half or three quarters of an hour off, at each length
 * there is an edge at, second by second. This computer's time zone is changed for this process alone (TZ).
 */

const HOME = process.env['TZ'];
afterAll(() => {
  if (HOME === undefined) delete process.env['TZ'];
  else process.env['TZ'] = HOME;
});

const S = 1000;
const MIN = 60 * S;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const timer = (t: Partial<TimerState>): TimerState => ({
  id: 't',
  name: 'Placeholder',
  kind: 'countdown',
  durationMs: 5 * MIN,
  targetTime: null,
  allowsOverrun: false,
  startedAt: null,
  elapsedMs: 0,
  ...t,
});
const until = (targetTime: string, allowsOverrun = false) =>
  timer({ kind: 'countdown_to_time', targetTime, allowsOverrun });

/** Whole seconds as a person writes them, worked out here and nowhere else. */
function written(seconds: number): string {
  const s = Math.abs(seconds);
  const [h, m, r] = [Math.trunc(s / 3600), Math.trunc(s / 60) % 60, s % 60];
  const two = (n: number) => (n < 10 ? `0${String(n)}` : String(n));
  return `${seconds < 0 ? '-' : ''}${h > 0 ? `${String(h)}:${two(m)}` : String(m)}:${two(r)}`;
}

/** The wall clock in a zone, by the zone's own table and not this process's: "2026-12-31 23:59:58". */
const walls = new Map<string, Intl.DateTimeFormat>();
function wall(zone: string, at: number): string {
  let f = walls.get(zone);
  if (!f) {
    const two = '2-digit' as const;
    f = new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone,
      year: 'numeric',
      month: two,
      day: two,
      hour: two,
      minute: two,
      second: two,
      hourCycle: 'h23',
    });
    walls.set(zone, f);
  }
  return f.format(at);
}
/** The first moment the wall clock of a zone shows this, from its day's start: walked to, minute by minute. */
function momentOf(zone: string, date: string, hhmm: string): number {
  const about = Date.parse(`${date}T${hhmm}:00Z`);
  for (let at = about - 15 * HOUR; at <= about + 15 * HOUR; at += MIN)
    if (wall(zone, at).slice(0, 16) === `${date} ${hhmm}`) return at;
  throw new Error(`${zone} has no ${date} ${hhmm}`);
}

describe('a countdown until a time, over midnight', () => {
  const zones = ['Australia/Sydney', 'Europe/London', 'America/New_York', 'Asia/Kolkata', 'Asia/Kathmandu'];
  it.each(zones)(
    '%s: New Year’s Eve until 00:00, each second of its last ten minutes and of the first',
    (zone) => {
      process.env['TZ'] = zone;
      const midnight = momentOf(zone, '2027-01-01', '00:00');
      for (let left = 600; left >= -600; left--) {
        const now = midnight - left * S;
        expect(formatTimer(until('00:00'), now), wall(zone, now)).toBe(written(Math.max(0, left)));
        expect(formatTimer(until('00:00', true), now), wall(zone, now)).toBe(written(left));
      }
      expect(zeroAt(until('00:00'), midnight - 5 * HOUR)).toBe(midnight);
      expect(startTimeGone('00:00', midnight - 5 * HOUR)).toBe(false);
      expect(startTimeGone('00:00', midnight)).toBe(true);
    },
  );
  it.each(zones)('%s: until ten past midnight, from ten to', (zone) => {
    process.env['TZ'] = zone;
    const end = momentOf(zone, '2027-01-01', '00:10');
    expect(formatTimer(until('00:10'), end - 20 * MIN)).toBe('20:00');
    expect(formatTimer(until('00:10'), end - 10 * MIN)).toBe('10:00');
    expect(formatTimer(until('00:10'), end)).toBe('0:00');
  });
  it.each(zones)('%s: one at zero before midnight is at zero after it, and counts on past it', (zone) => {
    process.env['TZ'] = zone;
    const end = momentOf(zone, '2026-12-31', '19:30');
    for (let gone = 0; gone <= 5 * 3600; gone += 7) {
      expect(formatTimer(until('19:30'), end + gone * S), wall(zone, end + gone * S)).toBe('0:00');
      expect(formatTimer(until('19:30', true), end + gone * S)).toBe(written(-gone));
    }
    expect(startTimeGone('19:30', end + 5 * HOUR)).toBe(true);
  });
  it.each(zones)('%s: the day before a morning, it counts to that morning', (zone) => {
    process.env['TZ'] = zone;
    const end = momentOf(zone, '2027-01-01', '05:30');
    expect(formatTimer(until('05:30'), end - 8 * HOUR)).toBe('8:00:00');
  });
  it('a time typed for the evening as if it were the morning is still said to have gone', () => {
    process.env['TZ'] = 'Australia/Sydney';
    // 8:30 typed at 20:05 for 20:30.
    expect(startTimeGone('8:30', momentOf('Australia/Sydney', '2026-12-27', '20:05'))).toBe(true);
  });
});

describe('a countdown until a time, on the days the clocks change', () => {
  // [zone, the day, a time after the change, ms from its midnight to that time]
  const days: [string, string, string, number][] = [
    ['Australia/Sydney', '2026-10-04', '19:30', 18.5 * HOUR],
    ['Australia/Sydney', '2027-04-04', '19:30', 20.5 * HOUR],
    ['Europe/London', '2027-03-28', '19:30', 18.5 * HOUR],
    ['Europe/London', '2026-10-25', '19:30', 20.5 * HOUR],
    ['America/New_York', '2027-03-14', '19:30', 18.5 * HOUR],
    ['America/New_York', '2026-11-01', '19:30', 20.5 * HOUR],
    ['Asia/Kolkata', '2027-03-28', '19:30', 19.5 * HOUR],
    ['Australia/Lord_Howe', '2026-10-04', '19:30', 19 * HOUR],
    ['Asia/Kathmandu', '2028-02-29', '19:30', 19.5 * HOUR],
    ['Australia/Sydney', '2028-02-29', '19:30', 19.5 * HOUR],
  ];
  it.each(days)('%s, %s', (zone, day, time, whole) => {
    process.env['TZ'] = zone;
    const midnight = momentOf(zone, day, '00:00');
    const end = midnight + whole;
    expect(wall(zone, end)).toBe(`${day} ${time}:00`);
    for (let at = midnight + 6 * HOUR; at < end; at += 61 * S)
      expect(formatTimer(until(time), at), wall(zone, at)).toBe(written((end - at) / S));
    // From the evening before, over a night an hour longer or shorter.
    expect(timerValue(until('06:00'), momentOf(zone, day, '06:00') - 9 * HOUR)).toBe(9 * HOUR);
  });
});

describe('what a countdown until any time shows, through a day and a half', () => {
  it.each(['Australia/Sydney', 'America/New_York', 'Asia/Kolkata'])('%s', (zone) => {
    process.env['TZ'] = zone;
    const from = momentOf(zone, '2026-12-31', '00:00');
    for (let of = 0; of < 24 * 60; of += 37) {
      const two = (n: number) => String(n).padStart(2, '0');
      const t = until(`${two(Math.floor(of / 60))}:${two(of % 60)}`, true);
      let before = timerValue(t, from);
      for (let at = from + MIN; at < from + 1.5 * DAY; at += MIN) {
        const value = timerValue(t, at);
        // It goes down by the minute; it only ever starts again hours after its zero, never under anybody's eyes.
        if (value !== before - MIN)
          expect(
            -before,
            `${t.targetTime ?? ''} at ${wall(zone, at)}: ${written(value / S)}`,
          ).toBeGreaterThan(5 * HOUR);
        const zero = zeroAt(t, at) ?? NaN;
        expect(wall(zone, zero).slice(11, 16)).toBe(t.targetTime);
        expect(value).toBe(zero - at);
        expect(atOrPastZero(t, at)).toBe(value <= 0);
        before = value;
      }
    }
  });
});

describe('a countdown and a count up, second by second', () => {
  const T0 = Date.UTC(2026, 11, 31, 12, 59, 59, 137);
  it.each([0, 1, 59, 60, 3599, 3600, 86_400])('of %d seconds, over its zero and past it', (whole) => {
    const run = { durationMs: whole * S, startedAt: T0 };
    const seconds = new Set([...Array(130).keys(), ...Array.from({ length: 130 }, (_, i) => whole - 65 + i)]);
    for (const gone of seconds) {
      if (gone < 0) continue;
      for (const part of [0, 1, 999]) {
        const at = T0 + gone * S + part;
        // Rounded up before zero, and down after it: 0:00 comes with the zero itself, -0:01 a second after.
        const shown = whole - gone;
        expect(formatTimer(timer(run), at), `${String(gone)} s ${String(part)} ms gone`).toBe(
          written(Math.max(0, shown)),
        );
        expect(formatTimer(timer({ ...run, allowsOverrun: true }), at)).toBe(written(shown));
        expect(formatTimer(timer({ ...run, kind: 'countup' }), at)).toBe(written(gone));
        // Paused at that moment, it stands there however long.
        expect(formatTimer(timer({ ...run, startedAt: null, elapsedMs: at - T0 }), at + 10 * DAY)).toBe(
          written(Math.max(0, shown)),
        );
      }
    }
  });
  it('says when it changes: exactly at the next moment its words do, and not before', () => {
    const kinds: TimerState[] = [
      timer({ durationMs: 61 * S, startedAt: T0 }),
      timer({ durationMs: 61 * S, startedAt: T0, elapsedMs: 777, allowsOverrun: true }),
      timer({ kind: 'countup', startedAt: T0, elapsedMs: 3_598_500 }),
    ];
    for (const t of kinds)
      for (let at = T0; at < T0 + 65 * S; at += 333) {
        const next = changesAt(t, at);
        if (next === null) {
          expect(timerValue(t, at)).toBe(0);
          continue;
        }
        expect(formatTimer(t, next - 1)).toBe(formatTimer(t, at));
        expect(formatTimer(t, next)).not.toBe(formatTimer(t, at));
        expect(changedAt(t, next)).toBe(next);
      }
  });
  it('in every way of writing it', () => {
    const t = timer({ durationMs: DAY, startedAt: T0 });
    const as = (format: 'auto' | 'mss' | 'hmmss', at: number) =>
      audienceTimerText({ ...DEFAULT_TIMER_LOOK, format }, t, at, null);
    expect(as('auto', T0)).toBe('24:00:00');
    expect(as('mss', T0)).toBe('1440:00');
    expect(as('hmmss', T0)).toBe('24:00:00');
    expect(as('auto', T0 + 1)).toBe('24:00:00');
    expect(as('auto', T0 + S)).toBe('23:59:59');
    expect(as('mss', T0 + DAY)).toBe('0:00');
    expect(as('hmmss', T0 + DAY)).toBe('0:00:00');
  });
});

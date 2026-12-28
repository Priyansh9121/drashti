import { describe, expect, it } from 'vitest';
import {
  atOrPastZero,
  audienceTimerShows,
  audienceTimerText,
  calmStrength,
  goesAt,
  launchSecond,
  lookOf,
  SHOW_CALM,
  showSize,
  startCountdownFields,
  startTimeGone,
  timeColor,
  timeLeftShare,
  timerDimmed,
  timerFadesAt,
  timeSize,
} from './audience-timer';
import { contrastRatio, over, WORDS_CONTRAST_AIM } from '../words/contrast';
import { initialEngineState, type Layers } from '../engine/state';
import {
  type AudienceTimerLook,
  audienceTimerLookSchema,
  DEFAULT_TIMER_LOOK,
  DIGITS_NAMES,
  digitsOf,
  readTimerLook,
  showOf,
  START_COUNTDOWN_LOOK,
  TIMER_DIGITS,
  TIMER_SHOWS,
  withDigits,
  spotOf,
  timerSpot,
} from './timer-look';
import { type TimerState, timerFieldsSchema } from './timers';

/*
 * A timer for the audience (Session 55, Part 15), as every screen draws it from the engine's time: its size, the
 * share of the time left for its ring or bar, its warning colour, its slow flash near the end, what it shows at zero,
 * and when the engine takes it off by itself; Countdown to the start (Q) as one of them.
 */

const T0 = 1_000_000;

const countdown = (extra: Partial<TimerState> = {}): TimerState => ({
  id: 't1',
  name: 'Placeholder activity',
  kind: 'countdown',
  durationMs: 120_000,
  targetTime: null,
  allowsOverrun: false,
  startedAt: T0,
  elapsedMs: 0,
  ...extra,
});

const look = (extra: Partial<AudienceTimerLook> = {}): AudienceTimerLook => ({
  ...DEFAULT_TIMER_LOOK,
  ...extra,
});

describe('a timer for the audience', () => {
  it('a timer with no look of its own has the default: full screen over what is up, staying at zero', () => {
    expect(lookOf({})).toBe(DEFAULT_TIMER_LOOK);
    expect(DEFAULT_TIMER_LOOK).toMatchObject({
      place: 'full',
      over: 'content',
      atZero: 'stay',
      stage: false,
    });
    expect(readTimerLook(undefined)).toBeUndefined();
    expect(readTimerLook({ place: 'nowhere' })).toBeUndefined();
    expect(audienceTimerLookSchema.safeParse(START_COUNTDOWN_LOOK).success).toBe(true);
  });

  it('is a quarter of the picture full screen, a tenth in a corner, a fifth bigger a step', () => {
    expect(timeSize({ place: 'full', size: 0 }, 1080)).toBe(259);
    expect(timeSize({ place: 'top-right', size: 0 }, 1080)).toBe(108);
    expect(timeSize({ place: 'top-right', size: 1 }, 1080)).toBe(130);
    expect(timeSize({ place: 'full', size: 99 }, 1080)).toBe(timeSize({ place: 'full', size: 4 }, 1080));
  });

  it('its ring or bar: the share left of a countdown’s length, or of a countdown to a time from when it was shown', () => {
    const t = countdown();
    expect(timeLeftShare(t, T0, T0)).toBe(1);
    expect(timeLeftShare(t, T0 + 30_000, T0)).toBe(0.75);
    expect(timeLeftShare(t, T0 + 200_000, T0)).toBe(0);
    expect(timeLeftShare({ ...t, kind: 'countup' }, T0, T0)).toBeNull();
    expect(timeLeftShare({ ...t, kind: 'clock' }, T0, T0)).toBeNull();
    const d = new Date(T0 + 40 * 60_000);
    d.setSeconds(0, 0);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const to = { ...t, kind: 'countdown_to_time' as const, targetTime: time, startedAt: null };
    const shownAt = d.getTime() - 20 * 60_000;
    expect(timeLeftShare(to, d.getTime() - 5 * 60_000, shownAt)).toBe(0.25);
  });

  it('turns its warning colour from its time left, and flashes slowly near the end only when asked', () => {
    const t = countdown();
    const warned = look({ warn: { fromMs: 60_000, color: '#f5a524' } });
    expect(timeColor(warned, t, T0 + 59_000)).toBe('#ffffff');
    expect(timeColor(warned, t, T0 + 60_000)).toBe('#f5a524');
    expect(timeColor(look({ warn: null }), t, T0 + 119_000)).toBe('#ffffff');
    expect(timeColor(warned, { ...t, kind: 'countup' }, T0 + 119_000)).toBe('#ffffff');
    // No flash unless asked.
    expect(timerDimmed(warned, t, T0 + 61_000)).toBe(false);
    const flashing = look({ warn: { fromMs: 60_000, color: '#f5a524' }, flash: true });
    // Before the warning: never; from it to 10 s past zero, on the engine clock's even seconds, a second each.
    expect(timerDimmed(flashing, t, T0 + 58_000)).toBe(false);
    const dims: boolean[] = [];
    for (let at = T0 + 60_000; at < T0 + 130_000; at += 1000) dims.push(timerDimmed(flashing, t, at + 500));
    expect(dims.filter(Boolean)).toHaveLength(35);
    expect(dims.some((d, i) => i > 0 && d === dims[i - 1])).toBe(false);
    expect(timerDimmed(flashing, t, T0 + 140_500)).toBe(false);
    // Paused: at no moment of its own, so no flash.
    expect(timerDimmed(flashing, { ...t, startedAt: null, elapsedMs: 100_000 }, T0 + 200_500)).toBe(false);
  });

  it('at zero: stays, shows its message, shows the wallpaper, or goes (the engine takes it off then)', () => {
    const t = countdown();
    expect(atOrPastZero(t, T0 + 119_999)).toBe(false);
    expect(atOrPastZero(t, T0 + 120_000)).toBe(true);
    expect(atOrPastZero({ ...t, startedAt: null, elapsedMs: 120_000 }, T0)).toBe(true);
    expect(atOrPastZero({ ...t, kind: 'countup' }, T0 + 999_999)).toBe(false);
    for (const atZero of ['stay', 'message', 'wallpaper', 'gone'] as const) {
      expect(audienceTimerShows(look({ atZero }), t, T0 + 1000)).toBe('time');
      expect(audienceTimerShows(look({ atZero }), t, T0 + 120_000)).toBe(atZero === 'stay' ? 'time' : atZero);
    }
    expect(goesAt(look({ atZero: 'gone' }), t, T0)).toBe(T0 + 120_000);
    expect(goesAt(look({ atZero: 'stay' }), t, T0)).toBeNull();
    expect(goesAt(look({ atZero: 'gone' }), { ...t, startedAt: null }, T0)).toBeNull();
  });

  it('taken off, fades from then; an animation gone by itself at zero plays its end first, and gives way to what goes up', () => {
    const zero = T0 + 120_000;
    const off = { layer: { timerId: 't1', shownAt: T0 }, at: zero };
    const from = (own: Partial<AudienceTimerLook>, at = zero, layers: Partial<Layers> = {}, run = {}) =>
      timerFadesAt(
        {
          layers: { ...initialEngineState().layers, ...layers },
          timers: [{ ...countdown({ ...run }), id: 't1', look: look({ atZero: 'gone', ...own }) }],
        },
        { ...off, at },
      );
    const show = { digits: 'rocket' } as const;
    expect(from({})).toBe(zero);
    expect(from({ digits: 'dots' })).toBe(zero);
    expect(from(show)).toBe(zero + 2800);
    // Hidden by hand, however near its zero, or no longer at that zero (reset since): from then.
    expect(from(show, zero - 100)).toBe(zero - 100);
    expect(from(show, zero + 100)).toBe(zero + 100);
    expect(from(show, zero, {}, { startedAt: null })).toBe(zero);
    // A slide up before it stays under it; one that goes up in it is seen at once.
    const slide = (shownAt: number, stepAt?: number) =>
      ({ slide: { shownAt, ...(stepAt === undefined ? {} : { stepAt }) } }) as Partial<Layers>;
    expect(from(show, zero, slide(zero - 5000))).toBe(zero + 2800);
    expect(from(show, zero, slide(zero + 700))).toBe(zero + 700);
    expect(from(show, zero, slide(zero - 5000, zero + 900))).toBe(zero + 900);
    expect(from(show, zero, { lowerThird: { shownAt: zero + 40 } } as Partial<Layers>)).toBe(zero + 40);
  });

  it('writes the time in its format', () => {
    const t = countdown({ durationMs: 65 * 60_000 });
    expect(audienceTimerText(look(), t, T0, null)).toBe('1:05:00');
    expect(audienceTimerText(look({ format: 'mss' }), t, T0, null)).toBe('65:00');
  });

  it('Countdown to the start refuses a time already come today (it would go at once)', () => {
    const now = new Date(2026, 9, 30, 19, 0, 0).getTime();
    expect(startTimeGone('18:59', now)).toBe(true);
    expect(startTimeGone('19:00', now)).toBe(true);
    expect(startTimeGone('19:01', now)).toBe(false);
    expect(startTimeGone('soon', now)).toBe(true);
  });

  it('Countdown to the start: a countdown to the sabha’s time over the wallpaper, on the stage too, gone at zero', () => {
    const fields = startCountdownFields('19:30');
    expect(fields).toMatchObject({
      name: 'Countdown to the start',
      kind: 'countdown_to_time',
      targetTime: '19:30',
    });
    expect(fields.look).toMatchObject({ over: 'wallpaper', atZero: 'gone', stage: true });
    expect(timerFieldsSchema.safeParse(fields).success).toBe(true);
  });
});

describe('a timer drawn in dots (alpha.31)', () => {
  const dots = look({ digits: 'dots' });

  it('a look says letters unless it says dots, and letters are never written into it', () => {
    expect(digitsOf(DEFAULT_TIMER_LOOK)).toBe('letters');
    expect(DEFAULT_TIMER_LOOK).not.toHaveProperty('digits');
    // As alpha.30 kept it: read whole, letters.
    expect(readTimerLook(JSON.parse(JSON.stringify(look())))).toEqual(look());
    expect(readTimerLook(dots)).toEqual(dots);
    expect(audienceTimerLookSchema.safeParse({ ...look(), digits: 'lamps' }).success).toBe(false);
    expect(withDigits(look(), 'dots')).toEqual(dots);
    expect(withDigits(dots, 'letters')).toEqual(look());
    expect(withDigits(dots, 'letters')).not.toHaveProperty('digits');
  });

  it('the others are animations, each with a name of its own; letters and dots are none', () => {
    expect([undefined, 'letters', 'dots'].map((digits) => showOf({ digits } as AudienceTimerLook))).toEqual([
      null,
      null,
      null,
    ]);
    expect(TIMER_SHOWS.map((digits) => showOf({ digits }))).toEqual([...TIMER_SHOWS]);
    expect(TIMER_SHOWS).toHaveLength(51);
    expect(new Set(Object.values(DIGITS_NAMES)).size).toBe(TIMER_DIGITS.length);
    for (const digits of TIMER_SHOWS) expect(readTimerLook(look({ digits }))).toEqual(look({ digits }));
  });

  it('stands where it was put by hand, as large as it was made, and is kept so', () => {
    const at = timerSpot(0.25, 0.8, 2);
    expect(timeSize({ place: 'free', size: 4, at }, 1080)).toBe(216);
    expect(showSize({ place: 'free', size: 4, at }, { width: 1920, height: 1080 })).toEqual({
      width: 998,
      height: 561,
    });
    // An animation is never wider than the picture.
    const widest = { place: 'free', size: 0, at: timerSpot(0.5, 0.5, 99) } as const;
    expect(showSize(widest, { width: 1920, height: 1080 }).width).toBeLessThanOrEqual(1920);
    expect(timerSpot(-1, 7, 0)).toEqual({ x: 0, y: 1, scale: 0.4 });
    const put = look({ place: 'free', at });
    expect(readTimerLook(JSON.parse(JSON.stringify(put)))).toEqual(put);
    // Not moved yet, it stands in the middle; what is no place is no look.
    expect(spotOf({})).toMatchObject({ x: 0.5, y: 0.5 });
    for (const bad of [
      { x: 2, y: 0, scale: 1 },
      { x: 0, y: 0 },
      { x: 0, y: 0, scale: 40 },
    ])
      expect(readTimerLook({ ...put, at: bad })).toBeUndefined();
  });

  it('an animation is the whole picture full screen, or a panel as wide as 16 by 9 in a corner', () => {
    const canvas = { width: 1440, height: 1080 };
    expect(showSize({ place: 'full', size: 3 }, canvas)).toEqual(canvas);
    expect(showSize({ place: 'top-left', size: 0 }, canvas)).toEqual({ width: 374, height: 210 });
    const largest = showSize({ place: 'top-left', size: 4 }, canvas);
    expect(largest.width).toBeLessThan(canvas.width * 0.6);
  });

  it('its last ten seconds stand alone, full screen: 10 to 1, each its own second', () => {
    const t = countdown();
    const at = (left: number) => launchSecond(dots, t, T0 + 120_000 - left);
    expect([10_001, 10_000, 9_001, 9_000, 1_001, 1_000, 1].map(at)).toEqual([null, 10, 10, 9, 2, 1, 1]);
    // At zero what its look says; one that goes by itself keeps its 1 while it goes.
    expect(at(0)).toBeNull();
    const gone = look({ digits: 'dots', atZero: 'gone' });
    expect(launchSecond(gone, t, T0 + 120_300)).toBe(1);
    expect(launchSecond(gone, t, T0 + 121_500)).toBeNull();
    expect(launchSecond(dots, countdown({ allowsOverrun: true }), T0 + 121_500)).toBeNull();
  });

  it('never in letters, in a corner, for a count up or a clock, or before it has begun; paused, its second stays', () => {
    const at = T0 + 115_500;
    expect(launchSecond(look(), countdown(), at)).toBeNull();
    expect(launchSecond(look({ digits: 'dots', place: 'top-left' }), countdown(), at)).toBeNull();
    expect(launchSecond(dots, countdown({ kind: 'countup' }), T0 + 5_000)).toBeNull();
    expect(launchSecond(dots, countdown({ kind: 'clock' }), at)).toBeNull();
    expect(launchSecond(dots, countdown({ durationMs: 6_000, startedAt: null }), at)).toBeNull();
    expect(launchSecond(dots, countdown({ startedAt: null, elapsedMs: 115_500 }), at)).toBe(5);
  });
});

describe('the calm behind the words over an animation', () => {
  it('keeps a label and a message in their usual colours at 7 to 1 over plain white, brighter than any show', () => {
    // The operator's own bright colours too: amber, a light blue, a soft green.
    const { labelColor, color } = DEFAULT_TIMER_LOOK;
    for (const words of [labelColor, color, '#f5a524', '#8ec5ff', '#7ddc9a'])
      expect(
        contrastRatio(words, over(SHOW_CALM, calmStrength(words), '#ffffff')),
        words,
      ).toBeGreaterThanOrEqual(WORDS_CONTRAST_AIM);
  });

  it('is no darker than the words need, so the show stays in sight behind them', () => {
    expect(calmStrength(DEFAULT_TIMER_LOOK.color)).toBeLessThan(0.72);
    expect(calmStrength(DEFAULT_TIMER_LOOK.labelColor)).toBeLessThan(0.8);
    expect(calmStrength('#101820')).toBe(0.78);
  });
});

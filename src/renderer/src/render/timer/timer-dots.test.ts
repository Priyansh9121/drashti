import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
} from '../../../../shared/messages-and-timers/timer-look';
import { initialEngineState } from '../../../../shared/engine/state';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { AudienceTimerView } from './AudienceTimer';
import { holdClock } from './clock';
import {
  boardChange,
  boardOf,
  LAMP_FADE_MS,
  lampFrame,
  lampPath,
  LAMPS_DOWN,
  launchCame,
  SETTLE_MS,
  SETTLE_SCALE,
  settleFrame,
} from './timer-dots';

/*
 * A timer drawn in dots (alpha.31): the lamps of every digit, the minus and the colon; only the lamps that differ
 * change; the last ten seconds alone; and a timer in letters drawn exactly as before.
 */

const CANVAS = { width: 1920, height: 1080 };
const T0 = 1_800_000_000_000;
const timer = (look: Partial<AudienceTimerLook>, extra: Partial<TimerState> = {}): TimerState => ({
  id: 't1',
  name: 'Placeholder timer',
  kind: 'countdown',
  durationMs: 300_000,
  targetTime: null,
  allowsOverrun: false,
  startedAt: T0,
  elapsedMs: 0,
  look: { ...DEFAULT_TIMER_LOOK, ...look },
  ...extra,
});
const DOTS = { digits: 'dots' } as const;

const drawn = (t: TimerState, at: number): string => {
  holdClock(at);
  return renderToStaticMarkup(
    createElement(AudienceTimerView, {
      layer: { timerId: 't1', shownAt: T0 - 10_000 },
      off: null,
      timers: [t],
      canvas: CANVAS,
    }),
  );
};
afterEach(() => {
  holdClock(null);
});

it('letters over what is up have their shadow on themselves, as large as they are; the dots and a corner as before', () => {
  // On the box round them it was as large as 16 px words: white digits were lost on a white page.
  const style = (html: string, id: string): string =>
    new RegExp(`data-testid="${id}"[^>]*? style="([^"]*)"`, 'u').exec(html)?.[1] ?? '';
  const shadow = 'text-shadow:0 0.03em 0.15em rgba(0, 0, 0, 0.8), 0 0 0.08em';
  for (const timeLeft of ['none', 'ring', 'bar'] as const) {
    const full = drawn(timer({ label: 'Placeholder label', timeLeft }), T0 + 1000);
    for (const id of ['audience-timer-time', 'audience-timer-label']) {
      expect(style(full, id), `${timeLeft} ${id}`).toContain(shadow);
      expect(style(full, id), `${timeLeft} ${id}`).toMatch(/font-size:\d/u);
    }
    expect(full.match(/text-shadow/gu), timeLeft).toHaveLength(2);
  }
  // Over the wallpaper none, as before; the dots and a corner have their plate, and the shadow they had.
  expect(drawn(timer({ over: 'wallpaper' }), T0 + 1000)).not.toContain('text-shadow');
  for (const look of [DOTS, { place: 'top-right' }] as const) {
    const html = drawn(timer({ label: 'Placeholder label', ...look }), T0 + 1000);
    expect(html.match(/text-shadow:[^;"]*/gu)).toEqual(['text-shadow:0 0.03em 0.15em rgba(0, 0, 0, 0.8)']);
  }
});

it('an animation’s end at zero plays on over what was up, and is gone once a slide has gone up in it', () => {
  const zero = T0 + 300_000;
  const ended = timer({ digits: 'volcano', atZero: 'gone' });
  const at = (ms: number, slideAt: number | null) => {
    holdClock(zero + ms);
    const state = initialEngineState();
    const slide = slideAt === null ? null : ({ shownAt: zero + slideAt } as typeof state.layers.slide);
    return renderToStaticMarkup(
      createElement(AudienceTimerView, {
        state: { ...state, timers: [ended], layers: { ...state.layers, slide } },
        layer: null,
        off: { layer: { timerId: 't1', shownAt: T0 }, at: zero },
        timers: [ended],
        canvas: CANVAS,
      }),
    ).includes('data-layer="timer"');
  };
  expect([at(3100, null), at(3200, null)]).toEqual([true, false]);
  expect([at(1300, -5000), at(1300, 1000), at(1400, 1000)]).toEqual([true, true, false]);
});

/** A board as its rows of lit ("#") and unlit (".") lamps, and no lamp (" "). */
function rows(text: string): string[] {
  const b = boardOf(text);
  if (!b) throw new Error(`no board for ${text}`);
  const lit = new Set<string>(b.lit);
  const all = new Set<string>(b.lamps);
  return Array.from({ length: LAMPS_DOWN }, (_, y) =>
    Array.from({ length: b.across }, (_x, x) => {
      const l = `${String(x)},${String(y)}`;
      return lit.has(l) ? '#' : all.has(l) ? '.' : ' ';
    }).join(''),
  );
}

describe('the board of lamps', () => {
  it('every digit is five lamps across and seven down', () => {
    expect(['0', '1', '2', '3', '4'].map((d) => rows(d).join('\n'))).toMatchInlineSnapshot(`
      [
        ".###.
      #...#
      #...#
      #...#
      #...#
      #...#
      .###.",
        "..#..
      .##..
      ..#..
      ..#..
      ..#..
      ..#..
      .###.",
        ".###.
      #...#
      ....#
      ...#.
      ..#..
      .#...
      #####",
        "#####
      ...#.
      ..#..
      ...#.
      ....#
      #...#
      .###.",
        "...#.
      ..##.
      .#.#.
      #..#.
      #####
      ...#.
      ...#.",
      ]
    `);
    expect(['5', '6', '7', '8', '9'].map((d) => rows(d).join('\n'))).toMatchInlineSnapshot(`
      [
        "#####
      #....
      ####.
      ....#
      ....#
      #...#
      .###.",
        "..##.
      .#...
      #....
      ####.
      #...#
      #...#
      .###.",
        "#####
      ....#
      ...#.
      ..#..
      .#...
      .#...
      .#...",
        ".###.
      #...#
      #...#
      .###.
      #...#
      #...#
      .###.",
        ".###.
      #...#
      #...#
      .####
      ....#
      ...#.
      .##..",
      ]
    `);
    for (const d of '0123456789') {
      const b = boardOf(d);
      expect(b?.across, d).toBe(5);
      expect(b?.lamps, d).toHaveLength(35);
    }
  });

  it('no two digits are nearly the same: four lamps or more tell any two apart, so they are read from far', () => {
    for (const a of '0123456789')
      for (const b of '0123456789') {
        if (a >= b) continue;
        const now = boardOf(a);
        const was = boardOf(b);
        if (!now || !was) throw new Error('no board');
        const change = boardChange(now, was);
        expect(change.on.length + change.off.length, `${a} and ${b}`).toBeGreaterThanOrEqual(4);
      }
  });

  it('the colon is two lamps, the minus three, with no unlit ones round them', () => {
    expect(boardOf(':')).toMatchObject({ across: 1, lit: ['0,2', '0,4'], lamps: ['0,2', '0,4'] });
    expect(boardOf('-')).toMatchObject({ across: 3, lit: ['0,3', '1,3', '2,3'] });
    expect(boardOf('-')?.lamps).toHaveLength(3);
    expect(rows('-0:05')).toEqual([
      '    .###.   .###. #####',
      '    #...#   #...# #....',
      '    #...# # #...# ####.',
      '### #...#   #...# ....#',
      '    #...# # #...# ....#',
      '    #...#   #...# #...#',
      '    .###.   .###. .###.',
    ]);
  });

  it('a clock’s morning, afternoon and narrow space have lamps; a word has none, and is drawn in letters', () => {
    expect(boardOf('7:05\u202fPM')?.shape).toBe('5 1 5 5 1 5 5');
    expect(boardOf('10:30 a.m.')).not.toBeNull();
    expect(boardOf('19 h 05')).toBeNull();
    expect(boardOf('')).toBeNull();
  });

  it('only the lamps that differ change; a board of another shape is there at once', () => {
    const at = (text: string) => {
      const b = boardOf(text);
      if (!b) throw new Error('no board');
      return b;
    };
    // 0:58 after 0:59: only the last digit's lamps.
    const change = boardChange(at('0:58'), at('0:59'));
    expect(change.on).toEqual(['14,4', '14,5', '18,5', '17,6']);
    expect(change.off).toEqual(['18,3', '17,5']);
    expect([...change.on, ...change.off].every((l) => Number(l.split(',')[0]) >= 14)).toBe(true);
    expect(new Set([...change.steady, ...change.on])).toEqual(new Set(at('0:58').lit));
    expect(new Set([...change.steady, ...change.off])).toEqual(new Set(at('0:59').lit));
    expect(boardChange(at('9:59'), at('10:00'))).toEqual({ steady: at('9:59').lit, on: [], off: [] });
    expect(boardChange(at('5:00'), null)).toEqual({ steady: at('5:00').lit, on: [], off: [] });
  });

  it('a lamp comes on and goes out in 120 ms, the two adding up to one: the board never dips or flashes', () => {
    expect(LAMP_FADE_MS).toBe(120);
    expect(lampFrame(0)).toEqual({ on: 0, off: 1 });
    expect(lampFrame(60)).toEqual({ on: 0.5, off: 0.5 });
    expect(lampFrame(120)).toEqual({ on: 1, off: 0 });
    expect(lampFrame(Infinity)).toEqual({ on: 1, off: 0 });
    for (let t = 0; t <= 130; t += 7) {
      const f = lampFrame(t);
      expect(f.on + f.off).toBeCloseTo(1, 10);
    }
  });

  it('lamps are one path of points, each at the middle of its place', () => {
    expect(lampPath(['0,2', '0,4'])).toBe('M0.5 2.5h0M0.5 4.5h0');
  });
});

describe('a timer in dots on the hall’s screens', () => {
  it('a time is one picture of a few paths, never an element a lamp', () => {
    const html = drawn(timer(DOTS), T0 + 500);
    expect(html).toContain('data-digits="dots"');
    expect(html).toContain('data-time="5:00"');
    expect(html).toContain('aria-label="5:00"');
    expect(html.match(/<svg/gu)).toHaveLength(1);
    expect(html).not.toContain('<circle');
    expect((html.match(/<path/gu) ?? []).length).toBe(2);
  });

  it('as its second turns, the lamps that change are drawn apart, and joined again after', () => {
    const turning = drawn(timer(DOTS), T0 + 1040);
    expect(turning).toContain('data-time="4:59"');
    expect(turning).toContain('data-lamps="on"');
    expect(turning).toContain('data-lamps="off"');
    expect(drawn(timer(DOTS), T0 + 1200)).not.toMatch(/data-lamps="(?:on|off)"/u);
    // Paused: still.
    expect(drawn(timer(DOTS, { startedAt: null, elapsedMs: 1000 }), T0 + 1040)).not.toMatch(
      /data-lamps="(?:on|off)"/u,
    );
  });

  it('the label, the ring, the bar, the warning and the message at zero go on working', () => {
    const ring = drawn(timer({ ...DOTS, label: 'Placeholder ends in', timeLeft: 'ring' }), T0 + 500);
    expect(ring).toContain('Placeholder ends in');
    expect(ring).toContain('data-time-left="ring"');
    expect(drawn(timer({ ...DOTS, timeLeft: 'bar' }), T0 + 500)).toContain('data-time-left="bar"');
    const warned = drawn(timer(DOTS), T0 + 245_500);
    expect(warned).toContain('data-warn="true"');
    expect(warned).toContain('stroke="#f5a524"');
    const zero = drawn(timer({ ...DOTS, atZero: 'message', zeroText: 'Placeholder over' }), T0 + 301_000);
    expect(zero).toContain('data-shows="message"');
    expect(zero).toContain('Placeholder over');
  });

  it('a count up has its dots too, and no seconds alone', () => {
    const html = drawn(timer(DOTS, { kind: 'countup' }), T0 + 5_500);
    expect(html).toContain('data-time="0:05"');
    expect(html).toContain('data-digits="dots"');
    expect(html).not.toContain('data-second');
  });

  it('letters are drawn exactly as a look kept before alpha.31 draws them, whatever the place and the time', () => {
    for (const place of ['full', 'top-right'] as const)
      for (const timeLeft of ['none', 'ring', 'bar'] as const)
        for (const at of [500, 1040, 245_500, 295_500, 300_500]) {
          const html = drawn(timer({ place, timeLeft, label: 'Placeholder' }), T0 + at);
          expect(html, `${place} ${timeLeft} ${String(at)}`).toBe(
            drawn(timer({ place, timeLeft, label: 'Placeholder', digits: 'letters' }), T0 + at),
          );
          expect(html).not.toContain('<path');
          expect(html).not.toContain('data-second');
          expect(html).not.toContain('0.72');
        }
  });
});

describe('the last ten seconds, full screen in dots', () => {
  const look = { ...DOTS, label: 'Placeholder ends in', timeLeft: 'ring', flash: true } as const;

  it('each second stands alone: no label, no ring, no flash, and its number large', () => {
    for (let n = 10; n >= 1; n--) {
      const html = drawn(timer(look), T0 + 300_000 - n * 1000 + 600);
      expect(html, String(n)).toContain(`data-second="${String(n)}"`);
      expect(html).toContain(`data-time="${String(n)}"`);
      expect(html).not.toContain('Placeholder ends in');
      expect(html).not.toContain('data-time-left');
      expect(html).not.toContain('data-dim');
      // Seven lamps down, 80 px from one to the next: over half of the picture's height.
      expect(html).toContain('height="560"');
    }
    expect(drawn(timer(look), T0 + 289_500)).toContain('data-time="0:11"');
    expect(drawn(timer(look), T0 + 300_500)).toContain('data-time="0:00"');
  });

  it('zero comes in the last second’s place with its own lamps, never turning from a 1 that was not there', () => {
    const zero = drawn(timer(look), T0 + 300_040);
    expect(zero).toContain('data-time="0:00"');
    expect(zero).toContain('data-timer-was');
    // Not the mark of the panel's own exits, whose styles (app.css) would fade it out at once, by their own clock.
    expect(zero).not.toContain('data-leaving');
    expect(zero).not.toMatch(/data-lamps="(?:on|off)"/u);
  });

  it('what stood there before goes as the next settles: the whole timer, then each second, then zero', () => {
    const t = timer(look);
    const lookOf = t.look ?? DEFAULT_TIMER_LOOK;
    expect(launchCame(lookOf, t, T0 + 290_100)).toMatchObject({ at: T0 + 290_000, second: null });
    expect(launchCame(lookOf, t, T0 + 291_100)).toMatchObject({ at: T0 + 291_000, second: 10 });
    expect(launchCame(lookOf, t, T0 + 299_249)).toMatchObject({ at: T0 + 299_000, second: 2 });
    expect(launchCame(lookOf, t, T0 + 300_010)).toMatchObject({ at: T0 + 300_000, second: 1 });
    // At rest between.
    for (const at of [200_010, 289_100, 290_250, 291_900, 300_250])
      expect(launchCame(lookOf, t, T0 + at), String(at)).toBeNull();
    // One of six seconds: from its own 0:06 as it starts, never from a 7.
    expect(launchCame(lookOf, timer(look, { durationMs: 6000 }), T0 + 5)).toMatchObject({ second: null });
    // One drawn in letters, or in a corner: never.
    expect(launchCame({ ...lookOf, digits: 'letters' }, t, T0 + 291_100)).toBeNull();
    expect(launchCame({ ...lookOf, place: 'top-left' }, t, T0 + 291_100)).toBeNull();
  });

  it('a second settles from a little bigger in a quarter of a second, and never shakes', () => {
    expect([SETTLE_MS, SETTLE_SCALE]).toEqual([250, 1.06]);
    expect(settleFrame(0)).toEqual({ opacity: 0, scale: 1.06, leaving: 1 });
    expect(settleFrame(250)).toEqual({ opacity: 1, scale: 1, leaving: 0 });
    let was = settleFrame(0);
    for (let t = 5; t <= 260; t += 5) {
      const f = settleFrame(t);
      expect(f.scale).toBeLessThanOrEqual(was.scale);
      expect(f.scale).toBeGreaterThanOrEqual(1);
      expect(f.opacity).toBeGreaterThanOrEqual(was.opacity);
      expect(f.leaving).toBeLessThanOrEqual(was.leaving);
      was = f;
    }
  });
});

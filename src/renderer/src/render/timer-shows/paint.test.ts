import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showSize } from '../../../../shared/messages-and-timers/audience-timer';
import type { RenderErrorReport } from '../../../../shared/help/render-errors';
import { DEFAULT_TIMER_LOOK, type TimerShow } from '../../../../shared/messages-and-timers/timer-look';
import { reportRenderError } from '../../ui/panels/render-errors';
import type { ShowFrame } from './frame';
import { canvasSize, drawShow } from './paint';
import { SHOWS } from './shows';
import { drawnBy, drawnWithin, inParts, makeComing, mayStop, soon } from './store';

const both = (seen: number, width: number, height: number) =>
  [false, true].map((small) => {
    const { w, h } = canvasSize(seen, width, height, small);
    return `${String(w)}x${String(h)}`;
  });

describe('the canvas of an animated timer', () => {
  it('is as sharp as it is seen, full HD at the most, and 1280 x 720 at the most on a slow page', () => {
    expect(both(1920, 1920, 1080)).toEqual(['1920x1080', '1280x720']);
    expect(both(3840, 3840, 2160)).toEqual(['1920x1080', '1280x720']);
    expect(both(1080, 1080, 1920)).toEqual(['1080x1920', '720x1280']);
    expect(both(1600, 1920, 1080)).toEqual(['1600x900', '1280x720']);
  });

  it('stays as it is where it is no larger than that: a corner’s, a phone’s, a small picture’s', () => {
    for (const size of [-3, 0, 4]) {
      const { width, height } = showSize(
        { ...DEFAULT_TIMER_LOOK, place: 'top-right', size },
        { width: 1920, height: 1080 },
      );
      const [full, small] = both(width, width, height);
      expect(small).toBe(full);
    }
    // A phone held upright, 390 points of three pixels each, and the operator's small pictures.
    expect(both(1170, 1920, 1080)).toEqual(['1170x658', '1170x658']);
    expect(both(320, 1920, 1080)).toEqual(['320x180', '320x180']);
  });

  it('has the same shape small, so that it lies over the very same place', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1920, 1200],
      [1024, 768],
      [3840, 1080],
      [1080, 1920],
    ] as const) {
      const small = canvasSize(w, w, h, true);
      expect(Math.abs(small.w / small.h / (w / h) - 1)).toBeLessThan(0.002);
    }
  });
});

describe('an animated timer whose drawing fails', () => {
  const FRAME: ShowFrame = {
    w: 640,
    h: 360,
    numbers: { x: 120, y: 90, w: 400, h: 180 },
    text: '0:45',
    was: '0:46',
    since: 500,
    left: 45_000,
    counted: null,
    share: 0.4,
    t: 75_000,
    past: null,
    message: false,
    color: null,
    warn: null,
    font: 'sans-serif',
  };
  /** A canvas that writes down what is written on it. */
  const paper = () => {
    const wrote: string[] = [];
    const ctx = new Proxy(
      { canvas: { width: 640, height: 360 }, fillText: (text: string) => wrote.push(text) },
      {
        get: (own, name) =>
          (Reflect.get(own, name) as unknown) ??
          (/^create|^measure/u.test(String(name))
            ? () => ({ addColorStop: () => undefined, width: 10 })
            : () => undefined),
        set: () => true,
      },
    ) as unknown as CanvasRenderingContext2D;
    return { ctx, wrote };
  };
  const breaks = (show: TimerShow) =>
    vi.spyOn(SHOWS, show).mockImplementation(() => {
      throw new ReferenceError('ours is not defined');
    });
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is its time alone, and said once on each page as its render errors are: which one it is, and why', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const sent: RenderErrorReport[] = [];
    reportRenderError('output', 'caught', (report) => {
      sent.push(report);
      return Promise.resolve(null);
    });
    breaks('volcano');
    breaks('rocket');
    for (let i = 0; i < 60; i++) {
      const { ctx, wrote } = paper();
      drawShow(ctx, 'volcano', FRAME);
      expect(wrote.join('')).toContain('0:45');
    }
    drawShow(paper().ctx, 'rocket', FRAME);
    expect(sent.map(({ where, kind, message }) => [where, kind, message])).toEqual([
      ['output', 'animation', 'volcano: ReferenceError: ours is not defined'],
      ['output', 'animation', 'rocket: ReferenceError: ours is not defined'],
    ]);
  });

  it('that only stops, its time being over, has not failed: nothing is said, and it goes on when it is drawn again', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let made = 0;
    vi.spyOn(SHOWS, 'fuse').mockImplementation(() => {
      while (made < 3) {
        made++;
        mayStop();
      }
    });
    const { ctx, wrote } = paper();
    const turns = [1, 2, 3, 4].map(() => drawnWithin(0, () => drawShow(ctx, 'fuse', FRAME)));
    expect(turns).toEqual([false, false, false, true]);
    expect(wrote).toEqual([]);
    // As a screen draws it, it never stops.
    made = 0;
    expect(drawShow(ctx, 'fuse', FRAME)).toBe(true);
    expect(made).toBe(3);
    expect(said).not.toHaveBeenCalled();
  });

  it('leaves nothing of it over the time, in a browser that cannot reset a canvas (Safari before 17)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    /** A canvas with a browser's own stack: a clip, where it was moved to and its alpha are saved with the rest. */
    let now = { clipped: false, moved: false, alpha: 1 };
    const stack: (typeof now)[] = [];
    const wrote: (typeof now & { text: string })[] = [];
    const own: Record<string, unknown> = {
      canvas: { width: 640, height: 360 },
      reset: undefined,
      save: () => stack.push({ ...now }),
      restore: () => {
        now = stack.pop() ?? now;
      },
      clip: () => {
        now.clipped = true;
      },
      translate: () => {
        now.moved = true;
      },
      setTransform: () => {
        now.moved = false;
      },
      fillText: (text: string) => wrote.push({ ...now, text }),
    };
    const ctx = new Proxy(own, {
      get: (_, name) =>
        name in own
          ? own[String(name)]
          : /^create|^measure/u.test(String(name))
            ? () => ({ addColorStop: () => undefined, width: 10 })
            : () => undefined,
      set: (_, name, value) => {
        if (name === 'globalAlpha') now.alpha = value as number;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    vi.spyOn(SHOWS, 'volcano').mockImplementation((on) => {
      // As far in as the shows go: a part of a part of a part.
      for (let i = 0; i < 6; i++) {
        on.save();
        on.translate(40, 40);
        on.clip();
        on.globalAlpha = 0.1;
      }
      throw new ReferenceError('ours is not defined');
    });
    for (let i = 0; i < 3; i++) {
      drawShow(ctx, 'volcano', FRAME);
      expect(wrote.map((one) => one.text).join('')).toBe('0:45');
      for (const one of wrote.splice(0))
        expect(one).toMatchObject({ clipped: false, moved: false, alpha: 1 });
      expect(stack).toEqual([]);
    }
  });

  it('is not asked for on a canvas of a few pixels, as a panel has while it opens: its time alone', () => {
    const drawn = vi.spyOn(SHOWS, 'volcano').mockImplementation(() => undefined);
    for (const [w, h, times] of [
      [2, 2, 0],
      [20, 11, 0],
      [27, 15, 0],
      [9, 640, 0],
      [64, 36, 1],
    ] as const) {
      drawn.mockClear();
      const { ctx, wrote } = paper();
      drawShow(ctx, 'volcano', { ...FRAME, w, h });
      expect(drawn, `${String(w)} x ${String(h)}`).toHaveBeenCalledTimes(times);
      expect(wrote.join('')).toBe(times === 0 ? '0:45' : '');
    }
  });
});

describe('a long picture made in parts for a moment that is still to come', () => {
  it('goes on where it stopped, whatever this and other timers draw in between', () => {
    let parts = 0;
    let begun = 0;
    // Each turn is over after one part.
    const turn = () => {
      try {
        return drawnWithin(-1, () => {
          drawnBy('lotus', () => {
            inParts(
              'petals',
              () => begun++,
              5,
              () => {
                parts++;
              },
            );
          });
          return true;
        });
      } catch {
        return false;
      }
    };
    for (let i = 0; i < 6; i++) {
      turn();
      // A frame of the lotus that is up, and a turn of another timer whose pictures are all here.
      drawnBy('lotus', () => undefined);
      drawnWithin(1000, () => {
        drawnBy('volcano', () => undefined);
        return true;
      });
    }
    expect({ begun, parts }).toEqual({ begun: 1, parts: 5 });
  });

  it('is made a little after each frame of the timer that is up, and holds none of them', () => {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    let [begun, parts, frames] = [0, 0, 0];
    const took: number[] = [];
    const frame = (make: () => void): boolean => {
      const from = now;
      drawnBy('diyas', () => {
        soon(make);
      });
      // Nothing is made in the drawing itself.
      expect(now).toBe(from);
      const done = makeComing();
      took.push(now - from);
      return done;
    };
    // Twenty parts of 2 ms: made at once, a frame would be held for 40.
    const next = () =>
      inParts(
        'the next number',
        () => begun++,
        20,
        () => {
          parts++;
          now += 2;
        },
      );
    while (!frame(next) && frames < 50) frames++;
    expect({ begun, parts }).toEqual({ begun: 1, parts: 20 });
    expect(Math.max(...took)).toBeLessThanOrEqual(4);
    // Nothing is asked for twice, and what is broken holds no frame.
    expect(makeComing()).toBe(true);
    expect(
      frame(() => {
        throw new Error('broken');
      }),
    ).toBe(true);
    clock.mockRestore();
  });
});

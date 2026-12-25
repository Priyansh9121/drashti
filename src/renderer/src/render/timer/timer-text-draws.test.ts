import type * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';

/*
 * sc-pout (alpha.29, E198): a timer's time, a stage clock and a stage timer box are drawn again only when what they show
 * changes. They read the engine's time ten times a second, as before, so every window still turns over within a tenth
 * of a second of the others; a stopped timer is not read at all until it starts (or the clock jumps). Before, each
 * was drawn again ten times a second whatever it showed.
 *
 * No page in a unit test: React's hooks are stood in for by the smallest working set (state, refs, effects), enough to
 * count the drawings a component asks for while time passes.
 */

const h = vi.hoisted(() => ({
  slots: [] as { v: unknown }[],
  index: 0,
  effects: [] as ({ deps: readonly unknown[] | undefined; cleanup: unknown } | undefined)[],
  effectIndex: 0,
  queued: [] as (() => void)[],
  draws: 0,
  again: (): void => undefined,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  const slot = <T>(make: () => T): { v: T } => {
    const k = h.index++;
    h.slots[k] ??= { v: make() };
    return h.slots[k] as { v: T };
  };
  const effect = (fn: () => unknown, deps?: readonly unknown[]) => {
    const k = h.effectIndex++;
    const prev = h.effects[k];
    const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, (prev.deps ?? [])[i]));
    if (!changed) return;
    h.queued.push(() => {
      if (prev && typeof prev.cleanup === 'function') (prev.cleanup as () => void)();
      h.effects[k] = { deps, cleanup: fn() };
    });
  };
  return {
    ...actual,
    useContext: () => null,
    useRef: <T>(initial: T) => slot(() => ({ current: initial })).v,
    useState: <T>(initial: T | (() => T)) => {
      const s = slot(() => (typeof initial === 'function' ? (initial as () => T)() : initial));
      const set = (next: T | ((was: T) => T)) => {
        const v = typeof next === 'function' ? (next as (was: T) => T)(s.v) : next;
        if (Object.is(v, s.v)) return;
        s.v = v;
        h.again();
      };
      return [s.v, set];
    },
    useEffect: effect,
    useLayoutEffect: effect,
  };
});

const { TimerText } = await import('./TimerText');
const { StageClockText } = await import('../stage-screen/StageClockText');
const { StageTimerText } = await import('../stage-screen/StageTimerText');
const { holdClock } = await import('./clock');
const { useTimerNow } = await import('./use-timer-now');
const { formatTimer } = await import('../../../../shared/messages-and-timers/timers');
const { flashDimmed } = await import('../../../../shared/stage/stage-timer');

interface Drawn {
  props: { children: unknown };
}

/** Draws `render` as React would (effects after each drawing), again whenever its state changes. */
function mount(render: () => unknown) {
  let last: unknown = null;
  const run = () => {
    h.index = 0;
    h.effectIndex = 0;
    h.queued = [];
    last = render();
    h.draws += 1;
    for (const f of h.queued) f();
  };
  h.again = run;
  run();
  return {
    redraws: () => h.draws - 1,
    text: () => String((last as Drawn).props.children),
    /** Drawn again with new props (as its parent would). */
    redraw: (next: () => unknown) => {
      render = next;
      run();
    },
    unmount: () => {
      for (const e of h.effects) if (e && typeof e.cleanup === 'function') (e.cleanup as () => void)();
    },
  };
}

const START = Date.UTC(2026, 11, 16, 10, 0, 0, 400);
const countdown = (over: Partial<TimerState> = {}): TimerState => ({
  id: 'placeholder-timer',
  name: 'Placeholder timer',
  kind: 'countdown',
  durationMs: 300_000,
  targetTime: null,
  allowsOverrun: false,
  startedAt: null,
  elapsedMs: 0,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(START);
  h.slots = [];
  h.effects = [];
  h.draws = 0;
});
afterEach(() => {
  holdClock(null);
  vi.useRealTimers();
});

describe('a timer is drawn again only when what it shows changes (E198)', () => {
  it('TimerText: a stopped timer is never drawn again by itself', () => {
    const view = mount(() => TimerText({ timer: countdown() }));
    vi.advanceTimersByTime(10_000);
    expect(view.text()).toBe('5:00');
    expect(view.redraws()).toBe(0);
    view.unmount();
  });

  it('TimerText: a running one is drawn once a second, within a tenth of a second of the second turning', () => {
    const timer = countdown({ startedAt: START });
    const view = mount(() => TimerText({ timer }));
    expect(view.text()).toBe('5:00');
    vi.advanceTimersByTime(999);
    expect(view.text()).toBe('5:00');
    vi.advanceTimersByTime(100);
    expect(view.text()).toBe('4:59');
    vi.advanceTimersByTime(8_901);
    expect(view.text()).toBe('4:50');
    expect(view.redraws()).toBe(10);
    view.unmount();
  });

  it('TimerText: started, it counts from then; paused, it stops being drawn', () => {
    const view = mount(() => TimerText({ timer: countdown() }));
    vi.advanceTimersByTime(5_000);
    const started = Date.now();
    view.redraw(() => TimerText({ timer: countdown({ startedAt: started }) }));
    expect(view.text()).toBe('5:00');
    vi.advanceTimersByTime(2_050);
    expect(view.text()).toBe('4:58');
    view.redraw(() => TimerText({ timer: countdown({ elapsedMs: 2_050 }) }));
    const after = view.redraws();
    vi.advanceTimersByTime(10_000);
    expect(view.text()).toBe('4:58');
    expect(view.redraws()).toBe(after);
    view.unmount();
  });

  it('TimerText: a clock jump draws it again at once', () => {
    const view = mount(() => TimerText({ timer: countdown({ startedAt: START }) }));
    holdClock(START + 61_000);
    expect(view.text()).toBe('3:59');
    view.unmount();
  });

  it('StageClockText: with seconds, once a second; without, once a minute', () => {
    const seconds = mount(() => StageClockText({ box: { hours: 24, seconds: true }, style: null }));
    vi.advanceTimersByTime(10_000);
    expect(seconds.redraws()).toBe(10);
    seconds.unmount();
    h.slots = [];
    h.effects = [];
    h.draws = 0;
    const minutes = mount(() => StageClockText({ box: { hours: 24 }, style: null }));
    vi.advanceTimersByTime(10_000);
    expect(minutes.redraws()).toBeLessThanOrEqual(1);
    minutes.unmount();
  });

  it('StageTimerText: a stopped timer is never drawn again by itself; a running one once a second', () => {
    const stopped = mount(() => StageTimerText({ box: { format: 'mss' }, timer: countdown() }));
    vi.advanceTimersByTime(10_000);
    expect(stopped.redraws()).toBe(0);
    stopped.unmount();
    h.slots = [];
    h.effects = [];
    h.draws = 0;
    const running = mount(() =>
      StageTimerText({ box: { format: 'mss' }, timer: countdown({ startedAt: START }) }),
    );
    vi.advanceTimersByTime(10_000);
    expect(running.redraws()).toBe(10);
    running.unmount();
  });

  /** A Timer on a slide, by its hook alone: its time, and whether its flash has it dimmed. */
  const OnSlide = ({ timer, flash = false }: { timer: TimerState; flash?: boolean }) => {
    const now = useTimerNow(timer, flash);
    return {
      props: { children: `${formatTimer(timer, now)}${flash && flashDimmed(timer, now) ? ' dim' : ''}` },
    };
  };

  it.each([
    ['a stage screen, a message', (timer: TimerState) => TimerText({ timer })],
    ['a stage timer box', (timer: TimerState) => StageTimerText({ box: { format: 'mss' }, timer })],
    ['a slide', (timer: TimerState) => OnSlide({ timer })],
  ])('one that ran out while the link was away shows its end, not its full time: %s', (_where, draw) => {
    const view = mount(() => draw(countdown({ durationMs: 7_000 })));
    expect(view.text()).toBe('0:07');
    vi.advanceTimersByTime(40_000);
    // Back: it was started and is over.
    view.redraw(() => draw(countdown({ durationMs: 7_000, startedAt: START + 5_000 })));
    expect(view.text()).toBe('0:00');
    const drawn = view.redraws();
    vi.advanceTimersByTime(30_000);
    expect([view.text(), view.redraws()]).toEqual(['0:00', drawn]);
    view.unmount();
  });

  it('a slide’s: once a second, as its second turns, and no more; also where the clock is late to turn', () => {
    const timer = countdown({ startedAt: START });
    const view = mount(() => OnSlide({ timer }));
    vi.advanceTimersByTime(10_005);
    expect([view.text(), view.redraws()]).toEqual(['4:50', 10]);
    // This computer's clock still says the time last drawn (Windows' turns every 15 ms): asked again.
    const drawnAt = Date.now() - 4;
    vi.advanceTimersByTime(980);
    vi.setSystemTime(drawnAt - 16);
    vi.advanceTimersByTime(17);
    vi.setSystemTime(drawnAt + 997);
    vi.advanceTimersByTime(3_000);
    expect(view.text()).toBe('4:47');
    view.unmount();
  });

  it('a slide’s flash at zero is drawn, though its time stands at 0:00: ten seconds, then no more', () => {
    const timer = countdown({ durationMs: 3_000, startedAt: START });
    const view = mount(() => OnSlide({ timer, flash: true }));
    const seen: string[] = [];
    vi.advanceTimersByTime(5);
    for (let s = 0; s < 16; s++) {
      vi.advanceTimersByTime(1_000);
      seen.push(view.text());
    }
    // 0:00 at 3.4 s past a whole second: dim on the clock's even seconds from the next one, whole at its end.
    expect(seen.slice(0, 3)).toEqual(['0:02', '0:01', '0:00']);
    expect(seen.filter((text) => text === '0:00 dim')).toHaveLength(5);
    expect(seen.slice(13)).toEqual(['0:00', '0:00', '0:00']);
    const drawn = view.redraws();
    vi.advanceTimersByTime(30_000);
    expect(view.redraws()).toBe(drawn);
    view.unmount();
  });
});

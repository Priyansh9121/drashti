import { describe, expect, it } from 'vitest';
import { OutputsWarmedHere, WARM_UP_WAIT_MS } from './outputs-warm';

/*
 * One warm-up at a time across this app's output pages (O47, the lead's ruling of 17 Dec 2026). Three screens opened
 * together each warmed their 276 transition scenes at once: 10-11 GB in the GPU process for a few seconds on a 16 GB Mac
 * (alpha.28: 4.6 GB), real memory on Apple silicon. Now a page decided while another of this app's is warming waits for
 * that warm-up's end, with no context (so it cannot begin): then K14's rule, drawn whole and it draws at once, else it
 * warms next. Every way the warming page can stop lets the waiters go, and none waits longer than WARM_UP_WAIT_MS.
 */

const NAME = 'output "Placeholder Hall"';

function made(pagesWarmUp = true) {
  const lines: string[] = [];
  const released: number[][] = [];
  const timers: { ms: number; fn: () => void; stopped: boolean }[] = [];
  const warm = new OutputsWarmedHere(
    (line) => lines.push(line),
    (ms, fn) => {
      const timer = { ms, fn, stopped: false };
      timers.push(timer);
      return () => {
        timer.stopped = true;
      };
    },
    () => pagesWarmUp,
  );
  warm.onRelease((pageIds) => released.push(pageIds));
  /** The time limit of the warm-up now running, run out. */
  const runOut = () => {
    const timer = timers.filter((t) => !t.stopped).at(-1);
    timer?.fn();
  };
  return { warm, lines, released, timers, runOut };
}

describe('one warm-up at a time across this app’s output pages (O47)', () => {
  it('two pages opened together never both warm up: the second, decided as the first warms, draws at once once it is drawn whole', () => {
    const warm = new OutputsWarmedHere(() => undefined);
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
    expect(warm.skips(2, NAME, 'keyfill')).toBe(false);
    warm.ended({ how: 'drawn' }, 1);
    expect(warm.skips(2, NAME, 'keyfill')).toBe(true);
  });

  it('two pages decided together: one warms, the other waits; drawn whole, the waiter draws at once', () => {
    const { warm, released } = made();
    expect(warm.decide(1, NAME, 'audience')).toBe('warms');
    expect(warm.decide(2, NAME, 'keyfill')).toBe('waits');
    expect(warm.decide(3, NAME, 'keyfill')).toBe('waits');
    // Asked again (a screens change sends every page its context): still waiting, never a second warm-up.
    expect(warm.decide(2, NAME, 'keyfill')).toBe('waits');
    expect(warm.waits(2)).toBe(true);
    expect(warm.waits(1)).toBe(false);
    warm.ended({ how: 'drawn' }, 1);
    expect(released).toEqual([[2, 3]]);
    expect(warm.waits(2)).toBe(false);
    expect(warm.decide(2, NAME, 'keyfill')).toBe('skips');
    expect(warm.decide(3, NAME, 'keyfill')).toBe('skips');
    // The one that warmed keeps its own answer.
    expect(warm.decide(1, NAME, 'audience')).toBe('warms');
  });

  it('skips() as before for a page decided while another warms: false until the first is drawn whole, then true', () => {
    const { warm } = made();
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
    expect(warm.skips(2, NAME, 'audience')).toBe(false);
    warm.ended({ how: 'drawn' }, 1);
    expect(warm.skips(2, NAME, 'audience')).toBe(true);
  });

  it('at its cap with the rest drawn at once counts as drawn whole: the waiters draw at once', () => {
    const { warm } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    warm.ended({ how: 'cap', atOnce: true }, 1);
    expect(warm.decide(2, NAME, 'audience')).toBe('skips');
  });

  it('ended any other way: one waiter warms next, the rest wait on it, one at a time', () => {
    for (const end of [
      { how: 'cap' as const },
      { how: 'cut' as const },
      { how: 'unseen' as const },
      { how: 'error' as const },
    ]) {
      const { warm } = made();
      warm.decide(1, NAME, 'audience');
      warm.decide(2, NAME, 'keyfill');
      warm.decide(3, NAME, 'keyfill');
      warm.ended(end, 1);
      // Both asked again as they are let go: the first asked warms, the other waits on it.
      expect(warm.decide(2, NAME, 'keyfill'), end.how).toBe('warms');
      expect(warm.decide(3, NAME, 'keyfill'), end.how).toBe('waits');
      warm.ended({ how: 'drawn' }, 2);
      expect(warm.decide(3, NAME, 'keyfill'), end.how).toBe('skips');
    }
  });

  it('the warming page’s window closes: the waiters are let go, and the next warms', () => {
    const { warm, released } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    warm.forget(1);
    expect(released).toEqual([[2]]);
    expect(warm.decide(2, NAME, 'audience')).toBe('warms');
  });

  it('the warming page loads again (the watchdog, Reload: no warm-up and no end then) or crashes: the waiters are let go', () => {
    const again = made();
    again.warm.decide(1, NAME, 'audience');
    again.warm.decide(2, NAME, 'audience');
    // Another page loading again lets no one go.
    again.warm.loading(2);
    expect(again.released).toEqual([]);
    // Main hears no first load (Electron says it inside loadFile, before its listener: sc-rvmaxk-2 L1), so the first
    // load it hears is the page loaded again.
    again.warm.loading(1);
    expect(again.released).toEqual([[2]]);
    expect(again.warm.decide(2, NAME, 'audience')).toBe('warms');

    const crashed = made();
    crashed.warm.decide(1, NAME, 'audience');
    crashed.warm.decide(2, NAME, 'audience');
    crashed.warm.crashed(1);
    expect(crashed.released).toEqual([[2]]);
    expect(crashed.warm.decide(2, NAME, 'audience')).toBe('warms');
  });

  it('the GPU process stops: the waiters are let go to warm, and an end heard after from the old warm-up counts for nothing', () => {
    const { warm, released } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    warm.gpuGone();
    expect(released).toEqual([[2]]);
    expect(warm.decide(2, NAME, 'audience')).toBe('warms');
    // Page 1's warm-up was the old GPU process's: drawn whole, it warms nothing for this one.
    warm.ended({ how: 'drawn' }, 1);
    expect(warm.decide(3, NAME, 'audience')).toBe('waits');
    warm.ended({ how: 'drawn' }, 2);
    expect(warm.decide(3, NAME, 'audience')).toBe('skips');
  });

  it('no page waits forever: at WARM_UP_WAIT_MS the waiters are let go, and the next warms', () => {
    const { warm, released, timers, runOut } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    expect(timers.map((t) => t.ms)).toEqual([WARM_UP_WAIT_MS]);
    runOut();
    expect(released).toEqual([[2]]);
    expect(warm.decide(2, NAME, 'audience')).toBe('warms');
    // Page 1 ends late, drawn whole in this GPU process: it still counts for pages decided from then.
    warm.ended({ how: 'drawn' }, 1);
    expect(warm.decide(3, NAME, 'audience')).toBe('skips');
  });

  it('a warm-up that ended stops its time limit; a waiter whose window closed is never let go', () => {
    const { warm, released, timers } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    warm.decide(3, NAME, 'audience');
    warm.forget(2);
    warm.ended({ how: 'drawn' }, 1);
    expect(timers.every((t) => t.stopped)).toBe(true);
    expect(released).toEqual([[3]]);
  });

  it('an end from a page that is not the one warming lets no one go', () => {
    const { warm, released } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    warm.ended({ how: 'cut' }, 7);
    expect(released).toEqual([]);
    expect(warm.decide(2, NAME, 'audience')).toBe('waits');
  });

  it('where pages draw at once, never warming up (translated, a test switch), none takes a turn and none waits', () => {
    const { warm, released } = made(false);
    expect(warm.decide(1, NAME, 'audience')).toBe('warms');
    expect(warm.decide(2, NAME, 'keyfill')).toBe('warms');
    expect(warm.decide(3, NAME, 'keyfill')).toBe('warms');
    expect(warm.waits(2)).toBe(false);
    expect(released).toEqual([]);
  });

  it('the stream’s page says its warm-up drew whole while a hall warms: every page waiting is let go and draws at once', () => {
    const { warm, released } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    warm.streamSaid('whole');
    expect(released).toEqual([[2]]);
    expect(warm.waits(2)).toBe(false);
    expect(warm.decide(2, NAME, 'audience')).toBe('skips');
    expect(warm.waits(2)).toBe(false);
  });

  it('a page whose turn ran out ends drawn whole later: the pages waiting on the next are let go and draw at once', () => {
    const { warm, released, runOut } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    runOut();
    expect(warm.decide(2, NAME, 'audience')).toBe('warms');
    expect(warm.decide(3, NAME, 'audience')).toBe('waits');
    warm.ended({ how: 'drawn' }, 1);
    expect(released).toEqual([[2], [3]]);
    expect(warm.decide(3, NAME, 'audience')).toBe('skips');
  });

  it('a stage screen’s page neither waits nor holds the others', () => {
    const { warm } = made();
    expect(warm.decide(5, NAME, 'stage')).toBe('warms');
    expect(warm.decide(1, NAME, 'audience')).toBe('warms');
    expect(warm.decide(6, NAME, 'stage')).toBe('warms');
    expect(warm.waits(6)).toBe(false);
  });
});

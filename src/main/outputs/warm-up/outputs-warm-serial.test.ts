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

  it('says whether an end counted, for the stream’s page too: never one begun before the GPU process stopped (alpha.31)', () => {
    const { warm } = made();
    warm.decide(1, NAME, 'audience');
    expect(warm.ended({ how: 'cap' }, 1), 'at its cap, scenes left').toBe(false);
    warm.decide(2, NAME, 'audience');
    expect(warm.ended({ how: 'cap', whole: true }, 2), 'at its cap, every scene drawn').toBe(true);
    warm.gpuGone();
    warm.decide(3, NAME, 'audience');
    warm.gpuGone();
    // What it drew went with the GPU process it began in, though its page says it drew everything.
    expect(warm.ended({ how: 'drawn' }, 3), 'begun before the GPU process stopped').toBe(false);
    warm.decide(4, NAME, 'audience');
    expect(warm.ended({ how: 'drawn' }, 4), 'begun in this one').toBe(true);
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
    // Another page loading again, not waiting, lets no one go.
    again.warm.loading(3);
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

  it('a turn that ran out holds LIVE’s warm-up no longer, though its page’s own is still to come', async () => {
    const { warm, runOut } = made();
    warm.decide(1, NAME, 'audience');
    let live = false;
    void warm.settled().then(() => (live = true));
    await Promise.resolve();
    expect(live).toBe(false);
    runOut();
    await Promise.resolve();
    expect([live, warm.busy()]).toEqual([true, true]);
    warm.ended({ how: 'drawn' }, 1);
    expect(warm.busy()).toBe(false);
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

  it('a waiting page loaded again (the dashboard’s Reload, the watchdog) is let go at once with its context, taking no turn (F1)', () => {
    const { warm, released, timers } = made();
    expect(warm.decide(1, NAME, 'audience')).toBe('warms');
    expect(warm.decide(2, NAME, 'keyfill')).toBe('waits');
    expect(warm.decide(3, NAME, 'keyfill')).toBe('waits');
    // Loaded again while another warms: let go (Main sends its context, it rejoins the cue), never drawn with none.
    warm.loading(2);
    expect(released).toEqual([[2]]);
    expect(warm.waits(2)).toBe(false);
    // Its answer: its own warm-up, which a page loaded again never draws (LOADED_AGAIN), kept, with no turn.
    expect(warm.decide(2, NAME, 'keyfill')).toBe('warms');
    expect(warm.decide(2, NAME, 'keyfill')).toBe('warms');
    expect(timers).toHaveLength(1);
    // Page 1 still warming: page 3 still waits, and page 1's end lets only it go.
    expect(warm.decide(3, NAME, 'keyfill')).toBe('waits');
    warm.ended({ how: 'cut' }, 1);
    expect(released).toEqual([[2], [3]]);
    expect(warm.waits(2)).toBe(false);
  });

  it('a page let go as loaded again is never given a turn after: the first ends short, and the next new page warms at once (F1)', () => {
    const { warm, released, timers } = made();
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    warm.loading(2);
    warm.ended({ how: 'cut' }, 1);
    // No one waiting: page 2 took no turn, so nothing holds a new page for 30 s.
    expect(released).toEqual([[2]]);
    expect(warm.decide(2, NAME, 'audience')).toBe('warms');
    expect(timers).toHaveLength(1);
    expect(warm.decide(4, NAME, 'audience')).toBe('warms');
    expect(timers).toHaveLength(2);
    expect(warm.decide(5, NAME, 'audience')).toBe('waits');
  });

  it('a waiting page stays waiting until let go: decided again, or loaded afresh as a new page (its page failed to load), it still waits (F1)', () => {
    const { warm, released } = made();
    warm.decide(1, NAME, 'audience');
    expect(warm.decide(2, NAME, 'audience')).toBe('waits');
    expect(warm.decide(2, NAME, 'audience')).toBe('waits');
    // load-failures.ts loads its page afresh: it warms up as a new page, so it is not let go as one loaded again.
    warm.afresh(2);
    warm.loading(2);
    expect(released).toEqual([]);
    expect(warm.waits(2)).toBe(true);
    expect(warm.decide(2, NAME, 'audience')).toBe('waits');
    // A page given its answer, loaded afresh, is decided again as a new page: it waits for its turn.
    warm.ended({ how: 'cut' }, 1);
    expect(released).toEqual([[2]]);
    expect(warm.decide(2, NAME, 'audience')).toBe('warms');
    expect(warm.decide(3, NAME, 'audience')).toBe('waits');
    warm.afresh(3);
    warm.loading(3);
    warm.afresh(2);
    warm.loading(2);
    // Page 2's turn was over as it loaded afresh: page 3 let go and warms; page 2, its answer forgotten, waits.
    expect(released).toEqual([[2], [3]]);
    expect(warm.decide(3, NAME, 'audience')).toBe('warms');
    expect(warm.decide(2, NAME, 'audience')).toBe('waits');
  });

  it('a stage screen’s page given the audience’s job while a hall warms is decided at once, never left on its stage picture (F2)', () => {
    const { warm, released, timers } = made();
    expect(warm.decide(1, NAME, 'audience')).toBe('warms');
    expect(warm.decide(5, NAME, 'stage')).toBe('warms');
    // Turned to the audience (or key and fill) while page 1 warms: its new job's context at once, no turn of its own.
    expect(warm.decide(5, NAME, 'audience')).toBe('warms');
    expect(warm.waits(5)).toBe(false);
    expect(timers).toHaveLength(1);
    expect(warm.decide(5, NAME, 'audience')).toBe('warms');
    // A page never on screen still waits; page 1's end lets only it go.
    expect(warm.decide(6, NAME, 'audience')).toBe('waits');
    warm.ended({ how: 'drawn' }, 1);
    expect(released).toEqual([[6]]);
  });

  it('a stage screen’s page given the audience’s job with none warming, or once one drew whole, is decided as before (F2)', () => {
    const none = made();
    none.warm.decide(5, NAME, 'stage');
    expect(none.warm.decide(5, NAME, 'audience')).toBe('warms');
    expect(none.warm.decide(6, NAME, 'audience')).toBe('waits');
    const drawn = made();
    drawn.warm.decide(1, NAME, 'audience');
    drawn.warm.ended({ how: 'drawn' }, 1);
    drawn.warm.decide(5, NAME, 'stage');
    expect(drawn.warm.decide(5, NAME, 'audience')).toBe('skips');
  });

  it('a key and fill pair warms up in one turn: the second never waits for the first, and the others wait for both (F3)', () => {
    const { warm, released, timers } = made();
    expect(warm.decide(1, NAME, 'keyfill', 'kf')).toBe('warms');
    expect(warm.decide(2, NAME, 'keyfill', 'kf')).toBe('warms');
    expect(warm.waits(2)).toBe(false);
    expect(timers).toHaveLength(1);
    expect(warm.decide(3, NAME, 'audience', 'hall')).toBe('waits');
    // Another key and fill group's page is another turn: it waits.
    expect(warm.decide(4, NAME, 'keyfill', 'kf2')).toBe('waits');
    // Over once both have ended.
    warm.ended({ how: 'cut' }, 1);
    expect(released).toEqual([]);
    warm.ended({ how: 'cut' }, 2);
    expect(released).toEqual([[3, 4]]);
  });

  it('a hall warms first, then its waiting key and fill are let go together and warm in one turn, the others waiting (F3)', () => {
    const { warm, released, timers } = made();
    expect(warm.decide(1, NAME, 'audience', 'hall')).toBe('warms');
    expect(warm.decide(2, NAME, 'keyfill', 'kf')).toBe('waits');
    expect(warm.decide(3, NAME, 'keyfill', 'kf')).toBe('waits');
    warm.ended({ how: 'cut' }, 1);
    expect(released).toEqual([[2, 3]]);
    // Decided again as Main sends their contexts: the first takes the turn, its partner shares it.
    expect(warm.decide(2, NAME, 'keyfill', 'kf')).toBe('warms');
    expect(warm.decide(3, NAME, 'keyfill', 'kf')).toBe('warms');
    expect(timers).toHaveLength(2);
    expect(warm.decide(4, NAME, 'audience', 'side')).toBe('waits');
    // The key drew whole: every page waiting draws at once; the fill's warm-up goes on, as its turn.
    warm.ended({ how: 'drawn' }, 2);
    expect(released).toEqual([[2, 3], [4]]);
    expect(warm.decide(4, NAME, 'audience', 'side')).toBe('skips');
    expect(warm.decide(5, NAME, 'keyfill', 'kf9')).toBe('skips');
  });

  it('a key and fill turn not over after 30 s lets the others go; the pair’s late ends hold no one (F3)', () => {
    const { warm, released, timers, runOut } = made();
    warm.decide(1, NAME, 'keyfill', 'kf');
    warm.decide(2, NAME, 'keyfill', 'kf');
    warm.decide(3, NAME, 'audience', 'hall');
    expect(timers.map((x) => x.ms)).toEqual([WARM_UP_WAIT_MS]);
    runOut();
    expect(released).toEqual([[3]]);
    expect(warm.decide(3, NAME, 'audience', 'hall')).toBe('warms');
    // The pair's own ends, late, end no other turn; and the old pair's group shares no turn now.
    warm.ended({ how: 'cut' }, 1);
    warm.ended({ how: 'cut' }, 2);
    expect(released).toEqual([[3]]);
    expect(warm.decide(6, NAME, 'keyfill', 'kf')).toBe('waits');
    warm.ended({ how: 'cut' }, 3);
    expect(released).toEqual([[3], [6]]);
  });

  it('one of a key and fill turn closed or loaded again: the turn goes on with the other, and is over once it ends (F3)', () => {
    const { warm, released } = made();
    warm.decide(1, NAME, 'keyfill', 'kf');
    warm.decide(2, NAME, 'keyfill', 'kf');
    warm.decide(3, NAME, 'audience', 'hall');
    warm.forget(1);
    expect(released).toEqual([]);
    warm.loading(2);
    expect(released).toEqual([[3]]);
  });

  it('a page decided as the audience’s as its window opened, then given a stage screen’s job, leaves its turn at once: the page waiting goes (GA29i)', () => {
    const { warm, released, timers } = made();
    expect(warm.decide(1, NAME, 'audience')).toBe('warms');
    expect(warm.decide(2, NAME, 'audience')).toBe('waits');
    // Its group turned to Stage before its page loaded: it will never warm up, nor say an end.
    expect(warm.decide(1, NAME, 'stage')).toBe('warms');
    expect(released).toEqual([[2]]);
    expect(timers[0]?.stopped).toBe(true);
    expect(warm.decide(2, NAME, 'audience')).toBe('warms');
    // Its late end, if it had begun, holds no one and ends no other turn.
    warm.ended({ how: 'cut' }, 1);
    expect(released).toEqual([[2]]);
    expect(warm.decide(3, NAME, 'audience')).toBe('waits');
  });

  it('a stage screen’s page neither waits nor holds the others', () => {
    const { warm } = made();
    expect(warm.decide(5, NAME, 'stage')).toBe('warms');
    expect(warm.decide(1, NAME, 'audience')).toBe('warms');
    expect(warm.decide(6, NAME, 'stage')).toBe('warms');
    expect(warm.waits(6)).toBe(false);
  });
});

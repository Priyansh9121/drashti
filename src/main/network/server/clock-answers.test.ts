import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wordsOnABusyComputer } from '../../../shared/testing/busy-computer';
import { CLOCK_WORD_MS, ClockSteps } from '../../engine/timers/clock-step';
import { ClockAnswers, ENGINE_WORD_MS } from './clock-answers';

/*
 * The time a phone or a node is told while this computer's clock is not where it was (alpha.31): how far it was set is
 * only ever the engine's figure, so what is asked in the moment before its word waits for it.
 */

describe('when a device that asks for the time is answered', () => {
  let wall = 0;
  let steady = 0;
  let answered: string[] = [];
  let answers: ClockAnswers;
  beforeEach(() => {
    vi.useFakeTimers();
    [wall, steady, answered] = [1_000_000, 0, []];
    answers = new ClockAnswers(
      new ClockSteps(
        () => wall,
        () => steady,
      ),
      false,
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const pass = (ms: number) => {
    wall += ms;
    steady += ms;
    vi.advanceTimersByTime(ms);
  };
  const ask = (what: string) => {
    answers.ask(() => answered.push(what));
  };
  const engineSaid = () => {
    answers.engineSaid({ sentAt: wall, clockSet: 3_600_000 });
  };

  it('at once, as long as nobody touched the clock', () => {
    ask('one');
    pass(60_000);
    ask('two');
    expect(answered).toEqual(['one', 'two']);
  });

  it('after the engine’s word of a clock that was set, in the order asked, and at once again from then', () => {
    wall += 3_600_000;
    ask('one');
    pass(50);
    ask('two');
    expect(answered).toEqual([]);
    engineSaid();
    expect(answered).toEqual(['one', 'two']);
    ask('three');
    expect(answered).toHaveLength(3);
    // The wait that was over says nothing twice.
    pass(ENGINE_WORD_MS * 2);
    expect(answered).toHaveLength(3);
  });

  it('a moment later when the engine has nothing to say: two clocks 1.2 s apart after twelve quiet hours', () => {
    wall += 1200;
    pass(12 * 3_600_000);
    ask('one');
    pass(ENGINE_WORD_MS - 10);
    expect(answered).toEqual([]);
    pass(20);
    expect(answered).toEqual(['one']);
    ask('two');
    expect(answered).toEqual(['one', 'two']);
  });

  it('holds no more than 200 of them', () => {
    wall -= 3_600_000;
    for (let i = 0; i < 205; i++) ask(String(i));
    expect(answered).toHaveLength(5);
    engineSaid();
    expect(answered).toHaveLength(205);
  });
});

/*
 * On Windows each program looks at the computer's clock once a minute and counts on between, so the engine and this
 * worker see that it was set up to a minute apart. A device draws by the time it is told less what the engine's clock was
 * set by (`clockSet`): that is to go on as it was all the while.
 */
describe('on Windows, where the engine and this worker see the clock was set at different moments', () => {
  const START = 1_800_000_000_000;
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'Date', 'performance'],
      now: START,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The engine sees it `engine` ms after the start and the worker `worker` ms; how far off a device ever stood. */
  function play(by: number, engine: number, worker: number, already = 0) {
    vi.setSystemTime(START);
    const from = performance.now();
    const time = () => performance.now() - from;
    const answers = new ClockAnswers(new ClockSteps(Date.now, () => performance.now()), true);
    let clockSet = already;
    let engineBy = 0;
    // Each word is 3 ms on its way here.
    const say = () => {
      const word = { sentAt: START + time() + engineBy, ...(clockSet ? { clockSet } : {}) };
      setTimeout(() => {
        said = word.clockSet ?? 0;
        answers.engineSaid(word);
      }, 3);
    };
    let said = already;
    let off = 0;
    let told = 0;
    say();
    for (let at = 0; at < 130_000; at += 10) {
      vi.advanceTimersByTime(10);
      if (at === worker) vi.setSystemTime(Date.now() + by);
      if (at === engine) {
        engineBy = by;
        clockSet += by;
        say();
      }
      // The show goes on: a change of it every 7 s.
      if (at % 7000 === 5000) say();
      if (at % 500 === 0 && at > 0)
        answers.ask(() => {
          told += 1;
          off = Math.max(off, Math.abs(answers.now() - said - (START + time() - already)));
        });
    }
    return { off, told };
  }

  it.each([
    ['the worker 40 s after the engine', 20_000, 60_000],
    ['the worker 40 s before the engine', 60_000, 20_000],
    ['both at once', 20_000, 20_000],
  ])('%s: a device’s time goes on as it was', (_, engine, worker) => {
    for (const by of [3_600_000, -3_600_000, 1500]) {
      const { off, told } = play(by, engine, worker);
      expect(told, `answers, set by ${String(by)} ms`).toBe(259);
      expect(off, `how far off, set by ${String(by)} ms`).toBeLessThan(5);
    }
  });

  it('what the clock was set by before this run (a show put back after a crash) is no step of it now', () => {
    expect(play(0, 20_000, 60_000, 3_600_000).off).toBeLessThan(5);
  });

  /**
   * A quiet show, where only the engine's word of the time comes, every CLOCK_WORD_MS, and the one sent at `late` 3 s
   * late, or all of them 1.2 s: how long (ms) in one go a device stood off, and whether it did at the end. `steps`: what
   * the clock was set by, and when the engine and the worker see it.
   */
  function quiet(steps: { by: number; engine: number; worker: number }[], late: number | 'all') {
    vi.setSystemTime(START);
    const from = performance.now();
    const time = () => performance.now() - from;
    const answers = new ClockAnswers(new ClockSteps(Date.now, () => performance.now()), true);
    let clockSet = 0;
    let said = 0;
    let there = 0;
    const say = (at: number) => {
      const word = { sentAt: START + at + clockSet, ...(clockSet ? { clockSet } : {}) };
      // One held up holds up those behind it.
      there = Math.max(there, at + (late === 'all' ? 1200 : at === late ? 3000 : 3));
      setTimeout(() => {
        said = word.clockSet ?? 0;
        answers.engineSaid(word);
      }, there - at);
    };
    say(0);
    let off = 0;
    let longest = 0;
    for (let at = 10; at <= 300_000; at += 10) {
      vi.advanceTimersByTime(10);
      for (const { by, engine, worker } of steps) {
        if (at === worker) vi.setSystemTime(Date.now() + by);
        if (at !== engine) continue;
        clockSet += by;
        say(at);
      }
      if (at % CLOCK_WORD_MS === 0) say(at);
      if (at % 50 !== 0) continue;
      off = Math.abs(answers.now() - said - (START + time())) > 60 ? off + 50 : 0;
      longest = Math.max(longest, off);
    }
    return { longest, atTheEnd: off > 0 };
  }

  it.each([
    ['set once, and the word of it late', [{ by: 5000, engine: 20_000, worker: 60_000 }], 20_000],
    ['set back once, the word before it late', [{ by: -5000, engine: 60_000, worker: 25_000 }], 24_000],
    [
      'set twice within 2 s, the second word late',
      [
        { by: 5000, engine: 20_000, worker: 60_000 },
        { by: -1500, engine: 22_000, worker: 60_000 },
      ],
      22_000,
    ],
    ['never set, and one word late', [], 40_000],
    ['never set, and every word late, on a busy computer', [], 'all' as const],
  ])(
    '%s, in a quiet show: a device is never off for more than 20 s, and with none set never',
    (_, steps, late) => {
      const { longest, atTheEnd } = quiet(steps, late);
      expect(longest).toBeLessThan(steps.length > 0 ? 20_000 : 1);
      expect(atTheEnd, 'at the end').toBe(false);
    },
  );

  it.each([2, 8, 30])('no clock ever set, and %i of 100 words late: a device is never off', (percent) => {
    vi.setSystemTime(START);
    const from = performance.now();
    const answers = new ClockAnswers(new ClockSteps(Date.now, () => performance.now()), true);
    let off = 0;
    for (const { sent, comes } of wordsOnABusyComputer(percent, CLOCK_WORD_MS)) {
      vi.advanceTimersByTime(comes - (performance.now() - from));
      answers.engineSaid({ sentAt: START + sent });
      if (Math.abs(answers.now() - (START + comes)) > 5) off += 1;
    }
    expect(off, 'words after which it was off').toBe(0);
  });

  it('two clocks that drift 1.2 s apart over twelve quiet hours were not set', () => {
    let drift = 0;
    const answers = new ClockAnswers(
      new ClockSteps(
        () => Date.now() + drift,
        () => performance.now(),
      ),
      true,
    );
    for (let minute = 0; minute < 720; minute += 1) {
      drift += 1200 / 720;
      vi.advanceTimersByTime(60_000);
    }
    expect(answers.now()).toBe(Date.now());
  });
});

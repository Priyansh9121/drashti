import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClockSteps } from '../engine/clock-step';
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
    answers.engineSaid();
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
    answers.engineSaid();
    expect(answered).toHaveLength(205);
  });
});

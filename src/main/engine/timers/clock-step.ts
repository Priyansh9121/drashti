/*
 * The computer's clock set to another time while the show runs (alpha.31): by hand, or by itself as a computer whose
 * battery is flat, or that also starts another system, finds the right time on the network minutes into a sabha.
 * Everything up keeps the moment it went up by that clock, so an hour back took a running countdown and the messages off
 * the screens for the hour and stood the video on its first frame, and an hour on ended them all at once.
 *
 * So the step is measured against a clock nobody can set, and every moment the show keeps is moved by as much
 * (show-engine.ts, lookAtClock; shared/engine/moments.ts): a countdown, a video, the music, a message's time up and a
 * slide moving on by itself go on as they were. What shows the time of day itself, a clock and a countdown to 19:30,
 * goes by the new time.
 */

/** A step this long or longer (ms) is a clock that was set; a shorter one is a network's small correction. */
export const CLOCK_STEP_MS = 1000;
/** How often the clock is looked at between changes (ms): the screens draw the wrong time for as long at most. */
export const CLOCK_LOOK_MS = 200;
/**
 * How often the engine says the time by itself (ms), on Windows and to nodes: there each program sees a clock that was
 * set at a moment of its own (network/server/clock-answers.ts), and a word that came late could mislead one for as long as
 * nothing else is said, a whole quiet show.
 */
export const CLOCK_WORD_MS = 8000;

export class ClockSteps {
  private apart: number;
  private asleep = false;

  constructor(
    private readonly wall: () => number = () => Date.now(),
    private readonly steady: () => number = () => Number(process.hrtime.bigint()) / 1e6,
  ) {
    this.apart = wall() - steady();
  }

  /** How far the clock was set since `take` was last asked: 0 when it was not. */
  waiting(): number {
    const apart = this.wall() - this.steady();
    const by = Math.round(apart - this.apart);
    if (Math.abs(by) >= CLOCK_STEP_MS) return this.asleep ? 0 : by;
    this.apart = apart;
    return 0;
  }

  take(): number {
    // Asleep, or looked at before Drashti hears it woke: what was set meanwhile is for `wakes` to say.
    if (this.asleep) return 0;
    const by = this.waiting();
    this.apart = this.wall() - this.steady();
    return by;
  }

  /** The computer goes to sleep: the show's time goes on meanwhile, as before, whether the steady clock's does or not. */
  sleeps(): void {
    this.asleep = true;
  }

  /** Awake again: how far the clock was put back meanwhile (below 0), else 0: on, it cannot be told from the sleep. */
  wakes(): number {
    const apart = this.wall() - this.steady();
    const by = Math.round(apart - this.apart);
    this.apart = apart;
    this.asleep = false;
    return by <= -CLOCK_STEP_MS ? by : 0;
  }
}

/**
 * How far the clock was set in all, on above 0 and back below (access/service.ts, clockSet). Set on as the computer
 * slept is left out: it cannot be told from the sleep, which is time gone by.
 */
export class ClockSetInAll {
  private set = 0;

  constructor(private readonly steps = new ClockSteps()) {}

  now(): number {
    return (this.set += this.steps.take());
  }
  sleeps(): void {
    this.now();
    this.steps.sleeps();
  }
  wakes(): void {
    this.set += this.steps.wakes();
  }
}

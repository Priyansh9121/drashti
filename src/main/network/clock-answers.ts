import { CLOCK_LOOK_MS, ClockSteps } from '../engine/clock-step';

/*
 * When a phone or a node that asks for the time is answered (alpha.31). How far this computer's clock has been set is
 * the engine's to say, with each of its messages (protocol.ts clockSet), and only its figure is ever sent on. This
 * worker sees no more than that the clock is not where it was: it was set, the computer slept, or the two clocks it
 * goes by drifted apart over quiet hours. Which it was the engine says within CLOCK_LOOK_MS, or not at all; so an
 * answer asked for just then waits for its word, a moment at most.
 */

/** With no word of the engine's for this long, there is none to come (ms). */
export const ENGINE_WORD_MS = CLOCK_LOOK_MS + 300;
/** The answers that wait at most; more are given at once. */
const HELD_MAX = 200;

export class ClockAnswers {
  private held: (() => void)[] = [];
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly steps = new ClockSteps()) {}

  ask(answer: () => void): void {
    if (this.held.length >= HELD_MAX || (this.held.length === 0 && this.steps.waiting() === 0)) {
      answer();
      return;
    }
    this.held.push(answer);
    this.timer ??= setTimeout(() => {
      this.engineSaid();
    }, ENGINE_WORD_MS);
  }

  /** The engine's word has come, and gone on to the devices: what waited for it is answered. */
  engineSaid(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.steps.take();
    for (const answer of this.held.splice(0)) answer();
  }
}

import type { EngineMessage } from '../../../shared/engine/protocol';
import { SurelyOff } from '../../../shared/messages-and-timers/wall-clock';
import { CLOCK_LOOK_MS, CLOCK_STEP_MS, ClockSteps } from '../../engine/timers/clock-step';

/*
 * When a phone or a node that asks for the time is answered (alpha.31), and what it is told. How far this computer's
 * clock has been set is the engine's to say, with each of its messages (protocol.ts clockSet), and only its figure is
 * ever sent on. This worker sees no more than that the clock is not where it was: it was set, the computer slept, or the
 * two clocks it goes by drifted apart over quiet hours. Which it was the engine says within CLOCK_LOOK_MS, or not at
 * all; so an answer asked for just then waits for its word, a moment at most.
 *
 * On Windows each program looks at the computer's clock once a minute and counts on between (V8's time.cc), so the
 * engine's word may come up to a minute before this worker sees it, or after. There nothing waits: until both have seen
 * it, the time told is the engine's, this worker's own less what it is ahead by.
 */

/** With no word of the engine's for this long, there is none to come (ms). */
export const ENGINE_WORD_MS = CLOCK_LOOK_MS + 300;
/** The answers that wait at most; more are given at once. */
const HELD_MAX = 200;
/** On Windows, how often the two clocks are looked at with nobody asking (ms), so that no quiet hours' drift is a step. */
const DRIFT_LOOK_MS = 60_000;

export class ClockAnswers {
  private held: (() => void)[] = [];
  private timer: NodeJS.Timeout | null = null;
  /** How far the engine had said its clock was set in all; and how far this worker's is ahead of the engine's (ms). */
  private said = 0;
  private ahead = 0;
  private readonly surely = new SurelyOff();

  constructor(
    private readonly steps = new ClockSteps(),
    private readonly late = process.platform === 'win32',
  ) {
    if (late) setInterval(() => this.now(), DRIFT_LOOK_MS).unref();
  }

  /** The engine's time, as far as this worker knows it. */
  now(): number {
    if (this.late) this.isAhead(this.ahead + this.steps.take());
    return Date.now() - this.ahead;
  }

  ask(answer: () => void): void {
    const waits = this.held.length > 0 || (!this.late && this.steps.waiting() !== 0);
    if (!waits || this.held.length >= HELD_MAX) {
      answer();
      return;
    }
    this.held.push(answer);
    this.timer ??= setTimeout(() => {
      this.answerAll();
    }, ENGINE_WORD_MS);
  }

  /** The engine's word has come, and gone on to the devices: what waited for it is answered. */
  engineSaid({ sentAt, clockSet = 0 }: Pick<EngineMessage, 'sentAt' | 'clockSet'>): void {
    if (this.late) {
      const apart = this.now() + this.ahead - sentAt;
      // Neither has seen a step the other has not, or this worker has, or the engine has: which is told by the time it
      // was sent. That itself is out by the word's way here.
      const could = [0, this.ahead, this.ahead - (clockSet - this.said)];
      this.isAhead(could.reduce((a, b) => (Math.abs(apart - b) < Math.abs(apart - a) ? b : a)));
      // A word held up on its way can make that choice a wrong one: the next ones put it right.
      this.surely.set ||= clockSet !== 0 || this.ahead !== 0;
      this.isAhead(this.ahead + this.surely.told(apart - this.ahead, sentAt - clockSet, this.ahead !== 0));
    }
    this.said = clockSet;
    this.answerAll();
  }

  private isAhead(by: number): void {
    this.ahead = Math.abs(by) < CLOCK_STEP_MS ? 0 : by;
  }

  private answerAll(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.steps.take();
    for (const answer of this.held.splice(0)) answer();
  }
}

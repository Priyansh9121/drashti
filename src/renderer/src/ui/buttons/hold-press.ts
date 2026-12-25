import { CONSOLE_MOTION30 } from '../../motion/console/console-motion';

/**
 * What a key that must be held is at: `held` by the hand, `keep` held by the keyboard; `more` let go too early; `again`
 * pressed once, and the next press does it; `done`.
 */
export type HoldState = 'rest' | 'held' | 'keep' | 'more' | 'again' | 'done';

/**
 * How long the word for a press that was too short stands, and a key that has done its work, should it still be there (what
 * it was for did not go); and how long the second press is waited for.
 */
const MORE_MS = 1800;
const AGAIN_MS = 5000;

/**
 * Something that goes for good is held for, not pressed: by the mouse or a finger until it is full. The keyboard may hold
 * it too, or press it twice, as a screen reader does, which cannot hold.
 */
export class HoldPress {
  private state: HoldState = 'rest';
  private asked = false;
  private since = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly say: (state: HoldState) => void,
    private readonly did: () => void,
  ) {}

  private to(state: HoldState, ms?: number, then?: () => void): void {
    clearTimeout(this.timer);
    this.state = state;
    this.say(state);
    if (then) this.timer = setTimeout(then, ms);
  }
  private readonly rest = () => this.to('rest');
  private readonly finish = () => {
    this.to('done', MORE_MS, this.rest);
    this.did();
  };
  private get down(): boolean {
    return this.state === 'held' || this.state === 'keep';
  }

  /** Taken hold of, `at` that moment. `drawn`: it fills as it is held; else its words say to keep holding. */
  hold(drawn: boolean, at: number): void {
    if (this.down || this.state === 'done') return;
    this.since = at;
    this.asked = this.state === 'again';
    this.to(drawn ? 'held' : 'keep', CONSOLE_MOTION30.hold, this.finish);
  }
  /** Let go before it was full: by the hand nothing is done; one press of a key asks for the second. */
  letGo(key: boolean, at: number): void {
    if (!this.down) return;
    // Held long enough, by the hand's own clock: a busy computer may tell of the letting go before its timer is heard.
    if (at - this.since >= CONSOLE_MOTION30.hold) this.finish();
    else if (key) this.press(this.asked);
    else this.to('more', MORE_MS, this.rest);
  }
  /** A press with no hand and no key in it (a screen reader's), or a short one of a key. */
  press(asked = this.state === 'again'): void {
    if (this.state === 'done') return;
    if (asked) this.finish();
    else this.to('again', AGAIN_MS, this.rest);
  }
  /** The keyboard went elsewhere, or the key itself is gone. */
  drop(): void {
    if (this.state !== 'done') this.rest();
  }
  end(): void {
    clearTimeout(this.timer);
  }
}

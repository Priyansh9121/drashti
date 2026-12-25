import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atEnd31, installRubber31, notch31, past31, pulledFrame31 } from './rubber';

vi.mock('../../ui/buttons/use-console-motion', () => ({ handMotion31: () => true }));

describe('what is pulled past its end gives a little (the owner’s nine rules, 4)', () => {
  it('gives a third of the pull and 24 px at most, and nothing within its limits', () => {
    expect(past31(120, 100, 300)).toBe(0);
    expect(past31(100, 100, 300)).toBe(0);
    expect(past31(330, 100, 300)).toBeCloseTo(10);
    expect(past31(70, 100, 300)).toBeCloseTo(-10);
    expect(past31(5000, 100, 300)).toBe(24);
    expect(past31(-5000, 100, 300)).toBe(-24);
  });

  it('is asked only of a list that is longer than its place and stands at that end', () => {
    const list = { view: 400, whole: 1000 };
    expect(atEnd31({ ...list, at: 0 }, -40)).toBe(-1);
    expect(atEnd31({ ...list, at: 0 }, 40)).toBe(0);
    expect(atEnd31({ ...list, at: 300 }, 40)).toBe(0);
    expect(atEnd31({ ...list, at: 600 }, 40)).toBe(1);
    expect(atEnd31({ ...list, at: 599.4 }, 40)).toBe(1);
    expect(atEnd31({ at: 0, view: 400, whole: 400 }, 40)).toBe(0);
  });

  it('is a hand’s on a trackpad, never a notch of a mouse’s wheel, which would knock the list at every one', () => {
    for (const turned of [120, -120, 240, -360]) expect(notch31(turned), String(turned)).toBe(true);
    // A trackpad's turns, and a page that does not say.
    for (const turned of [3, -12, 150, -87, 0, undefined])
      expect(notch31(turned), String(turned)).toBe(false);
  });

  it('never draws a list outside its own place', () => {
    // Pulled up at its end: what leaves over the top is cut. Pulled down at its start: over the bottom.
    const list = { width: 200, height: 400 };
    expect(pulledFrame31('y', -12, list)).toEqual({
      transform: 'translateY(-12px)',
      clipPath: 'inset(3% 0% 0% 0%)',
    });
    expect(pulledFrame31('y', 12, list).clipPath).toBe('inset(0% 0% 3% 0%)');
    expect(pulledFrame31('x', -8, list).clipPath).toBe('inset(0% 0% 0% 4%)');
    expect(pulledFrame31('x', 8, list).clipPath).toBe('inset(0% 4% 0% 0%)');
  });
});

describe('a press on a list pulled past its end', () => {
  type State = 'running' | 'paused' | 'idle';
  interface Played {
    from: string;
    state: State;
  }
  let played: Played[] = [];
  let heard = new Map<string, (event: object) => void>();
  /** A list 400 px high at the end of its 1000, whose rows take presses. */
  class List {
    parentElement = null;
    isConnected = true;
    scrollTop = 600;
    clientHeight = 400;
    scrollHeight = 1000;
    offsetWidth = 200;
    offsetHeight = 400;
    ownerDocument = doc;
    closest = () => null;
    querySelector = () => null;
    animate(frames: Keyframe[]) {
      const one: Played = { from: String(frames[0]?.['transform']), state: 'running' };
      played.push(one);
      return {
        get playState() {
          return one.state;
        },
        pause: () => (one.state = 'paused'),
        play: () => (one.state = 'running'),
        cancel: () => (one.state = 'idle'),
        addEventListener: () => undefined,
      };
    }
  }
  const doc = { body: {}, defaultView: null as object | null };
  let list: List;
  let stop: () => void;
  const says = (event: string, about: object = {}) => heard.get(event)?.({ target: list, ...about });
  const pull = (deltaY = 30) => says('wheel', { deltaX: 0, deltaY, deltaMode: 0, wheelDelta: -3 * deltaY });
  /** What it is drawn by just now: held where it was pulled to, on its way back, or in its place. */
  const drawn = () => played.filter(({ state }) => state !== 'idle').at(-1);

  beforeEach(() => {
    vi.useFakeTimers();
    played = [];
    heard = new Map();
    doc.defaultView = {
      Element: List,
      HTMLInputElement: vi.fn(),
      WheelEvent: { DOM_DELTA_LINE: 1 },
      setTimeout,
      clearTimeout,
      addEventListener: (kind: string, does: (event: object) => void) => heard.set(kind, does),
      removeEventListener: (kind: string) => heard.delete(kind),
    };
    vi.stubGlobal('HTMLElement', List);
    vi.stubGlobal('getComputedStyle', () => ({
      overflowY: 'auto',
      transform: played.at(-1)?.from ?? 'none',
      clipPath: 'none',
    }));
    list = new List();
    stop = installRubber31(doc as unknown as Document);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('finds its row still under it as it is let go: the list stays as pulled until then, and goes back after', () => {
    pull();
    const pulled = drawn();
    expect(pulled?.from).toBe('translateY(-10px)');
    says('pointerdown', { button: 0 });
    vi.advanceTimersByTime(400);
    expect(drawn()).toBe(pulled);
    says('pointerup');
    // Springs back, from where it was drawn.
    expect(pulled?.state).toBe('idle');
    expect(drawn()).toEqual({ from: 'translateY(-10px)', state: 'running' });
    expect(drawn()).not.toBe(pulled);
  });

  it('stands as it is where it was on its way back already, and goes on from there', () => {
    pull();
    vi.advanceTimersByTime(100);
    const spring = drawn();
    expect(spring?.state).toBe('running');
    says('pointerdown', { button: 0 });
    expect(spring?.state).toBe('paused');
    // The button let go where nothing heard it.
    says('pointermove', { buttons: 1 });
    expect(spring?.state).toBe('paused');
    says('pointermove', { buttons: 0 });
    expect(spring?.state).toBe('running');
  });

  it('is not pulled any further by a hand still on the trackpad, nor put back by one that turns', () => {
    pull();
    says('pointerdown', { button: 0 });
    const before = drawn();
    pull();
    pull(-30);
    expect(drawn()).toBe(before);
    expect(played).toHaveLength(1);
    says('pointercancel');
    expect(drawn()?.state).toBe('running');
  });
});

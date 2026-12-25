import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tellShow31 } from '../../motion/showpieces/show-asked';
import { Loading } from '../panels/States';
import type { WaitingKind } from './Waiting';
import { going, useLongWait, Waiting, waitingFor, WaitWords } from './Waiting';

// A page drawn to its words alone runs no effect: they are kept here, to be run by the one test that asks for them.
const effects = vi.hoisted((): (() => unknown)[] => []);
vi.mock('react', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useEffect: (effect: () => unknown) => effects.push(effect),
}));

const KINDS: WaitingKind[] = ['short', 'files', 'making', 'joining', 'searching', 'long'];
const drawn = (kind: WaitingKind, done?: number) =>
  renderToStaticMarkup(<Waiting kind={kind} {...(done === undefined ? {} : { done })} />);

describe('the signs of waiting', () => {
  it('are six drawings, each its own, still as they come, and none for a screen reader', () => {
    expect(new Set(KINDS.map((kind) => drawn(kind).replace(kind, ''))).size).toBe(6);
    for (const kind of KINDS) {
      expect(drawn(kind)).toMatch(/^<span aria-hidden="true" data-waiting="/u);
      expect(drawn(kind)).toContain('<svg');
      expect(drawn(kind), 'only what is in sight moves').not.toContain('data-going');
    }
  });

  it('light a dash of the ring for each twelfth of the files, and say how far the sand is', () => {
    const lit = (done: number) => drawn('files', done).match(/opacity="1"/gu)?.length ?? 0;
    expect([0, 0.5, 0.99, 1].map(lit)).toEqual([0, 6, 11, 12]);
    expect(drawn('long', 0.25)).toContain('--done:0.25');
    expect(drawn('long')).not.toMatch(/--done|data-known/u);
  });

  it.each([
    ['Loading…', 'short'],
    ['Looking for displays…', 'searching'],
    ['Finding the nearest clean frame…', 'searching'],
    ['Reading the library…', 'files'],
    ['Opening the slides…', 'files'],
    ['Checking this computer’s access…', 'joining'],
    ['Asking the access list…', 'joining'],
    ['Starting the stream’s picture…', 'joining'],
    ['Drawing page 3…', 'making'],
    ['Getting Now and Next up ready…', 'short'],
  ] as const)('“%s” has the sign %s, by its first word', (words, kind) => {
    expect(waitingFor(words)).toBe(kind);
    expect(renderToStaticMarkup(<Loading immediate label={words} />)).toContain(`data-waiting="${kind}"`);
    expect(renderToStaticMarkup(<WaitWords>{words}</WaitWords>)).toContain(`data-waiting="${kind}"`);
  });
});

it('a wait goes unsaid for 0.4 s, and one known to be long is said at once', () => {
  const asked = vi.spyOn(globalThis, 'setTimeout').mockReturnValue(0 as unknown as NodeJS.Timeout);
  const Wait = ({ known = false }: { known?: boolean }) => (useLongWait(known) ? 'said' : 'unsaid');
  const after = (wait: ReactElement) => {
    effects.length = 0;
    asked.mockClear();
    const words = renderToStaticMarkup(wait);
    for (const effect of effects) effect();
    return [words, asked.mock.calls.map(([, ms]) => ms)];
  };
  expect(after(<Wait />)).toEqual(['unsaid', [400]]);
  expect(after(<Wait known />)).toEqual(['said', []]);
  asked.mockRestore();
});

/** One watcher as the browser's, that says what the test has it say. */
class Watcher {
  static say: (inSight: boolean) => void = () => undefined;
  private part: Element | null = null;
  constructor(tell: (said: { target: Element; isIntersecting: boolean }[]) => void) {
    Watcher.say = (isIntersecting) => {
      if (this.part) tell([{ target: this.part, isIntersecting }]);
    };
  }
  observe = (part: Element) => {
    this.part = part;
  };
  unobserve = () => {
    this.part = null;
  };
  disconnect = () => undefined;
}
const sign = () => {
  const moves = { startTime: 1234 };
  const one = {
    going: false,
    moves,
    toggleAttribute: (_name: string, on: boolean) => {
      one.going = on;
      return on;
    },
    getAnimations: () => [moves],
  };
  return one;
};

describe('a sign moves', () => {
  const show = { on: false, changed: (): void => undefined };
  beforeEach(() => vi.stubGlobal('IntersectionObserver', Watcher));
  afterEach(() => vi.unstubAllGlobals());

  it('only in sight, in step with every other, and on a page that knows nothing of the show too', () => {
    const one = sign();
    const leave = going(one as unknown as HTMLElement);
    expect(one.going).toBe(false);
    Watcher.say(true);
    expect(one.going).toBe(true);
    expect(one.moves.startTime, 'the page’s own clock').toBe(0);
    Watcher.say(false);
    expect(one.going).toBe(false);
    leave();
  });

  it('never while anything is live, and goes on after', () => {
    tellShow31(
      () => show.on,
      (changed) => {
        show.changed = changed;
      },
    );
    const one = sign();
    const leave = going(one as unknown as HTMLElement);
    Watcher.say(true);
    expect(one.going).toBe(true);
    show.on = true;
    show.changed();
    expect(one.going).toBe(false);
    show.on = false;
    show.changed();
    expect(one.going).toBe(true);
    leave();
  });
});

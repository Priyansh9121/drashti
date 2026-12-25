import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOWER_THIRD_FONT_CHOICES } from '../../../../shared/lower-thirds/templates/lower-third-fonts';
import type { TextElement } from '../../../../shared/slides/model';
import { useFontArrivals, withTextBoxes } from './font-arrivals';

/*
 * R03, review3 S1: useFontArrivals with a filter that changes while the drawing stays (a stage layout's current box, from
 * one slide to the next). React runs a commit's layout effects in the commit, and its passive effects (useEffect) in a
 * later task; an arrival can land between the two. The filter must already be the new slide's then, or a studio face of
 * its font that lands there goes unheard and its box stays fitted to the fallback.
 *
 * The unit tests run in Node, without a DOM to draw React into: React's hooks are stood in for here by a runner that
 * keeps that order (render, then the commit's layout effects, then the passive ones when asked).
 */

const react = vi.hoisted(() => {
  interface Slot {
    value?: unknown;
    current?: unknown;
    deps?: readonly unknown[];
    cleanup?: unknown;
  }
  const slots: Slot[] = [];
  const layout: (() => void)[] = [];
  const passive: (() => void)[] = [];
  let at = 0;
  const slot = (): Slot => {
    const s = slots[at] ?? {};
    slots[at] = s;
    at += 1;
    return s;
  };
  const changed = (was: readonly unknown[] | undefined, deps: readonly unknown[] | undefined): boolean => {
    if (was === undefined || deps === undefined) return true;
    return was.length !== deps.length || deps.some((dep, i) => !Object.is(dep, was[i]));
  };
  const effect =
    (queue: (() => void)[]) =>
    (run: () => unknown, deps?: readonly unknown[]): void => {
      const s = slot();
      if (s.deps !== undefined && !changed(s.deps, deps)) return;
      s.deps = deps;
      queue.push(() => {
        if (typeof s.cleanup === 'function') (s.cleanup as () => void)();
        s.cleanup = run();
      });
    };
  return {
    hooks: {
      useState: (initial: unknown) => {
        const s = slot();
        if (!('value' in s)) s.value = initial;
        return [
          s.value,
          (update: (was: unknown) => unknown) => {
            s.value = update(s.value);
          },
        ];
      },
      useRef: (initial: unknown) => {
        const s = slot();
        if (!('current' in s)) s.current = initial;
        return s;
      },
      useLayoutEffect: effect(layout),
      useEffect: effect(passive),
    },
    /** A render of the hook: what it returns, with its effects queued. */
    render: <T>(hook: () => T): T => {
      at = 0;
      return hook();
    },
    /** The commit: its layout effects, in order. */
    commit: () => {
      for (const run of layout.splice(0)) run();
    },
    /** The passive effects, in a later task. */
    passive: () => {
      for (const run of passive.splice(0)) run();
    },
    /** The count the hook holds now (its first slot). */
    count: () => slots[0]?.value,
    reset: () => {
      slots.length = 0;
      layout.length = 0;
      passive.length = 0;
    },
  };
});
vi.mock('react', () => react.hooks);

const [studio] = LOWER_THIRD_FONT_CHOICES.filter((choice) => choice.bundled === 'studio');
const family = studio?.families[0] ?? '';

/** A slide's text box in this font (a studio font, or the bundled one for null). */
const box = (fontFamily: string | null): TextElement => ({
  id: 'placeholder-box',
  kind: 'text',
  frame: { x: 0, y: 0, width: 800, height: 300 },
  text: 'Placeholder words',
  lang: 'en',
  style: {
    fontFamily,
    fontSize: 60,
    fontWeight: 400,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.2,
    shadow: false,
  },
});

let fonts: EventTarget;
const arrive = (faces: { family: string }[]) =>
  fonts.dispatchEvent(Object.assign(new Event('loadingdone'), { fontfaces: faces }));

beforeEach(() => {
  react.reset();
  fonts = new EventTarget();
  vi.stubGlobal('document', { fonts });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a drawing whose font filter changes takes the new one in the commit (review3 S1)', () => {
  it('hears a studio face of the new slide’s font that arrives before the passive effects run', () => {
    expect(family).not.toBe('');
    const before = withTextBoxes([box(null)]);
    const after = withTextBoxes([box(`'${family}'`)]);
    // The old slide, drawn and listening.
    react.render(() => useFontArrivals(before));
    react.commit();
    react.passive();
    arrive([{ family }]);
    expect(react.count(), 'the old slide is not in the studio font').toBe(0);
    // The next slide, in the studio font: committed; its face lands before the passive effects run.
    react.render(() => useFontArrivals(after));
    react.commit();
    arrive([{ family }]);
    expect(react.count(), 'heard in the gap').toBe(1);
    react.passive();
    arrive([{ family }]);
    expect(react.count(), 'and after it, once each').toBe(2);
  });

  it('still takes nothing of the studio’s that the slide does not use, and stops when off', () => {
    const plain = withTextBoxes([box(null)]);
    react.render(() => useFontArrivals(plain));
    react.commit();
    react.passive();
    arrive([{ family }]);
    expect(react.count()).toBe(0);
    arrive([{ family: 'Noto Sans' }]);
    expect(react.count()).toBe(1);
    react.render(() => useFontArrivals(plain, false));
    react.commit();
    react.passive();
    arrive([{ family: 'Noto Sans' }]);
    expect(react.count(), 'no listener while off').toBe(1);
  });
});

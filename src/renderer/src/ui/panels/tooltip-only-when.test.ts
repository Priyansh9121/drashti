import { createElement, isValidElement } from 'react';
import type { EffectCallback, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from './Tooltip';

/*
 * A tooltip shown only while its onlyWhen holds (Play's and Pause's in Audio's row, music/play-words.ts: only while
 * their words are hidden). Review N6 of s60-rail: it was checked as the tip opened, not again while it stood open, so a
 * row widened under an open tip (the window, or the live column's splitter) brought the words back beside a tooltip
 * repeating them. The real Tooltip runs here on its own hooks, without a page: its effects run as React runs them on
 * each commit, its anchor and tip are boxes, and a ResizeObserver hears what this test resizes.
 */

interface Props {
  ref?: { current: unknown };
  role?: string;
  className?: string;
  tabIndex?: number;
  children?: ReactNode;
  onPointerEnter?: (event: { clientX: number; clientY: number }) => void;
  onPointerMove?: (event: { clientX: number; clientY: number }) => void;
  onPointerLeave?: () => void;
  onFocus?: (event: { target: { matches: (selector: string) => boolean } }) => void;
  'data-opened-by'?: string;
}
interface Effect {
  deps: readonly unknown[] | undefined;
  run: EffectCallback;
  stop?: (() => void) | undefined;
  pending: boolean;
}

// One mounted Tooltip's hooks: its slots kept between renders, its effects collected by their place in it.
const hooks = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  effects: new Map<number, Effect>(),
  dirty: false,
}));
const changed = (deps: readonly unknown[] | undefined, was: readonly unknown[] | undefined) =>
  deps === undefined || was === undefined || deps.some((dep, i) => !Object.is(dep, was[i]));
vi.mock('react', async (importOriginal) => {
  const effect = (run: EffectCallback, deps?: readonly unknown[]) => {
    const index = hooks.at++;
    const was = hooks.effects.get(index);
    if (!was || changed(deps, was.deps))
      hooks.effects.set(index, { deps, run, stop: was?.stop, pending: true });
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useId: () => 'tip',
    useState: (initial: unknown) => {
      const index = hooks.at++;
      // Its own tooltip's slots, though another tooltip is being drawn when it is set (one hands over to the next).
      const slots = hooks.slots;
      if (!(index in slots)) slots[index] = initial;
      return [
        slots[index],
        (value: unknown) => {
          if (Object.is(value, slots[index])) return;
          slots[index] = value;
          hooks.dirty = true;
        },
      ];
    },
    useRef: (initial: unknown) => (hooks.slots[hooks.at++] ??= { current: initial }),
    useCallback: (callback: unknown, deps: readonly unknown[]) => {
      const index = hooks.at++;
      const was = hooks.slots[index] as { callback: unknown; deps: readonly unknown[] } | undefined;
      if (!was || changed(deps, was.deps)) hooks.slots[index] = { callback, deps };
      return (hooks.slots[index] as { callback: unknown }).callback;
    },
    useEffect: effect,
    useLayoutEffect: effect,
  };
});
vi.mock('react-dom', () => ({ createPortal: (children: ReactNode) => children }));
// Its arrival and exit copies are transient-motion's own (tests/rules/look/top-bar-and-tools/transient-motion.test.ts), not this test's; what
// Tooltip asks of them is: each arrival, and whether it may move (arriveTransient's enabled, true unless said).
const arrivals = vi.hoisted(() => ({ asked: [] as { kind: string; moving: boolean }[] }));
vi.mock('../movement/transient-motion', () => ({
  arriveTransient: (_node: unknown, kind: string, enabled = true) => {
    arrivals.asked.push({ kind, moving: enabled });
  },
  leaveTransient: () => undefined,
}));

class Resize {
  static all: Resize[] = [];
  observed = new Set<unknown>();
  constructor(readonly notify: () => void) {
    Resize.all.push(this);
  }
  observe(node: unknown) {
    this.observed.add(node);
  }
  unobserve(node: unknown) {
    this.observed.delete(node);
  }
  disconnect() {
    this.observed.clear();
  }
  /** The frame after a box is resized: every observer of it hears. */
  static deliver(node: unknown) {
    for (const observer of Resize.all) if (observer.observed.has(node)) observer.notify();
  }
  static watching(node: unknown) {
    return Resize.all.filter((observer) => observer.observed.has(node)).length;
  }
}

// The button's wrapper, in the row (200-272 across, 400-432 down), and the tip itself, drawn above it where it is
// placed: 6 px above, centred, and wider than the button, as the rail's are (176-296 across, 370-394 down).
const anchor = {
  isConnected: true,
  matches: () => true,
  getBoundingClientRect: () => ({ top: 400, bottom: 432, left: 200, width: 72 }),
};
const tip = {
  getBoundingClientRect: () => ({ left: 176, top: 370, bottom: 394, width: 120, height: 24 }),
  classList: { contains: () => false },
};
// How long a tip stays once the pointer has left its button and its words (Tooltip.tsx's GRACE_MS, WCAG 1.4.13).
const GRACE_MS = 300;
let wordsHidden: boolean;
let props: Parameters<typeof Tooltip>[0];
let tree: ReactNode;
let tipRef: { current: unknown } | undefined;
let frames: ReturnType<typeof vi.fn>;
// The window has opened (ui/movement/motion.ts: data-opened on the page); until then whatever is there is simply there.
let windowOpened: boolean;
// The button it is for, as Tooltip takes it: an element it can describe.
const button = (label: string) =>
  createElement('button', { 'aria-label': label, 'aria-describedby': undefined });
// Whether a render or an effect set state (read through a call: the loop below cleared it before them).
const redrawn = () => hooks.dirty;

function nodes(at: ReactNode): Props[] {
  if (Array.isArray(at)) return (at as ReactNode[]).flatMap(nodes);
  if (!isValidElement<Props>(at)) return [];
  return [at.props, ...nodes(at.props.children)];
}
/** A commit: render, refs attached (the tip's let go once it is gone), then its effects, until nothing changes. */
function draw() {
  do {
    hooks.dirty = false;
    hooks.at = 0;
    tree = Tooltip(props);
    const drawn = nodes(tree);
    // Its wrapper: the one with focus's handler, which a tooltip for the keyboard only has too (pointer false).
    const wrapper = drawn.find((p) => p.onFocus);
    if (wrapper?.ref) wrapper.ref.current = anchor;
    const shown = drawn.find((p) => p.role === 'tooltip');
    tipRef = shown?.ref ?? tipRef;
    if (tipRef) tipRef.current = shown ? tip : null;
    for (const effect of [...hooks.effects.values()])
      if (effect.pending) {
        effect.pending = false;
        effect.stop?.();
        const stop = effect.run();
        effect.stop = typeof stop === 'function' ? stop : undefined;
      }
  } while (redrawn());
}
const wrapper = () => nodes(tree).find((p) => p.onFocus) ?? {};
const open = () => nodes(tree).some((p) => p.role === 'tooltip');
// The pointer on its button.
const onButton = { clientX: 236, clientY: 416 };
function hover() {
  wrapper().onPointerEnter?.(onButton);
  draw();
  vi.advanceTimersByTime(450);
  draw();
}
function focus() {
  wrapper().onFocus?.({ target: { matches: (selector) => selector === ':focus-visible' } });
  draw();
}
function widen() {
  wordsHidden = false;
  Resize.deliver(anchor);
  draw();
}

beforeEach(() => {
  vi.useFakeTimers();
  hooks.slots = [];
  hooks.effects = new Map();
  tipRef = undefined;
  Resize.all = [];
  wordsHidden = true;
  anchor.matches = () => true;
  frames = vi.fn();
  windowOpened = true;
  arrivals.asked = [];
  vi.stubGlobal('ResizeObserver', Resize);
  vi.stubGlobal('requestAnimationFrame', frames);
  // The tip's portal target (react-dom's createPortal is this file's stand-in, above), and the page saying whether
  // the window has opened.
  vi.stubGlobal('document', {
    // No LIVE in this page (tip-place.test.ts has it).
    querySelector: () => null,
    body: { matches: () => false },
    documentElement: { hasAttribute: (name: string) => name === 'data-opened' && windowOpened },
  });
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      innerWidth: 1024,
      setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => {
        clearTimeout(id);
      },
      requestAnimationFrame: frames,
    }),
  );
  props = {
    content: 'Pause',
    describes: false,
    onlyWhen: () => wordsHidden,
    children: button('Pause'),
  };
  draw();
});
afterEach(() => {
  for (const effect of hooks.effects.values()) effect.stop?.();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('pending tooltip ownership', () => {
  it('rejects a stale delayed pointer request after the anchor stops being hovered, without pointerout', () => {
    wrapper().onPointerEnter?.(onButton);
    draw();
    anchor.matches = () => false;
    wait(450);
    expect(open()).toBe(false);
    anchor.matches = () => true;
    wrapper().onPointerMove?.(onButton);
    wait(450);
    expect(open()).toBe(true);
  });

  it('a stale enter for an anchor no longer hovered cannot cancel the current real hover', () => {
    wrapper().onPointerEnter?.(onButton);
    draw();
    wait(200);
    const stale = nextButton({ ...anchor, matches: () => false });
    stale.reach(500, 500);
    wait(250);
    expect(open()).toBe(true);
    expect(stale.open()).toBe(false);
    stale.leave();
  });

  it('only lets the latest real hover open, even if the previous element never received pointerout', () => {
    wrapper().onPointerEnter?.(onButton);
    draw();
    wait(200);
    const next = nextButton();
    next.reach(500, 500);
    wait(250);
    expect(open()).toBe(false);
    expect(next.open()).toBe(false);
    wait(200);
    expect(open()).toBe(false);
    expect(next.open()).toBe(true);
    next.leave();
  });
});

describe('a tooltip shown only while its onlyWhen holds (rail review N6)', () => {
  for (const [how, show] of [
    ['hovered', hover],
    ['reached by the keyboard', focus],
  ] as const)
    it(`goes as the row is widened under it, ${how}, and the button's words come back`, () => {
      show();
      expect(open()).toBe(true);
      widen();
      expect(open()).toBe(false);
    });

  it('stays while the row is resized and the words stay hidden', () => {
    hover();
    Resize.deliver(anchor);
    draw();
    expect(open()).toBe(true);
  });

  it('checks again with what its owner last rendered, though each render gives it a new onlyWhen', () => {
    hover();
    let roomNow = false;
    for (let i = 0; i < 3; i++) {
      props = { ...props, onlyWhen: () => !roomNow };
      draw();
    }
    roomNow = true;
    Resize.deliver(anchor);
    draw();
    expect(open()).toBe(false);
  });

  it('watches its button only while it is open, with one observer and no frame loop', () => {
    expect(Resize.watching(anchor)).toBe(0);
    hover();
    for (let i = 0; i < 3; i++) {
      props = { ...props, onlyWhen: () => wordsHidden };
      draw();
    }
    expect(Resize.watching(anchor)).toBe(1);
    expect(Resize.all).toHaveLength(1);
    wrapper().onPointerLeave?.();
    draw();
    vi.advanceTimersByTime(GRACE_MS);
    draw();
    expect(open()).toBe(false);
    expect(Resize.watching(anchor)).toBe(0);
    expect(frames).not.toHaveBeenCalled();
  });

  it('does not open after its moment when the words came back meanwhile', () => {
    wrapper().onPointerEnter?.(onButton);
    draw();
    vi.advanceTimersByTime(200);
    wordsHidden = false;
    vi.advanceTimersByTime(250);
    draw();
    expect(open()).toBe(false);
  });
});

describe('a tooltip for the keyboard only (pointer false: a playlist row’s whole name where it ends in “…”, alpha.27)', () => {
  it('takes nothing from the pointer, opens on the keyboard’s focus while its onlyWhen holds, and gives that its box', () => {
    const given: unknown[] = [];
    props = {
      ...props,
      pointer: false,
      fill: true,
      onlyWhen: (at) => {
        given.push(at);
        return wordsHidden;
      },
    };
    draw();
    expect(wrapper().onPointerEnter).toBeUndefined();
    expect(wrapper().onPointerMove).toBeUndefined();
    expect(wrapper().onPointerLeave).toBeUndefined();
    // It fills the row it is in, as the row's button does (w-full), not inline at its own width.
    expect(wrapper().className).toBe('flex min-w-0 flex-1');
    focus();
    expect(open()).toBe(true);
    expect(given.at(-1)).toBe(anchor);
    widen();
    expect(open()).toBe(false);
  });

  it('stays shut while its onlyWhen does not hold (the whole name in view)', () => {
    wordsHidden = false;
    props = { ...props, pointer: false, fill: true };
    draw();
    focus();
    expect(open()).toBe(false);
  });
});

describe('a tooltip with no onlyWhen (every other tooltip)', () => {
  it('watches nothing and is unchanged: shown after its moment, gone its grace after the pointer leaves', () => {
    props = { content: 'Next track', children: button('Next track') };
    draw();
    // Inline at its own width, as before.
    expect(wrapper().className).toBe('inline-flex');
    hover();
    expect(open()).toBe(true);
    expect(Resize.all).toHaveLength(0);
    wrapper().onPointerLeave?.();
    draw();
    vi.advanceTimersByTime(GRACE_MS);
    draw();
    expect(open()).toBe(false);
  });
});

/** The pointer at (x, y) in the window. */
function point(x: number, y: number) {
  window.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: x, clientY: y }));
  draw();
}
function leave() {
  wrapper().onPointerLeave?.();
  draw();
}
function wait(ms: number) {
  vi.advanceTimersByTime(ms);
  draw();
}
/** Another tooltip's button, drawn with hooks of its own: the pointer reaching it, moving on it, leaving it. */
function nextButton(node = anchor) {
  const own = { slots: [] as unknown[], at: 0, effects: new Map<number, Effect>() };
  const drawn = () => {
    const mine = { slots: hooks.slots, effects: hooks.effects };
    Object.assign(hooks, own, { at: 0 });
    const all = nodes(
      Tooltip({ content: 'Open Messages tool', describes: false, children: button('Messages') }),
    );
    const wrapper = all.find((p) => p.onFocus);
    if (wrapper?.ref) wrapper.ref.current = node;
    Object.assign(hooks, mine);
    return all;
  };
  const its = () => drawn().find((p) => p.onPointerEnter) ?? {};
  return {
    reach(x: number, y: number) {
      its().onPointerEnter?.({ clientX: x, clientY: y });
      draw();
    },
    move(x: number, y: number) {
      its().onPointerMove?.({ clientX: x, clientY: y });
      draw();
    },
    leave() {
      its().onPointerLeave?.();
      draw();
    },
    open: () => drawn().some((p) => p.role === 'tooltip'),
  };
}
/**
 * The pointer from its button straight up onto its words, over the next tooltip's button that lies under them from
 * just above its own (the tool above it on the rail; its words lie over that tool's button).
 */
function upOver(next: ReturnType<typeof nextButton>) {
  leave();
  point(236, 399); // between them
  next.reach(236, 398);
  point(236, 398);
  next.move(236, 398);
  point(236, 380); // on its words, over the next button
  next.move(236, 380);
}

/*
 * Its words can be read where they are (WCAG 1.4.13 Content on Hover or Focus, codex a11y27 MUST 2, from alpha.26: the
 * rail's, the running tools' and Music's narrow Play and Pause tips went the moment the pointer left their button).
 * The pointer can cross onto them and rest there; they go a moment after it leaves both, at once with Escape or a
 * press. They never take a press or the focus: the pointer goes through them, as before.
 */
describe('a tooltip the pointer can move onto (codex a11y27 MUST 2)', () => {
  beforeEach(() => {
    props = { content: 'Open Chat tool', describes: false, children: button('Chat') };
    draw();
  });

  it('stays as the pointer crosses from its button onto its words, however slowly, and while it rests there', () => {
    hover();
    leave();
    point(236, 397); // between them
    wait(GRACE_MS * 3);
    expect(open()).toBe(true);
    point(236, 380); // on its words
    wait(10_000);
    expect(open()).toBe(true);
    point(290, 380); // on its words, beyond its button's width
    wait(10_000);
    expect(open()).toBe(true);
  });

  it('goes its grace after the pointer leaves both its button and its words, and not before', () => {
    hover();
    leave();
    point(600, 120);
    wait(GRACE_MS - 1);
    expect(open()).toBe(true);
    wait(1);
    expect(open()).toBe(false);
    hover();
    leave();
    point(236, 380);
    point(600, 120);
    wait(GRACE_MS - 1);
    expect(open()).toBe(true);
    wait(1);
    expect(open()).toBe(false);
  });

  it('goes at once with Escape, wherever the pointer rests on it, and stays gone', () => {
    hover();
    leave();
    point(236, 380);
    expect(open()).toBe(true);
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    draw();
    expect(open()).toBe(false);
    point(240, 382);
    wait(10_000);
    expect(open()).toBe(false);
  });

  it('takes no press and no focus: the pointer goes through its words, and a press there puts it away', () => {
    hover();
    leave();
    point(236, 380);
    const words = nodes(tree).find((p) => p.role === 'tooltip');
    expect(words?.className).toContain('pointer-events-none');
    expect(words?.tabIndex).toBeUndefined();
    window.dispatchEvent(new Event('pointerdown'));
    draw();
    expect(open()).toBe(false);
  });

  it('hands over at once to the next tooltip’s button the pointer reaches off its words, so two never stand together', () => {
    const next = nextButton();
    hover();
    leave();
    next.reach(320, 416); // the next button along the row, beside it, clear of its words
    point(320, 416);
    expect(open()).toBe(false);
  });

  it('stays as the pointer moves straight up from its button onto its words, over the button under them', () => {
    const next = nextButton();
    hover();
    upOver(next);
    wait(10_000);
    expect(open()).toBe(true);
    expect(next.open()).toBe(false);
  });

  it('still goes from its words over another button: its grace after they are left, and to that button beyond them', () => {
    const next = nextButton();
    hover();
    upOver(next);
    point(280, 380); // on its words, beside the rail
    next.leave();
    point(310, 380); // off its words
    wait(GRACE_MS - 1);
    expect(open()).toBe(true);
    wait(1);
    expect(open()).toBe(false);
    wait(10_000);
    expect(next.open()).toBe(false);
    hover();
    upOver(next);
    point(236, 366); // on the next button, above its words
    next.move(236, 366);
    expect(open()).toBe(false);
    wait(449);
    expect(next.open()).toBe(false);
    wait(1);
    expect(next.open()).toBe(true);
  });

  it('leaves a tip the keyboard opened to the keyboard: a pointer passing over its words does not put it away', () => {
    focus();
    point(236, 380);
    point(600, 120);
    wait(10_000);
    expect(open()).toBe(true);
  });
});

describe('a tooltip as the window opens (motion.spec :684: the window opens settled)', () => {
  it('shown by a pointer that rested on its button as the window opened, it arrives still, though it shows after', () => {
    // Started again in Lively under a pointer resting on a button: the pointer is on it while the window opens,
    // and the window has opened by the time the tip's moment is up.
    windowOpened = false;
    wrapper().onPointerEnter?.(onButton);
    draw();
    windowOpened = true;
    vi.advanceTimersByTime(450);
    draw();
    expect(open()).toBe(true);
    expect(arrivals.asked.length).toBeGreaterThan(0);
    expect(arrivals.asked.filter((a) => a.moving)).toEqual([]);
  });

  it('reached by the keyboard as the window opens, it arrives still', () => {
    windowOpened = false;
    focus();
    windowOpened = true;
    draw();
    expect(open()).toBe(true);
    expect(arrivals.asked.filter((a) => a.moving)).toEqual([]);
  });

  it('shown by a pointer that came after the window opened, it arrives as ever', () => {
    hover();
    expect(open()).toBe(true);
    expect(arrivals.asked).toEqual([{ kind: 'pop', moving: true }]);
  });

  it('a pointer coming again after the window opened: that tip arrives as ever', () => {
    windowOpened = false;
    wrapper().onPointerEnter?.(onButton);
    draw();
    windowOpened = true;
    vi.advanceTimersByTime(450);
    draw();
    wrapper().onPointerLeave?.();
    draw();
    vi.advanceTimersByTime(GRACE_MS);
    draw();
    expect(open()).toBe(false);
    arrivals.asked = [];
    hover();
    expect(open()).toBe(true);
    expect(arrivals.asked).toEqual([{ kind: 'pop', moving: true }]);
  });
});

/*
 * A tooltip its owner says when to show (shows): the top bar's live line, whose tooltip says the sound's name only
 * while the sound's part beside the line has given way (sc-trproof's review of b332d42842). Read from the store only
 * as it opened and on a resize, it outlasted the sound's part coming back, and never came as the part gave way under a
 * resting pointer.
 */
describe('a tooltip its owner says when to show (shows: the top bar’s live line)', () => {
  beforeEach(() => {
    props = {
      content: 'Live: Audio · Placeholder audio',
      side: 'bottom',
      className: 'flex min-w-0',
      shows: true,
      children: button('Live: Audio'),
    };
    draw();
  });
  const says = (shows: boolean) => {
    props = { ...props, shows };
    draw();
  };

  it('goes as its owner says it no longer shows, the pointer resting on its element', () => {
    hover();
    expect(open()).toBe(true);
    says(false);
    expect(open()).toBe(false);
  });

  it('is there as its owner says it shows, under a pointer that came to rest while it did not', () => {
    says(false);
    hover();
    expect(open()).toBe(false);
    says(true);
    expect(open()).toBe(true);
  });

  it('comes and goes with its owner’s word while the pointer rests, and not for a pointer that has left', () => {
    hover();
    says(false);
    says(true);
    expect(open()).toBe(true);
    says(false);
    leave();
    wait(GRACE_MS);
    says(true);
    expect(open()).toBe(false);
  });

  it('on the keyboard’s focus too: shut while its owner says no, there as it says yes', () => {
    says(false);
    focus();
    expect(open()).toBe(false);
    says(true);
    expect(open()).toBe(true);
  });
});

/*
 * The pointer coming onto it where React said no enter (access-stop:634 on Windows, more13w's pointer record: a
 * pointerover and a pointermove on the line, no pointerout, no tooltip). The element under a resting pointer was taken
 * away (Pro Mode's top bar as Simple Mode came): Chromium sends no pointerout for it, the next pointerover names a parent
 * of it still in the page, and React leaves its enter to that pointerout. Its first move on its element is its enter.
 */
describe('a tooltip whose enter React never said (access-stop:634 on Windows)', () => {
  beforeEach(() => {
    props = {
      content: 'No access list: Drashti keeps working for 9 minutes more',
      describes: false,
      side: 'bottom',
      children: button('No access list'),
    };
    draw();
  });
  const moveOn = (x = onButton.clientX) => {
    wrapper().onPointerMove?.({ clientX: x, clientY: onButton.clientY });
    draw();
  };
  const press = () => {
    (wrapper() as { onPointerDown?: () => void }).onPointerDown?.();
    draw();
  };

  it('shows its moment after the pointer’s first move on its element, as after an enter, and moves on it change nothing', () => {
    moveOn();
    wait(449);
    expect(open()).toBe(false);
    moveOn(240);
    wait(1);
    expect(open()).toBe(true);
    moveOn(250);
    wait(10_000);
    expect(open()).toBe(true);
  });

  it('a press or Escape still puts it away for good: moves on its element after them bring it back no more than before', () => {
    hover();
    press();
    expect(open()).toBe(false);
    moveOn(240);
    wait(10_000);
    expect(open()).toBe(false);
    leave();
    hover();
    expect(open()).toBe(true);
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    draw();
    expect(open()).toBe(false);
    moveOn(240);
    wait(10_000);
    expect(open()).toBe(false);
  });

  it('a press before any enter or move on its element puts it away for good too, until the pointer leaves (sc-review-2’s nit on 80aaf55ec7)', () => {
    // The pointer is on its element as it presses: its moves after the press are no first move, and bring no tip.
    press();
    moveOn(240);
    wait(10_000);
    expect(open()).toBe(false);
    leave();
    moveOn();
    wait(449);
    expect(open()).toBe(false);
    wait(1);
    expect(open()).toBe(true);
  });

  it('after the pointer has left, a move back on with no enter shows it again, its moment after', () => {
    hover();
    leave();
    wait(GRACE_MS);
    expect(open()).toBe(false);
    moveOn();
    wait(449);
    expect(open()).toBe(false);
    wait(1);
    expect(open()).toBe(true);
  });
});

/*
 * What opened a tip is said on it (data-opened-by) for the operator motion owner (motion/operator/operator-bindings.ts), which
 * gives a tip the pointer opened the pointer's face: it counted the pointer as the last input for only 500 ms, and a
 * still hand's tip comes 450 ms after its move and a render later, so it took the tip for the keyboard's and gave it
 * no face (transient-motion :534, reh1 mac-R12).
 */
describe('a tooltip says what opened it (transient-motion :534)', () => {
  const openedBy = () => nodes(tree).find((p) => p.role === 'tooltip')?.['data-opened-by'];

  it('the pointer resting on its element through its moment', () => {
    hover();
    expect(open()).toBe(true);
    expect(openedBy()).toBe('pointer');
  });

  it('the keyboard’s focus', () => {
    focus();
    expect(open()).toBe(true);
    expect(openedBy()).toBe('keyboard');
  });

  it('what opened it last: the keyboard after the pointer had opened and left it', () => {
    hover();
    expect(openedBy()).toBe('pointer');
    wrapper().onPointerLeave?.();
    draw();
    vi.advanceTimersByTime(GRACE_MS);
    draw();
    expect(open()).toBe(false);
    focus();
    expect(open()).toBe(true);
    expect(openedBy()).toBe('keyboard');
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clipInside,
  copyHeld,
  foldCopy,
  foldMove,
  glides,
  glidesIn,
  pressFold,
  scrollsBack,
  whenArrived,
} from './fold';
import type { FoldMotionLease } from './fold-motion-owner';
import { FoldMotionOwner } from './fold-motion-owner';
import { animateMotion, hostless, leave, livelyWith } from '../movement/motion';

/*
 * A section's fold (alpha.24, uimotion; the owner's QA24-UI-3 "more interactive and more animated, more transitions"):
 * when a section under LIVE folds or unfolds with motion, and how. It moves only once the window has opened, with a
 * graphics chip known to be there (as a live look's touch needs one), with interface motion not Off and the computer not
 * set to reduce motion; and, as Lively's glides, never while the show is changing (0.8 s after an engine change).
 */

const QUIET = { opened: true, off: false, chip: 'yes', sinceShow: 5000 } as const;

describe('how a section folds', () => {
  it('fades in Calm and unrolls in Lively', () => {
    expect(foldMove({ ...QUIET, motion: 'calm' })).toBe('calm');
    expect(foldMove({ ...QUIET, motion: undefined })).toBe('calm');
    expect(foldMove({ ...QUIET, motion: 'lively' })).toBe('lively');
  });

  it('moves not at all while the window opens, with Off or reduced motion, without a known graphics chip, or as the show changes', () => {
    for (const motion of ['calm', 'lively']) {
      expect(foldMove({ ...QUIET, motion, opened: false }), `${motion}, opening`).toBeNull();
      expect(foldMove({ ...QUIET, motion, off: true }), `${motion}, reduced`).toBeNull();
      expect(foldMove({ ...QUIET, motion, chip: 'no' }), `${motion}, no chip`).toBeNull();
      expect(foldMove({ ...QUIET, motion, chip: 'unknown' }), `${motion}, chip not said yet`).toBeNull();
      expect(foldMove({ ...QUIET, motion, chip: undefined }), `${motion}, no chip said`).toBeNull();
      expect(foldMove({ ...QUIET, motion, sinceShow: 800 }), `${motion}, the show just changed`).toBeNull();
      expect(foldMove({ ...QUIET, motion, sinceShow: 801 }), `${motion}, quiet again`).not.toBeNull();
    }
    expect(foldMove({ ...QUIET, motion: 'off' })).toBeNull();
  });
});

describe('what is under a section, gliding to its new place (Lively)', () => {
  it('glides each part from where it was by the difference, and leaves still what did not move', () => {
    expect(glides([100, 200, 300], [160, 260, 300])).toEqual([-60, -60, 0]);
    expect(glides([100, 200], [40.4, 199.5])).toEqual([59.6, 0]);
  });

  it('glides nothing it cannot pair', () => {
    expect(glides([100], [160, 260])).toEqual([0, 0]);
    expect(glides([], [])).toEqual([]);
  });
});

describe('the copy of what folds away, kept inside its column', () => {
  it('is clipped to the column’s scrolling part, in the window', () => {
    expect(clipInside({ top: 300, right: 1000, bottom: 600, left: 620 }, { width: 1024, height: 645 })).toBe(
      'inset(300px 24px 45px 620px)',
    );
  });

  it('never clips by less than nothing', () => {
    expect(clipInside({ top: -10, right: 1100, bottom: 700, left: -5 }, { width: 1024, height: 645 })).toBe(
      'inset(0px 0px 0px 0px)',
    );
  });
});

/*
 * The release lead's review (27 Nov 2026). MUST-1: Lively, all of it, waits for a graphics chip (a new install's
 * default stays Lively; without a chip it looks as Calm does). MUST-2: no copy of what folds away is drawn where a show
 * control could end up under it.
 */
describe('Lively, held as every newer motion is', () => {
  const NOW = { motion: 'lively', off: false, chip: 'yes', sinceShow: 5000 } as const;

  it('moves with a graphics chip, the show quiet', () => {
    expect(livelyWith(NOW)).toBe(true);
  });

  it('is held without a known chip, with Off or reduced motion, in Calm, or as the show changes', () => {
    expect(livelyWith({ ...NOW, chip: 'no' })).toBe(false);
    expect(livelyWith({ ...NOW, chip: 'unknown' })).toBe(false);
    expect(livelyWith({ ...NOW, chip: undefined })).toBe(false);
    expect(livelyWith({ ...NOW, off: true })).toBe(false);
    expect(livelyWith({ ...NOW, motion: 'calm' })).toBe(false);
    expect(livelyWith({ ...NOW, sinceShow: 800 })).toBe(false);
  });
});

describe('the copy of what folds away', () => {
  it('is Calm’s or Lively’s when no show control is near', () => {
    expect(foldCopy('calm', false)).toBe('fold');
    expect(foldCopy('lively', false)).toBe('fold-lively');
  });

  it('is never drawn where it is held (copyHeld, below)', () => {
    expect(foldCopy('calm', true)).toBeNull();
    expect(foldCopy('lively', true)).toBeNull();
  });
});

/*
 * Lead 2's hands-on pass of 68394720e (N/reports/a24-uimotion-handson.md, problem 1): folding the last section with the
 * column scrolled to its end, the column scrolls back at once, and a glide measured in the window's coordinates read
 * that as the section moving (its heading slid over the one above for 187.5 ms). Measured inside the scrolling part,
 * a fold that only scrolls the column glides nothing; and no copy is drawn where the column will scroll back.
 */
describe('a fold at the column’s end', () => {
  it('glides only what moved inside the scrolling part, never the column scrolling back', () => {
    // OSC, the last section, folded at the end: the column scrolls back 80 px, OSC's heading stays where it is in it.
    expect(glidesIn({ tops: [900], scroll: 500 }, { tops: [980], scroll: 420 })).toEqual([0]);
    // A section in the middle folded at the end: the ones under it move up 80 px inside the column, the column 30.
    expect(glidesIn({ tops: [300, 700], scroll: 500 }, { tops: [330, 650], scroll: 470 })).toEqual([0, 80]);
    // Not scrolled: as before.
    expect(glidesIn({ tops: [100, 200], scroll: 0 }, { tops: [100, 280], scroll: 0 })).toEqual([0, -80]);
  });

  it('knows when folding will scroll the column back', () => {
    // 1965 tall, 504 in sight, at its end (1461): 80 px folding away scrolls it back.
    expect(scrollsBack({ scrollTop: 1461, clientHeight: 504, scrollHeight: 1965 }, 80)).toBe(true);
    // Room under what is in sight for what goes: no scrolling back.
    expect(scrollsBack({ scrollTop: 1000, clientHeight: 504, scrollHeight: 1965 }, 80)).toBe(false);
    expect(scrollsBack({ scrollTop: 0, clientHeight: 504, scrollHeight: 504 }, 80)).toBe(false);
  });
});

/*
 * Lead 2's hands-on pass of uilook (N/reports/a24-uilook-handson.md, problem 1, uimotion's): in a light look a fold's
 * copy drew Black's dark controls, because the page's styles copied into its shadow root set Tailwind's theme on its
 * host (`:root, :host { --color-* }`) over the appearance <html> carries. The copy's styles keep no :host part, so the
 * host inherits the window's own appearance, as everything in the page does.
 */
describe('the copy draws in the window’s appearance', () => {
  it('keeps no :host part of a selector', () => {
    expect(hostless(':root, :host')).toBe(':root');
    expect(hostless('html, :host')).toBe('html');
    expect(hostless(':host')).toBe(':not(*)');
    expect(hostless(':host(.x) .y, .z')).toBe('.z');
  });

  it('leaves every other selector as it is, commas inside brackets too', () => {
    expect(hostless('.a, .b')).toBe('.a, .b');
    expect(hostless(':is(.a, .b) > .c')).toBe(':is(.a, .b) > .c');
    expect(hostless(':where(.hostile), .host')).toBe(':where(.hostile), .host');
  });
});

/*
 * Lead 2's item 8 for alpha.24 (the release lead's review of uimotion, NOTE-4 and NOTE-5). First: a change of motion
 * within 0.45 s of a heading's press played the insides' arrival again (Off, then Calm; Calm, then Lively), because the
 * section forgot how its insides arrived only on a timer. It now forgets as soon as their own arrival ends or is stopped,
 * the timer kept as the latest.
 */
describe('a section forgets how its insides arrived as soon as they have', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The insides as the browser has them: their own animations (a CSS animation has a name; a transition has none). */
  const body = (animations: { finished: Promise<unknown>; animationName?: string }[]) => ({
    getAnimations: () => animations,
  });
  const arrival = () => {
    let finish: () => void = () => undefined;
    let cancel: () => void = () => undefined;
    const finished = new Promise<void>((resolve, reject) => {
      finish = resolve;
      cancel = () => {
        reject(new DOMException('cancelled', 'AbortError'));
      };
    });
    return { animation: { finished, animationName: 'fade-in' }, finish, cancel };
  };
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  it('when their arrival ends', async () => {
    const a = arrival();
    const done = vi.fn();
    whenArrived(body([a.animation]), done, 60_000);
    await flush();
    expect(done).not.toHaveBeenCalled();
    a.finish();
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('when their arrival is stopped (a change of motion: Off, reduced motion, Calm from Lively), so it never plays again', async () => {
    const a = arrival();
    const done = vi.fn();
    whenArrived(body([a.animation]), done, 60_000);
    a.cancel();
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('at once when nothing arrives (a show control in them, Off): transitions are not their arrival', () => {
    const done = vi.fn();
    whenArrived(body([]), done, 60_000);
    expect(done).toHaveBeenCalledTimes(1);
    const other = vi.fn();
    whenArrived(body([{ finished: new Promise(() => undefined) }]), other, 60_000);
    expect(other).toHaveBeenCalledTimes(1);
  });

  it('at the latest after the time given (a hidden window), and never once stopped', () => {
    vi.useFakeTimers();
    const done = vi.fn();
    whenArrived(body([arrival().animation]), done, 450);
    vi.advanceTimersByTime(449);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    const stopped = vi.fn();
    const stop = whenArrived(body([arrival().animation]), stopped, 450);
    stop();
    vi.advanceTimersByTime(1000);
    expect(stopped).not.toHaveBeenCalled();
  });
});

/*
 * Second: the copy of what folds away was held by a show control anywhere in the column, the glides only by one among
 * what moves. A show control higher in the column never moves as a section under it folds (the column scrolling back
 * aside), so the copy is held as the glides are: by a show control among what moves, by the LIVE block sharing the
 * column's scrolling part (a short window), or by the column scrolling back.
 */
describe('what holds the copy of what folds away', () => {
  const NONE = {
    movingShowControl: false,
    showControlAbove: false,
    liveBlockInScroller: false,
    scrollsBack: false,
  };

  it('a show control among what moves, the LIVE block in the same scrolling part, or the column scrolling back', () => {
    expect(copyHeld(NONE)).toBe(false);
    expect(copyHeld({ ...NONE, movingShowControl: true })).toBe(true);
    expect(copyHeld({ ...NONE, liveBlockInScroller: true })).toBe(true);
    expect(copyHeld({ ...NONE, scrollsBack: true })).toBe(true);
  });

  it('never a show control higher in the column alone, which stays where it is', () => {
    expect(copyHeld({ ...NONE, showControlAbove: true })).toBe(false);
    expect(copyHeld({ ...NONE, showControlAbove: true, movingShowControl: true })).toBe(true);
  });
});

/** A CSS finished promise can settle after the next preference update has already reached the renderer. */
describe('a pending fold arrival is consumed before a preference can replay it', () => {
  let changes: MutationCallback | undefined;
  let attributes: Map<string, string>;
  let removeAttribute: ReturnType<typeof vi.fn>;
  let disconnect: ReturnType<typeof vi.fn>;
  const pending = { animationName: 'lively-open', finished: new Promise(() => undefined) };

  const begin = () => {
    const root = { getAttribute: (name: string) => attributes.get(name) ?? null };
    const body = {
      getAnimations: () => [pending],
      removeAttribute,
      ownerDocument: { documentElement: root },
    };
    const done = vi.fn();
    const stop = whenArrived(body as unknown as HTMLElement, done, 450);
    return { done, stop };
  };
  const change = (name: string, value: string) => {
    const oldValue = attributes.get(name) ?? null;
    attributes.set(name, value);
    changes?.(
      [{ type: 'attributes', attributeName: name, oldValue } as MutationRecord],
      {} as MutationObserver,
    );
  };

  beforeEach(() => {
    vi.useFakeTimers();
    changes = undefined;
    attributes = new Map([
      ['data-interface-motion', 'lively'],
      ['data-chip', 'yes'],
    ]);
    removeAttribute = vi.fn();
    disconnect = vi.fn();
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(callback: MutationCallback) {
          changes = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  for (const [name, value] of [
    ['data-interface-motion', 'calm'],
    ['data-interface-motion', 'off'],
    ['data-chip', 'no'],
  ]) {
    it(`consumes on ${name}=${value} while the CSS finished promise is still pending`, () => {
      const { done } = begin();
      change(name ?? '', value ?? '');
      expect(done).toHaveBeenCalledOnce();
      for (const marker of ['data-fold', 'data-lively', 'data-structure'])
        expect(removeAttribute).toHaveBeenCalledWith(marker);
      expect(disconnect).toHaveBeenCalledOnce();
    });
  }

  it('consumes an away-and-back preference change even when the observer receives both changes together', () => {
    const { done } = begin();
    changes?.(
      [
        { type: 'attributes', attributeName: 'data-interface-motion', oldValue: 'lively' } as MutationRecord,
        { type: 'attributes', attributeName: 'data-interface-motion', oldValue: 'calm' } as MutationRecord,
      ],
      {} as MutationObserver,
    );
    expect(done).toHaveBeenCalledOnce();
  });

  it('leaves the initial arrival alone when the same preference is applied again', () => {
    const { done, stop } = begin();
    change('data-interface-motion', 'lively');
    expect(done).not.toHaveBeenCalled();
    stop();
  });

  it('disconnects without consuming when the section unmounts first', () => {
    const { done, stop } = begin();
    stop();
    expect(disconnect).toHaveBeenCalledOnce();
    change('data-interface-motion', 'calm');
    vi.advanceTimersByTime(1000);
    expect(done).not.toHaveBeenCalled();
  });
});

/*
 * Optional ownership regression tests. The initial scaffold was committed and observed assertion-RED before the
 * optional API was implemented. The controlled DOM/RAF/Animation surfaces below are unit platform boundaries, not
 * native paint/GPU proof. Existing native motion and private-exit acceptance stays required.
 */
const pressOwnedFold = pressFold;
const leaveOwned = leave;

class LeaseSurface {
  readonly namespaceURI = 'http://www.w3.org/1999/xhtml';
  readonly dataset: Record<string, string> = {};
  readonly style = { cssText: '', setProperty: vi.fn() };
  readonly children: LeaseSurface[] = [];
  readonly values = new Map<string, string>();
  readonly events = new Map<string, Set<(event: { target: LeaseSurface }) => void>>();
  readonly animations: ReturnType<LeaseSurface['makeAnimation']>[] = [];
  parentElement: LeaseSurface | null = null;
  shadowHost: LeaseSurface | null = null;
  connectedRoot = false;
  inert = false;
  top = 100;
  scrollTop = 0;
  scrollLeft = 0;
  clientHeight = 300;
  scrollHeight = 1000;
  overflowY = 'visible';
  beforeRead: (() => void) | null = null;
  beforeAppend: ((child: LeaseSurface) => void) | null = null;
  closed: {
    children: LeaseSurface[];
    adoptedStyleSheets: unknown[];
    append: (child: LeaseSurface) => void;
  } | null = null;

  constructor(readonly localName = 'div') {}

  get tagName(): string {
    return this.localName.toUpperCase();
  }
  get isConnected(): boolean {
    return (
      this.connectedRoot || this.parentElement?.isConnected === true || this.shadowHost?.isConnected === true
    );
  }
  get attributes(): { name: string; value: string }[] {
    return [...this.values].map(([name, value]) => ({ name, value }));
  }
  get nextElementSibling(): LeaseSurface | null {
    const siblings = this.parentElement?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  readonly getBoundingClientRect = vi.fn(() => {
    this.beforeRead?.();
    const full = this.localName === 'body' || this.localName === 'html' || this.dataset['leavingHost'];
    return full
      ? { left: 0, top: 0, right: 1024, bottom: 645, width: 1024, height: 645 }
      : { left: 100, top: this.top, right: 400, bottom: this.top + 40, width: 300, height: 40 };
  });
  setAttribute(name: string, value: string): void {
    this.values.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.values.get(name) ?? null;
  }
  hasAttribute(name: string): boolean {
    return this.values.has(name);
  }
  removeAttribute(name: string): void {
    this.values.delete(name);
  }
  matches(selector: string): boolean {
    return selector.split(',').some((raw) => {
      const part = raw.trim();
      if (part === '*' || part === this.localName) return true;
      const attribute = /^\[([^=\]]+)(?:="([^"]*)")?\]$/u.exec(part);
      return (
        attribute !== null &&
        this.hasAttribute(attribute[1] ?? '') &&
        (attribute[2] === undefined || this.getAttribute(attribute[1] ?? '') === attribute[2])
      );
    });
  }
  closest(selector: string): LeaseSurface | null {
    return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null);
  }
  querySelectorAll(selector: string): LeaseSurface[] {
    return this.children.flatMap((child) => [
      ...(child.matches(selector) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  querySelector(selector: string): LeaseSurface | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  contains(node: LeaseSurface): boolean {
    return this === node || this.children.some((child) => child.contains(node));
  }
  append(child: LeaseSurface): void {
    this.beforeAppend?.(child);
    child.parentElement = this;
    this.children.push(child);
  }
  remove(): void {
    const parent = this.parentElement;
    if (parent) parent.children.splice(parent.children.indexOf(this), 1);
    this.parentElement = null;
  }
  attachShadow(): NonNullable<LeaseSurface['closed']> {
    const children: LeaseSurface[] = [];
    this.closed = {
      children,
      adoptedStyleSheets: [],
      append: (child) => {
        child.shadowHost = this;
        children.push(child);
      },
    };
    return this.closed;
  }
  cloneNode(deep: boolean): LeaseSurface {
    const copy = new LeaseSurface(this.localName);
    copy.top = this.top;
    for (const { name, value } of this.attributes) copy.setAttribute(name, value);
    if (deep) for (const child of this.children) copy.append(child.cloneNode(true));
    return copy;
  }
  addEventListener(type: string, listener: (event: { target: LeaseSurface }) => void): void {
    const listeners = this.events.get(type) ?? new Set();
    listeners.add(listener);
    this.events.set(type, listeners);
  }
  removeEventListener(type: string, listener: (event: { target: LeaseSurface }) => void): void {
    this.events.get(type)?.delete(listener);
  }
  fire(type: string): void {
    for (const listener of [...(this.events.get(type) ?? [])]) listener({ target: this });
  }
  listenerCount(): number {
    return [...this.events.values()].reduce((count, listeners) => count + listeners.size, 0);
  }
  makeAnimation() {
    let finish: () => void = () => undefined;
    let reject: (error: unknown) => void = () => undefined;
    const finished = new Promise<void>((resolve, fail) => {
      finish = resolve;
      reject = fail;
    });
    return { finished, finish, cancel: vi.fn(() => reject(new DOMException('cancelled', 'AbortError'))) };
  }
  animate(_frames: Keyframe[], _options: KeyframeAnimationOptions) {
    const animation = this.makeAnimation();
    this.animations.push(animation);
    return animation;
  }
  getAnimations() {
    return this.animations;
  }
}

function leaseScene() {
  vi.useFakeTimers();
  const body = new LeaseSurface('body');
  body.connectedRoot = true;
  const html = new LeaseSurface('html');
  html.dataset['opened'] = '';
  html.dataset['chip'] = 'yes';
  html.dataset['interfaceMotion'] = 'lively';
  const clipper = new LeaseSurface();
  clipper.overflowY = 'auto';
  const section = new LeaseSurface('section');
  const button = new LeaseSurface('button');
  const contents = new LeaseSurface();
  contents.setAttribute('id', 'owned-body');
  body.append(clipper);
  clipper.append(section);
  section.append(button);
  section.append(contents);
  const frames = new Map<number, FrameRequestCallback>();
  let next = 0;
  const request = vi.fn((callback: FrameRequestCallback) => {
    const id = ++next;
    frames.set(id, callback);
    return id;
  });
  const cancel = vi.fn((id: number) => {
    frames.delete(id);
  });
  class Sheet {
    cssRules: unknown[] = [];
    replaceSync(_text: string): void {
      return;
    }
    insertRule(_text: string, index: number): number {
      return index;
    }
  }
  const elementReads = vi.fn(() => html);
  const doc = {
    body,
    get documentElement() {
      return elementReads();
    },
    styleSheets: [],
    createElement: (name: string) => new LeaseSurface(name),
    getElementById: (id: string) => body.querySelector(`[id="${id}"]`),
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('HTMLElement', LeaseSurface);
  vi.stubGlobal('CSSStyleSheet', Sheet);
  vi.stubGlobal(
    'CSSStyleRule',
    class {
      selectorText = '';
    },
  );
  vi.stubGlobal('innerWidth', 1024);
  vi.stubGlobal('innerHeight', 645);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  vi.stubGlobal('getComputedStyle', (node: LeaseSurface) => ({
    overflowY: node.overflowY,
    backgroundColor: 'rgb(0, 0, 0)',
    zIndex: '40',
    color: 'rgb(255, 255, 255)',
    fontFamily: 'sans-serif',
    fontSize: '14px',
    lineHeight: '20px',
    getPropertyValue: (name: string) =>
      name === '--lively-time' ? '1' : name.startsWith('--ease-') ? 'ease-out' : '180ms',
  }));
  const firstFrame = () => {
    const entry = frames.entries().next();
    if (entry.done) throw new Error('Expected an actual production motion frame');
    return entry.value;
  };
  const runFrame = () => {
    const [id, callback] = firstFrame();
    frames.delete(id);
    callback(0);
    return id;
  };
  const asElement = (node: LeaseSurface) => node as unknown as HTMLElement;
  const start = (node: LeaseSurface, lease?: FoldMotionLease, done = () => undefined) => {
    const guards = { allowed: () => true, scope: asElement(node), done, lease };
    return animateMotion(
      asElement(node),
      [{ transform: 'translateY(20px)' }, { transform: 'none' }],
      { duration: 180 },
      guards,
    );
  };
  return {
    body,
    html,
    section,
    button,
    contents,
    frames,
    request,
    cancel,
    elementReads,
    firstFrame,
    runFrame,
    asElement,
    start,
  };
}

function leaseExitCopy(host: LeaseSurface | undefined): LeaseSurface | undefined {
  const outer = host?.closed?.children[0];
  return (
    outer && [outer, ...outer.querySelectorAll('*')].find((node) => node.dataset['leaving'] !== undefined)
  );
}

describe('optional fold ownership cancels exact resources', () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts ownership and cancels the previous generation before reading current fold state', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const seen: number[] = [];
    owner.begin().own(() => seen.push(page.elementReads.mock.calls.length));
    pressOwnedFold(page.asElement(page.button), true, 'owned-body', owner);
    expect(seen).toEqual([0]);
  });

  it('retains the legacy three-argument Lively opening behavior', () => {
    const page = leaseScene();
    expect(pressFold(page.asElement(page.button), true, 'owned-body')).toBe('lively');
    expect(page.frames.size).toBe(1);
    page.section.top += 20;
    page.runFrame();
    expect(page.section.animations).toHaveLength(1);
    expect(page.frames.size).toBe(1);
  });

  it('passes an owned header-close lease to the exact Calm exit copy', () => {
    const page = leaseScene();
    page.html.dataset['interfaceMotion'] = 'calm';
    const owner = new FoldMotionOwner();
    expect(pressOwnedFold(page.asElement(page.button), false, 'owned-body', owner)).toBe('calm');
    const host = page.body.children.find((node) => node.dataset['leavingHost'] === 'fold');
    expect(host?.isConnected).toBe(true);
    owner.invalidate();
    expect(host?.isConnected).toBe(false);
    expect(page.frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects a disposed owner before reading the document or fold geometry', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    owner.dispose();
    expect(pressOwnedFold(page.asElement(page.button), true, 'owned-body', owner)).toBeNull();
    expect(page.elementReads).not.toHaveBeenCalled();
    expect(page.section.getBoundingClientRect).not.toHaveBeenCalled();
  });

  it('cancels the queued glide frame and rejects a captured stale callback before DOM reads', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    expect(pressOwnedFold(page.asElement(page.button), true, 'owned-body', owner)).toBe('lively');
    const [id, callback] = page.firstFrame();
    owner.invalidate();
    expect(page.cancel).toHaveBeenCalledWith(id);
    expect(page.frames.size).toBe(0);
    const reads = page.elementReads.mock.calls.length;
    const bounds = page.section.getBoundingClientRect.mock.calls.length;
    callback(0); // A captured obsolete callback must remain inert even after its exact frame was cancelled.
    expect(page.elementReads).toHaveBeenCalledTimes(reads);
    expect(page.section.getBoundingClientRect).toHaveBeenCalledTimes(bounds);
    expect(page.section.animations).toEqual([]);
  });

  it('supersedes only this owner frame, leaving a separate owner frame scheduled', () => {
    const page = leaseScene();
    const first = new FoldMotionOwner();
    const other = new FoldMotionOwner();
    pressOwnedFold(page.asElement(page.button), true, 'owned-body', first);
    const [obsolete] = page.firstFrame();
    pressOwnedFold(page.asElement(page.button), true, 'owned-body', other);
    const otherId = [...page.frames.keys()].at(-1);
    pressOwnedFold(page.asElement(page.button), true, 'owned-body', first);
    expect(page.cancel.mock.calls.map(([id]) => id)).toEqual([obsolete]);
    expect(page.frames.has(otherId ?? -1)).toBe(true);
    expect(page.frames.size).toBe(2);
  });

  it('unregisters the completed glide frame and owns its exact animation and guard frame', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    pressOwnedFold(page.asElement(page.button), true, 'owned-body', owner);
    page.section.top += 20;
    const completed = page.runFrame();
    expect(page.section.animations).toHaveLength(1);
    const [guard] = page.firstFrame();
    owner.invalidate();
    expect(page.section.animations[0]?.cancel).toHaveBeenCalledTimes(1);
    expect(page.cancel).toHaveBeenCalledWith(guard);
    expect(page.cancel.mock.calls.map(([id]) => id)).not.toContain(completed);
    expect(page.frames.size).toBe(0);
    expect(page.section.listenerCount()).toBe(0);
  });

  it('rechecks ownership after layout reads before creating a glide animation', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    pressOwnedFold(page.asElement(page.button), true, 'owned-body', owner);
    page.section.top += 20;
    page.section.beforeRead = () => owner.invalidate();
    page.runFrame();
    expect(page.section.animations).toEqual([]);
    expect(page.frames.size).toBe(0);
  });

  it('cancels only the owned WAAPI animation, its guard and listeners', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const done = vi.fn();
    const peer = new LeaseSurface();
    page.body.append(peer);
    page.start(peer);
    expect(page.start(page.section, owner.begin(), done)).not.toBeNull();
    owner.invalidate();
    expect(page.section.animations[0]?.cancel).toHaveBeenCalledTimes(1);
    expect(peer.animations[0]?.cancel).not.toHaveBeenCalled();
    expect(page.section.listenerCount()).toBe(0);
    expect(peer.listenerCount()).toBeGreaterThan(0);
    expect(page.frames.size).toBe(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('does not stop an unrelated animation when a stale lease tries to reuse its target', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const stale = owner.begin();
    owner.invalidate();
    page.start(page.section);
    const existing = page.section.animations[0];
    expect(page.start(page.section, stale)).toBeNull();
    expect(existing?.cancel).not.toHaveBeenCalled();
    expect(page.section.animations).toHaveLength(1);
  });

  it('keeps a newer target animation registered when creation synchronously supersedes the caller', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    const animate = page.section.animate.bind(page.section);
    vi.spyOn(page.section, 'animate').mockImplementationOnce((frames, options) => {
      const obsolete = animate(frames, options);
      owner.invalidate();
      page.start(page.section);
      return obsolete;
    });
    expect(page.start(page.section, lease)).toBeNull();
    const [obsolete, newer] = page.section.animations;
    expect(obsolete?.cancel).toHaveBeenCalledOnce();
    expect(newer?.cancel).not.toHaveBeenCalled();
    page.start(page.section);
    expect(newer?.cancel).toHaveBeenCalledOnce();
  });

  it('stops a guard before target reads when its admission callback invalidates ownership', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const closest = vi.spyOn(page.section, 'closest');
    let checking = false;
    const allowed = () => {
      if (checking) owner.invalidate();
      return true;
    };
    animateMotion(
      page.asElement(page.section),
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 180 },
      {
        allowed,
        lease: owner.begin(),
        scope: page.asElement(page.section),
      },
    );
    const reads = closest.mock.calls.length;
    checking = true;
    page.runFrame();
    expect(closest).toHaveBeenCalledTimes(reads);
    expect(page.section.animations[0]?.cancel).toHaveBeenCalledOnce();
    expect(page.frames.size).toBe(0);
    expect(page.section.listenerCount()).toBe(0);
  });

  it('unregisters natural animation completion before later owner invalidation', async () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const done = vi.fn();
    page.start(page.section, owner.begin(), done);
    const animation = page.section.animations[0];
    animation?.finish();
    await Promise.resolve();
    owner.invalidate();
    expect(animation?.cancel).not.toHaveBeenCalled();
    expect(page.frames.size).toBe(0);
    expect(page.section.listenerCount()).toBe(0);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('owns only the exact fold host, guard frame, exit cap and animation-end listener', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const place = { clip: 'inset(0px)', background: 'rgb(0, 0, 0)' };
    leaveOwned(page.asElement(page.contents), 'fold', place, owner.begin());
    const host = page.body.children.find((node) => node.dataset['leavingHost'] === 'fold');
    const peer = new LeaseSurface();
    page.body.append(peer);
    leave(page.asElement(peer), 'pop');
    const unrelated = page.body.children.find((node) => node.dataset['leavingHost'] === 'pop');
    expect(host?.isConnected).toBe(true);
    const copy = leaseExitCopy(host);
    expect(copy?.listenerCount()).toBeGreaterThan(0);
    const [, capturedGuard] = page.firstFrame();
    owner.invalidate();
    const reads = page.elementReads.mock.calls.length;
    capturedGuard(0);
    expect(page.elementReads).toHaveBeenCalledTimes(reads);
    expect(host?.isConnected).toBe(false);
    expect(unrelated?.isConnected).toBe(true);
    expect(copy?.listenerCount()).toBe(0);
    expect(page.frames.size).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('cancels only animations captured on its new exit copy, leaving unrelated node animations running', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const clone = page.contents.cloneNode.bind(page.contents);
    vi.spyOn(page.contents, 'cloneNode').mockImplementationOnce((deep) => {
      const copy = clone(deep);
      copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 });
      return copy;
    });
    const peer = new LeaseSurface();
    page.body.append(peer);
    page.start(peer);
    leaveOwned(
      page.asElement(page.contents),
      'fold',
      { clip: 'inset(0px)', background: 'rgb(0, 0, 0)' },
      owner.begin(),
    );
    const host = page.body.children.find((node) => node.dataset['leavingHost'] === 'fold');
    const copy = leaseExitCopy(host);
    expect(copy?.animations).toHaveLength(1);
    owner.invalidate();
    expect(copy?.animations[0]?.cancel).toHaveBeenCalledOnce();
    expect(peer.animations[0]?.cancel).not.toHaveBeenCalled();
    expect(host?.isConnected).toBe(false);
    expect(page.frames.size).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cleans a naturally finished owned exit without keeping its cap or cancellation registration', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    leaveOwned(page.asElement(page.contents), 'pop', undefined, owner.begin());
    const host = page.body.children.find((node) => node.dataset['leavingHost'] === 'pop');
    const copy = leaseExitCopy(host);
    expect(copy).toBeDefined();
    // Only the exact copy's own animation end completes the production exit.
    copy?.fire('animationend');
    expect(host?.isConnected).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(copy?.listenerCount()).toBe(0);
    const cancellations = page.cancel.mock.calls.length;
    owner.invalidate();
    expect(page.cancel).toHaveBeenCalledTimes(cancellations);
  });

  it('does not read or mutate a clone after its construction invalidates the exit lease', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const copy = new LeaseSurface();
    copy.setAttribute('id', 'clone-boundary-sentinel');
    copy.setAttribute('data-motion', 'pop');
    const copyQueries = vi.spyOn(copy, 'querySelectorAll');
    const copyWrites = vi.spyOn(copy, 'removeAttribute');
    const sourceQueries = vi.spyOn(page.contents, 'querySelectorAll');
    const styleKeys = Object.keys(copy.style);
    let readsAtClone = 0;
    // A custom element's constructor may retire the root synchronously during the real clone call.
    vi.spyOn(page.contents, 'cloneNode').mockImplementationOnce(() => {
      readsAtClone = sourceQueries.mock.calls.length;
      owner.invalidate();
      return copy;
    });
    leaveOwned(page.asElement(page.contents), 'pop', undefined, owner.begin());
    expect(copyWrites).not.toHaveBeenCalled();
    expect(copyQueries).not.toHaveBeenCalled();
    expect(sourceQueries).toHaveBeenCalledTimes(readsAtClone);
    expect(copy.getAttribute('id')).toBe('clone-boundary-sentinel');
    expect(copy.getAttribute('data-motion')).toBe('pop');
    expect(copy.dataset['leaving']).toBeUndefined();
    expect(Object.keys(copy.style)).toEqual(styleKeys);
    expect(page.body.children.filter((node) => node.dataset['leavingHost'])).toEqual([]);
    expect(page.frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects a stale exit lease before reading layout or creating a host', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const stale = owner.begin();
    owner.invalidate();
    leaveOwned(page.asElement(page.contents), 'pop', undefined, stale);
    expect(page.contents.getBoundingClientRect).not.toHaveBeenCalled();
    expect(page.body.children.filter((node) => node.dataset['leavingHost'])).toEqual([]);
    expect(page.frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('removes an exact host invalidated while it is being connected, without starting guards or caps', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    page.body.beforeAppend = (node) => {
      if (node.dataset['leavingHost']) owner.invalidate();
    };
    leaveOwned(page.asElement(page.contents), 'pop', undefined, lease);
    expect(page.body.children.filter((node) => node.dataset['leavingHost'])).toEqual([]);
    expect(page.frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('a sheet leaving as a fold keeps the pace its place names', () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("marks the copy with a sheet's pace when its place names one, and a section's fold copy with none", () => {
    const page = leaseScene();
    leave(page.asElement(page.contents), 'fold', {
      clip: 'inset(0px)',
      background: 'rgb(0, 0, 0)',
      pace: 'sheet',
    });
    const sheetCopy = leaseExitCopy(
      page.body.children.find((node) => node.dataset['leavingHost'] === 'fold'),
    );
    expect(sheetCopy?.dataset['leaving']).toBe('fold');
    expect(sheetCopy?.dataset['leavingPace']).toBe('sheet');
    const section = new LeaseSurface();
    page.body.append(section);
    leave(page.asElement(section), 'fold', { clip: 'inset(0px)', background: 'rgb(0, 0, 0)' });
    const hosts = page.body.children.filter((node) => node.dataset['leavingHost'] === 'fold');
    expect(hosts).toHaveLength(2);
    const sectionCopy = leaseExitCopy(hosts[1]);
    expect(sectionCopy?.dataset['leaving']).toBe('fold');
    expect(sectionCopy?.dataset['leavingPace']).toBeUndefined();
  });

  // U11 (rail's sheetpace review, not introduced there): a sheet that leaves during its arrival still says
  // data-structure, and structure-motion.css's rules that stop an arrival (a show control in it, reduced motion, a
  // pointer over it: animation none, important) then reached its copy and stopped its exit too.
  it('takes no structure marker to the copy, on it or inside it, and leaves the sheet’s own as it was (U11)', () => {
    const page = leaseScene();
    page.contents.setAttribute('data-structure', 'sheet-calm');
    const inner = new LeaseSurface();
    inner.setAttribute('data-structure', 'sheet-lively');
    page.contents.append(inner);
    leave(page.asElement(page.contents), 'fold', {
      clip: 'inset(0px)',
      background: 'rgb(0, 0, 0)',
      pace: 'sheet',
    });
    const copy = leaseExitCopy(page.body.children.find((node) => node.dataset['leavingHost'] === 'fold'));
    expect(copy?.dataset['leaving']).toBe('fold');
    expect(copy?.querySelectorAll('*')).toHaveLength(1);
    expect(
      [copy, ...(copy?.querySelectorAll('*') ?? [])].map(
        (node) => node?.getAttribute('data-structure') ?? null,
      ),
      'the structure marker on the copy, and inside it',
    ).toEqual([null, null]);
    expect(page.contents.getAttribute('data-structure')).toBe('sheet-calm');
    expect(inner.getAttribute('data-structure')).toBe('sheet-lively');
  });

  it('takes no marker off a copy after its motion marker’s going ended the exit’s lease (U11)', () => {
    const page = leaseScene();
    const owner = new FoldMotionOwner();
    const copy = new LeaseSurface();
    copy.setAttribute('data-motion', 'pop');
    copy.setAttribute('data-structure', 'sheet-calm');
    const take = copy.removeAttribute.bind(copy);
    // A custom element's attribute callback may retire the exit synchronously as its motion marker goes.
    vi.spyOn(copy, 'removeAttribute').mockImplementation((name: string) => {
      take(name);
      if (name === 'data-motion') owner.invalidate();
    });
    vi.spyOn(page.contents, 'cloneNode').mockImplementationOnce(() => copy);
    leaveOwned(page.asElement(page.contents), 'pop', undefined, owner.begin());
    expect(copy.getAttribute('data-motion')).toBeNull();
    expect(copy.getAttribute('data-structure'), 'left as it was once the lease ended').toBe('sheet-calm');
    expect(page.body.children.filter((node) => node.dataset['leavingHost'])).toEqual([]);
  });
});

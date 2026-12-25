import { afterEach, describe, expect, it, vi } from 'vitest';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import { pressFold } from '../panels/fold';
import { FoldMotionOwner } from '../panels/fold-motion-owner';
import type { FoldMotionLease } from '../panels/fold-motion-owner';

const showClock = vi.hoisted(() => ({ sinceShow: 5000 }));
vi.mock('../../engine/show-changed', () => ({ sinceShowChanged: () => showClock.sinceShow }));

/*
 * A private section folding under a FoldMotionOwner lease: a Chat body folding in the rail. pressFold (fold.ts) begins
 * the owner's lease and hands it to leave(body, kind, { clip, background }, lease), so this is the leased private exit
 * end to end. motion-private-exit.test.ts drives the unleased leave() alone and stays as it is. The DOM stand-ins are
 * fold.test.ts's lease surfaces, with the exit host's measured box injected as motion-private-exit.test.ts does.
 */
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const WINDOW: Box = { left: 0, top: 0, right: 1024, bottom: 645, width: 1024, height: 645 };

class LeaseSurface {
  readonly namespaceURI = 'http://www.w3.org/1999/xhtml';
  readonly dataset: Record<string, string> = {};
  readonly style = { cssText: '', clipPath: '', setProperty: vi.fn() };
  readonly children: LeaseSurface[] = [];
  readonly values = new Map<string, string>();
  readonly events = new Map<string, Set<(event: { target: LeaseSurface }) => void>>();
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
  hostBox: Box = WINDOW;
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
  getBoundingClientRect(): Box {
    if (this.localName === 'body' || this.localName === 'html') return { ...WINDOW };
    if (this.dataset['leavingHost']) return { ...this.hostBox };
    return { left: 100, top: this.top, right: 400, bottom: this.top + 40, width: 300, height: 40 };
  }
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
  listenerCount(): number {
    return [...this.events.values()].reduce((count, listeners) => count + listeners.size, 0);
  }
  getAnimations(): Animation[] {
    return [];
  }
}

/** The real owner, counting what its leases hold now (`held`) and how many it ended itself (`ended`). */
class CountedOwner extends FoldMotionOwner {
  held = 0;
  ended = 0;

  override begin(): FoldMotionLease {
    const lease = super.begin();
    return {
      current: () => lease.current(),
      own: (cancel) => {
        let live = true;
        const release = () => {
          if (!live) return;
          live = false;
          this.held -= 1;
        };
        this.held += 1;
        const unregister = lease.own(() => {
          release();
          this.ended += 1;
          cancel();
        });
        return () => {
          release();
          unregister();
        };
      },
    };
  }
}

function privateFoldScene(where: 'body' | 'section', hostBox: Box) {
  vi.useFakeTimers();
  showClock.sinceShow = 5000;
  const body = new LeaseSurface('body');
  body.connectedRoot = true;
  const html = new LeaseSurface('html');
  html.dataset['opened'] = '';
  html.dataset['chip'] = 'yes';
  html.dataset['interfaceMotion'] = 'calm';
  const clipper = new LeaseSurface();
  clipper.overflowY = 'auto';
  const section = new LeaseSurface('section');
  const button = new LeaseSurface('button');
  const contents = new LeaseSurface();
  contents.setAttribute('id', 'private-body');
  (where === 'body' ? contents : section).setAttribute(REPORT_PRIVATE_ATTR, '');
  body.append(clipper);
  clipper.append(section);
  section.append(button);
  section.append(contents);
  const connected: { host: LeaseSurface; marked: boolean }[] = [];
  body.beforeAppend = (child) => {
    if (child.dataset['leavingHost'] !== undefined)
      connected.push({ host: child, marked: child.hasAttribute(REPORT_PRIVATE_ATTR) });
  };
  const frames = new Map<number, FrameRequestCallback>();
  let next = 0;
  const request = vi.fn((callback: FrameRequestCallback) => {
    const id = ++next;
    frames.set(id, callback);
    return id;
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
  vi.stubGlobal('document', {
    body,
    documentElement: html,
    styleSheets: [],
    createElement: (name: string) => {
      const made = new LeaseSurface(name);
      made.hostBox = hostBox;
      return made;
    },
    getElementById: (id: string) => body.querySelector(`[id="${id}"]`),
  });
  vi.stubGlobal('HTMLElement', LeaseSurface);
  vi.stubGlobal('CSSStyleSheet', Sheet);
  vi.stubGlobal(
    'CSSStyleRule',
    class {
      selectorText = '';
    },
  );
  vi.stubGlobal('innerWidth', WINDOW.width);
  vi.stubGlobal('innerHeight', WINDOW.height);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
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
  return {
    body,
    button: button as unknown as HTMLElement,
    connected,
    frames,
    request,
    hosts: () => body.children.filter((node) => node.dataset['leavingHost'] !== undefined),
    // The copy itself, inside the frames of its ancestors (fold.test.ts's leaseExitCopy).
    copyOf: (host: LeaseSurface) => {
      const outer = host.closed?.children[0];
      return (
        outer && [outer, ...outer.querySelectorAll('*')].find((node) => node.dataset['leaving'] !== undefined)
      );
    },
  };
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a private fold exit under a FoldMotionOwner lease, through pressFold (Chat folding in the rail)', () => {
  for (const where of ['body', 'section'] as const)
    it.each([
      { ...WINDOW, width: 1023, right: 1023 },
      { ...WINDOW, height: 644, bottom: 644 },
      { ...WINDOW, left: 1, right: 1025 },
      { ...WINDOW, top: 1, bottom: 646 },
    ])(
      `marks the copy of a private ${where} before connection, then ends it at once, owning nothing, when its host cannot cover the window: %j`,
      (box) => {
        const page = privateFoldScene(where, box);
        const owner = new CountedOwner();
        expect(pressFold(page.button, false, 'private-body', owner)).toBe('calm');
        // Marked before it was appended: the report collector never sees it unmarked.
        expect(page.connected.map(({ marked }) => marked)).toEqual([true]);
        const host = page.connected[0]?.host;
        if (!host) throw new Error('pressFold did not connect a leased exit host.');
        // Gone at once, before any guard frame, cap or animationend listener of the exit exists.
        expect(page.hosts()).toEqual([]);
        expect(host.isConnected).toBe(false);
        expect(page.request).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
        expect(page.copyOf(host)?.listenerCount()).toBe(0);
        // The lease owns nothing of it: the exit let its owner go, and a later press or close ends nothing.
        expect(owner.held).toBe(0);
        owner.invalidate();
        expect(owner.ended).toBe(0);
        expect(() => owner.dispose()).not.toThrow();
        expect(owner.ended).toBe(0);
      },
    );

  it.each(['body', 'section'] as const)(
    'keeps the marked copy of a private %s over the whole window, and ends it when the lease is superseded',
    (where) => {
      const page = privateFoldScene(where, WINDOW);
      const owner = new CountedOwner();
      expect(pressFold(page.button, false, 'private-body', owner)).toBe('calm');
      expect(page.connected.map(({ marked }) => marked)).toEqual([true]);
      const [host] = page.hosts();
      if (!host) throw new Error('The covering private exit copy was not kept.');
      expect(host.dataset['leavingHost']).toBe('fold');
      expect(host.hasAttribute(REPORT_PRIVATE_ATTR)).toBe(true);
      const copy = page.copyOf(host);
      expect(copy?.listenerCount()).toBe(1);
      expect(page.frames.size).toBe(1);
      expect(vi.getTimerCount()).toBe(1);
      expect(owner.held).toBe(1);
      // A later press or navigation (owner.begin() / invalidate()) ends it: host, guard, listener and cap all go.
      owner.invalidate();
      expect(owner.ended).toBe(1);
      expect(owner.held).toBe(0);
      expect(page.hosts()).toEqual([]);
      expect(page.frames.size).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
      expect(copy?.listenerCount()).toBe(0);
    },
  );
});

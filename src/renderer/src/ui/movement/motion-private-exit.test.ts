import { afterEach, describe, expect, it, vi } from 'vitest';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import { leave, QUIET_MS, readyToLeave } from './motion';

const showClock = vi.hoisted(() => ({ sinceShow: 5000 }));
vi.mock('../../engine/show-changed', () => ({ sinceShowChanged: () => showClock.sinceShow }));

/*
 * These small DOM surfaces exercise the actual leave() path and inject only host geometry. The separate Wi-Fi
 * end-to-end regression proves real closed-shadow layout, painted credentials and the product's report pictures.
 */
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

const VIEWPORT: Box = { left: 0, top: 0, width: 1024, height: 645, right: 1024, bottom: 645 };
const CARD: Box = { left: 100, top: 80, width: 400, height: 300, right: 500, bottom: 380 };

class InlineStyle {
  cssText = '';
  private values = new Map<string, string>();

  setProperty(name: string, value: string): void {
    this.values.set(name, value);
  }
}

class ClosedRoot {
  adoptedStyleSheets: unknown[] = [];
  children: Surface[] = [];

  append(child: Surface): void {
    this.children.push(child);
  }
}

class Surface {
  readonly namespaceURI = 'http://www.w3.org/1999/xhtml';
  readonly localName = 'div';
  readonly dataset: Record<string, string> = {};
  readonly style = new InlineStyle();
  readonly children: Surface[] = [];
  readonly shadowRoot = null;
  private readonly listeners = new Map<string, ((event: { target: Surface }) => void)[]>();
  readonly addEventListener = vi.fn((type: string, listener: (event: { target: Surface }) => void) => {
    const callbacks = this.listeners.get(type) ?? [];
    callbacks.push(listener);
    this.listeners.set(type, callbacks);
  });

  fireAnimationEnd(target: Surface = this): void {
    for (const listener of this.listeners.get('animationend') ?? []) listener({ target });
  }
  private readonly values = new Map<string, string>();
  parentElement: Surface | null = null;
  connectedRoot = false;
  inert = false;
  scrollTop = 0;
  scrollLeft = 0;
  closed: ClosedRoot | null = null;
  shadowMode: ShadowRootMode | null = null;
  beforeAppend: ((child: Surface) => void) | null = null;

  constructor(private box: Box = CARD) {}

  get attributes(): { name: string; value: string }[] {
    return [...this.values].map(([name, value]) => ({ name, value }));
  }

  get isConnected(): boolean {
    return this.connectedRoot || this.parentElement?.isConnected === true;
  }

  getBoundingClientRect(): Box {
    return { ...this.box };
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

  private matches(selector: string): boolean {
    const attribute = /^\[([^\]]+)\]$/u.exec(selector)?.[1];
    return selector === '*' || (attribute !== undefined && this.hasAttribute(attribute));
  }

  closest(selector: string): Surface | null {
    if (this.matches(selector)) return this;
    return this.parentElement?.closest(selector) ?? null;
  }

  querySelectorAll(selector: string): Surface[] {
    return this.children.flatMap((child) => [
      ...(child.matches(selector) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }

  querySelector(selector: string): Surface | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  append(child: Surface): void {
    this.beforeAppend?.(child);
    child.parentElement = this;
    this.children.push(child);
  }

  remove(): void {
    const parent = this.parentElement;
    if (parent) parent.children.splice(parent.children.indexOf(this), 1);
    this.parentElement = null;
  }

  attachShadow({ mode }: ShadowRootInit): ClosedRoot {
    this.shadowMode = mode;
    this.closed = new ClosedRoot();
    return this.closed;
  }

  cloneNode(deep: boolean): Surface {
    const copy = new Surface(this.box);
    for (const { name, value } of this.attributes) copy.setAttribute(name, value);
    if (deep) for (const child of this.children) copy.append(child.cloneNode(true));
    return copy;
  }
}

class Sheet {
  cssRules: unknown[] = [];
  cssText = '';
  replaceSync(text: string): void {
    this.cssText = text;
  }
  insertRule(rule: string, index: number): number {
    this.cssText += rule;
    return index;
  }
}

class StyleRule {
  selectorText = '';
}

function scene(hostBox: Box = VIEWPORT) {
  vi.useFakeTimers();
  showClock.sinceShow = 5000;
  const body = new Surface(VIEWPORT);
  body.connectedRoot = true;
  const html = new Surface(VIEWPORT);
  html.dataset['interfaceMotion'] = 'calm';
  const node = new Surface();
  body.append(node);
  const connectionPrivacy: boolean[] = [];
  body.beforeAppend = (child) => {
    if (child.dataset['leavingHost']) connectionPrivacy.push(child.hasAttribute(REPORT_PRIVATE_ATTR));
  };
  const reduced = { matches: false };
  vi.stubGlobal('HTMLElement', Surface);
  vi.stubGlobal('CSSStyleRule', StyleRule);
  vi.stubGlobal('CSSStyleSheet', Sheet);
  vi.stubGlobal('innerWidth', VIEWPORT.width);
  vi.stubGlobal('innerHeight', VIEWPORT.height);
  vi.stubGlobal('matchMedia', () => reduced);
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 0;
  const requestFrame = vi.fn((callback: FrameRequestCallback) => {
    nextFrame += 1;
    frames.set(nextFrame, callback);
    return nextFrame;
  });
  const cancelFrame = vi.fn((id: number) => {
    frames.delete(id);
  });
  vi.stubGlobal('requestAnimationFrame', requestFrame);
  vi.stubGlobal('cancelAnimationFrame', cancelFrame);
  vi.stubGlobal('getComputedStyle', () => ({
    zIndex: '40',
    color: 'rgb(255, 255, 255)',
    fontFamily: 'sans-serif',
    fontSize: '14px',
    lineHeight: '20px',
    getPropertyValue: (name: string) =>
      name === '--dur-exit' ? '150ms' : name === '--lively-time' ? '1' : '',
  }));
  vi.stubGlobal('document', {
    body,
    documentElement: html,
    styleSheets: [],
    createElement: () => new Surface(hostBox),
  });
  return {
    body,
    html,
    node,
    reduced,
    connectionPrivacy,
    frames,
    cancelFrame,
    runFrame: () => {
      const next = frames.entries().next();
      if (next.done) throw new Error('The exit guard did not schedule its next paint.');
      const [id, callback] = next.value;
      frames.delete(id);
      callback(0);
    },
    hosts: () => body.children.filter((child) => child.dataset['leavingHost']),
  };
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a private exit remains visible to the light-document report collector', () => {
  it.each(['root', 'ancestor', 'descendant'] as const)(
    'marks a copy private before connection when its %s is private',
    (where) => {
      const page = scene();
      if (where === 'root') page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
      if (where === 'ancestor') page.body.setAttribute(REPORT_PRIVATE_ATTR, '');
      if (where === 'descendant') {
        const card = new Surface();
        card.setAttribute(REPORT_PRIVATE_ATTR, '');
        page.node.append(card);
      }
      leave(page.node as unknown as HTMLElement, 'dialog');
      const host = page.hosts()[0];
      expect(host).toBeDefined();
      expect(page.connectionPrivacy).toEqual([true]);
      expect(host?.hasAttribute(REPORT_PRIVATE_ATTR)).toBe(true);
      expect(host?.isConnected).toBe(true);
      expect(host?.inert).toBe(true);
      expect(host?.getAttribute('aria-hidden')).toBe('true');
      expect(host?.shadowMode).toBe('closed');
      expect(host?.shadowRoot).toBeNull();
      expect(host?.closed?.children).toHaveLength(1);
      expect(host?.style.cssText).toContain('position:fixed;inset:0');
    },
  );

  it('retains a private copy whose measured host extends beyond every viewport edge', () => {
    const page = scene({ left: -2, top: -3, width: 1028, height: 651, right: 1026, bottom: 648 });
    page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
    leave(page.node as unknown as HTMLElement, 'dialog');
    expect(page.connectionPrivacy).toEqual([true]);
    expect(page.hosts()).toHaveLength(1);
    expect(page.hosts()[0]?.isConnected).toBe(true);
  });

  it.each([
    { ...VIEWPORT, width: 0, right: 0 },
    { ...VIEWPORT, height: 0, bottom: 0 },
    { ...VIEWPORT, width: 1023, right: 1023 },
    { ...VIEWPORT, height: 644, bottom: 644 },
    { ...VIEWPORT, left: 1, right: 1025 },
    { ...VIEWPORT, top: 1, bottom: 646 },
  ])('removes a private copy synchronously when the host cannot cover the viewport: %j', (box) => {
    const page = scene(box);
    page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
    leave(page.node as unknown as HTMLElement, 'dialog');
    expect(page.connectionPrivacy).toEqual([true]);
    expect(page.hosts()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps an ordinary public exit unmarked and removes it at the original fallback', () => {
    const page = scene();
    leave(page.node as unknown as HTMLElement, 'dialog');
    const host = page.hosts()[0];
    expect(host).toBeDefined();
    expect(page.connectionPrivacy).toEqual([false]);
    expect(host?.hasAttribute(REPORT_PRIVATE_ATTR)).toBe(false);
    expect(host?.isConnected).toBe(true);
    vi.advanceTimersByTime(349);
    expect(host?.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(page.hosts()).toEqual([]);
  });

  it.each(['off', 'reduced'] as const)('creates no private copy when motion is %s', (hold) => {
    const page = scene();
    page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
    if (hold === 'off') page.html.dataset['interfaceMotion'] = 'off';
    else page.reduced.matches = true;
    leave(page.node as unknown as HTMLElement, 'dialog');
    expect(page.connectionPrivacy).toEqual([]);
    expect(page.hosts()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('exit guard preservation when private containment joins structural motion', () => {
  for (const privateCopy of [false, true]) {
    it.each(['off', 'reduced'] as const)(
      `${privateCopy ? 'private' : 'public'} copy settles at the next paint when motion becomes %s`,
      (hold) => {
        const page = scene();
        if (privateCopy) page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
        leave(page.node as unknown as HTMLElement, 'dialog');
        expect(page.hosts()).toHaveLength(1);
        expect(page.frames.size).toBe(1);
        if (hold === 'off') page.html.dataset['interfaceMotion'] = 'off';
        else page.reduced.matches = true;
        page.runFrame();
        expect(page.hosts()).toEqual([]);
        expect(page.frames.size).toBe(0);
        expect(page.cancelFrame).toHaveBeenCalledOnce();
      },
    );
  }

  it('settles an existing private clipped fold at the unchanged quiet boundary', () => {
    const page = scene();
    page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
    expect(QUIET_MS).toBe(800);
    showClock.sinceShow = 801;
    leave(page.node as unknown as HTMLElement, 'fold', {
      clip: 'inset(0 0 0 0)',
      background: 'rgb(0, 0, 0)',
    });
    expect(page.hosts()).toHaveLength(1);
    expect(page.frames.size).toBe(1);
    page.runFrame();
    expect(page.hosts()).toHaveLength(1);
    expect(page.frames.size).toBe(1);
    showClock.sinceShow = 800;
    page.runFrame();
    expect(page.hosts()).toEqual([]);
    expect(page.frames.size).toBe(0);
    expect(page.cancelFrame).toHaveBeenCalledOnce();
  });

  it('keeps the ordinary dialog guard independent of the structural quiet boundary', () => {
    const page = scene();
    showClock.sinceShow = 800;
    leave(page.node as unknown as HTMLElement, 'dialog');
    expect(page.hosts()).toHaveLength(1);
    expect(page.frames.size).toBe(1);
    page.runFrame();
    expect(page.hosts()).toHaveLength(1);
    expect(page.frames.size).toBe(1);
    expect(page.cancelFrame).not.toHaveBeenCalled();
  });

  it('cancels the guard only when the private copy itself finishes its animation', () => {
    const page = scene();
    page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
    leave(page.node as unknown as HTMLElement, 'dialog');
    const host = page.hosts()[0];
    const copy = host?.closed?.children[0];
    if (!host || !copy) throw new Error('The private exit copy was not created.');
    expect(page.frames.size).toBe(1);
    page.runFrame();
    expect(page.frames.size).toBe(1);
    copy.fireAnimationEnd(new Surface());
    expect(page.hosts()).toHaveLength(1);
    expect(page.frames.size).toBe(1);
    copy.fireAnimationEnd();
    expect(page.hosts()).toEqual([]);
    expect(page.frames.size).toBe(0);
    expect(page.cancelFrame).toHaveBeenCalledOnce();
  });

  it('cancels the private exit guard at the unchanged 350 ms fallback', () => {
    const page = scene();
    page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
    leave(page.node as unknown as HTMLElement, 'dialog');
    expect(page.hosts()).toHaveLength(1);
    expect(page.frames.size).toBe(1);
    page.runFrame();
    expect(page.frames.size).toBe(1);
    vi.advanceTimersByTime(349);
    expect(page.hosts()).toHaveLength(1);
    expect(page.frames.size).toBe(1);
    vi.advanceTimersByTime(1);
    expect(page.hosts()).toEqual([]);
    expect(page.frames.size).toBe(0);
    expect(page.cancelFrame).toHaveBeenCalledOnce();
  });

  it('stops requesting frames after a private host is disconnected', () => {
    const page = scene();
    page.node.setAttribute(REPORT_PRIVATE_ATTR, '');
    leave(page.node as unknown as HTMLElement, 'dialog');
    const host = page.hosts()[0];
    if (!host) throw new Error('The private exit host was not created.');
    expect(page.frames.size).toBe(1);
    host.remove();
    page.runFrame();
    expect(page.hosts()).toEqual([]);
    expect(page.frames.size).toBe(0);
    expect(page.cancelFrame).not.toHaveBeenCalled();
  });
});

// About's lamps went out as it began to close: its copy asked for their picture beside the page, not beside the sheet.
it('a leaving copy asks for a rule’s picture where the page’s own sheet has it', () => {
  const page = scene();
  const rule = { cssText: 'span { --lamps: url(./lamps.webp); }' };
  Object.assign(document, { styleSheets: [{ href: 'file:///assets/index.css', cssRules: [rule] }] });
  leave(page.node as unknown as HTMLElement, 'dialog');
  const [styles] = (page.hosts()[0]?.closed?.adoptedStyleSheets ?? []) as Sheet[];
  expect(styles?.cssText).toContain('--lamps: url(file:///assets/lamps.webp)');
});

/** A page's sheet, and how often its words were read. */
function pageSheet(words: string) {
  const sheet = { href: 'file:///assets/index.css', read: 0, cssRules: [] as unknown[] };
  sheet.cssRules.push({
    get cssText() {
      sheet.read += 1;
      return words;
    },
  });
  return sheet;
}

describe('the styles of what leaves (alpha.33)', () => {
  it('a sheet that comes later is made alone, not with all the others again', () => {
    const page = scene();
    const sheets = ['p { color: red; }', 'i { color: tan; }', 'b { color: blue; }'].map(pageSheet);
    Object.assign(document, { styleSheets: sheets.slice(0, 2) });
    leave(page.node as unknown as HTMLElement, 'dialog');
    Object.assign(document, { styleSheets: sheets });
    leave(page.node as unknown as HTMLElement, 'dialog');
    const styles = (page.hosts()[1]?.closed?.adoptedStyleSheets ?? []) as Sheet[];
    expect(styles.map(({ cssText }) => cssText).join(' ')).toMatch(/^p .*\si .*\sb /su);
    expect(sheets.map(({ read }) => read)).toEqual([1, 1, 1]);
  });

  it('are made before anything leaves, a little at a time while nobody presses', async () => {
    const page = scene();
    const sheet = pageSheet('p { color: red; }');
    Object.assign(document, { styleSheets: [sheet] });
    const rest = vi.fn(() => Promise.resolve());
    await readyToLeave(rest, () => false);
    expect(rest).toHaveBeenCalled();
    expect(sheet.read).toBe(1);
    leave(page.node as unknown as HTMLElement, 'dialog');
    expect(page.hosts()[0]?.closed?.adoptedStyleSheets).toHaveLength(2);
    expect(sheet.read, 'read again in the press').toBe(1);
  });

  it('are whole when something leaves while they are being made', async () => {
    const page = scene();
    const sheet = pageSheet('p { color: red; }');
    const inner = Array.from({ length: 500 }, () => Object.assign(new StyleRule(), { style: [] }));
    const making = vi.spyOn(Sheet.prototype, 'replaceSync').mockImplementation(function (this: Sheet) {
      this.cssRules = inner;
    });
    for (const rule of inner) rule.selectorText = ':root[data-base="dark"] p';
    Object.assign(document, { styleSheets: [sheet] });
    let turns = 0;
    await readyToLeave(
      () => {
        turns += 1;
        if (turns === 3) leave(page.node as unknown as HTMLElement, 'dialog');
        return Promise.resolve();
      },
      () => turns >= 3,
    );
    expect(turns).toBe(3);
    expect(inner.every(({ selectorText }) => selectorText === ':host([data-base="dark"]) p')).toBe(true);
    making.mockRestore();
  });
});

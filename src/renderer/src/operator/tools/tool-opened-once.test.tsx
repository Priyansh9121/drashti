import { act, createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Panel } from '../../ui/panels/Panel';
import { ToolDock } from './ToolDock';
import { createToolDockStore } from './tool-dock-store';

/*
 * A tool that opens is measured once, with what it holds in the page (alpha.31). Panel brings that in a render of its
 * own, right after the one that opens the tool; measured before it as well, an old computer styled and laid out the
 * whole window twice for one press. The real dock and a real panel in a real React root, on a small page of the test's
 * own (the unit tests have none).
 */

class Part {
  parentNode: Part | null = null;
  childNodes: Part[] = [];
  readonly attributes: Record<string, string> = {};
  readonly style: Record<string, unknown> = {};
  readonly namespaceURI = 'http://www.w3.org/1999/xhtml';
  readonly isConnected = true;
  readonly clientHeight = 100;
  readonly offsetHeight = 100;
  nodeValue: string | null = null;
  constructor(
    readonly nodeType: number,
    readonly nodeName: string,
    readonly ownerDocument: unknown,
  ) {}
  get tagName(): string {
    return this.nodeName;
  }
  get parentElement(): Part | null {
    return this.parentNode;
  }
  get firstChild(): Part | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): Part | null {
    return this.childNodes.at(-1) ?? null;
  }
  get id(): string {
    return this.attributes['id'] ?? '';
  }
  get scrollTop(): number {
    if (this.attributes['data-testid'] === 'tool-drawer-scroll')
      measured.push(this.find('[data-tool-body]').length);
    return 0;
  }
  set scrollTop(_to: number) {
    // Nothing here scrolls.
  }
  set textContent(_text: string) {
    this.childNodes = [];
  }
  appendChild(child: Part): Part {
    return this.insertBefore(child, null);
  }
  insertBefore(child: Part, before: Part | null): Part {
    child.parentNode?.removeChild(child);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child);
    child.parentNode = this;
    return child;
  }
  removeChild(child: Part): Part {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  removeAttribute(name: string): void {
    Reflect.deleteProperty(this.attributes, name);
  }
  hasAttribute(name: string): boolean {
    return name in this.attributes;
  }
  private is(selector: string): boolean {
    const [, name = '', , value] = /^\[([\w-]+)(="(.*)")?\]$/u.exec(selector) ?? [];
    if (name === '') return selector.toUpperCase() === this.nodeName;
    return this.hasAttribute(name) && (value === undefined || this.attributes[name] === value);
  }
  find(selector: string): Part[] {
    return this.childNodes.flatMap((c) => [...(c.is(selector) ? [c] : []), ...c.find(selector)]);
  }
  querySelector(selector: string): Part | null {
    return this.find(selector)[0] ?? null;
  }
  querySelectorAll(selector: string): Part[] {
    return this.find(selector);
  }
  closest(selector: string): Part | null {
    return this.is(selector) ? this : (this.parentNode?.closest(selector) ?? null);
  }
  contains(other: Part | null): boolean {
    return other !== null && (other === this || this.contains(other.parentNode));
  }
  getAnimations(): object[] {
    return [];
  }
  getBoundingClientRect(): object {
    return { top: 0, bottom: 100, left: 0, right: 100, width: 100, height: 100 };
  }
  addEventListener(): void {
    // Nobody presses anything here.
  }
  removeEventListener(): void {
    // The same.
  }
}
/** How many tools were open, with what they hold in the page, each time the dock looked where its box is scrolled to. */
let measured: number[] = [];

beforeEach(() => {
  measured = [];
  const page = new Part(9, '#document', null);
  const make = (tag: string) => new Part(1, tag.toUpperCase(), page);
  Object.assign(page, {
    documentElement: Object.assign(make('html'), { dataset: {} }),
    body: make('body'),
    activeElement: null,
    visibilityState: 'visible',
    defaultView: globalThis,
    createElement: make,
    createElementNS: (_: string, tag: string) => make(tag),
    createTextNode: () => new Part(3, '#text', page),
    getElementById: () => null,
  });
  const quiet = { addEventListener: () => undefined, removeEventListener: () => undefined };
  class Watcher {
    observe(): void {
      // Nothing here changes by itself.
    }
    disconnect(): void {
      // The same.
    }
  }
  const own = {
    ...quiet,
    document: page,
    window: globalThis,
    innerWidth: 1280,
    innerHeight: 720,
    HTMLElement: Part,
    HTMLIFrameElement: Watcher,
    ResizeObserver: Watcher,
    MutationObserver: Watcher,
    getComputedStyle: () => ({ overflowY: 'visible', getPropertyValue: () => '' }),
    matchMedia: () => ({ matches: false, ...quiet }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(own)) vi.stubGlobal(name, value);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('is measured with what it holds in the page, and never before that', async () => {
  const { createRoot } = await import('react-dom/client');
  const controller = createToolDockStore();
  const box = document.createElement('div');
  const root = createRoot(box);
  await act(async () => {
    root.render(
      createElement(ToolDock, {
        controller,
        modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
        layout: ({ body }) => body,
        renderTool: (id) =>
          createElement(Panel, {
            title: 'Placeholder',
            collapsible: true,
            remember: id,
            children: 'Placeholder',
          }),
      }),
    );
    await Promise.resolve();
  });
  measured = [];
  await act(async () => {
    controller.request('osc', 'rail', true);
    await Promise.resolve();
  });
  expect(measured.length).toBeGreaterThan(0);
  expect(new Set(measured)).toEqual(new Set([1]));
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
}, 60_000);

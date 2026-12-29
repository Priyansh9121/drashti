import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LowerThirdLine } from '../../../../shared/screens/program';
import { holdClock } from '../timer/clock';
import { MovingLowerThird } from './LowerThird';

/*
 * A slide's words mended while they are up as a lower third (the stream over its camera; a key and fill pair): what
 * goes at the next press is what was up, never the words before they were mended. A real React root on a small page of
 * the test's own (the unit tests have none).
 */
class Part {
  parentNode: Part | null = null;
  childNodes: Part[] = [];
  readonly attributes: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, unknown> = { setProperty: () => undefined };
  readonly namespaceURI = 'http://www.w3.org/1999/xhtml';
  constructor(
    readonly nodeType: number,
    readonly nodeName: string,
    readonly ownerDocument: unknown,
    public nodeValue = '',
  ) {}
  get tagName(): string {
    return this.nodeName;
  }
  get firstChild(): Part | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): Part | null {
    return this.childNodes.at(-1) ?? null;
  }
  get textContent(): string {
    return this.nodeValue + this.childNodes.map((child) => child.textContent).join('');
  }
  set textContent(text: string) {
    this.childNodes = text === '' ? [] : [new Part(3, '#text', this.ownerDocument, text)];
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
  all(name: string): Part[] {
    return this.childNodes.flatMap((c) => [...(name in c.attributes ? [c] : []), ...c.all(name)]);
  }
  querySelectorAll(selector: string): Part[] {
    return this.all(selector.slice(1, -1));
  }
  addEventListener(): void {
    // Nobody presses anything here.
  }
  removeEventListener(): void {
    // The same.
  }
}

const line = (text: string): LowerThirdLine => ({ lang: null, runs: [{ text }], boxFont: null });
const canvas = { width: 1920, height: 1080 };

beforeEach(() => {
  const page = new Part(9, '#document', null);
  const make = (tag: string) => new Part(1, tag.toUpperCase(), page);
  Object.assign(page, {
    documentElement: make('html'),
    body: make('body'),
    activeElement: null,
    defaultView: globalThis,
    createElement: make,
    createElementNS: (_: string, tag: string) => make(tag),
    createTextNode: (text: string) => new Part(3, '#text', page, text),
  });
  const own = {
    document: page,
    window: globalThis,
    HTMLElement: Part,
    HTMLIFrameElement: EventTarget,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(own)) vi.stubGlobal(name, value);
});
afterEach(() => {
  holdClock(null);
  vi.unstubAllGlobals();
});

describe('words mended while they are up as a lower third', () => {
  it.each(['calm', 'bold'] as const)(
    '%s: the mended words go, as it changes and as it leaves',
    async (movement) => {
      const { createRoot } = await import('react-dom/client');
      const box = document.createElement('div') as unknown as Part;
      const root = createRoot(box as unknown as HTMLElement);
      const draw = async (
        at: number,
        key: string | null,
        lines: LowerThirdLine[],
        shownAt: number,
        off?: number,
      ) => {
        await act(async () => {
          holdClock(at);
          root.render(
            <MovingLowerThird
              lines={lines}
              shownKey={key}
              shownAt={shownAt}
              leaving={off === undefined ? null : { at: off }}
              canvas={canvas}
              movement={movement}
            />,
          );
          await Promise.resolve();
        });
        return box.all('data-lt-words').map((part) => [part.attributes['data-lt-words'], part.textContent]);
      };
      await draw(0, null, [], 0);
      await draw(1000, 'one', [line('Placeholder wrnog')], 1000);
      expect(await draw(3000, 'one', [line('Placeholder right')], 1000)).toEqual([
        ['new', 'Placeholder right'],
      ]);
      expect(await draw(5050, 'two', [line('Placeholder two')], 5000)).toEqual([
        ['old', 'Placeholder right'],
        ['new', 'Placeholder two'],
      ]);
      // Mended as it still comes in, a line more than before.
      await draw(5100, 'two', [line('Placeholder second'), line('Placeholder more')], 5000);
      expect(await draw(8050, null, [], 0, 8000)).toEqual([['old', 'Placeholder secondPlaceholder more']]);
      await act(async () => {
        root.unmount();
        await Promise.resolve();
      });
    },
    60_000,
  );
});

import { afterEach, expect, it, vi } from 'vitest';
import { installAnswers31 } from './answers-bindings31';
import { lastPress31, openedBy31 } from './press31';

let stop = () => undefined as void;
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

class Part {
  constructor(
    readonly is: string,
    readonly inside: Part | null = null,
  ) {}
  closest(selector: string): Part | null {
    return selector.split(', ').includes(this.is) ? this : (this.inside?.closest(selector) ?? null);
  }
  querySelector = () => null;
  getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 40 });
}

/** The window as it listens, and what the mouse does in it. */
function mouse() {
  const heard = new Map<string, (event: unknown) => void>();
  const listens = {
    addEventListener: (name: string, does: (event: unknown) => void) => void heard.set(name, does),
    removeEventListener: (name: string) => void heard.delete(name),
  };
  vi.stubGlobal('getComputedStyle', () => ({ borderTopLeftRadius: '8px' }));
  const nothing = class {};
  const win = { ...listens, Element: Part, HTMLInputElement: nothing, HTMLElement: nothing, performance };
  stop = installAnswers31({ ...listens, defaultView: win, documentElement: { dataset: {} } } as never);
  const on = (name: string) => (target: Part) => heard.get(name)?.({ target, button: 0 });
  return { down: on('pointerdown'), drag: on('dragstart') };
}

it('what a drop opens does not come out of the row that was dragged there', () => {
  const { down, drag } = mouse();
  const row = new Part('button');
  down(row);
  expect(lastPress31()?.control).toBe(row);
  drag(row);
  expect(lastPress31()).toBeNull();
});

it('after a drag inside a dialog the dialog still knows its way back to what opened it', () => {
  const { down, drag } = mouse();
  const opener = new Part('button');
  const dialog = new Part("[role='dialog']");
  down(opener);
  openedBy31(dialog as never, lastPress31());
  const row = new Part('button', dialog);
  down(row);
  drag(row);
  expect(lastPress31()).toBeNull();
  down(new Part('button', dialog));
  expect(lastPress31()?.home?.control).toBe(opener);
});

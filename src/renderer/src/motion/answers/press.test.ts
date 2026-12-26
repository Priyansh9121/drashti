// eslint-disable-next-line no-restricted-imports -- only this test: what is let go of is seen once the rubbish is collected
import { setFlagsFromString } from 'node:v8';
// eslint-disable-next-line no-restricted-imports -- only this test: what is let go of is seen once the rubbish is collected
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { installAnswers31 } from './answers-bindings';
import { lastPress31, openedBy31, whatOpened31 } from './press';

let stop: () => void = () => undefined;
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
class Field extends Part {}

/** The window as it listens, and what the mouse does in it. */
function mouse() {
  const heard = new Map<string, (event: unknown) => void>();
  const listens = {
    addEventListener: (name: string, does: (event: unknown) => void) => void heard.set(name, does),
    removeEventListener: (name: string) => void heard.delete(name),
  };
  vi.stubGlobal('getComputedStyle', () => ({ borderTopLeftRadius: '8px' }));
  const win = { ...listens, Element: Part, HTMLInputElement: Field, HTMLElement: Part, performance };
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

it('a panel that stays in the window knows the look of what it came out of, and does not hold it', async () => {
  setFlagsFromString('--expose-gc');
  const collect = runInNewContext('gc') as () => void;
  const { down } = mouse();
  const panel = new Part('aside') as never;
  const opener = (() => {
    const button = new Part('button');
    down(button);
    openedBy31(panel, lastPress31());
    expect(whatOpened31(panel)?.control).toBe(button);
    return new WeakRef(button);
  })();
  down(new Part('button'));
  // What a WeakRef has just named is kept until this turn is over.
  await new Promise((next) => setImmediate(next));
  collect();
  expect(opener.deref()).toBeUndefined();
  expect(whatOpened31(panel)).toMatchObject({ control: null, over: null, look: { round: 8 } });
});

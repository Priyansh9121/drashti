import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

/*
 * What a screen reader hears of the live line (alpha.31, the hard tests: Black-out off and the Wallpaper were silent,
 * and ten quick Nexts were eight sayings one after another). The real LiveSaid on its own hooks, without a page.
 */

const hooks = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  on: undefined as undefined | unknown[],
  undo: undefined as undefined | (() => void),
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useState: (first: unknown) => {
    const i = hooks.at++;
    if (!(i in hooks.slots)) hooks.slots[i] = first;
    return [hooks.slots[i], (next: unknown) => (hooks.slots[i] = next)];
  },
  useRef: (first: unknown) => (hooks.slots[hooks.at] ??= { current: first }) && hooks.slots[hooks.at++],
  useEffect: (run: () => undefined | (() => void), on: unknown[]) => {
    if (hooks.on?.every((v, i) => Object.is(v, on[i]))) return;
    hooks.on = on;
    hooks.undo?.();
    hooks.undo = run();
  },
}));
const { LiveSaid } = await import('./StatusLine');

const heard: string[] = [];
let words = '';
function draw(): void {
  hooks.at = 0;
  const said = (LiveSaid({ words }) as ReactElement<{ children: string }>).props.children;
  if (heard.at(-1) !== said) heard.push(said);
}
const change = (next: string, ms: number) => {
  words = next;
  draw();
  for (let t = 0; t < ms; t += 50) {
    vi.advanceTimersByTime(50);
    draw();
  }
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  Object.assign(hooks, { slots: [], at: 0, on: undefined, undo: undefined });
  heard.length = 0;
  words = 'Live: Placeholder, slide 1';
  draw();
});
afterEach(() => vi.useRealTimers());

it('says a change at once, whole, and what is under the Black-out again as it goes off', () => {
  change('Black-out. Live: Placeholder, slide 1', 50);
  expect(heard.at(-1)).toBe('Black-out. Live: Placeholder, slide 1');
  change('Black-out. Live: Placeholder, slide 1', 3000);
  change('Live: Placeholder, slide 1', 50);
  expect(heard.at(-1)).toBe('Live: Placeholder, slide 1');
  expect(heard).toHaveLength(3);
});

it('says ten quick Nexts as the first and the one it stopped at', () => {
  for (let slide = 2; slide <= 11; slide++) change(`Live: Placeholder, slide ${String(slide)}`, 150);
  change(words, 1000);
  expect(heard.slice(1)).toEqual(['Live: Placeholder, slide 2', 'Live: Placeholder, slide 11']);
});

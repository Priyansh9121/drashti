import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cascadeRows31 } from './cascade';

/*
 * A tool's list whose rows have a show control in them (Lower Thirds, Timers: "Show" beside a name): its words are there
 * from the first frame, as everything in a show control is; a playlist's row, which is one itself, comes in with its own.
 */
vi.mock('../showpieces/showpiece', () => ({ flourish31: () => true }));
vi.mock('../showpieces/show-asked', () => ({ followShow31: () => () => undefined }));
vi.mock('../console/console-transition', () => ({ trackConsoleAnimation30: (one: unknown) => one }));

const moved: string[] = [];
interface Part {
  name: string;
  show: boolean;
  pressed: boolean;
  parent: Part | null;
  children: Part[];
}
const part = (name: string, is: { show?: boolean; pressed?: boolean }, ...children: Part[]) => {
  const { show = false, pressed = show } = is;
  const takes = (one: Part, selector: string) =>
    selector === '[data-show-control]' ? one.show : one.pressed;
  const node = {
    name,
    show,
    pressed,
    parent: null as Part | null,
    children,
    matches: (selector: string) => takes(node, selector),
    querySelector: (selector: string): Part | null => {
      const inside = (one: Part): Part[] => one.children.flatMap((child) => [child, ...inside(child)]);
      return inside(node).find((one) => takes(one, selector)) ?? null;
    },
    closest: (selector: string) => {
      let at: Part | null = node;
      while (at && !takes(at, selector)) at = at.parent;
      return at;
    },
    setAttribute: () => undefined,
    animate: () => {
      moved.push(name);
      return { addEventListener: () => undefined };
    },
  };
  for (const child of children) child.parent = node;
  return node;
};
const comes = (row: ReturnType<typeof part>) => {
  moved.length = 0;
  expect(cascadeRows31([{ row: row as unknown as Element }])).toBe(true);
  return moved;
};
beforeEach(() => vi.stubGlobal('getComputedStyle', () => ({ translate: 'none' })));
afterEach(() => vi.unstubAllGlobals());

it('the words of Show beside a name are there at once, and the name comes in', () => {
  const show = part('Show', { show: true }, part('its word', {}));
  expect(comes(part('row', {}, part('name', {}), show))).toEqual(['name']);
});
it('a playlist’s row, a show control itself, has what is drawn on it come in', () => {
  expect(comes(part('row', { show: true }, part('picture', {}), part('name', {})))).toEqual([
    'picture',
    'name',
  ]);
});

import { isValidElement, type ReactElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openToolWindow } from '../operator/tools/tool-windows';
import { PipWindow } from './PipWindow';

/*
 * Where the keyboard is as Picture in Picture's window opens (alpha.31): on nothing when the mouse opened it, so that one
 * kind alone looks chosen and the show's keys go to the show; on the chosen kind when the keyboard did, once what chooses it
 * is read. Without a DOM: React's own, the lists and the page are stood in for.
 */
const react = vi.hoisted(() => ({ at: 0, slots: [] as unknown[], effects: [] as (() => unknown)[] }));
vi.mock('react', async (original) => {
  const kept = (first: unknown) =>
    (react.slots[react.at++] ??= typeof first === 'function' ? (first as () => unknown)() : first);
  return {
    ...(await original<object>()),
    useRef: (first: unknown) => kept(() => ({ current: first })),
    useState: (first: unknown) => [kept(first), () => undefined],
    useEffect: (effect: () => unknown) => react.effects.push(effect),
    useId: () => 'placeholder',
  };
});
const lists = vi.hoisted((): { view: Record<string, unknown>; state: object | null } => ({
  view: { simple: false, chosenInput: null, remembered: null },
  state: null,
}));
vi.mock('./pip-window-store', async () => {
  const { CLASSIC_ONLY } = await import('./pip-layouts-seam');
  lists.view['layouts'] = CLASSIC_ONLY;
  const nothing = () => undefined;
  return {
    sendPip: nothing,
    choosePipLayout: nothing,
    editPipLayouts: nothing,
    usePipWindow: (select: (from: object) => unknown) => select(lists.view),
  };
});
vi.mock('../engine/engine-store', () => ({
  useEngine: (select: (from: object) => unknown) => select({ state: lists.state }),
}));
const tabbed = vi.hoisted(() => ({ to: {} }));
vi.mock('../operator/layout/focus-origin', () => ({ isKeyboardFocused: (el: unknown) => el === tabbed.to }));
vi.mock('../ui/panels/persist', () => ({ usePersistentState: () => [true, () => undefined] }));
vi.mock('./PipAsk', () => ({ usePipAsk: () => ({ button: null, card: null }) }));

const picture = { id: 'placeholder', name: 'Placeholder picture', kind: 'image' };
const focus = vi.fn();
const page = { body: {}, activeElement: null as unknown };

/** One draw of the window and what it does after it: how often it asked for the keyboard, and where. */
function draw(): unknown[] {
  react.at = 0;
  react.effects = [];
  const tree = PipWindow() as ReactElement<Record<string, unknown>>;
  if (!isValidElement(tree)) throw new Error('Nothing drawn');
  const main = (tree.props['ref'] ?? null) as { current: unknown } | null;
  if (main) main.current = { querySelector: (asked: string) => ({ focus: () => focus(asked) as unknown }) };
  for (const effect of react.effects) effect();
  return focus.mock.calls.splice(0).map(([asked]) => asked as unknown);
}
const open = (search: string) => {
  react.slots = [];
  vi.stubGlobal('window', { location: { search } });
};
const read = () => {
  lists.state = { layers: { pip: null } };
  Object.assign(lists.view, { inputs: [], media: [picture] });
};
const CHOSEN = ['[data-testid="pip-window-kind"] [tabindex="0"]'];

beforeEach(() => {
  lists.state = null;
  Object.assign(lists.view, { inputs: null, media: null, askedAgain: 0 });
  page.activeElement = page.body;
  vi.stubGlobal('document', page);
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => (run(), 1));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('the operator window says which opened it: what has the keyboard there has it from Tab, or from a click', () => {
  const asked = vi.fn(() => Promise.resolve({ ok: true }));
  vi.stubGlobal('window', { drashti: { tools: { open: asked } } });
  page.activeElement = tabbed.to;
  openToolWindow('pip');
  expect(asked).toHaveBeenLastCalledWith('pip', null, true);
  page.activeElement = {};
  openToolWindow('pip');
  expect(asked).toHaveBeenLastCalledWith('pip', null, false);
});
it('the mouse opened it: nothing there takes the keyboard, before or after the lists are read', () => {
  open('?last=media');
  expect(draw()).toEqual([]);
  read();
  expect(draw()).toEqual([]);
});
it('the keyboard opened it: on the chosen kind, once, as soon as what chooses it is read and not before', () => {
  open('?by=keyboard');
  expect(draw()).toEqual([]);
  Object.assign(lists.view, { media: [picture] });
  lists.state = { layers: { pip: null } };
  expect(draw(), 'the cameras not read yet').toEqual([]);
  read();
  expect(draw()).toEqual(CHOSEN);
  expect(draw()).toEqual([]);
});
it('open already, the keyboard brings it forward: on the chosen kind again, unless it is on something there', () => {
  open('');
  read();
  expect(draw()).toEqual([]);
  lists.view['askedAgain'] = 1;
  expect(draw()).toEqual(CHOSEN);
  expect(draw()).toEqual([]);
  page.activeElement = {};
  lists.view['askedAgain'] = 2;
  expect(draw()).toEqual([]);
});
it('the keyboard already on something there stays on it', () => {
  open('?by=keyboard');
  page.activeElement = {};
  read();
  expect(draw()).toEqual([]);
  page.activeElement = page.body;
  expect(draw(), 'nor is it taken later').toEqual([]);
});

import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SIMPLE_KEYMAP, withoutSingleKeys } from '../../../../shared/controls/keymap';
import { PipWindow } from '../../pip/PipWindow';
import { giveKeysBack31, handShowFKeys31, handShowKeys31, hearShowKeys31 } from './handed-keys';
import { keyListener } from './useKeymap';

/*
 * After Go live in Picture in Picture's window the next key is the show's, though that window has the keyboard (alpha.31).
 * From a press there to the main window's own listener, without a DOM: the page's focus and the channel between the two
 * are stood in for. And the window itself, for when it gives the keys back: React's own are stood in for there.
 */
const react = vi.hoisted(() => ({ at: 0, slots: [] as unknown[] }));
vi.mock('react', async (original) => {
  const kept = (first: unknown) =>
    (react.slots[react.at++] ??= typeof first === 'function' ? (first as () => unknown)() : first);
  return {
    ...(await original<object>()),
    useRef: (first: unknown) => kept(() => ({ current: first })),
    useState: (first: unknown) => [kept(first), () => undefined],
    useEffect: () => undefined,
    useId: () => 'placeholder',
  };
});
const sendPip = vi.hoisted(() => vi.fn(() => Promise.resolve<string | null>(null)));
vi.mock('../../pip/pip-window-store', async () => {
  const { CLASSIC_ONLY } = await import('../../pip/pip-layouts-seam');
  const view = {
    simple: true,
    inputs: [],
    chosenInput: null,
    media: [],
    remembered: null,
    layouts: CLASSIC_ONLY,
  };
  const nothing = () => undefined;
  return {
    sendPip,
    choosePipLayout: nothing,
    editPipLayouts: nothing,
    usePipWindow: (select: (from: typeof view) => unknown) => select(view),
  };
});
vi.mock('../../engine/engine-store', () => ({
  useEngine: (select: (from: object) => unknown) => select({ state: { layers: { pip: null } } }),
}));
vi.mock('../../ui/panels/persist', () => ({ usePersistentState: () => [true, () => undefined] }));
vi.mock('../../pip/PipAsk', () => ({ usePipAsk: () => ({ button: null, card: null }) }));

class Channel {
  static all = new Set<Channel>();
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor(readonly name: string) {
    Channel.all.add(this);
  }
  postMessage(data: unknown): void {
    for (const other of Channel.all)
      if (other !== this && other.name === this.name) other.onmessage?.({ data: structuredClone(data) });
  }
  close(): void {
    Channel.all.delete(this);
  }
}
class Part {
  constructor(
    readonly tagName: string,
    readonly ownerDocument: { activeElement: unknown },
    readonly type = '',
    readonly inMenu = false,
  ) {}
  closest = () => (this.inMenu ? this : null);
}
const doc = { activeElement: null as unknown, body: null as unknown, documentElement: null };
const body = new Part('BODY', doc);
const button = new Part('BUTTON', doc);
const other = new Part('BUTTON', doc);
const field = new Part('SELECT', doc);
const page = Object.values(
  import.meta.glob<string>('../../pip/main.tsx', { query: '?raw', import: 'default', eager: true }),
)[0];
let win: object;
let hears: Record<string, (event: object) => void>;
let up: boolean;
let dialog: object | null;
let keymap = SIMPLE_KEYMAP;
let stops: (() => void)[];
const run = vi.fn();

/** Pressed there: what the show did, and whether the key was still that window's own. */
function press(key: string, held: object = {}): { did: unknown[]; own: boolean } {
  const event = {
    key,
    target: doc.activeElement,
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    repeat: false,
  };
  const taken = vi.fn();
  hears['keydown']?.({ ...event, ...held, preventDefault: taken, stopPropagation: () => undefined });
  return {
    did: run.mock.calls.splice(0).map(([action]) => action as unknown),
    own: taken.mock.calls.length === 0,
  };
}
const SHOW = [' ', 'ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', 'b', 'F1', 'F9'];
const DOES = ['next', 'next', 'previous', 'next', 'previous', 'toggleBlackout', 'clearAll', 'oops'];
const all = () => SHOW.flatMap((key) => press(key).did);

beforeEach(() => {
  hears = {};
  up = false;
  dialog = null;
  keymap = SIMPLE_KEYMAP;
  doc.body = body;
  doc.activeElement = body;
  vi.stubGlobal('BroadcastChannel', Channel);
  vi.stubGlobal('HTMLElement', Part);
  vi.stubGlobal('document', { querySelector: () => dialog });
  win = {
    document: doc,
    addEventListener: (name: string, heard: (event: object) => void) => (hears[name] = heard),
    removeEventListener: () => undefined,
  };
  stops = [
    handShowKeys31(win as unknown as Window, () => up),
    hearShowKeys31((key) => {
      keyListener('darwin', keymap, run)(key);
    }),
  ];
  // Nothing given back yet, as in a page just opened.
  press('Tab');
});
afterEach(() => {
  for (const stop of stops) stop();
  expect(Channel.all.size).toBe(0);
  vi.unstubAllGlobals();
});

it('Go live went up: Space, the arrows, B, F1 and a clicker are the show’s, until Tab', () => {
  doc.activeElement = button;
  // Not yet: a button that has the keyboard keeps Space and the arrows.
  expect(press(' ')).toEqual({ did: [], own: true });
  giveKeysBack31(button as unknown as HTMLElement);
  expect(all()).toEqual(DOES);
  expect(press(' ')).toEqual({ did: ['next'], own: false });
  press('Tab');
  expect(press(' ')).toEqual({ did: [], own: true });
});
it('gives back nothing where the keyboard has gone on to something else: a closed choice keeps every key but a clicker’s', () => {
  doc.activeElement = field;
  giveKeysBack31(button as unknown as HTMLElement);
  const kept = [...SHOW.filter((key) => !key.startsWith('Page')), 'ArrowDown', 'ArrowUp', 'Home', 'End'];
  expect(kept.map((key) => press(key))).toEqual(kept.map(() => ({ did: [], own: true })));
  expect(all()).toEqual(['next', 'previous']);
});
it('nothing has the keyboard there: the show has it. A choice or a button: the F-keys and a clicker’s alone', () => {
  expect(all()).toEqual(DOES);
  for (const at of [button, new Part('INPUT', doc, 'checkbox'), field]) {
    doc.activeElement = at;
    expect([press('PageDown').did, press('PageUp').did]).toEqual([['next'], ['previous']]);
  }
  doc.activeElement = button;
  expect(all()).toEqual(['next', 'previous', 'clearAll', 'oops']);
});
it('the keyboard opened it: Space and the arrows wait until something there has the keyboard, or a press of the mouse; no other press is lost', () => {
  const opened = () => {
    for (const stop of stops.splice(0, 1)) stop();
    doc.activeElement = body;
    stops.unshift(handShowKeys31(win as unknown as Window, () => up, true));
  };
  const meant = [' ', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'];
  const none = () => {
    expect(meant.map((key) => press(key))).toEqual(meant.map(() => ({ did: [], own: true })));
    expect(all()).toEqual(['next', 'previous', 'toggleBlackout', 'clearAll', 'oops']);
  };
  opened();
  none();
  // Tab with nowhere to go gives it to nothing.
  press('Tab');
  none();
  // On the chosen kind, which keeps its arrows; left by it, as at any other time.
  doc.activeElement = button;
  hears['focusin']?.({});
  expect(press('ArrowRight')).toEqual({ did: [], own: true });
  doc.activeElement = body;
  expect(all()).toEqual(DOES);
  opened();
  hears['click']?.({ detail: 1 });
  expect(all()).toEqual(DOES);
  // The page says which opened it, and hears of it again (below), from its first line.
  expect(page).toMatch(
    /handShowKeys31\([^;]*byKeyboardFrom\(window\.location\.search\),\s*\((\w+)\) => window\.drashti\.tools\.onByKeyboard\(\1\),?\s*\);/u,
  );
});
it('open already, the keyboard brings it forward: Space and the arrows wait until something there has the keyboard', () => {
  for (const stop of stops.splice(0, 1)) stop();
  let asked = () => undefined as unknown;
  const heard = (listener: () => void) => {
    asked = listener;
    return () => undefined;
  };
  stops.unshift(handShowKeys31(win as unknown as Window, () => up, false, heard));
  doc.activeElement = body;
  expect(all()).toEqual(DOES);
  asked();
  expect(press('ArrowRight')).toEqual({ did: [], own: true });
  hears['focusin']?.({});
  expect(all()).toEqual(DOES);
  // On something already: its own keys are kept, and the F-keys and a clicker's stay the show's.
  doc.activeElement = button;
  asked();
  expect(all()).toEqual(['next', 'previous', 'clearAll', 'oops']);
  // After Go live, which gave its keys back and is where the keyboard was left: taken off it, so the chosen kind gets it.
  const live = Object.assign(new Part('BUTTON', doc), { blur: () => (doc.activeElement = body) });
  doc.activeElement = live;
  giveKeysBack31(live as unknown as HTMLElement);
  expect(press('ArrowRight').did).toEqual(['next']);
  asked();
  expect(doc.activeElement === body).toBe(true);
  expect(press('ArrowRight')).toEqual({ did: [], own: true });
});
it('what the mouse pressed while a box is up keeps no key from the show: a corner, Swap', () => {
  const clicked = (detail: number) => {
    doc.activeElement = button;
    hears['click']?.({ detail });
  };
  clicked(1);
  expect(press('ArrowRight')).toEqual({ did: [], own: true });
  up = true;
  clicked(1);
  expect(all()).toEqual(DOES);
  // Moved on from by the page (a card's Got it), or pressed by the keyboard: its own again.
  doc.activeElement = other;
  expect(press(' ')).toEqual({ did: [], own: true });
  clicked(0);
  expect(press(' ')).toEqual({ did: [], own: true });
});
it('what opens something in the main window, a menu’s key, Esc and a held key do not go over', () => {
  for (const [key, held] of [
    ['?', {}],
    ['Escape', {}],
    ['Enter', {}],
    ['S', { metaKey: true, shiftKey: true }],
    ['1', { metaKey: true }],
    ['1', { altKey: true, code: 'Digit1' }],
  ] as const)
    expect(press(key, held), key).toEqual({ did: [], own: true });
  expect(press(' ', { repeat: true })).toEqual({ did: [], own: false });
});
it('the main window judges it as its own: the single letters turned off, a dialog open there', () => {
  keymap = withoutSingleKeys(SIMPLE_KEYMAP);
  expect([press('b').did, press('F1').did]).toEqual([[], ['clearAll']]);
  dialog = {};
  expect(all()).toEqual([]);
});

it('New message, New timer, the Lower Thirds studio and the Access List: the F-keys alone, whatever has the keyboard; a clicker’s in a field of one line, a closed choice and a menu', () => {
  for (const stop of stops.splice(0, 1)) stop();
  const channels = Channel.all.size;
  handShowFKeys31(win as unknown as Window);
  for (const at of [body, field, button]) {
    doc.activeElement = at;
    expect(all()).toEqual([...(at === field ? ['next', 'previous'] : []), 'clearAll', 'oops']);
    for (const key of ['b', 'ArrowDown', 'ArrowUp', 'Home', 'End'])
      expect(press(key), key).toEqual({ did: [], own: true });
    expect(press('F1')).toEqual({ did: ['clearAll'], own: false });
    expect(press('F1', { repeat: true })).toEqual({ did: [], own: false });
    for (const held of [{ metaKey: true }, { shiftKey: true }, { altKey: true }])
      expect(press('F9', held)).toEqual({ did: [], own: true });
    expect(press('F4')).toEqual({ did: [], own: true });
  }
  for (const at of [new Part('INPUT', doc, 'text'), new Part('BUTTON', doc, '', true), field]) {
    doc.activeElement = at;
    expect(all()).toEqual(['next', 'previous', 'clearAll', 'oops']);
    expect(press('PageDown', { repeat: true })).toEqual({ did: [], own: false });
  }
  // Several lines, a level and the Access List's rows use them.
  for (const [tag, type] of [['TEXTAREA'], ['INPUT', 'range'], ['BUTTON']] as const) {
    doc.activeElement = new Part(tag, doc, type);
    expect(press('PageDown')).toEqual({ did: [], own: true });
  }
  for (const channel of [...Channel.all].slice(channels)) channel.close();
  const pages = import.meta.glob<string>(
    ['../../tools/main.tsx', '../../lower-thirds/studio/main.tsx', '../../access-list/main.tsx'],
    { query: '?raw', import: 'default', eager: true },
  );
  expect(Object.keys(pages)).toHaveLength(3);
  for (const text of Object.values(pages)) expect(text).toMatch(/^handShowFKeys31\(window\);$/mu);
});

type View = ReactElement<Record<string, unknown>>;
const elements = (node: ReactNode): View[] =>
  Array.isArray(node)
    ? node.flatMap(elements)
    : isValidElement<Record<string, unknown>>(node)
      ? [node, ...elements(node.props['children'] as ReactNode)]
      : [];
it.each([
  ['went up', null, ['next']],
  ['failed', 'Placeholder reason', []],
] as const)('the window’s Go live %s', async (_what, wrong, did) => {
  react.at = 0;
  react.slots = ['slides'];
  const tree = elements(PipWindow());
  const main = tree[0]?.props['ref'] as { current: unknown };
  main.current = { querySelector: () => button };
  doc.activeElement = button;
  sendPip.mockClear();
  sendPip.mockResolvedValueOnce(wrong);
  const live = tree.find((node) => node.props['data-testid'] === 'pip-window-go-live');
  (live?.props['onClick'] as () => void)();
  await vi.waitFor(() => {
    expect(sendPip).toHaveBeenCalledWith(expect.objectContaining({ type: 'showPip' }));
  });
  await new Promise((done) => setTimeout(done, 0));
  expect(press(' ').did).toEqual(did);
});

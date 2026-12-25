import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ContinueCard } from './today-view';

/*
 * "Open at slide 50" on Today (alpha.31): the row is brought into sight as soon as it is drawn and its slide as soon as
 * that is, some turns later in a long deck (ui/lists/rows-drawn.ts); until then only the row was. The operator's own wheel,
 * press or key ends it. The page and the store of playlists are stand-ins. Placeholder names.
 */

vi.mock('../../engine/show-changed', () => ({ sinceShowChanged: () => 5000 }));
vi.mock('../../engine/engine-store', async () => {
  const { create } = await import('zustand');
  return { useEngine: create(() => ({ state: null })) };
});
vi.mock('../../playlists/panel/playlist-store', async () => {
  const { create } = await import('zustand');
  return { usePlaylists: create(() => ({ tree: [], openId: null })), clickPlaylist: vi.fn() };
});

/** What has been brought into sight, in turn. */
let brought: string[] = [];
let rowDrawn = false;
let slidesDrawn = 0;
let frames: (() => void)[] = [];
let page: EventTarget;
let now = 0;

const thing = (name: string) => ({ scrollIntoView: () => brought.push(name) });
const row = {
  ...thing('row'),
  querySelector: (what: string) => {
    const at = Number(/data-index="(\d+)"/u.exec(what)?.[1]);
    return at < slidesDrawn ? thing(`slide ${String(at + 1)}`) : null;
  },
};

/** The next frame; false when none was asked for. */
function frame(): boolean {
  const due = frames;
  frames = [];
  for (const run of due) run();
  return due.length > 0;
}

/** The operator's own act; a press says which one of its click it is (`detail`). */
const act = (own: string, detail: number) => page.dispatchEvent(Object.assign(new Event(own), { detail }));

async function openAt(slideIndex: number | null): Promise<void> {
  const { continueIn } = await import('./today-store');
  await continueIn({ node: { id: 'p1' }, itemId: 'i1', slideIndex } as ContinueCard, true);
}

beforeEach(() => {
  brought = [];
  rowDrawn = false;
  slidesDrawn = 0;
  frames = [];
  now = 0;
  page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', { querySelector: () => (rowDrawn ? row : null) });
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('brings the row once, then the slide as soon as it is drawn, and is over', async () => {
  await openAt(49);
  frame();
  expect(brought).toEqual([]);
  rowDrawn = true;
  frame();
  slidesDrawn = 30;
  frame();
  expect(brought).toEqual(['row']);
  slidesDrawn = 50;
  frame();
  expect(brought).toEqual(['row', 'slide 50']);
  expect(frame()).toBe(false);
});

it('brings only the slide where it is drawn with its row, and only the row where no slide was up', async () => {
  rowDrawn = true;
  slidesDrawn = 30;
  await openAt(1);
  frame();
  expect(brought).toEqual(['slide 2']);
  expect(frame()).toBe(false);
  await openAt(null);
  frame();
  expect(brought).toEqual(['slide 2', 'row']);
  expect(frame()).toBe(false);
});

it.each(['wheel', 'mousedown', 'touchstart', 'keydown'])(
  'leaves the list to the operator from their own %s on',
  async (own) => {
    rowDrawn = true;
    await openAt(49);
    frame();
    act(own, own === 'mousedown' ? 1 : 0);
    slidesDrawn = 60;
    frame();
    expect(brought).toEqual(['row']);
    expect(frame()).toBe(false);
  },
);

it('goes on after the second press of a double click on the card', async () => {
  rowDrawn = true;
  await openAt(49);
  frame();
  act('mousedown', 2);
  slidesDrawn = 60;
  frame();
  expect(brought).toEqual(['row', 'slide 50']);
});

it('stops looking for a slide that never comes (a folded deck keeps to its row)', async () => {
  rowDrawn = true;
  await openAt(49);
  frame();
  now = 2001;
  frame();
  expect(brought).toEqual(['row']);
  expect(frame()).toBe(false);
});

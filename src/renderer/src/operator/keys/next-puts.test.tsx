import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EngineCommand } from '../../../../shared/engine/commands';
import { initialEngineState, type EngineState } from '../../../../shared/engine/state';
import type * as EngineStore from '../../engine/engine-store';
import { useEngine } from '../../engine/engine-store';
import type * as LibraryStore from '../../library/list/library-store';
import { useLibrary } from '../../library/list/library-store';
import type * as Actions from '../actions';
import type * as ModeStore from '../top-bar/mode-store';
import { useMode } from '../top-bar/mode-store';
import { goLive, runAction, runSimpleAction, useGoing31, useNotice } from '../actions';
import { fromNextKey, isNextRow } from '../../playlists/rows/next-row';
import { NEXT_STARTS, NextBack, NOTHING_NEXT } from './NextBack';
import { useNextRowKey31 } from './next-puts';

/*
 * Up next under LIVE is a promise: what it shows is what Next puts up. Until alpha.31 it always showed what follows
 * the live slide, while Pro Mode's Next starts what is open in the middle when that is not what is live. Each case asks
 * both: the command Next really sends, and what Up next shows before it is pressed. Placeholder words only.
 */

const { now } = vi.hoisted(() => ({
  now: <T extends { getState: () => unknown }>(hook: T) =>
    Object.assign(
      (selector: (state: ReturnType<T['getState']>) => unknown) => selector(hook.getState() as never),
      hook,
    ),
}));
vi.mock('../actions', async (original) => {
  const actual = await original<typeof Actions>();
  return { ...actual, useGoing31: now(actual.useGoing31) };
});
vi.mock('../../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStore>();
  return { ...actual, useEngine: now(actual.useEngine) };
});
vi.mock('../../library/list/library-store', async (original) => {
  const actual = await original<typeof LibraryStore>();
  return { ...actual, useLibrary: now(actual.useLibrary) };
});
vi.mock('../top-bar/mode-store', async (original) => {
  const actual = await original<typeof ModeStore>();
  return { ...actual, useMode: now(actual.useMode) };
});

// A video's still and a camera's picture are the window's alone.
vi.mock('../../render/video/MediaStill', () => ({ MediaStill: () => null }));
vi.mock('../../video-inputs/InputPicture', () => ({ InputPicture: () => null, useSmallPicture: () => null }));

const global = globalThis as { window?: unknown };
let previous: unknown;
let sent: EngineCommand[] = [];
beforeEach(() => {
  previous = global.window;
  sent = [];
  const dispatch = (command: EngineCommand) => {
    sent.push(command);
    return Promise.resolve({ ok: true, rev: 0 });
  };
  global.window = { drashti: { engine: { dispatch } } };
  useMode.setState({ mode: 'pro' });
  useLibrary.setState({
    presentations: [
      { id: 'a', name: 'Placeholder A' },
      { id: 'b', name: 'Placeholder B' },
    ] as never,
  });
});
afterEach(() => {
  global.window = previous;
  useEngine.setState({ state: null });
  useLibrary.setState({ presentations: [], selectedId: null, doc: null, item: null, unreadId: null });
  useNotice.setState({ text: null });
  useMode.setState({ mode: null });
});

const slide = (id: string) => ({ id, width: 1920, height: 1080, background: null, elements: [] });
const info = (id: string, cues: unknown[] = []) => ({ id, slide: slide(id), cues, notes: '' });
const docOf = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  name: `Placeholder ${id.toUpperCase()}`,
  groups: [
    { id: 'verse', name: 'Verse', color: null, slides: [info(`${id}-verse`), info(`${id}-verse-2`)] },
    { id: 'chorus', name: 'Chorus', color: null, slides: [info(`${id}-chorus`)] },
  ],
  arrangements: [{ id: 'chorus-first', name: 'Chorus first', groupIds: ['chorus', 'verse'] }],
  selectedArrangementId: null,
  ...more,
});
/** Presentation A live at its first slide (from the playlist's row `playing`, when one is given); its second is next. */
function liveA(playing: string | null = null): void {
  const state = initialEngineState();
  useEngine.setState({
    rev: 0,
    state: {
      ...state,
      live: {
        ...state.live,
        presentationId: 'a',
        slideIndex: 0,
        playlist: playing === null ? null : { playlistId: 'l', itemId: playing },
      },
      layers: {
        ...state.layers,
        slide: { slide: slide('a-verse'), presentationId: 'a', slideIndex: 0 } as never,
      },
      next: {
        kind: 'slide',
        presentationId: 'a',
        slideIndex: 1,
        slide: slide('a-verse-2'),
        background: null,
        itemId: null,
        notes: '',
      },
    } as unknown as EngineState,
  });
}
const open = (id: string, item: Record<string, unknown> | null = null, more: Record<string, unknown> = {}) =>
  useLibrary.setState({
    selectedId: id,
    doc: docOf(id, more) as never,
    item: item && ({ playlistId: 'l', label: 'Placeholder row', ...item } as never),
  });

const markup = () =>
  renderToStaticMarkup(createElement(NextBack, { platform: 'darwin', run: () => undefined }));
const tagOf = (html: string, id: string) =>
  new RegExp(`<[a-z]+ [^>]*data-testid="${id}"[^>]*>`, 'u').exec(html)?.[0] ?? '';
const upNext = (html = markup()) => / aria-label="Next up: ([^"]*)"/u.exec(tagOf(html, 'next-up'))?.[1];
async function pressed(): Promise<EngineCommand | undefined> {
  await runAction('next', { openScreens: () => undefined, showKeys: () => undefined });
  return sent.at(-1);
}

it('what is open is what is live: Next goes along it, and Up next shows its next slide', async () => {
  liveA();
  open('a');
  expect(upNext()).toBe('Placeholder A, slide 2');
  expect(await pressed()).toEqual({ type: 'next' });
});

it('another presentation opened in the middle: Next starts it, and Up next shows its first slide', async () => {
  liveA();
  open('b');
  expect(upNext()).toBe('Placeholder B, slide 1');
  expect(await pressed()).toMatchObject({
    type: 'goLive',
    presentationId: 'b',
    slideIndex: 0,
    arrangementId: null,
  });
});

/* Until alpha.31 the press moved A on to its slide 2, in the hall, with B chosen in the middle. */
it('another presentation chosen and still being read: Next leaves the show and says so; read, it starts it', async () => {
  liveA();
  open('b');
  useLibrary.setState({ doc: docOf('a') as never });
  expect(await pressed()).toBeUndefined();
  expect(useNotice.getState().text).toBe('Still opening “Placeholder B”. Press Next again in a moment.');
  // As the first one is opened, with nothing read before it.
  useLibrary.setState({ doc: null });
  expect(await pressed()).toBeUndefined();
  useLibrary.setState({ doc: docOf('b') as never });
  expect(await pressed()).toMatchObject({ type: 'goLive', presentationId: 'b', slideIndex: 0 });
  expect(useNotice.getState().text).toBeNull();
});

it('one that could not be read: Next leaves the show and says so, and Up next promises nothing', async () => {
  liveA();
  open('b');
  useLibrary.setState({ doc: null, unreadId: 'b' });
  expect(upNext()).toBe(NOTHING_NEXT);
  expect(await pressed()).toBeUndefined();
  expect(useNotice.getState().text).toBe(
    'Drashti couldn’t open “Placeholder B”, so Next did nothing. Choose what goes up next.',
  );
  // The live one itself, its slides read again and not here: Next goes along it, as ever.
  open('a');
  useLibrary.setState({ doc: null, unreadId: 'a' });
  expect(upNext()).toBe('Placeholder A, slide 2');
  expect(await pressed()).toEqual({ type: 'next' });
  // Simple Mode's Next goes on from what is live, whatever is open.
  useMode.setState({ mode: 'simple' });
  open('b');
  useLibrary.setState({ doc: null, unreadId: 'b' });
  expect(upNext()).toBe('Placeholder A, slide 2');
});

it('its first slide is the first in the order it plays, with what its cue puts behind it', async () => {
  const cue = {
    kind: 'background',
    name: 'Placeholder lake.mp4',
    missing: true,
    unplayable: null,
    background: { kind: 'media', mediaId: 'm', media: 'video', fit: 'fill' },
  };
  liveA();
  const groups = docOf('b').groups.map((g) =>
    g.id === 'chorus' ? { ...g, slides: [info('b-chorus', [cue])] } : g,
  );
  open('b', null, { selectedArrangementId: 'chorus-first', groups });
  expect(upNext()).toBe(
    'Placeholder B, slide 1, over the file “Placeholder lake.mp4”, which is missing: the background stays as it is',
  );
  expect(await pressed()).toMatchObject({
    type: 'goLive',
    presentationId: 'b',
    arrangementId: 'chorus-first',
  });
});

it('another row of the playlist opened while one is live: Next starts that row, and Up next shows it', async () => {
  const rows: [Record<string, unknown>, string][] = [
    [
      {
        id: 'r2',
        kind: 'presentation',
        presentationId: 'b',
        presentationName: 'Placeholder B',
        order: { mode: 'presentation' },
      },
      'Placeholder B, slide 1',
    ],
    [
      { id: 'r3', kind: 'media', mediaId: 'm', media: 'image', label: 'Placeholder picture' },
      'Picture: Placeholder picture',
    ],
    [
      { id: 'r4', kind: 'media', mediaId: 'n', media: 'video', label: 'Placeholder clip' },
      'Video: Placeholder clip',
    ],
    [{ id: 'r5', kind: 'input', name: 'Placeholder camera' }, 'Video input: Placeholder camera'],
  ];
  for (const [row, words] of rows) {
    liveA('r1');
    open('b', row);
    expect(upNext(), words).toBe(words);
    expect(await pressed(), words).toEqual({ type: 'playItem', playlistId: 'l', itemId: row['id'] });
  }
});

it('a row whose slides are not here yet says that Next starts it, never the live one’s next slide', async () => {
  liveA('r1');
  open('a', {
    id: 'r2',
    kind: 'presentation',
    presentationId: 'b',
    presentationName: 'Placeholder B',
    order: { mode: 'all' },
  });
  expect(upNext()).toBe(NEXT_STARTS);
  expect(await pressed()).toEqual({ type: 'playItem', playlistId: 'l', itemId: 'r2' });
});

it('the live row itself, or a heading: Next goes on from what is live, and Up next shows that', async () => {
  for (const row of [
    {
      id: 'r1',
      kind: 'presentation',
      presentationId: 'a',
      presentationName: 'Placeholder A',
      order: { mode: 'all' },
    },
    { id: 'h', kind: 'header', color: null },
  ]) {
    liveA('r1');
    open('a', row);
    expect(upNext(), row.kind).toBe('Placeholder A, slide 2');
    expect(await pressed(), row.kind).toEqual({ type: 'next' });
  }
});

it('Simple Mode: Next goes on from what is live, whatever is open, and Up next shows that', async () => {
  useMode.setState({ mode: 'simple' });
  liveA();
  open('b');
  expect(upNext()).toBe('Placeholder A, slide 2');
  await runSimpleAction('next', () => Promise.resolve());
  expect(sent.at(-1)).toEqual({ type: 'next' });
});

it('with nothing up and nothing next, its words are as they were; and what it shows never changes its size', () => {
  useEngine.setState({ state: initialEngineState() });
  open('b');
  expect(upNext()).toBe(NEXT_STARTS);
  liveA();
  const drawn = ['a', 'b'].map((id) => {
    open(id);
    const html = markup();
    return ['up-next', 'next-up', 'up-next-words', 'show-back', 'show-next'].map(
      (part) => / class="([^"]*)"/u.exec(tagOf(html, part))?.[1],
    );
  });
  expect(drawn[0]?.every(Boolean)).toBe(true);
  expect(drawn[1]).toEqual(drawn[0]);
});

it('the row marked NEXT in the middle is the one Up next shows: never the live one’s next while Next starts another', () => {
  let key: string | null = null;
  const Reads = () => {
    key = useNextRowKey31();
    return null;
  };
  /** The rows marked, of the live row's (r1, presentation A), the opened row's (r2, B) and B's own in the library. */
  const marked = () => {
    renderToStaticMarkup(createElement(Reads));
    const at = fromNextKey(key);
    return (
      [
        ['r1', 'a'],
        ['r2', 'b'],
        [null, 'b'],
      ] as const
    ).flatMap(([itemId, presentationId]) =>
      ['verse', 'verse-2', 'chorus'].flatMap((slide, position) =>
        isNextRow(at, {
          presentationId,
          itemId,
          arrangementId: null,
          position,
          slideId: `${presentationId}-${slide}`,
        })
          ? [`${String(itemId)} ${String(position + 1)}`]
          : [],
      ),
    );
  };
  const row = {
    id: 'r2',
    kind: 'presentation',
    presentationId: 'b',
    presentationName: 'Placeholder B',
    order: { mode: 'all' },
  };
  liveA('r1');
  open('a', { ...row, id: 'r1', presentationId: 'a' });
  expect(marked(), 'the live row open').toEqual(['r1 2']);
  open('b', row);
  expect(marked(), 'another row open').toEqual(['r2 1']);
  open('b');
  expect(marked(), 'another presentation open').toEqual(['null 1']);
  open('b', { id: 'r3', kind: 'media', mediaId: 'm', media: 'image' });
  expect(marked(), 'a picture’s row open').toEqual([]);
  open('b');
  useLibrary.setState({ doc: null, unreadId: 'b' });
  expect(marked(), 'one that could not be read').toEqual([]);
  useLibrary.setState({ unreadId: null });
  useMode.setState({ mode: 'simple' });
  open('b', row);
  expect(marked(), 'Simple Mode').toEqual(['r1 2']);
});

it('a click on another row’s slide opens that row before it is up: Up next holds, never flashing its first slide', async () => {
  const row = {
    id: 'r2',
    kind: 'presentation',
    presentationId: 'b',
    presentationName: 'Placeholder B',
    order: { mode: 'all' },
  };
  liveA('r1');
  open('a', { ...row, id: 'r1', presentationId: 'a' });
  let answer = (): void => undefined;
  const dispatch = () =>
    new Promise((done) => {
      answer = () => {
        done({ ok: false, message: 'Placeholder' });
      };
    });
  global.window = { drashti: { engine: { dispatch } } };
  // As clickSlideRow does it (playlists/rows/one-click.ts).
  const going = goLive('b', 1, null, { playlistId: 'l', itemId: 'r2' });
  open('b', row);
  expect(useGoing31.getState().going?.asked.presentationId).toBe('b');
  expect(upNext(), 'sent, not up yet').toBe('Placeholder A, slide 2');
  // Up, before the answer is here: at once the next of what is live.
  const { state } = useEngine.getState();
  if (state?.next?.kind !== 'slide') throw new Error('no state');
  const live = {
    ...state.live,
    presentationId: 'b',
    slideIndex: 1,
    playlist: { playlistId: 'l', itemId: 'r2' },
  };
  useEngine.setState({
    state: { ...state, live, next: { ...state.next, presentationId: 'b', slideIndex: 2 } },
  });
  expect(upNext(), 'up').toBe('Placeholder B, slide 3');
  // Refused instead: the row stays open and Next starts it, so Up next shows it.
  useEngine.setState({ state });
  answer();
  await going;
  expect(upNext(), 'refused').toBe('Placeholder B, slide 1');
});

it('a picture or a video up by itself: Next starts what is open, and Up next shows it', async () => {
  const state = initialEngineState();
  const background = { kind: 'media', mediaId: 'm', media: 'image', fit: 'fill' };
  useEngine.setState({ state: { ...state, layers: { ...state.layers, background: background as never } } });
  open('b');
  expect(upNext()).toBe('Placeholder B, slide 1');
  expect(await pressed()).toMatchObject({ type: 'goLive', presentationId: 'b', slideIndex: 0 });
});

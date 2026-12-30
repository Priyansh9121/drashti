import { beforeEach, describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../../../shared/engine/commands';
import { initialEngineState, type PlaylistCursor } from '../../../../shared/engine/state';
import type { PlaylistItemInfo, PlaylistNode } from '../../../../shared/playlists/playlists';
import { useEngine } from '../../engine/engine-store';
import { selectPresentation, showItem, useLibrary } from '../../library/list/library-store';
import { runAction, runSimpleAction } from '../../operator/actions';
import { chooseLive, usePlaylists, watchPlaylists } from '../panel/playlist-store';

/*
 * One helper takes a row out of the playlist while another plays it (alpha.31, the crowd test). The middle let the row
 * go, live as it was, and with it the show: the next press of Next went on to the row after it, and the one after that
 * started the presentation last chosen from its first slide, in the hall. The middle keeps the row until the show moves
 * on, and then follows it. The main process is stood in for by a fake. Placeholder names only.
 */

const node = {
  id: 'P',
  name: 'Placeholder Sunday',
  isFolder: false,
  kind: 'normal',
} as unknown as PlaylistNode;
const row = (id: string, media = false) =>
  (media
    ? { id, kind: 'media', label: `Placeholder ${id}`, mediaId: `m-${id}`, media: 'image' }
    : {
        id,
        kind: 'presentation',
        label: `Placeholder ${id}`,
        presentationId: `p-${id}`,
        presentationName: `Placeholder ${id}`,
        order: { mode: 'all' },
      }) as unknown as PlaylistItemInfo;

let rows: PlaylistItemInfo[] = [];
let sent: EngineCommand[] = [];
let changed = (): void => undefined;

const settled = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
const live = (playlist: PlaylistCursor | null, presentationId: string | null) => {
  const state = initialEngineState();
  useEngine.setState({
    state: { ...state, live: { ...state.live, playlist, presentationId, slideIndex: 0 } },
  });
  return settled();
};
const at = (itemId: string): PlaylistCursor => ({ playlistId: 'P', itemId });
const taken = (id: string) => {
  rows = rows.filter((r) => r.id !== id);
  changed();
  return settled();
};
const next = async (): Promise<EngineCommand | undefined> => {
  sent = [];
  await runAction('next', { openScreens: () => undefined, showKeys: () => undefined });
  return sent[0];
};
const shown = () => useLibrary.getState().item?.id ?? null;

beforeEach(async () => {
  rows = [row('a'), row('b', true), row('c'), row('d')];
  (globalThis as { window?: unknown }).window = {
    drashti: {
      engine: {
        dispatch: (command: EngineCommand) => {
          sent.push(command);
          return Promise.resolve({ ok: true, rev: 0 });
        },
      },
      playlists: {
        onChanged: (heard: () => void) => {
          changed = heard;
        },
        items: () => Promise.resolve(rows),
        tree: () => Promise.resolve([node]),
        templates: () => Promise.resolve([]),
        opened: () => Promise.resolve(null),
      },
      library: {
        getPresentation: (id: string) =>
          Promise.resolve({
            id,
            name: id,
            groups: [
              { id: 'g', name: 'Verse', color: null, slides: [{ id: `${id}-1`, slide: {}, cues: [] }] },
            ],
            arrangements: [],
            selectedArrangementId: null,
          }),
      },
    },
  };
  usePlaylists.setState({ openId: 'P', tree: [node], templates: [], items: rows, folder: '', marked: [] });
  useLibrary.setState({ item: null, selectedId: null, doc: null });
  watchPlaylists();
  await live(at('a'), 'p-a');
  await showItem({ ...row('a'), playlistId: 'P' });
});

describe('the live row taken out of the open playlist by another helper', () => {
  it('Next goes on, and on again: the middle follows the show to the row after it', async () => {
    await taken('a');
    expect(await next(), 'the row taken out is still up').toEqual({ type: 'next' });
    await live(at('c'), 'p-c');
    expect(shown(), 'the middle followed').toBe('c');
    expect(await next(), 'never the one taken out, from its first slide').toEqual({ type: 'next' });
  });

  it('a picture’s row: Next goes on, never to the presentation chosen before it', async () => {
    await live(at('b'), null);
    expect(shown()).toBe('b');
    await taken('b');
    expect(await next()).toEqual({ type: 'next' });
  });

  it('let go once nothing of the playlist is live; and one that is not live is let go at once', async () => {
    await taken('a');
    await live(null, null);
    expect(shown()).toBeNull();
    useLibrary.setState({ item: { ...row('d'), playlistId: 'P' }, selectedId: 'p-d' });
    await taken('d');
    expect(shown()).toBeNull();
  });
});

it('a row put in and played by a phone before the list is read again: the middle follows it', async () => {
  rows = [...rows, row('new')];
  await live(at('new'), 'p-new');
  expect(shown()).toBe('new');
  expect(await next()).toEqual({ type: 'next' });
});

// Simple Mode's Next goes on with the show whatever is open, and Pro Mode's starts what is open: a row chosen before
// Simple Mode came was still the chosen one as it went, and Next put its first slide up in the hall (alpha.31).
describe('as Simple Mode goes, what is live is what is chosen', () => {
  const chosen = async (id: string) => {
    await showItem({ ...row(id), playlistId: 'P' });
    expect(await next(), 'until then').toEqual({ type: 'playItem', playlistId: 'P', itemId: id });
  };

  it('Next goes on from the live row, at once and once its slides are read', async () => {
    await chosen('d');
    chooseLive();
    expect(await next(), 'pressed at once').toEqual({ type: 'next' });
    await settled();
    expect(shown()).toBe('a');
    expect(usePlaylists.getState().marked).toEqual(['a']);
    expect(await next()).toEqual({ type: 'next' });
    // It is followed again.
    await live(at('b'), null);
    expect(shown()).toBe('b');
  });

  it('in another playlist: that one opens; from the library, or a row gone meanwhile: Next goes on too', async () => {
    usePlaylists.setState({ openId: 'Q', items: [] });
    await showItem({ ...row('x'), playlistId: 'Q' });
    chooseLive();
    await settled();
    expect([usePlaylists.getState().openId, shown()]).toEqual(['P', 'a']);

    await live(null, 'p-library');
    await chosen('d');
    chooseLive();
    expect(await next()).toEqual({ type: 'next' });
    await settled();
    expect([shown(), useLibrary.getState().selectedId]).toEqual([null, 'p-library']);

    await live(at('gone'), null);
    await chosen('d');
    chooseLive();
    await settled();
    expect(await next()).toEqual({ type: 'next' });
  });

  it('with nothing live, or the live row chosen already, nothing is chosen again', async () => {
    const was = useLibrary.getState();
    chooseLive();
    await settled();
    expect(useLibrary.getState()).toBe(was);
    await live(null, null);
    await showItem({ ...row('d'), playlistId: 'P' });
    chooseLive();
    await settled();
    expect(shown()).toBe('d');
  });
});

// Drashti started again after a stop, or the window opened again, in the middle of the show (a33): the library's first
// presentation was the one open, though another was live from the library, and Next put its first slide up in the hall.
describe('as the window opens on a show that is going, what is live is what is chosen', () => {
  const opensOn = async (playlist: PlaylistCursor | null, presentationId: string | null) => {
    useEngine.setState({ state: null });
    useLibrary.setState({ item: null });
    await selectPresentation('p-first');
    const heard = live(playlist, presentationId);
    expect(await next(), 'pressed at once').toEqual({ type: 'next' });
    await heard;
    await settled();
    expect(await next(), 'once its slides are read').toEqual({ type: 'next' });
  };

  it('a presentation up from the library', async () => {
    await opensOn(null, 'p-library');
    expect([shown(), useLibrary.getState().selectedId]).toEqual([null, 'p-library']);
  });

  it('a row of a playlist', async () => {
    await opensOn(at('b'), null);
    expect(shown()).toBe('b');
  });

  it('nothing up: what the library opened stays open', async () => {
    useEngine.setState({ state: null });
    useLibrary.setState({ item: null });
    await selectPresentation('p-first');
    await live(null, null);
    expect(useLibrary.getState().selectedId).toBe('p-first');
    expect(await next(), 'Next starts what is open, as ever').toMatchObject({
      type: 'goLive',
      presentationId: 'p-first',
      slideIndex: 0,
    });
  });

  it('only a video up from the library, no slide: what the library opened stays open', async () => {
    useEngine.setState({ state: null });
    useLibrary.setState({ item: null });
    await selectPresentation('p-first');
    const state = initialEngineState();
    const background = { mediaId: 'm-film' } as unknown as typeof state.layers.background;
    useEngine.setState({ state: { ...state, layers: { ...state.layers, background } } });
    await settled();
    expect(useLibrary.getState().selectedId).toBe('p-first');
  });

  it('what is live not known yet: Next starts nothing over it', async () => {
    useEngine.setState({ state: null });
    useLibrary.setState({ item: null });
    await selectPresentation('p-first');
    expect(await next()).toBeUndefined();
  });

  it('nor does Simple Mode’s Next start its playlist over it; known, and nothing up, it starts it', async () => {
    let starts = 0;
    const press = () =>
      runSimpleAction('next', () => {
        starts++;
        return Promise.resolve();
      });
    useEngine.setState({ state: null });
    sent = [];
    await press();
    expect([starts, sent]).toEqual([0, []]);
    await live(null, null);
    await press();
    expect([starts, sent]).toEqual([1, []]);
  });
});

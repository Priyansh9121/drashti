import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  MediaSummary,
  NewItem,
  PlaylistItemInfo,
  PlaylistNode,
} from '../../../../shared/playlists/playlists';
import type * as ImportStore from '../../library/import/import-store';
import type { ImportDestination } from '../../library/import/import-store';
import { useUndo } from '../../library/undo/undo';
import {
  addLibraryVideos,
  importNewVideos,
  libraryVideos,
  pickNewVideos,
  takesVideos,
  videoPlace,
} from './add-video';
import { AddVideoChoices } from './AddVideoDialog';
import { usePlaylists } from '../panel/playlist-store';

/*
 * Add a video… (the owner's review, 8 Dec 2026, item 6): a video into the playlist open now, BOTH ways the owner
 * confirmed, an existing Library video, or a new video file imported. The destination is the playlist it was opened
 * for, captured then: never a question about another playlist. It goes after the chosen item, else at the end (shown a
 * folder at a time, the end of the folder shown), as the Library's Add to playlist does. A smart playlist takes it as a
 * row of its own, never copying it into the folder it follows; Repeat Slides (pictures and slides only) and templates
 * (never played) have no Add a video…. The main process is stood in for by a fake. Placeholder names only.
 */

const imports = vi.hoisted(() => ({
  calls: [] as { paths: string[]; destination: ImportDestination | null | undefined }[],
}));

vi.mock('../../library/import/import-store', async (importOriginal) => {
  const real = await importOriginal<typeof ImportStore>();
  return {
    ...real,
    importPaths: (paths: string[], _options: unknown, destination?: ImportDestination | null) => {
      imports.calls.push({ paths, destination });
      return Promise.resolve(null);
    },
  };
});

const media = (
  id: string,
  name: string,
  kind: MediaSummary['kind'],
  over: Partial<MediaSummary> = {},
): MediaSummary => ({
  id,
  name,
  kind,
  missing: false,
  unplayable: null,
  format: null,
  convertedTo: null,
  ...over,
});

const row = (id: string, mediaId: string): PlaylistItemInfo => ({
  id,
  kind: 'media',
  label: `Placeholder ${id}`,
  mediaId,
  media: 'video',
  missing: false,
  unplayable: null,
  timers: [],
});

const node = (over: Partial<PlaylistNode> = {}): PlaylistNode => ({
  id: 'P',
  name: 'Placeholder Sunday',
  isFolder: false,
  kind: 'normal',
  parentId: null,
  itemCount: 0,
  placeholders: 0,
  imported: false,
  template: false,
  ...over,
});

let stored: PlaylistItemInfo[] = [];
const added: { playlistId: string; at: number | null; items: NewItem[] }[] = [];
const picked: string[] = [];
let pickAnswer: string[] = [];

beforeEach(() => {
  stored = [row('a', 'm-a'), row('b', 'm-b')];
  added.length = 0;
  picked.length = 0;
  pickAnswer = [];
  imports.calls.length = 0;
  (globalThis as { window?: unknown }).window = {
    drashti: {
      playlists: {
        addItems: (playlistId: string, at: number | null, items: NewItem[]) => {
          added.push({ playlistId, at, items });
          const ids = items.map((_, n) => `new-${String(added.length)}-${String(n)}`);
          if (playlistId === 'P')
            stored.splice(
              at ?? stored.length,
              0,
              ...items.map((item, n) =>
                row(ids[n] ?? '', item.kind === 'media' ? item.mediaId : `header ${String(n)}`),
              ),
            );
          return Promise.resolve({ ok: true, ids });
        },
        items: () => Promise.resolve([...stored]),
        tree: () => Promise.resolve([node(), node({ id: 'Q', name: 'Placeholder Youth' })]),
        templates: () => Promise.resolve([]),
        opened: () => Promise.resolve(null),
      },
      library: {
        pickImportPaths: (kind: string) => {
          picked.push(kind);
          return Promise.resolve(pickAnswer);
        },
      },
    },
  };
  usePlaylists.setState({
    openId: 'P',
    tree: [node(), node({ id: 'Q', name: 'Placeholder Youth' })],
    templates: [],
    items: [...stored],
    marked: [],
    anchorId: null,
    folder: '',
    problem: null,
  });
  useUndo.setState({ stack: [] });
});

describe('the Library’s videos Add a video… offers', () => {
  const library = [
    media('m-3', 'Placeholder zebra.mp4', 'video'),
    media('m-1', 'Placeholder Arati.mov', 'video', { missing: true }),
    media('m-2', 'Placeholder darshan.png', 'image'),
    media('m-4', 'Placeholder katha.mp4', 'video', { unplayable: 'ProRes' }),
    media('m-5', 'Placeholder tone.wav', 'audio'),
  ];

  it('lists videos only, by name, saying which are missing, cannot play or are here already', () => {
    expect(libraryVideos(library, '', new Set(['m-3']))).toEqual([
      { id: 'm-1', name: 'Placeholder Arati.mov', note: 'file missing' },
      { id: 'm-4', name: 'Placeholder katha.mp4', note: 'Drashti cannot play it (ProRes)' },
      { id: 'm-3', name: 'Placeholder zebra.mp4', note: 'already in this playlist' },
    ]);
  });

  it('finds them by any part of the name, in any case', () => {
    expect(libraryVideos(library, '  KATHA ', new Set()).map((v) => v.id)).toEqual(['m-4']);
    expect(libraryVideos(library, 'darshan', new Set())).toEqual([]);
  });
});

describe('which playlists take Add a video…', () => {
  it('a playlist, a smart one and a playlist made from a folder do; Repeat Slides, a template and a folder do not', () => {
    expect(takesVideos(node())).toBe(true);
    expect(takesVideos(node({ kind: 'smart' }))).toBe(true);
    expect(takesVideos(node({ kind: 'repeat' }))).toBe(false);
    expect(takesVideos(node({ template: true }))).toBe(false);
    expect(takesVideos(node({ isFolder: true }))).toBe(false);
    expect(takesVideos(undefined)).toBe(false);
  });
});

describe('From the Library', () => {
  it('adds the chosen videos at the end of the playlist it was opened for, with one Undo', async () => {
    expect(videoPlace('P')).toEqual({ at: null, header: null, words: 'at the end of the playlist' });
    const ids = await addLibraryVideos('P', ['m-x', 'm-y']);
    expect(ids).toHaveLength(2);
    expect(added).toEqual([
      {
        playlistId: 'P',
        at: null,
        items: [
          { kind: 'media', mediaId: 'm-x' },
          { kind: 'media', mediaId: 'm-y' },
        ],
      },
    ]);
    expect(useUndo.getState().stack.at(-1)?.text).toBe('Added 2 items to “Placeholder Sunday”');
  });

  it('puts them after the chosen item, as Add to playlist does', async () => {
    usePlaylists.setState({ marked: ['a'] });
    expect(videoPlace('P')).toEqual({ at: 1, header: null, words: 'after the chosen item' });
    await addLibraryVideos('P', ['m-x']);
    expect(added[0]).toMatchObject({ playlistId: 'P', at: 1 });
  });

  it('adds nothing when nothing is chosen', async () => {
    expect(await addLibraryVideos('P', [])).toEqual([]);
    expect(added).toEqual([]);
  });
});

describe('Import a new video file…', () => {
  it('asks the system dialog for videos only', async () => {
    pickAnswer = ['/placeholder/new.mp4'];
    expect(await pickNewVideos()).toEqual(['/placeholder/new.mp4']);
    expect(picked).toEqual(['videos']);
  });

  it('imports what was picked into the playlist captured when it was asked, even if another opens meanwhile', async () => {
    await importNewVideos('P', ['/placeholder/new.mp4']);
    expect(imports.calls.map((c) => c.paths)).toEqual([['/placeholder/new.mp4']]);
    usePlaylists.setState({ openId: 'Q', items: [] });
    await imports.calls[0]?.destination?.([{ kind: 'media', mediaId: 'm-new' }]);
    expect(added).toEqual([{ playlistId: 'P', at: null, items: [{ kind: 'media', mediaId: 'm-new' }] }]);
  });

  it('imports nothing when the dialog was cancelled', async () => {
    await importNewVideos('P', []);
    expect(imports.calls).toEqual([]);
  });
});

describe('the dialog’s two choices', () => {
  const choices = (over: Partial<Parameters<typeof AddVideoChoices>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(AddVideoChoices, {
        kind: 'normal',
        loaded: true,
        anyVideos: true,
        videos: [
          { id: 'm-1', name: 'Placeholder Arati.mov', note: null },
          { id: 'm-3', name: 'Placeholder zebra.mp4', note: 'already in this playlist' },
        ],
        chosen: ['m-3'],
        query: '',
        onQuery: () => undefined,
        onToggle: () => undefined,
        onImport: () => undefined,
        ...over,
      }),
    );

  it('shows both: the Library’s videos to tick, and Import a new video file…', () => {
    const html = choices();
    expect(html).toContain('From the Library');
    expect(html).toContain('data-testid="add-video-list"');
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).toContain('Placeholder Arati.mov');
    expect(html).toContain('already in this playlist');
    expect(html).toMatch(
      /<input[^>]*type="checkbox"[^>]*checked=""[^>]*data-media-id="m-3"|data-media-id="m-3"[^>]*checked=""/,
    );
    expect(html).toContain('A new video file');
    expect(html).toContain('data-testid="add-video-import"');
    expect(html).toContain('Import a new video file…');
    expect(html).not.toContain('data-testid="add-video-smart"');
  });

  it('opens with the rows that are seen of a long list, not all 400 of the Library at once', () => {
    const videos = Array.from({ length: 400 }, (_, n) => ({
      id: `m-${String(n)}`,
      name: `Placeholder ${String(n)}.mp4`,
      note: null,
    }));
    expect(choices({ videos }).match(/type="checkbox"/g)).toHaveLength(30);
  });

  it('says a smart playlist takes it as its own row, never copying it into the folder it follows', () => {
    expect(choices({ kind: 'smart' })).toContain('data-testid="add-video-smart"');
    expect(choices({ kind: 'smart' })).toContain('not copied into that folder');
  });

  it('says when the Library has no videos yet, or none by that name', () => {
    expect(choices({ videos: [], anyVideos: false })).toContain('The Library has no videos yet');
    expect(choices({ videos: [], query: 'zz' })).toContain('No video in the Library has “zz” in its name');
  });
});

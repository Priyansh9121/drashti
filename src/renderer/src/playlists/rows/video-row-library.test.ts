import { beforeEach, describe, expect, it } from 'vitest';
import type { MediaUsage } from '../../../../shared/video-and-sound/media-removal';
import { NOT_USED } from '../../../../shared/video-and-sound/media-removal';
import type { PlaylistItemInfo, PlaylistNode } from '../../../../shared/playlists/playlists';
import { useEngine } from '../../engine/engine-store';
import { undoRemoval, useUndo } from '../../library/undo/undo';
import { useMode } from '../../operator/top-bar/mode-store';
import { confirmRemoveItems, requestRemoveMarkedItems, usePlaylists } from '../panel/playlist-store';
import { planRowRemoval } from './row-removal';

/*
 * Deleting a VIDEO row from a playlist takes that video out of the Library too (the owner's review, 8 Dec 2026, item 5,
 * as the owner clarified it: the row, not a whole playlist). The Library's own delete does it (media.remove: Drashti's
 * own copy, never the owner's file), with its safeguards: a video used anywhere else (another playlist, another row
 * here, slides, music, a wallpaper, a stage layout) stays in the Library and only its row leaves, saying why; one on
 * the screens is asked about first. One Undo brings back the rows and the Library entry. Pro Mode only (Simple Mode
 * cannot delete from the Library), never a template's rows. Pictures, sounds and other rows leave this playlist only, as
 * before. The main process is stood in for by a fake. Placeholder names only.
 */

const video = (id: string, mediaId = `m-${id}`): PlaylistItemInfo => ({
  id,
  kind: 'media',
  label: `Placeholder ${id}`,
  mediaId,
  media: 'video',
  missing: false,
  unplayable: null,
  timers: [],
});
const picture = (id: string): PlaylistItemInfo => ({ ...video(id), media: 'image' }) as PlaylistItemInfo;

const used = (over: Partial<MediaUsage> = {}): MediaUsage => ({
  ...NOT_USED,
  playlists: { names: ['Placeholder Sunday'], count: 1 },
  ...over,
});

describe('which rows take their video out of the Library', () => {
  const all = [video('a'), video('b'), picture('c'), video('d', 'm-a')];
  it('a video used only by the rows being deleted leaves the Library, its rows with it', () => {
    const plan = planRowRemoval([video('b')], all, new Map([['m-b', used()]]), 'Placeholder Sunday');
    expect(plan).toMatchObject({
      rows: [],
      library: [{ mediaId: 'm-b', name: 'Placeholder b', rows: ['b'] }],
    });
    expect(plan.kept).toEqual([]);
  });

  it('a picture’s row leaves this playlist only', () => {
    const plan = planRowRemoval([picture('c')], all, new Map(), 'Placeholder Sunday');
    expect(plan).toMatchObject({ rows: ['c'], library: [], kept: [] });
  });

  it('a video in another playlist stays in the Library, saying where', () => {
    const usage = used({ playlists: { names: ['Placeholder Sunday', 'Placeholder Youth'], count: 2 } });
    const plan = planRowRemoval([video('b')], all, new Map([['m-b', usage]]), 'Placeholder Sunday');
    expect(plan.rows).toEqual(['b']);
    expect(plan.library).toEqual([]);
    expect(plan.kept).toEqual([
      { mediaId: 'm-b', name: 'Placeholder b', why: 'it is also in the playlist “Placeholder Youth”' },
    ]);
  });

  it('a video another row of this playlist still uses stays; with both rows deleted it leaves', () => {
    const usage = new Map([['m-a', used()]]);
    const one = planRowRemoval([video('a')], all, usage, 'Placeholder Sunday');
    expect(one.rows).toEqual(['a']);
    expect(one.kept[0]?.why).toBe('another row of this playlist uses it');
    const both = planRowRemoval([video('a'), video('d', 'm-a')], all, usage, 'Placeholder Sunday');
    expect(both.library).toEqual([{ mediaId: 'm-a', name: 'Placeholder a', rows: ['a', 'd'], live: false }]);
  });

  it('a video in slides, music, a wallpaper or a stage layout stays in the Library', () => {
    const cases: [Partial<MediaUsage>, string][] = [
      [
        { presentations: { names: ['Placeholder Kirtan'], count: 1 } },
        'it is also in the slides of “Placeholder Kirtan”',
      ],
      [
        { music: { names: ['Placeholder Music'], count: 1 } },
        'it is also in the music list “Placeholder Music”',
      ],
      [
        { wallpapers: { names: ['Placeholder Wall'], count: 1 } },
        'it is also in the wallpaper “Placeholder Wall”',
      ],
      [
        { stageLayouts: { names: ['Placeholder Stage'], count: 1 } },
        'it is also the background of a stage layout',
      ],
      [{ themes: { names: ['Placeholder Look'], count: 1 } }, 'it is also the background of a look'],
    ];
    for (const [over, why] of cases) {
      const plan = planRowRemoval([video('b')], all, new Map([['m-b', used(over)]]), 'Placeholder Sunday');
      expect(plan.kept[0]?.why).toBe(why);
      expect(plan.library).toEqual([]);
    }
  });

  it('a video with a trimmed copy in a playlist stays in the Library (that row’s Reset needs it)', () => {
    // rc1 review of item 5: the cut plays on without it, but Reset and a longer trim go back to it.
    const plan = planRowRemoval(
      [video('b')],
      all,
      new Map([['m-b', used({ cuts: { names: ['Placeholder Youth'], count: 1 } })]]),
      'Placeholder Sunday',
    );
    expect(plan.rows).toEqual(['b']);
    expect(plan.library).toEqual([]);
    expect(plan.kept[0]?.why).toBe('a trimmed copy of it is in the playlist “Placeholder Youth”');
  });

  it('a video whose use could not be read stays in the Library', () => {
    const plan = planRowRemoval([video('b')], all, new Map(), 'Placeholder Sunday');
    expect(plan.rows).toEqual(['b']);
    expect(plan.kept[0]?.why).toBe('Drashti could not check where else it is used');
  });

  it('marks a video leaving the Library that is on the screens now', () => {
    const plan = planRowRemoval(
      [video('b')],
      all,
      new Map([['m-b', used({ live: true })]]),
      'Placeholder Sunday',
    );
    expect(plan.library[0]?.live).toBe(true);
  });
});

// ---- the window's Delete on rows, with a fake main process ------------------------------------------------------

let stored: PlaylistItemInfo[] = [];
let taken: string[] = [];
let gone: string[] = [];
let usage: Record<string, MediaUsage> = {};
const calls: string[] = [];
let removeRefusal: string | null = null;
let rowsRefusal: string | null = null;

const node: PlaylistNode = {
  id: 'P',
  name: 'Placeholder Sunday',
  isFolder: false,
  kind: 'normal',
  parentId: null,
  itemCount: 0,
  placeholders: 0,
  imported: false,
  template: false,
};

const shown = () =>
  stored.filter((i) => !taken.includes(i.id) && !(i.kind === 'media' && gone.includes(i.mediaId)));
const left = () => shown().map((i) => i.id);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  stored = [video('a'), video('b'), picture('c')];
  taken = [];
  gone = [];
  calls.length = 0;
  removeRefusal = null;
  rowsRefusal = null;
  usage = { 'm-a': used(), 'm-b': used() };
  (globalThis as { window?: unknown }).window = {
    drashti: {
      playlists: {
        removeItems: (ids: string[]) => {
          calls.push(`removeItems ${ids.join(',')}`);
          if (rowsRefusal !== null) return Promise.resolve({ ok: false, message: rowsRefusal });
          const now = ids.filter((id) => left().includes(id));
          taken.push(...now);
          return Promise.resolve({ ok: true, ids: now });
        },
        restoreItems: (ids: string[]) => {
          calls.push(`restoreItems ${ids.join(',')}`);
          taken = taken.filter((id) => !ids.includes(id));
          return Promise.resolve({ ok: true, ids });
        },
        items: () => Promise.resolve(shown()),
        tree: () => Promise.resolve([node]),
        templates: () => Promise.resolve([]),
        opened: () => Promise.resolve(null),
      },
      media: {
        usage: (ids: string[]) => Promise.resolve(usage[ids[0] ?? ''] ?? NOT_USED),
        remove: (ids: string[]) => {
          calls.push(`media.remove ${ids.join(',')}`);
          if (removeRefusal !== null) return Promise.resolve({ ok: false, message: removeRefusal });
          const now = ids.filter((id) => !gone.includes(id));
          gone.push(...now);
          return Promise.resolve({ ok: true, ids: now });
        },
        restore: (ids: string[]) => {
          calls.push(`media.restore ${ids.join(',')}`);
          gone = gone.filter((id) => !ids.includes(id));
          return Promise.resolve({ ok: true, ids });
        },
      },
      library: { listMedia: () => Promise.resolve([]) },
    },
  };
  usePlaylists.setState({
    openId: 'P',
    tree: [node],
    templates: [],
    items: shown(),
    marked: [],
    anchorId: null,
    folder: '',
    confirmRemoveItems: null,
    problem: null,
  });
  useUndo.setState({ stack: [] });
  useEngine.setState({ state: null });
  useMode.setState({ mode: 'pro' });
});

const undoText = () => useUndo.getState().stack.at(-1)?.text ?? '';

describe('Delete on a video row', () => {
  it('takes a video used only here out of the Library too (its row with it), and one Undo brings both back', async () => {
    usePlaylists.setState({ marked: ['b'] });
    requestRemoveMarkedItems();
    await expect.poll(left).toEqual(['a', 'c']);
    expect(gone).toEqual(['m-b']);
    expect(calls).toEqual(['media.remove m-b']);
    expect(undoText()).toBe('Removed “Placeholder b” from “Placeholder Sunday” and the Library');
    await undoRemoval();
    expect(left()).toEqual(['a', 'b', 'c']);
    expect(gone).toEqual([]);
    expect(calls).toContain('media.restore m-b');
  });

  it('pressed again before Main has said where it is used: taken out once, and its Undo line stays', async () => {
    usePlaylists.setState({ marked: ['b'] });
    requestRemoveMarkedItems();
    requestRemoveMarkedItems();
    await expect.poll(left).toEqual(['a', 'c']);
    for (let i = 0; i < 5; i++) await flush();
    expect(calls).toEqual(['media.remove m-b']);
    expect(useUndo.getState().stack).toHaveLength(1);
    expect(useUndo.getState().line).toBe(true);
  });

  it('keeps a video another playlist uses in the Library, taking only this row out and saying why', async () => {
    usage['m-b'] = used({ playlists: { names: ['Placeholder Sunday', 'Placeholder Youth'], count: 2 } });
    usePlaylists.setState({ marked: ['b'] });
    requestRemoveMarkedItems();
    await expect.poll(left).toEqual(['a', 'c']);
    expect(gone).toEqual([]);
    expect(calls).toEqual(['removeItems b']);
    expect(undoText()).toBe(
      'Removed “Placeholder b” from “Placeholder Sunday” (the Library keeps it: it is also in the playlist “Placeholder Youth”)',
    );
    await undoRemoval();
    expect(left()).toEqual(['a', 'b', 'c']);
  });

  it('deletes rows of both kinds with one Undo: the picture’s row from here only, the video from the Library too', async () => {
    usePlaylists.setState({ marked: ['b', 'c'] });
    requestRemoveMarkedItems();
    await expect.poll(left).toEqual(['a']);
    expect(calls).toEqual(['media.remove m-b', 'removeItems c']);
    expect(useUndo.getState().stack).toHaveLength(1);
    expect(undoText()).toBe(
      'Removed 2 items from “Placeholder Sunday”; “Placeholder b” from the Library too',
    );
    await undoRemoval();
    expect(left()).toEqual(['a', 'b', 'c']);
  });

  it('asks first when the video is on the screens, saying it leaves the Library; nothing goes until Take out', async () => {
    usage['m-b'] = used({ live: true });
    usePlaylists.setState({ marked: ['b'] });
    requestRemoveMarkedItems();
    await expect.poll(() => usePlaylists.getState().confirmRemoveItems).not.toBeNull();
    expect(usePlaylists.getState().confirmRemoveItems).toMatchObject({
      ids: ['b'],
      live: 'Placeholder b',
      library: ['Placeholder b'],
      kept: [],
    });
    expect(left()).toEqual(['a', 'b', 'c']);
    expect(calls).toEqual([]);
    await confirmRemoveItems();
    expect(left()).toEqual(['a', 'c']);
    expect(gone).toEqual(['m-b']);
  });

  it('takes the row out alone when the Library refuses, saying why the Library keeps it', async () => {
    removeRefusal = 'Placeholder refusal.';
    usePlaylists.setState({ marked: ['b'] });
    requestRemoveMarkedItems();
    await expect.poll(left).toEqual(['a', 'c']);
    expect(gone).toEqual([]);
    expect(calls).toEqual(['media.remove m-b', 'removeItems b']);
    expect(undoText()).toBe(
      'Removed “Placeholder b” from “Placeholder Sunday” (the Library keeps it: Placeholder refusal.)',
    );
  });

  it('has the rows out of the list before the Library has answered, and Undo has them back as soon (alpha.33)', async () => {
    let answer = () => undefined as unknown;
    const { media } = window.drashti;
    const remove = media.remove.bind(media);
    media.remove = (ids) =>
      new Promise((resolve) => {
        answer = () => void remove(ids).then(resolve);
      });
    const listed = () => usePlaylists.getState().items.map((i) => i.id);
    usePlaylists.setState({ marked: ['b', 'c'] });
    requestRemoveMarkedItems();
    await flush();
    expect(listed()).toEqual(['a']);
    expect(left()).toEqual(['a', 'b', 'c']);
    const undone = undoRemoval();
    expect(listed()).toEqual(['a', 'b', 'c']);
    answer();
    expect(await undone).toBe(true);
    expect(calls).toEqual(['media.remove m-b', 'removeItems c', 'media.restore m-b', 'restoreItems c']);
    expect(listed()).toEqual(['a', 'b', 'c']);
  });

  it('refused by both, has every row back in its place, chosen, says why and leaves no Undo', async () => {
    [removeRefusal, rowsRefusal] = ['Placeholder refusal.', 'Placeholder reason.'];
    usePlaylists.setState({ marked: ['b', 'c'] });
    requestRemoveMarkedItems();
    await expect.poll(() => usePlaylists.getState().problem).toBe('Placeholder reason.');
    expect(usePlaylists.getState()).toMatchObject({ marked: ['b', 'c'] });
    expect(usePlaylists.getState().items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(useUndo.getState().stack).toEqual([]);
  });

  it('the video gone and the other row refused: that row is back, why is said, and Undo has the video back', async () => {
    rowsRefusal = 'Placeholder reason.';
    usePlaylists.setState({ marked: ['b', 'c'] });
    requestRemoveMarkedItems();
    await expect.poll(() => usePlaylists.getState().problem).toBe('Placeholder reason.');
    expect(usePlaylists.getState().items.map((i) => i.id)).toEqual(['a', 'c']);
    await undoRemoval();
    expect(left()).toEqual(['a', 'b', 'c']);
    expect(usePlaylists.getState().items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('in Simple Mode takes the row out of this playlist only (Simple Mode cannot delete from the Library)', async () => {
    useMode.setState({ mode: 'simple' });
    usePlaylists.setState({ marked: ['b'] });
    requestRemoveMarkedItems();
    await expect.poll(left).toEqual(['a', 'c']);
    await flush();
    expect(calls).toEqual(['removeItems b']);
    expect(gone).toEqual([]);
  });

  it('in a template takes the row out of the template only', async () => {
    usePlaylists.setState({ templates: [{ ...node, template: true }], tree: [], marked: ['b'] });
    requestRemoveMarkedItems();
    await expect.poll(left).toEqual(['a', 'c']);
    await flush();
    expect(calls).toEqual(['removeItems b']);
  });
});

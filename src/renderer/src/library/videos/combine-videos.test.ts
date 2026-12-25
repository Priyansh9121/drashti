import { describe, expect, it, vi } from 'vitest';
import type { FileTarget } from '../../files/file-menu';
import { fileMenuEntries } from '../../files/file-menu';
import type { MediaSummary, PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import {
  addCombineToMenu,
  acceptsCombinedVideo,
  closeCombineVideos,
  combineItems,
  combineJobWords,
  combineDestination,
  combinePlaylistItems,
  combineRequest,
  followCombines,
  leftWords,
  lengthWords,
  moved,
  useCombines,
  useCombineVideos,
  type CombinePlaylist,
  type CombineVideo,
} from './combine-videos';
import {
  combineRequestSchema,
  type CombineInto,
  type CombineJob,
} from '../../../../shared/video-and-sound/video-copies';
import { usePlaylists } from '../../playlists/panel/playlist-store';
import { useMedia } from '../list/library-store';

const video = (id: string, more: Partial<MediaSummary> = {}): MediaSummary => ({
  id,
  name: `Placeholder ${id}.mp4`,
  kind: 'video',
  missing: false,
  unplayable: null,
  format: 'H.264 video (MP4)',
  convertedTo: null,
  ...more,
});
const media = [video('a'), video('b'), video('c', { kind: 'image', name: 'Placeholder c.png' }), video('d')];
const target = (id: string, place: FileTarget['place'] = 'media'): FileTarget => ({
  kind: 'video',
  place,
  mediaId: id,
  name: `Placeholder ${id}.mp4`,
});

describe('Combine videos… in Media’s right-click menu', () => {
  it('is there only on a video chosen with one or more other videos, in Media, and opens them in Media’s order', () => {
    let opened: CombineVideo[] = [];
    const items = combineItems(target('d'), media, ['d', 'a', 'c'], (videos, left) => {
      opened = videos;
      expect(left).toBe(0);
    });
    expect(items.map((i) => i.label)).toEqual(['Combine videos…']);
    items[0]?.onSelect();
    expect(opened).toEqual([
      { id: 'a', name: 'Placeholder a.mp4' },
      { id: 'd', name: 'Placeholder d.mp4' },
    ]);
    // One video alone; a picture with a video; one not chosen; outside Media; a missing or unplayable one.
    expect(combineItems(target('a'), media, ['a'])).toEqual([]);
    expect(combineItems(target('a'), media, ['a', 'c'])).toEqual([]);
    expect(combineItems(target('b'), media, ['a', 'd'])).toEqual([]);
    expect(combineItems(target('a', 'playlist'), media, ['a', 'b'])).toEqual([]);
    expect(combineItems(target('a'), [video('a'), video('b', { missing: true })], ['a', 'b'])).toEqual([]);
    expect(combineItems(target('a'), [video('a'), video('b', { unplayable: 'HEVC' })], ['a', 'b'])).toEqual(
      [],
    );
  });

  it('takes the first fifty of more chosen, in Media’s order, and says how many were left out (a22-review-combine S3)', () => {
    const many = Array.from({ length: 52 }, (_, i) => video(`v${String(i).padStart(2, '0')}`));
    let got: { videos: CombineVideo[]; left: number } | null = null;
    combineItems(
      target('v11'),
      many,
      many.map((m) => m.id),
      (videos, left) => {
        got = { videos, left };
      },
    )[0]?.onSelect();
    expect(got).toMatchObject({ left: 2 });
    expect((got as { videos: CombineVideo[] } | null)?.videos.map((v) => v.id)).toEqual(
      many.slice(0, 50).map((m) => m.id),
    );
    expect(leftWords(2)).toBe('You chose 52 videos: Combine takes 50 at a time, so the first 50 are here.');
    expect(leftWords(0)).toBeNull();
  });

  it('is in Pro Mode’s menu only, never Simple Mode’s', () => {
    const remove = addCombineToMenu();
    try {
      useMedia.setState({ media, marked: ['a', 'b'] });
      const labels = (simple: boolean) =>
        fileMenuEntries(target('a'), 'darwin', { simple }).map((entry) => entry.label);
      expect(labels(false)).toContain('Combine videos…');
      expect(labels(true)).not.toContain('Combine videos…');
    } finally {
      remove();
      useMedia.setState({ media: [], marked: [] });
    }
  });

  it('defaults Media combines to the open real playlist, even empty, and excludes folders/templates', () => {
    const remove = addCombineToMenu();
    const previous = usePlaylists.getState();
    const previousMedia = useMedia.getState();
    try {
      useMedia.setState({ media, marked: ['a', 'b'] });
      const node = {
        id: 'destination',
        name: 'Destination',
        isFolder: false,
        kind: 'normal' as const,
        parentId: null,
        itemCount: 0,
        placeholders: 0,
        imported: false,
        template: false,
      };
      expect(acceptsCombinedVideo(node)).toBe(true);
      expect(acceptsCombinedVideo({ ...node, kind: 'smart' })).toBe(true);
      expect(acceptsCombinedVideo({ ...node, kind: 'repeat' })).toBe(false);
      const choose = () =>
        fileMenuEntries(target('a'), 'darwin', { simple: false })
          .find((entry) => entry.label === 'Combine videos…')
          ?.onSelect();
      usePlaylists.setState({ tree: [node], openId: node.id, view: 'playlists' });
      choose();
      expect(useCombineVideos.getState().into).toEqual({ playlistId: node.id, itemIds: [] });
      for (const excluded of [
        { ...node, isFolder: true },
        { ...node, template: true },
      ]) {
        usePlaylists.setState({ tree: [excluded] });
        choose();
        expect(useCombineVideos.getState().into).toBeNull();
      }
      usePlaylists.setState({ tree: [node], view: 'templates' });
      choose();
      expect(useCombineVideos.getState().into).toBeNull();
    } finally {
      remove();
      closeCombineVideos();
      usePlaylists.setState(previous);
      useMedia.setState(previousMedia);
    }
  });

  it('moves a video one place up or down, and never past either end', () => {
    expect(moved(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moved(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
});

describe('a combine’s words in its window', () => {
  const job = (more: Partial<CombineJob>): CombineJob => ({
    id: 'job',
    name: 'Placeholder a + Placeholder b.mp4',
    mediaIds: ['a', 'b'],
    transition: 'dissolve',
    transitionMs: 1000,
    short: [],
    damaged: [],
    stops: [],
    unedited: [],
    state: 'waiting',
    progress: null,
    leftMs: null,
    longer: false,
    note: null,
    message: null,
    mediaId: null,
    savedTo: null,
    ...more,
  });
  it('says how it is going, what it made, where a copy was saved, and a video joined with a cut', () => {
    expect(
      combineJobWords(
        job({ note: 'Waits while the stream is on air or recording, then carries on by itself.' }),
      ),
    ).toEqual(['Waits while the stream is on air or recording, then carries on by itself.']);
    expect(combineJobWords(job({ state: 'preparing', progress: 0 }))).toEqual([
      'Combining “Placeholder a + Placeholder b.mp4”… starting',
    ]);
    expect(combineJobWords(job({ state: 'preparing', progress: 0.42 }))).toEqual([
      'Combining “Placeholder a + Placeholder b.mp4”… 42%',
    ]);
    expect(
      combineJobWords(
        job({
          state: 'done',
          mediaId: 'made',
          savedTo: '/Users/placeholder/Downloads/Placeholder a + Placeholder b.mp4',
        }),
      ),
    ).toEqual([
      'Added “Placeholder a + Placeholder b.mp4” to Media.',
      'A copy was saved as “Placeholder a + Placeholder b.mp4”.',
    ]);
    expect(combineJobWords(job({ short: ['Placeholder b.mp4'] }))[1]).toBe(
      '“Placeholder b.mp4” is too short for the 1 s transition: it is joined with a plain cut there.',
    );
    expect(combineJobWords(job({ state: 'failed', message: 'Placeholder reason.' }))).toEqual([
      'Placeholder reason.',
    ]);
  });
  it('says about how long it still takes, and which video has a damaged part', () => {
    expect(combineJobWords(job({ state: 'preparing', progress: 0.42, leftMs: 118_000 }))).toEqual([
      'Combining “Placeholder a + Placeholder b.mp4”… about 2 minutes left',
    ]);
    expect(combineJobWords(job({ state: 'preparing', leftMs: 610_000, longer: true }))).toEqual([
      'Combining “Placeholder a + Placeholder b.mp4”… about 10 minutes left',
      'One of the videos could not be joined as it is, so Drashti makes it again: this takes longer.',
    ]);
    expect(combineJobWords(job({ state: 'done', longer: true }))).toHaveLength(1);
    expect(combineJobWords(job({ state: 'done', damaged: ['Placeholder b.mp4'] }))).toEqual([
      'Added “Placeholder a + Placeholder b.mp4” to Media.',
      '“Placeholder b.mp4” has a damaged part: a moment of its picture or sound may be missing there.',
    ]);
    // More than a moment of it is gone.
    const stops = ['Placeholder b.mp4'];
    expect(combineJobWords(job({ state: 'done', damaged: stops, stops }))[1]).toBe(
      '“Placeholder b.mp4” stops before its end: its last picture stands still from there.',
    );
  });
  it('says which video goes in without its Edit Video changes', () => {
    expect(combineJobWords(job({ unedited: ['Placeholder b.mp4'] }))).toEqual([
      'Waiting to combine “Placeholder a + Placeholder b.mp4”.',
      '“Placeholder b.mp4” goes in as its original: its edited copy is not ready. To have the edits in, wait until it is ready in Edit Video…, then Combine again.',
    ]);
  });
  it('says how long the new video will be, once every length is known', () => {
    const videos = [
      { id: 'a', name: 'a', durationMs: 60_000 },
      { id: 'b', name: 'b', durationMs: 125_000 },
    ];
    expect(lengthWords(videos, 'cut', 1000)).toBe('The new video will be about 3:05 long.');
    expect(lengthWords(videos, 'dissolve', 2000)).toBe('The new video will be about 3:03 long.');
    expect(lengthWords([...videos, { id: 'c', name: 'c' }], 'cut', 1000)).toBeNull();
  });
});

describe('the list of combines', () => {
  it('is read again each second while one is going, its window open or not, and no more once it has ended', async () => {
    vi.useFakeTimers();
    const list = vi.fn<() => Promise<Partial<CombineJob>[]>>();
    vi.stubGlobal('window', { drashti: { media: { combineList: list } } });
    try {
      list.mockResolvedValue([{ id: 'job', state: 'preparing' }]);
      await followCombines();
      await vi.advanceTimersByTimeAsync(2000);
      expect(list).toHaveBeenCalledTimes(3);
      // One answer that fails: said, and asked again.
      list.mockRejectedValueOnce(new Error('Placeholder'));
      await vi.advanceTimersByTimeAsync(1000);
      expect(useCombines.getState()).toMatchObject({ unread: true, jobs: [{ id: 'job' }] });
      list.mockResolvedValue([{ id: 'job', state: 'done' }]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(list).toHaveBeenCalledTimes(5);
      expect(useCombines.getState()).toMatchObject({ unread: false, jobs: [{ state: 'done' }] });
      // Seen in its window: the notices say nothing of it once that is closed.
      expect(useCombines.getState().seen.has('job')).toBe(false);
      closeCombineVideos();
      expect(useCombines.getState().seen.has('job')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
      useCombines.setState({ jobs: null, unread: false, seen: new Set() });
    }
  });
});

/*
 * combine27 (the owner's O30 "A, after them"; the lead's 21:55 ruling): Combine videos… from the open playlist too. The
 * chosen rows already exist (Session 44's Cmd/Ctrl-click, Shift-click, box and Cmd-A); nothing about choosing changes.
 */
describe('Combine videos… in the open playlist’s right-click menu (combine27)', () => {
  const row = (
    id: string,
    mediaId: string,
    more: Partial<Extract<PlaylistItemInfo, { kind: 'media' }>> = {},
  ): PlaylistItemInfo => ({
    id,
    kind: 'media',
    label: `Placeholder ${mediaId}`,
    mediaId,
    media: 'video',
    missing: false,
    unplayable: null,
    timers: [],
    ...more,
  });
  const rows: PlaylistItemInfo[] = [
    row('r1', 'a', { mediaName: 'Placeholder a.mp4' }),
    { id: 'h', kind: 'header', label: 'Placeholder header', color: null },
    row('r2', 'b', { mediaName: 'Placeholder b.mp4' }),
    row('r3', 'c', { media: 'image', mediaName: 'Placeholder c.png' }),
    row('r4', 'd'),
    row('r5', 'a', { mediaName: 'Placeholder a.mp4', label: 'Placeholder a again' }),
  ];
  const rowTarget = (
    itemId: string,
    mediaId: string,
    playlistId = 'p',
    kind: FileTarget['kind'] = 'video',
  ): FileTarget => ({
    kind,
    place: 'playlist',
    mediaId,
    name: `Placeholder ${mediaId}.mp4`,
    playlistId,
    itemId,
  });
  const open = (playlist: CombinePlaylist, target = rowTarget('r4', 'd')) => {
    const opened: { videos: CombineVideo[]; left: number; into: CombineInto }[] = [];
    const items = combinePlaylistItems(target, playlist, (videos, left, into) => {
      opened.push({ videos, left, into });
    });
    items[0]?.onSelect();
    return { labels: items.map((i) => i.label), got: opened[0] ?? null };
  };

  it('is there on a chosen video with other chosen videos, and opens them in the playlist’s order, each once, with where they came from', () => {
    // Chosen in another order, with a header, a picture and the same video twice among them.
    const { labels, got } = open({ playlistId: 'p', items: rows, marked: ['r5', 'r4', 'h', 'r3', 'r1'] });
    expect(labels).toEqual(['Combine videos…']);
    expect(got).toEqual({
      videos: [
        { id: 'a', name: 'Placeholder a.mp4' },
        { id: 'd', name: 'Placeholder d' },
      ],
      left: 0,
      // The rows taken: each video's first chosen row (r5 shows a again, and is not one).
      into: { playlistId: 'p', itemIds: ['r1', 'r4'] },
    });
  });

  it('is not there for one video, a video with a picture, a row not chosen, another playlist’s row, Media, a picture, or a video it cannot play', () => {
    const none = (target: FileTarget, marked: string[], items: readonly PlaylistItemInfo[] = rows) =>
      combinePlaylistItems(target, { playlistId: 'p', items, marked });
    expect(none(rowTarget('r1', 'a'), ['r1', 'r5']), 'one video on two rows').toEqual([]);
    expect(none(rowTarget('r1', 'a'), ['r1', 'r3']), 'a video and a picture').toEqual([]);
    expect(none(rowTarget('r2', 'b'), ['r1', 'r4']), 'the right-click off the chosen').toEqual([]);
    expect(none(rowTarget('r1', 'a', 'other'), ['r1', 'r4']), 'not the open playlist').toEqual([]);
    expect(none(target('a'), ['r1', 'r4']), 'Media’s place').toEqual([]);
    expect(none(rowTarget('r3', 'c', 'p', 'picture'), ['r1', 'r3', 'r4']), 'on the picture').toEqual([]);
    for (const more of [{ missing: true }, { unplayable: 'HEVC' }]) {
      const items = [row('r1', 'a'), row('r2', 'b', more)];
      expect(none(rowTarget('r1', 'a'), ['r1', 'r2'], items), JSON.stringify(more)).toEqual([]);
      expect(none(rowTarget('r2', 'b'), ['r1', 'r2', 'r4'], [...items, row('r4', 'd')]), 'on it').toEqual([]);
    }
    expect(combinePlaylistItems(rowTarget('r1', 'a'), null), 'no open playlist').toEqual([]);
  });

  it('over fifty videos chosen: the first fifty in the playlist’s order and the left-out words; only the fifty rows taken say where the new one goes (the lead 09:02)', () => {
    const many = Array.from({ length: 52 }, (_, i) =>
      row(`r${String(i).padStart(2, '0')}`, `v${String(i).padStart(2, '0')}`),
    );
    // After the last video, all chosen: v00 again, a header and a picture. None of them is a row taken.
    const items: PlaylistItemInfo[] = [
      ...many,
      row('r52', 'v00'),
      { id: 'hz', kind: 'header', label: 'Placeholder header', color: null },
      row('rp', 'p', { media: 'image', mediaName: 'Placeholder p.png' }),
    ];
    const { got } = open(
      { playlistId: 'p', items, marked: items.map((r) => r.id).reverse() },
      rowTarget('r11', 'v11'),
    );
    expect(got?.left).toBe(2);
    expect(got?.videos.map((v) => v.id)).toEqual(many.slice(0, 50).map((r) => r.id.replace('r', 'v')));
    expect(got?.into).toEqual({ playlistId: 'p', itemIds: many.slice(0, 50).map((r) => r.id) });
    // Two videos on 120 chosen rows: their two first rows.
    const long = Array.from({ length: 120 }, (_, i) =>
      row(`x${String(i).padStart(3, '0')}`, i % 2 ? 'b' : 'a'),
    );
    const longer = open(
      { playlistId: 'p', items: long, marked: long.map((r) => r.id) },
      rowTarget('x000', 'a'),
    );
    expect(longer.got?.into.itemIds).toEqual(['x000', 'x001']);
  });

  it('the window’s request carries where the videos came from; Media’s carries nothing more than today', () => {
    const into = { playlistId: 'p', itemIds: ['r1', 'r4'] };
    const fromPlaylist = combineRequest(['a', 'd'], 'dissolve', 1000, false, into);
    expect(fromPlaylist).toEqual({
      mediaIds: ['a', 'd'],
      transition: 'dissolve',
      transitionMs: 1000,
      saveCopy: false,
      into,
    });
    expect(combineRequestSchema.safeParse(fromPlaylist).success).toBe(true);
    const fromMedia = combineRequest(['a', 'd'], 'cut', 1000, true, null);
    expect(fromMedia).toStrictEqual({
      mediaIds: ['a', 'd'],
      transition: 'cut',
      transitionMs: 1000,
      saveCopy: true,
    });
    expect('into' in fromMedia).toBe(false);
  });

  it('the window remembers the playlist from the playlist’s menu, never from Media’s, and forgets it on closing', () => {
    try {
      useCombineVideos.setState({ videos: null, left: 0, into: { playlistId: 'p', itemIds: ['r1'] } });
      combineItems(target('d'), media, ['a', 'd'])[0]?.onSelect();
      expect(useCombineVideos.getState()).toMatchObject({ left: 0, into: null });
      combinePlaylistItems(rowTarget('r4', 'd'), {
        playlistId: 'p',
        items: rows,
        marked: ['r1', 'r4'],
      })[0]?.onSelect();
      expect(useCombineVideos.getState().into).toEqual({ playlistId: 'p', itemIds: ['r1', 'r4'] });
      closeCombineVideos();
      expect(useCombineVideos.getState()).toEqual({ videos: null, left: 0, into: null });
    } finally {
      useCombineVideos.setState({ videos: null, left: 0, into: null });
    }
  });

  it('is in Pro Mode’s menu only, for the open playlist’s rows (the lead’s condition c)', () => {
    const remove = addCombineToMenu();
    try {
      usePlaylists.setState({ openId: 'p', items: rows, marked: ['r1', 'r4'] });
      const labels = (at: FileTarget, simple: boolean) =>
        fileMenuEntries(at, 'darwin', { simple }).map((entry) => entry.label);
      expect(labels(rowTarget('r4', 'd'), false)).toContain('Combine videos…');
      expect(labels(rowTarget('r4', 'd'), true)).not.toContain('Combine videos…');
      expect(labels(rowTarget('r4', 'd', 'other'), false)).not.toContain('Combine videos…');
    } finally {
      remove();
      usePlaylists.setState({ openId: null, items: [], marked: [] });
    }
  });
});

it('appends Media combines to their destination and preserves source-row insertion only in the original playlist', () => {
  const into = { playlistId: 'first', itemIds: ['a', 'b'] };
  expect(combineDestination(null, 'first')).toEqual({ playlistId: 'first', itemIds: [] });
  expect(combineDestination(into, 'first')).toEqual(into);
  expect(combineDestination(into, 'second')).toEqual({ playlistId: 'second', itemIds: [] });
  expect(combineDestination(into, '')).toBeNull();
  expect(combineDestination(into, 'first')?.itemIds).not.toBe(into.itemIds);
});

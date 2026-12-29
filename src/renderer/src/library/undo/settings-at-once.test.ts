import { beforeEach, describe, expect, it } from 'vitest';
import type { SimpleFeature } from '../../../../shared/controls/simple-features';
import type { LowerThird, LowerThirdsResult } from '../../../../shared/lower-thirds/lower-thirds';
import type { MusicResult, MusicView } from '../../../../shared/video-and-sound/music';
import type { SoundView } from '../../../../shared/video-and-sound/sound';
import { deleteLowerThirds, useLowerThirds } from '../../lower-thirds/lower-thirds-store';
import { deleteMusic, moveTrack, renameMusic, takeOutTrack, useMusic } from '../../music/music-store';
import { useNotice } from '../../operator/actions';
import { useMode } from '../../operator/top-bar/mode-store';
import { chooseFeature, useSimpleFeatures } from '../../simple/simple-features-store';
import { setStepsAside, useSound } from '../../sound/sound-store';
import type { WallpapersView } from '../../../../shared/wallpapers/wallpapers';
import { deleteWallpaper, useWallpapers, watchWallpapers } from '../../wallpapers/wallpaper-store';
import { undoRemoval, useUndo } from './undo';

/*
 * The window's smaller lists and switches, changed before Main has answered (alpha.33; at-once.ts): there at once, put
 * back and said why when refused, and Undo at once. Main is stood in for by a list of each that answers when the test
 * says. Placeholder names only.
 */

let waiting: ((refusal?: string) => void)[] = [];
let music: MusicView;
let thirds: LowerThird[] = [];
let papers: string[] = [];
let steps = true;
let features: SimpleFeature[] = [];

interface Refusal {
  ok: false;
  message: string;
}
const asked = <R>(then: () => R) =>
  new Promise<R | Refusal>((resolve) => {
    waiting.push((refusal) => {
      resolve(refusal === undefined ? then() : { ok: false, message: refusal });
    });
  });
const musicNow = (edit: (lists: MusicView['playlists']) => MusicView['playlists']) =>
  asked((): MusicResult => {
    music = { ...music, playlists: edit(music.playlists) };
    return { ok: true, view: music };
  });
const track = (id: string) => ({ id, mediaId: `m-${id}`, name: id, playable: true, durationMs: 1000 });
const tracksOf = (edit: (ids: string[]) => string[]) =>
  musicNow((lists) =>
    lists.map((l) => (l.id === 'M' ? { ...l, tracks: edit(l.tracks.map((t) => t.id)).map(track) } : l)),
  );
const papersView = () =>
  ({
    wallpapers: papers.map((id) => ({ id, name: id, pictures: [] })),
    chosenId: 'a',
  }) as unknown as WallpapersView;
let papersHear: (view: WallpapersView) => void = () => undefined;
const third = (id: string) => ({ id, lines: [] }) as unknown as LowerThird;
const drashti = {
  sound: {
    setStepsAside: (on: boolean) =>
      asked(() => ({ ok: true, view: { evenOff: [], stepsAside: (steps = on) } })),
  },
  app: {
    setSimpleFeature: (feature: SimpleFeature, on: boolean) =>
      asked(() => {
        features = [...features.filter((f) => f !== feature), ...(on ? [feature] : [])];
        return { ok: true, chosen: features };
      }),
  },
  lowerThirds: {
    remove: (ids: string[]) =>
      asked((): LowerThirdsResult => {
        thirds = thirds.filter((t) => !ids.includes(t.id));
        return { ok: true, ids };
      }),
    restore: (ids: string[]) =>
      asked((): LowerThirdsResult => {
        thirds = ['a', 'b', 'c'].map(third);
        return { ok: true, ids };
      }),
  },
  wallpapers: {
    onChanged: (listener: typeof papersHear) => {
      papersHear = listener;
    },
    view: () => Promise.resolve(papersView()),
    remove: (id: string) =>
      asked(() => {
        papers = papers.filter((p) => p !== id);
        papersHear(papersView());
        return { ok: true, ids: [id] };
      }),
    restore: (id: string) =>
      asked(() => {
        papers = ['a', 'b', 'c'];
        papersHear(papersView());
        return { ok: true, ids: [id] };
      }),
  },
  music: {
    rename: (id: string, name: string) =>
      musicNow((lists) => lists.map((l) => (l.id === id ? { ...l, name } : l))),
    remove: (id: string) => musicNow((lists) => lists.filter((l) => l.id !== id)),
    moveTrack: (id: string, to: number) =>
      tracksOf((ids) => {
        const rest = ids.filter((t) => t !== id);
        return [...rest.slice(0, to), id, ...rest.slice(to)];
      }),
    removeTrack: (id: string) => tracksOf((ids) => ids.filter((t) => t !== id)),
    restoreTrack: (id: string, at: number) => tracksOf((ids) => [...ids.slice(0, at), id, ...ids.slice(at)]),
  },
};
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
const answer = async (refusal?: string) => {
  await settle();
  waiting.shift()?.(refusal);
  await settle();
};
const why = () => useNotice.getState().text;
const lists = () =>
  useMusic
    .getState()
    .view?.playlists.map((l) => `${l.name}:${l.tracks.map((t) => t.id).join('')}`)
    .join(' ');

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { drashti };
  useMode.setState({ mode: 'pro' });
  waiting = [];
  steps = true;
  features = ['timers'];
  thirds = ['a', 'b', 'c'].map(third);
  papers = ['a', 'b', 'c'];
  music = {
    playlists: [
      { id: 'L', name: 'L', loop: false, shuffle: false, tracks: [] },
      { id: 'M', name: 'M', loop: false, shuffle: false, tracks: ['x', 'y', 'z'].map(track) },
    ],
    lastId: null,
  };
  useMusic.setState({ view: music });
  useSound.setState({ view: { evenOff: [], stepsAside: true } as unknown as SoundView });
  useSimpleFeatures.setState({ chosen: features });
  useLowerThirds.setState({ list: thirds, marked: [], anchor: null });
  useUndo.setState({ stack: [], line: false });
  useNotice.setState({ text: null });
});

it('Music steps aside: its switch is over at once; refused, back, and why is said', async () => {
  void setStepsAside(false);
  expect(useSound.getState().view?.stepsAside).toBe(false);
  await answer('Placeholder reason');
  expect(useSound.getState().view?.stepsAside).toBe(true);
  expect(why()).toBe('Placeholder reason');
  void setStepsAside(false);
  await answer();
  expect(useSound.getState().view?.stepsAside).toBe(false);
  expect(steps).toBe(false);
});

it('a tool for Simple Mode likewise, two straight after each other', async () => {
  const said: (string | null)[] = [];
  const say = (text: string | null) => void said.push(text);
  void chooseFeature('messages', true, say);
  void chooseFeature('timers', false, say);
  expect(useSimpleFeatures.getState().chosen).toEqual(['messages']);
  await answer('Placeholder reason');
  expect(useSimpleFeatures.getState().chosen).toEqual([]);
  await answer();
  expect(useSimpleFeatures.getState().chosen).toEqual([]);
  expect(said).toEqual(['Placeholder reason', null]);
});

describe('audio playlists', () => {
  it('have their new name, and their sounds their new place, at once; refused, as they were', async () => {
    void renameMusic('L', 'N');
    void moveTrack('x', 1);
    void moveTrack('x', 2);
    expect(lists()).toBe('N: M:yzx');
    await answer('Placeholder reason');
    expect(lists()).toBe('L: M:yzx');
    expect(why()).toBe('Placeholder reason');
    await answer();
    await answer();
    expect(lists()).toBe('L: M:yzx');
    expect(music.playlists[1]?.tracks.map((t) => t.id).join('')).toBe('yzx');
  });

  it('and sounds leave at once, and are back at once by Undo before Main has answered', async () => {
    void takeOutTrack('y', 1, 'y', 'M');
    expect(lists()).toBe('L: M:xz');
    const undone = undoRemoval('pro');
    expect(lists()).toBe('L: M:xyz');
    await answer();
    expect(lists()).toBe('L: M:xyz');
    await answer();
    expect(await undone).toBe(true);
    expect(music.playlists[1]?.tracks.map((t) => t.id).join('')).toBe('xyz');
    void deleteMusic('L', 'L');
    expect(lists()).toBe('M:xyz');
    await answer('Placeholder reason');
    expect(lists()).toBe('L: M:xyz');
    expect(why()).toBe('Placeholder reason');
    expect(useUndo.getState().stack).toEqual([]);
  });
});

it('lower thirds deleted leave at once; refused, back and chosen; Undo brings them back at once', async () => {
  const ids = () =>
    useLowerThirds
      .getState()
      .list?.map((l) => l.id)
      .join('');
  useLowerThirds.setState({ marked: ['b'], anchor: 'b' });
  void deleteLowerThirds(['b']);
  expect(ids()).toBe('ac');
  await answer('Placeholder reason');
  expect(ids()).toBe('abc');
  expect(useLowerThirds.getState().marked).toEqual(['b']);
  expect(why()).toBe('Placeholder reason');
  void deleteLowerThirds(['b']);
  const undone = undoRemoval('pro');
  expect(ids()).toBe('abc');
  await answer();
  expect(thirds.map((t) => t.id).join('')).toBe('ac');
  await answer();
  expect(await undone).toBe(true);
  expect(ids()).toBe('abc');
});

it('a wallpaper deleted likewise; the one in use waits for Main’s word, as the screens show it', async () => {
  watchWallpapers();
  await settle();
  const ids = () =>
    useWallpapers
      .getState()
      .view?.wallpapers.map((w) => w.id)
      .join('');
  void deleteWallpaper('b', 'b');
  expect(ids()).toBe('ac');
  await answer('Placeholder reason');
  expect(ids()).toBe('abc');
  expect(why()).toBe('Placeholder reason');
  void deleteWallpaper('b', 'b');
  const undone = undoRemoval('pro');
  expect(ids()).toBe('abc');
  await answer();
  expect(papers).toEqual(['a', 'c']);
  await answer();
  expect(await undone).toBe(true);
  expect(ids()).toBe('abc');
  void deleteWallpaper('a', 'a');
  expect(ids()).toBe('abc');
  await answer();
  expect(ids()).toBe('bc');
});

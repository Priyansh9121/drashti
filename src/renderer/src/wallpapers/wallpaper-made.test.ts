import { afterEach, expect, it, vi } from 'vitest';
import type { Wallpaper, WallpapersView } from '../../../shared/wallpapers/wallpapers';
import { useUndo } from '../library/undo/undo';
import { putUpAsWallpaper, useWallpapers } from './wallpaper-store';

/** The main process's wallpapers, as much of them as these need. */
function library(first: string | null) {
  let made = 0;
  let view: WallpapersView = {
    wallpapers:
      first === null ? [] : [{ id: first, name: 'Placeholder first', pictures: [] } as unknown as Wallpaper],
    chosenId: first,
    quotesToDraw: null,
  };
  const change = (to: Partial<WallpapersView>) => {
    view = { ...view, ...to };
    useWallpapers.setState({ view });
  };
  change({});
  const wallpapers = {
    add: vi.fn((mediaIds: string[]) => {
      const id = `made-${String(++made)}`;
      const name = `Placeholder ${mediaIds[0] ?? ''}`;
      const pictures = mediaIds.map((mediaId) => ({ mediaId }));
      change({ wallpapers: [...view.wallpapers, { id, name, pictures } as unknown as Wallpaper] });
      return Promise.resolve({ ok: true as const, ids: [id] });
    }),
    choose: vi.fn((id: string | null) => {
      change({ chosenId: id });
      return Promise.resolve({ ok: true as const, ids: [] });
    }),
    remove: vi.fn((id: string) => {
      change({ wallpapers: view.wallpapers.filter((w) => w.id !== id) });
      return Promise.resolve({ ok: true as const, ids: [id] });
    }),
  };
  vi.stubGlobal('window', { drashti: { wallpapers } });
  return () => `${view.wallpapers.map((w) => w.id).join(' ')} | ${view.chosenId ?? 'none'}`;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ['one in use before', 'first'],
  ['none in use before', null],
])('a made background is the wallpaper at once, and one Undo brings back what was (%s)', async (_, first) => {
  const now = library(first);
  const was = now();
  await putUpAsWallpaper('felt');
  expect(now()).toBe(`${first === null ? '' : `${first} `}made-1 | made-1`);
  const undo = useUndo.getState().stack.at(-1);
  expect(undo?.text).toBe('“Placeholder felt” is the wallpaper');
  await undo?.restore();
  expect(now()).toBe(was);
});

it('one made twice stands once in the list: it is only chosen, and Undo leaves it there', async () => {
  const now = library('first');
  await putUpAsWallpaper('felt');
  await window.drashti.wallpapers.choose('first');
  await putUpAsWallpaper('felt');
  expect(now()).toBe('first made-1 | made-1');
  await useUndo.getState().stack.at(-1)?.restore();
  expect(now()).toBe('first made-1 | first');
  const steps = useUndo.getState().stack.length;
  await putUpAsWallpaper('felt');
  await putUpAsWallpaper('felt');
  expect(useUndo.getState().stack).toHaveLength(steps + 1);
});

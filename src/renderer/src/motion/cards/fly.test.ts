import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewItem } from '../../../../shared/playlists/playlists';
import { addFromLibrary, addToOpenPlaylist, usePlaylists } from '../../playlists/panel/playlist-store';
import {
  type Flight31,
  flightFrames31,
  FLY31,
  flyToPlaylist31,
  flyToRows31,
  landed31,
  takeOff31,
  useFlights31,
} from './fly';

type Way = Parameters<typeof flightFrames31>[0];
const across: Way = {
  from: { x: 200, y: 600 },
  to: { x: 900, y: 300 },
  small: 0.28,
  ends: 'row',
  nth: 0,
  of: 1,
};
/** Where a picture is at each step of its way, how it is turned, how large, and how much of it is seen. */
const steps = (way: Way) =>
  flightFrames31(way).map((frame) => {
    const [, x, y, turn, size] = (
      /^translate\((.+)px, (.+)px\) rotate\((.+)deg\) scale\((.+)\)$/u.exec(String(frame['transform'])) ?? []
    ).map(Number);
    if (x === undefined || y === undefined || turn === undefined || size === undefined)
      throw new Error(String(frame['transform']));
    return { at: Number(frame.offset), x, y, turn, size, seen: Number(frame['opacity']) };
  });
const lastOf = (way: Way) => {
  const end = steps(way).at(-1);
  if (!end) throw new Error('no way');
  return end;
};

describe('the way of what is added to a playlist', () => {
  it('begins at the press, unseen, and ends exactly where it lands, small and straight', () => {
    const [first] = steps(across);
    expect(first).toMatchObject({ at: 0, x: 200, y: 600, seen: 0 });
    expect(lastOf(across)).toMatchObject({ at: 1, x: 900, y: 300, turn: 0, size: 0.28 });
  });

  it('goes in an arc, over the straight line between the two, turning a little, and only grows smaller on the way', () => {
    const way = steps(across).filter((s) => s.at > 0.25);
    const line = (x: number) => 554 + ((x - 200) / 700) * (300 - 554);
    expect(Math.max(...way.slice(0, -1).map((s) => line(s.x) - s.y))).toBeGreaterThan(90);
    expect(Math.max(...way.map((s) => Math.abs(s.turn)))).toBeGreaterThan(8);
    for (const [i, s] of way.entries()) expect(s.size).toBeLessThanOrEqual(way[i - 1]?.size ?? FLY31.large);
  });

  it('is never lost above the window, and bends aside where one place is straight above the other', () => {
    for (const s of steps({ ...across, from: { x: 300, y: 90 }, to: { x: 900, y: 60 } }))
      expect(s.y).toBeGreaterThan(20);
    const up = steps({ ...across, to: { x: 205, y: 120 } });
    expect(Math.max(...up.map((s) => s.x))).toBeGreaterThan(240);
  });

  it('opens several as a fan round the press', () => {
    const fan = [0, 1, 2].map((nth) => steps({ ...across, nth, of: 3 }).find((s) => s.at >= 0.2));
    expect(fan.map((s) => Math.sign(s?.turn ?? 0))).toEqual([-1, 0, 1]);
    expect((fan[2]?.x ?? 0) - (fan[0]?.x ?? 0)).toBe(60);
  });

  it('stays whole until it is on the new row’s picture, and fades on the way to an edge', () => {
    const late = (way: Way) => steps(way).find((s) => s.at >= 0.8)?.seen ?? 0;
    expect(late({ ...across, ends: 'picture' })).toBe(1);
    expect(late({ ...across, ends: 'edge' })).toBeLessThan(0.7);
    for (const ends of ['row', 'picture', 'edge'] as const) expect(lastOf({ ...across, ends }).seen).toBe(0);
  });
});

describe('where there is nothing to fly in', () => {
  const items: NewItem[] = [{ kind: 'presentation', presentationId: 'p' }];
  const addItems = vi.fn();
  beforeEach(() => {
    addItems.mockReset().mockResolvedValue({ ok: true, ids: ['i'] });
    usePlaylists.setState({ openId: 'P', items: [], marked: [], tree: [], templates: [] });
    (globalThis as { window?: unknown }).window = {
      drashti: {
        playlists: {
          addItems,
          tree: () => Promise.resolve([{ id: 'P', parentId: null, name: 'Placeholder' }]),
          templates: () => Promise.resolve([]),
          items: () => Promise.resolve([]),
        },
      },
    };
  });

  it('with no window nothing is asked for, nothing flies, and nothing fails', () => {
    const from = { x: 1, y: 1, on: null, at: 0 };
    expect(takeOff31()).toBeNull();
    // Nothing more to be done: the new rows are not waited for either.
    expect(flyToPlaylist31(from, ['P'], items)).toBe(true);
    flyToRows31(from, items, ['i']);
    landed31(7, true);
    expect(useFlights31.getState().flights).toEqual([]);
  });

  it('the add is the same with or without it, and the same when it is refused', async () => {
    expect(await addToOpenPlaylist(items)).toEqual(['i']);
    expect(await addFromLibrary('P', null, items, { x: 1, y: 1, on: null, at: 0 })).toEqual(['i']);
    expect(addItems.mock.calls).toEqual([
      ['P', null, items],
      ['P', null, items],
    ]);
    addItems.mockResolvedValue({ ok: false, message: 'Placeholder: not now.' });
    expect(await addToOpenPlaylist(items)).toEqual([]);
    expect(usePlaylists.getState().problem).toBe('Placeholder: not now.');
    expect(useFlights31.getState().flights).toEqual([]);
  });

  it('one that is down is gone, and the others go on', () => {
    const one: Flight31 = { ...across, key: 1, row: null, what: { kind: 'media', mediaId: 'm' } };
    useFlights31.setState({ flights: [one, { ...one, key: 2 }] });
    landed31(1, true);
    expect(useFlights31.getState().flights.map((f) => f.key)).toEqual([2]);
    landed31(2, false);
    expect(useFlights31.getState().flights).toEqual([]);
  });
});

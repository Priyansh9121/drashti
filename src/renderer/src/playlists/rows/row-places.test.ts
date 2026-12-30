import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { beforeOf, followBefore, type RowPlace, writePlaces } from './row-places';
import { playlistRows, sameRowAnywhere } from './rows';

/*
 * alpha.33: a row taken out of a playlist of 2,000 gives 1,999 rows another place and another number, and changes
 * nothing else of them. The list writes those itself, first where they are seen. On a small page of the test's own.
 */

const ROW_PX = 50;
class El {
  attributes = new Map<string, string>();
  writes = 0;
  children: El[] = [];
  firstChild: { nodeValue: string } | null = null;
  top = 0;
  getAttribute = (name: string) => this.attributes.get(name) ?? null;
  setAttribute = (name: string, value: string) => {
    this.writes++;
    this.attributes.set(name, value);
  };
  querySelector = (what: string): El | null =>
    this.children.find((c) => what.includes(`"${c.attributes.get('data-testid') ?? ''}"`)) ?? null;
  getBoundingClientRect = () => ({ top: this.top, bottom: this.top + ROW_PX });
}
const row = (id: string, number: number | null) => {
  const [li, button] = [new El(), new El()];
  li.attributes.set('data-item-row', id);
  button.attributes.set('data-testid', 'playlist-item');
  if (number !== null) {
    const says = new El();
    says.attributes.set('data-testid', 'row-number');
    says.firstChild = { nodeValue: String(number) };
    button.children.push(says);
    button.attributes.set('data-row-number', String(number));
  }
  li.children.push(button);
  return li;
};
const numberOf = (li: El | undefined) => li?.children[0]?.children[0]?.firstChild?.nodeValue;
const listOf = (rows: El[], scrolled: number) => {
  rows.forEach((r, i) => (r.top = i * ROW_PX - scrolled));
  const list = new El();
  list.children = rows;
  list.getBoundingClientRect = () => ({ top: 0, bottom: 600 });
  return list as unknown as HTMLElement;
};
const placesOf = (ids: string[]): RowPlace[] => ids.map((id, i) => ({ id, index: i, number: i + 1 }));
const ids = Array.from({ length: 2000 }, (_, i) => `r${String(i)}`);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the places of a long playlist’s rows', () => {
  it('are written where they are seen before the picture, and everywhere soon after', () => {
    const rows = ids.map((id, i) => row(id, i + 1));
    const left = rows.filter((_, i) => i !== 3);
    const list = listOf(left, 50_000);
    writePlaces(list, placesOf(ids.filter((_, i) => i !== 3)));
    // Seen: 1,000 to 1,012, and a few around.
    for (const at of [999, 1000, 1012, 1013]) expect(numberOf(left[at])).toBe(String(at + 1));
    expect(left.filter((r) => r.writes > 0).length).toBeLessThan(60);
    vi.runAllTimers();
    left.forEach((r, i) => {
      expect(r.getAttribute('data-item-index')).toBe(String(i));
      expect(numberOf(r)).toBe(String(i + 1));
      expect(r.children[0]?.getAttribute('data-row-number')).toBe(String(i + 1));
    });
  });

  it('a newer order leaves nothing of the older one behind, though it came half way through', () => {
    const rows = ids.map((id, i) => row(id, i + 1));
    const stop = writePlaces(
      listOf(rows, 0),
      placesOf(ids).map((p) => ({ ...p, number: (p.number ?? 0) + 7 })),
    );
    vi.advanceTimersByTime(0);
    stop();
    writePlaces(listOf(rows, 0), placesOf(ids));
    vi.runAllTimers();
    rows.forEach((r, i) => {
      expect(numberOf(r)).toBe(String(i + 1));
    });
  });

  it('a row that never goes up has its place alone', () => {
    const rows = [row('a', null), row('b', 1)];
    writePlaces(listOf(rows, 0), [
      { id: 'a', index: 0, number: null },
      { id: 'b', index: 1, number: 1 },
    ]);
    expect(rows[0]?.children[0]?.getAttribute('data-row-number')).toBeNull();
    expect(rows.map((r) => r.getAttribute('data-item-index'))).toEqual(['0', '1']);
  });
});

describe('what a deck’s slides count on from', () => {
  it('is told where the deck is seen before the picture, elsewhere soon after, and only as it changes', () => {
    const rows = ids.map((id) => row(id, null));
    const told: string[] = [];
    const stops = ['r2', 'r1500'].map((id) => followBefore(id, () => told.push(id)));
    const list = listOf(rows, 0);
    const from = (more: number): RowPlace[] =>
      ids.map((id, index) => ({
        ...{ id, index, number: null },
        ...(id === 'r2' || id === 'r1500' ? { before: index + more } : {}),
      }));
    writePlaces(list, from(0));
    expect(told).toEqual(['r2']);
    vi.runAllTimers();
    expect([told, beforeOf('r2'), beforeOf('r1500')]).toEqual([['r2', 'r1500'], 2, 1500]);
    writePlaces(list, from(0));
    vi.runAllTimers();
    expect(told).toHaveLength(2);
    writePlaces(list, from(19));
    expect([beforeOf('r2'), beforeOf('r1500')]).toEqual([21, 1500]);
    vi.runAllTimers();
    expect(beforeOf('r1500')).toBe(1519);
    // Nothing is kept of a deck nobody shows.
    for (const stop of stops) stop();
    expect([beforeOf('r2'), beforeOf('r1500')]).toEqual([undefined, undefined]);
    writePlaces(list, from(0));
    vi.runAllTimers();
    expect(beforeOf('r2')).toBeUndefined();
  });
});

describe('a row that only stands elsewhere', () => {
  const picture = (id: string, more: object = {}) =>
    ({
      ...{ id, kind: 'media', label: `Placeholder ${id}`, mediaId: id, media: 'image' },
      ...{ missing: false, unplayable: null, durationMs: null, timers: [], ...more },
    }) as unknown as PlaylistItemInfo;
  const only = (items: PlaylistItemInfo[], id: string) => {
    const found = playlistRows(items, new Map(), new Set()).find((r) => r.key === id);
    if (!found || found.kind === 'slide') throw new Error('no such row');
    return found;
  };
  const [a, b] = [picture('a'), picture('b')];

  it('is the same row, and is not once it is something else', () => {
    expect(sameRowAnywhere(only([a, b], 'b'), only([b], 'b'))).toBe(true);
    expect(sameRowAnywhere(only([a, b], 'b'), only([a, picture('b')], 'b'))).toBe(false);
  });
});

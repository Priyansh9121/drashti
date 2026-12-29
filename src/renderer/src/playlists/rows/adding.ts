import type { NewItem, PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { useLibrary, useMedia } from '../../library/list/library-store';

/*
 * What was added to the open playlist before Main has it (alpha.33): each is shown in its place as its row will be, from
 * what the library says of it. It is never one of the playlist's items: it has no number, cannot be pressed, and Next
 * does not know of it, for only Main says what can go up.
 */

export interface Adding {
  key: string;
  playlistId: string;
  /** The row they come after; null: before all; undefined: at the end. */
  under: string | null | undefined;
  /** The one put in the same place just before it, and not in yet: it comes after that. */
  follows: Adding | null;
  /** As their rows will be, and what of them has no row yet. */
  made: PlaylistItemInfo[];
  left: PlaylistItemInfo[];
  /** The rows there as they were added, never theirs. */
  had: ReadonlySet<string>;
  /** Their rows, as soon as the list has them. */
  has: string[];
}

/** Which add each row came from, once Main has said so. */
const cameFrom = new Map<string, string>();
const idsOf = new Map<string, readonly string[]>();
/** Main has put them in as these rows. */
export function addedAs({ key }: Adding, ids: readonly string[]): void {
  idsOf.set(key, ids);
  for (const id of ids) cameFrom.set(id, key);
}
/** The rows of those before it in its place, in their order: of one refused, none. */
const before = ({ follows }: Adding): string[] =>
  follows === null ? [] : [...before(follows), ...(idsOf.get(follows.key) ?? [])];

/** Where it goes among the rows as Main has them by now; null: at the end. */
export function placeOf(add: Adding, items: readonly PlaylistItemInfo[]): number | null {
  if (add.under === undefined) return null;
  const first = before(add);
  const last = items.findIndex((i) => i.id === first.at(-1)) + 1;
  if (last > 0) return last;
  const under = items.findIndex((i) => i.id === add.under) + 1;
  // The row it was put under is gone meanwhile: at the end, as it is shown.
  return under === 0 && add.under !== null ? null : under;
}

let count = 0;

function asRow(what: NewItem, id: string): PlaylistItemInfo | null {
  if (what.kind === 'header') return { id, kind: 'header', label: what.label, color: null };
  if (what.kind === 'presentation') {
    const it = useLibrary.getState().presentations.find((p) => p.id === what.presentationId);
    if (!it) return null;
    const { name, slideCount } = it;
    return {
      ...{ id, kind: 'presentation', label: name, presentationId: it.id, presentationName: name },
      ...{ order: { mode: 'presentation' }, arrangementName: null, timers: [], slideCount },
    };
  }
  if (what.kind !== 'media') return null;
  const it = useMedia.getState().media.find((m) => m.id === what.mediaId);
  if (!it) return null;
  const { name, kind: media, missing, unplayable, durationMs } = it;
  return {
    ...{ id, kind: 'media', label: name, mediaId: it.id, media, missing, unplayable, timers: [] },
    ...(durationMs === undefined ? {} : { durationMs }),
  };
}

/** Null when the library does not say what one of them is: then Main is waited for. */
export function newAdding(
  playlistId: string,
  { items, adding }: { items: readonly PlaylistItemInfo[]; adding: readonly Adding[] },
  at: number | null,
  what: readonly NewItem[],
): Adding | null {
  const key = `adding-${String(++count)}`;
  const made = what.flatMap((one, i) => asRow(one, `${key}-${String(i)}`) ?? []);
  if (made.length < what.length) return null;
  const under = at === null ? undefined : at === 0 ? null : items[at - 1]?.id;
  const follows = adding.findLast((a) => a.under === under) ?? null;
  const had = new Set(items.map((i) => i.id));
  return { key, playlistId, under, follows, made, left: made, had, has: [] };
}

const same = (row: PlaylistItemInfo, one: PlaylistItemInfo): boolean =>
  (row.kind === 'presentation' && one.kind === 'presentation' && row.presentationId === one.presentationId) ||
  (row.kind === 'media' && one.kind === 'media' && row.mediaId === one.mediaId) ||
  (row.kind === 'header' && one.kind === 'header' && row.label === one.label);

interface Laid {
  items: PlaylistItemInfo[];
  adding: Adding[];
}

/** Those of `add` that have no row yet; each row that came in since is one's, never two's. Main tells before it answers. */
export function layAdding<T extends Laid>(now: T, add: Adding): T {
  const others = now.adding.filter((a) => a.key !== add.key);
  const taken = new Set(others.flatMap((a) => a.has));
  const mine = (id: string) =>
    !add.had.has(id) && !taken.has(id) && (cameFrom.get(id) ?? add.key) === add.key;
  const came = now.items.filter((i) => mine(i.id));
  const has: string[] = [];
  const left = add.made.filter((one) => {
    const at = came.findIndex((row) => same(row, one));
    const [row] = at < 0 ? [] : came.splice(at, 1);
    if (row) has.push(row.id);
    return !row;
  });
  const there = new Set(now.items.map((i) => i.id));
  const last = before(add).findLast((id) => there.has(id));
  const under = last ?? others.find((a) => a.key === add.follows?.key)?.under ?? add.under;
  return { ...now, adding: [...others, { ...add, under, left, has }] };
}

/** Main has them: rows like any other, before the list is read again, so a place asked for next is counted with them. */
export function landed<T extends Laid>(now: T, add: Adding, at: number | null): T {
  const there = new Set(now.items.map((i) => i.id));
  const ids = idsOf.get(add.key) ?? [];
  const rows = add.made.flatMap((row, i) => {
    const id = ids[i];
    return id === undefined || there.has(id) ? [] : [{ ...row, id }];
  });
  const items = [...now.items];
  items.splice(at ?? items.length, 0, ...rows);
  return { ...now, items, adding: now.adding.filter((a) => a.key !== add.key) };
}

/** Taken out again: what of it was on its way, and its rows. */
export function withoutAdding<T extends Laid>(now: T, key: string): T {
  const gone = new Set([...(idsOf.get(key) ?? []), ...(now.adding.find((a) => a.key === key)?.has ?? [])]);
  return {
    ...now,
    items: now.items.filter((i) => !gone.has(i.id)),
    adding: now.adding.filter((a) => a.key !== key),
  };
}

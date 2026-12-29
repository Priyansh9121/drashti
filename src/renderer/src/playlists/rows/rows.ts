import type { PresentationDoc, SlideInfo } from '../../../../shared/library/library';
import type { RenderSlide } from '../../../../shared/slides/model';
import { itemPlayOrder, type OrderedSlide, playOrder } from '../../../../shared/playlists/order';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';

/*
 * The playlist is where things go live (Session 55, Part 4): its rows, as the middle shows them. A presentation (a
 * PDF, a PowerPoint or Keynote deck, or Drashti's own) is its name, which folds, with one row a slide under it,
 * "<name>_1" to "<name>_N", a text slide's row saying its first line too; a picture, a video, a sound and a video
 * input are a row each; a header and a slot are rows that never go up. One click on a row puts it up (the middle's
 * components do that). Every row that goes up has a number, for jumping to it from the keyboard (operator/keys/jump.ts):
 * folded ones keep theirs, so a number never moves while the playlist stays as it is. With no playlist open, the
 * library's chosen presentation shows as rows the same way (presentationRows). Part 4b: an item's own order of slides
 * (a slide's row dragged within its deck, or out of it into an item of its own) shows its slides in that order, each
 * row keeping its name ("<name>_N", N its own place among the presentation's slides) wherever it is dragged.
 */

/** An item whose slides are rows under its name: a presentation, or a Shastra passage. */
export type GroupItem = Extract<PlaylistItemInfo, { kind: 'presentation' | 'shastra' }>;

/**
 * Whether a presentation's slides are there to show: read, still being read, not read (Try again), or gone (removed
 * from the library, or a passage whose text is not loaded).
 */
export type RowsRead = 'ready' | 'loading' | 'unread' | 'gone';

export type MiddleRow =
  /** A picture, video, sound, video input, header or slot: one row (numbered when it can go up). */
  | { kind: 'item'; key: string; item: PlaylistItemInfo; index: number; number: number | null }
  /** A presentation's or a passage's name, which folds its slides. */
  | {
      kind: 'group';
      key: string;
      item: GroupItem;
      index: number;
      folded: boolean;
      read: RowsRead;
      /** How many slides it has (0 until read). */
      count: number;
    }
  /** One of its slides. */
  | {
      kind: 'slide';
      key: string;
      /** The playlist item it plays from; null for the library's chosen presentation. */
      item: GroupItem | null;
      /** The item's place in the playlist (-1 for the library's). */
      index: number;
      presentationId: string;
      /**
       * The order it plays in (an arrangement, null for every slide, or "item:<id>" for its item's own order of
       * slides), as the engine's goLive takes it.
       */
      arrangementId: string | null;
      at: OrderedSlide;
      number: number;
      /** "<name>_N". */
      label: string;
      /** A text slide's first line ('' for a picture's). */
      line: string;
      /** The first slide each time its group comes up (its name shown there, as the slide grid did). */
      firstOfRun: boolean;
      /** Under a folded name: still numbered, not shown. */
      hidden: boolean;
    };

/** A slide's name in the rows: "<name>_N" (N from 1). */
export function slideName(name: string, position: number): string {
  return `${name}_${String(position + 1)}`;
}

/** A slide's first line of words, trimmed: from its first text that has any ('' for a picture alone). */
export function firstLine(slide: RenderSlide): string {
  for (const el of slide.elements) {
    if (el.kind !== 'text') continue;
    const line = el.text
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l !== '');
    if (line !== undefined) return line;
  }
  return '';
}

/**
 * The slides a playlist item plays, in its order, as the engine plays them: the item's own (an arrangement, every
 * slide, or this playlist's own order of its slides, Part 4b), else the presentation's.
 */
export function itemOrder(
  item: GroupItem,
  doc: PresentationDoc,
): { arrangementId: string | null; slides: OrderedSlide[] } {
  return item.kind === 'shastra'
    ? playOrder(doc, doc.selectedArrangementId)
    : itemPlayOrder(doc, item.order, item.id);
}

/**
 * A slide's row name, "<name>_N": N its place in the order it plays, or, in an item's own order of slides (Part 4b),
 * its own place among the presentation's slides, so a slide's row keeps its name wherever it is dragged.
 */
export function rowName(name: string, item: GroupItem | null, at: OrderedSlide): string {
  const own = item?.kind === 'presentation' && item.order.mode === 'slides';
  return slideName(name, own ? at.slide.index : at.position);
}

/** The library's id of what a group row's slides come from. */
export function groupDocId(item: GroupItem): string {
  return item.kind === 'presentation' ? item.presentationId : item.passageId;
}

/** The name its slides' rows are called by. */
export function groupName(item: GroupItem, doc: PresentationDoc | null): string {
  if (item.kind === 'presentation') return item.presentationName ?? item.label;
  return doc?.name ?? item.label;
}

/** Whether a row of this item is numbered (it can be put up from it, or says why not). */
const numbered = (item: PlaylistItemInfo): boolean => item.kind === 'media' || item.kind === 'input';

/**
 * Each item's slides in order, kept while its item and its presentation are the same objects (responsiveness, owner's
 * item 7): its rows' slides stay the same objects, so a row draws again only when it changed, not each time another
 * presentation of the playlist is read (one by one as it opens, all of them at each library change).
 */
const orders = new WeakMap<PresentationDoc, WeakMap<GroupItem, ReturnType<typeof itemOrder>>>();
function keptOrder(item: GroupItem, doc: PresentationDoc): ReturnType<typeof itemOrder> {
  const byItem = orders.get(doc) ?? new WeakMap<GroupItem, ReturnType<typeof itemOrder>>();
  orders.set(doc, byItem);
  const had = byItem.get(item);
  if (had) return had;
  const order = itemOrder(item, doc);
  const kept = { arrangementId: order.arrangementId, slides: order.slides.map(keptAt) };
  byItem.set(item, kept);
  return kept;
}

/**
 * Each row's `at` kept as it was (alpha.27 F3b): SlideRow's body is memoised on it, and an order built afresh (its
 * presentation read again with one slide changed, or its item changed in what its rows do not show) gave every row a
 * new one, so every body drew again. An `at` with the very same slide, at the same place, in the same run of the same
 * group (its name and colour too), is the one made for it before. Below a slide put in or taken out each place moved
 * on, so those rows draw again: their numbers and names did change. Held by the slide, weakly: a presentation let go
 * of (the library's, a playlist's) takes its rows' `at`s with it. Every part of an `at` is compared: AT_SAME names
 * each, and the build fails for one it leaves out (ui3's review of F3b, NIT 1).
 */
const madeAts = new WeakMap<SlideInfo, OrderedSlide[]>();
/** The most places one slide keeps an `at` for: a chorus sung this many times, over every list that shows it. */
const ATS_PER_SLIDE = 64;

/** How a part is told the same as before. */
type Same<T> = (was: T, now: T) => boolean;
/** A test for each part of a T, none left out: a part added to T fails the build until it is named. */
type PartsSame<T> = { readonly [K in keyof T]-?: Same<T[K]> };
function isSame<T>(was: T, now: T): boolean {
  return was === now;
}
function partsSame<T extends object>(parts: PartsSame<T>, was: T, now: T): boolean {
  return (Object.keys(parts) as (keyof T)[]).every((k) => parts[k](was[k], now[k]));
}
const GROUP_SAME = { id: isSame, name: isSame, color: isSame } satisfies PartsSame<OrderedSlide['group']>;
const AT_SAME = {
  slide: isSame,
  position: isSame,
  occurrence: isSame,
  group: (was, now) => partsSame<OrderedSlide['group']>(GROUP_SAME, was, now),
} satisfies PartsSame<OrderedSlide>;

function keptAt(at: OrderedSlide): OrderedSlide {
  const made = madeAts.get(at.slide) ?? [];
  const same = made.find((was) => partsSame<OrderedSlide>(AT_SAME, was, at));
  if (same) return same;
  made.push(at);
  if (made.length > ATS_PER_SLIDE) made.shift();
  madeAts.set(at.slide, made);
  return at;
}

/**
 * A slide row's key, React's and Find's: its slide in its group's run, never its place in the order (alpha.27 F3). Keyed
 * by place, a slide put in near the top handed every row below it its neighbour's slide, and each drew its picture
 * again; keyed by the slide, each row keeps its own. A slide an item's own order names twice in one run is told apart
 * by its count there.
 */
function slideKeys(owner: string, slides: readonly OrderedSlide[]): string[] {
  const seen = new Map<string, number>();
  return slides.map((at) => {
    const key = `${owner}/${at.group.id}/${String(at.occurrence)}/${at.slide.id}`;
    const times = seen.get(key) ?? 0;
    seen.set(key, times + 1);
    return times === 0 ? key : `${key}#${String(times)}`;
  });
}

/** A presentation's slides as rows, in an order, numbered on from `from`. */
function slideRows(
  doc: PresentationDoc,
  item: GroupItem | null,
  index: number,
  order: { arrangementId: string | null; slides: OrderedSlide[] },
  name: string,
  from: number,
  hidden: boolean,
): Extract<MiddleRow, { kind: 'slide' }>[] {
  const keys = slideKeys(item?.id ?? doc.id, order.slides);
  return order.slides.map((at, i) => {
    const before = order.slides[i - 1];
    return {
      kind: 'slide',
      key: keys[i] ?? `${item?.id ?? doc.id}/${String(at.position)}`,
      item,
      index,
      presentationId: doc.id,
      arrangementId: order.arrangementId,
      at,
      number: from + i,
      label: rowName(name, item, at),
      line: firstLine(at.slide.slide),
      firstOfRun: before?.group.id !== at.group.id || before.occurrence !== at.occurrence,
      hidden,
    };
  });
}

/**
 * A playlist's rows: `docs` holds each presentation's slides by its id (null: they could not be read; left out:
 * still being read), and `folded` the items whose slides are folded under their names.
 */
export function playlistRows(
  items: readonly PlaylistItemInfo[],
  docs: ReadonlyMap<string, PresentationDoc | null>,
  folded: ReadonlySet<string>,
): MiddleRow[] {
  const rows: MiddleRow[] = [];
  let next = 1;
  items.forEach((item, index) => {
    if (item.kind !== 'presentation' && item.kind !== 'shastra') {
      const number = numbered(item) ? next++ : null;
      rows.push({ kind: 'item', key: item.id, item, index, number });
      return;
    }
    const gone = item.kind === 'presentation' ? item.presentationName === null : item.missing;
    const doc = gone ? undefined : docs.get(groupDocId(item));
    const read: RowsRead = gone ? 'gone' : doc === undefined ? 'loading' : doc === null ? 'unread' : 'ready';
    const isFolded = folded.has(item.id);
    const slides = doc
      ? slideRows(doc, item, index, keptOrder(item, doc), groupName(item, doc), next, isFolded)
      : [];
    next += slides.length;
    rows.push({
      kind: 'group',
      key: item.id,
      item,
      index,
      folded: isFolded,
      read,
      count: slides.length,
    });
    rows.push(...slides);
  });
  return rows;
}

/**
 * A Repeat Slides playlist's rows (Session 26d): its steps come from the playlist's own presentation (`doc`, the
 * engine's `repeat:<id>`), each presentation's under its name; a picture is a row of its own. A click on a step starts
 * it going round from there. A step's row is keyed by the step's name, which main gives by its slide (alpha.27 F3c),
 * so a slide put in or taken out leaves every other row its own; and its `at` is kept as it was, so a body draws again
 * only when what it shows changed (the steps read again with one slide's words changed, or another presentation's).
 */
export function repeatRows(
  items: readonly PlaylistItemInfo[],
  doc: PresentationDoc | null | undefined,
  folded: ReadonlySet<string>,
): MiddleRow[] {
  const rows: MiddleRow[] = [];
  const order = doc ? playOrder(doc, null) : null;
  let next = 1;
  items.forEach((item, index) => {
    if (item.kind !== 'presentation' && item.kind !== 'shastra') {
      const number = item.kind === 'media' ? next++ : null;
      rows.push({ kind: 'item', key: item.id, item, index, number });
      return;
    }
    const steps = order?.slides.filter((s) => s.group.id === item.id).map(keptAt) ?? [];
    const isFolded = folded.has(item.id);
    const name = groupName(item, null);
    rows.push({
      kind: 'group',
      key: item.id,
      item,
      index,
      folded: isFolded,
      read: doc === undefined ? 'loading' : doc === null ? 'unread' : steps.length > 0 ? 'ready' : 'gone',
      count: steps.length,
    });
    steps.forEach((at, i) => {
      rows.push({
        kind: 'slide',
        key: at.slide.id,
        item,
        index,
        presentationId: doc?.id ?? '',
        arrangementId: null,
        at,
        number: next++,
        label: slideName(name, i),
        line: firstLine(at.slide.slide),
        firstOfRun: i === 0,
        hidden: isFolded,
      });
    });
  });
  return rows;
}

/** The library's chosen presentation as rows, with no playlist open: a slide a row, numbered from 1. */
export function presentationRows(doc: PresentationDoc, arrangementId: string | null): MiddleRow[] {
  const order = playOrder(doc, arrangementId);
  return slideRows(doc, null, -1, { ...order, slides: order.slides.map(keptAt) }, doc.name, 1, false);
}

/** Two middle rows that show the same: made afresh for every presentation read, their parts are the ones kept. */
export const sameMiddleRow = (a: MiddleRow, b: MiddleRow): boolean =>
  a === b || (Object.keys(b) as (keyof MiddleRow)[]).every((k) => a[k] === b[k]);

/** The same item's row, wherever it now stands: its place aside, and its number, where it has one in both. */
export const sameRowAnywhere = (
  was: Exclude<MiddleRow, SlideMiddleRow>,
  now: Exclude<MiddleRow, SlideMiddleRow>,
): boolean =>
  was.kind === 'item' && now.kind === 'item'
    ? was.item === now.item && (was.number === null) === (now.number === null)
    : sameMiddleRow({ ...was, index: now.index }, now);

export type SlideMiddleRow = Extract<MiddleRow, { kind: 'slide' }>;

/** The same slides in the same order, wherever their deck now stands: its place and their numbers aside. */
export const sameSlidesAnywhere = (was: readonly SlideMiddleRow[], now: readonly SlideMiddleRow[]): boolean =>
  was.length === now.length &&
  now.every((r, i) => {
    const had = was[i];
    return had !== undefined && sameMiddleRow({ ...had, index: r.index, number: r.number }, r);
  });

/** Every numbered row, in order: what a typed number puts up. */
export function rowNumbers(rows: readonly MiddleRow[]): { number: number; key: string }[] {
  return rows.flatMap((r) =>
    r.kind === 'slide' || (r.kind === 'item' && r.number !== null)
      ? [{ number: r.number ?? 0, key: r.key }]
      : [],
  );
}

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupInfo, PresentationDoc, SlideInfo } from '../../../shared/library';
import type { RenderSlide } from '../../../shared/model';
import { playOrder } from '../../../shared/order';
import type { PlaylistItemInfo } from '../../../shared/playlists';
import { selectPresentation, useLibrary } from '../library/library-store';
import { SlideView } from '../render/SlideView';
import { readDocAgain, useDocs } from './docs-store';
import { type MiddleRow, playlistRows, presentationRows } from './rows';
import { SlideRow } from './SlideRow';

/*
 * A slide put in near the top of a long presentation, or taken out (alpha.27 F3, reports/n-a27-insertredraw.md;
 * found by N29, n-a27-keepsame.md §5 (c)): the presentation is read again as it is saved, and each row whose picture
 * is given another slide object draws it again (SlideView is memoised on its slide). Rows were keyed by their place
 * in the order and the slides kept by their place in their group, so every row below the change was handed its
 * neighbour's slide and drew again: 239 of the long kirtan's 241. Each row must keep its own slide's picture: only the
 * slide put in is drawn (mounted), and nothing else, through both stores (the library's chosen presentation and a
 * playlist's). Placeholder content only.
 *
 * The rows' own parts (alpha.27 F3b, reports/n-a27-rowbodies.md): SlideRow's body is memoised on what it shows (its
 * number, name, first line, its slide's `at`; slide-row-body.ts), and each read built every row's `at` afresh, so one
 * slide's words changed drew all 241 bodies again. A body must draw again only where what it shows changed: the row
 * changed, or its number and name moved on below a slide put in or taken out.
 */

const VERSES = 60;
const LONG_ROWS = 1 + VERSES * 4;

type Shape = 'kirtan' | 'one group';
type Change = 'none' | 'insert' | 'remove' | 'edit';

const words = (id: string, text: string): RenderSlide => ({
  id,
  width: 1920,
  height: 1080,
  background: '#000000',
  elements: [
    {
      id: `${id}-t`,
      kind: 'text',
      frame: { x: 120, y: 80, width: 1680, height: 900 },
      text,
      lang: 'en',
      style: {
        fontFamily: null,
        fontSize: 72,
        fontWeight: 400,
        color: '#ffffff',
        align: 'center',
        verticalAlign: 'middle',
        lineHeight: 1.2,
        shadow: false,
      },
    },
  ],
});

/** A slide's words (`edited`: the words changed), new objects at every call, as a read over IPC brings them. */
const slide = (id: string, edited = false): RenderSlide =>
  words(id, `Placeholder words of ${id}${edited ? ', changed' : ''}\nPlaceholder line two`);

/**
 * The long kirtan as the library sends it: a chorus and 60 verses of three slides, played chorus, verse, chorus, …
 * (responsiveness.spec.ts's, 241 rows); or one group of 241 slides with no arrangement (a deck or a PDF). The change
 * is to its second group's second slide (verse 1's), or the one group's third: put a slide in before it, take it out,
 * or change its words.
 */
function longDoc(shape: Shape, change: Change): PresentationDoc {
  const groups: { id: string; name: string; ids: string[] }[] =
    shape === 'kirtan'
      ? [
          { id: 'g-chorus', name: 'Chorus', ids: ['chorus'] },
          ...Array.from({ length: VERSES }, (_, v) => ({
            id: `g-verse-${String(v + 1)}`,
            name: `Verse ${String(v + 1)}`,
            ids: [1, 2, 3].map((s) => `v${String(v + 1)}-s${String(s)}`),
          })),
        ]
      : [{ id: 'g-all', name: '', ids: Array.from({ length: LONG_ROWS }, (_, i) => `s${String(i + 1)}`) }];
  const [group, at] = shape === 'kirtan' ? [1, 1] : [0, 2];
  const target = groups[group];
  if (!target) throw new Error('no such group');
  const changed = target.ids[at] ?? '';
  if (change === 'insert') target.ids.splice(at, 0, 'put-in');
  if (change === 'remove') target.ids.splice(at, 1);
  let index = 0;
  const infos: GroupInfo[] = groups.map((g) => ({
    id: g.id,
    name: g.name,
    color: null,
    slides: g.ids.map((id): SlideInfo => ({
      id,
      index: index++,
      label: '',
      notes: '',
      slide: slide(id, change === 'edit' && id === changed),
      cues: [],
      transition: null,
      autoAdvanceMs: null,
      macroId: null,
    })),
  }));
  const kirtan = shape === 'kirtan';
  return {
    id: 'long',
    name: 'Placeholder long kirtan',
    width: 1920,
    height: 1080,
    groups: infos,
    arrangements: kirtan
      ? [
          {
            id: 'a-sung',
            name: 'As sung',
            groupIds: [
              'g-chorus',
              ...Array.from({ length: VERSES }, (_, v) => [`g-verse-${String(v + 1)}`, 'g-chorus']).flat(),
            ],
          },
        ]
      : [],
    selectedArrangementId: kirtan ? 'a-sung' : null,
    transition: null,
    loop: false,
    kirtan: null,
    source: null,
  };
}

const ITEM: PlaylistItemInfo = {
  id: 'i-long',
  kind: 'presentation',
  label: 'Placeholder long kirtan',
  presentationId: 'long',
  presentationName: 'Placeholder long kirtan',
  order: { mode: 'presentation' },
  arrangementName: null,
  timers: [],
};

/** What the library sends now for the long presentation: a new copy at every read. */
let served: () => PresentationDoc = () => longDoc('kirtan', 'none');

type Path = 'library' | 'playlist';

/** The library's rows by the doc they were made from, as Middle.tsx's `useMemo(…, [doc])` keeps them. */
const libraryRows = new WeakMap<PresentationDoc, MiddleRow[]>();

/** The rows the middle draws for the long presentation, read again through `path`'s store. */
async function readRows(path: Path): Promise<MiddleRow[]> {
  if (path === 'library') {
    await selectPresentation('long');
    const doc = useLibrary.getState().doc;
    if (!doc) throw new Error('nothing read');
    const had = libraryRows.get(doc);
    if (had) return had;
    const rows = presentationRows(doc, doc.selectedArrangementId);
    libraryRows.set(doc, rows);
    return rows;
  }
  await readDocAgain('long');
  return playlistRows([ITEM], new Map(Object.entries(useDocs.getState().docs)), new Set());
}

type SlideRow = Extract<MiddleRow, { kind: 'slide' }>;
const slideRows = (rows: readonly MiddleRow[]) =>
  new Map(rows.filter((r): r is SlideRow => r.kind === 'slide').map((r) => [r.key, r]));

/** Each row (by its key, as React matches them) before and after: whose picture draws again, comes, goes. */
function compare(before: readonly MiddleRow[], after: readonly MiddleRow[]) {
  const was = slideRows(before);
  const now = slideRows(after);
  let kept = 0;
  let drawnAgain = 0;
  let bodiesAgain = 0;
  let bodiesNeedless = 0;
  const pictures: RenderSlide[] = [];
  for (const [key, row] of now) {
    const had = was.get(key);
    if (!had) continue;
    if (had.at.slide.slide === row.at.slide.slide) kept += 1;
    else {
      drawnAgain += 1;
      pictures.push(row.at.slide.slide);
    }
    // The row's own parts, as SlideRow's body is memoised on them (React.memo: each prop the same object or value).
    const again =
      had.at !== row.at ||
      had.number !== row.number ||
      had.label !== row.label ||
      had.line !== row.line ||
      had.firstOfRun !== row.firstOfRun ||
      had.hidden !== row.hidden ||
      had.item?.id !== row.item?.id;
    // What the body shows changed: its number, name, first line, group's name, its place, run, group or slide.
    const shows =
      had.number !== row.number ||
      had.label !== row.label ||
      had.line !== row.line ||
      had.firstOfRun !== row.firstOfRun ||
      had.hidden !== row.hidden ||
      had.at.position !== row.at.position ||
      had.at.occurrence !== row.at.occurrence ||
      had.at.group.id !== row.at.group.id ||
      had.at.group.name !== row.at.group.name ||
      had.at.group.color !== row.at.group.color ||
      had.at.slide !== row.at.slide;
    if (again) bodiesAgain += 1;
    if (again && !shows) bodiesNeedless += 1;
  }
  const mounted = [...now.keys()].filter((k) => !was.has(k)).length;
  const unmounted = [...was.keys()].filter((k) => !now.has(k)).length;
  return { rows: now.size, kept, drawnAgain, mounted, unmounted, bodiesAgain, bodiesNeedless, pictures };
}

async function measure(path: Path, shape: Shape, change: Change) {
  served = () => longDoc(shape, 'none');
  const before = await readRows(path);
  served = () => longDoc(shape, change);
  const after = await readRows(path);
  const { pictures, ...counts } = compare(before, after);
  console.log(`INSERT-REDRAW ${JSON.stringify({ path, shape, change, ...counts })}`);
  return { ...counts, pictures };
}

beforeEach(() => {
  vi.stubGlobal('window', {
    drashti: { library: { getPresentation: () => Promise.resolve(served()) } },
  });
  useLibrary.setState({
    selectedId: null,
    doc: null,
    marked: [],
    anchorId: null,
    item: null,
    unreadId: null,
  });
  useDocs.setState({ docs: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each<[Path, Shape]>([
  ['library', 'kirtan'],
  ['library', 'one group'],
  ['playlist', 'kirtan'],
  ['playlist', 'one group'],
])('the long presentation read again, %s, %s', (path, shape) => {
  it('a slide put in near the top: only it is drawn, and every other row keeps its picture', async () => {
    const r = await measure(path, shape, 'insert');
    expect({ rows: r.rows, drawnAgain: r.drawnAgain, mounted: r.mounted, unmounted: r.unmounted }).toEqual({
      rows: LONG_ROWS + 1,
      drawnAgain: 0,
      mounted: 1,
      unmounted: 0,
    });
  });

  it('a slide taken out near the top: only its row goes, and every other row keeps its picture', async () => {
    const r = await measure(path, shape, 'remove');
    expect({ rows: r.rows, drawnAgain: r.drawnAgain, mounted: r.mounted, unmounted: r.unmounted }).toEqual({
      rows: LONG_ROWS - 1,
      drawnAgain: 0,
      mounted: 0,
      unmounted: 1,
    });
  });

  it('one slide’s words changed: that picture alone draws again (the measure sees a real change)', async () => {
    const r = await measure(path, shape, 'edit');
    expect({ rows: r.rows, drawnAgain: r.drawnAgain, mounted: r.mounted, unmounted: r.unmounted }).toEqual({
      rows: LONG_ROWS,
      drawnAgain: 1,
      mounted: 0,
      unmounted: 0,
    });
  });

  it('read again unchanged: nothing draws again, not even a row’s own parts', async () => {
    const r = await measure(path, shape, 'none');
    expect({ drawnAgain: r.drawnAgain, bodiesAgain: r.bodiesAgain, mounted: r.mounted }).toEqual({
      drawnAgain: 0,
      bodiesAgain: 0,
      mounted: 0,
    });
  });
});

it('an `at` holds only what rows.ts keeps it by (keptAt), so a kept one is the same in every part', () => {
  // A part added to OrderedSlide must be compared in keptAt too, or a kept `at` could show it as it was.
  const at = playOrder(longDoc('kirtan', 'none'), 'a-sung').slides[0];
  expect(Object.keys(at ?? {}).sort()).toEqual(['group', 'occurrence', 'position', 'slide']);
  expect(Object.keys(at?.group ?? {}).sort()).toEqual(['color', 'id', 'name']);
});

describe.each<[Path, Shape]>([
  ['library', 'kirtan'],
  ['library', 'one group'],
  ['playlist', 'kirtan'],
  ['playlist', 'one group'],
])('the long presentation read again, %s, %s: the rows’ own parts (F3b)', (path, shape) => {
  it('one slide’s words changed: that row’s body alone draws again', async () => {
    const r = await measure(path, shape, 'edit');
    expect({ bodiesAgain: r.bodiesAgain, bodiesNeedless: r.bodiesNeedless }).toEqual({
      bodiesAgain: 1,
      bodiesNeedless: 0,
    });
  });

  it('a slide put in near the top: the two rows above keep their bodies; each row below draws again, its number and name moved on', async () => {
    const r = await measure(path, shape, 'insert');
    expect({ bodiesAgain: r.bodiesAgain, bodiesNeedless: r.bodiesNeedless }).toEqual({
      bodiesAgain: LONG_ROWS - 2,
      bodiesNeedless: 0,
    });
  });

  it('a slide taken out near the top: the two rows above keep their bodies; each row below draws again, its number and name moved back', async () => {
    const r = await measure(path, shape, 'remove');
    expect({ bodiesAgain: r.bodiesAgain, bodiesNeedless: r.bodiesNeedless }).toEqual({
      bodiesAgain: LONG_ROWS - 3,
      bodiesNeedless: 0,
    });
  });
});

it('a playlist item changed in what its rows do not show (a timer cue), its presentation the same: no row’s body draws again', async () => {
  served = () => longDoc('kirtan', 'none');
  const before = await readRows('playlist');
  const docs = new Map(Object.entries(useDocs.getState().docs));
  const changed: PlaylistItemInfo = { ...ITEM, timers: [{ timerId: 'placeholder-timer', action: 'start' }] };
  const after = playlistRows([changed], docs, new Set());
  const { pictures, ...counts } = compare(before, after);
  console.log(
    `INSERT-REDRAW ${JSON.stringify({ path: 'playlist', shape: 'kirtan', change: 'item timer', ...counts })}`,
  );
  expect(pictures).toHaveLength(0);
  expect({ bodiesAgain: counts.bodiesAgain, bodiesNeedless: counts.bodiesNeedless }).toEqual({
    bodiesAgain: 0,
    bodiesNeedless: 0,
  });
});

it('what drawing the pictures again costs here: React’s render of them alone (the text fitting is not in it)', async () => {
  served = () => longDoc('kirtan', 'none');
  const rows = [...slideRows(await readRows('library')).values()];
  const pictures = rows.map((r) => r.at.slide.slide);
  const times: number[] = [];
  for (let round = 0; round < 7; round++) {
    const t0 = performance.now();
    for (const p of pictures) renderToStaticMarkup(createElement(SlideView, { slide: p }));
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  console.log(
    `INSERT-REDRAW-COST ${JSON.stringify({ pictures: pictures.length, minMs: times[0], medianMs: times[3] })}`,
  );
  expect(pictures).toHaveLength(LONG_ROWS);
});

it('what drawing the rows’ bodies again costs here: React’s render of them alone (no picture: its box is 0 on a server)', async () => {
  served = () => longDoc('kirtan', 'none');
  const rows = [...slideRows(await readRows('library')).values()];
  const onClick = () => undefined;
  const times: number[] = [];
  for (let round = 0; round < 7; round++) {
    const t0 = performance.now();
    for (const r of rows)
      renderToStaticMarkup(
        createElement(SlideRow, {
          number: r.number,
          label: r.label,
          line: r.line,
          at: r.at,
          firstOfRun: r.firstOfRun,
          live: false,
          onClick,
        }),
      );
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  console.log(
    `INSERT-REDRAW-BODY-COST ${JSON.stringify({ bodies: rows.length, minMs: times[0], medianMs: times[3] })}`,
  );
  expect(rows).toHaveLength(LONG_ROWS);
});

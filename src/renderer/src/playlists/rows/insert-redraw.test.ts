import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupInfo, PresentationDoc, SlideInfo } from '../../../../shared/library/library';
import type { RenderSlide } from '../../../../shared/slides/model';
import { itemPlayOrder, playOrder } from '../../../../shared/playlists/order';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { selectPresentation, useLibrary } from '../../library/list/library-store';
import { SlideView } from '../../render/slide/SlideView';
import { readDocAgain, useDocs } from '../panel/docs-store';
import { type MiddleRow, playlistRows, presentationRows, repeatRows, sameSlidesAnywhere } from './rows';
import { NumbersBefore, SlideRow } from './SlideRow';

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
 *
 * A Repeat Slides playlist's steps (alpha.27 F3c, reports/n-a27-repeatkeys.md): the same, in the open playlist's grid
 * (repeatRows) and the library's (the steps shown as a presentation). Main names a step by its slide
 * (main/playlists/repeat-slides.ts, pinned by its test); its rows must keep their pictures and bodies as above.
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
  const doc = longDoc('kirtan', 'none');
  const ats = [
    playOrder(doc, 'a-sung').slides[0],
    itemPlayOrder(doc, { mode: 'slides', slideIds: ['chorus'] }, 'i-own').slides[0],
  ];
  for (const at of ats) {
    expect(Object.keys(at ?? {}).sort()).toEqual(['group', 'occurrence', 'position', 'slide']);
    expect(Object.keys(at?.group ?? {}).sort()).toEqual(['color', 'id', 'name']);
  }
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

/** A Repeat Slides playlist (Session 26d) going round a deck of 120 pages and a presentation of 60 slides. */
const REPEAT_ID = 'repeat:placeholder-lobby';
const DECK_PAGES = 120;
const WORDS_SLIDES = 60;
const repeatItem = (id: string, presentationId: string, name: string): PlaylistItemInfo => ({
  id,
  kind: 'presentation',
  label: name,
  presentationId,
  presentationName: name,
  order: { mode: 'presentation' },
  arrangementName: null,
  timers: [],
});
const REPEAT_ITEMS = [
  repeatItem('deckItem', 'deck', 'Placeholder deck'),
  repeatItem('wordsItem', 'words', 'Placeholder words'),
];
type StepNames = 'by place' | 'by slide';

/**
 * Its steps as main sends them for the grid (main/playlists/repeat-slides.ts `doc`): a group an item, a step a slide,
 * each step's picture the slide's with the step's name. `names`: as main named them before F3c (by place) or after (by
 * slide). The change is to the deck's third page.
 */
function repeatDoc(names: StepNames, change: Change): PresentationDoc {
  const deck = Array.from({ length: DECK_PAGES }, (_, i) => `page${String(i + 1)}`);
  const changed = deck[2] ?? '';
  if (change === 'insert') deck.splice(2, 0, 'put-in');
  if (change === 'remove') deck.splice(2, 1);
  const parts = [
    { item: 'deckItem', name: 'Placeholder deck', ids: deck },
    {
      item: 'wordsItem',
      name: 'Placeholder words',
      ids: Array.from({ length: WORDS_SLIDES }, (_, i) => `w${String(i + 1)}`),
    },
  ];
  let index = 0;
  return {
    id: REPEAT_ID,
    name: 'Placeholder lobby',
    width: 1920,
    height: 1080,
    groups: parts.map((p) => ({
      id: p.item,
      name: p.name,
      color: null,
      slides: p.ids.map((sid, i): SlideInfo => {
        const id = names === 'by place' ? `${p.item}/${String(i)}` : `${p.item}/${sid}`;
        return {
          id,
          index: index++,
          label: '',
          notes: '',
          slide: { ...slide(sid, change === 'edit' && sid === changed), id },
          cues: [],
          transition: null,
          autoAdvanceMs: 8000,
          macroId: null,
        };
      }),
    })),
    arrangements: [],
    selectedArrangementId: null,
    transition: null,
    loop: true,
    kirtan: null,
    source: null,
    repeat: { playlistId: 'placeholder-lobby' },
  };
}

type RepeatPath = 'repeat playlist' | 'repeat library';

/** The open Repeat Slides playlist's rows by the docs they were made from, as OpenPlaylist's `useMemo` keeps them. */
const repeatPlaylistRows = new WeakMap<Record<string, PresentationDoc | null>, MiddleRow[]>();
const openRepeatRows = (): MiddleRow[] => {
  const { docs } = useDocs.getState();
  const had = repeatPlaylistRows.get(docs);
  if (had) return had;
  const rows = repeatRows(REPEAT_ITEMS, docs[REPEAT_ID], new Set());
  repeatPlaylistRows.set(docs, rows);
  return rows;
};

/** The steps' rows, read again: the open Repeat Slides playlist's (OpenPlaylist's repeatRows), or the library's. */
async function readRepeatRows(path: RepeatPath): Promise<MiddleRow[]> {
  if (path === 'repeat library') {
    await selectPresentation(REPEAT_ID);
    const doc = useLibrary.getState().doc;
    if (!doc) throw new Error('nothing read');
    const had = libraryRows.get(doc);
    if (had) return had;
    const rows = presentationRows(doc, doc.selectedArrangementId);
    libraryRows.set(doc, rows);
    return rows;
  }
  await readDocAgain(REPEAT_ID);
  return openRepeatRows();
}

async function measureRepeat(path: RepeatPath, names: StepNames, change: Change) {
  served = () => repeatDoc(names, 'none');
  const before = await readRepeatRows(path);
  served = () => repeatDoc(names, change);
  const after = await readRepeatRows(path);
  const { pictures, ...counts } = compare(before, after);
  console.log(`INSERT-REDRAW ${JSON.stringify({ path, names, change, ...counts })}`);
  return { ...counts, pictures };
}

const STEPS = DECK_PAGES + WORDS_SLIDES;

describe.each<[RepeatPath]>([['repeat playlist'], ['repeat library']])(
  'a Repeat Slides playlist’s steps read again, %s, named by their slides (F3c)',
  (path) => {
    it('a page put in near the top: only its step is drawn; the rows below draw their bodies again, their numbers moved on', async () => {
      const r = await measureRepeat(path, 'by slide', 'insert');
      expect({
        rows: r.rows,
        drawnAgain: r.drawnAgain,
        mounted: r.mounted,
        unmounted: r.unmounted,
        bodiesAgain: r.bodiesAgain,
        bodiesNeedless: r.bodiesNeedless,
      }).toEqual({
        rows: STEPS + 1,
        drawnAgain: 0,
        mounted: 1,
        unmounted: 0,
        bodiesAgain: STEPS - 2,
        bodiesNeedless: 0,
      });
    });

    it('a page taken out near the top: only its step goes', async () => {
      const r = await measureRepeat(path, 'by slide', 'remove');
      expect({
        rows: r.rows,
        drawnAgain: r.drawnAgain,
        mounted: r.mounted,
        unmounted: r.unmounted,
        bodiesAgain: r.bodiesAgain,
        bodiesNeedless: r.bodiesNeedless,
      }).toEqual({
        rows: STEPS - 1,
        drawnAgain: 0,
        mounted: 0,
        unmounted: 1,
        bodiesAgain: STEPS - 3,
        bodiesNeedless: 0,
      });
    });

    it('one page’s words changed: that step alone draws again, picture and body', async () => {
      const r = await measureRepeat(path, 'by slide', 'edit');
      expect({
        drawnAgain: r.drawnAgain,
        bodiesAgain: r.bodiesAgain,
        bodiesNeedless: r.bodiesNeedless,
      }).toEqual({
        drawnAgain: 1,
        bodiesAgain: 1,
        bodiesNeedless: 0,
      });
    });

    it('read again unchanged: nothing draws again', async () => {
      const r = await measureRepeat(path, 'by slide', 'none');
      expect({ drawnAgain: r.drawnAgain, bodiesAgain: r.bodiesAgain, mounted: r.mounted }).toEqual({
        drawnAgain: 0,
        bodiesAgain: 0,
        mounted: 0,
      });
    });

    it('as main named its steps before F3c (by place): the counts, for the report', async () => {
      for (const change of ['insert', 'remove', 'edit', 'none'] as const) {
        const r = await measureRepeat(path, 'by place', change);
        expect(r.rows).toBeGreaterThan(0);
      }
    });
  },
);

it('the open Repeat Slides playlist, another presentation read again with a change (its steps the same): no step’s body draws again', async () => {
  served = () => repeatDoc('by slide', 'none');
  const before = await readRepeatRows('repeat playlist');
  // Another presentation the window has read (another playlist's) comes back changed: the docs are new, the steps not.
  useDocs.setState((st) => ({ docs: { ...st.docs, other: longDoc('one group', 'edit') } }));
  const after = openRepeatRows();
  const { pictures, ...counts } = compare(before, after);
  console.log(
    `INSERT-REDRAW ${JSON.stringify({ path: 'repeat playlist', names: 'by slide', change: 'another doc', ...counts })}`,
  );
  expect({ drawnAgain: counts.drawnAgain, bodiesAgain: counts.bodiesAgain }).toEqual({
    drawnAgain: 0,
    bodiesAgain: 0,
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

// alpha.31: a row moved gave each slide below it another number, and drew every one of them again for it: thousands in a
// long playlist.
it('a deck that moved keeps its slides’ rows, and their numbers alone go on from its new place', async () => {
  served = () => longDoc('kirtan', 'none');
  const slides = [...slideRows(await readRows('playlist')).values()];
  const moved = slides.map((r) => ({ ...r, index: r.index + 7, number: r.number + 1200 }));
  expect(sameSlidesAnywhere(slides, moved)).toBe(true);
  const second = moved.map((r, i) => (i === 1 ? { ...r, line: 'Placeholder other words' } : r));
  expect(sameSlidesAnywhere(slides, second)).toBe(false);
  expect(sameSlidesAnywhere(slides, slides.slice(1))).toBe(false);

  const [row] = slides;
  if (!row) throw new Error('no row');
  const { label, line, at, firstOfRun } = row;
  const drawn = createElement(SlideRow, {
    number: 4,
    label,
    line,
    at,
    firstOfRun,
    live: false,
    onClick: () => undefined,
  });
  const number = (before: number) =>
    /data-testid="row-number"[^>]*><span[^>]*>([^<]*)<\/span><\/span>/u.exec(
      renderToStaticMarkup(createElement(NumbersBefore, { value: before }, drawn)),
    )?.[1];
  expect([number(0), number(1200)]).toEqual(['4', '1,204']);
  // No number that can roll, which none does in a show control: an effect and a listener for each slide.
  expect(renderToStaticMarkup(drawn)).not.toContain('data-roll-number30');
});

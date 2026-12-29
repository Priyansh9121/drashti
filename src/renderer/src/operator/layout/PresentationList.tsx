import { playRows30 } from '../../library/list/filter-motion';
import { useWorkProps30 } from '../start/operator-work';
import { OperatorSkeleton30 } from '../start/OperatorSkeleton';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { PresentationSummary } from '../../../../shared/library/library';
import { actionFor, LIBRARY_KEYMAP } from '../../../../shared/controls/keymap';
import { LANGS } from '../../../../shared/slides/model';
import { LANG_SHORT } from '../../../../shared/slides/themes';
import { useEngine } from '../../engine/engine-store';
import { importWithDialog, requestRemoval } from '../../library/import/import-store';
import {
  clearSearch,
  clickPresentation,
  openHit,
  setLibraryTab,
  setSearch,
  useLibrary,
  useLibraryTab,
  useSearch,
} from '../../library/list/library-store';
import { ShastraPanel } from '../../shastra/ShastraPanel';
import { SearchResults } from '../../library/list/SearchResults';
import { applyFilters, filtering, useFilters } from '../../library/list/kirtan-filter';
import { KirtanFilters, toggleFilters } from '../../library/list/KirtanFilters';
import { presentationsView } from '../../library/list/list-views';
import { deleteKey, useRowPlace } from '../../library/list/row-place';
import { newFromWords } from '../../library/words/words-store';
import { ImportFilesButton, MediaList } from '../../library/list/MediaList';
import {
  ADD_LINE_HEIGHT,
  AddToPlaylistButton,
  rowMenu,
  usePlaylistOpen,
} from '../../playlists/add/AddToPlaylist';
import { libraryPresentation } from '../../files/targets';
import { startDrag } from '../../playlists/rows/drag';
import { Badge, LiveDot, LiveEdge } from '../../ui/drawing/Badge';
import { Button, IconButton } from '../../ui/buttons/Button';
import { TextInput } from '../../ui/panels/Field';
import { FileText, FolderOpen, Import, Link2, ListFilter, Plus, Search } from '../../ui/drawing/icons';
import { openLinkDialog } from '../../links/link-store';
import { useExtras } from '../../library/import/extras-store';
import { MenuButton } from '../../ui/dialogs/Menu';
import { rowClass } from '../../ui/lists/ListRow';
import { RowDelete } from '../../ui/buttons/RowDelete';
import { LineFigure } from '../../ui/drawing/LineFigure';
import { EmptyState, Loading } from '../../ui/panels/States';
import { TabPanel, Tabs } from '../../ui/panels/Tabs';
import { useListMotion } from '../../ui/panels/structure-motion';
import { useCascade31 } from '../../motion/cards/cascade';
import { Truncate } from '../../ui/lists/Truncate';
import { layoutRows, scrollToShow, showScrolledRows, visibleRows } from '../../ui/lists/virtual';
import {
  BoxOverlay,
  boxChoice,
  ChosenBar,
  isSelectAll,
  laidOutTouching,
  useBoxSelect,
} from '../../ui/lists/select-many';
import { useWhatIsThis } from '../../help/WhatIsThis';
import { SteadyRoom, useSteadyRoom } from '../../ui/panels/steady-room';

/** Rows in the list: a presentation, or a heading where a library starts. Fixed heights, so only rows in view are drawn. */
type Row = { kind: 'heading'; library: string } | { kind: 'item'; p: PresentationSummary; index: number };
const ITEM_HEIGHT = 60;
const HEADING_HEIGHT = 30;
/**
 * Room above the first row for its focus ring (2 px out, past 2 px), the rows being placed from the list's top edge,
 * which clips what overflows it (alpha.27, ui-centre11 pass 2: the first row's ring showed 1 px of its 4 there).
 */
const RING_ROOM = 4;
/** Drawn beyond the visible part of the list, so scrolling never shows a gap. */
const MARGIN = 600;

/** What a presentation row adds to a playlist: the marked ones when it is one of them, else itself. */
const pickPresentations = (id: string) => () => {
  const { marked, presentations } = useLibrary.getState();
  const ids = marked.includes(id)
    ? presentations.filter((x) => marked.includes(x.id)).map((x) => x.id)
    : [id];
  return ids.map((presentationId) => ({ kind: 'presentation' as const, presentationId }));
};

const PresentationRow = memo(function PresentationRow({
  p,
  selected,
  marked,
  live,
  platform,
}: {
  p: PresentationSummary;
  selected: boolean;
  marked: boolean;
  live: boolean;
  platform: string;
}) {
  const pick = pickPresentations(p.id);
  const remove = () => {
    void requestRemoval(p.id);
  };
  return (
    <div className={`${rowClass({ selected, marked })} group relative flex h-full flex-col`}>
      {/* Up (alpha.24, uitop: the word LIVE is said once, in the top bar): its red edge here and its dot at its end. */}
      {live && <LiveEdge />}
      <button
        type="button"
        draggable
        data-testid="presentation-row"
        data-row-main=""
        aria-current={selected ? 'true' : undefined}
        data-marked={marked ? 'true' : undefined}
        onClick={(e) => {
          clickPresentation(p.id, {
            toggle: platform === 'darwin' ? e.metaKey : e.ctrlKey,
            range: e.shiftKey,
          });
        }}
        {...rowMenu((first) => libraryPresentation(p, first), pick)}
        onDragStart={(e) => {
          // Drags the marked presentations when this is one of them, else just this one.
          startDrag(
            e,
            'presentations',
            pick().map((i) => i.presentationId),
          );
        }}
        // Room at the end for the trash button, shown or not, so the row never changes as it shows.
        className="flex min-h-0 w-full flex-1 items-center gap-2 pr-10 pl-2.5 text-left"
      >
        <span className="min-w-0 flex-1">
          <Truncate text={p.name} className="text-sm font-medium" />
          {/* One line, in a narrow window too: "3 slides" stood on two lines there, beside three languages (alpha.31). */}
          <span className="flex items-center gap-1 text-xs whitespace-nowrap text-muted max-[1199px]:gap-0.5">
            {p.slideCount} {p.slideCount === 1 ? 'slide' : 'slides'}
            {p.kirtanTracks &&
              LANGS.filter((l) => p.kirtanTracks?.includes(l)).map((l) => (
                <Badge key={l} className="max-[1199px]:px-1">
                  {LANG_SHORT[l]}
                </Badge>
              ))}
          </span>
        </span>
        {live && <LiveDot />}
      </button>
      {selected && <AddToPlaylistButton pick={pick} className="px-1.5 pb-1.5" />}
      {/* Last in the Tab order (after Add to playlist), at the end of the name's line (Session 26a). */}
      <RowDelete
        label={`Delete “${p.name}”`}
        chosen={selected}
        onDelete={remove}
        className="absolute top-3.5 right-1.5"
      />
    </div>
  );
});

/**
 * Import… (Session 26a, in place of the kirtan filters): a labelled button with a menu. Files… takes
 * everything Drashti imports (presentations, PDF, PowerPoint and Keynote files, pictures, videos,
 * sounds, lyrics); A Folder… a folder with what is inside it; From a Link… YouTube or Dropbox.
 * Files… and A Folder… bring them into the library only, never the open playlist (Q57-11, the owner):
 * a folder or many presentations brought in here don't fill it. From a Link… adds to it too, as everywhere.
 */
export function ImportMenu() {
  const work = useWorkProps30('library-import');
  return (
    <MenuButton
      {...work}
      label="Import"
      magnetic
      icon={Import}
      variant="secondary"
      size="md"
      entries={[
        {
          label: 'Files…',
          note: 'Into the Library only, not into a playlist.',
          icon: FileText,
          onSelect: () => void importWithDialog('files', null, 'library-import'),
        },
        {
          label: 'A Folder…',
          note: 'With all that is in it, into the Library only.',
          icon: FolderOpen,
          onSelect: () => void importWithDialog('folder', null, 'library-import'),
        },
        {
          label: 'From a Link…',
          note: 'Into the Library, and into the open playlist.',
          icon: Link2,
          onSelect: openLinkDialog,
        },
      ]}
    >
      Import…
    </MenuButton>
  );
}

/** Search titles and slide text; Esc empties the box, Enter opens the first result. */
function SearchBox({ help }: { help: ReactNode }) {
  const query = useSearch((s) => s.query);
  return (
    <div className="flex items-center gap-1.5 px-2 pb-2">
      <span className="relative flex min-w-0 flex-1 items-center">
        <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-2 text-faint" />
        <TextInput
          type="search"
          id="library-search"
          data-testid="library-search"
          aria-label="Search presentations"
          placeholder="Search…"
          value={query}
          spellCheck={false}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          onKeyDown={(e) => {
            // Esc empties the box; empty, it shuts the library's sheet (Session 44).
            if (e.key === 'Escape' && query !== '') {
              e.preventDefault();
              clearSearch();
            } else if (e.key === 'Enter') {
              const first = useSearch.getState().result?.hits[0];
              if (first) openHit(first);
            }
          }}
          className="w-full pl-7"
        />
      </span>
      {help}
    </div>
  );
}

/**
 * Under the search box, where the kirtan filters were (Session 26a): Import… and New… (from pasted words), in
 * Presentations and in Media alike, and, with View › Show Books, Templates and Kirtan Details, the filters' button.
 * QR code…, Add a Video Input… and Picture in Picture… were here too until alpha.20: they are in More tools and the
 * Tools menu now (Session 60, x36; operator/start/SetupTools.tsx).
 */
function LibraryTools() {
  const filtersOn = useFilters((s) => s.open || filtering(s.f));
  const extras = useExtras((s) => s.on);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-2 pb-2" data-testid="library-tools">
      <ImportMenu />
      <Button size="md" icon={Plus} title="A new presentation from pasted words" onClick={newFromWords}>
        New…
      </Button>
      {extras && (
        <IconButton
          icon={ListFilter}
          label="Filter the kirtans by their details"
          variant={filtersOn ? 'secondary' : 'ghost'}
          aria-pressed={filtersOn}
          data-testid="filter-button"
          className="ml-auto"
          onClick={toggleFilters}
        />
      )}
    </div>
  );
}

export function PresentationList({ platform }: { platform: string }) {
  const initialReadSettled = useLibrary((state) => state.initialReadSettled);
  const all = useLibrary((s) => s.presentations);
  const filters = useFilters((s) => s.f);
  // While the kirtan filters are set, only the kirtans with those details.
  const presentations = useMemo(() => applyFilters(all, filters), [all, filters]);
  const selectedId = useLibrary((s) => s.selectedId);
  const marked = useLibrary((s) => s.marked);
  // On the screens now: its slide is up (not just the place it was, after a clear).
  const liveId = useEngine((s) => s.state?.layers.slide?.presentationId ?? null);
  const markedSet = new Set(marked);
  const listRef = useRef<HTMLUListElement>(null);
  // Until its height is measured, a frame later: the rows a window this tall can show and none beyond them, as every row
  // drawn at once holds the press that opened the list (alpha.31).
  const [view, setView] = useState(() => ({ top: 0, height: window.innerHeight - MARGIN }));
  const tab = useLibraryTab((s) => s.tab);
  const setTab = setLibraryTab;
  const searching = useSearch((s) => s.query.trim() !== '');
  const rowIds = useMemo(
    // For its list motion, below once its rows' layout is known: one array while the presentations stay the same.
    () => presentations.map((p) => p.id),
    [presentations],
  );
  const help = useWhatIsThis('library', { keepRoom: true });
  const extras = useExtras((s) => s.on);

  // A heading where a library starts, when there is more than one (templates stay apart).
  const rows = useMemo(() => {
    const out: Row[] = [];
    const many = new Set(presentations.map((p) => p.libraryName)).size > 1;
    presentations.forEach((p, index) => {
      if (many && p.libraryName !== presentations[index - 1]?.libraryName) {
        out.push({ kind: 'heading', library: p.libraryName });
      }
      out.push({ kind: 'item', p, index });
    });
    return out;
  }, [presentations]);
  // The chosen row is taller while a playlist is open: Add to playlist has a line under it.
  const playlistOpen = usePlaylistOpen();
  const heights = useMemo(
    () =>
      rows.map((r) =>
        r.kind === 'heading'
          ? HEADING_HEIGHT
          : ITEM_HEIGHT + (playlistOpen && r.p.id === selectedId ? ADD_LINE_HEIGHT : 0),
      ),
    [rows, playlistOpen, selectedId],
  );
  // Every place below the ring's room: what is drawn, what is scrolled to and what a box touches agree.
  const layout = useMemo(() => {
    const laid = layoutRows(heights);
    return { offsets: laid.offsets.map((top) => top + RING_ROOM), total: laid.total + RING_ROOM };
  }, [heights]);
  // Its rows measured only when they can have moved, never on a scroll (structure-motion.ts, review S3).
  useListMotion(listRef, rowIds, presentationsView(tab, searching, filters), 'data-structure-row', layout);
  useLayoutEffect(() => playRows30(listRef.current), [filters]);
  const rootRef = useRef<HTMLElement>(null);
  // Each side of it as it is opened: not for a letter typed in its search, nor as that is cleared again.
  useCascade31(rootRef, searching ? null : tab);
  const ringed = useRowPlace(rootRef, listRef, rowIds);
  const { start, end } = visibleRows(layout, view.top, view.height, MARGIN);
  // Many chosen at once (Session 44): a box dragged from an empty place in the list (rows drawn or not, by
  // their places), Cmd-A, and Shift and Cmd clicks as before.
  const boxBase = useRef<string[]>([]);
  // The chosen bar's room held while a box is dragged, so the list never moves under it (ui/panels/steady-room.tsx).
  const [barRoom, barHeight, holdBar] = useSteadyRoom();
  const box = useBoxSelect({
    list: listRef,
    hits: (b) =>
      laidOutTouching(
        rows.map((r) => (r.kind === 'item' ? r.p.id : null)),
        layout.offsets,
        heights,
        b,
      ),
    begin: () => {
      const shown = new Set(rowIds);
      boxBase.current = useLibrary.getState().marked.filter((id) => shown.has(id));
      holdBar();
    },
    onBox: (ids, adding) => {
      const chosen = boxChoice(boxBase.current, ids, adding);
      useLibrary.setState({ marked: chosen, anchorId: chosen[0] ?? null });
    },
    onClear: () => {
      useLibrary.setState({ marked: [], anchorId: null });
    },
  });

  useEffect(() => {
    const ul = listRef.current;
    if (!ul) return;
    const observer = new ResizeObserver(() => {
      setView({ top: ul.scrollTop, height: ul.clientHeight });
    });
    observer.observe(ul);
    return () => {
      observer.disconnect();
    };
  }, [tab, searching]);

  // Bring a newly selected presentation into view (for example one opened from the import report).
  const latest = useRef({ rows, layout, heights });
  useEffect(() => {
    latest.current = { rows, layout, heights };
  });
  const lastChosen = useRef(selectedId);
  useEffect(() => {
    const ul = listRef.current;
    const last = lastChosen.current;
    lastChosen.current = selectedId;
    if (!ul || !selectedId || tab !== 'presentations' || searching) return;
    const { rows: now, layout: at, heights: sizes } = latest.current;
    // The chosen one was deleted, and the keyboard is on the row next to it (row-place.ts): the list stays there, never
    // brought to the first presentation, which the middle shows now, with the row that has the keyboard out of it.
    const went = last !== null && !now.some((r) => r.kind === 'item' && r.p.id === last);
    if (went && ul.contains(document.activeElement) && document.activeElement !== ul) return;
    const index = now.findIndex((r) => r.kind === 'item' && r.p.id === selectedId);
    // With its focus ring's room in view on both sides (alpha.27, review11 of ui-centre11 pass 2): brought back up,
    // the first presentation was scrolled to its place, 4, past the room above it, and its ring was cut 3 px.
    const clear = ul.hasAttribute('data-scroll-edges') ? 16 : RING_ROOM;
    const to = scrollToShow(at, sizes, index, ul.scrollTop, ul.clientHeight, clear);
    if (to !== null) ul.scrollTop = to;
  }, [selectedId, tab, searching]);

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (isSelectAll(e, platform)) {
      e.preventDefault();
      const ids = presentations.map((p) => p.id);
      useLibrary.setState({ marked: ids, anchorId: ids[0] ?? null });
      return;
    }
    if (e.repeat) return;
    if (actionFor(e.nativeEvent, platform, LIBRARY_KEYMAP) === 'removeSelected') {
      e.preventDefault();
      // The row with the keyboard, not what the middle shows (the first presentation, once the chosen one is deleted).
      const { anchorId } = useLibrary.getState();
      deleteKey(e.target, { marked, anchorId, ringed: ringed.current }, (row) => void requestRemoval(row));
    }
  };

  return (
    <nav
      ref={rootRef}
      aria-label="Library"
      className="relative flex min-h-0 flex-1 flex-col"
      data-testid="library-drop"
    >
      {/* The sheet's parts on its rows' edges, 32 px from each (alpha.28 UI P2, left audit A2): px-2, as the rows. */}
      <div className="flex h-11 shrink-0 items-center gap-2 px-2">
        <Tabs
          group="library"
          label="Library"
          size="sm"
          shrink
          className="min-w-0 flex-1"
          value={tab}
          onChange={setTab}
          // Words only, so the tabs fit the library column's usual width (narrower, they shrink). Books (Shastra
          // until alpha.15) only with View › Show Books, Templates and Kirtan Details (Session 26a).
          items={[
            { id: 'presentations', label: 'Presentations' },
            { id: 'media', label: 'Media' },
            ...(extras ? [{ id: 'shastra' as const, label: 'Books' }] : []),
          ]}
        />
      </div>
      {/* What is this? sits in the search row (or the Books tab's first row): the tabs keep their words. */}
      {tab !== 'shastra' && <SearchBox help={help.button} />}
      {tab !== 'shastra' && <LibraryTools />}
      {tab === 'presentations' && !searching && (
        <SteadyRoom roomRef={barRoom} height={barHeight} held={box.box !== null}>
          <ChosenBar
            count={marked.length}
            noun="presentations"
            onDelete={() => {
              void requestRemoval();
            }}
            onClear={() => {
              useLibrary.setState({ marked: [], anchorId: null });
            }}
          />
        </SteadyRoom>
      )}
      {tab === 'presentations' && extras && <KirtanFilters />}
      {/* Its own scrolling (Session 44): an empty place or a short list never draws out of the column,
          whatever the window's height or the notices under it. */}
      <TabPanel group="library" id={tab} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
        {tab === 'shastra' ? (
          <ShastraPanel help={help.button} />
        ) : searching ? (
          <SearchResults />
        ) : tab === 'media' ? (
          <MediaList platform={platform} />
        ) : presentations.length === 0 && filtering(filters) ? (
          // Its way on, Clear filters, is in the filters' own line just above it (welcome audit E4): never a second.
          <EmptyState icon={ListFilter} title="No kirtan has these details" compact className="flex-1">
            Choose Any for one of the filters above, or Clear filters.
          </EmptyState>
        ) : presentations.length === 0 && !initialReadSettled ? (
          // Not read yet is not empty: only its shapes stand there, and a screen reader hears that they are coming.
          <Loading unseen label="Reading the library…" />
        ) : presentations.length === 0 ? (
          // Three beats (welcome audit E3): what lives here, and Import… Files…'s own handler as its button. Named
          // apart from Import… above it, so the sheet never has two buttons of one name.
          <EmptyState
            figure={<LineFigure name="slides" />}
            title="The library is empty"
            compact
            lamp
            className="flex-1"
            action={<ImportFilesButton />}
          >
            Kirtans, presentations, pictures and videos live here. Drag them in, or import them.
          </EmptyState>
        ) : (
          <ul
            ref={listRef}
            tabIndex={-1}
            aria-label="Presentations"
            className="relative min-h-0 flex-1 overflow-y-auto focus:outline-none"
            data-testid="presentation-list"
            data-follow=""
            data-count={presentations.length}
            onPointerDown={box.onPointerDown}
            onKeyDown={onKeyDown}
            onScroll={(e) => {
              showScrolledRows(e.currentTarget, layout, MARGIN, { start, end }, setView);
            }}
          >
            <BoxOverlay box={box.box} as="li" />
            {rows.slice(start, end).map((row, k) => {
              const i = start + k;
              const place = {
                position: 'absolute',
                top: layout.offsets[i],
                left: 'var(--presentation-row-start, 8px)',
                // The empty8px list edges remain available for box selection.
                // Console offsets the list box equally, preserving visible row geometry.
                right: 'var(--presentation-row-end, 8px)',
                height: heights[i],
              } as const;
              if (row.kind === 'heading') {
                return (
                  <li key={`library:${row.library}`} style={place}>
                    <h3
                      data-testid="library-heading"
                      data-section-title=""
                      className="px-1 pt-3 pb-1 text-xs font-bold text-muted"
                    >
                      {row.library}
                    </h3>
                  </li>
                );
              }
              const { p } = row;
              return (
                <li
                  key={p.id}
                  data-structure-row={p.id}
                  style={{ ...place, paddingBottom: 4 }}
                  aria-setsize={presentations.length}
                  aria-posinset={row.index + 1}
                >
                  <PresentationRow
                    p={p}
                    selected={p.id === selectedId}
                    marked={markedSet.has(p.id)}
                    live={p.id === liveId}
                    platform={platform}
                  />
                </li>
              );
            })}
            {/* Gives the list its full height (and some room at the end), so it scrolls. */}
            <li
              aria-hidden="true"
              style={{ position: 'absolute', top: layout.total, height: 12, width: 1 }}
            />
          </ul>
        )}
        <OperatorSkeleton30
          identity={`library-${tab}`}
          pending={tab === 'presentations' && !initialReadSettled}
          rows
        />
      </TabPanel>
    </nav>
  );
}

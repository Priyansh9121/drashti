import { useConsolePage30 } from '../ui/use-console-page30';
import { ConsoleChoicePill } from '../ui/ConsoleChoicePill';
import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { KirtanBundleButton, KirtanBundleStatus } from '../library/KirtanBundleExport';
import { importPaths } from '../library/import-store';
import { closeLibrary, openLibrary, useLibraryTab } from '../library/library-store';
import { Button, IconButton } from '../ui/Button';
import { BookOpen, Upload, X } from '../ui/icons';
import { Notice } from '../ui/Notice';
import { useDragging } from '../playlists/drag';
import { SabhaFlowButton } from '../sabha-flow/SabhaFlowPanel';
import { useFlowPanel } from '../sabha-flow/flow-store';
import { cx } from '../ui/cx';
import { DROP_AREA, DROP_COVER } from '../ui/drop-area';
import { useSheetMotion } from '../ui/structure-motion';
import { SPACE_PILL } from './space-pill';
import { TodayCalendar } from './StatusBar';
import { PresentationList } from './PresentationList';

/*
 * The library as a sheet (Session 44; the owner: "playlists become the whole left side", the library from a
 * Library button at the top of the left column). It opens over the playlists, in the left column, never over
 * the open playlist in the middle, so its rows drag into the playlist; Add to playlist works as before. It is not a modal: the
 * show's keys still work, and nothing else in the window is held back. Esc (or Close) shuts it and gives the
 * keyboard back to the Library button, which is there only while it is shut (Session 60).
 */

/**
 * The buttons at the top of the left column (flowspace27, the owner's O31): Library (Pro Mode) and Sabha flow (Pro Mode,
 * and Simple Mode when chosen there), side by side, each opening its own space over the playlists, one at a time. Both
 * are gone while either space is open (Session 60, x36, the owner for Library, 19 Nov 2026: "remove the library option
 * above that, we dont need it", and "Yes, all" to hiding it only while the library is open; the lead's 22:28 ruling for
 * both): the open space then starts at the column's top under its own heading, with its close button, and they come
 * back, with the keyboard, as it closes. Kept gone while the library's sheet stands aside for a drag from it, so nothing
 * under the pointer moves.
 */
export function SpaceButtons({
  library,
  flow,
  arrangement = false,
  calendar = true,
}: {
  library: boolean;
  flow: boolean;
  /** The approved arrangement head; the default keeps the existing Simple Mode behavior. */
  arrangement?: boolean;
  /** Today's date at the row's end: Pro Mode's (Simple Mode's is in its top bar, as its row is there only at times). */
  calendar?: boolean;
}) {
  const libraryOpen = useLibraryTab((s) => s.open);
  const flowOpen = useFlowPanel((s) => s.open);
  if (!spaceButtonsShown({ library, flow }, { library: libraryOpen, flow: flowOpen })) return null;
  // On the column's lines (alpha.27, ui-top11, the owner's "a lot of UI mis-center"): the pills 8 px in, as the playlist
  // rows and the wallpapers' tiles under them, and each pill's icon on the Playlists and Wallpapers headings' icon line
  // (its 7 px start padding and 1 px edge: SPACE_PILL). Until then the pills were 4 px narrower on each side than the
  // rows and their icons 9 px right of the headings'.
  return (
    <div
      data-list-column-head={arrangement ? '' : undefined}
      data-console-choice-group=""
      className={
        arrangement ? 'arrangement-list-head' : 'flex shrink-0 flex-wrap items-center gap-2 px-2 pt-2.5 pb-1'
      }
    >
      <ConsoleChoicePill
        group="library-flow-space"
        value={library ? 'library' : 'flow'}
        selected={library ? '[data-testid="library-button"]' : '[data-testid="sabha-flow-button"]'}
      />
      {library && <LibraryButton />}
      {flow && <SabhaFlowButton />}
      {/* Today's date and festivals at the row's end (alpha.28.1, the owner's "also remove this line from bottom": in
          the status bar until then), its room held until a calendar gives the day; in the library's or the Sabha
          flow's heading while either is open, as this row is not. */}
      {calendar && (
        <span className="ml-auto flex">
          <TodayCalendar />
        </span>
      )}
    </div>
  );
}

/** Whether the buttons show: the column has one (`has`), and none of its spaces is open. */
export const spaceButtonsShown = (
  has: { library: boolean; flow: boolean },
  open: { library: boolean; flow: boolean },
): boolean => (has.library || has.flow) && !(has.library && open.library) && !(has.flow && open.flow);

/** The Library button: the way to open the library besides Cmd+F (Ctrl+F). */
function LibraryButton() {
  return (
    <Button
      size="md"
      variant="ghost"
      icon={BookOpen}
      data-testid="library-button"
      aria-expanded={false}
      aria-controls="library-sheet"
      title="Every presentation and media file, with search, Import… and New…"
      className={cx('min-w-max flex-1 justify-start', SPACE_PILL)}
      onClick={openLibrary}
    >
      Library
    </Button>
  );
}

export function LibrarySheet({ platform }: { platform: string }) {
  const open = useLibraryTab((s) => s.open);
  return open ? <OpenLibrarySheet platform={platform} /> : null;
}

function OpenLibrarySheet({ platform }: { platform: string }) {
  // A row dragged from it: the sheet stands aside until the drag is over, so a playlist in the list (or
  // a folder) under it takes the drop as well as the open playlist (playlists/drag.ts).
  const aside = useDragging((s) => s.aside);
  const [ref, arrival] = useSheetMotion(aside);
  useConsolePage30(ref, 'library-flow', 0, () => useFlowPanel.getState().open);
  const [dropping, setDropping] = useState(false);
  const [dropProblem, setDropProblem] = useState<string | null>(null);
  const depth = useRef(0);
  // Opening puts the keyboard in the search box (or the first thing that takes it); shutting gives it back
  // to the Library button, if it was in the sheet.
  useEffect(() => {
    const sheet = ref.current;
    const first =
      sheet?.querySelector<HTMLInputElement>('#library-search') ??
      sheet?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    first?.focus();
    if (first instanceof HTMLInputElement) first.select();
    return () => {
      // Shut, the sheet's own element that had the keyboard is gone: the window's body has it then.
      const active = document.activeElement;
      if (active === null || active === document.body || sheet?.contains(active) === true)
        document.querySelector<HTMLElement>('[data-testid="library-button"]')?.focus();
    };
  }, [ref]);

  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');
  const onDragEnter = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth.current++;
    setDropping(true);
  };
  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDropping(false);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    // The window imports files dropped anywhere else (Pro Mode): this sheet has them.
    e.stopPropagation();
    depth.current = 0;
    setDropping(false);
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.drashti.files.pathFor(f))
      .filter((p) => p !== '');
    setDropProblem(paths.length === 0 ? 'Drop files or folders from the desktop or a USB drive.' : null);
    // Use the same captured playlist or folder destination as files dropped on the rest of the window.
    void importPaths(paths);
  };
  return (
    <section
      ref={ref}
      id="library-sheet"
      aria-labelledby="library-sheet-title"
      data-testid="library-sheet"
      data-structure={arrival ? `sheet-${arrival}` : undefined}
      // Over the playlists and folders, in the left column: never over the open playlist in the middle, the
      // Library button above or the notices below.
      data-aside={aside ? 'true' : undefined}
      className={cx(
        // One seam at each edge (alpha.28 UI P2, left audit A8): its heading's own line under it, no rule of its own.
        'absolute inset-0 z-30 flex min-h-0 flex-col bg-panel',
        aside && 'pointer-events-none invisible',
      )}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onKeyDown={(e) => {
        // A box or menu that takes Esc itself (the search box with words in it) keeps it.
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        closeLibrary();
      }}
    >
      {/* On the column's lines (alpha.28 UI P2, left audit A1, A6, A7): its icon on the headings' icon line (40 px in),
          Close ending where New and Import… end (32), one heading height (h-10), gap and icon size. */}
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-line pr-2 pl-4" data-strip="">
        <BookOpen size={15} aria-hidden="true" className="shrink-0 text-muted" />
        <h2
          id="library-sheet-title"
          className="min-w-0 flex-1 truncate font-display text-sm font-bold text-heading"
        >
          Library
        </h2>
        {/* Today's date and festivals (alpha.28.1: in the status bar until then), as at the space buttons' end, which
            the open library hides. Beside the name: where the date stands in the top bar this is its empty room, and
            between two buttons it was a hole. */}
        <TodayCalendar />
        <KirtanBundleButton />
        <IconButton
          icon={X}
          label="Close the library"
          size="sm"
          data-testid="library-close"
          onClick={closeLibrary}
        />
      </div>
      <PresentationList platform={platform} />
      <KirtanBundleStatus />
      {dropProblem && (
        <Notice tone="warning" compact className="mx-3 mb-2" onDismiss={() => setDropProblem(null)}>
          {dropProblem}
        </Notice>
      )}
      {dropping && (
        // The column's one drop language (alpha.28 UI P2, left audit B4), on the rows' edges (8 px in).
        <div data-testid="drop-overlay" className={cx('absolute inset-2', DROP_COVER, DROP_AREA)}>
          <Upload size={28} aria-hidden="true" className="text-muted" />
          Drop lyrics, presentations or media to import them
        </div>
      )}
    </section>
  );
}

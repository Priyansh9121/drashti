import { OperatorSkeleton30 } from '../start/OperatorSkeleton';
import { PlaylistLayoutPicker, usePlaylistLayout } from '../../playlists/panel/PlaylistLayout';
import { filmstripProps } from '../../playlists/rows/filmstrip';
import { memo, useEffect, useMemo, useState } from 'react';
import type { PresentationDoc } from '../../../../shared/library/library';
import { playOrder } from '../../../../shared/playlists/order';
import { useEngine } from '../../engine/engine-store';
import { openSlideEditor } from '../../editor/open-editor';
import { NewTimerSlideInLibrary } from '../tools/LazyNewTimerSlide';
import { SlideChangesInLibrary } from '../tools/LazySlideChanges';
import { fileMenuProps } from '../../files/FileMenu';
import { fileMenuEntries } from '../../files/file-menu';
import { libraryPresentation, slideRowTarget } from '../../files/targets';
import { useWhatIsThis } from '../../help/WhatIsThis';
import { deleteOpenLabel, requestRemovalOfOpen } from '../../library/import/import-store';
import { leaveItem, selectPresentation, useLibrary } from '../../library/list/library-store';
import { libraryRowsDropped, libraryRowsOver } from '../../playlists/add/DropNewDialog';
import { dragsOver } from '../../playlists/rows/drag';
import { OpenPlaylist } from '../../playlists/panel/OpenPlaylist';
import { usePlaylists } from '../../playlists/panel/playlist-store';
import { fromNextKey, isNextRow } from '../../playlists/rows/next-row';
import { useNextRowKey31 } from '../keys/next-puts';
import { type MiddleRow, presentationRows } from '../../playlists/rows/rows';
import { SlideRow } from '../../playlists/rows/SlideRow';
import { Button } from '../../ui/buttons/Button';
import { Field, Select } from '../../ui/panels/Field';
import { MoreHorizontal, RotateCcw, Sparkles, SquarePen, Timer, Trash2 } from '../../ui/drawing/icons';
import { MenuButton } from '../../ui/dialogs/Menu';
import { LineFigure } from '../../ui/drawing/LineFigure';
import { CentredPlace, EmptyState, ErrorState, Loading } from '../../ui/panels/States';
import { Truncate } from '../../ui/lists/Truncate';
import { useRowsDrawn } from '../../ui/lists/rows-drawn';
import { sayPointed } from '../live/about-to-show';
import { chooseArrangement, goLive } from '../actions';
import { setJumpRows } from '../keys/jump';
import { Today } from '../today/Today';
import { startToday, useToday } from '../today/today-store';

/*
 * The middle of the operator window (Session 55, Part 4: the playlist is where things go live). The bottom slides area
 * went: the open playlist has the whole middle, its presentations' slides as rows under their names. With no playlist
 * open, the library's chosen presentation shows as rows the same way, under its name, with its order, Edit slides and
 * its menu; with nothing chosen, Today (alpha.28 UI pass, P8: the welcome, with the three steps for a new library).
 */

export function Middle({ platform }: { platform: string }) {
  // The screens have the slide changes of the presentation open here ready; of a playlist, Main knows itself.
  const selectedId = useLibrary((s) => s.selectedId);
  useEffect(() => {
    sayPointed({ presentationId: selectedId });
  }, [selectedId]);
  // In Simple Mode there is none.
  useEffect(
    () => () => {
      sayPointed({ presentationId: null });
    },
    [],
  );
  const openId = usePlaylists((s) => s.openId);
  // Today over the middle's own content (alpha.28 UI pass, P8: today-store.ts says when), which stays as it is under
  // it, hidden, so what it shows (an open playlist's place, its keys) is never let go.
  const todayUp = useToday((s) => s.shown);
  useEffect(() => {
    startToday();
  }, []);
  return (
    <main
      aria-label="Playlist and slides"
      className="flex min-h-0 flex-1 flex-col"
      // The library's rows dropped here with no playlist open: a new playlist or folder for them (Session 60, x36).
      {...dragsOver(libraryRowsOver)}
      onDrop={libraryRowsDropped}
    >
      {todayUp && <Today />}
      <div className={todayUp ? 'hidden' : 'contents'} data-today-under="">
        {openId ? (
          <div className="flex min-h-0 flex-1 flex-col bg-panel" data-testid="centre-playlist">
            <OpenPlaylist platform={platform} />
          </div>
        ) : (
          <LibraryRows platform={platform} />
        )}
      </div>
    </main>
  );
}

/** Choose the order the presentation plays in: one of its arrangements, or every slide. */
function ArrangementPicker({ doc }: { doc: PresentationDoc }) {
  if (doc.arrangements.length === 0) return null;
  return (
    <Field label="Arrangement" layout="inline">
      <Select
        data-testid="arrangement"
        className="max-w-48"
        value={doc.selectedArrangementId ?? ''}
        onChange={(e) => {
          void chooseArrangement(doc.id, e.target.value === '' ? null : e.target.value);
        }}
      >
        <option value="">All slides in order</option>
        {doc.arrangements.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/**
 * The chosen presentation's slides could not be read (Session 39): said, with Try again, never
 * "Opening the presentation…" for good. The screens keep what they show; the log says why.
 */
function PresentationUnread({ id }: { id: string }) {
  const name = useLibrary((s) => s.presentations.find((p) => p.id === id)?.name ?? null);
  const [trying, setTrying] = useState(false);
  return (
    <CentredPlace>
      <ErrorState
        title={name ? `Drashti couldn’t open “${name}”` : 'Drashti couldn’t open the presentation'}
        action={
          <Button
            variant="primary"
            icon={RotateCcw}
            busy={trying}
            data-testid="presentation-try-again"
            onClick={() => {
              setTrying(true);
              void selectPresentation(id).finally(() => {
                setTrying(false);
              });
            }}
          >
            Try again
          </Button>
        }
      >
        The screens keep what they show. If Try again doesn’t open it, choose Help › Report a Problem…
      </ErrorState>
    </CentredPlace>
  );
}

/** The library's chosen presentation as rows (no playlist open). */
function LibraryRows({ platform }: { platform: string }) {
  const doc = useLibrary((s) => s.doc);
  const selectedId = useLibrary((s) => s.selectedId);
  const unreadId = useLibrary((s) => s.unreadId);
  // Today shown over the middle already: never a second one under it.
  const todayUp = useToday((s) => s.shown);
  if (!doc)
    return selectedId ? (
      unreadId === selectedId ? (
        <PresentationUnread id={selectedId} />
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <Loading label="Opening the presentation…" className="flex-1" />
          <OperatorSkeleton30 identity={`presentation-${selectedId}`} pending shape="slides" />
        </div>
      )
    ) : todayUp ? null : (
      <Today />
    );
  return <PresentationRows doc={doc} platform={platform} />;
}

/**
 * One of its slides' rows, drawn again only when what it shows changed: with each row's handlers made in the list, every
 * Next drew a long deck's rows all again, for the two whose LIVE and NEXT moved (alpha.31).
 */
const LibrarySlideRow = memo(function LibrarySlideRow({
  doc,
  r,
  compact,
  found,
  live,
  next,
  onNewTimer,
}: {
  doc: PresentationDoc;
  r: Extract<MiddleRow, { kind: 'slide' }>;
  compact: boolean;
  found: boolean;
  live: boolean;
  next: boolean;
  onNewTimer: (after: { slideId: string; position: number }) => void;
}) {
  const editable = !doc.passage && !doc.repeat;
  return (
    <SlideRow
      compact={compact}
      number={r.number}
      label={r.label}
      line={r.line}
      at={r.at}
      firstOfRun={r.firstOfRun}
      found={found}
      live={live}
      next={next}
      pointAt={{
        presentationId: doc.id,
        slideIndex: r.at.position,
        arrangementId: r.arrangementId,
      }}
      onClick={(e) => {
        // One click puts it up (a double click's second does nothing more); Cmd, Ctrl, Alt and Shift never.
        if (e.detail > 1 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
        leaveItem();
        void goLive(doc.id, r.at.position, r.arrangementId, null, r.at.slide.id);
      }}
      onDoubleClick={editable ? () => void openSlideEditor(doc.id, doc.name, r.at.slide.id) : undefined}
      {...fileMenuProps(() =>
        slideRowTarget(r, doc.name, null, [
          ...(editable
            ? [
                {
                  label: 'New Timer Slide…',
                  icon: Timer,
                  onSelect: () => {
                    onNewTimer({ slideId: r.at.slide.id, position: r.at.position });
                  },
                },
              ]
            : []),
        ]),
      )}
    />
  );
});

function PresentationRows({ doc, platform }: { doc: PresentationDoc; platform: string }) {
  const layout = usePlaylistLayout('library');
  const selectedId = useLibrary((s) => s.selectedId);
  const focusSlideId = useLibrary((s) => s.focusSlideId);
  const summary = useLibrary((s) => s.presentations.find((p) => p.id === doc.id) ?? null);
  const live = useEngine((s) => s.state?.live);
  // A timer shown alone (Session 50) is in the slide's place but no slide of this presentation.
  const liveSlideId = useEngine((s) => {
    const shown = s.state?.layers.slide;
    return shown && !shown.timer ? shown.slide.id : null;
  });
  // The slide Next puts up (alpha.28, P12 Signature 3): its row NEXT here too, as its LIVE is, whatever item plays it.
  const nextSlide = useNextRowKey31();
  const nextHere = useMemo(() => fromNextKey(nextSlide), [nextSlide]);
  const order = useMemo(() => playOrder(doc, doc.selectedArrangementId), [doc]);
  const rows = useMemo(() => presentationRows(doc, doc.selectedArrangementId), [doc]);
  // Its ?'s room held while Help is off (alpha.24, middlehelp): Help coming or going moves nothing in the heading.
  const help = useWhatIsThis('slides', { keepRoom: true });
  // New Timer Slide… (Session 50): after which slide, while its dialog is open.
  const [timerSlide, setTimerSlide] = useState<{ slideId: string; position: number } | null>(null);
  const [changing, setChanging] = useState(false);
  const editable = !doc.passage && !doc.repeat;
  // Jump by number (Session 55): each row puts itself up as a click does.
  useEffect(() => {
    setJumpRows(
      rows.flatMap((r) =>
        r.kind === 'slide'
          ? [
              {
                number: r.number,
                pointAt: {
                  presentationId: doc.id,
                  slideIndex: r.at.position,
                  arrangementId: r.arrangementId,
                },
                go: () => {
                  leaveItem();
                  void goLive(doc.id, r.at.position, r.arrangementId, null, r.at.slide.id);
                },
              },
            ]
          : [],
      ),
    );
    return () => {
      setJumpRows([]);
    };
  }, [rows, doc.id]);
  const liveHere = live?.presentationId === doc.id && liveSlideId !== null;
  // Delete… for this presentation alone, whatever else is marked in the library (Session 50).
  const deleteThis = {
    label: deleteOpenLabel(null),
    run: () => {
      void requestRemovalOfOpen(doc.id, doc.name);
    },
  };
  const found = order.slides.find((o) => o.slide.id === focusSlideId)?.position ?? -1;
  const isLive = (r: MiddleRow): boolean =>
    liveHere &&
    r.kind === 'slide' &&
    (live.arrangementId === r.arrangementId
      ? r.at.position === live.slideIndex && live.goneAt === undefined
      : r.at.slide.id === liveSlideId);
  const drawn = useRowsDrawn(doc.id, rows.length, Math.max(found, rows.findIndex(isLive)));
  // Until the newly selected presentation arrives, the old slides cannot be clicked: a quick click must never put the
  // previous presentation's slide live.
  const stale = doc.id !== selectedId;
  return (
    <section
      aria-label={`Slides of ${doc.name}`}
      aria-busy={stale ? 'true' : undefined}
      inert={stale}
      // The stale dim is a state: it switches at once, as the show controls and pictures it holds do (audit middle M9).
      className="flex min-h-0 flex-1 flex-col bg-panel"
      data-testid="slide-grid"
      data-playlist-layout={layout.layout}
      data-playlist-filmstrip={layout.filmstrip ?? undefined}
      style={{ ...layout.style, ...(stale ? { opacity: 0.4 } : {}) }}
      data-presentation-id={doc.id}
    >
      <div className="@container/slides shrink-0">
        <div
          className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2"
          data-strip=""
        >
          {/* Its name gives way down to 6rem, ending in "…" (alpha.24, middlehelp, as the open playlist's does): from
            10rem, with the ? beside it, the presentation's menu (⋯) had gone to a second row in CI's 1024 × 645. */}
          {/* One face for the centre's title, a playlist or a presentation open (ART-DIRECTION.md §7). */}
          <h2 className="min-w-24 flex-[1_1_6rem] font-display text-base font-bold xl:flex-[1_1_auto]">
            <Truncate text={doc.name} />
          </h2>
          {help.button}
          <PlaylistLayoutPicker view={layout} />
          {/* Its order and actions wrap as one group, at the end (alpha.27, ui-centre11, the owner's "UI mis-center" of 9
            Dec): with an Arrangement, at 1280 × 720 the name had ended "Placehold…" with the ⋯ menu alone on a second
            row, and at 1024 × 645 on a third. Now the name keeps the first row; Edit slides and ⋯ never part. */}
          <div
            className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2"
            data-testid="slides-actions"
          >
            {doc.passage ? (
              // A passage from a book is made from its text: its words and slides are not edited here.
              <span className="text-xs text-muted" data-testid="passage-note">
                Passage from a book · drag it from Books onto a playlist to add it
              </span>
            ) : doc.repeat ? (
              // Repeat Slides (Session 26d): made from its playlist, changed there.
              <span className="text-xs text-muted" data-testid="repeat-note">
                Repeat Slides · a slide put up goes round from there
              </span>
            ) : (
              <ArrangementPicker doc={doc} />
            )}
            {editable && (
              <span className="flex items-center gap-3">
                <Button
                  size="sm"
                  icon={SquarePen}
                  data-testid="edit-slides"
                  // At the slide on the screens, or the one a search found.
                  onClick={() =>
                    void openSlideEditor(doc.id, doc.name, liveHere ? liveSlideId : focusSlideId)
                  }
                >
                  Edit slides
                </Button>
                {/* How they come in, for all of them: where it would take the name's room, or beside an Arrangement a
                third row, in its menu alone. */}
                {rows.length > 0 && (
                  <span
                    className={
                      doc.arrangements.length > 0
                        ? 'hidden @min-[37rem]/slides:contents'
                        : 'hidden @min-[27rem]/slides:contents'
                    }
                  >
                    <Button
                      size="sm"
                      icon={Sparkles}
                      data-testid="slide-changes"
                      aria-haspopup="dialog"
                      title="How the slides come in on the screens"
                      onClick={() => {
                        setChanging(true);
                      }}
                    >
                      Slide changes
                    </Button>
                  </span>
                )}
                {/* Session 50: Delete… for the presentation open here, with Undo (Session 55: asked first only when it is
                up or in a playlist). Pro Mode only, as the whole middle is. */}
                {/* The one menu (Session 55, Part 14): Edit slides, Rename, Show in Finder, and Delete… for this one. */}
                <MenuButton
                  label="Presentation"
                  title="Presentation actions"
                  icon={MoreHorizontal}
                  testId="presentation-menu"
                  entries={
                    summary
                      ? fileMenuEntries(
                          {
                            ...libraryPresentation(
                              summary,
                              rows.length > 0
                                ? [
                                    {
                                      label: 'Slide changes…',
                                      icon: Sparkles,
                                      onSelect: () => {
                                        setChanging(true);
                                      },
                                    },
                                  ]
                                : [],
                            ),
                            remove: deleteThis,
                          },
                          platform,
                        )
                      : [{ label: deleteThis.label, icon: Trash2, danger: true, onSelect: deleteThis.run }]
                  }
                />
              </span>
            )}
          </div>
        </div>
      </div>
      {/* Its words shrink and scroll in a short place (Session 51). */}
      {rows.length === 0 ? (
        <CentredPlace>
          <EmptyState
            figure={<LineFigure name="slides" />}
            title="No slides yet"
            first
            // Edit slides at hand, as in the strip above (audit middle C2).
            action={
              editable ? (
                <Button
                  size="sm"
                  icon={SquarePen}
                  data-testid="empty-edit-slides"
                  onClick={() =>
                    void openSlideEditor(doc.id, doc.name, liveHere ? liveSlideId : focusSlideId)
                  }
                >
                  Edit slides
                </Button>
              ) : undefined
            }
          >
            Use Edit slides to make its slides.
          </EmptyState>
        </CentredPlace>
      ) : (
        <ul
          data-testid="slide-list"
          {...filmstripProps(layout.filmstrip)}
          aria-label={`Slides of ${doc.name}`}
          className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pt-2 pb-6"
        >
          {rows.slice(0, drawn).map((r) =>
            r.kind === 'slide' ? (
              <LibrarySlideRow
                key={r.key}
                doc={doc}
                r={r}
                compact={layout.filmstrip === 'compact'}
                found={r.at.position === found}
                live={isLive(r)}
                next={isNextRow(nextHere, {
                  presentationId: doc.id,
                  itemId: null,
                  arrangementId: r.arrangementId,
                  position: r.at.position,
                  slideId: r.at.slide.id,
                })}
                onNewTimer={setTimerSlide}
              />
            ) : null,
          )}
        </ul>
      )}
      {changing && (
        <SlideChangesInLibrary
          presentationId={doc.id}
          name={doc.name}
          onClose={() => {
            setChanging(false);
          }}
        />
      )}
      {timerSlide && (
        <NewTimerSlideInLibrary
          presentationId={doc.id}
          name={doc.name}
          afterSlideId={timerSlide.slideId}
          position={timerSlide.position}
          onClose={() => {
            setTimerSlide(null);
          }}
        />
      )}
    </section>
  );
}

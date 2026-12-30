import { useComingNote, useComingNotes } from '../import/coming-store';
import { Words31 } from '../../ui/movement/Answers31';
import { OperatorSkeleton30 } from '../../operator/start/OperatorSkeleton';
import { useWorkProps30 } from '../../operator/start/operator-work';
import { VideoHover } from '../../video-analysis/VideoHover';
import { useListMotion } from '../../ui/panels/structure-motion';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { openMarkers } from '../../markers/markers-dialog';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import {
  ADD_LINE_HEIGHT,
  AddToPlaylistButton,
  rowMenu,
  usePlaylistOpen,
} from '../../playlists/add/AddToPlaylist';
import { libraryMedia } from '../../files/targets';
import { afterDrag, startDrag } from '../../playlists/rows/drag';
import { actionFor, LIBRARY_KEYMAP } from '../../../../shared/controls/keymap';
import { RowDelete } from '../../ui/buttons/RowDelete';
import { requestMediaRemoval } from './media-removal';
import { Badge, MissingBadge, UnplayableBadge } from '../../ui/drawing/Badge';
import type { Icon } from '../../ui/drawing/icons';
import { Bookmark, Film, Image, Import, Music, SlidersHorizontal, Wand2, X } from '../../ui/drawing/icons';
import { openPictureEditor } from '../../pictures/picture-editor';
import { rowClass } from '../../ui/lists/ListRow';
import type { ConversionJob } from '../../../../shared/video-and-sound/convert';
import { Button, IconButton } from '../../ui/buttons/Button';
import { Progress } from '../../ui/numbers/Progress';
import {
  cancelConversion,
  connectConversions,
  convert,
  convertible,
  jobFor,
  useConvert,
} from '../videos/convert-store';
import { conversionLabel, convertingWords, jobBusy } from '../videos/converting';
import { LineFigure } from '../../ui/drawing/LineFigure';
import { EmptyState, Loading } from '../../ui/panels/States';
import { importWithDialog } from '../import/import-store';
import { deleteKey, useRowPlace } from './row-place';
import { cx } from '../../ui/drawing/cx';
import { Truncate } from '../../ui/lists/Truncate';
import { layoutRows, showScrolledRows, visibleRows } from '../../ui/lists/virtual';
import {
  BoxOverlay,
  boxChoice,
  ChosenBar,
  isSelectAll,
  laidOutTouching,
  useBoxSelect,
} from '../../ui/lists/select-many';
import { clickMedia, loadMedia, setDropOnly, shownMedia, useMedia } from './library-store';
import { mediaView } from './list-views';
import { SteadyRoom, useSteadyRoom } from '../../ui/panels/steady-room';
import { Waiting } from '../../ui/numbers/Waiting';
import { VideoInputsSection } from '../../video-inputs/VideoInputsSection';
import { dayWords } from '../../../../shared/playlists/play-history';

const ROW_HEIGHT = 48;
const MARGIN = 600;
/** Room above the first row for its focus ring, as in the presentations' list (PresentationList's RING_ROOM). */
const RING_ROOM = 4;

export const mediaKindLabel = { image: 'Picture', video: 'Video', audio: 'Audio' } as const;
export const mediaKindIcon: Record<keyof typeof mediaKindLabel, Icon> = {
  image: Image,
  video: Film,
  audio: Music,
};

/** What is wrong with a media file, if anything (Session 50: “Converting…” while Drashti converts it). */
export { mediaProblem } from '../videos/converting';

/** A playlist or slide's conversion status, or a notice that the file cannot play. */
export function CannotPlayBadge({ mediaId }: { mediaId: string }) {
  const job = useConvert((s) => jobFor(s.jobs, mediaId));
  useEffect(() => {
    connectConversions();
  }, []);
  return jobBusy(job) ? (
    <Badge
      tone="info"
      icon={Wand2}
      waits={job.state === 'converting' ? 'making' : undefined}
      working={job.state === 'converting'}
      data-testid="badge-converting"
      title={
        job.maxHeight === undefined
          ? 'Drashti is converting it to a file it plays: it can go live once that is done.'
          : 'Drashti will use the smaller copy when it is ready.'
      }
    >
      {conversionLabel(job)}
    </Badge>
  ) : (
    <UnplayableBadge />
  );
}

/** Convert (Try again after a failure), or Cancel while it waits or converts, at the end of a row. */
function ConvertControl({ m, job }: { m: MediaSummary; job: ConversionJob | undefined }) {
  const playsHevc = useConvert((s) => s.playsHevc);
  if (jobBusy(job))
    return (
      <IconButton
        icon={X}
        size="sm"
        label={`Cancel converting ${m.name}`}
        onClick={() => void cancelConversion(job.id)}
      />
    );
  if (!convertible(m, playsHevc)) return null;
  return (
    <Button
      size="sm"
      icon={Wand2}
      title={
        job?.state === 'failed' ? (job.message ?? undefined) : `Convert ${m.name} to a file Drashti plays`
      }
      data-testid="convert-one"
      onClick={() => void convert([m.id])}
    >
      {job?.state === 'failed' ? 'Try again' : 'Convert'}
    </Button>
  );
}

/** A row's second line: what the file is, or how converting it is going, or what it became. */
function MediaNote({ m, job }: { m: MediaSummary; job: ConversionJob | undefined }) {
  const playsHevc = useConvert((s) => s.playsHevc);
  const coming = useComingNote(m.id);
  const line = 'block truncate text-xs';
  // Not copied yet (alpha.33): what is in the way, or that it is used already.
  if (coming !== undefined)
    return (
      <span
        className={cx(line, coming === null ? 'text-muted' : 'text-warning-fg')}
        title={coming ?? undefined}
        data-testid="media-note"
        data-coming=""
      >
        {coming ??
          `${mediaKindLabel[m.kind]} · being copied${m.unplayable === null ? ', plays already' : ', then converted'}`}
      </span>
    );
  if (m.convertedTo !== null)
    return (
      <span
        className={`${line} text-muted`}
        title={`Converted: everything that used it now uses ${m.convertedTo}`}
        data-testid="media-note"
      >
        Converted to .{m.convertedTo.split('.').pop()}
      </span>
    );
  if (job?.state === 'converting' && job.progress !== null)
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted" data-testid="media-note">
        <Progress
          value={job.progress}
          label=""
          decorative
          className="w-12 shrink-0"
          data-testid="convert-progress"
        />
        <span className="truncate tabular-nums" title={convertingWords(job)}>
          <Words31>{convertingWords(job)}</Words31>
        </span>
      </span>
    );
  // Waiting its turn, or for the stream to go off air: converting all the same, until it is done (Session 50).
  if (jobBusy(job))
    return (
      <span
        className={`${line} text-muted`}
        title={job.note ?? convertingWords(job)}
        data-testid="media-note"
      >
        {job.state === 'converting' && <Waiting kind="making" size={12} className="mr-1.5" />}
        <Words31 working={job.state === 'converting'}>{convertingWords(job)}</Words31>
      </span>
    );
  if (job?.state === 'failed')
    return (
      <span className={`${line} text-danger-fg`} title={job.message ?? undefined} data-testid="media-note">
        {job.message ?? 'Could not convert it'}
      </span>
    );
  if (convertible(m, playsHevc))
    return (
      <span
        className={`${line} text-warning-fg`}
        title={m.unplayable ?? `${m.format ?? 'HEVC video'}: this computer cannot play it`}
        data-testid="media-note"
      >
        {mediaKindLabel[m.kind]} · can’t play as it is
      </span>
    );
  // The day it last played (alpha.20): "Video · played 20 Nov".
  const played = m.lastPlayedAt === undefined ? null : dayWords(m.lastPlayedAt, true);
  return (
    <span className={`${line} text-muted`} data-testid="media-note">
      {mediaKindLabel[m.kind]}
      {/* Added from a phone (Session 54): the device's name. */}
      {m.fromDevice !== undefined && ` · from ${m.fromDevice}`}
      {played !== null && ` · played ${played}`}
    </span>
  );
}

/** What a media row adds to a playlist: the marked ones when it is one of them, else itself. */
const pickMedia = (id: string) => () => {
  const { marked, media } = useMedia.getState();
  const ids = marked.includes(id) ? media.filter((x) => marked.includes(x.id)).map((x) => x.id) : [id];
  return ids.map((mediaId) => ({ kind: 'media' as const, mediaId }));
};

const MediaRow = memo(function MediaRow({
  m,
  marked,
  chosen,
  platform,
  job,
}: {
  m: MediaSummary;
  marked: boolean;
  /** The one last clicked: it shows Add to playlist. */
  chosen: boolean;
  platform: string;
  job: ConversionJob | undefined;
}) {
  const [hovered, setHovered] = useState(false);
  const coming = useComingNote(m.id) !== undefined;
  const KindIcon = mediaKindIcon[m.kind];
  const pick = pickMedia(m.id);
  const remove = () => void requestMediaRemoval(m.id);
  // A picture's zoom and enhancements (Session 26e).
  const pictureTool = m.kind === 'image' && !m.missing && m.unplayable === null;
  // A video's frames say that it is one, with no second sign beside them: its name had room for one letter in the least
  // window, and for four at 1280 px (alpha.31).
  const frames = m.kind === 'video' && !m.missing && m.unplayable === null;
  return (
    <div
      className={`${rowClass({ marked })} group relative flex h-full flex-col`}
      data-testid="media-row"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {/* Room at the end for the Picture editor and the trash buttons (below, after Add to playlist in the
          Tab order). They sit 7 px down inside the row's 1 px edge, their 28 px on the row's middle, as the kind
          icon and the markers and Convert buttons are (alpha.27, ui-centre11 a-library: 8 px down, they were 1 px
          lower than the markers button beside them). The markers button ends where the Picture editor's does. */}
      <div className={`flex min-h-0 flex-1 items-center gap-1.5 ${pictureTool ? 'pr-[4.5rem]' : 'pr-9'}`}>
        {frames && <VideoHover mediaId={m.id} name={m.name} active={hovered && !coming} />}
        <button
          type="button"
          draggable
          data-testid="media-item"
          data-row-main=""
          data-marked={marked ? 'true' : undefined}
          aria-pressed={marked}
          onClick={(e) => {
            clickMedia(m.id, { toggle: platform === 'darwin' ? e.metaKey : e.ctrlKey, range: e.shiftKey });
          }}
          {...rowMenu((first) => libraryMedia(m, first), pick)}
          onDragStart={(e) => {
            startDrag(
              e,
              'media',
              pick().map((i) => i.mediaId),
            );
            // Chosen once the drag is over: choosing it now would move the rows under the pointer.
            if (!useMedia.getState().marked.includes(m.id))
              afterDrag(() => {
                clickMedia(m.id, { toggle: false, range: false });
              });
          }}
          className={cx(
            'flex h-full min-w-0 flex-1 items-center gap-2 text-left',
            frames ? 'pl-1' : 'pl-2.5',
          )}
        >
          {!frames && <KindIcon size={16} aria-hidden="true" className="shrink-0 text-muted" />}
          <span className="min-w-0 flex-1">
            <Truncate text={m.name} className="text-sm" />
            <MediaNote m={m} job={job} />
          </span>
          {m.missing && <MissingBadge />}
        </button>
        {!coming && <ConvertControl m={m} job={job} />}
        {(m.kind === 'video' || m.kind === 'audio') && !m.missing && m.unplayable === null && (
          <IconButton
            icon={m.kind === 'video' ? Film : Bookmark}
            label={m.kind === 'video' ? `Edit video: ${m.name}` : `Start, end and markers of ${m.name}`}
            size="sm"
            data-testid="media-markers"
            onClick={() => {
              openMarkers(m);
            }}
          />
        )}
      </div>
      {chosen && <AddToPlaylistButton pick={pick} className="px-1.5 pb-1.5" />}
      {pictureTool && (
        <span className="absolute top-1.75 right-9 flex">
          <IconButton
            icon={SlidersHorizontal}
            label={`Picture editor: ${m.name}`}
            size="sm"
            data-testid="media-picture"
            onClick={() => {
              openPictureEditor({ id: m.id, name: m.name });
            }}
          />
        </span>
      )}
      <RowDelete
        label={`Delete “${m.name}”`}
        chosen={chosen}
        onDelete={remove}
        className="absolute top-1.75 right-1.5"
      />
    </div>
  );
});

/**
 * Every media file in the library, to drag into a playlist, under this computer's video inputs (Session 50: one
 * click puts one up).
 */
export function MediaList({ platform }: { platform: string }) {
  return (
    <>
      <VideoInputsSection />
      <MediaFiles platform={platform} />
    </>
  );
}

function MediaFiles({ platform }: { platform: string }) {
  const initialReadSettled = useMedia((s) => s.initialReadSettled);
  const allMedia = useMedia((s) => s.media);
  const dropOnly = useMedia((s) => s.dropOnly);
  const media = useMemo(() => shownMedia({ media: allMedia, dropOnly }), [allMedia, dropOnly]);
  const dropped = useMemo(() => allMedia.filter((m) => m.fromDrop).length, [allMedia]);
  const loaded = useMedia((s) => s.loaded);
  const marked = useMedia((s) => s.marked);
  const anchorId = useMedia((s) => s.anchorId);
  const listRef = useRef<HTMLUListElement>(null);
  // Until its height is measured, a frame later: the rows a window this tall can show and none beyond them, as every row
  // drawn at once holds the press that opened the list (alpha.31).
  const [view, setView] = useState(() => ({ top: 0, height: window.innerHeight - MARGIN }));
  // "No media yet" scrolls in a short room: the keyboard can scroll it then (as ui/lists/scrolls.ts's boxes). Decided as it
  // is laid out, before its first paint and in the same frame as any change of its size, never a task later as
  // useScrolls's is: a check of the page (axe) run in between finds a scrolling box with nothing to focus (alpha.27,
  // a slow Mac).
  const emptyBox = useRef<HTMLDivElement>(null);
  const [emptyScrolls, setEmptyScrolls] = useState(false);
  const emptyShown = loaded && media.length === 0;
  useLayoutEffect(() => {
    const el = emptyBox.current;
    if (!emptyShown || !el) return;
    const scrolls = () => el.scrollHeight > el.clientHeight + 1;
    setEmptyScrolls(scrolls());
    const sizes = new ResizeObserver(() => {
      const now = scrolls();
      flushSync(() => {
        setEmptyScrolls(now);
      });
    });
    sizes.observe(el);
    for (const child of el.children) sizes.observe(child);
    return () => {
      sizes.disconnect();
    };
  }, [emptyShown]);
  // The chosen row is taller while a playlist is open: Add to playlist has a line under it.
  const playlistOpen = usePlaylistOpen();
  const chosenId = anchorId !== null && marked.includes(anchorId) ? anchorId : null;
  const heights = useMemo(
    () => media.map((m) => ROW_HEIGHT + (playlistOpen && m.id === chosenId ? ADD_LINE_HEIGHT : 0)),
    [media, playlistOpen, chosenId],
  );
  const layout = useMemo(() => {
    const laid = layoutRows(heights);
    return { offsets: laid.offsets.map((top) => top + RING_ROOM), total: laid.total + RING_ROOM };
  }, [heights]);
  // Its rows measured only when they can have moved, never on a scroll (structure-motion.ts, review S3).
  const rowIds = useMemo(() => media.map((m) => m.id), [media]);
  useListMotion(listRef, rowIds, mediaView(dropOnly, dropped), 'data-structure-row', layout);
  const rootRef = useRef<HTMLDivElement>(null);
  const ringed = useRowPlace(rootRef, listRef, rowIds);
  const { start, end } = visibleRows(layout, view.top, view.height, MARGIN);
  const markedSet = new Set(marked);
  // Many chosen at once (Session 44): a box dragged from an empty place (rows by their places), Cmd-A.
  const boxBase = useRef<string[]>([]);
  // The chosen bar's room held while a box is dragged, so the list never moves under it (ui/panels/steady-room.tsx).
  const [barRoom, barHeight, holdBar] = useSteadyRoom();
  const box = useBoxSelect({
    list: listRef,
    hits: (b) =>
      laidOutTouching(
        media.map((m) => m.id),
        layout.offsets,
        heights,
        b,
      ),
    begin: () => {
      boxBase.current = useMedia.getState().marked;
      holdBar();
    },
    onBox: (ids, adding) => {
      const chosen = boxChoice(boxBase.current, ids, adding);
      useMedia.setState({ marked: chosen, anchorId: chosen[0] ?? null });
    },
    onClear: () => {
      useMedia.setState({ marked: [], anchorId: null });
    },
  });
  const jobs = useConvert((s) => s.jobs);
  const convertError = useConvert((s) => s.error);
  const playsHevc = useConvert((s) => s.playsHevc);
  const coming = useComingNotes();
  const toConvert = media.filter(
    (m) => convertible(m, playsHevc) && !coming.has(m.id) && !jobBusy(jobFor(jobs, m.id)),
  );
  const going = jobs.filter(jobBusy);

  useEffect(() => {
    void loadMedia();
    connectConversions();
  }, []);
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
  }, []);

  return (
    <div ref={rootRef} className="relative flex min-h-0 flex-1 flex-col">
      {dropped > 0 && (
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-2 py-1.5 text-xs">
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={dropOnly}
            data-testid="media-filter-drop"
            className={dropOnly ? 'text-accent' : 'text-muted'}
            onClick={() => {
              setDropOnly(!dropOnly);
            }}
          >
            From the drop folder ({dropped})
          </Button>
        </div>
      )}
      {(toConvert.length > 0 || going.length > 0 || convertError) && (
        <div
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-2 py-2 text-xs"
          data-testid="convert-bar"
        >
          <span className="min-w-0 flex-1 text-muted" aria-live="polite">
            {convertError ??
              (going.length > 0
                ? `Converting ${going.length === 1 ? '1 file' : `${going.length} files`}, one at a time${going[0]?.note ? `. ${going[0].note}` : ''}`
                : `${toConvert.length === 1 ? '1 file' : `${toConvert.length} files`} Drashti cannot play.`)}
          </span>
          {toConvert.length > 0 && (
            <Button
              size="sm"
              icon={Wand2}
              data-testid="convert-all"
              onClick={() => void convert(toConvert.map((m) => m.id))}
            >
              Convert all
            </Button>
          )}
          {going.length > 1 && (
            <Button size="sm" onClick={() => void cancelConversion(null)}>
              Cancel all
            </Button>
          )}
        </div>
      )}
      <SteadyRoom roomRef={barRoom} height={barHeight} held={box.box !== null}>
        <ChosenBar
          count={marked.length}
          noun="media files"
          onDelete={() => void requestMediaRemoval()}
          onClear={() => {
            useMedia.setState({ marked: [], anchorId: null });
          }}
        />
      </SteadyRoom>
      {/* The list and, while there is nothing in it, "No media yet" over it, centred in its room. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <ul
          ref={listRef}
          tabIndex={-1}
          aria-label="Media"
          className="relative min-h-0 flex-1 overflow-y-auto focus:outline-none"
          data-testid="media-list"
          data-follow=""
          data-count={media.length}
          onPointerDown={box.onPointerDown}
          onKeyDown={(e) => {
            if (isSelectAll(e, platform)) {
              e.preventDefault();
              const ids = media.map((m) => m.id);
              useMedia.setState({ marked: ids, anchorId: ids[0] ?? null });
              return;
            }
            // Delete (Backspace on a Mac), as in the presentation list: asks first, then Undo (Session 26a).
            if (e.repeat || actionFor(e.nativeEvent, platform, LIBRARY_KEYMAP) !== 'removeSelected') return;
            e.preventDefault();
            deleteKey(
              e.target,
              { marked, anchorId, ringed: ringed.current },
              (row) => void requestMediaRemoval(row),
            );
          }}
          onScroll={(e) => {
            showScrolledRows(e.currentTarget, layout, MARGIN, { start, end }, setView);
          }}
        >
          <BoxOverlay box={box.box} as="li" />
          {media.slice(start, end).map((m, k) => {
            const i = start + k;
            return (
              <li
                key={m.id}
                data-structure-row={m.id}
                style={{
                  position: 'absolute',
                  top: layout.offsets[i],
                  left: 8,
                  right: 8,
                  height: heights[i],
                }}
                className="pb-1"
                aria-setsize={media.length}
                aria-posinset={i + 1}
              >
                <MediaRow
                  m={m}
                  marked={markedSet.has(m.id)}
                  chosen={m.id === chosenId}
                  platform={platform}
                  job={jobFor(jobs, m.id)}
                />
              </li>
            );
          })}
          <li aria-hidden="true" style={{ position: 'absolute', top: layout.total, height: 12, width: 1 }} />
        </ul>
        {!initialReadSettled && <Loading unseen label="Looking for pictures, videos and sounds…" />}
        <OperatorSkeleton30 identity="library-media" pending={!initialReadSettled} rows />
        {/* Centred as the Presentations tab's "The library is empty" is, from its top when there is no room (alpha.27,
          ui-centre11 a-library: it sat at the top of its room, and the lamp jumped as the tabs changed). */}
        {emptyShown && (
          <div className="absolute inset-0 flex flex-col" data-testid="media-empty">
            {/* As CentredPlace (auto margins centre it while there is room, from its top when there is not), and named,
              reached by the keyboard only while it scrolls: a scrolling box with nothing to focus fails axe's
              scrollable-region-focusable (the playlists' and wallpapers' empty notes do the same). */}
            <div
              ref={emptyBox}
              role="group"
              aria-label="No media yet"
              tabIndex={emptyScrolls ? 0 : undefined}
              className="flex min-h-0 flex-1 flex-col overflow-y-auto focus-visible:-outline-offset-2"
            >
              <div className="my-auto">
                {/* Its way on is Import…'s Files… (welcome audit E6). */}
                <EmptyState
                  figure={<LineFigure name="reels" />}
                  title="No media yet"
                  compact
                  lamp
                  action={<ImportFilesButton />}
                >
                  Pictures, videos and sounds live here, with what presentations use.
                </EmptyState>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * An empty library's way on (alpha.28 UI P2, welcome audit E3 and E6): Import…'s Files…, its own handler, into the
 * library only. "Import files…", so it is never a second button named Import… in the same sheet.
 */
export function ImportFilesButton() {
  const work = useWorkProps30('empty-import');
  return (
    <Button
      size="sm"
      icon={Import}
      {...work}
      data-console-magnetic=""
      data-testid="empty-import-files"
      onClick={() => void importWithDialog('files', null, 'empty-import')}
    >
      Import files…
    </Button>
  );
}

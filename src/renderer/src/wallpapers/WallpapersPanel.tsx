import { RollNumber30 } from '../ui/numbers/RollNumber';
import { useWorkProps30 } from '../operator/start/operator-work';
import { OperatorSkeleton30 } from '../operator/start/OperatorSkeleton';
import { useEffect, useId, useState } from 'react';
import type { DragEvent } from 'react';
import type { Wallpaper } from '../../../shared/wallpapers/wallpapers';
import { wallpaperMissing } from '../../../shared/wallpapers/wallpaper-missing';
import type { FileTarget } from '../files/file-menu';
import { fileMenuProps } from '../files/FileMenu';
import { useWhatIsThis } from '../help/WhatIsThis';
import { relinkMedia } from '../library/import/import-store';
import { dragKind, droppedIds, droppedPaths, dragsOver, hasFiles } from '../playlists/rows/drag';
import { MediaStill } from '../render/video/MediaStill';
import { Button, IconButton } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { DROP_AREA } from '../ui/lists/drop-area';
import { ConfirmDialog } from '../ui/dialogs/Dialog';
import {
  AlertTriangle,
  Check,
  Download,
  FileQuestion,
  ImagePlus,
  Import,
  Palette,
  Repeat2,
  Wallpaper as WallpaperIcon,
  X,
} from '../ui/drawing/icons';
import { nearing31 } from '../ui/lists/in-sight';
import { Near31 } from '../ui/Near';
import { useScrolls } from '../ui/lists/scrolls';
import { LineFigure } from '../ui/drawing/LineFigure';
import { EmptyState, Loading } from '../ui/panels/States';
import { Truncate } from '../ui/lists/Truncate';
import { MakeBackground } from './make/LazyMakeBackground';
import { WallpaperEditor } from './WallpaperEditor';
import {
  addWallpaperFiles,
  addWallpapers,
  chooseWallpaper,
  deleteWallpaper,
  importWallpapers,
  putUpAsWallpaper,
  renameWallpaper,
  requestDeleteWallpaper,
  useWallpapers,
  watchWallpapers,
} from './wallpaper-store';
import { addWhenEndsToMenu } from './when-ends';
import { GOLD_EDGE, GOLD_SIGN } from '../ui/drawing/signature';
import { chooseWallpaperFromPicker } from './wallpaper-picker';
import './wallpaper-panel.css';

/*
 * The wallpapers (Session 55, Part 6), in the Playlists panel itself: under the playlists (and the open folder
 * playlist's folders), just above the bar of clears. Each is a small picture with its name; a click chooses it (it
 * then shows on the audience screens whenever nothing is up there, and under the Wallpaper, F12), a click on the chosen
 * one chooses none (black). Pictures dragged in from the Finder or Explorer, or from Media, become wallpapers; dropped
 * on one, they go into it (its pictures then go round); Import… is the system's dialog for pictures. The one
 * right-click menu (Part 14) has Use as the wallpaper, Edit wallpaper… (its pictures, their seconds and the fade),
 * Rename… and Delete…, each with Undo.
 */

/** The tiles' one watcher: each draws its picture as it comes near, not every one of a hundred as the picker opens. */
const nearing = nearing31('ul', 400);

/** A drag the wallpapers take: files from the computer, or media from the library. */
const takes = (e: DragEvent): boolean => hasFiles(e) || dragKind(e) === 'media';

/** Files or the library's media dropped: as wallpapers, or (`into`) more pictures for one. */
function dropInto(e: DragEvent, into: string | null): void {
  if (!takes(e)) return;
  e.preventDefault();
  // The window imports files dropped anywhere else: these are the wallpapers'.
  e.stopPropagation();
  if (hasFiles(e)) void addWallpaperFiles(droppedPaths(e), into);
  else void addWallpapers(droppedIds(e, 'media'), into);
}

/** What the one right-click menu holds for a wallpaper. */
export function wallpaperTarget(wallpaper: Wallpaper, chosen: boolean): FileTarget {
  const [only] = wallpaper.pictures.length === 1 ? wallpaper.pictures : [];
  return {
    kind: 'picture',
    name: wallpaper.name,
    place: 'wallpapers',
    ...(only ? { mediaId: only.mediaId } : {}),
    first: [
      {
        label: chosen ? 'Stop using it' : 'Use as the wallpaper',
        icon: WallpaperIcon,
        onSelect: () => void chooseWallpaper(chosen ? null : wallpaper.id),
      },
    ],
    edit: {
      label: 'Edit wallpaper…',
      run: () => {
        useWallpapers.setState({ editing: wallpaper.id });
      },
    },
    rename: () => {
      renameWallpaper(wallpaper);
    },
    remove: {
      label: 'Delete…',
      run: () => {
        requestDeleteWallpaper(wallpaper);
      },
    },
  };
}

interface WallpaperTileProps {
  wallpaper: Wallpaper;
  chosen: boolean;
  picker?: boolean;
  onChosen?: () => void;
}

export function WallpaperTile(props: WallpaperTileProps) {
  const [over, setOver] = useState(false);
  return <WallpaperTileView {...props} over={over} setOver={setOver} />;
}

/** The tile's existing commands and drop behavior, independently of its local drag feedback state. */
export function WallpaperTileView({
  wallpaper,
  chosen,
  picker = false,
  onChosen,
  over,
  setOver,
}: WallpaperTileProps & {
  over: boolean;
  setOver: (over: boolean) => void;
}) {
  const shown = wallpaper.pictures.find((p) => !p.missing && !p.unplayable);
  const count = wallpaper.pictures.length;
  // Its pictures gone from the library (QA24-WALLBLACK-1): said, never a black square.
  const missing = wallpaperMissing(wallpaper);
  return (
    <li>
      <button
        type="button"
        data-testid="wallpaper-tile"
        data-puts-up=""
        data-tilt=""
        data-wallpaper-id={wallpaper.id}
        data-wallpaper-choice={picker ? '' : undefined}
        data-missing={missing ? missing.kind : undefined}
        aria-pressed={chosen}
        aria-label={`${wallpaper.name}${count > 1 ? `, ${String(count)} pictures in turn` : ''}${missing ? `, ${missing.label}` : ''}`}
        title={chosen ? `${wallpaper.name}: in use (click for none)` : `${wallpaper.name}: click to use it`}
        // Under 15rem (the left column in a 1024-wide window) a short row, 24 px tall: a 32 × 18 picture with its whole
        // name beside it (alpha.27 A, ui-flows12, the owner's option 1: three tiles to a row cut each name to about
        // 53 px, "Placeh…"; three such rows keep the playlists' 180 px on CI's Windows). Its marks stay on its picture,
        // smaller: at the row's end they took the 16-26 px its name needs. From 15rem a tile, as it was.
        className={cx(
          'group flex w-full min-w-0 items-center gap-1 rounded-md border p-0.5 text-left transition-colors',
          '@[15rem]/wallpaper-list:flex-col @[15rem]/wallpaper-list:items-stretch @[15rem]/wallpaper-list:gap-0 @[15rem]/wallpaper-list:p-1',
          over
            ? // The one row drop (ui/lists/row-drop.css): warmed by colour, a field line drawn out from its centre.
              'list-row-drop border-transparent bg-[var(--d-hover,var(--color-panel-2))]'
            : chosen
              ? // Its edge in the brand's gold (alpha.28, P12 Signature 3: brand.ts), its ✓ on gold below.
                cx(GOLD_EDGE, 'bg-panel-3')
              : // A press of its own, colour only, as every row's (alpha.28 UI P2, left audit C1).
                'border-transparent hover:bg-panel-2 active:bg-[var(--d-press,var(--color-panel-3))]',
        )}
        onClick={() => void chooseWallpaperFromPicker(chosen ? null : wallpaper.id, onChosen)}
        {...dragsOver((e) => {
          if (!takes(e)) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        })}
        // Only on leaving the tile itself, not its picture or name (alpha.28 UI P2, left audit C4).
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          setOver(false);
          dropInto(e, wallpaper.id);
        }}
        {...fileMenuProps(() => wallpaperTarget(wallpaper, chosen))}
      >
        <span
          data-wallpaper-picture=""
          className={cx(
            // Its corners inside the tile's, by the tile's padding (alpha.28 UI P2, left audit B3): 2 px in a row, 4 in a tile.
            'relative block shrink-0 overflow-hidden rounded-[max(0px,calc(var(--radius-md)-2px))] @[15rem]/wallpaper-list:w-full @[15rem]/wallpaper-list:rounded-[max(0px,calc(var(--radius-md)-4px))]',
            shown
              ? 'aspect-video w-8 bg-black'
              : // Its warning beside the name in a row (up to half of it), as tall as a picture in a tile.
                'max-w-[50%] bg-warning-bg px-1 py-0.5 @[15rem]/wallpaper-list:max-w-none @[15rem]/wallpaper-list:min-h-16 @[15rem]/wallpaper-list:py-5',
          )}
        >
          {shown ? (
            <Near31 nearing={nearing} className="absolute inset-0">
              <MediaStill mediaId={shown.mediaId} media="image" />
              <OperatorSkeleton30 identity={`wallpaper-${wallpaper.id}-${shown.mediaId}`} />
            </Near31>
          ) : (
            <span
              data-testid="wallpaper-missing"
              title={missing?.tile}
              className="block py-1 text-center text-[11px] leading-tight font-medium break-words text-warning-fg"
            >
              {missing?.tile}
            </span>
          )}
          {shown && missing && (
            // Some of its pictures missing, the rest going round: a mark, its words in the tile's name. On a row's small
            // picture its mark alone, in the count's corner (the count then in the tile and the row's name).
            <span
              data-testid="wallpaper-some-missing"
              aria-hidden="true"
              className="absolute right-px bottom-px flex items-center gap-0.5 rounded-sm bg-warning-bg px-0.5 text-[10px] leading-3 text-warning-fg tabular-nums @[15rem]/wallpaper-list:top-0.5 @[15rem]/wallpaper-list:right-0.5 @[15rem]/wallpaper-list:bottom-auto @[15rem]/wallpaper-list:px-1 @[15rem]/wallpaper-list:leading-4"
            >
              <FileQuestion size={10} />
              <span className="hidden @[15rem]/wallpaper-list:inline">{missing.count}</span>
            </span>
          )}
          {chosen && (
            <span
              data-testid="wallpaper-chosen"
              className={
                picker
                  ? 'wallpaper-picker-badge'
                  : cx(
                      'absolute top-px left-px flex size-3 items-center justify-center rounded-full @[15rem]/wallpaper-list:top-0.5 @[15rem]/wallpaper-list:left-0.5 @[15rem]/wallpaper-list:size-4',
                      GOLD_SIGN,
                    )
              }
              aria-hidden="true"
            >
              <Check size={11} strokeWidth={3} className="size-2 @[15rem]/wallpaper-list:size-[11px]" />
              {picker && 'In use'}
            </span>
          )}
          {count > 1 && (
            <span
              data-testid="wallpaper-count"
              className={cx(
                'absolute right-px bottom-px items-center gap-0.5 rounded-sm bg-black/70 px-0.5 text-[10px] leading-3 text-white tabular-nums @[15rem]/wallpaper-list:right-0.5 @[15rem]/wallpaper-list:bottom-0.5 @[15rem]/wallpaper-list:px-1 @[15rem]/wallpaper-list:leading-4',
                shown && missing ? 'hidden @[15rem]/wallpaper-list:flex' : 'flex',
              )}
            >
              <Repeat2 size={10} aria-hidden="true" className="hidden @[15rem]/wallpaper-list:block" />
              {count}
              {picker ? ' pictures' : ''}
            </span>
          )}
        </span>
        {picker ? (
          <span data-wallpaper-name="" title={wallpaper.name} className="own-name">
            {wallpaper.name}
          </span>
        ) : (
          <Truncate
            text={wallpaper.name}
            className="flex-1 text-xs @[15rem]/wallpaper-list:mt-0.5 @[15rem]/wallpaper-list:w-full @[15rem]/wallpaper-list:flex-none"
          />
        )}
      </button>
    </li>
  );
}

/**
 * The chosen wallpaper's pictures gone from the library (QA24-WALLBLACK-1: deleted from Media, or gone at a start
 * after it): what the screens show for it, and Find… (Find missing media…, in a folder the operator picks).
 */
function MissingNotice({ wallpaper }: { wallpaper: Wallpaper }) {
  const missing = wallpaperMissing(wallpaper);
  if (!missing) return null;
  return (
    <div
      role="status"
      data-testid="wallpaper-missing-notice"
      className="mx-2 mb-1.5 flex shrink-0 items-start gap-2 rounded-md border border-l-4 border-warning/60 border-l-warning bg-warning-bg px-2 py-1.5 text-xs text-warning-fg"
    >
      <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
      <p className="min-w-0 flex-1">{missing.notice}</p>
      {missing.find.length > 0 && (
        <Button
          size="sm"
          variant="secondary"
          title="Look for it in a folder on this computer"
          data-testid="wallpaper-find-missing"
          onClick={() => void relinkMedia(missing.find)}
        >
          Find…
        </Button>
      )}
    </div>
  );
}

/** Deleting the chosen one: asked first, as it is on the screens whenever nothing is up. */
function DeleteQuestion() {
  const asking = useWallpapers((s) => s.asking);
  if (!asking) return null;
  const close = () => {
    useWallpapers.setState({ asking: null });
  };
  return (
    <ConfirmDialog
      title="Delete the wallpaper in use?"
      confirmLabel="Delete"
      onCancel={close}
      onConfirm={() => void deleteWallpaper(asking.id, asking.name)}
      testId="wallpaper-delete-confirm"
    >
      <p>
        The screens show “<bdi>{asking.name}</bdi>” whenever nothing is up. Without it they show black, until
        another is chosen. Undo brings it back.
      </p>
    </ConfirmDialog>
  );
}

/** `fill`: the whole of its column (Simple Mode's left column, Session 55, Part 18), not a part under the playlists. */
export function WallpapersPanel({
  fill = false,
  picker = false,
  onClose,
  onChosen,
}: {
  fill?: boolean;
  picker?: boolean;
  onClose?: () => void;
  onChosen?: () => void;
} = {}) {
  const view = useWallpapers((s) => s.view);
  const importWork = useWorkProps30('wallpaper-import');
  const initialReadSettled = useWallpapers((s) => s.initialReadSettled);
  // The editor drawn afresh for each wallpaper edited: what was typed for one never shows for the next.
  const editing = useWallpapers((s) => s.editing);
  const [over, setOver] = useState(false);
  const [making, setMaking] = useState(false);
  const headingId = useId();
  // What is this? (Pro Mode's: Simple Mode has no ? of its own), its room held while Help is off (alpha.24,
  // middlehelp): Help coming or going never moves Import…. In the picker too (alpha.29, middle-help:152): there its ?
  // ends the hint line, and without its room the hint wrapped as Help came, and the picker, held at its foot over the
  // Wallpaper row, grew upwards and moved its heading 15-31 px.
  const help = useWhatIsThis('wallpapers', { keepRoom: true });
  useEffect(() => {
    watchWallpapers();
    addWhenEndsToMenu();
  }, []);
  const wallpapers = view?.wallpapers ?? [];
  const chosenOne = wallpapers.find((w) => w.id === view?.chosenId) ?? null;
  // With the text large, the empty card scrolls with nothing focusable in it: it takes the keyboard while it does.
  const [emptyBox, emptyScrolls] = useScrolls();
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      data-testid="wallpapers"
      data-wallpaper-picker-panel={picker ? '' : undefined}
      className={cx(
        '@container/wallpaper-list flex min-h-0 flex-col',
        fill ? 'flex-1' : 'max-h-[45%] shrink-0 border-t border-line',
        // The column's one drop language (alpha.28 UI P2, left audit B4): its accent edge, as well as its fill.
        over && cx('bg-panel-2', DROP_AREA),
      )}
      {...dragsOver((e) => {
        if (!takes(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      })}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        dropInto(e, null);
      }}
    >
      {/* Import…'s words only where they fit beside the heading (alpha.21: the owner's column at its least cut the
          heading to "Wallpap"); its icon alone narrower, named Import… either way. On the left column's lines (alpha.27,
          ui-top11): Import… ends 8 px in, where the pills, the rows and the tiles end. */}
      {/* One heading height in the column (alpha.28 UI P2, left audit A6): h-10, as the others. */}
      <div
        className={`@container/wallpapers flex shrink-0 items-center gap-1 pr-2 pl-3 ${picker ? 'h-10' : 'min-h-10 flex-wrap py-1'}`}
        data-strip=""
      >
        <h2
          id={headingId}
          className={`flex flex-1 items-center gap-1.5 pr-0 pl-2 font-display text-sm font-bold ${picker ? '' : 'min-w-max'}`}
        >
          {!picker && <WallpaperIcon size={15} aria-hidden="true" className="shrink-0 text-muted" />}
          Wallpapers
          {picker && (
            <span data-testid="wallpaper-picker-count">
              <RollNumber30 value={wallpapers.length} />
            </span>
          )}
        </h2>
        {/* Its ? before Import… (alpha.27, ui-top11, the lead's call C): its held room lies beside the heading, so
            Import… ends on the column's edge with Help off as on. */}
        {!picker && help.button}
        {!picker && (
          <IconButton
            icon={Palette}
            size="sm"
            label="Make a background…"
            data-testid="wallpapers-make"
            onClick={() => {
              setMaking(true);
            }}
          />
        )}
        <Button
          size="sm"
          className={picker ? undefined : 'ml-auto @max-[224px]/wallpapers:px-1'}
          icon={picker ? Import : ImagePlus}
          data-testid="wallpapers-import"
          // Its title begins with its name, as it may show its icon alone (middlehelp; the top bar's rule).
          title="Import…: bring pictures in as wallpapers"
          aria-label="Import…"
          {...importWork}
          onClick={() => void importWallpapers()}
        >
          <span className={picker ? 'wallpaper-picker-import-words' : 'hidden @[14rem]/wallpapers:inline'}>
            Import…
          </span>
        </Button>
        {picker && (
          <IconButton
            icon={X}
            size="sm"
            label="Close the wallpaper picker"
            data-testid="wallpaper-picker-close"
            onClick={onClose}
          />
        )}
      </div>
      {chosenOne && <MissingNotice wallpaper={chosenOne} />}
      <div
        className={cx(
          'relative flex min-h-0 flex-1 flex-col',
          picker ? '[--skeleton-tile:9rem]' : '[--skeleton-tile:4.5rem]',
        )}
      >
        {view === null && !initialReadSettled ? (
          // Not read yet is not empty: only its shapes stand there, and a screen reader hears that they are coming.
          <Loading unseen label="Looking for wallpapers…" />
        ) : wallpapers.length === 0 ? (
          <div
            ref={emptyBox}
            role="group"
            aria-label="No wallpapers yet"
            // Its focus ring inside its own edge (alpha.27, ui-top11's pass 2), as the playlists' empty note's: the
            // column round it would cut a ring drawn 2 px out.
            className="min-h-0 overflow-y-auto px-2 pb-2 focus-visible:-outline-offset-2"
            tabIndex={emptyScrolls ? 0 : undefined}
          >
            <EmptyState
              figure={<LineFigure name="projector" />}
              title="No wallpapers yet"
              compact
              first
              data-testid="wallpapers-empty"
            >
              Drop pictures here, use Import or make one. The one you choose shows whenever nothing else is on
              the screens.
            </EmptyState>
          </div>
        ) : (
          // The ring's room above the first row (alpha.27, ui-flows12): the list scrolls, so its top cut the first row's
          // ring away by its 4 px (2 px ring, 2 px apart); its sides and foot had theirs. One short row each under 15rem
          // (WallpaperTile), three tiles to a row from 15rem: two tiles to a row in the least column (ui-flows12,
          // e553cb036) took two rows, and in CI's Windows window the playlists kept 176 of their 180 px (wallpapers.spec).
          <ul
            aria-label="Wallpapers"
            data-wallpaper-grid={picker ? '' : undefined}
            className="grid min-h-0 grid-cols-1 content-start gap-1 overflow-y-auto px-2 pt-1 pb-2 @[15rem]/wallpaper-list:grid-cols-3"
          >
            {wallpapers.map((w) => (
              <WallpaperTile
                key={w.id}
                wallpaper={w}
                chosen={w.id === view?.chosenId}
                picker={picker}
                onChosen={onChosen}
              />
            ))}
          </ul>
        )}
        <OperatorSkeleton30 identity="wallpaper-list" pending={!initialReadSettled} shape="tiles" />
      </div>
      {picker && (
        <div className="shrink-0 p-2">
          <Button
            className="w-full"
            icon={Palette}
            data-testid="wallpapers-make"
            onClick={() => {
              setMaking(true);
            }}
          >
            Make a background…
          </Button>
        </div>
      )}
      {picker && (
        <div className="wallpaper-picker-hint">
          <Download size={14} aria-hidden="true" />
          <span className="wallpaper-picker-hint-words">Drag pictures here to add them</span>
          {help.button}
        </div>
      )}
      <WallpaperEditor key={editing ?? ''} />
      <DeleteQuestion />
      {making && (
        <MakeBackground
          onUse={putUpAsWallpaper}
          onClose={() => {
            setMaking(false);
          }}
        />
      )}
    </div>
  );
}

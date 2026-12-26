import { Words31 } from '../ui/movement/Answers31';
import { ConsoleIcon30 } from '../ui/buttons/ConsoleButtonPaint';
import { useWorkProps30 } from '../operator/start/operator-work';
import { useMode } from '../operator/top-bar/mode-store';
import { useMemo } from 'react';
import { PlaylistFind, useRowFind } from '../playlists/panel/PlaylistFind';
import { dragsOver } from '../playlists/rows/drag';
import { exportPlaylistFile, importPlaylistFile } from '../playlists/add/m3u-actions';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { formatDuration } from '../../../shared/words/format';
import type { MusicPlaylist } from '../../../shared/video-and-sound/music';
import { useShowBesideMusic } from '../engine/show-on';
import { connectConversions, jobFor, useConvert } from '../library/videos/convert-store';
import { jobBusy } from '../library/videos/converting';
import { loadMedia, useMedia } from '../library/list/library-store';
import { Button, IconButton } from '../ui/buttons/Button';
import { ConfirmDialog, Dialog } from '../ui/dialogs/Dialog';
import { TextInput } from '../ui/panels/Field';
import { cx } from '../ui/drawing/cx';
import { rowClass } from '../ui/lists/ListRow';
import { isMenuKey, Menu, MenuButton, menuBelow, menuPlace, type MenuPlace } from '../ui/dialogs/Menu';
import { fileMenuProps } from '../files/FileMenu';
import { trackTarget } from '../files/targets';
import { plural } from '../ui/drawing/text';
import {
  ArrowDown,
  ArrowUp,
  Import,
  Link2,
  ListMusic,
  ListPlus,
  Pencil,
  Play,
  Plus,
} from '../ui/drawing/icons';
import { Checkbox } from '../ui/buttons/Toggle';
import { LineFigure } from '../ui/drawing/LineFigure';
import { EmptyState } from '../ui/panels/States';
import { Truncate } from '../ui/lists/Truncate';
import {
  clickedMany,
  connectMusic,
  deleteManyMusic,
  deleteMusic,
  musicAction,
  shownMusic,
  takeOutTrack,
  takeOutTracks,
  useMusic,
} from './music-store';
import { isRemoveKey } from '../playlists/panel/playlist-shared';
import {
  BoxOverlay,
  boxChoice,
  ChosenBar,
  chosenBarShown,
  isSelectAll,
  rowsTouching,
  useBoxSelect,
} from '../ui/lists/select-many';
import { SteadyRoom, useSteadyRoom } from '../ui/panels/steady-room';
import { MusicPlayer, useMusicPlaying } from './MusicPlayer';
import { createAudioPlaylist, dropSounds, importSounds, takesSounds } from './audio-actions';
import { SoundBars } from './SoundBars';
import { TrackDelete } from './TrackDelete';
import { trackRowClass } from './track-row';
import { TrashButton } from '../ui/buttons/TrashButton';
import { Waiting } from '../ui/numbers/Waiting';
import { openLinkForAudio } from '../links/link-store';
import './music-panel.css';

/*
 * Audio playlists (Session 14) in the live column: music on the audio layer,
 * one track after another, independent of the slides (music before the
 * sabha). Choose a list, play from a track, pause, next and previous, go
 * round again, shuffle; make lists from the library's sounds. Simple Mode
 * had none in Session 55 (Part 18), and has them again under its LIVE since
 * Session 56, as Pro Mode does (music/AudioGroup.tsx; the owner: "build
 * nothing new for it, just make it reachable"). Session 55 (Part 13): the lists are
 * straight under Audio, with no Music heading or ? of their own; with none,
 * Audio asks for one: Create playlist, Import sounds…, From a Link… (YouTube
 * as MP3, Dropbox), or sounds dropped there.
 */

/** A track that cannot play: “Converting…” while Drashti converts it (Session 50), and it plays after. */
function CannotPlay({ mediaId }: { mediaId: string }) {
  const job = useConvert((s) => jobFor(s.jobs, mediaId));
  const busy = jobBusy(job);
  useEffect(() => {
    connectConversions();
  }, []);
  return (
    <span data-testid={busy ? 'track-converting' : undefined}>
      {job?.state === 'converting' && <Waiting kind="making" size={12} className="mr-1.5" />}
      <Words31 working={job?.state === 'converting'}>{busy ? 'Converting…' : 'Cannot play'}</Words31>
    </span>
  );
}

/** The audio playlists, straight under Audio (Session 55, Part 13: no heading of their own). */
export interface MusicPanelProps {
  platform?: string;
}

export function MusicPanel({ platform = 'darwin' }: MusicPanelProps = {}) {
  const importWork = useWorkProps30('audio-import');
  const pro = useMode((s) => s.mode === 'pro');
  const view = useMusic((s) => s.view);
  const shownId = useMusic((s) => s.shownId);
  const playing = useMusicPlaying();
  // The audio playlists Delete asks about: the shown one, or the chosen ones together (Session 44).
  const [removing, setRemoving] = useState<string[] | null>(null);
  useEffect(() => {
    connectMusic();
  }, []);
  const lists = view?.playlists ?? [];
  const shown = shownMusic(view, shownId, playing?.music?.playlistId ?? null);
  const isShownPlaying = playing?.music?.playlistId === shown?.id;
  return (
    <div className="space-y-2 px-3 pb-3" data-testid="music-panel">
      {(shown ?? playing) && (
        <MusicPlayer
          shown={shown}
          listName={lists.find((p) => p.id === playing?.music?.playlistId)?.name ?? null}
        />
      )}
      {!shown ? (
        // None yet: it asks for one (Session 55, Part 13), each way in a button, and sounds dropped here start one.
        <AudioDrop playlistId={null} className="rounded-md border border-dashed border-line-strong">
          {/* The tools' one empty state (ui29 audit TL6): what this is for, and the ways in, Create playlist the one
              strong way, the other two quieter. */}
          <EmptyState
            figure={<LineFigure name="stand" />}
            title="No audio playlists yet"
            first
            compact
            data-testid="music-empty"
            action={
              // One row where all three fit. In LIVE's column two: Create playlist, then the two quieter ways together,
              // never the last one alone; 8 px between, so that a key's foot is not on the key under it (alpha.31).
              <div className="flex flex-wrap justify-center gap-x-1.5 gap-y-3">
                <Button size="sm" variant="strong" icon={ListPlus} onClick={() => void createAudioPlaylist()}>
                  Create playlist
                </Button>
                <div className="flex flex-wrap justify-center gap-x-1.5 gap-y-3">
                  <Button
                    {...importWork}
                    size="sm"
                    variant="ghost"
                    icon={Import}
                    onClick={() => void importSounds(null)}
                  >
                    Import sounds…
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Link2}
                    title="A sound from YouTube (as MP3) or Dropbox"
                    onClick={() => {
                      openLinkForAudio(null);
                    }}
                  >
                    From a Link…
                  </Button>
                </div>
              </div>
            }
          >
            Make one, or drop sounds here.
          </EmptyState>
        </AudioDrop>
      ) : (
        <>
          <AudioPlaylists
            platform={platform}
            lists={lists}
            shown={shown}
            playingId={playing?.music?.playlistId ?? null}
            onDelete={(ids) => {
              setRemoving(ids);
            }}
          />
          <AudioDrop playlistId={shown.id}>
            <Tracks
              key={`${shown.id}-${pro ? 'pro' : 'simple'}`}
              platform={platform}
              playlist={shown}
              playingIndex={isShownPlaying ? (playing?.music?.index ?? null) : null}
            />
          </AudioDrop>
          <Button
            size="sm"
            icon={Plus}
            data-testid="music-add"
            onClick={() => {
              useMusic.setState({ adding: true });
            }}
          >
            Add sounds…
          </Button>
        </>
      )}
      <AddSoundsDialog playlistId={shown?.id ?? null} />
      {removing && removing.length > 0 && (
        <ConfirmDialog
          title={
            removing.length === 1
              ? `Delete the audio playlist “${lists.find((p) => p.id === removing[0])?.name ?? ''}”?`
              : `Delete ${String(removing.length)} audio playlists?`
          }
          confirmLabel="Delete"
          onCancel={() => {
            setRemoving(null);
          }}
          onConfirm={() => {
            const ids = removing;
            setRemoving(null);
            const [only] = ids;
            if (ids.length === 1 && only !== undefined)
              void deleteMusic(only, lists.find((p) => p.id === only)?.name ?? '');
            else
              void deleteManyMusic(
                ids,
                ids.map((id) => lists.find((p) => p.id === id)?.name ?? ''),
              );
          }}
        >
          {removing.length === 1 ? 'The list goes' : 'The lists go'}; the sounds stay in the library. If one
          is playing, the music stops. Undo brings {removing.length === 1 ? 'it' : 'them'} back.
        </ConfirmDialog>
      )}
    </div>
  );
}

/** Audio's + (Session 44): exactly two choices, a new audio playlist or sounds from the computer. */
export function AudioAddMenu() {
  const importWork = useWorkProps30('audio-import');
  const pro = useMode((s) => s.mode === 'pro');
  return (
    <MenuButton
      {...importWork}
      label="Add to Audio"
      title="Create playlist or import"
      icon={Plus}
      goo
      testId="audio-add"
      entries={[
        { label: 'Create playlist', icon: ListPlus, onSelect: () => void createAudioPlaylist() },
        {
          label: 'Import',
          icon: Import,
          onSelect: () => {
            const { view, shownId } = useMusic.getState();
            const id = shownMusic(view, shownId, null)?.id ?? null;
            void (pro ? importPlaylistFile(true, id) : importSounds(id));
          },
        },
      ]}
    />
  );
}

/** Takes sounds dropped on it (files, or sounds from the library's sheet) into `playlistId` (a new one when null). */
function AudioDrop({
  playlistId,
  className,
  children,
}: {
  playlistId: string | null;
  className?: string;
  children: ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      data-testid="audio-drop"
      data-playlist-id={playlistId ?? undefined}
      // Over it, sounds can be dropped (ui29 audit O7; the art direction's area drop): the pointed-at ground and a 2 px
      // field edge inside it, at once, colour only, so it says so with Interface motion Off too; an outline in forced
      // colours, which drop the edge.
      className={cx(
        'rounded-md',
        over && 'bg-(--d-hover) shadow-[inset_0_0_0_2px_var(--color-field)] forced-colors:outline-2',
        className,
      )}
      {...dragsOver((e) => {
        if (!takesSounds(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      })}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        dropSounds(e, playlistId);
      }}
    >
      {children}
    </div>
  );
}

/**
 * The audio playlists, one a row (Session 44): the chosen one's sounds are below, with Rename and Delete at the
 * end of its row; each row takes sounds dropped on it.
 */
function AudioPlaylists({
  platform,
  lists,
  shown,
  playingId,
  onDelete,
}: {
  platform: string;
  lists: readonly MusicPlaylist[];
  shown: MusicPlaylist;
  playingId: string | null;
  /** Ask about deleting these. */
  onDelete: (ids: string[]) => void;
}) {
  const pro = useMode((s) => s.mode === 'pro');
  const renamingId = useMusic((s) => s.renamingId);
  const [menu, setMenu] = useState<{ playlist: MusicPlaylist; at: MenuPlace } | null>(null);
  const marked = useMusic((s) => s.markedLists);
  const listRef = useRef<HTMLUListElement>(null);
  const boxBase = useRef<string[]>([]);
  // The chosen bar's room held while a box is dragged, so the list never moves under it (ui/panels/steady-room.tsx).
  const [barRoom, barHeight, holdBar] = useSteadyRoom();
  const box = useBoxSelect({
    list: listRef,
    hits: (b) => (listRef.current ? rowsTouching(listRef.current, b) : []),
    begin: () => {
      boxBase.current = useMusic.getState().markedLists;
      holdBar();
    },
    onBox: (ids, adding) => {
      const chosen = boxChoice(boxBase.current, ids, adding);
      useMusic.setState({ markedLists: chosen, listAnchor: chosen[0] ?? null });
    },
    onClear: () => {
      useMusic.setState({ markedLists: [], listAnchor: null });
    },
  });
  const many = marked.length > 1;
  /** Delete for this row: the chosen ones together when it is one of them. */
  const deleting = (id: string) => (many && marked.includes(id) ? marked : [id]);
  return (
    <>
      <SteadyRoom
        roomRef={barRoom}
        height={barHeight}
        held={box.box !== null}
        shown={chosenBarShown(marked.length)}
      >
        <ChosenBar
          count={marked.length}
          noun="audio playlists"
          onDelete={() => {
            onDelete(marked);
          }}
          onClear={() => {
            useMusic.setState({ markedLists: [], listAnchor: null });
          }}
        />
      </SteadyRoom>
      <ul
        ref={listRef}
        tabIndex={-1}
        onPointerDown={box.onPointerDown}
        onKeyDown={(e) => {
          if (!isSelectAll(e, platform)) return;
          e.preventDefault();
          const ids = lists.map((p) => p.id);
          useMusic.setState({ markedLists: ids, listAnchor: ids[0] ?? null });
        }}
        className="relative max-h-40 space-y-0.5 overflow-y-auto focus:outline-none"
        aria-label="Audio playlists"
        data-testid="music-playlists"
        data-follow=""
      >
        <BoxOverlay box={box.box} as="li" />
        {lists.map((p) => {
          const chosen = p.id === shown.id;
          if (renamingId === p.id)
            return (
              <li key={p.id} className="py-0.5">
                <TextInput
                  autoFocus
                  aria-label="Name of the audio playlist"
                  defaultValue={p.name}
                  className="w-full"
                  onFocus={(e) => {
                    e.currentTarget.select();
                  }}
                  onBlur={(e) => {
                    useMusic.setState({ renamingId: null });
                    const name = e.target.value.trim();
                    if (name !== '' && name !== p.name)
                      void musicAction(() => window.drashti.music.rename(p.id, name));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.currentTarget.value = p.name;
                      e.currentTarget.blur();
                    }
                  }}
                />
              </li>
            );
          return (
            <li key={p.id} className="group relative" data-select-id={p.id}>
              <AudioDrop playlistId={p.id}>
                <button
                  type="button"
                  data-testid="music-playlist"
                  data-id={p.id}
                  aria-current={chosen ? 'true' : undefined}
                  aria-pressed={many ? marked.includes(p.id) : undefined}
                  className={cx(
                    rowClass({ selected: chosen, marked: many && marked.includes(p.id) }),
                    'flex min-h-9 items-center gap-2 py-1 pl-2.5',
                    chosen ? 'pr-17' : 'pr-2.5',
                  )}
                  onClick={(e) => {
                    const mods = { toggle: platform === 'darwin' ? e.metaKey : e.ctrlKey, range: e.shiftKey };
                    if (mods.toggle || mods.range) {
                      const { markedLists, listAnchor } = useMusic.getState();
                      const next = clickedMany(
                        lists.map((x) => x.id),
                        markedLists,
                        listAnchor,
                        p.id,
                        mods,
                      );
                      useMusic.setState({ markedLists: next.marked, listAnchor: next.anchor });
                      return;
                    }
                    useMusic.setState({ shownId: p.id, markedLists: [p.id], listAnchor: p.id });
                  }}
                  onContextMenu={(e) => {
                    if (!pro) return;
                    e.preventDefault();
                    setMenu({ playlist: p, at: menuPlace(e) });
                  }}
                  onKeyDown={(e) => {
                    if (pro && isMenuKey(e)) {
                      e.preventDefault();
                      setMenu({ playlist: p, at: menuBelow(e.currentTarget) });
                      return;
                    }
                    if (!isRemoveKey(e, platform)) return;
                    e.preventDefault();
                    onDelete(deleting(p.id));
                  }}
                >
                  <ConsoleIcon30
                    icon={playingId === p.id ? Play : ListMusic}
                    size={13}
                    className={cx('shrink-0', playingId === p.id ? 'text-live-edge' : 'text-muted')}
                  />
                  <Truncate text={p.name} className="min-w-0 flex-1 text-sm" />
                  <span className="shrink-0 text-xs text-muted">{plural(p.tracks.length, 'sound')}</span>
                </button>
              </AudioDrop>
              {chosen && (
                <span className="absolute top-1 right-1 flex">
                  <IconButton
                    icon={Pencil}
                    label={`Rename “${p.name}”`}
                    size="sm"
                    onClick={() => {
                      useMusic.setState({ renamingId: p.id });
                    }}
                  />
                  <TrashButton
                    label={`Delete “${p.name}”`}
                    testId="music-delete"
                    onPress={() => {
                      onDelete(deleting(p.id));
                    }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {menu && (
        <Menu
          at={menu.at}
          label={`Audio playlist: ${menu.playlist.name}`}
          onClose={() => {
            setMenu(null);
          }}
          entries={[
            { label: 'Import a Playlist File (M3U)…', onSelect: () => void importPlaylistFile(true) },
            { label: 'Export as M3U…', onSelect: () => void exportPlaylistFile(menu.playlist.id, true) },
          ]}
        />
      )}
    </>
  );
}

function Tracks({
  platform,
  playlist,
  playingIndex,
}: {
  platform: string;
  playlist: MusicPlaylist;
  playingIndex: number | null;
}) {
  const pro = useMode((s) => s.mode === 'pro');
  const playing = useMusicPlaying();
  const calm = useShowBesideMusic();
  const sounds = playing !== null && playing.pausedAtMs === undefined && !calm;
  const listRef = useRef<HTMLOListElement>(null);
  const findRows = useMemo(
    () => playlist.tracks.map((track) => ({ key: track.id, words: `${track.name} ${track.fileName ?? ''}` })),
    [playlist.tracks],
  );
  const find = useRowFind(findRows);
  useEffect(() => {
    if (find.found)
      listRef.current
        ?.querySelector<HTMLElement>(`[data-track-id="${CSS.escape(find.found.key)}"]`)
        ?.scrollIntoView({ block: 'center' });
  }, [find.found]);

  // Many chosen together (Session 44): Cmd/Ctrl and Shift clicks, a box dragged in the list, Cmd-A.
  const all = useMusic((s) => s.markedTracks);
  const ids = playlist.tracks.map((t) => t.id);
  const marked = all.filter((id) => ids.includes(id));
  const many = marked.length > 1;
  const boxBase = useRef<string[]>([]);
  // The chosen bar's room held while a box is dragged, so the list never moves under it (ui/panels/steady-room.tsx).
  const [barRoom, barHeight, holdBar] = useSteadyRoom();
  const box = useBoxSelect({
    list: listRef,
    hits: (b) => (listRef.current ? rowsTouching(listRef.current, b) : []),
    begin: () => {
      boxBase.current = useMusic.getState().markedTracks;
      holdBar();
    },
    onBox: (touched, adding) => {
      const chosen = boxChoice(boxBase.current, touched, adding);
      useMusic.setState({ markedTracks: chosen, trackAnchor: chosen[0] ?? null });
    },
    onClear: () => {
      useMusic.setState({ markedTracks: [], trackAnchor: null });
    },
  });
  /** Take out the chosen ones (or `one`, when it is not one of them), with one Undo. */
  const takeOut = (one?: string) => {
    const chosen = one !== undefined && !(many && marked.includes(one)) ? [one] : marked;
    const tracks = playlist.tracks.flatMap((t, at) =>
      chosen.includes(t.id) ? [{ id: t.id, at, name: t.name }] : [],
    );
    const [only] = tracks;
    if (tracks.length === 1 && only) void takeOutTrack(only.id, only.at, only.name, playlist.name);
    else void takeOutTracks(tracks, playlist.name);
  };
  if (playlist.tracks.length === 0)
    return (
      <p className="px-1 py-2 text-xs text-muted">
        No sounds in it yet: drop sounds here, or Add sounds… below.
      </p>
    );
  return (
    <>
      {pro && <PlaylistFind label="Find in audio playlist" countTestId="music-find-count" find={find} />}
      <SteadyRoom roomRef={barRoom} height={barHeight} held={box.box !== null}>
        <ChosenBar
          count={marked.length}
          noun="sounds"
          deleteLabel="Remove"
          onDelete={() => {
            takeOut();
          }}
          onClear={() => {
            useMusic.setState({ markedTracks: [], trackAnchor: null });
          }}
        />
      </SteadyRoom>
      <ol
        ref={listRef}
        tabIndex={-1}
        onPointerDown={box.onPointerDown}
        onKeyDown={(e) => {
          if (isSelectAll(e, platform)) {
            e.preventDefault();
            useMusic.setState({ markedTracks: ids, trackAnchor: ids[0] ?? null });
          } else if (e.target === e.currentTarget && isRemoveKey(e, platform) && marked.length > 0) {
            e.preventDefault();
            takeOut();
          }
        }}
        className={cx('relative max-h-56 space-y-1 overflow-y-auto focus:outline-none', pro && 'mt-1.5')}
        aria-label={`Tracks of ${playlist.name}`}
        data-testid="music-tracks"
      >
        <BoxOverlay box={box.box} as="li" />
        {playlist.tracks.map((t, i) => {
          const isPlaying =
            playingIndex !== null && playing?.mediaId === t.mediaId && playing.title === t.name;
          const isMarked = marked.includes(t.id);
          return (
            <li
              key={t.id}
              data-testid="music-track"
              data-track-id={t.id}
              data-found={find.found?.key === t.id ? 'true' : undefined}
              data-select-id={t.id}
              data-marked={isMarked ? 'true' : undefined}
              data-playing={isPlaying ? 'true' : undefined}
              // The one right-click menu (Session 55, Part 14): Delete takes it out of this audio playlist only.
              {...fileMenuProps(() =>
                trackTarget({ mediaId: t.mediaId, name: t.name, playable: t.playable }, () => {
                  takeOut(t.id);
                }),
              )}
              className={trackRowClass({ found: find.found?.key === t.id, marked: isMarked })}
            >
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-sm disabled:opacity-50"
                disabled={!t.playable}
                aria-label={`Play from ${t.name}`}
                aria-pressed={many ? isMarked : undefined}
                onClick={(e) => {
                  // Cmd/Ctrl and Shift choose (Session 44); a plain click plays from it.
                  const mods = { toggle: platform === 'darwin' ? e.metaKey : e.ctrlKey, range: e.shiftKey };
                  if (mods.toggle || mods.range) {
                    const { markedTracks, trackAnchor } = useMusic.getState();
                    const next = clickedMany(ids, markedTracks, trackAnchor, t.id, mods);
                    useMusic.setState({ markedTracks: next.marked, trackAnchor: next.anchor });
                    return;
                  }
                  useMusic.setState({ markedTracks: [t.id], trackAnchor: t.id });
                  void musicAction(() => window.drashti.music.play(playlist.id, i));
                }}
                onKeyDown={(e) => {
                  if (!isRemoveKey(e, platform)) return;
                  e.preventDefault();
                  takeOut(t.id);
                }}
              >
                {/* Its number, or the bars while it is the one that plays; under the pointer what a press does. */}
                <span className="music-place text-xs text-muted tabular-nums">
                  {isPlaying ? <SoundBars moves={sounds} /> : <span>{i + 1}</span>}
                  <Play size={12} aria-hidden="true" />
                </span>
                <Truncate text={t.name} className="min-w-0 flex-1" />
                <span className="shrink-0 text-right text-xs text-muted tabular-nums">
                  {!t.playable ? (
                    <CannotPlay mediaId={t.mediaId} />
                  ) : t.durationMs ? (
                    formatDuration(t.durationMs)
                  ) : (
                    ''
                  )}
                </span>
              </button>
              <IconButton
                icon={ArrowUp}
                label="Up"
                size="sm"
                disabled={i === 0}
                onClick={() => void musicAction(() => window.drashti.music.moveTrack(t.id, i - 1))}
              />
              <IconButton
                icon={ArrowDown}
                label="Down"
                size="sm"
                disabled={i === playlist.tracks.length - 1}
                onClick={() => void musicAction(() => window.drashti.music.moveTrack(t.id, i + 1))}
              />
              <TrackDelete
                name={t.name}
                onTakeOut={() => {
                  takeOut(t.id);
                }}
              />
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Add sounds from the media library to the list (ticked, in the library's order). */
function AddSoundsDialog({ playlistId }: { playlistId: string | null }) {
  const adding = useMusic((s) => s.adding);
  const media = useMedia((s) => s.media);
  const [ticked, setTicked] = useState<string[]>([]);
  useEffect(() => {
    if (adding) void loadMedia();
  }, [adding]);
  if (!adding || !playlistId) return null;
  const sounds = media.filter((m) => m.kind === 'audio');
  const close = () => {
    setTicked([]);
    useMusic.setState({ adding: false });
  };
  return (
    <Dialog
      title="Add sounds"
      size="md"
      onClose={close}
      closeLabel="Close add sounds"
      testId="music-add-dialog"
      note={sounds.length > 0 && ticked.length === 0 && 'Tick the sounds to add.'}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            data-testid="music-add-ticked"
            icon={sounds.length === 0 ? Import : undefined}
            disabled={sounds.length > 0 && ticked.length === 0}
            onClick={() => {
              if (sounds.length === 0) {
                close();
                void importSounds(playlistId);
                return;
              }
              void musicAction(() => window.drashti.music.addTracks(playlistId, ticked, null)).then((r) => {
                if (r.ok) close();
              });
            }}
          >
            {sounds.length === 0
              ? 'Import sounds…'
              : ticked.length > 0
                ? `Add ${plural(ticked.length, 'sound')}`
                : 'Add sounds'}
          </Button>
        </>
      }
    >
      {sounds.length === 0 ? (
        <p className="text-sm text-muted">Media has no sounds yet. Bring in MP3, M4A or WAV files.</p>
      ) : (
        <ul className="max-h-96 space-y-1 overflow-y-auto" aria-label="Sounds in the library">
          {sounds.map((m) => (
            <li key={m.id}>
              <Checkbox
                label={<bdi className="wrap-anywhere">{m.name}</bdi>}
                checked={ticked.includes(m.id)}
                disabled={m.missing || m.unplayable !== null}
                onChange={(e) => {
                  setTicked((was) => (e.target.checked ? [...was, m.id] : was.filter((x) => x !== m.id)));
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

export { AudioTimeOptions } from './AudioTimeOptions';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useEngine } from '../engine/engine-store';
import { useMedia } from '../library/library-store';
import { openMediaInfo } from '../library/media-info';
import { pushRemoval } from '../library/undo';
import { dispatch, useNotice } from '../operator/actions';
import { useMode } from '../operator/mode-store';
import { usePractice } from '../practice/practice-store';
import { engineNow } from '../render/clock';
import { useNow } from '../render/useNow';
import { Badge } from '../ui/Badge';
import { IconButton } from '../ui/Button';
import { Camera, Info, MoreHorizontal, Pause, Play, Repeat, StepBack, StepForward } from '../ui/icons';
import { MenuButton, type MenuEntry } from '../ui/Menu';
import { cx } from '../ui/cx';
import { TimeBar } from '../ui/TimeBar';
import { VideoCaptionButton } from '../video-captions/VideoCaptionControl';
import type { PlayingRef } from '../../../shared/engine/playing';
import type { EngineState } from '../../../shared/engine/state';
import { playbackAtMs, playbackLeftMs } from '../../../shared/media';
import { inLastSeconds } from '../../../shared/wallpapers';
import { showFocusedRow } from './bar-room';
import { barNow, moveCommand, pauseCommand, playCommand, type PlayingRow, playingRows } from './playing-rows';
import { Scrub } from './scrub';
import { useFrameMs } from './frame-length';

/*
 * The time bar under LIVE (Session 54): one row for each thing playing, the background video, each video on the slide
 * up (a deck's too), the picture-in-picture box's video, and the sound or an audio playlist's track (in Music too). In
 * Pro Mode it sits under Next and Back, beside the skips and the markers, so they stay where they are however many
 * things play (Session 54's review); in Simple Mode, under the LIVE picture.
 * Each row is its short name and its bar, with its time left (and in Pro Mode its elapsed time), its start and end
 * points and its markers as ticks, and Play or Pause before it. A click or a drag moves it, as an ordinary player's
 * does (Session 56, the owner's words of 11 Nov: "Drag LIVE's time bar ... like an ordinary player", in both modes,
 * and "Pause under LIVE" in Simple Mode): a video's picture follows the finger while dragging, waiting paused at the
 * time under it (markers/scrub.ts), and plays on from where it is let go; a sound jumps there as it is let go. The
 * arrow keys move it too. Every screen, node, the stream, key and fill and the audio player land there in step, as a
 * jump to a marker does (the engine's moveTo, pausePlaying and resumePlaying). Until Session 56 Simple Mode showed the
 * bar and moved nothing, with Play only while something was paused. The practice show has none.
 */

/** The time-bar room's kept height (h-17, px): one wrapped bar's. */
const BAR_ROOM_PX = 68;

/**
 * LIVE keeps one wrapped bar's room whenever bars or the show controls under them are up (alpha.25, item 43).
 * Unlike a remembered minimum height, this also holds before the first bar arrives and when another bar or A-B
 * appears. Extra players scroll inside that room; Tab to any control of a row brings that whole row in (Y02,
 * bar-room.ts: native focus scrolling alone left it cut). Empty at rest, without a cue or picture zoom, so the
 * sections under LIVE can use the room instead.
 * `under` undefined leaves the ordinary, naturally sized bars used outside this fixed LIVE area.
 */
export function PlayingBars({
  className,
  under,
  excludeAudio = false,
}: {
  className?: string;
  under?: ReactNode;
  /** Only when the arranged Sound desk supplies the audio layer's existing transport. */
  excludeAudio?: boolean;
} = {}) {
  const state = useEngine((s) => s.state);
  const practising = usePractice((s) => s.on);
  const pro = useMode((s) => s.mode) === 'pro';
  const rows = useMemo(
    () =>
      practising
        ? []
        : playingRows(state).filter((row) => !excludeAudio || row.playing.ref.layer !== 'audio'),
    [state, practising, excludeAudio],
  );
  const fixed = under !== undefined;
  const bars =
    rows.length > 0 ? (
      <div className="space-y-0.5" data-testid="time-bars">
        {rows.map((row) => (
          <Row
            key={row.key}
            row={row}
            pro={pro}
            fixed={fixed}
            repeating={repeatingOf(state, row.playing.ref)}
          />
        ))}
      </div>
    ) : null;
  if (!fixed) return bars ? <div className={className}>{bars}</div> : null;
  return (
    <div className="group/playing-bars">
      {/* CSS sees the actual rendered controls before layout, including a cue/zoom with no bar yet. No measured
          height or later effect can move their first frame. The test id time-bars still names real rows only. */}
      <div
        className={cx(
          rows.length > 0 ? 'block' : 'hidden',
          'group-has-[[data-live-under]:not(:empty)]/playing-bars:block',
          className,
        )}
      >
        <div
          className="h-17 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]"
          data-testid="time-bar-room"
          // Its kept room's own height (h-17), for the arranged LIVE's split, which gives it less at a squeeze, where it
          // scrolls in that (operator/use-live-tool-split.ts; the lead's B, 16 Dec).
          data-live-lower={BAR_ROOM_PX}
          // Tab to any control of a row brings the whole row in, not only that control (Y02, bar-room.ts).
          onFocus={(event) => {
            showFocusedRow(event.currentTarget, event.target);
          }}
        >
          {bars}
        </div>
      </div>
      <div data-live-under="" className={cx('space-y-2 empty:hidden', className)}>
        {under}
      </div>
    </div>
  );
}

/** The original fixed audio-layer row, for the arranged desk; its native controls and row key stay together. */
export function PlayingAudioRow() {
  const state = useEngine((s) => s.state);
  const practising = usePractice((s) => s.on);
  const pro = useMode((s) => s.mode) === 'pro';
  const row = useMemo(
    () => playingRows(state).find((item) => item.playing.ref.layer === 'audio') ?? null,
    [state],
  );
  return !practising && row ? (
    <Row key={row.key} row={row} pro={pro} fixed repeating={repeatingOf(state, row.playing.ref)} />
  ) : null;
}

/** Whether the background video or the sound goes round from A to B now (alpha.20, the time bar's ⋯). */
function repeatingOf(state: EngineState | null, ref: PlayingRef): boolean {
  if (ref.layer === 'background') {
    const bg = state?.layers.background;
    return bg?.kind === 'media' && bg.ab !== undefined;
  }
  return ref.layer === 'audio' && state?.layers.audio?.ab !== undefined;
}

/** Snapshot (alpha.20): the frame on the screens into Media, with Undo; why not, in the window's notice. */
async function snapshot(ref: PlayingRef): Promise<void> {
  const made = await window.drashti.media.snapshot(ref);
  if (!made.ok) {
    useNotice.setState({ text: made.message });
    return;
  }
  pushRemoval({
    text: `Snapshot “${made.name}” in Media`,
    restore: async () => {
      await window.drashti.media.remove([made.mediaId]);
    },
  });
}

function Row({
  row,
  pro,
  repeating,
  fixed,
}: {
  row: PlayingRow;
  pro: boolean;
  repeating: boolean;
  fixed: boolean;
}) {
  // Where it is, from the engine's time, a few times a second.
  const now = useNow(250);
  const { playing } = row;
  const bar = barNow(playing, now);
  const known = bar.durationMs !== null;
  // The time bar's ⋯ (alpha.20, Pro Mode): A waits here for B, for this showing (the row's key) only.
  const [markA, setMarkA] = useState<number | null>(null);
  const video = playing.ref.layer !== 'audio' && playing.sound !== true;
  const frameMs = useFrameMs(pro && video ? playing.mediaId : null);
  const fileName = useMedia((s) => s.media.find((m) => m.id === playing.mediaId)?.name ?? null);
  // The picture following a drag (Session 56, scrub.ts), let go of with the row (another file, another showing).
  const [scrub] = useState(
    () =>
      new Scrub({
        send: dispatch,
        // A steady clock, only to space the moves.
        now: () => performance.now(),
        later: (ms, run) => {
          const wait = setTimeout(run, ms);
          return () => {
            clearTimeout(wait);
          };
        },
      }),
  );
  useEffect(() => {
    scrub.open();
    return () => {
      scrub.dispose();
    };
  }, [scrub]);
  // A drag under way: the row shows Play or Pause as it was when it began, never the drag's own pause.
  const [before, setBefore] = useState<{ paused: boolean; stopped: boolean } | null>(null);
  const paused = before ? before.paused : playing.paused;
  const stopped = before ? before.stopped : playing.paused || bar.ended;
  const stepFrame = (by: 1 | -1) => {
    if (frameMs !== null && playing.paused)
      void dispatch({ type: 'stepFrame', playing: playing.ref, by, frameMs });
  };
  const abHere = playing.ref.layer === 'background' || playing.ref.layer === 'audio';
  const more: MenuEntry[] = [
    ...(abHere
      ? [
          {
            label: 'Repeat from here (A)',
            icon: Repeat,
            disabled: !known,
            onSelect: () => {
              setMarkA(Math.round(bar.atMs));
            },
          },
          {
            label: '…to here (B)',
            disabled: markA === null || !known,
            onSelect: () => {
              if (markA === null) return;
              void dispatch({
                type: 'repeatAb',
                playing: playing.ref,
                fromMs: markA,
                toMs: Math.round(bar.atMs),
              });
              setMarkA(null);
            },
          },
          ...(repeating
            ? [
                {
                  label: 'Stop repeating A-B',
                  onSelect: () => {
                    void dispatch({ type: 'stopAb', playing: playing.ref });
                  },
                },
              ]
            : []),
        ]
      : []),
    ...(video
      ? [
          {
            label: 'One frame back',
            icon: StepBack,
            separatorBefore: abHere,
            disabled: !playing.paused || frameMs === null,
            onSelect: () => {
              stepFrame(-1);
            },
          },
          {
            label: 'One frame on',
            icon: StepForward,
            disabled: !playing.paused || frameMs === null,
            onSelect: () => {
              stepFrame(1);
            },
          },
          {
            label: 'Snapshot',
            icon: Camera,
            disabled: !known,
            onSelect: () => {
              void snapshot(playing.ref);
            },
          },
        ]
      : []),
    {
      label: 'Media information…',
      icon: Info,
      separatorBefore: true,
      onSelect: () => {
        openMediaInfo({ id: playing.mediaId, name: fileName ?? row.short });
      },
    },
  ];
  // A waiting for B, a tick on the bar.
  const marks = markA === null ? playing.marks : [...playing.marks, { id: 'ab-a', name: 'A', atMs: markA }];
  // The background video's last 10 seconds (Session 55, Part 6, E): its time in amber.
  const ending =
    row.which === 'background' &&
    !playing.clock.loop &&
    bar.durationMs !== null &&
    inLastSeconds(playbackLeftMs(playing.clock, bar.durationMs, now));
  // A video's picture follows a drag; a sound's jumps where it is let go (scrub.ts).
  const follows = playing.ref.layer !== 'audio' && playing.sound !== true;
  const onMove = (ms: number) => {
    scrub.letGo(playing.ref, ms);
    setBefore(null);
  };
  const onScrub = (ms: number | null) => {
    if (ms === null) {
      scrub.cancel();
      setBefore(null);
      return;
    }
    if (!scrub.scrubbing) setBefore({ paused: playing.paused, stopped: playing.paused || bar.ended });
    // What plays as the drag begins: Esc puts it back where it would be by then.
    const clock = playing.clock;
    const length = bar.durationMs;
    const startAt = bar.atMs;
    const began = engineNow();
    scrub.hold(
      () => ({
        ref: playing.ref,
        // Held at its end is not paused: let go before its end, it plays on from there, as Play would.
        paused: playing.paused,
        endMs: !clock.loop && length !== null ? (bar.endMs ?? length) : null,
        at: () =>
          length !== null ? playbackAtMs(clock, length, engineNow()) : startAt + engineNow() - began,
      }),
      ms,
    );
  };
  // The ⋯ (Pro Mode). LIVE's fixed row draws it at the head's right end, above the slider, so it comes before the
  // slider in the page too, and Tab reaches it as the row reads (alpha.27, N01). Its grid cell, not its place in the
  // page, says where it is drawn. The wrapped rows keep it after the slider, where they draw it.
  const moreMenu = pro ? (
    <div className={cx('flex', fixed && 'col-start-5 row-start-1')}>
      <MenuButton
        label={`More for ${row.short}`}
        icon={MoreHorizontal}
        entries={more}
        testId="time-bar-more"
      />
    </div>
  ) : null;
  return (
    <div
      role="group"
      aria-label={ending ? `${row.name}, ending` : row.name}
      // LIVE always keeps the slider on its own line, with an A-B column already reserved. Five pixels above
      // the header and four around the slider protect hover/focus outlines and the time shown during a drag.
      className={cx(
        'min-w-0 items-center gap-x-1.5',
        fixed
          ? 'grid h-17 grid-cols-[1.75rem_5.25rem_2rem_minmax(0,1fr)_auto] grid-rows-[1.75rem_1.75rem] gap-y-[3px] px-1 pt-[5px] pb-1'
          : 'flex flex-wrap gap-y-1',
      )}
      data-testid="time-bar-row"
      data-playing={row.which}
      data-paused={paused ? 'true' : undefined}
      data-last-seconds={ending ? 'true' : undefined}
    >
      <div className={cx('flex', fixed && 'col-start-1 row-start-1')}>
        {stopped ? (
          <IconButton
            icon={Play}
            label="Play"
            size="sm"
            variant="secondary"
            disabled={!known}
            // Show controls (alpha.24, QA24-UIMOTION-SKIP): what the hall sees and hears changes at once.
            instant
            data-testid="time-bar-play"
            onClick={() => void dispatch(playCommand(playing.ref))}
          />
        ) : (
          <IconButton
            icon={Pause}
            label="Pause"
            size="sm"
            variant="secondary"
            disabled={!known}
            instant
            data-testid="time-bar-pause"
            onClick={() => void dispatch(pauseCommand(playing.ref))}
          />
        )}
      </div>
      <span
        className={cx('w-[5.25rem] shrink-0 truncate text-xs text-muted', fixed && 'col-start-2 row-start-1')}
        title={row.short}
      >
        {row.short}
      </span>
      {/* Paused: its Play button says so, with no word of its own (alpha.21, the owner's "remove where its written
          paused, it takes up much space"); the row's data-paused says it to the tests. */}
      {repeating && (
        <Badge
          data-testid="time-bar-ab"
          className={fixed ? 'col-start-3 row-start-1 justify-self-start' : undefined}
        >
          A-B
        </Badge>
      )}
      {/* CC at the head's right end, beside ⋯ in Pro Mode, at the row's end in Simple Mode (no ⋯: it takes that cell
          too), so it lines up with the slider's end under it (alpha.27, ui-live11 on ui-centre11's audit: it stood
          at the start of its stretching cell, mid-row, a wide gap after it). Its row is 28 px, as it is. */}
      {playing.ref.layer !== 'audio' && !playing.sound && (
        <div
          className={cx(
            'flex',
            fixed && 'col-start-4 row-start-1 justify-self-end',
            fixed && !pro && 'col-span-2',
          )}
        >
          <VideoCaptionButton mediaId={playing.mediaId} />
        </div>
      )}
      {fixed && moreMenu}
      <TimeBar
        className={cx('min-w-40 flex-1', fixed && 'col-span-5 col-start-1 row-start-2')}
        label={row.name}
        atMs={bar.atMs}
        durationMs={bar.durationMs}
        startMs={bar.startMs}
        endMs={bar.endMs}
        markers={marks}
        elapsed={pro}
        warning={ending}
        onMove={onMove}
        {...(follows ? { onScrub } : {})}
        {...(pro && video ? { onFrame: stepFrame } : {})}
      />
      {!fixed && moreMenu}
    </div>
  );
}

/**
 * The audio playlist's track's bar in Music (Session 54), under what plays, in Pro Mode: a click or a drag moves it
 * (at its end, on to the next track, as Forward 15 s does); Play and Pause are the row's own, beside it.
 */
export function TrackBar() {
  const state = useEngine((s) => s.state);
  // The track as its row under LIVE has it, keyed alike: the next track is a bar drawn anew (Session 54's review).
  const track = useMemo(() => playingRows(state).find((r) => r.playing.track) ?? null, [state]);
  const now = useNow(250);
  if (!track) return null;
  const bar = barNow(track.playing, now);
  return (
    <TimeBar
      key={track.key}
      label="Time of the track playing"
      testId="music-time-bar"
      atMs={bar.atMs}
      durationMs={bar.durationMs}
      startMs={bar.startMs}
      endMs={bar.endMs}
      markers={track.playing.marks}
      onMove={(ms) => void dispatch(moveCommand(track.playing.ref, ms))}
    />
  );
}

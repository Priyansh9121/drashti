import { useEffect, useRef, useState, type RefObject } from 'react';
import { formatDuration } from '../../../shared/words/format';
import { mediaUrl } from '../../../shared/video-and-sound/media';
import { Button } from '../ui/buttons/Button';
import { Pause, Play } from '../ui/drawing/icons';
import { TimeParts } from './TimeParts';
import { Timeline } from './Timeline';

/*
 * The one trim (alpha.33): a start and an end on a file, for a video in Edit video… and for a sound in its own window.
 * The handles, the boxes and the keys I and O write the same two times.
 */

export interface TrimEnds {
  startMs: number | null;
  endMs: number | null;
}

const TRIM_TYPED = 'Type the start and the end in minutes and seconds.';

/** "1:05.35" for a point, to the millisecond, its last zeros left off. */
export function trimTime(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const seconds = (ms % 60_000) / 1000;
  return `${String(minutes)}:${seconds
    .toFixed(3)
    .padStart(6, '0')
    .replace(/0{1,2}$/u, '')}`;
}

/** Why these times cannot be a trim, or null. A file may not say its length (null): it has no end to be past. */
export function trimProblem({ startMs, endMs }: TrimEnds, durationMs: number | null): string | null {
  const from = Math.max(0, startMs ?? 0);
  const length = durationMs ?? Infinity;
  return from >= length || (endMs ?? length) <= from || (endMs ?? 0) > length + 50
    ? 'Choose an end after the start, both inside it.'
    : null;
}

const goTo = (el: HTMLMediaElement, ms: number) => {
  el.currentTime = ms / 1000;
};

export function useTrimPoints(
  player: RefObject<HTMLMediaElement | null>,
  start: TrimEnds,
  durationMs: number | null,
  /** Which showing of the player it is: its frames are followed anew. */
  shown: unknown = 0,
) {
  const [ends, setEnds] = useState<TrimEnds>({ startMs: start.startMs, endMs: start.endMs });
  /** Its words are no time: nothing can be saved until they are. */
  const [bad, setBad] = useState({ start: false, end: false });
  const [playingPart, setPlayingPart] = useState(false);
  const frameMs = useRef<number | null>(null);
  useEffect(() => {
    const video = player.current;
    if (!video || !('requestVideoFrameCallback' in video)) return;
    const film = video as HTMLVideoElement;
    const frame: VideoFrameRequestCallback = (_now, { mediaTime }) => {
      frameMs.current = Math.ceil(mediaTime * 1000 - 0.000_001);
      callback = film.requestVideoFrameCallback(frame);
    };
    let callback = film.requestVideoFrameCallback(frame);
    return () => film.cancelVideoFrameCallback(callback);
  }, [player, shown]);

  const from = Math.max(0, ends.startMs ?? 0);
  const to = Math.max(from, Math.min(durationMs ?? Number.MAX_SAFE_INTEGER, ends.endMs ?? durationMs ?? 0));
  const setStart = (ms: number | null) => {
    setBad((b) => ({ ...b, start: ms === null }));
    if (ms !== null) setEnds((e) => ({ ...e, startMs: ms === 0 ? null : ms }));
  };
  const setEnd = (ms: number | null) => {
    setBad((b) => ({ ...b, end: ms === null }));
    // Emptied, or taken back to 0, where the file does not say its length: its end.
    if (ms !== null) setEnds((e) => ({ ...e, endMs: ms === (durationMs ?? 0) ? null : ms }));
  };
  const now = () => Math.round((player.current?.currentTime ?? 0) * 1000);
  // A paused seek updates the play head before the new frame is presented.
  const shownFrame = () => {
    const el = player.current;
    return !el || el.paused || el.seeking ? now() : (frameMs.current ?? now());
  };
  const startHere = () => setStart(shownFrame());
  const endHere = () => setEnd(now());
  return {
    ends,
    from,
    to,
    setStart,
    setEnd,
    /** Why the times cannot be saved, or null. */
    problem: bad.start || bad.end ? TRIM_TYPED : trimProblem(ends, durationMs),
    startMoved: bad.start || (ends.startMs ?? 0) !== (start.startMs ?? 0),
    endMoved: bad.end || ends.endMs !== start.endMs,
    put: (next: TrimEnds) => {
      setEnds({ startMs: next.startMs, endMs: next.endMs });
      setBad({ start: false, end: false });
    },
    startHere,
    endHere,
    playingPart,
    playPart: () => {
      const el = player.current;
      if (!el) return;
      if (playingPart) {
        el.pause();
        return;
      }
      goTo(el, from);
      setPlayingPart(true);
      void el.play().catch(() => setPlayingPart(false));
    },
    /** The player moved on: the part played stops at its end. */
    moved: () => {
      const el = player.current;
      if (!playingPart || !el || now() < to) return;
      el.pause();
      setPlayingPart(false);
    },
    paused: () => setPlayingPart(false),
    seeking: () => {
      frameMs.current = null;
    },
    /** I and O: the start or the end at the play head (not while typing in a box). */
    key: (e: Pick<KeyboardEvent, 'key' | 'target' | 'metaKey' | 'ctrlKey' | 'altKey' | 'preventDefault'>) => {
      const typing =
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLInputElement && e.target.type !== 'range');
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== 'i' && key !== 'o') return;
      e.preventDefault();
      if (key === 'i') startHere();
      else endHere();
    },
  };
}
export type TrimPoints = ReturnType<typeof useTrimPoints>;

/** The strip with its two handles and the play head; the picture follows the handle moved. */
export function TrimStrip({
  mediaId,
  trim,
  durationMs,
  playheadMs,
  keyframeMs = null,
  onSeek,
}: {
  mediaId: string;
  trim: TrimPoints;
  durationMs: number;
  playheadMs: number;
  keyframeMs?: number | null;
  onSeek: (ms: number) => void;
}) {
  return (
    <Timeline
      src={mediaUrl(mediaId)}
      durationMs={durationMs}
      startMs={trim.from}
      endMs={trim.to}
      playheadMs={playheadMs}
      keyframeMs={keyframeMs}
      onStart={(ms) => {
        trim.setStart(ms);
        onSeek(ms);
      }}
      onEnd={(ms) => {
        trim.setEnd(ms);
        onSeek(ms);
      }}
      onSeek={onSeek}
    />
  );
}

/** The two times, what they keep, and Play: always in step with the handles. */
export function TrimFields({
  trim,
  durationMs,
  onSeek,
}: {
  trim: TrimPoints;
  durationMs: number | null;
  onSeek: (ms: number) => void;
}) {
  const length = durationMs ?? 0;
  const edge = (set: (ms: number | null) => void) => (ms: number | null) => {
    set(ms);
    if (ms !== null && ms <= length) onSeek(ms);
  };
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <Button
        type="button"
        icon={trim.playingPart ? Pause : Play}
        data-testid="markers-play-part"
        disabled={durationMs === null}
        onClick={trim.playPart}
      >
        {trim.playingPart ? 'Pause' : 'Play what is kept'}
      </Button>
      <TimeParts
        label="Start"
        data-testid="markers-start"
        ms={trim.from}
        lengthMs={length}
        onChange={edge(trim.setStart)}
      />
      {durationMs !== null && (
        <p data-testid="markers-length" className="text-sm font-bold tabular-nums" role="status">
          Keeps {formatDuration(trim.to - trim.from)} of {formatDuration(length)}
        </p>
      )}
      <TimeParts
        label="End"
        data-testid="markers-end"
        ms={trim.ends.endMs ?? length}
        lengthMs={length}
        emptyMs={length}
        onChange={edge(trim.setEnd)}
      />
    </div>
  );
}

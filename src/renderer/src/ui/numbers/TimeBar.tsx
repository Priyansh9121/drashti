import type { KeyboardEvent, PointerEvent } from 'react';
import { useRef, useState } from 'react';
import { formatDuration } from '../../../../shared/words/format';
import { isKeyboardFocused } from '../../operator/layout/focus-origin';
import { cx } from '../drawing/cx';
import { barFraction, barSpan, frameKey, keyPress, leftText, timeAt, timeWords, WAVE_BOX } from './time-bar';
import './time-bar-forced-colors.css';
import { stillHeld } from '../lists/still-held';

/*
 * The time bar (Session 54): a file's time, as LIVE, Music and a phone show what plays, and as a phone shows a video
 * played on the phone alone. The bar is the whole file: the part outside its start and end points dimmed, a short
 * upright line at each point it has, a tick at each marker, what has played from the start point filled, and the play
 * head; the elapsed time (into the file) before it and the time left (to the end point) after it. Given `onMove`, a
 * click or a drag moves it, once, on release: while dragging, the time under the finger shows above it and the head
 * follows the finger (Esc, or the pointer taken away, moves nothing); and it is a slider for the keyboard (the arrows
 * 5 s, Page Up and Page Down 30 s if reached with Tab, Home and End its points), each key a move. Given `onScrub` too
 * (Session 56: LIVE's bar for a video, markers/scrub.ts), the picture follows a drag as an ordinary player's does: once the pointer held on
 * the bar has moved a few pixels, each new time under it, and null if the drag is let go of with no move (Esc), to put
 * it back. A hand that is gone with no release heard (alpha.31: a system box took the mouse, or the pointer was taken
 * away) leaves the picture where it followed to: the hall has seen it there. Without `onMove`, the bar only shows. Purely
 * what it is given: where it is now comes from its parent, each drawing.
 */

/** How far (CSS px) the pointer held on the bar moves before the picture follows it: a click stays one move. */
export const SCRUB_SLOP_PX = 4;

/** A marker of the file, a tick on the bar. */
export interface TimeBarMarker {
  id: string;
  name: string;
  atMs: number;
}

export interface TimeBarProps {
  /** What it is, for screen readers ("The background video"). */
  label: string;
  /** Where it is now (ms into its file). */
  atMs: number;
  /** Its file's length (ms); null while not known: the bar waits, dimmed, and nothing moves it. */
  durationMs: number | null;
  /** Its start point (ms into the file); left out, the file's start. */
  startMs?: number;
  /** Its end point (ms into the file); left out or null, the file's end. */
  endMs?: number | null;
  /** The file's markers: ticks along the bar. */
  markers?: readonly TimeBarMarker[];
  /** Move it there (ms into the file, between its points), once, on release; left out, the bar only shows. */
  onMove?: (ms: number) => void;
  /**
   * The picture follows a drag (Session 56): each new time under the pointer held and moved on the bar; null when the
   * drag is let go of with no move (Esc). onMove still has where it is let go, or was last held.
   */
  onScrub?: (ms: number | null) => void;
  /** Alt with ← or → (alpha.20): one frame back (-1) or on (1); left out, those keys do nothing here. */
  onFrame?: (by: 1 | -1) => void;
  /** 'lg' for a finger (a phone's: 44 px tall, larger words); 'sm' beside LIVE's small buttons. */
  size?: 'sm' | 'lg';
  /** The elapsed time before the bar (Simple Mode shows the time left alone). */
  elapsed?: boolean;
  /** Its last seconds (Session 55, Part 6, E: a video about to end): its times and its fill in amber. */
  warning?: boolean;
  /** The file's own shape (a path in WAVE_BOX) in place of the plain line, its played part filled (alpha.31). */
  wave?: string | null;
  /** The time under the mouse shows as it passes over the bar, before any press. */
  peek?: boolean;
  className?: string;
  /** Tests find the bar itself (the slider) by this; its parts are named after it. */
  testId?: string;
}

const SIZES = {
  sm: { box: 'gap-1.5 text-xs', track: 'h-7', line: 'h-1', head: 'size-3', point: 'h-3', tick: 'h-2' },
  lg: { box: 'gap-2 text-base', track: 'h-11', line: 'h-1.5', head: 'size-5', point: 'h-5', tick: 'h-3' },
} as const;

/** A time along the bar, as a CSS left. */
const left = (ms: number, durationMs: number) => `${String(barFraction(ms, durationMs) * 100)}%`;

export function TimeBar({
  label,
  atMs,
  durationMs,
  startMs = 0,
  endMs = null,
  markers = [],
  onMove,
  onScrub,
  onFrame,
  size = 'sm',
  elapsed = true,
  warning = false,
  wave = null,
  peek = false,
  className,
  testId = 'time-bar',
}: TimeBarProps) {
  const track = useRef<HTMLDivElement>(null);
  // The time under the finger while a drag (or a press) is held, and which pointer holds it.
  const [held, setHeld] = useState<number | null>(null);
  // The same time, read when the bar is let go: it moves to what it showed (Session 56: on a scaled Windows display the
  // let-go point can lie a fraction of a pixel from the last move's, a few milliseconds away).
  const heldAt = useRef<number | null>(null);
  const hold = (ms: number | null) => {
    heldAt.current = ms;
    setHeld(ms);
  };
  const pointer = useRef<number | null>(null);
  // The time the mouse is over, with nothing held (peek).
  const [over, setOver] = useState<number | null>(null);
  // Where the press began (CSS px), whether the picture has followed it yet, and the last time it was given.
  const pressX = useRef<number | null>(null);
  const scrubbed = useRef(false);
  const lastScrub = useRef<number | null>(null);
  const known = durationMs !== null && durationMs > 0;
  const span = barSpan(known ? durationMs : 0, startMs, endMs);
  const at = Math.min(span.endMs, Math.max(span.startMs, atMs));
  const movable = onMove !== undefined && known;
  const s = SIZES[size];

  /** The time under a point on the screen, kept between the points. */
  const timeUnder = (clientX: number): number => {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return at;
    return timeAt((clientX - box.left) / box.width, span);
  };
  const letGo = (moveTo: number | null) => {
    const el = track.current;
    const id = pointer.current;
    const followed = scrubbed.current;
    pointer.current = null;
    pressX.current = null;
    scrubbed.current = false;
    lastScrub.current = null;
    hold(null);
    if (el && id !== null && el.hasPointerCapture(id)) el.releasePointerCapture(id);
    if (moveTo !== null && movable) onMove(moveTo);
    // The picture followed a drag let go of with no move: it goes back.
    else if (followed) onScrub?.(null);
  };
  /** The hand is gone, and no release was heard: where the picture followed it to it stays, else nothing moves. */
  const handGone = () => {
    letGo(scrubbed.current ? heldAt.current : null);
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!movable || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current = e.pointerId;
    pressX.current = e.clientX;
    scrubbed.current = false;
    lastScrub.current = null;
    hold(timeUnder(e.clientX));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (peek && movable && e.pointerType === 'mouse') setOver(timeUnder(e.clientX));
    if (pointer.current !== e.pointerId) return;
    // Only while the button is held: the mouse passing over the bar would go on moving what the hall sees.
    if (!stillHeld(e, handGone)) return;
    const under = timeUnder(e.clientX);
    hold(under);
    // The picture follows (Session 56) once the pointer has moved a few pixels: a click stays one move.
    if (!onScrub) return;
    if (!scrubbed.current && Math.abs(e.clientX - (pressX.current ?? e.clientX)) < SCRUB_SLOP_PX) return;
    scrubbed.current = true;
    if (under === lastScrub.current) return;
    lastScrub.current = under;
    onScrub(under);
  };
  // Let go: it moves where it was held, once. Taken away (the system's own gesture, a phone's scroll): handGone.
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current === e.pointerId) letGo(heldAt.current ?? timeUnder(e.clientX));
  };
  const onPointerGone = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current === e.pointerId) handGone();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // A drag under way: Esc lets go of it, moving nothing.
    if (held !== null && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      letGo(null);
      return;
    }
    if (!movable) return;
    // One frame back or on (alpha.20): the bar's own keys too, one step a press.
    const frame = frameKey(e);
    if (onFrame && frame !== null) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) onFrame(frame);
      return;
    }
    const press = keyPress(e, at, span);
    if (!press) return;
    // The mouse was on it last: a clicker's Next and Back are the show's, never half a minute of the hall's video.
    if (e.key.startsWith('Page') && !isKeyboardFocused(e.currentTarget)) return;
    // The bar's keys are its own: the show's keys (the arrows are Next and Back) never hear them. One move a press:
    // a key held down moves nothing more (Session 54's review: before, each repeat was a jump on every screen).
    e.preventDefault();
    e.stopPropagation();
    if (press.to !== null) onMove(press.to);
  };

  const head = held ?? at;
  // What the small tip over the bar says: the time held, else the one the mouse is over.
  const said = held ?? over;
  const words = known ? timeWords(at, span) : 'Its length is not known yet';
  // A slider while it can move; a bar that only shows otherwise (Simple Mode, or its length not known yet).
  const role = movable
    ? {
        role: 'slider',
        tabIndex: 0,
        'aria-valuemin': Math.floor(span.startMs / 1000),
        'aria-valuemax': Math.floor(span.endMs / 1000),
        'aria-valuenow': Math.floor(at / 1000),
        'aria-valuetext': words,
        'aria-orientation': 'horizontal' as const,
      }
    : {
        role: 'progressbar',
        'aria-valuemin': Math.floor(span.startMs / 1000),
        'aria-valuemax': Math.max(Math.floor(span.startMs / 1000), Math.floor(span.endMs / 1000)),
        'aria-valuenow': Math.floor(at / 1000),
        'aria-valuetext': words,
      };
  return (
    <div className={cx('flex min-w-0 items-center tabular-nums', s.box, className)}>
      {elapsed && (
        <span
          className={cx('shrink-0', warning ? 'font-semibold text-warning-fg' : 'text-muted')}
          aria-hidden="true"
          data-testid={`${testId}-elapsed`}
        >
          {known ? formatDuration(at) : '–:––'}
        </span>
      )}
      <div
        ref={track}
        aria-label={label}
        {...role}
        data-testid={testId}
        data-at={Math.round(at)}
        data-held={held === null ? undefined : String(held)}
        data-wave={wave === null ? undefined : ''}
        className={cx(
          'relative min-w-0 flex-1 rounded-sm',
          s.track,
          movable ? 'cursor-pointer touch-pan-y' : 'cursor-default',
          !known && 'opacity-40',
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerGone}
        onLostPointerCapture={onPointerGone}
        onPointerLeave={() => {
          setOver(null);
        }}
        onKeyDown={onKeyDown}
      >
        {/* The whole file; outside its points dimmed; from its start point to where it is, filled. */}
        <div
          aria-hidden="true"
          data-time-bar="rail"
          className={cx(
            'pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full bg-panel-3',
            s.line,
          )}
        >
          {known && (
            <>
              <div
                data-time-bar="outside"
                className="absolute inset-y-0 left-0 bg-ink/60"
                style={{ width: left(span.startMs, span.durationMs) }}
              />
              <div
                data-time-bar="outside"
                className="absolute inset-y-0 right-0 bg-ink/60"
                style={{ left: left(span.endMs, span.durationMs) }}
              />
              <div
                data-time-bar="played"
                className={cx('absolute inset-y-0', warning ? 'bg-warning' : 'bg-accent')}
                style={{
                  left: left(span.startMs, span.durationMs),
                  width: `${String(Math.max(0, barFraction(at, span.durationMs) - barFraction(span.startMs, span.durationMs)) * 100)}%`,
                }}
              />
            </>
          )}
        </div>
        {known && wave !== null && <Wave path={wave} played={barFraction(head, span.durationMs)} />}
        {known &&
          [
            span.startMs > 0 ? { which: 'start', ms: span.startMs } : null,
            span.endMs < span.durationMs ? { which: 'end', ms: span.endMs } : null,
          ].map(
            (point) =>
              point && (
                <span
                  key={point.which}
                  aria-hidden="true"
                  data-point={point.which}
                  className={cx(
                    'pointer-events-none absolute top-1/2 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg',
                    s.point,
                  )}
                  style={{ left: left(point.ms, span.durationMs) }}
                />
              ),
          )}
        {known &&
          markers.map((m) => (
            <span
              key={m.id}
              aria-hidden="true"
              data-marker={m.id}
              className={cx(
                'pointer-events-none absolute top-1/2 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-muted',
                s.tick,
              )}
              style={{ left: left(m.atMs, span.durationMs) }}
            />
          ))}
        {known && (
          <span
            aria-hidden="true"
            data-testid={`${testId}-head`}
            data-time-bar="head"
            className={cx(
              'pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink bg-fg',
              s.head,
            )}
            style={{ left: left(head, span.durationMs) }}
          />
        )}
        {/* The time under the finger while dragging, or under the mouse: above the bar, never past its ends. */}
        {said !== null && known && (
          <span
            aria-hidden="true"
            data-testid={`${testId}-${held === null ? 'over' : 'under'}`}
            className="pointer-events-none absolute bottom-full z-10 mb-1 rounded-md border border-line-strong bg-panel-2 px-1.5 py-0.5 whitespace-nowrap text-fg shadow-card"
            style={{
              left: left(said, span.durationMs),
              transform: `translateX(-${String(barFraction(said, span.durationMs) * 100)}%)`,
            }}
          >
            {formatDuration(said)}
          </span>
        )}
      </div>
      <span
        className={cx('shrink-0', warning ? 'font-semibold text-warning-fg' : 'text-muted')}
        aria-hidden="true"
        data-testid={`${testId}-left`}
      >
        {known ? leftText(at, span) : '–:––'}
      </span>
    </div>
  );
}

/** The whole shape, quiet, and over it as much of it as has been played (music/music-player.css). */
function Wave({ path, played }: { path: string; played: number }) {
  return ['whole', 'played'].map((part) => (
    <svg
      key={part}
      aria-hidden="true"
      data-time-wave={part}
      viewBox={`0 0 ${String(WAVE_BOX.wide)} ${String(WAVE_BOX.high)}`}
      preserveAspectRatio="none"
      style={part === 'played' ? { clipPath: `inset(0 ${String((1 - played) * 100)}% 0 0)` } : undefined}
    >
      <path d={path} />
    </svg>
  ));
}

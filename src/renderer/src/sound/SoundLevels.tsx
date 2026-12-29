import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import {
  FULL_LEVELS,
  kindLevel,
  silentWords,
  SOUND_KINDS,
  type SoundKind,
  type SoundLevel,
} from '../../../shared/video-and-sound/sound';
import { useEngine } from '../engine/engine-store';
import { ANSWER_MS } from '../library/undo/at-once';
import { useNotice } from '../operator/actions';
import { cx } from '../ui/drawing/cx';
import { ConsoleIcon30 } from '../ui/buttons/ConsoleButtonPaint';
import { AlertTriangle, Speaker, Volume2, VolumeX } from '../ui/drawing/icons';
import { Tooltip } from '../ui/panels/Tooltip';
import { connectSound, useSound } from '../screens/sound-store';
import { latestSender } from './latest-sender';
import { StepKey, useLevelHands } from './LevelHands';
// The sliders' quiet rail and thumb (the LIVE column audit's L6), wherever the levels are drawn.
import '../ui/panels/level.css';
import '../operator/live/layout-live.css';

/*
 * The sound's two levels (X33, the owner's ask of 19 Nov 2026: "a volume button for both audio and video ... including a
 * mute checkbox like a green or red toggle"), just above Audio under LIVE, in Pro and Simple Mode alike: Audio's (the
 * audio playlists and every sound) and Video's (the videos' sound), each 0 to 100 % with its switch, green with "Sound
 * on" or red with "Muted", an icon on each, so it never rests on colour alone. What they are is the engine's state
 * (shared/video-and-sound/sound.ts), the one place every page that plays sound reads; the status bar says what is muted (MutedStatus).
 */

const NAMES: Readonly<Record<SoundKind, string>> = { audio: 'Audio', video: 'Video' };

/** How long a level just moved shows where the hand left it, before the engine's word on it (ms). */
const SETTLE_MS = 600;

/** Levels sent and not answered yet. */
const onTheWay: Record<SoundKind, number> = { audio: 0, video: 0 };

async function sendLevel(kind: SoundKind, level: number): Promise<void> {
  onTheWay[kind] += 1;
  try {
    const result = await window.drashti.sound.setLevel(kind, level);
    if (!result.ok) useNotice.setState({ text: result.message });
  } finally {
    onTheWay[kind] -= 1;
  }
}

/** Each level as it moves: a few a second at most, ending where it is let go (latest-sender.ts). */
const senders: Readonly<Record<SoundKind, (level: number) => void>> = {
  audio: latestSender((level) => void sendLevel('audio', level)),
  video: latestSender((level) => void sendLevel('video', level)),
};

async function setMuted(kind: SoundKind, muted: boolean): Promise<void> {
  const result = await window.drashti.sound.setMuted(kind, muted);
  if (!result.ok) useNotice.setState({ text: result.message });
}

export function SoundLevels({
  onOpenSound = null,
  showOutput = true,
  long = false,
}: {
  onOpenSound?: (() => void) | null;
  /** The Sound desk's: each level a row of its own, the column wide, with − and + at its rail's ends (alpha.31). */
  long?: boolean;
  /** The arranged desk relocates the same native SoundStatus once, at the music row's right end. */
  showOutput?: boolean;
}) {
  const levels = useEngine((s) => s.state?.sound?.levels) ?? FULL_LEVELS;
  // Below 700 px tall the two levels share one row (alpha.28, ui29 P4e, the owner's "Compact LIVE block", 10 Dec): the
  // LIVE block keeps its whole 16:9 picture and still stands in CI's 1024 × 645 and Windows' 1008 × 681, 140 px left
  // under it (LiveColumn's LIVE_REST_MIN_PX). Each switch is then its icon and colour alone and each percent is said,
  // not shown: both stay in the accessibility tree (ui-live-size.spec.ts). Where Simple Mode's strip (its "strip"
  // container, SimpleApp.tsx) is under the 240 px they need side by side (6 + 124 + 8 + 96 + 6: a scrollbar's room
  // beside the LIVE column at its least, Windows' 17 px or a Mac's classic 11), they go one under the other, 4 px apart,
  // their sliders on one line as above 700 px tall, so neither ever lies over the other (operator-fit on GitHub
  // Windows, run 49657591120); where they fit, one row as before.
  return (
    <div
      role="group"
      aria-label="Sound levels"
      // Its top and bottom give where LIVE's room is short (LiveColumn.tsx GIVE_SLOTS).
      className="space-y-1.5 px-3 pt-[calc(0.5rem_-_var(--live-give-levels-top,0px))] pb-[calc(0.5rem_-_var(--live-give-levels-bottom,0px))] [@media(max-height:699px)]:grid [@media(max-height:699px)]:grid-cols-[minmax(0,31fr)_minmax(0,24fr)] [@media(max-height:699px)]:gap-x-[var(--room-sound-gap,0.5rem)] [@media(max-height:699px)]:gap-y-2 [@media(max-height:699px)]:space-y-0 [@media(max-height:699px)]:@max-[240px]/strip:grid-cols-1 [@media(max-height:699px)]:@max-[240px]/strip:gap-y-1"
      data-testid="sound-levels"
      data-live-give="levels-top levels-bottom"
    >
      {SOUND_KINDS.map((kind) => (
        <LevelLine
          key={kind}
          kind={kind}
          level={levels[kind]}
          long={long}
          // Where the sound goes, before Audio's name (alpha.28.1: in the status bar until then); Video keeps the same
          // room, so both sliders start on one line. Below 700 px tall, the rows side by side, Video needs none, and
          // each half is as its row needs at least (Audio 124 px: Sound, its name, a 24 px slider and its mute, 4 px
          // apart; Video 96), 31 : 24, 8 px between: both fit beside Simple Mode's Record in the LIVE column at its least
          // (232 px for the two, operator-fit) where no scrollbar takes room; where one does, one under the other.
          lead={
            !showOutput ? null : kind === 'audio' ? (
              <SoundStatus onOpen={onOpenSound} />
            ) : (
              <span
                data-sound-output-spacer=""
                aria-hidden="true"
                className="h-6 w-6 shrink-0 [@media(max-height:699px)]:hidden [@media(max-height:699px)]:@max-[240px]/strip:block"
              />
            )
          }
        />
      ))}
    </div>
  );
}

/** Compatibility export: both unchanged alpha.28 controls; arranged desks mount SoundLevels directly. */
export const AudioToolLevels = SoundLevels;

/** One level: its name, its slider and its percent, and its switch. */
function LevelLine({
  kind,
  level,
  lead,
  long,
}: {
  kind: SoundKind;
  level: SoundLevel;
  lead: ReactNode;
  long: boolean;
}) {
  const id = useId();
  const said = Math.round(level.level * 100);
  // Where the hand left it, until the engine has said it (a moment after the last move).
  const [moving, setMoving] = useState<number | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current);
    },
    [],
  );
  const shown = moving ?? said;
  const turn = (value: number) => {
    setMoving(value);
    senders[kind](value / 100);
    if (settle.current) clearTimeout(settle.current);
    const since = performance.now();
    // Main at other work: the thumb never goes back to the old level while the new one is still on its way (alpha.33).
    const settled = () => {
      const waits = onTheWay[kind] > 0 && performance.now() - since < ANSWER_MS;
      settle.current = waits ? setTimeout(settled, SETTLE_MS) : null;
      if (!waits) setMoving(null);
    };
    settle.current = setTimeout(settled, SETTLE_MS);
  };
  const { row, by, rail } = useLevelHands(shown, turn);
  const name = (
    <span id={`${id}-name`} className="w-10 shrink-0 text-sm font-medium text-fg">
      {NAMES[kind]}
    </span>
  );
  const mute = <MuteSwitch kind={kind} muted={level.muted} nameId={`${id}-name`} />;
  // Drawn as quietly as the time bars (the LIVE column audit's L6): its own track a 4 px rail with the level filled in
  // the accent up to the thumb's centre, and the look's own 14 px thumb (ui/panels/level.css, from --live-level); the native bar
  // went, which at 100 % was a heavy bar louder than Next. Muted, the fill takes the muted colour, so the row reads muted
  // beside its red switch (O7). The input keeps its 24 px target (targets-24.spec.ts). The Sound desk's is larger, and
  // its rail empty while muted (sound-desk.css).
  const slider = (
    <input
      {...(long ? rail : {})}
      id={`${id}-level`}
      type="range"
      min={0}
      max={100}
      step={1}
      value={shown}
      aria-labelledby={`${id}-name`}
      aria-valuetext={`${String(shown)}%`}
      data-testid={`sound-level-${kind}-slider`}
      onChange={(e) => {
        turn(Number(e.target.value));
      }}
      // 24 px tall, a target (WCAG 2.5.8; targets, alpha.24: 6 px until then) in the 28 px row its Mute switch gives
      // the line; the track is drawn as before, in the middle (targets-24.spec.ts). Below 700 px tall it can
      // shrink to a 24 px target when 200% zoom leaves the LIVE column at its 300 px minimum: both named levels
      // and their mute switches then remain reachable beside Record or the video input. It grows with the row.
      className={cx(
        'live-level h-6 min-w-8 flex-1 cursor-pointer appearance-none bg-transparent [@media(max-height:699px)]:min-w-6',
        level.muted ? '[--live-level-fill:var(--color-muted)]' : '[--live-level-fill:var(--color-accent)]',
      )}
      style={{ '--live-level': shown / 100 } as CSSProperties}
    />
  );
  if (long)
    return (
      <div ref={row} data-testid={`sound-level-${kind}`}>
        {mute}
        {name}
        {lead}
        <StepKey kind={kind} name={`${NAMES[kind]} quieter`} way={-1} by={by} />
        {slider}
        <StepKey kind={kind} name={`${NAMES[kind]} louder`} way={1} by={by} />
        {/* While it is moved its number is said, muted or not: that is the level it comes back to. */}
        <output htmlFor={`${id}-level`}>
          {level.muted && moving === null ? 'Muted' : `${String(shown)}%`}
        </output>
      </div>
    );
  return (
    <div
      className="flex min-w-0 items-center gap-2 [@media(max-height:699px)]:gap-1"
      data-testid={`sound-level-${kind}`}
    >
      {lead}
      {name}
      {slider}
      <output
        htmlFor={`${id}-level`}
        className="w-10 shrink-0 text-right text-xs text-muted tabular-nums [@media(max-height:699px)]:sr-only"
      >
        {`${String(shown)}%`}
      </output>
      {mute}
    </div>
  );
}

/**
 * A level's switch: on, its sound plays (green, "Sound on"); off, it is muted (red, "Muted"), at once, with a short
 * ramp, never stopping what plays; on again, it plays at its level. Its name is the level's and its words.
 */
function MuteSwitch({ kind, muted, nameId }: { kind: SoundKind; muted: boolean; nameId: string }) {
  const wordsId = useId();
  const Icon = muted ? VolumeX : Volume2;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!muted}
      aria-labelledby={`${nameId} ${wordsId}`}
      data-testid={`sound-mute-${kind}`}
      data-space-next=""
      data-muted={muted ? 'true' : 'false'}
      data-key31="switch"
      // A show control (the LIVE column audit's L5): what the hall hears changes at once. Pointed at, its edge takes its
      // words' colour; pressed, that edge is drawn twice as thick, inside it: colour only, at once, nothing moves.
      data-show-control=""
      onClick={() => void setMuted(kind, !muted)}
      className={cx(
        'inline-flex h-7 w-24 shrink-0 items-center justify-center gap-1 rounded-md border px-1.5 text-xs font-bold select-none [@media(max-height:699px)]:w-6',
        muted
          ? 'border-danger bg-danger-bg text-danger-fg hover:border-danger-fg active:shadow-[inset_0_0_0_1px_var(--color-danger-fg)]'
          : 'border-success bg-success-bg text-success-fg hover:border-success-fg active:shadow-[inset_0_0_0_1px_var(--color-success-fg)]',
      )}
    >
      <ConsoleIcon30 icon={Icon} size={14} aria-hidden="true" className="shrink-0" />
      <span id={wordsId} data-sound-mute-words="" className="[@media(max-height:699px)]:sr-only">
        {muted ? 'Muted' : 'Sound on'}
      </span>
    </button>
  );
}

/**
 * What cannot be heard, said in red while it is (X33), so the hall is never silent unseen: a kind muted, or left at 0 %
 * (shared/video-and-sound/sound.ts silentWords). In the status bar until alpha.28.1, a card with the notices since (NoticeArea): its
 * place is there always, to be read out, and takes no room while it says nothing.
 */
export function MutedStatus() {
  const levels = useEngine((s) => s.state?.sound?.levels);
  const words = silentWords(levels);
  return (
    <span
      role="status"
      data-testid="sound-muted-status"
      data-notice-card=""
      className={cx(
        'shrink-0',
        words !== '' &&
          'pointer-events-auto mt-1 flex items-center gap-1.5 rounded-sm border border-danger bg-danger-bg px-1.5 py-0.5 text-xs font-bold text-danger-fg',
      )}
    >
      {words !== '' && <VolumeX size={14} aria-hidden="true" className="shrink-0" />}
      {words}
    </span>
  );
}

/**
 * Where the sound goes (alpha.28.1, the owner's "also remove this line from bottom": the status bar went): the LIVE
 * column's Audio row's own button, by its name (SoundLevels.tsx), its icon alone: a loudspeaker's box, where the sound
 * comes out (the speaker with its waves is Mute's), or yellow with a warning while the chosen output is not connected. Its words and both levels are its name, description and tooltip,
 * as they were in the bar; in Pro Mode it opens Screens to choose the output.
 */
export function SoundStatus({ onOpen }: { onOpen: (() => void) | null }) {
  const status = useSound((s) => s.status);
  const audio = useEngine((s) => Math.round(kindLevel(s.state, 'audio') * 100));
  const video = useEngine((s) => Math.round(kindLevel(s.state, 'video') * 100));
  const chosen = status?.chosen;
  const missing = status?.state === 'missing' && chosen != null;
  const words = missing
    ? `Sound output "${chosen.label}" not connected`
    : `Sound: ${status?.chosen?.label ?? 'System default'}`;
  useEffect(() => {
    connectSound();
  }, []);
  if (!status) return <span aria-hidden="true" className="h-6 w-6 shrink-0" />;
  const IconShape = missing ? AlertTriangle : Speaker;
  const levels = `Audio: ${audio}%, Video: ${video}%`;
  const choose = onOpen ? ' · Choose the sound output in Screens' : '';
  return (
    <Tooltip content={`${words} · ${levels}${choose}`} describes={false}>
      <button
        type="button"
        onClick={onOpen ?? undefined}
        disabled={!onOpen}
        aria-label={words}
        aria-description={`${levels}${onOpen ? ' · Choose the sound output in Screens' : ''}`}
        data-bar-answer={missing ? 'warning' : 'quiet'}
        data-key31={onOpen && !missing ? '' : undefined}
        className={cx(
          'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm',
          missing ? 'bg-warning-bg text-warning-fg' : 'text-muted',
        )}
        data-testid={missing ? 'sound-warning' : 'sound-status'}
      >
        <ConsoleIcon30 icon={IconShape} size={14} className="shrink-0" />
      </button>
    </Tooltip>
  );
}

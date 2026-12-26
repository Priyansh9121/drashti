import type { EngineCommandType } from '../../../shared/engine/commands';
import { type Playing, playingNow, playingOf } from '../../../shared/engine/playing';
import { type Covers, coversOf, coversPutBack, seenIn } from '../../../shared/engine/covers';
import type { AudioLayer, EngineState, Layers, LiveCursor, RepeatRun } from '../../../shared/engine/state';
import { playbackLeftMs } from '../../../shared/video-and-sound/media';
import type { EngineAction } from './actions';
import { operatorSound, playedToEnd, ranOn, withSeek } from '../videos/playing';
import { sameData } from './reducer';

/*
 * What plays, for Oops (alpha.31): music started, its Next and Previous, a Pause and a Play are changes of the
 * operator's own. Passed over, as they were before, Oops took back the change before them: with music started by mistake
 * the slide in the hall went back and the music played on. Such a step puts back that one thing, never the slides or what
 * is live, and what Back and Put it back would undo stays (show-engine.ts keepUndo). A jump, the time bar's moves, A-B
 * repeat, a frame and the loop switch are no steps; nor is a track that ends by itself and the next that begins.
 */

type PlayPress = 'music' | 'pause' | 'play';

/** The commands that make such a step. */
export const PLAY_PRESSES: ReadonlyMap<EngineCommandType, PlayPress> = new Map([
  ['playMusic', 'music'],
  ['musicNext', 'music'],
  ['musicPrevious', 'music'],
  ['pausePlaying', 'pause'],
  ['pauseMusic', 'pause'],
  ['resumePlaying', 'play'],
  ['resumeMusic', 'play'],
]);

/** One such press: the layers it found, the layers it left, and when it was. */
export interface PlayStep {
  press: PlayPress;
  layers: Layers;
  toLayers: Layers;
  at: number;
}

/** What a Pause or a Play was pressed on: as it was, and as the press left it. */
export function pressedOn(state: EngineState, step: PlayStep): { was: Playing; left: Playing } | null {
  for (const was of playingNow({ ...state, layers: step.layers })) {
    const left = playingOf({ ...state, layers: step.toLayers }, was.ref);
    if (left && !sameData(left.clock, was.clock)) return { was, left };
  }
  return null;
}

/** The audio playlist playing, and its track. */
const trackOf = (a: AudioLayer | null) => a?.music && [a.music.playlistId, a.music.index];

/** How long a Next that ended the music is taken back, though its track would be over by now (ms): it is heard at once. */
const HEARD_MS = 60_000;

/**
 * When Oops no longer takes back a Next on the last track: its track would have ended by itself by then, and starts in
 * no hall long silent. Null for any other step, and for a track that waited.
 */
export function overAt({ press, layers: { audio }, toLayers, at }: PlayStep): number | null {
  if (press !== 'music' || toLayers.audio?.music || !audio?.music) return null;
  if (!playedToEnd(audio, Number.MAX_SAFE_INTEGER)) return null;
  return at + Math.max(HEARD_MS, playbackLeftMs(audio, audio.durationMs ?? 0, at));
}

/**
 * Whether what the press changed still plays as it left it. Ended by itself since, gone, or played on by a jump, the
 * step is passed over: Oops never starts again what has ended, and takes back the change before.
 */
function stillStands(state: EngineState, step: PlayStep, now: number): boolean {
  const [is, left] = [state.layers.audio, step.toLayers.audio];
  if (step.press === 'music')
    return is?.music?.playlistId === left?.music?.playlistId && now < (overAt(step) ?? Infinity);
  const on = pressedOn(state, step);
  if (!on) return false;
  const up = playingOf(state, on.was.ref);
  if (up?.mediaId !== on.left.mediaId || up.track !== on.left.track) return false;
  if (up.track ? !sameData(trackOf(is), trackOf(left)) : up.clock.startedAt !== on.left.clock.startedAt)
    return false;
  if (step.press === 'play') return !up.paused;
  // Paused at its end, there is nothing to run on to.
  const length = up.durationMs;
  return up.paused && (length === undefined || playbackLeftMs(up.clock, length, step.at) > 0);
}

/** A step of Oops as far as it is weighed here (show-engine.ts OopsStep). */
interface Step {
  translationHidden?: boolean;
  live: LiveCursor;
  layers: Layers;
  repeat: RepeatRun | null;
  covers: { before: Covers; after: Covers };
  played?: PlayStep;
}

/** What is up, a layer never used the same as an empty one. */
const standing = (layers: Layers) => Object.entries(layers).filter(([, layer]) => layer != null);

/** Whether taking a step back would change something: what it put up may have gone by itself (a timer at its end). */
function changes(state: EngineState, step: Step): boolean {
  if (step.translationHidden !== undefined) return step.translationHidden !== state.translationHidden;
  const [{ before, after }, now] = [step.covers, coversOf(state)];
  return !(
    sameData(step.live, state.live) &&
    sameData(standing(step.layers), standing(state.layers)) &&
    sameData(step.repeat, state.repeat) &&
    sameData(coversPutBack(before, after, now, seenIn(step.layers)), now)
  );
}

/**
 * The steps Oops still has, the one it takes next last: those of what has ended or gone since are passed over, so a
 * press always changes something. Music over by itself, an older step that left no music goes with it: it would start in
 * a hall long silent.
 */
export function oopsLeft<T extends Step>(state: EngineState, steps: readonly T[], now: number): T[] {
  const left: T[] = [];
  let over = false;
  for (const step of steps.toReversed()) {
    const music = step.played?.press === 'music';
    if (over && music && !step.played?.toLayers.audio?.music) continue;
    if (left.length > 0 || (step.played ? stillStands(state, step.played, now) : changes(state, step)))
      left.unshift(step);
    else over ||= music;
  }
  return left;
}

/**
 * The sound before music was started or moved on: where it would be by now, or, over by now, from where it was taken off.
 * A slide's or a deck's own sound over the music is as it is now.
 */
export function soundBefore(state: EngineState, step: PlayStep, now: number): AudioLayer | null {
  const is = state.layers.audio;
  const over = operatorSound(is) ? is?.over : is;
  const was = step.layers.audio && ranOn(step.layers.audio, step.at, now);
  if (!was || !operatorSound(was)) return over ?? was;
  const { over: _then, ...alone } = was;
  // The loop switch is no step: the same list keeps it as it is now.
  if (alone.music && is?.music?.playlistId === alone.music.playlistId)
    alone.music = { ...alone.music, loop: is.music.loop };
  return over ? { ...alone, over } : alone;
}

/** What a Play was pressed on, waiting again where it waited (or at its end, played again from there). */
export function waitingAgain(state: EngineState, step: PlayStep): EngineAction | null {
  const on = pressedOn(state, step);
  const now = on && playingOf(state, on.was.ref);
  if (!now) return null;
  const { seek, startedAt, clip, pausedAtMs } = on.was.clock;
  const a = state.layers.audio;
  if (now.track && a && pausedAtMs !== undefined) {
    const { seek: _since, ...track } = a;
    return { type: 'audio/set', audio: { ...track, startedAt, pausedAtMs } };
  }
  return withSeek(state, now, seek ?? { at: startedAt, toMs: clip?.startMs ?? 0 });
}

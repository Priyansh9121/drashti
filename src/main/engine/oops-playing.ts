import type { EngineCommandType } from '../../shared/engine/commands';
import { type Playing, playingNow, playingOf } from '../../shared/engine/playing';
import type { AudioLayer, EngineState, Layers } from '../../shared/engine/state';
import { playbackLeftMs } from '../../shared/media';
import type { EngineAction } from './actions';
import { operatorSound, ranOn, withSeek } from './playing';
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

/**
 * Whether what the press changed still plays as it left it. Ended by itself since, gone, or played on by a jump, the
 * step is passed over: Oops never starts again what has ended, and takes back the change before.
 */
export function stillStands(state: EngineState, step: PlayStep): boolean {
  const [is, left] = [state.layers.audio, step.toLayers.audio];
  if (step.press === 'music') return is?.music?.playlistId === left?.music?.playlistId;
  const on = pressedOn(state, step);
  const now = on && playingOf(state, on.was.ref);
  if (!now || now.mediaId !== on.left.mediaId || now.track !== on.left.track) return false;
  if (now.track ? !sameData(trackOf(is), trackOf(left)) : now.clock.startedAt !== on.left.clock.startedAt)
    return false;
  if (step.press === 'play') return !now.paused;
  // Paused at its end, there is nothing to run on to.
  const length = now.durationMs;
  return now.paused && (length === undefined || playbackLeftMs(now.clock, length, step.at) > 0);
}

/**
 * The sound before music was started or moved on: where it would be by now, or, over by now, from where it was taken off.
 * A slide's or a deck's own sound over the music is as it is now.
 */
export function soundBefore(state: EngineState, step: PlayStep, now: number): AudioLayer | null {
  const is = state.layers.audio;
  const over = operatorSound(is) ? is?.over : is;
  const was = step.layers.audio && ranOn(step.layers.audio, step.at, now);
  if (!operatorSound(was)) return over ?? was;
  const { over: _then, ...alone } = was as AudioLayer;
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

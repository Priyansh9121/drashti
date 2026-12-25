import { type EngineState, type Layers, nothingUp } from '../engine/state';
import type { StreamStatus } from '../stream/stream';

/*
 * When the three printers wait (alpha.22): the Manual's, a playlist's running order's and a kirtan's words'. Each
 * prints from a hidden window of its own (main/guides/manual-print.ts), so none starts while the show is live: anything up,
 * or the stream on air (or getting there, or ending) or recording (the lead's call of 20 Nov 2026, the Manual's rule);
 * and, since Cue, a video waiting at Cue, its Go's files held, or one going out in a crossfade, whose moment a hidden
 * page's drawing must never cost a frame on the hall's screens (the lead's yes to a22-review-print S1; a save waits
 * for the same three: shared/library/save-waits.ts). Not known yet: the safe side, waiting. The main process asks this one test
 * for all three, of its own state.
 */
export function printWaits(state: EngineState | null | undefined, streamInUse: boolean): boolean {
  if (!state || streamInUse) return true;
  if (state.videoCue || state.videoStart || state.videoCrossfade) return true;
  return !nothingUp(state.layers);
}

/**
 * Whether Print… and Save as PDF… wait (the lead's call of 20 Nov 2026, under the owner's word that nothing in the
 * manual's window may touch the show): while anything is up on the screens, or the stream is on air (or getting there,
 * or ending) or recording, as the work that waits for an idle show does (conversions, Trim, a PDF's reading: nothing
 * up, and the stream not in use). Not known yet (the window has not had the show's state): the safe side, waiting.
 * The main process asks the same of its own state before it prints (index.ts), whatever the window shows.
 */
export function manualPrintWaits(
  layers: Layers | null,
  stream: Pick<StreamStatus, 'live' | 'recording'> | null,
): boolean {
  if (layers === null || !nothingUp(layers)) return true;
  return stream !== null && (stream.live.state !== 'off' || stream.recording.state !== 'off');
}

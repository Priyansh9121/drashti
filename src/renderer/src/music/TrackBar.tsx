import { useMemo } from 'react';
import { useEngine } from '../engine/engine-store';
import { barNow, moveCommand, playingRows } from '../markers/playing-rows';
import { dispatch } from '../operator/actions';
import { useNow } from '../render/timer/useNow';
import { TimeBar } from '../ui/numbers/TimeBar';
import { useSongWave } from './song-wave';

/**
 * The audio playlist's track's bar in Music (Session 54), on the player under what plays: a click or a drag moves it
 * (at its end, on to the next track, as Forward 15 s does); Play and Pause are the player's own keys, under it. The line
 * is the song's own shape as soon as that is there (alpha.31, song-wave.ts).
 */
export function TrackBar() {
  const state = useEngine((s) => s.state);
  // The track as its row under LIVE has it, keyed alike: the next track is a bar drawn anew (Session 54's review).
  const track = useMemo(() => playingRows(state).find((r) => r.playing.track) ?? null, [state]);
  const now = useNow(250);
  const run = state?.layers.audio?.music;
  const next = run?.tracks[run.index + 1]?.mediaId ?? null;
  const wave = useSongWave(track?.playing.mediaId ?? null, next);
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
      wave={wave}
      peek
      onMove={(ms) => void dispatch(moveCommand(track.playing.ref, ms))}
    />
  );
}

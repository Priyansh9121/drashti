import type { EngineState } from '../../../shared/engine/state';
import type { MusicView } from '../../../shared/music';
import { cleanLevel, FULL_LEVELS } from '../../../shared/sound';
import { barNow, playingRows } from '../markers/playing-rows';
import type { SoundDeskMeterStep, SoundDeskModel } from './sound-desk-contract';

/** Pure adapter from the existing engine clock; it creates no playback clock or command. */
export function soundDeskModel(
  state: EngineState | null,
  music: MusicView | null,
  now: number,
): SoundDeskModel {
  const level = state?.sound?.levels?.audio ?? FULL_LEVELS.audio;
  const volume = cleanLevel(level.level);
  const row = playingRows(state).find((item) => item.playing.ref.layer === 'audio');
  if (!row) return { playlistName: null, track: null, volume, muted: level.muted, meterLevel: null };
  const bar = barNow(row.playing, now);
  const audio = state?.layers.audio;
  const list = audio?.music;
  return {
    playlistName: list ? (music?.playlists.find((p) => p.id === list.playlistId)?.name ?? list.name) : null,
    track: {
      key: row.key,
      title: audio?.title ?? row.short,
      paused: row.playing.paused,
      ended: bar.ended,
      atMs: bar.atMs,
      durationMs: bar.durationMs,
      startMs: bar.startMs,
      endMs: bar.endMs,
      markers: row.playing.marks,
      repeating: audio?.ab !== undefined,
    },
    volume,
    muted: level.muted,
    meterLevel: level.muted || row.playing.paused || bar.ended || state?.stopped ? 0 : volume,
  };
}

/** Twenty decorative configured-level steps; the final two use the hot role. */
export function soundDeskMeter(level: number | null): readonly SoundDeskMeterStep[] {
  const lit = level !== null && Number.isFinite(level) ? Math.round(Math.max(0, Math.min(1, level)) * 20) : 0;
  return Array.from({ length: 20 }, (_, step) => ({ hot: step >= 18, lit: step < lit }));
}

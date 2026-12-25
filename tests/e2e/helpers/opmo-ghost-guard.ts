/*
 * The replay guard of ui29-operator-motion-items' closes (M1-07, M1-08, M1-09: drawnClose), apart from the spec so a
 * unit test can read it (tests/rules/e2e-tools/e2e-opmo-ghost-guard.test.ts).
 */

/** What the guard reads of a close's one animation (operator-motion-native.ts NativeCall). */
export interface GuardCall {
  startedAt: number;
  durationMs: number | null;
}

/** What the guard reads of the ghost a close leaves (the spec's Ghost). */
export interface GuardGhost {
  madeAt: number;
}

/** The frame a moment fell in: the last frame recorded at or before it (the moment itself if none was). */
export function frameOf(at: number, frames: readonly number[]): number {
  const before = frames.filter((frame) => frame <= at);
  return before.length > 0 ? Math.max(...before) : at;
}

/**
 * The runner's own frames (the evidence's record, never the ghost's own count) in which the ghost is drawn: from its
 * making until its close ends. The close runs on its timeline from the frame it was called in (frameOf, as
 * runsItsWholeClose measures it), so it ends at that frame plus its set length, and in the frame it ends the ghost is
 * gone before it is drawn: the frames the ghost's own count (framesShown) can see. Until O66 this counted from the
 * ghost's making through its making plus the set length, so it took in that last frame too: on GA29i's Windows Black
 * job (153882085714, M1-07 Bold (white), frames about 62 ms apart) it counted two around a ghost drawn once, and the
 * close was judged and failed where it should have been played again.
 * Where there is no ghost or no close, there is nothing to count: the run is judged as it stands.
 */
export function ghostFramesDrawn(
  ghost: GuardGhost | undefined,
  call: GuardCall | undefined,
  frames: readonly number[],
): number {
  if (!ghost || !call) return Number.POSITIVE_INFINITY;
  const ends = frameOf(call.startedAt, frames) + (call.durationMs ?? 0);
  return frames.filter((frame) => frame >= ghost.madeAt && frame < ends).length;
}

/** Played again (under `need` frames drawn through its ghost), or judged as it stands. */
export function closeVerdict(
  ghost: GuardGhost | undefined,
  call: GuardCall | undefined,
  frames: readonly number[],
  need = 2,
): 'replay' | 'judge' {
  return ghostFramesDrawn(ghost, call, frames) < need ? 'replay' : 'judge';
}

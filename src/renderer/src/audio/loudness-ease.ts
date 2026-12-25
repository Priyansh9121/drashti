/** A mute, and the music stepping aside: at once, with no click. */
const AT_ONCE_S = 0.015;
/** A level the operator moved: there in about 150 ms (three of these), so that no press is a sudden loud jump. */
const GLIDE_S = 0.05;
const GLIDES_FOR_S = 0.3;

const heard = new WeakMap<AudioParam, { gain: number; level: number; measured: number; moved: number }>();

/**
 * How slowly a sound's gain goes to `value` (the time constant of its ease, s). `gain` is its file's even gain: newly
 * measured, it never steps. `level` is the operator's own for its kind, 0 while muted.
 */
export function loudnessEase(
  param: AudioParam,
  gain: number,
  level: number,
  value: number,
  now: number,
): number {
  const last = heard.get(param) ?? { gain, level, measured: now, moved: now };
  const measured = last.gain === gain ? last.measured : now + 1.5;
  const moved = last.level === level ? last.moved : now + GLIDES_FOR_S;
  heard.set(param, { gain, level, measured, moved });
  if (value <= 0) return AT_ONCE_S;
  if (now < measured) return 0.3;
  return now < moved ? GLIDE_S : AT_ONCE_S;
}

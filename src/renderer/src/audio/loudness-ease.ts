/** Keep newly measured file gains from stepping, without delaying the operator's mute. */
const measurements = new WeakMap<AudioParam, { gain: number; until: number }>();
export function loudnessEase(param: AudioParam, gain: number, value: number, now: number): number {
  const previous = measurements.get(param);
  const changed = previous !== undefined && previous.gain !== gain;
  const until = changed ? now + 1.5 : (previous?.until ?? now);
  measurements.set(param, { gain, until });
  return value > 0 && now < until ? 0.3 : 0.015;
}

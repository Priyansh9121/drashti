import { createTimeline, type Timeline } from 'animejs';

export interface MotionValueTimeline<Values> {
  readonly durationMs: number;
  sample(elapsedMs: number): Readonly<Values>;
  commit(): Readonly<Values>;
  cancel(): void;
}

/**
 * A paused anime.js 4.5.0 timeline over numeric values, never DOM targets. The caller supplies time (for an audience
 * frame, elapsed since the engine's shownAt) and draws the returned snapshot. It starts no clock or style writer.
 * Build numeric tweens only, with explicit from/to values; callbacks and playback belong outside a frame sampler.
 */
export function createValueTimeline<Values extends Record<string, number>>(
  initial: Values,
  build: (timeline: Timeline, values: Values) => void,
): MotionValueTimeline<Values> {
  const keys = Object.keys(initial) as (keyof Values)[];
  const values = { ...initial };
  const timeline = createTimeline({ autoplay: false });
  build(timeline, values);
  timeline.pause();
  const durationMs = timeline.duration;
  const sample = (elapsedMs: number): Readonly<Values> => {
    const time = Number.isNaN(elapsedMs) ? 0 : Math.max(0, Math.min(durationMs, elapsedMs));
    timeline.seek(time, true);
    // anime annotates targets with enumerable symbols; snapshots contain only the caller's numeric keys.
    const snapshot = { ...initial };
    for (const key of keys) snapshot[key] = values[key];
    return snapshot;
  };
  sample(0);
  return { durationMs, sample, commit: () => sample(durationMs), cancel: () => void timeline.cancel() };
}

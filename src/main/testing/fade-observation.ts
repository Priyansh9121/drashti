/** Finish observing an actual engine fade before the next scenario changes its pictures or sounds. */
export async function finishFadeObservation(
  fade: { at: number; durationMs: number },
  now: () => number,
  wait: (ms: number) => Promise<void>,
): Promise<number> {
  const end = fade.at + fade.durationMs;
  if (!Number.isFinite(end) || !Number.isFinite(fade.at) || !(fade.durationMs > 0))
    throw new Error('No complete crossfade window to observe');
  const remaining = end - now();
  if (!Number.isFinite(remaining)) throw new Error('No observation clock');
  if (remaining > 0) await wait(Math.ceil(remaining));
  const finishedAt = now();
  if (!Number.isFinite(finishedAt) || finishedAt < end)
    throw new Error('The observation ended before the actual crossfade');
  return finishedAt;
}

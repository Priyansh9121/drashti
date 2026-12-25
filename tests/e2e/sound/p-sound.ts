/*
 * P_EVIDENCE_V1 (P10, macp9, 9 Dec 2026): Main's count of the opening sound's requests (src/main/opening/
 * opening-sound-seen.ts), kept for P10's line only as the values it should be. No Playwright here, so a unit test
 * reads it (tests/rules/e2e-tools/e2e-p-sound.test.ts).
 */

/** At most this many requests carried with their times (Main keeps the first 6). */
const MAX_ASKS = 6;

/** Main's count, its clock as read (ms), and each kept request's [at (ms on Main's clock), took (ms), status]. */
export interface SoundAsksValues {
  n: number;
  now: number;
  asks: (number | null)[][];
}

const whole = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null;

/** Main's read as values only; 'bad' for anything that is not that read. */
export function soundAsksValues(raw: unknown): SoundAsksValues | 'bad' {
  if (typeof raw !== 'object' || raw === null) return 'bad';
  const { n, now, asks } = raw as { n?: unknown; now?: unknown; asks?: unknown };
  const count = whole(n);
  const clock = whole(now);
  if (count === null || count < 0 || clock === null || !Array.isArray(asks)) return 'bad';
  return {
    n: count,
    now: clock,
    asks: asks
      .slice(0, MAX_ASKS)
      .map((a: unknown) => (Array.isArray(a) ? [whole(a[0]), whole(a[1]), whole(a[2])] : [null, null, null])),
  };
}

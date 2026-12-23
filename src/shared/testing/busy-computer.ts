/**
 * 60 hours of the engine's words of the time, one every `everyMs`, `percent` of them 1 to 2.5 s late by chance (seeded,
 * always the same): when each is sent, and when it comes (ms).
 */
export function* wordsOnABusyComputer(
  percent: number,
  everyMs: number,
): Generator<{ sent: number; comes: number }> {
  let seed = 31;
  const chance = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  for (let sent = everyMs; sent < 60 * 3_600_000; sent += everyMs)
    yield { sent, comes: sent + (chance() * 100 < percent ? 1000 + Math.round(1500 * chance()) : 3) };
}

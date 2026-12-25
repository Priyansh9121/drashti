/**
 * A port not to be had at the start (another program holds it, an earlier Drashti is still closing), the phones' or the
 * nodes', is tried again by itself after each of these waits, then no more (alpha.31); the operator is told so meanwhile.
 */
export const START_AGAIN_MS: readonly number[] = [2_000, 5_000, 15_000, 30_000, 60_000];
export const START_AGAIN_WORDS = ' Drashti tries again by itself for a while.';

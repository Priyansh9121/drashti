/*
 * Tests only (S5, tests/e2e/video-cue/video-cue-cost.spec.ts). On CI's Windows the cost test holds the app to two processors by
 * holding its own process (the Playwright worker) to them before it starts the app, which inherits them. The worker
 * then stayed there, below normal as CI's runner starts every program, under the app's Normal decoders: it read every
 * answer 1-10 s late (rc6 48194268409: "LIVE answered a playItem 9.8 s late", but the engine had answered in 20 ms).
 */

/**
 * The processors the test's own process keeps once the app it started is held to `app`: those it had, but the app's.
 * Null when none would be left (a runner with only the app's processors): it stays where it is. Masks are as Windows
 * gives them (Process.ProcessorAffinity.ToInt64(), decimal), and the answer is too.
 */
export function harnessAffinity(previous: string, app: string): string | null {
  const had = mask(previous);
  const held = mask(app);
  if (held === 0n) throw new Error(`The processor mask given for the app holds no processor: ${app}`);
  const kept = had & ~held;
  return kept === 0n ? null : BigInt.asIntN(64, kept).toString();
}

const MIN = -(1n << 63n);
const MAX = (1n << 64n) - 1n;

/** A mask as unsigned 64 bits, from Windows' signed decimal (or an unsigned one). */
function mask(text: string): bigint {
  if (!/^-?\d+$/u.test(text)) throw new Error(`Not a processor mask: ${JSON.stringify(text)}`);
  const value = BigInt(text);
  if (value < MIN || value > MAX) throw new Error(`Not a 64-bit processor mask: ${text}`);
  return BigInt.asUintN(64, value);
}

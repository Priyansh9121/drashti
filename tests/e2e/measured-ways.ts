/**
 * The ways of drawing that came with alpha.30's and alpha.31's look and were measured before they were allowed. A new way
 * can hold a computer that draws without a graphics chip the first time it is used (100 to 600 ms on GitHub's Mac), so
 * each of these was timed with no graphics chip (--disable-gpu, two starts each) against the same build without it: none
 * paused it. Each is its exact angle, stops and shadow, as the page reports them; only the glint's lightness and the
 * cover's paint are the colour's own. Every other way still fails appearance-drawing.spec.ts and look-depth.spec.ts.
 */
const MEASURED = [
  // The glint that crosses a button at the first hover: 19 and 32 ms, against 32 and 19 without it.
  /: linear-gradient\(110deg, rgba\(0, 0, 0, 0\) 38%, oklch\([\d.]+ 0 0 \/ 0\.24\) 50%, rgba\(0, 0, 0, 0\) 62%\)$/u,
  // The glint of a cover that waits: 19 and 19 ms the first time, 19 and 19 the second.
  /::after[^:]*: linear-gradient\(100deg, rgba\(0, 0, 0, 0\) 35%, rgb\(\d+, \d+, \d+\) 50%, rgba\(0, 0, 0, 0\) 65%\)$/u,
  // The primary button's shadow, Next's: 39 and 100 ms, against 72 and 58 without it.
  /: a blur round a 11 px corner \(rgba\(0, 0, 0, 0\.16\) 0px 3px 8px 0px\)$/u,
] as const;

/** What was found ("where: the way", the way whole), less the measured ways: what still has to be drawn another way. */
export const unmeasuredWays = (found: readonly string[]) =>
  found.filter((way) => !MEASURED.some((measured) => measured.test(way)));

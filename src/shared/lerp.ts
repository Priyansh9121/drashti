/** From a to b by t (0 gives a, 1 gives b); a t outside 0 to 1 goes past them. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The box between a and b: each side by itself, as `lerp`. */
export const lerpRect = (
  a: Box,
  b: Box,
  t: number,
): { x: number; y: number; width: number; height: number } => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
});

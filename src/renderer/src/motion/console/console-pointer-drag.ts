/** Geometry from the owner's second motion sample; no command or DOM state lives here. */
export const POINTER_CARD30 = {
  magnetic: 4,
  light: 180,
  opacity: 0.34,
  tilt: 4,
  heldScale: 1.02,
  rotateMs: 120,
} as const;
/**
 * The same three as showpieces (alpha.31, the owner: "this seems that not much has been used"), for while nothing is
 * live (motion/showpieces/showpiece.ts): the sample's own figures above were too small to be seen, and stay for all the rest.
 */
export const POINTER_CARD31 = {
  magnetic: 10,
  /** What is left between a face drawn aside and the next button. */
  apart: 2,
  heldScale: 1.05,
  tilt: 8,
  /** How far an end of a leaning row may rise: a wide one leans less, so that its words can be read. */
  rise: 30,
  /** The light that runs along a card's edge: how far it reaches. */
  edge: 240,
} as const;
const bound = (n: number, limit: number) => (Number.isFinite(n) ? Math.max(-limit, Math.min(limit, n)) : 0);
const AS_EVER = { x: POINTER_CARD30.magnetic, y: POINTER_CARD30.magnetic };
export function magneticOffset30(
  x: number,
  y: number,
  halfWidth: number,
  halfHeight: number,
  reach: { x: number; y: number } = AS_EVER,
) {
  return {
    x: halfWidth > 0 ? bound((x / halfWidth) * reach.x, reach.x) : 0,
    y: halfHeight > 0 ? bound((y / halfHeight) * reach.y, reach.y) : 0,
  };
}
export interface Edges31 {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/**
 * How far a button's face may be drawn each way: 10 px where it stands alone, less beside `others` so that two faces
 * never touch, nor past the `room` it is seen in; 4 px, as ever, where they stand close.
 */
export function magneticReach31(box: Edges31, others: readonly Edges31[], room: Edges31) {
  const { magnetic: most, apart } = POINTER_CARD31;
  let x = Math.min(box.left - room.left, room.right - box.right);
  let y = Math.min(box.top - room.top, room.bottom - box.bottom);
  for (const other of others) {
    const across = Math.max(other.left - box.right, box.left - other.right);
    const down = Math.max(other.top - box.bottom, box.top - other.bottom);
    // Beside it, or over or under it; one off its corner is met only by both at once.
    if (across >= down) x = Math.min(x, across - apart);
    else y = Math.min(y, down - apart);
  }
  const reach = (free: number) => Math.max(POINTER_CARD30.magnetic, Math.min(most, free));
  return { x: reach(x), y: reach(y) };
}
export function pointerCardAllowed30(enabled: boolean, pointer: string, show: boolean): boolean {
  return enabled && pointer === 'mouse' && !show;
}
export function pointerLight30(x: number, y: number) {
  return {
    x: x - POINTER_CARD30.light / 2,
    y: y - POINTER_CARD30.light / 2,
    size: POINTER_CARD30.light,
    opacity: POINTER_CARD30.opacity,
  };
}
export interface DragPoint30 {
  x: number;
  y: number;
  at: number;
}
export function dragTilt30(from: DragPoint30, to: DragPoint30, most: number = POINTER_CARD30.tilt): number {
  return bound(((to.x - from.x + to.y - from.y) / Math.max(8, to.at - from.at)) * most, most);
}
/** The most a lifted row of this width leans. */
export const dragLean31 = (width: number): number =>
  Math.min(
    POINTER_CARD31.tilt,
    (Math.asin(Math.min(1, POINTER_CARD31.rise / Math.max(1, width / 2))) * 180) / Math.PI,
  );
export function flipOffset30(before: number, after: number, current = 0): number {
  return before - after + current;
}

/** Elastic list-edge paint, not a new drop position. */
export const rubberBand30 = (distance: number): number => bound(distance / 3, 24);

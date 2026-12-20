/** Geometry from the owner's second motion sample; no command or DOM state lives here. */
export const POINTER_CARD30 = {
  magnetic: 4,
  light: 180,
  opacity: 0.34,
  tilt: 4,
  heldScale: 1.02,
  rotateMs: 120,
} as const;
const bound = (n: number, limit: number) => (Number.isFinite(n) ? Math.max(-limit, Math.min(limit, n)) : 0);
export function magneticOffset30(x: number, y: number, halfWidth: number, halfHeight: number) {
  return {
    x: halfWidth > 0 ? bound((x / halfWidth) * POINTER_CARD30.magnetic, POINTER_CARD30.magnetic) : 0,
    y: halfHeight > 0 ? bound((y / halfHeight) * POINTER_CARD30.magnetic, POINTER_CARD30.magnetic) : 0,
  };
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
export function dragTilt30(from: DragPoint30, to: DragPoint30): number {
  return bound(
    ((to.x - from.x + to.y - from.y) / Math.max(8, to.at - from.at)) * POINTER_CARD30.tilt,
    POINTER_CARD30.tilt,
  );
}
export function flipOffset30(before: number, after: number, current = 0): number {
  return before - after + current;
}

/** Elastic list-edge paint, not a new drop position. */
export const rubberBand30 = (distance: number): number => bound(distance / 3, 24);

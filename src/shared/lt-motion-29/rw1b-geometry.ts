/**
 * Pure helpers shared by the two rw1b items (sidebar-push, sidebar-glint): authored part -> band rect, the calm
 * and reduced time rules, and the projected 3D plane. No DOM, clock or Math.random.
 */
import type { LtBox29, LtMotionContext29, LtRect29 } from './contract';

/** One authored normalised part (JSON parts[].x/y/width/height). */
export interface Part29 {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Authored normalised part -> band pixels. */
export function partRect(part: Part29, box: LtBox29): LtRect29 {
  return {
    x: part.x * box.width,
    y: part.y * box.height,
    width: part.width * box.width,
    height: part.height * box.height,
  };
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpRect = (a: LtRect29, b: LtRect29, t: number): LtRect29 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
});

/** The reviewed calm rule: an ornament never paints brighter than this (JSON calm.maxOrnamentOpacity). */
export const LT_CALM_ORNAMENT_MAX_29 = 0.1;
/** Calm lengths (JSON calm.inMs / outMs / handoverMs / loopPeriodMs). */
export const LT_CALM_IN_MS_29 = 250;
export const LT_CALM_OUT_MS_29 = 180;
export const LT_CALM_TAKEOVER_MS_29 = 250;
export const LT_CALM_LOOP_MS_29 = 24000;

/** Calm squeezes the bold tracks into the calm length; bold passes through. */
export function phaseMs(ctx: LtMotionContext29, ms: number, boldMs: number, calmMs: number): number {
  return ctx.movement === 'calm' ? (ms * boldMs) / calmMs : ms;
}
/** An ornament opacity under the calm cap. */
export function ornamentOp(ctx: LtMotionContext29, op: number): number {
  return ctx.movement === 'calm' ? Math.min(op, LT_CALM_ORNAMENT_MAX_29) : op;
}

/** Clip a convex polygon to the band rectangle (Sutherland-Hodgman), so a projected plane never leaves the band. */
export function clipToBand(points: readonly (readonly [number, number])[], box: LtBox29) {
  type P = readonly [number, number];
  const edges: readonly { inside: (p: P) => boolean; cut: (a: P, b: P) => P }[] = [
    { inside: (p) => p[0] >= 0, cut: (a, b) => [0, a[1] + ((b[1] - a[1]) * (0 - a[0])) / (b[0] - a[0])] },
    {
      inside: (p) => p[0] <= box.width,
      cut: (a, b) => [box.width, a[1] + ((b[1] - a[1]) * (box.width - a[0])) / (b[0] - a[0])],
    },
    { inside: (p) => p[1] >= 0, cut: (a, b) => [a[0] + ((b[0] - a[0]) * (0 - a[1])) / (b[1] - a[1]), 0] },
    {
      inside: (p) => p[1] <= box.height,
      cut: (a, b) => [a[0] + ((b[0] - a[0]) * (box.height - a[1])) / (b[1] - a[1]), box.height],
    },
  ];
  let out: P[] = [...points];
  for (const e of edges) {
    const input = out;
    out = [];
    input.forEach((cur, i) => {
      const prev = input[(i + input.length - 1) % input.length] ?? cur;
      if (e.inside(cur)) {
        if (!e.inside(prev)) out.push(e.cut(prev, cur));
        out.push(cur);
      } else if (e.inside(prev)) out.push(e.cut(prev, cur));
    });
  }
  return out;
}

export const pointsAttr = (pts: readonly (readonly [number, number])[]): string =>
  pts.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(' ');

/**
 * A flat plane (rect, hinged on its LEFT edge) turned `deg` about the vertical axis through that edge, projected the
 * way CSS `perspective(P) rotateY(deg)` does, vanishing point at the plane's centre. 0 deg returns the rect corners.
 * Positive z is toward the viewer (CSS: a negative angle brings the far edge toward the viewer).
 */
export function hingedPlane(
  rect: LtRect29,
  deg: number,
  perspectivePx: number,
): readonly (readonly [number, number])[] {
  const rad = (deg * Math.PI) / 180;
  const vx = rect.x + rect.width / 2;
  const vy = rect.y + rect.height / 2;
  const corner = (d: number, y: number): readonly [number, number] => {
    const z = -d * Math.sin(rad);
    const f = perspectivePx / (perspectivePx - z);
    return [vx + (rect.x + d * Math.cos(rad) - vx) * f, vy + (y - vy) * f];
  };
  return [
    corner(0, rect.y),
    corner(rect.width, rect.y),
    corner(rect.width, rect.y + rect.height),
    corner(0, rect.y + rect.height),
  ];
}

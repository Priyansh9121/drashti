import type { PaintPose29, PaintTrack29 } from './lower-third-template-types-29';

export type TemplatePaintPose29 = Required<PaintPose29>;
type MutablePose = { -readonly [K in keyof TemplatePaintPose29]: number };
type Bezier = readonly [number, number, number, number];
const FIELDS = [
  'x',
  'y',
  'scaleX',
  'scaleY',
  'rotateZ',
  'opacity',
  'strokeProgress',
  'aperture',
  'lightProgress',
] as const;
const REST: TemplatePaintPose29 = Object.freeze({
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotateZ: 0,
  opacity: 1,
  strokeProgress: 1,
  aperture: 1,
  lightProgress: 0,
});
export { REST as TEMPLATE_PAINT_REST_29 };
const EASINGS = new Map<string, Bezier | null | false>();
const clamp = (v: number) => Math.min(1, Math.max(0, v));

function easing(value: string): Bezier | null | false {
  if (EASINGS.has(value)) return EASINGS.get(value) ?? null;
  if (value === 'linear') {
    EASINGS.set(value, null);
    return null;
  }
  const match = /^cubic-bezier\(\s*([^()]+)\s*\)$/u.exec(value);
  const parts = match?.[1]?.split(',').map((part) => part.trim()) ?? [];
  const values = parts.map(Number);
  const [x1, y1, x2, y2] = values;
  if (
    values.length !== 4 ||
    parts.some((part) => !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu.test(part)) ||
    !values.every(Number.isFinite) ||
    x1 === undefined ||
    y1 === undefined ||
    x2 === undefined ||
    y2 === undefined ||
    x1 < 0 ||
    x1 > 1 ||
    x2 < 0 ||
    x2 > 1
  ) {
    EASINGS.set(value, false);
    return false;
  }
  const curve: Bezier = [x1, y1, x2, y2];
  EASINGS.set(value, curve);
  return curve;
}

/** Same six-step inverse used by the frozen review's FX.bez. Y remains free to overshoot for paint transforms. */
function eased(progress: number, curve: Bezier | null): number {
  if (!curve || progress <= 0 || progress >= 1) return clamp(progress);
  const [x1, y1, x2, y2] = curve;
  const cx = 3 * x1,
    bx = 3 * (x2 - x1) - cx,
    ax = 1 - cx - bx;
  const cy = 3 * y1,
    by = 3 * (y2 - y1) - cy,
    ay = 1 - cy - by;
  let t = progress;
  for (let i = 0; i < 6; i++) {
    const derivative = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(derivative) < 1e-6) break;
    t -= (((ax * t + bx) * t + cx) * t - progress) / derivative;
  }
  t = clamp(t);
  return ((ay * t + by) * t + cy) * t;
}

/** Seek an authored paint track without a clock, DOM, resource factory or item registration. */
export function sampleTemplatePaint29(track: PaintTrack29, progress: number): TemplatePaintPose29 | null {
  if (!Number.isFinite(progress)) return null;
  const curve = easing(track.easing);
  if (curve === false) return null;
  const frames = track.keyframes;
  const first = frames[0],
    last = frames.at(-1);
  if (!first || !last) return null;
  let previous = -1;
  for (const frame of frames) {
    if (
      !Number.isFinite(frame.p) ||
      frame.p < 0 ||
      frame.p > 1 ||
      frame.p < previous ||
      Object.values(frame.pose).some((value) => !Number.isFinite(value))
    )
      return null;
    previous = frame.p;
  }
  const pose = (value: PaintPose29): TemplatePaintPose29 => ({ ...REST, ...value });
  if (progress <= first.p) return pose(first.pose);
  if (progress >= last.p) return pose(last.pose);
  for (let i = 1; i < frames.length; i++) {
    const right = frames[i],
      left = frames[i - 1];
    if (!right || !left) return null;
    if (progress > right.p) continue;
    if (progress === right.p) return pose(right.pose);
    const span = right.p - left.p;
    const t = span > 0 ? eased((progress - left.p) / span, curve) : 1;
    const a = pose(left.pose),
      b = pose(right.pose);
    const result: MutablePose = { ...REST };
    for (const key of FIELDS) result[key] = a[key] + (b[key] - a[key]) * t;
    return result;
  }
  return pose(last.pose);
}

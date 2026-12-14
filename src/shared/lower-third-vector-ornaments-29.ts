import type { ReviewedLottie } from './lower-third-29';
export interface VectorOrnament29 {
  viewBox: string;
  aspect: string;
  box: Record<string, string | number>;
  paths: readonly { d: string; width: number; progress: number; opacity?: number }[];
}
/** The frozen vector document uses cubic-bezier(.23,1,.32,1), evaluated at its own 60fps frame. */
function eased(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p === 0 || p === 1) return p;
  const cubic = (t: number, a: number, b: number) =>
    3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (cubic(mid, 0.23, 0.32) < p) lo = mid;
    else hi = mid;
  }
  return cubic((lo + hi) / 2, 1, 1);
}
/** Seek-only native SVG data. No scheduler, asset, text, media, Lottie runtime or GPU is constructed. */
export function vectorOrnament29(
  kind: ReviewedLottie,
  progress: number,
  reduced = false,
): VectorOrnament29 | null {
  if (reduced || !Number.isFinite(progress)) return null;
  const p = Math.max(0, Math.min(1, progress));
  if (kind === 'sparks') {
    // Abstract pinpoints replace the prohibited crossed-ray stars. No emblem, glyph or image asset.
    const points = [
      [40, 30, 0],
      [120, 70, 8],
      [230, 24, 16],
      [330, 64, 24],
      [372, 22, 32],
    ] as const;
    return {
      viewBox: '0 0 400 100',
      aspect: 'xMidYMid meet',
      box: { inset: '-40px -30px' },
      paths: points.map(([x, y, start]) => {
        const frame = p * 79 - start;
        const opacity =
          frame < 0 || frame >= 34 ? 0 : frame <= 10 ? eased(frame / 10) : 1 - eased((frame - 10) / 24);
        return {
          d: `M${String(x - 2)} ${String(y)} a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0`,
          width: 1.6,
          progress: 1,
          opacity,
        };
      }),
    };
  }
  if (kind === 'wave') {
    let d = 'M0 40';
    for (let k = 1; k <= 8; k++) {
      const before = (k - 1) * 50,
        x = k * 50;
      const y0 = (k - 1) % 2 ? 20 : 40,
        y = k % 2 ? 20 : 40;
      d += ` C${String(before + 18)} ${String(y0)} ${String(x - 18)} ${String(y)} ${String(x)} ${String(y)}`;
    }
    return {
      viewBox: '0 0 400 60',
      aspect: 'none',
      box: { left: 0, right: 0, bottom: -40, height: 54 },
      paths: [{ d, width: 3, progress: eased((p * 59) / 50) }],
    };
  }
  if (kind === 'ink')
    return {
      viewBox: '0 0 400 40',
      aspect: 'none',
      box: { left: 34, right: 40, top: 96, height: 34 },
      paths: [
        { d: 'M10 26 C70 18 100 20 160 16 C220 20 340 16 390 24', width: 4, progress: eased((p * 59) / 40) },
      ],
    };
  return {
    viewBox: '0 0 400 100',
    aspect: 'none',
    box: { inset: -10 },
    paths: [{ d: 'M4 4 L396 4 L396 96 L4 96 Z', width: 2, progress: eased((p * 79) / 70) }],
  };
}

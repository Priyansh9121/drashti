import type { OutputEffectBackend } from './output-effect-session';

export const GOLD_DUST_COUNT30 = 2048;
interface Shape30 {
  data: ArrayLike<number>;
  width: number;
  height: number;
}
/** Capture-time edge samples preserve Chromium's real glyph clusters and the picture's contours. */
function contour30(image: Shape30): number[] {
  const { data, width, height } = image;
  const edges: number[] = [],
    solid: number[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if ((data[at + 3] ?? 0) < 40) continue;
      solid.push(y * width + x);
      const next = at + (x < width - 1 ? 4 : 0),
        below = at + (y < height - 1 ? width * 4 : 0);
      const previous = at - (x > 0 ? 4 : 0),
        above = at - (y > 0 ? width * 4 : 0);
      let change = 0;
      for (let c = 0; c < 4; c++)
        change +=
          Math.abs((data[at + c] ?? 0) - (data[next + c] ?? 0)) +
          Math.abs((data[at + c] ?? 0) - (data[below + c] ?? 0)) +
          Math.abs((data[at + c] ?? 0) - (data[previous + c] ?? 0)) +
          Math.abs((data[at + c] ?? 0) - (data[above + c] ?? 0));
      if (change > 100) edges.push(y * width + x);
    }
  return edges.length ? edges : solid;
}
export function goldDustPoints30(outgoing: Shape30, incoming: Shape30): Float32Array {
  const old = contour30(outgoing),
    next = contour30(incoming);
  const points = new Float32Array(GOLD_DUST_COUNT30 * 6);
  let seed = 734713;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < GOLD_DUST_COUNT30; i++) {
    const a = old[Math.floor(random() * old.length)],
      b = next[Math.floor(random() * next.length)];
    const at = i * 6;
    points[at] = a === undefined ? 0.5 : ((a % outgoing.width) + 0.5) / outgoing.width;
    points[at + 1] = a === undefined ? 0.5 : (Math.floor(a / outgoing.width) + 0.5) / outgoing.height;
    points[at + 2] = b === undefined ? 0.5 : ((b % incoming.width) + 0.5) / incoming.width;
    points[at + 3] = b === undefined ? 0.5 : (Math.floor(b / incoming.width) + 0.5) / incoming.height;
    points[at + 4] = (random() - 0.5) * 0.16;
    points[at + 5] = (random() - 0.5) * 0.1;
  }
  return points;
}
/** Pure seek: caller owns the three floats. No particles, paths, arrays or colours are allocated in a frame. */
export function goldDustPose30(
  points: Float32Array,
  index: number,
  progress: number,
  out: Float32Array,
): Float32Array {
  const p = Math.min(1, Math.max(0, progress)),
    t = p * p * (3 - 2 * p),
    arc = Math.sin(Math.PI * p),
    at = index * 6;
  out[0] = (points[at] ?? 0) * (1 - t) + (points[at + 2] ?? 0) * t + (points[at + 4] ?? 0) * arc;
  out[1] = (points[at + 1] ?? 0) * (1 - t) + (points[at + 3] ?? 0) * t + (points[at + 5] ?? 0) * arc;
  out[2] = p <= 0 || p >= 1 ? 0 : arc * 0.88;
  return out;
}
/** Constructed only through the existing Max admission session. The native slide remains the readable base. */
export function createGoldDustBackend30(canvas: HTMLCanvasElement): OutputEffectBackend {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw new Error('Gold dust surface unavailable');
  const sample = canvas.ownerDocument.createElement('canvas');
  sample.width = 320;
  sample.height = 180;
  const pen = sample.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('Gold dust shape capture unavailable');
  let old: CanvasImageSource | undefined,
    next: CanvasImageSource | undefined,
    points: Float32Array | null = null,
    disposed = false;
  const pose = new Float32Array(3);
  const shape = (image: CanvasImageSource): ImageData => {
    pen.clearRect(0, 0, 320, 180);
    pen.drawImage(image, 0, 0, 320, 180);
    return pen.getImageData(0, 0, 320, 180);
  };
  return {
    draw(kind, frame) {
      if (disposed || kind !== 'gold-dust' || !frame.incoming || !frame.outgoing || context.isContextLost())
        return false;
      if (canvas.width !== frame.size.width || canvas.height !== frame.size.height) {
        canvas.width = frame.size.width;
        canvas.height = frame.size.height;
      }
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (old !== frame.outgoing || next !== frame.incoming) {
        old = frame.outgoing;
        next = frame.incoming;
        points = goldDustPoints30(shape(old), shape(next));
      }
      if (!points) return false;
      context.fillStyle = '#d4af37';
      for (let i = 0; i < GOLD_DUST_COUNT30; i++) {
        goldDustPose30(points, i, frame.progress, pose);
        context.globalAlpha = pose[2] ?? 0;
        const radius = ((0.8 + (i % 3) * 0.35) * canvas.width) / 1920;
        context.fillRect((pose[0] ?? 0) * canvas.width, (pose[1] ?? 0) * canvas.height, radius, radius);
      }
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      points = null;
      old = next = undefined;
      canvas.width = canvas.height = sample.width = sample.height = 0;
    },
  };
}

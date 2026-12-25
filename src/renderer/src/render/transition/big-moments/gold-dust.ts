import type { OutputEffectBackend } from './output-effect-session';

export const GOLD_DUST_COUNT30 = 4096;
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
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** Complementary backgrounds stay visible while real foreground ink breaks and gathers. */
export function goldDustEnvelope30(
  progress: number,
  out = { backgroundIn: 0, backgroundOut: 1, outgoing: 1, incoming: 0, dust: 0 },
) {
  const p = Math.max(0, Math.min(1, progress));
  const backgroundIn = smooth(p);
  out.backgroundIn = backgroundIn;
  out.backgroundOut = 1 - backgroundIn;
  out.outgoing = 1 - smooth(p / 0.4);
  out.incoming = smooth((p - 2 / 3) / (1 / 3));
  out.dust = smooth(p / 0.1) * (1 - smooth((p - 0.9) / 0.1));
  return out;
}
/** Constructed only through the existing Max admission session. Fixed sprites and points, no frame allocations. */
export function createGoldDustBackend30(canvas: HTMLCanvasElement): OutputEffectBackend {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw new Error('Gold dust surface unavailable');
  const doc = canvas.ownerDocument,
    sample = doc.createElement('canvas');
  sample.width = 640;
  sample.height = 360;
  const pen = sample.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('Gold dust shape capture unavailable');
  // Three cached gold cores, 2/3/4px at1080p, with a soft glow outside each core.
  const sprites = [2, 3, 4].map((core) => {
    const sprite = doc.createElement('canvas');
    sprite.width = sprite.height = 24;
    const brush = sprite.getContext('2d');
    if (!brush) throw new Error('Gold dust glow unavailable');
    const glow = brush.createRadialGradient(12, 12, core / 2, 12, 12, core * 2.5);
    glow.addColorStop(0, '#f5d56d80');
    glow.addColorStop(0.2, '#d4af3740');
    glow.addColorStop(1, '#d4af3700');
    brush.fillStyle = glow;
    brush.fillRect(0, 0, 24, 24);
    brush.fillStyle = '#efd075';
    brush.fillRect(12 - core / 2, 12 - core / 2, core, core);
    return sprite;
  });
  let old: CanvasImageSource | undefined,
    next: CanvasImageSource | undefined,
    points: Float32Array | null = null,
    disposed = false;
  const pose = new Float32Array(3),
    envelope = goldDustEnvelope30(0);
  const shape = (image: CanvasImageSource): ImageData => {
    pen.clearRect(0, 0, 640, 360);
    pen.drawImage(image, 0, 0, 640, 360);
    return pen.getImageData(0, 0, 640, 360);
  };
  return {
    draw(kind, frame) {
      if (
        disposed ||
        kind !== 'gold-dust' ||
        !frame.incoming ||
        !frame.outgoing ||
        !frame.incomingBackground ||
        !frame.outgoingBackground ||
        context.isContextLost()
      )
        return false;
      if (frame.reuseSnapshot) return true;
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
      const p = Math.min(1, Math.max(0, frame.progress));
      // Write the complementary sum rather than source-over alpha (which darkens the middle).
      goldDustEnvelope30(p, envelope);
      const t = envelope.backgroundIn;
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1 - t;
      context.drawImage(frame.outgoingBackground, 0, 0, canvas.width, canvas.height);
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = t;
      context.drawImage(frame.incomingBackground, 0, 0, canvas.width, canvas.height);
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = envelope.outgoing;
      context.drawImage(old, 0, 0, canvas.width, canvas.height);
      context.globalAlpha = envelope.incoming;
      context.drawImage(next, 0, 0, canvas.width, canvas.height);
      context.globalAlpha = envelope.dust;
      const size = (24 * canvas.height) / 1080;
      for (let i = 0; i < GOLD_DUST_COUNT30; i++) {
        goldDustPose30(points, i, p, pose);
        const sprite = sprites[i % 3];
        if (sprite)
          context.drawImage(
            sprite,
            (pose[0] ?? 0) * canvas.width - size / 2,
            (pose[1] ?? 0) * canvas.height - size / 2,
            size,
            size,
          );
      }
      context.globalAlpha = 1;
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      points = null;
      old = next = undefined;
      for (const surface of [canvas, sample, ...sprites]) surface.width = surface.height = 0;
    },
  };
}

import type { OutputEffectBackend } from './output-effect-session';
export const LINE_DRAWING_LIMIT30 = 8192;
interface ShapeImage30 {
  data: ArrayLike<number>;
  width: number;
  height: number;
}
/** Capture-time native colour/alpha boundaries, with a fixed upper bound and no generic slide rectangle. */
export function lineDrawingSegments30(image: ShapeImage30): Float32Array {
  const { data, width, height } = image,
    length = width * height;
  const light = new Float32Array(length),
    strength = new Float32Array(length),
    direction = new Uint8Array(length);
  for (let i = 0; i < length; i++)
    light[i] =
      (((data[i * 4] ?? 0) * 0.2126 + (data[i * 4 + 1] ?? 0) * 0.7152 + (data[i * 4 + 2] ?? 0) * 0.0722) *
        (data[i * 4 + 3] ?? 0)) /
        255 +
      (data[i * 4 + 3] ?? 0) * 0.25;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx =
        -(light[i - width - 1] ?? 0) -
        2 * (light[i - 1] ?? 0) -
        (light[i + width - 1] ?? 0) +
        (light[i - width + 1] ?? 0) +
        2 * (light[i + 1] ?? 0) +
        (light[i + width + 1] ?? 0);
      const gy =
        -(light[i - width - 1] ?? 0) -
        2 * (light[i - width] ?? 0) -
        (light[i - width + 1] ?? 0) +
        (light[i + width - 1] ?? 0) +
        2 * (light[i + width] ?? 0) +
        (light[i + width + 1] ?? 0);
      strength[i] = Math.hypot(gx, gy);
      const ax = Math.abs(gx),
        ay = Math.abs(gy);
      direction[i] = ay < ax * 0.4142 ? 0 : ay > ax * 2.4142 ? 2 : gx * gy >= 0 ? 1 : 3;
    }
  const edges = new Uint8Array(length),
    seen = new Uint8Array(length);
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x,
        m = strength[i] ?? 0,
        d = direction[i];
      const offset = d === 0 ? 1 : d === 1 ? width + 1 : d === 2 ? width : width - 1;
      // Only local ridge maxima survive; broad shading and pixel noise never become gold speckle.
      if (m > 60 && m >= (strength[i - offset] ?? 0) && m >= (strength[i + offset] ?? 0)) edges[i] = 1;
    }
  const chains: { points: number[]; score: number }[] = [];
  const trace = (start: number) => {
    let at = start,
      previous = -1,
      score = 0;
    const points: number[] = [];
    for (;;) {
      seen[at] = 1;
      points.push((at % width) + 0.5, Math.floor(at / width) + 0.5);
      score += strength[at] ?? 0;
      let next = -1,
        best = -Infinity;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const x = (at % width) + dx,
            y = Math.floor(at / width) + dy,
            i = y * width + x;
          if (x <= 0 || y <= 0 || x >= width - 1 || y >= height - 1 || !edges[i] || seen[i]) continue;
          const px = previous < 0 ? dx : (at % width) - (previous % width),
            py = previous < 0 ? dy : Math.floor(at / width) - Math.floor(previous / width);
          const value = (strength[i] ?? 0) + (px * dx + py * dy) * 30;
          if (value > best) {
            best = value;
            next = i;
          }
        }
      if (next < 0) break;
      previous = at;
      at = next;
    }
    if (points.length >= 8) chains.push({ points, score: score / Math.sqrt(points.length) });
  };
  // Ends first make each open stroke continuous. Remaining components are closed outlines.
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (!edges[i] || seen[i]) continue;
      let neighbours = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && edges[(y + dy) * width + x + dx]) neighbours++;
      if (neighbours <= 1) trace(i);
    }
  for (let i = 0; i < length; i++) if (edges[i] && !seen[i]) trace(i);
  chains.sort((a, b) => b.score - a.score);
  const segments = new Float32Array(LINE_DRAWING_LIMIT30 * 4);
  let used = 0;
  for (const chain of chains) {
    const points = chain.points;
    for (let i = 2; i < points.length && used < segments.length; i += 2) {
      segments[used++] = (points[i - 2] ?? 0) / width;
      segments[used++] = (points[i - 1] ?? 0) / height;
      segments[used++] = (points[i] ?? 0) / width;
      segments[used++] = (points[i + 1] ?? 0) / height;
    }
    if (used >= segments.length) break;
  }
  return segments.slice(0, used);
}
/** Outline first, then native colours. The word outline finishes before their independent600ms fill deadline. */
export function lineDrawingPhase30(progress: number, out: Float32Array): Float32Array {
  const p = Math.min(1, Math.max(0, progress)),
    draw = Math.min(1, p / 0.2),
    fade = Math.min(1, Math.max(0, (p - 0.75) / 0.25)),
    fill = Math.min(1, Math.max(0, (p - 0.4) / 0.6));
  out[0] = draw * draw * (3 - 2 * draw);
  out[1] = p <= 0 || p >= 1 ? 0 : 0.86 * (1 - fade * fade * (3 - 2 * fade));
  out[2] = fill * fill * (3 - 2 * fill);
  return out;
}
export function createLineDrawingBackend30(canvas: HTMLCanvasElement): OutputEffectBackend {
  const context = canvas.getContext('2d', { alpha: true }),
    sampler = canvas.ownerDocument.createElement('canvas'),
    pen = sampler.getContext('2d', { willReadFrequently: true });
  if (!context || !pen) throw new Error('Line drawing surface unavailable');
  sampler.width = 640;
  sampler.height = 360;
  let previous: CanvasImageSource | undefined,
    segments: Float32Array | null = null,
    disposed = false;
  const phase = new Float32Array(3);
  return {
    draw(kind, frame) {
      if (
        disposed ||
        kind !== 'line-drawing' ||
        !frame.incoming ||
        !frame.outgoing ||
        !frame.incomingBackground ||
        !frame.outgoingBackground ||
        context.isContextLost()
      )
        return false;
      if (frame.reuseSnapshot) return true;
      const { width, height } = frame.size;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (previous !== frame.incoming || !segments) {
        previous = frame.incoming;
        pen.clearRect(0, 0, 640, 360);
        pen.drawImage(frame.incoming, 0, 0, 640, 360);
        segments = lineDrawingSegments30(pen.getImageData(0, 0, 640, 360));
        canvas.dataset['lineSegments'] = String(segments.length / 4);
      }
      lineDrawingPhase30(frame.progress, phase);
      context.clearRect(0, 0, width, height);
      const p = Math.max(0, Math.min(1, frame.progress)),
        t = p * p * (3 - 2 * p);
      context.shadowBlur = 0;
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1 - t;
      context.drawImage(frame.outgoingBackground, 0, 0, width, height);
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = t;
      context.drawImage(frame.incomingBackground, 0, 0, width, height);
      context.globalCompositeOperation = 'source-over';
      const leave = Math.max(0, Math.min(1, p / 0.22));
      context.globalAlpha = 1 - leave * leave * (3 - 2 * leave);
      context.drawImage(frame.outgoing, 0, 0, width, height);
      context.globalAlpha = phase[2] ?? 0;
      context.drawImage(frame.incoming, 0, 0, width, height);
      context.globalAlpha = phase[1] ?? 0;
      context.strokeStyle = '#f5d56d';
      context.lineWidth = (height / 1080) * 3;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.shadowColor = '#efd075aa';
      context.shadowBlur = (height / 1080) * 5;
      context.beginPath();
      const end = Math.floor((segments.length / 4) * (phase[0] ?? 0)) * 4;
      for (let i = 0; i < end; i += 4) {
        context.moveTo((segments[i] ?? 0) * width, (segments[i + 1] ?? 0) * height);
        context.lineTo((segments[i + 2] ?? 0) * width, (segments[i + 3] ?? 0) * height);
      }
      context.stroke();
      context.globalAlpha = 1;
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      previous = undefined;
      segments = null;
      canvas.width = canvas.height = sampler.width = sampler.height = 0;
    },
  };
}

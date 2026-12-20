import type { OutputEffectBackend } from './output-effect-session';
interface ShapeImage30 {
  data: ArrayLike<number>;
  width: number;
  height: number;
}
interface PortalShape30 {
  mode: 'hole' | 'stroke' | 'middle';
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  data: Uint8ClampedArray;
  localX: number;
  localY: number;
  x: number;
  y: number;
  radius: number;
}
/** Find a hole in Chromium's real shaped glyphs; without one use their widest connected ink stroke. */
export function portalShape30(image: ShapeImage30): PortalShape30 {
  const { width, height, data } = image,
    length = width * height;
  const ink = new Uint8Array(length),
    seen = new Uint8Array(length),
    queue = new Int32Array(length);
  for (let i = 0; i < length; i++) ink[i] = (data[i * 4 + 3] ?? 0) > 80 ? 1 : 0;
  let region: Int32Array | null = null;
  const flood = (seed: number, value: number) => {
    let head = 0,
      tail = 1,
      boundary = false;
    queue[0] = seed;
    seen[seed] = 1;
    while (head < tail) {
      const at = queue[head++] ?? 0,
        x = at % width,
        y = Math.floor(at / width);
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) boundary = true;
      for (let side = 0; side < 4; side++) {
        const next =
          side === 0
            ? x > 0
              ? at - 1
              : -1
            : side === 1
              ? x < width - 1
                ? at + 1
                : -1
              : side === 2
                ? y > 0
                  ? at - width
                  : -1
                : y < height - 1
                  ? at + width
                  : -1;
        if (next >= 0 && !seen[next] && ink[next] === value) {
          seen[next] = 1;
          queue[tail++] = next;
        }
      }
    }
    return { tail, boundary };
  };
  for (let i = 0; i < length; i++)
    if (!ink[i] && !seen[i]) {
      const found = flood(i, 0);
      if (!found.boundary && found.tail >= 3 && found.tail > (region?.length ?? 0))
        region = queue.slice(0, found.tail);
    }
  let mode: PortalShape30['mode'] = 'hole';
  if (!region) {
    let longest = 0,
      seed = -1;
    for (let y = 0; y < height; y++) {
      let run = 0;
      for (let x = 0; x < width; x++) {
        run = ink[y * width + x] ? run + 1 : 0;
        if (run > longest) {
          longest = run;
          seed = y * width + x - Math.floor(run / 2);
        }
      }
    }
    if (seed >= 0) {
      seen.fill(0);
      region = queue.slice(0, flood(seed, 1).tail);
      mode = 'stroke';
    }
  }
  if (!region) {
    const size = 64,
      pixels = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (Math.hypot(x - 31.5, y - 31.5) < 30) pixels.fill(255, (y * size + x) * 4, (y * size + x) * 4 + 4);
    return {
      mode: 'middle',
      width: size,
      height: size,
      sourceWidth: width,
      sourceHeight: height,
      data: pixels,
      localX: 32,
      localY: 32,
      x: 0.5,
      y: 0.5,
      radius: 29,
    };
  }
  let minX = width,
    minY = height,
    maxX = 0,
    maxY = 0;
  for (const at of region) {
    const x = at % width,
      y = Math.floor(at / width);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const w = maxX - minX + 1,
    h = maxY - minY + 1,
    pixels = new Uint8ClampedArray(w * h * 4),
    distance = new Uint16Array(w * h);
  for (const at of region) {
    const k = (Math.floor(at / width) - minY) * w + ((at % width) - minX);
    pixels.fill(255, k * 4, k * 4 + 4);
    distance[k] = Math.min(65534, w + h);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (distance[k])
        distance[k] = 1 + Math.min(y > 0 ? (distance[k - w] ?? 0) : 0, x > 0 ? (distance[k - 1] ?? 0) : 0);
    }
  let centre = 0,
    radius = 0,
    centreDistance = Infinity;
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const k = y * w + x;
      if (distance[k])
        distance[k] = Math.min(
          distance[k] ?? 0,
          1 + Math.min(y < h - 1 ? (distance[k + w] ?? 0) : 0, x < w - 1 ? (distance[k + 1] ?? 0) : 0),
        );
      const toCentre = (x - (w - 1) / 2) ** 2 + (y - (h - 1) / 2) ** 2;
      if ((distance[k] ?? 0) > radius || ((distance[k] ?? 0) === radius && toCentre < centreDistance)) {
        radius = distance[k] ?? 0;
        centre = k;
        centreDistance = toCentre;
      }
    }
  const localX = (centre % w) + 0.5,
    localY = Math.floor(centre / w) + 0.5;
  return {
    mode,
    width: w,
    height: h,
    sourceWidth: width,
    sourceHeight: height,
    data: pixels,
    localX,
    localY,
    x: (minX + localX) / width,
    y: (minY + localY) / height,
    radius: Math.max(1, radius),
  };
}
/** Centre, mask x/y scales, old-scene scale and x/y shift. Pure clock seek, caller-owned floats. */
export function portalPose30(
  shape: PortalShape30,
  progress: number,
  width: number,
  height: number,
  out: Float32Array,
): Float32Array {
  const p = Math.min(1, Math.max(0, progress)),
    t = p * p * (3 - 2 * p),
    q = Math.min(1, p / 0.85),
    e = q * q * (3 - 2 * q);
  const pixelX = width / shape.sourceWidth,
    pixelY = height / shape.sourceHeight;
  const target = (Math.hypot(width, height) * 1.5) / (shape.radius * Math.min(pixelX, pixelY));
  const zoom = Math.expm1(Math.log1p(target) * e),
    scale = 1 + 0.45 * t;
  out[0] = (shape.x * (1 - t) + 0.5 * t) * width;
  out[1] = (shape.y * (1 - t) + 0.5 * t) * height;
  out[2] = pixelX * zoom * scale;
  out[3] = pixelY * zoom * scale;
  out[4] = scale;
  out[5] = out[0] - shape.x * width * scale;
  out[6] = p >= 1 ? 0 : out[1] - shape.y * height * scale;
  return out;
}

/** Capture-time contour loops. Quadratic joins keep enlarged native glyph edges smooth. */
export function portalContours30(shape: PortalShape30): Float32Array[] {
  const stride = shape.width + 1,
    edges = new Map<number, number[]>();
  const add = (from: number, to: number) => {
    const list = edges.get(from);
    if (list) list.push(to);
    else edges.set(from, [to]);
  };
  const filled = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < shape.width &&
    y < shape.height &&
    (shape.data[(y * shape.width + x) * 4 + 3] ?? 0) > 0;
  for (let y = 0; y < shape.height; y++)
    for (let x = 0; x < shape.width; x++)
      if (filled(x, y)) {
        const corner = y * stride + x;
        if (!filled(x, y - 1)) add(corner, corner + 1);
        if (!filled(x + 1, y)) add(corner + 1, corner + stride + 1);
        if (!filled(x, y + 1)) add(corner + stride + 1, corner + stride);
        if (!filled(x - 1, y)) add(corner + stride, corner);
      }
  const loops: Float32Array[] = [];
  while (edges.size) {
    const first = edges.keys().next().value;
    if (first === undefined) break;
    let at = first;
    const points: number[] = [];
    for (;;) {
      points.push(at % stride, Math.floor(at / stride));
      const choices = edges.get(at),
        next = choices?.pop();
      if (!choices?.length) edges.delete(at);
      if (next === undefined || next === first) break;
      at = next;
    }
    if (points.length >= 6) loops.push(new Float32Array(points));
  }
  return loops;
}

export function createLetterPortalBackend30(canvas: HTMLCanvasElement): OutputEffectBackend {
  const context = canvas.getContext('2d', { alpha: true }),
    doc = canvas.ownerDocument;
  const oldLayer = doc.createElement('canvas'),
    oldPen = oldLayer.getContext('2d');
  const sampler = doc.createElement('canvas'),
    pen = sampler.getContext('2d', { willReadFrequently: true });
  if (!context || !oldPen || !pen) throw new Error('Letter portal surface unavailable');
  sampler.width = 960;
  sampler.height = 540;
  let previous: CanvasImageSource | undefined,
    shape: PortalShape30 | null = null,
    edge: Path2D | null = null,
    disposed = false;
  const pose = new Float32Array(7);
  return {
    draw(kind, frame) {
      if (
        disposed ||
        kind !== 'letter-portal' ||
        !frame.incoming ||
        !frame.outgoing ||
        context.isContextLost()
      )
        return false;
      const { width, height } = frame.size;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (oldLayer.width !== width || oldLayer.height !== height) {
        oldLayer.width = width;
        oldLayer.height = height;
      }
      if (!shape || previous !== frame.shape) {
        previous = frame.shape;
        pen.clearRect(0, 0, 960, 540);
        if (frame.shape) pen.drawImage(frame.shape, 0, 0, 960, 540);
        shape = portalShape30(pen.getImageData(0, 0, 960, 540));
        edge = new Path2D();
        for (const loop of portalContours30(shape)) {
          const count = loop.length / 2;
          const lastX = loop[loop.length - 2] ?? 0,
            lastY = loop[loop.length - 1] ?? 0;
          edge.moveTo((lastX + (loop[0] ?? 0)) / 2, (lastY + (loop[1] ?? 0)) / 2);
          for (let i = 0; i < count; i++) {
            const x = loop[i * 2] ?? 0,
              y = loop[i * 2 + 1] ?? 0,
              next = (i + 1) % count;
            edge.quadraticCurveTo(x, y, (x + (loop[next * 2] ?? 0)) / 2, (y + (loop[next * 2 + 1] ?? 0)) / 2);
          }
          edge.closePath();
        }
        canvas.dataset['portalShape'] = shape.mode;
        canvas.dataset['portalAt'] = `${shape.x},${shape.y}`;
      }
      const p = Math.min(1, Math.max(0, frame.progress));
      context.clearRect(0, 0, width, height);
      context.globalAlpha = 1;
      context.drawImage(frame.incoming, 0, 0, width, height);
      if (p >= 0.9) return true;
      portalPose30(shape, p, width, height, pose);
      const x = pose[0] ?? 0,
        y = pose[1] ?? 0,
        sx = pose[2] ?? 0,
        sy = pose[3] ?? 0,
        scale = pose[4] ?? 1;
      oldPen.setTransform(1, 0, 0, 1, 0, 0);
      oldPen.globalCompositeOperation = 'source-over';
      oldPen.clearRect(0, 0, width, height);
      oldPen.setTransform(scale, 0, 0, scale, pose[5] ?? 0, pose[6] ?? 0);
      oldPen.drawImage(frame.outgoing, 0, 0, width, height);
      if (sx > 0 && sy > 0) {
        oldPen.globalCompositeOperation = 'destination-out';
        oldPen.setTransform(sx, 0, 0, sy, x - shape.localX * sx, y - shape.localY * sy);
        if (edge) oldPen.fill(edge, 'evenodd');
      }
      oldPen.setTransform(1, 0, 0, 1, 0, 0);
      oldPen.globalCompositeOperation = 'source-over';
      context.drawImage(oldLayer, 0, 0);
      if (edge && sx > 0 && sy > 0) {
        context.save();
        context.setTransform(sx, 0, 0, sy, x - shape.localX * sx, y - shape.localY * sy);
        context.globalAlpha = Math.sin(Math.PI * p) * 0.4;
        context.strokeStyle = '#d4af37';
        context.lineWidth = 1.5 / Math.min(sx, sy);
        context.stroke(edge);
        context.restore();
      }
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      shape = null;
      previous = undefined;
      edge = null;
      for (const surface of [canvas, oldLayer, sampler]) surface.width = surface.height = 0;
    },
  };
}

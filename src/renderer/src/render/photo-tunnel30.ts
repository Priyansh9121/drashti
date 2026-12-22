import type { OutputEffectBackend } from './output-effect-session';

/** Two six-float planes: centre x/y, width/height scale, perspective, opacity. Caller owns storage. */
export function photoTunnelPose30(progress: number, out: Float32Array): Float32Array {
  const p = Math.min(1, Math.max(0, progress)),
    t = p * p * (3 - 2 * p);
  out[0] = 0.5 - t * 2.1;
  out[1] = 0.5;
  out[2] = 1 + t * 1.7;
  out[3] = 1 + t * 1.7;
  out[4] = Math.sin(Math.PI * p) * 0.72;
  out[5] = p >= 1 ? 0 : 1;
  out[6] = 0.5 + (1 - t) * 0.08;
  out[7] = 0.5;
  out[8] = 0.12 + 0.88 * t;
  out[9] = 0.12 + 0.88 * t;
  out[10] = p >= 1 ? 0 : -(1 - t) * 0.38;
  out[11] = p <= 0 ? 0 : Math.min(1, p / 0.16);
  return out;
}

/** Two viewport textures only, borrowed from the binding; no copies or geometry allocation in a frame. */
export function createPhotoTunnelBackend30(canvas: HTMLCanvasElement): OutputEffectBackend {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw new Error('Photo tunnel surface unavailable');
  const pose = new Float32Array(12);
  let disposed = false;
  const plane = (image: CanvasImageSource, width: number, height: number, offset: number) => {
    const cx = (pose[offset] ?? 0.5) * width,
      cy = (pose[offset + 1] ?? 0.5) * height;
    const sx = pose[offset + 2] ?? 1,
      sy = pose[offset + 3] ?? 1,
      tilt = pose[offset + 4] ?? 0;
    context.globalAlpha = pose[offset + 5] ?? 0;
    // Clip the projected four straight edges first, so a rotated picture never acquires stair-step sides.
    const dl = 1 - tilt / 2,
      dr = 1 + tilt / 2;
    const leftEdge = cx - (width * sx) / (2 * dl),
      rightEdge = cx + (width * sx) / (2 * dr);
    context.save();
    context.beginPath();
    context.moveTo(leftEdge, cy - (height * sy) / (2 * dl));
    context.lineTo(rightEdge, cy - (height * sy) / (2 * dr));
    context.lineTo(rightEdge, cy + (height * sy) / (2 * dr));
    context.lineTo(leftEdge, cy + (height * sy) / (2 * dl));
    context.closePath();
    context.clip();
    // Fixed narrow strips project this plane alone; the room never rotates. No per-frame geometry objects.
    for (let i = 0; i < 128; i++) {
      const a = i / 128 - 0.5,
        b = (i + 1) / 128 - 0.5;
      const da = 1 + tilt * a,
        db = 1 + tilt * b;
      const left = cx + (a * width * sx) / da,
        right = cx + (b * width * sx) / db;
      const h = (height * sy) / Math.min(da, db);
      // Extend source and destination equally: filling strip seams must not stretch glyphs at rest.
      const sourcePerPixel = width / 128 / (right - left);
      context.drawImage(
        image,
        (i * width) / 128 - 0.35 * sourcePerPixel,
        0,
        width / 128 + 0.7 * sourcePerPixel,
        height,
        left - 0.35,
        cy - h / 2,
        right - left + 0.7,
        h,
      );
    }
    context.restore();
  };
  return {
    draw(kind, frame) {
      if (
        disposed ||
        kind !== 'photo-tunnel' ||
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
      context.clearRect(0, 0, width, height);
      const p = Math.min(1, Math.max(0, frame.progress));
      const t = p * p * (3 - 2 * p);
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1 - t;
      context.drawImage(frame.outgoingBackground, 0, 0, width, height);
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = t;
      context.drawImage(frame.incomingBackground, 0, 0, width, height);
      context.globalCompositeOperation = 'source-over';
      photoTunnelPose30(p, pose);
      context.globalAlpha = Math.sin(Math.PI * p) * 0.22;
      context.strokeStyle = '#d4af37';
      context.lineWidth = Math.max(0.8, width / 1920);
      context.beginPath();
      for (let i = 0; i < 4; i++) {
        context.moveTo(width * 0.52, height * 0.5);
        context.lineTo((i % 2) * width, (i < 2 ? 0 : 1) * height);
      }
      context.stroke();
      // Far picture first, then this one flying past its own left side.
      context.globalCompositeOperation = 'lighten';
      plane(frame.incoming, width, height, 6);
      plane(frame.outgoing, width, height, 0);
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1;
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      context.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = canvas.height = 0;
    },
  };
}

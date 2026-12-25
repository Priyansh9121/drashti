import type { ShowFrame } from '../frame';
import { clear, digitWidth, fontOf, type Metal, picture, put, tone } from '../kit';

/*
 * The numerals of Circle of light and Grand watch (alpha.31): calm satin metal with slim round edges, made once for each size.
 */

/** A character `h` tall in satin metal, lit from the upper left and warm at its foot, in the middle of a larger picture; `edge`: where the light catches it. */
export function satin(
  on: CanvasRenderingContext2D,
  f: ShowFrame,
  metal: Metal,
  ch: string,
  h: number,
  edge = tone(metal[0], 0.7),
): HTMLCanvasElement {
  const size = Math.round(h);
  const name = `satin ${ch} ${String(size)} ${metal.join()} ${edge} ${f.font} ${String(digitWidth(on, f))}`;
  return picture(name, size * 0.96, size * 1.3, (ctx, w, high) => {
    const at = { x: 0, y: (high - size) / 2, w, h: size };
    const line = at.y + size / 2 + size * 1.12 * 0.357;
    const write = (by: number): void => {
      put(ctx, ch, { ...at, x: by, y: at.y + by });
    };
    ctx.font = fontOf(f, size);
    ctx.lineJoin = 'round';
    const deep = Math.max(1, Math.round(size * 0.014));
    for (let i = deep; i > 0; i--) {
      ctx.fillStyle = tone(metal[4], -0.78 + 0.25 * (1 - i / deep));
      write(i);
    }
    const body = ctx.createLinearGradient(w * 0.2, at.y + size * 0.08, w * 0.62, at.y + size * 0.95);
    [metal[0], metal[2], metal[1], metal[3]].forEach((ink, i) => {
      body.addColorStop([0, 0.34, 0.7, 1][i] ?? 1, ink);
    });
    ctx.fillStyle = body;
    write(0);
    // Its edges, inside the character alone: round towards the light, and turned away from it on the other side.
    const top = document.createElement('canvas');
    top.width = w;
    top.height = high;
    const face = top.getContext('2d');
    if (!face) return;
    face.font = ctx.font;
    face.lineJoin = 'round';
    face.fillStyle = '#000000';
    put(face, ch, at);
    face.globalCompositeOperation = 'source-in';
    face.fillStyle = body;
    face.fillRect(0, 0, w, high);
    face.globalCompositeOperation = 'source-atop';
    const steps = Math.min(6, Math.max(1, Math.round(size * 0.012)));
    for (const [ink, side] of [
      [clear(metal[4], 0.72 / steps), -1],
      [clear(edge, 1.2 / steps), 1],
    ] as const)
      for (let k = 1; k <= steps; k++) {
        const e = (size * 0.0125 * k) / steps;
        face.strokeStyle = ink;
        face.lineWidth = e * 2;
        face.strokeText(ch, w / 2 + side * e, line + side * e);
      }
    ctx.drawImage(top, 0, 0);
  });
}

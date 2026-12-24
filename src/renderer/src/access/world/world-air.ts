import { between, clamp01, dot, type Vec3 } from './world-day';
import { AIR } from './world-shaders';

/** What the air takes out of light on its way: the same numbers the drawing uses (world-shaders.ts AIR). */

/** Red, green and blue left after a way through the air from `from`, `far` long, in `steps`; nothing behind the Earth. */
function left(from: Vec3, way: Vec3, far: number, steps: number): [number, number, number] {
  let air = 0,
    haze = 0,
    ozone = 0;
  const d = far / steps;
  for (let i = 0; i < steps; i++) {
    const s = (i + 0.5) * d;
    const tall = Math.hypot(from[0] + way[0] * s, from[1] + way[1] * s, from[2] + way[2] * s) - 1;
    if (tall < -0.0005) return [0, 0, 0];
    air += Math.exp(-tall / AIR.thin) * d;
    haze += Math.exp(-tall / AIR.haze) * d;
    ozone += Math.exp(-(((tall - AIR.ozoneAt) / AIR.ozoneWide) ** 2)) * d;
  }
  const thin = air / AIR.thin,
    soft = (haze / AIR.haze) * AIR.hazeTakes * 1.1,
    high = ozone / (AIR.ozoneWide * Math.sqrt(Math.PI));
  const of = (i: 0 | 1 | 2) => Math.exp(-(AIR.takes[i] * thin + soft + AIR.ozone[i] * high));
  return [of(0), of(1), of(2)];
}

/** Where a line leaves the air (from inside it, or from above it looking down). */
const outOf = (from: Vec3, way: Vec3): number => {
  const b = dot(from, way),
    c = dot(from, from) - (1 + AIR.top) ** 2,
    d = b * b - c;
  return d < 0 ? 0 : Math.max(0, -b + Math.sqrt(d));
};

/** How much more a low sun loses of its red, green and blue: blue most, so its haze is saffron and never pink. */
const GOLDEN = [0, 1.05, 2.4] as const;

export const THROUGH = { wide: 128, tall: 32 } as const;
/**
 * The table the drawing reads: across, how high the sun stands over the edge there; up, the height in the air. A few
 * rows and then a `rest`: in one piece it would hold a slow computer's page up for a tenth of a second.
 */
export async function lightThrough(rest: () => Promise<unknown>): Promise<Float32Array> {
  const table = new Float32Array(THROUGH.wide * THROUGH.tall * 4);
  for (let y = 0; y < THROUGH.tall; y++) {
    if (y % 3 === 0) await rest();
    const r = 1 + (y / (THROUGH.tall - 1)) * AIR.top;
    const edge = -Math.sqrt(Math.max(0, 1 - 1 / (r * r)));
    for (let x = 0; x < THROUGH.wide; x++) {
      const up = Math.min(1, edge + ((x + 0.5) / THROUGH.wide) ** 2 * (1 - edge) + 1e-4);
      const from: Vec3 = [0, r, 0];
      const way: Vec3 = [Math.sqrt(Math.max(0, 1 - up * up)), up, 0];
      const rgb = left(from, way, outOf(from, way), 48);
      // More golden at a low sun, not darker: the true air, thinner, is a longer way there than this one.
      const more = between(0.27, 0, up - edge);
      const most = Math.max(...rgb);
      rgb.forEach((got, i) => {
        const part = (got / (most || 1)) ** (1 + more * (GOLDEN[i] ?? 0));
        table[(y * THROUGH.wide + x) * 4 + i] = Math.sqrt(most * part);
      });
      table[(y * THROUGH.wide + x) * 4 + 3] = 1;
    }
  }
  return table;
}

/** How much of the sun reaches our eye past the Earth's edge, and in what colour: over its whole disc, seven lines. */
export function sunSeen(height: number, sun: Vec3): [number, number, number] {
  const from: Vec3 = [0, 1 + height, 0];
  const rgb: [number, number, number] = [0, 0, 0];
  const DISC = 0.0118;
  for (let i = 0; i < 7; i++) {
    const lift = ((i - 3) / 3) * DISC;
    // The disc from its lower edge to its upper one: turned up or down by that much.
    const l = Math.hypot(sun[0], sun[2]) || 1;
    const c = Math.cos(lift),
      s = Math.sin(lift);
    const way: Vec3 = [
      sun[0] * c - (sun[0] / l) * sun[1] * s,
      sun[1] * c + l * s,
      sun[2] * c - (sun[2] / l) * sun[1] * s,
    ];
    const near = -dot(from, way);
    const far = outOf(from, way);
    const tall = near > 0 ? Math.sqrt(Math.max(0, dot(from, from) - near * near)) - 1 : height;
    if (near > 0 && tall <= 0) continue;
    const start = near > 0 ? Math.max(0, near - (far - near)) : 0;
    const got: readonly number[] =
      near > 0 && tall < AIR.top
        ? left([way[0] * start, from[1] + way[1] * start, way[2] * start], way, far - start, 40)
        : [1, 1, 1];
    const part = i === 0 || i === 6 ? 0.08 : 0.168;
    for (let k = 0; k < 3; k++) rgb[k as 0 | 1 | 2] += (got[k] ?? 0) * part;
  }
  return [clamp01(rgb[0]), clamp01(rgb[1]), clamp01(rgb[2])];
}

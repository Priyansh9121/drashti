import { ART, MARKS, PLACES } from './elephant-art';
import type { Point } from './elephant-body';
import { between, chance, mix, picture, smooth, unit } from '../kit';

/*
 * Elephant's bath, the water (alpha.31): in the tub's window, out of his trunk, over the whole picture at zero, and on the
 * glass of the screen after it; and the soap bubbles. In the elephant's units but for what runs over the whole picture.
 */

const TAU = 2 * Math.PI;

/** A soap bubble with the lamp's window in it, and gold and blue in its skin. */
export const bubble = (): HTMLCanvasElement =>
  picture('elephant bubble', 256, 256, (c) => {
    c.translate(128, 128);
    const skin = c.createRadialGradient(-10, -12, 40, 0, 0, 124);
    skin.addColorStop(0, 'rgba(160, 200, 255, 0.02)');
    skin.addColorStop(0.72, 'rgba(150, 195, 255, 0.12)');
    skin.addColorStop(0.93, 'rgba(190, 220, 255, 0.5)');
    skin.addColorStop(0.985, 'rgba(255, 255, 255, 0.85)');
    skin.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = skin;
    c.beginPath();
    c.arc(0, 0, 124, 0, TAU);
    c.fill();
    // Its colours, along the skin only.
    c.lineCap = 'round';
    for (const [ink, from, to, r, wide] of [
      ['rgba(255, 205, 110, 0.75)', 0.2, 1.5, 108, 11],
      ['rgba(255, 240, 200, 0.6)', 0.5, 1.2, 97, 6],
      ['rgba(90, 150, 255, 0.7)', 2.9, 3.9, 110, 10],
      ['rgba(255, 190, 90, 0.4)', 5.0, 5.8, 110, 9],
    ] as const) {
      c.strokeStyle = ink;
      c.lineWidth = wide;
      c.beginPath();
      c.arc(0, 0, r, from, to);
      c.stroke();
    }
    // The window it floats before, bent by its roundness, and the same again, small, on the far side.
    c.fillStyle = 'rgba(255, 255, 255, 0.93)';
    for (const [size, turn] of [
      [1, 0],
      [0.42, Math.PI],
    ] as const) {
      c.save();
      c.rotate(turn);
      c.scale(size, size);
      if (size < 1) c.translate(-118, -112);
      c.beginPath();
      c.moveTo(-86, -30);
      c.quadraticCurveTo(-76, -68, -36, -86);
      c.lineTo(-24, -58);
      c.quadraticCurveTo(-52, -46, -58, -20);
      c.closePath();
      c.fill();
      c.restore();
    }
  });
/** A bubble whose skin trembles; `burst` 0 whole to 1 gone, in a ring of droplets. */
export function float(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  t: number,
  a = 1,
  burst = 0,
): void {
  const was = ctx.globalAlpha;
  if (burst <= 0) {
    const shake = 0.035 * Math.sin(t / 170);
    ctx.globalAlpha = was * a;
    ctx.drawImage(
      bubble(),
      x - r * (1 + shake),
      y - r * (1 - shake),
      2 * r * (1 + shake),
      2 * r * (1 - shake),
    );
  } else if (burst < 1) {
    ctx.globalAlpha = was * a * (1 - burst);
    ctx.fillStyle = '#e6f1ff';
    const far = r * (1 + 0.5 * burst);
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const q = (i / 12) * TAU + 0.3;
      const [px, py] = [x + far * Math.cos(q), y + far * Math.sin(q) + 0.5 * r * burst * burst];
      ctx.moveTo(px, py);
      ctx.arc(px, py, r * 0.06 * (1.2 - burst), 0, TAU);
    }
    ctx.fill();
  }
  ctx.globalAlpha = was;
}

/** A drop with the light through it. */
const drop = (): HTMLCanvasElement =>
  picture('elephant drop', 64, 64, (c) => {
    const g = c.createRadialGradient(32, 40, 4, 32, 32, 31);
    g.addColorStop(0, 'rgba(214, 234, 255, 0.95)');
    g.addColorStop(0.5, 'rgba(92, 150, 245, 0.8)');
    g.addColorStop(0.88, 'rgba(22, 60, 170, 0.75)');
    g.addColorStop(1, 'rgba(14, 40, 130, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = 'rgba(255, 255, 255, 0.95)';
    c.beginPath();
    c.ellipse(22, 20, 8, 6, -0.6, 0, TAU);
    c.fill();
  });
export function drip(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, long = 1): void {
  ctx.drawImage(drop(), x - r, y - r * long, 2 * r, 2 * r * long);
}

let glass: Path2D | null = null;
/** The hole of the tub's window. */
const pane = (): Path2D => {
  if (glass) return glass;
  glass = new Path2D();
  MARKS.window.forEach(([x, y], i) => {
    if (i === 0) glass?.moveTo(x, y);
    else glass?.lineTo(x, y);
  });
  glass.closePath();
  return glass;
};
const TOP = Math.min(...MARKS.window.map(([, y]) => y));
const FOOT = Math.max(...MARKS.window.map(([, y]) => y));
const HALF = Math.max(...MARKS.window.map(([x]) => x));
/** How high the water stands in the window, at a level of 0 to 1. */
export const surface = (level: number): number => mix(FOOT + 0.08, TOP - 0.16, level);

/** The glass all steamed up. It lets nothing through: he is never seen behind it. */
const steam = (): HTMLCanvasElement =>
  picture('elephant steam', 512, 220, (c) => {
    const mist = c.createLinearGradient(0, 0, 0, 220);
    mist.addColorStop(0, '#7f9cc6');
    mist.addColorStop(0.55, '#a3bbdc');
    mist.addColorStop(1, '#8ba7d0');
    c.fillStyle = mist;
    c.fillRect(0, 0, 512, 220);
    // Thinner here, thicker there.
    for (let i = 0; i < 26; i++) {
      const [x, y, r] = [512 * chance(i, 71), 220 * chance(i, 72), mix(40, 110, chance(i, 73))];
      const cloud = c.createRadialGradient(x, y, 0, x, y, r);
      const ink = i % 3 === 0 ? '96, 128, 180' : '214, 228, 246';
      cloud.addColorStop(0, `rgba(${ink}, 0.26)`);
      cloud.addColorStop(1, `rgba(${ink}, 0)`);
      c.fillStyle = cloud;
      c.fillRect(0, 0, 512, 220);
    }
    c.fillStyle = 'rgba(240, 247, 255, 0.5)';
    for (let i = 0; i < 90; i++) {
      c.beginPath();
      c.arc(512 * chance(i, 74), 220 * chance(i, 75), mix(0.8, 2.6, chance(i, 76)), 0, TAU);
      c.fill();
    }
  });

/** A face that a finger drew in the steam; it makes the face he makes. A drop runs from one eye and from the mouth. */
function drawn(ctx: CanvasRenderingContext2D, glad: boolean): void {
  const y = mix(TOP, FOOT, 0.3);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Wiped: dark water behind the clear glass, a bright wet edge under it.
  for (const [ink, wide, down] of [
    ['rgba(238, 246, 255, 0.7)', 0.2, 0.025],
    ['#28508f', 0.15, 0],
  ] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = wide;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(side * 0.42, y - 0.12 + down);
      ctx.lineTo(side * 0.42, y + 0.08 + down);
    }
    if (glad) {
      ctx.moveTo(-0.72, y + 0.34 + down);
      ctx.quadraticCurveTo(0, y + 1.02 + down, 0.72, y + 0.34 + down);
    } else {
      ctx.moveTo(0.2, y + 0.55 + down);
      ctx.ellipse(0, y + 0.55 + down, 0.2, 0.23, 0, 0, TAU);
    }
    ctx.stroke();
  }
}

/** The tub's window: steam, the water before it with foam on top, and the glass. `glad`: the face in the steam smiles. */
export function inWindow(
  ctx: CanvasRenderingContext2D,
  level: number,
  t: number,
  wave: number,
  glad: boolean,
): void {
  const y0 = surface(level);
  const height = (x: number, k: number) =>
    y0 +
    wave * (Math.sin(x * 1.9 + t / 310 + k) + 0.5 * Math.sin(x * 3.7 - t / 230 + 2 * k)) +
    0.018 * Math.sin(x * 6 + t / 140);
  ctx.save();
  ctx.clip(pane());
  ctx.drawImage(steam(), -HALF - 0.05, TOP - 0.05, 2 * HALF + 0.1, FOOT - TOP + 0.1);
  drawn(ctx, glad);
  const depth = ctx.createLinearGradient(0, y0, 0, FOOT);
  depth.addColorStop(0, 'rgba(48, 112, 236, 0.94)');
  depth.addColorStop(0.35, 'rgba(26, 78, 206, 0.96)');
  depth.addColorStop(1, 'rgba(10, 32, 128, 0.98)');
  // The far edge of the water first, a little higher and lighter: it has a top.
  for (const [back, k, ink] of [
    [0.13, 1.7, 'rgba(126, 184, 255, 0.5)'],
    [0, 0, depth],
  ] as const) {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-HALF - 0.1, FOOT + 0.2);
    for (let i = 0; i <= 28; i++) {
      const x = mix(-HALF - 0.1, HALF + 0.1, i / 28);
      ctx.lineTo(x, height(x, k) - back);
    }
    ctx.lineTo(HALF + 0.1, FOOT + 0.2);
    ctx.fill();
  }
  ctx.lineWidth = 0.045;
  ctx.strokeStyle = 'rgba(226, 241, 255, 0.95)';
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) {
    const x = mix(-HALF - 0.1, HALF + 0.1, i / 28);
    ctx.lineTo(x, height(x, 0));
  }
  ctx.stroke();
  // The net of light that water throws, and small bubbles on their way up.
  ctx.lineWidth = 0.05;
  ctx.strokeStyle = 'rgba(170, 214, 255, 0.2)';
  ctx.beginPath();
  for (let k = 0; k < 4; k++)
    for (let i = 0; i <= 16; i++) {
      const x = mix(-HALF, HALF, i / 16);
      const y =
        mix(y0 + 0.2, FOOT, (k + 0.5) / 4) +
        0.09 * Math.sin(x * 3.1 + k * 2 + t / 700) * Math.cos(x * 1.3 - t / 900);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  ctx.stroke();
  ctx.fillStyle = 'rgba(220, 238, 255, 0.75)';
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const p = (t / mix(1500, 3200, chance(i, 41)) + chance(i, 42)) % 1;
    const x = mix(-HALF + 0.2, HALF - 0.2, chance(i, 43)) + 0.05 * Math.sin(t / 200 + i);
    const y = mix(FOOT, y0, p);
    if (y < y0 + 0.08) continue;
    const r = mix(0.02, 0.055, chance(i, 44));
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, TAU);
  }
  ctx.fill();
  // Foam swims on it, thick.
  const { foamBank } = PLACES;
  for (const [i, x] of [-1.9, 0.5].entries())
    ctx.drawImage(
      ART.foamBank,
      x - 1.4 + 0.1 * Math.sin(t / 1300 + i),
      height(x, 0) - 0.4 + 0.02 * Math.sin(t / 500 + 2 * i),
      foamBank.w * 0.32,
      0.55,
    );
  // The glass before it all.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
  for (const [x, wide] of [
    [-1.55, 0.42],
    [-0.95, 0.15],
    [1.35, 0.3],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x + 0.35, TOP - 0.1);
    ctx.lineTo(x + 0.35 + wide, TOP - 0.1);
    ctx.lineTo(x - 0.35 + wide, FOOT + 0.1);
    ctx.lineTo(x - 0.35, FOOT + 0.1);
    ctx.fill();
  }
  ctx.restore();
}
/** The water's face behind his back, seen over the rim once the tub is all but full. */
export function brim(ctx: CanvasRenderingContext2D, level: number, wave: number, t: number): void {
  const full = smooth(between(level, 0.86, 1));
  if (full <= 0) return;
  const [y0, y1] = [MARKS.rimBack[1] + 0.12, MARKS.rimFront[1]];
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * full;
  ctx.fillStyle = '#2f6fe8';
  ctx.beginPath();
  ctx.ellipse(
    0,
    (y0 + y1) / 2 - 0.05,
    MARKS.rimEnd[0] - 0.12,
    (y1 - y0) / 2 + 0.05 + wave * 0.6,
    0.03 * wave * Math.sin(t / 310),
    0,
    TAU,
  );
  ctx.fill();
  ctx.lineWidth = 0.05;
  ctx.strokeStyle = 'rgba(214, 234, 255, 0.85)';
  ctx.stroke();
  ctx.globalAlpha = was;
}

/** Water thrown from one point to another in a bow `lift` high: from `a` to `b` of its way (0 to 1). */
export function jet(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  lift: number,
  a: number,
  b: number,
  t: number,
  thick = 1,
): void {
  if (b <= a) return;
  const at = (u: number): Point => [mix(from[0], to[0], u), mix(from[1], to[1], u) - 4 * lift * u * (1 - u)];
  const way = () => {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const u = mix(a, b, i / 24);
      const [x, y] = at(u);
      ctx.lineTo(x, y + 0.03 * Math.sin(u * 20 - t / 45));
    }
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [wide, ink, dash] of [
    [0.4, 'rgba(34, 92, 226, 0.55)', null],
    [0.27, 'rgba(108, 170, 255, 0.85)', null],
    [0.11, 'rgba(240, 248, 255, 0.95)', [0.42, 0.3]],
  ] as const) {
    way();
    ctx.lineWidth = wide * thick;
    ctx.strokeStyle = ink;
    if (dash) {
      ctx.setLineDash([...dash]);
      ctx.lineDashOffset = -(t / 95) % (dash[0] + dash[1]);
    }
    ctx.stroke();
  }
  ctx.restore();
  // Drops beside it, and where it lands.
  for (let i = 0; i < 16; i++) {
    const u = (t / 620 + chance(i, 51)) % 1;
    if (u < a || u > b) continue;
    const [x, y] = at(u);
    const off = (chance(i, 52) - 0.5) * 0.9 * u;
    drip(ctx, x + off, y + Math.abs(off) * 0.6, 0.05 + 0.07 * chance(i, 53));
  }
  if (b > 0.97) splash(ctx, to[0], to[1], t, 0.9 * thick);
}
/** Drops thrown up where water lands, on and on. */
export function splash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  high: number,
  many = 12,
): void {
  for (let i = 0; i < many; i++) {
    const p = (t / mix(420, 640, chance(i, 61)) + chance(i, 62)) % 1;
    const side = (chance(i, 63) - 0.5) * 2.4 * high;
    const up = mix(0.5, 1.1, chance(i, 64)) * high;
    drip(ctx, x + side * p, y - up * 4 * p * (1 - p), 0.1 * (1 - 0.6 * p));
  }
}

/** The great fountain, `q` ms after it broke out of `from`: over the whole of `view` (left, top, right, foot). */
export function fountain(
  ctx: CanvasRenderingContext2D,
  from: Point,
  lean: number,
  q: number,
  view: readonly [number, number, number, number],
  t: number,
): void {
  const [left, top, right, foot] = view;
  const strong = smooth(between(q, 0, 130)) * (1 - smooth(between(q, 1050, 1500)));
  const high = from[1] - top + 0.6;
  if (strong > 0) {
    // The column, slice by slice of streaming water: wider upwards, its edges alive, foam rolling up along them.
    const reach = settle3(between(q, 0, 210)) * high;
    const made = stream();
    const slices = Math.ceil(reach * 7) + 1;
    const at = (u: number, side = 0): Point => {
      const half = (0.3 + Math.min(1.7, 0.42 * u * reach) + 0.07 * Math.sin(u * 12 - t / 34)) * strong;
      return [
        from[0] + lean * u * reach + 0.06 * Math.sin(u * 9 - t / 50) + side * half,
        from[1] - u * reach,
      ];
    };
    for (let i = 0; i < slices; i++) {
      const [u, v] = [i / slices, (i + 1) / slices];
      const [x0] = at(u, -1);
      const [x1, y1] = at(v, 1);
      const [, y0] = at(u);
      const row = ((((v * 1.6 - t / 210) % 1) + 1) % 1) * 256;
      ctx.drawImage(made, 0, 256 - row, 256, 16, x0, y1, x1 - x0, y0 - y1 + 0.02);
    }
    for (let i = 0; i < 22; i++) {
      const u = (t / 330 + chance(i, 76)) % 1;
      const [x, y] = at(u, i % 2 === 0 ? -0.85 : 0.85);
      if (u * reach > reach - 0.2) continue;
      const r = (0.34 + 0.9 * u) * mix(0.6, 1.1, chance(i, 77)) * strong;
      const made = i % 3 === 0 ? ART.foamA : ART.foamB;
      const like = i % 3 === 0 ? PLACES.foamA : PLACES.foamB;
      ctx.drawImage(made, x - r / 2, y - (r * like.h) / like.w / 2, r, (r * like.h) / like.w);
    }
  }
  const pull = 15;
  // None hangs in the air of the picture that stays.
  const dry = 1 - smooth(between(q, 2500, 3000));
  if (dry <= 0) return;
  for (let i = 0; i < 190; i++) {
    const age = (q - mix(20, 1250, chance(i, 71))) / 1000;
    if (age <= 0 || age > 2) continue;
    const out = chance(i, 72) - 0.5;
    const vx = out * 2 * (out < 0 ? (from[0] - left) * 1.15 : (right - from[0]) * 1.05) + lean * 4;
    const vy = Math.sqrt(2 * pull * high) * mix(0.72, 1.06, chance(i, 73));
    const [x, y] = [from[0] + vx * age, from[1] - vy * age + (pull * age * age) / 2];
    if (y > foot || y < top - 0.4) continue;
    const r = mix(0.05, 0.2, chance(i, 74) ** 2) * dry;
    drip(ctx, x, y, r, 1 + Math.min(0.8, Math.abs(vy - pull * age) / 14));
  }
}
const settle3 = (p: number): number => 1 - (1 - unit(p)) ** 3;

/** Water that streams along: soft bright and dark threads in it, and it begins again where it ends. */
const stream = (): HTMLCanvasElement =>
  picture('elephant stream', 256, 272, (c) => {
    const across = c.createLinearGradient(0, 0, 256, 0);
    for (const [at, ink] of [
      [0, 'rgba(150, 196, 255, 0)'],
      [0.1, 'rgba(140, 190, 255, 0.7)'],
      [0.3, 'rgba(70, 136, 246, 0.86)'],
      [0.62, 'rgba(40, 100, 232, 0.88)'],
      [0.88, 'rgba(96, 156, 250, 0.72)'],
      [1, 'rgba(120, 176, 255, 0)'],
    ] as const)
      across.addColorStop(at, ink);
    c.fillStyle = across;
    c.fillRect(0, 0, 256, 272);
    c.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x = mix(26, 230, chance(i, 86));
      const y = 256 * chance(i, 87);
      const long = mix(30, 130, chance(i, 88));
      c.strokeStyle = i % 4 === 0 ? 'rgba(20, 62, 180, 0.35)' : 'rgba(240, 248, 255, 0.55)';
      c.lineWidth = mix(1.5, 7, chance(i, 89) ** 2);
      for (const again of [-256, 0, 256]) {
        c.beginPath();
        c.moveTo(x, y + again);
        c.bezierCurveTo(
          x + 7,
          y + again + long / 3,
          x - 7,
          y + again + (long * 2) / 3,
          x + 2,
          y + again + long,
        );
        c.stroke();
      }
    }
  });

/** A run of water down a glass, `kind` 0 to 3: soft at its sides, light caught along them, and heavy and round at its end. */
const running = (kind: number): HTMLCanvasElement =>
  picture(`elephant run ${String(kind)}`, 128, 640, (c) => {
    const half = (y: number) => {
      const p = y / 640;
      const end = Math.max(0, (y - 560) / 74);
      const neck = 20 + 9 * Math.sin(p * 9 + kind * 1.7) + 6 * Math.sin(p * 23 + kind * 2.9);
      return end > 1
        ? 0
        : end > 0
          ? 40 * Math.sqrt(1 - end * end)
          : mix(neck, 40, smooth(between(y, 440, 560)));
    };
    const middle = (y: number) => 64 + 7 * Math.sin(y / 74 + kind * 2.1) * (1 - y / 700);
    const shape = (k: number) => {
      c.beginPath();
      for (let y = 0; y <= 634; y += 6) c.lineTo(middle(y) - half(y) * k, y);
      for (let y = 634; y >= 0; y -= 6) c.lineTo(middle(y) + half(y) * k, y);
      c.closePath();
    };
    // Soft at its edge: laid over itself, each a little smaller.
    for (let k = 0; k < 7; k++) {
      shape(1 - k * 0.045);
      c.fillStyle = 'rgba(58, 118, 240, 0.11)';
      c.fill();
    }
    c.lineJoin = 'round';
    for (const [side, ink, wide] of [
      [-1, 'rgba(236, 246, 255, 0.8)', 5],
      [1, 'rgba(16, 48, 150, 0.5)', 6],
      [0.72, 'rgba(190, 220, 255, 0.45)', 3],
    ] as const) {
      c.beginPath();
      for (let y = 40; y <= 610; y += 6) c.lineTo(middle(y) + side * half(y) * 0.76, y);
      c.strokeStyle = ink;
      c.lineWidth = wide;
      c.stroke();
    }
    const g = c.createRadialGradient(46, 572, 1, 46, 572, 13);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = g;
    c.fillRect(20, 540, 60, 60);
    // It comes to nothing above.
    c.globalCompositeOperation = 'destination-in';
    const gone = c.createLinearGradient(0, 0, 0, 640);
    gone.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gone.addColorStop(0.6, 'rgba(0, 0, 0, 0.7)');
    gone.addColorStop(1, 'rgba(0, 0, 0, 1)');
    c.fillStyle = gone;
    c.fillRect(0, 0, 128, 640);
  });
/** The thin film between the runs: ripples, soft above and below. */
const film = (): HTMLCanvasElement =>
  picture('elephant film', 480, 270, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 270);
    g.addColorStop(0, 'rgba(52, 110, 236, 0)');
    g.addColorStop(0.5, 'rgba(52, 110, 236, 0.4)');
    g.addColorStop(0.82, 'rgba(70, 130, 246, 0.42)');
    g.addColorStop(1, 'rgba(70, 130, 246, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 480, 270);
    c.globalCompositeOperation = 'source-atop';
    c.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const [x, y] = [480 * chance(i, 81), 270 * chance(i, 82)];
      const long = mix(20, 90, chance(i, 83));
      c.strokeStyle = i % 3 === 0 ? 'rgba(12, 40, 130, 0.22)' : 'rgba(224, 238, 255, 0.2)';
      c.lineWidth = mix(1, 5, chance(i, 84));
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + 5, y + long / 3, x - 5, y + (long * 2) / 3, x + 1, y + long);
      c.stroke();
    }
  });
/** The water runs down the glass of the whole screen, each way of it at its own pace; `a` how thick. */
export function curtain(ctx: CanvasRenderingContext2D, w: number, h: number, q: number, a: number): void {
  if (q <= 0 || a <= 0) return;
  const was = ctx.globalAlpha;
  const thin = 1 - smooth(between(q, 1000, 1750));
  const down = (late: number, over: number) => h * 1.3 * Math.max(0, (q - late) / over) ** 1.35;
  const sheet = down(120, 900);
  ctx.globalAlpha = was * a * thin;
  if (sheet > 0 && sheet < h * 2.2) ctx.drawImage(film(), 0, sheet - h * 1.2, w, h * 1.2);
  const many = Math.max(9, Math.round((w / h) * 13));
  for (let i = 0; i < many; i++) {
    const front = down(170 * chance(i, 91), mix(560, 900, chance(i, 92)));
    const long = h * mix(0.7, 1.15, chance(i, 93));
    if (front <= 0 || front - long > h) continue;
    const wide = (w / many) * mix(1.3, 2.3, chance(i, 94));
    ctx.drawImage(running(i % 4), ((i + 0.5) / many) * w - wide / 2, front - long, wide, long);
  }
  ctx.globalAlpha = was;
}
/** The drops left on the glass, `q` ms after the water came: some wait and run, the last ones stay. `calm`: none in the middle. */
export function onGlass(ctx: CanvasRenderingContext2D, w: number, h: number, q: number, calm: boolean): void {
  const u = Math.min(w, h) / 1080;
  for (let i = 0; i < 46; i++) {
    const [x, y] = [w * chance(i, 95), h * mix(0.03, 0.97, chance(i, 96))];
    const r = u * mix(5, 17, chance(i, 97) ** 1.6);
    const born = 620 + 700 * (y / h);
    const seen = smooth(between(q, born, born + 160));
    if (seen <= 0) continue;
    const middle = Math.abs(x / w - 0.5) < 0.46 && Math.abs(y / h - 0.52) < 0.27;
    const stays = i % 3 === 0;
    if (calm && middle) continue;
    const go = stays ? 0 : Math.max(0, q - born - 900 * chance(i, 98));
    const run = (u * go * go) / 2600;
    if (y + run > h + 2 * r) continue;
    ctx.globalAlpha = seen * (stays ? 0.8 : 0.85 * (1 - smooth(between(q, 2300, 2800))));
    if (run > r) {
      // The wet way behind it.
      ctx.strokeStyle = 'rgba(170, 206, 255, 0.28)';
      ctx.lineWidth = r * 0.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y + Math.max(0, run - 220 * u));
      ctx.lineTo(x + r * 0.3 * Math.sin(run / (60 * u)), y + run);
      ctx.stroke();
    }
    drip(ctx, x + r * 0.3 * Math.sin(run / (60 * u)), y + run, r, 1.12);
  }
  ctx.globalAlpha = 1;
}

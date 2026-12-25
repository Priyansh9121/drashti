import { between, chance, mix, picture, smooth, unit } from '../kit';
import { noise, rough, shadeInto, type Star, tint } from '../others/matter';

/*
 * The rocket and the place it stands (alpha.31), drawn once for its size: `long` is the rocket's length in pixels, and
 * everything is measured in it, from the tip of the nose down to the feet.
 */

/** The hull's greatest half width; the tower's near side and its width; the gauge's middle, half width, top and foot. */
export const HULL = 0.118;
export const TOWER = { x: 0.262, w: 0.1, top: -0.07 };
export const GAUGE = { x: 0.4, r: 0.022, top: 0.06, foot: 0.9 };
/** Where the three arms hold the rocket. */
export const ARMS = [0.29, 0.475, 0.69] as const;
/** The nozzle's mouth. */
export const NOZZLE = 0.95;

const WHITE = 0;
const GOLD = 1;
const SAPPHIRE = 2;
const SKIN = 97;
const ACROSS = 192;
const GOLDS = [
  [44, 20, 4],
  [146, 88, 20],
  [232, 168, 52],
  [255, 228, 142],
  [255, 252, 232],
] as const;
/**
 * How each of the rocket's three skins looks on something round, across its width, for every slope from facing down to
 * facing up: it mirrors the evening it stands in, with a tall lamp to its left and the sky's last light behind it.
 */
const skins = (): HTMLCanvasElement =>
  picture('rocket skins', ACROSS, 3 * SKIN, (ctx) => {
    shadeInto(ctx, (x, row, out) => {
      const up = ((row % SKIN) / (SKIN - 1)) * 2 - 1;
      const u = ((x + 0.5) / ACROSS) * 2 - 1;
      const flat = Math.sqrt(1 - up * up);
      const nx = u * flat;
      const nz = Math.sqrt(1 - u * u) * flat;
      // What is seen in it: from which side, and how far up.
      const turn = Math.atan2(2 * nz * nx, 2 * nz * nz - 1);
      const high = 2 * nz * up;
      const lamp = (at: number, wide: number): number => smooth(unit(1.6 - Math.abs(turn - at) / wide));
      const lamps = lamp(-1.02, 0.2) + 0.4 * lamp(-0.55, 0.05) + 0.34 * lamp(1.5, 0.09);
      const behind = smooth(unit((Math.abs(turn) - 1.9) / 1.0)) * Math.exp(-((high / 0.5) ** 2));
      const lit = smooth(unit(-0.6 * nx + 0.44 * up + 0.62 * nz));
      const sky = unit(0.5 + high * 0.5);
      out[3] = 255;
      const kind = Math.floor(row / SKIN);
      if (kind === GOLD) {
        const v = unit(
          0.1 + 0.42 * lit + 0.3 * sky * unit(1.4 - Math.abs(turn)) + 0.62 * lamps + 0.42 * behind,
        );
        const at = Math.min(3, Math.floor(v * 4));
        for (let i = 0; i < 3; i++) out[i] = mix(GOLDS[at]?.[i] ?? 0, GOLDS[at + 1]?.[i] ?? 0, v * 4 - at);
        return;
      }
      const white = kind === WHITE;
      const shine = lamps * (white ? 74 : 150);
      const edge = behind * (white ? 0.62 : 0.8);
      tint(
        out,
        mix(white ? mix(50, 246, lit) : mix(6, 36, lit), 255, edge) + shine,
        mix(white ? mix(64, 247, lit) : mix(14, 92, lit), 178, edge) + shine,
        mix(white ? mix(108, 250, lit) : mix(54, 214, lit), 96, edge) + shine,
      );
    });
  });

/** The hull's half width at `y`. */
const hullAt = (y: number): number =>
  y < 0.34
    ? HULL * (1 - unit((0.34 - y) / 0.295) ** 2.1) ** 0.74
    : HULL * (1 - 0.34 * unit((y - 0.46) / 0.42) ** 2);
/** The rocket from its tip down: how far each part reaches, its skin, and its half width. */
const PARTS: readonly (readonly [to: number, skin: number, half: (y: number) => number])[] = [
  [0.016, GOLD, (y) => 0.008 * Math.sqrt(1 - ((y - 0.008) / 0.0081) ** 2)],
  [0.052, GOLD, () => 0.0036],
  [0.152, GOLD, hullAt],
  [0.158, SAPPHIRE, (y) => hullAt(y) * 0.985],
  [0.55, WHITE, hullAt],
  [0.562, GOLD, (y) => hullAt(y) + 0.003],
  [0.618, SAPPHIRE, hullAt],
  [0.63, GOLD, (y) => hullAt(y) + 0.003],
  [0.79, WHITE, hullAt],
  [0.8, GOLD, (y) => hullAt(y) + 0.002],
  [0.868, SAPPHIRE, hullAt],
  [0.884, GOLD, (y) => hullAt(y) + 0.004],
  [NOZZLE, GOLD, (y) => 0.044 + 0.03 * ((y - 0.884) / 0.066) ** 0.7],
];

/** One of the two fins at the sides (`side` -1 or 1): sapphire, its edge gold, its foot on the ground. */
function fin(ctx: CanvasRenderingContext2D, side: number): void {
  const shape = new Path2D();
  shape.moveTo(side * hullAt(0.6) * 0.96, 0.6);
  shape.bezierCurveTo(side * 0.17, 0.66, side * 0.236, 0.76, side * 0.24, 0.985);
  shape.lineTo(side * 0.205, 0.985);
  shape.bezierCurveTo(side * 0.19, 0.9, side * 0.14, 0.87, side * hullAt(0.86) * 0.9, 0.862);
  shape.closePath();
  const ink = ctx.createLinearGradient(side * 0.07, 0.72, side * 0.25, 0.84);
  const [near, far] = side < 0 ? ['#0c1c58', '#4f8df0'] : ['#2c5cc8', '#0a1748'];
  ink.addColorStop(0, near);
  ink.addColorStop(0.62, side < 0 ? '#2f66d8' : '#173a96');
  ink.addColorStop(1, far);
  ctx.fillStyle = ink;
  ctx.fill(shape);
  // Its thickness: a gold rail round the outer edge, lit from the left.
  const rail = new Path2D();
  rail.moveTo(side * hullAt(0.6), 0.6);
  rail.bezierCurveTo(side * 0.17, 0.66, side * 0.236, 0.76, side * 0.24, 0.985);
  ctx.lineCap = 'round';
  for (const [colour, wide, by] of [
    ['#6b3c08', 0.013, 0],
    [side < 0 ? '#ffd878' : '#d79a34', 0.009, -0.001],
    ['#fff6d2', side < 0 ? 0.0032 : 0.0016, -0.0022],
  ] as const) {
    ctx.save();
    ctx.translate(by, 0);
    ctx.strokeStyle = colour;
    ctx.lineWidth = wide;
    ctx.stroke(rail);
    ctx.restore();
  }
}

/** A round window in the hull, somebody home. */
function porthole(ctx: CanvasRenderingContext2D, y: number, r: number): void {
  const disc = (radius: number, ink: string | CanvasGradient, x = 0, down = 0): void => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(x, y + down, radius, 0, 7);
    ctx.fill();
  };
  const rim = ctx.createLinearGradient(-r, y - r, r, y + r);
  for (const [at, colour] of [
    [0, '#fff3c8'],
    [0.35, '#e9aa3c'],
    [0.6, '#8a5412'],
    [1, '#f2c566'],
  ] as const)
    rim.addColorStop(at, colour);
  disc(r * 1.36, 'rgba(20, 30, 70, 0.35)', r * 0.08, r * 0.12);
  disc(r * 1.28, rim);
  disc(r * 1.05, '#4c2a08');
  const inside = ctx.createRadialGradient(0, y + r * 0.35, 0, 0, y, r);
  inside.addColorStop(0, '#fff0bc');
  inside.addColorStop(0.55, '#ffc55e');
  inside.addColorStop(1, '#c8741c');
  disc(r, inside);
  // The evening sky in the glass.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, y, r, 0, 7);
  ctx.clip();
  disc(r * 1.1, 'rgba(255, 255, 255, 0.34)', -r * 0.62, -r * 0.72);
  ctx.restore();
}

/** How large the rocket's picture is, and where the tip stands in it, in rocket lengths. */
export const FRAME = { w: 0.54, h: 1.03, top: 0.01 };
/** The rocket itself; under its name with `warm`, the light its own engine throws up on it. */
export const rocketAt = (long: number, warm = false): HTMLCanvasElement =>
  picture(`rocket ${String(long)} ${String(warm)}`, FRAME.w * long, FRAME.h * long, (ctx, w, h) => {
    if (warm) {
      ctx.drawImage(rocketAt(long), 0, 0);
      // White takes the fire's colour, sapphire hardly any of it: the light is what the skin gives back.
      ctx.globalCompositeOperation = 'multiply';
      const up = ctx.createLinearGradient(0, h, 0, h * 0.25);
      up.addColorStop(0, '#ff9a3c');
      up.addColorStop(0.28, '#b8581a');
      up.addColorStop(1, '#000000');
      ctx.fillStyle = up;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(rocketAt(long), 0, 0);
      return;
    }
    ctx.save();
    ctx.translate(w / 2, FRAME.top * long);
    ctx.scale(long, long);
    fin(ctx, -1);
    fin(ctx, 1);
    ctx.restore();
    // The hull is turned on a lathe: a line of its skin for every line of the picture.
    let from = 0;
    for (const [to, skin, half] of PARTS) {
      for (let y = Math.floor(from * long); y < Math.floor(to * long); y++) {
        const at = Math.min(to - 1e-5, Math.max(from, (y + 0.5) / long));
        const r = half(at) * long;
        const slope = (half(Math.min(to - 1e-5, at + 0.002)) - half(Math.max(from, at - 0.002))) / 0.004;
        const row = Math.round(((slope / Math.sqrt(1 + slope * slope) + 1) / 2) * (SKIN - 1));
        ctx.drawImage(skins(), 0, skin * SKIN + row, ACROSS, 1, w / 2 - r, y + FRAME.top * long, 2 * r, 1);
      }
      from = to;
    }
    ctx.translate(w / 2, FRAME.top * long);
    ctx.scale(long, long);
    // Its shadow under the collar and the bands, the plates' seams.
    ctx.lineWidth = 0.0022;
    ctx.strokeStyle = 'rgba(22, 34, 84, 0.34)';
    for (const y of [0.225, 0.4, 0.71]) {
      ctx.beginPath();
      ctx.moveTo(-hullAt(y), y);
      ctx.lineTo(hullAt(y), y);
      ctx.stroke();
    }
    for (const u of [-0.7, 0.7]) {
      ctx.beginPath();
      for (let y = 0.225; y < 0.55; y += 0.01) ctx.lineTo(u * hullAt(y), y);
      ctx.stroke();
    }
    const shade = (y: number, high: number): void => {
      const ink = ctx.createLinearGradient(0, y, 0, y + high);
      ink.addColorStop(0, 'rgba(10, 16, 50, 0.5)');
      ink.addColorStop(1, 'rgba(10, 16, 50, 0)');
      ctx.fillStyle = ink;
      ctx.fillRect(-hullAt(y), y, 2 * hullAt(y), high);
    };
    shade(0.158, 0.012);
    shade(0.63, 0.016);
    shade(0.884, 0.02);
    porthole(ctx, 0.315, 0.043);
    porthole(ctx, 0.437, 0.021);
    porthole(ctx, 0.505, 0.021);
    // The third fin, towards us: a blade seen from its edge.
    const blade = new Path2D();
    blade.moveTo(0, 0.65);
    blade.bezierCurveTo(0.02, 0.76, 0.017, 0.92, 0.014, 0.985);
    blade.lineTo(-0.014, 0.985);
    blade.bezierCurveTo(-0.017, 0.92, -0.02, 0.76, 0, 0.65);
    const ink = ctx.createLinearGradient(-0.018, 0, 0.018, 0);
    for (const [at, colour] of [
      [0, '#fff0b8'],
      [0.24, '#f3bb4c'],
      [0.46, '#fff8dc'],
      [0.6, '#c98a28'],
      [1, '#6f420c'],
    ] as const)
      ink.addColorStop(at, colour);
    ctx.fillStyle = ink;
    ctx.fill(blade);
  });

/** A beam of steel, lit along one side. */
function steel(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wide: number,
): void {
  for (const [colour, by, thick] of [
    ['#161d33', 0, wide],
    ['#5d6d92', -0.16 * wide, 0.62 * wide],
    ['#d9c7a0', -0.34 * wide, 0.2 * wide],
  ] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(x0 + by, y0 + by);
    ctx.lineTo(x1 + by, y1 + by);
    ctx.stroke();
  }
}

/** The tower's picture: as wide as it and its gauge, from its top to the ground. */
export const TOWER_FRAME = { x: TOWER.x - 0.03, w: 0.21, top: -0.17, h: 1.17 };
export const towerAt = (long: number): HTMLCanvasElement =>
  picture(`launch tower ${String(long)}`, TOWER_FRAME.w * long, TOWER_FRAME.h * long, (ctx) => {
    ctx.scale(long, long);
    ctx.translate(-TOWER_FRAME.x, -TOWER_FRAME.top);
    const [left, right] = [TOWER.x, TOWER.x + TOWER.w];
    const floors = 10;
    const floor = (n: number): number => mix(1, TOWER.top, n / floors);
    for (let n = 0; n < floors; n++) {
      const [low, up] = [floor(n), floor(n + 1)];
      steel(ctx, left, low, right, up, 0.0052);
      steel(ctx, right, low, left, up, 0.0052);
    }
    for (let n = 1; n <= floors; n++) {
      steel(ctx, left - 0.012, floor(n), right + 0.006, floor(n), 0.0095);
      steel(ctx, left - 0.012, floor(n) - 0.022, left + 0.026, floor(n) - 0.022, 0.0026);
    }
    steel(ctx, right, 1, right, TOWER.top, 0.0115);
    steel(ctx, left, 1, left, TOWER.top, 0.0135);
    // The mast.
    steel(ctx, (left + right) / 2, TOWER.top, (left + right) / 2, TOWER_FRAME.top + 0.01, 0.005);
    steel(ctx, left, TOWER.top, (left + right) / 2, TOWER.top - 0.05, 0.004);
    steel(ctx, right, TOWER.top, (left + right) / 2, TOWER.top - 0.05, 0.004);
    // The gauge: a glass pipe between gold caps, held to the tower.
    for (let n = 1; n < floors; n += 2) steel(ctx, right, floor(n), GAUGE.x, floor(n), 0.005);
    const { x, r, top, foot } = GAUGE;
    ctx.fillStyle = 'rgba(8, 12, 32, 0.82)';
    ctx.fillRect(x - r, top, 2 * r, foot - top);
    ctx.fillStyle = 'rgba(190, 208, 255, 0.6)';
    for (const side of [-1, 0.86]) ctx.fillRect(x + side * r, top, 0.14 * r, foot - top);
    const cap = ctx.createLinearGradient(x - r * 1.5, 0, x + r * 1.5, 0);
    ['#7a4c10', '#ffe9a6', '#d99a30', '#6f420c'].forEach((colour, i) => {
      cap.addColorStop(i / 3, colour);
    });
    ctx.fillStyle = cap;
    ctx.fillRect(x - r * 1.45, top - 0.022, r * 2.9, 0.026);
    ctx.fillRect(x - r * 1.45, foot - 0.004, r * 2.9, 0.026);
  });

/** One arm that holds the rocket, from its hand at the hull (left) to the tower (right). */
export const ARM = { w: TOWER.x - HULL + 0.016, h: 0.06 };
export const armAt = (long: number): HTMLCanvasElement =>
  picture(`launch arm ${String(long)}`, ARM.w * long, ARM.h * long, (ctx) => {
    ctx.scale(long, long);
    const [top, foot] = [0.014, 0.042];
    for (let n = 0; n < 4; n++) {
      const [a, b] = [0.022 + (n * (ARM.w - 0.026)) / 4, 0.022 + ((n + 1) * (ARM.w - 0.026)) / 4];
      steel(ctx, a, n % 2 ? top : foot, b, n % 2 ? foot : top, 0.004);
    }
    steel(ctx, 0.016, top, ARM.w, top, 0.008);
    steel(ctx, 0.016, foot, ARM.w, foot, 0.008);
    // Its hand, gold.
    const hand = ctx.createLinearGradient(0, 0, 0, ARM.h);
    ['#ffe9a6', '#d99a30', '#6f420c'].forEach((colour, i) => {
      hand.addColorStop(i / 2, colour);
    });
    ctx.fillStyle = hand;
    ctx.beginPath();
    ctx.roundRect(0, 0.004, 0.02, 0.048, 0.006);
    ctx.fill();
  });

/** The pad it stands on, `PAD.w` lengths wide, its top a little under the feet. */
export const PAD = { w: 0.98, top: -0.035, h: 0.15 };
export const LAMPS = 11;
export const padAt = (long: number): HTMLCanvasElement =>
  picture(`launch pad ${String(long)}`, PAD.w * long, PAD.h * long, (ctx) => {
    ctx.scale(long, long);
    ctx.translate(PAD.w / 2, -PAD.top);
    const [back, front] = [0.375, PAD.w / 2 - 0.004];
    const [near, foot] = [0.034, 0.078];
    for (const x of [-0.42, -0.2, 0.2, 0.42]) steel(ctx, x, foot, x, 0.115, 0.026);
    const top = ctx.createLinearGradient(0, PAD.top, 0, near);
    top.addColorStop(0, '#2b3350');
    top.addColorStop(1, '#6a6f86');
    ctx.fillStyle = top;
    ctx.beginPath();
    ctx.moveTo(-back, -0.02);
    ctx.lineTo(back, -0.02);
    ctx.lineTo(front, near);
    ctx.lineTo(-front, near);
    ctx.fill();
    // Where the fire goes down.
    ctx.fillStyle = '#0a0d1a';
    ctx.beginPath();
    ctx.ellipse(0, 0.004, 0.15, 0.014, 0, 0, 7);
    ctx.fill();
    ctx.strokeStyle = '#e0aa48';
    ctx.lineWidth = 0.003;
    ctx.stroke();
    const face = ctx.createLinearGradient(0, near, 0, foot);
    face.addColorStop(0, '#454f72');
    face.addColorStop(1, '#141a30');
    ctx.fillStyle = face;
    ctx.fillRect(-front, near, 2 * front, foot - near);
    ctx.fillStyle = '#ffe2a0';
    ctx.fillRect(-front, near, 2 * front, 0.0028);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(-front, foot - 0.004, 2 * front, 0.004);
  });

/** The sky as the evening leaves it, from the top of the picture down to the horizon: the last light under long clouds. */
const DUSK = [
  [0, 8, 14, 44],
  [0.42, 18, 36, 88],
  [0.68, 40, 62, 108],
  [0.83, 104, 98, 100],
  [0.93, 232, 150, 66],
  [1, 255, 206, 122],
] as const;
export const dusk = (): HTMLCanvasElement =>
  picture('evening sky', 400, 184, (ctx, w, h) => {
    const rows = Array.from({ length: h }, (_, y) => {
      const v = y / (h - 1);
      const n = Math.max(
        1,
        DUSK.findIndex(([at]) => at >= v),
      );
      const [from, to] = [DUSK[n - 1] ?? DUSK[0], DUSK[n] ?? DUSK[5]];
      return from.map((c, i) => mix(c, to[i] ?? c, smooth(between(v, from[0], to[0]))));
    });
    shadeInto(ctx, (x, y, out) => {
      const v = y / (h - 1);
      const sky = rows[y];
      const u = (x / w) * 5;
      const bend = noise(u * 0.8 + 7, v * 5);
      const c = rough(u + bend + 3, v * 13 + bend * 1.4, 4);
      const thick = smooth(between(c, 0.5, 0.74)) * mix(0.5, 0.85, v);
      // The clouds are lit from under them, the lower the warmer.
      const below = noise(u + bend + 3, v * 13 + bend * 1.4 + 0.16);
      const lit = 0.55 + 0.6 * unit(0.5 + (c - 0.3 - 0.4 * below) * 2.4);
      const warm = v ** 3;
      tint(
        out,
        mix(sky?.[1] ?? 0, mix(74, 255, warm) * lit, thick),
        mix(sky?.[2] ?? 0, mix(94, 176, warm) * lit, thick),
        mix(sky?.[3] ?? 0, mix(146, 96, warm) * lit, thick),
      );
      out[3] = 255 * smooth(between(v, 0, 0.34)) * 0.92;
    });
  });

/** Stars, as they stand in the sky: where (0 to 1), how large, how bright. */
export const STARS: Star[] = Array.from({ length: 90 }, (_, i) => ({
  x: chance(i, 81),
  y: 0.03 + 0.8 * chance(i, 82) ** 1.4,
  r: 0.7 + 1.7 * chance(i, 83) ** 4,
  a: 0.35 + 0.65 * chance(i, 84),
}));

/** Low hills on the horizon: how high they stand, across the picture (0 to 1). */
export const hillAt = (x: number, n: number): number => rough(x * (n ? 5 : 3) + 9 * n + 2, 3.3 + n, 4);

/** A lamp's beam, from its foot (below) widening up. */
export const beam = (hex: string): HTMLCanvasElement =>
  picture(`beam ${hex}`, 96, 256, (ctx, w, h) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    shadeInto(ctx, (x, y, out) => {
      const v = 1 - y / h;
      const across = Math.abs((x + 0.5) / w - 0.5) / (0.03 + 0.46 * v);
      tint(out, rgb[0] ?? 0, rgb[1] ?? 0, rgb[2] ?? 0);
      out[3] = 255 * smooth(unit(1 - across)) * (1 - v) ** 1.5 * unit(0.25 + 0.75 / (1 + 6 * v));
    });
  });

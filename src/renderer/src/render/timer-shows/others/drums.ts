import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  chance,
  clear,
  fontOf,
  glow,
  type Metal,
  METALS,
  metalFor,
  mix,
  picture,
  put,
  settle,
  smooth,
  tone,
} from '../kit';

/*
 * Rolling drums: the time on the barrels of an odometer, true cylinders of steel and black enamel between knurled gold
 * rims, before the slow wheels of its clockwork. The last ten seconds are one great barrel; at zero it parts into a row
 * of barrels that spin up, streaked with light, and stop one after another on gold lotuses and stars; then those in the
 * middle roll on to the time, 0:00 or what it counts on to.
 */

type Ctx = CanvasRenderingContext2D;
type Picture = HTMLCanvasElement;
/** What a barrel shows at its face `k`, counted along its way: a numeral, a rosette, or nothing but enamel. */
type FaceAt = (k: number) => Picture | null;

const TAU = 2 * Math.PI;
const black = (a: number): string => clear('#000000', a);
/** The kit's store of pictures made once, under this drawing's own names. */
const made: typeof picture = (name, w, h, draw) => picture(`drums|${name}`, w, h, draw);

/** A row of barrels: its axle's height, their radius, and the angle from one face to the next. */
interface Row {
  cy: number;
  R: number;
  step: number;
}
interface Span {
  x: number;
  w: number;
}

// ---- the metal of a cylinder -----------------------------------------------------------------------

/** Shades down a cylinder, each at its place from the top edge (0) to the foot (1). */
function down(ctx: Ctx, cy: number, R: number, inks: (readonly [at: number, ink: string])[]): CanvasGradient {
  const g = ctx.createLinearGradient(0, cy - R, 0, cy + R);
  for (const [at, ink] of inks) g.addColorStop(at, ink);
  return g;
}
/** What a polished cylinder shows: the light above it, then the dark of the hall, then the floor's glow. */
const cylinder = (ctx: Ctx, m: Metal, cy: number, R: number): CanvasGradient =>
  down(ctx, cy, R, [
    [0, tone(m[4], -0.8)],
    [0.07, tone(m[4], -0.2)],
    [0.17, m[1]],
    [0.235, m[0]],
    [0.31, m[1]],
    [0.47, m[3]],
    [0.66, tone(m[4], -0.15)],
    [0.79, m[3]],
    [0.86, m[4]],
    [1, tone(m[4], -0.85)],
  ]);

/** Ridges across a cylinder, `pitch` apart, turned to `angle`; `lean` winds them round it like a screw's. */
function ridges(ctx: Ctx, s: Span, cy: number, R: number, angle: number, pitch: number, lean = 0): void {
  const y = (a: number) => cy + R * Math.sin(Math.max(-Math.PI / 2, Math.min(Math.PI / 2, a)));
  const groove = (from: number, to: number, ink: string) => {
    ctx.beginPath();
    for (let i = Math.floor((-Math.PI / 2 - lean - angle) / pitch); i * pitch + angle < Math.PI / 2; i++) {
      const [a, b] = [(i + from) * pitch + angle, (i + to) * pitch + angle];
      ctx.moveTo(s.x, y(a));
      ctx.lineTo(s.x + s.w, y(a + lean));
      ctx.lineTo(s.x + s.w, y(b + lean));
      ctx.lineTo(s.x, y(b));
    }
    ctx.fillStyle = ink;
    ctx.fill();
  };
  groove(0, 0.42, black(0.55));
  groove(0.42, 0.62, 'rgba(255, 250, 230, 0.42)');
}

/** What turns away at a cylinder's top edge and its foot is dark, whatever is cut into it. */
function edges(ctx: Ctx, s: Span, cy: number, R: number): void {
  ctx.fillStyle = down(ctx, cy, R, [
    [0, black(0.92)],
    [0.1, black(0.4)],
    [0.18, black(0)],
    [0.78, black(0)],
    [0.92, black(0.5)],
    [1, black(0.95)],
  ]);
  ctx.fillRect(s.x, cy - R, s.w, 2 * R);
}

/** The faces of a barrel turned to `turn` (in faces), bent round it in thin slices. */
function wrap(ctx: Ctx, s: Span, r: Row, turn: number, faceAt: FaceAt): void {
  const quarter = Math.PI / 2;
  const reach = quarter / r.step + 0.5;
  for (let k = Math.floor(turn + reach); k >= turn - reach; k--) {
    const middle = (turn - k) * r.step;
    const from = Math.max(-quarter, middle - r.step / 2);
    const to = Math.min(quarter, middle + r.step / 2);
    const face = to - from > 0.01 ? faceAt(k) : null;
    if (!face) continue;
    const n = Math.ceil((to - from) / 0.065);
    const tall = ((to - from) / n / r.step) * face.height;
    for (let i = 0; i < n; i++) {
      const [a, b] = [mix(from, to, i / n), mix(from, to, (i + 1) / n)];
      const v = ((a - middle) / r.step + 0.5) * face.height;
      const [y0, y1] = [r.cy + r.R * Math.sin(a), r.cy + r.R * Math.sin(b)];
      // A little of the next slice too, so no seam shows, at the same scale, so no edge steps.
      const more = Math.min(y1 + 0.6, r.cy + r.R) - y0;
      ctx.drawImage(face, 0, v, face.width, (tall * more) / (y1 - y0), s.x, y0, s.w, more);
    }
  }
}

/** A barrel's gold rims and steel shoulders, as shares of its radius. */
const RIM = 0.075;
const SHOULDER = 0.045;
const bandOf = (s: Span, R: number): Span => ({
  x: s.x + (RIM + SHOULDER) * R,
  w: s.w - 2 * (RIM + SHOULDER) * R,
});

/** One barrel, `faceAt` round its enamel; as it spins its faces blur (`blur` 0 to 1) into `streak`. */
function drawDrum(
  ctx: Ctx,
  s: Span,
  r: Row,
  turn: number,
  metal: Metal,
  faceAt: FaceAt,
  blur = 0,
  streak?: Picture,
): void {
  const { cy, R } = r;
  const [rim, big] = [RIM * R, R * 1.05];
  const band = bandOf(s, R);
  const whole = ctx.globalAlpha;
  ctx.fillStyle = cylinder(ctx, METALS.silver, cy, R);
  for (const x of [s.x + rim, band.x + band.w]) ctx.fillRect(x, cy - R, SHOULDER * R, 2 * R);
  ctx.fillStyle = '#0a0a0f';
  ctx.fillRect(band.x, cy - R, band.w, 2 * R);
  if (blur < 1) wrap(ctx, band, r, turn, faceAt);
  if (streak && blur > 0) {
    ctx.globalAlpha = whole * blur;
    ctx.drawImage(streak, band.x, cy - R, band.w, 2 * R);
    ctx.globalAlpha = whole;
  }
  // The enamel turns from the light: dark at its top edge and its foot.
  const shade = [
    [0, 0.98],
    [0.07, 0.8],
    [0.2, 0.3],
    [0.34, 0],
    [0.6, 0.06],
    [0.8, 0.5],
    [0.93, 0.88],
    [1, 0.98],
  ] as const;
  ctx.fillStyle = down(
    ctx,
    cy,
    R,
    shade.map(([at, a]) => [at, black(a)] as const),
  );
  // A pixel more at both ends: nothing of a numeral shines at the very edge.
  ctx.fillRect(band.x, cy - R - 1, band.w, 2 * R + 2);
  ctx.fillStyle = black(0.75);
  for (const x of [band.x - 0.012 * R, band.x + band.w]) ctx.fillRect(x, cy - R, 0.012 * R, 2 * R);
  // Its rims stand a little proud of it, and turn with it.
  ctx.fillStyle = cylinder(ctx, metal, cy, big);
  for (const x of [s.x, s.x + s.w - rim]) ctx.fillRect(x, cy - big, rim, 2 * big);
  if (blur < 0.6)
    for (const x of [s.x, s.x + s.w - rim]) ridges(ctx, { x, w: rim }, cy, big, turn * r.step, r.step / 14);
  for (const x of [s.x, s.x + s.w - rim]) edges(ctx, { x, w: rim }, cy, big);
  ctx.fillStyle = black(0.6);
  for (const x of [s.x, s.x + rim, s.x + s.w - rim, s.x + s.w])
    ctx.fillRect(x - 0.006 * R, cy - big, 0.012 * R, 2 * big);
}

// ---- what is on the enamel -------------------------------------------------------------------------

/** A numeral's place, of the height of its barrel's step. */
const WRITTEN = 0.97;
/** A numeral in ivory enamel with a gold edge, on black; on a wide barrel, a scale at both sides. */
function numeral(f: ShowFrame, text: string, band: Span, r: Row): Picture {
  const ink = f.warn ?? f.color ?? '#fff8e6';
  const metal = metalFor(f);
  const [W, H] = [Math.round(band.w), Math.round(r.R * r.step)];
  return made(`${text}|${String(W)}|${String(H)}|${ink}|${f.font}`, W, H, (ctx) => {
    ctx.fillStyle = '#0a0a0f';
    ctx.fillRect(0, 0, W, H);
    const wide = W > 1.2 * H;
    ctx.fillStyle = metal[1];
    for (let i = 0; i < 10 && wide; i++) {
      const long = W * (i === 5 ? 0.1 : i === 0 ? 0.07 : 0.04);
      const thick = H * (i === 5 ? 0.014 : 0.008);
      for (const x of [W * 0.02, W * 0.98 - long]) ctx.fillRect(x, (H * i) / 10 - thick / 2, long, thick);
    }
    const h = H * WRITTEN;
    const place: Box = { x: -W / 2, y: -h / 2, w: W, h };
    const letter = /\p{L}/u.test(text);
    ctx.font = fontOf(f, h);
    const room = W * (wide ? 0.74 : 0.92);
    const fit = Math.min(1, room / Math.max(1, ctx.measureText(letter ? 'M' : text).width));
    ctx.translate(W / 2, H / 2);
    ctx.scale(fit, letter ? fit : 1);
    // `put` fills, and sets the place of what is written: drawn round with gold there, then filled over it.
    ctx.fillStyle = ink;
    put(ctx, text, place);
    ctx.lineJoin = 'round';
    ctx.lineWidth = H * 0.03;
    ctx.strokeStyle = metal[3];
    ctx.strokeText(text, 0, h * 0.4);
    put(ctx, text, place);
  });
}

/** A lotus or a star with eight points in gold, `S` from its heart to its tips, each leaf half in the light. */
function flower(ctx: Ctx, metal: Metal, lotus: boolean, S: number): void {
  ctx.lineWidth = S * 0.012;
  ctx.strokeStyle = clear(tone(metal[4], -0.4), 0.8);
  /** `n` leaves `long`, the first turned by `off` of a leaf. */
  const leaves = (n: number, off: number, long: number, wide: number, on: string, shade: string) => {
    for (let i = 0; i < 2 * n; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const a = ((Math.floor(i / 2) + off) / n) * TAU - Math.PI / 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      if (lotus) ctx.bezierCurveTo(long * 0.35, side * wide * 1.5, long * 0.8, side * wide, long, 0);
      else ctx.lineTo(long * 0.42, side * wide);
      ctx.lineTo(long, 0);
      ctx.closePath();
      ctx.fillStyle = side * (Math.cos(a) + 0.6 * Math.sin(a)) < 0 ? on : shade;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };
  if (lotus) {
    leaves(12, 0.5, S, S * 0.2, metal[3], metal[4]);
    leaves(12, 0, S * 0.86, S * 0.18, metal[1], metal[3]);
    leaves(8, 0, S * 0.56, S * 0.17, metal[0], metal[1]);
  } else {
    leaves(8, 0.5, S * 0.72, S * 0.16, metal[3], metal[4]);
    leaves(8, 0, S, S * 0.2, metal[0], metal[3]);
  }
  glow(ctx, metal[1], 0, 0, S * 0.24);
}

/** A lotus or a star on sapphire enamel. */
function rosette(metal: Metal, lotus: boolean, band: Span, r: Row): Picture {
  const [W, H] = [Math.round(band.w), Math.round(r.R * r.step)];
  return made(`${lotus ? 'lotus' : 'star'}|${String(W)}|${String(H)}|${metal[1]}`, W, H, (ctx) => {
    const S = Math.min(W, H) * 0.49;
    const sea = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, S * 1.5);
    sea.addColorStop(0, '#2f5fd6');
    sea.addColorStop(0.6, '#16368c');
    sea.addColorStop(1, '#0a1640');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2);
    flower(ctx, metal, lotus, S);
  });
}

/** What a spinning barrel shows: its gold drawn out into lines, the same all the way round, so nothing flickers. */
const streaksOf = (metal: Metal): Picture =>
  made(`streaks|${metal[1]}`, 128, 4, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 128, 0);
    const inks = [
      '#0a1640',
      '#14307e',
      metal[4],
      metal[3],
      metal[1],
      metal[3],
      metal[4],
      '#14307e',
      '#0a1640',
    ];
    inks.forEach((ink, i) => {
      g.addColorStop(i / 8, ink);
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 4);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 2 === 0 ? clear(metal[0], 0.35) : clear(tone(metal[4], -0.5), 0.3);
      ctx.fillRect(128 * chance(i, 1), 0, mix(0.4, 3, chance(i, 3)), 4);
    }
  });
/** Blank enamel, a gold line let in at both ends: for the message that stands there. */
const plainOf = (metal: Metal): Picture =>
  made(`plain|${metal[1]}`, 1024, 4, (ctx) => {
    ctx.fillStyle = '#0c1230';
    ctx.fillRect(0, 0, 1024, 4);
    ctx.fillStyle = metal[3];
    for (const x of [5, 1016]) ctx.fillRect(x, 0, 3, 4);
  });

// ---- the clockwork behind --------------------------------------------------------------------------

/** A wheel of the clockwork, 512 px across, dark bronze: teeth, rim, five spokes and hub. */
const wheelOf = (teeth: number, metal: Metal): Picture =>
  made(`wheel|${String(teeth)}|${metal[1]}`, 512, 512, (ctx) => {
    ctx.translate(256, 256);
    ctx.beginPath();
    const tooth = [
      [224, -0.3],
      [252, -0.15],
      [252, 0.15],
      [224, 0.3],
    ] as const;
    for (let i = 0; i < teeth; i++)
      for (const [r, at] of tooth) {
        const a = ((i + at) / teeth) * TAU;
        ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
    ctx.closePath();
    for (let i = 0; i < 5; i++) {
      const [a, b] = [((i + 0.12) / 5) * TAU, ((i + 0.88) / 5) * TAU];
      ctx.moveTo(178 * Math.cos(a), 178 * Math.sin(a));
      ctx.arc(0, 0, 178, a, b);
      ctx.arc(0, 0, 76, b - 0.14, a + 0.14, true);
      ctx.closePath();
    }
    const body = ctx.createRadialGradient(0, 0, 20, 0, 0, 256);
    for (const [at, by] of [
      [0, -0.1],
      [0.6, -0.62],
      [0.8, -0.25],
      [1, -0.55],
    ] as const)
      body.addColorStop(at, tone(metal[4], by));
    ctx.fillStyle = body;
    ctx.fill('evenodd');
    ctx.lineWidth = 3;
    ctx.strokeStyle = clear(metal[1], 0.5);
    ctx.stroke();
    for (const r of [212, 192, 64, 26]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
    }
  });

/** Beams of light in a round, fading outward. */
const beamsOf = (metal: Metal): Picture =>
  made(`beams|${metal[1]}`, 1024, 1024, (ctx) => {
    ctx.translate(512, 512);
    for (let i = 0; i < 22; i++) {
      const [a, wide] = [(i / 22) * TAU, mix(0.03, 0.1, chance(i, 1))];
      ctx.fillStyle = clear(i % 3 === 0 ? metal[1] : metal[3], mix(0.45, 0.95, chance(i, 2)));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(512 * Math.cos(a - wide), 512 * Math.sin(a - wide));
      ctx.lineTo(512 * Math.cos(a + wide), 512 * Math.sin(a + wide));
      ctx.fill();
    }
    const fade = ctx.createRadialGradient(0, 0, 120, 0, 0, 500);
    fade.addColorStop(0, black(1));
    fade.addColorStop(0.5, black(0.5));
    fade.addColorStop(1, black(0));
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = fade;
    ctx.fillRect(-512, -512, 1024, 1024);
  });
/** A soft shadow under the barrels. */
const shadeOf = (): Picture =>
  made('shade', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 24, 64, 64, 64);
    g.addColorStop(0, black(0.8));
    g.addColorStop(0.6, black(0.4));
    g.addColorStop(1, black(0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

/** Two pairs of wheels, a large and a small in mesh, behind the barrels on both sides; at zero, `won`, beams of light. */
function clockwork(
  ctx: Ctx,
  f: ShowFrame,
  cy: number,
  angle: number,
  metal: Metal,
  warmth: number,
  won: number,
): void {
  const S = Math.min(f.w, f.h);
  const across = f.w > f.h;
  for (const side of [-1, 1]) {
    const x = f.w / 2 + side * (across ? f.w / 2 - 0.33 * S : 0.17 * S);
    const y = cy - side * (across ? 0.15 : 0.6) * S;
    const at = across ? side * 1.37 : Math.PI * (side > 0 ? 0.93 : 1.93);
    for (const large of [false, true]) {
      const r = (large ? 0.274 : 0.137) * S;
      ctx.save();
      ctx.translate(large ? x : x + 0.4 * S * Math.cos(at), large ? y : y + 0.4 * S * Math.sin(at));
      // The small one meets the large one tooth in gap.
      ctx.rotate((large ? side * angle : at * 3 - side * 2 * angle + Math.PI * (1 + 1 / 16)) % TAU);
      ctx.drawImage(wheelOf(large ? 32 : 16, metal), -r, -r, 2 * r, 2 * r);
      ctx.restore();
    }
  }
  // The light stands still while they turn: from the top left, and dark at the foot.
  ctx.globalCompositeOperation = 'source-atop';
  const lit = ctx.createLinearGradient(0.2 * f.w, 0, 0.8 * f.w, f.h);
  lit.addColorStop(0, clear(metal[1], 0.2));
  lit.addColorStop(0.45, clear(metal[1], 0.05));
  lit.addColorStop(0.55, black(0.05));
  lit.addColorStop(1, black(0.6));
  ctx.fillStyle = lit;
  ctx.fillRect(0, 0, f.w, f.h);
  ctx.globalCompositeOperation = 'destination-over';
  if (won > 0) {
    ctx.save();
    ctx.globalAlpha = won;
    ctx.translate(f.w / 2, cy);
    ctx.scale(f.w * 0.6, f.h * 0.6);
    ctx.rotate((f.t / 9000) % TAU);
    ctx.drawImage(beamsOf(metal), -1, -1, 2, 2);
    ctx.restore();
  }
  glow(ctx, metal[3], f.w / 2, cy, 0.62 * S, warmth);
  ctx.globalCompositeOperation = 'source-over';
}

// ---- the movement ----------------------------------------------------------------------------------

/** How far a barrel rolls back before it goes, in faces: it gathers itself. */
const BACK = 0.055;
/** Where a barrel is `ms` after it was let go, from one face (0) to the next (1): past its place, and back. */
function rolled(ms: number, back: number, half: number): number {
  if (ms > 460) return 1;
  const [a, w] = [2.53 / half, Math.PI / half];
  return 1 - (1 + back) * Math.exp(-a * ms) * (Math.cos(w * ms) + (a / w) * Math.sin(w * ms));
}

/** At zero: where a barrel that stops at `stop` (ms past zero) is before and after, in faces from its last. */
function spun(past: number, stop: number): { away: number; speed: number } {
  const s = (stop - past) / 1000;
  if (s > 0) return { away: 5 * s + 8 * s * s, speed: 5 + 16 * s };
  return { away: 0.13 * Math.sin((Math.PI * s) / 0.17) * Math.exp(s / 0.1), speed: 0 };
}

/** A light with a tail running round a barrel, seen where it is in front: `at` its angle. */
function comet(ctx: Ctx, x: number, r: Row, at: number, a: number): void {
  for (let i = 0; i < 30; i++) {
    const back = at - i * 0.034;
    if (Math.cos(back) > 0)
      glow(
        ctx,
        '#ffd77a',
        x,
        r.cy + 1.08 * r.R * Math.sin(back),
        r.R * (0.12 - i * 0.0032),
        0.7 * a * (1 - i / 30),
      );
  }
}

/** A small lotus of light, 128 px. */
const blossomOf = (metal: Metal): Picture =>
  made(`blossom|${metal[1]}`, 128, 128, (ctx) => {
    ctx.translate(64, 64);
    glow(ctx, metal[1], 0, 0, 64, 0.8);
    flower(ctx, metal, true, 44);
    glow(ctx, metal[0], 0, 0, 30);
  });
/** They rain at zero, turning as they fall: those behind the barrels, or those before them. */
function rain(ctx: Ctx, f: ShowFrame, past: number, metal: Metal, before: boolean): void {
  const S = Math.min(f.w, f.h);
  // Nothing falls before the time once it stands there.
  const a = before ? 1 - between(past, 1650, 2000) : 1;
  if (a <= 0) return;
  for (let i = 0; i < 96; i++) {
    const near = chance(i, 1);
    const s = (past - 600 - 1500 * chance(i, 2)) / 1000;
    if (s <= 0 || near > 0.62 !== before) continue;
    const r = S * mix(0.018, 0.055, near * near);
    const y = -r + f.h * (0.35 * s + 0.75 * s * s) * mix(0.75, 1.1, near);
    if (y > f.h + r) continue;
    const x = f.w * chance(i, 3) + S * 0.05 * Math.sin(3 * s + i);
    glow(ctx, metal[1], x, y, 1.7 * r, 0.3 * a);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(TAU * chance(i, 4) + s * mix(-1, 1, chance(i, 5)));
    ctx.scale(Math.max(0.1, Math.abs(Math.cos(s * mix(5, 9, chance(i, 6)) + i))), 1);
    ctx.globalAlpha = a;
    ctx.drawImage(blossomOf(metal), -r, -r, 2 * r, 2 * r);
    ctx.restore();
  }
}

// ---- the show --------------------------------------------------------------------------------------

/** How wide each character's barrel is, as a share of its radius, and the wheels at the row's ends. */
const wideOf = (ch: string): number =>
  /\d/u.test(ch) ? 1.12 : ch === ':' ? 0.42 : ch.trim() === '' ? 0.3 : 0.7;
const END = 0.24;
/** The barrels at both ends of the row at zero, that keep their flowers. */
const FLOWER = 0.96;
/** The angle from numeral to numeral: about five of them round a barrel. */
const STEP = 1.25;
const GREAT_STEP = 1.36;

/** The long reflection of a window in the glass: sharp at its top edge, soft below, gone at its ends. */
const glassOf = (): Picture =>
  made('glass', 512, 64, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, clear('#ffffff', 0));
    g.addColorStop(0.07, clear('#ffffff', 0.62));
    g.addColorStop(0.16, clear('#ffffff', 0.2));
    g.addColorStop(1, clear('#ffffff', 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 64);
    const ends = ctx.createLinearGradient(0, 0, 512, 0);
    ends.addColorStop(0, black(0));
    ends.addColorStop(0.1, black(1));
    ends.addColorStop(0.9, black(1));
    ends.addColorStop(1, black(0));
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = ends;
    ctx.fillRect(0, 0, 512, 64);
  });

/** The whole of what stands in front: axle, end wheels, `drums`, and the glass's long light over them. */
function frameOf(
  ctx: Ctx,
  r: Row,
  from: number,
  to: number,
  angle: number,
  metal: Metal,
  t: number,
  drums: () => void,
): void {
  const { cy, R } = r;
  const end = END * R;
  ctx.drawImage(shadeOf(), from - 0.5 * R, cy - 1.42 * R, to - from + R, 3 * R);
  ctx.fillStyle = cylinder(ctx, METALS.silver, cy, 0.34 * R);
  ctx.fillRect(from - 1.7 * end, cy - 0.34 * R, to - from + 3.4 * end, 0.68 * R);
  drums();
  for (const [x, side] of [
    [from - end, 1],
    [to, -1],
  ] as const) {
    const big = 1.12 * R;
    ctx.fillStyle = cylinder(ctx, metal, cy, big);
    ctx.fillRect(x, cy - big, end, 2 * big);
    ridges(ctx, { x: x + 0.12 * end, w: 0.76 * end }, cy, big, (-3 * angle) % 0.16, 0.16, side * 0.5);
    edges(ctx, { x, w: end }, cy, big);
    ctx.fillStyle = black(0.55);
    for (const edge of [0, 0.12, 0.88, 1])
      ctx.fillRect(x + edge * end - 0.006 * R, cy - big, 0.012 * R, 2 * big);
  }
  // One long light along the glass, and a glint that wanders on it.
  ctx.drawImage(glassOf(), from, cy - 0.74 * R, to - from, 0.36 * R);
  const glint = from + (to - from) * (0.5 + 0.46 * Math.sin(t / 2300));
  glow(ctx, '#fff6dc', glint, cy - 0.7 * R, 0.17 * R, 0.7);
}

/** The numeral `by` places on from `ch` round a barrel of `base`; what is no numeral stands alone on its barrel. */
function beside(ch: string, by: number, base: number): string {
  if (!/^\d$/u.test(ch)) return by === 0 ? ch : '';
  return String((((Number(ch) + by) % base) + base) % base);
}

/** The colon: a narrow drum that never turns, with two lamps in it. */
function hub(ctx: Ctx, s: Span, r: Row, metal: Metal): void {
  const small = 0.86 * r.R;
  ctx.fillStyle = cylinder(ctx, METALS.silver, r.cy, small);
  ctx.fillRect(s.x, r.cy - small, s.w, 2 * small);
  ctx.fillStyle = down(ctx, r.cy, small, [
    [0, '#020203'],
    [0.3, '#1b1a20'],
    [0.6, '#0c0b0f'],
    [1, '#020203'],
  ]);
  ctx.fillRect(s.x + 0.05 * r.R, r.cy - small, s.w - 0.1 * r.R, 2 * small);
  const lamp = [
    [0.115, metal[4]],
    [0.1, metal[1]],
    [0.076, '#fffaf0'],
  ] as const;
  for (const side of [-0.24, 0.24]) {
    const [x, y] = [s.x + s.w / 2, r.cy + side * r.R];
    for (const [size, ink] of lamp) {
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(x, y, size * r.R, 0, TAU);
      ctx.fill();
    }
    glow(ctx, metal[1], x, y, 0.3 * r.R, 0.55);
  }
}

/** A barrel of the time's row: what it shows and showed, how many numerals go round it, and how many stand after it. */
interface Barrel {
  ch: string;
  was: string;
  changed: boolean;
  wide: number;
  base: number;
  after: number;
}
function barrelsOf(f: ShowFrame): Barrel[] {
  const all = cells(f);
  return all.map(({ ch, was, changed }, i) => {
    const after = all.length - 1 - i;
    // The tens of minutes and seconds go to 5.
    return { ch, was, changed, wide: wideOf(ch), base: all[i - 1]?.ch === ':' && after > 0 ? 6 : 10, after };
  });
}

/** A barrel's turn, and its faces for barrels of `size`: all carry over together, with a little play between them. */
function turning(
  f: ShowFrame,
  c: Barrel,
  way: number,
  size: Row,
  back: number,
): { turn: number; faceAt: FaceAt } {
  const band = bandOf({ x: 0, w: c.wide * size.R }, size.R);
  const from = c.changed ? c.was : beside(c.ch, -way, c.base);
  return {
    turn: c.changed ? rolled(Math.max(0, f.since - 14 * c.after), back, 190) : 1,
    faceAt: (k) =>
      numeral(f, k > 0 ? beside(c.ch, way * (k - 1), c.base) : beside(from, way * k, c.base), band, size),
  };
}

/** The row of the time: as large as fits. */
function rowOf(f: ShowFrame): { R: number; places: (Barrel & Span)[] } {
  const chars = barrelsOf(f);
  const across = chars.reduce((sum, c) => sum + c.wide, 0);
  const R = Math.min(f.numbers.h * 0.72, (f.numbers.w * 1.07) / (across + 2 * END));
  let x = f.w / 2 - (across * R) / 2;
  const places = chars.map((c) => {
    const place = { ...c, x, w: c.wide * R };
    x += place.w;
    return place;
  });
  return { R, places };
}
/** Where its time stands. */
export function drumsTime(f: ShowFrame): Cell[] {
  const { R, places } = rowOf(f);
  const h = R * STEP * WRITTEN;
  return places.map((c) => ({ ...c, y: f.numbers.y + (f.numbers.h - h) / 2, h }));
}

export const drums: DrawShow = (ctx, f) => {
  const { left, past, t } = f;
  const metal = metalFor(f);
  const [cx, cy] = [f.w / 2, f.numbers.y + f.numbers.h / 2];
  const { since } = f;
  const runs = Number.isFinite(since);
  const alone = past === null && left !== null && left > 0 && left <= 10_000 ? Math.ceil(left / 1000) : null;
  // The clockwork turns all the time: faster through the last minute, and fastest at zero.
  const late = left === null ? 0 : 60 - Math.min(60, Math.max(0, left) / 1000);
  const angle = t / 2600 + 0.006 * late * late + (past === null ? 0 : 3 * settle(past / 2600));
  const beat = alone === null ? 0 : between(since, 0, 140) * Math.exp(-Math.max(0, since - 140) / 300);
  const won = past === null ? 0 : smooth(between(past, 700, 2600));
  clockwork(ctx, f, cy, angle, metal, 0.24 + 0.003 * late + 0.14 * beat, won);
  if (past !== null) rain(ctx, f, past, metal, false);

  // One great barrel for the last ten seconds, and the first moment of the end.
  const G = Math.min(f.numbers.h * 0.8, (f.w * 0.96) / 2.75);
  const great: Row = { cy, R: G, step: GREAT_STEP };
  const greatSpan: Span = { x: cx - 1.13 * G, w: 2.26 * G };
  /** Its faces, counting down from `first` at 0. */
  const greatAt =
    (first: number): FaceAt =>
    (k) =>
      first - k >= 0 ? numeral(f, String(first - k), bandOf(greatSpan, G), great) : null;
  if (past !== null) {
    jackpot(ctx, f, past, metal, angle, great, greatSpan, greatAt(1));
    if (!f.message) rain(ctx, f, past, metal, true);
    return;
  }

  const { R, places } = rowOf(f);
  const [last, pair] = [places[places.length - 1], places[places.length - 2]];
  if (!last) return;
  const toNext = left === null || left <= 0 || !runs ? Infinity : ((left - 1) % 1000) + 1;
  const gather = -BACK * smooth(between(toNext, 130, 0));
  const back = left === null ? 0 : BACK;
  const drawRow = (g: ShowFrame, wound: number): void => {
    const { R: tall, places: all } = rowOf(g);
    const [from, to] = [all[0], all[all.length - 1]];
    if (!from || !to) return;
    const row: Row = { cy, R: tall, step: STEP };
    frameOf(ctx, row, from.x, to.x + to.w, angle, metal, t, () => {
      for (const c of all) {
        if (c.ch === ':') hub(ctx, c, row, metal);
        if (c.ch === ':' || c.ch.trim() === '') continue;
        const { turn, faceAt } = turning(g, c, left === null ? 1 : -1, row, c.after === 0 ? back : 0);
        drawDrum(ctx, c, row, turn + (c.after === 0 ? wound : 0), metal, faceAt);
      }
    });
  };
  // The great barrel comes over the row, which still stands, and only then grows: nothing goes in a single frame.
  // One of ten seconds or less stands on its great barrel as it is started: no row before it, no number to leave.
  const into = alone === null || left === null ? 0 : alone < 10 || runs ? 10_000 - left : Infinity;
  const opened = smooth(between(into, 0, 340));
  if (opened < 1) {
    ctx.save();
    // It draws in behind the great barrel.
    ctx.translate(cx, 0);
    ctx.scale(1 - 0.35 * opened, 1);
    ctx.translate(-cx, 0);
    drawRow(f, gather);
    if (alone === null && f.was.length > f.text.length && since < 90) {
      // A barrel fewer is another row: the one that stood there goes from before it.
      ctx.globalAlpha = 1 - smooth(since / 90);
      drawRow({ ...f, text: f.was, since: Infinity }, -back);
    }
    ctx.restore();
  }
  if (alone !== null) {
    const from = pair ? { x: pair.x, w: last.x + last.w - pair.x } : greatSpan;
    const span = { x: mix(from.x, greatSpan.x, opened), w: mix(from.w, greatSpan.w, opened) };
    // The weight of it is felt as it comes to its place.
    const thump =
      since > 137 && since < 900 ? Math.exp((137 - since) / 85) * Math.sin((since - 137) / 20) : 0;
    const now: Row = { cy: cy + 0.018 * G * thump, R: mix(R, G, opened), step: GREAT_STEP };
    ctx.globalAlpha = smooth(between(into, 0, 70));
    frameOf(ctx, now, span.x, span.x + span.w, angle, metal, t, () => {
      drawDrum(ctx, span, now, rolled(since, back, 205) + gather, metal, greatAt(alone + 1));
      sweep(ctx, span, now, since / 640);
    });
    ctx.globalAlpha = 1;
  }
};

/** A light sliding over a barrel from its left to its right, `at` 0 to 1. */
function sweep(ctx: Ctx, s: Span, r: Row, at: number): void {
  if (at >= 1) return;
  const [mid, wide] = [mix(s.x - 0.4 * s.w, s.x + 1.4 * s.w, at), 0.3 * s.w];
  const g = ctx.createLinearGradient(mid - wide, 0, mid + wide, 0.35 * r.R);
  g.addColorStop(0, clear('#fff2cf', 0));
  g.addColorStop(0.5, clear('#fff2cf', 0.26 * Math.sin(Math.PI * at)));
  g.addColorStop(1, clear('#fff2cf', 0));
  ctx.fillStyle = g;
  ctx.fillRect(s.x, r.cy - r.R, s.w, 2 * r.R);
}

/**
 * Zero: the great barrel parts into a row that spins up, runs with light, and stops on lotuses and stars. They stand for
 * a moment; then the time rolls on between the two at the ends, and its minus in place of the left one when it counts
 * on. When a message is to stand there, it draws out into one long barrel of plain enamel for it.
 */
function jackpot(
  ctx: Ctx,
  f: ShowFrame,
  past: number,
  metal: Metal,
  angle: number,
  great: Row,
  greatSpan: Span,
  greatAt: FaceAt,
): void {
  const { message } = f;
  // Where no time is to stand, the flowers do.
  const flowers = f.text === '' && !message;
  const minus = f.text.startsWith('-');
  const time = barrelsOf({
    ...f,
    text: (flowers ? '0:00' : f.text).replace('-', ''),
    was: f.was.replace('-', ''),
  });
  const bare = (ch: string, wide: number): Barrel => ({
    ch,
    was: ch,
    changed: false,
    wide,
    base: 10,
    after: 0,
  });
  const ends = f.w > 1.5 * f.h && time.length < 6;
  const long = Math.min(0.3 * f.h, 0.5 * f.w);
  let row = time;
  if (message) row = [bare('', (0.985 * f.w) / long - 2 * END)];
  else if (ends) row = [bare(minus ? '-' : '', FLOWER), ...time, bare('', FLOWER)];
  else if (minus) row = [bare('-', wideOf('-')), ...time];
  // Where no flowers stand at the ends, the minus finds its room as the time goes below zero, a second on.
  const grown = ends ? 1 : smooth(between(past, 1000, 1400));
  const across = (part: number) => row.reduce((sum, c) => sum + c.wide * (c.ch === '-' ? part : 1), 0);
  const fits = (wide: number) => (message ? long : Math.min(0.31 * f.h, (0.93 * f.w) / (wide + 2 * END)));
  const [now, R] = [across(grown), fits(across(grown))];
  const p = smooth(between(past, 40, message ? 340 : 620));
  const r: Row = { cy: message ? mix(great.cy, f.h / 2, p) : great.cy, R: mix(great.R, R, p), step: STEP };
  // Its pictures are made once, for the size it comes to.
  const size: Row = { ...r, R: fits(across(1)) };
  const whole = mix(greatSpan.w, now * R, p);
  const x0 = f.w / 2 - whole / 2;
  const streak = message ? plainOf(metal) : streaksOf(metal);
  const lights: { x: number; stop: number }[] = [];
  let x = x0;
  let right = row.filter((c) => c.ch !== ':').length;
  frameOf(ctx, r, x0, x0 + whole, angle, metal, f.t, () => {
    if (past < 200) drawDrum(ctx, greatSpan, great, 0.00002 * past ** 2, metal, greatAt);
    ctx.globalAlpha = smooth(between(past, 20, 200));
    for (const c of row) {
      const s = { x, w: (c.wide * (c.ch === '-' ? grown : 1) * whole) / now };
      x += s.w;
      if (c.ch === ':') {
        hub(ctx, s, r, metal);
        continue;
      }
      // Counted from the right, so all keep their beat when a minus comes. The seconds roll on last, at two seconds.
      right--;
      const stop = message ? 1150 : 1600 - 200 * right;
      const on = c.ch === '' || flowers ? 0 : past - 2000 + 70 * (right - (ends ? 1 : 0));
      lights.push({ x: s.x, stop });
      if (s.w < 0.3 * r.R) continue;
      const { away, speed } = spun(past, stop);
      const band = bandOf({ x: 0, w: c.wide * size.R }, size.R);
      const lotus = right % 2 === 0;
      const flowerAt = (k: number) =>
        message ? streak : rosette(metal, lotus === (k % 2 === 0), band, size);
      const way = minus ? 1 : -1;
      const set = turning(f, c, way, size, 0);
      if (on < 460) {
        // From its flower over one numeral to its own.
        set.turn = 60 - away + (on > 0 ? 2 * rolled(on, 0, 190) : 0);
        set.faceAt = (k) =>
          k <= 60 || on <= 0 ? flowerAt(k) : numeral(f, beside(c.ch, way * (k - 62), c.base), band, size);
      }
      drawDrum(ctx, s, r, set.turn, metal, set.faceAt, between(speed, 5.4, 9), streak);
      const landed = past - stop;
      const shine = 0.5 * Math.exp(-landed / 420) + 0.14 + 0.07 * Math.sin(f.t / 900 + right);
      if (landed > 0 && !message)
        glow(ctx, metal[1], s.x + s.w / 2, r.cy, 0.75 * r.R, shine * (1 - between(on, 0, 200)));
    }
    ctx.globalAlpha = 1;
    // Once all stand, a light goes over the whole row.
    if (!message) sweep(ctx, { x: x0, w: whole }, r, Math.max(0, past - 2440) / 600);
  });
  lights.push({ x, stop: lights[lights.length - 1]?.stop ?? 0 });
  lights.forEach((l, i) => {
    const a = between(past, 120, 420) * (1 - between(past, l.stop - 80, l.stop + 200));
    if (a > 0) for (const turn of [0, Math.PI]) comet(ctx, l.x, r, past / 62 + 2.1 * i + turn, a);
  });
}

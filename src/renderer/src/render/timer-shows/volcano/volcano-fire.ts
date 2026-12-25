import { END_MS, type ShowFrame } from '../frame';
import { between, chance, light, mix, picture, settle, smooth, unit } from '../kit';
import {
  crest,
  fireIn,
  heatTo,
  molten,
  PUFF,
  puffs,
  PUFFS,
  rough,
  scratch,
  shadeInto,
  spark,
} from '../others/matter';
import { DEEP, MOUTH, type Point, SHAFT, SKY, sky, type Stand, TALL } from './mountain';

/*
 * What burns and flies about the volcano (alpha.31): lava in the shaft and down the slopes, molten rock thrown on true
 * arcs, fire, smoke and embers. Each is worked out from the time alone.
 */

export type Ctx = CanvasRenderingContext2D;
export const FIRE = '#ff8a2a';
/** Molten rock as it cools, from the crater out. */
const COOLING = ['#ffbe5c', '#ffa844', '#ff8728', '#e85f18', '#a03a10'] as const;

/** Up in no time, down slowly: 1 at `peak` ms. */
export const surge = (ms: number, peak: number, fall: number): number =>
  ms < 0 ? 0 : ms < peak ? smooth(ms / peak) : Math.exp(-(ms - peak) / fall);

let open: Path2D | null = null;
/** The lava in the open shaft, up to `level` (0 its foot, 1 the crater's lip), in the mountain's own pixels. */
export function shaft(ctx: Ctx, t: number, level: number, heat: number, pool: number): void {
  const y = mix(TALL, DEEP * 0.5, level);
  const wide = MOUTH * 1.8;
  ctx.save();
  open ??= SHAFT();
  ctx.clip(open);
  const over = ctx.createLinearGradient(0, y - TALL * 0.45, 0, y);
  over.addColorStop(0, 'rgba(255, 110, 24, 0)');
  over.addColorStop(1, `rgba(255, 140, 44, ${String(0.45 + 0.35 * heat)})`);
  ctx.fillStyle = over;
  ctx.fillRect(-wide, y - TALL * 0.45, 2 * wide, TALL * 0.46);
  const top = new Path2D();
  top.moveTo(-wide, TALL);
  for (let k = 0; k <= 24; k++) {
    const x = (k / 24) * 2 - 1;
    top.lineTo(x * wide, y + TALL * 0.009 * (Math.sin(x * 9 + t / 420) + Math.sin(x * 17 - t / 290)));
  }
  top.lineTo(wide, TALL);
  ctx.fillStyle = molten(ctx, TALL * 0.62, 0, -t * TALL * 0.00007);
  ctx.fill(top);
  // A second flow over the first, slower and wider: it never looks the same twice.
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = molten(ctx, TALL * 0.95, Math.sin(t / 2600) * TALL * 0.05, -t * TALL * 0.00016);
  ctx.fill(top);
  ctx.globalAlpha = 1 - 0.75 * pool;
  ctx.globalCompositeOperation = 'source-over';
  const hot = ctx.createLinearGradient(0, y, 0, y + TALL * 0.3);
  hot.addColorStop(0, 'rgba(255, 238, 190, 0.95)');
  hot.addColorStop(0.1, 'rgba(255, 186, 84, 0.75)');
  hot.addColorStop(1, 'rgba(255, 130, 30, 0)');
  ctx.fillStyle = hot;
  ctx.fill(top);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const run = t / 2600 + i / 12;
    const n = Math.floor(run) * 12 + i;
    const p = run % 1;
    const by = mix(TALL, y, p);
    const bx = MOUTH * ((chance(n, 41) - 0.5) * mix(1.6, 0.4, p * level) + Math.sin(p * 9 + n) * 0.04);
    const r = MOUTH * (0.06 + 0.11 * chance(n, 42));
    ctx.globalAlpha = smooth(unit(p * 4)) * 0.8;
    ctx.drawImage(spark('#ffb04a'), bx - r, by - r, 2 * r, 2 * r);
  }
  ctx.restore();
}

/** Lava running down one of the mountain's ways as far as `far`, `wide` at its broadest, in the mountain's own pixels. */
export function stream(ctx: Ctx, way: Point[], far: number, wide: number, t: number, a: number): void {
  if (far <= 0.02) return;
  const upTo = far * (way.length - 1);
  const left: Point[] = [];
  const right: Point[] = [];
  const line = new Path2D();
  for (let k = 0; k <= Math.ceil(upTo); k++) {
    const p = Math.min(k, upTo);
    const from = way[Math.floor(p)] ?? [0, 0];
    const to = way[Math.min(way.length - 1, Math.floor(p) + 1)] ?? from;
    const [x, y] = [mix(from[0], to[0], p % 1), mix(from[1], to[1], p % 1)];
    const s = p / (way.length - 1);
    const end = Math.sqrt(unit((upTo - p) / 2.2));
    const half =
      (wide / 2) * (0.45 + 0.9 * s) * (0.8 + 0.4 * Math.sin(p * 1.3 + way.length)) * mix(0.25, 1, end);
    left.push([x - half, y]);
    right.unshift([x + half, y + half * 0.3]);
    line.lineTo(x, y);
  }
  const shape = new Path2D();
  for (const [x, y] of [...left, ...right]) shape.lineTo(x, y);
  shape.closePath();
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.15 * a;
  for (const [i, [x, y]] of left.entries())
    if (i % 2 === 0) {
      const r = wide * 2.4;
      ctx.drawImage(light('#ff6a14'), x + wide / 2 - r, y - r, 2 * r, 2 * r);
    }
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = molten(ctx, TALL * 0.34, 0, t * TALL * 0.00022);
  ctx.fill(shape);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(255, 170, 70, 0.4)';
  ctx.lineWidth = wide * 0.5;
  ctx.stroke(line);
  ctx.restore();
}

/** A drop of molten rock flying to the right, its tail thinning out behind it: one for each step of its cooling. */
const DROP = { w: 64, h: 20, head: 52 };
const drops = (): HTMLCanvasElement =>
  picture('volcano drops', DROP.w, DROP.h * COOLING.length, (ctx) => {
    const inks = COOLING.map((colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)));
    shadeInto(ctx, (x, row, out) => {
      const y = row % DROP.h;
      const back = x < DROP.head;
      const s = back ? (DROP.head - x) / DROP.head : (x - DROP.head) / 11;
      const across = Math.abs(y - 9.5) / (back ? 0.9 + 4.9 * (1 - s) ** 2.4 : 5.8);
      const core = back ? Math.exp(-(across ** 2)) * (1 - s) ** 1.4 : Math.exp(-(across ** 2) - s * s * 2.2);
      const hot = unit((core - 0.62) * 2.4);
      const ink = inks[Math.floor(row / DROP.h)];
      for (let i = 0; i < 3; i++) out[i] = mix(ink?.[i] ?? 0, [255, 240, 196][i] ?? 0, hot);
      out[3] = 255 * unit(core * 2.3 - 0.08);
    });
  });

/** Rocks as they fly: dark crust, the fire still in their cracks. */
const lumps = (): HTMLCanvasElement =>
  picture('volcano rocks', 120, 40, (ctx) => {
    shadeInto(ctx, (x, y, out) => {
      const k = Math.floor(x / 40);
      const [u, v] = [((x % 40) - 19.5) / 19.5, (y - 19.5) / 19.5];
      const way = Math.atan2(v, u);
      const edge = 0.66 + 0.5 * (rough(Math.cos(way) * 1.6 + 9 * k + 4, Math.sin(way) * 1.6 + 4, 2) - 0.5);
      const crack = crest(rough(u * 1.7 + 30 * k + 3, v * 1.7 + 8, 3)) ** 7;
      heatTo(
        out,
        0.06 + 0.85 * crack + 0.25 * unit(0.4 - u * 0.6 - v * 0.6) * rough(u * 6 + 9, v * 6 + 9, 2),
      );
      out[3] = 255 * unit((edge - Math.hypot(u, v)) * 9);
    });
  });

interface Throw {
  /** How many drops, over how long they leave (ms), how high the highest goes and how far out they lean. */
  many: number;
  over: number;
  high: number;
  lean: number;
  /** The least they lean, so that they go past the numbers and not through them. */
  apart: number;
  size: number;
  salt: number;
  /** Rocks, tumbling at the head of their fire. */
  rocks?: boolean;
  /** How much of it is seen: 1 but while it goes. */
  seen?: number;
}
/** Molten rock thrown `age` ms ago, on true arcs: every drop goes up as fast as it must, and falls as everything falls. */
export function thrown(ctx: Ctx, m: Stand, h: number, age: number, how: Throw): void {
  const looks = drops();
  const { seen = 1 } = how;
  if (seen <= 0) return;
  // How quickly things fall: slower than by one's feet, so that it is large and far away.
  const g = (h * 1.15) / 1e6;
  ctx.save();
  for (let i = 0; i < how.many; i++) {
    const n = i + how.salt * 1000;
    const a = age - how.over * chance(n, 1) ** 1.3;
    if (a <= 0) continue;
    const up = Math.sqrt(2 * g * how.high * (0.16 + 0.84 * chance(n, 2) ** 0.9));
    const side = i % 2 ? 1 : -1;
    const out = side * up * (how.apart + (how.lean - how.apart) * chance(n, 3) ** 1.3);
    const life = (2 * up) / g + 300 * chance(n, 4);
    if (a > life) continue;
    const x = m.x + side * chance(n, 5) * m.mouth * 0.55 + out * a;
    const y = m.lip - up * a + (g * a * a) / 2;
    const down = g * a - up;
    const cooled = a / life;
    const look = Math.min(4, Math.floor(cooled * 4.2 + chance(n, 8) * 0.9));
    const r = how.size * (0.4 + 1.2 * chance(n, 7) ** 3) * (1 - 0.4 * cooled);
    const speed = Math.hypot(out, down);
    // As long as the way it made in the last tenth of a second or so, and never longer than all of it.
    const long = Math.max(r * 6.5, speed * Math.min(a, 56 + 60 * chance(n, 6)));
    const [c, s] = [out / speed, down / speed];
    ctx.setTransform((c * long) / DROP.head, (s * long) / DROP.head, (-s * r) / 5, (c * r) / 5, x, y);
    // Fainter where a label stands, over the numbers and in the middle.
    const aside = Math.max(between(y / h, 0.16, 0.25), between(Math.abs(x - m.x) / h, 0.42, 0.64));
    ctx.globalAlpha = seen * mix(0.22, 1, smooth(aside)) * unit((1 - cooled) * 4);
    ctx.drawImage(looks, 0, look * DROP.h, DROP.w, DROP.h, -DROP.head, -10, DROP.w, DROP.h);
    if (!how.rocks) continue;
    const turn = (chance(n, 9) - 0.5) * a * 0.02;
    const [rc, rs] = [Math.cos(turn) * (r / 14), Math.sin(turn) * (r / 14)];
    ctx.setTransform(rc, rs, -rs, rc, x, y);
    ctx.drawImage(lumps(), (n % 3) * 40, 0, 40, 40, -20, -20, 40, 40);
  }
  ctx.restore();
}

/** Fire's shape as it stands on the crater, torn at its edges and its top. */
const tongue = (): HTMLCanvasElement =>
  picture('volcano fire', 80, 128, (ctx, w, h) => {
    shadeInto(ctx, (x, y, out) => {
      const v = 1 - y / h;
      const u = ((x + 0.5) / w) * 2 - 1;
      const torn = (rough(x / 9 + 3, y / 14, 4) - 0.5) * (0.35 + 1.5 * v);
      const inside = smooth(unit((1 - Math.abs(u) / (0.3 + 0.62 * v ** 0.8) + torn) * 1.7));
      out[3] = 255 * inside * (1 - v) ** 0.75 * smooth(unit((1 - Math.abs(u)) * 4));
    });
  });
/** Fire standing on the crater, `high` px, in the small picture of the air. */
function flame(on: Ctx, m: Stand, x0: number, t: number, high: number, a: number): void {
  if (high < 4 || a <= 0.02) return;
  const fire = fireIn(tongue(), t, ['#ffe0a8', '#ffa450', '#f07c30', '#e85a18']);
  if (!fire) return;
  const wide = m.mouth * 1.5 + high * 0.55;
  on.setTransform(1, 0, 0, 1, 0, 0);
  on.globalAlpha = unit(a);
  on.drawImage(
    fire,
    (m.x - wide / 2 - x0) / SMALL,
    (m.lip - high) / SMALL,
    wide / SMALL,
    (high + m.deep * 0.5) / SMALL,
  );
}

/** What moves softly, smoke and light in the sky, is drawn this many times smaller. */
const SMALL = 5;
/**
 * Lays one of the sky's three pictures (night, fire, gold), its lip at the mountain's, over all of a width. The night's
 * and the fire's last row goes on to the picture's foot, for a lip that stands high leaves a gap between it and the far
 * ridges: from that row's middle on, past which the next picture's first row would show in it.
 */
export function laySky(ctx: Ctx, m: Stand, w: number, scale: number, which: number, by = 0): void {
  const down = (m.lip * scale) / SKY.lip;
  const across = Math.max(down, w / SKY.w);
  const x = m.x * scale - (SKY.w * across) / 2 + by;
  const end = Math.floor((SKY.h - 0.5) * down);
  ctx.drawImage(sky(), 0, which * SKY.h, SKY.w, end / down, x, 0, SKY.w * across, end);
  const rest = (m.lip + m.tall) * scale - end;
  // Not the gold's, of which only the wave is seen: another picture laid there would clear it ('source-in').
  if (rest > 0 && which < 2)
    ctx.drawImage(sky(), 0, (which + 1) * SKY.h - 1, SKY.w, 1, x, end, SKY.w * across, rest);
}

/**
 * Smoke that leaves the crater all the time; at zero, `past` ms ago, the eruption's great column with it, and a slow wave
 * of light that goes out over the clouds. Drawn small, and laid on once, large.
 */
export function smoke(
  ctx: Ctx,
  f: ShowFrame,
  m: Stand,
  heat: number,
  kick: number,
  past: number | null,
): void {
  const great = past !== null && past < END_MS ? past : null;
  const x0 = great === null ? m.x - m.mouth * 1.7 : 0;
  const x1 = great === null ? m.x + m.mouth * 2.4 + f.w * 0.06 : f.w;
  const [aw, ah] = [Math.ceil((x1 - x0) / SMALL), Math.ceil((m.lip + m.deep * 0.6) / SMALL)];
  if (great !== null && great < 2800) {
    // The wave: a ring that grows, of the clouds in gold.
    const wave = scratch('wave', aw, ah);
    const p = great / 2800;
    const [cx, cy, far] = [m.x / SMALL, m.lip / SMALL, (f.w / SMALL) * (0.04 + 0.62 * settle(p))];
    if (wave) {
      const g = wave.createRadialGradient(cx, cy, far * 0.3, cx, cy, far);
      g.addColorStop(0, 'rgba(0, 0, 0, 0.12)');
      g.addColorStop(0.72, 'rgba(0, 0, 0, 1)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      wave.fillStyle = g;
      wave.globalAlpha = smooth(unit(p * 6)) * (1 - p) ** 1.3 * 0.85;
      wave.fillRect(0, 0, aw, ah);
      wave.globalCompositeOperation = 'source-in';
      wave.globalAlpha = 1;
      laySky(wave, m, aw, 1 / SMALL, 2);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(wave.canvas, 0, 0, aw * SMALL, ah * SMALL);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  const on = scratch('air', aw, ah);
  if (!on) return;
  const dark = puffs('#7d8298', '#34343f', -1);
  const lit = puffs('#ffa648', '#7a3110', 1);
  const puff = (n: number, x: number, y: number, r: number, turn: number, a: number, warm: number): void => {
    const [c, s] = [(Math.cos(turn) * r) / (PUFF / 2) / SMALL, (Math.sin(turn) * r) / (PUFF / 2) / SMALL];
    on.setTransform(c, s, -s, c, (x - x0) / SMALL, y / SMALL);
    const which = Math.floor(chance(n, 13) * PUFFS) * PUFF;
    on.globalAlpha = a;
    on.drawImage(dark, which, 0, PUFF, PUFF, -PUFF / 2, -PUFF / 2, PUFF, PUFF);
    on.globalAlpha = a * unit(warm);
    if (warm > 0.03) on.drawImage(lit, which, 0, PUFF, PUFF, -PUFF / 2, -PUFF / 2, PUFF, PUFF);
  };
  for (let i = 0; i < 18; i++) {
    const run = f.t / 9500 + i / 18;
    const n = Math.floor(run) * 18 + i;
    const p = run % 1;
    const side = chance(n, 11) - 0.5;
    const x = m.x + side * m.mouth * 0.7 + f.w * 0.05 * p ** 1.7 + Math.sin(p * 6 + n) * m.mouth * 0.24;
    const a = smooth(unit(p * 6)) * (1 - p) ** 1.1 * 0.62;
    puff(
      n,
      x,
      m.lip * (1 - p ** 0.9 * 0.98),
      m.mouth * (0.34 + 1.5 * p),
      side * 1.4 + p * side * 2,
      a,
      heat * 1.3 * Math.exp(-p * 3.6),
    );
  }
  if (great !== null)
    for (let i = 0; i < 40; i++) {
      const run = (great - i * 44) / 3000;
      if (run <= 0 || run >= 1) continue;
      const side = chance(i, 14) - 0.5;
      const rise = settle(run * 1.2);
      const x = m.x + side * m.mouth * (0.8 + 7 * rise ** 1.5);
      const y = m.lip - rise * m.lip * (0.55 + 0.6 * chance(i, 12));
      const a = smooth(unit(run * 9)) * (1 - run) ** 1.1 * (1 - smooth(between(great, 2300, END_MS)));
      puff(
        i,
        x,
        y,
        m.mouth * (0.5 + 2.1 * rise),
        side * 2 + run * side * 3,
        a,
        (0.3 + heat) * Math.exp(-run * 2),
      );
    }
  if (kick > 0) flame(on, m, x0, f.t, m.lip * 0.5 * kick, 0.9 * kick);
  if (great !== null) {
    // Behind a message it stays low, so that the message is read.
    const up = surge(great, 480, 900);
    flame(on, m, x0, f.t, m.lip * (f.message ? 0.35 : 0.98) * up, 1.1 * up);
  }
  ctx.drawImage(on.canvas, x0, 0, aw * SMALL, ah * SMALL);
}

/** Embers on the warm air over the crater, all the time; and after the end, falling over the whole sky like gold rain. */
export function embers(ctx: Ctx, f: ShowFrame, m: Stand, share: number, past: number | null): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const u = m.tall / 340;
  for (let i = 0; i < 44 * share; i++) {
    const run = f.t / (4200 + 2600 * chance(i, 20)) + chance(i, 21);
    const n = Math.floor(run) * 50 + i;
    const p = run % 1;
    const x = m.x + (chance(n, 22) - 0.5) * m.mouth * mix(1.2, 7, p) + Math.sin(p * 11 + n) * m.mouth * 0.14;
    const y = m.lip + m.deep * 0.3 - p ** 0.85 * m.lip * (0.45 + 0.5 * chance(n, 23));
    const a = smooth(unit(p * 9)) * (1 - p) * (0.75 + 0.25 * Math.sin(f.t / 130 + n));
    const r = u * (4 + 8 * chance(n, 24) ** 2);
    ctx.globalAlpha = a;
    ctx.drawImage(spark(i % 3 ? FIRE : '#ffb84d'), x - r, y - r, 2 * r, 2 * r);
  }
  if (past !== null)
    for (let i = 0; i < 170; i++) {
      const fall = 5200 + 4200 * chance(i, 25);
      const run = f.t / fall + chance(i, 26);
      const n = Math.floor(run) * 170 + i;
      const p = run % 1;
      const x = f.w * (0.06 + 0.88 * chance(n, 27)) + Math.sin(p * 8 + n) * f.w * 0.012;
      const y = f.h * (-0.05 + 1.02 * p);
      const a =
        smooth(between(past, 900 + 900 * chance(i, 28), 2300 + 700 * chance(i, 28))) *
        smooth(unit((1 - p) * 5));
      const r = u * (3.5 + 9 * chance(n, 29) ** 3);
      ctx.globalAlpha = a * (0.65 + 0.35 * Math.sin(f.t / 240 + n * 2));
      ctx.drawImage(spark('#ffb03c'), x - r, y - r * 2.6, 2 * r, 5.2 * r);
    }
  ctx.restore();
}

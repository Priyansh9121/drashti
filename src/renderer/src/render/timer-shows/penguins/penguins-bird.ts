import { art } from '../art';
import { mix, picture, unit } from '../kit';
import { type Marks, type Part, PARTS, UNIT, VIEWS } from './penguins-sheet';
import crew from '../rendered-pictures/penguins/crew.webp';
import hill from '../rendered-pictures/penguins/hill.webp';
import water from '../rendered-pictures/penguins/water.webp';

/*
 * One penguin (alpha.31), laid together in each frame from parts rendered in Blender: its body as it is seen from this
 * side or that, wings that turn about its shoulders, feet, a beak that opens, what it wears; and its eyes, which are
 * drawn here, for they do most of the acting.
 */

export type Ctx = CanvasRenderingContext2D;
export const ART = art('penguins', { crew, hill, water });

export type Wear = 'scarf' | 'ring' | 'cap' | 'hat' | 'bow' | 'glasses' | 'great';
export interface Bird {
  /** Where it stands on the canvas, and how large it is: pixels for one of its own units, about its height. */
  x: number;
  y: number;
  size: number;
  /** Which way it is turned: 0 to the hall, 90 to the right, 180 away. Or it lies, its way to the right. */
  yaw?: number;
  lies?: 'belly' | 'back';
  /** Seen in a mirror. */
  flip?: boolean;
  /** Turned about its feet; lying, about its middle. */
  turn?: number;
  /** Above 0 pressed flat, below 0 drawn long. */
  squash?: number;
  wide?: number;
  /** Each wing, left and right as we see them from the front: 0 hangs, 1.5 straight out, 2.8 up. */
  wings?: readonly [number, number];
  /** How far they swing forward. */
  swing?: number;
  /** Where it looks: right and up, 0, 0 is at the hall. Straight ahead when not told. */
  look?: readonly [number, number];
  /** Its lids: 0 open, 1 shut; `glad` shuts them from below; `worry` lifts them in the middle. */
  lids?: number;
  glad?: number;
  worry?: number;
  /** How large its pupils are. */
  pupil?: number;
  open?: boolean;
  /** Each foot, lifted; `out` for feet stuck out before it, sitting. */
  feet?: readonly [number, number];
  out?: number;
  wears?: readonly Wear[];
  /** The scarf's ends in the wind: 0 hanging, 1 flying. */
  wind?: number;
  chick?: boolean;
  /** Asleep: a bubble at its beak, this large. */
  bubble?: number;
  /** How far its glasses are still above its eyes. */
  above?: number;
  t?: number;
}

const scaled = [0.25, 0.36, 0.5, 0.72, 1] as const;
/** The sheet at about the size it is drawn at: so nothing swims as it moves, and a page without a chip reads less. */
function sheetAt(scale: number): HTMLCanvasElement {
  const at = scaled.find((s) => s >= scale * 0.92) ?? 1;
  const { width, height } = ART.crew;
  return picture(`penguins ${String(at)} ${String(width)}`, width * at, height * at, (ctx, w, h) => {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(ART.crew, 0, 0, w, h);
  });
}

const partOf = (name: string): Part => PARTS[name] ?? [0, 0, 1, 1, 0, 0];
/** A part in its place: its own nought at `x`, `y` in units, up is above nought. */
function lay(ctx: Ctx, from: HTMLCanvasElement, name: string, x = 0, y = 0): void {
  const [sx, sy, w, h, ox, oy] = partOf(name);
  const k = from.width / ART.crew.width;
  ctx.drawImage(from, sx * k, sy * k, w * k, h * k, x - ox / UNIT, -y - oy / UNIT, w / UNIT, h / UNIT);
}

/** The nearest way a body was rendered. */
function viewOf(yaw: number, chick: boolean): [string, number] {
  const y = ((((yaw + 180) % 360) + 360) % 360) - 180;
  const ways = chick
    ? [0, 25, 55, 90, -25, -55, -90]
    : [0, 22, 45, 68, 90, 130, 180, -22, -45, -68, -90, -130];
  let best = 0;
  let near = 999;
  for (const way of ways) {
    const off = Math.min(Math.abs(way - y), 360 - Math.abs(way - y));
    if (off < near) [best, near] = [way, off];
  }
  return [`${chick ? 'c' : 'y'}${String(best)}`, best];
}

/** An eyelid, lit as the hood is: from the upper left. */
const lidOf = (chick: boolean): HTMLCanvasElement =>
  picture(`penguins lid ${String(chick)}`, 96, 96, (ctx) => {
    const g = ctx.createRadialGradient(36, 28, 4, 48, 48, 50);
    (chick ? ['#e6ecf5', '#bcc7d8', '#8794ab'] : ['#5f86ea', '#2d50b8', '#19348c']).forEach((ink, i) => {
      g.addColorStop([0, 0.5, 1][i] ?? 1, ink);
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
  });

const NIGHT = '#0b1230';
const EYE = 0.098;
function eyes(ctx: Ctx, b: Bird, m: Marks): void {
  const [fx, fy, fz] = m.face;
  const lids = b.lids ?? 0;
  const glad = b.glad ?? 0;
  const worry = b.worry ?? 0;
  const size = b.pupil ?? 1;
  // Towards what it looks at, but never further round than an eye can turn.
  let [gx, gy] = b.look ?? [fx, fy + 0.04];
  const far = Math.hypot(gx - fx, gy - fy);
  const most = 0.62;
  if (far > most) [gx, gy] = [fx + ((gx - fx) / far) * most, fy + ((gy - fy) / far) * most];
  const long = Math.hypot(gx, gy);
  if (long > 0.93) [gx, gy] = [(gx / long) * 0.93, (gy / long) * 0.93];
  const gz = Math.sqrt(Math.max(0.1, 1 - gx * gx - gy * gy));
  const turn = Math.atan2(-gy, gx);
  m.eyes.forEach(([x, up, near], i) => {
    // The eye on the far side of its head.
    if (fz < 0.42 && near < (m.eyes[1 - i]?.[2] ?? 0)) return;
    if (fz < -0.05) return;
    const [rx, ry] = [EYE * 0.98, EYE * 1.06];
    const cx = x + gx * rx * 0.62;
    const cy = -up - gy * ry * 0.62;
    const r = EYE * 0.56 * size;
    const shut = lids > 0.02 || glad > 0.02;
    if (shut) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, -up, rx * mix(0.86, 1.03, Math.abs(fz)), ry * 1.03, 0, 0, 7);
      ctx.clip();
    }
    ctx.fillStyle = NIGHT;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * Math.max(0.42, gz), r * 1.06, turn, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - r * 0.3 * gz, cy - r * 0.38, r * 0.32, 0, 7);
    ctx.moveTo(cx + r * 0.42, cy + r * 0.36);
    ctx.arc(cx + r * 0.3 * gz, cy + r * 0.36, r * 0.14, 0, 7);
    ctx.fill();
    if (!shut) return;
    const side = x < (m.eyes[1 - i]?.[0] ?? 0) ? -1 : 1;
    // The upper lid is the hood's own colour and round as the eye; when it is all but shut the lower one meets it.
    if (lids > 0.02) {
      ctx.save();
      ctx.translate(x, -up);
      ctx.rotate(side * worry * 0.42);
      const edge = mix(-1.1, 0.42, lids) * ry;
      const sag = 0.34 * lids * ry;
      const lid = lidOf(b.chick === true);
      const half = (path: () => void): void => {
        ctx.save();
        ctx.beginPath();
        path();
        ctx.clip();
        ctx.drawImage(lid, -rx * 1.1, -ry * 1.1, rx * 2.2, ry * 2.2);
        ctx.restore();
      };
      half(() => {
        ctx.moveTo(-rx * 1.5, -ry * 2);
        ctx.lineTo(-rx * 1.5, edge - sag * 0.6);
        ctx.quadraticCurveTo(0, edge + sag * 1.6, rx * 1.5, edge - sag * 0.6);
        ctx.lineTo(rx * 1.5, -ry * 2);
      });
      const meets = unit((lids - 0.55) / 0.4);
      if (meets > 0)
        half(() => {
          const low = mix(1.15 * ry, edge, meets);
          ctx.moveTo(-rx * 1.5, ry * 2);
          ctx.lineTo(-rx * 1.5, low - sag * 0.6);
          ctx.quadraticCurveTo(0, low + sag * 1.6, rx * 1.5, low - sag * 0.6);
          ctx.lineTo(rx * 1.5, ry * 2);
        });
      ctx.strokeStyle = b.chick ? '#4a5670' : '#0d1f5c';
      ctx.lineWidth = EYE * mix(0.12, 0.2, lids);
      ctx.beginPath();
      ctx.moveTo(-rx * 1.5, edge - sag * 0.6);
      ctx.quadraticCurveTo(0, edge + sag * 1.6, rx * 1.5, edge - sag * 0.6);
      ctx.stroke();
      ctx.restore();
    }
    if (glad > 0.02) {
      ctx.fillStyle = '#eef3ff';
      ctx.beginPath();
      ctx.ellipse(x, -up + ry * mix(2.6, 1.02, glad), rx * 1.5, ry * 1.5, 0, 0, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60, 86, 150, 0.55)';
      ctx.lineWidth = EYE * 0.1;
      ctx.stroke();
    }
    ctx.restore();
  });
}

/** A wing from its shoulder: the way it hangs, worked out in space. */
function wing(ctx: Ctx, from: HTMLCanvasElement, b: Bird, m: Marks, i: 0 | 1, yaw: number): void {
  const at = m.wings[i];
  const a = b.wings?.[i] ?? 0.12;
  const e = i === 0 ? -1 : 1;
  const s = b.swing ?? 0;
  const [dx, dy, dz] = [e * Math.sin(a), -Math.cos(a) * Math.sin(s), -Math.cos(a) * Math.cos(s)];
  let x: number;
  let up: number;
  if (b.lies) {
    // Lying down: back along its body, and out from it.
    x = -Math.cos(a) * (b.lies === 'belly' ? 1 : 0.7);
    up = Math.sin(a) * (b.lies === 'belly' ? 0.9 : 1);
  } else {
    const q = (yaw * Math.PI) / 180;
    x = dx * Math.cos(q) - dy * Math.sin(q);
    up = dz * 0.988 + (dx * Math.sin(q) + dy * Math.cos(q)) * 0.156;
  }
  const long = Math.max(0.5, Math.hypot(x, up));
  ctx.save();
  ctx.translate(at[0], -at[1]);
  ctx.rotate(Math.atan2(-x, -up));
  ctx.scale(e * (b.chick ? 0.82 : 1), long * (b.chick ? 0.72 : 1));
  lay(ctx, from, b.chick ? 'cwing' : a > 1.5 && Math.abs(yaw) < 80 && !b.lies ? 'palm' : 'wing');
  ctx.restore();
}

/** A scarf's two ends, waving behind it. */
function ends(ctx: Ctx, m: Marks, wind: number, t: number, way: number): void {
  const [x, up] = m.neck;
  for (const k of [1, 0]) {
    const long = 0.5 - 0.09 * k;
    const line = (off: number, j: number): [number, number] => {
      const p = j / 10;
      const wave =
        Math.sin(p * 5.5 - t / 75 + k * 0.9) * 0.055 * p * wind + Math.sin(p * 3 - t / 420) * 0.012;
      const lx = x + way * (0.17 + p * long * (0.16 + 0.84 * wind));
      const ly = -up + 0.03 + k * 0.05 + p * long * (0.8 * (1 - wind) + 0.06) + wave;
      return [lx + off * 0.4 * (1 - wind), ly + off * (0.35 + 0.65 * wind)];
    };
    for (let j = 0; j < 10; j++) {
      ctx.fillStyle = j % 4 === 3 ? '#fff8ea' : k === 1 ? '#d98e12' : '#fdb728';
      ctx.beginPath();
      ctx.moveTo(...line(-0.048, j));
      ctx.lineTo(...line(-0.05, j + 1.12));
      ctx.lineTo(...line(0.05, j + 1.12));
      ctx.lineTo(...line(0.048, j));
      ctx.fill();
    }
  }
}

/** The scarf itself, round its neck: as it goes round to the front it hangs a little. */
function scarf(ctx: Ctx, m: Marks, lies: Bird['lies']): void {
  const [x, up] = m.neck;
  ctx.save();
  ctx.translate(x, -up);
  // Lying, its neck goes across.
  if (lies) ctx.rotate(lies === 'belly' ? 1.02 : -0.95);
  const [half, sag, thick] = [0.292, 0.075, 0.052];
  const y = (at: number): number => sag * Math.sqrt(Math.max(0, 1 - at * at));
  const band = (from: number, to: number, ink: string): void => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const at = mix(from, to, i / 8);
      ctx.lineTo(at * half, y(at) - thick * (0.75 + 0.25 * Math.sqrt(Math.max(0, 1 - at * at))));
    }
    for (let i = 8; i >= 0; i--) {
      const at = mix(from, to, i / 8);
      ctx.lineTo(at * half, y(at) + thick * (0.75 + 0.25 * Math.sqrt(Math.max(0, 1 - at * at))));
    }
    ctx.fill();
  };
  const ink = ctx.createLinearGradient(0, -thick, 0, sag + thick);
  ink.addColorStop(0, '#ffd763');
  ink.addColorStop(0.55, '#fdb728');
  ink.addColorStop(1, '#c97d0c');
  band(-1, 1, '#fdb728');
  ctx.fillStyle = ink;
  ctx.fill();
  for (const at of [-0.8, -0.34, 0.18, 0.66]) band(at - 0.07, at + 0.07, '#fff6df');
  ctx.restore();
}

export function drawBird(ctx: Ctx, b: Bird): void {
  const chick = b.chick === true;
  const [name, yaw] = b.lies ? [b.lies, 58] : viewOf(b.yaw ?? 0, chick);
  const m = VIEWS[name];
  if (!m) return;
  const from = sheetAt(b.size / UNIT);
  const has = (w: Wear): boolean => b.wears?.includes(w) === true;
  const sq = b.squash ?? 0;
  ctx.save();
  ctx.translate(b.x, b.y);
  if (b.turn) {
    if (b.lies) ctx.translate(0, -0.3 * b.size);
    ctx.rotate(b.turn);
    if (b.lies) ctx.translate(0, 0.3 * b.size);
  }
  ctx.scale(b.size * (b.flip ? -1 : 1) * (b.wide ?? 1) * (1 + 0.62 * sq), b.size * (1 - sq));
  const back = (i: 0 | 1): boolean => m.wings[i][2] < -0.03 && !b.lies;
  const feet = (): void => {
    if (Math.abs(yaw) > 175) return;
    if (b.lies) {
      // Trailing behind it; or, on its back, going on before it.
      for (const [x, up] of m.feet) {
        ctx.save();
        ctx.translate(x, -up);
        ctx.rotate(b.lies === 'belly' ? 2.3 : -0.9);
        lay(ctx, from, 'foot75');
        ctx.restore();
      }
      return;
    }
    m.feet.forEach(([x, up], i) => {
      const lift = b.feet?.[i] ?? 0;
      const way = yaw < 0 ? -1 : 1;
      const which = Math.abs(yaw) < 20 ? 'foot0' : Math.abs(yaw) < 60 ? 'foot40' : 'foot75';
      ctx.save();
      const out = b.out ?? 0;
      ctx.translate(x * (chick ? 0.9 : 1) + way * out * 0.2, -up - lift - out * 0.1);
      ctx.rotate(-way * (lift * 1.6 + out * 1.25));
      ctx.scale(way * (chick ? 0.85 : 1), chick ? 0.85 : 1);
      lay(ctx, from, which);
      ctx.restore();
    });
  };
  if (has('scarf')) ends(ctx, m, b.wind ?? 0, b.t ?? 0, b.lies || yaw > 0 ? -1 : 1);
  for (const i of [0, 1] as const) if (back(i)) wing(ctx, from, b, m, i, yaw);
  if (!b.out) feet();
  if (b.lies) wing(ctx, from, b, m, 1, yaw);
  lay(ctx, from, name);
  if (b.out) feet();
  if (has('ring')) lay(ctx, from, 'ring');
  if (m.face[2] > -0.05) eyes(ctx, b, m);
  if (PARTS[`${name}/beak`]) lay(ctx, from, `${name}/${b.open ? 'open' : 'beak'}`);
  if (b.bubble) {
    const [x, up] = m.beak;
    ctx.fillStyle = 'rgba(190, 220, 255, 0.42)';
    ctx.strokeStyle = 'rgba(240, 248, 255, 0.95)';
    ctx.lineWidth = 0.014;
    ctx.beginPath();
    ctx.arc(x + b.bubble * 0.5, -up + b.bubble * 0.35, b.bubble, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x + b.bubble * 0.15, -up - b.bubble * 0.1, b.bubble * 0.2, 0, 7);
    ctx.fill();
  }
  // What it wears is round: it looks the same from every side, and only goes with its neck and its head.
  if (has('scarf')) scarf(ctx, m, b.lies);
  if (has('bow') && Math.abs(yaw) < 75) lay(ctx, from, `bow${yaw > 30 ? '45' : yaw < -30 ? '-45' : '0'}`);
  const crown = (what: string, high: number): void => {
    ctx.save();
    const [x, up] = m.top;
    ctx.translate(x, -up);
    if (b.lies) ctx.rotate(b.lies === 'belly' ? 0.16 : -1.2);
    ctx.translate(0, high);
    lay(ctx, from, what);
    ctx.restore();
  };
  if (has('cap')) crown('cap', 0.953);
  if (has('hat')) crown('hat', 0.785);
  const above = b.above ?? 0;
  if (has('glasses')) lay(ctx, from, `glass${yaw > 11 ? '22' : yaw < -11 ? '-22' : '0'}`, 0, above);
  if (has('great')) lay(ctx, from, 'great', 0, above);
  for (const i of [0, 1] as const) if (!back(i) && !(b.lies && i === 1)) wing(ctx, from, b, m, i, yaw);
  ctx.restore();
}

/** Another part of the sheet by itself, `size` pixels a unit: a parasol, skis, the snow penguin. */
export function drawPart(ctx: Ctx, name: string, x: number, y: number, size: number, turn = 0): void {
  ctx.save();
  ctx.translate(x, y);
  if (turn) ctx.rotate(turn);
  ctx.scale(size, size);
  lay(ctx, sheetAt(size / UNIT), name);
  ctx.restore();
}
export const shutFor = (t: number, n: number): number => {
  // A blink, now and then, each bird in its own time.
  const p = (t + n * 977) % (2900 + n * 310);
  return p < 190 ? unit(1 - Math.abs(p - 85) / 85) : 0;
};

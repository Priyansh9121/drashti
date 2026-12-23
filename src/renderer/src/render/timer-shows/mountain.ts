import { between, chance, mix, smooth, unit } from './kit';
import { byPixel, crest, noise, rough, sheet } from './matter';

/*
 * The volcano's mountain and sky (alpha.31), worked out once for a size of picture, each as large as it is drawn, so that
 * a frame only lays them down. What the fire lights is kept apart from what the night lights, so a frame can turn the
 * fire up and down.
 */

export type Point = readonly [x: number, y: number];
/** A picture and where it lies. */
export interface Laid {
  picture: HTMLCanvasElement;
  x: number;
  y: number;
}

export interface Mountain {
  /** The crater: its middle, the height of its lip, half its width and half its depth as it is seen. */
  x: number;
  lip: number;
  mouth: number;
  deep: number;
  /** From the lip to the foot of the picture. */
  tall: number;
  /** Stars, clouds and far ridges by night; the fire on the clouds. */
  night: Laid;
  fire: Laid;
  /** The whole sky's clouds in gold, small: for the wave of light at zero. */
  gold: HTMLCanvasElement;
  /** The cone with its open shaft and the near rock; the fire on them; the cracks and the shaft's edge, burning. */
  ground: Laid;
  glow: Laid;
  veins: Laid;
  shaft: Path2D;
  /** The ways the lava runs down, from the lip to the foot. */
  ways: Point[][];
}

/** What moves softly, smoke and light in the sky, is drawn this many times smaller. */
export const SMALL = 5;

const kept = new Map<string, Mountain>();

export function mountain(w: number, h: number, lip: number): Mountain {
  const key = [w, h, Math.round(lip)].join('|');
  const have = kept.get(key);
  if (have) return have;
  const tall = h - lip;
  const x = w / 2;
  const mouth = Math.min(tall * 0.36, w * 0.15);
  const deep = mouth * 0.24;
  const foot = Math.min(w * 0.4, tall * 2.3);

  /** Half the mountain's width `v` of the way down, on one side, its edge broken. */
  const halfAt = (v: number, side: number): number =>
    (mouth + (foot - mouth) * (0.42 * v + 0.58 * v ** 1.9)) *
    (1 + 0.12 * unit(v * 5) * (rough(v * 6 + side * 40, 3.3, 4) - 0.5));
  /** Half the open shaft's width: a neck, a wide hall at its foot, broken edges. */
  const shaftAt = (v: number, side: number): number =>
    mouth *
    (0.2 + 0.16 * (1 - unit(v * 6)) + 0.92 * Math.exp(-(((v - 0.86) / 0.2) ** 2))) *
    (1 + 0.5 * (rough(v * 11 + side * 23, 8.1, 3) - 0.5));
  /** The front edge of the crater, `dx` from its middle. */
  const frontOf = (dx: number): number =>
    Math.abs(dx) < mouth
      ? deep * Math.sqrt(1 - (dx / mouth) ** 2) * (0.92 + 0.3 * (noise(dx / (mouth * 0.2) + 50, 2) - 0.5))
      : 0;
  /** What is at the sides of the picture goes to nothing, and what is at its foot: never a hard edge. */
  const edge = (px: number, py: number): number =>
    smooth(between(Math.min(px, w - px), 0, w * 0.13)) * smooth(between(h - py, 0, tall * 0.14));

  // The near rock: a heap on each side, and how high it stands at each place.
  const heap = (px: number, at: number, wide: number): number => Math.exp(-(((px / w - at) / wide) ** 2));
  const nearTop = Float32Array.from({ length: w }, (_, px) => {
    const heaps =
      0.5 * heap(px, 0.15, 0.075) +
      0.3 * heap(px, 0.27, 0.05) +
      0.44 * heap(px, 0.86, 0.08) +
      0.24 * heap(px, 0.73, 0.05);
    return h - tall * (0.03 + heaps) * (0.68 + 0.75 * rough((px / tall) * 4.4 + 3, 9.5, 5));
  });

  const top = Math.floor(lip - deep * 1.6);
  const [gw, gh] = [w, h - top];
  // First how high the ground stands at each pixel, and where on the cone that is; then its light.
  const high = new Float32Array(gw * gh).fill(NaN);
  const spot = new Float32Array(gw * gh);
  const grains = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const at = j * gw + i;
      const py = j + top;
      grains[at] = rough(i / 6 + 11, py / 6, 2);
      if (py > (nearTop[i] ?? h)) {
        const [a, b] = [(i / tall) * 5, (py / tall) * 5];
        high[at] = tall * 0.075 * (crest(noise(a + 0.8 * noise(a, b), b)) + 0.9 * rough(a * 2.2, b * 2.2, 4));
        continue;
      }
      const dx = i - x;
      const front = frontOf(dx);
      const v = (py - lip - front) / (tall - front);
      if (v < 0) continue;
      const u = dx / halfAt(v, dx < 0 ? 0 : 1);
      if (Math.abs(u) >= 1) continue;
      const turn = Math.asin(u);
      const bend = rough(v * 2.2 + 5, turn * 1.6 + 9, 2) * 1.3;
      const gully = crest(noise(turn * 2.3 + bend + 30, v * 1.1 + 3)) ** 1.3;
      const rill = crest(noise(turn * 6 + bend * 2.4 + 60, v * 2.6 + 11));
      const stone = rough((dx / tall) * 11 + 90, ((py - lip) / tall) * 11 + 30, 4);
      high[at] = tall * (0.03 + 0.12 * unit(v * 2.5)) * (gully + rill * 0.42 + stone * 0.62);
      spot[at] = u;
    }
  const groundOf = (lit: boolean): HTMLCanvasElement =>
    byPixel(gw, gh, (px, j, out) => {
      const at = j * gw + px;
      const py = j + top;
      const dx = px - x;
      const dy = py - lip;
      const here = high[at] ?? NaN;
      if (Number.isNaN(here)) {
        // Inside the crater: its far wall, burning from below.
        const inside = 1 - Math.hypot(dx / mouth, dy / deep);
        const back = deep * Math.sqrt(Math.max(0, 1 - (dx / mouth) ** 2));
        const rim = (rough(dx / (mouth * 0.24) + 70, 4, 3) - 0.35) * deep * 0.9;
        if (Math.abs(dx) > mouth || (inside < 0 && (dy > 0 || -dy > back + rim))) return;
        const wall = unit(0.3 + 0.7 * unit(inside * 1.6) + (rough(px / 9, py / 14, 3) - 0.5));
        if (lit) [out[0], out[1], out[2]] = [255, mix(64, 160, wall), mix(8, 60, wall ** 2)];
        else [out[0], out[1], out[2]] = [44, 20, 14];
        out[3] = 255 * (lit ? 0.7 * wall : 1);
        return;
      }
      const near = py - (nearTop[px] ?? h);
      const rock = near > 0;
      const u = spot[at] ?? 0;
      const v = dy / tall;
      const slope = (step: number): number => {
        const [a, b] = [high[at + step] ?? NaN, high[at - step] ?? NaN];
        return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.max(-2, Math.min(2, (a - b) / 2));
      };
      const crown = rock ? 1.6 * Math.exp(-near / (tall * 0.022)) : 0;
      const nx = (rock ? 0 : u * 0.85) - slope(1) * 1.25;
      const ny = (rock ? -0.25 - crown : -0.4) - slope(gw) * 1.25;
      const nz = rock ? 0.8 : 0.3 + 0.5 * Math.sqrt(1 - u * u);
      const long = Math.hypot(nx, ny, nz);
      const half = halfAt(v, dx < 0 ? 0 : 1);
      const solid = edge(px, py) * (rock ? unit(near) : unit((1 - Math.abs(u)) * half * 0.7));
      const open = rock ? -tall : shaftAt(v, dx < 0 ? 0 : 1) - Math.abs(dx);
      const grain = grains[at] ?? 0.5;
      if (lit) {
        // The fire stands over the crater, in its smoke, and falls down the slopes; the shaft's edges have their own.
        const [lx, ly, lz] = [-dx, -tall * (rock ? 0.1 : 0.5) - dy, tall * (rock ? 0.1 : 0.3)];
        const facing = Math.max(0, (nx * lx + ny * ly + nz * lz) / (long * Math.hypot(lx, ly, lz)));
        const away = Math.hypot(dx, dy * 1.1) / tall;
        const falls = rock
          ? (0.95 * Math.exp(-near / (tall * 0.16))) / (0.5 + away * 0.5)
          : 1 / (1 + (away / 0.5) ** 2);
        const lips = open > 0 ? 0.2 : Math.exp(open / (mouth * 0.13)) * 0.7;
        const p = unit(facing ** 1.7 * falls * 1.35 * (0.5 + grain) + lips * (0.4 + grain) * 0.62);
        [out[0], out[1], out[2]] = [255, mix(78, 142, p), mix(14, 44, p)];
        out[3] = 255 * p * solid;
        return;
      }
      if (open > 0) {
        const wall = Math.exp(-open / (mouth * 0.09));
        [out[0], out[1], out[2]] = [mix(12, 74, wall), mix(6, 44, wall), mix(6, 36, wall)];
      } else {
        const moon = Math.max(0, (nx * -0.66 + ny * -0.6 + nz * 0.36) / long);
        const hidden = rock ? Math.exp(-near / (tall * 0.22)) : mix(1, 0.6, v);
        const p = (0.1 + 1.05 * moon ** 2) * (0.55 + 0.8 * grain) * hidden;
        [out[0], out[1], out[2]] = [62 * p + 7, 74 * p + 6, 116 * p + 9];
      }
      out[3] = 255 * solid;
    });

  // The sky is soft: its clouds are worked out once, small, for the night, the fire on them and the wave of light.
  const fine = SMALL / 2;
  const [cw, ch] = [Math.ceil(w / fine), Math.ceil(h / fine)];
  const clouds = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const [a, b] = [(i / cw) * 5 * Math.max(1, w / h / 1.6), (j / ch) * 6];
      const bend = rough(a, b * 1.3, 3);
      clouds[j * cw + i] = rough(a + 1.3 * bend + 40, b * 1.5 + 1.3 * bend, 6);
    }
  const cloud = (px: number, py: number): number =>
    clouds[
      Math.max(0, Math.min(ch - 1, Math.round(py / fine))) * cw +
        Math.max(0, Math.min(cw - 1, Math.round(px / fine)))
    ] ?? 0;
  const soft = (px: number, py: number): number =>
    smooth(between(Math.min(px, w - px), 0, w * 0.16)) * smooth(between(py, 0, h * 0.2));
  const skyOf = (step: number, shade: (px: number, py: number, out: number[]) => void): HTMLCanvasElement =>
    byPixel(Math.ceil(w / step), Math.ceil(h / step), (i, j, out) => {
      shade(i * step, j * step, out);
    });
  /** That sky at its full size, or a part of it. */
  const large = (
    picture: HTMLCanvasElement,
    x0: number,
    y0: number,
    pw: number,
    ph: number,
  ): HTMLCanvasElement => {
    const made = sheet(pw, ph);
    made.getContext('2d')?.drawImage(picture, -x0, -y0, cw * fine, ch * fine);
    return made;
  };
  const night = large(
    skyOf(fine, (px, py, out) => {
      const thick = smooth(between(cloud(px, py), 0.46, 0.7));
      const lit = unit(0.42 + (cloud(px, py) - cloud(px - h * 0.012, py - h * 0.02)) * 5);
      const low = Math.min(1, (py / lip) ** 2);
      out[0] = mix(mix(7, 30, low), mix(16, 74, lit), thick);
      out[1] = mix(mix(14, 28, low), mix(22, 86, lit), thick);
      out[2] = mix(mix(46, 58, low), mix(44, 128, lit), thick);
      out[3] = 255 * soft(px, py) * mix(0.62, 0.86, thick);
    }),
    0,
    0,
    w,
    h - tall * 0.1,
  );
  const on = night.getContext('2d');
  for (let i = 0; on && i < 90; i++) {
    const [px, py] = [w * chance(i, 71), lip * 0.8 * chance(i, 72)];
    const behind = 1 - 2 * smooth(between(cloud(px, py), 0.42, 0.56));
    on.globalAlpha = unit(soft(px, py) * behind * (0.3 + 0.7 * chance(i, 73)));
    on.fillStyle = i % 4 ? '#dfe8ff' : '#ffe9c0';
    on.beginPath();
    on.arc(px, py, (h / 1080) * (0.7 + 1.5 * chance(i, 74) ** 3), 0, 7);
    on.fill();
  }
  // Far ridges, one behind the other in the haze, warmer near the mountain.
  const ridgeTop = Math.floor(h - tall * 0.95);
  const ridge = (px: number, n: number): number =>
    h -
    tall *
      ((n ? 0.3 : 0.5) +
        (n ? 0.4 : 0.55) * (rough((px / tall) * (n ? 1.1 : 0.8) + 7 + 30 * n, 1.7 + n, 6) - 0.42));
  const ridges = [0, 1].map((n) =>
    Float32Array.from({ length: Math.ceil(w / 2) }, (_, i) => ridge(i * 2, n)),
  );
  const far = byPixel(w / 2, (h - tall * 0.1 - ridgeTop) / 2, (i, j, out) => {
    const [px, py] = [i * 2, j * 2 + ridgeTop];
    const n = py > (ridges[1]?.[i] ?? h) ? 1 : 0;
    const down = py - (ridges[n]?.[i] ?? h);
    if (down < 0) return;
    const warm = Math.exp(-(((px - x) / (tall * 1.5)) ** 2));
    const face = 0.6 + 0.75 * rough((px / tall) * 9 + down * 0.012, (py / tall) * 7 + 20 * n, 3);
    const p =
      (n ? 0.6 : 0.85) * (face + 0.5 * Math.exp(-down / (tall * 0.02))) + unit(down / (tall * 0.42)) * 0.3;
    [out[0], out[1], out[2]] = [(26 + 50 * warm) * p, (36 + 12 * warm) * p, (70 - 18 * warm) * p];
    out[3] = 255 * edge(px, py) * unit(down / 2);
  });
  if (on) on.globalAlpha = 1;
  on?.drawImage(far, 0, ridgeTop, far.width * 2, far.height * 2);
  // The fire on the clouds, from under them, and in the air over the crater.
  const fw = Math.min(w, Math.round(tall * 3.7));
  const [fx, fy] = [Math.round(x - fw / 2), Math.round(lip * 0.14)];
  const fire = large(
    skyOf(fine, (px, py, out) => {
      const away = Math.hypot((px - x) / (fw * 0.49), (py - lip) / (lip * 0.84));
      const lit = unit(0.35 + (cloud(px, py) - cloud(px + (x - px) * 0.03, py + h * 0.025)) * 6);
      const hot = Math.exp(-((away / 0.36) ** 2)) * 0.62;
      const p = hot + smooth(between(cloud(px, py), 0.42, 0.66)) * lit * smooth(unit(1 - away)) * 0.95;
      [out[0], out[1], out[2]] = [255, mix(70, 140, unit(p * 1.2)), mix(10, 44, unit(p))];
      out[3] = 255 * unit(p) * smooth(unit((1 - away) * 2));
    }),
    fx,
    fy,
    fw,
    h - tall * 0.35 - fy,
  );
  const gold = skyOf(SMALL, (px, py, out) => {
    const thick = smooth(between(cloud(px, py), 0.4, 0.66));
    [out[0], out[1], out[2]] = [255, mix(124, 176, thick), mix(36, 78, thick)];
    out[3] = 255 * soft(px, py) * mix(0.2, 0.95, thick) * smooth(between(lip - py, 0, lip * 0.35));
  });

  // The cracks: from the shaft out and up through the rock, each with a branch or two.
  const wide = Math.ceil(Math.min(foot * 1.5, mouth * 6));
  const veins = sheet(wide, gh);
  const ink = veins.getContext('2d');
  const lines: [Point[], number][] = [];
  const grow = (n: number, from: Point, side: number, many: number, thick: number): void => {
    const line: Point[] = [from];
    let [px, py] = from;
    let heading = 0.1 + 0.55 * chance(n, 31);
    for (let k = 0; k < many; k++) {
      heading += (chance(n * 97 + k, 32) - 0.5) * 1.5 - (heading - 0.35) * 0.3;
      const step = tall * 0.032 * (0.5 + chance(n * 97 + k, 33));
      px += Math.cos(heading) * step * side;
      py -= Math.sin(heading) * step;
      const v = (py - lip) / tall;
      if (v < 0.1 || Math.abs(px - x) > Math.min(wide * 0.48, halfAt(v, side < 0 ? 0 : 1) * 0.86)) break;
      line.push([px, py]);
      if (k > 1 && thick > 0.6 && chance(n * 97 + k, 34) > 0.72)
        grow(n * 13 + k, [px, py], side, many * 0.5, thick * 0.5);
    }
    lines.push([line, thick]);
  };
  for (let n = 0; n < 15; n++) {
    const v = 0.2 + 0.72 * ((n + 0.6 * chance(n, 35)) / 15);
    const side = n % 2 ? 1 : -1;
    grow(
      n + 1,
      [x + side * shaftAt(v, side < 0 ? 0 : 1) * 0.96, lip + v * tall],
      side,
      8 + 10 * chance(n, 36),
      1,
    );
  }
  if (ink) {
    ink.translate(wide / 2 - x, -top);
    ink.lineCap = ink.lineJoin = 'round';
    for (const [colour, across] of [
      ['rgba(255, 84, 10, 0.05)', 30],
      ['rgba(255, 96, 14, 0.10)', 14],
      ['rgba(255, 116, 22, 0.8)', 4.6],
      ['rgba(255, 214, 130, 0.95)', 1.9],
    ] as const) {
      ink.strokeStyle = colour;
      for (const [line, thick] of lines)
        for (let k = 1; k < line.length; k++) {
          const [a, b] = [line[k - 1] ?? [0, 0], line[k] ?? [0, 0]];
          ink.lineWidth = Math.max(0.7, (across * thick * (1 - (k / line.length) * 0.75) * tall) / 340);
          ink.beginPath();
          ink.moveTo(a[0], a[1]);
          ink.lineTo(b[0], b[1]);
          ink.stroke();
        }
    }
  }

  const shaft = new Path2D();
  const DOWN = 40;
  for (let k = 0; k <= DOWN; k++)
    shaft.lineTo(x - shaftAt(k / DOWN, 0), lip + Math.max(deep * 0.6, (tall * k) / DOWN));
  for (let k = DOWN; k >= 0; k--)
    shaft.lineTo(x + shaftAt(k / DOWN, 1), lip + Math.max(deep * 0.6, (tall * k) / DOWN));
  shaft.closePath();
  const ways = [-1.05, -0.68, -0.4, 0.42, 0.72, 1.08].map((turn, n) => {
    const way: Point[] = [];
    for (let v = 0; v < 0.97; v += 0.033) {
      const a = turn * (0.95 + 0.1 * v) + 0.24 * (rough(v * 4 + 20 * n, 6.6, 3) - 0.5) * unit(v * 4);
      const at: Point = [
        x + Math.sin(a) * halfAt(v, a < 0 ? 0 : 1),
        lip + deep * Math.cos(a) * (1 - v) * 0.9 + v * tall,
      ];
      // It ends behind the near rock.
      if (at[1] > (nearTop[Math.round(at[0])] ?? h)) break;
      way.push(at);
    }
    return way;
  });
  const made: Mountain = {
    x,
    lip,
    mouth,
    deep,
    tall,
    night: { picture: night, x: 0, y: 0 },
    fire: { picture: fire, x: fx, y: fy },
    gold,
    ground: { picture: groundOf(false), x: 0, y: top },
    glow: { picture: groundOf(true), x: 0, y: top },
    veins: { picture: veins, x: Math.round(x - wide / 2), y: top },
    shaft,
    ways,
  };
  if (kept.size > 4) kept.clear();
  kept.set(key, made);
  return made;
}

import {
  bump,
  clamp,
  cloud,
  css,
  disc,
  down,
  framed,
  glide,
  glow,
  hex,
  knob,
  mix,
  part,
  pixels,
  rimLit,
  shade,
  speck,
  type Drawing,
  type Rgb,
  type Rim,
} from './kit';

/*
 * Rolling stone: a great round stone in a corridor of old brick. Off, it stands in the dark at the left, over the torch.
 * It rolls the whole way without slipping, and behind it the torch it stood before is alight.
 */

const FIRE: Rgb = [255, 158, 60];
const COPPER: Rim = ['#c08a55', '#8a5a31', '#4d2f19'];

const rollingStone: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#0f0c0a'), hex('#2a1a0e')],
  paint(f) {
    const { g, w, h, p, large } = f;
    const unit = h / 64;
    const gap = large ? 1 : 0.4;
    const [left, right] = [knob(f, 0, gap).x, knob(f, 1, gap).x];
    // It goes a hair back once it has met the end.
    const ends = bump(part(p, 0.84, 1)) - bump(part(p, 0, 0.16));
    const x = mix(left, right, glide(part(p, 0.05, 0.95))) - ends * 1.6 * unit;
    const { r, y } = knob(f, 0, gap);
    const lit = glide(part(p, 0.22, 0.85));
    const torches = large ? [0.2 * w, 0.49 * w] : [0.27 * w];
    const flame = 0.36 * h;
    const light = (at: number, py: number): number => {
      let sum = large ? mix(0.2, 0.34, lit) : mix(0.13, 0.72, lit);
      for (const torch of torches)
        sum += lit * 0.68 * Math.exp(-(((at - torch) / (h * 0.62)) ** 2 + ((py - flame) / (h * 0.7)) ** 2));
      return sum;
    };
    const rim = large
      ? COPPER
      : rimLit(['#80593a', '#553720', '#301d10'], ['#ffdca6', '#dd9d58', '#7d4d28'], lit);
    framed(f, rim, () => {
      g.fillStyle = '#0d0805';
      g.fillRect(0, 0, w, h);
      const tall = large ? 9.2 : 5.6;
      const wide = large ? 21 : 11;
      const seam = large ? 0.9 : 0.6;
      const floor = h - (large ? 13 : 4);
      for (let row = 0; row * tall < floor; row++)
        for (let n = -1; n * wide < w + wide; n++) {
          const at = n * wide + (row % 2) * wide * 0.5 + (large ? speck(n, row) * 1.4 : 0);
          const top = row * tall + (large ? 5 : 1.5);
          const tone = 0.8 + 0.3 * speck(n + 3, row + 7);
          const near = light(at + wide / 2, top + tall / 2) * tone;
          g.fillStyle = css([176 * near + 8, 112 * near + 6, 66 * near + 5]);
          g.fillRect(at, top, wide - seam, tall - seam);
          g.fillStyle = css([255, 190, 120], 0.13 * near);
          g.fillRect(at, top, wide - seam, seam);
        }
      g.fillStyle = down(g, floor, h, [
        [0, css([96 * light(w * 0.3, h) + 14, 60 * light(w * 0.3, h) + 9, 34 * light(w * 0.3, h) + 6])],
        [1, '#120b06'],
      ]);
      g.fillRect(0, floor, w, h - floor);
      for (const torch of torches) {
        glow(g, torch, flame, h * 0.85, FIRE, 0.5 * lit);
        const tallNow = (large ? 9 : 5.5) * lit;
        g.fillStyle = '#2a180c';
        g.fillRect(torch - unit * 1.2, flame + unit, unit * 2.4, unit * 9);
        if (lit <= 0.02) continue;
        const sway = large ? Math.sin(p * 23 + torch) * 1.4 * bump(p) : 0;
        for (const [size, colour] of [
          [1, '#ff8a1f'],
          [0.62, '#ffd36b'],
          [0.34, '#fff6d8'],
        ] as const) {
          const [t, b] = [tallNow * size, (large ? 3.1 : 2) * size];
          g.beginPath();
          g.moveTo(torch + sway, flame - t);
          g.quadraticCurveTo(torch + b * 1.4, flame - t * 0.2, torch, flame + b * 0.7);
          g.quadraticCurveTo(torch - b * 1.4, flame - t * 0.2, torch + sway, flame - t);
          g.fillStyle = colour;
          g.fill();
        }
      }
      shade(g, x, h - (large ? 7 : 2), r * 1.15, large ? 7 : 2.4, 0.8);
      const turn = (x - left) / r;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      pixels(f, { x: x - r - 1, y: y - r - 1, w: 2 * r + 2, h: 2 * r + 2 }, (px, py, rgba) => {
        const [u, v] = [(px - x) / r, (py - y) / r];
        const far = Math.hypot(u, v);
        const cover = clamp((1 - far) * r * f.dpr + 0.5);
        if (cover <= 0) return;
        const nz = Math.sqrt(Math.max(0, 1 - far * far));
        // Its own marks, turned with it; the light on it stays where it falls.
        const bend = 1 + 0.35 * (1 - nz);
        const [a, b] = [(u * c + v * s) * bend, (-u * s + v * c) * bend];
        const rough = cloud(a * 3.1 + 9, b * 3.1 + 4) * 0.6 + cloud(a * 8 + 2, b * 8 + 5) * 0.4;
        const crack = Math.abs(cloud(a * 2.6 + 31, b * 2.6 + 12) - 0.5);
        const scar = 1 - part(crack, 0.01, 0.045);
        const stone = (0.62 + 0.6 * rough) * (1 - 0.34 * scar) * pits(a, b);
        const fromLeft = clamp(-0.72 * u - 0.32 * v + 0.45 * nz);
        const fromAbove = clamp(-0.55 * v - 0.2 * u + 0.62 * nz);
        const warm = fromLeft * lit * (large ? 1.15 : 1.75);
        const cold = (large ? 0.14 : 0.2) + fromAbove * mix(large ? 0.42 : 0.58, large ? 0.34 : 0.7, lit);
        const edge = 0.55 + 0.45 * nz;
        rgba[0] = 255 * stone * edge * (warm * 0.98 + cold * 0.72);
        rgba[1] = 255 * stone * edge * (warm * 0.68 + cold * 0.6);
        rgba[2] = 255 * stone * edge * (warm * 0.4 + cold * 0.5);
        rgba[3] = 255 * cover;
      });
      if (!large) return;
      // Dust under it as it goes, and small stones that lie still.
      const puff = bump(part(p, 0.1, 1));
      for (let i = 0; i < 9; i++) {
        const back = i * 5 + 4 + 8 * speck(i, 3);
        const at = x - back * f.way;
        disc(g, at, h - 8 - speck(i, 5) * 9 * puff, 1.2 + speck(i, 9) * 3.4);
        g.fillStyle = css([222, 178, 126], 0.2 * puff * (1 - i / 11));
        g.fill();
      }
      for (let i = 0; i < 14; i++) {
        disc(g, 12 + speck(i, 1) * (w - 24), h - 6.4 - speck(i, 2) * 2.4, 0.7 + speck(i, 4) * 1.1);
        const near = light(12 + speck(i, 1) * (w - 24), h);
        g.fillStyle = css([190 * near + 10, 140 * near + 8, 92 * near + 6]);
        g.fill();
      }
    });
  },
};
/** Its pits: a darker floor, and a wall that takes the light. */
function pits(a: number, b: number): number {
  let tone = 1;
  for (const [x, y, size] of [
    [-0.42, -0.34, 0.2],
    [0.36, 0.3, 0.24],
    [0.3, -0.5, 0.15],
    [-0.3, 0.46, 0.16],
    [-0.02, 0.02, 0.12],
    [0.66, -0.12, 0.13],
    [-0.72, 0.1, 0.12],
  ] as const) {
    const away = Math.hypot(a - x, b - y) / size;
    if (away < 1.2)
      tone *= mix(0.62, 1, part(away, 0.55, 1)) * (1 + 0.16 * Math.exp(-(((away - 1.05) / 0.12) ** 2)));
  }
  return tone;
}

export default rollingStone;

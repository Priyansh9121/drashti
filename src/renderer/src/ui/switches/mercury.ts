import {
  blend,
  bump,
  clamp,
  css,
  down,
  framed,
  glide,
  glow,
  hex,
  knob,
  mix,
  part,
  pixels,
  round,
  type Drawing,
  type Rgb,
} from './kit';

/*
 * Mercury: a bead of it in a dark well. It sends a thread across, runs along it, and is a bead again at the other end;
 * its amount never changes. In shadow while off, in full light while on.
 */

/** The studio it mirrors, from straight below (-1) to straight above (1). */
const ROOM: readonly (readonly [number, number])[] = [
  [-1, 0.34],
  [-0.62, 0.66],
  [-0.28, 0.5],
  [-0.06, 0.14],
  [0.04, 0.08],
  [0.14, 0.34],
  [0.46, 0.78],
  [0.8, 0.97],
  [1, 0.72],
];
function studio(up: number): number {
  for (let i = 1; i < ROOM.length; i++) {
    const [to, bright] = ROOM[i] ?? [1, 0];
    const [from, before] = ROOM[i - 1] ?? [0, 0];
    if (up <= to) return mix(before, bright, glide(part(up, from, to)));
  }
  return 0.7;
}
/**
 * How thick the mercury is at `x`: the skin round two beads and the thread between them, all one liquid (each pulls on it
 * by its amount over the distance squared). `amounts` add up to the one bead's, so it is that bead at either end.
 */
function thickness(
  x: number,
  [back, front]: readonly [number, number],
  amounts: readonly [number, number, number],
): number {
  const a = (x - back) ** 2;
  const b = (x - front) ** 2;
  const [from, to] = [Math.min(back, front), Math.max(back, front)];
  const beside = Math.max(from - x, x - to, 0) ** 2;
  const pull = (high: number) =>
    amounts[0] / (a + high) + amounts[1] / (b + high) + amounts[2] / (beside + high);
  let [low, top] = [0, amounts[0] + amounts[1] + amounts[2]];
  if (pull(1e-6) <= 1) return 0;
  for (let i = 0; i < 18; i++) {
    const middle = (low + top) / 2;
    if (pull(middle) > 1) low = middle;
    else top = middle;
  }
  return Math.sqrt(low);
}

const DIM: Rgb = [0.74, 0.8, 0.92];
const LIT: Rgb = [0.95, 0.98, 1.05];
const BLUE: Rgb = [70, 150, 255];

const mercury: Drawing = {
  ms: { small: 520, large: 900 },
  room: [hex('#14161c'), hex('#121b2c')],
  around(f) {
    glow(f.g, f.w - f.h / 2, f.h * 0.6, f.h * 1.25, BLUE, 0.4 * glide(f.p));
  },
  paint(f) {
    const { g, w, h, p } = f;
    const { r, y } = knob(f, 0, f.large ? 3 : 1.5);
    const [left, right] = [knob(f, 0).x, knob(f, 1).x];
    const lit = glide(p);
    framed(f, ['#a4adbf', '#535a6b', '#2b303b'], () => {
      // The small one's whole well is lit: from across a table two dark ones would be one and the same.
      const [top, foot] = f.large ? ['#0a1220', '#1d3f78'] : ['#2b62bd', '#6aa8fb'];
      g.fillStyle = down(g, 0, h, [
        [0, css(blend(hex('#07080c'), hex(top), lit))],
        [1, css(blend(hex('#1b1e27'), hex(foot), lit))],
      ]);
      g.fillRect(0, 0, w, h);
      const front = mix(left, right, glide(part(p, 0.04, 0.62)));
      const back = mix(left, right, glide(part(p, 0.38, 0.96)));
      const gone = glide(part(p, 0.12, 0.88));
      const thread =
        (0.34 * r) ** 2 * clamp((4 * Math.abs(front - back)) / (right - left)) * (1 - 0.35 * bump(p));
      const amounts = [(r * r - thread) * (1 - gone), (r * r - thread) * gone, thread] as const;
      // The light it throws on the floor of the well.
      glow(g, mix(back, front, gone), h * 0.98, r * 2.6, BLUE, 0.6 * lit);
      // Turned on a lathe: how thick it is at every place along the way.
      const step = 1 / f.dpr;
      const from = Math.floor((back - r - 1) * f.dpr) / f.dpr;
      const many = Math.ceil((front + r + 1 - from) * f.dpr) + 2;
      const thick = new Float32Array(many);
      for (let i = 0; i < many; i++) thick[i] = thickness(from + (i + 0.5) * step, [back, front], amounts);
      const light = blend(DIM, LIT, lit);
      const bright = mix(0.5, 1.06, lit);
      pixels(f, { x: from, y: y - r - 1, w: many * step, h: 2 * r + 2 }, (x, py, rgba) => {
        const i = Math.min(many - 1, Math.max(0, Math.round((x - from) / step - 0.5)));
        const t = thick[i] ?? 0;
        if (t <= 0) return;
        const slope =
          ((thick[Math.min(many - 1, i + 1)] ?? 0) - (thick[Math.max(0, i - 1)] ?? 0)) / (2 * step);
        const off = py - y;
        const cover = clamp(((t - Math.abs(off)) / Math.hypot(1, clamp(slope, -4, 4))) * f.dpr + 0.5);
        if (cover <= 0) return;
        const deep = Math.sqrt(Math.max(0, t * t - off * off));
        const long = Math.hypot(t * slope, off, deep) || 1;
        const [nx, ny, nz] = [(-t * slope) / long, off / long, deep / long];
        const [rx, up] = [2 * nz * nx, -2 * nz * ny];
        const behind = 2 * nz * nz - 1;
        let shine = studio(clamp(up + rx * 0.12, -1, 1));
        // Its very edge mirrors what is behind the glass: a thin light all round.
        shine = mix(shine, 0.55, clamp(-behind) ** 2);
        const lampAbove = part(-0.5 * rx + 0.74 * up + 0.45 * behind, 0.87, 0.95);
        shine = shine * bright + lampAbove * mix(0.35, 0.9, lit);
        const cool = clamp(rx) * 0.2 * (0.4 + lit);
        rgba[0] = 255 * shine * light[0] * (1 - cool);
        rgba[1] = 255 * shine * light[1];
        rgba[2] = 255 * shine * (light[2] + cool);
        rgba[3] = 255 * cover;
      });
      if (f.large) {
        // The glass over the well.
        g.fillStyle = round(g, w * 0.5, -h * 0.9, 0, h * 1.35, [
          [0, 'rgb(255 255 255 / 0.1)'],
          [0.98, 'rgb(255 255 255 / 0.05)'],
          [1, 'rgb(255 255 255 / 0)'],
        ]);
        g.fillRect(0, 0, w, h);
      }
    });
  },
};
export default mercury;

import {
  blend,
  bump,
  clamp,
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
  rimLit,
  round,
  shade,
  type Drawing,
  type Face,
  type Rgb,
} from './kit';

/*
 * Dot lamps: a board of small lamps. Off, a dim moon on a dark board. It sinks behind the line of the horizon on its way
 * across, and the sun comes up out of it; its light runs out over the board, and the room, until all of it is day.
 */

const MOON: Rgb = [168, 188, 236];
const SUN: Rgb = [255, 170, 66];
const BURNT: Rgb = [190, 78, 0];
const HORIZON = 0.34;

/** How brightly a lamp burns at a place in the picture (its middle 0, its edge 1), and whether it is the sun's. */
function lamp(u: number, v: number, p: number): [number, boolean] {
  const line = bump(p) ** 1.5;
  const under = v > HORIZON && line > 0.02 ? 1 - line : 1;
  const onLine = Math.abs(v - HORIZON) < 0.085 && Math.abs(u) < 0.78 ? line * 0.8 : 0;
  const rising = part(p, 0.44, 0.92);
  if (rising > 0) {
    const y = v - mix(1.05, 0, glide(rising));
    const far = Math.hypot(u, y);
    const ray = far > 0.64 && far < 0.95 && Math.cos(Math.atan2(y, u) * 8) > 0.72;
    const burn = far < 0.5 ? 1 : ray ? 0.9 * part(rising, 0.45, 1) : 0;
    return [Math.max(burn * under, onLine), true];
  }
  const y = v - mix(0, 1.05, glide(part(p, 0.06, 0.5)));
  const crescent = Math.hypot(u, y) < 0.62 && Math.hypot(u - 0.3, y + 0.16) > 0.5;
  return [Math.max((crescent ? 0.7 : 0) * under, onLine), onLine > 0.2];
}

/** Small, the two are seven lamps wide, each set by hand. */
const SMALL_MOON = ['..##...', '.##....', '##.....', '##.....', '##....#', '.##..##', '..####.'];
const SMALL_SUN = ['#..#..#', '.......', '..###..', '#.###.#', '..###..', '.......', '#..#..#'];
function smallLamp(i: number, j: number, p: number): [number, boolean] {
  const rises = p >= 0.47;
  const by = Math.round(
    rises ? mix(7, 0, glide(part(p, 0.47, 0.92))) : mix(0, 7, glide(part(p, 0.05, 0.47))),
  );
  const seen = (rises ? SMALL_SUN : SMALL_MOON)[j + 3 - by]?.[i + 3] === '#';
  const line = bump(p) ** 1.5;
  const onLine = j === 2 && Math.abs(i) < 4 ? line : 0;
  return [Math.max(seen && (j < 2 || line < 0.05) ? (rises ? 1 : 0.8) : 0, onLine), rises || onLine > 0.2];
}

const reach = (f: Face): number => 1.25 * f.w * glide(part(f.p, 0.46, 1));

const dotLamps: Drawing = {
  ms: { small: 520, large: 900 },
  room: [hex('#17161c'), hex('#17161c')],
  around(f) {
    const { g, ox, oy } = f;
    const k = knob(f, glide(f.p), 2);
    glow(g, k.x, k.y, f.h * 1.4, SUN, 0.5 * bump(part(f.p, 0.4, 1)));
    g.save();
    disc(g, k.x, k.y, reach(f));
    g.clip();
    g.fillStyle = down(g, -oy, f.h + oy, [
      [0, '#fbf8f4'],
      [1, '#dcd6cf'],
    ]);
    g.fillRect(-ox, -oy, f.w + 2 * ox, f.h + 3 * oy);
    glow(g, k.x, k.y, f.h * 1.3, SUN, 0.3);
    g.restore();
  },
  paint(f) {
    const { g, w, h, p, large } = f;
    // Small, the corners of what is drawn would lie under the round ends: it keeps a little further in.
    const k = large ? knob(f, glide(p), 2) : { ...knob(f, 0), x: mix(0.325, 0.675, glide(p)) * w };
    const dawn = glide(part(p, 0.52, 1));
    framed(f, rimLit(['#6f6a7a', '#3a3743', '#1f1d26'], ['#ffffff', '#e6e2de', '#bdb7b1'], dawn), () => {
      board(f, k, false);
      g.save();
      disc(g, k.x, k.y, reach(f));
      g.clip();
      board(f, k, true);
      g.restore();
      if (!large) return;
      disc(g, k.x, k.y, k.r - 0.6);
      const ring = blend(MOON, SUN, glide(part(p, 0.25, 0.75)));
      g.lineWidth = 1.3;
      g.strokeStyle = down(g, k.y - k.r, k.y + k.r, [
        [0, css(blend(ring, hex('#ffffff'), 0.6), 0.95)],
        [0.5, css(ring, 0.4)],
        [1, css(ring, 0.95)],
      ]);
      g.stroke();
    });
  },
};

/** The whole board as it is by night or by day. */
function board(f: Face, k: { x: number; y: number; r: number }, day: boolean): void {
  const { g, w, h, p, large } = f;
  g.fillStyle = down(
    g,
    0,
    h,
    day
      ? [
          [0, '#dedad6'],
          [1, '#f8f5f1'],
        ]
      : [
          [0, '#08080c'],
          [1, '#17161f'],
        ],
  );
  g.fillRect(0, 0, w, h);
  const draw = (x: number, y: number, size: number, [on, sun]: [number, boolean]) => {
    disc(g, x, y, size * mix(0.75, 1.1, on));
    g.fillStyle =
      on > 0.02
        ? css(sun ? (day ? BURNT : SUN) : MOON, clamp(0.2 + on))
        : day
          ? 'rgb(90 70 50 / 0.14)'
          : 'rgb(190 200 230 / 0.13)';
    g.fill();
  };
  if (!large) {
    if (day) glow(g, k.x, k.y, h * 0.9, SUN, 0.55);
    // Counted from the middle of what is drawn, so it is as round at every place.
    for (let j = -4; j <= 4; j++)
      for (let i = -16; i <= 16; i++) {
        const [x, y] = [k.x + i * 2.6, k.y + j * 2.6];
        if (x > 1 && x < w - 1) draw(x, y, 1.05, smallLamp(i, j, p));
      }
    return;
  }
  if (day) {
    glow(g, k.x, k.y, h * 1.05, SUN, 0.75);
    shade(g, k.x, k.y + 5, k.r * 1.12, k.r * 1.08, 0.3);
  } else glow(g, k.x, k.y, h * 0.8, [120, 140, 255], 0.35 * (1 - part(p, 0, 0.5)));
  disc(g, k.x, k.y, k.r);
  g.fillStyle = round(
    g,
    k.x,
    k.y,
    0,
    k.r,
    day
      ? [
          [0, '#ffffff'],
          [1, '#f3efe9'],
        ]
      : [
          [0, '#2c2b37'],
          [1, '#191822'],
        ],
  );
  g.fill();
  for (let j = -8; j <= 8; j++)
    for (let i = -8; i <= 8; i++) {
      const [x, y] = [i * 3.1, j * 3.1];
      if (Math.hypot(x, y) > k.r - 2.4) continue;
      draw(k.x + x, k.y + y, 1.18, lamp(x / (k.r * 0.86), y / (k.r * 0.86), p));
    }
}
export default dotLamps;

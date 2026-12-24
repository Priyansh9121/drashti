import {
  blend,
  bump,
  clamp,
  css,
  disc,
  down,
  glide,
  glow,
  hex,
  knob,
  mix,
  part,
  pill,
  pixels,
  round,
  shade,
  type Drawing,
} from './kit';

/*
 * Ink: a white switch with nothing on it. On, black ink runs over it from the right and swallows it, knob and all, and a
 * lit pearl comes up out of the ink at the other end. Off, the ink draws back the way it came.
 */

/** How high a rounded edge has risen, so far in from it. */
const rise = (inwards: number): number => Math.sqrt(1 - (1 - clamp(inwards)) ** 2);

const ink: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#c9cbd2'), hex('#16161c')],
  around(f) {
    glow(f.g, f.w - f.h / 2, f.h / 2, f.h * 1.3, [150, 180, 255], 0.2 * part(f.p, 0.6, 1));
  },
  paint(f) {
    const { g, w, h, p, large } = f;
    const unit = h / 64;
    const flow = glide(part(p, 0, 0.72));
    const first = knob(f, 0, large ? 1 : 0.8);
    const last = knob(f, 1, large ? 1 : 0.8);

    // The switch beneath: matt white, in shade. A small one in a dark window is of slate: off is never the brighter of the two.
    if (flow < 1) {
      const slate = !large && f.dark;
      const dull = large ? 0.96 : slate ? 0.2 : 0.76;
      const white = (n: number, by = dull) => css([n * by, n * by, (n + 4) * by * (slate ? 1.16 : 1)]);
      pill(g, 0, 0, w, h);
      g.fillStyle = down(g, 0, h, [
        [0, white(196)],
        [1, white(232)],
      ]);
      g.fill();
      g.save();
      pill(g, 0, 0, w, h);
      g.clip();
      g.lineWidth = 6 * unit;
      g.shadowColor = 'rgb(20 24 40 / 0.55)';
      g.shadowBlur = 8 * unit * f.dpr;
      g.shadowOffsetY = 3 * unit * f.dpr;
      pill(g, -3 * unit, -3 * unit, w + 6 * unit, h + 6 * unit);
      g.stroke();
      g.restore();
      shade(g, first.x, first.y + 5 * unit, first.r * 1.16, first.r * 1.1, 0.42);
      disc(g, first.x, first.y, first.r);
      g.fillStyle = down(g, first.y - first.r, first.y + first.r, [
        [0, white(255, slate ? 0.48 : dull)],
        [1, white(206, slate ? 0.36 : dull)],
      ]);
      g.fill();
      g.lineWidth = large ? 1 : 0.6;
      g.strokeStyle = `rgb(255 255 255 / ${slate ? 0.28 : 0.6})`;
      g.stroke();
      if (slate) {
        // Slate on a dark ground needs an edge of light, or the switch is not seen at all.
        pill(g, 0.5, 0.5, w - 1, h - 1);
        g.lineWidth = 1;
        g.strokeStyle = 'rgb(214 220 236 / 0.42)';
        g.stroke();
      }
    }

    if (flow > 0) {
      const wild = bump(flow) ** 0.7;
      const edge = mix(w + 14 * unit, -16 * unit, flow);
      const cols = Math.round(w * f.dpr) + 2;
      const rows = Math.round(h * f.dpr) + 2;
      const high = new Float32Array(cols * rows);
      const cover = new Float32Array(cols * rows);
      const half = h / 2;
      const swallowed = 1 - part(p, 0.5, 0.78);
      for (let j = 0; j < rows; j++) {
        const y = (j - 0.5) / f.dpr;
        const v = y / unit;
        // Two slow waves make its tongues; so far in from it is measured straight, or a slanted edge would be a cliff.
        const [one, two] = [v * 0.13 + 0.7 + flow * 1.6, v * 0.255 + 2.2 + flow * 4.4];
        const front = edge + wild * unit * (8.5 * Math.sin(one) + 5 * Math.sin(two));
        const slant = Math.hypot(1, wild * (8.5 * 0.13 * Math.cos(one) + 5 * 0.255 * Math.cos(two)));
        for (let i = 0; i < cols; i++) {
          const x = (i - 0.5) / f.dpr;
          const inPill = half - Math.hypot(x - clamp(x, half, w - half), y - half);
          const behind = (x - front) / slant;
          const n = j * cols + i;
          const there = clamp(inPill * f.dpr + 0.5) * clamp(behind * f.dpr + 0.5);
          cover[n] = there;
          if (there === 0) continue;
          let up = 7 * unit * rise(inPill / (9 * unit)) * rise(behind / (15 * unit));
          if (wild > 0.01) {
            const s = behind / unit;
            // Its folds, drawn out behind the edge that pulls it.
            const fade = Math.exp(-s / 46) * clamp(s / 6);
            for (let k = 0; k < 4; k++) {
              const lies = 11 + k * 14 + 5 * Math.sin(s * 0.055 + k * 1.9) + s * (k - 1.5) * 0.06;
              up += wild * unit * 3.4 * fade * Math.exp(-(((v - lies) / (3 + s * 0.05)) ** 2));
            }
          }
          if (swallowed > 0) {
            const away = Math.hypot(x - first.x, y - first.y) / first.r;
            if (away < 1.25) up += swallowed * 4.5 * unit * glide(1 - part(away, 0.78, 1.25));
          }
          high[n] = up;
        }
      }
      pixels(f, { x: 0, y: 0, w, h }, (x, y, rgba) => {
        const n = Math.round(y * f.dpr + 0.5) * cols + Math.round(x * f.dpr + 0.5);
        const there = cover[n] ?? 0;
        if (there <= 0) return;
        const sx = (((high[n + 1] ?? 0) - (high[n - 1] ?? 0)) * f.dpr) / 2;
        const sy = (((high[n + cols] ?? 0) - (high[n - cols] ?? 0)) * f.dpr) / 2;
        const long = Math.hypot(sx, sy, 1);
        const [nx, ny, nz] = [-sx / long, -sy / long, 1 / long];
        const up = -2 * nz * ny;
        const right = 2 * nz * nx;
        // Two long lamps: a white one above, a cool one low behind.
        const above =
          part(up, 0.42, 0.62) * (1 - part(up, 0.86, 1)) * (large ? part(right, 0.75, -0.2) : 0.34);
        const below = part(up, -0.5, -0.8) * 0.5;
        const wet = 0.03 + (1 - nz) ** 2 * 0.16;
        rgba[0] = 255 * (wet + above * 0.86 + below * 0.42) + 3;
        rgba[1] = 255 * (wet + above * 0.89 + below * 0.6) + 3;
        rgba[2] = 255 * (wet * 1.25 + above * 0.96 + below) + 6;
        rgba[3] = 255 * there;
      });
    }

    // The pearl.
    const born = part(p, 0.56, 1);
    if (born === 0) return;
    const size = last.r * (large ? 0.86 : 0.9) * mix(0.55, 1, 1 - (1 - born) ** 2);
    const seen = part(born, 0, 0.45);
    g.save();
    pill(g, 0, 0, w, h);
    g.clip();
    g.globalAlpha = seen;
    // Its light lies on the ink: the whole length of a small one, which has only that to say it is on.
    if (!large) glow(g, last.x, last.y, w * 0.86, [86, 140, 255], (f.dark ? 0.66 : 0.34) * seen);
    glow(g, last.x, last.y, size * 2.1, [150, 190, 255], 0.55 * seen);
    disc(g, last.x, last.y, size + (large ? 2.4 : 0.9));
    g.fillStyle = 'rgb(2 3 6 / 0.85)';
    g.fill();
    disc(g, last.x, last.y, size);
    const pale = blend(hex('#8f98ad'), hex('#ffffff'), born);
    const lit = [-size * 0.3, -size * 0.36] as const;
    g.fillStyle = round(
      g,
      last.x,
      last.y,
      0,
      size * 1.02,
      [
        [0, css(pale)],
        [0.45, css(blend(pale, hex('#e4e9f5'), 0.6))],
        [0.86, css(blend(pale, hex('#a9b4cb'), 0.8))],
        [1, css(blend(pale, hex('#dfe8fb'), 0.8))],
      ],
      lit,
    );
    g.fill();
    g.restore();
  },
};
export default ink;

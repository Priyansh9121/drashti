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
  rimLit,
  shade,
  speck,
  type Drawing,
  type Rgb,
} from './kit';

/*
 * Paper crane: off, a square sheet with its folds pressed in it, in the shade. On, it is lifted, folds itself together,
 * opens its wings and stands at the other end, and the paper it stood on is turned over, leaf by leaf, to its light side.
 */

type Spot = readonly [number, number];
type Facet = readonly [Spot, Spot, Spot];

/**
 * Each fold's three corners as the crane stands, seen from the side as one knows a bird: a wing up, a long tail, and a long
 * neck with its head bent down. Its half height is 1; with each, how light it is; the back ones first.
 */
const CRANE: readonly (readonly [tone: number, corners: Facet])[] = [
  [
    0.34,
    [
      [-0.2, 0.2],
      [0.24, 0.16],
      [-0.06, -0.86],
    ],
  ],
  [
    0.66,
    [
      [-0.6, 0.18],
      [-0.3, 0.02],
      [-1.5, -0.2],
    ],
  ],
  [
    0.5,
    [
      [-0.6, 0.18],
      [-0.44, 0.34],
      [-1.5, -0.2],
    ],
  ],
  [
    0.8,
    [
      [0.66, 0.3],
      [0.28, 0.12],
      [0.98, -0.86],
    ],
  ],
  [
    0.24,
    [
      [0.98, -0.86],
      [0.88, -0.44],
      [1.56, -0.4],
    ],
  ],
  [
    0.6,
    [
      [-0.66, 0.16],
      [0, 0.1],
      [-0.08, 0.6],
    ],
  ],
  [
    0.36,
    [
      [0.68, 0.22],
      [0, 0.1],
      [-0.08, 0.6],
    ],
  ],
  [
    0.96,
    [
      [-0.46, 0.2],
      [0, 0.24],
      [-0.5, -1.18],
    ],
  ],
  [
    0.74,
    [
      [0, 0.24],
      [0.26, 0.16],
      [-0.5, -1.18],
    ],
  ],
];
const S = 0.8;
/** The same folds as they lie in the flat sheet: eighths of it, round its middle. */
const SHEET: readonly Facet[] = [
  [
    [0, 0],
    [0, -S],
    [-S / 2, -S],
  ],
  [
    [0, 0],
    [-S, 0],
    [-S, S],
  ],
  [
    [0, 0],
    [0, S],
    [-S, S],
  ],
  [
    [S, 0],
    [0, 0],
    [S, -S],
  ],
  [
    [0, -S],
    [0, 0],
    [S, -S],
  ],
  [
    [0, S],
    [0, 0],
    [S, S],
  ],
  [
    [S, 0],
    [0, 0],
    [S, S],
  ],
  [
    [-S, 0],
    [0, 0],
    [-S, -S],
  ],
  [
    [0, 0],
    [-S / 2, -S],
    [-S, -S],
  ],
];

/** The light side of the paper, creased along its middle; small, it is lighter still, as light is all it has to say. */
const PAPER = {
  large: [
    [0, '#f2c78d'],
    [0.5, '#fbdcae'],
    [0.5, '#eab877'],
    [1, '#f5cd95'],
  ],
  small: [
    [0, '#ffe6bd'],
    [0.5, '#fff3dc'],
    [0.5, '#ffdda6'],
    [1, '#ffebc8'],
  ],
} as const;

const paperCrane: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#4d4238'), hex('#f1dfc8')],
  paint(f) {
    const { g, w, h, p, large } = f;
    const unit = h / 64;
    const day = glide(part(p, 0.15, 0.95));
    const rim = rimLit(
      large ? ['#a08a70', '#7b6650', '#4b3c2d'] : ['#7d6a56', '#5c4b3b', '#36291e'],
      large ? ['#fff7ea', '#e9d3b5', '#b89a74'] : ['#ffffff', '#ffeccd', '#d8b482'],
      day,
    );
    framed(f, rim, () => {
      const by = large ? 5 : 1.5;
      const leaves = large ? 4 : 3;
      const wide = (w - 2 * by) / leaves;
      for (let i = 0; i < leaves; i++) {
        const left = by + i * wide;
        g.fillStyle = down(g, by, h - by, large ? PAPER.large : PAPER.small);
        g.fillRect(left, 0, wide + 0.5, h);
        // This leaf's dark side, turned up on its left edge and away.
        const turned = part(p, 0.08 + i * (0.5 / leaves), 0.42 + i * (0.5 / leaves));
        if (turned >= 1) continue;
        const now = wide * Math.cos((glide(turned) * Math.PI) / 2);
        const rise = Math.sin(turned * Math.PI) * 3 * unit;
        shade(g, left + now, h / 2, 9 * unit, h * 0.7, 0.4 * bump(turned));
        g.beginPath();
        g.moveTo(left, 0);
        g.lineTo(left + now, -rise);
        g.lineTo(left + now, h + rise);
        g.lineTo(left, h);
        g.closePath();
        const dim = (large ? 1 : 0.62) - 0.35 * bump(turned);
        const brown = (r: number, gr: number, b: number) => css([r * dim, gr * dim, b * dim]);
        g.fillStyle = down(g, by, h - by, [
          [0, brown(92, 74, 57)],
          [0.5, brown(108, 88, 68)],
          [0.5, brown(84, 67, 51)],
          [1, brown(100, 81, 62)],
        ]);
        g.fill();
      }
      // The folds between the leaves.
      for (let i = 1; i < leaves; i++) {
        g.fillStyle = 'rgb(0 0 0 / 0.16)';
        g.fillRect(by + i * wide - 0.6, 0, 0.8, h);
        g.fillStyle = 'rgb(255 255 255 / 0.25)';
        g.fillRect(by + i * wide + 0.2, 0, 0.7, h);
      }
      if (large)
        for (let i = 0; i < 150; i++) {
          g.fillStyle = i % 2 ? 'rgb(255 255 255 / 0.09)' : 'rgb(60 30 0 / 0.06)';
          g.fillRect(speck(i, 1) * w, speck(i, 2) * h, 1 + speck(i, 3) * 2.4, 0.6);
        }
      glow(g, w - h / 2, h * 0.35, h * 1.1, [255, 226, 170], 0.3 * day);
    });

    const base = knob(f, glide(part(p, 0.06, 0.92)) * 0.9, large ? 2 : 1);
    const lifted = bump(part(p, 0.1, 1)) * 5 * unit;
    const size = base.r * mix(large ? 0.94 : 1, large ? 0.84 : 0.86, p);
    const [x, y] = [base.x, base.y - lifted + (large ? 3 : 0.8) * glide(part(p, 0.5, 1))];
    g.save();
    if (!large) {
      g.beginPath();
      g.roundRect(1, 1, w - 2, h - 2, h / 2);
      g.clip();
    }
    shade(
      g,
      x,
      h / 2 + base.r * mix(0.2, 0.78, part(p, 0.4, 1)) + 2 * unit,
      size * mix(1.15, 1, p),
      size * mix(1.05, 0.3, part(p, 0.3, 0.9)),
      0.42,
    );
    const gather = glide(part(p, 0.1, 0.46));
    const opens = glide(part(p, 0.42, 0.92));
    const beat = Math.sin(part(p, 0.6, 1) * Math.PI * 2) * 0.22 * (1 - part(p, 0.6, 1));
    const spot = (from: Spot, to: Spot): Spot => {
      // Flat; then drawn together to a narrow kite on its corner; then out to the crane's own place.
      const turn = gather * (Math.PI / 4);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const kx = (from[0] * c - from[1] * s) * mix(1, 0.42, gather);
      const ky = (from[0] * s + from[1] * c) * mix(1, 0.86, gather);
      const wing = to[1] < -0.9 ? beat : 0;
      return [x + mix(kx, to[0], opens) * size, y + mix(ky, to[1] + wing, opens) * size];
    };
    const folding = part(p, 0.2, 0.55);
    CRANE.forEach(([tone, corners], i) => {
      const flat = SHEET[i];
      if (!flat) return;
      const [a, b, c] = [spot(flat[0], corners[0]), spot(flat[1], corners[1]), spot(flat[2], corners[2])];
      // Its cream side lies up until the folds turn it over; how each fold then meets the light is its tone.
      const cream = blend(
        large ? [196, 184, 164] : [150, 138, 120],
        large ? [214, 203, 184] : [172, 160, 140],
        (i % 2) * 0.5 + 0.25,
      );
      const bright = clamp(tone * 1.08);
      const orange: Rgb = [mix(150, 255, bright), mix(52, 150, bright ** 1.4), mix(18, 84, bright ** 1.6)];
      const paint = css(blend(cream, orange, folding));
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...b);
      g.lineTo(...c);
      g.closePath();
      g.fillStyle = paint;
      g.fill();
      // A hair of its own colour closes the join; while flat, the fold is seen as a line.
      g.lineJoin = 'round';
      g.lineWidth = large ? 0.7 : 0.4;
      g.strokeStyle = folding < 1 ? css(blend([150, 136, 114], orange, folding)) : paint;
      g.stroke();
    });
    g.restore();
  },
};
export default paperCrane;

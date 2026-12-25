import { mix, unit } from '../kit';

/*
 * What the rangoli is made of (alpha.31): rings about an empty middle, each with its own fold, in the way of Gujarat's
 * floors: dotted borders, a lotus, mango leaves in pairs with a bud between them, a chain, and the petals of the rim. Every
 * part is said once, as a distance from the middle (1: the rim) and an angle within its sector, and laid as many times as
 * its ring is folded. In the order they are strewn: what lies uppermost first, then the ground round it.
 */

export type Ink = 'white' | 'yellow' | 'saffron' | 'vermilion' | 'indigo';
export const INKS: Record<Ink, string> = {
  white: '#f8f2e6',
  yellow: '#fbb91c',
  saffron: '#f5831a',
  vermilion: '#d92f17',
  indigo: '#2b43a8',
};
/** The same powders lit from within: each keeps its own colour, where one light over all would make lemon and violet. */
export const ALIGHT: Record<Ink, string> = {
  white: '#fffdf4',
  yellow: '#ffcd42',
  saffron: '#ffa038',
  vermilion: '#ff5530',
  indigo: '#2f55cc',
};

/** From the middle, and about it from the sector's own middle. */
export type Polar = readonly [r: number, a: number];
interface Part {
  ring: number;
  ink: Ink;
  /** How many times it stands round the middle. */
  folds: number;
}
interface Line extends Part {
  kind: 'line';
  path: readonly Polar[];
  wide: number;
}
/** A field, with what is cut out of it; where it has two colours, the one goes over into the other from its inner end. */
interface Field extends Part {
  kind: 'field';
  paths: readonly (readonly Polar[])[];
  into?: Ink;
}
/** A ring laid all round, each sector's piece from its beginning. */
interface Band extends Part {
  kind: 'band';
  from: number;
  to: number;
}
interface Dots extends Part {
  kind: 'dots';
  at: readonly Polar[];
  size: number;
}
export type Shape = Line | Field | Band | Dots;

/** The middle is left free this far out, for the time. */
export const FREE = 0.5;
/** Where each ring ends: all within it is whole when the next is begun. */
export const RINGS = [0.56, 0.71, 0.75, 0.905, 0.945, 1.08] as const;

const TURN = 2 * Math.PI;
const arc = (r: number, folds: number): Polar[] => {
  const steps = Math.max(4, Math.ceil(160 / folds));
  return Array.from({ length: steps + 1 }, (_, i) => [r, (i / steps - 0.5) * (TURN / folds)]);
};
/** A lotus petal: from a narrower foot, widest below its middle, to a point. `half`: half its width, as an angle. */
function petal(from: number, to: number, half: number, foot = 0.62): Polar[] {
  const side = Array.from({ length: 19 }, (_, i): Polar => {
    const q = i / 18;
    const wide =
      q < 0.42
        ? mix(foot, 1, Math.sin(((q / 0.42) * Math.PI) / 2))
        : Math.max(0, Math.cos((((q - 0.42) / 0.58) * Math.PI) / 2)) ** 1.08;
    return [mix(from, to, q), half * wide];
  });
  return [
    ...side,
    ...side
      .slice(0, -1)
      .reverse()
      .map(([r, a]): Polar => [r, -a]),
  ];
}
/**
 * A mango leaf: round at its foot, its tip curled over. About the point (`r`, `a`), `size` its half width, curling to the
 * side `way` (1 or -1); `inner`: the same leaf that much smaller within it.
 */
function mango(r: number, a: number, size: number, way: number, inner = 1): Polar[] {
  const spine: [number, number, number][] = [];
  let [x, y] = [0, -1];
  const steps = 34;
  for (let i = 0; i <= steps; i++) {
    const q = i / steps;
    const heading = 1.62 - 3.5 * q ** 2.5;
    spine.push([x, y, heading]);
    x += (Math.cos(heading) * 3.25) / steps;
    y += (Math.sin(heading) * 3.25) / steps;
  }
  const wide = (q: number): number =>
    inner *
    (q < 0.3
      ? Math.sqrt(Math.max(0, 1 - ((0.3 - q) / 0.3) ** 2))
      : (1 - unit((q - 0.3) / 0.7) ** 1.25) ** 1.1);
  const edge = (side: number): Polar[] =>
    spine.map(([px, py, heading], i): Polar => {
      const q = i / steps;
      // A smaller one keeps clear of the foot and the tip.
      const at = mix(0.5 * (1 - inner) * 0.55, 1 - (1 - inner) * 0.42, q);
      const own = spine[Math.round(at * steps)] ?? [px, py, heading];
      const w = wide(q) * side;
      return [
        r + (own[1] + Math.sin(own[2] + Math.PI / 2) * w) * size,
        a + (way * (own[0] + Math.cos(own[2] + Math.PI / 2) * w) * size) / r,
      ];
    });
  return [...edge(-1), ...edge(1).slice(0, -1).reverse()];
}
const closed = (path: readonly Polar[]): Polar[] => [...path, ...path.slice(0, 1)];
/** So many dots over a sector, about its middle. */
const dots = (r: number, folds: number, many: number, off = 0): Polar[] =>
  Array.from({ length: many }, (_, i) => [r, ((i + 0.5) / many - 0.5 + off / many) * (TURN / folds)]);
const circle = (ring: number, r: number): Line => ({
  kind: 'line',
  ring,
  ink: 'white',
  folds: 16,
  path: arc(r, 16),
  wide: 0.0088,
});
const BOTH = [1, -1] as const;

const LOTUS = petal(0.57, 0.697, 0.121, 0.5);
const [AT, ASIDE, SIZE] = [0.812, 0.215, 0.047];
const leaf = (way: number, inner = 1): Polar[] => mango(AT, way * ASIDE, SIZE, -way, inner);
const BUD = petal(0.768, 0.886, 0.07, 0.42);
const SEPALS = BOTH.map((way) =>
  petal(0.764, 0.836, 0.045, 0.4).map(([r, a]): Polar => [r, a + way * (0.045 + (r - 0.764) * 0.95)]),
);
const RIM = petal(0.952, 1.034, 0.0585, 0.7);
const strand = (way: number): Polar[] =>
  Array.from({ length: 41 }, (_, i): Polar => [
    0.9245 + way * 0.0105 * Math.cos((i / 40) * TURN * 2),
    (i / 40 - 0.5) * (TURN / 16),
  ]);

/** All of it, in the order it is strewn. */
export const SHAPES: readonly Shape[] = [
  // The border of the empty middle.
  circle(0, 0.508),
  { kind: 'dots', ring: 0, ink: 'yellow', folds: 16, at: dots(0.5305, 16, 2), size: 0.0108 },
  circle(0, 0.553),
  // The lotus: two dozen petals on indigo.
  { kind: 'line', ring: 1, ink: 'white', folds: 24, path: closed(LOTUS), wide: 0.0078 },
  circle(1, 0.7045),
  { kind: 'field', ring: 1, ink: 'vermilion', folds: 24, paths: [petal(0.576, 0.655, 0.062, 0.5)] },
  { kind: 'field', ring: 1, ink: 'saffron', into: 'yellow', folds: 24, paths: [LOTUS] },
  { kind: 'dots', ring: 1, ink: 'white', folds: 24, at: [[0.682, TURN / 48]], size: 0.0098 },
  {
    kind: 'field',
    ring: 1,
    ink: 'indigo',
    folds: 24,
    paths: [[...arc(0.557, 24), ...arc(0.7, 24).reverse()], LOTUS],
  },
  // A band of deep yellow.
  { kind: 'dots', ring: 2, ink: 'vermilion', folds: 16, at: dots(0.7265, 16, 2), size: 0.0112 },
  { kind: 'band', ring: 2, ink: 'yellow', folds: 16, from: 0.709, to: 0.744 },
  circle(2, 0.7465),
  // Mango leaves in pairs, a bud between them.
  ...BOTH.map((way): Line => ({
    kind: 'line',
    ring: 3,
    ink: 'white',
    folds: 8,
    path: closed(leaf(way)),
    wide: 0.0078,
  })),
  ...BOTH.map((way): Dots => ({
    kind: 'dots',
    ring: 3,
    ink: 'white',
    folds: 8,
    at: [[AT - 0.017, way * ASIDE]],
    size: 0.0125,
  })),
  ...BOTH.map((way): Field => ({
    kind: 'field',
    ring: 3,
    ink: 'yellow',
    folds: 8,
    paths: [leaf(way, 0.56)],
  })),
  ...BOTH.map((way): Field => ({ kind: 'field', ring: 3, ink: 'vermilion', folds: 8, paths: [leaf(way)] })),
  { kind: 'line', ring: 3, ink: 'white', folds: 8, path: closed(BUD), wide: 0.0074 },
  { kind: 'field', ring: 3, ink: 'vermilion', into: 'yellow', folds: 8, paths: [BUD] },
  ...SEPALS.map((path): Field => ({ kind: 'field', ring: 3, ink: 'indigo', folds: 8, paths: [path] })),
  // Between the pairs a flower of dots.
  { kind: 'dots', ring: 3, ink: 'vermilion', folds: 8, at: [[0.826, TURN / 16]], size: 0.0165 },
  {
    kind: 'dots',
    ring: 3,
    ink: 'yellow',
    folds: 8,
    at: Array.from({ length: 8 }, (_, i): Polar => {
      const about = (i / 8) * TURN;
      return [0.826 + 0.0345 * Math.cos(about), TURN / 16 + (0.0345 * Math.sin(about)) / 0.826];
    }),
    size: 0.0122,
  },
  {
    kind: 'dots',
    ring: 3,
    ink: 'white',
    folds: 8,
    at: [
      [0.8815, TURN / 16],
      [0.7705, TURN / 16],
      [0.885, 0.1],
      [0.885, -0.1],
    ],
    size: 0.0084,
  },
  circle(3, 0.9015),
  // The chain: two strands that cross, a dot in each of its links.
  ...BOTH.map((way): Line => ({
    kind: 'line',
    ring: 4,
    ink: 'white',
    folds: 16,
    path: strand(way),
    wide: 0.0062,
  })),
  { kind: 'dots', ring: 4, ink: 'yellow', folds: 16, at: dots(0.9245, 16, 4, 0.5), size: 0.0056 },
  { kind: 'band', ring: 4, ink: 'indigo', folds: 16, from: 0.904, to: 0.943 },
  circle(4, 0.9455),
  // The petals of the rim.
  { kind: 'line', ring: 5, ink: 'white', folds: 48, path: closed(RIM), wide: 0.0066 },
  { kind: 'field', ring: 5, ink: 'yellow', folds: 48, paths: [petal(0.955, 0.998, 0.027, 0.7)] },
  { kind: 'field', ring: 5, ink: 'vermilion', into: 'saffron', folds: 48, paths: [RIM] },
  { kind: 'dots', ring: 5, ink: 'white', folds: 48, at: [[1.0495, 0]], size: 0.0088 },
  { kind: 'dots', ring: 5, ink: 'saffron', folds: 48, at: [[1.0155, TURN / 96]], size: 0.0078 },
];

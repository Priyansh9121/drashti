import {
  blend,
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
  pill,
  speck,
  type Drawing,
  type Face,
  type Rgb,
} from './kit';

/*
 * Neon: a sign of glass tubes on a dark wall. Off, a thin ice blue and the word "off" in it. On, the ring runs across,
 * the tube warms, flickers twice and holds: amber, and the word "on". Two flickers and no more, of a sign this small.
 */

const ICE: Rgb = [92, 176, 255];
const AMBER: Rgb = [255, 158, 44];

/** The amber's strength on the way: two short tries, then it holds. */
function warmed(p: number): number {
  if (p < 0.42) return 0;
  if (p < 0.5) return 0.75 * part(p, 0.42, 0.46);
  if (p < 0.58) return 0.22;
  if (p < 0.68) return 0.95 * part(p, 0.58, 0.61);
  if (p < 0.74) return 0.4;
  return mix(0.4, 1, glide(part(p, 0.74, 0.92)));
}

/** What burns in the tubes now: ice blue to the left of `edge`, amber to the right of it, each as strongly as it does. */
interface Gas {
  ice: number;
  amber: number;
  /** Where the one gives way to the other, 0 to 1 of the switch. */
  edge: number;
}
/** A paint across the whole switch in both gases; `pale` whitens it, `faint` is how much of it is seen. */
function inTube(
  { g, w }: Face,
  { ice, amber, edge }: Gas,
  pale: number,
  faint: number,
  glass: Rgb | null,
): CanvasGradient {
  const paint = g.createLinearGradient(0, 0, w, 0);
  for (const [colour, power, at] of [
    [ICE, ice, edge - 0.16],
    [AMBER, amber, edge + 0.16],
  ] as const) {
    const burning = blend(colour, [255, 255, 255], pale);
    // Unlit, a tube is grey glass; a light that is only light is not there at all.
    paint.addColorStop(
      clamp(at),
      glass ? css(blend(glass, burning, power), mix(0.6, 1, power) * faint) : css(burning, power * faint),
    );
  }
  return paint;
}
/** One tube: the light round it, its colour, and its white-hot middle. */
function tube(f: Face, stroke: (wide: number, paint: CanvasGradient) => void, gas: Gas, thick: number): void {
  const { g } = f;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  stroke(thick, inTube(f, gas, 0, 1, [74, 80, 96]));
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const [wide, faint] of f.large ? LIGHT.large : LIGHT.small)
    stroke(thick * wide, inTube(f, gas, 0, faint, null));
  g.restore();
  stroke(thick * 0.42, inTube(f, gas, 0.82, 1, [150, 158, 176]));
}
/** The light round a tube: how many times as wide as it, and how strong. */
const LIGHT = {
  large: [
    [6.5, 0.09],
    [4.2, 0.13],
    [2.5, 0.24],
  ],
  small: [
    [4.6, 0.12],
    [2.6, 0.26],
  ],
} as const;

// The two words, each one bent tube, drawn by hand: 28 wide and 20 tall.
const ON =
  'M8 6.5C4.4 5.6 1.4 9.4 2 12.8C2.5 15.8 6.4 16 8.6 13.2C10.8 10.4 10.6 7.2 8 6.5C10.2 9.4 13 9.2 15 7.2C15.6 9.6 14.4 12.4 13.6 15C15 11 17.8 7.4 20 7.4C22.2 7.4 20.4 11 20 13C19.7 15.2 22 15.2 25 12.4';
const OFF =
  'M7 7C3.6 6.2 1 9.6 1.4 12.6C1.8 15.4 5.2 15.6 7.2 13C9.2 10.4 9.2 7.6 7 7C9.4 9.6 12 9 13.8 6.4C15.8 3.4 17 .8 15.4 .8C13.6 .8 12.8 6 12.4 10.4C12 15 11.2 19.4 10 19.2C8.8 19 10.4 14.6 14 12.4C17 10.6 20 8.4 22 5.2C23.8 2.4 24.4 .8 23 .8C21.2 .8 20.6 6 20.2 10.4C19.8 15 19 19.4 17.8 19.2C16.6 19 18.4 14.6 22.4 12.4L26.4 10.6';
let words: { on: Path2D; off: Path2D } | null = null;

const neon: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#0e1118'), hex('#2a1b10')],
  around(f) {
    const { g, w, h } = f;
    const hot = warmed(f.p);
    // The wall it hangs on: bricks, seen only where its light falls.
    const colour = blend(ICE, AMBER, hot);
    g.fillStyle = css(colour, mix(0.05, 0.1, hot));
    for (let row = -4; row * 7 < h + 28; row++)
      for (let n = -3; n * 17 < w + 40; n++)
        if (speck(n, row) > 0.25) g.fillRect(n * 17 + (row % 2) * 8.5, row * 7, 16, 6);
    glow(g, w / 2, h / 2, h * 1.7, colour, mix(0.12, 0.42, hot));
  },
  paint(f) {
    const { g, w, h, p, large } = f;
    const hot = warmed(p);
    const gas: Gas = {
      ice: (large ? 0.62 : 0.5) * (1 - part(p, 0.28, 0.66)),
      amber: hot,
      edge: mix(1.2, -0.2, part(p, 0.1, 0.66)),
    };
    const colour = blend(ICE, AMBER, part(p, 0.3, 0.6));
    const power = Math.max(hot, gas.ice);
    const thick = large ? 2.5 : 1.5;
    const by = large ? 10 : 3.2;
    const along = (path: () => void) => (wide: number, paint: CanvasGradient) => {
      path();
      g.lineWidth = wide;
      g.strokeStyle = paint;
      g.stroke();
    };
    framed(f, ['#4a4550', '#2b2830', '#141217'], () => {
      g.fillStyle = down(g, 0, h, [
        [0, '#07070a'],
        [1, css(blend(hex('#12151d'), hex('#2b1808'), hot))],
      ]);
      g.fillRect(0, 0, w, h);
      const r = h / 2 - by;
      const x = mix(by + r, w - by - r, glide(part(p, 0, 0.62)));
      const sign = along(() => {
        pill(g, by, by, w - 2 * by, h - 2 * by);
      });
      const ring = along(() => {
        disc(g, x, h / 2, r);
      });
      glow(g, w / 2, h / 2, h * 1.2, colour, 0.22 * power);
      tube(f, sign, gas, thick);
      if (!large) {
        // Small, the ring is a lamp: its whole middle is alight.
        disc(g, x, h / 2, r);
        g.fillStyle = css(blend(hex('#1b2130'), blend(AMBER, [255, 255, 255], 0.55), hot));
        g.fill();
        glow(g, x, h / 2, r * 1.9, AMBER, 0.8 * hot);
        tube(f, ring, gas, thick);
        return;
      }
      words ??= { on: new Path2D(ON), off: new Path2D(OFF) };
      const word = (bent: Path2D, left: number, burns: Partial<Gas>, edge: number) => {
        const stroke = (wide: number, paint: CanvasGradient) => {
          g.save();
          g.strokeStyle = paint;
          g.translate(left, h / 2 - 12.5);
          g.scale(1.25, 1.25);
          g.lineWidth = wide / 1.25;
          g.stroke(bent);
          g.restore();
        };
        tube(f, stroke, { ice: 0, amber: 0, edge, ...burns }, 1.9);
      };
      word(words.on, 24, { amber: hot * part(x, 58, 76) }, -0.2);
      word(words.off, w - 58, { ice: 0.8 * (1 - part(p, 0.12, 0.42)) }, 1.2);
      disc(g, x, h / 2, r + 1);
      g.fillStyle = css(blend(hex('#0b0d13'), hex('#1d1108'), hot), 0.9);
      g.fill();
      glow(g, x, h / 2, r * 1.5, colour, mix(0.12, 0.4, hot) * power);
      tube(f, ring, gas, thick);
      // The clips that hold it to the wall.
      for (const at of [0.3, 0.5, 0.7])
        for (const y of [by, h - by]) {
          g.fillStyle = '#17171c';
          g.beginPath();
          g.roundRect(w * at - 2, y - 3, 4, 6, 1);
          g.fill();
          g.fillStyle = 'rgb(255 255 255 / 0.25)';
          g.fillRect(w * at - 1.5, y - 2.5, 3, 0.8);
        }
    });
  },
};
export default neon;

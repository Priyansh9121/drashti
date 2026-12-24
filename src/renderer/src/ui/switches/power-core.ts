import {
  blend,
  bump,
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
  speck,
  type Drawing,
  type Rgb,
  type Rim,
} from './kit';

/*
 * Power core: a wheel of brass and glass in a wall of steel plates. Off, the plates are shut and the core is cold. On, it
 * turns across, its ten cells charge one after another, and the plates part before the light behind them.
 */

const LIGHT: Rgb = [126, 188, 255];
const HOT: Rgb = [238, 246, 255];
const STEEL: Rim = ['#a7adb8', '#5d636f', '#2a2e36'];
const BRASS = ['#ffe2a3', '#c8923c', '#6b4513'] as const;

/** The steel of the plates above and below, down each of them. */
const UPPER = [
  [0, '#3a4150'],
  [0.72, '#59637a'],
  [1, '#2d3340'],
] as const;
const LOWER = [
  [0, '#4b5468'],
  [0.4, '#363d4c'],
  [1, '#1a1e27'],
] as const;

const powerCore: Drawing = {
  ms: { small: 580, large: 900 },
  room: [hex('#15161a'), hex('#142334')],
  around(f) {
    glow(f.g, f.w - f.h / 2, f.h / 2, f.h * 1.5, LIGHT, 0.4 * part(f.p, 0.6, 1));
  },
  paint(f) {
    const { g, w, h, p, large } = f;
    const unit = h / 64;
    const k = knob(f, glide(part(p, 0, 0.78)), large ? 1.5 : 0.6);
    const charge = part(p, 0.12, 0.88);
    const full = glide(part(p, 0.72, 1));
    /** How far the plates over a place have parted: those next to the wheel go last. Small, they go nearly all the way. */
    const most = large ? 12.5 : 8.6;
    const open = (x: number): number => {
      const late = 0.16 * (x / w);
      return most * glide(part(p, 0.28 + late, 0.8 + late));
    };
    const lit = part(p, 0.4, 1);
    framed(f, large ? STEEL : rimLit(STEEL, ['#f2f9ff', '#b9d3ea', '#5f7f9c'], lit), () => {
      // The light behind the plates.
      g.fillStyle = '#05080d';
      g.fillRect(0, 0, w, h);
      const beam = lit;
      const edges = css(blend(hex('#0a2036'), large ? [40, 128, 220] : [96, 164, 250], beam));
      g.fillStyle = down(g, h / 2 - most - 2, h / 2 + most + 2, [
        [0, edges],
        [0.5, css(blend(hex('#0d2a45'), HOT, beam))],
        [1, edges],
      ]);
      g.fillRect(0, h / 2 - most - 2, w, 2 * most + 4);
      if (large)
        for (let i = 0; i < 5; i++)
          glow(g, 16 + i * 17, h / 2, 9, HOT, 0.5 * beam * (0.6 + 0.4 * speck(i, 2)));
      const plate = large ? 23 : 11;
      const brass = css(blend(large ? [172, 128, 60] : [116, 88, 46], [255, 236, 200], beam));
      const [seam, light, edge] = large ? [1, 0.8, 1.8] : [0.6, 0.4, 0.9];
      for (let left = plate * -0.45; left < w; left += plate) {
        const by = open(left + plate / 2);
        // The upper one and the lower one, each with a dark seam, a light one, and an edge of brass the light catches.
        for (const [from, to, stops] of [
          [0, h / 2 - by, UPPER],
          [h / 2 + by, h, LOWER],
        ] as const) {
          g.fillStyle = down(g, from, to, stops);
          g.fillRect(left, from, plate + 0.5, to - from);
          g.fillStyle = 'rgb(5 7 12 / 0.75)';
          g.fillRect(left, from, seam, to - from);
          g.fillStyle = 'rgb(255 255 255 / 0.14)';
          g.fillRect(left + seam, from, light, to - from);
          g.fillStyle = brass;
          g.fillRect(left, from === 0 ? to - edge : from, plate + 0.5, edge);
        }
      }
      if (!large) {
        // Cold, the whole small wall is in the shade.
        g.fillStyle = css([6, 9, 15], 0.42 * (1 - beam));
        g.fillRect(0, 0, w, h);
      }
      if (large) glow(g, k.x - 40, h / 2, 62, LIGHT, 0.35 * beam);

      // The wheel.
      shade(g, k.x, k.y + 4 * unit, k.r * 1.2, k.r * 1.12, 0.6);
      glow(g, k.x, k.y, k.r * 1.7, LIGHT, 0.85 * full);
      disc(g, k.x, k.y, k.r);
      const cold = (paint: string) =>
        large ? paint : css(blend(hex(paint), [52, 44, 34], 0.45 * (1 - beam)));
      g.fillStyle = down(g, k.y - k.r, k.y + k.r, [
        [0, cold(BRASS[0])],
        [0.45, cold(BRASS[1])],
        [1, cold(BRASS[2])],
      ]);
      g.fill();
      disc(g, k.x, k.y, k.r * 0.86);
      g.fillStyle = down(g, k.y - k.r, k.y + k.r, [
        [0, '#2b1c0b'],
        [1, '#0c0f15'],
      ]);
      g.fill();
      const turn = ((k.x - knob(f, 0).x) / k.r) * 0.9;
      const cells = large ? 10 : 6;
      for (let i = 0; i < cells; i++) {
        const charged = part(charge * cells, i, i + 1);
        const from = -Math.PI / 2 + (i / cells) * Math.PI * 2 + turn;
        const span = (Math.PI * 2) / cells;
        g.beginPath();
        g.arc(k.x, k.y, k.r * 0.79, from + span * 0.12, from + span * 0.88);
        g.arc(k.x, k.y, k.r * (large ? 0.54 : 0.46), from + span * 0.82, from + span * 0.18, true);
        g.closePath();
        g.fillStyle = css(blend(hex('#3a2f1e'), blend(LIGHT, HOT, large ? 0.55 : 0.9), charged));
        g.fill();
      }
      disc(g, k.x, k.y, k.r * (large ? 0.46 : 0.4));
      g.fillStyle = down(g, k.y - k.r / 2, k.y + k.r / 2, [
        [0, BRASS[1]],
        [1, BRASS[2]],
      ]);
      g.fill();
      const heart = k.r * (large ? 0.37 : 0.4);
      disc(g, k.x, k.y, heart);
      g.fillStyle = round(g, k.x, k.y, 0, heart, [
        [0, css(blend(hex('#39414f'), [255, 255, 255], charge))],
        [0.55, css(blend(hex('#1e242e'), HOT, charge))],
        [1, css(blend(hex('#0d1016'), LIGHT, charge))],
      ]);
      g.fill();
      if (large) {
        for (let i = 0; i < 8; i++) {
          const at = (i / 8) * Math.PI * 2 + turn;
          disc(g, k.x + Math.cos(at) * k.r * 0.93, k.y + Math.sin(at) * k.r * 0.93, 0.9);
          g.fillStyle = 'rgb(60 36 8 / 0.8)';
          g.fill();
        }
        // Sparks as it charges, none before and none after.
        const live = bump(part(p, 0.3, 0.95));
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.lineWidth = 0.6;
        for (let i = 0; i < 7; i++) {
          const at = speck(i, Math.floor(p * 22)) * Math.PI * 2;
          g.beginPath();
          let far = k.r;
          g.moveTo(k.x + Math.cos(at) * far, k.y + Math.sin(at) * far);
          for (let n = 1; n < 4; n++) {
            far += 1.6 + 1.8 * speck(i, 31);
            const bend = at + (speck(i * 4 + n, Math.floor(p * 22)) - 0.5) * 0.5;
            g.lineTo(k.x + Math.cos(bend) * far, k.y + Math.sin(bend) * far);
          }
          g.strokeStyle = css(HOT, 0.85 * live);
          g.stroke();
        }
        g.restore();
      }
      glow(g, k.x, k.y, k.r * mix(0.6, 1.25, full), HOT, 0.75 * full);
    });
  },
};
export default powerCore;

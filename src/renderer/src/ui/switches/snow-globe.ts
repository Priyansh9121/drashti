import {
  beneath,
  blend,
  bump,
  clamp,
  css,
  disc,
  framed,
  glide,
  hex,
  knob,
  mix,
  part,
  pixels,
  rimLit,
  speck,
  type Drawing,
  type Face,
  type Rgb,
} from './kit';

/*
 * Snow globe: a ball of glass before a small house in the snow, all of it drawn in squares as in an old game. Off, a
 * starry night. On, the ball rolls across, its snow is thrown up and settles, and it is a golden evening with the lamps
 * lit in the house.
 */

const both = (night: string, evening: string): readonly [Rgb, Rgb] => [hex(night), hex(evening)];
const SKY = [
  both('#070c24', '#4f86c6'),
  both('#0a1230', '#86aed6'),
  both('#0e1a40', '#cfcdbf'),
  both('#13224f', '#ffd08a'),
  both('#192b60', '#ffac52'),
  both('#20356f', '#ff8f3a'),
] as const;
const PAINT = {
  far: both('#1c2c5c', '#c06f3c'),
  farSnow: both('#3a4f8c', '#ffdca8'),
  snow: both('#4c62a0', '#fff3de'),
  snowLow: both('#374a84', '#f0cfa2'),
  roof: both('#5b71ae', '#fffaf0'),
  tile: both('#16204a', '#7a3b22'),
  wall: both('#2a3766', '#e2a766'),
  wallLow: both('#222d57', '#c98c4d'),
  door: both('#111936', '#6b3518'),
  lamp: both('#566088', '#fff0a0'),
  pine: both('#12264a', '#3d5470'),
  pineLit: both('#1c3560', '#55708f'),
  trunk: both('#0e1733', '#5c3a20'),
  moon: both('#f4f2dc', '#f4f2dc'),
  sun: both('#fff6c8', '#fff6c8'),
} as const;

/** What stands in one square of the picture, `cols` wide and `rows` high; `day` is 1 in the evening's light. */
function square(i: number, j: number, cols: number, rows: number, day: number, large: boolean): Rgb {
  const at = (paint: readonly [Rgb, Rgb]) => blend(paint[0], paint[1], day);
  if (!large) return smallSquare(i, j, rows, at);
  const land = Math.round(rows * 0.74 - 1.2 * Math.sin(i * 0.09 + 0.6));
  // The house.
  const [hx, hy] = [i - Math.round(cols * 0.09), j - (land - 13)];
  const wide = 13;
  if (hx >= 0 && hx < wide && hy >= 0 && hy < 14) {
    if (hy < 7) {
      const half = hy + 1;
      const off = Math.abs(hx - 6);
      if (hx === 9 && hy >= 0 && hy < 4 && off >= half) return at(PAINT.tile);
      if (off <= half) return at(off >= half - 1 || hy < 2 ? PAINT.roof : PAINT.tile);
    } else if (hx > 0 && hx < wide - 1) {
      if (hx >= 5 && hx <= 7 && hy >= 10) return at(PAINT.door);
      if ((hx === 2 || hx === 3 || hx === 9 || hx === 10) && (hy === 9 || hy === 10)) return at(PAINT.lamp);
      return at(hy % 2 ? PAINT.wall : PAINT.wallLow);
    }
  }
  // The pine.
  const [tx, ty] = [i - Math.round(cols * 0.86), j - (land - 15)];
  if (ty >= 0 && ty < 13) {
    const tier = ty % 4;
    const half = 1 + Math.floor(ty / 4) + tier * 0.8;
    if (Math.abs(tx) <= half)
      return at(
        tier === 0 || (tx < 0 && Math.abs(tx) > half - 1) ? PAINT.roof : tx < 1 ? PAINT.pineLit : PAINT.pine,
      );
  }
  if (ty >= 13 && ty < 16 && Math.abs(tx) < 1) return at(PAINT.trunk);
  if (j >= land)
    return at(j === land || speck(i, j) > 0.82 ? PAINT.snow : j > land + 2 ? PAINT.snowLow : PAINT.snow);
  // Hills far off, snow on their tops.
  const hill = rows * 0.6 - rows * 0.14 * Math.sin(i * 0.105 + 1.7) - rows * 0.06 * Math.sin(i * 0.27);
  if (j >= hill) return at(j < hill + 1.4 ? PAINT.farSnow : PAINT.far);
  // The sun low over them, or the moon.
  const sun = Math.hypot(i - cols * 0.47, j - rows * mix(1.3, 0.36, glide(day)));
  if (sun < rows * 0.13) return at(PAINT.sun);
  const moon = Math.hypot(i - cols * 0.7, j - rows * mix(0.24, -0.2, part(day, 0, 0.6)));
  if (moon < rows * 0.095) return at(PAINT.moon);
  const sky = (j / hill) * SKY.length + (((i + j) % 2) - 0.5) * 0.5;
  const colour = at(SKY[clamp(Math.floor(sky), 0, SKY.length - 1)] ?? SKY[0]);
  const star = speck(i * 3 + 1, j * 7 + 2);
  const lit = day < 0.5 && star > 0.972 ? (1 - 2 * day) * (star > 0.988 ? 0.95 : 0.55) : 0;
  const near = clamp(1 - sun / (rows * 0.42)) * day * 0.6;
  return blend(blend(colour, [255, 255, 255], lit), [255, 232, 170], near);
}

/** Small, one thing and no more: the house in the snow under a clear sky, dark by night and lit in the evening. */
function smallSquare(i: number, j: number, rows: number, at: (paint: readonly [Rgb, Rgb]) => Rgb): Rgb {
  const land = rows - 6;
  const [x, y] = [i - 5, j - (land - 11)];
  const off = Math.abs(x - 6);
  if (y >= 0 && y < 6 && off <= y + 1) return at(off >= y || y === 0 ? PAINT.roof : PAINT.tile);
  if (y >= 6 && y < 11 && off < 5) return at(off < 2 && y < 10 ? PAINT.lamp : PAINT.wallLow);
  if (j >= land) return at(j === land ? PAINT.snow : PAINT.snowLow);
  // No squares in the sky here: at this size they would only be stripes.
  const high = (j / land) * (SKY.length - 1);
  const [above, below] = [SKY[Math.floor(high)] ?? SKY[0], SKY[Math.ceil(high)] ?? SKY[0]];
  return blend(at(above), at(below), high % 1);
}

const snowGlobe: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#1a1f33'), hex('#d8b48c')],
  paint(f) {
    const { g, w, h, p, large } = f;
    const day = glide(part(p, 0.1, 0.9));
    const rim = rimLit(['#8c8f9c', '#5a5d6b', '#30323e'], ['#fdf4e8', '#d8c4ad', '#9d8468'], day);
    framed(f, rim, () => {
      const size = large ? 2 : 1;
      const [cols, rows] = [Math.ceil(w / size), Math.ceil(h / size)];
      const sheet = g.canvas.ownerDocument.createElement('canvas');
      sheet.width = cols;
      sheet.height = rows;
      const small = sheet.getContext('2d');
      if (!small) return;
      const image = small.createImageData(cols, rows);
      for (let j = 0, n = 0; j < rows; j++)
        for (let i = 0; i < cols; i++, n += 4) {
          const colour = square(i, j, cols, rows, day, large);
          image.data[n] = colour[0];
          image.data[n + 1] = colour[1];
          image.data[n + 2] = colour[2];
          image.data[n + 3] = 255;
        }
      small.putImageData(image, 0, 0);
      g.imageSmoothingEnabled = false;
      g.drawImage(sheet, 0, 0, cols * size, rows * size);
      g.imageSmoothingEnabled = true;
      globe(f, day);
    });
  },
};

/** The ball: what is behind it, larger and drawn together at its edge; its snow; and the light on the glass. */
function globe(f: Face, day: number): void {
  const { g, p, large } = f;
  const k = knob(f, glide(part(p, 0.04, 0.94)), large ? 1.5 : 0.5);
  const { x, y, r } = k;
  const box = { x: x - r - 1, y: y - r - 1, w: 2 * r + 2, h: 2 * r + 2 };
  const seen = beneath(f, box);
  pixels(f, box, (px, py, rgba) => {
    const [u, v] = [(px - x) / r, (py - y) / r];
    const far = Math.hypot(u, v);
    const cover = clamp((1 - far) * r * f.dpr + 0.5);
    if (cover <= 0) return;
    const bend = 0.6 + 0.4 * far ** 3;
    const [a, b, c] = seen(x + u * r * bend, y + v * r * bend);
    const edge = part(far, 0.74, 1);
    const lift = clamp(
      mix(large ? 0.05 : 0.14, large ? 0.12 : 0.34, day) +
        clamp(-0.5 * u - 0.8 * v) * edge * 0.55 +
        clamp(0.5 * u + 0.8 * v) * edge * 0.3,
    );
    const dark = part(far, large ? 0.84 : 0.7, 1) * (large ? 0.34 : 0.55);
    rgba[0] = mix(a, 255, lift) * (1 - dark);
    rgba[1] = mix(b, 255, lift) * (1 - dark);
    rgba[2] = mix(c, 255, lift) * (1 - dark * 0.8);
    rgba[3] = 255 * cover;
  });
  g.save();
  disc(g, x, y, r - (large ? 1.5 : 0.8));
  g.clip();
  const wild = bump(part(p, 0.04, 1)) ** 0.8;
  const flakes = large ? 46 : 7;
  for (let i = 0; i < flakes; i++) {
    // At rest it lies at the foot of the ball; thrown up, it goes round, and comes down again.
    const lies = (speck(i, 1) - 0.5) * 1.5;
    const heap = 0.93 - lies * lies * 0.42 - speck(i, 2) * 0.13;
    const at = speck(i, 3) * Math.PI * 2 + p * (4 + 5 * speck(i, 4));
    const far = 0.85 * Math.sqrt(speck(i, 5));
    disc(
      g,
      x + mix(lies, Math.cos(at) * far, wild) * r,
      y + mix(heap, Math.sin(at) * far, wild) * r,
      (large ? 0.8 : 0.75) + speck(i, 6) * (large ? 0.9 : 0.35),
    );
    g.fillStyle = css(blend([176, 196, 240], [255, 255, 255], mix(day, 1, wild * 0.6)), 0.95);
    g.fill();
  }
  g.restore();
  g.lineCap = 'round';
  const strong = mix(0.6, 1, day);
  g.beginPath();
  g.arc(x, y, r * 0.8, Math.PI * 1.06, Math.PI * 1.4);
  g.lineWidth = large ? 2.8 : 1.6;
  g.strokeStyle = css([255, 255, 255], 0.92 * strong);
  g.stroke();
  disc(g, x + r * 0.5, y - r * 0.5, large ? 1.6 : 0.7);
  g.fillStyle = css([255, 255, 255], 0.85 * strong);
  g.fill();
  disc(g, x, y, r - (large ? 0.6 : 0.45));
  g.lineWidth = large ? 1.2 : 0.9;
  g.strokeStyle = css(blend([150, 172, 226], [255, 255, 255], day), 0.85);
  g.stroke();
}

export default snowGlobe;

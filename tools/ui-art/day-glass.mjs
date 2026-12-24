// The glass of the sun switch (src/renderer/src/ui/switches), drawn once and kept as a picture: four pills, four knobs, four
// round keys, and what has a soft edge in the knob's sign. Its soft edges are gradients, which the window itself does not
// draw: each new one can hold a computer without a graphics chip the first time (tests/e2e/measured-ways.ts).
//
//   node_modules/.bin/electron tools/ui-art/day-glass.mjs
//
//   src/renderer/src/assets/day/glass.webp         the small switch at 2x
//   src/renderer/src/assets/day/glass-large.webp   the large one in Appearance at 2x
//
// Everything is in hundredths of the pill's height; day-sheet.ts says where each part lies, and is read here.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow } from 'electron';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Pixels to a hundredth: the pill is 32 px high in the top bar and 104 in Appearance, drawn for two pixels to one. */
const SIZES = { glass: 0.64, 'glass-large': 2.08 };
/** Drawn so many times larger and averaged: the fine noise of a gradient goes, and what is left packs better. */
const FINE = 4;
/** Where each part lies (day-sheet.ts: one line to a part). */
const sheet = readFileSync(join(ROOT, 'src', 'renderer', 'src', 'ui', 'switches', 'day-sheet.ts'), 'utf8');
const [WIDE, HIGH] = (/SHEET = \[([\d.]+), ([\d.]+)\]/u.exec(sheet) ?? []).slice(1).map(Number);
const CELLS = Object.fromEntries(
  [...sheet.matchAll(/^ {2}(\w+): \[([\d., ]+)\],/gmu)].map(([, part, at]) => [
    part,
    at.split(', ').map(Number),
  ]),
);

/**
 * The four glasses, as pill and as knob: the pill's ground from left to right and the soft light that lies in it; its
 * edge, from the upper left to the lower right; the knob from top to foot, the dark that runs round inside its edge, and
 * the edge itself; and the light that comes through the knob, from its lower right.
 */
const GLASS = [
  {
    ground: [
      [0, '#eeb35f'],
      [0.3, '#f5cf92'],
      [0.62, '#f3e0c0'],
      [1, '#e6d6bf'],
    ],
    pool: ['#ffe9bd', 0.85, 0.16, 1.1, 0.42],
    edge: [
      [0, '#fff8e6'],
      [0.4, '#b98a45', 0.75],
      [0.7, '#a77c40', 0.6],
      [1, '#fff6e2'],
    ],
    face: [
      [0, '#c98f45'],
      [0.5, '#dcab62'],
      [1, '#f4d29a'],
    ],
    round: [
      [0, '#8d5a1d'],
      [0.6, '#94601f'],
      [1, '#b9803a'],
    ],
    rim: [
      [0.06, '#ffffff'],
      [0.24, '#fff6e0'],
      [0.42, '#9a6a2c', 0.7],
      [0.66, '#8d6026', 0.5],
      [0.86, '#fffbef'],
      [1, '#fff3d8'],
    ],
    through: ['#fff3d6', 0.42],
  },
  {
    ground: [
      [0, '#aaa29d'],
      [0.24, '#b9b1ac'],
      [0.5, '#d6cfcc'],
      [0.72, '#c4bcb7'],
      [1, '#d5c8bd'],
    ],
    pool: ['#f1ece9', 0.8, 0.52, 0, 0.3],
    edge: [
      [0, '#ffffff'],
      [0.36, '#8c8580', 0.8],
      [0.66, '#8c8580', 0.7],
      [1, '#fffaf4'],
    ],
    face: [
      [0, '#857d7a'],
      [0.5, '#958d89'],
      [1, '#b9ada4'],
    ],
    round: [
      [0, '#57504d'],
      [0.6, '#514946'],
      [1, '#7a6e66'],
    ],
    rim: [
      [0.06, '#ffffff'],
      [0.24, '#fbf7f4'],
      [0.42, '#6b625d', 0.75],
      [0.66, '#5f5753', 0.5],
      [0.86, '#fffdf8'],
      [1, '#f4e6d8'],
    ],
    through: ['#f3ebe4', 0.3],
  },
  {
    ground: [
      [0, '#120b07'],
      [0.45, '#22140b'],
      [0.8, '#3d220f'],
      [1, '#5d3312'],
    ],
    pool: ['#a75f1c', 0.5, 0.86, 1.15, 0.4],
    edge: [
      [0, '#f4d5a4', 0.9],
      [0.4, '#7a4c20', 0.8],
      [0.7, '#a7672a', 0.8],
      [1, '#ffd08a'],
    ],
    face: [
      [0, '#3b2211'],
      [0.5, '#271509'],
      [1, '#4f2c10'],
    ],
    round: [
      [0, '#0f0805'],
      [0.6, '#120a06'],
      [1, '#7d4515'],
    ],
    rim: [
      [0.06, '#ffe9c4'],
      [0.24, '#e2a65c'],
      [0.42, '#8a5a2a', 0.75],
      [0.66, '#7d4a1c', 0.7],
      [0.86, '#ffd48a'],
      [1, '#f0a03e'],
    ],
    through: ['#f0a445', 0.5],
  },
  {
    ground: [
      [0, '#5b504b'],
      [0.2, '#352e2b'],
      [0.42, '#171413'],
      [0.7, '#1a1716'],
      [1, '#2a2422'],
    ],
    pool: ['#6d5f58', 0.55, 0.5, -0.12, 0.3],
    edge: [
      [0, '#fdf8f4', 0.95],
      [0.35, '#d9cfca', 0.85],
      [0.65, '#8a7f7c', 0.75],
      [1, '#eadfd8', 0.9],
    ],
    face: [
      [0, '#4a4441'],
      [0.45, '#2c2826'],
      [1, '#211d1c'],
    ],
    round: [
      [0, '#6f6763', 0.55],
      [0.5, '#1a1716', 0.6],
      [1, '#5c5049', 0.6],
    ],
    rim: [
      [0.06, '#ffffff'],
      [0.24, '#efe7e2'],
      [0.42, '#8a7f7c', 0.7],
      [0.66, '#80746f', 0.6],
      [0.86, '#fffaf4'],
      [1, '#e8cdb8'],
    ],
    through: ['#d6bba6', 0.66],
  },
];
/** Every gradient by a name of its own. */
let named = 0;
const defs = [];
function fade(stops, places, round = false) {
  const id = `f${String((named += 1))}`;
  const tag = round ? 'radialGradient' : 'linearGradient';
  const at = Object.entries(places).map(([key, value]) => `${key}="${String(value)}"`);
  const colours = stops.map(
    ([offset, colour, opacity = 1]) =>
      `<stop offset="${String(offset)}" stop-color="${colour}" stop-opacity="${String(opacity)}"/>`,
  );
  defs.push(`<${tag} id="${id}" ${at.join(' ')}>${colours.join('')}</${tag}>`);
  return `url(#${id})`;
}
/** A line drawn round inside an edge, `far` in from it. */
const inside = (wide, high, far, stroke, width, opacity = 1) =>
  `<rect x="${String(far)}" y="${String(far)}" width="${String(wide - 2 * far)}" height="${String(high - 2 * far)}" rx="${String(high / 2 - far)}" fill="none" stroke="${stroke}" stroke-width="${String(width)}" opacity="${String(opacity)}"/>`;

function pill({ ground, pool: [pool, much, cx, cy, r], edge }, wide) {
  const box = `width="${String(wide)}" height="100" rx="50"`;
  const lies = {
    gradientUnits: 'userSpaceOnUse',
    cx: 0,
    cy: 0,
    r: 1,
    gradientTransform: `translate(${String(cx * wide)} ${String(cy * 100)}) scale(${String(r * wide)} ${String(r * wide * 0.62)})`,
  };
  return [
    `<rect ${box} fill="${fade(ground, { x1: 0, y1: 0.2, x2: 1, y2: 0.8 })}"/>`,
    `<rect ${box} fill="${fade(
      [
        [0, pool, much],
        [1, pool, 0],
      ],
      lies,
      true,
    )}"/>`,
    ...[1, 2, 3].map((deep) => inside(wide, 100, 0.8 + deep * 0.8, '#1a0f08', deep * 1.6, 0.09)),
    inside(wide, 100, 0.6, fade(edge, { x1: 0.02, y1: 0, x2: 0.98, y2: 1 }), 1.2),
  ].join('');
}

/** The knob's own glass: its face, the dark that runs round inside its edge, the light through it, its rim. */
function knob({ face, round, rim, through: [through, much] }, wide) {
  const white = '#ffffff';
  const box = `width="${String(wide)}" height="88"`;
  // Where light falls through the glass: a leaf of it from the foot to the right, with an edge as plain as a lens draws.
  const leaf = (left, up) =>
    `M${String(wide * left)} 88C${String(wide * (left + 0.14))} ${String(up + 25)} ${String(wide * 0.74)} ${String(up + 9)} ${String(wide)} ${String(up)}V88Z`;
  const top = fade(
    [
      [0, white, 0.34],
      [0.6, white, 0.08],
      [1, white, 0],
    ],
    { cx: 0.22, cy: 0.06, r: 0.6 },
    true,
  );
  const light = () =>
    fade(
      [
        [0, through, much * 0.25],
        [0.55, through, much * 0.7],
        [1, through, much],
      ],
      { x1: 0, y1: 0.4, x2: 1, y2: 0.8 },
    );
  const dark = fade(round, { x1: 0.6, y1: 0, x2: 0.4, y2: 1 });
  const inner = fade(
    [
      [0, white, 0.5],
      [0.3, white, 0.12],
      [0.62, through, 0.1],
      [0.9, through, 0.75],
    ],
    { x1: 0.1, y1: 0.05, x2: 0.9, y2: 0.95 },
  );
  const shape = `s${String((named += 1))}`;
  defs.push(`<clipPath id="${shape}"><rect ${box} rx="44"/></clipPath>`);
  return [
    `<rect ${box} rx="44" fill="${fade(face, { x1: 0.42, y1: 0, x2: 0.58, y2: 1 })}"/>`,
    `<g clip-path="url(#${shape})"><rect ${box} fill="${top}"/>`,
    `<path d="${leaf(0.3, 38)}" fill="${light()}" opacity="0.6"/><path d="${leaf(0.5, 55)}" fill="${light()}" opacity="0.5"/></g>`,
    // The rolled edge: lines of growing width, each from the edge inwards, are a shade deepest at the edge; then its inner
    // line of light.
    ...[1, 2, 3, 4, 5].map((deep) => inside(wide, 88, 0.8 + deep * 0.7, dark, deep * 1.4, 0.22)),
    inside(wide, 88, 8.2, inner, 0.9, 0.8),
    inside(wide, 88, 0.65, fade(rim, { x1: 0.08, y1: 0.05, x2: 0.92, y2: 0.95 }), 1.3),
  ].join('');
}

/** What the sign has with a soft edge, each about its own middle in the sign's own measure. */
const SIGN = {
  halo: () =>
    `<circle r="29" fill="${fade(
      [
        [0.46, '#ffdf9c', 0],
        [0.51, '#ffe2a4', 0.6],
        [0.6, '#ffcf87', 0.22],
        [0.8, '#ffcf87', 0.06],
        [1, '#ffcf87', 0],
      ],
      {},
      true,
    )}"/>`,
  ring: () =>
    `<circle r="14.6" fill="none" stroke-width="1.2" stroke="${fade(
      [
        [0, '#fffdf2'],
        [0.45, '#ffe7b4'],
        [1, '#f0b266'],
      ],
      { x1: 0.9, y1: 0.15, x2: 0.15, y2: 0.9 },
    )}"/>`,
  disc: () =>
    `<circle r="14.7" fill="${fade(
      [
        [0, '#3a322e'],
        [0.5, '#15110f'],
        [1, '#0c0908'],
      ],
      { cx: 0.7, cy: 0.32, r: 0.8 },
      true,
    )}"/>`,
  spark: () =>
    `<circle r="8" fill="${fade(
      [
        [0, '#fffdf4'],
        [0.18, '#fff3cf', 0.95],
        [0.45, '#ffe2a0', 0.4],
        [1, '#ffd88a', 0],
      ],
      {},
      true,
    )}"/>`,
};

const parts = (large) =>
  Object.entries(CELLS)
    // The round key is only in the top bar.
    .filter(([part]) => !(large && part.startsWith('round')))
    .map(([part, [x, y, wide, high, measure]]) => {
      const glass = GLASS[Number(/\d$/u.exec(part)?.[0])];
      if (part.startsWith('glass')) return `<g transform="translate(${x} ${y})">${pill(glass, wide)}</g>`;
      if (part.startsWith('face')) return `<g transform="translate(${x} ${y})">${knob(glass, wide)}</g>`;
      if (glass) return `<g transform="translate(${x} ${y}) scale(${wide / 88})">${knob(glass, 88)}</g>`;
      return `<g transform="translate(${x + wide / 2} ${y + high / 2}) scale(${wide / measure})">${SIGN[part]()}</g>`;
    })
    .join('');
function svg(width, height, large) {
  defs.length = 0;
  const drawn = parts(large);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(WIDE)} ${String(HIGH)}"><defs>${defs.join('')}</defs>${drawn}</svg>`;
}

/** The picture alone, without the colour profile (plain sRGB) that the browser packs beside it. */
function bare(file) {
  for (let at = 12; at < file.length;) {
    const length = 8 + file.readUInt32LE(at + 4);
    const next = at + length + (length % 2);
    if (file.toString('latin1', at, at + 4) === 'VP8L') {
      const head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1');
      head.writeUInt32LE(4 + next - at, 4);
      return Buffer.concat([head, file.subarray(at, next)]);
    }
    at = next;
  }
  throw new Error('no picture packed without loss');
}

app.disableHardwareAcceleration();
app.dock?.hide();
async function draw() {
  const win = new BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><title>glass</title>');
  for (const [name, scale] of Object.entries(SIZES)) {
    const [width, height] = [WIDE * scale, HIGH * scale];
    const large = svg(width * FINE, height * FINE, name === 'glass-large');
    const url = `data:image/svg+xml;base64,${Buffer.from(large).toString('base64')}`;
    const webp = await win.webContents.executeJavaScript(`new Promise((done, fail) => {
      const [width, height, fine] = ${JSON.stringify([width, height, FINE])};
      const context = (w, h) =>
        Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
      const img = new Image();
      img.onload = () => {
        const from = context(width * fine, height * fine);
        from.drawImage(img, 0, 0);
        const all = from.getImageData(0, 0, width * fine, height * fine).data;
        const to = context(width, height);
        const made = to.createImageData(width, height);
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++) {
            const sum = [0, 0, 0, 0];
            for (let dy = 0; dy < fine; dy++)
              for (let dx = 0; dx < fine; dx++) {
                const i = ((y * fine + dy) * width * fine + x * fine + dx) * 4;
                for (let c = 0; c < 3; c++) sum[c] += all[i + c] * all[i + 3];
                sum[3] += all[i + 3];
              }
            const o = (y * width + x) * 4;
            for (let c = 0; c < 3; c++) made.data[o + c] = sum[3] ? Math.round(sum[c] / sum[3]) : 0;
            made.data[o + 3] = Math.round(sum[3] / fine ** 2);
          }
        to.putImageData(made, 0, 0);
        // At 1 it is packed without loss: a thin line of gold keeps its colour.
        done(to.canvas.toDataURL('image/webp', 1).split(',')[1]);
      };
      img.onerror = () => fail(new Error('the glass could not be drawn'));
      img.src = ${JSON.stringify(url)};
    })`);
    const made = bare(Buffer.from(webp, 'base64'));
    writeFileSync(join(ROOT, 'src', 'renderer', 'src', 'assets', 'day', `${name}.webp`), made);
    console.log(name, `${String(width)} x ${String(height)} px,`, made.length, 'bytes');
  }
}
app
  .whenReady()
  .then(draw)
  .then(
    () => app.quit(),
    (error) => {
      console.error(error);
      app.exit(1);
    },
  );

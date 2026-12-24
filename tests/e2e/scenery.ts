import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testFfmpeg } from './stream-helpers';

/*
 * Something to look at in the guides' pictures (alpha.31), in place of flat colours and FFmpeg's test patterns: hills
 * with a sun or a moon, lamps under garlands, and a hall's stage for the camera. Drawn here with numbers alone, as
 * libass shapes over a gradient, by the bundled FFmpeg: nobody's photo, nothing kept in the repository.
 */

const W = 1920;
const H = 1080;

interface Look {
  /** The sky (or the wall), from its top to its foot. */
  sky: [string, string];
  /** The sun or the moon: its middle, its size, its colour, and where it comes from in a film. */
  sun?: { x: number; y: number; r: number; colour: string; from: number };
  /** From the farthest to the nearest. */
  hills?: string[];
  stars?: boolean;
  lamps?: boolean;
  /** One lamp alone, for a small picture. */
  lamp?: boolean;
  stage?: boolean;
}

const LOOKS = {
  sunrise: {
    sky: ['#2f2a5e', '#e2905a'],
    sun: { x: 1400, y: 600, r: 105, colour: '#ffe2a6', from: 900 },
    hills: ['#8d4d66', '#5c3153', '#2f1c3a'],
  },
  evening: {
    sky: ['#071328', '#2c5a86'],
    sun: { x: 430, y: 270, r: 74, colour: '#eef2ff', from: 620 },
    hills: ['#1c3f63', '#112b49', '#08182d'],
    stars: true,
  },
  garden: {
    sky: ['#0e3a52', '#8dbb96'],
    sun: { x: 1480, y: 330, r: 88, colour: '#fff3c4', from: 760 },
    hills: ['#37805f', '#1f5c46', '#0e382c'],
  },
  lamps: { sky: ['#2b0b14', '#8a2f1c'], lamps: true },
  lamp: { sky: ['#2b0b14', '#8a2f1c'], lamp: true },
  stage: { sky: ['#3a1420', '#7a3524'], stage: true },
} satisfies Record<string, Look>;

export type Scene = keyof typeof LOOKS;

const n = (v: number) => String(Math.round(v));
const bgr = (hex: string) => `&H${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&`;
const time = (s: number) =>
  `${String(Math.floor(s / 3600))}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;

const circle = (x: number, y: number, r: number, ry = r) => {
  const k = 0.5523;
  return `m ${n(x - r)} ${n(y)} b ${n(x - r)} ${n(y - ry * k)} ${n(x - r * k)} ${n(y - ry)} ${n(x)} ${n(y - ry)} b ${n(x + r * k)} ${n(y - ry)} ${n(x + r)} ${n(y - ry * k)} ${n(x + r)} ${n(y)} b ${n(x + r)} ${n(y + ry * k)} ${n(x + r * k)} ${n(y + ry)} ${n(x)} ${n(y + ry)} b ${n(x - r * k)} ${n(y + ry)} ${n(x - r)} ${n(y + ry * k)} ${n(x - r)} ${n(y)}`;
};
const box = (x: number, y: number, w: number, h: number) =>
  `m ${n(x)} ${n(y)} l ${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + h)} ${n(x)} ${n(y + h)}`;

/** One drawn shape: its colour, how see-through (0 to 255), how soft, and a move over the film if it has one. */
interface Shape {
  path: string;
  colour: string;
  alpha?: number;
  blur?: number;
  move?: [number, number, number, number];
}

function hill(i: number, colour: string): Shape {
  const base = 700 + i * 120;
  let path = `m 0 ${String(H)} l`;
  for (let x = 0; x <= W; x += 32) {
    const y =
      base -
      (90 - i * 18) * Math.sin(x / (330 - i * 50) + i * 2.1) -
      34 * Math.sin(x / (150 + i * 30) + i * 1.3);
    path += ` ${String(x)} ${n(y)}`;
  }
  return { path: `${path} ${String(W)} ${String(H)}`, colour };
}

/** A clay lamp with its flame, `s` its size (1 is about 170 across). */
function lamp(x: number, y: number, s: number): Shape[] {
  const bowl = `m ${n(x - 85 * s)} ${n(y)} b ${n(x - 70 * s)} ${n(y + 78 * s)} ${n(x + 70 * s)} ${n(y + 78 * s)} ${n(x + 85 * s)} ${n(y)} b ${n(x + 40 * s)} ${n(y + 20 * s)} ${n(x - 40 * s)} ${n(y + 20 * s)} ${n(x - 85 * s)} ${n(y)}`;
  const flame = (k: number) =>
    `m ${n(x)} ${n(y - 118 * s * k)} b ${n(x + 44 * s * k)} ${n(y - 50 * s * k)} ${n(x + 30 * s * k)} ${n(y + 8 * s)} ${n(x)} ${n(y + 8 * s)} b ${n(x - 30 * s * k)} ${n(y + 8 * s)} ${n(x - 44 * s * k)} ${n(y - 50 * s * k)} ${n(x)} ${n(y - 118 * s * k)}`;
  return [
    { path: circle(x, y - 40 * s, 170 * s), colour: '#ff9a3c', alpha: 150, blur: 40 },
    { path: bowl, colour: '#c8642d' },
    { path: flame(1), colour: '#ff9d2e', blur: 3 },
    { path: flame(0.55), colour: '#fff1b8', blur: 2 },
  ];
}

/** Garlands of round flowers across the top, two colours in turn. */
function garlands(): Shape[] {
  const flowers: [string, string] = ['', ''];
  for (let g = 0; g < 4; g++)
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const at = circle(g * 480 + t * 480, 30 + 620 * t * (1 - t), 19);
      flowers[(i % 2) as 0 | 1] += `${at} `;
    }
  return [
    { path: flowers[0], colour: '#f5a623' },
    { path: flowers[1], colour: '#e8601c' },
  ];
}

function shapesOf(look: Look): Shape[] {
  const out: Shape[] = [];
  if (look.stars) {
    let path = '';
    for (let i = 0; i < 90; i++)
      path += `${circle((i * 733) % W, 20 + ((i * 397) % 560), 1.6 + (i % 3) * 0.9, 1.6 + (i % 3) * 0.9)} `;
    out.push({ path, colour: '#ffffff', alpha: 70 });
  }
  if (look.sun) {
    const { x, y, r, colour, from } = look.sun;
    const move: Shape['move'] = [0, from - y, 0, 0];
    out.push({ path: circle(x, y, r * 2.6), colour, alpha: 190, blur: 45, move });
    out.push({ path: circle(x, y, r), colour, blur: 2, move });
    for (const [cx, cy, s] of [
      [300, 200, 1],
      [980, 330, 0.8],
      [1650, 170, 1.15],
    ] as const)
      out.push({
        path: `${circle(cx, cy, 190 * s, 26 * s)} ${circle(cx + 60 * s, cy - 26 * s, 110 * s, 30 * s)}`,
        colour: '#ffffff',
        alpha: 205,
        blur: 9,
        move: [-160, 0, 160, 0],
      });
  }
  look.hills?.forEach((colour, i) => out.push(hill(i, colour)));
  if (look.lamps) {
    out.push(...garlands());
    out.push({ path: box(0, 960, W, 120), colour: '#1d070d' });
    for (let i = 0; i < 6; i++) out.push(...lamp(200 + i * 304, 905, 0.85));
  }
  if (look.lamp) out.push(...lamp(960, 690, 4.4));
  if (look.stage) {
    for (let i = 0; i < 24; i++)
      out.push({
        path: box(i * 80, 0, 42, 790),
        colour: i % 2 ? '#8e2f2a' : '#a63d30',
        alpha: 90,
        blur: 10,
      });
    out.push({ path: circle(960, 330, 620, 420), colour: '#ffd59a', alpha: 185, blur: 60 });
    out.push(...garlands());
    out.push({ path: box(0, 780, W, 300), colour: '#5b3320' });
    out.push({ path: box(0, 780, W, 14), colour: '#d59a4a' });
    // A lectern with flowers before it, a lamp on a stand at each side.
    out.push({ path: `m 800 560 l 1120 560 1080 900 840 900`, colour: '#7a4a24' });
    out.push({ path: `m 770 530 l 1150 530 1130 572 790 572`, colour: '#a9713a' });
    let flowers = '';
    for (let i = 0; i < 26; i++) flowers += `${circle(700 + i * 21, 915 - (i % 3) * 20, 21)} `;
    out.push({ path: flowers, colour: '#f2a531' });
    for (const x of [330, 1590]) {
      out.push({ path: box(x - 9, 640, 18, 250), colour: '#d9a441' });
      out.push(...lamp(x, 640, 0.75));
    }
  }
  return out;
}

export interface SceneFile {
  /** A film this long (with its sun rising, its clouds drifting), or a picture when left out. */
  seconds?: number;
  size?: `${number}x${number}`;
  /** A tone in a film's sound. */
  tone?: number;
  /** Another scene after half the film: a cut to find. */
  then?: Scene;
}

/** Draws `scene` into `file`: a PNG, an MP4, a WebM or an MJPEG by its name (FFmpeg's own choice of kind). */
export function makeScene(file: string, scene: Scene, options: SceneFile = {}): string {
  const ffmpeg = testFfmpeg();
  if (!ffmpeg) throw new Error('The guides’ scenes need the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).');
  const { seconds, size = '1280x720', tone, then } = options;
  const dir = mkdtempSync(join(tmpdir(), 'drashti-scene-'));
  const each = (seconds ?? 1) / (then ? 2 : 1);
  try {
    const scenes = [scene, ...(then ? [then] : [])];
    const graph = scenes.map((name, i) => {
      const look: Look = LOOKS[name];
      const events = shapesOf(look).map((s, layer) => {
        const [x0, y0, x1, y1] = s.move ?? [0, 0, 0, 0];
        const place = seconds && s.move ? `\\move(${n(x0)},${n(y0)},${n(x1)},${n(y1)})` : '\\pos(0,0)';
        return `Dialogue: ${String(layer)},${time(0)},${time(each + 1)},D,,0,0,0,,{\\an7${place}\\bord0\\shad0\\blur${String(s.blur ?? 0)}\\1c${bgr(s.colour)}\\1a&H${(s.alpha ?? 0).toString(16).padStart(2, '0')}&\\p1}${s.path}`;
      });
      writeFileSync(
        join(dir, `${String(i)}.ass`),
        `[Script Info]\nScriptType: v4.00+\nPlayResX: ${String(W)}\nPlayResY: ${String(H)}\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: D,Arial,20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${events.join('\n')}\n`,
      );
      const hex = (c: string) => `0x${c.slice(1)}`;
      return `gradients=s=${size}:c0=${hex(look.sky[0])}:c1=${hex(look.sky[1])}:x0=0:y0=0:x1=0:y1=${size.split('x')[1] ?? ''}:speed=0.00001:r=25:d=${String(each)},ass=${String(i)}.ass[v${String(i)}]`;
    });
    const joined = scenes.map((_, i) => `[v${String(i)}]`).join('');
    const made = spawnSync(
      ffmpeg,
      [
        ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'],
        ...['-filter_complex', `${graph.join(';')};${joined}concat=n=${String(scenes.length)}:v=1:a=0[v]`],
        ...(tone ? ['-f', 'lavfi', '-i', `sine=f=${String(tone)}:r=48000:d=${String(seconds ?? 1)}`] : []),
        ...['-map', '[v]', ...(tone ? ['-map', '0:a'] : [])],
        ...(seconds
          ? file.endsWith('.mjpeg')
            ? ['-q:v', '4', '-pix_fmt', 'yuvj420p']
            : file.endsWith('.webm')
              ? [
                  '-c:v',
                  'libvpx',
                  '-deadline',
                  'realtime',
                  '-cpu-used',
                  '8',
                  '-b:v',
                  '2M',
                  '-pix_fmt',
                  'yuv420p',
                ]
              : ['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '50', '-pix_fmt', 'yuv420p']
          : ['-frames:v', '1', '-pix_fmt', 'rgb24']),
        file,
      ],
      { cwd: dir },
    );
    if (made.status !== 0) throw new Error(made.stderr.toString());
    return file;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

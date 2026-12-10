// Encodes a Max lower third's rendered frames (tools/lt-blender/build_*.py, light on black) into the clips the app
// plays: VP9 with alpha in WebM (yuva420p), the one alpha video Chromium plays on the Mac and Windows both. The light's
// brightness becomes its alpha and its colour is un-premultiplied, so laid over the live panel it lights it as it did
// the black. Uses the app's own bundled FFmpeg (vendor/ffmpeg, with libvpx-vp9); nothing is installed.
//
//   node tools/lt-blender/encode.mjs FRAMES_DIR OUT_DIR
//
// FRAMES_DIR holds in/, out/, loop/ (PNG frames) and timing.json; OUT_DIR gets in.webm, out.webm, loop.webm and
// timing.json.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { arch, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ffmpeg = join(
  root,
  'vendor/ffmpeg',
  `${platform()}-${arch()}`,
  platform() === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
);
const [frames, out] = process.argv.slice(2).map((p) => resolve(p));
if (!frames || !out) {
  console.error('usage: node tools/lt-blender/encode.mjs FRAMES_DIR OUT_DIR');
  process.exit(2);
}
const timing = JSON.parse(readFileSync(join(frames, 'timing.json'), 'utf8'));
mkdirSync(out, { recursive: true });

// Alpha from the brightest channel; each colour divided by it (un-premultiplied), so colour * alpha is the render.
// Below BLACK it is black, clear: the render's last flecks of noise would otherwise cost most of a clip's size.
const BLACK = 3;
const M = 'max(max(r(X,Y),g(X,Y)),b(X,Y))';
const unpremultiply = (c) => `if(gte(${M},${String(BLACK)}),min(255,${c}(X,Y)*255/${M}),0)`;
const alpha = `if(gte(${M},${String(BLACK)}),${M},0)`;
const alphaFromLight = `format=rgba,geq=r='${unpremultiply('r')}':g='${unpremultiply('g')}':b='${unpremultiply('b')}':a='${alpha}'`;

for (const [clip, fps] of [
  ['in', timing.fps],
  ['out', timing.fps],
  ['loop', timing.loopFps],
]) {
  const target = join(out, `${clip}.webm`);
  const r = spawnSync(
    ffmpeg,
    [
      ['-v', 'error', '-y'],
      ['-framerate', String(fps), '-i', join(frames, clip, '%04d.png')],
      ['-vf', alphaFromLight],
      ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0'],
      // Quality-led (constant quality), a keyframe each half second so a frozen moment is found quickly.
      ['-crf', '32', '-b:v', '0', '-g', String(Math.round(fps / 2)), '-row-mt', '1', '-an'],
      [target],
    ].flat(),
    { stdio: 'inherit' },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
  console.log(`${clip}.webm ${String(Math.round(statSync(target).size / 1024))} KB`);
}
copyFileSync(join(frames, 'timing.json'), join(out, 'timing.json'));

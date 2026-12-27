import { HALL_MOVES_WAIT, isHallMove, type HallMove } from '../../../../shared/slides/hall-moves';
import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../shared/screens/capability-profile';
import { EASE } from './easing';
import { leaveThenRelease, sizeCanvas } from '../lower-third/max/gpu-release';
import { HALL_MOVE_SHADERS, HALL_MOVE_VERTEX } from './hall-move-shaders';
import type { OutputEffectBackend } from './big-moments/output-effect-session';
import { glProgram, whirlwindSize31 } from './big-moments/whirlwind';

const clamp = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);

/**
 * Where each next slide comes from and where it has come to at the end, as its shader counts it. Four fifths of the way
 * is behind it when the words can be read, at an even pace; the last fifth takes the rest of its time, slowing.
 */
const COMES: Readonly<Record<HallMove, readonly [from: number, to: number]>> = {
  liquid: [-0.17, 1.49],
  'fluted-glass': [0, 1],
  'ink-in-water': [-0.02, 1.62],
  lens: [-0.5, 2.8],
  'silk-curtain': [-0.14, 2.86],
  dawn: [-0.12, 1.84],
  'mandir-doors': [0, 1],
  'barn-doors-v': [0, 1],
  'zoom-through': [0, 1.25],
};
/**
 * What a change's shader is told at `clock` (transitions-phase2.ts hallClock): how far the next slide has come, and
 * how strong its glass is.
 */
export function hallMoveAt(kind: HallMove, clock: number, aspect: number, out: Float32Array): Float32Array {
  const [from, to] = COMES[kind];
  const reads = clamp((clock - HALL_MOVES_WAIT) / (1 - HALL_MOVES_WAIT));
  const rests = clamp(clock - 1);
  const come = (0.8 * 1.25 * reads * reads) / (reads + 0.25) + 0.2 * (1 - (1 - rests) ** 3);
  // The two that cross the slide go as far as it is wide.
  const reach = kind === 'lens' || kind === 'silk-curtain' ? to - 16 / 9 + aspect : to;
  out[0] = from + (reach - from) * come;
  out[1] = clock;
  out[2] =
    EASE.smooth(clamp((clock - HALL_MOVES_WAIT) / 0.25)) * (1 - EASE.smooth(clamp((clock - 1) / 0.92)));
  out[3] = rests;
  return out;
}

/**
 * How much of the slide itself, sharp at the screen's own size, is laid over a drawing of fewer points: all at both
 * ends.
 */
export const hallSharp = (clock: number): number =>
  1 - EASE.smooth(clamp((clock - HALL_MOVES_WAIT) / 0.15)) * (1 - EASE.smooth(clamp((clock - 1.45) / 0.4)));

/** The drawing itself, on a graphics canvas of its own: the hall's for one change, or the gallery's for all its tiles. */
export interface HallMoveScene {
  /** The change at `clock` between two pictures, `width` by `height` px; null where the chip gave it up. */
  draw: (
    kind: HallMove,
    clock: number,
    outgoing: CanvasImageSource,
    incoming: CanvasImageSource,
    width: number,
    height: number,
  ) => HTMLCanvasElement | null;
  /** Whether the chip has given it up: it never draws again. */
  lost: () => boolean;
  dispose: () => void;
}
/** `width` and `height`: what it is drawn at first; `doorLeaf`: the address of the mandir's carved door. */
export function createHallMoveScene(
  doc: Document,
  width: number,
  height: number,
  doorLeaf: string,
): HallMoveScene {
  const scene = doc.createElement('canvas'),
    small = doc.createElement('canvas'),
    pen = small.getContext('2d');
  sizeCanvas(scene, width, height);
  const gl = scene.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    premultipliedAlpha: true,
    powerPreference: MAX_EFFECT_POWER_PREFERENCE,
  });
  if (!pen || !gl) throw new Error('No surface for this slide change');
  const texture = (unit: number, wrap: number, shrunk: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, shrunk);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  };
  for (const unit of [0, 1]) texture(unit, gl.MIRRORED_REPEAT, gl.LINEAR_MIPMAP_LINEAR);
  texture(2, gl.REPEAT, gl.LINEAR);
  // The same scatter on every screen and every computer.
  let seed = 8675309;
  const chance = Uint8Array.from({ length: 256 * 256 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 24;
  });
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, chance);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const programs = new Map<
    HallMove,
    { program: WebGLProgram; view: WebGLUniformLocation | null; move: WebGLUniformLocation | null }
  >();
  /** The carved leaf comes from its file: plain teak until then. The hall's screens have it from their warm-up. */
  const hangDoors = (): void => {
    texture(3, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR);
    const lay = (picture: HTMLImageElement | null) => {
      gl.activeTexture(gl.TEXTURE3);
      if (picture) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      else
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array([52, 28, 16, 255]),
        );
      gl.generateMipmap(gl.TEXTURE_2D);
    };
    lay(null);
    const picture = doc.createElement('img');
    picture.onload = () => {
      lay(picture);
    };
    picture.src = doorLeaf;
  };
  const programFor = (kind: HallMove) => {
    let made = programs.get(kind);
    if (!made) {
      const program = glProgram(gl, HALL_MOVE_VERTEX, HALL_MOVE_SHADERS[kind]);
      gl.useProgram(program);
      for (const [unit, name] of ['uOld', 'uNext', 'uChance'].entries())
        gl.uniform1i(gl.getUniformLocation(program, name), unit);
      if (kind === 'mandir-doors') {
        gl.uniform1i(gl.getUniformLocation(program, 'uLeaf'), 3);
        hangDoors();
      }
      made = {
        program,
        view: gl.getUniformLocation(program, 'uView'),
        move: gl.getUniformLocation(program, 'uMove'),
      };
      programs.set(kind, made);
    }
    return made;
  };
  const shown: (CanvasImageSource | undefined)[] = [undefined, undefined];
  const upload = (unit: number, image: CanvasImageSource) => {
    if (shown[unit] === image) return;
    shown[unit] = image;
    small.width = scene.width;
    small.height = scene.height;
    pen.drawImage(image, 0, 0, scene.width, scene.height);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, small);
    gl.generateMipmap(gl.TEXTURE_2D);
  };
  const move = new Float32Array(4);
  return {
    draw(kind, clock, outgoing, incoming, width, height) {
      if (gl.isContextLost()) return null;
      if (scene.width !== width || scene.height !== height) {
        sizeCanvas(scene, width, height);
        shown.fill(undefined);
      }
      const { program, view, move: moved } = programFor(kind);
      upload(0, outgoing);
      upload(1, incoming);
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.uniform2f(view, width / height, 1 / height);
      gl.uniform4fv(moved, hallMoveAt(kind, clock, width / height, move));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Lost while it drew: said now, for the Fade, rather than one frame of nothing.
      return gl.isContextLost() ? null : scene;
    },
    lost: () => gl.isContextLost(),
    dispose() {
      shown.fill(undefined);
      small.width = small.height = 0;
      leaveThenRelease(null, () => gl.getExtension('WEBGL_lose_context')?.loseContext());
    },
  };
}

/**
 * A page's one scene, for every change it has in at once: a hall's warm-up has all nine, twice. With a canvas each,
 * the page asked for more of them than Chromium lets it keep (16), and Chromium takes the longest unused away. They
 * take turns on it at one size, the screen's: a new size at every turn would have the page wait for the chip.
 */
const pageScenes = new WeakMap<Document, { scene: HallMoveScene; users: number }>();
function takePageScene(doc: Document, width: number, height: number, doorLeaf: string): HallMoveScene {
  let page = pageScenes.get(doc);
  // A lost one is left to those that have it: they fade.
  if (!page || page.scene.lost()) {
    page = { scene: createHallMoveScene(doc, width, height, doorLeaf), users: 0 };
    pageScenes.set(doc, page);
  }
  const mine = page;
  mine.users++;
  return {
    ...mine.scene,
    dispose() {
      if (--mine.users > 0) return;
      if (pageScenes.get(doc) === mine) pageScenes.delete(doc);
      mine.scene.dispose();
    },
  };
}

/** Made only through the existing Max admission session, as the Big moments are. */
export function createHallMoveBackend(canvas: HTMLCanvasElement, doorLeaf: string): OutputEffectBackend {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw new Error('No surface for this slide change');
  const first = whirlwindSize31(canvas.width, canvas.height);
  const scene = takePageScene(canvas.ownerDocument, first.w, first.h, doorLeaf);
  let disposed = false;
  return {
    draw(
      kind,
      { incoming, outgoing, progress, clock = progress * 2, size: { width, height }, reuseSnapshot },
    ) {
      if (disposed || !isHallMove(kind) || !incoming || !outgoing || context.isContextLost()) return false;
      if (reuseSnapshot) return true;
      sizeCanvas(canvas, width, height);
      const { w, h, scale } = whirlwindSize31(width, height);
      const sharp = scale < 1 ? hallSharp(clock) : 0;
      const drawn = scene.draw(kind, clock, outgoing, incoming, w, h);
      if (!drawn) return false;
      context.globalCompositeOperation = 'copy';
      context.globalAlpha = 1 - sharp;
      context.drawImage(drawn, 0, 0, width, height);
      if (sharp > 0) {
        // Added, not laid over: a slide with no ground of its own never dips.
        context.globalCompositeOperation = 'lighter';
        context.globalAlpha = sharp;
        context.drawImage(clock < 1 ? outgoing : incoming, 0, 0, width, height);
      }
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.width = canvas.height = 0;
      scene.dispose();
    },
  };
}

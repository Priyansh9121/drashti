import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { GARDEN_INK } from './marigolds-shaders';

type Four = readonly [number, number, number, number];

/** How the garden is seen at one moment; what each means is in GARDEN_INK. */
export interface GardenSeen {
  /** The part of the picture that is seen: its top left corner and its size, in points of 1920 by 1080. */
  from: Four;
  /** Seconds in the round, which is ROUND long; how far the day has come; how warm its sun is. */
  age: number;
  day: number;
  warm: number;
  /** Where the time stands: its middle and how far the dusk about it reaches. */
  time: Four;
  /** How far the wind bends the plants on the left, in the middle, on the right, and those close to us, in points. */
  sway: Four;
  /** How far the great blossoms are open, 0 to 5; how strong the shafts are, and how much more so behind the time. */
  open: Four;
  /** The breath of wind over the rows: how near it has come, 0 to 1, and how strong it is; how dark the sky is behind words above. */
  gust: readonly [near: number, strong: number, words: number];
  /** The drop of dew: its place, its size, and how bright it glints. */
  drop: Four;
}

const PICTURES = ['uFar', 'uShafts', 'uMid', 'uLeft', 'uRight', 'uFlow', 'uFront'] as const;
const NUMBERS = ['uFrom', 'uNow', 'uTime', 'uSway', 'uOpen', 'uGust', 'uDrop'] as const;
type Places = Record<(typeof NUMBERS)[number], WebGLUniformLocation | null>;

/** Draws the garden with the graphics chip: our render of it in layers, in one pass (marigolds-shaders.ts). */
export class Garden implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private at: Places | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { ink } = await programsOf(gl, { ink: [ALL_NET, GARDEN_INK] });
    if (gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    for (const [i, name] of PICTURES.entries()) {
      const picture = pictures[i];
      if (!picture) throw new Error(`no ${name}`);
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      // The ways of the petals and the shafts are read as they are: soft already.
      const plain = name === 'uFlow' || name === 'uShafts';
      if (!plain) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, plain ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    }
    const places = NUMBERS.map((name) => [name, gl.getUniformLocation(ink, name)] as const);
    this.at = Object.fromEntries(places) as Places;
  }

  draw(w: number, h: number, seen: GardenSeen): boolean {
    const { gl, canvas, at } = this;
    if (this.lost || gl.isContextLost() || !at) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const halved = Math.max(0, Math.log2(seen.from[2] / w));
    gl.uniform4f(at.uFrom, ...seen.from);
    gl.uniform4f(at.uNow, seen.age, halved, seen.day, seen.warm);
    gl.uniform4f(at.uTime, ...seen.time);
    gl.uniform4f(at.uSway, ...seen.sway);
    gl.uniform4f(at.uOpen, ...seen.open);
    gl.uniform3f(at.uGust, ...seen.gust);
    gl.uniform4f(at.uDrop, ...seen.drop);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

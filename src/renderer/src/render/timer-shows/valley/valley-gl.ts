import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { FLAKE_INK, FLAKE_NET, FLAKES, VALLEY_INK } from './valley-shaders';

/** How the valley is seen at one moment. */
export interface ValleySeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Seconds in the round of all that moves. */
  age: number;
  /** How far the night has come, 0 to 1. */
  night: number;
  /** How bright each house's lamps are, and the lantern. */
  homes: readonly number[];
  lantern: number;
  /** The house that has just come up: its place in the picture's points, and how much. */
  call: readonly [x: number, y: number, much: number];
  /** After zero the flakes are larger. */
  soft: number;
  /** Where the time stands: its middle and how far the dark reaches, in the picture. */
  time: readonly [x: number, y: number, wide: number, high: number];
}

const PICTURES = ['uDusk', 'uNight', 'uLamps', 'uLantern', 'uShares', 'uMap'] as const;
const TOLD = ['uFrom', 'uNow', 'uTime', 'uHomes', 'uCalls', 'uScreen', 'uSoft'] as const;
type Places = Record<(typeof TOLD)[number], WebGLUniformLocation | null>;

/** Draws the valley with the graphics chip, and the snow that falls over it (valley-shaders.ts). */
export class Valley implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private readonly homes = new Float32Array(12);
  private made: {
    valley: WebGLProgram;
    flake: WebGLProgram;
    at: { valley: Places; flake: Places };
    across: number;
  } | null = null;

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
    const { valley, flake } = await programsOf(gl, {
      valley: [ALL_NET, VALLEY_INK],
      flake: [FLAKE_NET, FLAKE_INK],
    });
    if (pictures.length !== PICTURES.length || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    for (const [i, picture] of pictures.entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      // The last two are read as they are, whatever the screen's size.
      const halved = i < 4;
      if (halved) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, halved ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const placesOf = (program: WebGLProgram): Places => {
      gl.useProgram(program);
      for (const [i, name] of PICTURES.entries()) gl.uniform1i(gl.getUniformLocation(program, name), i);
      const places = {} as Places;
      for (const name of TOLD) places[name] = gl.getUniformLocation(program, name);
      return places;
    };
    // The flakes lie over the picture, each as much as there is of it.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = {
      valley,
      flake,
      at: { valley: placesOf(valley), flake: placesOf(flake) },
      across: pictures[1]?.width ?? 1,
    };
  }

  draw(w: number, h: number, seen: ValleySeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const halved = Math.max(0, Math.log2((seen.from[2] * made.across) / w));
    const tell = (program: WebGLProgram, at: Places): void => {
      gl.useProgram(program);
      gl.uniform4f(at.uFrom, ...seen.from);
      gl.uniform4f(at.uNow, seen.age, halved, seen.night, seen.lantern);
      gl.uniform4f(at.uTime, ...seen.time);
    };
    tell(made.valley, made.at.valley);
    this.homes.set(seen.homes);
    let warm = 0;
    for (const much of seen.homes) warm += much / seen.homes.length;
    gl.uniform1fv(made.at.valley.uHomes, this.homes);
    gl.uniform4f(made.at.valley.uCalls, ...seen.call, warm);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    tell(made.flake, made.at.flake);
    gl.uniform2f(made.at.flake.uScreen, w, h);
    gl.uniform1f(made.at.flake.uSoft, seen.soft);
    gl.enable(gl.BLEND);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, FLAKES);
    gl.disable(gl.BLEND);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

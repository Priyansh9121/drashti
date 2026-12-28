import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { HALL_INK, THING_INK, THING_NET, TOLD } from './garland-shaders';
import type { Things } from './garland-things';
import { SHEET } from './places';

/** How the hall is seen at one moment. */
export interface HallSeen {
  /** How large a point of the render is on the screen, and the part of the hall that is seen (its corner, its size). */
  scale: number;
  from: readonly [x: number, y: number, w: number, h: number];
  /** How warm the light is, 0 to 1 at zero; how far the morning has come. */
  warm: number;
  dawn: number;
  /** Milliseconds, for what moves all the time. */
  t: number;
  /** Where the time stands before the hall, in its points: its middle and how far the dusk about it reaches. */
  time: readonly [x: number, y: number, wide: number, high: number];
}

const TURN = 2 * Math.PI;

/** Draws the hall, and the things before it, with the graphics chip (garland-shaders.ts). */
export class Garland implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: {
    hall: WebGLProgram;
    thing: WebGLProgram;
    at: (program: WebGLProgram, name: string) => WebGLUniformLocation | null;
  } | null = null;

  constructor(private readonly most: number) {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { hall, thing } = await programsOf(gl, {
      hall: [ALL_NET, HALL_INK],
      thing: [THING_NET, THING_INK],
    });
    const [far, zero, things, shade] = pictures;
    if (!far || !zero || !things || !shade || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, picture] of [far, zero, things, shade].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      const halved = picture === things;
      if (halved) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, halved ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.useProgram(hall);
    gl.uniform1i(gl.getUniformLocation(hall, 'uHall'), 0);
    gl.uniform1i(gl.getUniformLocation(hall, 'uZero'), 1);
    gl.useProgram(thing);
    gl.uniform1i(gl.getUniformLocation(thing, 'uThings'), 2);
    gl.uniform1i(gl.getUniformLocation(thing, 'uShade'), 3);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.most * TOLD * 4, gl.DYNAMIC_DRAW);
    for (let place = 0; place < TOLD / 4; place++) {
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, TOLD * 4, place * 16);
      gl.vertexAttribDivisor(place, 1);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const places = new Map<string, WebGLUniformLocation | null>();
    this.made = {
      hall,
      thing,
      at: (program, name) => {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
        return places.get(name) ?? null;
      },
    };
  }

  draw(w: number, h: number, { scale, from, warm, dawn, t, time }: HallSeen, things: Things): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const { hall, thing, at } = made;
    gl.viewport(0, 0, w, h);
    gl.useProgram(hall);
    gl.uniform4f(at(hall, 'uFrom'), from[0], from[1], from[2], from[3]);
    gl.uniform4f(at(hall, 'uNow'), warm, dawn, (t / 5200) % TURN, (t / 3700) % TURN);
    gl.uniform4f(at(hall, 'uTime'), time[0], time[1], time[2], time[3]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(thing);
    const [x, y] = [(2 * scale) / w, (2 * scale) / h];
    gl.uniform4f(at(thing, 'uView'), x, -y, -1280 * x, 1440 * y - 1);
    gl.uniform4f(at(thing, 'uSheet'), SHEET[0], SHEET[1], SHEET[2], Math.max(0, -Math.log2(scale)));
    const cool = 1 - dawn;
    gl.uniform3f(
      at(thing, 'uLight'),
      1 - 0.14 * cool + 0.13 * warm,
      1 - 0.1 * cool + 0.03 * warm,
      1 - 0.02 * cool - 0.13 * warm,
    );
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, things.told, 0, things.many * TOLD);
    gl.enable(gl.BLEND);
    for (let place = 0; place < TOLD / 4; place++) gl.enableVertexAttribArray(place);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, things.many);
    for (let place = 0; place < TOLD / 4; place++) gl.disableVertexAttribArray(place);
    gl.disable(gl.BLEND);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

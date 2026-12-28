import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { CREST } from './crest';
import { GRAIN_INK, GRAIN_NET, GRAINS, LAND_INK, SAND_INK, SAND_NET, SHEETS, STEPS } from './dunes-shaders';

/** How the dunes are seen at one moment. */
export interface DunesSeen {
  /** Seconds in the round of all that moves. */
  age: number;
  /** Seconds to zero, below zero past it; far from it for what has no end. */
  togo: number;
  /** The sun's height in degrees, and how low its light is, 0 to 1. */
  sun: number;
  low: number;
  /** How much of the sun is gone everywhere, and how calm it is behind the time, and at the top behind a label. */
  late: number;
  calm: number;
  top: number;
  /** How much the wind blows between its gusts, and how much of the last one still flies: nothing hangs in the air at rest. */
  wind: number;
  last: number;
}
/** Part of a picture: its corner from the left and from below, and its size; or a middle and how far round it. */
export type Part = readonly [x: number, y: number, w: number, h: number];

/** Draws the dunes with the graphics chip: the land in one pass, over it the sand and its grains (dunes-shaders.ts). */
export class Dunes implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { programs: readonly WebGLProgram[]; places: Places[]; across: number } | null = null;

  /** `gusts`: how strong the gust of zero is, and those of the numbers 1 to 10. */
  constructor(private readonly gusts: readonly number[]) {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { land, sand, grain } = await programsOf(gl, {
      land: [ALL_NET, LAND_INK],
      sand: [SAND_NET, SAND_INK],
      grain: [GRAIN_NET, GRAIN_INK],
    });
    const [day] = pictures;
    if (!day || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    for (const [i, picture] of pictures.entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      const [map, wind] = [i === 3, i === 4];
      if (!map) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, map ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wind ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wind ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    }
    gl.useProgram(land);
    for (const [i, name] of ['uDay', 'uLow', 'uEve', 'uMap', 'uWind'].entries())
      gl.uniform1i(gl.getUniformLocation(land, name), i);
    gl.useProgram(sand);
    gl.uniform1i(gl.getUniformLocation(sand, 'uWind'), 4);
    for (const program of [sand, grain]) {
      gl.useProgram(program);
      gl.uniform1fv(gl.getUniformLocation(program, 'uGusts'), this.gusts);
      gl.uniform4fv(
        gl.getUniformLocation(program, 'uCrest'),
        CREST.flatMap(([x, y, z, big]) => [x, y, z, big]),
      );
      gl.uniform2fv(
        gl.getUniformLocation(program, 'uAlong'),
        CREST.flatMap(([, , , , along, shade]) => [along, shade]),
      );
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const programs = [land, sand, grain];
    this.made = { programs, places: programs.map((one) => placesOf(gl, one)), across: day.width };
  }

  draw(w: number, h: number, seen: DunesSeen, from: Part, time: Part): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    const halved = Math.max(0, Math.log2((from[2] * made.across) / w));
    for (let i = 0; i < 3; i++) {
      const [program, at] = [made.programs[i], made.places[i]];
      if (!program || !at) return false;
      gl.useProgram(program);
      gl.uniform4f(at.from, from[0], from[1], from[2], from[3]);
      gl.uniform4f(at.time, time[0], time[1], time[2], time[3]);
      gl.uniform4f(at.now, seen.age, i === 0 ? halved : seen.togo, seen.sun, seen.low);
      gl.uniform3f(at.late, seen.late, seen.calm, seen.top);
      gl.uniform3f(at.air, seen.wind, seen.last, h);
      if (i === 0) gl.drawArrays(gl.TRIANGLES, 0, 3);
      else {
        gl.enable(gl.BLEND);
        if (i === 1)
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (STEPS + 1), SHEETS * (CREST.length - 1));
        else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, GRAINS);
      }
    }
    gl.disable(gl.BLEND);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

/** Where a program is told what changes in each frame: null for what it does not ask. */
const placesOf = (gl: WebGL2RenderingContext, program: WebGLProgram) => ({
  from: gl.getUniformLocation(program, 'uFrom'),
  time: gl.getUniformLocation(program, 'uTime'),
  now: gl.getUniformLocation(program, 'uNow'),
  late: gl.getUniformLocation(program, 'uLate'),
  air: gl.getUniformLocation(program, 'uAir'),
});
type Places = ReturnType<typeof placesOf>;

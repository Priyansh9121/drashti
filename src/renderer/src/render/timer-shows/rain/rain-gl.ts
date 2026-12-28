import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { STRIKES } from './rain-places';
import {
  ALL_NET,
  BEADS,
  FALL_INK,
  FALL_NET,
  LEAF_INK,
  ROUNDS,
  SPLASH_INK,
  SPLASH_NET,
  THREADS,
  THROWN,
} from './rain-shaders';

type Four = readonly [number, number, number, number];

/** How the leaves are seen at one moment. */
export interface RainSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: Four;
  /** Seconds in the rain's round, which is ROUND long. */
  age: number;
  /** How much it rains, and how much of the sun has come: 0 to 1. */
  rains: number;
  sun: number;
  /** How far the leaf in front gives way, and the two others, in heights of the picture. */
  give: readonly [front: number, others: number];
  /** Water that runs on the leaf: where, how large, how much of it is there. */
  beads: readonly Four[];
  /** Where a drop has just struck: where, how far its round has gone, how strong it is; and how the leaf lies there. */
  rounds: readonly { at: Four; lies: Four }[];
  /** The drop at the point of the leaf: where it hangs, its size, how far it is drawn out. */
  drop: Four;
}

/** Draws the leaves with the graphics chip: our render of them, in the rain (rain-shaders.ts). */
export class Rain implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: {
    programs: Readonly<Record<'leaf' | 'fall' | 'splash', WebGLProgram>>;
    across: readonly [number, number];
  } | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready([rain, sun, map, hangs]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const programs = await programsOf(gl, {
      leaf: [ALL_NET, LEAF_INK],
      fall: [FALL_NET, FALL_INK],
      splash: [SPLASH_NET, SPLASH_INK],
    });
    if (!rain || !sun || !map || !hangs || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    for (const [i, picture] of [map, rain, sun, hangs].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      if (i === 1 || i === 2) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        i === 1 || i === 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.useProgram(programs.leaf);
    for (const [i, name] of ['uMap', 'uRain', 'uSun', 'uHangs'].entries())
      gl.uniform1i(gl.getUniformLocation(programs.leaf, name), i);
    // What a drop is made of covers what lies behind it as much as it is there.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = { programs, across: [rain.width, sun.width] };
  }

  draw(w: number, h: number, seen: RainSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const [a = 0, b = 0] = made.across.map((across) => Math.max(0, Math.log2((seen.from[2] * across) / w)));
    const take = (program: WebGLProgram) => {
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uFrom'), ...seen.from);
      gl.uniform4f(gl.getUniformLocation(program, 'uNow'), seen.age, seen.sun, a, b);
      gl.uniform1f(gl.getUniformLocation(program, 'uRains'), seen.rains);
      gl.uniform1f(gl.getUniformLocation(program, 'uHigh'), h);
    };
    const { leaf, fall, splash } = made.programs;
    const NONE: Four = [0, 0, 0, 0];
    const all = (name: string, many: number, of: (i: number) => Four | undefined) => {
      gl.uniform4fv(
        gl.getUniformLocation(leaf, name),
        Array.from({ length: many }, (_, i) => of(i) ?? NONE).flat(),
      );
    };
    take(leaf);
    gl.uniform2f(gl.getUniformLocation(leaf, 'uGive'), ...seen.give);
    gl.uniform4f(gl.getUniformLocation(leaf, 'uDrop'), ...seen.drop);
    all('uBead', BEADS, (i) => seen.beads[i]);
    all('uRound', ROUNDS, (i) => seen.rounds[i]?.at);
    all('uLies', ROUNDS, (i) => seen.rounds[i]?.lies);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (seen.rains > 0) {
      gl.enable(gl.BLEND);
      take(fall);
      gl.drawArrays(gl.TRIANGLES, 0, THREADS * 6);
      take(splash);
      gl.drawArrays(gl.POINTS, 0, STRIKES.length * THROWN);
      gl.disable(gl.BLEND);
    }
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

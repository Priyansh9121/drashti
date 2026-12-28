import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { fishShapes, POINT, POINTS } from './fish-shape';
import { FISH_INK, FISH_NET, REEF_INK } from './reef-shaders';
import { KINDS, MANY, SHOAL, TOLD } from './shoal';

/** How the reef is seen at one moment; where its fish are is in the chip's own `fish`. */
export interface ReefSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Seconds in the round of all that moves, and how high the sun is, 0 to 1. */
  age: number;
  sun: number;
  /** After zero: how far the light has come down, and how many bubbles rise. */
  light: number;
  bubbles: number;
  /** How far down a label reaches, in points of the picture; 0 where none stands. */
  label: number;
  /** How dark it is behind the time, and where that stands: its middle and how far the dark reaches. */
  dark: number;
  time: readonly [x: number, y: number, wide: number, high: number];
}

const NAMES = ['uShade', 'uLight', 'uMap', 'uWater', 'uFish'] as const;
/** Bytes of a number. */
const BYTES = 4;

/** Draws the reef with the graphics chip, and its fish over it (reef-shaders.ts). */
export class Reef implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  /** What is told of every fish: filled before each drawing. */
  readonly fish = new Float32Array(SHOAL.length * TOLD);
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { reef: WebGLProgram; fish: WebGLProgram; across: number; swims: WebGLBuffer } | null = null;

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
    const { reef, fish } = await programsOf(gl, {
      reef: [ALL_NET, REEF_INK],
      fish: [FISH_NET, FISH_INK],
    });
    const [shade] = pictures;
    if (!shade || pictures.length < NAMES.length || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    for (const [i, name] of NAMES.entries()) {
      const picture = pictures[i];
      if (!picture) continue;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      const once = name === 'uMap';
      if (!once) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, once ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const edge = name === 'uWater' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
    }
    for (const program of [reef, fish]) {
      gl.useProgram(program);
      for (const [i, name] of NAMES.entries()) gl.uniform1i(gl.getUniformLocation(program, name), i);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, fishShapes(), gl.STATIC_DRAW);
    for (const place of [0, 1]) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, 3, gl.FLOAT, false, POINT * BYTES, place * 3 * BYTES);
    }
    const swims = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, swims);
    gl.bufferData(gl.ARRAY_BUFFER, this.fish.byteLength, gl.DYNAMIC_DRAW);
    for (const place of [2, 3, 4]) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, TOLD * BYTES, (place - 2) * 4 * BYTES);
      gl.vertexAttribDivisor(place, 1);
    }
    gl.cullFace(gl.BACK);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = { reef, fish, across: shade.width, swims };
  }

  draw(w: number, h: number, { from, age, sun, light, bubbles, dark, label, time }: ReefSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const points = w / (from[2] * made.across);
    const halved = Math.max(0, -Math.log2(points));
    gl.useProgram(made.reef);
    gl.uniform4f(gl.getUniformLocation(made.reef, 'uFrom'), from[0], from[1], from[2], from[3]);
    gl.uniform4f(gl.getUniformLocation(made.reef, 'uNow'), age, halved, points, sun);
    gl.uniform4f(gl.getUniformLocation(made.reef, 'uTime'), time[0], time[1], time[2], time[3]);
    gl.uniform4f(gl.getUniformLocation(made.reef, 'uEnd'), light, bubbles, dark, label);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(made.fish);
    gl.uniform4f(gl.getUniformLocation(made.fish, 'uFrom'), from[0], from[1], from[2], from[3]);
    gl.uniform4f(gl.getUniformLocation(made.fish, 'uNow'), age, halved, points, sun);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.fish);
    gl.enable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    let first = 0;
    for (let kind = 0; kind < KINDS.length; kind++) {
      const many = MANY[kind] ?? 0;
      for (let place = 0; place < 3; place++)
        gl.vertexAttribPointer(
          2 + place,
          4,
          gl.FLOAT,
          false,
          TOLD * BYTES,
          (first * TOLD + place * 4) * BYTES,
        );
      gl.uniform1f(gl.getUniformLocation(made.fish, 'uKind'), FIELD[kind] ?? 0);
      gl.drawArraysInstanced(gl.TRIANGLES, kind * POINTS, POINTS, many);
      first += many;
    }
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
/** Which field of fish.webp each kind lies in. */
const FIELD = [1, 3, 0, 2] as const;

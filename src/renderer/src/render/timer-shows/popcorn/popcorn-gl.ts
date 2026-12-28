import { ALL_NET } from '../bell/bell-shaders';
import type { Box } from '../frame';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { CAST, LID_SIZE, type Pose, SHEET } from './popcorn-cast';
import type { Kitchen, Stage } from './popcorn-stage';
import { HEAP_TOP, KIND, ROOM, ROOM_INK, SOFT, THINGS_INK, THINGS_NET } from './popcorn-shaders';

/** As many are drawn at the most, and so many numbers each has. */
export const MOST = 260;
const EACH = 16;
/** Where the lid is hinged, in the room's picture. */
const HINGE = [1800, 384] as const;

/** Draws the kitchen with the graphics chip, and before it everybody, one after another in one go (popcorn-shaders.ts). */
export class Popcorn implements ChipDrawing, Stage {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { room: WebGLProgram; things: WebGLProgram } | null = null;
  /** Those of one frame, in the order they are drawn: written anew in each, never made. */
  private readonly all = new Float32Array(MOST * EACH);
  private many = 0;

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
    const { room, things } = await programsOf(gl, {
      room: [ALL_NET, ROOM_INK],
      things: [THINGS_NET, THINGS_INK],
    });
    if (pictures.length < 3 || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, name] of (['uRoom', 'uCast', 'uHeap'] as const).entries()) {
      const picture = pictures[i];
      if (!picture) continue;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // On a very wide screen the room and the heap go on at their sides, turned about.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const program = name === 'uRoom' ? room : things;
      gl.useProgram(program);
      gl.uniform1i(gl.getUniformLocation(program, name), i);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.all.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, EACH * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = { room, things };
  }

  /** One more, as sixteen numbers. */
  private lay(
    x: number,
    y: number,
    turn: number,
    left: number,
    top: number,
    right: number,
    foot: number,
    kind: number,
    there: number,
    lit: number,
    more: number,
  ): void {
    if (this.many >= MOST || there <= 0) return;
    const { all } = this;
    const at = this.many++ * EACH;
    all[at] = x;
    all[at + 1] = y;
    all[at + 2] = Math.cos(turn);
    all[at + 3] = Math.sin(turn);
    all[at + 4] = left;
    all[at + 5] = top;
    all[at + 6] = right;
    all[at + 7] = foot;
    all[at + 12] = kind;
    all[at + 13] = there;
    all[at + 14] = lit;
    all[at + 15] = more;
  }
  /** Which part of the sheet the last one has, `room` points wider on every side. */
  private from(x: number, y: number, w: number, h: number, room = 0): void {
    const at = (this.many - 1) * EACH;
    this.all[at + 8] = (x - room) / SHEET[0];
    this.all[at + 9] = (y - room) / SHEET[1];
    this.all[at + 10] = (x + w + room) / SHEET[0];
    this.all[at + 11] = (y + h + room) / SHEET[1];
  }

  put(
    _who: number,
    pose: Pose,
    x: number,
    y: number,
    size: number,
    turn: number,
    squash: number,
    there: number,
    lit: number,
    pivot: number,
    kind: number,
  ): void {
    if (there <= 0 || this.many >= MOST) return;
    const [u, v, w, h, fx, fy] = CAST[pose];
    const [across, up] = [size * (1 + squash), size * (1 - squash)];
    const foot = fy - h * pivot;
    // One that is out of focus has room round it for its own softness.
    const soft = kind === KIND.soft ? SOFT : 0;
    this.lay(
      x,
      y,
      turn,
      (-fx - soft) * across,
      (-foot - soft) * up,
      (w - fx + soft) * across,
      (h - foot + soft) * up,
      kind,
      there,
      lit,
      0,
    );
    this.from(u, v, w, h, soft);
  }
  lid(pose: Pose, x: number, y: number, turn: number, there: number): void {
    if (there <= 0 || this.many >= MOST) return;
    const [u, v, w, h, left, top] = CAST[pose];
    const [l, t] = [left - HINGE[0], top - HINGE[1]];
    this.lay(x + HINGE[0], y + HINGE[1], turn, l, t, l + w / LID_SIZE, t + h / LID_SIZE, 0, there, 1, 0);
    this.from(u, v, w, h);
  }
  spot(kind: number, x: number, y: number, wide: number, high: number, there: number, more = 0): void {
    this.lay(x, y, 0, -wide, -high, wide, high, kind, there, 1, more);
  }
  heap(seen: Box, there: number): void {
    if (there <= 0 || this.many >= MOST) return;
    const deep = ROOM[1] - HEAP_TOP;
    this.lay(seen.x, HEAP_TOP, 0, 0, 0, seen.w, deep, KIND.heap, there, 1, 0);
    const at = (this.many - 1) * EACH;
    this.all[at + 8] = seen.x / ROOM[0];
    this.all[at + 9] = 0;
    this.all[at + 10] = (seen.x + seen.w) / ROOM[0];
    this.all[at + 11] = 1;
  }
  begin(): void {
    this.many = 0;
  }

  draw(w: number, h: number, now: Kitchen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const { seen, time } = now;
    for (const program of [made.room, made.things]) {
      const at = (name: string) => gl.getUniformLocation(program, name);
      gl.useProgram(program);
      gl.uniform4f(at('uSeen'), seen.x, seen.y, seen.w, seen.h);
      gl.uniform4f(at('uTime'), time.x + time.w / 2, time.y + time.h / 2, time.w * 0.6, time.h * 0.72);
      gl.uniform4f(at('uNow'), now.seconds, now.heat, now.fire, now.dusk);
      if (program === made.room) {
        gl.uniform1f(at('uHalved'), Math.max(0, Math.log2(seen.w / w)));
        gl.disable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        continue;
      }
      gl.uniform4f(at('uLid'), HINGE[0] + 35, HINGE[1], now.steep, now.hides);
      gl.uniform1f(at('uGrown'), now.grown);
      gl.uniform1f(at('uPoints'), seen.w / w);
      gl.enable(gl.BLEND);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.all, 0, this.many * EACH);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.many);
    }
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { FLAME_INK, FLAME_NET, KUND_INK } from './diyas-shaders';
import { LAMPS_AS_TEXT } from './lamps';

/** How the kund is seen at one moment. */
export interface KundSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Seconds in the round of all that moves. */
  age: number;
  /** How many of the lamps burn, 1 for all, and how long it takes to light them all, ms. */
  burn: number;
  span: number;
  /** How far the flames have risen after zero, and how long ago that was, ms. */
  rise: number;
  past: number;
  /** The light that goes up the steps with a last number (diyas-shaders.ts). */
  swell: readonly [at: number, strong: number, wide: number, come: number];
  /** How near zero it is in the last ten seconds, and how much light goes up to the number. */
  near: number;
  motes: number;
  /** How dark it is behind the time, and where that stands: its middle and half its size. */
  dark: number;
  time: readonly [x: number, y: number, wide: number, high: number];
}

/** What is told of each lamp. */
const TOLD = 8;
/** As many sparks become stars at zero, and go up to the last numbers. */
const [STARS, MOTES] = [300, 170];

/** The lamps as the chip has them: each one's place, and that of the one that lights it (FLAME_NET). */
export function lampsTold(): Float32Array {
  const bytes = Uint8Array.from(atob(LAMPS_AS_TEXT), (ch) => ch.charCodeAt(0));
  const own = new Uint16Array(bytes.buffer);
  const at = (i: number, what: number): number => own[i * 5 + what] ?? 0;
  const place = (i: number): [number, number, number] => [
    at(i, 0) / 50_000 - 0.1,
    1 - at(i, 1) / 50_000,
    at(i, 2) / 400_000,
  ];
  const lamps = Array.from({ length: own.length / 5 }, (_, i) => {
    const when = at(i, 3);
    const chance = ((i * 0.61803398875) % 1) * 0.998 + 0.001;
    return [...place(i), when === 0 ? -1 : (when - 1) / 60_000, ...place(at(i, 4)), chance];
  });
  return new Float32Array(lamps.flat());
}

/** Draws the kund with the graphics chip, and its flames over it (diyas-shaders.ts). */
export class Kund implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { kund: WebGLProgram; flame: WebGLProgram; across: number; lamps: number } | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready([dusk, lit, map]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { kund, flame } = await programsOf(gl, {
      kund: [ALL_NET, KUND_INK],
      flame: [FLAME_NET, FLAME_INK],
    });
    if (!dusk || !lit || !map || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.useProgram(kund);
    for (const [i, [name, picture]] of (
      [
        ['uDusk', dusk],
        ['uLit', lit],
        ['uMap', map],
      ] as const
    ).entries()) {
      const halved = name !== 'uMap';
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      if (halved) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      // The map is grey: a quarter of the room on the chip.
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
      if (halved) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, halved ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(kund, name), i);
    }
    const lamps = lampsTold();
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, lamps, gl.STATIC_DRAW);
    for (const place of [0, 1]) {
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, TOLD * 4, place * 16);
      gl.vertexAttribDivisor(place, 1);
    }
    // A flame hides what is behind it; its light only adds to that.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = { kund, flame, across: dusk.width, lamps: lamps.length / TOLD };
  }

  draw(w: number, h: number, seen: KundSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    for (const program of [made.flame, made.kund]) {
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uFrom'), ...seen.from);
      gl.uniform4f(gl.getUniformLocation(program, 'uNow'), seen.age, seen.burn, seen.span, seen.rise);
      gl.uniform4f(gl.getUniformLocation(program, 'uSwell'), ...seen.swell);
      gl.uniform4f(gl.getUniformLocation(program, 'uTime'), ...seen.time);
    }
    const halved = Math.max(0, Math.log2((seen.from[2] * made.across) / w));
    gl.uniform4f(gl.getUniformLocation(made.kund, 'uHow'), halved, seen.near, seen.dark, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(made.flame);
    gl.enable(gl.BLEND);
    for (const place of [0, 1]) gl.enableVertexAttribArray(place);
    const lay = (kind: number, many: number, how: number): void => {
      gl.uniform4f(gl.getUniformLocation(made.flame, 'uScreen'), w, h, kind, how);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(many, made.lamps));
    };
    lay(0, made.lamps, 0);
    if (seen.past > 0) lay(1, STARS, seen.past);
    if (seen.motes > 0) lay(2, MOTES, seen.motes);
    for (const place of [0, 1]) gl.disableVertexAttribArray(place);
    gl.disable(gl.BLEND);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { SUNSET_INK, SUNSET_NET } from './sunset-shaders';

/** One moment of the evening. */
export interface Evening {
  /** How far it is: 0 golden, 1 deep red. */
  far: number;
  /** How high the sun stands over the sea (its disc is 0.0165 to each side). */
  sun: number;
  /** How much of the evening star is there. */
  star: number;
  /** Seconds, for the waves. */
  age: number;
}

/** The clouds' picture: their three lights, the sky's own and their cover, under one another. */
const LIGHTS = 5;

/** Draws the sea at sunset with the graphics chip. */
export class Sunset implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  constructor() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: MAX_EFFECT_POWER_PREFERENCE,
    });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  /** With the clouds and the waves' slopes. */
  async ready([clouds, slopes]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { program } = await programsOf(gl, { program: [SUNSET_NET, SUNSET_INK] });
    if (!clouds || !slopes || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, 'uSlopes'), 1);
    // Each light a layer of its own, so that a blurred one never runs into the next.
    const { width } = clouds;
    const height = clouds.height / LIGHTS;
    const layers = await Promise.all(
      Array.from({ length: LIGHTS }, (_, i) => createImageBitmap(clouds, 0, i * height, width, height)),
    );
    if (gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 8, gl.R8, width, height, LIGHTS);
    for (const [i, layer] of layers.entries()) {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, width, height, 1, gl.RED, gl.UNSIGNED_BYTE, layer);
      layer.close();
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    const n = slopes.width;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, n, n, 0, gl.RG, gl.UNSIGNED_BYTE, both(slopes));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.program = program;
  }

  draw(w: number, h: number, now: Evening): boolean {
    const { gl, canvas, program } = this;
    if (this.lost || gl.isContextLost() || !program) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    gl.uniform4f(gl.getUniformLocation(program, 'uNow'), now.far, now.age, w / h, h);
    gl.uniform2f(gl.getUniformLocation(program, 'uSun'), now.sun, now.star);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

/** The slopes across (the picture's upper half) and along (its lower half), side by side in one colour each. */
function both(slopes: ImageBitmap): Uint8Array {
  const n = slopes.width;
  const ctx = new OffscreenCanvas(n, 2 * n).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2D drawing');
  ctx.drawImage(slopes, 0, 0);
  const { data } = ctx.getImageData(0, 0, n, 2 * n);
  const out = new Uint8Array(n * n * 2);
  for (let i = 0; i < n * n; i++) {
    out[2 * i] = data[4 * i] ?? 128;
    out[2 * i + 1] = data[4 * (i + n * n)] ?? 128;
  }
  return out;
}

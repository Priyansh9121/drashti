import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import {
  CREW_INK,
  CREW_NET,
  DROPS,
  DROPS_INK,
  DROPS_NET,
  FLAKES,
  MOST,
  PLACE_INK,
  TOLD,
} from './penguins-shaders';
import { type Place, WIDE } from './penguins-snow';

/** Splashes at once, at most, and the numbers told of each: where, how high, seconds since, which, how strong, before the row. */
export const SPLASHES = 20;
export const OF_SPLASH = 7;

/** What is seen at one moment: made once, and told anew for each picture. */
export interface Seen {
  seconds: number;
  /** How far the evening has come, 0 to 1. */
  dusk: number;
  /** The height of the water before the ice, in points, and how high its waves go. */
  water: number;
  heave: number;
  /** How much of the falling snow there is. */
  snow: number;
  /** Every picture, in the order they are laid; those before `row` lie behind the row in the water, and its splashes. */
  crew: Float32Array;
  many: number;
  row: number;
  splashes: Float32Array;
  thrown: number;
}

type Made = Readonly<Record<'place' | 'crew' | 'drops', WebGLProgram>>;

/** Draws the slide with the graphics chip (penguins-shaders.ts). */
export class Penguins implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: Made | null = null;
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  private readonly net: WebGLVertexArrayObject | null;
  private readonly bare: WebGLVertexArrayObject | null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.net = gl.createVertexArray();
    this.bare = gl.createVertexArray();
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const made = await programsOf(gl, {
      place: [ALL_NET, PLACE_INK],
      crew: [CREW_NET, CREW_INK],
      drops: [DROPS_NET, DROPS_INK],
    });
    const [place, wide, map, crew] = pictures;
    if (!place || !wide || !map || !crew || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, [name, picture]] of (
      [
        ['uPlace', place],
        ['uWide', wide],
        ['uMap', map],
        ['uSheet', crew],
      ] as const
    ).entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      const halved = name === 'uPlace' || name === 'uSheet';
      // Smaller than this, the pictures of a sheet run into each other.
      if (name === 'uSheet') gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2);
      if (halved) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, halved ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      for (const program of Object.values(made)) {
        gl.useProgram(program);
        gl.uniform1i(gl.getUniformLocation(program, name), i);
      }
    }
    gl.bindVertexArray(this.net);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, MOST * TOLD * 4, gl.DYNAMIC_DRAW);
    for (let place = 0; place < 4; place++) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, TOLD * 4, place * 16);
      gl.vertexAttribDivisor(place, 1);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = made;
  }

  private use(name: keyof Made, seen: Seen, place: Place): void {
    const { gl, made } = this;
    if (!made) return;
    const { time, high, great } = place;
    gl.useProgram(made[name]);
    gl.uniform4f(this.find(name, 'uFrom'), place.left, place.top, place.across, place.down);
    gl.uniform4f(this.find(name, 'uTime'), seen.seconds, seen.dusk, seen.water, seen.heave);
    // The dusk about the numbers: about both, the time and the one that stands alone.
    const [x, y] = [time.x + time.w / 2, (great.y + great.h / 2 + time.y + time.h / 2) / 2];
    gl.uniform4f(
      this.find(name, 'uQuiet'),
      place.left + x / place.k,
      place.top + y / place.k,
      Math.min(time.w, time.h * 3) / place.k / 1.7,
      (high ? great.h : Math.max(great.h, time.h)) / place.k / 1.55,
    );
  }
  private find(name: keyof Made, uniform: string): WebGLUniformLocation | null {
    const key = `${name} ${uniform}`;
    let at = this.at.get(key);
    if (at === undefined && this.made) {
      at = this.gl.getUniformLocation(this.made[name], uniform);
      this.at.set(key, at);
    }
    return at ?? null;
  }

  draw(w: number, h: number, seen: Seen, place: Place): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.bare);
    this.use('place', seen, place);
    gl.uniform1f(this.find('place', 'uSharp'), Math.max(0, Math.log2(1 / place.k) - 0.2));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.bindVertexArray(this.net);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, seen.crew, 0, seen.many * TOLD);
    // First all behind the row in the water, with its splashes; then the row, with its own.
    this.lay(seen, place, 0, seen.row);
    this.throwUp(seen, place, false);
    this.lay(seen, place, seen.row, seen.many);
    this.throwUp(seen, place, true);
    this.drop(0, 0, 0, 0, 3, seen.snow, FLAKES * Math.min(1.5, Math.max(1, place.across / WIDE)));
    gl.bindVertexArray(null);
    return true;
  }
  private lay(seen: Seen, place: Place, from: number, to: number): void {
    const { gl } = this;
    if (to <= from) return;
    gl.bindVertexArray(this.net);
    for (let at = 0; at < 4; at++)
      gl.vertexAttribPointer(at, 4, gl.FLOAT, false, TOLD * 4, from * TOLD * 4 + at * 16);
    this.use('crew', seen, place);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
  }
  private throwUp(seen: Seen, place: Place, before: boolean): void {
    this.gl.bindVertexArray(this.bare);
    this.use('drops', seen, place);
    const { splashes: s } = seen;
    for (let i = 0; i < seen.thrown; i++) {
      const at = i * OF_SPLASH;
      if ((s[at + 6] ?? 0) > 0 === before)
        this.drop(
          s[at] ?? 0,
          s[at + 1] ?? 0,
          s[at + 2] ?? 0,
          s[at + 3] ?? 0,
          s[at + 4] ?? 0,
          s[at + 5] ?? 0,
          DROPS,
        );
    }
  }
  private drop(
    x: number,
    y: number,
    high: number,
    age: number,
    salt: number,
    strong: number,
    many: number,
  ): void {
    const { gl } = this;
    gl.uniform4f(this.find('drops', 'uSplash'), x, y, high, age);
    gl.uniform2f(this.find('drops', 'uSalt'), salt, strong);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(many));
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

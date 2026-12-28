import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { CAST, type Place, SHEET } from './race-places';
import { CAST_INK, CAST_NET, KIND, LAND_INK, ROUND, TOLD } from './race-shaders';
import { type Ground, WIDE } from './race-toys';

/** At most so many sheets are laid in one picture. */
const MOST = 320;

/** How a picture of the cast is laid; 1 or nothing where it is left out. */
export interface Laid {
  wide?: number;
  tall?: number;
  /** Turned about the point it stands on, in radians. */
  turn?: number;
  /** How much of it is there. */
  there?: number;
  kind?: number;
  /** What its kind asks for. */
  own?: number;
}
/** What is told of a spot. */
export interface Own {
  a?: number;
  b?: number;
  c?: number;
  turn?: number;
  thin?: number;
}
/** The light of a moment, and where the time stands in it. */
export interface Hour {
  seconds: number;
  morning: number;
  glad: number;
  dusk: number;
  time: readonly [x: number, y: number, wide: number, high: number];
}

/** The sheets of one picture, in the order they are laid: told once in one row of numbers, which is kept. */
export class Row {
  readonly told = new Float32Array(MOST * TOLD);
  many = 0;

  /**
   * A sheet: its corner, the way to the next one, the way down, how much of it is there, its kind, its place on the big
   * sheet, and up to three numbers of its own. Written straight into the row: nothing is made in a frame.
   */
  private tell(
    x: number,
    y: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    there: number,
    kind: number,
    u: number,
    v: number,
    u1: number,
    v1: number,
    a = 0,
    b = 0,
    c = 0,
  ): void {
    if (this.many >= MOST) return;
    const { told } = this;
    const i = this.many++ * TOLD;
    told[i] = x;
    told[i + 1] = y;
    told[i + 2] = ax;
    told[i + 3] = ay;
    told[i + 4] = bx;
    told[i + 5] = by;
    told[i + 6] = there;
    told[i + 7] = kind;
    told[i + 8] = u;
    told[i + 9] = v;
    told[i + 10] = u1;
    told[i + 11] = v1;
    told[i + 12] = a;
    told[i + 13] = b;
    told[i + 14] = c;
  }
  /** A picture of the cast, its foot at a point. */
  lay(name: keyof typeof CAST, x: number, y: number, how: Laid = {}): void {
    const { wide = 1, tall = 1, turn = 0, there = 1, kind = KIND.picture, own = 0 } = how;
    if (there <= 0) return;
    const place: Place = CAST[name];
    const [w, h, one] = [place[2], place[3], place[6]];
    const c = Math.cos(turn) / one;
    const s = Math.sin(turn) / one;
    const u = place[0] / SHEET[0];
    const v = place[1] / SHEET[1];
    this.tell(
      x - place[4] * c * wide + place[5] * s * tall,
      y - place[4] * s * wide - place[5] * c * tall,
      w * c * wide,
      w * s * wide,
      -h * s * tall,
      h * c * tall,
      Math.min(1, there),
      kind,
      u,
      v,
      u + w / SHEET[0],
      v + h / SHEET[1],
      own,
    );
  }
  /** Something with no picture of its own: dust, paper, a mote; `r` from its middle, `thin` as high as it is wide. */
  spot(
    kind: number,
    x: number,
    y: number,
    r: number,
    there: number,
    { a = 0, b = 0, c = 0, turn = 0, thin = 1 }: Own = {},
  ): void {
    if (there <= 0 || r <= 0) return;
    const ax = Math.cos(turn) * r;
    const ay = Math.sin(turn) * r;
    const bx = -ay * thin;
    const by = ax * thin;
    this.tell(x - ax - bx, y - ay - by, 2 * ax, 2 * ay, 2 * bx, 2 * by, there, kind, 0, 0, 0, 0, a, b, c);
  }
  /** A piece of the ribbon from a point on, `ax` by `ay` long and `bx` by `by` wide: that from `u` to `v` of its length. */
  strip(x: number, y: number, ax: number, ay: number, bx: number, by: number, u: number, v: number): void {
    const [px, py, w, h] = CAST.ribbon;
    const left = px + 1;
    const long = w - 2;
    this.tell(
      x - bx / 2,
      y - by / 2,
      ax,
      ay,
      bx,
      by,
      1,
      KIND.picture,
      (left + u * long) / SHEET[0],
      py / SHEET[1],
      (left + v * long) / SHEET[0],
      (py + h) / SHEET[1],
    );
  }
  /** What stands before the animals: the near grass, and the near post with its cloth. Their places in front.webp are halved points. */
  front(): void {
    this.tell(-1920, 800, 3840, 0, 0, 280, 1, KIND.front, -1, 164 / 304, 1, 1);
    this.tell(1640, 480, 280, 0, 0, 320, 1, KIND.front, 820 / 960, 4 / 304, 1, 164 / 304);
  }
}

/** Draws the race with the graphics chip: the country, then the cast over it (race-shaders.ts). */
export class Race implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  readonly row = new Row();
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { land: WebGLProgram; cast: WebGLProgram; across: number } | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready([country, sheet, front]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { land, cast } = await programsOf(gl, { land: [ALL_NET, LAND_INK], cast: [CAST_NET, CAST_INK] });
    if (!country || !sheet || !front || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, picture] of [country, sheet, front].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // On a very wide screen the meadow goes on to the left as in a mirror.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, i === 1 ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    // No smaller than four times: beside a picture on the sheet lies the next one.
    gl.activeTexture(gl.TEXTURE1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2);
    for (const program of [land, cast]) {
      gl.useProgram(program);
      for (const [i, name] of ['uLand', 'uCast', 'uFront'].entries())
        gl.uniform1i(gl.getUniformLocation(program, name), i);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.row.told.byteLength, gl.DYNAMIC_DRAW);
    for (const place of [0, 1, 2, 3]) {
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, TOLD * 4, place * 16);
      gl.vertexAttribDivisor(place, 1);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = { land, cast, across: country.width };
  }

  /** Draws what is in the row now, over the country. */
  draw(w: number, h: number, g: Ground, hour: Hour): boolean {
    const { gl, canvas, made, row } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const halved = Math.max(0, Math.log2((made.across * g.w) / (WIDE * w)));
    for (const program of [made.land, made.cast]) {
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uView'), g.x, g.y, g.w, g.h);
      gl.uniform2f(gl.getUniformLocation(program, 'uLight'), hour.morning, hour.glad);
    }
    gl.uniform1f(gl.getUniformLocation(made.cast, 'uHalved'), halved);
    gl.useProgram(made.land);
    gl.uniform4f(gl.getUniformLocation(made.land, 'uNow'), hour.seconds % ROUND, halved, hour.dusk, 0);
    gl.uniform4f(gl.getUniformLocation(made.land, 'uTime'), ...hour.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (row.many === 0) return true;
    gl.useProgram(made.cast);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, row.told, 0, row.many * TOLD);
    gl.enable(gl.BLEND);
    for (const place of [0, 1, 2, 3]) gl.enableVertexAttribArray(place);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, row.many);
    for (const place of [0, 1, 2, 3]) gl.disableVertexAttribArray(place);
    gl.disable(gl.BLEND);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}

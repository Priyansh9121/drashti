import { ALL_NET } from '../bell/bell-shaders';
import { smooth, unit } from '../kit';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import type { LionPose } from './lion-acts';
import { type Place, PLACES, SHEET } from './lion-places';
import { FLY, FLY_INK, FLY_NET, KIND, NET, PART_INK, PART_NET, PLACE_INK } from './lion-shaders';

/** How the lion is seen at one moment. */
export interface LionSeen {
  /** The part of the first picture that is seen, in its points: its top left corner and its size. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Milliseconds, for what moves all the time; and since zero, less than 0 before it. */
  t: number;
  past: number;
  /** Where the time stands, in the same points: its middle, how wide and how tall. */
  time: readonly [x: number, y: number, wide: number, high: number];
  /** Words stand in the middle: what flies stays pale. */
  message: boolean;
  /** Words stand at the top, where the sky is dimmer for them. */
  label: boolean;
  pose: LionPose;
}

/** One of the units his acts are told in, in points of the picture; where his middle is, and his floor. */
export const UNIT = 200;
export const MIDDLE = 735;
export const FLOOR = 950;
/** The middle of his head, 1.15 over the floor, and his chin, about which he is squashed. */
const HEAD_Y = FLOOR - 1.15 * UNIT;
const CHIN = 0.7 * UNIT;
/** How his head is held in the picture, and his ears. */
const HELD = -0.06;
const EAR = { turn: 0.42, tall: 0.88 };
const NET_CORNERS = NET[0] * NET[1] * 6;
/** Where his face is parted between the eyes. */
const BETWEEN_EYES = 744;
/** Of these, so many. */
const MANY = { leaves: 72, dust: 62, drops: 14, seeds: 44 } as const;
/** How long the dust of his roll is seen, ms. */
const DUST_MS = 1560;

/** How a part is moved: worked out in place, so that no frame makes anything. */
class Moved {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;
  none(): this {
    this.a = this.d = 1;
    this.b = this.c = this.e = this.f = 0;
    return this;
  }
  like(o: Moved): this {
    [this.a, this.b, this.c] = [o.a, o.b, o.c];
    [this.d, this.e, this.f] = [o.d, o.e, o.f];
    return this;
  }
  to(x: number, y: number): this {
    this.e += this.a * x + this.c * y;
    this.f += this.b * x + this.d * y;
    return this;
  }
  /** Turned as the hands of a clock go. */
  turn(by: number): this {
    const [c, s] = [Math.cos(by), Math.sin(by)];
    const { a, b } = this;
    this.a = a * c + this.c * s;
    this.b = b * c + this.d * s;
    this.c = this.c * c - a * s;
    this.d = this.d * c - b * s;
    return this;
  }
  size(x: number, y: number): this {
    this.a *= x;
    this.b *= x;
    this.c *= y;
    this.d *= y;
    return this;
  }
  /** Its far side higher or lower, as a wing's is when it folds. */
  slant(up: number): this {
    this.a += this.c * up;
    this.b += this.d * up;
    return this;
  }
}

type PartName = 'uFrom' | 'uSheet' | 'uPlace' | 'uAcross' | 'uDown' | 'uBend' | 'uShow' | 'uKind';
type Spots<K extends string> = Readonly<Record<K, WebGLUniformLocation | null>>;
interface Made {
  place: WebGLProgram;
  part: WebGLProgram;
  fly: WebGLProgram;
  atPlace: Spots<'uFrom' | 'uNow' | 'uTime'>;
  atPart: Spots<PartName>;
  atFly: Spots<'uFrom' | 'uWhen' | 'uWhere' | 'uKind'>;
}

/** Draws the sleepy lion with the graphics chip, from his parts (lion-shaders.ts). */
export class Lion implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: Made | null = null;
  private readonly head = new Moved();
  private readonly own = new Moved();
  private readonly all = new Moved();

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
    const { place, part, fly } = await programsOf(gl, {
      place: [ALL_NET, PLACE_INK],
      part: [PART_NET, PART_INK],
      fly: [FLY_NET, FLY_INK],
    });
    const [, far, near, parts] = pictures;
    if (!far || !near || !parts || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    for (const [i, picture] of [far, near, parts].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // Beyond its edges the plain is seen as in a mirror; only a very wide or tall screen goes there.
      const edge = i === 0 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
    }
    const spots = <K extends string>(of: WebGLProgram, names: readonly K[]): Spots<K> => {
      const at = {} as Record<K, WebGLUniformLocation | null>;
      for (const name of names) at[name] = gl.getUniformLocation(of, name);
      return at;
    };
    gl.useProgram(place);
    gl.uniform1i(gl.getUniformLocation(place, 'uFar'), 0);
    gl.uniform1i(gl.getUniformLocation(place, 'uNear'), 1);
    gl.useProgram(part);
    gl.uniform1i(gl.getUniformLocation(part, 'uParts'), 2);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = {
      place,
      part,
      fly,
      atPlace: spots(place, ['uFrom', 'uNow', 'uTime']),
      atPart: spots(part, ['uFrom', 'uSheet', 'uPlace', 'uAcross', 'uDown', 'uBend', 'uShow', 'uKind']),
      atFly: spots(fly, ['uFrom', 'uWhen', 'uWhere', 'uKind']),
    };
  }

  /** Lays one part, or only from `left` to `right` of it, as shares of its width. */
  private lay(
    place: Place,
    kind: number,
    moved: Moved,
    seen: number,
    { up = 1, jaw = 1, sides = 0, left = 0, right = 1 } = NOTHING_ELSE,
  ): void {
    const { gl, made } = this;
    if (!made || seen <= 0.002 || up <= 0.002) return;
    const at = made.atPart;
    const [sx, sy, sw, sh, x, y, w, h] = place;
    const wide = right - left;
    gl.uniform4f(
      at.uSheet,
      (sx + left * sw) / SHEET[0],
      sy / SHEET[1],
      (wide * sw) / SHEET[0],
      sh / SHEET[1],
    );
    gl.uniform4f(at.uPlace, x + left * w, y, wide * w, h);
    gl.uniform3f(at.uAcross, moved.a, moved.c, moved.e);
    gl.uniform3f(at.uDown, moved.b, moved.d, moved.f);
    gl.uniform4f(at.uShow, unit(seen), up, jaw, sides);
    gl.uniform1i(at.uKind, kind);
    gl.drawArrays(gl.TRIANGLES, 0, NET_CORNERS);
  }
  /** A soft shade, or the bubble: about (x, y), so far to each side. */
  private round(kind: number, x: number, y: number, wide: number, high: number, seen: number): void {
    const { gl, made } = this;
    if (!made || seen <= 0.002) return;
    const at = made.atPart;
    gl.uniform4f(at.uPlace, x - wide, y - high, 2 * wide, 2 * high);
    gl.uniform3f(at.uAcross, this.all.a, this.all.c, this.all.e);
    gl.uniform3f(at.uDown, this.all.b, this.all.d, this.all.f);
    gl.uniform4f(at.uShow, seen, 1, 1, 0);
    gl.uniform1i(at.uKind, kind);
    gl.drawArrays(gl.TRIANGLES, 0, NET_CORNERS);
  }
  private bend(a: number, b: number, c: number): void {
    if (this.made) this.gl.uniform4f(this.made.atPart.uBend, a, b, c, 0);
  }

  draw(w: number, h: number, seen: LionSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const { pose: p, t, past } = seen;
    gl.disable(gl.BLEND);
    gl.useProgram(made.place);
    gl.uniform4f(made.atPlace.uFrom, seen.x, seen.y, seen.w, seen.h);
    gl.uniform4f(made.atPlace.uNow, t / 1000, p.blow, p.glory, seen.label ? 1 : 0);
    gl.uniform4f(made.atPlace.uTime, ...seen.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    this.flying(seen, FLY.seeds, MANY.seeds, 0, 0, 0, 0);
    gl.useProgram(made.part);
    gl.uniform4f(made.atPart.uFrom, seen.x, seen.y, seen.w, seen.h);
    // Over he goes: what lies there is gone only when what comes is whole, and the dust is thick then.
    const comes = smooth(unit((p.over - 0.32) / 0.24));
    const goes = 1 - smooth(unit((p.over - 0.52) / 0.2));
    if (goes > 0) this.asleep(p, t, goes);
    if (comes > 0) this.onHisBack(p, t, comes);
    this.bubble(p, t);
    this.butterfly(p);
    if (p.dust >= 0 && p.dust < DUST_MS) this.flying(seen, FLY.dust, MANY.dust, p.dust, 960, 860, 0);
    if (p.pop > 0 && p.pop < 1)
      this.flying(
        seen,
        FLY.drops,
        MANY.drops,
        p.pop * 280,
        MIDDLE + UNIT * p.popX,
        FLOOR - UNIT * p.popZ,
        UNIT * p.popR,
      );
    if (past >= 0) this.flying(seen, FLY.leaves, MANY.leaves, past, MIDDLE, 800, 0);
    return true;
  }

  private flying(
    seen: LionSeen,
    kind: number,
    many: number,
    ms: number,
    x: number,
    y: number,
    r: number,
  ): void {
    const { gl, made } = this;
    if (!made) return;
    const { atFly } = made;
    gl.useProgram(made.fly);
    gl.uniform4f(atFly.uFrom, seen.x, seen.y, seen.w, seen.h);
    gl.uniform4f(atFly.uWhen, ms, seen.t / 1000, Math.min(seen.w, 1.5 * seen.h) / 2, seen.message ? 1 : 0);
    gl.uniform4f(atFly.uWhere, x, y, r, 0);
    gl.uniform1i(atFly.uKind, kind);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
    gl.useProgram(made.part);
  }

  /** Before us, his head on his paws: body, head, face, ears, paws. */
  private asleep(p: LionPose, t: number, seen: number): void {
    // As he goes over he is drawn together and lifted a little.
    const going = smooth(unit(p.over / 0.6));
    const all = this.all.none();
    if (going > 0)
      all
        .to(940, FLOOR)
        .turn(0.1 * going)
        .size(1 - 0.05 * going, 1 - 0.13 * going)
        .to(-940, -FLOOR - 34 * going);
    this.bend(p.breath, t / 1000, p.tail);
    this.lay(PLACES.body, KIND.body, all, seen);

    const [x, y] = [MIDDLE + UNIT * p.headX, HEAD_Y - UNIT * p.headY];
    this.round(KIND.shade, x + 34, y + 46 + 0.25 * UNIT * p.headY, 395, 350, 0.62 * seen);
    this.paws(p, all, seen);
    const head = this.head
      .like(all)
      .to(x, y)
      .turn(p.turn - HELD)
      .to(0, CHIN)
      .size((1 + p.squash * 0.7) * p.size, (1 - p.squash) * p.size)
      .to(-MIDDLE, -CHIN - HEAD_Y);
    this.bend(p.mane, p.maneTurn, t / 1000);
    this.lay(PLACES.head, KIND.head, head, seen);
    this.face(p, head, seen);
    this.ear(PLACES.earLeft, -1, 648, 604, p.earLeft, head, seen);
    this.ear(PLACES.earRight, 1, 866, 636, p.earRight, head, seen);
    // His paws lie before his chin.
    this.paws(p, all, seen);
    this.arm(PLACES.armLeft, -1, p.pawLeft, all, seen);
    this.arm(PLACES.armRight, 1, p.pawRight, all, seen);
  }

  /** His eyes and his mouth, over his sleeping face. */
  private face({ face }: LionPose, head: Moved, seen: number): void {
    const cut = (BETWEEN_EYES - PLACES.eyesOpen[4]) / PLACES.eyesOpen[6];
    const eyes = (of: Place, left: number, right: number): void => {
      this.lay(of, KIND.head, head, seen, { up: left, sides: -0.13, right: cut + 0.05 });
      this.lay(of, KIND.head, head, seen, { up: right, sides: 0.13, left: cut - 0.05 });
    };
    eyes(PLACES.eyesTight, face.tight, face.tight);
    eyes(PLACES.eyesCross, face.cross, face.cross);
    eyes(PLACES.eyesOpen, face.openLeft, face.openRight);
    this.lay(PLACES.mouthPuffed, KIND.head, head, seen * face.puffed);
    this.lay(PLACES.mouthSmile, KIND.head, head, seen * face.smile);
    this.lay(PLACES.mouthSmall, KIND.head, head, seen * face.small);
    // The jaw comes down with it.
    this.lay(PLACES.mouthWide, KIND.jaw, head, seen * unit(face.wide * 2.2), {
      jaw: 0.42 + 0.58 * unit(face.wide),
    });
  }

  private ear(
    of: Place,
    side: number,
    x: number,
    y: number,
    ear: LionPose['earLeft'],
    head: Moved,
    seen: number,
  ): void {
    const own = this.own
      .like(head)
      .to(x, y)
      .turn(side * (ear.turn - EAR.turn))
      .size(1, ear.tall / EAR.tall)
      .to(-x, -y);
    this.lay(of, KIND.still, own, seen);
  }

  private paws(p: LionPose, all: Moved, seen: number): void {
    const lies = (paw: LionPose['pawLeft']): number => seen * (1 - smooth(unit((paw.up - 0.1) / 0.3)));
    this.lay(PLACES.pawLeft, KIND.still, this.own.like(all).to(0, -UNIT * p.pawLeft.lift), lies(p.pawLeft));
    this.lay(
      PLACES.pawRight,
      KIND.still,
      this.own.like(all).to(0, -UNIT * p.pawRight.lift),
      lies(p.pawRight),
    );
  }

  /** A paw held up from its shoulder, its shade on what is behind it. */
  private arm(of: Place, side: number, paw: LionPose['pawLeft'], all: Moved, seen: number): void {
    const there = seen * smooth(unit((paw.up - 0.02) / 0.2));
    if (there <= 0) return;
    const [x, y] = [MIDDLE + side * 0.96 * UNIT, FLOOR - 0.12 * UNIT];
    const long = 0.45 + 0.55 * paw.up;
    const turn = side * paw.turn;
    const reach = 330 * long * 0.8;
    this.round(
      KIND.shade,
      x + Math.sin(turn) * reach + 26,
      y - Math.cos(turn) * reach + 30,
      135,
      150,
      0.42 * there,
    );
    const own = this.own
      .like(all)
      .to(x, y)
      .turn(turn)
      .size(0.8, 0.8 * long)
      .to(-of[4] - of[6] / 2, -of[5] - of[7] * 0.93);
    this.lay(of, KIND.still, own, there);
  }

  private onHisBack(p: LionPose, t: number, seen: number): void {
    const coming = 1 - smooth(unit((p.over - 0.35) / 0.65));
    const all = this.all
      .none()
      .to(960, FLOOR)
      .turn(-0.09 * coming)
      .size(1 + 0.6 * p.squash, 1 - p.squash - 0.1 * coming)
      .to(-960, -FLOOR - 26 * coming);
    this.bend(p.breath, t / 1000, 0);
    this.lay(PLACES.over, KIND.over, all, seen);
  }

  /** It hangs at one nostril and grows away from his face. */
  private bubble(p: LionPose, t: number): void {
    const { r, x, z, wobble } = p.bubble;
    if (r <= 0.03) return;
    this.all.none();
    this.bend(0, t / 1000, 0);
    const nose = noseOf(p);
    const fat = 1 + wobble;
    this.round(
      KIND.bubble,
      nose.x + UNIT * (0.1 + r * 0.72 + x),
      nose.y - UNIT * (r * 0.3 + z - 0.04),
      UNIT * r * fat,
      (UNIT * r) / fat,
      unit((r - 0.03) / 0.05),
    );
  }

  /** Two wings that beat, its body between them. */
  private butterfly({ moth }: LionPose): void {
    const [x, y] = [MIDDLE + UNIT * moth.x, FLOOR - UNIT * moth.z];
    const size = 0.8 * moth.size;
    this.all.none();
    this.round(KIND.shade, x + 16, y + 20, 100 * moth.open + 30, 66, 0.4 * moth.on);
    const { wing } = PLACES;
    for (let side = -1; side <= 1; side += 2) {
      const open = Math.max(0.1, moth.open);
      const own = this.own
        .none()
        .to(x, y)
        .turn(moth.turn)
        .size(side * size, size)
        .size(open, 1)
        .slant(-0.34 * (1 - open))
        .to(-wing[4] + 4, -wing[5] - wing[7] * 0.497);
      this.lay(wing, KIND.still, own, 1);
    }
    const body = PLACES.moth;
    const own = this.own
      .none()
      .to(x, y)
      .turn(moth.turn)
      .size(size, size)
      .to(-body[4] - body[6] / 2, -body[5] - body[7] * 0.56);
    this.lay(body, KIND.still, own, 1);
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
const NOTHING_ELSE: { up?: number; jaw?: number; sides?: number; left?: number; right?: number } = {};

/** Where his nose is now, in points of the picture; on his back it is another. */
export function noseOf(p: LionPose): { x: number; y: number } {
  if (p.over >= 0.5) return { x: 716, y: 818 };
  const turn = p.turn - HELD;
  return {
    x: MIDDLE + UNIT * p.headX + 10 - 28 * Math.sin(turn),
    y: HEAD_Y - UNIT * p.headY + 34 * Math.cos(turn) + 40 * p.squash,
  };
}
